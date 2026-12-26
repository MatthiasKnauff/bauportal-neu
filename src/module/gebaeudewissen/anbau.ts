// Gebäudewissen – der Anbau an ein Haus, das steht (Prüfstein von Matthias, 24.12.2026: „Kernsanierung eines Einfamilienhauses mit Anbau“). Er ist ein
// Gebäudeteil des Hauses (Plan-Dokument, Bausteine: „Gebäudeteil – Bestand, Anbau, Aufstockung“), kein eigenes Gebäude. Gebaut wird er wie ein Neubau
// (neubau.ts): aus Räumen, Geschossen und Dach folgt sein Baukörper, die Teile haben die üblichen Wege des Baukastens, bis jemand entscheidet. Mit einer Längsseite steht er am Haus –
// dort hat er keine Außenwand, dafür eine Öffnung zum Haus. Was das Haus schon hat (Haustür, Wärmeerzeuger, Hausanschluss, Zählerschrank), bekommt er nicht noch einmal.
// Aussagen und Entscheidungen hängen am Gebäudeteil; hier werden sie Teil derselben Rechnung wie das Haus. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import type { Aussage } from './aussagen';
import { NEUBAU_VORLAGEN, neuEigenschaft, programmLesen, type Aufsatz } from './neubau';
import { HAUSMASS } from './hausmass';
import type { Element } from './wand';

/** Ein Anbau mit den Aussagen, die an ihm hängen. */
export interface Anbau { /** der Beleg der Entscheidung, dass es ihn geben soll */ beleg?: string; id: string; name: string; werte: Werte; zeilen: { id: string; werte: Werte }[] }
/** Ein Gebäudeteil, den der Assistent als Anbau erzeugt: Er führt sein Raumprogramm. */
export const istAnbau = (t: Werte): boolean => t.lage === 'anbau' && programmLesen(t.programm).length > 0;
/** Der Anbau in den Worten des Neubaus. */
export const alsNeubau = (g: Werte, t: Werte): Werte => ({ nutzung: g.nutzung === 'wohnung' ? 'efh' : g.nutzung ?? null, massnahme: 'neubau', anbau: true, programm: t.programm ?? null, geschosszahl: Number(t.geschosszahl) || 1,
  dach_oben: t.dach_oben || 'nichts', dachform: t.dachform || (t.dach_oben && t.dach_oben !== 'nichts' ? 'sattel' : 'flach'), keller: 'ohne', raumhoehe: g.raumhoehe ?? null });
export const ANBAU_VORLAGEN = [...NEUBAU_VORLAGEN, '334.17', '363.20', '394.01', '394.04', '394.06', '394.09', '394.17', '398.02'];

