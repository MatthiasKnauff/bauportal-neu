// Assistent im Bestand (Entscheidungen 21.12.2026): Hülle bleibt ohne Kosten, erneuert wird auf der sanierten Fläche, Rückbau automatisch,
// Kosten je Wohnung wählbar, Anbau als eigener kleiner Neubau mit Anschluss an den Bestand
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gilt } from '../src/kern/modell';
import { gebaeude } from '../src/module/gebaeudemodell/beipackzettel';
import { schaetzen, type Schaetzung } from '../src/module/gebaeudemodell/schaetzung';
import { hausGesamt } from '../src/module/gebaeudemodell/hausregeln';

const lauf = (a: Record<string, unknown>) => { const s = schaetzen(a as never) as Schaetzung; return hausGesamt(s, a as never); };
const zeile = (h: ReturnType<typeof lauf>['h'], k: string) => h.teile.find((t) => t.schluessel === `haus:${k}`);

test('Kernsanierung von 2 der 6 Wohnungen: Ausbau auf 144 m², Entkernung, kein Gerüst, keine Baugrube, Hülle als Bestand', () => {
  const { s, h } = lauf({ nutzung: 'mfh', massnahme: 'kernsanierung', wohnflaeche: 450, einheiten: 6, geschosszahl: 3, keller: 'gemauert', saniert_flaechen: '72, 72' });
  assert.equal(zeile(h, 'entkernung')?.menge, 180);   // 144 / 0,8
  assert.equal(zeile(h, 'bad')?.menge, 2);
  assert.ok(zeile(h, 'boeden') && zeile(h, 'elektro') && zeile(h, 'deckenputz'), 'Böden, Elektro, Decken ab Werk');
  assert.equal(zeile(h, 'deckenputz')?.menge, 144);
  for (const k of ['geruest', 'baugrube', 'wasseranschluss', 'zaehler', 'waermeerzeuger', 'rueckbau_boden']) assert.equal(zeile(h, k), undefined, k);
  assert.ok(zeile(h, 'entsorgung')!.menge > 0, 'Abbruchabfälle');
  const hülle = s.bauteile.filter((b) => b.art === 'aussenwand' || b.art === 'dach');
  assert.ok(hülle.length && hülle.every((b) => h.bestand.includes(b.schluessel) && !h.vorlagen[b.schluessel]), 'Hülle: Bestand ohne Vorlage');
});

test('ohne Kernsanierung: Rückbau nur, was erneuert wird; Dach erneuern bringt Rückbau, Deckung und Gerüst', () => {
  const { h } = lauf({ nutzung: 'efh', massnahme: 'umbau', wohnflaeche: 140, geschosszahl: 2, bereiche: 'boeden,dach' });
  assert.equal(zeile(h, 'rueckbau_boden')?.menge, 140);
  assert.ok(zeile(h, 'rueckbau_dach') && zeile(h, 'dachdeckung') && zeile(h, 'geruest'));
  assert.equal(zeile(h, 'rueckbau_tga'), undefined); assert.equal(zeile(h, 'bad'), undefined);
});

test('Kosten je Wohnung: eigene Zeilen je Wohnung, das Haus betreffende einmal', () => {
  const { h } = lauf({ nutzung: 'mfh', massnahme: 'kernsanierung', wohnflaeche: 450, einheiten: 6, geschosszahl: 3, saniert_flaechen: '72, 68', je_wohnung: true, bereiche: 'baeder,elektro,boeden,waende,fenster' });
  assert.equal(zeile(h, 'w1:bad')?.menge, 1); assert.equal(zeile(h, 'w2:bad')?.menge, 1);
  assert.match(zeile(h, 'w2:deckenputz')!.name, /^Wohnung 2 \(68 m²\): Decken/);
  assert.equal(zeile(h, 'w2:deckenputz')?.menge, 68);
  assert.ok(zeile(h, 'geruest') && !zeile(h, 'w1:geruest'), 'Gerüst für die Fenster einmal fürs Haus');
});

