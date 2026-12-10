// Vor Ort erkennen (wie bisher): Das iPhone meldet über einen Kurzbefehl (Automation „CarPlay verbunden/getrennt“ oder zu festen Zeiten)
// den Standort. Liegt er in der Arbeitszeit nahe einer Baustelle, merkt sich das Bauportal nur „vor Ort: Projekt, Tag, von–bis“ – die
// Koordinaten selbst werden nicht gespeichert. Fehlt für den Tag der Tagesbericht, legt es ihn an (Nummer, Uhrzeit, Bauleitung, Wetter).
// CarPlay verbindet = Einsteigen: Fahrt läuft (zeit_lauf); trennt = Aussteigen: Fahrt als Zeit, Richtung und Projekt aus dem Ziel.
// Angemeldet wird mit einem persönlichen Schlüssel in der Adresse des Kurzbefehls (Mein Konto → Vor Ort erkennen).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Modulregister } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { hm, minuten, ordnen, type Eintrag } from '../module/zeiten/rechnen';
import { VORORT_AB_WERK } from '../module/zeiten/beipackzettel';
import { SYSTEM, type Db } from './db';
import { ALLES_GESEHEN, Ablehnung, vorgangAusfuehren } from './protokoll';
import { abstand, ortSuchen, wetterFuer } from './wetter';
import { minuteBerlin } from './zeiten';
import { projektTitel } from '../kern/werttext';

const TOLERANZ = 60;   // Minuten vor bzw. nach der Arbeitszeit zählen Fahrten noch mit
const RICHTUNG: Record<string, string> = { hin: 'zur Baustelle', zurueck: 'zurück ins Büro', andere: 'Fahrt' };

