// Ersteinrichtung eines neuen Büros aus der Umgebung (08.12.2026, Deploy-Automatik „Neues Büro“): die Automatik setzt im Stack
// BUERO_NAME, BUERO_KURZNAME, BUERO_MUSTERPROJEKT (1 = Musterprojekt, nur ohne Projekte) und die Datensicherung außer Haus (SICHERUNG_FREIGABE, _BENUTZER, _KENNWORT) für einen Start und nimmt
// sie danach wieder heraus. Gesetzt wird nur, was im Bauportal noch leer ist – was das Büro selbst eingetragen hat, bleibt.
// Das erste Administrator-Konto kommt über den Notfallzugang (anmeldung.ts). Gibt die Zeilen fürs Protokoll zurück.
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { SYSTEM, type Db } from './db';
import { befehlAusfuehren, ALLES_GESEHEN } from './protokoll';
import { geheimnisSetzen } from './ablage';
import { musterprojektAnlegen } from './anmeldung';
import { BUERO_ID, SICHERUNGSZIEL_ID } from '../module/verwaltung/beipackzettel';

type Umgebung = Record<string, string | undefined>;

export async function einrichtungAusUmgebung(db: Db, register: Modulregister, env: Umgebung): Promise<string[]> {
  const wert = (n: string) => String(env[n] ?? '').trim();
  const aendern = (objekt: string, objektId: string, werte: Record<string, unknown>) =>
    befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt, art: 'aendern', objektId, werte, gesehen: ALLES_GESEHEN });
  const zeilen: string[] = [];

  const b = (await db.query('select name, kurzname from o_buero where id = $1', [BUERO_ID])).rows[0] ?? {};
  const buero: Record<string, unknown> = {};
  if (wert('BUERO_NAME') && !String(b.name ?? '').trim()) buero.name = wert('BUERO_NAME');
  if (wert('BUERO_KURZNAME') && !String(b.kurzname ?? '').trim()) buero.kurzname = wert('BUERO_KURZNAME');
  if (Object.keys(buero).length) {
    await aendern('buero', BUERO_ID, buero);
    zeilen.push(`Einrichtung: Büro „${String(buero.name ?? b.name ?? '')}“ gesetzt`);
  }

  if (wert('SICHERUNG_FREIGABE')) {
    const s = (await db.query('select freigabe from o_sicherungsziel where id = $1', [SICHERUNGSZIEL_ID])).rows[0] ?? {};
    if (!String(s.freigabe ?? '').trim()) {
      await aendern('sicherungsziel', SICHERUNGSZIEL_ID, { an: true, freigabe: wert('SICHERUNG_FREIGABE'), benutzer: wert('SICHERUNG_BENUTZER') });
      if (wert('SICHERUNG_KENNWORT')) await geheimnisSetzen(db, 'sicherungsziel.kennwort', wert('SICHERUNG_KENNWORT'));
      zeilen.push(`Einrichtung: Datensicherung außer Haus auf ${wert('SICHERUNG_FREIGABE')} gesetzt`);
    }
  }
  if (wert('BUERO_MUSTERPROJEKT') === '1' && !(await db.query('select 1 from o_projekt limit 1')).rowCount) {
    await musterprojektAnlegen(db, register, SYSTEM);
    zeilen.push('Einrichtung: Musterprojekt Wohnhaus angelegt');
  }
  if (zeilen.length) zeilen.push('Einrichtung: BUERO_… und SICHERUNG_… jetzt wieder aus dem Stack entfernen');
  return zeilen;
}
