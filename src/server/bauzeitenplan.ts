// Bauzeitenplan auf dem Server: der Ausdruck als PDF (dieselben Seiten wie die Vorschau, über den Druckdienst) und das
// Ablegen im Projektordner. Gelesen wird als der Benutzer – wer den Plan nicht sehen darf, bekommt auch keinen Ausdruck.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { KENNUNG, type Werte } from '../kern/modell';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { STANDARD, planDruck, type Druckoptionen, type Plandaten } from '../module/bauzeitenplan/druck';
import { planAus, type Plan } from '../module/bauzeitenplan/plan';
import { alsBenutzer, tabelle, type Db, type Verbindung } from './db';
import { Ablehnung, ALLES_GESEHEN } from './protokoll';
import type { Benutzer } from './anmeldung';
import { pdfAus, werteAus } from './druck';
import { Dienstfehler, ablageHindernis, ablegen, ordnerZurRolle, type Projektdaten } from './ablage';
import { ortSuchen } from './wetter';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Befehl } from '../kern/befehl';
import { altplanLesen, type Altplan } from '../module/bauzeitenplan/austausch';
import { assistent, katalogAus, type Angaben } from '../module/bauzeitenplan/assistent';
import { planMitTeilen, type TeilArt } from '../module/bauzeitenplan/teile';
import { abgleicher, merken, type Vorschau, type Zahl } from './uebernahme';
import { heuteIso } from '../kern/datum';

