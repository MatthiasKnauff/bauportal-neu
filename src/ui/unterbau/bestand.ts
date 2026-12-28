// Der Bestand im Gerät (28.12.2026): Zeilen liegen in Paketen – je Objekt bis zu 2.000 in einem Text. Einzeln gelesen, brauchte ein Büro mit 120.000
// Zeilen beim Start fünf Sekunden nur dafür. Was sich ändert, steht einzeln daneben („zeilen“) und geht vor; sind es viele, kommen sie nach dem
// Start in die Pakete. Jeder Schritt ist ein Vorgang der Ablage: Was dasteht, ist immer vollständig, auch wenn das Gerät dazwischen ausgeht.
import type { Zeile } from '../../kern/befehl';

export type Gespeichert = Zeile & { objekt: string };
const PAKET = 'paket:', JE_PAKET = 2000, EINZELNE = 2000;
/** Der Stand des Protokolls zu den Paketen. „stand“ schrieb das Bauportal vor den Paketen: Ohne Pakete stehen alle Zeilen einzeln da. Steht es neben
 *  Paketen, hat eine noch offene Seite von davor weitergeschrieben – dann wird der Bestand neu geholt. */
const STAND = 'stand_pakete', STAND_FRUEHER = 'stand';
const alle = (vorn: string) => IDBKeyRange.bound(vorn, `${vorn}\uffff`);
export const wart = <T>(r: IDBRequest<T>) => new Promise<T>((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
const schluessel = (objekt: string, nr: number) => `${PAKET}${objekt}:${String(nr).padStart(5, '0')}`;

export function standMerken(t: IDBTransaction, stand: number): void { t.objectStore('meta').put(stand, STAND); }
export function zeileMerken(t: IDBTransaction, objekt: string, z: Zeile): void { t.objectStore('zeilen').put({ objekt, ...z }); }

/** Alles, was dasteht: erst die Pakete, danach die einzelnen Zeilen – wer sie der Reihe nach übernimmt, hat den neuesten Stand. */
export async function bestandLesen(t: IDBTransaction): Promise<{ stand: number; pakete: Gespeichert[][]; einzelne: Gespeichert[] }> {
  const meta = t.objectStore('meta');
  const [frueher, stand, texte, einzelne] = await Promise.all([wart(meta.get(STAND_FRUEHER)), wart(meta.get(STAND)), wart(meta.getAll(alle(PAKET))), wart(t.objectStore('zeilen').getAll())]);
  if (frueher != null) return { stand: texte.length ? 0 : Number(frueher), pakete: [], einzelne: einzelne as Gespeichert[] };
  return { stand: Number(stand ?? 0), pakete: (texte as string[]).map((x) => JSON.parse(x) as Gespeichert[]), einzelne: einzelne as Gespeichert[] };
}

/** Der ganze Bestand neu, in Paketen – statt allem, was bisher dastand. */
export function bestandErsetzen(t: IDBTransaction, stand: number, objekte: Record<string, Zeile[]>): void {
  const meta = t.objectStore('meta');
  t.objectStore('zeilen').clear(); meta.delete(alle(PAKET)); meta.delete(STAND_FRUEHER);
  for (const [objekt, zeilen] of Object.entries(objekte)) for (let i = 0; i < zeilen.length; i += JE_PAKET)
    meta.put(JSON.stringify(zeilen.slice(i, i + JE_PAKET).map((z) => ({ objekt, ...z }))), schluessel(objekt, i / JE_PAKET));
  standMerken(t, stand);
}

/** Viele einzelne Zeilen in die Pakete nehmen – je Objekt ein Vorgang, Paket für Paket, damit die Oberfläche dazwischen antwortet. */
export async function bestandPacken(db: IDBDatabase): Promise<void> {
  const vorgang = () => db.transaction(['zeilen', 'meta'], 'readwrite');
  const erst = vorgang().objectStore('meta'), frueher = await wart(erst.get(STAND_FRUEHER)), stand = await wart(erst.get(STAND));
  if (frueher != null) {
    if (await wart(erst.count(alle(PAKET)))) return;
    erst.delete(STAND_FRUEHER); await wart(erst.put(Math.max(Number(frueher), Number(stand ?? 0)), STAND));
  }
  const je = new Map<string, number>();
  for (const [objekt] of (await wart(vorgang().objectStore('zeilen').getAllKeys())) as [string, string][]) je.set(objekt, (je.get(objekt) ?? 0) + 1);
  if ([...je.values()].reduce((s, n) => s + n, 0) < EINZELNE) return;
  for (const [objekt, n] of je) {
    if (n < EINZELNE / 20) continue;
    const t = vorgang(), meta = t.objectStore('meta'), zeilen = t.objectStore('zeilen'), bereich = IDBKeyRange.bound([objekt], [objekt, []]);
    const neu = new Map(((await wart(zeilen.getAll(bereich))) as Gespeichert[]).map((z) => [z.id, z])), da = (await wart(meta.getAllKeys(alle(`${PAKET}${objekt}:`)))) as string[];
    for (const k of da) {
      const paket = JSON.parse((await wart(meta.get(k))) as string) as Gespeichert[]; let anders = false;
      paket.forEach((z, i) => { const x = neu.get(z.id); if (x) { paket[i] = x; neu.delete(z.id); anders = true; } });
      if (anders) await wart(meta.put(JSON.stringify(paket), k));
    }
    const rest = [...neu.values()]; let nr = da.length ? Number(da.at(-1)!.slice(-5)) + 1 : 0;
    for (let i = 0; i < rest.length; i += JE_PAKET) await wart(meta.put(JSON.stringify(rest.slice(i, i + JE_PAKET)), schluessel(objekt, nr++)));
    await wart(zeilen.delete(bereich));
  }
}
