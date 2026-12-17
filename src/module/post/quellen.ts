// „Alles offen“ für eine Person – die eine Stelle, die aus den Einträgen die Quellen baut und die Regeln anwendet (Teil 2 der
// Benachrichtigungen, 05.12.2026): der Browser rechnet damit die Liste, der Server dieselbe Liste für Mail und Meldung bei
// geschlossenem Portal. Was nur eine Seite kann (Pläne, Budget, Planversand, Bauvorlagen, Urlaub), kommt fertig als „dazu“.
import type { Werte } from '../../kern/modell';
import { allesOffen, type OffenPunkt, type OffenQuellen } from './offen';
import { anwenden, regelnFuer, wertVon, type RegelStand } from './zutun';
import { wikiStand } from '../wiki/wiki';
import { laufendAm } from '../bautagebuch/soll';
import type { Plan } from '../bauzeitenplan/plan';
import { planStandLesen } from '../dateien/planname';
import { BAUVORLAGEN, nachFrist } from '../bauantrag/antrag';
import { lvZahlenAus } from '../ava/zahlen';
import { einstellungen, kostenzeilen, rechnen, standLesen, type Ansatz } from '../baukosten/rechnen';
import { akteFrist } from '../personal/kostensatz';

type Z = { id: string; werte: Werte };
export interface OffenDaten {
  lebende: (objekt: string) => Z[];
  darf: (objekt: string, art: 'lesen' | 'schreiben') => boolean;
  name: (objekt: string, id: string) => string;
  ich: string;
  heute: string;
  honorarZiel: number;   // Zahlungsziel der Honorarrechnungen (Tage)
}
/** Regeln, wie sie für diese Person gelten (Büro, eigene Abweichungen, Teams und Rollen in „für“) */
export const regelnVon = (d: OffenDaten): Record<string, RegelStand> =>
  regelnFuer(d.lebende('zutun_regel'), d.lebende('zutun_eigen').filter((x) => x.werte.benutzer === d.ich), { teams: d.lebende('projektteam'), benutzer: d.lebende('benutzer') },
    d.lebende('zutun_zusatz').filter((x) => x.werte.benutzer === d.ich));
/** Regeln eingerichtet (17.12.2026): das Büro hat seine Vorlage freigegeben und die Person ihren Assistenten durchlaufen */
export const eingerichtetVon = (d: OffenDaten): boolean => !!d.lebende('post_einstellung')[0]?.werte.regeln_freigabe
  && !!d.lebende('benutzer').find((b) => b.id === d.ich)?.werte.regeln_eingerichtet;
/** Welche Projekte meine sind (Mitglied, oder das Projekt hat keine Mitglieder) – für „meine Projekte“ der Regeln */
export function kontextVon(d: OffenDaten): { ich: string; heute: string; meine: (projekt: string) => boolean } {
  const mitglied = d.lebende('projekt_mitglied');
  const meine = new Set(mitglied.filter((m) => m.werte.benutzer === d.ich).map((m) => String(m.werte.projekt))), mitMitgliedern = new Set(mitglied.map((m) => String(m.werte.projekt)));
  return { ich: d.ich, heute: d.heute, meine: (pr) => meine.has(pr) || !mitMitgliedern.has(pr) };
}
/** Regler je Projekt (lauter · leiser · aus) */
export const stufeVon = (d: OffenDaten) => { const m = new Map(d.lebende('zutun_projekt').map((z) => [String(z.werte.projekt), String(z.werte.stufe ?? '')])); return (pr: string) => m.get(pr) ?? ''; };

/** Aus den gültigen Bauzeitenplänen: laufende Leistungen (Verzug, Termine) und alle Leistungen mit Beginn (Vergabe, Firma fehlt) */
export function ausPlaenen(plaene: { projekt: string; plan: Plan }[], heute: string): Pick<OffenQuellen, 'verzug' | 'laufend' | 'leistungen'> {
  const laufend = plaene.flatMap(({ projekt: pr, plan }) => laufendAm(plan, heute).map((l) => ({ projekt: pr, firma: l.firma, leistung: l.name, id: l.id, verzug: l.verzug, ende: l.ende, ist: l.ist, gewerk: l.gewerk })));
  const leistungen = plaene.flatMap(({ projekt: pr, plan }) => plan.reihe.flatMap((v) => {
    const t = plan.erg.termine.get(v.id);
    return t && !t.gruppe && t.anfang ? [{ projekt: pr, id: v.id, name: String(v.werte.name ?? ''), gewerk: String(v.werte.gewerk ?? ''), firma: String(v.werte.firma ?? ''), anfang: String(t.anfang) }] : [];
  }));
  return { verzug: laufend, laufend, leistungen };
}

