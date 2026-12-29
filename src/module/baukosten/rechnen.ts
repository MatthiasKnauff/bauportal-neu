// Rechnung der Baukosten (wie bisher „Kosten aus Bauteilen“): je Bauteil des Gebäudemodells Menge × Preis seines Aufbaus (derselbe Preis
// wie an der Karte des Aufbaus), Summen mit Zuschlägen, Kostengruppen nach DIN 276, Genauigkeit und Mittelabfluss.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { aufbauPreis } from '../gebaeudemodell/baukasten';
import { GW } from '../gebaeudewissen/gefuehrt';
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';
import { netzpreisLesen } from '../../kern/preisrecherche';
import { rund2, jsonAus, zahlOderNull } from '../../kern/werttext';

/** Ziel-Band je Stufe (± %, von – bis): OLG Hamm, Beschluss vom 17.09.2020 – 17 U 75/19 (Kostenschätzung 30–40 %, Kostenberechnung 20–25 %,
 *  Kostenanschlag 10–15 %, jeweils bezogen auf die Kostenfeststellung). Kostenrahmen und -voranschlag dort nicht genannt: wie Schätzung bzw.
 *  zwischen Berechnung und Anschlag angenommen. Keine starren Grenzen – bei vereinbarter Kostenobergrenze gilt keine Toleranz;
 *  vgl. OLG Naumburg, Urteil vom 28.02.2018 – 3 U 36/17. */
export const ZIEL: Record<string, [number, number]> = { rahmen: [30, 40], schaetzung: [30, 40], berechnung: [20, 25], voranschlag: [15, 20], anschlag: [10, 15], feststellung: [0, 0] };
export const ZIEL_QUELLE = 'OLG Hamm, Beschluss vom 17.09.2020 – 17 U 75/19; keine starren Grenzen, bei vereinbarter Kostenobergrenze keine Toleranz';
const MARKT = 0.05;                                                  // gemeinsamer Anteil (Markt, Index, Region), trifft alle Zeilen gleich
// Spielraum der Menge je Herkunft (relativ). „wissen“: Bauteile, die aus dem Gebäudewissen geführt werden – ihre Größe ist dort vorerst eine
// Schätzung, kein Aufmaß aus dem Plan; angesetzt wie von Hand, bis das Gebäudewissen den Spielraum der Maße selbst führt.
const MENGE: Record<string, number> = { ifc: 0.05, hand: 0.10, wissen: 0.10 };

/** Vorgaben einer Kostenermittlung, solange nichts eingetragen ist (wie bisher). */
// be (21.12.2026): Baustelleneinrichtung in % von KG 300 + 400 mit Mindestbetrag – nur solange kein Bauteil der KG 391 da ist (Sanierungen;
// beim Neubau legt der Assistent die Baustelleneinrichtung als Bauteil an)
export const VORGABE = { stufe: 'berechnung', risiko: 10, nk: 20, nk_fest: null as number | null, mwst: 19, rate: 3, be: 4, be_min: 1000 };
export type Einstellungen = typeof VORGABE;
export const einstellungen = (w: Werte | undefined): Einstellungen => {
  const z = (k: keyof Einstellungen) => (w?.[k] == null || w[k] === '' ? VORGABE[k] : Number(w[k]));
  return { stufe: String(w?.stufe || VORGABE.stufe), risiko: z('risiko') as number, nk: z('nk') as number, nk_fest: w?.nk_fest == null || w.nk_fest === '' ? null : Number(w.nk_fest),
    mwst: z('mwst') as number, rate: z('rate') as number, be: z('be') as number, be_min: z('be_min') as number };
};

