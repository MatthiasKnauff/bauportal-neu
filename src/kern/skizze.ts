// Skizze (entschieden 27.11.2026, E3/E4): eine eigene Ebene am Dokument – Striche mit Absender und Zeit, je Strich ein Eintrag
// „skizze“ (Rückgängig, gemeinsam skizzieren über den Abgleich). Bei Ausdrucken hängt ein Strich an einem Anker im Inhalt
// (data-stelle oder data-ziel, z. B. eine LV-Position) und wandert mit, wenn der Ausdruck neu entsteht; Maße in mm ab der linken
// oberen Ecke des Ankers. Bei PDF-Dateien (Pläne, fremde PDFs) hängt er an der Seite, Maße in Tausendsteln der Seite.
// Reine Rechnung: dasselbe SVG zeigt die Vorschau und kommt ins PDF.

import { xmlText as sicher } from './xml';
import { istKennung } from './modell';
import { rund2 } from './werttext';

// Werkzeuge wie im bisherigen Bauportal: Stift, Marker, Text, Pfeil, Rechteck, Kreis, Haken, Kreuz – dazu die Wolke (Änderungswolke wie in
// Plänen üblich, Wunsch 03.12.2026)
// dazu „bild“: Unterschrift oder Stempel (Bild in server/bild.ts, Kasten aus zwei Punkten, darunter Name und Datum)
export type Form = 'stift' | 'marker' | 'pfeil' | 'rechteck' | 'wolke' | 'kreis' | 'haken' | 'kreuz' | 'text' | 'bild';
export const WERKZEUGE: Form[] = ['stift', 'marker', 'pfeil', 'rechteck', 'wolke', 'kreis', 'haken', 'kreuz', 'text'];
export const FORMEN: Form[] = [...WERKZEUGE, 'bild'];
export const FORM_TITEL: Record<Form, string> = { stift: 'Stift', marker: 'Marker', pfeil: 'Pfeil', rechteck: 'Rechteck', wolke: 'Wolke', kreis: 'Kreis', haken: 'Haken', kreuz: 'Kreuz', text: 'Text', bild: 'Unterschrift' };
/** Formen aus zwei Punkten (Anfang und Ende des Zugs) und Formen aus einem Tipp */
export const ZWEI_PUNKTE: Form[] = ['pfeil', 'rechteck', 'wolke', 'kreis'];
export const EIN_TIPP: Form[] = ['haken', 'kreuz', 'text', 'bild'];
export interface Strich { form: Form; farbe: string; punkte: [number, number][]; text?: string; bild?: string }
/** Ein Strich mit seinem Anker im Ausdruck. */
/** Ein Strich mit seinem Anker im Ausdruck – id: der Eintrag (zum Auswählen), gewaehlt: mit gestricheltem Rahmen zeigen. */
export interface Angeheftet { anker: string; strich: Strich; id?: string; gewaehlt?: boolean }
/** Farben zum Skizzieren (mehr Farben: Wunsch 03.12.2026) – die ersten drei wie bisher. */
export const FARBEN = ['#e0322b', '#1d6fd6', '#111111', '#1f9d55', '#e08a00', '#8e4ec6', '#0e9aa7', '#d6409f'];
export const FARB_TITEL = ['Rot', 'Blau', 'Schwarz', 'Grün', 'Orange', 'Violett', 'Türkis', 'Pink'];

const zahl = (n: number) => rund2(n);
const farbe = (f: string) => (/^#[0-9a-f]{6}$/i.test(f) ? f : FARBEN[0]!);

/** Die Striche lesen, wie sie im Eintrag stehen (JSON) – Unlesbares fällt weg. */
export function strichLesen(werte: { form?: unknown; farbe?: unknown; punkte?: unknown; text?: unknown; bild?: unknown }): Strich | null {
  let p: unknown; try { p = JSON.parse(String(werte.punkte ?? '[]')); } catch { return null; }
  if (!Array.isArray(p)) return null;
  const punkte = p.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'number' && Number.isFinite(y)));
  const form = FORMEN.find((f) => f === werte.form) ?? 'stift';
  if (!punkte.length) return null;
  if (form === 'bild') {   // Unterschrift: Bild und Kasten (zwei Punkte) müssen da sein
    const bild = String(werte.bild ?? '');
    if (!istKennung(bild) || punkte.length < 2) return null;
    return { form, farbe: farbe(String(werte.farbe ?? '')), punkte: punkte.slice(0, 2), bild, text: String(werte.text ?? '').slice(0, 120) };
  }
  return { form, farbe: farbe(String(werte.farbe ?? '')), punkte, ...(form === 'text' ? { text: String(werte.text ?? '').slice(0, 200) } : {}) };
}

