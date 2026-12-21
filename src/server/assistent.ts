// Assistent fürs Gebäudemodell: Die Antworten stehen am Gebäude (von Hand eingetragen, jederzeit änderbar);
// daraus werden Geschosse und Bauteile geschätzt (schaetzung.ts) und über dieselbe Vorschau übernommen wie ein Plan.
// Liegt schon ein Plan (IFC) in der Version, schätzt der Assistent nichts dazu – er trägt nur die Antworten ein.
import { baustoffNachKennung } from './baustoffkennung';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import type { Befehl } from '../kern/befehl';
import { KENNUNG, pruefeWerte, type Werte } from '../kern/modell';
import { schaetzen } from '../module/gebaeudemodell/schaetzung';
import { hausGesamt, type Hausteil } from '../module/gebaeudemodell/hausregeln';
import { aufbauAusVorlage, dachVereinen, type DachTeil } from '../module/gebaeudemodell/baukasten';
import { alsBenutzer, type Db } from './db';
import { Ablehnung } from './protokoll';
import type { Benutzer } from './anmeldung';
import { KEIN_KG_KATALOG, kostengruppen } from './gebaeudemodell';
import { kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import { ebeneVon, type RaumAngabe } from '../module/gebaeudemodell/wohnflaeche';
import { raumart } from '../module/gebaeudemodell/raumbuch';
import { ASSISTENT, abgleicher, merken, versionPruefen, type Vorschau, type Zahl } from './uebernahme';

/** Vorlagen des Bauteil-Baukastens (Katalog am Server für alle – gelesen mit der Verbindung des Servers, nicht als Benutzer:in). */
export async function vorlagenLesen(db: Db): Promise<Map<string, Werte>> {
  return new Map((await db.query("select werte from kern_nachschlag where name = 'bauteilvorlage'")).rows.map((r: { werte: Werte }) => [String(r.werte.code), r.werte]));
}

/** gebaeude = Kennung eines vorhandenen Gebäudes, sonst entsteht ein neues. */
export async function planeSchaetzung(db: Db, register: Modulregister, wer: Benutzer, projekt: string, version: string, gebaeude: string | null, antworten: Record<string, unknown>, raeume: RaumAngabe[] = []): Promise<{ je: Record<string, Zahl>; hinweise: string[]; liste: Befehl[]; gebaeude: string }> {
  const m = register.modell('gebaeude')!;
  const { projekt: _p, version: _v, kennung: _k, ...roh } = antworten;
  const werte = pruefeWerte(m, roh, false);
  const katalog = await vorlagenLesen(db);
  return alsBenutzer(db, wer, async (c) => {
    await versionPruefen(c, projekt, version);
    const alt = gebaeude ? (await c.query('select * from o_gebaeude where id = $1 and version = $2 and not geloescht', [gebaeude, version])).rows[0] : undefined;
    if (gebaeude && !alt) throw new Ablehnung('Das Gebäude gibt es nicht (mehr)');
    const id = gebaeude ?? randomUUID();
    // Zahlen kommen aus der Datenbank als Text – für die Rechnung wieder Zahlen
    const bisher = Object.fromEntries(m.felder.map((f) => [f.name, f.art === 'zahl' && alt?.[f.name] != null ? Number(alt[f.name]) : (alt?.[f.name] ?? null)]));
    // Ohne Größe keine Schätzung: dann nur das Gebäude mit den Angaben (ersetzt seit 20.12.2026 „Von Hand anlegen“) – Geschosse, Räume, Bauteile trägt man selbst ein
    const geschaetzt = schaetzen({ ...bisher, ...werte });
    const s = 'fehlt' in geschaetzt ? null : geschaetzt;

    // Die Antworten selbst: von Hand gegeben, also ohne Marke. Nur die geschätzte Brutto-Grundfläche ist „geschätzt“.
    const vorweg: Befehl[] = [];
    const bgfGeschaetzt = !!s && !(typeof werte.bgf === 'number' && werte.bgf > 0) && (!alt || alt.bgf === null || alt._stand?.bgf?.herkunft === 'geschaetzt');
    const { bgf: _b, ...ohneBgf } = werte;
    const eigene = bgfGeschaetzt ? ohneBgf : werte;
    if (!alt) vorweg.push({ id: randomUUID(), objekt: 'gebaeude', art: 'anlegen', objektId: id, werte: { projekt, version, ...eigene, name: werte.name || 'Gebäude' } });
    else {
      const neu = Object.fromEntries(Object.entries(eigene).filter(([k, w]) => (alt[k] ?? null) !== w && !(typeof w === 'number' && Number(alt[k]) === w)));
      if (Object.keys(neu).length) vorweg.push({ id: randomUUID(), objekt: 'gebaeude', art: 'aendern', objektId: id, werte: neu });
    }
    if (s && bgfGeschaetzt && Number(alt?.bgf) !== s.bgf) vorweg.push({ id: randomUUID(), objekt: 'gebaeude', art: 'aendern', objektId: id, werte: { bgf: s.bgf }, herkunft: 'geschaetzt' });

    // Anbau oder Aufstockung als Maßnahme: dafür gleich einen Gebäudeteil (20.12.2026, statt der früheren Frage „Erweiterung“) – nur wenn es ihn noch nicht gibt
    const massnahmen = String({ ...bisher, ...werte }.massnahme ?? '').split(/[,\s]+/);
    const teile = alt ? (await c.query('select lage, reihe from o_gebaeudeteil where gebaeude = $1 and not geloescht', [id])).rows as { lage: string; reihe: number | null }[] : [];
    let reihe = Math.max(0, ...teile.map((t) => Number(t.reihe) || 0));
    let teileNeu = 0;
    // der Anbau trägt seine eigenen Angaben (21.12.2026) – leer heißt am Gebäudeteil „wie das Hauptgebäude“
    const aw = { ...bisher, ...werte } as Werte;
    const nurDa = (l: [string, unknown][]) => Object.fromEntries(l.filter(([, w]) => w != null && w !== ''));
    const anbauWerte = nurDa([['wohnflaeche', aw.anbau_flaeche], ['geschosszahl', aw.anbau_geschosse], ['keller', aw.anbau_keller], ['dachform', aw.anbau_dachform]]);
    const aufstockungWerte = nurDa([['wohnflaeche', aw.aufstockung_flaeche], ['geschosszahl', aw.aufstockung_geschosse], ['tragwerk', aw.aufstockung_bauweise], ['dachform', aw.aufstockung_dachform], ['keller', 'ohne']]);
    for (const [lage, name] of [['anbau', 'Anbau'], ['aufstockung', 'Aufstockung']] as const) {
      if (!massnahmen.includes(lage) || teile.some((t) => t.lage === lage)) continue;
      vorweg.push({ id: randomUUID(), objekt: 'gebaeudeteil', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version, gebaeude: id, name, lage, reihe: ++reihe, ...(lage === 'anbau' ? anbauWerte : aufstockungWerte) } });
      teileNeu++;
    }

    const { liste, je, ort, abgleichen } = abgleicher(c, register, { projekt, version }, 'geschaetzt', ['geschaetzt']);
    const vor = `${ASSISTENT}${id}:`;
    const meins = (k: string) => k.startsWith(vor);
    const ausPlan = (await c.query(`select count(*)::int as n from o_bauteil where version = $1 and not geloescht and kennung <> '' and kennung not like $2`, [version, `${ASSISTENT}%`])).rows[0].n as number;
    const hinweise: string[] = [];
    if (!s) hinweise.push(`${(geschaetzt as { fehlt: string }).fehlt} Ohne sie legt der Assistent nur das Gebäude mit deinen Angaben an – Geschosse, Räume und Bauteile trägst du selbst ein oder gibst die Größe später an.`);
    else if (ausPlan) {
      // Was früher geschätzt wurde, hat der Plan schon ersetzt; hier bleibt nur aufzuräumen, falls etwas übrig ist.
      await abgleichen('bauteil', [], meins);
      await abgleichen('aufbau', [], meins);
      hinweise.push(`In dieser Version liegen schon ${ausPlan} Bauteile aus einem Plan. Der Assistent trägt deshalb nur die Angaben zum Gebäude ein und schätzt keine Bauteile dazu.`);
    } else {
      // Vorhaben gesamt (21.12.2026): Bestand ohne Kosten, Anbau als eigener Teil, Kosten je Wohnung
      const gesamt = hausGesamt(s, { ...bisher, ...werte }), h = gesamt.h, sg = gesamt.s;
      const bestand = new Set(h.bestand);
      await abgleichen('geschoss', sg.geschosse.map((g) => ({ kennung: vor + g.schluessel, werte: { name: g.name, ebene: g.ebene, hoehe: g.hoehe, flaeche: g.flaeche, gebaeude: id } })), meins);
      // Räume (Schritt „Räume“, 21.12.2026: eingetippt oder aus der Wohnflächenberechnung) – im Geschoss gleicher Ebene, sonst im nächstgelegenen;
      // nur wenn welche angegeben sind (sonst bleiben die Räume, wie sie sind). Ohne Raumbuch-Aufbauten: Böden und Wände rechnen die Hausregeln.
      if (raeume.length && sg.geschosse.length) {
        const oben = Math.max(...sg.geschosse.map((g) => g.ebene));
        const geschossFuer = (name: string) => { const e = ebeneVon(name, oben) ?? 0; return [...sg.geschosse].sort((a, b) => Math.abs(a.ebene - e) - Math.abs(b.ebene - e))[0]!; };
        await abgleichen('raum', raeume.map((r, i) => ({ kennung: `${vor}raum:${i + 1}`, werte: () => ({ name: r.name, nutzung: raumart(r.name), flaeche: r.flaeche,
          geschoss: ort.geschoss!.get(vor + geschossFuer(r.geschoss).schluessel)! } as Werte) })), meins);
        hinweise.push(`${raeume.length} ${raeume.length === 1 ? 'Raum' : 'Räume'} mit Fläche – das Raumbuch (Boden, Wand, Decke je Raum) lässt sich danach in den Räumen füllen.`);
      }
      // Hausregeln (20.12.2026): jedes Bauteil bekommt seine Vorlage aus dem Baukasten (Schichten mit Positionen → Preis), dazu der Rest
      // des Hauses (Baugrube, Ausbau, Treppen, Gerüst, Technik …). Ohne Baukasten im Katalog wie bisher: Aufbau nur mit Beschreibung.
      const aufbauten = new Map<string, { kennung: string; werte: Werte; schichten: Werte[] }>();
      const bsId = await baustoffNachKennung(c);
      const ausBaukasten = (code: string, art: string, regel?: Hausteil['wahl'], davor?: Hausteil['davor']) => {
        const v = katalog.get(code);
        if (!v) return null;
        const a = aufbauAusVorlage(v, art, regel, bsId, davor), kennung = `${vor}vorlage:${a.schluessel}`;
        if (!aufbauten.has(kennung)) aufbauten.set(kennung, { kennung, werte: a.werte, schichten: a.schichten });
        return kennung;
      };
      const beschreibung = (b: { art: string; aufbau: string }) => {
        const kennung = `${vor}aufbau:${b.art}:${b.aufbau}`;
        if (!aufbauten.has(kennung)) aufbauten.set(kennung, { kennung, werte: { name: b.aufbau, art: b.art }, schichten: [] });
        return kennung;
      };
      const vonBauteil = new Map(sg.bauteile.map((b) => [b.schluessel, (h.vorlagen[b.schluessel] && ausBaukasten(h.vorlagen[b.schluessel]!, b.art)) || (b.aufbau ? beschreibung(b) : null)]));
      const vonTeil = new Map(h.teile.map((t) => [t.schluessel, t.vorlage ? ausBaukasten(t.vorlage, t.art, t.wahl, t.davor) : null]));
      // Dach als ein Aufbau (21.12.2026): Tragwerk mit Bekleidung innen, Dämmung, Abdichtung bzw. Deckung – Kosten bleiben an ihren Bauteilen
      const DACH: Record<string, DachTeil['lage']> = { 'haus:dachschraege': 'innen', 'haus:dachdaemmung': 'aussen', 'haus:dachabdichtung': 'aussen', 'haus:dachdeckung': 'aussen' };
      for (const b of sg.bauteile.filter((x) => x.art === 'dach' && !bestand.has(x.schluessel))) {
        const k = vonBauteil.get(b.schluessel), trag = k ? aufbauten.get(k) : undefined;
        if (!k || !trag || !trag.schichten.length) continue;
        const dazu = h.teile.filter((t) => DACH[t.schluessel]).flatMap((t) => { const a = aufbauten.get(vonTeil.get(t.schluessel) ?? ''); return a ? [{ lage: DACH[t.schluessel]!, titel: t.name, schichten: a.schichten }] : []; });
        if (!dazu.length) continue;
        const v = dachVereinen(trag, dazu, bsId('bs-holz_nadel')), kennung = `${k}+dach`;
        aufbauten.set(kennung, { kennung, werte: v.werte, schichten: v.schichten });
        vonBauteil.set(b.schluessel, kennung);
        if (![...vonBauteil.values(), ...vonTeil.values()].includes(k)) aufbauten.delete(k);
      }
      const fehlen = [...new Set([...Object.values(h.vorlagen), ...h.teile.map((t) => t.vorlage)].filter((x) => x && !katalog.has(x)))];
      await abgleichen('aufbau', [...aufbauten.values()].map((a) => ({ kennung: a.kennung, werte: a.werte })), meins);
      // Schichten, die jemand am Aufbau geändert hat (Aus dem Baukasten …, KI: Vorlagen zuordnen, von Hand), bleiben, wie sie sind:
      // ein Aufbau mit fremden Schichten bekommt keine geschätzten dazu (Fehler 21.12.2026 – aus 3 Schichten wurden beim nächsten
      // Durchlauf 6 oder 7: die Vorlage hatte die geschätzten ersetzt, der Assistent legte sie wieder an)
      const geaendert = new Set((await c.query(`select distinct aufbau from o_aufbau_schicht where version = $1 and not geloescht and coalesce(kennung, '') not like $2`,
        [version, `${vor}%`])).rows.map((r: { aufbau: string }) => String(r.aufbau)));
      const eigen = [...aufbauten.values()].filter((a) => !geaendert.has(ort.aufbau!.get(a.kennung)!));
      const fremd = [...aufbauten.values()].filter((a) => geaendert.has(ort.aufbau!.get(a.kennung)!)).map((a) => `${a.kennung}:`);
      await abgleichen('aufbau_schicht', eigen.flatMap((a) => a.schichten.map((w, i) => ({ kennung: `${a.kennung}:${i + 1}`, werte: () => ({ ...w, aufbau: ort.aufbau!.get(a.kennung)! } as Werte) }))),
        (k) => meins(k) && !fremd.some((f) => k.startsWith(f)));
      const kg = await kostengruppen(c);
      const aufbauVon = (k: string | null | undefined) => (k && ort.aufbau!.get(k)) || null;
      await abgleichen('bauteil', [
        ...sg.bauteile.map((b) => ({ kennung: vor + b.schluessel, werte: () => ({
          name: b.name, zustand: bestand.has(b.schluessel) ? 'bestand' : '', zuschlag: h.zuschlag[b.schluessel] ?? null, art: b.art, lage: b.lage, menge: b.menge, einheit: b.einheit, aufbau: aufbauVon(vonBauteil.get(b.schluessel)),
          kostengruppe: kg.get(h.vorlagen[b.schluessel]?.slice(0, 3) ?? kostengruppeNummer(b.art, b.lage, '') ?? '') ?? kg.get(kostengruppeNummer(b.art, b.lage, '') ?? '') ?? null,
          geschoss: (b.geschoss && ort.geschoss!.get(vor + b.geschoss)) || null }) })),
        ...h.teile.map((t) => ({ kennung: vor + t.schluessel, werte: () => ({
          name: t.name, zuschlag: h.zuschlag[t.schluessel] ?? null, art: t.art, lage: t.lage, menge: t.menge, einheit: t.einheit, aufbau: aufbauVon(vonTeil.get(t.schluessel)),
          kostengruppe: kg.get(t.kg) ?? null, geschoss: null }) })),
      ], meins);
      if (!katalog.size) hinweise.push('Im Katalog fehlt der Bauteil-Baukasten (Verwaltung → Updates) – die Bauteile haben deshalb noch keine Preise.');
      else if (fehlen.length) hinweise.push(`Im Baukasten fehlen die Vorlagen ${fehlen.join(', ')} – diese Bauteile haben noch keinen Preis.`);
      if (h.teile.length) hinweise.push(`Dazu ${h.teile.length} Bauteile für das ganze Haus (Baugrube, Ausbau, Treppen, Gerüst, Technik …) – Vorlage und Menge nach den Hausregeln.`);
      if (!kg.size) hinweise.push(KEIN_KG_KATALOG);
      const behalten = Object.values(je).reduce((n, z) => n + z.behalten, 0);
      if (behalten) hinweise.push(`${behalten} ${behalten === 1 ? 'Eintrag hat' : 'Einträge haben'} von Hand geänderte Werte. Sie bleiben, wie du sie eingetragen hast.`);
      hinweise.push(...[...s.annahmen, ...h.annahmen].map((a) => `Annahme: ${a}.`));
      hinweise.push('Geschosse und Bauteile tragen die Marke „geschätzt“. Sobald ein Plan (IFC) eingelesen wird, ersetzt er sie.');
    }
    if (teileNeu) hinweise.push(`Für ${teileNeu === 1 ? 'die Erweiterung ist ein Gebäudeteil' : 'Anbau und Aufstockung sind Gebäudeteile'} angelegt – Fläche, Geschosse und Keller trägst du dort ein (leer: wie das Hauptgebäude).`);
    if (teileNeu) je.gebaeudeteil = { neu: teileNeu, geaendert: 0, entfernt: 0, unveraendert: teile.length, behalten: 0 };
    je.gebaeude = { neu: alt ? 0 : 1, geaendert: alt && vorweg.length ? 1 : 0, entfernt: 0, unveraendert: alt && !vorweg.length ? 1 : 0, behalten: 0 };
    const alle = [...vorweg, ...liste];
    if (!alle.length) hinweise.unshift('Das Gebäudemodell passt schon zu diesen Angaben – es gibt nichts zu übernehmen.');
    return { je: { gebaeude: je.gebaeude, ...je }, hinweise, liste: alle, gebaeude: id };
  });
}

export function assistentRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/gebaeudemodell/assistent/vorschau', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    const b = (req.body ?? {}) as { projekt?: string; version?: string; gebaeude?: string | null; antworten?: Werte; raeume?: unknown };
    // Räume: nur Name, Geschoss und Fläche (höchstens 500) – alles andere fällt weg
    const raeume = (Array.isArray(b.raeume) ? b.raeume : []).slice(0, 500).map((r) => r as Record<string, unknown>).map((r) => ({ geschoss: String(r.geschoss ?? '').slice(0, 60), name: String(r.name ?? '').trim().slice(0, 120),
      flaeche: Number(r.flaeche), art: r.art === 'zubehoer' ? 'zubehoer' as const : 'wohn' as const })).filter((r) => r.name && r.flaeche > 0 && r.flaeche < 100000);
    if (!KENNUNG.test(b.projekt ?? '') || !KENNUNG.test(b.version ?? '') || (b.gebaeude && !KENNUNG.test(b.gebaeude))) throw new Ablehnung('Projekt und Version fehlen');
    return merken(req.benutzer!.id, await planeSchaetzung(e.db, e.register, req.benutzer!, b.projekt!, b.version!, b.gebaeude || null, b.antworten ?? {}, raeume));
  });
}
