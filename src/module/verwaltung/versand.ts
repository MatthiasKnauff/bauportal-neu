// Zentrale Versandstelle als reine Rechnung: Welche Nachrichten des Postausgangs gehen jetzt raus, und wie gebündelt?
// Mitteilungen (z. B. „Mail an alle“) gleich, je Empfänger:in einzeln. Erinnerungen zurückhaltend: zu den eingestellten Zeiten
// (ab Werk einmal am Tag um 07:00) und je Adresse in EINER Mail zusammen. Der Server führt nur aus, was hier steht.
import { isoVon } from '../../kern/datum';
import type { Werte } from '../../kern/modell';

type E = { id: string; werte: Werte };
export interface Paket { an: string; cc?: string; ids: string[]; betreff: string; text: string; html?: string /* im Mailclient formatiert geschrieben */; anhaenge?: Anhang[]; postfach: string /* '' = Büro */; quelle?: string /* „rundmail|<Kennung>“: gestaltete Mail */; benachrichtigung?: boolean /* bekommt unten „abschalten“ */ }
/** Anhang einer Nachricht – entsteht erst beim Versand aus dem dann aktuellen Stand, mit den Rechten der Person, die sie angelegt hat.
 *  Gespeichert je Zeile: „druck|<Ausdruck>|<Kennung oder ->[|<weggelassene Teile, mit ; getrennt>[|<Kartenauftrag, JSON kodiert>]]“ (PDF des Druckwerks), „x83|<LV>“ (LV als GAEB ohne Preise) oder
 *  „dokument|<Kennung>“ (ein abgelegtes Dokument – Plan, Datei aus dem Projektordner, vom Rechner – im Original). */
export type Anhang = { art: 'druck'; ausdruck: string; id: string; ohne?: string[]; karte?: string /* Kartenauftrag als JSON (Grundstückskarte) */ } | { art: 'x83'; id: string } | { art: 'dokument'; id: string }
  | { art: 'maildatei'; id: string; name: string }   // „maildatei|<Kennung>|<Name>“ – im Mailclient angehängt (server/maildatei.ts), im Original
  | { art: 'datei'; projekt: string; pfad: string }   // „datei|<Projekt>|<Pfad im Projektordner>“ – z. B. Pläne beim Planversand, im Original
  | { art: 'termin'; objekt: string; id: string }
  | { art: 'bauzeitenplan'; version: string; optionen: string /* Druckoptionen als JSON */ };   // „bauzeitenplan|<Version>|<Optionen, kodiert>“ – der Ausdruck des Plans mit den Einstellungen des Druckdialogs   // „termin|<Objekt>|<Kennung>“ – Fälligkeit bzw. Frist als Kalendereinladung (termin.ics), wie bisher „in meinen Kalender“
export const anhangText = (a: Anhang) => (a.art === 'druck' ? `druck|${a.ausdruck}|${a.id || '-'}${a.ohne?.length || a.karte ? `|${(a.ohne ?? []).join(';')}` : ''}${a.karte ? `|${encodeURIComponent(a.karte)}` : ''}` : a.art === 'datei' ? `datei|${a.projekt}|${a.pfad}` : a.art === 'termin' ? `termin|${a.objekt}|${a.id}` : a.art === 'bauzeitenplan' ? `bauzeitenplan|${a.version}|${encodeURIComponent(a.optionen)}` : a.art === 'maildatei' ? `maildatei|${a.id}|${a.name}` : `${a.art}|${a.id}`);
export function anhaengeVon(w: Werte): Anhang[] {
  return String(w.anhaenge ?? '').split('\n').map((z) => z.trim().split('|')).flatMap((t): Anhang[] =>
    t[0] === 'druck' && t[1] && t[2] ? [{ art: 'druck', ausdruck: t[1], id: t[2] === '-' ? '' : t[2], ...(t[3] ? { ohne: t[3].split(';') } : {}), ...(t[4] ? { karte: decodeURIComponent(t[4]) } : {}) }] : (t[0] === 'x83' || t[0] === 'dokument') && t[1] ? [{ art: t[0], id: t[1] }]
      : t[0] === 'maildatei' && t[1] ? [{ art: 'maildatei', id: t[1], name: t.slice(2).join('|') }]
      : t[0] === 'datei' && t[1] && t[2] ? [{ art: 'datei', projekt: t[1], pfad: t.slice(2).join('|') }]
      : t[0] === 'termin' && t[1] && t[2] ? [{ art: 'termin', objekt: t[1], id: t[2] }]
      : t[0] === 'bauzeitenplan' && t[1] ? [{ art: 'bauzeitenplan', version: t[1], optionen: decodeURIComponent(t[2] ?? '') }] : []);
}
export interface Einstellung { buendeln?: string; uhrzeit?: string; letzter?: string }