/** Wo das Bild einer Unterschrift liegt – im Browser eine Adresse, im PDF das Bild selbst. */
export type BildAdresse = (id: string) => string;
export const bildImBrowser: BildAdresse = (id) => `/api/bild/${id}`;

/** Ein Strich als SVG-Inhalt in den Einheiten der Punkte; dicke: Linienbreite in denselben Einheiten. */
export function strichPfad(s: Strich, dicke: number, bild: BildAdresse = bildImBrowser): string {
  const f = farbe(s.farbe), [a, b] = [s.punkte[0]!, s.punkte[s.punkte.length - 1]!];
  const linie = `fill="none" stroke="${f}" stroke-width="${zahl(dicke)}" stroke-linecap="round" stroke-linejoin="round"`;
  if (s.form === 'kreis') {
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    return `<ellipse cx="${zahl(cx)}" cy="${zahl(cy)}" rx="${zahl(Math.abs(b[0] - a[0]) / 2)}" ry="${zahl(Math.abs(b[1] - a[1]) / 2)}" ${linie}/>`;
  }
  if (s.form === 'bild') {
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
    return `<image href="${sicher(bild(s.bild ?? ''))}" x="${zahl(x)}" y="${zahl(y)}" width="${zahl(w)}" height="${zahl(h)}" preserveAspectRatio="xMinYMax meet"/>`
      + (s.text ? `<text x="${zahl(x)}" y="${zahl(y + h + dicke * 3.7)}" fill="#333" font-size="${zahl(dicke * 4)}" font-family="sans-serif">${sicher(s.text)}</text>` : '');
  }
  if (s.form === 'wolke') return `<path d="${wolkeBogen(a, b, dicke).map(([p0, p1, r], i) => `${i ? '' : `M${zahl(p0[0])},${zahl(p0[1])} `}A${zahl(r)},${zahl(r)} 0 1 1 ${zahl(p1[0])},${zahl(p1[1])}`).join(' ')}" ${linie}/>`;
  if (s.form === 'rechteck') return `<rect x="${zahl(Math.min(a[0], b[0]))}" y="${zahl(Math.min(a[1], b[1]))}" width="${zahl(Math.abs(b[0] - a[0]))}" height="${zahl(Math.abs(b[1] - a[1]))}" ${linie}/>`;
  if (s.form === 'marker') return `<path d="${s.punkte.map((p, i) => `${i ? 'L' : 'M'}${zahl(p[0])},${zahl(p[1])}`).join(' ')}" fill="none" stroke="${f}" stroke-opacity=".35" stroke-width="${zahl(dicke * 6)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (s.form === 'pfeil' || s.form === 'kreuz') return `<path d="${strichLinien(s, dicke).map((z) => z.map((p, i) => `${i ? 'L' : 'M'}${zahl(p[0])},${zahl(p[1])}`).join(' ')).join(' ')}" ${linie}/>`;
  if (s.form === 'haken') { const g = dicke * 6; return `<path d="M${zahl(a[0] - g)},${zahl(a[1])} l${zahl(g * 0.7)},${zahl(g * 0.8)} l${zahl(g * 1.6)},${zahl(-g * 1.8)}" ${linie}/>`; }
  if (s.form === 'text') return `<text x="${zahl(a[0])}" y="${zahl(a[1])}" fill="${f}" font-size="${zahl(dicke * 7)}" font-family="sans-serif">${sicher(s.text ?? '')}</text>`;
  return `<path d="${s.punkte.map((p, i) => `${i ? 'L' : 'M'}${zahl(p[0])},${zahl(p[1])}`).join(' ')}" ${linie}/>`;
}

/** Striche an einem Anker eines Ausdrucks: ein SVG in mm, das über den Anker hinausragen darf. */
/** Ein Strich als Gruppe: mit seiner Kennung (zum Antippen beim Auswählen) und, wenn ausgewählt, mit gestricheltem Rahmen. */
export function strichGruppe(x: Angeheftet, dicke: number, bild?: BildAdresse): string {
  const r = x.gewaehlt ? strichKasten(x.strich, dicke) : null;
  const rahmen = r ? `<rect class="skizze-wahl" x="${zahl(r[0])}" y="${zahl(r[1])}" width="${zahl(r[2] - r[0])}" height="${zahl(r[3] - r[1])}" fill="none" stroke="#2a5bd7" stroke-width="${zahl(dicke * 0.6)}" stroke-dasharray="${zahl(dicke * 3)} ${zahl(dicke * 2)}"/>` : '';
  // Griff unten rechts (Unterschrift, Stempel): Größe ändern – nur in der Oberfläche, wenn genau dieser Strich gewählt ist
  const griff = r && x.strich.form === 'bild' ? `<rect class="skizze-griff" data-griff="${sicher(x.id ?? '')}" x="${zahl(r[2] - dicke * 3)}" y="${zahl(r[3] - dicke * 3)}" width="${zahl(dicke * 6)}" height="${zahl(dicke * 6)}" fill="#fff" stroke="#2a5bd7" stroke-width="${zahl(dicke * 0.6)}"/>` : '';
  return `<g${x.id ? ` data-strich="${sicher(x.id)}"` : ''}>${strichPfad(x.strich, dicke, bild)}${rahmen}${griff}</g>`;
}

/** Der Kasten um einen Strich (x0, y0, x1, y1) – für den Rahmen der Auswahl; Text grob nach seiner Länge. */
export function strichKasten(s: Strich, dicke: number): [number, number, number, number] {
  const p = s.form === 'text' ? [s.punkte[0]!, [s.punkte[0]![0] + (s.text?.length ?? 1) * dicke * 3.8, s.punkte[0]![1] - dicke * 7] as [number, number]]
    : s.form === 'bild' ? [...s.punkte, [s.punkte[0]![0], s.punkte[1]![1] + dicke * 6] as [number, number]]
    : [...strichLinien(s, dicke).flat(), ...s.punkte];
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), rand = dicke * (s.form === 'marker' ? 4 : 2);
  return [Math.min(...xs) - rand, Math.min(...ys) - rand, Math.max(...xs) + rand, Math.max(...ys) + rand];
}

export const ankerSvg = (striche: Angeheftet[], bild?: BildAdresse): string =>
  `<svg class="skizze" viewBox="0 0 1 1" style="position:absolute;left:0;top:0;width:1mm;height:1mm;overflow:visible;pointer-events:none" aria-hidden="true">${striche.map((x) => strichGruppe(x, 0.6, bild)).join('')}</svg>`;

/** Die Striche eines Ausdrucks in seinen Inhalt setzen – je Anker hinter dessen öffnendes Element. Anker: „stelle:…“ oder „ziel:…“. */
export function skizzenEinsetzen(html: string, striche: Angeheftet[], bild?: BildAdresse): string {
  const je = new Map<string, Angeheftet[]>();
  for (const x of striche) je.set(x.anker, [...(je.get(x.anker) ?? []), x]);
  for (const [anker, l] of je) {
    const [art, ...rest] = anker.split(':'), wert = rest.join(':');
    if ((art !== 'stelle' && art !== 'ziel') || !wert) continue;
    const muster = new RegExp(`(<[a-z0-9]+\\b[^>]*\\sdata-${art}="${wert.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*)>`);
    html = html.replace(muster, (_, kopf: string) => `${kopf} data-skizze>${ankerSvg(l, bild)}`);
  }
  return html;
}

