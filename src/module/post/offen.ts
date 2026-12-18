// „Alles offen“ (wie bisher, eine Liste, zwei Orte): was zu erledigen ist – eigene Aufgaben, Mängel, Weisungen und „Zu erledigen“
// aus dem Bautagebuch, Termine (Firma laut Plan erwartet, nicht da), Verzug laut Bauzeitenplan, Fristen der Vorgänge und Rügen,
// Rechnungen in Prüfung (Frist VOB/B § 16), Nachträge ohne Entscheidung, Wiki-Einträge zu prüfen, fällige Erinnerungen. Post & Vorgänge zeigt die ganze Liste, die Startseite die nächsten Punkte daraus.
// Reine Rechnung – im Browser und in den Tests gleich.
import { personenVon } from '../../kern/personen';
import { datumText, plusTage, tagBerlin } from '../../kern/datum';
import { EINWILLIGUNG_ROT_NACH } from '../personal/beipackzettel';
import type { Werte } from '../../kern/modell';
import { RUEGE_AB } from '../bautagebuch/soll';
import { pruefFrist } from '../ava/aufmass';
import { fristEnde } from '../ava/rechnung';
import { NT_FRISTEN } from '../ava/nachtragsablauf';
import { pruefpflicht, sichtbarBis } from './eingang';
import { nurZeichen, euro0, nummerUndName, jsonAus } from '../../kern/werttext';
import { sichtbarVon } from '../../kern/personen';
import type { PlanStandZeile } from '../dateien/planname';

export type OffenArt = 'aufgabe' | 'andere' | 'erledigen' | 'mangel' | 'weisung' | 'termin' | 'verzug' | 'rechnung' | 'skonto' | 'nachtrag' | 'vergabe' | 'firma' | 'bericht' | 'nachreichen' | 'mail' | 'vordruck' | 'wiki' | 'erinnerung' | 'frist' | 'warte' | 'budget' | 'planversand' | 'honorar' | 'akquise' | 'personal' | 'urlaub' | 'eingegangen';
/** Auswahl oben in der Liste (wie bisher): „Alle“ ohne „Warte auf“. */
// Entscheidung E2 (11.12.2026): „Wichtig“ ist kein Filter mehr, sondern der Schalter „Wichtiges zuerst“; „Zu erledigen“ heißt „Aus dem Bautagebuch“
export const OFFEN_FILTER: { k: 'alle' | OffenArt | 'bautagebuch' | 'wichtig'; titel: string }[] = [
  { k: 'alle', titel: 'Alle' }, { k: 'aufgabe', titel: 'To-dos' }, { k: 'erledigen', titel: 'Aus dem Bautagebuch' }, { k: 'mail', titel: 'Mails' }, { k: 'eingegangen', titel: 'Eingegangen' }, { k: 'mangel', titel: 'Mängel' }, { k: 'weisung', titel: 'Weisungen' },
  { k: 'termin', titel: 'Termine' }, { k: 'verzug', titel: 'Verzug' }, { k: 'budget', titel: 'Budget' }, { k: 'planversand', titel: 'Pläne' }, { k: 'frist', titel: 'Fristen' }, { k: 'rechnung', titel: 'Rechnungen' }, { k: 'skonto', titel: 'Skonto' }, { k: 'nachtrag', titel: 'Nachträge' }, { k: 'vergabe', titel: 'Vergabe' }, { k: 'firma', titel: 'Firma fehlt' }, { k: 'bericht', titel: 'Tagesbericht' }, { k: 'nachreichen', titel: 'Nachreichen' }, { k: 'vordruck', titel: 'Vordrucke' }, { k: 'wiki', titel: 'Wiki' }, { k: 'erinnerung', titel: 'Erinnerungen' }, { k: 'warte', titel: 'Warte auf' }];
export const OFFEN_WORT: Record<OffenArt, string> = { eingegangen: 'Eingegangen', aufgabe: 'To-do', andere: 'To-do anderer', erledigen: 'Aus dem Bautagebuch', mangel: 'Mangel', weisung: 'Weisung', termin: 'Termin', verzug: 'Verzug', rechnung: 'Rechnung', skonto: 'Skonto', nachtrag: 'Nachtrag', vergabe: 'Vergabe', firma: 'Firma fehlt', bericht: 'Tagesbericht', nachreichen: 'Nachreichen', mail: 'Mail', vordruck: 'Vordruck', wiki: 'Wiki', erinnerung: 'Erinnerung', frist: 'Frist', warte: 'Warte auf', budget: 'Budget', planversand: 'Plan', honorar: 'Honorar', akquise: 'Akquise', personal: 'Personal', urlaub: 'Urlaub' };

export interface OffenPunkt {
  key: string;
  art: OffenArt;
  titel: string;
  text: string;            // zweite Zeile: Firma, Herkunft …
  projekt: string;
  faellig: string;         // ISO-Datum oder ''
  ziel: { objekt: string; id: string };   // wohin ein Klick führt
  haken?: { objekt: string; id: string; werte?: Werte };   // abhakbar: ab Werk Feld „erledigt“ dieses Objekts, sonst diese Werte (z. B. Vordruck „gesehen“)
  firma?: string;          // bei Termin und Verzug: die Firma (für die Terminrüge)
  tage?: { tag: string; eintrag: string }[];   // bei Termin: die Tage „nicht da“ mit ihrem Eintrag im Tagesbericht (zum Zurücknehmen: „war doch da“)
  wichtig?: boolean;       // eigene Aufgabe „❗ wichtig“ (wie bisher): steht am selben Tag zuerst
  herkunft?: OffenArt;     // To-do aus einem Vorschlag: was er war (Mangel, Weisung …) – steht statt „To-do“ an der Zeile
  regel?: string;          // Zu-tun-Regel, nach der der Punkt erscheint (zutun.ts) – eigene Aufgaben haben keine
}
type Z = { id: string; werte: Werte };
/** Aufbewahrung der Personalakte nach dem Austritt (wie bisher ab Werk 3 Jahre) */
export const AKTE_FRIST_JAHRE = 3;

