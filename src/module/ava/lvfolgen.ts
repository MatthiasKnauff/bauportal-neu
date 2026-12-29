// Das LV folgt dem Gebäudemodell (Entscheidungen von Matthias, 24.12.2026, 17:45; Plan-Dokument, Punkt 6): Was aus dem Modell kommt – Leistung, Menge –,
// gehört dem Modell; Wortlaut, Preis, Reihenfolge und freie Positionen gehören dem LV. Vor dem Versand zieht der Server jedes LV von selbst nach (umstellbar je
// LV, Projekt, Büro), nach dem Versand kommt es auf Klick als Ergänzung dazu. Hat jemand im LV einen eigenen Text oder Preis, bleibt er: Was das Modell jetzt sagt,
// steht daneben, bis es entschieden ist. Reine Rechnung: auf dem Server (server/lvfolgen.ts) und im Browser (ui/lvfolge.tsx) gleich.
import type { Vorlage } from '../../kern/befehl';
import { istText } from '../../kern/lvarten';
import type { Werte } from '../../kern/modell';
import { abdruck, fp, quelleVon, standLesen, standVon, stellenText, type LvZeilePlan } from './lvplan';
import type { LvStand as Stand } from './lvstand';
import { MODELL } from './modellplan';
import { zeilenBefehle } from './lvzeilen';
import { selbstGeschaetzt } from '../kataloge/schaetzpreis';

type E = { id: string; werte: Werte };
/** Was an einer Position war, bevor sie dem Modell gefolgt ist – bis jemand es gesehen hat. langtext: nur der Fingerabdruck. weg: steht nicht mehr im Modell. */
export interface Vorher { zeit: string; neu?: true; weg?: true; kurztext?: string | null; langtext?: string; menge?: number | null; ep?: number | null }
/** Was das Modell sagt, wo im LV ein eigener Wert steht. */
export interface Sagt { kurztext?: string; langtext?: string; menge?: number; ep?: number }
/** Eine Position, die mit dem Modell entfallen und aus dem LV genommen ist (am LV gemerkt, bis es jemand gesehen hat). */
export interface Entfallen { id: string; oz: string; kurztext: string; menge: number | null; einheit: string; ep: number | null }
const json = <T>(t: unknown): T | null => { try { return t ? JSON.parse(String(t)) as T : null; } catch { return null; } };
export const vorherLesen = (w: Werte): Vorher | null => json<Vorher>(w.modell_vorher);
export const sagtLesen = (w: Werte): Sagt | null => json<Sagt>(w.modell_sagt);
export const entfallenLesen = (w: Werte): Entfallen[] => json<Entfallen[]>(w.modell_entfallen) ?? [];

/** Folgt ein LV von selbst? Solange es in Bearbeitung ist (`stand`: aus Versand, Angeboten und Auftrag, lvstand.ts – nicht das Feld) und niemand „auf Knopfdruck“ gewählt hat (`folgt`: der wirksame Wert aus LV, Projekt, Büro). */
export const folgtVonSelbst = (lv: E, stand: Stand, folgt: unknown): boolean => stand === 'bearbeitung' && !lv.werte.lv_weg && folgt !== 'knopf';
/** Ein LV des Projekts: seine lebenden Zeilen (ohne Nachträge), die gelöschten aus dem Modell, und der Plan des Modells in seiner Gliederung. */
export interface LvStand { lv: E; positionen: E[]; geloescht: E[]; plan: LvZeilePlan[] }
/** Was sich am LV ändert. `neu`, `anders`, `weg`: für den Satz darüber. */
export interface Folge { lv: E; neu: LvZeilePlan[]; anders: { p: E; z: LvZeilePlan; werte: Werte }[]; weg: E[]; befehle: (o: { neueKennung: () => string; jetzt: string; ergaenzung?: boolean }) => Vorlage[] }

/** Ein leeres Textfeld ist in der Datenbank '', im Befehl null. */
const oderNull = (v: unknown) => (v === '' || v === undefined ? null : v);
const zahl = (v: unknown): number | null => (v == null || v === '' ? null : Number(v));
const gruppeVon = (z: LvZeilePlan) => z.aufteilung || 'ohne Zuordnung';
/** Dieselbe Leistung in zwei verschieden gegliederten LVs. */
const leistung = (z: LvZeilePlan) => `${[...z.herkunft].sort().join(',')}|${z.katalog ?? z.kurztext}`;
const stellenVon = (p: E): Set<string> => new Set(String(p.werte.quelle_stellen ?? '').split(' ').filter(Boolean));

