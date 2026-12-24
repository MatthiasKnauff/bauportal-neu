// Gebäudewissen – der Durchstich: Außenwände einmal durch alle Ebenen. Aus Aussagen (Länge, Höhe, Bauart, schon gedämmt?) und der
// Entscheidung fürs Ziel (Dämmstärke) entstehen U-Wert vorher und nachher, Teilelemente (Dämmung, Gerüst, Fensterbank), Positionen
// mit Preisen von/mittel/bis, die Arbeitsschritte der Maßnahme mit Dauer und ein LV-Entwurf – jeweils als Bandbreite über die
// plausiblen Gebäude. Preise und Zeitwerte kommen von außen (Katalog des Bauportals), der U-Wert vom Baustein des Wärmeschutzes.
// Die Außenwand rechnet über den Zustandsvergleich: Bestand und Ziel sind Schichtlisten, das Ziel nimmt seine neuen Schichten aus
// der WDVS-Vorlage des Katalogs, der Rückbau eines alten WDVS aus der Rückbau-Vorlage – was zu leisten ist, ist der Unterschied.
// Reine Rechnung ohne Datenbank und ohne KI.
import { uWert, type Schicht, type Stoff } from '../waermeschutz/physik';
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { rueckbauAus, vergleicheLagen, type Bauteilvergleich } from './vergleich';
import { geltung, NUR_WENN, schwaechster, type Aussage, type Stufe, type Wert } from './aussagen';
import { bestandEigenschaften, komma, wandUrsprung, type Bestandsbibliothek, type Wandlage } from './bestand';
import { fensterRegeln, type Fenstertausch } from './fenster';
import { Netz, type Regel } from './netz';
import { GEWERK } from './preisstreuung';
import { wandText } from './generator';
import { dach, trauflaenge, type Dachform } from './dach';
import { alsOffen, bandAus, falte, loese, mittelwert, varianten, varianz, varianzNach, verdichte, type Band, type Moeglich, type OffeneEigenschaft, type Rueckfrage, type Variante, type Verteilung } from './varianten';
export type { Wandlage } from './bestand';

export interface Element { id: string; art: 'huelle' | 'aussenwand' | 'dachwand' | 'decke_oben' | 'dach' | 'fenster'; teilVon?: string; /** Fenster: die Wand, in der sie sitzen */ an?: string; name: string }   // dachwand: die Wand des Dachgeschosses – Giebel und Drempel aus der Dachgeometrie
export interface Preis { code: string; kurz: string; einheit: string; von: number; mittel: number; bis: number; jeTag?: number /* Menge je Arbeitstag – für Positionen, die ihr eigener Arbeitsschritt sind */ }
/** Ausgebautes Steildach dämmen – zwei Verfahren mit ihren Positionen (Stoffe dazu: gipskarton, holz, daemmung_zwischen, daemmung_auf). */
export interface DachKatalog {
  innen: { cm: number; rueckbau: Preis; bekleidung: Preis; dampfbremse: Preis };                                         // zwischen den Sparren, von innen: Bekleidung ab, Dämmung und Dampfbremse, neue Bekleidung
  aussen: { cm: number; fang: Preis; rueckbau: Preis; daemmung: Preis; konterlattung: Preis; lattung: Preis; eindeckung: Preis };   // auf den Sparren, von außen: Deckung ab, Dämmung, Lattung, neue Deckung
}
export interface Leistung { schluessel: string; name: string; leistungswert: number /* Menge je Arbeitstag */ }
export interface Katalog {
  /** Rechenwerte der Baustoffe: unter den Namen, die die Rechnung selbst vergibt (daemmung_alt, daemmung_neu, aussenputz …), und unter den
   *  Kennungen des Katalogs „Baustoffe“, die die Bestandsaufbauten nennen. */
  stoffe: Record<string, Stoff>;
  preis: (code: string) => Preis | null;               // Position der Baudaten nach ihrer Nummer – null, wenn es sie dort nicht gibt
  /** Bauteilvorlagen des Katalogs: WDVS (Schichten Untergrund, Dämmung, Oberfläche, Brandschutz) und Rückbau WDVS/Fassade (Fassade, Entsorgung, Analytik) */
  vorlagen: { wdvs: VorlageDaten; rueckbauFassade: VorlageDaten; /** „Fenstertausch Bestand“ und „Fenster ausbauen“ */ fenstertausch?: VorlageDaten; fensterausbau?: VorlageDaten };
  /** Wie gebaut wurde: je Bauart der Außenwand ihre Schichten aus dem Katalog „Bestandsaufbauten nach Baualter“, für die Bauzeit des Hauses gelesen (bestandLesen). */
  bestand: Bestandsbibliothek;
  /** Meldet, was sich mit dem Katalog nicht rechnen lässt (eine Schicht ohne passende Rückbau-Variante) – der Durchstich sammelt es. */
  luecke?: (text: string) => void;
  geruest: Preis; fensterbank: (cm: number) => Preis;  // die Fensterbank hängt an der Dämmstärke (Ausladung)
  dach?: DachKatalog;
  deckendaemmung?: (cm: number) => Preis | null;       // Dämmung der obersten Geschossdecke in dieser Stärke (Stoffe dazu: beton, daemmung_decke)
  leistungen: { geruestAuf: Leistung; rueckbau: Leistung; wdvs: Leistung; fensterbank: Leistung; geruestAb: Leistung; deckendaemmung?: Leistung };
  bedingungen: string[];                               // was an keinem Bauteil hängt (allgemeine und gewerkspezifische Bedingungen, Arbeiten nach Aufwand)
}
export interface Teilelement { element: string; art: 'rueckbau' | 'daemmung' | 'geruest' | 'fensterbank' | 'decke' | 'dach' | 'fenster' | 'fang' /* Dachfanggerüst: Gerüst, keine Schicht des Dachs */; menge: number; einheit: string; preis: Preis; leit?: boolean /* ihre Menge ist die Menge des Arbeitsschritts */ }
export interface Schritt { name: string; menge: number; tage: number }
/** Eine Leistung je m² Wand: Position mit Preis und Menge je m² (Faktor der Vorlage). */
interface JeM2 { art: 'daemmung' | 'rueckbau'; faktor: number; preis: Preis; leit?: boolean }
export interface WandErgebnis { flaeche: number; uBestand: number; uZiel: number; flaecheDecke: number; uDeckeBestand: number | null; uDeckeZiel: number | null; flaecheDach: number; uDachBestand: number | null; uDachZiel: number | null; flaecheFenster: number; uFensterBestand: number | null; uFensterZiel: number | null; teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; schritte: Schritt[]; tage: number }

const EIGEN_WAND = ['laenge', 'hoehe', 'oeffnungen_m2', 'fensterbank_m'];
/** Eine Wand oder ein Dach aus dem Plan: Die Nettofläche steht fest (`flaeche_m2`, aus den Bauteilen des Gebäudemodells) – dann fragt die
 *  Rechnung nicht nach Länge, Höhe, Hausmaßen oder Drempel. Die geschätzte Fläche steht als `flaeche_m2` der Stufe C daneben (überholt). */
