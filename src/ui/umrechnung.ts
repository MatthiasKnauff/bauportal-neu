// Katalogpreise auf heute und die Region (module/kataloge/umrechnung.ts) – mit dem Baupreisindex aus den Katalogen und dem
// Regionalfaktor des Büros (Verwaltung → Apps → Kataloge). Gilt überall, wo Katalogpreise gezeigt oder übernommen werden.
import type { Werte } from '../kern/modell';
import type { Indexwert } from '../module/gebaeudemodell/kosten';
import { indexwertAus, loehneLesen, preisMitLohn, umrechnungFuerProjekt, type Umrechnung } from '../module/kataloge/umrechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { lebende, sicht } from './unterbau/abgleich';

/** Baupreisindex aus den Katalogen (Wohngebäude, Destatis, 2021 = 100) – reaktiv. */
export const reihe = (): Indexwert[] => lebende('baupreisindex').map((x) => indexwertAus(x.werte));

/** Umrechnung für einen Preisstand („JJJJ-MM“) – reaktiv. Mit Projekt: dessen Regionalfaktor, wenn eingetragen, sonst der des Büros (20.12.2026). */
export const umrechnungFuer = (stand: unknown, projekt?: string): Umrechnung => umrechnungFuerProjekt(reihe(), stand, sicht.buero?.[BUERO_ID]?.werte, projekt ? sicht.projekt?.[projekt]?.werte : undefined);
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
