// Katalogpreise auf heute und die Region (module/kataloge/umrechnung.ts) – mit dem Baupreisindex aus den Katalogen und dem
// Regionalfaktor des Büros (Verwaltung → Apps → Kataloge). Gilt überall, wo Katalogpreise gezeigt oder übernommen werden.
import type { Werte } from '../kern/modell';
import type { Indexwert } from '../module/gebaeudemodell/kosten';
import { loehneLesen, preisMitLohn, umrechnung, type Umrechnung } from '../module/kataloge/umrechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { lebende, sicht } from './unterbau/abgleich';

/** Baupreisindex aus den Katalogen (Wohngebäude, Destatis, 2021 = 100) – reaktiv. */
export const reihe = (): Indexwert[] => lebende('baupreisindex').map((x) => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) }));

/** Umrechnung für einen Preisstand („JJJJ-MM“) – reaktiv. Mit Projekt: dessen Regionalfaktor, wenn eingetragen, sonst der des Büros (20.12.2026). */
export function umrechnungFuer(stand: unknown, projekt?: string): Umrechnung {
  const b = sicht.buero?.[BUERO_ID]?.werte, pr = projekt ? sicht.projekt?.[projekt]?.werte : undefined;
  const eigen = Number(pr?.regionalfaktor) > 0 ? Number(pr!.regionalfaktor) : 0;
  return umrechnung(reihe(), String(stand ?? ''), eigen || Number(b?.regionalfaktor) || 1, eigen ? 'des Projekts' : String(b?.regionalfaktor_name ?? ''));
}
/** Regionalfaktor, der für ein Projekt gilt (Projekt vor Büro) – für Stellen, die Katalogpreise ohne Preisstand umrechnen. */
export const regionalfaktorFuer = (projekt?: string): number => { const pr = projekt ? sicht.projekt?.[projekt]?.werte : undefined; return Number(pr?.regionalfaktor) > 0 ? Number(pr!.regionalfaktor) : Number(sicht.buero?.[BUERO_ID]?.werte.regionalfaktor) || 1; };
/** Verrechnungslöhne des Büros je Gewerk (Kataloge → Verrechnungslöhne …) – reaktiv. */
export const loehne = (): Record<string, number> => loehneLesen(sicht.buero?.[BUERO_ID]?.werte.verrechnungsloehne);
/** Preis einer Katalogposition heute (Feld ep_von / ep_mittel / ep_bis): mit dem Lohn des Büros, Index und Regionalfaktor (des Projekts, sonst des Büros). */
export const katalogPreis = (w: Werte, feld = 'ep_mittel', projekt?: string): number | null => preisMitLohn(w, feld, umrechnungFuer(w.preisstand, projekt), loehne());
/** Faktor einer Katalogposition: Preis heute ÷ Katalogpreis (mit eigenem Lohn je Position verschieden, sonst Index × Regionalfaktor). */
export const faktorVon = (w: Werte | undefined, projekt?: string) => {
  const u = umrechnungFuer(w?.preisstand, projekt), m = Number(w?.ep_mittel), p = w ? preisMitLohn(w, 'ep_mittel', u, loehne()) : null;
  return p != null && m > 0 ? p / m : u.faktor;
};
