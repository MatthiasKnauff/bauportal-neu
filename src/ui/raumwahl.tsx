// Baustein „Raumwahl“ (04.12.2026): die Räume des Gebäudemodells (gewählte, sonst gültige Version) mit Haken je Raum und „alle“ –
// für „Aus dem Raumbuch“ in der Türliste und im Aufmaß (wie bisher). Gewählt wird von außen (gewaehlt/onWahl), der Baustein zeichnet nur.
import { For, Show, type JSX } from 'solid-js';
import { modellVersion } from './lvquelle';
import { lebende, verweisname } from './unterbau/abgleich';
import { Haken } from './baukasten/haken';

export interface Raum { id: string; nr: string; name: string; geschoss: string; flaeche: number; hoehe: number }

/** Die Räume des Projekts in der Version des Gebäudemodells, nach Geschoss und Nummer. */
export function raeumeVon(projekt: string): Raum[] {
  const v = modellVersion(projekt);
  const geschoss = (id: unknown) => verweisname('geschoss', String(id ?? ''));
  return lebende('raum').filter((r) => r.werte.projekt === projekt && (!v || r.werte.version === v.id))
    .map((r) => ({ id: r.id, nr: String(r.werte.nummer ?? ''), name: String(r.werte.name ?? ''), geschoss: geschoss(r.werte.geschoss),
      flaeche: Number(r.werte.flaeche) || 0, hoehe: Number(r.werte.hoehe) || 0 }))
    .sort((a, b) => a.geschoss.localeCompare(b.geschoss, 'de', { numeric: true }) || a.nr.localeCompare(b.nr, 'de', { numeric: true }));
}

/** Liste mit Haken; zusatz: was hinter dem Raum steht (z. B. Fläche). */
export function RaumWahl(p: { raeume: Raum[]; gewaehlt: ReadonlySet<string>; onWahl: (s: Set<string>) => void; zusatz?: (r: Raum) => JSX.Element }): JSX.Element {
  const schalten = (id: string) => { const n = new Set(p.gewaehlt); if (n.has(id)) n.delete(id); else n.add(id); p.onWahl(n); };
  return (
    <Show when={p.raeume.length} fallback={<p class="still-text">Im Gebäudemodell stehen noch keine Räume (IFC einlesen oder Räume anlegen).</p>}>
      <Haken zeile titel="alle" wert={p.gewaehlt.size === p.raeume.length} onWert={(an) => p.onWahl(new Set(an ? p.raeume.map((r) => r.id) : []))} />
      <div class="tl-raeume"><For each={p.raeume}>{(r) => <Haken zeile wert={p.gewaehlt.has(r.id)} onWert={() => schalten(r.id)} titel={<>{r.nr} {r.name} <span class="still-text">{r.geschoss}</span>{p.zusatz?.(r)}</>} />}</For></div>
    </Show>
  );
}
