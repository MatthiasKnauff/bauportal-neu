// Benutzer aus Microsoft 365 holen (wie bisher, Verwaltung → Benutzer): die Konten des Büros aus Microsoft 365 lesen und auf Wunsch als
// Benutzer:innen übernehmen (angelegt wird im Browser, als Befehle wie jede Änderung). Gelesen wird mit der App des Büros (dieselbe wie
// fürs Postfach) als Anwendung – dafür braucht sie in Entra die Anwendungsberechtigung „User.Read.All“ mit Zustimmung des Administrators.
// Nur Administrator:innen. Kennwörter kommen nie aus Microsoft: die Übernommenen bekommen wie alle ein Startkennwort.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';
import { werteAus } from './druck';
import { app as m365App, tokenHolen } from './postfach';
import { Ablehnung } from './protokoll';

export interface M365Konto { id: string; name: string; email: string; anmeldename: string; titel: string; aktiv: boolean; da: string | null }

/** Anmeldename aus dem Microsoft-Konto: der Teil vor dem @, klein (so meldet man sich auch bei Microsoft an). */
export const anmeldenameAus = (upn: string): string => upn.split('@')[0]!.toLowerCase().replace(/[^a-z0-9._-]+/g, '');

/** Die Konten aus Microsoft 365 (ohne Gäste und Räume), mit der Kennung der Benutzer:in, die es schon gibt (gleiche E-Mail oder Anmeldename). */
export function konten(roh: { id: string; displayName?: string | null; mail?: string | null; userPrincipalName?: string | null; jobTitle?: string | null; accountEnabled?: boolean | null; userType?: string | null }[],
  vorhanden: { id: string; email: string; anmeldename: string }[]): M365Konto[] {
  const nachMail = new Map(vorhanden.filter((b) => b.email).map((b) => [b.email.toLowerCase(), b.id])), nachName = new Map(vorhanden.map((b) => [b.anmeldename.toLowerCase(), b.id]));
  return roh.filter((u) => u.userType !== 'Guest' && !!u.userPrincipalName && !/#EXT#/i.test(String(u.userPrincipalName)))
    .map((u) => { const email = String(u.mail || u.userPrincipalName || '').toLowerCase(), anmeldename = anmeldenameAus(String(u.userPrincipalName));
      return { id: u.id, name: String(u.displayName || anmeldename), email, anmeldename, titel: String(u.jobTitle ?? ''), aktiv: u.accountEnabled !== false,
        da: nachMail.get(email) ?? nachName.get(anmeldename) ?? null }; })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export async function m365Konten(db: Db, register: Modulregister, holen: typeof fetch = fetch): Promise<M365Konto[]> {
  const buero = werteAus(register.modell('mailserver')!, (await db.query('select * from o_mailserver where id = $1', [MAILSERVER_ID])).rows[0] ?? {});
  const t = await tokenHolen(await m365App(db, buero), { grant_type: 'client_credentials', scope: 'https://graph.microsoft.com/.default' }, holen);
  const roh: Parameters<typeof konten>[0] = [];
  let url: string | undefined = 'https://graph.microsoft.com/v1.0/users?$select=id,displayName,mail,userPrincipalName,jobTitle,accountEnabled,userType&$top=999';
  for (let seite = 0; url && seite < 20; seite++) {
    const r = await holen(url, { headers: { authorization: `Bearer ${t.access_token}` } });
    const j = await r.json().catch(() => ({})) as { value?: typeof roh; '@odata.nextLink'?: string; error?: { code?: string; message?: string } };
    if (r.status === 403) throw new Ablehnung('Microsoft 365 gibt die Benutzer nicht heraus – die App des Büros braucht in Entra die Anwendungsberechtigung „User.Read.All“ (mit Zustimmung des Administrators)');
    if (!r.ok) throw new Ablehnung(`Microsoft 365 antwortet nicht wie erwartet: ${j.error?.message ?? r.status}`);
    roh.push(...(j.value ?? []));
    url = j['@odata.nextLink'];
  }
  const vorhanden = (await db.query("select id, coalesce(email, '') as email, anmeldename from o_benutzer where not geloescht")).rows as { id: string; email: string; anmeldename: string }[];
  return konten(roh, vorhanden);
}

export function m365BenutzerRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/benutzer/m365', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    if (!req.benutzer!.admin) return reply.code(403).send({ fehler: 'Das dürfen nur Administrator:innen' });
    return { konten: await m365Konten(e.db, e.register) };
  });
}
