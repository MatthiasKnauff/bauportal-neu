import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angebotHtml, entwurfAusFormular, entwurfAusGaeb, fehlt, pflicht, summe, zahlAus, type Lage } from '../src/server/partnerangebot';
import { gaebSchreiben } from '../src/module/ava/gaeb';

const lage = (bedarf = 'lv', zusatz = false): Lage => ({
  lv: { nummer: '01', name: 'Dach' }, lvId: 'l', angebot: 'a',
  positionen: [
    { id: 't', w: { oz: '01', art: 'titel', kurztext: 'Dach' } },
    { id: 'n', w: { oz: '01.0010', art: 'normal', kurztext: 'Ziegel', menge: 120, einheit: 'm2', kennung: 'K1' } },
    { id: 'b', w: { oz: '01.0020', art: 'bedarf', kurztext: 'Lattung tauschen', menge: 10, einheit: 'm2', mit_gp: false } },
    { id: 'p', w: { oz: '01.0030', art: 'pauschal', kurztext: 'Gerüst', menge: 1, einheit: 'psch' } },
  ],
  einstellung: { aendern: 'fertig', bedarf, zusatz, oeffentlich: false },
  entwurf: { ep: {}, angaben: {}, zusatz: [], nachlass: null, skonto: null, skonto_tage: null, bemerkung: '', fertig: null, geaendert: null },
});

test('Online-Angebot: Zahlen wie eingegeben (1.234,56 und 1234.56)', () => {
  assert.equal(zahlAus('1.234,56'), 1234.56); assert.equal(zahlAus('1234.56'), 1234.56); assert.equal(zahlAus('1.500'), 1500); assert.equal(zahlAus('12,5'), 12.5); assert.equal(zahlAus(' '), null); assert.equal(zahlAus('abc'), null);
});

test('Online-Angebot, Nachtrag, Rechnung der Firma: ein Preis mit drei Stellen bleibt, wie er eingetragen ist (0,125 € je kg, 29.12.2026)', async () => {
  const { nachtragAusFormular, rechnungHtml } = await import('../src/server/partnerauftrag');
  const l = lage('lv', true), e = entwurfAusFormular(l, new URLSearchParams({ ep_n: '0,125', zk_0: 'Stahl', zm_0: '1.000', ze_0: 'kg', zp_0: '0,125' }));
  assert.deepEqual([e.ep.n, e.zusatz[0]!.ep], [0.125, 0.125]);
  assert.equal(summe({ ...l, entwurf: e }).netto, 120 * 0.125 + 125);
  assert.match(angebotHtml({ ...l, entwurf: e }, '/partner/x', {}, ''), /name="ep_n" value="0,125"/);
  const nt: Record<string, string> = { name: 'N', grund: 'sonstiges', nk_0: 'Stahl', nm_0: '1000', ne_0: 'kg', np_0: '0,125' }, n = nachtragAusFormular((x) => nt[x] ?? '').n;
  assert.deepEqual([n.positionen[0]!.ep, n.betrag], [0.125, 125]);
  assert.match(rechnungHtml(l, 'x', { n: 0.125 }, []), /data-t="EP €">0,125</);
});

test('Online-Angebot: Bedarfspositionen Pflicht wie im LV, nie oder immer', () => {
  const l = lage(), b = l.positionen[2]!;
  assert.equal(pflicht(b, 'lv'), false); assert.equal(pflicht({ w: { ...b.w, mit_gp: true } }, 'lv'), true);
  assert.equal(pflicht(b, 'immer'), true); assert.equal(pflicht({ w: { ...b.w, mit_gp: true } }, 'nie'), false);
  assert.equal(pflicht(l.positionen[1]!, 'nie'), true);
});

