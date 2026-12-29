// Die Zahlen eines LV – EINE Rechnung für Oberfläche (Karte, Aufträge, Kostenkontrolle) und Ausdruck (Kostenkontrolle drucken):
// Schätzung, bestes Angebot, Auftrag (nach Nachlass), Nachträge, Leistungsstand nach Aufmaß, abgerechnet. Reine Rechnung: im Browser,
// auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import type { Druckquelle, Hole } from '../../kern/druck';
import { auftragsstand, ausgeschrieben, gpVon, nachKennung, nachOz, summeGeschaetzt, wertung, zaehlt, zahl, bedingungenAus, gewaehrleistungBis, type Auftragsstand } from './rechnung';
import { abgerechnetAus, geprueft, ketteVon, standAus, zeilenBis } from './aufmass';
import { epAus } from './freigabe';
import { lvStandAus, type LvStand } from './lvstand';
import { LV_STATUS } from './beipackzettel';
import { BUERO_ID } from '../verwaltung/beipackzettel';
import { anzahlText, nachNummer, euro0, rund2 } from '../../kern/werttext';
import { datumText } from '../../kern/datum';

type E = { id: string; werte: Werte };
/** Was zu den Zahlen eines LV gehört (alle Positionen mit Nachträgen, die Angebote und ihre Preise, Nachträge, Rechnungen, Aufmaß). */
export interface LvDaten { lv?: E; positionen: E[]; angebote: E[]; preise: E[]; nachtraege: E[]; rechnungen: E[]; aufmass: E[] }
export interface LvZahlenRoh { schaetzung: number; bestes: number | null; besterAngebot: string | null; auftrag: E | undefined; haupt: number; nachlass: number;
  stand: Auftragsstand; leistung: number; abgerechnet: number; rechnungen: number; angebote: number /* gewertete Angebote */ }

export function lvZahlenAus(d: LvDaten): LvZahlenRoh {
  const alleP = nachOz(d.positionen), pos = alleP.filter(ausgeschrieben);
  const pr = new Map(d.preise.map((x) => [`${x.werte.angebot}:${x.werte.position}`, x]));
  const w = wertung(pos, d.angebote, (a, q) => (pr.has(`${a}:${q}`) ? zahl(pr.get(`${a}:${q}`)!.werte.ep) : null));
  const erster = w.find((x) => x.rang === 1), auftrag = d.angebote.find((x) => x.werte.beauftragt === true);
  const ohneLv = !!d.lv?.werte.ohne_lv;   // Auftrag ohne LV: die eingetragene Auftragssumme
  const nachlass = zahl(auftrag?.werte.nachlass), haupt = !auftrag ? 0 : ohneLv ? zahl(d.lv?.werte.auftragssumme) : w.find((x) => x.angebot === auftrag.id)?.nachLass ?? 0;
  // ruht der Auftrag (Vergabe aufgehoben, lv.auftrag_ruht), zählen seine Rechnungen nicht
  const rechnungen = d.lv?.werte.auftrag_ruht ? [] : [...d.rechnungen].sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')));
  // Leistungsstand: geprüfte Mengen (Aufmaß) × EP des Auftrags (Nachtragspositionen: ihr eigener EP), nach Nachlass
  const ep = epAus(d.angebote, d.preise), stand = standAus(zeilenBis(d.aufmass, rechnungen, null));
  const alle = nachKennung(alleP), menge = (y: E) => stand.get(y.id) ?? 0;
  const summe = (P: E[]) => P.filter(zaehlt).reduce((s, q) => s + gpVon(q, alle, menge, ep), 0);
  // der Nachlass in € geht einmal vom Hauptauftrag ab, sobald dort etwas geleistet bzw. abgerechnet ist – wie in der Rechenleiter (rechnung.ts)
  const nachNachlass = (betrag: number, haupt: boolean) => rund2(betrag * (1 - nachlass / 100) - (haupt ? zahl(auftrag?.werte.nachlass_eur) : 0));
  return {
    leistung: auftrag ? nachNachlass(summe(alleP), summe(pos) > 0) : 0,
    schaetzung: summeGeschaetzt(pos), bestes: erster?.nachLass ?? null, besterAngebot: erster?.angebot ?? null,
    auftrag, haupt, nachlass, stand: auftragsstand(haupt, auftrag ? d.nachtraege : [], alleP, nachlass),
    abgerechnet: nachNachlass(abgerechnetAus(rechnungen), rechnungen.some((r) => geprueft(r) && ketteVon(r) === 'haupt')), rechnungen: rechnungen.length, angebote: w.filter((x) => x.rang != null).length,
  };
}