export interface OffenQuellen {
  ich: { id: string; email: string };
  heute: string;
  aufgaben: Z[];        // eigene Aufgaben (Post & Vorgänge)
  team?: (id: string) => Werte | undefined;   // Teams in „Für wen“ (Leitung, Mitglieder)
  eintraege: Z[];       // Einträge der Tagesberichte
  berichte: Record<string, Z | undefined>;   // Tagesberichte (für das Datum der „nicht da“-Einträge)
  vorgaenge: Z[];       // Vorgänge und Rügen (Post & Vorgänge)
  nachrichten: Z[];     // Postausgang (Erinnerungen)
  verzug: { projekt: string; firma: string; leistung: string; id: string; verzug: number; ende?: string; ist?: number; gewerk?: string }[];   // laufende Leistungen laut gültigem Bauzeitenplan (Ende, gemeldeter Fortschritt)
  budget?: { projekt: string; id: string; auftraege: number; budget: number }[];   // je Projekt: Aufträge + beauftragte Nachträge, Kostenermittlung KG 300 + 400 (id: die Kostenermittlung)
  plaene?: { projekt: string; id: string; plaene: PlanStandZeile[]; versendet: Set<string> }[];   // je Projekt der Stand der Pläne (plan_projekt) und die schon versendeten PDFs (Dateinamen)
  rechnungen?: Z[];     // Rechnungen (nur wer prüfen darf)
  nachtraege?: Z[];     // Nachträge (nur wer sie bearbeiten darf)
  wiki?: { id: string; titel: string }[];
  vordrucke?: { id: string; titel: string; abgleich: string }[];   // neue oder geänderte amtliche Vordrucke (bis „gesehen“)
  akteFristJahre?: number;   // Aufbewahrung der Personalakte (Einstellungen Personal), ab Werk AKTE_FRIST_JAHRE
  personalFristen?: Z[];   // Fristen je Person (nur, wer Personal sieht)
  personen?: Z[];       // Personal (nur, wer Personal sieht): Akten Ausgeschiedener nach der Aufbewahrungsfrist
  urlaubOffen?: { id: string; name: string; von: string; bis: string; art: string; tage: number; vertretung: string; rueckzug: boolean }[];   // für wer Urlaub entscheidet (vom Server)
  eigeneAntraege?: Z[]; // eigene Urlaubsanträge (entschieden in der letzten Woche; offene nach antragErinnern Tagen ohne Antwort)
  antragErinnern?: number;   // nach so vielen Tagen ohne Antwort ein Hinweis an die Person (0 = nie)
  akquisen?: Z[];       // Akquisen (nur, wer sie sieht): Wiedervorlage fällig
  ueberschlaege?: Z[];  // Honorar-Überschläge (nur, wer Akquisen sieht): die ohne Akquise zum Zuordnen
  ueberschlaegeSammeln?: boolean;   // Einstellungen Akquise: ein Sammel-Eintrag statt einer je Überschlag (wie bisher)
  honorar?: Z[];        // Honoraraufträge (nur die Büroleitung): nachfassen, Bindefrist, Vertrag fehlt
  honorarRechnungen?: { z: Z; ziel: number }[];   // gestellte Honorarrechnungen mit Zahlungsziel in Tagen – überfällig, bis bezahlt
  mails?: Z[];          // eigener Posteingang (nur, was noch nicht erledigt ist und keine Aufgabe hat)
  mailTage?: number;    // wie lange eine Mail steht (Tage ohne Wochenende)
  nachreichen?: { id: string; objekt?: string; titel: string; projekt: string; frist: string; liefert: string; antrag: string }[];   // Bauvorlagen „wird nachgereicht“ (Frist schon gerechnet)   // Wiki-Einträge, die ich fachlich prüfen soll
  name: (objekt: string, id: string) => string;
  /** Schwellen der Zu-tun-Regeln, die die Rechnung selbst braucht (an/aus, für wen und „Tage vorher“ wendet zutun.ts danach an) */
  werte?: { planTage?: number; budgetToleranz?: number; verzugAb?: number; vergabeWochen?: number; firmaTage?: number; berichtTage?: number };
  angebote?: Z[];       // für Skonto: Konditionen des beauftragten Angebots
  lvs?: Z[];            // für Vergabe vor Baubeginn
  leistungen?: { projekt: string; id: string; name: string; gewerk: string; firma: string; anfang: string }[];   // Leistungen der gültigen Bauzeitenpläne
  laufend?: { projekt: string; firma: string }[];   // heute laufende Leistungen (für „Tagesbericht fehlt“)
}

const plus = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
/** Arbeitstage (Mo–Fr) nach „von“ bis einschließlich „bis“. */
export function arbeitstageZwischen(von: string, bis: string): number {
  let n = 0;
  for (let d = plus(von, 1); d <= bis; d = plus(d, 1)) { const t = new Date(`${d}T12:00:00`).getDay(); if (t !== 0 && t !== 6) n++; }
  return n;
}

const erste = (t: unknown) => String(t ?? '').split('\n')[0]!.slice(0, 160);
const tageText = (n: number) => `${String(n).replace('.', ',')} AT`;

/** Alle offenen Punkte. Was schon als Rüge mit Frist läuft (Terminrüge an die Firma, nicht erledigt), steht dort als Frist –
 *  Termine und Verzug derselben Firma kommen dann nicht noch einmal. */
