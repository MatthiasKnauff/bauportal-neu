// Neuigkeiten-Mail (kern/rundmail.ts): gespeicherte Meldungen prüfen, Mail als HTML und Text, Knopf mit Sprung an die Stelle,
// eingebettete Bilder als cid:, was vor dem Senden fehlt. Reine Rechnung, ohne Datenbank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fehltNoch, linkVon, mailAnhaenge, mailHtml, mailText, meldungenLesen } from '../src/kern/rundmail';

const BILD = '11111111-2222-4333-8444-555555555555';
const M = meldungenLesen(JSON.stringify([
  { k: 'a', quelle: 'neu', nid: '2026-12-01-projektordner', titel: 'Ordner <neu>', text: 'Erster Absatz.\n\nZweiter.', app: 'verwaltung', bild: BILD },
  { k: 'b', quelle: 'frei', schild: 'gewusst', titel: 'Schon da', text: 'Gibt es.', schritte: ['Projekt anlegen', '', 'bestätigen'], app: 'bautagebuch', ansicht: 'berichte' },
  { k: 'c', titel: 'Ohne Knopf', bild: 'kein-bild' },
]));

test('Meldungen lesen', () => {
  assert.equal(M.length, 3);
  assert.deepEqual([M[0]!.quelle, M[0]!.bild, M[1]!.schild, M[1]!.schritte, M[2]!.quelle, M[2]!.bild, M[2]!.schild], ['neu', BILD, 'gewusst', ['Projekt anlegen', 'bestätigen'], 'frei', '', 'neu']);
  assert.deepEqual(meldungenLesen('kaputt'), []);
  assert.equal(meldungenLesen(Array(40).fill({ titel: 'x' })).length, 20);
});

test('Knopf: Neuigkeit an ihrer Stelle, frei in App und Ansicht', () => {
  assert.equal(linkVon(M[0]!, 'https://bauportal.test/'), 'https://bauportal.test/?neu=2026-12-01-projektordner');
  assert.equal(linkVon(M[1]!, 'https://bauportal.test'), 'https://bauportal.test/?app=bautagebuch&ansicht=berichte');
  assert.equal(linkVon(M[2]!, 'https://bauportal.test'), '');
  assert.equal(linkVon(M[0]!, ''), '', 'ohne Adresse kein Knopf');
});

test('HTML und Text', () => {
  const r = { betreff: 'Neu im Bauportal', einleitung: 'Hallo zusammen', meldungen: M };
  const h = mailHtml(r, { buero: 'GK3', farbe: '#2e7d5b', logo: '', wer: 'Matthias Knauff', adresse: 'https://bauportal.test', bild: () => 'data:image/png;base64,iVBORw0KGgo=' });
  assert.ok(h.includes('Ordner &lt;neu&gt;') && !h.includes('<neu>'), 'maskiert');
  assert.ok(h.includes('>NEU<') && h.includes('>SCHON GEWUSST?<'));
  assert.equal((h.match(/Im Bauportal ansehen/g) ?? []).length, 2);
  assert.ok(h.includes('<li>Projekt anlegen</li><li>bestätigen</li>') && h.includes('#2e7d5b') && h.includes('Gesendet von Matthias Knauff'));
  assert.ok(h.includes('<p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#333">Zweiter.</p>'), 'Absätze');
  const a = mailAnhaenge(h);
  assert.equal(a.anhaenge.length, 1);
  assert.ok(a.html.includes('src="cid:bild1@bauportal"') && !a.html.includes('data:image'));
  const t = mailText(r, 'Matthias Knauff', 'https://bauportal.test');
  assert.ok(t.includes('[NEU] Ordner <neu>') && t.includes('1. Projekt anlegen') && t.includes('Im Bauportal ansehen: https://bauportal.test/?app=bautagebuch&ansicht=berichte'));
});

test('Vor dem Senden', () => {
  const r = { betreff: '', einleitung: '', meldungen: M };
  assert.match(fehltNoch(r, 'keine'), /E-Mail-Adresse/);
  assert.match(fehltNoch({ ...r, meldungen: [] }, 'a@b.de'), /mindestens eine/);
  assert.match(fehltNoch({ ...r, meldungen: meldungenLesen([{ titel: '' }]) }, 'a@b.de'), /Überschrift/);
  assert.equal(fehltNoch(r, 'team@buero.de'), '');
});
