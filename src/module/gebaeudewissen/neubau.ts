// Gebäudewissen – der Neubau im selben Assistenten (Entwurf „Neubau: derselbe Assistent, andere Fragen“, entschieden 24.12.2026; Konzept: „Neubau und Bestand
// sollen dabei keine zwei getrennten Systeme sein“). Der Bestand ist leer, geplant ist das ganze Haus. Aus Gebäudeart, Flächenprogramm und Geschossen
// folgt der Baukörper; was daraus gebaut wird, kommt aus den Vorlagen des Bauteil-Baukastens. Wo es mehrere übliche Wege gibt (Mauerwerk mit
// WDVS, monolithisch, zweischalig, Holzrahmen …), ist der Weg nicht unbekannt, sondern noch nicht entschieden: Gerechnet wird mit allen, gezeigt wird der
// erste – sichtbar als „noch nicht entschieden“ (Stufe D, N6). Hier steht, welche Teile es gibt, welche Vorlagen sie bauen und woher ihre Menge
// kommt. Reine Rechnung ohne Datenbank und ohne KI.
import { kommaText } from '../../kern/werttext';
import { optionText, standardWahl, type Option, type Teil, type VorlageDaten, type VorlageSchicht } from '../gebaeudemodell/baukasten';
import type { Werte } from '../../kern/modell';
import type { Aussage } from './aussagen';
import type { Wandlage } from './bestand';
import type { Regel } from './netz';
import { VORLAGEN_RUECKBAU_RAUM, wechsel, type Raumstand } from './raumvergleich';
import { befundAn } from './schadstoffe';
import { HOEHE, SOCKEL_NEUBAU, VORLAGE_SOCKEL, dickeIn, sockeldaemmung } from './sockel';
import { BAUSTOFF } from './stoffe';
import type { Katalog, Teilelement } from './wand';

/** Eine Zeile des Flächenprogramms: was gebraucht wird, nicht wie es geschnitten ist. `zimmer`: bei Wohnungen, sonst 0. */
export interface Programmzeile { was: string; zimmer: number; anzahl: number; flaeche: number /* m² je Einheit */ }
export const programmLesen = (text: unknown): Programmzeile[] => { try { const l = JSON.parse(String(text || '[]')) as Programmzeile[]; return Array.isArray(l) ? l.filter((z) => z.anzahl > 0 && z.flaeche > 0) : []; } catch { return []; } };
export const programmFlaeche = (l: Programmzeile[]): number => l.reduce((s, z) => s + z.anzahl * z.flaeche, 0);
/** Ein Neubau, den der Assistent erzeugt hat: Er führt ein Flächenprogramm. Die Angabe „Neubau“ allein (aus früheren Projekten) genügt nicht –
 *  dort stehen die Bauteile schon, aus dem Plan oder von Hand. */
export const istNeubau = (g: Werte): boolean => (Array.isArray(g.massnahme) ? g.massnahme.map(String) : String(g.massnahme ?? '').split(',')).includes('neubau') && g.nutzung !== 'wohnung' && programmLesen(g.programm).length > 0;

/** Wofür Vorlagen, Mengenansätze und Technik des Neubaus gemacht sind – jede andere Gebäudeart bekäme die Bauteile eines Wohnhauses. */
export const WOHNBAU = ['efh', 'mfh'];
/** Ein Neubau, den der Assistent erzeugt, für den er aber keine Kosten nennen kann. */
export const ohneNeubaukosten = (g: Werte | undefined): boolean => !!g && istNeubau(g) && !WOHNBAU.includes(String(g.nutzung ?? ''));

/** Der Baukörper: was die Mengen brauchen. */
export interface Baukoerper {
  hausart: 'efh' | 'mfh' | null; geschosse: { ebene: number; name: string; hoehe: number; flaeche: number }[]; waende: { ebene: number; name: string; netto: number; fenster: number }[];
  /** ausgebautes Dachgeschoss, kaltes Dach über der obersten Decke, Flachdach */ dach: 'ausgebaut' | 'kalt' | 'flach'; dachflaeche: number; grund: number; laenge: number; breite: number; nutz: number; /** m² Innenwand je m² Brutto-Grundfläche (Katalog „Baualtersklassen“) */ innenwandJeBgf: number;
  programm: Programmzeile[]; baeder: number; /** die Flächen kommen aus dem Flächenschätzverfahren (mit Beleg) */ verfahren: boolean; /** Dach und Keller sind noch nicht entschieden */ offen: { dach: boolean; keller: boolean }; /** er steht mit einer Längsseite an einem Haus oder darauf (anbau.ts): Das Programm nennt seine Räume */ anbau?: boolean; /** er steht auf einem Haus */ auf?: Aufsatz;
}
/** Was eine Aufstockung vom Haus darunter weiß: ihr erstes Geschoss, die Fassade darunter (fürs Gerüst; 0, wo schon eines steht) und das alte Dach, das abgebrochen wird. */
export interface Aufsatz { /** Anteil der freien Außenwände am Umfang (Nachbarhäuser) */ frei: number; ab: number; unten: { hoehe: number; fassade: number }; ohne: string[]; /** eigener Betrag für die Statik, € netto */ betrag: number; /** … auch als Position ins LV */ imLv?: boolean; /** das Programm nennt Räume */ raeume: boolean;
  alt: { flach: boolean; flaechen: { id?: string; name: string; flaeche: number; text: string }[]; giebel: { id?: string; kennung?: string; name: string; flaeche: number }[]; /** m² eines ausgebauten Dachgeschosses, das entkernt wird */ dachgeschoss: number; /** eine Treppe führt schon hinauf */ treppe: boolean; gedaemmt: boolean } }

export type Bereich = 'Baustelle' | 'Rohbau' | 'Hülle' | 'Ausbau' | 'Technik';
/** Eine Menge an einem Körper des Hauses (`koerper`: seine Kennung; null: eine Leistung, die an keinem Bauteil hängt – Baugrube, Gerüst, Reinigung). */
export interface Menge { koerper: string | null; name: string; ebene: number | null; menge: number; text: string; /** folgt allein aus dem Flächenschätzverfahren, bei Innenwänden dazu aus ihrem Kennwert – hat dessen Beleg */ aus?: 'flaechen' | 'innenwand'; /** im Bestand: die Räume, in denen gearbeitet wird, und ihr Geschoss, wenn es eines ist */ raeume?: string[]; geschoss?: string;
  /** der Körper, zu dem eine Leistung ohne eigenen Körper gehört (der Sockel zur Außenwand): Steht der schon da, entfällt auch sie */ zu?: string; /** diese Schicht der Vorlage entfällt hier (die Fassadendämmung hinter dem Sockel) – das Übrige steht in `leisten` */ statt?: string;
  /** … ein Bauteil, das abgebrochen wird: seine Kennung in der Datenbank (aus dem Plan) oder beim Generator, und der Teil der Hülle */ abbruch?: { id?: string; kennung?: string; teil: 'dach' };
  /** … was an dieser Raumfläche heute ist, wenn es jemand gesagt hat: Dann zählt nur, was sich ändert – und der Rückbau dazu */ heute?: Raumstand; /** … was daraus je m² zu leisten ist: was geht, was liegen bleibt; `ohne`: Rückbau, für den der Baukasten keine Position hat */ leisten?: { teile: Teil[]; geht: string[]; ohne: string[]; bleibt: string[] } }