test('Umbau mit Anbau: Anbau als eigener Neubau-Teil (Geschoss, Bodenplatte, Dach) mit Anschluss, ohne Hausanschlüsse', () => {
  const { s, h } = lauf({ nutzung: 'efh', massnahme: 'umbau,anbau', wohnflaeche: 140, geschosszahl: 2, keller: 'gemauert', anbau_flaeche: 45, anbau_geschosse: 1, anbau_keller: 'ohne', anbau_dachform: 'flach' });
  assert.ok(s.geschosse.some((g) => g.name === 'Anbau – Erdgeschoss'));
  const platte = s.bauteile.find((b) => b.schluessel.startsWith('anbau:') && b.art === 'bodenplatte')!;
  assert.equal(h.vorlagen[platte.schluessel], '322.04', 'Bodenplatte ohne Keller');
  assert.equal(h.vorlagen[s.bauteile.find((b) => b.schluessel.startsWith('anbau:') && b.art === 'dach')!.schluessel], '361.04', 'Flachdach');
  assert.ok(zeile(h, 'anbau:durchbruch') && zeile(h, 'anbau:abbruch_anschluss'), 'Anschluss an den Bestand');
  for (const k of ['anbau:wasseranschluss', 'anbau:zaehler', 'anbau:waermeerzeuger', 'anbau:haustuer']) assert.equal(zeile(h, k), undefined, k);
  assert.ok(!h.bestand.some((k) => k.startsWith('anbau:')), 'der Anbau ist neu, kein Bestand');
});

test('Neubau bleibt, wie er war', () => {
  const { h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2 });
  assert.equal(h.bestand.length, 0); assert.ok(zeile(h, 'baugrube') && zeile(h, 'geruest') && zeile(h, 'waermeerzeuger'));
});

// Kellerfrage (Wunsch 21.12.2026): nur wenn der Keller erneuert wird – im Schritt „Dach und Keller“; ohne „Keller“ zählt eine frühere Antwort nicht
test('Bestand: Kellerfrage nur mit „Keller“ unter „Was wird erneuert?“', () => {
  const f = gebaeude.felder.find((x) => x.name === 'bestandskeller')!;
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,elektro' }, gebaeude), false);
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,keller' }, gebaeude), true);
  const a = { nutzung: 'efh', wohnflaeche: 140, massnahme: 'umbau', bereiche: 'boeden', keller: 'gemauert', bestandskeller: 'beides' };
  assert.ok(!lauf(a).h.teile.some((t) => /keller/.test(t.schluessel)), 'ohne „Keller“ keine Kellerposten');
  assert.ok(zeile(lauf({ ...a, bereiche: 'boeden,keller' }).h, 'kellerabdichtung'), 'mit „Keller“ die Abdichtung');
});

// Zustand am Bauteil (21.12.2026): Bestand steht im Modell, kostet aber nichts und kommt nicht ins LV (vorher nur „(Bestand)“ im Namen –
// die Kostenberechnung zählte die Wand als Bauteil ohne Preis und schlug „Preis eintragen“ vor)
import { modellZeilen } from '../src/module/baukosten/rechnen';
import { bauteileInsLv } from '../src/module/ava/modellplan';
test('Bauteil im Bestand: keine Kostenzeile, keine LV-Position', () => {
  const B = [{ id: 'b1', werte: { name: 'Außenwand', art: 'aussenwand', menge: 50, einheit: 'm2', aufbau: 'a1', zustand: 'bestand' } },
    { id: 'b2', werte: { name: 'Innenwand neu', art: 'innenwand', menge: 20, einheit: 'm2', aufbau: 'a1' } }];
  const A = { a1: { id: 'a1', werte: { name: 'Mauerwerk' } } };
  assert.deepEqual(modellZeilen(B as never, A as never, [], {}, {}, () => 1).map((z) => z.schluessel), ['b2']);
  assert.ok(!bauteileInsLv(B as never, A as never, [], {}).some((z) => z.herkunft.includes('b1')), 'Bestand nicht im LV');
});

