// Der Server: ein Programm für Oberfläche, Anmeldung, Befehle und Abgleich.
import { geheimMail } from './geheimmail';
import { projektnummerVerwenden } from '../kern/werttext';
import { regelAnmelden } from './protokoll';
import { nummerRouten } from './nummer';
import { projektpaketRouten } from './projektpaket';
import { OFFICE_PFAD, officeRouten } from './office';
import { erinnerungsregelnAnmelden } from './erinnerung';
import { besprechungsregelnAnmelden } from './baubesprechung';
import { postfachRouten, postfachregelnAnmelden } from './postfach';
import { nurAdmin, rollenregelnAnmelden } from './bereich';
import { randomUUID } from 'node:crypto';
import { KONTO_FELDER } from '../module/verwaltung/beipackzettel';
import { buerodateiRouten, bueroName } from './buerodatei';
import { bildRouten } from './bild';
import { meldungRouten, meldungsregelnAnmelden } from './meldung';
import { liveRouten } from './live';
import { neuerSchluessel, taktSetzen, vorfuehrenSeiten, type Takt } from './vorfuehren';
import { skizzeRouten } from './skizze';
import { honorarRouten } from './honorar';
import { teamRegelAnmelden } from './teams';
import { zutunRegelAnmelden } from './zutun';
import { kostensatzAnmelden } from './kostensatz';
import { offenMeldenStarten } from './offenmelden';
import { widgetRouten } from './widget';
import { personalRegelAnmelden, personalRouten } from './personal';
import { GERAET_COOKIE, anmeldungAmHandy, brauchtHandy, handyRouten } from './handy';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import statisch from '@fastify/static';
import { existsSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import type { Modulregister } from '../kern/modul';
import { Eingabefehler, KENNUNG } from '../kern/modell';
import type { Protokolliert } from '../kern/befehl';
import { SYSTEM, alsBenutzer, kennung, type Db } from './db';
import { Ablehnung, befehlAusfuehren, befehleSeit, befehleAnnehmen, jeProjektObjekte, schnappschuss, stand, type Geraetebestand } from './protokoll';
import * as anm from './anmeldung';
import { versionKopieren, versionsregelnAnmelden } from './versionen';
import { gebaeudemodellRegelnAnmelden, gebaeudemodellRouten } from './gebaeudemodell';
import { gebaeudewissenRegelnAnmelden, gebaeudewissenRouten } from './gebaeudewissen';
import { darstellungRegelnAnmelden } from './darstellung';
import { waermeschutzRegelnAnmelden } from './waermeschutz';
import { Dienstfehler, ablageRouten } from './ablage';
import { ifcRouten } from './ifc';
import { ifcausgabeRouten } from './ifcausgabe';
import { netzRouten } from './netz';
import { avaRouten } from './ava';
import { bauantragRouten, vordruckAbgleichRouten } from './bauantrag';
import { eingangRouten } from './eingang';
import { mailclientRouten } from './mailclient';
import { maildateiRouten } from './maildatei';
import { onlineEingangRouten } from './onlineeingang';
import { uebernahmeRouten } from './uebernahme';
import { druckRouten } from './druck';
import { LISTEN_NACHLAUF } from './fensterliste';
import { LV_NACHLAUF } from './lvfolgen';
import { PLAN_NACHLAUF } from './planfolgen';
import { nachlaufEinrichten } from './nachlauf';
import { WAERME_NACHLAUF } from './waermefolgen';
import { modelleNachrechnen } from './nachrechnen';
import { bauzeitenplanRouten, planEinlesenRouten } from './bauzeitenplan';
import { kiRouten } from './ki';
import { updateRouten } from './updates';
import { sicherungRouten } from './sicherung';
import { onedriveRouten } from './onedrive';
import { wikiAblageStarten } from './wikiablage';
import { ablagepruefungRouten } from './ablagepruefung';
import { nachschlagRouten } from './nachschlagen';
import { allplanRouten, baudatenImportRouten } from './baudatenimport';
import { wetterRouten } from './wetter';
import { katasterRouten } from './kataster';
import { zensusRouten } from './zensus';
import { bundeslandEinrichten } from './bundesland';
import { zeitenRegelnAnmelden, zeitenRouten } from './zeiten';
import { vorortRouten } from './vorort';
import { diktatRouten } from './diktat';
import { adressenRouten } from './adressen';
import { prueferRouten } from './pruefer';
import { telefonRouten } from './telefon';
import { verlaufRouten } from './verlauf';
import { papierkorbRouten } from './papierkorb';
import { schriftRouten } from './schriften';
import { fotoRouten } from './foto';
import { testprojektRouten } from './testprojekt';
import { dateiabgleichRouten } from './dateiabgleich';
import { ablageUmbenennenRouten } from './ablageumbenennen';
import { m365BenutzerRouten } from './m365benutzer';
import { dokumentRouten } from './dokument';
import { aufbauRouten, type Langsam } from './aufbau';
import { altdatenRouten } from './altdaten';
import { altdbRouten } from './altdb';
import './altava';
import './altbuero';
import './altplaene';
import './altpersonal';
import './althonorar';
import './altwaermeschutz';
import './altbaukosten';
import './altbauantrag';
import './altprojektdaten';
import { handbuchRouten } from './handbuch';
import { versandRouten } from './versand';
import { abmeldenRouten } from './abmelden';
import { rundmailRouten } from './rundmail';
import { planErinnerungRouten } from './planerinnerung';
import { eingaengeVerarbeiten, eingangsstelle } from './partnereingang';
import { eingaengeHolen, eingetrageneAdresse, mitsehenMelden, vorfuehrenMelden, partnerAbgleichen, partnerTrennen, partnerVerbinden, partnerportalAdresse } from './partnerabgleich';
import { mitsehenFreigaben, mitsehenSetzen } from './mitsehen';
import { bieteransichtRoute, dateienHier, partnerRouten } from './partner';
import { pdfeditorRouten } from './pdfeditor';
import { orteRouten } from './orte';
import { webpushRouten } from './webpush';
import { mcpRouten } from './mcp';
import { mcpVonAussen, mcpZugangRouten } from './mcpzugang';

export interface Einstellungen {
  db: Db;
  register: Modulregister;
  version: string;
  /** wann dieser Build entstanden ist (ISO) – auf dem Testserver steht es im Banner */
  stand?: string;
  umgebung: string;
  uiVerzeichnis?: string;
}

const COOKIE = 'bp_sitzung';

declare module 'fastify' {
  interface FastifyRequest { benutzer: anm.Benutzer | null }
}

export async function baueServer(e: Einstellungen): Promise<FastifyInstance> {
  const { db, register } = e;
  // maxParamLength: die Kennung einer Datei in /wopi/files/:f (Projekt + Pfad, Base64) wird schnell über 100 Zeichen lang – ab Werk
  // fand der Router die Route dann nicht und die Startseite antwortete (Bauportal Office: „Unautorisierter WOPI-Host“, 05.12.2026)
  const app = Fastify({ trustProxy: true, bodyLimit: 2 * 1024 * 1024, maxParamLength: 2048 });
  // jede Server-Stelle merken – die Verwaltung zeigt sie unter „Aufbau“
  const routen: string[] = [];
  app.addHook('onRoute', (r) => { if (r.url.startsWith('/api/') || r.url === '/health') for (const m of [r.method].flat()) if (m !== 'HEAD') routen.push(`${m} ${r.url}`); });
  // Langsame Anfragen (ab 1 s) merken – die Verwaltung zeigt sie unter Aufbau → Betrieb. Dazu, ob gerade auf eine freie
  // Datenbank-Verbindung gewartet wurde: so lässt sich unterscheiden, ob die Rechnung oder das Warten die Zeit kostet.
  const langsam: Langsam[] = [];
  app.addHook('onRequest', async (req) => { (req as { dbWartend?: number }).dbWartend = db.waitingCount; });
  app.addHook('onResponse', async (req, reply) => {
    const ms = reply.elapsedTime;
    if (ms < 1000 || String(req.headers.accept ?? '').includes('text/event-stream')) return;   // der Live-Strom bleibt offen – kein Warten
    const x: Langsam = { zeit: new Date().toISOString(), stelle: `${req.method} ${req.routeOptions.url ?? req.url.split('?')[0]}`, status: reply.statusCode, ms: Math.round(ms),
      wer: req.benutzer?.name ?? '', dbWartend: Math.max((req as { dbWartend?: number }).dbWartend ?? 0, db.waitingCount) };
    langsam.unshift(x); langsam.splice(50);
    console.warn(`langsam: ${x.stelle} ${x.ms} ms (Status ${x.status}, auf die Datenbank wartend: ${x.dbWartend})`);
  });
  await app.register(cookie);
  const dbKennung = await kennung(db);
  // Schalter „Projektnummer verwenden“ des Büros (kern/werttext.ts): gilt für alle Texte, die der Server schreibt (Erinnerungen, Mails, Ordner)
  projektnummerVerwenden((await db.query('select projektnummer from o_buero limit 1')).rows[0]?.projektnummer === true);
  regelAnmelden('buero', 'projektnummer', { nach: async (_c, b) => { const w = (b as { werte?: Record<string, unknown> }).werte; if (w && 'projektnummer' in w) projektnummerVerwenden(w.projektnummer === true); return []; } });
  versionsregelnAnmelden(register);
  gebaeudemodellRegelnAnmelden();
  gebaeudewissenRegelnAnmelden();
  darstellungRegelnAnmelden();
  waermeschutzRegelnAnmelden();
  erinnerungsregelnAnmelden();
  besprechungsregelnAnmelden();
  postfachregelnAnmelden();
  rollenregelnAnmelden();
  meldungsregelnAnmelden();
  personalRegelAnmelden();
  zeitenRegelnAnmelden();
  teamRegelAnmelden();
  zutunRegelAnmelden();
  kostensatzAnmelden();

  // ---------- Live-Strom: neue Befehle gehen an alle verbundenen Geräte ----------
  interface Geraet { r: ServerResponse; wer: anm.Benutzer; pos: number; bestand: Geraetebestand }
  const geraete = new Set<Geraet>();
  let kette: Promise<unknown> = Promise.resolve();
  const nacheinander = <T>(f: () => Promise<T>): Promise<T> => {
    const p = kette.then(f, f);
    kette = p.catch(() => undefined);
    return p;
  };
  const schreibe = (r: ServerResponse, b: Protokolliert) => r.write(`id: ${b.seq}\ndata: ${JSON.stringify(b)}\n\n`);
  // Alles, was nach „ab“ im Protokoll steht, in Teilen – auch ein Einlesen mit tausenden Befehlen (28.12.2026: Angeschlossene Geräte bekamen
  // davon nur die ersten 5.000, der Rest fehlte dort bis zum Neuladen des Bestands).
  const nachliefern = async (g: Geraet, ab: number) => {
    for (;;) {
      const teil = await befehleSeit(db, g.wer, ab, 2000, g.bestand);
      for (const b of teil) schreibe(g.r, b);
      if (teil.length < 2000) return;
      ab = teil[teil.length - 1]!.seq;
    }
  };
  // Jedes Gerät bekommt nur, was sein Benutzer sehen darf – gefiltert von der Datenbank.
  const verteilen = (rechteGeaendert = false) => nacheinander(async () => {
    const ziel = await stand(db);
    for (const g of [...geraete]) {
      if (rechteGeaendert && !(await anm.istAktiv(db, g.wer.id))) { g.r.end(); geraete.delete(g); continue; }
      if (g.pos < ziel) {
        await nachliefern(g, g.pos);
        g.pos = ziel;
      }
      if (rechteGeaendert) g.r.write('event: rechte\ndata: {}\n\n');
    }
    nachlauf.anstossen();
  });
  // hat sich am Gebäudemodell etwas geändert, ziehen die LVs nach (lvfolgen.ts)
  const nachlauf = nachlaufEinrichten({ db, register, nachBefehlen: () => void verteilen(), fehler: (name, projekt, grund) => app.log.error({ nachlauf: name, projekt, grund }, 'Nachlauf') }, [LISTEN_NACHLAUF, LV_NACHLAUF, PLAN_NACHLAUF, WAERME_NACHLAUF]);
  const puls = setInterval(() => { for (const g of geraete) g.r.write(': puls\n\n'); }, 25000);
  app.addHook('onClose', async () => { clearInterval(puls); for (const g of geraete) g.r.end(); });

  // ---------- Fehler in verständlicher Form ----------
  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof Eingabefehler) return reply.code(400).send({ fehler: err.message, felder: err.felder });
    if (err instanceof Ablehnung) return reply.code(409).send({ fehler: err.message });
    if (err instanceof Dienstfehler) return reply.code(err.status).send({ fehler: err.message });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ fehler: err.message });
    app.log.error(err);
    console.error(err);
    return reply.code(500).send({ fehler: 'Auf dem Server ist ein Fehler aufgetreten' });
  });

  // ---------- Sitzung ----------
  app.decorateRequest('benutzer', null);
  app.addHook('onRequest', async (req, reply) => {
    // Schreibende Aufrufe nur von der eigenen Seite – überall, auch im Partnerportal. Ausgenommen ist Bauportal Office: dort antwortet
    // Collabora, das seinen eigenen Schlüssel prüft; der PDF-Editor öffnet es aus seiner Seite (tauri.localhost) – 07.12.2026.
    // Ebenso der MCP-Server: Claude ruft ihn mit eigenem Schlüssel auf, nie mit der Sitzung (server/mcpzugang.ts) – 02.01.2027
    const herkunft = req.headers.origin;
    const office = req.url === OFFICE_PFAD || req.url.startsWith(`${OFFICE_PFAD}/`);
    if (req.method !== 'GET' && herkunft && !office && !mcpVonAussen(req.url) && new URL(herkunft).host !== req.host) {
      return reply.code(403).send({ fehler: 'Aufruf von fremder Seite abgelehnt' });
    }
    if (!req.url.startsWith('/api/')) return;
    req.benutzer = await anm.sitzungBenutzer(db, req.cookies[COOKIE]);
    // Ansicht als … (Admin, 14.12.2026): nur ansehen – nichts ändern, außer die Ansicht zu beenden oder sich abzumelden
    if (req.benutzer?.als && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !['/api/ansicht-als/ende', '/api/abmelden'].includes(req.url.split('?')[0]!))
      return reply.code(403).send({ fehler: `Ansicht als ${req.benutzer.als.titel} – nur ansehen. Zum Ändern die Ansicht beenden.` });
    // Startkennwort (wie bisher): bis ein eigenes Kennwort vergeben ist, geht nur das – und Abmelden
    if (req.benutzer?.vorlaeufig && !['/api/kennwort', '/api/abmelden', '/api/zustand'].includes(req.url.split('?')[0]!))
      return reply.code(403).send({ fehler: 'Bitte zuerst ein eigenes Kennwort vergeben', kennwortNeu: true });
  });
  const wo = (req: FastifyRequest) => ({ geraet: String(req.headers['user-agent'] ?? ''), adresse: req.ip });
  const nurAngemeldet = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.benutzer) return reply.code(401).send({ fehler: 'Bitte anmelden' });
  };
  const setzeCookie = (req: FastifyRequest, reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: anm.SITZUNG_TAGE * 86400 });

  // Bremse gegen Kennwort-Raten: nach 5 Fehlversuchen eine Minute Pause
  const fehlversuche = new Map<string, { anzahl: number; bis: number }>();

  app.get('/health', async () => ({ status: 'ok', version: e.version, umgebung: e.umgebung }));

  app.get('/api/zustand', async (req) => ({
    version: e.version,
    stand: e.stand ?? '',
    umgebung: e.umgebung,
    kennung: dbKennung,
    eingerichtet: await anm.eingerichtet(db),
    benutzer: req.benutzer,
    module: register.module,
    ...(req.benutzer ? await anm.meineRechte(db, register, req.benutzer) : {}),
  }));

  // Ansicht als … (Entscheidung 14.12.2026): Admins sehen das Bauportal als eine Person oder Rolle – nur ansehen, protokolliert
  app.post('/api/ansicht-als', { preHandler: nurAngemeldet }, async (req, reply) => {
    const b = req.benutzer!, { benutzer, rolle } = (req.body ?? {}) as { benutzer?: string; rolle?: string };
    if (!b.admin || b.als) return reply.code(403).send({ fehler: 'Nur Admins – und nicht aus einer anderen Ansicht heraus' });
    const id = /^[0-9a-f-]{36}$/.test(String(benutzer ?? '')) ? String(benutzer) : null, r = /^[0-9a-f-]{36}$/.test(String(rolle ?? '')) ? String(rolle) : null;
    if (!id === !r) return reply.code(400).send({ fehler: 'Eine Person oder eine Rolle wählen' });
    const da = id ? (await db.query('select 1 from o_benutzer where id = $1 and not geloescht and not gesperrt', [id])).rows.length : (await db.query('select 1 from o_rolle where id = $1 and not geloescht', [r])).rows.length;
    if (!da || id === b.id) return reply.code(400).send({ fehler: 'Diese Person oder Rolle gibt es nicht' });
    await db.query('update kern_sitzung set als_benutzer = $2, als_rolle = $3 where token_hash = $1', [anm.tokenHash(req.cookies[COOKIE]!), id, r]);
    await db.query('insert into kern_ansicht_als (wer, als_benutzer, als_rolle) values ($1, $2, $3)', [b.id, id, r]);
    return { ok: true };
  });
  app.post('/api/ansicht-als/ende', { preHandler: nurAngemeldet }, async (req) => {
    const echt = req.benutzer!.als?.echt;
    await db.query('update kern_sitzung set als_benutzer = null, als_rolle = null where token_hash = $1', [anm.tokenHash(req.cookies[COOKIE]!)]);
    if (echt) await db.query('update kern_ansicht_als set bis = now() where wer = $1 and bis is null', [echt]);
    return { ok: true };
  });
  // das Protokoll: wer wann als wen gesehen hat (nur Admins)
  app.get('/api/ansicht-als/protokoll', { preHandler: nurAngemeldet }, async (req, reply) => {
    if (!req.benutzer!.admin || req.benutzer!.als) return reply.code(403).send({ fehler: 'Nur Admins' });
    return (await db.query(`select k.von, k.bis, w.name as wer, coalesce(p.name, 'Rolle ' || r.titel) as als from kern_ansicht_als k join o_benutzer w on w.id = k.wer
      left join o_benutzer p on p.id = k.als_benutzer left join o_rolle r on r.id = k.als_rolle order by k.von desc limit 200`)).rows;
  });

  app.post('/api/einrichtung', async (req, reply) => {
    const b = await anm.ersteinrichtung(db, register, (req.body ?? {}) as anm.Einrichtung);
    setzeCookie(req, reply, await anm.sitzungAnlegen(db, b.id, wo(req)));
    return { benutzer: b };
  });

  app.post('/api/anmelden', async (req, reply) => {
    const { anmeldename, kennwort } = (req.body ?? {}) as Record<string, unknown>;
    const schluessel = `${req.ip}|${String(anmeldename).toLowerCase()}`;
    const f = fehlversuche.get(schluessel);
    if (f && f.anzahl >= 5 && f.bis > Date.now()) return reply.code(429).send({ fehler: 'Zu viele Fehlversuche – bitte eine Minute warten' });
    const ok = await anm.anmelden(db, anmeldename, kennwort);
    if (!ok) {
      fehlversuche.set(schluessel, { anzahl: (f && f.bis > Date.now() ? f.anzahl : 0) + 1, bis: Date.now() + 60000 });
      return reply.code(401).send({ fehler: 'Anmeldename oder Kennwort stimmt nicht' });
    }
    fehlversuche.delete(schluessel);
    // außerhalb des Büronetzes erst nach der Bestätigung am Handy (server/handy.ts)
    if (await brauchtHandy(db, ok, req.ip, req.cookies[GERAET_COOKIE])) return { handy: await anmeldungAmHandy(db, ok, req) };
    setzeCookie(req, reply, await anm.sitzungAnlegen(db, ok.id, wo(req)));
    return { benutzer: ok };
  });

  app.post('/api/abmelden', async (req, reply) => {
    await anm.abmelden(db, req.cookies[COOKIE]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  // Kennwort: das eigene ändern (mit dem alten Kennwort) oder – als Administrator:in – das eines anderen setzen.
  // Mein Konto: was jede:r am eigenen Konto selbst einstellt (KONTO_FELDER) – geprüft wie jede Eingabe, nur am eigenen Konto
  app.post('/api/konto/einstellung', { preHandler: nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { feld?: unknown; wert?: unknown };
    if (!KONTO_FELDER.includes(String(b.feld))) throw new Ablehnung('Das stellt nur die Verwaltung ein');
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'benutzer', art: 'aendern', objektId: req.benutzer!.id, werte: { [String(b.feld)]: (b.wert ?? '') as string } });
    void verteilen();
    return { ok: true };
  });

  app.post('/api/kennwort', { preHandler: nurAngemeldet }, async (req, reply) => {
    const k = (req.body ?? {}) as { benutzerId?: string; kennwort?: unknown; altesKennwort?: unknown };
    const ich = req.benutzer!;
    const ziel = k.benutzerId ?? ich.id;
    if (ziel !== ich.id) {
      if (!ich.admin) return reply.code(403).send({ fehler: 'Das dürfen nur Administrator:innen' });
      if (!(await db.query('select 1 from o_benutzer where id = $1 and not geloescht', [ziel])).rowCount) throw new Ablehnung('Benutzer gibt es nicht');
    } else if (!(await anm.kennwortStimmt(db, ich.id, k.altesKennwort))) {
      throw new Eingabefehler({ altesKennwort: 'Das bisherige Kennwort stimmt nicht' });
    }
    await anm.kennwortSetzen(db, ziel, k.kennwort, ziel !== ich.id);   // von Administrator:innen gesetzt: gilt nur bis zum ersten Anmelden
    await anm.andereSitzungenBeenden(db, ziel, ziel === ich.id ? req.cookies[COOKIE] : undefined);
    return { ok: true };
  });
  // „Kennwort vergessen“ (Wunsch 10.12.2026): der Link geht über den Postausgang an die hinterlegte Adresse – als Ausnahme der Regel
  // „keine Mail ohne Blick aus dem Büro“ wie beim Bieter-Link (06.12.2026). Die Antwort sagt nie, ob es das Konto gibt.
  app.post('/api/kennwort/vergessen', async (req, reply) => {
    const schl = `${req.ip}|vergessen`, f = fehlversuche.get(schl);
    if (f && f.anzahl >= 5 && f.bis > Date.now()) return reply.code(429).send({ fehler: 'Zu viele Anfragen – bitte ein paar Minuten warten' });
    fehlversuche.set(schl, { anzahl: (f && f.bis > Date.now() ? f.anzahl : 0) + 1, bis: Date.now() + 5 * 60000 });
    const z = await anm.zuruecksetzenAnfordern(db, (req.body as { wer?: unknown } | undefined)?.wer);
    if (z) {
      const basis = (process.env.BAUPORTAL_URL || `${req.protocol}://${req.headers.host ?? ''}`).replace(/\/+$/, '');
      await geheimMail(db, register, { an: z.email, betreff: 'Bauportal – Kennwort zurücksetzen', quelle: `kennwort|${z.id}` }, `${basis}/?kennwort=${z.schluessel}`, (link) =>
        `Hallo ${z.name.split(' ')[0]},\n\nüber diesen Link vergibst du ein neues Kennwort (eine Stunde gültig):\n${link}\n\nHast du das nicht angefordert, lösch diese Mail einfach – dein bisheriges Kennwort gilt weiter.`);
      void verteilen();
    }
    return { ok: true };
  });
  app.post('/api/kennwort/neu', async (req, reply) => {
    const b = (req.body ?? {}) as { schluessel?: unknown; kennwort?: unknown };
    if (!(await anm.zuruecksetzen(db, b.schluessel, b.kennwort))) return reply.code(400).send({ fehler: 'Der Link gilt nicht mehr – bitte noch einmal „Kennwort vergessen?“ wählen.' });
    return { ok: true };
  });
  // Startkennwort erzeugen (wie bisher „Kennwort zurücksetzen“): nur Administrator:innen, wird nur jetzt gezeigt; alle Sitzungen enden
  app.post('/api/kennwort/start', { preHandler: nurAngemeldet }, async (req, reply) => {
    if (!req.benutzer!.admin) return reply.code(403).send({ fehler: 'Das dürfen nur Administrator:innen' });
    const id = String((req.body as { benutzerId?: unknown } | undefined)?.benutzerId ?? '');
    if (!(await db.query('select 1 from o_benutzer where id = $1 and not geloescht', [id])).rowCount) throw new Ablehnung('Benutzer gibt es nicht');
    if (id === req.benutzer!.id) throw new Ablehnung('Das eigene Kennwort ändern unter Mein Konto');
    return { kennwort: await anm.startkennwort(db, id) };
  });
  // Angemeldet (wie bisher): Sitzungen ansehen und beenden – alle nur Administrator:innen, die eigenen jede:r
  app.get('/api/sitzungen', { preHandler: nurAngemeldet }, async (req) => {
    const q = req.query as { benutzer?: string };
    const wen = req.benutzer!.admin ? (q.benutzer || undefined) : req.benutzer!.id;
    const meine = anm.tokenKurz(req.cookies[COOKIE]);
    return { sitzungen: (await anm.sitzungen(db, wen)).map((x) => ({ ...x, dieses: x.kurz === meine })) };
  });
  app.post('/api/sitzungen/beenden', { preHandler: nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { kurz?: string; benutzer?: string };
    const ich = req.benutzer!;
    if (b.benutzer) {   // „Überall abmelden“
      if (!ich.admin && b.benutzer !== ich.id) throw new Ablehnung('Das dürfen nur Administrator:innen');
      await anm.andereSitzungenBeenden(db, b.benutzer, b.benutzer === ich.id ? req.cookies[COOKIE] : undefined);
      return { ok: true };
    }
    const x = (await anm.sitzungen(db)).find((y) => y.kurz === String(b.kurz ?? ''));
    if (!x || (!ich.admin && x.benutzer !== ich.id)) throw new Ablehnung('Diese Anmeldung gibt es nicht (mehr)');
    await anm.sitzungBeenden(db, x.kurz);
    return { ok: true };
  });

  // ---------- Abgleich ----------
  // Der Bestand: ?teil=grund – fürs Gerät, alles außer dem, was erst mit dem Projekt kommt (Gebäudemodell) · ?projekt=… – genau das, für dieses
  // Projekt · ohne beides der ganze Bestand (Prüfabläufe, Auswertungen)
  app.get('/api/schnappschuss', { preHandler: nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; teil?: string };
    if (q.projekt !== undefined && !KENNUNG.test(q.projekt)) throw new Ablehnung('Das Projekt fehlt');
    return { kennung: dbKennung, ...(await schnappschuss(db, register, req.benutzer!, q.projekt ? { projekt: q.projekt } : q.teil === 'grund' ? 'grund' : undefined)) };
  });

  // ein Vorgang kommt ganz in einer Sendung (ein LV mit allen Positionen, ein Terminplan, ein gelöschtes Projekt) – dafür ist hier Platz; begrenzt ist nur die Größe (28.12.2026, vorher auch auf 5.000 Befehle)
  app.post('/api/befehle', { preHandler: nurAngemeldet, bodyLimit: 16 * 1024 * 1024 }, async (req) => {
    const liste = ((req.body ?? {}) as { befehle?: unknown[] }).befehle;
    if (!Array.isArray(liste)) throw new Ablehnung('Befehle fehlen');
    const { ergebnis, rechteGeaendert } = await befehleAnnehmen(db, register, req.benutzer!, liste);
    void verteilen(rechteGeaendert);
    return { ergebnis };
  });

  app.post('/api/version/kopieren', { preHandler: nurAngemeldet }, async (req) => {
    const p = await versionKopieren(db, register, req.benutzer!, (req.body ?? {}) as Record<string, unknown>);
    void verteilen();
    return { versionId: p.objektId, seq: p.seq };
  });

  const ablageSchritte = ablageRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  const office = officeRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet });
  versandRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  webpushRouten(app, { db, nurAngemeldet });
  abmeldenRouten(app, { db, register, nachBefehlen: () => void verteilen() });
  rundmailRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  planErinnerungRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  widgetRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  testprojektRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  offenMeldenStarten(app, { db, register, umgebung: e.umgebung, nachBefehlen: () => void verteilen(), nurAngemeldet });
  const partnerEingang = eingangsstelle(db, register, e.umgebung, () => void verteilen(), false, (err) => app.log.warn({ err }, 'Partnerportal: Eingang nicht verarbeitet'));
  // eigener Server des Partnerportals eingetragen: Partnerseiten dort (alte Links leiten weiter), Zugänge dort, Abgleich alle 30 s
  let partnerDort: string | null = null;
  const partnerStand = async () => { partnerDort = await partnerportalAdresse(db); return partnerDort; };
  await partnerStand();
  app.addHook('onRequest', async (req, reply) => { if (partnerDort && (req.url === '/partner' || req.url.startsWith('/partner/') || req.url.startsWith('/partner?'))) return reply.redirect(`${partnerDort}${req.url}`, 307); });
  const partnerLog = (err: unknown) => app.log.warn({ err }, 'Partnerportal: Abgleich');
  // ein Abgleich zur Zeit; wer währenddessen fragt („Jetzt abgleichen“), bekommt das Ergebnis des laufenden
  let partnerLauf: Promise<Awaited<ReturnType<typeof partnerAbgleichen>> | null> | null = null;
  const partnerJetzt = () => (partnerLauf ??= (async () => {
    try {
      // ohne eigenen Server: nur liegengebliebene Eingänge (z. B. Angebote, die auf die Eröffnung warten) wieder versuchen
      if (!(await partnerStand())) { await eingaengeVerarbeiten(db, register, e.umgebung, () => void verteilen(), partnerLog); return null; }
      return await partnerAbgleichen(db, register, e.umgebung, () => void verteilen(), partnerLog);
    }
    catch (err) {
      partnerLog(err);
      await db.query("insert into kern_meta (schluessel, wert) values ('partnerportal.abgleich', $1) on conflict (schluessel) do update set wert = excluded.wert",
        [JSON.stringify({ zeit: new Date().toISOString(), fehler: String((err as Error).message ?? err).slice(0, 300) })]);
      return null;
    } finally { partnerLauf = null; }
  })());
  const partnerTakt = setInterval(() => void partnerJetzt(), 30_000);
  // Live-Mitsehen (server/mitsehen.ts): die Oberfläche meldet alle paar Sekunden, welches LV sie im Preisspiegel zeigt. Läuft das Partnerportal
  // auf einem eigenen Server, bekommt es die Meldung dorthin, und die Eingänge werden gleich mit abgeholt (sonst erst beim Abgleich alle 30 s).
  let mitsehenHolen: Promise<unknown> | null = null;
  app.post('/api/online/mitsehen', { preHandler: nurAngemeldet }, async (req) => {
    const r = await mitsehenFreigaben(db, register, String((req.body as { lv?: string } | undefined)?.lv ?? ''));
    if (r.gesperrt || !r.ids.length) return r;
    const dort = await partnerStand();
    if (!dort) { mitsehenSetzen(r.ids); return r; }
    await mitsehenMelden(dort, r.ids).catch(partnerLog);
    mitsehenHolen ??= eingaengeHolen(db, register, dort, e.umgebung, () => void verteilen(), partnerLog).catch(partnerLog).finally(() => { mitsehenHolen = null; });
    return r;
  });
  app.addHook('onClose', async () => clearInterval(partnerTakt));
  app.get('/api/partner/abgleich', { preHandler: nurAngemeldet }, async () => {
    const r = (await db.query("select wert from kern_meta where schluessel = 'partnerportal.abgleich'")).rows[0];
    return { adresse: await partnerStand(), eingetragen: await eingetrageneAdresse(db), verbunden: !!partnerDort, letzter: r ? JSON.parse(String(r.wert)) : null };
  });
  // Verbinden / Trennen (Entscheidung 06.12.2026: kein Schlüssel mehr im Stack) – nur für die Verwaltung
  // der Abgleich folgt im 30-s-Takt (oder mit „Jetzt abgleichen“)
  app.post('/api/partner/verbinden', { preHandler: nurAngemeldet }, async (req) => { nurAdmin(req); await partnerVerbinden(db); await partnerStand(); return { ok: true }; });
  app.post('/api/partner/trennen', { preHandler: nurAngemeldet }, async (req) => { nurAdmin(req); await partnerTrennen(db); await partnerStand(); return { ok: true }; });
  app.post('/api/partner/abgleich', { preHandler: nurAngemeldet }, async () => ({ ergebnis: await partnerJetzt() }));
  partnerRouten(app, { db, register, eingang: partnerEingang, dateien: dateienHier(db, register), uiVerzeichnis: e.uiVerzeichnis });
  // Bieteransicht fürs Büro: lesen darf, wer das LV lesen darf (Rechte in der Datenbank)
  bieteransichtRoute(app, { db, register, dateien: dateienHier(db, register), nurAngemeldet,
    darfLesen: (req, lv) => alsBenutzer(db, req.benutzer!, async (c) => (await c.query('select 1 from o_lv where id::text = $1 and not geloescht', [lv])).rows.length > 0) });
  pdfeditorRouten(app, { db, register, umgebung: e.umgebung, nachBefehlen: () => void verteilen(), nurAngemeldet, office });
  postfachRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  ifcRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  gebaeudemodellRouten(app, { db, nurAngemeldet });
  gebaeudewissenRouten(app, { db, nurAngemeldet });
  baudatenImportRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  allplanRouten(app, { db, nurAngemeldet });
  netzRouten(app, { db, nurAngemeldet });
  ifcausgabeRouten(app, { db, nurAngemeldet });
  buerodateiRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  bildRouten(app, { db, nurAngemeldet });
  meldungRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  handyRouten(app, { db, nurAngemeldet, sitzungSetzen: async (req, reply, id) => { setzeCookie(req, reply, await anm.sitzungAnlegen(db, id, wo(req))); } });
  liveRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  // Vorführen (Entscheidung 08.12.2026): Bild und Ton gehen dorthin, wo die Partnerseiten laufen – hier oder zum Partnerportal-Server
  vorfuehrenSeiten(app);
  const vorfuehrer = new Map<string, string>();   // Schlüssel → wer vorführt
  app.post('/api/vorfuehren', { preHandler: nurAngemeldet }, async (req) => {
    for (const [k, v] of vorfuehrer) if (v === req.benutzer!.id) vorfuehrer.delete(k);   // eine Vorführung je Person
    const schluessel = neuerSchluessel(); vorfuehrer.set(schluessel, req.benutzer!.id);
    const titel = String((req.body as { titel?: string } | undefined)?.titel ?? '').trim().slice(0, 120) || `Vorführung ${await bueroName(db)}`.trim();
    const dort = await partnerStand();
    const r = dort ? await vorfuehrenMelden(dort, schluessel, { titel }) : taktSetzen(schluessel, { titel });
    return { schluessel, ...r };
  });
  app.post('/api/vorfuehren/:s/takt', { preHandler: nurAngemeldet, bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const s = (req.params as { s: string }).s;
    if (vorfuehrer.get(s) !== req.benutzer!.id) return { zuschauer: [], ende: true };
    const t = (req.body ?? {}) as Takt, takt: Takt = { ...(t.bild ? { bild: String(t.bild) } : {}), ...(t.ton ? { ton: String(t.ton), tonTyp: String(t.tonTyp ?? '') } : {}), ...(t.ende ? { ende: true } : {}) };
    if (t.ende) vorfuehrer.delete(s);
    const dort = await partnerStand();
    return dort ? await vorfuehrenMelden(dort, s, takt) : taktSetzen(s, takt);
  });
  honorarRouten(app, { db, nurAngemeldet });
  personalRouten(app, { db, nurAngemeldet });
  skizzeRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  avaRouten(app, { db, register, nurAngemeldet });
  eingangRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  mailclientRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  maildateiRouten(app, { db, nurAngemeldet });
  onlineEingangRouten(app, { db, nurAngemeldet });
  vordruckAbgleichRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  bauantragRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  druckRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  bauzeitenplanRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet });
  planEinlesenRouten(app, { db, register, nurAngemeldet });
  kiRouten(app, { db, nurAngemeldet });
  mcpZugangRouten(app, { db });
  mcpRouten(app, { db, register, version: e.version });
  wetterRouten(app, { db, nurAngemeldet });
  orteRouten(app, { db, nurAngemeldet });
  bundeslandEinrichten(app, { db, register, nachBefehlen: () => void verteilen() });
  katasterRouten(app, { db, nurAngemeldet });
  zensusRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  zeitenRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  vorortRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  diktatRouten(app, { db, nurAngemeldet });
  adressenRouten(app, { db, register, nurAngemeldet });
  verlaufRouten(app, { db, register, nurAngemeldet });
  papierkorbRouten(app, { db, register, nurAngemeldet });
  schriftRouten(app, { db, nurAngemeldet });
  fotoRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  dokumentRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  dateiabgleichRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  m365BenutzerRouten(app, { db, register, nurAngemeldet });
  ablageUmbenennenRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  aufbauRouten(app, { db, register, routen, langsam, nurAngemeldet });
  handbuchRouten(app, { db, register, version: e.version, routen, nurAngemeldet });
  prueferRouten(app, { db, register, routen, version: e.version, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  telefonRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });
  altdatenRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet, nachBefehlen: () => void verteilen() });
  altdbRouten(app, { db, register, nurAngemeldet });
  // Ein neuer Katalog und ein neues Programm stoßen eine Neuberechnung der Gebäudemodelle an – nach dem Einspielen und beim Start
  const nachrechnen = () => void modelleNachrechnen(db, register, { programm: `${e.version} ${e.stand ?? ''}`, nachBefehlen: () => void verteilen(), fehler: (version, grund) => app.log.error({ version, grund }, 'Gebäudemodell nicht nachgerechnet') })
    .then((n) => (n ? nachlauf.alles() : nachlauf.anstossen()))
    .catch((grund: unknown) => app.log.error({ grund }, 'Gebäudemodelle nachrechnen'));
  app.addHook('onListen', async () => nachrechnen());
  updateRouten(app, { db, register, version: e.version, umgebung: e.umgebung, nurAngemeldet, eingespielt: nachrechnen });
  sicherungRouten(app, { db, umgebung: e.umgebung, nurAngemeldet });
  projektpaketRouten(app, { db, register, nurAngemeldet, rechteVerteilen: () => void verteilen(true) });
  onedriveRouten(app, { db, register, umgebung: e.umgebung, nurAngemeldet });
  wikiAblageStarten(app, { db, register, umgebung: e.umgebung, nurAngemeldet });
  ablagepruefungRouten(app, db, { nurAngemeldet, umgebung: e.umgebung, schritte: ablageSchritte });
  nummerRouten(app, { db, nurAngemeldet });
  nachschlagRouten(app, { db, register, nurAngemeldet });
  uebernahmeRouten(app, { db, register, nurAngemeldet, nachBefehlen: () => void verteilen() });

  app.get('/api/strom', { preHandler: nurAngemeldet }, async (req, reply) => {
    const q = Number((req.query as { seit?: string }).seit ?? 0);
    // die auf dem Gerät geöffneten Projekte mit ihrem Stand: „<Kennung>:<Stand>,…“
    const bestand: Geraetebestand = { objekte: jeProjektObjekte(register), projekte: {} };
    for (const teil of String((req.query as { projekte?: string }).projekte ?? '').split(',')) { const [p, s] = teil.split(':'); if (p && KENNUNG.test(p) && Number.isFinite(Number(s))) bestand.projekte[p] = Number(s); }
    const letzte = Number(req.headers['last-event-id'] ?? 0);
    const seit = Math.max(Number.isFinite(q) ? q : 0, Number.isFinite(letzte) ? letzte : 0);
    reply.hijack();
    const r = reply.raw;
    r.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    r.write('retry: 2000\n\n');
    const wer = req.benutzer!;
    const g: Geraet = { r, wer, pos: 0, bestand };
    await nacheinander(async () => {
      // Erst alles nachliefern, was dem Gerät fehlt, dann hängt es am Live-Strom.
      g.pos = await stand(db);
      await nachliefern(g, seit);
      r.write(`event: aktuell\ndata: ${JSON.stringify({ kennung: dbKennung })}\n\n`);   // eine andere Kennung (z. B. nach dem Zurückspielen einer Sicherung): das Gerät lädt neu
      geraete.add(g);
    });
    req.raw.on('close', () => geraete.delete(g));
    // Woran das Gerät merkt, dass sich seine Rechte geändert haben, während es nicht verbunden war (28.12.2026) – „rechte“ geht nur an verbundene. Erst, wenn es
    // am Strom hängt, und außerhalb der Reihe: Was sich ab jetzt ändert, kommt als „rechte“, und niemand wartet, bis alle nachgesehen sind.
    r.write(`event: sicht\ndata: ${JSON.stringify({ sicht: (await anm.meineRechte(db, register, wer)).sichtKennung })}\n\n`);
  });

  // Wer gerade angemeldet ist (ein offener Live-Strom) – nur die Kennungen, z. B. „gerade angemeldet“ beim Einladen zum Skizzieren
  app.get('/api/angemeldet', { preHandler: nurAngemeldet }, async () => ({ ids: [...new Set([...geraete].map((g) => g.wer.id))] }));

  // ---------- Oberfläche ----------
  if (e.uiVerzeichnis && existsSync(e.uiVerzeichnis)) {
    await app.register(statisch, {
      root: e.uiVerzeichnis,
      setHeaders(res, pfad) {
        if (pfad.includes('/assets/')) res.header('Cache-Control', 'public, max-age=31536000, immutable');
        else res.header('Cache-Control', 'no-cache');
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ fehler: 'Nicht gefunden' });
    });
  }
  return app;
}
