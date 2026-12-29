// Honorar (wie bisher, HOAI 2021 Gebäude): Honorar je Auftrag aus anrechenbaren Kosten, Honorarzone und Honorarsatz, je Leistungsphase
// mit ihrem Anteil (§ 34 Abs. 3), Umbauzuschlag (§ 36) und Nebenkosten (§ 14); Abgleich mit der Zeiterfassung; Abschlags- und
// Schlussrechnung aus dem erbrachten Leistungsstand (§ 15). Die Werte der Honorartafel sind Orientierungswerte – das Honorar ist frei
// vereinbar (seit 2021 kein verbindliches Preisrecht). Reine Rechnung, ohne Datenbank.
import { datumText } from '../../kern/datum';
import { anzahlText, rund2, jsonAus } from '../../kern/werttext';
import { zahlLesen } from '../../kern/modell';

/** § 35 Abs. 1 HOAI 2021 – Honorartafel Gebäude: anrechenbare Kosten → je Honorarzone I–V (von, bis) in € netto. */
export const TAFEL: [number, [number, number][]][] = [
  [25000, [[3120, 3657], [3657, 4339], [4339, 5412], [5412, 6094], [6094, 6631]]],
  [35000, [[4217, 4942], [4942, 5865], [5865, 7315], [7315, 8237], [8237, 8962]]],
  [50000, [[5804, 6801], [6801, 8071], [8071, 10066], [10066, 11336], [11336, 12333]]],
  [75000, [[8342, 9776], [9776, 11601], [11601, 14469], [14469, 16293], [16293, 17727]]],
  [100000, [[10790, 12644], [12644, 15005], [15005, 18713], [18713, 21074], [21074, 22928]]],
  [150000, [[15500, 18164], [18164, 21555], [21555, 26883], [26883, 30274], [30274, 32938]]],
  [200000, [[20037, 23480], [23480, 27863], [27863, 34751], [34751, 39134], [39134, 42578]]],
  [300000, [[28750, 33692], [33692, 39981], [39981, 49864], [49864, 56153], [56153, 61095]]],
  [500000, [[45232, 53006], [53006, 62900], [62900, 78449], [78449, 88343], [88343, 96118]]],
  [750000, [[64666, 75781], [75781, 89927], [89927, 112156], [112156, 126301], [126301, 137416]]],
  [1000000, [[83182, 97479], [97479, 115675], [115675, 144268], [144268, 162464], [162464, 176761]]],
  [1500000, [[119307, 139813], [139813, 165911], [165911, 206923], [206923, 233022], [233022, 253527]]],
  [2000000, [[153965, 180428], [180428, 214108], [214108, 267034], [267034, 300714], [300714, 327177]]],
  [3000000, [[220161, 258002], [258002, 306162], [306162, 381843], [381843, 430003], [430003, 467843]]],
  [5000000, [[343879, 402984], [402984, 478207], [478207, 596416], [596416, 671640], [671640, 730744]]],
  [7500000, [[493923, 578816], [578816, 686862], [686862, 856648], [856648, 964694], [964694, 1049587]]],
  [10000000, [[638277, 747981], [747981, 887604], [887604, 1107012], [1107012, 1246635], [1246635, 1356339]]],
  [15000000, [[915129, 1072416], [1072416, 1272601], [1272601, 1587176], [1587176, 1787360], [1787360, 1944648]]],
  [20000000, [[1180414, 1383298], [1383298, 1641513], [1641513, 2047281], [2047281, 2305496], [2305496, 2508380]]],
  [25000000, [[1436874, 1683837], [1683837, 1998153], [1998153, 2492079], [2492079, 2806395], [2806395, 3053358]]],
];
/** § 34 Abs. 3 HOAI – Leistungsbild Gebäude und Innenräume: Anteil der Leistungsphasen in Prozent. */
export const LPH: [string, string, number][] = [['lph1', 'Grundlagenermittlung', 2], ['lph2', 'Vorplanung', 7], ['lph3', 'Entwurfsplanung', 15], ['lph4', 'Genehmigungsplanung', 3],
  ['lph5', 'Ausführungsplanung', 25], ['lph6', 'Vorbereitung der Vergabe', 10], ['lph7', 'Mitwirkung bei der Vergabe', 4], ['lph8', 'Objektüberwachung', 32], ['lph9', 'Objektbetreuung', 2]];
