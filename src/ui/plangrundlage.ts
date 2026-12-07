// Was jede Ansicht des Bauzeitenplans von ihrer Version braucht (Balkenplan, Ablauf der Teile): die Angaben der Version, ihre lebenden
// Einträge, die Leistungen in ihrer Reihenfolge, die Verknüpfungen und das Bundesland der Baustelle (für die Feiertage) – ein Baustein
// statt derselben Zeilen in jeder Ansicht (Klar Schiff 07.12.2026).
import { createMemo, createResource, untrack } from 'solid-js';
import { unwrap } from 'solid-js/store';
import type { Wert } from '../kern/modell';
import type { Mitte } from './baukasten/anpassung';
import { geaendert, sicht } from './unterbau/abgleich';
import { ruf } from './unterbau/api';

export function planGrundlage(p: Mitte) {
  const z = () => p.fest() as Record<string, Wert> & { projekt: string; version: string };
  const lebend = (o: string) => { geaendert(o); return untrack(() => Object.values(sicht[o] ?? {}).map((x) => unwrap(x)).filter((x) => !x.geloescht && x.werte.version === z().version)); };
  // Zeilen bleiben Teil des Speichers (nicht ausgepackt): so folgt jede Zelle ihren Feldern
  const vorgaenge = createMemo(() => [...p.alle()].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0)));
  const links = createMemo(() => lebend('verknuepfung'));
  const [land] = createResource(() => z().projekt, (id) => ruf<{ land: string }>('/api/projekt/land', { projekt: id }).then((r) => r.land, () => ''));
  return { z, lebend, vorgaenge, links, land };
}
