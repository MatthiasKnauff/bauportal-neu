// Wärmeschutz: Regeln (Anlage 7, Soll, Stufen, Fassung), Rechenmodell aus den Aufbau-Schichten und der Nachweis je Bauteil.
import { huelleAus, huellflaeche, unbeheizt } from '../src/module/waermeschutz/huelle';
import { altZeilen, bauteilZu, schonDa } from '../src/module/waermeschutz/altnachweis';
import { artVon, grenztAn } from '../src/module/waermeschutz/huelle';
import { TYPEN } from '../src/module/waermeschutz/regeln';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fassung, hoechstwert, massnahmen, rechenmodell, stufe, typVonArt } from '../src/module/waermeschutz/regeln';
import { zehnProzent, zeilen, type Daten } from '../src/module/waermeschutz/nachweis';
import type { Werte } from '../src/kern/modell';
import { neuesBauteil } from '../src/module/waermeschutz/beipackzettel';
import { DRUCKQUELLEN as WS_DRUCK, vomGebaeude } from '../src/module/waermeschutz/nachweis';

test('Wärmeschutz: Höchstwerte nach Anlage 7 und anderen Maßstäben, fünf Stufen, Fassung nach Antragsdatum', () => {
  assert.equal(hoechstwert({ typ: 'wand', massnahme: '1b' }, 'gm7', '19'), 0.24);
  assert.equal(hoechstwert({ typ: 'wand', massnahme: '1b' }, 'gm7', '12'), 0.35);
  assert.equal(hoechstwert({ typ: 'bodenplatte', massnahme: '6a', zone: '12' }, 'gm7', '19'), null, 'bei 12–19 °C keine Anforderung');
  assert.equal(hoechstwert({ typ: 'wand', massnahme: '' }, 'gm7', '19'), null);
  assert.equal(hoechstwert({ typ: 'steildach' }, 'beg', '19'), 0.14);
  assert.equal(hoechstwert({ typ: 'wand' }, 'eh55', '19'), 0.2);
  assert.deepEqual(massnahmen('ogd').map((m) => m.nr), ['5a', '5b', '5c']);
  assert.deepEqual([0.19, 0.24, 0.26, 0.3, 0.4].map((u) => stufe(u, 0.24)!.zeichen), ['✓✓', '✓', '⚠', '✗', '✗✗']);
  assert.equal(fassung('2026-07-28', '', '2026-12-03').kurz, 'GEG 2024');
  assert.equal(fassung('', '2026-08-01', '2026-12-03').kurz, 'GModG');
  assert.match(fassung('', '', '2026-12-03').text, /heute/);
  assert.deepEqual(neuesBauteil([{ werte: { kurz: 'AW 1' } }], 'wand'), { typ: 'wand', kurz: 'AW 2', massnahme: '1a' });
  assert.equal(neuesBauteil([{ werte: { kurz: 'AW 2' } }], 'wand').kurz, 'AW 3', 'AW 1 ist gelöscht: AW 2 gibt es nur einmal');
  assert.equal(neuesBauteil([], 'steildach', true).massnahme, '', 'Neubau: keine Maßnahme');
  assert.equal(typVonArt('dach'), 'steildach');
});

