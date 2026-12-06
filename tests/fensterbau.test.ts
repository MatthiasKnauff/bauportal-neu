// Fensterbau (06.12.2026, wie Schüco Polyplan): Teilungsbaum, Vorlagen, Ändern, Ansicht, Text – und wie es ins LV geht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VORLAGEN, aufbauSchluessel, aufbauText, aufbauVon, aufheben, alsSvg, blaetter, feldMass, inMm, stulpMoeglich, stulpUm, teilen, teilungText, typSetzen, zeichne, type Aufbau } from '../src/module/ava/fensterbau';
import { ROHBAU, tuerenInsLv } from '../src/module/ava/tueren';

const vorlage = (k: string, typ: Aufbau['typ'] = 'fenster', h = 1480): Aufbau => ({ typ, form: 'rechteck', feld: VORLAGEN.find((v) => v.k === k)!.bau(typ, h) });

test('Fensterbau: Vorschlag aus der Liste, Vorlagen und Kurztext', () => {
  assert.equal(inMm('1,23'), 1230); assert.equal(inMm(1480), 1480); assert.equal(inMm(''), 0);
  assert.equal(teilungText(aufbauVon({ art: 'Fenster', oeffnung: 'drehkipp', din: 'DIN R' }).feld), 'DK r');
  assert.equal(teilungText(aufbauVon({ art: 'Fenster', flg: '2-flg.' }).feld), 'Stulp: D l | DK r');
  assert.equal(aufbauVon({ art: 'Haustür', din: 'DIN L' }).typ, 'tuer');
  assert.equal(teilungText(vorlage('stulp4').feld), '(Stulp: D l | DK r) / (F | F)');
  assert.equal(teilungText(vorlage('bock_m').feld), 'DK r | (K / F) | DK l');
  assert.equal(VORLAGEN.length, 11);
});

test('Fensterbau: teilen, aufheben, Stulp, Feldmaß mit Ausgleich, Typ wechseln', () => {
  let a = vorlage('ein'); const id = blaetter(a.feld)[0]!.id;
  a = teilen(a, id, 'v'); assert.equal(teilungText(a.feld), 'DK l | F');
  assert.equal(stulpMoeglich(a, id), false, 'fest daneben: kein Stulp');
  const z = zeichne(a, 1230, 1480, 400, 400, true), t = (a.feld as { id: string }).id, L = z.laengen[t]!;
  assert.ok(Math.abs(L - (1230 - 2 * 70 - 80)) < 0.01, 'verfügbare Länge ohne Rahmen und Pfosten');
  a = feldMass(a, t, 0, 600, L); const z2 = zeichne(a, 1230, 1480, 400, 400, true);
  assert.equal(z2.pfosten.length, 1); assert.ok(z2.texte.some((x) => x.t === '710') && z2.texte.some((x) => x.t === '520'), 'Teilungsmaß bis Mitte Pfosten: 600 + 70 + 40 und 410 + 40 + 70');
  assert.equal(feldMass(a, t, 0, 5000, L).feld.toString().length > 0, true);
  const grenze = feldMass(a, t, 0, 5000, L) as { feld: { teile: { g: number }[] } };
  assert.equal(grenze.feld.teile[1]!.g, 200, 'jedes Feld mindestens 200 mm');
  a = aufheben(a, id); assert.equal(teilungText(a.feld), 'DK l');
  let s = vorlage('2x1'); const l0 = blaetter(s.feld)[0]!.id; assert.ok(stulpMoeglich(s, l0)); s = stulpUm(s, l0); assert.match(teilungText(s.feld), /^Stulp/);
  assert.equal(teilungText(typSetzen(vorlage('2x1'), 'hst').feld), 'HS ← | HS ←', 'Öffnungsarten, die der Typ nicht kennt, werden seine Vorgabe');
});

test('Fensterbau: Ansicht – Zeichen zur Griffseite, fest mit „+“, Formen, SVG ohne Skript', () => {
  const z = zeichne({ typ: 'fenster', form: 'rechteck', feld: { id: 'x', art: 'dk_l' } }, 1000, 1000, 200, 200);
  const sp = z.symbole.filter((x) => x.farbe === '#3a8a3a');
  assert.equal(sp.length, 4, 'Dreh-Kipp: zwei Linien für Dreh, zwei für Kipp');
  assert.ok(sp.filter((x) => x.y1 !== x.y2).slice(0, 2).every((x) => x.x2 > x.x1), 'Band links: Spitze rechts (Griffseite)');
  const f = zeichne({ typ: 'fenster', form: 'rechteck', feld: { id: 'x', art: 'fest' } }, 1000, 1000, 200, 200);
  assert.equal(f.symbole.filter((x) => x.farbe === '#333').length, 2, 'fest: „+“');
  assert.match(zeichne({ typ: 'fenster', form: 'rundbogen', feld: { id: 'x', art: 'fest' } }, 1000, 1800, 200, 200).innen, / A/, 'Rundbogen: Bogen im Umriss');
  const svg = alsSvg(vorlage('ober'), 1230, 1480, 220, false, 'p1');
  assert.match(svg, /^<svg xmlns/); assert.doesNotMatch(svg, /<script|on\w+=/i);
  assert.match(aufbauText(vorlage('ober')), /2-teilig: Feld 1 Kipp, Feld 2 Dreh-Kipp, Band links/);
  assert.match(aufbauText({ typ: 'tuer', form: 'rechteck', feld: { id: 'x', art: 'tuer_r', fuell: 'paneel' } }), /Tür, Band rechts mit Paneel/);
});

