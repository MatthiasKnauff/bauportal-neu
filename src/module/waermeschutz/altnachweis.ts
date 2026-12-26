// Bauteile eines früheren Nachweises (aus dem alten Bauportal oder von Hand angelegt) ins Gebäudemodell übernehmen (Entscheidung von Matthias, 26.12.2026: je Projekt
// fragen – Zustand und woher man es weiß): Welche Zeilen im Modell noch kein Bauteil haben und was für ein Bauteil aus ihnen wird. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { zahlOderNull } from '../../kern/werttext';
import { HUELLE } from './huelle';
import { AUFBAU_ART, ohneSchichten } from './regeln';

type E = { id: string; werte: Werte };
/** Woran ein Bauteil dieser Art im Nachweis grenzt – die Umkehrung von `artVon`. */
const AN: Record<string, string> = { ogd: 'dachraum', kellerdecke: 'keller', bodenplatte: 'erdreich', erdwand: 'erdreich', innenwand: 'unbeheizt' };
/** Bauteilart, Lage und „grenzt an“ zu einer Art des Nachweises. */
export const bauteilZu = (typ: string): { art: string; lage: string; grenzt_an: string } =>
  ({ art: ohneSchichten(typ) ? typ : AUFBAU_ART[typ] ?? 'aussenwand', lage: typ === 'innenwand' ? 'innen' : 'aussen', grenzt_an: AN[typ] ?? 'aussenluft' });

/** Die Zeilen eines Nachweises, die nicht der Hülle folgen und zu denen im Gebäudemodell noch kein Bauteil steht. Ein eingereichter Nachweis steht fest: Seine Fenster und
 *  Türen (sie bekämen erst einen Aufbau) bleiben, wie sie sind. `aufbau`: der Aufbau; `benutzt`: Hat ihn schon ein Bauteil? */
export function altZeilen<Z extends E>(zeilen: Z[], e: { aufbau: (id: string) => E | undefined; benutzt: (id: string) => boolean; eingereicht: boolean }): Z[] {
  return zeilen.filter(({ werte: w }) => {
    if (String(w.kennung ?? '').startsWith(HUELLE)) return false;
    const a = w.aufbau ? e.aufbau(String(w.aufbau)) : undefined;
    if (a) return !a.werte.ursprung && !e.benutzt(a.id);
    return !e.eingereicht && ohneSchichten(String(w.typ ?? '')) && zahlOderNull(w.uw) != null;
  });
}
/** Steht so ein Bauteil vielleicht schon im Modell (aus einem Plan, vom Assistenten)? Ein Bauteil gibt es nur einmal – dann ist es nicht vorgewählt. */
export const schonDa = (typ: string, bauteile: { werte: Werte }[]): number => { const b = bauteilZu(typ);
  return bauteile.filter(({ werte: x }) => x.art === b.art && (!x.grenzt_an || x.grenzt_an === b.grenzt_an) && (x.lage !== 'innen' || b.lage === 'innen')).length; };
