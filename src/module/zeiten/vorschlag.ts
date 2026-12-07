// Vorschläge aus der Arbeit in der Plattform (wie bisher „Puls“): jede Minute, in der jemand aktiv in einer App arbeitet, meldet die
// Oberfläche App, Ansicht und Projekt. Daraus werden ruhige Blöcke – je Viertelstunde zählt, woran am meisten gearbeitet wurde, gleiche
// Viertelstunden hintereinander werden ein Block, Blöcke unter 30 Minuten gehen im Nachbarn auf. Aus App und Ansicht folgt die Tätigkeit
// (Leistungsphase); ohne Projekt „Büro“. Nichts davon zählt, bevor die Person es übernimmt oder den Tag bestätigt. Reine Rechnung.
import { hm, runden, type Eintrag } from './rechnen';

export interface Puls { m: number; app: string; ansicht: string; projekt: string }
export interface Vorschlag { von: string; bis: string; projekt: string; art: string; quelle: 'puls' | 'vorort' | 'fahrt'; apps: string[]; aktiv: number }
/** Vor Ort (iPhone): erste und letzte Meldung an einer Baustelle. */
export interface Besuch { projekt: string; von: string; bis: string }
export const FAHRT_MIN = 30;   // Minuten je Richtung, geschätzt (wie bisher)
/** Baustelle und geschätzte Fahrt davor und danach – genau so, wie gemeldet (mindestens 30 Minuten vor Ort); eine erfasste Fahrt dieser
 *  Richtung ersetzt die geschätzte. Hat Vorrang vor der Arbeit am Bildschirm. */
export function vorOrt(besuche: Besuch[], echteFahrt: (projekt: string, richtung: 'hin' | 'zurueck') => boolean): { von: number; bis: number; projekt: string; art: string; quelle: 'vorort' | 'fahrt' }[] {
  return besuche.flatMap((b) => {
    const a = min(b.von), z0 = min(b.bis); if (a == null) return [];
    const z = Math.max(z0 ?? a, a + 30);
    return [...(echteFahrt(b.projekt, 'hin') ? [] : [{ von: Math.max(0, a - FAHRT_MIN), bis: a, projekt: b.projekt, art: 'fahrt', quelle: 'fahrt' as const }]),
      { von: a, bis: z, projekt: b.projekt, art: 'lph8', quelle: 'vorort' as const },
      ...(echteFahrt(b.projekt, 'zurueck') ? [] : [{ von: z, bis: Math.min(24 * 60, z + FAHRT_MIN), projekt: b.projekt, art: 'fahrt', quelle: 'fahrt' as const }])];
  });
}

/** App (und Ansicht) → Leistungsphase (wie bisher); ohne Projekt immer „Büro“. */
const APP_ART: Record<string, string> = {
  ava: 'lph6', 'ava:lv': 'lph6', 'ava:lvs': 'lph6', 'ava:positionen': 'lph6', 'ava:tueren': 'lph5', 'ava:fenster': 'lph5', 'ava:versand': 'lph7', 'ava:nachverfolgen': 'lph7', 'ava:angebote': 'lph7',
  'ava:preisspiegel': 'lph7', 'ava:besprechungen': 'lph7', 'ava:auftraege': 'lph8', 'ava:bauvertraege': 'lph8', 'ava:aufmass': 'lph8', 'ava:rechnungen': 'lph8',
  'ava:nachtraege': 'lph8', 'ava:kostenkontrolle': 'lph8', bautagebuch: 'lph8', bauzeitenplan: 'lph8', post: 'lph8', dateien: 'lph5', 'dateien:plaene': 'lph5',
  baukosten: 'lph3', gebaeudemodell: 'lph3', waermeschutz: 'lph4', bauantrag: 'lph4', kataloge: 'lph6',
};
export const artVon = (app: string, ansicht: string, projekt: string) => (!projekt ? 'buero' : APP_ART[`${app}:${ansicht}`] ?? APP_ART[app] ?? 'buero');