/** Eine Zeile, wie sie aus dem Gebäudemodell kommt – so hält die Kostenermittlung ihren Stand fest (wie bisher „Bauteile übernehmen“). */
export interface Basiszeile {
  schluessel: string; art: string; kg: string; aufbau: string; element: string; name: string; einheit: string; menge: number;
  ep: number | null; epVon: number | null; epBis: number | null; quelle: 'ifc' | 'hand' | 'wissen';
  /** Belegstufe der Menge (A bis D), als der Stand festgehalten wurde – fehlt, wo niemand sagt, woher die Menge kommt */
  stufe?: string;
}
export interface Kostenzeile extends Basiszeile { epModell: number | null; handEp: boolean; /** Den Preis hat eine KI vorgeschlagen (Herkunft am Kostenansatz) */ kiEp?: boolean; betrag: number }
/** Was die Baukosten zu einer Zeile selbst halten: den Preis von Hand. Die Menge steht im Gebäudemodell, mit ihrem Beleg (Plan-Dokument, Punkt 4). */
export interface Ansatz { ep?: number | null; ki?: boolean; /** Spanne eines Preises aus dem Internet */ von?: number; bis?: number }
/** Die Preise von Hand einer Kostenermittlung (Objekt „kostenansatz“), je Kostenzeile. */
export const ansaetzeAus = (zeilen: { werte: Werte; herkunft?: Record<string, string> }[]): Record<string, Ansatz> => Object.fromEntries(zeilen.map((x) => [String(x.werte.schluessel), { ep: x.werte.ep as number | null, ...(x.herkunft?.ep === 'ki' ? { ki: true, ...spanneAus(x.werte) } : {}) }]));
const spanneAus = (w: Werte) => { const n = netzpreisLesen(w.quelle); return n && n.ep === w.ep ? { von: n.von, bis: n.bis } : {}; };
type E = { id: string; werte: Werte };
const EINHEIT: Record<string, string> = { m2: 'm²', m: 'm', stk: 'St', m3: 'm³' };

/** Zeilen aus dem Gebäudemodell wie bisher: je Bauteil eine – Menge, Preis seines Aufbaus je Einheit (Σ Faktor × Preis der Positionen
 *  der Schichten und der immer enthaltenen, auf heute umgerechnet; Spanne von–bis). Ohne Aufbau oder ohne Positionen: ohne Preis. Bauteile im Bestand: keine Zeile. */
export function modellZeilen(bauteile: E[], aufbauten: Record<string, E | undefined>, schichten: E[], kgs: Record<string, E | undefined>,
  positionen: Record<string, Werte | undefined>, faktor: (w: Werte) => number, stufeVon?: (b: E) => string | null): Basiszeile[] {
  const t = (w: Werte | undefined, k: string) => String(w?.[k] ?? '').trim();
  return bauteile.filter((b) => b.werte.zustand !== 'bestand').map((b) => {   // Bestand kostet nichts (Zustand am Bauteil)
    const a = aufbauten[String(b.werte.aufbau ?? '')], eigen = zahlOderNull(b.werte.betrag), pr0 = eigen ? { von: eigen, mittel: eigen, bis: eigen } : a ? aufbauPreis(a, schichten, positionen, faktor) : null;
    const zu = 1 + (Number(b.werte.zuschlag) || 0) / 100, pr = pr0 && { ...pr0, von: pr0.von * zu, mittel: pr0.mittel * zu, bis: pr0.bis * zu };   // Preiszuschlag am Bauteil (z. B. Denkmal)
    const stufe = stufeVon?.(b);
    return { schluessel: b.id, art: t(b.werte, 'art'), kg: t(kgs[String(b.werte.kostengruppe ?? '')]?.werte, 'nummer'), aufbau: t(a?.werte, 'name'), element: t(a?.werte, 'vorlage'),
      name: t(b.werte, 'name'), einheit: EINHEIT[t(b.werte, 'einheit') || 'm2'] ?? t(b.werte, 'einheit'), menge: zahlOderNull(b.werte.menge) ?? 0,
      ep: pr && pr.mittel > 0 ? rund2(pr.mittel) : null, epVon: pr && pr.von > 0 ? rund2(pr.von) : null, epBis: pr && pr.bis > 0 ? rund2(pr.bis) : null,
      quelle: t(b.werte, 'kennung').startsWith(GW) ? 'wissen' : t(b.werte, 'kennung') ? 'ifc' : 'hand', ...(stufe ? { stufe } : {}) };
  });
}

