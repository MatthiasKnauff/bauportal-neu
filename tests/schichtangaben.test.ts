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
  // der genannte Dämmstoff gilt, nicht das Wort für die Art der Dämmung oder der Putz darauf (27.12.2026)
  assert.deepEqual(['Zwischensparrendämmung Flachs 038, 160 mm', 'Perimeterdämmung Schaumglas 120 mm, verklebt', 'Perimeterdämmung XPS 160 mm', 'Perimeterdämmung 120 mm', 'Schilfrohrplatte 50 mm mit Lehm- oder Kalkputz', 'Vakuumdämmung 007, 20 mm + Trittschalldämmung EPS-T', 'Aerogelplatte 016, 10 mm mit Putz', 'WDVS Backkork 040, 10 cm', 'Einblasdämmung Stroh 043, 240 mm', 'Trittschalldämmung Holzfaser 20 mm', 'Trittschalldämmung 30 mm'].map((t) => schichtAngaben('Dämmung', t).baustoff),
    ['bs-flachs_038', 'bs-schaumglas', 'bs-xps_035', 'bs-xps_035', 'bs-schilf_065', 'bs-vip', 'bs-aerogel_016', 'bs-kork_040', 'bs-stroh_einblas_043', 'bs-wf_040_platte', 'bs-trittschall_mw']);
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
  assert.equal(schichtAngaben('Dämmung unter Platte', 'Schaumglasschotter 30 cm verdichtet, Trennvlies').baustoff, 'bs-schaumglasschotter');   // λ 0,12, die Platte 0,041
});

test('Dämmstoff: Der genannte Stoff gilt vor der Art der Dämmung, die Wärmeleitstufe wählt die Sorte', () => {
  const st = (t: string, schicht = 'Dämmung') => schichtAngaben(schicht, t).baustoff;
  assert.equal(st('WDVS Mineralwolle 035, 16 cm, nichtbrennbar'), 'bs-mw_035'); assert.equal(st('WDVS EPS 032, 16 cm'), 'bs-eps_032'); assert.equal(st('WDVS 16 cm'), 'bs-eps_035');
  assert.equal(st('Kerndämmung EPS 032, 12 cm'), 'bs-eps_032'); assert.equal(st('Kerndämmung 12 cm'), 'bs-mw_035'); assert.equal(st('Kerndämmung PUR/PIR 024, 12 cm'), 'bs-pur_024');
  assert.equal(st('Zwischensparrendämmung Holzfaser, 180 mm'), 'bs-wf_038'); assert.equal(st('Zwischensparrendämmung Mineralwolle 032, 180 mm'), 'bs-mw_032'); assert.equal(st('Zwischensparrendämmung Hanf/Jute 040, 160 mm'), 'bs-hanf_040');
  assert.equal(st('Resol/PIR 022, 12 cm'), 'bs-phenol_022'); assert.equal(st('PIR alukaschiert 023, 160 mm'), 'bs-pur_023'); assert.equal(st('Mineraldämmplatte 045, 16 cm'), 'bs-mineralschaum');
  assert.equal(st('Calciumsilikatplatte kapillaraktiv 50 mm', 'Dämmsystem'), 'bs-calciumsilikat'); assert.equal(st('Mineralwolle-Lamelle 041, 16 cm'), 'bs-mw_lamelle_041'); assert.equal(st('Schaumglas 180 mm, vollflächig verklebt'), 'bs-schaumglas');
});
