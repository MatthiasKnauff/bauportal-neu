// Ablage aufräumen (Verwaltung → System, wie im alten Bauportal): den Dateiserver untersuchen – nur lesen, auch auf dem Produktivserver.
// Nur auf Knopfdruck, im Hintergrund, schonend: ein Ordner der ersten Ebene nach dem anderen (Liste vom Dateidienst), kurze Pause
// dazwischen; Prüfsummen nur für Dateien gleicher Größe, 200 je Anfrage. Ausgewertet wird in module/dateien/ablagepruefung.ts.
// Ergebnis und „Kein Problem“ liegen in kern_meta; der Fortschritt im Speicher (die Seite fragt alle 3 s).
// Zeitraum (06.12.2026): 1 Tag · 1 Woche · 1 Monat · 1 Jahr · frei ab Datum · alles – gelesen wird alles, verglichen und gemeldet nur,
// was seit dann geändert oder hineinkopiert wurde.
// Neu nach Mock (07.12.2026): Auswahl mehrerer Projekte, „nur in Ordnern mit Änderungen“, tiefe Suche (Text über den Dateidienst /texte,
// nur geänderte Dateien), Ausführen der Empfehlungen über die Schritte von Pläne & Dateien (server/ablage.ts – Papierkorb statt löschen,
// die Dokumente gehen mit) und „Zurück“; nur Administrator:innen, nie am Testserver. „Kein Problem“ gilt, bis sich etwas am Fund ändert.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { nurAdmin } from './bereich';
import { Ablehnung } from './protokoll';
import type { Db } from './db';
import { dienst, ordnerDesProjekts, sauber, zugang } from './ablage';
import { TEXT_ARTEN, auswerten, gleicheGroesse, haupt, mitzaehlen, seitAus, zeitVon, type Datei, type Ergebnis, type Fund } from '../module/dateien/ablagepruefung';
import type { Schritt, SchritteAusfuehren } from './ablage';
import { zeitBerlin } from '../kern/datum';
import { vorlageFinden } from '../module/projekte/projektordner';
import { ordnerInDerAblage } from './sicherung';
import { jsonAus } from '../kern/werttext';

interface Stand { laeuft: boolean; start: string; prozent: number; text: string; dateien: number; fehler: string; halt: boolean }

const ERGEBNIS = 'ablagepruefung.ergebnis', KEIN_PROJEKT = 'ablagepruefung.keinprojekt', OK = 'ablagepruefung.ok', ERLEDIGT = 'ablagepruefung.erledigt', ZURUECK = 'ablagepruefung.zurueck';
/** Die laufende Suche (Auftrag und wer) – sie überlebt einen Neustart des Servers (Update) und läuft danach von vorn weiter (07.12.2026:
 *  „Ablage aufräumen ist wieder tot“ – der Fortschritt lag nur im Speicher, ein Neustart nahm die Suche still mit). */
const LAUF = 'ablagepruefung.lauf';
/** Vorabsuche (08.12.2026): je Ordner der ersten Ebene die jüngste Änderung, Stand `zeit`. Sie entsteht bei jeder vollständig gelesenen Suche
 *  über alle Projekte und nachts von selbst. Ist sie höchstens 24 Stunden alt, liest die nächste Suche nur die Ordner, in denen sich im
 *  Zeitraum überhaupt etwas getan hat – die anderen kennt sie schon. */
const VORAB = 'ablagepruefung.vorab';
interface Vorab { zeit: string; zuletzt: Record<string, string> }
const VORAB_GILT = 24 * 3600000, NACHTS = '02:30';
/** „Kein Problem“: Schlüssel → jüngste Änderung des Funds beim Abhaken (danach geändert: der Fund kommt wieder; leer: für immer, wie bisher) */
type Ok = Record<string, string>;
let stand: Stand = { laeuft: false, start: '', prozent: 0, text: '', dateien: 0, fehler: '', halt: false };
const PAUSE = 50;   // ms nach jedem Ordner der ersten Ebene – der Dateiserver bleibt für alle anderen schnell
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms).unref?.());

async function lies<T>(db: Db, k: string, leer: T): Promise<T> {
  const r = (await db.query('select wert from kern_meta where schluessel = $1', [k])).rows[0] as { wert: string } | undefined;
  return jsonAus<T>(r?.wert, leer);
}
const setze = (db: Db, k: string, w: unknown) => db.query('insert into kern_meta values ($1, $2) on conflict (schluessel) do update set wert = excluded.wert', [k, JSON.stringify(w)]);

