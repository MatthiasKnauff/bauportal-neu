// Übernahme aus dem bisherigen Bautagebuch: Dessen Export (eine JSON-Datei mit den Tabellen projects, reports, items,
// images, contacts) wird in Objekte des neuen Bauportals übersetzt und über die gemeinsame Übernahme eingespielt –
// mit Vorschau, wiederholbar (jeder Eintrag trägt die Kennung seiner alten Zeile), ohne etwas doppelt anzulegen.
// Die Fotos selbst stecken nicht im Export; sie werden danach als Dateien nachgereicht und über ihren Namen zugeordnet.
// Aus dem alten Programm stammt hier nur das Datenformat, kein Code.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { SYSTEM, alsBenutzer, type Db } from './db';
import { nurAdmin } from './bereich';
import { Ablehnung, ALLES_GESEHEN, vorgangAusfuehren } from './protokoll';
import { pruefwertUebernehmen, type Benutzer } from './anmeldung';
import { ROLLEN, rolleId } from '../kern/rechte';
import { fotoAblegen } from './foto';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import { randomUUID } from 'node:crypto';
import { altplanLesen, type Altplan } from '../module/bauzeitenplan/austausch';
import { darstellungAusAlt, type AlteDarstellung } from '../kern/design';
import { festeKennung } from './grundausstattung';
import { MIT_ERLEDIGT } from '../module/bautagebuch/beipackzettel';
import { planUebernehmen } from './bauzeitenplan';
import { abgleicher, merken, type Vorschau, type Zahl } from './uebernahme';
import { bauherrZuordnen } from './grundausstattung';
import { textVon, jsonAus, tagAus } from '../kern/werttext';

type Alt = Record<string, unknown>;
interface Export { format?: number; tables?: Record<string, Alt[]> }
type Fest = { kennung: string; werte: Werte };
/** Standort des Projekts aus dem bisherigen Bauportal (lat/lon) – nur, wenn beide gültig sind (sonst leer: dann gilt die Anschrift). */
const koordinatenVon = (p: Record<string, unknown>) => {
  const lat = Number(p.lat), lon = Number(p.lon);
  return p.lat != null && p.lon != null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : { lat: null, lon: null };
};

export interface Uebersetzt { kontakte: Fest[]; projekte: Fest[]; berichte: (Fest & { projekt: string; bauleitung: string })[]; eintraege: (Fest & { bericht: string; firma: string })[]; bilder: { datei: string; bericht: string; beschriftung: string; reihe: number }[]; hinweise: string[] }

const ARTEN: Record<string, string> = { anwesende: 'anwesend', notizen: 'notiz', maengel: 'mangel', zu_erledigen: 'aufgabe', weisungen: 'weisung' };
const zahl = (w: unknown) => { const n = Number(textVon(w).replace(',', '.').replace(/[^\d.-]/g, '')); return textVon(w) && Number.isFinite(n) ? n : null; };
/** Kopf eines Befehls aus der Übernahme – gilt als gesehen, Herkunft „uebernahme“ */
const kopf = () => ({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'uebernahme' as const });

function wetter(lage: string, niederschlag: string): string {
  const t = `${lage} ${niederschlag}`.toLowerCase();
  if (t.includes('gewitter') || t.includes('sturm')) return 'sturm';
  if (t.includes('schnee')) return 'schnee';
  if (t.includes('regen')) return 'regen';
  if (t.includes('frost')) return 'frost';
  if (t.includes('heiter') || t.includes('sonn')) return 'sonnig';
  return /wolk|bedeckt|nebel|bewölkt/.test(t) ? 'bewoelkt' : '';
}

