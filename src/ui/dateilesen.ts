// Eine Datei (PDF, Scan, Foto, Word) vom Server lesen lassen: Seitenbilder, Zeilen mit Stelle und der Vorschlag für Titel und
// Positionen (module/ava/lvlesen). Eigenes Modul, damit „LV aus einer Datei“ und das Angebot auf Papier es teilen, ohne einander einzubinden.
import type { Vorschlag } from '../module/ava/lvlesen';
import { base64 } from './baukasten/dateiwahl';
import { kiFragenJson } from './baukasten/ki';
import { kiAn } from './baukasten/kistand';
import { heuteIso } from '../kern/datum';
import { neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, kiFehlerMelden } from './unterbau/meldungen';

/** Was „LV aus einer Datei“ annimmt (GAEB und Excel haben ihr eigenes Einlesen). */
export const DOKUMENTE = '.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,.docx,.txt';
export interface DateiZeile { seite: number; x0: number; y0: number; x1: number; y1: number; text: string }
export interface Gelesen { seiten: { bild: string | null }[]; ocr: boolean; ocrGuete?: number; zeilen: DateiZeile[]; vorschlag: Vorschlag[] }
/** Ab hier lohnt sich das Weiterrechnen mit den Zahlen der Texterkennung nicht mehr (Wunsch 20.12.2026). */
export const OCR_ZU_UNSICHER = 60;
/** Satz zur Güte der Texterkennung – leer ohne Texterkennung. */
export function ocrText(g: { ocr: boolean; ocrGuete?: number }): string {
  if (!g.ocr) return '';
  if (g.ocrGuete == null) return 'Texterkennung';
  return g.ocrGuete < OCR_ZU_UNSICHER ? `Texterkennung ${g.ocrGuete} % – zu unsicher: Zahlen bitte von Hand prüfen, nicht damit weiterrechnen` : `Texterkennung ${g.ocrGuete} %`;
}
export const ocrZuUnsicher = (g: { ocr: boolean; ocrGuete?: number } | null | undefined) => !!g?.ocr && g.ocrGuete != null && g.ocrGuete < OCR_ZU_UNSICHER;

/** Datei lesen lassen (Seitenbilder, Zeilen, Vorschlag) – null, wenn es nicht ging (der Hinweis steht dann schon da). */
export async function vorschlagAus(f: File): Promise<Gelesen | null> {
  try { return await ruf<Gelesen>('/api/datei/lv', { name: f.name, inhalt: await base64(f) }); }
  catch (e) { fehlerMelden(e); return null; }
}
/** Findet die Erkennung zu wenig: der Text der Datei geht über den KI-Ausgang (anonymisiert, protokolliert), zurück kommen Titel und Positionen
 *  als Vorschlag – leer: nichts gefunden; null: ohne KI oder es ging nicht (der Hinweis steht dann schon da). */
export async function positionenMitKi(g: Gelesen, projekt?: string): Promise<Vorschlag[] | null> {
  if (!kiAn(projekt)) return null;
  try {
    const j = await kiFragenJson<{ items?: { typ?: string; oz?: string; kurz?: string; lang?: string; menge?: number | null; einheit?: string; ep?: number | null }[] }>('lv_lesen', g.zeilen.map((z) => z.text).join('\n'), { projekt });
    return j && (j.items ?? []).filter((x) => String(x.kurz ?? '').trim()).map((x) => ({ art: x.typ === 'titel' ? 'titel' : 'normal', oz: String(x.oz ?? '').replace(/\.$/, ''), kurztext: String(x.kurz).trim().slice(0, 250),
      langtext: String(x.lang ?? ''), menge: typeof x.menge === 'number' ? x.menge : null, einheit: String(x.einheit ?? ''), ep: typeof x.ep === 'number' ? x.ep : null, gp: null, zeilen: [] }));
  } catch (e) { kiFehlerMelden(e); return null; }
}
/** Eine Datei ohne Fenster im Projekt ablegen: PDF und Bilder mit Vorschaubild, Word, Excel und Text ohne. Der Ordner folgt wie beim Ablegen der erkannten
 *  Art, sonst „Eingang“ (Entscheidung 07.12.2026) – das rechnet der Server aus dem Text. `bezug`: der Eintrag, zu dem sie gehört. */
export async function dateiAblegen(d: File, projekt: string, art: string, bezug?: { objekt: string; id: string }): Promise<{ id: string; name: string }> {
  const inhalt = await base64(d), g = /\.(pdf|jpe?g|png|webp|tiff?)$/i.test(d.name) ? await ruf<{ vorschau: string; seiten: string[] }>('/api/dokument/lesen', { name: d.name, inhalt }) : { vorschau: '', seiten: [] };
  return ruf<{ id: string; name: string }>('/api/dokument/ablegen', { id: neueKennung(), projekt, art, name: d.name, ordner_erkennen: 'ja', text: g.seiten.join('\n').slice(0, 100000), inhalt, vorschau: g.vorschau, eingang: heuteIso(), ...(bezug ? { bezug_objekt: bezug.objekt, bezug: bezug.id } : {}) });
}
