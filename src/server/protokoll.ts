// Befehlsprotokoll: der einzige Weg, auf dem sich Daten ändern.
import { createHash } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { BEFEHL_ARTEN, herkunftsfelder, zuletztGeaendert, type Befehl, type Protokolliert, type Ueberschrieben, type Zeile } from '../kern/befehl';
import { Eingabefehler, KENNUNG as UUID, istKennung, naechsteLaufnummer, ohneNullen, pruefeWerte, type ObjektModell, type Werte } from '../kern/modell';
import { SPERRE_PROTOKOLL, alsBenutzer, spalte, tabelle, type Absender, type Db, type Verbindung } from './db';

export class Ablehnung extends Error {}
export type { Absender };

/** Übersetzt Meldungen der Datenbank (Rechte, Eindeutigkeit) in verständliche Fehler. */
function deute(e: unknown, m: ObjektModell): never {
  const f = e as { code?: string; constraint?: string };
  if (f.code === 'BP001' || f.code === '42501') throw new Ablehnung('Dazu fehlt dir das Recht');
  if (f.code === '23505' && f.constraint === `o_${m.name}_pkey`) throw new Ablehnung(`${m.titel} gibt es schon`);
  if (f.code === 'BP003') throw new Ablehnung('Unterschrieben und gesperrt – Ergänzungen bitte als Nachtrag');
  if (f.code === 'BP002') throw new Ablehnung('Es muss mindestens eine Administratorin oder ein Administrator übrig bleiben');
  if (f.code === '23505') {
    const feld = m.felder.find((x) => f.constraint === `o_${m.name}_${x.name}_eindeutig`);
    if (feld) throw new Eingabefehler({ [feld.name]: `„${feld.titel}“ gibt es schon` });
  }
  throw e;
}

/** „gesehen“ der Befehle ohne Stand (die der Server selbst schreibt): der Stand, der jetzt gilt – nichts davon ist gleichzeitig überschrieben. */
const ALLES_GESEHEN = Number.MAX_SAFE_INTEGER;

// beides steht so nur in JSON; als Text getippt hat „\u0000“ dort zwei Schrägstriche
const NULLZEICHEN = /(?<!\\)(?:\\\\)*\\u0000/, HALBES_ZEICHEN = /(?<!\\)((?:\\\\)*)\\ud[89a-f][0-9a-f]{2}/g;
export function pruefeBefehl(roh: unknown): Befehl & { gesehen: number } {
  const b = roh as Partial<Befehl> | null;
  if (!b || typeof b !== 'object') throw new Ablehnung('Befehl fehlt');
  if (typeof b.id !== 'string' || !UUID.test(b.id)) throw new Ablehnung('Befehl ohne gültige Kennung');
  if (typeof b.objektId !== 'string' || !UUID.test(b.objektId)) throw new Ablehnung('Befehl ohne gültiges Objekt');
  if (typeof b.objekt !== 'string') throw new Ablehnung('Befehl ohne Objektart');
  if (!BEFEHL_ARTEN.includes(b.art as never)) throw new Ablehnung('Unbekannter Befehl');
  // ohne Stand (Befehle, die der Server selbst schreibt): rechnet mit dem Stand, der jetzt gilt – nichts davon ist gleichzeitig überschrieben
  // (Fehler 15.12.2026: „gelesen“ beim Öffnen einer Mail meldete, System habe es gleichzeitig geändert). Geräte geben ihren Stand immer mit.
  const gesehen = typeof b.gesehen === 'number' && Number.isFinite(b.gesehen) ? b.gesehen : ALLES_GESEHEN;
  // Nullzeichen nimmt die Datenbank in keinem Text an: abgelehnt wie jede ungültige Eingabe, statt die ganze Sendung scheitern zu lassen –
  // das Gerät schickte sie sonst endlos neu (Fehler 15.12.2026, Zeichensalat aus einem ORCA-Langtext)
  const alsText = b.werte === undefined ? '' : JSON.stringify(b.werte);
  if (NULLZEICHEN.test(alsText)) throw new Ablehnung('Ein Text enthält ungültige Zeichen (Nullzeichen) – bitte neu einlesen');
  if (b.herkunft !== undefined && (typeof b.herkunft !== 'string' || !/^[a-z_]{1,20}$/.test(b.herkunft))) throw new Ablehnung('Ungültige Herkunft');
  if (b.herkunftFelder !== undefined && !(Array.isArray(b.herkunftFelder) && b.herkunftFelder.every((k) => typeof k === 'string'))) throw new Ablehnung('Ungültige Felder zur Herkunft');
  if (b.beleg !== undefined && (typeof b.beleg !== 'string' || !UUID.test(b.beleg))) throw new Ablehnung('Ungültiger Beleg');
  if (b.vorgang !== undefined && (typeof b.vorgang !== 'string' || !/^(r:)?[0-9a-f-]{36}$/i.test(b.vorgang))) throw new Ablehnung('Ungültiger Vorgang');
  // Ein halbes Zeichen (ein Emoji, beim Kürzen eines Texts durchgeschnitten) kennt die Datenbank ebenso wenig – es sagt nichts und fällt weg
  const heil = alsText.replace(HALBES_ZEICHEN, '$1'), werte = heil === alsText ? b.werte : JSON.parse(heil) as Werte;
  return { id: b.id, objekt: b.objekt, art: b.art!, objektId: b.objektId, werte, gesehen, ...(b.herkunft ? { herkunft: b.herkunft } : {}), ...(b.beleg ? { beleg: b.beleg } : {}), ...(b.vorgang ? { vorgang: b.vorgang } : {}),
    ...((b.herkunft || b.beleg) && b.herkunftFelder ? { herkunftFelder: b.herkunftFelder } : {}) };
}