/** Eine Vorlage des Baukastens über Mengen. `waehle`: je Schicht (Muster im Namen) die passende Option, wo es nicht die erste übliche ist – null: es gibt keine passende. */
export interface Vorlagenteil { /** ein Betrag statt einer Vorlage: was jemand selbst dafür ansetzt (netto) */ betrag?: { euro: number; name: string; /** steht auch im LV, unter diesem Namen */ imLv?: string }; v: string; m: Menge[]; waehle?: Wahlregel[] }
/** `davor`: die Schichten der Vorlagen, die im selben Weg davor stehen (die Sockeldämmung richtet sich nach der Fassade). */
type Wahlregel = [schicht: RegExp, wahl: (s: VorlageSchicht, davor: Wandlage[]) => Option | null];
/** Ein Weg, einen Teil zu bauen; ohne eigenen Titel heißt er wie seine erste Vorlage. */
export interface Neuweg { wert: string; titel?: string; teile: Vorlagenteil[] }
export interface Neuteil { teil: string; name: string; bereich: Bereich; wege: Neuweg[] }
/** Was für ein Bauteil ein Körper ist – nach dem Anfang seiner Kennung. */
const KOERPER: Record<string, { art: string; lage: string; grenzt_an?: string; einheit: string }> = {
  wand: { art: 'aussenwand', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' }, kellerwand: { art: 'aussenwand', lage: 'aussen', grenzt_an: 'erdreich', einheit: 'm2' }, fenster: { art: 'fenster', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' },
  haustuer: { art: 'tuer', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'stk' }, dach: { art: 'dach', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' }, dachrinne: { art: 'sonstiges', lage: 'aussen', einheit: 'm' },
  platte: { art: 'bodenplatte', lage: 'aussen', grenzt_an: 'erdreich', einheit: 'm2' }, decke: { art: 'decke', lage: 'innen', einheit: 'm2' }, innenwand: { art: 'innenwand', lage: 'innen', einheit: 'm2' }, tuer: { art: 'tuer', lage: 'innen', einheit: 'stk' },
  boden: { art: 'bodenbelag', lage: 'innen', einheit: 'm2' }, treppe: { art: 'treppe', lage: 'innen', einheit: 'stk' }, heizung: { art: 'heizung', lage: 'innen', einheit: 'stk' }, flaechenheizung: { art: 'heizung', lage: 'innen', einheit: 'm2' }, lueftung: { art: 'lueftung', lage: 'innen', einheit: 'stk' },
  raum_boden: { art: 'bodenbelag', lage: 'innen', einheit: 'm2' }, raum_wand: { art: 'wandbekleidung', lage: 'innen', einheit: 'm2' }, raum_decke: { art: 'deckenbekleidung', lage: 'innen', einheit: 'm2' },
  sanitaer: { art: 'sanitaer', lage: 'innen', einheit: 'stk' }, elektro: { art: 'elektro', lage: 'innen', einheit: 'stk' }, elektroflaeche: { art: 'elektro', lage: 'innen', einheit: 'm2' },
};
export const koerperArt = (koerper: string) => KOERPER[koerper.split(/[.@]/)[0]!]!;

// Eigene Richtwerte ohne Quelle – sie stehen am Rechenweg und in den Hinweisen zum Ergebnis
export const UEBERSTAND = 1.1;
const ARBEITSRAUM = 0.5, HEIZLAST = 45 /* W je m² Wohnfläche */, M2_JE_HEIZKOERPER = 15, M2_JE_TUER = 20;
/** … in Worten, für den Hinweis am Ergebnis. */
export const RICHTWERTE = `Dachüberstand ${Math.round((UEBERSTAND - 1) * 100)} %, Arbeitsraum ${kommaText(ARBEITSRAUM)} m, Sockel ${kommaText(HOEHE)} m hoch, Heizlast ${HEIZLAST} W je m² Wohnfläche, ein Heizkörper je ${M2_JE_HEIZKOERPER} m², je Zimmer, Küche und Bad eine Innentür, ein Bad je Wohnung`;
/** Was die Rechnung noch nicht kennt – es fehlt in den Kosten und steht am Ergebnis dabei. */
const FEHLT = ['Außenanlagen (KG 500)', 'Baunebenkosten (KG 700)', 'Grund- und Fallleitungen', 'Sonnenschutz', 'Balkone und Terrassen', 'Beleuchtung', 'Aufzug'];
/** … beim Anbau dazu das, was am Haus selbst zu tun ist. */
export const FEHLT_AM_ANBAU = ['Außenanlagen', 'Grundleitungen', 'Sonnenschutz', 'Terrassen', 'Anpassungen am Haus neben der Öffnung', 'eine größere Heizung für das ganze Haus'];
/** … und bei einer Aufstockung. */
export const FEHLT_AN_AUFSTOCKUNG = ['Leitungen durch die Geschosse darunter', 'Sonnenschutz', 'Schornstein verlängern', 'eine größere Heizung für das ganze Haus', 'Schadstoffe im alten Dach'];
export const fehltImNeubau = (wohnen: boolean): string[] => (wohnen ? FEHLT : [...FEHLT, 'Heizung, Lüftung, Sanitär und Elektro', 'Innentüren', 'abgehängte Decken und Trennwandsysteme']);

export const mit = (rx: RegExp) => (s: VorlageSchicht) => s.optionen.find((o) => rx.test(optionText(o))) ?? null;
/** Die kleinste Option, deren Zahl (im Muster geklammert) reicht. */
export const ab = (rx: RegExp, wert: number) => (s: VorlageSchicht) => s.optionen.map((o) => ({ o, n: Number(rx.exec(optionText(o))?.[1]?.replace('.', '').replace(',', '.') ?? NaN) })).filter((x) => x.n >= wert).sort((x, y) => x.n - y.n)[0]?.o ?? null;
const EINE = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }), ZWEI = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const de = (x: number, stellen: 1 | 2 = 1) => (stellen === 1 ? EINE : ZWEI).format(x);

