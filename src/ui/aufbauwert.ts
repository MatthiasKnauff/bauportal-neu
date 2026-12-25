// Der U-Wert eines Aufbaus im Gebäudemodell – einmal für die Karte des Aufbaus und die IFC-Ausgabe: wie im Wärmeschutz (DIN EN ISO 6946, mit
// Baustoff und Gefachen), gerechnet nur, wenn jede Schicht ein λ hat. Nennt der Aufbau selbst einen (Fenster, amtlicher Pauschalwert), gilt der.
import type { Zeile } from '../kern/befehl';
import { uWert } from '../module/waermeschutz/physik';
import { fehlt, rechenmodell, typVonArt } from '../module/waermeschutz/regeln';
import { lebende, lebendeMit, sicht } from './unterbau/abgleich';

export const schichtenVon = (aufbau: string): Zeile[] => [...lebendeMit('aufbau_schicht', 'aufbau', aufbau)].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0));
export const rechenmodellVon = (aufbau: Zeile) => rechenmodell(typVonArt(aufbau.werte.art, lebende('gebaeude').find((g) => g.werte.version === aufbau.werte.version)?.werte.dachform),
  schichtenVon(aufbau.id).map((s) => s.werte), (id) => (id ? sicht.baustoff?.[String(id)]?.werte : undefined));
/** … aus den Schichten – null, wenn eine kein λ hat oder es keine gibt. */
export const uAusSchichten = (aufbau: Zeile): number | null => { const b = rechenmodellVon(aufbau); return b.schichten.length && !fehlt(b).length ? uWert(b).u : null; };
export const uWertVon = (aufbau: Zeile): number | null => (aufbau.werte.u_wert != null && aufbau.werte.u_wert !== '' ? Number(aufbau.werte.u_wert) : uAusSchichten(aufbau));