/** Eine Zeile der Kostenkontrolle (wie bisher): Schätzung, bestes Angebot, Auftrag, Nachträge, abgerechnet, noch offen, Abweichung zur
 *  Schätzung – mit Auftrag der aktuelle Auftrag, sonst das beste Angebot. */
export function kostenZeile(z: LvZahlenRoh) {
  const v = z.auftrag ? z.stand.aktuell : z.bestes;
  return { schaetzung: z.schaetzung || null, bestes: z.bestes, auftrag: z.auftrag ? z.haupt : null, nachtraege: z.auftrag && z.stand.beauftragt ? z.stand.beauftragt : null,
    abgerechnet: z.rechnungen ? z.abgerechnet : null, offen: z.auftrag ? rund2(z.stand.aktuell - z.abgerechnet) : null,
    abweichung: v == null || !z.schaetzung ? null : rund2(v - z.schaetzung), prozent: v == null || !z.schaetzung ? null : (v - z.schaetzung) / z.schaetzung * 100 };
}
export const KK_STAND = Object.fromEntries(LV_STATUS.map((x) => [x.wert, x.titel])) as Record<LvStand, string>;
const pz = (p: number | null) => (p == null ? '' : `${p >= 0 ? '+' : ''}${Math.round(p)} %`);

/** Kostenkontrolle drucken (wie bisher „Drucken“): je LV des Projekts eine Zeile, darunter die Summe. */
export const KOSTENKONTROLLE_QUELLE: Druckquelle = {
  braucht: [{ objekt: 'lv', feld: 'projekt', wert: 'id' }, { objekt: 'lv_position', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } }, { objekt: 'angebot', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } },
    { objekt: 'angebot_preis', feld: 'projekt', wert: 'id' }, { objekt: 'nachtrag', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } }, { objekt: 'rechnung', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } },
    { objekt: 'aufmass', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } }, { objekt: 'kontakt', feld: 'id', aus: { objekt: 'angebot', feld: 'bieter' } }, { objekt: 'gewerk', feld: 'id', aus: { objekt: 'lv', feld: 'gewerk' } }],
  tabellen: (hole: Hole, projekt) => {
    const lvs = hole('lv', 'projekt', projekt.id).filter((l) => !l.werte.archiviert).sort(nachNummer);
    const S = { schaetzung: 0, bestes: 0, auftrag: 0, nachtraege: 0, abgerechnet: 0, offen: 0, v: 0, s: 0 };
    const zeilen = lvs.map((l) => {
      const angebote = hole('angebot', 'lv', l.id), ids = new Set(angebote.map((a) => a.id));
      const preise = hole('angebot_preis', 'projekt', projekt.id).filter((x) => ids.has(String(x.werte.angebot))), rechnungen = hole('rechnung', 'lv', l.id);
      const mitPreis = new Set(preise.map((x) => String(x.werte.angebot))), stand = lvStandAus(l, angebote, (a) => mitPreis.has(a), rechnungen.length > 0);
      const z = lvZahlenAus({ lv: l, positionen: hole('lv_position', 'lv', l.id), angebote, preise,
        nachtraege: hole('nachtrag', 'lv', l.id), rechnungen, aufmass: hole('aufmass', 'lv', l.id) });
      const k = kostenZeile(z), firma = z.auftrag ? String(hole('kontakt', 'id', String(z.auftrag.werte.bieter ?? ''))[0]?.werte.name ?? '') : '';
      const gewerk = String(hole('gewerk', 'id', String(l.werte.gewerk ?? ''))[0]?.werte.name ?? '');
      S.schaetzung += k.schaetzung ?? 0; S.bestes += k.bestes ?? 0; S.auftrag += k.auftrag ?? 0; S.nachtraege += k.nachtraege ?? 0; S.abgerechnet += k.abgerechnet ?? 0; S.offen += k.offen ?? 0;
      if (k.prozent != null) { S.v += (k.schaetzung ?? 0) + (k.abweichung ?? 0); S.s += k.schaetzung ?? 0; }
      return { zellen: [String(l.werte.nummer ?? ''), [String(l.werte.name ?? ''), gewerk, firma].filter(Boolean).join(' · '), KK_STAND[stand],
        euro0(k.schaetzung), `${euro0(k.bestes)}${z.angebote ? ` (${z.angebote})` : ''}`, euro0(k.auftrag), euro0(k.nachtraege), euro0(k.abgerechnet), euro0(k.offen), pz(k.prozent)] };
    });
    return [{ spalten: [{ titel: 'Nr.' }, { titel: 'LV' }, { titel: 'Stand' }, { titel: 'Schätzung', rechts: true }, { titel: 'bestes Angebot (Anzahl)', rechts: true }, { titel: 'Auftrag', rechts: true },
      { titel: 'Nachträge', rechts: true }, { titel: 'abgerechnet', rechts: true }, { titel: 'noch offen', rechts: true }, { titel: 'Abw. zur Schätzung', rechts: true }],
      zeilen: [...zeilen, { art: 'summe' as const, zellen: ['', 'Summe netto', '', euro0(S.schaetzung), euro0(S.bestes), euro0(S.auftrag), euro0(S.nachtraege), euro0(S.abgerechnet), euro0(S.offen), S.s ? pz((S.v / S.s - 1) * 100) : ''] }] }];
  },
};