/** Räume, die ein Bad sind – im Raumprogramm eines Anbaus. */
export const NASSRAUM = /\bbad|dusch|\bwc\b/i;
/** Eine Menge an einem Körper – keine, wenn es nichts zu bauen gibt. */
export const eins = (koerper: string | null, name: string, menge: number, text: string, ebene: number | null = null): Menge[] => (menge > 0 ? [{ koerper, name, ebene, menge, text }] : []);
/** Die Teile eines Neubaus: wie sie heißen und wozu sie gehören. */
export const NEUTEILE = {
  baugrube: { name: 'Baugrube', bereich: 'Baustelle' },
  geruest: { name: 'Gerüst', bereich: 'Baustelle' },
  einrichtung: { name: 'Baustelleneinrichtung', bereich: 'Baustelle' },
  reinigung: { name: 'Baureinigung', bereich: 'Baustelle' },
  platte: { name: 'Bodenplatte', bereich: 'Rohbau' },
  kellerwand: { name: 'Kellerwände', bereich: 'Rohbau' },
  aussenwand: { name: 'Außenwand', bereich: 'Hülle' },
  fenster: { name: 'Fenster', bereich: 'Hülle' },
  haustuer: { name: 'Haustür', bereich: 'Hülle' },
  dachabbruch: { name: 'Altes Dach abbrechen', bereich: 'Baustelle' },
  notdach: { name: 'Notdach während der Bauzeit', bereich: 'Baustelle' },
  statik: { name: 'Verstärkung laut Statik', bereich: 'Rohbau' },
  durchbruch: { name: 'Öffnung zum Haus', bereich: 'Rohbau' },
  innenwand: { name: 'Innenwände', bereich: 'Rohbau' },
  decke: { name: 'Decken', bereich: 'Rohbau' },
  flachdach: { name: 'Flachdach', bereich: 'Hülle' },
  dachtragwerk: { name: 'Dachstuhl', bereich: 'Hülle' },
  dachdeckung: { name: 'Dachdeckung', bereich: 'Hülle' },
  dachrinne: { name: 'Dachentwässerung', bereich: 'Hülle' },
  dachinnen: { name: 'Dach innen: Dämmung und Bekleidung', bereich: 'Hülle' },
  oberste_decke: { name: 'Dämmung der obersten Decke', bereich: 'Hülle' },
  treppe: { name: 'Treppe', bereich: 'Ausbau' },
  kellerboden: { name: 'Kellerboden', bereich: 'Ausbau' },
  kellerdecke: { name: 'Dämmung der Kellerdecke', bereich: 'Hülle' },
  waermeverteilung: { name: 'Wärmeverteilung und Fußboden', bereich: 'Ausbau' },
  boden: { name: 'Fußboden', bereich: 'Ausbau' },
  innentuer: { name: 'Innentüren', bereich: 'Ausbau' },
  heizung: { name: 'Wärmeerzeuger', bereich: 'Technik' },
  lueftung: { name: 'Lüftung', bereich: 'Technik' },
  sanitaer: { name: 'Sanitär', bereich: 'Technik' },
  elektro: { name: 'Elektro', bereich: 'Technik' },
} as const satisfies Record<string, { name: string; bereich: Bereich }>;
const teil = (t: keyof typeof NEUTEILE) => ({ teil: t as string, ...NEUTEILE[t] });

