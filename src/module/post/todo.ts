// „Alles offen“ in zwei Spalten (Wunsch 05.12.2026, gegen die Meldungsflut): links die Vorschläge – alles, was das Bauportal von sich aus
// findet (Mails, Mängel, Fristen, Termine, Erinnerungen …), wegklickbar oder auf später; rechts die eigenen To-dos – eigene Aufgaben und was
// man per Drag & Drop aus den Vorschlägen herüberzieht. Herübergezogen wird eine Aufgabe mit Herkunft; der Vorschlag steht dann nicht mehr
// links. Erledigt man die To-do, wird – wenn der Vorschlag abhakbar war (Mangel, Weisung …) – auch dieser erledigt. Reine Rechnung.
import type { Vorlage } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import type { OffenPunkt } from './offen';

export interface Herkunft { key: string; objekt: string; id: string; haken?: OffenPunkt['haken'] }

/** Herkunft einer Aufgabe lesen (Feld „herkunft“, JSON) – null bei eigenen Aufgaben. */
export function herkunftLesen(text: unknown): Herkunft | null {
  try { const h = JSON.parse(String(text || 'null')); return h && typeof h.key === 'string' ? h : null; } catch { return null; }
}

/** Eigene To-dos (Aufgaben, auch die anderer für mich, und worauf ich warte) und Vorschläge; schon übernommene Vorschläge fallen weg. */
export function teilen(punkte: OffenPunkt[], aufgaben: { werte: Werte }[]): { todos: OffenPunkt[]; vorschlaege: OffenPunkt[] } {
  const uebernommen = new Set(aufgaben.filter((a) => a.werte.zurueckgelegt !== true).map((a) => herkunftLesen(a.werte.herkunft)?.key).filter((k): k is string => !!k));
  return {
    todos: punkte.filter((x) => x.ziel.objekt === 'aufgabe'),
    vorschlaege: punkte.filter((x) => x.ziel.objekt !== 'aufgabe' && !uebernommen.has(x.key)),
  };
}

/** Einen Vorschlag als eigene To-do übernehmen: Titel, zweite Zeile als Notiz, Frist, Projekt – und woher sie kommt. */
export function uebernehmen(x: OffenPunkt, ich: string, id: string, aufgaben: { id: string; werte: Werte }[] = []): Vorlage {
  // schon einmal herübergezogen und zurückgelegt: dieselbe To-do kommt wieder (mit dem, was man inzwischen eingetragen hat)
  const frueher = aufgaben.find((a) => a.werte.zurueckgelegt === true && herkunftLesen(a.werte.herkunft)?.key === x.key);
  if (frueher) return { objekt: 'aufgabe', art: 'aendern', objektId: frueher.id, werte: { zurueckgelegt: null } };
  const h: Herkunft = { key: x.key, objekt: x.ziel.objekt, id: x.ziel.id, ...(x.haken ? { haken: x.haken } : {}) };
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
