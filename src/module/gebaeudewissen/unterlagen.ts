// Gebäudewissen – was in einer Unterlage (Baubeschreibung, Energieausweis, Bauakte) über das Haus steht (Plan-Dokument, Phase 6: „Pläne und Bauakte über die
// KI-Schicht … Angaben als Vorschläge zum Bestätigen“). Gelesen wird sie von der KI-Schicht (ui/wissen/unterlagen.tsx); hier steht, wonach gefragt wird, und
// die Prüfung der Antwort: Es zählt nur, was es als Wert gibt und was mit einer Stelle belegt ist, die wirklich so in der Unterlage steht. Reine Rechnung.
import type { Bestandsbibliothek } from './bestand';
import { NACHBARSCHAFT } from './flaechen';
import { EINHEIT, NAME, wertText } from './namen';
import { ANLAGEN, type Anlage } from './technik';

/** Kennung des Belegs einer Unterlage: dahinter die Prüfsumme ihres Textes – dieselbe Datei noch einmal gelesen ist derselbe Beleg. */
export const UNTERLAGE = 'unterlage:';
/** Wonach gefragt wird: ein Wort aus einer Liste – oder eine Zahl in ihren Grenzen. */
export interface Gesucht { eigenschaft: string; werte?: string[]; von?: number; bis?: number }
export interface Gefunden { eigenschaft: string; wert: string | number; stelle: string }

const JA = ['ja', 'nein'];
/** Eine Dämmstärke sagt auch, dass gedämmt ist. */
export const FOLGT: Record<string, string> = { daemmung_cm: 'gedaemmt', dach_daemmung_cm: 'dach_gedaemmt', ogd_daemmung_cm: 'ogd_gedaemmt', kd_daemmung_cm: 'kd_gedaemmt' };

/** Die Eigenschaften des Hauses, die eine Unterlage nennen kann – mit den Werten, die der Katalog für seine Bauzeit kennt. `jahr`: das laufende Jahr. */
export function gesuchteAngaben(b: Bestandsbibliothek | null, jahr: number): Gesucht[] { return alleAngaben(b, jahr).filter((g) => !g.werte || g.werte.length > 0); }
export function alleAngaben(b: Bestandsbibliothek | null, jahr: number): Gesucht[] {
  const worte = (l: { optionen: { w: string }[] }[] | undefined) => [...new Set((l ?? []).slice(0, 1).flatMap((s) => s.optionen.map((o) => o.w)))];
  const steine = Object.values(b?.wand ?? {}).flatMap((s) => s.filter((x) => x.eig === 'wandbaustoff')), rahmen = Object.values(b?.fenster ?? {}).flat();
  return [
    { eigenschaft: 'baujahr', von: 1500, bis: jahr }, { eigenschaft: 'geschosszahl', von: 1, bis: 30 }, { eigenschaft: 'haus_grundflaeche_m2', von: 20, bis: 20000 }, { eigenschaft: 'nachbarn', werte: [...NACHBARSCHAFT] },
    { eigenschaft: 'bauart', werte: Object.keys(b?.wand ?? {}) }, { eigenschaft: 'wandbaustoff', werte: [...new Set(steine.flatMap((s) => s.optionen.map((o) => o.w)))] }, { eigenschaft: 'dicke_cm', von: 8, bis: 120 }, { eigenschaft: 'luftschicht_cm', von: 1, bis: 20 },
    { eigenschaft: 'gedaemmt', werte: JA }, { eigenschaft: 'daemmung_cm', von: 1, bis: 40 },
    { eigenschaft: 'verglasung', werte: Object.keys(b?.fenster ?? {}) }, { eigenschaft: 'rahmen', werte: [...new Set(rahmen.flatMap((s) => s.optionen.map((o) => o.w)))] }, { eigenschaft: 'fenster_uw', von: 0.5, bis: 6 },
    { eigenschaft: 'dach_oben', werte: ['ausgebaut', 'kalt', 'nichts', 'staffel'] }, { eigenschaft: 'dachform', werte: ['sattel', 'walm', 'pult'] }, { eigenschaft: 'dachneigung', von: 5, bis: 75 }, { eigenschaft: 'drempel_m', von: 0, bis: 3 },
    { eigenschaft: 'dachaufbau', werte: worte(b?.oben?.dach) }, { eigenschaft: 'dach_gedaemmt', werte: JA }, { eigenschaft: 'dach_daemmung_cm', von: 1, bis: 50 },
    { eigenschaft: 'oberste_decke', werte: worte(b?.oben?.decke) }, { eigenschaft: 'ogd_gedaemmt', werte: JA }, { eigenschaft: 'ogd_daemmung_cm', von: 1, bis: 50 },
    { eigenschaft: 'unter_eg', werte: ['keller_kalt', 'keller_warm', 'kein_keller'] }, { eigenschaft: 'kellerdecke', werte: worte(b?.unten?.kellerdecke) }, { eigenschaft: 'kd_gedaemmt', werte: JA }, { eigenschaft: 'kd_daemmung_cm', von: 1, bis: 30 },
    ...(Object.keys(ANLAGEN) as Anlage[]).map((a) => ({ eigenschaft: a, werte: ANLAGEN[a].heute })),
  ];
}