/** Welche Zeile des Modells zu welcher Position gehört: am Schlüssel, sonst an der Stelle – dieselbe Schicht am selben Bauteil, und wo ein ganz anderer
 *  Aufbau steht, dieselbe Gruppe am selben Bauteil, wenn es auf beiden Seiten nur eine gibt. So bleibt die Position mit ihrer OZ, wenn aus 16 cm 20 werden. */
function zuordnen(s: LvStand): Map<string, LvZeilePlan> {
  const aus = new Map<string, LvZeilePlan>(), M = s.positionen.filter((p) => quelleVon(p) === MODELL), je = new Map(s.plan.map((z) => [z.schluessel, z]));
  const vergeben = new Set<string>(), nimm = (p: E, z: LvZeilePlan) => { aus.set(p.id, z); vergeben.add(z.schluessel); };
  for (const p of M) { const z = je.get(String(p.werte.quelle)); if (z) nimm(p, z); }
  const frei = s.plan.filter((z) => z.art === 'normal' && !vergeben.has(z.schluessel)), ohne = M.filter((p) => !istText(p.werte.art) && !aus.has(p.id) && p.werte.quelle_stellen);
  const passt = (p: E, z: LvZeilePlan, art: '.' | '~') => { const da = stellenVon(p); return !vergeben.has(z.schluessel) && z.einheit === String(p.werte.einheit ?? '') && (z.stellen ?? []).some((x) => x.includes(art) && da.has(x)); };
  for (const p of ohne) { const z = frei.find((x) => passt(p, x, '.')); if (z) nimm(p, z); }
  for (const p of ohne) { if (aus.has(p.id)) continue; const L = frei.filter((x) => passt(p, x, '~')); if (L.length === 1 && ohne.filter((q) => !aus.has(q.id) && passt(q, L[0]!, '~')).length === 1) nimm(p, L[0]!); }
  // Titel und Aufbau-Hinweise gehen mit, wenn alles darunter an dieselbe neue Stelle gerückt ist
  const texte = new Map(s.plan.filter((z) => z.art !== 'normal' && !vergeben.has(z.schluessel)).map((z) => [z.schluessel, z]));
  for (const p of M) { if (!istText(p.werte.art) || aus.has(p.id)) continue;
    const k = String(p.werte.quelle), n = k.split('|').length, neu = new Set(M.filter((q) => aus.has(q.id) && String(q.werte.quelle).startsWith(`${k}|`)).map((q) => aus.get(q.id)!.schluessel.split('|').slice(0, n).join('|')));
    const z = neu.size === 1 ? texte.get([...neu][0]!) : undefined; if (z && !vergeben.has(z.schluessel)) nimm(p, z); }
  return aus;
}

