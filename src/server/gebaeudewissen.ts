// Gebäudewissen auf dem Server: der Umriss eines Elements wird geprüft, und aus den Umrissen leitet die Datenbank ab, was aneinander
// grenzt (PostGIS) – nebeneinander mit der gemeinsamen Kantenlänge, übereinander mit der gemeinsamen Fläche. Diese Beziehungen
// (Woher: „aus den Umrissen“) führt das Programm nach; von Hand gesetzte bleiben unberührt.
// Ohne PostGIS auf dem Server (Produktion bis zur Freigabe) bleiben die Umrisse gespeichert, abgeleitet wird dann nichts.
// Dazu der Generator: Die Bauteile, Aufbauten und Schichten des Gebäudemodells folgen dem Gebäudewissen (unten).
import { randomUUID } from 'node:crypto';
import { abgleich, type Vorhanden } from '../kern/abgleich';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { GW, sollAus } from '../module/gebaeudewissen/generator';
import { UMRISS_BEISPIEL, umrissLesen } from '../module/gebaeudewissen/geometrie';
import { VARIANTEN, VORLAGE_RUECKBAU, VORLAGE_WDVS, bestandsaufbautenAus, gespeichertes, hausAus, katalogAus, positionenAus, positionsnummern, vorlagenAus, type Katalogdaten } from '../module/gebaeudewissen/haus';
import { durchstich } from '../module/gebaeudewissen/wand';
import { stoffAus } from '../module/waermeschutz/regeln';
import type { Verbindung } from './db';
import { kostengruppen } from './gebaeudemodell';
import { Ablehnung, regelAnmelden, type Nacharbeit } from './protokoll';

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

// ---------- Der Generator am Server: Bauteile, Aufbauten und Schichten des Gebäudemodells folgen dem Gebäudewissen ----------
// Das Gebäudewissen ist die Quelle; was im Gebäudemodell steht, ist daraus geführt (Woher: „aus dem Gebäudewissen“). Kosten, Wärmeschutz und
// Ausschreibung rechnen auf diesen Bauteilen wie auf allen anderen – sie legen keine eigenen an.
const GEFUEHRT = 'gebaeudewissen';
type Zeile = Record<string, unknown>;
/** Eine Zeile der Datenbank für den Abgleich: geführt ist ein Feld, solange es so dasteht, wie der Generator es geschrieben hat. */
const vorhanden = (z: Zeile): Vorhanden => ({ id: String(z.id), werte: z as Werte, gefuehrt: (feld) => (z._stand as Record<string, { herkunft?: string }>)[feld]?.herkunft === GEFUEHRT });

/** Was die Rechnung aus den Katalogen braucht, aus der Datenbank – gelesen mit denselben Funktionen wie in der Ansicht (haus.ts). Die
 *  Positionen kommen aus der Positionsdatenbank (Katalog „position“), aus der auch die Kostenberechnung die Preise der Aufbauten nimmt. */
export async function katalogdatenLesen(c: Pick<Verbindung, 'query'>): Promise<{ daten: Katalogdaten; baustoffId: Map<string, string> }> {
  const eintraege = async (name: string, codes?: string[]) => (await c.query(`select werte from kern_nachschlag where name = $1${codes ? " and werte->>'code' = any($2::text[])" : ''} order by reihe`,
    codes ? [name, codes] : [name])).rows.map((r: { werte: Werte }) => r.werte);
  const { vorlagen } = vorlagenAus(await eintraege('bauteilvorlage', [VORLAGE_WDVS, VORLAGE_RUECKBAU]));
  const bestand = bestandsaufbautenAus(await eintraege('bestandsaufbau'));
  const positionen = positionenAus(await eintraege('position', positionsnummern(vorlagen)));
  const stoffe = (await c.query("select * from o_baustoff where not geloescht and kennung <> '' order by id")).rows as Zeile[];
  return { daten: { positionen, vorlagen, bestand, baustoffe: Object.fromEntries(stoffe.map((z) => [String(z.kennung), stoffAus(z as Werte)])) }, baustoffId: new Map(stoffe.map((z) => [String(z.kennung), String(z.id)])) };
}

/**
 * Die Bauteile, Aufbauten und Schichten einer Version so, wie das Gebäudewissen es gerade sagt – als Folgebefehle.
 * Je Hülle: das wahrscheinlichste Gebäude rechnen (dieselben Funktionen und dieselbe Grenze wie die Ansicht), daraus die Zeilen
 * (generator.ts), dann der Abgleich mit dem, was dasteht – wiedergefunden an Element und Kennung. Von Hand geänderte Werte bleiben.
 * Lässt sich ein Gebäude gerade nicht rechnen (die Angaben reichen nicht, ein Katalog fehlt), bleibt stehen, was da ist. Gibt es die
 * Hülle oder ihr Gebäude nicht mehr, gehen ihre Zeilen.
 */
