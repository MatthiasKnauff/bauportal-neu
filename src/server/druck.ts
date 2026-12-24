// Druckwerk auf dem Server: baut die Seite aus denselben Bausteinen wie die Vorschau (kern/druck.ts) und lässt den
// Druckdienst (Hilfscontainer mit Chromium) daraus das PDF machen. Gelesen wird als der Benutzer – wer ein Objekt
// nicht sehen darf, bekommt auch keinen Ausdruck davon.
import { imPapierkorbAbgelegt } from '../kern/ablageordner';
import { createHash } from 'node:crypto';
import { ANLAGEN, DRUCKQUELLEN } from '../module/druckquellen';
import type { Geholt } from '../kern/druck';
import { wirksam } from '../kern/erben';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { angeheftet, druckZiel } from '../kern/skizze';
import { bilderDaten } from './bild';
import { type Marke, layoutFuer, ANLAGEN_HOECHSTENS, ANLAGE_BILD, anlageBezug, bildAnlageHtml, LAYOUT, bloeckeUeber, briefbogenArt, briefbogenUnterlegt, layoutAus, papierNachInhalt, alleBloecke, ohneTeile, dateiname, druckSeite, kartenFlaeche, druckSeiten, listenfolge, passt, uebertragMasse, uebertragSkript, verzeichnisSpalten, type Ausdruck, type Druckdaten, type Einstellungen } from '../kern/druck';
import { Eingabefehler, KENNUNG, type ObjektModell, type Werte } from '../kern/modell';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { alsBenutzer, darf, spalte, tabelle, type Absender, type Db, type Verbindung } from './db';
import { Ablehnung, befehlAusfuehren, kennzeichen } from './protokoll';
import { briefbogenRaender, buerodatei, logoDaten } from './buerodatei';
import { ablageHindernis, ablegen, dienst, originalGanz, geheimnisLesen, geheimnisLoeschen, geheimnisSetzen, ordnerZurRolle, platzhalterAus, type Projektdaten, vorhandenerUnterordner } from './ablage';
import type { Benutzer } from './anmeldung';
import { unterschriebenAblegen } from './signieren';
import { kartenDruckDaten } from './kataster';
import { kartenAuftragLesen, type KartenAuftrag, type KartenDruck } from '../kern/kartendruck';
import { heuteBerlin } from '../kern/datum';

/** Zeile aus der Datenbank -> Werte des Modells (Zahlen kommen als Text an). */

/** Übertrag auf Folgeseiten (kern/uebertrag.ts): nur bei Ausdrucken mit Leistungsverzeichnis – das Skript mit seiner Prüfsumme für die Sicherheitsregel. */
function uebertrag(a: Ausdruck, e: Einstellungen, d: Druckdaten, briefbogen?: { oben: number; unten: number; alle: boolean }): { code: string; hash: string } | undefined {
  if (!alleBloecke(a).some((b) => b.art === 'lv')) return undefined;
  const code = uebertragSkript(uebertragMasse(a, e, d, briefbogen));
  return { code, hash: createHash('sha256').update(code).digest('base64') };
}
export const werteAus = (m: ObjektModell, z: Record<string, unknown> | undefined): Werte =>
  Object.fromEntries(m.felder.map((f) => [f.name, f.art === 'zahl' && z?.[f.name] != null ? Number(z[f.name]) : ((z?.[f.name] ?? null) as Werte[string])]));

/** Das gewählte Layout des Büros („seite.vorlage“ = layout:<id>) und die eigenen Variablen – so wie der Benutzer sie sehen darf. */
async function layoutLaden(c: Verbindung, register: Modulregister, e: Einstellungen): Promise<Pick<Druckdaten, 'layout' | 'variablen'>> {
  const w = e['seite.vorlage'] ?? '', lm = register.modell('drucklayout')!, vm = register.modell('druckvariable')!;
  const z = w.startsWith(LAYOUT) ? (await c.query(`select * from ${tabelle(lm.name)} where id = $1 and not geloescht`, [w.slice(LAYOUT.length)])).rows[0] : undefined;
  const variablen = Object.fromEntries((await c.query(`select * from ${tabelle(vm.name)} where not geloescht`)).rows.map((r) => werteAus(vm, r)).map((v) => [String(v.name ?? '').trim(), String(v.text ?? '')]));
  return { layout: z ? layoutAus(z.id as string, werteAus(lm, z)) : undefined, variablen };
}

/** Einstellungen eines Ausdrucks (Layout rechts, Druckvorschau) – bei doppelten Einträgen (zwei Geräte ohne Netz) gilt überall derselbe: der mit der kleinsten Kennung. */
async function einstellungenVon(c: Verbindung, ausdruck: string): Promise<Einstellungen> {
  const e: Einstellungen = {};
  for (const r of (await c.query('select stelle, wert from o_druckeinstellung where ausdruck = $1 and not geloescht order by id desc', [ausdruck])).rows) e[r.stelle] = r.wert as Einstellungen[string];
  return e;
}

/** Der Ausdruck mit seinem Modell – einmal statt an jeder Stelle */
function ausdruckVon(register: Modulregister, ausdruckId: string) {
  const a = register.ausdrucke.find((x) => x.id === ausdruckId);
  if (!a) throw new Ablehnung('Diesen Ausdruck gibt es nicht');
  return { a, m: register.modell(a.objekt)! };
}