export async function planLaden(db: Db, register: Modulregister, wer: Benutzer, version: string): Promise<{ plan: Plan; projekt: string; projektName: string; versionName: string; buero: string; projektdaten: Projektdaten; nummer: string }> {
  if (!KENNUNG.test(version)) throw new Ablehnung('Version fehlt');
  const d = await alsBenutzer(db, wer, async (c) => {
    const v = (await c.query("select id, projekt, name from o_version where id = $1 and bereich = 'bauzeitenplan' and not geloescht", [version])).rows[0];
    if (!v) throw new Ablehnung('Diese Version des Bauzeitenplans gibt es nicht');
    const lies = async (o: string) => (await c.query(`select * from ${tabelle(o)} where version = $1 and not geloescht`, [version])).rows.map((z) => ({ id: z.id as string, werte: werteAus(register.modell(o)!, z) }));
    const p = (await c.query('select name, nummer, strasse, plz, ort, ordner from o_projekt where id = $1', [v.projekt])).rows[0] ?? {};
    const buero = (await c.query('select name from o_buero where id = $1', [BUERO_ID])).rows[0]?.name as string | undefined;
    return { v, p, buero: buero ?? '', vorgaenge: await lies('vorgang'), links: await lies('verknuepfung'), zeitplan: (await lies('zeitplan'))[0]?.werte as Werte | undefined, frei: await lies('freier_tag') };
  });
  let land = '';
  if (!d.zeitplan?.bundesland && (d.p.ort || d.p.plz)) { try { land = (await ortSuchen([d.p.strasse, [d.p.plz, d.p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '))).land; } catch { /* ohne Land: bundesweite Feiertage */ } }
  const plan = planAus({ vorgaenge: d.vorgaenge, links: d.links, zeitplan: d.zeitplan, frei: d.frei, land, heute: heuteIso() });
  return { plan, projekt: d.v.projekt, projektName: [d.p.nummer, d.p.name].filter(Boolean).join(' · '), versionName: d.v.name, buero: d.buero, projektdaten: d.p, nummer: String(d.p.nummer ?? '') };
}

export const plandaten = (l: Awaited<ReturnType<typeof planLaden>>): Plandaten => ({
  titel: `Bauzeitenplan ${l.projektName}`, unter: `Version „${l.versionName}“`, buero: l.buero, zeilen: l.plan.zeilen, links: l.plan.links,
  kal: l.plan.kal, ende: l.plan.erg.endeDatum, heute: heuteIso(),
});

const optionen = (o: unknown): Druckoptionen => ({ ...STANDARD, ...((o && typeof o === 'object' ? o : {}) as Partial<Druckoptionen>) });
const dateiname = (l: Awaited<ReturnType<typeof planLaden>>) => `Bauzeitenplan ${l.projektName} ${l.versionName} ${heuteIso()}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');

/** Notizen je Abschnitt des Planungsassistenten bleiben beim Übernehmen erhalten (sie stehen nur am Kalender, nicht in den Angaben). */
function alteNotizen(json: unknown): unknown { try { return (JSON.parse(String(json || '{}')) as { notizen?: unknown }).notizen; } catch { return undefined; } }

export function bauzeitenplanRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/bauzeitenplan/pdf', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { version?: string; optionen?: unknown };
    const l = await planLaden(e.db, e.register, req.benutzer!, String(b.version ?? ''));
    const pdf = await pdfAus(planDruck(plandaten(l), optionen(b.optionen)).html);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(dateiname(l))}`).send(pdf);
  });
  app.post('/api/bauzeitenplan/ablegen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { version?: string; optionen?: unknown };
    const l = await planLaden(e.db, e.register, req.benutzer!, String(b.version ?? ''));
    const hindernis = await ablageHindernis(e.db, e.umgebung, l.projektdaten);
    if (hindernis) throw new Ablehnung(hindernis);
    try {
      const rolle = e.register.ablagerolle('bauzeitenplan')!;
      const unterordner = await alsBenutzer(e.db, req.benutzer!, (c) => ordnerZurRolle(c, rolle, { projekt: l.projekt }, { projekt: l.nummer, datum: heuteIso() }));
      const wo = await ablegen(e.db, { umgebung: e.umgebung, projekt: l.projekt, projektdaten: l.projektdaten, unterordner, name: dateiname(l), daten: await pdfAus(planDruck(plandaten(l), optionen(b.optionen)).html) });
      return { pfad: wo.pfad };
    } catch (err) { if (err instanceof Dienstfehler) return reply.code(err.status).send({ fehler: err.message }); throw err; }
  });
}

/**
 * Einen Plan (aus der Gantt-App oder einer Sicherung) in eine Version übernehmen – über die gemeinsame Übernahme:
 * Vorschau, wiederholbar, von Hand Geändertes bleibt. vor: Anfang der Kennungen dieser Quelle.
 */
export async function planUebernehmen(c: PoolClient, register: Modulregister, ziel: { projekt: string; version: string }, alt: Altplan, vor: string): Promise<{ je: Record<string, Zahl>; hinweise: string[]; liste: Befehl[] }> {
  const { liste, je, ort, abgleichen } = abgleicher(c, register, ziel, 'uebernahme', ['uebernahme']);
  const meins = (k: string) => k.startsWith(vor);
  // Kalender: je Version einer – vorhandenen weiterführen
  const zp = (await c.query('select * from o_zeitplan where version = $1 and not geloescht order by id limit 1', [ziel.version])).rows[0];
  const kopf = () => ({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'uebernahme' });
  const zw: Werte = { anfang: alt.zeitplan.anfang, arbeitswoche: alt.zeitplan.arbeitswoche, bundesland: alt.zeitplan.bundesland };
  if (!zp) { liste.push({ ...kopf(), objekt: 'zeitplan', art: 'anlegen', objektId: randomUUID(), werte: { ...ziel, ...zw, notiz: '' } }); je.zeitplan = { neu: 1, geaendert: 0, entfernt: 0, unveraendert: 0, behalten: 0 }; }
  else {
    const anders = Object.fromEntries(Object.entries(zw).filter(([k, w]) => String(zp[k] ?? '') !== String(w ?? '')));
    if (Object.keys(anders).length) liste.push({ ...kopf(), objekt: 'zeitplan', art: 'aendern', objektId: zp.id, werte: anders });
    je.zeitplan = { neu: 0, geaendert: Object.keys(anders).length ? 1 : 0, entfernt: 0, unveraendert: Object.keys(anders).length ? 0 : 1, behalten: 0 };
  }
  const fremd = (await c.query('select count(*)::int as n from o_vorgang where version = $1 and not geloescht and not kennung like $2', [ziel.version, `${vor}%`])).rows[0].n as number;
  await abgleichen('freier_tag', alt.frei, meins);
  await abgleichen('vorgang', alt.vorgaenge, meins);
  await abgleichen('verknuepfung', alt.links.map((l) => ({ kennung: l.kennung, werte: () => ({ ...l.werte, von: ort.vorgang!.get(l.von)!, nach: ort.vorgang!.get(l.nach)! }) })), meins);
  return { je, liste, hinweise: [
    ...(fremd ? [`In dieser Version stehen schon ${fremd} Leistungen, die nicht aus dieser Quelle stammen – sie bleiben, die übernommenen kommen dazu. Für einen sauberen Stand vorher eine leere Version anlegen.`] : []),
    ...alt.hinweise,
    'Alles Übernommene trägt die Marke „übernommen“. Die Übernahme lässt sich wiederholen: Von Hand Geändertes bleibt, nichts wird doppelt angelegt.',
  ] };
}

/** Version des Bauzeitenplans, in die geschrieben werden soll – mit ihrem Projekt; nur, wenn die Person dort Vorgänge ändern darf. */
async function versionZumSchreiben(c: Verbindung, version: string): Promise<{ projekt: string }> {
  const v = (await c.query("select projekt from o_version where id = $1 and bereich = 'bauzeitenplan' and not geloescht", [version])).rows[0] as { projekt: string } | undefined;
  if (!v) throw new Ablehnung('Diese Version des Bauzeitenplans gibt es nicht');
  if (!(await c.query("select bp_darf('vorgang', 'schreiben', $1) as d", [v.projekt])).rows[0].d) throw new Ablehnung('Dazu fehlt dir das Recht');
  return v;
}

export function planEinlesenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  // Plan aus einer Datei (Gantt-App oder Sicherung) in die gewählte Version – Vorschau, übernommen wird über /api/uebernehmen
  app.post('/api/bauzeitenplan/einlesen', { preHandler: e.nurAngemeldet, bodyLimit: 30 * 1024 * 1024 }, async (req): Promise<Vorschau> => {
    const b = (req.body ?? {}) as { version?: string; inhalt?: string };
    if (!KENNUNG.test(b.version ?? '')) throw new Ablehnung('Version fehlt');
    let alt: Altplan;
    try { alt = altplanLesen(JSON.parse(String(b.inhalt ?? '')), 'datei:'); } catch (x) { throw new Ablehnung(x instanceof SyntaxError ? 'Die Datei ist nicht lesbar (erwartet wird ein Bauzeitenplan als .gantt- oder .json-Datei)' : (x as Error).message); }
    const plan = await alsBenutzer(e.db, req.benutzer!, async (c) => {
      const v = await versionZumSchreiben(c, b.version!);
      return planUebernehmen(c, e.register, { projekt: v.projekt, version: b.version! }, alt, 'datei:');
    });
    return merken(req.benutzer!.id, plan);
  });
}