// Böden im Bestand (Entscheidung 21.12.2026): Parkett verklebt, darunter Höhenausgleich – die Ausgleichsschicht steht vor denen der Vorlage
import { aufbauAusVorlage } from '../src/module/gebaeudemodell/baukasten';
import { AUSGLEICH_BESTAND } from '../src/module/gebaeudemodell/hausregeln';
test('Böden im Bestand: Parkett verklebt und Höhenausgleich', () => {
  const b = zeile(lauf({ nutzung: 'efh', wohnflaeche: 120, massnahme: 'kernsanierung', bodenbelag: 'parkett' }).h, 'boeden')!;
  assert.equal(b.vorlage, '353.02');
  assert.ok(b.wahl?.Parkett?.test('Fertigparkett, Nutzschicht 3,5 mm, verklebt, Material ≤ 45 €'), 'Parkett verklebt');
  assert.deepEqual(b.davor, [AUSGLEICH_BESTAND]);
  const v = { code: '353.02', name: 'Estrich + Parkett', einheit: 'm²', aufbau: JSON.stringify({ fest: [], schichten: [
    { name: 'Estrich', optionen: [{ t: 'Zementestrich 50 mm', teile: [['e', 1]], std: true }] },
    { name: 'Parkett', optionen: [{ t: 'Fertigparkett, schwimmend, Material ≤ 35 €', teile: [['p1', 1]], std: true }, { t: 'Fertigparkett, Nutzschicht 3,5 mm, verklebt, Material ≤ 45 €', teile: [['p2', 1]], std: true }] }] }) };
  const a = aufbauAusVorlage(v, 'bodenbelag', b.wahl, undefined, b.davor);
  assert.deepEqual(a.schichten.map((x) => String(x.material)), ['Ausgleich: Höhenausgleich der Rohdecke, Trockenschüttung bis 60 mm', 'Estrich: Zementestrich 50 mm', 'Parkett: Fertigparkett, Nutzschicht 3,5 mm, verklebt, Material ≤ 45 €']);
  assert.notEqual(a.schluessel, aufbauAusVorlage(v, 'bodenbelag', b.wahl).schluessel, 'eigener Aufbau mit Ausgleich');
});

// ---------- Assistent für alle Bauprojekte (Entscheidungen 21.12.2026) ----------
const hat = (h: ReturnType<typeof lauf>['h'], k: string) => !!zeile(h, k);
test('Badsanierung: Rückbau im Bad, Nassraumboden, keine Baustelleneinrichtung als Bauteil, kein Gerüst', () => {
  const { h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, massnahme: 'umbau', bereiche: 'baeder' });
  assert.ok(hat(h, 'nassboden') && hat(h, 'bad') && hat(h, 'fliesen'));
  assert.equal(zeile(h, 'rueckbau_boden')!.name, 'Rückbau Bodenaufbau Bad und WC');
  assert.equal(zeile(h, 'rueckbau_tga')!.name, 'Rückbau Sanitär Bad und WC');
  assert.ok(zeile(h, 'rueckbau_tga')!.menge < 15, 'Rückbau nur fürs Bad, nicht für die ganze Fläche');
  assert.ok(!hat(h, 'be') && !hat(h, 'geruest'), 'Baustelleneinrichtung als Zuschlag in der Kostenberechnung, kein Gerüst');
});
test('Gerüst: Fassade/Dach immer, Fenster erst ab 1. OG und nur der Anteil der Wohnungen', () => {
  const a = { nutzung: 'mfh', wohnflaeche: 450, einheiten: 6, geschosszahl: 3, massnahme: 'wohnungssanierung', saniert_flaechen: '75, 75' };
  const f = zeile(lauf({ ...a, bereiche: 'fenster' }).h, 'geruest')!, d = zeile(lauf({ ...a, bereiche: 'dach' }).h, 'geruest')!;
  assert.ok(f.menge < d.menge / 3, `Fenster ${f.menge} m² gegenüber Dach ${d.menge} m²`);
  assert.ok(!hat(lauf({ nutzung: 'efh', wohnflaeche: 100, geschosszahl: 1, massnahme: 'umbau', bereiche: 'fenster' }).h, 'geruest'), 'eingeschossig: Fenster ohne Gerüst');
});
test('Energetische Sanierung ohne Häkchen: Fassade, Fenster, Dach ab Werk', () => {
  const { h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, massnahme: 'energetisch' });
  assert.ok(hat(h, 'wdvs') && hat(h, 'geruest') && (hat(h, 'dachdeckung') || hat(h, 'dachabdichtung')));
});
test('Tabelle: „neu“ ohne Rückbau, „Rückbau“ ohne Ersatz', () => {
  const b = { nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, massnahme: 'umbau' };
  const neu = lauf({ ...b, bereiche_neu: 'lueftung,rohbau' }).h;
  assert.ok(hat(neu, 'lueftung') && hat(neu, 'montagewand') && !hat(neu, 'rueckbau_tga') && !hat(neu, 'abbruch_waende'));
  const weg = lauf({ ...b, bereiche_rueckbau: 'rohbau' }).h;
  assert.ok(hat(weg, 'abbruch_waende') && !hat(weg, 'montagewand'));
});
test('Dachgeschossausbau: Dämmung, Schrägen, Dachfenster, Trockenbau, Trockenestrich', () => {
  const { h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, dach_oben: 'kalt', massnahme: 'dachausbau', saniert_flaechen: '60' });
  for (const k of ['dachdaemmung', 'dachschraege', 'dachfenster', 'dg_waende', 'elektro', 'bad']) assert.ok(hat(h, k), k);
  assert.equal(zeile(h, 'boeden')!.vorlage, '353.07');
});
test('Denkmal: Holzfenster ab Werk und 20 % Zuschlag auf Hülle und Fenster', () => {
  const { s, h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, massnahme: 'energetisch', denkmal: true });
  const fenster = s.bauteile.filter((b) => b.art === 'fenster');
  assert.ok(fenster.every((b) => h.vorlagen[b.schluessel] === '334.02' && h.zuschlag[b.schluessel] === 20));
  assert.equal(h.zuschlag['haus:wdvs'], 20);
});
test('Aufstockung: eigener Teil ohne Gründung, mit Abbruch des alten Dachs', () => {
  const { s, h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, massnahme: 'aufstockung', aufstockung_flaeche: 70, aufstockung_bauweise: 'holzrahmen' });
  assert.ok(s.bauteile.some((b) => b.schluessel.startsWith('aufstockung:') && b.art === 'aussenwand'));
  assert.ok(hat(h, 'aufstockung:abbruch_dach') && hat(h, 'aufstockung:deckenoeffnung'));
  assert.ok(!h.teile.some((t) => /aufstockung:(baugrube|oberboden|grundleitung)/.test(t.schluessel)), 'keine Baugrube');
  const bp = s.bauteile.find((b) => b.schluessel.startsWith('aufstockung:') && b.art === 'bodenplatte');
  assert.ok(!bp || h.bestand.includes(bp.schluessel), 'Bodenplatte der Aufstockung ist die Decke des Bestands');
  assert.ok(s.bauteile.filter((b) => b.schluessel.startsWith('aufstockung:') && b.art === 'aussenwand').every((b) => h.vorlagen[b.schluessel] === '331.07'), 'Holzrahmenbau');
});
test('Mehrfamilienhaus-Neubau: Wohnungseingangstüren, Unterverteilung je Wohnung, Aufzug nur auf Nachfrage', () => {
  const a = { nutzung: 'mfh', wohnflaeche: 600, einheiten: 8, geschosszahl: 4, massnahme: 'neubau' };
  const h = lauf(a).h;
  assert.equal(zeile(h, 'wohnungstuer')!.menge, 8); assert.equal(zeile(h, 'unterverteilung')!.menge, 8);
  assert.ok(!hat(h, 'aufzug') && hat(lauf({ ...a, aufzug: true }).h, 'aufzug'));
});