/** Bauteile und Leistungen zusammen (Plan-Dokument: „Kosten, Ausschreibung und Termine lesen die Leistungen“) – eine Leistung in der Gestalt,
 *  in der Kosten und Ausschreibung rechnen: Menge, Einheit, Aufbau mit seinen Positionen, Kostengruppe, wie ein Bauteil. Nichts zählt doppelt: Ein Bauteil,
 *  dessen Herstellung als Leistung dasteht, kostet über diese Leistung (dort steht auch die Kostengruppe, Plan-Dokument Punkt 21) – das Bauteil selbst ist
 *  dann nur der körperliche Teil. „Herstellen“ hat die Art seines Bauteils: Ein neues Fenster zählt in den Kosten bei den Öffnungen und geht wie jedes
 *  Fenster über die Fensterliste ins LV (Entscheidung 07.12.2026), nicht noch einmal aus dem Modell. Was entfällt (Bauteil im
 *  Abbruch, Sammelzeile „Abbruch“ des Raumbuchs), trägt den Aufbau, wie er heute ist: Ihn abzureißen steht als Leistung da – sein eigener Preis wäre der des Neubaus.
 *  Eine Leistung mit Menge 0 („nichts herzustellen“) kostet nichts und kommt nicht ins LV. */
export function postenAus<Z extends { id: string; werte: Werte }>(bauteile: Z[], leistungen: Z[]): Z[] {
  const hergestellt = new Set(leistungen.filter((l) => l.werte.art === 'herstellen' && l.werte.bauteil).map((l) => String(l.werte.bauteil)));
  const artVon = new Map(bauteile.filter((b) => hergestellt.has(b.id)).map((b) => [b.id, b.werte.art]));
  const zurueckgebaut = new Set(leistungen.filter((l) => l.werte.art === 'rueckbau' && l.werte.bauteil).map((l) => String(l.werte.bauteil)));
  const entfaellt = (b: Z) => b.werte.zustand === 'abbruch' && (zurueckgebaut.has(b.id) || String(b.werte.kennung ?? '').startsWith(RAUMBUCH));
  return [...bauteile.filter((b) => !hergestellt.has(b.id) && !entfaellt(b)), ...leistungen.filter((l) => l.werte.menge !== 0).map((l) => ({ ...l, werte: { ...l.werte, art: (l.werte.art === 'herstellen' && artVon.get(String(l.werte.bauteil))) || 'sonstiges', zustand: l.werte.art === 'rueckbau' ? 'abbruch' : '',
    // der Generator nennt die Arbeit an einem Bauteil mit dessen ganzem Aufbau: Positionen stehen nur an dem, was neu dazukommt – der Rest steht schon da
    ...(l.werte.art === 'herstellen' && String(l.werte.kennung ?? '').startsWith(GW) ? { nur_positionen: true } : {}) } }))];
}
/** Kostenzeilen: Preis von Hand aus den Ansätzen (Schlüssel = Bauteil), Betrag = Menge × Preis. */
export const kostenzeilen = (basis: Basiszeile[], ansaetze: Record<string, Ansatz>): Kostenzeile[] => basis.map((z) => {
  const a = ansaetze[z.schluessel] ?? {}, ep = zahlOderNull(a.ep) ?? z.ep;
  // ein Preis der KI bringt seine eigene Spanne mit (oder keine) – die der Positionsdatenbank gehört zu einem anderen Preis
  const ki = a.ki && zahlOderNull(a.ep) != null ? { kiEp: true, epVon: a.von ?? null, epBis: a.bis ?? null } : {};
  return { ...z, ep, epModell: z.ep, handEp: zahlOderNull(a.ep) != null, ...ki, betrag: rund2(z.menge * (ep ?? 0)) };
});

