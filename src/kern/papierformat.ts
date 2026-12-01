// Papierformat je Seite eines PDFs – für „Drucken nach Format“ (01.12.2026): ein Druckauftrag des Browsers hat EIN Papier.
// Hat ein PDF Seiten in mehreren Formaten (Bauantrag: A4-Formulare und A3-Pläne), wird jedes Format ein eigener Auftrag,
// sonst verkleinert der Browser die A3-Pläne auf A4. Reine Rechnung, ohne Oberfläche.

/** DIN-A-Reihe in mm (kurze × lange Seite); größer als A3 druckt das Büro nicht selbst. */
const DIN: [string, number, number][] = [['A4', 210, 297], ['A3', 297, 420], ['A2', 420, 594], ['A1', 594, 841], ['A0', 841, 1189]];
const SPIEL = 6;   // mm Toleranz

export interface Formatgruppe { schluessel: string; name: string; lage: 'hoch' | 'quer' | 'hoch und quer'; seiten: number[]; gross: boolean }

/** Seiten nach Papierformat gruppieren – Größen in pt (so, wie die Seite angezeigt wird, also nach Drehung), Reihenfolge des ersten Vorkommens. */
export function formatGruppen(groessen: [number, number][]): Formatgruppe[] {
  const G = new Map<string, { name: string; hoch: number; quer: number; seiten: number[]; gross: boolean }>();
  groessen.forEach(([b, h], i) => {
    const mm = (p: number) => Math.round(p * 25.4 / 72), k = mm(Math.min(b, h)), l = mm(Math.max(b, h));
    const d = DIN.find(([, x, y]) => Math.abs(k - x) <= SPIEL && Math.abs(l - y) <= SPIEL), name = d ? d[0] : `${k} × ${l} mm`;
    const g = G.get(name) ?? { name, hoch: 0, quer: 0, seiten: [], gross: k > 297 + SPIEL || l > 420 + SPIEL };
    G.set(name, g); g.seiten.push(i); if (b > h) g.quer++; else g.hoch++;
  });
  return [...G.values()].map((g) => ({ schluessel: `${g.name}|${g.seiten.join(',')}`, name: g.name, seiten: g.seiten, gross: g.gross,
    lage: g.quer && g.hoch ? 'hoch und quer' : g.quer ? 'quer' : 'hoch' }));
}

/** Seitenangabe zum Lesen: [0,1,2,5] → „1–3, 6“ */
export function seitenText(seiten: number[]): string {
  const r: [number, number][] = [];
  for (const i of seiten) { const z = r[r.length - 1]; if (z && z[1] === i - 1) z[1] = i; else r.push([i, i]); }
  return r.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}–${b + 1}`)).join(', ');
}

/** Nur diese Seiten (Index ab 0) als eigenes PDF – Querformat hochkant gedreht: Drucker ziehen A3 hochkant ein, und der Browser legt eine
 *  quer liegende Seite sonst verkleinert auf das hochkant liegende Blatt (wie bisher, 01.12.2026). */
export async function teilPdf(blob: Blob, seiten: number[]): Promise<Blob> {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const quelle = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true }), neu = await PDFDocument.create();
  for (const s of await neu.copyPages(quelle, seiten)) {
    const { width, height } = s.getSize(), w = s.getRotation().angle;
    if ((w % 180 ? height : width) > (w % 180 ? width : height)) s.setRotation(degrees((w + 90) % 360));
    neu.addPage(s);
  }
  return new Blob([(await neu.save()).slice()], { type: 'application/pdf' });   // Kopie mit eigenem ArrayBuffer – so will es der Blob
}
