// Grundstückskarte über die gewohnte Druckseite (Wunsch 04.12.2026): ein Block „karte“ im Druckwerk. Den Ausschnitt (Mitte, Maßstab,
// Ebenen, Punkt) bringt der Druckauftrag mit – er gilt nur für diesen Ausdruck; wie die Seite aussieht (Angaben rechts ein/aus, Legende
// rechts · unten · aus, Papier) stellt das Büro in der Druckseite ein. Die Bilder holt im Browser der Kartendienst des Bauportals, im PDF
// der Server – mit derselben Rechnung für Größe und Ausschnitt (hier), damit Vorschau und PDF gleich sind. Reine Textfunktion.
import { datumText } from './datum';
import type { Ausschnitt } from './grundstueckskarte';
import type { Flurstueck } from './kataster';
import type { Richtwert } from './grundstueckskarte';
import { htmlText } from './xml';

/** Was der Druckauftrag mitbringt: Ort und Ausschnitt der Karte zum Zeitpunkt von „Drucken“ */
export interface KartenAuftrag {
  titel: string;
  mitte: { e: number; n: number };
  massstab: number;                                   // 1 : massstab
  ebenen: { id: string; n?: number; d: number }[];    // von unten nach oben, n: Dienst der Stadt (Bebauungspläne), d: Deckkraft in %
  punkt?: { e: number; n: number };                   // rote Marke (Baustelle bzw. angeklickte Stelle)
  wo?: { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } };   // wofür die Angaben gelten
}

/** Werte zum Grundstück (wie rechts neben der Karte) – Server: kataster.ts grundstueckWerte */
export interface GrundstueckAngaben { flurstuecke: Flurstueck[]; werte: { hoehe_nhn?: number }; richtwerte: Richtwert[] }

/** Was der Block zum Zeichnen braucht – im Browser Adressen, im PDF die Bilder selbst */
export interface KartenDruck {
  auftrag: KartenAuftrag;
  bilder: { src: string; deckkraft: number }[];
  angaben: [string, string][];
  legenden: { titel: string; bilder: string[]; zeichen?: { linie?: string; zahl?: boolean; text: string }[] }[];
  quellen: string;
}

/** Auftrag aus einer Anfrage lesen (Server): nur Zahlen, bekannte Felder, höchstens 16 Ebenen – sonst undefined */
export function kartenAuftragLesen(x: unknown): KartenAuftrag | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>, pt = (p: unknown) => { const q = p as { e?: unknown; n?: unknown } | null;
    return q && Number.isFinite(Number(q.e)) && Number.isFinite(Number(q.n)) ? { e: Number(q.e), n: Number(q.n) } : undefined; };
  const mitte = pt(o.mitte), m = Number(o.massstab);
  if (!mitte || !(m >= 100 && m <= 100000) || !Array.isArray(o.ebenen)) return undefined;
  const wo = o.wo as { projekt?: unknown; anschrift?: unknown; punkt?: unknown } | undefined;
  return { titel: String(o.titel ?? 'Karte').slice(0, 200), mitte, massstab: Math.round(m), punkt: pt(o.punkt),
    ebenen: o.ebenen.slice(0, 16).map((e) => { const q = e as { id?: unknown; n?: unknown; d?: unknown }; return { id: String(q.id ?? ''), n: Number(q.n ?? 0) || 0, d: Math.min(100, Math.max(5, Number(q.d) || 100)) }; }),
    wo: wo ? (pt(wo.punkt) ? { punkt: pt(wo.punkt) } : wo.anschrift ? { anschrift: String(wo.anschrift).slice(0, 300) } : wo.projekt ? { projekt: String(wo.projekt) } : undefined) : undefined };
}

export const MASSSTAEBE = [250, 500, 1000, 2000, 2500, 5000, 10000, 25000];
/** Maßstab, der zur Ansicht am Bildschirm passt (Meter je Bildpunkt → 1 : x bei 96 dpi), gerundet auf die übliche Reihe */
export const massstabAus = (mpp: number): number => {
  const roh = mpp / 0.0254 * 96;
  return MASSSTAEBE.reduce((b, m) => (Math.abs(Math.log(m / roh)) < Math.abs(Math.log(b / roh)) ? m : b), MASSSTAEBE[0]!);
};

/** Einstellungen des Blocks: Angaben rechts (an/aus), Legende rechts · unten · aus */
export const angabenAn = (e: Record<string, string>, id: string) => e[`${id}.angaben.aus`] !== 'ja';
export const legendeWo = (e: Record<string, string>, id: string): 'rechts' | 'unten' | 'aus' => {
  const w = e[`${id}.legende`]; return w === 'unten' || w === 'aus' ? w : 'rechts';
};

