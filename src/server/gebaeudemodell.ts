// Fachregeln des Gebäudemodells auf dem Server: Kostengruppe nach DIN 276 aus Art, Lage und Tragfähigkeit, und
// Aufbauten aus den Schichten eines Plans – gleiche Schichtfolge = ein gemeinsamer Aufbau.
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { gebaeudemodell, kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import { Eingabefehler, type Werte } from '../kern/modell';
import { BAUSTEINE } from '../module/gebaeudemodell/wissenmodell';
import { alsBenutzer, tabelle, type Absender, type Db } from './db';
import { bgfAus, type Projektgroesse } from '../module/gebaeudemodell/kosten';
import { ERRECHNETE, belegBefehle, belegeJeFeld } from './darstellung';
import { feldwert } from '../module/gebaeudewissen/darstellung';
import { randomUUID } from 'node:crypto';
import { Ablehnung, einmal, kennzeichen, regelAnmelden, type Nacharbeit } from './protokoll';
import type { Befehl } from '../kern/befehl';
import { RAUMBUCH, RAUMFLAECHEN, raumbuchBauteile, wechselVon } from '../module/gebaeudemodell/raumbuch';
import { teileLesen, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { anbauFlaeche } from '../module/gebaeudewissen/anbau';
import { reiheFehlend } from '../module/gebaeudewissen/gebaeudeteile';
import { eintraege } from './modelllesen';
import { ABBRUCH, GW, WECHSEL, istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { VORLAGE_FASSADE, bauteilwechsel, neueAussendaemmung, wechselHerstellen, wechselKg, wechselRueckbau } from '../module/gebaeudewissen/bauteilwechsel';
import { HOEHE, LEIBUNG, LEIBUNG_JE_M2, leibungVon, SOCKEL, sockelLagen, VORLAGE_SOCKEL } from '../module/gebaeudewissen/sockel';
import { BANK_HOEHE, bankFuer, GERUEST } from '../module/gebaeudewissen/haus';
import { VORLAGEN_ABBRUCH, abbruchVon } from '../module/gebaeudewissen/abbruch';
import { befundAn, befundeJeTraeger, schadstoffregelnAus } from '../module/gebaeudewissen/schadstoffe';
import { VORLAGEN_RUECKBAU_RAUM, inFolge, raumleistungen, schichtEigenschaftLesen, schichtwahlen, type Leistungsschicht } from '../module/gebaeudewissen/raumvergleich';
import { GIBT_ES, aussagenAusZeilen, belegeAusZeilen, geltung, schwaechster, type Stufe } from '../module/gebaeudewissen/aussagen';
import { beziehungenAlsAussagen } from '../module/gebaeudewissen/darstellung';
import { abgleich, entstanden } from '../kern/abgleich';
import { raumTeile } from '../module/gebaeudewissen/raumansicht';
import type { Eintrag } from './uebernahme';
import { rund2 } from '../kern/werttext';

/** Größe und Gebäudeart je Projekt, aus der gültigen Version seines Gebäudemodells (eine ist immer gültig) – was die Person sehen darf. Das Gerät kennt nur die
 *  Modelle der geöffneten Projekte (Punkt 41); wer Projekte vergleicht (Baukosten → Kennwerte), fragt hier. */
export async function projektgroessen(db: Db, wer: Absender): Promise<Record<string, Projektgroesse>> {
  return alsBenutzer(db, wer, async (c) => {
    const versionen = `(select id from o_version where bereich = 'gebaeudemodell' and gueltig and not geloescht)`;
    const gebaeude = (await c.query(`select id, projekt, nutzung, bgf from o_gebaeude where version in ${versionen} and not geloescht order by projekt, id`)).rows;
    const geschosse = (await c.query(`select gebaeude, flaeche, zustand, _stand from o_geschoss where version in ${versionen} and not geloescht`)).rows;
    const stufen = new Map((await c.query('select id, stufe from o_beleg where not geloescht')).rows.map((b) => [String(b.id), b.stufe]));
    const teile = (await c.query(`select id, gebaeude, lage, geschosszahl, dach_oben, programm from o_gebaeudeteil where version in ${versionen} and lage = 'anbau' and not geloescht`)).rows as Werte[], platten = teile.length ? (await c.query(`select kennung, art, menge from o_bauteil where version in ${versionen} and art = 'bodenplatte' and kennung like 'gw:neu.%@%' and not geloescht`)).rows as Werte[] : [];
    const anbau = (id: string) => anbauFlaeche(teile.filter((t) => t.gebaeude === id).map((t) => ({ id: String(t.id), werte: t })), platten.map((b) => ({ werte: b })));
    const je = new Map<string, { werte: Werte }[]>();
    for (const g of geschosse) { const l = je.get(String(g.gebaeude)) ?? []; l.push({ werte: { flaeche: g.flaeche, zustand: g.zustand }, ...kennzeichen(g) }); je.set(String(g.gebaeude), l); }
    const aus: Record<string, Projektgroesse> = {};
    for (const g of gebaeude) {
      const b = bgfAus({ bgf: g.bgf }, je.get(String(g.id)) ?? [], (id) => stufen.get(id), anbau(String(g.id))), x = aus[String(g.projekt)] ??= { art: String(g.nutzung ?? ''), m2: 0, geschaetzt: false };
      x.m2 += b.m2; x.geschaetzt ||= b.geschaetzt;
    }
    return aus;
  });
}
export function gebaeudemodellRouten(app: FastifyInstance, e: { db: Db; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.get('/api/gebaeudemodell/groessen', { preHandler: e.nurAngemeldet }, (req) => projektgroessen(e.db, req.benutzer!));
}

/** Kostengruppen aus dem Katalog: Nummer -> Kennung. Leer, solange der Katalog nicht eingespielt ist. */
export async function kostengruppen(c: Pick<PoolClient, 'query'>): Promise<Map<string, string>> {
  return new Map((await c.query('select nummer, id from o_kostengruppe where not geloescht order by id')).rows.map((r) => [r.nummer as string, r.id as string]));
}

/**
 * Die Kostengruppe folgt Art, Lage und Tragfähigkeit – solange niemand sie von Hand anders gesetzt hat.
 * Steht schon eine andere da als die, die zu den bisherigen Angaben gehört, bleibt sie.
 */
/** Die Bauteile aus dem Raumbuch einer Version so, wie die Räume es gerade sagen – als Folgebefehle (Herkunft „raumbuch“). */
export async function raumbuchNachfuehren(c: Pick<PoolClient, 'query'>, version: unknown): Promise<Befehl[]> {
  if (!version) return [];
  const zeilen = (await c.query('select * from o_raum where version = $1 and not geloescht', [version])).rows as (Werte & { id: string })[];
  // was je Raum im Bestand heute und geplant gilt: aus den Beziehungen „hat den Aufbau“ mit ihren Belegen
  const beziehungen = zeilen.length ? (await c.query("select * from o_beziehung where version = $1 and art = 'hat_aufbau' and von_art = 'raum' and not geloescht", [version])).rows as (Werte & { id: string })[] : [];
  const belegIds = [...new Set(beziehungen.map((z) => z.beleg as string))];
  const belege = belegeAusZeilen(belegIds.length ? ((await c.query('with recursive k as (select * from o_beleg where id = any($1) and not geloescht union select b.* from o_beleg b join k on b.id = k.loest_ab where not b.geloescht) select * from k', [belegIds])).rows as (Werte & { id: string })[]).map((z) => ({ id: z.id, werte: z })) : []);
  const gesagt = beziehungenAlsAussagen(RAUM, beziehungen.map((z) => ({ id: z.id, werte: z })), belege);
  // je Schicht gesagt: erneuern oder stehen lassen – Aussagen am Raum für den geplanten Zustand
  const zuSchichten = zeilen.length ? (await c.query("select * from o_angabe where version = $1 and traeger_art = 'raum' and zustand = 'ziel' and eigenschaft like 'schicht\\_%' and not geloescht", [version])).rows as (Werte & { id: string })[] : [];
  const schichtBelege = belegeAusZeilen(zuSchichten.length ? ((await c.query('select * from o_beleg where id = any($1) and not geloescht', [[...new Set(zuSchichten.map((z) => z.beleg as string))]])).rows as (Werte & { id: string })[]).map((z) => ({ id: z.id, werte: z })) : []);
  const schichtAussagen = aussagenAusZeilen(zuSchichten.map((z) => ({ id: z.id, werte: z })), schichtBelege);
  const raeume = zeilen.map((z) => ({ id: z.id, werte: z as Werte, teile: raumTeile(gesagt, z.id), beleg: belegeJeFeld(z), wahl: schichtwahlen(schichtAussagen, z.id) }));
  const ids = [...new Set(raeume.flatMap((r) => RAUMFLAECHEN.flatMap((t) => [r.werte[t.teil], r.teile[t.teil]?.bestand, r.teile[t.teil]?.ziel]).filter(Boolean) as string[]))];
  const namen = new Map<string, string>(ids.length ? (await c.query('select id, name from o_aufbau where id = any($1)', [ids])).rows.map((z: Werte) => [String(z.id), String(z.name ?? '')]) : []);
  const vorhanden = (await c.query("select * from o_bauteil where version = $1 and not geloescht and kennung like $2", [version, RAUMBUCH + '%'])).rows.map((z: Werte) => ({ id: String(z.id), werte: z, seit: entstanden(z._stand) }));
  const kopf = { objekt: 'bauteil', herkunft: 'raumbuch' };
  const soll = raumbuchBauteile(raeume, (id) => namen.get(id) || 'ohne Namen');
  const { anlegen, aendern, loeschen, ids: daIds } = abgleich(soll, vorhanden);
  // die Belegstufe an Menge und Aufbau: der schwächste Beleg der Räume, aus denen die Zeile kommt – ihre Stufen dazu (auch die der Raumfelder)
  const alleIds = [...new Set(soll.flatMap((x) => [...x.eingaenge.menge, ...x.eingaenge.aufbau]).filter((x): x is string => !!x))];
  const stufen = new Map(alleIds.length ? (await c.query('select id, stufe from o_beleg where id = any($1) and not geloescht', [alleIds])).rows.map((z: Werte) => [String(z.id), z.stufe as Stufe]) : []);
  const neuId = new Map(anlegen.map((x) => [x.kennung, randomUUID()])), stand = new Map(vorhanden.map((z) => [z.id, belegeJeFeld(z.werte)]));
  const projekt = raeume[0]?.werte.projekt ?? vorhanden[0]?.werte.projekt ?? (await c.query('select projekt from o_version where id = $1', [version])).rows[0]?.projekt ?? null;
  const zeileId = (kennung: string) => daIds.get(kennung) ?? neuId.get(kennung) ?? null;
  const l = await raumleistungenNachfuehren(c, version as string, projekt as string | null, raeume, zeileId, stufen);
  return [
    ...l.vorher,
    ...anlegen.map((x): Befehl => ({ ...kopf, id: randomUUID(), art: 'anlegen', objektId: neuId.get(x.kennung)!, werte: { projekt, version: version as string, kennung: x.kennung, ...x.werte } })),
    ...aendern.map((x): Befehl => ({ ...kopf, id: randomUUID(), art: 'aendern', objektId: x.id, werte: x.werte })),
    ...soll.flatMap((x) => { const id = zeileId(x.kennung)!, geaendert = aendern.find((y) => y.id === id)?.werte ?? {};
      const an = (feld: 'menge' | 'aufbau') => schwaechster(x.eingaenge[feld], (b) => stufen.get(b));
      // ein geänderter Wert steht zunächst ohne Beleg da (der Befehl darüber trägt keinen)
      return belegBefehle({ ...kopf, objektId: id }, x.werte, { menge: an('menge'), aufbau: an('aufbau') }, (feld) => (feld in geaendert ? null : stand.get(id)?.[feld] ?? null)); }),
    ...l.leistungen,
    ...loeschen.map((id): Befehl => ({ ...kopf, id: randomUUID(), art: 'loeschen', objektId: id })),
    ...l.nachher,
  ];
}
/** Eine Leistung, wie sie im Gebäudemodell stehen soll: ihre Werte, der schwächste Beleg ihrer Menge, und – wenn sie einen eigenen Aufbau hat – die
 *  Schichten mit den Positionen, die zu leisten sind (leer: dafür hat der Katalog keine). */
interface SollLeistung { kennung: string; werte: Werte; beleg: string | null; kg: string; aufbau: string | null; eigen?: { kennung: string; name: string; einheit: string; schichten: Leistungsschicht[] } }
/** Leistungen mit ihren Aufbauten nachführen (Kennung mit `praefix`). `vorher`: Aufbauten, die sie brauchen; `nachher`: Aufbauten, die niemand mehr braucht. */
async function leistungenNachfuehren(c: Pick<PoolClient, 'query'>, version: string, projekt: string | null, praefix: string, soll: SollLeistung[]): Promise<{ vorher: Befehl[]; leistungen: Befehl[]; nachher: Befehl[] }> {
  type Z = Werte & { id: string };
  const lies = async (tab: string) => (await c.query(`select * from ${tab} where version = $1 and not geloescht and kennung like $2`, [version, praefix + '%'])).rows as Z[], alsZeile = (z: Z) => ({ id: String(z.id), werte: z as Werte, seit: entstanden(z._stand) });
  const istLeistungen = await lies('o_leistung');
  if (!soll.length && !istLeistungen.length) return { vorher: [], leistungen: [], nachher: [] };
  const istAufbauten = await lies('o_aufbau'), istSchichten = istAufbauten.length ? (await c.query('select * from o_aufbau_schicht where aufbau = any($1) and not geloescht', [istAufbauten.map((a) => a.id)])).rows as Z[] : [];
  const kg = soll.length ? await kostengruppen(c) : new Map<string, string>();
  const befehl = (objekt: string, art: Befehl['art'], objektId: string, werte?: Werte): Befehl => ({ objekt, herkunft: 'raumbuch', id: randomUUID(), art, objektId, ...(werte ? { werte } : {}) });
  const vorher: Befehl[] = [], leistungen: Befehl[] = [], nachher: Befehl[] = [];
  const eigene = [...new Map(soll.flatMap((x) => (x.eigen ? [[x.eigen.kennung, x.eigen] as const] : []))).values()];   // derselbe Rückbau an mehreren Bauteilen: ein Aufbau
  const a = abgleich(eigene.map((x) => ({ kennung: x.kennung, werte: { name: x.name, art: 'sonstiges', einheit: x.einheit } as Werte })), istAufbauten.map(alsZeile)), aufbauId = new Map(a.ids);
  for (const x of a.anlegen) { const id = randomUUID(); aufbauId.set(x.kennung, id); vorher.push(befehl('aufbau', 'anlegen', id, { projekt, version, kennung: x.kennung, ...x.werte })); }
  for (const x of a.aendern) vorher.push(befehl('aufbau', 'aendern', x.id, x.werte));
  for (const x of eigene) {
    const id = aufbauId.get(x.kennung)!, s = abgleich(x.schichten.map((y, i) => ({ kennung: y.stelle, werte: { material: y.text.slice(0, 300), reihe: i + 1, teile: y.teile.length ? JSON.stringify(y.teile) : null } as Werte })), istSchichten.filter((z) => z.aufbau === id).map(alsZeile));
    for (const y of s.anlegen) vorher.push(befehl('aufbau_schicht', 'anlegen', randomUUID(), { projekt, version, aufbau: id, kennung: y.kennung, ...y.werte }));
    for (const y of s.aendern) vorher.push(befehl('aufbau_schicht', 'aendern', y.id, y.werte));
    for (const y of s.loeschen) vorher.push(befehl('aufbau_schicht', 'loeschen', y));
  }
  const zeilen = soll.map((x) => ({ kennung: x.kennung, beleg: x.beleg, werte: { ...x.werte, aufbau: x.aufbau ?? (x.eigen ? aufbauId.get(x.eigen.kennung)! : null), kostengruppe: kg.get(x.kg) ?? null } as Werte }));
  const l = abgleich(zeilen, istLeistungen.map(alsZeile)), leistungId = new Map(l.ids);
  for (const x of l.anlegen) { const id = randomUUID(); leistungId.set(x.kennung, id); leistungen.push(befehl('leistung', 'anlegen', id, { projekt, version, kennung: x.kennung, ...x.werte })); }
  for (const x of l.aendern) leistungen.push(befehl('leistung', 'aendern', x.id, x.werte));
  for (const x of zeilen) { const id = leistungId.get(x.kennung)!, da = istLeistungen.find((z) => z.id === id), neu = l.aendern.find((y) => y.id === id)?.werte ?? {}, jetzt = da ? belegeJeFeld(da) : {};
    leistungen.push(...belegBefehle({ objekt: 'leistung', herkunft: 'raumbuch', objektId: id }, x.werte, { menge: x.beleg }, (feld) => (feld in neu ? null : jetzt[feld] ?? null))); }
  for (const id of l.loeschen) leistungen.push(befehl('leistung', 'loeschen', id));
  for (const id of a.loeschen) nachher.push(...istSchichten.filter((z) => z.aufbau === id).map((z) => befehl('aufbau_schicht', 'loeschen', z.id)), befehl('aufbau', 'loeschen', id));
  return { vorher, leistungen, nachher };
}
const rueckbauVorlagen = async (c: Pick<PoolClient, 'query'>, codes: string[]) => (await c.query("select werte from kern_nachschlag where name = 'bauteilvorlage' and werte->>'code' = any($1::text[]) order by reihe", [codes])).rows.map((r: { werte: Werte }) => ({ ...vorlageLesen(r.werte.aufbau), code: String(r.werte.code) }));

/** Festgestellte Schadstoffe an den heutigen Aufbauten (und an Bauteilen ohne Aufbau) einer Version: Der Rückbau nimmt dafür die Variante der Vorlage. */
async function befundFragen(c: Pick<PoolClient, 'query'>, version: string): Promise<(traeger: string) => ReturnType<typeof befundAn> | undefined> {
  const zeilen = (await c.query("select a.* from o_angabe a join o_beleg b on b.id = a.beleg where a.version = $1 and not a.geloescht and a.traeger_art in ('aufbau', 'bauteil') and a.eigenschaft like 'schadstoff\\_%' order by b.stufe, a.id", [version])).rows as Werte[];
  if (!zeilen.length) return () => undefined;
  const je = befundeJeTraeger(zeilen.map((werte) => ({ werte }))), regeln = schadstoffregelnAus((await c.query("select werte from kern_nachschlag where name = 'bestandsaufbau' and werte->>'bauteil' = 'Schadstoff'")).rows.map((r: { werte: Werte }) => r.werte));
  return (traeger) => (je.has(traeger) ? befundAn(regeln, je.get(traeger)) : undefined);
}

/** Die Leistungen aus dem Vergleich von Bestand und Planung der Raumflächen (raumvergleich.ts): je Wechsel und Maßnahme eine zum Zurückbauen und eine
 *  zum Herstellen. */
async function raumleistungenNachfuehren(c: Pick<PoolClient, 'query'>, version: string, projekt: string | null, raeume: Parameters<typeof raumleistungen>[0], zeileId: (kennung: string) => string | null, stufen: Map<string, Stufe>): ReturnType<typeof leistungenNachfuehren> {
  type Z = Werte & { id: string };
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Z[], alsZeile = (z: Z) => ({ id: String(z.id), werte: z as Werte });
  const wechsel = raeume.flatMap((r) => RAUMFLAECHEN.flatMap((t) => wechselVon(r.werte, r.teile, t.teil) ?? [])), kennungen = (w: typeof wechsel) => [...new Set(w.flatMap((x) => [x.von, x.nach]).filter((x): x is string => !!x))];
  const ersetzt = [...new Set([...kennungen(wechsel.filter((w) => w.von && w.von !== w.nach)), ...raeume.flatMap((r) => Object.entries(r.wahl ?? {}).flatMap(([teil, w]) => (Object.values(w).includes('erneuern') ? r.teile[teil]?.bestand ?? [] : [])))])];
  if (!ersetzt.length) return leistungenNachfuehren(c, version, projekt, RAUMBUCH, []);
  // alle Aufbauten der Räume, nicht nur die, die sich ändern: Hat nur einer von mehreren Räumen mit demselben neuen Boden einen Bestand, steht das Herstellen für alle da
  const aufbauten = new Map((await lies('select id, name, teile from o_aufbau where id = any($1)', [kennungen(wechsel)])).map((z) => [z.id, z]));
  const schichten = await lies('select id, aufbau, material, dicke, reihe, teile from o_aufbau_schicht where aufbau = any($1) and not geloescht order by reihe, id', [ersetzt]);
  const massnahmen = inFolge((await lies("select * from o_massnahme where version = $1 and not geloescht and coalesce(nullif(nach, ''), 'ziel') = 'ziel'", [version])).map(alsZeile));
  const soll = raumleistungen(raeume, (id) => { const a = aufbauten.get(id); return a && { name: String(a.name ?? ''), fest: teileLesen(a.teile), schichten: schichten.filter((s) => s.aufbau === id).map(alsZeile) }; }, await rueckbauVorlagen(c, VORLAGEN_RUECKBAU_RAUM), massnahmen, await befundFragen(c, version));
  return leistungenNachfuehren(c, version, projekt, RAUMBUCH, soll.map((x) => ({ kennung: x.kennung, kg: x.kg, beleg: schwaechster(x.belege, (b) => stufen.get(b)), aufbau: x.ganz, ...(x.schichten.length ? { eigen: { kennung: x.kennung, name: x.name, einheit: 'm2', schichten: x.schichten } } : {}),
    werte: { name: x.name, art: x.art, menge: x.menge, einheit: 'm2', rechenweg: x.rechenweg, bauteil: zeileId(x.an), raeume: x.raeume.join(','), raum: x.raeume.length === 1 ? x.raeume[0]! : null } })));
}
/** Was abgebrochen wird, steht mit seinem Rückbau als Leistung da: je Bauteil, das entfällt und das nicht das Programm führt, eine – mit dem Bauteil, aus
 *  dem die Menge kommt, und den Positionen aus den Rückbau-Vorlagen (abbruch.ts). Wer am Bauteil selbst einen Aufbau aus einer Rückbau-Vorlage gewählt
 *  hat, hat gesagt, wie abgebrochen wird: Dann rechnet das Bauteil. */
export async function abbruchNachfuehren(c: Pick<PoolClient, 'query'>, version: string): Promise<Befehl[]> {
  type Z = Werte & { id: string };
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Z[];
  const alle = (await lies("select * from o_bauteil where version = $1 and not geloescht and zustand = 'abbruch' order by id", [version])).filter((b) => !istGefuehrt(b.kennung));
  // wird es ersetzt (das alte Fenster aus dem Plan durch ein neues), führt das Gebäudewissen seinen Ausbau schon als eigene Leistung
  const ersetzt = new Set(alle.length ? (await lies("select bauteil as id from o_leistung where version = $1 and not geloescht and art = 'rueckbau' and kennung like 'gw:%' and bauteil = any($2)", [version, alle.map((b) => b.id)])).map((x) => x.id) : []);
  const aufbauten = alle.length ? new Map((await lies('select id, vorlage from o_aufbau where id = any($1)', [alle.map((b) => b.aufbau).filter(Boolean)])).map((a) => [a.id, String(a.vorlage ?? '')])) : new Map<string, string>();
  const bauteile = alle.filter((b) => !ersetzt.has(b.id) && !/^39/.test(aufbauten.get(String(b.aufbau ?? '')) ?? ''));
  const projekt = (bauteile[0]?.projekt ?? null) as string | null;
  const schichten = bauteile.length ? await lies('select id, aufbau, material, dicke, reihe, teile from o_aufbau_schicht where aufbau = any($1) and not geloescht order by reihe, id', [bauteile.map((b) => b.aufbau).filter(Boolean)]) : [];
  const vorlagen = bauteile.length ? await rueckbauVorlagen(c, VORLAGEN_ABBRUCH) : [], befund = await befundFragen(c, version);
  const l = await leistungenNachfuehren(c, version, projekt, ABBRUCH, bauteile.map((b): SollLeistung => {
    const eigen = abbruchVon(b, schichten.filter((s) => s.aufbau === b.aufbau).map((s) => ({ id: s.id, werte: s })), vorlagen, befund(String(b.aufbau || b.id))), einheit = String(b.einheit || 'm2');
    // derselbe Rückbau an mehreren Bauteilen (zehn gleiche Türen) ist ein Aufbau – im LV eine Position mit der Summe der Mengen
    const gleich = createHash('sha1').update(JSON.stringify([einheit, eigen])).digest('hex').slice(0, 16);
    return { kennung: ABBRUCH + b.id, kg: '394', beleg: belegeJeFeld(b).menge ?? null, aufbau: null, eigen: { kennung: ABBRUCH + gleich, name: eigen[0]?.text ?? 'Rückbau', einheit, schichten: eigen },
      werte: { name: `${String(b.name ?? 'Bauteil')} – zurückbauen`, art: 'rueckbau', menge: b.menge ?? null, einheit, rechenweg: `Menge von „${String(b.name ?? 'Bauteil')}“`, bauteil: b.id, raum: b.raum ?? null } };
  }));
  return [...l.vorher, ...l.leistungen, ...l.nachher];
}
/** Was sich an einem Bauteil ändert, das bleibt (Konzept: „durch den Vergleich zweier Gebäudezustände“): Hat es heute einen anderen Aufbau als geplant, steht je Bauteil
 *  eine Leistung zum Zurückbauen und eine zum Herstellen da (bauteilwechsel.ts). Führt das Gebäudewissen an ihm schon etwas Geplantes, gilt das – es zählte sonst doppelt. */
export async function wechselNachfuehren(c: Pick<PoolClient, 'query'>, version: string): Promise<Befehl[]> {
  type Z = Werte & { id: string };
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Z[], alsZeile = (z: Z) => ({ id: String(z.id), werte: z as Werte });
  const beziehungen = await lies(`select z.* from o_beziehung z where z.version = $1 and not z.geloescht and z.art = 'hat_aufbau' and z.von_art = 'bauteil' and exists (select 1 from o_beziehung x where x.von = z.von and not x.geloescht and x.art = 'hat_aufbau' and x.nach is distinct from z.nach)
    and not exists (select 1 from o_beziehung y where y.von = z.von and not y.geloescht and y.art = 'ersetzt')`, [version]);
  const belege = belegeAusZeilen(beziehungen.length ? (await lies('with recursive k as (select * from o_beleg where id = any($1) and not geloescht union select b.* from o_beleg b join k on b.id = k.loest_ab where not b.geloescht) select * from k', [[...new Set(beziehungen.map((z) => z.beleg))]])).map(alsZeile) : []);
  const gesagt = beziehungenAlsAussagen(BAUTEIL, beziehungen.map(alsZeile), belege), je = (id: string, zustand: 'bestand' | 'ziel') => String(geltung(gesagt, id, 'aufbau', zustand).gilt?.wert ?? '');
  const bauteile = (beziehungen.length ? await lies("select * from o_bauteil where id = any($1) and not geloescht and zustand = 'bestand' order by id", [[...new Set(beziehungen.map((z) => z.von))]]) : []).filter((b) => !istGefuehrt(b.kennung))
    .map((b) => ({ b, von: je(b.id, 'bestand'), nach: je(b.id, 'ziel') })).filter((x) => x.von && x.nach && x.von !== x.nach);
  const ids = [...new Set(bauteile.flatMap((x) => [x.von, x.nach]))], namen = new Map(ids.length ? (await lies('select id, name, teile from o_aufbau where id = any($1)', [ids])).map((z) => [z.id, z]) : []);
  const schichten = ids.length ? await lies('select id, aufbau, material, dicke, reihe, teile, baustoff from o_aufbau_schicht where aufbau = any($1) and not geloescht order by reihe, id', [ids]) : [], stoffe = new Map(ids.length ? (await lies('select id, kennung from o_baustoff where id = any($1)', [[...new Set(schichten.map((s) => s.baustoff).filter(Boolean))]])).map((z) => [z.id, String(z.kennung ?? '') || null]) : []);
  const aufbau = (id: string) => ({ name: String(namen.get(id)?.name ?? ''), fest: teileLesen(namen.get(id)?.teile), schichten: schichten.filter((s) => s.aufbau === id).map(alsZeile) });
  const vorlagen = bauteile.length ? await rueckbauVorlagen(c, [...VORLAGEN_ABBRUCH, VORLAGE_FASSADE]) : [], befund = await befundFragen(c, version);
  const soll = bauteile.flatMap(({ b, von, nach }): SollLeistung[] => {
    const alt = aufbau(von), neu = aufbau(nach), w = bauteilwechsel(alt, neu, (id) => stoffe.get(id) ?? null), einheit = String(b.einheit || 'm2'), name = String(b.name ?? 'Bauteil');
    const zeile = (art: 'herstellen' | 'rueckbau', kg: string, l: Leistungsschicht[], ganz: string | null): SollLeistung => { const gleich = createHash('sha1').update(JSON.stringify([art, einheit, l])).digest('hex').slice(0, 16);
      return { kennung: `${WECHSEL}${b.id}:${art}`, kg, beleg: belegeJeFeld(b).menge ?? null, aufbau: ganz, ...(ganz ? {} : { eigen: { kennung: WECHSEL + gleich, name: l[0]?.text ?? (art === 'rueckbau' ? 'Rückbau' : 'Herstellen'), einheit, schichten: l } }),
        werte: { name: `${name} – ${art === 'rueckbau' ? (w.ganz ? 'zurückbauen' : 'zum Teil zurückbauen') : w.ganz ? 'ersetzen' : 'neue Schichten herstellen'}`, art, menge: b.menge ?? null, einheit, rechenweg: `Menge von „${name}“`, bauteil: b.id, raum: b.raum ?? null, teil: b.art === 'aussenwand' || b.art === 'dach' ? b.art : '' } }; };
    const rueckbau = wechselRueckbau(b, alt, w, vorlagen, befund(von)), kommt = wechselHerstellen(w);
    return [...(rueckbau.length ? [zeile('rueckbau', '394', rueckbau, null)] : []), ...(kommt.length || w.ganz ? [zeile('herstellen', wechselKg(b, neu, w) ?? kostengruppeNummer(b.art, b.lage, b.tragend) ?? '', kommt, w.ganz ? nach : null)] : [])];
  });
  // außen an der Wand gearbeitet wird vom Gerüst: über die Wände mit ihren Öffnungen, einmal – außer das Gebäudewissen stellt schon eines
  const aussen = bauteile.filter((x) => soll.some((l) => l.kennung === `${WECHSEL}${x.b.id}:herstellen` && (l.kg === '335' || l.kg.startsWith('33')) && l.kg !== '336') && x.b.art === 'aussenwand' && x.b.einheit === 'm2' && Number(x.b.menge) > 0).map((x) => x.b);
  if (aussen.length && !(await lies("select id from o_leistung where version = $1 and not geloescht and art = 'geruest' and kennung like 'gw:%' limit 1", [version])).length) {
    const oeffnungen = await lies("select wand, menge, einheit, laenge, hoehe, flaeche from o_bauteil where version = $1 and not geloescht and wand = any($2) and art in ('fenster', 'tuer') and zustand <> 'abbruch'", [version, aussen.map((b) => b.id)]);
    const netto = aussen.reduce((s, b) => s + Number(b.menge), 0), auf = oeffnungen.reduce((s, o) => s + (o.einheit === 'm2' ? Number(o.menge) || 0 : (Number(o.laenge) || 0) * (Number(o.hoehe) || 0) * (Number(o.menge) || 1)), 0), text = (x: number) => rund2(x).toLocaleString('de-DE');
    soll.push({ kennung: `${WECHSEL}geruest`, kg: '392', beleg: null, aufbau: null, eigen: { kennung: `${WECHSEL}geruest`, name: 'Fassadengerüst', einheit: 'm2', schichten: [{ stelle: 'geruest', text: 'Fassadengerüst', teile: [[GERUEST, 1]] }] },
      werte: { name: 'Fassadengerüst', art: 'geruest', menge: rund2(netto + auf), einheit: 'm2', rechenweg: `${aussen.length === 1 ? 'Außenwand' : `${aussen.length} Außenwände`} ${text(netto)} m² + Öffnungen ${text(auf)} m²`, bauteil: null, raum: null, teil: 'aussenwand' } });
  }
  // Kommt außen Dämmung dazu, passen die Fensterbänke nicht mehr: neue an den Fenstern, die bleiben (ein neues Fenster bringt seine mit) – je Ausladung eine Leistung
  const daemmt = new Map(bauteile.flatMap((x) => { const neu = aufbau(x.nach), cm = x.b.art === 'aussenwand' ? neueAussendaemmung(neu, bauteilwechsel(aufbau(x.von), neu, (id) => stoffe.get(id) ?? null)) : 0; return cm > 0 ? [[x.b.id, cm] as const] : []; }));
  if (daemmt.size) {
    const fenster = await lies("select * from o_bauteil where version = $1 and not geloescht and wand = any($2) and art = 'fenster' and zustand = 'bestand' order by id", [version, [...daemmt.keys()]]);
    const stufen = new Map((await lies('select id, stufe from o_beleg where id = any($1)', [[...new Set(fenster.flatMap((f) => Object.values(belegeJeFeld(f))))]])).map((z) => [z.id, z.stufe as Stufe])), text = (x: number) => x.toLocaleString('de-DE', { maximumFractionDigits: 2 });
    for (const code of new Set([...daemmt.values()].map(bankFuer))) {
      const hier = fenster.filter((f) => bankFuer(daemmt.get(String(f.wand))!) === code).map((f) => { const breit = Number(f.laenge) || 0, n = f.einheit === 'm2' ? 1 : Number(f.menge) || 1; return { f, gemessen: breit > 0, m: breit > 0 ? breit * n : (f.einheit === 'm2' ? Number(f.menge) || 0 : (Number(f.flaeche) || 0) * n) / BANK_HOEHE }; }).filter((x) => x.m > 0);
      if (!hier.length) continue;
      const menge = rund2(hier.reduce((s, x) => s + x.m, 0)), kennung = `${WECHSEL}fensterbank:${code}`;
      soll.push({ kennung, kg: '334', beleg: hier.every((x) => x.gemessen) ? schwaechster(hier.map((x) => belegeJeFeld(x.f).laenge), (b) => stufen.get(b)) : null, aufbau: null, eigen: { kennung, name: 'Fensterbank außen', einheit: 'm', schichten: [{ stelle: 'fensterbank', text: 'Fensterbank außen', teile: [[code, 1]] }] },
        werte: { name: 'Fensterbänke außen', art: 'anschluss', menge, einheit: 'm', rechenweg: `Breite der Fenster in den gedämmten Wänden: ${hier.map((x) => text(x.m)).join(' + ')} m`, bauteil: null, raum: null, teil: 'aussenwand' } });
    }
  }
  // … und die Leibungen: An jedem Fenster und jeder Tür der gedämmten Wände wird die Leibung gedämmt, zwei Seiten und der Sturz – auch an neuen
  if (daemmt.size && !(await lies("select id from o_leistung where version = $1 and not geloescht and kennung = 'gw:leibung' limit 1", [version])).length && (await lies("select 1 as id from kern_nachschlag where name = 'position' and werte->>'code' = $1 limit 1", [LEIBUNG])).length) {
    const offen = (await lies("select * from o_bauteil where version = $1 and not geloescht and wand = any($2) and art in ('fenster', 'tuer') and zustand <> 'abbruch' order by id", [version, [...daemmt.keys()]]))
      .map((f) => { const b = Number(f.laenge) || 0, h = Number(f.hoehe) || 0, n = f.einheit === 'm2' ? 1 : Number(f.menge) || 1, m2 = f.einheit === 'm2' ? Number(f.menge) || 0 : (Number(f.flaeche) || 0) * n; return { f, gemessen: b > 0 && h > 0, m: b > 0 && h > 0 ? leibungVon(b, h) * n : m2 * LEIBUNG_JE_M2 }; }).filter((x) => x.m > 0);
    if (offen.length) { const stufe = new Map((await lies('select id, stufe from o_beleg where id = any($1)', [[...new Set(offen.flatMap((x) => Object.values(belegeJeFeld(x.f))))]])).map((z) => [z.id, z.stufe as Stufe]));
      soll.push({ kennung: `${WECHSEL}leibung`, kg: '335', beleg: offen.every((x) => x.gemessen) ? schwaechster(offen.flatMap((x) => [belegeJeFeld(x.f).laenge, belegeJeFeld(x.f).hoehe]), (b) => stufe.get(b)) : null, aufbau: null, eigen: { kennung: `${WECHSEL}leibung`, name: 'Leibungsdämmung', einheit: 'm', schichten: [{ stelle: 'leibung', text: 'Leibungsdämmung', teile: [[LEIBUNG, 1]] }] },
        werte: { name: 'Leibungen dämmen', art: 'anschluss', menge: rund2(offen.reduce((s, x) => s + x.m, 0)), einheit: 'm', rechenweg: `zwei Seiten und Sturz an ${offen.length} ${offen.length === 1 ? 'Öffnung' : 'Öffnungen'} der gedämmten Wände`, bauteil: null, raum: null, teil: 'aussenwand' } }); }
  }
  // … und der Sockel (sockel.ts): an den gedämmten Wänden des Erdgeschosses, außer jemand hat ihn abgeschaltet, der Plan zeigt selbst einen, oder das Gebäudewissen führt ihn schon
  const unten = daemmt.size ? await lies(`select b.id, b.menge, b.laenge, g.hoehe, g.gebaeude, coalesce((select sum(case when o.einheit = 'm2' then o.menge else o.laenge * o.hoehe * coalesce(o.menge, 1) end) from o_bauteil o where o.wand = b.id and not o.geloescht and o.art in ('fenster', 'tuer') and o.zustand <> 'abbruch'), 0) as oeffnungen,
      exists (select 1 from o_geschoss k where k.version = b.version and k.gebaeude = g.gebaeude and k.ebene < 0 and not k.geloescht) as keller
    from o_bauteil b join o_geschoss g on g.id = b.geschoss where b.id = any($1) and g.ebene = 0 and coalesce(b.einheit, 'm2') = 'm2' and b.menge > 0
      and not exists (select 1 from o_angabe a where a.gebaeude = g.gebaeude and a.eigenschaft = $2 and a.zustand = 'ziel' and a.wort = 'nein' and not a.geloescht)
      and not exists (select 1 from o_bauteil s where s.version = b.version and s.name ilike '%sockel%' and not s.geloescht) and not exists (select 1 from o_leistung l where l.version = b.version and l.kennung = 'gw:sockel' and not l.geloescht) order by b.id`, [[...daemmt.keys()], SOCKEL]) : [];
  const waende = unten.flatMap((b) => { const lang = Number(b.laenge) || (Number(b.hoehe) > 0 ? (Number(b.menge) + Number(b.oeffnungen)) / Number(b.hoehe) : 0); return lang > 0 ? [{ id: b.id, m2: lang * HOEHE, lang, keller: !!b.keller, cm: daemmt.get(b.id)! }] : []; });
  const vorlage = waende.length ? (await rueckbauVorlagen(c, [VORLAGE_SOCKEL]))[0] : undefined;
  if (vorlage) {
    const text = (x: number) => rund2(x).toLocaleString('de-DE'), lagen = sockelLagen({ vorlagen: { sockel: vorlage } }, Math.max(...waende.map((x) => x.cm)));
    soll.push({ kennung: `${WECHSEL}sockel`, kg: '335', beleg: null, aufbau: null, eigen: { kennung: `${WECHSEL}sockel`, name: 'Sockel', einheit: 'm2', schichten: lagen.map((x) => ({ stelle: x.id, text: `${x.name}: ${x.text}`, teile: x.teile })) },
      werte: { name: 'Sockel dämmen und abdichten (angenommen)', art: 'anschluss', menge: rund2(waende.reduce((s, x) => s + x.m2, 0)), einheit: 'm2', rechenweg: `Länge der gedämmten Außenwände im Erdgeschoss ${text(waende.reduce((s, x) => s + x.lang, 0))} m × ${text(HOEHE)} m Sockelhöhe`, bauteil: null, raum: null, teil: 'aussenwand' } });
    // ohne Keller ist er der unterste Streifen der Wand: Dort kommt keine Fassadendämmung hin
    for (const x of waende.filter((y) => !y.keller)) { const l = soll.find((s) => s.kennung === `${WECHSEL}${x.id}:herstellen`); if (l) l.werte = { ...l.werte, menge: rund2(Math.max(0, Number(l.werte.menge) - x.m2)), rechenweg: `${String(l.werte.rechenweg)} − Sockel ${text(x.m2)} m²` }; }
  }
  const l = await leistungenNachfuehren(c, version, (bauteile[0]?.b.projekt ?? null) as string | null, WECHSEL, soll);
  return [...l.vorher, ...l.leistungen, ...l.nachher];
}
const RAUM = gebaeudemodell.objekte.find((m) => m.name === 'raum')!;
const BAUTEIL = gebaeudemodell.objekte.find((m) => m.name === 'bauteil')!;
const RAUMBUCH_FELDER = ['boden', 'wand', 'wand_rest', 'decke', 'fliesen', 'flaeche', 'hoehe', 'umfang', 'nummer', 'name', 'zustand', 'geschoss', 'zone'];

/** Das Raumbuch einer Version nachführen – einmal, am Ende des Vorgangs. */
export const raumbuchArbeit = (version: unknown): Nacharbeit => ({ schluessel: 'raumbuch', gegenstand: [String(version)], tun: async (c, versionen) => (await Promise.all(versionen.map((v) => raumbuchNachfuehren(c, v)))).flat() });
/** Bauteile ohne Kostengruppe bekommen die, die aus Bauteilart, Lage und „tragend“ folgt – für ein Gebäude, das vor dem Katalog der Kostengruppen da war
 *  (sonst zählt es in den Baukosten mit 0 €). Hat jemand die Kostengruppe geleert, bleibt sie leer. */
export const kostengruppenArbeit = (version: unknown): Nacharbeit => ({ schluessel: 'kostengruppen', gegenstand: [String(version)], tun: async (c, versionen) => {
  const kg = await kostengruppen(c);
  const ohne = kg.size ? (await c.query(`select x.id, x.art, x.lage, x.tragend from o_bauteil x where x.version = any($1) and not x.geloescht and x.kostengruppe is null
    and not exists (select 1 from kern_befehl k where k.objekt = 'bauteil' and k.objekt_id = x.id and k.werte ? 'kostengruppe' and (k.art = 'aendern' or k.werte ->> 'kostengruppe' is not null)) order by x.id`, [versionen])).rows as (Werte & { id: string })[] : [];
  return [...ohne.flatMap((x): Befehl[] => { const id = kg.get(kostengruppeNummer(x.art, x.lage, x.tragend) ?? ''); return id ? [{ id: randomUUID(), objekt: 'bauteil', art: 'aendern', objektId: x.id, werte: { kostengruppe: id } } as Befehl] : []; }),
    ...await leistungsgruppen(c, versionen, kg)];
} });
/** Ab dieser Fassung stehen die Außenanlagen der Positionsdatenbank nach DIN 276:2018-12 (davor ein Zaun unter 531, heute „Wege“). */
const POSITIONEN_DIN_2018 = 12;
/** Eine Leistung von Hand hat die Kostengruppe ihrer Position (oder Vorlage) aus dem Katalog und folgt ihr, wenn sie eine andere bekommt – bis jemand
 *  die Kostengruppe selbst setzt oder leert (28.12.2026; vorher stand ihr Betrag „ohne Kostengruppe“). */
async function leistungsgruppen(c: Pick<PoolClient, 'query'>, versionen: string[], kg: Map<string, string>): Promise<Befehl[]> {
  if (!kg.size) return [];
  const zeilen = (await c.query(`select l.id, l.kostengruppe, a.vorlage, a.teile from o_leistung l join o_aufbau a on a.id = l.aufbau where l.version = any($1) and not l.geloescht and coalesce(l.kennung, '') = ''
    and (l._stand->'kostengruppe'->>'herkunft' = 'katalog' or (l.kostengruppe is null and not exists (select 1 from kern_befehl k where k.objekt = 'leistung' and k.objekt_id = l.id and k.art = 'aendern' and k.werte ? 'kostengruppe'))) order by l.id`, [versionen])).rows as { id: string; kostengruppe: string | null; vorlage: string | null; teile: string | null }[];
  if (!zeilen.length) return [];
  const codes = zeilen.map((z) => { const teile = teileLesen(z.teile); return z.vorlage ? `bauteilvorlage ${z.vorlage}` : teile.length === 1 ? `position ${teile[0]![0]}` : ''; });
  const nummern = new Map((await c.query("select name || ' ' || (werte->>'code') as code, werte->>'kg' as kg from kern_nachschlag where name in ('position', 'bauteilvorlage') and name || ' ' || (werte->>'code') = any($1)", [codes])).rows.map((r) => [r.code as string, String(r.kg ?? '')]));
  const neu = Number((await c.query("select version from kern_katalog where id = 'positionen'")).rows[0]?.version ?? 0) >= POSITIONEN_DIN_2018;
  return zeilen.flatMap((z, i): Befehl[] => { const nr = nummern.get(codes[i]!) ?? '', id = (neu || !nr.startsWith('5') ? kg.get(nr) : undefined) ?? null;
    return id === (z.kostengruppe ?? null) ? [] : [{ id: randomUUID(), objekt: 'leistung', art: 'aendern', objektId: z.id, werte: { kostengruppe: id }, herkunft: 'katalog' } as Befehl]; });
}
/** Der Rückbau der Bauteile, die entfallen, und was sich an denen ändert, die bleiben – einmal, am Ende des Vorgangs, wenn an einem solchen Bauteil oder an seinen Schichten etwas anders ist. */
export const abbruchArbeit = (version: unknown): Nacharbeit => ({ schluessel: 'abbruch', gegenstand: [String(version)], tun: async (c, versionen) => (await Promise.all(versionen.flatMap((v) => [abbruchNachfuehren(c, v), wechselNachfuehren(c, v)]))).flat() });
export function gebaeudemodellRegelnAnmelden(): void {
  // Beleg je Wert: Der Kern trägt nur die Kennung – hier steht, was sie bedeutet. Ein Beleg an einem Wert des Gebäudemodells muss ein Beleg
  // desselben Projekts sein (sonst zeigte ein Wert auf nichts oder auf die Unterlagen eines anderen Bauherrn).
  const belegPruefen = async (c: Pick<PoolClient, 'query'>, beleg: unknown, projekt: unknown) => {
    const da = await einmal(c, 'beleg', String(beleg), async () => (await c.query('select projekt from o_beleg where id = $1 and not geloescht', [beleg])).rows[0] as { projekt: string } | undefined);
    if (!da) throw new Ablehnung('Den Beleg gibt es nicht (mehr)');
    if (projekt && da.projekt !== projekt) throw new Ablehnung('Der Beleg gehört zu einem anderen Projekt');
  };
  for (const m of gebaeudemodell.objekte) regelAnmelden(m.name, 'beleg', {
    async vor(c, b, vorher, werte) { if (b.beleg) await belegPruefen(c, b.beleg, werte?.projekt ?? vorher?.projekt); },
  });
  // Gebäude und Gebäudeteile bekommen beim Anlegen ihre Stelle in der Reihenfolge: Danach richten sich Farbe und Name im ganzen Programm, auch wenn eines umbenannt wird
  for (const objekt of ['gebaeude', 'gebaeudeteil']) regelAnmelden(objekt, 'reihe', { amEnde: (b, _vorher, werte) => (b.art !== 'anlegen' || Number(werte?.reihe) || !werte?.version ? null : { schluessel: `reihe:${objekt}:${werte.version}`, tun: async (c) =>
    reiheFehlend(await eintraege(c, `select id, name, reihe from ${tabelle(objekt)} t where version = $1 and not geloescht order by (select min(seq) from kern_befehl b where b.objekt = $2 and b.objekt_id = t.id), name, id`, [werte.version, objekt])).map((x) => ({ id: randomUUID(), objekt, art: 'aendern', objektId: x.id, werte: { reihe: x.reihe } }) as Befehl) }) });
  // Aussagen und Beziehungen (der Speicher, aus dem das Gebäude errechnet wird): Ihr Beleg ist ein Beleg desselben Projekts, und woran sie
  // hängen, gibt es in derselben Version. Eine Aussage sagt genau einen Wert: eine Zahl oder ein Wort.
  const BAUSTEIN_NAMEN = new Set([...BAUSTEINE.map((o) => o.wert), 'gebaeude', 'massnahme', 'baustoff']);
  const bausteinPruefen = async (c: Pick<PoolClient, 'query'>, art: unknown, id: unknown, version: unknown, was: string) => {
    if (!id && !art) return false;
    if (!id || typeof art !== 'string' || !BAUSTEIN_NAMEN.has(art)) throw new Ablehnung(`${was}: Baustein und seine Art gehören zusammen`);
    const da = await einmal(c, art, String(id), async () => (await c.query(`select ${art === 'baustoff' ? 'null' : 'version'} as version from ${tabelle(art)} where id = $1 and not geloescht`, [id])).rows[0] as { version: string | null } | undefined);
    if (!da) throw new Ablehnung(`${was}: Den Baustein gibt es nicht (mehr)`);
    if (da.version && da.version !== version) throw new Ablehnung(`${was}: Der Baustein gehört zu einer anderen Version`);
    return true;
  };
  for (const objekt of ['angabe', 'beziehung']) regelAnmelden(objekt, 'speicher', {
    async vor(c, b, vorher, werte) {
      if (b.art !== 'anlegen' && b.art !== 'aendern') return;
      const w = { ...vorher, ...werte }, neu = (...felder: string[]) => b.art === 'anlegen' || felder.some((k) => k in (werte ?? {}));
      if (neu('beleg')) await belegPruefen(c, w.beleg, w.projekt);
      if (objekt === 'angabe') {
        if (neu('zahl', 'wort') && (w.zahl == null) === (w.wort == null || w.wort === '')) throw new Eingabefehler({ wort: 'Eine Aussage sagt genau einen Wert: eine Zahl oder ein Wort' });
        const haengt = neu('traeger', 'traeger_art') ? await bausteinPruefen(c, w.traeger_art, w.traeger, w.version, 'Gilt für') : !!w.traeger;
        if (!haengt && !w.gebaeude) throw new Eingabefehler({ gebaeude: 'Eine Aussage gilt für ein Gebäude – oder hängt an einem Baustein' });
        // sagt die Aussage etwas zu einem Feld ihres Bausteins, muss der Wert dort hineinpassen (eine Zahl für die Menge, ein Eintrag der Auswahl für die Art)
        const f = ERRECHNETE.get(String(w.traeger_art ?? ''))?.felder.find((x) => x.name === w.eigenschaft && x.errechnet === true);
        if (f && neu('zahl', 'wort', 'eigenschaft', 'traeger_art') && feldwert(f, (w.zahl ?? w.wort) as string | number) === undefined)
          throw new Eingabefehler({ [f.art === 'zahl' ? 'zahl' : 'wort']: f.art === 'zahl' ? `„${f.titel}“ ist eine Zahl` : f.art === 'auswahl' ? `„${f.titel}“: Diesen Eintrag gibt es in der Auswahl nicht` : f.art === 'ja_nein' ? `„${f.titel}“: ja oder nein` : `„${f.titel}“ ist ein Text` });
        if (w.eigenschaft === GIBT_ES && (w.wort !== 'ja' && w.wort !== 'nein')) throw new Eingabefehler({ wort: '„gibt es“: ja oder nein' });
        return;
      }
      if (neu('von', 'von_art')) await bausteinPruefen(c, w.von_art, w.von, w.version, 'Von');
      if (neu('nach', 'nach_art', 'gegen', 'art')) {
        const nach = await bausteinPruefen(c, w.nach_art, w.nach, w.version, 'Nach');
        if (w.gegen && w.art !== 'grenzt_an') throw new Eingabefehler({ gegen: 'Außenluft, Erdreich und Nachbar gibt es nur bei „grenzt an“' });
        if (nach === !!w.gegen) throw new Eingabefehler({ nach_art: 'Eine Beziehung braucht ihr anderes Ende: einen Baustein – oder bei „grenzt an“, woran außerhalb des Modells' });
        if (nach && w.nach === w.von) throw new Eingabefehler({ nach_art: 'Ein Baustein steht nicht in Beziehung zu sich selbst' });
      }
    },
  });
  regelAnmelden('angabe', 'raumbuch', { amEnde: (_b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) };
    return ((w.traeger_art === 'raum' && schichtEigenschaftLesen(String(w.eigenschaft ?? ''))) || istBefund(w)) && w.version ? raumbuchArbeit(w.version) : null; } });
  // … ein Befund zu einem Schadstoff ändert auch den Rückbau der Bauteile, die entfallen
  const istBefund = (w: Record<string, unknown>) => (w.traeger_art === 'aufbau' || w.traeger_art === 'bauteil') && String(w.eigenschaft ?? '').startsWith('schadstoff_');
  regelAnmelden('angabe', 'abbruch', { amEnde: (_b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) }; return (istBefund(w) || w.eigenschaft === SOCKEL) && w.version ? abbruchArbeit(w.version) : null; } });
  // Raumbuch: ändert sich an einem Raum, was die Bauteile aus dem Raumbuch bestimmt (oder der Name eines Aufbaus), werden sie nachgeführt
  regelAnmelden('raum', 'raumbuch', {
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !RAUMBUCH_FELDER.some((k) => k in (werte ?? {}))) return [];
      return raumbuchNachfuehren(c, (werte?.version ?? vorher?.version) as string | undefined);
    },
  });
  // … und wenn an einem Raum gesagt wird, welchen Aufbau Boden, Wand oder Decke in einem Zustand haben (auch ohne dass sich sein Feld ändert:
  // ein Boden im Bestand neben dem geplanten) – einmal am Ende des Vorgangs
  regelAnmelden('beziehung', 'raumbuch', { amEnde: (_b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) };
    return w.art === 'hat_aufbau' && w.von_art === 'raum' && w.version ? raumbuchArbeit(w.version) : null; } });
  // … und wenn ein Beleg eine andere Stufe bekommt: Dann kann ein anderer der schwächste sein
  regelAnmelden('beleg', 'raumbuch', { amEnde: (b) => (b.art === 'aendern' && 'stufe' in (b.werte ?? {}) ? { schluessel: `raumbuch:beleg:${b.objektId}`, tun: async (c) => {
    const versionen = (await c.query("select distinct version from o_angabe where beleg = $1 and not geloescht and traeger_art = 'raum' union select distinct version from o_beziehung where beleg = $1 and not geloescht and von_art = 'raum'", [b.objektId])).rows as { version: string }[];
    return (await Promise.all(versionen.map((v) => raumbuchNachfuehren(c, v.version)))).flat(); } } : null) });
  // … wenn gesagt wird, welchen Aufbau ein Bauteil in einem Zustand hat, oder das Gebäudewissen an ihm etwas Geplantes führt (nicht mehr führt)
  regelAnmelden('beziehung', 'abbruch', { amEnde: (_b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) };
    return w.version && w.von_art === 'bauteil' && (w.art === 'hat_aufbau' || w.art === 'ersetzt') ? abbruchArbeit(w.version) : null; } });
  regelAnmelden('bauteil', 'abbruch', { amEnde: (b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) };
    return w.version && (w.zustand === 'abbruch' || vorher?.zustand === 'abbruch' || (w.zustand === 'bestand' && ['menge', 'einheit', 'name', 'art'].some((k) => k in (b.werte ?? {})))) && !istGefuehrt(w.kennung) ? abbruchArbeit(w.version) : null; } });
  // … oder wenn das Gebäudewissen seinen Ausbau nicht mehr führt (das Fenster wird doch nicht ersetzt), das Bauteil aber trotzdem entfällt
  regelAnmelden('leistung', 'abbruch', { amEnde: (b, vorher, werte) => { const w = { ...(vorher ?? {}), ...(werte ?? {}) };
    return b.art !== 'aendern' && w.version && w.art === 'rueckbau' && String(w.kennung ?? '').startsWith('gw:') ? abbruchArbeit(w.version) : null; } });
  regelAnmelden('aufbau_schicht', 'abbruch', { amEnde: (b, vorher, werte) => { const v = werte?.version ?? vorher?.version; return b.herkunft === 'raumbuch' || b.herkunft === 'gebaeudewissen' || !v ? null : abbruchArbeit(v); } });
  // … wenn sich der Bereich einer Maßnahme ändert: Rückbau und Herstellen stehen je Maßnahme getrennt da
  regelAnmelden('massnahme', 'raumbuch', { amEnde: (b, vorher, werte) => { const v = werte?.version ?? vorher?.version;
    return !v || (b.art === 'aendern' && !['raeume', 'zonen', 'geschosse', 'huelle', 'nach', 'name'].some((k) => k in (b.werte ?? {}))) ? null : raumbuchArbeit(v); } });
  // … und wenn sich eine Schicht ändert: Was an einer Raumfläche zurückgebaut wird, folgt aus den Schichten des Aufbaus, der dort liegt
  regelAnmelden('aufbau_schicht', 'raumbuch', { amEnde: (b, vorher, werte) => { const v = werte?.version ?? vorher?.version;
    return b.herkunft === 'raumbuch' || b.herkunft === 'gebaeudewissen' || !v ? null : raumbuchArbeit(v); } });
  regelAnmelden('aufbau', 'raumbuch', {
    async nach(c, b, vorher, werte) {
      // die Aufbauten, die das Raumbuch selbst führt, und ein neuer Aufbau (ihn hat noch kein Raum) stoßen nichts an
      if (b.art !== 'aendern' || b.herkunft === 'raumbuch' || !werte || !('name' in werte)) return [];
      return raumbuchNachfuehren(c, werte.version ?? vorher?.version);
    },
  });
  // … und wenn jemand eine Zeile zurückholt, die das Raumbuch oder der Abbruch führt und die es inzwischen neu gibt: Der Abgleich lässt die ältere stehen
  for (const objekt of ['aufbau', 'bauteil', 'leistung']) for (const [name, arbeit] of [['raumbuch', raumbuchArbeit], ['abbruch', abbruchArbeit]] as const) regelAnmelden(objekt, `zurueckgeholt_${name}`, { amEnde: (b, vorher) =>
    (b.art === 'wiederherstellen' && vorher?.version && istGefuehrt(vorher.kennung) && !String(vorher.kennung).startsWith(GW) ? arbeit(vorher.version) : null) });
  // … eine Leistung von Hand, wenn sie ihre Position bekommt oder wechselt
  regelAnmelden('leistung', 'kostengruppe', { amEnde: (_b, vorher, werte) => { const v = werte?.version ?? vorher?.version;
    return v && werte && 'aufbau' in werte && werte.aufbau && !istGefuehrt(werte.kennung ?? vorher?.kennung) ? kostengruppenArbeit(v) : null; } });
  regelAnmelden('bauteil', 'kostengruppe', {
    async vor(c, b, vorher, werte) {
      if (!werte || (b.art !== 'anlegen' && b.art !== 'aendern') || 'kostengruppe' in ((b.werte ?? {}) as object)) return;   // vom Absender gesetzt
      if (b.art === 'aendern' && !['art', 'lage', 'tragend'].some((k) => k in werte)) return;
      const kg = await kostengruppen(c);
      if (!kg.size) return;
      const alt = { art: vorher?.art, lage: vorher?.lage, tragend: vorher?.tragend };
      const neu = { ...alt, ...Object.fromEntries(['art', 'lage', 'tragend'].filter((k) => k in werte).map((k) => [k, werte[k]])) };
      const jetzt = (vorher?.kostengruppe as string | null | undefined) ?? null;
      if (jetzt && jetzt !== kg.get(kostengruppeNummer(alt.art, alt.lage, alt.tragend) ?? '')) return;   // von Hand gesetzt
      const nummer = kostengruppeNummer(neu.art, neu.lage, neu.tragend);
      const id = (nummer && kg.get(nummer)) || null;
      if (id !== jetzt) werte.kostengruppe = id;
    },
  });
}

