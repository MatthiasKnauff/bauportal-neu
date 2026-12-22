// Löschassistent (Wunsch 17.12.2026, Mock „Löschassistent“): die Kette eines Eintrags aus den Verweisen mit „eltern“ (kern/modell.ts) –
// nach oben bis zum Anfang (z. B. Rechnung → LV), nach unten alles, was daran hängt (LV → Bieter:innen → Preise …). Dazu Kinder, die sich
// nicht aus einem Verweis ergeben (Stellschraube extraKinder, z. B. Nachträge und Rechnungen gehören zum beauftragten Angebot).
// Angezeigt wird ein Baum; viele gleiche Kinder (Positionen, Preise, Zeilen) stehen als ein Knoten „40 Positionen“. Gelöscht wird immer
// mit allem, was darunter hängt – ohne Eltern kann ein Kind nicht bestehen.
import type { ObjektModell, Werte } from './modell';

export interface Eintrag { id: string; werte: Werte }
export interface Ref { objekt: string; id: string }
export interface KettenQuelle {
  modelle: ObjektModell[];
  zeilen: (objekt: string) => Eintrag[];
  /** weitere Kinder eines Eintrags (nicht aus einem Verweis) */
  extraKinder?: (objekt: string, z: Eintrag) => Ref[];
  name: (objekt: string, z: Eintrag) => string;
}
export interface Knoten { key: string; objekt: string; ids: string[]; titel: string; tiefe: number; oben: string | null }

/** ab so vielen gleichen Kindern unter einem Eintrag: ein Knoten für alle */
const GRUPPE_AB = 4;

export function ketteVon(q: KettenQuelle, start: Ref): { knoten: Knoten[]; unter: (ids: string[]) => Set<string>; objektVon: (id: string) => string; startKey: string; ordnen: (ids: Set<string>) => string[] } {
  const byId = new Map<string, { objekt: string; z: Eintrag }>();
  for (const m of q.modelle) for (const z of q.zeilen(m.name)) byId.set(z.id, { objekt: m.name, z });
  const elternFelder = (objekt: string) => q.modelle.find((m) => m.name === objekt)?.felder.filter((f) => (f.art === 'verweis' || f.art === 'baustein') && f.eltern).map((f) => f.name) ?? [];
  // Kinder je Eintrag: aus den Verweisen mit „eltern“ und der Stellschraube
  const kinder = new Map<string, Ref[]>();
  const dazu = (oben: string, r: Ref) => { const l = kinder.get(oben) ?? kinder.set(oben, []).get(oben)!; if (!l.some((x) => x.id === r.id)) l.push(r); };
  for (const [id, { objekt, z }] of byId) {
    for (const f of elternFelder(objekt)) { const o = String(z.werte[f] ?? ''); if (o && byId.has(o)) dazu(o, { objekt, id }); }
    for (const r of q.extraKinder?.(objekt, z) ?? []) if (byId.has(r.id)) dazu(id, r);
  }
  const elternVon = new Map<string, string>();
  for (const [o, l] of kinder) for (const r of l) if (!elternVon.has(r.id)) elternVon.set(r.id, o);
  // Anfang der Kette: über das erste Elternteil nach oben (die Stellschraube zählt mit – eine Rechnung steht unter dem Auftrag)
  let wurzel = start.id; const gesehen = new Set([wurzel]);
  for (let o = elternVon.get(wurzel); o && !gesehen.has(o); o = elternVon.get(wurzel)) { gesehen.add(o); wurzel = o; }
  const unter = (ids: string[]): Set<string> => {
    const s = new Set(ids), offen = [...ids];
    while (offen.length) for (const r of kinder.get(offen.pop()!) ?? []) if (!s.has(r.id)) { s.add(r.id); offen.push(r.id); }
    return s;
  };
  const modell = (o: string) => q.modelle.find((m) => m.name === o);
  const knoten: Knoten[] = [], gezeigt = new Set<string>();
  let startKey = '';
  const zeigen = (id: string, tiefe: number, oben: string | null) => {
    const e = byId.get(id)!; gezeigt.add(id);
    const key = `e:${id}`; if (id === start.id) startKey = key;
    knoten.push({ key, objekt: e.objekt, ids: [id], titel: q.name(e.objekt, e.z), tiefe, oben });
    const je = new Map<string, string[]>();
    for (const r of kinder.get(id) ?? []) if (!gezeigt.has(r.id)) (je.get(r.objekt) ?? je.set(r.objekt, []).get(r.objekt)!).push(r.id);
    for (const [o, ids] of je) {
      const m = modell(o);
      if (ids.length >= GRUPPE_AB && !ids.includes(start.id)) {
        ids.forEach((x) => gezeigt.add(x));
        knoten.push({ key: `g:${id}:${o}`, objekt: o, ids, titel: `${ids.length} ${m?.titelMehrzahl ?? o}`, tiefe: tiefe + 1, oben: key });
      } else for (const x of ids) if (!gezeigt.has(x)) zeigen(x, tiefe + 1, key);
    }
  };
  if (byId.has(wurzel)) zeigen(wurzel, 0, null);
  // Reihenfolge zum Löschen: Kinder vor ihren Eltern (der Server lehnt ein Löschen ab, solange noch etwas darauf verweist)
  const ordnen = (ids: Set<string>): string[] => {
    const l: string[] = [], fertig = new Set<string>();
    const besuch = (id: string) => { if (fertig.has(id)) return; fertig.add(id); for (const r of kinder.get(id) ?? []) besuch(r.id); if (ids.has(id)) l.push(id); };
    for (const id of ids) besuch(id);
    return l;
  };
  return { knoten, unter, objektVon: (id) => byId.get(id)?.objekt ?? '', startKey, ordnen };
}

/** Auswahl umschalten: an nimmt alles darunter mit (ein Elternteil geht nicht ohne seine Kinder); aus nimmt diesen Knoten heraus und alles
 *  darüber – was darunter hängt, bleibt gewählt. */
export function umschalten(k: { knoten: Knoten[]; unter: (ids: string[]) => Set<string> }, wahl: Set<string>, key: string): Set<string> {
  const n = k.knoten.find((x) => x.key === key); if (!n) return wahl;
  const neu = new Set(wahl), an = n.ids.every((id) => wahl.has(id));
  if (!an) { for (const id of k.unter(n.ids)) neu.add(id); return neu; }
  for (const id of n.ids) neu.delete(id);   // was darunter hängt, darf allein gehen – es bleibt gewählt
  for (let o = n.oben; o; o = k.knoten.find((x) => x.key === o)?.oben ?? null) for (const id of k.knoten.find((x) => x.key === o)?.ids ?? []) neu.delete(id);
  return neu;
}
