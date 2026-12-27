// Gebäudewissen – der Durchstich: Außenwände einmal durch alle Ebenen. Aus Aussagen (Länge, Höhe, Bauart, schon gedämmt?) und der
// Entscheidung fürs Ziel (Dämmstärke) entstehen U-Wert vorher und nachher, Teilelemente (Dämmung, Gerüst, Fensterbank), Positionen
// mit Preisen von/mittel/bis, die Arbeitsschritte der Maßnahme mit Dauer und ein LV-Entwurf – jeweils als Bandbreite über die
// plausiblen Gebäude. Preise und Zeitwerte kommen von außen (Katalog des Bauportals), der U-Wert vom Baustein des Wärmeschutzes.
// Die Außenwand rechnet über den Zustandsvergleich: Bestand und Ziel sind Schichtlisten, das Ziel nimmt seine neuen Schichten aus
// der WDVS-Vorlage des Katalogs, der Rückbau eines alten WDVS aus der Rückbau-Vorlage – was zu leisten ist, ist der Unterschied.
// Reine Rechnung ohne Datenbank und ohne KI.
import type { Stoff } from '../waermeschutz/physik';
import { optionText, standardWahl, type Teil as Position, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { nachAbhaengigkeit } from './fragen';
import { befundAn, type Befunde, type Befundteil, type Verdachtsregel } from './schadstoffe';
import { BAUSTOFF, baustoffVon, lambdaAus, schichtenU } from './stoffe';
import { rueckbauJeLage, vergleicheLagen, type Bauteilvergleich } from './vergleich';
import { geltung, NUR_WENN, schwaechster, type Aussage, type Stufe, type Wert } from './aussagen';
import { bestandEigenschaften, komma, wandUrsprung, type Bestandsbauart, type Bestandsbibliothek, type Wandlage } from './bestand';
import { schichtAngaben } from '../gebaeudemodell/schichtangaben';
import { DAEMMSTOFF, DAEMMSTOFF_UEBLICH, FASSADENSTOFFE, ZIEL_DAEMMSTOFF } from './fassadenstoff';
import { fensterRegeln, tauschName, type Fensterlos, type Fenstertausch } from './fenster';
import { FASSADE, GESCHOSSANTEIL, WOHNUNGSANTEIL, NACHBARN, NACHBARSCHAFT, type Nachbarschaft } from './flaechen';
import { Netz, type Regel } from './netz';
import type { Preisstreuung } from './preisstreuung';
import { wandText } from './generator';
import { LUFT_MIN } from './planwand';
import { dach, type Dachform } from './dach';
import { dachRegeln, type Dachweg } from './dachbau';
import { ANLAGEN, anlagenRegeln, istAnlage, type Anlage, type Heizweg } from './technik';
import { anbauLesen } from './anbau';
import { anHuelle, huellverlust, neuhuelle, type Huellteil } from './neuhuelle';
import { neuEigenschaft, neuName, neuRegeln, type Neubaustueck, type Neuelement, type Neuvorlage } from './neubau';
import { mitDaemmung, untenRegeln, type Kellerweg } from './unten';
import { alsOffen, bandAus, falte, loese, mittelwert, varianten, varianz, varianzNach, verdichte, type Band, type Moeglich, type OffeneEigenschaft, type Rueckfrage, type Variante, type Verteilung } from './varianten';
import { LEIBUNG_M } from './sockel';
import { GESCHOSSHOEHE, SOCKEL, SOCKEL_HOEHE, SOCKEL_LAGE, sockelLagen, type Sockellage } from './sockel';
export type { Wandlage } from './bestand';

/** Wo ein Ziel nur für einen Teil des Hauses gilt (innen.ts): das Geschoss oder die Wohnung, für die es gesagt ist, mit dem Beleg der Entscheidung. */
export interface Zielort { id: string; name: string; beleg: string | null; /** eine Wohnung: ihre Räume auf dieser Ebene */ raeume?: string[] }
/** Der Name einer Größe, die es je Zielort gibt – ohne Ort die des übrigen Hauses. */
export const beiOrt = (name: string, ort?: string): string => (ort ? `${name}@${ort}` : name);
/** Woran die Aussagen eines Zielorts in der Rechnung hängen. */
export const ortElement = (id: string): string => `ort:${id}`;
export interface Element { id: string; /** Außenwand an einem unbeheizten Raum (Giebel am kalten Dachraum): zählt in Kosten und Dauer, nicht im Wärmeverlust */ ungeheizt?: boolean; /** Außenwand und Fenster: Hier gilt ein eigenes Ziel, nicht das des ganzen Hauses */ ort?: Zielort; art: 'huelle' | 'aussenwand' | 'dachwand' | 'decke_oben' | 'dach' | 'fenster' | 'kellerdecke' | 'boden' | 'neu' | Anlage; teilVon?: string; /** Neubau: ein Teil des Hauses mit den Wegen, ihn zu bauen (neubau.ts) */ neu?: Neuelement; /** Photovoltaik: Das Haus hat ein Flachdach */ flachdach?: boolean; /** Fenster: die Wand, in der sie sitzen */ an?: string; /** das Geschoss, zu dem es gehört (0 = Erdgeschoss, −1 = Keller) */ ebene?: number; name: string; /** Dach: heute unbeheizt, das Dachgeschoss wird ausgebaut */ kalt?: boolean }   // dachwand: die Wand des Dachgeschosses – Giebel und Drempel aus der Dachgeometrie
export interface Preis { code: string; kurz: string; einheit: string; /** Wärmeleitfähigkeit aus dem Wortlaut der Position („WLS 032“), W/(m·K) */ lambda?: number; von: number; mittel: number; bis: number; jeTag?: number /* Menge je Arbeitstag – für Positionen, die ihr eigener Arbeitsschritt sind */ }
/** Steildach dämmen – was nicht aus einer Vorlage kommt; regelt dachbau.ts. */
export interface DachKatalog {
  innen: { rueckbau: Preis };                                                                                            // von innen: die alte Bekleidung mit ihrer Dämmung geht, das Neue kommt aus der Vorlage „Dachausbau Schräge kompakt“
  aussen: { cm: number; fang: Preis; rueckbau: Preis; daemmung: Preis; konterlattung: Preis; lattung: Preis; eindeckung: Preis };   // auf den Sparren, von außen: Deckung ab, Dämmung, Lattung, neue Deckung
}
export interface Leistung { schluessel: string; name: string; leistungswert: number /* Menge je Arbeitstag */ }
export interface Katalog {
  /** Rechenwerte der Baustoffe nach ihrer Kennung im Katalog „Baustoffe“ */
  stoffe: Record<string, Stoff>;
  /** wie weit Angebotspreise streuen (Katalog „Streuung der Angebotspreise“); ohne ihn gibt es keine Spanne „am Markt“ */
  markt?: Preisstreuung;
  preis: (code: string) => Preis | null;               // Position der Baudaten nach ihrer Nummer – null, wenn es sie dort nicht gibt
  /** Bauteilvorlagen des Katalogs: WDVS (Schichten Untergrund, Dämmung, Oberfläche, Brandschutz) und Rückbau WDVS/Fassade (Fassade, Entsorgung, Analytik) */
  vorlagen: { wdvs: VorlageDaten; /** dieselbe Schichtfolge je Dämmstoff, der zur Wahl steht (fassadenstoff.ts) */ fassade?: Record<string, VorlageDaten>; rueckbauFassade: VorlageDaten; /** die Vorlagen, aus denen ein Neubau entsteht oder der Ausbau im Bestand erneuert wird, nach Nummer */ bau?: Record<string, Neuvorlage>; /** „Fenstertausch Bestand“ und „Fenster ausbauen“ */ fenstertausch?: VorlageDaten; fensterausbau?: VorlageDaten; /** „Dachausbau Schräge kompakt“ */ dachschraege?: VorlageDaten; /** „Kellerdeckendämmung“ und „Dämmung ausbauen“ */ kellerdecke?: VorlageDaten; daemmungRueckbau?: VorlageDaten; /** „Sockelbekleidung“ – kommt mit einer neuen Fassadendämmung (sockel.ts) */ sockel?: VorlageDaten; /** „Rückbau Dachaufbau“ – für die alte Dämmung zwischen den Sparren, wenn ein Schadstoff darin ist */ dachRueckbau?: VorlageDaten; } & /** je Anlage, was neu kommen kann (technik.ts) */ Partial<Record<Anlage, Record<string, VorlageDaten>>>;
  /** Wie gebaut wurde: je Bauart der Außenwand ihre Schichten aus dem Katalog „Bestandsaufbauten nach Baualter“, für die Bauzeit des Hauses gelesen (bestandLesen). */
  bestand: Bestandsbibliothek;
  /** Wann in einer Schicht ein Schadstoff stecken kann, und was dazu festgestellt ist (schadstoffe.ts): Erst ein Befund ändert den Rückbau. */
  schadstoffe?: Verdachtsregel[]; befunde?: Befunde;
  /** Meldet, was sich mit dem Katalog nicht rechnen lässt (eine Schicht ohne passende Rückbau-Variante) – der Durchstich sammelt es. */
  luecke?: (text: string) => void;
  /** Leibungsdämmung je m – fehlt sie in den Baudaten, zählen die Leibungen nicht (und das steht als Lücke da) */ leibung?: Preis;
  geruest: Preis; fensterbank: (cm: number) => Preis;  // die Fensterbank hängt an der Dämmstärke (Ausladung)
  dach?: DachKatalog;
  deckendaemmung?: (cm: number) => Preis | null;       // Dämmung der obersten Geschossdecke in dieser Stärke (Stoffe dazu: beton, daemmung_decke)
  leistungen: { geruestAuf: Leistung; rueckbau: Leistung; wdvs: Leistung; fensterbank: Leistung; geruestAb: Leistung; deckendaemmung?: Leistung };
  bedingungen: string[];                               // was an keinem Bauteil hängt (allgemeine und gewerkspezifische Bedingungen, Arbeiten nach Aufwand)
}
export interface Teilelement { element: string; art: 'rueckbau' | 'daemmung' | 'sockel' | 'leibung' | 'geruest' | 'fensterbank' | 'decke' | 'dach' | 'fenster' | 'keller' | 'neu' | Anlage | 'fang' /* Dachfanggerüst: Gerüst, keine Schicht des Dachs */; menge: number; einheit: string; preis: Preis; leit?: boolean /* ihre Menge ist die Menge des Arbeitsschritts */; /** Neubau: der Teil des Hauses – er ist der Arbeitsschritt */ schritt?: string }
export interface Schritt { name: string; menge: number; tage: number }
/** Eine Leistung je m² Wand: Position mit Preis und Menge je m² (Faktor der Vorlage). */
interface JeM2 { art: 'daemmung' | 'rueckbau'; faktor: number; preis: Preis; leit?: boolean }
export interface WandErgebnis { flaeche: number; uBestand: number; uZiel: number; flaecheDecke: number; uDeckeBestand: number | null; uDeckeZiel: number | null; flaecheDach: number; uDachBestand: number | null; uDachZiel: number | null; flaecheFenster: number; uFensterBestand: number | null; uFensterZiel: number | null; flaecheUnten: number; uUntenBestand: number | null; uUntenZiel: number | null; teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; schritte: Schritt[]; tage: number }

/** Kerndämmung einblasen: die Position der Baudaten. */
export const KERNDAEMMUNG = '012.06.090.01001';
const EIGEN_WAND = ['laenge', 'hoehe', 'oeffnungen_m2', 'fensterbank_m'];
/** Eine Wand oder ein Dach aus dem Plan: Die Nettofläche steht fest (`flaeche_m2`, aus den Bauteilen des Gebäudemodells) – dann fragt die
 *  Rechnung nicht nach Länge, Höhe, Hausmaßen oder Drempel. Die geschätzte Fläche steht als `flaeche_m2` der Stufe C daneben (überholt). */
export const FLAECHE = 'flaeche_m2';
/** Dachfläche mit Überstand, wenn der Plan ihn zeigt: So viel wird gedeckt – gedämmt wird nur, was über dem Haus liegt. */
export const GEDECKT = 'gedeckt_m2';
const EIGEN_PLANWAND = [FLAECHE, 'oeffnungen_m2', 'fensterbank_m'];
/** Eine Wand, deren Fläche mit Öffnungen feststeht (Fassade und Giebel aus dem 3D-Gebäudemodell des Landes) – was davon Fenster ist, bleibt geschätzt. */
export const BRUTTO = 'brutto_m2';
const EIGEN_BRUTTOWAND = [BRUTTO, 'oeffnungen_m2', 'fensterbank_m'];
/** Eine Wand eines Wohngebäudes ohne Maße: der Teil ihres Geschosses an der Fassade eines Vollgeschosses (flaechen.ts) – die hängt an den Nachbarhäusern. */
const EIGEN_FASSADE = [GESCHOSSANTEIL, 'oeffnungen_m2', 'fensterbank_m'];
/** Der Rest eines Geschosses, von dem ein Plan nur einen Teil zeigt: was dessen Wände mit ihren Öffnungen schon ausmachen. */
export const IM_PLAN = 'im_plan_m2';
const EIGEN_DACHWAND = ['haus_laenge', 'haus_breite', 'oeffnungen_m2', 'fensterbank_m'];
const EIGEN_DACH = ['dachform', 'dachneigung', 'drempel_m'];   // an der Hülle – nur gefragt, wenn es eine Dachwand gibt
const EIGEN_DECKE = ['haus_laenge', 'haus_breite'];
const EIGEN_STEILDACH = ['dach_gedaemmt', 'dach_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es ein ausgebautes Steildach gibt
const EIGEN_KELLER = ['kellerdecke', 'kd_gedaemmt', 'kd_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es eine Decke über unbeheiztem Keller gibt
const EIGEN_OGD = ['ogd_gedaemmt', 'ogd_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es eine oberste Geschossdecke gibt
/** Dämmstärken der obersten Geschossdecke, die es als Position gibt (cm). */
export const OGD_STAERKEN = [16, 24];
/** Was fürs verbindliche LV belegt sein muss (Stufe A oder B) – sonst bleibt es ein Entwurf (Schranke). */
const MASSGEBLICH = [FLAECHE, BRUTTO, GESCHOSSANTEIL, ...EIGEN_WAND, ...EIGEN_DACHWAND, ...EIGEN_DACH, 'bauart', 'gedaemmt', 'ogd_gedaemmt', 'dach_gedaemmt', 'kd_gedaemmt'];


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
    return lage(l.id, 'Kerndämmung', `Kerndämmung ${komma(voll)} cm, nachträglich eingeblasen`, BAUSTOFF.einblasdaemmungAlt, voll / 100, { art: 'kerndaemmung' });
  });
  // nur bei einschaligem Mauerwerk ist eine vorhandene Dämmung ein WDVS, das vor dem neuen geht – sonst liegt sie in der Konstruktion und bleibt.
  // Das Material eines vorhandenen WDVS ist nicht erhoben – angesetzt ist EPS, der im Bestand weitaus häufigste Dämmstoff
  if (bauart === 'einschalig') return [lage('wdvsputz', 'Oberfläche', 'Putz des vorhandenen WDVS', undefined, undefined, { art: 'wdvs_putz' }),
    lage('daemmung', 'Wärmedämmung außen', `WDVS, Dämmung ${komma(cm)} cm`, BAUSTOFF.daemmungAlt, cm / 100, { art: 'wdvs_daemmung', material: 'eps' }), ...ursprung];
  const i = ursprung.findIndex((l) => l.id === 'trag'), vorh = lage('daemmung_vorh', 'Dämmung', `vorhandene Dämmung ${komma(cm)} cm`, BAUSTOFF.daemmungAlt, cm / 100, { art: 'daemmung' });
  return i < 0 ? [vorh, ...ursprung] : [...ursprung.slice(0, i), vorh, ...ursprung.slice(i)];
}

/** Die Luftschicht zwischen den Schalen wird ausgeblasen (Entscheidung von Matthias, 25.12.2026: zweiter Weg neben dem WDVS): Von außen gebohrt, eingeblasen und verschlossen –
 *  die Vormauerschale bleibt stehen (`frei`). Ohne Luftschicht oder mit einer zu schmalen bleibt die Wand, wie sie ist. null: Die Position fehlt in den Baudaten. */
function mitKerndaemmung(k: Katalog, bestand: Wandlage[]): Wandlage[] | null {
  if (!bestand.some((l) => l.hohl && (l.d ?? 0) * 100 >= LUFT_MIN)) return bestand;
  const p = k.preis(KERNDAEMMUNG); if (!p) return null;
  const lambda = lambdaAus(k, [p], p.kurz); if (lambda == null) return null;
  if (!p.jeTag) k.luecke?.(`„${p.kurz}“: Die Position hat keinen Zeitansatz – die Dauer enthält nur das Gerüst`);
  return bestand.map((l): Wandlage => (l.hohl && (l.d ?? 0) * 100 >= LUFT_MIN ? { id: l.id, name: 'Kerndämmung', text: `Kerndämmung ${komma(l.d! * 100)} cm, eingeblasen`, teile: [[p.code, 1]], schicht: true, lambda, d: l.d!, art: 'kerndaemmung', frei: true } : l));
}

/** Das Ziel der Wand: Bei Dämmstärke 0 bleibt sie, wie sie ist. Sonst geht ein vorhandenes WDVS, und es kommen die Schichten der
 *  WDVS-Vorlage dazu – die Dämmung in der gewählten Stärke, der Untergrund nach dem Bestand (auf einschaligem, verputztem Mauerwerk
 *  „Altputz prüfen“, sonst keine Vorbereitung), alles Übrige wie im Katalog üblich. `dstoff`: woraus die Dämmung ist (fassadenstoff.ts).
 *  null: Diesen Stoff oder diese Stärke gibt es im Baukasten nicht. */
export function wandZiel(k: Katalog, heute: Wandlage[], bauart: Wert, cm: number, ausblasen = false, dstoff: string = DAEMMSTOFF_UEBLICH): Wandlage[] | null {
  const bestand = ausblasen ? mitKerndaemmung(k, heute) : heute;
  if (!bestand) return null;
  if (!(cm > 0)) return bestand;
  const v = dstoff === DAEMMSTOFF_UEBLICH ? k.vorlagen.wdvs : k.vorlagen.fassade?.[dstoff], stoffname = FASSADENSTOFFE[dstoff]?.name ?? dstoff;
  if (!v) { k.luecke?.(`Neue Dämmung der Fassade: „${stoffname}“ fehlt im Bauteil-Baukasten`); return null; }
  const ab = standardWahl(v);
  const wahl = v.schichten.map((s, i) => {
    const finde = (rx: RegExp) => s.optionen.findIndex((o) => rx.test(optionText(o)));
    if (/dämm/i.test(s.name)) return finde(new RegExp(`(^|\\D)${cm} cm`));
    if (/untergrund/i.test(s.name)) { const j = finde(bauart === 'einschalig' ? /altputz pr/i : /keine vorbereitung/i); return j >= 0 ? j : ab[i]!; }
    return ab[i]!;
  });
  if (wahl.some((w) => w < 0)) { k.luecke?.(`Neue Dämmung der Fassade: „${stoffname}“ gibt es im Bauteil-Baukasten nicht in ${cm} cm`); return null; }
  const daemmung = v.schichten.findIndex((s) => /dämm/i.test(s.name)), gewaehlt = v.schichten[daemmung]!.optionen[wahl[daemmung]!]!, preise = gewaehlt.teile.map(([code]) => k.preis(code));
  // nennt die Position keine Wärmeleitstufe (Holzfaser), rechnet die Schicht mit dem Baustoff, den ihr Text nennt
  const genannt = preise.some((p) => p?.lambda != null) ? null : schichtAngaben(v.schichten[daemmung]!.name, optionText(gewaehlt)).baustoff, stoff = genannt && k.stoffe[genannt] ? genannt : undefined, lambda = stoff ? undefined : lambdaAus(k, preise, `WDVS, ${cm} cm`);
  if (lambda === null) return null;
  // von außen nach innen: Oberfläche, Dämmung, der Brandriegel in der Dämmebene, zuletzt was am Untergrund geschieht
  const rang = (name: string) => (/oberfl/i.test(name) ? 0 : /dämm/i.test(name) ? 1 : /brand/i.test(name) ? 2 : 3);
  const neu = v.schichten.map((s, i): Wandlage => {
    const o = s.optionen[wahl[i]!]!, r = rang(s.name);
    return { id: `wdvs:${s.name}`, name: s.name, text: optionText(o), teile: o.teile, schicht: r < 2, ...(r === 1 ? { ...(stoff ? { stoff } : { lambda }), d: cm / 100 } : r === 0 ? { stoff: BAUSTOFF.oberputz, d: 0.01 } : {}) };
  }).filter((l) => l.teile.length > 0 || l.d).sort((a, b) => rang(a.name) - rang(b.name));
  return [...neu, ...bestand.filter((l) => l.id !== 'daemmung' && l.id !== 'wdvsputz')];
}

/** Rückbau der Schichten, die gehen: jede über ihre Schichtart mit der Variante der Rückbau-Vorlage (Abbruch, Entsorgung, Analytik wie
 *  im Katalog üblich). Was der Abbruch einer Schicht mit abdeckt – ein WDVS seinen Putz –, zählt nicht noch einmal. Schichten, für die
 *  die Vorlage nicht zuständig ist, bleiben ohne Rückbau. null: zuständig, aber keine Variante fasst Material oder Dicke. */
function rueckbauWand(k: Katalog, weg: Wandlage[]): { lage: Wandlage; variante: string; teile: Position[] }[] | null {
  const r = rueckbauJeLage([k.vorlagen.rueckbauFassade], weg, befundAn(k.schadstoffe ?? [], k.befunde?.wand));
  for (const l of r.ohneVariante) k.luecke?.(`Rückbau „${l.text}“: Der Katalog hat dafür keine Variante`);
  return r.ohneVariante.length ? null : r.teile;
}
const rueckbauDerLagen = (k: Katalog, weg: Wandlage[]): Position[] | null => rueckbauWand(k, weg)?.flatMap((x) => x.teile) ?? null;
/** Die Schichten des Bestands, die nach dem Vergleich nicht bleiben: Sie werden zurückgebaut. */
const lagenDieGehen = (vgl: Bauteilvergleich, bestand: Wandlage[]): Wandlage[] => vgl.schichten.filter((x) => x.aenderung === 'entfaellt' || x.aenderung === 'ersetzt' || x.aenderung === 'erneuert').flatMap((x) => bestand.filter((l) => l.id === x.id));

/** Der Sockel an Wänden: seine Fläche, wie viel davon in der Wandfläche steckt (dort kommt keine Fassadendämmung hin), und woraus er besteht. */
export interface Sockel { m2: number; ab: number; lagen: Sockellage[] }

/** … aus den Werten der Rechnung; ohne Lagen (keine neue Dämmung) gibt es keinen. */
const sockelAus = (v: Record<string, unknown>, [m2, ab, lagen]: string[]): Sockel | undefined => { const l = lagen ? (v[lagen] as Sockellage[]) : []; return l.length ? { m2: Number(v[m2!]), ab: Number(v[ab!]), lagen: l } : undefined; };
/** Teilelemente einer Wandfläche: was je m² zu leisten ist (Rückbau und neue Schichten, an der Hülle bestimmt) mal Nettofläche, Gerüst auf
 *  der Bruttofläche, Fensterbänke nach Länge. Ein Rechenweg – für die einzelne Wand und für alle Wände der Hülle zusammen. */
function wandTeile(k: Katalog, element: string, flaeche: number, brutto: number, fb: number, cm: number, vgl: Bauteilvergleich, je: JeM2[], sockel?: Sockel, lb = 0): Teilelement[] {
  if (lb > 0 && cm > 0 && !k.leibung && vgl.bauteil !== 'bleibt') k.luecke?.('Leibungen: Den Baudaten fehlt die Position für die Leibungsdämmung');
  if (vgl.bauteil === 'bleibt') return [];
  return [...je.map((x): Teilelement => ({ element, art: x.art, menge: (x.art === 'daemmung' ? flaeche - (sockel?.ab ?? 0) : flaeche) * x.faktor, einheit: x.preis.einheit, preis: x.preis, ...(x.leit ? { leit: true } : {}) })),
    { element, art: 'geruest' as const, menge: brutto, einheit: 'm2', preis: k.geruest },
    ...(fb > 0 && cm > 0 ? [{ element, art: 'fensterbank' as const, menge: fb, einheit: 'm', preis: k.fensterbank(cm) }] : []),
    ...(lb > 0 && cm > 0 && k.leibung ? [{ element, art: 'leibung' as const, menge: lb, einheit: 'm', preis: k.leibung }] : []),
    ...(sockel?.m2 ? sockel.lagen.flatMap((l) => l.teile.flatMap(([code, faktor]) => { const p = k.preis(code); return p ? [{ element, art: 'sockel' as const, menge: sockel.m2 * faktor, einheit: p.einheit, preis: p }] : []; })) : [])];
}

/** Was für alle Wände einer Hülle gleich ist, wird einmal an der Hülle gerechnet: Aufbau und U-Werte, was je m² zu leisten ist – und die
 *  Summe über alle Wände (`waende`: die der Geschosse, `dachwaende`: Giebel und Drempel). Bauart und Dämmung des Bestands stehen an der
 *  Hülle („<huelle>.<eigenschaft>“) und gelten für alle ihre Wände gemeinsam. `orte`: Geschosse, deren Fassade ein eigenes
 *  Ziel hat – was heute dasteht, ist überall dasselbe, was daraus wird, rechnet jeder Ort für sich. */
export function huelleRegeln(h: string, k: Katalog, waende: string[] = [], dachwaende: string[] = [], orte: { ort: string; waende: string[]; dachwaende: string[]; ungeheizt?: boolean }[] = [], gesagt: { kern?: boolean; /** was an einem Ort selbst gesagt ist – für das übrige gilt das Ziel des Hauses */ amOrt?: (ort: string, eigenschaft: 'daemmung_cm' | 'kerndaemmung') => boolean; luft?: boolean; sockel?: Set<string>; leibung?: Set<string>; /** woraus die neue Dämmung ist, steht als Aussage da */ dstoff?: boolean } = {}): Regel<unknown>[] {
  const hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const summe = (ziel: string, aus: string[], text: string): Regel<unknown> => ({ ziel, aus, rechne: (v) => { let s = 0; for (const n of aus) s += z(v[n]); return s; }, text });
  // Die Wände der Geschosse und die des Dachgeschosses werden getrennt summiert: Giebel und Drempel hängen an der Dachgeometrie – ist
  // die offen, rechnet je Möglichkeit nur ihre Summe neu, nicht die über alle Wände.
  const summen = (o: { ort?: string; waende: string[]; dachwaende: string[] }, ziel: string, eig: string, text: string): Regel<unknown>[] => {
    const von = (ws: string[]) => ws.map((w) => `${w}.${eig}`), n = (e: string) => hn(beiOrt(e, o.ort));
    if (!o.waende.length || !o.dachwaende.length) return [summe(n(ziel), von([...o.waende, ...o.dachwaende]), text)];
    return [summe(n(`${ziel}_geschosse`), von(o.waende), `${text} – Geschosse`), summe(n(`${ziel}_dach`), von(o.dachwaende), `${text} – Dachgeschoss`), summe(n(ziel), [n(`${ziel}_geschosse`), n(`${ziel}_dach`)], text)];
  };
  const eigen = bestandEigenschaften(k.bestand.wand).map(hn), bau = [hn('bauart'), hn('gedaemmt'), hn('daemmung_cm')];
  const u = (lagen: Wandlage[]) => schichtenU(k, 'wand', lagen);
  const lagen = (v: Record<string, unknown>) => v[hn('lagen')] as Wandlage[];
  /** Was aus den Wänden wird, die dasselbe Ziel haben. */
  const jeZiel = (o: { ort?: string; waende: string[]; dachwaende: string[]; ungeheizt?: boolean }): Regel<unknown>[] => { const n = (e: string) => hn(beiOrt(e, o.ort)), kern = o.ort && gesagt.amOrt?.(o.ort, 'kerndaemmung') ? [n('ziel_kerndaemmung')] : gesagt.kern && !(o.ort && o.ungeheizt) ? [hn('ziel_kerndaemmung')] : [], amBoden = [...o.waende, ...o.dachwaende].filter((w) => gesagt.sockel?.has(w)), sockel = amBoden.length ? [n('wand_sockel'), n('wand_sockel_ab'), n('sockel_lagen')] : [], mitLeibung = [...o.waende, ...o.dachwaende].filter((w) => gesagt.leibung?.has(w)), lb = mitLeibung.length ? [n('wand_leibung_m')] : []; return [
    ...(o.ort && gesagt.amOrt && !gesagt.amOrt(o.ort, 'daemmung_cm') ? [{ ziel: n('ziel_daemmung_cm'), aus: [hn('ziel_daemmung_cm')], rechne: (v: Record<string, unknown>) => v[hn('ziel_daemmung_cm')], text: 'Neue Dämmung wie am ganzen Haus' } as Regel<unknown>] : []),
    ...(mitLeibung.length ? [summe(n('wand_leibung_m'), mitLeibung.map((w) => `${w}.${LEIBUNG_M}`), 'Leibungen aller Außenwände')] : []),
    ...(amBoden.length ? [{ ziel: n('sockel_lagen'), aus: [n('ziel_daemmung_cm')], rechne: (v: Record<string, unknown>) => sockelLagen(k, z(v[n('ziel_daemmung_cm')])), text: 'Sockel aus der Bauteilvorlage, die Dämmung passend zur Fassade' } as Regel<unknown>,
      summe(n('wand_sockel'), amBoden.map((w) => `${w}.sockel_m2`), 'Sockelfläche der Wände im Erdgeschoss'), summe(n('wand_sockel_ab'), amBoden.map((w) => `${w}.sockel_ab`), 'davon in der Wandfläche')] : []),
    { ziel: n('lagen_ziel'), aus: [hn('lagen'), bau[0]!, n('ziel_daemmung_cm'), ...kern, ...(gesagt.dstoff ? [hn(ZIEL_DAEMMSTOFF)] : [])], rechne: (v) => wandZiel(k, lagen(v), v[bau[0]!] as Wert, z(v[n('ziel_daemmung_cm')]), kern.some((x) => v[x] === 'ja'), gesagt.dstoff ? String(v[hn(ZIEL_DAEMMSTOFF)]) : undefined),
      text: 'Ziel: der Bestand ohne ein altes WDVS, dazu die Schichten der WDVS-Vorlage aus dem Katalog in der gewählten Stärke' },
    { ziel: n('u_ziel'), aus: [n('lagen_ziel')], rechne: (v) => u(v[n('lagen_ziel')] as Wandlage[]), text: 'U-Wert des Ziel-Aufbaus nach DIN EN ISO 6946' },
    { ziel: n('vergleich'), aus: [hn('lagen'), n('lagen_ziel')], rechne: (v) => vergleicheLagen(lagen(v), v[n('lagen_ziel')] as Wandlage[]), text: 'Unterschied zwischen Bestand und Ziel, Schicht für Schicht: bleibt, neu, ersetzt, entfällt' },
    // Was je m² Wand zu leisten ist, ist für alle Wände der Hülle gleich – es wird einmal bestimmt, die Wände nehmen es mit ihrer Fläche mal.
    // null: nicht rechenbar (eine Position fehlt in den Baudaten, oder keine Rückbau-Variante fasst eine Schicht, die geht)
    { ziel: n('je_m2'), aus: [hn('lagen'), n('vergleich')], rechne: (v): JeM2[] | null => {
      const vgl = v[n('vergleich')] as Bauteilvergleich, bestand = lagen(v);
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
      const neu = vgl.schichten.flatMap((x) => aus(x.leisten, 'daemmung', /dämm/i.test(x.schicht)));
      const alle = [...aus(ab, 'rueckbau', true), ...neu];
      return fehlt ? null : alle;
    }, text: 'je m² Wand: Rückbau der Schichten, die gehen (Rückbau-Vorlage), und die Positionen der neuen Schichten (WDVS-Vorlage), mit ihren Preisen aus den Baudaten' },
    // Alle Wände zusammen: Die Mengen werden einmal summiert, die Positionen je m² einmal angesetzt – so hängt die Rechnung eines Zustands
    // nicht an der Zahl der Wände. Je Wand aufgeteilt (wandRegeln) wird nur, was gezeigt wird: das wahrscheinlichste Gebäude.
    ...(o.waende.length || o.dachwaende.length ? [
      ...summen(o, 'wand_netto', 'flaeche', 'Nettofläche aller Außenwände'), ...summen(o, 'wand_brutto', 'brutto', 'Bruttofläche aller Außenwände'), ...summen(o, 'wand_fensterbank_m', 'fensterbank_m', 'Fensterbänke aller Außenwände'),
      { ziel: n('wand_teile'), aus: [n('wand_netto'), n('wand_brutto'), n('wand_fensterbank_m'), n('ziel_daemmung_cm'), n('vergleich'), n('je_m2'), ...sockel, ...lb],
        rechne: (v): Teilelement[] => wandTeile(k, h, z(v[n('wand_netto')]), z(v[n('wand_brutto')]), z(v[n('wand_fensterbank_m')]), z(v[n('ziel_daemmung_cm')]), v[n('vergleich')] as Bauteilvergleich, v[n('je_m2')] as JeM2[], sockelAus(v, sockel), lb.length ? z(v[lb[0]!]) : 0),
        text: 'Teilelemente aller Außenwände zusammen: was je m² zu leisten ist mal Nettofläche, Gerüst auf der Bruttofläche, Fensterbänke nach Länge' } as Regel<unknown>,
    ] : []),
  ]; };
  const alle: { ort?: string; waende: string[]; dachwaende: string[]; ungeheizt?: boolean }[] = [{ waende, dachwaende }, ...orte], ziele = alle.flatMap(jeZiel), mit = alle.filter((o) => o.waende.length || o.dachwaende.length), je = (e: string) => mit.map((o) => hn(beiOrt(e, o.ort)));
  // über alle Ziele: die Flächen und Teilelemente zusammen, der U-Wert nach Fläche gemittelt – ohne den Giebel am kalten Dachraum, er gehört nicht zur warmen Hülle
  const zusammen: Regel<unknown>[] = [summe(hn('wand_netto_alle'), je('wand_netto'), 'Nettofläche aller Außenwände'),
    { ziel: hn('u_ziel_alle'), aus: [...je('u_ziel'), ...je('wand_netto')], rechne: (v) => { const f = je('wand_netto').map((x, i) => (mit[i]!.ungeheizt ? 0 : z(v[x]))), ganz = f.reduce((s, x) => s + x, 0); return ganz > 0 ? je('u_ziel').reduce((s, x, i) => s + z(v[x]) * f[i]!, 0) / ganz : null; }, text: 'U-Werte danach, nach Fläche gemittelt' },
    { ziel: hn('wand_teile_alle'), aus: je('wand_teile'), rechne: (v) => je('wand_teile').flatMap((x) => v[x] as Teilelement[]), text: 'Teilelemente aller Außenwände' }];
  return [
    { ziel: hn('lagen_ursprung'), aus: [bau[0]!, ...eigen, ...(gesagt.luft ? [hn('luftschicht_cm')] : [])], rechne: (v) => {
      const r = wandUrsprung(k.bestand.wand[String(v[bau[0]!])], (e) => v[hn(e)] as Wert);
      if (typeof r === 'string') { k.luecke?.(`Bauart „${String(v[bau[0]!])}“ – ${r}`); return null; }
      const luft = gesagt.luft ? z(v[hn('luftschicht_cm')]) : 0;   // nachgemessen geht vor dem üblichen Maß
      return luft > 0 ? r.map((l) => (l.hohl ? { ...l, text: `Luftschicht ${komma(luft)} cm`, d: luft / 100 } : l)) : r;
    }, text: 'die Wand, wie sie gebaut wurde: die Schichten der Bauart aus dem Katalog der Bestandsaufbauten, mit Baustoff und Dicke' },
    { ziel: hn('u_amtlich'), aus: [hn('lagen_ursprung')], rechne: (v) => (v[hn('lagen_ursprung')] as Wandlage[]).find((l) => l.uAmtlich != null)?.uAmtlich ?? null, text: 'amtlicher Pauschalwert dieser Wand in ihrer Bauzeit (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand) – zum Vergleich' },
    { ziel: hn('lagen'), aus: [hn('lagen_ursprung'), ...bau], rechne: (v) => wandBestand(v[hn('lagen_ursprung')] as Wandlage[], v[bau[0]!] as Wert, v[bau[1]!] as Wert, z(v[bau[2]!])), text: 'Bestand heute: die Wand wie gebaut, dazu was später gedämmt wurde' },
    { ziel: hn('u_bestand'), aus: [hn('lagen')], rechne: (v) => u(lagen(v)), text: 'U-Wert nach DIN EN ISO 6946 aus den Schichten des Bestands' },
    ...ziele,
    ...(orte.length ? zusammen : []),
  ];
}

/** Die Fläche einer Decke oder des Bodens: wie sie belegt ist (`gemessen`: die Aussage `flaeche_m2`), sonst aus den Hausmaßen. */
export const flaecheRegel = (d: string, gemessen: boolean): Regel<unknown> => (gemessen ? { ziel: `${d}.flaeche`, aus: [`${d}.${FLAECHE}`], rechne: (v) => Number(v[`${d}.${FLAECHE}`]), text: 'Grundfläche des Hauses' }
  : { ziel: `${d}.flaeche`, aus: [`${d}.haus_laenge`, `${d}.haus_breite`], rechne: (v) => Number(v[`${d}.haus_laenge`]) * Number(v[`${d}.haus_breite`]), text: 'Hauslänge × Hausbreite' });

/** Oberste Geschossdecke unter kaltem Dach: welche es ist, sagt der Katalog der Bestandsaufbauten (Holzbalken, Stahlbeton …), gerechnet wird mit ihrem amtlichen
 *  Pauschalwert ohne Dämmung; was darauf liegt oder dazukommt, verbessert ihn (Bekanntmachung vom 8.10.2020, 3.3). Das Ziel ist die Dämmstärke insgesamt. */
function deckeAusKatalog(d: string, h: string, k: Katalog, oben: Bestandsbauart, gemessen: boolean): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x), bau = [hn('oberste_decke'), hn('ogd_gedaemmt'), hn('ogd_daemmung_cm')];
  const lambda = (kennung: string, text: string) => baustoffVon(k, kennung, text)?.lambda;
  return [
    flaecheRegel(d, gemessen),
    { ziel: hn('decke_lagen'), aus: bau, rechne: (v): Wandlage[] | null => {
      const r = wandUrsprung(oben, () => v[bau[0]!] as string); if (typeof r === 'string' || r[0]?.uAmtlich == null) { k.luecke?.(`Oberste Geschossdecke – ${typeof r === 'string' ? r : 'kein Pauschalwert'}`); return null; }
      const cm = v[bau[1]!] === 'ja' ? z(v[bau[2]!]) : 0;   // von oben nach unten
      return [...(cm > 0 ? [{ id: 'daemmung_alt', name: 'Dämmung auf der Decke', text: `vorhandene Dämmung ${komma(cm)} cm`, teile: [], schicht: true, stoff: BAUSTOFF.daemmungAlt, d: cm / 100, art: 'daemmung' as const }] : []), { ...r[0], name: 'Oberste Geschossdecke' }];
    }, text: 'die oberste Geschossdecke im Bestand: Bauart aus dem Katalog der Bestandsaufbauten, dazu eine vorhandene Dämmung' },
    { ziel: hn('ogd_u_bestand'), aus: [hn('decke_lagen')], rechne: (v) => { const l = v[hn('decke_lagen')] as Wandlage[], u0 = l.at(-1)!.uAmtlich!, alt = l.length > 1 ? l[0]! : null, la = alt && lambda(alt.stoff!, alt.text); return !alt ? u0 : la ? mitDaemmung(u0, alt.d! * 100, la) : null; }, text: 'amtlicher Pauschalwert der Decke, mit vorhandener Dämmung (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand, Tabelle 2 und 3.3)' },
    { ziel: hn('decke_weg'), aus: [hn('decke_lagen'), hn('ogd_u_bestand'), hn('ziel_ogd_daemmung_cm')], rechne: (v): Kellerweg | null => {
      // eingebaut wird die kleinste Stärke aus dem Katalog, die deckt, was noch fehlt; ihre Position nennt keine Wärmeleitstufe – angenommen ist Mineralwolle WLS 035
      const l = v[hn('decke_lagen')] as Wandlage[], u = z(v[hn('ogd_u_bestand')]), fehlt = z(v[hn('ziel_ogd_daemmung_cm')]) - (l.length > 1 ? l[0]!.d! * 100 : 0);
      if (fehlt <= 0) return { ziel: l, u, rueckbau: [] };
      const cm = OGD_STAERKEN.find((x) => x >= fehlt) ?? OGD_STAERKEN.at(-1)!, p = k.deckendaemmung?.(cm), la = lambda(BAUSTOFF.mineralwolle, 'neue Dämmung'); if (!p || !la) return null;
      return { ziel: [{ id: 'daemmung', name: 'Dämmung auf der Decke', text: p.kurz, teile: [[p.code, 1]], schicht: true, stoff: BAUSTOFF.mineralwolle, d: cm / 100, art: 'daemmung' }, ...l], u: mitDaemmung(u, cm, la), rueckbau: [] };
    }, text: 'neue Dämmung auf der Decke – was schon liegt, zählt mit und bleibt' },
    { ziel: hn('ogd_u_ziel'), aus: [hn('decke_weg')], rechne: (v) => (v[hn('decke_weg')] as Kellerweg).u, text: 'Pauschalwert der Decke mit der neuen Dämmung' },
    { ziel: n('teile'), aus: [n('flaeche'), hn('decke_weg')], rechne: (v): Teilelement[] => { const cm = ((v[hn('decke_weg')] as Kellerweg).ziel.find((l) => l.id === 'daemmung')?.d ?? 0) * 100, p = cm > 0 ? k.deckendaemmung?.(Math.round(cm)) : null; return p ? [{ element: d, art: 'decke', menge: z(v[n('flaeche')]), einheit: 'm2', preis: p }] : []; }, text: 'Dämmung auf der ganzen Deckenfläche – ohne Gerüst' },
  ];
}

