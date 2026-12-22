// Befehlsprotokoll: der einzige Weg, auf dem sich Daten ändern.
import type { Modulregister } from '../kern/modul';
import { BEFEHL_ARTEN, herkunftsfelder, type Befehl, type Protokolliert, type Ueberschrieben, type Zeile } from '../kern/befehl';
import { Eingabefehler, KENNUNG as UUID, naechsteLaufnummer, ohneNullen, pruefeWerte, type ObjektModell, type Werte } from '../kern/modell';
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
  if (b.werte !== undefined && JSON.stringify(b.werte).includes('\\u0000')) throw new Ablehnung('Ein Text enthält ungültige Zeichen (Nullzeichen) – bitte neu einlesen');
  if (b.herkunft !== undefined && (typeof b.herkunft !== 'string' || !/^[a-z_]{1,20}$/.test(b.herkunft))) throw new Ablehnung('Ungültige Herkunft');
  if (b.herkunftFelder !== undefined && !(Array.isArray(b.herkunftFelder) && b.herkunftFelder.every((k) => typeof k === 'string'))) throw new Ablehnung('Ungültige Felder zur Herkunft');
  if (b.beleg !== undefined && (typeof b.beleg !== 'string' || !UUID.test(b.beleg))) throw new Ablehnung('Ungültiger Beleg');
  return { id: b.id, objekt: b.objekt, art: b.art!, objektId: b.objektId, werte: b.werte, gesehen, ...(b.herkunft ? { herkunft: b.herkunft } : {}), ...(b.beleg ? { beleg: b.beleg } : {}),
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
async function fuehreAus(c: Verbindung, register: Modulregister, wer: Absender, roh: unknown, offen: Offen, folge = false): Promise<Protokolliert> {
  const b = pruefeBefehl(roh);
  const m: ObjektModell | undefined = register.modell(b.objekt);
  if (!m) throw new Ablehnung(`Unbekannte Objektart „${b.objekt}“`);
  const t = tabelle(m.name);
  const alle = [...(regeln.get(m.name)?.values() ?? [])];
  if (m.einzeln && b.objektId !== m.einzeln) throw new Ablehnung(`${m.titel} gibt es nur einmal`);
  if (m.einzeln && b.art === 'loeschen') throw new Ablehnung(`${m.titel} lässt sich nicht löschen`);
    const vorher = (await c.query(`select * from ${t} where id = $1`, [b.objektId])).rows[0] as Record<string, unknown> | undefined;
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
    for (const r of alle) await r.vor?.(c, b, vorher, werte, folge);
    // Herkunft und Beleg gelten für das, was der Absender geliefert hat (und was nicht leer ist) – nicht für ergänzte Vorgaben
    const geliefert = new Set(Object.keys((b.werte ?? {}) as object));
    const herkunftFelder = (b.herkunft || b.beleg) && werte ? herkunftsfelder({ art: b.art, werte, herkunftFelder: b.herkunftFelder }).filter((k) => geliefert.has(k)) : undefined;
    // nur für eine Person (eigenFeld): sie bekommt den Befehl auch, wenn das Programm für sie schreibt (z. B. genehmigter Urlaub)
    const fuerId = m.eigenFeld ? (werte?.[m.eigenFeld] ?? vorher?.[m.eigenFeld] ?? null) : null;
    const projektId = !m.projektFeld ? null : m.projektFeld === 'id' ? b.objektId : (werte?.[m.projektFeld] ?? vorher?.[m.projektFeld] ?? null);

    try {
      const p = await c.query(
        `insert into kern_befehl (id, benutzer_id, benutzer_name, objekt, art, objekt_id, werte, ueberschrieben, projekt_id, herkunft, herkunft_felder, fuer_id, beleg)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning seq, zeit`,
        [b.id, wer.id, wer.name, m.name, b.art, b.objektId, werte ? JSON.stringify(werte) : null, ueberschrieben ? JSON.stringify(ueberschrieben) : null, projektId, b.herkunft ?? null, herkunftFelder ?? null, fuerId, b.beleg ?? null],
      );
      const eintrag: Protokolliert = { ...b, werte, ueberschrieben, seq: p.rows[0].seq, zeit: (p.rows[0].zeit as Date).toISOString(), benutzerId: wer.id, benutzerName: wer.name, gesehen: 0, ...(herkunftFelder ? { herkunftFelder } : {}) };

      if (b.art === 'anlegen' || b.art === 'aendern') {
        const namen = Object.keys(werte!);
        const marke: Record<string, Stand> = {};
        const gekennzeichnet = herkunftFelder ? new Set(herkunftFelder) : null;
        for (const k of namen) marke[k] = { seq: eintrag.seq, von: wer.id, name: wer.name,
          ...(gekennzeichnet?.has(k) && b.herkunft ? { herkunft: b.herkunft } : {}), ...(gekennzeichnet?.has(k) && b.beleg ? { beleg: b.beleg } : {}) };
        if (b.art === 'anlegen') {
          const sp = ['id', '_stand', ...namen.map(spalte)];
          const pl = sp.map((_, i) => `$${i + 1}`);
          await c.query(`insert into ${t} (${sp.join(',')}) values (${pl.join(',')})`, [b.objektId, JSON.stringify(marke), ...namen.map((k) => werte![k])]);
        } else if (namen.length) {
          const set = namen.map((k, i) => `${spalte(k)} = $${i + 3}`);
          await c.query(`update ${t} set _stand = _stand || $2::jsonb, ${set.join(',')} where id = $1`, [b.objektId, JSON.stringify(marke), ...namen.map((k) => werte![k])]);
        }
      } else {
        await c.query(`update ${t} set geloescht = $2 where id = $1`, [b.objektId, b.art === 'loeschen']);
      }
      for (const r of alle) for (const f of (await r.nach?.(c, b, vorher, werte)) ?? []) await fuehreAus(c, register, wer, f, offen, true);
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
    const je = e.je.map((k) => (k in werte ? werte[k] : vorher?.[k]) ?? null);
    const andere = (await c.query(`select ${spalte(f.name)} as v from ${tabelle(m.name)} where not geloescht and id <> $1 and ${e.je.map((k, i) => `${spalte(k)} is not distinct from $${i + 2}`).join(' and ')}`,
      [id, ...je])).rows.map((r) => r.v as unknown);
    const wert = ohneNullen(werte[f.name]);
    if (!wert) { if (neu && e.fortlaufend) werte[f.name] = naechsteLaufnummer(andere, e.fortlaufend); continue; }
    if (andere.some((v) => ohneNullen(v) === wert)) throw new Eingabefehler({ [f.name]: `${f.titel} ${String(werte[f.name])} ist hier schon vergeben – frei ist ${naechsteLaufnummer(andere, e.fortlaufend ?? 1)}` });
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

/** Mehrere Befehle als ein Vorgang: alle oder keiner. Der erste Befehl trägt die Kennung des Vorgangs. Am Ende läuft, was Regeln dorthin
 *  gestellt haben (amEnde) – jede Arbeit einmal; ihre Folgebefehle können selbst wieder Arbeit ans Ende stellen. */
export async function vorgangAusfuehren(db: Db, register: Modulregister, wer: Absender, befehle: Befehl[]): Promise<Protokolliert> {
  return alsBenutzer(db, wer, async (c) => {
    const offen: Offen = new Map();
    let erster!: Protokolliert;
    for (const [i, b] of befehle.entries()) { const p = await fuehreAus(c, register, wer, b, offen); if (i === 0) erster = p; }
    for (let runde = 0; offen.size; runde++) {
      // Regeln, die sich gegenseitig immer wieder anstoßen, sind ein Fehler im Programm – der Vorgang wird dann ganz abgelehnt
      if (runde === 10) throw new Error(`Die Regeln am Ende des Vorgangs kommen nicht zur Ruhe: ${[...offen.keys()].join(', ')}`);
      const jetzt = [...offen.values()];
      offen.clear();
      for (const { tun, gegenstaende } of jetzt) for (const folge of await tun(c, [...gegenstaende])) await fuehreAus(c, register, wer, folge, offen, true);
    }
    return erster;
  }, bekannt(befehle[0]!.id));
}
export async function stand(db: Db): Promise<number> {
  return (await db.query('select coalesce(max(seq), 0) as s from kern_befehl')).rows[0].s as number;
}

/** Alle Befehle nach einem Protokollstand, in Reihenfolge – nur die, die der Benutzer sehen darf. */
export async function befehleSeit(db: Db, wer: Absender, seit: number, grenze = 5000): Promise<Protokolliert[]> {
  return alsBenutzer(db, wer, async (c) =>
    (await c.query('select * from kern_befehl where seq > $1 order by seq limit $2', [seit, grenze])).rows.map(ausZeile));
}

/** Der ganze Datenbestand auf einmal, soweit der Benutzer ihn sehen darf – für ein Gerät, das noch nichts hat. */
export async function schnappschuss(db: Db, register: Modulregister, wer: Absender): Promise<{ stand: number; objekte: Record<string, Zeile[]> }> {
  let s = 0;
  return alsBenutzer(db, wer, async (c) => {
    const objekte: Record<string, Zeile[]> = {};
    for (const m of register.alleModelle) {
      const r = await c.query(`select * from ${tabelle(m.name)}`);
      objekte[m.name] = r.rows.map((z: Record<string, unknown>) => {
        const werte: Werte = {};
        for (const f of m.felder) werte[f.name] = z[f.name] as Werte[string];
        const herkunft: Record<string, string> = {}, beleg: Record<string, string> = {};
        for (const [k, st] of Object.entries(z._stand as Record<string, Stand>)) { if (st.herkunft) herkunft[k] = st.herkunft; if (st.beleg) beleg[k] = st.beleg; }
        return { id: z.id as string, geloescht: z.geloescht as boolean, werte, ...(Object.keys(herkunft).length ? { herkunft } : {}), ...(Object.keys(beleg).length ? { beleg } : {}) };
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
