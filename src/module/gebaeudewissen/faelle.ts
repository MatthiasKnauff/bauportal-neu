// Gebäudewissen – mehrere Fälle zugleich (Konzept, Ebene 3: „Es können mehrere plausible Varianten entstehen“; Entscheidung von Matthias, 24.12.2026):
// Weiß niemand, ob das Dachgeschoss ausgebaut oder der Keller beheizt ist, sind das nicht zwei Werte desselben Hauses, sondern Häuser mit anderer
// Hülle – andere Bauteile, andere Flächen. Jeder Fall wird für sich durchgerechnet (wand.ts), hier werden sie nach ihrer Häufigkeit zusammengelegt:
// Die Spannen reichen über alle Fälle, und die Frage danach steht vorn. Gezeigt wird das Haus des häufigsten Falls. Reine Rechnung.
import type { Wert } from './aussagen';
import { bandAus, mittelwert, varianz, varianzNach, verdichte, type OffeneEigenschaft, type Verteilung } from './varianten';
import type { Durchstich, Rohwerte, Weg, Zweck } from './wand';

export const QUELLE_FAELLE = 'IWU, Datenerhebung Wohngebäudebestand 2016 (Tabellen 26 und 30), eigene Zuordnung: teilweise beheizt zählt als ausgebaut, Dach und Keller als unabhängig';
/** Was die Gestalt des Hauses ändert und noch niemand gesagt hat, für einen Fall angenommen; `gewicht`: wie häufig der Fall ist. */
export type Annahme = Partial<Record<'dach_oben' | 'unter_eg', string>>;
export interface Fall { wahl: Annahme; gewicht: number; /** woher die Gewichte sind, wenn nicht aus der Erhebung (Neubau) */ quelle?: string }

const auf = (v: Verteilung, gewicht: number): Verteilung => { const s = v.reduce((m, p) => m + p.g, 0); return s > 0 ? v.map((p) => ({ x: p.x, g: (p.g / s) * gewicht })) : []; };
const einmal = <T>(l: T[]): T[] => [...new Set(l)];

