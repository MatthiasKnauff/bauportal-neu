// Der Terminplan folgt dem Gebäudemodell (Entscheidung von Matthias, 24.12.2026: von selbst oder auf Knopfdruck, umstellbar; was von Hand gesetzt ist, bleibt).
// Verglichen wird, was aus dem Modell folgt (ausmodell.ts), mit den Balken, die daraus schon dastehen. Was das Programm in ein Feld geschrieben hat, sagt die
// Herkunft: Ein Feld, das jemand geändert hat, gehört ihm. Ein Balken oder Pfeil, den jemand gelöscht hat, kommt nicht wieder. Reine Rechnung: auf dem Server
// (server/planfolgen.ts) und im Browser (ui/planmodell.tsx) gleich.
import type { Vorlage } from '../../kern/befehl';
import type { Werte } from '../../kern/modell';
import { AUS_MODELL, dazuLesen, istAusModell, planAusModell, tageAus, type Planquelle, type Plansoll, type SollVorgang } from './ausmodell';

type E = { id: string; werte: Werte };
/** Eine Zeile mit der Auskunft, ob ein Feld noch so dasteht, wie das Programm es geschrieben hat. */
export type Gefuehrt = E & { gefuehrt: (feld: string) => boolean };
/** Herkunft der Felder, die aus dem Gebäudemodell kommen. */
export const MODELL_HERKUNFT = 'gebaeudemodell';
const leer = (v: unknown) => v == null || v === '' || v === false;
/** … so sagt es ihre Herkunft. Wer ein Feld leert, bekommt wieder, was aus dem Modell folgt. */
export const alsGefuehrt = (z: E, herkunft: (feld: string) => string | undefined): Gefuehrt => ({ id: z.id, werte: z.werte, gefuehrt: (feld) => leer(z.werte[feld]) || herkunft(feld) === MODELL_HERKUNFT });
/** Wer am Projekt beteiligt ist, mit der Aufgabe (dem Gewerk). */
export interface Beteiligt { kontakt: string; name: string; aufgabe: string }
/** Die Firma zu einem Gewerk: Beteiligte des Projekts, deren Aufgabe dazu passt. */
export const firmaZu = (L: Beteiligt[], gewerk: string): Beteiligt | undefined => { const g = gewerk.toLowerCase(); return g ? L.find((f) => f.aufgabe && f.aufgabe.toLowerCase().includes(g)) : undefined; };
/** Eine Version des Bauzeitenplans: lebende Zeilen, und die gelöschten, die aus dem Modell kamen. */
export interface PlanStand { projekt: string; version: string; zeitplan: E; vorgaenge: Gefuehrt[]; geloescht: E[]; verbindungen: Gefuehrt[]; verbindungenGeloescht: E[] }

/** Was an einem Balken war, bevor er dem Modell gefolgt ist – bis es jemand gesehen hat. weg: steht nicht mehr im Modell, bleibt aber, weil jemand etwas eingetragen hat. */
export interface PlanVorher { zeit: string; neu?: true; weg?: true; name?: string; dauer?: number }
export interface PlanEntfallen { name: string; dauer: number }
const json = <T>(t: unknown): T | null => { try { return t ? JSON.parse(String(t)) as T : null; } catch { return null; } };
export const planVorher = (w: Werte): PlanVorher | null => json<PlanVorher>(w.modell_vorher);
export const planEntfallen = (w: Werte | undefined): PlanEntfallen[] => json<PlanEntfallen[]>(w?.modell_entfallen) ?? [];
/** Folgt ein Plan von selbst? Ja, solange niemand „auf Knopfdruck“ gewählt hat (`folgt`: der wirksame Wert aus Plan, Projekt, Büro). */
export const planFolgtVonSelbst = (folgt: unknown): boolean => folgt !== 'knopf';

export interface PlanFolge {
  soll: Plansoll; neu: SollVorgang[]; anders: { v: Gefuehrt; werte: Werte }[]; weg: Gefuehrt[];
  /** Ändert sich etwas, das man sieht? (Pfeile, Stunden und Reihenfolge allein sind keine Meldung.) */ sichtbar: boolean;
  /** `still`: ohne zu merken, was vorher war – die Person hat es eben selbst so gewählt */ befehle: (o: { neueKennung: () => string; jetzt: string; beteiligte?: Beteiligt[]; still?: boolean }) => Vorlage[];
}

