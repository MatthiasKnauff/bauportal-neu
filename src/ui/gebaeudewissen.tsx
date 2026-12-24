// Gebäudewissen (Versuch, 22.12.2026): der Durchstich des neuen Gebäudemodells zum Ansehen – die Außenwände eines Gebäudes als
// Aussagen mit Beleg, mehrere plausible Gebäude zugleich, Bandbreiten für U-Wert, Kosten und Dauer, Rückfragen nach Wirkung und
// der LV-Entwurf mit Schranke. Rechnung: module/gebaeudewissen (ohne KI). Größe aus der Größenschätzung, Preise und Zeitansätze aus den
// Baudaten (Positionsdatenbank, nach Nummer), der Bestand der Außenwand aus dem Katalog „Bestandsaufbauten nach Baualter“. Was hier gewählt wird, steht als Angabe mit Beleg am Gebäude (Objekte angabe, beleg) – mit Rückgängig.
import { For, Match, Show, Switch, createMemo, createSignal } from 'solid-js';
import type { Vorlage } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { euro0 } from '../kern/werttext';
import { STUFE, belegeAusZeilen, type Stufe } from '../module/gebaeudewissen/aussagen';
import { zusammenlegen } from '../module/gebaeudewissen/faelle';
import type { Bestandsbibliothek } from '../module/gebaeudewissen/bestand';
import { schraegenWahlen, vonInnen } from '../module/gebaeudewissen/dachbau';
import { fensterWahlen } from '../module/gebaeudewissen/fenster';
import { kellerWahlen } from '../module/gebaeudewissen/unten';
import { ANLAGEN, anlagenWahlen, type Anlage } from '../module/gebaeudewissen/technik';
import { BEFUNDTEILE, befundEigenschaft, befundeAus, verdachtAmHaus } from '../module/gebaeudewissen/schadstoffe';
import { SCHADSTOFFE } from '../module/gebaeudewissen/schichtarten';
import { RAUMHOEHE, anteilHoch } from '../module/gebaeudewissen/raumhoehe';
import { BAUALTER, DACHGESCHOSS, KELLER, bauzeit, type Region } from '../module/gebaeudewissen/haeufigkeiten';
import { BANK_SCHMAL, GERUEST, HAUSMASS, KOLONNE, LANDESMODELL, VARIANTEN, VORLAGEN, VORLAGE_DACHSCHRAEGE, VORLAGE_DAEMMUNG_AB, VORLAGE_FENSTER, VORLAGE_FENSTERAUSBAU, VORLAGE_KELLERDECKE, VORLAGE_RUECKBAU, VORLAGE_WDVS, bestandFuer, bestandsaufbautenAus, angenommenFuer, eigeneZeilen, faelleAus, hausAus, katalogAus, positionenAus, positionsnummern, vorlagenAus, type Haus } from '../module/gebaeudewissen/haus';
import { getroffen, prueffaelle, type Prueffall } from '../module/gebaeudewissen/pruefung';
import { GUENSTIGSTES, PREIS_QUELLE } from '../module/gebaeudewissen/preisstreuung';
import { BRUTTO, FLAECHE, OGD_STAERKEN, durchstich, merker, type Katalog } from '../module/gebaeudewissen/wand';
import { stoffAus } from '../module/waermeschutz/regeln';
import type { Mitte } from './baukasten/anpassung';
import { Wahl } from './fensterbau';
import { positionenGeholt, positionenZu } from './positionen';
import { faktorVon } from './umrechnung';
import { ausfuehrenMehrere, lebende, lebendeMit } from './unterbau/abgleich';
import { EINHEIT, NAME, WERT, nameDer, wertText } from '../module/gebaeudewissen/namen';
import { NACHBARSCHAFT, QUELLE_FLAECHEN } from '../module/gebaeudewissen/flaechen';
import { PLANARTEN, istPlanteil, planVon, planmasse, zeigtGanzes } from '../module/gebaeudewissen/plan';
import { rufOhneUhr } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';
import type { LandesHaus } from '../kern/landeshaus';
import { LandeshausFenster } from './landeshaus';

const STAERKEN = [0, 12, 14, 16, 18, 20, 24];
const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });

// Der Bestand der Außenwand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (je Bauart ein Eintrag), die Rechenwerte der
// Baustoffe aus dem Katalog „Baustoffe (Wärmeschutz)“.
const MAUERMASSE = [24, 30, 36.5, 49];   // übliche Wanddicken zum Anklicken, neben denen des Katalogs
const AENDERUNG: Record<string, string> = { bleibt: 'bleibt', neu: 'neu', ersetzt: 'ersetzt', entfaellt: 'entfällt', erneuert: 'erneuern' };
const DREMPEL = [0, 0.3, 0.5, 0.8, 1, 1.25, 1.5, 1.8];
/** „a, b und c“ – leere fallen weg. */
const aufzaehlen = (teile: string[]): string => { const t = teile.filter(Boolean); return t.length > 1 ? `${t.slice(0, -1).join(', ')} und ${t.at(-1)}` : t[0] ?? ''; };
const GENAU: Record<string, string> = { A: 'Standard', B: 'üblich', C: 'stark abhängig' };