/** Ortszeit (Europe/Berlin) als „JJJJ-MM-TT“ und „HH:MM“. */
export function ortszeit(d: Date): { tag: string; uhr: string } {
  const t = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return { tag: t.slice(0, 10), uhr: t.slice(11, 16) };
}

/** Kennung des Bündel-Laufs, der jetzt dran ist – null, wenn gerade keiner dran ist (schon gelaufen oder noch nicht Zeit). */
export function buendelLauf(jetzt: Date, e: Einstellung): string | null {
  const { tag, uhr } = ortszeit(jetzt);
  const art = e.buendeln || 'tag';
  if (art === 'sofort') return `${tag}T${uhr}`;
  const lauf = art === 'stunde' ? `${tag}T${uhr.slice(0, 2)}` : tag;
  if (art === 'tag' && uhr < (/^\d{2}:\d{2}$/.test(e.uhrzeit ?? '') ? e.uhrzeit! : '07:00')) return null;
  return lauf === e.letzter ? null : lauf;
}

/** Die Pakete, die jetzt verschickt werden – und ob dabei ein Bündel-Lauf stattfindet (dann wird er gemerkt). */
export function pakete(nachrichten: E[], jetzt: Date, e: Einstellung): { pakete: Paket[]; lauf: string | null } {
  const { tag } = ortszeit(jetzt);
  const { uhr } = ortszeit(jetzt);
  const faellig = nachrichten.filter((n) => n.werte.stand === 'wartet' && String(n.werte.an ?? '').includes('@') && (!n.werte.faellig || String(n.werte.faellig) <= tag) && (!n.werte.senden_ab || String(n.werte.senden_ab) <= jetzt.toISOString()));
  // Erinnerung mit Uhrzeit (Frist um 10:00): geht genau dann hinaus, einzeln – nicht erst mit der nächsten Sammelmail
  const zeitgenau = (n: E) => n.werte.art === 'erinnerung' && /^\d{2}:\d{2}$/.test(String(n.werte.uhrzeit ?? ''));
  const jetztDran = (n: E) => String(n.werte.faellig ?? '') < tag || String(n.werte.uhrzeit) <= uhr;
  const aus: Paket[] = faellig.filter((n) => n.werte.art !== 'erinnerung' || (zeitgenau(n) && jetztDran(n)))
    .map((n) => ({ an: String(n.werte.an), ...(n.werte.cc ? { cc: String(n.werte.cc) } : {}), ids: [n.id], betreff: String(n.werte.betreff ?? ''), text: String(n.werte.text ?? ''), ...(n.werte.html ? { html: String(n.werte.html) } : {}), anhaenge: anhaengeVon(n.werte), postfach: String(n.werte.postfach ?? ''), quelle: String(n.werte.quelle ?? ''), benachrichtigung: istBenachrichtigung(n.werte) }));
  const erinnerungen = faellig.filter((n) => n.werte.art === 'erinnerung' && !zeitgenau(n));
  const lauf = erinnerungen.length ? buendelLauf(jetzt, e) : null;
  if (lauf) {
    const je = new Map<string, E[]>();
    // je Adresse und Postfach eine Mail
    for (const n of erinnerungen) { const a = `${String(n.werte.an).trim().toLowerCase()}|${String(n.werte.postfach ?? '')}`; je.set(a, [...(je.get(a) ?? []), n]); }
    for (const [k, l] of je) { const [an, postfach] = k.split('|') as [string, string]; aus.push(l.length === 1
      ? { an, postfach, ids: [l[0]!.id], betreff: String(l[0]!.werte.betreff ?? ''), text: String(l[0]!.werte.text ?? ''), benachrichtigung: true }
      : { an, postfach, ids: l.map((n) => n.id), betreff: `${l.length} Erinnerungen aus dem Bauportal`, benachrichtigung: true,
        text: l.map((n, i) => `${i + 1}. ${String(n.werte.betreff ?? '')}\n${String(n.werte.text ?? '').trim()}`).join('\n\n') }); }
  }
  return { pakete: aus, lauf };
}

/** Benachrichtigung = was das Bauportal von sich aus schickt (Erinnerungen, automatische Mitteilungen) – nicht, was jemand selbst abschickt. */
export const istBenachrichtigung = (w: Werte) => w.art === 'erinnerung' || w.automatisch === true;
/** Erinnerungen, deren Termin länger zurückliegt, gehen nie nachträglich hinaus (Mails waren aus, Server fehlte …) – sie stauen sich sonst. */
export const STAU_TAGE = 3;

/** Notbremse und „Mails an mich aus“ (wie bisher): was jetzt fällig ist, aber nicht hinausgeht – mit Grund für den Postausgang.
 *  „alles“ hält jede Mail an; „benachrichtigungen“ und abgeschaltete Empfänger:innen nur Benachrichtigungen. */
