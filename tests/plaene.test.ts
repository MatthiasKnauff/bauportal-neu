// Planversand (wie bisher): Plannamen lesen, Stände ordnen, Gewerk erkennen, Planliste in der Mail, Plotauftrag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_AB_WERK, firmaPasst, gewerkVon, lies, ordnen, planEinstellung, planzeile, plotText, versandplan, zeilenLesen, zeilenText } from '../src/module/dateien/planname';

test('Plannamen lesen: Projekt, Kennung, Nummer, Index, Titel, laufende Nummer – auch mitten im Namen', () => {
  assert.deepEqual(lies('A526 5.1.1.2 INDEX B Grundriss EG.pdf'), { proj: 'A526', kennung: '', nr: '5.1.1.2', teile: ['5', '1', '1', '2'], index: 'B', titel: 'Grundriss EG', lfd: '', ext: '.pdf' });
  const e = lies('A450.2_ELT_5_1_1_3_Elektro OG_7.dwg')!;
  assert.equal(e.proj, 'A450.2'); assert.equal(e.kennung, 'ELT'); assert.equal(e.nr, '5.1.1.3'); assert.equal(e.lfd, '7'); assert.equal(e.ext, '.dwg'); assert.equal(e.titel, 'Elektro OG');
  assert.equal(lies('a526 P (Fenster) 5.1.4.1 Positionsplan.pdf')!.kennung, 'P (Fenster)');
  assert.equal(lies('A481 Tierheim NEU_5008_A481 5.1.4.10. Balkonplatten_7.pdf')!.nr, '5.1.4.10', 'Plannummer mitten im Namen');
  // jede Kennung aus kurzen Kürzeln, Plannummer ohne Projekt irgendwo im Namen (Wunsch 17.12.2026)
  assert.deepEqual(lies('A497 BA GR 4.1.1.2 103.pdf'), { proj: 'A497', kennung: 'BA GR', nr: '4.1.1.2', teile: ['4', '1', '1', '2'], index: '', titel: '', lfd: '103', ext: '.pdf' });
  const o = lies('Grundriss EG 5.1.1.2 INDEX C geändert_4.pdf')!;
  assert.deepEqual([o.proj, o.nr, o.index, o.titel, o.lfd], ['', '5.1.1.2', 'C', 'Grundriss EG geändert', '4']);
  assert.equal(lies('Protokoll 12.12.2026.pdf'), null, 'ein Datum ist keine Plannummer');
  assert.equal(lies('Neubaukasten Thermo NB 4.0 RI 202405 01-A3 Übersicht.pdf'), null);
  assert.equal(lies('Protokoll Baubesprechung.pdf'), null);
});

test('Gewerk: Kennung vor Stichwort, „P (…)“ nach dem Inhalt der Klammer, nichts passt → leer', () => {
  const E = PLAN_AB_WERK;
  assert.deepEqual(gewerkVon({ kennung: 'ELT', titel: 'Grundriss' }, E), { gewerk: 'Elektro', quelle: 'Kennung ELT' });
  assert.equal(gewerkVon({ kennung: '', titel: 'Bewehrung Bodenplatte' }, E).gewerk, 'Rohbau');
  assert.equal(gewerkVon({ kennung: 'P (Fenster)', titel: 'Positionsplan' }, E).gewerk, 'Fenster');
  assert.equal(gewerkVon({ titel: 'Ansicht Nord' }, E).gewerk, '');
  assert.ok(firmaPasst('HLS', ['HLS-Installation']) && firmaPasst('alle Firmen', []) && !firmaPasst('Elektro', ['Rohbau']) && !firmaPasst('', ['x']));
});

