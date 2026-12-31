// Gebäudewissen – was die Schritte des Assistenten gemeinsam haben: die Aussagen am Gebäude, Kataloge und Preise, die Rechnung über alle plausiblen Häuser
// und das Setzen einer Antwort (Aussage mit Beleg). Rechnung: module/gebaeudewissen (ohne KI); Größe aus Plan, Landesmodell oder Schätzung, Preise und
// Zeitansätze aus der Positionsdatenbank, der Bestand aus dem Katalog „Bestandsaufbauten nach Baualter“. Bauteile legt nur der Generator am Server an.
import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import type { Vorlage } from '../../kern/befehl';
import type { Zeile } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import { aufbauSchicht as schichtModell, bauteil as bauteilModell } from '../../module/gebaeudemodell/beipackzettel';
import { DAEMMSTOFF, DAEMMSTOFF_UEBLICH, FASSADENSTOFFE, fassadenwahl } from '../../module/gebaeudewissen/fassadenstoff';
import { heuteAus } from '../../module/gebaeudewissen/darstellung';
import { aussagenAusZeilen, belegeAusZeilen, type Stufe } from '../../module/gebaeudewissen/aussagen';
import { zusammenlegen } from '../../module/gebaeudewissen/faelle';
import type { Bestandsbibliothek } from '../../module/gebaeudewissen/bestand';
import { schraegenWahlen } from '../../module/gebaeudewissen/dachbau';
import { ANLAGEN, type Anlage } from '../../module/gebaeudewissen/technik';
import { befundeAus, befundeJeTraeger, verdachtAmHaus } from '../../module/gebaeudewissen/schadstoffe';
import { schichtEigenschaftLesen, schichtwahlen, type Raumstand } from '../../module/gebaeudewissen/raumvergleich';
import { WECHSEL } from '../../module/gebaeudewissen/gefuehrt';
import { SOCKEL, SOCKEL_HOEHE } from '../../module/gebaeudewissen/sockel';
import { wechselVon } from '../../module/gebaeudemodell/raumbuch';
import { RAUMHOEHE, anteilHoch } from '../../module/gebaeudewissen/raumhoehe';
import { MINDESTENS, bauzeit, energieDerUmgebung, haeufigkeitenAus, mitUmgebung, type Haeufigkeiten, type Region } from '../../module/gebaeudewissen/haeufigkeiten';
import { umgebungFuer, umgebungLesen } from '../../kern/zensus';
import { UNTERLAGE } from '../../module/gebaeudewissen/unterlagen';
import { preisstreuungAus } from '../../module/gebaeudewissen/preisstreuung';
import { vergleichswerteAus } from '../../module/gebaeudewissen/vergleichswerte';
import { IFC_BELEG } from '../../module/gebaeudewissen/planhaus';
import { geschossEbene } from '../../module/gebaeudemodell/wohnflaeche';
import { BANK_SCHMAL, GERUEST, HAUSMASS, LANDESMODELL, VARIANTEN, bestandFuer, dachformUeblich, bestandsaufbautenAus, mitErfasstem, baustoffeVeraltet, eigeneZeilen, faelleAus, hausAus, katalogAus, positionenAus, positionsnummern, vorlagenAus, vorlagenNummern, type Haus, type Neubaustand, VORLAGE_RUECKBAU, VORLAGE_WDVS } from '../../module/gebaeudewissen/haus';
import { prueffaelleAmHaus, type Prueffall } from '../../module/gebaeudewissen/pruefung';
import { durchstich, merker, ortElement, type Durchstich, type Katalog } from '../../module/gebaeudewissen/wand';
import { BRUTTO, FLAECHE } from '../../module/gebaeudewissen/groessen';
import { stoffAus } from '../../module/waermeschutz/regeln';
import type { Mitte } from '../baukasten/anpassung';

import { positionenGeholt, positionenZu } from '../positionen';
import { faktorVon } from '../umrechnung';
import { belegVorgabe, belegWaehlen, modellsicht, vergleichsaufbau } from '../gebaeudeeingabe';
import { befundeAn } from '../schadstoffe';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from '../unterbau/abgleich';
import { GENERATOR, istGefuehrt } from '../../module/gebaeudewissen/gefuehrt';
import { DACH_IM_PLAN, WAND_IM_PLAN } from '../../module/gebaeudewissen/planwand';
import { NEUBAU_VORLAGEN, istNeubau } from '../../module/gebaeudewissen/neubau';
import { ANBAU_VORLAGEN, istAufstockung, istErzeugt, type Anbau } from '../../module/gebaeudewissen/anbau';
import { HUELLTEILE, INNEN_VORLAGEN, innenAus, type Innenstand } from '../../module/gebaeudewissen/innen';
import { MIT_SCHICHTEN, PLANARTEN, artenAb, eigeneArten, istPlanteil, planSchichten, planVon, planmasse, zeigtGanzes } from '../../module/gebaeudewissen/plan';
import { mitWarteHinweis, rufOhneUhr } from '../unterbau/api';
import { vomServer } from '../unterbau/vomserver';
import type { LandesHaus } from '../../kern/landeshaus';
import { folge } from '../../module/gebaeudewissen/gebaeudeteile';
import { zahlFest } from '../../kern/werttext';

