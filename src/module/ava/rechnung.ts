// Ausschreibung: Summen und Wertung – reine Rechnung, im Browser, auf dem Server und in den Tests gleich.
import { datumText } from '../../kern/datum';
import type { Werte } from '../../kern/modell';
import { nachOz } from '../../kern/oz';
import { mengeVon, nachKennung } from '../../kern/lvarten';
export { istZuschlag, mengeVon, nachKennung, zuschlagAuf } from '../../kern/lvarten';
import { zaehltZurSumme } from '../../kern/lvarten';
export { nachOz, ozVergleich } from '../../kern/oz';

type E = { id: string; werte: Werte };
/** Positionen, die in die Summe eingehen: Bedarfs- und Alternativpositionen nicht (sie stehen nur mit EP im LV), Titel und Hinweise ohnehin nicht. */
export const zaehlt = (p: E) => zaehltZurSumme(p.werte);
export const zahl = (w: unknown): number => (typeof w === 'number' ? w : Number(String(w ?? '').replace(/\./g, '').replace(',', '.')) || 0);
export const gp = (menge: unknown, ep: unknown) => Math.round(zahl(menge) * zahl(ep) * 100) / 100;
/** GP einer Position mit Menge und EP aus derselben Quelle (LV, Angebot, Auftrag, Aufmaß) – Zuschlagspositionen rechnen auf ihre Positionen. */
export const gpVon = <T extends E>(q: T, alle: ReadonlyMap<string, T>, menge: (y: T) => number, ep: (y: T) => number | null): number =>
  gp(mengeVon(q, alle, menge, ep), ep(q) ?? 0);
/** Menge und EP, wie sie im LV stehen (Schätzung). */
export const lvMenge = (y: E) => zahl(y.werte.menge);
export const lvEp = (y: E) => (y.werte.ep == null || y.werte.ep === '' ? null : zahl(y.werte.ep));

/** OZ für eine neue Position: hinter der letzten Position des LV, in Zehnerschritten mit gleicher Stellenzahl (01.0030 → 01.0040). */
export function naechsteOz(positionen: E[]): string {
  const letzte = nachOz(positionen.filter((p) => p.werte.oz)).at(-1);
  if (!letzte) return '01.0010';
  const teile = String(letzte.werte.oz).split('.');
  if (letzte.werte.art === 'titel') return `${teile.join('.')}.${'0010'}`;
  const ende = teile.pop()!, n = Number(ende);
  return Number.isNaN(n) ? '' : [...teile, String(n + 10).padStart(ende.length, '0')].join('.');
}

/** Summe eines LV mit den geschätzten Preisen. */
export const summeGeschaetzt = (positionen: E[]) => { const alle = nachKennung(positionen); return Math.round(positionen.filter(zaehlt).reduce((s, p) => s + gpVon(p, alle, lvMenge, lvEp), 0) * 100) / 100; };

export interface Wertung { angebot: string; netto: number; nachLass: number; fehlend: number; rang: number | null }
/**
 * Preisspiegel: je Angebot die Summe (Menge × EP der Bieter:in), nach Nachlass, wie viele Preise fehlen – und der Rang
 * (nur gewertete Angebote, die günstigste Summe nach Nachlass zuerst).
 */
export function wertung(positionen: E[], angebote: E[], preis: (angebot: string, position: string) => number | null): Wertung[] {
  const zaehlende = positionen.filter(zaehlt), alle = nachKennung(positionen);
  const w = angebote.map((a) => {
    let netto = 0, fehlend = 0;
    const ep = (y: E) => preis(a.id, y.id);
    for (const p of zaehlende) { const e = ep(p); if (e == null) fehlend++; else netto += gpVon(p, alle, lvMenge, ep); }
    netto = Math.round(netto * 100) / 100;
    // Nachlass in % und/oder als fester Betrag € (wie bisher) – erst %, dann €
    return { angebot: a.id, netto, nachLass: Math.round((netto * (1 - zahl(a.werte.nachlass) / 100) - zahl(a.werte.nachlass_eur)) * 100) / 100, fehlend, rang: null as number | null, aus: a.werte.ausgeschlossen === true };
  });
  [...w].filter((x) => !x.aus && x.netto > 0).sort((a, b) => a.nachLass - b.nachLass).forEach((x, i) => { x.rang = i + 1; });
  return w.map(({ aus: _aus, ...x }) => x);
}

/** Je Position der günstigste Preis unter den gewerteten Angeboten (für die Markierung im Preisspiegel). */
export function guenstigster(positionen: E[], angebote: E[], preis: (angebot: string, position: string) => number | null): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of positionen) for (const a of angebote.filter((x) => x.werte.ausgeschlossen !== true)) {
    const ep = preis(a.id, p.id);
    if (ep != null && ep > 0 && (!m.has(p.id) || ep < m.get(p.id)!)) m.set(p.id, ep);
  }
  return m;
}

// ---------- Rechnungen: die Rechenleiter (wie im bisherigen Bauportal, Variante B – so rechnet die VOB/B) ----------
export const UST = 0.19;
export const BAUABZUG = 0.15;
/** schalter: Schlüssel des Abzugs (je Rechnung an/aus); aus: in dieser Rechnung nicht abgezogen; abweichend: anders als im Auftrag. */
export interface Leiterzeile { titel: string; betrag: number; summe?: boolean; hinweis?: boolean; schalter?: string; aus?: boolean; abweichend?: boolean;
  /** ziehbar auf die andere Seite der Umsatzsteuer (wie bisher): eigener Abzug des Auftrags oder nur dieser Rechnung */
  zug?: { art: 'auftrag' | 'rechnung'; id: string; seite: 'netto' | 'brutto' } }

