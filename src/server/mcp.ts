// MCP-Server des Bauportals (02.01.2027, Auftrag von Matthias: „Richte für das Bauportal einen MCP-Server ein“): Claude liest über das
// Model Context Protocol im Bauportal – als Connector in claude.ai, in Claude Code oder in der Desktop-App. Adresse: <Bauportal>/mcp.
// Regeln (CLAUDE.md, „Datenschutz zuerst“ und „KI als eigene Schicht“):
//  · nur lesen – kein Werkzeug ändert etwas; das Bauportal läuft ohne diesen Zugang genauso
//  · mit den Rechten der Person, die zugestimmt hat (server/mcpzugang.ts) – es entscheidet wie überall die Datenbank
//  · Namen, Anschriften, Mailadressen, Telefon- und Kontonummern gehen als Nummern hinaus (kern/anonym.ts, dieselbe Liste wie am
//    KI-Ausgang); je Zugang trägt derselbe Name immer dieselbe Nummer, damit Claude Einträge wiedererkennt
//  · Personal und Arbeitszeiten (kiNurBuero) und Projekte mit „Keine externe KI“ gehen nie hinaus
//  · jede Abfrage steht im Protokoll des KI-Ausgangs (Verwaltung → KI)
// Was es zu lesen gibt, kommt aus den Beipackzetteln – ein neues Objekt braucht hier nichts.
import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { anonymisieren } from '../kern/anonym';
import { feldZeile } from '../kern/kigespraech';
import { KENNUNG, type Feld, type ObjektModell } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, spalte, tabelle, type Db } from './db';
import { bekannteNamen } from './ki';
import { MCP_PFAD, mcpAn, wegweiser, zugangVon, type McpZugang } from './mcpzugang';
import { Ablehnung } from './protokoll';

const FASSUNGEN = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SEITE = 50, HOECHSTENS = 200, TRENNER = '\n\u0001\n';
const SUCHBAR = new Set<Feld['art']>(['text', 'langtext', 'email', 'telefon', 'auswahl', 'schlagworte']);
/** Kennungen und Zeitangaben sind keine Namen – sie bleiben, wie sie sind (eine Kennung aus lauter Ziffern sähe sonst wie eine Telefonnummer aus). */
const OHNE_NAMEN = new Set<Feld['art']>(['verweis', 'baustein', 'datum', 'zeitpunkt']);
const lesbar = (f: Feld) => !f.verborgen;

interface Werkzeug { name: string; title: string; description: string; inputSchema: Record<string, unknown> }
const text = (beschreibung: string) => ({ type: 'string', description: beschreibung });
export const WERKZEUGE: Werkzeug[] = [
  { name: 'objekte', title: 'Was es im Bauportal gibt', description: 'Listet, was im Bauportal gelesen werden kann (Projekte, Adressen, Gebäudemodell, Leistungsverzeichnisse, Termine …): technischer Name, Titel und ob es zu einem Projekt gehört. Zuerst aufrufen.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'felder', title: 'Felder eines Objekts', description: 'Nennt die Felder eines Objekts mit Titel, Art und Auswahlwerten – vor „lesen“ aufrufen, um Felder und Filter zu kennen.',
    inputSchema: { type: 'object', properties: { objekt: text('technischer Name aus „objekte“, z. B. projekt') }, required: ['objekt'], additionalProperties: false } },
  { name: 'lesen', title: 'Einträge lesen', description: `Liest Einträge eines Objekts, höchstens ${HOECHSTENS} je Aufruf. Namen und Anschriften stehen als zwölfstellige Nummern in doppelten eckigen Klammern da; derselbe Name trägt immer dieselbe Nummer. Verweise sind Kennungen – mit „id“ am Ziel-Objekt nachlesen.`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['objekt'], properties: {
      objekt: text('technischer Name aus „objekte“'),
      id: text('Kennung eines einzelnen Eintrags – dann kommen alle seine Felder'),
      projekt: text('Kennung des Projekts (Pflicht beim Gebäudemodell und allem, was erst mit dem Projekt geladen wird)'),
      version: text('Kennung einer Version; ohne Angabe gilt die gültige Version des Projekts'),
      suche: text('Worte, die in den Textfeldern vorkommen müssen (im Klartext, z. B. der Name des Projekts)'),
      wo: { type: 'object', description: 'Feld → Wert, alle müssen genau stimmen (Verweise mit Kennung, ja/nein mit true/false)', additionalProperties: { type: ['string', 'number', 'boolean'] } },
      felder: { type: 'array', items: { type: 'string' }, description: 'nur diese Felder; ohne Angabe die der Liste' },
      ab: { type: 'integer', minimum: 0, description: 'so viele Einträge überspringen (weiterblättern)' },
      anzahl: { type: 'integer', minimum: 1, maximum: HOECHSTENS, description: `ab Werk ${SEITE}` },
    } } },
];