export async function seiteBauen(db: Db, register: Modulregister, wer: Absender, ausdruckId: string, objektId: string, ohne: string[] = [], mitSkizze = false, karte?: KartenAuftrag): Promise<{ html: string; briefbogen?: { daten: Buffer; alle: boolean }; anlagen: { daten: Buffer; marken: Marke[] }[]; name: string; projekt: string | null; projektdaten: Projektdaten | undefined; ordner: string; d: Druckdaten; e: Einstellungen; unterschrieben: boolean }> {
  const { a, m } = ausdruckVon(register, ausdruckId);
  const t = await alsBenutzer(db, wer, async (c) => {
    // ohne Eintrag (a.frei, z. B. die Karte einer Anschrift): leere Werte – Platzhalter nur Büro, Datum und extra
    const zeile = a.frei && !objektId ? {} : (await c.query(`select * from ${tabelle(m.name)} where id = $1 and not geloescht`, [objektId])).rows[0];
    if (!zeile) throw new Ablehnung(`${m.titel} nicht gefunden`);
    let werte = werteAus(m, zeile);
    // Erbende Felder (z. B. LV ← Projekt ← Büro): gedruckt wird der wirksame Wert
    if (m.erben) {
      const ebenen: (Werte | undefined)[] = [];
      for (const e of m.erben.ebenen) {
        const ziel = register.modell(e.objekt)!, id = e.ueber ? werte[e.ueber] : ziel.einzeln;
        const z = id ? (await c.query(`select * from ${tabelle(ziel.name)} where id = $1 and not geloescht`, [id])).rows[0] : undefined;
        ebenen.push(z ? werteAus(ziel, z) : undefined);
      }
      werte = wirksam(m, werte, ebenen).werte;
    }
    // Verweise der gedruckten Felder vorab auflösen
    const namen = new Map<string, string>(), ziele = new Map<string, Werte>();   // ziele: Werte der verwiesenen Einträge ({firma.strasse} im Layout)
    for (const f of m.felder.filter((x) => (x.art === 'verweis' || (x.art === 'mehrfach' && x.ziel)) && werte[x.name])) {   // auch mehrere Verweise („a,b“)
      const ziel = register.modell(f.ziel!)!;
      for (const id of String(werte[f.name]).split(',').filter(Boolean)) {
        const z = (await c.query(`select * from ${tabelle(ziel.name)} where id = $1`, [id])).rows[0];
        namen.set(`${ziel.name}:${id}`, String(z?.[ziel.anzeigeFeld] ?? ''));
        if (z) ziele.set(`${ziel.name}:${id}`, werteAus(ziel, z));
      }
    }
    // Listen: die Einträge, die am Objekt hängen – gelesen als der Benutzer, in der Reihenfolge des Berichts
    const kinder = new Map<string, { id: string; werte: Werte }[]>();
    const bildIds: string[] = [];
    // (aller Vorlagen – welche gedruckt wird, entscheidet die Einstellung des Büros)
    for (const b of alleBloecke(a)) if (b.art === 'liste' || b.art === 'bilder' || b.art === 'lv' || b.art === 'kasten') {
      const k = register.modell(b.objekt)!;
      const filter = Object.entries(b.art === 'liste' ? b.filter ?? {} : {});
      const ohne = b.art === 'lv' && b.ohne ? ` and ${spalte(b.ohne)} is null` : '';
      const zeilen = (await c.query(`select * from ${tabelle(k.name)} where ${spalte(b.ueber)}::text = any($1) and not geloescht${ohne}${filter.map(([n], i) => ` and ${spalte(n)} = $${i + 2}`).join('')}`, [bloeckeUeber(b, objektId, werte), ...filter.map(([, w]) => w)])).rows
        .map((z) => ({ id: z.id as string, werte: werteAus(k, z) })).filter((z) => passt(b, z.werte)).sort(listenfolge);
      kinder.set(b.id, zeilen);
      if (b.art === 'lv') {   // Reihenfolge nach OZ, keine Verweise; Bilder je Position (Skizzen, Fotos) – nur die, die der Benutzer sehen darf
        if (b.bilder && zeilen.length) {
          const q = register.modell(b.bilder.objekt)!;
          const bz = (await c.query(`select * from ${tabelle(q.name)} where ${spalte(b.bilder.bezug)} = any($1) and not geloescht order by id`, [zeilen.map((z) => z.id)])).rows.map((z) => ({ id: z.id as string, werte: werteAus(q, z) })).filter((z) => !imPapierkorbAbgelegt(z.werte));   // im Papierkorb: hängt nicht mehr
          kinder.set(`${b.id}.bilder`, bz); bildIds.push(...bz.map((z) => z.id));
        }
        continue;
      }
      if (b.art === 'bilder') {
        bildIds.push(...zeilen.map((z) => z.id));   // welche Fotos der Benutzer sehen darf, steht damit fest
        continue;
      }
      for (const f of k.felder.filter((x) => x.art === 'verweis' && (b.art === 'kasten' || b.spalten.includes(x.name)))) {
        const ziel = register.modell(f.ziel!)!;
        const ids = [...new Set(zeilen.map((z) => z.werte[f.name]).filter(Boolean))];
        if (ids.length) for (const z of (await c.query(`select id, ${spalte(ziel.anzeigeFeld)} as name from ${tabelle(ziel.name)} where id = any($1)`, [ids])).rows) namen.set(`${ziel.name}:${z.id}`, String(z.name ?? ''));
      }
    }
    // Berechnete Blöcke: was ihre Druckquellen brauchen, einmal lesen (als der Benutzer) – gerechnet wird wie im Browser
    const geholt = new Map<string, Geholt[]>();
    const braucht = alleBloecke(a).flatMap((b) => (b.art === 'berechnet' ? DRUCKQUELLEN[b.quelle]?.braucht ?? [] : b.art === 'anlage' ? ANLAGEN[b.quelle]?.braucht ?? [] : []));
    for (const x of braucht) {
      if (x.aus) continue;
      const wert = x.fest ?? String(x.wert === 'id' ? objektId : werte[x.wert] ?? ''), k = `${x.objekt}|${x.feld}|${wert}`;
      if (geholt.has(k) || !wert) continue;
      const ziel = register.modell(x.objekt); if (!ziel) continue;
      geholt.set(k, (await c.query(`select * from ${tabelle(ziel.name)} where ${x.feld === 'id' ? 'id' : spalte(x.feld)} = $1 and not geloescht`, [wert])).rows.map((z) => ({ id: z.id as string, werte: werteAus(ziel, z), ...kennzeichen(z) })));
    }
    // danach, was aus schon geholten Einträgen folgt (z. B. die Firmen der Angebote) – je Wert abgelegt wie oben
    for (const x of braucht) {
      if (!x.aus) continue;
      const ziel = register.modell(x.objekt); if (!ziel) continue;
      const werteAusGeholt = [...new Set([...geholt].filter(([k]) => k.startsWith(`${x.aus.objekt}|`)).flatMap(([, z]) => z.map((y) => String(x.aus!.feld === 'id' ? y.id : y.werte[x.aus!.feld] ?? ''))).filter(Boolean))];
      const neu = werteAusGeholt.filter((w) => !geholt.has(`${x.objekt}|${x.feld}|${w}`)); if (!neu.length) continue;
      const zeilen = (await c.query(`select * from ${tabelle(ziel.name)} where ${x.feld === 'id' ? 'id' : spalte(x.feld)} = any($1) and not geloescht`, [neu])).rows.map((z) => ({ id: z.id as string, werte: werteAus(ziel, z), ...kennzeichen(z) }));
      for (const w of neu) geholt.set(`${x.objekt}|${x.feld}|${w}`, zeilen.filter((z) => (x.feld === 'id' ? z.id : String(z.werte[x.feld] ?? '')) === w));
    }
    // ein Projekt selbst (Kostenkontrolle, Karte) ist sein Projekt – wie in der Vorschau (ui/druck.tsx)
    const projekt = m.projektFeld === 'id' ? String(werte[m.anzeigeFeld] ?? '') : m.projektFeld ? namen.get(`projekt:${werte[m.projektFeld]}`) ?? '' : '';
    const buero = werteAus(register.modell('buero')!, (await c.query('select * from o_buero where id = $1', [BUERO_ID])).rows[0]);
    const e = await einstellungenVon(c, a.id);
    Object.assign(e, ohneTeile(a, ohne));   // für diesen Ausdruck weggelassene Teile (z. B. ohne Fotos, für die Bauherr:in)
    const projektId = m.projektFeld === 'id' ? objektId : m.projektFeld ? (werte[m.projektFeld] as string | null) : null;
    const pz = projektId ? (await c.query('select * from o_projekt where id = $1', [projektId])).rows[0] : undefined;
    const projektdaten: Projektdaten | undefined = pz ? { nummer: pz.nummer, ordner: pz.ordner } : undefined;
    // das Projekt selbst (Platzhalter {projekt.feld}), seine Verweise aufgelöst – z. B. die Bauherrschaft
    const pm = register.modell('projekt')!, projektwerte = pz ? werteAus(pm, pz) : undefined;
    if (projektwerte) for (const f of pm.felder.filter((x) => x.art === 'verweis' && projektwerte[x.name])) {
      const ziel = register.modell(f.ziel!)!;
      const z = (await c.query(`select ${spalte(ziel.anzeigeFeld)} as name from ${tabelle(ziel.name)} where id = $1`, [projektwerte[f.name]])).rows[0];
      namen.set(`${ziel.name}:${projektwerte[f.name]}`, String(z?.name ?? ''));
    }
    // wohin „Im Projektordner ablegen“ das PDF legt: die Rolle des Ausdrucks (kern/ablageordner)
    const rolleId = (a.rolleJe && a.rolleJe.rollen[String(werte[a.rolleJe.feld] ?? '')]) || a.rolle;
    const rolle = rolleId ? register.ablagerolle(rolleId) : undefined;
    const ordner = rolle && projektId ? await ordnerZurRolle(c, rolle, { projekt: projektId }, await platzhalterAus(c, register, m.name, objektId, werte)) : '';
    // die Skizze über diesem Ausdruck (eigene Ebene) – nur auf Wunsch, so wie der Benutzer sie sehen darf
    const skizze = mitSkizze ? angeheftet((await c.query('select * from o_skizzenstrich where ziel = $1 and not geloescht order by zeit, id', [druckZiel(a.id, objektId)])).rows.map((z) => ({ werte: werteAus(register.modell('skizzenstrich')!, z) }))) : [];
    // Anlagen: das jüngste PDF mit diesem Bezug am Eintrag (bzw. alle), so wie der Benutzer es sehen darf (gelesen wird es nach dem Lesen der Daten)
    const anlagen = new Map<string, { projekt: string; ort: string; pfad: string; name: string }[]>();
    for (const b of alleBloecke(a)) if (b.art === 'anlage' && ANLAGEN[b.quelle] && e[`${b.id}.aus`] !== 'ja') {
      const q = ANLAGEN[b.quelle]!, bezug = anlageBezug(q, { id: objektId, werte });
      if (!bezug) continue;
      const D = (await c.query(`select projekt, ort, pfad, name from o_dokument where bezug_objekt = $1 and bezug = $2 and not geloescht and ${q.bilder ? "lower(name) ~ '\\.(pdf|jpe?g|png)$'" : "lower(name) like '%.pdf'"} ${q.alle ? 'order by eingang nulls last, id' : 'order by eingang desc nulls last, id desc'} limit $3`,
        [q.bezug, bezug, q.alle ? ANLAGEN_HOECHSTENS : 1])).rows;
      if (D.length) anlagen.set(b.id, D);
    }
    return { werte, buero, projekt, namen, ziele, kinder, e, bildIds, projektId, projektdaten, projektwerte, geholt, ordner, skizze, anlagen, lay: await layoutLaden(c, register, e) };
  });
  // Im PDF steckt das Vorschaubild selbst – der Druckdienst lädt nichts nach
  const bilder = new Map<string, string>();
  if (t.bildIds.length) for (const v of (await db.query('select id, bild from kern_vorschau where id = any($1)', [t.bildIds])).rows) bilder.set(v.id, `data:image/jpeg;base64,${(v.bild as Buffer).toString('base64')}`);
  // Unterschriften der Skizze und der Unterschriften-Blöcke (Felder mit dem Bild): das Bild selbst ins PDF
  const imBlock = alleBloecke(a).flatMap((b) => (b.art === 'unterschriften' ? b.parteien.flatMap((x) => (typeof x !== 'string' && x.bild && t.werte[x.bild] ? [String(t.werte[x.bild])] : [])) : []));
  const unterschriften = await bilderDaten(db, [...t.skizze.flatMap((x) => (x.strich.bild ? [x.strich.bild] : [])), ...imBlock]);
  const d: Druckdaten = { ...t.lay, layout: layoutFuer(a, m, t.e, t.lay.layout), werte: t.werte, buero: t.buero, logo: await logoDaten(db), projekt: t.projekt, projektwerte: t.projektwerte, verweis: (ziel, id) => t.namen.get(`${ziel}:${id}`) ?? '', zielwerte: (ziel, id) => t.ziele.get(`${ziel}:${id}`), kinder: (id) => t.kinder.get(id) ?? [], modell: (o) => register.modell(o)!, bild: (id, objekt) => (objekt === 'bild' ? unterschriften.get(id) : bilder.get(id)) ?? '',
    berechnet: (blockId, wahl) => { const b = alleBloecke(a).find((x) => x.id === blockId); const q = b?.art === 'berechnet' ? DRUCKQUELLEN[b.quelle] : undefined;
      return q ? q.tabellen((o, f, w) => t.geholt.get(`${o}|${f}|${w}`) ?? [], { id: objektId, werte: t.werte }, wahl) : []; } };
  d.anlage = (blockId) => t.anlagen.get(blockId)?.map((x) => x.name).join(', ');
  // Karte: Bilder, Legenden und Angaben für den Platz auf dem Blatt – als Bilder im PDF (kataster.ts)
  const karten = new Map<string, KartenDruck>();
  if (karte) {
    d.extra = { ...d.extra, kartentitel: karte.titel, datum: new Date().toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }), massstab: `1 : ${karte.massstab.toLocaleString('de-DE')}` };
    for (const b of alleBloecke(a)) if (b.art === 'karte') karten.set(b.id, await kartenDruckDaten(db, wer, karte, kartenFlaeche(a, t.e, d, b.id)));
    d.karte = (id) => karten.get(id);
  }
  // Anlagen: das Dokument im Original und die Anmerkungen der Anlagequelle (hinten ans PDF, pdfVon)
  const anlagen: { daten: Buffer; marken: Marke[] }[] = [];
  for (const b of alleBloecke(a)) {
    if (b.art !== 'anlage') continue;
    for (const x of t.anlagen.get(b.id) ?? []) {
      const roh = await originalGanz(db, { projekt: x.projekt, projektdaten: t.projektdaten, ort: x.ort, pfad: x.pfad });   // ein Bild wird eine Seite mit seinem Namen (wie bisher)
      const daten = ANLAGE_BILD.test(x.name) ? await pdfAus(bildAnlageHtml(x.name, `data:image/${/\.png$/i.test(x.name) ? 'png' : 'jpeg'};base64,${roh.toString('base64')}`)) : roh;
      anlagen.push({ daten, marken: ANLAGEN[b.quelle]!.marken((o, f, w) => t.geholt.get(`${o}|${f}|${w}`) ?? [], { id: objektId, werte: t.werte }) });
    }
  }
  d.papier = papierNachInhalt(a, t.e, d, DRUCKQUELLEN);   // z. B. Preisspiegel ab 7 Bieter:innen A3 quer
  // Briefbogen des Büros unterlegen (wie bisher das LV-Deckblatt): Ränder aus dem Briefbogen, unterlegt wird nach dem PDF (pdfVon)
  // „auf Briefpapier“: dieselben Ränder, aber nichts unterlegt (gedruckt wird auf das vorgedruckte Papier)
  const art = briefbogenArt(a, t.e), bogen = art ? await buerodatei(db, 'briefbogen') : null;
  const raender = bogen ? await briefbogenRaender(db, bogen) : null;
  const rand = raender && art ? { ...raender, alle: art === 'alle' } : undefined;
  const briefbogen = bogen && rand && briefbogenUnterlegt(a, t.e) ? { daten: bogen, alle: rand.alle } : undefined;
  return { html: druckSeite(a, m, d, t.e, t.skizze, (id) => unterschriften.get(id) ?? '', uebertrag(a, t.e, d, rand), rand), briefbogen, anlagen, name: dateiname(a, m, d), projekt: t.projektId, projektdaten: t.projektdaten, ordner: t.ordner, d, e: t.e,
    unterschrieben: t.skizze.some((x) => !!x.strich.bild) };   // mit Skizze und darin eine Unterschrift (wie bisher „unterschriebene Fassung“)
}

