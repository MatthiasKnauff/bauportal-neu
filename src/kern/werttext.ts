// Text ↔ Feldwert für Tabellen wie in Excel: was man tippt oder aus Excel einfügt, wird zum Wert des Felds –
// Auswahl nach Titel oder Kürzel, Ja/Nein aus „x“, „ja“, „✓“, Mehrfach aus „Lichtausschnitt, OTS“, Zahlen mit Komma, Datum wie man es schreibt.
// Reine Textfunktion: im Browser und auf dem Server gleich.
import { zahlLesen, type Feld, type Wert } from './modell';
import { datumAusText } from './datum';

/** Ergänzen beim Einlesen: nur leere Felder füllen – was schon steht, bleibt. ohne: Felder, die nie überschrieben werden (der Zusammenhang). */
export function nurLeereFuellen(alt: Record<string, unknown>, neu: Record<string, Wert>, ohne: string[] = []): Record<string, Wert> {
  return Object.fromEntries(Object.entries(neu).filter(([k, v]) => !ohne.includes(k) && v !== '' && v != null && (alt[k] == null || alt[k] === '')));
}

const JA = /^(x|ja|j|1|✓|✔|true|wahr|yes)$/i;

/** Text → Wert des Felds; '' löscht. Liefert null, wenn der Text nicht passt (z. B. „abc“ in einer Zahl). */
export function wertAusText(f: Feld, text: string): Wert | undefined {
  const t = text.trim();
  if (f.art === 'ja_nein') return JA.test(t);
  if (!t) return '';
  if (f.art === 'zahl') { const n = zahlLesen(t); return n != null && Number.isFinite(n) ? n : undefined; }
  if (f.art === 'datum') { const d = datumAusText(t); return d === null ? undefined : d; }
  if (f.art === 'auswahl') {
    const o = f.optionen?.find((x) => x.titel.toLowerCase() === t.toLowerCase() || x.wert.toLowerCase() === t.toLowerCase())
      ?? (f.name === 'din' ? f.optionen?.find((x) => x.titel.toLowerCase() === `din ${t.toLowerCase()}`) : undefined);   // „L“ → „DIN L“ wie bisher
    return o ? o.wert : f.eigeneWerte ? t : undefined;
  }
  if (f.art === 'mehrfach' && f.ziel) return undefined;   // mehrere Verweise: nicht aus Text
  if (f.art === 'mehrfach') {
    const teile = t.toLowerCase().split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    return (f.optionen ?? []).filter((o) => teile.some((x) => x === o.titel.toLowerCase() || x === o.wert.toLowerCase() || o.titel.toLowerCase().startsWith(x))).map((o) => o.wert).join(',');
  }
  return t;
}

/** Reihe wie beim Ausfüllkästchen in Excel: aus den Quellwerten n weitere. Zahlen (zwei und mehr: mit ihrem Abstand) und Text mit
 *  Zahl am Ende („T 07“) zählen hoch; sonst wird wiederholt. umkehren (Strg) dreht das um: Zahlen werden kopiert, Text zählt. */
export function reiheFortsetzen(quelle: string[], n: number, umkehren = false): string[] {
  const zahl = (s: string) => /^-?\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : null;
  const zahlen = quelle.map(zahl);
  const nurZahlen = quelle.length > 0 && zahlen.every((x) => x !== null);
  const endziffer = (s: string) => /^(.*?)(\d+)(\D*)$/.exec(s);
  const zaehlen = nurZahlen ? !umkehren : quelle.length === 1 && !!endziffer(quelle[0]!) ? !umkehren : umkehren && quelle.every((s) => !!endziffer(s));
  if (!zaehlen) return Array.from({ length: n }, (_, i) => quelle[i % quelle.length] ?? '');
  if (nurZahlen) {
    const z = zahlen as number[], schritt = z.length > 1 ? z[z.length - 1]! - z[z.length - 2]! : 1;
    return Array.from({ length: n }, (_, i) => String(Math.round((z[z.length - 1]! + schritt * (i + 1)) * 1e6) / 1e6).replace('.', ','));
  }
  const m = endziffer(quelle[quelle.length - 1]!)!;
  return Array.from({ length: n }, (_, i) => m[1]! + String(Number(m[2]) + i + 1).padStart(m[2]!.length, '0') + m[3]!);
}