export function allesOffen(q: OffenQuellen): OffenPunkt[] {
  // Herkunft einer übernommenen To-do: gemerkt beim Herüberziehen, bei älteren aus dem Eintrag im Bautagebuch
  const eintragArt = new Map(q.eintraege.map((e) => [e.id, String(e.werte.art)]));
  const herkunftArt = (text: unknown): OffenArt | undefined => {
    const h = jsonAus<{ art?: string; objekt?: string; id?: string } | null>(text, null);
    if (!h) return undefined;
    if (h.art && h.art in OFFEN_WORT && h.art !== 'aufgabe') return h.art as OffenArt;
    const e = h.objekt === 'bericht_eintrag' && h.id ? eintragArt.get(h.id) : undefined;
    return e === 'aufgabe' ? 'erledigen' : e === 'mangel' || e === 'weisung' ? e : undefined;
  };
  const aus: OffenPunkt[] = [], w = q.werte ?? {}, verzugAb = w.verzugAb ?? RUEGE_AB;
  const firma = (id: unknown) => (id ? q.name('kontakt', String(id)) : '');
  for (const a of q.aufgaben) {
    if (a.werte.erledigt === true || a.werte.zurueckgelegt === true) continue;
    const an = personenVon(a.werte.personen, q.team), von = String(a.werte.von ?? '');
    const meins = an.includes(q.ich.id) || (!an.length && von === q.ich.id), warte = von === q.ich.id && an.length > 0 && !an.includes(q.ich.id);
    // To-dos anderer (Entscheidung 18.12.2026): mit Projekt sieht sie, wer das Projekt sieht (die Daten kommen schon nur dafür an), ohne Projekt nur,
    // wer markiert ist („sieht es“). Abhaken und ändern nur Zuständige und wer es angelegt hat – deshalb ohne Haken.
    if (!meins && !warte) {
      if (!a.werte.projekt && !sichtbarVon(a.werte.personen).includes(q.ich.id)) continue;
      const zust = an.length ? an : von ? [von] : [];
      aus.push({ key: `a:${a.id}`, art: 'andere', titel: erste(a.werte.titel) || 'Aufgabe', projekt: String(a.werte.projekt ?? ''), faellig: String(a.werte.faellig ?? ''),
        text: [zust.length ? `zuständig: ${zust.map((id) => q.name('benutzer', id)).join(', ')}` : '', erste(a.werte.notiz)].filter(Boolean).join(' · '),
        ziel: { objekt: 'aufgabe', id: a.id }, ...(a.werte.prio === true ? { wichtig: true } : {}) });
      continue;
    }
    aus.push({ key: `a:${a.id}`, art: warte ? 'warte' : 'aufgabe', titel: erste(a.werte.titel) || 'Aufgabe', projekt: String(a.werte.projekt ?? ''), faellig: String(a.werte.faellig ?? ''),
      text: [warte ? an.map((id) => q.name('benutzer', id)).join(', ') : von && von !== q.ich.id ? `von ${q.name('benutzer', von)}` : '', erste(a.werte.notiz)].filter(Boolean).join(' · '),
      ziel: { objekt: 'aufgabe', id: a.id }, haken: { objekt: 'aufgabe', id: a.id }, ...(a.werte.prio === true ? { wichtig: true } : {}), ...(herkunftArt(a.werte.herkunft) ? { herkunft: herkunftArt(a.werte.herkunft)! } : {}) });
  }
  for (const e of q.eintraege) {
    const art = String(e.werte.art);
    if (!['mangel', 'weisung', 'aufgabe'].includes(art) || e.werte.erledigt === true) continue;
    const frist = String(e.werte.frist ?? '');
    // Bautagebuch „zu erledigen“ heißt so – eine To-do ist es erst, wenn herübergezogen (Begriffe 05.12.2026)
    aus.push({ key: `b:${e.id}`, art: art === 'aufgabe' ? 'erledigen' : (art as OffenArt), titel: erste(e.werte.text) || (art === 'mangel' ? 'Mangel' : art === 'weisung' ? 'Weisung' : 'Zu erledigen'),
      projekt: String(e.werte.projekt ?? ''), faellig: frist,
      text: [firma(e.werte.firma), art === 'aufgabe' ? 'aus dem Bautagebuch' : '', frist && frist < q.heute ? 'Frist abgelaufen' : frist ? (e.werte.frist_uhrzeit ? `bis ${String(e.werte.frist_uhrzeit)} Uhr` : '') : 'ohne Frist'].filter(Boolean).join(' · '),
      ziel: { objekt: 'bericht_eintrag', id: e.id }, haken: { objekt: 'bericht_eintrag', id: e.id }, regel: 'maengel' });
  }
  // laufende Terminrügen: je Projekt und Firma die neueste – Termine davor und Verzug sind damit „in Arbeit“
  const ruege = new Map<string, string>();
  for (const v of q.vorgaenge) if (v.werte.art === 'terminruege' && v.werte.firma) {
    const k = `${String(v.werte.projekt)}|${String(v.werte.firma)}`, d = String(v.werte.datum ?? '');
    if (v.werte.erledigt !== true) ruege.set(k, '9999'); else if (!ruege.has(k) || ruege.get(k)! < d) ruege.set(k, d);
  }
  const termine = new Map<string, { projekt: string; firma: string; tage: { tag: string; eintrag: string }[] }>();
  for (const e of q.eintraege) {
    if (e.werte.art !== 'anwesend' || e.werte.nicht_da !== true || !e.werte.firma) continue;
    const tag = String(q.berichte[String(e.werte.bericht)]?.werte.datum ?? ''), k = `${String(e.werte.projekt)}|${String(e.werte.firma)}`;
    if (!tag || (ruege.get(k) ?? '') >= tag) continue;
    (termine.get(k) ?? termine.set(k, { projekt: String(e.werte.projekt), firma: String(e.werte.firma), tage: [] }).get(k)!).tage.push({ tag, eintrag: e.id });
  }
  for (const [k, t] of termine) {
    t.tage.sort((a, b) => a.tag.localeCompare(b.tag));
    aus.push({ key: `t:${k}`, art: 'termin', titel: `${firma(t.firma)} – ${t.tage.length} ${t.tage.length === 1 ? 'Tag' : 'Tage'} nicht da`, projekt: t.projekt, faellig: t.tage[0]!.tag, tage: t.tage,
      text: 'laut Bauzeitenplan erwartet, im Bautagebuch nicht da', ziel: { objekt: 'kontakt', id: t.firma }, firma: t.firma, regel: 'termine' });
  }
  const verzug = new Map<string, { projekt: string; firma: string; at: number; leistungen: string[]; id: string }>();
  for (const v of q.verzug) {
    if (!v.firma || v.verzug < verzugAb) continue;
    const k = `${v.projekt}|${v.firma}`;
    if (ruege.get(k) === '9999') continue;
    const g = verzug.get(k) ?? verzug.set(k, { projekt: v.projekt, firma: v.firma, at: 0, leistungen: [], id: v.id }).get(k)!;
    g.at = Math.max(g.at, v.verzug); g.leistungen.push(v.leistung);
  }
  for (const [k, g] of verzug) aus.push({ key: `v:${k}`, art: 'verzug', titel: `${firma(g.firma)} – ca. ${tageText(g.at)} im Verzug`, projekt: g.projekt, faellig: q.heute,
    text: g.leistungen.slice(0, 3).join(', '), ziel: { objekt: 'vorgang', id: g.id }, firma: g.firma, regel: 'terminruege' });
  // Leistungen im Verzug (wie bisher): Ende laut gültigem Bauzeitenplan vorbei, nicht als fertig gemeldet – je Leistung
  for (const v of q.verzug) {
    if (!v.ende || v.ende >= q.heute) continue;
    aus.push({ key: `u:${v.id}`, art: 'verzug', titel: `Im Verzug: ${v.leistung || 'Leistung'}`, projekt: v.projekt, faellig: v.ende,
      text: [`Ende war ${datumText(v.ende)}`, `${String(v.ist ?? 0).replace('.', ',')} % fertig`, v.gewerk ?? '', firma(v.firma)].filter(Boolean).join(' · '),
      ziel: { objekt: 'vorgang', id: v.id }, firma: v.firma || undefined, regel: 'verzug' });
  }
  // Budget überschritten (wie bisher): Aufträge + beauftragte Nachträge über der Kostenermittlung KG 300 + 400 (plus Toleranz)
  // Pläne nicht versendet (wie bisher): neuester PDF-Stand je Plan, an niemanden verschickt, höchstens so viele Tage alt
  const planAb = plus(q.heute, -(w.planTage ?? 30));
  for (const s of q.plaene ?? []) for (const x of s.plaene) {
    if (s.versendet.has(x.pfad.split('/').pop()!) || !x.datum || x.datum < planAb) continue;
    aus.push({ key: `pv:${s.projekt}:${x.pfad}`, art: 'planversand', titel: `Plan versenden: ${x.name}`, projekt: s.projekt, faellig: '',
      text: `Index ${x.index || '–'} vom ${datumText(x.datum)}${x.gewerk ? ` · ${x.gewerk}` : ''}`, ziel: { objekt: 'plan_projekt', id: s.id }, regel: 'planversand' });
  }
  for (const b of q.budget ?? []) {
    if (!b.budget || b.auftraege <= b.budget * (1 + (w.budgetToleranz ?? 0) / 100)) continue;
    aus.push({ key: `k:${b.projekt}`, art: 'budget', titel: `Budget überschritten um ${euro0(b.auftraege - b.budget)}`, projekt: b.projekt, faellig: '',
      text: `Aufträge + Nachträge ${euro0(b.auftraege)} · Kostenermittlung KG 300 + 400 ${euro0(b.budget)}`, ziel: { objekt: 'kostenermittlung', id: b.id }, regel: 'budget' });
  }
  for (const v of q.vorgaenge) {
    if (!v.werte.frist || v.werte.erledigt === true) continue;
    aus.push({ key: `f:${v.id}`, art: 'frist', titel: erste(v.werte.betreff) || 'Vorgang mit Frist', projekt: String(v.werte.projekt ?? ''), faellig: String(v.werte.frist),
      text: firma(v.werte.firma), ziel: { objekt: 'postvorgang', id: v.id }, haken: { objekt: 'postvorgang', id: v.id }, regel: 'fristen' });
  }
  // Rechnungen in Prüfung: Frist nach VOB/B § 16 ab Eingang (Abschlag 21, Schluss 30 Tage) – bis sie geprüft sind
  // Honorar (wie bisher als automatische To-dos): Angebot nachfassen, Bindefrist, Vertrag fehlt, Rechnung überfällig
  for (const a of q.honorar ?? []) {
    const st = String(a.werte.status ?? ''), name = String(a.werte.name ?? 'Auftrag'), projekt = String(a.werte.projekt ?? ''), ziel = { objekt: 'honorar_auftrag', id: a.id };
    if (st === 'angebot' && a.werte.nachfassen_erledigt !== true && a.werte.angebot_nachfassen && String(a.werte.angebot_nachfassen) <= q.heute)
      aus.push({ key: `hn:${a.id}`, art: 'honorar', titel: `Angebot nachfassen: ${name}`, projekt, faellig: String(a.werte.angebot_nachfassen), text: a.werte.angebot_gesendet ? `gesendet ${datumText(String(a.werte.angebot_gesendet))}` : '', ziel, haken: { objekt: 'honorar_auftrag', id: a.id, werte: { nachfassen_erledigt: true } }, regel: 'honorar' });
    if (st === 'angebot' && a.werte.angebot_bindefrist)
      aus.push({ key: `hb:${a.id}`, art: 'honorar', titel: `Bindefrist des Angebots: ${name}`, projekt, faellig: String(a.werte.angebot_bindefrist), text: String(a.werte.angebot_bindefrist) < q.heute ? 'abgelaufen' : 'läuft ab', ziel, regel: 'honorar' });
    if (st === 'beauftragt')
      aus.push({ key: `hv:${a.id}`, art: 'honorar', titel: `Vertrag fehlt: ${name}`, projekt, faellig: '', text: a.werte.auftrag_datum ? `beauftragt ${datumText(String(a.werte.auftrag_datum))}` : 'beauftragt', ziel, regel: 'honorar' });
  }
  // Personal (wie bisher): Fristen je Person – so viele Tage vorher, wie an der Frist steht
  for (const f of q.personalFristen ?? []) {
    if (f.werte.erledigt === true || !f.werte.bis) continue;
    const vorab = Number(f.werte.vorab ?? 30) || 0;
    if (plusTage(q.heute, vorab) < String(f.werte.bis)) continue;
    aus.push({ key: `pf:${f.id}`, art: 'personal', titel: `${String(f.werte.titel ?? 'Frist')}: ${q.name('benutzer', String(f.werte.benutzer ?? ''))}`, projekt: '', faellig: String(f.werte.bis),
      text: Number(f.werte.intervall) ? `alle ${String(f.werte.intervall)} Monate` : 'einmalig', ziel: { objekt: 'personal_frist', id: f.id }, haken: { objekt: 'personal_frist', id: f.id }, regel: 'personal' });
  }
  // Personalakte löschen (wie bisher): nach der Aufbewahrungsfrist (ab Werk 3 Jahre nach dem Austritt, Einstellungen Personal) – gelöscht wird von Hand, abhaken vermerkt es
  for (const p of q.personen ?? []) {
    const a = String(p.werte.austritt ?? ''); if (!a || p.werte.akte_geloescht) continue;
    const bis = `${Number(a.slice(0, 4)) + (q.akteFristJahre ?? AKTE_FRIST_JAHRE)}${a.slice(4, 10)}`;
    if (bis > q.heute) continue;
    aus.push({ key: `pa:${p.id}`, art: 'personal', titel: `Personalakte löschen: ${q.name('benutzer', String(p.werte.benutzer ?? ''))}`, projekt: '', faellig: bis,
      text: `ausgeschieden ${datumText(a)} – Aufbewahrungsfrist abgelaufen`, ziel: { objekt: 'personal_person', id: p.id }, haken: { objekt: 'personal_person', id: p.id, werte: { akte_geloescht: q.heute } }, regel: 'personal' });
  }
  // Datenschutzhinweise (wie bisher): gedruckt, aber noch nicht unterschrieben zurück – fällig 14 Tage nach dem Druck; abhaken vermerkt „zurück“
  for (const p of q.personen ?? []) {
    const g = /(\d{2})\.(\d{2})\.(\d{4})/.exec(String(p.werte.einw_gedruckt ?? ''));
    if (!g || p.werte.einw_zurueck) continue;
    const gedruckt = `${g[3]}-${g[2]}-${g[1]}`;
    aus.push({ key: `pe:${p.id}`, art: 'personal', titel: `Einwilligung offen: ${q.name('benutzer', String(p.werte.benutzer ?? ''))}`, projekt: '', faellig: plusTage(gedruckt, EINWILLIGUNG_ROT_NACH),
      text: `Datenschutzhinweise gedruckt am ${datumText(gedruckt)} – unterschrieben in die Personalakte (Ordner 05) legen`, ziel: { objekt: 'personal_person', id: p.id }, haken: { objekt: 'personal_person', id: p.id, werte: { einw_zurueck: q.heute } }, regel: 'personal' });
  }
  // Urlaub (wie bisher): offene Anträge für wer entscheidet, die eigenen eine Woche lang nach der Entscheidung
  for (const u of q.urlaubOffen ?? []) aus.push({ key: `ua:${u.id}`, art: 'urlaub', titel: `${u.rueckzug ? 'Zurückziehen erbeten' : 'Urlaubsantrag'} von ${u.name}: ${datumText(u.von)} – ${datumText(u.bis)}`, projekt: '', faellig: u.von,
    text: `${u.tage.toLocaleString('de-DE')} Arbeitstag${u.tage === 1 ? '' : 'e'}${u.vertretung ? ` · Vertretung ${u.vertretung}` : ''}`, ziel: { objekt: 'zeit_antrag', id: u.id }, regel: 'urlaub' });
  for (const a of q.eigeneAntraege ?? []) {
    const st = String(a.werte.status ?? ''), e = String(a.werte.entschieden ?? '').slice(0, 10), b = String(a.werte.beantragt ?? ''), n = q.antragErinnern ?? 3;
    // wie bisher: noch ohne Antwort nach n Tagen – ein Hinweis, damit man nachfragt
    if (st === 'offen' && b && n > 0 && plusTage(b, n) <= q.heute) {
      aus.push({ key: `uo:${a.id}`, art: 'urlaub', titel: `Urlaubsantrag ${datumText(String(a.werte.von))} – ${datumText(String(a.werte.bis))} noch ohne Antwort`, projekt: '', faellig: plusTage(b, n),
        text: `beantragt am ${datumText(b)} – bitte nachfragen`, ziel: { objekt: 'zeit_antrag', id: a.id }, regel: 'urlaub' });
      continue;
    }
    if (!['genehmigt', 'abgelehnt'].includes(st) || !e || plusTage(e, 7) < q.heute) continue;
    aus.push({ key: `ue:${a.id}`, art: 'urlaub', titel: `Urlaub ${datumText(String(a.werte.von))} – ${datumText(String(a.werte.bis))} ${st}`, projekt: '', faellig: '',
      text: String(a.werte.antwort || `entschieden von ${String(a.werte.entschieden_von ?? '')}`), ziel: { objekt: 'zeit_antrag', id: a.id }, regel: 'urlaub' });
  }
  // Akquise (wie bisher): Wiedervorlage – bis sie verschoben, umgewandelt oder archiviert ist
  for (const a of q.akquisen ?? []) {
    if (!a.werte.wiedervorlage || a.werte.archiviert === true || a.werte.projekt || ['zusage', 'absage'].includes(String(a.werte.stand))) continue;
    aus.push({ key: `ak:${a.id}`, art: 'akquise', titel: `Wiedervorlage Akquise: ${String(a.werte.name ?? '')}`, projekt: '', faellig: String(a.werte.wiedervorlage),
      text: [a.werte.bauherr ? String(a.werte.bauherr) : a.werte.kontakt ? q.name('kontakt', String(a.werte.kontakt)) : '', a.werte.stand === 'angebot' ? 'Angebot abgegeben' : 'Anfrage'].filter(Boolean).join(' · '),
      ziel: { objekt: 'akquise', id: a.id }, regel: 'akquise' });
  }
  // Honorar-Überschläge ohne Akquise (wie bisher): zuordnen – einer Akquise zugeordnet oder gelöscht, verschwindet der Punkt von selbst
  const lose = (q.ueberschlaege ?? []).filter((u) => !u.werte.akquise);
  if (q.ueberschlaegeSammeln && lose.length) {
    const n = lose.length, w = (u: Z) => String(u.werte.wofuer ?? '') || 'ohne Angabe';
    aus.push({ key: 'ue:alle', art: 'akquise', titel: `${n} Honorar-Überschl${n === 1 ? 'ag' : 'äge'} zuordnen`, projekt: '', faellig: lose.map((u) => String(u.werte.datum ?? '')).filter(Boolean).sort()[0] ?? '',
      text: lose.slice(0, 4).map(w).join(' · ') + (n > 4 ? ' …' : ''), ziel: { objekt: 'honorar_ueberschlag', id: lose[0]!.id }, regel: 'akquise' });
  } else for (const u of lose) {
    aus.push({ key: `ue:${u.id}`, art: 'akquise', titel: `Honorar-Überschlag zuordnen: ${String(u.werte.wofuer ?? '') || 'ohne Angabe'}`, projekt: '', faellig: String(u.werte.datum ?? ''),
      text: u.werte.datum ? `abgelegt ${datumText(String(u.werte.datum))}` : '', ziel: { objekt: 'honorar_ueberschlag', id: u.id }, regel: 'akquise' });
  }
  for (const { z: r, ziel } of q.honorarRechnungen ?? []) {
    if (r.werte.status !== 'gestellt' || !r.werte.datum) continue;
    const bis = plusTage(String(r.werte.datum), ziel);
    if (bis >= q.heute) continue;
    aus.push({ key: `hr:${r.id}`, art: 'honorar', titel: `Honorarrechnung überfällig: ${String(r.werte.titel ?? 'Rechnung')} ${String(r.werte.nr ?? '')}`.trim(), projekt: String(r.werte.projekt ?? ''), faellig: bis,
      text: `gestellt ${datumText(String(r.werte.datum))}, Zahlungsziel ${ziel} Tage`, ziel: { objekt: 'honorar_rechnung', id: r.id }, regel: 'honorar' });
  }
  for (const x of q.rechnungen ?? []) {
    if ((x.werte.status ?? 'offen') !== 'offen') continue;
    aus.push({ key: `r:${x.id}`, art: 'rechnung', titel: `${firma(x.werte.firma) || 'Rechnung'} – ${x.werte.nummer ? `Nr. ${x.werte.nummer}` : 'Rechnung'} prüfen`, projekt: String(x.werte.projekt ?? ''),
      faellig: pruefFrist(x.werte.eingang, x.werte.art), text: [q.name('lv', String(x.werte.lv ?? '')), x.werte.eingang ? '' : 'Eingang fehlt – ohne Prüffrist'].filter(Boolean).join(' · '), ziel: { objekt: 'rechnung', id: x.id }, regel: 'rechnungen' });
  }
  // Skonto (wie bisher): Satz und Frist aus dem beauftragten Angebot, ab Eingang – bis „bezahlt am“ eingetragen ist
  const auftrag = new Map<string, Z>();
  for (const a of q.angebote ?? []) if (a.werte.beauftragt === true) auftrag.set(String(a.werte.lv), a);
  for (const x of q.rechnungen ?? []) {
    const a = auftrag.get(String(x.werte.lv ?? '')), pct = Number(a?.werte.skonto) || 0, tage = Number(a?.werte.skonto_tage) || 0, ein = String(x.werte.eingang ?? '');
    if (!a || !pct || !tage || !ein || x.werte.bezahlt_am || x.werte.status === 'bezahlt' || x.werte.art === 'sicherheit') continue;
    const bis = fristEnde(ein, tage, String(a.werte.skonto_art ?? 'kt'));
    if (bis < q.heute) continue;
    aus.push({ key: `s:${x.id}`, art: 'skonto', titel: `Skonto ${String(pct).replace('.', ',')} % – ${firma(x.werte.firma) || 'Rechnung'}${x.werte.nummer ? ` Nr. ${String(x.werte.nummer)}` : ''}`, projekt: String(x.werte.projekt ?? ''),
      faellig: bis, text: [q.name('lv', String(x.werte.lv ?? '')), (x.werte.status ?? 'offen') === 'offen' ? 'erst noch prüfen' : 'Freigabe an die Bauherrschaft, dann „bezahlt am“ eintragen'].filter(Boolean).join(' · '),
      ziel: { objekt: 'rechnung', id: x.id }, regel: 'skonto' });
  }
  // Nachträge ohne Entscheidung (weder beauftragt noch abgelehnt): fällig zur nächsten Frist, die zum Stand noch gilt
  for (const x of q.nachtraege ?? []) {
    const st = String(x.werte.stand ?? 'angemeldet');
    if (st === 'beauftragt' || st === 'abgelehnt') continue;
    const f = NT_FRISTEN.filter((g) => !(g.erledigt as readonly string[]).includes(st) && x.werte[g.feld]).sort((a, b) => String(x.werte[a.feld]).localeCompare(String(x.werte[b.feld])))[0];
    aus.push({ key: `n:${x.id}`, art: 'nachtrag', titel: `${nummerUndName(x.werte) || 'Nachtrag'} – ${f ? f.titel : 'ohne Entscheidung'}`, projekt: String(x.werte.projekt ?? ''),
      faellig: f ? String(x.werte[f.feld]) : '', text: [q.name('lv', String(x.werte.lv ?? '')), st === 'strittig' ? 'strittig' : ''].filter(Boolean).join(' · '), ziel: { objekt: 'nachtrag', id: x.id }, regel: 'nachtraege' });
  }
  // Vergabe vor Baubeginn (wie bisher): ein Gewerk beginnt laut Bauzeitenplan in den nächsten Wochen, im AVA ist dafür nichts vergeben
  // (vergeben, abgerechnet oder bewusst „nicht vergeben“ zählt als entschieden) – fällig zwei Wochen vor Beginn
  if (w.vergabeWochen != null) {
    const bis = plus(q.heute, w.vergabeWochen * 7), beginn = new Map<string, { projekt: string; gewerk: string; anfang: string }>();
    for (const l of q.leistungen ?? []) {
      if (!l.gewerk || l.anfang < q.heute || l.anfang > bis) continue;
      const k = `${l.projekt}|${nurZeichen(l.gewerk)}`, b = beginn.get(k);
      if (!b || l.anfang < b.anfang) beginn.set(k, { projekt: l.projekt, gewerk: l.gewerk, anfang: l.anfang });
    }
    for (const [k, b] of beginn) {
      const f = nurZeichen(b.gewerk);
      const lvs = (q.lvs ?? []).filter((x) => x.werte.projekt === b.projekt).filter((x) => { const g = nurZeichen(q.name('gewerk', String(x.werte.gewerk ?? ''))), n = nurZeichen(x.werte.name); return (!!g && (g.includes(f) || f.includes(g))) || n.includes(f); });
      if (lvs.some((x) => ['vergeben', 'abgerechnet', 'aufgehoben'].includes(String(x.werte.status ?? '')) || (q.angebote ?? []).some((a) => a.werte.lv === x.id && a.werte.beauftragt === true))) continue;
      const stand = !lvs.length ? 'noch kein LV in der Ausschreibung' : lvs.every((x) => (x.werte.status ?? 'bearbeitung') === 'bearbeitung') ? 'LV noch in Bearbeitung' : 'LV versandt, noch nicht vergeben';
      aus.push({ key: `g:${k}`, art: 'vergabe', titel: `${b.gewerk}: vergeben vor Baubeginn ${b.anfang.slice(8, 10)}.${b.anfang.slice(5, 7)}.`, projekt: b.projekt, faellig: plus(b.anfang, -14) < q.heute ? q.heute : plus(b.anfang, -14),
        text: stand, ziel: lvs[0] ? { objekt: 'lv', id: lvs[0].id } : { objekt: 'projekt', id: b.projekt }, regel: 'vergabe' });
    }
  }
  // Leistungen ohne Firma (wie bisher), die in den nächsten Tagen beginnen
  if (w.firmaTage != null) for (const l of q.leistungen ?? []) {
    if (l.firma || l.anfang < q.heute || l.anfang > plus(q.heute, w.firmaTage)) continue;
    aus.push({ key: `o:${l.id}`, art: 'firma', titel: `Firma fehlt: ${l.name || 'Leistung'}`, projekt: l.projekt, faellig: l.anfang, text: [l.gewerk, 'laut Bauzeitenplan'].filter(Boolean).join(' · '), ziel: { objekt: 'vorgang', id: l.id }, regel: 'firma' });
  }
  // Tagesbericht fehlt (wie bisher): Firmen laut Bauzeitenplan auf der Baustelle, seit so vielen Arbeitstagen kein Tagesbericht
  if (w.berichtTage != null) {
    const letzter = new Map<string, string>();
    for (const b of Object.values(q.berichte)) if (b && !b.werte.geloescht) { const pr = String(b.werte.projekt ?? ''), d = String(b.werte.datum ?? ''); if (d <= q.heute && d > (letzter.get(pr) ?? '')) letzter.set(pr, d); }
    for (const pr of new Set((q.laufend ?? []).filter((l) => l.firma).map((l) => l.projekt))) {
      const l = letzter.get(pr);
      if (l && arbeitstageZwischen(l, q.heute) < Math.max(1, w.berichtTage)) continue;
      aus.push({ key: `h:${pr}`, art: 'bericht', titel: l ? `Tagesbericht fehlt seit ${l.slice(8, 10)}.${l.slice(5, 7)}.` : 'Noch kein Tagesbericht', projekt: pr, faellig: q.heute,
        text: 'Firmen laut Bauzeitenplan auf der Baustelle', ziel: { objekt: 'projekt', id: pr }, regel: 'tagesbericht' });
    }
  }
  // Mails (wie bisher „Mails als To-do“): stehen die eingestellten Tage. Mit Prüfpflicht (Rechnung, Nachtrag, Angebot, Plan) steht der
  // Vorschlag mit seiner Frist, bis die Mail erledigt ist oder als To-do herübergezogen wurde (Wunsch 10.12.2026 – vorher legte das Bauportal
  // gleich eine Aufgabe an, die unter den eigenen To-dos stand und Mails auslöste)
  for (const m of q.mails ?? []) {
    if (m.werte.erledigt === true || m.werte.aufgabe) continue;
    const w = m.werte, pp = w.zeit ? pruefpflicht({ vonName: String(w.von_name ?? ''), von: String(w.von ?? ''), betreff: String(w.betreff ?? ''), link: '' }, String(w.art ?? ''), tagBerlin(String(w.zeit))) : null;
    if (!pp && sichtbarBis(String(w.zeit ?? ''), q.mailTage ?? 1) <= q.heute) continue;
    aus.push({ key: `p:${m.id}`, art: 'mail', titel: pp?.titel || erste(w.betreff) || '(ohne Betreff)', projekt: String(w.projekt ?? ''), faellig: pp?.faellig ?? '',
      text: [String(w.von_name || w.von || ''), String(w.art ?? '') !== 'Nachricht' ? String(w.art ?? '') : ''].filter(Boolean).join(' · '),
      ziel: { objekt: 'eingang', id: m.id }, haken: { objekt: 'eingang', id: m.id }, regel: 'post' });
  }
  for (const b of q.nachreichen ?? []) aus.push({ key: `b:${b.id}`, art: 'nachreichen', titel: `${b.titel}${b.liefert ? ` – ${b.liefert}` : ''}`, projekt: b.projekt, faellig: b.frist,
    text: `Bauantrag ${b.antrag}`.trim(), ziel: { objekt: b.objekt ?? 'bauvorlage', id: b.id }, regel: 'nachreichen' });
  for (const v of q.vordrucke ?? []) aus.push({ key: `d:${v.id}`, art: 'vordruck', titel: `${v.titel} – ${v.abgleich === 'neu' ? 'neuer Vordruck' : v.abgleich === 'entfallen' ? 'nicht mehr veröffentlicht' : 'neue Fassung'}`,
    projekt: '', faellig: '', text: 'Bauantrag · Haken: gesehen', ziel: { objekt: 'vordruck', id: v.id }, haken: { objekt: 'vordruck', id: v.id, werte: { abgleich: 'aktuell' } }, regel: 'formulare' });
  for (const w of q.wiki ?? []) aus.push({ key: `w:${w.id}`, art: 'wiki', titel: `${w.titel || 'Eintrag'} – fachlich prüfen`, projekt: '', faellig: '', text: 'Wiki', ziel: { objekt: 'wiki_eintrag', id: w.id }, regel: 'wiki' });
  // Eine Erinnerung an einer Sache, die selbst in der Liste steht (Frist eines Mangels …), ist nur deren Datum – sie steht nicht noch einmal da.
  const mail = q.ich.email.trim().toLowerCase(), sachen = new Set(aus.map((x) => `${x.ziel.objekt}|${x.ziel.id}`));
  for (const n of q.nachrichten) {
    if (n.werte.art !== 'erinnerung' || n.werte.stand !== 'wartet' || !mail || String(n.werte.an ?? '').trim().toLowerCase() !== mail || sachen.has(String(n.werte.quelle ?? '').split('|').slice(0, 2).join('|'))) continue;
    aus.push({ key: `e:${n.id}`, art: 'erinnerung', titel: String(n.werte.betreff ?? '').replace(/^Erinnerung: /, '') || 'Erinnerung', projekt: String(n.werte.projekt ?? ''),
      faellig: String(n.werte.faellig ?? '').slice(0, 10), text: erste(n.werte.text), ziel: { objekt: 'nachricht', id: n.id }, regel: 'erinnerungen' });
  }
  return aus;
}

