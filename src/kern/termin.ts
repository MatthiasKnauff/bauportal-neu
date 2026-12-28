// Termin als Kalendereinladung (iCalendar, wie bisher „Als Termin in meinen Kalender“): Outlook, Apple, Google & Co. zeigen die
// angehängte termin.ics als Termin zum Annehmen. Ganztags für eine Fälligkeit (als „frei“ eingetragen), sonst mit Uhrzeit und Dauer.
// Reine Rechnung – der Versand hängt sie an (server/versand.ts, Anhang „termin“).

export interface Termin {
  uid: string;              // gleich bleibend je Sache und Person – ein zweites Mal ersetzt den Termin statt ihn zu verdoppeln
  datum: string;            // JJJJ-MM-TT
  uhrzeit?: string | null;  // HH:MM (Europe/Berlin); ohne: ganztags
  minuten?: number;         // Dauer mit Uhrzeit, ab Werk 30
  titel: string;
  text?: string;
  ort?: string;
  von: { name: string; adresse: string };   // Absender der Einladung (das Postfach des Bauportals)
  an: { name: string; adresse: string };
  jetzt?: Date;
}

const ZEITZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'];

const bytes = (s: string) => new TextEncoder().encode(s).length;
const text = (s: string | undefined) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r/g, '').replace(/\n/g, '\\n');
/** Zeilen über 75 Byte falten (RFC 5545, ebenso vCard), nie mitten in einem Zeichen – auch nicht in einem Emoji. */
export function falten(zeile: string): string {
  const teile = ['']; let lang = 0;
  for (const z of zeile) {
    const n = bytes(z);
    if (lang + n > 74) { teile.push(''); lang = 0; }
    teile[teile.length - 1] += z; lang += n;
  }
  return teile.join('\r\n ');
}
/** Name als Parameter (CN): Komma, Strichpunkt und Doppelpunkt stehen in Anführungszeichen – Schrägstriche wie im Text gelten dort nicht. */
const parameter = (n: string) => { const t = n.replace(/["\r\n]+/g, ' ').trim(); return /[,;:]/.test(t) ? `"${t}"` : t; };
const kompakt = (d: string) => d.replace(/-/g, '');
const zeitstempel = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
/** Ein Tag weiter (JJJJ-MM-TT). */
const naechsterTag = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
/** HH:MM + Minuten → { datum, uhrzeit } (über Mitternacht hinweg). */
function plus(datum: string, uhrzeit: string, minuten: number): { datum: string; uhrzeit: string } {
  const [h, m] = uhrzeit.split(':').map(Number), alle = h! * 60 + m! + minuten, tage = Math.floor(alle / 1440), rest = alle % 1440;
  let d = datum; for (let i = 0; i < tage; i++) d = naechsterTag(d);
  return { datum: d, uhrzeit: `${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}` };
}

/** Die Einladung als Text (CRLF) – METHOD:REQUEST mit Organisator und Teilnehmer:in, Erinnerung 15 Minuten vorher (ganztags: keine). */
export function terminEinladung(t: Termin): string {
  const ganztags = !t.uhrzeit;
  const zeit = ganztags
    ? [`DTSTART;VALUE=DATE:${kompakt(t.datum)}`, `DTEND;VALUE=DATE:${kompakt(naechsterTag(t.datum))}`]
    : (() => { const e = plus(t.datum, t.uhrzeit!, t.minuten ?? 30);
      return [`DTSTART;TZID=Europe/Berlin:${kompakt(t.datum)}T${t.uhrzeit!.replace(':', '')}00`, `DTEND;TZID=Europe/Berlin:${kompakt(e.datum)}T${e.uhrzeit.replace(':', '')}00`]; })();
  const z = ['BEGIN:VCALENDAR', 'PRODID:-//Bauportal//Termine//DE', 'VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:REQUEST',
    ...(ganztags ? [] : ZEITZONE),   // ganztags ohne Zeitzone (Outlook im Web lehnt sonst den Import ab)
    'BEGIN:VEVENT', `UID:${t.uid}`, 'SEQUENCE:0', `DTSTAMP:${zeitstempel(t.jetzt ?? new Date())}`, ...zeit,
    `SUMMARY:${text(t.titel)}`, `DESCRIPTION:${text(t.text)}`, ...(t.ort ? [`LOCATION:${text(t.ort)}`] : []),
    `ORGANIZER;CN=${parameter(t.von.name)}:mailto:${t.von.adresse}`,
    `ATTENDEE;CN=${parameter(t.an.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${t.an.adresse}`,
    'STATUS:CONFIRMED', ganztags ? 'TRANSP:TRANSPARENT' : 'TRANSP:OPAQUE', ...(ganztags ? ['X-MICROSOFT-CDO-ALLDAYEVENT:TRUE'] : []),
    ...(ganztags ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.titel)}`, 'TRIGGER:-PT15M', 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR'];
  return z.map(falten).join('\r\n') + '\r\n';
}
