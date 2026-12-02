// Rechnung der Baukosten (wie bisher „Kosten aus Bauteilen“): je Bauteil des Gebäudemodells Menge × Preis seines Aufbaus (derselbe Preis
// wie an der Karte des Aufbaus), Summen mit Zuschlägen, Kostengruppen nach DIN 276, Genauigkeit und Mittelabfluss.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { aufbauPreis } from '../gebaeudemodell/baukasten';

/** Ziel-Band je Stufe (± %, von – bis): OLG Hamm, Beschluss vom 17.09.2020 – 17 U 75/19 (Kostenschätzung 30–40 %, Kostenberechnung 20–25 %,
 *  Kostenanschlag 10–15 %, jeweils bezogen auf die Kostenfeststellung). Kostenrahmen und -voranschlag dort nicht genannt: wie Schätzung bzw.
 *  zwischen Berechnung und Anschlag angenommen. Keine starren Grenzen – bei vereinbarter Kostenobergrenze gilt keine Toleranz;
 *  vgl. OLG Naumburg, Urteil vom 28.02.2018 – 3 U 36/17. */
export const ZIEL: Record<string, [number, number]> = { rahmen: [30, 40], schaetzung: [30, 40], berechnung: [20, 25], voranschlag: [15, 20], anschlag: [10, 15], feststellung: [0, 0] };
export const ZIEL_QUELLE = 'OLG Hamm, Beschluss vom 17.09.2020 – 17 U 75/19; keine starren Grenzen, bei vereinbarter Kostenobergrenze keine Toleranz';
const MARKT = 0.05;                                                  // gemeinsamer Anteil (Markt, Index, Region), trifft alle Zeilen gleich
const MENGE: Record<string, number> = { ifc: 0.05, hand: 0.10 };      // Spielraum der Menge je Herkunft (relativ)

/** Vorgaben einer Kostenermittlung, solange nichts eingetragen ist (wie bisher). */
export const VORGABE = { stufe: 'berechnung', risiko: 10, nk: 20, nk_fest: null as number | null, mwst: 19, rate: 3 };
export type Einstellungen = typeof VORGABE;
export const einstellungen = (w: Werte | undefined): Einstellungen => {
  const z = (k: keyof Einstellungen) => (w?.[k] == null || w[k] === '' ? VORGABE[k] : Number(w[k]));
  return { stufe: String(w?.stufe || VORGABE.stufe), risiko: z('risiko') as number, nk: z('nk') as number, nk_fest: w?.nk_fest == null || w.nk_fest === '' ? null : Number(w.nk_fest),
    mwst: z('mwst') as number, rate: z('rate') as number };
};

export interface Kostenzeile {
  schluessel: string; kg: string; aufbau: string; element: string; name: string; einheit: string;
  menge: number; mengeModell: number; handMenge: boolean;
  ep: number | null; epVon: number | null; epBis: number | null; handEp: boolean;
  betrag: number; quelle: 'ifc' | 'hand';
}
export interface Ansatz { ep?: number | null; menge?: number | null }
type E = { id: string; werte: Werte };
const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;
const EINHEIT: Record<string, string> = { m2: 'm²', m: 'm', stk: 'St', m3: 'm³' };

/** Kostenzeilen wie bisher: je Bauteil des Modells eine Zeile – Menge × Preis seines Aufbaus je Einheit (Σ Faktor × Preis der Positionen
 *  der Schichten und der immer enthaltenen, auf heute umgerechnet; Spanne von–bis). Ohne Aufbau oder ohne Positionen: offen.
 *  Menge und Preis von Hand aus den Ansätzen (Schlüssel = Bauteil). */
export function kostenzeilen(bauteile: E[], aufbauten: Record<string, E | undefined>, schichten: E[], kgs: Record<string, E | undefined>,
  positionen: Record<string, Werte | undefined>, faktor: (w: Werte) => number, ansaetze: Record<string, Ansatz>): Kostenzeile[] {
  const t = (w: Werte | undefined, k: string) => String(w?.[k] ?? '').trim();
  return bauteile.map((b) => {
    const a = aufbauten[String(b.werte.aufbau ?? '')], pr = a ? aufbauPreis(a, schichten, positionen, faktor) : null, an = ansaetze[b.id] ?? {};
    const epModell = pr && pr.mittel > 0 ? r2(pr.mittel) : null, mengeModell = n(b.werte.menge) ?? 0;
    const ep = n(an.ep) ?? epModell, menge = n(an.menge) ?? mengeModell;
    return { schluessel: b.id, kg: t(kgs[String(b.werte.kostengruppe ?? '')]?.werte, 'nummer'), aufbau: t(a?.werte, 'name'), element: t(a?.werte, 'vorlage'),
      name: t(b.werte, 'name'), einheit: EINHEIT[t(b.werte, 'einheit') || 'm2'] ?? t(b.werte, 'einheit'), menge, mengeModell, handMenge: n(an.menge) != null,
      ep, epVon: pr && pr.von > 0 ? r2(pr.von) : null, epBis: pr && pr.bis > 0 ? r2(pr.bis) : null, handEp: n(an.ep) != null,
      betrag: r2(menge * (ep ?? 0)), quelle: t(b.werte, 'kennung') ? 'ifc' : 'hand' };
  });
}

export interface Genauigkeit {
  unten: number; oben: number; minus: number; plus: number; ampel: 'gruen' | 'gelb' | 'rot'; ziel: [number, number];
  teile: { preise: number; markt: number; mengen: number }; offen: number; besser: string[];
}
export interface Ergebnis {
  zeilen: Kostenzeile[]; kg300: number; kg400: number; extra: number; bauwerk: number; risiko: number; nk: number; total: number; mwst: number; brutto: number;
  kg2: Record<string, number>; kg1: Record<string, number>; genau: Genauigkeit | null;
}