/** Übersetzt den Export in Einträge je Objekt. Reine Funktion – Verweise stehen noch als alte Kennungen da. */
export function altdatenLesen(roh: unknown): Uebersetzt {
  const t = (roh as Export)?.tables;
  if (!t || !Array.isArray(t.projects) || !Array.isArray(t.reports)) throw new Ablehnung('Das ist kein Export des Bautagebuchs (Datei „bautagebuch-…json“ aus Einstellungen → Export)');
  const hinweise: string[] = [];
  // Art: leer = Firma wie im bisherigen Bauportal, sonst eine feste oder eigene Art
  const kontakte = (t.contacts ?? []).filter((k) => textVon(k.name)).map((k): Fest => ({ kennung: `alt:kontakt:${k.id}`, werte: {
    name: textVon(k.name).slice(0, 300), art: textVon(k.art).replace(/\s+/g, ' ').trim().slice(0, 60) || 'firma', ansprechpartner: textVon(k.contact_person), gewerk: textVon(k.trade),
    strasse: textVon(k.street), plz: textVon(k.zip), ort: textVon(k.city), telefon: textVon(k.phone), mobil: textVon(k.mobile), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textVon(k.email)) ? textVon(k.email) : '', web: textVon(k.website), notiz: textVon(k.notes), ...kontaktZusatz(k) } }));
  const projekte = t.projects.filter((p) => textVon(p.name)).map((p): Fest => ({ kennung: `alt:projekt:${p.id}`, werte: {
    name: textVon(p.name), bauherr: textVon(p.client), strasse: textVon(p.street), plz: textVon(p.zip), ort: textVon(p.city), ordner: textVon(p.folder), ...koordinatenVon(p), status: Number(p.archived) ? 'archiviert' : 'aktiv' } }));
  const projektDa = new Set(projekte.map((p) => p.kennung));
  const berichte = t.reports.filter((r) => projektDa.has(`alt:projekt:${r.project_id}`) && tagAus(r.date)).map((r) => ({ kennung: `alt:bericht:${r.id}`, projekt: `alt:projekt:${r.project_id}`, bauleitung: textVon(r.site_manager), werte: {
    nummer: zahl(r.number), datum: tagAus(r.date), uhrzeit: /^\d{1,2}:\d{2}/.exec(textVon(r.time))?.[0] ?? '', titel: `Tagesbericht ${zahl(r.number) ?? ''}`.trim(),
    wetter: wetter(textVon(r.weather), textVon(r.precip)), temperatur: zahl(r.temp), luftfeuchte: zahl(r.humidity), wind: zahl(r.wind),
    aufgeraeumt: !!Number(r.chk_tidy), masskontrolle: !!Number(r.chk_measure), fotodoku: !!Number(r.chk_photos), firmen_angesprochen: !!Number(r.chk_firms) } as Werte }));
  const ohneDatum = t.reports.length - berichte.length;
  if (ohneDatum) hinweise.push(`${ohneDatum} Berichte ohne Datum oder ohne Projekt wurden ausgelassen.`);
  const berichtDa = new Set(berichte.map((b) => b.kennung));
  const namen = new Map(kontakte.map((k) => [String(k.werte.name).toLowerCase(), k.kennung]));
  const reihe = new Map<string, number>();
  let fremd = 0;
  const eintraege = (t.items ?? []).filter((i) => { const ok = berichtDa.has(`alt:bericht:${i.report_id}`) && ARTEN[textVon(i.kind)]; if (!ok) fremd++; return ok; }).sort((a, b) => Number(a.id) - Number(b.id)).map((i) => {
    const art = ARTEN[textVon(i.kind)]!, bericht = `alt:bericht:${i.report_id}`;
    const n = (reihe.get(bericht + art) ?? 0) + 1; reihe.set(bericht + art, n);
    // Firma: verknüpfter Kontakt, sonst der Name (bei Anwesenden steht er im Text, bei Mängeln und Weisungen im Feld „company“)
    const firmenname = art === 'anwesend' ? textVon(i.text) : textVon(i.company);
    const firma = i.contact_id != null ? `alt:kontakt:${i.contact_id}` : namen.get(firmenname.toLowerCase()) ?? '';
    return { kennung: `alt:eintrag:${i.id}`, bericht, firma, werte: {
      art, text: art === 'anwesend' ? [firma ? '' : firmenname, textVon(i.activity)].filter(Boolean).join(' – ') : [textVon(i.text), !firma && firmenname ? `(${firmenname})` : ''].filter(Boolean).join(' '),
      personen: art === 'anwesend' ? zahl(i.headcount) : null, frist: art === 'anwesend' ? '' : tagAus(i.due), erledigt: MIT_ERLEDIGT.includes(art) && !!Number(i.done), reihe: n } as Werte };
  });
  if (fremd) hinweise.push(`${fremd} Einträge aus Abschnitten, die es im neuen Bautagebuch nicht gibt, wurden ausgelassen.`);
  const bildreihe = new Map<string, number>();
  const bilder = (t.images ?? []).filter((b) => berichtDa.has(`alt:bericht:${b.report_id}`) && textVon(b.file)).sort((a, b) => Number(a.id) - Number(b.id)).map((b) => {
    const bericht = `alt:bericht:${b.report_id}`; const n = (bildreihe.get(bericht) ?? 0) + 1; bildreihe.set(bericht, n);
    return { datei: textVon(b.file), bericht, beschriftung: textVon(b.caption).slice(0, 300), reihe: n };
  });
  return { kontakte, projekte, berichte, eintraege, bilder, hinweise };
}

