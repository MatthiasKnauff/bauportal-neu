// Gebäudewissen → Gebäudemodell (der Generator). Aus dem wahrscheinlichsten Gebäude, wie der Rechenkern es als Bauteile herausgibt
// (Bauteilbild: Fläche, Schichten heute und danach, Rückbau, Leistungen), entstehen die Zeilen, die im Gebäudemodell stehen sollen:
// Bauteile mit ihren Aufbauten und Schichten. Kosten, Wärmeschutz und Ausschreibung rechnen weiter auf diesen Bauteilen – es gibt
// kein zweites Bauteilmodell; das Gebäudewissen ist die Quelle, die Bauteile sind daraus geführt (Herkunft „gebaeudewissen“).
//
// Die Zeilen folgen der Gliederung, die das Gebäudemodell und die DIN 276 schon haben – eine Zeile je Kostengruppe:
//   · das Bauteil im Bestand (kostet nichts), mit dem Aufbau, wie er heute ist;
//   · das Bauteil, wie es geplant ist, mit dem Aufbau danach: Er trägt alle Schichten – für den U-Wert –, Positionen aber nur an den neuen.
//     Was dafür zu tun ist, steht als Leistung „herstellen“ an diesem Bauteil (z. B. das WDVS, KG 335): Die Kostengruppe gehört zur
//     Leistung, nicht zum Bauteil (Plan-Dokument, Punkt 21) – eine Wand reicht über mehrere Kostengruppen;
// Was kein körperlicher Teil des Hauses ist, steht als Leistung (Plan-Dokument, Punkte 9, 21, 29 – gebaut 23.12.2026), mit dem Bauteil,
// aus dem die Menge kommt, dem Rechenweg und ihrer Kostengruppe:
//   · was zurückgebaut wird (KG 394), je Wand, mit den Rückbau-Positionen der Schichten, die gehen;
//   · Gerüst (KG 392), Dachfanggerüst und Fensterbänke (KG 334).
// Was zu tun ist, ergibt sich aus dem Vergleich von Bestand und Ziel im Rechenkern – hier wird nichts entschieden, nur abgebildet.
// Reine Rechnung ohne Datenbank: Den Abgleich mit dem, was schon im Gebäudemodell steht (kern/abgleich.ts), macht der Server
// (server/gebaeudewissen.ts). Wiedergefunden wird eine Zeile an ihrem Gebäude und ihrer Kennung.
import type { Werte } from '../../kern/modell';
import { pruefsumme } from '../../kern/pruefsumme';
import { rundAuf } from '../../kern/werttext';
import type { Teil as Position } from '../gebaeudemodell/baukasten';
import type { PlanTeil } from './plan';
import { anEigeneWand, stoffeZu, type PlanSchicht } from './planwand';
import type { Haus } from './haus';
import { schwaechster, type Stufe } from './aussagen';
import type { Bauteilbild, Bestandswissen, Durchstich, Eingang, Teilelement, Wandlage } from './wand';

// Die Kennung der Zeilen, die aus den Angaben zum Gebäude geführt werden (gefuehrt.ts) – daran (und am Gebäude) erkennt der Abgleich seine Zeilen wieder.
import { MIT_UEBERSTAND } from './dachbau';
import { koerperArt, type Menge, type Neubaustueck } from './neubau';
import { querschnitt } from './neuhuelle';
import { GW, anAufbau } from './gefuehrt';
import { ANLAGEN, istAnlage } from './technik';
import { istAnbauElement } from './anbau';
import { istInnen, raumKoerperLesen } from './innen';
import { HOEHE } from './sockel';
export { GW };
export interface SollSchicht { kennung: string; werte: Werte; /** der Beleg je Feld, wo er bekannt ist (Schichten aus dem Plan, angenommener Baustoff) */ belege?: Belege }
/** Der Beleg, aus dem der Wert eines Felds kommt – der schwächste seiner Eingänge (Menge aus der Wand im Plan, Aufbau aus den Aussagen zur Bauart …). */
export type Belege = Record<string, string | null>;
export interface SollAufbau { kennung: string; werte: Werte; belege?: Belege; schichten: SollSchicht[] }
/** `aufbau`: Kennung des Aufbaus (ohne: Bauteil ohne Aufbau); `kg`: Nummer der Kostengruppe, wenn sie nicht aus Art und Lage folgt. */
/** `ersetzt`: das Bauteil (seine Kennung in der Datenbank, nicht die des Generators), neben das dieses geplante tritt – eine Wand aus dem Plan.
 *  `statt`: Es tritt an die Stelle des bisherigen – geplant gibt es das alte Fenster, die alte Heizung nicht mehr (Entscheidung von Matthias, 24.12.2026); eine
 *  gedämmte Wand dagegen bleibt. */
export interface SollBauteil { /** das Geschoss, in dem es steht, wenn es nicht aus seinem Element folgt */ ebene?: number | null; kennung: string; aufbau: string | null; kg: string | null; werte: Werte; ersetzt?: string; statt?: boolean; /** der Beleg der Entscheidung, wenn sie nur hier gilt (Fenster einer Wohnung, Fassade eines Geschosses) */ grund?: string; belege?: Belege }
/** Eine Leistung aus dem Vergleich der Zustände: `aufbau` trägt ihre Positionen, `bauteil` ist die Kennung des Bauteils, aus dem die Menge kommt. */
/** … `bauteilId`: dasselbe für ein Bauteil, das nicht der Generator führt (eine Wand aus dem Plan). */
export interface SollLeistung { kennung: string; aufbau: string | null; kg: string | null; bauteil: string | null; bauteilId?: string; belege?: Belege; werte: Werte }
/** Der geplante Aufbau einer Raumfläche: Er hängt am Raum („hat den Aufbau“, für den geplanten Zustand), mit dem Beleg der Entscheidung (innen.ts). */
export interface SollRaumflaeche { raum: string; rolle: 'boden' | 'wand' | 'decke'; aufbau: string; beleg: string | null }
export interface Soll { aufbauten: SollAufbau[]; bauteile: SollBauteil[]; leistungen: SollLeistung[]; raumflaechen: SollRaumflaeche[] }
/** Was der Generator aus den Katalogen braucht: den Baustoff zu einer Kennung und den Rechenwert λ eines Stoffs, den die Rechnung selbst vergibt. */
export interface Stoffquelle { baustoffId: (kennung: string) => string | null; lambda: (stoff: string) => number | null; /** die Stufe eines Belegs – für Mengen, die aus mehreren Teilen zusammenkommen */ stufe?: (beleg: string) => Stufe | undefined }

const rund = (x: number, stellen = 2) => rundAuf(x, stellen);
const json = (teile: Position[]) => JSON.stringify(teile);

/** Eine Zeile „Schicht“ – immer mit allen Feldern, die der Generator führt: Was nicht (mehr) gilt, steht ausdrücklich leer da. */
const schicht = (kennung: string, material: string, reihe: number, mehr: Werte = {}): SollSchicht => ({ kennung, werte: { material, reihe, moeglich: '', dicke: null, baustoff: null, lambda: null, gefach_baustoff: null, gefach_breite: null, gefach_abstand: null, gefach_flucht: false, teile: null, ...mehr } });
/** Eine Schicht des Querschnitts als Zeile: Material, Dicke in cm, Baustoff aus dem Katalog – oder λ, wenn die Rechnung den Stoff selbst
 *  vergibt (alte Dämmung) oder der Katalog die Schicht nur mit ihrem Wärmedurchlasswiderstand führt (Fachwerk, Fertigteil). */
