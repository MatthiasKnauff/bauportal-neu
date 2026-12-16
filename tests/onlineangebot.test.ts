// Online-Angebote ungeprüft bis zur Freischaltung (16.12.2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freischaltText, onlineUngeprueft } from '../src/module/ava/onlineangebot';

test('Online-Angebot: ungeprüft, bis jemand freischaltet; Papierangebote nie', () => {
  assert.equal(onlineUngeprueft({ online: 'abgegeben am 16.12.2026 17:00' }), true);
  assert.equal(onlineUngeprueft({ online: 'abgegeben am 16.12.2026 17:00', online_frei: '16.12.2026 17:40 · Matthias Knauff' }), false);
  assert.equal(onlineUngeprueft({ online: null }), false, 'auf Papier oder eingelesen: nichts freizuschalten');
  assert.equal(freischaltText(new Date('2026-12-16T16:40:00Z'), 'Matthias Knauff'), '16.12.2026 17:40 · Matthias Knauff');
});
