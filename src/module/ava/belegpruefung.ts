// Rechnung prüfen im Dokument (wie bisher, GO 17.11.2026 K1 N1): was über die Rechnung der Firma gezeichnet wird – geprüfte Menge,
// Auftrags-EP und neuer Gesamtpreis über der durchgestrichenen Zahl der Firma, Netto ebenso, darunter „Zahlbetrag lt. Prüfung“, dazu
// ✔/✘ je Zeile. Reine Rechnung aus der Abrechnung (freigabe.ts) und den Stellen vom Einlesen – Oberfläche und Prüf-PDF zeichnen dasselbe.
import type { Anlagequelle, Marke } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { geprueft, nachAufmass, standAus, zeilenBis } from './aufmass';
import { ozSchluessel } from './aufmasslesen';
import { BRAUCHT, abrechnungAus, epAus, leistungAus, type Abrechnung } from './freigabe';
import { UST, bedingungenAus, leiter } from './rechnung';
import type { Auslese, Rahmen, Zahlstelle } from './rechnungimport';
import { geld, jsonAus } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export interface Korrektur { seite: number; rahmen: Rahmen; text: string; summe?: boolean; ohneStrich?: boolean }
/** Prüfzeichen: ✔ grün, wo die Zeile der Firma stimmt, ✘ rot, wo korrigiert ist, ○ noch nicht geprüft (ok null) – rechts neben der Zeile.
 *  von Hand (hand): blauer Haken bzw. rotes Kreuz an der Stelle, die angetippt wurde. */
export interface Zeichen { seite: number; x: number; y: number; ok: boolean | null; hand?: boolean }

const mengeText = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Die Auslese einer Rechnung (beim Einlesen gemerkt) – null, wenn es keine gibt. */
export function ausleseVon(r: E): Auslese | null {
  const a = jsonAus<Auslese | null>(r.werte.auslese, null); return a && typeof a === 'object' && a.stellen ? a : null;
}

/** Summen-Karte (wie bisher): Netto, Umsatzsteuer und Brutto laut Firma gegen die Prüfung – ✔ bis 1 € Abstand, ✘ darüber, ohne erkannte
 *  Summe nichts; Umsatzsteuer und Endsumme dürfen auch nach der Rechenleiter gerechnet sein (summenSoll); dazu der Zahlbetrag netto laut Prüfung. Die Stelle führt im Dokument zur Zahl der Firma. */
export interface Summenzeile { art: 'netto' | 'ust' | 'brutto'; titel: string; firma: number | null; geprueft: number | null; ok: boolean | null; stelle?: Zahlstelle }
export function summenKarte(d: Abrechnung, r: E): { zeilen: Summenzeile[]; zahlbetragNetto: number | null; begonnen: boolean } {
  const A = ausleseVon(r), S = summenSoll(d, r), los = begonnen(d, r);
  const T = { netto: 'Netto', ust: r.werte.ust_13b === true ? 'Umsatzsteuer (§ 13b: keine)' : `Umsatzsteuer ${UST * 100} %`, brutto: 'Brutto / Endsumme' };
  const zeilen = (['netto', 'ust', 'brutto'] as const).map((art): Summenzeile => { const st = A?.summen[art], t = st ? treffer(S[art], st.wert) : null;
    return { art, titel: T[art], firma: st?.wert ?? null, geprueft: los ? t ?? S[art][0]! : null, ok: st && los ? t != null : null, ...(st ? { stelle: st } : {}) }; });
  return { zeilen, zahlbetragNetto: los ? S.zahlbetragNetto : null, begonnen: los };
}

/** Hat die Prüfung begonnen? Abgeschlossen, ohne Aufmaß geprüft oder mindestens eine Position aufgemessen – vorher bleiben die Summen
 *  der Firma stehen, wie die Zahlen einer Position, die noch niemand angefasst hat (○). */
function begonnen(d: Abrechnung, r: E): boolean {
  if (geprueft(r) || !nachAufmass(r)) return true;
  const stand = standAus(zeilenBis(d.aufmass, d.rechnungen, r));
  return d.positionen.some((q) => stand.has(q.id));
}

/** Was die Summen der Firma sein dürfen (wie bisher): Netto = Leistungsstand; Umsatzsteuer und Endsumme entweder nach der Rechenleiter
 *  (nach Einbehalt und bisherigen Zahlungen – so rechnen Abschlagsrechnungen) oder auf den ganzen Leistungsstand. Der erste Wert ist der
 *  geprüfte, den die Korrektur zeigt. */
