// Was alle Leser für Office-Dateien brauchen (Excel neu und alt, Word): das ZIP auspacken, eine Zelle, eine Tabelle und die Meldung zu einer
// beschädigten Datei. Ohne Zusatzbibliothek, läuft im Browser und in Node gleich.

export interface Tabelle { kopf: string[]; zeilen: string[][] }

/** Eine Zelle mit Wert und Formel (ohne „=“ davor, null ohne Formel) – Zeile und Spalte ab 1 wie in Excel. */
export interface Zelle { wert: string | number | boolean | null; formel: string | null }
export type Zellen = Map<string, Zelle>;
export const zelleBei = (z: Zellen, zeile: number, sp: number) => z.get(`${zeile},${sp}`);
/** Spalte als Buchstaben (1 → A). */
export const spaltenName = (n: number) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Eine Datei passt nicht oder ist beschädigt – die Meldung sagt, was zu tun ist. */
export class DateiFehler extends Error {}
/** Eine Office-Datei lesen: Was dabei an einer beschädigten Datei scheitert, wird zu einer Meldung, mit der man etwas anfangen kann. */
export async function officeLesen<T>(programm: 'Excel' | 'Word', lesen: () => T | Promise<T>): Promise<T> {
  try { return await lesen(); }
  catch (e) { throw e instanceof DateiFehler ? e : new DateiFehler(`Die ${programm}-Datei ist beschädigt. Öffne sie in ${programm}, speichere sie neu und versuche es noch einmal.`, { cause: e }); }
}

/** Die Einträge eines ZIP (zentrales Verzeichnis), entpackt nach Bedarf. */
export async function zipLesen(b: Uint8Array): Promise<Map<string, () => Promise<Uint8Array>>> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let ende = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { ende = i; break; }
  if (ende < 0) throw new DateiFehler('Die Datei ist kein Office-Dokument (.xlsx, .docx).');
  const anzahl = dv.getUint16(ende + 10, true);
  let p = dv.getUint32(ende + 16, true);
  const aus = new Map<string, () => Promise<Uint8Array>>();
  for (let n = 0; n < anzahl; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const art = dv.getUint16(p + 10, true), groesse = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), kl = dv.getUint16(p + 32, true), lokal = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    aus.set(name, async () => {
      const start = lokal + 30 + dv.getUint16(lokal + 26, true) + dv.getUint16(lokal + 28, true);
      const roh = b.subarray(start, start + groesse);
      if (art === 0) return roh;
      if (art !== 8) throw new Error('Unbekannte Packart in der Excel-Datei.');
      const s = new Blob([roh as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    });
    p += 46 + nl + xl + kl;
  }
  return aus;
}