/** Legt die durchgerechneten Fälle zusammen – der häufigste steht vorn. Bei nur einem Fall ist es dieser. */
export function zusammenlegen(faelle: (Fall & { d: Durchstich })[], huelle: string, zweck: Zweck): Durchstich {
  const vorn = faelle[0]!.d; if (faelle.length < 2) return vorn;
  const ganz = faelle.reduce((s, f) => s + f.gewicht, 0), varianten = faelle.reduce((s, f) => s + f.d.varianten, 0), abgedeckt = faelle.reduce((s, f) => s + (f.gewicht / ganz) * f.d.abgedeckt, 0);
  type Lesen = (r: Rohwerte) => Verteilung;
  const misch = (roh: { gewicht: number; r: Rohwerte }[], lies: Lesen): Verteilung => verdichte(roh.flatMap(({ gewicht, r }) => auf(lies(r), gewicht)), 512);
  const band = (roh: { gewicht: number; r: Rohwerte }[], lies: Lesen) => bandAus(misch(roh, lies), varianten, abgedeckt);
  const alle = faelle.map((f) => ({ gewicht: f.gewicht, r: f.d.roh }));
  const u = (art: Parameters<Rohwerte['u']>[0], danach: boolean): Lesen => (r) => r.u(art, danach);
  const offenJe = (Object.keys(faelle[0]!.wahl) as (keyof Annahme)[]).filter((e) => einmal(faelle.map((f) => f.wahl[e])).length > 1);

  const fragenRechnen = (z: Zweck): Durchstich['rueckfragen'] => {
    const mass: Lesen = z === 'kosten' ? (r) => r.mittel() : z === 'tage' ? (r) => r.tage() : (r) => r.verlust(), jetzt = varianz(misch(alle, mass)), wurzel = (x: number) => Math.sqrt(Math.max(0, x));
    const kopf = (danach: number) => ({ streuungJetzt: wurzel(jetzt), streuungDanach: wurzel(danach), gewinn: wurzel(jetzt) - wurzel(danach), anteil: jetzt > 0 ? Math.max(0, jetzt - danach) / jetzt : 0 });
    // was die Fälle unterscheidet: Wie viel weniger streut es, wenn das bekannt wäre? Diese Fragen stehen vorn – an ihnen hängt, was es am Haus überhaupt gibt
    const gestalt = offenJe.map((e) => {
      const je = einmal(faelle.map((f) => f.wahl[e]!)).map((wert) => { const teil = faelle.filter((f) => f.wahl[e] === wert), v = teil.flatMap((f) => auf(mass(f.d.roh), f.gewicht)); return { wert: wert as Wert, gewicht: teil.reduce((s, f) => s + f.gewicht, 0) / ganz, v }; }).sort((x, y) => y.gewicht - x.gewicht);
      return { name: `${huelle}.${e}`, quelle: faelle[0]!.quelle ?? QUELLE_FAELLE, moeglich: je.map(({ wert, gewicht }) => ({ wert, gewicht })), folgen: je.map(({ wert, v }) => ({ wert, mittel: mittelwert(v) })), ...kopf(varianzNach(je.map((x) => x.v))) };
    }).sort((x, y) => y.anteil - x.anteil);
    // die übrigen Fragen: ihr Beitrag in jedem Fall, in dem es sie gibt
    const innen = einmal(faelle.flatMap((f) => f.d.fragen(z).map((q) => q.name))).map((name) => {
      const da = faelle.flatMap((f) => { const q = f.d.fragen(z).find((x) => x.name === name); return q ? [{ q, g: f.gewicht / ganz, v: varianz(mass(f.d.roh)) }] : []; }), summe = da.reduce((s, x) => s + x.g, 0);
      const mittel = (lies: (q: (typeof da)[number]['q']) => { wert: Wert; w: number }[]) => { const je = new Map<Wert, { w: number; g: number }>(); for (const x of da) for (const y of lies(x.q)) { const z = je.get(y.wert) ?? { w: 0, g: 0 }; z.w += x.g * y.w; z.g += x.g; je.set(y.wert, z); } return je; };
      return { name, quelle: da[0]!.q.quelle, moeglich: [...mittel((q) => q.moeglich.map((m) => ({ wert: m.wert, w: m.gewicht })))].map(([wert, z]) => ({ wert, gewicht: z.w / summe })).sort((x, y) => y.gewicht - x.gewicht),
        folgen: [...mittel((q) => q.folgen.map((m) => ({ wert: m.wert, w: m.mittel })))].map(([wert, z]) => ({ wert, mittel: z.w / z.g })), ...kopf(jetzt - da.reduce((s, x) => s + x.g * x.q.anteil * x.v, 0)) };
    }).sort((x, y) => y.anteil - x.anteil);
    return [...gestalt, ...innen];
  };
  const gefragtFuer = new Map<Zweck, Durchstich['rueckfragen']>(), fragen = (z: Zweck) => { let f = gefragtFuer.get(z); if (!f) gefragtFuer.set(z, f = fragenRechnen(z)); return f; };
  const nenne = (lies: (d: Durchstich) => string[]) => einmal(faelle.flatMap((f) => lies(f.d)));
  const offen: OffeneEigenschaft[] = [...offenJe.map((e): OffeneEigenschaft => ({ name: `${huelle}.${e}`, moeglich: einmal(faelle.map((f) => f.wahl[e]!)).map((wert) => ({ wert, gewicht: faelle.filter((f) => f.wahl[e] === wert).reduce((s, f) => s + f.gewicht, 0) / ganz })) })),
    ...faelle.flatMap((f) => f.d.offen).filter((o, i, l) => l.findIndex((x) => x.name === o.name) === i)];
  /** Eine Entscheidung wirkt in den Fällen, in denen es sie gibt (das Dach nur, wo es ausgebaut ist) – in den übrigen bleibt das Haus, wie es ist. */
  const wege = (name: string, werte: Wert[]): Weg[] => {
    const je = faelle.map((f) => ({ f, w: f.d.wege(name, werte) })); if (je.every((x) => !x.w.length)) return [];
    return werte.map((wert, i): Weg => { const teile = je.map(({ f, w }) => ({ gewicht: f.gewicht, r: w[i]?.roh ?? f.d.roh }));
      return { wert, roh: vorn.roh, get kosten() { return band(teile, (r) => r.mittel()); }, get kostenMarkt() { return band(teile, (r) => r.markt()); }, get tage() { return band(teile, (r) => r.tage()); }, get uZiel() { return band(teile, u('wand', true)); }, get uDeckeZiel() { return band(teile, u('decke', true)); },
        get uDachZiel() { return band(teile, u('dach', true)); }, luecken: einmal(je.flatMap((x) => x.w[i]?.luecken ?? [])), ohnePreis: einmal(je.flatMap((x) => x.w[i]?.ohnePreis ?? [])) }; });
  };
  const lese = <T>(get: () => T): PropertyDescriptor => ({ get, enumerable: true }), fest = <T>(value: T): PropertyDescriptor => ({ value, enumerable: true });
  // alles Übrige (das gezeigte Haus, seine Bauteile, der LV-Entwurf) ist das des häufigsten Falls
  return Object.create(vorn, {
    offen: fest(offen), varianten: fest(varianten), abgedeckt: fest(abgedeckt), wege: fest(wege), ohnePreis: fest(nenne((d) => d.ohnePreis)), luecken: fest(nenne((d) => d.luecken)), nichtRechenbar: fest(faelle.reduce((s, f) => s + (f.gewicht / ganz) * f.d.nichtRechenbar, 0)),
    kosten: lese(() => band(alle, (r) => r.mittel())), kostenMarkt: lese(() => band(alle, (r) => r.markt())), kostenVon: lese(() => band(alle, (r) => r.von())), kostenBis: lese(() => band(alle, (r) => r.bis())), tage: lese(() => band(alle, (r) => r.tage())),
    uBestand: lese(() => band(alle, u('wand', false))), uZiel: lese(() => band(alle, u('wand', true))), uDeckeBestand: lese(() => band(alle, u('decke', false))), uDeckeZiel: lese(() => band(alle, u('decke', true))), uDachBestand: lese(() => band(alle, u('dach', false))), uDachZiel: lese(() => band(alle, u('dach', true))),
    uFensterBestand: lese(() => band(alle, u('fenster', false))), uFensterZiel: lese(() => band(alle, u('fenster', true))), uUntenBestand: lese(() => band(alle, u('unten', false))), uUntenZiel: lese(() => band(alle, u('unten', true))),
    rueckfragen: lese(() => fragen(zweck)), fragen: fest(fragen),
  }) as Durchstich;
}