function summenSoll(d: Abrechnung, r: E): Record<'netto' | 'ust' | 'brutto', number[]> & { zahlbetrag: number | null; zahlbetragNetto: number | null } {
  const ep = epAus(d.angebote, d.preise), r2 = (x: number) => Math.round(x * 100) / 100;
  const netto = r2(leistungAus(d, r, ep)), ust = r.werte.ust_13b === true ? 0 : r2(netto * UST);
  const L = leiter(d.rechnungen, r.id, bedingungenAus(d.lv?.werte, d.angebote.find((x) => x.werte.beauftragt === true)?.werte, (d.zahlungen ?? []).map((z) => z.werte)), (x) => leistungAus(d, x, ep));
  const wert = (t: (s: string) => boolean) => L.find((x) => t(x.titel))?.betrag ?? null;
  const lUst = wert((t) => t.startsWith('+ Umsatzsteuer')), zahlbetrag = wert((t) => t === 'Zahlbetrag'), aus = wert((t) => t === 'Auszahlung an die Firma');
  const je = (...w: (number | null)[]) => [...new Set(w.filter((x): x is number => x != null))];
  return { netto: [netto], ust: je(lUst, ust), brutto: je(aus, zahlbetrag, r2(netto + ust)), zahlbetrag: zahlbetrag ?? L.filter((x) => x.summe).at(-1)?.betrag ?? null,
    zahlbetragNetto: wert((t) => t === 'Zahlbetrag netto') };
}
/** Der Sollwert, zu dem die Zahl der Firma passt (bis 1 € Abstand) – null: keiner. */
const treffer = (soll: number[], firma: number) => soll.find((x) => Math.abs(x - firma) <= 1) ?? null;

/** Korrekturen und Prüfzeichen einer Rechnung im Dokument der Firma. */
export function pruefMarken(d: Abrechnung, r: E): { korrekturen: Korrektur[]; zeichen: Zeichen[]; auto: Zeichen[] } {
  const A = ausleseVon(r), korrekturen: Korrektur[] = [], zeichen: Zeichen[] = [];
  if (!A) return { korrekturen, zeichen: zeichenMitHaken([], hakenVon(r), true), auto: [] };
  const pos = new Map(d.positionen.map((q) => [ozSchluessel(q.werte.oz), q]));
  const stand = standAus(zeilenBis(d.aufmass, d.rechnungen, r)), ep = epAus(d.angebote, d.preise);
  const gleich = (x: number, y: number, eps = 0.005) => Math.abs(x - y) < eps;
  for (const [oz, s] of Object.entries(A.stellen)) {
    const q = pos.get(ozSchluessel(oz)); if (!q) continue;
    // geprüft ist, was im Aufmaß steht – solange die Position nicht angefasst ist, bleibt die Zahl der Firma stehen
    if (!stand.has(q.id) && !geprueft(r)) {   // noch nicht aufgemessen: offen ○ – nur der EP ist schon prüfbar (wie bisher)
      const e = ep(q), f = s.werte, z0 = [s.menge, s.ep, s.gp].filter(Boolean) as Rahmen[];
      const y0 = z0.length ? (z0[0]![1] + z0[0]![3]) / 2 : (s.zeile[1] + s.zeile[3]) / 2, x0 = Math.min(0.985, Math.max(s.zeile[2], ...z0.map((z) => z[2])) + 0.012);
      zeichen.push({ seite: s.seite, x: x0, y: y0, ok: e != null && f.ep != null && Math.abs(f.ep - e) >= 0.005 ? false : null });
      continue;
    }
    const m = stand.get(q.id) ?? 0, e = ep(q), f = s.werte, hier: Rahmen[] = [];
    if (s.menge && (f.menge == null || !gleich(f.menge, m, 1e-6))) { korrekturen.push({ seite: s.seite, rahmen: s.menge, text: mengeText(m) }); hier.push(s.menge); }
    if (s.ep && e != null && f.ep != null && !gleich(f.ep, e)) { korrekturen.push({ seite: s.seite, rahmen: s.ep, text: geld(e) }); hier.push(s.ep); }
    const gp = e != null ? Math.round(m * e * 100) / 100 : null;
    if (s.gp && gp != null && (f.gp == null || !gleich(f.gp, gp))) { korrekturen.push({ seite: s.seite, rahmen: s.gp, text: geld(gp) }); hier.push(s.gp); }
    const zz = [s.menge, s.ep, s.gp].filter(Boolean) as Rahmen[], y = zz.length ? (zz[0]![1] + zz[0]![3]) / 2 : (s.zeile[1] + s.zeile[3]) / 2;
    zeichen.push({ seite: s.seite, x: Math.min(0.985, Math.max(s.zeile[2], ...zz.map((z) => z[2])) + 0.012), y, ok: !hier.length });
  }
  // Summen der Firma, die zu keinem Sollwert passen: durchgestrichen, darüber der geprüfte Wert (wie bisher) – erst, wenn geprüft wird
  if (!begonnen(d, r)) return { korrekturen, zeichen: zeichenMitHaken(zeichen, hakenVon(r), ohneAuto(r)), auto: zeichen };
  const S = summenSoll(d, r);
  for (const art of ['netto', 'ust', 'brutto'] as const) { const st = A.summen[art];
    if (st && treffer(S[art], st.wert) == null) korrekturen.push({ seite: st.seite, rahmen: st.rahmen, text: geld(S[art][0]!), summe: true }); }
  // unten: Zahlbetrag lt. Prüfung (die Rechenleiter der Rechnung)
  const unten = A.summen.brutto ?? A.summen.ust ?? A.summen.netto;
  if (unten && S.zahlbetrag != null) korrekturen.push({ seite: unten.seite, rahmen: [Math.max(0, unten.rahmen[0] - 0.3), unten.rahmen[3] + 0.006, unten.rahmen[2], unten.rahmen[3] + 0.03], text: `Zahlbetrag lt. Prüfung: ${geld(S.zahlbetrag)} €`, summe: true, ohneStrich: true });
  return { korrekturen, zeichen: zeichenMitHaken(zeichen, hakenVon(r), ohneAuto(r)), auto: zeichen };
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
  for (const z of m.zeichen) if (z.ok !== null) aus.push({ seite: z.seite, art: z.ok ? 'haken' : 'kreuz', x0: z.x, y0: z.y - 0.006, x1: z.x + 0.014, y1: z.y + 0.006, farbe: z.ok ? (z.hand ? '#1d4ed8' : '#1f9d4c') : '#e02424' });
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
  // auch Scan oder Foto: „Rechnung der Firma dazulegen“ nimmt PDF, JPG, PNG – angehängt wurde bisher nur ein PDF (15.12.2026)
  'ava.rechnung_firma': { bezug: 'rechnung', bilder: true, braucht: [...BRAUCHT, { objekt: 'rechnung_notiz', feld: 'rechnung', wert: 'id' }],
    marken: (hole, r) => [...markenAus(pruefMarken(abrechnungAus(hole, r), r)), ...notizMarken(hole('rechnung_notiz', 'rechnung', r.id))] },
};