// ---------- Abzüge als Rechenleiter (wie im bisherigen Bauportal, ava_abzuege.py – Wunsch 09.12.2026: „deutlich flexibler“) ----------
/** Eigener Abzug des Auftrags: Umlage netto (Bauwasser, Baustrom …) oder Abzug brutto (Gegenforderung, Aufrechnung …), in % oder €. */
export interface EigenerAbzug { id: string; name: string; seite: 'netto' | 'brutto'; typ: 'pct' | 'eur'; wert: number; an: boolean }
/** Die Abzüge des Auftrags (Feld abzuege am LV): eigene Zeilen, Reihenfolge, feste Bausteine aus. */
export interface AbzugsLeiter { eigen: EigenerAbzug[]; aus: string[] }
/** Abzüge einer Rechnung (Feld abzug): je Zeile an/aus abweichend vom Auftrag und Abzüge nur bei dieser Rechnung. */
export interface RechnungsAbzug { an: Record<string, boolean>; eigen: { id: string; text: string; typ: 'pct' | 'eur'; wert: number; seite: 'netto' | 'brutto' }[] }
/** Häufige Umlagen als eigene Knöpfe (wie bisher, auch im LV-Vordruck). */
export const UMLAGEN = ['Bauwasser', 'Baustrom', 'Bauwesenversicherung', 'Baureinigung', 'Baubeschilderung'];
/** Feste Bausteine, die sich je Auftrag und je Rechnung ab- und zuschalten lassen. */
export const FESTE_ABZUEGE: Record<string, string> = { nachlass: 'Nachlass', einbehalt: 'Sicherheitseinbehalt', vorher: 'bisherige Zahlungen', strafe: 'Vertragsstrafe', bauabzug: 'Bauabzugsteuer', skonto: 'Skonto' };
const jsonAus = <T,>(w: unknown, leer: T): T => { if (typeof w !== 'string' || !w.trim()) return leer; try { return { ...leer, ...(JSON.parse(w) as object) } as T; } catch { return leer; } };
export const leiterAus = (w: unknown): AbzugsLeiter => { const l = jsonAus<AbzugsLeiter>(w, { eigen: [], aus: [] });
  return { eigen: (Array.isArray(l.eigen) ? l.eigen : []).filter((z) => z && typeof z.id === 'string').map((z) => ({ id: z.id, name: String(z.name || 'Abzug'), seite: z.seite === 'brutto' ? 'brutto' : 'netto', typ: z.typ === 'eur' ? 'eur' : 'pct', wert: zahl(z.wert), an: z.an !== false })),
    aus: Array.isArray(l.aus) ? l.aus.map(String) : [] }; };
export const rechnungsAbzugAus = (w: unknown): RechnungsAbzug => { const r = jsonAus<RechnungsAbzug>(w, { an: {}, eigen: [] });
  return { an: r.an && typeof r.an === 'object' ? Object.fromEntries(Object.entries(r.an).filter(([, v]) => typeof v === 'boolean')) : {},
    eigen: (Array.isArray(r.eigen) ? r.eigen : []).filter((z) => z && typeof z.id === 'string').map((z) => ({ id: z.id, text: String(z.text ?? ''), typ: z.typ === 'eur' ? 'eur' : 'pct', wert: zahl(z.wert), seite: z.seite === 'brutto' ? 'brutto' : 'netto' })) }; };
