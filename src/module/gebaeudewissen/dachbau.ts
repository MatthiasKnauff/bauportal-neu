// Gebäudewissen, Ebene 4 – das geneigte Dach (vereinbarte Folge: Außenwand, Fenster, Bodenaufbau, Dachausbau). Zwei Fälle:
//   · Das Dachgeschoss ist ausgebaut: Das Dach ist heute schon die Grenze nach oben. Gedämmt wird es von innen (Bekleidung und alte Dämmung
//     gehen, neue Dämmung zwischen die Sparren, neue Bekleidung) oder von außen (Deckung ab, Dämmung auf die Sparren, neue Deckung).
//   · Das Dach ist kalt und das Dachgeschoss wird ausgebaut (24.12.2026): Heute ist die oberste Geschossdecke die Grenze, geplant ist es das
//     Dach. Zwischen den Sparren ist nichts, was weg müsste – die Schräge wird gedämmt und bekleidet, die Deckung bleibt.
// Was neu entsteht, sind Schichten mit ihren Positionen: von innen aus der Vorlage „Dachausbau Schräge kompakt“ des Baukastens (Dämmung,
// Dampfbremse und Bekleidung in einer Position, dazu Anschlüsse und Oberfläche). Was zu tun ist, ist der Unterschied der beiden Zustände.
// Reine Rechnung ohne Datenbank und ohne KI.
import { rundAuf } from '../../kern/werttext';
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { wandUrsprung, type Wandlage } from './bestand';
import { dach, trauflaenge, type Dachform } from './dach';
import type { Regel } from './netz';
import { befundAn } from './schadstoffe';
import { BAUSTOFF, lambdaAus, schichtenU } from './stoffe';
import { mitDaemmung } from './unten';
import { rueckbauAus } from './vergleich';
import { type Katalog, type Preis, type Teilelement } from './wand';
import { FLAECHE, GEDECKT } from './groessen';

/** Ein Weg, die Dachschräge von innen auszubauen: eine Variante der Vorlage mit ihrer Dämmdicke. */
export interface Schraegenwahl { wert: string; text: string; cm: number }
const PAKET = /paket/i;
export const schraegenWahlen = (v: VorlageDaten | undefined): Schraegenwahl[] => (v?.schichten.find((s) => PAKET.test(s.name))?.optionen ?? []).flatMap((o) => {
  const m = /(\d+) mm/.exec(optionText(o)); return m ? [{ wert: o.k, text: optionText(o), cm: Number(m[1]) / 10 }] : []; });
/** Verfahren, ein Dach zu dämmen: „keine“, „aussen“, eine Variante der Vorlage – oder „innen“, das ist ihre erste. */
export const vonInnen = (v: VorlageDaten | undefined, wie: unknown): Schraegenwahl | undefined => { const w = schraegenWahlen(v); return wie === 'innen' ? w[0] : w.find((x) => x.wert === wie); };

/** Sparren: 8 cm breit im Achsmaß 66,7 cm – 12 % Holz in der Dämmebene (angenommen). */
const SPARREN = { stoff: BAUSTOFF.holz, breite: 8, abstand: 66.7 };
const lage = (id: string, name: string, text: string, mehr: Partial<Wandlage> = {}): Wandlage => ({ id, name, text, teile: [], schicht: true, ...mehr });
const DECKUNG = lage('deckung', 'Dachdeckung', 'vorhandene Deckung mit Lattung');

