// Ablage aufräumen (Verwaltung → System, wie im alten Bauportal): den Dateiserver untersuchen – nur lesen, auch auf dem Produktivserver.
// Nur auf Knopfdruck, im Hintergrund, schonend: ein Ordner der ersten Ebene nach dem anderen (Liste vom Dateidienst), kurze Pause
// dazwischen; Prüfsummen nur für Dateien gleicher Größe, 200 je Anfrage. Ausgewertet wird in module/dateien/ablagepruefung.ts.
// Ergebnis und „Kein Problem“ liegen in kern_meta; der Fortschritt im Speicher (die Seite fragt alle 3 s).
// Zeitraum (06.12.2026): 1 Tag · 1 Woche · 1 Monat · 1 Jahr · frei ab Datum · alles – gelesen wird alles, verglichen und gemeldet nur,
// was seit dann geändert oder hineinkopiert wurde.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { nurAdmin } from './bereich';
import { Ablehnung } from './protokoll';
import type { Db } from './db';
import { dienst, ordnerDesProjekts, sauber, zugang } from './ablage';
import { auswerten, gleicheGroesse, mitzaehlen, seitAus, type Datei, type Ergebnis } from '../module/dateien/ablagepruefung';
import { vorlageFinden } from '../module/projekte/projektordner';
import { ordnerInDerAblage } from './sicherung';

interface Stand { laeuft: boolean; start: string; prozent: number; text: string; dateien: number; fehler: string; halt: boolean }

const ERGEBNIS = 'ablagepruefung.ergebnis', OK = 'ablagepruefung.ok';
let stand: Stand = { laeuft: false, start: '', prozent: 0, text: '', dateien: 0, fehler: '', halt: false };
const PAUSE = 50;   // ms nach jedem Ordner der ersten Ebene – der Dateiserver bleibt für alle anderen schnell
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms).unref?.());