/** Hat jemand an einem Balken etwas eingetragen? Dann verschwindet er nicht mit dem Modell. */
const eigenes = (v: Gefuehrt): boolean => ['name', 'dauer', 'leute', 'gewerk', 'firma', 'unternehmer', 'notiz', 'anfang_nicht_vor', 'unterbrechung', 'farbe'].some((f) => !v.gefuehrt(f)) || Number(v.werte.ueberzug ?? 0) > 0 || Number(v.werte.fortschritt ?? 0) > 0;
/** Was beim Anlegen nur gesetzt wird, nicht aus dem Modell kommt. */
const OHNE_HERKUNFT = new Set(['projekt', 'version', 'ebene', 'fortschritt', 'kennung', 'modell_vorher', 'von', 'nach']);
const quellenText = (s: SollVorgang) => (s.quellen.length ? JSON.stringify(s.quellen) : null);
const kante = (von: string, nach: string) => `${von}>${nach}`;

/** Die neue Reihenfolge der Zeilen: Hat niemand eigene Zeilen dazwischen und niemand umsortiert, gilt die des Plans; sonst bleibt alles stehen, und Neues kommt hinter seinen Vorgänger. */
function reihenfolge(da: Gefuehrt[], soll: string[], ids: Map<string, string>, fort: Set<string>): string[] {
  const vorhanden = da.filter((v) => !fort.has(v.id)).sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0)), sollIds = soll.map((k) => ids.get(k)!);
  const fremd = vorhanden.some((v) => !sollIds.includes(v.id)), umsortiert = vorhanden.some((v) => sollIds.includes(v.id) && !v.gefuehrt('reihe'));
  if (!fremd && !umsortiert) return sollIds;
  const aus = vorhanden.map((v) => v.id);
  sollIds.forEach((id, i) => { if (aus.includes(id)) return; const vor = sollIds.slice(0, i).reverse().find((x) => aus.includes(x)); aus.splice(vor ? aus.indexOf(vor) + 1 : 0, 0, id); });
  return aus;
}

/** Aus derselben Quelle mit denselben Vorgaben kommt derselbe Plan – einmal gerechnet (im Browser fragen ihn Reiter, Band und Klick zugleich). */
const RECHNUNGEN = new WeakMap<Planquelle, Map<string, Plansoll>>();
const gerechnet = (q: Planquelle, schluessel: string, rechnen: () => Plansoll): Plansoll => { const m = RECHNUNGEN.get(q) ?? RECHNUNGEN.set(q, new Map()).get(q)!; let p = m.get(schluessel); if (!p) m.set(schluessel, p = rechnen()); return p; };

