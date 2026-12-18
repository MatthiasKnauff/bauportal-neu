// Zu-tun-Regeln (wie bisher „automatische Aufgaben“): welche Hinweise „Alles offen“ und die Startseite zeigen – je Regel an/aus,
// für wen, für welche Projekte (meine/alle) und ab welcher Schwelle. Das Büro stellt sie ein (Verwaltung → Zu-tun-Regeln), jede:r
// kann für sich abweichen (Mein Konto); einzelne Punkte lassen sich je Person „später“ zeigen oder ausblenden.
// Reine Rechnung – im Browser und in den Tests gleich.
import { ausgenommen, personenVon } from '../../kern/personen';
import type { Werte } from '../../kern/modell';
import type { OffenPunkt } from './offen';
import { plusTage } from '../../kern/datum';
import { kennungen } from '../../kern/werttext';

/** Bereich (17.12.2026): ein Schritt des Assistenten je Bereich */
export type Bereich = 'rechnungen' | 'baustelle' | 'ausschreibung' | 'buero';
export const BEREICHE: { k: Bereich; titel: string }[] = [
  { k: 'rechnungen', titel: 'Rechnungen & Nachträge' }, { k: 'baustelle', titel: 'Baustelle & Termine' },
  { k: 'ausschreibung', titel: 'Ausschreibung & Bauantrag' }, { k: 'buero', titel: 'Büro, Personal, Post' }];
export interface Regel {
  key: string; titel: string; text: string; an: boolean; bereich: Bereich;
  /** worum es geht (12.12.2026): wer das nicht lesen darf, dem nützt die Regel nichts – Mein Konto → Meldungen zeigt sie dann nicht */
  objekt?: string;
  /** Schwelle: „vorher“ = zeigen ab so vielen Tagen vor dem Datum des Punkts; sonst ein Wert, den die Regel selbst nutzt (Wochen, Arbeitstage). */
  schwelle?: { titel: string; einheit: string; wert: number; vorher?: boolean };
}