/** Summen (netto) mit Zuschlägen, Kostengruppen 2. Ebene (300/400) und 1. Ebene, Genauigkeit. */
export function rechnen(zeilen: Kostenzeile[], e: Einstellungen): Ergebnis {
  let k3 = 0, k4 = 0, extra = 0;
  const kg2: Record<string, number> = {}, kg1: Record<string, number> = {};
  for (const z of zeilen) {
    const k = z.kg;
    if (k.length === 3 && (k[0] === '3' || k[0] === '4')) { kg2[`${k.slice(0, 2)}0`] = r2((kg2[`${k.slice(0, 2)}0`] ?? 0) + z.betrag); if (k[0] === '3') k3 += z.betrag; else k4 += z.betrag; }
    else extra += z.betrag;
    const h = /^\d/.test(k) ? `${k[0]}00` : '';
    if (h) kg1[h] = r2((kg1[h] ?? 0) + z.betrag);
  }
  const bau = k3 + k4, risiko = (bau + extra) * e.risiko / 100;
  const nk = e.nk_fest != null ? e.nk_fest : (bau + extra + risiko) * e.nk / 100;
  const total = bau + extra + risiko + nk;
  return { zeilen, kg300: r2(k3), kg400: r2(k4), extra: r2(extra), bauwerk: r2(bau), risiko: r2(risiko), nk: r2(nk), total: r2(total),
    mwst: r2(total * e.mwst / 100), brutto: r2(total * (1 + e.mwst / 100)), kg2, kg1, genau: genau(zeilen, e.stufe, bau + extra) };
}

/** Band um die Summe der Bauteile (90 %): Preise je Zeile unabhängig (Spanne von–bis ≈ 90 %-Band, von Hand 5 %, ohne Spanne 15 %), dazu der
 *  gemeinsame Marktanteil und die Mengen je Herkunft. Zeilen ohne Preis sind offen. Was das Band am meisten verkleinert, steht in „besser“. */
export function genau(zeilen: Kostenzeile[], stufe: string, summe: number): Genauigkeit | null {
  const offen = zeilen.filter((z) => z.ep == null);
  if (summe <= 0) return null;
  let vp = 0, vm = 0;
  const beitrag: [number, string][] = [];
  for (const z of zeilen) {
    if (z.betrag <= 0) continue;
    const ep = z.ep || 1;
    const sp = z.handEp ? 0.05 : z.epVon != null && z.epBis != null && z.epBis > z.epVon ? (z.epBis - z.epVon) / 3.29 / ep : 0.15;
    const sm = MENGE[z.quelle] ?? 0.10;
    const p = (z.betrag * sp) ** 2, m = (z.betrag * sm) ** 2;
    vp += p; vm += m; beitrag.push([p + m, z.name]);
  }
  const vmarkt = (summe * MARKT) ** 2, s = Math.sqrt(vp + vm + vmarkt);
  const unten = summe - 1.645 * s, oben = summe + 1.645 * s, pz = (v: number) => Math.round(1000 * v / summe) / 10;
  const ziel = ZIEL[stufe] ?? [20, 25], weit = Math.max(pz(summe - unten), pz(oben - summe));
  const besser = [...new Set(offen.map((z) => `„${z.name}“: ${z.aufbau ? 'Preis eintragen' : 'Aufbau wählen'}`))].slice(0, 3);
  for (const [, name] of beitrag.sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, 3 - besser.length))) besser.push(`„${name}“ genauer fassen (Menge prüfen, Preis anfragen)`);
  return { unten: r2(unten), oben: r2(oben), minus: pz(summe - unten), plus: pz(oben - summe), ampel: weit <= ziel[0] ? 'gruen' : weit <= ziel[1] ? 'gelb' : 'rot', ziel,
    teile: { preise: pz(1.645 * Math.sqrt(vp)), markt: pz(1.645 * Math.sqrt(vmarkt)), mengen: pz(1.645 * Math.sqrt(vm)) }, offen: offen.length, besser };
}

export interface Leistung { name: string; anfang: string; ende: string }
export interface Monat { monat: string; betrag: number; mitSteigerung: number; kumuliert: number }
/** Mittelabfluss: Basis (Bauteile + Unvorhergesehenes) über die Leistungen verteilt – Gewicht ihre Dauer in Kalendertagen, je Monat anteilig
 *  nach Tagen; mit Preissteigerung je Jahr ab heute (Mitte des Monats). */
export function mittelabfluss(basis: number, leistungen: Leistung[], rate: number, heute: string): Monat[] {
  const tag = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const L = leistungen.filter((l) => l.anfang && l.ende && tag(l.ende) >= tag(l.anfang)).map((l) => ({ a: tag(l.anfang), b: tag(l.ende) }));
  const summe = L.reduce((s, l) => s + l.b - l.a + 1, 0);
  if (!summe) return [];
  const monate = new Map<string, number>();
  for (const l of L) {
    const jeTag = basis / summe;
    for (let t = l.a; t <= l.b; t++) { const m = new Date(t * 864e5).toISOString().slice(0, 7); monate.set(m, (monate.get(m) ?? 0) + jeTag); }
  }
  let kum = 0;
  const h = tag(heute);
  return [...monate].sort((x, y) => x[0].localeCompare(y[0])).map(([monat, v]) => {
    const mit = v * (1 + rate / 100) ** Math.max(0, (tag(`${monat}-15`) - h) / 365.25);
    kum += mit;
    return { monat, betrag: r2(v), mitSteigerung: r2(mit), kumuliert: r2(kum) };
  });
}
