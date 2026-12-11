// Abgleich des Projektordners (Dubletten-Schutz, Punkt 44, 02.12.2026): was am Portal vorbei in den Ordner kam, verschoben,
// umbenannt oder geändert wurde. Erst Größe und Änderungszeit, gerechnet (SHA-256, Dateidienst) wird nur, wo es zählt:
// gleiche Größe wie eine andere Datei (mögliche Dublette), gleiche Größe wie eine verschwundene (umbenannt?) oder eine
// bekannte Datei hat sich geändert. Umbenannt/verschoben erkennt der Abgleich am Inhalt – die Einträge (Dokumente, Fotos)
// folgen der Datei, als Befehl wie jede Änderung. Gelesen wird nur; geschrieben nichts im Dateisystem (geht auch am Testserver).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { KENNUNG } from '../kern/modell';
import { SYSTEM, alsBenutzer, spalte, tabelle, type Absender, type Db } from './db';
import { dienst, ordnerDesProjekts, ordnerListe, projektordnerVon, sauber, vorschauenVorbereiten, zugang, type Projektdaten } from './ablage';
import { IST_SUMME, gleicherInhalt } from './dateisummen';
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';
import type { Benutzer } from './anmeldung';

interface Gelistet { pfad: string; groesse: number; geaendert: string }
interface Zeile { pfad: string; groesse: number | null; geaendert: string | null; summe: string | null }
export interface Abgleich { dateien: number; gerechnet: number; umbenannt: { von: string; nach: string }[]; weg: number; geaendert: string[] }

/** Objekte, deren Einträge auf ein Original zeigen (Felder ort und pfad, z. B. Dokument, Foto). */
const mitOriginal = (r: Modulregister) => r.alleModelle.filter((m) => ['ort', 'pfad', 'projekt'].every((n) => m.felder.some((f) => f.name === n)));