test('Wärmeschutz: Aufbau außen → innen wird innen → außen gerechnet, Baustoff und λ von Hand, Nachweis je Bauteil', () => {
  const bs: Record<string, Werte> = { mw: { name: 'Mineralwolle 035', lambda: 0.035, rho: 30, mu: 1, c: 1030 }, ks: { name: 'Kalksandstein', lambda: 0.99, rho: 1800, mu: 15, c: 1000 },
    putz: { name: 'Kalkgipsputz', lambda: 0.7, rho: 1400, mu: 10, c: 1000 } };
  // wie im Plan: außen Dämmung, dann KS, innen Putz
  const schichten: Werte[] = [{ reihe: 1, dicke: 16, baustoff: 'mw' }, { reihe: 2, dicke: 17.5, baustoff: 'ks' }, { reihe: 3, dicke: 1.5, baustoff: 'putz', lambda: 0.51 }];
  const b = rechenmodell('wand', schichten, (id) => bs[String(id)]);
  assert.deepEqual(b.schichten.map((s) => s.stoff.name), ['Kalkgipsputz', 'Kalksandstein', 'Mineralwolle 035'], 'innen zuerst');
  assert.equal(b.schichten[0]!.stoff.lambda, 0.51, 'λ von Hand geht vor');
  assert.equal(rechenmodell('kellerdecke', schichten, (id) => bs[String(id)]).schichten[0]!.stoff.name, 'Mineralwolle 035', 'Kellerdecke: oben ist innen');
  const d: Daten = { bauteile: [{ id: 'b1', werte: { kurz: 'AW 1', name: 'Außenwand', typ: 'wand', massnahme: '1b', aufbau: 'a1' } }, { id: 'b2', werte: { kurz: 'F 1', typ: 'fenster', massnahme: '2a', uw: 1.4 } }, { id: 'b3', werte: { kurz: 'F 2', typ: 'fenster', massnahme: '2a', aufbau: 'a2' } }],
    schichten: () => schichten, baustoff: (id) => bs[String(id)], modellFlaeche: () => 120, aufbauName: () => 'WDVS', aufbauU: (a) => (a === 'a2' ? 0.95 : null) };
  const z = zeilen({ zone: '19' }, d);
  const aw = z.find((x) => x.id === 'b1')!;
  assert.equal(Math.round(aw.u! * 1000) / 1000, 0.202);   // 1 / (0,13 + 0,029 + 0,177 + 4,571 + 0,04)
  assert.equal(aw.ok, true); assert.equal(aw.flaeche, 120); assert.equal(aw.flaecheAusModell, true);
  assert.equal(aw.r!.glaser.tauwasser, false); assert.ok(aw.r!.frsi > 0.9);
  const f = z.find((x) => x.id === 'b2')!;
  assert.equal(f.u, 1.4); assert.equal(f.umax, 1.3); assert.equal(f.ok, false); assert.equal(f.stufe!.zeichen, '⚠');
  assert.deepEqual([z.find((x) => x.id === 'b3')!.u, z.find((x) => x.id === 'b3')!.ok], [0.95, true], 'ohne Datenblatt gilt der U-Wert, den der Aufbau im Gebäudemodell trägt');
  assert.deepEqual(zehnProzent(z, { flaeche_aw: 1000 }), { geaendert: 120, gesamt: 1000, anteil: 0.12, gilt: true });
  const ohne = zeilen({}, { ...d, baustoff: () => undefined });
  assert.deepEqual(ohne[0]!.fehlt.length, 2, 'ohne Baustoff fehlt λ'); assert.equal(ohne[0]!.u, null);
});

test('Wärmeschutz: „fehlt: x cm“ – die Dämmschicht (kleinstes λ) wird so viel dicker, dass U das Soll erreicht (17.12.2026)', async () => {
  const { daemmungFehlt } = await import('../src/module/waermeschutz/regeln');
  const { berechne } = await import('../src/module/waermeschutz/physik');
  const st = (name: string, lambda: number) => ({ name, lambda, rho: 1000, mu: 10, c: 1000 });
  const b = (d: number) => ({ typ: 'wand', schichten: [{ stoff: st('Putz', 0.7), d: 0.015 }, { stoff: st('KS', 0.99), d: 0.175 }, { stoff: st('EPS 035', 0.035), d }, { stoff: st('Putz', 0.7), d: 0.008 }] });
  const u = (d: number) => berechne(b(d) as never).u.u;
  const f = daemmungFehlt(b(0.06) as never, u(0.06), 0.24)!;
  assert.equal(f.index, 2); assert.equal(f.name, 'EPS 035');
  assert.ok(u(0.06 + f.cm / 100) <= 0.24 && u(0.06 + (f.cm - 0.5) / 100) > 0.24, `${f.cm} cm reichen, 0,5 cm weniger nicht`);
  assert.equal(daemmungFehlt(b(0.16) as never, u(0.16), 0.24), null, 'Soll erreicht: nichts');
});

test('Wärmeschutz: Dach am Gebäude mit Flachdach wird ein Flachdach, sonst Steildach (19.12.2026)', () => {
  assert.equal(typVonArt('dach', 'flach'), 'flachdach');
  assert.equal(typVonArt('dach', 'sattel'), 'steildach');
  assert.equal(typVonArt('dach'), 'steildach');
});

