// Eine Datei vom Rechner wählen (Einlesen von Excel, GAEB, IFC, E-Rechnung, Plan …): die eine Stelle dafür, statt in jeder App
// ein eigenes Dateifeld. Was beim Lesen schiefgeht, steht als Hinweis da – die App bekommt nur die gelesene Datei.
import { tabelleLesen } from '../../kern/tabellendatei';
import { fehlerMelden } from '../unterbau/meldungen';

/** Fotos vom Gerät, auch die des iPhones */
export const FOTOS = 'image/*,.heic,.heif';
/** Ist die Datei ein Foto? (manche Browser melden bei HEIC keinen Typ) */
export const istFoto = (d: File) => /^image\//.test(d.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(d.name);

/** Dateien wählen lassen und alle zusammen weitergeben. Stellschrauben: eine – nur eine Datei; kamera – am Handy gleich aufnehmen.
 *  Das Feld hängt nur so lange in der Seite, wie gewählt wird (Safari vergisst ein Feld, das nirgends hängt). */
export function dateienWaehlen(endungen: string, tun: (dateien: File[]) => void | Promise<void>, o: { eine?: boolean; kamera?: boolean } = {}): void {
  document.getElementById('dateiwahl')?.remove();   // die vorige Wahl wurde ohne Datei geschlossen
  const wahl = document.createElement('input');
  wahl.id = 'dateiwahl'; wahl.hidden = true; wahl.type = 'file'; wahl.accept = endungen; wahl.multiple = !o.eine;
  if (o.kamera) wahl.setAttribute('capture', 'environment');
  wahl.onchange = async () => {
    const dateien = [...(wahl.files ?? [])]; wahl.remove();
    if (dateien.length) try { await tun(dateien); } catch (e) { fehlerMelden(e); }
  };
  document.body.append(wahl); wahl.click();
}

/** Datei wählen lassen (Endungen wie „.ifc“ oder „.xlsx,.csv“) und damit weitermachen.
 *  Stellschraube mehrere: mehrere Dateien auf einmal – tun läuft dann je Datei nacheinander. */
export function dateiWaehlen(endungen: string, tun: (datei: File) => void | Promise<void>, o: { mehrere?: boolean } = {}): void {
  dateienWaehlen(endungen, async (dateien) => { for (const d of dateien) try { await tun(d); } catch (e) { fehlerMelden(e); } }, { eine: !o.mehrere });
}

/** Tabelle wählen lassen (Excel oder CSV) – gelesen als Kopf und Zeilen. */
export const TABELLEN = '.xlsx,.xlsm,.xls,.csv,.txt';
export const tabelleWaehlen = (tun: (name: string, zeilen: string[][]) => void): void =>
  dateiWaehlen(TABELLEN, async (d) => { const t = await tabelleLesen(d.name, new Uint8Array(await d.arrayBuffer())); tun(d.name, [t.kopf, ...t.zeilen]); });

/** Inhalt einer Datei (oder eines Blobs) als Base64 – zum Hochladen über die JSON-Schnittstelle. */
export const base64 = (b: Blob) => new Promise<string>((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result).split(',')[1] ?? ''); l.onerror = () => nein(l.error); l.readAsDataURL(b); });
