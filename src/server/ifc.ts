// IFC einlesen: Der IFC-Dienst (Hilfscontainer, Python) liest die Datei, hier wird sie mit dem vorhandenen
// Gebäudemodell verglichen. Erst die Vorschau („was würde sich ändern“), dann – nach Bestätigung – die Übernahme
// als ein Vorgang: alles oder nichts. Was von Hand eingetragen wurde, überschreibt ein neuer Planstand nicht.
import { baustoffNachKennung } from './baustoffkennung';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import type { Befehl } from '../kern/befehl';
import { KENNUNG } from '../kern/modell';
import { alsBenutzer, type Db } from './db';
import { Ablehnung } from './protokoll';
import { ASSISTENT, abgleicher, merken, versionPruefen, type Vorschau, type Zahl } from './uebernahme';
import { KEIN_KG_KATALOG, aufbautenAusPlan, kostengruppen, type AusBaukasten, type Schicht } from './gebaeudemodell';
import type { Werte } from '../kern/modell';
import { codeAusText, kombis } from '../module/kataloge/allplan';
import { ohneRaumLesen } from '../module/gebaeudemodell/grundriss';
import { RAUMBUCH } from '../module/gebaeudemodell/raumbuch';
import { alleCodes, aufbauAusVorlage, ausVorlage, optionText, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { hausregeln } from '../module/gebaeudemodell/hausregeln';
import type { Schaetzung } from '../module/gebaeudemodell/schaetzung';
import { vorlagenLesen } from './assistent';
import { familieZu, optionFuer, schichtFamilien } from '../module/kataloge/schichten';
import { createHash } from 'node:crypto';
import { BAUTEILARTEN, kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import type { Benutzer } from './anmeldung';
import { netzDa, netzRechnen, netzSpeichern } from './netz';

interface Gelesen {
  schema: string;
  gebaeude: { kennung: string; name: string }[];
  geschosse: { kennung: string; name: string; ebene: number; hoehe: number | null; gebaeude: string | null }[];
  raeume: { kennung: string; nummer: string; name: string; nutzung: string; flaeche: number | null; hoehe: number | null; umfang?: number | null; geschoss: string | null; punkt?: [number, number] }[];
  bauteile: { kennung: string; art: string; name: string; geschoss: string | null; lage: string; menge: number | null; einheit: string; abmessung: string; schichten?: Schicht[]; gewerk?: string; tragend?: boolean | null; wand?: string | null; bruestung?: number | null; raum?: string | null }[];
  uebersprungen: Record<string, number>;
  flaechen_aus_geometrie: number;
  lage_aus_geometrie?: number;
  teile_in_oeffnungen?: number;
}
async function lies(datei: Buffer): Promise<Gelesen> {
  let r: Response;
  try {
    r = await fetch(`${process.env.IFCDIENST_URL ?? 'http://ifcdienst:8000'}/auswerten`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '' }, body: new Uint8Array(datei), signal: AbortSignal.timeout(300000),
    });
  } catch { throw new Ablehnung('Der IFC-Dienst des Bauportals antwortet nicht'); }
  const d = (await r.json().catch(() => ({}))) as Gelesen & { fehler?: string };
  if (!r.ok) throw new Ablehnung(d.fehler ?? `Der IFC-Dienst meldet Fehler ${r.status}`);
  return d;
}

/** Aufbauten aus dem Bauteil-Baukasten, deren Code (Allplan-Katalog) im Plan an einem Material steht – Vorlagen nur holen, wenn ein Code vorkommt.
 *  Der Katalog liegt am Server für alle (kern_nachschlag) – gelesen mit der Verbindung des Servers, nicht als Benutzer:in. */
