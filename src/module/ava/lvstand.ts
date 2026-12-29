// Stand eines LV (Wunsch 09.12.2026: nicht mehr von Hand): er ergibt sich aus dem, was passiert ist – verschickt, Angebote da,
// beauftragt, abgerechnet. Von Hand bleibt nur „aufgehoben“ (Knopf „Nicht vergeben“) – solange nichts beauftragt ist.
import type { Werte } from '../../kern/modell';
export type LvStand = 'bearbeitung' | 'versendet' | 'angebote' | 'vergeben' | 'aufgehoben' | 'abgerechnet';

export interface LvStandDaten {
  aufgehoben: boolean;     // „Nicht vergeben“ ist gesetzt
  angeschrieben: number;   // Bieter:innen, die das LV bekommen haben
  eingegangen: number;     // Angebote mit Eingang oder Preisen
  vergeben: boolean;       // ein Angebot ist beauftragt
  abgerechnet: boolean;    // es gibt eine Rechnung
}

/** Stand aus den Zeilen, die zum LV gehören – Browser, Ausdruck und Server lesen ihn gleich. hatPreise: zu diesem Angebot stehen Preise da. */
export function lvStandAus(lv: { werte: Werte } | undefined, angebote: { id: string; werte: Werte }[], hatPreise: (angebot: string) => boolean, rechnung: boolean): LvStand {
  return lvStand({ aufgehoben: lv?.werte.status === 'aufgehoben', angeschrieben: angebote.filter((a) => a.werte.angeschrieben).length,
    eingegangen: angebote.filter((a) => a.werte.eingang || hatPreise(a.id)).length, vergeben: angebote.some((a) => a.werte.beauftragt === true), abgerechnet: !lv?.werte.auftrag_ruht && rechnung });
}

export function lvStand(d: LvStandDaten): LvStand {
  if (d.vergeben) return d.abgerechnet ? 'abgerechnet' : 'vergeben';
  if (d.aufgehoben) return 'aufgehoben';
  if (d.eingegangen > 0) return 'angebote';
  if (d.angeschrieben > 0) return 'versendet';
  return 'bearbeitung';
}