interface Liste { dateien: Datei[]; ordner: string[]; ordnerzeit?: Record<string, string>; abgeschnitten: boolean }
const alle = async (z: unknown, pfad: string) => (await (await dienst('/alle', { zugang: z, pfad }, 300000)).json()) as Liste;

/** Die Untersuchung selbst (läuft im Hintergrund weiter, auch wenn die Seite zu ist). */
/** frisch: alles neu lesen, auch wenn eine Vorabsuche da ist · nurVorab: die nächtliche Vorabsuche (liest nur, wertet nicht aus) */
interface Auftrag { projekte: string[]; seit: string; nurGeaendert: boolean; tief: boolean; frisch?: boolean; nurVorab?: boolean }
async function durchfuehren(db: Db, wer: string, auf: Auftrag): Promise<void> {
  const { seit } = auf;
  const t0 = Date.now(), z = await zugang(db);
  const dateien: Datei[] = [], ordner: string[] = [], fehlt: string[] = [], ordnerzeit: Record<string, string> = {};
  const projekte = (await db.query("select id, nummer, name, ordner, status from o_projekt where not geloescht")).rows as { id: string; nummer: string | null; name: string; ordner: string | null; status: string | null }[];
  // was untersucht wird: die erste Ebene der Freigabe – oder nur der Ordner des gewählten Projekts
  const oben = ((await (await dienst('/liste', { zugang: z, pfad: '' })).json()) as { eintraege: { name: string; ordner: boolean; groesse: number; geaendert: string }[] }).eintraege;
  let ziele = oben.filter((e) => e.ordner).map((e) => e.name);
  // Projekt je Ordner der ersten Ebene: der am Projekt gewählte Ordner, sonst der mit seiner Nummer
  const ordnerProjekt: Record<string, string> = {};
  for (const p of projekte) {
    const t = (p.ordner ?? '').split('/')[0] || ziele.find((o) => haupt(o) && haupt(o) === haupt(p.nummer ?? ''));
    if (t && !ordnerProjekt[t]) ordnerProjekt[t] = p.id;
  }
  if (auf.projekte.length) {
    ziele = [];
    for (const id of auf.projekte) {
      const p = projekte.find((x) => x.id === id), o = p ? await ordnerDesProjekts(db, p) : null;
      if (o) ziele.push(sauber(o)); else fehlt.push(`${p?.nummer ?? ''} ${p?.name ?? 'unbekanntes Projekt'} (kein Ordner auf dem Dateiserver)`.trim());
    }
    if (!ziele.length) throw new Ablehnung('Die gewählten Projekte haben keinen Ordner auf dem Dateiserver');
  } else for (const e of oben) { if (!e.ordner) dateien.push({ pfad: e.name, groesse: e.groesse, geaendert: e.geaendert }); else ordnerzeit[e.name] = e.geaendert; }
  // Ordner der Projektvorlage: ihre leeren Ordner sind gewollt
  const vorlageOrdner = vorlageFinden(oben.filter((e) => e.ordner).map((e) => e.name));
  const vorlage = vorlageOrdner ? (await alle(z, vorlageOrdner).catch(() => ({ ordner: [] as string[] }))).ordner : [];
  // Vorabsuche übernehmen: nur „alle Projekte“, „nur in Ordnern mit Änderungen“ und ein Zeitraum – sonst braucht die Auswertung jeden Ordner
  const alles = !auf.projekte.length, vorab = await lies<Vorab | null>(db, VORAB, null);
  const uebernehmen = alles && !auf.frisch && !auf.nurVorab && auf.nurGeaendert && !!seit && !!vorab && Date.now() - Date.parse(vorab.zeit) <= VORAB_GILT ? vorab : null;
  /** bekannt und ohne Änderung im Zeitraum – und seit der Vorabsuche auch am Ordner selbst nichts geändert */
  const bekannt = (o: string) => !!uebernehmen && o in uebernehmen.zuletzt && uebernehmen.zuletzt[o]! < seit && (ordnerzeit[o] ?? '') <= uebernehmen.zeit;
  const zuletzt: Record<string, string> = {};
  let uebernommen = 0;
  for (const [i, o] of ziele.entries()) {
    if (stand.halt) break;
    if (bekannt(o)) { ordner.push(o); uebernommen++; continue; }
    stand = { ...stand, prozent: Math.round((70 * i) / Math.max(1, ziele.length)), text: `Lese ${o}` };
    try {
      const l = await alle(z, o);
      if (!l.abgeschnitten) zuletzt[o] = new Date(l.dateien.reduce((m, d) => (mitzaehlen(`${o}/${d.pfad}`) ? Math.max(m, zeitVon(d)) : m), 0)).toISOString();
      ordner.push(o, ...l.ordner.map((x) => `${o}/${x}`));
      for (const d of l.dateien) dateien.push({ pfad: `${o}/${d.pfad}`, groesse: d.groesse, geaendert: d.geaendert, erstellt: d.erstellt });
      for (const [x, t] of Object.entries(l.ordnerzeit ?? {})) ordnerzeit[`${o}/${x}`] = t;
      if (l.abgeschnitten) fehlt.push(`${o} (mehr als 20.000 Dateien – nur zum Teil gelesen)`);
    } catch (e) { fehlt.push(`${o} (${(e as Error).message})`); }
    stand.dateien = dateien.length;
    await warte(PAUSE);
  }
  // Vorabsuche merken: nur, wenn alles selbst gelesen wurde (nichts übernommen – sonst würde eine alte Suche immer weitergereicht)
  if (alles && !uebernehmen && !stand.halt) await setze(db, VORAB, { zeit: new Date(t0).toISOString(), zuletzt } satisfies Vorab);
  if (auf.nurVorab) return;
  // Prüfsummen nur, wo die Größe gleich ist – 200 je Anfrage
  const summen = new Map<string, string>();
  const kandidaten = stand.halt ? [] : gleicheGroesse(dateien.filter((d) => mitzaehlen(d.pfad)), seit).flat();
  for (let i = 0; i < kandidaten.length && !stand.halt; i += 200) {
    stand = { ...stand, prozent: 70 + Math.round((28 * i) / kandidaten.length), text: `Vergleiche Inhalte (${i.toLocaleString('de')} von ${kandidaten.length.toLocaleString('de')})` };
    try {
      const r = (await (await dienst('/pruefsummen', { zugang: z, pfad: '', pfade: kandidaten.slice(i, i + 200).map((d) => d.pfad) }, 600000)).json()) as { summen: Record<string, string> };
      for (const [k, v] of Object.entries(r.summen)) summen.set(k, v);
    } catch (e) { fehlt.push(`Prüfsummen (${(e as Error).message})`); }
    await warte(PAUSE);
  }
  // tiefe Suche: der Text der Dateien, die im Zeitraum geändert wurden (nur lesbare Arten, höchstens 5000), 50 je Anfrage
  const texte = new Map<string, string>();
  if (auf.tief && !stand.halt) {
    const ab = seit ? Date.parse(seit) : 0, lesen = dateien.filter((d) => TEXT_ARTEN.test(d.pfad) && mitzaehlen(d.pfad) && (!ab || zeitVon(d) >= ab)).slice(0, 5000);
    for (let i = 0; i < lesen.length && !stand.halt; i += 50) {
      stand = { ...stand, prozent: 70 + Math.round((14 * i) / lesen.length), text: `Lese Inhalte (${i.toLocaleString('de')} von ${lesen.length.toLocaleString('de')})` };
      try {
        const r = (await (await dienst('/texte', { zugang: z, pfad: '', pfade: lesen.slice(i, i + 50).map((d) => d.pfad) }, 600000)).json()) as { texte: Record<string, string> };
        for (const [k, v] of Object.entries(r.texte)) texte.set(k, v);
      } catch (e) { fehlt.push(`Inhalte (${(e as Error).message})`); }
      await warte(PAUSE);
    }
  }
  const angehalten = stand.halt;
  const a = angehalten ? auswerten({ dateien: [], ordner: [], summen: new Map(), projekte: [], vorlage: [] })
    : auswerten({ dateien, ordner, summen, vorlage, ordnerzeit, seit, eigene: [await ordnerInDerAblage(db)].filter((x): x is string => !!x), nurEiner: auf.projekte.length > 0,
      nurGeaendert: auf.nurGeaendert, ordnerProjekt, texte: auf.tief ? texte : undefined, projekte: projekte.map((p) => ({ nummer: p.nummer ?? '', name: p.name, archiviert: p.status === 'archiviert', ordner: p.ordner ?? '' })) });
  const e: Ergebnis = { ...a, zeit: new Date().toISOString(), wer, bereich: auf.projekte.length === 1 ? 'projekt' : auf.projekte.length ? 'auswahl' : 'alles', seit, nurGeaendert: auf.nurGeaendert, tief: auf.tief, ordner: ziele.length, dateien: dateien.length,
    bytes: dateien.reduce((s, d) => s + d.groesse, 0), dauer: Math.round((Date.now() - t0) / 1000), fehlt, angehalten,
    ...(uebernehmen && uebernommen ? { vorab: { zeit: uebernehmen.zeit, ordner: uebernommen } } : {}) };
  await setze(db, ERGEBNIS, e);
  await setze(db, ERLEDIGT, []);
}