async function lies<T>(db: Db, k: string, leer: T): Promise<T> {
  const r = (await db.query('select wert from kern_meta where schluessel = $1', [k])).rows[0] as { wert: string } | undefined;
  try { return r ? (JSON.parse(r.wert) as T) : leer; } catch { return leer; }
}
const setze = (db: Db, k: string, w: unknown) => db.query('insert into kern_meta values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [k, JSON.stringify(w)]);

interface Liste { dateien: Datei[]; ordner: string[]; ordnerzeit?: Record<string, string>; abgeschnitten: boolean }
const alle = async (z: unknown, pfad: string) => (await (await dienst('/alle', { zugang: z, pfad }, 300000)).json()) as Liste;

/** Die Untersuchung selbst (läuft im Hintergrund weiter, auch wenn die Seite zu ist). */
async function durchfuehren(db: Db, wer: string, projekt: string | null, seit: string): Promise<void> {
  const t0 = Date.now(), z = await zugang(db);
  const dateien: Datei[] = [], ordner: string[] = [], fehlt: string[] = [], ordnerzeit: Record<string, string> = {};
  const projekte = (await db.query("select id, nummer, name, ordner, status from o_projekt where not geloescht")).rows as { id: string; nummer: string | null; name: string; ordner: string | null; status: string | null }[];
  // was untersucht wird: die erste Ebene der Freigabe – oder nur der Ordner des gewählten Projekts
  const oben = ((await (await dienst('/liste', { zugang: z, pfad: '' })).json()) as { eintraege: { name: string; ordner: boolean; groesse: number; geaendert: string }[] }).eintraege;
  let ziele = oben.filter((e) => e.ordner).map((e) => e.name);
  if (projekt) {
    const p = projekte.find((x) => x.id === projekt);
    const o = p ? await ordnerDesProjekts(db, p) : null;
    if (!o) throw new Ablehnung('Das Projekt hat keinen Ordner auf dem Dateiserver');
    ziele = [sauber(o)];
  } else for (const e of oben) { if (!e.ordner) dateien.push({ pfad: e.name, groesse: e.groesse, geaendert: e.geaendert }); else ordnerzeit[e.name] = e.geaendert; }
  // Ordner der Projektvorlage: ihre leeren Ordner sind gewollt
  const vorlageOrdner = vorlageFinden(oben.filter((e) => e.ordner).map((e) => e.name));
  const vorlage = vorlageOrdner ? (await alle(z, vorlageOrdner).catch(() => ({ ordner: [] as string[] }))).ordner : [];
  for (const [i, o] of ziele.entries()) {
    if (stand.halt) break;
    stand = { ...stand, prozent: Math.round((70 * i) / Math.max(1, ziele.length)), text: `Lese ${o}` };
    try {
      const l = await alle(z, o);
      ordner.push(o, ...l.ordner.map((x) => `${o}/${x}`));
      for (const d of l.dateien) dateien.push({ pfad: `${o}/${d.pfad}`, groesse: d.groesse, geaendert: d.geaendert, erstellt: d.erstellt });
      for (const [x, t] of Object.entries(l.ordnerzeit ?? {})) ordnerzeit[`${o}/${x}`] = t;
      if (l.abgeschnitten) fehlt.push(`${o} (mehr als 20.000 Dateien – nur zum Teil gelesen)`);
    } catch (e) { fehlt.push(`${o} (${(e as Error).message})`); }
    stand.dateien = dateien.length;
    await warte(PAUSE);
  }
  // Prüfsummen nur, wo die Größe gleich ist – 200 je Anfrage
  const summen = new Map<string, string>();
  const kandidaten = stand.halt ? [] : gleicheGroesse(dateien.filter((d) => mitzaehlen(d.pfad)), seit).flat();
  for (let i = 0; i < kandidaten.length && !stand.halt; i += 200) {
    stand = { ...stand, prozent: 70 + Math.round((28 * i) / kandidaten.length), text: `Vergleiche Inhalte (${i.toLocaleString('de')} von ${kandidaten.length.toLocaleString('de')})` };
    try {
      const r = (await (await dienst('/pruefsummen', { zugang: z, pfad: '', pfade: kandidaten.slice(i, i + 200).map((d) => d.pfad) }, 600000)).json()) as { summen: Record<string, string> };
      for (const [k, v] of Object.entries(r.summen)) summen.set(k, v);
    } catch (e) { fehlt.push(`Prüfsummen (${(e as Error).message})`); }
    await warte(PAUSE);
  }
  const angehalten = stand.halt;
  const a = angehalten ? auswerten({ dateien: [], ordner: [], summen: new Map(), projekte: [], vorlage: [] })
    : auswerten({ dateien, ordner, summen, vorlage, ordnerzeit, seit, eigene: [await ordnerInDerAblage(db)].filter((x): x is string => !!x), nurEiner: !!projekt, projekte: projekte.map((p) => ({ nummer: p.nummer ?? '', name: p.name, archiviert: p.status === 'archiviert', ordner: p.ordner ?? '' })) });
  const e: Ergebnis = { ...a, zeit: new Date().toISOString(), wer, bereich: projekt ? 'projekt' : 'alles', seit, ordner: ziele.length, dateien: dateien.length,
    bytes: dateien.reduce((s, d) => s + d.groesse, 0), dauer: Math.round((Date.now() - t0) / 1000), fehlt, angehalten };
  await setze(db, ERGEBNIS, e);
}

export function ablagepruefungRouten(app: FastifyInstance, db: Db, e: { nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const antwort = async () => ({ stand, ergebnis: await lies<Ergebnis | null>(db, ERGEBNIS, null), ok: await lies<string[]>(db, OK, []) });
  app.get('/api/ablagepruefung', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return antwort(); });
  app.post('/api/ablagepruefung/start', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (stand.laeuft) throw new Ablehnung('Die Untersuchung läuft schon');
    const b = (req.body ?? {}) as { projekt?: unknown; zeitraum?: unknown; ab?: unknown }, p = b.projekt;
    const seit = seitAus(b.zeitraum ?? 'alles', b.ab);
    if (seit === null) throw new Ablehnung('Bitte ein Datum wählen, ab dem untersucht werden soll');
    await zugang(db);   // Ablage nicht eingerichtet: gleich sagen, nicht erst im Hintergrund
    stand = { laeuft: true, start: new Date().toISOString(), prozent: 0, text: 'Beginne …', dateien: 0, fehler: '', halt: false };
    void durchfuehren(db, req.benutzer!.name ?? '', typeof p === 'string' && p ? p : null, seit)
      .then(() => { stand = { ...stand, laeuft: false, prozent: 100, text: '' }; }, (x: Error) => { stand = { ...stand, laeuft: false, fehler: x.message }; });
    return antwort();
  });
  app.post('/api/ablagepruefung/halt', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); if (stand.laeuft) stand.halt = true; return antwort(); });
  app.post('/api/ablagepruefung/ok', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { schluessel?: unknown; an?: unknown };
    if (typeof b.schluessel !== 'string' || !/^[a-z_]+:[0-9a-f]{16}$/.test(b.schluessel)) throw new Ablehnung('Unbekannter Fund');
    const ok = new Set(await lies<string[]>(db, OK, []));
    if (b.an) ok.add(b.schluessel); else ok.delete(b.schluessel);
    await setze(db, OK, [...ok]);
    return antwort();
  });
}