/** Mehrere Einträge in einem PDF (z. B. ausgewählte Tagesberichte) – jeder wie einzeln gedruckt, nacheinander. */
export async function seitenBauen(db: Db, register: Modulregister, wer: Benutzer, ausdruckId: string, ids: string[], ohne: string[] = []): Promise<{ html: string; name: string }> {
  const { a, m } = ausdruckVon(register, ausdruckId);
  const teile: Seite[] = [];
  for (const id of ids) teile.push(await seiteBauen(db, register, wer, ausdruckId, id, ohne));
  if (teile.length === 1) return { html: teile[0]!.html, name: teile[0]!.name };
  return { html: druckSeiten(a, m, teile.map((t) => t.d), teile[0]!.e, [], undefined, uebertrag(a, teile[0]!.e, teile[0]!.d)), name: `${m.titelMehrzahl} (${teile.length}).pdf` };
}
type Seite = Awaited<ReturnType<typeof seiteBauen>>;

/** Verzeichnis: viele Einträge eines Objekts als Liste – gelesen als der Benutzer, in der übergebenen Reihenfolge. */
export async function verzeichnisBauen(db: Db, register: Modulregister, wer: Benutzer, ausdruckId: string, ids: string[], filter: string): Promise<{ html: string; name: string }> {
  const a = register.ausdrucke.find((x) => x.id === ausdruckId && x.verzeichnis);
  if (!a) throw new Ablehnung('Diesen Ausdruck gibt es nicht');
  const m = register.modell(a.objekt)!;
  const t = await alsBenutzer(db, wer, async (c) => {
    const reihe = new Map(ids.map((id, i) => [id, i]));
    const zeilen = (await c.query(`select * from ${tabelle(m.name)} where id = any($1) and not geloescht`, [ids])).rows
      .map((z) => ({ id: z.id as string, werte: werteAus(m, z) })).sort((x, y) => reihe.get(x.id)! - reihe.get(y.id)!);
    const e = await einstellungenVon(c, a.id);
    // verwiesene Einträge der Spalten („bieter“ und „bieter.telefon“): einmal ganz laden – Name und Werte
    const ziele = new Map<string, Werte>();
    const spalten = a.bloecke.flatMap((b) => (b.art === 'verzeichnis' ? verzeichnisSpalten(b, m, e, (o) => register.modell(o)) : []));
    for (const f of m.felder.filter((x) => x.art === 'verweis' && spalten.some((n) => n.split('.')[0] === x.name))) {
      const ziel = register.modell(f.ziel!)!;
      const v = [...new Set(zeilen.map((z) => z.werte[f.name]).filter(Boolean))];
      if (v.length) for (const z of (await c.query(`select * from ${tabelle(ziel.name)} where id = any($1)`, [v])).rows) ziele.set(`${ziel.name}:${z.id}`, werteAus(ziel, z));
    }
    const buero = werteAus(register.modell('buero')!, (await c.query('select * from o_buero where id = $1', [BUERO_ID])).rows[0]);
    return { zeilen, ziele, buero, e, lay: await layoutLaden(c, register, e) };
  });
  const d: Druckdaten = { ...t.lay, werte: {}, buero: t.buero, logo: await logoDaten(db), projekt: '', verweis: (ziel, id) => String(t.ziele.get(`${ziel}:${id}`)?.[register.modell(ziel)!.anzeigeFeld] ?? ''), zielwerte: (ziel, id) => t.ziele.get(`${ziel}:${id}`), modell: (o) => register.modell(o)!, bild: () => '',
    kinder: (id) => (a.bloecke.find((b) => b.id === id)?.art === 'verzeichnis' ? t.zeilen : []),
    extra: { anzahl: `${t.zeilen.length} ${t.zeilen.length === 1 ? m.titel : m.titelMehrzahl}`, filter: filter.slice(0, 500), datum: new Date().toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) } };
  return { html: druckSeite(a, m, d, t.e), name: dateiname(a, m, d) };
}

