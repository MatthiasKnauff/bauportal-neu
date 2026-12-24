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
import type { Teil as Position } from '../gebaeudemodell/baukasten';
import type { Bauteilbild, Teilelement, Wandlage } from './wand';

/** Kennung der Zeilen, die aus den Angaben zum Gebäude geführt werden – daran (und am Gebäude) erkennt der Abgleich seine Zeilen wieder. */
export const GW = 'gw:';
export interface SollSchicht { kennung: string; werte: Werte }
export interface SollAufbau { kennung: string; werte: Werte; schichten: SollSchicht[] }
/** `aufbau`: Kennung des Aufbaus (ohne: Bauteil ohne Aufbau); `kg`: Nummer der Kostengruppe, wenn sie nicht aus Art und Lage folgt. */
/** `ersetzt`: das Bauteil (seine Kennung in der Datenbank, nicht die des Generators), neben das dieses geplante tritt – eine Wand aus dem Plan. */
export interface SollBauteil { kennung: string; aufbau: string | null; kg: string | null; werte: Werte; ersetzt?: string; /** Beleg der Menge, wenn sie aus einem Bauteil mit Beleg kommt (Wand aus dem Plan) */ belegMenge?: string }
/** Eine Leistung aus dem Vergleich der Zustände: `aufbau` trägt ihre Positionen, `bauteil` ist die Kennung des Bauteils, aus dem die Menge kommt. */
/** … `bauteilId`: dasselbe für ein Bauteil, das nicht der Generator führt (eine Wand aus dem Plan). */
export interface SollLeistung { kennung: string; aufbau: string | null; kg: string | null; bauteil: string | null; bauteilId?: string; belegMenge?: string; werte: Werte }
export interface Soll { aufbauten: SollAufbau[]; bauteile: SollBauteil[]; leistungen: SollLeistung[] }
/** Was der Generator aus den Katalogen braucht: den Baustoff zu einer Kennung und den Rechenwert λ eines Stoffs, den die Rechnung selbst vergibt. */
export interface Stoffquelle { baustoffId: (kennung: string) => string | null; lambda: (stoff: string) => number | null }

const rund = (x: number, stellen = 2) => { const f = 10 ** stellen; return Math.round(x * f) / f; };
const json = (teile: Position[]) => JSON.stringify(teile);

/** Eine Zeile „Schicht“ – immer mit allen Feldern, die der Generator führt: Was nicht (mehr) gilt, steht ausdrücklich leer da. */
const schicht = (kennung: string, material: string, reihe: number, mehr: Werte = {}): SollSchicht => ({ kennung, werte: { material, reihe, dicke: null, baustoff: null, lambda: null, teile: null, ...mehr } });
/** Eine Schicht des Querschnitts als Zeile: Material, Dicke in cm, Baustoff aus dem Katalog – oder λ, wenn die Rechnung den Stoff selbst
 *  vergibt (alte Dämmung) oder der Katalog die Schicht nur mit ihrem Wärmedurchlasswiderstand führt (Fachwerk, Fertigteil). */
function schichtZeile(l: Wandlage, reihe: number, q: Stoffquelle, mitPositionen: boolean): SollSchicht {
  const bs = l.stoff ? q.baustoffId(l.stoff) : null, lambda = bs ? null : l.stoff ? q.lambda(l.stoff) : l.r && l.d ? l.d / l.r : null;
  return schicht(l.id, `${l.name}: ${l.text}`, reihe, { dicke: l.d != null ? rund(l.d * 100, 1) : null, baustoff: bs, lambda: lambda != null ? rund(lambda, 3) : null, teile: mitPositionen && l.teile.length ? json(l.teile) : null });
}
/** Positionen eines Bauteils (Dach, Decke) als Schichten eines Aufbaus: je Position eine Zeile, die Menge je Einheit des Bauteils. Dieselbe
 *  Position zweimal zählt zusammen – die Kennung der Zeile ist die Nummer der Position, und die gibt es je Aufbau einmal. */
function positionsZeilen(teile: Teilelement[], menge: number): SollSchicht[] {
  const je = new Map<string, { kurz: string; menge: number }>();
  for (const t of teile) je.set(t.preis.code, { kurz: t.preis.kurz, menge: (je.get(t.preis.code)?.menge ?? 0) + t.menge });
  return [...je].map(([code, x], i) => schicht(code, x.kurz, i + 1, { teile: json([[code, menge > 0 ? rund(x.menge / menge, 4) : 1]]) }));
}
const tragende = (lagen: Wandlage[]) => lagen.find((l) => l.id === 'trag') ?? lagen.find((l) => l.schicht && l.stoff) ?? lagen[0];

/** Die Zeilen des Gebäudemodells für die Hülle: aus den Bauteilbildern des wahrscheinlichsten Gebäudes. `gebaeude`: Kennung des Gebäudes.
 *  `planWaende`: je Wand des Rechenmodells die Außenwände, die schon als Bauteile im Gebäudemodell stehen (aus einem Plan) – ein Bauteil gibt
 *  es einmal: Für sie führt der Generator kein Bauteil im Bestand; das Geplante und der Rückbau hängen an ihnen. */