export const ZUTUN_REGELN: Regel[] = [
  { key: 'maengel', bereich: 'baustelle', objekt: 'bericht_eintrag', titel: 'Mängel, Weisungen, Zu erledigen', text: 'Aus den Tagesberichten, bis sie erledigt sind – mit abgelaufener Frist unter „Überfällig“', an: true },
  { key: 'erinnerungen', bereich: 'buero', titel: 'Fällige Erinnerungen', text: 'Offene Erinnerungen an mich, deren Termin erreicht ist', an: true, schwelle: { titel: 'Tage vorher', einheit: 'Tage', wert: 0, vorher: true } },
  { key: 'rechnungen', bereich: 'rechnungen', objekt: 'rechnung', titel: 'Rechnungsprüfung (VOB/B § 16)', text: 'Rechnungen in Prüfung – Frist 21 Tage (Abschlag) bzw. 30 Tage (Schluss) ab Eingang; Hinweis so viele Tage vor Ablauf', an: true, schwelle: { titel: 'Tage vor Fristende', einheit: 'Tage', wert: 7, vorher: true } },
  { key: 'skonto', bereich: 'rechnungen', objekt: 'rechnung', titel: 'Skontofrist läuft ab', text: 'Rechnungen mit Skonto, die noch nicht bezahlt sind – Hinweis so viele Tage vor Ablauf der Skontofrist', an: true, schwelle: { titel: 'Tage vor Ablauf', einheit: 'Tage', wert: 3, vorher: true } },
  { key: 'honorar', bereich: 'buero', objekt: 'honorar_auftrag', titel: 'Honorar: nachfassen, Bindefrist, Vertrag, Zahlung', text: 'Angebote zum Nachfassen und mit ablaufender Bindefrist, beauftragt ohne Vertrag, gestellte Honorarrechnungen nach dem Zahlungsziel (nur, wer Honorare sieht)', an: true, schwelle: { titel: 'Tage vorher', einheit: 'Tage', wert: 7, vorher: true } },
  { key: 'personal', bereich: 'buero', objekt: 'personal_frist', titel: 'Personal: Fristen und Akten', text: 'Fristen je Person (Ersthelfer:in, Unterweisung …) – so viele Tage vorher, wie an der Frist steht; Personalakten Ausgeschiedener nach der Aufbewahrungsfrist (3 Jahre) löschen (nur, wer Personal sieht)', an: true },
  { key: 'urlaub', bereich: 'buero', objekt: 'zeit_antrag', titel: 'Urlaubsanträge', text: 'Offene Urlaubsanträge und Wünsche zum Zurückziehen (für wer Urlaub entscheidet); eigene Anträge eine Woche lang, nachdem entschieden wurde', an: true },
  { key: 'akquise', bereich: 'buero', objekt: 'akquise', titel: 'Akquise: Wiedervorlage, Überschläge', text: 'Akquisen mit Wiedervorlage, solange sie nicht zugesagt, abgesagt, umgewandelt oder archiviert sind; Honorar-Überschläge ohne Akquise zum Zuordnen (nur, wer Akquisen sieht)', an: true, schwelle: { titel: 'Tage vorher', einheit: 'Tage', wert: 0, vorher: true } },
  { key: 'nachtraege', bereich: 'rechnungen', objekt: 'nachtrag', titel: 'Nachträge ohne Entscheidung', text: 'Nachträge, die weder beauftragt noch abgelehnt sind', an: true },
  { key: 'fristen', bereich: 'baustelle', objekt: 'postvorgang', titel: 'Fristen der Vorgänge und Rügen', text: 'Vorgänge (Rüge, Anordnung, Bedenken …) mit Frist, bis sie erledigt sind', an: true },
  { key: 'termine', bereich: 'baustelle', objekt: 'tagesbericht', titel: 'Firma erwartet, nicht da', text: 'Firma laut Bauzeitenplan auf der Baustelle erwartet, im Tagesbericht „nicht da“', an: true },
  { key: 'terminruege', bereich: 'baustelle', objekt: 'version', titel: 'Terminrüge vorschlagen', text: 'Firmen, die laut gültigem Bauzeitenplan so viele Arbeitstage im Verzug sind', an: true, schwelle: { titel: 'Arbeitstage Verzug', einheit: 'AT', wert: 5 } },
  { key: 'verzug', bereich: 'baustelle', objekt: 'version', titel: 'Leistungen im Verzug', text: 'Leistungen, deren Ende laut gültigem Bauzeitenplan vorbei ist und die nicht als fertig gemeldet sind', an: false },
  { key: 'planversand', bereich: 'ausschreibung', objekt: 'planversand', titel: 'Pläne nicht versendet', text: 'Neue Planstände im Projektordner, die noch an niemanden verschickt wurden (aus der letzten Einlesung der Pläne)', an: false, schwelle: { titel: 'Tage alt höchstens', einheit: 'Tage', wert: 30 } },
  { key: 'budget', bereich: 'rechnungen', objekt: 'kostenermittlung', titel: 'Budget überschritten', text: 'Aufträge + beauftragte Nachträge liegen über der Kostenermittlung (KG 300 + 400) – plus so viel Toleranz', an: false, schwelle: { titel: 'Toleranz', einheit: '%', wert: 0 } },
  { key: 'vergabe', bereich: 'ausschreibung', objekt: 'lv', titel: 'Vergabe vor Baubeginn', text: 'Gewerk beginnt laut Bauzeitenplan bald, in der Ausschreibung ist dafür noch nichts vergeben', an: false, schwelle: { titel: 'Wochen vor Beginn', einheit: 'Wochen', wert: 6 } },
  { key: 'firma', bereich: 'baustelle', objekt: 'version', titel: 'Leistungen ohne Firma', text: 'Leistungen im Bauzeitenplan, die bald beginnen und noch keine Firma haben', an: false, schwelle: { titel: 'Tage vor Beginn', einheit: 'Tage', wert: 14 } },
  { key: 'tagesbericht', bereich: 'baustelle', objekt: 'tagesbericht', titel: 'Tagesbericht fehlt', text: 'Laufende Baustelle (Firmen laut Bauzeitenplan da), aber seit so vielen Arbeitstagen kein Tagesbericht', an: false, schwelle: { titel: 'Arbeitstage', einheit: 'AT', wert: 3 } },
  { key: 'nachreichen', bereich: 'ausschreibung', objekt: 'bauantrag', titel: 'Bauantrag: nachreichen, Nachforderungen, Auflagen', text: 'Bauvorlagen, die „wird nachgereicht“ sind, und offene Nachforderungen und Auflagen der Behörde – so viele Tage vor der Frist', an: true, schwelle: { titel: 'Tage vorher', einheit: 'Tage', wert: 7, vorher: true } },
  { key: 'formulare', bereich: 'ausschreibung', objekt: 'vordruck', titel: 'Neue Bauantragsvordrucke', text: 'Ein amtlicher Vordruck ist neu oder hat eine neue Fassung – bis jemand ihn als gesehen abhakt', an: true },
  { key: 'post', bereich: 'buero', objekt: 'eingang', titel: 'Mails zu meinen Projekten', text: 'Mails aus dem Posteingang, die noch nicht erledigt sind (wie lange, steht unter Mein Konto → Posteingang)', an: true },
  { key: 'wiki', bereich: 'buero', objekt: 'wiki_pruefung', titel: 'Wiki: Einträge prüfen', text: 'Wiki-Einträge, die ich fachlich prüfen soll', an: true },
];
const R = new Map(ZUTUN_REGELN.map((r) => [r.key, r]));

