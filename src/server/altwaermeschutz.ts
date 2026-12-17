// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026, nachgeholt 17.12.2026): Wärmeschutz – je alter Nachweis eine
// Version des Bereichs Wärmeschutz mit Grundlagen und Bauteilen. Die Schichten eines Bauteils standen bisher am Nachweis; hier gehören sie
// zu einem Aufbau des Gebäudemodells (Entscheidung 03.12.2026) – er entsteht in der gültigen Version des Modells (ohne eine: eine neue
// „Aus dem Wärmeschutz übernommen“). Reihenfolge: bisher innen → außen, am Aufbau wie im Plan (außen → innen, Decken oben → unten).
// Dazu der Bauteilkatalog des Büros und die eigenen Baustoffe (die eingebauten bringt der Katalog mit derselben Kennung „bs-…“).
// Gelesen wird nur das Datenformat der alten Tabellen – kein Code. Kennungen „altdb:wsnachweis:12“ …: wiederholbar, von Hand Geändertes bleibt.
import type { Werte } from '../kern/modell';
import { jsonAus, textVon } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen, altWert, altZahl } from './altdb';
import { nachschlagen } from './altava';
import { AUFBAU_ART, OBEN_INNEN, TYPEN, massnahmen, ohneSchichten } from '../module/waermeschutz/regeln';
import { baustoffKennung } from '../module/waermeschutz/muster';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const zahl = altZahl;