/** Liste der Gewährleistungsfristen (HOAI LPh 8 „Auflisten der Verjährungsfristen für Mängelansprüche“, Projektabschluss 08.12.2026):
 *  je beauftragtem LV Firma, Abnahme, Jahre und Ende der Verjährung, dazu die Sicherheit. Jahre und Form erbt das LV von Projekt und Büro. */
export const GEWAEHRLEISTUNG_QUELLE: Druckquelle = {
  braucht: [{ objekt: 'lv', feld: 'projekt', wert: 'id' }, { objekt: 'angebot', feld: 'lv', aus: { objekt: 'lv', feld: 'id' } }, { objekt: 'kontakt', feld: 'id', aus: { objekt: 'angebot', feld: 'bieter' } },
    { objekt: 'buero', feld: 'id', fest: BUERO_ID }],
  tabellen: (hole: Hole, projekt) => {
    const buero = hole('buero', 'id', BUERO_ID)[0]?.werte ?? {};
    const geerbt = (l: { werte: Werte }, f: string) => [l.werte[f], projekt.werte[`lv_${f}`], buero[`lv_${f}`]].find((x) => x != null && x !== '') ?? null;
    const zeilen = hole('lv', 'projekt', projekt.id).filter((l) => !l.werte.archiviert).sort(nachNummer)
      .flatMap((l) => { const auftrag = hole('angebot', 'lv', l.id).find((a) => a.werte.beauftragt === true); if (!auftrag) return [];
        const w = { ...l.werte, gewaehrleistung_jahre: geerbt(l, 'gewaehrleistung_jahre'), ma_form: geerbt(l, 'ma_form') }, b = bedingungenAus(w), bis = gewaehrleistungBis(b);
        return [{ zellen: [String(l.werte.nummer ?? ''), String(l.werte.name ?? ''), String(hole('kontakt', 'id', String(auftrag.werte.bieter ?? ''))[0]?.werte.name ?? ''),
          b.abnahme ? datumText(b.abnahme) : 'noch nicht abgenommen', anzahlText(b.gewaehrleistungJahre ?? 4, 'Jahr', 'Jahre'), datumText(bis),
          w.ma_form === 'buergschaft' ? (l.werte.ma_rueckgabe ? `Bürgschaft, zurück am ${datumText(String(l.werte.ma_rueckgabe))}` : l.werte.ma_eingang ? 'Bürgschaft liegt vor' : 'Bürgschaft fehlt') : 'Einbehalt'] }]; });
    return zeilen.length ? [{ spalten: [{ titel: 'Nr.' }, { titel: 'Leistung' }, { titel: 'Firma' }, { titel: 'Abnahme' }, { titel: 'Verjährung nach' }, { titel: 'Mängelansprüche bis' }, { titel: 'Sicherheit' }], zeilen }] : [];
  },
};

export const DRUCKQUELLEN: Record<string, Druckquelle> = { 'ava.kostenkontrolle': KOSTENKONTROLLE_QUELLE, 'ava.gewaehrleistung': GEWAEHRLEISTUNG_QUELLE };