export async function bauteileNachfuehren(c: Pick<Verbindung, 'query'>, version: string): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Zeile[];
  const huellen = await lies(`select e.id, e.projekt, to_jsonb(g) as gebaeude from o_wissen_element e join o_gebaeude g on g.id = e.gebaeude and not g.geloescht
    where e.version = $1 and not e.geloescht and e.art = 'huelle' order by e.id`, [version]);
  const istBauteile = await lies('select * from o_bauteil where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  const istAufbauten = await lies('select * from o_aufbau where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  if (!huellen.length && !istBauteile.length && !istAufbauten.length) return [];
  const istSchichten = istAufbauten.length ? await lies('select * from o_aufbau_schicht where aufbau = any($1) and not geloescht', [istAufbauten.map((a) => a.id)]) : [];
  const aussagen = huellen.length ? await lies('select * from o_wissen_aussage where version = $1 and not geloescht and element = any($2)', [version, huellen.map((h) => h.id)]) : [];
  const kataloge = huellen.length ? await katalogdatenLesen(c) : null, kg = huellen.length ? await kostengruppen(c) : new Map<string, string>();

  const befehle: Befehl[] = [], zuletzt: Befehl[] = [];   // zuletzt: Aufbauten gehen erst, wenn kein Bauteil mehr auf sie zeigt
  const kopf = { herkunft: GEFUEHRT };
  // beim Anlegen gilt die Herkunft für alle Felder, auch die leeren: Sie stehen ausdrücklich leer da und werden später gefüllt
  const anlegen = (objekt: string, id: string, projekt: unknown, werte: Werte): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'anlegen', objektId: id, herkunftFelder: Object.keys(werte), werte: { projekt: projekt as string, version, ...werte } });
  const aendern = (objekt: string, id: string, werte: Werte): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'aendern', objektId: id, werte });
  const loeschen = (objekt: string, id: string): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'loeschen', objektId: id });
  const schichtenWeg = (aufbau: string) => istSchichten.filter((x) => x.aufbau === aufbau).map((x) => loeschen('aufbau_schicht', String(x.id)));

  const leben = new Set(huellen.map((h) => String(h.id)));
  for (const h of huellen) {
    const id = String(h.id), zeilen = aussagen.filter((z) => z.element === id).map((z) => ({ id: String(z.id), werte: z as Werte }));
    const haus = hausAus(h.gebaeude as Werte, id, zeilen), katalog = katalogAus(kataloge!.daten, gespeichertes(zeilen).zeit ?? null);
    const d = haus && katalog ? durchstich(haus.elemente, haus.aussagen, katalog, {}, 'kosten', VARIANTEN) : null;
    if (!d?.wahrscheinlichste || !katalog) continue;   // lässt sich gerade nicht rechnen: Was da ist, bleibt stehen
    const soll = sollAus(id, d.bauteile, { baustoffId: (kennung) => kataloge!.baustoffId.get(kennung) ?? null, lambda: (stoff) => katalog.stoffe[stoff]?.lambda ?? null });

    // Aufbauten mit ihren Schichten
    const a = abgleich(soll.aufbauten, istAufbauten.filter((x) => x.element === id).map(vorhanden)), aufbauId = new Map(a.ids);
    for (const x of a.anlegen) { const neu = randomUUID(); aufbauId.set(x.kennung, neu); befehle.push(anlegen('aufbau', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of a.aendern) befehle.push(aendern('aufbau', x.id, x.werte));
    for (const x of soll.aufbauten) {
      const aid = aufbauId.get(x.kennung)!, s = abgleich(x.schichten, istSchichten.filter((z) => z.aufbau === aid).map(vorhanden));
      for (const y of s.anlegen) befehle.push(anlegen('aufbau_schicht', randomUUID(), h.projekt, { aufbau: aid, kennung: y.kennung, ...y.werte }));
      for (const y of s.aendern) befehle.push(aendern('aufbau_schicht', y.id, y.werte));
      for (const y of s.loeschen) befehle.push(loeschen('aufbau_schicht', y));
    }
    // Bauteile: Aufbau und Kostengruppe als Verweise. Ohne Kostengruppe im Soll (oder im Katalog) entscheidet die Regel aus Art und Lage.
    const b = abgleich(soll.bauteile.map((x) => ({ kennung: x.kennung, werte: { ...x.werte, aufbau: x.aufbau ? aufbauId.get(x.aufbau)! : null, ...(x.kg && kg.get(x.kg) ? { kostengruppe: kg.get(x.kg)! } : {}) } })),
      istBauteile.filter((x) => x.element === id).map(vorhanden));
    for (const x of b.anlegen) befehle.push(anlegen('bauteil', randomUUID(), h.projekt, { kennung: x.kennung, ...x.werte }));
    for (const x of b.aendern) befehle.push(aendern('bauteil', x.id, x.werte));
    for (const x of b.loeschen) befehle.push(loeschen('bauteil', x));
    for (const x of a.loeschen) zuletzt.push(...schichtenWeg(x), loeschen('aufbau', x));
  }
  // was zu keiner Hülle (mehr) gehört
  for (const x of istBauteile.filter((z) => !leben.has(String(z.element)))) befehle.push(loeschen('bauteil', String(x.id)));
  for (const x of istAufbauten.filter((z) => !leben.has(String(z.element)))) zuletzt.push(...schichtenWeg(String(x.id)), loeschen('aufbau', String(x.id)));
  return [...befehle, ...zuletzt];
}
/** Die Arbeit „Bauteile nachführen“ für eine Version – ans Ende des Vorgangs gestellt: einmal, mit dem fertigen Stand. */
const nachfuehren = (version: unknown): Nacharbeit | null => (version ? { schluessel: `gebaeudewissen:${String(version)}`, tun: (c) => bauteileNachfuehren(c, String(version)) } : null);

export function gebaeudewissenRegelnAnmelden(): void {
  // die Bauteile folgen den Aussagen, der Hülle (gibt es sie?) und den Angaben zum Gebäude (aus ihnen kommt die Größe)
  regelAnmelden('wissen_aussage', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
  regelAnmelden('wissen_element', 'bauteile', { amEnde: (_b, vorher, werte) => ((werte?.art ?? vorher?.art) === 'huelle' ? nachfuehren(werte?.version ?? vorher?.version) : null) });
  regelAnmelden('gebaeude', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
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
