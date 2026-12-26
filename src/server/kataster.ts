// Kataster zur Baustelle (wie im bisherigen Bauportal, „Aus dem Kataster holen“ an der Projektkarte): Anschrift → Koordinaten
// (OpenStreetMap, wie beim Wetter) → Flurstücke aus ALKIS (WFS NW ALKIS Vereinfacht) und Geländehöhe über NHN aus dem DGM1
// (WCS NW DGM) – die offenen Dienste von Geobasis NRW (Datenlizenz Deutschland – Zero 2.0). Hinaus gehen nur Anschrift bzw.
// Koordinaten. Das Ergebnis trägt die Herkunft „aus dem Kataster“ und lässt sich überschreiben.
import { inflateSync } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { KENNUNG } from '../kern/modell';
import { hausAusLandesmodell } from '../kern/landeshaus';
import { geoAusUtm32, hoehenAus, inModell, umgebungAus, type CityJson, type GebaeudeHoehe, type UmgebungsTeil } from '../kern/umgebung';
import { netzLage } from './netz';
import { flurstueckeDerBaustelle, flurstueckeLesen, nutzungLesen, inNrw, katasterWerte, utm32, type Flurstueck } from '../kern/kataster';
import { xmlLesen, type XmlKnoten } from '../kern/xml';
import { alsBenutzer, type Db } from './db';
import { Ablehnung } from './protokoll';
import { baustelleVon, ortSuchen } from './wetter';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { KACHEL, STUFEN, wmtsAdresse, ausDienst, ausschnittLesen, stadtDienste, type StadtThema, ebene, infoBei, kachelAusschnitt, linksAus, getFeatureInfo, getMap, getMapBei, inNrwUtm, legendeAus, richtwerteLesen, type Ausschnitt, type Ebene, type Richtwert } from '../kern/grundstueckskarte';
import { angabenZeilen, bildpunkte, druckAusschnitt, kartenQuellen, type KartenAuftrag, type KartenDruck } from '../kern/kartendruck';

const WFS = () => process.env.ALKIS_URL ?? 'https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_vereinfacht';
const WCS = () => process.env.DGM_URL ?? 'https://www.wcs.nrw.de/geobasis/wcs_nw_dgm';
const WMS = () => process.env.WMS_NRW_URL ?? 'https://www.wms.nrw.de';   // Kartendienste von NRW (Grundstückskarte)
const WMTS = () => process.env.WMTS_NRW_URL ?? 'https://www.wmts.nrw.de';   // fertige Kacheln von NRW (Karte, Luftbild)
const BKG = () => process.env.BKG_URL ?? 'https://sgx.geodatenzentrum.de';   // Bund: Hinweiskarte Starkregengefahren (Entscheidung 04.12.2026)
const LOD2 = () => process.env.LOD2_URL ?? 'https://ogc-api.nrw.de/3dg/v1';   // 3D-Gebäudemodell LoD2 von Geobasis NRW (Umgebung im 3D-Modell)
const LOD2_QUELLE = 'Geobasis NRW, 3D-Gebäudemodell LoD2 – Datenlizenz Deutschland Zero 2.0';
const EPSG = 'urn:ogc:def:crs:EPSG::25832';