/** Festgehaltener Stand einer Kostenermittlung (Feld „stand“) – null, solange keiner festgehalten ist. */
export function standLesen(json: unknown): Basiszeile[] | null {
  if (json == null || json === '') return null;
  const z = jsonAus<unknown>(json, null); return Array.isArray(z) ? (z as Basiszeile[]) : null;
}
/** Weicht das Modell vom festgehaltenen Stand ab (Bauteile, Mengen, Aufbauten, Preise)? Ändert sich nur, wie sicher eine Menge ist, zählt das nicht als Änderung (wie im LV). */
export const standGeaendert = (stand: Basiszeile[], modell: Basiszeile[]): boolean => {
  const sortiert = (z: Basiszeile[]) => JSON.stringify([...z].sort((a, b) => a.schluessel.localeCompare(b.schluessel)).map((x) => ({ ...x, stufe: undefined })));   // die Reihenfolge der Bauteile zählt nicht
  return sortiert(stand) !== sortiert(modell);
};

/** Bereiche wie bisher (umschaltbar statt der Kostengruppen): Rohbau, Öffnungen, Weitere – nach der Bauteilart. */
export const BEREICHE: Record<string, string> = { aussenwand: 'Rohbau', innenwand: 'Rohbau', decke: 'Rohbau', dach: 'Rohbau', bodenplatte: 'Rohbau', fundament: 'Rohbau',
  stuetze: 'Rohbau', treppe: 'Rohbau', fenster: 'Öffnungen – Fenster und Türen', tuer: 'Öffnungen – Fenster und Türen' };
export const bereichVon = (z: Basiszeile) => BEREICHE[z.art] ?? 'Weitere';

export interface Genauigkeit {
  unten: number; oben: number; minus: number; plus: number; ampel: 'gruen' | 'gelb' | 'rot'; ziel: [number, number];
  teile: { preise: number; markt: number; mengen: number }; offen: number; besser: string[];
}
export interface Ergebnis {
  zeilen: Kostenzeile[]; kg300: number; kg400: number; extra: number; bauwerk: number; risiko: number; nk: number; total: number; mwst: number; brutto: number;
  be: number;   // Baustelleneinrichtung als Zuschlag (in kg300 enthalten) – 0, wenn das Modell sie als Bauteil hat
  kg2: Record<string, number>; kg1: Record<string, number>; /** Zeilen ohne Kostengruppe (in extra enthalten) – sie stehen in der Ansicht DIN 276 als eigene Zeile, sonst ergäben die Zeilen nicht die Summe */ ohneKg: number; genau: Genauigkeit | null;
}

/** Summen (netto) mit Zuschlägen, Kostengruppen 2. Ebene (300/400) und 1. Ebene, Genauigkeit. Zeilen der KG 700 (z. B. aus einer
 *  Excel-Liste) sind die Baunebenkosten selbst – die Prozent gelten nur ohne sie; ein fester Betrag gilt immer. */
export function rechnen(zeilen: Kostenzeile[], e: Einstellungen): Ergebnis {
  let k3 = 0, k4 = 0, k7 = 0, extra = 0, ohneKg = 0;
  const kg2: Record<string, number> = {}, kg1: Record<string, number> = {};
  for (const z of zeilen) {
    const k = z.kg;
    if (k.length === 3 && (k[0] === '3' || k[0] === '4')) { kg2[`${k.slice(0, 2)}0`] = rund2((kg2[`${k.slice(0, 2)}0`] ?? 0) + z.betrag); if (k[0] === '3') k3 += z.betrag; else k4 += z.betrag; }
    else if (k[0] === '7') k7 += z.betrag;
    else extra += z.betrag;
    const h = /^\d/.test(k) ? `${k[0]}00` : '';
    if (h) kg1[h] = rund2((kg1[h] ?? 0) + z.betrag); else ohneKg += z.betrag;
  }
  // Baustelleneinrichtung als Zuschlag, solange keine Zeile der KG 391 da ist – gehört zur KG 390 (DIN 276); nicht bei einer Excel-Kostenliste (die hat ihre eigenen Beträge)
  const be = k3 + k4 > 0 && !zeilen.some((z) => z.kg.startsWith('391') || z.art === 'excel') ? rund2(Math.max(e.be_min, (k3 + k4) * e.be / 100)) : 0;
  if (be) { k3 += be; kg2['390'] = rund2((kg2['390'] ?? 0) + be); kg1['300'] = rund2((kg1['300'] ?? 0) + be); }
  // jede Zeile gerundet, die Summen daraus – sonst ergaben netto und Umsatzsteuer manchmal einen Cent mehr oder weniger als brutto (29.12.2026)
  const bau = rund2(k3 + k4), risiko = rund2((bau + extra) * e.risiko / 100);
  const nk = rund2(e.nk_fest != null ? e.nk_fest : zeilen.some((z) => z.kg[0] === '7') ? k7 : (bau + extra + risiko) * e.nk / 100);
  const total = rund2(bau + extra + risiko + nk), mwst = rund2(total * e.mwst / 100);
  return { zeilen, kg300: rund2(k3), kg400: rund2(k4), extra: rund2(extra), bauwerk: bau, risiko, nk, total,
    mwst, brutto: rund2(total + mwst), kg2, kg1, ohneKg: rund2(ohneKg), genau: genau(zeilen, e.stufe, bau + extra), be };
}