export type Wie = 'aus' | 'liste' | 'meldung' | 'mail';
const WIE: Wie[] = ['aus', 'liste', 'meldung', 'mail'];
/** wie: aus · nur Liste · Meldung (Windows über Edge) · Mail – Meldung und Mail stehen zusätzlich in der Liste (Entscheidung 05.12.2026).
 *  umfang: Meldung/Mail zu allen Ereignissen der Art oder nur zu den übernommenen (meine To-dos – ab Werk, Entscheidung 05.12.2026). an = wie ≠ aus. */
export interface RegelStand { key: string; an: boolean; wie: Wie; umfang: 'alle' | 'todos'; wert: number | null; fuer: string[]; ohne: string[]; projekte: 'meine' | 'alle'; eigen: boolean;
  /** Pflicht des Büros (17.12.2026): das eigene „aus“ gilt nicht */
  pflicht: boolean;
  /** selbst zusammengesteckte Regeln derselben Art (zutun_zusatz): zusätzlich, mit eigener Schwelle, eigenen Projekten und eigener Meldung */
  zusatz: { id: string; wie: Wie; wert: number | null; projekte: 'meine' | 'alle' }[] }
type Z = { id: string; werte: Werte };
const zahl = (x: unknown) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Math.max(0, Math.min(365, Math.round(Number(x)))));
const wieAus = (w: Werte): Wie | null => (WIE.includes(w.wie as Wie) ? w.wie as Wie : typeof w.an === 'boolean' ? (w.an ? 'liste' : 'aus') : null);
/** Für wen: Personen und Teams (ohne Ausnahmen, kern/personen.ts), dazu alle mit einer der Rollen – leer heißt alle Beteiligten. */
export function fuerAufloesen(w: Werte, k: { teams: Z[]; benutzer: Z[] }): string[] {
  const r = new Set(kennungen(w.fuer_rollen)), t = new Map(k.teams.map((x) => [x.id, x.werte]));
  return [...new Set([...personenVon(w.fuer, (id) => t.get(id)), ...k.benutzer.filter((b) => r.has(String(b.werte.rolle ?? ''))).map((b) => b.id)])];
}

/** Regeln, wie sie für mich gelten (ab Werk meine Projekte = Mitglied, wie in „Alles offen“ – bis 18.12.2026 alle, die ich sehe): ab Werk ← Büro (zutun_regel) ← eigene Abweichung (zutun_eigen, nur meine). Eigenes „wie“ gilt auch,
 *  wenn die Regel im Büro aus ist oder für andere eingestellt ist (wie bisher). Ab Werk: was an ist, als Meldung (die Windows-Meldung schaltet jede:r je Gerät selbst ein). */
