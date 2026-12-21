// Schichten aus dem Baukasten bekommen Dicke und Baustoff aus dem Optionstext (Wunsch 21.12.2026: „Sauberkeitsschicht C12/15, 5 cm“ ohne Dicke, λ, Baustoff)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dickeAus, schichtAngaben } from '../src/module/gebaeudemodell/schichtangaben';
import { ausVorlage, vorlageLesen, standardWahl } from '../src/module/gebaeudemodell/baukasten';

test('Dicke aus dem Optionstext: cm und mm, keine Bereiche, keine Flächenangaben', () => {
  assert.equal(dickeAus('Sauberkeitsschicht C12/15, 5 cm'), 5);
  assert.equal(dickeAus('WU-Bodenplatte C30/37, d = 30 cm, komplett'), 30);
  assert.equal(dickeAus('Mauerwerk KS 17,5 cm'), 17.5);
  assert.equal(dickeAus('Trittschalldämmung 30 mm'), 3);
  assert.equal(dickeAus('XPS 10–16 cm'), null);
  assert.equal(dickeAus('Arbeitsfugen beschichtetes Fugenblech, 0,4 m je m²'), null);
  assert.equal(dickeAus('KG-Rohr PVC-U SN 4, DN 125'), null);
});

test('Baustoff nach Stichworten – nur für Schichten, die man zeichnet', () => {
  assert.deepEqual(schichtAngaben('Unterlage', 'Sauberkeitsschicht C12/15, 5 cm'), { dicke: 5, baustoff: 'bs-beton_normal' });
  assert.deepEqual(schichtAngaben('WU-Platte', 'WU-Bodenplatte C30/37, d = 30 cm, komplett'), { dicke: 30, baustoff: 'bs-beton_stb1' });
  assert.deepEqual(schichtAngaben('Dämmung unter Platte', 'XPS 10 cm lastabtragend'), { dicke: 10, baustoff: 'bs-xps_035' });
  assert.equal(schichtAngaben('Putz innen', 'Gipsputz Q2, 15 mm').baustoff, 'bs-putz_kalkgips');
  assert.equal(schichtAngaben('Estrich', 'Zementestrich CT-C25-F4, 6,5 cm').dicke, 6.5);
  assert.equal(schichtAngaben('Wand', 'Kalksandstein KS 20-2,0, 17,5 cm').baustoff, 'bs-ks_1800');
  // keine Zeichenschicht: nichts
  assert.deepEqual(schichtAngaben('Fugen', 'Arbeitsfugen beschichtetes Fugenblech, 0,4 m je m²'), { dicke: null, baustoff: null });
  assert.deepEqual(schichtAngaben('Rohr', 'KG-Rohr PVC-U SN 4, DN 125'), { dicke: null, baustoff: null });
});

test('ausVorlage: Dicke und Baustoff an den Schichten, Baustoff nur, wenn der Katalog ihn hat', () => {
  const v = { code: '322.05', name: 'Bodenplatte Keller WU', einheit: 'm²', aufbau: JSON.stringify({ fest: [], schichten: [
    { name: 'Unterlage', optionen: [{ k: 'SKS 5', t: 'Sauberkeitsschicht C12/15, 5 cm', teile: [['013.01.001.01001', 1]], std: true }] },
    { name: 'WU-Platte', optionen: [{ k: 'WU 30 cm', t: 'WU-Bodenplatte C30/37, d = 30 cm, komplett', teile: [['013.09.001.04001', 1]], std: true }] },
    { name: 'Fugen', optionen: [{ k: 'Fugenblech', t: 'Arbeitsfugen beschichtetes Fugenblech, 0,4 m je m²', teile: [['013.09.002.01001', 0.4]], std: true }] }] }) };
  const d = vorlageLesen(v.aufbau), ids: Record<string, string> = { 'bs-beton_normal': 'id-beton' };
  const { schichten } = ausVorlage(v, d, standardWahl(d), (k) => ids[k] ?? null);
  assert.equal(schichten.length, 3);
  assert.deepEqual([schichten[0]!.dicke, schichten[0]!.baustoff], [5, 'id-beton']);
  assert.deepEqual([schichten[1]!.dicke, schichten[1]!.baustoff], [30, undefined]);   // Stahlbeton nicht im Katalog: nur die Dicke
  assert.deepEqual([schichten[2]!.dicke, schichten[2]!.baustoff], [undefined, undefined]);
});

test('Baustoff: es gilt, was zuerst im Text steht', () => {
  assert.equal(schichtAngaben('Innenseite', 'Gipsputz 10 mm Q2, Dispersionsanstrich').baustoff, 'bs-putz_kalkgips');
  assert.equal(schichtAngaben('Innenseite', 'Haftbrücke, Gipsputz 10 mm, Dispersionsanstrich').baustoff, 'bs-putz_kalkgips');
  assert.equal(schichtAngaben('Untergrund', 'Haftbrücke auf Beton').baustoff, null);
  assert.equal(schichtAngaben('Belag', 'Schnellestrich zementär 50 mm, belegreif nach ca. 3 Tagen').baustoff, 'bs-estrich_zement');   // „ca.“ ist kein Calciumsulfat
  assert.equal(schichtAngaben('Dämmung unter Platte', 'Schaumglasschotter 30 cm verdichtet, Trennvlies').baustoff, 'bs-schaumglas');
});

test('Dach als ein Aufbau: Tragwerk mit Kosten, Dämmung zwischen den Sparren als Gefach, Deckung außen, Bekleidung innen – nur das Tragwerk trägt Positionen', async () => {
  const { dachVereinen } = await import('../src/module/gebaeudemodell/baukasten');
  const trag = { werte: { name: '361.01 Sparrendach KVH, Sparren KVH 80 × 200 mm', vorlage: '361.01' }, schichten: [{ material: 'Sparren: Sparren KVH 80 × 200 mm, e ≈ 75 cm', teile: '[["016.01",1]]', dicke: 20, baustoff: 'holz', reihe: 1 }] };
  const v = dachVereinen(trag, [
    { lage: 'innen', titel: 'Dachschräge innen bekleiden', schichten: [{ material: 'Bekleidung: Gipsplatte 1 × 12,5 mm GKB', teile: '[["039.01",1]]', baustoff: 'gk', reihe: 1 }] },
    { lage: 'aussen', titel: 'Dachdämmung zwischen den Sparren', schichten: [{ material: 'Dämmung: Zwischensparrendämmung Mineralwolle 035, 160 mm', teile: '[["020.01",1]]', dicke: 16, baustoff: 'mw', reihe: 1 }] },
    { lage: 'aussen', titel: 'Dachdeckung', schichten: [{ material: 'Deckung: Tondachziegel', teile: '[["022.01",1]]', baustoff: 'ziegel', reihe: 1 }] }], 'holz');
  assert.deepEqual(v.schichten.map((s) => String(s.material).split(':')[0]), ['Bekleidung', 'Sparren', 'Deckung']);
  const g = v.schichten[1]!;
  assert.deepEqual([g.baustoff, g.dicke, g.gefach_baustoff, g.gefach_breite, g.gefach_abstand, g.teile], ['mw', 16, 'holz', 8, 75, '[["016.01",1]]']);
  assert.equal(v.schichten[0]!.teile, undefined); assert.equal(v.schichten[2]!.teile, undefined);
  assert.deepEqual(v.schichten.map((s) => s.reihe), [1, 2, 3]);
  assert.match(String(v.werte.name), /^361\.01 Sparrendach KVH \+ Dachschräge innen bekleiden \+ Dachdämmung zwischen den Sparren \+ Dachdeckung$/);
});