async function baukastenLeser(db: Db, bauteile: Gelesen['bauteile']): Promise<(text: string) => AusBaukasten | null> {
  const codes = [...new Set(bauteile.flatMap((b) => (b.schichten ?? []).map((s) => codeAusText(s.material)?.vorlage).filter((x): x is string => !!x)))];
  if (!codes.length) return () => null;
  const V = new Map((await db.query("select werte from kern_nachschlag where name = 'bauteilvorlage' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]));
  const bsId = await baustoffNachKennung(db);
  return (text) => {
    const k = codeAusText(text), v = k && V.get(k.vorlage);
    if (!k || !v) return null;
    const d = vorlageLesen(v.aufbau), wahl = kombis(d)[k.nr - 1];
    if (!wahl) return null;
    const { aufbau, schichten } = ausVorlage(v, d, wahl, bsId);
    const ks = d.schichten.map((s, i) => s.optionen[wahl[i]!]?.k).filter(Boolean);
    return { code: `${k.vorlage}.${String(k.nr).padStart(3, '0')}`, aufbau: { ...aufbau, name: [`${k.vorlage}.${String(k.nr).padStart(3, '0')} ${String(v.name ?? '')}`, ...ks].join(', ') }, schichten };
  };
}

/** Schichtmaterialien (Allplan-Katalog Ebene k000, z. B. „Mauerwerk KS“ oder alt „S-KS“) an den Schichten: je Schicht die Option des Baukastens
 *  mit der nächsten Dicke (aus der Kostengruppe des Bauteils zuerst). Familien nur rechnen, wenn ein Schichtmaterial vorkommen kann. */
async function schichtenLeser(db: Db, bauteile: Gelesen['bauteile']): Promise<(s: Schicht[], art: string, name: string) => AusBaukasten | null> {
  if (!bauteile.some((b) => (b.schichten ?? []).filter((x) => x.dicke).length)) return () => null;
  const vorlagen = (await db.query("select werte from kern_nachschlag where name = 'bauteilvorlage' order by reihe")).rows.map((r: { werte: Werte }) => r.werte);
  if (!vorlagen.length) return () => null;
  const codes = [...new Set(vorlagen.flatMap((v) => alleCodes(vorlageLesen(v.aufbau))))];
  const pos = Object.fromEntries((await db.query("select werte from kern_nachschlag where name = 'position' and werte->>'code' = any($1::text[])", [codes])).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]));
  const F = schichtFamilien(vorlagen, pos);
  return (schichten, art, name) => {
    const f = schichten.map((x) => familieZu(x.material, F));
    if (!f.some(Boolean)) return null;
    const kg = kostengruppeNummer(art, '', '') ?? null;
    const ss = schichten.map((x, i) => {
      const fam = f[i];
      if (!fam) return { material: x.material, dicke: x.dicke, reihe: i + 1 } as Werte;
      const o = optionFuer(fam, x.dicke, kg);
      const opt = vorlagen.find((v) => v.code === o.vorlage) && vorlageLesen(vorlagen.find((v) => v.code === o.vorlage)!.aufbau).schichten[o.schicht]?.optionen[o.option];
      return { material: `${fam.schluessel}: ${opt ? optionText(opt) : fam.text}`, dicke: x.dicke, teile: JSON.stringify(o.teile), reihe: i + 1 } as Werte;
    });
    const code = createHash('sha1').update(JSON.stringify([art, schichten.map((x) => [x.material.toLowerCase(), x.dicke])])).digest('hex').slice(0, 16);
    return { code, aufbau: { name, einheit: 'm2' }, schichten: ss };
  };
}

/** Vergleicht das Gelesene mit dem Modell einer Version und baut daraus die Befehle. */
export async function planen(db: Db, register: Modulregister, wer: Benutzer, projekt: string, version: string, d: Gelesen): Promise<{ je: Record<string, Zahl>; hinweise: string[]; ohneGeschoss: number; befehle: number; liste: Befehl[] }> {
  const baukasten = await baukastenLeser(db, d.bauteile), schichten = await schichtenLeser(db, d.bauteile), katalog = await vorlagenLesen(db), bsId = await baustoffNachKennung(db);
  return alsBenutzer(db, wer, async (c) => {
    await versionPruefen(c, projekt, version);
    // Der Plan ersetzt auch, was der Assistent geschätzt hat: Alles mit einer Kennung zählt zur Quelle „Plan“.
    const { liste, je, ort, abgleichen } = abgleicher(c, register, { projekt, version }, 'ifc', ['ifc', 'geschaetzt']);
    const alles = () => true;
    const geschaetzt = (x: Record<string, unknown>) => x.kennung === '' || String(x.kennung).startsWith(ASSISTENT);

    const gebaeude = d.gebaeude.length ? d.gebaeude : [{ kennung: 'ohne-gebaeude', name: 'Gebäude' }];
    // Ein Gebäude im Plan, ein Gebäude ohne Plan im Modell (von Hand oder vom Assistenten): es ist dasselbe.
    await abgleichen('gebaeude', gebaeude.map((g) => ({ kennung: g.kennung, werte: { name: g.name } })), alles,
      (_e, vorhanden) => (gebaeude.length === 1 && vorhanden.length === 1 && geschaetzt(vorhanden[0]!) ? vorhanden[0] : undefined));
    const erstes = ort.gebaeude!.get(gebaeude[0]!.kennung)!;
    // Ein geschätztes Geschoss derselben Ebene wird zum Geschoss aus dem Plan.
    const geschosseVorher = await abgleichen('geschoss', d.geschosse.map((g) => ({ kennung: g.kennung, werte: { name: g.name, ebene: g.ebene, hoehe: g.hoehe, gebaeude: (g.gebaeude && ort.gebaeude!.get(g.gebaeude)) || erstes } })), alles,
      (e, vorhanden) => vorhanden.find((x) => String(x.kennung).startsWith(ASSISTENT) && x.gebaeude === e.werte.gebaeude && Number(x.ebene) === e.werte.ebene));
    // Aus den Wänden ermittelte Flächen, die im Grundriss „kein Raum“ oder „Schacht“ sind, bleiben weg
    const ohneRaum = new Set(geschosseVorher.flatMap((g) => ohneRaumLesen(g.ohne_raum).map((x) => x.k)));
    const mitGeschoss = d.raeume.filter((r) => r.geschoss && ort.geschoss!.has(r.geschoss) && !ohneRaum.has(r.kennung));
    await abgleichen('raum', mitGeschoss.map((r) => ({ kennung: r.kennung, werte: { nummer: r.nummer, name: r.name, nutzung: r.nutzung, flaeche: r.flaeche, hoehe: r.hoehe, umfang: r.umfang ?? null, geschoss: ort.geschoss!.get(r.geschoss!)!, punkt: r.punkt ? r.punkt.join(',') : '' } })), alles);
    // Aufbauten: gleiche Schichtfolge = ein Aufbau, den sich die Bauteile teilen
    const artTitel = (art: string) => BAUTEILARTEN.find((x) => x.wert === art)?.titel ?? art;
    const ab = aufbautenAusPlan(d.bauteile, artTitel, baukasten, schichten);
    // Hausregeln (20.12.2026): was ein Haus braucht und im Plan nicht steht – Baugrube, Baustelle und Gerüst, Technik, Entwässerung; Böden,
    // Putz, Türen und Treppen nur, wenn der Plan keine Räume, Türen oder Treppen hat. Die Angaben dazu stehen am Gebäude (Assistent).
    const geb = (await c.query('select * from o_gebaeude where id = $1', [erstes])).rows[0] ?? {};
    const gm = register.modell('gebaeude')!;
    const antworten: Werte = Object.fromEntries(gm.felder.map((f) => [f.name, f.art === 'zahl' && geb[f.name] != null ? Number(geb[f.name]) : (geb[f.name] ?? null)]));
    const ebene = new Map(d.geschosse.map((g) => [g.kennung, g.ebene]));
    const raumFlaeche = (k: string) => mitGeschoss.filter((r) => r.geschoss === k).reduce((x, r) => x + (Number(r.flaeche) || 0), 0);
    const ausDemPlan: Schaetzung = {
      geschosse: d.geschosse.map((g) => ({ schluessel: g.kennung, name: g.name, ebene: g.ebene, hoehe: g.hoehe ?? 0, flaeche: Math.round(raumFlaeche(g.kennung) / 0.8) })),   // ohne Höhe im Plan zählt das Geschoss nicht zur Traufe
      bauteile: d.bauteile.map((b) => { const unten = (ebene.get(b.geschoss ?? '') ?? 0) < 0; return {
        schluessel: b.kennung, art: b.art, name: `${b.art === 'aussenwand' && unten ? 'Kellerwand ' : ''}${b.name}`, geschoss: unten ? 'plan:-1' : 'plan:0', lage: b.lage,
        menge: (b.menge ?? 0) * (b.art === 'fenster' && b.einheit !== 'm2' ? 1.75 : 1), einheit: b.einheit, aufbau: '' }; }),   // Fenster als Stück: 1,75 m² je Fenster (wie die Vorlage „Fenster mittel“)
      bgf: Number(geb.bgf) || Math.round(mitGeschoss.reduce((x, r) => x + (Number(r.flaeche) || 0), 0) / 0.8), annahmen: [],
    };
    const h = hausregeln(ausDemPlan, antworten, { raeume: mitGeschoss.length > 0, tueren: d.bauteile.some((b) => b.art === 'tuer'), treppen: d.bauteile.some((b) => b.art === 'treppe') });
    const hausAufbau = new Map<string, { kennung: string; werte: Werte; schichten: Werte[] }>();
    const hausVon = new Map(h.teile.map((t) => {
      const v = t.vorlage ? katalog.get(t.vorlage) : undefined;
      if (!v) return [t.schluessel, null] as const;
      const a = aufbauAusVorlage(v, t.art, t.wahl, bsId, t.davor), kennung = `ifc-haus:${a.schluessel}`;
      if (!hausAufbau.has(kennung)) hausAufbau.set(kennung, { kennung, werte: a.werte, schichten: a.schichten });
      return [t.schluessel, kennung] as const;
    }));
    await abgleichen('aufbau', [...ab.eintraege, ...[...hausAufbau.values()].map((a) => ({ kennung: a.kennung, werte: a.werte }))], alles);
    await abgleichen('aufbau_schicht', [...ab.schichten(() => ort.aufbau!), ...[...hausAufbau.values()].flatMap((a) => a.schichten.map((w, i) => ({ kennung: `${a.kennung}:${i + 1}`, werte: () => ({ ...w, aufbau: ort.aufbau!.get(a.kennung)! } as Werte) })))], alles);
    const kg = await kostengruppen(c);
    const vorher = await abgleichen('bauteil', [...d.bauteile.map((b) => {
      const tragend = b.tragend === true ? 'ja' : b.tragend === false ? 'nein' : '';
      const ohneDicke = (b.schichten ?? []).every((s) => !s.dicke);   // nur ein Material, keine Schichten
      return { kennung: b.kennung, werte: () => ({
        name: b.name, art: b.art, lage: b.lage, tragend, menge: b.menge, einheit: b.einheit, abmessung: b.abmessung, gewerk: b.gewerk ?? '',
        geschoss: (b.geschoss && ort.geschoss!.get(b.geschoss)) || null,
        aufbau: (ab.von.has(b.kennung) && ort.aufbau!.get(ab.von.get(b.kennung)!)) || null,
        material: ohneDicke ? (b.schichten ?? []).map((s) => s.material).filter(Boolean).join(', ') : '',
        wand: (b.wand && ort.bauteil!.get(b.wand)) || null,
        ...(b.art === 'fenster' || b.art === 'tuer' ? { bruestung: b.bruestung ?? null, raum: (b.raum && ort.raum!.get(b.raum)) || null } : {}),
        kostengruppe: kg.get(kostengruppeNummer(b.art, b.lage, tragend) ?? '') ?? null,
      }) };
    }), ...h.teile.map((t) => ({ kennung: `ifc-${t.schluessel}`, werte: () => ({
      name: t.name, art: t.art, lage: t.lage, menge: t.menge, einheit: t.einheit, geschoss: null, kostengruppe: kg.get(t.kg) ?? null,
      aufbau: (hausVon.get(t.schluessel) && ort.aufbau!.get(hausVon.get(t.schluessel)!)) || null,
    }) }))], (k) => !k.startsWith(RAUMBUCH));   // die Bauteile aus dem Raumbuch führt der Server selbst (gebaeudemodell.ts)

    const ohneGeschoss = d.raeume.length - mitGeschoss.length;
    const behalten = Object.values(je).reduce((s, z) => s + z.behalten, 0);
    const ersetzt = vorher.filter((x) => !x.geloescht && String(x.kennung).startsWith(ASSISTENT)).length;
    const hinweise = [
      !liste.length && 'Der Plan stimmt mit dem Gebäudemodell überein – es gibt nichts zu übernehmen.',
      ersetzt && `${ersetzt} geschätzte Bauteile aus dem Assistenten werden durch die Bauteile aus dem Plan ersetzt.`,
      ab.eintraege.length && `${ab.von.size} Bauteile teilen sich ${ab.eintraege.length} Aufbauten (gleiche Schichtfolge = ein Aufbau). Die Wärmeleitfähigkeit λ der Schichten steht nicht im Plan – sie lässt sich unter Aufbauten eintragen.`,
      h.teile.length && `${h.teile.length} Bauteile, die nicht im Plan stehen (Baugrube, Baustelle und Gerüst, Technik …), kommen nach den Hausregeln dazu – mit Vorlage aus dem Baukasten und Menge.`,
      ...h.annahmen.map((x) => `Annahme: ${x}.`),
      d.bauteile.some((b) => b.wand) && `${d.bauteile.filter((b) => b.wand).length} Fenster und Türen kennen ihre Wand. Wandflächen sind ohne Öffnungen gerechnet.`,
      !kg.size && KEIN_KG_KATALOG,
      behalten && `${behalten} ${behalten === 1 ? 'Eintrag hat' : 'Einträge haben'} von Hand geänderte Werte, die vom Plan abweichen. Sie bleiben, wie du sie eingetragen hast.`,
      d.flaechen_aus_geometrie && `Bei ${d.flaechen_aus_geometrie} Bauteilen oder Räumen stand keine Menge in der Datei – die Fläche ist aus der Geometrie gerechnet.`,
      d.lage_aus_geometrie && `Bei ${d.lage_aus_geometrie} Wänden stand nicht in der Datei, ob sie außen oder innen liegen – das ist aus dem Grundriss ermittelt.`,
      d.teile_in_oeffnungen && `Fenster und Türen sind aus den Wandöffnungen gelesen; ihre ${d.teile_in_oeffnungen} Einzelteile (Rahmen, Flügel, Glas) zählen nicht als eigene Bauteile.`,
      ohneGeschoss && `${ohneGeschoss} Räume ohne Geschoss im Plan wurden ausgelassen.`,
      Object.keys(d.uebersprungen).length && `Nicht ins Modell übernommen: ${Object.entries(d.uebersprungen).map(([k, n]) => `${n} × ${k.replace(/^Ifc/, '')}`).join(', ')}.`,
      `Alles, was übernommen wird, trägt die Marke „aus IFC“. Format der Datei: ${d.schema}.`,
    ].filter((x): x is string => typeof x === 'string');
    return { je, hinweise, ohneGeschoss, befehle: liste.length, liste };
  });
}

export function ifcRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  // IFC-Dateien kommen als Ganzes (bis 300 MB)
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 300 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));

  app.post('/api/gebaeudemodell/ifc/vorschau', { preHandler: e.nurAngemeldet, bodyLimit: 300 * 1024 * 1024 }, async (req): Promise<Vorschau> => {
    const q = req.query as { projekt?: string; version?: string };
    if (!KENNUNG.test(q.projekt ?? '') || !KENNUNG.test(q.version ?? '')) throw new Ablehnung('Projekt und Version fehlen');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Ablehnung('Die Datei fehlt');
    // Die 3D-Ansicht rechnet der IFC-Dienst nebenher; gespeichert wird sie mit der Übernahme (ohne auf sie zu warten).
    // Stimmt das Modell schon mit dem Plan überein, gibt es nichts zu übernehmen – dann zählt der Plan sofort, wenn noch keine 3D-Ansicht da ist.
    const netz = netzRechnen(req.body);
    const ablegen = () => { void netz.then((b) => (b ? netzSpeichern(e.db, e.register, q.version!, b).then(e.nachBefehlen) : undefined))
      .catch((f) => console.error('3D-Ansicht des Plans nicht gespeichert:', (f as Error).message)); };   // läuft nebenher – der Fehler gehört ins Protokoll des Servers
    const plan = await planen(e.db, e.register, req.benutzer!, q.projekt!, q.version!, await lies(req.body));
    if (!plan.liste.length && !(await netzDa(q.version!))) ablegen();
    return merken(req.benutzer!.id, plan, async () => ablegen());
  });
}