function ausZeile(r: Record<string, unknown>): Protokolliert {
  return {
    seq: r.seq as number, id: r.id as string, zeit: (r.zeit as Date).toISOString(),
    benutzerId: r.benutzer_id as string, benutzerName: r.benutzer_name as string,
    objekt: r.objekt as string, art: r.art as Befehl['art'], objektId: r.objekt_id as string,
    werte: (r.werte as Werte | null) ?? undefined,
    ueberschrieben: (r.ueberschrieben as Record<string, Ueberschrieben> | null) ?? undefined,
    gesehen: 0,
    ...(r.herkunft ? { herkunft: r.herkunft as string } : {}), ...(r.beleg ? { beleg: r.beleg as string } : {}),
    ...(r.herkunft || r.beleg ? { herkunftFelder: (r.herkunft_felder as string[] | null) ?? [] } : {}),
  };
}

interface Stand { seq: number; von: string; name: string; herkunft?: string; beleg?: string }

/**
 * Fachregeln zu einem Objekt, die über die Feldprüfung hinausgehen. Sie laufen in derselben Transaktion wie der Befehl.
 * vor: darf Werte ergänzen oder den Befehl ablehnen. nach: liefert Folgebefehle (z. B. „die anderen Versionen sind nicht mehr gültig“).
 */
export interface Regel {
  /** folge: Der Befehl kommt vom Programm selbst (Folgebefehl einer Regel) – nicht von einem Gerät oder Eingang. */
  vor?: (c: Verbindung, b: Befehl, vorher: Record<string, unknown> | undefined, werte: Werte | undefined, folge: boolean) => Promise<void>;
  nach?: (c: Verbindung, b: Befehl, vorher: Record<string, unknown> | undefined, werte: Werte | undefined) => Promise<Befehl[]>;
  /** Arbeit, die erst am fertigen Stand Sinn hat (z. B. die Bauteile aus dem Gebäudewissen): Sie läuft nicht je Befehl, sondern einmal am Ende
   *  des Vorgangs, in derselben Transaktion – wie oft die Regel in dem Vorgang auch anschlägt (eine Kopie der Version legt hunderte Zeilen an).
   *  Gleicher Schlüssel = dieselbe Arbeit. Mit `gegenstand` sagt ein Anstoß, worum es geht (z. B. welcher Baustein berührt ist): Die Arbeit
   *  bekommt am Ende alle Gegenstände des Vorgangs auf einmal und rechnet nur für sie. */
  amEnde?: (b: Befehl, vorher: Record<string, unknown> | undefined, werte: Werte | undefined) => Nacharbeit | null;
}
export interface Nacharbeit { schluessel: string; gegenstand?: string | string[]; tun: (c: Verbindung, gegenstaende: string[]) => Promise<Befehl[]> }
/** Was im laufenden Vorgang ans Ende gestellt ist – je Arbeit mit den Gegenständen, die sie angestoßen haben. */
type Offen = Map<string, { tun: Nacharbeit['tun']; gegenstaende: Set<string> }>;

