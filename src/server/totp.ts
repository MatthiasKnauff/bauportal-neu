// Zweiter Faktor (wie bisher im Bauherrenportal): Einmalcodes nach RFC 6238 (TOTP, 30 Sekunden, 6 Ziffern, SHA-1) – wie sie jede
// Authenticator-App erzeugt. Das Geheimnis liegt verschlüsselt bei den Geheimnissen des Bauportals.
import { createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const base32 = (b: Buffer): string => { let bits = '', aus = ''; for (const x of b) bits += x.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) aus += ALPHABET[parseInt(bits.slice(i, i + 5), 2)]; return aus; };
const ausBase32 = (s: string): Buffer => { let bits = ''; for (const c of s.replace(/[\s=]/g, '').toUpperCase()) { const i = ALPHABET.indexOf(c); if (i < 0) throw new Error('Ungültiges Geheimnis'); bits += i.toString(2).padStart(5, '0'); }
  const b: number[] = []; for (let i = 0; i + 8 <= bits.length; i += 8) b.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(b); };

export const neuesGeheimnis = () => base32(randomBytes(20));
export function code(geheimnis: string, zeit = Date.now(), schritt = 0): string {
  const z = Buffer.alloc(8); z.writeBigUInt64BE(BigInt(Math.floor(zeit / 30000) + schritt));
  const h = createHmac('sha1', ausBase32(geheimnis)).update(z).digest(), o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Stimmt der Code? Ein Schritt davor oder danach zählt mit (Uhren gehen nicht genau gleich). */
export const codeStimmt = (geheimnis: string, eingabe: unknown, zeit = Date.now()) => {
  const c = String(eingabe ?? '').replace(/\s/g, '');
  return /^\d{6}$/.test(c) && [-1, 0, 1].some((s) => code(geheimnis, zeit, s) === c);
};
export const otpauth = (geheimnis: string, konto: string, aussteller: string) =>
  `otpauth://totp/${encodeURIComponent(`${aussteller}:${konto}`)}?secret=${geheimnis}&issuer=${encodeURIComponent(aussteller)}&algorithm=SHA1&digits=6&period=30`;
