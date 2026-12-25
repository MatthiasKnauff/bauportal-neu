// Gebäudewissen – der Anbau an ein Haus, das steht (Prüfstein von Matthias, 24.12.2026: „Kernsanierung eines Einfamilienhauses mit Anbau“). Er ist ein
// Gebäudeteil des Hauses (Plan-Dokument, Bausteine: „Gebäudeteil – Bestand, Anbau, Aufstockung“), kein eigenes Gebäude. Gebaut wird er wie ein Neubau
// (neubau.ts): aus Räumen, Geschossen und Dach folgt sein Baukörper, die Teile haben die üblichen Wege des Baukastens, bis jemand entscheidet. Mit einer Längsseite steht er am Haus –
// dort hat er keine Außenwand, dafür eine Öffnung zum Haus. Was das Haus schon hat (Haustür, Wärmeerzeuger, Hausanschluss, Zählerschrank), bekommt er nicht noch einmal.
// Aussagen und Entscheidungen hängen am Gebäudeteil; hier werden sie Teil derselben Rechnung wie das Haus. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import type { Aussage } from './aussagen';
import { NEUBAU_VORLAGEN, programmLesen } from './neubau';
import type { Element } from './wand';

/** Ein Anbau mit den Aussagen, die an ihm hängen. */
export interface Anbau { id: string; name: string; werte: Werte; zeilen: { id: string; werte: Werte }[] }
/** Ein Gebäudeteil, den der Assistent als Anbau erzeugt: Er führt sein Raumprogramm. */
export const istAnbau = (t: Werte): boolean => t.lage === 'anbau' && programmLesen(t.programm).length > 0;
/** Der Anbau in den Worten des Neubaus. */
export const alsNeubau = (g: Werte, t: Werte): Werte => ({ nutzung: g.nutzung === 'wohnung' ? 'efh' : g.nutzung ?? null, massnahme: 'neubau', anbau: true, programm: t.programm ?? null, geschosszahl: Number(t.geschosszahl) || 1,
  dach_oben: t.dach_oben || 'nichts', dachform: t.dachform || (t.dach_oben && t.dach_oben !== 'nichts' ? 'sattel' : 'flach'), keller: 'ohne', raumhoehe: g.raumhoehe ?? null });
export const ANBAU_VORLAGEN = [...NEUBAU_VORLAGEN, '334.17', '363.20'];

/** Ein Teil des Anbaus in der Rechnung des ganzen Hauses: „aussenwand@<Kennung>“ – so bleiben zwei Anbauten und das Haus auseinander. */
export const mitAnbau = (name: string, id: string): string => `${name}@${id}`;
/** … und zurück: was gemeint ist und an welchem Gebäudeteil (null: am Gebäude selbst). */
export const anbauLesen = (name: string): { name: string; teil: string | null } => { const i = name.indexOf('@'); return i < 0 ? { name, teil: null } : { name: name.slice(0, i), teil: name.slice(i + 1) }; };
/** Zu welchem Anbau ein geführtes Bauteil gehört („gw:neu.wand.0@<Kennung>:ziel“) – null: zum Haus. */
export const anbauVon = (kennung: unknown): string | null => /^gw:neu\.[^@:]+@([^:]+)/.exec(String(kennung ?? ''))?.[1] ?? null;
/** Die Bauteile für das Massenmodell in 3D und in der IFC-Ausgabe: die des Hauses, daneben je Anbau seine mit seiner Grundfläche. */
export function koerperTeile<B extends { art: string; menge: number }>(bauteile: B[], kennung: (b: B) => unknown): { haus: B[]; anbauten: { grund: number; bauteile: B[] }[] } {
  const haus: B[] = [], je = new Map<string, B[]>();
  for (const b of bauteile) { const a = anbauVon(kennung(b)); if (a) (je.get(a) ?? je.set(a, []).get(a)!).push(b); else haus.push(b); }
  return { haus, anbauten: [...je.values()].map((l) => ({ grund: l.find((b) => b.art === 'bodenplatte')?.menge ?? 0, bauteile: l })) };
}
/** Ein Element des Anbaus. */
export const istAnbauElement = (element: string): boolean => element.startsWith('neu.') && element.includes('@');

/** Die Elemente und Aussagen eines Anbaus, umbenannt für die Rechnung des Hauses `huelle`. */
export function imHaus(huelle: string, a: Pick<Anbau, 'id' | 'name'>, haus: { elemente: Element[]; aussagen: Aussage[] }): { elemente: Element[]; aussagen: Aussage[] } {
  return {
    elemente: haus.elemente.flatMap((e): Element[] => { if (!e.neu) return []; const t = e.neu.teil;
      const teil = { ...t, teil: mitAnbau(t.teil, a.id), name: `${t.name} · ${a.name}`, wege: t.wege.map((w) => ({ ...w, teile: w.teile.map((x) => ({ ...x, m: x.m.map((m) => ({ ...m, name: `${m.name} · ${a.name}`, koerper: m.koerper && mitAnbau(m.koerper, a.id) })) })) })) };
      return [{ ...e, id: mitAnbau(e.id, a.id), teilVon: huelle, name: teil.name, neu: { ...e.neu, teil, schluessel: `${a.id} ${a.name} ${e.neu.schluessel}` } }]; }),
    aussagen: haus.aussagen.filter((x) => x.element === a.id && x.eigenschaft.startsWith('neu_')).map((x) => ({ ...x, id: mitAnbau(x.id, a.id), element: huelle, eigenschaft: mitAnbau(x.eigenschaft, a.id) })),
  };
}
