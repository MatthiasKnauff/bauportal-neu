// Terminplan aus dem Gebäudemodell (Entscheidungen von Matthias, 24.12.2026; Konzept: „Das Terminplanungsmodul benötigt Leistungen, Mengen, Produktivität und
// Abhängigkeiten. Das Ergebnis ist ein Vorgangs- und Terminplan.“). Leistungen und Mengen sind dieselben wie in Kosten und Ausschreibung (postenAus), die
// Produktivität ist der Zeitansatz ihrer Positionen, die Abhängigkeiten stehen im Katalog „Leistungen für den Bauzeitenplan“. Ein Balken ist die Arbeit eines
// Gewerks; Haus und Anbau stehen getrennt, wo sie zu verschiedenen Zeiten dran sind. Was nicht im Modell steht (Trocknung, Abnahmen, Übergabe), kommt aus dem
// Katalog dazu. Reine Rechnung: im Browser und auf dem Server gleich.
import type { Werte } from '../../kern/modell';
import { teileLesen } from '../gebaeudemodell/baukasten';
import { postenAus } from '../baukosten/rechnen';
import { RAUMBUCH } from '../gebaeudemodell/raumbuch';
import { arbeitszeit } from '../kataloge/umrechnung';
import { ABBRUCH } from '../gebaeudewissen/gefuehrt';
import { einheitVon, einheiten } from '../gebaeudewissen/gebaeudeteile';
import { ARBEITEN, DAZU_AB_WERK, EIGENE_FOLGE, LEUTE, STUNDEN_JE_TAG, arbeitVon, arbeitZuKatalog, type Ort } from './arbeiten';

type E = { id: string; werte: Werte };
/** Der Ort „das Haus selbst“: Er steht in keiner Kennung. */
const HAUS = '';
const t = (w: Werte | undefined, k: string) => String(w?.[k] ?? '').trim();
const rund1 = (n: number) => Math.round(n * 10) / 10;

/** Eine Leistung des Katalogs, wie sie hier gebraucht wird. */
export interface KatalogLeistung { id: string; name: string; gewerk: string; phase: string; dauer: number; meilenstein: boolean; wartezeit: boolean; reihe: number; vor: string[]; ohneBruecke: boolean }
export function katalogLesen(vorlagen: { werte: Werte }[]): Map<string, KatalogLeistung> {
  return new Map(vorlagen.map((v): [string, KatalogLeistung] => { const w = v.werte, id = t(w, 'kennung') || `eigen:${t(w, 'name')}`, meilenstein = w.meilenstein === true;
    return [id, { id, name: t(w, 'name'), gewerk: t(w, 'gewerk'), phase: t(w, 'abschnitt'), meilenstein, dauer: meilenstein ? 0 : Math.max(1, Math.round(Number(w.dauer) || 1)), wartezeit: w.wartezeit === true, reihe: Number(w.reihe ?? 9999),
      vor: t(w, 'vorgaenger').split(/\s+/).filter((x) => x && x !== 'start').map((x) => x.split(':')[0]!), ohneBruecke: w.ohne_bruecke === true }]; }));
}