export const FLAECHE = 'flaeche_m2';
const EIGEN_PLANWAND = [FLAECHE, 'oeffnungen_m2', 'fensterbank_m'];
const EIGEN_DACHWAND = ['haus_laenge', 'haus_breite', 'oeffnungen_m2', 'fensterbank_m'];
const EIGEN_DACH = ['dachform', 'dachneigung', 'drempel_m'];   // an der Hülle – nur gefragt, wenn es eine Dachwand gibt
const EIGEN_DECKE = ['haus_laenge', 'haus_breite'];
const EIGEN_STEILDACH = ['dach_gedaemmt', 'dach_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es ein ausgebautes Steildach gibt
/** Verfahren, ein ausgebautes Steildach zu dämmen. */
export type Dachverfahren = 'keine' | 'innen' | 'aussen';
const EIGEN_OGD = ['ogd_gedaemmt', 'ogd_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es eine oberste Geschossdecke gibt
/** Dämmstärken der obersten Geschossdecke, die es als Position gibt (cm). */
export const OGD_STAERKEN = [16, 24];
/** Was fürs verbindliche LV belegt sein muss (Stufe A oder B) – sonst bleibt es ein Entwurf (Schranke). */
const MASSGEBLICH = [FLAECHE, ...EIGEN_WAND, ...EIGEN_DACHWAND, ...EIGEN_DACH, 'bauart', 'gedaemmt', 'ogd_gedaemmt', 'dach_gedaemmt'];


/** Der Bestand heute: die Wand, wie sie gebaut wurde (aus dem Katalog der Bestandsaufbauten), dazu was später gedämmt wurde. Einschalig:
 *  ein WDVS auf dem alten Außenputz (sein eigener dünner Putz zählt beim U-Wert nicht). Zweischalig: die Luftschicht ist ausgeblasen –
 *  höchstens so dick, wie der Spalt ist; eine Wand, die schon mit Kerndämmung gebaut wurde, bleibt. Bei den übrigen Bauarten liegt eine
 *  spätere Dämmung in der Konstruktion, vor der tragenden Schicht (im Katalog die Schicht mit der id „trag“). */
export function wandBestand(ursprung: Wandlage[], bauart: Wert, gedaemmt: Wert, daemmCm: number): Wandlage[] {
  const cm = gedaemmt === 'ja' ? daemmCm : 0;
  if (!(cm > 0)) return ursprung;
  const lage = (id: string, name: string, text: string, stoff?: string, d?: number, mehr: Partial<Wandlage> = {}): Wandlage => ({ id, name, text, teile: [], schicht: true, ...(stoff ? { stoff, d } : {}), ...mehr });
  if (bauart === 'zweischalig') return ursprung.map((l) => {
    if (!l.hohl) return l;
    const voll = Math.min(cm, (l.d ?? 0) * 100 || cm);
    return lage(l.id, 'Kerndämmung', `Kerndämmung ${komma(voll)} cm, nachträglich eingeblasen`, 'daemmung_alt', voll / 100, { art: 'kerndaemmung' });
  });
  // nur bei einschaligem Mauerwerk ist eine vorhandene Dämmung ein WDVS, das vor dem neuen geht – sonst liegt sie in der Konstruktion und bleibt.
  // Das Material eines vorhandenen WDVS ist nicht erhoben – angesetzt ist EPS, der im Bestand weitaus häufigste Dämmstoff
  if (bauart === 'einschalig') return [lage('wdvsputz', 'Oberfläche', 'Putz des vorhandenen WDVS', undefined, undefined, { art: 'wdvs_putz' }),
    lage('daemmung', 'Wärmedämmung außen', `WDVS, Dämmung ${komma(cm)} cm`, 'daemmung_alt', cm / 100, { art: 'wdvs_daemmung', material: 'eps' }), ...ursprung];
  const i = ursprung.findIndex((l) => l.id === 'trag'), vorh = lage('daemmung_vorh', 'Dämmung', `vorhandene Dämmung ${komma(cm)} cm`, 'daemmung_alt', cm / 100, { art: 'daemmung' });
  return i < 0 ? [vorh, ...ursprung] : [...ursprung.slice(0, i), vorh, ...ursprung.slice(i)];
}

/** Das Ziel der Wand: Bei Dämmstärke 0 bleibt sie, wie sie ist. Sonst geht ein vorhandenes WDVS, und es kommen die Schichten der
 *  WDVS-Vorlage dazu – die Dämmung in der gewählten Stärke, der Untergrund nach dem Bestand (auf einschaligem, verputztem Mauerwerk
 *  „Altputz prüfen“, sonst keine Vorbereitung), alles Übrige wie im Katalog üblich. null: Diese Stärke gibt es in der Vorlage nicht. */
export function wandZiel(k: Katalog, bestand: Wandlage[], bauart: Wert, cm: number): Wandlage[] | null {
  if (!(cm > 0)) return bestand;
  const v = k.vorlagen.wdvs, ab = standardWahl(v);
  const wahl = v.schichten.map((s, i) => {
    const finde = (rx: RegExp) => s.optionen.findIndex((o) => rx.test(optionText(o)));
    if (/dämm/i.test(s.name)) return finde(new RegExp(`(^|\\D)${cm} cm`));
    if (/untergrund/i.test(s.name)) { const j = finde(bauart === 'einschalig' ? /altputz pr/i : /keine vorbereitung/i); return j >= 0 ? j : ab[i]!; }
    return ab[i]!;
  });
  if (wahl.some((w) => w < 0)) return null;
  // von außen nach innen: Oberfläche, Dämmung, der Brandriegel in der Dämmebene, zuletzt was am Untergrund geschieht
  const rang = (name: string) => (/oberfl/i.test(name) ? 0 : /dämm/i.test(name) ? 1 : /brand/i.test(name) ? 2 : 3);
  const neu = v.schichten.map((s, i): Wandlage => {
    const o = s.optionen[wahl[i]!]!, r = rang(s.name);
    return { id: `wdvs:${s.name}`, name: s.name, text: optionText(o), teile: o.teile, schicht: r < 2, ...(r === 1 ? { stoff: 'daemmung_neu', d: cm / 100 } : r === 0 ? { stoff: 'aussenputz', d: 0.01 } : {}) };
  }).filter((l) => l.teile.length > 0 || l.stoff).sort((a, b) => rang(a.name) - rang(b.name));
  return [...neu, ...bestand.filter((l) => l.id !== 'daemmung' && l.id !== 'wdvsputz')];
}

/** Die Schichten für den U-Wert, von innen nach außen: was einen Stoff hat, mit dessen Rechenwert; was der Katalog nur mit dem amtlichen
 *  Pauschalwert führt, mit seinem Wärmedurchlasswiderstand. null: Ein Baustoff, den die Schichten nennen, fehlt im Katalog der Baustoffe. */
function physik(k: Katalog, lagen: Wandlage[]): Schicht[] | null {
  const aus: Schicht[] = [];
  for (const l of [...lagen].reverse()) {
    if (l.stoff) {
      const stoff = k.stoffe[l.stoff];
      if (!stoff) { k.luecke?.(`Baustoff „${l.stoff}“ (${l.text}) fehlt im Katalog der Baustoffe`); return null; }
      aus.push({ stoff, d: l.d! });
    } else if (l.r != null && l.d) aus.push({ stoff: { name: l.text, lambda: l.d / l.r, rho: 0, mu: 1, c: 1000 }, d: l.d });
  }
  return aus;
}

/** Rückbau der Schichten, die gehen: jede über ihre Schichtart mit der Variante der Rückbau-Vorlage (Abbruch, Entsorgung, Analytik wie
 *  im Katalog üblich). Was der Abbruch einer Schicht mit abdeckt – ein WDVS seinen Putz –, zählt nicht noch einmal. Schichten, für die
 *  die Vorlage nicht zuständig ist, bleiben ohne Rückbau. null: zuständig, aber keine Variante fasst Material oder Dicke. */
function rueckbauJeLage(k: Katalog, weg: Wandlage[]): { lage: Wandlage; variante: string; teile: Position[] }[] | null {
  const funde = weg.filter((l) => l.art && !l.hohl).map((l) => ({ l, r: rueckbauAus(k.vorlagen.rueckbauFassade, { art: l.art!, ...(l.material ? { material: l.material } : {}), ...(l.d != null ? { mass: Math.round(l.d * 1000) / 10 } : {}) }) }));
  for (const f of funde) if (f.r === null) k.luecke?.(`Rückbau „${f.l.text}“: Der Katalog hat dafür keine Variante`);
  if (funde.some((f) => f.r === null)) return null;
  const mit = new Set(funde.flatMap((f) => f.r?.deckt.slice(1) ?? []));
  return funde.filter((f) => f.r && !mit.has(f.l.art!)).map((f) => ({ lage: f.l, variante: f.r!.variante, teile: f.r!.teile }));
}
const rueckbauDerLagen = (k: Katalog, weg: Wandlage[]): Position[] | null => rueckbauJeLage(k, weg)?.flatMap((x) => x.teile) ?? null;
/** Die Schichten des Bestands, die nach dem Vergleich nicht bleiben: Sie werden zurückgebaut. */
const lagenDieGehen = (vgl: Bauteilvergleich, bestand: Wandlage[]): Wandlage[] => vgl.schichten.filter((x) => x.aenderung === 'entfaellt' || x.aenderung === 'ersetzt' || x.aenderung === 'erneuert').flatMap((x) => bestand.filter((l) => l.id === x.id));

/** Teilelemente einer Wandfläche: was je m² zu leisten ist (Rückbau und neue Schichten, an der Hülle bestimmt) mal Nettofläche, Gerüst auf
 *  der Bruttofläche, Fensterbänke nach Länge. Ein Rechenweg – für die einzelne Wand und für alle Wände der Hülle zusammen. */
function wandTeile(k: Katalog, element: string, flaeche: number, brutto: number, fb: number, cm: number, vgl: Bauteilvergleich, je: JeM2[]): Teilelement[] {
  if (vgl.bauteil === 'bleibt') return [];
  return [...je.map((x): Teilelement => ({ element, art: x.art, menge: flaeche * x.faktor, einheit: x.preis.einheit, preis: x.preis, ...(x.leit ? { leit: true } : {}) })),
    { element, art: 'geruest' as const, menge: brutto, einheit: 'm2', preis: k.geruest },
    ...(fb > 0 ? [{ element, art: 'fensterbank' as const, menge: fb, einheit: 'm', preis: k.fensterbank(cm) }] : [])];
}

/** Was für alle Wände einer Hülle gleich ist, wird einmal an der Hülle gerechnet: Aufbau und U-Werte, was je m² zu leisten ist – und die
 *  Summe über alle Wände (`waende`: die der Geschosse, `dachwaende`: Giebel und Drempel). Bauart und Dämmung des Bestands stehen an der
 *  Hülle („<huelle>.<eigenschaft>“) und gelten für alle ihre Wände gemeinsam. */
export function huelleRegeln(h: string, k: Katalog, waende: string[] = [], dachwaende: string[] = []): Regel<unknown>[] {
  const hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const summe = (ziel: string, aus: string[], text: string): Regel<unknown> => ({ ziel, aus, rechne: (v) => { let s = 0; for (const n of aus) s += z(v[n]); return s; }, text });
  // Die Wände der Geschosse und die des Dachgeschosses werden getrennt summiert: Giebel und Drempel hängen an der Dachgeometrie – ist
  // die offen, rechnet je Möglichkeit nur ihre Summe neu, nicht die über alle Wände.
  const summen = (ziel: string, eig: string, text: string): Regel<unknown>[] => {
    const von = (ws: string[]) => ws.map((w) => `${w}.${eig}`);
    if (!waende.length || !dachwaende.length) return [summe(hn(ziel), von([...waende, ...dachwaende]), text)];
    return [summe(hn(`${ziel}_geschosse`), von(waende), `${text} – Geschosse`), summe(hn(`${ziel}_dach`), von(dachwaende), `${text} – Dachgeschoss`), summe(hn(ziel), [hn(`${ziel}_geschosse`), hn(`${ziel}_dach`)], text)];
  };
  const eigen = bestandEigenschaften(k.bestand.wand).map(hn), bau = [hn('bauart'), hn('gedaemmt'), hn('daemmung_cm')];
  const u = (lagen: Wandlage[]) => { const s = physik(k, lagen); return s ? uWert({ typ: 'wand', schichten: s }).u : null; };
  const lagen = (v: Record<string, unknown>) => v[hn('lagen')] as Wandlage[];
  return [
    { ziel: hn('lagen_ursprung'), aus: [bau[0]!, ...eigen], rechne: (v) => {
      const r = wandUrsprung(k.bestand.wand[String(v[bau[0]!])], (e) => v[hn(e)] as Wert);
      if (typeof r === 'string') { k.luecke?.(`Bauart „${String(v[bau[0]!])}“ – ${r}`); return null; }
      return r;
    }, text: 'die Wand, wie sie gebaut wurde: die Schichten der Bauart aus dem Katalog der Bestandsaufbauten, mit Baustoff und Dicke' },
    { ziel: hn('u_amtlich'), aus: [hn('lagen_ursprung')], rechne: (v) => (v[hn('lagen_ursprung')] as Wandlage[]).find((l) => l.uAmtlich != null)?.uAmtlich ?? null, text: 'amtlicher Pauschalwert dieser Wand in ihrer Bauzeit (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand) – zum Vergleich' },
    { ziel: hn('lagen'), aus: [hn('lagen_ursprung'), ...bau], rechne: (v) => wandBestand(v[hn('lagen_ursprung')] as Wandlage[], v[bau[0]!] as Wert, v[bau[1]!] as Wert, z(v[bau[2]!])), text: 'Bestand heute: die Wand wie gebaut, dazu was später gedämmt wurde' },
    { ziel: hn('u_bestand'), aus: [hn('lagen')], rechne: (v) => u(lagen(v)), text: 'U-Wert nach DIN EN ISO 6946 aus den Schichten des Bestands' },
    { ziel: hn('lagen_ziel'), aus: [hn('lagen'), bau[0]!, hn('ziel_daemmung_cm')], rechne: (v) => wandZiel(k, lagen(v), v[bau[0]!] as Wert, z(v[hn('ziel_daemmung_cm')])),
      text: 'Ziel: der Bestand ohne ein altes WDVS, dazu die Schichten der WDVS-Vorlage aus dem Katalog in der gewählten Stärke' },
    { ziel: hn('u_ziel'), aus: [hn('lagen_ziel')], rechne: (v) => u(v[hn('lagen_ziel')] as Wandlage[]), text: 'U-Wert des Ziel-Aufbaus nach DIN EN ISO 6946' },
    { ziel: hn('vergleich'), aus: [hn('lagen'), hn('lagen_ziel')], rechne: (v) => vergleicheLagen(lagen(v), v[hn('lagen_ziel')] as Wandlage[]), text: 'Unterschied zwischen Bestand und Ziel, Schicht für Schicht: bleibt, neu, ersetzt, entfällt' },
    // Was je m² Wand zu leisten ist, ist für alle Wände der Hülle gleich – es wird einmal bestimmt, die Wände nehmen es mit ihrer Fläche mal.
    // null: nicht rechenbar (eine Position fehlt in den Baudaten, oder keine Rückbau-Variante fasst eine Schicht, die geht)
    { ziel: hn('je_m2'), aus: [hn('lagen'), hn('vergleich')], rechne: (v): JeM2[] | null => {
      const vgl = v[hn('vergleich')] as Bauteilvergleich, bestand = lagen(v);
      if (vgl.bauteil === 'bleibt') return [];
      let fehlt = false;
      const aus = (teile: Position[], art: 'daemmung' | 'rueckbau', leit: boolean): JeM2[] => teile.flatMap(([code, faktor], i) => {
        const p = k.preis(code);
        if (!p) { fehlt = true; return []; }
        return [{ art, faktor, preis: p, ...(leit && i === 0 ? { leit: true } : {}) }];
      });
      // Rückbau: jede Schicht des Bestands, die nicht bleibt, über ihre Schichtart mit der Rückbau-Vorlage
      const ab = rueckbauDerLagen(k, lagenDieGehen(vgl, bestand));
      if (!ab) return null;
      const neu = vgl.schichten.flatMap((x) => aus(x.leisten, 'daemmung', x.id.startsWith('wdvs:') && /dämm/i.test(x.schicht)));
      const alle = [...aus(ab, 'rueckbau', true), ...neu];
      return fehlt ? null : alle;
    }, text: 'je m² Wand: Rückbau der Schichten, die gehen (Rückbau-Vorlage), und die Positionen der neuen Schichten (WDVS-Vorlage), mit ihren Preisen aus den Baudaten' },
    // Alle Wände zusammen: Die Mengen werden einmal summiert, die Positionen je m² einmal angesetzt – so hängt die Rechnung eines Zustands
    // nicht an der Zahl der Wände. Je Wand aufgeteilt (wandRegeln) wird nur, was gezeigt wird: das wahrscheinlichste Gebäude.
    ...(waende.length || dachwaende.length ? [
      ...summen('wand_netto', 'flaeche', 'Nettofläche aller Außenwände'), ...summen('wand_brutto', 'brutto', 'Bruttofläche aller Außenwände'), ...summen('wand_fensterbank_m', 'fensterbank_m', 'Fensterbänke aller Außenwände'),
      { ziel: hn('wand_teile'), aus: [hn('wand_netto'), hn('wand_brutto'), hn('wand_fensterbank_m'), hn('ziel_daemmung_cm'), hn('vergleich'), hn('je_m2')],
        rechne: (v): Teilelement[] => wandTeile(k, h, z(v[hn('wand_netto')]), z(v[hn('wand_brutto')]), z(v[hn('wand_fensterbank_m')]), z(v[hn('ziel_daemmung_cm')]), v[hn('vergleich')] as Bauteilvergleich, v[hn('je_m2')] as JeM2[]),
        text: 'Teilelemente aller Außenwände zusammen: was je m² zu leisten ist mal Nettofläche, Gerüst auf der Bruttofläche, Fensterbänke nach Länge' } as Regel<unknown>,
    ] : []),
  ];
}

/** Oberste Geschossdecke unter kaltem Dach. Der Bestand ist als Massivdecke (16 cm Stahlbeton, verputzt) angenommen. Das Ziel ist die
 *  Dämmstärke insgesamt: Was schon liegt, zählt mit – eingebaut wird die kleinste Stärke aus dem Katalog, die den Rest deckt. */
export function deckeRegeln(d: string, h: string, k: Katalog): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const bau = [hn('ogd_gedaemmt'), hn('ogd_daemmung_cm')];
  const schichten = (cmAlt: number, cmNeu: number): Schicht[] => [{ stoff: k.stoffe.innenputz!, d: 0.015 }, { stoff: k.stoffe.beton!, d: 0.16 },
    ...(cmAlt > 0 ? [{ stoff: k.stoffe.daemmung_alt!, d: cmAlt / 100 }] : []), ...(cmNeu > 0 ? [{ stoff: k.stoffe.daemmung_decke!, d: cmNeu / 100 }] : [])];
  const alt = (v: Record<string, unknown>) => (v[bau[0]!] === 'ja' ? z(v[bau[1]!]) : 0);
  return [
    { ziel: n('flaeche'), aus: [n('haus_laenge'), n('haus_breite')], rechne: (v) => z(v[n('haus_laenge')]) * z(v[n('haus_breite')]), text: 'Hauslänge × Hausbreite' },
    { ziel: hn('ogd_u_bestand'), aus: bau, rechne: (v) => uWert({ typ: 'ogd', schichten: schichten(alt(v), 0) }).u, text: 'U-Wert der Decke gegen den kalten Dachraum (DIN EN ISO 6946)' },
    { ziel: hn('ogd_zusatz_cm'), aus: [...bau, hn('ziel_ogd_daemmung_cm')], rechne: (v) => {
      const fehlt = z(v[hn('ziel_ogd_daemmung_cm')]) - alt(v);
      return fehlt > 0 ? (OGD_STAERKEN.find((cm) => cm >= fehlt) ?? OGD_STAERKEN.at(-1)!) : 0;
    }, text: 'Ziel-Dämmstärke − vorhandene Dämmung, aufgerundet auf die nächste Stärke des Katalogs' },
    { ziel: hn('ogd_u_ziel'), aus: [...bau, hn('ogd_zusatz_cm')], rechne: (v) => uWert({ typ: 'ogd', schichten: schichten(alt(v), z(v[hn('ogd_zusatz_cm')])) }).u, text: 'Bestandsdecke + zusätzliche Dämmung' },
    { ziel: n('teile'), aus: [n('flaeche'), hn('ogd_zusatz_cm')], rechne: (v): Teilelement[] => {
      const cm = z(v[hn('ogd_zusatz_cm')]), p = cm > 0 ? k.deckendaemmung?.(cm) : null;
      return p ? [{ element: d, art: 'decke', menge: z(v[n('flaeche')]), einheit: 'm2', preis: p }] : [];
    }, text: 'Dämmung auf der ganzen Deckenfläche – ohne Gerüst' },
  ];
}

/** Ausgebautes Steildach. Bestand: Bekleidung aus Gipskarton, dahinter die Dämmung zwischen den Sparren (12 % Holzanteil) oder nur Luft.
 *  Von innen: die alte Bekleidung und Dämmung gehen, neu kommt Dämmung zwischen die Sparren. Von außen: was da ist, bleibt, die Dämmung
 *  kommt auf die Sparren, die Deckung wird erneuert. Gerechnet wird die ganze Dachfläche (ohne Überstand). */
export function dachRegeln(d: string, h: string, k: Katalog, ausPlan = false): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x), st = k.stoffe;
  const form = [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung')], bau = [hn('dach_gedaemmt'), hn('dach_daemmung_cm')];
  const geo = (v: Record<string, unknown>) => dach(String(v[form[2]!]) as Dachform, z(v[form[0]!]), z(v[form[1]!]), z(v[form[3]!]));
  const sparren = (stoff: Stoff, cm: number): Schicht => ({ stoff, d: cm / 100, gefach: { stoff: st.holz!, anteil: 0.12, flucht: true } });
  const bestand = (v: Record<string, unknown>): Schicht[] => [{ stoff: st.gipskarton!, d: 0.0125 }, v[bau[0]!] === 'ja' && z(v[bau[1]!]) > 0 ? sparren(st.daemmung_alt!, z(v[bau[1]!])) : { stoff: st.luft!, d: 0.05 }];
  return [
    ausPlan ? { ziel: n('flaeche'), aus: [n(FLAECHE)], rechne: (v) => z(v[n(FLAECHE)]), text: 'Dachfläche aus dem Plan' }
      : { ziel: n('flaeche'), aus: form, rechne: (v) => geo(v).dachflaeche, text: 'Dachfläche aus Hausmaßen, Dachform und Neigung' },
    { ziel: n('traufe'), aus: form.slice(0, 3), rechne: (v) => trauflaenge(String(v[form[2]!]) as Dachform, z(v[form[0]!]), z(v[form[1]!])), text: 'Trauflänge aus Hausmaßen und Dachform' },
    { ziel: hn('dach_u_bestand'), aus: bau, rechne: (v) => uWert({ typ: 'steildach', schichten: bestand(v) }).u, text: 'U-Wert des Dachs (DIN EN ISO 6946, Sparrenanteil berücksichtigt)' },
    { ziel: hn('dach_u_ziel'), aus: [...bau, hn('ziel_dach_verfahren')], rechne: (v) => {
      const wie = v[hn('ziel_dach_verfahren')], kat = k.dach;
      if (!kat || wie === 'keine') return uWert({ typ: 'steildach', schichten: bestand(v) }).u;
      return uWert({ typ: 'steildach', schichten: wie === 'innen' ? [{ stoff: st.gipskarton!, d: 0.0125 }, sparren(st.daemmung_zwischen!, kat.innen.cm)] : [...bestand(v), { stoff: st.daemmung_auf!, d: kat.aussen.cm / 100 }] }).u;
    }, text: 'von innen: neue Dämmung zwischen den Sparren · von außen: Bestand + Dämmung auf den Sparren' },
    { ziel: n('teile'), aus: [n('flaeche'), n('traufe'), hn('ziel_dach_verfahren')], rechne: (v): Teilelement[] => {
      const wie = v[hn('ziel_dach_verfahren')], kat = k.dach, f = z(v[n('flaeche')]);
      if (!kat || (wie !== 'innen' && wie !== 'aussen')) return [];
      const teil = (preis: Preis, menge = f, art: Teilelement['art'] = 'dach'): Teilelement => ({ element: d, art, menge, einheit: preis.einheit, preis });
      return wie === 'innen' ? [teil(kat.innen.rueckbau), teil(kat.innen.bekleidung), teil(kat.innen.dampfbremse)]
        : [teil(kat.aussen.fang, z(v[n('traufe')]), 'fang'), teil(kat.aussen.rueckbau), teil(kat.aussen.daemmung), teil(kat.aussen.konterlattung), teil(kat.aussen.lattung), teil(kat.aussen.eindeckung)];
    }, text: 'Positionen des gewählten Verfahrens auf der ganzen Dachfläche; der Dachfang nach Trauflänge' },
  ];
}