export const ZONEN = ['I', 'II', 'III', 'IV', 'V'];
export const MWST = 19;
/** Stufen eines Auftrags (wie bisher), in dieser Reihenfolge; „abgelehnt“ steht daneben. */
export const STATUS: [string, string][] = [['anfrage', 'Anfrage'], ['angebot', 'Angebot'], ['beauftragt', 'Auftrag'], ['vertrag', 'Vertrag'], ['abrechnung', 'Abrechnung'], ['abgeschlossen', 'Abgeschlossen'], ['abgelehnt', 'abgelehnt']];
/** Hinweis zu einem Auftrag in der Übersicht (wie bisher in der Liste links): seit wann angefragt, nachfassen, Bindefrist, Vertrag fehlt. */
export function honorarHinweis(w: Record<string, unknown>, heute: string): { text: string; art: 'warn' | 'rot' | '' } {
  const st = String(w.status ?? ''), tage = (iso: unknown) => (iso ? Math.round((Date.parse(heute) - Date.parse(String(iso).slice(0, 10))) / 864e5) : null);
  if (st === 'anfrage') { const n = tage(w.anfrage_datum || w.datum); return n == null ? { text: '', art: '' } : { text: `seit ${n} ${n === 1 ? 'Tag' : 'Tagen'}`, art: n > 7 ? 'warn' : '' }; }
  if (st === 'angebot') {
    if (w.angebot_bindefrist && String(w.angebot_bindefrist) < heute) return { text: 'Bindefrist abgelaufen', art: 'rot' };
    if (w.angebot_nachfassen && w.nachfassen_erledigt !== true && String(w.angebot_nachfassen) <= heute) return { text: 'nachfassen', art: 'warn' };
    return { text: w.angebot_gesendet ? `gesendet vor ${anzahlText(tage(w.angebot_gesendet)!, 'Tag', 'Tagen')}` : 'noch nicht gesendet', art: '' };
  }
  if (st === 'beauftragt') return { text: 'Vertrag fehlt', art: 'warn' };
  return { text: '', art: '' };
}
/** Kurzer Hinweis je Auftrag in der Liste links (wie bisher „stufeHinweis“): kurz neben dem Namen, lang beim Darüberfahren. */
export function honorarKurz(w: Record<string, unknown>, heute: string, versionen: number): { kurz: string; lang: string } {
  const st = String(w.status ?? ''), tage = (iso: unknown) => Math.round((Date.parse(heute) - Date.parse(String(iso).slice(0, 10))) / 864e5);
  if (st === 'anfrage') { const d = w.anfrage_datum || w.datum; if (!d) return { kurz: '', lang: '' }; const n = tage(d); return { kurz: `${n} T.`, lang: `Anfrage seit ${n} ${n === 1 ? 'Tag' : 'Tagen'}` }; }
  if (st === 'angebot') {
    const bf = w.angebot_bindefrist ? tage(w.angebot_bindefrist) : null;
    const lang = [versionen ? `${versionen} ${versionen === 1 ? 'Version' : 'Versionen'}` : '', w.angebot_gesendet ? `gesendet ${datumText(w.angebot_gesendet)}` : 'noch nicht gesendet',
      bf == null ? '' : bf > 0 ? 'Bindefrist abgelaufen' : `Bindefrist noch ${-bf} ${bf === -1 ? 'Tag' : 'Tage'}`].filter(Boolean).join(' · ');
    return { kurz: versionen ? `v${versionen}` : w.angebot_gesendet ? 'ges.' : '', lang };
  }
  if (st === 'beauftragt') return { kurz: 'o. Vertrag', lang: 'beauftragt, Vertrag fehlt noch' };
  if (st === 'vertrag' && !(w.vertrag_bh === true && w.vertrag_buero === true)) return { kurz: 'Unterschr.', lang: `Unterschrift fehlt: ${[w.vertrag_bh === true ? '' : 'Bauherr:in', w.vertrag_buero === true ? '' : 'Büro'].filter(Boolean).join(', ')}` };
  return { kurz: '', lang: '' };
}
/** Woher die anrechenbaren Kosten eines Auftrags kommen (wie bisher „MJ-C1“): fest, sobald eine Rechnung gestellt ist; eigener Wert, wenn von
 *  Hand eingetragen; sonst folgen sie der Kostenermittlung (leer oder mit Herkunft „kosten“). */
