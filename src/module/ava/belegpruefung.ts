// Rechnung prüfen im Dokument (wie bisher, GO 17.11.2026 K1 N1): was über die Rechnung der Firma gezeichnet wird – geprüfte Menge,
// Auftrags-EP und neuer Gesamtpreis über der durchgestrichenen Zahl der Firma, Netto ebenso, darunter „Zahlbetrag lt. Prüfung“, dazu
// ✔/✘ je Zeile. Reine Rechnung aus der Abrechnung (freigabe.ts) und den Stellen vom Einlesen – Oberfläche und Prüf-PDF zeichnen dasselbe.
import type { Anlagequelle, Marke } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { geprueft, standAus, zeilenBis } from './aufmass';
import { ozSchluessel } from './aufmasslesen';
import { BRAUCHT, abrechnungAus, epAus, leistungAus, type Abrechnung } from './freigabe';
import { bedingungenAus, leiter } from './rechnung';
import type { Auslese, Rahmen } from './rechnungimport';

type E = { id: string; werte: Werte };
export interface Korrektur { seite: number; rahmen: Rahmen; text: string; summe?: boolean; ohneStrich?: boolean }
/** Prüfzeichen: ✔ grün, wo die Zeile der Firma stimmt, ✘ rot, wo korrigiert ist – rechts neben der Zeile. */
export interface Zeichen { seite: number; x: number; y: number; ok: boolean }

const de = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mengeText = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Die Auslese einer Rechnung (beim Einlesen gemerkt) – null, wenn es keine gibt. */
export function ausleseVon(r: E): Auslese | null {
  try { const a = JSON.parse(String(r.werte.auslese ?? '')) as Auslese; return a && typeof a === 'object' && a.stellen ? a : null; } catch { return null; }
}

/** Korrekturen und Prüfzeichen einer Rechnung im Dokument der Firma. */
export function pruefMarken(d: Abrechnung, r: E): { korrekturen: Korrektur[]; zeichen: Zeichen[] } {
  const A = ausleseVon(r), korrekturen: Korrektur[] = [], zeichen: Zeichen[] = [];
  if (!A) return { korrekturen, zeichen };
  const pos = new Map(d.positionen.map((q) => [ozSchluessel(q.werte.oz), q]));
  const stand = standAus(zeilenBis(d.aufmass, d.rechnungen, r)), ep = epAus(d.angebote, d.preise);
  const gleich = (x: number, y: number, eps = 0.005) => Math.abs(x - y) < eps;
  for (const [oz, s] of Object.entries(A.stellen)) {
    const q = pos.get(ozSchluessel(oz)); if (!q) continue;
    // geprüft ist, was im Aufmaß steht – solange die Position nicht angefasst ist, bleibt die Zahl der Firma stehen
    if (!stand.has(q.id) && !geprueft(r)) continue;
    const m = stand.get(q.id) ?? 0, e = ep(q), f = s.werte, hier: Rahmen[] = [];
    if (s.menge && (f.menge == null || !gleich(f.menge, m, 1e-6))) { korrekturen.push({ seite: s.seite, rahmen: s.menge, text: mengeText(m) }); hier.push(s.menge); }
    if (s.ep && e != null && f.ep != null && !gleich(f.ep, e)) { korrekturen.push({ seite: s.seite, rahmen: s.ep, text: de(e) }); hier.push(s.ep); }
    const gp = e != null ? Math.round(m * e * 100) / 100 : null;
    if (s.gp && gp != null && (f.gp == null || !gleich(f.gp, gp))) { korrekturen.push({ seite: s.seite, rahmen: s.gp, text: de(gp) }); hier.push(s.gp); }
    const zz = [s.menge, s.ep, s.gp].filter(Boolean) as Rahmen[], y = zz.length ? (zz[0]![1] + zz[0]![3]) / 2 : (s.zeile[1] + s.zeile[3]) / 2;
    zeichen.push({ seite: s.seite, x: Math.min(0.985, Math.max(s.zeile[2], ...zz.map((z) => z[2])) + 0.012), y, ok: !hier.length });
  }
  const netto = Math.round(leistungAus(d, r, ep) * 100) / 100;
  if (A.summen.netto && !gleich(A.summen.netto.wert, netto)) korrekturen.push({ seite: A.summen.netto.seite, rahmen: A.summen.netto.rahmen, text: de(netto), summe: true });
  // unten: Zahlbetrag lt. Prüfung (die Rechenleiter der Rechnung)
  const unten = A.summen.brutto ?? A.summen.ust ?? A.summen.netto;
  if (unten) {
    const L = leiter(d.rechnungen, r.id, bedingungenAus(d.lv?.werte, d.angebote.find((x) => x.werte.beauftragt === true)?.werte), (x) => leistungAus(d, x, ep));
    const z = L.find((x) => x.titel === 'Zahlbetrag') ?? L.filter((x) => x.summe).at(-1);
    if (z) korrekturen.push({ seite: unten.seite, rahmen: [Math.max(0, unten.rahmen[0] - 0.3), unten.rahmen[3] + 0.006, unten.rahmen[2], unten.rahmen[3] + 0.03], text: `Zahlbetrag lt. Prüfung: ${de(z.betrag)} €`, summe: true, ohneStrich: true });
  }
  return { korrekturen, zeichen };
}

