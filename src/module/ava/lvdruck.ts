// Ausdrucke eines ganzen LV außer dem LV selbst (wie bisher „Drucken ▾“): Preisspiegel, Angebots-LV einer Bieter:in und Massenermittlung (alle Aufmaßzeilen);
// dazu die Leistungen eines Nachtrags mit Preisen für die Nachtragsempfehlung.
// Reine Rechnung als Druckquellen – im Browser aus der Sicht, auf dem Server aus der Datenbank.
import type { Werte } from '../../kern/modell';
import type { Druckquelle, DruckTabelle, Hole } from '../../kern/druck';
import { istText, istZuschlag, zuschlagAuf } from '../../kern/lvarten';
import { anteilText, beitrag } from './aufmass';
import { gpVon, lvEp, lvMenge, nachKennung, nachOz, wertung, zaehlt, zahl } from './rechnung';
import { epText, geld as eur, mengeText, rund2, rundAuf } from '../../kern/werttext';
import { datumText } from '../../kern/datum';
import { abweichungProzent } from '../../kern/abweichung';
import { bemerkungen, fussnote, hoch } from './bemerkung';

type E = { id: string; werte: Werte };
/** Menge und Einheit einer Position für den Ausdruck – eine Zuschlagsposition nennt, worauf sie rechnet (wie im gedruckten LV). */
const mengeUndEinheit = (q: E): [string, string] => (istZuschlag(q.werte.art) ? [`auf ${zuschlagAuf(q.werte).length} Pos.`, '%'] : [mengeText(lvMenge(q)), String(q.werte.einheit ?? '')]);

/** Was der Preisspiegel außer EP und GP der Bieter:innen zeigt (Schalter in der Druckvorschau, Wunsch 10.12.2026): den Schätzpreis des LV,
 *  den Mittelwert der Bieter:innen und je Preis die Abweichung als kleinen Balken – vom Mittelwert oder vom Schätzpreis. */
export interface PreisspiegelMit { lang?: boolean; schaetzung?: boolean; mittel?: boolean; abweichung?: 'mittel' | 'schaetzung' | null; /** Bemerkungen als Fußnoten (17.12.2026) */ bemerkungen?: boolean }

/** Preisspiegel (Wunsch 07.12.2026): je Position EP und GP jeder Bieter:in nebeneinander (günstigster EP mit ◆), je Titel die Summe,
 *  unten Summe, nach Nachlass und Rang. Je mehr Spalten, desto schmaler; der Positionstext steht schmal auf höchstens zwei Zeilen. */