/** Die Teile eines Neubaus mit ihren Wegen und Mengen – je Baukörper andere (mit oder ohne Keller, geneigtes oder flaches Dach). */
export function neuteile(b: Baukoerper): Neuteil[] {
  const an = !!b.anbau, a = b.auf, keller = b.geschosse.find((x) => x.ebene < 0), oben = b.geschosse.filter((x) => x.ebene >= 0), wohnen = b.hausart != null, wohnungen = b.programm.reduce((s, z) => s + z.anzahl, 0), jeWohnung = b.nutz / Math.max(1, wohnungen), bgf = b.geschosse.reduce((s, x) => s + x.flaeche, 0);
  const umfang = 2 * (b.laenge + b.breite), fassade = b.waende.reduce((s, w) => s + w.netto + w.fenster, 0), hoehe = oben.reduce((s, x) => s + x.hoehe, 0), nutzAnteil = b.nutz / oben.reduce((s, x) => s + x.flaeche, 0);
  /** … eine Menge, die allein aus dem Flächenschätzverfahren folgt */
  const formel = (l: Menge[], aus: Menge['aus'] = 'flaechen'): Menge[] => (b.verfahren ? l.map((x) => ({ ...x, aus })) : l);
  // was es nur gibt, wenn Dach oder Keller so entschieden werden, wie gerade gezeigt
  const od = b.offen.dach ? ' (noch nicht entschieden)' : '', ok = b.offen.keller ? ' (noch nicht entschieden)' : '';
  const w = (v: string, m: Menge[], waehle?: Vorlagenteil['waehle']): Vorlagenteil => ({ v, m, ...(waehle ? { waehle } : {}) }), weg = (v: string, m: Menge[], ...dazu: Vorlagenteil[]): Neuweg => ({ wert: v, teile: [w(v, m), ...dazu] });
  const wand = formel(b.waende.flatMap((x) => eins(`wand.${x.ebene}`, `Außenwand ${x.name}`, x.netto, `Außenwand ${x.name} ohne Fenster`, x.ebene))), fenster = formel(b.waende.flatMap((x) => eins(`fenster.${x.ebene}`, `Fenster ${x.name}`, x.fenster, `Fensterfläche ${x.name}`, x.ebene)));
  // der Sockel (sockel.ts): so lang wie die Außenwände im Erdgeschoss; mit Keller darunter, ohne ihn der unterste Streifen der Wand – dort entfällt ihre äußere Schicht
  const unten = a ? undefined : b.waende.find((x) => x.ebene === 0), eg = b.geschosse.find((x) => x.ebene === 0), laenge = unten && eg?.hoehe ? (unten.netto + unten.fenster) / eg.hoehe : 0, imSockel = keller || !unten ? 0 : Math.min(laenge * HOEHE, unten.netto);
  const wandweg = (v: string): Neuweg => { const s = SOCKEL_NEUBAU[v]; if (!s || !(laenge > 0)) return weg(v, wand);
    const geteilt = imSockel > 0 ? wand.flatMap((m): Menge[] => (m.ebene === 0 ? [{ ...m, menge: m.menge - imSockel, text: `${m.text}, ohne ${de(imSockel)} m² Sockel` }, { ...m, menge: imSockel, text: `${de(laenge)} m × ${de(HOEHE)} m Sockelhöhe`, statt: s.statt }] : [m])).filter((m) => m.menge > 0) : wand;
    return weg(v, geteilt, w(VORLAGE_SOCKEL, [{ koerper: null, zu: 'wand.0', name: `Sockel${keller ? ok : ''} (angenommen)`, ebene: 0, menge: laenge * HOEHE, text: `Außenwände im Erdgeschoss ${de(laenge)} m × ${de(HOEHE)} m Sockelhöhe${keller ? ' – unter der Fassade, über dem Keller' : ''}` }],
      [[/dämm/i, s.daemmen ? (x, davor) => sockeldaemmung(x, dickeIn(davor.find((l) => l.name === s.statt)?.text ?? '')) ?? null : mit(/^ohne Dämmung/)]])); };
  const innen = formel(b.geschosse.flatMap((x) => eins(`innenwand.${x.ebene}`, `Innenwände ${x.name}`, x.flaeche * b.innenwandJeBgf, `${de(x.flaeche)} m² Geschossfläche × ${de(b.innenwandJeBgf, 2)} (Kennwert aus abgerechneten Gebäuden)`, x.ebene)), 'innenwand');
  // eine Decke über jedem Geschoss, über dem noch eines liegt – unter einem kalten Dach auch über dem obersten
  const decken = formel(b.geschosse.filter((x) => b.geschosse.some((y) => y.ebene === x.ebene + 1) || (b.dach === 'kalt' && x === b.geschosse.at(-1))).flatMap((x) => eins(`decke.${x.ebene}`, `Decke über ${x.name}${x.ebene < 0 ? ok : ''}`, x.flaeche, `Geschossfläche ${x.name}`, x.ebene)));
  const boeden = (ebenen: (e: number) => boolean) => oben.filter((x) => ebenen(x.ebene)).flatMap((x) => eins(`boden.${x.ebene}`, `Fußboden ${x.name}`, x.flaeche * nutzAnteil, `Nutzfläche ${x.name}: ${de(x.flaeche)} m² × ${de(nutzAnteil, 2)}`, x.ebene));
  const dach = eins('dach', `Dach${od}`, b.dachflaeche * UEBERSTAND, `Dachfläche ${de(b.dachflaeche)} m² mit 10 % Überstand`), dachInnen = formel(eins('dach', `Dach${od}`, b.dachflaeche, `Dachfläche ${de(b.dachflaeche)} m²`)), flach = formel(eins('dach', `Flachdach${od}`, b.grund, 'Grundfläche des Hauses'));
  const kw = (b.nutz * HEIZLAST) / 1000, last = `${de(b.nutz)} m² × ${HEIZLAST} W = ${de(kw)} kW`, erzeuger = eins('heizung', 'Wärmeerzeuger', 1, `ein Gerät für ${last}`), je = (koerper: string, name: string, n: number, text = `${n} Wohnungen`) => eins(koerper, name, n, text);
  const wohn = (koerper: string, name: string) => eins(koerper, name, b.nutz, `Wohnfläche ${de(b.nutz)} m²`), erdgeschoss = !keller && !a, zimmer = b.programm.filter((z) => !NASSRAUM.test(z.was) && !/flur|diele/i.test(z.was)).reduce((s, z) => s + z.anzahl, 0), tueren = a && !a.raeume ? Math.max(1, Math.round(b.nutz / M2_JE_TUER)) : a ? zimmer + Math.round(Math.max(0, b.nutz - programmFlaeche(b.programm)) / M2_JE_TUER) : an ? zimmer : b.programm.reduce((s, z) => s + z.anzahl * (z.zimmer + 1), 0), kuechen = an ? b.programm.filter((z) => /küche/i.test(z.was)).length : wohnungen;
  // der Fußboden hängt an der Wärmeverteilung: Heizestrich über der Fußbodenheizung oder gewöhnlicher Estrich; über der Bodenplatte kommt die Abdichtung dazu
  const fussboden = (v: string, estrich: RegExp): Vorlagenteil[] => [w(v, boeden((e) => !(erdgeschoss && e === 0))), ...(erdgeschoss ? [w('324.01', boeden((e) => e === 0), [[/estrich/i, mit(estrich)]])] : [])];
  const verteilung = (rx: RegExp) => w('422.03', wohn('flaechenheizung', 'Heizflächen und Verteilung'), [[/system/i, mit(rx)], [/brandschutz/i, mit(b.hausart === 'mfh' ? /MFH/ : /EFH/)]]);
  // ein Flachdach am Haus braucht den Anschluss an seine Wand
  const amHaus = an && !a ? [w('363.20', eins(null, 'Anschluss des Flachdachs an das Haus', b.laenge, `Längsseite ${de(b.laenge)} m`))] : [];
  // eine Aufstockung: Das alte Dach geht, die Treppe führt weiter – ist das Dachgeschoss heute ausgebaut, gibt es sie dorthin schon
  const laeufe = a ? oben.length - (a.alt.treppe ? 1 : 0) : b.geschosse.length - 1, geht = a?.alt.flaechen.map((x): Menge => ({ koerper: null, name: x.name, ebene: null, menge: x.flaeche, text: x.text, abbruch: { ...(x.id ? { id: x.id } : { kennung: 'dach' }), teil: 'dach' } })) ?? [];
  const schaltbar = (t: Neuteil): Neuteil => (a?.ohne.includes(t.teil) ? { ...t, wege: [{ wert: 'ohne', titel: 'abgeschaltet', teile: [] }] } : t);
  const aufsatz: Neuteil[] = !a ? [] : [
    { ...teil('dachabbruch'), wege: [{ wert: 'abbruch', titel: a.alt.flach ? 'Flachdachaufbau bis auf die Rohdecke' : 'Deckung und Dachstuhl', teile: a.alt.flach ? [w('394.06', geht, [[/deckung/i, mit(/^Flachdachaufbau bis 15/)]])] : [w('394.06', geht, a.alt.gedaemmt ? [[/dämmung/i, mit(/^Mineralwolle neu/)]] : undefined), w('394.17', geht),
      w('394.01', a.alt.giebel.map((x) => ({ koerper: null, name: x.name, ebene: null, menge: x.flaeche, text: `Wandfläche ${de(x.flaeche)} m²`, abbruch: { ...(x.id ? { id: x.id } : { kennung: x.kennung! }), teil: 'dach' as const } })), [[/^wand/i, mit(/bis 24 cm/)]]),
      w('394.04', eins(null, 'Altes Dachgeschoss entkernen', a.alt.dachgeschoss, `Geschossfläche ${de(a.alt.dachgeschoss)} m²`))] }] },
    schaltbar({ ...teil('notdach'), wege: [weg('398.02', eins(null, 'Notdach (angenommen)', b.grund, `Grundfläche ${de(b.grund)} m²`))] }),
    ...(a.betrag > 0 ? [{ ...teil('statik'), wege: [{ wert: 'betrag', titel: 'eigener Betrag, geschätzt', teile: [{ ...w('395.S', eins(null, 'Verstärkung am Haus laut Statik (geschätzt)', 1, 'eigener Betrag')), betrag: { euro: a.betrag, name: 'Eigener Betrag, geschätzt', ...(a.imLv ? { imLv: 'Verstärkung am Haus laut Statik' } : {}) } }] }] }] : []),
  ];
  const teile: Neuteil[] = [
    ...aufsatz,
    ...(a ? [] : [{ ...teil('baugrube'), wege: [weg(keller ? '311.02' : '311.06', eins(null, 'Baugrube', (b.laenge + 2 * ARBEITSRAUM) * (b.breite + 2 * ARBEITSRAUM), `(${de(b.laenge)} + 1,0) × (${de(b.breite)} + 1,0) m, Arbeitsraum 0,5 m ringsum`))] }]),
    { ...teil('geruest'), wege: [{ wert: a ? 'geruest' : hoehe <= 8 ? '392.02' : '392.01', teile: [w(hoehe + (a?.unten.hoehe ?? 0) <= 8 ? '392.02' : '392.01', eins(null, 'Fassadengerüst', fassade + (a?.unten.fassade ?? 0), a ? (a.unten.fassade ? 'Außenwände mit Fenstern, vom Boden an' : 'neue Außenwände – am Haus steht schon ein Gerüst') : 'Außenwände mit Fenstern'))] }] },
    ...(wohnen ? [{ ...teil('einrichtung'), wege: [{ wert: '391.07', teile: [w('391.07', eins(null, 'Baustelleneinrichtung', bgf, 'Brutto-Grundfläche'), [[/projekt/i, mit(an ? /^Anbau/ : b.hausart === 'mfh' ? /^MFH/ : /^EFH/)]])] }] }] : []),
    { ...teil('reinigung'), wege: [weg('397.03', eins(null, 'Baureinigung', bgf, 'Brutto-Grundfläche'))] },
    ...(a ? [] : [{ ...teil('platte'), wege: [weg(keller ? '322.05' : '322.04', formel(eins('platte', 'Bodenplatte', b.grund, 'Grundfläche des Hauses', keller ? -1 : 0)))] }]),
    ...(keller ? [{ ...teil('kellerwand'), wege: ['331.09', '331.10', '331.08'].map((v) => weg(v, eins('kellerwand', `Kellerwände${ok}`, umfang * keller.hoehe, `Umfang ${de(umfang)} m × ${de(keller.hoehe, 2)} m`, -1))) }] : []),
    { ...teil('aussenwand'), wege: ['331.01', '331.02', '331.03', '331.07', ...(b.hausart === 'efh' ? [] : ['331.04'])].map(wandweg) },
    { ...teil('fenster'), wege: ['334.01', '334.02', '334.03'].map((v) => weg(v, fenster)) },
    a ? schaltbar({ ...teil('durchbruch'), wege: [{ wert: '394.09', teile: [w('394.09', eins(null, 'Treppenöffnung in der vorhandenen Decke (angenommen)', a.alt.treppe ? 0 : 2, 'rund 3 m² für die Treppe, zwei Öffnungen bis 2 m²'), [[/durchbruch/i, mit(/^Deckenöffnung/)]])] }] })
      : an ? { ...teil('durchbruch'), wege: [weg('334.17', eins(null, 'Öffnung in der Außenwand des Hauses', oben.length, 'je Geschoss eine'))] } : { ...teil('haustuer'), wege: [weg('334.10', eins('haustuer', 'Haustür', 1, 'eine je Haus', 0))] },
    { ...teil('innenwand'), wege: ['341.01', '342.09', '342.01'].map((v) => weg(v, innen)) },
    ...(decken.length ? [{ ...teil('decke'), wege: [['351.02', '354.01'], ['351.03', '354.01'], ['351.04', '354.08']].map(([v, unten]) => weg(v!, decken, w(unten!, decken))) }] : []),
    ...(b.dach === 'flach' ? [{ ...teil('flachdach'), wege: [weg('361.04', flach, w('363.09', flach), w('364.04', flach), ...amHaus), weg('361.07', flach, w('363.10', flach), ...amHaus), weg('361.03', flach, w('363.15', flach), w('354.08', flach), ...amHaus)] }]
      : [{ ...teil('dachtragwerk'), wege: ['361.02', '361.01'].map((v) => weg(v, dach)) }, { ...teil('dachdeckung'), wege: ['363.01', '363.02', '363.03'].map((v) => weg(v, dach)) },
        { ...teil('dachrinne'), wege: [weg('363.21', eins('dachrinne', 'Rinnen und Fallrohre', 2 * b.laenge, `zwei Traufen je ${de(b.laenge)} m`))] },
        b.dach === 'ausgebaut' ? { ...teil('dachinnen'), wege: [weg('364.03', dachInnen)] }
          : { ...teil('oberste_decke'), wege: [weg(OBERSTE_DECKE, eins(`decke.${b.geschosse.at(-1)!.ebene}`, `Decke über ${b.geschosse.at(-1)!.name}`, b.geschosse.at(-1)!.flaeche, 'Fläche des obersten Geschosses', b.geschosse.at(-1)!.ebene))] }]),
    ...(a || (b.geschosse.length > 1 && !an) ? [schaltbar({ ...teil('treppe'), wege: ['351.07', '351.06'].map((v) => weg(v, eins('treppe', a ? 'Treppe (angenommen)' : 'Treppe', laeufe, a ? `ein Lauf je neuem Geschoss${a.alt.treppe ? ', ins alte Dachgeschoss führt schon einer' : ''}` : `${b.geschosse.length} Geschosse, ein Lauf je Geschosswechsel`, a ? a.ab : null))) })] : []),
    ...(keller ? [{ ...teil('kellerboden'), wege: [weg('324.03', eins('boden.-1', `Fußboden Keller${ok}`, keller.flaeche * nutzAnteil, 'Nutzfläche des Kellers', -1))] },
      { ...teil('kellerdecke'), wege: [weg('354.07', eins('decke.-1', `Decke über ${keller.name}${ok}`, keller.flaeche, 'Fläche des Kellers', -1))] }] : []),
    // Boden und Wärmeverteilung sind eine Entscheidung: Eine Fußbodenheizung liegt im Estrich
    ...(wohnen ? [{ ...teil('waermeverteilung'), wege: [
      { wert: 'fbh', titel: 'Fußbodenheizung im Heizestrich', teile: [...fussboden('353.05', /Heizestrich/), w('423.03', wohn('flaechenheizung', 'Heizflächen und Verteilung')), verteilung(/FBH/)] },
      { wert: 'heizkoerper', titel: 'Heizkörper, gewöhnlicher Estrich', teile: [...fussboden('353.02', /^Zementestrich/), verteilung(/^Heizkörper-Zweirohrsystem MSV/)] }] }]
      : [{ ...teil('boden'), wege: ['353.02', '353.01', '353.03', '353.04'].map((v): Neuweg => ({ wert: v, teile: fussboden(v, /^Zementestrich/) })) }]),
    ...(wohnen ? [
      { ...teil('innentuer'), wege: [weg('344.01', eins('tuer.zimmer', 'Zimmertüren', tueren, `${an ? 'je Raum' : 'je Zimmer und Küche'} eine: ${tueren}`), w('344.02', eins('tuer.bad', 'Badtüren', b.baeder, `je Bad eine: ${b.baeder}`)), ...(b.hausart === 'mfh' && !an ? [w('344.05', eins('tuer.wohnung', 'Wohnungseingangstüren', wohnungen, `${wohnungen} Wohnungen`))] : []))] },
      // was das Haus schon hat, bekommt der Anbau nicht noch einmal
      ...(an ? [] : [{ ...teil('heizung'), wege: ([['421.01', /wärmepumpe/i, /([\d,]+) kW/], ['421.03', /sonden/i, /([\d,]+) kW/], ['421.07', /station/i, /([\d,]+) kW/], ['421.06', /kessel/i, /([\d,]+) kW/]] as const).map(([v, schicht, rx]): Neuweg => ({ wert: v, teile: [w(v, erzeuger, [[schicht, ab(rx, kw)]])] })) },
      { ...teil('lueftung'), wege: [{ wert: '431.01', teile: [w('431.01', je('lueftung', 'Wohnungslüftung', wohnungen), [[/gerät/i, ab(/bis ca\. (\d+) m²/, jeWohnung)], [/brandschutz/i, mit(b.hausart === 'mfh' ? /MFH/ : /ohne/i)]])] }, { wert: 'fenster', titel: 'Fensterlüftung, keine Anlage', teile: [] }] }]),
      ...(an && !b.baeder && !kuechen ? [] : [{ ...teil('sanitaer'), wege: [{ wert: 'sanitaer', titel: an ? 'Bad und Küchenanschluss, soweit das Programm sie nennt' : 'Bäder, Küchenanschlüsse, Hausanschluss', teile: [w('412.15', je('sanitaer.bad', 'Bäder', b.baeder, `${b.baeder} Bäder`), [[/fliesen/i, mit(/Wandfliesen 20 m²/)]]), w('412.13', je('sanitaer.kueche', 'Küchenanschlüsse', kuechen)), ...(an ? [] : [w('412.02', je('sanitaer.anschluss', 'Hausanschluss Trinkwasser', 1, 'einer je Haus')), ...(b.hausart === 'mfh' ? [w('412.20', je('sanitaer.wohnung', 'Wohnungsanschlüsse Trinkwasser', wohnungen))] : [])])] }] }]),
      { ...teil('elektro'), wege: [{ wert: 'elektro', titel: an ? 'Installation der neuen Räume' : 'Installation der Wohnungen, Zählerschrank, Rauchwarnmelder, Telekommunikation', teile: [w('444.01', wohn('elektroflaeche', 'Elektroinstallation'), [[/verteilung/i, ab(/bis (\d+) m²/, Math.min(130, an ? b.nutz : jeWohnung))]]), ...(an ? [] : [w('444.06', je('elektro.zaehler', 'Zählerschrank', 1, 'einer je Haus'), [[/zählerschrank/i, ab(/(\d+) Zählerpl/, wohnungen + 1)]]),
        w('456.01', je('elektro.melder', 'Rauchwarnmelder', wohnungen), [[/ausstattung/i, mit(jeWohnung <= 60 ? /^3 .*Einzel/ : jeWohnung <= 100 ? /^5 .*Einzel/ : /^7 .*Einzel/)]]), w('451.01', je('elektro.tk', 'Telekommunikationsanschluss', 1, 'einer je Haus')), ...(b.hausart === 'efh' ? [w('446.01', je('elektro.erdung', 'Erdung und Überspannungsschutz', 1, 'eine je Haus'))] : [])])] }] },
    ] : []),
  ];
  return teile.map((t) => ({ ...t, wege: t.wege.map((x) => ({ ...x, teile: x.teile.filter((y) => y.m.length > 0) })) }));
}
/** Die Dämmung der obersten Decke hat im Baukasten keine Vorlage – sie besteht aus den Positionen, mit denen auch der Bestand rechnet, und wie dort aus Mineralwolle (die Position nennt keine Wärmeleitstufe). */
export const OBERSTE_DECKE = '353.OGD';
export const obersteDecke = (positionen: Record<number, string>): Neuvorlage => ({ name: 'Dämmung oberste Geschossdecke, begehbar', einheit: 'm2', daten: { fest: [], schichten: [{ name: 'Dämmung', o: 70, optionen: Object.entries(positionen).sort(([a], [b]) => Number(b) - Number(a)).map(([cm, code], i) => ({ k: `${cm} cm`, t: `Mineralwolle bzw. Holzfaser, ${cm} cm, Laufbereiche mit OSB`, teile: [[code, 1]] as [string, number][], lagen: [{ s: BAUSTOFF.mineralwolle, d: Number(cm) }], ...(i ? {} : { std: true }) })) }] } });