function schichtZeile(l: Wandlage, reihe: number, q: Stoffquelle, mitPositionen: boolean, /** nur im Bestand: was die Schicht noch sein kann, und der schwächste Beleg des Aufbaus */ wissen?: Partial<Bestandswissen> | null): SollSchicht {
  const bs = l.stoff ? q.baustoffId(l.stoff) : null, lambda = l.lambda != null ? l.lambda : bs ? null : l.stoff ? q.lambda(l.stoff) : l.r && l.d ? l.d / l.r : null;
  const zeile = schicht(l.id, `${l.name}: ${l.text}`, reihe, { moeglich: moeglichText(wissen?.schichten?.[l.id]), dicke: l.d != null ? rund(l.d * 100, 2) : null, baustoff: bs, lambda: lambda != null ? rund(lambda, 3) : null, ...(l.gefach && q.baustoffId(l.gefach.stoff) ? { gefach_baustoff: q.baustoffId(l.gefach.stoff), gefach_breite: l.gefach.breite, gefach_abstand: l.gefach.abstand, gefach_flucht: !l.gefach.kreuz } : {}), teile: mitPositionen && l.teile.length ? json(l.teile) : null });
  return wissen?.beleg ? { ...zeile, belege: { material: wissen.beleg, dicke: l.d != null ? wissen.beleg : null, baustoff: bs ? wissen.beleg : null, lambda: lambda != null ? wissen.beleg : null } } : zeile;
}
/** Positionen eines Bauteils (Decke) als Schichten eines Aufbaus: je Position eine Zeile, die Menge je Einheit des Bauteils. Dieselbe
 *  Position zweimal zählt zusammen – die Kennung der Zeile ist die Nummer der Position, und die gibt es je Aufbau einmal. */
function positionsZeilen(teile: Teilelement[], menge: number): SollSchicht[] {
  const je = new Map<string, { kurz: string; menge: number }>();
  for (const t of teile) je.set(t.preis.code, { kurz: t.preis.kurz, menge: (je.get(t.preis.code)?.menge ?? 0) + t.menge });
  return [...je].map(([code, x], i) => schicht(code, x.kurz, i + 1, { teile: json([[code, menge > 0 ? rund(x.menge / menge, 4) : 1]]) }));
}

/** Der Aufbau einer Wand (oder eines Fensters: seine eine Schicht) in einem Satz: die tragende Schicht und was an Dämmung oder Luftschicht dazukommt. */
export const wandText = (lagen: Wandlage[]): string => {
  const trag = lagen.find((l) => l.id === 'trag' || l.id === 'zwischen') ?? lagen.find((l) => l.schicht && l.stoff) ?? lagen[0];
  return [trag, ...lagen.filter((l) => l !== trag && (l.hohl || ['kerndaemmung', 'wdvs_daemmung', 'daemmung'].includes(String(l.art))))].map((l) => l?.text ?? '').filter(Boolean).join(' · ');
};
/** Offener Wert am Aufbau (Entscheidung von Matthias zum Entwurf, 23.12.2026): die Möglichkeiten mit ihrer Trefferchance – die gezeigte zuerst –
 *  und die Spanne der Wandstärke in cm, bei Fenstern die des U-Werts. Leer, wenn nur eine übrig ist: Dann ist nichts offen. */
export interface Moeglichkeiten { /** nicht unbekannt, sondern noch nicht entschieden (Neubau): Die Wege haben keine Trefferchance */ entscheidung?: true; wahl: [text: string, chance: number][]; dicke?: [von: number, bis: number]; u?: [von: number, bis: number] }
export const moeglichText = (w: Pick<Bestandswissen, 'moeglich' | 'dicke'> & { u?: Bestandswissen['u'] } | null | undefined): string => (!w || w.moeglich.length < 2 ? ''
  : JSON.stringify({ wahl: w.moeglich.slice(0, 12).map((m) => [m.text, rund(m.gewicht, 3)]), ...(w.dicke ? { dicke: [rund(w.dicke.von, 1), rund(w.dicke.bis, 1)] } : w.u ? { u: [rund(w.u.von, 1), rund(w.u.bis, 1)] } : {}) } satisfies Moeglichkeiten));
export const moeglichLesen = (text: unknown): Moeglichkeiten | null => { if (typeof text !== 'string' || !text) return null; try { const m = JSON.parse(text) as Moeglichkeiten; return Array.isArray(m.wahl) && m.wahl.length > 1 ? m : null; } catch { return null; } };

/** Woraus ein Aufbau folgt: die Aussagen zum Gebäude mit ihrem Beleg – für „Folgt aus“ in der Eigenschaftskarte. */
export const folgtText = (aus: Eingang[] | undefined): string => (aus?.length ? JSON.stringify(aus.map((x) => [x.eigenschaft, x.wert, x.beleg])) : '');
export const folgtLesen = (text: unknown): Eingang[] => { if (typeof text !== 'string' || !text) return []; try { return (JSON.parse(text) as [string, string | number, string | null][]).map(([eigenschaft, wert, beleg]) => ({ eigenschaft, wert, beleg })); } catch { return []; } };

/** Die Zeilen des Gebäudemodells für die Hülle: aus den Bauteilbildern des wahrscheinlichsten Gebäudes. `gebaeude`: Kennung des Gebäudes.
 *  `planTeile`: je Wand und fürs Dach des Rechenmodells die Bauteile, die schon im Gebäudemodell stehen (aus einem Plan) – ein Bauteil gibt
 *  es einmal: Für sie führt der Generator kein Bauteil im Bestand; das Geplante und der Rückbau hängen an ihnen.
 *  `wissen`: was Wand und Fenster heute sein können, solange Angaben offen sind – die Möglichkeiten stehen am Aufbau, sein schwächster Beleg an ihm und
 *  an den Bauteilen, die ihn haben.
 *  `flaechenBeleg`: woher die Fläche eines Teils kommt, das der Generator selbst führt (3D-Gebäudemodell des Landes) – der Beleg steht an der Menge. */
