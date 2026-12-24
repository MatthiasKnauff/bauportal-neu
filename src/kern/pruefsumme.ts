// Prüfsumme eines Textes für Kennungen: woran sich ein Inhalt wiedererkennen lässt (Belege der Bibliotheken, Aufbauten nach ihren Schichten).
/** Zweimal FNV-1a mit verschiedenem Anfang, 64 Bit als 16 Zeichen – dieselbe auf dem Gerät und am Server. */
export function pruefsumme(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) { const z = text.charCodeAt(i); a = Math.imul(a ^ z, 0x01000193); b = Math.imul(b ^ z, 0x85ebca6b); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