/** Eine Vorlage des Baukastens mit ihrem Namen – für die Wege des Neubaus. */
export interface Neuvorlage { name: string; einheit: string; daten: VorlageDaten }
/** Alle Vorlagen, die ein Neubau brauchen kann. */
export const NEUBAU_VORLAGEN = ['311.02', '311.06', '392.01', '392.02', '391.07', '397.03', '322.04', '322.05', '324.01', '324.03', '331.01', '331.02', '331.03', '331.04', '331.07', '331.08', '331.09', '331.10', VORLAGE_SOCKEL, '334.01', '334.02', '334.03', '334.10', '341.01', '342.01', '342.09', '344.01', '344.02', '344.05', '351.02', '351.03', '351.04', '351.06', '351.07',
  '353.01', '353.02', '353.03', '353.04', '353.05', '354.01', '354.07', '354.08', '361.01', '361.02', '361.03', '361.04', '361.07', '363.01', '363.02', '363.03', '363.09', '363.10', '363.15', '363.21', '364.03', '364.04', '412.02', '412.13', '412.15', '412.20', '421.01', '421.03', '421.06', '421.07', '422.03', '423.03', '431.01', '444.01', '444.06', '446.01', '451.01', '456.01'];

/** Konstruktionsregel (Konzept: „Konstruktionsregeln, Normen und Plausibilitäten“, „mehrere plausible Varianten“): Was nicht zusammenpasst, ist keine Variante. Decke und
 *  Flachdach aus Stahlbeton liegen nicht auf einem Holzrahmenbau. Eigene Regel, ohne Quelle. */