/** Passt der Punkt zur Auswahl oben? „Alle“ ohne „Warte auf“. */
export const passtFilter = (x: OffenPunkt, k: string) => (k === 'alle' ? x.art !== 'warte' : k === 'wichtig' ? !!x.wichtig : x.art === k);

/** Nach Zeit gegliedert (wie bisher): Überfällig · Heute · Diese Woche · Später · Ohne Datum – je nach Datum sortiert. */
export function nachZeit(punkte: OffenPunkt[], heute: string): { titel: string; rot: boolean; punkte: OffenPunkt[] }[] {
  const d = new Date(`${heute}T12:00:00`), so = new Date(d); so.setDate(d.getDate() + (7 - ((d.getDay() + 6) % 7)) - 1);
  const wo = so.toLocaleDateString('sv');
  const sort = (a: OffenPunkt, b: OffenPunkt) => a.faellig.localeCompare(b.faellig) || Number(!!b.wichtig) - Number(!!a.wichtig) || a.titel.localeCompare(b.titel, 'de');
  return ([['Überfällig', (x: OffenPunkt) => !!x.faellig && x.faellig < heute, true], ['Heute', (x: OffenPunkt) => x.faellig === heute, false],
    ['Diese Woche', (x: OffenPunkt) => x.faellig > heute && x.faellig <= wo, false], ['Später', (x: OffenPunkt) => x.faellig > wo, false], ['Ohne Datum', (x: OffenPunkt) => !x.faellig, false]] as const)
    .map(([titel, fn, rot]) => ({ titel, rot, punkte: punkte.filter(fn).sort(sort) })).filter((g) => g.punkte.length);
}

/** Die nächsten Punkte für die Startseite: das Dringendste zuerst (Überfällige, dann nach Datum, ohne Datum zuletzt). */
export const naechste = (punkte: OffenPunkt[], heute: string, n: number) => nachZeit(punkte.filter((x) => x.art !== 'warte'), heute).flatMap((g) => g.punkte).slice(0, n);