/** Was an einer Position anders wird, weil das Modell es sagt. Leer: nichts. */
function unterschied(p: E, z: LvZeilePlan, jetzt: string): Werte {
  const w: Werte = {}, st = standLesen(p.werte.quelle_stand), sagt: Sagt = { ...sagtLesen(p.werte) }, alt = vorherLesen(p.werte), text = z.art !== 'normal', andere = String(p.werte.quelle) !== z.schluessel;
  const eigen = (f: 'kurztext' | 'langtext' | 'menge') => (st ? fp(f, p.werte[f]) !== st[f] : fp(f, p.werte[f]) !== fp(f, z[f])), quelleNeu = (f: 'kurztext' | 'langtext' | 'menge') => !st || fp(f, z[f]) !== st[f];
  for (const f of ['kurztext', 'langtext'] as const) {
    if (z.art === 'titel' && f === 'langtext') continue;
    if (String(p.werte[f] ?? '') === z[f]) delete sagt[f];
    else if (!eigen(f)) { w[f] = z[f] || null; delete sagt[f]; }
    else if (quelleNeu(f) && !text) sagt[f] = z[f];
  }
  if (!text && z.menge != null) {
    // Die Menge gehört dem Modell. Eine eigene gibt es nur aus der Zeit davor: Sie bleibt mit Hinweis stehen, bis entschieden ist
    if (zahl(p.werte.menge) === z.menge) delete sagt.menge;
    else if (alt?.weg || !eigen('menge')) { w.menge = z.menge; delete sagt.menge; }
    else if (quelleNeu('menge') || !p.werte.quelle_stellen) sagt.menge = z.menge;
    const menge = w.menge !== undefined ? w.menge : zahl(p.werte.menge);
    // die Belegstufe gehört zur Menge des Modells – neben einer eigenen steht keine
    const stufe = menge === z.menge ? z.stufe ?? null : null; if (stufe !== oderNull(p.werte.quelle_stufe)) w.quelle_stufe = stufe;
    if (menge === z.menge && String(p.werte.mengen_rechenweg ?? '') !== (z.rechenweg ?? '') && (w.menge !== undefined || z.rechenweg)) w.mengen_rechenweg = z.rechenweg ?? null;
  }
  if (andere) {
    w.quelle = z.schluessel;
    if ((z.katalog ?? null) !== oderNull(p.werte.katalog) && !text) {
      w.katalog = z.katalog ?? null;
      // der Preis gilt für eine Position: Mit einer anderen kommt ihr Schätzpreis – ein eigener bleibt stehen, mit Hinweis
      const ep = zahl(p.werte.ep), vomModell = ep == null || (p.werte.quelle_ep != null ? ep === zahl(p.werte.quelle_ep) : selbstGeschaetzt(p.werte));
      if (z.ep != null && ep !== z.ep) { if (vomModell) { w.ep = z.ep; if (p.werte.ep_herkunft) w.ep_herkunft = null; delete sagt.ep; } else sagt.ep = z.ep; }
    }
    if (!text && z.ep != null && zahl(p.werte.quelle_ep) !== z.ep) w.quelle_ep = z.ep;
  }
  if (standVon(z) !== String(p.werte.quelle_stand ?? '')) w.quelle_stand = standVon(z);
  if (z.stellen?.length && stellenText(z.stellen) !== String(p.werte.quelle_stellen ?? '')) w.quelle_stellen = stellenText(z.stellen);
  if (!text) {
    const s = Object.keys(sagt).length ? JSON.stringify(sagt) : null; if (s !== oderNull(p.werte.modell_sagt)) w.modell_sagt = s;
    // gemerkt ist der Stand, bevor es jemand gesehen hat; geht ein Wert auf ihn zurück, ist er nicht mehr geändert
    const v: Vorher = { ...(alt ?? { zeit: jetzt }) }; delete v.weg;
    if (alt?.weg) delete v.menge;
    for (const f of ['kurztext', 'menge', 'ep'] as const) if (w[f] !== undefined && !(alt?.weg && f === 'menge')) { if (!(f in v)) Object.assign(v, { [f]: oderNull(p.werte[f]) }); if (oderNull(v[f]) === oderNull(w[f])) delete v[f]; else v.zeit = jetzt; }
    if (w.langtext !== undefined) { v.langtext ??= abdruck(String(p.werte.langtext ?? '')); if (v.langtext === abdruck(String(w.langtext ?? ''))) delete v.langtext; else v.zeit = jetzt; }
    const vt = v.neu || Object.keys(v).length > 1 ? JSON.stringify(v) : null; if (vt !== oderNull(p.werte.modell_vorher)) w.modell_vorher = vt;
  }
  return w;
}
/** Hat jemand an einer Position etwas Eigenes eingetragen? Dann verschwindet sie nicht mit dem Modell. */
function unberuehrt(p: E, alle: E[]): boolean {
  const st = standLesen(p.werte.quelle_stand), ep = zahl(p.werte.ep);
  return !!st && !!p.werte.quelle_stellen && (['kurztext', 'langtext', 'menge'] as const).every((f) => fp(f, p.werte[f]) === st[f]) && (ep == null || ep === zahl(p.werte.quelle_ep) || selbstGeschaetzt(p.werte)) && !p.werte.modell_sagt
    && !alle.some((x) => x.werte.bezug === p.id || String(x.werte.zuschlag_auf ?? '').split(',').includes(p.id));
}

/** Alle LVs eines Projekts gegen das Modell: Was in jedem davon anders wird. Eine neue Leistung kommt in das eine LV, in dem ihr Leistungsbereich schon aus
 *  dem Modell steht – steht er in keinem oder in mehreren, ordnet sie niemand von selbst zu (`offen`: diese Leistungen, für „Gebäudemodell auf mehrere LVs“).
 *  Was jemand im LV gelöscht hat, kommt nicht wieder. */