/** Das PDF eines Ausdrucks – mit dem Briefbogen darunter, wenn er dazugehört (seiteBauen). */
export async function pdfVon(s: { html: string; briefbogen?: { daten: Buffer; alle: boolean }; anlagen?: { daten: Buffer; marken: Marke[] }[] }): Promise<Buffer> {
  let pdf = await pdfAus(s.html);
  if (s.briefbogen) {
    const r = await dienst('/briefbogen/unterlegen', { briefbogen: s.briefbogen.daten.toString('base64'), pdf: pdf.toString('base64'), alle: s.briefbogen.alle }, 120000);
    pdf = Buffer.from(await r.arrayBuffer());
  }
  if (!s.anlagen?.length) return pdf;
  // Anlagen hinten an: je Anlage das Original mit seinen Anmerkungen (Dateidienst), dann alles zu einem PDF
  const teile = [pdf.toString('base64')];
  for (const x of s.anlagen) teile.push(Buffer.from(await (await dienst('/pdf/anmerken', { inhalt: x.daten.toString('base64'), marken: x.marken }, 120000)).arrayBuffer()).toString('base64'));
  return Buffer.from(await (await dienst('/pdf/zusammen', { teile }, 120000)).arrayBuffer());
}

export async function pdfAus(html: string): Promise<Buffer> {
  let r: Response;
  try {
    r = await fetch(`${process.env.DRUCKDIENST_URL ?? 'http://druckdienst:8000'}/pdf`, {
      method: 'POST', headers: { 'content-type': 'text/html; charset=utf-8', 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '' }, body: html, signal: AbortSignal.timeout(90000),
    });
  } catch { throw new Ablehnung('Der Druckdienst des Bauportals antwortet nicht'); }
  if (!r.ok) throw new Ablehnung(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Der Druckdienst meldet Fehler ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Vermerk am Objekt, dass ein PDF entstanden ist („Datei · Zeitpunkt“) – ein Befehl wie jede Änderung. */
/** Vermerk am Ausgedruckten (Ausdruck mit „vermerk“, z. B. der Vertrag): gedruckt, abgelegt oder per Mail – als Befehl; sonst null. */
export function vermerkBefehl(register: Modulregister, ausdruckId: string, objektId: string, text: string) {
  const a = register.ausdrucke.find((x) => x.id === ausdruckId);
  if (!a?.vermerk) return null;
  const zeit = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return { id: randomUUID(), objekt: a.objekt, art: 'aendern' as const, objektId, werte: { [a.vermerk]: `${text} · ${zeit}` } };
}
async function vermerken(db: Db, register: Modulregister, wer: Benutzer, ausdruckId: string, objektId: string, name: string, abgelegt: boolean): Promise<void> {
  const b = vermerkBefehl(register, ausdruckId, objektId, `${name}${abgelegt ? ' · im Projektordner' : ''}`);
  if (b) await befehlAusfuehren(db, register, wer, b);
}

/** Weggelassene Teile aus der Anfrage (Titel der Teile des Ausdrucks). */
const ohneAus = (b: { ohne?: unknown }) => (Array.isArray(b.ohne) ? b.ohne.map(String).slice(0, 30) : []);

export function druckRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  app.post('/api/druck/pdf', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { ausdruck?: string; objekt?: string; ids?: unknown; filter?: unknown; ohne?: unknown; skizze?: unknown; erzeugen?: unknown; karte?: unknown; pdfa?: unknown };
    if (Array.isArray(b.ids)) {   // Verzeichnis: viele Einträge als Liste – sonst mehrere Einträge nacheinander in einem PDF
      const ids = b.ids.map(String).filter((x) => KENNUNG.test(x)).slice(0, 10000);
      if (!ids.length) throw new Ablehnung('Was gedruckt werden soll, fehlt');
      if (!e.register.ausdrucke.find((x) => x.id === b.ausdruck)?.verzeichnis) {
        if (ids.length > 200) throw new Ablehnung('Höchstens 200 Einträge auf einmal');
        const v = await seitenBauen(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), ids, ohneAus(b));
        return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(v.name)}`).send(await pdfAus(v.html));
      }
      const v = await verzeichnisBauen(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), ids, String(b.filter ?? ''));
      const pdf = await pdfAus(v.html);
      return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(v.name)}`).send(pdf);
    }
    const frei = !b.objekt && e.register.ausdrucke.find((x) => x.id === b.ausdruck)?.frei;   // ohne Eintrag (Karte einer Anschrift)
    if (!frei && !KENNUNG.test(b.objekt ?? '')) throw new Ablehnung('Was gedruckt werden soll, fehlt');
    const seite = await seiteBauen(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), String(b.objekt ?? ''), ohneAus(b), b.skizze === true, kartenAuftragLesen(b.karte)), name = seite.name;
    const pdf = await pdfVon(seite);
    if (b.pdfa === true) {   // zum Unterschreiben bei sign-me (nimmt nur PDF/A): der ganze Ausdruck, nichts abgelegt oder vermerkt
      if (!e.register.ausdrucke.find((x) => x.id === b.ausdruck)?.signieren) throw new Ablehnung('Dieser Ausdruck wird nicht elektronisch unterschrieben');
      const r = await dienst('/pdf/pdfa', { inhalt: pdf.toString('base64'), titel: name.replace(/\.pdf$/i, '') }, 300000);
      return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name.replace(/\.pdf$/i, ' (PDF-A).pdf'))}`)
        .send(Buffer.from(await r.arrayBuffer()));
    }
    // abgelegt wird nur, was man wirklich erzeugt (Drucken, PDF) – nicht die Vorschau
    const abgelegt = b.erzeugen === true && await beimErzeugen(req.benutzer!, String(b.ausdruck ?? ''), String(b.objekt ?? ''), seite, pdf, !(Array.isArray(b.ohne) && b.ohne.length) && b.skizze !== true);
    if (!abgelegt && !frei) await vermerken(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), b.objekt!, name, false);
    e.nachBefehlen();
    if (abgelegt) reply.header('x-abgelegt', '1');
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(pdf);
  });

  /** Das fertige PDF einer Seite in den Projektordner legen (mit Kennwort, wenn der Ausdruck eins hat), Vermerk am Objekt. */
  const seiteAblegen = async (wer: Benutzer, ausdruckId: string, objekt: string, s: Awaited<ReturnType<typeof seiteBauen>>, pdf: Buffer) => {
    const a = e.register.ausdrucke.find((x) => x.id === ausdruckId);
    const kw = a?.kennwort ? await geheimnisLesen(e.db, kennwortName(a.kennwort)) : null;
    const daten = kw ? Buffer.from(await (await dienst('/pdf/kennwort', { inhalt: pdf.toString('base64'), kennwort: kw }, 120000)).arrayBuffer()) : pdf;
    const wo = await ablegen(e.db, { umgebung: e.umgebung, projekt: s.projekt!, projektdaten: s.projektdaten, unterordner: s.ordner, name: s.name, daten, ersetzen: !!a?.ersetzen });
    await e.db.query('insert into kern_abgelegt (ausdruck, objekt_id, stand) values ($1, $2, $3) on conflict (ausdruck, objekt_id) do update set stand = excluded.stand, zeit = now()',
      [ausdruckId, objekt, createHash('sha256').update(s.html).digest('base64')]);
    await vermerken(e.db, e.register, wer, ausdruckId, objekt, `${s.name}${s.unterschrieben ? ' · unterschrieben' : ''}`, true);
    // mit dem Eintrag verknüpfen (Wunsch 04.12.2026): das PDF steht als Dokument an seiner Karte (Rechnung, Vorgang, Bericht …) und im Verlauf des Projekts
    await befehlAusfuehren(e.db, e.register, wer, { id: randomUUID(), objekt: 'dokument', art: 'anlegen', objektId: randomUUID(),
      werte: { projekt: s.projekt!, name: wo.pfad.split('/').pop() ?? s.name, art: a?.titel ?? 'PDF', eingang: heuteBerlin(), ort: 'ablage', pfad: wo.pfad, groesse: daten.length, bezug_objekt: a?.objekt ?? null, bezug: objekt } })
      .catch((err) => console.error('Dokument zum PDF:', err));
    return { pfad: wo.pfad, ...(kw ? { kennwort: true } : {}) };
  };
  /** Beim Erzeugen ablegen (Ausdruck mit „beimErzeugen“): nur der ganze Ausdruck, nur wenn er sich seit dem letzten Ablegen geändert hat, nie auf dem
   *  Testserver – ein Fehler beim Ablegen hält das PDF nicht auf (es steht im Protokoll des Servers). */
  const beimErzeugen = async (wer: Benutzer, ausdruckId: string, objekt: string, s: Awaited<ReturnType<typeof seiteBauen>>, pdf: Buffer, ganz: boolean): Promise<boolean> => {
    const a = e.register.ausdrucke.find((x) => x.id === ausdruckId);
    if (!a?.beimErzeugen || !a.rolle || !ganz || !s.projekt || await ablageHindernis(e.db, e.umgebung, s.projektdaten)) return false;
    const alt = (await e.db.query('select stand from kern_abgelegt where ausdruck = $1 and objekt_id = $2', [ausdruckId, objekt])).rows[0]?.stand as string | undefined;
    if (alt === createHash('sha256').update(s.html).digest('base64')) return false;
    try { await seiteAblegen(wer, ausdruckId, objekt, s, pdf); return true; } catch (err) { console.error('Ablegen beim Erzeugen:', err); return false; }
  };

  // Das PDF in den Projektordner legen – als neue Datei; nur Ausdrucke mit „ersetzen“ (GEPRÜFT) ersetzen eine ältere Fassung
  // Wohin das PDF käme (Regel 10.12.2026: vor dem Speichern zeigen, änderbar) – Projekt, Ordner im Projektordner, Dateiname
  app.post('/api/druck/ablageziel', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { ausdruck?: string; objekt?: string };
    if (!KENNUNG.test(b.objekt ?? '')) throw new Ablehnung('Was gedruckt werden soll, fehlt');
    const s = await seiteBauen(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), String(b.objekt ?? ''));
    if (!s.projekt) throw new Ablehnung('Dieser Ausdruck gehört zu keinem Projekt');
    // der Ordner, wie es ihn im Projekt schon gibt (dieselbe Abbildung wie beim Speichern) – sonst zeigte das Fenster einen neuen daneben
    return { projekt: s.projekt, ordner: await vorhandenerUnterordner(e.db, s.projektdaten, s.ordner ?? ''), name: s.name };
  });
  app.post('/api/druck/ablegen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { ausdruck?: string; objekt?: string; ohne?: unknown; skizze?: unknown; karte?: unknown; ordner?: unknown };
    if (!KENNUNG.test(b.objekt ?? '')) throw new Ablehnung('Was gedruckt werden soll, fehlt');
    const s = await seiteBauen(e.db, e.register, req.benutzer!, String(b.ausdruck ?? ''), String(b.objekt ?? ''), ohneAus(b), b.skizze === true, kartenAuftragLesen(b.karte));
    if (!s.projekt) throw new Ablehnung('Dieser Ausdruck gehört zu keinem Projekt');
    // der vor dem Speichern gewählte Ordner (relativ zum Projektordner) – nie nach oben hinaus
    if (typeof b.ordner === 'string') {
      const o = b.ordner.trim().replace(/^\/+|\/+$/g, '');
      if (o.length > 300 || o.includes('\\') || o.split('/').some((t) => t === '..' || t === '.')) throw new Ablehnung('Dieser Ordner geht nicht');
      s.ordner = o;
    }
    const hindernis = await ablageHindernis(e.db, e.umgebung, s.projektdaten);
    if (hindernis) throw new Ablehnung(hindernis);
    const r = await seiteAblegen(req.benutzer!, String(b.ausdruck ?? ''), b.objekt!, s, await pdfVon(s));
    e.nachBefehlen();
    return r;
  });

  // Elektronisch unterschrieben zurück (sign-me, wie bisher bei Rügen): geprüft gegen das Schreiben, wie es jetzt ist (Text unverändert),
  // abgelegt neben dem PDF des Ausdrucks und an seinem Eintrag; der Vermerk sagt „elektronisch unterschrieben“. Verschickt wird danach per Mail.
  app.post('/api/druck/unterschrieben', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req) => {
    const b = (req.body ?? {}) as { ausdruck?: string; objekt?: string; inhalt?: string };
    const a = e.register.ausdrucke.find((x) => x.id === b.ausdruck);
    if (!a?.signieren) throw new Ablehnung('Dieser Ausdruck wird nicht elektronisch unterschrieben');
    if (!KENNUNG.test(b.objekt ?? '')) throw new Ablehnung('Was unterschrieben wurde, fehlt');
    const s = await seiteBauen(e.db, e.register, req.benutzer!, a.id, b.objekt!);
    if (!s.projekt) throw new Ablehnung('Dieser Ausdruck gehört zu keinem Projekt');
    const name = s.name.replace(/\.pdf$/i, '') + ' (signiert).pdf';
    const r = await unterschriebenAblegen(e, req.benutzer!, { projekt: s.projekt, art: `${a.titel} (elektronisch unterschrieben)`, name, unterordner: s.ordner,
      daten: Buffer.from(String(b.inhalt ?? ''), 'base64'), bezugObjekt: a.objekt, bezug: b.objekt!, original: await pdfVon(s) });
    await vermerken(e.db, e.register, req.benutzer!, a.id, b.objekt!, `${name} · elektronisch unterschrieben`, true);
    e.nachBefehlen();
    return r;
  });

  // Kennwort der PDFs im Projektordner (Stellschraube „kennwort“ am Ausdruck): ob gesetzt; setzen und entfernen darf, wer die Einstellungen
  // der App ändern darf. Das Kennwort selbst geht nie zurück an die Oberfläche.
  const kennwortZiel = async (req: FastifyRequest, schreiben: boolean) => {
    const obj = String(((req.method === 'GET' ? req.query : req.body) as { objekt?: unknown } | null)?.objekt ?? '');
    if (!e.register.ausdrucke.some((x) => x.kennwort === obj)) throw new Ablehnung('Für diese Einstellungen gibt es kein Kennwort');
    if (!(await darf(e.db, req.benutzer!, obj, schreiben ? 'schreiben' : 'lesen'))) throw new Ablehnung('Das darfst du nicht');
    return obj;
  };
  app.get('/api/druck/kennwort', { preHandler: e.nurAngemeldet }, async (req) => ({ gesetzt: (await geheimnisLesen(e.db, kennwortName(await kennwortZiel(req, false)))) !== null }));
  app.post('/api/druck/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    const obj = await kennwortZiel(req, true), b = req.body as { kennwort?: unknown; entfernen?: unknown };
    if (b.entfernen === true) { await geheimnisLoeschen(e.db, kennwortName(obj)); return { gesetzt: false }; }
    const k = typeof b.kennwort === 'string' ? b.kennwort : '';
    if (k.length < 8) throw new Eingabefehler({ kennwort: 'Mindestens 8 Zeichen' });
    await geheimnisSetzen(e.db, kennwortName(obj), k);
    return { gesetzt: true };
  });
}
const kennwortName = (objekt: string) => `pdfkennwort.${objekt}`;
