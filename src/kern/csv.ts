// CSV, das Excel mit Umlauten und Spalten direkt öffnet: UTF-8 mit BOM, Semikolon, Zeilenende CRLF. Zahlen mit Komma, Daten als TT.MM.JJJJ.
// Ein Text, der mit = + - @ beginnt (z. B. der Betreff einer fremden Mail), bekäme in Excel als Formel ein Eigenleben – ein Hochkomma davor
// hält ihn als Text (29.12.2026).
import { kommaText } from './werttext';
import { datumText, isoVon } from './datum';

const text = (w: unknown): string => {
  if (typeof w === 'number') return kommaText(w);
  if (w instanceof Date) return datumText(isoVon(w));
  const t = String(w ?? '');
  return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
};
export function csv(zeilen: unknown[][]): string {
  const zelle = (w: unknown) => { const t = text(w); return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return '\uFEFF' + zeilen.map((r) => r.map(zelle).join(';')).join('\r\n') + '\r\n';
}
