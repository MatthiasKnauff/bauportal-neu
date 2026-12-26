// Die abgeleitete Darstellung am Server (Entscheidungen 37 und 40 vom 22./23.12.2026): Die Felder der Bausteine, die der Beipackzettel als
// „errechnet“ kennzeichnet, schreibt nur das Programm – aus den Aussagen und Beziehungen, die am Baustein hängen. Ändert sich eine Aussage,
// eine Beziehung oder ein Beleg, rechnet der Server am Ende des Vorgangs die berührten Bausteine neu (einmal, für alle zusammen) und schreibt,
// was sich geändert hat – mit der Herkunft „aussage“ und dem Beleg der geltenden Aussage am Feld.
// Ein Feld, zu dem nichts gesagt ist, bleibt, wie es ist: Bausteine ohne Aussagen (Eingänge, die noch nicht umgestellt sind) werden nicht berührt.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import { Eingabefehler, leerwert, type ObjektModell, type Werte } from '../kern/modell';
import { gebaeudemodell } from '../module/gebaeudemodell/beipackzettel';
import { aussagenAusZeilen, belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { beziehungenAlsAussagen, darstellung } from '../module/gebaeudewissen/darstellung';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { tabelle, type Verbindung } from './db';
import { Ablehnung, regelAnmelden, type Nacharbeit } from './protokoll';

/** Herkunft der Felder, die aus den Aussagen errechnet sind. */
export const AUSSAGE = 'aussage';
/** Die Bausteine mit errechneten Feldern, nach Name. */
export const ERRECHNETE = new Map<string, ObjektModell>(gebaeudemodell.objekte.filter((m) => m.felder.some((f) => f.errechnet)).map((m) => [m.name, m]));

type Zeile = Record<string, unknown> & { id: string };
const gleich = (a: unknown, b: unknown) => (typeof b === 'number' ? a != null && Number(a) === b : (a ?? '') === (b ?? ''));

/** Die Belege, die an den Feldern einer gespeicherten Zeile stehen. */
export const belegeJeFeld = (z: Record<string, unknown>): Record<string, string> => Object.fromEntries(Object.entries((z._stand ?? {}) as Record<string, { beleg?: string }>).flatMap(([feld, x]) => (x.beleg ? [[feld, x.beleg]] : [])));
/** Befehle, die an die Felder einer geführten Zeile den Beleg schreiben, aus dem ihr Wert kommt (null: keiner) – nur, wo ein anderer steht.
 *  Ein Befehl trägt einen Beleg: je Beleg ein Befehl, mit dem Wert, der ohnehin dasteht. */
export function belegBefehle(kopf: { objekt: string; objektId: string; herkunft: string }, werte: Werte, soll: Record<string, string | null>, ist: (feld: string) => string | null): Befehl[] {
  const je = new Map<string, Werte>();
  for (const [feld, beleg] of Object.entries(soll)) if ((beleg ?? null) !== ist(feld)) (je.get(beleg ?? '') ?? je.set(beleg ?? '', {}).get(beleg ?? '')!)[feld] = werte[feld] ?? null;
  return [...je].map(([beleg, w]) => ({ ...kopf, id: randomUUID(), art: 'aendern', werte: w, ...(beleg ? { beleg } : {}) }) as Befehl);
}
/** Die errechneten Felder der genannten Bausteine („art:kennung“; „beleg:kennung“ meint alles, was an diesem Beleg hängt) – als Folgebefehle. */
export async function darstellungNachfuehren(c: Pick<Verbindung, 'query'>, gegenstaende: string[]): Promise<Befehl[]> {
  const lies = async (sql: string, werte: unknown[]) => (await c.query(sql, werte)).rows as Zeile[];
  const je = new Map<string, Set<string>>(), dazu = (art: unknown, id: unknown) => { if (typeof art === 'string' && typeof id === 'string' && ERRECHNETE.has(art)) (je.get(art) ?? je.set(art, new Set()).get(art)!).add(id); };
  const belegIds: string[] = [];
  for (const g of gegenstaende) { const i = g.indexOf(':'), art = g.slice(0, i), id = g.slice(i + 1); if (art === 'beleg') belegIds.push(id); else dazu(art, id); }
  if (belegIds.length) {
    for (const z of await lies('select traeger_art as art, traeger as id from o_angabe where beleg = any($1) and traeger is not null and not geloescht', [belegIds])) dazu(z.art, z.id);
    for (const z of await lies('select von_art as art, von as id from o_beziehung where beleg = any($1) and not geloescht', [belegIds])) dazu(z.art, z.id);
  }
  const befehle: Befehl[] = [];
  for (const [art, menge] of je) {
    const m = ERRECHNETE.get(art)!, ids = [...menge];
    const zeilen = await lies(`select * from ${tabelle(art)} where id = any($1) and not geloescht`, [ids]);
    if (!zeilen.length) continue;
    const angaben = await lies('select * from o_angabe where traeger = any($1) and not geloescht', [ids]);
    const beziehungen = await lies('select * from o_beziehung where von = any($1) and not geloescht', [ids]);
    const brauchtBeleg = [...new Set([...angaben, ...beziehungen].map((z) => z.beleg as string))];
    const belege = belegeAusZeilen(brauchtBeleg.length ? (await lies('with recursive k as (select * from o_beleg where id = any($1) and not geloescht union select b.* from o_beleg b join k on b.id = k.loest_ab where not b.geloescht) select * from k', [brauchtBeleg])).map((z) => ({ id: z.id, werte: z as Werte })) : []);
    const alle = [...aussagenAusZeilen(angaben.map((z) => ({ id: z.id, werte: z as Werte })), belege), ...beziehungenAlsAussagen(m, beziehungen.map((z) => ({ id: z.id, werte: z as Werte })), belege)];
    for (const z of zeilen) {
      // Zeilen, die das Programm aus anderem führt (aus den Aussagen zum Gebäude, aus dem Raumbuch), rechnen ihre Regeln – nicht diese
      const kennung = String(z.kennung ?? ''); if (istGefuehrt(kennung)) continue;
      const soll = darstellung(m, z.id, alle), stand = (z._stand ?? {}) as Record<string, { herkunft?: string; beleg?: string }>;
      const jeBeleg = new Map<string, Werte>();   // ein Befehl trägt einen Beleg: je Beleg ein Befehl ('' = ohne)
      for (const f of m.felder) {
        if (!f.errechnet) continue;
        const s = soll.get(f.name), marke = stand[f.name];
        // nichts (mehr) gesagt: ein Feld, das aus einer Aussage kam, wird leer; alles andere bleibt
        const ziel = s ?? (marke?.herkunft === AUSSAGE ? { wert: leerwert(f) } : null);
        if (!ziel || (gleich(z[f.name], ziel.wert) && marke?.herkunft === AUSSAGE && (marke.beleg ?? '') === (ziel.beleg ?? ''))) continue;
        const b = ziel.beleg ?? ''; (jeBeleg.get(b) ?? jeBeleg.set(b, {}).get(b)!)[f.name] = ziel.wert;
      }
      for (const [beleg, werte] of jeBeleg) befehle.push({ id: randomUUID(), objekt: art, art: 'aendern', objektId: z.id, werte, herkunft: AUSSAGE, ...(beleg ? { beleg } : {}) } as Befehl);
      // Pflicht-Verbindungen (Raum im Geschoss, Schicht im Aufbau …): Am Ende des Vorgangs muss eine gelten – aus einer Beziehung oder im Feld
      const dann = Object.assign({}, ...jeBeleg.values()) as Werte;
      for (const f of m.felder) if (f.errechnet && f.pflicht && ((f.name in dann ? dann[f.name] : z[f.name]) ?? '') === '')
        throw new Eingabefehler({ [f.name]: `„${f.titel}“ darf nicht leer sein` });
    }
  }
  return befehle;
}

const arbeit = (...gegenstaende: (string | null)[]): Nacharbeit | null => {
  const g = gegenstaende.filter((x): x is string => !!x);
  return g.length ? { schluessel: 'darstellung', gegenstand: g, tun: darstellungNachfuehren } : null;
};
const baustein = (art: unknown, id: unknown) => (typeof art === 'string' && art && typeof id === 'string' && id ? `${art}:${id}` : null);

/** Die Sperre (Punkte 37 und 40): Ein errechnetes Feld schreibt nur das Programm. Was ein Gerät oder ein Eingang über das Gebäude sagt, kommt als
 *  Aussage oder Beziehung mit Beleg – ein Befehl, der den Wert selbst ins Feld schreibt, wird abgelehnt. Zwei Fälle betreffen nur Werte von
 *  früher, zu denen es noch keine Aussage gibt: Sie lassen sich leeren, und Rückgängig holt zurück, was an dem Feld schon einmal stand. */
async function nurErrechnet(m: ObjektModell, c: Pick<Verbindung, 'query'>, b: Befehl, vorher: Record<string, unknown> | undefined): Promise<void> {
  const leer = (w: unknown) => w === undefined || w === null || w === '' || (w === false && b.art === 'anlegen');
  const gefuehrt = istGefuehrt(vorher?.kennung ?? b.werte?.kennung), stand = (vorher?._stand ?? {}) as Record<string, { herkunft?: string }>;
  for (const f of m.felder) {
    if (!f.errechnet || !b.werte || !(f.name in b.werte)) continue;
    const w = b.werte[f.name];
    if (b.art === 'anlegen' && leer(w)) continue;
    if (gefuehrt) throw new Ablehnung(`„${f.titel}“ rechnet das Bauportal hier selbst – ändern lässt sich der Wert dort, wo er herkommt`);
    if (b.art === 'aendern' && stand[f.name]?.herkunft !== AUSSAGE) {
      if (leer(w)) continue;
      if (b.vorgang?.startsWith('r:') && (await c.query('select 1 from kern_befehl where objekt = $1 and objekt_id = $2 and werte -> $3 = $4::jsonb limit 1', [m.name, b.objektId, f.name, JSON.stringify(w)])).rowCount) continue;
    }
    throw new Ablehnung(`„${f.titel}“ folgt aus den Aussagen zum Gebäude – der Wert braucht einen Beleg`);
  }
}

export function darstellungRegelnAnmelden(): void {
  for (const m of ERRECHNETE.values()) regelAnmelden(m.name, 'nur errechnet', { vor: async (c, b, vorher, _werte, folge) => { if (!folge) await nurErrechnet(m, c, b, vorher); } });
  // eine Aussage: ihr Träger – vorher und nachher (sie kann umgehängt, gelöscht, wiederhergestellt werden)
  regelAnmelden('angabe', 'darstellung', { amEnde: (_b, vorher, werte) => arbeit(baustein(werte?.traeger_art ?? vorher?.traeger_art, werte?.traeger ?? vorher?.traeger), baustein(vorher?.traeger_art, vorher?.traeger)) });
  // eine Beziehung: der Baustein, von dem sie ausgeht
  regelAnmelden('beziehung', 'darstellung', { amEnde: (_b, vorher, werte) => arbeit(baustein(werte?.von_art ?? vorher?.von_art, werte?.von ?? vorher?.von), baustein(vorher?.von_art, vorher?.von)) });
  // ein Baustein mit einer Pflicht-Verbindung entsteht (oder sie wird geändert): Am Ende des Vorgangs wird sie errechnet und geprüft
  for (const m of ERRECHNETE.values()) {
    const pflicht = m.felder.filter((f) => f.errechnet && f.pflicht).map((f) => f.name);
    if (pflicht.length) regelAnmelden(m.name, 'darstellung', { amEnde: (b, _vorher, werte) => (b.art === 'anlegen' || b.art === 'wiederherstellen' || (b.art === 'aendern' && pflicht.some((k) => k in (werte ?? {}))) ? arbeit(`${m.name}:${b.objektId}`) : null) });
  }
  // ein Beleg ändert seine Stufe oder geht: Alles, was an ihm hängt, kann anders gelten
  regelAnmelden('beleg', 'darstellung', { amEnde: (b) => (b.art === 'anlegen' ? null : arbeit(`beleg:${b.objektId}`)) });
}
