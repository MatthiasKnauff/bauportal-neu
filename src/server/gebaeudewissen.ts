// Gebäudewissen auf dem Server: Der Umriss einer Wohnung oder eines Geschosses wird geprüft, und aus den Umrissen rechnet die Datenbank
// bei Bedarf, was aneinander grenzt (PostGIS) – nebeneinander mit der gemeinsamen Kantenlänge, übereinander mit der gemeinsamen Fläche.
// Ohne PostGIS auf dem Server (Produktion bis zur Freigabe) bleiben die Umrisse gespeichert, berechnet wird dann nichts.
// Dazu der Generator: Die Bauteile, Aufbauten und Schichten des Gebäudemodells folgen den Angaben zum Gebäude (unten).
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { abgleich, entstanden, type Vorhanden } from '../kern/abgleich';
import type { Befehl } from '../kern/befehl';
import type { ObjektModell, Werte } from '../kern/modell';
import { aufbauSchicht as SCHICHT, bauteil as BAUTEIL } from '../module/gebaeudemodell/beipackzettel';
import { BIBLIOTHEK, GIBT_ES, aussagenAusZeilen, belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { NACH_BESTAND, beziehungenAlsAussagen, wieHeute } from '../module/gebaeudewissen/darstellung';
import { GW, geometrie, sollAus, type Belege } from '../module/gebaeudewissen/generator';
import { GENERATOR, istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { UMRISS_BEISPIEL, umrissLesen } from '../module/gebaeudewissen/geometrie';
import { haeufigkeitenAus, mitUmgebung } from '../module/gebaeudewissen/haeufigkeiten';
import { VARIANTEN, annahmeSchluessel, annahmeWerte, annahmenAus, bestandFuer, bestandsaufbautenAus, eigeneZeilen, gespeichertes, hausAus, katalogAus, mitErfasstem, positionenAus, positionsnummern, vorlagenAus, vorlagenNummern, type Annahmen, type Katalogdaten, type Neubaustand } from '../module/gebaeudewissen/haus';
import { NEUBAU_VORLAGEN, istNeubau } from '../module/gebaeudewissen/neubau';
import { HUELLTEILE, INNEN_VORLAGEN, innenAus } from '../module/gebaeudewissen/innen';
import { ANBAU_VORLAGEN, anbauVon, istErzeugt, mitAufstockung, ohneHinfaelliges, teilAlsNeubau, type Anbau } from '../module/gebaeudewissen/anbau';
import { MIT_SCHICHTEN, PLANARTEN, artenAb, eigeneArten, planSchichten, planVon, planmasse, zeigtGanzes } from '../module/gebaeudewissen/plan';
import { auswerten, prueffaelleAmHaus, type Auswertung, type Pruefhaus } from '../module/gebaeudewissen/pruefung';
import { befundeAus } from '../module/gebaeudewissen/schadstoffe';
import { geschossEbene } from '../module/gebaeudemodell/wohnflaeche';
import { istAnlage } from '../module/gebaeudewissen/technik';
import { durchstich } from '../module/gebaeudewissen/wand';
import { stoffAus } from '../module/waermeschutz/regeln';
import { belegBefehle, belegeJeFeld } from './darstellung';
import { alsBenutzer, type Absender, type Db, type Verbindung } from './db';
import { kostengruppen } from './gebaeudemodell';
import { Ablehnung, regelAnmelden, type Nacharbeit } from './protokoll';

export const postgisDa = async (c: Pick<Verbindung, 'query'>): Promise<boolean> => (await c.query("select 1 from pg_extension where extname = 'postgis'")).rows.length > 0;

/** Was grenzt aneinander? Die Wohnungen und Nutzungseinheiten einer Version: nebeneinander (Höhen überlappen oder fehlen, Umrisse berühren
 *  sich) oder übereinander (Oberkante der einen = Unterkante der anderen, Umrisse überdecken sich) – „von“ ist dann die untere.
 *  Gerechnet, wenn es gebraucht wird (der Generator fragt danach); gespeichert wird die Nachbarschaft nicht – sie folgt ganz aus den Umrissen. */
export async function nachbarn(c: Pick<Verbindung, 'query'>, version: string): Promise<{ von: string; nach: string; lage: 'seitlich' | 'darueber'; mass: number }[]> {
  if (!(await postgisDa(c))) return [];
  const { rows } = await c.query(`
    with e as (select id, unten, oben, ST_GeomFromText(umriss) as g from o_zone where version = $1 and not geloescht and umriss is not null and umriss <> ''),
    paar as (select a.id as a, b.id as b, a.unten as au, a.oben as ao, b.unten as bu, b.oben as bo,
        (a.unten is null or a.oben is null or b.unten is null or b.oben is null or (a.oben > b.unten + 0.01 and b.oben > a.unten + 0.01)) as gleiche_hoehe,
        ST_Touches(a.g, b.g) as beruehrt, ST_Length(ST_Intersection(a.g, b.g)) as laenge, ST_Area(ST_Intersection(a.g, b.g)) as flaeche
      from e a join e b on a.id < b.id and ST_Intersects(a.g, b.g))
    select a::text as von, b::text as nach, 'seitlich' as lage, round(laenge::numeric, 2)::float8 as mass from paar where gleiche_hoehe and beruehrt and laenge > 0.01
    union all
    select (case when abs(ao - bu) < 0.01 then a else b end)::text, (case when abs(ao - bu) < 0.01 then b else a end)::text, 'darueber', round(flaeche::numeric, 2)::float8
      from paar where not gleiche_hoehe and flaeche > 0.01 and (abs(ao - bu) < 0.01 or abs(bo - au) < 0.01)
    order by 1, 2`, [version]);
  return rows as { von: string; nach: string; lage: 'seitlich' | 'darueber'; mass: number }[];
}

// ---------- Der Generator am Server: Bauteile, Aufbauten und Schichten des Gebäudemodells folgen den Angaben zum Gebäude ----------
// Die Angaben sind die Quelle; was im Gebäudemodell steht, ist daraus geführt (Woher: „aus dem Gebäudewissen“). Kosten, Wärmeschutz und
// Ausschreibung rechnen auf diesen Bauteilen wie auf allen anderen – sie legen keine eigenen an.
type Zeile = Record<string, unknown>;
/** Eine Zeile der Datenbank für den Abgleich: geführt ist ein Feld, solange es so dasteht, wie der Generator es geschrieben hat – oder noch nie
 *  jemand etwas hineingeschrieben hat (ein Feld, das es erst seit einem neueren Stand des Programms gibt). */
const vorhanden = (z: Zeile): Vorhanden => ({ id: String(z.id), werte: z as Werte, seit: entstanden(z._stand), gefuehrt: (feld) => { const st = (z._stand as Record<string, { herkunft?: string }>)[feld]; return !st || st.herkunft === GENERATOR; } });

/** Was die Rechnung aus den Katalogen braucht, aus der Datenbank – gelesen mit denselben Funktionen wie in der Ansicht (haus.ts). Die
 *  Positionen kommen aus der Positionsdatenbank (Katalog „position“), aus der auch die Kostenberechnung die Preise der Aufbauten nimmt.
 *  `mehr`: dazu die Vorlagen, aus denen ein Neubau entsteht oder der Ausbau im Bestand erneuert wird. */
export async function katalogdatenLesen(c: Pick<Verbindung, 'query'>, mehr: string[] = []): Promise<{ daten: Katalogdaten; baustoffId: Map<string, string> }> {
  const eintraege = async (name: string, codes?: string[]) => (await c.query(`select werte from kern_nachschlag where name = $1${codes ? " and werte->>'code' = any($2::text[])" : ''} order by reihe`,
    codes ? [name, codes] : [name])).rows.map((r: { werte: Werte }) => r.werte);
  const { vorlagen } = vorlagenAus(await eintraege('bauteilvorlage', vorlagenNummern(mehr)), mehr);
  const bestand = bestandsaufbautenAus(await eintraege('bestandsaufbau'));
  const haeufigkeiten = haeufigkeitenAus(await eintraege('haeufigkeit'));
  const positionen = positionenAus(await eintraege('position', positionsnummern(vorlagen)));
  const stoffe = (await c.query("select * from o_baustoff where not geloescht and kennung <> '' order by id")).rows as Zeile[];
  return { daten: { positionen, vorlagen, bestand, haeufigkeiten, baustoffe: Object.fromEntries(stoffe.map((z) => [String(z.kennung), stoffAus(z as Werte)])) }, baustoffId: new Map(stoffe.map((z) => [String(z.kennung), String(z.id)])) };
}

/** Was an Außenwänden, Fenstern und Dachflächen einer Version als Bauteile dasteht (Plan, Aufmaß, Hand), je Gebäude – für Generator und Prüffälle. `allein`: Die
 *  Version hat nur ein Gebäude, dann gehört alles dazu. */
type Planstand = { zu: (gebaeude: string) => ReturnType<typeof planVon>; allein: boolean; zeilen: { id: string; werte: Werte; beleg?: Record<string, string> }[] };
const LEERER_PLAN: Planstand = { zeilen: [], zu: () => planVon([], [], '', false), allein: false };
async function planLesen(c: Pick<Verbindung, 'query'>, version: string, belege: ReturnType<typeof belegeAusZeilen>, alleGeschosse: Zeile[]): Promise<Planstand> {
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Zeile[];
  // so, wie sie heute sind: Sagt eine Planung an derselben Wand schon Geplantes, zeigen ihre Felder das
  const heutig = async (m: ObjektModell, zeilen: Zeile[]) => {
    const ids = zeilen.map((z) => z.id); if (!ids.length) return [];
    const angaben = await lies('select * from o_angabe a where version = $1 and not geloescht and traeger = any($2) and exists (select 1 from o_angabe x where x.traeger = a.traeger and not x.geloescht and x.zustand = any($3) union all select 1 from o_beziehung y where y.von = a.traeger and not y.geloescht and y.zustand = any($3))', [version, ids, NACH_BESTAND]);
    const spaeter = [...new Set(angaben.map((z) => z.traeger))], beziehungen = await lies('select * from o_beziehung b where version = $1 and not geloescht and von = any($2) and (von = any($3) or exists (select 1 from o_beziehung y where y.von = b.von and not y.geloescht and y.zustand = any($4)))', [version, ids, spaeter, NACH_BESTAND]);
    return wieHeute(m, zeilen.map((z) => ({ id: String(z.id), werte: z as Werte, beleg: belegeJeFeld(z) })), [...aussagenAusZeilen(angaben.map((z) => ({ id: String(z.id), werte: z as Werte })), belege), ...beziehungenAlsAussagen(m, beziehungen.map((z) => ({ id: String(z.id), werte: z as Werte })), belege)]);
  };
  const planZeilen = await heutig(BAUTEIL, await lies("select * from o_bauteil where version = $1 and not geloescht and art = any($3) and coalesce(kennung, '') not like $2", [version, GW + '%', PLANARTEN]));
  const allein = Number((await lies('select count(*) as n from o_gebaeude where version = $1 and not geloescht', [version]))[0]!.n) === 1;
  // … mit den Schichten ihrer Aufbauten: Daraus folgt, soweit eindeutig, wie die Wand gebaut ist
  const planAufbauten = [...new Set(planZeilen.flatMap(({ werte: z }) => (MIT_SCHICHTEN.includes(String(z.art)) && z.aufbau ? [String(z.aufbau)] : [])))], schichtenJe = new Map<string, { werte: Werte; beleg?: Record<string, string> }[]>();
  if (planAufbauten.length) for (const x of await heutig(SCHICHT, await lies("select s.* from o_aufbau_schicht s join o_aufbau a on a.id = s.aufbau where s.aufbau = any($1) and not s.geloescht and coalesce(a.kennung, '') not like $2", [planAufbauten, GW + '%']))) { const l = schichtenJe.get(String(x.werte.aufbau)); if (l) l.push(x); else schichtenJe.set(String(x.werte.aufbau), [x]); }
  const zu = (gebaeude: string) => planVon(planZeilen.map((z) => ({ ...z, schichten: planSchichten(schichtenJe.get(String(z.werte.aufbau ?? '')) ?? []) })), alleGeschosse.map((z) => ({ id: String(z.id), werte: z as Werte })), gebaeude, allein);
  return { zu, allein, zeilen: planZeilen };
}

/**
 * Die Geschosse, Bauteile, Aufbauten und Schichten einer Version so, wie die Angaben zum Gebäude es gerade sagen – als Folgebefehle.
 * Je Gebäude mit Angaben: das wahrscheinlichste Gebäude rechnen (dieselben Funktionen und dieselbe Grenze wie die Ansicht), daraus die
 * Zeilen (generator.ts), dann der Abgleich mit dem, was dasteht – wiedergefunden an Gebäude und Kennung. Von Hand geänderte Werte bleiben.
 * Lässt sich ein Gebäude gerade nicht rechnen (die Angaben reichen nicht, ein Katalog fehlt), bleibt stehen, was da ist. Hat ein Gebäude
 * keine Angaben (mehr) oder gibt es das Gebäude nicht mehr, gehen seine Zeilen.
 */
export async function bauteileNachfuehren(c: Pick<Verbindung, 'query'>, version: string): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Zeile[];
  // Aussagen, die für das ganze Gebäude gelten (ohne Träger) – die an einem einzelnen Bauteil oder Raum führt der Generator noch nicht
  const aussagen = await lies('select * from o_angabe where version = $1 and not geloescht and traeger is null', [version]);
  // ihre Belege – und die Belege, die das Programm im Projekt für die Bibliotheken führt (Annahmen, die es schon einmal geschrieben hat)
  // … und die der Bauteile aus dem Plan, mit deren Maßen gerechnet wird: alle Belege der Projekte (ein Beleg je Eingang – es sind wenige)
  // ein Neubau hat Angaben, sobald sein Flächenprogramm dasteht – auch bevor etwas entschieden ist
  const neubauten = (await lies("select id, projekt, to_jsonb(g) as gebaeude from o_gebaeude g where version = $1 and not geloescht and coalesce(programm, '') <> ''", [version])).filter((g) => istNeubau(g.gebaeude as Werte));
  // … und was innen (oder an Fenstern und Fassade) neu werden soll: am Gebäude, an einer Wohnung oder an einem Geschoss gesagt
  const zonen = await lies('select id, gebaeude, name from o_zone where version = $1 and not geloescht order by name, id', [version]), innenZiele = await lies("select * from o_angabe where version = $1 and not geloescht and zustand = 'ziel' and traeger_art in ('zone', 'geschoss') and (eigenschaft like 'innen\\_%' or eigenschaft = any($2))", [version, Object.keys(HUELLTEILE)]);
  // … und Anbauten und Aufstockungen: Gebäudeteile, die Aussagen hängen an ihnen
  const anbauTeile = (await lies("select * from o_gebaeudeteil where version = $1 and not geloescht and lage in ('anbau', 'aufstockung') and gebaeude is not null order by reihe, id", [version])).filter((t) => istErzeugt(t as Werte));
  const anbauAussagen = anbauTeile.length ? await lies("select * from o_angabe where version = $1 and not geloescht and traeger_art = 'gebaeudeteil' and traeger = any($2)", [version, anbauTeile.map((t) => t.id)]) : [];
  const belegZeilen = aussagen.length || neubauten.length || innenZiele.length || anbauTeile.length ? await lies('select * from o_beleg where not geloescht and (id = any($1) or projekt = any($2))',
    [[...new Set([...aussagen, ...innenZiele, ...anbauAussagen].map((z) => z.beleg))], [...new Set([...aussagen, ...neubauten, ...innenZiele, ...anbauTeile].map((z) => z.projekt))]]) : [];
  const belege = belegeAusZeilen(belegZeilen.map((z) => ({ id: String(z.id), werte: z as Werte })));
  const bibliothek = new Map(belegZeilen.filter((z) => String(z.kennung ?? '').startsWith(BIBLIOTHEK)).map((z) => [`${String(z.projekt)}|${String(z.kennung)}`, String(z.id)]));
  const jeGebaeude = new Map<string, { id: string; werte: Werte }[]>();
  for (const z of aussagen) { const g = String(z.gebaeude), l = jeGebaeude.get(g); if (l) l.push({ id: String(z.id), werte: z as Werte }); else jeGebaeude.set(g, [{ id: String(z.id), werte: z as Werte }]); }
  const alleGeschosse = await lies("select * from o_geschoss where version = $1 and not geloescht order by ebene, id", [version]), ort = new Map([...zonen, ...alleGeschosse].map((z) => [String(z.id), String(z.gebaeude ?? '')]));
  const mitInnen = innenZiele.length > 0 || aussagen.some((z) => String(z.eigenschaft).startsWith('innen_') && z.zustand === 'ziel');
  // „mit Angaben“: Jemand hat etwas zum Gebäude gesagt – die Annahmen, die das Programm selbst führt, zählen dafür nicht
  const mitAngaben = [...new Set([...[...jeGebaeude].filter(([, zeilen]) => eigeneZeilen(zeilen, belege).length).map(([g]) => g), ...neubauten.map((g) => String(g.id)), ...innenZiele.flatMap((z) => ort.get(String(z.traeger)) || []), ...anbauTeile.map((t) => String(t.gebaeude))])];
  const huellen = mitAngaben.length ? await lies('select id, projekt, to_jsonb(g) as gebaeude from o_gebaeude g where id = any($1) and version = $2 and not geloescht order by id', [mitAngaben, version]) : [];
  const istBauteile = await lies('select * from o_bauteil where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  const istAufbauten = await lies('select * from o_aufbau where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  // „wird ersetzt durch“ zwischen den geführten Bauteilen (Bestand → geplant)
  const istErsetzt = istBauteile.length ? await lies("select * from o_beziehung where version = $1 and not geloescht and art = 'ersetzt' and nach = any($2)", [version, istBauteile.map((x) => x.id)]) : [];
  // „gibt es geplant nicht“ an dem, was ersetzt wird (altes Fenster, alte Heizung): die Aussagen, die der Generator dazu geschrieben hat
  // … und woran die oberste Decke unter einer Aufstockung grenzt: heute an den Dachraum, geplant an beheizte Räume
  const istGrenzt = istBauteile.length ? await lies("select * from o_beziehung where version = $1 and not geloescht and art = 'grenzt_an' and von = any($2)", [version, istBauteile.map((x) => x.id)]) : [];
  const istWeg = (await lies("select * from o_angabe where version = $1 and not geloescht and eigenschaft = $2 and zustand = 'ziel' and traeger_art in ('bauteil', 'raum', 'geschoss')", [version, GIBT_ES]));
  const vonGenerator = (z: Zeile, feld = 'wort') => ((z._stand ?? {}) as Record<string, { herkunft?: string }>)[feld]?.herkunft === GENERATOR;
  const istLeistungen = await lies('select * from o_leistung where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  // die Geschosse der Version: geführte, und die, die jemand angelegt oder ein Plan gebracht hat – jede Ebene gibt es einmal
  const istGeschosse = alleGeschosse.filter((x) => String(x.kennung ?? '').startsWith(GW));
  if (!huellen.length && !istBauteile.length && !istAufbauten.length && !istLeistungen.length && !istGeschosse.length && !istWeg.some((z) => vonGenerator(z))) return [];
  // die Räume mit ihren Aufbauten – die geplanten, die aus den Zielen folgen, führt der Generator
  const raeume = mitInnen ? await lies('select * from o_raum where version = $1 and not geloescht order by id', [version]) : [];
  const raumAufbauten = raeume.length || istAufbauten.length ? await lies("select * from o_beziehung where version = $1 and not geloescht and art = 'hat_aufbau' and von_art = 'raum'", [version]) : [];
  // woran etwas hängt, das nicht das Programm führt (ein Raum, ein Bauteil, eine Wohnung), das bleibt – auch wenn es aus den Angaben nicht mehr folgt.
  // Eine Beziehung zählt nur, solange es den Baustein gibt, von dem sie ausgeht: Wer allein den Raum löscht, lässt sie für das Zurückholen stehen
  const benutzt = new Set(istGeschosse.length ? (await lies(`select geschoss::text as id from o_raum where version = $1 and not geloescht and geschoss = any($2)
    union select geschoss::text from o_zone where version = $1 and not geloescht and geschoss = any($2)
    union select geschoss::text from o_bauteil where version = $1 and not geloescht and geschoss = any($2) and coalesce(kennung, '') not like $3
    union select nach::text from o_beziehung z where version = $1 and not geloescht and nach = any($2)
      and not exists (select 1 from o_raum x where x.id = z.von and x.geloescht) and not exists (select 1 from o_zone x where x.id = z.von and x.geloescht) and not exists (select 1 from o_bauteil x where x.id = z.von and x.geloescht)`, [version, istGeschosse.map((x) => x.id), GW + '%'])).map((x) => String(x.id)) : []);
  const istSchichten = istAufbauten.length ? await lies('select * from o_aufbau_schicht where aufbau = any($1) and not geloescht', [istAufbauten.map((a) => a.id)]) : [];
  // Außenwände, Fenster und Dachflächen, die als Bauteile dastehen (Plan, Aufmaß, Hand): Mit ihren Maßen wird gerechnet, an sie hängt der Generator das Geplante
  const { zu: planZu, allein, zeilen: planZeilen } = huellen.length ? await planLesen(c, version, belege, alleGeschosse) : LEERER_PLAN;
  // … und welchen Aufbau sie haben: Zeigt der Plan keine Schichten, nimmt der Generator den für das Baujahr üblichen an (Entscheidung von Matthias, 24.12.2026)
  const istAufbauVon = await lies("select z.* from o_beziehung z join o_bauteil b on b.id = z.von where z.version = $1 and not z.geloescht and z.art = 'hat_aufbau' and z.von_art = 'bauteil' and b.art = any($2) and coalesce(b.kennung, '') not like $3", [version, PLANARTEN, GW + '%']);
  // … und welche Bauteilarten eines Neubaus schon als eigene Bauteile dastehen: Die stellt das Programm nicht noch einmal daneben
  const eigene = neubauten.length || anbauTeile.some((t) => t.lage === 'aufstockung') ? (await lies("select id, art, zustand, geschoss from o_bauteil where version = $1 and not geloescht and coalesce(kennung, '') not like $2", [version, GW + '%'])).map((z) => ({ id: String(z.id), werte: z as Werte })) : [];
  const kataloge = huellen.length ? await katalogdatenLesen(c, [...(neubauten.length ? NEUBAU_VORLAGEN : []), ...(mitInnen ? INNEN_VORLAGEN : []), ...(anbauTeile.length ? ANBAU_VORLAGEN : [])]) : null, kg = huellen.length ? await kostengruppen(c) : new Map<string, string>();
  // die Umgebung der Baustelle (Zensus 2022), wie sie am Projekt steht – je Projekt einmal gelesen
  const umgebungen = new Map(huellen.length ? (await lies('select id, umgebung from o_projekt where id = any($1)', [[...new Set(huellen.map((h) => h.projekt))]])).map((p): [string, unknown] => [String(p.id), p.umgebung]) : []);

  const befehle: Befehl[] = [], zuletzt: Befehl[] = [];   // zuletzt: Aufbauten gehen erst, wenn kein Bauteil mehr auf sie zeigt
  const kopf = { herkunft: GENERATOR };
  // beim Anlegen gilt die Herkunft für alle Felder, auch die leeren: Sie stehen ausdrücklich leer da und werden später gefüllt
  const anlegen = (objekt: string, id: string, projekt: unknown, werte: Werte): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'anlegen', objektId: id, herkunftFelder: Object.keys(werte), werte: { projekt: projekt as string, version, ...werte } });
  const aendern = (objekt: string, id: string, werte: Werte): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'aendern', objektId: id, werte });
  const loeschen = (objekt: string, id: string): Befehl => ({ ...kopf, id: randomUUID(), objekt, art: 'loeschen', objektId: id });
  const schichtenWeg = (aufbau: string) => istSchichten.filter((x) => x.aufbau === aufbau).map((x) => loeschen('aufbau_schicht', String(x.id)));

  const leben = new Set(huellen.map((h) => String(h.id))), paar = (z: Zeile) => ({ id: String(z.id), werte: z as Werte });
  const innenVon = (gebaeude: string, eigen: { id: string; werte: Werte }[]) => { const geschosse = alleGeschosse.filter((x) => x.gebaeude === gebaeude), meine = zonen.filter((x) => x.gebaeude === gebaeude), an = new Set([...geschosse, ...meine].map((x) => String(x.id)));
    return innenAus(gebaeude, { wohnung: (huellen.find((x) => x.id === gebaeude)?.gebaeude as Werte | undefined)?.nutzung === 'wohnung', raeume: raeume.filter((x) => an.has(String(x.geschoss))).map((x) => ({ ...paar(x), beleg: belegeJeFeld(x) })), zonen: meine.map(paar), geschosse: geschosse.map(paar), aussagen: aussagenAusZeilen([...eigen.filter((z) => z.werte.zustand === 'ziel'), ...innenZiele.filter((z) => an.has(String(z.traeger))).map(paar)], belege),
      flaechen: raumAufbauten.map((z) => ({ raum: String(z.von), rolle: String(z.rolle ?? ''), zustand: String(z.zustand), gefuehrt: vonGenerator(z, 'nach') })) }); };
  // eine Aufstockung nimmt das alte Dachgeschoss mit: was dort steht (Räume, Wände, Treppen aus dem Plan), Geschoss für Geschoss
  const wirdAufgestockt = anbauTeile.some((t) => t.lage === 'aufstockung'), inGeschossen = wirdAufgestockt ? await lies(`select id, geschoss, 'raum' as objekt, exists (select 1 from o_beziehung z where z.von = r.id and not z.geloescht and z.art = 'hat_aufbau' and z.zustand = 'bestand') as erfasst from o_raum r where version = $1 and not geloescht
    union all select id, geschoss, 'bauteil', art in ('innenwand', 'tuer') from o_bauteil where version = $1 and not geloescht and coalesce(kennung, '') !~ '^(gw|raumbuch|abbruch):'`, [version]) : [];
  const weg = new Set<string>(); let offenGeblieben = false;   // weg: was es geplant nicht mehr gibt, mit einer Aussage des Generators
  for (const h of huellen) {
    const id = String(h.id), zeilen = [...jeGebaeude.get(id) ?? []], eigen = eigeneZeilen(zeilen, belege), neubau = istNeubau(h.gebaeude as Werte);
    const katalog = katalogAus(kataloge!.daten, gespeichertes(eigen).zeit ?? null, befundeAus(eigen), neubau), bibliotheken = katalog?.bestand ?? null, haeufigkeiten = mitUmgebung(kataloge!.daten.haeufigkeiten, umgebungen.get(String(h.projekt)));
    // Die Annahmen aus den Bibliotheken stehen als Aussagen am Gebäude (Entscheidung 38): Was für das Gebäude gerade folgt und noch nicht
    // dasteht, kommt dazu – mit dem Beleg der Bibliothek. Nichts davon geht: Was nicht mehr folgt, bleibt daneben stehen und zählt nicht.
    const annahmen = (traeger: string, gruppen: Annahmen[], stehen: { id: string; werte: Werte }[], anbau = false) => { for (const gr of gruppen) {
      const schluessel = `${String(h.projekt)}|${gr.kennung}`;
      let beleg = bibliothek.get(schluessel);
      if (!beleg) {
        beleg = randomUUID(); bibliothek.set(schluessel, beleg); belege.set(beleg, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung });
        const werte: Werte = { projekt: h.projekt as string, quelle: gr.quelle, methode: gr.methode, stufe: gr.stufe, kennung: gr.kennung };
        befehle.push({ ...kopf, id: randomUUID(), objekt: 'beleg', art: 'anlegen', objektId: beleg, herkunftFelder: Object.keys(werte), werte });
      }
      const da = new Set(aussagenAusZeilen(stehen.filter((z) => z.werte.beleg === beleg), belege).map(annahmeSchluessel));
      for (const x of gr.aussagen) {
        if (da.has(annahmeSchluessel(x))) continue;
        const werte = annahmeWerte(traeger, x, beleg, anbau), neu = randomUUID();
        befehle.push(anlegen('angabe', neu, h.projekt, werte));
        stehen.push({ id: neu, werte });
      }
    } };
    const angebaut = anbauTeile.filter((t) => t.gebaeude === id).map((t) => ({ werte: t as Werte })); annahmen(id, annahmenAus(mitAufstockung(h.gebaeude as Werte, angebaut), id, ohneHinfaelliges(eigen, angebaut), bibliotheken, haeufigkeiten), zeilen);
    // … und die an einem Anbau: wie seine Teile üblicherweise gebaut werden
    const anbauten = anbauTeile.filter((t) => t.gebaeude === id).map((t): Anbau => { const tid = String(t.id), an = anbauAussagen.filter((z) => z.traeger === t.id).map(paar);
      const eigenT = eigeneZeilen(an, belege), beleg = belegeJeFeld(t).gebaeude; annahmen(tid, annahmenAus(teilAlsNeubau(h.gebaeude as Werte, t as Werte, eigenT), tid, eigenT, null, haeufigkeiten), an, true); return { ...(beleg ? { beleg } : {}), id: tid, name: String(t.name ?? '') || 'Anbau', werte: t as Werte, zeilen: an }; });
    const dortStehen = (g: Zeile[]) => inGeschossen.filter((x) => g.some((y) => y.id === x.geschoss));
    const teil = planZu(id), planJetzt = teil.bauteile.length ? planmasse(teil.bauteile, teil.geschosse, zeigtGanzes(belege)) : undefined, nachVorlage: Neubaustand = neubau ? { vorlagen: kataloge!.daten.vorlagen?.bau, arten: eigeneArten(eigene, alleGeschosse.map((z) => ({ id: String(z.id), werte: z as Werte })), id, allein) }
      : { vorlagen: kataloge!.daten.vorlagen?.bau, ...(mitInnen ? { innen: innenVon(id, eigen) } : {}), anbauten, artenAb: artenAb(eigene, alleGeschosse.map((z) => ({ id: String(z.id), werte: z as Werte })), id, allein) };
    // … was im alten Dachgeschoss abzubrechen ist, steht vielleicht schon einzeln da (Innenwände aus dem Plan, Aufbauten der Räume)
    const haus = mitErfasstem((erfasst) => hausAus(h.gebaeude as Werte, id, zeilen, belege, bibliotheken, haeufigkeiten, planJetzt, undefined, erfasst ? { ...nachVorlage, dachgeschossErfasst: true } : nachVorlage),
      (ab) => dortStehen(alleGeschosse.filter((x) => x.gebaeude === id && (geschossEbene(x as Werte, ab) ?? -9) >= ab)).some((x) => x.erfasst));
    if (!haus) { offenGeblieben = true; continue; }
    // die Belegstufe an den errechneten Werten: der schwächste Beleg ihrer Eingänge (Menge aus der Wand im Plan, Aufbau aus den Aussagen zur
    // Bauart). Eine geschätzte Fläche hat keinen Beleg (Punkt 45: Schätzmaße sind keine Aussagen) – dort steht keiner. Von Hand Geändertes bleibt.
    const mitBeleg = (objekt: string, felder: string[], teile: { kennung: string; belege?: Belege; werte: Werte }[], ids: Map<string, string>, ist: Zeile[], geaendert: { id: string; werte: Werte }[]) => {
      for (const x of teile) { const id = ids.get(x.kennung)!, da = ist.find((z) => z.id === id), v = da ? vorhanden(da) : null, neu = geaendert.find((y) => y.id === id);
        const meine = felder.filter((f) => !v || v.gefuehrt!(f) || (neu && f in neu.werte)), jetzt = da ? belegeJeFeld(da) : {};
        // ein eben geänderter Wert steht ohne Beleg da
        befehle.push(...belegBefehle({ objekt, objektId: id, herkunft: GENERATOR }, x.werte, Object.fromEntries(meine.map((f) => [f, x.belege?.[f] ?? null])), (f) => (neu && f in neu.werte ? null : jetzt[f] ?? null))); } };
    // Geschosse (Konzept: Gebäude → Geschosse → Räume → Bauteile): wo noch keines dieser Ebene steht, führt sie der Generator
    const eigeneGeschosse = alleGeschosse.filter((x) => x.gebaeude === id && !istGeschosse.includes(x)), unterDach = haus.geschosse.find((x) => x.name === 'Dachgeschoss')?.ebene ?? Math.max(0, ...haus.geschosse.map((x) => x.ebene)) + 1, ebeneAus = (x: Zeile) => geschossEbene(x as Werte, unterDach);
    const geschossId = new Map(eigeneGeschosse.flatMap((x): [number, string][] => { const e = ebeneAus(x); return e == null ? [] : [[e, String(x.id)]]; })), sollGeschosse = haus.geschosse.filter((x) => !geschossId.has(x.ebene))
      .map((x) => ({ kennung: `${GW}geschoss:${x.ebene}`, ebene: x.ebene, belege: (x.beleg ? { flaeche: x.beleg } : {}) as Belege, werte: { gebaeude: id, name: x.name, ebene: x.ebene, hoehe: x.hoehe, flaeche: x.flaeche, zustand: x.neu ? '' : 'bestand' } as Werte }));
    // Die Geschosse einer Aufstockung: neue Ebenen. Steht dort schon eines, das es heute gibt (das alte Dachgeschoss, ein Dachboden), geht es mit seinem Inhalt;
    // zeigt eine Planung das neue schon, ist es dasselbe
    const oben = haus.aufgestockt, neuDort = new Map<number, string>(), alte = oben ? eigeneGeschosse.filter((x) => { const e = ebeneAus(x); if (e == null || e < oben.ab) return false; if (x.zustand) return true; const allein = !eigeneGeschosse.some((y) => y !== x && ebeneAus(y) === e); if (oben.dachgeschoss && e === oben.ab && allein) return true; neuDort.set(e, String(x.id)); return false; }) : [];
    if (oben) {
      if (oben.dachgeschoss) for (const x of sollGeschosse) if (x.ebene === oben.ab) x.werte.zustand = 'abbruch';
      for (const x of oben.geschosse) if (!neuDort.has(x.ebene)) sollGeschosse.push({ kennung: `${GW}geschoss:${x.ebene}@${oben.id}`, ebene: x.ebene, belege: x.beleg ? { flaeche: x.beleg } : {}, werte: { gebaeude: id, name: x.name, ebene: x.ebene, hoehe: x.hoehe, flaeche: x.flaeche, zustand: '' } });
    }
    const gs = abgleich(sollGeschosse, istGeschosse.filter((x) => x.gebaeude === id).map(vorhanden)), gsId = new Map(gs.ids);
    for (const x of gs.anlegen) { const neu = randomUUID(); gsId.set(x.kennung, neu); befehle.push(anlegen('geschoss', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of gs.aendern) befehle.push(aendern('geschoss', x.id, x.werte));
    for (const x of sollGeschosse) (x.kennung.includes('@') ? neuDort : geschossId).set(x.ebene, gsId.get(x.kennung)!);
    // Zu einem Geschoss aus einem Plan oder von Hand ergänzt die Schätzung, was niemand gesagt hat (Konzept: „fehlende Informationen anhand von
    // Typologien ergänzen“) – Höhe und Fläche, solange dort nichts anderes steht. Gibt es eine Ebene doppelt oder zählt sie nicht (mehr) zum Haus, ergänzt sie nichts,
    // und was sie früher ergänzt hat, geht wieder.
    const dazuGesagt = eigeneGeschosse.map((y) => { const e = ebeneAus(y), x = eigeneGeschosse.some((z) => z !== y && ebeneAus(z) === e) ? undefined : haus.geschosse.find((g) => g.ebene === e);
      return { kennung: String(y.id), belege: (x?.beleg ? { flaeche: x.beleg } : {}) as Belege, werte: { hoehe: x?.hoehe ?? null, flaeche: x?.flaeche ?? null } as Werte }; });
    const eg = abgleich(dazuGesagt, eigeneGeschosse.map((x) => { const v = vorhanden(x); return { ...v, werte: { ...x, kennung: x.id } as Werte, gefuehrt: (feld: string) => x[feld] == null || v.gefuehrt!(feld) }; }));
    for (const x of eg.aendern) befehle.push(aendern('geschoss', x.id, x.werte));
    mitBeleg('geschoss', ['flaeche'], sollGeschosse, gsId, istGeschosse, gs.aendern); mitBeleg('geschoss', ['flaeche'], dazuGesagt, eg.ids, eigeneGeschosse, eg.aendern);

    // die Bauteile: Sie brauchen die Kataloge – die Geschosse oben folgen allein aus den Angaben
    const d = katalog ? durchstich(haus.elemente, haus.aussagen, katalog, {}, 'kosten', VARIANTEN) : null;
    // lässt sich gerade nicht rechnen: Was da ist, bleibt stehen – auch das Geschoss, in dem es steht
    const gerechnet = !!d?.wahrscheinlichste && !!katalog, stehtNoch = new Set(gerechnet ? [] : istBauteile.filter((x) => x.gebaeude === id).map((x) => String(x.geschoss)));
    for (const x of gs.loeschen) if (!benutzt.has(x) && !stehtNoch.has(x)) zuletzt.push(loeschen('geschoss', x));
    if (!d?.wahrscheinlichste || !katalog) { offenGeblieben = true; continue; }
    const soll = sollAus(id, d.bauteile, { baustoffId: (kennung) => kataloge!.baustoffId.get(kennung) ?? null, lambda: (stoff) => katalog.stoffe[stoff]?.lambda ?? null, stufe: (b) => belege.get(b)?.stufe }, haus.planTeile, d.bestand, haus.flaechenBeleg, oben);
    // … und die geführten Bauteile stehen in ihrem Geschoss (die neben einem Bauteil aus dem Plan in dessen)
    const ebeneJe = new Map(haus.elemente.map((e) => [e.id, e.ebene]));
    for (const x of geometrie(id, haus, planJetzt?.decken)) { if (x.ebene != null) ebeneJe.set(`decke.${x.ebene}`, x.ebene); soll.bauteile.push(x); }
    for (const x of soll.bauteile) { const e = x.ebene ?? ebeneJe.get(x.kennung.slice(GW.length).replace(/:(bestand|ziel)(:.*)?$/, '')); if (!('geschoss' in x.werte)) x.werte.geschoss = (e != null && (oben && anbauVon(x.kennung) === oben.id ? neuDort : geschossId).get(e)) || null; }

    // Aufbauten mit ihren Schichten
    const a = abgleich(soll.aufbauten, istAufbauten.filter((x) => x.gebaeude === id).map(vorhanden)), aufbauId = new Map(a.ids);
    for (const x of a.anlegen) { const neu = randomUUID(); aufbauId.set(x.kennung, neu); befehle.push(anlegen('aufbau', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of a.aendern) befehle.push(aendern('aufbau', x.id, x.werte));
    for (const x of soll.aufbauten) {
      const aid = aufbauId.get(x.kennung)!, s = abgleich(x.schichten, istSchichten.filter((z) => z.aufbau === aid).map(vorhanden));
      const ids = new Map(s.ids);
      for (const y of s.anlegen) { const neu = randomUUID(); ids.set(y.kennung, neu); befehle.push(anlegen('aufbau_schicht', neu, h.projekt, { aufbau: aid, kennung: y.kennung, ...y.werte })); }
      for (const y of s.aendern) befehle.push(aendern('aufbau_schicht', y.id, y.werte));
      for (const y of s.loeschen) befehle.push(loeschen('aufbau_schicht', y));
      // die Schichten, die der Plan nennt, zeigen auf seinen Beleg
      mitBeleg('aufbau_schicht', ['material', 'dicke', 'baustoff', 'lambda'], x.schichten.filter((y) => y.belege), ids, istSchichten, s.aendern);
    }
    // Bauteile: Aufbau und Kostengruppe als Verweise. Ohne Kostengruppe im Soll (oder im Katalog) entscheidet die Regel aus Art und Lage.
    const b = abgleich(soll.bauteile.map((x) => ({ kennung: x.kennung, werte: { ...x.werte, aufbau: x.aufbau ? aufbauId.get(x.aufbau)! : null, ...(x.kg && kg.get(x.kg) ? { kostengruppe: kg.get(x.kg)! } : {}) } })),
      istBauteile.filter((x) => x.gebaeude === id).map(vorhanden));
    const bauteilId = new Map(b.ids);
    for (const x of b.anlegen) { const neu = randomUUID(); bauteilId.set(x.kennung, neu); befehle.push(anlegen('bauteil', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of b.aendern) befehle.push(aendern('bauteil', x.id, x.werte));
    // Leistungen (Rückbau, Gerüst, Anschlüsse): Aufbau, Kostengruppe und das Bauteil, aus dem die Menge kommt, als Verweise
    const l = abgleich(soll.leistungen.map((x) => ({ kennung: x.kennung, werte: { ...x.werte, aufbau: x.aufbau ? aufbauId.get(x.aufbau)! : null, bauteil: x.bauteilId ?? ((x.bauteil && bauteilId.get(x.bauteil)) || null), kostengruppe: (x.kg && kg.get(x.kg)) || null } })),
      istLeistungen.filter((x) => x.gebaeude === id).map(vorhanden));
    const leistungId = new Map(l.ids);
    for (const x of l.anlegen) { const neu = randomUUID(); leistungId.set(x.kennung, neu); befehle.push(anlegen('leistung', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of l.aendern) befehle.push(aendern('leistung', x.id, x.werte));
    const mitAufbau = <T extends { aufbau: string | null; werte: Werte }>(teile: T[]) => teile.map((x) => ({ ...x, werte: { ...x.werte, aufbau: x.aufbau ? aufbauId.get(x.aufbau)! : null } }));
    mitBeleg('aufbau', ['name', 'u_wert'], soll.aufbauten, aufbauId, istAufbauten, a.aendern);
    mitBeleg('bauteil', ['menge', 'aufbau'], mitAufbau(soll.bauteile), bauteilId, istBauteile, b.aendern); mitBeleg('leistung', ['menge'], soll.leistungen, leistungId, istLeistungen, l.aendern);
    for (const x of l.loeschen) befehle.push(loeschen('leistung', x));
    // „wird ersetzt durch“ (Plan-Dokument, Zustände: „Ändert es sich, steht das geplante neben dem Bestand und ist mit ihm über ‚wird ersetzt durch‘
    // verbunden“): je Bauteil, das im Bestand und geplant dasteht, eine Beziehung für den geplanten Zustand – mit dem Beleg der Aussage, aus
    // der die Änderung folgt (Entscheidung von Matthias, 23.12.2026): die jüngste Aussage zum geplanten Zustand, die diesen Teil betrifft
    const teilVon = (eigenschaft: string) => (/^dach/.test(eigenschaft) ? 'dach' : /^ogd/.test(eigenschaft) ? 'decke_oben' : /^kellerdecke/.test(eigenschaft) ? 'kellerdecke' : eigenschaft === 'fenster' ? 'fenster' : istAnlage(eigenschaft.replace(/_leistung$/, '')) ? eigenschaft.replace(/_leistung$/, '') : 'wand');
    const ausloeser = (kennung: string) => eigen.filter((z) => z.werte.zustand === 'ziel' && teilVon(String(z.werte.eigenschaft)) === /^gw:([a-z_]+)/.exec(kennung)?.[1]).at(-1)?.werte.beleg as string | undefined;
    // … von einem geführten Bauteil im Bestand (`…:bestand`) – oder von dem aus dem Plan, neben das das Geplante tritt
    const vonId = (x: (typeof soll.bauteile)[number]) => x.ersetzt ?? (x.kennung.endsWith(':ziel') ? bauteilId.get(x.kennung.replace(/:ziel$/, ':bestand')) : undefined);
    const sollErsetzt = soll.bauteile.flatMap((x) => { const von = vonId(x), beleg = x.grund ?? ausloeser(x.kennung); return von && beleg ? [{ von, nach: bauteilId.get(x.kennung)!, beleg, statt: !!x.statt }] : []; });
    // alle Verbindungen zu geführten Bauteilen dieses Gebäudes – auch zu denen, die gleich gehen (ihre Verbindung geht mit)
    const meine = new Set([...bauteilId.values(), ...istBauteile.filter((x) => x.gebaeude === id).map((x) => String(x.id))]), daErsetzt = istErsetzt.filter((z) => meine.has(String(z.nach)));
    for (const e of sollErsetzt) {
      const da = daErsetzt.find((z) => z.nach === e.nach);
      if (!da) befehle.push(anlegen('beziehung', randomUUID(), h.projekt, { von: e.von, von_art: 'bauteil', art: 'ersetzt', nach: e.nach, nach_art: 'bauteil', zustand: 'ziel', beleg: e.beleg }));
      else if (da.von !== e.von || da.beleg !== e.beleg) befehle.push(aendern('beziehung', String(da.id), { von: e.von, beleg: e.beleg }));
    }
    for (const z of daErsetzt) if (!sollErsetzt.some((e) => e.nach === z.nach)) befehle.push(loeschen('beziehung', String(z.id)));
    // Was ersetzt wird, gibt es geplant nicht mehr: eine Aussage am alten Teil mit demselben Beleg. Hat jemand (oder ein Plan) dazu selbst etwas gesagt, gilt das.
    const geht = new Map(sollErsetzt.filter((e) => e.statt).map((e) => [e.von, e.beleg]));
    // … und was mit dem alten Dach geht: die Bauteile aus dem Plan, das Dachgeschoss mit allem, was darin steht – mit dem Beleg der Entscheidung für die Aufstockung
    const artVon = new Map<string, string>();
    if (oben?.beleg) for (const [x, objekt] of [...oben.gehtImPlan.map((x) => [x, 'bauteil']), ...alte.map((x) => [String(x.id), 'geschoss']), ...dortStehen([...alte, ...istGeschosse.filter((x) => x.id === gsId.get(`${GW}geschoss:${oben.ab}`))]).map((x) => [String(x.id), String(x.objekt)])] as [string, string][]) { geht.set(x, oben.beleg); artVon.set(x, objekt); }
    for (const [von, beleg] of geht) { weg.add(von);
      const dort = istWeg.filter((z) => z.traeger === von), da = dort.find((z) => vonGenerator(z));
      if (!dort.length) befehle.push(anlegen('angabe', randomUUID(), h.projekt, { traeger: von, traeger_art: artVon.get(von) ?? 'bauteil', eigenschaft: GIBT_ES, wort: 'nein', zustand: 'ziel', beleg }));
      else if (da && da.beleg !== beleg) befehle.push(aendern('angabe', String(da.id), { beleg }));
    }
    const ausPlan = new Set(teil.bauteile.map((x) => x.id)), hier = new Set([...meine, ...ausPlan]);
    for (const z of istWeg) if (vonGenerator(z) && hier.has(String(z.traeger)) && !geht.has(String(z.traeger))) befehle.push(loeschen('angabe', String(z.id)));
    { const decke = oben?.beleg ? bauteilId.get(`${GW}decke_oben:bestand`) : undefined, heute = String(eigen.find((z) => z.werte.eigenschaft === 'dach_oben' && z.werte.zustand === 'bestand')?.werte.beleg ?? oben?.beleg ?? '');
      const sollGrenzt = decke ? [{ zustand: 'bestand', gegen: 'dachraum', beleg: heute }, { zustand: 'ziel', gegen: 'beheizt', beleg: oben!.beleg! }] : [];
      for (const x of sollGrenzt) { const da = istGrenzt.find((z) => z.von === decke && z.zustand === x.zustand); if (!da) befehle.push(anlegen('beziehung', randomUUID(), h.projekt, { von: decke!, von_art: 'bauteil', art: 'grenzt_an', ...x })); else if (da.beleg !== x.beleg && vonGenerator(da, 'gegen')) befehle.push(aendern('beziehung', String(da.id), { beleg: x.beleg })); }
      for (const z of istGrenzt) if (vonGenerator(z, 'gegen') && meine.has(String(z.von)) && !(z.von === decke && sollGrenzt.length)) befehle.push(loeschen('beziehung', String(z.id))); }
    // Eine Wand, ein Fenster aus dem Plan ohne Aufbau hat den üblichen: „hat den Aufbau“ im Bestand, mit dem schwächsten Beleg der Annahmen, aus denen er folgt.
    // Sagt der Plan oder jemand selbst etwas zum Aufbau, gilt das – die Annahme geht.
    const ueblich = new Map<string, { nach: string; beleg: string }>();
    for (const [el, teile] of haus.planTeile) {
      const w = el.startsWith('wand.') ? d.bestand.wand : el.startsWith('fenster.') ? d.bestand.fenster : null, nach = aufbauId.get(el.startsWith('wand.') ? 'gw:wand:bestand' : 'gw:fenster:bestand'); if (!w?.beleg || !nach) continue;
      for (const t of teile) { const dort = istAufbauVon.filter((z) => z.von === t.id), zeile = planZeilen.find((z) => z.id === t.id);
        if (dort.some((z) => !vonGenerator(z, 'nach')) || (!dort.length && zeile?.werte.aufbau)) continue;   // im Feld steht einer von früher
        ueblich.set(t.id, { nach, beleg: w.beleg }); }
    }
    for (const [von, x] of ueblich) { const da = istAufbauVon.find((z) => z.von === von);
      if (!da) befehle.push(anlegen('beziehung', randomUUID(), h.projekt, { von, von_art: 'bauteil', art: 'hat_aufbau', nach: x.nach, nach_art: 'aufbau', zustand: 'bestand', beleg: x.beleg }));
      else if (da.nach !== x.nach || da.beleg !== x.beleg) befehle.push(aendern('beziehung', String(da.id), x)); }
    for (const z of istAufbauVon) if (vonGenerator(z, 'nach') && !ueblich.has(String(z.von)) && ausPlan.has(String(z.von))) befehle.push(loeschen('beziehung', String(z.id)));
    // Boden, Wand, Decke der Räume: „hat den Aufbau“ im geplanten Zustand, mit dem Beleg der Entscheidung
    const hierRaeume = new Set(raeume.filter((x) => ort.get(String(x.geschoss)) === id).map((x) => String(x.id))), istFlaechen = raumAufbauten.filter((z) => vonGenerator(z, 'nach') && hierRaeume.has(String(z.von)));
    for (const x of soll.raumflaechen) { const da = istFlaechen.find((z) => z.von === x.raum && z.rolle === x.rolle), nach = aufbauId.get(x.aufbau)!;
      if (!da) befehle.push(anlegen('beziehung', randomUUID(), h.projekt, { von: x.raum, von_art: 'raum', art: 'hat_aufbau', rolle: x.rolle, nach, nach_art: 'aufbau', zustand: 'ziel', beleg: x.beleg }));
      else if (da.nach !== nach || da.beleg !== x.beleg) befehle.push(aendern('beziehung', String(da.id), { nach, beleg: x.beleg })); }
    for (const z of istFlaechen) if (!soll.raumflaechen.some((x) => x.raum === z.von && x.rolle === z.rolle)) befehle.push(loeschen('beziehung', String(z.id)));
    for (const x of b.loeschen) befehle.push(loeschen('bauteil', x));
    for (const x of a.loeschen) zuletzt.push(...schichtenWeg(x), loeschen('aufbau', x));
  }
  // was zu keinem Gebäude mit Angaben (mehr) gehört
  { const tot = new Set(istBauteile.filter((z) => !leben.has(String(z.gebaeude))).map((z) => String(z.id))); for (const z of istErsetzt) if (tot.has(String(z.nach))) befehle.push(loeschen('beziehung', String(z.id)));
    // … und „gibt es geplant nicht“ an einem Bauteil, das selbst nicht mehr dasteht
    const da = new Set([...istBauteile, ...planZeilen].map((z) => String(z.id)));
    // … und der angenommene Aufbau einer Wand aus dem Plan, wenn es zum Gebäude keine Angaben mehr gibt
    if (!huellen.length) for (const z of istAufbauVon) if (vonGenerator(z, 'nach')) befehle.push(loeschen('beziehung', String(z.id)));
    // … und was geplant an Räumen hing, wenn innen nirgends mehr etwas neu werden soll oder das Gebäude keine Angaben mehr hat
    { const mit = new Set(raeume.filter((x) => leben.has(ort.get(String(x.geschoss)) ?? '')).map((x) => String(x.id))); for (const z of raumAufbauten) if (vonGenerator(z, 'nach') && !mit.has(String(z.von)) && (!mitInnen || raeume.some((x) => x.id === z.von))) befehle.push(loeschen('beziehung', String(z.id))); }
    for (const z of istWeg) if (vonGenerator(z) && (tot.has(String(z.traeger)) || (!da.has(String(z.traeger)) && !weg.has(String(z.traeger)) && !offenGeblieben))) befehle.push(loeschen('angabe', String(z.id))); }
  for (const x of istLeistungen.filter((z) => !leben.has(String(z.gebaeude)))) befehle.push(loeschen('leistung', String(x.id)));
  for (const x of istBauteile.filter((z) => !leben.has(String(z.gebaeude)))) befehle.push(loeschen('bauteil', String(x.id)));
  for (const x of istGeschosse.filter((z) => !leben.has(String(z.gebaeude)) && !benutzt.has(String(z.id)))) zuletzt.push(loeschen('geschoss', String(x.id)));
  for (const x of istAufbauten.filter((z) => !leben.has(String(z.gebaeude)))) zuletzt.push(...schichtenWeg(String(x.id)), loeschen('aufbau', String(x.id)));
  return [...befehle, ...zuletzt];
}

/** Die Prüffälle aller Häuser, die die Person sehen darf, je Eigenschaft ausgewertet (Forschungsdokument A6: „Nach einigen hundert Bestätigungen über alle
 *  Projekte zeigt sich je Eigenschaft, ob die Spannen stimmen“) – aus der gültigen Version jedes Projekts. Hinaus gehen nur die Zahlen, keine Häuser. */
export async function pruefungUeberAlle(db: Db, wer: Absender): Promise<{ haeuser: number; je: Auswertung[] }> {
  return alsBenutzer(db, wer, async (c) => {
    const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Zeile[], paar = (z: Zeile) => ({ id: String(z.id), werte: z as Werte });
    const gebaeude = await lies("select g.id, g.version, g.projekt, to_jsonb(g) as werte, p.umgebung from o_gebaeude g join o_version v on v.id = g.version join o_projekt p on p.id = g.projekt where v.bereich = 'gebaeudemodell' and v.gueltig and not v.geloescht and not g.geloescht and not p.geloescht order by g.version, g.id", []);
    if (!gebaeude.length) return { haeuser: 0, je: [] };
    const versionen = [...new Set(gebaeude.map((g) => String(g.version)))], { daten } = await katalogdatenLesen(c);
    const belege = belegeAusZeilen((await lies('select * from o_beleg where not geloescht and projekt = any($1)', [[...new Set(gebaeude.map((g) => g.projekt))]])).map(paar));
    const angaben = new Map<string, { id: string; werte: Werte }[]>(), geschosse = new Map<string, Zeile[]>();
    for (const z of await lies('select * from o_angabe where version = any($1) and not geloescht and traeger is null', [versionen])) (angaben.get(String(z.gebaeude)) ?? angaben.set(String(z.gebaeude), []).get(String(z.gebaeude))!).push(paar(z));
    for (const z of await lies('select * from o_geschoss where version = any($1) and not geloescht order by ebene, id', [versionen])) (geschosse.get(String(z.version)) ?? geschosse.set(String(z.version), []).get(String(z.version))!).push(z);
    const plaene = new Map<string, Planstand>(), haeuser: Pruefhaus[] = [];
    for (const g of gebaeude) {
      const id = String(g.id), v = String(g.version), werte = g.werte as Werte, zeilen = angaben.get(id) ?? [], eigen = eigeneZeilen(zeilen, belege);
      if (istNeubau(werte) || !eigen.length) continue;   // ein Neubau hat keinen Bestand, den jemand feststellen könnte
      const bestand = bestandFuer(daten.bestand, gespeichertes(eigen).zeit ?? null), h = mitUmgebung(daten.haeufigkeiten, g.umgebung);
      const stand = plaene.get(v) ?? plaene.set(v, await planLesen(c, v, belege, geschosse.get(v) ?? [])).get(v)!, teil = stand.zu(id);
      const haus = hausAus(werte, id, zeilen, belege, bestand, h, teil.bauteile.length ? planmasse(teil.bauteile, teil.geschosse, zeigtGanzes(belege)) : undefined);
      if (!haus) continue;
      const art = new Map(haus.elemente.map((e) => [e.id, e.art])), faelle = prueffaelleAmHaus(werte, id, haus, eigen, bestand, h).map((p) => ({ ...p, ...(art.has(p.element) ? { art: art.get(p.element)! } : {}) }));
      if (faelle.length) haeuser.push({ faelle });
    }
    return { haeuser: haeuser.length, je: auswerten(haeuser) };
  });
}
export function gebaeudewissenRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/gebaeudewissen/pruefung', { preHandler: e.nurAngemeldet }, (req) => pruefungUeberAlle(e.db, req.benutzer!));
}

/** Die Arbeit „Bauteile nachführen“ für eine Version – ans Ende des Vorgangs gestellt: einmal, mit dem fertigen Stand. */
export const wissenArbeit = (version: string): Nacharbeit => ({ schluessel: `gebaeudewissen:${version}`, tun: (c) => bauteileNachfuehren(c, version) });
const nachfuehren = (version: unknown): Nacharbeit | null => (version ? wissenArbeit(String(version)) : null);

export function gebaeudewissenRegelnAnmelden(): void {
  // die Bauteile folgen den Angaben (auch: gibt es noch welche?) und dem Gebäude (aus seinen Feldern kommt vorerst die Größe)
  regelAnmelden('angabe', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
  // … und den Anbauten: Ein Gebäudeteil mit Raumprogramm wird gebaut wie ein Neubau
  regelAnmelden('gebaeudeteil', 'wissen', { amEnde: (_b, vorher, werte) => { const w = { ...vorher, ...werte }; return w.programm || vorher?.programm || w.lage === 'aufstockung' || vorher?.lage === 'aufstockung' ? nachfuehren(w.version) : null; } });
  regelAnmelden('gebaeude', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
  // … und der Umgebung der Baustelle (Zensus 2022 am Projekt): womit Häuser dort heizen, ob sie frei stehen
  regelAnmelden('projekt', 'umgebung', { amEnde: (b) => (b.art === 'aendern' && 'umgebung' in (b.werte ?? {}) ? { schluessel: `gebaeudewissen:umgebung:${b.objektId}`, tun: async (c) => {
    const versionen = (await c.query('select distinct version from o_gebaeude where projekt = $1 and not geloescht and version is not null order by version', [b.objektId])).rows as { version: string }[];
    const aus: Befehl[] = []; for (const v of versionen) aus.push(...await bauteileNachfuehren(c, v.version)); return aus; } } : null) });
  // … und den Außenwänden, Fenstern und Dachflächen, die als Bauteile dastehen (aus einem Plan): Mit ihren Maßen wird gerechnet. Was das Programm selbst
  // führt, stößt nichts an.
  regelAnmelden('bauteil', 'wissen', { amEnde: (_b, vorher, werte) => { const w = { ...vorher, ...werte };
    if (String(w.kennung ?? '').startsWith(GW) || !w.version) return null;
    // … an einem Neubau zählt jede Art: Was als eigenes Bauteil dasteht, stellt das Programm nicht noch einmal daneben
    return PLANARTEN.includes(String(w.art ?? '')) ? nachfuehren(w.version) : { schluessel: `gebaeudewissen:neubau:${String(w.version)}`, tun: async (c) =>
      ((await c.query("select 1 from o_gebaeude where version = $1 and not geloescht and coalesce(programm, '') <> ''", [w.version])).rows.length ? bauteileNachfuehren(c, String(w.version)) : []) }; } });
  // … den Schichten ihrer Aufbauten: Was sie eindeutig sagen, beantwortet die Fragen nach Bauart, Baustoff und Dämmung – und der geplante Aufbau trägt sie mit
  regelAnmelden('aufbau_schicht', 'wissen', { amEnde: (b, vorher, werte) => { const w = { ...vorher, ...werte }; return !istGefuehrt(String(w.kennung ?? '')) && b.herkunft !== GENERATOR && (b.art !== 'aendern' || ['material', 'dicke', 'reihe', 'aufbau', 'lambda', 'baustoff', 'gefach_baustoff', 'gefach_breite', 'gefach_abstand', 'gefach_flucht'].some((k) => k in (b.werte ?? {}))) ? nachfuehren(w.version) : null; } });
  // … auf welcher Ebene sie stehen (und ob es das Geschoss schon gibt), und ob ihre Quelle das ganze Gebäude zeigt: Davon hängt ab, was sie ablösen
  regelAnmelden('geschoss', 'wissen', { amEnde: (b, vorher, werte) => ((b.art === 'loeschen' || b.art === 'wiederherstellen' || ['ebene', 'name', 'kennung', 'gebaeude'].some((k) => k in (b.werte ?? {}))) && !String(werte?.kennung ?? vorher?.kennung ?? '').startsWith(GW)
    ? nachfuehren(werte?.version ?? vorher?.version) : null) });
  // … ein Raum geht oder zieht um: Das Geschoss, das nur seinetwegen noch dastand, kann jetzt gehen
  // … und wo innen etwas neu wird, folgen die Mengen aus den Räumen: Größe, Name (Bad, Flur), Wohnung – und welchen Aufbau sie heute haben
  const wennInnen = (version: unknown): Nacharbeit | null => (version ? { schluessel: `gebaeudewissen:innen:${String(version)}`, tun: async (c) =>
    ((await c.query("select 1 from o_angabe where version = $1 and not geloescht and zustand = 'ziel' and (eigenschaft like 'innen\\_%' or (traeger_art in ('zone', 'geschoss') and eigenschaft = any($2))) limit 1", [version, Object.keys(HUELLTEILE)])).rows.length ? bauteileNachfuehren(c, String(version)) : []) } : null);
  regelAnmelden('raum', 'wissen', { amEnde: (b, vorher, werte) => { const version = werte?.version ?? vorher?.version; return b.art === 'loeschen' || (b.art === 'aendern' && 'geschoss' in (b.werte ?? {})) ? nachfuehren(version)
    : b.art !== 'aendern' || ['name', 'nummer', 'flaeche', 'umfang', 'hoehe', 'zone', 'zustand'].some((k) => k in (b.werte ?? {})) ? wennInnen(version) : null; } });
  regelAnmelden('zone', 'wissen', { amEnde: (b, vorher, werte) => (b.art !== 'aendern' || 'name' in (b.werte ?? {}) ? wennInnen(werte?.version ?? vorher?.version) : null) });
  regelAnmelden('beziehung', 'wissen', { amEnde: (b, vorher, werte) => { const w = { ...vorher, ...werte }; return w.art === 'hat_aufbau' && w.von_art === 'raum' && b.herkunft !== GENERATOR ? wennInnen(w.version) : null; } });
  regelAnmelden('beleg', 'wissen', { amEnde: (b) => (b.art === 'aendern' && ('umfang' in (b.werte ?? {}) || 'stufe' in (b.werte ?? {})) ? { schluessel: `gebaeudewissen:beleg:${b.objektId}`, tun: async (c) => {
    const versionen = (await c.query('select distinct version from o_angabe where beleg = $1 and not geloescht and version is not null', [b.objektId])).rows as { version: string }[];
    const aus: Befehl[] = []; for (const v of versionen) aus.push(...await bauteileNachfuehren(c, v.version)); return aus; } } : null) });
  // … und wenn jemand eine geführte Zeile zurückholt, die es inzwischen neu gibt: Der Abgleich lässt die ältere stehen (28.12.2026)
  for (const objekt of ['geschoss', 'aufbau', 'bauteil', 'leistung']) regelAnmelden(objekt, 'zurueckgeholt', { amEnde: (b, vorher) => (b.art === 'wiederherstellen' && String(vorher?.kennung ?? '').startsWith(GW) ? nachfuehren(vorher!.version) : null) });
  // ein Umriss muss ein geschlossenes Vieleck sein – an der Wohnung wie am Geschoss
  for (const objekt of ['zone', 'geschoss']) regelAnmelden(objekt, 'umriss', {
    async vor(_c, b, _vorher, werte) {
      const u = werte?.umriss;
      if ((b.art === 'anlegen' || b.art === 'aendern') && typeof u === 'string' && u.trim() !== '' && !umrissLesen(u))
        throw new Ablehnung(`Der Umriss ist nicht lesbar – erwartet wird ein geschlossenes Vieleck in Metern, z. B. ${UMRISS_BEISPIEL}`);
    },
  });
}
