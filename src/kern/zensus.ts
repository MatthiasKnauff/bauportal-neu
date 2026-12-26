// Zensus 2022 im Gitter: „Beheizte Gebäude mit Wohnraum nach Baujahr, Gebäudetyp und Energieträger in Gitterzellen“ (Statistische Ämter des Bundes und der
// Länder, 1 km, Stichtag 15.05.2022, erschienen 28.10.2025, Datenlizenz Deutschland – Namensnennung 2.0). Gezählt ist je Quadratkilometer, wie viele Häuser
// welchen Baujahrs und welcher Art womit heizen – alle drei Merkmale gemeinsam. Der Katalog „Zensus 2022“ liegt nur am Server (ein Eintrag je Zelle);
// ein Projekt bekommt den Auszug seiner Zelle (Feld `umgebung`), damit Gerät und Server dasselbe rechnen, auch ohne Netz.
// Hier: wo eine Koordinate im Gitter liegt, und wie Eintrag und Auszug gelesen werden. Was daraus für ein Haus folgt: module/gebaeudewissen/haeufigkeiten.ts.

/** Die Klassen der Tabelle, in der Reihenfolge des Katalogs (tools/zensuskatalog.py): Ein Eintrag nennt je Kombination drei Ziffern – Baujahr, Typ, Energie. */
export const ZENSUS_BAUJAHR: [number, number][] = [[0, 1918], [1919, 1949], [1950, 1959], [1960, 1969], [1970, 1979], [1980, 1989], [1990, 1999], [2000, 2009], [2010, 2015], [2016, 9999]];
/** Gebäudetyp: Hausart (Ein-/Zweifamilienhaus, Mehrfamilienhaus, anderes) und, wo die Tabelle sie nennt, die Bauweise. */
export const ZENSUS_TYP: { hausart: 'efh' | 'mfh' | 'andere'; bauweise?: 'frei' | 'doppel' | 'reihe' }[] = [
  { hausart: 'efh', bauweise: 'frei' }, { hausart: 'efh', bauweise: 'doppel' }, { hausart: 'efh', bauweise: 'reihe' }, { hausart: 'efh', bauweise: 'frei' }, { hausart: 'efh', bauweise: 'doppel' }, { hausart: 'efh', bauweise: 'reihe' },
  { hausart: 'mfh' }, { hausart: 'mfh' }, { hausart: 'mfh' }, { hausart: 'andere' }];
export const ZENSUS_ENERGIE = ['gas', 'heizoel', 'holz', 'biomasse', 'umwelt', 'strom', 'kohle', 'fernwaerme'] as const;
export type Energie = typeof ZENSUS_ENERGIE[number];
export const ENERGIE_TITEL: Record<Energie, string> = { gas: 'Gas', heizoel: 'Heizöl', holz: 'Holz, Holzpellets', biomasse: 'Biomasse (ohne Holz), Biogas', umwelt: 'Solar-/Geothermie, Wärmepumpen', strom: 'Strom (ohne Wärmepumpen)', kohle: 'Kohle', fernwaerme: 'Fernwärme' };
export const ZENSUS_WERK = 'Zensus 2022';
export const ZENSUS_QUELLE = 'Zensus 2022 (Statistische Ämter des Bundes und der Länder): Beheizte Gebäude mit Wohnraum nach Baujahr, Gebäudetyp und Energieträger in Gitterzellen von 1 km, Stichtag 15.05.2022';

/** Die Gitterzelle (1 km, INSPIRE-Gitter in ETRS89-LAEA, EPSG:3035) zu einer Koordinate – „N3148E4111“: Nord- und Ostwert der Südwestecke in km.
 *  Flächentreue Azimutalprojektion nach Lambert auf dem Ellipsoid GRS80, Mittelpunkt 52° N, 10° O (Snyder 1987, Gleichungen 24-17 ff.). */
