// Unterbau „Vom Server“ (Entscheidung 17.12.2026): Daten vom Server für eine Ansicht – wie createResource, aber ein Fehler wird nie still
// verschluckt. Klappt das Laden nicht, kommt eine rote Meldung mit „Nochmal“, die Ansicht bleibt mit leeren Daten stehen (statt abzustürzen),
// und fehler() sagt, was schiefging (für einen Hinweis an Ort und Stelle). Vorher hatte jede Stelle ihren eigenen Rückfall – oft still
// (dann z. B. 0 Stunden im Honorar, ohne dass jemand es merkte).
import { createResource, createSignal, type Resource, type ResourceSource } from 'solid-js';
import { hinweis } from './meldungen';

export interface Geladen<T> { refetch: () => void; mutate: (w: T) => void; fehler: () => string | null }

export function vomServer<Q, T>(quelle: ResourceSource<Q>, holen: (q: Q) => Promise<T>, leer: T): [Resource<T>, Geladen<T>] {
  const [fehler, setFehler] = createSignal<string | null>(null);
  const [daten, { refetch, mutate }] = createResource(quelle, async (q: Q) => {
    try { const d = await holen(q); setFehler(null); return d; }
    catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setFehler(text);
      hinweis(`Konnte nicht geladen werden: ${text}`, { art: 'fehler', aktion: { titel: 'Nochmal', tun: () => void refetch() } });
      return leer;
    }
  });
  return [daten, { refetch: () => void refetch(), mutate: (w: T) => void mutate(() => w), fehler }];
}