export function zurueckhalten(n: E, o: { aus: string; stumm: Set<string>; tag: string }): string | null {
  if (o.aus === 'alles') return 'Notbremse: Der Mailversand ist aus (Verwaltung → Meldungen).';
  if (!istBenachrichtigung(n.werte)) return null;
  if (o.aus === 'benachrichtigungen') return 'Notbremse: Benachrichtigungen sind für alle aus (Verwaltung → Meldungen).';
  if (o.stumm.has(String(n.werte.an ?? '').trim().toLowerCase())) return 'Die Empfänger:in hat Benachrichtigungen abgeschaltet (Mein Konto → Meldungen).';
  const d = new Date(`${o.tag}T12:00:00`); d.setDate(d.getDate() - STAU_TAGE);
  if (n.werte.art === 'erinnerung' && n.werte.faellig && String(n.werte.faellig).slice(0, 10) < isoVon(d)) return `Zu alt: Erinnerungen gehen höchstens ${STAU_TAGE} Tage nach ihrem Termin noch hinaus.`;
  return null;
}
/** Ist die Benutzer:in gerade stumm (Benachrichtigungen aus, ggf. bis zu einem Tag)? */
export const stumm = (w: Werte, tag: string) => w.mails === 'aus' && (!w.mails_bis || String(w.mails_bis).slice(0, 10) >= tag);

/** Anrede für „Mail an alle“ ({anrede} im Text): „Sehr geehrte Frau Muster,“ – ohne Ansprechperson „Sehr geehrte Damen und Herren,“. */
export function anredeVon(k: Werte): string {
  const name = String(k.ansprechpartner || (k.anrede ? k.name : '') || '').trim(), nach = name.split(/\s+/).at(-1) ?? '';
  const titel = String(k.titel ?? '').trim();
  if (k.anrede === 'Frau' && nach) return `Sehr geehrte Frau ${titel ? `${titel} ` : ''}${nach},`;
  if (k.anrede === 'Herr' && nach) return `Sehr geehrter Herr ${titel ? `${titel} ` : ''}${nach},`;
  return 'Sehr geehrte Damen und Herren,';
}

// ---------- Textvorlagen (wie bisher „📋 Vorlage“): fürs ganze Büro, ab Werk diese vier ----------
export const TEXTVORLAGEN_AB_WERK = [
  { schluessel: 'termin', name: 'Bitte um Terminbestätigung', betreff: 'Terminbestätigung {projekt}',
    text: '{anrede}\n\nbitte bestätigen Sie uns den Ausführungstermin für Ihre Leistungen im Bauvorhaben {projekt} bis zum {frist}.\n\nMit freundlichen Grüßen\n{ich}' },
  { schluessel: 'nachtrag', name: 'Aufforderung Nachtragsangebot', betreff: 'Nachtragsangebot {projekt}',
    text: '{anrede}\n\nzu der angekündigten Mehrleistung bitten wir um ein prüffähiges Nachtragsangebot auf Grundlage Ihrer Urkalkulation (§ 2 Abs. 5/6 VOB/B) bis zum {frist}.\n\nMit freundlichen Grüßen\n{ich}' },
  { schluessel: 'unterlagen', name: 'Unterlagen anfordern', betreff: 'Fehlende Unterlagen {projekt}',
    text: '{anrede}\n\nfür das Bauvorhaben {projekt} fehlen uns noch folgende Unterlagen:\n\n- \n\nBitte senden Sie diese bis zum {frist}.\n\nMit freundlichen Grüßen\n{ich}' },
  { schluessel: 'anbei', name: 'Unterlagen anbei', betreff: 'Unterlagen – {projekt}',
    text: '{anrede}\n\nanbei erhalten Sie die Unterlagen zum Bauvorhaben {projekt}.\n\nMit freundlichen Grüßen\n{ich}' },
];
/** Vorlage einsetzen: {projekt}, {frist} und {ich} gleich; {anrede} und {firma} bleiben stehen und werden je Empfänger:in ersetzt. */
export function vorlageEinsetzen(t: string, o: { projekt: string; frist: string; ich: string }): string {
  return t.replaceAll('{projekt}', o.projekt).replaceAll('{frist}', o.frist).replaceAll('{ich}', o.ich);
}
/** „Als Vorlage speichern“: der Projektname wird wieder zu {projekt}, damit die Vorlage in jedem Projekt passt. */
export function alsVorlage(t: string, projekt: string): string { return projekt.trim() ? t.split(projekt).join('{projekt}') : t; }

/** Passt das angemeldete Microsoft-Konto zur Adresse des Postfachs? (ohne bekanntes Konto: ja) */
export const passtAnmeldung = (w: Werte): boolean => !w.m365_konto || !w.absender || String(w.m365_konto).trim().toLowerCase() === String(w.absender).trim().toLowerCase();
