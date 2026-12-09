// Stand eines LV (Wunsch 09.12.2026: nicht mehr von Hand): er ergibt sich aus dem, was passiert ist – verschickt, Angebote da,
// beauftragt, abgerechnet. Von Hand bleibt nur „aufgehoben“ (Knopf „Nicht vergeben“) – solange nichts beauftragt ist.
export type LvStand = 'bearbeitung' | 'versendet' | 'angebote' | 'vergeben' | 'aufgehoben' | 'abgerechnet';

export interface LvStandDaten {
  aufgehoben: boolean;     // „Nicht vergeben“ ist gesetzt
  angeschrieben: number;   // Bieter:innen, die das LV bekommen haben
  eingegangen: number;     // Angebote mit Eingang oder Preisen
  vergeben: boolean;       // ein Angebot ist beauftragt
  abgerechnet: boolean;    // es gibt eine Rechnung
}

export function lvStand(d: LvStandDaten): LvStand {
  if (d.vergeben) return d.abgerechnet ? 'abgerechnet' : 'vergeben';
  if (d.aufgehoben) return 'aufgehoben';
  if (d.eingegangen > 0) return 'angebote';
  if (d.angeschrieben > 0) return 'versendet';
  return 'bearbeitung';
}