export async function altdatenPlanen(db: Db, register: Modulregister, wer: Benutzer, u: Uebersetzt): Promise<{ je: Record<string, Zahl>; hinweise: string[]; liste: Befehl[] }> {
  return alsBenutzer(db, wer, async (c) => {
    const { liste, je, ort, abgleichen } = abgleicher(c, register, {}, 'uebernahme', ['uebernahme']);
    const alt = (k: string) => k.startsWith('alt:');
    // Kontakte und Projekte, die es unter demselben Namen schon gibt, werden weitergeführt statt doppelt angelegt
    const gleicherName = (e: Fest, da: Record<string, unknown>[]) => da.find((x) => x.kennung === '' && String(x.name).toLowerCase() === String(e.werte.name).toLowerCase());
    await abgleichen('kontakt', u.kontakte, alt, gleicherName);
    await abgleichen('projekt', u.projekte, alt, gleicherName);
    const benutzer = new Map<string, string>((await c.query('select id, name from o_benutzer where not geloescht')).rows.map((b) => [String(b.name).toLowerCase(), b.id]));
    let ohneLeitung = 0;
    await abgleichen('tagesbericht', u.berichte.map((b) => {
      const leitung = [...new Set(b.bauleitung.split(/[,;/]+/).map((n) => benutzer.get(n.trim().toLowerCase())).filter(Boolean))].join(',');
      if (b.bauleitung && !leitung) ohneLeitung++;
      return { kennung: b.kennung, werte: { ...b.werte, projekt: ort.projekt!.get(b.projekt)!, bauleitung: leitung } };
    }), alt);
    const projektVon = new Map(u.berichte.map((b) => [b.kennung, ort.projekt!.get(b.projekt)!]));
    await abgleichen('bericht_eintrag', u.eintraege.map((e) => ({ kennung: e.kennung, werte: { ...e.werte, projekt: projektVon.get(e.bericht)!, bericht: ort.tagesbericht!.get(e.bericht)!, firma: (e.firma && ort.kontakt!.get(e.firma)) || null } })), alt);
    const behalten = Object.values(je).reduce((n, z) => n + z.behalten, 0);
    return { je, liste, hinweise: [
      !liste.length && 'Alles aus diesem Export ist schon im Bauportal – es gibt nichts zu übernehmen.',
      behalten && `${behalten} Einträge wurden im neuen Bauportal schon von Hand geändert. Sie bleiben, wie sie sind.`,
      ohneLeitung && `Bei ${ohneLeitung} Berichten steht als Bauleitung ein Name, den es hier nicht als Benutzer gibt – das Feld bleibt leer. (Erst die Benutzer anlegen, dann noch einmal übernehmen.)`,
      'Wer im alten Bautagebuch ein Projekt sehen durfte, steht nicht im Export. Die Mitglieder der Projekte trägst du unter Projekte ein; Büroleitung und Administrator:innen sehen alle.',
      u.bilder.length && `${u.bilder.length} Fotos gehören zu diesen Berichten. Sie werden im zweiten Schritt als Dateien nachgereicht.`,
      ...u.hinweise,
      'Alles Übernommene trägt die Marke „übernommen“. Die Übernahme lässt sich wiederholen: Sie ergänzt und ändert, legt aber nichts doppelt an.',
    ].filter((x): x is string => typeof x === 'string') };
  });
}