const SLOT = 15, BLOCK_MIN = 30, BLOCK_LUECKE = 30;
/** Pulse eines Tages → Blöcke (bis ausschließlich), wie bisher. */
export function bloecke(pulse: Puls[]): { von: number; bis: number; projekt: string; art: string; apps: string[]; aktiv: number }[] {
  type B = { von: number; bis: number; key: string; apps: Map<string, number>; aktiv: number };
  const slots = new Map<number, { n: Map<string, number>; von: number; bis: number; apps: Map<string, number>; aktiv: number }>(), erst = new Map<string, number>();
  for (const p of [...pulse].sort((a, b) => a.m - b.m)) {
    const k = `${p.projekt}|${artVon(p.app, p.ansicht, p.projekt)}`, s = Math.floor(p.m / SLOT);
    const sl = slots.get(s) ?? { n: new Map(), von: p.m, bis: p.m + 1, apps: new Map(), aktiv: 0 };
    sl.n.set(k, (sl.n.get(k) ?? 0) + 1); sl.bis = p.m + 1; sl.apps.set(p.app, (sl.apps.get(p.app) ?? 0) + 1); sl.aktiv++;
    slots.set(s, sl); if (!erst.has(k)) erst.set(k, p.m);
  }
  const B: B[] = [];
  let vor: string | null = null;
  for (const s of [...slots.keys()].sort((a, b) => a - b)) {
    const sl = slots.get(s)!, best = Math.max(...sl.n.values());
    const kand = [...sl.n].filter(([, v]) => v === best).map(([k]) => k).sort((a, b) => erst.get(a)! - erst.get(b)!);
    const k: string = vor && kand.includes(vor) ? vor : kand[0]!;
    const l = B.at(-1);
    if (l && l.key === k && sl.von - l.bis <= BLOCK_LUECKE) { l.bis = sl.bis; for (const [a, n] of sl.apps) l.apps.set(a, (l.apps.get(a) ?? 0) + n); l.aktiv += sl.aktiv; }
    else B.push({ von: sl.von, bis: sl.bis, key: k, apps: new Map(sl.apps), aktiv: sl.aktiv });
    vor = k;
  }
  // kurze Blöcke im Nachbarn aufgehen lassen (der kürzeste zuerst; bevorzugt im selben Projekt, sonst im längeren)
  for (;;) {
    const kurz = B.map((b, i) => [i, b.bis - b.von] as const).filter(([, d]) => d < BLOCK_MIN).sort((a, b) => a[1] - b[1]);
    let ziel: [number, number] | null = null;
    for (const [i] of kurz) {
      const nb = [i - 1, i + 1].filter((j) => j >= 0 && j < B.length && (j > i ? B[j]!.von - B[i]!.bis : B[i]!.von - B[j]!.bis) <= BLOCK_LUECKE);
      if (nb.length) { const pr = B[i]!.key.split('|')[0]; ziel = [i, nb.sort((x, y) => Number(B[x]!.key.split('|')[0] !== pr) - Number(B[y]!.key.split('|')[0] !== pr) || (B[y]!.bis - B[y]!.von) - (B[x]!.bis - B[x]!.von))[0]!]; break; }
    }
    if (!ziel) break;
    const [i, j] = ziel, a = B[i]!, b = B[j]!;
    b.von = Math.min(a.von, b.von); b.bis = Math.max(a.bis, b.bis); for (const [x, n] of a.apps) b.apps.set(x, (b.apps.get(x) ?? 0) + n); b.aktiv += a.aktiv;
    B.splice(i, 1);
    for (let k = 0; k < B.length - 1;) { const x = B[k]!, y = B[k + 1]!; if (x.key === y.key && y.von - x.bis <= BLOCK_LUECKE) { x.bis = y.bis; for (const [q, n] of y.apps) x.apps.set(q, (x.apps.get(q) ?? 0) + n); x.aktiv += y.aktiv; B.splice(k + 1, 1); } else k++; }
  }
  return B.map((b) => ({ von: b.von, bis: b.bis, projekt: b.key.split('|')[0]!, art: b.key.split('|')[1]!, apps: [...b.apps].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([a]) => a), aktiv: b.aktiv }));
}

/** Bereiche herausschneiden (belegt: schon erfasste Zeiten, Verworfenes, Pausen); Reste unter einem Takt fallen weg. */
function minus<T extends { von: number; bis: number }>(L: T[], belegt: [number, number][], t: number): T[] {
  return L.flatMap((b) => {
    let teile: [number, number][] = [[b.von, b.bis]];
    for (const [v, z] of belegt) teile = teile.flatMap(([a, e]): [number, number][] => (z <= a || v >= e ? [[a, e]] : [...(v > a ? [[a, v] as [number, number]] : []), ...(z < e ? [[z, e] as [number, number]] : [])]));
    return teile.filter(([a, e]) => e - a >= t).map(([a, e]) => ({ ...b, von: a, bis: e }));
  });
}
const min = (s: string) => { const m = /^(\d\d):(\d\d)$/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** Vorschläge eines Tages: Blöcke auf den Takt, ohne was schon erfasst oder verworfen ist; heute endet der letzte nicht in der Zukunft. */
export function vorschlaege(pulse: Puls[], erfasst: Eintrag[], verworfen: [number, number][], t: number, jetzt: number | null, vorort: ReturnType<typeof vorOrt> = []): Vorschlag[] {
  type B = { von: number; bis: number; projekt: string; art: string; apps: string[]; aktiv: number; quelle: Vorschlag['quelle'] };
  const fest: B[] = vorort.map((v) => ({ ...v, apps: [], aktiv: 0 }));
  let bl: B[] = [...minus(bloecke(pulse).map((b) => ({ ...b, quelle: 'puls' as const })), fest.map((f) => [f.von, f.bis] as [number, number]), 1), ...fest]
    .sort((x, y) => x.von - y.von).map((b) => ({ ...b, bis: jetzt == null ? b.bis : Math.min(b.bis, jetzt) })).filter((b) => b.bis > b.von);
  // auf den Takt; gleiche direkt hintereinander verbinden
  const r: typeof bl = [];
  for (const b of bl) {
    let v = runden(b.von, t); const z = runden(b.bis, t);
    const l = r.at(-1); if (l) v = Math.max(v, l.bis);
    if (z <= v) continue;
    if (l && l.bis === v && l.projekt === b.projekt && l.art === b.art && l.quelle === b.quelle) l.bis = z; else r.push({ ...b, von: v, bis: z });
  }
  bl = r;
  const belegt = [...erfasst.map((e) => [min(e.von), min(e.bis)] as const).filter((x): x is [number, number] => x[0] != null && x[1] != null), ...verworfen];
  return minus(bl, belegt, t).map((b) => ({ von: hm(b.von), bis: hm(b.bis), projekt: b.projekt, art: b.art, quelle: b.quelle, apps: b.apps, aktiv: b.aktiv }));
}