/** Was im LV (Vertragsbedingungen) und im Auftrag (Nachlass, Skonto) für die Rechnungen gilt. */
export interface Bedingungen {
  nachlass: number; nachlassEur?: number; skonto?: number; skontoTage?: number; skontoArt?: string;
  abzuege?: AbzugsLeiter;   // eigene Abzüge des Auftrags, feste aus
  ve?: number; veForm?: string; ma?: number; maForm?: string;   // Sicherheiten in % (ohne Angabe: 5 % bzw. wie Vertragserfüllung)
  veAbgeloest?: boolean; maAbgeloest?: boolean;                  // Bürgschaft eingegangen: kein Einbehalt (vorher schon)
  abnahme?: string; gewaehrleistungJahre?: number;
  bauabzug?: boolean; freistellungBis?: string;
  strafe?: number; strafeMax?: number; strafeTagart?: string; fertigstellung?: string;
  vorherFrei?: number;   // Zahlungen ohne Rechnung hier (netto) – zählen als „bisherige Zahlungen“ der Abschlags- und Schlussrechnungen
}
/** Die Bedingungen aus den Werten von LV und beauftragtem Angebot. */
/** Netto einer Zahlung ohne Rechnung: eingetragen, sonst aus brutto mit der Umsatzsteuer. */
export const zahlungNetto = (z: Werte) => (z.netto != null && z.netto !== '' ? zahl(z.netto) : r2(zahl(z.brutto) / (1 + UST)));
export const bedingungenAus = (lv: Werte = {}, auftrag: Werte = {}, zahlungen: Werte[] = []): Bedingungen => ({
  vorherFrei: r2(zahlungen.reduce((s, z) => s + zahlungNetto(z), 0)),
  nachlass: zahl(auftrag.nachlass), nachlassEur: zahl(auftrag.nachlass_eur), abzuege: leiterAus(lv.abzuege), skonto: zahl(auftrag.skonto), skontoTage: zahl(auftrag.skonto_tage), skontoArt: String(auftrag.skonto_art ?? 'kt'),
  ve: lv.ve_prozent == null || lv.ve_prozent === '' ? undefined : zahl(lv.ve_prozent), veForm: String(lv.ve_form ?? 'einbehalt'),
  ma: lv.ma_prozent == null || lv.ma_prozent === '' ? undefined : zahl(lv.ma_prozent), maForm: String(lv.ma_form ?? 'einbehalt'),
  veAbgeloest: lv.ve_form === 'buergschaft' && !!lv.ve_eingang, maAbgeloest: lv.ma_form === 'buergschaft' && !!lv.ma_eingang,
  abnahme: String(lv.abnahme ?? ''), gewaehrleistungJahre: lv.gewaehrleistung_jahre == null || lv.gewaehrleistung_jahre === '' ? 4 : zahl(lv.gewaehrleistung_jahre),
  bauabzug: lv.bauabzug === true, freistellungBis: String(lv.freistellung_bis ?? ''),
  strafe: zahl(lv.strafe_prozent), strafeMax: zahl(lv.strafe_max), strafeTagart: String(lv.strafe_tagart ?? 'wt'), fertigstellung: String(lv.ausfuehrung_ende ?? ''),
});
const prozent = (x: number) => String(x).replace('.', ',');
/** Rechnungen, die für sich stehen (keine Kette, kein Aufmaß, kein „bisher“): Stundenlohn, Einzelrechnung ohne LV und die Freigabe der
 *  Sicherheit (VOB/B § 17, wie bisher: Austausch gegen Bürgschaft oder Rückgabe nach Ablauf der Verjährung – eigene Rechnung über den
 *  freigegebenen Einbehalt, ohne Nachlass, ohne Einbehalt, ohne Skonto). */
export const EINZELN: ReadonlySet<string> = new Set(['stundenlohn', 'einzel', 'sicherheit']);
const r2 = (x: number) => Math.round(x * 100) / 100;
/** Reihenfolge der Rechnungen eines Auftrags: die laufende Nummer (beim Anlegen vergeben, danach fest) – nie Datum oder Rechnungsnummer,
 *  sonst rutschte eine neue Rechnung vor geprüfte (Fehler 09.12.2026). */