export function regelnFuer(buero: Z[], eigene: Z[], k: { teams: Z[]; benutzer: Z[] } = { teams: [], benutzer: [] }, zusatz: Z[] = []): Record<string, RegelStand> {
  const b = new Map(buero.map((z) => [String(z.werte.regel), z.werte])), e = new Map(eigene.map((z) => [String(z.werte.regel), z.werte]));
  return Object.fromEntries(ZUTUN_REGELN.map((r) => {
    const w = b.get(r.key) ?? {}, x = e.get(r.key) ?? {};
    const wie = wieAus(w) ?? (r.an ? 'meldung' : 'aus');
    const s: RegelStand = { key: r.key, an: wie !== 'aus', wie, umfang: w.umfang === 'alle' ? 'alle' : 'todos', wert: r.schwelle ? (zahl(w.wert) ?? r.schwelle.wert) : null,
      fuer: fuerAufloesen(w, k), ohne: ausgenommen(w.fuer, (id) => k.teams.find((x) => x.id === id)?.werte), projekte: w.projekte === 'alle' ? 'alle' : 'meine', eigen: false,   // ab Werk „meine Projekte“ wie in Alles offen (Entscheidung 18.12.2026)
      pflicht: w.pflicht === true && wie !== 'aus',
      zusatz: zusatz.filter((z) => z.werte.regel === r.key && WIE.includes(z.werte.wie as Wie) && z.werte.wie !== 'aus')
        .map((z) => ({ id: z.id, wie: z.werte.wie as Wie, wert: r.schwelle ? (zahl(z.werte.wert) ?? r.schwelle.wert) : null, projekte: z.werte.projekte === 'alle' ? 'alle' as const : 'meine' as const })) };
    const xw0 = WIE.includes(x.wie as Wie) ? x.wie as Wie : null;
    const xw = xw0 === 'aus' && s.pflicht ? null : xw0;   // Pflicht: abschalten geht nicht, leiser/lauter schon   // eigene: nur „wie“ – das alte „an“ ist beim Start übernommen (ja/nein kann nicht leer sein, „wie im Büro“ ging sonst nicht)
    if (xw) { s.wie = xw; s.an = xw !== 'aus'; if (s.an) { s.fuer = []; s.ohne = []; } s.eigen = true; }
    if (x.umfang === 'alle' || x.umfang === 'todos') { s.umfang = x.umfang; s.eigen = true; }
    if (r.schwelle && zahl(x.wert) != null) { s.wert = zahl(x.wert); s.eigen = true; }
    if (x.projekte === 'alle' || x.projekte === 'meine') { s.projekte = x.projekte; s.eigen = true; }
    return [r.key, s];
  }));
}

/** Der Regler je Projekt (lauter · leiser · aus) auf ein „wie“: lauter hebt die Liste zur Meldung, leiser senkt Meldung und Mail zur Liste, aus nimmt alles weg. */
export function projektWie(wie: Wie, stufe: string): Wie {
  if (wie === 'aus' || stufe === 'aus') return 'aus';
  if (stufe === 'lauter' && wie === 'liste') return 'meldung';
  if (stufe === 'leiser' && (wie === 'meldung' || wie === 'mail')) return 'liste';
  return wie;
}

/** Wie ein Punkt mich erreicht (für Meldung und Mail): Regel, Projekt-Regler, Umfang. Eigene To-dos ohne Regel: als Meldung (fällig). */
export function punktWie(p: OffenPunkt, rg: Record<string, RegelStand>, o: { stufe: (projekt: string) => string; uebernommen: Set<string>; kontext?: { ich: string; heute: string; meine: (projekt: string) => boolean } }): Wie {
  if (p.art === 'andere') return 'liste';   // To-dos anderer melden sich nie – nur die Zuständigen bekommen Bescheid
  const s = p.regel ? rg[p.regel] : undefined;
  const stufe = p.projekt ? o.stufe(p.projekt) : '';
  if (!s) return projektWie('meldung', stufe);
  // die lauteste der Varianten, die den Punkt zeigen (Regel des Büros/eigene Einstellung und selbst zusammengesteckte)
  // Projekte außerhalb von „meine“ melden sich nicht – sie stehen nur in der Liste
  const eigene = o.kontext && s.projekte === 'meine' && p.projekt && !o.kontext.meine(p.projekt) ? 'liste' as Wie : s.wie;
  const varianten = [eigene, ...(o.kontext ? s.zusatz.filter((z) => zeigt(p, s, z, o.kontext!, false)).map((z) => z.wie) : [])];
  const w = projektWie(varianten.reduce((a, b) => (WIE.indexOf(b) > WIE.indexOf(a) ? b : a), 'aus' as Wie), stufe);
  if ((w === 'meldung' || w === 'mail') && s.umfang === 'todos' && !o.uebernommen.has(p.key)) return 'liste';
  return w;
}

