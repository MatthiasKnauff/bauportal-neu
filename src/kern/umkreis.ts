// Umkreis um die Baustelle (Wunsch 01.12.2026): Filter „Ort: im Umkreis von 30 km“. Orte werden auf PLZ und Ort genau verortet –
// hinaus zum Kartendienst geht nur „PLZ Ort“, nie ein Name oder eine Straße. Reine Rechnung, ohne Oberfläche und Server.

/** Schlüssel eines Orts: „45127 Essen“ (leer, wenn weder PLZ noch Ort da sind). */
export const ortSchluessel = (plz: unknown, ort: unknown): string => [String(plz ?? '').trim(), String(ort ?? '').trim()].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 120);

/** Entfernung zweier Punkte in km (Luftlinie, Haversine). */
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (g: number) => (g * Math.PI) / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ein Umkreis: so viele km um die Baustelle (um leer) oder um einen genannten Ort („Essen“, „44787 Bochum“). */
export interface Umkreis { km: number; um: string }
/** „30 km“, „+10km“, „im Umkreis 30“ → um die Baustelle; „Essen + 50 km“, „Bochum +30km“ → um diesen Ort; sonst null.
 *  Ohne „km“ nur nach „im Umkreis“ (eine PLZ allein ist kein Umkreis). Höchstens 1000 km. */
export function umkreisAus(text: string): Umkreis | null {
  const t = text.trim(), vorn = /^(?:im\s+)?umkreis(?:\s+von)?\s*/i.exec(t), rest = t.slice(vorn?.[0].length ?? 0);
  const m = /^(?:(.*?)\s*\+\s*|\+\s*)?(\d{1,4})\s*(km)?$/i.exec(rest);
  if (!m || (!m[3] && !vorn)) return null;
  const n = Number(m[2]), um = (m[1] ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  return Number.isFinite(n) && n > 0 && n <= 1000 ? { km: n, um } : null;
}
/** Wie der Umkreis im Filter steht. */
export const umkreisText = (u: Umkreis): string => `im Umkreis von ${u.km} km um ${u.um || 'die Baustelle'}`;
/** kurz für den Filterkasten (Wunsch 17.12.2026: lang war er abgeschnitten): „+10 km“ um die Baustelle, „Bochum +50 km“ */
export const umkreisKurz = (u: Umkreis): string => `${u.um ? `${u.um} ` : ''}+${u.km} km`;
