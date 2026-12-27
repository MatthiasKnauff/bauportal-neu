// KI-Schicht: eine Unterlage (PDF, Scan, Word, Text) mit einer Aufgabe lesen – für den Assistenten (Angaben zum Haus) und „Wohnflächen einlesen“ (Räume).
// An die KI geht nur der Text, in Teilen, über den einen KI-Ausgang; geprüft und bestätigt wird bei dem, der fragt.
import { inTeilen } from '../module/gebaeudewissen/unterlagen';
import { kiFragenJson } from './baukasten/ki';
import { ocrText, vorschlagAus } from './dateilesen';
import { hinweis } from './unterbau/meldungen';

/** So viel Text geht auf einmal an die KI (mit der Frage bleibt es unter der Grenze des KI-Ausgangs) – und so viele Teile höchstens. */
const TEIL = 14000, TEILE = 12;
export interface KiUnterlage<T> { text: string; antworten: T[]; /** Satz zur Güte der Texterkennung */ ocr: string; gekuerzt: boolean }
/** Die Antworten der KI je Teil – null, wenn es nicht ging (der Hinweis steht dann schon da). `stand`: was gerade geschieht. */
export async function unterlageLesen<T>(f: File, aufgabe: string, frage: (teil: string) => string, projekt: string, stand: (text: string) => void = () => {}): Promise<KiUnterlage<T> | null> {
  stand('Die Datei wird gelesen …');
  const g = await vorschlagAus(f); if (!g) return null;
  const zeilen = g.zeilen.map((z) => z.text), alle = inTeilen(zeilen, TEIL), teile = alle.slice(0, TEILE), antworten: T[] = [];
  if (!teile.length) { hinweis('In der Datei ist kein Text zu erkennen.', { art: 'fehler' }); return null; }
  for (const [i, teil] of teile.entries()) {
    stand(teile.length > 1 ? `Die KI liest Teil ${i + 1} von ${teile.length} …` : 'Die KI liest …');
    const j = await kiFragenJson<T>(aufgabe, frage(teil), { projekt }); if (!j) return null;
    antworten.push(j);
  }
  return { text: zeilen.join('\n'), antworten, ocr: ocrText(g), gekuerzt: alle.length > teile.length };
}