test('Nutzungsänderung Büro → Wohnen: ab Werk Innenausbau, Sanitär, Elektro, Heizung, Brandschutz und Küchen (vorher kam nichts heraus)', () => {
  const { h } = lauf({ nutzung: 'mfh', nutzung_vorher: 'buero', massnahme: 'umbau', wohnflaeche: 300, einheiten: 4, geschosszahl: 3 });
  for (const k of ['boeden', 'elektro', 'bad']) assert.ok(zeile(h, k), k);
  assert.ok(h.teile.some((t) => /küche/i.test(t.name)), 'Küchen');
  // gleiche Gebäudeart vorher: kein Ab-Werk-Umbau – dann sagt die Tabelle, was passiert
  const { h: h2 } = lauf({ nutzung: 'mfh', nutzung_vorher: 'mfh', massnahme: 'umbau', wohnflaeche: 300, einheiten: 4, geschosszahl: 3 });
  assert.equal(zeile(h2, 'boeden'), undefined);
});

test('Tiefgarage erneuern: Bodenbeschichtung je Stellplatz 25 m²', () => {
  const { h } = lauf({ nutzung: 'mfh', massnahme: 'instandsetzung', bereiche: 'tiefgarage', tg_stellplaetze: 20, wohnflaeche: 900, einheiten: 12, geschosszahl: 4 });
  assert.equal(zeile(h, 'tg_beschichtung')?.menge, 500);
  assert.ok(gilt(gebaeude.felder.find((f) => f.name === 'tg_stellplaetze')!, { massnahme: 'instandsetzung', bereiche: 'tiefgarage' }, gebaeude), 'Frage nur mit Tiefgarage');
  assert.ok(!gilt(gebaeude.felder.find((f) => f.name === 'tg_stellplaetze')!, { massnahme: 'instandsetzung', bereiche: 'dach' }, gebaeude));
});
