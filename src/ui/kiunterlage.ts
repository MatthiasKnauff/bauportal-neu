// KI-Schicht: eine Unterlage (PDF, Scan, Word, Text, Mail) mit einer Aufgabe lesen – für den Assistenten (Angaben zum Haus) und „Wohnflächen einlesen“ (Räume).
// An die KI geht nur der Text, in Teilen, über den einen KI-Ausgang; geprüft und bestätigt wird bei dem, der fragt.
import { inTeilen } from '../module/gebaeudewissen/unterlagen';
import { kiFragenJson } from './baukasten/ki';
import { ocrText, vorschlagAus } from './dateilesen';
import { hinweis } from './unterbau/meldungen';

/** So viel Text geht auf einmal an die KI (mit der Frage bleibt es unter der Grenze des KI-Ausgangs) – und so viele Teile höchstens. */
const TEIL = 14000, TEILE = 12;
export interface KiUnterlage<T> { text: string; antworten: T[]; /** Satz zur Güte der Texterkennung */ ocr: string; gekuerzt: boolean }
interface Frage { aufgabe: string; frage: (teil: string) => string; projekt: string; /** was gerade geschieht */ stand?: (text: string) => void }
/** Die Antworten der KI je Teil – null, wenn es nicht ging (der Hinweis steht dann schon da). `ocr`: Satz zur Güte der Texterkennung. */
export async function textLesen<T>(zeilen: string[], ocr: string, o: Frage): Promise<KiUnterlage<T> | null> {
  const alle = inTeilen(zeilen, TEIL), teile = alle.slice(0, TEILE), antworten: T[] = [];
  if (!teile.length) { hinweis('Darin ist kein Text zu erkennen.', { art: 'fehler' }); return null; }
  for (const [i, teil] of teile.entries()) {
    o.stand?.(teile.length > 1 ? `Die KI liest Teil ${i + 1} von ${teile.length} …` : 'Die KI liest …');
    const j = await kiFragenJson<T>(o.aufgabe, o.frage(teil), { projekt: o.projekt }); if (!j) return null;
    antworten.push(j);
  }
  return { text: zeilen.join('\n'), antworten, ocr, gekuerzt: alle.length > teile.length };
}
export async function unterlageLesen<T>(f: File, aufgabe: string, frage: (teil: string) => string, projekt: string, stand: (text: string) => void = () => {}): Promise<KiUnterlage<T> | null> {
  stand('Die Datei wird gelesen …');
  const g = await vorschlagAus(f); if (!g) return null;
  return textLesen<T>(g.zeilen.map((z) => z.text), ocrText(g), { aufgabe, frage, projekt, stand });
}
