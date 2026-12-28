// Übermessen nach VOB/C (Entscheidung von Matthias, 24.12.2026: LV-Mengen aus dem Gebäudemodell nach VOB/C, die Nettomenge bleibt im Rechenweg sichtbar).
// Abschnitt 5.3 der ATV je Gewerk: Öffnungen bis zu einer Einzelgröße werden nicht abgezogen. Die Bauteile führen ihre Fläche netto (ohne Öffnungen),
// die Wände eines Raums stehen als Umfang × Höhe da. Welche Öffnung in welcher Wand sitzt, sagt das Modell („sitzt in“, „gehört zu“ dem Raum); sind die
// Fenster eines Hauses nur als Anteil geschätzt, kennt niemand ihre Einzelgröße – dann bleibt es bei der Menge des Modells. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { RAUMBUCH, raumbuchBauteile, type RaumTeile } from '../gebaeudemodell/raumbuch';
import { rund2 } from '../../kern/werttext';

type E = { id: string; werte: Werte };
/** Bis zu welcher Einzelgröße (m²) eine Öffnung in einer Wand oder einem Dach übermessen wird – je Leistungsbereich mit der ATV, aus der es kommt. Gelesen aus
 *  Zusammenfassungen (Bauprofessor; bau-doch-selber.de je ATV; „VOB/C in Bildern“, Leseprobe zu DIN 18338), nicht aus der VOB/C selbst. Fliesen, Estrich,
 *  Parkett und Bodenbelag: 0,1 m² – hier sagen die Quellen Verschiedenes, am Original zu prüfen. Ein Leistungsbereich, der hier fehlt, wird nicht übermessen. */
const REGELN: Record<string, Uebermessen> = {
  '012': { atv: 'DIN 18330', bis: 2.5 }, '013': { atv: 'DIN 18331', bis: 2.5 }, '016': { atv: 'DIN 18334', bis: 2.5 }, '020': { atv: 'DIN 18338', bis: 2.5 }, '021': { atv: 'DIN 18338', bis: 2.5 },
  '023': { atv: 'DIN 18345/18350', bis: 2.5 }, '034': { atv: 'DIN 18363', bis: 2.5 }, '037': { atv: 'DIN 18366', bis: 2.5 }, '038': { atv: 'DIN 18351', bis: 2.5 }, '039': { atv: 'DIN 18340', bis: 2.5 }, '084': { atv: 'DIN 18459', bis: 2.5 },
  '024': { atv: 'DIN 18352', bis: 0.1 }, '025': { atv: 'DIN 18353', bis: 0.1 }, '028': { atv: 'DIN 18356', bis: 0.1 }, '036': { atv: 'DIN 18365', bis: 0.1 },
};
export interface Uebermessen { atv: string; bis: number }
/** Die Regel zu einem Leistungsbereich („023 Putz- und Stuckarbeiten, …“). */
export const regelFuer = (bereich: string): Uebermessen | undefined => REGELN[/^(\d{3}) /.exec(bereich)?.[1] ?? ''];

/** Die Öffnungen in der Fläche eines Postens, je Öffnung ihre Größe in m². `brutto`: In seiner Menge sind sie noch enthalten. */
export interface Oeffnungen { flaechen: number[]; brutto: boolean }
/** Menge nach VOB/C und woraus sie kommt. */
export interface Aufgemessen { netto: number; ueber: number; anzahl: number }
export function aufmessen(menge: number, o: Oeffnungen | undefined, regel: Uebermessen): Aufgemessen {
  const klein = (o?.flaechen ?? []).filter((f) => f <= regel.bis + 1e-9), summe = (l: number[]) => l.reduce((s, f) => s + f, 0);
  return { netto: menge - (o?.brutto ? summe(o.flaechen) : 0), ueber: summe(klein), anzahl: klein.length };
}
const z2 = (n: number) => (rund2(n)).toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
/** Der Rechenweg an der LV-Position (Baustein kern/rechenweg.ts liest ihn): netto und was übermessen ist – leer, wenn es nichts zu übermessen gab. */
export const rechenwegText = (a: Aufgemessen, r: Uebermessen): string => (a.anzahl ? `netto: ${z2(a.netto)}; übermessen (${a.anzahl} ${a.anzahl === 1 ? 'Öffnung' : 'Öffnungen'} bis ${z2(r.bis)} m², ATV ${r.atv}): ${z2(a.ueber)}` : '');

const flaeche = (b: E): number => { const f = Number(b.werte.laenge) * Number(b.werte.hoehe); return Number.isFinite(f) && f > 0 ? f : 0; };
/** Zu jedem Posten des Modells (Bauteile und Leistungen) die Öffnungen in seiner Wand. `ersetzt`: die Beziehungen „wird ersetzt durch“ – die gedämmte Wand steht
 *  neben der heutigen, die Fenster sitzen in der heutigen. Beim Rückbau zählen die Öffnungen von heute, sonst die nach der Maßnahme. */
export function oeffnungenVon(posten: E[], bauteile: E[], ersetzt: E[], raeume: { id: string; werte: Werte; teile?: RaumTeile }[]): Map<string, Oeffnungen> {
  const jeWand = new Map<string, E[]>(), jeRaum = new Map<string, E[]>(), dazu = (m: Map<string, E[]>, k: unknown, b: E) => { if (k) (m.get(String(k)) ?? m.set(String(k), []).get(String(k))!).push(b); };
  for (const b of bauteile) if ((b.werte.art === 'fenster' || b.werte.art === 'tuer') && flaeche(b)) { dazu(jeWand, b.werte.wand, b); dazu(jeRaum, b.werte.raum, b); }
  const heute = new Map(ersetzt.map((z) => [String(z.werte.nach), String(z.werte.von)])), aus = new Map<string, Oeffnungen>();
  let zeilen: Map<string, string[]> | undefined;   // Räume je Sammelzeile des Raumbuchs
  const raeumeVon = (p: E, kennung: string): string[] => { if (p.werte.raeume) return String(p.werte.raeume).split(',');
    zeilen ??= new Map(raumbuchBauteile(raeume, (id) => id).map((z) => [z.kennung, z.raeume.map((r) => r.id)])); return zeilen.get(kennung) ?? []; };
  const ganz = new Map(raeume.map((r) => [r.id, r.werte.fliesen !== '120' && r.werte.fliesen !== 'spritz']));
  for (const p of posten) {
    const kennung = String(p.werte.kennung ?? ''), gilt = (b: E) => (p.werte.zustand === 'abbruch' || p.werte.zustand === 'bestand' ? !!b.werte.zustand : b.werte.zustand !== 'abbruch');
    if (kennung.startsWith(RAUMBUCH)) {
      if (kennung.slice(RAUMBUCH.length).split(':')[0] !== 'wand') continue;
      const dort = raeumeVon(p, kennung); if (!dort.every((r) => ganz.get(r))) continue;   // nur zum Teil gefliest: welche Öffnung in den Fliesen liegt, sagt niemand
      const o = dort.flatMap((r) => jeRaum.get(r) ?? []).filter(gilt).map(flaeche); if (o.length) aus.set(p.id, { flaechen: o, brutto: true });
      continue;
    }
    const wand = String(p.werte.bauteil ?? '') || p.id, o = [...new Set([...(jeWand.get(wand) ?? []), ...(jeWand.get(heute.get(wand) ?? '') ?? [])])].filter(gilt).map(flaeche);
    if (o.length) aus.set(p.id, { flaechen: o, brutto: false });
  }
  return aus;
}
