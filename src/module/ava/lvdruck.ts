// Ausdrucke eines ganzen LV außer dem LV selbst (wie bisher „Drucken ▾“): Preisspiegel, Angebots-LV einer Bieter:in und Massenermittlung (alle Aufmaßzeilen);
// dazu die Leistungen eines Nachtrags mit Preisen für die Nachtragsempfehlung.
// Reine Rechnung als Druckquellen – im Browser aus der Sicht, auf dem Server aus der Datenbank.
import type { Werte } from '../../kern/modell';
import type { Druckquelle, DruckTabelle, Hole } from '../../kern/druck';
import { istText } from '../../kern/lvarten';
import { beitrag } from './aufmass';
import { nachOz, wertung, zaehlt, zahl } from './rechnung';
import { geld as eur } from '../../kern/werttext';
import { datumText } from '../../kern/datum';

type E = { id: string; werte: Werte };
const zt = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('de-DE', { maximumFractionDigits: 3 }));

/** Preisspiegel: je Position die EP der Bieter:innen nebeneinander (der günstigste mit ◆), unten Summe, nach Nachlass und Rang. */
/** Preisspiegel (Wunsch 07.12.2026): je Position EP und GP jeder Bieter:in nebeneinander (günstigster EP mit ◆), unten Summe, nach Nachlass
 *  und Rang. Je mehr Bieter:innen, desto schmaler die Spalten; der Positionstext steht schmal auf höchstens zwei Zeilen.
 *  mitLang: der Langtext je Position in einer Zeile darunter (Schalter „Mit Langtexten“). */
export function preisspiegelTabelle(positionen: E[], angebote: E[], preise: E[], firma: (kontakt: string) => string, mitLang = false): DruckTabelle[] {
  const P = nachOz(positionen.filter((q) => !q.werte.nachtrag));
  const A = [...angebote].sort((a, b) => firma(String(a.werte.bieter)).localeCompare(firma(String(b.werte.bieter)), 'de'));
  if (!A.length) return [];
  const ep = new Map(preise.map((x) => [`${x.werte.angebot}:${x.werte.position}`, x.werte.ep == null || x.werte.ep === '' ? null : zahl(x.werte.ep)]));
  const preis = (a: string, q: string) => ep.get(`${a}:${q}`) ?? null;
  const w = new Map(wertung(P, A, preis).map((x) => [x.angebot, x]));
  const n = 4 + 2 * A.length, leer = (k: number) => Array.from({ length: k }, () => '');
  const zeilen: DruckTabelle['zeilen'] = [];
  for (const q of P) {
    if (q.werte.art === 'titel') { zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), ...leer(n - 2)], art: 'titel' }); continue; }
    if (istText(q.werte.art)) continue;
    const e = A.map((a) => preis(a.id, q.id)), min = Math.min(...e.filter((x): x is number => x != null)), m = zahl(q.werte.menge);
    zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), zt(m), String(q.werte.einheit ?? ''),
      ...e.flatMap((x) => (x == null ? ['–', ''] : [`${x === min && A.length > 1 ? '◆ ' : ''}${eur(x)}`, zaehlt(q) ? eur(Math.round(m * x * 100) / 100) : '']))], art: zaehlt(q) ? undefined : 'hinweis' });
    if (mitLang) langZeile(zeilen, q, n);
  }
  const unten = (titel: string, wert: (a: E) => string, art?: 'summe' | 'hinweis') => zeilen.push({ zellen: ['', titel, '', '', ...A.flatMap((a) => ['', wert(a)])], ...(art ? { art } : {}) });
  unten('Summe netto', (a) => eur(w.get(a.id)?.netto ?? 0), 'summe');
  unten('nach Nachlass', (a) => (a.werte.ausgeschlossen === true ? 'ausgeschlossen' : eur(w.get(a.id)?.nachLass ?? 0)));
  unten('Rang', (a) => { const x = w.get(a.id); return x?.rang ? String(x.rang) : ''; });
  if (A.some((a) => w.get(a.id)?.fehlend)) unten('Positionen ohne Preis', (a) => String(w.get(a.id)?.fehlend || ''), 'hinweis');
  // Breiten in %: OZ, Menge, EH fest; der Text wird mit jeder Bieter:in schmaler, der Rest teilt sich gleich auf EP und GP
  const text = Math.max(14, 34 - 3 * A.length), je = (100 - 7 - 5 - 4 - text) / (2 * A.length);
  return [{ eng: true, gruppen: [{ titel: '', spalten: 4 }, ...A.map((a) => ({ titel: firma(String(a.werte.bieter)), spalten: 2 }))],
    spalten: [{ titel: 'OZ', breite: 7 }, { titel: 'Leistung', breite: text, zweizeilig: true }, { titel: 'Menge', rechts: true, breite: 5 }, { titel: 'EH', breite: 4 },
      ...A.flatMap(() => [{ titel: 'EP', rechts: true, breite: je }, { titel: 'GP', rechts: true, breite: je }])], zeilen }];
}