const PASST_NICHT: [teil: string, weg: string, teil: string, weg: string][] = [['aussenwand', '331.07', 'flachdach', '361.04'], ['aussenwand', '331.07', 'decke', '351.02'], ['aussenwand', '331.07', 'decke', '351.03']];
/** Die Teile mit den Wegen, die zu dem passen, was schon entschieden ist (`gesagt`: der gewählte Weg eines Teils). Eine Entscheidung selbst bleibt, wie sie ist. */
export const passende = (teile: Neuteil[], gesagt: (teil: string) => string | undefined): Neuteil[] => teile.map((t) => { if (gesagt(t.teil) != null) return t;
  const weg = new Set(PASST_NICHT.flatMap(([a, x, b, y]) => (b === t.teil && gesagt(a) === x ? [y] : a === t.teil && gesagt(b) === y ? [x] : []))), wege = t.wege.filter((w) => !weg.has(w.wert)); return weg.size && wege.length ? { ...t, wege } : t; });
/** Der entschiedene Weg je Teil aus den Aussagen, die jemand gemacht hat. */
export const entschiedenAus = (eigen: { werte: Werte }[]) => (teil: string): string | undefined => { const w = eigen.find((z) => z.werte.eigenschaft === neuEigenschaft(teil))?.werte.wort; return w == null || w === '' ? undefined : String(w); };