/** Wozu noch niemand etwas gesagt hat (`gesagt`: Eigenschaft → Wert). Wie dick gedämmt ist, fehlt nur, wo gedämmt ist. */
export const fehlendeAngaben = (gesagt: ReadonlyMap<string, unknown>): string[] => alleAngaben(null, 0).map((g) => g.eigenschaft).filter((e) => !gesagt.has(e) && (!FOLGT[e] || gesagt.get(FOLGT[e]) === 'ja'));

/** „Was war üblich?“: die Frage ans Internet zu einer Rückfrage – ohne Anschrift, ohne Projekt. */
export const ueblichFrage = (o: { frage: string; antworten: string[]; bauzeit: string; art?: string; land?: string }): string => [`Frage: ${o.frage}`, o.art ? `Gebäudeart: ${o.art}` : '', `Bauzeit: ${o.bauzeit}`, o.land ? `Bundesland: ${o.land}` : '', `Mögliche Antworten: ${o.antworten.join('; ')}`].filter(Boolean).join('\n');

/** Die Unterlage in Teilen, die auf einmal gelesen werden können – getrennt nur zwischen Zeilen. */
export function inTeilen(zeilen: string[], laenge: number): string[] {
  const aus: string[] = []; let teil = '';
  for (const z of zeilen.flatMap((x) => (x.length > laenge ? x.match(new RegExp(`.{1,${laenge}}`, 'gsu'))! : [x]))) { if (teil && teil.length + z.length + 1 > laenge) { aus.push(teil); teil = ''; } teil += teil ? `\n${z}` : z; }
  return teil.trim() ? [...aus, teil] : aus;
}

/** Was die KI gefragt wird: die Angaben mit ihren möglichen Werten, darunter ein Teil der Unterlage. */
export function unterlageFrage(gesucht: Gesucht[], teil: string): string {
  return ['Gesuchte Angaben (Kennung: Bedeutung = mögliche Werte):', ...gesucht.map((g) => `${g.eigenschaft}: ${(NAME[g.eigenschaft] ?? g.eigenschaft).replace(/\?$/, '')} = ${g.werte ? g.werte.map((w) => { const t = wertText(g.eigenschaft, w); return t === w ? w : `${w} (${t})`; }).join(' | ') : `Zahl${EINHEIT[g.eigenschaft] ? ` in ${EINHEIT[g.eigenschaft]}` : ''}`}`), '', 'Unterlage:', teil].join('\n');
}

/** Was die KI gefragt wird, wenn im Plan ein Material steht, das sich nicht eindeutig zuordnen lässt. */
export const materialFrage = (frage: string, baujahr: string, imPlan: string[], antworten: string[]): string =>
  [`Frage: ${frage}`, `Baujahr: ${baujahr}`, 'Im Plan steht:', ...imPlan.map((x) => `- ${x}`), 'Mögliche Antworten:', ...antworten.map((x, i) => `${i + 1}: ${x}`)].join('\n');

/** Nur Buchstaben und Ziffern: Zeilenumbrüche, Trennstriche und Anführungszeichen sind beim Abschreiben nicht dieselben. */
export const nackt = (t: string) => t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Die Antwort der KI, geprüft: `gefunden` mit der Stelle in der Unterlage (derselbe Wert einmal), `verworfen`: wie viele keinen gültigen Wert oder keine solche
 *  Stelle hatten. */
export function unterlagePruefen(antwort: unknown, gesucht: Gesucht[], unterlage: string): { gefunden: Gefunden[]; verworfen: number } {
  const text = nackt(unterlage), je = new Map(gesucht.map((g) => [g.eigenschaft, g])), aus = new Map<string, Gefunden>(); let verworfen = 0;
  const liste = (antwort as { angaben?: unknown } | null)?.angaben;
  for (const x of Array.isArray(liste) ? liste as Record<string, unknown>[] : []) {
    const g = je.get(String(x?.kennung ?? '')), stelle = String(x?.stelle ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), roh = x?.wert;
    const zahl = typeof roh === 'number' ? roh : /^\s*\d+(?:[.,]\d+)?\s*$/.test(String(roh ?? '')) ? Number(String(roh).replace(',', '.')) : NaN;
    const wert = !g ? null : g.werte ? g.werte.find((w) => w.toLowerCase() === String(roh ?? '').trim().toLowerCase()) ?? null : zahl >= g.von! && zahl <= g.bis! ? zahl : null;
    if (!g || wert == null || nackt(stelle).length < 4 || !text.includes(nackt(stelle))) { verworfen++; continue; }
    const k = `${g.eigenschaft}=${wert}`; if (!aus.has(k)) aus.set(k, { eigenschaft: g.eigenschaft, wert, stelle });
  }
  for (const f of [...aus.values()]) { const ja = FOLGT[f.eigenschaft]; if (ja && ![...aus.values()].some((y) => y.eigenschaft === ja)) aus.set(`${ja}=ja`, { eigenschaft: ja, wert: 'ja', stelle: f.stelle }); }
  const reihe = new Map(gesucht.map((g, i) => [g.eigenschaft, i]));
  return { gefunden: [...aus.values()].sort((p, q) => reihe.get(p.eigenschaft)! - reihe.get(q.eigenschaft)!), verworfen };
}
