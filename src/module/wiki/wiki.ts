// Wiki: Stand eines Eintrags aus seinen Prüfungen. Eine Prüfung gilt für die Fassung (Titel und Text), die geprüft wurde – ändert sich
// eine davon, ist der Eintrag wieder zu prüfen (wie bisher), ohne dass etwas zurückgesetzt werden muss. Reine Rechnung.
import type { Werte } from '../../kern/modell';

/** Prüfsumme der Fassung: Titel und Text, Leerraum vereinheitlicht (FNV-1a, 32 Bit, hex). */
export function fassung(w: Werte): string {
  const t = `${String(w.titel ?? '').trim()}\n${String(w.text ?? '').replace(/\s+/g, ' ').trim()}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export type WikiStand = { geprueft: boolean; von?: string; am?: string; frueher?: boolean };

/** geprüft: eine Prüfung passt zur jetzigen Fassung; frueher: geprüft war eine ältere Fassung (wieder zu prüfen). */
export function wikiStand(eintrag: { id: string; werte: Werte }, pruefungen: { werte: Werte }[]): WikiStand {
  const eigene = pruefungen.filter((p) => p.werte.eintrag === eintrag.id).sort((a, b) => String(b.werte.am ?? '').localeCompare(String(a.werte.am ?? '')));
  const f = fassung(eintrag.werte), passt = eigene.find((p) => p.werte.fassung === f);
  return passt ? { geprueft: true, von: String(passt.werte.von ?? ''), am: String(passt.werte.am ?? '') } : { geprueft: false, frueher: eigene.length > 0 };
}

/** Ohne Titel: der Anfang des Textes (bis zum ersten Satzende, höchstens 80 Zeichen) – wie bisher. */
export function titelAus(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim(), m = t.match(/^(.{10,80}?[.!?])(\s|$)/);
  return (m ? m[1]! : t.length > 80 ? `${t.slice(0, 77).replace(/\s+\S*$/, '')} …` : t).trim();
}