/** Was eine Entscheidung im Neubau für das ganze Haus heißt, in den Wörtern des Bestands: Wärmeerzeuger und Lüftung (technik.ts), Tragwerk (Feld am Gebäude). */
export const ALS_ANGABE: Record<'heizung' | 'lueftung' | 'tragwerk', { teil: string; wege: Record<string, string> }> = {
  heizung: { teil: 'heizung', wege: { '421.01': 'wp_luft', '421.03': 'wp_sole', '421.07': 'fernwaerme', '421.06': 'pellet' } },
  lueftung: { teil: 'lueftung', wege: { '431.01': 'zentral', fenster: 'keine' } }, tragwerk: { teil: 'aussenwand', wege: { '331.07': 'holzrahmen' } } };

/** Wie die Aussage zu einem Teil heißt: der gewählte Weg – und die gewählten Schichten einer Vorlage (die Kürzel ihrer Optionen als Liste). */
export const neuEigenschaft = (teil: string) => `neu_${teil}`, schichtenEigenschaft = (vorlage: string) => `neu_schichten_${vorlage}`;
/** Zu welcher Vorlage eine Aussage über gewählte Schichten gehört – null: Es ist keine. */
export const schichtenVon = (eigenschaft: string): string | null => (eigenschaft.startsWith('neu_schichten_') ? eigenschaft.slice(14) : null);
export const QUELLE_NEUBAU = 'Übliche Wege des Bauteil-Baukastens – noch nicht entschieden';
/** Die Annahmen zum Neubau: je Teil seine üblichen Wege, bei mehreren jeder gleich (es gibt keine Statistik) – für den geplanten Zustand, Stufe D. */
export const neubauAnnahmen = (huelle: string, teile: Neuteil[]): Aussage[] => teile.flatMap((t) => t.wege.map((w): Aussage => ({ id: `${huelle}.${neuEigenschaft(t.teil)}=${w.wert}`, element: huelle, eigenschaft: neuEigenschaft(t.teil), wert: w.wert, stufe: 'D', quelle: QUELLE_NEUBAU, zustand: 'ziel', gewicht: 1 / t.wege.length })));

/** Was ein Weg baut, durchgerechnet: je Vorlage ihre Schichten mit Positionen und die Mengen, über die sie geht. */
export interface Neubaustueck { vorlage: string; name: string; einheit: string; mengen: Menge[]; schichten: Wandlage[]; /** Schichten, die jemand anders gewählt hat als üblich */ anders?: string[]; /** ein eigener Betrag statt Positionen, € netto */ betrag?: number; imLv?: string }
/** Die Schichten einer Vorlage: gewählt, nach dem Haus bestimmt (Größe des Geräts) oder die erste übliche Option. null: Keine Option passt – das wird gemeldet. */
export function neuSchichten(k: Katalog, t: Vorlagenteil, gewaehlt: string[] | undefined, davor: Wandlage[] = []): Wandlage[] | null {
  const v = k.vorlagen.bau?.[t.v]; if (!v) { k.luecke?.(`Vorlage ${t.v} fehlt im Baukasten`); return null; }
  const standard = standardWahl(v.daten), aus: Wandlage[] = [];
  for (const [i, s] of v.daten.schichten.entries()) {
    const regel = t.waehle?.find(([rx]) => rx.test(s.name))?.[1], hand = gewaehlt?.[i] != null ? s.optionen.find((o) => o.k === gewaehlt[i]) : undefined, o = hand ?? (regel ? regel(s, davor) : s.optionen[standard[i]!]);
    if (!o) { k.luecke?.(`„${v.name}“, ${s.name}: Der Baukasten hat keine passende Größe`); return null; }
    if (o.teile.length) aus.push({ id: `${t.v}:${s.name}`, name: s.name, text: optionText(o), teile: o.teile, schicht: true, ...(s.o != null ? { quer: { stelle: s.o, lagen: o.lagen ?? (o.holz ? [] : null), ...(o.holz ? { holz: o.holz } : {}) } } : {}), ...(o.uw != null ? { uw: o.uw } : {}) });
  }
  if (v.daten.fest.length) aus.push({ id: `${t.v}:Einbau`, name: 'Nebenleistungen', text: 'was die Vorlage immer enthält', teile: v.daten.fest, schicht: false });
  return aus;
}
/** Was jemand anders gewählt hat, als die Vorlage üblich vorsieht – in Worten, für den Namen. */
const abweichend = (d: VorlageDaten, gewaehlt: string[] | undefined): string[] => { const ueblich = standardWahl(d); return gewaehlt ? d.schichten.flatMap((s, i) => { const o = s.optionen.find((x) => x.k === gewaehlt[i]); return o && o !== s.optionen[ueblich[i]!] ? [optionText(o)] : []; }) : []; };
/** Ein Teil des Neubaus für den Rechenkern: seine Wege, wie sie heißen, und welche Schichten jemand anders gewählt hat. `schluessel`: woran sich das Ergebnis erkennen lässt (Merker). */
export interface Neuelement { teil: Neuteil; schichten: Record<string, string[]>; titel: string[]; schluessel: string }
export const wegTitel = (w: Neuweg, vorlagen: Record<string, Neuvorlage> | undefined): string => w.titel ?? vorlagen?.[w.wert]?.name ?? w.wert;
export const neuelement = (teil: Neuteil, schichten: Record<string, string[]>, vorlagen: Record<string, Neuvorlage> | undefined): Neuelement => ({ teil, schichten, titel: teil.wege.map((w) => wegTitel(w, vorlagen)),
  schluessel: JSON.stringify([teil.teil, teil.wege.map((w) => [w.wert, w.teile.map((t) => [t.v, t.m, schichten[t.v] ?? null, t.betrag?.euro ?? 0, t.betrag?.imLv ?? ''])])]) });
