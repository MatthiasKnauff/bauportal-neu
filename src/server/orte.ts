// Orte → Koordinaten für den Filter „im Umkreis der Baustelle“ (kern/umkreis.ts). Hinaus zum Kartendienst geht nur „PLZ Ort“ –
// nach und nach im Hintergrund (höchstens einer je Sekunde, wie der Dienst es verlangt), gemerkt in kern_ort.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { ortSuchen } from './wetter';

const warteschlange = new Set<string>();
let laeuft = false;
async function abarbeiten(db: Db): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  try {
    for (const k of warteschlange) {
      warteschlange.delete(k);
      let p: { lat: number; lon: number } | null = null;
      try { p = await ortSuchen(`${k}, Deutschland`); } catch { /* nicht gefunden oder Dienst gestört: als unbekannt merken */ }
      await db.query('insert into kern_ort (schluessel, lat, lon) values ($1, $2, $3) on conflict (schluessel) do update set lat = excluded.lat, lon = excluded.lon, geholt = now()', [k, p?.lat ?? null, p?.lon ?? null]);
      await new Promise((r) => setTimeout(r, 1100));
    }
  } finally { laeuft = false; }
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
