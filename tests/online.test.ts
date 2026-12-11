// Zentraler Eingang (11.12.2026): aus den Eingängen des Partnerportals die Zeilen fürs Büro
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onlineEingaenge, type OnlineRoh } from '../src/module/post/online';

const r = (id: string, zeit: string, art: string, daten: Record<string, unknown>, mehr: Partial<OnlineRoh> = {}): OnlineRoh => ({ id, zeit, art, daten, projekt: 'p', lv: 'l', von: 'Maler Müller', kontakt: 'k', gesehen: false, ...mehr });
test('Zentraler Eingang: Zeilen je Art, neueste zuerst, Zwischenstände des Online-Angebots nur einmal', () => {
  const L = onlineEingaenge([
    r('1', '2026-12-10T08:00:00.000Z', 'angebot', { daten: {} }), r('2', '2026-12-10T09:00:00.000Z', 'angebot', { daten: { fertig: '2026-12-10T09:00' } }),
    r('3', '2026-12-10T10:00:00.000Z', 'rechnung', { rechnung: { art: 'abschlag', nummer: 'AR-1', betrag: 1234.5 } }),
    r('4', '2026-12-10T11:00:00.000Z', 'nachtrag', { nachtrag: { name: 'Zusatzanstrich', betrag: 200, begruendung: 'Sockel' } }, { gesehen: true }),
    r('5', '2026-12-10T12:00:00.000Z', 'frage', { frage: { text: 'Gilt Pos. 3 auch für das OG?' } }),
    r('6', '2026-12-10T13:00:00.000Z', 'geoeffnet', {}), r('7', '2026-12-10T14:00:00.000Z', 'verlaengerung', {}),
    r('8', '2026-12-10T07:00:00.000Z', 'angebot', { daten: {} }, { kontakt: 'k2', von: 'Maler Schulz' })]);
  assert.deepEqual(L.map((x) => x.id), ['7', '5', '4', '3', '2', '8'], '„geöffnet“ ist keine Nachricht; je Bieter:in nur der neueste Stand des Angebots');
  assert.deepEqual(L.map((x) => x.titel), ['Bitte um Fristverlängerung', 'Bieterfrage', 'Nachtrag Zusatzanstrich', 'Abschlagsrechnung AR-1', 'Online-Angebot abgegeben', 'Online-Angebot: Stand gespeichert']);
  const N = onlineEingaenge([r('9', '2026-12-11T08:00:00.000Z', 'datei', { name: '', text: 'Bitte die Fliese im Bad noch einmal ansehen.' }), r('10', '2026-12-11T09:00:00.000Z', 'datei', { name: 'Foto.jpg', text: '' })]);
  assert.deepEqual(N.map((x) => [x.wort, x.titel]), [['Unterlage', 'Foto.jpg'], ['Nachricht', 'Nachricht']], 'Kommentar ohne Datei heißt „Nachricht“');
  assert.equal(L[3]!.text, '1.234,50 €'); assert.equal(L[2]!.gesehen, true); assert.deepEqual([L[3]!.ansicht, L[2]!.ansicht, L[1]!.ansicht], ['rechnungen', 'auftraege', 'nachverfolgen']);
});
