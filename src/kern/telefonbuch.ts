// Telefonbuch für die Telefonanlage (18.12.2026): aus den Adressen – Kontakte mit Telefon/Mobil, weitere Nummern und
// Ansprechpartner:innen der Kontaktwege. Daraus liefert der Server zwei Dinge: den Namen zu einer anrufenden Nummer
// (FreePBX „CallerID Lookup“) und das Verzeichnis für die Yealink-Telefone (Remote-Telefonbuch). Reine Rechnung.
// Ähnliche Nummern (18.12.2026): Ortsnummern ohne Vorwahl bekommen die Ortsvorwahl des Büros; eine mit Bindestrich geschriebene
// Nummer („0201 12345-27“) gilt mit ihrem Stamm („0201 12345“) für jede Durchwahl der Firma. Zahlendreher zählen bewusst nicht –
// lieber kein Name als ein falscher.
import { ziffern } from './aehnlich';

export interface KontaktZeile { id: string; name: string; ansprechpartner?: string | null; telefon?: string | null; mobil?: string | null }
export interface WegZeile { kontakt: string; art: string; wert?: string | null; bezeichnung?: string | null; telefon?: string | null; mobil?: string | null }
/** Eine Person oder Firma mit ihren Nummern – so steht sie im Verzeichnis des Telefons. `stamm`: Nummer ohne Durchwahl. */
export interface BuchEintrag { name: string; firma: string; person: boolean; nummern: { nummer: string; art: string; ziffern: string; stamm: string }[] }

const t = (x: unknown) => String(x ?? '').trim();
const mitFirma = (person: string, firma: string) => (person && person !== firma ? `${person} (${firma})` : firma);

/** Ortsvorwahl aus einer Nummer wie „0201 777861“ oder „0201/777861“ (der Teil vor dem ersten Trenner); leer, wenn keiner da ist. */
export function vorwahlAus(nummer: unknown): string {
  const m = /^\s*(?:\+49\s*(?:\(0\)\s*)?|0049\s*|0)(\d{2,5})\s*[\s/-]/.exec(String(nummer ?? ''));
  return m ? `0${m[1]}` : '';
}
/** Zum Vergleichen: wie `ziffern`, dazu Ortsnummern (5–8 Ziffern ohne führende 0) mit der Ortsvorwahl. */
export function rufnummer(nummer: unknown, vorwahl = ''): string {
  const d = String(nummer ?? '').replace(/\D/g, '');
  if (vorwahl && /^[1-9]\d{4,7}$/.test(d) && !/^\s*\+/.test(String(nummer ?? ''))) return `${vorwahl}${d}`;
  return ziffern(nummer);
}
/** Stamm einer mit Bindestrich geschriebenen Nummer („0201 12345-27“ → „020112345“); sonst leer. */
const stammVon = (nummer: string, vorwahl: string) => { const i = nummer.lastIndexOf('-'); const s = i > 0 ? rufnummer(nummer.slice(0, i), vorwahl) : ''; return s.length >= 6 ? s : ''; };

/** Alle Einträge: je Kontakt einer (Firma bzw. Privatperson), dazu je Ansprechpartner:in mit eigener Nummer einer. */
export function telefonbuch(kontakte: KontaktZeile[], wege: WegZeile[], vorwahl = ''): BuchEintrag[] {
  const W = new Map<string, WegZeile[]>();
  for (const w of wege) { const l = W.get(w.kontakt); if (l) l.push(w); else W.set(w.kontakt, [w]); }
  const buch: BuchEintrag[] = [];
  const dazu = (name: string, firma: string, person: boolean, roh: [unknown, string][]) => {
    const nummern = roh.map(([n, art]) => ({ nummer: t(n), art, ziffern: rufnummer(n, vorwahl), stamm: stammVon(t(n), vorwahl) })).filter((n) => n.ziffern);
    if (name && nummern.length) buch.push({ name, firma, person, nummern });
  };
  for (const k of kontakte) {
    const firma = t(k.name), ap = t(k.ansprechpartner), weg = W.get(k.id) ?? [];
    // Telefon der Karte und weitere Nummern gehören dem Kontakt; das Mobil der Karte der Ansprechperson (wie bisher auf der Karte)
    dazu(firma, firma, false, [[k.telefon, 'Telefon'], ...weg.filter((w) => w.art === 'telefon').map((w): [unknown, string] => [w.wert, t(w.bezeichnung) || 'Telefon']), ...(ap ? [] : [[k.mobil, 'Mobil'] as [unknown, string]])]);
    if (ap) dazu(mitFirma(ap, firma), firma, true, [[k.mobil, 'Mobil']]);
    for (const w of weg.filter((x) => x.art === 'person')) dazu(mitFirma(t(w.wert), firma), firma, true, [[w.telefon, 'Telefon'], [w.mobil, 'Mobil']]);
  }
  return buch.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Name zur anrufenden Nummer: genau gleiche Nummer (Person vor Firma), sonst die Firma, unter deren Stamm die Nummer eine
 *  Durchwahl ist (der längste Stamm gewinnt). Leer, wenn nichts passt. */
export function nameZurNummer(buch: BuchEintrag[], nummer: unknown, vorwahl = ''): string {
  const n = rufnummer(nummer, vorwahl);
  if (!n) return '';
  let firma = '', stammFirma = '', laenge = 0;
  for (const e of buch) for (const x of e.nummern) {
    if (x.ziffern === n) { if (e.person) return e.name; firma ||= e.name; continue; }
    if (x.stamm && n.startsWith(x.stamm) && n.length - x.stamm.length <= 5 && x.stamm.length > laenge) { stammFirma = e.firma; laenge = x.stamm.length; }
  }
  return firma || stammFirma;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Verzeichnis im Format der Yealink-Telefone (YealinkIPPhoneDirectory); mit Suchtext nur die passenden Einträge. */
export function yealinkVerzeichnis(buch: BuchEintrag[], suche = ''): string {
  const s = suche.trim().toLowerCase(), sz = suche.replace(/\D/g, '');
  const l = buch.filter((e) => !s || e.name.toLowerCase().includes(s) || (sz.length >= 3 && e.nummern.some((x) => x.ziffern.includes(sz))));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<YealinkIPPhoneDirectory>\n${l.map((e) =>
    `<DirectoryEntry><Name>${xml(e.name)}</Name>${e.nummern.map((x) => `<Telephone label="${xml(x.art)}">${xml(x.ziffern)}</Telephone>`).join('')}</DirectoryEntry>`).join('\n')}\n</YealinkIPPhoneDirectory>\n`;
}