/** Wie der Rechenkern den gewählten Weg eines Teils nennt. */
export const neuName = (huelle: string, teil: string): string => `${huelle}.ziel_${neuEigenschaft(teil)}`;

/** Was an einer Raumfläche je m² zu leisten ist, deren heutiger Aufbau bekannt ist: derselbe Vergleich, mit dem das Raumbuch seine Leistungen führt – was gleich
 *  bleibt, kostet nichts, was geht, wird zurückgebaut. */
function ausVergleich(k: Katalog, h: Raumstand, name: string, schichten: Wandlage[]): NonNullable<Menge['leisten']> {
  const vorlagen = VORLAGEN_RUECKBAU_RAUM.flatMap((code) => (k.vorlagen.bau?.[code] ? [{ ...k.vorlagen.bau[code]!.daten, code }] : [])), fest = schichten.filter((l) => !l.schicht).flatMap((l) => l.teile);
  const w = wechsel(h.rolle, h.von, { name, fest, schichten: schichten.filter((l) => l.schicht).map((l, i) => ({ id: l.id, werte: { material: `${l.name}: ${l.text}`, reihe: i + 1, teile: JSON.stringify(l.teile) } })) }, vorlagen, h.wahl, h.befunde ? befundAn(k.schadstoffe ?? [], h.befunde) : undefined);
  const weg = (mit: boolean) => w.rueckbau.filter((x) => !!x.teile.length === mit).map((x) => x.text.replace(/^Rückbau: /, ''));
  return { teile: [...(w.herstellen ? w.herstellen.flatMap((x) => x.teile) : schichten.flatMap((l) => l.teile)), ...w.rueckbau.flatMap((x) => x.teile)], geht: weg(true), ohne: weg(false), bleibt: w.schichten.filter((s) => s.was === 'bleibt').map((s) => s.geplant) };
}
/** Die Regeln eines Teils: der gewählte Weg mit seinen Vorlagen, daraus die Positionen über alle Mengen. */
export function neuRegeln(id: string, e: Neuelement, huelle: string, k: Katalog): Regel<unknown>[] {
  const { teil, schichten } = e, name = neuName(huelle, teil.teil);
  /** Was ein Weg baut, je Vorlage – null, wo der Baukasten nichts Passendes hat. */
  const stuecke = (w: Neuweg, kat: Katalog): (Neubaustueck | null)[] => { const davor: Wandlage[] = [];
    return w.teile.map((t) => { if (t.betrag) return { vorlage: t.v, name: t.betrag.name, einheit: 'psch', mengen: t.m, schichten: [], betrag: t.betrag.euro, ...(t.betrag.imLv ? { imLv: t.betrag.imLv } : {}) };
      const s = neuSchichten(kat, t, schichten[t.v], davor), n = kat.vorlagen.bau?.[t.v]; davor.push(...(s ?? []));
      return s && n ? { vorlage: t.v, name: n.name, einheit: n.einheit, mengen: t.m.map((m) => (m.heute ? { ...m, leisten: ausVergleich(kat, m.heute, n.name, s) } : m.statt ? { ...m, leisten: { teile: s.flatMap((x) => (x.name === m.statt ? [] : x.teile)), geht: [], ohne: [], bleibt: [] } } : m)), schichten: s, anders: abweichend(n.daten, schichten[t.v]) } : null; }); };
  return [
    { ziel: `${id}.weg`, aus: [name], rechne: (v): Neubaustueck[] | null => {
      const w = teil.wege.find((x) => x.wert === v[name]); if (!w) return null;
      const l = stuecke(w, k);
      if (l.every((x) => x)) return l as Neubaustueck[];
      // Kennt der Baukasten für keinen Weg eine passende Größe (Wärmeerzeuger eines großen Hauses), fehlt nur dieser Posten – mit Namen, nicht das ganze Haus
      const still = { ...k, luecke: undefined }, fehlt = (x: Neuweg) => stuecke(x, still).map((s, i) => (s ? null : x.teile[i]!)).filter((t) => t != null);
      if (teil.wege.some((x) => { const f = fehlt(x); return !f.length || f.some((t) => !k.vorlagen.bau?.[t.v]); })) return null;
      k.luecke?.(`${[...new Set(fehlt(w).flatMap((t) => t.m.map((m) => m.name)))].join(', ')}: fehlt in den Kosten`);
      return l.filter((x) => x != null); }, text: 'der gewählte Weg aus den Vorlagen des Bauteil-Baukastens' },
    { ziel: `${id}.teile`, aus: [`${id}.weg`], rechne: (v): Teilelement[] | null => {
      const je = (v[`${id}.weg`] as Neubaustueck[]).flatMap((x) => { const menge = x.mengen.reduce((s, m) => s + (m.leisten ? 0 : m.menge), 0); return [...(menge > 0 ? x.schichten.flatMap((s) => s.teile).map(([code, f]) => ({ menge: menge * f, preis: k.preis(code) })) : []), ...x.mengen.flatMap((m) => (m.leisten?.teile ?? []).map(([code, f]) => ({ menge: m.menge * f, preis: k.preis(code) })))]; });
      const eigene = (v[`${id}.weg`] as Neubaustueck[]).flatMap((x): Teilelement[] => (x.betrag ? [{ element: id, art: 'neu', schritt: teil.name, menge: 1, einheit: 'psch', preis: { code: '', kurz: x.name, einheit: 'psch', von: x.betrag, mittel: x.betrag, bis: x.betrag } }] : []));
      return je.some((x) => !x.preis) ? null : [...eigene, ...je.map((x): Teilelement => ({ element: id, art: 'neu', schritt: teil.name, menge: x.menge, einheit: x.preis!.einheit, preis: x.preis! }))]; }, text: 'Positionen der Schichten mal Menge' },
    { ziel: `${id}.anzahl`, aus: [], rechne: () => 1, text: 'ein Teil des Hauses' },
  ];
}