export function kostenQuelle(kosten: unknown, herkunft: string | undefined, rechnungGestellt: boolean): 'fest' | 'eigen' | 'kosten' {
  if (rechnungGestellt) return 'fest';
  return herkunft === 'kosten' || kosten == null || kosten === '' ? 'kosten' : 'eigen';
}
export const ARTEN: [string, string][] = [['hoai', 'nach HOAI'], ['stunden', 'nach Aufwand (Stunden)'], ['pauschal', 'pauschal']];

const klemme = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Zahl aus einer Eingabe: „850.000,50“, „850000,5“, „1.250.000“ oder 850000.5 – sonst d. */
export function zahl(v: unknown, d = 0): number {
  const x = zahlLesen(typeof v === 'number' ? v : String(v ?? '').replace(/[€%]/g, ''));
  return x != null && Number.isFinite(x) ? x : d;
}

/** Honorarsatz in Worten: 0 Basishonorarsatz, 50 Mittelsatz, 100 oberer Honorarsatz, sonst „x % der Spanne …“. */
export function satzText(satz: number, kurz = false): string {
  if (!satz) return 'Basishonorarsatz';
  if (satz === 50) return 'Mittelsatz';
  if (satz === 100) return 'oberer Honorarsatz';
  return `${String(satz).replace('.', ',')} %${kurz ? ' der Spanne' : ' der Spanne zwischen Basis- und oberem Honorarsatz'}`;
}

/** (von, bis) für anrechenbare Kosten und Honorarzone (1–5), linear zwischen den Tafelwerten (§ 13). Außerhalb der Tafel
 *  (unter 25.000 € / über 25 Mio. €): null – dort ist das Honorar frei zu vereinbaren. */
export function tafel(kosten: number, zone: number): [number, number] | null {
  const w = tafelRoh(kosten, zone); return w && [rund2(w[0]), rund2(w[1])];
}
/** Wie tafel, aber ungerundet – zum Weiterrechnen (Honorar, Mittelsatz): gerundet wird erst das Ergebnis, nicht vorher (sonst 1 Cent daneben). */
function tafelRoh(kosten: number, zone: number): [number, number] | null {
  const z = klemme(Math.round(zone || 3), 1, 5) - 1;
  if (kosten < TAFEL[0]![0] || kosten > TAFEL[TAFEL.length - 1]![0]) return null;
  for (let i = 0; i < TAFEL.length - 1; i++) {
    const [k1, w1] = TAFEL[i]!, [k2, w2] = TAFEL[i + 1]!;
    if (k1 <= kosten && kosten <= k2) { const t = (kosten - k1) / (k2 - k1); return [w1[z]![0] + (w2[z]![0] - w1[z]![0]) * t, w1[z]![1] + (w2[z]![1] - w1[z]![1]) * t]; }
  }
  return null;
}

/** § 33 Abs. 2: Kosten der Technischen Anlagen (KG 400) voll bis 25 % der sonstigen anrechenbaren Kosten, darüber zur Hälfte. */
export function anrechenbar(kg300: number, kg400: number): number {
  const grenze = 0.25 * kg300;
  return rund2(kg300 + Math.min(kg400, grenze) + Math.max(0, kg400 - grenze) * 0.5);
}

/** Leistungsphasen eines Auftrags: beauftragt (an), Anteil laut Vertrag (p) und erbracht (in % der Phase), Notiz zum Stand. */
export interface Phase { an: boolean; p: number; erbracht: number; notiz?: string }
export type Phasen = Record<string, Phase>;
/** Die Phasen aus dem Feld „lph“ (JSON) – leer oder unlesbar: wie ab Werk; Unbekanntes fällt weg, Zahlen in ihren Grenzen. */
export function phasenLesen(text: unknown): Phasen {
  let roh: Record<string, Partial<Phase>> = {};
  const x = jsonAus<unknown>(text, {}); if (x && typeof x === 'object') roh = x as Record<string, Partial<Phase>>;
  const leer = !Object.keys(roh).length;
  return Object.fromEntries(LPH.map(([k, , p]) => { const x = roh[k] ?? {};
    return [k, { an: leer ? true : x.an === true, p: rund2(klemme(zahl(x.p, p), 0, 100)), erbracht: Math.round(klemme(zahl(x.erbracht, 0), 0, 100) * 10) / 10, ...(x.notiz ? { notiz: String(x.notiz).slice(0, 500) } : {}) }]; }));
}