export function wandRegeln(w: string, h: string, k: Katalog, dachwand = false, ausPlan = false): Regel<unknown>[] {
  const n = (e: string) => `${w}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  return [
    ausPlan ? { ziel: n('brutto'), aus: [n(FLAECHE), n('oeffnungen_m2')], rechne: (v) => z(v[n(FLAECHE)]) + z(v[n('oeffnungen_m2')]), text: 'Fläche aus dem Plan + Öffnungen' }
    : dachwand
      ? { ziel: n('brutto'), aus: [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung'), hn('drempel_m')], rechne: (v) => {
          const d = dach(String(v[hn('dachform')]) as Dachform, z(v[n('haus_laenge')]), z(v[n('haus_breite')]), z(v[hn('dachneigung')]), z(v[hn('drempel_m')]));
          return d.giebel + d.drempel;
        }, text: 'Giebel über dem Drempel + Drempel ringsum, aus Dachform, Neigung und Drempelhöhe' }
      : { ziel: n('brutto'), aus: [n('laenge'), n('hoehe')], rechne: (v) => z(v[n('laenge')]) * z(v[n('hoehe')]), text: 'Länge × Höhe' },
    ausPlan ? { ziel: n('flaeche'), aus: [n(FLAECHE)], rechne: (v) => z(v[n(FLAECHE)]), text: 'Nettofläche aus dem Plan' }
    : { ziel: n('flaeche'), aus: [n('brutto'), n('oeffnungen_m2')], rechne: (v) => Math.max(0, z(v[n('brutto')]) - z(v[n('oeffnungen_m2')])), text: 'Bruttofläche − Öffnungen' },
    { ziel: n('teile'), aus: [n('flaeche'), n('brutto'), n('fensterbank_m'), hn('ziel_daemmung_cm'), hn('vergleich'), hn('je_m2')],
      rechne: (v): Teilelement[] => wandTeile(k, w, z(v[n('flaeche')]), z(v[n('brutto')]), z(v[n('fensterbank_m')]), z(v[hn('ziel_daemmung_cm')]), v[hn('vergleich')] as Bauteilvergleich, v[hn('je_m2')] as JeM2[]),
      text: 'Teilelemente der Wand: was je m² zu leisten ist (Rückbau und neue Schichten, an der Hülle bestimmt) mal Nettofläche, Gerüst auf der Bruttofläche, Fensterbänke nach Länge' },
  ];
}

/** Die Maßnahme ist der Unterschied zwischen Bestand und Ziel; ihre Arbeitsschritte kommen aus dem Verfahren (Leistungskatalog). */
function massnahme(teile: Teilelement[], k: Katalog): Schritt[] {
  const summe = (art: Teilelement['art']) => teile.filter((t) => t.art === art).reduce((s, t) => s + t.menge, 0);
  const g = summe('geruest'), f = summe('fensterbank'), dk = summe('decke'), l = k.leistungen;
  const schritt = (x: Leistung, menge: number): Schritt => ({ name: x.name, menge, tage: menge / x.leistungswert });
  // Rückbau und Dämmung bestehen aus mehreren Positionen: Die Menge des Schritts ist die der Leitposition; die Dauer ist die Summe der
  // Zeitansätze aller Positionen – haben sie keinen, gilt der Leistungswert des Schritts
  const leit = (art: Teilelement['art']) => teile.filter((t) => t.art === art && t.leit).reduce((s, t) => s + t.menge, 0), r = leit('rueckbau'), d = leit('daemmung');
  const ausPositionen = (x: Leistung, art: Teilelement['art']): Schritt => {
    const mitZeit = teile.filter((t) => t.art === art && t.preis.jeTag);
    return { name: x.name, menge: leit(art), tage: mitZeit.length ? mitZeit.reduce((s, t) => s + t.menge / t.preis.jeTag!, 0) : leit(art) / x.leistungswert };
  };
  return [
    ...(d > 0 ? [schritt(l.geruestAuf, g), ...(r > 0 ? [ausPositionen(l.rueckbau, 'rueckbau')] : []), ausPositionen(l.wdvs, 'daemmung'), ...(f > 0 ? [schritt(l.fensterbank, f)] : []), schritt(l.geruestAb, g)] : []),
    ...(dk > 0 && l.deckendaemmung ? [schritt(l.deckendaemmung, dk)] : []),
    ...(teile.some((t) => t.art === 'fenster') ? [{ name: 'Fenster tauschen', menge: summe('fenster'), tage: teile.filter((t) => t.art === 'fenster' && t.preis.jeTag).reduce((s, t) => s + t.menge / t.preis.jeTag!, 0) }] : []),
    // am Dach ist jede Position ihr eigener Schritt, in der Reihenfolge des Verfahrens
    ...teile.filter((t) => (t.art === 'dach' || t.art === 'fang') && t.preis.jeTag).map((t): Schritt => ({ name: t.preis.kurz, menge: t.menge, tage: t.menge / t.preis.jeTag! })),
  ];
}

/** Ein Weg einer Entscheidung: das ganze Haus mit dieser Möglichkeit. `luecken`/`ohnePreis`: was sich auf diesem Weg nicht rechnen ließ. */
export interface Weg { wert: Wert; kosten: Band | null; kostenMarkt: Band | null; tage: Band | null; uZiel: Band | null; uDeckeZiel: Band | null; uDachZiel: Band | null; luecken: string[]; ohnePreis: string[] }
export interface Durchstich {
  offen: OffeneEigenschaft[];                // unbekannte Tatsachen des Bestands (mit Häufigkeiten)
  entscheidungen: OffeneEigenschaft[];       // unentschiedene Werte des Ziels – keine Streuung, sondern Wahl
  fehlt: string[];                           // Eingänge ohne jede Aussage
  varianten: number; abgedeckt: number;
  uBestand: Band | null; uZiel: Band | null; uDeckeBestand: Band | null; uDeckeZiel: Band | null; uDachBestand: Band | null; uDachZiel: Band | null; uFensterBestand: Band | null; uFensterZiel: Band | null; kosten: Band | null; kostenMarkt: Band | null; kostenVon: Band | null; kostenBis: Band | null; tage: Band | null;
  wahrscheinlichste: WandErgebnis | null;    // das gewichtigste Gebäude, ganz durchgerechnet
  aenderungen: { bauteil: string; vergleich: Bauteilvergleich }[];   // was sich am gewichtigsten Gebäude je Bauteil ändert, Schicht für Schicht
  ohnePreis: string[];                       // Positionen, die die Rechnung braucht, die es in den Baudaten aber nicht gibt
  /** Was sich mit dem Katalog nicht rechnen lässt; `anteil`: Gewicht der möglichen Gebäude, die deshalb in der Spanne fehlen */
  luecken: string[]; nichtRechenbar: number;
  lv: { amBauteil: { code: string; kurz: string; einheit: string; menge: number }[]; ohneBauteil: string[]; verbindlich: boolean; schranke: string[] };
  /** Offene Eigenschaften nach Wirkung: `anteil` der Varianz des Ergebnisses, der im Mittel wegfällt, wenn die Eigenschaft bekannt wäre; `folgen`: das mittlere Ergebnis je Antwort */
  rueckfragen: (Rueckfrage & { folgen: { wert: Wert; mittel: number }[]; moeglich: Moeglich[]; quelle: string })[];   // `moeglich`: die Antworten mit ihrer Häufigkeit über alle plausiblen Gebäude
  /** Amtlicher Pauschalwert der Außenwand des wahrscheinlichsten Gebäudes in seiner Bauzeit – zum Vergleich mit dem gerechneten U-Wert. */
  uAmtlich: number | null;
  /** Die Wege einer Entscheidung (Ziel-Wert) nebeneinander: je Möglichkeit Kosten, Dauer und U-Werte danach – gerechnet wird nur der Bereich, an dem sie hängt. */
  wege: (name: string, werte: Wert[]) => Weg[];
  /** Das wahrscheinlichste Gebäude als Bauteile – die Vorlage für das, was im Gebäudemodell steht (module/gebaeudewissen/generator.ts). */
  bauteile: Bauteilbild[];
  bestand: { wand: Bestandswissen | null; fenster: Bestandswissen | null };   // was Außenwand und Fenster heute sein können, solange Angaben offen sind
  herkunft: (ziel: string) => { aussagen: string[]; weg: { ziel: string; text: string; aus: string[] }[] };
  folgen: (aussage: string) => string[];
}

type Bereichsart = 'wand' | 'decke' | 'dach' | 'fenster';
/** Ein plausibler Zustand eines Bereichs, durchgerechnet. Die Teilelemente und der Schichtvergleich stehen nur am gewichtigsten Zustand –
 *  nur er wird als Gebäude gezeigt; für die Spannen zählen Kosten, Dauer, Fläche und U-Werte. */
type Teil = { teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; tage: number; flaeche: number; uBestand: number | null; uZiel: number | null; vergleich?: Bauteilvergleich; uAmtlich?: number; lagen?: Wandlage[] /* Außenwände: der Bestand Schicht für Schicht */;
  /** nur am gewichtigsten Zustand der Wände: die Schichten heute und danach, was davon zurückgebaut wird, und die Flächen je Wand */
  bild?: { lagen: Wandlage[]; ziel: Wandlage[]; rueckbau: Rueckbauschicht[]; waende: { element: string; flaeche: number; brutto: number }[] } };
/** Rückbau einer Schicht des Bestands: welche Schicht, mit welcher Variante der Rückbau-Vorlage, und die Positionen je m² Bauteil. */
export interface Rueckbauschicht { lage: string; text: string; variante: string; teile: Position[] }
/** Was die Außenwand oder die Fenster heute sein können, solange Angaben offen sind: die möglichen Aufbauten mit ihrer Wahrscheinlichkeit – der
 *  gezeigte (aus dem gewichtigsten Gebäude) zuerst –, die Spannen der Wandstärke in cm und des U-Werts und der schwächste Beleg der Aussagen, aus denen der gezeigte folgt
 *  (`belegZiel`: dazu die Entscheidung über das Ziel – für den geplanten Aufbau, der den Bestand mit enthält). */
export interface Bestandswissen { moeglich: { text: string; gewicht: number }[]; dicke: Band | null; u: Band | null; beleg: string | null; belegZiel: string | null; /** woraus der gezeigte folgt */ aus: Eingang[]; /** … und der geplante: dazu die Entscheidung */ ausZiel: Eingang[] }
export interface Eingang { eigenschaft: string; wert: Wert; beleg: string | null }
/** Ein Bauteil des wahrscheinlichsten Gebäudes, wie es ins Gebäudemodell geschrieben wird: Fläche, die Schichten heute und danach (soweit die
 *  Rechnung den Aufbau Schicht für Schicht führt – bei Außenwänden und Fenstern), der Rückbau und alles, was an ihm zu leisten ist. */
export interface Bauteilbild { element: string; art: Element['art']; name: string; flaeche: number; brutto?: number; uBestand: number | null; uZiel: number | null;
  /** beim Dach: der gewählte Weg (von innen, von außen, keine) */
  verfahren?: Wert;
  bestand?: Wandlage[]; ziel?: Wandlage[]; rueckbau?: Rueckbauschicht[]; teile: Teilelement[] }
interface Gerechnet { zustaende: { v: Variante; t: Teil }[]; abgedeckt: number; ohne: number; ohnePreis: string[]; luecken: string[] }
/** Merkt sich zwischen zwei Aufrufen des Durchstichs, was je Bereich (Außenwände, oberste Decke, Dach) gerechnet wurde. Ein Bereich wird nur
 *  neu gerechnet, wenn sich etwas geändert hat, woran er hängt: seine Elemente, die festen Werte und Entscheidungen, seine offenen
 *  Eigenschaften mit ihren Möglichkeiten – oder der Katalog. Eine Antwort zum Dach rechnet so nur das Dach neu (Grenze: 50 ms je Klick). */
export interface Merker { katalog?: Katalog; bereiche: Map<string, { art: Bereichsart; r: Gerechnet }>; gerechnet: Record<Bereichsart, number> /* wie oft ein Bereich wirklich durchgerechnet wurde */ }
export const merker = (): Merker => ({ bereiche: new Map(), gerechnet: { wand: 0, decke: 0, dach: 0, fenster: 0 } });
/** Wie viele Stände je Bereich gemerkt bleiben: der jetzige und ein paar davor (Rückgängig, Hin und Her zwischen zwei Antworten); beim Dach
 *  dazu die Wege, die nebeneinander verglichen werden. */
const GEMERKT: Record<Bereichsart, number> = { wand: 4, decke: 4, dach: 9, fenster: 4 };

/** Alles zusammen: Geltung je Eigenschaft bestimmen, offene Eigenschaften sammeln, die plausiblen Gebäude durchrechnen. */
export function durchstich(elemente: Element[], aussagen: Aussage[], k: Katalog, wahl: Record<string, Wert> = {}, zweck: 'kosten' | 'u' = 'kosten', grenze = 64, merk?: Merker): Durchstich {
  if (merk && merk.katalog !== k) { merk.katalog = k; merk.bereiche.clear(); }
  // was an Positionen gebraucht wird und in den Baudaten fehlt, wird mitgeschrieben – dann lässt sich sagen, woran die Rechnung hängt.
  // Gesammelt wird je Bereich: Was ein gemerkter Bereich gemeldet hat, gehört auch dann zum Ergebnis, wenn er nicht neu gerechnet wird.
  const allgemein = { ohnePreis: new Set<string>(), luecken: new Set<string>() }, nachNummer = k.preis;
  let sammler = allgemein;
  k = { ...k, preis: (code) => { const p = nachNummer(code); if (!p) sammler.ohnePreis.add(code); return p; }, luecke: (text) => { sammler.luecken.add(text); } };
  const huelle = elemente.find((e) => e.art === 'huelle')!, waende = elemente.filter((e) => e.art === 'aussenwand' || e.art === 'dachwand'), decken = elemente.filter((e) => e.art === 'decke_oben'), daecher = elemente.filter((e) => e.art === 'dach');
  let offen: OffeneEigenschaft[] = [];
  const fest: Record<string, Wert> = {}, entscheidungen: OffeneEigenschaft[] = [], fehlt: string[] = [], stufen: Record<string, Stufe> = {}, quellen: Record<string, string> = {};
  /** Eine festgestellte Eigenschaft sagt etwas über die, an der ihre Möglichkeiten hängen: Bezug → Wert des Bezugs → Wahrscheinlichkeit des Festgestellten. */
  const rueckschluss: { bezug: string; je: Record<string, number> }[] = [];
  // die Aussagen einmal nach Element und Eigenschaft geordnet – jede Eigenschaft sieht dann nur ihre eigenen durch
  const jeEigenschaft = new Map<string, Aussage[]>();
  for (const x of aussagen) { const s = `${x.element}\u0000${x.eigenschaft}`, liste = jeEigenschaft.get(s); if (liste) liste.push(x); else jeEigenschaft.set(s, [x]); }
  /** je Name die Aussage, aus der ein Wert kommt (bei offenen: die Möglichkeit mit diesem Wert) – für den Beleg dessen, was daraus folgt */
  const woraus = new Map<string, (w: Wert) => Aussage | undefined>();
  const nimm = (el: string, eig: string, zustand: 'bestand' | 'ziel', name: string) => {
    if (name in wahl) { fest[name] = wahl[name]!; return; }
    const dazu = jeEigenschaft.get(`${el}\u0000${eig}`) ?? [], g = geltung(dazu, el, eig, zustand);
    if (g.gilt) {
      const gilt = g.gilt; fest[name] = gilt.wert; stufen[name] = gilt.stufe; woraus.set(name, () => gilt);
      // nur bei benannten Dingen (Stein, Bauweise), nicht bei Maßen: Die Dicken des Katalogs sind übliche Maße, keine vollständige Liste
      const bedingt = typeof g.gilt.wert === 'string' ? dazu.filter((a) => a.wenn?.length === 1 && a.gewicht != null) : [];
      if (bedingt.some((a) => a.wert === g.gilt!.wert)) rueckschluss.push({ bezug: `${el}.${bedingt[0]!.wenn![0]!.eigenschaft}`,
        je: Object.fromEntries(bedingt.filter((a) => a.wert === g.gilt!.wert).map((a) => [String(a.wenn![0]!.wert), a.gewicht!])) });
    } else if (g.offen === 'unbekannt') { woraus.set(name, (w) => g.moeglich.find((x) => x.wert === w)); offen.push(alsOffen(name, g.moeglich, (e) => `${el}.${e}`)); quellen[name] = g.moeglich[0]?.quelle ?? ''; }
    else if (g.offen === 'unentschieden') entscheidungen.push(alsOffen(name, g.moeglich));
    else {
      // was es nur unter einer Bedingung gibt, braucht keine Aussage, wenn feststeht, dass die Bedingung nicht zutrifft
      const nur = zustand === 'bestand' ? NUR_WENN[eig] : undefined, bezug = nur ? fest[`${el}.${nur.eigenschaft}`] : undefined;
      if (nur && bezug !== undefined && bezug !== nur.wert) fest[name] = nur.sonst; else fehlt.push(name);
    }
  };
  const wandBestandEig = waende.length ? ['bauart', ...bestandEigenschaften(k.bestand.wand), 'gedaemmt', 'daemmung_cm'] : [];   // woraus der Aufbau der Wand im Bestand folgt
  const fenster = k.bestand.fenster ? elemente.filter((e) => e.art === 'fenster') : [], fensterEig = fenster.length ? ['verglasung', ...bestandEigenschaften(k.bestand.fenster!)] : [];
  for (const e of [...wandBestandEig, ...fensterEig, ...(decken.length ? EIGEN_OGD : []), ...(daecher.length ? EIGEN_STEILDACH : [])])
    nimm(huelle.id, e, 'bestand', `${huelle.id}.${e}`);
  if (waende.length) nimm(huelle.id, 'daemmung_cm', 'ziel', `${huelle.id}.ziel_daemmung_cm`);
  if (fenster.length) nimm(huelle.id, 'fenster', 'ziel', `${huelle.id}.ziel_fenster`);
  if (decken.length) nimm(huelle.id, 'ogd_daemmung_cm', 'ziel', `${huelle.id}.ziel_ogd_daemmung_cm`);
  for (const d of decken) for (const e of EIGEN_DECKE) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  // Wände und Dach, deren Fläche aus dem Plan kommt – die Giebelwand braucht dann weder Dachform noch Drempel
  const ausPlan = (id: string) => jeEigenschaft.has(`${id}\u0000${FLAECHE}`);
  const dachwand = waende.some((w) => w.art === 'dachwand' && !ausPlan(w.id));
  // die Dachform für die Trauflänge, die Neigung für eine geschätzte Dachfläche, der Drempel für eine geschätzte Giebelwand
  const dachBraucht = (e: string) => e === 'dachform' || (e === 'dachneigung' && daecher.some((d) => !ausPlan(d.id)));
  for (const e of EIGEN_DACH) if (dachwand || (daecher.length && dachBraucht(e))) nimm(huelle.id, e, 'bestand', `${huelle.id}.${e}`);
  if (daecher.length) nimm(huelle.id, 'dach_verfahren', 'ziel', `${huelle.id}.ziel_dach_verfahren`);
  for (const d of daecher) for (const e of ausPlan(d.id) ? [FLAECHE, ...EIGEN_DECKE] : EIGEN_DECKE) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  for (const w of waende) for (const e of ausPlan(w.id) ? EIGEN_PLANWAND : w.art === 'dachwand' ? EIGEN_DACHWAND : EIGEN_WAND) nimm(w.id, e, 'bestand', `${w.id}.${e}`);
  // Rückschluss (Satz von Bayes): Steht der Stein fest, bleiben die Bauarten, bei denen es ihn gibt – gewichtet damit, wie üblich er dort ist
  for (const r of rueckschluss) {
    const bezug = offen.find((o) => o.name === r.bezug && !o.nach);
    if (!bezug) continue;
    const m = bezug.moeglich.map((x) => ({ wert: x.wert, gewicht: x.gewicht * (r.je[String(x.wert)] ?? 0) })).filter((x) => x.gewicht > 0), summe = m.reduce((s, x) => s + x.gewicht, 0);
    if (summe > 0) bezug.moeglich = m.map((x) => ({ wert: x.wert, gewicht: x.gewicht / summe }));
  }
  // Abhängige Eigenschaften, deren Bezug feststeht, sind gewöhnliche; bleibt nur eine Möglichkeit, steht der Wert fest (die Dämmstärke einer
  // ungedämmten Wand ist 0); gibt es keine, fehlt die Angabe
  offen = loese(offen, fest).filter((o) => {
    if (o.nach || o.moeglich.length > 1) return true;
    if (o.moeglich.length) fest[o.name] = o.moeglich[0]!.wert; else fehlt.push(o.name);
    return false;
  });
  // Was durch seine Bezüge bestimmt ist (zu jeder Bauart genau ein Baustoff), ist keine offene Frage – es läuft in der Rechnung nur mit
  const bestimmt = (o: OffeneEigenschaft) => !!o.nach && o.moeglich.length <= 1 && Object.values(o.nach.je).every((m) => m.length <= 1);
  const gefragt = offen.filter((o) => !bestimmt(o));

  const netz = new Netz<unknown>([...(waende.length ? huelleRegeln(huelle.id, k, waende.filter((w) => w.art !== 'dachwand').map((w) => w.id), waende.filter((w) => w.art === 'dachwand').map((w) => w.id)) : []), ...waende.flatMap((w) => wandRegeln(w.id, huelle.id, k, w.art === 'dachwand', ausPlan(w.id))),
    ...(fenster.length ? fensterRegeln(huelle.id, k, fenster) : []), ...decken.slice(0, 1).flatMap((d) => deckeRegeln(d.id, huelle.id, k)), ...daecher.slice(0, 1).flatMap((d) => dachRegeln(d.id, huelle.id, k, ausPlan(d.id)))]);
  for (const [n, w] of Object.entries(fest)) netz.setze(n, w);
  // Offene Entscheidungen streuen nicht: gerechnet wird mit der ersten Möglichkeit, bis gewählt ist (die Wahl kommt über `wahl`)
  for (const e of entscheidungen) netz.setze(e.name, e.moeglich[0]!.wert);

  // Was nichts miteinander zu tun hat, wird getrennt gerechnet: Außenwände, oberste Decke und Dach hängen an verschiedenen offenen
  // Eigenschaften. Je Gruppe werden ihre plausiblen Zustände einzeln durchgerechnet; die Summen (Kosten, Dauer) entstehen danach als
  // Summe unabhängiger Größen (Faltung) – so wächst die Rechnung mit der Summe, nicht mit dem Produkt der Möglichkeiten.
  const kostenVon = (teile: Teilelement[]) => { const summe = (was: 'von' | 'mittel' | 'bis') => teile.reduce((s, t) => s + t.menge * t.preis[was], 0); return { von: summe('von'), mittel: summe('mittel'), bis: summe('bis') }; };
  // je Bereich: seine U-Werte, seine Fläche und seine Teilelemente – bei den Wänden die Summen an der Hülle
  const bereiche: { art: Bereichsart; elemente: Element[]; u: [string, string]; flaeche: string; teile: string }[] = [
    ...(waende.length ? [{ art: 'wand' as const, elemente: waende, u: [`${huelle.id}.u_bestand`, `${huelle.id}.u_ziel`] as [string, string], flaeche: `${huelle.id}.wand_netto`, teile: `${huelle.id}.wand_teile` }] : []),
    ...decken.slice(0, 1).map((d) => ({ art: 'decke' as const, elemente: [d], u: [`${huelle.id}.ogd_u_bestand`, `${huelle.id}.ogd_u_ziel`] as [string, string], flaeche: `${d.id}.flaeche`, teile: `${d.id}.teile` })),
    ...daecher.slice(0, 1).map((d) => ({ art: 'dach' as const, elemente: [d], u: [`${huelle.id}.dach_u_bestand`, `${huelle.id}.dach_u_ziel`] as [string, string], flaeche: `${d.id}.flaeche`, teile: `${d.id}.teile` })),
    ...(fenster.length ? [{ art: 'fenster' as const, elemente: fenster, u: [`${huelle.id}.fenster_u_bestand`, `${huelle.id}.fenster_u_ziel`] as [string, string], flaeche: `${huelle.id}.fenster_m2`, teile: `${huelle.id}.fenster_teile` }] : []),
  ];
  const offenNamen = new Set(offen.map((o) => o.name));
  const rechneBereich = (bereich: (typeof bereiche)[number]): Teil | null => {
    const ub = netz.lies(bereich.u[0]), uz = netz.lies(bereich.u[1]), flaeche = netz.lies(bereich.flaeche), t = netz.lies(bereich.teile);
    if (typeof ub !== 'number' || typeof uz !== 'number' || typeof flaeche !== 'number' || !Array.isArray(t)) return null;
    const teile = t as Teilelement[];
    const lagen = bereich.art === 'wand' || bereich.art === 'fenster' ? (netz.lies(`${huelle.id}.${bereich.art === 'wand' ? 'lagen' : 'fenster_lagen'}`) as Wandlage[] | undefined) : undefined;
    return { teile, kosten: kostenVon(teile), tage: massnahme(teile, k).reduce((s, x) => s + x.tage, 0), flaeche, uBestand: ub, uZiel: uz, ...(lagen ? { lagen } : {}) };
  };
  /** Was nur am gewichtigsten Zustand gezeigt wird: bei den Wänden die Teilelemente je Wand, der Schichtvergleich und der amtliche Pauschalwert. */
  const einzeln = (bereich: (typeof bereiche)[number], v: Variante, eigen: OffeneEigenschaft[], t: Teil): void => {
    if (bereich.art !== 'wand' && bereich.art !== 'fenster') return;
    for (const o of eigen) netz.setze(o.name, v.werte[o.name]);
    if (bereich.art === 'fenster') {
      const lagen = netz.lies(`${huelle.id}.fenster_lagen`) as Wandlage[] | undefined, tausch = netz.lies(`${huelle.id}.fenster_tausch`) as Fenstertausch | 'bleibt' | undefined;
      if (!lagen || !tausch) return;
      const neu = tausch === 'bleibt' ? null : tausch;
      t.vergleich = vergleicheLagen(lagen, neu?.neu ?? lagen);
      t.bild = { lagen, ziel: neu?.neu ?? lagen, rueckbau: neu ? [{ lage: lagen[0]!.id, text: lagen[0]!.text, variante: neu.ausbau.variante, teile: neu.ausbau.teile }] : [],
        waende: bereich.elemente.map((e) => { const f = Number(netz.lies(`${e.id}.flaeche`)); return { element: e.id, flaeche: f, brutto: f }; }) };
      return;
    }
    t.teile = bereich.elemente.flatMap((e) => (netz.lies(`${e.id}.teile`) as Teilelement[] | undefined) ?? []);
    const vergleich = netz.lies(`${huelle.id}.vergleich`) as Bauteilvergleich | undefined, amtlich = netz.lies(`${huelle.id}.u_amtlich`);
    if (vergleich) t.vergleich = vergleich;
    if (typeof amtlich === 'number') t.uAmtlich = amtlich;
    const lagen = netz.lies(`${huelle.id}.lagen`) as Wandlage[] | undefined, ziel = netz.lies(`${huelle.id}.lagen_ziel`) as Wandlage[] | undefined;
    if (!lagen || !ziel || !vergleich) return;
    t.bild = { lagen, ziel, rueckbau: (vergleich.bauteil === 'bleibt' ? [] : rueckbauJeLage(k, lagenDieGehen(vergleich, lagen)) ?? []).map((x) => ({ lage: x.lage.id, text: x.lage.text, variante: x.variante, teile: x.teile })),
      waende: bereich.elemente.map((e) => ({ element: e.id, flaeche: Number(netz.lies(`${e.id}.flaeche`)), brutto: Number(netz.lies(`${e.id}.brutto`)) })) };
  };
  // was im Netz feststeht: die festgestellten Werte und – bis gewählt ist – die erste Möglichkeit jeder offenen Entscheidung
  const gesetzt = new Map<string, Wert>(Object.entries(fest));
  for (const e of entscheidungen) gesetzt.set(e.name, e.moeglich[0]!.wert);
  type Gruppe = { bereich: (typeof bereiche)[number]; eigen: OffeneEigenschaft[]; blaetter: Set<string> } & Gerechnet;
  // die offenen Eigenschaften je Bereich: alles, woran seine Ausgaben hängen
  const rechneGruppe = (bereich: (typeof bereiche)[number]): Gruppe => {
    const blaetter = new Set<string>();
    for (const ziel of [...bereich.u, bereich.flaeche, bereich.teile]) for (const n of netz.herkunft(ziel).aussagen) blaetter.add(n);
    const eigen = offen.filter((o) => blaetter.has(o.name));
    // woran die Möglichkeiten einer Eigenschaft hängen, gehört dazu – auch wenn das Ergebnis nicht unmittelbar daran hängt
    for (let i = 0; i < eigen.length; i++) for (const n of eigen[i]!.nach?.von ?? []) { const p = offen.find((o) => o.name === n); if (p && !eigen.includes(p)) eigen.push(p); }
    // Gemerkt? Der Schlüssel nennt alles, woran das Ergebnis des Bereichs hängt: seine Elemente, jeden festen Wert, auf den seine Ausgaben
    // zurückgehen, seine offenen Eigenschaften mit ihren Möglichkeiten (und die festen Bezüge, an denen diese hängen) und die Grenze.
    const schluessel = merk ? JSON.stringify([bereich.art, grenze, huelle.id, bereich.elemente.map((e) => [e.id, e.art]),
      [...blaetter].filter((n) => !offenNamen.has(n)).sort().map((n) => [n, gesetzt.get(n) ?? null]),
      eigen.map((o) => [o.name, o.moeglich, o.nach ?? null]), [...new Set(eigen.flatMap((o) => o.nach?.von ?? []))].map((n) => [n, fest[n] ?? null])]) : '';
    const gemerkt = merk?.bereiche.get(schluessel);
    if (merk && gemerkt) { merk.bereiche.delete(schluessel); merk.bereiche.set(schluessel, gemerkt); return { bereich, eigen, blaetter, ...gemerkt.r }; }   // zuletzt gebraucht steht hinten
    sammler = { ohnePreis: new Set<string>(), luecken: new Set<string>() };
    const vs = varianten(eigen, grenze, fest);
    // Gerechnet wird in einer Reihenfolge, in der sich von Zustand zu Zustand möglichst wenig ändert (nach den Werten geordnet, die erste
    // Eigenschaft zuletzt) – das Netz rechnet dann nur neu, was an der Änderung hängt. Eine Eigenschaft, die es in einem Zustand nicht gibt,
    // wird dort ausdrücklich leer – sonst bliebe der Wert des vorigen Zustands stehen.
    const lage = vs.map((v, i) => ({ i, schluessel: eigen.map((o) => String(v.werte[o.name])).join('\u0000') })).sort((x, y) => (x.schluessel < y.schluessel ? -1 : x.schluessel > y.schluessel ? 1 : 0));
    const ergebnis: (Teil | null)[] = [];
    for (const { i } of lage) { for (const o of eigen) netz.setze(o.name, vs[i]!.werte[o.name]); ergebnis[i] = rechneBereich(bereich); }
    const zustaende = vs.flatMap((v, i) => (ergebnis[i] ? [{ v, t: ergebnis[i]! }] : []));
    // Teilelemente bleiben nur am gewichtigsten Zustand stehen – dort je Wand aufgeteilt; die übrigen zählen mit ihren Summen
    for (const zu of zustaende.slice(1)) zu.t.teile = [];
    if (zustaende[0]) einzeln(bereich, zustaende[0].v, eigen, zustaende[0].t);
    // abgedeckt ist nur, was sich rechnen ließ – ein Zustand ohne Ergebnis fehlt in der Spanne und wird als Lücke gemeldet
    const r: Gerechnet = { zustaende, abgedeckt: Math.min(1, zustaende.reduce((s, z) => s + z.v.gewicht, 0)), ohne: vs.reduce((s, v) => s + v.gewicht, 0) - zustaende.reduce((s, z) => s + z.v.gewicht, 0),
      ohnePreis: [...sammler.ohnePreis], luecken: [...sammler.luecken] };
    sammler = allgemein;
    if (merk) {
      merk.gerechnet[bereich.art]++; merk.bereiche.set(schluessel, { art: bereich.art, r });
      // ältere Stände dieses Bereichs gehen, wenn es zu viele werden (der älteste steht vorn)
      const gleiche = [...merk.bereiche].filter(([, x]) => x.art === bereich.art);
      for (const [alt] of gleiche.slice(0, Math.max(0, gleiche.length - GEMERKT[bereich.art]))) merk.bereiche.delete(alt);
    }
    return { bereich, eigen, blaetter, ...r };
  };
  const gruppen = bereiche.map(rechneGruppe);
  const verteilung = (g: Gruppe, f: (t: Teil) => number, nur?: (v: Variante) => boolean): Verteilung => g.zustaende.filter((z) => !nur || nur(z.v)).map((z) => ({ x: f(z.t), g: z.v.gewicht }));
  /** Erst rechnen, wenn es jemand liest – und dann nur einmal: Wer zwei Wege vergleicht, braucht nicht jede Spanne. */
  const spaet = <T>(f: () => T): (() => T) => { let da = false, w: T | undefined; return () => { if (!da) { w = f(); da = true; } return w as T; }; };
  /** Die Spannen über eine Zusammenstellung der Bereiche: Summen (Kosten, Dauer) als Faltung unabhängiger Größen, U-Werte je Bereich. */
  const spannenVon = (gs: Gruppe[]) => {
    const rechenbar = gs.length > 0 && gs.every((g) => g.zustaende.length > 0);
    const anzahl = rechenbar ? gs.reduce((n, g) => n * g.zustaende.length, 1) : 0, abgedeckt = rechenbar ? gs.reduce((a, g) => a * g.abgedeckt, 1) : 0;
    const summe = (f: (t: Teil) => number): Verteilung => gs.reduce<Verteilung>((s, g) => falte(s, verdichte(verteilung(g, f), 64)), [{ x: 0, g: 1 }]);
    const b = (f: (t: Teil) => number) => (rechenbar ? bandAus(summe(f), anzahl, abgedeckt) : null);
    const uBand = (art: Bereichsart, f: (t: Teil) => number | null) => { const g = gs.find((x) => x.bereich.art === art); return g?.zustaende.length ? bandAus(verteilung(g, (t) => f(t) ?? NaN).filter((p) => Number.isFinite(p.x)), g.zustaende.length, g.abgedeckt) : null; };
    // Kosten mit der gemessenen Streuung der Angebote: die Summe mal jede Stützstelle der Preisverteilung
    const kostenMittel = spaet(() => (rechenbar ? summe((t) => t.kosten.mittel) : []));
    return { rechenbar, anzahl, abgedeckt,
      uBestand: spaet(() => uBand('wand', (t) => t.uBestand)), uZiel: spaet(() => uBand('wand', (t) => t.uZiel)), uDeckeBestand: spaet(() => uBand('decke', (t) => t.uBestand)), uDeckeZiel: spaet(() => uBand('decke', (t) => t.uZiel)),
      uDachBestand: spaet(() => uBand('dach', (t) => t.uBestand)), uDachZiel: spaet(() => uBand('dach', (t) => t.uZiel)),
      uFensterBestand: spaet(() => uBand('fenster', (t) => t.uBestand)), uFensterZiel: spaet(() => uBand('fenster', (t) => t.uZiel)),
      kosten: spaet(() => (rechenbar ? bandAus(kostenMittel(), anzahl, abgedeckt) : null)),
      kostenMarkt: spaet(() => (rechenbar ? bandAus(kostenMittel().flatMap((p) => GEWERK.map(([faktor, anteil]) => ({ x: p.x * faktor, g: p.g * anteil }))), anzahl, abgedeckt) : null)),
      kostenVon: spaet(() => b((t) => t.kosten.von)), kostenBis: spaet(() => b((t) => t.kosten.bis)), tage: spaet(() => b((t) => t.tage)) };
  };
  const spannen = spannenVon(gruppen), { rechenbar, anzahl, abgedeckt } = spannen;
  /** Die Wege einer Entscheidung nebeneinander: dasselbe Haus, je Möglichkeit einmal – neu gerechnet (oder aus dem Merker geholt) wird nur
   *  der Bereich, an dem die Entscheidung hängt; alles Übrige steht schon da. Nur für Entscheidungen: was gewählt ist oder noch zu wählen. */
  const wege = (name: string, werte: Wert[]): Weg[] => {
    const vorher = gesetzt.get(name);
    if (vorher === undefined || offenNamen.has(name) || offen.some((o) => o.nach?.von.includes(name))) return [];
    const aus = werte.map((wert): Weg => {
      gesetzt.set(name, wert); netz.setze(name, wert);
      const gs = gruppen.map((g) => (g.blaetter.has(name) ? rechneGruppe(g.bereich) : g)), s = spannenVon(gs), eigene = gs.filter((g, i) => g !== gruppen[i]);
      return { wert, get kosten() { return s.kosten(); }, get kostenMarkt() { return s.kostenMarkt(); }, get tage() { return s.tage(); }, get uZiel() { return s.uZiel(); }, get uDeckeZiel() { return s.uDeckeZiel(); }, get uDachZiel() { return s.uDachZiel(); },
        luecken: [...new Set(eigene.flatMap((g) => g.luecken))], ohnePreis: [...new Set(eigene.flatMap((g) => g.ohnePreis))] };
    });
    gesetzt.set(name, vorher); netz.setze(name, vorher);
    return aus;
  };
  // das gewichtigste Gebäude: je Bereich der gewichtigste Zustand, zusammen durchgerechnet
  const beste: WandErgebnis | null = rechenbar ? (() => {
    const je = (art: string) => gruppen.find((g) => g.bereich.art === art)?.zustaende[0]?.t ?? null;
    const w = je('wand'), d = je('decke'), a = je('dach'), fe = je('fenster'), teile = gruppen.flatMap((g) => g.zustaende[0]!.t.teile), schritte = massnahme(teile, k);
    return { flaeche: w?.flaeche ?? 0, uBestand: w?.uBestand ?? 0, uZiel: w?.uZiel ?? 0, flaecheDecke: d?.flaeche ?? 0, uDeckeBestand: d?.uBestand ?? null, uDeckeZiel: d?.uZiel ?? null,
      flaecheDach: a?.flaeche ?? 0, uDachBestand: a?.uBestand ?? null, uDachZiel: a?.uZiel ?? null, flaecheFenster: fe?.flaeche ?? 0, uFensterBestand: fe?.uBestand ?? null, uFensterZiel: fe?.uZiel ?? null, teile, kosten: kostenVon(teile), schritte, tage: schritte.reduce((s, x) => s + x.tage, 0) };
  })() : null;
  // Rückfragen nach Wirkung: Welchen Anteil der Streuung erklärt eine Eigenschaft? Gemessen an der Varianz – sie sinkt im Mittel nie, wenn
  // man mehr weiß (anders als die Breite der Spanne), und die Varianzen unabhängiger Bereiche addieren sich einfach.
  // Gerechnet wird erst, wenn jemand die Rückfragen liest – ein Aufruf, der nur Kosten und U-Werte vergleicht, braucht sie nicht.
  const fragenRechnen = (): Durchstich['rueckfragen'] => {
    if (!rechenbar) return [];
    const mass = (t: Teil) => (zweck === 'kosten' ? t.kosten.mittel : t.uBestand ?? 0);
    const zaehlt = (g: Gruppe) => zweck === 'kosten' || g.bereich.art === 'wand';   // der U-Wert, nach dem gefragt wird, ist der der Wand
    const mitGewicht = gruppen.filter(zaehlt), varG = (g: Gruppe) => varianz(verteilung(g, mass));
    const jetztVar = mitGewicht.reduce((s, g) => s + varG(g), 0), mitte = mitGewicht.reduce((s, g) => s + mittelwert(verteilung(g, mass)), 0);
    /** Varianz des Ganzen im Mittel, wenn bekannt wäre, welchen Wert diese Eigenschaften ihrer Gruppe haben: die Zustände nach diesen Werten aufgeteilt. */
    const varNach = (g: Gruppe, namen: string[]) => {
      const teile = new Map<string, Verteilung>();
      for (const zu of g.zustaende) { const lage = namen.map((n) => String(zu.v.werte[n])).join('|'); let t = teile.get(lage); if (!t) teile.set(lage, t = []); t.push({ x: mass(zu.t), g: zu.v.gewicht }); }
      return jetztVar - varG(g) + varianzNach([...teile.values()]);
    };
    const wurzel = (x: number) => Math.sqrt(Math.max(0, x));
    const fragen = gefragt.map((o) => {
      const g = gruppen.find((x) => x.eigen.includes(o));
      // die Antworten mit ihrer Häufigkeit über alle plausiblen Gebäude – ohne den Wert, der nur „gibt es hier nicht“ heißt
      const echt = (w: Wert) => !o.nach || !o.moeglich.some((m) => m.wert === w) || Object.values(o.nach.je).some((ms) => ms.some((m) => m.wert === w));
      const haeufig = new Map<Wert, number>();
      for (const zu of g?.zustaende ?? []) { const w = zu.v.werte[o.name]; if (w !== undefined && echt(w)) haeufig.set(w, (haeufig.get(w) ?? 0) + zu.v.gewicht); }
      const gesamt = [...haeufig.values()].reduce((s, x) => s + x, 0), moeglich = [...haeufig].map(([wert, gewicht]) => ({ wert, gewicht: gewicht / (gesamt || 1) })).sort((x, y) => y.gewicht - x.gewicht);
      const kopf = { name: o.name, moeglich, quelle: quellen[o.name] ?? '' };
      if (!g || !zaehlt(g)) return { ...kopf, streuungJetzt: wurzel(jetztVar), streuungDanach: wurzel(jetztVar), gewinn: 0, anteil: 0, folgen: [] };
      // hängen ihre Möglichkeiten an anderen offenen Eigenschaften (Dämmstärke nur, wenn gedämmt; der Stein je nach Bauart), verrät ihr Wert
      // diese zum Teil mit – gezählt wird nur, was sie darüber hinaus bringt
      const bezuege = (o.nach?.von ?? []).filter((n) => g.eigen.some((x) => x.name === n));
      const vorher = bezuege.length ? varNach(g, bezuege) : jetztVar, danach = varNach(g, [...bezuege, o.name]);
      // was jede Antwort bedeuten würde: das Mittel des Ergebnisses unter dieser Antwort
      const rest = mitte - mittelwert(verteilung(g, mass));
      const folgen = moeglich.flatMap((m) => { const v = verteilung(g, mass, (x) => x.werte[o.name] === m.wert); return v.length ? [{ wert: m.wert, mittel: rest + mittelwert(v) }] : []; });
      return { ...kopf, streuungJetzt: wurzel(vorher), streuungDanach: wurzel(danach), gewinn: wurzel(vorher) - wurzel(danach), anteil: jetztVar > 0 ? Math.max(0, vorher - danach) / jetztVar : 0, folgen };
    }).sort((x, y) => y.anteil - x.anteil);
    // eine Eigenschaft steht nie vor der, an der ihre Möglichkeiten hängen: erst „schon gedämmt?“, dann die Dämmstärke; erst die Bauart, dann der Stein
    for (let lauf = 0, bewegt = true; bewegt && lauf < gefragt.length; lauf++) {
      bewegt = false;
      for (const o of gefragt) for (const n of o.nach?.von ?? []) {
        const i = fragen.findIndex((f) => f.name === o.name), j = fragen.findIndex((f) => f.name === n);
        if (i >= 0 && j > i) { fragen.splice(j, 0, ...fragen.splice(i, 1)); bewegt = true; }
      }
    }
    return fragen;
  };
  let fragen: Durchstich['rueckfragen'] | undefined;
  // das wahrscheinlichste Gebäude als Bauteile: je Wand eine Zeile mit den gemeinsamen Schichten der Hülle, dazu Decke und Dach
  const bauteilbilder = (): Bauteilbild[] => (!rechenbar ? [] : gruppen.flatMap((g): Bauteilbild[] => {
    const t = g.zustaende[0]!.t;
    const verfahren = g.bereich.art === 'dach' ? gesetzt.get(`${huelle.id}.ziel_dach_verfahren`) : undefined;
    if (g.bereich.art !== 'wand' && g.bereich.art !== 'fenster') return g.bereich.elemente.map((e) => ({ element: e.id, art: e.art, name: e.name, flaeche: t.flaeche, uBestand: t.uBestand, uZiel: t.uZiel, ...(verfahren !== undefined ? { verfahren } : {}), teile: t.teile.filter((x) => x.element === e.id) }));
    return g.bereich.elemente.map((e) => { const w = t.bild?.waende.find((x) => x.element === e.id); return { element: e.id, art: e.art, name: e.name, flaeche: w?.flaeche ?? 0, ...(w ? { brutto: w.brutto } : {}), uBestand: t.uBestand, uZiel: t.uZiel,
      ...(t.bild ? { bestand: t.bild.lagen, ziel: t.bild.ziel, rueckbau: t.bild.rueckbau } : {}), teile: t.teile.filter((x) => x.element === e.id) }; });
  }));
  let bilder: Bauteilbild[] | undefined;
  const bestandswissen = (art: 'wand' | 'fenster'): Bestandswissen | null => {
    const g = gruppen.find((x) => x.bereich.art === art), z0 = g?.zustaende[0];
    if (!rechenbar || !g || !z0?.t.lagen) return null;
    const je = new Map<string, number>(), dicken: Verteilung = [], u: Verteilung = [];
    for (const { v, t } of g.zustaende) {
      const text = wandText(t.lagen ?? []); je.set(text, (je.get(text) ?? 0) + v.gewicht);
      dicken.push({ x: (t.lagen ?? []).reduce((s, l) => s + (l.d ?? 0), 0) * 100, g: v.gewicht });
      if (t.uBestand != null) u.push({ x: t.uBestand, g: v.gewicht });
    }
    const gezeigt = wandText(z0.t.lagen), rest = [...je].filter(([text]) => text !== gezeigt).sort((x, y) => y[1] - x[1]);
    // die Aussagen, aus denen der gezeigte Aufbau folgt: festgestellte und angenommene – was es bei dieser Bauart nicht gibt, zählt nicht
    const eingang = (e: string) => { const n = `${huelle.id}.${e}`, w = z0.v.werte[n] ?? fest[n]; return w === undefined || w === '' || w === 0 || w === 'keine' || !woraus.has(n) ? [] : [{ e, w, a: woraus.get(n)!(w) }]; };
    const heute = (art === 'wand' ? wandBestandEig : fensterEig).flatMap(eingang), danach = [...heute, ...eingang(art === 'wand' ? 'ziel_daemmung_cm' : 'ziel_fenster')];
    const stufe = new Map(danach.flatMap(({ a }) => (a?.beleg ? [[a.beleg, a.stufe] as const] : []))), beleg = (von: typeof danach) => schwaechster(von.map(({ a }) => a?.beleg), (id) => stufe.get(id));
    const aus = (von: typeof danach): Eingang[] => von.map(({ e, w, a }) => ({ eigenschaft: e, wert: w, beleg: a?.beleg ?? null }));
    const band = (v: Verteilung) => bandAus(v, g.zustaende.length, g.abgedeckt);
    return { moeglich: [[gezeigt, je.get(gezeigt)!] as const, ...rest].map(([text, gewicht]) => ({ text, gewicht })), dicke: art === 'wand' ? band(dicken) : null, u: band(u), beleg: beleg(heute), belegZiel: beleg(danach), aus: aus(heute), ausZiel: aus(danach) };
  };

  const positionen = new Map<string, { code: string; kurz: string; einheit: string; menge: number }>();
  for (const t of beste?.teile ?? []) { const p = positionen.get(t.preis.code) ?? { code: t.preis.code, kurz: t.preis.kurz, einheit: t.einheit, menge: 0 }; p.menge += t.menge; positionen.set(t.preis.code, p); }
  // der Rahmen der alten Fenster zählt erst, wenn sie ausgebaut werden (Entsorgung)
  const massgeblich = [...MASSGEBLICH, ...(fenster.length && gesetzt.get(`${huelle.id}.ziel_fenster`) !== 'keine' ? ['rahmen'] : [])];
  const schranke = [
    ...gefragt.filter((o) => massgeblich.some((m) => o.name.endsWith(`.${m}`))).map((o) => `${o.name} ist nur angenommen`),
    ...Object.entries(stufen).filter(([n, s]) => (s === 'C' || s === 'D') && massgeblich.some((m) => n.endsWith(`.${m}`))).map(([n]) => `${n} ist nicht belegt`),
    ...entscheidungen.map((e) => `${e.name} ist nicht entschieden`), ...fehlt.map((f) => `${f} fehlt`),
  ];
  return {
    offen: gefragt, entscheidungen, fehlt, varianten: anzahl, abgedeckt,
    get uBestand() { return spannen.uBestand(); }, get uZiel() { return spannen.uZiel(); }, get uDeckeBestand() { return spannen.uDeckeBestand(); }, get uDeckeZiel() { return spannen.uDeckeZiel(); },
    get uDachBestand() { return spannen.uDachBestand(); }, get uDachZiel() { return spannen.uDachZiel(); }, get uFensterBestand() { return spannen.uFensterBestand(); }, get uFensterZiel() { return spannen.uFensterZiel(); },
    get kosten() { return spannen.kosten(); }, get kostenMarkt() { return spannen.kostenMarkt(); }, get kostenVon() { return spannen.kostenVon(); }, get kostenBis() { return spannen.kostenBis(); }, get tage() { return spannen.tage(); },
    wahrscheinlichste: beste,
    aenderungen: gruppen.flatMap((g) => { const v = g.zustaende[0]?.t.vergleich; return rechenbar && v ? [{ bauteil: g.bereich.art === 'fenster' ? 'Fenster' : 'Außenwand', vergleich: v }] : []; }),
    ohnePreis: [...new Set([...allgemein.ohnePreis, ...gruppen.flatMap((g) => g.ohnePreis)])], luecken: [...new Set([...allgemein.luecken, ...gruppen.flatMap((g) => g.luecken)])], nichtRechenbar: gruppen.reduce((s, g) => s + Math.max(0, g.ohne), 0),
    lv: { amBauteil: [...positionen.values()], ohneBauteil: k.bedingungen, verbindlich: !schranke.length, schranke },
    get rueckfragen() { return (fragen ??= fragenRechnen()); }, uAmtlich: (rechenbar ? gruppen.find((g) => g.bereich.art === 'wand')?.zustaende[0]?.t.uAmtlich : undefined) ?? null,
    get bauteile() { return (bilder ??= bauteilbilder()); },
    get bestand() { return { wand: bestandswissen('wand'), fenster: bestandswissen('fenster') }; },
    wege, herkunft: (ziel) => netz.herkunft(ziel), folgen: (a) => netz.folgen(a),
  };
}
