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

/** „30 km“, „30km“, „im Umkreis 30“ → 30; sonst null. Höchstens 1000 km. */
export function umkreisAus(text: string): number | null {
  const m = /^\s*(?:umkreis|im umkreis(?: von)?)?\s*(\d{1,4})\s*km\s*$/i.exec(text) ?? /^\s*im umkreis(?: von)?\s*(\d{1,4})\s*$/i.exec(text);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : null;
}