/** Ein Auftrag, wie gerechnet wird (Werte des Eintrags). */
export interface Auftrag { art: string; kosten: number; zone: number; satz: number; umbau: number; lph: Phasen; nk_art: string; nk_p: number; pauschal: number }
export function auftragAus(w: Record<string, unknown>): Auftrag {
  return { art: ['hoai', 'stunden', 'pauschal'].includes(String(w.art)) ? String(w.art) : 'hoai', kosten: rund2(Math.max(0, zahl(w.kosten))), zone: klemme(Math.round(zahl(w.zone, 3)), 1, 5),
    satz: klemme(zahl(w.satz, 0), 0, 100), umbau: klemme(zahl(w.umbau, 0), 0, 100), lph: phasenLesen(w.lph),
    nk_art: w.nk_art === 'aufwand' ? 'aufwand' : 'pauschal', nk_p: klemme(zahl(w.nk_p, 5), 0, 30), pauschal: Math.max(0, zahl(w.pauschal)) };
}

/** Zeiten aus der Zeiterfassung je Tätigkeit (Leistungsphase): Minuten, Kosten (Stunden × Satz der Person), abgerechnet (auf die
 *  Einheit aufgerundet × Stundensatz des Auftrags bzw. der Person). */
export interface Zeitsumme { min: number; kosten: number; abrechnung: number }
export interface Ergebnis {
  art: string; grund: number; spanne: [number, number] | null;
  phasen: { key: string; name: string; vorgabe: number; an: boolean; p: number; erbracht: number; honorar: number; istMin: number; istKosten: number }[];
  summeLph: number; umbau: number; nk: number; netto: number; mwst: number; brutto: number; erbracht: number; istMin: number; istKosten: number; warnungen: string[];
}
const eur = (x: number) => Math.round(x).toLocaleString('de-DE');

/** Honorar eines Auftrags. zeiten: je Tätigkeit (lph1…, sonst) aus der Zeiterfassung; nkAufwand: Nebenkosten nach Aufwand (Summe). */
export function rechne(a: Auftrag, zeiten: Record<string, Zeitsumme> = {}, nkAufwand = 0): Ergebnis {
  const warn: string[] = [];
  const sp = a.art === 'hoai' ? tafelRoh(a.kosten, a.zone) : null;   // ungerundet: gerundet wird erst das Honorar
  if (a.art === 'hoai' && !sp && a.kosten > 0) warn.push('Anrechenbare Kosten außerhalb der Honorartafel (25.000 € bis 25 Mio. €) – Honorar frei vereinbaren.');
  const grund = sp ? rund2(sp[0] + ((sp[1] - sp[0]) * a.satz) / 100) : 0;
  let summeLph = 0, erbracht = 0;
  const phasen = LPH.map(([key, name, vorgabe]) => {
    const x = a.lph[key]!, honorar = x.an && a.art === 'hoai' ? rund2((grund * x.p) / 100) : 0, z = zeiten[key];
    const ph = { key, name, vorgabe, an: x.an, p: x.p, erbracht: x.erbracht, honorar, istMin: z?.min ?? 0, istKosten: rund2(z?.kosten ?? 0) };
    if (honorar && ph.istKosten > honorar) warn.push(`${name}: Aufwand ${eur(ph.istKosten)} € übersteigt das Honorar der Phase (${eur(honorar)} €).`);
    summeLph += honorar; erbracht += (honorar * x.erbracht) / 100;
    return ph;
  });
  const alle = Object.values(zeiten);
  if (a.art === 'pauschal') summeLph = a.pauschal;
  if (a.art === 'stunden') summeLph = alle.reduce((s, z) => s + z.abrechnung, 0);
  summeLph = rund2(summeLph);
  const istMin = alle.reduce((s, z) => s + z.min, 0), istKosten = rund2(alle.reduce((s, z) => s + z.kosten, 0));
  const umbau = a.art === 'hoai' ? rund2((summeLph * a.umbau) / 100) : 0;
  const nk = a.nk_art === 'pauschal' ? rund2(((summeLph + umbau) * a.nk_p) / 100) : rund2(nkAufwand);
  const netto = rund2(summeLph + umbau + nk);
  if (a.art !== 'stunden' && netto && istKosten > summeLph + umbau) warn.push(`Der Aufwand laut Zeiterfassung (${eur(istKosten)} €) übersteigt das Honorar (${eur(summeLph + umbau)} €).`);
  const mwst = rund2((netto * MWST) / 100);
  return { art: a.art, grund, spanne: sp, phasen, summeLph, umbau, nk, netto, mwst, brutto: rund2(netto + mwst), erbracht: rund2(erbracht * (1 + a.umbau / 100)), istMin, istKosten, warnungen: warn };
}