async function holen(adresse: string, accept: string): Promise<Buffer> {
  const host = new URL(adresse).host;
  let r: Response;
  try { r = await fetch(adresse, { signal: AbortSignal.timeout(20000), headers: { accept, 'user-agent': 'Bauportal/1.0 (Grundstueck zur Baustelle)' } }); }
  catch { throw new Ablehnung(`${host} ist gerade nicht erreichbar`); }
  if (!r.ok) throw new Ablehnung(`${host} meldet Fehler ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Die Gebäude aus dem 3D-Gebäudemodell des Landes im Quadrat ±umkreis Meter um den Punkt (CityJSON) – hinaus gehen nur Koordinaten. */
async function gebaeudeUm(p: { e: number; n: number }, umkreis: number, limit: number): Promise<CityJson> {
  const a = geoAusUtm32(p.e - umkreis, p.n - umkreis), b = geoAusUtm32(p.e + umkreis, p.n + umkreis);
  return JSON.parse((await holen(`${LOD2()}/collections/building/items?f=cityjson&limit=${limit}&bbox=${[a.lon, a.lat, b.lon, b.lat].map((x) => x.toFixed(6)).join(',')}`, 'application/city+json, application/json')).toString('utf8')) as CityJson;
}

/** Die Nachbarhäuser bis 80 m um den Punkt als Dreiecke, dazu die Geländehöhe. Die Karte darunter und das eigene Haus brauchen die Nachbarhäuser
 *  nicht (26.12.2026): Antwortet der Dienst des Landes nicht, kommt die Antwort ohne sie, mit dem Grund – wo die Geländehöhe bekannt ist. */
export async function umgebungUm(p: { e: number; n: number }): Promise<{ teile: UmgebungsTeil[]; boden: number; fehler?: string }> {
  const boden = await hoehe(p.e, p.n).catch(() => null);
  const j = boden == null ? await gebaeudeUm(p, 80, 1000) : await gebaeudeUm(p, 80, 1000).catch((x: unknown) => { if (!(x instanceof Ablehnung)) throw x; return x.message; });
  if (typeof j === 'string') return { teile: [], boden: boden!, fehler: j };
  // ohne Geländehöhe: die tiefste Grundfläche ringsum als Gelände
  const tief = boden ?? Math.min(...j.vertices.map((v) => v[2]! * (j.transform?.scale?.[2] ?? 1) + (j.transform?.translate?.[2] ?? 0)));
  return { teile: umgebungAus(j, p, tief), boden: tief };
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
  const p = await baustelleVon(db, wer, projektId);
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

/** Tatsächliche Nutzung am Punkt (ave:Nutzung, ±2 m) */
async function nutzung(e: number, n: number): Promise<string[]> {
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'ave:Nutzung', COUNT: '20', SRSNAME: EPSG,
    BBOX: `${(e - 2).toFixed(2)},${(n - 2).toFixed(2)},${(e + 2).toFixed(2)},${(n + 2).toFixed(2)},${EPSG}` });
  return nutzungLesen((await holen(`${WFS()}?${q}`, 'application/gml+xml, text/xml')).toString('utf8'), e, n);
}

/** Grundstückskarte: die Werte zum Punkt – Kataster wie oben, dazu die tatsächliche Nutzung und die Bodenrichtwerte (BORIS-NRW, Sachabfrage am Punkt). */
async function grundstueckWerte(db: Db, wer: Parameters<typeof alsBenutzer>[1], wo: Wo) {
  const k = await katasterFuer(db, wer, wo);
  let nutzungen: string[] = [];
  try { nutzungen = await nutzung(k.punkt.e, k.punkt.n); } catch (x) { k.hinweise.push(`Nutzung: ${(x as Error).message}`); }
  let richtwerte: Richtwert[] = [];
  try { richtwerte = richtwerteLesen((await holen(getFeatureInfo(WMS(), ebene('bodenrichtwert')!, k.punkt.e, k.punkt.n, 'application/geo+json'), 'application/geo+json, application/json')).toString('utf8')); }
  catch (x) { k.hinweise.push(`Bodenrichtwert: ${(x as Error).message}`); }
  return { ...k, nutzungen, richtwerte };
}

const basisVon = (eb: Ebene) => (eb.basis === 'bkg' ? BKG() : WMS());

async function stadtDienst(db: Db, wer: Parameters<typeof alsBenutzer>[1], thema: StadtThema, n: number) {   // der n-te Dienst einer Stadt zum Thema aus dem Büro
    const t = await alsBenutzer(db, wer, async (c) => (await c.query('select bplan_dienste from o_buero where id = $1', [BUERO_ID])).rows[0]?.bplan_dienste as string | undefined);
    const d = stadtDienste(t, thema)[n];
    if (!d) throw new Ablehnung('Diesen Kartendienst einer Stadt gibt es nicht (Verwaltung → Apps → Karte)');
    return d;
}
async function bildAdresse(db: Db, wer: Parameters<typeof alsBenutzer>[1], eb: Ebene, n: number, a: Ausschnitt, b: number, h: number) {
    if (eb.basis !== 'stadt') return getMap(basisVon(eb), eb, a, b, h);
    const d = await stadtDienst(db, wer, eb.thema ?? 'bplan', n); return getMapBei(d.adresse, d.layer, a, b, h);
}
  // Legende: aus den Fähigkeiten des Dienstes (LegendURL, nur vom selben Rechner), sonst GetLegendGraphic – je Layer, gemerkt
const faehig = new Map<string, Promise<string>>();
async function legenden(db: Db, wer: Parameters<typeof alsBenutzer>[1], eb: Ebene, n: number): Promise<string[]> {
    const [dienst, layer]: [string, string] = eb.basis === 'stadt' ? await stadtDienst(db, wer, eb.thema ?? 'bplan', n).then((d): [string, string] => [d.adresse, d.layer]) : [`${basisVon(eb)}${eb.dienst}`, eb.layer];
    const u = new URL(dienst); u.searchParams.set('SERVICE', 'WMS'); u.searchParams.set('REQUEST', 'GetCapabilities');
    if (!faehig.has(u.toString())) faehig.set(u.toString(), holen(u.toString(), 'application/xml, text/xml').then((x) => x.toString('utf8')).catch(() => ''));
    const xml = await faehig.get(u.toString())!;
    return layer.split(',').map((l) => { const x = legendeAus(xml, l); return x && new URL(x, dienst).host === new URL(dienst).host ? new URL(x, dienst).toString() : (() => {
      const g = new URL(dienst); for (const [k, v] of Object.entries({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetLegendGraphic', LAYER: l, FORMAT: 'image/png', SLD_VERSION: '1.1.0' })) g.searchParams.set(k, v); return g.toString(); })(); });
  }

/** Druckwerk (Block „karte“): Bilder, Legenden und Angaben für einen Platz von mm auf dem Blatt – die Bilder selbst (für das PDF) */
export async function kartenDruckDaten(db: Db, wer: Parameters<typeof alsBenutzer>[1], k: KartenAuftrag, mm: { breite: number; hoehe: number }): Promise<KartenDruck> {
  const a = druckAusschnitt(k, mm), { b, h } = bildpunkte(mm, 200);
  if (!inNrwUtm(a)) throw new Ablehnung('Kartenausschnitt außerhalb von NRW');
  const daten = (x: Buffer) => `data:${x[0] === 0x89 ? 'image/png' : x[0] === 0xff ? 'image/jpeg' : 'image/gif'};base64,${x.toString('base64')}`;
  const bild = (x: Buffer) => /^(\x89PNG|\xff\xd8|GIF8)/.test(x.subarray(0, 4).toString('latin1'));
  const S = k.ebenen.slice(0, 16).map((x) => ({ eb: ebene(String(x.id)), n: Number(x.n ?? 0), d: Math.min(100, Math.max(5, Number(x.d) || 100)) })).filter((x): x is { eb: Ebene; n: number; d: number } => !!x.eb && ausDienst(x.eb));
  // was ein Dienst nicht liefert, steht auf dem Blatt (unter den Quellen) – sonst sähe die Karte vollständig aus
  const fehlt: string[] = [];
  const bilder = (await Promise.all(S.map(async (x) => { try { const r = await holen(await bildAdresse(db, wer, x.eb, x.n, a, b, h), x.eb.format); if (bild(r)) return { src: daten(r), deckkraft: x.d }; fehlt.push(x.eb.titel); return null; }
    catch (f) { fehlt.push(`${x.eb.titel} (${(f as Error).message})`); return null; } }))).filter((x): x is { src: string; deckkraft: number } => !!x);
  const L = await Promise.all(S.filter((x) => !['blass', 'karte', 'luftbild'].includes(x.eb.id)).map(async (x) => ({ titel: x.eb.titel, zeichen: x.eb.zeichen,
    bilder: x.eb.zeichen ? [] : (await Promise.all((await legenden(db, wer, x.eb, x.n).catch(() => [])).map((u) => holen(u, 'image/*').then((r) => (bild(r) ? daten(r) : null)).catch(() => null)))).filter((y): y is string => !!y) })));
  const w = k.wo ? await grundstueckWerte(db, wer, k.wo.punkt ? { punkt: k.wo.punkt } : k.wo.anschrift ? { anschrift: k.wo.anschrift } : { projekt: String(k.wo.projekt ?? '') })
    .catch((f) => { fehlt.push(`Angaben zum Grundstück (${(f as Error).message})`); return null; }) : null;
  return { auftrag: k, bilder, angaben: angabenZeilen(w), legenden: L, quellen: kartenQuellen(S.map((x) => x.eb)) + (fehlt.length ? ` · Nicht geladen: ${fehlt.join(', ')}` : '') };
}

export function katasterRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/kataster', { preHandler: e.nurAngemeldet }, async (req) => katasterFuer(e.db, req.benutzer!, String((req.body as { projekt?: string } | undefined)?.projekt ?? '')));
  // Grundstückskarte: Mitte (Baustelle) und Werte; die Bilder der Ebenen holt der Server – der Browser spricht nur mit dem Bauportal

  app.get('/api/grundstueck/legende', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { ebene?: string; n?: string; i?: string }, eb = ebene(String(q.ebene ?? ''));
    if (!eb) throw new Ablehnung('Diese Ebene gibt es nicht');
    const L = await legenden(e.db, req.benutzer!, eb, Number(q.n ?? 0)), u = L[Number(q.i ?? 0)];
    if (!u) return reply.code(404).send();
    const bild = await holen(u, 'image/png, image/*').catch(() => null);
    if (!bild || !/^(\x89PNG|\xff\xd8|GIF8)/.test(bild.subarray(0, 4).toString('latin1'))) return reply.code(404).send();
    return reply.header('content-type', bild[0] === 0x89 ? 'image/png' : bild[0] === 0xff ? 'image/jpeg' : 'image/gif').header('cache-control', 'private, max-age=86400').send(bild);
  });
  app.get('/api/grundstueck/legenden', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { ebene?: string; n?: string }, eb = ebene(String(q.ebene ?? ''));
    return { anzahl: eb ? (await legenden(e.db, req.benutzer!, eb, Number(q.n ?? 0))).length : 0 };
  });
  // je Projekt (Baustelle) oder je Anschrift (App „Karte“)
  const wo = (req: FastifyRequest): Wo => { const b = (req.body ?? {}) as Wo;
    return b.punkt ? { punkt: { e: Number(b.punkt.e), n: Number(b.punkt.n) } } : b.anschrift ? { anschrift: String(b.anschrift) } : { projekt: String(b.projekt ?? '') }; };
  app.post('/api/grundstueck/ort', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = await punktVon(e.db, req.benutzer!, wo(req));
    return { e: Math.round(b.e * 100) / 100, n: Math.round(b.n * 100) / 100 };
  });
  app.post('/api/grundstueck/werte', { preHandler: e.nurAngemeldet }, async (req) => grundstueckWerte(e.db, req.benutzer!, wo(req)));
  // Koordinate in der Karte (Wunsch 19.12.2026): nur die Geländehöhe am angeklickten Punkt – schneller als alle Werte
  app.post('/api/grundstueck/hoehe', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { e?: unknown; n?: unknown }, x = Number(b.e), y = Number(b.n);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !inNrwUtm([x - 1, y - 1, x + 1, y + 1])) throw new Ablehnung('Der Punkt liegt nicht in NRW');
    return { hoehe_nhn: await hoehe(x, y) };
  });
  // Umgebung im 3D-Modell (Entscheidung 04.12.2026): die LoD2-Gebäude bis 80 m um die Baustelle als Dreiecke (kern/umgebung) – hinaus gehen
  // nur Koordinaten; gemerkt je Punkt, solange der Server läuft
  const umgebungen = new Map<string, Promise<{ teile: UmgebungsTeil[]; boden: number; fehler?: string }>>();
  app.post('/api/grundstueck/umgebung', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = await punktVon(e.db, req.benutzer!, wo(req));
    const k = `${Math.round(p.e)}|${Math.round(p.n)}`;
    if (!umgebungen.has(k)) {
      const laden = umgebungUm(p);
      umgebungen.set(k, laden); laden.then((u) => { if (u.fehler) umgebungen.delete(k); }, () => umgebungen.delete(k));   // gemerkt wird nur, was vollständig ist
    }
    // in die Achsen des Modells der Version (Nordrichtung, Kartenumrechnung aus dem Plan) – ohne Netz bezogen auf den Punkt der Baustelle
    const m = await netzLage(e.db, req.benutzer!, String((req.body as { version?: unknown } | undefined)?.version ?? ''));
    const { teile, boden, fehler } = await umgebungen.get(k)!;
    // die Karte als Fläche darunter (Wunsch 21.12.2026, App „Karte“ in 3D): Ausschnitt in UTM und seine Ecken (SW, SO, NO, NW) in denselben Achsen
    // wie die Häuser – umgerechnet wie sie, damit die Karte unter dem gedrehten Modell richtig liegt
    const r = 80, ecken: UmgebungsTeil = { k: 'boden', t: 'u', g: '', v: [-r, -r, r, -r, r, r, -r, r].flatMap((x, i) => (i % 2 ? [x * 100, 0] : [x * 100])), i: [] };
    const bodenEcken = (m ? inModell([ecken], p, boden, m.lage, m.umriss)[0]! : ecken).v;
    return { teile: m ? inModell(teile, p, boden, m.lage, m.umriss) : teile, boden: { bbox: [p.e - r, p.n - r, p.e + r, p.n + r], ecken: bodenEcken },
      quelle: LOD2_QUELLE, ...(fehler ? { fehler } : {}) };
  });
  // Maße des Hauses an der Baustelle – ein Eingang ins Gebäudemodell (24.12.2026): Umriss, Fassade, Dach; die Nachbarn ringsum, weil Wände an ihnen
  // keine Fassade sind. Steht an der Stelle kein Haus, wird nichts geraten.
  app.post('/api/grundstueck/haus', { preHandler: e.nurAngemeldet }, async (req) => {
    const p = await punktVon(e.db, req.benutzer!, wo(req));
    return { haus: hausAusLandesmodell(await gebaeudeUm(p, 60, 1000), p), quelle: LOD2_QUELLE };
  });
  // Gebäudehöhen für die App „Karte“ (Wunsch 05.12.2026): die Gebäude aus LoD2 bis 250 m um die Mitte der Karte (auf 100 m gerundet,
  // gemerkt, solange der Server läuft) – hinaus gehen nur Koordinaten
  const hoehen = new Map<string, Promise<GebaeudeHoehe[]>>();
  app.post('/api/grundstueck/hoehen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { e?: unknown; n?: unknown };
    const me = Math.round(Number(b.e) / 100) * 100, mn = Math.round(Number(b.n) / 100) * 100;
    if (!Number.isFinite(me) || !Number.isFinite(mn)) throw new Ablehnung('Ohne Ort keine Gebäudehöhen');
    const k = `${me}|${mn}`;
    if (!hoehen.has(k)) {
      const laden = (async () => {
        return hoehenAus(await gebaeudeUm({ e: me, n: mn }, 250, 2000));
      })();
      hoehen.set(k, laden); laden.catch(() => hoehen.delete(k));
    }
    return { gebaeude: await hoehen.get(k)!, quelle: LOD2_QUELLE };
  });
  // Links aus den Karten (Wunsch 04.12.2026): an der Stelle je eingeschalteter Ebene die Sachabfrage (HTML) – was darin verlinkt ist
  // (z. B. das PDF eines Bebauungsplans), kommt als Link zurück; Ebenen ohne Antwort fallen still weg
  app.post('/api/grundstueck/links', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { ebenen?: unknown };
    const ids = (Array.isArray(b.ebenen) ? b.ebenen : []).map(String).filter((x) => ebene(x) && ausDienst(ebene(x)!) && !['blass', 'karte', 'luftbild', 'gelaende'].includes(x)).slice(0, 12);
    if (!ids.length) return { links: [] };
    const p = await punktVon(e.db, req.benutzer!, wo(req));
    const ziele = (await Promise.all(ids.map(async (id) => {
      const eb = ebene(id)!;
      if (eb.basis !== 'stadt') return [{ titel: eb.titel, dienst: `${basisVon(eb)}${eb.dienst}`, layer: eb.layer }];
      const t = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select bplan_dienste from o_buero where id = $1', [BUERO_ID])).rows[0]?.bplan_dienste as string | undefined);
      return stadtDienste(t, eb.thema ?? 'bplan').map((d) => ({ titel: `${eb.titel}: ${d.stadt}`, dienst: d.adresse, layer: d.layer }));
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
    // Karte und Luftbild als fertige Kacheln von NRW (WMTS, gleiches Raster), die übrigen Ebenen als WMS-Bild genau dieser Kachel
    const adresse = eb.wmts ? wmtsAdresse(WMTS(), eb, st, i, j) : await bildAdresse(e.db, req.benutzer!, eb, n, a, KACHEL, KACHEL);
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
    const bild = await holen(await bildAdresse(e.db, req.benutzer!, eb, Number(q.n), a, b, h), eb.format);
    if (!/^(\x89PNG|\xff\xd8)/.test(bild.subarray(0, 4).toString('latin1'))) throw new Ablehnung(`${eb.quelle} liefert kein Kartenbild`);
    return reply.header('content-type', eb.format).header('cache-control', 'private, max-age=86400').send(bild);
  });
}