/** Worauf skizziert wird: ein Ausdruck eines Eintrags – oder eine Datei (Schlüssel des Dokuments). */
export const druckZiel = (ausdruck: string, objekt: string) => `druck:${ausdruck}:${objekt}`;
export const dateiZiel = (dokument: string) => `datei:${dokument}`;

/** Ein Strich von außen (Partnerportal, PDF-Editor): nur Seiten eines PDFs, keine Unterschriften, höchstens 4000 Punkte.
 *  Ergebnis: die Werte zum Anlegen (ohne Projekt, Ziel und Absender) – oder null. */
export function strichVonAussen(b: { anker?: unknown; form?: unknown; farbe?: unknown; punkte?: unknown; text?: unknown }, bild?: string): { anker: string; form: Form; farbe: string; punkte: string; text: string | null; bild?: string } | null {
  const anker = String(b.anker ?? '');
  const st = strichLesen({ form: b.form, farbe: b.farbe, punkte: JSON.stringify(b.punkte ?? []), text: b.text, bild });
  if (!st || (st.form === 'bild') !== !!bild || !/^ziel:seite:\d{1,4}$/.test(anker) || st.punkte.length > 4000) return null;
  return { anker, form: st.form, farbe: st.farbe, punkte: JSON.stringify(st.punkte.map(([a, c]) => [Math.round(a * 10) / 10, Math.round(c * 10) / 10])), text: st.text ?? null, ...(st.bild ? { bild: st.bild } : {}) };
}

