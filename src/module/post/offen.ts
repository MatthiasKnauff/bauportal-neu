// „Alles offen“ (wie bisher, eine Liste, zwei Orte): was zu erledigen ist – eigene Aufgaben, Mängel, Weisungen und „Zu erledigen“
// aus dem Bautagebuch, Termine (Firma laut Plan erwartet, nicht da), Verzug laut Bauzeitenplan, Fristen der Vorgänge und Rügen,
// Rechnungen in Prüfung (Frist VOB/B § 16), Nachträge ohne Entscheidung, Wiki-Einträge zu prüfen, fällige Erinnerungen. Post & Vorgänge zeigt die ganze Liste, die Startseite die nächsten Punkte daraus.
// Reine Rechnung – im Browser und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { RUEGE_AB } from '../bautagebuch/soll';
import { pruefFrist } from '../ava/aufmass';
import { NT_FRISTEN } from '../ava/nachtragsablauf';
import { sichtbarBis } from './eingang';

export type OffenArt = 'aufgabe' | 'mangel' | 'weisung' | 'termin' | 'verzug' | 'rechnung' | 'nachtrag' | 'nachreichen' | 'mail' | 'vordruck' | 'wiki' | 'erinnerung' | 'frist' | 'warte';
/** Auswahl oben in der Liste (wie bisher): „Alle“ ohne „Warte auf“. */
export const OFFEN_FILTER: { k: 'alle' | OffenArt | 'bautagebuch'; titel: string }[] = [
  { k: 'alle', titel: 'Alle' }, { k: 'aufgabe', titel: 'Aufgaben' }, { k: 'mail', titel: 'Mails' }, { k: 'mangel', titel: 'Mängel' }, { k: 'weisung', titel: 'Weisungen' },
  { k: 'termin', titel: 'Termine' }, { k: 'verzug', titel: 'Verzug' }, { k: 'frist', titel: 'Fristen' }, { k: 'rechnung', titel: 'Rechnungen' }, { k: 'nachtrag', titel: 'Nachträge' }, { k: 'nachreichen', titel: 'Nachreichen' }, { k: 'vordruck', titel: 'Vordrucke' }, { k: 'wiki', titel: 'Wiki' }, { k: 'erinnerung', titel: 'Erinnerungen' }, { k: 'warte', titel: 'Warte auf' }];
export const OFFEN_WORT: Record<OffenArt, string> = { aufgabe: 'Aufgabe', mangel: 'Mangel', weisung: 'Weisung', termin: 'Termin', verzug: 'Verzug', rechnung: 'Rechnung', nachtrag: 'Nachtrag', nachreichen: 'Nachreichen', mail: 'Mail', vordruck: 'Vordruck', wiki: 'Wiki', erinnerung: 'Erinnerung', frist: 'Frist', warte: 'Warte auf' };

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
}
type Z = { id: string; werte: Werte };

export interface OffenQuellen {
  ich: { id: string; email: string };
  heute: string;
  aufgaben: Z[];        // eigene Aufgaben (Post & Vorgänge)
  eintraege: Z[];       // Einträge der Tagesberichte
  berichte: Record<string, Z | undefined>;   // Tagesberichte (für das Datum der „nicht da“-Einträge)
  vorgaenge: Z[];       // Vorgänge und Rügen (Post & Vorgänge)
  nachrichten: Z[];     // Postausgang (Erinnerungen)
  verzug: { projekt: string; firma: string; leistung: string; id: string; verzug: number }[];   // laufende Leistungen laut gültigem Bauzeitenplan
  rechnungen?: Z[];     // Rechnungen (nur wer prüfen darf)
  nachtraege?: Z[];     // Nachträge (nur wer sie bearbeiten darf)
  wiki?: { id: string; titel: string }[];
  vordrucke?: { id: string; titel: string; abgleich: string }[];   // neue oder geänderte amtliche Vordrucke (bis „gesehen“)
  mails?: Z[];          // eigener Posteingang (nur, was noch nicht erledigt ist und keine Aufgabe hat)
  mailTage?: number;    // wie lange eine Mail steht (Tage ohne Wochenende)
  nachreichen?: { id: string; titel: string; projekt: string; frist: string; liefert: string; antrag: string }[];   // Bauvorlagen „wird nachgereicht“ (Frist schon gerechnet)   // Wiki-Einträge, die ich fachlich prüfen soll
  name: (objekt: string, id: string) => string;
  regeln?: { termine: boolean; verzug: boolean; verzugAb: number };   // Einstellungen Post & Vorgänge; ab Werk: alles, Verzug ab der Rügeschwelle
}

