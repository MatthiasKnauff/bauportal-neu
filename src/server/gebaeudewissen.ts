// Gebäudewissen auf dem Server: Der Umriss einer Wohnung oder eines Geschosses wird geprüft, und aus den Umrissen rechnet die Datenbank
// bei Bedarf, was aneinander grenzt (PostGIS) – nebeneinander mit der gemeinsamen Kantenlänge, übereinander mit der gemeinsamen Fläche.
// Ohne PostGIS auf dem Server (Produktion bis zur Freigabe) bleiben die Umrisse gespeichert, berechnet wird dann nichts.
// Dazu der Generator: Die Bauteile, Aufbauten und Schichten des Gebäudemodells folgen den Angaben zum Gebäude (unten).
import { randomUUID } from 'node:crypto';
import { abgleich, type Vorhanden } from '../kern/abgleich';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { BIBLIOTHEK, aussagenAusZeilen, belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { GW, sollAus } from '../module/gebaeudewissen/generator';
import { UMRISS_BEISPIEL, umrissLesen } from '../module/gebaeudewissen/geometrie';
import { VARIANTEN, VORLAGE_RUECKBAU, VORLAGE_WDVS, annahmeSchluessel, annahmeWerte, annahmenAus, bestandsaufbautenAus, eigeneZeilen, gespeichertes, hausAus, katalogAus, positionenAus, positionsnummern, vorlagenAus, type Katalogdaten } from '../module/gebaeudewissen/haus';
import { durchstich } from '../module/gebaeudewissen/wand';
import { stoffAus } from '../module/waermeschutz/regeln';
import type { Verbindung } from './db';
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
 * Die Bauteile, Aufbauten und Schichten einer Version so, wie die Angaben zum Gebäude es gerade sagen – als Folgebefehle.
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
  const belegZeilen = aussagen.length ? await lies('select * from o_beleg where not geloescht and (id = any($1) or (projekt = any($2) and kennung like $3))',
    [[...new Set(aussagen.map((z) => z.beleg))], [...new Set(aussagen.map((z) => z.projekt))], BIBLIOTHEK + '%']) : [];
  const belege = belegeAusZeilen(belegZeilen.map((z) => ({ id: String(z.id), werte: z as Werte })));
  const bibliothek = new Map(belegZeilen.filter((z) => String(z.kennung ?? '').startsWith(BIBLIOTHEK)).map((z) => [`${String(z.projekt)}|${String(z.kennung)}`, String(z.id)]));
  const jeGebaeude = new Map<string, { id: string; werte: Werte }[]>();
  for (const z of aussagen) { const g = String(z.gebaeude), l = jeGebaeude.get(g); if (l) l.push({ id: String(z.id), werte: z as Werte }); else jeGebaeude.set(g, [{ id: String(z.id), werte: z as Werte }]); }
  // „mit Angaben“: Jemand hat etwas zum Gebäude gesagt – die Annahmen, die das Programm selbst führt, zählen dafür nicht
  const mitAngaben = [...jeGebaeude].filter(([, zeilen]) => eigeneZeilen(zeilen, belege).length).map(([g]) => g);
  const huellen = mitAngaben.length ? await lies('select id, projekt, to_jsonb(g) as gebaeude from o_gebaeude g where id = any($1) and version = $2 and not geloescht order by id', [mitAngaben, version]) : [];
  const istBauteile = await lies('select * from o_bauteil where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  const istAufbauten = await lies('select * from o_aufbau where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  // „wird ersetzt durch“ zwischen den geführten Bauteilen (Bestand → geplant)
  const istErsetzt = istBauteile.length ? await lies("select * from o_beziehung where version = $1 and not geloescht and art = 'ersetzt' and von = any($2)", [version, istBauteile.map((x) => x.id)]) : [];
  const istLeistungen = await lies('select * from o_leistung where version = $1 and not geloescht and kennung like $2', [version, GW + '%']);
  if (!huellen.length && !istBauteile.length && !istAufbauten.length && !istLeistungen.length) return [];
  const istSchichten = istAufbauten.length ? await lies('select * from o_aufbau_schicht where aufbau = any($1) and not geloescht', [istAufbauten.map((a) => a.id)]) : [];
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
    const id = String(h.id), zeilen = [...jeGebaeude.get(id)!], eigen = eigeneZeilen(zeilen, belege);
    const katalog = katalogAus(kataloge!.daten, gespeichertes(eigen).zeit ?? null), bestandWand = katalog?.bestand.wand ?? null;
    // Die Annahmen aus den Bibliotheken stehen als Aussagen am Gebäude (Entscheidung 38): Was für das Gebäude gerade folgt und noch nicht
    // dasteht, kommt dazu – mit dem Beleg der Bibliothek. Nichts davon geht: Was nicht mehr folgt, bleibt daneben stehen und zählt nicht.
    for (const gr of annahmenAus(h.gebaeude as Werte, id, eigen, bestandWand)) {
      const schluessel = `${String(h.projekt)}|${gr.kennung}`;
      let beleg = bibliothek.get(schluessel);
      if (!beleg) {
        beleg = randomUUID(); bibliothek.set(schluessel, beleg); belege.set(beleg, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung });
        const werte: Werte = { projekt: h.projekt as string, quelle: gr.quelle, methode: gr.methode, stufe: gr.stufe, kennung: gr.kennung };
        befehle.push({ ...kopf, id: randomUUID(), objekt: 'beleg', art: 'anlegen', objektId: beleg, herkunftFelder: Object.keys(werte), werte });
      }
      const da = new Set(aussagenAusZeilen(zeilen.filter((z) => z.werte.beleg === beleg), belege).map(annahmeSchluessel));
      for (const x of gr.aussagen) {
        if (da.has(annahmeSchluessel(x))) continue;
        const werte = annahmeWerte(id, x, beleg), neu = randomUUID();
        befehle.push(anlegen('angabe', neu, h.projekt, werte));
        zeilen.push({ id: neu, werte });
      }
    }
    const haus = hausAus(h.gebaeude as Werte, id, zeilen, belege, bestandWand);
    const d = haus && katalog ? durchstich(haus.elemente, haus.aussagen, katalog, {}, 'kosten', VARIANTEN) : null;
    if (!d?.wahrscheinlichste || !katalog) continue;   // lässt sich gerade nicht rechnen: Was da ist, bleibt stehen
    const soll = sollAus(id, d.bauteile, { baustoffId: (kennung) => kataloge!.baustoffId.get(kennung) ?? null, lambda: (stoff) => katalog.stoffe[stoff]?.lambda ?? null });

    // Aufbauten mit ihren Schichten
    const a = abgleich(soll.aufbauten, istAufbauten.filter((x) => x.gebaeude === id).map(vorhanden)), aufbauId = new Map(a.ids);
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
      istBauteile.filter((x) => x.gebaeude === id).map(vorhanden));
    const bauteilId = new Map(b.ids);
    for (const x of b.anlegen) { const neu = randomUUID(); bauteilId.set(x.kennung, neu); befehle.push(anlegen('bauteil', neu, h.projekt, { kennung: x.kennung, ...x.werte })); }
    for (const x of b.aendern) befehle.push(aendern('bauteil', x.id, x.werte));
    // Leistungen (Rückbau, Gerüst, Anschlüsse): Aufbau, Kostengruppe und das Bauteil, aus dem die Menge kommt, als Verweise
    const l = abgleich(soll.leistungen.map((x) => ({ kennung: x.kennung, werte: { ...x.werte, aufbau: x.aufbau ? aufbauId.get(x.aufbau)! : null, bauteil: (x.bauteil && bauteilId.get(x.bauteil)) || null, kostengruppe: (x.kg && kg.get(x.kg)) || null } })),
      istLeistungen.filter((x) => x.gebaeude === id).map(vorhanden));
    for (const x of l.anlegen) befehle.push(anlegen('leistung', randomUUID(), h.projekt, { kennung: x.kennung, ...x.werte }));
    for (const x of l.aendern) befehle.push(aendern('leistung', x.id, x.werte));
    for (const x of l.loeschen) befehle.push(loeschen('leistung', x));
    // „wird ersetzt durch“ (Plan-Dokument, Zustände: „Ändert es sich, steht das geplante neben dem Bestand und ist mit ihm über ‚wird ersetzt durch‘
    // verbunden“): je Bauteil, das im Bestand und geplant dasteht, eine Beziehung für den geplanten Zustand – mit dem Beleg der Aussage, aus
    // der die Änderung folgt (Entscheidung von Matthias, 23.12.2026): die jüngste Aussage zum geplanten Zustand, die diesen Teil betrifft
    const teilVon = (eigenschaft: string) => (eigenschaft.startsWith('dach') ? 'dach' : eigenschaft.startsWith('ogd') ? 'decke' : 'aussenwand');
    const ausloeser = (art: string) => eigen.filter((z) => z.werte.zustand === 'ziel' && teilVon(String(z.werte.eigenschaft)) === art).at(-1)?.werte.beleg as string | undefined;
    const sollErsetzt = soll.bauteile.filter((x) => x.kennung.endsWith(':ziel') && bauteilId.has(x.kennung.replace(/:ziel$/, ':bestand')) && ausloeser(String(x.werte.art)))
      .map((x) => ({ von: bauteilId.get(x.kennung.replace(/:ziel$/, ':bestand'))!, nach: bauteilId.get(x.kennung)!, beleg: ausloeser(String(x.werte.art))! }));
    const meine = new Set([...bauteilId.values()]), daErsetzt = istErsetzt.filter((z) => meine.has(String(z.von)));
    for (const e of sollErsetzt) {
      const da = daErsetzt.find((z) => z.von === e.von);
      if (!da) befehle.push(anlegen('beziehung', randomUUID(), h.projekt, { von: e.von, von_art: 'bauteil', art: 'ersetzt', nach: e.nach, nach_art: 'bauteil', zustand: 'ziel', beleg: e.beleg }));
      else if (da.nach !== e.nach || da.beleg !== e.beleg) befehle.push(aendern('beziehung', String(da.id), { nach: e.nach, beleg: e.beleg }));
    }
    for (const z of daErsetzt) if (!sollErsetzt.some((e) => e.von === z.von)) befehle.push(loeschen('beziehung', String(z.id)));
    for (const x of b.loeschen) befehle.push(loeschen('bauteil', x));
    for (const x of a.loeschen) zuletzt.push(...schichtenWeg(x), loeschen('aufbau', x));
  }
  // was zu keinem Gebäude mit Angaben (mehr) gehört
  for (const x of istLeistungen.filter((z) => !leben.has(String(z.gebaeude)))) befehle.push(loeschen('leistung', String(x.id)));
  for (const x of istBauteile.filter((z) => !leben.has(String(z.gebaeude)))) befehle.push(loeschen('bauteil', String(x.id)));
  for (const x of istAufbauten.filter((z) => !leben.has(String(z.gebaeude)))) zuletzt.push(...schichtenWeg(String(x.id)), loeschen('aufbau', String(x.id)));
  return [...befehle, ...zuletzt];
}
/** Die Arbeit „Bauteile nachführen“ für eine Version – ans Ende des Vorgangs gestellt: einmal, mit dem fertigen Stand. */
const nachfuehren = (version: unknown): Nacharbeit | null => (version ? { schluessel: `gebaeudewissen:${String(version)}`, tun: (c) => bauteileNachfuehren(c, String(version)) } : null);

export function gebaeudewissenRegelnAnmelden(): void {
  // die Bauteile folgen den Angaben (auch: gibt es noch welche?) und dem Gebäude (aus seinen Feldern kommt vorerst die Größe)
  regelAnmelden('angabe', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
  regelAnmelden('gebaeude', 'bauteile', { amEnde: (_b, vorher, werte) => nachfuehren(werte?.version ?? vorher?.version) });
  // ein Umriss muss ein geschlossenes Vieleck sein – an der Wohnung wie am Geschoss
  for (const objekt of ['zone', 'geschoss']) regelAnmelden(objekt, 'umriss', {
    async vor(_c, b, _vorher, werte) {
      const u = werte?.umriss;
      if ((b.art === 'anlegen' || b.art === 'aendern') && typeof u === 'string' && u.trim() !== '' && !umrissLesen(u))
        throw new Ablehnung(`Der Umriss ist nicht lesbar – erwartet wird ein geschlossenes Vieleck in Metern, z. B. ${UMRISS_BEISPIEL}`);
    },
  });
}