export function Gebaeudewissen(p: Mitte) {
  const gebaeude = () => lebendeMit('gebaeude', 'version', String(p.fest().version ?? ''))[0];
  const [zweck, setZweck] = createSignal<'kosten' | 'u'>('kosten');
  // Was bekannt und entschieden ist, steht als Angabe am Gebäude (ohne Träger: gilt für das ganze Haus) – die Ansicht liest es von dort und schreibt es dorthin
  const version = () => String(p.fest().version ?? '');
  const hid = () => gebaeude()?.id ?? 'gebaeude';
  const belegZeilen = createMemo(() => { const g = gebaeude(); return g ? lebendeMit('beleg', 'projekt', String(g.werte.projekt ?? '')) : []; });
  const belege = createMemo(() => belegeAusZeilen(belegZeilen()));
  // alle Aussagen am Gebäude – und davon die, die jemand gesagt hat (ohne die Annahmen aus den Bibliotheken, die der Server nachführt)
  const amGebaeude = createMemo(() => { const g = gebaeude(); return g ? lebendeMit('angabe', 'gebaeude', g.id).filter((z) => !z.werte.traeger) : []; });
  const gespeichert = createMemo(() => eigeneZeilen(amGebaeude(), belege()));
  const eigene = (eig: string, zustand = 'bestand') => gespeichert().find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand);
  const wort = (eig: string) => String(eigene(eig)?.werte.wort ?? '');
  const baujahr = () => wort('baujahr'), region = () => (wort('landesteil') || 'nord') as Region, bauart = () => wort('bauart'), gedaemmt = () => wort('gedaemmt');
  // die Bauzeit: die gewählte Baualtersklasse als Spanne, mit einem Jahr mitten darin für Häufigkeiten und Pauschalwerte
  const zeit = createMemo(() => bauzeit(baujahr()));
  const ziel = () => String(Number(eigene('daemmung_cm', 'ziel')?.werte.zahl ?? 0));
  /** Was hier geantwortet wurde – ohne das, was aus dem 3D-Gebäudemodell des Landes kommt: Das bleibt neben einer Antwort stehen (und gilt wieder, wenn sie geht). */
  const vomLand = (z: { werte: Werte }) => belege().get(String(z.werte.beleg ?? ''))?.kennung === LANDESMODELL;
  const geantwortet = (eig: string, zustand = 'bestand') => gespeichert().find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand && !vomLand(z));
  /** Eine Antwort setzen (leer: zurück auf „unbekannt“). Die Aussage zu dieser Eigenschaft wird geändert, nicht gelöscht und neu angelegt:
   *  Am Server ist das ein Befehl – die Bauteile im Gebäudemodell folgen dem Stand danach, einen Zwischenstand „unbekannt“ gibt es nicht. */
  function setze(eig: string, wert: string | number, o: { zustand?: 'ziel'; stufe: Stufe; methode: string; quelle: string; titel: string; einheit?: string; /** eine Aussage, die mit der alten Wahl hinfällig ist (die Leistung der anderen Heizung) */ hinfaellig?: string }): void {
    const g = gebaeude(); if (!g) return;
    const z = { projekt: g.werte.projekt ?? null, version: version() }, alt = geantwortet(eig, o.zustand ?? 'bestand'), alteFolge = o.hinfaellig ? eigene(o.hinfaellig, o.zustand ?? 'bestand') : undefined;
    // der Beleg der Antwort: ein Beleg je Quelle im Projekt – gibt es ihn schon, zeigt die Angabe auf ihn, sonst entsteht er im selben Schritt
    const da = belegZeilen().find((b) => b.werte.quelle === o.quelle && b.werte.methode === o.methode && b.werte.stufe === o.stufe), belegId = da?.id ?? crypto.randomUUID();
    const inhalt = { ...(typeof wert === 'number' ? { zahl: wert, wort: '', einheit: o.einheit ?? 'cm' } : { wort: wert, zahl: null, einheit: '' }), beleg: belegId,
      seit: null, gewicht: null, bestaetigt: false };   // eine neue Antwort ist eine neue Angabe: nichts von der alten bleibt daran hängen
    ausfuehrenMehrere([
      ...(da || wert === '' ? [] : [{ objekt: 'beleg', art: 'anlegen' as const, objektId: belegId, werte: { projekt: g.werte.projekt ?? null, quelle: o.quelle, methode: o.methode, stufe: o.stufe } }]),
      ...(wert === '' ? (alt ? [{ objekt: 'angabe', art: 'loeschen' as const, objektId: alt.id }] : [])
        : alt ? [{ objekt: 'angabe', art: 'aendern' as const, objektId: alt.id, werte: inhalt }]
          : [{ objekt: 'angabe', art: 'anlegen' as const, objektId: crypto.randomUUID(), werte: { ...z, gebaeude: g.id, eigenschaft: eig, zustand: o.zustand ?? 'bestand', ...inhalt } }]),
      ...(alteFolge ? [{ objekt: 'angabe', art: 'loeschen' as const, objektId: alteFolge.id }] : []),
    ], o.titel);
  }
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
  const vorOrt = (eig: string, titel: string) => (w: string) => setze(eig, w, { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel });

  // Bauteilvorlagen und Bestandsaufbauten aus den Katalogen; die Positionen dazu (Preise, Zeitansätze) über dieselben Bausteine wie die
  // Kostenberechnung: Positionsdatenbank nach Nummer, Preise auf heute und die Region umgerechnet (Baupreisindex, Regionalfaktor des Projekts
  // oder Büros, Verrechnungslöhne) – so kosten die Bauteile im Gebäudemodell in den Baukosten, was hier gerechnet wird
  const [kataloge] = vomServer(() => true, async () => {
    const eintraege = async (adresse: string) => (await rufOhneUhr<{ zeilen: { werte: Werte }[] }>(`/api/nachschlagen/${adresse}`)).zeilen.map((z) => z.werte);
    const [vorlagen, bestand] = await Promise.all([eintraege(`bauteilvorlage?anzahl=${VORLAGEN.length}&codes=${encodeURIComponent(JSON.stringify(VORLAGEN))}`), eintraege('bestandsaufbau?anzahl=200')]);
    return { ...vorlagenAus(vorlagen), bestand: bestandsaufbautenAus(bestand) };
  }, null);
  const nummern = createMemo(() => positionsnummern(kataloge()?.vorlagen ?? null));
  const preise = createMemo(() => { const k = kataloge(); if (!k) return null; const projekt = String(gebaeude()?.werte.projekt ?? ''), je = positionenAus(Object.values(positionenZu(nummern())), (w) => faktorVon(w, projekt || undefined)); return { ...k, je, fehlen: [GERUEST, BANK_SCHMAL].filter((c) => !je.has(c)) }; });
  const preiseKommen = () => kataloge.loading || !positionenGeholt(nummern());
  // keine der Nummern gefunden: Fehlt die Positionsdatenbank ganz, oder fehlen nur diese Nummern? Gefragt wird nur in diesem Fall –
  // „fehlt“ heißt deshalb: gefragt, und es gibt keinen Eintrag (ohne Frage ist die Datenbank da)
  const nichtsGefunden = () => !preiseKommen() && preise()?.je.size === 0;
  const [datenbankGefragt] = vomServer(nichtsGefunden, async () => (await rufOhneUhr<{ gesamt: number }>('/api/nachschlagen/position?anzahl=1')).gesamt > 0, true);
  const datenbankFehlt = () => nichtsGefunden() && datenbankGefragt() === false;
  // die Dämmstärken, die die WDVS-Vorlage anbietet
  const staerken = createMemo(() => {
    const cm = (preise()?.vorlagen?.wdvs.schichten.find((x) => /dämm/i.test(x.name))?.optionen ?? []).flatMap((o) => { const m = /(\d+) cm/.exec(o.t || o.k); return m ? [Number(m[1])] : []; });
    return cm.length ? [0, ...[...new Set(cm)].sort((x, y) => x - y)] : STAERKEN;
  });

  // Rechenwerte der Baustoffe aus dem Katalog, unter ihrer Kennung
  const baustoffe = createMemo(() => Object.fromEntries(lebende('baustoff').filter((x) => x.werte.kennung).map((x) => [String(x.werte.kennung), stoffAus(x.werte)])));
  // die Bestandsaufbauten, für die Bauzeit dieses Hauses gelesen: was damals üblich war, und der amtliche Pauschalwert dieser Zeit
  const bestand = createMemo((): Bestandsbibliothek | null => bestandFuer(preise()?.bestand, zeit() ?? null));
  // der Katalog des Rechenkerns und das Haus (Elemente und Aussagen) – dieselben Funktionen nutzt der Server, wenn er die Bauteile nachführt
  const katalogOhne = createMemo((): Katalog | null => { const x = preise(); return x && !x.veraltet ? katalogAus({ positionen: x.je, vorlagen: x.vorlagen, bestand: x.bestand, baustoffe: baustoffe() }, zeit() ?? null) : null; });
  // dazu, was zu Schadstoffen festgestellt ist: Ein neuer Befund rechnet nur das Bauteil neu, an dem er hängt
  const befunde = createMemo(() => befundeAus(gespeichert()), undefined, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  const katalog = createMemo((): Katalog | null => { const k = katalogOhne(); return k && { ...k, befunde: befunde() }; });
  // Außenwände, Fenster und Dachflächen dieses Gebäudes, die als Bauteile dastehen (aus einem Plan): Mit ihren Maßen wird gerechnet – wie auf dem Server
  const planZeilen = createMemo(() => { const v = String(p.fest().version ?? '');
    return v && hid() ? planVon(lebendeMit('bauteil', 'version', v).filter((b) => PLANARTEN.includes(String(b.werte.art))), lebendeMit('geschoss', 'version', v), hid(), lebendeMit('gebaeude', 'version', v).length === 1) : { bauteile: [], geschosse: [] }; });
  const plan = createMemo(() => { const teil = planZeilen();
    return teil.bauteile.length ? planmasse(teil.bauteile.map((b) => ({ id: b.id, werte: b.werte, beleg: b.beleg })), teil.geschosse, zeigtGanzes(belege())) : undefined; });
  // Weiß niemand, ob das Dachgeschoss ausgebaut oder der Keller beheizt ist, sind mehrere Häuser möglich (faelle.ts): jedes für sich, das häufigste zuerst – es wird gezeigt
  const haeuser = createMemo(() => { const g = gebaeude(); return g ? faelleAus(g.werte, gespeichert(), !!bestand()?.unten).flatMap((fall) => { const haus = hausAus(g.werte, hid(), amGebaeude(), belege(), bestand(), plan(), fall.wahl); return haus ? [{ fall, haus }] : []; }) : []; });
  const aussagen = createMemo((): Haus | null => haeuser()[0]?.haus ?? null);
  /** Die Teile der Hülle über alle Fälle – gefragt und gewählt werden kann, was es in einem davon gibt. */
  const elemente = createMemo(() => [...new Map(haeuser().flatMap((h) => h.haus.elemente).map((e) => [e.id, e])).values()]);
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
  const dachOben = () => wort('dach_oben') || String(gebaeude()?.werte.dach_oben ?? ''), dachform = () => wort('dachform') || String(gebaeude()?.werte.dachform ?? '');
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
  const ungenutzt = createMemo(() => planZeilen().bauteile.filter((b) => b.werte.art === 'aussenwand' && istPlanteil(b.werte)).length - ausPlan());
  // Was zwischen zwei Klicks gleich bleibt, wird nicht neu gerechnet: Eine Antwort zum Dach lässt Wände und Decke stehen (Grenze: 50 ms je Klick)
  const merker_ = new Map<string, ReturnType<typeof merker>>(), merkJe = (fall: string) => { let m = merker_.get(fall); if (!m) merker_.set(fall, m = merker()); return m; };
  const rechnungen = createMemo(() => { const l = haeuser(), k = katalog(); if (!l.length || !k || l.some((x) => x.haus.fehlend.length)) return null;
    return l.map(({ fall, haus }) => ({ ...fall, d: durchstich(haus.elemente, haus.aussagen, k, {}, zweck(), VARIANTEN, merkJe(JSON.stringify(fall.wahl))) })); });
  const d = createMemo(() => { const l = rechnungen(); return l ? zusammenlegen(l, hid(), zweck()) : null; });
  /** Dachausbau: Reicht die Höhe für Aufenthaltsräume? Ein Hinweis – die Rechnung läuft weiter. */
  const raumhoehe = () => {
    const regel = `Aufenthaltsräume im Dach brauchen auf mindestens der Hälfte ihrer Fläche ${zahl(RAUMHOEHE.hoehe, 2)} m lichte Höhe, Flächen bis ${zahl(RAUMHOEHE.ohne, 2)} m zählen nicht mit (${RAUMHOEHE.quelle}).`;
    const neigung = Number(eigene('dachneigung')?.werte.zahl) || 0, drempel = eigene('drempel_m')?.werte.zahl, breite = Number(aussagen()?.aussagen.find((x) => x.element === 'dach' && x.eigenschaft === 'haus_breite')?.wert) || 0;
    const fehlt = [...(neigung ? [] : ['Dachneigung']), ...(drempel == null ? ['Drempelhöhe'] : [])]; if (fehlt.length) return `${regel} Ob das hier reicht, hängt an ${fehlt.join(' und ')} – noch nicht festgestellt.`;
    const n = anteilHoch(dachform() || 'sattel', breite, neigung, Number(drempel)); if (n == null) return `${regel} Bei dieser Dachform bitte am Schnitt prüfen.`;
    return `${regel} Hier sind es nach Neigung, Drempel und geschätzter Hausbreite (${zahl(breite, 1)} m) rund ${zahl(n * 100)} % – ${n >= RAUMHOEHE.anteil ? 'das reicht voraussichtlich' : 'das reicht voraussichtlich nicht'}. Kehlbalken, neue Bekleidung und Fußboden gehen davon noch ab.`;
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
  const spanne = (b: { von: number; mitte: number; bis: number } | null, f: (n: number) => string) => (!b ? '–' : b.von === b.bis ? f(b.mitte) : `${f(b.von)} bis ${f(b.bis)}`);
  // Prüffälle: was festgestellt ist oder ein Plan zeigt, gegen das, was für dieses Haus angenommen war (Aussagen, und je Wand und Dach die geschätzte Fläche)
  const pruefung = createMemo((): Prueffall[] => { const g = gebaeude(), h = aussagen(); if (!g || !h) return [];
    return prueffaelle(h.aussagen, [...angenommenFuer(g.werte, hid(), gespeichert(), bestand()), ...h.aussagen.filter((x) => x.eigenschaft === FLAECHE || x.eigenschaft === BRUTTO)]); });
  const teilName = (id: string) => (id === hid() ? '' : `${(aussagen()?.elemente ?? []).find((e) => e.id === id)?.name ?? ''}: `);
  const feste = createMemo(() => (aussagen()?.aussagen ?? []).filter((x) => x.gewicht == null));

  return (
    <div class="gw">
      <Show when={gebaeude()} fallback={<p class="still-text">Noch kein Gebäude in dieser Version – erst unter „Gebäude“ eines anlegen.</p>}>
        <p class="still-text klein-text">Versuch zum neuen Gebäudemodell: oben, was über das Haus bekannt ist und was geplant ist, darunter, was daraus folgt – Kosten, Dauer, U-Werte, offene Fragen. Was du anklickst, wird als Aussage am Gebäude gespeichert (Rückgängig wie überall).</p>
        <section class="gw-kasten"><h4>Was über das Haus bekannt ist</h4>
          <Wahl titel="Baujahr" werte={[...BAUALTER.map((k): [string, string] => [k.name, k.name]), ...(baujahr() && !BAUALTER.some((k) => k.name === baujahr()) ? [[baujahr(), `${baujahr()} (bisherige, gröbere Angabe)`] as [string, string]] : [])]} wert={baujahr()} onWert={(w) => setze('baujahr', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Baujahr setzen' })} />
          <Wahl titel="Landesteil" werte={[['nord', 'Nord (auch NRW)'], ['sued', 'Süd'], ['ost', 'Ost']]} wert={region()} onWert={(w) => setze('landesteil', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Landesteil setzen' })} />
          <Show when={gebaeude()!.werte.nutzung !== 'wohnung'}>
            <div class="fb-zeile"><span class="fb-titel">Maße des Hauses</span><div class="gw-masse">
              <Show when={landZeilen().length} fallback={<><span>{ausPlan() ? 'aus dem eingelesenen Plan' : `geschätzt aus ${groesseAus()} und Geschossen`}</span>
                <button type="button" class="knopf klein" onClick={() => setLandFenster(true)}>Maße vom Land holen …</button></>}>
                <span>Grundfläche {zahl(landWert(HAUSMASS.grund) ?? 0)} m², Fassade {zahl((landWert(HAUSMASS.fassade) ?? 0) + (landWert(HAUSMASS.giebel) ?? 0))} m², Dach {zahl(landWert(HAUSMASS.dach) ?? 0)} m² – 3D-Gebäudemodell des Landes</span>
                <button type="button" class="knopf klein" onClick={() => setLandFenster(true)}>Neu holen …</button><button type="button" class="knopf klein" onClick={landEntfernen}>Entfernen</button>
              </Show></div></div>
          </Show>
          <Show when={landFenster()}><LandeshausFenster projekt={String(gebaeude()!.werte.projekt ?? '')} dachform={geantwortet('dachform') ? String(geantwortet('dachform')!.werte.wort) : String(gebaeude()!.werte.dachform ?? '')} onZu={() => setLandFenster(false)} onWahl={landUebernehmen} /></Show>
          <Wahl titel="Bauart der Außenwand" werte={[['', 'unbekannt'], ['einschalig', 'einschalig'], ['zweischalig', 'zweischalig']]} wert={bauart()} onWert={vorOrt('bauart', 'Bauart der Außenwand setzen')} />
          <For each={(bestand()?.wand[bauart()] ?? []).filter((x) => x.eig)}>{(schicht) => {
            // was der Katalog für diese Bauart und Bauzeit kennt – und was hier schon festgestellt ist, auch wenn es nicht dazugehört
            const ueblich = () => { const u = schicht.optionen.filter((o) => o.ueblich); return u.length ? u : schicht.optionen; };
            const werte = () => [...new Set([...ueblich().map((o) => o.w), ...(wort(schicht.eig!) ? [wort(schicht.eig!)] : [])])];
            const dicke = () => (schicht.eigDicke && eigene(schicht.eigDicke) ? Number(eigene(schicht.eigDicke)!.werte.zahl) : 0);
            const dicken = () => [...new Set([...schicht.optionen.filter((o) => o.w === wort(schicht.eig!)).map((o) => o.d), ...MAUERMASSE, ...(dicke() ? [dicke()] : [])])].sort((x, y) => x - y);
            return (<>
              <Show when={werte().length > 1 || wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eig!] ?? schicht.name} werte={[['', 'unbekannt'], ...werte().map((w): [string, string] => [w, w])]} wert={wort(schicht.eig!)} onWert={vorOrt(schicht.eig!, `${NAME[schicht.eig!] ?? schicht.name} setzen`)} />
              </Show>
              <Show when={schicht.eigDicke && wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eigDicke!] ?? 'Dicke'} werte={[['', 'unbekannt'], ...dicken().map((d): [string, string] => [String(d), `${zahl(d, Number.isInteger(d) ? 0 : 1)} cm`])]} wert={dicke() ? String(dicke()) : ''}
                  onWert={(w) => setze(schicht.eigDicke!, w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: `${NAME[schicht.eigDicke!] ?? 'Dicke'} setzen`, einheit: 'cm' })} />
              </Show>
            </>);
          }}</For>
          <Wahl titel="Außenwand schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={gedaemmt()} onWert={vorOrt('gedaemmt', 'Dämmung im Bestand setzen')} />
          <Show when={mitFenster()}>
            <Wahl titel="Fenster heute: Verglasung" werte={[['', 'unbekannt'], ...Object.keys(bestand()?.fenster ?? {}).map((v): [string, string] => [v, WERT[v] ?? v])]} wert={wort('verglasung')} onWert={vorOrt('verglasung', 'Verglasung der Fenster setzen')} />
            <Wahl titel="Fenster heute: Rahmen" werte={[['', 'unbekannt'], ...rahmen().map((r): [string, string] => [r, r])]} wert={wort('rahmen')} onWert={vorOrt('rahmen', 'Rahmen der Fenster setzen')} />
          </Show>
          <Show when={elemente().some((e) => e.art === 'decke_oben')}>
            <Wahl titel="Oberste Geschossdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('ogd_gedaemmt')} onWert={vorOrt('ogd_gedaemmt', 'Dämmung der obersten Decke setzen')} />
          </Show>
          <Show when={wohnhaus() && !gebaeude()!.werte.nachbarn}>
            <Wahl titel="Nachbarhäuser direkt angebaut" werte={[['', 'unbekannt'], ...NACHBARSCHAFT.map((w): [string, string] => [w, WERT[w]!])]} wert={wort('nachbarn')} onWert={vorOrt('nachbarn', 'Nachbarhäuser setzen')} />
          </Show>
          <Show when={!gebaeude()!.werte.dach_oben}>
            <Wahl titel="Über dem obersten Geschoss" werte={[['', 'unbekannt'], ...['ausgebaut', 'kalt', 'nichts', 'staffel'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('dach_oben')} onWert={vorOrt('dach_oben', 'Dachgeschoss setzen')} />
            <Show when={!wort('dach_oben')}>{(() => { const h = () => ((zeit()?.jahr ?? 2000) <= 1978 ? DACHGESCHOSS.altbau : DACHGESCHOSS.alle);
              return <p class="still-text klein-text gw-zeile">{haeuser().length > 1 ? 'Solange das offen ist, werden beide Fälle gerechnet – kaltes Dach und ausgebautes Dachgeschoss, nach ihrer Häufigkeit' : 'Solange das offen ist, fehlen Dach und oberste Geschossdecke im Ergebnis. Zum Vergleich'}: Bei {(zeit()?.jahr ?? 2000) <= 1978 ? 'Wohngebäuden bis 1978' : 'Wohngebäuden'} ist das Dachgeschoss zu {zahl(h().unbeheizt)} % unbeheizt, zu {zahl(h().teilbeheizt)} % teilweise und zu {zahl(h().vollbeheizt)} % ganz beheizt – Flachdächer zählen dort zu „ganz beheizt“ (IWU, Erhebung 2016, Tabelle 26).</p>; })()}</Show>
          </Show>
          <Show when={kellerFrage()}>
            <Wahl titel="Unter dem Erdgeschoss" werte={[['', 'unbekannt'], ...['keller_kalt', 'keller_warm', 'kein_keller'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('unter_eg')} onWert={vorOrt('unter_eg', 'Keller setzen')} />
            <Show when={!wort('unter_eg')}>{(() => { const h = () => ((zeit()?.jahr ?? 2000) <= 1978 ? KELLER.altbau : KELLER.alle);
              return <p class="still-text klein-text gw-zeile">{haeuser().length > 1 ? 'Solange das offen ist, werden die Fälle nebeneinander gerechnet, nach ihrer Häufigkeit' : 'Solange das offen ist, fehlt die untere Grenze der Hülle im Ergebnis. Zum Vergleich'}: {(zeit()?.jahr ?? 2000) <= 1978 ? 'Wohngebäude bis 1978' : 'Wohngebäude'} haben zu {zahl(h().ohne)} % keinen Keller, zu {zahl(h().unbeheizt)} % einen unbeheizten, zu {zahl(h().teilbeheizt)} % einen teilweise und zu {zahl(h().vollbeheizt)} % einen ganz beheizten (IWU, Erhebung 2016, Tabelle 30).</p>; })()}</Show>
          </Show>
          <Show when={wort('unter_eg') === 'keller_warm'}><p class="still-text klein-text gw-zeile">Ein beheizter Keller hat seine eigene Hülle (Kellerwände und Boden) – sie ist noch nicht gerechnet.</p></Show>
          <Show when={elemente().some((e) => e.art === 'boden')}><p class="still-text klein-text gw-zeile">Ohne Keller grenzt der Boden an das Erdreich – gerechnet als Stahlbetonboden. Andere Böden (Ziegel, Holz über einem Hohlraum) stehen noch nicht im Katalog; bei Häusern bis etwa 1918 kann der U-Wert deshalb abweichen.</p></Show>
          <Show when={keller()}>
            <Wahl titel="Bauart der Kellerdecke" werte={[['', 'unbekannt'], ...decken().map((w): [string, string] => [w, w])]} wert={wort('kellerdecke')} onWert={vorOrt('kellerdecke', 'Bauart der Kellerdecke setzen')} />
            <Wahl titel="Kellerdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('kd_gedaemmt')} onWert={vorOrt('kd_gedaemmt', 'Dämmung der Kellerdecke setzen')} />
          </Show>
          <For each={anlagen()}>{({ art, a }) =>
            <Wahl titel={`${a.name} heute`} werte={[['', 'unbekannt'], ...a.heute.map((w): [string, string] => [w, WERT[w]!])]} wert={wort(art)} onWert={vorOrt(art, `${a.name} im Bestand setzen`)} />}</For>
          <Show when={!gebaeude()!.werte.dachform && ['ausgebaut', 'kalt'].includes(dachOben())}>
            <Wahl titel="Dachform" werte={[['', 'unbekannt'], ...['sattel', 'walm', 'pult'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('dachform')} onWert={vorOrt('dachform', 'Dachform setzen')} />
          </Show>
          <Show when={daecher().some((e) => !e.kalt)}>
            <Wahl titel="Dach schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('dach_gedaemmt')} onWert={vorOrt('dach_gedaemmt', 'Dämmung des Dachs setzen')} />
          </Show>
          <Show when={geschaetzt('dachwand')}>
            <Wahl titel={`Drempelhöhe (Wand unter der Dachschräge)${wohnhaus() ? ' – zählt zusammen mit der Dachneigung' : ''}`} werte={[['', 'unbekannt'], ...DREMPEL.map((m): [string, string] => [String(m), m ? `${zahl(m, 2)} m` : 'kein Drempel'])]} wert={eigene('drempel_m') ? String(Number(eigene('drempel_m')!.werte.zahl)) : ''}
              onWert={(w) => setze('drempel_m', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Drempelhöhe setzen', einheit: 'm' })} />
          </Show>
          <Show when={geschaetzt('dachwand') || geschaetzt('dach')}>
            <Wahl titel="Dachneigung" werte={[['', 'unbekannt'], ...[25, 30, 35, 40, 45, 50].map((n): [string, string] => [String(n), `${n}°`])]} wert={eigene('dachneigung') ? String(Number(eigene('dachneigung')!.werte.zahl)) : ''}
              onWert={(w) => setze('dachneigung', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Dachneigung setzen', einheit: '°' })} />
          </Show>
        </section>
        <section class="gw-kasten"><h4>Maßnahme</h4>
          <Wahl titel="Neue Dämmung (EPS 032)" werte={staerken().map((cm): [string, string] => [String(cm), cm ? `${cm} cm` : 'keine'])} wert={ziel()} onWert={(w) => setze('daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Dämmung wählen' })} />
          <Show when={mitFenster()}>
            <Wahl titel="Fenster tauschen" werte={[['', 'nein'], ...fensterWahlen(preise()?.vorlagen?.fenstertausch).map((o): [string, string] => [o.wert, o.text])]} wert={String(eigene('fenster', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('fenster', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Fenster wählen' })} />
          </Show>
          <Show when={dachOben() === 'kalt' && ['sattel', 'walm', 'pult'].includes(dachform()) && schraegen().length}>
            <Wahl titel="Dachgeschoss ausbauen" werte={[['', 'nein'], ['ausgebaut', 'ja']]} wert={String(eigene('dach_oben', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('dach_oben', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dachausbau wählen' })} />
          </Show>
          <Show when={daecher().length && katalog()?.dach}>
            <Wahl titel={ausbau() ? 'Dämmung der Dachschräge (Mineralwolle 035)' : 'Dach dämmen'} werte={[['', ausbau() ? 'noch offen' : 'nein'], ...schraegen().map((w): [string, string] => [w.wert, `${ausbau() ? '' : 'von innen, '}${zahl(w.cm)} cm zwischen den Sparren`]),
              ...(!ausbau() || dachWahl() === 'aussen' ? [['aussen', 'von außen, auf den Sparren (14 cm), neue Deckung'] as [string, string]] : [])]} wert={dachWahl() === 'innen' ? schraegen()[0]?.wert ?? '' : dachWahl()}
              onWert={(w) => setze('dach_verfahren', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Verfahren für das Dach wählen' })} />
          </Show>
          <Show when={elemente().some((e) => e.art === 'decke_oben') && (!ausbau() || Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0) > 0)}>
            <Wahl titel="Oberste Geschossdecke dämmen (Dämmstärke insgesamt)" werte={[['0', 'keine'], ...OGD_STAERKEN.map((cm): [string, string] => [String(cm), `${cm} cm`])]} wert={String(Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0))}
              onWert={(w) => setze('ogd_daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der obersten Decke wählen' })} />
          </Show>
          <Show when={keller() && kellerWahlen(preise()?.vorlagen?.kellerdecke).length}>
            <Wahl titel="Kellerdecke dämmen" werte={[['', 'nein'], ...kellerWahlen(preise()?.vorlagen?.kellerdecke).map((w): [string, string] => [w.wert, `von unten, ${w.text}`])]} wert={String(eigene('kellerdecke_daemmung', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('kellerdecke_daemmung', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der Kellerdecke wählen' })} />
          </Show>
          <For each={anlagen()}>{({ art, a, vorlagen }) => <>
            <Wahl titel={a.neu} werte={[['', 'nein'], ...Object.keys(a.vorlagen).filter((w) => vorlagen[w]).map((w): [string, string] => [w, WERT[w]!])]} wert={neueAnlage(art)}
              onWert={(w) => setze(art, w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: `${a.neu} wählen`, hinfaellig: `${art}_leistung` })} />
            <Show when={vorlagen[neueAnlage(art)]}>{(vorlage) =>
              <Wahl titel={a.frage} werte={[['', 'noch offen'], ...anlagenWahlen(vorlage(), art, neueAnlage(art)).map((w): [string, string] => [w.wert, w.text])]} wert={String(eigene(`${art}_leistung`, 'ziel')?.werte.wort ?? '')}
                onWert={(w) => setze(`${art}_leistung`, w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: `${a.frage} wählen` })} />}</Show>
          </>}</For>
        </section>
        <Show when={d()} fallback={<p class="still-text">{!baujahr() ? 'Bitte zuerst das Baujahr wählen – daraus kommen die Häufigkeiten für Bauart und Dämmung.' : haeuser().some((h) => h.haus.fehlend.length) && katalog() ? 'Die Annahmen aus den Bibliotheken (Häufigkeiten der Bauzeit, Bestandsaufbauten) werden am Gebäude nachgeführt …' : aussagen() ? (preiseKommen() || datenbankGefragt.loading ? 'Preise aus den Baudaten werden geholt …' : datenbankFehlt() ? 'Auf diesem Server ist die Positionsdatenbank nicht eingespielt (Verwaltung → Updates → Positionsdatenbank → Einspielen) – ohne sie rechnet der Versuch nicht.' : preise()?.veraltet ? 'Der Bauteil-Baukasten auf diesem Server ist älter als Fassung 2 – bitte neu einspielen (Verwaltung → Updates → Bauteil-Baukasten → Einspielen). Erst ab Fassung 2 sagt jede Rückbau-Variante, welche Schichten sie abdeckt.' : !preise()?.vorlagen ? `Auf diesem Server fehlen die Bauteilvorlagen ${VORLAGE_WDVS} (WDVS EPS) und ${VORLAGE_RUECKBAU} (Rückbau WDVS/Fassade) – ohne sie rechnet der Versuch die Außenwand nicht (Verwaltung → Updates).` : !Object.keys(preise()?.bestand ?? {}).length ? 'Auf diesem Server ist der Katalog „Bestandsaufbauten nach Baualter“ nicht eingespielt (Verwaltung → Updates → Bestandsaufbauten nach Baualter → Einspielen) – aus ihm kommt, wie die Außenwand gebaut ist.' : !zeit() ? 'Das gespeicherte Baujahr ist keine Baualtersklasse – bitte oben eine wählen.' : !Object.keys(baustoffe()).length ? 'Auf diesem Server ist der Katalog „Baustoffe (Wärmeschutz)“ nicht eingespielt (Verwaltung → Updates → Baustoffe (Wärmeschutz) → Einspielen) – aus ihm kommen die Rechenwerte der Schichten des Bestands.' : `In der Positionsdatenbank fehlen die Nummern ${preise()!.fehlen.join(', ')} – ohne Gerüst und Fensterbank rechnet der Versuch nicht.`) : 'Dem Gebäude fehlen Angaben zur Größe (Wohnfläche und Geschosse).'}</p>}>{(e) => (<>
          <section class="gw-kasten"><h4>Ergebnis <span class="still-text klein-text">{e().varianten} plausible Gebäude durchgerechnet{e().abgedeckt < 0.995 ? ` (decken ${zahl(e().abgedeckt * 100)} % ab)` : ''} · Spanne = 10 bis 90 %</span></h4>
            {/* Entscheidung von Matthias, 23.12.2026: Für geschätzte Maße gibt es noch keine belegte Zahl – das steht am Ergebnis, sonst wirkte die Spanne genauer, als sie ist */}
            <p class="still-text klein-text gw-masshinweis"><Show when={ausPlan() || dachAusPlan()} fallback={landZeilen().length ? '' : `${wohnhaus() ? `Die Flächen von Wand, Fenstern, Dach, Decke und Boden folgen aus ${groesseAus()}, Geschossen und Nachbarhäusern – nach ${QUELLE_FLAECHEN}, Stufe C. Wie viele Nachbarhäuser angrenzen, ist in den Spannen enthalten, der übrige` : `Die Flächen von Wand und Dach sind aus ${groesseAus()} und Geschossen nach eigenen Richtwerten geschätzt (Stufe D). Ihr`} Spielraum noch nicht – die wahre Spanne ist weiter.`}>
              Gerechnet wird mit {aufzaehlen([ausPlan() ? `${ausPlan()} ${ausPlan() === 1 ? 'Außenwand' : 'Außenwänden'}` : '', fensterAusPlan() ? `${fensterAusPlan()} Fenster${fensterAusPlan() === 1 ? '' : 'n'}` : '', dachAusPlan() ? `${dachAusPlan()} ${dachAusPlan() === 1 ? 'Dachfläche (mit Überstand)' : 'Dachflächen (mit Überstand)'}` : ''])} aus dem Gebäudemodell (Plan) – ihre Flächen lösen die Schätzung ab{teilplan() ? '; wo der Plan nur einen Teil des Geschosses zeigt, bleibt der Rest geschätzt' : ''}.
              <Show when={['aussenwand', 'dachwand', 'dach', 'decke_oben'].some(geschaetzt)}>{' '}Geschätzt {(() => { const g = [geschaetzt('aussenwand') || geschaetzt('dachwand') ? 'Außenwände, die der Plan nicht zeigt' : '', geschaetzt('dach') ? 'das Dach' : '', geschaetzt('decke_oben') ? 'die oberste Geschossdecke' : ''].filter(Boolean);
                return `${g.length > 1 || geschaetzt('aussenwand') || geschaetzt('dachwand') ? 'bleiben' : 'bleibt'} ${aufzaehlen(g)}`; })()}; ihr Spielraum ist in den Spannen noch nicht enthalten.</Show></Show>
              <Show when={landZeilen().length}>{' '}{ausPlan() || dachAusPlan() ? 'Was der Plan nicht zeigt, kommt' : 'Die Flächen von Fassade, Dach, Decke und Boden kommen'} aus dem 3D-Gebäudemodell des Landes: der Umriss aus dem Liegenschaftskataster, die Höhen auf etwa 1 m genau. Wie viel der Fassade Fenster sind, bleibt geschätzt. Dieser Spielraum ist in den Spannen noch nicht enthalten.</Show>
              <Show when={ungenutzt() > 0}>{' '}{ungenutzt()} {ungenutzt() === 1 ? 'Außenwand' : 'Außenwände'} im Gebäudemodell {ungenutzt() === 1 ? 'zählt' : 'zählen'} hier nicht: Es fehlt {ungenutzt() === 1 ? 'ihre' : 'eine'} Fläche oder deren Beleg, oder das Haus hat {ungenutzt() === 1 ? 'ihr' : 'ein'} Geschoss nicht.</Show></p>
            <div class="gw-zahlen">
              <div><span class="still-text klein-text">U-Wert heute</span><b>{spanne(e().uBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K{e().uAmtlich != null ? ` · amtlich pauschal ${zahl(e().uAmtlich!, 2)}` : ''}</span></div>
              <div><span class="still-text klein-text">U-Wert danach</span><b>{spanne(e().uZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              <Show when={e().uFensterBestand}>
                <div><span class="still-text klein-text">Fenster heute</span><b>{spanne(e().uFensterBestand, (n) => zahl(n, 1))}</b><span class="klein-text">W/m²K · amtlich pauschal</span></div>
                <div><span class="still-text klein-text">Fenster danach</span><b>{spanne(e().uFensterZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              </Show>
              <Show when={e().uDachZiel}>
                <div><span class="still-text klein-text">Dach heute</span><b>{e().uDachBestand ? spanne(e().uDachBestand, (n) => zahl(n, 2)) : '–'}</b><span class="klein-text">{e().uDachBestand ? 'W/m²K' : 'Dachraum unbeheizt'}</span></div>
                <div><span class="still-text klein-text">Dach danach</span><b>{spanne(e().uDachZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              </Show>
              <Show when={e().uDeckeBestand}>
                <div><span class="still-text klein-text">Oberste Decke heute</span><b>{spanne(e().uDeckeBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
                <div><span class="still-text klein-text">Oberste Decke danach</span><b>{ausbau() ? '–' : spanne(e().uDeckeZiel, (n) => zahl(n, 2))}</b><span class="klein-text">{ausbau() ? 'liegt im beheizten Haus' : 'W/m²K'}</span></div>
              </Show>
              <Show when={e().uUntenBestand}>
                <div><span class="still-text klein-text">{keller() ? 'Kellerdecke' : 'Boden'} heute</span><b>{spanne(e().uUntenBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K · amtlich pauschal</span></div>
                <Show when={keller()}><div><span class="still-text klein-text">Kellerdecke danach</span><b>{spanne(e().uUntenZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div></Show>
              </Show>
              <For each={anlagen()}>{({ art, a }) => <Show when={e().bestand[art]}>{(h) => <div><span class="still-text klein-text">{a.name} heute</span><b>{h().moeglich[0]!.text}</b><span class="klein-text">{h().moeglich.length > 1 ? `angenommen, trifft zu ${zahl(h().moeglich[0]!.gewicht * 100)} % zu` : 'festgestellt'}</span></div>}</Show>}</For>
              <div><span class="still-text klein-text">Kosten netto</span><b>{e().kostenMarkt ? `${euro0(e().kostenMarkt!.von)} bis ${euro0(e().kostenMarkt!.bis)}` : '–'}</b><span class="klein-text">mittel {euro0(e().kosten?.mitte)}</span></div>
              <div><span class="still-text klein-text">Dauer ({KOLONNE} Leute)</span><b>{spanne(e().tage, (n) => zahl(Math.ceil(n)))}</b><span class="klein-text">Arbeitstage</span></div>
            </div>
            <Show when={e().kosten && e().kostenMarkt && e().kosten!.mitte > 0}>
              <p class="klein-text gw-zeile"><b>Woher die Spanne kommt</b> (um den mittleren Wert {euro0(e().kosten!.mitte)}):</p>
              <p class="klein-text gw-zeile">Bestand offen: {e().kosten!.von === e().kosten!.bis ? 'nichts mehr' : `${euro0(e().kosten!.von)} bis ${euro0(e().kosten!.bis)}`}<br />
                Preis am Markt: {euro0(e().kosten!.mitte * 0.85)} bis {euro0(e().kosten!.mitte * 1.2)} <span class="still-text">– so weit streuen die Summen eines Gewerks um das mittlere Angebot ({PREIS_QUELLE})</span><br />
                Menge: je 10 % Wandfläche rund {euro0(e().kosten!.mitte * 0.1)} <span class="still-text">{geschaetzt('aussenwand') || geschaetzt('dachwand') ? '– die Wandfläche ist geschätzt (Stufe C); wie weit sie streut, ist noch nicht bestimmt' : '– die Wandflächen kommen aus dem Plan'}</span></p>
              <p class="still-text klein-text">Die Spanne tief/hoch der Baudaten ist je Genauigkeitsklasse vergeben, keine gemessene Wahrscheinlichkeit – deshalb rechnet die Spanne oben mit den gemessenen Angeboten.
                Ob der Katalogpreis selbst in der Mitte der Angebote liegt, ist noch nicht geprüft. Das günstigste Angebot lag im Mittel {zahl((1 - GUENSTIGSTES) * 100)} % unter dem mittleren.</p>
            </Show>
          </section>
          <Show when={e().luecken.length}><p class="gw-warn klein-text">Nicht alle möglichen Gebäude ließen sich rechnen ({zahl(e().nichtRechenbar * 100, 1)} % fehlen in der Spanne): {e().luecken.join('; ')}.</p></Show>
          <Show when={e().ohnePreis.length}><p class="gw-warn klein-text">In der Positionsdatenbank fehlen Nummern, die diese Rechnung braucht: {e().ohnePreis.join(', ')} – damit lässt sich das Ergebnis nicht rechnen.</p></Show>
          <For each={e().aenderungen.filter((x) => x.vergleich.bauteil !== 'bleibt' || !anlageVon(x.bauteil)) /* eine Anlage steht hier erst, wenn sich an ihr etwas ändert */}>{(x) => (
            <section class="gw-kasten"><h4>Was sich ändert – {x.bauteil} <span class="still-text klein-text">{x.bauteil === 'Fenster' ? 'je m² Fenster' : x.bauteil === 'Kellerdecke' || x.bauteil === 'Bodenplatte' ? 'von oben nach unten' : anlageVon(x.bauteil) ? 'eine Anlage für das Haus' : 'von außen nach innen'} · wahrscheinlichstes Gebäude</span></h4>
              <Show when={x.vergleich.bauteil !== 'bleibt'} fallback={<p class="still-text klein-text">{x.bauteil === 'Fenster' ? 'Ohne Maßnahme bleiben sie, wie sie sind.' : x.bauteil === 'Dach' ? 'Ohne Maßnahme bleibt es, wie es ist.' : 'Ohne Maßnahme bleibt sie, wie sie ist.'}</p>}>
                <For each={x.vergleich.schichten}>{(s) => (
                  <p class="gw-zeile"><span class={`gw-aend gw-${s.aenderung}`}>{AENDERUNG[s.aenderung]}</span> <b>{s.schicht}</b> {s.aenderung === 'ersetzt' ? `${s.bestand} → ${s.ziel}` : s.ziel || s.bestand}
                    <Show when={s.wegen}> <span class="still-text klein-text">wegen {s.wegen}</span></Show>
                    <Show when={s.leisten.length}> <span class="still-text klein-text">{s.leisten.map(([code, faktor]) => { const q = preise()?.je.get(code); return `${q?.kurz ?? code}${faktor !== 1 ? ` (${zahl(faktor, Number.isInteger(faktor) ? 0 : 2)} ${q?.einheit ?? ''}${anlageVon(x.bauteil) ? '' : ' je m²'})` : ''}`; }).join(' · ')}</span></Show>
                    <Show when={s.aenderung === 'neu' && !s.leisten.length}> <span class="still-text klein-text">ohne eigene Position</span></Show>
                    <Show when={s.rueckbau}> <span class="still-text klein-text">{s.aenderung === 'ersetzt' ? '· das Alte ' : ''}{x.bauteil === 'Fenster' ? 'wird ausgebaut' : 'wird zurückgebaut'}</span></Show></p>)}</For>
                <Switch>
                <Match when={x.bauteil === 'Außenwand'}>
                <Show when={(e().wahrscheinlichste?.teile ?? []).some((t) => t.art === 'rueckbau')}>
                  <p class="klein-text gw-zeile"><b>Rückbau</b> nach der Vorlage „Rückbau WDVS/Fassade“: {[...new Set((e().wahrscheinlichste?.teile ?? []).filter((t) => t.art === 'rueckbau').map((t) => t.preis.kurz))].join(' · ')}</p></Show>
                <p class="still-text klein-text">Was zu leisten ist, ergibt sich aus dem Unterschied zwischen Bestand und Ziel. Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (Kataloge → Bestandsaufbauten): was in der Bauzeit üblich war – welcher Stein es ist, bleibt offen, bis jemand nachgesehen hat. Die neuen Schichten und ihre Positionen kommen aus der Bauteilvorlage {VORLAGE_WDVS} „WDVS EPS“, der Rückbau aus {VORLAGE_RUECKBAU} „Rückbau WDVS/Fassade“ des Katalogs.
                  Gerüst und Fensterbänke rechnen noch mit festen Positionen.</p>
                </Match>
                <Match when={x.bauteil === 'Dach'}>
                  <Show when={ausbau()}><p class="klein-text gw-zeile"><b>Raumhöhe</b>: {raumhoehe()}</p></Show>
                  <Show when={(e().bauteile.find((b) => b.art === 'dach')?.rueckbau ?? []).length}>
                    <p class="klein-text gw-zeile"><b>Rückbau</b>: {(e().bauteile.find((b) => b.art === 'dach')?.rueckbau ?? []).flatMap((r) => r.teile.map(([code]) => preise()?.je.get(code)?.kurz ?? code)).join(' · ')}</p></Show>
                  <p class="still-text klein-text"><Show when={vonInnen(preise()?.vorlagen?.dachschraege, dachWahl() || 'innen') && dachWahl() !== 'aussen'}>Dämmung, Dampfbremse, Unterkonstruktion und Bekleidung sind eine Position der Bauteilvorlage {VORLAGE_DACHSCHRAEGE} „Dachausbau Schräge kompakt“, dazu ihre Anschlüsse und der Anstrich. </Show>Gerechnet ist die ganze Dachfläche; der Sparrenanteil ist mit 12 % angenommen.
                    <Show when={ausbau()}>{' '}Giebel und Drempel gehören dann zur beheizten Hülle – eine neue Dämmung der Außenwand reicht deshalb bis unter das Dach. Nicht enthalten: Boden, Innenwände, Treppe, Dachflächenfenster, Bad, Heizung und Elektro des neuen Geschosses – sie kommen über seine Räume (Nach Raum → Hinzufügen). Ob die Raumhöhe reicht, Rettungsweg und Genehmigung prüft die Rechnung nicht.</Show></p>
                </Match>
                <Match when={x.bauteil === 'Kellerdecke'}>
                  <Show when={(e().bauteile.find((b) => b.art === 'kellerdecke')?.rueckbau ?? []).length}>
                    <p class="klein-text gw-zeile"><b>Rückbau</b> nach der Vorlage {VORLAGE_DAEMMUNG_AB} „Dämmung ausbauen“: {(e().bauteile.find((b) => b.art === 'kellerdecke')?.rueckbau ?? []).flatMap((r) => r.teile.map(([code]) => preise()?.je.get(code)?.kurz ?? code)).join(' · ')}</p></Show>
                  <p class="still-text klein-text">Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ – gerechnet wird mit dem amtlichen Pauschalwert der ganzen Decke, weil ihre Schichten nicht bekannt sind. Die neue Dämmung kommt aus der Bauteilvorlage {VORLAGE_KELLERDECKE} „Kellerdeckendämmung“. Leitungen unter der Decke, die lichte Höhe danach und Türstürze prüft die Rechnung nicht.</p>
                </Match>
                <Match when={x.bauteil === 'Heizung'}>
                  <p class="klein-text gw-zeile"><b>Rückbau</b>: {(e().bauteile.find((b) => b.art === 'heizung')?.rueckbau ?? []).map((r) => r.variante).join(' · ')}</p>
                  <p class="still-text klein-text">Womit heute geheizt wird, ist angenommen, bis jemand nachgesehen hat – nach der Erhebung des IWU von 2016 für Wohngebäude, Baualter, Landesteil und Hausart zusammengerechnet. Die neue Anlage kommt aus der Bauteilvorlage {ANLAGEN.heizung.vorlagen[neueAnlage('heizung')]} des Baukastens, je Schicht die übliche Variante. Die Leistung gehört aus einer Heizlastberechnung; ohne Wahl rechnet die erste übliche.
                    Nicht enthalten sind Heizkörper, Fußbodenheizung und Leitungen im Haus. Ob die Anlage im Bestand zulässig, förderfähig und schalltechnisch möglich ist, prüft die Rechnung nicht.</p>
                </Match>
                <Match when={anlageVon(x.bauteil)}>{(art) =>
                  <p class="still-text klein-text">Ob es heute {({ lueftung: 'eine Lüftungsanlage', solarthermie: 'eine Solarthermie', photovoltaik: 'eine Photovoltaik' } as Record<string, string>)[art()]} gibt, ist angenommen, bis jemand nachgesehen hat – nach der Erhebung des IWU von 2016 für Wohngebäude, die Merkmale zusammengerechnet, als wirkten sie unabhängig. Die neue Anlage kommt aus der Bauteilvorlage {ANLAGEN[art()].vorlagen[neueAnlage(art())]} des Baukastens{ANLAGEN[art()].jeWohnung ? ', einmal je Wohnung' : ''}; ohne Wahl gilt die erste übliche Variante.
                    {art() === 'lueftung' ? ' Einzelne Lüfter und Abluft in Bad oder Küche kommen über den Raum (Nach Raum → Hinzufügen). Ob ein Lüftungskonzept nötig ist, prüft die Rechnung nicht.' : ' Statik des Dachs, Ausrichtung, Verschattung und Ertrag prüft die Rechnung nicht.'}</p>}
                </Match>
                <Match when={x.bauteil === 'Fenster'}>
                  <p class="klein-text gw-zeile"><b>Ausbau</b> nach der Vorlage „Fenster ausbauen“: {(e().bauteile.find((b) => b.art === 'fenster')?.rueckbau ?? []).flatMap((r) => r.teile.map(([code, faktor]) => { const q = preise()?.je.get(code); return `${q?.kurz ?? code} (${zahl(faktor, 2)} ${q?.einheit ?? ''} je m²)`; })).join(' · ')}</p>
                  <p class="still-text klein-text">Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“, sein U-Wert ist der amtliche Pauschalwert für Baujahr und Rahmen. Einbau, Leibung und Fensterbank kommen aus der Bauteilvorlage {VORLAGE_FENSTER} „Fenstertausch Bestand“, der Ausbau aus {VORLAGE_FENSTERAUSBAU} „Fenster ausbauen“.
                    Die Vorlage gilt für ein Fenster von {zahl(1.75, 2)} m² und ist auf die Fensterfläche umgerechnet. {Number(ziel()) > 0 ? 'Die Fensterbänke außen bringt die neue Dämmung mit – hier zählen sie nicht noch einmal.' : 'Bleibt eine vorhandene Dämmung an der Wand, kommt der Anschluss daran dazu – er ist hier nicht enthalten.'} Zu Lüftungskonzept und Denkmalschutz sagt die Rechnung nichts.</p>
                </Match>
                </Switch>
              </Show>
            </section>)}</For>
          <Show when={verdacht().length}>
            <section class="gw-kasten"><h4>Schadstoffe beim Rückbau <span class="still-text klein-text">steht neben den Kosten, nicht darin – bis ein Befund da ist</span></h4>
              <For each={verdacht()}>{(x) => <>
                <p class="gw-zeile"><b>{BEFUNDTEILE[x.teil]}: {SCHADSTOFFE[x.schadstoff]}</b> {x.befund === true ? 'nachgewiesen' : x.befund === false ? 'ausgeräumt' : x.regel ? 'war damals die Regel' : 'ist möglich'} <span class="still-text klein-text">in: {x.text}{x.falls ? `, falls sie aus ${WERT[x.falls] ?? x.falls} ist` : ''}. {x.grund}. Quelle: {x.quelle}</span>
                  <Show when={x.befund !== false}><br /><span class="klein-text">{x.befund === null && x.analyse != null ? `Analyse rund ${euro0(x.analyse)}. ` : ''}{!x.mehr ? 'Für den Rückbau mit diesem Schadstoff hat der Baukasten keine Position – was er mehr kostet, ist offen.'
                    : x.befund ? `Der Rückbau ist damit gerechnet: In den Kosten stecken dafür ${euro0(x.mehr.von)} bis ${euro0(x.mehr.bis)} mehr.` : `Bestätigt sie ihn, kostet der Rückbau ${euro0(x.mehr.von)} bis ${euro0(x.mehr.bis)} mehr.`}</span></Show></p>
                <Wahl titel="Befund" werte={[['', 'offen'], ['ja', 'nachgewiesen'], ['nein', 'ausgeräumt']]} wert={x.befund === null ? '' : x.befund ? 'ja' : 'nein'}
                  onWert={(w) => setze(befundEigenschaft(x.teil, x.schadstoff), w, { stufe: 'A', methode: 'gemessen', quelle: 'Probe mit Laborbefund', titel: `Befund ${SCHADSTOFFE[x.schadstoff]} setzen` })} />
              </>}</For>
              <p class="still-text klein-text">Aus dem Baujahr folgt nur der Verdacht; ob der Schadstoff da ist, sagt die Probe. Eine Häufigkeit dafür nennt keine der gelesenen Quellen, deshalb steht er nicht in der Spanne der Kosten. Geprüft wird nur, was an Außenwand, Dach und Kellerdecke zurückgebaut wird – nicht die Räume, die Technik und was sonst im Haus sein kann.</p>
            </section></Show>
          <Show when={dachwege()}>{(wege) => (
            <section class="gw-kasten"><h4>Dach dämmen – die beiden Wege im Vergleich <span class="still-text klein-text">Mehrkosten gegenüber „Dach bleibt"</span></h4>
              <For each={wege()}>{(w) => <p class="gw-zeile"><b>{w.titel}</b>: rund {euro0(w.mehr)} <span class="klein-text">({euro0(w.von)} bis {euro0(w.bis)}) · U-Wert danach {spanne(w.u, (n) => zahl(n, 2))} W/m²K · {zahl(Math.ceil(w.tage))} Arbeitstage</span></p>}</For>
              <p class="still-text klein-text">Gerechnet auf der ganzen Dachfläche. Von innen bleibt der Sparren als Wärmebrücke und die Räume sind während der Arbeit nicht nutzbar; von außen kommt eine neue Deckung dazu. Anschlüsse, Gauben, Dachfenster und Dachrinnen sind nicht enthalten.</p>
            </section>)}</Show>
          <Show when={e().offen.length}>
            <section class="gw-kasten"><h4>Offen – was am meisten bringt <span class="still-text klein-text">für</span>
              <span class="wahl-chips" role="radiogroup" aria-label="Rückfragen für"><button type="button" role="radio" aria-checked={zweck() === 'kosten'} classList={{ aktiv: zweck() === 'kosten' }} onClick={() => setZweck('kosten')}>Kosten</button>
                <button type="button" role="radio" aria-checked={zweck() === 'u'} classList={{ aktiv: zweck() === 'u' }} onClick={() => setZweck('u')}>Wärmeschutz</button></span></h4>
              <For each={e().rueckfragen}>{(r) => { const eig = r.name.split('.').at(-1)!; return (
                <p class="gw-zeile"><b>{NAME[eig] ?? eig}</b> <span class="klein-text">{r.anteil >= 0.005 ? `klärt ${zahl(r.anteil * 100)} % der Unsicherheit ${zweck() === 'kosten' ? 'bei den Kosten' : 'beim U-Wert'}` : 'ändert an diesem Ergebnis nichts'}</span><br />
                  <span class="still-text klein-text">{r.moeglich.slice(0, 5).map((m) => `${typeof m.wert === 'number' ? `${zahl(m.wert, eig === 'drempel_m' ? 2 : !Number.isInteger(m.wert) ? 1 : 0)} ${EINHEIT[eig] ?? ''}` : WERT[String(m.wert)] ?? String(m.wert)} ${zahl(m.gewicht * 100)} %${(() => { const f = r.anteil >= 0.005 ? r.folgen.find((x) => x.wert === m.wert) : undefined; return f ? ` → ${zweck() === 'kosten' ? `rund ${euro0(f.mittel)}` : `${zahl(f.mittel, 2)} W/m²K`}` : ''; })()}`).join(' · ')}{r.moeglich.length > 5 ? ` · und ${r.moeglich.length - 5} weitere` : ''} – {r.quelle}</span></p>); }}</For>
              <p class="still-text klein-text">Der Anteil sagt, wie viel der Streuung des Ergebnisses im Mittel wegfällt, wenn die Angabe bekannt ist (gemessen an der Varianz). Gemeint ist nur die Unsicherheit aus den offenen Angaben zum Gebäude – die Preisstreuung am Markt bleibt bis zur Vergabe. Hinter dem Pfeil steht das mittlere Ergebnis bei dieser Antwort. Die Anteile ergeben zusammen nicht immer 100 %: Der Rest entsteht erst im Zusammenspiel mehrerer Angaben.</p>
            </section>
          </Show>
          <section class="gw-kasten"><h4>Aussagen mit Beleg</h4>
            <For each={aussagen()?.elemente ?? []}>{(el) => (<Show when={feste().some((x) => x.element === el.id)}>
              <p class="gw-zeile klein-text"><b>{el.name}</b></p>
              <For each={feste().filter((x) => x.element === el.id)}>{(x) => <p class="gw-zeile"><span class={`gw-stufe gw-${x.stufe}`} title={STUFE[x.stufe]}>{x.stufe}</span> {nameDer(x.eigenschaft, x.zustand)}: <b>{typeof x.wert === 'number' ? `${zahl(x.wert, 1)} ${EINHEIT[x.eigenschaft] ?? ''}` : WERT[String(x.wert)] ?? String(x.wert)}</b> <span class="still-text klein-text">{x.quelle}</span></p>}</For>
            </Show>)}</For>
          </section>
          <Show when={pruefung().length}>
            <section class="gw-kasten"><h4>Angenommen und festgestellt <span class="still-text klein-text">{(() => { const mit = pruefung().filter((x) => getroffen(x) !== null), gut = mit.filter((x) => getroffen(x)).length; return mit.length ? `${gut} von ${mit.length} ${mit.length === 1 ? 'Annahme' : 'Annahmen'} trafen zu` : ''; })()}</span></h4>
              <For each={pruefung()}>{(x) => <p class="gw-zeile"><span class={`gw-stufe gw-${x.belegt.stufe}`} title={STUFE[x.belegt.stufe]}>{x.belegt.stufe}</span> {teilName(x.element)}{NAME[x.eigenschaft] ?? x.eigenschaft}: <b>{wertText(x.eigenschaft, x.belegt.wert)}</b> <span class="still-text klein-text">{x.wort ? (getroffen(x) ? `angenommen mit ${zahl(x.wort.chance * 100)} % – das Wahrscheinlichste` : `angenommen mit ${zahl(x.wort.chance * 100)} %, wahrscheinlicher schien: ${wertText(x.eigenschaft, x.wort.erwartet)} (${zahl(x.wort.chanceErwartet * 100)} %)`)
                : x.zahl ? `angenommen ${wertText(x.eigenschaft, x.zahl.von)} bis ${wertText(x.eigenschaft, x.zahl.bis)} – ${x.zahl.drin ? 'liegt darin' : 'liegt nicht darin'}` : x.schaetzung ? `geschätzt ${wertText(x.eigenschaft, x.schaetzung.wert)} (${x.schaetzung.abweichung > 0 ? '+' : ''}${zahl(x.schaetzung.abweichung * 100)} %)` : ''} · {x.quelle}</span></p>}</For>
              <p class="still-text klein-text">Jede festgestellte Angabe prüft die Annahme, die vorher galt. Ein einzelnes Haus sagt wenig – erst über viele Häuser zeigt sich, ob die Häufigkeiten stimmen und wie weit die geschätzten Flächen streuen.</p>
            </section>
          </Show>
          <section class="gw-kasten"><h4>LV-Entwurf <span class={e().lv.verbindlich ? 'gw-gut klein-text' : 'gw-warn klein-text'}>{e().lv.verbindlich ? 'Grundlagen belegt' : 'nur Entwurf – noch nicht ausschreibungsreif'}</span></h4>
            <Show when={e().lv.amBauteil.length} fallback={<p class="still-text klein-text">Ohne Maßnahme keine Positionen.</p>}>
              <For each={e().lv.amBauteil}>{(q) => <p class="gw-zeile">{zahl(q.menge, 1)} {q.einheit === 'm2' ? 'm²' : q.einheit} · {q.kurz} <span class="still-text klein-text">{q.code}{(() => { const k = preise()?.je.get(q.code); return k ? ` · ${zahl(k.von, 2)} / ${zahl(k.mittel, 2)} / ${zahl(k.bis, 2)} € · Genauigkeit ${k.genauigkeit}${GENAU[k.genauigkeit] ? ` (${GENAU[k.genauigkeit]})` : ''}` : ''; })()}</span></p>}</For>
              <p class="still-text klein-text">Die Positionen gelten für das wahrscheinlichste Gebäude. Auf verputztem einschaligem Mauerwerk wird der Altputz geprüft und grundiert, ein vorhandenes WDVS wird vorher zurückgebaut.
                Bei zweischaligem Mauerwerk ist statt des WDVS auch eine Kerndämmung möglich – das ist eine Entscheidung und hier noch nicht gerechnet.</p>
              <p class="still-text klein-text">Arbeitsschritte: {e().wahrscheinlichste?.schritte.map((s) => `${s.name} (${zahl(s.tage, 1)} Tage)`).join(' → ')}</p>
              <p class="still-text klein-text">Hängt an keinem Bauteil und kommt von Hand dazu: {e().lv.ohneBauteil.join(', ')}.</p>
            </Show>
            <Show when={!e().lv.verbindlich}><p class="klein-text">Noch zu belegen: {[...new Set(e().lv.schranke.map((s) => { const [n, ...rest] = s.split(' '); const teile = n!.split('.'), eig = teile.at(-1)!; return `${NAME[eig] ?? eig} ${rest.join(' ')}`; }))].join('; ')}.</p></Show>
          </section>
        </>)}</Show>
      </Show>
    </div>
  );
}