test('Hülle des Gebäudemodells im Nachweis (Entscheidungen vom 25.12.2026): woran es grenzt, welche Maßnahme, was dazugehört', () => {
  const S: Record<string, Werte[]> = { alt: [{ material: 'Ziegel', dicke: 36.5 }], wdvs: [{ material: 'EPS', dicke: 16 }, { material: 'Ziegel', dicke: 36.5 }], neu: [{ material: 'Porenbeton', dicke: 36.5 }], decke: [{ material: 'StB', dicke: 20 }] };
  const b = (id: string, w: Werte) => ({ id, werte: { einheit: 'm2', menge: 10, ...w } as Werte }), bauteile = [b('w0', { art: 'aussenwand', aufbau: 'alt', zustand: 'bestand' }), b('w1', { art: 'aussenwand', aufbau: 'wdvs' }), b('g', { art: 'aussenwand', aufbau: 'wdvs', kennung: 'gw:wand.giebel:ziel' }),
    b('w2', { art: 'aussenwand', aufbau: 'neu' }), b('w3', { art: 'aussenwand', aufbau: 'neu', grenzt_an: 'nachbar' }), b('i', { art: 'innenwand', aufbau: 'neu' }), b('d', { art: 'decke', aufbau: 'decke' }), b('k', { art: 'decke', aufbau: 'decke', grenzt_an: 'keller' }), b('bp', { art: 'bodenplatte' }), b('weg', { art: 'aussenwand', aufbau: 'alt', zustand: 'abbruch' })];
  const huelle = (zustand: 'ziel' | 'bestand') => huelleAus({ bauteile, ersetzt: [{ werte: { von: 'w0', nach: 'w1' } }], aufbau: (id) => (S[id] ? { id, werte: { name: id } } : undefined), schichten: (id) => S[id] ?? [], zustand });
  const h = huelle('ziel');
  assert.deepEqual(h.zeilen.map((z) => [z.aufbau, z.typ, z.massnahme, z.an, z.abgeleitet, z.teile.join()]), [['wdvs', 'wand', '1b', 'aussenluft', true, 'w1'], ['neu', 'wand', '1a', 'aussenluft', true, 'w2'], ['decke', 'kellerdecke', '6a', 'keller', false, 'k']]);
  assert.deepEqual([h.fragen.map((x) => x.id), h.ohneAufbau.map((x) => x.id)], [['d'], ['bp']]);
  assert.deepEqual(huelle('bestand').zeilen.map((z) => [z.aufbau, z.massnahme, z.teile.join()]), [['alt', '', 'w0,weg']]);
  // die Fläche zählt den Giebel am kalten Dachraum und die Wand zum Nachbarn nicht
  assert.deepEqual([huellflaeche(bauteile.filter((x) => x.werte.aufbau === 'wdvs'), h.zeilen[0]!.kennung, 'ziel'), huellflaeche(bauteile.filter((x) => x.werte.aufbau === 'neu'), h.zeilen[1]!.kennung, 'ziel')], [10, 10]);
});

test('Hülle: Was unbeheizt ist, gehört nicht dazu – Kellerwände, Bodenplatte und Kellerfenster unter der Kellerdecke, das Dach über dem kalten Dachraum (26.12.2026)', () => {
  const b = (id: string, w: Werte) => ({ id, werte: { einheit: 'm2', menge: 10, zustand: 'bestand', aufbau: 'a', ...w } as Werte }), G = [['kg', 'KG', -1], ['eg', 'EG', 0], ['og', 'OG', 1], ['dg', 'DG', 2]].map(([id, name, ebene]) => ({ id: String(id), werte: { name, ebene, gebaeude: 'h' } as Werte }));
  const wand = (g: string) => b('w' + g, { art: 'aussenwand', geschoss: g }), rest = [wand('kg'), wand('eg'), b('bp', { art: 'bodenplatte', geschoss: 'kg' }), b('fk', { art: 'fenster', lage: 'aussen', geschoss: 'kg' }), b('da', { art: 'dach', geschoss: 'dg' }), b('gd', { art: 'dach', kennung: 'gw:dach:bestand', grenzt_an: 'aussenluft' })];
  const teile = (bauteile: ReturnType<typeof b>[]) => huelleAus({ bauteile, geschosse: G, ersetzt: [], aufbau: (id) => ({ id, werte: { name: id } }), schichten: () => [], zustand: 'bestand' }).zeilen.flatMap((z) => z.teile).sort();
  // niemand hat gesagt, was unbeheizt ist: alles zählt
  assert.deepEqual(teile(rest), ['bp', 'da', 'fk', 'gd', 'weg', 'wkg']);
  const kd = b('kd', { art: 'decke', geschoss: 'kg', grenzt_an: 'keller', kennung: 'gw:kellerdecke:bestand' }), od = b('od', { art: 'decke', geschoss: 'og', grenzt_an: 'dachraum', kennung: 'gw:decke_oben:bestand' });
  assert.deepEqual(teile([...rest, kd, od]), ['kd', 'od', 'weg']);
  // im Keller ausdrücklich gesagt: zählt; die Decke des Plans an derselben Grenze ist dieselbe wie die geführte
  assert.deepEqual(teile([...rest, kd, od, b('wk', { art: 'aussenwand', geschoss: 'kg', grenzt_an: 'erdreich' }), b('pd', { art: 'decke', geschoss: 'eg', grenzt_an: 'keller' })]), ['kd', 'od', 'weg', 'wk']);
  // eine Datei hängt die Decke an das Geschoss darüber: Das Erdgeschoss wird dadurch nicht kalt
  assert.deepEqual(teile([...rest, b('pd', { art: 'decke', geschoss: 'eg', grenzt_an: 'keller' })]), ['da', 'gd', 'pd', 'weg']);
  assert.equal(huellflaeche([wand('kg'), wand('eg')], 'huelle:a:wand', 'bestand', unbeheizt([kd], G, 'bestand')), 10);
});