export function sollAus(gebaeude: string, bilder: Bauteilbild[], q: Stoffquelle, planWaende: Map<string, { id: string; name: string; flaeche: number; beleg?: string | null }[]> = new Map()): Soll {
  const aufbauten: SollAufbau[] = [], bauteile: SollBauteil[] = [], leistungen: SollLeistung[] = [];
  const de = (x: number) => rund(x).toLocaleString('de-DE');
  const leistung = (kennung: string, aufbau: string | null, kg: string | null, bauteil: string | null, werte: Werte, mehr: { belegMenge?: string } = {}) => leistungen.push({ kennung, aufbau, kg, bauteil, ...mehr, werte: { ...werte, gebaeude } });
  /** Was an einem geplanten Bauteil herzustellen ist: die Positionen seines Aufbaus (sie stehen nur an den neuen Schichten), über seine Fläche. */
  const herstellen = (kennung: string, aufbau: string, kg: string, bauteil: string, name: string, teil: string, flaeche: number, woher: string, mehr: { belegMenge?: string } = {}) =>
    leistung(kennung, aufbau, kg, bauteil, { name: `${name} – herstellen`, art: 'herstellen', teil, menge: rund(flaeche), einheit: 'm2', rechenweg: `Fläche von „${woher}“: ${de(flaeche)} m²` }, mehr);
  // die Kennung gilt innerhalb des Gebäudes: „dach“ oder „wand.eg“ gibt es je Gebäude einmal – zu welchem die Zeile gehört, sagt ihr Feld „gebaeude“
  const k = (...teile: string[]) => `${GW}${teile.join(':')}`;
  const bauteil = (kennung: string, aufbau: string | null, kg: string | null, werte: Werte) => bauteile.push({ kennung, aufbau, kg, werte: { ...werte, gebaeude } });
  const aufbau = (kennung: string, werte: Werte, schichten: SollSchicht[]) => aufbauten.push({ kennung, werte: { ...werte, gebaeude }, schichten });

  // ---------- Außenwände: die Schichten gelten für die ganze Hülle – ein Aufbau heute, einer danach, einer für den Rückbau ----------
  const waende = bilder.filter((b) => b.art === 'aussenwand' || b.art === 'dachwand'), erste = waende.find((b) => b.bestand);
  if (erste?.bestand) {
    const heute = erste.bestand, danach = erste.ziel ?? heute, ab = erste.rueckbau ?? [];
    const neu = danach.filter((l) => l.teile.length > 0), geaendert = neu.length > 0 || ab.length > 0 || danach.length !== heute.length;
    const kBestand = k('wand', 'bestand'), kZiel = k('wand', 'ziel'), kRueckbau = k('wand', 'rueckbau');
    aufbau(kBestand, { name: `Außenwand im Bestand: ${tragende(heute)?.text ?? ''}`.trim(), art: 'aussenwand', einheit: 'm2' }, heute.map((l, i) => schichtZeile(l, i + 1, q, false)));
    if (geaendert) aufbau(kZiel, { name: `Außenwand geplant: ${(neu.find((l) => l.stoff) ?? neu[0] ?? tragende(danach))?.text ?? ''}`.trim(), art: 'aussenwand', einheit: 'm2' }, danach.map((l, i) => schichtZeile(l, i + 1, q, true)));
    if (ab.length) aufbau(kRueckbau, { name: 'Rückbau an der Außenwand', art: 'aussenwand', einheit: 'm2' },
      ab.map((x, i) => schicht(x.lage, `Rückbau: ${x.text}${x.variante ? ` (${x.variante})` : ''}`, i + 1, { teile: json(x.teile) })));
    for (const w of waende) {
      const kopf = { art: 'aussenwand', lage: 'aussen', menge: rund(w.flaeche), einheit: 'm2' };
      const neuName = (neu.find((l) => l.stoff) ?? neu[0])?.name ?? 'geplant', plan = planWaende.get(w.element);
      if (plan?.length) {   // die Wände stehen schon da: das Geplante und der Rückbau je Wand aus dem Plan, mit ihrer Fläche
        for (const pw of plan) {
          const mitBeleg = pw.beleg ? { belegMenge: pw.beleg } : {};
          if (geaendert) { bauteile.push({ kennung: k(w.element, 'ziel', pw.id), aufbau: kZiel, kg: null, ersetzt: pw.id, ...mitBeleg, werte: { ...kopf, menge: rund(pw.flaeche), name: `${pw.name || w.name}: ${neuName}`, zustand: '', gebaeude } });
            herstellen(k(w.element, 'herstellen', pw.id), kZiel, '335', k(w.element, 'ziel', pw.id), `${pw.name || w.name}: ${neuName}`, 'aussenwand', pw.flaeche, pw.name || w.name, mitBeleg); }
          if (ab.length) leistungen.push({ kennung: k(w.element, 'rueckbau', pw.id), aufbau: kRueckbau, kg: '394', bauteil: null, bauteilId: pw.id, ...mitBeleg,
            werte: { name: `${pw.name || w.name}: Rückbau`, art: 'rueckbau', teil: 'aussenwand', menge: rund(pw.flaeche), einheit: 'm2', rechenweg: `Fläche von „${pw.name || w.name}“ aus dem Plan: ${de(pw.flaeche)} m²`, gebaeude } });
        }
        continue;
      }
      bauteil(k(w.element, 'bestand'), kBestand, null, { ...kopf, name: w.name, zustand: 'bestand' });
      if (geaendert) { bauteil(k(w.element, 'ziel'), kZiel, null, { ...kopf, name: `${w.name}: ${neuName}`, zustand: '' }); herstellen(k(w.element, 'herstellen'), kZiel, '335', k(w.element, 'ziel'), `${w.name}: ${neuName}`, 'aussenwand', w.flaeche, w.name); }
      if (ab.length) leistung(k(w.element, 'rueckbau'), kRueckbau, '394', k(w.element, 'bestand'), { name: `${w.name}: Rückbau`, art: 'rueckbau', teil: 'aussenwand', menge: rund(w.flaeche), einheit: 'm2', rechenweg: `Fläche von „${w.name}“: ${de(w.flaeche)} m²` });
    }
    // Gerüst und Fensterbänke: über alle Wände zusammen, mit ihrer Position
    for (const [art, name, kg, einheit] of [['geruest', 'Fassadengerüst', '392', 'm2'], ['fensterbank', 'Fensterbänke außen', '334', 'm']] as const) {
      const teile = waende.flatMap((w) => w.teile.filter((t) => t.art === art)), menge = teile.reduce((s, t) => s + t.menge, 0), erstes = teile[0];
      if (!erstes || !(menge > 0)) continue;
      aufbau(k(art), { name: erstes.preis.kurz, art: 'sonstiges', einheit }, [schicht(erstes.preis.code, erstes.preis.kurz, 1, { teile: json([[erstes.preis.code, 1]]) })]);
      leistung(k(art), k(art), kg, null, { name, art: art === 'geruest' ? 'geruest' : 'anschluss', teil: 'aussenwand', menge: rund(menge), einheit,
        rechenweg: `Summe über ${waende.length === 1 ? 'die Außenwand' : `${waende.length} Außenwände`}: ${teile.map((t) => de(t.menge)).join(' + ')} ${einheit === 'm2' ? 'm²' : einheit}` });
    }
  }

  // ---------- Dach und oberste Geschossdecke: das Bauteil im Bestand, und was an ihm geleistet wird mit seinen Positionen ----------
  for (const b of bilder.filter((x) => x.art === 'dach' || x.art === 'decke_oben')) {
    const dach = b.art === 'dach', art = dach ? 'dach' : 'decke', kopf = { art, lage: dach ? 'aussen' : '', menge: rund(b.flaeche), einheit: 'm2' };
    bauteil(k(b.element, 'bestand'), null, null, { ...kopf, name: b.name, zustand: 'bestand' });
    // der Dachfang ist Gerüst (KG 392), keine Schicht des Dachs
    const fang = b.teile.filter((t) => t.art === 'fang'), teile = b.teile.filter((t) => t.art !== 'fang');
    if (teile.length) {
      const name = dach ? `Dach dämmen: ${b.verfahren === 'innen' ? 'von innen, zwischen den Sparren' : 'von außen, auf den Sparren'}` : `Oberste Geschossdecke dämmen: ${teile[0]!.preis.kurz}`;
      aufbau(k(b.element, 'ziel'), { name, art, einheit: 'm2' }, positionsZeilen(teile, b.flaeche));
      bauteil(k(b.element, 'ziel'), k(b.element, 'ziel'), null, { ...kopf, name, zustand: '' });
      herstellen(k(b.element, 'herstellen'), k(b.element, 'ziel'), dach ? '363' : '353', k(b.element, 'ziel'), name, 'dach', b.flaeche, b.name);
    }
    if (fang.length) {
      const menge = fang.reduce((s, t) => s + t.menge, 0);
      aufbau(k(b.element, 'fang'), { name: fang[0]!.preis.kurz, art: 'sonstiges', einheit: 'm' }, [schicht(fang[0]!.preis.code, fang[0]!.preis.kurz, 1, { teile: json([[fang[0]!.preis.code, 1]]) })]);
      leistung(k(b.element, 'fang'), k(b.element, 'fang'), '392', k(b.element, 'bestand'), { name: 'Dachfanggerüst', art: 'geruest', teil: 'dach', menge: rund(menge), einheit: 'm', rechenweg: `an „${b.name}“: ${fang.map((t) => de(t.menge)).join(' + ')} m` });
    }
  }
  return { aufbauten, bauteile, leistungen };
}