/** Woraus der Plan entsteht: die gültige Version des Gebäudemodells mit ihren Aufbauten, die Positionen dazu, der Leistungskatalog. */
export interface Planquelle {
  posten: E[]; leistungen: Record<string, E | undefined>; bauteile: Record<string, E | undefined>; geschosse: Record<string, E | undefined>; raeume: Record<string, E | undefined>;
  aufbauten: Record<string, E | undefined>; schichten: E[]; kgs: Record<string, E | undefined>; positionen: Record<string, Werte | undefined>;
  /** wo gebaut wird: die weiteren Gebäude und die Gebäudeteile (Anbau, Aufstockung) mit ihrem Namen. Das erste Gebäude hat keinen Eintrag – es heißt wie `haus` */ teile: Record<string, string>; haus: string;
  /** zu welchem davon ein Posten gehört */ ortVon: (w: Werte) => string;
  katalog: Map<string, KatalogLeistung>;
}
/** Die Zeilen einer Version des Gebäudemodells, wie sie in der Datenbank und im Browser dastehen. */
export interface Modellzeilen { bauteile: E[]; leistungen: E[]; geschosse: E[]; raeume: E[]; aufbauten: E[]; schichten: E[]; gebaeude: E[]; teile: E[]; kgs: E[] }
/** Die Positionen, deren Zeitansatz der Plan braucht. */
export const planPositionen = (z: Pick<Modellzeilen, 'aufbauten' | 'schichten'>): string[] => [...new Set([...z.aufbauten, ...z.schichten].flatMap((x) => teileLesen(x.werte.teile)).map((x) => x[0]))];
export function planquelleAus(z: Modellzeilen, positionen: Record<string, Werte | undefined>, vorlagen: { werte: Werte }[]): Planquelle {
  const je = (L: E[]): Record<string, E | undefined> => Object.fromEntries(L.map((x) => [x.id, x])), [haus, ...weitere] = einheiten(z.gebaeude, z.teile);
  const da: Record<string, Record<string, E | undefined>> = { bauteil: je(z.bauteile), geschoss: je(z.geschosse), raum: je(z.raeume), gebaeude: je(z.gebaeude), gebaeudeteil: je(z.teile) };
  return { posten: postenAus(z.bauteile, z.leistungen), leistungen: je(z.leistungen), bauteile: da.bauteil!, geschosse: da.geschoss!, raeume: da.raum!, aufbauten: je(z.aufbauten), schichten: z.schichten, kgs: je(z.kgs), positionen,
    teile: Object.fromEntries(weitere.map((x) => [x.id, x.titel])), haus: haus?.name ?? 'Haus', ortVon: (w) => { const e = einheitVon(w, (objekt, id) => da[objekt]?.[id]); return e && e !== haus?.id ? e : HAUS; }, katalog: katalogLesen(vorlagen) };
}
/** Was an einem Plan gewählt ist: Leistungen des Katalogs, die dazu- oder weggeschaltet sind. */
export interface Dazu { an: string[]; aus: string[] }
export const dazuLesen = (text: unknown): Dazu => { try { const d = JSON.parse(String(text || '{}')) as Partial<Dazu>; return { an: d.an ?? [], aus: d.aus ?? [] }; } catch { return { an: [], aus: [] }; } };

/** Woher die Stunden eines Balkens kommen: ein Bauteil oder eine Leistung des Modells mit Menge und Stunden. */
export interface Stundenquelle { id: string; name: string; menge: number; einheit: string; stunden: number }
export interface SollVorgang { kennung: string; name: string; gewerk: string; phase: string; teil: string; stunden: number | null; leute: number | null; dauer: number; quellen: Stundenquelle[]; /** Leistung des Katalogs, die nicht im Modell steht */ dazu?: string }
export interface SollVerbindung { von: string; nach: string; grund: string }
export interface Plansoll { vorgaenge: SollVorgang[]; verbindungen: SollVerbindung[]; /** Arbeitstage vom Anfang bis zum Ende */ tage: number; /** im Modell, aber ohne Aufbau oder ohne Zeitansatz: Dafür gibt es keinen Balken */ ohneZeit: E[] }

/** Kennung eines Balkens aus dem Gebäudemodell. */
export const AUS_MODELL = 'modell:';
export const istAusModell = (kennung: unknown): boolean => String(kennung ?? '').startsWith(AUS_MODELL);
/** Tage aus Stunden: angefangene Tage zählen ganz. */
export const tageAus = (stunden: number, leute: number): number => Math.max(1, Math.ceil(stunden / (Math.max(1, leute) * STUNDEN_JE_TAG) - 1e-6));

const ORT: Record<string, Ort> = { aussenwand: 'fassade', fenster: 'fenster', dach: 'dach', technik: 'anlage' };
const EINHEIT: Record<string, string> = { m2: 'm²', m: 'm', stk: 'St', m3: 'm³' };