/** Text aus der Zwischenablage (Excel: Tabulator zwischen Zellen, Zeilenumbruch zwischen Zeilen; Zellen in Anführungszeichen dürfen Umbrüche enthalten). */
export function tabellenText(text: string): string[][] {
  const zeilen: string[][] = []; let zeile: string[] = [], zelle = '', inAnf = false;
  const t = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (inAnf) { if (c === '"' && t[i + 1] === '"') { zelle += '"'; i++; } else if (c === '"') inAnf = false; else zelle += c; continue; }
    if (c === '"' && zelle === '') inAnf = true;
    else if (c === '\t') { zeile.push(zelle); zelle = ''; }
    else if (c === '\n') { zeile.push(zelle); zeilen.push(zeile); zeile = []; zelle = ''; }
    else zelle += c;
  }
  zeile.push(zelle); zeilen.push(zeile);
  return zeilen;
}
/** Zellen → Text für die Zwischenablage (wie Excel). */
export const alsTabellenText = (zellen: string[][]): string => zellen.map((z) => z.map((x) => (/[\t\n"]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join('\t')).join('\n');

/** Kaufmännisch gerundet: die halbe Stelle weg von null („0,175“ → 0,18, „−0,125“ → −0,13). Der Rechner hält 0,35 × 0,50 für 0,17499…;
 *  der Zuschlag von 1e-14 gleicht das aus – er ist größer als jeder Fehler dieser Art und kleiner als jede Stelle, die jemand eintippt.
 *  Die eine Rundung für Beträge und Mengen (28.12.2026, vorher lag etwa jede 300. Position einen Cent neben dem richtigen Betrag). */
export const rundAuf = (x: number, stellen: number): number => { const f = 10 ** stellen; return Math.sign(x) * Math.round(Math.abs(x) * f * (1 + 1e-14)) / f + 0; };
/** auf Cent gerundet (zwei Nachkommastellen) – Rechnungen, Kosten, Honorar */
export const rund2 = (x: number): number => rundAuf(x, 2);
/** Kennungen aus einem Feld „a,b,c“ (Mehrfachauswahl, Personen, Teams) */
export const kennungen = (x: unknown): string[] => String(x ?? '').split(',').filter(Boolean);
/** ein Wert als Text ohne Rand – leer bei null/undefined */
/** Sortieren wie in allen Tabellen und Filtern: deutsch, Zahlen als Zahlen („Pos 2“ vor „Pos 10“), Groß/klein und Akzente gleich */
export const vergleich = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
/** „A528 Neubau Müller“: Nummer und Name eines Projekts, LVs, Kontakts … – was fehlt, fällt weg */
/** Reihenfolge nach der Nummer (Projekte, LVs …): „2“ vor „10“ */
export const nachNummer = (a: { werte: { nummer?: unknown } }, b: { werte: { nummer?: unknown } }): number => String(a.werte.nummer ?? '').localeCompare(String(b.werte.nummer ?? ''), 'de', { numeric: true });
export const nummerUndName = (w: { nummer?: unknown; name?: unknown } | null | undefined): string => [w?.nummer, w?.name].filter(Boolean).join(' ');
export const textVon = (w: unknown): string => (w == null ? '' : String(w)).trim();
type Anschrift = { strasse?: unknown; plz?: unknown; ort?: unknown };
/** „12345 Berlin“ – was davon da ist */
export const ortText = (w: Anschrift | null | undefined): string => [textVon(w?.plz), textVon(w?.ort)].filter(Boolean).join(' ');
/** „Musterstr. 5, 12345 Berlin“ – was davon da ist; trenner: z. B. ' · ' oder Zeilenumbruch */
export const anschriftText = (w: Anschrift | null | undefined, trenner = ', '): string => [textVon(w?.strasse), ortText(w)].filter(Boolean).join(trenner);
/** Der Tag (JJJJ-MM-TT) am Anfang eines Werts – '' wenn keiner dasteht */
export const tagAus = (w: unknown): string => (/^\d{4}-\d{2}-\d{2}/.exec(textVon(w))?.[0] ?? '');
/** Schalter des Büros „Projektnummer verwenden“ (08.12.2026, Vorgabe: aus): Ohne ihn zeigt das Bauportal Projekte überall nur mit ihrem Namen –
 *  in Listen, Kopfzeile, Ausdrucken, Mails und Ordnernamen. Gesetzt wird er einmal beim Start (Oberfläche: aus dem Büro; Server: ebenso). */
let mitNummer = false;
export const projektnummerVerwenden = (an: boolean): void => { mitNummer = an; };
export const mitProjektnummer = (): boolean => mitNummer;
/** Ein Projekt, wie es überall heißt: „A528 Neubau Müller“ – ohne den Schalter nur „Neubau Müller“ (ohne Namen bleibt die Nummer). trenner: z. B. ' · ' */
export const projektTitel = (w: { nummer?: unknown; name?: unknown } | null | undefined, trenner = ' '): string =>
  (mitNummer ? [w?.nummer, w?.name].filter(Boolean).join(trenner) : textVon(w?.name) || textVon(w?.nummer));
/** Die Projektnummer für Platzhalter (Ordner „{projekt} 2. Ausschreibung“, Vergabenummer …) – ohne den Schalter leer. */
export const projektNummer = (w: { nummer?: unknown } | null | undefined): string => (mitNummer ? textVon(w?.nummer) : '');
/** ganze Euro mit Tausenderpunkt: „12.500 €“ */
export const euro0 = (n: number | null | undefined, leer = '–'): string => (n == null || !Number.isFinite(n) ? leer : `${rundAuf(n, 0).toLocaleString('de-DE')} €`);
/** Prozent mit höchstens einer Nachkommastelle („12,5 %“) – Baukosten und Honorar */
export const prozentText = (v: number): string => `${zahlBis(v, 1)} %`;
/** „1 Position“, „3 Positionen“ */
export const anzahlText = (n: number, eins: string, viele: string): string => `${Number.isInteger(n) ? n : zahlBis(n, 2)} ${n === 1 ? eins : viele}`;
/** Zahl mit genau so vielen Nachkommastellen: zahlFest(3, 2) = „3,00“ */
export const zahlFest = (n: number, stellen = 0): string => rundAuf(n, stellen).toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
/** Zahl mit höchstens so vielen Nachkommastellen: zahlBis(3, 2) = „3“ */
export const zahlBis = (n: number, stellen: number): string => rundAuf(n, stellen).toLocaleString('de-DE', { maximumFractionDigits: stellen });
/** Entfernung aus Metern: „80 m“, „1,2 km“ (auf zehn Meter – genauer ist ein Standort nicht) */
export const entfernungText = (m: number): string => (m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${zahlFest(m / 1000, 1)} km`);
/** Betrag mit Cent: „1.234,50“ – ohne Betrag „leer“ */
/** Betrag, wie man ihn hier schreibt: 1.234,50 – immer zwei Stellen, ohne Währung. */
export const geld = (n: number | null | undefined, leer = ''): string => (n == null || !Number.isFinite(n) ? leer : zahlFest(n, 2));
/** Einheitspreis als Text: zwei Stellen wie jeder Betrag, drei, wenn der Preis welche hat („0,125“ je kg, 28.12.2026) – mit „0,13“ ging Menge × EP
 *  nicht auf, und aus dem Eingabefeld der Firma wurde der gerundete Preis wieder gespeichert. */
export const epText = (n: number | null | undefined, leer = ''): string => (n == null || !Number.isFinite(n) ? leer : zahlFest(n, rundAuf(n, 3) === rund2(n) ? 2 : 3));
/** Zahl, wie sie gespeichert ist, mit Komma und ohne Tausenderpunkt („1500,5“) – für Eingabefelder und Rechenwege; leer bleibt leer */
export const kommaText = (n: unknown): string => String(n ?? '').replace('.', ',');
/** Größe einer Datei: „512 B“, „48 KB“, „3,2 MB“ */
export const groesseText = (b: number): string => (b >= 1048576 ? `${zahlBis(b / 1048576, 1)} MB` : b >= 1024 ? `${zahlBis(b / 1024, 0)} KB` : `${b} B`);
/** Menge als Text, bis drei Nachkommastellen; leer bleibt leer */
export const mengeText = (n: unknown): string => (n == null || n === '' ? '' : zahlBis(Number(n), 3));
/** Zahl aus einem Wert – null, wenn leer oder keine Zahl */
export const zahlOderNull = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** Betrag mit Cent und €: „1.234,50 €“ – ohne Betrag „leer“ (ab Werk „–“). Einmal hier statt je Datei (Prüfung 07.12.2026). */
export const euro = (n: number | null | undefined, leer = '–'): string => (n == null || !Number.isFinite(n) ? leer : `${geld(n)} €`);

/** JSON aus einem Textfeld (Listen, Einstellungen in einem Feld): leer oder unlesbar → „sonst“. Einmal hier statt je Datei (Prüfung 07.12.2026). */
export function jsonAus<T>(roh: unknown, sonst: T): T {
  if (roh === null || roh === undefined || roh === '') return sonst;
  if (typeof roh === 'object') return roh as T;   // schon gelesen (z. B. jsonb aus der Datenbank)
  try { const x = JSON.parse(String(roh)) as T | null; return x ?? sonst; } catch { return sonst; }
}

/** Klein und ohne Umlaute (ä → ae, ß → ss) – zum Vergleichen und Suchen von Namen. */
export const ohneUmlaute = (t: unknown): string => String(t ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
/** Nur Buchstaben und Ziffern, klein und ohne Umlaute – zum Vergleichen von Namen und Überschriften („Müller-Bau GmbH“ = „muellerbaugmbh“). */
export const nurZeichen = (t: unknown): string => ohneUmlaute(t).replace(/[^a-z0-9]/g, '');