export function preisspiegelTabelle(positionen: E[], angebote: E[], preise: E[], firma: (kontakt: string) => string, mit: PreisspiegelMit = {}): DruckTabelle[] {
  const P = nachOz(positionen.filter((q) => !q.werte.nachtrag));
  const A = [...angebote].sort((a, b) => firma(String(a.werte.bieter)).localeCompare(firma(String(b.werte.bieter)), 'de'));
  if (!A.length) return [];
  const ep = new Map(preise.map((x) => [`${x.werte.angebot}:${x.werte.position}`, x.werte.ep == null || x.werte.ep === '' ? null : zahl(x.werte.ep)]));
  const preis = (a: string, q: string) => ep.get(`${a}:${q}`) ?? null;
  const w = new Map(wertung(P, A, preis).map((x) => [x.angebot, x]));
  const gewertet = A.filter((a) => a.werte.ausgeschlossen !== true);
  const mittelEp = (q: E) => { const v = gewertet.map((a) => preis(a.id, q.id)).filter((x): x is number => x != null); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const alle = nachKennung(P), gp = (q: E, ep: (y: E) => number | null) => (ep(q) == null || !zaehlt(q) ? null : gpVon(q, alle, lvMenge, ep));
  const bezugEp = mit.abweichung === 'schaetzung' ? lvEp : mit.abweichung === 'mittel' ? mittelEp : null;
  // Bemerkungen (17.12.2026): Nummer am EP, der Text als Fußnote unter dem Preisspiegel – fortlaufend nach OZ, dann Bieter:in
  const B = mit.bemerkungen ? bemerkungen(P, A, preise) : [], nrVon = new Map(B.map((b) => [`${b.angebot}:${b.position}`, b.nr]));
  const mitNr = (a: E, q: E, t: string) => { const nr = nrVon.get(`${a.id}:${q.id}`); return nr ? `${t} ${hoch(nr)}` : t; };
  // Spalten: OZ, Leistung, Menge, EH, dann je Bieter:in EP | GP, danach wahlweise Schätzung und Mittel (EP | GP)
  const extra = [...(mit.schaetzung ? [{ titel: 'Schätzung', ep: lvEp }] : []), ...(mit.mittel ? [{ titel: 'Mittelwert', ep: mittelEp }] : [])];
  const gruppen = A.length + extra.length, n = 4 + 2 * gruppen, leer = (k: number) => Array.from({ length: k }, () => '');
  const zeilen: DruckTabelle['zeilen'] = [];
  // Titelsummen: offene Titel (Ebene aus der OZ) sammeln die GP ihrer Positionen; mit dem nächsten Titel gleicher oder höherer Ebene schließen sie
  type Offen = { oz: string; text: string; ebene: number; je: number[]; bezug: number };
  const offen: Offen[] = [];
  const schliessen = (bis: number) => { while (offen.length && offen[offen.length - 1]!.ebene >= bis) { const t = offen.pop()!;
    zeilen.push({ zellen: [t.oz, `Summe ${t.text}`.trim(), '', '', ...t.je.flatMap((x) => ['', eur(x)])], art: 'summe',
      ...(bezugEp ? { abweichung: [null, null, null, null, ...A.flatMap((_, k) => [null, abweichungProzent(t.je[k]!, t.bezug)]), ...extra.flatMap(() => [null, null])] } : {}) }); } };
  for (const q of P) {
    const oz = String(q.werte.oz ?? '');
    if (q.werte.art === 'titel') { const ebene = oz.split('.').length; schliessen(ebene);
      zeilen.push({ zellen: [oz, String(q.werte.kurztext ?? ''), ...leer(n - 2)], art: 'titel' });
      offen.push({ oz, text: String(q.werte.kurztext ?? ''), ebene, je: Array.from({ length: gruppen }, () => 0), bezug: 0 }); continue; }
    if (istText(q.werte.art)) continue;
    const e = A.map((a) => preis(a.id, q.id)), min = Math.min(...e.filter((x): x is number => x != null));
    const ex = extra.map((x) => x.ep(q)), bezug = bezugEp?.(q) ?? null, gps = [...A.map((a) => (y: E) => preis(a.id, y.id)), ...extra.map((x) => x.ep)].map((ep) => gp(q, ep));
    const gpText = (k: number) => (gps[k] == null ? '' : eur(gps[k]!));
    zeilen.push({ zellen: [oz, String(q.werte.kurztext ?? ''), ...mengeUndEinheit(q),
      ...e.flatMap((x, k) => (x == null ? [mitNr(A[k]!, q, '–'), ''] : [mitNr(A[k]!, q, `${x === min && A.length > 1 ? '◆ ' : ''}${epText(x)}`), gpText(k)])),
      ...ex.flatMap((x, k) => (x == null ? ['–', ''] : [eur(rund2(x)), gpText(A.length + k)]))], art: zaehlt(q) ? undefined : 'hinweis',
      ...(bezugEp ? { abweichung: [null, null, null, null, ...e.flatMap((x) => [abweichungProzent(x, bezug), null]), ...ex.flatMap(() => [null, null])] } : {}) });
    for (const t of offen) { gps.forEach((x, k) => { t.je[k]! += x ?? 0; }); t.bezug += (bezugEp && gp(q, bezugEp)) || 0; }
    if (mit.lang) langZeile(zeilen, q, n);
  }
  schliessen(0);
  const summeBezug = P.reduce((t, q) => t + (q.werte.art === 'titel' || istText(q.werte.art) || !bezugEp ? 0 : gp(q, bezugEp) ?? 0), 0);
  const unten = (titel: string, wert: (a: E) => string, art?: 'summe' | 'hinweis', extraWert?: (k: number) => string, abw?: (a: E) => number | null) =>
    zeilen.push({ zellen: ['', titel, '', '', ...A.flatMap((a) => ['', wert(a)]), ...extra.flatMap((_, k) => ['', extraWert?.(k) ?? ''])], ...(art ? { art } : {}),
      ...(abw && bezugEp ? { abweichung: [null, null, null, null, ...A.flatMap((a) => [null, abw(a)]), ...extra.flatMap(() => [null, null])] } : {}) });
  const extraSumme = (k: number) => eur(P.reduce((t, q) => t + (q.werte.art === 'titel' || istText(q.werte.art) ? 0 : gp(q, extra[k]!.ep) ?? 0), 0));
  unten('Summe netto', (a) => eur(w.get(a.id)?.netto ?? 0), 'summe', extraSumme, (a) => abweichungProzent(w.get(a.id)?.netto ?? null, summeBezug));
  unten('nach Nachlass', (a) => (a.werte.ausgeschlossen === true ? 'ausgeschlossen' : eur(w.get(a.id)?.nachLass ?? 0)));
  unten('Rang', (a) => { const x = w.get(a.id); return x?.rang ? String(x.rang) : ''; });
  if (A.some((a) => w.get(a.id)?.fehlend)) unten('Positionen ohne Preis', (a) => String(w.get(a.id)?.fehlend || ''), 'hinweis');
  // Summe, Nachlass, Rang … bleiben mit der letzten Position und ihrer Titelsumme auf einer Seite (Fehler 10.12.2026: „Rang“ stand allein auf Seite 2)
  const schluss = 5 + (A.some((a) => w.get(a.id)?.fehlend) ? 1 : 0);
  // Breiten nach dem Inhalt (kern/druck.ts, Tabellen mit Gruppen): EP und GP je Bieter:in eng beieinander, den Rest nimmt der Text
  return [{ eng: true, zusammen: schluss, gruppen: [{ titel: '', spalten: 4 }, ...A.map((a) => ({ titel: firma(String(a.werte.bieter)), spalten: 2 })), ...extra.map((x) => ({ titel: x.titel, spalten: 2 }))],
    spalten: [{ titel: 'OZ' }, { titel: 'Leistung', zweizeilig: true }, { titel: 'Menge', rechts: true }, { titel: 'EH' },
      ...Array.from({ length: gruppen }).flatMap(() => [{ titel: 'EP', rechts: true }, { titel: 'GP', rechts: true }])], zeilen },
    ...(B.length ? [{ titel: 'Bemerkungen', fliesstext: true, spalten: [{ titel: '' }], zeilen: B.map((b) => ({ zellen: [fussnote(b, firma(String(A.find((a) => a.id === b.angebot)?.werte.bieter ?? '')))] })) }] : [])];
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
  const w = wertung(P, [angebot], preis)[0], alle = nachKennung(P);
  const zeilen: DruckTabelle['zeilen'] = [];
  for (const q of P) {
    if (q.werte.art === 'titel') { zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), '', '', '', ''], art: 'titel' }); continue; }
    if (istText(q.werte.art)) { zeilen.push({ zellen: ['', String(q.werte.kurztext ?? ''), '', '', '', ''], art: 'hinweis' }); if (mitLang) langZeile(zeilen, q, 6); continue; }
    const e = preis('', q.id), g = e == null ? null : gpVon(q, alle, lvMenge, (y) => preis('', y.id));
    zeilen.push({ zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), ...mengeUndEinheit(q), e == null ? '–' : epText(e), g == null || !zaehlt(q) ? '' : eur(g)], art: zaehlt(q) ? undefined : 'hinweis' });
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
      zeilen.push({ zellen: ['', datumText(z.werte.datum), String(z.werte.ort ?? ''), String(z.werte.rechenweg ?? '') + anteilText(z), b == null ? '?' : mengeText(b), String(q.werte.einheit ?? '')] }); }
    zeilen.push({ zellen: ['', '', '', `Summe ${String(q.werte.oz ?? '')}`, mengeText(rundAuf(summe, 3)), String(q.werte.einheit ?? '')], art: 'summe' });
  }
  return zeilen.length ? [{ spalten: [{ titel: 'OZ' }, { titel: 'Datum' }, { titel: 'Ort / Bauteil' }, { titel: 'Rechenweg' }, { titel: 'Menge', rechts: true }, { titel: 'EH' }], zeilen }] : [];
}

