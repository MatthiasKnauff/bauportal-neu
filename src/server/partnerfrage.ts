// Bieterfragen auf der Angebotsseite (Wunsch 09.12.2026): Die Bieter:in stellt ihre Frage zur Ausschreibung direkt auf ihrer Seite.
// Im Bauportal wird daraus eine Bieterfrage (Absender, Eingang, Text) und ein gesammeltes To-do (server/partnereingang.ts) – kein Abtippen mehr.
// Die Antwort geht wie bisher über Versand → „Bieterfragen beantworten“ an alle angeschriebenen Bieter:innen gleich, ohne den Fragenden zu nennen.
// Was die Bieter:in gefragt hat, steht hier (kern_partner_eingereicht, art „frage“) – auch auf dem eigenen Server des Partnerportals.
import type { Db } from './db';
import { htmlText as sicher } from '../kern/xml';
import { zeitBerlin } from '../kern/datum';
import { MELDUNG } from './partnerangebot';

export interface FrageEingereicht { id: string; text: string; zeit: string }
export const FRAGE_LAENGE = 4000;

/** Die Fragen dieses Links, die älteste zuerst. */
export async function fragenVon(db: Db, freigabe: string): Promise<FrageEingereicht[]> {
  return (await db.query("select daten from kern_partner_eingereicht where freigabe = $1 and art = 'frage' order by zeit", [freigabe])).rows.map((r) => r.daten as FrageEingereicht);
}

/** Meldungen dieses Abschnitts stehen in ihm, nicht oben auf der Seite – nach dem Absenden geht es hierher zurück (#fragen, 16.12.2026). */
export const FRAGE_MELDUNGEN = new Set(['frage', 'frage_leer']);
/** Abschnitt „Fragen zur Ausschreibung“: die bisher gestellten und – bis zur Abgabe – das Feld für eine neue Frage. */
export function fragenHtml(s: string, bisher: FrageEingereicht[], offen: boolean, meldung = ''): string {
  const m = FRAGE_MELDUNGEN.has(meldung) ? MELDUNG[meldung] : undefined;
  const liste = bisher.length ? `<ul class="fragen">${bisher.map((f) => `<li><small>${sicher(zeitBerlin(f.zeit))}</small><p>${sicher(f.text).replace(/\n/g, '<br>')}</p></li>`).join('')}</ul>` : '';
  if (!offen && !liste) return '';
  return `<section class="block" id="fragen"><h3>Fragen zur Ausschreibung</h3>${m ? `<p class="${m[1] ? 'ok' : 'fehler'}">${m[0]}</p>` : ''}
    <p class="h">Unklarheiten im Leistungsverzeichnis? Fragen Sie hier. Das Büro antwortet per Mail – geht die Antwort an alle Bieter:innen, steht nicht dabei, wer gefragt hat.</p>
    ${liste}${offen ? `<form method="post" action="/partner/${s}/frage"><p><label for="pa-frage">Ihre Frage</label><textarea id="pa-frage" name="frage" maxlength="${FRAGE_LAENGE}" required></textarea></p>
      <p class="knoepfe"><button type="submit" class="zweit">Frage stellen</button></p></form>` : ''}</section>`;
}