export function sollAus(gebaeude: string, bilder: Bauteilbild[], q: Stoffquelle, planTeile: Map<string, PlanTeil[]> = new Map(), wissen: Partial<Durchstich['bestand']> = {}, flaechenBeleg: Map<string, string> = new Map(), aufgestockt?: Haus['aufgestockt']): Soll {
  const aufbauten: SollAufbau[] = [], bauteile: SollBauteil[] = [], leistungen: SollLeistung[] = [], raumflaechen: SollRaumflaeche[] = [];
  const de = (x: number) => rund(x).toLocaleString('de-DE');
  // … immer mit den Feldern, die nur manche Leistung hat: Was nicht (mehr) gilt, steht ausdrücklich leer da – sonst bliebe es nach einer Änderung stehen
  const leistung = (kennung: string, aufbau: string | null, kg: string | null, bauteil: string | null, werte: Werte, mehr: { belege?: Belege; bauteilId?: string } = {}) => leistungen.push({ kennung, aufbau, kg, bauteil, ...mehr, werte: { raeume: '', betrag: null, ...werte, gebaeude } });
  // die Kennung gilt innerhalb des Gebäudes: „dach“ oder „wand.eg“ gibt es je Gebäude einmal – zu welchem die Zeile gehört, sagt ihr Feld „gebaeude“
  const k = (...teile: string[]) => `${GW}${teile.join(':')}`;
  /** Die Teile eines Elements, an denen gearbeitet wird: das eine, das der Generator führt – oder die, die schon dastehen (aus einem Plan). */
  const teileVon = (b: Bauteilbild) => {
    const plan = planTeile.get(b.element);
    return plan?.length ? plan.map((t) => ({ name: t.name || b.name, flaeche: t.flaeche, id: t.id, nr: [t.id], woher: ' aus dem Plan', ...(t.gedeckt ? { gedeckt: t.gedeckt } : {}), ort: t.ort, eigen: t.aufbau && t.schichten ? { aufbau: t.aufbau, schichten: t.schichten } : null, mehr: { belege: (t.beleg ? { menge: t.beleg } : {}) as Belege } }))
      : b.flaeche < 0.05 ? []   // der Rest eines Geschosses, das der Plan schon ganz zeigt
      : [{ name: b.name, flaeche: b.flaeche, id: null, nr: [], woher: '', gedeckt: undefined, ort: {} as Werte, eigen: null, mehr: { belege: (flaechenBeleg.has(b.element) ? { menge: flaechenBeleg.get(b.element)! } : {}) as Belege } }];
  };
  type Baustelle = ReturnType<typeof teileVon>[number];
  /** Arbeit in einer Wohnung nennt ihre Räume – daran hängt, zu welcher Maßnahme sie gehört. */
  const dort = (b: Bauteilbild): Werte => (b.ort?.raeume?.length ? { raeume: b.ort.raeume.join(',') } : {});
  const flaecheVon = (t: Baustelle) => `Fläche von „${t.name}“${t.woher}: ${de(t.flaeche)} m²${t.gedeckt ? ` ohne Überstand (gedeckt werden ${de(t.gedeckt)} m²)` : ''}`;
  /** Welche Aufbauten des Bestands geplant noch da sind: die, an denen wenigstens ein Teil bleibt. */
  const bleibt = new Map<string, boolean>();
  /** Das Bauteil im Bestand – nur, wenn es nicht schon dasteht. */
  const imBestand = (b: Bauteilbild, t: Baustelle, aufbau: string | null, werte: Werte, belege: Belege = {}, geht = !!aufgestockt?.geht.has(b.element)) => { if (aufbau) bleibt.set(aufbau, !geht || !!bleibt.get(aufbau)); if (!t.id) bauteile.push({ kennung: k(b.element, 'bestand'), aufbau, kg: null, belege: { ...t.mehr.belege, ...belege }, werte: { ...werte, menge: rund(t.flaeche), name: t.name, zustand: geht ? 'abbruch' : 'bestand', gebaeude } }); };
  /** Unter einer Aufstockung trennt die oberste Decke geplant zwei beheizte Geschosse – heute grenzt sie an den Dachraum (der Server schreibt beides als Beziehung). */
  const obenDrauf = aufgestockt ? 'beheizt' : 'dachraum';
  /** Das geplante Bauteil neben dem im Bestand, und was an ihm herzustellen ist: die Positionen seines Aufbaus (sie stehen nur an den neuen Schichten), über seine Fläche. */
  const geplant = (b: Bauteilbild, t: Baustelle, aufbau: string, kg: string, name: string, teil: string, werte: Werte, belege: Belege = {}, statt = false, ohne = 0) => {
    bauteile.push({ kennung: k(b.element, 'ziel', ...t.nr), aufbau, kg: null, ...(t.id ? { ersetzt: t.id } : {}), ...(statt ? { statt } : {}), ...(b.ort?.beleg ? { grund: b.ort.beleg } : {}), belege: { ...t.mehr.belege, ...belege }, werte: { ...t.ort, ...werte, menge: rund(t.flaeche), name, zustand: '', gebaeude } });
    leistung(k(b.element, 'herstellen', ...t.nr), aufbau, kg, k(b.element, 'ziel', ...t.nr), { name: `${name} – herstellen`, ...dort(b), art: 'herstellen', teil, menge: rund(t.flaeche - ohne), einheit: String(werte.einheit), rechenweg: werte.einheit === 'm2' ? `${flaecheVon(t)}${ohne > 0 ? ` − Sockel ${de(ohne)} m²` : ''}` : 'eine Anlage für das Haus' }, { ...t.mehr, belege: { ...t.mehr.belege, ...('menge' in belege ? { menge: belege.menge ?? null } : {}) } });
  };
  const aufbau = (kennung: string, werte: Werte, schichten: SollSchicht[], belege: Belege = {}) => aufbauten.push({ kennung, werte: { moeglich: '', folgt: '', u_wert: null, ...werte, gebaeude }, belege, schichten });

  /** Wände oder Fenster, aus denen dasselbe wird: die des ganzen Hauses, daneben die eines Geschosses oder einer Wohnung mit eigenem Ziel – je Los ein Aufbau. */
  const lose = (l: Bauteilbild[], w: Partial<Bestandswissen> | null | undefined) => [...new Set(l.filter((b) => b.ziel).map((b) => b.los ?? ''))].map((los) => { const teile = l.filter((b) => (b.los ?? '') === los), erstes = teile[0]!, ort = erstes.ort;
    return { teile, erstes, los, wo: ort ? ` · ${ort.name}` : '', wissen: ort ? w?.orte?.[ort.id] : w }; });

  /** Eine Schicht aus dem Plan im geplanten Aufbau: wie sie an der Wand steht. Nennt sie keinen Baustoff, rechnet sie mit dem für das Haus angenommenen – mit dessen Beleg. */
  const planZeile = (s: PlanSchicht, i: number, reihe: number, stoff: string | undefined, angenommen: string | null): SollSchicht => {
    const w = s.werte ?? {}, feld = (f: string) => w[f] ?? null, bs = feld('baustoff') ?? (feld('lambda') == null && stoff ? q.baustoffId(stoff) : null), lambda = feld('lambda') ?? (bs == null && stoff ? q.lambda(stoff) : null), vonHaus = feld('baustoff') == null && feld('lambda') == null;
    return { ...schicht(`plan:${i + 1}`, s.material, reihe, { dicke: s.dicke, baustoff: bs, lambda, ...Object.fromEntries(['gefach_baustoff', 'gefach_breite', 'gefach_abstand'].map((f) => [f, feld(f)])), gefach_flucht: w.gefach_flucht === true }),
      belege: { material: s.beleg, dicke: s.belege?.dicke ?? null, baustoff: bs == null ? null : vonHaus ? angenommen : s.belege?.baustoff ?? null, lambda: lambda == null ? null : vonHaus ? angenommen : s.belege?.lambda ?? null } };
  };
  // ---------- Außenwände: heute ein Aufbau für alle, geplant einer je Ziel – und je Aufbau, den der Plan einer Wand gibt: Ein Bauteil hat seine eigene
  // Konstruktion, das Neue kommt an die Schichten, die dort sind (25.12.2026) –, dazu der für den Rückbau ----------
  const waende = bilder.filter((b) => b.art === 'aussenwand' || b.art === 'dachwand'), erste = waende.find((b) => b.bestand);
  if (erste?.bestand) {
    const heute = erste.bestand, kBestand = k('wand', 'bestand'), kopf = { art: 'aussenwand', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' };
    // … haben alle Wände im Plan ihre eigenen Schichten, hat keine mehr den angenommenen Aufbau
    if (waende.some((w) => teileVon(w).some((t) => !t.eigen))) aufbau(kBestand, { name: `Außenwand im Bestand: ${wandText(heute)}`.trim(), art: 'aussenwand', einheit: 'm2', moeglich: moeglichText(wissen.wand), folgt: folgtText(wissen.wand?.aus) }, heute.map((l, i) => schichtZeile(l, i + 1, q, false, wissen.wand)), { name: wissen.wand?.beleg ?? null });
    for (const { teile, erstes, los, wo, wissen: w0 } of lose(waende, wissen.wand)) {
      const danach = erstes.ziel!, ab = erstes.rueckbau ?? [], neu = danach.filter((l) => l.teile.length > 0), geaendert = neu.length > 0 || ab.length > 0 || danach.length !== heute.length, kZiel = k('wand', `ziel${los}`), kRueckbau = k('wand', `rueckbau${los}`);
      const zielName = `Außenwand geplant${wo}: ${(neu.find((l) => l.stoff) ?? neu[0])?.text ?? wandText(danach)}`.trim(), fertig = new Set<string>();
      /** Der geplante Aufbau dieser Wand (seine Kennung) – angelegt, sobald ihn die erste braucht. */
      const zielFuer = (t: Baustelle): string => {
        const an = t.eigen ? anEigeneWand(t.eigen.schichten, heute, danach) : null, kennung = an ? anAufbau(kZiel, t.eigen!.aufbau) : kZiel;
        if (fertig.has(kennung)) return kennung;
        fertig.add(kennung);
        const belege = { name: w0?.belegZiel ?? null }, werte = { art: 'aussenwand', einheit: 'm2', folgt: folgtText(w0?.ausZiel) };
        if (!an) aufbau(kennung, { name: zielName, ...werte }, danach.map((l, i) => schichtZeile(l, i + 1, q, true)), belege);
        else {
          const alle = t.eigen!.schichten, plan = alle.slice(an.ab), stoffe = stoffeZu(alle, heute).slice(an.ab), dickste = [...plan].sort((x, y) => (y.dicke ?? 0) - (x.dicke ?? 0))[0]!;
          aufbau(kennung, { name: `${zielName} auf ${dickste.material}${dickste.dicke && !/\d\s*cm/.test(dickste.material) ? ` ${de(dickste.dicke)} cm` : ''}`, ...werte },
            [...an.davor.map((l, i) => schichtZeile(l, i + 1, q, true)), ...plan.map((s, i) => (an.ab + i === an.kernStelle ? schichtZeile(an.kern!, an.davor.length + i + 1, q, true) : planZeile(s, an.ab + i, an.davor.length + i + 1, stoffe[i], wissen.wand?.beleg ?? null))), ...an.dahinter.map((l, i) => schichtZeile(l, an.davor.length + plan.length + i + 1, q, true))], belege);
        }
        return kennung;
      };
      if (ab.length) aufbau(kRueckbau, { name: `Rückbau an der Außenwand${wo}`, art: 'aussenwand', einheit: 'm2' },
        ab.map((x, i) => schicht(x.lage, `Rückbau: ${x.text}${x.variante ? ` (${x.variante})` : ''}`, i + 1, { teile: json(x.teile) })));
      const neuName = (neu.find((l) => l.stoff) ?? neu[0])?.name ?? 'geplant';
      for (const w of teile) for (const t of teileVon(w)) {
        const ohne = w.sockel?.ab ? (w.sockel.ab * t.flaeche) / teileVon(w).reduce((s, x) => s + x.flaeche, 0) : 0;
        imBestand(w, t, kBestand, kopf, { aufbau: wissen.wand?.beleg ?? null });
        if (geaendert) geplant(w, t, zielFuer(t), '335', `${t.name}: ${neuName}`, 'aussenwand', kopf, { aufbau: w0?.belegZiel ?? null }, false, ohne);
        if (ab.length) leistung(k(w.element, 'rueckbau', ...t.nr), kRueckbau, '394', t.id ? null : k(w.element, 'bestand'),
          { name: `${t.name}: Rückbau`, art: 'rueckbau', teil: 'aussenwand', menge: rund(t.flaeche), einheit: 'm2', rechenweg: flaecheVon(t) }, { ...(t.id ? { bauteilId: t.id } : {}), ...t.mehr });
      }
    }
    // der Sockel: ein Aufbau aus seiner Vorlage, die Fläche über die Wände im Erdgeschoss – seine Höhe ist angenommen, deshalb trägt die Menge keinen Beleg
    const mitSockel = waende.filter((w) => w.sockel);
    if (mitSockel.length) {
      const s = mitSockel[0]!.sockel!, menge = mitSockel.reduce((x, w) => x + w.sockel!.m2, 0);
      aufbau(k('sockel'), { name: `Sockel: ${s.lagen.find((l) => /dämm/i.test(l.name))?.text ?? s.lagen[0]!.text}`, art: 'aussenwand', einheit: 'm2' }, s.lagen.map((l, i) => schicht(l.id, `${l.name}: ${l.text}`, i + 1, { teile: json(l.teile) })));
      leistung(k('sockel'), k('sockel'), '335', null, { name: 'Sockel dämmen und abdichten (angenommen)', art: 'anschluss', teil: 'aussenwand', menge: rund(menge), einheit: 'm2', rechenweg: `Länge der Außenwände im Erdgeschoss ${de(menge / HOEHE)} m × ${de(HOEHE)} m Sockelhöhe${s.ab > 0 ? ' – von der Fassadendämmung abgezogen' : ' – unter der Fassade, über dem Keller'}` }, { belege: { menge: null } });
    }
    // Gerüst und Fensterbänke: über alle Wände zusammen, mit ihrer Position. Ihre Menge folgt aus Wänden und Fenstern – belegt wie der schwächste davon; die
    // Länge der Fensterbänke nur, wo jedes Fenster seine Breite kennt (sonst ist sie aus der Fläche geschätzt)
    const oeffnungen = bilder.filter((b) => b.art === 'fenster'), belegt = (l: Bauteilbild[]): Belege => ({ menge: q.stufe && oeffnungen.length ? schwaechster(l.flatMap((b) => teileVon(b).map((t) => t.mehr.belege.menge)), q.stufe) : null });
    const breiten = oeffnungen.every((b) => teileVon(b).every((t) => Number(t.ort.laenge) > 0));
    const hoehen = oeffnungen.every((b) => teileVon(b).every((t) => Number(t.ort.laenge) > 0 && Number(t.ort.hoehe) > 0));
    for (const [art, name, kg, einheit] of [['geruest', 'Fassadengerüst', '392', 'm2'], ['fensterbank', 'Fensterbänke außen', '334', 'm'], ['leibung', 'Leibungen dämmen', '335', 'm']] as const) {
      const teile = waende.flatMap((w) => w.teile.filter((t) => t.art === art)), menge = teile.reduce((s, t) => s + t.menge, 0), erstes = teile[0];
      if (!erstes || !(menge > 0)) continue;
      aufbau(k(art), { name: erstes.preis.kurz, art: 'sonstiges', einheit }, [schicht(erstes.preis.code, erstes.preis.kurz, 1, { teile: json([[erstes.preis.code, 1]]) })]);
      leistung(k(art), k(art), kg, null, { name, art: art === 'geruest' ? 'geruest' : 'anschluss', teil: 'aussenwand', menge: rund(menge), einheit,
        rechenweg: `Summe über ${waende.length === 1 ? 'die Außenwand' : `${waende.length} Außenwände`}: ${teile.map((t) => de(t.menge)).join(' + ')} ${einheit === 'm2' ? 'm²' : einheit}` }, { belege: art === 'geruest' ? belegt([...waende, ...oeffnungen]) : (art === 'leibung' ? hoehen : breiten) ? belegt(oeffnungen) : { menge: null } });
    }
  }

  // ---------- Fenster: im Bestand ein Aufbau für alle (Verglasung und Rahmen), geplant je Ziel das neue mit Leibung und Fensterbank; der Ausbau ist Rückbau ----------
  const fenster = bilder.filter((b) => b.art === 'fenster'), erstes = fenster.find((b) => b.bestand);
  if (erstes?.bestand) {
    const heute = erstes.bestand, kBestand = k('fenster', 'bestand'), kopf = { art: 'fenster', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' }, uw = (x: number | null) => (x == null ? null : rund(x));
    aufbau(kBestand, { name: `Fenster im Bestand: ${wandText(heute)}`, art: 'fenster', einheit: 'm2', u_wert: uw(erstes.uBestand), moeglich: moeglichText(wissen.fenster), folgt: folgtText(wissen.fenster?.aus) }, heute.map((l, i) => schichtZeile(l, i + 1, q, false, wissen.fenster)), { name: wissen.fenster?.beleg ?? null, u_wert: wissen.fenster?.beleg ?? null });
    for (const { teile, erstes: f0, los, wo, wissen: w0 } of lose(fenster, wissen.fenster)) {
      const danach = f0.ziel!, ab = f0.rueckbau ?? [], neu = danach.find((l) => l.schicht && l.teile.length), kZiel = k('fenster', `ziel${los}`), kAusbau = k('fenster', `rueckbau${los}`), beleg = w0?.belegZiel ?? null;
      if (neu) aufbau(kZiel, { name: `Fenster geplant${wo}: ${neu.text}`, art: 'fenster', einheit: 'm2', u_wert: uw(f0.uZiel), folgt: folgtText(w0?.ausZiel) }, danach.map((l, i) => schichtZeile(l, i + 1, q, true)), { name: beleg, u_wert: beleg });
      if (ab.length) aufbau(kAusbau, { name: `Ausbau der Fenster${wo}`, art: 'fenster', einheit: 'm2' }, ab.map((x, i) => schicht(x.lage, `Ausbau: ${x.text}${x.variante ? ` (${x.variante})` : ''}`, i + 1, { teile: json(x.teile) })));
      for (const f of teile) for (const t of teileVon(f)) {
        if (!(t.flaeche > 0)) continue;
        imBestand(f, t, kBestand, kopf, { aufbau: wissen.fenster?.beleg ?? null }, !!neu || !!aufgestockt?.geht.has(f.element));
        if (neu) geplant(f, t, kZiel, '334', `${t.name}: ${neu.text}`, 'fenster', kopf, { aufbau: beleg }, true);
        if (ab.length) leistung(k(f.element, 'rueckbau', ...t.nr), kAusbau, '394', t.id ? null : k(f.element, 'bestand'),
          { name: `${t.name}: Ausbau`, ...dort(f), art: 'rueckbau', teil: 'fenster', menge: rund(t.flaeche), einheit: 'm2', rechenweg: flaecheVon(t) }, { ...(t.id ? { bauteilId: t.id } : {}), ...t.mehr });
      }
    }
  }

  // ---------- Kellerdecke und Boden: ihre Schichten kennt niemand – der Aufbau trägt den amtlichen Pauschalwert als U-Wert, geplant mit der neuen Dämmung ----------
  for (const b of bilder.filter((x) => x.art === 'kellerdecke' || x.art === 'boden' || (x.art === 'decke_oben' && x.bestand))) {
    const heute = b.bestand ?? [], danach = b.ziel ?? heute, ab = b.rueckbau ?? [], neu = danach.find((l) => l.id === 'daemmung' && l.teile.length), oben = b.art === 'decke_oben', decke = oben || b.art === 'kellerdecke', w = oben ? wissen.decke : wissen.unten, uw = (x: number | null) => (x == null ? null : rund(x));
    const kopf = { art: decke ? 'decke' : 'bodenplatte', lage: decke ? 'innen' : 'aussen', grenzt_an: oben ? obenDrauf : decke ? 'keller' : 'erdreich', einheit: 'm2' }, text = (l: Wandlage[]) => l.map((x) => x.text).join(' · ');
    aufbau(k(b.element, 'bestand'), { name: `${b.name} im Bestand: ${text(heute)}`, art: kopf.art, einheit: 'm2', u_wert: uw(b.uBestand), moeglich: moeglichText(w), folgt: folgtText(w?.aus) }, heute.map((l, i) => schichtZeile(l, i + 1, q, false, w)), { name: w?.beleg ?? null, u_wert: w?.beleg ?? null });
    if (neu) aufbau(k(b.element, 'ziel'), { name: `${b.name} geplant: ${neu.text}`, art: kopf.art, einheit: 'm2', u_wert: uw(b.uZiel), folgt: folgtText(w?.ausZiel) }, danach.map((l, i) => schichtZeile(l, i + 1, q, true)), { name: w?.belegZiel ?? null, u_wert: w?.belegZiel ?? null });
    if (ab.length) aufbau(k(b.element, 'rueckbau'), { name: `${b.name}: Dämmung ausbauen`, art: kopf.art, einheit: 'm2' }, ab.map((x, i) => schicht(x.lage, `Rückbau: ${x.text}${x.variante ? ` (${x.variante})` : ''}`, i + 1, { teile: json(x.teile) })));
    for (const t of teileVon(b)) {
      imBestand(b, t, k(b.element, 'bestand'), kopf, { aufbau: w?.beleg ?? null });
      if (neu) geplant(b, t, k(b.element, 'ziel'), oben ? '353' : '354', `${t.name}: ${neu.text}`, oben ? 'dach' : 'unten', kopf, { aufbau: w?.belegZiel ?? null });
      if (ab.length) leistung(k(b.element, 'rueckbau'), k(b.element, 'rueckbau'), '394', k(b.element, 'bestand'), { name: `${t.name}: Rückbau`, art: 'rueckbau', teil: 'unten', menge: rund(t.flaeche), einheit: 'm2', rechenweg: flaecheVon(t) }, t.mehr);
    }
  }

  // ---------- Heizung, Lüftung, Solaranlagen: Technik als eigene Bauteilart, ein Stück für das Haus – im Bestand festgestellt oder angenommen, geplant entschieden ----------
  for (const b of bilder) {
    if (!istAnlage(b.art)) continue;
    const { name: anlage, bauteilart: art, kg } = ANLAGEN[b.art], heute = (b.bestand ?? []).filter((l) => !l.keine), neu = (b.ziel ?? []).filter((l) => l.teile.length), ab = b.rueckbau ?? [], w = wissen[b.art], kopf = { art, lage: 'innen', einheit: 'stk' };
    if (heute.length) aufbau(k(b.element, 'bestand'), { name: `${anlage} im Bestand: ${heute[0]!.text}`, art, einheit: 'stk', moeglich: moeglichText(w), folgt: folgtText(w?.aus) }, heute.map((l, i) => schichtZeile(l, i + 1, q, false, w)), { name: w?.beleg ?? null });
    if (neu.length) aufbau(k(b.element, 'ziel'), { name: `${anlage} geplant: ${neu[0]!.text}`, art, einheit: 'stk', folgt: folgtText(w?.ausZiel) }, neu.map((l, i) => schichtZeile(l, i + 1, q, true)), { name: w?.belegZiel ?? null });
    if (ab.length) aufbau(k(b.element, 'rueckbau'), { name: `${anlage}: ${ab[0]!.variante}`, art, einheit: 'stk' }, ab.map((x, i) => schicht(x.lage, `Rückbau: ${x.text} (${x.variante})`, i + 1, { teile: json(x.teile) })));
    for (const t of teileVon(b)) {
      if (heute.length) imBestand(b, t, k(b.element, 'bestand'), kopf, { menge: w?.beleg ?? null, aufbau: w?.beleg ?? null }, neu.length > 0);   // dass es eine gibt, sagt derselbe Beleg wie, welche es ist
      if (neu.length) geplant(b, t, k(b.element, 'ziel'), kg, `${t.name}: ${neu[0]!.text}`, 'technik', kopf, { menge: w?.belegZiel ?? null, aufbau: w?.belegZiel ?? null }, heute.length > 0);
      if (ab.length) leistung(k(b.element, 'rueckbau'), k(b.element, 'rueckbau'), '494', k(b.element, 'bestand'), { name: `${t.name}: Rückbau`, art: 'rueckbau', teil: 'technik', menge: 1, einheit: 'stk', rechenweg: 'eine Anlage für das Haus' }, { ...t.mehr, belege: { menge: w?.beleg ?? null } });
    }
  }

  // ---------- Oberste Geschossdecke: das Bauteil im Bestand, und was an ihm geleistet wird mit seinen Positionen ----------
  for (const b of bilder.filter((x) => x.art === 'decke_oben' && !x.bestand)) {
    const kopf = { art: 'decke', lage: '', grenzt_an: obenDrauf, einheit: 'm2' }, stellen = teileVon(b);
    for (const t of stellen) imBestand(b, t, null, kopf);
    if (!b.teile.length) continue;
    const name = `Oberste Geschossdecke dämmen: ${b.teile[0]!.preis.kurz}`;
    aufbau(k(b.element, 'ziel'), { name, art: 'decke', einheit: 'm2' }, positionsZeilen(b.teile, b.flaeche));
    for (const t of stellen) geplant(b, t, k(b.element, 'ziel'), '353', stellen.length > 1 ? `${t.name}: ${name}` : name, 'dach', kopf);
  }

  // ---------- Dach: geplant seine Schichten von außen nach innen, mit Positionen an den neuen; was geht, ist Rückbau; der Dachfang ist Gerüst ----------
  for (const b of bilder.filter((x) => x.art === 'dach')) {
    const kopf = { art: 'dach', lage: 'aussen', grenzt_an: 'aussenluft', einheit: 'm2' }, stellen = teileVon(b), danach = b.ziel ?? [], ab = b.rueckbau ?? [], innen = b.verfahren !== 'aussen', zwischen = danach.find((l) => l.id === 'zwischen');
    // gedeckt wird auch der Überstand: Deckung und Lattung zählen je m² Dämmfläche entsprechend mehr
    const mehr = b.flaeche > 0 && (b.brutto ?? 0) > b.flaeche + 0.01 ? b.brutto! / b.flaeche : 1, ueber = <L extends { teile: Position[] }>(id: string, l: L): L => (mehr > 1 && MIT_UEBERSTAND.has(id) ? { ...l, teile: l.teile.map(([c, f]) => [c, rund(f * mehr, 5)] as Position) } : l);
    // was heute zwischen den Sparren ist – ein kaltes Dach hat noch keinen Aufbau
    const heute = b.kalt ? [] : b.bestand ?? [], beleg = wissen.dach?.beleg ?? null;
    if (heute.length && stellen.some((t) => !t.id)) aufbau(k(b.element, 'bestand'), { name: `Dach im Bestand: ${wandText(heute)}`, art: 'dach', einheit: 'm2', u_wert: heute.some((l) => l.uAmtlich != null) && b.uBestand != null ? rund(b.uBestand) : null, moeglich: moeglichText(wissen.dach), folgt: folgtText(wissen.dach?.aus) }, heute.map((l, i) => schichtZeile(l, i + 1, q, false, wissen.dach)), { name: beleg, u_wert: beleg });
    for (const t of stellen) imBestand(b, t, heute.length && !t.id ? k(b.element, 'bestand') : null, kopf, { aufbau: beleg });
    if (danach.some((l) => l.teile.length)) {
      const name = b.kalt ? `Dachgeschoss ausbauen: Dachschräge dämmen und bekleiden${zwischen?.d ? `, ${de(zwischen.d * 100)} cm zwischen den Sparren` : ''}` : `Dach dämmen: ${innen ? 'von innen, zwischen den Sparren' : 'von außen, auf den Sparren'}`;
      aufbau(k(b.element, 'ziel'), { name, art: 'dach', einheit: 'm2', u_wert: danach.some((l) => l.uAmtlich != null) && b.uZiel != null ? rund(b.uZiel) : null, folgt: folgtText(wissen.dach?.ausZiel) }, danach.map((l, i) => schichtZeile(ueber(l.id, l), i + 1, q, true)), { name: wissen.dach?.belegZiel ?? null });
      if (ab.length) aufbau(k(b.element, 'rueckbau'), { name: 'Rückbau am Dach', art: 'dach', einheit: 'm2' }, ab.map((x) => ueber(x.lage, x)).map((x, i) => schicht(x.lage, `Rückbau: ${x.text}`, i + 1, { teile: json(x.teile) })));
      for (const t of stellen) {
        // von innen ist es eine Dachbekleidung (KG 364, wie die Vorlage), von außen ein Dachbelag (KG 363)
        geplant(b, t, k(b.element, 'ziel'), innen ? '364' : '363', stellen.length > 1 ? `${t.name}: ${name}` : name, 'dach', kopf, { aufbau: wissen.dach?.belegZiel ?? null });
        if (ab.length) leistung(k(b.element, 'rueckbau', ...t.nr), k(b.element, 'rueckbau'), '394', t.id ? null : k(b.element, 'bestand'), { name: `${t.name}: Rückbau`, art: 'rueckbau', teil: 'dach', menge: rund(t.flaeche), einheit: 'm2', rechenweg: flaecheVon(t) }, { ...(t.id ? { bauteilId: t.id } : {}), ...t.mehr });
      }
    }
    const fang = b.teile.filter((t) => t.art === 'fang');
    if (fang.length) {
      const menge = fang.reduce((s, t) => s + t.menge, 0);
      aufbau(k(b.element, 'fang'), { name: fang[0]!.preis.kurz, art: 'sonstiges', einheit: 'm' }, [schicht(fang[0]!.preis.code, fang[0]!.preis.kurz, 1, { teile: json([[fang[0]!.preis.code, 1]]) })]);
      // seine Länge kommt aus den Hausmaßen: Steht das Dach aus dem Plan da, gehört er zu keiner einzelnen Dachfläche
      leistung(k(b.element, 'fang'), k(b.element, 'fang'), '392', stellen[0]!.id ? null : k(b.element, 'bestand'), { name: 'Dachfanggerüst', art: 'geruest', teil: 'dach', menge: rund(menge), einheit: 'm', rechenweg: `an „${b.name}“: ${fang.map((t) => de(t.menge)).join(' + ')} m` });
    }
  }

  // ---------- Neubau und Innenausbau: je Körper des Hauses ein Bauteil mit allen Schichten, und je Vorlage eine Leistung „herstellen“ mit ihren Positionen
  // über seine Menge. Was an keinem Körper hängt (Baugrube, Gerüst, Rückbau), ist nur eine Leistung. Boden, Wand und Decke eines Raums hängen am Raum:
  // Ihr Aufbau trägt die Positionen, was daran zu leisten ist, führt das Raumbuch (raumvergleich.ts). ----------
  const alleTeile = bilder.flatMap((b) => (b.neu ? [{ b, n: b.neu }] : [])), raumteile = alleTeile.flatMap(({ b, n }) => n.stuecke.flatMap((s) => s.mengen.flatMap((m) => { const x = raumKoerperLesen(m.koerper); return x ? [{ ...x, n, s }] : []; })));
  // eine Vorlage gibt es im Bestand je Wohnung (und je Anbau) anders gewählt: Dann ist es ein anderer Aufbau
  const nr = (b: Bauteilbild, s: Neubaustueck) => (istInnen(b.element) || istAnbauElement(b.element) ? `${s.vorlage}-${pruefsumme(JSON.stringify(s.schichten.map((l) => [l.id, l.text]))).slice(0, 8)}` : s.vorlage), heisst = (s: Neubaustueck) => [s.name, ...(s.anders ?? [])].join(' · ');
  for (const { raum, rolle, n, s } of raumteile) { const { art, einheit: e } = koerperArt(`raum_${rolle}`), kAufbau = k('innen', rolle, s.vorlage, pruefsumme(JSON.stringify(s.schichten.map((l) => [l.id, l.text]))).slice(0, 8)), fest = s.schichten.filter((l) => !l.schicht).flatMap((l) => l.teile);
    if (!aufbauten.some((x) => x.kennung === kAufbau)) aufbau(kAufbau, { name: heisst(s), art, einheit: e, teile: fest.length ? json(fest) : null }, s.schichten.filter((l) => l.schicht).map((l, i) => schicht(l.id, `${l.name}: ${l.text}`, i + 1, { teile: json(l.teile) })), { name: n.beleg });
    raumflaechen.push({ raum, rolle, aufbau: kAufbau, beleg: n.beleg }); }
  const neueTeile = alleTeile.map(({ b, n }) => ({ b, n: { ...n, stuecke: n.stuecke.map((s) => ({ ...s, mengen: s.mengen.filter((m) => !raumKoerperLesen(m.koerper)) })).filter((s) => s.mengen.length) } })), koerper = new Map<string, { m: Menge; stuecke: { b: Bauteilbild; n: NonNullable<Bauteilbild['neu']>; s: Neubaustueck; m: Menge }[] }>();
  const einheit = (e: string) => ({ 'm²': 'm2', 'm³': 'm3', St: 'stk', psch: 'psch' }[e] ?? e), beleg = (m: Menge): Belege => ({ menge: (m.aus && flaechenBeleg.get(m.aus)) || null });
  for (const { b, n } of neueTeile) for (const s of n.stuecke) for (const m of s.mengen) if (m.koerper) { const da = koerper.get(m.koerper), dort = da?.stuecke.find((x) => x.s === s);
    // dieselbe Vorlage in zwei Mengen (die Wand und ihr Streifen hinter dem Sockel): Das Bauteil ist so groß wie beide
    if (dort) dort.m = { ...dort.m, menge: dort.m.menge + m.menge }; else if (da) da.stuecke.push({ b, n, s, m }); else koerper.set(m.koerper, { m, stuecke: [{ b, n, s, m }] }); }
  for (const [v, s] of new Map(neueTeile.flatMap(({ b, n }) => n.stuecke.filter((x) => !x.betrag).map((x) => [nr(b, x), x] as const))))
    // der Zusatz unterscheidet ihn in der Liste vom Aufbau des ganzen Bauteils, der genauso hieße (Entscheidung von Matthias, 25.12.2026)
    aufbau(k('neu.vorlage', v), { name: `${heisst(s)} (Leistung)`, art: s.mengen[0]?.koerper ? koerperArt(s.mengen[0].koerper).art : 'sonstiges', einheit: einheit(s.einheit) }, s.schichten.map((l, i) => schicht(l.id, `${l.name}: ${l.text}`, i + 1, { teile: json(l.teile) })));
  // hinter dem Sockel fehlt der Wand ihre äußere Schicht: Was dort zu leisten ist, hat einen eigenen Aufbau
  for (const [v, s, statt] of new Map(neueTeile.flatMap(({ b, n }) => n.stuecke.flatMap((s) => s.mengen.flatMap((m) => (m.statt ? [[nr(b, s), [nr(b, s), s, m.statt] as const] as const] : []))))).values())
    aufbau(k('neu.vorlage', v, 'sockel'), { name: `${heisst(s)} – hinter dem Sockel (Leistung)`, art: 'aussenwand', einheit: einheit(s.einheit) }, s.schichten.filter((l) => l.name !== statt).map((l, i) => schicht(l.id, `${l.name}: ${l.text}`, i + 1, { teile: json(l.teile) })));
  // ein eigener Betrag hat nur dann einen Aufbau, wenn er ins LV soll: ohne Schichten und Positionen steht er dort als eine Position
  for (const { b, n } of neueTeile) for (const s of n.stuecke) if (s.betrag && s.imLv) aufbau(k('neu.vorlage', nr(b, s)), { name: s.imLv, art: 'sonstiges', einheit: einheit(s.einheit) }, []);
  for (const [id, { m, stuecke }] of koerper) {
    const { art, lage, grenzt_an, einheit: e } = koerperArt(id), vorlagen = stuecke.map((x) => nr(x.b, x.s)).join('+'), kAufbau = k('neu.bau', art, vorlagen), offen = [...new Map(stuecke.filter((x) => x.n.offen.length > 1).map((x) => [x.b.element, x])).values()], dach = stuecke.some((x) => /^neu\.oberste_decke/.test(x.b.element));
    // der Aufbau eines Bauteils folgt aus den Entscheidungen zu allen Teilen, die an ihm gebaut werden (Decke: Rohdecke und Bekleidung)
    const woher = schwaechster(stuecke.map((x) => x.n.beleg), (b) => stuecke.find((x) => x.n.beleg === b)?.n.stufe);
    // woraus das Bauteil im Querschnitt besteht: in der Reihenfolge von außen nach innen, Decken und Böden von oben nach unten – oder, wenn der Baukasten es nicht nennt, nur die Schichten beim Namen
    const quer = querschnitt(stuecke.map((x) => x.s)), uw = art === 'fenster' || art === 'tuer' ? stuecke.flatMap((x) => x.s.schichten).find((l) => l.uw != null)?.uw : undefined;
    const zeilen = quer ? (['decke', 'bodenbelag', 'bodenplatte'].includes(art) ? [...quer.lagen].reverse() : quer.lagen).map((l, i) => schichtZeile(l, i + 1, q, false)) : stuecke.flatMap((x) => x.s.schichten.filter((l) => l.schicht)).map((l, i) => schicht(l.id, `${l.name}: ${l.text}`, i + 1));
    if (!aufbauten.some((x) => x.kennung === kAufbau)) aufbau(kAufbau, { name: [...new Set(stuecke.map((x) => heisst(x.s)))].join(' · '), art, einheit: e, ...(uw != null ? { u_wert: uw } : {}),
      moeglich: offen.length ? JSON.stringify({ entscheidung: true, wahl: offen.flatMap((x) => x.n.offen.map((t): [string, number] => [offen.length > 1 ? `${x.b.name}: ${t}` : t, rund(1 / x.n.offen.length, 3)])) } satisfies Moeglichkeiten) : '' },
    zeilen, { name: woher, u_wert: woher });
    // gebaut wird mitunter mehr, als das Bauteil groß ist (die Deckung mit Überstand) – seine Größe ist die kleinste Menge
    const eigen = stuecke.map((x) => x.m).reduce((x, y) => (y.menge < x.menge ? y : x));
    bauteile.push({ kennung: k(`neu.${id}`, 'ziel'), aufbau: kAufbau, kg: null, ebene: m.ebene, belege: { ...beleg(eigen), aufbau: woher }, werte: { ...(m.geschoss ? { geschoss: m.geschoss } : {}), art, lage, einheit: e, grenzt_an: dach ? 'dachraum' : id === 'decke.-1' ? 'keller' : grenzt_an ?? '', menge: rund(eigen.menge), name: m.name, zustand: '', gebaeude } });
  }
  for (const { b, n } of neueTeile) for (const s of n.stuecke) for (const m of s.mengen) {
    const kg = s.vorlage.slice(0, 3), art = m.koerper ? koerperArt(m.koerper).art : '';
    // was abgebrochen wird, steht schon da: als Bauteil des Bestands oder aus dem Plan – daran hängt sein Rückbau. Ein eigener Betrag hat keine Positionen
    const weg = m.abbruch, an = weg?.kennung ? k(weg.kennung, 'bestand') : m.koerper ? k(`neu.${m.koerper}`, 'ziel') : null;
    leistung(k(b.element, 'herstellen', s.vorlage, m.koerper ?? '', ...(weg?.id ? [weg.id] : []), ...(m.statt ? ['sockel'] : [])), s.betrag && !s.imLv ? null : k('neu.vorlage', nr(b, s), ...(m.statt ? ['sockel'] : [])), kg, an, { ...(s.betrag ? { betrag: s.betrag } : {}), name: `${m.name}${m.statt ? ' hinter dem Sockel' : ''}: ${heisst(s)}`, ...(m.raeume?.length ? { raeume: m.raeume.join(',') } : {}), art: kg === '392' ? 'geruest' : weg || (kg === '394' && s.vorlage !== '394.09') ? 'rueckbau' : /^39/.test(kg) ? '' : 'herstellen',
      teil: weg?.teil ?? { aussenwand: 'aussenwand', fenster: 'fenster', dach: 'dach', bodenplatte: 'unten', heizung: 'technik', lueftung: 'technik' }[art || (m.zu ? koerperArt(m.zu).art : '')] ?? '', menge: rund(m.menge), einheit: einheit(s.einheit), rechenweg: m.text }, { ...(weg?.id ? { bauteilId: weg.id } : {}), belege: beleg(m) });
  }
  // die Fenster des alten Dachgeschosses gehen mit seinen Wänden: Sie kosten nichts für sich
  for (const b of bilder) if (b.art === 'fenster' && aufgestockt?.geht.has(b.element)) for (const t of teileVon(b)) if (!t.id && t.flaeche > 0) leistung(k(b.element, 'rueckbau'), null, '394', k(b.element, 'bestand'), { name: `${t.name}: gehen mit dem alten Dachgeschoss`, art: 'rueckbau', teil: 'fenster', menge: 0, einheit: 'm2', rechenweg: 'im Abbruch des alten Dachgeschosses enthalten' });
  // ein Aufbau des Bestands ist heute da; geplant entfällt er, wenn kein Teil mehr bleibt, das ihn hat (neue Fenster, neue Heizung)
  for (const a of aufbauten) if (bleibt.has(a.kennung)) a.werte.zustand = bleibt.get(a.kennung) ? 'bestand' : 'abbruch';
  return { aufbauten, bauteile, leistungen, raumflaechen };
}

/** Was es am Haus noch gibt, ohne dass der Rechenkern damit rechnet (Konzept: der Geometriegenerator erzeugt „Geschosse, Räume, Wände, Decken, Dächer …“): die Decke
 *  über jedem Geschoss, das heute eines über sich hat, so groß wie dieses, und das Dach über einem kalten Dachraum oder das Flachdach. Die oberste
 *  Geschossdecke, die Kellerdecke und das geneigte Dach der Hülle führt `sollAus`. Woraus Decken und Dach bestehen, sagt noch keine Bibliothek: Sie stehen ohne
 *  Aufbau da. `planDecken`: Ein Plan zeigt die Decken – dann gibt es sie schon. */
export function geometrie(gebaeude: string, haus: Pick<Haus, 'geschosse' | 'elemente' | 'dachHeute' | 'aufgestockt'>, planDecken = false): (SollBauteil & { ebene: number | null })[] {
  const heute = haus.geschosse.filter((x) => !x.neu), belegt = new Set(haus.elemente.filter((e) => e.art === 'decke_oben' || e.art === 'kellerdecke').map((e) => e.ebene)), d = haus.dachHeute;
  const teil = (kennung: string, ebene: number | null, menge: number, beleg: string | undefined, werte: Werte) => ({ kennung: `${GW}${kennung}:bestand`, ebene, aufbau: null, kg: null, belege: (beleg ? { menge: beleg } : {}) as Belege, werte: { ...werte, einheit: 'm2', menge, zustand: 'bestand', gebaeude } });
  return [...(planDecken ? [] : heute.filter((x) => heute.some((y) => y.ebene === x.ebene + 1) && !belegt.has(x.ebene)).map((x) => teil(`decke.${x.ebene}`, x.ebene, x.flaeche, x.beleg, { art: 'decke', lage: 'innen', name: `Decke über ${x.name}` }))),
    // unter einer Aufstockung geht das alte Dach; vom Flachdach bleibt die Rohdecke als Decke zwischen den Geschossen
    ...(d ? [{ ...teil('dach', null, d.flaeche, d.beleg, { art: 'dach', lage: 'aussen', grenzt_an: 'aussenluft', name: d.name }) }].map((x) => (haus.aufgestockt ? { ...x, werte: { ...x.werte, zustand: 'abbruch' } } : x)) : []),
    ...(haus.aufgestockt?.rohdecke && !planDecken ? [teil(`decke.${haus.aufgestockt.ab - 1}`, haus.aufgestockt.ab - 1, haus.aufgestockt.rohdecke, undefined, { art: 'decke', lage: 'innen', name: 'Rohdecke unter dem alten Flachdach' })] : [])];
}
