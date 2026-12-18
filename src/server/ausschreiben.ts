// ausschreiben.de als Quelle (Entscheidungen 18.12.2026): Suche, Hersteller-Kataloge und ihr Baum, Text einzelner Positionen. Der Server
// fragt für die Person nach (die Seite erlaubt das dem Browser nicht von fremden Seiten aus); Kataloge und Bäume hält er einen Tag vor.
// Höchstens 100 Positionen je Übernahme – so viele gibt ausschreiben.de auch ohne Anmeldung zum Export frei.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Ablehnung } from './protokoll';
import { holen } from './wetter';
import { ausschreibenKennung, baumAusAusschreiben, guidMitStrichen, katalogeAusAz, positionAusAusschreiben, trefferAusSuche, type AdeKnoten } from '../module/ava/ausschreiben';

const DIENST = 'ausschreiben.de', TAG = 24 * 3600 * 1000, HOECHSTENS = 100;
const vorrat = new Map<string, { bis: number; wert: Promise<unknown> }>();
function gemerkt<T>(schluessel: string, laden: () => Promise<T>): Promise<T> {
  const v = vorrat.get(schluessel); if (v && v.bis > Date.now()) return v.wert as Promise<T>;
  const wert = laden(); vorrat.set(schluessel, { bis: Date.now() + TAG, wert }); wert.catch(() => vorrat.delete(schluessel));
  return wert;
}
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const position = async (guid: string) => {
  const p = positionAusAusschreiben(await holen<unknown>(`https://catalog.ausschreiben.de/api/v3/CatalogView/catalogItemGuid/${guid}/details`, DIENST));
  if (!p) throw new Ablehnung('ausschreiben.de liefert zu diesem Eintrag keinen Text');
  return p;
};

export function ausschreibenRouten(app: FastifyInstance, e: { nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // eine Position aus ihrem Link (Drag & Drop aus dem Katalogbaum der Seite)
  app.post('/api/netz/ausschreiben', { preHandler: e.nurAngemeldet }, async (req) => {
    const k = ausschreibenKennung(String((req.body as { url?: unknown } | undefined)?.url ?? ''));
    if (!k) throw new Ablehnung('Das ist kein Link auf eine Position von ausschreiben.de');
    return position(k);
  });
  // mehrere Positionen nach Kennung (Übernehmen aus der Kopierquelle), je vier gleichzeitig
  app.post('/api/netz/ausschreiben/positionen', { preHandler: e.nurAngemeldet }, async (req) => {
    const ids = [...new Set(((req.body as { ids?: unknown } | undefined)?.ids as unknown[] | undefined ?? []).map((x) => guidMitStrichen(String(x))))];
    if (!ids.length || ids.some((x) => !GUID.test(x))) throw new Ablehnung('Keine Positionen von ausschreiben.de gewählt');
    if (ids.length > HOECHSTENS) throw new Ablehnung(`Höchstens ${HOECHSTENS} Positionen von ausschreiben.de auf einmal`);
    const aus: Record<string, Awaited<ReturnType<typeof position>>> = {};
    for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(async (id) => { aus[id] = await position(id); }));
    return { positionen: aus };
  });
  app.get('/api/netz/ausschreiben/kataloge', { preHandler: e.nurAngemeldet }, async () =>
    ({ kataloge: await gemerkt('az', async () => katalogeAusAz(await holen<unknown>('https://catalog.ausschreiben.de/api/v3/CatalogsAz/az', DIENST))) }));
  app.get('/api/netz/ausschreiben/baum/:katalog', { preHandler: e.nurAngemeldet }, async (req) => {
    const k = String((req.params as { katalog: string }).katalog);
    if (!/^[a-z0-9_-]{1,80}$/i.test(k)) throw new Ablehnung('Diesen Katalog gibt es nicht');
    return { baum: await gemerkt<AdeKnoten[]>(`baum:${k}`, async () => baumAusAusschreiben(await holen<unknown>(`https://adeprod0sa.blob.core.windows.net/live-catalog-public/catalog/${k}/cache/tree_br.json`, DIENST))) };
  });
  app.get('/api/netz/ausschreiben/suche', { preHandler: e.nurAngemeldet }, async (req) => {
    const t = String((req.query as { text?: string }).text ?? '').replace(/[/\\?#]/g, ' ').trim().slice(0, 100);
    if (t.length < 3) return { treffer: [], gesamt: 0 };
    return trefferAusSuche(await holen<unknown>(`https://searchservice.ausschreiben.de/api/v3/Search/searchTerm/${encodeURIComponent(t)}/search?pageIndex=0&pageSize=60`, DIENST));
  });
}