// Viele Befehle in einem Vorgang (ein eingelesener Plan, die Kopie einer Version): Was je Befehl gleich bleibt, wird einmal gefragt.
/** Was eine Regel über eine Zeile nachgesehen hat (gibt es den Beleg, in welcher Version lebt der Baustein), gilt in diesem Vorgang bis zum
 *  nächsten Befehl an dieser Zeile – tausend Aussagen mit demselben Beleg fragen ihn einmal. Außerhalb eines Vorgangs wird immer gefragt. */
const gemerkt = new WeakMap<object, Map<string, Promise<unknown>>>();
export function einmal<T>(c: object, objekt: string, id: string, hole: () => Promise<T>): Promise<T> {
  const m = gemerkt.get(c);
  if (!m) return hole();
  const k = `${objekt}:${id}`;
  let p = m.get(k) as Promise<T> | undefined;
  if (!p) { p = hole(); m.set(k, p); p.catch(() => m.delete(k)); }
  return p;
}
/** Die Zeilen, an die die Befehle eines Vorgangs gehen, vorab gelesen: je Objekt eine Abfrage statt einer je Befehl. null: Die Zeile gibt es
 *  (für diese Person) nicht. Ein Eintrag gilt für den nächsten Befehl an dieser Zeile – danach wird wieder gefragt. */
type Vorab = Map<string, Record<string, unknown> | null>;
async function liesVorab(c: Verbindung, register: Modulregister, befehle: unknown[], vorab: Vorab): Promise<void> {
  const je = new Map<string, Set<string>>();
  for (const b of befehle as Partial<Befehl>[]) {
    if (!b || !istKennung(b.objektId) || typeof b.objekt !== 'string' || !register.modell(b.objekt)) continue;
    const l = je.get(b.objekt); if (l) l.add(b.objektId); else je.set(b.objekt, new Set([b.objektId]));
  }
  for (const [objekt, ids] of je) {
    if (ids.size < 2) continue;   // ein einzelner Befehl fragt wie bisher selbst
    const da = new Map((await c.query(`select * from ${tabelle(objekt)} where id = any($1)`, [[...ids]])).rows.map((r: Record<string, unknown>) => [r.id as string, r]));
    for (const id of ids) vorab.set(`${objekt}:${id}`, da.get(id) ?? null);
  }
}
// je Objekt mehrere Regeln, jede unter ihrem Namen – erneutes Anmelden ersetzt sie (z. B. Versionen, Kostengruppen)
const regeln = new Map<string, Map<string, Regel>>();
export function regelAnmelden(objekt: string, name: string, r: Regel): void {
  if (!regeln.has(objekt)) regeln.set(objekt, new Map());
  regeln.get(objekt)!.set(name, r);
}

/**
 * Kern eines Befehls: prüfen, Daten ändern, ins Protokoll schreiben, Folgebefehle ausführen.
 * Läuft auf einer Verbindung, die schon im Namen des Benutzers arbeitet (alsBenutzer) – so lassen sich
 * mehrere Befehle zu einem Vorgang zusammenfassen, der ganz oder gar nicht wirkt.
 */