export async function abgleichen(db: Db, register: Modulregister, wer: Absender, projekt: string, ordner: string): Promise<Abgleich> {
  const z = await zugang(db);
  const liste = ((await ordnerListe(db, ordner, true)) as unknown as { dateien: Gelistet[] }).dateien;   // frisch gelesen – auch die gespeicherte Liste ist danach aktuell
  const alt = new Map(((await db.query("select pfad, groesse, geaendert, summe from kern_datei where projekt = $1 and ort = 'ablage'", [projekt])).rows as Zeile[]).map((x) => [x.pfad, { ...x, groesse: x.groesse == null ? null : Number(x.groesse) }]));
  const jetzt = new Map(liste.map((d) => [d.pfad, d]));
  const anzahl = new Map<number, number>(); for (const d of liste) anzahl.set(d.groesse, (anzahl.get(d.groesse) ?? 0) + 1);
  const weg = [...alt.values()].filter((a) => !jetzt.has(a.pfad));
  const wegGroesse = new Set(weg.filter((w) => w.summe).map((w) => w.groesse));
  const neuOderAnders = liste.filter((d) => { const a = alt.get(d.pfad); return !a || a.groesse !== d.groesse || (a.geaendert != null && a.geaendert !== d.geaendert); });
  // rechnen: wo eine Dublette oder ein Umbenennen möglich ist, und bekannte Dateien, die sich geändert haben
  const rechnen = new Set<string>();
  for (const d of neuOderAnders) if ((anzahl.get(d.groesse) ?? 0) > 1 || wegGroesse.has(d.groesse) || alt.get(d.pfad)?.summe) rechnen.add(d.pfad);
  for (const a of alt.values()) if (!a.summe && jetzt.has(a.pfad) && (anzahl.get(jetzt.get(a.pfad)!.groesse) ?? 0) > 1) rechnen.add(a.pfad);
  const summen = new Map<string, string>(), teile = [...rechnen];
  for (let i = 0; i < teile.length; i += 200) {
    const r = (await (await dienst('/pruefsummen', { zugang: z, pfad: sauber(ordner, ''), pfade: teile.slice(i, i + 200) }, 600000)).json()) as { summen: Record<string, string> };
    for (const [p, s] of Object.entries(r.summen)) if (IST_SUMME.test(s)) summen.set(p, s);
  }
  const geaendert: string[] = [];
  for (const d of liste) {
    const a = alt.get(d.pfad), s = summen.get(d.pfad) ?? (a && a.groesse === d.groesse ? a.summe : null);
    if (a && a.groesse === d.groesse && a.geaendert === d.geaendert && !summen.has(d.pfad)) continue;
    const anders = !!a?.summe && !!s && a.summe !== s;
    if (anders) geaendert.push(d.pfad);
    await db.query(`insert into kern_datei (projekt, ort, pfad, groesse, geaendert, summe, alt_summe) values ($1,'ablage',$2,$3,$4,$5,$6)
      on conflict (projekt, ort, pfad) do update set groesse = excluded.groesse, geaendert = excluded.geaendert, summe = excluded.summe,
        alt_summe = coalesce(excluded.alt_summe, kern_datei.alt_summe), gesehen = now()`, [projekt, d.pfad, d.groesse, d.geaendert, s, anders ? a!.summe : null]);
  }
  // verschwunden: gleicher Inhalt an neuer Stelle → umbenannt/verschoben, die Einträge folgen; sonst nur aus der Liste
  const neuePfade = new Set(liste.filter((d) => !alt.has(d.pfad)).map((d) => d.pfad));
  const umbenannt: { von: string; nach: string }[] = [];
  for (const w of weg) {
    const nach = w.summe ? [...neuePfade].find((p) => summen.get(p) === w.summe) : undefined;
    if (nach) { neuePfade.delete(nach); umbenannt.push({ von: w.pfad, nach }); await folgen(db, register, wer, projekt, w.pfad, nach); }
    await db.query("delete from kern_datei where projekt = $1 and ort = 'ablage' and pfad = $2", [projekt, w.pfad]);
  }
  return { dateien: liste.length, gerechnet: summen.size, umbenannt, weg: weg.length - umbenannt.length, geaendert };
}

/** Einträge, die auf das alte Original zeigen, zeigen danach auf das neue – ein Befehl je Eintrag (rückgängig zu machen). */
async function folgen(db: Db, register: Modulregister, wer: Absender, projekt: string, von: string, nach: string): Promise<void> {
  for (const m of mitOriginal(register)) {
    const ids = await alsBenutzer(db, wer, async (c) => (await c.query(`select id from ${tabelle(m.name)} where ${spalte('projekt')} = $1 and ${spalte('ort')} = 'ablage' and ${spalte('pfad')} = $2 and not geloescht`, [projekt, von])).rows.map((r) => String(r.id)));
    for (const id of ids) {
      await befehlAusfuehren(db, register, wer, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: m.name, art: 'aendern', objektId: id,
        werte: { pfad: nach, ...(m.felder.some((f) => f.name === 'name') ? { name: nach.split('/').pop()! } : {}) } });
    }
  }
}