/** Pläne nicht versendet: Stand der letzten Einlesung je Projekt gegen die Planversandliste (Browser und Server gleich) */
export function planversandAus(d: Pick<OffenDaten, 'lebende'>, projekt: string | null): NonNullable<OffenQuellen['plaene']> {
  return d.lebende('plan_projekt').filter((s) => !projekt || s.werte.projekt === projekt).map((s) => ({ projekt: String(s.werte.projekt), id: s.id, plaene: planStandLesen(s.werte.plaene),
    versendet: new Set(d.lebende('planversand').filter((v) => v.werte.projekt === s.werte.projekt).flatMap((v) => String(v.werte.dateien ?? '').split('\n').filter(Boolean))) }));
}
/** Bauvorlagen „wird nachgereicht“ mit ihrer Frist (Bezug: Beginn einer Leistung im gültigen Bauzeitenplan) */
export function nachreichenAus(d: Pick<OffenDaten, 'lebende' | 'name'>, plan: (projekt: string) => Plan | undefined, projekt: string | null): NonNullable<OffenQuellen['nachreichen']> {
  // dazu, was die Behörde nach der Einreichung verlangt: offene Nachforderungen und Auflagen (08.12.2026)
  const punkte = d.lebende('antragspunkt').filter((x) => x.werte.erledigt !== true && (!projekt || x.werte.projekt === projekt)).map((x) => ({ id: x.id, objekt: 'antragspunkt', projekt: String(x.werte.projekt ?? ''),
    frist: String(x.werte.frist ?? ''), titel: `${x.werte.art === 'auflage' ? 'Auflage' : 'Nachforderung'}: ${String(x.werte.text ?? '')}`, liefert: '', antrag: x.werte.version ? d.name('version', String(x.werte.version)) : '' }));
  return [...punkte, ...d.lebende('bauvorlage').filter((b) => b.werte.stand === 'nachgereicht' && (!projekt || b.werte.projekt === projekt)).map((b) => {
    const pr = String(b.werte.projekt ?? ''), pl = plan(pr);
    const beginn = (id: string) => pl?.zeilen.find((z) => z.id === id)?.termin.anfang;
    return { id: b.id, projekt: pr, frist: nachFrist(b.werte, beginn), titel: BAUVORLAGEN.find((x) => x.schluessel === b.werte.schluessel)?.titel ?? 'Bauvorlage',
      liefert: b.werte.liefert ? d.name('kontakt', String(b.werte.liefert)) : '', antrag: b.werte.version ? d.name('version', String(b.werte.version)) : '' };
  })];
}

/** Budget überschritten: je Projekt Aufträge + beauftragte Nachträge (wie die Kostenkontrolle) gegen den festgehaltenen Stand der
 *  Kostenermittlung (gültige Version, sonst die erste) – Browser und Server gleich (05.12.2026) */
export function budgetAus(d: Pick<OffenDaten, 'lebende'>, projekt: string | null): NonNullable<OffenQuellen['budget']> {
  const lvs = d.lebende('lv').filter((l) => !l.werte.archiviert && (!projekt || l.werte.projekt === projekt));
  const je = (o: string, feld: string) => { const m = new Map<string, Z[]>(); for (const z of d.lebende(o)) { const k = String(z.werte[feld] ?? ''); (m.get(k) ?? m.set(k, []).get(k)!).push(z); } return m; };
  const pos = je('lv_position', 'lv'), ang = je('angebot', 'lv'), nach = je('nachtrag', 'lv'), rech = je('rechnung', 'lv'), auf = je('aufmass', 'lv');
  const preis = je('angebot_preis', 'angebot');
  return [...new Set(lvs.map((l) => String(l.werte.projekt)))].flatMap((pr) => {
    const kv = d.lebende('version').filter((v) => v.werte.projekt === pr && v.werte.bereich === 'baukosten')
      .sort((a, b) => Number(b.werte.gueltig === true) - Number(a.werte.gueltig === true) || String(a.werte.name).localeCompare(String(b.werte.name), 'de'))[0];
    const ke = kv && d.lebende('kostenermittlung').find((k) => k.werte.version === kv.id), st = ke && standLesen(ke.werte.stand);
    if (!kv || !ke || !st) return [];
    const an: Record<string, Ansatz> = Object.fromEntries(d.lebende('kostenansatz').filter((a) => a.werte.version === kv.id).map((a) => [String(a.werte.schluessel), { ep: a.werte.ep as number | null, menge: a.werte.menge as number | null }]));
    const erg = rechnen(kostenzeilen(st, an), einstellungen(ke.werte));
    const auftraege = lvs.filter((l) => l.werte.projekt === pr).reduce((s, l) => {
      const a = ang.get(l.id) ?? [], z = lvZahlenAus({ lv: l, positionen: pos.get(l.id) ?? [], angebote: a, preise: a.flatMap((x) => preis.get(x.id) ?? []), nachtraege: nach.get(l.id) ?? [], rechnungen: rech.get(l.id) ?? [], aufmass: auf.get(l.id) ?? [] });
      return s + (z.auftrag ? z.stand.aktuell : 0); }, 0);
    return auftraege ? [{ projekt: pr, id: ke.id, auftraege, budget: erg.kg300 + erg.kg400 }] : [];
  });
}