async function fuehreAus(c: Verbindung, register: Modulregister, wer: Absender, roh: unknown, offen: Offen, vorab: Vorab, folge = false): Promise<Protokolliert> {
  const b = pruefeBefehl(roh);
  const m: ObjektModell | undefined = register.modell(b.objekt);
  if (!m) throw new Ablehnung(`Unbekannte Objektart „${b.objekt}“`);
  const t = tabelle(m.name);
  const alle = [...(regeln.get(m.name)?.values() ?? [])];
  if (m.einzeln && b.objektId !== m.einzeln) throw new Ablehnung(`${m.titel} gibt es nur einmal`);
  if (m.einzeln && b.art === 'loeschen') throw new Ablehnung(`${m.titel} lässt sich nicht löschen`);
    // vorab gelesen (liesVorab)? Dann gilt das für diesen einen Befehl – er ändert die Zeile, der nächste fragt wieder
    const schluessel = `${m.name}:${b.objektId}`, gelesen = vorab.get(schluessel);
    vorab.delete(schluessel);
    const vorher = gelesen !== undefined ? gelesen ?? undefined : (await c.query(`select * from ${t} where id = $1`, [b.objektId])).rows[0] as Record<string, unknown> | undefined;
    let werte: Werte | undefined;
    let ueberschrieben: Record<string, Ueberschrieben> | undefined;

    if (b.art === 'anlegen') {
      if (vorher) throw new Ablehnung(`${m.titel} gibt es schon`);
      werte = pruefeWerte(m, b.werte, true);
    } else {
      // Was der Benutzer nicht sehen darf, gibt es für ihn nicht.
      if (!vorher) throw new Ablehnung(`${m.titel} gibt es nicht (mehr)`);
      if (b.art === 'aendern') {
        werte = pruefeWerte(m, b.werte, false);
        const stand = vorher._stand as Record<string, Stand>;
        for (const k of Object.keys(werte)) {
          const s = stand[k];
          if (s && s.seq > b.gesehen && s.von !== wer.id && vorher[k] !== werte[k]) {
            (ueberschrieben ??= {})[k] = { wert: vorher[k] as Werte[string], von: s.name, vonId: s.von };
          }
        }
      }
    }
    if (werte) await eindeutigJe(c, m, b.objektId, b.art === 'anlegen', werte, vorher);
    else if (b.art === 'wiederherstellen') await nummerNochFrei(c, m, b.objektId, vorher!);
    for (const r of alle) await r.vor?.(c, b, vorher, werte, folge);
    // Herkunft und Beleg gelten für das, was der Absender geliefert hat (und was nicht leer ist) – nicht für ergänzte Vorgaben
    const geliefert = new Set(Object.keys((b.werte ?? {}) as object));
    const herkunftFelder = (b.herkunft || b.beleg) && werte ? herkunftsfelder({ art: b.art, werte, herkunftFelder: b.herkunftFelder }).filter((k) => geliefert.has(k)) : undefined;
    // nur für eine Person (eigenFeld): sie bekommt den Befehl auch, wenn das Programm für sie schreibt (z. B. genehmigter Urlaub)
    const fuerId = m.eigenFeld ? (werte?.[m.eigenFeld] ?? vorher?.[m.eigenFeld] ?? null) : null;
    const projektId = !m.projektFeld ? null : m.projektFeld === 'id' ? b.objektId : (werte?.[m.projektFeld] ?? vorher?.[m.projektFeld] ?? null);

    try {
      // Protokoll und Zeile in einer Anweisung: Der Eintrag im Protokoll bekommt die laufende Nummer, die Zeile trägt sie in ihrem Stand je Feld.
      const namen = b.art === 'anlegen' || b.art === 'aendern' ? Object.keys(werte!) : [];
      const gekennzeichnet = herkunftFelder ? new Set(herkunftFelder) : null;
      const marke: Record<string, Omit<Stand, 'seq'>> = {};
      for (const k of namen) marke[k] = { von: wer.id, name: wer.name,
        ...(gekennzeichnet?.has(k) && b.herkunft ? { herkunft: b.herkunft } : {}), ...(gekennzeichnet?.has(k) && b.beleg ? { beleg: b.beleg } : {}) };
      // Nummer und Zeit vorab (wie die Vorgaben der Tabelle: nächste Nummer, Beginn der Transaktion) – so muss der Eintrag nicht zurückgelesen werden
      const eintragen = `insert into kern_befehl (seq, zeit, id, benutzer_id, benutzer_name, objekt, art, objekt_id, werte, ueberschrieben, projekt_id, herkunft, herkunft_felder, fuer_id, beleg)
         values ((select seq from p), (select zeit from p), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`;
      const kopf = [b.id, wer.id, wer.name, m.name, b.art, b.objektId, werte ? JSON.stringify(werte) : null, ueberschrieben ? JSON.stringify(ueberschrieben) : null, projektId, b.herkunft ?? null, herkunftFelder ?? null, fuerId, b.beleg ?? null];
      const standJeFeld = "(select coalesce(jsonb_object_agg(e.key, e.value || jsonb_build_object('seq', p.seq)), '{}'::jsonb) from p, jsonb_each($14::jsonb) e)";
      const zeile = b.art === 'anlegen' ? `insert into ${t} (${['id', '_stand', ...namen.map(spalte)].join(',')}) values ($15, ${standJeFeld}${namen.map((_, i) => `, $${i + 16}`).join('')})`
        : b.art === 'aendern' ? (namen.length ? `update ${t} set _stand = _stand || ${standJeFeld}, ${namen.map((k, i) => `${spalte(k)} = $${i + 16}`).join(',')} where id = $15` : null)
          : `update ${t} set geloescht = $14 where id = $15`;
      const text = `with p as (select nextval(pg_get_serial_sequence('kern_befehl', 'seq')) as seq, now() as zeit), e as (${eintragen})${zeile ? `, z as (${zeile})` : ''} select seq, zeit from p`;
      const values = zeile ? [...kopf, b.art === 'anlegen' || b.art === 'aendern' ? JSON.stringify(marke) : b.art === 'loeschen', b.objektId, ...namen.map((k) => werte![k])] : kopf;
      // Anlegen, Löschen, Zurückholen als vorbereitete Anweisung: je Objekt immer derselbe Text – die Datenbank plant ihn einmal je Verbindung.
      // Ändern nicht: Jede Auswahl von Feldern wäre eine eigene Anweisung, und vorbereitete bleiben an der Verbindung hängen.
      const p = await c.query(b.art === 'aendern' ? { text, values } : { name: `b${createHash('sha1').update(text).digest('hex').slice(0, 24)}`, text, values });
      gemerkt.get(c)?.delete(`${m.name}:${b.objektId}`);   // was Regeln über diese Zeile nachgesehen haben, gilt nicht mehr
      const eintrag: Protokolliert = { ...b, werte, ueberschrieben, seq: p.rows[0].seq, zeit: (p.rows[0].zeit as Date).toISOString(), benutzerId: wer.id, benutzerName: wer.name, gesehen: 0, ...(herkunftFelder ? { herkunftFelder } : {}) };
      for (const r of alle) {
        const folgen = (await r.nach?.(c, b, vorher, werte)) ?? [];
        if (folgen.length > 1) await liesVorab(c, register, folgen, vorab);
        for (const f of folgen) await fuehreAus(c, register, wer, f, offen, vorab, true);
      }
      for (const r of alle) {
        const n = r.amEnde?.(b, vorher, werte); if (!n) continue;
        const o = offen.get(n.schluessel) ?? { tun: n.tun, gegenstaende: new Set<string>() };
        for (const g of [n.gegenstand ?? []].flat()) o.gegenstaende.add(g);
        offen.set(n.schluessel, o);
      }
      return eintrag;
    } catch (e) {
      deute(e, m);
    }
}

