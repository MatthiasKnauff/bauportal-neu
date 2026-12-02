// Import ins LV über einen Weg (02.12.2026, statt drei Menüpunkten): eine Datei wählen oder ins LV ziehen – an der Endung
// erkennt das LV, was sie ist: GAEB (Abgleich oder Angebot), Excel/CSV oder PDF, Scan, Foto, Word, Text (mit „Datei beim LV
// ablegen“ und „Preise als Schätzpreis“ im Fenster danach).
import type { Zeile } from '../kern/befehl';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { DOKUMENTE } from './dateilesen';
import { lvDateiLesen } from './lvausdatei';
import { lvExcelDatei } from './lvexcel';
import { GAEB, gaebDatei } from './uebernahme';
import { hinweis } from './unterbau/meldungen';

const TABELLE = '.xlsx,.xlsm,.csv';
const passt = (liste: string, name: string) => liste.toLowerCase().split(',').some((e) => name.toLowerCase().endsWith(e));
export const LV_IMPORT = [...new Set([GAEB, TABELLE, DOKUMENTE].join(',').toLowerCase().split(','))].join(',');

/** Eine Datei ins LV einlesen – der passende Weg nach der Endung. */
export async function lvImportDatei(lv: Zeile, datei: File): Promise<void> {
  if (passt(GAEB, datei.name)) gaebDatei(String(lv.werte.projekt), lv.id, datei);
  else if (passt(TABELLE, datei.name)) await lvExcelDatei(lv, datei);
  else if (passt(DOKUMENTE, datei.name)) await lvDateiLesen(lv, datei);
  else hinweis(`„${datei.name}“ kann das LV nicht einlesen – GAEB, Excel/CSV, PDF, Scan, Foto oder Word.`, { art: 'fehler' });
}
/** „Import …“ in der Menüleiste des LV. */
export const lvImport = (lv: Zeile): void => dateiWaehlen(LV_IMPORT, (d) => lvImportDatei(lv, d));

/** Neues LV „Aus einer Datei“ (02.12.2026, statt getrennt GAEB und PDF/Scan): GAEB legt sein LV selbst an; bei Excel/CSV und
 *  Dokumenten entsteht das LV über „anlegen“ (ohne Bezeichnung mit dem Dateinamen) und wird dann gefüllt. */
export function neuesLvAusDatei(projekt: string, anlegen: (dateiname: string) => Zeile | undefined): void {
  dateiWaehlen(LV_IMPORT, async (datei) => {
    const name = datei.name.replace(/\.[^.]+$/, '');
    if (passt(GAEB, datei.name)) gaebDatei(projekt, undefined, datei);
    else if (passt(TABELLE, datei.name)) { const lv = anlegen(name); if (lv) await lvExcelDatei(lv, datei); }
    else if (passt(DOKUMENTE, datei.name)) await lvDateiLesen(anlegen, datei);
    else hinweis(`„${datei.name}“ kann das LV nicht einlesen – GAEB, Excel/CSV, PDF, Scan, Foto oder Word.`, { art: 'fehler' });
  });
}