/** Anmeldung am alten Bautagebuch – danach holt `holen` Seiten mit dessen Sitzung. Adresse: bis einschließlich „/bautagebuch“. */
export async function altAnmelden(adresse: string, name: string, kennwort: string, abruf: typeof fetch = fetch): Promise<{ holen: (pfad: string) => Promise<Buffer> }> {
  let basis: URL;
  try { basis = new URL(adresse.trim().replace(/\/+$/, '') + '/'); } catch { throw new Ablehnung('Die Adresse des alten Bautagebuchs ist keine gültige Adresse'); }
  if (!/^https?:$/.test(basis.protocol)) throw new Ablehnung('Die Adresse muss mit https:// beginnen');
  const url = (pfad: string) => new URL(pfad.replace(/^\//, ''), basis);
  const nichtErreichbar = (e: unknown) => new Ablehnung(`Das alte Bautagebuch ist nicht erreichbar (${(e as Error).message})`);
  const r = await abruf(url('api/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, password: kennwort }), redirect: 'manual' }).catch((e) => { throw nichtErreichbar(e); });
  if (!r.ok) {
    const f = await r.json().catch(() => ({})) as { error?: string };
    throw new Ablehnung(`Anmeldung am alten Bautagebuch abgelehnt: ${f.error ?? `Fehler ${r.status}`}`);
  }
  const keks = r.headers.getSetCookie().map((k) => k.split(';')[0]).join('; ');
  return {
    async holen(pfad) {
      const a = await abruf(url(pfad), { headers: { cookie: keks }, redirect: 'manual' }).catch((e) => { throw nichtErreichbar(e); });
      if (!a.ok) throw new Ablehnung(a.status === 403 ? 'Das alte Bautagebuch gibt das nur Administrator:innen heraus – bitte mit einem Administrator-Konto anmelden' : `Das alte Bautagebuch antwortet mit Fehler ${a.status} (${pfad})`);
      return Buffer.from(await a.arrayBuffer());
    },
  };
}

/** Ein Foto einem übernommenen Bericht zuordnen und ablegen – egal ob hochgeladen oder vom alten Bautagebuch geholt. */
async function altFotoAblegen(db: Db, register: Modulregister, umgebung: string, wer: Benutzer, datei: string, original: Buffer, vorschau: Buffer): Promise<{ id: string; schon: boolean }> {
  const z = (await db.query('select a.datei, a.beschriftung, a.reihe, a.foto, t.id as bericht, t.projekt from kern_altbild a join o_tagesbericht t on t.kennung = a.bericht and not t.geloescht where a.datei = $1', [datei])).rows[0];
  if (!z) throw new Ablehnung('Dieses Foto gehört zu keinem übernommenen Bericht');
  if (z.foto) return { id: z.foto as string, schon: true };
  const f = await fotoAblegen(db, register, umgebung, wer, { projekt: z.projekt, bericht: z.bericht, name: z.datei, original, vorschau, beschriftung: z.beschriftung, kennung: `alt:bild:${z.datei}`, herkunft: 'uebernahme' });
  await db.query('update kern_altbild set foto = $2 where datei = $1', [z.datei, f.id]);
  return { id: f.id, schon: false };
}

/** Alle noch fehlenden Fotos vom alten Bautagebuch holen: das Original und dessen Vorschaubild (240 px, JPEG). */
export async function altFotosHolen(db: Db, register: Modulregister, umgebung: string, wer: Benutzer, quelle: { holen: (pfad: string) => Promise<Buffer> }, stand: { n: number; von: number; fehler: string[] }, danach: () => void): Promise<void> {
  const offen = (await db.query('select datei from kern_altbild where foto is null order by datei')).rows.map((r) => r.datei as string);
  stand.von = offen.length;
  for (const datei of offen) {
    stand.n++;
    try {
      const pfad = encodeURIComponent(datei);
      await altFotoAblegen(db, register, umgebung, wer, datei, await quelle.holen(`uploads/${pfad}`), await quelle.holen(`api/thumb/240/${pfad}`));
      if (stand.n % 20 === 0) danach();
    } catch (e) { stand.fehler.push(`${datei}: ${(e as Error).message}`); }
  }
  danach();
}

export function altdatenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e;

  // Der Export – als Datei oder vom alten Bautagebuch geholt – wird zur Vorschau. Übernommen wird über /api/uebernehmen;
  // danach ist gemerkt, welche Fotos zu welchem Bericht gehören, und bei einer Verbindung kommen sie gleich hinterher.
  type Stand = { n: number; von: number; fehler: string[]; fertig: boolean };
  let laeuft: Stand | null = null;
  const fotosStarten = (wer: Benutzer, quelle: Awaited<ReturnType<typeof altAnmelden>>) => {
    if (laeuft && !laeuft.fertig) return;
    const stand: Stand = (laeuft = { n: 0, von: 0, fehler: [], fertig: false });
    void altFotosHolen(db, e.register, e.umgebung, wer, quelle, stand, e.nachBefehlen).catch((x) => { stand.fehler.push((x as Error).message); }).finally(() => { stand.fertig = true; });
  };
  const vorschau = async (wer: Benutzer, roh: unknown, quelle?: Awaited<ReturnType<typeof altAnmelden>>) => {
    const u = altdatenLesen(roh);
    return merken(wer.id, await altdatenPlanen(db, e.register, wer, u), async () => {
      for (const b of u.bilder) await db.query('insert into kern_altbild (datei, bericht, beschriftung, reihe) values ($1,$2,$3,$4) on conflict (datei) do update set bericht = excluded.bericht, beschriftung = excluded.beschriftung, reihe = excluded.reihe', [b.datei, b.bericht, b.beschriftung, b.reihe]);
      if (quelle) fotosStarten(wer, quelle);
      // Bauherr:in aus dem Text des alten Projekts: einmal dem Kontakt zuordnen (Projektdaten wie bisher)
      if (await bauherrZuordnen(db, e.register)) e.nachBefehlen();
    });
  };
  app.post('/api/altdaten/vorschau', { preHandler: e.nurAngemeldet, bodyLimit: 300 * 1024 * 1024 }, async (req): Promise<Vorschau> => {
    nurAdmin(req);
    let roh: unknown;
    try { roh = JSON.parse((req.body as Buffer).toString('utf8')); } catch { throw new Ablehnung('Die Datei ist nicht lesbar (erwartet wird der JSON-Export des Bautagebuchs)'); }
    return vorschau(req.benutzer!, roh);
  });

  // Verbindung zum alten Bautagebuch: Adresse und Anmeldung – das Kennwort verschlüsselt, es geht nie zurück an den Browser
  const quelleLesen = async () => ({ adresse: (await geheimnisLesen(db, 'alt.adresse')) ?? '', name: (await geheimnisLesen(db, 'alt.name')) ?? '', kennwort: (await geheimnisLesen(db, 'alt.kennwort')) ?? '' });
  app.get('/api/altdaten/quelle', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const q = await quelleLesen();
    return { adresse: q.adresse, name: q.name, kennwortGesetzt: !!q.kennwort };
  });
  app.post('/api/altdaten/quelle', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { adresse?: string; name?: string; kennwort?: string };
    await geheimnisSetzen(db, 'alt.adresse', String(b.adresse ?? '').trim());
    await geheimnisSetzen(db, 'alt.name', String(b.name ?? '').trim());
    if (b.kennwort) await geheimnisSetzen(db, 'alt.kennwort', String(b.kennwort));
    return { ok: true };
  });
  const anmelden = async () => {
    const q = await quelleLesen();
    if (!q.adresse || !q.name || !q.kennwort) throw new Ablehnung('Erst Adresse, Anmeldename und Kennwort des alten Bautagebuchs eintragen');
    return altAnmelden(q.adresse, q.name, q.kennwort);
  };
  app.post('/api/altdaten/abholen', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    nurAdmin(req);
    const quelle = await anmelden();
    let roh: unknown;
    try { roh = JSON.parse((await quelle.holen('api/export')).toString('utf8')); } catch (x) { throw x instanceof Ablehnung ? x : new Ablehnung('Der Export des alten Bautagebuchs ist nicht lesbar'); }
    return vorschau(req.benutzer!, roh, quelle);
  });
  // Bauzeitenpläne der alten Gantt-App: dieselbe Anmeldung (gilt im alten Bauportal für alle Apps)
  app.post('/api/altdaten/plaene', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const q = await anmelden();
    let l: unknown;
    try { l = JSON.parse((await q.holen('../bauzeitenplan/api/projects')).toString('utf8')); } catch (x) { throw x instanceof Ablehnung ? x : new Ablehnung('Die Liste der Bauzeitenpläne ist nicht lesbar'); }
    const da = new Set((await db.query("select kennung from o_version where bereich = 'bauzeitenplan' and not geloescht and kennung like 'alt-gantt:%'")).rows.map((r) => r.kennung as string));
    return { plaene: (Array.isArray(l) ? l : []).map((p: Record<string, unknown>) => ({ id: String(p.id), name: String(p.name ?? ''), leistungen: Number(p.n ?? 0), geaendert: String(p.updated ?? ''), uebernommen: da.has(`alt-gantt:${p.id}`) })) };
  });
  app.post('/api/altdaten/plan', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    nurAdmin(req);
    const id = String((req.body as { id?: string } | undefined)?.id ?? '');
    if (!/^[\w-]{1,80}$/.test(id)) throw new Ablehnung('Welcher Plan?');
    const q = await anmelden();
    let alt: Altplan;
    try { alt = altplanLesen(JSON.parse((await q.holen(`../bauzeitenplan/api/projects/${encodeURIComponent(id)}`)).toString('utf8')), `alt-gantt:${id}:`); }
    catch (x) { throw x instanceof Ablehnung ? x : new Ablehnung(`Der Plan ist nicht lesbar (${(x as Error).message})`); }
    const plan = await alsBenutzer(db, req.benutzer!, async (c) => {
      const vorweg: Befehl[] = [], hinweise: string[] = [];
      // Projekt: das aus dem alten Bautagebuch übernommene, mit dem der Plan verknüpft war – sonst ein neues
      let projekt = (alt.bt !== null ? (await c.query('select id from o_projekt where kennung = $1 and not geloescht', [`alt:projekt:${alt.bt}`])).rows[0]?.id : undefined)
        ?? (await c.query('select id from o_projekt where kennung = $1 and not geloescht', [`alt-gantt:${id}`])).rows[0]?.id as string | undefined;
      if (!projekt) {
        projekt = randomUUID();
        vorweg.push({ ...kopf(), objekt: 'projekt', art: 'anlegen', objektId: projekt, werte: { name: alt.name, nummer: '', status: 'aktiv', bauherr: '', strasse: '', plz: '', ort: '', ordner: '', notiz: '', kennung: `alt-gantt:${id}` } });
        hinweise.push(alt.bt !== null ? 'Das verknüpfte Projekt des alten Bautagebuchs ist noch nicht übernommen – der Plan kommt in ein neues Projekt. Erst das Bautagebuch übernehmen, dann landet er beim richtigen Projekt.' : `Der Plan war mit keinem Projekt verknüpft – er kommt in ein neues Projekt „${alt.name}“.`);
      }
      let version = (await c.query("select id from o_version where projekt = $1 and bereich = 'bauzeitenplan' and kennung = $2 and not geloescht", [projekt, `alt-gantt:${id}`])).rows[0]?.id as string | undefined;
      if (!version) {
        version = randomUUID();
        const andere = (await c.query("select count(*)::int as n from o_version where projekt = $1 and bereich = 'bauzeitenplan' and not geloescht", [projekt])).rows[0].n as number;
        vorweg.push({ ...kopf(), objekt: 'version', art: 'anlegen', objektId: version, werte: { projekt, bereich: 'bauzeitenplan', name: `Übernommen: ${alt.name}`.slice(0, 120), gueltig: andere === 0, notiz: '', kennung: `alt-gantt:${id}` } });
      }
      const r = await planUebernehmen(c, e.register, { projekt, version }, alt, `alt-gantt:${id}:`);
      const neu = (o: string) => (vorweg.some((b) => b.objekt === o) ? { [o]: { neu: 1, geaendert: 0, entfernt: 0, unveraendert: 0, behalten: 0 } } : {});
      return { je: { ...neu('projekt'), ...neu('version'), ...r.je }, hinweise: [...hinweise, ...r.hinweise], liste: [...vorweg, ...r.liste] };
    });
    return merken(req.benutzer!.id, plan);
  });
  // Darstellung je Person (Umzug, 26.11.2026): das bisherige Bauportal gibt sie der Verwaltung heraus; zugeordnet über den Namen
  // (oder Anmeldenamen) der Person. Wer hier noch nicht angelegt ist, steht im Hinweis.
  app.post('/api/altdaten/darstellung', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    nurAdmin(req);
    const q = await anmelden();
    let l: { name: string; email?: string; admin?: boolean; aktiv?: boolean; rolle?: string; pruefwert?: string; darstellung: AlteDarstellung }[];
    try { l = (JSON.parse((await q.holen('api/bp/umzug/benutzer')).toString('utf8')) as { benutzer?: typeof l }).benutzer ?? []; }
    catch (x) { throw x instanceof Ablehnung ? x : new Ablehnung('Das bisherige Bauportal gibt die Benutzer noch nicht heraus (es braucht dort den Stand vom 26.11.2026)'); }
    // Benutzer: wer fehlt, wird angelegt (Rolle wie bisher, gesperrt, wenn dort inaktiv); das Kennwort kommt als Prüfwert mit
    // (Entscheidung 26.11.2026) – alle melden sich mit ihrem bisherigen Kennwort an. Dazu je Person die Darstellung.
    // Die Darstellung gehört der Person (eigenFeld): Die Verwaltung darf die der anderen weder sehen noch anlegen – beim Umzug
    // legt das System sie an (wie bei der Einrichtung), nachdem die Benutzer angelegt sind; die eigene geht den üblichen Weg
    // (kommt so sofort an). Gelesen wird deshalb als System.
    const pruefwerte: [string, string][] = [], darstellungen: Befehl[] = [];
    const plan = await alsBenutzer(db, SYSTEM, async (c) => {
      const liste: Befehl[] = [];
      let neu = 0, geaendert = 0, gleich = 0, neuB = 0, gleichB = 0;
      const benutzer = (await c.query("select id, name, anmeldename, coalesce(email, '') as email from o_benutzer where not geloescht")).rows as { id: string; name: string; anmeldename: string; email?: string }[];
      const mailVon = (a: { email?: string }) => (String(a.email ?? '').trim().includes('@') ? String(a.email).trim() : '');
      for (const a of l) {
        const n = String(a.name ?? '').trim().toLowerCase();
        if (!n || n === 'admin') continue;
        let b = benutzer.find((x) => String(x.name).toLowerCase() === n || String(x.anmeldename).toLowerCase() === n);
        if (!b) {
          b = { id: randomUUID(), name: String(a.name).trim(), anmeldename: n };
          // die E-Mail-Adresse kommt mit (Fehler 10.12.2026: sie fehlte – „Testmail an mich“, Kopie an mich, Erinnerungen und eigene Mails brauchen sie)
          liste.push({ ...kopf(), objekt: 'benutzer', art: 'anlegen', objektId: b.id, werte: { name: b.name, anmeldename: n, rolle: rolleAusAlt(a), gesperrt: a.aktiv === false, ...(mailVon(a) ? { email: mailVon(a) } : {}) } });
          neuB++;
        } else {
          // schon da: nur eine leere Adresse wird ergänzt – was hier eingetragen ist, bleibt (wie überall in der Übernahme)
          if (mailVon(a) && !String(b.email ?? '').trim()) liste.push({ ...kopf(), objekt: 'benutzer', art: 'aendern', objektId: b.id, werte: { email: mailVon(a) } });
          gleichB++;
        }
        if (a.pruefwert) pruefwerte.push([b.id, a.pruefwert]);
        const { design, werte } = darstellungAusAlt(a.darstellung ?? {});
        const w = { ...werte, design: festeKennung(`design:${design}`) };
        const da = (await c.query('select * from o_design_wahl where benutzer = $1 and not geloescht', [b.id])).rows[0] as Record<string, unknown> | undefined;
        const ziel = b.id === req.benutzer!.id ? liste : darstellungen;
        if (!da) { ziel.push({ ...kopf(), objekt: 'design_wahl', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: b.id, ...w } }); neu++; continue; }
        const anders = Object.fromEntries(Object.entries(w).filter(([k, v]) => String(da[k] ?? '') !== String(v ?? '')));
        if (Object.keys(anders).length) { ziel.push({ ...kopf(), objekt: 'design_wahl', art: 'aendern', objektId: String(da.id), werte: anders }); geaendert++; } else gleich++;
      }
      return { je: { benutzer: { neu: neuB, geaendert: 0, entfernt: 0, unveraendert: gleichB, behalten: 0 }, design_wahl: { neu, geaendert, entfernt: 0, unveraendert: gleich, behalten: 0 } },
        hinweise: pruefwerte.length ? [`Kennwörter: ${pruefwerte.length} Personen melden sich mit ihrem bisherigen Kennwort an (wer hier schon eines hat, behält es).`] : [], liste };
    });
    return merken(req.benutzer!.id, plan, async () => {
      if (darstellungen.length) await vorgangAusfuehren(db, e.register, SYSTEM, darstellungen);
      for (const [id, w] of pruefwerte) await pruefwertUebernehmen(db, id, w);
    });
  });
  app.post('/api/altdaten/fotos-holen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    fotosStarten(req.benutzer!, await anmelden());
    return { ok: true };
  });

  // Schritt 2: Fotos nachreichen
  app.get('/api/altdaten/fotos', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const r = (await db.query('select datei, foto is not null as da from kern_altbild order by datei')).rows as { datei: string; da: boolean }[];
    return { offen: r.filter((x) => !x.da).map((x) => x.datei), erledigt: r.filter((x) => x.da).length, laeuft };
  });
  app.post('/api/altdaten/foto', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { datei?: string; original?: string; vorschau?: string };
    const f = await altFotoAblegen(db, e.register, e.umgebung, req.benutzer!, String(b.datei ?? ''), Buffer.from(String(b.original ?? ''), 'base64'), Buffer.from(String(b.vorschau ?? ''), 'base64'));
    if (!f.schon) e.nachBefehlen();
    return f;
  });
}

