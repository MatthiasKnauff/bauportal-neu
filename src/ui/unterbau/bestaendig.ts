// Beständige Listen für <For> (05.12.2026): kommt eine Liste neu (z. B. Module, Rollen nach jedem Abgleich), bleiben die Einträge
// dieselben Objekte, solange ihr Schlüssel bleibt – <For> baut dann nichts neu, nichts springt. Gelesen wird über einen Stellvertreter
// immer der neueste Stand des Eintrags (frische Titel, Zahlen …).
import { createMemo, type Accessor } from 'solid-js';

export function bestaendig<T extends object>(liste: () => T[], schluessel: (t: T) => string): Accessor<T[]> {
  const neueste = new Map<string, T>(), stellvertreter = new Map<string, T>();
  return createMemo(() => {
    const l = liste();
    for (const x of l) neueste.set(schluessel(x), x);
    return l.map((x) => {
      const k = schluessel(x);
      let s = stellvertreter.get(k);
      if (!s) { s = new Proxy({} as T, { get: (_z, p) => (neueste.get(k) as Record<string | symbol, unknown>)[p], has: (_z, p) => p in (neueste.get(k) as object), ownKeys: () => Reflect.ownKeys(neueste.get(k) as object), getOwnPropertyDescriptor: (_z, p) => ({ ...Reflect.getOwnPropertyDescriptor(neueste.get(k) as object, p), configurable: true }) }); stellvertreter.set(k, s); }
      return s;
    });
  }, undefined, { equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]) });
}
