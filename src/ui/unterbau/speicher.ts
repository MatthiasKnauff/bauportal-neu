// Speicher im Browser (je Gerät): kleine Einstellungen merken – ohne Speicher (gesperrt, voll) geht es auch, dann mit der Vorgabe.
export const merken = (k: string, w: unknown): void => { try { localStorage.setItem(k, JSON.stringify(w)); } catch { /* ohne Speicher geht es auch */ } };
export const holen = <T,>(k: string, d: T): T => { try { const x = localStorage.getItem(k); return x ? (JSON.parse(x) as T) : d; } catch { return d; } };
// reiner Text – ältere Merker stehen ohne Anführungszeichen im Speicher und bleiben so lesbar
export const merkenText = (k: string, w: string): void => { try { localStorage.setItem(k, w); } catch { /* ohne Speicher geht es auch */ } };
export const holenText = (k: string, d = ''): string => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const vergessen = (k: string): void => { try { localStorage.removeItem(k); } catch { /* ohne Speicher gibt es nichts zu vergessen */ } };

/** Größeres im Gerät, das ein Neuladen überdauert (IndexedDB, eigene Datenbank „bauportal-ablage“) – z. B. eingelesene ORCA-Dateien als
 *  Katalog, bis man sie entfernt. Ohne IndexedDB (privates Fenster) bleibt es beim Arbeitsspeicher. Beim Abmelden geleert (geraetLeeren). */
export const ABLAGE_DB = 'bauportal-ablage';
const ablageOeffnen = (): Promise<IDBDatabase | null> => new Promise((ok) => {
  try { const r = indexedDB.open(ABLAGE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('werte'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); }
});
export async function ablageHolen<T>(k: string, d: T): Promise<T> {
  const db = await ablageOeffnen(); if (!db) return d;
  return new Promise((ok) => { const r = db.transaction('werte').objectStore('werte').get(k); r.onsuccess = () => { db.close(); ok((r.result as T | undefined) ?? d); }; r.onerror = () => { db.close(); ok(d); }; });
}
export async function ablageMerken(k: string, w: unknown): Promise<void> {
  const db = await ablageOeffnen(); if (!db) return;
  await new Promise<void>((ok) => { const t = db.transaction('werte', 'readwrite'); t.objectStore('werte').put(w, k); t.oncomplete = t.onerror = t.onabort = () => { db.close(); ok(); }; });
}
