// PDF-Editor (Wunsch 03.12.2026): Pläne aus dem Bauportal im PDF-Editor für Windows kommentieren – wahlweise dort oder auf der Webseite.
//  – Der Knopf „Im PDF-Editor öffnen“ holt hier einen Schlüssel für genau diese Datei und diese Person (wie Office: signiert, gilt
//    einen Arbeitstag, als Parameter ?t= – für einen Pfadteil ist er zu lang) und öffnet den Link pdfeditor://open?u=<Adresse>. Der Editor sieht nie die Sitzung oder Zugangsdaten.
//  – Unter der Adresse liegen Plan, Striche und Bilder – gleiche Form wie im Partnerportal (/partner/:s/editor/:i), so kann der
//    Editor beide gleich behandeln. Striche legt der Editor als die Person an (Rechte der Datenbank), löschen nur eigene.
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { dateiZiel, strichVonAussen } from '../kern/skizze';
import { istKennung } from '../kern/modell';
import type { Benutzer } from './anmeldung';
import { editorBenutzer, editorTrennen, editorVerbinden, istAktiv } from './anmeldung';
import { geraeteRecht } from './handy';
import { alsBenutzer } from './db';
import { Dienstfehler, dateipfad, dienst, meldeDienstfehler, originalLesen, ordnerListe, ortVon, projektordnerVon, sauber, type Eintrag } from './ablage';
import { ohnePlaene, ordnen, planEinstellung, type Datei as PlanDatei } from '../module/dateien/planname';
import { PLAN_EINSTELLUNG_ID } from '../module/dateien/beipackzettel';
import { werteAus } from './druck';
import { Ablehnung } from './protokoll';
import { geprueft, signieren } from './signatur';
import { befehlAusfuehren } from './protokoll';
import { stricheAuf } from './skizzen';
import { einladen } from './skizze';
import type { Db } from './db';

const DAUER = 10 * 3600;   // Sekunden, die ein Schlüssel gilt (ein Arbeitstag, wie Office)
const ZWECK = 'pdfeditor.schluessel';
const PFAD = '/pdfeditor';
/** offene Verbindungen (nur im Speicher, 5 Minuten): Code → Prüfzahl, und nach dem Bestätigen der Schlüssel */
const VERBINDEN = new Map<string, { bis: number; pruefzahl: string; name: string; ip: string; token?: string; wer?: string }>();

interface Schluessel { u: string; n: string; p: string; f: string; e: number; s: string }