/** Band um die Summe der Bauteile (90 %): Preise je Zeile unabhängig (Spanne von–bis ≈ 90 %-Band, von Hand 5 %, ohne Spanne 15 % – so auch ein Preis der KI: Ein Vorschlag ist kein Angebot; mit weiterer Spanne aus dem Internet entsprechend mehr, 29.12.2026), dazu der
 *  gemeinsame Marktanteil und die Mengen je Herkunft. Zeilen ohne Preis sind offen. Was das Band am meisten verkleinert, steht in „besser“.
 *  Streng (20.12.2026): Grün gibt es nur ohne offene Zeilen – sonst höchstens gelb. */
export function genau(zeilen: Kostenzeile[], stufe: string, summe: number): Genauigkeit | null {
  const offen = zeilen.filter((z) => z.ep == null);
  if (summe <= 0) return null;
  let vp = 0, vm = 0;
  const beitrag: [number, string][] = [];
  for (const z of zeilen) {
    if (z.betrag <= 0) continue;
    const ep = z.ep || 1;
    const spanne = z.epVon != null && z.epBis != null && z.epBis > z.epVon ? (z.epBis - z.epVon) / 3.29 / ep : 0.15;
    // ein paar Fundstellen im Netz, die sich zufällig einig sind, machen keinen sicheren Preis: nie genauer als ohne Spanne
    const sp = z.kiEp ? Math.max(0.15, spanne) : z.handEp ? 0.05 : spanne;
    const sm = MENGE[z.quelle] ?? 0.10;
    const p = (z.betrag * sp) ** 2, m = (z.betrag * sm) ** 2;
    vp += p; vm += m; beitrag.push([p + m, z.name]);
  }
  const vmarkt = (summe * MARKT) ** 2, s = Math.sqrt(vp + vm + vmarkt);
  const unten = summe - 1.645 * s, oben = summe + 1.645 * s, pz = (v: number) => Math.round(1000 * v / summe) / 10;
  const ziel = ZIEL[stufe] ?? [20, 25], weit = Math.max(pz(summe - unten), pz(oben - summe));
  const besser = [...new Set(offen.map((z) => `„${z.name}“: ${z.aufbau ? 'Preis eintragen' : 'Aufbau wählen'}`))].slice(0, 3);
  for (const [, name] of beitrag.sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, 3 - besser.length))) besser.push(`„${name}“ genauer fassen (Menge prüfen, Preis anfragen)`);
  const band = weit <= ziel[0] ? 'gruen' : weit <= ziel[1] ? 'gelb' : 'rot';
  return { unten: rund2(unten), oben: rund2(oben), minus: pz(summe - unten), plus: pz(oben - summe), ampel: band === 'gruen' && offen.length ? 'gelb' : band, ziel,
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
    return { monat, betrag: rund2(v), mitSteigerung: rund2(mit), kumuliert: rund2(kum) };
  });
}