export interface Schicht { material: string; dicke: number | null }
const zahl = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

/** Name eines Aufbaus aus seinen Schichten, z. B. „Außenputz 2 · Mauerwerk 36,5 · Innenputz 1,5 (40 cm)“. */
export function aufbauName(schichten: Schicht[], artTitel: string): string {
  const gesamt = schichten.reduce((s, x) => s + (x.dicke ?? 0), 0);
  const benannt = schichten.filter((s) => s.material);
  if (!benannt.length) return `${artTitel} ${zahl(gesamt)} cm${schichten.length > 1 ? ` (${schichten.length} Schichten)` : ''}`;
  const teile = schichten.map((s) => [s.material || 'unbenannt', s.dicke ? zahl(s.dicke) : ''].filter(Boolean).join(' ')).join(' · ');
  return gesamt && schichten.length > 1 ? `${teile} (${zahl(gesamt)} cm)` : gesamt ? `${teile} cm` : teile;
}

/**
 * Aus den Schichten der Bauteile eines Plans die Aufbauten: Bauteile derselben Art mit derselben Schichtfolge teilen
 * sich einen Aufbau. Die Kennung hängt nur an Art und Schichten – so findet ein neuer Planstand denselben Aufbau wieder.
 */
/** Ein Aufbau aus dem Bauteil-Baukasten, den ein Material im Plan mit seinem Code nennt (Allplan-Katalog, z. B. „331.02.004 …“). */
export interface AusBaukasten { code: string; aufbau: Werte; schichten: Werte[] }