/**
 * Planungsassistent: die Angaben (aus dem Gebäudemodell, im Dialog ergänzt) → Leistungen, Dauern, Abfolge → Übernahme
 * in die Version. Wiederholbar: Was der Assistent angelegt hat, passt sich an; was von Hand geändert wurde, bleibt.
 */
export function assistentRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/bauzeitenplan/assistent', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    const b = (req.body ?? {}) as { version?: string; angaben?: Angaben };
    if (!KENNUNG.test(b.version ?? '') || !b.angaben || typeof b.angaben !== 'object') throw new Ablehnung('Version und Angaben fehlen');
    const a = angabenPruefen(b.angaben);
    const plan = await alsBenutzer(e.db, req.benutzer!, async (c) => {
      const v = await versionZumSchreiben(c, b.version!);
      const vorlagen = (await c.query('select * from o_leistungsvorlage where not geloescht')).rows.map((z) => ({ werte: werteAus(e.register.modell('leistungsvorlage')!, z) }));
      const regeln = (await c.query('select * from o_planregel where not geloescht')).rows.map((z) => ({ werte: werteAus(e.register.modell('planregel')!, z) }));
      if (!vorlagen.length || !regeln.length) throw new Ablehnung('Der Assistent braucht die Kataloge „Leistungen für den Bauzeitenplan“ und „Regeln des Planungsassistenten“ – bitte unter Verwaltung → Updates einspielen');
      const kat = katalogAus(vorlagen, regeln), as = assistent(kat, a), p = planMitTeilen(kat, a);
      if (!as || !p) throw new Ablehnung('Diese Gebäudeart kennt der Katalog nicht');
      // Firma aus den Beteiligten des Projekts, wenn deren Aufgabe zum Gewerk passt
      const firmen = (await c.query('select pk.kontakt, pk.aufgabe, k.name from o_projekt_kontakt pk join o_kontakt k on k.id = pk.kontakt where pk.projekt = $1 and not pk.geloescht and not k.geloescht', [v.projekt])).rows as { kontakt: string; aufgabe: string; name: string }[];
      const firma = (gw: string) => (gw ? firmen.find((f) => f.aufgabe && (f.aufgabe.toLowerCase() === gw.toLowerCase() || f.aufgabe.toLowerCase().includes(gw.toLowerCase()))) : undefined);
      const zp = (await c.query('select * from o_zeitplan where version = $1 and not geloescht order by id limit 1', [b.version])).rows[0];
      const alt: Altplan = {
        name: as.bauart.n, zeitplan: { anfang: zp?.anfang ? String(zp.anfang).slice(0, 10) : heuteIso(), arbeitswoche: String(zp?.arbeitswoche ?? '5'), bundesland: String(zp?.bundesland ?? '') },
        frei: [], bt: null, hinweise: [],
        vorgaenge: p.zeilen.map((z) => { const f = firma(String(z.werte.gewerk ?? '')); return { kennung: z.kennung, werte: { ...z.werte, ...(f ? { firma: f.kontakt, unternehmer: f.name } : {}) } }; }),
        links: p.links,
      };
      const r = await planUebernehmen(c, e.register, { projekt: v.projekt, version: b.version! }, alt, 'assistent:');
      // die Angaben bleiben am Kalender der Version – der Assistent öffnet beim nächsten Mal mit ihnen
      const merk = JSON.stringify({ geb: a.geb, mass: a.mass, ber: a.ber, denkmal: a.denkmal, flaeche: a.flaeche, einheiten: a.einheiten, geschosse: a.geschosse, dg: a.dg, takt: a.takt, wahl: a.wahl, auswahl: a.auswahl, dauern: a.dauern, faktor: a.faktor, eigene: a.eigene, reihenfolge: a.reihenfolge, geschossweise: a.geschossweise, planung: a.planung, zusammenfassen: a.zusammenfassen, notizen: alteNotizen(zp?.assistent) });
      const zpBefehl = r.liste.find((x) => x.objekt === 'zeitplan');
      if (zpBefehl?.werte) zpBefehl.werte.assistent = merk;
      else if (zp && zp.assistent !== merk) r.liste.unshift({ id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'zeitplan', art: 'aendern', objektId: zp.id, werte: { assistent: merk } });
      return { ...r, hinweise: [
        (a.teile?.length ?? 0) > 1 ? `Bauart: ${as.bauart.n} · ${a.teile!.length} Gebäudeteile (${a.teile!.map((t) => t.n).join(', ')}) mit je eigenem Ablauf, dazu „Gemeinsames“. Die Dauern sind Richtwerte aus Mengen und Fläche – im Plan änderbar.`
          : `Bauart: ${as.bauart.n} · ${as.auswahl().size} Leistungen${as.einheiten > 1 ? ` in ${as.einheiten} Einheiten (${a.takt === 'versetzt' ? 'im Takt' : 'parallel'})` : ''}. Die Dauern sind Richtwerte aus Mengen und Fläche – im Plan änderbar.`,
        ...(firmen.length ? [] : ['Firmen kommen aus den Beteiligten des Projekts (Aufgabe = Gewerk) – noch ist niemand beteiligt.']),
        ...r.hinweise.filter((h) => !h.startsWith('Alles Übernommene')),
        'Was der Assistent anlegt, trägt die Marke „übernommen“. Erneut aufrufen passt den Plan an; von Hand Geändertes bleibt.',
      ] };
    });
    return merken(req.benutzer!.id, plan);
  });
}

