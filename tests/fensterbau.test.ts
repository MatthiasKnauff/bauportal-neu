// Fensterbau (06.12.2026, wie Schüco Polyplan): Teilungsbaum, Vorlagen, Ändern, Ansicht, Text – und wie es ins LV geht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VORLAGEN, vorlagenFuer, aufbauSchluessel, aufbauText, aufbauVon, aufheben, alsSvg, blaetter, feldMass, inMm, stulpMoeglich, stulpUm, teilen, teilungText, typSetzen, zeichne, type Aufbau } from '../src/module/ava/fensterbau';
import { ROHBAU, tuerenInsLv } from '../src/module/ava/tueren';

const vorlage = (k: string, typ: Aufbau['typ'] = 'fenster', h = 1480): Aufbau => ({ typ, form: 'rechteck', feld: VORLAGEN.find((v) => v.k === k)!.bau(typ, h) });

test('Fensterbau: Vorschlag aus der Liste, Vorlagen und Kurztext', () => {
  assert.equal(inMm('1,23'), 1230); assert.equal(inMm(1480), 1480); assert.equal(inMm(''), 0);
  assert.equal(teilungText(aufbauVon({ art: 'Fenster', din: 'DIN R' }).feld), 'DK r');
  assert.equal(teilungText(aufbauVon({ art: 'Fenster', flg: '2-flg.' }).feld), 'Stulp: D l | DK r');
  assert.equal(aufbauVon({ art: 'Innentür', din: 'DIN L' }).typ, 'tuer');
  // Haustür im Fensterbauer (09.12.2026): aus dem bisherigen Türbauer – Seitenteil mit Briefkastenanlage, Oberlicht, Lichtausschnitt
  const h = aufbauVon({ art: 'Haustür', din: 'DIN L', h: 2400, tuerbau: JSON.stringify({ seitenteil: 'rechts', brief: 'st', bk: 3, oberlicht: true, la: 'schmal' }) });
  assert.equal(h.typ, 'haustuer');
  assert.equal(teilungText(h.feld), 'F / (Tür l | F BK)');
  assert.match(aufbauText(h), /Türblatt mit schmaler Lichtausschnitt, senkrecht/); assert.match(aufbauText(h), /Briefkastenanlage \(Durchwurf, 3 Brieffächer/);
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
  assert.equal(zeichne({ typ: 'fenster', form: 'rundbogen', feld: { id: 'x', art: 'fest' } }, 1000, 1800, 200, 200).innen.split('L').length > 40, true, 'Rundbogen: Bogen im Umriss (als Vieleck, dem auch Flügel und Glas folgen)');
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
  assert.deepEqual(P.map((p) => [p.k, p.menge, p.einheit]), [['fbi', 2.46, 'm'], ['fba', 3.22, 'm'], ['fbi2', 1, 'm']], 'innen: 1230 × 2 (Maß der Fenster, ohne Zugabe); außen: 1230 × 2 + 760; aus den Katalogen mit deren Einheit');
  assert.equal(P[2]!.code, '014.01'); assert.equal(P[2]!.ep, 104);
  assert.equal(zubehoerVorbemerkung(arten, F).length, 3);
  const plan = tuerenInsLv(F, 'L', { zubehoer: arten });
  const zub = plan.filter((z) => z.schluessel.includes('|zub|'));
  assert.equal(zub.length, 3); assert.equal(zub[2]!.katalog, '014.01'); assert.match(zub[0]!.langtext, /F1/);
  assert.match(zub[0]!.langtext, /In 2 Einzellängen liefern und montieren\.$/, 'Fensterbank: Stückzahl im Text (13.12.2026)'); assert.match(zub[1]!.langtext, /In 3 Einzellängen/);
  assert.match(zub[0]!.langtext, /End- und Kopfstücke/); assert.doesNotMatch(zub[0]!.langtext, /Rollladen/, 'Maßhinweis je Art (14.12.2026)');
  const { zubehoerMasshinweis } = await import('../src/module/ava/fensterzubehoer');
  assert.match(zubehoerMasshinweis('rollo'), /Rollladenkastens/); assert.doesNotMatch(zubehoerMasshinweis('rollo'), /Fensterbank/);
  assert.match(zubehoerMasshinweis('sonne'), /Sonnenschutzes entspricht dem Fenster/); assert.doesNotMatch(zubehoerMasshinweis('insekt'), /einzukalkulieren/);
  assert.match(plan.find((z) => z.art === 'hinweis')!.langtext, /Innenfensterbänke: Innenfensterbank/);
  assert.equal(plan.filter((z) => z.art === 'normal' && !z.schluessel.includes('|zub|')).length, 3, 'das Zubehör trennt die Fenster nicht in mehr Positionen (F1 und F3 nur wegen der Maße)');
});

test('Zubehör: Variante aus den Katalogen wird aus Wanddicke und Traufhöhe vorgeschlagen (wie im Mock 06.12.2026)', async () => {
  const { varianteVorschlag, wirksam, wandMm, fensterbankTiefe } = await import('../src/module/ava/fensterzubehoer');
  const { traufhoehe } = await import('../src/module/gebaeudemodell/schaetzung');
  const fbi = [
    { code: '014.01.001.01001', kurz: 'Innenfensterbank Granit, d = 2 cm, Tiefe bis 25 cm', ep: 87.9 },
    { code: '014.01.001.01003', kurz: 'Innenfensterbank Granit, d = 2 cm, Tiefe bis 25 cm, Kante gerundet', ep: 104 },
    { code: '014.01.001.02001', kurz: 'Innenfensterbank Granit, d = 2 cm, Tiefe bis 35 cm', ep: 107 },
    { code: '014.01.001.02003', kurz: 'Innenfensterbank Granit, d = 2 cm, Tiefe bis 35 cm, Kante gerundet', ep: 123 }];
  assert.equal(wandMm('36,5'), 365); assert.equal(wandMm(0.365), 365); assert.equal(wandMm(365), 365);
  assert.equal(fensterbankTiefe('fbi', 365), 168); assert.equal(fensterbankTiefe('fba', 365), 188); assert.equal(fensterbankTiefe('rollo', 365), null);
  // Vorgabe des Büros (Kante gerundet) bleibt, Tiefe kommt aus der Wand
  const x = { name: 'Standard', code: fbi[3]!.code, kurz: fbi[3]!.kurz, varianten: fbi };
  assert.equal(varianteVorschlag(x, { tiefe: 168 })?.v.code, '014.01.001.01003');
  assert.equal(varianteVorschlag(x, { tiefe: 300 })?.v.code, '014.01.001.02003');
  assert.equal(varianteVorschlag(x, { tiefe: 500 })?.v.code, '014.01.001.02003', 'reicht keine: die größte');
  assert.equal(varianteVorschlag(x, {}), null, 'ohne Angaben kein Vorschlag');
  const fba = [
    { code: '022.03.001.01001', kurz: 'Außenfensterbank Aluminium, Ausladung bis 200 mm', ep: 72.1 },
    { code: '022.03.001.01005', kurz: 'Außenfensterbank Aluminium, Ausladung bis 200 mm, TH≤12m', ep: 74.3 },
    { code: '022.03.001.02001', kurz: 'Außenfensterbank Aluminium, Ausladung bis 300 mm', ep: 86.6 }];
  const y = { name: 'Standard', code: fba[0]!.code, kurz: fba[0]!.kurz, varianten: fba };
  const v = varianteVorschlag(y, { tiefe: 188, traufhoehe: 6.4 });
  assert.equal(v?.v.code, '022.03.001.01005'); assert.match(v!.grund, /Traufhöhe 6,4 m → TH≤12m/);
  assert.equal(varianteVorschlag(y, { tiefe: 188, traufhoehe: 14 })?.v.code, '022.03.001.01001', 'über 12 m: ohne TH≤12m');
  // wirksam: größte nötige Tiefe der Fenster; von Hand gewählt bleibt
  const art = { k: 'fbi', titel: 'Fensterbank innen', mehr: 'Innenfensterbänke', eh: 'm' as const, ausf: [x] };
  assert.equal(wirksam(art, x, [{ werte: { wand: 24 } }, { werte: { wand: 69 } }]).code, '014.01.001.02003', 'die dickste Wand zählt');
  assert.equal(wirksam(art, { ...x, hand: true }, [{ werte: { wand: 24 } }]).code, fbi[3]!.code);
  // Traufhöhe: Geschosse ab EG, ausgebautes Dach (über der Geschosszahl) zählt nicht
  assert.equal(traufhoehe([{ ebene: -1, hoehe: 2.6 }, { ebene: 0, hoehe: 2.9 }, { ebene: 1, hoehe: 2.9 }, { ebene: 2, hoehe: 2.7 }], 2), 5.8);
  assert.equal(traufhoehe([], 2), null);
});

test('Fensterbau: Maßzahlen stehen nie über einer Nachbar-Maßlinie und sind als Maßziel änderbar (Wunsch 07.12.2026)', () => {
  for (const [k, typ] of [['3x1', 'fenster'], ['ober', 'fenster'], ['ein', 'fenster'], ['1x2', 'fenster']] as const) {
    const v = VORLAGEN.find((x) => x.k === k) ?? VORLAGEN[0]!;
    const z = zeichne({ typ, form: 'rechteck', feld: v.bau(typ, 1480) }, 1230, 1480, 420, 380, true);
    const ketten = z.linien.filter((l) => l.sw === 0.8);
    const senk = ketten.filter((l) => l.x1 === l.x2).map((l) => l.x1), waag = ketten.filter((l) => l.y1 === l.y2).map((l) => l.y1);
    for (const t of z.texte.filter((x) => x.mass)) {
      if (t.drehen) assert.ok(senk.every((x) => x < t.x - 13 || x > t.x), `${k}: senkrechte Zahl ${t.t} bei x=${t.x} liegt über einer Linie (${senk})`);
      else assert.ok(waag.every((y) => y < t.y - 12 || y > t.y), `${k}: waagerechte Zahl ${t.t} bei y=${t.y} liegt über einer Linie (${waag})`);
    }
    assert.ok(z.texte.some((t) => t.mass?.art === 'b' && t.t === '1.230') && z.texte.some((t) => t.mass?.art === 'h'), 'Gesamtmaße änderbar');
    assert.ok(z.texte.every((t) => t.drehen === '' || t.x < z.breite) && z.texte.every((t) => t.y < z.hoehe), 'alles im Bild');
  }
  const auf: Aufbau = { typ: 'fenster', form: 'rechteck', feld: VORLAGEN.find((x) => x.k === 'ober')!.bau('fenster', 1480) };
  const z = zeichne(auf, 1230, 1480, 420, 380, true);
  const teil = z.texte.filter((t) => t.mass?.art === 'teil');
  assert.equal(teil.length, 2, 'zwei Teilungsmaße');
  const m = teil[0]!.mass as { art: 'teil'; mm: number; teilung: string; i: number; rand: number; laenge: number };
  const n = feldMass(auf, m.teilung, m.i, 600 - m.rand, m.laenge);
  const z2 = zeichne(n, 1230, 1480, 420, 380, true);
  assert.equal(z2.texte.filter((t) => t.mass?.art === 'teil')[0]!.t, '600', 'eingetipptes Kettenmaß kommt so wieder heraus');
});

test('Fensterbau: Stulp-Linie und Pfostenfläche bleiben im Umriss – Dreieck, Schräg, Rund (09.12.2026)', async () => {
  const { zeichne, VORLAGEN } = await import('../src/module/ava/fensterbau');
  const feld = (k: string) => VORLAGEN.find((v) => v.k === k)!.bau('fenster', 1200);
  for (const form of ['dreieck', 'schraeg', 'rund'] as const) for (const k of ['stulp', '2x1', '3x1']) {
    const v = VORLAGEN.find((x) => x.k === k); if (!v) continue;
    const z = zeichne({ typ: 'fenster', form, feld: feld(k) }, 1200, 1200, 400, 400);
    // der innere Umriss als Pfad „M x y L x y …“ – die y-Werte oben/unten je x: eine senkrechte Linie in der Mitte darf nicht darüber hinaus
    const pkt = [...z.innen.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const oben = Math.min(...pkt.map((p) => p[1])), unten = Math.max(...pkt.map((p) => p[1]));
    for (const l of z.linien.filter((x) => x.x1 === x.x2 && x.sw >= 1.4)) {
      // an der Stelle x: wie weit reicht der Umriss? (Dreieck/Schräg: oben schräg; Rund: oben und unten)
      const xs = pkt.map((p, i) => [p, pkt[(i + 1) % pkt.length]!] as const).flatMap(([p, q]) => ((p[0] - l.x1) * (q[0] - l.x1) <= 0 && p[0] !== q[0] ? [p[1] + (q[1] - p[1]) * (l.x1 - p[0]) / (q[0] - p[0])] : []));
      const lo = Math.min(...xs), hi = Math.max(...xs);
      assert.ok(Math.min(l.y1, l.y2) >= lo - 1 && Math.max(l.y1, l.y2) <= hi + 1 && lo >= oben - 1 && hi <= unten + 1, `${form}/${k}: Stulp ${l.y1}–${l.y2} im Umriss ${lo}–${hi}`);
    }
    for (const r of z.pfosten) {
      const cx = r.x + r.w / 2, xs = pkt.map((p, i) => [p, pkt[(i + 1) % pkt.length]!] as const).flatMap(([p, q]) => ((p[0] - cx) * (q[0] - cx) <= 0 && p[0] !== q[0] ? [p[1] + (q[1] - p[1]) * (cx - p[0]) / (q[0] - p[0])] : []));
      if (r.richtung === 'v' && xs.length) assert.ok(r.y >= Math.min(...xs) - 1 && r.y + r.h <= Math.max(...xs) + 1, `${form}/${k}: Pfosten ${r.y}–${r.y + r.h} im Umriss ${Math.min(...xs)}–${Math.max(...xs)}`);
    }
  }
});

test('Hebeschiebetür: die Öffnungsschemata der Hersteller (A, C, K, G-A, D, F), Flügel vor dem festen Feld', () => {
  const v = vorlagenFuer('hst'), arten = (k: string) => blaetter(v.find((x) => x.k === k)!.bau('hst', 2300)).map((b) => b.art);
  assert.deepEqual(arten('2x1'), ['hs_r', 'fest'], 'A symmetrisch');
  assert.deepEqual(arten('hs_a_3'), ['hs_r', 'fest', 'fest'], 'A dreiteilig');
  assert.deepEqual(arten('hs_c'), ['fest', 'hs_l', 'hs_r', 'fest'], 'C: Mitte öffnet nach außen');
  assert.deepEqual(arten('hs_k'), ['hs_r', 'fest', 'fest', 'hs_l'], 'K: außen öffnet nach innen');
  assert.deepEqual(arten('hs_ga'), ['fest', 'hs_l', 'fest'], 'G-A');
  assert.deepEqual(arten('hs_d'), ['hs_l'], 'D: in die Wandtasche');
  assert.deepEqual(arten('hs_f'), ['hs_l', 'hs_r'], 'F: zwei Flügel in die Wandtaschen');
  assert.ok(!v.some((x) => x.k === 'stulp' || x.k.startsWith('bock')), 'keine Dreh-Kipp-Vorlagen bei der Hebeschiebetür');
  assert.deepEqual(blaetter(vorlagenFuer('schiebe').find((x) => x.k === '2x1')!.bau('schiebe', 1400)).map((b) => b.art), ['s_r', 'fest']);
});

test('Haustür: das Türblatt wird gezeichnet, wie es in der Liste steht – nur „Alu-Rahmen mit Füllung“ mit Flügelrahmen (14.12.2026)', async () => {
  const { aufbauVon, zeichne } = await import('../src/module/ava/fensterbau');
  const flaechen = (blatt: string) => { const a = aufbauVon({ art: 'Haustür', b: 1100, h: 2200, ...(blatt ? { blatt } : {}) }); return zeichne(a, 1100, 2200, 200, 400).flaechen.map((f) => `${f.fill} ${f.d}`); };
  const mit = flaechen('Alu-Rahmen mit Füllung'), ueber = flaechen('flügelüberdeckende Füllung'), holz = flaechen('Holz massiv'), glas = flaechen('Ganzglas ESG');
  assert.deepEqual(flaechen(''), mit, 'ohne Angabe wie bisher: mit Flügelrahmen');
  assert.notDeepEqual(ueber, mit, 'überdeckende Füllung: das Blatt füllt den Flügel (ohne Rahmen)');
  const blattFl = (x: string[]) => x.find((f) => f.startsWith('#ecebe6'))!.split(' ').slice(1).join(' '), weiss = (x: string[]) => x.find((f) => f.startsWith('#ffffff'))!.split(' ').slice(1).join(' ');
  assert.equal(blattFl(ueber), weiss(ueber), 'überdeckend: Blatt so groß wie der Flügel'); assert.notEqual(blattFl(mit), weiss(mit), 'mit Rahmen: Blatt kleiner als der Flügel');
  assert.ok(holz.some((f) => f.startsWith('#e4d3ae')), 'Holz massiv: Holzton'); assert.ok(glas.some((f) => f.startsWith('#dff1f8')) && !glas.some((f) => f.startsWith('#ecebe6')), 'Ganzglas ESG: Glas statt Türblatt');
  assert.equal(aufbauVon({ art: 'Haustür', aufbau: JSON.stringify({ ...aufbauVon({ art: 'Haustür' }), blatt: 'Holz massiv' }) }).blatt, undefined, 'gespeichertes „blatt“ zählt nicht – nur die Liste');
});

test('Haustür: Klingel zeichnet Taster an der Briefkastenanlage und steht „in die Briefkastenanlage eingebaut“ im Text (14.12.2026)', async () => {
  const { aufbauVon, zeichne } = await import('../src/module/ava/fensterbau'), { tuerbauZeilen } = await import('../src/module/ava/tuerbau');
  const aufbau = JSON.stringify({ typ: 'haustuer', form: 'rechteck', feld: { id: 't', t: 'v', teile: [{ g: 400, k: { id: 's', art: 'fest', fuell: 'brief', bk: 3 } }, { g: 1000, k: { id: 'd', art: 'tuer_l' } }] } });
  const w = (klingel?: string) => ({ art: 'Haustür', b: 1500, h: 2200, aufbau, ...(klingel ? { tuerbau: JSON.stringify({ klingel }) } : {}) });
  const n = (x: Record<string, unknown>) => zeichne(aufbauVon(x), 1500, 2200, 260, 400).flaechen.length;
  assert.equal(n(w('tableau')) - n(w()), 3, 'je Brieffach ein Taster');
  assert.match(tuerbauZeilen(w('tableau')).join('\n'), /Klingeltableau mit 3 Tastern und Namensschildern, in die Briefkastenanlage eingebaut/);
  assert.equal(JSON.parse(aufbau).klingel, undefined);
});

test('Haustür ohne Briefkastenanlage: Klingel als Taster im Rahmen neben dem Türblatt (Entscheidung 14.12.2026)', async () => {
  const { aufbauVon, zeichne } = await import('../src/module/ava/fensterbau');
  const aufbau = JSON.stringify({ typ: 'haustuer', form: 'rechteck', feld: { id: 'd', art: 'tuer_l' } });
  const n = (klingel?: string) => zeichne(aufbauVon({ art: 'Haustür', b: 1100, h: 2200, aufbau, ...(klingel ? { tuerbau: JSON.stringify({ klingel }) } : {}) }), 1100, 2200, 260, 400).flaechen.length;
  assert.equal(n('taster') - n(), 1, 'ein Taster');
});

test('Türbauer: jedes Zubehör ist ein zulässiger Wert der Ausstattung (14.12.2026: Magnet- und Bürstendichtung fehlten)', async () => {
  const { ZUBEHOER } = await import('../src/module/ava/tuerbau'), { AUSSTATTUNG } = await import('../src/module/ava/tueren');
  const erlaubt = new Set(AUSSTATTUNG.map((a) => a.wert));
  for (const k of [...ZUBEHOER.innen, ...ZUBEHOER.aussen]) assert.ok(erlaubt.has(k), `${k} fehlt in AUSSTATTUNG`);
});

test('Türbauer: Maße der Kette anklickbar (data-mass) und eingetippt – Gesamtmaß, Seitenteil, Oberlicht, Tür dazwischen (17.12.2026)', async () => {
  const tb = await import('../src/module/ava/tuerbau');
  const w = { art: 'Innentür', b: 2100, h: 2500, tuerbau: JSON.stringify({ seitenteil: 'rechts', stB: 800, oberlicht: true, olH: 400 }) };
  const svg = tb.tuerSvg(w);
  const masse = [...svg.matchAll(/data-mass="(\w+)" data-mm="(\d+)"/g)].map((m) => `${m[1]}=${m[2]}`);
  assert.deepEqual(masse, ['tuerB=1300', 'stB=800', 'b=2100', 'olH=400', 'tuerH=2100', 'h=2500']);
  assert.deepEqual(tb.kettenMass(w, 'b', 2200), { b: 2200 });
  assert.deepEqual(tb.kettenMass(w, 'tuerB', 1000), { b: 1800 }, 'Tür schmaler: Seitenteil bleibt, Gesamtbreite folgt');
  assert.deepEqual(tb.kettenMass(w, 'tuerH', 2000), { h: 2400 }, 'Tür niedriger: Oberlicht bleibt');
  assert.equal(tb.tuerbauVon({ ...w, ...tb.kettenMass(w, 'stB', 600) }).stB, 600);
  assert.equal(tb.tuerbauVon({ ...w, ...tb.kettenMass(w, 'olH', 300) }).olH, 300);
});
