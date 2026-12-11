// Zentraler Eingang: was online eingereicht wurde, für das Büro lesbar (module/post/online.ts) – je Person „gesehen“.
// Gelesen wird aus kern_partner_eingang (dort landet jede Tat einer Partner:in zuerst), nur für Projekte, die man sehen darf.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ONLINE_ARTEN, onlineEingaenge, type OnlineRoh } from '../module/post/online';
import { ADMIN_ROLLE } from '../kern/rechte';
import type { Db } from './db';
import { projektSichtbarSql } from './eingang';

export async function onlineLesen(db: Db, uid: string, wo: { projekt?: string; lv?: string }): Promise<ReturnType<typeof onlineEingaenge>> {
  const r = (await db.query(`select e.id, e.zeit, e.art, e.daten, f.projekt, coalesce(l.id, a.lv) as lv, f.name as von, f.kontakt, (g.benutzer is not null) as gesehen
    from kern_partner_eingang e join o_freigabe f on f.id = e.freigabe and not f.geloescht
    join o_projekt p on p.id = f.projekt and not p.geloescht
    -- der Link gehört zu einem Angebot (Bieter:in, später die beauftragte Firma) oder zum LV (Vergabevorschlag)
    left join o_angebot a on a.id::text = f.ziel and not a.geloescht left join o_lv l on l.id::text = f.ziel and not l.geloescht
    left join kern_online_gesehen g on g.eingang = e.id and g.benutzer = $1
    where e.verarbeitet is not null and e.fehler is null and e.art = any($2) and ($3::uuid is null or f.projekt = $3)
      and ${projektSichtbarSql('p', '$1', '$4')}
    order by e.zeit desc limit 500`, [uid, ONLINE_ARTEN, wo.projekt || null, ADMIN_ROLLE])).rows;
  const roh: OnlineRoh[] = r.map((x) => ({ id: String(x.id), zeit: new Date(x.zeit).toISOString(), art: String(x.art), daten: (x.daten ?? {}) as Record<string, unknown>, projekt: String(x.projekt),
    lv: x.lv ? String(x.lv) : null, von: String(x.von ?? ''), kontakt: x.kontakt ? String(x.kontakt) : null, gesehen: x.gesehen === true }));
  return onlineEingaenge(roh).filter((x) => !wo.lv || x.lv === wo.lv);
}

export function onlineEingangRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/online/eingang', { preHandler: e.nurAngemeldet }, async (req) => { const q = req.query as { projekt?: string; lv?: string };
    return { eingaenge: await onlineLesen(e.db, req.benutzer!.id, q) }; });
  // gesehen je Person (wie bei den Mails) – wer es abhakt, nimmt es niemand anderem weg
  app.post('/api/online/gesehen', { preHandler: e.nurAngemeldet }, async (req) => { const b = req.body as { ids?: string[]; gesehen?: boolean };
    const ids = (b.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(String(x)));
    if (!ids.length) return { ok: true };
    if (b.gesehen === false) await e.db.query('delete from kern_online_gesehen where benutzer = $1 and eingang = any($2::uuid[])', [req.benutzer!.id, ids]);
    else await e.db.query('insert into kern_online_gesehen (benutzer, eingang) select $1, x from unnest($2::uuid[]) x on conflict do nothing', [req.benutzer!.id, ids]);
    return { ok: true }; });
}
