// KI-Gespräch (Wunsch 29.12.2026: wie in der Fitness-App, volle Bedienung) – die reine Rechnung dahinter: die Antwort der KI lesen, kurze
// Kennungen statt der langen (e1, e2 …; die langen gehen nie hinaus und ein Modell verschreibt sich darin), Werte der KI in Werte des Modells
// übersetzen und prüfen, ein Feld für die KI beschreiben. Was ein Objekt kann, steht allein im Beipackzettel – hier gibt es keine Liste von
// Objekten: Eine neue App ist damit von selbst bedienbar.
import { gilt, pruefeFeld, type Feld, type ObjektModell, type Werte, type Wert } from './modell';
import { feldtext } from './druck';

// ---------- was die KI antwortet ----------
export type Nachsehen = { art: 'suche'; text: string } | { art: 'liste'; objekt: string; projekt?: string; wo?: Record<string, unknown>; felder?: string[]; ab?: number; papierkorb?: boolean }
  | { art: 'eintrag'; eintrag: string } | { art: 'felder'; objekt: string } | { art: 'bildschirm' } | { art: 'katalog'; text: string } | { art: 'baukasten'; text: string }
  | { art: 'termine' | 'haus'; projekt?: string } | { art: 'netz'; frage: string };
/** `eintraege`: dieselbe Änderung an vielen – „überall außer in den Bädern“ ist ein Schritt mit den Einträgen, die gemeint sind. */
export type Betrifft = { eintrag?: string; eintraege?: string[] };
export type RohSchritt = { tun: 'anlegen'; objekt: string; neu?: string; werte: Record<string, unknown> } | ({ tun: 'aendern'; werte: Record<string, unknown> } & Betrifft)
  | ({ tun: 'loeschen' | 'wiederherstellen' } & Betrifft) | { tun: 'aktion'; aktion: string; angaben: Record<string, unknown> } | { tun: 'knopf'; titel: string };
export interface Antwort { antwort: string; nachsehen: Nachsehen[]; oeffnen: { seite?: string; eintrag?: string } | null; vorschlag: { titel: string; schritte: RohSchritt[] } | null }

const objektAus = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
const text = (x: unknown): string => (typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '');
const ARTEN = new Set(['suche', 'liste', 'eintrag', 'felder', 'bildschirm', 'katalog', 'baukasten', 'termine', 'haus', 'netz']), TUN = new Set(['anlegen', 'aendern', 'loeschen', 'wiederherstellen', 'aktion', 'knopf']);
/** So viel auf einmal: Nachsehen je Runde, Schritte je Vorschlag, Einträge je Schritt. */
export const NACHSEHEN = 5, SCHRITTE = 60, EINTRAEGE = 300;
/** Kennungen, wie die KI sie nennt: eine, eine Liste oder mit Komma – jede einmal. */
export const kennungenLesen = (x: unknown): string[] => [...new Set((Array.isArray(x) ? x.map(text) : text(x).split(/\s*[,;]\s*/)).map((y) => y.toLowerCase()).filter(Boolean))];
export const betroffene = (x: Betrifft): string[] => kennungenLesen(x.eintraege ?? x.eintrag);
/** Namen zu einem Satzteil: gleiche einmal mit Anzahl, viele gekürzt mit der Zahl der übrigen. */
export function namenText(namen: string[], hoechstens = 15): string {
  const je = new Map<string, number>(); for (const n of namen) je.set(n, (je.get(n) ?? 0) + 1);
  const l = [...je], mehr = l.slice(hoechstens).reduce((s, [, n]) => s + n, 0);
  return `${l.slice(0, hoechstens).map(([n, z]) => (z > 1 ? `${n} (${z} mal)` : n)).join(', ')}${mehr ? ` und ${mehr} weitere` : ''}`;
}

/** Die Antwort der KI lesen – ist es kein JSON, wirft es; Unbekanntes fällt heraus und steht in `fremd` (die KI bekommt es gesagt). */
export function antwortLesen(roh: string): Antwort & { fremd: string[] } {
  const j = objektAus(JSON.parse(roh.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())), fremd: string[] = [];
  const liste = (x: unknown) => (Array.isArray(x) ? x : []).map(objektAus);
  const nachsehen = liste(j.nachsehen).filter((x) => ARTEN.has(text(x.art)) || (fremd.push(`nachsehen „${text(x.art)}“ gibt es nicht`), false)).slice(0, NACHSEHEN) as unknown as Nachsehen[];
  const v = objektAus(j.vorschlag), roheSchritte = liste(v.schritte);
  if (roheSchritte.length > SCHRITTE) fremd.push(`höchstens ${SCHRITTE} Schritte auf einmal`);
  const schritte = roheSchritte.filter((x) => TUN.has(text(x.tun)) || (fremd.push(`Schritt „${text(x.tun)}“ gibt es nicht`), false)) as unknown as RohSchritt[];
  const o = objektAus(j.oeffnen), oeffnen = text(o.seite) ? { seite: text(o.seite) } : text(o.eintrag) ? { eintrag: text(o.eintrag) } : null;
  return { antwort: text(j.antwort), nachsehen, oeffnen, vorschlag: schritte.length ? { titel: text(v.titel), schritte } : null, fremd };
}

