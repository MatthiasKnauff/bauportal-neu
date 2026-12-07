// Übernahme aus der Datenbank des bisherigen Bauportals (Entscheidung 07.12.2026): To-dos und Wiki. Gelesen wird nur das
// Datenformat der alten Tabellen (todo, wiki_eintrag) – kein Code. Kennungen „altdb:todo:12“, „altdb:wiki:3“: die Übernahme lässt
// sich wiederholen; von Hand Geändertes bleibt. Personen findet die Übernahme über den Namen (die Benutzer kommen aus der
// Übernahme des Bautagebuchs, „4. Benutzer“). Die Erinnerungen des alten Bauportals werden nicht übernommen: die aus dem
// Bauzeitenplan rechnet das neue Bauportal selbst, die eigenen To-do-Erinnerungen hängen am To-do (Feld „Erinnerung“).
import type { PoolClient } from 'pg';
import type { Werte } from '../kern/modell';
import { jsonAus, textVon } from '../kern/werttext';
import { fassung } from '../module/wiki/wiki';
import { KAPITEL, OHNE_KAPITEL } from '../module/wiki/beipackzettel';
import { ERINNERUNG_VORLAUF } from '../module/post/aufgabe';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen, type AltLesen } from './altdb';
import { nachschlagen } from './altava';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const datum = (w: unknown) => (/^\d{4}-\d{2}-\d{2}/.exec(textVon(w))?.[0] ?? '');
const ids = (w: unknown): string[] => { const l = jsonAus<unknown[]>(w, []); return Array.isArray(l) ? l.map((x) => String(typeof x === 'object' && x ? (x as Alt).id : x)) : []; };

/** Alte Benutzer-Nr. → Benutzer im neuen Bauportal (über Anmeldename oder Name, wie die Übernahme der Benutzer sie anlegt). */
async function benutzerVon(lesen: AltLesen, c: PoolClient, da: Set<string>) {
  const alt = da.has('users') ? await lesen<{ id: number; name: string }>('select id, name from users') : [];
  const neu = (await c.query('select id, name, anmeldename from o_benutzer where not geloescht')).rows as { id: string; name: string; anmeldename: string }[];
  const finde = (n: string) => { const k = n.trim().toLowerCase(); return k ? neu.find((b) => b.anmeldename.toLowerCase() === k || b.name.toLowerCase() === k)?.id : undefined; };
  const nachNr = new Map(alt.map((u) => [String(u.id), finde(textVon(u.name))]));
  return (nr: unknown, name?: unknown): string | null => (nr != null ? nachNr.get(String(nr)) : undefined) ?? finde(textVon(name)) ?? null;
}

altBereich({ id: 'todo', titel: 'To-dos', tabellen: ['todo'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const vorlauf = new Set(ERINNERUNG_VORLAUF.map((x) => x.wert));
  let ohnePerson = 0;
  const liste: Eintrag[] = (da.has('todo') ? await lesen<Alt>('select * from todo order by id') : []).filter((t) => textVon(t.titel)).map((t) => {
    const erledigt = textVon(t.status) === 'erledigt';
    const w: Werte = { titel: textVon(t.titel), notiz: textVon(t.notiz), faellig: datum(t.faellig), erledigt, erledigt_am: erledigt ? datum(t.erledigt) : '',
      erinnerung: vorlauf.has(textVon(t.erinnerung)) ? textVon(t.erinnerung) : 'tag', prio: Number(t.prio ?? 0) > 0,
      projekt: t.project_id != null ? n.projekt(t.project_id) : null,
      personen: ids(t.personen).map((p) => wer(p)).filter(Boolean).join(','), von: wer(t.erstellt_von, t.erstellt_name) };
    if (ids(t.personen).length && !w.personen) ohnePerson++;
    return { kennung: `altdb:todo:${t.id}`, werte: w };
  });
  await a.abgleichen('aufgabe', liste, (k) => textVon(k).startsWith('altdb:todo:'));
  return { je: a.je, liste: a.liste, hinweise: ohnePerson ? [`${ohnePerson} To-dos waren nur Konten zugeordnet, die es hier nicht gibt (z. B. „admin“) – sie kommen ohne „Für wen“.`] : [] };
} });

altBereich({ id: 'wiki', titel: 'Wiki', tabellen: ['wiki_eintrag'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alt = (da.has('wiki_eintrag') ? await lesen<Alt>("select * from wiki_eintrag where coalesce(deleted, '') = '' order by id") : []).filter((x) => textVon(x.text));
  const eintraege: Eintrag[] = [], pruefungen: Eintrag[] = [];
  for (const x of alt) {
    const k = `altdb:wiki:${x.id}`, kapitel = textVon(x.kapitel);
    const w: Werte = { titel: textVon(x.titel), text: textVon(x.text), stichworte: textVon(x.stichworte), quelle: textVon(x.quelle),
      kapitel: KAPITEL.includes(kapitel) || (kapitel && kapitel.length <= 60) ? kapitel : OHNE_KAPITEL,
      projekte: [...new Set([...ids(x.projekte), ...(x.projekt_id != null ? [String(x.projekt_id)] : [])])].map((p) => n.projekt(p)).filter(Boolean).join(','),
      von: wer(x.autor), am: datum(x.created) };
    eintraege.push({ kennung: k, werte: w });
    // geprüft im alten Bauportal → eine Prüfung der übernommenen Fassung (gilt, bis jemand Titel oder Text ändert)
    if (textVon(x.status) === 'geprueft') pruefungen.push({ kennung: `altdb:wikipruefung:${x.id}`,
      werte: () => ({ eintrag: a.ort.wiki_eintrag!.get(k)!, fassung: fassung(w), von: wer(x.pruefer ?? x.autor), am: datum(x.updated) || datum(x.created) }) });
  }
  await a.abgleichen('wiki_eintrag', eintraege, (k) => textVon(k).startsWith('altdb:wiki:'));
  await a.abgleichen('wiki_pruefung', pruefungen, (k) => textVon(k).startsWith('altdb:wikipruefung:'));
  const dateien = da.has('wiki_datei') ? (await lesen<{ n: number }>("select count(*)::int as n from wiki_datei where coalesce(deleted, '') = ''"))[0]?.n ?? 0 : 0;
  return { je: a.je, hinweise: dateien ? [`${dateien} Dateien an Wiki-Einträgen liegen im Dateispeicher des alten Bauportals – sie kommen mit den Dateien.`] : [], liste: a.liste };
} });
