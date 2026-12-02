// Erinnerung zur Frist (wie bisher „Erledigungsdatum mit E-Mail-Erinnerung“): Hat ein Eintrag (Mangel, Aufgabe, Weisung, Notiz) eine
// Frist und ist nicht erledigt, wartet im Postausgang eine Erinnerung an die Person, die die Frist gesetzt hat – fällig am Tag der
// Frist, verschickt gebündelt über die zentrale Versandstelle (Verwaltung → Meldungen) – mit Uhrzeit genau dann. Reine Rechnung; der Server führt aus.
import type { Werte } from '../../kern/modell';
import { EINTRAGSARTEN, MIT_ERLEDIGT, MIT_FRIST } from './beipackzettel';
import { datumText as tag } from '../../kern/datum';


/** Soll für diesen Eintrag eine Erinnerung warten – und mit welchem Text? null: keine (keine Frist, erledigt, niemand zu erinnern). */
export function erinnerungFuer(e: Werte, projekt: string, bericht: { nummer?: unknown; datum?: unknown }): { betreff: string; text: string; faellig: string; uhrzeit: string } | null {
  const art = String(e.art ?? '');
  if (!MIT_FRIST.includes(art) || !e.frist || !e.erinnern || (MIT_ERLEDIGT.includes(art) && e.erledigt === true)) return null;
  const titel = EINTRAGSARTEN.find((x) => x.wert === art)?.titel ?? 'Eintrag';
  const erste = String(e.text ?? '').trim().split('\n')[0]!.slice(0, 160);
  const um = /^\d{1,2}:\d{2}$/.test(String(e.frist_uhrzeit ?? '')) ? String(e.frist_uhrzeit).padStart(5, '0') : '';
  return { faellig: String(e.frist), uhrzeit: um, betreff: `Bautagebuch – fällig: ${titel}${erste ? ` „${erste.slice(0, 60)}“` : ''}`,
    text: `${projekt ? `${projekt} – ` : ''}${titel}: ${erste}\nFrist ${tag(e.frist)}${um ? ` um ${um} Uhr` : ''}${bericht.nummer ? ` · aus dem Bautagebuch Nr. ${String(bericht.nummer)}` : ''}${bericht.datum ? ` vom ${tag(bericht.datum)}` : ''}` };
}