// ---------- Die Aufstockung (Entscheidungen von Matthias, 26.12.2026): neue Geschosse auf dem Haus. Auch sie ist ein Gebäudeteil und wird gebaut wie ein Neubau, nur ohne
// Baugrube und Bodenplatte. Ihre Fläche ist die des Geschosses darunter, bis jemand eine andere nennt; Räume sind freiwillig. Das alte Dach wird abgebrochen,
// Treppe, Treppenöffnung und Notdach zählen von selbst mit und lassen sich abschalten, was die Statik verlangt, steht als eigener Betrag da. ----------
export const istAufstockung = (t: Werte): boolean => t.lage === 'aufstockung' && Number(t.geschosszahl) > 0 && !!t.dach_oben;
/** Der eigene Betrag für Verstärkungen am Haus – eine Aussage am Gebäudeteil, Stufe D. */
export const STATIK = 'statik_betrag';
/** … und ob er auch als Position ins LV geht – nur, wenn jemand es ausdrücklich will (Entscheidung von Matthias, 26.12.2026). */
export const STATIK_LV = 'statik_im_lv';
/** Wie der Ort heißt, an dem nichts mehr gedämmt oder getauscht wird, weil er mit dem alten Dach geht. */
export const ALTES_DACH = 'altes Dach';
/** Was an einer Aufstockung von selbst mitzählt und sich abschalten lässt. */
export const ABSCHALTBAR = ['treppe', 'durchbruch', 'notdach'] as const, ABGESCHALTET = 'ohne';
/** Was am Haus geplant war und mit dem alten Dach hinfällig ist: Dach dämmen, Dachgeschoss ausbauen, oberste Decke und Giebel dämmen. */
const HINFAELLIG = ['dach_oben', 'dach_verfahren', 'ogd_daemmung_cm', 'giebel_daemmen'];
export const ohneHinfaelliges = <Z extends { werte: Werte }>(zeilen: Z[], anbauten: Pick<Anbau, 'werte'>[] | undefined): Z[] => (anbauten?.some((a) => istAufstockung(a.werte)) ? zeilen.filter((z) => z.werte.zustand !== 'ziel' || !HINFAELLIG.includes(String(z.werte.eigenschaft))) : zeilen);
/** Das Gebäude, auf das Geschosse kommen: Sein altes Dach wird abgebrochen. Nach der Dachform fragt dann niemand mehr – ohne Angabe rechnet es als Satteldach (Stufe D). */
export const mitAufstockung = (g: Werte, anbauten: Pick<Anbau, 'werte'>[] | undefined): Werte => (anbauten?.some((a) => istAufstockung(a.werte)) ? { ...g, aufgestockt: true } : g);
/** Das geplante Haus im Ganzen, mit den Geschossen, die daraufkommen, und dem neuen Dach (Kostenrahmen, Bauantrag). `heute`: volle Geschosse des Bestands – zeigt ein Plan
 *  das geplante Haus, nennt er die neuen schon mit. */
export function mitNeuenGeschossen(g: Werte, heute: number, teile: Pick<Anbau, 'werte'>[]): Werte {
  const t = teile.find((x) => istAufstockung(x.werte))?.werte; if (!t) return g;
  return { ...g, geschosszahl: Math.max(Number(g.geschosszahl) || 0, heute + Number(t.geschosszahl)), dach_oben: t.dach_oben ?? null, dachform: t.dachform ?? null };
}
/** Das Haus unter der Aufstockung. */
export interface Unterbau { flaeche: number; frei: number; ab: number; unten: Aufsatz['unten']; alt: Aufsatz['alt'] }
const IRGENDEIN: Unterbau = { flaeche: 100, frei: 1, ab: 1, unten: { hoehe: 0, fassade: 0 }, alt: { flach: false, flaechen: [], giebel: [], dachgeschoss: 0, treppe: false, gedaemmt: false } };
/** Eine Aufstockung in den Worten des Neubaus. `eigen`: was an ihr gesagt ist. Welche Wege es gibt, hängt nicht am Haus darunter: Für die Annahmen (annahmenAus) genügt es ohne `haus`. */
export function aufstockungAlsNeubau(g: Werte, t: Werte, eigen: { werte: Werte }[], haus: Unterbau = IRGENDEIN): Werte {
  const gesagt = (eig: string) => eigen.find((z) => z.werte.eigenschaft === eig && z.werte.zustand === 'ziel')?.werte, flaeche = Number(gesagt(HAUSMASS.grund)?.zahl) || haus.flaeche, raeume = programmLesen(t.programm);
  const auf: Aufsatz = { frei: haus.frei, ab: haus.ab, unten: haus.unten, alt: haus.alt, ohne: ABSCHALTBAR.filter((x) => gesagt(neuEigenschaft(x))?.wort === ABGESCHALTET), betrag: Number(gesagt(STATIK)?.zahl) || 0, imLv: gesagt(STATIK_LV)?.wort === 'ja', raeume: raeume.length > 0 };
  return { ...alsNeubau(g, t), // ohne Räume steht hier nur, dass es ein Neubau ist – wie viel davon Wohnfläche wird, folgt aus der Grundfläche (haus.ts)
    programm: raeume.length ? t.programm! : JSON.stringify([{ was: 'Fläche', zimmer: 0, anzahl: 1, flaeche }]), grundflaeche: flaeche, auf: JSON.stringify(auf) };
}
/** Ein Gebäudeteil, den der Assistent erzeugt – angebaut oder aufgestockt. */
export const istErzeugt = (t: Werte): boolean => istAnbau(t) || istAufstockung(t);
/** … in den Worten des Neubaus. */
export const teilAlsNeubau = (g: Werte, t: Werte, eigen: { werte: Werte }[], haus?: Unterbau): Werte => (istAufstockung(t) ? aufstockungAlsNeubau(g, t, eigen, haus) : alsNeubau(g, t));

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
  // was keine Bodenplatte hat, steht nicht neben dem Haus, sondern auf ihm: Eine Aufstockung gehört zu seinem Körper
  for (const [a, l] of je) if (!l.some((b) => b.art === 'bodenplatte')) { haus.push(...l); je.delete(a); }
  return { haus, anbauten: [...je.values()].map((l) => ({ grund: l.find((b) => b.art === 'bodenplatte')?.menge ?? 0, bauteile: l })) };
}
/** Brutto-Grundfläche der Anbauten in m²: Ein Anbau hat keine eigenen Geschosse im Gebäudemodell – sie ist seine Bodenplatte mal seine Geschosse. Geschätzt, wie seine Größe überhaupt.
 *  Was ein Plan zeigt, führt der Generator nicht; dort zählen die Geschosse aus dem Plan. `bauteile`: die des Gebäudes. */