/** Langtext einer Position als eigene Zeile unter ihr (zweite Spalte), wenn sie einen hat. */
function langZeile(zeilen: DruckTabelle['zeilen'], q: E, spalten: number) {
  const t = String(q.werte.langtext ?? '').trim();
  if (t) zeilen.push({ zellen: ['', t, ...Array.from({ length: spalten - 2 }, () => '')], art: 'lang' });
}

/** Angebots-LV (Wunsch 07.12.2026): das LV mit den Preisen einer Bieter:in – EP, GP, Titelsummen und unten Summe, Nachlass und Wertung. */
export function angebotsLvTabelle(positionen: E[], angebot: E, preise: E[], mitLang = false): DruckTabelle[] {
  const P = nachOz(positionen.filter((q) => !q.werte.nachtrag));
  if (!P.length) return [];
  const ep = new Map(preise.map((x) => [String(x.werte.position), x.werte.ep == null || x.werte.ep === '' ? null : zahl(x.werte.ep)]));
  const preis = (_a: string, q: string) => ep.get(q) ?? null;
  const w = wertung(P, [angebot], preis)[0];
  const zeilen: DruckTabelle['zeilen'] = [];
  for (const q of P) {
    if (q.werte.art === 'titel') { zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), '', '', '', ''], art: 'titel' }); continue; }
    if (istText(q.werte.art)) { zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), '', '', '', ''], art: 'hinweis' }); if (mitLang) langZeile(zeilen, q, 6); continue; }
    const e = preis('', q.id), m = zahl(q.werte.menge), g = e == null ? null : Math.round(m * e * 100) / 100;
    zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), zt(m), String(q.werte.einheit ?? ''), e == null ? '–' : eur(e), g == null || !zaehlt(q) ? '' : eur(g)], art: zaehlt(q) ? undefined : 'hinweis' });
    if (mitLang) langZeile(zeilen, q, 6);
  }
  const leer = ['', '', '', ''];
  zeilen.push({ zellen: [...leer, 'Summe netto', eur(w?.netto ?? 0)], art: 'summe' });
  if ((w?.nachLass ?? 0) !== (w?.netto ?? 0)) zeilen.push({ zellen: [...leer, 'nach Nachlass', eur(w?.nachLass ?? 0)] });
  if (w?.fehlend) zeilen.push({ zellen: [...leer, 'Positionen ohne Preis', String(w.fehlend)], art: 'hinweis' });
  return [{ spalten: [{ titel: 'OZ' }, { titel: 'Leistung' }, { titel: 'Menge', rechts: true }, { titel: 'EH' }, { titel: 'EP €', rechts: true }, { titel: 'GP €', rechts: true }], zeilen }];
}

/** Massenermittlung des ganzen LV: alle Aufmaßzeilen nach OZ, mit Rechenweg und Menge; je Position die Summe. */
export function massenTabelle(positionen: E[], aufmass: E[]): DruckTabelle[] {
  const P = nachOz(positionen), zeilen: DruckTabelle['zeilen'] = [];
  for (const q of P) {
    const Z = aufmass.filter((z) => z.werte.position === q.id).sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')));
    if (!Z.length) continue;
    zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), '', '', '', ''], art: 'titel' });
    let summe = 0;
    for (const z of Z) { const b = beitrag(z); if (b != null) summe += b;
      zeilen.push({ zellen: ['', String(z.werte.datum ?? ''), String(z.werte.ort ?? ''), String(z.werte.rechenweg ?? ''), b == null ? '?' : zt(b), String(q.werte.einheit ?? '')] }); }
    zeilen.push({ zellen: ['', '', '', `Summe ${String(q.werte.oz ?? '')}`, zt(Math.round(summe * 1000) / 1000), String(q.werte.einheit ?? '')], art: 'summe' });
  }
  return zeilen.length ? [{ spalten: [{ titel: 'OZ' }, { titel: 'Datum' }, { titel: 'Ort / Bauteil' }, { titel: 'Rechenweg' }, { titel: 'Menge', rechts: true }, { titel: 'EH' }], zeilen }] : [];
}