const TEIL_ARTEN: TeilArt[] = ['haupt', 'bestand', 'anbau', 'aufstock', 'neu'];
/** Angaben aus dem Browser: nur bekannte Felder, Zahlen als Zahlen; Gebäudeteile je mit ihren eigenen Angaben (höchstens 12). */
function angabenPruefen(x: Angaben, tiefe = 0): Angaben {
  const liste = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length < 60).slice(0, 400) : []);
  const zahl = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
  const obj = <T,>(v: unknown, f: (w: unknown) => T): Record<string, T> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).slice(0, 400).map(([k, w]) => [k.slice(0, 60), f(w)])) : {});
  return {
    geb: String(x.geb ?? 'ef').slice(0, 10), mass: liste(x.mass), ber: liste(x.ber), denkmal: x.denkmal === true,
    flaeche: zahl(x.flaeche), einheiten: Math.min(200, zahl(x.einheiten)), geschosse: Math.min(60, zahl(x.geschosse)), dg: String(x.dg ?? '').slice(0, 10), takt: x.takt === 'parallel' ? 'parallel' : 'versetzt',
    wahl: obj(x.wahl, (w) => String(w).slice(0, 20)), mengen: obj(x.mengen, zahl) as Angaben['mengen'],
    ...(Array.isArray(x.auswahl) ? { auswahl: liste(x.auswahl) } : {}), ...(x.dauern ? { dauern: obj(x.dauern, zahl) } : {}),
    ...(Array.isArray(x.reihenfolge) ? { reihenfolge: liste(x.reihenfolge) } : {}),
    ...(zahl(x.faktor) > 0 ? { faktor: Math.min(5, Math.max(0.2, zahl(x.faktor))) } : {}),
    ...(Array.isArray(x.eigene) ? { eigene: x.eigene.slice(0, 100).filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id.startsWith('eigen:') && typeof e.n === 'string' && e.n.trim())
      .map((e) => ({ id: e.id.slice(0, 60), n: e.n.trim().slice(0, 120), ph: String(e.ph ?? '').slice(0, 60), d: Math.min(999, Math.max(1, Math.round(zahl(e.d)) || 1)), gw: String(e.gw ?? '').slice(0, 60) })) } : {}),
    ...(zahl(x.abGeschoss) > 0 ? { abGeschoss: Math.min(30, Math.round(zahl(x.abGeschoss))) } : {}),
    ...(x.geschossweise === true ? { geschossweise: true } : {}), ...(x.planung === false ? { planung: false } : {}), ...(x.zusammenfassen === false ? { zusammenfassen: false } : {}),
    ...(!tiefe && Array.isArray(x.teile) ? { teile: x.teile.slice(0, 12).filter((t) => t && typeof t === 'object' && typeof t.k === 'string' && t.angaben && typeof t.angaben === 'object')
      .map((t) => { const { takt: _t, teile: _x, ...an } = angabenPruefen({ ...(t.angaben as Angaben) }, 1); return { k: t.k.slice(0, 60), n: String(t.n ?? '').slice(0, 120), art: TEIL_ARTEN.includes(t.art) ? t.art : 'neu', angaben: an }; }) } : {}),
  };
}
