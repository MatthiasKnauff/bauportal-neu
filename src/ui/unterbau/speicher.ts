// Speicher im Browser (je Gerät): kleine Einstellungen merken – ohne Speicher (gesperrt, voll) geht es auch, dann mit der Vorgabe.
export const merken = (k: string, w: unknown): void => { try { localStorage.setItem(k, JSON.stringify(w)); } catch { /* ohne Speicher geht es auch */ } };
export const holen = <T,>(k: string, d: T): T => { try { const x = localStorage.getItem(k); return x ? (JSON.parse(x) as T) : d; } catch { return d; } };
// reiner Text – ältere Merker stehen ohne Anführungszeichen im Speicher und bleiben so lesbar
export const merkenText = (k: string, w: string): void => { try { localStorage.setItem(k, w); } catch { /* ohne Speicher geht es auch */ } };
export const holenText = (k: string, d = ''): string => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const vergessen = (k: string): void => { try { localStorage.removeItem(k); } catch { /* ohne Speicher gibt es nichts zu vergessen */ } };
