// Orte → Koordinaten für den Filter „im Umkreis der Baustelle“ (kern/umkreis.ts). Hinaus zum Kartendienst geht nur „PLZ Ort“ –
// nach und nach im Hintergrund (höchstens einer je Sekunde, wie der Dienst es verlangt), gemerkt in kern_ort – auch, dass er einen Ort
// nicht kennt. Eine Störung des Dienstes wird nicht gemerkt: Der Ort wird beim nächsten Mal wieder gefragt.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { NichtGefunden, ortSuchen } from './wetter';

export interface Lage { lat: number; lon: number; land: string }
let frei = 0;   // ab wann der Dienst wieder gefragt werden darf
/** Lage und Bundesland zu einem Ort oder einer Anschrift – einmal gesucht und gemerkt (kern_ort). Null: Der Dienst kennt den Ort nicht. Ist er gestört, wirft es. */
export async function lageZu(db: Db, schluessel: string, suche = schluessel): Promise<Lage | null> {
  const da = (await db.query('select lat, lon, land from kern_ort where schluessel = $1', [schluessel])).rows[0] as { lat: number | null; lon: number | null; land: string | null } | undefined;
  if (da && da.lat == null) return null;
  if (da && da.land != null) return { lat: Number(da.lat), lon: Number(da.lon), land: da.land };   // ohne Land: gemerkt, bevor es mitgeführt wurde
  const warten = frei - Date.now(); frei = Math.max(frei, Date.now()) + 1100;
  if (warten > 0) await new Promise((r) => setTimeout(r, warten));
  const o = await ortSuchen(suche, true).catch((x: unknown) => { if (x instanceof NichtGefunden) return null; throw x; });
  await db.query('insert into kern_ort (schluessel, lat, lon, land) values ($1, $2, $3, $4) on conflict (schluessel) do update set lat = excluded.lat, lon = excluded.lon, land = excluded.land, geholt = now()', [schluessel, o?.lat ?? null, o?.lon ?? null, o?.land ?? null]);
  return o;
}

const warteschlange = new Set<string>();
let laeuft = false;
async function abarbeiten(db: Db): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  try {
    for (const k of warteschlange) {
      await lageZu(db, k, `${k}, Deutschland`);
      warteschlange.delete(k);
    }
  } finally { laeuft = false; warteschlange.clear(); }   // gestört: Was offen ist, fragt das Gerät von selbst noch einmal
}

export function orteRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  /** Koordinaten zu Orten: bekannte sofort, unbekannte kommen in die Warteschlange („wartend“ – später noch einmal fragen). */
  app.post('/api/orte', { preHandler: e.nurAngemeldet }, async (req) => {
    const orte = [...new Set(((req.body ?? {}) as { orte?: unknown }).orte instanceof Array ? ((req.body as { orte: unknown[] }).orte).map((x) => String(x ?? '').trim().slice(0, 120)).filter(Boolean) : [])].slice(0, 5000);
    const da = new Map<string, { lat: number | null; lon: number | null }>((await e.db.query('select schluessel, lat, lon from kern_ort where schluessel = any($1)', [orte])).rows.map((z) => [z.schluessel as string, z]));
    for (const k of orte) if (!da.has(k)) warteschlange.add(k);
    if (warteschlange.size) void abarbeiten(e.db).catch((err) => console.error('Orte:', err));
    return { orte: Object.fromEntries([...da].map(([k, z]) => [k, z.lat == null ? null : [z.lat, z.lon]])), wartend: orte.filter((k) => !da.has(k)).length };
  });
}
