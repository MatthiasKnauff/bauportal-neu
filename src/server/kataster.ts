// Kataster zur Baustelle (wie im bisherigen Bauportal, „Aus dem Kataster holen“ an der Projektkarte): Anschrift → Koordinaten
// (OpenStreetMap, wie beim Wetter) → Flurstücke aus ALKIS (WFS NW ALKIS Vereinfacht) und Geländehöhe über NHN aus dem DGM1
// (WCS NW DGM) – die offenen Dienste von Geobasis NRW (Datenlizenz Deutschland – Zero 2.0). Hinaus gehen nur Anschrift bzw.
// Koordinaten. Das Ergebnis trägt die Herkunft „aus dem Kataster“ und lässt sich überschreiben.
import { inflateSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { KENNUNG } from '../kern/modell';
import { flurstueckeDerBaustelle, flurstueckeLesen, inNrw, katasterWerte, utm32, type Flurstueck } from '../kern/kataster';
import { xmlLesen, type XmlKnoten } from '../kern/xml';
import { alsBenutzer, type Db } from './db';
import { Ablehnung } from './protokoll';
import { ortSuchen } from './wetter';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { KACHEL, STUFEN, ausschnittLesen, bplanDienste, ebene, infoBei, kachelAusschnitt, linksAus, getFeatureInfo, getMap, getMapBei, inNrwUtm, legendeAus, richtwerteLesen, type Ausschnitt, type Ebene, type Richtwert } from '../kern/grundstueckskarte';
import { pdfAus } from './druck';
import type { Benutzer } from './anmeldung';

const WFS = () => process.env.ALKIS_URL ?? 'https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_vereinfacht';
const WCS = () => process.env.DGM_URL ?? 'https://www.wcs.nrw.de/geobasis/wcs_nw_dgm';
const WMS = () => process.env.WMS_NRW_URL ?? 'https://www.wms.nrw.de';   // Kartendienste von NRW (Grundstückskarte)
const BKG = () => process.env.BKG_URL ?? 'https://sgx.geodatenzentrum.de';   // Bund: Hinweiskarte Starkregengefahren (Entscheidung 04.12.2026)
const EPSG = 'urn:ogc:def:crs:EPSG::25832';

async function holen(adresse: string, accept: string): Promise<Buffer> {
  const host = new URL(adresse).host;
  let r: Response;
  try { r = await fetch(adresse, { signal: AbortSignal.timeout(20000), headers: { accept, 'user-agent': 'Bauportal (Grundstück zur Baustelle)' } }); }
  catch { throw new Ablehnung(`${host} ist gerade nicht erreichbar`); }
  if (!r.ok) throw new Ablehnung(`${host} meldet Fehler ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Flurstücke im Quadrat ±umkreis Meter um den Punkt. */
async function flurstuecke(e: number, n: number, umkreis = 35): Promise<Flurstueck[]> {
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'ave:Flurstueck', COUNT: '60', SRSNAME: EPSG,
    BBOX: `${(e - umkreis).toFixed(2)},${(n - umkreis).toFixed(2)},${(e + umkreis).toFixed(2)},${(n + umkreis).toFixed(2)},${EPSG}` });
  try { return flurstueckeLesen((await holen(`${WFS()}?${q}`, 'application/gml+xml, text/xml')).toString('utf8'), e, n); }
  catch (x) { throw x instanceof Ablehnung ? x : new Ablehnung('Die Antwort des ALKIS-Dienstes ist nicht lesbar'); }
}

// ------------------------------------------------------------------ Geländehöhe (WCS → GeoTIFF)
let dgm: { id: string; achsen: [string, string] } | null = null;   // Coverage und Achsen – einmal je Programmlauf gelesen
const alle = (k: XmlKnoten, name: string): XmlKnoten[] => [...(k.name === name ? [k] : []), ...k.kinder.flatMap((c) => alle(c, name))];
async function dgmInfo() {
  if (dgm) return dgm;
  const cap = xmlLesen((await holen(`${WCS()}?SERVICE=WCS&REQUEST=GetCapabilities&VERSION=2.0.1`, 'text/xml')).toString('utf8'));
  const ids = alle(cap, 'CoverageId').map((k) => k.text.trim()).filter(Boolean);
  const id = ids.find((i) => /dgm/i.test(i) && !/schatt|schumm|relief|hang/i.test(i)) ?? ids[0];
  if (!id) throw new Ablehnung('Der Höhendienst nennt kein Geländemodell');
  let achsen: [string, string] = ['x', 'y'];
  const be = xmlLesen((await holen(`${WCS()}?${new URLSearchParams({ SERVICE: 'WCS', REQUEST: 'DescribeCoverage', VERSION: '2.0.1', COVERAGEID: id })}`, 'text/xml')).toString('utf8'));
  const mit = (k: XmlKnoten): string | undefined => k.attr.axisLabels ?? k.kinder.map(mit).find(Boolean);
  const l = mit(be)?.split(/\s+/);
  if (l?.length && l.length >= 2) achsen = /^(y|n|lat|north|northing)$/i.test(l[0]!) ? [l[1]!, l[0]!] : [l[0]!, l[1]!];
  return (dgm = { id, achsen });
}

/** Geländehöhe in m über NHN (DHHN2016) am Punkt: Median der 1-m-Rasterzellen im Umkreis von 1,5 m (Ausreißer wie ein Mast zählen nicht). */
async function hoehe(e: number, n: number): Promise<number> {
  const d = await dgmInfo();
  const q = new URLSearchParams([['SERVICE', 'WCS'], ['VERSION', '2.0.1'], ['REQUEST', 'GetCoverage'], ['COVERAGEID', d.id], ['FORMAT', 'image/tiff'],
    ['SUBSET', `${d.achsen[0]}(${(e - 1.5).toFixed(2)},${(e + 1.5).toFixed(2)})`], ['SUBSET', `${d.achsen[1]}(${(n - 1.5).toFixed(2)},${(n + 1.5).toFixed(2)})`]]);
  const roh = await holen(`${WCS()}?${q}`, 'image/tiff');
  const w = tiffWerte(roh).filter((v): v is number => v != null && v > -500 && v < 3000).sort((a, b) => a - b);
  if (!w.length) throw new Ablehnung('Der Höhendienst liefert am Punkt keine Höhe');
  return Math.round(w[Math.floor(w.length / 2)]! * 100) / 100;
}

/** Werte des ersten Bildes eines GeoTIFF: Gleitkomma oder Ganzzahl, ohne/Deflate/LZW-Kompression, Prädiktor 1–3, Streifen oder Kacheln. */
export function tiffWerte(roh: Buffer): (number | null)[] {
  const le = roh[0] === 0x49;
  if (!(le ? roh.readUInt32LE(0) === 0x002a4949 : roh.readUInt32BE(0) === 0x4d4d002a)) throw new Ablehnung('Der Höhendienst liefert kein Rasterbild');
  const u16 = (o: number) => (le ? roh.readUInt16LE(o) : roh.readUInt16BE(o)), u32 = (o: number) => (le ? roh.readUInt32LE(o) : roh.readUInt32BE(o));
  const GROESSE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
  const ifd = u32(4), T = new Map<number, number[] | string>();
  for (let k = 0; k < u16(ifd); k++) {
    const p = ifd + 2 + 12 * k, tag = u16(p), typ = u16(p + 2), anz = u32(p + 4), g = (GROESSE[typ] ?? 1) * anz, o = g <= 4 ? p + 8 : u32(p + 8);
    if (typ === 2) { T.set(tag, roh.subarray(o, o + anz).toString('latin1').replace(/\0+$/, '')); continue; }
    const lies = (i: number) => (typ === 3 ? u16(o + 2 * i) : typ === 4 ? u32(o + 4 * i) : typ === 1 ? roh[o + i]! : typ === 11 ? (le ? roh.readFloatLE(o + 4 * i) : roh.readFloatBE(o + 4 * i)) : typ === 12 ? (le ? roh.readDoubleLE(o + 8 * i) : roh.readDoubleBE(o + 8 * i)) : NaN);
    T.set(tag, Array.from({ length: anz }, (_, i) => lies(i)));
  }
  const zahl = (t: number, vorgabe: number) => { const v = T.get(t); return Array.isArray(v) ? v[0]! : vorgabe; };
  const liste = (t: number) => { const v = T.get(t); return Array.isArray(v) ? v : []; };
  const breite = zahl(256, 0), hoeheB = zahl(257, 0), bits = zahl(258, 32), komp = zahl(259, 1), praed = zahl(317, 1), spp = zahl(277, 1), fmt = zahl(339, 1);
  const nd = T.get(42113), nodata = typeof nd === 'string' && nd.trim() !== '' ? Number(nd) : null;
  const kacheln = T.has(322), kw = kacheln ? zahl(322, breite) : breite, kh = kacheln ? zahl(323, hoeheB) : zahl(278, hoeheB);
  const offs = kacheln ? liste(324) : liste(273), laengen = kacheln ? liste(325) : liste(279), bps = bits / 8;
  const lesen: Record<string, (b: Buffer, o: number) => number> = {
    '3:4': (b, o) => (le ? b.readFloatLE(o) : b.readFloatBE(o)), '3:8': (b, o) => (le ? b.readDoubleLE(o) : b.readDoubleBE(o)),
    '1:1': (b, o) => b[o]!, '1:2': (b, o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), '1:4': (b, o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o)),
    '2:2': (b, o) => (le ? b.readInt16LE(o) : b.readInt16BE(o)), '2:4': (b, o) => (le ? b.readInt32LE(o) : b.readInt32BE(o)),
  };
  const wert = lesen[`${fmt}:${bps}`];
  if (!wert) throw new Ablehnung(`Der Höhendienst liefert ein Rasterformat, das hier nicht gelesen wird (${bits} bit)`);
  const bild: (number | null)[] = new Array(breite * hoeheB).fill(null);
  const proZeile = Math.ceil(breite / kw);
  offs.forEach((o, i) => {
    const zeilen = kacheln ? kh : Math.min(kh, hoeheB - i * kh);
    const d = praediktor(entpacken(roh.subarray(o, o + laengen[i]!), komp), praed, kw, zeilen, bps * spp, bps, le);
    const x0 = kacheln ? (i % proZeile) * kw : 0, y0 = kacheln ? Math.floor(i / proZeile) * kh : i * kh;
    for (let y = 0; y < zeilen; y++) for (let x = 0; x < kw; x++) {
      const p = ((y * kw + x) * spp) * bps;
      if (y0 + y >= hoeheB || x0 + x >= breite || p + bps > d.length) continue;
      const v = wert(d, p);
      bild[(y0 + y) * breite + x0 + x] = Number.isNaN(v) || (nodata != null && v === nodata) ? null : v;
    }
  });
  return bild;
}

function entpacken(b: Buffer, komp: number): Buffer {
  if (komp === 1) return b;
  if (komp === 8 || komp === 32946) return inflateSync(b);
  if (komp === 5) return lzw(b);
  throw new Ablehnung(`Der Höhendienst liefert eine Kompression, die hier nicht gelesen wird (${komp})`);
}

/** TIFF-LZW: Codes von 9 bis 12 Bit, höchstwertiges Bit zuerst, Breite wächst einen Code früher („early change“). */
function lzw(b: Buffer): Buffer {
  let tab: Buffer[] = [], breite = 9, alt = -1, puffer = 0, bits = 0;
  const neu = () => { tab = Array.from({ length: 258 }, (_, i) => Buffer.from([i & 0xff])); breite = 9; alt = -1; };
  neu();
  const aus: Buffer[] = [];
  for (const byte of b) {
    puffer = ((puffer << 8) | byte) >>> 0; bits += 8;
    while (bits >= breite) {
      bits -= breite;
      const code = (puffer >>> bits) & ((1 << breite) - 1);
      puffer &= (1 << bits) - 1;
      if (code === 256) { neu(); continue; }
      if (code === 257) return Buffer.concat(aus);
      let eintrag: Buffer;
      if (alt < 0) eintrag = tab[code]!;
      else if (code < tab.length) { eintrag = tab[code]!; tab.push(Buffer.concat([tab[alt]!, eintrag.subarray(0, 1)])); }
      else { eintrag = Buffer.concat([tab[alt]!, tab[alt]!.subarray(0, 1)]); tab.push(eintrag); }
      aus.push(eintrag); alt = code;
      if (tab.length + 1 >= 1 << breite && breite < 12) breite++;
    }
  }
  return Buffer.concat(aus);
}

/** Prädiktor 2 (horizontale Differenzen, Ganzzahlen) und 3 (Gleitkomma: Byte-Differenzen, Bytes nach Wertigkeit gruppiert). */
function praediktor(d: Buffer, praed: number, breite: number, zeilen: number, pixbytes: number, bps: number, le: boolean): Buffer {
  if (praed === 1) return d;
  const zeile = breite * pixbytes, aus = Buffer.from(d);
  if (praed === 2) {
    const st = pixbytes / bps, max = 2 ** (8 * bps);
    const lies = (o: number) => (bps === 1 ? aus[o]! : bps === 2 ? (le ? aus.readUInt16LE(o) : aus.readUInt16BE(o)) : (le ? aus.readUInt32LE(o) : aus.readUInt32BE(o)));
    const schreib = (o: number, v: number) => { if (bps === 1) aus[o] = v; else if (bps === 2) (le ? aus.writeUInt16LE(v, o) : aus.writeUInt16BE(v, o)); else (le ? aus.writeUInt32LE(v, o) : aus.writeUInt32BE(v, o)); };
    for (let y = 0; y < zeilen; y++) for (let i = st; i < zeile / bps; i++) { const o = y * zeile + i * bps; schreib(o, (lies(o) + lies(o - st * bps)) % max); }
    return aus;
  }
  if (praed === 3) {
    const n = breite * (pixbytes / bps), erg = Buffer.alloc(d.length);
    for (let y = 0; y < zeilen; y++) {
      const r = Buffer.from(d.subarray(y * zeile, (y + 1) * zeile));
      for (let i = 1; i < r.length; i++) r[i] = (r[i]! + r[i - 1]!) & 0xff;
      for (let x = 0; x < n; x++) for (let k = 0; k < bps; k++) erg[y * zeile + x * bps + (le ? bps - 1 - k : k)] = r[k * n + x]!;
    }
    return erg;
  }
  return d;
}

// ------------------------------------------------------------------ zusammen
/** Punkt der Baustelle in UTM 32 aus der Anschrift des Projekts (wie beim Wetter über OpenStreetMap). */
async function baustelle(db: Db, wer: Parameters<typeof alsBenutzer>[1], projektId: string) {
  if (!KENNUNG.test(projektId)) throw new Ablehnung('Projekt fehlt');
  const p = await alsBenutzer(db, wer, async (c) => (await c.query('select strasse, plz, ort from o_projekt where id = $1 and not geloescht', [projektId])).rows[0] as { strasse: string; plz: string; ort: string } | undefined);
  if (!p) throw new Ablehnung('Das Projekt gibt es nicht');
  if (!p.strasse || (!p.ort && !p.plz)) throw new Ablehnung('Am Projekt fehlt die Anschrift der Baustelle (Straße mit Hausnummer, PLZ, Ort)');
  const ort = await ortSuchen([p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '), true);
  if (!inNrw(ort.lat, ort.lon)) throw new Ablehnung('Die Baustelle liegt nicht in Nordrhein-Westfalen – der Kataster kommt von Geobasis NRW');
  return { ...utm32(ort.lat, ort.lon), strasse: p.strasse };
}

/** Punkt einer frei eingegebenen oder ausgewählten Anschrift (App „Karte“, Entscheidung 04.12.2026: nur die Anschrift, kein Name – und erst,
 *  wenn sie ausdrücklich gewählt ist). „Straße Nr, PLZ Ort“. */
async function anschriftPunkt(anschrift: string) {
  const a = anschrift.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (a.length < 3) throw new Ablehnung('Bitte eine Anschrift eingeben (Straße Nr, PLZ Ort)');
  const ort = await ortSuchen(a, true);
  if (!inNrw(ort.lat, ort.lon)) throw new Ablehnung('Die Anschrift liegt nicht in Nordrhein-Westfalen – Kataster und Karten kommen von Geobasis NRW');
  return { ...utm32(ort.lat, ort.lon), strasse: a.split(',')[0]!.trim() };
}
type Wo = { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } };
/** angeklickter Punkt auf der Karte (UTM 32) – nur in NRW */
function klickPunkt(p: { e: number; n: number }) {
  const e = Number(p.e), n = Number(p.n);
  if (!inNrwUtm([e, n, e + 1, n + 1])) throw new Ablehnung('Der Punkt liegt nicht in Nordrhein-Westfalen');
  return Promise.resolve({ e, n, strasse: '' });
}
const punktVon = (db: Db, wer: Parameters<typeof alsBenutzer>[1], wo: Wo) => (wo.punkt ? klickPunkt(wo.punkt) : wo.anschrift ? anschriftPunkt(String(wo.anschrift)) : baustelle(db, wer, String(wo.projekt ?? '')));

export async function katasterFuer(db: Db, wer: Parameters<typeof alsBenutzer>[1], wo: string | Wo) {
  const { e, n, strasse } = await punktVon(db, wer, typeof wo === 'string' ? { projekt: wo } : wo);
  const fs = flurstueckeDerBaustelle(await flurstuecke(e, n), strasse);
  const hinweise: string[] = [];
  let h: number | null = null;
  try { h = await hoehe(e, n); } catch (x) { hinweise.push(`Geländehöhe: ${(x as Error).message}`); }
  const w = katasterWerte(fs);
  if (!w) hinweise.push('Am Punkt der Baustelle wurde kein Flurstück gefunden.');
  return { werte: { ...(w ?? {}), ...(h != null ? { hoehe_nhn: h } : {}) }, flurstuecke: fs, hinweise, punkt: { e: Math.round(e * 100) / 100, n: Math.round(n * 100) / 100 } };
}

/** Grundstückskarte: die Werte zum Punkt – Kataster wie oben, dazu die Bodenrichtwerte (BORIS-NRW, Sachabfrage am Punkt). */
async function grundstueckWerte(db: Db, wer: Parameters<typeof alsBenutzer>[1], wo: Wo) {
  const k = await katasterFuer(db, wer, wo);
  let richtwerte: Richtwert[] = [];
  try { richtwerte = richtwerteLesen((await holen(getFeatureInfo(WMS(), ebene('bodenrichtwert')!, k.punkt.e, k.punkt.n, 'application/geo+json'), 'application/geo+json, application/json')).toString('utf8')); }
  catch (x) { k.hinweise.push(`Bodenrichtwert: ${(x as Error).message}`); }
  return { ...k, richtwerte };
}

const basisVon = (eb: Ebene) => (eb.basis === 'bkg' ? BKG() : WMS());

export function katasterRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/kataster', { preHandler: e.nurAngemeldet }, async (req) => katasterFuer(e.db, req.benutzer!, String((req.body as { projekt?: string } | undefined)?.projekt ?? '')));
  // Grundstückskarte: Mitte (Baustelle) und Werte; die Bilder der Ebenen holt der Server – der Browser spricht nur mit dem Bauportal
  const bplan = async (wer: Benutzer, n: number) => {   // der n-te Dienst einer Stadt aus dem Büro
    const t = await alsBenutzer(e.db, wer, async (c) => (await c.query('select bplan_dienste from o_buero where id = $1', [BUERO_ID])).rows[0]?.bplan_dienste as string | undefined);
    const d = bplanDienste(t)[n];
    if (!d) throw new Ablehnung('Diesen Kartendienst für Bebauungspläne gibt es nicht (Verwaltung → Büro → Kartendienste)');
    return d;
  };
  const bildAdresse = async (wer: Benutzer, eb: Ebene, n: number, a: Ausschnitt, b: number, h: number) => {
    if (eb.basis !== 'bplan') return getMap(basisVon(eb), eb, a, b, h);
    const d = await bplan(wer, n); return getMapBei(d.adresse, d.layer, a, b, h);
  };
  // Legende: aus den Fähigkeiten des Dienstes (LegendURL, nur vom selben Rechner), sonst GetLegendGraphic – je Layer, gemerkt
  const faehig = new Map<string, Promise<string>>();
  const legenden = async (wer: Benutzer, eb: Ebene, n: number): Promise<string[]> => {
    const [dienst, layer]: [string, string] = eb.basis === 'bplan' ? await bplan(wer, n).then((d): [string, string] => [d.adresse, d.layer]) : [`${basisVon(eb)}${eb.dienst}`, eb.layer];
    const u = new URL(dienst); u.searchParams.set('SERVICE', 'WMS'); u.searchParams.set('REQUEST', 'GetCapabilities');
    if (!faehig.has(u.toString())) faehig.set(u.toString(), holen(u.toString(), 'application/xml, text/xml').then((x) => x.toString('utf8')).catch(() => ''));
    const xml = await faehig.get(u.toString())!;
    return layer.split(',').map((l) => { const x = legendeAus(xml, l); return x && new URL(x, dienst).host === new URL(dienst).host ? new URL(x, dienst).toString() : (() => {
      const g = new URL(dienst); for (const [k, v] of Object.entries({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetLegendGraphic', LAYER: l, FORMAT: 'image/png', SLD_VERSION: '1.1.0' })) g.searchParams.set(k, v); return g.toString(); })(); });
  };
  app.get('/api/grundstueck/legende', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { ebene?: string; n?: string; i?: string }, eb = ebene(String(q.ebene ?? ''));
    if (!eb) throw new Ablehnung('Diese Ebene gibt es nicht');
    const L = await legenden(req.benutzer!, eb, Number(q.n ?? 0)), u = L[Number(q.i ?? 0)];
    if (!u) return reply.code(404).send();
    const bild = await holen(u, 'image/png, image/*').catch(() => null);
    if (!bild || !/^(\x89PNG|\xff\xd8|GIF8)/.test(bild.subarray(0, 4).toString('latin1'))) return reply.code(404).send();
    return reply.header('content-type', bild[0] === 0x89 ? 'image/png' : bild[0] === 0xff ? 'image/jpeg' : 'image/gif').header('cache-control', 'private, max-age=86400').send(bild);
  });
  app.get('/api/grundstueck/legenden', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { ebene?: string; n?: string }, eb = ebene(String(q.ebene ?? ''));
    return { anzahl: eb ? (await legenden(req.benutzer!, eb, Number(q.n ?? 0))).length : 0 };
  });
  // Karte als PDF (Druck): dieselben Bilder, die Legenden, die Werte zum Ort und die Quellen auf einer Seite A4 quer
  app.post('/api/grundstueck/pdf', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = (req.body ?? {}) as { ebenen?: { id: string; n?: number; d?: number }[]; bbox?: string; titel?: string; marke?: { e: number; n: number } } & Wo;
    const a = ausschnittLesen(String(q.bbox ?? '')); if (!a) throw new Ablehnung('Kartenausschnitt ungültig');
    const B = 1600, H = Math.round(B * (a[3] - a[1]) / (a[2] - a[0]));
    if (H < 16 || H > 2048) throw new Ablehnung('Kartenausschnitt ungültig');
    const schichten = (q.ebenen ?? []).slice(0, 16).map((x) => ({ eb: ebene(String(x.id)), n: Number(x.n ?? 0), d: Math.min(100, Math.max(5, Number(x.d ?? 100) || 100)) })).filter((x): x is { eb: Ebene; n: number; d: number } => !!x.eb);
    const daten = (b: Buffer, art: string) => `data:${art};base64,${b.toString('base64')}`;
    const bilder = await Promise.all(schichten.map(async (x) => { try { return { x, src: daten(await holen(await bildAdresse(req.benutzer!, x.eb, x.n, a, B, H), x.eb.format), x.eb.format) }; } catch { return null; } }));
    const leg = await Promise.all(schichten.filter((x) => x.eb.id !== 'blass' && x.eb.id !== 'karte' && x.eb.id !== 'luftbild').map(async (x) => ({ x, bilder: x.eb.zeichen ? [] : (await Promise.all((await legenden(req.benutzer!, x.eb, x.n).catch(() => [])).map((u) => holen(u, 'image/*').then((b) => /^(\x89PNG|\xff\xd8|GIF8)/.test(b.subarray(0, 4).toString('latin1')) ? daten(b, b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : 'image/gif') : null).catch(() => null)))).filter(Boolean) as string[] })));
    let werte: Awaited<ReturnType<typeof grundstueckWerte>> | null = null;
    if (q.projekt || q.anschrift || q.punkt) werte = await grundstueckWerte(e.db, req.benutzer!, wo(req)).catch(() => null);
    const mk = q.marke ?? q.punkt, marke = mk && Number.isFinite(Number(mk.e)) && Number.isFinite(Number(mk.n)) && mk.e >= a[0] && mk.e <= a[2] && mk.n >= a[1] && mk.n <= a[3] ? { x: (mk.e - a[0]) / (a[2] - a[0]) * 100, y: (a[3] - mk.n) / (a[3] - a[1]) * 100 } : null;
    const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const z = (v: number, n = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: n, minimumFractionDigits: n });
    const fs = werte?.flurstuecke ?? [];
    const wz = werte ? [...fs.map((f) => [`Flurstück (${f.gemarkung}, Flur ${f.flur})`, f.flurstueck]), ...(fs.some((f) => f.flaeche != null) ? [['Fläche', `${z(fs.reduce((s, f) => s + (f.flaeche ?? 0), 0))} m²`]] : []),
      ...(werte.werte.hoehe_nhn != null ? [['Geländehöhe', `${z(Number(werte.werte.hoehe_nhn), 2)} m ü. NHN`]] : []), ...werte.richtwerte.map((r) => [`Bodenrichtwert${r.stichtag ? ` (${r.stichtag.split('-').reverse().join('.')})` : ''}`, r.wert != null ? `${z(r.wert)} ${r.einheit}` : '–'])] : [];
    const breiteM = a[2] - a[0];
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:10mm}body{font:9pt Arial,Helvetica,sans-serif;color:#111;margin:0}
h1{font-size:14pt;margin:0 0 2mm}.u{color:#555;margin:0 0 3mm}.r{display:flex;gap:5mm}.k{position:relative;width:190mm;height:${(190 * H / B).toFixed(1)}mm;border:0.3mm solid #999;overflow:hidden;flex:none}
.k img{position:absolute;inset:0;width:100%;height:100%}.m{position:absolute;width:3.5mm;height:3.5mm;margin:-1.75mm 0 0 -1.75mm;border-radius:50%;background:#c22;border:0.5mm solid #fff}
.s{flex:1;min-width:0}table{border-collapse:collapse;width:100%;margin-bottom:3mm}td{padding:1mm 1.5mm;border-bottom:0.2mm solid #ddd;vertical-align:top}td+td{text-align:right}h2{font-size:10pt;margin:3mm 0 1mm}
.l img{max-width:100%;max-height:45mm;display:block;margin-bottom:1mm}.z{display:flex;align-items:center;gap:2mm;margin-bottom:1mm}.z span{display:inline-block;min-width:7mm;height:4mm;font-size:7pt;font-weight:bold;text-align:center;line-height:4mm}.q{color:#555;font-size:7.5pt;margin-top:2mm}.ms{font-size:8pt}</style></head><body>
<h1>${esc(q.titel || 'Karte')}</h1><p class="u">${esc(new Date().toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }))} · Ausschnitt ${z(breiteM)} m breit · ETRS89 / UTM 32</p>
<div class="r"><div class="k">${bilder.filter(Boolean).map((x) => `<img src="${x!.src}" alt=""${x!.x.d < 100 ? ` style="opacity:${x!.x.d / 100}"` : ''}>`).join('')}${marke ? `<span class="m" style="left:${marke.x.toFixed(2)}%;top:${marke.y.toFixed(2)}%"></span>` : ''}</div>
<div class="s">${wz.length ? `<h2>Werte</h2><table>${wz.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
${leg.filter((x) => x.bilder.length || x.x.eb.zeichen).map((x) => `<div class="l"><h2>${esc(x.x.eb.titel)}</h2>${x.bilder.map((b) => `<img src="${b}" alt="">`).join('')}${(x.x.eb.zeichen ?? []).map((z) => `<div class="z"><span style="${z.linie ? `border:0.5mm solid ${z.linie};` : ''}">${z.zahl ? '123' : ''}</span>${esc(z.text)}</div>`).join('')}</div>`).join('')}
<p class="q">Ebenen: ${esc(schichten.map((x) => x.eb.titel).join(' · '))}<br>Quellen: ${esc([...new Set(schichten.map((x) => x.eb.quelle))].join(' · '))} – Datenlizenz Deutschland (Zero bzw. Namensnennung 2.0). Keine amtliche Auskunft.</p></div></div></body></html>`;
    const pdf = await pdfAus(html);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(`${q.titel || 'Karte'}.pdf`)}`).send(pdf);
  });
  // je Projekt (Baustelle) oder je Anschrift (App „Karte“)
  const wo = (req: FastifyRequest): Wo => { const b = (req.body ?? {}) as Wo;
    return b.punkt ? { punkt: { e: Number(b.punkt.e), n: Number(b.punkt.n) } } : b.anschrift ? { anschrift: String(b.anschrift) } : { projekt: String(b.projekt ?? '') }; };
  app.post('/api/grundstueck/ort', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = await punktVon(e.db, req.benutzer!, wo(req));
    return { e: Math.round(b.e * 100) / 100, n: Math.round(b.n * 100) / 100 };
  });
  app.post('/api/grundstueck/werte', { preHandler: e.nurAngemeldet }, async (req) => grundstueckWerte(e.db, req.benutzer!, wo(req)));
  // Links aus den Karten (Wunsch 04.12.2026): an der Stelle je eingeschalteter Ebene die Sachabfrage (HTML) – was darin verlinkt ist
  // (z. B. das PDF eines Bebauungsplans), kommt als Link zurück; Ebenen ohne Antwort fallen still weg
  app.post('/api/grundstueck/links', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { ebenen?: unknown };
    const ids = (Array.isArray(b.ebenen) ? b.ebenen : []).map(String).filter((x) => ebene(x) && !['blass', 'karte', 'luftbild', 'gelaende'].includes(x)).slice(0, 12);
    if (!ids.length) return { links: [] };
    const p = await punktVon(e.db, req.benutzer!, wo(req));
    const ziele = (await Promise.all(ids.map(async (id) => {
      const eb = ebene(id)!;
      if (eb.basis !== 'bplan') return [{ titel: eb.titel, dienst: `${basisVon(eb)}${eb.dienst}`, layer: eb.layer }];
      const t = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select bplan_dienste from o_buero where id = $1', [BUERO_ID])).rows[0]?.bplan_dienste as string | undefined);
      return bplanDienste(t).map((d) => ({ titel: `${eb.titel}: ${d.stadt}`, dienst: d.adresse, layer: d.layer }));
    }))).flat();
    const links = await Promise.all(ziele.map(async (z) => {
      const text = await holen(infoBei(z.dienst, z.layer, p.e, p.n, 'text/html'), 'text/html, text/plain').then((x) => x.toString('utf8')).catch(() => '');
      return { titel: z.titel, links: /ServiceException/i.test(text) ? [] : linksAus(text, z.dienst) };
    }));
    return { links: links.filter((x) => x.links.length) };
  });
  // Kacheln: feste Adresse je Ebene, Maßstab und Lage – gemerkt im Server (bis etwa 200 MB, die zuletzt gebrauchten bleiben) und im Browser
  // (eine Woche). Gleichzeitige Anfragen nach derselben Kachel gehen nur einmal hinaus.
  const kacheln = new Map<string, { bild: Buffer; art: string }>(), unterwegs = new Map<string, Promise<{ bild: Buffer; art: string }>>();
  let kachelBytes = 0;
  const merke = (k: string, v: { bild: Buffer; art: string }) => {
    kacheln.set(k, v); kachelBytes += v.bild.length;
    for (const [alt, x] of kacheln) { if (kachelBytes <= 200 * 1024 * 1024) break; kacheln.delete(alt); kachelBytes -= x.bild.length; }
  };
  app.get('/api/grundstueck/kachel', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { ebene?: string; s?: string; i?: string; j?: string; n?: string };
    const eb = ebene(String(q.ebene ?? '')), st = Number(q.s), i = Number(q.i), j = Number(q.j), n = Number(q.n ?? 0);
    if (!eb || !Number.isInteger(st) || st < 0 || st >= STUFEN.length || !Number.isInteger(i) || !Number.isInteger(j) || !Number.isInteger(n)) throw new Ablehnung('Kachel ungültig');
    const a = kachelAusschnitt(st, i, j);
    if (!inNrwUtm(a)) return reply.code(204).send();   // außerhalb von NRW: nichts
    const adresse = await bildAdresse(req.benutzer!, eb, n, a, KACHEL, KACHEL);
    const k = adresse;   // die Adresse beim Dienst ist der Schlüssel (enthält Ebene, Ausschnitt und bei Bebauungsplänen den Dienst der Stadt)
    let v = kacheln.get(k);
    if (v) { kacheln.delete(k); kacheln.set(k, v); }   // zuletzt gebraucht: nach hinten
    else {
      let w = unterwegs.get(k);
      if (!w) {
        w = holen(adresse, eb.format).then((bild) => {
          if (!/^(\x89PNG|\xff\xd8)/.test(bild.subarray(0, 4).toString('latin1'))) throw new Ablehnung(`${eb.quelle} liefert kein Kartenbild`);
          const x = { bild, art: bild[0] === 0x89 ? 'image/png' : 'image/jpeg' }; merke(k, x); return x;
        }).finally(() => unterwegs.delete(k));
        unterwegs.set(k, w);
      }
      v = await w;
    }
    return reply.header('content-type', v.art).header('cache-control', 'private, max-age=604800, immutable').send(v.bild);
  });
  app.get('/api/grundstueck/bild', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { ebene?: string; bbox?: string; b?: string; h?: string; n?: string };
    const eb = ebene(String(q.ebene ?? '')), a = ausschnittLesen(String(q.bbox ?? '')), b = Number(q.b), h = Number(q.h);
    if (!eb || !a || !Number.isInteger(b) || !Number.isInteger(h) || b < 16 || h < 16 || b > 2048 || h > 2048) throw new Ablehnung('Kartenausschnitt ungültig');
    const bild = await holen(await bildAdresse(req.benutzer!, eb, Number(q.n), a, b, h), eb.format);
    if (!/^(\x89PNG|\xff\xd8)/.test(bild.subarray(0, 4).toString('latin1'))) throw new Ablehnung(`${eb.quelle} liefert kein Kartenbild`);
    return reply.header('content-type', eb.format).header('cache-control', 'private, max-age=86400').send(bild);
  });
}