/** Platz für die Karte auf dem Blatt (mm): Satzspiegel minus Kopf (Briefkopf, Überschrift), rechte Spalte und Legende unten */
export const SPALTE = 70, ABSTAND = 5, KOPF = 22, UNTEN = 34;
export function kartenMass(satz: { breite: number; hoehe: number }, rechts: boolean, unten: boolean): { breite: number; hoehe: number } {
  return { breite: Math.round(satz.breite - (rechts ? SPALTE + ABSTAND : 0)), hoehe: Math.round(satz.hoehe - KOPF - (unten ? UNTEN : 0)) };
}

/** Ausschnitt im Gelände für eine Karte von b × h mm im Maßstab 1 : m um die Mitte */
export function druckAusschnitt(a: KartenAuftrag, mm: { breite: number; hoehe: number }): Ausschnitt {
  const w = (mm.breite / 1000) * a.massstab, h = (mm.hoehe / 1000) * a.massstab;
  return [a.mitte.e - w / 2, a.mitte.n - h / 2, a.mitte.e + w / 2, a.mitte.n + h / 2].map((x) => Math.round(x * 100) / 100) as Ausschnitt;
}

/** Bildpunkte eines Kartenbilds für b × h mm (höchstens 2048 je Seite – so viel liefern die Dienste) */
export function bildpunkte(mm: { breite: number; hoehe: number }, dpi: number): { b: number; h: number } {
  const f = Math.min(dpi / 25.4, 2048 / Math.max(mm.breite, mm.hoehe));
  return { b: Math.max(16, Math.round(mm.breite * f)), h: Math.max(16, Math.round(mm.hoehe * f)) };
}

/** Quellen und Lizenz unter der Karte */
export const kartenQuellen = (E: { titel: string; quelle: string }[]) =>
  `Ebenen: ${E.map((x) => x.titel).join(' · ')}. Quellen: ${[...new Set(E.map((x) => x.quelle))].join(' · ')} – Datenlizenz Deutschland (Zero bzw. Namensnennung 2.0). Keine amtliche Auskunft.`;

const zahl = (v: number, n = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: n, minimumFractionDigits: n });
/** Die Angaben zum Grundstück als Zeilen (Beschriftung, Wert) – dieselben wie rechts neben der Karte */
export function angabenZeilen(w: GrundstueckAngaben | null | undefined): [string, string][] {
  if (!w) return [];
  const fs = w.flurstuecke;
  return [
    ...fs.map((f): [string, string] => [`Flurstück (${f.gemarkung}, Flur ${f.flur})`, f.flurstueck]),
    ...(fs.some((f) => f.flaeche != null) ? [['Fläche', `${zahl(fs.reduce((s, f) => s + (f.flaeche ?? 0), 0))} m²`] as [string, string]] : []),
    ...(w.werte.hoehe_nhn != null ? [['Geländehöhe', `${zahl(Number(w.werte.hoehe_nhn), 2)} m ü. NHN`] as [string, string]] : []),
    ...w.richtwerte.map((r): [string, string] => [`Bodenrichtwert${r.stichtag ? ` (${datumText(r.stichtag)})` : ''}`, r.wert != null ? `${zahl(r.wert)} ${r.einheit}` : '–']),
  ];
}

/** Lage der roten Marke in % des Kartenbilds (nur, wenn sie im Ausschnitt liegt) */
export function markeIn(a: Ausschnitt, p?: { e: number; n: number }): { x: number; y: number } | null {
  if (!p || p.e < a[0] || p.e > a[2] || p.n < a[1] || p.n > a[3]) return null;
  return { x: ((p.e - a[0]) / (a[2] - a[0])) * 100, y: ((a[3] - p.n) / (a[3] - a[1])) * 100 };
}


/** Der Block im Ausdruck: Karte links, rechts die Angaben (und die Legende), sonst die Legende unten */
/** Maßstabsleiste (Wunsch 19.12.2026, Plan im Maßstab): eine runde Länge (1, 2 oder 5 × 10ⁿ m), die auf dem Papier 20 bis 50 mm lang ist */
export function massstabsleiste(massstab: number): { meter: number; mm: number } {
  for (let p = -1; p < 7; p++) for (const f of [1, 2, 5]) { const m = f * 10 ** p, mm = (m * 1000) / massstab; if (mm >= 20) return { meter: m, mm }; }
  return { meter: massstab / 25, mm: 40 };
}
const leisteHtml = (massstab: number) => { const l = massstabsleiste(massstab);
  return `<span class="kleiste" style="width:${l.mm.toFixed(2)}mm"><i></i><i></i></span><span class="kleiste-t">0 · ${l.meter.toLocaleString('de-DE')} m</span>`; };