/** „eindeutig je …“ (z. B. LV-Nr. je Projekt): leer angelegt die nächste freie Nummer, sonst nur, wenn sie hier noch frei ist.
 *  Die Befehle laufen nacheinander (Sperre des Protokolls) – zwei gleichzeitige bekommen also verschiedene Nummern. */
async function eindeutigJe(c: Verbindung, m: ObjektModell, id: string, neu: boolean, werte: Werte, vorher: Record<string, unknown> | undefined) {
  for (const f of m.felder) {
    const e = f.eindeutig;
    if (!e || e === true || !neu && ![f.name, ...e.je].some((k) => k in werte)) continue;
    const andere = await nummernDaneben(c, m, f, e, id, (k) => (k in werte ? werte[k] : vorher?.[k]) ?? null);
    const wert = ohneNullen(werte[f.name]);
    if (!wert) { if (neu && e.fortlaufend) werte[f.name] = naechsteLaufnummer(andere, e.fortlaufend); continue; }
    if (andere.some((v) => ohneNullen(v) === wert)) throw new Eingabefehler({ [f.name]: `${f.titel} ${String(werte[f.name])} ist hier schon vergeben – frei ist ${naechsteLaufnummer(andere, e.fortlaufend ?? 1)}` });
  }
}
type Feld = ObjektModell['felder'][number];
/** Die Nummern der anderen Einträge im selben Bereich (z. B. im selben Projekt) – mit denen aus dem Papierkorb, wo das Feld es so vorsieht. */
async function nummernDaneben(c: Verbindung, m: ObjektModell, f: Feld, e: Exclude<NonNullable<Feld['eindeutig']>, true>, id: string, wertVon: (k: string) => unknown): Promise<unknown[]> {
  const bereich = e.je.map((k, i) => `${spalte(k)} is not distinct from $${i + 2}`).join(' and '), nurLebende = e.auchGeloeschte ? '' : 'not geloescht and ';
  return (await c.query(`select ${spalte(f.name)} as v from ${tabelle(m.name)} where ${nurLebende}id <> $1 and ${bereich}`, [id, ...e.je.map(wertVon)])).rows.map((r) => r.v as unknown);
}
/** Zurückgeholt (Papierkorb, Rückgängig): Seine Nummer kann inzwischen ein anderer Eintrag tragen – sonst gäbe es sie doppelt (29.12.2026). */
async function nummerNochFrei(c: Verbindung, m: ObjektModell, id: string, zeile: Record<string, unknown>) {
  for (const f of m.felder) {
    const e = f.eindeutig, wert = ohneNullen(zeile[f.name]);
    if (!e || e === true || e.auchGeloeschte || !wert) continue;
    const andere = await nummernDaneben(c, m, f, e, id, (k) => zeile[k] ?? null);
    if (andere.some((v) => ohneNullen(v) === wert)) throw new Ablehnung(`${f.titel} ${String(zeile[f.name])} trägt inzwischen ein anderer Eintrag. Gib ihm erst eine andere (frei ist ${naechsteLaufnummer(andere, e.fortlaufend ?? 1)}), dann lässt sich dieser zurückholen`);
  }
}