export function aufbautenAusPlan(bauteile: { kennung: string; art: string; schichten?: Schicht[] }[], artTitel: (art: string) => string, baukasten: (text: string) => AusBaukasten | null = () => null,
  /** Schichtmaterialien aus dem Allplan-Katalog („Mauerwerk KS“ …): Aufbau aus den Schichten, je Schicht die Option mit der nächsten Dicke */
  ausSchichten: (schichten: Schicht[], art: string, name: string) => AusBaukasten | null = () => null) {
  const aufbauten = new Map<string, { kennung: string; art: string; schichten: Schicht[] }>();
  const vomBaukasten = new Map<string, { art: string; b: AusBaukasten }>();
  const von = new Map<string, string>();   // Bauteil -> Aufbau
  for (const b of bauteile) {
    // Code aus dem Allplan-Katalog am Material: genau dieser Aufbau aus dem Baukasten (wie bisher)
    const bk = (b.schichten ?? []).map((x) => baukasten(x.material)).find(Boolean);
    if (bk) {
      const kennung = `ifc-baukasten:${bk.code}`;
      if (!vomBaukasten.has(kennung)) vomBaukasten.set(kennung, { art: b.art, b: bk });
      von.set(b.kennung, kennung);
      continue;
    }
    const s = (b.schichten ?? []).filter((x) => x.material || x.dicke);
    const sk = s.some((x) => x.dicke) ? ausSchichten(s, b.art, aufbauName(s, artTitel(b.art))) : null;
    if (sk) {
      const kennung = `ifc-schichten:${sk.code}`;
      if (!vomBaukasten.has(kennung)) vomBaukasten.set(kennung, { art: b.art, b: sk });
      von.set(b.kennung, kennung);
      continue;
    }
    if (!s.some((x) => x.dicke)) continue;   // ohne Dicken ist es kein Schichtaufbau, nur ein Material
    const kennung = 'ifc-aufbau:' + createHash('sha1').update(JSON.stringify([b.art, s.map((x) => [x.material.toLowerCase(), x.dicke])])).digest('hex').slice(0, 16);
    if (!aufbauten.has(kennung)) aufbauten.set(kennung, { kennung, art: b.art, schichten: s });
    von.set(b.kennung, kennung);
  }
  const eintraege: Eintrag[] = [...[...aufbauten.values()].map((a) => ({ kennung: a.kennung, werte: { name: aufbauName(a.schichten, artTitel(a.art)), art: a.art } })),
    ...[...vomBaukasten].map(([kennung, x]) => ({ kennung, werte: { ...x.b.aufbau, art: x.art } }))];
  const schichten = (ort: () => Map<string, string>): Eintrag[] => [...[...aufbauten.values()].flatMap((a) => a.schichten.map((s, i): Eintrag => ({
    kennung: `${a.kennung}:${i + 1}`, werte: () => ({ aufbau: ort().get(a.kennung)!, material: s.material, dicke: s.dicke, reihe: i + 1 } as Werte) }))),
    ...[...vomBaukasten].flatMap(([kennung, x]) => x.b.schichten.map((w, i): Eintrag => ({ kennung: `${kennung}:${i + 1}`, werte: () => ({ ...w, aufbau: ort().get(kennung)! } as Werte) })))];
  return { eintraege, schichten, von };
}