test('Online-Angebot: Formular, fehlende Pflichtpreise, Summe mit Nachlass, zusätzliche Positionen nur wenn erlaubt', () => {
  const l = lage('lv', true);
  const f = new URLSearchParams({ ep_n: '25,00', ep_p: '1.500', ep_b: '', ag_n: 'Braas', nachlass: '2', zk_0: 'Schneefang', zm_0: '12', ze_0: 'm', zp_0: '30' });
  const e = entwurfAusFormular(l, f);
  assert.deepEqual(e.ep, { n: 25, p: 1500, b: null }); assert.equal(e.angaben.n, 'Braas'); assert.equal(e.zusatz.length, 1);
  assert.deepEqual(fehlt({ ...l, entwurf: e }), []);
  assert.deepEqual(summe({ ...l, entwurf: e }), { netto: 120 * 25 + 1500 + 12 * 30, nachNachlass: Math.round((120 * 25 + 1500 + 360) * 0.98 * 100) / 100 });
  assert.equal(entwurfAusFormular(lage('lv', false), f).zusatz.length, 0, 'ohne Erlaubnis keine zusätzlichen Positionen');
  assert.deepEqual(fehlt({ ...l, entwurf: { ...e, ep: { n: 25 } } }), ['01.0030']);
});

test('Online-Angebot: Preise aus der GAEB-Datei der Bieter:in (X84) – über OZ', () => {
  const l = lage();
  const x84 = gaebSchreiben({ projekt: 'P', name: 'Dach', nummer: '01' }, [
    { oz: '01', art: 'titel', kurztext: 'Dach', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal', kurztext: 'Ziegel', langtext: '', menge: 120, einheit: 'm2', ep: null },
    { oz: '01.0030', art: 'pauschal', kurztext: 'Gerüst', langtext: '', menge: 1, einheit: 'psch', ep: null },
  ], '84', (oz) => (oz === '01.0010' ? 27.4 : oz === '01.0030' ? 1800 : null));
  const r = entwurfAusGaeb(l, new TextEncoder().encode(x84));
  assert.equal(r.treffer, 2); assert.equal(r.entwurf.ep.n, 27.4); assert.equal(r.entwurf.ep.p, 1800);
});

test('Online-Angebot: die Ansicht eines Fensters steht an der Position – wie im gedruckten LV, „nicht im LV“ auch online nicht (10.12.2026)', async () => {
  const { tuerenInsLv } = await import('../src/module/ava/tueren');
  const plan = tuerenInsLv([{ id: 'f1', werte: { art: 'Fenster', anzahl: 1 } }], 'q', { lang: true }).find((x) => x.art === 'normal')!;
  assert.ok(plan.skizze?.startsWith('<svg'), 'Ansicht auch ohne Maße (Vorgabe wie im Fensterbau)');
  assert.equal(plan.skizzeMass, undefined, 'Maßkette erst mit eingetragenen Maßen');
  assert.equal(plan.kg, '334', 'Kostengruppe 334 Außenwandöffnungen (Wunsch 10.12.2026)');
  const { kgVon } = await import('../src/module/ava/tueren');
  assert.deepEqual([kgVon('Innentüren'), kgVon('Fenster', 'rollo'), kgVon('Fenster', 'fbi')], ['344', '338', '334']);
  const svg = plan.skizze!, l = lage(); l.positionen[1]!.w.skizze = svg; l.positionen[3]!.w.skizze = svg; l.positionen[3]!.w.ohne_skizze = true;
  const html = angebotHtml(l, '/partner/x', {}, '');
  assert.equal((html.match(/class="lv-skizze"/g) ?? []).length, 1);
});

test('Online-Angebot: Nachfrage nach der Abgabe – nur geänderte Positionen offen, alles andere bleibt wie abgegeben (10.12.2026)', () => {
  const l = lage(); l.entwurf.fertig = '2026-12-01T10:00:00Z'; l.entwurf.ep = { n: 10, p: 500 }; l.entwurf.nachlass = 3;
  l.nachfrage = new Set(['n']);
  const e = entwurfAusFormular(l, new URLSearchParams({ ep_n: '12,50', ep_p: '999', ag_n: 'Fabrikat X', nachlass: '9' }));
  assert.deepEqual([e.ep.n, e.ep.p, e.angaben.n, e.nachlass], [12.5, 500, 'Fabrikat X', 3]);
  const html = angebotHtml(l, '/partner/x', {}, '');
  assert.match(html, /Nachfrage des Büros: 1 Position/);
  assert.ok(html.includes('name="ep_n"') && !html.includes('name="ep_p"'), 'nur die geänderte Position hat ein Eingabefeld');
  assert.match(html, /value="fertig"/);
  // ohne Nachfrage: abgegeben, nichts offen
  l.nachfrage = new Set(); assert.ok(!angebotHtml(l, '/partner/x', {}, '').includes('name="ep_n"'));
});

test('Online-Angebot: Summe wie im Bauportal – Zuschlag auf seine Positionen, je Position gerundet, Pauschale mit ihrer Menge', () => {
  const l = lage();
  l.positionen[1]!.w.menge = 0.35; l.positionen[3]!.w.menge = null;
  l.positionen.push({ id: 'z', w: { oz: '01.0040', art: 'zuschlag', kurztext: 'Zuschlag Baustelle', zuschlag_auf: 'n,p' } }, { id: 'q', w: { oz: '01.0050', art: 'pauschal', kurztext: 'Umsetzen', menge: 2, einheit: 'psch' } });
  l.entwurf.ep = { n: 0.5, p: 100, z: 10, q: 40 };
  // 0,35 × 0,50 = 0,175 → 0,18; 10 % auf 100,18 = 10,02; ohne Menge zählt die Pauschale einmal, sonst mit ihrer Menge
  assert.equal(summe(l).netto, 0.18 + 100 + 10.02 + 80);
  const html = angebotHtml(l, '/partner/x', {}, '');
  assert.ok(html.includes('% auf 2 Pos.')); assert.ok(html.includes('<td class="r" data-t="GP €">10,02</td>'));
  assert.ok(pflicht(l.positionen[4]!, 'lv'), 'was in der Summe zählt, muss einen Preis haben');
});

test('Rechnung der Firma: Anteil einer Pauschale und Mengen genau, Zuschlag aus seinen Positionen – Seite und Server rechnen gleich', async () => {
  const { ausFormular, rechnungHtml, nachtragAusFormular } = await import('../src/server/partnerauftrag');
  const { ANGEBOT_SKRIPT } = await import('../src/server/partnerangebot');
  const l = lage(); l.positionen.push({ id: 'z', w: { oz: '01.0040', art: 'zuschlag', kurztext: 'Zuschlag', zuschlag_auf: 'n,p' } });
  const preise = { n: 25, p: 1800, z: 10 }, felder: Record<string, string> = { nummer: '1', datum: '2026-12-28', m_n: '1.500', m_p: '12,5', m_z: '99' };
  const { r } = ausFormular(l, preise, (n) => felder[n] ?? '');
  assert.deepEqual(r.mengen, { n: 1500, p: 0.125 });
  assert.equal(r.betrag, 37500 + 225 + 3772.5);
  assert.equal(ausFormular(l, preise, (n) => (n === 'm_n' ? '12,345' : felder[n] ?? '')).r.mengen.n, 12.345);
  assert.ok(rechnungHtml(l, 's', preise, [{ ...r, anlagen: [] }]).includes('value="12,5"'), 'der Anteil steht wieder so da, wie er eingetragen war');
  assert.equal(nachtragAusFormular((n) => ({ name: 'N', nk_0: 'a', nm_0: '0,335', np_0: '100' } as Record<string, string>)[n] ?? '').n.betrag, 33.5);
  // das Skript der Seite liest und rundet mit denselben Funktionen (im Browser: tests/ablaeufe/partnerangebot.mjs)
  const [, lesen, rund] = /var lesen=([\s\S]*?),rund=([\s\S]*?);function z/.exec(ANGEBOT_SKRIPT)!;
  assert.equal(new Function(`return (${lesen})('1.500')`)(), 1500); assert.equal(new Function(`return (${rund})(0.175, 2)`)(), 0.18);
});