const bekannt = (id: string) => async (c: Verbindung) => {
  // Ein Befehl nach dem anderen: so ist die Reihenfolge im Protokoll auch die Reihenfolge der Wirkung.
  await c.query('select pg_advisory_xact_lock($1)', [SPERRE_PROTOKOLL]);
  const schon = await c.query('select * from kern_befehl where id = $1', [id]);
  return schon.rows[0] ? ausZeile(schon.rows[0]) : undefined;
};

/**
 * Führt einen Befehl aus – in einer Transaktion. Ein schon bekannter Befehl (gleiche Kennung) wird nicht noch einmal ausgeführt.
 */
export async function befehlAusfuehren(db: Db, register: Modulregister, wer: Absender, roh: unknown): Promise<Protokolliert> {
  return vorgangAusfuehren(db, register, wer, [pruefeBefehl(roh)]);
}

/** Was ein Gerät sendet: Befehle mit derselben Vorgangs-Kennung hintereinander sind ein Vorgang – alle oder keiner, geprüft am Ende
 *  (23.12.2026: ein Raum und seine Verbindung zum Geschoss); jeder andere Befehl ist sein eigener. Die Antwort nennt je Befehl Stand oder Fehler. */
export async function befehleAnnehmen(db: Db, register: Modulregister, wer: Absender, liste: unknown[]): Promise<{ ergebnis: { id: string; seq?: number; fehler?: string; felder?: Record<string, string> }[]; rechteGeaendert: boolean }> {
  const ergebnis: { id: string; seq?: number; fehler?: string; felder?: Record<string, string> }[] = [];
  let rechteGeaendert = false;
  const vorgangVon = (roh: unknown) => { const v = (roh as { vorgang?: unknown } | null)?.vorgang; return typeof v === 'string' ? v : ''; };
  for (let i = 0; i < liste.length;) {
    let ende = i + 1;
    const v = vorgangVon(liste[i]);
    if (v) while (ende < liste.length && vorgangVon(liste[ende]) === v) ende++;
    const teil = liste.slice(i, ende), ids = teil.map((roh) => String((roh as { id?: unknown })?.id ?? ''));
    i = ende;
    try {
      const befehle = teil.map(pruefeBefehl);
      const p = await vorgangAusfuehren(db, register, wer, befehle);
      for (const id of ids) ergebnis.push({ id, seq: p.seq });
      if (befehle.some((b) => b.objekt === 'benutzer' || b.objekt === 'recht' || b.objekt === 'rolle' || b.objekt === 'projekt_mitglied')) rechteGeaendert = true;
    } catch (err) {
      if (err instanceof Eingabefehler) for (const id of ids) ergebnis.push({ id, fehler: err.message, felder: err.felder });
      else if (err instanceof Ablehnung) for (const id of ids) ergebnis.push({ id, fehler: err.message });
      else throw err;
    }
  }
  return { ergebnis, rechteGeaendert };
}