const erste = (t: unknown) => String(t ?? '').split('\n')[0]!.slice(0, 160);
const tageText = (n: number) => `${String(n).replace('.', ',')} AT`;

/** Alle offenen Punkte. Was schon als Rüge mit Frist läuft (Terminrüge an die Firma, nicht erledigt), steht dort als Frist –
 *  Termine und Verzug derselben Firma kommen dann nicht noch einmal. */
export function allesOffen(q: OffenQuellen): OffenPunkt[] {
  const aus: OffenPunkt[] = [], r = q.regeln ?? { termine: true, verzug: true, verzugAb: RUEGE_AB };
  const firma = (id: unknown) => (id ? q.name('kontakt', String(id)) : '');
  for (const a of q.aufgaben) {
    if (a.werte.erledigt === true) continue;
    const an = String(a.werte.personen ?? '').split(',').filter(Boolean), von = String(a.werte.von ?? '');
    const meins = an.includes(q.ich.id) || (!an.length && von === q.ich.id), warte = von === q.ich.id && an.length > 0 && !an.includes(q.ich.id);
    if (!meins && !warte) continue;
    aus.push({ key: `a:${a.id}`, art: warte ? 'warte' : 'aufgabe', titel: erste(a.werte.titel) || 'Aufgabe', projekt: String(a.werte.projekt ?? ''), faellig: String(a.werte.faellig ?? ''),
      text: [warte ? an.map((id) => q.name('benutzer', id)).join(', ') : von && von !== q.ich.id ? `von ${q.name('benutzer', von)}` : '', erste(a.werte.notiz)].filter(Boolean).join(' · '),
      ziel: { objekt: 'aufgabe', id: a.id }, haken: { objekt: 'aufgabe', id: a.id } });
  }
  for (const e of q.eintraege) {
    const art = String(e.werte.art);
    if (!['mangel', 'weisung', 'aufgabe'].includes(art) || e.werte.erledigt === true) continue;
    const frist = String(e.werte.frist ?? '');
    aus.push({ key: `b:${e.id}`, art: art === 'aufgabe' ? 'aufgabe' : (art as OffenArt), titel: erste(e.werte.text) || (art === 'mangel' ? 'Mangel' : art === 'weisung' ? 'Weisung' : 'Zu erledigen'),
      projekt: String(e.werte.projekt ?? ''), faellig: frist,
      text: [firma(e.werte.firma), art === 'aufgabe' ? 'aus dem Bautagebuch' : '', frist && frist < q.heute ? 'Frist abgelaufen' : frist ? '' : 'ohne Frist'].filter(Boolean).join(' · '),
      ziel: { objekt: 'bericht_eintrag', id: e.id }, haken: { objekt: 'bericht_eintrag', id: e.id } });
  }
  // laufende Terminrügen: je Projekt und Firma die neueste – Termine davor und Verzug sind damit „in Arbeit“
  const ruege = new Map<string, string>();
  for (const v of q.vorgaenge) if (v.werte.art === 'terminruege' && v.werte.firma) {
    const k = `${String(v.werte.projekt)}|${String(v.werte.firma)}`, d = String(v.werte.datum ?? '');
    if (v.werte.erledigt !== true) ruege.set(k, '9999'); else if (!ruege.has(k) || ruege.get(k)! < d) ruege.set(k, d);
  }
  const termine = new Map<string, { projekt: string; firma: string; tage: string[] }>();
  for (const e of q.eintraege) {
    if (!r.termine || e.werte.art !== 'anwesend' || e.werte.nicht_da !== true || !e.werte.firma) continue;
    const tag = String(q.berichte[String(e.werte.bericht)]?.werte.datum ?? ''), k = `${String(e.werte.projekt)}|${String(e.werte.firma)}`;
    if (!tag || (ruege.get(k) ?? '') >= tag) continue;
    (termine.get(k) ?? termine.set(k, { projekt: String(e.werte.projekt), firma: String(e.werte.firma), tage: [] }).get(k)!).tage.push(tag);
  }
  for (const [k, t] of termine) {
    t.tage.sort();
    aus.push({ key: `t:${k}`, art: 'termin', titel: `${firma(t.firma)} – ${t.tage.length} ${t.tage.length === 1 ? 'Tag' : 'Tage'} nicht da`, projekt: t.projekt, faellig: t.tage[0]!,
      text: 'laut Bauzeitenplan erwartet, im Bautagebuch nicht da', ziel: { objekt: 'kontakt', id: t.firma }, firma: t.firma });
  }
  const verzug = new Map<string, { projekt: string; firma: string; at: number; leistungen: string[]; id: string }>();
  for (const v of q.verzug) {
    if (!r.verzug || !v.firma || v.verzug < r.verzugAb) continue;
    const k = `${v.projekt}|${v.firma}`;
    if (ruege.get(k) === '9999') continue;
    const g = verzug.get(k) ?? verzug.set(k, { projekt: v.projekt, firma: v.firma, at: 0, leistungen: [], id: v.id }).get(k)!;
    g.at = Math.max(g.at, v.verzug); g.leistungen.push(v.leistung);
  }
  for (const [k, g] of verzug) aus.push({ key: `v:${k}`, art: 'verzug', titel: `${firma(g.firma)} – ca. ${tageText(g.at)} im Verzug`, projekt: g.projekt, faellig: q.heute,
    text: g.leistungen.slice(0, 3).join(', '), ziel: { objekt: 'vorgang', id: g.id }, firma: g.firma });
  for (const v of q.vorgaenge) {
    if (!v.werte.frist || v.werte.erledigt === true) continue;
    aus.push({ key: `f:${v.id}`, art: 'frist', titel: erste(v.werte.betreff) || 'Vorgang mit Frist', projekt: String(v.werte.projekt ?? ''), faellig: String(v.werte.frist),
      text: firma(v.werte.firma), ziel: { objekt: 'postvorgang', id: v.id }, haken: { objekt: 'postvorgang', id: v.id } });
  }
  // Rechnungen in Prüfung: Frist nach VOB/B § 16 ab Eingang (Abschlag 21, Schluss 30 Tage) – bis sie geprüft sind
  for (const x of q.rechnungen ?? []) {
    if ((x.werte.status ?? 'offen') !== 'offen') continue;
    aus.push({ key: `r:${x.id}`, art: 'rechnung', titel: `${firma(x.werte.firma) || 'Rechnung'} – ${x.werte.nummer ? `Nr. ${x.werte.nummer}` : 'Rechnung'} prüfen`, projekt: String(x.werte.projekt ?? ''),
      faellig: pruefFrist(x.werte.eingang, x.werte.art), text: [q.name('lv', String(x.werte.lv ?? '')), x.werte.eingang ? '' : 'Eingang fehlt – ohne Prüffrist'].filter(Boolean).join(' · '), ziel: { objekt: 'rechnung', id: x.id } });
  }
  // Nachträge ohne Entscheidung (weder beauftragt noch abgelehnt): fällig zur nächsten Frist, die zum Stand noch gilt
  for (const x of q.nachtraege ?? []) {
    const st = String(x.werte.stand ?? 'angemeldet');
    if (st === 'beauftragt' || st === 'abgelehnt') continue;
    const f = NT_FRISTEN.filter((g) => !(g.erledigt as readonly string[]).includes(st) && x.werte[g.feld]).sort((a, b) => String(x.werte[a.feld]).localeCompare(String(x.werte[b.feld])))[0];
    aus.push({ key: `n:${x.id}`, art: 'nachtrag', titel: `${[x.werte.nummer, x.werte.name].filter(Boolean).join(' ') || 'Nachtrag'} – ${f ? f.titel : 'ohne Entscheidung'}`, projekt: String(x.werte.projekt ?? ''),
      faellig: f ? String(x.werte[f.feld]) : '', text: [q.name('lv', String(x.werte.lv ?? '')), st === 'strittig' ? 'strittig' : ''].filter(Boolean).join(' · '), ziel: { objekt: 'nachtrag', id: x.id } });
  }
  // Mails (wie bisher „Mails als To-do“): stehen die eingestellten Tage; mit Prüfpflicht steht stattdessen die Aufgabe da
  for (const m of q.mails ?? []) {
    if (m.werte.erledigt === true || m.werte.aufgabe || sichtbarBis(String(m.werte.zeit ?? ''), q.mailTage ?? 1) <= q.heute) continue;
    aus.push({ key: `p:${m.id}`, art: 'mail', titel: erste(m.werte.betreff) || '(ohne Betreff)', projekt: String(m.werte.projekt ?? ''), faellig: '',
      text: [String(m.werte.von_name || m.werte.von || ''), String(m.werte.art ?? '') !== 'Nachricht' ? String(m.werte.art ?? '') : ''].filter(Boolean).join(' · '),
      ziel: { objekt: 'eingang', id: m.id }, haken: { objekt: 'eingang', id: m.id } });
  }
  for (const b of q.nachreichen ?? []) aus.push({ key: `b:${b.id}`, art: 'nachreichen', titel: `${b.titel}${b.liefert ? ` – ${b.liefert}` : ''}`, projekt: b.projekt, faellig: b.frist,
    text: `Bauantrag ${b.antrag}`.trim(), ziel: { objekt: 'bauvorlage', id: b.id } });
  for (const v of q.vordrucke ?? []) aus.push({ key: `d:${v.id}`, art: 'vordruck', titel: `${v.titel} – ${v.abgleich === 'neu' ? 'neuer Vordruck' : v.abgleich === 'entfallen' ? 'nicht mehr veröffentlicht' : 'neue Fassung'}`,
    projekt: '', faellig: '', text: 'Bauantrag · Haken: gesehen', ziel: { objekt: 'vordruck', id: v.id }, haken: { objekt: 'vordruck', id: v.id, werte: { abgleich: 'aktuell' } } });
  for (const w of q.wiki ?? []) aus.push({ key: `w:${w.id}`, art: 'wiki', titel: `${w.titel || 'Eintrag'} – fachlich prüfen`, projekt: '', faellig: '', text: 'Wiki', ziel: { objekt: 'wiki_eintrag', id: w.id } });
  // Eine Erinnerung an einer Sache, die selbst in der Liste steht (Frist eines Mangels …), ist nur deren Datum – sie steht nicht noch einmal da.
  const mail = q.ich.email.trim().toLowerCase(), sachen = new Set(aus.map((x) => `${x.ziel.objekt}|${x.ziel.id}`));
  for (const n of q.nachrichten) {
    if (n.werte.art !== 'erinnerung' || n.werte.stand !== 'wartet' || !mail || String(n.werte.an ?? '').trim().toLowerCase() !== mail || sachen.has(String(n.werte.quelle ?? '').split('|').slice(0, 2).join('|'))) continue;
    aus.push({ key: `e:${n.id}`, art: 'erinnerung', titel: String(n.werte.betreff ?? '').replace(/^Erinnerung: /, '') || 'Erinnerung', projekt: String(n.werte.projekt ?? ''),
      faellig: String(n.werte.faellig ?? '').slice(0, 10), text: erste(n.werte.text), ziel: { objekt: 'nachricht', id: n.id } });
  }
  return aus;
}

