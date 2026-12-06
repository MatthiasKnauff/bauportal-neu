// Elektronisch unterschrieben zurück (sign-me, wie bisher bei Rügen; 06.12.2026 auch beim Bauantrag): ein Baustein für alle Stellen.
// Das PDF muss eine gültige Unterschrift tragen, die das ganze Dokument abdeckt; mit Original muss dessen Text unverändert darin stehen.
// Nachgerechnet wird im Dateidienst (/pdf/signaturen). Abgelegt wird es wie jede Unterlage und hängt an dem, was unterschrieben wurde.

import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { dateiLesen, dienst } from './ablage';
import type { Absender, Db } from './db';
import { dokumentAblegen } from './dokument';
import { Ablehnung } from './protokoll';

/** Eine elektronische Unterschrift im PDF, wie der Dateidienst sie liest und nachrechnet. */
export interface Signatur { feld: string; name: string; zeit: string; grund: string; ort: string; ganz: boolean; inhaber: string; aussteller: string; gueltig_bis: string;
  qualifiziert: boolean; gueltig: boolean; fehler: string }
export interface Pruefung { signaturen: Signatur[]; ok: boolean; fehler: string; inhalt: boolean | null }

/** Die Unterschriften eines PDFs nachrechnen lassen – mit Original auch, ob dessen Text darin steht. */
export async function unterschriftPruefen(pdf: Buffer, original?: Buffer): Promise<Pruefung> {
  return (await (await dienst('/pdf/signaturen', { inhalt: pdf.toString('base64'), ...(original ? { original: original.toString('base64') } : {}) }, 120000)).json()) as Pruefung;
}

/** Hat das Büro sign-me eingeschaltet (Verwaltung → Büro)? */
export async function signMeAn(db: Db): Promise<boolean> {
  return !!(await db.query('select signme from o_buero where id = $1', [BUERO_ID])).rows[0]?.signme;
}

export interface Unterschrieben { projekt: string; art: string; name: string; unterordner: string; daten: Buffer; bezugObjekt: string; bezug: string; original?: Buffer }

/** Prüfen und ablegen – eine ungültige oder fehlende Unterschrift, ein danach geändertes PDF oder ein anderer Text werden abgelehnt. */
export async function unterschriebenAblegen(e: { db: Db; register: Modulregister; umgebung: string }, wer: Absender, u: Unterschrieben): Promise<{ dokument: string; signaturen: Signatur[] }> {
  if (!(await signMeAn(e.db))) throw new Ablehnung('Elektronisch unterschreiben mit sign-me ist in Verwaltung → Büro ausgeschaltet');
  if (!u.daten.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Ablehnung('Bitte das unterschriebene PDF wählen');
  const p = await unterschriftPruefen(u.daten, u.original);
  if (!p.ok) throw new Ablehnung(p.fehler);
  const d = await dokumentAblegen(e.db, e.register, e.umgebung, wer, { id: randomUUID(), projekt: u.projekt, art: u.art, name: u.name, unterordner: u.unterordner,
    daten: u.daten, vorschau: Buffer.from((await dateiLesen(u.name, u.daten)).vorschau, 'base64'), bezugObjekt: u.bezugObjekt, bezug: u.bezug });
  return { dokument: d.id, signaturen: p.signaturen };
}
