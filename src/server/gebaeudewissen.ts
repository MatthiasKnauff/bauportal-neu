// Gebäudewissen auf dem Server: der Umriss eines Elements wird geprüft, und aus den Umrissen leitet die Datenbank ab, was aneinander
// grenzt (PostGIS) – nebeneinander mit der gemeinsamen Kantenlänge, übereinander mit der gemeinsamen Fläche. Diese Beziehungen
// (Woher: „aus den Umrissen“) führt das Programm nach; von Hand gesetzte bleiben unberührt.
// Ohne PostGIS auf dem Server (Produktion bis zur Freigabe) bleiben die Umrisse gespeichert, abgeleitet wird dann nichts.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { UMRISS_BEISPIEL, umrissLesen } from '../module/gebaeudewissen/geometrie';
import type { Verbindung } from './db';
import { Ablehnung, regelAnmelden } from './protokoll';

export const postgisDa = async (c: Pick<Verbindung, 'query'>): Promise<boolean> => (await c.query("select 1 from pg_extension where extname = 'postgis'")).rows.length > 0;

/** Was grenzt aneinander? Elemente gleicher Art einer Version: nebeneinander (Höhen überlappen oder fehlen, Umrisse berühren sich)
 *  oder übereinander (Oberkante des einen = Unterkante des anderen, Umrisse überdecken sich) – „von“ ist dann das untere. */
export async function nachbarn(c: Pick<Verbindung, 'query'>, version: string): Promise<{ von: string; nach: string; lage: 'seitlich' | 'darueber'; mass: number }[]> {
  const { rows } = await c.query(`
    with e as (select id, art, unten, oben, ST_GeomFromText(umriss) as g from o_wissen_element where version = $1 and not geloescht and umriss is not null and umriss <> ''),
    paar as (select a.id as a, b.id as b, a.unten as au, a.oben as ao, b.unten as bu, b.oben as bo,
        (a.unten is null or a.oben is null or b.unten is null or b.oben is null or (a.oben > b.unten + 0.01 and b.oben > a.unten + 0.01)) as gleiche_hoehe,
        ST_Touches(a.g, b.g) as beruehrt, ST_Length(ST_Intersection(a.g, b.g)) as laenge, ST_Area(ST_Intersection(a.g, b.g)) as flaeche
      from e a join e b on a.id < b.id and a.art = b.art and ST_Intersects(a.g, b.g))
    select a::text as von, b::text as nach, 'seitlich' as lage, round(laenge::numeric, 2)::float8 as mass from paar where gleiche_hoehe and beruehrt and laenge > 0.01
    union all
    select (case when abs(ao - bu) < 0.01 then a else b end)::text, (case when abs(ao - bu) < 0.01 then b else a end)::text, 'darueber', round(flaeche::numeric, 2)::float8
      from paar where not gleiche_hoehe and flaeche > 0.01 and (abs(ao - bu) < 0.01 or abs(bo - au) < 0.01)
    order by 1, 2`, [version]);
  return rows as { von: string; nach: string; lage: 'seitlich' | 'darueber'; mass: number }[];
}

/** Die Beziehungen „grenzt an“ aus den Umrissen einer Version so, wie die Umrisse es gerade sagen – als Folgebefehle. */
export async function nachbarnNachfuehren(c: Pick<Verbindung, 'query'>, version: unknown, projekt: unknown): Promise<Befehl[]> {
  if (!version || !(await postgisDa(c))) return [];
  const soll = await nachbarn(c, String(version));
  const ist = (await c.query("select id, von, nach, lage, mass from o_wissen_beziehung where version = $1 and not geloescht and art = 'grenzt_an' and herkunft_art = 'geometrie'", [version])).rows as Werte[];
  const key = (x: { von: unknown; nach: unknown; lage: unknown }) => `${x.von}|${x.nach}|${x.lage}`;
  const da = new Map(ist.map((z) => [key(z as never), z])), kopf = { objekt: 'wissen_beziehung', herkunft: 'geometrie' };
  const sollKeys = new Set(soll.map(key));
  return [
    ...soll.filter((s) => !da.has(key(s))).map((s): Befehl => ({ ...kopf, id: randomUUID(), art: 'anlegen', objektId: randomUUID(),
      werte: { projekt: projekt as string, version: version as string, von: s.von, nach: s.nach, art: 'grenzt_an', lage: s.lage, mass: s.mass, herkunft_art: 'geometrie', kennung: 'geometrie' } })),
    ...soll.filter((s) => da.has(key(s)) && Number(da.get(key(s))!.mass) !== s.mass).map((s): Befehl => ({ ...kopf, id: randomUUID(), art: 'aendern', objektId: String(da.get(key(s))!.id), werte: { mass: s.mass } })),
    ...ist.filter((z) => !sollKeys.has(key(z as never))).map((z): Befehl => ({ ...kopf, id: randomUUID(), art: 'loeschen', objektId: String(z.id) })),
  ];
}

export function gebaeudewissenRegelnAnmelden(): void {
  regelAnmelden('wissen_element', 'umriss', {
    async vor(_c, b, _vorher, werte) {
      const u = werte?.umriss;
      if ((b.art === 'anlegen' || b.art === 'aendern') && typeof u === 'string' && u.trim() !== '' && !umrissLesen(u))
        throw new Ablehnung(`Der Umriss ist nicht lesbar – erwartet wird ein geschlossenes Vieleck in Metern, z. B. ${UMRISS_BEISPIEL}`);
    },
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !['umriss', 'unten', 'oben', 'art'].some((k) => k in (werte ?? {}))) return [];
      return nachbarnNachfuehren(c, werte?.version ?? vorher?.version, werte?.projekt ?? vorher?.projekt);
    },
  });
}