/** Das Dach heute, von außen nach innen. Kalt: nur Deckung und Sparren. Ausgebaut: Bekleidung aus Gipskarton (angenommen), dahinter die Dämmung zwischen den Sparren – oder nur Luft. */
export const dachBestand = (kalt: boolean, gedaemmt: boolean, cm: number, gebaut?: Wandlage[]): Wandlage[] => (kalt ? [DECKUNG] : gebaut && !(gedaemmt && cm > 0) ? [DECKUNG, ...gebaut] : [DECKUNG,
  gedaemmt && cm > 0 ? lage('zwischen', 'Zwischen den Sparren', `alte Dämmung ${cm} cm`, { stoff: BAUSTOFF.daemmungAlt, d: cm / 100, gefach: SPARREN, art: 'zwischensparrendaemmung' })
    : lage('zwischen', 'Zwischen den Sparren', 'Luft, ungedämmt', { stoff: BAUSTOFF.luft, d: 0.05, hohl: true }),
  lage('bekleidung', 'Bekleidung innen', 'Gipskarton (angenommen)', { stoff: BAUSTOFF.gipskarton, d: 0.0125 })]);

/** Was aus dem Dach wird: seine Schichten danach, was zurückgebaut wird, und ob dafür ein Dachfanggerüst nötig ist. */
export interface Dachweg { ziel: Wandlage[]; rueckbau: { lage: string; text: string; teile: Position[] }[]; fang: boolean; seite: 'innen' | 'aussen' }
/** Der geplante Aufbau zu einem Verfahren. null: Der Katalog hat die Vorlage oder die Positionen nicht. */
export function dachweg(k: Katalog, bestand: Wandlage[], wie: string): Dachweg | null {
  if (wie === 'keine') return { ziel: bestand, rueckbau: [], fang: false, seite: 'innen' };
  const eins = (p: Preis): Position[] => [[p.code, 1]];
  if (wie === 'aussen') {
    const a = k.dach?.aussen, lambda = a ? lambdaAus(k, [a.daemmung], a.daemmung.kurz) : null;
    return a && lambda != null ? { ziel: [lage('deckung', 'Dachdeckung', a.eindeckung.kurz, { teile: eins(a.eindeckung) }), lage('lattung', 'Lattung', a.lattung.kurz, { teile: eins(a.lattung), schicht: false }), lage('konterlattung', 'Konterlattung', a.konterlattung.kurz, { teile: eins(a.konterlattung), schicht: false }),
      lage('auf', 'Dämmung auf den Sparren', a.daemmung.kurz, { lambda, d: a.cm / 100, teile: eins(a.daemmung) }), ...bestand.filter((l) => l.id !== 'deckung')],
    rueckbau: [{ lage: 'deckung', text: DECKUNG.text, teile: eins(a.rueckbau) }], fang: true, seite: 'aussen' } : null;
  }
  const v = k.vorlagen.dachschraege, w = vonInnen(v, wie), alt = bestand.find((l) => l.id === 'bekleidung'), daemmung = bestand.find((l) => l.id === 'zwischen' && !l.hohl);
  // ist in der alten Dämmung ein Schadstoff nachgewiesen, kommt ihr Ausbau nach der Rückbau-Vorlage dazu (die gewöhnliche Position fasst Bekleidung und Dämmung zusammen)
  const befund = daemmung && befundAn(k.schadstoffe ?? [], k.befunde?.dach)(daemmung), r = befund?.verdacht.length && k.vorlagen.dachRueckbau ? rueckbauAus(k.vorlagen.dachRueckbau, { art: daemmung!.art!, ...(befund.material ? { material: befund.material } : {}), mass: rundAuf((daemmung!.d ?? 0) * 100, 1) }, befund.verdacht) : null;
  if (!v || !w || (alt && !k.dach)) return null;
  const wahl = standardWahl(v), paket = v.schichten.find((s) => PAKET.test(s.name))!.optionen.find((o) => o.k === w.wert)!;
  // was schwerer ist als Luft oder Dämmung, nennt die Position der alten Bekleidung nicht
  if (daemmung && daemmung.art !== 'zwischensparrendaemmung') k.luecke?.(`Rückbau „${daemmung.text}“ im Dach: Der Katalog hat dafür keine eigene Position – gerechnet ist die Bekleidung mit Dämmung`);
  const lambda = lambdaAus(k, paket.teile.map(([code]) => k.preis(code)), w.text);
  if (lambda == null) return null;
  // die übrigen Schichten der Vorlage in ihrer üblichen Variante (Untersparrendämmung: ohne; Oberfläche: verspachtelt und gestrichen)
  const dazu = v.schichten.flatMap((s, i): Wandlage[] => { const o = s.optionen[wahl[i] ?? 0]; return PAKET.test(s.name) || !o?.teile.length ? [] : [lage(`schraege:${s.name}`, s.name, optionText(o), { teile: o.teile, schicht: false })]; });
  return { ziel: [...bestand.filter((l) => l.id === 'deckung'),
    lage('zwischen', 'Zwischen den Sparren', w.text, { lambda, d: w.cm / 100, gefach: SPARREN, teile: paket.teile }),
    lage('dampfbremse', 'Dampfbremse', 'feuchtevariabel, luftdicht angeschlossen', { teile: v.fest, schicht: false }),
    lage('bekleidung', 'Bekleidung innen', 'Gipsplatte 12,5 mm (in der Position der Dämmung enthalten)', { stoff: BAUSTOFF.gipskarton, d: 0.0125 }), ...dazu],
  rueckbau: alt ? [{ lage: 'bekleidung', text: 'Bekleidung innen mit Dämmung', teile: eins(k.dach!.innen.rueckbau) }, ...(r ? [{ lage: 'zwischen', text: `alte Dämmung: ${r.variante}`, teile: r.teile.filter((t) => !r.gemeinsam.includes(t)) }] : [])] : [], fang: false, seite: 'innen' };
}

