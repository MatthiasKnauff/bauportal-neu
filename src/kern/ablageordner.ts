// Ablageordner: wohin ein Dokument oder ein Ausdruck im Projektordner kommt. Jede Dokumentart und jeder Ausdruck nennt eine
// Rolle (z. B. „Rechnungsprüfung je Firma“); die Rolle bringt einen Vorschlag ab Werk mit (wie im Projektordner A481).
// Die Ablage ist immer nur ein Vorschlag (Entscheidung 27.11.2026): Reihenfolge fest in der Verwaltung → im Projekt gemerkte Wahl
// (je Dokumentart und je Firma/Gewerk) → Vorgabe des Büros → ab Werk. Platzhalter: {projekt} {lv} {firma} {gewerk} {datum}.

import { mitProjektnummer } from './werttext';

/** Ein Eintrag in einem Ordner der Ablage, wie der Server ihn an die Oberfläche gibt (vorher dort und hier je einmal beschrieben) */
export interface AblageEintrag { name: string; ordner: boolean; groesse: number; geaendert: string; kennung: string }

/** Eine Rolle im Projektordner – einmal beschrieben, von Dokumentarten und Ausdrucken genannt. */
export interface Ablagerolle { id: string; titel: string; ordner: string }
/** Was die Verwaltung zu einer Rolle eingestellt hat: eigener Ordner, auf Wunsch fest (dann wird nicht mehr gefragt). */
export interface Ablageregel { ordner: string; fest: boolean }
/** art: Art des Eintrags (z. B. „Mängel“ bei Fotos), nr: Nummer (z. B. des Tagesberichts) – seit 07.12.2026 */
export type Platzhalter = Partial<Record<'projekt' | 'lv' | 'firma' | 'gewerk' | 'datum' | 'art' | 'nr', string>>;
export type Ablageherkunft = 'fest' | 'projekt' | 'buero' | 'werk';

const PLATZ = /\{(projekt|lv|firma|gewerk|datum|art|nr)\}/g;

/** Was {projekt} in Ablageordnern einsetzt (Wunsch 15.12.2026): die Projektnummer – ohne sie (Schalter „Projektnummer verwenden“ aus oder
 *  keine eingetragen) das erste Wort des Projektnamens; das ist in der Regel die Nummer, nur nicht als solche eingetragen. */
export function projektKuerzel(w: { nummer?: unknown; name?: unknown } | undefined): string {
  const nr = String(w?.nummer ?? '').trim();
  return mitProjektnummer() && nr ? nr : String(w?.name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Der Ordner mit eingesetzten Platzhaltern – was fehlt, fällt samt Leerzeichen weg; Zeichen, die Windows nicht mag, werden „-“.
 *  {projekt}: das Kürzel des Projekts (projektKuerzel). */
export function ordnerEinsetzen(muster: string, p: Platzhalter): string {
  return muster.replace(PLATZ, (_, k: keyof Platzhalter) => (p[k] ?? '').replace(/[\\/:*?"<>|]+/g, '-'))
    .split('/').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).join('/');
}

/** Vergleichsschlüssel eines Ordnernamens: ohne Groß/klein, Umlaute, Projektnummer oder fremdes Kürzel vorn und Satzzeichen. */
export function ordnerSchluessel(t: string, projektnummer: string): string {
  const nr = projektnummer.trim().toLowerCase();
  let k = t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').trim();
  if (nr && k.startsWith(nr)) k = k.slice(nr.length);
  // auch ein fremdes Kürzel vorn zählt nicht (08.12.2026): Ordner aus der Projektvorlage heißen „A000 2. Ausschreibung“, solange sie niemand
  // umbenannt hat – daneben entstand sonst ein zweites „A477 2. Ausschreibung“
  k = k.replace(/^[a-z]{1,3}\d{2,5}(\.\d+)*(?=[\s._-])/, '');
  return k.replace(/[^a-z0-9]+/g, '');
}

/** Ordner daneben, die einem neuen Namen ähneln (Wunsch 15.12.2026: vor dem Anlegen prüfen) – gleich bis auf Schreibweise und Nummer vorn,
 *  einer im anderen enthalten (ab 4 Zeichen) oder höchstens zwei Buchstaben anders (ab 5 Zeichen). */
export function aehnlicheOrdner(name: string, daneben: string[], projektnummer: string): string[] {
  const ohneNummer = (k: string) => k.replace(/^\d+/, '');
  const n = ohneNummer(ordnerSchluessel(name, projektnummer));
  if (!n) return [];
  const abstand = (a: string, b: string) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { let vor = d[0]!; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]!; d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, vor + (a[i - 1] === b[j - 1] ? 0 : 1)); vor = t; } }
    return d[b.length]!; };
  return daneben.filter((x) => { const k = ohneNummer(ordnerSchluessel(x, projektnummer)); if (!k) return false;
    return k === n || (Math.min(k.length, n.length) >= 4 && (k.includes(n) || n.includes(k))) || (Math.min(k.length, n.length) >= 5 && abstand(k, n) <= 2); });
}

/** Vorhandene Ordner wiederfinden (Wunsch 07.12.2026: das Bauportal legte neben „A481 Angebote“ ein neues „Angebote“ an): Ebene für Ebene
 *  zählt ein vorhandener Ordner als derselbe, wenn er bis auf Groß-/Kleinschreibung, Umlaute, Satzzeichen und ein Projektkürzel vorn gleich
 *  heißt. Erst was es so nicht gibt, wird neu angelegt – mit dem Namen aus der Regel. vorhanden: alle Ordner relativ zum Projektordner. */