/** Gespeicherte Skizzenstriche (Werte des Eintrags) als Striche mit Anker – Unlesbares fällt weg. */
export const angeheftet = (zeilen: { id?: string; werte: Record<string, unknown> }[]): Angeheftet[] =>
  zeilen.flatMap((z) => { const s = strichLesen(z.werte); return s ? [{ anker: String(z.werte.anker ?? ''), strich: s, ...(z.id ? { id: z.id } : {}) }] : []; });

/** Ein Strich als Linienzüge (für Ziele ohne SVG, z. B. das PDF einer Datei): Kreis als Vieleck, Haken als zwei Linien.
 *  dicke wie bei strichPfad (bestimmt die Größe des Hakens). Text bleibt Text. */
export function strichLinien(s: Strich, dicke: number): [number, number][][] {
  const [a, b] = [s.punkte[0]!, s.punkte[s.punkte.length - 1]!];
  if (s.form === 'kreis') {
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2;
    return [Array.from({ length: 49 }, (_, i): [number, number] => [cx + rx * Math.cos((i / 48) * 2 * Math.PI), cy + ry * Math.sin((i / 48) * 2 * Math.PI)])];
  }
  if (s.form === 'rechteck') return [[[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]]]];
  if (s.form === 'wolke') return [wolkeBogen(a, b, dicke).flatMap(([p0, p1, r], i) => {   // jeder Bogen als kurzer Linienzug: der große Bogen nach außen
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, r * r - (l / 2) ** 2));
    const cx = mx + (dy / l) * h, cy = my - (dx / l) * h, w0 = Math.atan2(p0[1] - cy, p0[0] - cx);   // Mitte außen (Umlauf im Uhrzeigersinn)
    let w1 = Math.atan2(p1[1] - cy, p1[0] - cx); while (w1 <= w0) w1 += 2 * Math.PI;   // wachsender Winkel = Uhrzeigersinn auf dem Bildschirm, wie im SVG
    return Array.from({ length: 13 }, (_, k): [number, number] => [cx + r * Math.cos(w0 + ((w1 - w0) * k) / 12), cy + r * Math.sin(w0 + ((w1 - w0) * k) / 12)]).slice(i ? 1 : 0);
  })];
  if (s.form === 'kreuz') { const g = dicke * 5; return [[[a[0] - g, a[1] - g], [a[0] + g, a[1] + g]], [[a[0] + g, a[1] - g], [a[0] - g, a[1] + g]]]; }
  if (s.form === 'pfeil') {   // Spitze am Ende des Zugs
    const w = Math.atan2(b[1] - a[1], b[0] - a[0]), g = dicke * 7;
    const spitze = (d: number): [number, number] => [b[0] - g * Math.cos(w + d), b[1] - g * Math.sin(w + d)];
    return [[a, b], [spitze(0.45), b, spitze(-0.45)]];
  }
  if (s.form === 'haken') { const g = dicke * 6, p: [number, number] = [a[0] - g + g * 0.7, a[1] + g * 0.8]; return [[[a[0] - g, a[1]], p, [p[0] + g * 1.6, p[1] - g * 1.8]]]; }
  if (s.form === 'text' || s.form === 'bild') return [];
  return [s.punkte];
}

/** Die Wolke (Wunsch 18.12.2026: „wolkiger, nicht ein Rechteck mit Wellen“): rundliche Bauschen reihum auf einem stark abgerundeten Umriss
 *  innerhalb des aufgezogenen Rechtecks – je Bausch ein großer Bogen nach außen (mehr als ein Halbkreis), abwechselnd groß und kleiner, im
 *  Uhrzeigersinn. Liefert je Bausch (Anfang, Ende, Halbmesser); dieselben Bögen für die Anzeige (SVG) und das PDF (strichLinien). */
