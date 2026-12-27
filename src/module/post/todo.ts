// „Alles offen“ in zwei Spalten (Wunsch 05.12.2026, gegen die Meldungsflut): links die Vorschläge – alles, was das Bauportal von sich aus
// findet (Mails, Mängel, Fristen, Termine, Erinnerungen …), wegklickbar oder auf später; rechts die eigenen To-dos – eigene Aufgaben und was
// man per Drag & Drop aus den Vorschlägen herüberzieht. Herübergezogen wird eine Aufgabe mit Herkunft; der Vorschlag steht dann nicht mehr
// links. Erledigt man die To-do, wird – wenn der Vorschlag abhakbar war (Mangel, Weisung …) – auch dieser erledigt. Reine Rechnung.
import type { Vorlage } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import type { OffenPunkt } from './offen';
import { personenVon } from '../../kern/personen';
import { jsonAus } from '../../kern/werttext';
import { datumKurz } from '../../kern/datum';

/** art: was der Vorschlag war (Mangel, Weisung, Frist …) – die To-do trägt die Bezeichnung weiter (05.12.2026) */
export interface Herkunft { key: string; objekt: string; id: string; haken?: OffenPunkt['haken']; art?: OffenPunkt['art'] }

/** Herkunft einer Aufgabe lesen (Feld „herkunft“, JSON) – null bei eigenen Aufgaben. */
export function herkunftLesen(text: unknown): Herkunft | null {
  const h = jsonAus<Herkunft | null>(text, null); return h && typeof h.key === 'string' ? h : null;
}

/** Eigene To-dos (Aufgaben, auch die anderer für mich, und worauf ich warte) und Vorschläge; schon übernommene Vorschläge fallen weg. */
/** andere: To-dos anderer (18.12.2026) – eigener Bereich unter „Meine To-dos“ */
export function teilen(punkte: OffenPunkt[], aufgaben: { werte: Werte }[]): { todos: OffenPunkt[]; vorschlaege: OffenPunkt[]; andere: OffenPunkt[] } {
  const uebernommen = new Set(aufgaben.filter((a) => a.werte.zurueckgelegt !== true).map((a) => herkunftLesen(a.werte.herkunft)?.key).filter((k): k is string => !!k));
  return {
    andere: punkte.filter((x) => x.art === 'andere'),
    todos: punkte.filter((x) => x.ziel.objekt === 'aufgabe' && x.art !== 'andere'),
    vorschlaege: punkte.filter((x) => x.ziel.objekt !== 'aufgabe' && !uebernommen.has(x.key)),
  };
}

/** Einen Vorschlag als eigene To-do übernehmen: Titel, zweite Zeile als Notiz, Frist, Projekt – und woher sie kommt. */
export function uebernehmen(x: OffenPunkt, ich: string, id: string, aufgaben: { id: string; werte: Werte }[] = []): Vorlage {
  // schon einmal herübergezogen und zurückgelegt: dieselbe To-do kommt wieder (mit dem, was man inzwischen eingetragen hat)
  const frueher = aufgaben.find((a) => a.werte.zurueckgelegt === true && herkunftLesen(a.werte.herkunft)?.key === x.key);
  if (frueher) return { objekt: 'aufgabe', art: 'aendern', objektId: frueher.id, werte: { zurueckgelegt: null } };
  const h: Herkunft = { key: x.key, objekt: x.ziel.objekt, id: x.ziel.id, art: x.art, ...(x.haken ? { haken: x.haken } : {}) };
  return { objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: x.titel.slice(0, 300), notiz: x.text || null, faellig: x.faellig || null, projekt: x.projekt || null,
    personen: ich, von: ich, herkunft: JSON.stringify(h) } };
}

/** Eine übernommene To-do zurück zu den Vorschlägen (Drag & Drop nach links oder ←): weder erledigt noch gelöscht – null, wenn sie
 *  nicht aus einem Vorschlag kam (eigene Aufgaben haben links keinen Platz). */
export function zuruecklegen(aufgabe: { id: string; werte: Werte }): Vorlage | null {
  return herkunftLesen(aufgabe.werte.herkunft) ? { objekt: 'aufgabe', art: 'aendern', objektId: aufgabe.id, werte: { zurueckgelegt: true } } : null;
}

/** Eine To-do erledigen: die Aufgabe, dazu der Vorschlag, aus dem sie kam, wenn er abhakbar war. */
export function erledigen(aufgabe: { id: string; werte: Werte }): Vorlage[] {
  const h = herkunftLesen(aufgabe.werte.herkunft);
  return [{ objekt: 'aufgabe', art: 'aendern', objektId: aufgabe.id, werte: { erledigt: true } },
    ...(h?.haken ? [{ objekt: h.haken.objekt, art: 'aendern' as const, objektId: h.haken.id, werte: h.haken.werte ?? { erledigt: true } }] : [])];
}

/** „Erledigte zeigen“ (Wunsch 05.12.2026): was in den letzten Tagen erledigt wurde, unten in beiden Listen – eigene To-dos und erledigte
 *  Einträge aus dem Bautagebuch (Mängel, Weisungen, zu erledigen). Ein Eintrag, der als To-do herübergezogen war, steht nur einmal (als To-do).
 *  ab: ISO-Datum, ab dem erledigt (erledigt_am); projekt: nur dieses Projekt (sonst alle). */
export function erledigte(q: { aufgaben: { id: string; werte: Werte }[]; eintraege: { id: string; werte: Werte }[]; ich: string; ab: string; projekt: string | null; team?: (id: string) => Werte | undefined }): { todos: OffenPunkt[]; vorschlaege: OffenPunkt[] } {
  const frisch = (w: Werte) => w.erledigt === true && String(w.erledigt_am ?? '') >= q.ab && (!q.projekt || w.projekt === q.projekt);
  const mir = (w: Werte) => { const an = personenVon(w.personen, q.team); return an.includes(q.ich) || (!String(w.personen ?? '') && w.von === q.ich); };
  const todos = q.aufgaben.filter((a) => frisch(a.werte) && mir(a.werte));
  const schon = new Set(todos.map((a) => herkunftLesen(a.werte.herkunft)?.id).filter(Boolean));
  const datum = (w: Werte) => `erledigt ${datumKurz(String(w.erledigt_am))}`;
  const erste = (t: unknown) => String(t ?? '').split('\n')[0]!.trim();
  return {
    todos: todos.map((a) => ({ key: `ea:${a.id}`, art: 'aufgabe' as const, titel: erste(a.werte.titel) || 'Aufgabe', text: datum(a.werte), projekt: String(a.werte.projekt ?? ''), faellig: '',
      ziel: { objekt: 'aufgabe', id: a.id }, haken: { objekt: 'aufgabe', id: a.id, werte: { erledigt: false } } })),
    vorschlaege: q.eintraege.filter((e) => frisch(e.werte) && !schon.has(e.id)).map((e) => ({ key: `ee:${e.id}`, art: (e.werte.art === 'mangel' || e.werte.art === 'weisung' ? e.werte.art : 'erledigen') as OffenPunkt['art'],
      titel: erste(e.werte.text) || 'Eintrag', text: datum(e.werte), projekt: String(e.werte.projekt ?? ''), faellig: '',
      ziel: { objekt: 'bericht_eintrag', id: e.id }, haken: { objekt: 'bericht_eintrag', id: e.id, werte: { erledigt: false } } })),
  };
}