/** Passt der Punkt zur Auswahl oben? „Alle“ ohne „Warte auf“. */
export const passtFilter = (x: OffenPunkt, k: string) => (k === 'alle' ? x.art !== 'warte' : x.art === k);

/** Nach Zeit gegliedert (wie bisher): Überfällig · Heute · Diese Woche · Später · Ohne Datum – je nach Datum sortiert. */
export function nachZeit(punkte: OffenPunkt[], heute: string): { titel: string; rot: boolean; punkte: OffenPunkt[] }[] {
  const d = new Date(`${heute}T12:00:00`), so = new Date(d); so.setDate(d.getDate() + (7 - ((d.getDay() + 6) % 7)) - 1);
  const wo = so.toLocaleDateString('sv');
  const sort = (a: OffenPunkt, b: OffenPunkt) => a.faellig.localeCompare(b.faellig) || a.titel.localeCompare(b.titel, 'de');
  return ([['Überfällig', (x: OffenPunkt) => !!x.faellig && x.faellig < heute, true], ['Heute', (x: OffenPunkt) => x.faellig === heute, false],
    ['Diese Woche', (x: OffenPunkt) => x.faellig > heute && x.faellig <= wo, false], ['Später', (x: OffenPunkt) => x.faellig > wo, false], ['Ohne Datum', (x: OffenPunkt) => !x.faellig, false]] as const)
    .map(([titel, fn, rot]) => ({ titel, rot, punkte: punkte.filter(fn).sort(sort) })).filter((g) => g.punkte.length);
}

/** Die nächsten Punkte für die Startseite: das Dringendste zuerst (Überfällige, dann nach Datum, ohne Datum zuletzt). */
export const naechste = (punkte: OffenPunkt[], heute: string, n: number) => nachZeit(punkte.filter((x) => x.art !== 'warte'), heute).flatMap((g) => g.punkte).slice(0, n);