/** Die Kostengruppe eines Postens – wo keine eingetragen ist, die der Vorlage, aus der er kommt, sonst die zu seiner Bauteilart. */
const KG_ZUR_ART: Record<string, string> = { bodenplatte: '32', fundament: '32', aussenwand: '33', fenster: '334', innenwand: '34', stuetze: '34', tuer: '344', decke: '35', treppe: '35', dach: '36', sanitaer: '41', heizung: '42', lueftung: '43', elektro: '44' };
const kgVon = (p: E, q: Planquelle): string => t(q.kgs[t(p.werte, 'kostengruppe')]?.werte, 'nummer') || t(q.aufbauten[t(p.werte, 'aufbau')]?.werte, 'vorlage').slice(0, 3) || (/:(\d{3})\.\d\d/.exec(t(p.werte, 'kennung'))?.[1] ?? KG_ZUR_ART[t(p.werte, 'art')] ?? '');
/** Woran zurückgebaut wird – ohne: Es wird nichts zurückgebaut. */
function rueckbauAn(p: E, kg: string, q: Planquelle): Ort | undefined {
  const l = q.leistungen[p.id]; if (l ? l.werte.art !== 'rueckbau' : !/^[34]94/.test(kg)) return undefined;
  if (kg.startsWith('494')) return 'anlage';
  const k = t(p.werte, 'kennung'), b = q.bauteile[t(l?.werte, 'bauteil')];
  if (k.startsWith(ABBRUCH)) return b?.werte.art === 'fenster' ? 'fenster' : b?.werte.art === 'dach' ? 'dach' : 'innen';
  return k.startsWith(RAUMBUCH) ? 'innen' : ORT[t(l?.werte, 'teil')] ?? 'innen';
}
interface Menge { stunden: number; quellen: Map<string, Stundenquelle>; ab: boolean; auf: boolean; dicken: Set<string> }
/** Die Dicke im Wortlaut einer Position („WDVS EPS 032, 16 cm“) – nicht ihre anderen Maße („Brandriegel …, Höhe 20 cm“, „bis 16 × 24 cm“). */
const DICKE = /(?<!(?:Höhe|Breite|Tiefe|Länge|bis|×) )\b(\d+(?:,\d)?) cm(?! ×)/;
/** Die Stunden je Arbeit und Gebäudeteil. */
function stundenJeArbeit(q: Planquelle): { je: Map<string, Map<string, Menge>>; ohneZeit: E[] } {
  const je = new Map<string, Map<string, Menge>>(), ohneZeit: E[] = [], schichten = new Map<string, E[]>();
  for (const s of q.schichten) { const a = t(s.werte, 'aufbau'); (schichten.get(a) ?? schichten.set(a, []).get(a)!).push(s); }
  for (const p of q.posten) {
    if (p.werte.zustand === 'bestand') continue;
    const a = q.aufbauten[t(p.werte, 'aufbau')], menge = Number(p.werte.menge) || 0, kg = kgVon(p, q), ort = rueckbauAn(p, kg, q), teil = q.ortVon(p.werte);
    let bekannt = false;   // hat der Posten einen Zeitansatz? Was nur vorgehalten wird, hat einen, braucht aber keinen Balken
    for (const [code, faktor] of a ? [...teileLesen(a.werte.teile), ...(schichten.get(a.id) ?? []).flatMap((s) => teileLesen(s.werte.teile))] : []) {
      const w = q.positionen[code], h = menge * faktor * arbeitszeit(w); if (Number(w?.stunden) > 0) bekannt = true; if (!(h > 0)) continue;
      const k = arbeitVon(t(w, 'gruppe') || code, kg, ort), dicke = DICKE.exec(t(w, 'kurz'))?.[1];
      // ein Gerüst wird gestellt und wieder abgebaut: zwei Drittel und ein Drittel des Zeitansatzes (Annahme, wie im Assistenten)
      for (const [arbeit, anteil] of k === 'geruest' ? [['geruest', 2 / 3], ['geruest_ab', 1 / 3]] as const : [[k, 1]] as const) {
        const T = je.get(arbeit) ?? je.set(arbeit, new Map()).get(arbeit)!, m = T.get(teil) ?? T.set(teil, { stunden: 0, quellen: new Map(), ab: false, auf: false, dicken: new Set() }).get(teil)!;
        m.stunden += h * anteil; if (ort) m.ab = true; else m.auf = true;
        if (dicke && !ort) m.dicken.add(dicke);
        const x = m.quellen.get(p.id) ?? m.quellen.set(p.id, { id: p.id, name: t(p.werte, 'name'), menge, einheit: EINHEIT[t(p.werte, 'einheit') || 'm2'] ?? t(p.werte, 'einheit'), stunden: 0 }).get(p.id)!;
        x.stunden += h * anteil;
      }
    }
    if (!bekannt && menge > 0) ohneZeit.push(p);
  }
  return { je, ohneZeit };
}

/** Der Abschnitt des Leistungskatalogs, dessen Leistungen nach allen Arbeiten kommen. */
const ABSCHLUSS = 'Abschluss';
/** Ein Balken, solange gerechnet wird. `k`: Arbeit oder Leistung des Katalogs · `teile`: wo. */
interface Knoten { k: string; teile: string[]; dauer: number; trupp: string; reihe: number }
interface Kante { von: number; nach: number; grund: string }
const erste = (k: string, kat: Map<string, KatalogLeistung>): KatalogLeistung | undefined => kat.get(ARBEITEN[k]?.kat[0] ?? ARBEITEN[k]?.wie ?? k) ?? kat.get(k);