// ---------- Abhaken von Hand (wie bisher): Antippen ✔ → noch mal ✘ → noch mal leer – überall, auch auf den errechneten Zeichen ----------
/** Schlüssel eines Hakens: „Seite|y|x“ (Anteile der Seite), Kreuz mit „|k“, weggetipptes errechnetes Zeichen mit „|w“. */
export const hakenVon = (r: E): string[] => jsonAus<string[]>(r.werte.haken, []).filter((x) => typeof x === 'string');
const teile = (k: string) => { const q = k.split('|'); return { seite: Number(q[0]), y: Number(q[1]), x: Number(q[2]), art: q[3] ?? '' }; };
const basis = (k: string) => k.replace(/\|[kw]$/, '');
const nah = (a: { seite: number; y: number; x: number }, b: { seite: number; y: number; x: number }, dx = 0.03) => a.seite === b.seite && Math.abs(a.y - b.y) < 0.006 && Math.abs(a.x - b.x) < dx;
export const hakenSchluessel = (seite: number, y: number, x: number) => `${seite}|${y.toFixed(4)}|${x.toFixed(4)}`;
/** Errechnete Zeichen aus? Je Rechnung gelöscht (ohne_auto) oder ein Scan – die Texterkennung ist dafür zu unsicher. */
export const ohneAuto = (r: E) => r.werte.ohne_auto === true || !!ausleseVon(r)?.ocr;

/** Was ein Antippen an der Stelle k macht: auf einem Haken von Hand ✔ → ✘ → weg; auf einem errechneten Zeichen ✔ → ✘, ✘/○ → ✔ (von Hand), dann leer;
 *  sonst ein neuer Haken. auto: die errechneten Zeichen (auch die von Hand überdeckten). */
export function hakenWeiter(alt: string[], k: string, auto: Zeichen[]): string[] {
  const B = teile(k);
  const hand = alt.find((h) => nah(teile(h), B));
  const aufAuto = auto.find((z) => !z.hand && nah(z, B));
  if (hand) {
    const t = teile(hand);
    if (t.art === '') return alt.map((h) => (h === hand ? `${basis(hand)}|k` : h));
    if (t.art === 'k') return aufAuto ? alt.map((h) => (h === hand ? `${basis(hand)}|w` : h)) : alt.filter((h) => h !== hand);
    return alt.map((h) => (h === hand ? basis(hand) : h));   // |w: leer → wieder ✔
  }
  if (aufAuto) { const s = hakenSchluessel(aufAuto.seite, aufAuto.y, aufAuto.x); return [...alt, aufAuto.ok === true ? `${s}|k` : s]; }
  return [...alt, k];
}

/** Die Zeichen, wie sie gezeigt und gedruckt werden: errechnete (wenn nicht aus), von Hand überdeckte fallen weg, dazu die von Hand. */
export function zeichenMitHaken(auto: Zeichen[], haken: string[], aus: boolean): Zeichen[] {
  const H = haken.map(teile);
  const a = aus ? [] : auto.filter((z) => !H.some((h) => nah(h, z)));
  return [...a, ...H.filter((h) => h.art !== 'w').map((h) => ({ seite: h.seite, x: h.x, y: h.y, ok: h.art !== 'k', hand: true }))];
}