/** Was Regeln ans Ende gestellt haben: jede Arbeit einmal; ihre Folgebefehle können selbst wieder Arbeit ans Ende stellen. */
async function amEndeAusfuehren(c: Verbindung, register: Modulregister, wer: Absender, offen: Offen, vorab: Vorab): Promise<void> {
  for (let runde = 0; offen.size; runde++) {
    // Regeln, die sich gegenseitig immer wieder anstoßen, sind ein Fehler im Programm – der Vorgang wird dann ganz abgelehnt
    if (runde === 10) throw new Error(`Die Regeln am Ende des Vorgangs kommen nicht zur Ruhe: ${[...offen.keys()].join(', ')}`);
    const jetzt = [...offen.values()];
    offen.clear();
    for (const { tun, gegenstaende } of jetzt) {
      const folgen = await tun(c, [...gegenstaende]);
      await liesVorab(c, register, folgen, vorab);
      for (const folge of folgen) await fuehreAus(c, register, wer, folge, offen, vorab, true);
    }
  }
}
/** Dieselbe Arbeit, ohne dass ein Befehl sie auslöst: Es hat sich etwas geändert, woraus geführte Zeilen folgen und was nicht im Protokoll steht
 *  (ein neuer Katalog, nachrechnen.ts). Ein Vorgang – alles oder nichts. */
export async function arbeitAusfuehren(db: Db, register: Modulregister, wer: Absender, arbeiten: Nacharbeit[]): Promise<void> {
  await alsBenutzer(db, wer, async (c) => {
    await c.query('select pg_advisory_xact_lock($1)', [SPERRE_PROTOKOLL]);   // wie jeder Vorgang: nacheinander
    gemerkt.set(c, new Map());
    try { await amEndeAusfuehren(c, register, wer, new Map(arbeiten.map((a) => [a.schluessel, { tun: a.tun, gegenstaende: new Set([a.gegenstand ?? []].flat()) }])), new Map()); } finally { gemerkt.delete(c); }
  });
}

/** Mehrere Befehle als ein Vorgang: alle oder keiner. Der erste Befehl trägt die Kennung des Vorgangs. Am Ende läuft, was Regeln dorthin
 *  gestellt haben (amEnde) – jede Arbeit einmal; ihre Folgebefehle können selbst wieder Arbeit ans Ende stellen.
 *  programm: Das Programm überträgt Zeilen, wie sie sind (Kopie einer Version, Übernahme aus dem alten Bauportal) – keine Eingabe; Regeln
 *  sehen seine Befehle wie Folgebefehle (`folge`). */
export async function vorgangAusfuehren(db: Db, register: Modulregister, wer: Absender, befehle: Befehl[], programm = false): Promise<Protokolliert> {
  return alsBenutzer(db, wer, async (c) => {
    const offen: Offen = new Map(), vorab: Vorab = new Map();
    gemerkt.set(c, new Map());
    try {
      let erster!: Protokolliert;
      await liesVorab(c, register, befehle, vorab);
      for (const [i, b] of befehle.entries()) { const p = await fuehreAus(c, register, wer, b, offen, vorab, programm); if (i === 0) erster = p; }
      await amEndeAusfuehren(c, register, wer, offen, vorab);
      return erster;
    } finally { gemerkt.delete(c); }
  }, bekannt(befehle[0]!.id));
}
export async function stand(db: Db): Promise<number> {
  return (await db.query('select coalesce(max(seq), 0) as s from kern_befehl')).rows[0].s as number;
}