export const nachLfd = (a: E, b: E): number => (Number(a.werte.lfd) || Infinity) - (Number(b.werte.lfd) || Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Gilt der Abzug k in dieser Rechnung? Die Rechnung geht vor, sonst der Auftrag (Bauabzugsteuer nur, wenn eingeschaltet). */
export function abzugGilt(r: E, b: Bedingungen, k: string): boolean {
  const an = rechnungsAbzugAus(r.werte.abzug).an[k];
  return typeof an === 'boolean' ? an : abzugImAuftrag(b, k);
}
export function abzugImAuftrag(b: Bedingungen, k: string): boolean {
  if (k === 'bauabzug') return !!b.bauabzug;
  if (k.startsWith('e:')) return b.abzuege?.eigen.find((z) => `e:${z.id}` === k)?.an ?? false;
  return !(b.abzuege?.aus ?? []).includes(k);
}
/** Netto einer Rechnung bei Leistungsstand st: Nachlass, Abzüge netto (Umlagen des Auftrags in % vom Stand nach Nachlass, in € einmal
 *  im Hauptauftrag; Abzüge nur dieser Rechnung), dann der Sicherheitseinbehalt – eine Rechnung für Rechenleiter und Stand der Sicherheit. */
function abzuege(r: E, b: Bedingungen, st: number) {
  const art = String(r.werte.art ?? ''), frei = art === 'sicherheit', haupt = !EINZELN.has(art) && art !== 'nachtrag';
  const nachlass = frei || !abzugGilt(r, b, 'nachlass') ? 0 : r2(st * b.nachlass / 100 + (haupt ? b.nachlassEur ?? 0 : 0)), netto = r2(st - nachlass);
  const umlagen = frei ? [] : (b.abzuege?.eigen ?? []).filter((z) => z.seite === 'netto' && (z.typ === 'pct' || haupt)).map((z) => {
    const an = abzugGilt(r, b, `e:${z.id}`); return { z, an, betrag: an ? r2(z.typ === 'pct' ? netto * z.wert / 100 : z.wert) : 0 }; });
  const einmal = rechnungsAbzugAus(r.werte.abzug).eigen.filter((z) => z.seite === 'netto').map((z) => ({ z, betrag: r2(z.typ === 'pct' ? netto * z.wert / 100 : z.wert) }));
  const basis = r2(netto - umlagen.reduce((s, x) => s + x.betrag, 0) - einmal.reduce((s, x) => s + x.betrag, 0));
  const si = sicherheit(r, b), einbehaltAn = abzugGilt(r, b, 'einbehalt'), einbehalt = einbehaltAn ? r2(basis * si.satz / 100) : 0;
  return { nachlass, netto, umlagen, einmal, basis, si, einbehalt, einbehaltAn, anerkannt: r2(basis - einbehalt) };
}
/** Satz der Sicherheit für diese Rechnung: in der Schlussrechnung Mängelansprüche, sonst Vertragserfüllung; ist die Bürgschaft
 *  eingegangen, kein Einbehalt (bis dahin wird einbehalten); von Hand eingetragen geht vor. */
function sicherheit(r: E, b: Bedingungen): { satz: number; titel: string } {
  const schluss = r.werte.art === 'schluss', ve = b.ve ?? 5, ma = b.ma ?? ve;
  const titel = schluss ? 'Sicherheit Mängelansprüche' : 'Sicherheit Vertragserfüllung';
  if (r.werte.art === 'sicherheit') return { satz: 0, titel };
  if (r.werte.einbehalt != null && r.werte.einbehalt !== '') return { satz: zahl(r.werte.einbehalt), titel };
  if (EINZELN.has(String(r.werte.art))) return { satz: 0, titel };
  return { satz: schluss ? (b.maAbgeloest ? 0 : ma) : (b.veAbgeloest ? 0 : ve), titel };
}
const tageNach = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TAGE_JE_WOCHE: Record<string, number> = { kt: 7, wt: 6, at: 5 };
/** Zählt ein Tag dieser Art (kt alle, wt Mo–Sa, at Mo–Fr)? */
const tagZaehlt = (iso: string, art: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7 < (TAGE_JE_WOCHE[art] ?? 7);
/** Ende einer Frist von n Tagen der Art (kt · wt · at) bzw. n Wochen (wo) ab dem Tag start. */
export function fristEnde(start: string, n: number, art = 'kt'): string {
  if (art === 'wo') return tageNach(start, n * 7);
  let d = start;
  for (let i = 0; i < n;) { d = tageNach(d, 1); if (tagZaehlt(d, art)) i++; }
  return d;
}
export const FRIST_WORT: Record<string, string> = { kt: 'Tagen', wt: 'Werktagen', at: 'Arbeitstagen', wo: 'Wochen' };

/**
 * Netto: Leistungsstand (kumuliert, geprüft sonst angefordert) − Nachlass − Sicherheitseinbehalt − bisherige Zahlungen = Zahlbetrag netto;
 * dann die Umsatzsteuer; brutto danach: Vertragsstrafe (Schlussrechnung), Bauabzugsteuer 15 % (ans Finanzamt, ohne gültige
 * Freistellungsbescheinigung) = Auszahlung. Bisherige Zahlungen: die Zahlbeträge der früheren Rechnungen derselben Folge
 * (Abschlags- und Schlussrechnungen bzw. Nachträge; Stundenlohnrechnungen einzeln). Skonto steht als Hinweis darunter.
 */
/** Rechenleiter einer Rechnung. stand: Leistungsstand netto einer offenen Rechnung, wie ihn die Prüfung gerade ergibt (Aufmaß ×
 *  EP, Zeilen von Hand) – ohne: geprüft, sonst angefordert. Ein frei festgesetzter Zahlbetrag (mit Begründung) ersetzt den
 *  rechnerischen und zählt so auch als „bisher“ für die nächste Rechnung. */
export function leiter(rechnungen: E[], id: string, bedingungen: Bedingungen | number, stand?: (r: E) => number | null): Leiterzeile[] {
  const b: Bedingungen = typeof bedingungen === 'number' ? { nachlass: bedingungen } : bedingungen;
  const reihe = [...rechnungen].sort(nachLfd);
  const vorher: Record<string, number> = { h: b.vorherFrei ?? 0 };
  for (const r of reihe) {
    const folge = r.werte.art === 'nachtrag' ? 'n' : EINZELN.has(String(r.werte.art)) ? '' : 'h', frei = r.werte.art === 'sicherheit';
    const live = stand && r.werte.status !== 'geprueft' && r.werte.status !== 'bezahlt' ? stand(r) : null;
    const st = live ?? zahl(r.werte.geprueft ?? r.werte.betrag);
    const { nachlass, netto, umlagen, einmal, si, einbehalt, einbehaltAn, anerkannt } = abzuege(r, b, st);
    const vorherAn = abzugGilt(r, b, 'vorher'), bisher = folge && vorherAn ? (vorher[folge] ?? 0) : 0, rechnerisch = r2(anerkannt - bisher);
    const hand = r.werte.zahlbetrag_hand != null && r.werte.zahlbetrag_hand !== '' ? r2(zahl(r.werte.zahlbetrag_hand)) : null;
    // § 13b UStG: keine Umsatzsteuer auf der Rechnung – der Auftraggeber führt sie ab; Zahlbetrag = netto
    const ohneUst = r.werte.ust_13b === true, zahlNetto = hand ?? rechnerisch, ust = ohneUst ? 0 : r2(zahlNetto * UST), brutto = r2(zahlNetto + ust);
    const schluss = r.werte.art === 'schluss', strafeAn = abzugGilt(r, b, 'strafe');
    const strafe = schluss && strafeAn ? zahl(r.werte.strafe) : 0;
    // Abzüge brutto des Auftrags (Gegenforderung, Aufrechnung …): in % vom Zahlbetrag, in € nur in der Schlussrechnung – ohne Umsatzsteuer
    const bruttoZ = frei ? [] : (b.abzuege?.eigen ?? []).filter((z) => z.seite === 'brutto' && (z.typ === 'pct' || schluss)).map((z) => {
      const an = abzugGilt(r, b, `e:${z.id}`); return { z, an, betrag: an ? r2(z.typ === 'pct' ? brutto * z.wert / 100 : z.wert) : 0 }; });
    // Abzüge brutto nur dieser Rechnung: in % vom Zahlbetrag oder in €
    const einmalB = rechnungsAbzugAus(r.werte.abzug).eigen.filter((z) => z.seite === 'brutto').map((z) => ({ z, betrag: r2(z.typ === 'pct' ? brutto * z.wert / 100 : z.wert) }));
    const nachStrafe = r2(brutto - strafe - bruttoZ.reduce((s, x) => s + x.betrag, 0) - einmalB.reduce((s, x) => s + x.betrag, 0));
    const datum = String(r.werte.datum ?? r.werte.eingang ?? '');
    const bauAn = abzugGilt(r, b, 'bauabzug');
    const bau = bauAn && !(b.freistellungBis && b.freistellungBis >= (datum || '0000')) && nachStrafe > 0 ? r2(nachStrafe * BAUABZUG) : 0;
    const auszahlung = r2(nachStrafe - bau);
    const skontoAn = abzugGilt(r, b, 'skonto');
    const skontoBetrag = b.skonto && skontoAn && auszahlung > 0 && !frei ? r2(auszahlung * b.skonto / 100) : 0;
    if (r.id !== id) {
      // gezahlt (brutto) weniger als freigegeben (Skonto gilt als bezahlt): der Rest zählt nicht als „bisher“ – die nächste Rechnung holt ihn nach
      const gz = r.werte.gezahlt == null || r.werte.gezahlt === '' ? null : zahl(r.werte.gezahlt);
      const fehlt = gz == null ? 0 : Math.max(0, auszahlung - skontoBetrag - gz);
      const fehltNetto = fehlt > 0.005 ? r2(fehlt / ((1 + UST) * (bau ? 1 - BAUABZUG : 1))) : 0;
      if (folge) vorher[folge] = r2((vorher[folge] ?? 0) + zahlNetto - fehltNetto);
      continue;
    }
    // eine Zeile mit Schalter: in dieser Rechnung an/aus, orange, wenn anders als im Auftrag
    const sz = (k: string, titel: string, betrag: number, an: boolean): Leiterzeile => ({ titel, betrag: an ? -betrag : 0, schalter: k, aus: !an, abweichend: an !== abzugImAuftrag(b, k) });
    const zeigen = (k: string, betrag: number, an: boolean) => !!betrag || !an || an !== abzugImAuftrag(b, k);
    const vorn: Leiterzeile[] = [
      { titel: frei ? 'Freigabe der Sicherheit netto' : `Leistungsstand netto${live != null ? ' (Prüfung)' : r.werte.geprueft != null && r.werte.geprueft !== '' ? ' (geprüft)' : ' (angefordert)'}`, betrag: st },
      ...((b.nachlass || b.nachlassEur) && !frei ? [sz('nachlass', `− Nachlass ${[b.nachlass ? `${prozent(b.nachlass)} %` : '', b.nachlassEur ? `${prozent(b.nachlassEur)} €` : ''].filter(Boolean).join(' + ')}`, nachlass, abzugGilt(r, b, 'nachlass'))] : []),
      ...umlagen.map((x) => ({ ...sz(`e:${x.z.id}`, `− ${x.z.name}${x.z.typ === 'pct' ? ` ${prozent(x.z.wert)} %` : ''}`, x.betrag, x.an), zug: { art: 'auftrag' as const, id: x.z.id, seite: 'netto' as const } })),
      ...einmal.map((x) => ({ titel: `− ${x.z.text || 'Abzug'}${x.z.typ === 'pct' ? ` ${prozent(x.z.wert)} %` : ''} (nur diese Rechnung)`, betrag: -x.betrag, zug: { art: 'rechnung' as const, id: x.z.id, seite: 'netto' as const } })),
    ];
    const mitNetto = vorn.length > 1 && vorn.slice(1).some((z) => z.betrag);
    const z: Leiterzeile[] = [
      ...vorn,
      ...(mitNetto ? [{ titel: 'netto nach Abzügen', betrag: r2(netto - umlagen.reduce((s, x) => s + x.betrag, 0) - einmal.reduce((s, x) => s + x.betrag, 0)), summe: true }] : []),
      ...(si.satz && zeigen('einbehalt', einbehalt, einbehaltAn) ? [sz('einbehalt', `− ${si.titel} ${prozent(si.satz)} % (Einbehalt)`, einbehalt, einbehaltAn), ...(einbehalt ? [{ titel: 'anerkannt netto', betrag: anerkannt, summe: true }] : [])] : []),
      ...(folge && (vorher[folge] || !vorherAn) ? [sz('vorher', `− bisherige Zahlungen netto${!vorherAn ? ' – Achtung: Doppelzahlung bei kumulierten Rechnungen' : ''}`, vorher[folge] ?? 0, vorherAn)] : []),
      ...(hand != null ? [{ titel: 'Zahlbetrag netto rechnerisch', betrag: rechnerisch, hinweis: true },
        { titel: `Zahlbetrag netto frei festgesetzt${r.werte.hand_grund ? ` – ${String(r.werte.hand_grund)}` : ' (Begründung fehlt)'}`, betrag: hand, summe: true }]
        : [{ titel: 'Zahlbetrag netto', betrag: zahlNetto, summe: true }]),
      ohneUst ? { titel: 'Umsatzsteuer schuldet der Auftraggeber (§ 13b UStG)', betrag: 0, hinweis: true } : { titel: `+ Umsatzsteuer ${UST * 100} %`, betrag: ust }, { titel: 'Zahlbetrag', betrag: brutto, summe: true },
      ...(schluss && (zahl(r.werte.strafe) || !strafeAn) ? [sz('strafe', '− Vertragsstrafe (ohne Umsatzsteuer)', zahl(r.werte.strafe), strafeAn)] : []),
      ...bruttoZ.map((x) => ({ ...sz(`e:${x.z.id}`, `− ${x.z.name}${x.z.typ === 'pct' ? ` ${prozent(x.z.wert)} % vom Zahlbetrag` : ' (Schlussrechnung)'}`, x.betrag, x.an), zug: { art: 'auftrag' as const, id: x.z.id, seite: 'brutto' as const } })),
      ...einmalB.map((x) => ({ titel: `− ${x.z.text || 'Abzug'}${x.z.typ === 'pct' ? ` ${prozent(x.z.wert)} % vom Zahlbetrag` : ''} (nur diese Rechnung)`, betrag: -x.betrag, zug: { art: 'rechnung' as const, id: x.z.id, seite: 'brutto' as const } })),
      ...(bau || bauAn !== abzugImAuftrag(b, 'bauabzug') ? [sz('bauabzug', '− Bauabzugsteuer 15 % (ans Finanzamt)', bau, bauAn)] : []),
      ...(strafe || bau || bruttoZ.some((x) => x.betrag) || einmalB.some((x) => x.betrag) ? [{ titel: 'Auszahlung an die Firma', betrag: auszahlung, summe: true }] : []),
    ];
    if (b.skonto && !frei && !skontoAn) z.push(sz('skonto', `− Skonto ${prozent(b.skonto)} %`, 0, false));
    if (skontoBetrag) {
      const sk = skontoBetrag, eingang = String(r.werte.eingang ?? '');
      z.push({ titel: `bei Zahlung ${b.skontoTage ? (eingang ? `bis ${datumText(fristEnde(eingang, b.skontoTage, b.skontoArt))}` : `binnen ${b.skontoTage} ${FRIST_WORT[b.skontoArt ?? 'kt'] ?? 'Tagen'}`) : 'mit Skonto'}: − ${prozent(b.skonto ?? 0)} % Skonto`, betrag: -sk, hinweis: true },
        { titel: 'Auszahlung mit Skonto', betrag: r2(auszahlung - sk), summe: true, hinweis: true });
    }
    if (r.werte.gezahlt != null && r.werte.gezahlt !== '') z.push({ titel: `gezahlt${r.werte.bezahlt_am ? ` am ${datumText(String(r.werte.bezahlt_am))}` : ''}`, betrag: zahl(r.werte.gezahlt), hinweis: true });
    return z;
  }
  return [];
}

/** Stand der Sicherheit (wie bisher „einbehalten · freigegeben · noch einbehalten“): einbehalten ist je Kette der Einbehalt der letzten
 *  geprüften Rechnung (die Rechnungen kumulieren) und der Einbehalt geprüfter Einzelrechnungen; freigegeben die geprüften Freigaben. */
export function sicherheitStand(rechnungen: E[], b: Bedingungen): { einbehalten: number; freigegeben: number; offen: number } {
  const g = [...rechnungen].filter((r) => r.werte.status === 'geprueft' || r.werte.status === 'bezahlt')
    .sort((x, y) => String(x.werte.datum ?? '').localeCompare(String(y.werte.datum ?? '')) || (x.id < y.id ? -1 : 1));
  const eb = (r: E) => abzuege(r, b, zahl(r.werte.geprueft ?? r.werte.betrag)).einbehalt;
  const letzte = (k: string) => g.filter((r) => (r.werte.art === 'nachtrag' ? 'n' : EINZELN.has(String(r.werte.art)) ? '' : 'h') === k).at(-1);
  const einbehalten = r2((letzte('h') ? eb(letzte('h')!) : 0) + (letzte('n') ? eb(letzte('n')!) : 0)
    + g.filter((r) => EINZELN.has(String(r.werte.art)) && r.werte.art !== 'sicherheit').reduce((s, r) => s + eb(r), 0));
  const freigegeben = r2(g.filter((r) => r.werte.art === 'sicherheit').reduce((s, r) => s + zahl(r.werte.geprueft ?? r.werte.betrag), 0));
  return { einbehalten, freigegeben, offen: r2(einbehalten - freigegeben) };
}

/** Ende der Verjährungsfrist für Mängelansprüche: Abnahme + Jahre (leer ohne Abnahme). */
export function gewaehrleistungBis(b: Bedingungen): string {
  if (!b.abnahme) return '';
  const d = new Date(`${b.abnahme}T12:00:00Z`); d.setUTCFullYear(d.getUTCFullYear() + (b.gewaehrleistungJahre ?? 4));
  return d.toISOString().slice(0, 10);
}

/** Erinnerungen rund um Sicherheiten und Gewährleistung eines Auftrags (08.12.2026) – je Schlüssel eine, null: gilt (noch) nicht.
 *  begehung: drei Monate vor Ende der Verjährung (Begehung, Mängel rügen, solange die Frist läuft); ma: Bürgschaft Mängelansprüche am Ende
 *  der Verjährung zurückgeben; ve: Bürgschaft Vertragserfüllung nach der Abnahme zurückgeben. lv: die wirksamen Werte (mit Geerbtem). */
export const SICHERHEITS_ERINNERUNGEN = ['begehung', 'ma', 've'] as const;
export const SICHERHEITS_FELDER = ['abnahme', 'gewaehrleistung_jahre', 've_form', 've_eingang', 've_rueckgabe', 'ma_form', 'ma_eingang', 'ma_rueckgabe', 'archiviert'];
export function sicherheitsErinnerung(was: (typeof SICHERHEITS_ERINNERUNGEN)[number], lv: Werte, projekt: string): { betreff: string; text: string; faellig: string } | null {
  const b = bedingungenAus(lv), bis = gewaehrleistungBis(b), name = `LV ${[lv.nummer, lv.name].filter(Boolean).join(' ')}`.trim(), wo = `${projekt ? `${projekt} – ` : ''}${name}`;
  const de = (iso: string) => iso.split('-').reverse().join('.');
  if (!b.abnahme || lv.archiviert === true) return null;
  if (was === 'begehung') {
    const d = new Date(`${bis}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 3);
    return { faellig: d.toISOString().slice(0, 10), betreff: `Gewährleistung endet am ${de(bis)}: ${name}`,
      text: `${wo}\nDie Verjährungsfrist für Mängelansprüche endet am ${de(bis)} (Abnahme ${de(b.abnahme)}, ${b.gewaehrleistungJahre} Jahre).\nJetzt begehen und Mängel rügen, solange die Frist läuft.` };
  }
  if (was === 'ma') return lv.ma_form === 'buergschaft' && lv.ma_eingang && !lv.ma_rueckgabe
    ? { faellig: bis, betreff: `Bürgschaft Mängelansprüche zurückgeben: ${name}`, text: `${wo}\nDie Verjährungsfrist für Mängelansprüche endet am ${de(bis)}. Sind keine Mängel offen, geht die Bürgschaft zurück (VOB/B § 17 Abs. 8).` } : null;
  return lv.ve_form === 'buergschaft' && lv.ve_eingang && !lv.ve_rueckgabe
    ? { faellig: b.abnahme, betreff: `Bürgschaft Vertragserfüllung zurückgeben: ${name}`, text: `${wo}\nAbnahme am ${de(b.abnahme)}: die Bürgschaft für die Vertragserfüllung geht zurück, sobald die Sicherheit für Mängelansprüche gestellt ist (VOB/B § 17 Abs. 8).` } : null;
}

/** Vertragsstrafe vorschlagen (Schlussrechnung): Tage zwischen vertraglicher Fertigstellung und Abnahme × Satz der Abrechnungssumme netto, höchstens die Obergrenze. */
export function strafeVorschlag(b: Bedingungen, abrechnungNetto: number, abnahme: string): { tage: number; betrag: number } | null {
  if (!b.strafe || !b.fertigstellung || !abnahme || abnahme <= b.fertigstellung) return null;
  const art = b.strafeTagart ?? 'wt';
  let tage = 0;
  for (let d = tageNach(b.fertigstellung, 1); d <= abnahme; d = tageNach(d, 1)) if (tagZaehlt(d, art)) tage++;
  let betrag = abrechnungNetto * b.strafe / 100 * tage;
  if (b.strafeMax) betrag = Math.min(betrag, abrechnungNetto * b.strafeMax / 100);
  return { tage, betrag: Math.round(betrag * 100) / 100 };
}

/** Text der Vertragsbedingungen für Protokoll und Bauvertrag – aus denselben Zahlen, kein zweites Textfeld. */
export function vertragsbedingungenText(lv: Werte = {}): Record<string, string> {
  const b = bedingungenAus(lv), aus: Record<string, string> = {};
  const tag = ({ kt: 'Kalendertag', at: 'Arbeitstag' } as Record<string, string>)[b.strafeTagart ?? ''] ?? 'Werktag';
  if (lv.vertragsart) aus.vertragsgrundlage = lv.vertragsart === 'bgb' ? 'BGB-Bauvertrag (§§ 650a ff. BGB)' : 'VOB/B (Fassung 2016)';
  if (lv.strafe_prozent != null && lv.strafe_prozent !== '') aus.vertragsstrafe = b.strafe ? `${prozent(b.strafe)} % der Abrechnungssumme netto je ${tag} Verzug${b.strafeMax ? `, höchstens ${prozent(b.strafeMax)} %` : ''}` : 'keine';
  if (lv.ve_prozent != null && lv.ve_prozent !== '') aus.erfuellung = b.ve ? `${prozent(b.ve)} % ${b.veForm === 'buergschaft' ? 'als Bürgschaft' : 'Einbehalt von jeder Abschlagszahlung'}` : 'entfällt';
  if (lv.gewaehrleistung_jahre != null && lv.gewaehrleistung_jahre !== '') aus.gewaehrleistung = `${String(lv.gewaehrleistung_jahre)} Jahre ab Abnahme`;
  if (lv.ma_prozent != null && lv.ma_prozent !== '') aus.einbehalt = b.ma ? `${prozent(b.ma)} % der Bruttoabrechnungssumme${b.maForm === 'buergschaft' ? ' als Bürgschaft' : lv.ma_abloesbar === false ? '' : ', ablösbar gegen Bürgschaft'}` : 'keiner';
  // Texte, die das LV (bzw. Projekt, Büro) gleich als Wortlaut führt
  for (const [feld, punkt] of [['vb_rechnungsstellung', 'rechnungsstellung'], ['vb_zahlungsfrist', 'zahlungsfrist'], ['vb_nachweise', 'bescheinigungen'], ['vb_nachunternehmer', 'nachunternehmer'], ['vb_energie', 'energie']] as const) {
    const t = String(lv[feld] ?? '').trim(); if (t) aus[punkt] = t;
  }
  return aus;
}

// ---------- Aufträge und Nachträge ----------
/** Position der Ausschreibung (nicht Teil eines Nachtrags) – nur sie stehen im Preisspiegel und in der GAEB-Ausgabe. */
export const ausgeschrieben = (p: E) => !p.werte.nachtrag;
/** Stände, die in die Prognose eingehen: beauftragt sicher, angemeldet bis geprüft als offen; abgelehnt nicht. */
export const NACHTRAG_OFFEN = ['angemeldet', 'angeboten', 'geprueft', 'strittig', ''];
/** Betrag eines Nachtrags netto vor Nachlass: Menge × EP seiner Positionen – ohne Positionen der eingetragene Betrag (Pauschale). */
export function nachtragNetto(nachtrag: E, positionen: E[]): number {
  const eigene = positionen.filter((p) => p.werte.nachtrag === nachtrag.id && zaehlt(p));
  const alle = nachKennung(positionen);
  return eigene.length ? Math.round(eigene.reduce((s, p) => s + gpVon(p, alle, lvMenge, lvEp), 0) * 100) / 100 : zahl(nachtrag.werte.betrag);
}
export interface Auftragsstand { auftrag: number; beauftragt: number; offen: number; aktuell: number; prognose: number }
/** Hauptauftrag (nach Nachlass) und Nachträge (Nachlass des Auftrags gilt auch für sie): aktuell = Auftrag + beauftragte, Prognose = dazu die offenen. */
export function auftragsstand(auftragNachLass: number, nachtraege: E[], positionen: E[], nachlassProzent: number): Auftragsstand {
  const r2 = (x: number) => Math.round(x * 100) / 100, f = 1 - nachlassProzent / 100;
  let beauftragt = 0, offen = 0;
  for (const n of nachtraege) {
    const b = nachtragNetto(n, positionen) * f, st = String(n.werte.stand ?? '');
    if (st === 'beauftragt') beauftragt += b; else if (NACHTRAG_OFFEN.includes(st)) offen += b;
  }
  beauftragt = r2(beauftragt); offen = r2(offen);
  return { auftrag: auftragNachLass, beauftragt, offen, aktuell: r2(auftragNachLass + beauftragt), prognose: r2(auftragNachLass + beauftragt + offen) };
}
/** Nächste Nachtrags-Nr.: N1, N2 … */
export const naechsterNachtrag = (nachtraege: E[]) => `N${Math.max(0, ...nachtraege.map((n) => Number(/^N(\d+)$/i.exec(String(n.werte.nummer ?? ''))?.[1] ?? 0))) + 1}`;

// ---------- Versand & Rücklauf ----------
export type Ruecklauf = 'abgegeben' | 'will_abgeben' | 'gibt_nicht_ab' | 'offen';
/** Stand einer Bieter:in: abgegeben, sobald das Angebot eingegangen ist – sonst ihre Rückmeldung, sonst offen. */
export const ruecklaufVon = (a: E): Ruecklauf => (a.werte.eingang ? 'abgegeben' : a.werte.rueckmeldung === 'will_abgeben' || a.werte.rueckmeldung === 'gibt_nicht_ab' ? a.werte.rueckmeldung : 'offen');
export function ruecklaufZaehlen(angebote: E[]): Record<Ruecklauf, number> & { angeschrieben: number } {
  const z = { abgegeben: 0, will_abgeben: 0, gibt_nicht_ab: 0, offen: 0, angeschrieben: angebote.filter((a) => a.werte.angeschrieben).length };
  for (const a of angebote) z[ruecklaufVon(a)]++;
  return z;
}
/** Nachfassen fällig: Anruf geplant bis heute, noch nichts abgegeben und nicht abgesagt. */
export const nachfassenFaellig = (a: E, heute: string) => !!a.werte.nachfassen && String(a.werte.nachfassen) <= heute && ['offen', 'will_abgeben'].includes(ruecklaufVon(a));

// ---------- Vergabenummer ----------
export const VERGABE_SCHEMA = '{projekt}-{lv}-{jahr}';
/** Vergabenummer nach dem Schema des Büros (wie bisher): {projekt} = Projektnummer (sonst der Anfang des Projektnamens, z. B. „A534“),
 *  {lv} = LV-Nummer, {jahr}, {gewerk}; doppelte und überzählige Trennzeichen fallen weg. */
export function vergabenummer(schema: string, w: { projektnummer?: string; projektname?: string; lv?: string; gewerk?: string; jahr?: number }): string {
  const pr = String(w.projektnummer ?? '').trim() || (/^\s*([A-Za-z]{0,3}\d[\w.]*)/.exec(w.projektname ?? '')?.[1] ?? '');
  const t = (schema.trim() || VERGABE_SCHEMA).replace(/\{(\w+)\}/g, (_, k: string) => ({ projekt: pr, lv: String(w.lv ?? '').trim(), jahr: String(w.jahr ?? new Date().getFullYear()), gewerk: String(w.gewerk ?? '').trim() } as Record<string, string>)[k] ?? '');
  return t.replace(/([-_/ .])[-_/ .]+/g, '$1').replace(/^[-_/ .]+|[-_/ .]+$/g, '');
}