// ---------- kurze Kennungen ----------
export interface Ort { objekt: string; id: string }
/** Die Kennungen eines Gesprächs: Ein Eintrag behält seine Nummer, solange das Gespräch dauert. */
export class Kennungen {
  private nr = new Map<string, string>(); private orte = new Map<string, Ort>();
  zu(objekt: string, id: string): string {
    const k = `${objekt}\u0000${id}`; let n = this.nr.get(k);
    if (!n) { n = `e${this.nr.size + 1}`; this.nr.set(k, n); this.orte.set(n, { objekt, id }); }
    return n;
  }
  ort(kennung: unknown): Ort | undefined { return this.orte.get(text(kennung).toLowerCase()); }
}

// ---------- Felder ----------
/** Kann die KI dieses Feld setzen? Wie in der Karte: nicht, was das Programm führt. */
export const setzbar = (f: Feld): boolean => !f.verborgen && !f.nurLesen && f.art !== 'baustein' && gilt({ ...f, wenn: undefined }, {});
const ARTWORT: Record<Feld['art'], string> = { text: 'Text', langtext: 'langer Text', auswahl: 'eins aus', email: 'E-Mail-Adresse', telefon: 'Telefonnummer', zahl: 'Zahl', ja_nein: 'true oder false',
  verweis: 'Kennung', baustein: 'Kennung', datum: 'Datum', zeitpunkt: 'Zeitpunkt JJJJ-MM-TTThh:mm', mehrfach: 'mehrere mit Komma aus', schlagworte: 'Stichwörter mit Komma' };
/** Ein Feld in einer Zeile: Name, Titel, Art, was erlaubt ist. */
export function feldZeile(f: Feld, zielTitel: (objekt: string) => string): string {
  const wahl = f.optionen?.length ? ` ${f.optionen.slice(0, 60).map((o) => (o.wert === o.titel ? o.wert : `${o.wert || '""'}=${o.titel}`)).join(' | ')}${f.eigeneWerte || f.optionenAus ? ' | oder eigener Text' : ''}` : '';
  const ziel = f.ziel ? ` von ${f.ziel} (${zielTitel(f.ziel)})` : '';
  return `${f.name} – ${f.titel}: ${f.art === 'mehrfach' && f.ziel ? 'Kennungen mit Komma' : ARTWORT[f.art]}${ziel}${wahl}${f.einheit ? `, Einheit im Feld ${f.einheit}` : ''}${f.pflicht ? ', Pflicht' : ''}${setzbar(f) ? '' : ', nur zu lesen'}`
    + (f.wenn ? `, nur wenn ${Object.entries(f.wenn).map(([k, w]) => `${k} = ${w.join(' oder ')}`).join(' und ')}` : '');
}
/** Ein Wert, wie die KI ihn liest: Verweise mit Kennung und Namen, sonst wie für Menschen – bei einer Auswahl auch der gespeicherte Wert. */
export function wertFuerKi(f: Feld, w: Wert | undefined, k: Kennungen, name: (objekt: string, id: string) => string): string {
  if (w === null || w === undefined || w === '') return '';
  if ((f.art === 'verweis' || (f.art === 'mehrfach' && f.ziel)) && f.ziel) return String(w).split(',').filter(Boolean).map((x) => {
    const [, vorn = '', id = ''] = /^(-?(?:t:|s:)?)(.*)$/.exec(x) ?? [], ziel = vorn.endsWith('t:') ? 'projektteam' : f.ziel!, n = name(ziel, id);
    return n ? `${vorn}${k.zu(ziel, id)} (${n})` : ''; }).filter(Boolean).join(', ');
  if (f.art === 'auswahl') { const t = feldtext(f, w, name); return t === String(w) ? t : `${t} [${String(w)}]`; }
  if (f.art === 'ja_nein') return w === true ? 'ja' : '';
  if (f.art === 'zahl') return String(w);
  if (f.art === 'datum') return String(w);
  return feldtext(f, w, name);
}