test('Wärmeschutz: Gebäudeart, Baujahr und Gebäudeklasse kommen aus Gebäudemodell und Projekt, solange am Nachweis nichts steht (26.12.2026)', () => {
  const Z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as Werte }), b = [Z('b', { projekt: 'p', stufe: 'B', quelle: 'Bauakte' })], g = Z('g', { version: 'm', nutzung: 'mfh' });
  const jahr = (w: object) => [Z('j', { gebaeude: 'g', eigenschaft: 'baujahr', zustand: 'bestand', beleg: 'b', ...w })];
  assert.deepEqual(vomGebaeude({ projekt: { gebaeudeklasse: '3' }, gebaeude: [g], angaben: jahr({ zahl: 1962 }), belege: b }), { gebaeudeklasse: '3', nutzung: 'Mehrfamilienhaus', baujahr: '1962' });
  assert.equal(vomGebaeude({ gebaeude: [g], angaben: jahr({ wort: '1958–1968' }), belege: b }).baujahr, '1958–1968');
  assert.deepEqual(vomGebaeude({ gebaeude: [g, Z('g2', { nutzung: 'buero' })], angaben: jahr({ zahl: 1962 }), belege: b }), { gebaeudeklasse: '', nutzung: '', baujahr: '' }, 'zwei Gebäude: nichts geraten');
  const da: Record<string, ReturnType<typeof Z>[]> = { ws_bauteil: [Z('w', { version: 'n', aufbau: 'a', typ: 'wand', name: 'AW' })], aufbau: [Z('a', { version: 'm', name: 'Wand' })], gebaeude: [g], angabe: jahr({ zahl: 1962 }), beleg: b, projekt: [Z('p', { gebaeudeklasse: '3' })] };
  const hole = (o: string, f: string, w: string) => (da[o] ?? []).filter((x) => (f === 'id' ? x.id : x.werte[f]) === w), blatt = (n: object) => WS_DRUCK['waermeschutz.deckblatt']!.tabellen!(hole as never, { id: 'n1', werte: { projekt: 'p', version: 'n', ...n } } as never)[0]!.zeilen.map((x) => x.zellen.join(': '));
  assert.ok(['Nutzung: Mehrfamilienhaus', 'Gebäudeklasse: 3', 'Baujahr: 1962'].every((x) => blatt({}).includes(x))); assert.ok(blatt({ baujahr: 1970 }).includes('Baujahr: 1970'), 'was am Nachweis steht, geht vor');
});