/** Die jüngste Änderung eines Funds (für „Kein Problem bis zur nächsten Änderung“). */
const juengste = (f: Fund) => f.zeilen.reduce((m, z) => (z.geaendert > m ? z.geaendert : m), '');
async function okLesen(db: Db): Promise<Ok> {
  const roh = await lies<Ok | string[]>(db, OK, {});
  return Array.isArray(roh) ? Object.fromEntries(roh.map((k) => [k, ''])) : roh;   // bisher eine Liste: gilt weiter für immer
}
/** Ausgeblendet: abgehakt und seitdem nichts geändert. */
export const istOk = (ok: Ok, f: Fund) => f.schluessel in ok && (!ok[f.schluessel] || juengste(f) <= ok[f.schluessel]!);

export function ablagepruefungRouten(app: FastifyInstance, db: Db, e: { nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; umgebung: string; schritte: SchritteAusfuehren }): void {
  const antwort = async () => {
    // ein Ergebnis von vor dem Umbau (07.12.2026, ohne „geänderte Ordner“) passt nicht mehr zur Seite – dann neu suchen
    const roh = await lies<Ergebnis | null>(db, ERGEBNIS, null), ergebnis = roh && Array.isArray(roh.geaendert) ? roh : null, ok = await okLesen(db);
    // Ordner der ersten Ebene, die bewusst kein Projekt sind (z. B. „Akquise“, Wunsch 10.12.2026): ihre Funde „ohne Projekt“ gelten als in Ordnung
    const kein = new Set(await lies<string[]>(db, KEIN_PROJEKT, []));
    const aus = ergebnis ? Object.values(ergebnis.funde).flat().filter((f) => istOk(ok, f) || (f.ohneProjekt && kein.has(f.ohneProjekt))).map((f) => f.schluessel) : [];
    return { stand, ergebnis, vorab: (await lies<Vorab | null>(db, VORAB, null))?.zeit ?? '', ok: aus, keinProjekt: [...kein], erledigt: await lies<string[]>(db, ERLEDIGT, []), zurueck: (await lies<{ schritte: Schritt[] }>(db, ZURUECK, { schritte: [] })).schritte.length, ausfuehren: e.umgebung !== 'test' };
  };
  const starten = async (wer: string, auf: Auftrag, text = 'Beginne …') => {
    stand = { laeuft: true, start: new Date().toISOString(), prozent: 0, text, dateien: 0, fehler: '', halt: false };
    await setze(db, LAUF, { wer, auf });
    void durchfuehren(db, wer, auf)
      .then(() => { stand = { ...stand, laeuft: false, prozent: 100, text: '' }; }, (x: Error) => { stand = { ...stand, laeuft: false, fehler: x.message }; })
      .finally(() => db.query('delete from kern_meta where schluessel = $1', [LAUF]).catch((x: Error) => console.error('Ablage aufräumen:', x)));
  };
  // nach einem Neustart: die unterbrochene Suche wieder aufnehmen
  setTimeout(() => void lies<{ wer: string; auf: Auftrag } | null>(db, LAUF, null).then((l) => (l && !stand.laeuft ? starten(l.wer, l.auf, 'Nach dem Neustart des Servers fortgesetzt …') : undefined))
    .catch((x: Error) => console.error('Ablage aufräumen:', x)), 3000).unref?.();
  // nachts die Vorabsuche (08.12.2026): liest einmal alles, damit die Suche am Tag nur noch die geänderten Ordner lesen muss
  const nachts = setInterval(() => void (async () => {
    if (stand.laeuft || zeitBerlin(new Date().toISOString()).slice(-5) !== NACHTS) return;
    const v = await lies<Vorab | null>(db, VORAB, null);
    if (v && Date.now() - Date.parse(v.zeit) < 3600000) return;   // gerade erst gelesen
    if (!(await zugang(db).then(() => true, () => false))) return;   // Ablage nicht eingerichtet
    await starten('', { projekte: [], seit: '', nurGeaendert: false, tief: false, nurVorab: true }, 'Nächtliche Vorabsuche …');
  })().catch((x: Error) => console.error('Ablage aufräumen (Vorabsuche):', x)), 30000);
  nachts.unref?.();
  app.addHook('onClose', async () => clearInterval(nachts));
  app.get('/api/ablagepruefung', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return antwort(); });
  app.post('/api/ablagepruefung/start', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (stand.laeuft) throw new Ablehnung('Die Untersuchung läuft schon');
    const b = (req.body ?? {}) as { projekt?: unknown; projekte?: unknown; zeitraum?: unknown; ab?: unknown; nurGeaendert?: unknown; tief?: unknown; frisch?: unknown };
    const projekte = (Array.isArray(b.projekte) ? b.projekte : typeof b.projekt === 'string' && b.projekt ? [b.projekt] : []).filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x));
    const seit = seitAus(b.zeitraum ?? 'alles', b.ab);
    if (seit === null) throw new Ablehnung('Bitte ein Datum wählen, ab dem untersucht werden soll');
    await zugang(db);   // Ablage nicht eingerichtet: gleich sagen, nicht erst im Hintergrund
    await starten(req.benutzer!.name ?? '', { projekte, seit, nurGeaendert: b.nurGeaendert !== false, tief: b.tief === true, frisch: b.frisch === true });
    return antwort();
  });
  app.post('/api/ablagepruefung/halt', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); if (stand.laeuft) stand.halt = true; return antwort(); });
  // ein Ordner der ersten Ebene ist bewusst kein Projektordner – seine Funde „ohne Projekt“ nicht mehr melden (wieder zeigen: an = false)
  app.post('/api/ablagepruefung/keinprojekt', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { ordner?: unknown; an?: unknown };
    if (typeof b.ordner !== 'string' || !b.ordner.trim() || b.ordner.includes('/') || b.ordner.length > 300) throw new Ablehnung('Unbekannter Ordner');
    const l = new Set(await lies<string[]>(db, KEIN_PROJEKT, []));
    if (b.an) l.add(b.ordner); else l.delete(b.ordner);
    await setze(db, KEIN_PROJEKT, [...l].sort());
    return antwort();
  });
  app.post('/api/ablagepruefung/ok', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { schluessel?: unknown; an?: unknown };
    if (typeof b.schluessel !== 'string' || !/^[a-z_]+:[0-9a-f]{16}$/.test(b.schluessel)) throw new Ablehnung('Unbekannter Fund');
    const ok = await okLesen(db), f = Object.values((await lies<Ergebnis | null>(db, ERGEBNIS, null))?.funde ?? {}).flat().find((x) => x.schluessel === b.schluessel);
    if (b.an) ok[b.schluessel] = f ? juengste(f) || new Date().toISOString() : new Date().toISOString(); else delete ok[b.schluessel];
    await setze(db, OK, ok);
    return antwort();
  });
  // Empfehlungen ausführen (Entscheidung 07.12.2026): nur Administrator:innen, nie am Testserver; die Schritte von Pläne & Dateien
  // (Löschen = Papierkorb, die Dokumente gehen mit) – die Gegenschritte bleiben für „Zurück“
  app.post('/api/ablagepruefung/ausfuehren', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (e.umgebung === 'test') throw new Ablehnung('Der Testserver darf den Dateiserver nur lesen – ausführen geht auf dem Produktivserver');
    const b = (req.body ?? {}) as { schluessel?: unknown }, wahl = new Set(Array.isArray(b.schluessel) ? b.schluessel.map(String) : []);
    const erledigt = new Set(await lies<string[]>(db, ERLEDIGT, []));
    const funde = Object.values((await lies<Ergebnis | null>(db, ERGEBNIS, null))?.funde ?? {}).flat().filter((f) => wahl.has(f.schluessel) && f.aktion && !erledigt.has(f.schluessel));
    if (!funde.length) throw new Ablehnung('Nichts auszuführen');
    const zurueck: Schritt[] = [];
    for (const f of funde) {
      const r = await e.schritte(req.benutzer!, [f.aktion! as Schritt]);
      zurueck.unshift(...r.zurueck); erledigt.add(f.schluessel);
    }
    await setze(db, ERLEDIGT, [...erledigt]);
    await setze(db, ZURUECK, { schritte: zurueck, schluessel: funde.map((f) => f.schluessel) });   // „Zurück“ nimmt den letzten Auftrag zurück
    return antwort();
  });
  app.post('/api/ablagepruefung/zurueck', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const z = await lies<{ schritte: Schritt[]; schluessel: string[] }>(db, ZURUECK, { schritte: [], schluessel: [] });
    if (!z.schritte.length) throw new Ablehnung('Nichts zurückzunehmen');
    await e.schritte(req.benutzer!, z.schritte);
    const zuruecknehmen = new Set(z.schluessel);
    await setze(db, ZURUECK, { schritte: [], schluessel: [] });
    await setze(db, ERLEDIGT, (await lies<string[]>(db, ERLEDIGT, [])).filter((k) => !zuruecknehmen.has(k)));
    return antwort();
  });
}