/** Leistungen eines Nachtrags mit ihren Preisen (Nachtragsempfehlung): OZ, Kurztext, Menge, EP, GP und die Summe. */
export function nachtragsTabelle(positionen: E[]): DruckTabelle[] {
  const P = nachOz(positionen.filter((q) => !istText(q.werte.art)));
  if (!P.length) return [];
  let summe = 0;
  const zeilen: DruckTabelle['zeilen'] = P.map((q) => { const e = q.werte.ep == null || q.werte.ep === '' ? null : zahl(q.werte.ep), g = e == null || !zaehlt(q) ? null : Math.round(zahl(q.werte.menge) * e * 100) / 100;
    if (g) summe += g;
    return { zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), zt(zahl(q.werte.menge)), String(q.werte.einheit ?? ''), e == null ? '' : eur(e), g == null ? '' : eur(g)] }; });
  zeilen.push({ zellen: ['', 'Summe netto laut Positionen', '', '', '', eur(Math.round(summe * 100) / 100)], art: 'summe' });
  return [{ spalten: [{ titel: 'OZ' }, { titel: 'Leistung' }, { titel: 'Menge', rechts: true }, { titel: 'EH' }, { titel: 'EP €', rechts: true }, { titel: 'GP €', rechts: true }], zeilen }];
}

const firmaVon = (hole: Hole) => (k: string) => String(hole('kontakt', 'id', k)[0]?.werte.name ?? 'Bieter:in');
/** Vergabevorschlag: die Angebote nach Rang – vorgeschlagen (◆) ist das beauftragte, sonst das auf Rang 1. */
export function vergabeTabelle(positionen: E[], angebote: E[], preise: E[], firma: (k: string) => string): DruckTabelle[] {
  const ep = new Map(preise.map((x) => [`${String(x.werte.angebot)}|${String(x.werte.position)}`, x.werte.ep == null ? null : Number(x.werte.ep)]));
  const w = wertung(positionen, angebote, (a, p) => ep.get(`${a}|${p}`) ?? null), nachId = new Map(angebote.map((a) => [a.id, a]));
  const vor = angebote.find((a) => a.werte.beauftragt === true)?.id ?? w.find((x) => x.rang === 1)?.angebot;
  const zeilen = [...w].sort((a, b) => (a.rang ?? 999) - (b.rang ?? 999)).map((x) => { const a = nachId.get(x.angebot)!;
    const hinweis = [a.werte.ausgeschlossen === true ? 'ausgeschlossen' : '', x.fehlend ? `${x.fehlend} ${x.fehlend === 1 ? 'Preis fehlt' : 'Preise fehlen'}` : '', a.werte.skonto ? `Skonto ${zt(zahl(a.werte.skonto))} %` : ''].filter(Boolean).join(' · ');
    return { zellen: [x.angebot === vor ? '◆' : '', x.rang == null ? '–' : String(x.rang), firma(String(a.werte.bieter ?? '')), eur(x.netto), zahl(a.werte.nachlass) ? `${zt(zahl(a.werte.nachlass))} %` : '', eur(x.nachLass), hinweis] }; });
  return [{ spalten: [{ titel: '' }, { titel: 'Rang' }, { titel: 'Firma' }, { titel: 'Summe netto €', rechts: true }, { titel: 'Nachlass', rechts: true }, { titel: 'nach Nachlass €', rechts: true }, { titel: 'Hinweis' }], zeilen }];
}