/** Was diese Person über MCP lesen darf: ihr Leserecht, ohne das, was nur die KI im Büro sieht. */
async function lesbare(db: Db, register: Modulregister, z: McpZugang): Promise<ObjektModell[]> {
  const namen = register.alleModelle.filter((m) => !m.kiNurBuero).map((m) => m.name);
  const darf = await alsBenutzer(db, z.wer, async (c) => (await c.query("select o, bp_darf(o, 'lesen', null) as d from unnest($1::text[]) as o", [namen])).rows as { o: string; d: boolean }[]);
  // ein Recht nur als Projektmitglied zeigt sich erst am Projekt – die Datenbank lässt dann ohnehin nur dessen Zeilen durch
  return register.alleModelle.filter((m) => !m.kiNurBuero && (m.projektFeld || darf.find((x) => x.o === m.name)?.d));
}

/** Ersetzt in allen Texten Namen und Anschriften – in einem Zug, damit derselbe Name überall dieselbe Nummer trägt. */
function ohneNamen(texte: string[], namen: string[], salz: string): { texte: string[]; ersetzt: number } {
  const feste = (klar: string) => String(BigInt(`0x${createHmac('sha256', salz).update(klar).digest('hex').slice(0, 15)}`) % 900000000000n + 100000000000n);
  const e = anonymisieren(texte.join(TRENNER), namen, feste);
  return { texte: e.text.split(TRENNER), ersetzt: e.karte.size };
}

