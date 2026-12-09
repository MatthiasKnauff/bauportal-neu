// Katalogpreise auf heute und die Region (module/kataloge/umrechnung.ts) – mit dem Baupreisindex aus den Katalogen und dem
// Regionalfaktor des Büros (Verwaltung → Apps → Kataloge). Gilt überall, wo Katalogpreise gezeigt oder übernommen werden.
import type { Werte } from '../kern/modell';
import type { Indexwert } from '../module/gebaeudemodell/kosten';
import { loehneLesen, preisMitLohn, umrechnung, type Umrechnung } from '../module/kataloge/umrechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { lebende, sicht } from './unterbau/abgleich';

/** Baupreisindex aus den Katalogen (Wohngebäude, Destatis, 2021 = 100) – reaktiv. */
export const reihe = (): Indexwert[] => lebende('baupreisindex').map((x) => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) }));

/** Umrechnung für einen Preisstand („JJJJ-MM“) – reaktiv. */
export function umrechnungFuer(stand: unknown): Umrechnung {
  const b = sicht.buero?.[BUERO_ID]?.werte;
  return umrechnung(reihe(), String(stand ?? ''), Number(b?.regionalfaktor) || 1, String(b?.regionalfaktor_name ?? ''));
}
/** Verrechnungslöhne des Büros je Gewerk (Kataloge → Verrechnungslöhne …) – reaktiv. */
export const loehne = (): Record<string, number> => loehneLesen(sicht.buero?.[BUERO_ID]?.werte.verrechnungsloehne);
/** Preis einer Katalogposition heute (Feld ep_von / ep_mittel / ep_bis): mit dem Lohn des Büros, Index und Regionalfaktor. */
export const katalogPreis = (w: Werte, feld = 'ep_mittel'): number | null => preisMitLohn(w, feld, umrechnungFuer(w.preisstand), loehne());
/** Faktor einer Katalogposition: Preis heute ÷ Katalogpreis (mit eigenem Lohn je Position verschieden, sonst Index × Regionalfaktor). */
export const faktorVon = (w: Werte | undefined) => {
  const u = umrechnungFuer(w?.preisstand), m = Number(w?.ep_mittel), p = w ? preisMitLohn(w, 'ep_mittel', u, loehne()) : null;
  return p != null && m > 0 ? p / m : u.faktor;
};