altBereich({ id: 'waermeschutz', titel: 'Wärmeschutz (Nachweise als Versionen, Bauteile mit Aufbau im Gebäudemodell, Bauteilkatalog, eigene Baustoffe)',
  tabellen: ['ws_nachweis', 'ws_katalog'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alle = async (t: string, sql = `select * from ${t} order by id`) => (da.has(t) ? await lesen<Alt>(sql) : []);

  // eigene Baustoffe des Büros (die eingebauten kommen über den Katalog, Kennung wie bisher der Schlüssel mit „bs-“)
  const bm = register.modell('baustoff')!, eigene: Eintrag[] = [];
  for (const x of await alle('ws_baustoff', "select * from ws_baustoff where herkunft = 'eigen' order by id")) {
    const w: Werte = {};
    for (const [f, v] of [['name', x.name], ['kategorie', x.kat], ['hersteller', x.hersteller], ['lambda', x.lambda], ['rho', x.rho], ['mu', x.mu], ['c', x.c], ['sd', x.sd],
      ['holz', x.holz], ['farbe', x.farbe], ['quelle', x.quelle], ['stand', x.stand], ['url', x.url], ['hinweis', x.hinweis]] as const) {
      const fe = bm.felder.find((y) => y.name === f); const p = fe ? altWert(fe, v) : undefined; if (p !== undefined) w[f] = p;
    }
    if (x.art === 'luft') w.luft = true; if (x.art === 'belueftet') w.belueftet = true;
    if (!textVon(w.name)) continue;
    eigene.push({ kennung: baustoffKennung(textVon(x.schluessel)), werte: w });   // dieselbe Kennung wie im Katalog: einmal je Baustoff
  }
  await a.abgleichen('baustoff', eigene, () => false);   // nichts entfällt – Baustoffe hängen an Aufbauten
  const stoffe = new Map((await c.query('select id, kennung, name from o_baustoff where not geloescht')).rows.map((r: { id: string; kennung: string; name: string }) => [String(r.kennung), { id: String(r.id), name: String(r.name) }]));
  const stoff = (m: unknown) => { const k = textVon(m); if (!k || k === 'eigen') return null; const bk = baustoffKennung(k); return a.ort.baustoff?.get(bk) ?? stoffe.get(bk)?.id ?? null; };
  const stoffName = (m: unknown) => { const bk = baustoffKennung(textVon(m)); return stoffe.get(bk)?.name ?? textVon(eigene.find((e) => e.kennung === bk)?.werte && (eigene.find((e) => e.kennung === bk)!.werte as Werte).name); };
  /** Schichten bisher (innen → außen) als Werte einer aufbau_schicht in der Reihenfolge am Aufbau */
  const schichten = (typ: string, L: unknown): Werte[] => {
    const l = (Array.isArray(L) ? L : []).filter((s): s is Alt => !!s && typeof s === 'object');
    return (OBEN_INNEN.includes(typ) ? l : [...l].reverse()).map((s, i) => ({ material: textVon(s.name) || stoffName(s.m) || textVon(s.m) || 'Schicht', dicke: zahl(s.d) ?? 0,
      baustoff: stoff(s.m), lambda: zahl(s.lam), mu: zahl(s.mu), sd: zahl(s.sd), reihe: i + 1,
      ...(s.m2 ? { gefach_baustoff: stoff(s.m2), gefach_breite: zahl(s.breite), gefach_abstand: zahl(s.abstand), gefach_flucht: s.gl === 'flucht' } : {}) }));
  };

  // die gültige Version des Gebäudemodells je Projekt – fehlt sie, entsteht eine
  // (die aus einer früheren Übernahme angelegte bleibt ein Eintrag dieser Übernahme – sonst entfiele sie beim nächsten Lauf)
  const gm = new Map((await c.query("select projekt, id from o_version where bereich = 'gebaeudemodell' and gueltig and not geloescht and kennung not like 'altdb:wsgm:%'")).rows.map((r: { projekt: string; id: string }) => [String(r.projekt), String(r.id)]));
  const versionen: Eintrag[] = [], nachweise: Eintrag[] = [], aufbauten: Eintrag[] = [], lagen: Eintrag[] = [], bauteile: Eintrag[] = [];
  const nm = register.modell('ws_nachweis')!, typen = new Set(TYPEN.map((t) => t.wert));
  let ohneProjekt = 0;
  for (const x of await alle('ws_nachweis', 'select * from ws_nachweis order by project_id, id')) {
    const projekt = n.projekt(x.project_id); if (!projekt) { ohneProjekt++; continue; }
    if (!gm.has(projekt) && !versionen.some((v) => v.kennung === `altdb:wsgm:${projekt}`))
      versionen.push({ kennung: `altdb:wsgm:${projekt}`, werte: { projekt, bereich: 'gebaeudemodell', name: 'Aus dem Wärmeschutz übernommen', notiz: '' } });
    const modell = () => gm.get(projekt) ?? a.ort.version!.get(`altdb:wsgm:${projekt}`)!;
    versionen.push({ kennung: `altdb:wsversion:${x.id}`, werte: { projekt, bereich: 'waermeschutz', name: textVon(x.name) || 'Wärmeschutznachweis', notiz: '' } });   // welche gilt, regelt das Bauportal
    const version = () => a.ort.version!.get(`altdb:wsversion:${x.id}`)!;
    const d = jsonAus<Alt>(x.data, {}), g = jsonAus<Alt>(d.grundlagen, {}), w: Werte = {};
    for (const f of nm.felder) if (!['projekt', 'version', 'kennung', 'notiz'].includes(f.name) && f.name in g) { const p = altWert(f, g[f.name]); if (p !== undefined) w[f.name] = p; }
    const notiz = [textVon(g.notiz), textVon(g.pruef_notiz)].filter(Boolean).join('\n');
    nachweise.push({ kennung: `altdb:wsnachweis:${x.id}`, werte: () => ({ ...w, notiz, projekt, version: version() }) });
    (Array.isArray(d.bauteile) ? d.bauteile as Alt[] : []).forEach((b, i) => {
      const typ = typen.has(textVon(b.typ)) ? textVon(b.typ) : 'wand', bk = `${x.id}:${textVon(b.id) || i}`, name = textVon(b.name) || TYPEN.find((t) => t.wert === typ)!.titel;
      const L = ohneSchichten(typ) ? [] : schichten(typ, b.schichten);
      if (L.length) {
        aufbauten.push({ kennung: `altdb:wsaufbau:${bk}`, werte: () => ({ projekt, version: modell(), name, art: AUFBAU_ART[typ] ?? '' }) });
        L.forEach((s, j) => lagen.push({ kennung: `altdb:wsschicht:${bk}:${j}`, werte: () => ({ ...s, projekt, version: modell(), aufbau: a.ort.aufbau!.get(`altdb:wsaufbau:${bk}`)! }) }));
      }
      const massnahme = massnahmen(typ).some((m) => m.nr === textVon(b.massnahme)) ? textVon(b.massnahme) : '';
      bauteile.push({ kennung: `altdb:wsbauteil:${bk}`, werte: () => ({ projekt, version: version(), kurz: textVon(b.kurz), name, typ, massnahme, zone: ['19', '12'].includes(textVon(b.zone)) ? textVon(b.zone) : '',
        flaeche: zahl(b.flaeche), uw: zahl(b.uw), einordnung: textVon(b.einordnung), notiz: textVon(b.notiz), aufbau: L.length ? a.ort.aufbau!.get(`altdb:wsaufbau:${bk}`) ?? null : null }) });
    });
  }
  await a.abgleichen('version', versionen, (k) => k.startsWith('altdb:wsversion:') || k.startsWith('altdb:wsgm:'));
  await a.abgleichen('ws_nachweis', nachweise, (k) => k.startsWith('altdb:wsnachweis:'));
  await a.abgleichen('aufbau', aufbauten, (k) => k.startsWith('altdb:wsaufbau:'));
  await a.abgleichen('aufbau_schicht', lagen, (k) => k.startsWith('altdb:wsschicht:'));
  await a.abgleichen('ws_bauteil', bauteile, (k) => k.startsWith('altdb:wsbauteil:'));

  // Bauteilkatalog des Büros: Schichten als Liste in der Reihenfolge am Aufbau (wie „In den Bauteilkatalog …“)
  const katalog: Eintrag[] = (await alle('ws_katalog')).map((x) => {
    const typ = typen.has(textVon(x.typ)) ? textVon(x.typ) : 'wand';
    const L = schichten(typ, jsonAus<unknown>(x.schichten, [])).map((s) => Object.fromEntries(Object.entries(s).filter(([k, v]) => k !== 'reihe' && v != null && v !== '')));
    return { kennung: `altdb:wskatalog:${x.id}`, werte: { name: textVon(x.name) || 'Aufbau', typ, herkunft: 'altes Bauportal', schichten: JSON.stringify(L) } };
  });
  await a.abgleichen('ws_katalog', katalog, (k) => k.startsWith('altdb:wskatalog:'));

  const hinweise = ['Die Schichten der Bauteile stehen jetzt an Aufbauten des Gebäudemodells (gültige Version, sonst „Aus dem Wärmeschutz übernommen“).'];
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Nachweise gehören zu Projekten, die hier (noch) nicht übernommen sind – erst Adressen und Projekte übernehmen, dann noch einmal.`);
  return { je: a.je, liste: a.liste, hinweise };
} });