/** Schwelle einer Regel für die Rechnung (z. B. Wochen vor Beginn) – ab Werk, wenn es die Regel nicht gibt. */
export const wertVon = (rg: Record<string, RegelStand>, key: string) => rg[key]?.wert ?? R.get(key)?.schwelle?.wert ?? 0;


/** Was ich sehe: Regel an und für mich, Projekt passt (meine = Mitglied oder ohne Mitglieder), ab der Schwelle (Tage vorher),
 *  nicht ausgeblendet und nicht zurückgestellt. Punkte ohne Regel (eigene Aufgaben) bleiben immer. */
export function anwenden(punkte: OffenPunkt[], rg: Record<string, RegelStand>, o: { ich: string; heute: string; meine: (projekt: string) => boolean; zustand: Z[]; stufe?: (projekt: string) => string;
  /** Regeln eingerichtet (17.12.2026): Büro hat die Vorlage freigegeben und die Person ihren Assistenten durchlaufen – vorher nur eigene Aufgaben und Erinnerungen */
  eingerichtet?: boolean }): OffenPunkt[] {
  const z = new Map(o.zustand.map((x) => [String(x.werte.key), x.werte]));
  return punkte.filter((p) => {
    if (p.projekt && o.stufe?.(p.projekt) === 'aus' && p.ziel.objekt !== 'aufgabe') return false;   // Projekt-Regler „aus“: nur die eigenen To-dos bleiben
    const s = p.regel ? rg[p.regel] : undefined;
    if (s) {
      if (o.eingerichtet === false && !OHNE_EINRICHTEN.has(p.regel!)) return false;
      // „Projekte“ einer Regel gilt für Meldung und Mail (punktWie) – die Liste in Alles offen wählt ihre Projekte selbst (Meine · Alle · dieses),
      // sonst sah „Alle Projekte“ nur die eigenen (18.12.2026)
      if (!zeigt(p, s, { wie: s.wie, wert: s.wert, projekte: 'alle' }, o, true) && !s.zusatz.some((v) => zeigt(p, s, { ...v, projekte: 'alle' }, o, false))) return false;
    }
    const st = z.get(p.key);
    return !st || (st.aus !== true && !(String(st.bis ?? '') > o.heute));
  });
}
/** Was auch ohne eingerichtete Regeln bleibt: selbst gesetzte Erinnerungen (wie eigene Aufgaben) */
export const OHNE_EINRICHTEN = new Set(['erinnerungen']);
/** Zeigt diese Variante einer Regel (die Regel selbst oder eine zusammengesteckte) den Punkt? „für“ gilt nur für die Regel des Büros. */
export function zeigt(p: OffenPunkt, s: RegelStand, v: { wie: Wie; wert: number | null; projekte: 'meine' | 'alle' }, o: { ich: string; heute: string; meine: (projekt: string) => boolean }, mitFuer: boolean): boolean {
  if (v.wie === 'aus') return false;
  if (mitFuer && ((s.fuer.length && !s.fuer.includes(o.ich)) || s.ohne.includes(o.ich))) return false;   // „für“ leer = alle Beteiligten, durchgestrichen = nicht
  if (v.projekte === 'meine' && p.projekt && !o.meine(p.projekt)) return false;
  const r = R.get(p.regel!);
  return !(r?.schwelle?.vorher && p.faellig && p.faellig > plusTage(o.heute, v.wert ?? 0));
}

/** Später zeigen: bis wann (morgen, nächster Montag, in einer Woche). */
export function spaeterBis(heute: string, wie: 'morgen' | 'montag' | 'woche'): string {
  if (wie === 'morgen') return plusTage(heute, 1);
  if (wie === 'woche') return plusTage(heute, 7);
  const tag = new Date(`${heute}T12:00:00`).getDay();
  return plusTage(heute, ((8 - tag) % 7) || 7);
}