/** Leistungen eines Nachtrags mit ihren Preisen (Nachtragsempfehlung): OZ, Kurztext, Menge, EP, GP und die Summe. */
export function nachtragsTabelle(positionen: E[]): DruckTabelle[] {
  const P = nachOz(positionen.filter((q) => !istText(q.werte.art)));
  if (!P.length) return [];
  let summe = 0; const alle = nachKennung(P);
  const zeilen: DruckTabelle['zeilen'] = P.map((q) => { const e = lvEp(q), g = e == null || !zaehlt(q) ? null : gpVon(q, alle, lvMenge, lvEp);
    if (g) summe += g;
    return { zellen: [String(q.werte.oz ?? ''), String(q.werte.kurztext ?? ''), ...mengeUndEinheit(q), e == null ? '' : epText(e), g == null ? '' : eur(g)] }; });
  zeilen.push({ zellen: ['', 'Summe netto laut Positionen', '', '', '', eur(rund2(summe))], art: 'summe' });
  return [{ spalten: [{ titel: 'OZ' }, { titel: 'Leistung' }, { titel: 'Menge', rechts: true }, { titel: 'EH' }, { titel: 'EP €', rechts: true }, { titel: 'GP €', rechts: true }], zeilen }];
}

const firmaVon = (hole: Hole) => (k: string) => String(hole('kontakt', 'id', k)[0]?.werte.name ?? 'Bieter:in');
/** Vergabevorschlag: die Angebote nach Rang – vorgeschlagen (◆) ist das beauftragte, sonst das auf Rang 1. */
export function vergabeTabelle(positionen: E[], angebote: E[], preise: E[], firma: (k: string) => string): DruckTabelle[] {
  const ep = new Map(preise.map((x) => [`${String(x.werte.angebot)}|${String(x.werte.position)}`, x.werte.ep == null ? null : Number(x.werte.ep)]));
  const w = wertung(positionen, angebote, (a, p) => ep.get(`${a}|${p}`) ?? null), nachId = new Map(angebote.map((a) => [a.id, a]));
  const vor = angebote.find((a) => a.werte.beauftragt === true)?.id ?? w.find((x) => x.rang === 1)?.angebot;
  const zeilen = [...w].sort((a, b) => (a.rang ?? 999) - (b.rang ?? 999)).map((x) => { const a = nachId.get(x.angebot)!;
    const hinweis = [a.werte.ausgeschlossen === true ? 'ausgeschlossen' : '', x.fehlend ? `${x.fehlend} ${x.fehlend === 1 ? 'Preis fehlt' : 'Preise fehlen'}` : '', a.werte.skonto ? `Skonto ${mengeText(zahl(a.werte.skonto))} %` : ''].filter(Boolean).join(' · ');
    return { zellen: [x.angebot === vor ? '◆' : '', x.rang == null ? '–' : String(x.rang), firma(String(a.werte.bieter ?? '')), eur(x.netto), zahl(a.werte.nachlass) ? `${mengeText(zahl(a.werte.nachlass))} %` : '', eur(x.nachLass), hinweis] }; });
  return [{ spalten: [{ titel: '' }, { titel: 'Rang' }, { titel: 'Firma' }, { titel: 'Summe netto €', rechts: true }, { titel: 'Nachlass', rechts: true }, { titel: 'nach Nachlass €', rechts: true }, { titel: 'Hinweis' }], zeilen }];
}