/** U-Wert eines Dachs aus seinen Schichten (Sparrenanteil berücksichtigt) – die belüftete Deckung zählt nicht. Führt der Katalog das Dach, wie es gebaut wurde, gilt
 *  dessen amtlicher Pauschalwert (Entscheidung von Matthias, 25.12.2026); eine Dämmung auf den Sparren verbessert ihn (Bekanntmachung vom 8.10.2020, 3.3). */
export const dachU = (k: Katalog, lagen: Wandlage[]): number | null => { const u0 = lagen.find((l) => l.uAmtlich != null)?.uAmtlich, auf = lagen.find((l) => l.id === 'auf');
  return u0 == null ? schichtenU(k, 'steildach', lagen) : auf ? mitDaemmung(u0, auf.d! * 100, auf.lambda!) : u0; };

/** Schichten, die auch den Dachüberstand decken – die übrigen (Dämmung, Bekleidung) gibt es nur über dem Haus. */
export const MIT_UEBERSTAND: ReadonlySet<string> = new Set(['deckung', 'lattung', 'konterlattung']);
/** Die Regeln des Dachs. `ueberstand`: Der Plan zeigt, wie weit es übersteht. `kalt`: Heute ist der Dachraum unbeheizt – es gibt dann keinen U-Wert „heute“, die Grenze ist die oberste Geschossdecke. */
export function dachRegeln(d: string, h: string, k: Katalog, gemessen = false, kalt = false, ueberstand = false): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const form = [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung')], oben = k.bestand.oben?.dach, bau = kalt ? [] : [hn('dach_gedaemmt'), hn('dach_daemmung_cm'), ...(oben ? [hn('dachaufbau')] : [])];
  return [
    gemessen ? { ziel: n('flaeche'), aus: [n(FLAECHE)], rechne: (v) => z(v[n(FLAECHE)]), text: 'Dachfläche, wie sie belegt ist' }
      : { ziel: n('flaeche'), aus: form, rechne: (v) => dach(String(v[form[2]!]) as Dachform, z(v[form[0]!]), z(v[form[1]!]), z(v[form[3]!])).dachflaeche, text: 'Dachfläche aus Hausmaßen, Dachform und Neigung' },
    ueberstand ? { ziel: n('gedeckt'), aus: [n(GEDECKT)], rechne: (v) => z(v[n(GEDECKT)]), text: 'Dachfläche mit Überstand, wie der Plan sie zeigt' } : { ziel: n('gedeckt'), aus: [n('flaeche')], rechne: (v) => z(v[n('flaeche')]), text: 'der Überstand ist nicht bekannt – gedeckt wie gedämmt' },
    { ziel: n('traufe'), aus: form.slice(0, 3), rechne: (v) => trauflaenge(String(v[form[2]!]) as Dachform, z(v[form[0]!]), z(v[form[1]!])), text: 'Trauflänge aus Hausmaßen und Dachform' },
    { ziel: hn('dach_lagen'), aus: bau, rechne: (v) => { const gebaut = oben && !kalt ? wandUrsprung(oben, () => v[bau[2]!] as string) : undefined; if (typeof gebaut === 'string') { k.luecke?.(`Dach – ${gebaut}`); return null; }
      return dachBestand(kalt, v[bau[0]!] === 'ja', z(v[bau[1]!]), gebaut?.map((l, i) => ({ ...l, name: oben![i]!.name }))); }, text: kalt ? 'kaltes Dach: Deckung und Sparren, keine Dämmung und keine Bekleidung' : 'das Dach im Bestand: Bekleidung aus Gipskarton, dahinter Dämmung oder Luft' },
    ...(kalt ? [] : [{ ziel: hn('dach_u_bestand'), aus: [hn('dach_lagen')], rechne: (v: Record<string, unknown>) => dachU(k, v[hn('dach_lagen')] as Wandlage[]), text: 'U-Wert des Dachs (DIN EN ISO 6946, Sparrenanteil berücksichtigt)' }]),
    { ziel: hn('dach_weg'), aus: [hn('dach_lagen'), hn('ziel_dach_verfahren')], rechne: (v) => dachweg(k, v[hn('dach_lagen')] as Wandlage[], String(v[hn('ziel_dach_verfahren')])), text: 'von innen: neue Dämmung zwischen den Sparren mit Bekleidung · von außen: Bestand + Dämmung auf den Sparren, neue Deckung' },
    { ziel: hn('dach_u_ziel'), aus: [hn('dach_weg')], rechne: (v) => dachU(k, (v[hn('dach_weg')] as Dachweg).ziel), text: 'U-Wert aus den geplanten Schichten' },
    { ziel: n('teile'), aus: [n('flaeche'), n('gedeckt'), n('traufe'), hn('dach_weg')], rechne: (v): Teilelement[] | null => {
      const w = v[hn('dach_weg')] as Dachweg, f = (id: string) => z(v[n(MIT_UEBERSTAND.has(id) ? 'gedeckt' : 'flaeche')]), fest = [...Object.values(k.dach?.innen ?? {}), ...Object.values(k.dach?.aussen ?? {})].filter((x): x is Preis => typeof x === 'object');
      const je = [...w.rueckbau.map((r) => ({ id: r.lage, teile: r.teile })), ...(w.seite === 'innen' ? w.ziel : [...w.ziel].reverse())].flatMap((l) => l.teile.map(([code, faktor]) => ({ id: l.id, code, faktor }))).map(({ id, code, faktor }) => ({ menge: f(id) * faktor, preis: fest.find((p) => p.code === code) ?? k.preis(code) }));
      if (je.some((x) => !x.preis)) return null;
      return [...(w.fang ? [{ element: d, art: 'fang' as const, menge: z(v[n('traufe')]), einheit: k.dach!.aussen.fang.einheit, preis: k.dach!.aussen.fang }] : []),
        ...je.map((x): Teilelement => ({ element: d, art: 'dach', menge: x.menge, einheit: x.preis!.einheit, preis: x.preis! }))];
    }, text: 'Positionen der Schichten mal Dachfläche (Deckung und Lattung mit Überstand); der Dachfang nach Trauflänge' },
  ];
}