/** Was auf was folgt: nach dem Katalog, über Leistungen hinweg, die es hier nicht gibt; dazu die eigenen Regeln. Eine Kante, die einen Kreis schlösse, entfällt – die Hauptleistung einer Arbeit geht vor. */
function kantenAus(N: Knoten[], kat: Map<string, KatalogLeistung>, ohne: string[]): Kante[] {
  const je = new Map<string, number[]>(); N.forEach((n, i) => (je.get(n.k) ?? je.set(n.k, []).get(n.k)!).push(i));
  const stellen = (id: string): number[] => [...new Set([...(je.get(arbeitZuKatalog.get(id) ?? id) ?? []), ...(je.get(id) ?? [])])];
  const aus: Kante[] = [], nach: number[][] = N.map(() => []), da = new Set<string>();
  const erreicht = (a: number, b: number): boolean => { const offen = [a], gesehen = new Set(offen); while (offen.length) { const x = offen.pop()!; if (x === b) return true; for (const y of nach[x]!) if (!gesehen.has(y)) { gesehen.add(y); offen.push(y); } } return false; };
  const verbinde = (von: number, zu: number, grund: string) => { if (von === zu || da.has(`${von}>${zu}`) || erreicht(zu, von)) return; da.add(`${von}>${zu}`); nach[von]!.push(zu); aus.push({ von, nach: zu, grund }); };
  const wo = (alle: number[], n: Knoten): number[] => { const hier = alle.filter((i) => N[i]!.teile.some((x) => n.teile.includes(x))); return hier.length ? hier : alle.filter((i) => ARBEITEN[N[i]!.k]?.gemeinsam || !ARBEITEN[N[i]!.k]); };
  const folge = (i: number, id: string, wer: KatalogLeistung, gesehen: Set<string>) => {
    if (gesehen.has(id)) return; gesehen.add(id);
    const v = kat.get(id), da_ = wo(stellen(id), N[i]!).filter((x) => x !== i);
    if (da_.length) { for (const x of da_) verbinde(x, i, `Leistungskatalog: „${wer.name}“ folgt auf „${ARBEITEN[N[x]!.k]?.name ?? v?.name ?? id}“`); return; }
    if (v && !v.ohneBruecke) for (const w of v.vor) folge(i, w, wer, gesehen);
  };
  for (const r of EIGENE_FOLGE) if (!r.wahl || !ohne.includes(r.wahl)) for (const k of r.nach) for (const i of je.get(k) ?? []) for (const x of wo(je.get(r.auf) ?? [], N[i]!)) verbinde(x, i, r.grund);
  const glieder = N.map((n) => (ARBEITEN[n.k] ? [...ARBEITEN[n.k]!.kat.slice(0, 1), ...(ARBEITEN[n.k]!.auch ?? [])] : [n.k]).map((id) => kat.get(id)).filter((x): x is KatalogLeistung => !!x));
  for (const stufe of [0, 1]) glieder.forEach((G, i) => { for (const g of stufe ? G.slice(1) : G.slice(0, 1)) { const gesehen = new Set<string>([g.id]); for (const v of g.vor) folge(i, v, g, gesehen); } });
  // Der Abschluss (Endreinigung, Abnahme, Übergabe) kommt nach allem: Sein Vorgänger im Katalog kann hier fehlen oder früh fertig sein, während draußen
  // noch die Fassade gedämmt wird. Eigene Regel – jede Arbeit, die nicht selbst zum Abschluss gehört, muss vorher fertig sein.
  const schluss = (i: number) => erste(N[i]!.k, kat)?.phase === ABSCHLUSS, zuerst = N.map((_, i) => i).filter((i) => schluss(i) && !aus.some((k) => k.nach === i && schluss(k.von)));
  for (const j of zuerst) N.forEach((_, i) => { if (!schluss(i)) verbinde(i, j, 'Abgeschlossen wird, wenn alle Arbeiten fertig sind.'); });
  return aus;
}
/** Wann was anfängt (Arbeitstage ab Baubeginn): Jedes Gewerk hat einen Trupp – seine Arbeiten laufen nacheinander, die zuerst mögliche zuerst. Was daraus folgt, kommt als Kante dazu. */
function ablauf(N: Knoten[], kat: Map<string, KatalogLeistung>, ohne: string[]): { s: number[]; ende: number; K: Kante[] } {
  const K = kantenAus(N, kat, ohne), ein = N.map((): Kante[] => []), s = N.map(() => -1), frei = new Map<string, { bis: number; wer: number }>(), offen = new Set(N.keys()); for (const k of K) ein[k.nach]!.push(k);
  while (offen.size) {
    const dran = [...offen].filter((i) => ein[i]!.every((k) => s[k.von]! >= 0)).map((i) => { const n = N[i]!, ab = Math.max(0, ...ein[i]!.map((k) => s[k.von]! + N[k.von]!.dauer)); return { i, ab: n.trupp ? Math.max(ab, frei.get(n.trupp)?.bis ?? 0) : ab }; })
      .sort((x, y) => x.ab - y.ab || N[x.i]!.reihe - N[y.i]!.reihe || x.i - y.i)[0]!;
    const n = N[dran.i]!, vor = n.trupp ? frei.get(n.trupp) : undefined;
    if (vor) K.push({ von: vor.wer, nach: dran.i, grund: `Dieselben Leute (${n.trupp}) sind vorher dort.` });
    s[dran.i] = dran.ab; offen.delete(dran.i); if (n.trupp) frei.set(n.trupp, { bis: dran.ab + n.dauer, wer: dran.i });
  }
  return { s, ende: Math.max(0, ...N.map((n, i) => s[i]! + n.dauer)), K };
}

