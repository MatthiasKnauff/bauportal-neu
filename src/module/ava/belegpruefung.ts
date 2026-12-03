// Rechnung prüfen im Dokument (wie bisher, GO 17.11.2026 K1 N1): was über die Rechnung der Firma gezeichnet wird – geprüfte Menge,
// Auftrags-EP und neuer Gesamtpreis über der durchgestrichenen Zahl der Firma, Netto ebenso, darunter „Zahlbetrag lt. Prüfung“, dazu
// ✔/✘ je Zeile. Reine Rechnung aus der Abrechnung (freigabe.ts) und den Stellen vom Einlesen – Oberfläche und Prüf-PDF zeichnen dasselbe.
import type { Werte } from '../../kern/modell';
import { geprueft, standAus, zeilenBis } from './aufmass';
import { ozSchluessel } from './aufmasslesen';
import { epAus, leistungAus, type Abrechnung } from './freigabe';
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