export function zensusZelle(lat: number, lon: number): string {
  const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, e = Math.sqrt(e2), rad = Math.PI / 180;
  const q = (p: number) => { const s = Math.sin(p); return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s))); };
  const p0 = 52 * rad, l0 = 10 * rad, p = lat * rad, l = lon * rad, qp = q(Math.PI / 2), b = Math.asin(q(p) / qp), b0 = Math.asin(q(p0) / qp), rq = a * Math.sqrt(qp / 2);
  const d = (a * Math.cos(p0)) / Math.sqrt(1 - e2 * Math.sin(p0) ** 2) / (rq * Math.cos(b0)), g = rq * Math.sqrt(2 / (1 + Math.sin(b0) * Math.sin(b) + Math.cos(b0) * Math.cos(b) * Math.cos(l - l0)));
  const ost = 4321000 + g * d * Math.cos(b) * Math.sin(l - l0), nord = 3210000 + (g / d) * (Math.cos(b0) * Math.sin(b) - Math.sin(b0) * Math.cos(b) * Math.cos(l - l0));
  return `N${Math.floor(nord / 1000)}E${Math.floor(ost / 1000)}`;
}

/** Eine gezählte Kombination: Stellen in Baujahr, Typ und Energie, und wie viele Gebäude. */
export interface Zaehlung { baujahr: number; typ: number; energie: number; n: number }
/** Die Zählungen eines Eintrags („<Baujahr><Typ><Energie>:<Anzahl>“, durch Leerzeichen getrennt) – was nicht so aussieht, zählt nicht. */
export const zaehlungenLesen = (z: unknown): Zaehlung[] => String(z ?? '').split(' ').flatMap((x) => {
  const m = /^(\d)(\d)(\d):(\d+)$/.exec(x);
  return m && Number(m[3]) < ZENSUS_ENERGIE.length ? [{ baujahr: Number(m[1]), typ: Number(m[2]), energie: Number(m[3]), n: Number(m[4]) }] : [];
});

/** Der Auszug am Projekt: die Zelle der Baustelle mit ihren Zählungen, wofür er geholt wurde (Anschrift oder Standort – ändert sie sich, wird neu
 *  geholt), und für ganz Deutschland, wie viele Ein- und Zweifamilienhäuser frei stehen, Doppelhaushälften und Reihenhäuser sind. */
export interface Umgebung { zelle: string; fuer: string; z: string; de: { frei: number; doppel: number; reihe: number } }
export const umgebungLesen = (text: unknown): Umgebung | null => {
  if (typeof text !== 'string' || !text.startsWith('{')) return null;
  try { const u = JSON.parse(text) as Partial<Umgebung>; return typeof u.zelle === 'string' && typeof u.z === 'string' ? { zelle: u.zelle, fuer: String(u.fuer ?? ''), z: u.z, de: { frei: Number(u.de?.frei) || 0, doppel: Number(u.de?.doppel) || 0, reihe: Number(u.de?.reihe) || 0 } } : null; } catch { return null; }
};
/** Wofür ein Auszug gilt: der gespeicherte Standort des Projekts, sonst seine Anschrift. Ohne beides: leer – dann gibt es keinen. */
export const umgebungFuer = (p: { strasse?: unknown; plz?: unknown; ort?: unknown; lat?: unknown; lon?: unknown }): string => {
  const zahl = (x: unknown) => x != null && x !== '' && Number.isFinite(Number(x));
  if (zahl(p.lat) && zahl(p.lon)) return `${Number(p.lat)},${Number(p.lon)}`;
  const s = String(p.strasse ?? '').trim(), o = [String(p.plz ?? '').trim(), String(p.ort ?? '').trim()].filter(Boolean).join(' ');
  return s && o ? `${s}, ${o}` : '';
};
/** Der Auszug als Text fürs Feld `umgebung` des Projekts – aus dem Eintrag der Zelle und dem für ganz Deutschland. */
export function umgebungText(zelle: string, fuer: string, z: string, land: string): string {
  const de = { frei: 0, doppel: 0, reihe: 0 };
  for (const x of zaehlungenLesen(land)) { const b = ZENSUS_TYP[x.typ]?.bauweise; if (b) de[b] += x.n; }
  return JSON.stringify({ zelle, fuer, z, de } satisfies Umgebung);
}
