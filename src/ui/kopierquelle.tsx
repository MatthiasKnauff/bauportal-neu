// Kopierquelle (wie im bisherigen Bauportal, Reiter „Kataloge“): rechts neben dem LV ein anderes LV (dieses oder ein anderes Projekt), ein
// Katalog als Baum (katalogbaum.tsx) oder der Katalog-Korb – nur lesen. Zeilen anhaken (ein Titel bringt alles darunter mit) und „← Übernehmen“: sie kommen unter die
// markierte Zeile des LV (ohne Markierung ans Ende der Ebene, in der zuletzt gearbeitet wurde). Mengen und Preise wahlweise.
import { dateienVomRechner } from './baukasten/dateienziehen';
import { For, Show, createEffect, createMemo, createRoot, createSignal, on, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { lvZeilen } from '../module/ava/lvbaum';
import { ablageAus, ablageAusKatalog, angebotsPreis, type Ablage, type Herkunft } from '../module/ava/kopierquelle';
import { angeboteVon, name as bieterName, preiseVon } from './avadaten';
import { zaehltZurSumme } from '../kern/lvarten';
import { istText } from '../kern/lvarten';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Ebenen, astKlappen, Klappe, Ordner } from './baukasten/baum';
import { lvFolge } from './avakopf';
import { lebende, sicht } from './unterbau/abgleich';
import { eigenePreise, katalogEpNach } from './katalogpreise';
import { PREISART, eigenerUnsicher, type Preisart } from '../module/kataloge/erfahrung';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { Griff } from './baukasten/rahmen';
import { merken as speichern, holen, ablageHolen, ablageMerken } from './unterbau/speicher';
import { Dialog } from './baukasten/dialog';
import { ADE_PREFIX, AusschreibenBaum } from './ausschreibenquelle';
import { ausschreibenLink } from '../module/ava/ausschreiben';
import { adePositionen } from './ausschreiben';
import { KatalogBaum, katalogAnzahl, katalogeLaden, katalogNamen, type Katalogzeile } from './katalogbaum';
import { ausKorb, korb, korbLeeren, korbWerte } from './korb';
import { geld, projektTitel, nachNummer } from '../kern/werttext';
import { Haken, auswahlAnlegen, auswahlKlick, type Auswahl } from './baukasten/auswahl';
import { PositionKarte } from './positionkarte';
import { EigenePreise } from './eigenepreise';
import { orcaPreis, type OrcaProjekt } from '../module/ava/orca';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { ich, ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

/** Wohin gezogene Zeilen fallen: „LV bearbeiten“ meldet sich hier an (Einfügelinie unter der Maus, Einfügen an der Stelle). */
export interface LvZielfeld { ziel: (ev: PointerEvent) => { nach: string | null; y: number } | null; zug: (z: { nach: string | null; y: number } | null) => void; ablegen: (a: Ablage, nach: string | null) => void; rollen: () => HTMLElement }
export const [lvZielfeld, setLvZielfeld] = createSignal<LvZielfeld | null>(null);
/** Auftrag an „LV bearbeiten“: diese Zeilen einfügen (dort entscheidet die Markierung, wohin). */
export const [lvAblage, setLvAblage] = createSignal<Ablage | null>(null);

// Quellen: ein Katalog als Baum (alle Kataloge des Verbunds: Positionsdatenbank, eingelesene, eigene Positionen – Wunsch 07.12.2026 wie bisher),
// der Katalog-Korb oder ein LV eines Projekts
const BAUM = 'katalog:baum:', KORB = 'katalog:korb', ORCA = 'datei:orca', ADE = 'katalog:ausschreiben';   // ausschreiben.de (18.12.2026)
const baumName = (q: string) => (q.startsWith(BAUM) ? q.slice(BAUM.length) : null);
const MERKER = 'bp.kopierquelle';
const QUELLE_BREITE = 320;   // ab Werk (vorher so breit wie der Text)
const merken = (w: Record<string, unknown>) => speichern(MERKER, { ...gemerkt(), ...w });
/** Was angehakt und geladen ist, je LV – bleibt, wenn die Kopierquelle neu gebaut wird (Fehler 18.12.2026: eine Zeile im LV gewählt, und die rechte
 *  Seite wechselt von „nichts gewählt“ zur Karte der Zeile – zwei Rahmen mit denselben Reitern; Suche und Haken waren dann weg) */
const staende = new Map<string, { auswahl: Auswahl; geladen: Map<string, Katalogzeile> }>();
const stand = (lv: string) => staende.get(lv) ?? (staende.set(lv, { auswahl: auswahlAnlegen(), geladen: new Map() }), staende.get(lv)!);
const gemerkt = (): { quelle?: string; quelleBreite?: number; lv?: string; mengen?: boolean; preise?: boolean; preisart?: Preisart } => holen(MERKER, {});
// ORCA AVA (Wunsch 08.12.2026): die gelesene Projektdatei bleibt, solange die Seite offen ist (nur im Browser, nie gespeichert) –
// gewählt werden Gewerk und Angebot, dessen Einheitspreise beim Übernehmen die Schätzpreise werden (ab Werk das günstigste)
// Mehrere Dateien nebeneinander (Wunsch 09.12.2026): jede gelesene steht als eigene Quelle in der Liste, bis ihr ✕ sie herausnimmt.
// bieter: je Gewerk die Nr. der Bieter:in, „mittel“ oder „aus“
type OrcaDatei = { id: string; datei: string; p: OrcaProjekt; gewerk: string | null; bieter: Record<string, string> };
const [orcas, setOrcas] = createSignal<OrcaDatei[]>([]);
const [orcaLiest, setOrcaLiest] = createSignal(false);
const orcaQuelle = (id: string) => `${ORCA}:${id}`;
/** Datei lesen und zu den Quellen nehmen (gleicher Name: die neue ersetzt die alte) – Ergebnis: ihre Quelle, beim Fehler null. */
const orcaLesen = async (d: File): Promise<string | null> => {
  setOrcaLiest(true);
  try { const p = await ruf<OrcaProjekt>('/api/ava/orca', d);
    setOrcas([...orcas().filter((x) => x.id !== d.name), { id: d.name, datei: d.name, p, gewerk: p.gewerke.find((g) => g.zeilen.length)?.id ?? null, bieter: {} }]);
    return orcaQuelle(d.name); }
  catch (err) { fehlerMelden(err); return null; }
  finally { setOrcaLiest(false); }
};
const orcaAendern = (id: string, w: Partial<OrcaDatei>) => setOrcas(orcas().map((x) => (x.id === id ? { ...x, ...w } : x)));
// eingelesene ORCA-Dateien überdauern das Neuladen – im Gerät, bis man sie aus den Quellen nimmt (Wunsch 09.12.2026)
let orcaGeladen = false;
void ablageHolen<OrcaDatei[]>(ORCA, []).then((l) => { const jetzt = orcas(); orcaGeladen = true; setOrcas([...(Array.isArray(l) ? l : []).filter((x) => !jetzt.some((y) => y.id === x.id)), ...jetzt]); });
createRoot(() => createEffect(on(orcas, (l) => { if (orcaGeladen) void ablageMerken(ORCA, l); }, { defer: true })));

// Frage nach dem Übernehmen aus dem Korb – außerhalb der Kopierquelle gemerkt: das Einfügen zeichnet die rechte Seite neu
const [korbFrage, setKorbFrage] = createSignal<string[] | null>(null);
// Doppelklick auf eine Katalogposition (wie bisher): ihre Karte als Fenster – Preisspanne, Langtext, eigene Preise
const [details, setDetails] = createSignal<Katalogzeile | null>(null);
/** Wie bisher in der Kopierquelle (Wunsch 07.12.2026: genauer nach dem alten Bauportal) */
const HINWEIS = 'Klick wählt · Strg+Klick dazu/weg · Umschalt+Klick von–bis · ziehen · Doppelklick: Details';

/** Reiter „Kataloge“ rechts im LV (wie bisher; Knopf „Kataloge“ in der Menüleiste öffnet ihn). */
export function Kopierquelle(p: { ziel: Zeile }): JSX.Element {
  const g = gemerkt();
  const projekte = () => [...lebende('projekt')].sort((a, b) => Number(b.id === p.ziel.werte.projekt) - Number(a.id === p.ziel.werte.projekt) || nachNummer(a, b));
  // Projekte als Quelle (Wunsch 14.12.2026): oben nur die eigenen aktiven (dazu dieses und das gewählte), alle anderen über die Suche darunter
  const meine = createMemo(() => new Set(lebende('projekt_mitglied').filter((m) => m.werte.benutzer === ich().id).map((m) => String(m.werte.projekt))));
  const obenProjekt = (x: Zeile) => x.id === p.ziel.werte.projekt || x.id === quelle() || (meine().has(x.id) && (x.werte.status ?? 'aktiv') === 'aktiv');
  const projektOption = (x: Zeile) => ({ wert: x.id, titel: projektTitel(x.werte, ' · ') + (x.id === p.ziel.werte.projekt ? ' (dieses Projekt)' : ''), gruppe: 'Projekte' });
  katalogeLaden();
  // früher gemerkte Quellen (Positionsdatenbank, eingelesener Katalog, eigene Positionen) sind jetzt Kataloge im Baum
  const alt = (q?: string) => (q === 'katalog:position' ? BAUM + 'Positionsdatenbank' : q?.startsWith('katalog:import:') ? BAUM + q.slice(15) : q === 'katalog:eigen' ? BAUM + 'Eigene Positionen des Büros' : q);
  const [quelle, setQuelle] = createSignal<string>(((q) => (q && (q.startsWith(BAUM) || q === KORB || q === ADE || q === ORCA || sicht.projekt?.[q]) ? q
    : q?.startsWith(ORCA) ? (orcas().some((x) => orcaQuelle(x.id) === q) ? q : ORCA) : String(p.ziel.werte.projekt ?? '')))(alt(g.quelle)));
  const istOrca = () => quelle().startsWith(ORCA);
  const orca = () => orcas().find((x) => orcaQuelle(x.id) === quelle()) ?? null;
  const waehle = (q: string) => { setQuelle(q); setGewaehlt(new Set<string>()); merken({ quelle: q }); };
  const orcaOeffnen = () => dateiWaehlen('.ava', async (d) => { const q = await orcaLesen(d); if (q) waehle(q); });
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === quelle() && l.id !== p.ziel.id && !l.werte.ohne_lv).sort(lvFolge);
  const [lvWahl, setLvWahl] = createSignal<string | null>(g.lv ?? null);
  const lvId = () => (lvs().some((l) => l.id === lvWahl()) ? lvWahl() : lvs()[0]?.id ?? null);
  const [mengen, setMengen] = createSignal(g.mengen ?? true), [preise, setPreise] = createSignal(g.preise ?? true);
  // Kataloge: welcher Preis übernommen wird (08.12.2026, wie bisher „Preise aus den Baudaten“) – gemerkt je Person
  const [preisart, setPreisart] = createSignal<Preisart>(g.preisart && g.preisart in PREISART ? g.preisart : g.preise === false ? 'aus' : 'mittel');
  const eigene = eigenePreise;
  const katalogEp = (w: Zeile['werte']): number | null => katalogEpNach(preisart(), w);
  /** Warnung zum Preis in der Liste: der eigene Preis stammt nur von einer ähnlichen Position (rot, mit der Position im Tooltip) oder aus nicht beauftragten Angeboten. */
  const katalogEpWarnung = (w: Zeile['werte']): { rot: boolean; text: string } | undefined => {
    if (!preisart().startsWith('eigen')) return undefined; const l = eigene(w), u = eigenerUnsicher(l); if (!u) return undefined;
    const a = l.filter((e) => e.aehnlich);
    return u === 'aehnlich' ? { rot: true, text: `Unsicher: kein Preis zu dieser Katalognummer – genommen von ähnlichen Positionen: ${a.slice(0, 3).map((e) => `Pos. ${e.aehnlich!.oz} „${e.aehnlich!.kurztext}“ (${Math.round(e.aehnlich!.naehe * 100)} %, ${e.notiz})`).join('; ')}. Bitte prüfen.` }
      : { rot: false, text: 'Aus Angeboten, die nicht beauftragt wurden.' };
  };
  // Wählen wie in jeder Liste (Baustein Auswahl): Klick wählt, Strg+Klick dazu/weg, Umschalt+Klick von–bis
  const auswahl = stand(p.ziel.id).auswahl, gewaehlt = auswahl.ids;
  const setGewaehlt = (s: Set<string>) => { auswahl.leeren(); s.forEach((x) => auswahl.umschalten(x)); };
  let wurzel!: HTMLDivElement;
  const reihe = () => [...wurzel.querySelectorAll<HTMLElement>('[data-qid]')].map((x) => x.dataset.qid!);
  const klick = (e: MouseEvent, id: string) => { if ((e.target as Element).closest('input, button, .klappe')) return; if (!auswahlKlick(auswahl, e, id, reihe)) setGewaehlt(new Set([id])); };
  // Doppelklick: an einer Position des LV der ganze Langtext (noch einmal: wieder kurz), an einer Katalogposition ihre Karte
  const doppel = (z: Katalogzeile) => { getSelection()?.removeAllRanges(); setDetails(z); };
  // ORCA-Datei und LV eines Projekts (Wunsch 09.12.2026): Doppelklick öffnet die Position ganz – im selben Fenster wie die der Kataloge
  const quellDoppel = (id: string, oz: string) => { const q = nachId().get(id)?.werte ?? {}; getSelection()?.removeAllRanges();
    setDetails({ id: `quelle:${id}`, werte: { code: q.oz_orca == null ? oz : String(q.oz_orca), kurz: q.kurztext ?? '', langtext: q.langtext ?? '', einheit: q.einheit ?? '', _menge: q.menge ?? null, _ep: q.ep ?? null } }); };
  const [zu, setZu] = createSignal<Set<string>>(new Set());
  // Gliederungspunkte mit ihrer Ebene (1 = oberste) – für „1 2 3 Alle“ und Alt-Klick (ganzer Ast)
  const klappknoten = () => zeilen().filter((z) => z.titel).map((z) => ({ id: z.id, ebene: z.ebene + 1 }));
  // ---- Quelle ORCA: Gewerk der Datei mit den Preisen des gewählten Angebots ----
  const gewerk = () => orca()?.p.gewerke.find((x) => x.id === orca()?.gewerk) ?? null;
  const bieterWahl = (): number | 'mittel' | 'aus' => { const x = gewerk(); if (!x) return 'aus'; const w = orca()?.bieter[x.id];
    if (w === 'mittel' || w === 'aus') return w; const n = Number(w); if (w && x.bieter.some((b) => b.nr === n)) return n;
    return x.bieter.find((b) => b.guenstig)?.nr ?? x.bieter[0]?.nr ?? 'aus'; };
  const orcaZeilen = createMemo(() => { const x = gewerk(), w = bieterWahl(); return x ? x.zeilen.map((z) => ({ id: z.id, werte: { oz: z.oz, oz_orca: z.ozOrca, art: z.art, kurztext: z.kurztext,
    langtext: z.langtext, menge: z.menge, einheit: z.einheit, ep: orcaPreis(z, w) } })) : []; });
  // ---- Quelle LV ----
  // Welcher Preis mitkommt (Wunsch 09.12.2026, wie bei ORCA): der Auftrag, ein bestimmtes Angebot, das Mittel der Angebote, der alte
  // Schätzpreis des LV oder keiner – echte Angebotspreise sind die bessere Schätzung. Vorgabe: Auftrag, sonst Mittel bzw. das eine Angebot.
  const [lvPreis, setLvPreis] = createSignal<Record<string, string>>({});
  const quellAngebote = createMemo(() => { const l = lvId(); return l && !!sicht.projekt?.[quelle()] ? angeboteVon(l).filter((x) => x.werte.ausgeschlossen !== true) : []; });
  const quellPreise = createMemo(() => { const m = new Map<string, Record<string, number>>();
    for (const x of preiseVon(quellAngebote()).values()) { const e = Number(x.werte.ep ?? 0); if (e > 0) { const k = String(x.werte.position); (m.get(k) ?? m.set(k, {}).get(k)!)[String(x.werte.angebot)] = e; } }
    return m; });
  const lvPreisWahl = (): string => { const A = quellAngebote(), w = lvPreis()[lvId() ?? ''];
    if (w === 'schaetz' || w === 'aus' || (w === 'mittel' && A.length > 1) || A.some((x) => x.id === w)) return w!;
    return !preise() ? 'aus' : A.find((x) => x.werte.beauftragt === true)?.id ?? (A.length > 1 ? 'mittel' : A[0]?.id ?? 'schaetz'); };
  const quellEp = (q: Zeile): number | null => { const w = lvPreisWahl(); return w === 'schaetz' ? (q.werte.ep == null || q.werte.ep === '' ? null : Number(q.werte.ep)) : angebotsPreis(quellPreise().get(q.id) ?? {}, w); };
  const angebotSumme = (id: string) => (lvId() ? lebende('lv_position').filter((q) => q.werte.lv === lvId() && !q.werte.nachtrag && zaehltZurSumme(q.werte)) : [])
    .reduce((s, q) => s + Math.round(Number(q.werte.menge ?? 0) * (quellPreise().get(q.id)?.[id] ?? 0) * 100) / 100, 0);
  const lvPreise = () => <Auswahlliste titel="Welcher Preis als Schätzpreis mitkommt: der Auftrag, ein Angebot, das Mittel der Angebote oder die alte Schätzung dieses LV" vorsatz="Preise:"
    optionen={[...quellAngebote().map((x) => ({ wert: x.id, titel: `${x.werte.beauftragt === true ? 'Auftrag: ' : ''}${bieterName(x.werte.bieter)} · ${geld(angebotSumme(x.id))}` })),
      ...(quellAngebote().length > 1 ? [{ wert: 'mittel', titel: 'Mittel der Angebote' }] : []), { wert: 'schaetz', titel: 'Schätzpreise dieses LV' }, { wert: 'aus', titel: 'ohne Preise' }]}
    wert={lvPreisWahl()} onWert={(w) => { setLvPreis({ ...lvPreis(), [lvId() ?? '']: w ?? 'schaetz' }); setPreise(w !== 'aus'); merken({ preise: w !== 'aus' }); }} />;
  const positionen = createMemo(() => { if (istOrca()) return orcaZeilen(); const l = lvId();
    // der EP jeder Zeile ist schon der gewählte Preis – so zeigt ihn die Liste und so kommt er ins LV
    return l ? lebende('lv_position').filter((q) => q.werte.lv === l && !q.werte.nachtrag).map((q) => (istText(q.werte.art) ? q : { ...q, werte: { ...q.werte, ep: quellEp(q) } })) : []; });
  const nachId = createMemo(() => new Map(positionen().map((q) => [q.id, q])));
  const zeilen = createMemo(() => lvZeilen(positionen()));
  // für den Haken im Baum: was unter einem Titel steht und welche Titel über einer Zeile stehen
  const elternVon = createMemo(() => new Map(zeilen().map((z) => [z.id, z.eltern])));
  const darueber = (id: string) => { const r: string[] = []; for (let e = elternVon().get(id); e; e = elternVon().get(e)) r.push(e); return r; };
  const darunter = (id: string) => zeilen().filter((z) => darueber(z.id).includes(id)).map((z) => z.id);
  const sichtbar = createMemo(() => { const versteckt = new Set<string>(); return zeilen().filter((z) => { if (z.eltern && (versteckt.has(z.eltern) || zu().has(z.eltern))) { versteckt.add(z.id); return false; } return true; }); });
  const [suche, setSuche] = createSignal('');   // Katalog-Korb: grenzt ein
  const ade = () => quelle() === ADE;
  const katalog = () => quelle() === KORB || ade() || !!baumName(quelle());
  // im Baum geladene Katalogzeilen – für „Übernehmen“ der angehakten
  const geladen = stand(p.ziel.id).geladen;
  // ---- Quelle Katalog-Korb (wie bisher): was in den Katalogen gesammelt ist, alles da – die Suche grenzt nur ein ----
  const korbTreffer = createMemo(() => { const w = suche().toLowerCase().split(/\s+/).filter(Boolean);
    return korb().map((x) => ({ id: x.id, werte: korbWerte(x) })).filter((t) => w.every((x) => [t.werte.code, t.werte.kurz, t.werte.grundtext].join(' ').toLowerCase().includes(x))); });
  const liste = () => (quelle() === KORB ? korbTreffer() : [...gewaehlt()].map((id) => geladen.get(id)).filter((z): z is Katalogzeile => !!z));
  /** ausschreiben.de: den Text der gewählten Positionen holt der Browser erst beim Übernehmen; ohne Preis – den Schätzpreis sucht das LV */
  const adeAblage = async (): Promise<Ablage> => {
    const t = liste().filter((x) => x.id.startsWith(ADE_PREFIX)); if (!t.length) return [];
    const r = await adePositionen(t.map((x) => String(x.werte.guid)));
    return t.flatMap((x, i) => { const q = r[String(x.werte.guid)]; if (!q) return [];
      return [{ titel: false, oz: `a${String(i).padStart(5, '0')}`, werte: { art: 'normal', kurztext: q.kurztext || String(x.werte.kurz ?? ''), langtext: q.langtext, einheit: q.einheit, menge: null, ep: null,
        herkunft: JSON.stringify({ art: 'netz', name: `ausschreiben.de · ${String(x.werte.hersteller ?? '')}`, url: ausschreibenLink(String(x.werte.ade_katalog), String(x.werte.guid)) } satisfies Herkunft) } }]; });
  };
  /** was ins LV geht – bei ausschreiben.de erst nach der Antwort des Servers */
  const ablageFuer = (): Promise<Ablage> => (ade() ? adeAblage().catch((f: unknown) => { fehlerMelden(f); return []; }) : Promise.resolve(ablage()));
  // nach dem Übernehmen aus dem Korb (wie bisher): leeren? – alles übernommen: leeren oder behalten; ein Teil: die übernommenen heraus, alles leeren oder behalten
  const nachKorb = (ids: string[]) => { if (quelle() === KORB && ids.length) setKorbFrage(ids); };
  const anzahl = () => (katalog() ? gewaehlt().size : ablage().filter((x) => !x.titel).length);
  // mit der Herkunft (Wunsch 09.12.2026): der Quellverweis an der Position nennt sie und öffnet sie, solange es sie gibt
  const herkunft = (id: string): Herkunft => { const w = nachId().get(id)?.werte ?? {}, oz = String(w.oz_orca ?? w.oz ?? '');
    if (istOrca()) return { art: 'orca', name: [`ORCA ${orca()?.datei ?? ''}`.trim(), [gewerk()?.oz, gewerk()?.name].filter(Boolean).join(' '), `Pos. ${oz}`].filter(Boolean).join(' · ') };
    const pr = sicht.projekt?.[quelle()]?.werte, l = sicht.lv?.[lvId() ?? '']?.werte;
    return { art: 'lv', id, name: [pr ? projektTitel(pr, ' ') : '', `LV ${[l?.nummer, l?.name].filter(Boolean).join(' ')}`, `Pos. ${oz}`].filter(Boolean).join(' · ') }; };
  const katalogHerkunft = (t: Katalogzeile): Herkunft => ({ art: 'katalog', id: t.id, name: [quelle() === KORB ? 'Katalog-Korb' : quelle().slice(BAUM.length), String(t.werte.code ?? ''), String(t.werte.kurz ?? '')].filter(Boolean).join(' · ') });
  const ablage = (): Ablage => { if (ade()) return []; if (katalog()) { const t = liste().filter((x) => gewaehlt().has(x.id)); return ablageAusKatalog(t.map((x) => x.werte), { preis: katalogEp, herkunft: (i) => katalogHerkunft(t[i]!) }); }
    return ablageAus(zeilen(), (id) => nachId().get(id)?.werte, [...gewaehlt()], { mengen: mengen(), preise: preise(), herkunft }); };
  // Ziehen ins LV (Baustein Zeilen ziehen): die angefasste Zeile kommt zur Auswahl, alle gewählten wandern an die Einfügelinie
  const ziehen = (e: PointerEvent, id: string) => {
    const f = lvZielfeld(); if (e.button !== 0 || !f || (e.target as Element).closest('input, button, .klappe')) return;
    // kein Markieren von Text beim Ziehen (wie im Baustein Reihenliste): mit echter Maus markierte der Browser sonst die Texte der Liste – und ein
    // zweiter Griff in markierten Text zog dann den Text statt der Position (Fehler 08.12.2026: „Drag & Drop geht im Katalog nicht“)
    e.preventDefault(); getSelection()?.removeAllRanges();
    zeilenZiehen<{ nach: string | null; y: number }>({ start: e, rollen: f.rollen(),
      // wie bisher: eine gewählte Zeile nimmt alle gewählten mit, eine nicht gewählte nur sich selbst
      ids: () => { if (!gewaehlt().has(id)) setGewaehlt(new Set([id])); return [...gewaehlt()]; },
      ziel: (ev) => f.ziel(ev), onZug: (z) => f.zug(z?.ziel ?? null),
      onAblegen: (z) => { const ids = [...gewaehlt()]; void ablageFuer().then((a) => { if (a.length) { f.ablegen(a, z.ziel.nach); setGewaehlt(new Set<string>()); nachKorb(ids); } }); } });
  };
  const uebernehmen = () => { const ids = [...gewaehlt()]; void ablageFuer().then((a) => { if (!a.length) return; setLvAblage(a); setGewaehlt(new Set<string>()); nachKorb(ids); }); };
  // wie bisher: oben die Kataloge mit ihrer Zahl an Positionen, darunter die Projekte
  const quellen = () => [...katalogNamen().map((k) => ({ wert: BAUM + k, titel: k, gruppe: 'Kataloge', anzahl: katalogAnzahl(k) })), { wert: KORB, titel: 'Katalog-Korb', gruppe: 'Kataloge', anzahl: korb().length }, { wert: ADE, titel: 'ausschreiben.de', gruppe: 'Kataloge' },
    ...projekte().filter(obenProjekt).map(projektOption),
    ...orcas().map((x) => ({ wert: orcaQuelle(x.id), titel: `ORCA: ${x.datei}`, gruppe: 'Dateien' })), { wert: ORCA, titel: orcas().length ? '＋ Weitere ORCA-Datei (.ava) …' : 'ORCA AVA (.ava) …', gruppe: 'Dateien' }];
  // Katalog als Baum (Entwurf 08.12.2026): Quelle und Gewerk nebeneinander, Preise und „← Übernehmen“ unter den Filtern – beides reicht die
  // Kopierquelle dem Katalogbaum; bei den anderen Quellen (LV eines Projekts, Korb) stehen sie wie bisher im Kopf.
  const baum = () => !!baumName(quelle()) || ade();
  // Quelle über dem Katalogbaum (Wunsch 09.12.2026): breiter ab Werk, weil Projektnamen lang sein können, und mit dem Griff rechts daneben ziehbar (gemerkt)
  const [quelleB, setQuelleB] = createSignal(Number(gemerkt().quelleBreite) || QUELLE_BREITE);
  const auswahlQuelle = () => <Auswahlliste titel="Quelle" vorsatz="Quelle:" aussehen={baum() ? 'kapsel' : 'feld'} wachsen={baum()} optionen={quellen()} weitere={{ titel: 'Andere Projekte', optionen: projekte().filter((x) => !obenProjekt(x)).map(projektOption) }} wert={quelle()} onWert={(w) => { waehle(w); if (w === ORCA) orcaOeffnen(); }}
    entfernen={{ titel: 'Die ORCA-Datei aus den Quellen nehmen', bei: (w) => w.startsWith(`${ORCA}:`), tun: (w) => { setOrcas(orcas().filter((x) => orcaQuelle(x.id) !== w)); if (quelle() === w) waehle(ORCA); } }} />;
  const quelleWahl = () => (baum() ? <span class="kq-quelle" style={{ width: `${quelleB()}px` }}>{auswahlQuelle()}
    <Griff titel="Breite der Quelle" dezent wert={quelleB()} min={160} max={720} werk={QUELLE_BREITE} richtung={1} onWert={setQuelleB} onFertig={(w) => merken({ quelleBreite: w })} /></span> : auswahlQuelle());
  // ORCA: welches Angebot die Schätzpreise liefert (mit Summe; ★ das günstigste), Mittelwert oder ohne Preise
  const orcaPreise = () => { const x = gewerk(); return <Show when={x}>
    <Auswahlliste titel="Einheitspreise dieses Angebots werden die Schätzpreise" vorsatz="Preise:" optionen={[...x!.bieter.map((b) => ({ wert: String(b.nr), titel: `${b.guenstig ? '★ ' : ''}${b.name} · ${geld(b.summe)}` })),
      ...(x!.bieter.length > 1 ? [{ wert: 'mittel', titel: 'Mittel der Angebote' }] : []), { wert: 'aus', titel: 'ohne Preise' }]}
      wert={String(bieterWahl())} onWert={(w) => orcaAendern(orca()!.id, { bieter: { ...orca()!.bieter, [x!.id]: w } })} /></Show>; };
  const optionen = () => (
        <div class="kq-optionen">
          <Show when={!katalog()}><label><input type="checkbox" checked={mengen()} onChange={(e) => { setMengen(e.currentTarget.checked); merken({ mengen: e.currentTarget.checked }); }} /> Mengen</label></Show>
          <Show when={katalog() || !istOrca()} fallback={orcaPreise()}><Show when={katalog()} fallback={lvPreise()}>
            <Auswahlliste titel="Welcher Preis als Schätzpreis ins LV geht – auf heute und die Region umgerechnet; ohne Spanne oder eigene Preise gilt der mittlere" vorsatz="Preise:" aussehen={baum() ? 'kapsel' : 'feld'}
              optionen={(Object.keys(PREISART) as Preisart[]).map((k) => ({ wert: k, titel: PREISART[k] }))} wert={preisart()} onWert={(w) => { setPreisart(w as Preisart); merken({ preisart: w as Preisart }); }} />
          </Show></Show>
          {/* „← Übernehmen“ links neben der Preiswahl (08.12.2026), der Hinweis dahinter */}
          <button type="button" class="knopf klein haupt" disabled={!anzahl() && !ablage().length} title="Unter der markierten Zeile des LV einfügen (ohne Markierung ans Ende der Ebene)" onClick={uebernehmen}>← Übernehmen</button>
          <span class="still-text klein-text kq-hinweis" title={HINWEIS}>{anzahl() ? `${anzahl()} ${anzahl() === 1 ? 'Position' : 'Positionen'} gewählt` : baum() ? '' : HINWEIS}</span>
        </div>
  );
  return (
    <div class="kopierquelle lv-quelle" ref={wurzel}
      // eine ORCA-Projektdatei (.ava) per Drag & Drop hineinziehen: wird gelesen und ist gleich die Quelle
      onDragOver={(e) => { if (dateienVomRechner(e.dataTransfer)) e.preventDefault(); }}
      onDrop={(e) => { const d = [...(e.dataTransfer?.files ?? [])].find((x) => /\.ava$/i.test(x.name)); if (!d) return; e.preventDefault(); e.stopPropagation(); void orcaLesen(d).then((q) => { if (q) waehle(q); }); }}>
      <div class="kq-kopf">
        <Show when={!baum()}>{quelleWahl()}</Show>
        <Show when={istOrca()}>
          <Show when={orca()} fallback={<button type="button" class="knopf klein" disabled={orcaLiest()} onClick={orcaOeffnen}>{orcaLiest() ? 'Wird gelesen …' : 'Projektdatei wählen …'}</button>}>
            <div class="kq-reihe"><Auswahlliste titel="Gewerk der ORCA-Datei" vorsatz="LV:" optionen={orca()!.p.gewerke.map((x) => ({ wert: x.id, titel: [x.oz, x.name].filter(Boolean).join(' · ') }))} wert={orca()!.gewerk}
              onWert={(w) => { orcaAendern(orca()!.id, { gewerk: w }); setGewaehlt(new Set<string>()); }} />
            <button type="button" class="knopf klein still" title="Noch eine ORCA-Projektdatei (.ava) dazunehmen – oder per Drag & Drop hierher ziehen; ✕ in der Liste der Quellen nimmt eine wieder heraus" disabled={orcaLiest()} onClick={orcaOeffnen}>{orcaLiest() ? 'Wird gelesen …' : 'Weitere Datei …'}</button></div>
          </Show>
        </Show>
        <Show when={!katalog() && quelle() !== ORCA}>
          <Auswahlliste titel="LV der Quelle" vorsatz="LV:" platzhalter="kein LV" optionen={lvs().map((l) => ({ wert: l.id, titel: [l.werte.nummer, l.werte.name].filter(Boolean).join(' · ') }))} wert={lvId()}
            onWert={(w) => { setLvWahl(w); setGewaehlt(new Set<string>()); merken({ lv: w }); }} />
        </Show>
        <Show when={quelle() === KORB}>
          <input type="search" class="kq-suche" placeholder="Im Korb suchen" aria-label="Katalog-Korb durchsuchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} />
        </Show>
        <Show when={!baum()}>{optionen()}</Show>
      </div>
      <Show when={!katalog() && zeilen().some((z) => z.titel)}><div class="kq-alle"><Ebenen knoten={klappknoten()} zu={zu()} onZu={setZu} was="Gliederungspunkte" /></div></Show>
      <div class="kq-liste" classList={{ 'mit-baum': baum() }} role="list" aria-label="Zeilen der Kopierquelle">
        <Show when={katalog()} fallback={
          <Show when={sichtbar().length} fallback={<p class="still-text">{istOrca() ? (orca() ? 'Dieses Gewerk hat keine Zeilen.' : 'Die Projektdatei von ORCA AVA (.ava) wählen oder per Drag & Drop hierher ziehen – gelesen wird sie nur, gespeichert wird nichts. Danach Titel und Positionen ins LV ziehen (Drag & Drop) oder anhaken und „← Übernehmen“; der Preis des gewählten Angebots wird der Schätzpreis.') : lvId() ? 'Dieses LV hat noch keine Zeilen.' : 'In diesem Projekt gibt es kein anderes LV.'}</p>}>
            <div class="kq-spalten" aria-hidden="true"><i class="klappe-platz" /><span class="kq-oz">OZ</span><span class="kq-text">Kurztext</span><span class="kq-menge">Menge</span><span class="kq-ep">EP</span></div>
            <For each={sichtbar()}>{(z) => {
              const q = () => nachId().get(z.id)?.werte ?? {};
              return <div role="listitem" class="kq-zeile" data-qid={z.id} classList={{ titel: z.titel, an: gewaehlt().has(z.id) }} style={{ 'padding-left': `calc(${z.ebene * 14 + 4} * var(--px))` }} onClick={(e) => klick(e, z.id)} onDblClick={() => { if (!z.titel) quellDoppel(z.id, z.oz); }} onPointerDown={(e) => ziehen(e, z.id)}>
                <Haken auswahl={auswahl} id={z.id} name={z.titel ? 'Titel mit allem darunter' : 'Position'} reihe={reihe} baum={{ darunter: () => darunter(z.id), darueber: () => darueber(z.id) }} />
                <Show when={z.titel} fallback={<i class="klappe-platz" />}><Klappe zu={zu().has(z.id)} onKlick={(e) => setZu(astKlappen(zu(), klappknoten(), z.id, e.altKey))} /><Ordner offen={!zu().has(z.id)} /></Show>
                <span class="kq-oz">{q().oz_orca == null ? z.oz : String(q().oz_orca)}</span><span class="kq-text"><span>{String(q().kurztext ?? '')}</span><Show when={!z.titel && q().langtext}><small>{String(q().langtext)}</small></Show></span>
                <Show when={!z.titel && !istText(q().art)}><span class="kq-menge">{q().menge == null ? '' : `${String(q().menge).replace('.', ',')} ${String(q().einheit ?? '')}`}</span><span class="kq-ep">{geld(q().ep == null || q().ep === '' ? null : Number(q().ep))}</span></Show>
              </div>;
            }}</For>
          </Show>}>
          <Show when={!ade()} fallback={<AusschreibenBaum auswahl={auswahl} reihe={reihe} klick={klick} ziehen={ziehen} onGeladen={(z) => z.forEach((x) => geladen.set(x.id, x))} vorn={quelleWahl()} aktionen={optionen()} />}>
          <Show when={baumName(quelle())} keyed fallback={
            <Show when={liste().length} fallback={<p class="still-text">{korb().length ? 'Nichts gefunden.' : 'Der Korb ist leer – in den Katalogen Positionen mit „＋ In den Korb“ sammeln.'}</p>}>
              <For each={liste()}>{(t) => <div role="listitem" class="kq-zeile" data-qid={t.id} classList={{ an: gewaehlt().has(t.id) }} onClick={(e) => klick(e, t.id)} onDblClick={() => doppel(t)} onPointerDown={(e) => ziehen(e, t.id)}>
                <Haken auswahl={auswahl} id={t.id} name="Position" reihe={reihe} />
                <span class="kq-oz">{String(t.werte.code ?? '')}</span><span class="kq-text" title={String(t.werte.grundtext ?? '')}>{String(t.werte.kurz ?? '')}</span>
                <span class="kq-menge">{String(t.werte.einheit ?? '')}</span><span class="kq-ep">{geld(katalogEp(t.werte))}</span></div>}</For>
            </Show>}>
            {(k) => <KatalogBaum katalog={k} auswahl={auswahl} reihe={reihe} klick={klick} onDoppel={doppel} onGeladen={(z) => z.forEach((x) => geladen.set(x.id, x))} preis={katalogEp} preisWarnung={katalogEpWarnung} ziehen={ziehen} vorn={quelleWahl()} aktionen={optionen()} epFeld={() => (preisart() === 'von' ? 'ep_von' : preisart() === 'bis' ? 'ep_bis' : 'ep_mittel')} />}
          </Show>
          </Show>
        </Show>
      </div>
      <Show when={details()}>{(z) => <Dialog titel={String(z().werte.kurz ?? 'Position')} breite={640} onAbbrechen={() => setDetails(null)} knoepfe={<button type="button" class="knopf haupt" onClick={() => setDetails(null)}>Schließen</button>}>
        <PositionKarte zeile={{ id: z().id, geloescht: false, werte: z().werte }} quelle="katalogposition" />
        <Show when={z().id.startsWith('quelle:')} fallback={<EigenePreise zeile={{ id: z().id, geloescht: false, werte: z().werte }} katalog={!z().id.startsWith('eigene_position:')} ohneHeute />}>
          <p class="still-text">Menge {z().werte._menge == null ? '–' : `${String(z().werte._menge).replace('.', ',')} ${String(z().werte.einheit ?? '')}`} · EP {geld(z().werte._ep == null || z().werte._ep === '' ? null : Number(z().werte._ep))}{istOrca() ? ' (Preis nach der Wahl oben)' : ''}</p>
        </Show>
      </Dialog>}</Show>
    </div>
  );
}

/** Nach dem Übernehmen aus dem Korb (wie bisher): leeren? – einmal in der App eingehängt. */
export function KorbNachUebernehmen(): JSX.Element {
  return (
    <Show when={korbFrage()}>{(ids) => { const alle = () => ids().length >= korb().length;
        const zu = () => setKorbFrage(null);
        return <Dialog titel="Korb" onAbbrechen={zu} knoepfe={<>
          <button type="button" class="knopf" onClick={zu}>Korb behalten</button>
          <Show when={!alle()}><button type="button" class="knopf" onClick={() => { korbLeeren(); zu(); }}>Ganzen Korb leeren</button></Show>
          <button type="button" class="knopf haupt" onClick={() => { if (alle()) korbLeeren(); else ausKorb(ids(), 'Übernommene aus dem Korb genommen'); zu(); }}>{alle() ? 'Korb leeren' : 'Übernommene herausnehmen'}</button></>}>
          <p>{alle() ? 'Alle Positionen aus dem Korb übernommen. Den Korb leeren?' : `${ids().length} von ${korb().length} Positionen aus dem Korb übernommen. Sollen die übernommenen aus dem Korb genommen werden?`}</p>
        </Dialog>; }}</Show>
  );
}