/** Dieselben Marken als Anmerkungen im PDF (Prüf-PDF der Rechnungsfreigabe): Zahl der Firma durchgestrichen, darüber rot der geprüfte Wert. */
export function markenAus(m: ReturnType<typeof pruefMarken>): Marke[] {
  const rot = '#c62828', aus: Marke[] = [];
  for (const k of m.korrekturen) {
    const [x0, y0, x1, y1] = k.rahmen, mitte = (y0 + y1) / 2, h = Math.max(0.011, y1 - y0);
    if (!k.ohneStrich) aus.push({ seite: k.seite, art: 'strich', x0, y0: mitte, x1, y1: mitte, farbe: rot });
    aus.push(k.ohneStrich ? { seite: k.seite, art: 'text', x0, y0, x1, y1, text: k.text, farbe: rot, gross: true }
      : { seite: k.seite, art: 'text', x0: Math.max(0, x1 - 0.3), y0: y0 - h * 1.15, x1, y1: y0 - 0.001, text: k.text, farbe: rot, gross: !!k.summe });
  }
  for (const z of m.zeichen) aus.push({ seite: z.seite, art: z.ok ? 'haken' : 'kreuz', x0: z.x, y0: z.y - 0.006, x1: z.x + 0.014, y1: z.y + 0.006, farbe: z.ok ? '#1f9d4c' : '#e02424' });
  return aus;
}

/** Rahmen einer Notiz (Feld „rahmen“: „x0 y0 x1 y1“) – null, wenn er nicht lesbar ist. */
export function notizRahmen(n: E): Rahmen | null {
  const r = String(n.werte.rahmen ?? '').split(/\s+/).map(Number);
  return r.length === 4 && r.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) && r[2]! > r[0]! && r[3]! > r[1]! ? r as Rahmen : null;
}
/** Notizen im Dokument (nicht „nur intern“) als Rahmen mit Text darunter – wie bisher in der Prüf-PDF. */
export const NOTIZ_FARBE = '#d08a00';
export function notizMarken(notizen: E[]): Marke[] {
  return notizen.filter((n) => n.werte.intern !== true).flatMap((n): Marke[] => { const r = notizRahmen(n), s = Number(n.werte.seite) || 0; if (!r || !s) return [];
    return [{ seite: s, art: 'rahmen', x0: r[0], y0: r[1], x1: r[2], y1: r[3], farbe: NOTIZ_FARBE },
      { seite: s, art: 'notiz', x0: r[0], y0: r[3] + 0.004, x1: Math.min(1, Math.max(r[2], r[0] + 0.3)), y1: r[3] + 0.02, text: String(n.werte.text ?? ''), farbe: NOTIZ_FARBE }]; });
}

export const ANLAGEN: Record<string, Anlagequelle> = {
  // die Rechnung der Firma (Dokument an der Rechnung) mit den Korrekturen der Prüfung und den Notizen – hinten an der Rechnungsfreigabe
  'ava.rechnung_firma': { bezug: 'rechnung', braucht: [...BRAUCHT, { objekt: 'rechnung_notiz', feld: 'rechnung', wert: 'id' }],
    marken: (hole, r) => [...markenAus(pruefMarken(abrechnungAus(hole, r), r)), ...notizMarken(hole('rechnung_notiz', 'rechnung', r.id))] },
};