export const anbauFlaeche = (teile: { id: string; werte: Werte }[], bauteile: { werte: Werte }[]): number => teile.filter((t) => istAnbau(t.werte)).reduce((s, t) => s + Number(t.werte.geschosszahl) * bauteile.filter((b) => b.werte.art === 'bodenplatte' && anbauVon(b.werte.kennung) === t.id).reduce((x, b) => x + (Number(b.werte.menge) || 0), 0), 0);
/** Ein Geschoss, das erst mit der Aufstockung entsteht (Kennung `gw:geschoss:<Ebene>@<Gebäudeteil>`) – auf seiner Ebene kann heute noch das alte Dachgeschoss stehen. */
export const istAufgesetzt = (geschoss: Werte): boolean => aufgesetztVon(geschoss) !== null;
/** … und zu welcher Aufstockung es gehört (null: zum Haus). */
export const aufgesetztVon = (geschoss: Werte | undefined): string | null => /^gw:geschoss:-?\d+@(.+)$/.exec(String(geschoss?.kennung ?? ''))?.[1] ?? null;
/** Das Haus mit einer Aufstockung im Bild: heute mit dem alten Dach und ohne die neuen Geschosse – geplant mit ihnen und ohne das, was abgebrochen wird. Beide zugleich stünden
 *  ineinander. Ohne Aufstockung bleibt alles, wie es ist. */
export function ohneAltesDach<G extends { werte: Werte }, B extends { werte: Werte }>(geschosse: G[], bauteile: B[], heute: boolean): { geschosse: G[]; bauteile: B[] } {
  const auf = new Set(geschosse.flatMap((g) => aufgesetztVon(g.werte) ?? [])); if (!auf.size) return { geschosse, bauteile };
  const neu = (w: Werte) => auf.has(String(w.kennung ?? '').split('@')[1]?.split(':')[0] ?? '');
  return heute ? { geschosse: geschosse.filter((g) => !neu(g.werte)), bauteile: bauteile.filter((b) => !neu(b.werte)) } : { geschosse: geschosse.filter((g) => g.werte.zustand !== 'abbruch'), bauteile: bauteile.filter((b) => b.werte.zustand !== 'abbruch') };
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