async function lesen(db: Db, register: Modulregister, z: McpZugang, modelle: ObjektModell[], a: Record<string, unknown>): Promise<unknown> {
  const m = modelle.find((x) => x.name === a.objekt);
  if (!m) throw new Ablehnung(`Das Objekt „${String(a.objekt ?? '')}“ gibt es nicht, oder es darf hier nicht gelesen werden. Mit „objekte“ nachsehen.`);
  const feld = (n: string) => m.felder.find((f) => f.name === n && lesbar(f));
  const kennung = (w: unknown, was: string): string | undefined => { if (w == null || w === '') return undefined; if (typeof w !== 'string' || !KENNUNG.test(w)) throw new Ablehnung(`„${was}“ braucht eine Kennung`); return w; };
  const id = kennung(a.id, 'id'), projekt = kennung(a.projekt, 'projekt'), version = kennung(a.version, 'version');
  if (m.jeProjekt && !projekt && !id) throw new Ablehnung(`${m.titelMehrzahl} gibt es je Projekt – bitte „projekt“ angeben`);
  const wo = (a.wo && typeof a.wo === 'object' ? a.wo : {}) as Record<string, unknown>;
  const gewuenscht = Array.isArray(a.felder) ? a.felder.map(String) : [];
  const fremd = [...Object.keys(wo), ...gewuenscht].filter((n) => !feld(n));
  if (fremd.length) throw new Ablehnung(`${m.name} hat kein Feld ${fremd.map((n) => `„${n}“`).join(', ')}. Mit „felder“ nachsehen.`);
  const zeigen = id ? m.felder.filter(lesbar) : gewuenscht.length ? gewuenscht.map((n) => feld(n)!) : m.felder.filter((f) => lesbar(f) && (f.inListe || f.name === m.anzeigeFeld || f.name === m.projektFeld));
  const anzahl = Math.min(HOECHSTENS, Math.max(1, Math.trunc(Number(a.anzahl)) || SEITE)), ab = Math.max(0, Math.trunc(Number(a.ab)) || 0);

  const werte: unknown[] = [], p = (w: unknown) => { werte.push(w); return `$${werte.length}`; };
  const wenn = ['not t.geloescht'];
  const pf = m.projektFeld ? `t.${spalte(m.projektFeld)}` : '';
  // „Keine externe KI“ am Projekt: Es kommt nicht vor – weder selbst noch mit dem, was zu ihm gehört oder auf es zeigt
  const gesperrt = "(select x.id::text from o_projekt x where x.ki_extern_aus = true)";
  if (pf) wenn.push(`(${pf} is null or ${pf}::text not in ${gesperrt})`);
  for (const f of m.felder) if (f.ziel === 'projekt' && f.name !== m.projektFeld)
    wenn.push(`not exists (select 1 from unnest(string_to_array(coalesce(t.${spalte(f.name)}::text, ''), ',')) as v where v in ${gesperrt})`);
  if (id) wenn.push(`t.id = ${p(id)}`);
  if (projekt && pf) wenn.push(`${pf}::text = ${p(projekt)}`);
  if (m.versionsBereich && !id) {
    if (version) wenn.push(`t.version::text = ${p(version)}`);
    else wenn.push(`t.version::text in (select v.id::text from o_version v where v.gueltig and not v.geloescht and v.bereich = ${p(m.versionsBereich)})`);
  }
  for (const [n, w] of Object.entries(wo)) {
    const f = feld(n)!;
    if (w === '' || w == null) wenn.push(`(t.${spalte(n)} is null or t.${spalte(n)}::text in ('', 'false'))`);
    else if (f.art === 'ja_nein') wenn.push(`coalesce(t.${spalte(n)}, false) = ${p(w === true || /^(ja|true|1)$/i.test(String(w)))}`);
    else wenn.push(`t.${spalte(n)}::text = ${p(String(w))}`);
  }
  const worte = typeof a.suche === 'string' ? a.suche.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8) : [];
  if (worte.length) {
    const heu = m.felder.filter((f) => lesbar(f) && SUCHBAR.has(f.art)).map((f) => `coalesce(t.${spalte(f.name)}::text, '')`).join(" || ' ' || ") || "''";
    for (const w of worte) wenn.push(`position(${p(w)} in lower(${heu})) > 0`);
  }
  const sf = m.sortierFeld ?? m.anzeigeFeld;
  const sql = `from ${tabelle(m.name)} t where ${wenn.join(' and ')}`;
  const { zeilen, gesamt } = await alsBenutzer(db, z.wer, async (c) => ({
    gesamt: (await c.query(`select count(*)::int as n ${sql}`, werte)).rows[0].n as number,
    zeilen: (await c.query(`select t.* ${sql} order by t.${spalte(sf)} nulls last, t.id limit ${anzahl} offset ${ab}`, werte)).rows as Record<string, unknown>[],
  }));

  // Texte sammeln, in einem Zug ohne Namen schreiben und wieder einsetzen
  const texte: string[] = [], stellen: { zeile: Record<string, unknown>; feld: string }[] = [];
  const eintraege = zeilen.map((r) => {
    const aus: Record<string, unknown> = { id: r.id };
    for (const f of zeigen) {
      const w = r[f.name];
      if (w == null || w === '' || w === false) continue;
      if (typeof w === 'string' && !OHNE_NAMEN.has(f.art) && !KENNUNG.test(w)) { texte.push(w); stellen.push({ zeile: aus, feld: f.name }); aus[f.name] = ''; }
      else aus[f.name] = w instanceof Date ? w.toISOString() : w;
    }
    return aus;
  });
  const e = ohneNamen(texte, texte.length ? await bekannteNamen(db) : [], z.salz);
  stellen.forEach((s, i) => { s.zeile[s.feld] = e.texte[i]; });
  return { ergebnis: { objekt: m.name, titel: m.titelMehrzahl, gesamt, ab, ...(ab + eintraege.length < gesamt ? { weiter_ab: ab + eintraege.length } : {}), eintraege }, ersetzt: e.ersetzt };
}

/** Ein Werkzeug ausführen – die Antwort als Text (JSON), dazu wie viele Namen ersetzt wurden. */
export async function werkzeug(db: Db, register: Modulregister, z: McpZugang, name: string, a: Record<string, unknown>): Promise<{ text: string; ersetzt: number }> {
  const modelle = await lesbare(db, register, z);
  if (name === 'objekte') return { ersetzt: 0, text: JSON.stringify({
    hinweis: 'Nur lesen. Namen und Anschriften stehen als Nummern da ([[123456789012]]) – so wiedergeben, nicht raten. Kennungen (UUID) sind Verweise.',
    objekte: modelle.map((m) => ({ objekt: m.name, titel: m.titelMehrzahl, ...(m.projektFeld && m.projektFeld !== 'id' ? { je_projekt: true } : {}), ...(m.jeProjekt ? { projekt_pflicht: true } : {}), ...(m.versionsBereich ? { je_version: true } : {}) })) }) };
  if (name === 'felder') {
    const m = modelle.find((x) => x.name === a.objekt);
    if (!m) throw new Ablehnung(`Das Objekt „${String(a.objekt ?? '')}“ gibt es nicht, oder es darf hier nicht gelesen werden. Mit „objekte“ nachsehen.`);
    const titel = (o: string) => register.alleModelle.find((x) => x.name === o)?.titelMehrzahl ?? o;
    return { ersetzt: 0, text: [`${m.name}: ${m.titelMehrzahl}. Benannt nach dem Feld ${m.anzeigeFeld}.${m.projektFeld && m.projektFeld !== 'id' ? ` Gehört zu einem Projekt (Feld ${m.projektFeld}).` : ''}${m.versionsBereich ? ' Gehört zu einer Version (Feld version).' : ''}`,
      ...m.felder.filter(lesbar).map((f) => feldZeile(f, titel).replace(/, nur zu lesen$/, ''))].join('\n') };
  }
  if (name === 'lesen') { const r = await lesen(db, register, z, modelle, a) as { ergebnis: unknown; ersetzt: number }; return { text: JSON.stringify(r.ergebnis), ersetzt: r.ersetzt }; }
  throw new Ablehnung(`Das Werkzeug „${name}“ gibt es nicht`);
}