export function vorhandenenOrdnerFinden(unterordner: string, vorhanden: string[], projektnummer: string): string {
  const schluessel = (t: string) => ordnerSchluessel(t, projektnummer);
  const kinder = new Map<string, string[]>();
  for (const o of vorhanden) { const i = o.lastIndexOf('/'), oben = i < 0 ? '' : o.slice(0, i); kinder.set(oben, [...(kinder.get(oben) ?? []), o.slice(i + 1)]); }
  const aus: string[] = [];
  let gefunden = true;
  for (const teil of unterordner.split('/').filter(Boolean)) {
    const da = gefunden ? (kinder.get(aus.join('/')) ?? []) : [];
    const treffer = da.find((x) => x === teil) ?? da.find((x) => schluessel(x) === schluessel(teil));
    if (!treffer) gefunden = false;
    aus.push(treffer ?? teil);
  }
  return aus.join('/');
}

/** Woran sich das Projekt eine andere Wahl merkt: je Firma, sonst je Gewerk, wenn der Ordner danach unterscheidet. */
export function wahlBezug(muster: string, p: { firma?: string | null; gewerk?: string | null }): string {
  if (muster.includes('{firma}')) return p.firma ?? '';
  if (muster.includes('{gewerk}')) return p.gewerk ?? '';
  return '';
}

/** Der vorgeschlagene Ordner und woher er kommt. */
export function ablageordner(rolle: Ablagerolle, q: { regel?: Ablageregel; wahl?: string }, p: Platzhalter): { ordner: string; herkunft: Ablageherkunft; muster: string } {
  const regel = q.regel?.ordner.trim() ? q.regel : undefined;
  if (regel?.fest) return { ordner: ordnerEinsetzen(regel.ordner, p), herkunft: 'fest', muster: regel.ordner };
  if (q.wahl?.trim()) return { ordner: ordnerEinsetzen(q.wahl, p), herkunft: 'projekt', muster: q.wahl };
  if (regel) return { ordner: ordnerEinsetzen(regel.ordner, p), herkunft: 'buero', muster: regel.ordner };
  return { ordner: ordnerEinsetzen(rolle.ordner, p), herkunft: 'werk', muster: rolle.ordner };
}

export const HERKUNFT_TEXT: Record<Ablageherkunft, string> = {
  fest: 'fest eingestellt in der Verwaltung', projekt: 'wie zuletzt in diesem Projekt', buero: 'Vorgabe des Büros', werk: 'Vorschlag wie im Projektordner A481',
};

/** Endung eines Dateinamens, klein („Brief.DOCX“ → „docx“; ohne Punkt: leer). */
export const endungVon = (name: string): string => (name.includes('.') ? name.split('.').at(-1)!.toLowerCase() : '');
/** Name, den auch Windows als Ordner- oder Dateiname nimmt (ohne < > : " / \ | ? *, ohne Punkt oder Leerzeichen am Ende). */
export const ordnerName = (t: string): string => (t ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');

/** Ordner im Projektordner, in den Gelöschtes und ersetzte Fassungen wandern (30 Tage, wie bisher) */
export const PAPIERKORB = '_Papierkorb';
/** Ein Dokument, dessen Original im Projektordner in den Papierkorb gelegt ist (in „Pläne und Dateien“ oder an der Position gelöscht) –
 *  es hängt nirgends mehr; Wiederherstellen bzw. Rückgängig holt es zurück (der Pfad des Dokuments folgt der Datei, server/ablage.ts). */
export const imPapierkorbAbgelegt = (w: { ort?: unknown; pfad?: unknown }) => w.ort === 'ablage' && (String(w.pfad ?? '') === PAPIERKORB || String(w.pfad ?? '').startsWith(`${PAPIERKORB}/`));

/** Der feste Teil eines Ordnermusters: die Ordner vor dem ersten mit Platzhalter („07 Rechnungen/{firma}“ → „07 Rechnungen“). */
export const festerTeil = (muster: string): string => {
  const t = muster.split('/').map((x) => x.trim()).filter(Boolean), i = t.findIndex((x) => x.includes('{'));
  return (i < 0 ? t : t.slice(0, i)).join('/');
};

/** Platzhalter einsetzen, die für das ganze Projekt gelten (z. B. {projekt}) – die übrigen bleiben stehen. */
export const projektEinsetzen = (muster: string, p: Platzhalter): string =>
  muster.replace(PLATZ, (ganz, k: keyof Platzhalter) => (p[k] !== undefined ? p[k]!.replace(/[\\/:*?"<>|]+/g, '-') : ganz));

/** Heißt ein Ablageordner jetzt anders (Verwaltung), lässt sich der vorhandene Ordner in einem Projekt umbenennen – nur wenn der feste
 *  Teil (mit den Platzhaltern des Projekts) am selben Platz bleibt und nur sein letzter Ordner einen neuen Namen hat
 *  (Entscheidung 06.12.2026: jedes Mal fragen). */
export function ordnerUmbenennung(alt: string, neu: string, p: Platzhalter = {}): { von: string; name: string } | null {
  const a = festerTeil(projektEinsetzen(alt, p)).split('/').filter(Boolean), n = festerTeil(projektEinsetzen(neu, p)).split('/').filter(Boolean);
  if (!a.length || a.length !== n.length || a.join('/') === n.join('/')) return null;
  if (a.slice(0, -1).join('/') !== n.slice(0, -1).join('/')) return null;
  const name = n[n.length - 1]!;
  return /[\\:*?"<>|]/.test(name) ? null : { von: a.join('/'), name };
}
