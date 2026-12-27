// IFC einlesen: Der IFC-Dienst (Hilfscontainer, Python) liest die Datei, hier wird sie mit dem vorhandenen
// Gebäudemodell verglichen. Erst die Vorschau („was würde sich ändern“), dann – nach Bestätigung – die Übernahme
// als ein Vorgang: alles oder nichts. Was von Hand eingetragen wurde, überschreibt ein neuer Planstand nicht.
import { baustoffNachKennung } from './baustoffkennung';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import type { Befehl } from '../kern/befehl';
import { KENNUNG } from '../kern/modell';
import { alsBenutzer, tabelle, type Db } from './db';
import { Ablehnung } from './protokoll';
import { ASSISTENT, abgleicher, merken, versionPruefen, type Vorschau, type Zahl } from './uebernahme';
import { aufbautenAusPlan, type AusBaukasten, type Schicht } from './gebaeudemodell';
import type { Werte } from '../kern/modell';
import { codeAusText, kombis } from '../module/kataloge/allplan';
import { ohneRaumLesen } from '../module/gebaeudemodell/grundriss';
import { GENERATOR, istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { IFC_BELEG, hausLesen, teilDesPlans } from '../module/gebaeudewissen/planhaus';
import { NAME, wertText } from '../module/gebaeudewissen/namen';
import { endeVon, gehoertZumFeld, istBeziehungsfeld } from '../module/gebaeudewissen/darstellung';
import { MIT_GIBT_ES, alsWert } from '../module/gebaeudewissen/eingabe';
import { GIBT_ES } from '../module/gebaeudewissen/aussagen';
import { alleCodes, ausVorlage, optionText, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { familieZu, optionFuer, schichtFamilien } from '../module/kataloge/schichten';
import { createHash, randomUUID } from 'node:crypto';
import { BAUTEILARTEN, kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import type { Benutzer } from './anmeldung';
import type { Geloescht } from '../kern/antworten';
import { planAblegen } from './ifcausgabe';
import { netzDa, netzRechnen, netzSpeichern } from './netz';

interface Gelesen {
  schema: string;
  gebaeude: { kennung: string; name: string }[];
  geschosse: { kennung: string; name: string; ebene: number; hoehe: number | null; /** was seine Außenwände umschließen, m² */ flaeche?: number | null; gebaeude: string | null }[];
  raeume: { kennung: string; nummer: string; name: string; nutzung: string; flaeche: number | null; hoehe: number | null; umfang?: number | null; geschoss: string | null; punkt?: [number, number] }[];
  bauteile: { kennung: string; art: string; name: string; geschoss: string | null; lage: string; menge: number | null; einheit: string; abmessung: string; breite?: number | null; hoehe?: number | null; /** Dachfläche über dem Umriss der Außenwände, ohne Überstand – fehlt, wenn das Dach nicht übersteht */ ohne_ueberstand?: number; schichten?: Schicht[]; gewerk?: string; tragend?: boolean | null; wand?: string | null; bruestung?: number | null; raum?: string | null }[];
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

/** Wie eine Datei eingelesen wird (Entscheidungen von Matthias, 23.12.2026): für welchen Zustand sie gilt, ob sie das ganze Gebäude zeigt (was
 *  fehlt, ist Abbruch) oder nur einen Teil, und ob sie der neue Stand einer schon eingelesenen ist (Beleg des bisherigen Stands). */
export interface Einlesen { zustand: 'bestand' | 'ziel'; umfang: 'ganz' | 'teil'; loestAb: string | null; name: string; pruefsumme: string; /** zu welchem Gebäude der Version die Datei gehört – „neu“: zu keinem davon; leer: nach der Kennung in der Datei */ gebaeude?: string | null; /** Kennungen von Hand gelöschter Bauteile und Räume, die trotz der Datei weg bleiben */ weg?: string[] }
/** Ein Gebäude ohne Plan: von Hand angelegt oder vom früheren Assistenten. */
const vonHand = (x: Record<string, unknown>) => !x.kennung || String(x.kennung).startsWith(ASSISTENT);
type Zeile = Record<string, unknown> & { id: string };

/** Die Kette eines Belegs: er selbst und die älteren Stände, die er ablöst – der neueste zuerst. */
function kette(belege: Zeile[], von: string | null): string[] {
  const aus: string[] = [];
  for (let b = von; b && !aus.includes(b); b = (belege.find((x) => x.id === b)?.loest_ab as string | null) ?? null) aus.push(b);
  return aus;
}
/** Die Dateien, die in dieser Version schon eingelesen sind (je Datei ihr neuester Stand) – und wie viel von dem, was diese Datei zeigt, schon an
 *  ihnen hängt: der Vorschlag für „neuer Stand von …“. Eine Datei, die nur in einer anderen Version des Projekts eingelesen wurde, steht nicht zur Wahl: Hier gibt es
 *  nichts von ihr, das ein neuer Stand ablösen könnte (25.12.2026 – der Beleg gehört dem Projekt, „löst ab“ hätte sonst auch dort gegolten). */
export async function staendeZu(db: Db, wer: Benutzer, projekt: string, version: string, d: Gelesen, pruefsumme: string): Promise<{ bekannt: boolean; staende: { beleg: string; quelle: string; datum: string; anteil: number; zustand: string; /** das Gebäude, von dem die Datei gesagt hat – ein neuer Stand gehört dazu */ gebaeude: string }[]; /** leer: Es ist klar, zu welchem Gebäude die Datei gehört */ gebaeude: { id: string; name: string }[]; gehoertZu: string }> {
  return alsBenutzer(db, wer, async (c) => {
    const belege = (await c.query('select * from o_beleg where projekt = $1 and not geloescht and kennung like $2', [projekt, IFC_BELEG + '%'])).rows as Zeile[];
    const abgeloest = new Set(belege.map((b) => b.loest_ab).filter(Boolean));
    const kennungen = [...d.geschosse, ...d.raeume, ...d.bauteile].map((x) => x.kennung);
    const aus = [];
    for (const b of belege.filter((x) => !abgeloest.has(x.id))) {
      const k = kette(belege, b.id);
      const zustandHier = (await c.query('select zustand from (select zustand, version from o_angabe where beleg = any($1) and not geloescht union all select zustand, version from o_beziehung where beleg = any($1) and not geloescht) t where version = $2 limit 1', [k, version])).rows[0] as { zustand: string } | undefined;
      if (!zustandHier) continue;
      const n = kennungen.length ? Number((await c.query(`select count(distinct t.kennung) as n from (select kennung, id from o_geschoss where version = $1 union all select kennung, id from o_raum where version = $1 union all select kennung, id from o_bauteil where version = $1) t
        where t.kennung = any($2) and (exists (select 1 from o_angabe a where a.traeger = t.id and a.beleg = any($3) and not a.geloescht) or exists (select 1 from o_beziehung z where z.von = t.id and z.beleg = any($3) and not z.geloescht))`, [version, kennungen, k])).rows[0].n) : 0;
      // für welchen Zustand die Datei eingelesen wurde – ein neuer Stand wird nur für denselben Zustand vorgeschlagen (eine Planung ist nicht der
      // neue Stand des Bestandsplans, auch wenn die Kennungen dieselben sind)
      const zustand = String(zustandHier.zustand ?? '');
      const haeuser = (await c.query(`select distinct t.gebaeude as id from o_geschoss t join o_gebaeude g on g.id = t.gebaeude and not g.geloescht where t.version = $1 and not t.geloescht
        and (exists (select 1 from o_angabe a where a.traeger = t.id and a.beleg = any($2) and not a.geloescht) or exists (select 1 from o_beziehung z where z.von = t.id and z.beleg = any($2) and not z.geloescht))`, [version, k])).rows as { id: string }[];
      aus.push({ gebaeude: haeuser.length === 1 ? haeuser[0]!.id : '', zustand, beleg: b.id, quelle: String(b.quelle ?? ''), datum: b.datum ? String(b.datum instanceof Date ? b.datum.toISOString().slice(0, 10) : b.datum) : '', anteil: kennungen.length ? n / kennungen.length : 0 });
    }
    // Zu welchem Gebäude gehört die Datei? (Entscheidung von Matthias, 24.12.2026: beim Einlesen fragen) – Vorschlag: das, dessen Geschosse sie zeigt, sonst das mit
    // ihrer Kennung, sonst das einzige, das jemand von Hand angelegt hat. Eine Datei mit mehreren Gebäuden bringt sie selbst mit.
    const da = (await c.query("select id, kennung, name from o_gebaeude where version = $1 and not geloescht order by name, id", [version])).rows as Zeile[], eines = d.gebaeude.length <= 1;
    const geschossVon = (await c.query('select gebaeude as id, count(*)::int as n from o_geschoss where version = $1 and not geloescht and kennung = any($2) and gebaeude is not null group by 1 order by 2 desc limit 1', [version, d.geschosse.map((x) => x.kennung)])).rows[0] as Zeile | undefined;
    const gehoertZu = !eines ? '' : String((geschossVon ?? da.find((x) => x.kennung === (d.gebaeude[0]?.kennung ?? 'ohne-gebaeude')) ?? (da.length === 1 && vonHand(da[0]!) ? da[0] : undefined))?.id ?? '');
    return { gehoertZu, gebaeude: eines && da.length && !(da.length === 1 && gehoertZu) ? da.map((x) => ({ id: x.id, name: String(x.name ?? '') || 'Gebäude' })) : [], bekannt: belege.some((b) => b.kennung === IFC_BELEG + pruefsumme), staende: aus.sort((x, y) => y.anteil - x.anteil) };
  });
}

/** Was jemand von Hand gelöscht hat und diese Datei wieder zeigt (Entscheidung von Matthias, 26.12.2026: jedes Mal fragen) – Bauteile und Räume. Von Hand heißt: Der
 *  Löschbefehl trägt keine Herkunft (ein neuer Stand löscht mit „ifc“), und der Plan, aus dem es kam, gilt noch – wer das ganze Einlesen zurücknimmt, hat nichts gelöscht. */
export async function geloeschteZu(db: Db, wer: Benutzer, version: string, d: Gelesen): Promise<Geloescht[]> {
  const geschoss = new Map(d.geschosse.map((g) => [g.kennung, g.name])), im = { bauteil: d.bauteile, raum: d.raeume } as const;
  return alsBenutzer(db, wer, async (c) => (await Promise.all((['bauteil', 'raum'] as const).map(async (objekt) => {
    const da = new Set((await c.query(`select t.kennung from ${tabelle(objekt)} t where t.version = $1 and t.geloescht and t.kennung = any($2)
      and coalesce((select k.herkunft from kern_befehl k where k.objekt = $3 and k.objekt_id = t.id and k.art = 'loeschen' order by k.seq desc limit 1), '') = ''
      and exists (select 1 from o_angabe a join o_beleg b on b.id = a.beleg and not b.geloescht and b.kennung like $4 where a.traeger = t.id)`, [version, im[objekt].map((x) => x.kennung), objekt, IFC_BELEG + '%'])).rows.map((x) => String((x as Zeile).kennung)));
    return im[objekt].filter((x) => da.has(x.kennung)).map((x) => ({ kennung: x.kennung, objekt, name: ('nummer' in x && x.nummer ? `${x.nummer} ` : '') + x.name, geschoss: geschoss.get(x.geschoss ?? '') ?? '', menge: 'menge' in x ? x.menge : x.flaeche, einheit: 'einheit' in x ? x.einheit : 'm2' }));
  }))).flat());
}
/** Die Datei ohne das, was weg bleibt – und ohne ein Geschoss, das damit nichts mehr zeigt. */
function ohneGeloeschte(d: Gelesen, weg: Set<string>): Gelesen {
  if (!weg.size) return d;
  const bauteile = d.bauteile.filter((x) => !weg.has(x.kennung)), raeume = d.raeume.filter((x) => !weg.has(x.kennung)), hier = (l: { geschoss: string | null }[], k: string) => l.some((x) => x.geschoss === k);
  return { ...d, bauteile, raeume, geschosse: d.geschosse.filter((g) => hier(bauteile, g.kennung) || hier(raeume, g.kennung) || !(hier(d.bauteile, g.kennung) || hier(d.raeume, g.kennung))) };
}

/** Vergleicht das Gelesene mit dem Modell einer Version und baut daraus die Befehle: Die Bausteine entstehen als Gegenstand (Name, Kennung);
 *  was die Datei über sie sagt, steht als Aussagen und Beziehungen mit dem Beleg der Datei und ihrem Zustand (Entscheidungen 37, 39, 47, 48).
 *  Gesagt wird nur, was der bisherige Stand derselben Datei nicht schon so gesagt hat – Unverändertes bleibt am alten Beleg. */
export async function planen(db: Db, register: Modulregister, wer: Benutzer, projekt: string, version: string, datei: Gelesen, wie: Einlesen): Promise<{ je: Record<string, Zahl>; hinweise: string[]; ohneGeschoss: number; befehle: number; liste: Befehl[] }> {
  const weg = new Set(wie.weg), d = ohneGeloeschte(datei, weg);
  const baukasten = await baukastenLeser(db, d.bauteile), schichten = await schichtenLeser(db, d.bauteile);
  return alsBenutzer(db, wer, async (c) => {
    await versionPruefen(c, projekt, version);
    const { liste, je, ort, abgleichen } = abgleicher(c, register, { projekt, version }, 'ifc', ['ifc', 'geschaetzt', GENERATOR]);

    // ---------- der Beleg der Datei: dieselbe Datei noch einmal ist derselbe Beleg; ein neuer Stand löst den bisherigen ab ----------
    const belege = (await c.query('select * from o_beleg where projekt = $1 and not geloescht and kennung like $2', [projekt, IFC_BELEG + '%'])).rows as Zeile[];
    const da = belege.find((b) => b.kennung === IFC_BELEG + wie.pruefsumme), beleg = da?.id ?? randomUUID();
    const loestAb = da ? ((da.loest_ab as string | null) ?? null) : wie.loestAb && belege.some((b) => b.id === wie.loestAb) ? wie.loestAb : null;
    if (!da) liste.push({ id: randomUUID(), herkunft: 'ifc', objekt: 'beleg', art: 'anlegen', objektId: beleg, gesehen: 0,
      werte: { projekt, quelle: wie.name || 'IFC-Datei', methode: 'plan', stufe: 'B', datum: new Date().toISOString().slice(0, 10), kennung: IFC_BELEG + wie.pruefsumme, umfang: wie.umfang, ...(loestAb ? { loest_ab: loestAb } : {}) } } as Befehl);
    else if (da.umfang !== wie.umfang) liste.push({ id: randomUUID(), herkunft: 'ifc', objekt: 'beleg', art: 'aendern', objektId: beleg, gesehen: 0, werte: { umfang: wie.umfang } } as Befehl);
    const staende = [...(da ? [beleg] : []), ...kette(belege, loestAb)];   // was diese Datei in ihren Ständen schon gesagt hat – der neueste zuerst
    const gesagtA = staende.length ? (await c.query('select * from o_angabe where version = $1 and beleg = any($2) and not geloescht', [version, staende])).rows as Zeile[] : [];
    const gesagtB = staende.length ? (await c.query('select * from o_beziehung where version = $1 and beleg = any($2) and not geloescht', [version, staende])).rows as Zeile[] : [];
    const rang = (z: Zeile) => staende.indexOf(String(z.beleg));
    const neuester = (l: Zeile[]) => l.sort((x, y) => rang(x) - rang(y))[0];
    // Die Bausteine dieser Datei – sie gehen, wenn ihr neuer Stand sie nicht mehr zeigt. Nicht dazu gehört, wovon sie nur sagt, dass es das nicht mehr gibt, und was
    // eine andere Datei zeigt (die Wand im Bestandsplan, die in der Planung fehlt): Das bleibt stehen, als Abbruch (27.12.2026)
    const andereDatei = new Set(!staende.length ? [] : (await c.query(`select a.traeger as id from o_angabe a join o_beleg b on b.id = a.beleg where a.version = $1 and not a.geloescht and a.eigenschaft = $3 and a.wort = 'ja' and b.kennung like 'ifc:%' and not (b.id = any($2))
      union select z.von from o_beziehung z join o_beleg b on b.id = z.beleg where z.version = $1 and not z.geloescht and z.von_art = 'aufbau_schicht' and z.art = 'gehoert_zu' and b.kennung like 'ifc:%' and not (b.id = any($2))`, [version, staende, GIBT_ES])).rows.map((z) => String((z as Zeile).id)));
    const vomStand = new Set([...gesagtA.filter((z) => z.eigenschaft !== GIBT_ES || z.wort === 'ja').map((z) => String(z.traeger)), ...gesagtB.map((z) => String(z.von))].filter((id) => !andereDatei.has(id)));

    // ---------- Bausteine als Gegenstand; was über sie gesagt wird, sammelt `sagen` ----------
    const neuGesagt = new Map<string, Set<string>>();   // Objekt → Bausteine, über die diese Datei etwas Neues sagt
    const anders = new Set<string>();   // … und davon die, an denen sich dadurch etwas ändert
    const merke = (objekt: string, id: string, aendert: boolean) => { (neuGesagt.get(objekt) ?? neuGesagt.set(objekt, new Set()).get(objekt)!).add(id); if (aendert) anders.add(id); };
    const kopf = () => ({ id: randomUUID(), herkunft: 'ifc', gesehen: 0 });
    /** Die Werte der errechneten Felder eines Bausteins als Aussagen und Beziehungen – nur, was der bisherige Stand nicht schon so sagt. */
    const sagen = (objekt: string, id: string, werte: Werte, bisher?: Record<string, unknown>) => {
      const m = register.modell(objekt)!;
      for (const f of m.felder) {
        const w = werte[f.name];
        if (!f.errechnet || f.errechnet === 'gibt_es' || w === undefined || w === null || w === '') continue;
        if (istBeziehungsfeld(f)) {
          const e = f.errechnet, ende = endeVon(f), alt = neuester(gesagtB.filter((z) => z.von === id && gehoertZumFeld(f, z) && z.zustand === wie.zustand));
          if (alt?.[ende.spalte] === w) continue;
          if (alt?.beleg === beleg) liste.push({ ...kopf(), objekt: 'beziehung', art: 'aendern', objektId: alt.id, werte: { [ende.spalte]: w } } as Befehl);
          else liste.push({ ...kopf(), objekt: 'beziehung', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version, von: id, von_art: objekt, art: e.beziehung, ...(e.rolle ? { rolle: e.rolle } : {}), [ende.spalte]: w, ...ende.mehr, zustand: wie.zustand, beleg } } as Befehl);
        } else {
          const wert = alsWert(f, w), alt = neuester(gesagtA.filter((z) => z.traeger === id && z.eigenschaft === f.name && z.zustand === wie.zustand));
          if (alt && ('zahl' in wert ? alt.zahl != null && Number(alt.zahl) === wert.zahl : (alt.wort ?? '') === wert.wort)) continue;
          // dieselbe Datei noch einmal, nur anders gelesen (z. B. die Ebene jetzt aus dem Geschossnamen): derselbe Beleg ändert dieselbe Aussage
          if (alt?.beleg === beleg) liste.push({ ...kopf(), objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: 'zahl' in wert ? { zahl: wert.zahl, wort: '' } : { wort: wert.wort, zahl: null } } as Befehl);
          else liste.push({ ...kopf(), objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version, traeger: id, traeger_art: objekt, eigenschaft: f.name, ...wert, zustand: wie.zustand, beleg } } as Befehl);
        }
        // das Feld zeigt, was heute geplant gilt (auch vom Bestand übernommen): Sagt die Planung dasselbe, ändert sich nichts
        const b = bisher?.[f.name];
        merke(objekt, id, b == null || b === '' || (typeof w === 'number' ? Number(b) !== w : String(b) !== String(w)));
      }
    };
    /** „gibt es“ (Entscheidung 7): Was die Datei zeigt, gibt es in ihrem Zustand; was sie als ganzes Gebäude nicht mehr zeigt, geplant nicht. */
    const sagGibtEs = (objekt: string, id: string, wort: 'ja' | 'nein', bisher?: Record<string, unknown>) => {
      const alt = neuester(gesagtA.filter((z) => z.traeger === id && z.eigenschaft === GIBT_ES && z.zustand === wie.zustand));
      if ((alt?.wort ?? '') === wort) return;
      liste.push({ ...kopf(), objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version, traeger: id, traeger_art: objekt, eigenschaft: GIBT_ES, wort, zustand: wie.zustand, beleg } } as Befehl);
      merke(objekt, id, wort === 'nein' || !bisher || bisher.zustand === 'abbruch');
    };
    /** Abgleich der Bausteine einer Art: der Gegenstand über den gemeinsamen Abgleich, das Gesagte als Aussagen. Was im neuen Stand derselben
     *  Datei fehlt, wird entfernt (zurückholbar); was aus einer anderen Datei oder von Hand stammt, bleibt. */
    const bausteine = async (objekt: string, eintraege: { kennung: string; werte: Werte | (() => Werte) }[], ersatz?: Parameters<typeof abgleichen>[3]) => {
      const m = register.modell(objekt)!, errechnet = new Set(m.felder.filter((f) => f.errechnet).map((f) => f.name));
      const voll = new Map<string, () => Werte>(eintraege.map((e) => [e.kennung, () => (typeof e.werte === 'function' ? e.werte() : e.werte)]));
      const vorher = (await c.query(`select id, kennung from ${tabelle(objekt)} where version = $1 and not geloescht and kennung <> ''`, [version])).rows as Zeile[];
      const dieser = new Set(vorher.filter((z) => vomStand.has(z.id)).map((z) => String(z.kennung)));
      const alle = await abgleichen(objekt, eintraege.map((e) => ({ kennung: e.kennung, werte: () => Object.fromEntries(Object.entries(voll.get(e.kennung)!()).filter(([k]) => !errechnet.has(k))) })), (k) => dieser.has(k) || k.startsWith(ASSISTENT), ersatz);   // was der bisherige Assistent geschätzt hat, ersetzt der Plan wie bisher
      const zeile = new Map(alle.map((x) => [String(x.id), x as Record<string, unknown>]));
      for (const e of eintraege) { const id = ort[objekt]!.get(e.kennung)!; sagen(objekt, id, voll.get(e.kennung)!(), zeile.get(id)); if (MIT_GIBT_ES.has(objekt)) sagGibtEs(objekt, id, 'ja', zeile.get(id)); }
      // Ein Baustein, den es schon gab und über den Neues gesagt wird, zählt als geändert – sagt die Planung nur, was heute schon gilt, als „gilt auch
      // geplant“ (Entscheidung von Matthias, 25.12.2026, abends)
      const geaendert = new Set(liste.filter((b) => b.objekt === objekt && b.art !== 'loeschen').map((b) => b.objektId));
      for (const id of neuGesagt.get(objekt) ?? []) if (!geaendert.has(id) && alle.some((x) => x.id === id && !x.geloescht)) { const z = je[objekt]!; z.unveraendert--; if (wie.zustand === 'ziel' && !anders.has(id)) z.auch = (z.auch ?? 0) + 1; else z.geaendert++; }
      return alle;
    };

    const gebaeude = d.gebaeude.length ? d.gebaeude : [{ kennung: 'ohne-gebaeude', name: 'Gebäude' }];
    // Ein Gebäude im Plan, ein Gebäude ohne Plan im Modell (von Hand oder vom früheren Assistenten): es ist dasselbe.
    // Ist gewählt, zu welchem die Datei gehört, bleibt es, wie es ist: Zwei Pläne können dasselbe Gebäude zeigen und es verschieden nennen.
    const gewaehlt = wie.gebaeude && wie.gebaeude !== 'neu' && gebaeude.length === 1 ? ((await c.query('select id from o_gebaeude where id = $1 and version = $2 and not geloescht', [wie.gebaeude, version])).rows[0] as Zeile | undefined) : undefined;
    if (wie.gebaeude && wie.gebaeude !== 'neu' && gebaeude.length === 1 && !gewaehlt) throw new Ablehnung('Das gewählte Gebäude gibt es nicht (mehr)');
    await abgleichen('gebaeude', (gewaehlt ? [] : gebaeude).map((g) => ({ kennung: g.kennung, werte: { name: g.name } })), () => false,
      (_e, vorhanden) => (wie.gebaeude !== 'neu' && gebaeude.length === 1 && vorhanden.length === 1 && vonHand(vorhanden[0]!) ? vorhanden[0] : undefined));
    if (gewaehlt) ort.gebaeude!.set(gebaeude[0]!.kennung, String(gewaehlt.id));
    const erstes = ort.gebaeude!.get(gebaeude[0]!.kennung)!;
    // Ein geschätztes Geschoss derselben Ebene wird zum Geschoss aus dem Plan – das desselben Gebäudes.
    const hausDes = (g: { gebaeude: string | null }) => (g.gebaeude && ort.gebaeude!.get(g.gebaeude)) || erstes, imPlan = new Map(d.geschosse.map((g) => [g.kennung, g]));
    const geschosseVorher = await bausteine('geschoss', d.geschosse.map((g) => ({ kennung: g.kennung, werte: { name: g.name, ebene: g.ebene, hoehe: g.hoehe, flaeche: g.flaeche ?? null, gebaeude: hausDes(g) } })),
      (e, vorhanden) => { const g = imPlan.get(e.kennung)!; return vorhanden.find((x) => (String(x.kennung).startsWith(ASSISTENT) || istGefuehrt(x.kennung)) && (!x.gebaeude || x.gebaeude === hausDes(g)) && Number(x.ebene) === g.ebene); });
    // Aus den Wänden ermittelte Flächen, die im Grundriss „kein Raum“ oder „Schacht“ sind, bleiben weg
    const ohneRaum = new Set(geschosseVorher.flatMap((g) => ohneRaumLesen(g.ohne_raum).map((x) => x.k)));
    const mitGeschoss = d.raeume.filter((r) => r.geschoss && ort.geschoss!.has(r.geschoss) && !ohneRaum.has(r.kennung));
    await bausteine('raum', mitGeschoss.map((r) => ({ kennung: r.kennung, werte: { nummer: r.nummer, name: r.name, nutzung: r.nutzung, flaeche: r.flaeche, hoehe: r.hoehe, umfang: r.umfang ?? null, geschoss: ort.geschoss!.get(r.geschoss!)!, punkt: r.punkt ? r.punkt.join(',') : '' } })));
    // Aufbauten: gleiche Schichtfolge = ein Aufbau, den sich die Bauteile teilen. Steht im Plan ein Code des Baukastens, gelten die Schichten
    // daraus als aus dem Plan übernommen (Stufe B, Entscheidung 5).
    const artTitel = (art: string) => BAUTEILARTEN.find((x) => x.wert === art)?.titel ?? art;
    const ab = aufbautenAusPlan(d.bauteile, artTitel, baukasten, schichten);
    // Eine Schicht, die jemand aus einem Aufbau herausgenommen hat (etwa, weil ihm eine Vorlage zugeordnet wurde), bringt die Datei nicht wieder: Sie sagt zu diesem Aufbau
    // nichts Neues – andere Schichten sind ein anderer Aufbau (26.12.2026, vorher standen die Schichten der Vorlage und die des Plans doppelt da)
    const entfernt = new Set((await c.query(`select s.kennung from o_aufbau_schicht s join o_aufbau a on a.id = s.aufbau and not a.geloescht where s.version = $1 and s.geloescht and s.kennung <> ''
      and not exists (select 1 from o_aufbau_schicht t where t.aufbau = s.aufbau and t.kennung = s.kennung and not t.geloescht)`, [version])).rows.map((x) => String((x as Zeile).kennung)));
    await bausteine('aufbau', ab.eintraege);
    await bausteine('aufbau_schicht', ab.schichten(() => ort.aufbau!).filter((x) => !entfernt.has(x.kennung)));
    const vorher = await bausteine('bauteil', d.bauteile.map((b) => {
      const tragend = b.tragend === true ? 'ja' : b.tragend === false ? 'nein' : '';
      const ohneDicke = (b.schichten ?? []).every((s) => !s.dicke);   // nur ein Material, keine Schichten
      return { kennung: b.kennung, werte: () => ({
        name: b.name, art: b.art, lage: b.lage, tragend, menge: b.menge, einheit: b.einheit, abmessung: b.abmessung, gewerk: b.gewerk ?? '',
        geschoss: (b.geschoss && ort.geschoss!.get(b.geschoss)) || null,
        aufbau: (ab.von.has(b.kennung) && ort.aufbau!.get(ab.von.get(b.kennung)!)) || null,
        material: ohneDicke ? (b.schichten ?? []).map((s) => s.material).filter(Boolean).join(', ') : '',
        wand: (b.wand && ort.bauteil!.get(b.wand)) || null,
        ...(b.art === 'dach' && b.ohne_ueberstand != null ? { flaeche: b.ohne_ueberstand } : {}),   // gedeckt wird die Menge, gedämmt nur, was über dem Haus liegt
        ...(b.art === 'fenster' || b.art === 'tuer' ? { laenge: b.breite ?? null, hoehe: b.hoehe ?? null, bruestung: b.bruestung ?? null, raum: (b.raum && ort.raum!.get(b.raum)) || null } : {}),
      }) };
    }));
    // Zeigt die Datei das ganze Haus, sagt sie auch etwas über das Haus: Geschosse, Grundfläche, Dach, Keller (planhaus.ts) – als Aussagen am Gebäude
    // für den Zustand, den sie zeigt: der Bestandsplan für heute, die Planung für „Geplant“ (dort steht dann z. B. das ausgebaute Dach)
    // … je Gebäude der Datei; steht nur eines darin, zählt auch, was kein Geschoss hat
    const vomHaus = wie.umfang !== 'ganz' ? [] : gebaeude.map((g) => ({ id: ort.gebaeude!.get(g.kennung)!, name: g.name, sagt: Object.entries(hausLesen(gebaeude.length === 1 ? datei : teilDesPlans(datei, g.kennung))) })).filter((h) => h.sagt.length);
    for (const h of vomHaus) for (const [eigenschaft, w] of h.sagt) {
      const alt = neuester(gesagtA.filter((z) => z.gebaeude === h.id && !z.traeger && z.eigenschaft === eigenschaft && z.zustand === wie.zustand)), wert = typeof w === 'number' ? { zahl: w, wort: '' } : { wort: String(w), zahl: null };
      if (alt && (typeof w === 'number' ? Number(alt.zahl) === w : alt.wort === w)) continue;
      if (alt?.beleg === beleg) liste.push({ ...kopf(), objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: wert } as Befehl);
      else liste.push({ ...kopf(), objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version, gebaeude: h.id, eigenschaft, ...wert, zustand: wie.zustand, beleg } } as Befehl);
    }
    // Die Datei zeigt das ganze Gebäude im geplanten Zustand: Was es im Bestand gibt und hier fehlt, wird abgebrochen (Entscheidung 3) –
    // gesagt als Aussage dieser Datei für den geplanten Zustand. Was das Programm selbst führt, bleibt außen vor.
    let abbruch = 0;
    if (wie.zustand === 'ziel' && wie.umfang === 'ganz') {
      const imPlan = new Set(d.bauteile.map((b) => b.kennung)), entfaellt = new Set(liste.filter((b) => b.objekt === 'bauteil' && b.art === 'loeschen').map((b) => b.objektId));
      // … dieses Gebäudes: Stehen mehrere in der Version, sagt das Geschoss eines Bauteils, zu welchem es gehört
      const diese = new Set(ort.gebaeude!.values()), andere = new Set(((await c.query('select id, gebaeude from o_geschoss where version = $1 and not geloescht and gebaeude is not null', [version])).rows as Zeile[]).filter((g) => !diese.has(String(g.gebaeude))).map((g) => g.id));
      for (const x of vorher) {
        const k = String(x.kennung ?? ''); if (andere.has(String(x.geschoss ?? ''))) continue;
        if (x.geloescht || x.zustand !== 'bestand' || imPlan.has(k) || entfaellt.has(String(x.id)) || istGefuehrt(k)) continue;
        sagGibtEs('bauteil', String(x.id), 'nein'); abbruch++;
      }
    }

    const ohneGeschoss = d.raeume.length - mitGeschoss.length;
    const ersetzt = vorher.filter((x) => !x.geloescht && String(x.kennung).startsWith(ASSISTENT)).length;
    const nurBeleg = liste.length === 1 && liste[0]!.objekt === 'beleg' && liste[0]!.art === 'anlegen';
    if (nurBeleg) liste.length = 0;   // die Datei sagt nichts Neues: Dann braucht es auch ihren Beleg nicht
    const alt = loestAb ? String(belege.find((b) => b.id === loestAb)?.quelle ?? '') : '';
    const hinweise = [
      !liste.length && 'Der Plan stimmt mit dem Gebäudemodell überein – es gibt nichts zu übernehmen.',
      `Die Datei gilt für: ${wie.zustand === 'bestand' ? 'Bestand heute' : 'Geplanter Zustand'}. Sie zeigt ${wie.umfang === 'ganz' ? 'das ganze Gebäude' : 'einen Teil des Gebäudes'}.`,
      da && da.umfang !== wie.umfang && liste.length === 1 && 'Die Datei ist schon eingelesen; neu ist nur die Angabe, was sie zeigt.',
      alt && `Neuer Stand von „${alt}“: Was sich geändert hat, steht als neue Aussage daneben; der bisherige Stand gilt dort als überholt. Was im neuen Stand fehlt, wird entfernt (zurückholbar).`,
      weg.size > 0 && `${weg.size === 1 ? '1 von Hand gelöschter Eintrag bleibt' : `${weg.size} von Hand gelöschte Einträge bleiben`} weg, obwohl der Plan ${weg.size === 1 ? 'ihn' : 'sie'} zeigt.`,
      abbruch > 0 && `${abbruch} Bauteile des Bestands stehen nicht im Plan – sie gelten im geplanten Zustand als Abbruch.`,
      ersetzt && `${ersetzt} geschätzte Bauteile aus dem früheren Assistenten werden durch die Bauteile aus dem Plan ersetzt.`,
      ab.eintraege.length && `${ab.von.size} Bauteile teilen sich ${ab.eintraege.length} Aufbauten (gleiche Schichtfolge = ein Aufbau). Die Wärmeleitfähigkeit λ der Schichten steht nicht im Plan – sie lässt sich unter Aufbauten eintragen.`,
      ...vomHaus.map((h) => `${gebaeude.length === 1 ? 'Zum Haus' : `Zu „${h.name}“`} sagt der Plan – ${h.sagt.map(([e, w]) => `${NAME[e] ?? e}: ${wertText(e, w)}`).join(' · ')}.`),
      'Übernommen wird nur, was im Plan steht – ohne Baugrube, Gerüst und Technik.',
      d.bauteile.some((b) => b.wand) && `${d.bauteile.filter((b) => b.wand).length} Fenster und Türen kennen ihre Wand. Wandflächen sind ohne Öffnungen gerechnet.`,
      d.flaechen_aus_geometrie && `Bei ${d.flaechen_aus_geometrie} Bauteilen oder Räumen stand keine Menge in der Datei – die Fläche ist aus der Geometrie gerechnet.`,
      d.lage_aus_geometrie && `Bei ${d.lage_aus_geometrie} Wänden stand nicht in der Datei, ob sie außen oder innen liegen – das ist aus dem Grundriss ermittelt.`,
      d.teile_in_oeffnungen && `Fenster und Türen sind aus den Wandöffnungen gelesen; ihre ${d.teile_in_oeffnungen} Einzelteile (Rahmen, Flügel, Glas) zählen nicht als eigene Bauteile.`,
      ohneGeschoss && `${ohneGeschoss} Räume ohne Geschoss im Plan wurden ausgelassen.`,
      Object.keys(d.uebersprungen).length && `Nicht ins Modell übernommen: ${Object.entries(d.uebersprungen).map(([k, n]) => `${n} × ${k.replace(/^Ifc/, '')}`).join(', ')}.`,
      `Jeder Wert aus der Datei trägt ihren Beleg (Stufe B, aus Plänen übernommen). Was von Hand mit einem besseren Beleg eingetragen ist, gilt weiter. Format der Datei: ${d.schema}.`,
    ].filter((x): x is string => typeof x === 'string' && x !== '');
    return { je, hinweise, ohneGeschoss, befehle: liste.length, liste };
  });
}