export function lvFolgen(alle: LvStand[]): { folgen: Folge[]; offen: LvZeilePlan[] } {
  const mit = alle.map((s) => ({ s, zu: zuordnen(s) })).filter((x) => x.zu.size || x.s.positionen.some((p) => quelleVon(p) === MODELL));
  const schon = new Set<string>(), gruppen = new Map<string, Set<string>>();
  for (const { s, zu } of mit) for (const z of zu.values()) if (z.art === 'normal') { schon.add(leistung(z)); (gruppen.get(gruppeVon(z)) ?? gruppen.set(gruppeVon(z), new Set()).get(gruppeVon(z))!).add(s.lv.id); }
  const offen = new Map<string, LvZeilePlan>();
  const folgen = mit.map(({ s, zu }): Folge => {
    const da = new Set([...zu.values()].map((z) => z.schluessel)), vonHand = s.geloescht.filter((p) => !vorherLesen(p.werte)?.weg), zurueck = new Map(s.geloescht.filter((p) => vorherLesen(p.werte)?.weg).map((p) => [String(p.werte.quelle), p]));
    const nichtMehr = (z: LvZeilePlan) => vonHand.some((p) => p.werte.quelle === z.schluessel || (z.stellen ?? []).some((x) => x.includes('.') && stellenVon(p).has(x)));
    const neu = s.plan.filter((z) => z.art === 'normal' && !da.has(z.schluessel) && !schon.has(leistung(z)) && (zurueck.has(z.schluessel) || [...(gruppen.get(gruppeVon(z)) ?? [])].join() === s.lv.id) && !nichtMehr(z));
    const genommen = [...zu.values(), ...neu].filter((z) => z.art === 'normal').map((z) => z.schluessel);
    const texte = s.plan.filter((z) => z.art !== 'normal' && !da.has(z.schluessel) && neu.some((n) => n.schluessel.startsWith(`${z.schluessel}|`)));
    const M = s.positionen.filter((p) => quelleVon(p) === MODELL), ohne = M.filter((p) => !zu.has(p.id));
    const fort = ohne.filter((p) => !istText(p.werte.art) && !vorherLesen(p.werte)?.weg);
    return { lv: s.lv, neu, anders: [...zu].map(([id, z]) => ({ p: M.find((p) => p.id === id)!, z, werte: unterschied(M.find((p) => p.id === id)!, z, '') })).filter((x) => sichtbar(x.werte)), weg: fort,
      befehle: ({ neueKennung, jetzt, ergaenzung }) => {
        const aendern = [...zu].map(([id, z]) => ({ id, werte: unterschied(M.find((p) => p.id === id)!, z, jetzt) })).filter((x) => Object.keys(x.werte).length), loeschen: string[] = [], entfallen = entfallenLesen(s.lv.werte);
        if (ergaenzung) for (const x of aendern) if (sichtbar(x.werte)) x.werte.ergaenzung = true;
        for (const p of fort) {
          const v: Vorher = { ...(vorherLesen(p.werte) ?? {}), zeit: jetzt, weg: true };
          if (!ergaenzung && unberuehrt(p, s.positionen)) { loeschen.push(p.id); aendern.push({ id: p.id, werte: { modell_vorher: JSON.stringify(v) } }); entfallen.push({ id: p.id, oz: String(p.werte.oz ?? ''), kurztext: String(p.werte.kurztext ?? ''), menge: zahl(p.werte.menge), einheit: String(p.werte.einheit ?? ''), ep: zahl(p.werte.ep) }); }
          else aendern.push({ id: p.id, werte: { menge: 0, mengen_rechenweg: null, quelle_stufe: null, modell_vorher: JSON.stringify({ ...v, menge: v.menge !== undefined ? v.menge : zahl(p.werte.menge) }), ...(ergaenzung ? { ergaenzung: true } : {}) } });
        }
        // Titel und Aufbau-Hinweise, unter denen nichts mehr steht, gehen mit – solange niemand ihren Text geändert hat
        const weg = new Set(loeschen), leer = (p: E) => { const k = String(p.werte.quelle), st = standLesen(p.werte.quelle_stand); return !!st && fp('kurztext', p.werte.kurztext) === st.kurztext && !genommen.some((g) => g.startsWith(`${k}|`)) && !s.positionen.some((x) => x.id !== p.id && !weg.has(x.id) && !ohne.includes(x) && String(x.werte.oz ?? '').startsWith(`${String(p.werte.oz ?? '')}.`)); };
        if (loeschen.length) for (const p of ohne.filter((x) => istText(x.werte.art))) if (leer(p)) loeschen.push(p.id);
        // was das Modell genommen hatte, kommt mit ihm wieder: dieselbe Position mit ihrer Nummer – nach dem Versand als neue Position, ihre Nummer kann inzwischen eine andere haben
        const wieder = ergaenzung ? [] : neu.filter((z) => zurueck.has(z.schluessel)), wiederIds = new Set(wieder.map((z) => zurueck.get(z.schluessel)!.id)), wiederDa = new Set(neu.flatMap((z) => zurueck.get(z.schluessel)?.id ?? []));
        const holen = wieder.flatMap((z): Vorlage[] => { const p = zurueck.get(z.schluessel)!, w = unterschied(p, z, jetzt); return [{ objekt: 'lv_position', art: 'wiederherstellen', objektId: p.id }, ...(Object.keys(w).length ? [{ objekt: 'lv_position', art: 'aendern' as const, objektId: p.id, werte: w }] : [])]; });
        const titelZurueck = ergaenzung ? [] : texte.filter((z) => s.geloescht.some((p) => p.werte.quelle === z.schluessel && istText(p.werte.art)));
        for (const z of titelZurueck) holen.unshift({ objekt: 'lv_position', art: 'wiederherstellen', objektId: s.geloescht.find((p) => p.werte.quelle === z.schluessel)!.id });
        const lebend = [...s.positionen, ...s.geloescht.filter((p) => wiederIds.has(p.id) || titelZurueck.some((z) => z.schluessel === p.werte.quelle))];
        const reihe = new Map(s.plan.map((z, i) => [z.schluessel, i])), dazu = [...texte.filter((z) => !titelZurueck.includes(z)), ...neu.filter((z) => !wieder.includes(z))].sort((a, b) => reihe.get(a.schluessel)! - reihe.get(b.schluessel)!);
        const b = zeilenBefehle(s.lv, lebend, { neu: dazu, aendern, loeschen, neueKennung, nummernFest: !!ergaenzung, dazu: (z) => ({ ...(z.art === 'normal' ? { modell_vorher: JSON.stringify({ zeit: jetzt, neu: true } satisfies Vorher) } : {}), ...(ergaenzung ? { ergaenzung: true } : {}) }) });
        const jetztWeg = entfallen.filter((x) => !wiederDa.has(x.id)), et = jetztWeg.length ? JSON.stringify(jetztWeg) : null;
        return [...holen, ...b, ...(et !== oderNull(s.lv.werte.modell_entfallen) ? [{ objekt: 'lv', art: 'aendern' as const, objektId: s.lv.id, werte: { modell_entfallen: et } }] : [])];
      } };
  });
  for (const { s } of mit) for (const z of s.plan) if (z.art === 'normal' && !schon.has(leistung(z)) && !folgen.some((f) => f.neu.some((n) => leistung(n) === leistung(z)))) offen.set(leistung(z), z);
  return { folgen, offen: [...offen.values()] };
}
/** Sieht man die Änderung im LV? (Der gemerkte Stand der Quelle allein ist keine.) */
const sichtbar = (w: Werte): boolean => ['kurztext', 'langtext', 'menge', 'ep', 'modell_sagt'].some((k) => w[k] !== undefined);