/** Abrechnung je Eintrag auf die Einheit aufrunden (Vorgabe Viertelstunde). */
export const aufrunden = (minuten: number, einheit = 15) => Math.ceil(Math.max(0, minuten) / Math.max(1, einheit)) * Math.max(1, einheit);

export const RE_ART: Record<string, string> = { abschlag: 'Abschlagsrechnung', schluss: 'Schlussrechnung' };
/** Eine frühere Rechnung des Auftrags. zahlung: was darauf gezahlt wurde, netto (Wunsch 17.12.2026, Rechnung wie A494 A10: abgezogen werden
 *  die Zahlungen, nicht die Rechnungen) – null: noch nichts gezahlt (dann zählt die offene Rechnung); ohne das Feld: Stand von vorher. */
export interface Frueher { nr: string; art: string; datum: string; betrag: number; zahlung?: number | null; zahlungBrutto?: number | null; storniert?: boolean }
/** Zusätzliche Arbeiten (Wunsch 17.12.2026): Leistung, Laborkosten, Stunden der Inhaber:in bzw. Mitarbeiter:in – „ohne Berechnung“
 *  steht mit im Ausdruck, zählt aber nicht. Die Nebenkosten (pauschal) gelten auch für sie. */
export interface Zusatz { text: string; menge: number; einheit: string; ep: number; ohne: boolean; betrag: number }
/** Was von einer früheren Rechnung abgeht: gezahlt → die Zahlung (netto); noch offen (oder Stand von vorher) → die Rechnung, damit nichts doppelt gefordert wird; storniert → nichts */
export const abzugVon = (f: Frueher): number => (f.storniert ? 0 : f.zahlung == null ? f.betrag : f.zahlung);
/** Was auf eine Rechnung gezahlt wurde: der Betrag „bezahlt“ (brutto), bei Stand „bezahlt“ ohne Betrag die ganze Rechnung – netto und brutto. */
export function gezahlt(w: { status?: unknown; bezahlt?: unknown; brutto?: unknown }, mwst_p = MWST): { netto: number; brutto: number } | null {
  const b = Number(w.bezahlt) > 0 ? Number(w.bezahlt) : w.status === 'bezahlt' ? Number(w.brutto) || 0 : 0;
  return b > 0 ? { netto: rund2(b / (1 + mwst_p / 100)), brutto: rund2(b) } : null;
}
/** Stand eines Auftrags aus seinen gestellten Rechnungen, die älteste zuerst (29.12.2026): abgerechnet ist die Leistung der letzten (jede steht für alles bis dahin);
 *  offen, was davon noch nicht gezahlt ist. Vorher zählten die Beträge zusammen – der Rest einer nur zum Teil bezahlten Rechnung steht aber in der nächsten noch
 *  einmal und zählte doppelt. Ist die letzte als bezahlt vermerkt, ist ihr Rest erledigt. kum: Leistung bis zu dieser Rechnung, soweit sie sie festhält. */
export function abrechnungsstand(re: { betrag: number; kum: number | null; status?: unknown; bezahlt?: unknown; brutto?: unknown }[], mwst_p = MWST): { netto: number; gezahlt: number; offen: number } {
  const z = re.map((r) => gezahlt(r, mwst_p)), l = re.at(-1), netto = l?.kum ?? rund2(re.reduce((s, r) => s + r.betrag, 0));
  const rest = netto - z.reduce((s, x) => s + (x?.netto ?? 0), 0) - (l?.status === 'bezahlt' ? l.betrag - (z.at(-1)?.netto ?? 0) : 0);
  return { netto, gezahlt: rund2(z.reduce((s, x) => s + (x?.brutto ?? 0), 0)), offen: rund2(Math.max(0, rund2(rest)) * (1 + mwst_p / 100)) };
}
/** Abschlags- bzw. Schlussrechnung (§ 15): die bis heute erbrachte Leistung kumuliert abzüglich der Zahlungen auf die bisherigen Rechnungen
 *  (Stände von vorher: der Rechnungen). anteil: bei Pauschalhonorar der erbrachte Anteil in %; fremd: weiterberechnete Fremdleistungen
 *  kumuliert; zusatz: zusätzliche Arbeiten kumuliert – mit den Leistungsphasen Grundlage der pauschalen Nebenkosten. */
