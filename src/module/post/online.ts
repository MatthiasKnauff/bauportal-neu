// Zentraler Eingang (Entwurf „Post & Vorgänge neu“, entschieden 11.12.2026): alles, was Bieter:innen, Firmen und Bauherr:innen online
// einreichen – Angebot, Rechnung, Nachtrag, Bieterfrage, Bitte um Fristverlängerung, Unterlagen, Antwort zum Vergabevorschlag. Es liegt
// ohnehin als Eingang vor (kern_partner_eingang, server/partnereingang.ts); hier wird daraus die eine Zeile, die das Büro liest – für den
// Reiter „Nachrichten“ am LV und die Chronik. Reine Rechnung, im Server und in den Tests gleich.
import { textVon as t } from '../../kern/werttext';

export interface OnlineRoh { id: string; zeit: string; art: string; daten: Record<string, unknown>; projekt: string; lv: string | null; von: string; kontakt: string | null; gesehen: boolean }
export interface OnlineEingang { id: string; zeit: string; art: string; wort: string; titel: string; text: string; projekt: string; lv: string | null; von: string; kontakt: string | null; gesehen: boolean;
  /** wohin der Klick führt: Ansicht der Ausschreibung */ ansicht: string }

/** Arten, die das Büro lesen will – „geöffnet“ und „Passwort vergessen“ sind keine Nachrichten. */
export const ONLINE_ARTEN = ['angebot', 'rechnung', 'nachtrag', 'frage', 'verlaengerung', 'datei', 'vergabe'];
const geld = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? `${x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '');
const kurz = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function zeile(r: OnlineRoh): Pick<OnlineEingang, 'wort' | 'titel' | 'text' | 'ansicht'> {
  const d = r.daten as Record<string, any>;
  switch (r.art) {
    case 'rechnung': { const x = d.rechnung ?? {}; return { wort: 'Rechnung', titel: `${x.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${t(x.nummer)}`.trim(), text: geld(x.betrag), ansicht: 'rechnungen' }; }
    case 'nachtrag': { const x = d.nachtrag ?? {}; return { wort: 'Nachtrag', titel: `Nachtrag ${t(x.name)}`.trim(), text: [geld(x.betrag), kurz(t(x.begruendung))].filter(Boolean).join(' · '), ansicht: 'auftraege' }; }
    case 'frage': return { wort: 'Bieterfrage', titel: 'Bieterfrage', text: kurz(t(d.frage?.text)), ansicht: 'nachverfolgen' };
    case 'verlaengerung': return { wort: 'Frist', titel: 'Bitte um Fristverlängerung', text: '', ansicht: 'nachverfolgen' };
    // eine Nachricht ohne Datei (Kommentar aus dem Bauherren-/Partnerportal) kommt auf demselben Weg – sie heißt dann auch so
    case 'datei': return { wort: t(d.name) ? 'Unterlage' : 'Nachricht', titel: t(d.name) || (t(d.text) ? 'Nachricht' : 'Datei'), text: kurz(t(d.text)), ansicht: d.zu?.objekt === 'rechnung' ? 'rechnungen' : d.zu?.objekt === 'nachtrag' ? 'auftraege' : 'nachverfolgen' };
    case 'vergabe': return { wort: 'Vergabe', titel: d.frei ? 'Vergabevorschlag freigegeben' : 'Rückfrage zum Vergabevorschlag', text: kurz(t(d.text)), ansicht: 'besprechung' };
    default: { const e = (d.daten ?? {}) as Record<string, unknown>; return { wort: 'Angebot', titel: e.fertig ? 'Online-Angebot abgegeben' : 'Online-Angebot: Stand gespeichert', text: '', ansicht: 'preisspiegel' }; }
  }
}
/** Aus den rohen Eingängen die Zeilen, neueste zuerst. Zwischenstände eines Online-Angebots zählen einmal je Link: der neueste. */
export function onlineEingaenge(roh: OnlineRoh[]): OnlineEingang[] {
  const sortiert = [...roh].filter((r) => ONLINE_ARTEN.includes(r.art)).sort((a, b) => b.zeit.localeCompare(a.zeit)), angebot = new Set<string>();
  return sortiert.filter((r) => { if (r.art !== 'angebot') return true; const k = `${r.projekt}|${r.lv}|${r.kontakt ?? r.von}`; if (angebot.has(k)) return false; angebot.add(k); return true; })
    .map((r) => ({ id: r.id, zeit: r.zeit, art: r.art, projekt: r.projekt, lv: r.lv, von: r.von, kontakt: r.kontakt, gesehen: r.gesehen, ...zeile(r) }));
}