/** Was die KI als Werte nennt, in Werte des Modells: Kennungen aufgelöst, geprüft wie eine Eingabe. `neue`: Einträge aus früheren Schritten
 *  desselben Vorschlags (n1 …); `ich`: die Person selbst. Fehler sind Sätze für die KI. */
export function werteAusKi(m: ObjektModell, roh: unknown, k: Kennungen, neue: Map<string, Ort>, ich: string): { werte: Werte; fehler: string[] } {
  const werte: Werte = {}, fehler: string[] = [];
  for (const [name, w] of Object.entries(objektAus(roh))) {
    const f = m.felder.find((x) => x.name === name);
    if (!f) { fehler.push(`${m.name} hat kein Feld „${name}“`); continue; }
    if (!setzbar(f)) { fehler.push(`„${f.titel}“ (${name}) führt das Bauportal selbst`); continue; }
    try { werte[name] = pruefeFeld(f, f.ziel ? verweisAus(f, w, k, neue, ich) : f.art === 'auswahl' || (f.art === 'mehrfach' && !f.ziel) ? optionAus(f, w) : Array.isArray(w) ? w.join(', ') : w); }
    catch (e) { fehler.push(`${m.name}.${name}: ${(e as Error).message}`); }
  }
  return { werte, fehler };
}
function verweisAus(f: Feld, w: unknown, k: Kennungen, neue: Map<string, Ort>, ich: string): string | null {
  if (w === null || w === undefined || w === '') return f.art === 'mehrfach' ? '' : null;
  return (Array.isArray(w) ? w.map(text) : text(w).split(/\s*,\s*/)).filter(Boolean).map((x) => {
    const [, vorn = '', rest = ''] = /^(-?(?:t:|s:)?)(.*)$/.exec(x) ?? [], ziel = vorn.endsWith('t:') ? 'projektteam' : f.ziel!;
    if (rest.toLowerCase() === 'ich' && ziel === 'benutzer') return vorn + ich;
    const o = neue.get(rest.toLowerCase()) ?? k.ort(rest);
    if (!o) throw new Error(`die Kennung „${rest}“ gibt es nicht – bitte nachsehen`);
    if (o.objekt !== ziel) throw new Error(`„${rest}“ ist kein Eintrag von ${ziel}`);
    return vorn + o.id;
  }).join(',');
}
/** Eine Auswahl darf auch mit ihrem Titel genannt werden. */
function optionAus(f: Feld, w: unknown): string {
  const eins = (x: string) => f.optionen?.find((o) => o.wert === x)?.wert ?? f.optionen?.find((o) => o.titel.toLowerCase() === x.toLowerCase())?.wert ?? x;
  return f.art === 'mehrfach' ? (Array.isArray(w) ? w.map(text) : text(w).split(/\s*,\s*/)).filter(Boolean).map(eins).join(',') : eins(text(w));
}

// ---------- Ja und Nein im Gespräch ----------
const JA = /^(ja|jo|jawohl|genau|okay|ok|passt|einverstanden|ausführen|mach (das|es)|ja,? (bitte|gerne?|genau|passt|okay|mach (das|es|mal)|ausführen))[\s.!]*$/i;
const NEIN = /^(nein|nee|ne|nö|lieber nicht|verwerfen|abbrechen|nein,? (danke|lieber nicht|verwerfen|nicht))[\s.!]*$/i;
/** Beantwortet der Satz einen Vorschlag, der gerade dasteht? Nur ein ganzes Ja oder Nein – „Ja, aber am Freitag“ geht als neue Ansage an die KI. */
export const jaOderNein = (satz: string): 'ja' | 'nein' | null => (JA.test(satz.trim()) ? 'ja' : NEIN.test(satz.trim()) ? 'nein' : null);

/** Den Verlauf auf so viele Zeichen bringen: Die ältesten Nachschlage-Ergebnisse gehen zuerst (gesagt bleibt, was gesagt wurde), sonst die ältesten Zeilen – ausgelassen wird sichtbar. */
export function verlaufKuerzen(teile: { text: string; ergebnis?: boolean }[], grenze: number): string {
  const l = teile.map((t) => ({ ...t })), laenge = () => l.reduce((n, t) => n + t.text.length + 1, 0);
  for (const t of l) { if (laenge() <= grenze) break; if (t.ergebnis) t.text = '[Früheres Ergebnis ausgelassen – bei Bedarf noch einmal nachsehen]'; }
  let weg = 0; while (l.length > 1 && laenge() > grenze) { l.shift(); weg++; }
  return [...(weg ? ['[Der Anfang des Gesprächs ist ausgelassen]'] : []), ...l.map((t) => t.text)].join('\n');
}