export function abrechnung(a: Auftrag, k: Ergebnis, frueher: Frueher[] = [], anteilPauschal = 0, fremd: { text: string; betrag: number }[] = [], zusatz: Zusatz[] = []) {
  const zeilen = a.art === 'hoai' ? k.phasen.filter((p) => p.an && p.honorar).map((p) => ({ key: p.key, name: p.name, p: p.p, honorar: p.honorar, erbracht: p.erbracht, betrag: rund2((p.honorar * p.erbracht) / 100) })) : [];
  let lph: number, anteil: number | null, umbau = 0;
  if (a.art === 'hoai') { lph = rund2(zeilen.reduce((s, z) => s + z.betrag, 0)); umbau = rund2((lph * a.umbau) / 100); anteil = k.summeLph ? Math.round((lph / k.summeLph) * 1000) / 10 : 0; }
  else if (a.art === 'pauschal') { anteil = Math.round(klemme(anteilPauschal, 0, 100) * 10) / 10; lph = rund2((k.summeLph * anteil) / 100); }
  else { anteil = null; lph = k.summeLph; }
  const zusatzSumme = rund2(zusatz.reduce((s, x) => s + (x.ohne ? 0 : x.betrag), 0)), zwischen = rund2(lph + umbau + zusatzSumme);
  const nk = a.nk_art === 'pauschal' ? rund2((zwischen * a.nk_p) / 100) : k.nk;
  const fremdSumme = rund2(fremd.reduce((s, x) => s + x.betrag, 0));
  const kum = rund2(zwischen + nk + fremdSumme), bisher = rund2(frueher.reduce((s, x) => s + abzugVon(x), 0)), betrag = rund2(kum - bisher), mwst = rund2((betrag * MWST) / 100);
  return { zeilen, anteil, lph, umbau, zusatz, zusatzSumme, zwischen, nk, fremd, fremdSumme, kum, frueher, bisher, betrag, mwst, brutto: rund2(betrag + mwst) };
}

/** Die Honorartafel um die anrechenbaren Kosten (Wunsch 17.12.2026, Rechnung wie A494 A10): Tafelwert darunter, interpolierter Wert,
 *  Tafelwert darüber – je mit Basis-, Mittel- und oberem Satz. null außerhalb der Tafel. */
export function tafelNachbarn(kosten: number, zone: number): { kosten: number; art: 'tafel' | 'wert'; basis: number; mitte: number; oben: number }[] | null {
  const z = klemme(Math.round(zone || 3), 1, 5) - 1, w = tafelRoh(kosten, zone); if (!w) return null;
  // der Mittelsatz wie das Honorar bei 50 % (rechne), damit beide Zahlen gleich sind
  const zeile = (k: number, art: 'tafel' | 'wert', [b, o]: [number, number]) => ({ kosten: k, art, basis: rund2(b), mitte: rund2(b + ((o - b) * 50) / 100), oben: rund2(o) });
  const genau = TAFEL.find(([k]) => k === kosten); if (genau) return [zeile(kosten, 'tafel', genau[1][z]!)];
  const i = TAFEL.findIndex(([k], j) => k < kosten && kosten < (TAFEL[j + 1]?.[0] ?? k));
  const [k1, w1] = TAFEL[i]!;
  const [k2, w2] = TAFEL[i + 1]!;
  return [zeile(k1, 'tafel', w1[z]!), zeile(kosten, 'wert', w), zeile(k2, 'tafel', w2[z]!)];
}

/** Rechnungsnummer aus dem Muster des Büros: „{jahr}-{lfd:03}“ → 2026-007, „HR{jahr2}/{lfd}“ → HR26/7. */
export function reNummer(muster: string, jahr: number, lfd: number): string {
  return (muster || '{jahr}-{lfd:03}').replace(/\{(jahr2?|lfd)(?::0?(\d))?\}/g, (_, n: string, b?: string) => {
    const w = n === 'jahr' ? String(jahr) : n === 'jahr2' ? String(jahr).slice(-2) : String(lfd);
    return b ? w.padStart(Number(b), '0') : w;
  }).slice(0, 40);
}
/** Die nächste Rechnungsnummer im Jahr: höchste vergebene Laufnummer nach dem Muster + 1 – auch über Entwürfe, die ihre Nummer behalten haben, stornierte und
 *  gelöschte (28.12.2026, vorher „Anzahl + 1“: Eine zurückgeholte Rechnung und die nächste bekamen dieselbe Nummer). Passt keine zum Muster, zählt die Anzahl. */