/** Eröffnungsprotokoll: jedes eingegangene Angebot in der Reihenfolge des Eingangs. */
export function eroeffnungTabelle(positionen: E[], angebote: E[], preise: E[], firma: (k: string) => string): DruckTabelle[] {
  const ep = new Map(preise.map((x) => [`${String(x.werte.angebot)}|${String(x.werte.position)}`, x.werte.ep == null ? null : Number(x.werte.ep)]));
  const w = new Map(wertung(positionen, angebote, (a, p) => ep.get(`${a}|${p}`) ?? null).map((x) => [x.angebot, x]));
  const ja = (v: unknown) => (v === true ? 'ja' : v === false ? 'nein' : '');
  const zeilen = [...angebote].sort((a, b) => String(a.werte.eingang ?? '').localeCompare(String(b.werte.eingang ?? ''))).map((a, i) => ({ zellen: [String(i + 1), firma(String(a.werte.bieter ?? '')),
    datumText(a.werte.eingang) + (a.werte.verspaetet === true ? ' – verspätet' : ''), eur(w.get(a.id)?.netto ?? null), zahl(a.werte.nachlass) ? `${zt(zahl(a.werte.nachlass))} %` : '', ja(a.werte.unterschrieben), ja(a.werte.vollstaendig), a.werte.nebenangebote === true ? 'ja' : ''] }));
  return [{ spalten: [{ titel: 'Nr.' }, { titel: 'Firma' }, { titel: 'Eingang' }, { titel: 'Summe netto €', rechts: true }, { titel: 'Nachlass', rechts: true }, { titel: 'unterschrieben' }, { titel: 'vollständig' }, { titel: 'Nebenangebote' }], zeilen }];
}

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'ava.eroeffnung': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'id' }, { objekt: 'angebot', feld: 'lv', wert: 'id' }, { objekt: 'angebot_preis', feld: 'projekt', wert: 'projekt' },
    { objekt: 'kontakt', feld: 'id', aus: { objekt: 'angebot', feld: 'bieter' } }],
  tabellen: (hole, lv) => { const A = hole('angebot', 'lv', lv.id).filter((a) => !!a.werte.eingang), ids = new Set(A.map((a) => a.id));
    return eroeffnungTabelle(hole('lv_position', 'lv', lv.id).filter((p) => !p.werte.nachtrag), A, hole('angebot_preis', 'projekt', String(lv.werte.projekt ?? '')).filter((x) => ids.has(String(x.werte.angebot))), firmaVon(hole)); } },
  'ava.vergabevorschlag': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'id' }, { objekt: 'angebot', feld: 'lv', wert: 'id' }, { objekt: 'angebot_preis', feld: 'projekt', wert: 'projekt' },
    { objekt: 'kontakt', feld: 'id', aus: { objekt: 'angebot', feld: 'bieter' } }],
  tabellen: (hole, lv) => { const A = hole('angebot', 'lv', lv.id).filter((a) => !!a.werte.eingang || a.werte.beauftragt === true), ids = new Set(A.map((a) => a.id));
    return vergabeTabelle(hole('lv_position', 'lv', lv.id).filter((p) => !p.werte.nachtrag), A, hole('angebot_preis', 'projekt', String(lv.werte.projekt ?? '')).filter((x) => ids.has(String(x.werte.angebot))), firmaVon(hole)); } },
  'ava.preisspiegel': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'id' }, { objekt: 'angebot', feld: 'lv', wert: 'id' }, { objekt: 'angebot_preis', feld: 'projekt', wert: 'projekt' },
    { objekt: 'kontakt', feld: 'id', aus: { objekt: 'angebot', feld: 'bieter' } }],
  tabellen: (hole, lv, wahl) => { const A = hole('angebot', 'lv', lv.id).filter((a) => !wahl?.ohne(`angebot:${a.id}`)), ids = new Set(A.map((a) => a.id));   // die vor dem Druck gewählten Bieter:innen
    return preisspiegelTabelle(hole('lv_position', 'lv', lv.id), A, hole('angebot_preis', 'projekt', String(lv.werte.projekt ?? '')).filter((x) => ids.has(String(x.werte.angebot))), firmaVon(hole), !!wahl?.an('lang')); },
  schalter: [{ name: 'lang', titel: 'Mit Langtexten' }],
    // Wunsch 07.12.2026: immer quer – A4, ab 5 Bieter:innen A3 (vier feste Spalten, dann EP und GP je Bieter:in)
    papier: { titel: 'Quer: A4, ab 5 Bieter:innen A3', wenn: (t) => ((t[0]?.spalten.length ?? 0) - 4 >= 10 ? 'a3quer' : 'quer') } },
  'ava.angebot_lv': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'lv' }, { objekt: 'angebot_preis', feld: 'angebot', wert: 'id' }],
    tabellen: (hole, a, wahl) => angebotsLvTabelle(hole('lv_position', 'lv', String(a.werte.lv ?? '')), a, hole('angebot_preis', 'angebot', a.id), !!wahl?.an('lang')),
    schalter: [{ name: 'lang', titel: 'Mit Langtexten' }] },
  'ava.massenermittlung': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'id' }, { objekt: 'aufmass', feld: 'lv', wert: 'id' }],
    tabellen: (hole, lv) => massenTabelle(hole('lv_position', 'lv', lv.id), hole('aufmass', 'lv', lv.id)) },
  'ava.nachtragspositionen': { braucht: [{ objekt: 'lv_position', feld: 'nachtrag', wert: 'id' }], tabellen: (hole, nt) => nachtragsTabelle(hole('lv_position', 'nachtrag', nt.id)) },
};