type Ort = { lat: number; lon: number };
/** Lage einer Anschrift – einmal gesucht und gemerkt (kern_ort), damit nicht jede Meldung den Kartendienst fragt. */
async function lage(db: Db, anschrift: string): Promise<Ort | null> {
  if (!anschrift.trim()) return null;
  const r = (await db.query('select lat, lon from kern_ort where schluessel = $1', [anschrift])).rows[0] as Ort | undefined;
  if (r) return r.lat == null ? null : { lat: Number(r.lat), lon: Number(r.lon) };
  let o: Ort | null = null;
  try { const x = await ortSuchen(anschrift, true); o = { lat: x.lat, lon: x.lon }; } catch { o = null; }
  await db.query('insert into kern_ort (schluessel, lat, lon) values ($1, $2, $3) on conflict (schluessel) do update set lat = excluded.lat, lon = excluded.lon, geholt = now()', [anschrift, o?.lat ?? null, o?.lon ?? null]);
  return o;
}
const anschrift = (p: { strasse?: string; plz?: string; ort?: string }) => [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/** Nächste Baustelle im Umkreis (laufende Projekte mit Anschrift). */
async function baustelle(db: Db, o: Ort, radius: number): Promise<{ id: string; name: string } | null> {
  const P = (await db.query(`select id, name, nummer, strasse, plz, ort, lat, lon from "o_projekt" where not geloescht and status <> 'archiviert' and (lat is not null or strasse <> '' or ort <> '')`)).rows as ({ id: string; name: string; nummer: string; lat: number | null; lon: number | null } & { strasse: string; plz: string; ort: string })[];
  let best: { d: number; p: (typeof P)[number] } | null = null;
  for (const p of P) {
    // der gespeicherte Standort des Projekts (wie bisher) vor der Anschrift
    const l = p.lat != null && p.lon != null ? { lat: Number(p.lat), lon: Number(p.lon) } : await lage(db, anschrift(p)); if (!l) continue;
    const d = abstand(o.lat, o.lon, l.lat, l.lon);
    if (d <= radius && (!best || d < best.d)) best = { d, p };
  }
  return best ? { id: best.p.id, name: projektTitel(best.p) } : null;
}

interface Einst { an: boolean; von: string; bis: string; tage: string; radius: number; bericht: boolean; erinnern: boolean }
async function einstellung(db: Db, uid: string): Promise<Einst> {
  const r = (await db.query('select * from "o_vorort_einstellung" where benutzer = $1 and not geloescht limit 1', [uid])).rows[0] as Record<string, unknown> | undefined;
  if (!r) return { ...VORORT_AB_WERK };
  return { an: r.an === true, von: minuten(r.von) != null ? String(r.von) : VORORT_AB_WERK.von, bis: minuten(r.bis) != null ? String(r.bis) : VORORT_AB_WERK.bis,
    tage: String(r.tage ?? '') || VORORT_AB_WERK.tage, radius: Math.max(50, Math.min(2000, Number(r.radius) || VORORT_AB_WERK.radius)), bericht: r.bericht === true, erinnern: r.erinnern === true };
}

const bef = (objekt: string, art: Befehl['art'], objektId: string, werte?: Record<string, unknown>): Befehl => ({ id: randomUUID(), objekt, art, objektId, werte: werte as Befehl['werte'], gesehen: ALLES_GESEHEN });

/** Eine Zeit eintragen, wie die Oberfläche es tut: ordnen – die neue geht vor, was sie überdeckt, wird gekürzt. */
async function zeitBefehle(db: Db, uid: string, tag: string, neu: Eintrag & { km?: number }): Promise<Befehl[]> {
  const E = ((await db.query('select id, von, bis, projekt, art, notiz, quelle from "o_zeit_eintrag" where benutzer = $1 and tag = $2 and not geloescht', [uid, tag])).rows as Record<string, string>[])
    .map((r) => ({ id: r.id, von: r.von!, bis: r.bis!, projekt: r.projekt ?? '', art: r.art ?? 'sonst', notiz: r.notiz ?? '', quelle: r.quelle ?? 'hand' }));
  const takt = Number((await db.query('select takt from "o_zeit_einstellung" limit 1')).rows[0]?.takt) || 15;
  const id = randomUUID(), alt = new Map(E.map((e) => [e.id, e]));
  // Fahrten bleiben minutengenau (wie bisher) – ordnen rundet hier nur die anderen
  const { zeiten, weg } = ordnen([...E, { ...neu, id }], neu.quelle === 'unterwegs' ? 1 : takt, id);
  const B: Befehl[] = weg.filter((x) => alt.has(x)).map((x) => bef('zeit_eintrag', 'loeschen', x));
  for (const e of zeiten) {
    const a = e.id ? alt.get(e.id) : undefined, w = { von: e.von, bis: e.bis, projekt: e.projekt || null, art: e.art, notiz: e.notiz, quelle: e.quelle };
    if (!a) B.push(bef('zeit_eintrag', 'anlegen', e.id === id ? id : randomUUID(), { benutzer: uid, tag, ...w, ...(e.id === id && neu.km != null ? { km: neu.km } : {}) }));
    else if (a.von !== e.von || a.bis !== e.bis) B.push(bef('zeit_eintrag', 'aendern', a.id!, { von: e.von, bis: e.bis }));
  }
  return B;
}

/** Meldung vom Kurzbefehl → Text für die Mitteilung auf dem iPhone. */
export async function melden(db: Db, register: Modulregister, schluessel: string, latT: string, lonT: string, ereignis: string, jetzt = new Date()): Promise<{ status: number; text: string; geaendert: boolean }> {
  const k = (await db.query('select v.benutzer, b.name, b.gesperrt from kern_vorort v join "o_benutzer" b on b.id = v.benutzer where v.schluessel = $1 and not b.geloescht', [schluessel])).rows[0] as { benutzer: string; name: string; gesperrt: boolean } | undefined;
  if (!schluessel || !k) return { status: 403, text: 'Unbekannter Schlüssel – bitte den Kurzbefehl neu einrichten (Mein Konto → Vor Ort erkennen).', geaendert: false };
  if (k.gesperrt) return { status: 403, text: 'Konto gesperrt.', geaendert: false };
  const uid = k.benutzer, e = await einstellung(db, uid);
  if (!e.an) return { status: 200, text: 'Vor-Ort-Erkennung ist ausgeschaltet.', geaendert: false };
  const lat = Number(String(latT).replace(',', '.')), lon = Number(String(lonT).replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: 400, text: 'Kein Standort übermittelt.', geaendert: false };
  const zeit = minuteBerlin(jetzt), tag = zeit.slice(0, 10), uhr = zeit.slice(11), m = minuten(uhr)!;
  const wt = String((new Date(`${tag}T12:00:00Z`).getUTCDay() + 6) % 7);
  const imFenster = e.tage.split(',').includes(wt) && minuten(e.von)! - TOLERANZ <= m && m <= minuten(e.bis)! + TOLERANZ;
  const wer = { ...SYSTEM, name: `${k.name} (vor Ort)` };
  const lauf = (await db.query('select * from "o_zeit_lauf" where benutzer = $1 and not geloescht limit 1', [uid])).rows[0] as Record<string, string> | undefined;
  const B: Befehl[] = [];
  let fahrtText = '';
  if (ereignis === 'ein') {   // Einsteigen: Fahrt starten; eine andere laufende Zeit (Stoppuhr) bis jetzt eintragen
    if (!imFenster) return { status: 200, text: 'Außerhalb der Arbeitszeit – keine Fahrt erfasst.', geaendert: false };
    if (lauf?.fahrt) return { status: 200, text: `Fahrt läuft schon seit ${String(lauf.start).slice(11)}.`, geaendert: false };
    if (lauf) {
      if (String(lauf.start).slice(0, 10) === tag && minuten(String(lauf.start).slice(11))! < m) B.push(...await zeitBefehle(db, uid, tag, { von: String(lauf.start).slice(11), bis: uhr, projekt: lauf.projekt ?? '', art: lauf.art || 'sonst', notiz: lauf.notiz ?? '', quelle: 'stoppuhr' }));
      B.push(bef('zeit_lauf', 'loeschen', lauf.id!));
    }
    const ab = await baustelle(db, { lat, lon }, e.radius);   // Start an einer Baustelle: wahrscheinlich die Rückfahrt
    B.push(bef('zeit_lauf', 'anlegen', randomUUID(), { benutzer: uid, start: zeit, projekt: ab?.id ?? null, art: 'fahrt', notiz: '', fahrt: JSON.stringify({ richtung: '', auto: true, ab: { lat: Math.round(lat * 1e4) / 1e4, lng: Math.round(lon * 1e4) / 1e4 } }) }));
    await vorgangAusfuehren(db, register, wer, B);
    return { status: 200, text: `🚗 Fahrt gestartet ${uhr}${ab ? ` (ab ${ab.name})` : ''}`, geaendert: true };
  }
  if (lauf?.fahrt) {   // Aussteigen (oder eine andere Meldung): die laufende Fahrt endet hier
    const F = JSON.parse(lauf.fahrt) as { richtung?: string; ab?: { lat: number; lng: number } };
    const t = String(lauf.start).slice(0, 10), v = String(lauf.start).slice(11), bis = t === tag ? uhr : '23:59';
    B.push(bef('zeit_lauf', 'loeschen', lauf.id!));
    if (minuten(bis)! - minuten(v)! >= 2) {   // nur kurz verbunden (Motor an/aus, Parkplatz): keine Fahrt
      const km = F.ab ? Math.round(abstand(F.ab.lat, F.ab.lng, lat, lon) / 100) / 10 : undefined;
      let pid = lauf.projekt ?? '', richtung = F.richtung || '';
      if (!richtung) {
        const ziel = await baustelle(db, { lat, lon }, e.radius);
        const b = (await db.query('select strasse, plz, ort from "o_buero" where id = $1', [BUERO_ID])).rows[0] as { strasse: string; plz: string; ort: string } | undefined;
        const bl = b ? await lage(db, anschrift(b)) : null;
        if (ziel) { richtung = 'hin'; pid = ziel.id; }
        else if (bl && abstand(lat, lon, bl.lat, bl.lon) <= Math.max(e.radius, 300)) {
          richtung = 'zurueck';
          if (!pid) pid = String((await db.query(`select projekt from "o_vorort_besuch" where benutzer = $1 and tag = $2 and not geloescht order by bis desc limit 1`, [uid, t])).rows[0]?.projekt ?? '');
        } else richtung = 'andere';
      }
      B.push(...await zeitBefehle(db, uid, t, { von: v, bis, projekt: pid, art: 'fahrt', notiz: RICHTUNG[richtung] ?? 'Fahrt', quelle: 'unterwegs', km }));
      const pn = pid ? (await db.query('select name, nummer from "o_projekt" where id = $1', [pid])).rows[0] as { name: string; nummer: string } | undefined : undefined;
      fahrtText = `🚗 Fahrt ${v}–${bis} ${RICHTUNG[richtung] ?? 'Fahrt'}${pn ? ` · ${projektTitel(pn)}` : ''}${km != null ? ` · ${String(km).replace('.', ',')} km` : ''}`;
    }
  }
  const imArbeitszeit = e.tage.split(',').includes(wt) && minuten(e.von)! <= m && m <= minuten(e.bis)!;
  const p = imArbeitszeit ? await baustelle(db, { lat, lon }, e.radius) : null;
  let text = fahrtText;
  if (!imArbeitszeit) text = [fahrtText, 'Außerhalb der Arbeitszeit – nichts gespeichert.'].filter(Boolean).join('\n');
  else if (!p) text = fahrtText || 'Keine Baustelle in der Nähe.';
  else {
    const besuch = (await db.query('select * from "o_vorort_besuch" where benutzer = $1 and tag = $2 and projekt = $3 and not geloescht limit 1', [uid, tag, p.id])).rows[0] as Record<string, unknown> | undefined;
    if (besuch) B.push(bef('vorort_besuch', 'aendern', String(besuch.id), { von: String(besuch.von) < uhr ? String(besuch.von) : uhr, bis: String(besuch.bis) > uhr ? String(besuch.bis) : uhr }));
    const hat = !!(await db.query('select 1 from "o_tagesbericht" where projekt = $1 and datum = $2 and not geloescht limit 1', [p.id, tag])).rows[0];
    // je Projekt und Tag höchstens einmal anlegen – auch wenn er danach wieder gelöscht wird
    let angelegt = false;
    if (!hat && e.bericht && !besuch?.bericht) {
      const nr = Number((await db.query('select coalesce(max(nummer), 0) + 1 as n from "o_tagesbericht" where projekt = $1 and not geloescht', [p.id])).rows[0]?.n ?? 1);
      let wetter = {};
      try { const w = await wetterFuer(db, { id: uid, name: k.name, anmeldename: '', rolle: '', admin: false }, p.id, tag, uhr); wetter = { wetter: w.wetter, temperatur: w.temperatur, luftfeuchte: w.luftfeuchte, wind: w.wind, niederschlag: w.niederschlag }; } catch { /* Wetter nur Beiwerk */ }
      B.push(bef('tagesbericht', 'anlegen', randomUUID(), { projekt: p.id, nummer: nr, datum: tag, uhrzeit: hm(Math.floor(m / 15) * 15), bauleitung: uid, ...wetter }));
      angelegt = true;
      text = `${fahrtText ? `${fahrtText}\n` : ''}Vor Ort: ${p.name} – Tagesbericht Nr. ${nr} angelegt (mit Wetter). Bitte heute ergänzen.`;
    } else text = `${fahrtText ? `${fahrtText}\n` : ''}Vor Ort: ${p.name}${hat ? '' : ' – Tagesbericht nicht vergessen'}`;
    if (!besuch) B.push(bef('vorort_besuch', 'anlegen', randomUUID(), { benutzer: uid, tag, projekt: p.id, von: uhr, bis: uhr, bericht: angelegt }));
    else if (angelegt) B.push(bef('vorort_besuch', 'aendern', String(besuch.id), { bericht: true }));
  }
  if (B.length) await vorgangAusfuehren(db, register, wer, B);
  return { status: 200, text: text || 'Gemeldet.', geaendert: B.length > 0 };
}

export function vorortRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  // Kurzbefehl (ohne Anmeldung, mit dem persönlichen Schlüssel): GET oder POST mit k, lat, lon und ereignis (ein = CarPlay verbunden)
  const kurzbefehl = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = { ...(req.query as Record<string, string>), ...((req.body ?? {}) as Record<string, string>) };
    try {
      const r = await melden(e.db, e.register, String(q.k ?? ''), String(q.lat ?? ''), String(q.lon ?? q.lng ?? ''), String(q.ereignis ?? q.e ?? ''));
      if (r.geaendert) e.nachBefehlen();
      return reply.code(r.status).type('text/plain; charset=utf-8').send(r.text);
    } catch (x) { return reply.code(x instanceof Ablehnung ? 400 : 500).type('text/plain; charset=utf-8').send(x instanceof Ablehnung ? x.message : 'Gerade nicht möglich – bitte später noch einmal.'); }
  };
  app.get('/api/vorort', kurzbefehl);
  app.post('/api/vorort', kurzbefehl);
  // eigener Schlüssel (Mein Konto): anzeigen bzw. neu – der alte gilt dann nicht mehr
  const schluessel = async (uid: string, neu: boolean) => {
    const alt = (await e.db.query('select schluessel from kern_vorort where benutzer = $1', [uid])).rows[0]?.schluessel as string | undefined;
    if (alt && !neu) return alt;
    const s = randomBytes(18).toString('base64url');
    await e.db.query('insert into kern_vorort (benutzer, schluessel) values ($1, $2) on conflict (benutzer) do update set schluessel = excluded.schluessel', [uid, s]);
    return s;
  };
  app.get('/api/vorort/ich', { preHandler: e.nurAngemeldet }, async (req) => ({ schluessel: await schluessel(req.benutzer!.id, false) }));
  app.post('/api/vorort/neu', { preHandler: e.nurAngemeldet }, async (req) => ({ schluessel: await schluessel(req.benutzer!.id, true) }));
}