/** Eröffnungsprotokoll: jedes eingegangene Angebot in der Reihenfolge des Eingangs. */
export function eroeffnungTabelle(positionen: E[], angebote: E[], preise: E[], firma: (k: string) => string): DruckTabelle[] {
  const ep = new Map(preise.map((x) => [`${String(x.werte.angebot)}|${String(x.werte.position)}`, x.werte.ep == null ? null : Number(x.werte.ep)]));
  const w = new Map(wertung(positionen, angebote, (a, p) => ep.get(`${a}|${p}`) ?? null).map((x) => [x.angebot, x]));
  const ja = (v: unknown) => (v === true ? 'ja' : v === false ? 'nein' : '');
  const zeilen = [...angebote].sort((a, b) => String(a.werte.eingang ?? '').localeCompare(String(b.werte.eingang ?? ''))).map((a, i) => ({ zellen: [String(i + 1), firma(String(a.werte.bieter ?? '')),
    datumText(a.werte.eingang) + (a.werte.verspaetet === true ? ' – verspätet' : ''), eur(w.get(a.id)?.netto ?? null), zahl(a.werte.nachlass) ? `${mengeText(zahl(a.werte.nachlass))} %` : '', ja(a.werte.unterschrieben), ja(a.werte.vollstaendig), a.werte.nebenangebote === true ? 'ja' : ''] }));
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
    return preisspiegelTabelle(hole('lv_position', 'lv', lv.id), A, hole('angebot_preis', 'projekt', String(lv.werte.projekt ?? '')).filter((x) => ids.has(String(x.werte.angebot))), firmaVon(hole),
      { lang: !!wahl?.an('lang'), schaetzung: !!wahl?.an('schaetzung'), mittel: !!wahl?.an('mittel'), abweichung: wahl?.an('abweichung') ? (wahl.an('abweichung_schaetzung') ? 'schaetzung' : 'mittel') : null, bemerkungen: !wahl?.an('bemerkungen.aus') }); },
  // Wunsch 10.12.2026: Schätzpreis und Mittelwert gut sichtbar oben in der Vorschau, die Bieter:innen als Auswahlliste mit Häkchen
  schalter: [{ name: 'schaetzung', titel: 'Schätzpreis', oben: true }, { name: 'mittel', titel: 'Mittelwert', oben: true },
    { name: 'abweichung', titel: 'Abweichung als Balken', oben: true }, { name: 'abweichung_schaetzung', titel: 'Abweichung vom Schätzpreis (sonst vom Mittelwert)', oben: true },
    { name: 'bemerkungen.aus', titel: 'Bemerkungen als Fußnoten', oben: true },   // ab Werk an („.aus“: der Haken zeigt an, solange nicht abgewählt)
    { name: 'lang', titel: 'Mit Langtexten' }],
  waehlbar: { titel: 'Bieter:innen', objekt: 'angebot', feld: 'lv', name: (w, zu) => String(zu('kontakt', String(w.bieter ?? ''))?.name ?? 'Bieter:in'), ohne: (w) => w.ausgeschlossen === true },
    // Wunsch 07.12.2026: immer quer; 10.12.2026: A4 bis 8 Bieter:innen, A3 bis 16 (vier feste Spalten, dann EP und GP je Spaltengruppe –
    // Schätzpreis und Mittelwert zählen wie eine Bieter:in, sie brauchen denselben Platz)
    papier: { titel: 'Quer: A4 bis 8 Bieter:innen, darüber A3', wenn: (t) => (((t[0]?.spalten.length ?? 0) - 4) / 2 > 8 ? 'a3quer' : 'quer') } },
  'ava.angebot_lv': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'lv' }, { objekt: 'angebot_preis', feld: 'angebot', wert: 'id' }],
    tabellen: (hole, a, wahl) => angebotsLvTabelle(hole('lv_position', 'lv', String(a.werte.lv ?? '')), a, hole('angebot_preis', 'angebot', a.id), !!wahl?.an('lang')),
    schalter: [{ name: 'lang', titel: 'Mit Langtexten' }] },
  'ava.massenermittlung': { braucht: [{ objekt: 'lv_position', feld: 'lv', wert: 'id' }, { objekt: 'aufmass', feld: 'lv', wert: 'id' }],
    tabellen: (hole, lv) => massenTabelle(hole('lv_position', 'lv', lv.id), hole('aufmass', 'lv', lv.id)) },
  'ava.nachtragspositionen': { braucht: [{ objekt: 'lv_position', feld: 'nachtrag', wert: 'id' }], tabellen: (hole, nt) => nachtragsTabelle(hole('lv_position', 'nachtrag', nt.id)) },
};