/** Alle Befehle nach einem Protokollstand, in Reihenfolge – nur die, die der Benutzer sehen darf. */
export async function befehleSeit(db: Db, wer: Absender, seit: number, grenze = 5000, geraet?: Geraetebestand): Promise<Protokolliert[]> {
  return alsBenutzer(db, wer, async (c) => (geraet
    // ein Gerät: Was erst mit dem Projekt aufs Gerät kommt, nur für die dort geöffneten Projekte – und erst ab dem Stand, mit dem sie geladen wurden
    ? await c.query(`select * from kern_befehl b where seq > $1 and (not (objekt = any($3)) or exists (select 1 from unnest($4::uuid[], $5::bigint[]) as t(p, s) where t.p = b.projekt_id and b.seq > t.s))
        order by seq limit $2`, [seit, grenze, geraet.objekte, Object.keys(geraet.projekte), Object.values(geraet.projekte)])
    : await c.query('select * from kern_befehl where seq > $1 order by seq limit $2', [seit, grenze])).rows.map(ausZeile));
}
/** Was ein Gerät von den Objekten hat, die erst mit ihrem Projekt kommen (`jeProjekt`): die dort geöffneten Projekte, je mit dem Stand des
 *  Protokolls, mit dem sie geladen wurden. */
export interface Geraetebestand { objekte: string[]; projekte: Record<string, number> }
export const jeProjektObjekte = (register: Modulregister): string[] => register.alleModelle.filter((m) => m.jeProjekt).map((m) => m.name);

/** Herkunft und Beleg je Feld einer gespeicherten Zeile – nur, wo es welche gibt. */
export function kennzeichen(z: Record<string, unknown>): { herkunft?: Record<string, string>; beleg?: Record<string, string>; seq: number } {
  const herkunft: Record<string, string> = {}, beleg: Record<string, string> = {};
  for (const [k, st] of Object.entries(z._stand as Record<string, Stand>)) { if (st.herkunft) herkunft[k] = st.herkunft; if (st.beleg) beleg[k] = st.beleg; }
  return { ...(Object.keys(herkunft).length ? { herkunft } : {}), ...(Object.keys(beleg).length ? { beleg } : {}), seq: zuletztGeaendert(z._stand) };
}
/** Der ganze Datenbestand auf einmal, soweit der Benutzer ihn sehen darf – für ein Gerät, das noch nichts hat.
 *  teil 'grund': ohne das, was erst mit dem Projekt aufs Gerät kommt (`jeProjekt`) · teil { projekt }: nur das, für dieses eine Projekt. */
export async function schnappschuss(db: Db, register: Modulregister, wer: Absender, teil?: 'grund' | { projekt: string }): Promise<{ stand: number; objekte: Record<string, Zeile[]> }> {
  let s = 0;
  return alsBenutzer(db, wer, async (c) => {
    const objekte: Record<string, Zeile[]> = {};
    for (const m of register.alleModelle) {
      if (teil && (teil === 'grund') === !!m.jeProjekt) continue;
      const r = typeof teil === 'object' ? await c.query(`select * from ${tabelle(m.name)} where ${spalte(m.projektFeld!)} = $1`, [teil.projekt]) : await c.query(`select * from ${tabelle(m.name)}`);
      objekte[m.name] = r.rows.map((z: Record<string, unknown>) => {
        const werte: Werte = {};
        for (const f of m.felder) werte[f.name] = z[f.name] as Werte[string];
        return { id: z.id as string, geloescht: z.geloescht as boolean, werte, ...kennzeichen(z) };
      });
    }
    return { stand: s, objekte };
  }, async (c) => {
    // Stand und Daten aus EINEM Schnappschuss der Datenbank (repeatable read) – ohne Sperre: früher hielt jeder
    // Schnappschuss die Protokoll-Sperre, dann warteten alle Leser und Schreiber aufeinander (100 Benutzer: 23 s).
    // Befehle laufen weiter nacheinander (Sperre in „bekannt“); höchstens einer ist gerade offen, und seine Nummer ist
    // größer als alle abgeschlossenen – alles bis zum gelesenen Stand ist also sicher im Schnappschuss.
    await c.query('set transaction isolation level repeatable read');
    s = (await c.query('select coalesce(max(seq), 0) as s from kern_befehl')).rows[0].s as number;
    return undefined;
  });
}