export function naechsteReNummer(muster: string, jahr: number, vergeben: string[]): string {
  const weg = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), M = muster || '{jahr}-{lfd:03}', da = new Set(vergeben);
  const rx = new RegExp(`^${M.split(/(\{lfd(?::0?\d)?\})/).map((t, i) => (i % 2 ? '(\\d+)' : weg(reNummer(t || ' ', jahr, 0).slice(t ? 0 : 1)))).join('')}$`);
  const laufend = vergeben.map((n) => rx.exec(n)?.[1]).filter((x) => x !== undefined).map(Number);
  let lfd = (laufend.length ? Math.max(...laufend) : vergeben.length) + 1;
  while (/\{lfd/.test(M) && da.has(reNummer(M, jahr, lfd))) lfd++;
  return reNummer(M, jahr, lfd);
}

// Fachplaner über unser Büro (Fremdleistungen, wie bisher): ihre Rechnungen an uns laufen eingegangen → geprüft → freigegeben → bezahlt
// (oder abgelehnt). Freigegebene und bezahlte mit „weiterberechnen“ gehen in unsere nächste Rechnung – durchgereicht oder mit Zuschlag;
// vom Bauherrn direkt beauftragte Fachplaner stehen nur zur Koordination dabei und werden nie weiterberechnet.
export const FREMD_LEISTUNGEN = ['Tragwerksplanung', 'Technische Ausrüstung (HLS)', 'Technische Ausrüstung (Elektro)', 'Brandschutz', 'Vermessung', 'Bodengutachten',
  'Bauphysik / Wärmeschutz', 'Schallschutz', 'SiGeKo', 'Freianlagen', 'Prüfstatik'];
export interface Fachplaner { id: string; leistung: string; firma: string; beauftragt: string; weiter: string; zuschlag_p: number; auftrag_netto: number | null }
export interface FremdRechnung { id: string; fremd: string; nr: string; datum: string; netto: number; status: string; weiter: boolean; re: string }
/** Was aus einer Rechnung des Fachplaners in unsere Rechnung geht: netto und Zuschlag. */
export function weiterberechnen(f: Fachplaner, r: FremdRechnung): { netto: number; zuschlag: number } {
  if (f.beauftragt !== 'buero' || f.weiter === 'keine' || !r.weiter || !['freigegeben', 'bezahlt'].includes(r.status)) return { netto: 0, zuschlag: 0 };
  const n = rund2(r.netto); return { netto: n, zuschlag: f.weiter === 'zuschlag' ? rund2((n * f.zuschlag_p) / 100) : 0 };
}
/** Für unsere Rechnung: die weiterzuberechnenden Rechnungen der Fachplaner, kumuliert – schon weiterberechnete (in einer der Rechnungen
 *  bis hierher) und noch offene. neu: noch in keiner unserer Rechnungen. */
export function fremdZeilen(F: Fachplaner[], R: FremdRechnung[], bisher: Set<string>): { id: string; text: string; betrag: number; neu: boolean }[] {
  const tag = (iso: string) => (iso.length >= 10 ? datumText(iso) : '');
  return R.flatMap((r) => {
    const f = F.find((x) => x.id === r.fremd); if (!f || (r.re && !bisher.has(r.re))) return [];
    const w = weiterberechnen(f, r); if (!w.netto) return [];
    const text = [`${f.leistung || 'Fachplanung'}${f.firma ? `, ${f.firma}` : ''}`, r.nr ? `Rechnung ${r.nr}` : '', r.datum ? `vom ${tag(r.datum)}` : ''].filter(Boolean).join(' – ').replace(' – vom', ' vom')
      + (w.zuschlag ? ` (+ ${String(f.zuschlag_p).replace('.', ',')} % Zuschlag)` : '');
    return [{ id: r.id, text, betrag: rund2(w.netto + w.zuschlag), neu: !r.re }];
  });
}