/** Alle Punkte – roh (ohne Regeln) oder so, wie diese Person sie sieht. projekt: nur dieses Projekt. */
export function offenFuer(d: OffenDaten, dazu: Partial<OffenQuellen>, o: { projekt?: string | null; roh?: boolean; rg?: Record<string, RegelStand> } = {}): OffenPunkt[] {
  const projekt = o.projekt ?? null, rg = o.rg ?? regelnVon(d), an = (k: string) => !!o.roh || rg[k]?.an !== false;
  const im = <T extends { werte: Record<string, unknown> }>(l: T[]) => (projekt ? l.filter((z) => z.werte.projekt === projekt) : l);
  const wert = (k: string) => (an(k) ? wertVon(rg, k) : undefined);
  const ichW = d.lebende('benutzer').find((b) => b.id === d.ich)?.werte ?? {};
  const team = new Map(d.lebende('projektteam').map((t) => [t.id, t.werte]));
  const berichte = Object.fromEntries(d.lebende('tagesbericht').map((b) => [b.id, b]));
  const ruht = new Set(d.lebende('lv').filter((l) => l.werte.auftrag_ruht).map((l) => l.id)), aktiv = (z: { werte: Record<string, unknown> }) => !ruht.has(String(z.werte.lv ?? ''));
  const punkte = allesOffen({ verzug: [], laufend: [], leistungen: [], ...dazu,
    werte: { planTage: wertVon(rg, 'planversand'), budgetToleranz: wertVon(rg, 'budget'), verzugAb: wertVon(rg, 'terminruege'), vergabeWochen: wert('vergabe'), firmaTage: wert('firma'), berichtTage: wert('tagesbericht') },
    ich: { id: d.ich, email: String(ichW.email ?? '') }, heute: d.heute,
    aufgaben: im(d.lebende('aufgabe')), team: (id) => team.get(id), eintraege: im(d.lebende('bericht_eintrag')), berichte, vorgaenge: im(d.lebende('postvorgang')),
    nachrichten: im(d.lebende('nachricht')), name: d.name,
    // was an einem ruhenden Auftrag hängt (Vergabe aufgehoben, lv.auftrag_ruht), ist kein To-do
    rechnungen: d.darf('rechnung', 'schreiben') ? im(d.lebende('rechnung')).filter(aktiv) : [], nachtraege: d.darf('nachtrag', 'schreiben') ? im(d.lebende('nachtrag')).filter(aktiv) : [],
    angebote: d.darf('angebot', 'lesen') ? im(d.lebende('angebot')) : [], lvs: d.darf('lv', 'lesen') ? im(d.lebende('lv')) : [],
    akquisen: d.darf('akquise', 'lesen') ? d.lebende('akquise') : [],
    ueberschlaege: d.darf('akquise', 'lesen') && d.darf('honorar_ueberschlag', 'lesen') ? d.lebende('honorar_ueberschlag') : [],
    ueberschlaegeSammeln: d.lebende('akquise_einstellung')[0]?.werte.ue_sammel === true,
    personalFristen: d.darf('personal_frist', 'lesen') ? d.lebende('personal_frist') : [],
    personen: d.darf('personal_person', 'lesen') ? d.lebende('personal_person') : [],
    akteFristJahre: akteFrist(d.lebende('personal_einstellung')[0]?.werte),
    eigeneAntraege: d.lebende('zeit_antrag').filter((a) => a.werte.benutzer === d.ich),
    antragErinnern: ((v) => (v == null || v === '' ? 3 : Math.max(0, Number(v) || 0)))(d.lebende('zeit_einstellung')[0]?.werte.antrag_erinnern),
    honorar: d.darf('honorar_auftrag', 'lesen') ? im(d.lebende('honorar_auftrag')) : [],
    honorarRechnungen: d.darf('honorar_rechnung', 'lesen') ? im(d.lebende('honorar_rechnung')).map((z) => ({ z, ziel: d.honorarZiel })) : [],
    mails: im(d.lebende('eingang').filter((x) => x.werte.benutzer === d.ich)), mailTage: Number(ichW.eingang_tage) || 1,
    vordrucke: projekt || !d.darf('vordruck', 'schreiben') ? [] : d.lebende('vordruck').filter((v) => ['neu', 'geaendert', 'entfallen'].includes(String(v.werte.abgleich ?? ''))).map((v) => ({ id: v.id, titel: `${v.werte.nr ? `Anlage ${String(v.werte.nr)} ` : ''}${String(v.werte.titel ?? '')}`.trim(), abgleich: String(v.werte.abgleich) })),
    wiki: projekt || !d.darf('wiki_pruefung', 'schreiben') ? [] : d.lebende('wiki_eintrag').filter((w) => !wikiStand(w, d.lebende('wiki_pruefung')).geprueft).map((w) => ({ id: w.id, titel: String(w.werte.titel ?? '') })) });
  if (o.roh) return punkte;
  return anwenden(punkte, rg, { ...kontextVon(d), zustand: d.lebende('zutun_zustand').filter((x) => x.werte.benutzer === d.ich), stufe: stufeVon(d), eingerichtet: eingerichtetVon(d) });
}