export function karteHtml(id: string, k: KartenDruck | undefined, e: Record<string, string>, mm: { breite: number; hoehe: number }, huelle: (stelle: string, klasse: string, innen: string) => string): string {
  if (!k) return `<div class="karte-warten">Karte wird geladen …</div>`;
  const a = druckAusschnitt(k.auftrag, mm), mk = markeIn(a, k.auftrag.punkt ?? k.auftrag.wo?.punkt);
  const lw = legendeWo(e, id), rechts = angabenAn(e, id);
  const legende = k.legenden.filter((l) => l.bilder.length || l.zeichen?.length).map((l) => `<div class="kl"><b>${htmlText(l.titel)}</b>${l.bilder.map((b) => `<img src="${htmlText(b)}" alt="">`).join('')}${(l.zeichen ?? []).map((z) => `<div class="kz"><span${z.linie ? ` style="border:0.5mm solid ${htmlText(z.linie)}"` : ''}>${z.zahl ? '123' : ''}</span>${htmlText(z.text)}</div>`).join('')}</div>`).join('');
  const angaben = k.angaben.length ? `<table class="ka">${k.angaben.map(([t, w]) => `<tr><td>${htmlText(t)}</td><td>${htmlText(w)}</td></tr>`).join('')}</table>` : '';
  const bild = `<div class="kbild" data-karte="${id}" style="width:${mm.breite}mm;height:${mm.hoehe}mm">${k.bilder.map((b) => `<img src="${htmlText(b.src)}" alt=""${b.deckkraft < 100 ? ` style="opacity:${b.deckkraft / 100}"` : ''}>`).join('')}${mk ? `<span class="km" style="left:${mk.x.toFixed(2)}%;top:${mk.y.toFixed(2)}%"></span>` : ''}<span class="kmass">${leisteHtml(k.auftrag.massstab)}1 : ${k.auftrag.massstab.toLocaleString('de-DE')}</span><span class="knord" title="Norden">N</span></div>`;
  const spalte = rechts || lw === 'rechts'
    ? `<div class="kspalte">${huelle(`${id}.angaben`, 'kangaben', angaben)}${lw === 'rechts' ? huelle(`${id}.legende`, 'klegende', legende) : ''}<p class="kq">${htmlText(k.quellen)}</p></div>` : '';
  return `<div class="karte">${bild}${spalte}</div>${lw === 'unten' ? huelle(`${id}.legende`, 'klegende unten', legende) : ''}${spalte ? '' : `<p class="kq">${htmlText(k.quellen)}</p>`}`;
}

export const KARTE_CSS = `
  .karte { display: flex; gap: ${ABSTAND}mm; align-items: flex-start; }
  .kbild { position: relative; flex: none; overflow: hidden; border: 0.3mm solid #999; background: #fff; }
  .kbild img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .kbild .km { position: absolute; width: 3.5mm; height: 3.5mm; margin: -1.75mm 0 0 -1.75mm; border-radius: 50%; background: #c22; border: 0.5mm solid #fff; }
  .kbild .kmass { position: absolute; left: 1.5mm; bottom: 1.5mm; background: rgba(255,255,255,.85); padding: 0.3mm 1.2mm; font-size: 7.5pt; }
  .kbild .kleiste { display: flex; height: 1.4mm; border: 0.25mm solid #000; margin-bottom: 0.6mm; }
  .kbild .kleiste i { flex: 1; } .kbild .kleiste i:first-child { background: #000; }
  .kbild .kleiste-t { display: block; font-size: 6.5pt; margin-bottom: 0.4mm; }
  .kbild .knord { position: absolute; right: 2mm; top: 2mm; width: 7mm; padding-top: 6mm; text-align: center; font: bold 8pt sans-serif; background: no-repeat center top / 4mm 6mm
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 12'%3E%3Cpath d='M4 0 8 12 4 9 0 12z' fill='%23000' stroke='%23fff' stroke-width='.6'/%3E%3C/svg%3E"); text-shadow: 0 0 1mm #fff; }
  .kspalte { flex: 1; min-width: 0; font-size: 8.5pt; }
  .kangaben table, table.ka { border-collapse: collapse; width: 100%; margin-bottom: 3mm; }
  table.ka td { padding: 0.8mm 1mm; border-bottom: 0.2mm solid #ddd; vertical-align: top; }
  table.ka td + td { text-align: right; white-space: nowrap; }
  .klegende .kl { margin-bottom: 2mm; break-inside: avoid; }
  .klegende .kl b { display: block; font-size: 8.5pt; margin-bottom: 0.8mm; }
  .klegende img { max-width: 100%; max-height: 40mm; display: block; margin-bottom: 1mm; }
  .klegende.unten { display: flex; flex-wrap: wrap; gap: 2mm 6mm; margin-top: 3mm; max-height: ${UNTEN - 3}mm; overflow: hidden; font-size: 8pt; }
  .klegende.unten img { max-height: 24mm; }
  .kz { display: flex; align-items: center; gap: 2mm; margin-bottom: 0.8mm; }
  .kz span { display: inline-block; min-width: 7mm; height: 4mm; font-size: 7pt; font-weight: 700; text-align: center; line-height: 4mm; }
  .kq { color: #555; font-size: 7pt; margin-top: 2mm; }
  .karte-warten { color: #777; padding: 10mm 0; }
`;