export function ifcRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  // IFC-Dateien kommen als Ganzes (bis 300 MB)
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 300 * 1024 * 1024 }, (_req, body, fertig) => fertig(null, body));

  // 1) lesen: Die Datei wird gelesen und gemerkt; zurück kommt, welche schon eingelesenen Dateien sie fortsetzen könnte (Vorschlag)
  const gelesen = new Map<string, { wer: string; d: Gelesen; datei: Buffer; name: string; pruefsumme: string; bis: number }>();
  app.post('/api/gebaeudemodell/ifc/lesen', { preHandler: e.nurAngemeldet, bodyLimit: 300 * 1024 * 1024 }, async (req) => {
    const q = req.query as { projekt?: string; version?: string; name?: string };
    if (!KENNUNG.test(q.projekt ?? '') || !KENNUNG.test(q.version ?? '')) throw new Ablehnung('Projekt und Version fehlen');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Ablehnung('Die Datei fehlt');
    const d = await lies(req.body), pruefsumme = createHash('sha256').update(req.body).digest('hex').slice(0, 16), token = randomUUID();
    for (const [k, x] of gelesen) if (x.bis < Date.now()) gelesen.delete(k);
    gelesen.set(token, { wer: req.benutzer!.id, d, datei: req.body, name: String(q.name ?? '').slice(0, 200), pruefsumme, bis: Date.now() + 30 * 60000 });
    return { token, ...(await staendeZu(e.db, req.benutzer!, q.projekt!, q.version!, d, pruefsumme)) };
  });
  // 2) Vorschau: mit der Wahl (Zustand, Umfang, neuer Stand von …) der Vergleich mit dem Gebäudemodell
  app.post('/api/gebaeudemodell/ifc/vorschau', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau | { geloescht: Geloescht[] }> => {
    const b = (req.body ?? {}) as { projekt?: string; version?: string; token?: string; zustand?: string; umfang?: string; loestAb?: string | null; gebaeude?: string; weg?: string[]; holen?: string[] };
    if (!KENNUNG.test(b.projekt ?? '') || !KENNUNG.test(b.version ?? '')) throw new Ablehnung('Projekt und Version fehlen');
    const g = gelesen.get(String(b.token ?? ''));
    if (!g || g.wer !== req.benutzer!.id || g.bis < Date.now()) throw new Ablehnung('Die Datei ist nicht mehr da – bitte noch einmal wählen');
    if ((b.zustand !== 'bestand' && b.zustand !== 'ziel') || (b.umfang !== 'ganz' && b.umfang !== 'teil')) throw new Ablehnung('Bitte wählen, für welchen Zustand die Datei gilt und ob sie das ganze Gebäude zeigt');
    if (b.loestAb != null && !KENNUNG.test(b.loestAb)) throw new Ablehnung('Der bisherige Stand ist nicht lesbar');
    if (b.gebaeude && b.gebaeude !== 'neu' && !KENNUNG.test(b.gebaeude)) throw new Ablehnung('Das gewählte Gebäude ist nicht lesbar');
    // Zeigt die Datei etwas, das jemand von Hand gelöscht hat, wird erst gefragt – jedes Mal, je Eintrag
    if ([b.weg ?? [], b.holen ?? []].some((l) => !Array.isArray(l) || l.some((k) => typeof k !== 'string'))) throw new Ablehnung('Die Antworten sind nicht lesbar');
    const geloescht = await geloeschteZu(e.db, req.benutzer!, b.version!, g.d), weg = new Set(b.weg), beantwortet = new Set([...weg, ...(b.holen ?? [])]);
    if (geloescht.some((x) => !beantwortet.has(x.kennung))) return { geloescht };
    // Die 3D-Ansicht rechnet der IFC-Dienst nebenher; gespeichert wird sie mit der Übernahme (ohne auf sie zu warten).
    // Stimmt das Modell schon mit dem Plan überein, gibt es nichts zu übernehmen – dann zählt der Plan sofort, wenn noch keine 3D-Ansicht da ist.
    const netz = netzRechnen(g.datei);
    const ablegen = () => { void netz.then((n) => (n ? netzSpeichern(e.db, e.register, b.version!, n).then(e.nachBefehlen) : undefined))
      .catch((f) => console.error('3D-Ansicht des Plans nicht gespeichert:', (f as Error).message)); };   // läuft nebenher – der Fehler gehört ins Protokoll des Servers
    const plan = await planen(e.db, e.register, req.benutzer!, b.projekt!, b.version!, g.d, { zustand: b.zustand, umfang: b.umfang, loestAb: b.loestAb ?? null, gebaeude: b.gebaeude || null, weg: geloescht.map((x) => x.kennung).filter((k) => weg.has(k)), name: g.name, pruefsumme: g.pruefsumme });
    // … und die Datei selbst, damit das Gebäudemodell später wieder hineingeschrieben werden kann (IFC ausgeben)
    if (!plan.liste.length) { await planAblegen(g.pruefsumme, g.datei); if (!(await netzDa(b.version!))) ablegen(); }
    return merken(req.benutzer!.id, plan, async () => { ablegen(); await planAblegen(g.pruefsumme, g.datei); });
  });
}