interface Nachricht { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
export function mcpRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; version: string }): void {
  const { db, register } = e;
  const merke = (z: McpZugang, aufgabe: string, zeichen: number, ersetzt: number, fehler: string | null) => db.query(
    "insert into kern_ki_ausgang (benutzer_id, benutzer_name, anbindung, art, modell, aufgabe, extern, zeichen, ersetzt, fehler) values ($1, $2, 'Claude über MCP', 'mcp', '', $3, true, $4, $5, $6)",
    [z.wer.id, z.wer.name, `mcp: ${aufgabe}`.slice(0, 80), zeichen, ersetzt, fehler]);

  async function antwort(z: McpZugang, n: Nachricht): Promise<Record<string, unknown> | null> {
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: n.id, result }), fehler = (code: number, message: string) => ({ jsonrpc: '2.0', id: n.id ?? null, error: { code, message } });
    if (n.jsonrpc !== '2.0' || typeof n.method !== 'string') return fehler(-32600, 'Keine gültige Anfrage');
    if (n.id === undefined) return null;   // Mitteilung (z. B. notifications/initialized): keine Antwort
    const p = n.params ?? {};
    switch (n.method) {
      case 'initialize': return ok({ protocolVersion: FASSUNGEN.includes(String(p.protocolVersion)) ? p.protocolVersion : FASSUNGEN[0], capabilities: { tools: {} },
        serverInfo: { name: 'bauportal', title: 'Bauportal', version: e.version },
        instructions: 'Bauportal eines Architekturbüros – nur lesen. Mit „objekte“ beginnen, dann „felder“, dann „lesen“. Namen und Anschriften stehen als Nummern in doppelten eckigen Klammern; unverändert wiedergeben und keine erfinden.' });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: WERKZEUGE.map((w) => ({ ...w, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } })) });
      case 'tools/call': {
        const name = String(p.name ?? '');
        try {
          const r = await werkzeug(db, register, z, name, (p.arguments ?? {}) as Record<string, unknown>);
          await merke(z, name, r.text.length, r.ersetzt, null);
          return ok({ content: [{ type: 'text', text: r.text }], isError: false });
        } catch (err) {
          if (!(err instanceof Ablehnung)) { app.log.error(err); await merke(z, name, 0, 0, (err as Error).message.slice(0, 300)); }
          // auch die Meldung nennt nichts aus dem Bestand – nur, was Claude selbst geschickt hat
          return ok({ content: [{ type: 'text', text: err instanceof Ablehnung ? err.message : 'Auf dem Server ist ein Fehler aufgetreten' }], isError: true });
        }
      }
      default: return fehler(-32601, `Unbekannt: ${n.method}`);
    }
  }

  app.post(MCP_PFAD, { bodyLimit: 256 * 1024 }, async (req, reply) => {
    const z = await zugangVon(db, req.headers.authorization);
    if (!z) return reply.code(401).header('www-authenticate', wegweiser(req)).send({ fehler: 'Bitte anmelden' });
    if (!(await mcpAn(db))) return reply.code(403).send({ fehler: 'Der Zugang für Claude ist im Bauportal ausgeschaltet (Verwaltung → Büro)' });
    const viele = Array.isArray(req.body), aus: Record<string, unknown>[] = [];
    for (const n of (viele ? req.body : [req.body]) as Nachricht[]) { const r = await antwort(z, n && typeof n === 'object' ? n : {}); if (r) aus.push(r); }
    if (!aus.length) return reply.code(202).send();
    return reply.header('cache-control', 'no-store').send(viele ? aus : aus[0]);
  });
  // kein Strom vom Server aus, keine Sitzung: jede Anfrage steht für sich
  for (const m of ['GET', 'DELETE'] as const) app.route({ method: m, url: MCP_PFAD, handler: async (_req, reply) => reply.code(405).header('allow', 'POST').send({ fehler: 'Nur POST' }) });
}