/** Der Plan gegen das Modell. */
export function planFolgen(s: PlanStand, q: Planquelle): PlanFolge {
  const je = new Map(s.vorgaenge.filter((v) => istAusModell(v.werte.kennung)).map((v) => [String(v.werte.kennung), v])), vonHandWeg = new Set(s.geloescht.map((v) => String(v.werte.kennung ?? '')).filter((k) => istAusModell(k) && !je.has(k)));
  // von Hand gesetzt – und was fertig ist, dauert so lange, wie es gedauert hat
  const fest = (v: Gefuehrt, feld: string) => !v.gefuehrt(feld) || (feld === 'dauer' && Number(v.werte.fortschritt ?? 0) >= 100);
  const hand = (feld: string) => (k: string): number | null => { const v = je.get(k); return v && fest(v, feld) && v.werte[feld] != null ? Number(v.werte[feld]) : null; };
  const leute = hand('leute'), dauern = hand('dauer'), dazu = String(s.zeitplan.werte.dazu ?? '');
  const soll = gerechnet(q, JSON.stringify([dazu, [...je.keys()].map((k) => [k, leute(k), dauern(k)]).filter((x) => x[1] !== null || x[2] !== null).sort(), [...vonHandWeg].sort()]), () => planAusModell(q, dazuLesen(dazu), leute, dauern, (k) => vonHandWeg.has(k)));
  const neu = soll.vorgaenge.filter((x) => !je.has(x.kennung)), kennungen = new Set(soll.vorgaenge.map((x) => x.kennung));
  const fortAlle = [...je.values()].filter((v) => !kennungen.has(String(v.werte.kennung))), fort = fortAlle.filter((v) => !eigenes(v)), bleibt = fortAlle.filter((v) => eigenes(v) && !planVorher(v.werte)?.weg);
  const unterschied = (x: SollVorgang, v: Gefuehrt, jetzt: string): Werte => {
    const w: Werte = {}, ziel: Werte = { name: x.name, gewerk: x.gewerk, abschnitt: x.phase, teil: x.teil, dauer: x.dauer, stunden: x.stunden, leute: x.leute, aus_modell: quellenText(x) };
    for (const [f, wert] of Object.entries(ziel)) if ((!fest(v, f) || f === 'stunden' || f === 'aus_modell') && !(leer(v.werte[f]) && leer(wert)) && (typeof wert === 'number' ? Number(v.werte[f]) !== wert || leer(v.werte[f]) : (v.werte[f] ?? '') !== (wert ?? ''))) w[f] = wert;
    const alt = planVorher(v.werte), m: PlanVorher = { ...(alt ?? { zeit: jetzt }) }; delete m.weg;
    if (w.name !== undefined) { m.name ??= String(v.werte.name ?? ''); if (m.name === w.name) delete m.name; else m.zeit = jetzt; }
    if (w.dauer !== undefined) { m.dauer ??= Number(v.werte.dauer ?? 0); if (m.dauer === w.dauer) delete m.dauer; else m.zeit = jetzt; }
    const t = m.neu || Object.keys(m).length > 1 ? JSON.stringify(m) : null; if (t !== (v.werte.modell_vorher || null)) w.modell_vorher = t;
    return w;
  };
  const anders = soll.vorgaenge.flatMap((x) => { const v = je.get(x.kennung); if (!v) return []; const w = unterschied(x, v, ''); return w.name !== undefined || w.dauer !== undefined ? [{ v, werte: w }] : []; });
  return { soll, neu, anders, weg: [...fort, ...bleibt], sichtbar: neu.length + anders.length + fort.length + bleibt.length > 0,
    befehle: ({ neueKennung, jetzt, beteiligte = [], still = false }) => {
      const kopf = { herkunft: MODELL_HERKUNFT }, eltern = { projekt: s.projekt, version: s.version }, B: Vorlage[] = [], ids = new Map([...je].map(([k, v]) => [k, v.id]));
      const setze = (objekt: string, id: string, werte: Werte) => { if (Object.keys(werte).length) B.push({ ...kopf, objekt, art: 'aendern', objektId: id, herkunftFelder: Object.keys(werte), werte }); };
      const leise = still || !je.size;   // auch der erste Plan ist als Ganzes neu – nicht jede Zeile einzeln
      const anlegen: { id: string; werte: Werte }[] = neu.map((x) => { const id = neueKennung(), f = firmaZu(beteiligte, x.gewerk); ids.set(x.kennung, id);
        return { id, werte: { ...eltern, name: x.name, gewerk: x.gewerk, abschnitt: x.phase, teil: x.teil, dauer: x.dauer, stunden: x.stunden, leute: x.leute, aus_modell: quellenText(x), ...(x.dazu ? { vorschlag: x.dauer } : {}), kennung: x.kennung, ebene: 0, fortschritt: 0, ...(f ? { firma: f.kontakt, unternehmer: f.name } : {}), ...(leise ? {} : { modell_vorher: JSON.stringify({ zeit: jetzt, neu: true } satisfies PlanVorher) }) } }; });
      const aendern = new Map<string, Werte>(soll.vorgaenge.flatMap((x) => { const v = je.get(x.kennung), w = v ? unterschied(x, v, jetzt) : {}; if (still) delete w.modell_vorher; return Object.keys(w).length ? [[v!.id, w] as [string, Werte]] : []; }));
      for (const v of bleibt) aendern.set(v.id, { modell_vorher: JSON.stringify({ ...(planVorher(v.werte) ?? {}), zeit: jetzt, weg: true } satisfies PlanVorher) });
      const fortIds = new Set(fort.map((v) => v.id)), alt = new Map(s.vorgaenge.map((v) => [v.id, Number(v.werte.reihe ?? 0)]));
      reihenfolge(s.vorgaenge, soll.vorgaenge.map((x) => x.kennung), ids, fortIds).forEach((id, i) => { const n = anlegen.find((x) => x.id === id); if (n) n.werte.reihe = i + 1; else if (alt.get(id) !== i + 1) aendern.set(id, { ...(aendern.get(id) ?? {}), reihe: i + 1 }); });
      for (const n of anlegen) B.push({ ...kopf, objekt: 'vorgang', art: 'anlegen', objektId: n.id, herkunftFelder: Object.keys(n.werte).filter((f) => !OHNE_HERKUNFT.has(f)), werte: n.werte });
      for (const [id, w] of aendern) setze('vorgang', id, w);
      // Pfeile: die aus dem Modell nachführen; eigene bleiben, ein von Hand geänderter auch. Was mit einem eigenen Pfeil einen Kreis schlösse, kommt nicht dazu
      const daL = new Map(s.verbindungen.filter((l) => istAusModell(l.werte.kennung)).map((l) => [String(l.werte.kennung), l])), geloeschtL = new Set(s.verbindungenGeloescht.map((l) => String(l.werte.kennung ?? '')).filter((k) => !daL.has(k)));
      const sollL = new Map(soll.verbindungen.map((k) => [kante(k.von, k.nach), k])), fortL = [...daL].filter(([k, l]) => (!sollL.has(k) && l.gefuehrt('art') && l.gefuehrt('abstand')) || fortIds.has(String(l.werte.von)) || fortIds.has(String(l.werte.nach)));
      const eigeneL = s.verbindungen.filter((l) => !fortL.some(([, x]) => x.id === l.id)), nach = new Map<string, string[]>(), merke = (a: string, b: string) => { (nach.get(a) ?? nach.set(a, []).get(a)!).push(b); };
      for (const l of eigeneL) if (!fortIds.has(String(l.werte.von)) && !fortIds.has(String(l.werte.nach))) merke(String(l.werte.von), String(l.werte.nach));
      const fuehrt = (a: string, b: string) => { const o = [a], g = new Set(o); while (o.length) { const x = o.pop()!; if (x === b) return true; for (const y of nach.get(x) ?? []) if (!g.has(y)) { g.add(y); o.push(y); } } return false; };
      for (const [k, x] of sollL) {
        const von = ids.get(x.von), zu = ids.get(x.nach), l = daL.get(k); if (!von || !zu) continue;
        if (l) { if (l.werte.grund !== x.grund) setze('verknuepfung', l.id, { grund: x.grund }); continue; }
        if (geloeschtL.has(k) || fuehrt(zu, von)) continue;
        merke(von, zu); const werte: Werte = { ...eltern, von, nach: zu, art: 'ea', abstand: 0, kennung: k, grund: x.grund };
        B.push({ ...kopf, objekt: 'verknuepfung', art: 'anlegen', objektId: neueKennung(), herkunftFelder: Object.keys(werte).filter((f) => !OHNE_HERKUNFT.has(f)), werte });
      }
      // gelöscht vom Programm heißt: ohne Kennung – so ist zu sehen, was jemand von Hand gelöscht hat, und nur das kommt nicht wieder
      const loesche = (objekt: string, l: E) => { setze(objekt, l.id, { kennung: null }); B.push({ ...kopf, objekt, art: 'loeschen', objektId: l.id }); };
      for (const [, l] of fortL) loesche('verknuepfung', l);
      for (const l of s.verbindungen) if (!daL.has(String(l.werte.kennung ?? '')) && (fortIds.has(String(l.werte.von)) || fortIds.has(String(l.werte.nach)))) B.push({ ...kopf, objekt: 'verknuepfung', art: 'loeschen', objektId: l.id });
      for (const v of fort) loesche('vorgang', v);
      if (fort.length && !still) setze('zeitplan', s.zeitplan.id, { modell_entfallen: JSON.stringify([...planEntfallen(s.zeitplan.werte), ...fort.map((v) => ({ name: String(v.werte.name ?? ''), dauer: Number(v.werte.dauer ?? 0) }))]) });
      return B;
    } };
}
/** Gesehen: Die Hinweise auf Geändertes gehen; was nicht mehr im Modell steht, bleibt gekennzeichnet, bis es jemand löscht oder als eigene Leistung behält. */
export const planGesehen = (vorgaenge: E[], zeitplan: E | undefined): Vorlage[] => [...vorgaenge.filter((v) => v.werte.modell_vorher && !planVorher(v.werte)?.weg).map((v) => ({ objekt: 'vorgang', art: 'aendern' as const, objektId: v.id, werte: { modell_vorher: null } })),
  ...(zeitplan?.werte.modell_entfallen ? [{ objekt: 'zeitplan', art: 'aendern' as const, objektId: zeitplan.id, werte: { modell_entfallen: null } }] : [])];
/** Andere Leute an einem Balken: Die Dauer rechnet gleich mit, solange sie niemand selbst gesetzt hat. */
export const leuteSetzen = (v: Gefuehrt, leute: number): Vorlage => { const h = Number(v.werte.stunden ?? 0), mit = h > 0 && v.gefuehrt('dauer');
  return { objekt: 'vorgang', art: 'aendern', objektId: v.id, werte: mit ? { leute, dauer: tageAus(h, leute) } : { leute }, ...(mit ? { herkunft: MODELL_HERKUNFT, herkunftFelder: ['dauer'] } : {}) }; };
export { AUS_MODELL };
