// Telefonbuch für die Telefonanlage (18.12.2026): aus den Adressen – Kontakte mit Telefon/Mobil, weitere Nummern und
// Ansprechpartner:innen der Kontaktwege. Daraus liefert der Server zwei Dinge: den Namen zu einer anrufenden Nummer
// (FreePBX „CallerID Lookup“) und das Verzeichnis für die Yealink-Telefone (Remote-Telefonbuch). Reine Rechnung.
import { ziffern } from './aehnlich';

export interface KontaktZeile { id: string; name: string; ansprechpartner?: string | null; telefon?: string | null; mobil?: string | null }
export interface WegZeile { kontakt: string; art: string; wert?: string | null; bezeichnung?: string | null; telefon?: string | null; mobil?: string | null }
/** Eine Person oder Firma mit ihren Nummern – so steht sie im Verzeichnis des Telefons. */
export interface BuchEintrag { name: string; person: boolean; nummern: { nummer: string; art: string; ziffern: string }[] }

const t = (x: unknown) => String(x ?? '').trim();
const mitFirma = (person: string, firma: string) => (person && person !== firma ? `${person} (${firma})` : firma);

/** Alle Einträge: je Kontakt einer (Firma bzw. Privatperson), dazu je Ansprechpartner:in mit eigener Nummer einer. */
export function telefonbuch(kontakte: KontaktZeile[], wege: WegZeile[]): BuchEintrag[] {
  const W = new Map<string, WegZeile[]>();
  for (const w of wege) { const l = W.get(w.kontakt); if (l) l.push(w); else W.set(w.kontakt, [w]); }
  const buch: BuchEintrag[] = [];
  const dazu = (name: string, person: boolean, roh: [unknown, string][]) => {
    const nummern = roh.map(([n, art]) => ({ nummer: t(n), art, ziffern: ziffern(n) })).filter((n) => n.ziffern);
    if (name && nummern.length) buch.push({ name, person, nummern });
  };
  for (const k of kontakte) {
    const firma = t(k.name), ap = t(k.ansprechpartner), weg = W.get(k.id) ?? [];
    // Telefon der Karte und weitere Nummern gehören dem Kontakt; das Mobil der Karte der Ansprechperson (wie bisher auf der Karte)
    dazu(firma, false, [[k.telefon, 'Telefon'], ...weg.filter((w) => w.art === 'telefon').map((w): [unknown, string] => [w.wert, t(w.bezeichnung) || 'Telefon']), ...(ap ? [] : [[k.mobil, 'Mobil'] as [unknown, string]])]);
    if (ap) dazu(mitFirma(ap, firma), true, [[k.mobil, 'Mobil']]);
    for (const w of weg.filter((x) => x.art === 'person')) dazu(mitFirma(t(w.wert), firma), true, [[w.telefon, 'Telefon'], [w.mobil, 'Mobil']]);
  }
  return buch.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Name zur anrufenden Nummer: genau gleiche Nummer (Person vor Firma), sonst eine Durchwahl unter der Zentrale einer Firma
 *  (gespeichert „0201 12345-0“, Anruf von „0201 12345-27“). Leer, wenn nichts passt. */
export function nameZurNummer(buch: BuchEintrag[], nummer: unknown): string {
  const n = ziffern(nummer);
  if (!n) return '';
  let firma = '', zentrale = '', laenge = 0;
  for (const e of buch) for (const x of e.nummern) {
    if (x.ziffern === n) { if (e.person) return e.name; firma ||= e.name; continue; }
    const basis = x.ziffern.endsWith('0') ? x.ziffern.slice(0, -1) : '';
    if (basis.length >= 6 && n.startsWith(basis) && n.length - basis.length <= 5 && basis.length > laenge) { zentrale = e.name; laenge = basis.length; }
  }
  return firma || zentrale;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Verzeichnis im Format der Yealink-Telefone (YealinkIPPhoneDirectory); mit Suchtext nur die passenden Einträge. */
export function yealinkVerzeichnis(buch: BuchEintrag[], suche = ''): string {
  const s = suche.trim().toLowerCase(), sz = suche.replace(/\D/g, '');
  const l = buch.filter((e) => !s || e.name.toLowerCase().includes(s) || (sz.length >= 3 && e.nummern.some((x) => x.ziffern.includes(sz))));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<YealinkIPPhoneDirectory>\n${l.map((e) =>
    `<DirectoryEntry><Name>${xml(e.name)}</Name>${e.nummern.map((x) => `<Telephone label="${xml(x.art)}">${xml(x.ziffern)}</Telephone>`).join('')}</DirectoryEntry>`).join('\n')}\n</YealinkIPPhoneDirectory>\n`;
}
