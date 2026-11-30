// Katalogpreise auf heute und die Region (module/kataloge/umrechnung.ts) – mit dem Baupreisindex aus den Baudaten und dem
// Regionalfaktor des Büros (Verwaltung → Büro → Baudaten). Gilt überall, wo Katalogpreise gezeigt oder übernommen werden.
import type { Werte } from '../kern/modell';
import type { Indexwert } from '../module/gebaeudemodell/kosten';
import { umrechnung, type Umrechnung } from '../module/kataloge/umrechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { lebende, sicht } from './unterbau/abgleich';

const reihe = (): Indexwert[] => lebende('baupreisindex').map((x) => ({ jahr: Number(x.werte.jahr), quartal: String(x.werte.quartal ?? ''), wohn: Number(x.werte.wohn), buero: Number(x.werte.buero), gewerbe: Number(x.werte.gewerbe) }));

/** Umrechnung für einen Preisstand („JJJJ-MM“) – reaktiv. */
export function umrechnungFuer(stand: unknown): Umrechnung {
  const b = sicht.buero?.[BUERO_ID]?.werte;
  return umrechnung(reihe(), String(stand ?? ''), Number(b?.regionalfaktor) || 1, String(b?.regionalfaktor_name ?? ''));
}
/** Faktor einer Katalogposition (nach ihrem Preisstand). */
export const faktorVon = (w: Werte | undefined) => umrechnungFuer(w?.preisstand).faktor;