test('Fensterbau ins LV: gleich gebaut = eine Position (ohne Kennungen), Ansicht in der Position, Rohbaumaße einmal', () => {
  const ober = (n: string) => JSON.stringify(vorlage('ober'));
  const T = [
    { id: 'a', werte: { nr: 'F1', art: 'Fenster', b: 1230, h: 1480, aufbau: ober('a') } },
    { id: 'b', werte: { nr: 'F2', art: 'Fenster', b: 1230, h: 1480, aufbau: ober('b') } },
    { id: 'c', werte: { nr: 'F3', art: 'Fenster', b: 1230, h: 1480, aufbau: JSON.stringify(vorlage('ein')) } },
  ];
  assert.notEqual(JSON.parse(T[0]!.werte.aufbau).feld.id, JSON.parse(T[1]!.werte.aufbau).feld.id, 'verschiedene Kennungen');
  assert.equal(aufbauSchluessel(aufbauVon(T[0]!.werte)), aufbauSchluessel(aufbauVon(T[1]!.werte)));
  const plan = tuerenInsLv(T, 'L');
  const pos = plan.filter((z) => z.art === 'normal');
  assert.equal(pos.length, 2); assert.equal(pos.find((z) => z.herkunft.includes('a'))!.menge, 2);
  assert.ok(pos.every((z) => z.skizze?.startsWith('<svg')), 'Ansicht in jeder Position');
  assert.match(pos[0]!.langtext, /Ausführung nach Ansicht/);
  assert.ok(plan.find((z) => z.art === 'hinweis')!.langtext.startsWith(ROHBAU), 'Rohbaumaße einmal in der Systembeschreibung');
  assert.ok(pos.every((z) => !z.langtext.includes('Rohbaumaß')), 'nicht in jeder Position');
  assert.ok(tuerenInsLv(T, 'L', { lang: true }).some((z) => z.kurztext === 'Vorbemerkung Fenster' && z.langtext === ROHBAU), 'ausführlich: eigene Vorbemerkung');
});

test('Zubehör der Fenster: Vorbemerkung je Liste, Auswahl je Fenster, Positionen mit Menge aus den Breiten', async () => {
  const { ZUBEHOER_AB_WERK, zubehoerDerListe, zubehoerPositionen, zubehoerVorbemerkung } = await import('../src/module/ava/fensterzubehoer');
  assert.equal(zubehoerDerListe({}).length, 4, 'ab Werk: Fensterbank innen/außen, Rollladen, Sonnenschutz');
  const arten = [...ZUBEHOER_AB_WERK.slice(0, 2).map((a) => ({ ...a })), { k: 'fbi2', titel: 'X', mehr: 'X', eh: 'St' as const, ausf: [{ name: 'a', code: '014.01', kurz: 'Granit', einheit: 'm', ep: 104 }] }];
  const F = [
    { id: 'a', werte: { nr: 'F1', art: 'Fenster', b: 1230, h: 1480, anzahl: 2, zubehoer: JSON.stringify({ fbi: 0, fba: 0 }) } },
    { id: 'b', werte: { nr: 'F2', art: 'Fenster', b: '0,76', h: 760, zubehoer: JSON.stringify({ fba: 0, fbi2: 0 }) } },
    { id: 'c', werte: { nr: 'F3', art: 'Fenster', b: 1000, h: 1000 } },
  ] as { id: string; werte: Record<string, string | number> }[];
  const P = zubehoerPositionen(arten, F);
  assert.deepEqual(P.map((p) => [p.k, p.menge, p.einheit]), [['fbi', 2.56, 'm'], ['fba', 3.22, 'm'], ['fbi2', 1, 'm']], 'innen: (1230 + 50) × 2; außen: 1230 × 2 + 760; aus den Baudaten mit deren Einheit');
  assert.equal(P[2]!.code, '014.01'); assert.equal(P[2]!.ep, 104);
  assert.equal(zubehoerVorbemerkung(arten, F).length, 3);
  const plan = tuerenInsLv(F, 'L', { zubehoer: arten });
  const zub = plan.filter((z) => z.schluessel.includes('|zub|'));
  assert.equal(zub.length, 3); assert.equal(zub[2]!.katalog, '014.01'); assert.match(zub[0]!.langtext, /F1/);
  assert.match(plan.find((z) => z.art === 'hinweis')!.langtext, /Innenfensterbänke: Innenfensterbank/);
  assert.equal(plan.filter((z) => z.art === 'normal' && !z.schluessel.includes('|zub|')).length, 3, 'das Zubehör trennt die Fenster nicht in mehr Positionen (F1 und F3 nur wegen der Maße)');
});