/** Rolle aus dem bisherigen Bauportal: Verwaltung → Administrator:in, gleichnamige Rollen bleiben, sonst Mitarbeiter:in. */
function rolleAusAlt(a: { admin?: boolean; rolle?: string }): string {
  if (a.admin) return rolleId('admin');
  const r = String(a.rolle ?? '');
  return rolleId(ROLLEN.some((x) => x.name === r) ? r : r === 'gf' ? 'bueroleitung' : 'mitarbeiter');
}

/** Die Angaben, die das bisherige Bauportal je Kontakt im Feld „extra“ führt (Ansprechpartner zerlegt, Firma / Rechnung), dazu Funktion und Stichwörter. */
function kontaktZusatz(k: Alt): Werte {
  const x = jsonAus<Record<string, unknown>>(textVon(k.extra), {});
  const t = (n: string) => textVon(x[n]);
  const zahl = Number(t('mitarbeiter'));
  return {
    anrede: ['Herr', 'Frau'].includes(t('ap_anrede')) ? t('ap_anrede') : '', titel: t('ap_titel'), zusatz: t('ap_zusatz'), funktion: textVon(k.role),
    ist_firma: t('ist_firma') === 'ja', rechtsform: t('rechtsform'), sitz: t('sitz'), hrb: t('hrb'), mitarbeiter: t('mitarbeiter') && Number.isFinite(zahl) ? zahl : null,
    ustid: t('ustid'), rechnung: t('rechnung'), oeffentlich: t('oeffentlich') === 'ja',
    stichworte: textVon(k.stichworte), tags: textVon(k.tags), ...(t('amt') && !textVon(k.trade) ? { gewerk: t('amt') } : {}),
  };
}
