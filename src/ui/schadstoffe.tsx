// Baustein „Schadstoffe beim Rückbau“ (Entscheidung von Matthias, 24.12.2026): der Verdacht aus Baujahr und Schichtart, daneben Analyse und möglicher
// Mehrpreis – nie in der Summe –, und der Befund zum Anklicken. Gezeigt im Assistenten (Hülle des Hauses) und in „Maßnahmen“ (Räume und Bauteile, die
// abgebrochen werden). Die Rechnung steht in module/gebaeudewissen/schadstoffe.ts.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Vorlage } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { euro0, zahlBis } from '../kern/werttext';
import { einheitGleich } from '../kern/einheiten';
import { alleCodes, vorlageLesen, type VorlageDaten } from '../module/gebaeudemodell/baukasten';
import { VORLAGEN_ABBRUCH, abbruchlagen } from '../module/gebaeudewissen/abbruch';
import { belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { ABBRUCH } from '../module/gebaeudewissen/gefuehrt';
import { eigeneZeilen, gespeichertes, positionenAus } from '../module/gebaeudewissen/haus';
import { WERT } from '../module/gebaeudewissen/namen';
import { VORLAGEN_RUECKBAU_RAUM, raumlagen, raumleistungLesen } from '../module/gebaeudewissen/raumvergleich';
import { befundAmAufbau, befundeJeTraeger, schadstoffregelnAus, verdachtAnFlaechen, type Flaechenverdacht, type Hausverdacht, type Rueckbauflaeche } from '../module/gebaeudewissen/schadstoffe';
import { SCHADSTOFFE } from '../module/gebaeudewissen/schichtarten';
import { Wahl } from './fensterbau';
import { vergleichsaufbau } from './gebaeudeeingabe';
import { positionenZu } from './positionen';
import { faktorVon } from './umrechnung';
import { ausfuehrenMehrere, lebendeMit, sicht } from './unterbau/abgleich';
import { neueKennung, rufOhneUhr } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';

type Eintrag = Pick<Hausverdacht, 'schadstoff' | 'text' | 'regel' | 'grund' | 'quelle' | 'falls' | 'analyse' | 'mehr' | 'befund'>;
/** Ein Verdacht mit seinen Folgen und dem Befund. */
export function Verdachtzeile(p: { titel: string; x: Eintrag; onBefund: (w: string) => void }) {
  return <>
    <p class="gw-zeile"><b>{p.titel}: {SCHADSTOFFE[p.x.schadstoff]}</b> {p.x.befund === true ? 'nachgewiesen' : p.x.befund === false ? 'ausgeräumt' : p.x.regel ? 'war damals die Regel' : 'ist möglich'} <span class="still-text klein-text">in: {p.x.text}{p.x.falls ? `, falls sie aus ${WERT[p.x.falls] ?? p.x.falls} ist` : ''}. {p.x.grund}. Quelle: {p.x.quelle}</span>
      <Show when={p.x.befund !== false}><br /><span class="klein-text">{p.x.befund === null && p.x.analyse != null ? `Analyse rund ${euro0(p.x.analyse)}. ` : ''}{!p.x.mehr ? 'Für den Rückbau mit diesem Schadstoff hat der Baukasten keine Position – was er mehr kostet, ist offen.'
        : p.x.befund ? `Der Rückbau ist damit gerechnet: In den Kosten stecken dafür ${euro0(p.x.mehr.von)} bis ${euro0(p.x.mehr.bis)} mehr.` : `Bestätigt sie ihn, kostet der Rückbau ${euro0(p.x.mehr.von)} bis ${euro0(p.x.mehr.bis)} mehr.`}</span></Show></p>
    <Wahl titel="Befund" werte={[['', 'offen'], ['ja', 'nachgewiesen'], ['nein', 'ausgeräumt']]} wert={p.x.befund === null ? '' : p.x.befund ? 'ja' : 'nein'} onWert={(w) => p.onBefund(String(w))} />
  </>;
}
export const BEFUND_BELEG = { stufe: 'A', methode: 'gemessen', quelle: 'Probe mit Laborbefund' } as const;
export const SchadstoffKasten = (p: { zeilen: JSX.Element; geprueft: string; funde?: JSX.Element }) => <section class="gw-kasten" aria-label="Schadstoffe beim Rückbau"><h4>Schadstoffe beim Rückbau <span class="still-text klein-text">steht neben den Kosten, nicht darin – bis ein Befund da ist</span></h4>{p.zeilen}
  <p class="still-text klein-text">Aus dem Baujahr folgt nur der Verdacht; ob der Schadstoff da ist, sagt die Probe. Wie oft er an solchen Bauteilen vorkommt, hat keine der gelesenen Quellen mit einer Zufallsauswahl gezählt, deshalb steht er nicht in der Spanne der Kosten. {p.funde}{p.geprueft}</p></section>;

/** Was zu Schadstoffen an diesen Aufbauten (oder Bauteilen) festgestellt ist – die stärkere Aussage zuerst. */
export const befundeAn = (traeger: string[]) => { const stufe = (z: { werte: Werte }) => String(sicht.beleg?.[String(z.werte.beleg ?? '')]?.werte.stufe ?? 'D');
  return [...new Set(traeger)].flatMap((t) => lebendeMit('angabe', 'traeger', t)).filter((z) => String(z.werte.eigenschaft).startsWith('schadstoff_')).sort((a, b) => stufe(a).localeCompare(stufe(b)) || a.id.localeCompare(b.id)); };
/** „Maßnahmen“: Schadstoffe in dem, was an Boden, Wand und Decke der Räume zurückgebaut und an Bauteilen abgebrochen wird. */
export function RaumSchadstoffe(p: { version: string }) {
  const rueckbau = createMemo(() => lebendeMit('leistung', 'version', p.version).filter((l) => l.werte.art === 'rueckbau' && !l.werte.massnahme && (String(l.werte.kennung ?? '').startsWith(ABBRUCH) || raumleistungLesen(l.werte.kennung))));
  const codes = [...new Set([...VORLAGEN_RUECKBAU_RAUM, ...VORLAGEN_ABBRUCH])];
  const [katalog] = vomServer(() => rueckbau().length > 0, async () => {
    const lies = async (adresse: string) => (await rufOhneUhr<{ zeilen: { werte: Werte }[] }>(`/api/nachschlagen/${adresse}`)).zeilen.map((z) => z.werte);
    const [vorlagen, bestand] = await Promise.all([lies(`bauteilvorlage?anzahl=${codes.length}&codes=${encodeURIComponent(JSON.stringify(codes))}`), lies('bestandsaufbau?anzahl=200')]);
    return { vorlagen: vorlagen.map((w) => vorlageLesen(w.aufbau)), regeln: schadstoffregelnAus(bestand) };
  }, { vorlagen: [] as VorlageDaten[], regeln: [] as ReturnType<typeof schadstoffregelnAus> });
  // die Bauzeit des Gebäudes, zu dem ein Raum oder Bauteil gehört – über sein Geschoss, sonst das einzige der Version
  const haeuser = createMemo(() => { const l = lebendeMit('gebaeude', 'version', p.version); return new Map(l.map((g) => [g.id, gespeichertes(eigeneZeilen(lebendeMit('angabe', 'gebaeude', g.id).filter((z) => !z.werte.traeger), belegeAusZeilen(lebendeMit('beleg', 'projekt', String(g.werte.projekt ?? ''))))).zeit ?? null])); });
  const zeitVon = (geschoss: unknown) => { const g = String(sicht.geschoss?.[String(geschoss ?? '')]?.werte.gebaeude ?? ''); return haeuser().get(g) ?? (haeuser().size === 1 ? [...haeuser().values()][0]! : null); };
  const flaechen = createMemo(() => rueckbau().flatMap((l): (Omit<Rueckbauflaeche, 'zeit'> & { zeit: Rueckbauflaeche['zeit'] | null })[] => {
    // was geht, steht an der Leistung: die Stellen der Schichten, die sie zurückbaut
    const geht = new Set(lebendeMit('aufbau_schicht', 'aufbau', String(l.werte.aufbau ?? '')).map((s) => String(s.werte.kennung ?? ''))), menge = Number(l.werte.menge) || 0, kopf = { menge, einheit: String(l.werte.einheit ?? 'm2') };
    const r = raumleistungLesen(l.werte.kennung); if (!menge) return [];
    if (r?.von) { const a = vergleichsaufbau(r.von), raum = String(l.werte.raeume ?? '').split(',')[0]!; return [{ ...kopf, traeger: r.von, art: 'aufbau', titel: a.name, lagen: raumlagen(r.teil, a).filter((x) => geht.has(x.id)), zeit: zeitVon(sicht.raum?.[raum]?.werte.geschoss) }]; }
    const b = sicht.bauteil?.[String(l.werte.bauteil ?? '')]; if (!b) return [];
    const id = String(b.werte.aufbau ?? ''), lagen = abbruchlagen(b.werte, id ? lebendeMit('aufbau_schicht', 'aufbau', id) : []);
    return typeof lagen === 'string' ? [] : [{ ...kopf, traeger: id || b.id, art: id ? 'aufbau' : 'bauteil', titel: (id && vergleichsaufbau(id).name) || String(b.werte.name ?? 'Bauteil'), lagen: lagen.filter((x) => geht.has(x.id)), zeit: zeitVon(b.werte.geschoss) }];
  }));
  const befundZeilen = createMemo(() => befundeAn(flaechen().map((f) => f.traeger)));
  const projekt = () => String(sicht.version?.[p.version]?.werte.projekt ?? '');
  const preise = createMemo(() => { const je = positionenAus(Object.values(positionenZu([...new Set((katalog()?.vorlagen ?? []).flatMap((v) => alleCodes(v)))])), (w) => faktorVon(w, projekt() || undefined)); return (code: string) => je.get(code) ?? null; });
  const verdacht = createMemo(() => verdachtAnFlaechen(katalog()?.regeln ?? [], katalog()?.vorlagen ?? [], flaechen().filter((f): f is Rueckbauflaeche => !!f.zeit), befundeJeTraeger(befundZeilen()), preise()));
  const ohneJahr = () => (katalog()?.regeln.length ?? 0) > 0 && flaechen().some((f) => !f.zeit && f.lagen.length);
  const setze = (x: Flaechenverdacht, wort: string) => {
    const eigenschaft = befundAmAufbau(x.schadstoff), alt = befundZeilen().find((z) => z.werte.traeger === x.traeger && z.werte.eigenschaft === eigenschaft), da = lebendeMit('beleg', 'projekt', projekt()).find((b) => Object.entries(BEFUND_BELEG).every(([k, w]) => b.werte[k] === w)), beleg = da?.id ?? neueKennung();
    const befehle: Vorlage[] = !wort ? (alt ? [{ objekt: 'angabe', art: 'loeschen', objektId: alt.id }] : []) : [...(da ? [] : [{ objekt: 'beleg', art: 'anlegen' as const, objektId: beleg, werte: { projekt: projekt(), ...BEFUND_BELEG } }]),
      alt ? { objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: { wort, beleg } } : { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: p.version, traeger: x.traeger, traeger_art: x.art, eigenschaft, wort, zustand: 'bestand', beleg } }];
    ausfuehrenMehrere(befehle, `Befund ${SCHADSTOFFE[x.schadstoff]} setzen`);
  };
  const menge = (x: Flaechenverdacht) => `${zahlBis(x.menge, 1)} ${einheitGleich(x.einheit)}`;
  return <Show when={verdacht().length || ohneJahr()}><SchadstoffKasten geprueft="Geprüft wird, was in Räumen zurückgebaut und an Bauteilen abgebrochen wird – die Hülle prüft der Assistent. Ein Befund gilt für alle Flächen mit demselben heutigen Aufbau."
    zeilen={<><For each={verdacht()}>{(x) => <Verdachtzeile titel={`${x.titel} (${menge(x)})`} x={x} onBefund={(w) => setze(x, w)} />}</For>
      <Show when={ohneJahr()}><p class="gw-zeile klein-text">Zu einem Teil der Flächen fehlt das Baujahr des Gebäudes (Assistent, Schritt 1) – ohne es lässt sich kein Verdacht ableiten.</p></Show></>} /></Show>;
}