/** Oberste Geschossdecke unter kaltem Dach, solange der Katalog sie nicht führt (Bestandsaufbauten vor Fassung 4). Der Bestand ist als Massivdecke (16 cm Stahlbeton, verputzt) angenommen. Das Ziel ist die
 *  Dämmstärke insgesamt: Was schon liegt, zählt mit – eingebaut wird die kleinste Stärke aus dem Katalog, die den Rest deckt. */
export function deckeRegeln(d: string, h: string, k: Katalog, gemessen = false): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const bau = [hn('ogd_gedaemmt'), hn('ogd_daemmung_cm')];
  // von oben nach unten; die Position „Dämmung oberste Geschossdecke“ nennt keine Wärmeleitstufe – angenommen ist Mineralwolle WLS 035
  const lage = (id: string, text: string, stoff: string, cm: number): Wandlage[] => (cm > 0 ? [{ id, name: text, text, teile: [], schicht: true, stoff, d: cm / 100 }] : []);
  const oben = k.bestand.oben?.decke;
  if (oben) return deckeAusKatalog(d, h, k, oben, gemessen);
  const deckeU = (cmAlt: number, cmNeu: number) => schichtenU(k, 'ogd', [...lage('neu', 'neue Dämmung', BAUSTOFF.mineralwolle, cmNeu), ...lage('alt', 'vorhandene Dämmung', BAUSTOFF.daemmungAlt, cmAlt), ...lage('decke', 'Massivdecke', BAUSTOFF.stahlbeton, 16), ...lage('putz', 'Deckenputz', BAUSTOFF.innenputz, 1.5)]);
  const alt = (v: Record<string, unknown>) => (v[bau[0]!] === 'ja' ? z(v[bau[1]!]) : 0);
  return [
    flaecheRegel(d, gemessen),
    { ziel: hn('ogd_u_bestand'), aus: bau, rechne: (v) => deckeU(alt(v), 0), text: 'U-Wert der Decke gegen den kalten Dachraum (DIN EN ISO 6946)' },
    { ziel: hn('ogd_zusatz_cm'), aus: [...bau, hn('ziel_ogd_daemmung_cm')], rechne: (v) => {
      const fehlt = z(v[hn('ziel_ogd_daemmung_cm')]) - alt(v);
      return fehlt > 0 ? (OGD_STAERKEN.find((cm) => cm >= fehlt) ?? OGD_STAERKEN.at(-1)!) : 0;
    }, text: 'Ziel-Dämmstärke − vorhandene Dämmung, aufgerundet auf die nächste Stärke des Katalogs' },
    { ziel: hn('ogd_u_ziel'), aus: [...bau, hn('ogd_zusatz_cm')], rechne: (v) => deckeU(alt(v), z(v[hn('ogd_zusatz_cm')])), text: 'Bestandsdecke + zusätzliche Dämmung' },
    { ziel: n('teile'), aus: [n('flaeche'), hn('ogd_zusatz_cm')], rechne: (v): Teilelement[] => {
      const cm = z(v[hn('ogd_zusatz_cm')]), p = cm > 0 ? k.deckendaemmung?.(cm) : null;
      return p ? [{ element: d, art: 'decke', menge: z(v[n('flaeche')]), einheit: 'm2', preis: p }] : [];
    }, text: 'Dämmung auf der ganzen Deckenfläche – ohne Gerüst' },
  ];
}