/** Der Plan. `leute`, `dauern`: was an einem Balken von Hand gesetzt ist · `weg`: von Hand gelöschte Balken. */
export function planAusModell(q: Planquelle, dazu: Dazu, leute: (kennung: string) => number | null = () => null, dauern: (kennung: string) => number | null = () => null, weg: (kennung: string) => boolean = () => false): Plansoll {
  const { je, ohneZeit } = stundenJeArbeit(q), kat = q.katalog;
  if (!je.size) return { vorgaenge: [], verbindungen: [], tage: 0, ohneZeit };
  const kennung = (k: string, teile: string[]) => `${AUS_MODELL}${k}${!ARBEITEN[k]?.gemeinsam && teile.length === 1 && teile[0] !== HAUS ? `@${teile[0]}` : ''}`;
  const mengen = (n: Pick<Knoten, 'k' | 'teile'>): Menge[] => n.teile.flatMap((x) => je.get(n.k)?.get(x) ?? []);
  const stunden = (n: Pick<Knoten, 'k' | 'teile'>) => rund1(mengen(n).reduce((s, m) => s + m.stunden, 0));
  const arbeit = (k: string, teile: string[]): Knoten => { const e = erste(k, kat), id = kennung(k, teile); return { k, teile, dauer: dauern(id) ?? tageAus(stunden({ k, teile }), leute(id) ?? LEUTE), trupp: e?.gewerk ?? '', reihe: e?.reihe ?? 9999 }; };
  const alle = [...new Set([...je.values()].flatMap((T) => [...T.keys()]))];
  // was aus dem Katalog dazukommt: Eine Wartezeit gehört zu dem Balken, der warten muss; alles andere gibt es einmal
  const gewaehlt = [...new Set([...DAZU_AB_WERK.filter((x) => !dazu.aus.includes(x) && !je.has(arbeitZuKatalog.get(x) ?? '')), ...dazu.an])].flatMap((id) => kat.get(id) ?? []);
  const mitDazu = (A: Knoten[]): Knoten[] => [...A, ...gewaehlt.flatMap((l): Knoten[] => {
    const neu = (teile: string[]): Knoten => ({ k: l.id, teile, dauer: dauern(kennung(l.id, teile)) ?? l.dauer, trupp: l.wartezeit || l.meilenstein ? '' : l.gewerk, reihe: l.reihe });
    return l.wartezeit ? A.filter((n) => l.vor.some((v) => (arbeitZuKatalog.get(v) ?? v) === n.k)).map((n) => neu(n.teile)) : [neu(alle)]; })].filter((n) => !weg(kennung(n.k, n.teile)));
  // Haus und Anbau: Ein Trupp macht beides in einem Zug – zweimal kommt er nur, wenn dazwischen Zeit liegt und das Bauvorhaben sonst länger dauert
  let A = [...je].flatMap(([k, T]) => (ARBEITEN[k]?.gemeinsam ? [arbeit(k, alle)] : [...T.keys()].map((x) => arbeit(k, [x])))).sort((x, y) => x.reihe - y.reihe), stand = ablauf(mitDazu(A), kat, dazu.aus);
  for (const k of new Set(A.map((a) => a.k))) for (;;) {
    const L = A.filter((a) => a.k === k); let besser: Knoten[] | undefined;
    for (let i = 0; i < L.length && !besser; i++) for (let j = i + 1; j < L.length && !besser; j++) { const [a1, a2] = [A.indexOf(L[i]!), A.indexOf(L[j]!)], amStueck = stand.s[a2] === stand.s[a1]! + L[i]!.dauer || stand.s[a1] === stand.s[a2]! + L[j]!.dauer;
      const B = A.flatMap((a) => (a === L[i] ? [arbeit(k, [...L[i]!.teile, ...L[j]!.teile].sort())] : a === L[j] ? [] : [a])), neu = ablauf(mitDazu(B), kat, dazu.aus); if (amStueck || neu.ende <= stand.ende) { besser = B; stand = neu; } }
    if (!besser) break; A = besser;
  }
  const N = mitDazu(A), { s, K, ende } = ablauf(N, kat, dazu.aus);
  // was über andere Arbeiten ohnehin gilt, steht nicht noch einmal da
  const nach = N.map((): Set<number> => new Set()); for (const k of K) nach[k.von]!.add(k.nach);
  const umweg = (a: number, b: number): boolean => { const st = [...nach[a]!].filter((x) => x !== b), gesehen = new Set(st); while (st.length) { const x = st.pop()!; if (x === b) return true; for (const y of nach[x]!) if (!gesehen.has(y)) { gesehen.add(y); st.push(y); } } return false; };
  const einmal = new Set<string>(), nurNoetig = K.filter((k) => { const id = `${k.von}>${k.nach}`; if (einmal.has(id) || umweg(k.von, k.nach)) return false; einmal.add(id); return true; });

  const teilName = (x: string) => (x === HAUS ? q.haus : q.teile[x] ?? ''), mehrere = alle.length > 1, zweimal = (k: string) => A.filter((a) => a.k === k).length > 1;
  const reihenfolge = [...N.keys()].sort((a, b) => s[a]! - s[b]! || N[a]!.reihe - N[b]!.reihe || a - b);
  const vorgaenge = reihenfolge.map((i): SollVorgang => {
    const n = N[i]!, e = erste(n.k, kat), M = mengen(n), id = kennung(n.k, n.teile), wo = n.teile.map(teilName).filter(Boolean), kopf = { kennung: id, gewerk: e?.gewerk ?? '', phase: e?.phase ?? '', teil: mehrere && !ARBEITEN[n.k]?.gemeinsam && (ARBEITEN[n.k] || e?.wartezeit) ? wo.join(' und ') : '' };
    if (!M.length) { const l = kat.get(n.k)!; return { ...kopf, name: `${l.name}${l.wartezeit && N.filter((x) => x.k === n.k).length > 1 ? ` – ${wo.join(' und ')}` : ''}`, stunden: null, leute: null, dauer: l.dauer, quellen: [], dazu: l.id }; }
    const quellen = [...M.reduce((je_, m) => { for (const x of m.quellen.values()) { const y = je_.get(x.id); je_.set(x.id, y ? { ...y, stunden: y.stunden + x.stunden } : x); } return je_; }, new Map<string, Stundenquelle>()).values()].map((x) => ({ ...x, stunden: rund1(x.stunden) })).sort((x, y) => y.stunden - x.stunden);
    const h = stunden(n), hat = leute(id) ?? LEUTE;
    return { ...kopf, name: nameVon(n.k, M) + (zweimal(n.k) ? ` – ${wo.join(' und ')}` : ''), stunden: h, leute: hat, dauer: tageAus(h, hat), quellen };
  });
  return { vorgaenge, verbindungen: nurNoetig.map((k) => ({ von: kennung(N[k.von]!.k, N[k.von]!.teile), nach: kennung(N[k.nach]!.k, N[k.nach]!.teile), grund: k.grund })), tage: ende, ohneZeit };
}

/** Der Name eines Balkens: bei Fenstern, ob die alten mit ausgebaut werden, bei einer Dämmung ihre Dicke – wenn es nur eine ist. */
function nameVon(k: string, M: Menge[]): string {
  const a = ARBEITEN[k]!, dicken = [...new Set(M.flatMap((m) => [...m.dicken]))];
  if (k === 'fenster' && M.some((m) => m.ab)) return M.some((m) => m.auf) ? 'Fenster ausbauen und einbauen' : 'Fenster ausbauen';
  return a.dicke && dicken.length === 1 ? `${a.name}, ${dicken[0]} cm` : a.name;
}