export function dateiabgleichRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;
  const darfLesen = async (wer: Benutzer, projekt: string) => {
    if (!KENNUNG.test(projekt)) throw new Ablehnung('Projekt fehlt');
    if (!(await alsBenutzer(db, wer, async (c) => (await c.query("select bp_darf('dokument', 'lesen', $1) as d", [projekt])).rows[0].d as boolean))) throw new Ablehnung('Dazu fehlt dir das Recht');
  };
  /** Liegt derselbe Inhalt schon im Projekt? (Prüfsumme rechnet der Browser – die Datei muss dafür nicht hochgeladen werden.) */
  app.get('/api/datei/schon', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; summe?: string };
    await darfLesen(req.benutzer!, String(q.projekt ?? ''));
    if (!IST_SUMME.test(String(q.summe ?? ''))) throw new Ablehnung('Prüfsumme fehlt');
    const da = await gleicherInhalt(db, String(q.projekt), String(q.summe));
    return da ? { ort: da.ort, pfad: da.pfad, name: da.pfad.split('/').pop()!.replace(/^[0-9a-f]{16}-/, '') } : {};
  });
  /** Den Projektordner abgleichen (am Portal vorbei hinzugekommen, umbenannt, verschoben, geändert). */
  app.post('/api/datei/abgleich', { preHandler: e.nurAngemeldet }, async (req) => {
    const projekt = String(((req.body ?? {}) as { projekt?: string }).projekt ?? '');
    await darfLesen(req.benutzer!, projekt);
    const r = await abgleichen(db, e.register, req.benutzer!, projekt, await projektordnerVon(db, req.benutzer!, projekt)); if (r.umbenannt.length) e.nachBefehlen(); return r;
  });
  /** Aufräumliste: Dateien mit gleichem Inhalt (je Inhalt alle Stellen) und was am Portal vorbei geändert wurde. Nur anzeigen. */
  app.get('/api/datei/uebersicht', { preHandler: e.nurAngemeldet }, async (req) => {
    const projekt = String((req.query as { projekt?: string }).projekt ?? '');
    await darfLesen(req.benutzer!, projekt);
    const doppelt = (await db.query(`select summe, max(groesse) as groesse, json_agg(json_build_object('ort', ort, 'pfad', pfad) order by pfad) as dateien
      from kern_datei where projekt = $1 and summe is not null group by summe having count(*) > 1 order by max(groesse) desc nulls last`, [projekt])).rows;
    const geaendert = (await db.query("select pfad, geaendert from kern_datei where projekt = $1 and alt_summe is not null order by pfad", [projekt])).rows;
    return { doppelt: doppelt.map((x) => ({ summe: x.summe, groesse: x.groesse == null ? null : Number(x.groesse), dateien: x.dateien })), geaendert };
  });
  /** „Gesehen“: eine am Portal vorbei geänderte Datei aus der Liste nehmen. */
  app.post('/api/datei/gesehen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; pfad?: string };
    await darfLesen(req.benutzer!, String(b.projekt ?? ''));
    await db.query("update kern_datei set alt_summe = null where projekt = $1 and ort = 'ablage' and pfad = $2", [b.projekt, String(b.pfad ?? '')]);
    return {};
  });

  // im Hintergrund (Spezifikation Punkt 44): alle sechs Stunden jedes Projekt mit Ordner – nur lesen, Umbenanntes folgt als Befehl
  // des Systems; Fehler eines Projekts (Dateiserver gerade weg) halten die anderen nicht auf
  let laeuft = false;
  const lauf = async () => {
    if (laeuft) return; laeuft = true;
    try {
      const projekte = (await db.query('select id, nummer, ordner from o_projekt where not geloescht')).rows as (Projektdaten & { id: string })[];
      let neu = false;
      for (const p of projekte) {
        try { const o = await ordnerDesProjekts(db, p); if (!o) continue; const r = await abgleichen(db, e.register, SYSTEM, p.id, o); neu ||= r.umbenannt.length > 0;
          // fehlende Vorschaubilder der zuletzt geänderten Dateien gleich mit vorbereiten (wie bisher nachts) – die Kacheln sind dann sofort da
          await vorschauenVorbereiten(db, o, ((await ordnerListe(db, o)) as unknown as { dateien: Gelistet[] }).dateien ?? []); }
        catch (err) { console.error(`Abgleich Projektordner ${p.id}:`, (err as Error).message); }
      }
      if (neu) e.nachBefehlen();
    } finally { laeuft = false; }
  };
  const erst = setTimeout(() => void lauf(), 15 * 60000), takt = setInterval(() => void lauf(), 6 * 3600000);
  app.addHook('onClose', async () => { clearTimeout(erst); clearInterval(takt); });
}