test('Wärmeschutz: Zeigt die Planung an derselben Wand eine Dämmung, ist es eine Maßnahme – die Wand steht im Modell weiter als Bestand (26.12.2026)', () => {
  const Z = (id: string, werte: object) => ({ id, werte: werte as Werte }), wand = Z('w', { art: 'aussenwand', zustand: 'bestand', aufbau: 'neu', menge: 20, einheit: 'm2' }), S: Record<string, Werte[]> = { alt: [{ material: 'Kalksandstein', dicke: 24 }], neu: [{ material: 'EPS', dicke: 16 }, { material: 'Kalksandstein', dicke: 24 }] };
  const h = (heute?: Map<string, string>) => huelleAus({ bauteile: [wand], ersetzt: [], ...(heute ? { heute } : {}), aufbau: (id) => Z(id, { name: id }), schichten: (id) => S[id]!, zustand: 'ziel' }).zeilen.map((x) => [x.aufbau, x.massnahme]);
  assert.deepEqual([h(new Map([['w', 'alt']])), h(new Map([['w', 'neu']])), h()], [[['neu', '1b']], [['neu', '']], [['neu', '']]]);
});

test('Früherer Nachweis ins Gebäudemodell: Aus jeder Art wird ein Bauteil, das im Nachweis wieder dieselbe Art ist; gefragt wird nur nach dem, was dort fehlt', () => {
  for (const { wert } of TYPEN) { const b = bauteilZu(wert), g = grenztAn(b); assert.ok(g && g !== 'frage' && !g.abgeleitet, wert); assert.equal(artVon(b, g.an, wert === 'flachdach' ? 'flach' : ''), wert); }
  const z = (id: string, werte: Werte) => ({ id, werte }), auf = new Map([['a', z('a', {})], ['b', z('b', {})], ['kopie', z('kopie', { ursprung: 'a' })]]);
  const l = [z('1', { typ: 'wand', aufbau: 'a', kennung: 'altdb:wsbauteil:1:x' }), z('2', { typ: 'wand', aufbau: 'b' }), z('3', { typ: 'fenster', uw: 1.3 }), z('4', { typ: 'fenster' }), z('5', { typ: 'wand', aufbau: 'a', kennung: 'huelle:a:wand' }), z('6', { typ: 'wand', aufbau: 'kopie' })];
  const offen = (eingereicht: boolean) => altZeilen(l, { aufbau: (id) => auf.get(id), benutzt: (id) => id === 'b', eingereicht }).map((x) => x.id);
  assert.deepEqual([offen(false), offen(true)], [['1', '3'], ['1']]);
  assert.deepEqual([schonDa('wand', [z('w', { art: 'aussenwand' })]), schonDa('erdwand', [z('w', { art: 'aussenwand', grenzt_an: 'aussenluft' })]), schonDa('kellerdecke', [])], [1, 0, 0]);
});

test('Tauwasser nach DIN 4108-3:2018: feste Drücke im Sommer, Oberfläche innen, an Erdreich nicht', async () => {
  const { glaser } = await import('../src/module/waermeschutz/physik');
  const { tauwasserKurz, tauwasserText } = await import('../src/module/waermeschutz/nachweis');
  const st = (name: string, lambda: number, mu: number) => ({ name, lambda, rho: 1000, mu, c: 1000 });
  const kern = [{ stoff: st('Putz', 0.7, 10), d: 0.015 }, { stoff: st('KS', 0.99, 15), d: 0.175 }, { stoff: st('MW', 0.035, 1), d: 0.12 }, { stoff: st('Verblender', 0.96, 50), d: 0.115 }];
  const g = glaser({ typ: 'wand', schichten: kern });
  assert.ok(g.tauwasser && g.trocknet && Math.abs(g.mc - 0.362) < 0.001, String(g.mc));   // (1168 − 437) / 2,895 − (437 − 321) / 5,75
  // von der Tauwasserebene vor dem Verblender: nach innen sd 2,895 m, nach außen 5,75 m – 500 Pa Gefälle, 90 Tage
  assert.ok(Math.abs(g.mev - 2e-10 * 500 * (1 / 2.895 + 1 / 5.75) * 90 * 86400) < 0.002, String(g.mev));
  assert.ok(glaser({ typ: 'flachdach', schichten: kern }).mev > 1.5 * g.mev, 'Dach: 800 Pa Gefälle');
  const alt = glaser({ typ: 'wand', schichten: [{ stoff: st('Sandstein', 2.3, 40), d: 0.3 }] });
  assert.deepEqual([alt.oberflaeche, tauwasserKurz(alt)], [true, 'Oberfläche']);
  assert.equal(tauwasserText(glaser({ typ: 'bodenplatte', schichten: kern })), 'an Erdreich nicht zu rechnen');
});