const STAERKEN = [0, 12, 14, 16, 18, 20, 24];
/** Woran eine Aussage hängt, die nicht für das ganze Gebäude gilt. */
export interface Ort { art: 'zone' | 'geschoss' | 'gebaeudeteil'; id: string }
/** „12 bis 15“ – oder eine Zahl, wenn beide Enden gleich zu lesen sind. */
export const spanne = (b: { von: number; mitte: number; bis: number } | null, f: (n: number) => string): string => (!b ? '–' : f(b.von) === f(b.bis) ? f(b.mitte) : `${f(b.von)} bis ${f(b.bis)}`);
/** An welchem Gebäude der Assistent gerade arbeitet, je Version – ohne Wahl am ersten; „neu“: eines kommt dazu. */
const [gewaehlt, setGewaehlt] = createSignal<{ version: string; id: string } | null>(null);
/** Der Beleg zu einer Antwort – mit `id` ein vorhandener, sonst der mit dieser Quelle (entsteht, wenn es ihn nicht gibt). */
interface BelegDazu { id?: string; stufe: Stufe; methode: string; quelle: string }
export function wissenRechnung(p: Mitte) {
  const gebaeudeDa = () => [...lebendeMit('gebaeude', 'version', String(p.fest().version ?? ''))].sort(folge);
  const wahl = () => (gewaehlt()?.version === String(p.fest().version ?? '') ? gewaehlt()!.id : ''), gebaeudeWaehlen = (id: string) => setGewaehlt({ version: String(p.fest().version ?? ''), id });
  const gebaeude = () => (wahl() === 'neu' ? undefined : gebaeudeDa().find((g) => g.id === wahl()) ?? gebaeudeDa()[0]);
  // wofür das Ergebnis gebraucht wird – gewählt am Gebäude; danach richtet sich, was gefragt wird
  const zwecke = createMemo(() => { const w = gebaeude()?.werte.zwecke, l = Array.isArray(w) ? w.map(String) : typeof w === 'string' && w ? w.split(',') : []; return l.length ? l : ['kosten']; });
  // Was bekannt und entschieden ist, steht als Angabe am Gebäude (ohne Träger: gilt für das ganze Haus) – die Ansicht liest es von dort und schreibt es dorthin
  const version = () => String(p.fest().version ?? '');
  const hid = () => gebaeude()?.id ?? 'gebaeude';
  const belegZeilen = createMemo(() => { const g = gebaeude(); return g ? lebendeMit('beleg', 'projekt', String(g.werte.projekt ?? '')) : []; });
  const belege = createMemo(() => belegeAusZeilen(belegZeilen()));
  // alle Aussagen am Gebäude – und davon die, die jemand gesagt hat (ohne die Annahmen aus den Bibliotheken, die der Server nachführt)
  const amGebaeude = createMemo(() => { const g = gebaeude(); return g ? lebendeMit('angabe', 'gebaeude', g.id).filter((z) => !z.werte.traeger) : []; });
  const gespeichert = createMemo(() => eigeneZeilen(amGebaeude(), belege()));
  // ein Neubau hat keinen Bestand: Was dazu gesagt wird, gilt für den geplanten Zustand
  const neubau = createMemo(() => { const g = gebaeude(); return !!g && istNeubau(g.werte); });
  const eigene = (eig: string, zustand = neubau() ? 'ziel' : 'bestand') => gespeichert().find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand);
  const wort = (eig: string) => String(eigene(eig)?.werte.wort ?? '');
  const baujahr = () => (Number(eigene('baujahr')?.werte.zahl) ? String(Number(eigene('baujahr')!.werte.zahl)) : wort('baujahr')), region = () => (wort('landesteil') || 'nord') as Region, bauart = () => wort('bauart'), gedaemmt = () => wort('gedaemmt');
  // die Bauzeit: die gewählte Baualtersklasse als Spanne, mit einem Jahr mitten darin für Häufigkeiten und Pauschalwerte
  const zeit = createMemo(() => bauzeit(Number(baujahr()) || baujahr()));
  const ziel = () => String(Number(eigene('daemmung_cm', 'ziel')?.werte.zahl ?? 0));
  /** Was hier geantwortet wurde – ohne das, was aus dem 3D-Gebäudemodell des Landes, aus einem Plan oder einer Unterlage kommt: Das bleibt neben einer Antwort stehen (und gilt wieder, wenn sie geht). */
  const vomLand = (z: { werte: Werte }) => belege().get(String(z.werte.beleg ?? ''))?.kennung === LANDESMODELL;
  const ausPlanDatei = (z: { werte: Werte }) => !!belege().get(String(z.werte.beleg ?? ''))?.kennung?.startsWith(IFC_BELEG);
  const ausUnterlage = (z: { werte: Werte }) => !!belege().get(String(z.werte.beleg ?? ''))?.kennung?.startsWith(UNTERLAGE);
  const geantwortet = (eig: string, zustand = 'bestand', beleg?: string) => gespeichert().find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand && ((!vomLand(z) && !ausPlanDatei(z) && !ausUnterlage(z)) || z.werte.beleg === beleg));
  /** Ein Plan zeigt das Haus nur für „Geplant“, und zum Bestand ist nichts gesagt: Es wird neu gebaut – solange niemand etwas anderes gewählt hat. */
  const nurGeplant = () => !neubau() && gespeichert().some((z) => z.werte.zustand === 'ziel' && ausPlanDatei(z)) && !gespeichert().some((z) => z.werte.zustand === 'bestand');
  /** Was eine Quelle am Gebäude gemessen hat und gilt (Geschosse, Grundfläche): der Wert und woher – fürs Feld in Schritt 1. */
  const gemessen = (eig: string, zustand?: string) => { const z = eigene(eig, zustand), n = Number(z?.werte.zahl); return z && n > 0 ? { wert: n, woher: vomLand(z) ? 'aus dem 3D-Gebäudemodell des Landes' : ausPlanDatei(z) ? 'aus dem Plan' : ausUnterlage(z) ? 'aus einer Unterlage' : 'hier angegeben' } : null; };
  /** Der Beleg einer Antwort: einer je Quelle im Projekt – gibt es ihn schon, zeigt die Aussage auf ihn, sonst entsteht er im selben Schritt. */
  const belegFuer = (o: BelegDazu): { id: string; befehle: Vorlage[] } => {
    if (o.id) return { id: o.id, befehle: [] };   // im Fenster „Woher weißt du das?“ gewählt oder eben angelegt
    const da = belegZeilen().find((b) => b.werte.quelle === o.quelle && b.werte.methode === o.methode && b.werte.stufe === o.stufe); if (da) return { id: da.id, befehle: [] };
    const id = crypto.randomUUID(); return { id, befehle: [{ objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt: gebaeude()?.werte.projekt ?? null, quelle: o.quelle, methode: o.methode, stufe: o.stufe } }] };
  };
  /** Antworten setzen (leer: zurück auf „unbekannt“), alle in einem Schritt. Die Aussage zu dieser Eigenschaft wird geändert, nicht gelöscht und neu angelegt:
   *  Am Server ist das ein Befehl – die Bauteile im Gebäudemodell folgen dem Stand danach, einen Zwischenstand „unbekannt“ gibt es nicht.
   *  `an`: Sie gelten nicht für das ganze Gebäude, sondern hängen an einer Wohnung, einem Geschoss oder einem Anbau. */
  function setzeAlle(antworten: [eigenschaft: string, wert: string | number][], o: BelegDazu & { zustand?: 'ziel'; titel: string; einheit?: string; an?: Ort; /** eine Aussage, die mit der alten Wahl hinfällig ist (die Leistung der anderen Heizung) */ hinfaellig?: string }): void {
    const g = gebaeude(); if (!g) return;
    const z = { projekt: g.werte.projekt ?? null, version: version() }, zustand = o.zustand ?? 'bestand', alteFolge = o.hinfaellig ? eigene(o.hinfaellig, zustand) : undefined, beleg = belegFuer(o);
    const befehle = antworten.flatMap(([eig, wert]): Vorlage[] => {
      const alt = o.an ? lebendeMit('angabe', 'traeger', o.an.id).find((x) => x.werte.eigenschaft === eig && x.werte.zustand === zustand) : geantwortet(eig, zustand, beleg.id);
      if (wert === '') return alt ? [{ objekt: 'angabe', art: 'loeschen', objektId: alt.id }] : [];
      const inhalt = { ...(typeof wert === 'number' ? { zahl: wert, wort: '', einheit: o.einheit ?? 'cm' } : { wort: wert, zahl: null, einheit: '' }), beleg: beleg.id,
        seit: null, gewicht: null, bestaetigt: false };   // eine neue Antwort ist eine neue Angabe: nichts von der alten bleibt daran hängen
      return [alt ? { objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: inhalt } : { objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, ...(o.an ? { traeger: o.an.id, traeger_art: o.an.art } : { gebaeude: g.id }), eigenschaft: eig, zustand, ...inhalt } }];
    });
    const alle = [...(antworten.some(([, wert]) => wert !== '') ? beleg.befehle : []), ...befehle, ...(alteFolge ? [{ objekt: 'angabe', art: 'loeschen' as const, objektId: alteFolge.id }] : [])];
    if (alle.length) ausfuehrenMehrere(alle, o.titel);
  }
  const setze = (eig: string, wert: string | number, o: Parameters<typeof setzeAlle>[1]): void => setzeAlle([[eig, wert]], o);
  // Maße aus dem 3D-Gebäudemodell des Landes: ein Beleg je Projekt, je Maß eine Aussage – ein zweites Mal geholt ändert dieselben
  const [landFenster, setLandFenster] = createSignal(false), landZeilen = createMemo(() => gespeichert().filter(vomLand));
  const landWert = (eig: string) => { const z = landZeilen().find((x) => x.werte.eigenschaft === eig); return z ? Number(z.werte.zahl) : null; };
  /** Der Name eines geänderten Bauteils → die Anlage, wenn es eine ist. */
  const anlageVon = (name: string): Anlage | undefined => (Object.keys(ANLAGEN) as Anlage[]).find((a) => ANLAGEN[a].name === name);
  /** Woraus die Schätzung die Größe nimmt – dieselbe Reihenfolge wie dort (module/gebaeudemodell/schaetzung.ts). */
  const groesseAus = () => { const g = gebaeude()?.werte; return Number(g?.bgf) ? 'Brutto-Grundfläche' : Number(g?.wohnflaeche) ? 'Wohnfläche' : 'Grundfläche'; };
  function landUebernehmen(h: LandesHaus) {
    const g = gebaeude(); if (!g) return;
    const da = belegZeilen().find((b) => b.werte.kennung === LANDESMODELL), beleg = da?.id ?? crypto.randomUUID(), alt = landZeilen();
    const werte: [string, number | string | null, string][] = [[HAUSMASS.grund, h.grundflaeche, 'm²'], ['haus_umfang_m', h.umfang, 'm'], [HAUSMASS.fassade, h.fassade, 'm²'], [HAUSMASS.giebel, h.giebel, 'm²'], [HAUSMASS.dach, h.dachflaeche, 'm²'],
      ['traufhoehe_m', h.traufe, 'm'], ['firsthoehe_m', h.first, 'm'], ['dachform', h.dachform, ''], ['dachneigung', h.neigung, '°']];
    const kopf = { quelle: '3D-Gebäudemodell des Landes (LoD2, Geobasis NRW)', methode: 'plan', stufe: 'B', datum: h.stand || null };
    ausfuehrenMehrere([
      da ? { objekt: 'beleg', art: 'aendern' as const, objektId: beleg, werte: { datum: kopf.datum } } : { objekt: 'beleg', art: 'anlegen' as const, objektId: beleg, werte: { projekt: g.werte.projekt ?? null, kennung: LANDESMODELL, ...kopf } },
      ...werte.flatMap(([eigenschaft, w, einheit]): Vorlage[] => { const z = alt.find((x) => x.werte.eigenschaft === eigenschaft);
        if (w == null) return z ? [{ objekt: 'angabe', art: 'loeschen' as const, objektId: z.id }] : [];
        const inhalt = typeof w === 'number' ? { zahl: w, wort: '', einheit } : { wort: w, zahl: null, einheit: '' };
        return [z ? { objekt: 'angabe', art: 'aendern' as const, objektId: z.id, werte: inhalt } : { objekt: 'angabe', art: 'anlegen' as const, objektId: crypto.randomUUID(), werte: { projekt: g.werte.projekt ?? null, version: version(), gebaeude: g.id, eigenschaft, zustand: 'bestand', beleg, ...inhalt } }]; }),
    ], 'Maße aus dem 3D-Gebäudemodell des Landes übernehmen');
    setLandFenster(false);
  }
  const landEntfernen = () => ausfuehrenMehrere(landZeilen().map((z) => ({ objekt: 'angabe', art: 'loeschen' as const, objektId: z.id })), 'Maße aus dem 3D-Gebäudemodell des Landes entfernen');
  /** Woher die nächsten Antworten kommen: der für das Projekt gewählte Beleg („Eingaben gelten als …“) – null: Es ist noch keiner gewählt. */
  const antwortBeleg = (): BelegDazu | null => { const b = sicht.beleg?.[belegVorgabe(String(gebaeude()?.werte.projekt ?? '')) ?? '']; return b && !b.geloescht ? { id: b.id, stufe: b.werte.stufe as Stufe, methode: String(b.werte.methode), quelle: String(b.werte.quelle) } : null; };
  /** Eine Antwort mit ihrem Beleg speichern. Ist noch keiner gewählt, geht zuerst „Woher weißt du das?“ auf (Entscheidung von Matthias, 23.12.2026) – wie bei jeder Eingabe im Gebäudemodell. */
  const mitBeleg = (dann: (b: BelegDazu) => void): void => { const b = antwortBeleg(); if (b) dann(b); else belegWaehlen(String(gebaeude()?.werte.projekt ?? ''), () => dann(antwortBeleg()!)); };
  // zurück auf „unbekannt“ braucht keinen neuen Beleg: Die Aussage geht, mit der sie da stand
  const belegVon = (eig: string) => { const b = sicht.beleg?.[String(geantwortet(eig)?.werte.beleg ?? '')]?.werte; return { stufe: (b?.stufe ?? 'D') as Stufe, methode: String(b?.methode ?? ''), quelle: String(b?.quelle ?? '') }; };
  const vorOrt = (eig: string, titel: string, einheit?: string) => (w: string | number) => (w === '' ? setze(eig, w, { ...belegVon(eig), titel }) : mitBeleg((b) => setze(eig, w, { ...b, titel, ...(einheit != null ? { einheit } : {}) })));

  // Bauteilvorlagen und Bestandsaufbauten aus den Katalogen; die Positionen dazu (Preise, Zeitansätze) über dieselben Bausteine wie die
  // Kostenberechnung: Positionsdatenbank nach Nummer, Preise auf heute und die Region umgerechnet (Baupreisindex, Regionalfaktor des Projekts
  // oder Büros, Verrechnungslöhne) – so kosten die Bauteile im Gebäudemodell in den Baukosten, was hier gerechnet wird
  // … ein Neubau braucht dazu die Vorlagen, aus denen er entstehen kann, ein Haus im Bestand die für den Ausbau innen und für einen Anbau
  const [kataloge] = vomServer(() => (neubau() ? 'neubau' : 'bestand'), async (wofuer) => {
    const mehr = wofuer === 'neubau' ? NEUBAU_VORLAGEN : [...new Set([...INNEN_VORLAGEN, ...ANBAU_VORLAGEN])];
    // alle Einträge, Seite für Seite (der Server gibt höchstens eine Seite auf einmal)
    const eintraege = async (liste: string, frage = '') => { const aus: Werte[] = [];
      for (;;) { const s = await rufOhneUhr<{ gesamt: number; zeilen: { werte: Werte }[] }>(`/api/nachschlagen/${liste}?von=${aus.length}${frage}`); aus.push(...s.zeilen.map((z) => z.werte)); if (!s.zeilen.length || aus.length >= s.gesamt) return aus; } };
    const [vorlagen, bestand, haeufig, streuung, studien] = await Promise.all([eintraege('bauteilvorlage', `&codes=${encodeURIComponent(JSON.stringify(vorlagenNummern(mehr)))}`), eintraege('bestandsaufbau'), eintraege('haeufigkeit'), eintraege('preisstreuung'), eintraege('vergleichswert')]);
    return { ...vorlagenAus(vorlagen, mehr), bestand: bestandsaufbautenAus(bestand), haeufigkeiten: haeufigkeitenAus(haeufig), markt: preisstreuungAus(streuung), vergleich: vergleichswerteAus(studien) };
  }, null);
  const nummern = createMemo(() => positionsnummern(kataloge()?.vorlagen ?? null));
  const preise = createMemo(() => { const k = kataloge(); if (!k) return null; const projekt = String(gebaeude()?.werte.projekt ?? ''), je = positionenAus(Object.values(positionenZu(nummern())), (w) => faktorVon(w, projekt || undefined)); return { ...k, je, fehlen: [GERUEST, BANK_SCHMAL].filter((c) => !je.has(c)) }; });
  const preiseKommen = () => kataloge.loading || !positionenGeholt(nummern());
  // keine der Nummern gefunden: Fehlt die Positionsdatenbank ganz, oder fehlen nur diese Nummern? Gefragt wird nur in diesem Fall –
  // „fehlt“ heißt deshalb: gefragt, und es gibt keinen Eintrag (ohne Frage ist die Datenbank da)
  const nichtsGefunden = () => !preiseKommen() && preise()?.je.size === 0;
  const [datenbankGefragt] = vomServer(nichtsGefunden, async () => (await rufOhneUhr<{ gesamt: number }>('/api/nachschlagen/position?anzahl=1')).gesamt > 0, true);
  const datenbankFehlt = () => nichtsGefunden() && datenbankGefragt() === false;
  // woraus die neue Dämmung der Fassade sein kann, und die Dämmstärken, die der Baukasten zum gewählten Stoff anbietet
  const fassadenstoffe = createMemo(() => fassadenwahl(preise()?.vorlagen?.fassade));
  const fassadenstoff = () => String(eigene(DAEMMSTOFF, 'ziel')?.werte.wort ?? '') || DAEMMSTOFF_UEBLICH;
  const fassadenstoffText = () => fassadenstoffe().find((x) => x.wert === fassadenstoff())?.text ?? FASSADENSTOFFE[fassadenstoff()]?.name ?? fassadenstoff();
  const staerken = createMemo(() => { const cm = fassadenstoffe().find((x) => x.wert === fassadenstoff())?.staerken ?? []; return cm.length ? [0, ...cm] : STAERKEN; });

  // Rechenwerte der Baustoffe aus dem Katalog, unter ihrer Kennung
  const baustoffe = createMemo(() => Object.fromEntries(lebende('baustoff').filter((x) => x.werte.kennung).map((x) => [String(x.werte.kennung), stoffAus(x.werte)])));
  // die Bestandsaufbauten, für die Bauzeit dieses Hauses gelesen: was damals üblich war, und der amtliche Pauschalwert dieser Zeit
  const bestand = createMemo((): Bestandsbibliothek | null => bestandFuer(preise()?.bestand, zeit() ?? null));
  // wie oft es was im Bestand gibt (Katalog „Baualtersklassen“)
  // … dazu die Umgebung der Baustelle (Zensus 2022), wie sie am Projekt steht. Steht zur Anschrift des Projekts noch keine da, holt sie der Server –
  // sie kommt als Änderung am Projekt zurück; `grund`: warum es keine gibt (die Anschrift wurde nicht gefunden)
  const projektZeile = () => { const p = sicht.projekt?.[String(gebaeude()?.werte.projekt ?? '')]; return p && !p.geloescht ? p : undefined; };
  const [umgebungGeholt] = vomServer(() => { const p = projektZeile(), fuer = p ? umgebungFuer(p.werte) : ''; return !!p && !!fuer && umgebungLesen(p.werte.umgebung)?.fuer !== fuer && navigator.onLine && p.id; },
    (projekt) => rufOhneUhr<{ geholt: boolean; katalog?: boolean; grund?: string }>('/api/grundstueck/zensus', { projekt }), null);
  const haeufigkeiten = createMemo((): Haeufigkeiten => mitUmgebung(preise()?.haeufigkeiten ?? [], projektZeile()?.werte.umgebung));
  /** Womit in der Umgebung geheizt wird – oder warum das Bauportal es nicht weiß. Null: Es gibt nichts dazu zu sagen (kein Wohnhaus, keine Anschrift). */
  const umgebung = createMemo((): { wovon: string; fundstelle: string; anteile: [string, number][] } | { grund: string } | null => {
    const art = (['efh', 'mfh'] as const).find((x) => x === gebaeude()?.werte.nutzung), p = projektZeile();
    if (!art || !p) return null;
    const u = energieDerUmgebung(haeufigkeiten(), zeit()?.jahr, art), geholt = umgebungGeholt();
    return u ?? (!umgebungFuer(p.werte) ? { grund: 'Das Projekt hat keine Anschrift – ohne sie kennt das Bauportal die Umgebung nicht.' } : geholt?.grund ? { grund: geholt.grund } : geholt?.katalog === false ? { grund: 'Der Katalog „Zensus 2022“ ist nicht eingespielt (Verwaltung → Updates).' }
      : umgebungLesen(p.werte.umgebung) ? { grund: `In der Umgebung zählt der Zensus weniger als ${MINDESTENS} Wohngebäude – zu wenige für eine Aussage.` } : null);
  });
  // der Katalog des Rechenkerns und das Haus (Elemente und Aussagen) – dieselben Funktionen nutzt der Server, wenn er die Bauteile nachführt
  const katalogOhne = createMemo((): Katalog | null => { const x = preise(); return x && !x.veraltet ? katalogAus({ positionen: x.je, vorlagen: x.vorlagen, bestand: x.bestand, haeufigkeiten: x.haeufigkeiten, markt: x.markt, baustoffe: baustoffe() }, zeit() ?? null, {}, neubau()) : null; });
  // dazu, was zu Schadstoffen festgestellt ist: Ein neuer Befund rechnet nur das Bauteil neu, an dem er hängt
  const befunde = createMemo(() => befundeAus(gespeichert()), undefined, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  const katalog = createMemo((): Katalog | null => { const k = katalogOhne(); return k && { ...k, befunde: befunde() }; });
  /** Bausteine, wie sie heute sind – auch wenn eine Planung an ihnen schon Geplantes sagt. */
  const heutig = (m: typeof bauteilModell, l: Zeile[]) => heuteAus(m, l, { angaben: (id) => lebendeMit('angabe', 'traeger', id), beziehungen: (id) => lebendeMit('beziehung', 'von', id), belege });
  // Außenwände, Fenster und Dachflächen dieses Gebäudes, die als Bauteile dastehen (aus einem Plan): Mit ihren Maßen wird gerechnet – wie auf dem Server
  const planZeilen = createMemo(() => { const v = String(p.fest().version ?? '');
    return v && hid() ? planVon(heutig(bauteilModell, lebendeMit('bauteil', 'version', v).filter((b) => PLANARTEN.includes(String(b.werte.art)))), lebendeMit('geschoss', 'version', v), hid(), lebendeMit('gebaeude', 'version', v).length === 1) : { bauteile: [], geschosse: [] }; });
  const plan = createMemo(() => { const teil = planZeilen();
    return teil.bauteile.length ? planmasse(teil.bauteile.map((b) => ({ id: b.id, werte: b.werte, beleg: b.beleg, ...(MIT_SCHICHTEN.includes(String(b.werte.art)) && b.werte.aufbau && !istGefuehrt(String(sicht.aufbau?.[String(b.werte.aufbau)]?.werte.kennung ?? '')) ? { schichten: planSchichten(heutig(schichtModell, lebendeMit('aufbau_schicht', 'aufbau', String(b.werte.aufbau)))) } : {}) })), teil.geschosse, zeigtGanzes(belege())) : undefined; });
  // Wohnungen, Geschosse und Räume dieses Gebäudes – und was in ihnen neu werden soll (Aussagen für den geplanten Zustand)
  const geschosse = createMemo(() => lebendeMit('geschoss', 'version', version()).filter((x) => x.werte.gebaeude === hid()).sort((x, y) => Number(x.werte.ebene ?? 0) - Number(y.werte.ebene ?? 0)));
  const zonen = createMemo(() => lebendeMit('zone', 'version', version()).filter((x) => x.werte.gebaeude === hid()).sort((x, y) => String(x.werte.name ?? '').localeCompare(String(y.werte.name ?? ''), 'de', { numeric: true })));
  const raeume = createMemo(() => { const an = new Set(geschosse().map((x) => x.id)); return lebendeMit('raum', 'version', version()).filter((x) => an.has(String(x.werte.geschoss ?? ''))); });
  const zieleAn = (traeger: string) => lebendeMit('angabe', 'traeger', traeger).filter((z) => z.werte.zustand === 'ziel' && (String(z.werte.eigenschaft).startsWith('innen_') || String(z.werte.eigenschaft) in HUELLTEILE));
  // … was an Boden, Wand und Decke eines Raums heute ist, Schicht für Schicht: der Eingang desselben Vergleichs, aus dem das Raumbuch am Server seine Leistungen führt
  const heute = (m: ReturnType<typeof modellsicht>) => (id: string) => { const wahl = schichtwahlen(aussagenAusZeilen(lebendeMit('angabe', 'traeger', id).filter((z) => schichtEigenschaftLesen(String(z.werte.eigenschaft))), belege()), id);
    return Object.fromEntries(['boden', 'wand', 'decke'].flatMap((rolle): [string, Raumstand][] => { const von = wechselVon(sicht.raum![id]!.werte, m.raumTeile(id), rolle)?.von; if (!von) return []; const befunde = befundeJeTraeger(befundeAn([von])).get(von); return [[rolle, { rolle, von: vergleichsaufbau(von), ...(wahl[rolle] ? { wahl: wahl[rolle] } : {}), ...(befunde ? { befunde } : {}) }]]; })); };
  const innen = createMemo((): Innenstand => innenAus(hid(), { heute: heute(modellsicht(version())), wohnung: gebaeude()?.werte.nutzung === 'wohnung', raeume: raeume(), zonen: zonen(), geschosse: geschosse(), aussagen: aussagenAusZeilen([...gespeichert().filter((z) => z.werte.zustand === 'ziel'), ...[...zonen(), ...geschosse()].flatMap((x) => zieleAn(x.id))], belege()),
    flaechen: raeume().flatMap((r) => lebendeMit('beziehung', 'von', r.id).filter((z) => z.werte.art === 'hat_aufbau').map((z) => ({ raum: r.id, rolle: String(z.werte.rolle ?? ''), zustand: String(z.werte.zustand), gefuehrt: z.herkunft?.nach === GENERATOR }))) }));
  // Anbauten an dieses Haus und Aufstockungen: Gebäudeteile mit dem, was an ihnen gesagt ist
  const anbauten = createMemo((): Anbau[] => lebendeMit('gebaeudeteil', 'version', version()).filter((t) => t.werte.gebaeude === hid() && istErzeugt(t.werte)).map((t) => ({ ...(t.beleg?.gebaeude ? { beleg: t.beleg.gebaeude } : {}), id: t.id, name: String(t.werte.name ?? '') || 'Anbau', werte: t.werte, zeilen: lebendeMit('angabe', 'traeger', t.id) })));
  /** Auf das Haus kommen Geschosse: Was am alten Dach geplant war, ist damit hinfällig. */
  const aufstockung = () => anbauten().find((t) => istAufstockung(t.werte));
  /** Ab dieser Ebene steht schon Stück für Stück da, was mit dem alten Dachgeschoss abzubrechen ist: Innenwände und Türen aus dem Plan, Aufbauten der Räume. */
  const erfasstAb = (ab: number): boolean => { const oben = new Set(geschosse().filter((x) => (geschossEbene(x.werte, ab) ?? -9) >= ab).map((x) => x.id)); return raeume().some((r) => oben.has(String(r.werte.geschoss)) && lebendeMit('beziehung', 'von', r.id).some((z) => z.werte.art === 'hat_aufbau' && z.werte.zustand === 'bestand'))
    || lebendeMit('bauteil', 'version', version()).some((b) => oben.has(String(b.werte.geschoss ?? '')) && ['innenwand', 'tuer'].includes(String(b.werte.art)) && !istGefuehrt(String(b.werte.kennung ?? ''))); };
  // Neubau: die Vorlagen und was schon als eigenes Bauteil dasteht; Bestand: was innen neu wird und was angebaut wird
  const stand = createMemo((): Neubaustand => { if (!neubau()) return { vorlagen: preise()?.vorlagen?.bau, innen: innen(), anbauten: anbauten(), ...(aufstockung() ? { artenAb: artenAb(lebendeMit('bauteil', 'version', version()), lebendeMit('geschoss', 'version', version()), hid(), gebaeudeDa().length === 1) } : {}) }; const v = version(); return { vorlagen: preise()?.vorlagen?.bau, arten: eigeneArten(lebendeMit('bauteil', 'version', v), lebendeMit('geschoss', 'version', v), hid(), gebaeudeDa().length === 1) }; });
  // Weiß niemand, ob das Dachgeschoss ausgebaut oder der Keller beheizt ist, sind mehrere Häuser möglich (faelle.ts): jedes für sich, das häufigste zuerst – es wird gezeigt
  const haeuser = createMemo(() => { const g = gebaeude(); return g ? faelleAus(g.werte, gespeichert(), !!bestand()?.unten, haeufigkeiten()).flatMap((fall) => { const haus = mitErfasstem((erfasst) => hausAus(g.werte, hid(), amGebaeude(), belege(), bestand(), haeufigkeiten(), plan(), fall.wahl, erfasst ? { ...stand(), dachgeschossErfasst: true } : stand()), erfasstAb); return haus ? [{ fall, haus }] : []; }) : []; });
  const aussagen = createMemo((): Haus | null => haeuser()[0]?.haus ?? null);
  /** Die Teile der Hülle über alle Fälle – gefragt und gewählt werden kann, was es in einem davon gibt. */
  const elemente = createMemo(() => [...new Map(haeuser().flatMap((h) => h.haus.elemente).map((e) => [e.id, e])).values()]);
  /** Was der Plan eindeutig zur Außenwand und zum Dach sagt (planwand.ts) – ohne das, wozu jemand selbst etwas gesagt hat. */
  const planSagt = createMemo(() => (aussagen()?.aussagen ?? []).filter((x) => x.element === hid() && x.id.endsWith('.plan') && [...WAND_IM_PLAN, ...DACH_IM_PLAN].includes(x.eigenschaft) && !eigene(x.eigenschaft)));
  const dachAusPlan = createMemo(() => aussagen()?.planTeile.get('dach')?.length ?? 0);
  const ausPlan = createMemo(() => [...(aussagen()?.planTeile ?? [])].reduce((n, [el, teile]) => n + (el.startsWith('wand.') ? teile.length : 0), 0));
  const teilplan = createMemo(() => [...(aussagen()?.planTeile.keys() ?? [])].some((el) => el.endsWith('.plan')));
  const fensterAusPlan = createMemo(() => [...(aussagen()?.planTeile ?? [])].reduce((n, [el, teile]) => n + (el.startsWith('fenster.') ? teile.length : 0), 0));
  // Fenster rechnen mit, wenn der Katalog sie führt (Bestandsaufbauten ab Fassung 2) und der Baukasten die Vorlagen dazu hat
  const mitFenster = createMemo(() => !!preise()?.vorlagen?.fenstertausch && (aussagen()?.elemente ?? []).some((e) => e.art === 'fenster'));
  // die Rahmen, die der Katalog zu dieser Verglasung kennt (ohne sie: zu allen) – und was schon festgestellt ist
  const rahmen = createMemo(() => { const f = bestand()?.fenster ?? {}, gewaehlt = f[wort('verglasung')];
    return [...new Set([...(gewaehlt ? [gewaehlt] : Object.values(f)).flatMap((v) => v.flatMap((x) => x.optionen.map((o) => o.w))), ...(wort('rahmen') ? [wort('rahmen')] : [])])]; });
  // Dach: Was über dem obersten Geschoss liegt und welche Form es hat, steht am Gebäude – fehlt es dort, wird hier danach gefragt
  const dachOben = () => wort('dach_oben') || String(gebaeude()?.werte.dach_oben ?? ''), dachformGesagt = () => wort('dachform') || String(gebaeude()?.werte.dachform ?? ''), dachform = () => dachformGesagt() || dachformUeblich(dachOben());
  /** Wird die Fassade neu gedämmt, steht der Sockel zur Wahl – auch, wo der geplante Aufbau aus einem Plan kommt (dann führt ihn der Server). */
  const mitSockel = createMemo(() => !!preise()?.vorlagen?.sockel && (!!eigene(SOCKEL, 'ziel') || haeuser().some((h) => h.haus.aussagen.some((x) => x.eigenschaft === SOCKEL_HOEHE)) || lebendeMit('leistung', 'version', version()).some((x) => x.werte.kennung === `${WECHSEL}sockel`)));
  const daecher = () => elemente().filter((e) => e.art === 'dach'), ausbau = createMemo(() => daecher().some((e) => e.kalt));
  const schraegen = createMemo(() => schraegenWahlen(preise()?.vorlagen?.dachschraege));
  const dachWahl = () => String(eigene('dach_verfahren', 'ziel')?.werte.wort ?? '');
  // die untere Grenze der Hülle: Was unter dem Erdgeschoss liegt, folgt aus den Angaben zum Keller am Gebäude – sagen sie es nicht, wird hier danach gefragt
  const keller = () => elemente().some((e) => e.art === 'kellerdecke'), kellerFrage = createMemo(() => { const w = gebaeude()?.werte; return !!bestand()?.unten && w?.nutzung !== 'wohnung' && !(w?.keller === 'ohne' || (w?.keller && w.kellernutzung)); });
  const decken = createMemo(() => { const d = bestand()?.unten?.kellerdecke[0]?.optionen ?? [], ueblich = d.filter((o) => o.ueblich); return [...new Set([...(ueblich.length ? ueblich : d).map((o) => o.w), ...(wort('kellerdecke') ? [wort('kellerdecke')] : [])])]; });
  // die Anlagen (Heizung, Lüftung, Solar): was heute da ist und was neu kommt, soweit der Baukasten dafür Vorlagen hat – eine einzelne Wohnung hat keine eigene
  const anlagen = createMemo(() => { const v = preise()?.vorlagen; return v && gebaeude()?.werte.nutzung !== 'wohnung' ? (Object.keys(ANLAGEN) as Anlage[]).flatMap((art) => (v[art] ? [{ art, a: ANLAGEN[art], vorlagen: v[art]! }] : [])) : []; });
  const neueAnlage = (art: Anlage) => String(eigene(art, 'ziel')?.werte.wort ?? '');
  // ein Wohngebäude: Seine Flächen folgen aus dem Flächenschätzverfahren (module/gebaeudewissen/flaechen.ts), solange kein Plan und kein Landesmodell sie zeigt
  const wohnhaus = () => ['efh', 'mfh'].includes(String(gebaeude()?.werte.nutzung ?? '')) && dachOben() !== 'staffel';
  // Teile der Hülle, deren Fläche noch aus den Hausmaßen folgt: Nur für sie zählen Drempel und Neigung
  const geschaetzt = (art: string) => (aussagen()?.elemente ?? []).some((e) => e.art === art && !aussagen()!.planTeile.has(e.id) && !aussagen()!.aussagen.some((x) => x.element === e.id && (x.eigenschaft === FLAECHE || x.eigenschaft === BRUTTO) && x.stufe <= 'B'));
  // Außenwände, die dastehen, mit denen aber nicht gerechnet wird – das steht am Ergebnis, sonst sähe es aus, als wirkte der Plan
  // … die Wände im Keller gehören nicht zur gerechneten Hülle: Sie stehen für sich da
  const kellerwaende = createMemo(() => { const unten = new Set(geschosse().filter((g) => (geschossEbene(g.werte) ?? 0) < 0).map((g) => g.id)); return planZeilen().bauteile.filter((b) => b.werte.art === 'aussenwand' && istPlanteil(b.werte) && unten.has(String(b.werte.geschoss ?? ''))).length; });
  const ungenutzt = createMemo(() => planZeilen().bauteile.filter((b) => b.werte.art === 'aussenwand' && istPlanteil(b.werte)).length - ausPlan() - kellerwaende());
  // Was zwischen zwei Klicks gleich bleibt, wird nicht neu gerechnet: Eine Antwort zum Dach lässt Wände und Decke stehen (Grenze: 50 ms je Klick)
  const merker_ = new Map<string, ReturnType<typeof merker>>(), merkJe = (fall: string) => { let m = merker_.get(fall); if (!m) merker_.set(fall, m = merker()); return m; };
  // Nach einer Antwort schreibt der Server erst die neuen Annahmen, dann ist das neue Ergebnis da. So lange steht das bisherige desselben Gebäudes – ohne es
  // verschwände die Seite für einen Augenblick und stünde danach wieder oben (24.12.2026)
  const annahmenKommen = () => haeuser().some((x) => x.haus.fehlend.length > 0);
  const gerechnet = createMemo<{ gebaeude: string | undefined; l: (ReturnType<typeof haeuser>[number]['fall'] & { d: Durchstich })[] } | null>((bisher) => { const l = haeuser(), k = katalog(), id = gebaeude()?.id; if (!l.length || !k) return null;
    if (annahmenKommen()) return bisher && bisher.gebaeude === id ? bisher : null;
    return { gebaeude: id, l: l.map(({ fall, haus }) => ({ ...fall, d: durchstich(haus.elemente, haus.aussagen, k, {}, 'kosten', VARIANTEN, merkJe(JSON.stringify(fall.wahl))) })) }; }, null);
  const rechnungen = () => gerechnet()?.l ?? null;
  createEffect(() => { if (gerechnet() && annahmenKommen()) { let fertig = () => {}; void mitWarteHinweis(() => new Promise<void>((r) => { fertig = r; })); onCleanup(() => fertig()); } });
  const d = createMemo(() => { const l = rechnungen(); return l ? zusammenlegen(l, hid(), 'kosten') : null; });
  /** Dachausbau: Reicht die Höhe für Aufenthaltsräume? Ein Hinweis – die Rechnung läuft weiter. */
  const raumhoehe = () => {
    const regel = `Aufenthaltsräume im Dach brauchen auf mindestens der Hälfte ihrer Fläche ${zahlFest(RAUMHOEHE.hoehe, 2)} m lichte Höhe, Flächen bis ${zahlFest(RAUMHOEHE.ohne, 2)} m zählen nicht mit (${RAUMHOEHE.quelle}).`;
    const neigung = Number(eigene('dachneigung')?.werte.zahl) || 0, drempel = eigene('drempel_m')?.werte.zahl, breite = Number(aussagen()?.aussagen.find((x) => x.element === 'dach' && x.eigenschaft === 'haus_breite')?.wert) || 0;
    const fehlt = [...(neigung ? [] : ['Dachneigung']), ...(drempel == null ? ['Drempelhöhe'] : [])]; if (fehlt.length) return `${regel} Ob das hier reicht, hängt an ${fehlt.join(' und ')} – noch nicht festgestellt.`;
    const n = anteilHoch(dachform() || 'sattel', breite, neigung, Number(drempel)); if (n == null) return `${regel} Bei dieser Dachform bitte am Schnitt prüfen.`;
    return `${regel} Hier sind es nach Neigung, Drempel und geschätzter Hausbreite (${zahlFest(breite, 1)} m) rund ${zahlFest(n * 100)} % – ${n >= RAUMHOEHE.anteil ? 'das reicht voraussichtlich' : 'das reicht voraussichtlich nicht'}. Kehlbalken, neue Bekleidung und Fußboden gehen davon noch ab.`;
  };
  // womit beim Rückbau zu rechnen ist – am gezeigten Haus
  const verdacht = createMemo(() => { const e = d(), k = katalog(), z = zeit(); return e && k && z ? verdachtAmHaus(k.schadstoffe ?? [], { wand: k.vorlagen.rueckbauFassade, dach: k.vorlagen.dachRueckbau, unten: k.vorlagen.daemmungRueckbau }, e.bauteile, z, befunde(), k.preis) : []; });
  // Entscheidung mit Alternativen: die beiden Wege fürs Dach nebeneinander – alles andere bleibt, wie es gerade gewählt ist.
  // Der Rechenkern stellt die Wege selbst nebeneinander und rechnet dafür nur das Dach.
  const dachwege = createMemo(() => {
    const x = aussagen(), r = rechnungen()?.[0]?.d;   // am gezeigten Haus: Über alle Fälle gemittelt sähe ein Weg billiger aus, als er ist
    if (!x || !r || !katalog()?.dach || !x.elemente.some((e) => e.art === 'dach' && !e.kalt)) return null;
    const [ohne, innen, aussen] = r.wege(`${hid()}.ziel_dach_verfahren`, ['keine', 'innen', 'aussen']);
    if (!ohne || !innen || !aussen) return null;
    const weg = (w: typeof ohne, titel: string) => ({ wie: String(w.wert), titel, mehr: (w.kosten?.mitte ?? 0) - (ohne.kosten?.mitte ?? 0), von: (w.kostenMarkt?.von ?? 0) - (ohne.kostenMarkt?.von ?? 0), bis: (w.kostenMarkt?.bis ?? 0) - (ohne.kostenMarkt?.bis ?? 0), u: w.uDachZiel, tage: (w.tage?.mitte ?? 0) - (ohne.tage?.mitte ?? 0) });
    return [weg(innen, 'von innen, zwischen den Sparren'), weg(aussen, 'von außen, auf den Sparren')];
  });
  // Prüffälle: was festgestellt ist oder ein Plan zeigt, gegen das, was für dieses Haus angenommen war (Aussagen, und je Wand und Dach die geschätzte Fläche)
  const pruefung = createMemo((): Prueffall[] => { const g = gebaeude(), h = aussagen(); if (!g || !h) return [];
    return prueffaelleAmHaus(g.werte, hid(), h, gespeichert(), bestand(), haeufigkeiten()); });
  const teilName = (id: string) => (id === hid() ? '' : `${([...zonen(), ...geschosse()].find((x) => ortElement(x.id) === id)?.werte.name as string | undefined) ?? (aussagen()?.elemente ?? []).find((e) => e.id === id)?.name ?? ''}: `);
  const feste = createMemo(() => (aussagen()?.aussagen ?? []).filter((x) => x.gewicht == null && !/^(neu_|innen_)/.test(x.eigenschaft)));   // was innen neu wird und der Anbau stehen in ihrem eigenen Kasten
  /** Warum gerade nichts gerechnet ist. */
  const warum = (): string => !neubau() && !baujahr() ? 'Bitte zuerst das Baujahr eintragen – daraus kommen die Häufigkeiten für Bauart und Dämmung.' : haeuser().some((h) => h.haus.fehlend.length) && katalog() ? 'Die Annahmen aus den Bibliotheken (Häufigkeiten der Bauzeit, Bestandsaufbauten) werden am Gebäude nachgeführt …' : aussagen() ? (preiseKommen() || datenbankGefragt.loading ? 'Preise aus den Baudaten werden geholt …' : datenbankFehlt() ? 'Auf diesem Server ist die Positionsdatenbank nicht eingespielt (Verwaltung → Updates → Positionsdatenbank → Einspielen) – ohne sie rechnet der Assistent nicht.' : preise()?.veraltet ? 'Der Bauteil-Baukasten auf diesem Server ist älter als Fassung 2 – bitte neu einspielen (Verwaltung → Updates → Bauteil-Baukasten → Einspielen). Erst ab Fassung 2 sagt jede Rückbau-Variante, welche Schichten sie abdeckt.' : !preise()?.vorlagen ? `Auf diesem Server fehlen die Bauteilvorlagen ${VORLAGE_WDVS} (WDVS EPS) und ${VORLAGE_RUECKBAU} (Rückbau WDVS/Fassade) – ohne sie rechnet der Assistent die Außenwand nicht (Verwaltung → Updates).` : !haeufigkeiten().length ? 'Auf diesem Server ist der Katalog „Baualtersklassen“ nicht eingespielt (Verwaltung → Updates → Baualtersklassen → Einspielen) – aus ihm kommen die Häufigkeiten für Bauart, Dämmung, Fenster und Heizung.' : !neubau() && !Object.keys(preise()?.bestand.wand ?? {}).length ? 'Auf diesem Server ist der Katalog „Bestandsaufbauten nach Baualter“ nicht eingespielt (Verwaltung → Updates → Bestandsaufbauten nach Baualter → Einspielen) – aus ihm kommt, wie die Außenwand gebaut ist.' : !neubau() && !zeit() ? 'Das gespeicherte Baujahr ist keine Baualtersklasse – bitte im ersten Schritt eintragen.' : !Object.keys(baustoffe()).length ? 'Auf diesem Server ist der Katalog „Baustoffe (Wärmeschutz)“ nicht eingespielt (Verwaltung → Updates → Baustoffe (Wärmeschutz) → Einspielen) – aus ihm kommen die Rechenwerte der Schichten des Bestands.' : baustoffeVeraltet(baustoffe()) ? 'Der Katalog „Baustoffe (Wärmeschutz)“ auf diesem Server ist älter als Fassung 2 – bitte neu einspielen (Verwaltung → Updates → Baustoffe (Wärmeschutz) → Einspielen). Ihm fehlen Rechenwerte für vorhandene Dämmung.' : `In der Positionsdatenbank fehlen die Nummern ${preise()!.fehlen.join(', ')} – ohne Gerüst und Fensterbank rechnet der Assistent nicht.`) : 'Dem Gebäude fehlen Angaben zur Größe (Wohnfläche und Geschosse).';
  /** Der Beleg dieser Quelle im Projekt, wenn es ihn schon gibt. */
  const belegIm = (projekt: string, q: { stufe: string; methode: string; quelle: string }): string | undefined => lebendeMit('beleg', 'projekt', projekt).find((b) => b.werte.quelle === q.quelle && b.werte.methode === q.methode && b.werte.stufe === q.stufe)?.id;
  return { umgebung, mitSockel, nurGeplant, setzeAlle, belegFuer, innen, anbauten, aufstockung, geschosse, zonen, raeume, zieleAn, neubau, haeufigkeiten, gebaeudeDa, gebaeudeWaehlen, warum, belegIm, antwortBeleg, mitBeleg, dachformGesagt, gebaeude, zwecke, version, hid, belegZeilen, belege, amGebaeude, gespeichert, eigene, wort, baujahr, region, bauart, gedaemmt, zeit, ziel, vomLand, geantwortet, setze, landFenster, setLandFenster, landZeilen, landWert, gemessen, kellerwaende, anlageVon, groesseAus, landUebernehmen, landEntfernen, vorOrt, preise, preiseKommen, datenbankFehlt, staerken, fassadenstoffe, fassadenstoff, fassadenstoffText, bestand, katalog, haeuser, aussagen, elemente, planSagt, dachAusPlan, ausPlan, teilplan, fensterAusPlan, mitFenster, rahmen, dachOben, dachform, daecher, ausbau, schraegen, dachWahl, keller, kellerFrage, decken, anlagen, neueAnlage, wohnhaus, geschaetzt, ungenutzt, d, raumhoehe, verdacht, dachwege, pruefung, teilName, feste };
}
export type WissenRechnung = ReturnType<typeof wissenRechnung>;