export function pdfeditorRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nachBefehlen: () => void; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db, register } = e;
  const herkunft = (req: FastifyRequest) => `${req.protocol}://${req.host}`;
  const nicht = (reply: FastifyReply) => reply.code(404).send({ fehler: 'Dieser Link gilt nicht (mehr) – bitte im Bauportal neu öffnen' });

  /** Adresse eines Plans für den Editor: Schlüssel nur für diese Datei und diese Person (Knopf im Bauportal und verbundener Editor) */
  const planAdresse = async (req: FastifyRequest, wer: Benutzer, projekt: unknown, pfadRoh: unknown) => {
    const pfad = dateipfad(pfadRoh);
    if (!/\.pdf$/i.test(pfad) || !istKennung(projekt)) throw new Dienstfehler('Nur PDF-Dateien eines Projekts lassen sich im PDF-Editor öffnen', 415);
    await projektordnerVon(db, wer, projekt);   // darf das Projekt sehen (sonst Fehler)
    const d: Schluessel = { u: wer.id, n: wer.name, p: String(projekt), f: pfad, e: Math.floor(Date.now() / 1000) + DAUER, s: randomBytes(6).toString('hex') };
    return `${herkunft(req)}${PFAD}?t=${encodeURIComponent(await signieren(db, ZWECK, d))}`;
  };
  // Schlüssel und Link für den Editor (GET ändert nichts)
  app.get('/api/pdfeditor/oeffnen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string };
    try { return { link: `pdfeditor://open?u=${encodeURIComponent(await planAdresse(req, req.benutzer as Benutzer, q.projekt, q.pfad))}` }; }
    catch (err) { return meldeDienstfehler(reply, err); }
  });

  // ---------- Verbundener Editor (Wunsch 04.12.2026): anmelden, Projekt wählen, Dateien sehen, Einladungen zum Skizzieren ----------
  // Verbinden wie ein Gerät: Der Editor holt einen Vorgang und öffnet /?pdfeditor=<code> im Browser; dort bestätigt die angemeldete
  // Person (Zwei-Faktor gilt mit). Beide Seiten zeigen dieselbe Prüfzahl – so kann niemand einen fremden Link unterschieben.
  // Der Schlüssel des Editors (kern_pdfeditor) erlaubt nur die Wege unter /pdfeditor/konto, nicht die übrige Schnittstelle.
  app.post(`${PFAD}/verbinden`, async (req) => {
    for (const [k, v] of VERBINDEN) if (v.bis < Date.now()) VERBINDEN.delete(k);
    const code = randomBytes(24).toString('base64url');
    const pruefzahl = String(100000 + (randomBytes(4).readUInt32BE() % 900000));
    const name = String((req.body as { name?: unknown } | null)?.name ?? 'PDF-Editor').slice(0, 80) || 'PDF-Editor';
    VERBINDEN.set(code, { bis: Date.now() + 5 * 60_000, pruefzahl, name, ip: req.ip });
    return { code, pruefzahl, adresse: `${herkunft(req)}/?pdfeditor=${code}` };
  });
  // Editor fragt nach, ob bestätigt wurde – der Schlüssel kommt genau einmal
  app.get(`${PFAD}/verbinden/:code`, async (req, reply) => {
    const code = (req.params as { code: string }).code, v = VERBINDEN.get(code);
    if (!v || v.bis < Date.now()) return reply.code(404).send({ fehler: 'Die Verbindung ist abgelaufen – bitte im PDF-Editor neu verbinden' });
    if (!v.token) return reply.header('cache-control', 'no-store').send({ fertig: false });
    VERBINDEN.delete(code);
    return reply.header('cache-control', 'no-store').send({ fertig: true, token: v.token, wer: v.wer });
  });
  // im Browser: was bestätigt wird (Prüfzahl, Gerät) und das Bestätigen selbst
  app.get('/api/pdfeditor/verbinden/:code', { preHandler: e.nurAngemeldet }, async (req) => {
    const v = VERBINDEN.get((req.params as { code: string }).code);
    if (!v || v.bis < Date.now() || v.token) throw new Ablehnung('Dieser Link ist abgelaufen – bitte im PDF-Editor neu auf „Verbinden“ klicken');
    return { pruefzahl: v.pruefzahl, name: v.name, ip: v.ip };
  });
  app.post('/api/pdfeditor/verbinden/:code', { preHandler: e.nurAngemeldet }, async (req) => {
    const v = VERBINDEN.get((req.params as { code: string }).code), wer = req.benutzer as Benutzer;
    if (!v || v.bis < Date.now() || v.token) throw new Ablehnung('Dieser Link ist abgelaufen – bitte im PDF-Editor neu auf „Verbinden“ klicken');
    v.token = await editorVerbinden(db, wer.id, v.name);
    v.wer = wer.name;
    return { ok: true };
  });

  /** Person hinter dem Schlüssel des Editors (Kopf „Authorization: Bearer …“) */
  const nurEditor = async (req: FastifyRequest, reply: FastifyReply) => {
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
    const b = await editorBenutzer(db, m?.[1]);
    if (!b) return reply.code(401).send({ fehler: 'Der PDF-Editor ist nicht (mehr) mit dem Bauportal verbunden – bitte neu verbinden' });
    req.benutzer = b;
  };
  app.get(`${PFAD}/konto`, { preHandler: nurEditor }, async (req) => ({ wer: req.benutzer!.name }));
  app.delete(`${PFAD}/konto`, async (req) => {
    const m = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
    if (m) await editorTrennen(db, m[1]!);
    return { ok: true };
  });
  // Projekte, die die Person sehen darf (das entscheidet die Datenbank) – aktive zuerst
  app.get(`${PFAD}/konto/projekte`, { preHandler: nurEditor }, async (req) => {
    const z = await alsBenutzer(db, req.benutzer!, async (c) => (await c.query("select id, nummer, name, status from o_projekt where not geloescht order by (status = 'archiviert'), nummer desc nulls last, name")).rows);
    return { projekte: z.map((p) => ({ id: String(p.id), nummer: String(p.nummer ?? ''), name: String(p.name ?? ''), archiviert: p.status === 'archiviert' })) };
  });
  // Inhalt eines Ordners im Projektordner (wie „Dateien“ im Bauportal)
  app.get(`${PFAD}/konto/liste`, { preHandler: nurEditor }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string };
    try {
      if (!istKennung(q.projekt)) throw new Dienstfehler('Projekt fehlt', 400);
      const o = await ortVon(db, req.benutzer!, q.projekt);
      const unter = q.pfad ? dateipfad(q.pfad) : '';
      const r = (await (await dienst('/liste', { zugang: o.zugang, pfad: sauber(o.ordner, unter) })).json()) as { eintraege: Eintrag[] };
      return { eintraege: r.eintraege.filter((x) => !x.name.startsWith('.')).map(({ name, ordner, groesse, geaendert }) => ({ name, ordner, groesse, geaendert })) };
    } catch (err) { return meldeDienstfehler(reply, err); }
  });
  // Pläne des Projekts wie in „Dateien & Pläne → Pläne“ (gleicher Baustein ordnen, gleiche Einstellungen und Ordner ohne Pläne):
  // je Plan der neueste Stand mit PDF, dazu die älteren Stände (Wunsch 04.12.2026: im Editor zuerst die neuesten Planstände)
  app.get(`${PFAD}/konto/plaene`, { preHandler: nurEditor }, async (req, reply) => {
    const q = req.query as { projekt?: string };
    try {
      if (!istKennung(q.projekt)) throw new Dienstfehler('Projekt fehlt', 400);
      const o = await ortVon(db, req.benutzer!, q.projekt);
      const daten = (await ordnerListe(db, o.ordner)) as { dateien?: PlanDatei[] };
      const [einst, gewerke, pp] = await alsBenutzer(db, req.benutzer!, async (c) => [
        (await c.query('select * from o_plan_einstellung where id = $1 and not geloescht', [PLAN_EINSTELLUNG_ID])).rows[0],
        (await c.query('select plan, gewerk from o_plan_gewerk where projekt = $1 and not geloescht', [q.projekt])).rows,
        (await c.query('select * from o_plan_projekt where projekt = $1 and not geloescht', [q.projekt])).rows[0],
      ] as const);
      const E = planEinstellung(einst ? werteAus(register.modell('plan_einstellung')!, einst) : undefined);
      const w = pp ? werteAus(register.modell('plan_projekt')!, pp) : {};
      const aus = String(w.aus ?? '').split('\n').filter(Boolean);
      const plaene = ordnen((daten.dateien ?? []).filter((d) => !ohnePlaene(d.pfad, w.aus_eigen === true, aus)), E,
        Object.fromEntries(gewerke.map((z) => [String(z.plan), String(z.gewerk ?? '')])));
      return { plaene: plaene.filter((p) => !p.frei).map((p) => ({ nr: p.nr, titel: p.titel, gewerk: p.gewerk,
        staende: p.staende.filter((s) => s.pdf).map((s) => ({ index: s.index, pfad: s.pdf!.pfad, geaendert: s.pdf!.geaendert })) })).filter((p) => p.staende.length) };
    } catch (err) { return meldeDienstfehler(reply, err); }
  });
  // Plan öffnen: dieselbe Adresse wie beim Knopf im Bauportal
  app.post(`${PFAD}/konto/oeffnen`, { preHandler: nurEditor }, async (req, reply) => {
    const b = (req.body ?? {}) as { projekt?: unknown; pfad?: unknown };
    try { return { adresse: await planAdresse(req, req.benutzer!, b.projekt, b.pfad) }; }
    catch (err) { return meldeDienstfehler(reply, err); }
  });
  // offene Einladungen zum Skizzieren auf Dateien (für das Hinweisfenster im Editor)
  app.get(`${PFAD}/konto/einladungen`, { preHandler: nurEditor }, async (req) => {
    const z = (await db.query(`select e.id, e.ziel, e.projekt, e.name, e.zeit, coalesce(b.name, '') as von from o_skizze_einladung e left join o_benutzer b on b.id = e.von
      where e.an = $1 and not e.geloescht and e.erledigt is not true and e.ziel like 'datei:%' and e.projekt is not null order by e.zeit desc limit 20`, [req.benutzer!.id])).rows;
    return { einladungen: z.map((x) => ({ id: String(x.id), projekt: String(x.projekt), pfad: String(x.ziel).slice('datei:'.length), name: String(x.name ?? ''), von: String(x.von), zeit: String(x.zeit ?? '') })) };
  });
  app.post(`${PFAD}/konto/einladungen/:id/erledigt`, { preHandler: nurEditor }, async (req) => {
    const id = (req.params as { id: string }).id;
    if (!istKennung(id)) throw new Ablehnung('Einladung fehlt');
    await befehlAusfuehren(db, register, req.benutzer!, { id: randomUUID(), herkunft: 'pdfeditor', objekt: 'skizze_einladung', art: 'aendern', objektId: id, werte: { erledigt: true } });
    e.nachBefehlen();
    return { ok: true };
  });

  // verbundene Editoren einer Person: unter Mein Konto und an der Karte der Person in der Verwaltung (Trennen)
  app.get('/api/pdfeditor/geraete', { preHandler: e.nurAngemeldet }, async (req) => {
    const wer = String((req.query as { benutzer?: string }).benutzer ?? req.benutzer!.id);
    await geraeteRecht(db, req.benutzer!, wer);
    return (await db.query('select id, name, angelegt, zuletzt from kern_pdfeditor where benutzer_id = $1 order by angelegt', [wer])).rows
      .map((z) => ({ id: String(z.id), name: String(z.name), angelegt: (z.angelegt as Date).toISOString(), zuletzt: (z.zuletzt as Date).toISOString() }));
  });
  app.post('/api/pdfeditor/geraet/trennen', { preHandler: e.nurAngemeldet }, async (req) => {
    const id = String((req.body as { id?: unknown } | null)?.id ?? '');
    const z = (await db.query('select benutzer_id from kern_pdfeditor where id = $1', [istKennung(id) ? id : null])).rows[0];
    if (!z) throw new Ablehnung('Diese Verbindung gibt es nicht');
    await geraeteRecht(db, req.benutzer!, String(z.benutzer_id));
    await db.query('delete from kern_pdfeditor where id = $1', [id]);
    return { ok: true };
  });

  /** Der Schlüssel im Pfad – nur, solange er gilt und die Person aktiv ist. */
  const schluessel = async (req: FastifyRequest): Promise<Schluessel | null> => {
    const d = await geprueft<Schluessel>(db, ZWECK, String((req.query as { t?: string }).t ?? ''));
    return d && d.e * 1000 > Date.now() && (await istAktiv(db, d.u)) ? d : null;
  };
  const ziel = (d: Schluessel) => dateiZiel(d.f);
  const name = (d: Schluessel) => d.f.split('/').pop() ?? 'Plan.pdf';

  app.get(PFAD, async (req, reply) => {
    const d = await schluessel(req), t = `?t=${encodeURIComponent(String((req.query as { t?: string }).t))}`;
    if (!d) return nicht(reply);
    return reply.header('cache-control', 'no-store').send({ name: name(d), wer: d.n, pdf: `${PFAD}/datei${t}`, striche: `${PFAD}/striche${t}`, bild: `${PFAD}/bild${t}`,
      kollegen: `${PFAD}/kollegen${t}`, einladen: `${PFAD}/einladen${t}` });
  });
  app.get(`${PFAD}/datei`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    try {
      const p = (await db.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [d.p])).rows[0];
      const strom = await originalLesen(db, { projekt: d.p, projektdaten: p, ort: 'ablage', pfad: d.f });
      return reply.header('content-type', 'application/pdf').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(strom);
    } catch (err) { return meldeDienstfehler(reply, err); }
  });
  app.get(`${PFAD}/striche`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    return reply.header('cache-control', 'no-store').send({ name: name(d), wer: d.n, striche: await stricheAuf(db, register, d.p, ziel(d), (w) => w.von === d.u) });
  });
  app.post(`${PFAD}/striche`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    const st = strichVonAussen((req.body ?? {}) as Record<string, unknown>);
    if (!st) return reply.code(400).send({ fehler: 'Dieser Strich lässt sich nicht speichern' });
    const id = randomUUID();
    await befehlAusfuehren(db, register, { id: d.u, name: d.n }, { id: randomUUID(), herkunft: 'pdfeditor', objekt: 'skizzenstrich', art: 'anlegen', objektId: id,
      werte: { projekt: d.p, ziel: ziel(d), ...st, von: d.u, zeit: new Date().toISOString() } });
    e.nachBefehlen();
    return { id };
  });
  app.delete(`${PFAD}/striche/:id`, async (req, reply) => {
    const d = await schluessel(req), id = (req.params as { id: string }).id;
    if (!d || !istKennung(id)) return nicht(reply);
    const z = (await db.query('select von from o_skizzenstrich where id = $1 and projekt = $2 and ziel = $3 and not geloescht', [id, d.p, ziel(d)])).rows[0];
    if (!z) return { ok: true };   // schon weg (z. B. auf der Webseite gelöscht)
    if (z.von !== d.u) return reply.code(403).send({ fehler: 'Nur eigene Striche lassen sich löschen' });
    await befehlAusfuehren(db, register, { id: d.u, name: d.n }, { id: randomUUID(), herkunft: 'pdfeditor', objekt: 'skizzenstrich', art: 'loeschen', objektId: id });
    e.nachBefehlen();
    return { ok: true };
  });
  // Kolleg:innen zum Mitskizzieren einladen – dieselbe Einladung wie auf der Webseite (skizze.ts)
  app.get(`${PFAD}/kollegen`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    const z = (await db.query('select id, name from o_benutzer where not geloescht and not gesperrt and id <> $1 order by name', [d.u])).rows;
    return reply.header('cache-control', 'no-store').send({ kollegen: z.map((x) => ({ id: String(x.id), name: String(x.name ?? '') })) });
  });
  app.post(`${PFAD}/einladen`, async (req, reply) => {
    const d = await schluessel(req);
    if (!d) return nicht(reply);
    return einladen(e, { id: d.u, name: d.n }, { an: (req.body as { an?: unknown } | null)?.an, ziel: ziel(d), projekt: d.p, name: name(d) });
  });
  // Bilder (Unterschriften, Stempel) auf diesem Plan – nur, wenn ein Strich des Plans darauf zeigt
  app.get(`${PFAD}/bild/:id`, async (req, reply) => {
    const d = await schluessel(req), id = (req.params as { id: string }).id;
    if (!d || !istKennung(id)) return reply.code(404).send();
    const r = (await db.query('select b.bild from kern_bild b where b.id = $1 and exists (select 1 from o_skizzenstrich s where s.bild = $1::text and s.projekt = $2 and s.ziel = $3 and not s.geloescht)', [id, d.p, ziel(d)])).rows[0];
    if (!r) return reply.code(404).send();
    return reply.header('content-type', 'image/png').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(r.bild as Buffer);
  });
}