export function wolkeBogen(a: [number, number], b: [number, number], dicke: number): [[number, number], [number, number], number][] {
  const soll = dicke * 18, w = Math.abs(b[0] - a[0]), hh = Math.abs(b[1] - a[1]);
  const ein = Math.min(soll * 0.45, w / 4, hh / 4);   // so weit eingerückt, dass die Bauschen etwa am Rechteck enden
  const x0 = Math.min(a[0], b[0]) + ein, x1 = Math.max(a[0], b[0]) - ein, y0 = Math.min(a[1], b[1]) + ein, y1 = Math.max(a[1], b[1]) - ein;
  const rad = Math.min(x1 - x0, y1 - y0) * 0.35;
  // der Umriss als feiner Linienzug: abgerundetes Rechteck, oben links beginnend, im Uhrzeigersinn
  const zug: [number, number][] = [];
  const ecke = (cx: number, cy: number, von: number) => { for (let k = 0; k <= 8; k++) { const t = von + (k / 8) * (Math.PI / 2); zug.push([cx + rad * Math.cos(t), cy + rad * Math.sin(t)]); } };
  ecke(x1 - rad, y0 + rad, -Math.PI / 2); ecke(x1 - rad, y1 - rad, 0); ecke(x0 + rad, y1 - rad, Math.PI / 2); ecke(x0 + rad, y0 + rad, Math.PI); zug.push(zug[0]!);
  const len: number[] = [0]; for (let k = 1; k < zug.length; k++) len.push(len[k - 1]! + Math.hypot(zug[k]![0] - zug[k - 1]![0], zug[k]![1] - zug[k - 1]![1]));
  const ganz = len.at(-1)!; if (!ganz) return [];
  const bei = (d: number): [number, number] => { let k = 1; while (k < len.length - 1 && len[k]! < d) k++; const t = (d - len[k - 1]!) / ((len[k]! - len[k - 1]!) || 1); return [zug[k - 1]![0] + (zug[k]![0] - zug[k - 1]![0]) * t, zug[k - 1]![1] + (zug[k]![1] - zug[k - 1]![1]) * t]; };
  const muster = [1, 0.72, 0.88], n = Math.max(6, Math.round(ganz / (soll * 0.87)));   // abwechselnd große und kleinere Bauschen
  const gew = Array.from({ length: n }, (_, i) => muster[i % 3]!), summe = gew.reduce((x, y) => x + y, 0);
  const aus: [[number, number], [number, number], number][] = []; let d = 0;
  for (const g of gew) { const e = d + (g / summe) * ganz, p = bei(d), q = bei(e); aus.push([p, q, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.52]); d = e; }
  return aus;
}

/** Ein Punkt der Anzeige (0…1000 der Breite, wie gezeigt) in Punkten der PDF-Seite (pt, Ursprung unten links) –
 *  auch bei gedrehten Seiten (/Rotate 90/180/270). box: der sichtbare Bereich der Seite (CropBox), ungedreht. */
export function aufSeite(p: [number, number], box: { x: number; y: number; breite: number; hoehe: number }, drehung: number): [number, number] {
  const r = ((drehung % 360) + 360) % 360, W = box.breite, H = box.hoehe;
  const s = (r === 90 || r === 270 ? H : W) / 1000, u = p[0] * s, v = p[1] * s;
  const [X, Y] = r === 90 ? [v, u] : r === 180 ? [W - u, v] : r === 270 ? [W - v, H - u] : [u, H - v];
  return [box.x + X, box.y + Y];
}

/** Verschieben und Größe ändern (Wunsch 09.12.2026): die Punkte eines Strichs um dx, dy verschoben – bzw. eine Unterschrift oder ein
 *  Stempel (form „bild“, zwei Ecken) vom ersten Punkt aus mit dem Faktor f vergrößert (das Seitenverhältnis bleibt). */
export const verschoben = (punkte: [number, number][], dx: number, dy: number): [number, number][] => punkte.map(([x, y]) => [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10]);
export function skaliert(punkte: [number, number][], f: number): [number, number][] {
  const [a, b] = punkte as [[number, number], [number, number]];
  return [a, [Math.round((a[0] + (b[0] - a[0]) * f) * 10) / 10, Math.round((a[1] + (b[1] - a[1]) * f) * 10) / 10]];
}