test('Stände ordnen: neuester Index vorn, jüngste Kopie gilt, CAD dazu, nur CAD kein Plan, PDFs ohne Nummer dazu; Gewerk von Hand', () => {
  const d = (pfad: string, geaendert = '2026-11-01T10:00:00', groesse = 100) => ({ pfad, geaendert, groesse });
  const P = ordnen([
    d('9. Pläne/A526 5.1.1.2 Grundriss EG.pdf'), d('9. Pläne/A526 5.1.1.2 INDEX B Grundriss EG neu.pdf', '2026-11-20T10:00:00'),
    d('9. Pläne/alt/A526 5.1.1.2 INDEX B Grundriss EG neu.pdf', '2026-11-10T10:00:00'), d('9. Pläne/A526 5.1.1.2 INDEX B Grundriss EG neu.dwg'),
    d('9. Pläne/A526 ELT 5.1.1.3 Elektro OG.pdf'), d('9. Pläne/A526 5.1.3.1 Schnitt.dwg'), d('9. Pläne/Baustelleneinrichtung.pdf'),
  ], PLAN_AB_WERK, { 'A526|ELT|5.1.1.3': 'Elektro Müller' });
  const g = P.find((p) => p.nr === '5.1.1.2')!;
  assert.deepEqual(g.staende.map((s) => s.index), ['B', '']);
  assert.equal(g.staende[0]!.pdf!.geaendert, '2026-11-20T10:00:00'); assert.equal(g.staende[0]!.kopien, 1); assert.equal(g.staende[0]!.cad.length, 1);
  assert.equal(g.titel, 'Grundriss EG neu', 'Titel vom neuesten Stand'); assert.equal(g.phaseName, 'Ausführungsplan'); assert.equal(g.planartName, 'Grundriss'); assert.equal(g.geschoss, 'EG');
  assert.equal(P.find((p) => p.kennung === 'ELT')!.gewerk, 'Elektro Müller'); assert.equal(P.find((p) => p.kennung === 'ELT')!.gewerkQuelle, 'zugeordnet');
  assert.ok(!P.some((p) => p.nr === '5.1.3.1'), 'nur CAD: kein Plan');
  assert.equal(ordnen([d('A497 BA GR 4.1.1.2 103.pdf')], PLAN_AB_WERK)[0]!.titel, 'Grundriss EG', 'ohne Titel im Namen: aus Planart und Geschoss');
  const f = P.find((p) => p.frei)!; assert.equal(f.titel, 'Baustelleneinrichtung'); assert.equal(f.gewerk, 'alle Firmen');
  assert.equal(planzeile(versandplan(g, g.staende[0]!, true)), '– 5.1.1.2 Index B Grundriss EG neu – [A526 5.1.1.2 INDEX B Grundriss EG neu.pdf] (+ CAD: A526 5.1.1.2 INDEX B Grundriss EG neu.dwg)');
});

test('Einstellungen: Zeilen „Schlüssel = Wert“, leer ab Werk, Stellen umstellbar; Plotauftrag-Text', () => {
  assert.deepEqual(zeilenLesen('5 = Ausführung\n\n x = a = b'), { 5: 'Ausführung', x: 'a = b' });
  assert.deepEqual(zeilenLesen(zeilenText(PLAN_AB_WERK.phasen)), PLAN_AB_WERK.phasen);
  const e = planEinstellung({ stellen: 'variante, phase, planart, lfd', phasen: '', max_mb: 30 });
  assert.deepEqual(e.stellen, ['variante', 'phase', 'planart', 'lfd']); assert.equal(e.maxMb, 30); assert.deepEqual(e.phasen, PLAN_AB_WERK.phasen);
  const P = ordnen([{ pfad: 'A526 1.5.1.2 Grundriss.pdf', geaendert: '', groesse: 1 }], e);
  assert.equal(P[0]!.phase, '5'); assert.equal(P[0]!.variante, '1');
  const t = plotText({ saetze: 2, farbe: 'sw', foto: false, gefaltet: true, gelocht: true, lieferung: 'baustelle', adresse: 'Hauptstr. 1', hinweis: '' }, 'Haus A');
  assert.match(t, /Ausführung: 2 Sätze, schwarz-weiß, gefaltet und gelocht\./); assert.match(t, /an die Baustelle \(Hauptstr\. 1\)/); assert.match(t, /\{planliste\}/);
});

test('Planliste ab Werk: nur der Planordner des Projekts, wie er im Projekt heißt (Wunsch 14.12.2026)', async () => {
  const { planordnerIn, ohnePlaene, planMuster } = await import('../src/module/dateien/planname');
  const d = (pfad: string) => ({ pfad, name: pfad.split('/').pop()!, groesse: 1, geaendert: '' });
  const dateien = [d('A481 9. Pläne/Grundrisse/EG.pdf'), d('A481 2. Ausschreibung/LV.pdf'), d('A481 8. Fotos/x.pdf')];
  const o = planordnerIn(dateien, planMuster(''), 'A481');
  assert.equal(o, 'A481 9. Pläne', 'der vorhandene Ordner mit dem Kürzel davor');
  assert.equal(ohnePlaene('A481 9. Pläne/Grundrisse/EG.pdf', false, [], o), false);
  assert.equal(ohnePlaene('A481 2. Ausschreibung/LV.pdf', false, [], o), true, 'außerhalb des Planordners nicht');
  assert.equal(planordnerIn([d('Ablage/LV.pdf')], planMuster(''), 'A481'), '', 'ohne Planordner: leer');
  assert.equal(ohnePlaene('Ablage/LV.pdf', false, [], ''), false, 'dann wie bisher alles außer Fotos und Bautagebuch');
});