/** `mass`: woraus die Fläche folgt – die Nettofläche (Plan), die Fläche mit Öffnungen (3D-Gebäudemodell des Landes), die Fassade eines Geschosses (Wohngebäude)
 *  oder nichts davon. `abzug`: Einen Teil des Geschosses zeigt ein Plan – hier steht der Rest. `nachbarn`: An den Nachbarhäusern hat eine Giebelwand keine Außenfläche. */
export function wandRegeln(w: string, h: string, k: Katalog, dachwand = false, mass: typeof FLAECHE | typeof BRUTTO | typeof GESCHOSSANTEIL | null = null, nachbarn = false, abzug = false, ort?: string, sockel = false, leibung = false): Regel<unknown>[] {
  const zn = (e: string) => `${h}.${beiOrt(e, ort)}`, n = (e: string) => `${w}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const brutto: Regel<unknown> =
    mass === BRUTTO ? { ziel: n('brutto'), aus: [n(BRUTTO)], rechne: (v) => z(v[n(BRUTTO)]), text: 'freie Wandfläche mit Öffnungen' }
    : mass === FLAECHE ? { ziel: n('brutto'), aus: [n(FLAECHE), n('oeffnungen_m2')], rechne: (v) => z(v[n(FLAECHE)]) + z(v[n('oeffnungen_m2')]), text: 'Fläche aus dem Plan + Öffnungen' }
    : mass === GESCHOSSANTEIL ? { ziel: n('brutto'), aus: [n(GESCHOSSANTEIL), hn(FASSADE)], rechne: (v) => z(v[n(GESCHOSSANTEIL)]) * z(v[hn(FASSADE)]), text: 'Fassade eines Geschosses (nach Wohnfläche und Nachbarhäusern) × Anteil des Geschosses' }
    : dachwand
      ? { ziel: n('brutto'), aus: [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung'), hn('drempel_m'), ...(nachbarn ? [hn(NACHBARN)] : [])], rechne: (v) => {
          const d = dach(String(v[hn('dachform')]) as Dachform, z(v[n('haus_laenge')]), z(v[n('haus_breite')]), z(v[hn('dachneigung')]), z(v[hn('drempel_m')]));
          // ein Nachbarhaus steht am Giebel: Dort sind Giebeldreieck und Drempel keine Außenwand
          const b = z(v[n('haus_breite')]), an = nachbarn ? NACHBARSCHAFT.indexOf(v[hn(NACHBARN)] as Nachbarschaft) : 0;
          return d.giebel + d.drempel - an * b * ((v[hn('dachform')] === 'walm' ? 0 : d.firsthoehe / 2) + z(v[hn('drempel_m')]));
        }, text: 'Giebel über dem Drempel + Drempel ringsum, aus Dachform, Neigung und Drempelhöhe' }
      : { ziel: n('brutto'), aus: [n('laenge'), n('hoehe')], rechne: (v) => z(v[n('laenge')]) * z(v[n('hoehe')]), text: 'Länge × Höhe' };
  return [
    abzug ? { ...brutto, aus: [...brutto.aus, n(IM_PLAN)], rechne: (v) => Math.max(0, z(brutto.rechne(v)) - z(v[n(IM_PLAN)])), text: `${brutto.text} − was der Plan davon zeigt` } : brutto,
    mass === FLAECHE ? { ziel: n('flaeche'), aus: [n(FLAECHE)], rechne: (v) => z(v[n(FLAECHE)]), text: 'Nettofläche aus dem Plan' }
    : { ziel: n('flaeche'), aus: [n('brutto'), n('oeffnungen_m2')], rechne: (v) => Math.max(0, z(v[n('brutto')]) - z(v[n('oeffnungen_m2')])), text: 'Bruttofläche − Öffnungen' },
    ...(sockel ? [
      { ziel: n('sockel_m2'), aus: [n('brutto'), n(GESCHOSSHOEHE), n(SOCKEL_HOEHE), hn(`ziel_${SOCKEL}`)], rechne: (v: Record<string, unknown>) => (v[hn(`ziel_${SOCKEL}`)] === 'nein' || !(z(v[n(GESCHOSSHOEHE)]) > 0) ? 0 : (z(v[n('brutto')]) / z(v[n(GESCHOSSHOEHE)])) * z(v[n(SOCKEL_HOEHE)])), text: 'Länge der Wand (Bruttofläche ÷ Geschosshöhe) × Höhe des Sockels' },
      { ziel: n('sockel_ab'), aus: [n('sockel_m2'), n('flaeche'), n(SOCKEL_LAGE)], rechne: (v: Record<string, unknown>) => (v[n(SOCKEL_LAGE)] === 'in_wand' ? Math.min(z(v[n('sockel_m2')]), z(v[n('flaeche')])) : 0), text: 'Ohne Keller ist der Sockel der unterste Streifen der Wand – dort kommt keine Fassadendämmung hin' }] as Regel<unknown>[] : []),
    { ziel: n('teile'), aus: [n('flaeche'), n('brutto'), n('fensterbank_m'), zn('ziel_daemmung_cm'), zn('vergleich'), zn('je_m2'), ...(sockel ? [n('sockel_m2'), n('sockel_ab'), zn('sockel_lagen')] : []), ...(leibung ? [n(LEIBUNG_M)] : [])],
      rechne: (v): Teilelement[] => wandTeile(k, w, z(v[n('flaeche')]), z(v[n('brutto')]), z(v[n('fensterbank_m')]), z(v[zn('ziel_daemmung_cm')]), v[zn('vergleich')] as Bauteilvergleich, v[zn('je_m2')] as JeM2[], sockelAus(v, sockel ? [n('sockel_m2'), n('sockel_ab'), zn('sockel_lagen')] : []), leibung ? z(v[n(LEIBUNG_M)]) : 0),
      text: 'Teilelemente der Wand: was je m² zu leisten ist (Rückbau und neue Schichten, an der Hülle bestimmt) mal Nettofläche, Gerüst auf der Bruttofläche, Fensterbänke nach Länge' },
  ];
}

/** Die Maßnahme ist der Unterschied zwischen Bestand und Ziel; ihre Arbeitsschritte kommen aus dem Verfahren (Leistungskatalog). */
function massnahme(teile: Teilelement[], k: Katalog): Schritt[] {
  const summe = (art: Teilelement['art']) => teile.filter((t) => t.art === art).reduce((s, t) => s + t.menge, 0);
  const g = summe('geruest'), f = summe('fensterbank'), dk = summe('decke'), l = k.leistungen, so = teile.filter((t) => t.art === 'sockel'), lb = teile.filter((t) => t.art === 'leibung');
  const schritt = (x: Leistung, menge: number): Schritt => ({ name: x.name, menge, tage: menge / x.leistungswert });
  // Rückbau und Dämmung bestehen aus mehreren Positionen: Die Menge des Schritts ist die der Leitposition; die Dauer ist die Summe der
  // Zeitansätze aller Positionen – haben sie keinen, gilt der Leistungswert des Schritts
  const leit = (art: Teilelement['art']) => teile.filter((t) => t.art === art && t.leit).reduce((s, t) => s + t.menge, 0), r = leit('rueckbau'), d = leit('daemmung');
  const ausPositionen = (x: Leistung, art: Teilelement['art']): Schritt => {
    const mitZeit = teile.filter((t) => t.art === art && t.preis.jeTag);
    return { name: x.name, menge: leit(art), tage: mitZeit.length ? mitZeit.reduce((s, t) => s + t.menge / t.preis.jeTag!, 0) : leit(art) / x.leistungswert };
  };
  return [
    ...(d > 0 ? [schritt(l.geruestAuf, g), ...(r > 0 ? [ausPositionen(l.rueckbau, 'rueckbau')] : []), ausPositionen(teile.every((t) => t.art !== 'daemmung' || t.preis.code === KERNDAEMMUNG) ? { ...l.wdvs, name: 'Luftschicht ausblasen', leistungswert: Infinity } : l.wdvs, 'daemmung'), ...(so.length ? [{ name: 'Sockel dämmen und abdichten', menge: so[0]!.menge, tage: so.reduce((s, t) => s + (t.preis.jeTag ? t.menge / t.preis.jeTag : 0), 0) }] : []), ...(lb.length ? [{ name: 'Leibungen dämmen', menge: lb.reduce((s, t) => s + t.menge, 0), tage: lb.reduce((s, t) => s + (t.preis.jeTag ? t.menge / t.preis.jeTag : 0), 0) }] : []), ...(f > 0 ? [schritt(l.fensterbank, f)] : []), schritt(l.geruestAb, g)] : []),
    ...(dk > 0 && l.deckendaemmung ? [schritt(l.deckendaemmung, dk)] : []),
    ...(teile.some((t) => t.art === 'fenster') ? [{ name: 'Fenster tauschen', menge: summe('fenster'), tage: teile.filter((t) => t.art === 'fenster' && t.preis.jeTag).reduce((s, t) => s + t.menge / t.preis.jeTag!, 0) }] : []),
    ...(Object.keys(ANLAGEN) as Anlage[]).flatMap((a): Schritt[] => { const an = teile.filter((t) => t.art === a); return an.length ? [{ name: a === 'heizung' ? 'Heizung tauschen' : `${ANLAGEN[a].name} einbauen`, menge: 1, tage: an.reduce((s, t) => s + (t.preis.jeTag ? t.menge / t.preis.jeTag : 0), 0) }] : []; }),
    // im Neubau ist jeder Teil des Hauses ein Schritt
    ...[...new Set(teile.flatMap((t) => t.schritt ?? []))].map((name): Schritt => ({ name, menge: 1, tage: teile.reduce((s, t) => s + (t.schritt === name && t.preis.jeTag ? t.menge / t.preis.jeTag : 0), 0) })),
    // am Dach und an der Kellerdecke ist jede Position ihr eigener Schritt, in der Reihenfolge des Verfahrens
    ...teile.filter((t) => (t.art === 'dach' || t.art === 'fang' || t.art === 'keller') && t.preis.jeTag).map((t): Schritt => ({ name: t.preis.kurz, menge: t.menge, tage: t.menge / t.preis.jeTag! })),
  ];
}

/** Ein Weg einer Entscheidung: das ganze Haus mit dieser Möglichkeit. `luecken`/`ohnePreis`: was sich auf diesem Weg nicht rechnen ließ. */
/** Die Verteilungen hinter den Spannen – zum Zusammenlegen mehrerer Fälle (faelle.ts). Leer, wo es den Bereich nicht gibt oder sich nichts rechnen lässt. */
/** Wofür das Ergebnis gebraucht wird – daran misst sich, welche Rückfrage am meisten bringt: Kosten, Wärmeverlust der ganzen Hülle, Dauer. */
export type Zweck = 'kosten' | 'waerme' | 'tage';
/** Mögliche Ergebnisse mit ihren Gewichten. `verlust`: Wärmeverlust der Hülle in W/K, U-Wert mal Fläche – am Haus von heute, im Neubau am geplanten. */
export interface Rohwerte { verlust: () => Verteilung; mittel: () => Verteilung; markt: () => Verteilung; von: () => Verteilung; bis: () => Verteilung; tage: () => Verteilung; u: (art: 'wand' | 'decke' | 'dach' | 'fenster' | 'unten', danach: boolean) => Verteilung }
export interface Weg { wert: Wert; roh: Rohwerte; kosten: Band | null; kostenMarkt: Band | null; tage: Band | null; uZiel: Band | null; uDeckeZiel: Band | null; uDachZiel: Band | null; luecken: string[]; ohnePreis: string[] }
export interface Durchstich {
  roh: Rohwerte;
  offen: OffeneEigenschaft[];                // unbekannte Tatsachen des Bestands (mit Häufigkeiten)
  entscheidungen: OffeneEigenschaft[];       // unentschiedene Werte des Ziels – keine Streuung, sondern Wahl
  fehlt: string[];                           // Eingänge ohne jede Aussage
  varianten: number; abgedeckt: number;
  uBestand: Band | null; uZiel: Band | null; uDeckeBestand: Band | null; uDeckeZiel: Band | null; uDachBestand: Band | null; uDachZiel: Band | null; uFensterBestand: Band | null; uFensterZiel: Band | null; /** die untere Grenze: Kellerdecke oder Boden */ uUntenBestand: Band | null; uUntenZiel: Band | null; kosten: Band | null; kostenMarkt: Band | null; kostenVon: Band | null; kostenBis: Band | null; tage: Band | null;
  wahrscheinlichste: WandErgebnis | null;    // das gewichtigste Gebäude, ganz durchgerechnet
  aenderungen: { bauteil: string; /** nur in dieser Wohnung, auf diesem Geschoss */ ort?: string; vergleich: Bauteilvergleich }[];   // was sich am gewichtigsten Gebäude je Bauteil ändert, Schicht für Schicht
  ohnePreis: string[];                       // Positionen, die die Rechnung braucht, die es in den Baudaten aber nicht gibt
  /** Was sich mit dem Katalog nicht rechnen lässt; `anteil`: Gewicht der möglichen Gebäude, die deshalb in der Spanne fehlen */
  luecken: string[]; nichtRechenbar: number;
  lv: { amBauteil: { code: string; kurz: string; einheit: string; menge: number }[]; ohneBauteil: string[]; verbindlich: boolean; schranke: string[] };
  /** Offene Eigenschaften nach Wirkung: `anteil` der Varianz des Ergebnisses, der im Mittel wegfällt, wenn die Eigenschaft bekannt wäre; `folgen`: das mittlere Ergebnis je Antwort */
  rueckfragen: (Rueckfrage & { folgen: { wert: Wert; mittel: number }[]; moeglich: Moeglich[]; quelle: string })[];   // `moeglich`: die Antworten mit ihrer Häufigkeit über alle plausiblen Gebäude
  /** … und dasselbe für einen anderen Zweck – gerechnet, wenn es jemand liest. */
  fragen: (zweck: Zweck) => Durchstich['rueckfragen'];
  /** Amtlicher Pauschalwert der Außenwand des wahrscheinlichsten Gebäudes in seiner Bauzeit – zum Vergleich mit dem gerechneten U-Wert. */
  uAmtlich: number | null;
  /** Die Wege einer Entscheidung (Ziel-Wert) nebeneinander: je Möglichkeit Kosten, Dauer und U-Werte danach – gerechnet wird nur der Bereich, an dem sie hängt. */
  wege: (name: string, werte: Wert[]) => Weg[];
  /** Neubau: die Hülle, wie sie gezeigt wird (`an`: die eines Anbaus) – mit `anders` so, wie sie mit einer anderen Antwort auf eine offene Entscheidung wäre */
  neuhuelle: (an: string | null, anders?: { name: string; wert: Wert }) => Huellteil[];
  /** Das wahrscheinlichste Gebäude als Bauteile – die Vorlage für das, was im Gebäudemodell steht (module/gebaeudewissen/generator.ts). */
  bauteile: Bauteilbild[];
  bestand: { wand: Bestandswissen | null; fenster: Bestandswissen | null; dach: Bestandswissen | null; decke: Bestandswissen | null; unten: Bestandswissen | null } & Record<Anlage, Bestandswissen | null>;   // was Außenwand, Fenster, Dach, Kellerdecke und die Anlagen heute sein können, solange Angaben offen sind
  herkunft: (ziel: string) => { aussagen: string[]; weg: { ziel: string; text: string; aus: string[] }[] };
  folgen: (aussage: string) => string[];
}

type Bereichsart = 'wand' | 'decke' | 'dach' | 'fenster' | 'unten' | 'neu' | Anlage;
const jeAnlage = <T>(wert: (a: Anlage) => T): Record<Anlage, T> => Object.fromEntries((Object.keys(ANLAGEN) as Anlage[]).map((a) => [a, wert(a)])) as Record<Anlage, T>;
/** Ein plausibler Zustand eines Bereichs, durchgerechnet. Die Teilelemente und der Schichtvergleich stehen nur am gewichtigsten Zustand –
 *  nur er wird als Gebäude gezeigt; für die Spannen zählen Kosten, Dauer, Fläche und U-Werte. */
type Teil = { teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; tage: number; flaeche: number; /** davon an einem unbeheizten Raum: ohne Wärmeverlust */ ungeheizt?: number; uBestand: number | null; uZiel: number | null; vergleich?: Bauteilvergleich; uAmtlich?: number; lagen?: Wandlage[] /* Außenwände: der Bestand Schicht für Schicht */;
  /** nur am gewichtigsten Zustand (Wände, Fenster, Dach): die Schichten heute und danach, was davon zurückgebaut wird, und die Flächen je Wand */
  /** Neubau: der Teil des Hauses und was der Weg an ihm baut */ neu?: { element: string; stuecke: Neubaustueck[] };
  bild?: { lagen: Wandlage[]; ziel: Wandlage[]; rueckbau: Rueckbauschicht[]; waende: Wandbild[] };
  /** … und wo ein eigenes Ziel gilt, was sich dort ändert */ orte?: { name: string; vergleich: Bauteilvergleich }[] };
/** Eine Wand, ein Fenster im Bild – mit eigenem Ziel, wo es nicht das des ganzen Hauses ist. `los`: was gleich behandelt wird. */
interface Wandbild { element: string; flaeche: number; brutto: number; los?: string; ziel?: Wandlage[]; rueckbau?: Rueckbauschicht[]; uZiel?: number | null; sockel?: Sockel }
/** Rückbau einer Schicht des Bestands: welche Schicht, mit welcher Variante der Rückbau-Vorlage, und die Positionen je m² Bauteil. */
export interface Rueckbauschicht { lage: string; text: string; variante: string; teile: Position[] }
/** Was die Außenwand oder die Fenster heute sein können, solange Angaben offen sind: die möglichen Aufbauten mit ihrer Wahrscheinlichkeit – der
 *  gezeigte (aus dem gewichtigsten Gebäude) zuerst –, die Spannen der Wandstärke in cm und des U-Werts und der schwächste Beleg der Aussagen, aus denen der gezeigte folgt
 *  (`belegZiel`: dazu die Entscheidung über das Ziel – für den geplanten Aufbau, der den Bestand mit enthält). */
/** Was eine einzelne Schicht des gezeigten Aufbaus noch sein kann, und wie dick – nur, wo es offen ist. */
/** Diese Schicht gibt es in einem anderen möglichen Aufbau nicht. */
export const OHNE_SCHICHT = 'keine solche Schicht';
export interface Schichtwissen { moeglich: { text: string; gewicht: number }[]; dicke: Band | null }
export interface Bestandswissen { moeglich: { text: string; gewicht: number }[]; dicke: Band | null; u: Band | null; /** nach der Kennung der Schicht */ schichten?: Record<string, Schichtwissen>; beleg: string | null; belegZiel: string | null; /** woraus der gezeigte folgt */ aus: Eingang[]; /** … und der geplante: dazu die Entscheidung */ ausZiel: Eingang[]; /** … und wo ein eigenes Ziel gilt, nach der Kennung des Geschosses oder der Wohnung */ orte?: Record<string, { belegZiel: string | null; ausZiel: Eingang[] }> }
export interface Eingang { eigenschaft: string; wert: Wert; beleg: string | null }
/** Ein Bauteil des wahrscheinlichsten Gebäudes, wie es ins Gebäudemodell geschrieben wird: Fläche, die Schichten heute und danach (soweit die
 *  Rechnung den Aufbau Schicht für Schicht führt – bei Außenwänden und Fenstern), der Rückbau und alles, was an ihm zu leisten ist. */
export interface Bauteilbild { element: string; art: Element['art']; name: string; flaeche: number; brutto?: number; uBestand: number | null; uZiel: number | null;
  /** Außenwand und Fenster: das Geschoss oder die Wohnung mit einem eigenen Ziel – und was gleich behandelt wird (leer: wie am ganzen Haus) */
  ort?: Zielort; los?: string;
  /** beim Dach: der gewählte Weg (von innen, von außen, keine) – und ob es heute kalt ist (das Dachgeschoss wird ausgebaut) */
  verfahren?: Wert; kalt?: boolean; /** Außenwand an einem unbeheizten Raum */ ungeheizt?: boolean;
  /** Neubau: was der gezeigte Weg baut, welche Wege noch offen sind (keiner: entschieden, oder es gibt nur einen) und der Beleg der Aussage dazu */
  neu?: { stuecke: Neubaustueck[]; offen: string[]; beleg: string | null; stufe?: Stufe };
  bestand?: Wandlage[]; ziel?: Wandlage[]; rueckbau?: Rueckbauschicht[]; /** Außenwand im Erdgeschoss: der Sockel, der mit der neuen Dämmung kommt */ sockel?: Sockel; teile: Teilelement[] }
interface Gerechnet { zustaende: { v: Variante; t: Teil }[]; abgedeckt: number; ohne: number; ohnePreis: string[]; luecken: string[] }
/** Merkt sich zwischen zwei Aufrufen des Durchstichs, was je Bereich (Außenwände, oberste Decke, Dach) gerechnet wurde. Ein Bereich wird nur
 *  neu gerechnet, wenn sich etwas geändert hat, woran er hängt: seine Elemente, die festen Werte und Entscheidungen, seine offenen
 *  Eigenschaften mit ihren Möglichkeiten – oder der Katalog. Eine Antwort zum Dach rechnet so nur das Dach neu (Grenze: 50 ms je Klick). */
export interface Merker { katalog?: Katalog; bereiche: Map<string, { art: Bereichsart; r: Gerechnet }>; gerechnet: Record<Bereichsart, number> /* wie oft ein Bereich wirklich durchgerechnet wurde */ }
export const merker = (): Merker => ({ bereiche: new Map(), gerechnet: { wand: 0, decke: 0, dach: 0, fenster: 0, unten: 0, neu: 0, ...jeAnlage(() => 0) } });
/** Wie viele Stände je Bereich gemerkt bleiben: der jetzige und ein paar davor (Rückgängig, Hin und Her zwischen zwei Antworten); beim Dach
 *  dazu die Wege, die nebeneinander verglichen werden. */
const GEMERKT: Record<Bereichsart, number> = { wand: 4, decke: 4, dach: 9, fenster: 4, unten: 4, neu: 80, ...jeAnlage(() => 4) };

/** Alles zusammen: Geltung je Eigenschaft bestimmen, offene Eigenschaften sammeln, die plausiblen Gebäude durchrechnen. */
export function durchstich(elemente: Element[], aussagen: Aussage[], k: Katalog, wahl: Record<string, Wert> = {}, zweck: Zweck = 'kosten', grenze = 64, merk?: Merker): Durchstich {
  // ein anderer Katalog bringt eigene Preise mit – ein neuer Befund nicht: Er steht im Schlüssel der Bereiche, die er betrifft
  if (merk && merk.katalog?.preis !== k.preis) { merk.katalog = k; merk.bereiche.clear(); }
  // was an Positionen gebraucht wird und in den Baudaten fehlt, wird mitgeschrieben – dann lässt sich sagen, woran die Rechnung hängt.
  // Gesammelt wird je Bereich: Was ein gemerkter Bereich gemeldet hat, gehört auch dann zum Ergebnis, wenn er nicht neu gerechnet wird.
  const allgemein = { ohnePreis: new Set<string>(), luecken: new Set<string>() }, nachNummer = k.preis;
  let sammler = allgemein;
  k = { ...k, preis: (code) => { const p = nachNummer(code); if (!p) sammler.ohnePreis.add(code); return p; }, luecke: (text) => { sammler.luecken.add(text); } };
  const huelle = elemente.find((e) => e.art === 'huelle')!, waende = elemente.filter((e) => e.art === 'aussenwand' || e.art === 'dachwand'), decken = elemente.filter((e) => e.art === 'decke_oben'), daecher = elemente.filter((e) => e.art === 'dach'), unten = elemente.filter((e) => e.art === 'kellerdecke' || e.art === 'boden').slice(0, 1), kellerdecke = unten.some((e) => e.art === 'kellerdecke'), anlagen = elemente.filter((e): e is Element & { art: Anlage } => istAnlage(e.art)), neue = elemente.filter((e): e is Element & { neu: Neuelement } => !!e.neu);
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
  for (const e of [...wandBestandEig, ...fensterEig, ...(decken.length ? [...EIGEN_OGD, ...(k.bestand.oben ? ['oberste_decke'] : [])] : []), ...(daecher.some((d) => !d.kalt) ? [...EIGEN_STEILDACH, ...(k.bestand.oben ? ['dachaufbau'] : [])] : []), ...(kellerdecke ? EIGEN_KELLER : []), ...anlagen.map((e) => e.art)])
    nimm(huelle.id, e, 'bestand', `${huelle.id}.${e}`);
  // das Ziel des ganzen Hauses – und das der Geschosse und Wohnungen, für die etwas Eigenes gesagt ist
  const orteVon = (l: Element[]) => [...new Map(l.flatMap((e) => (e.ort ? [[e.ort.id, e.ort] as const] : []))).values()], wandorte = orteVon(waende), fensterorte = orteVon(fenster);
  if (waende.length) nimm(huelle.id, 'daemmung_cm', 'ziel', `${huelle.id}.ziel_daemmung_cm`);
  if (fenster.length) nimm(huelle.id, 'fenster', 'ziel', `${huelle.id}.ziel_fenster`);
  const hat = (id: string, e: string) => jeEigenschaft.has(`${id}\u0000${e}`);
  // in feuchtes Mauerwerk wird nicht eingeblasen
  const nass = geltung(jeEigenschaft.get(`${huelle.id}\u0000schalen_trocken`) ?? [], huelle.id, 'schalen_trocken', 'bestand').gilt?.wert === 'nein';
  const kern = waende.length > 0 && !nass && hat(huelle.id, 'kerndaemmung'), luft = waende.length > 0 && hat(huelle.id, 'luftschicht_cm');
  const leibungen = new Set(waende.filter((w) => hat(w.id, LEIBUNG_M)).map((w) => w.id));
  const sockelwaende = new Set(waende.filter((w) => hat(w.id, SOCKEL_HOEHE)).map((w) => w.id));
  const datenblatt = { heute: fenster.length > 0 && hat(huelle.id, 'fenster_uw'), neu: fenster.length > 0 && hat(huelle.id, 'fenster_uw_neu') };
  if (datenblatt.heute) nimm(huelle.id, 'fenster_uw', 'bestand', `${huelle.id}.fenster_uw`);
  if (datenblatt.neu) nimm(huelle.id, 'fenster_uw_neu', 'ziel', `${huelle.id}.fenster_uw_neu`);
  if (kern) nimm(huelle.id, 'kerndaemmung', 'ziel', `${huelle.id}.ziel_kerndaemmung`);
  const dstoff = waende.length > 0 && hat(huelle.id, DAEMMSTOFF);
  if (dstoff) nimm(huelle.id, DAEMMSTOFF, 'ziel', `${huelle.id}.${ZIEL_DAEMMSTOFF}`);
  const amOrt = (ort: string, e: 'daemmung_cm' | 'kerndaemmung') => hat(ortElement(ort), e) && !(e === 'kerndaemmung' && nass);
  if (sockelwaende.size) nimm(huelle.id, SOCKEL, 'ziel', `${huelle.id}.ziel_${SOCKEL}`);
  if (luft) nimm(huelle.id, 'luftschicht_cm', 'bestand', `${huelle.id}.luftschicht_cm`);
  for (const o of wandorte) for (const e of ['daemmung_cm', 'kerndaemmung'] as const) if (amOrt(o.id, e)) nimm(ortElement(o.id), e, 'ziel', `${huelle.id}.${beiOrt(`ziel_${e}`, o.id)}`);
  for (const o of fensterorte) nimm(ortElement(o.id), 'fenster', 'ziel', `${huelle.id}.${beiOrt('ziel_fenster', o.id)}`);
  if (decken.length) nimm(huelle.id, 'ogd_daemmung_cm', 'ziel', `${huelle.id}.ziel_ogd_daemmung_cm`);
  if (kellerdecke) nimm(huelle.id, 'kellerdecke_daemmung', 'ziel', `${huelle.id}.ziel_kellerdecke_daemmung`);
  for (const e of anlagen) { for (const x of [e.art, `${e.art}_leistung`]) nimm(huelle.id, x, 'ziel', `${huelle.id}.ziel_${x}`); nimm(e.id, 'einheiten', 'bestand', `${e.id}.einheiten`); }
  // Neubau: wie jeder Teil gebaut wird
  for (const e of neue) nimm(huelle.id, neuEigenschaft(e.neu.teil.teil), 'ziel', neuName(huelle.id, e.neu.teil.teil));
  // Teile der Hülle, deren Fläche belegt ist (Plan, 3D-Gebäudemodell des Landes) – die Giebelwand braucht dann weder Dachform noch Drempel
  const gemessen = (id: string) => hat(id, FLAECHE), wandMass = (id: string) => (gemessen(id) ? FLAECHE : hat(id, BRUTTO) ? BRUTTO : hat(id, GESCHOSSANTEIL) ? GESCHOSSANTEIL : null);
  for (const d of [...decken, ...unten]) for (const e of gemessen(d.id) ? [FLAECHE] : EIGEN_DECKE) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  // Fenster einer Wohnung: die aus dem Plan mit ihrer Fläche, sonst ihr Anteil an denen des Geschosses
  for (const f of fenster) for (const e of [FLAECHE, WOHNUNGSANTEIL]) if (hat(f.id, e)) nimm(f.id, e, 'bestand', `${f.id}.${e}`);
  const dachwand = waende.some((w) => w.art === 'dachwand' && !wandMass(w.id));
  // die Nachbarhäuser und die Fassade, wo Wände daraus folgen (Wohngebäude)
  const nachbarn = hat(huelle.id, NACHBARN), ausFassade = waende.some((w) => wandMass(w.id) === GESCHOSSANTEIL);
  if (nachbarn && (ausFassade || dachwand)) nimm(huelle.id, NACHBARN, 'bestand', `${huelle.id}.${NACHBARN}`);
  if (ausFassade) nimm(huelle.id, FASSADE, 'bestand', `${huelle.id}.${FASSADE}`);
  // die Dachform für die Trauflänge, die Neigung für eine geschätzte Dachfläche, der Drempel für eine geschätzte Giebelwand
  const dachBraucht = (e: string) => e === 'dachform' || (e === 'dachneigung' && daecher.some((d) => !gemessen(d.id)));
  for (const e of EIGEN_DACH) if (dachwand || (daecher.length && dachBraucht(e))) nimm(huelle.id, e, 'bestand', `${huelle.id}.${e}`);
  if (daecher.length) nimm(huelle.id, 'dach_verfahren', 'ziel', `${huelle.id}.ziel_dach_verfahren`);
  for (const d of daecher) for (const e of [...(gemessen(d.id) ? [FLAECHE] : []), ...(hat(d.id, GEDECKT) ? [GEDECKT] : []), ...EIGEN_DECKE]) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  for (const w of waende) for (const e of { [FLAECHE]: EIGEN_PLANWAND, [BRUTTO]: EIGEN_BRUTTOWAND, [GESCHOSSANTEIL]: EIGEN_FASSADE, '': w.art === 'dachwand' ? EIGEN_DACHWAND : EIGEN_WAND }[wandMass(w.id) ?? '']!.concat(hat(w.id, IM_PLAN) ? [IM_PLAN] : [], sockelwaende.has(w.id) ? [GESCHOSSHOEHE, SOCKEL_HOEHE, SOCKEL_LAGE] : [], leibungen.has(w.id) ? [LEIBUNG_M] : [])) nimm(w.id, e, 'bestand', `${w.id}.${e}`);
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

  const waendeBei = (ort?: string) => { const l = waende.filter((w) => w.ort?.id === ort); return { waende: l.filter((w) => w.art !== 'dachwand').map((w) => w.id), dachwaende: l.filter((w) => w.art === 'dachwand').map((w) => w.id) }; }, haus = waendeBei();
  /** Welche Fenster gleich behandelt werden: dasselbe Ziel, und an der Wand dahinter dasselbe (ein WDVS bringt die Fensterbänke mit). */
  const fensterlos = fenster.map((f): Fensterlos => ({ id: f.id, an: f.an!, ort: f.ort?.id, wandort: waende.find((w) => w.id === f.an)?.ort?.id, flaeche: hat(f.id, FLAECHE) ? FLAECHE : hat(f.id, WOHNUNGSANTEIL) ? WOHNUNGSANTEIL : null }));
  const netz = new Netz<unknown>([...(waende.length ? huelleRegeln(huelle.id, k, haus.waende, haus.dachwaende, wandorte.map((o) => ({ ort: o.id, ...waendeBei(o.id), ungeheizt: waende.filter((w) => w.ort?.id === o.id).every((w) => w.ungeheizt) })), { kern, amOrt, luft, sockel: sockelwaende, leibung: leibungen, dstoff }) : []), ...waende.flatMap((w) => wandRegeln(w.id, huelle.id, k, w.art === 'dachwand', wandMass(w.id), nachbarn, hat(w.id, IM_PLAN), w.ort?.id, sockelwaende.has(w.id), leibungen.has(w.id))),
    ...(fenster.length ? fensterRegeln(huelle.id, k, fensterlos, datenblatt) : []), ...decken.slice(0, 1).flatMap((d) => deckeRegeln(d.id, huelle.id, k, gemessen(d.id))), ...daecher.slice(0, 1).flatMap((d) => dachRegeln(d.id, huelle.id, k, gemessen(d.id), d.kalt, hat(d.id, GEDECKT))), ...unten.flatMap((e) => untenRegeln(e, huelle.id, k, gemessen(e.id))), ...anlagen.flatMap((e) => anlagenRegeln(e, huelle.id, k)), ...neue.flatMap((e) => neuRegeln(e.id, e.neu, huelle.id, k))]);
  for (const [n, w] of Object.entries(fest)) netz.setze(n, w);
  // Offene Entscheidungen streuen nicht: gerechnet wird mit der ersten Möglichkeit, bis gewählt ist (die Wahl kommt über `wahl`)
  for (const e of entscheidungen) netz.setze(e.name, e.moeglich[0]!.wert);

  // Was nichts miteinander zu tun hat, wird getrennt gerechnet: Außenwände, oberste Decke und Dach hängen an verschiedenen offenen
  // Eigenschaften. Je Gruppe werden ihre plausiblen Zustände einzeln durchgerechnet; die Summen (Kosten, Dauer) entstehen danach als
  // Summe unabhängiger Größen (Faltung) – so wächst die Rechnung mit der Summe, nicht mit dem Produkt der Möglichkeiten.
  const kostenVon = (teile: Teilelement[]) => { const summe = (was: 'von' | 'mittel' | 'bis') => teile.reduce((s, t) => s + t.menge * t.preis[was], 0); return { von: summe('von'), mittel: summe('mittel'), bis: summe('bis') }; };
  // je Bereich: seine U-Werte, seine Fläche und seine Teilelemente – bei den Wänden die Summen an der Hülle
  const bereiche: { art: Bereichsart; elemente: Element[]; u: [string | null, string | null] /* heute (null: heute keine Grenze) und danach; eine Anlage hat keinen */; flaeche: string; teile: string }[] = [
    ...(waende.length ? [{ art: 'wand' as const, elemente: waende, u: [`${huelle.id}.u_bestand`, `${huelle.id}.u_ziel${wandorte.length ? '_alle' : ''}`] as [string, string], flaeche: `${huelle.id}.wand_netto${wandorte.length ? '_alle' : ''}`, teile: `${huelle.id}.wand_teile${wandorte.length ? '_alle' : ''}` }] : []),
    ...decken.slice(0, 1).map((d) => ({ art: 'decke' as const, elemente: [d], u: [`${huelle.id}.ogd_u_bestand`, `${huelle.id}.ogd_u_ziel`] as [string, string], flaeche: `${d.id}.flaeche`, teile: `${d.id}.teile` })),
    ...daecher.slice(0, 1).map((d) => ({ art: 'dach' as const, elemente: [d], u: [d.kalt ? null : `${huelle.id}.dach_u_bestand`, `${huelle.id}.dach_u_ziel`] as [string | null, string], flaeche: `${d.id}.flaeche`, teile: `${d.id}.teile` })),
    ...(fenster.length ? [{ art: 'fenster' as const, elemente: fenster, u: [`${huelle.id}.fenster_u_bestand`, `${huelle.id}.fenster_u_ziel${fensterorte.length ? '_alle' : ''}`] as [string, string], flaeche: `${huelle.id}.fenster_m2`, teile: `${huelle.id}.fenster_teile` }] : []),
    ...unten.map((e) => ({ art: 'unten' as const, elemente: [e], u: [`${huelle.id}.unten_u_bestand`, `${huelle.id}.unten_u_ziel`] as [string, string], flaeche: `${e.id}.flaeche`, teile: `${e.id}.teile` })),
    ...anlagen.map((e) => ({ art: e.art, elemente: [e], u: [null, null] as [null, null], flaeche: `${e.id}.anzahl`, teile: `${e.id}.teile` })),
    ...neue.map((e) => ({ art: 'neu' as const, elemente: [e], u: [null, null] as [null, null], flaeche: `${e.id}.anzahl`, teile: `${e.id}.teile` })),
  ];
  const offenNamen = new Set(offen.map((o) => o.name));
  const rechneBereich = (bereich: (typeof bereiche)[number]): Teil | null => {
    const ub = bereich.u[0] === null ? null : netz.lies(bereich.u[0]), uz = bereich.u[1] === null ? null : netz.lies(bereich.u[1]), flaeche = netz.lies(bereich.flaeche), t = netz.lies(bereich.teile);
    if ((typeof ub !== 'number' && bereich.u[0] !== null) || (typeof uz !== 'number' && bereich.u[1] !== null) || typeof flaeche !== 'number' || !Array.isArray(t)) return null;
    const teile = t as Teilelement[];
    const lagen = bereich.art === 'neu' ? undefined : (netz.lies(`${huelle.id}.${bereich.art === 'wand' ? 'lagen' : `${bereich.art}_lagen`}`) as Wandlage[] | undefined);
    // was davon an einem unbeheizten Raum steht, verliert keine Wärme
    const ungeheizt = bereich.art === 'wand' ? bereich.elemente.filter((e) => e.ungeheizt).reduce((m, e) => m + (Number(netz.lies(`${e.id}.flaeche`)) || 0), 0) : 0;
    return { teile, kosten: kostenVon(teile), tage: massnahme(teile, k).reduce((s, x) => s + x.tage, 0), flaeche, ...(ungeheizt ? { ungeheizt } : {}), uBestand: ub as number | null, uZiel: uz as number | null, ...(lagen ? { lagen } : {}), ...(bereich.art === 'neu' ? { neu: { element: bereich.elemente[0]!.id, stuecke: netz.lies(`${bereich.elemente[0]!.id}.weg`) as Neubaustueck[] } } : {}) };
  };
  /** Wände oder Fenster mit dem, was aus ihnen wird: vorn das Ziel des ganzen Hauses, daneben die Orte mit einem eigenen. */
  const zeigen = (t: Teil, lagen: Wandlage[], je: { el: Element; vergleich?: Bauteilvergleich; bild: Wandbild }[]): void => {
    const erst = je.find((x) => !x.el.ort) ?? je[0]; if (!erst) return;
    const vergleich = (x: (typeof je)[number]) => x.vergleich ?? vergleicheLagen(lagen, x.bild.ziel!), orte = new Map(je.flatMap((x) => (x.el.ort && x !== erst ? [[x.el.ort.id, x] as const] : [])));
    t.vergleich = vergleich(erst); t.bild = { lagen, ziel: erst.bild.ziel!, rueckbau: erst.bild.rueckbau!, waende: je.map((x) => x.bild) };
    if (orte.size || erst.el.ort) t.orte = [...(erst.el.ort ? [{ name: erst.el.ort.name, vergleich: t.vergleich }] : []), ...[...orte.values()].map((x) => ({ name: x.el.ort!.name, vergleich: vergleich(x) }))];
  };
  /** Was nur am gewichtigsten Zustand gezeigt wird: bei den Wänden die Teilelemente je Wand, der Schichtvergleich und der amtliche Pauschalwert. */
  const einzeln = (bereich: (typeof bereiche)[number], v: Variante, eigen: OffeneEigenschaft[], t: Teil): void => {
    if (bereich.art === 'neu') return;
    for (const o of eigen) netz.setze(o.name, v.werte[o.name]);
    if (bereich.art === 'decke' || bereich.art === 'unten' || istAnlage(bereich.art)) {
      const lagen = netz.lies(`${huelle.id}.${bereich.art}_lagen`) as Wandlage[] | undefined, w = netz.lies(`${huelle.id}.${bereich.art}_weg`) as Kellerweg | Heizweg | undefined;
      if (!lagen || !w) return;
      const echt = (l: Wandlage[]) => l.filter((x) => !x.keine);   // „keine Anlage“ ist nichts, was ersetzt würde
      t.vergleich = vergleicheLagen(echt(lagen), echt(w.ziel), { seite: bereich.art === 'decke' ? 'aussen' : 'innen' });
      t.bild = { lagen, ziel: w.ziel, rueckbau: w.rueckbau, waende: bereich.elemente.map((e) => ({ element: e.id, flaeche: t.flaeche, brutto: t.flaeche })) };
      return;
    }
    if (bereich.art === 'dach') {
      const lagen = netz.lies(`${huelle.id}.dach_lagen`) as Wandlage[] | undefined, w = netz.lies(`${huelle.id}.dach_weg`) as Dachweg | undefined;
      if (!lagen || !w) return;
      t.vergleich = vergleicheLagen(lagen, w.ziel, { seite: w.seite });
      t.bild = { lagen, ziel: w.ziel, rueckbau: w.rueckbau.map((r) => ({ ...r, variante: '' })), waende: bereich.elemente.map((e) => ({ element: e.id, flaeche: t.flaeche, brutto: Number(netz.lies(`${e.id}.gedeckt`)) })) };
      return;
    }
    if (bereich.art === 'fenster') {
      const lagen = netz.lies(`${huelle.id}.fenster_lagen`) as Wandlage[] | undefined; if (!lagen) return;
      const je = bereich.elemente.map((el) => { const l = fensterlos.find((x) => x.id === el.id)!, tausch = netz.lies(`${huelle.id}.${tauschName(l)}`) as Fenstertausch | 'bleibt' | undefined, neu = !tausch || tausch === 'bleibt' ? null : tausch, f = Number(netz.lies(`${el.id}.flaeche`)), u = netz.lies(`${huelle.id}.${beiOrt('fenster_u_ziel', l.ort)}`);
        return { el, bild: { element: el.id, flaeche: f, brutto: f, los: tauschName(l).slice('fenster_tausch'.length), ziel: neu?.neu ?? lagen, uZiel: typeof u === 'number' ? u : null, rueckbau: neu ? [{ lage: lagen[0]!.id, text: lagen[0]!.text, variante: neu.ausbau.variante, teile: neu.ausbau.teile }] : [] } satisfies Wandbild }; });
      zeigen(t, lagen, je);
      return;
    }
    t.teile = bereich.elemente.flatMap((e) => (netz.lies(`${e.id}.teile`) as Teilelement[] | undefined) ?? []);
    const amtlich = netz.lies(`${huelle.id}.u_amtlich`), lagen = netz.lies(`${huelle.id}.lagen`) as Wandlage[] | undefined;
    if (typeof amtlich === 'number') t.uAmtlich = amtlich;
    if (!lagen) return;
    const je = bereich.elemente.flatMap((el) => { const n = (e: string) => netz.lies(`${huelle.id}.${beiOrt(e, el.ort?.id)}`), vergleich = n('vergleich') as Bauteilvergleich | undefined, ziel = n('lagen_ziel') as Wandlage[] | undefined, u = n('u_ziel');
      return vergleich && ziel ? [{ el, vergleich, bild: { element: el.id, flaeche: Number(netz.lies(`${el.id}.flaeche`)), brutto: Number(netz.lies(`${el.id}.brutto`)), los: el.ort ? `@${el.ort.id}` : '', ziel, uZiel: typeof u === 'number' ? u : null, ...(sockelwaende.has(el.id) && Number(netz.lies(`${el.id}.sockel_m2`)) > 0 && (n('sockel_lagen') as Sockellage[]).length ? { sockel: { m2: Number(netz.lies(`${el.id}.sockel_m2`)), ab: Number(netz.lies(`${el.id}.sockel_ab`)), lagen: n('sockel_lagen') as Sockellage[] } } : {}),
        rueckbau: (vergleich.bauteil === 'bleibt' ? [] : rueckbauWand(k, lagenDieGehen(vergleich, lagen)) ?? []).map((x) => ({ lage: x.lage.id, text: x.lage.text, variante: x.variante, teile: x.teile })) } satisfies Wandbild }] : []; });
    zeigen(t, lagen, je);
  };
  // was im Netz feststeht: die festgestellten Werte und – bis gewählt ist – die erste Möglichkeit jeder offenen Entscheidung
  const gesetzt = new Map<string, Wert>(Object.entries(fest));
  for (const e of entscheidungen) gesetzt.set(e.name, e.moeglich[0]!.wert);
  type Gruppe = { bereich: (typeof bereiche)[number]; eigen: OffeneEigenschaft[]; blaetter: Set<string> } & Gerechnet;
  // die offenen Eigenschaften je Bereich: alles, woran seine Ausgaben hängen
  const rechneGruppe = (bereich: (typeof bereiche)[number]): Gruppe => {
    const blaetter = new Set<string>();
    for (const ziel of [...bereich.u.filter((x) => x !== null), bereich.flaeche, bereich.teile]) for (const n of netz.herkunft(ziel).aussagen) blaetter.add(n);
    const eigen = offen.filter((o) => blaetter.has(o.name));
    // woran die Möglichkeiten einer Eigenschaft hängen, gehört dazu – auch wenn das Ergebnis nicht unmittelbar daran hängt
    for (let i = 0; i < eigen.length; i++) for (const n of eigen[i]!.nach?.von ?? []) { const p = offen.find((o) => o.name === n); if (p && !eigen.includes(p)) eigen.push(p); }
    // Gemerkt? Der Schlüssel nennt alles, woran das Ergebnis des Bereichs hängt: seine Elemente, jeden festen Wert, auf den seine Ausgaben
    // zurückgehen, seine offenen Eigenschaften mit ihren Möglichkeiten (und die festen Bezüge, an denen diese hängen) und die Grenze.
    const schluessel = merk ? JSON.stringify([bereich.art, k.befunde?.[bereich.art as Befundteil] ?? null, grenze, huelle.id, bereich.elemente.map((e) => [e.id, e.art, !!e.kalt, !!e.ungeheizt, e.neu?.schluessel ?? '', e.ort ?? null, e.an ?? '']),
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
  /** Erst rechnen, wenn es jemand liest – und dann nur einmal: Wer zwei Wege vergleicht, braucht nicht jede Spanne. */
  const spaet = <T>(f: () => T): (() => T) => { let da = false, w: T | undefined; return () => { if (!da) { w = f(); da = true; } return w as T; }; };
  /** Die Hülle des Neubaus (oder des Anbaus `an`), wie sie gezeigt wird – oder so, wie sie mit einem anderen Weg wäre (`anders`: der Name einer Entscheidung und ihr Wert). */
  const neueHuelle = (an: string | null, anders?: (g: Gruppe) => Teil | undefined): Huellteil[] => neuhuelle(k, gruppen.flatMap((g) => (g.bereich.art === 'neu' && anbauLesen(g.bereich.elemente[0]!.id).teil === an ? (anders?.(g) ?? g.zustaende[0]?.t)?.neu?.stuecke ?? [] : [])));
  // Wärmeverlust im Neubau: Dach und Boden bestehen aus mehreren Teilen, deshalb gehört er keinem allein. Ein Weg zählt mit dem, was er am ganzen Haus ändert, wenn alles
  // Übrige so gebaut wird wie gezeigt; der Verlust des gezeigten Hauses steht davor (`sockel`). Steht das Haus schon, wird an ihm gemessen, wie es heute ist.
  const nurNeu = neue.length > 0 && !waende.length, aenderung = new Map<Teil, number>(), sockel = spaet(() => (nurNeu ? huellverlust(neueHuelle(null)).haus : 0));
  const verlust = (t: Teil): number => { if (!t.neu) return (t.uBestand ?? 0) * (t.flaeche - (t.ungeheizt ?? 0)); if (!nurNeu || !t.neu.stuecke.some(anHuelle)) return 0;
    let x = aenderung.get(t); if (x === undefined) aenderung.set(t, x = huellverlust(neueHuelle(null, (g) => (g.bereich.elemente[0]!.id === t.neu!.element ? t : undefined))).haus - sockel()); return x; };
  const verteilung = (g: Gruppe, f: (t: Teil) => number, nur?: (v: Variante) => boolean): Verteilung => g.zustaende.filter((z) => !nur || nur(z.v)).map((z) => ({ x: f(z.t), g: z.v.gewicht }));
  /** Die Spannen über eine Zusammenstellung der Bereiche: Summen (Kosten, Dauer) als Faltung unabhängiger Größen, U-Werte je Bereich. */
  const spannenVon = (gs: Gruppe[]) => {
    const rechenbar = gs.length > 0 && gs.every((g) => g.zustaende.length > 0);
    const anzahl = rechenbar ? gs.reduce((n, g) => n * g.zustaende.length, 1) : 0, abgedeckt = rechenbar ? gs.reduce((a, g) => a * g.abgedeckt, 1) : 0;
    const summe = (f: (t: Teil) => number, sockel = 0): Verteilung => gs.reduce<Verteilung>((s, g) => falte(s, verdichte(verteilung(g, f), 64)), [{ x: sockel, g: 1 }]);
    const b = (f: (t: Teil) => number) => (rechenbar ? bandAus(summe(f), anzahl, abgedeckt) : null);
    const uWerte = (g: Gruppe | undefined, f: (t: Teil) => number | null): Verteilung => (g ? verteilung(g, (t) => f(t) ?? NaN).filter((p) => Number.isFinite(p.x)) : []);
    const uBand = (art: Bereichsart, f: (t: Teil) => number | null) => { const g = gs.find((x) => x.bereich.art === art); return g?.zustaende.length ? bandAus(uWerte(g, f), g.zustaende.length, g.abgedeckt) : null; };
    // Kosten mit der gemessenen Streuung der Angebote: die Summe mal jede Stützstelle der Preisverteilung
    const kostenMittel = spaet(() => (rechenbar ? summe((t) => t.kosten.mittel) : []));
    const markt = () => kostenMittel().flatMap((p) => (k.markt?.gewerk ?? []).map(([faktor, anteil]) => ({ x: p.x * faktor, g: p.g * anteil }))), summen = (f: (t: Teil) => number) => spaet(() => (rechenbar ? summe(f) : []));
    const roh: Rohwerte = { mittel: kostenMittel, markt, von: summen((t) => t.kosten.von), bis: summen((t) => t.kosten.bis), tage: summen((t) => t.tage), verlust: spaet(() => (rechenbar ? summe(verlust, sockel()) : [])), u: (art, danach) => uWerte(gs.find((x) => x.bereich.art === art), (t) => (danach ? t.uZiel : t.uBestand)) };
    return { rechenbar, anzahl, abgedeckt, roh,
      uBestand: spaet(() => uBand('wand', (t) => t.uBestand)), uZiel: spaet(() => uBand('wand', (t) => t.uZiel)), uDeckeBestand: spaet(() => uBand('decke', (t) => t.uBestand)), uDeckeZiel: spaet(() => uBand('decke', (t) => t.uZiel)),
      uDachBestand: spaet(() => uBand('dach', (t) => t.uBestand)), uDachZiel: spaet(() => uBand('dach', (t) => t.uZiel)),
      uFensterBestand: spaet(() => uBand('fenster', (t) => t.uBestand)), uFensterZiel: spaet(() => uBand('fenster', (t) => t.uZiel)), uUntenBestand: spaet(() => uBand('unten', (t) => t.uBestand)), uUntenZiel: spaet(() => uBand('unten', (t) => t.uZiel)),
      kosten: spaet(() => (rechenbar ? bandAus(kostenMittel(), anzahl, abgedeckt) : null)),
      kostenMarkt: spaet(() => (rechenbar && k.markt ? bandAus(markt(), anzahl, abgedeckt) : null)),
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
      return { wert, roh: s.roh, get kosten() { return s.kosten(); }, get kostenMarkt() { return s.kostenMarkt(); }, get tage() { return s.tage(); }, get uZiel() { return s.uZiel(); }, get uDeckeZiel() { return s.uDeckeZiel(); }, get uDachZiel() { return s.uDachZiel(); },
        luecken: [...new Set(eigene.flatMap((g) => g.luecken))], ohnePreis: [...new Set(eigene.flatMap((g) => g.ohnePreis))] };
    });
    gesetzt.set(name, vorher); netz.setze(name, vorher);
    return aus;
  };
  // das gewichtigste Gebäude: je Bereich der gewichtigste Zustand, zusammen durchgerechnet
  const beste: WandErgebnis | null = rechenbar ? (() => {
    const je = (art: string) => gruppen.find((g) => g.bereich.art === art)?.zustaende[0]?.t ?? null;
    const w = je('wand'), d = je('decke'), a = je('dach'), fe = je('fenster'), un = je('unten'), teile = gruppen.flatMap((g) => g.zustaende[0]!.t.teile), schritte = massnahme(teile, k);
    return { flaeche: w?.flaeche ?? 0, uBestand: w?.uBestand ?? 0, uZiel: w?.uZiel ?? 0, flaecheDecke: d?.flaeche ?? 0, uDeckeBestand: d?.uBestand ?? null, uDeckeZiel: d?.uZiel ?? null,
      flaecheDach: a?.flaeche ?? 0, uDachBestand: a?.uBestand ?? null, uDachZiel: a?.uZiel ?? null, flaecheFenster: fe?.flaeche ?? 0, uFensterBestand: fe?.uBestand ?? null, uFensterZiel: fe?.uZiel ?? null, flaecheUnten: un?.flaeche ?? 0, uUntenBestand: un?.uBestand ?? null, uUntenZiel: un?.uZiel ?? null, teile, kosten: kostenVon(teile), schritte, tage: schritte.reduce((s, x) => s + x.tage, 0) };
  })() : null;
  // Rückfragen nach Wirkung: Welchen Anteil der Streuung erklärt eine Eigenschaft? Gemessen an der Varianz – sie sinkt im Mittel nie, wenn
  // man mehr weiß (anders als die Breite der Spanne), und die Varianzen unabhängiger Bereiche addieren sich einfach.
  // Gerechnet wird erst, wenn jemand die Rückfragen liest – ein Aufruf, der nur Kosten und U-Werte vergleicht, braucht sie nicht.
  const fragenRechnen = (zweck: Zweck): Durchstich['rueckfragen'] => {
    if (!rechenbar) return [];
    const mass = (t: Teil) => (zweck === 'kosten' ? t.kosten.mittel : zweck === 'tage' ? t.tage : verlust(t));
    const mitGewicht = gruppen, varG = (g: Gruppe) => varianz(verteilung(g, mass));
    const jetztVar = mitGewicht.reduce((s, g) => s + varG(g), 0), mitte = mitGewicht.reduce((s, g) => s + mittelwert(verteilung(g, mass)), zweck === 'waerme' ? sockel() : 0);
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
      // – hängt sie an keiner anderen, sind es ihre eigenen Häufigkeiten: Auch eine Antwort, zu der sich gerade nichts rechnen lässt (der Rückbau fehlt im Baukasten), bleibt möglich
      const gesamt = [...haeufig.values()].reduce((s, x) => s + x, 0), moeglich = (o.nach ? [...haeufig].map(([wert, gewicht]) => ({ wert, gewicht: gewicht / (gesamt || 1) })) : [...o.moeglich]).sort((x, y) => y.gewicht - x.gewicht);
      const kopf = { name: o.name, moeglich, quelle: quellen[o.name] ?? '' };
      if (!g) return { ...kopf, streuungJetzt: wurzel(jetztVar), streuungDanach: wurzel(jetztVar), gewinn: 0, anteil: 0, folgen: [] };
      // hängen ihre Möglichkeiten an anderen offenen Eigenschaften (Dämmstärke nur, wenn gedämmt; der Stein je nach Bauart), verrät ihr Wert
      // diese zum Teil mit – gezählt wird nur, was sie darüber hinaus bringt
      const bezuege = (o.nach?.von ?? []).filter((n) => g.eigen.some((x) => x.name === n));
      const vorher = bezuege.length ? varNach(g, bezuege) : jetztVar, danach = varNach(g, [...bezuege, o.name]);
      // was jede Antwort bedeuten würde: das Mittel des Ergebnisses unter dieser Antwort
      const rest = mitte - mittelwert(verteilung(g, mass));
      const folgen = moeglich.flatMap((m) => { const v = verteilung(g, mass, (x) => x.werte[o.name] === m.wert); return v.length ? [{ wert: m.wert, mittel: rest + mittelwert(v) }] : []; });
      return { ...kopf, streuungJetzt: wurzel(vorher), streuungDanach: wurzel(danach), gewinn: wurzel(vorher) - wurzel(danach), anteil: jetztVar > 0 ? Math.max(0, vorher - danach) / jetztVar : 0, folgen };
    }).sort((x, y) => y.anteil - x.anteil);
    return nachAbhaengigkeit(fragen, gefragt);
  };
  const gefragtFuer = new Map<Zweck, Durchstich['rueckfragen']>(), fragen = (z: Zweck) => { let f = gefragtFuer.get(z); if (!f) gefragtFuer.set(z, f = fragenRechnen(z)); return f; };
  // das wahrscheinlichste Gebäude als Bauteile: je Wand eine Zeile mit den gemeinsamen Schichten der Hülle, dazu Decke und Dach
  const bauteilbilder = (): Bauteilbild[] => (!rechenbar ? [] : gruppen.flatMap((g): Bauteilbild[] => {
    const t = g.zustaende[0]!.t;
    const verfahren = g.bereich.art === 'dach' ? gesetzt.get(`${huelle.id}.ziel_dach_verfahren`) : undefined;
    if (g.bereich.art === 'decke' && !t.bild) return g.bereich.elemente.map((e) => ({ element: e.id, art: e.art, name: e.name, flaeche: t.flaeche, uBestand: t.uBestand, uZiel: t.uZiel, teile: t.teile.filter((x) => x.element === e.id) }));
    if (g.bereich.art === 'neu') { const e = g.bereich.elemente[0]!, n = e.neu!, name = neuName(huelle.id, n.teil.teil), w = g.zustaende[0]!.v.werte[name] ?? fest[name], frei = offen.some((o) => o.name === name), a = w === undefined ? undefined : woraus.get(name)?.(w);
      return [{ element: e.id, art: e.art, name: e.name, flaeche: 1, uBestand: null, uZiel: null, neu: { stuecke: t.neu?.stuecke ?? [], offen: frei ? n.titel : [], beleg: a?.beleg ?? null, stufe: a?.stufe }, teile: t.teile }]; }
    return g.bereich.elemente.map((e) => { const w = t.bild?.waende.find((x) => x.element === e.id); return { element: e.id, art: e.art, name: e.name, flaeche: w?.flaeche ?? 0, ...(e.kalt ? { kalt: true } : {}), ...(e.ungeheizt ? { ungeheizt: true } : {}), ...(verfahren !== undefined ? { verfahren } : {}), ...(w ? { brutto: w.brutto } : {}), uBestand: t.uBestand, uZiel: w?.uZiel !== undefined ? w.uZiel : t.uZiel, ...(e.ort ? { ort: e.ort } : {}), ...(w?.los ? { los: w.los } : {}),
      ...(t.bild ? { bestand: t.bild.lagen, ziel: w?.ziel ?? t.bild.ziel, rueckbau: w?.rueckbau ?? t.bild.rueckbau, ...(w?.sockel ? { sockel: w.sockel } : {}) } : {}), teile: t.teile.filter((x) => x.element === e.id) }; });
  }));
  let bilder: Bauteilbild[] | undefined;
  const bestandswissen = (art: Exclude<Bereichsart, 'neu'>): Bestandswissen | null => {
    const g = gruppen.find((x) => x.bereich.art === art), z0 = g?.zustaende[0];
    if (!rechenbar || !g || !z0?.t.lagen) return null;
    const je = new Map<string, number>(), dicken: Verteilung = [], u: Verteilung = [];
    for (const { v, t } of g.zustaende) {
      const text = wandText(t.lagen ?? []); je.set(text, (je.get(text) ?? 0) + v.gewicht);
      dicken.push({ x: (t.lagen ?? []).reduce((s, l) => s + (l.d ?? 0), 0) * 100, g: v.gewicht });
      if (t.uBestand != null) u.push({ x: t.uBestand, g: v.gewicht });
    }
    // … und dasselbe je Schicht des gezeigten Aufbaus. Viele Zustände teilen sich denselben Aufbau: Jeder wird einmal gelesen, mit dem Gewicht aller
    const jeAufbau = new Map<Wandlage[], number>(); for (const { v, t } of g.zustaende) if (t.lagen) jeAufbau.set(t.lagen, (jeAufbau.get(t.lagen) ?? 0) + v.gewicht);
    const schichten: Record<string, Schichtwissen> = {};
    for (const l of z0.t.lagen) { const worte = new Map<string, number>([[l.text, 0]]), cm: Verteilung = [];
      for (const [lagen, gewicht] of jeAufbau) { const x = lagen.find((y) => y.id === l.id), text = x?.text ?? OHNE_SCHICHT; worte.set(text, (worte.get(text) ?? 0) + gewicht); if (x?.d != null) cm.push({ x: x.d * 100, g: gewicht }); }
      if (worte.size > 1) { const [erste, ...andere] = [...worte]; schichten[l.id] = { moeglich: [erste!, ...andere.sort((x, y) => y[1] - x[1])].map(([text, gewicht]) => ({ text, gewicht })), dicke: cm.length ? bandAus(cm, g.zustaende.length, g.abgedeckt) : null }; } }
    const gezeigt = wandText(z0.t.lagen), rest = [...je].filter(([text]) => text !== gezeigt).sort((x, y) => y[1] - x[1]);
    // die Aussagen, aus denen der gezeigte Aufbau folgt: festgestellte und angenommene – was es bei dieser Bauart nicht gibt, zählt nicht
    const eingang = (e: string) => { const n = `${huelle.id}.${e}`, w = z0.v.werte[n] ?? fest[n]; return w === undefined || w === '' || w === 0 || w === 'keine' || (e.startsWith('ziel_kerndaemmung') && w !== 'ja') || !woraus.has(n) ? [] : [{ e, w, a: woraus.get(n)!(w) }]; };
    const heute = { wand: wandBestandEig, fenster: fensterEig, dach: ['dachaufbau', ...EIGEN_STEILDACH], decke: ['oberste_decke', ...EIGEN_OGD], unten: EIGEN_KELLER, ...jeAnlage((a) => [a as string]) }[art].flatMap(eingang), ziele = { wand: ['ziel_daemmung_cm', ZIEL_DAEMMSTOFF, 'ziel_kerndaemmung'], fenster: ['ziel_fenster'], dach: ['ziel_dach_verfahren'], decke: ['ziel_ogd_daemmung_cm'], unten: ['ziel_kellerdecke_daemmung'], ...jeAnlage((a) => [`ziel_${a}`]) }[art], danach = [...heute, ...ziele.flatMap(eingang)], an = (art === 'wand' ? wandorte : art === 'fenster' ? fensterorte : []).map((o) => ({ id: o.id, von: [...heute, ...ziele.flatMap((e) => eingang(woraus.has(`${huelle.id}.${beiOrt(e, o.id)}`) ? beiOrt(e, o.id) : e).map((x) => ({ ...x, e })))] }));
    const stufe = new Map([...danach, ...an.flatMap((x) => x.von)].flatMap(({ a }) => (a?.beleg ? [[a.beleg, a.stufe] as const] : []))), beleg = (von: typeof danach) => schwaechster(von.map(({ a }) => a?.beleg), (id) => stufe.get(id));
    const aus = (von: typeof danach): Eingang[] => von.map(({ e, w, a }) => ({ eigenschaft: e, wert: w, beleg: a?.beleg ?? null }));
    const band = (v: Verteilung) => bandAus(v, g.zustaende.length, g.abgedeckt);
    return { moeglich: [[gezeigt, je.get(gezeigt)!] as const, ...rest].map(([text, gewicht]) => ({ text, gewicht })), dicke: art === 'wand' ? band(dicken) : null, u: band(u), schichten, beleg: beleg(heute), belegZiel: beleg(danach), aus: aus(heute), ausZiel: aus(danach), ...(an.length ? { orte: Object.fromEntries(an.map((x) => [x.id, { belegZiel: beleg(x.von), ausZiel: aus(x.von) }])) } : {}) };
  };

  const positionen = new Map<string, { code: string; kurz: string; einheit: string; menge: number }>();
  for (const t of beste?.teile ?? []) { const p = positionen.get(t.preis.code) ?? { code: t.preis.code, kurz: t.preis.kurz, einheit: t.einheit, menge: 0 }; p.menge += t.menge; positionen.set(t.preis.code, p); }
  // der Rahmen der alten Fenster zählt erst, wenn sie ausgebaut werden (Entsorgung) – ebenso, womit bisher geheizt wird
  const massgeblich = [...MASSGEBLICH, ...(fenster.some((f) => gesetzt.get(`${huelle.id}.${beiOrt('ziel_fenster', f.ort?.id)}`) !== 'keine') ? ['rahmen'] : []), ...anlagen.flatMap((e) => (gesetzt.get(`${huelle.id}.ziel_${e.art}`) !== 'keine' ? [e.art, `ziel_${e.art}_leistung`] : [])), ...neue.map((e) => `ziel_${neuEigenschaft(e.neu.teil.teil)}`)];
  const schranke = [
    ...gefragt.filter((o) => massgeblich.some((m) => o.name.endsWith(`.${m}`))).map((o) => `${o.name} ist nur angenommen`),
    ...Object.entries(stufen).filter(([n, s]) => (s === 'C' || s === 'D') && massgeblich.some((m) => n.endsWith(`.${m}`))).map(([n]) => `${n} ist nicht belegt`),
    ...entscheidungen.map((e) => `${e.name} ist nicht entschieden`), ...fehlt.map((f) => `${f} fehlt`),
  ];
  return {
    roh: spannen.roh, offen: gefragt, entscheidungen, fehlt, varianten: anzahl, abgedeckt,
    get uBestand() { return spannen.uBestand(); }, get uZiel() { return spannen.uZiel(); }, get uDeckeBestand() { return spannen.uDeckeBestand(); }, get uDeckeZiel() { return spannen.uDeckeZiel(); },
    get uDachBestand() { return spannen.uDachBestand(); }, get uDachZiel() { return spannen.uDachZiel(); }, get uFensterBestand() { return spannen.uFensterBestand(); }, get uFensterZiel() { return spannen.uFensterZiel(); }, get uUntenBestand() { return spannen.uUntenBestand(); }, get uUntenZiel() { return spannen.uUntenZiel(); },
    get kosten() { return spannen.kosten(); }, get kostenMarkt() { return spannen.kostenMarkt(); }, get kostenVon() { return spannen.kostenVon(); }, get kostenBis() { return spannen.kostenBis(); }, get tage() { return spannen.tage(); },
    wahrscheinlichste: beste,
    aenderungen: gruppen.flatMap((g) => { const t = g.zustaende[0]?.t, v = t?.vergleich; if (!rechenbar || !v) return []; const bauteil = { fenster: 'Fenster', dach: 'Dach', wand: 'Außenwand', decke: 'Oberste Geschossdecke', unten: g.bereich.elemente[0]!.name, neu: g.bereich.elemente[0]!.name, ...jeAnlage((a) => ANLAGEN[a].name) }[g.bereich.art];
      return [...(t.orte?.[0]?.vergleich === v ? [] : [{ bauteil, vergleich: v }]), ...(t.orte ?? []).map((o) => ({ bauteil, ort: o.name, vergleich: o.vergleich }))]; }),
    ohnePreis: [...new Set([...allgemein.ohnePreis, ...gruppen.flatMap((g) => g.ohnePreis)])], luecken: [...new Set([...allgemein.luecken, ...gruppen.flatMap((g) => g.luecken)])], nichtRechenbar: gruppen.reduce((s, g) => s + Math.max(0, g.ohne), 0),
    lv: { amBauteil: [...positionen.values()], ohneBauteil: k.bedingungen, verbindlich: !schranke.length, schranke },
    get rueckfragen() { return fragen(zweck); }, fragen, uAmtlich: (rechenbar ? gruppen.find((g) => g.bereich.art === 'wand')?.zustaende[0]?.t.uAmtlich : undefined) ?? null,
    get bauteile() { return (bilder ??= bauteilbilder()); },
    get bestand() { return { wand: bestandswissen('wand'), fenster: bestandswissen('fenster'), dach: bestandswissen('dach'), decke: bestandswissen('decke'), unten: bestandswissen('unten'), ...jeAnlage((a) => bestandswissen(a)) }; },
    wege, neuhuelle: (an, anders) => neueHuelle(an, anders && ((g) => (g.eigen.some((o) => o.name === anders.name) ? g.zustaende.find((z) => z.v.werte[anders.name] === anders.wert)?.t : undefined))), herkunft: (ziel) => netz.herkunft(ziel), folgen: (a) => netz.folgen(a),
  };
}
