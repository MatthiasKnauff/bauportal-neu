import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGruppen, seitenText, teilPdf } from '../src/kern/papierformat';

const A4: [number, number] = [595, 842], A4Q: [number, number] = [842, 595], A3Q: [number, number] = [1191, 842], A1: [number, number] = [1684, 2384];

test('Drucken nach Format: ein Format = eine Gruppe', () => {
  assert.equal(formatGruppen([A4, A4, A4Q]).length, 1);
  assert.equal(formatGruppen([A4, A4Q])[0]!.lage, 'hoch und quer');
});

test('Drucken nach Format: A4 und A3 getrennt, Seiten in Reihenfolge', () => {
  const g = formatGruppen([A4, A4, A3Q, A4, A3Q]);
  assert.deepEqual(g.map((x) => x.name), ['A4', 'A3']);
  assert.deepEqual(g[0]!.seiten, [0, 1, 3]);
  assert.deepEqual(g[1]!.seiten, [2, 4]);
  assert.equal(g[1]!.lage, 'quer');
  assert.equal(g[1]!.gross, false);
  assert.equal(seitenText(g[0]!.seiten), '1–2, 4');
});

test('Drucken nach Format: größer als A3 = Plotdienst, freies Format in mm', () => {
  const g = formatGruppen([A4, A1, [1700, 4252]]);
  assert.equal(g[1]!.name, 'A1'); assert.equal(g[1]!.gross, true);
  assert.equal(g[2]!.name, '600 × 1500 mm');
});

test('Drucken nach Format: Querformat wird hochkant gedreht, Hochformat bleibt', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const d = await PDFDocument.create(); d.addPage(A4); d.addPage(A3Q);
  const blob = new Blob([(await d.save()).slice()], { type: 'application/pdf' });
  const lies = async (b: Blob) => (await PDFDocument.load(await b.arrayBuffer())).getPages().map((s) => s.getRotation().angle);
  assert.deepEqual(await lies(await teilPdf(blob, [1])), [90]);
  assert.deepEqual(await lies(await teilPdf(blob, [0])), [0]);
});

test('Briefbogen: unterlegen oder „auf Briefpapier“ (Ränder wie beim Briefbogen, nichts unterlegt), erste oder alle Seiten', async () => {
  const { briefbogenArt, briefbogenUnterlegt } = await import('../src/kern/druck');
  const a = { briefbogen: 'erste' } as unknown as Parameters<typeof briefbogenArt>[0];
  assert.equal(briefbogenArt(a, {}), 'erste'); assert.equal(briefbogenUnterlegt(a, {}), true);
  assert.equal(briefbogenArt(a, { 'seite.briefbogen': '' }), 'erste');   // leer gespeichert = wie ab Werk (16.12.2026)
  assert.equal(briefbogenArt(a, { 'seite.briefbogen': 'papier_alle' }), 'alle'); assert.equal(briefbogenUnterlegt(a, { 'seite.briefbogen': 'papier_alle' }), false);
  assert.equal(briefbogenArt(a, { 'seite.briefbogen': 'ohne' }), undefined);
});
