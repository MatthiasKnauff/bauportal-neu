// Baubesprechung (module/post/baubesprechung.ts): Punkte, für die jemand aus dem Büro zuständig ist, werden zu To-dos – als Folgebefehl im
// selben Schritt (Rückgängig wie immer). Text, Frist und Personen des Punkts gelten auch am To-do; „erledigt“ gilt in beide Richtungen.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { datumText } from '../kern/datum';
import { einerZustaendig } from '../kern/personen';
import { regelAnmelden } from './protokoll';

const liste = (w: unknown) => String(w ?? '').split(',').filter(Boolean);

export function besprechungsregelnAnmelden(): void {
  regelAnmelden('besprechungspunkt', 'todo', {
    async nach(c, b, vorher, werte) {
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte, folge = (objekt: string, art: Befehl['art'], objektId: string, w?: Werte): Befehl => ({ id: randomUUID(), objekt, art, objektId, gesehen: b.gesehen, ...(w ? { werte: w } : {}) } as Befehl);
      const todo = e.aufgabe ? (await c.query('select id, titel, faellig, personen, erledigt, geloescht from o_aufgabe where id = $1', [e.aufgabe])).rows[0] as { id: string; titel: string; faellig: string | Date | null; personen: string | null; erledigt: boolean; geloescht: boolean } | undefined : undefined;
      if (b.art === 'loeschen') return todo && !todo.geloescht && !todo.erledigt ? [folge('aufgabe', 'loeschen', todo.id)] : [];
      // weitergeführt in der nächsten Besprechung: das To-do hängt am neuen Punkt, dieser hier braucht keines mehr
      if (e.weiter) return [];
      const soll = e.art !== 'info' && liste(e.personen).length > 0;
      if (!soll) return todo && !todo.geloescht && !todo.erledigt ? [folge('aufgabe', 'loeschen', todo.id), folge('besprechungspunkt', 'aendern', b.objektId, { aufgabe: null })] : [];
      const titel = String(e.text ?? '').split('\n')[0]!.slice(0, 200);
      if (!todo || todo.geloescht) {
        if (e.erledigt === true) return [];
        const bs = (await c.query('select nummer, datum, thema from o_baubesprechung where id = $1', [e.besprechung])).rows[0] as { nummer: number | null; datum: string | Date | null; thema: string | null } | undefined;
        const ich = String((await c.query('select bp_ich() as ich')).rows[0].ich ?? '') || null, id = randomUUID();
        const tag = bs?.datum ? datumText(bs.datum instanceof Date ? bs.datum.toLocaleDateString('sv') : String(bs.datum)) : '';
        return [folge('aufgabe', 'anlegen', id, { titel, faellig: e.frist ?? null, erledigt: false, projekt: e.projekt ?? null, personen: einerZustaendig(e.personen, ich) || null, von: ich,
          notiz: `Aus der Besprechung${bs?.nummer ? ` Nr. ${bs.nummer}` : ''}${tag ? ` vom ${tag}` : ''}${bs?.thema ? ` (${bs.thema})` : ''}${String(e.text ?? '').includes('\n') ? `\n\n${String(e.text)}` : ''}` }),
          folge('besprechungspunkt', 'aendern', b.objektId, { aufgabe: id })];
      }
      // nur was sich am Punkt geändert hat, geht ans To-do – und nur, wenn es dort anders ist (sonst liefen die beiden Regeln im Kreis)
      const neu: Werte = {}, faellig = todo.faellig instanceof Date ? todo.faellig.toLocaleDateString('sv') : String(todo.faellig ?? '').slice(0, 10);
      if (werte && 'text' in werte && todo.titel !== titel) neu.titel = titel;
      if (werte && 'frist' in werte && faellig !== String(e.frist ?? '').slice(0, 10)) neu.faellig = e.frist ?? null;
      if (werte && 'personen' in werte && String(todo.personen ?? '') !== String(e.personen ?? '')) neu.personen = e.personen ?? null;
      if (werte && 'erledigt' in werte && todo.erledigt !== (e.erledigt === true)) neu.erledigt = e.erledigt === true;
      return Object.keys(neu).length ? [folge('aufgabe', 'aendern', todo.id, neu)] : [];
    },
  });
  // To-do abgehakt (oder wieder geöffnet): der Punkt der Besprechung zieht mit
  regelAnmelden('aufgabe', 'besprechungspunkt', {
    async nach(c, b, _vorher, werte) {
      if (b.art !== 'aendern' || !werte || !('erledigt' in werte)) return [];
      const p = (await c.query('select id, erledigt from o_besprechungspunkt where aufgabe = $1 and not geloescht', [b.objektId])).rows as { id: string; erledigt: boolean }[];
      return p.filter((x) => x.erledigt !== (werte.erledigt === true)).map((x) => ({ id: randomUUID(), objekt: 'besprechungspunkt', art: 'aendern', objektId: x.id, gesehen: b.gesehen, werte: { erledigt: werte.erledigt === true } } as Befehl));
    },
  });
}