/** Die Antworten auf „Dein Text und das Modell“: den Wert des Modells nehmen, oder der eigene stimmt. */
export const modellNehmen = (w: Werte): Werte => { const s = sagtLesen(w) ?? {}; return { ...s, ...(s.ep != null ? { ep_herkunft: null } : {}), modell_sagt: null }; };
export const eigenerStimmt = (): Werte => ({ modell_sagt: null });
/** Eine Position, die nicht mehr im Modell steht, als freie Position behalten – mit der Menge von vorher. */
export const alsFreie = (w: Werte): Werte => { const v = vorherLesen(w); return { quelle: null, quelle_stand: null, quelle_stellen: null, quelle_stufe: null, quelle_ep: null, modell_vorher: null, modell_sagt: null, ...(v?.menge != null ? { menge: v.menge } : {}) }; };
/** Gesehen: Die Hinweise auf Geändertes gehen; was nicht mehr im Modell steht, bleibt gekennzeichnet, bis es entschieden ist. */
export const gesehen = (positionen: E[], lv: E): Vorlage[] => [...positionen.filter((p) => p.werte.modell_vorher && !vorherLesen(p.werte)?.weg).map((p) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: p.id, werte: { modell_vorher: null } })),
  ...(lv.werte.modell_entfallen ? [{ objekt: 'lv', art: 'aendern' as const, objektId: lv.id, werte: { modell_entfallen: null } }] : [])];
