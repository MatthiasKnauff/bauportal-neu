// Anonymisierung vor einer KI außerhalb des Büros: Namen (Kontakte, Projekte, Benutzer, Büro), Anschriften,
// E-Mail-Adressen, Telefonnummern und Kontonummern werden durch zufällige zwölfstellige Nummern ersetzt.
// Die Zuordnung bleibt im Bauportal; in der Antwort der KI werden die Nummern wieder zu Klartext.
// Reine Textfunktion – gleich für jeden, der nach außen gibt (KI-Text, später Mails und Diktat).

export interface Ersetzt { text: string; karte: Map<string, string> }   // karte: Nummer -> Klartext

const MUSTER = [
  /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,                               // E-Mail
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?\b/g,   // IBAN
  /(?<![\w/])(?:\+\d{2}|0)[\d ()/–-]{6,}\d/g,                     // Telefon
];
const maske = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Derselbe Name in anderer Schreibweise: Müller/Mueller, Weiß/Weiss, Wieprechtstraße/Wieprechtstr.
const LAUTE: [RegExp, string][] = [[/ä|ae/gi, '(?:ä|ae)'], [/ö|oe/gi, '(?:ö|oe)'], [/ü|ue/gi, '(?:ü|ue)'], [/ß|ss/gi, '(?:ß|ss)'], [/\s+/g, '\\s+']];
const STRASSE = /(stra(?:ß|ss)e|str\.)/i;
const spielarten = (name: string) => name.split(STRASSE).map((t, i) => (i % 2 ? '(?:stra(?:ß|ss)e|str\\.?)' : LAUTE.reduce((x, [wie, neu]) => x.replace(wie, neu), maske(t)))).join('');
const wortform = (w: string) => w.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/str(asse)?$/, 'str');
const WORT = /[\p{L}\p{N}]+/gu;

function nummer(vergeben: Set<string>): string {
  for (;;) {
    const z = crypto.getRandomValues(new Uint32Array(2));
    const n = String((BigInt(z[0]!) << 32n | BigInt(z[1]!)) % 900000000000n + 100000000000n);
    if (!vergeben.has(n)) { vergeben.add(n); return n; }
  }
}

/** namen: alles, was als Name oder Anschrift bekannt ist. Kürzer als drei Zeichen wird nicht ersetzt (zu viele Zufallstreffer).
 *  festeNummer: Wer über mehrere Antworten hinweg dieselbe Nummer für denselben Namen braucht (der MCP-Zugang, server/mcp.ts), rechnet sie
 *  selbst aus dem Klartext (klein geschrieben) – sonst sind die Nummern zufällig und gelten nur für diesen einen Text. */
export function anonymisieren(text: string, namen: Iterable<string>, festeNummer?: (klar: string) => string): Ersetzt {
  const karte = new Map<string, string>();
  const rueck = new Map<string, string>();   // Klartext (klein) -> Nummer: derselbe Name bekommt überall dieselbe Nummer
  const vergeben = new Set<string>();
  const marke = (klar: string) => {
    const k = klar.toLowerCase();
    let n = rueck.get(k);
    if (!n) { n = festeNummer ? festeNummer(k) : nummer(vergeben); rueck.set(k, n); karte.set(n, klar); }
    return `[[${n}]]`;
  };
  let aus = text.normalize('NFC');   // aus PDFs kommen Umlaute oft zerlegt (u und Punkte einzeln)
  for (const m of MUSTER) aus = aus.replace(m, (treffer) => marke(treffer));
  // die längsten zuerst: „Müller Bau GmbH“ vor „Müller“
  const liste = [...new Set([...namen].map((n) => n.trim().normalize('NFC')).filter((n) => n.length >= 3))].sort((a, b) => b.length - a.length);
  // gesucht wird nur, was vorkommen kann: Das erste Wort des Namens steht im Text (bei tausenden Kontakten sonst Sekunden)
  const worte = new Set((aus.match(WORT) ?? []).map(wortform).flatMap((w) => (w.endsWith('s') ? [w, wortform(w.slice(0, -1))] : [w])));
  for (const n of liste) {
    if (!worte.has(wortform(n.match(WORT)?.[0] ?? ''))) continue;
    // auch im Genitiv („Müllers Haus“) – das s bleibt stehen
    aus = aus.replace(new RegExp(`(?<![\\p{L}\\p{N}\\[])${spielarten(n)}(?=['’]?s?(?![\\p{L}\\p{N}]))`, 'giu'), (treffer) => marke(treffer));
  }
  return { text: aus, karte };
}

/** Setzt in der Antwort die Nummern wieder zu Klartext – auch wenn die KI die Klammern weggelassen hat. */
export function klartext(text: string, karte: Map<string, string>, json = false): string {
  // in JSON steht der Klartext in einer Zeichenkette – ein Name mit Anführungszeichen („Müller "Bau" GmbH“) machte die Antwort sonst unlesbar
  const klar = (t: string) => (json ? JSON.stringify(t).slice(1, -1) : t);
  return text.replace(/\[{0,2}(\d{12})\]{0,2}/g, (ganz, n: string) => { const t = karte.get(n); return t === undefined ? ganz : klar(t); });
}

/** Hinweis an die KI, damit sie die Nummern stehen lässt. */
export const PLATZHALTER_HINWEIS = 'Zwölfstellige Nummern in doppelten eckigen Klammern, z. B. [[123456789012]], stehen für Namen und Anschriften. Übernimm sie unverändert und erfinde keine neuen.';
