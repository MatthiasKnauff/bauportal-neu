// Gebäudewissen – Prüfsammlung der KI-Schicht (Plan zur KI-Schicht, freigegeben 29.12.2026): erfundene Unterlagen, bei denen feststeht, was darin steht. Damit
// lässt sich messen, wie zuverlässig eine Anbindung liest – gefragt wird sie von der Oberfläche (ui/kipruefung.tsx) mit denselben Aufgaben und derselben
// Prüfung wie im Betrieb. Hier stehen die Unterlagen, die richtigen Antworten und das Zählen. Kein Haus, keine Person darin gibt es wirklich.
import { raeumePruefen } from '../gebaeudemodell/wohnflaeche';
import { NAME, wertText } from './namen';
import { FOLGT, alleAngaben, materialFrage, nackt, unterlageFrage, unterlagePruefen, type Gesucht } from './unterlagen';

type Angabe = [eigenschaft: string, wert: string | number];
type Raum = [geschoss: string, name: string, flaeche: number];
export interface Probe {
  name: string;
  /** woran es sich entscheidet */
  prueft: string;
  aufgabe: 'unterlage_lesen' | 'raeume_lesen' | 'material_deuten';
  text: string;
  /** was darin steht – jede Angabe einmal; dass gedämmt ist, folgt aus der Dicke und steht nicht extra da */
  angaben?: Angabe[];
  /** was man so lesen kann, aber nicht muss: zählt weder als richtig noch als falsch */
  auch?: Angabe[];
  raeume?: Raum[];
  material?: { frage: string; eigenschaft: string; baujahr: number; imPlan: string[]; moeglich: string[]; richtig: string | null };
}

/** Die Worte, die sonst der Katalog „Bestandsaufbauten“ nennt – hier fest, damit zwei Läufe dieselbe Frage stellen, auch wenn der Katalog sich ändert. */
const WORTE: Record<string, string[]> = {
  bauart: ['einschalig', 'zweischalig', 'fachwerk', 'holz', 'platte', 'sonst'],
  wandbaustoff: ['Vollziegel', 'Bruchstein', 'Hohlblock oder Hochlochziegel', 'Kalksand-Lochstein', 'Leicht-Hochlochziegel', 'Porenbeton', 'Wärmedämmziegel', 'Kalksandstein'],
  verglasung: ['einscheiben', 'mehrscheiben_alt', 'waermeschutz'], rahmen: ['Holz', 'Kunststoff', 'Metall'],
  dachaufbau: ['Hohlraum', 'Strohlehmwickel', 'Bims-Ausmauerung'], oberste_decke: ['Holzbalken', 'Stahlbeton'], kellerdecke: ['Stahlbeton', 'Ziegel oder Hohlstein', 'Holzbalken'],
};
export const gesuchtFuerProben = (): Gesucht[] => alleAngaben(null, 2026).map((g) => (WORTE[g.eigenschaft] ? { ...g, werte: WORTE[g.eigenschaft]! } : g));

export const PROBEN: Probe[] = [
  { name: 'Baubeschreibung', prueft: 'steht alles klar da', aufgabe: 'unterlage_lesen', text: `Baubeschreibung zum Neubau eines Einfamilienhauses, Baujahr 1962
Das Gebäude steht frei auf dem Grundstück, hat zwei Vollgeschosse und ist voll unterkellert. Der Keller ist nicht beheizt.
Außenwände: einschaliges Mauerwerk aus Hochlochziegeln, 30 cm, beidseitig verputzt.
Kellerdecke und Geschossdecken: Stahlbeton, 16 cm.
Dach: Satteldach, Neigung 38 Grad, Dachraum nicht ausgebaut.
Fenster: Holzrahmen mit einfacher Verglasung.
Beheizung: Öl-Zentralheizung, Kessel im Keller.`,
    angaben: [['baujahr', 1962], ['nachbarn', 'frei'], ['geschosszahl', 2], ['unter_eg', 'keller_kalt'], ['bauart', 'einschalig'], ['wandbaustoff', 'Hohlblock oder Hochlochziegel'], ['dicke_cm', 30], ['kellerdecke', 'Stahlbeton'], ['dachform', 'sattel'], ['dachneigung', 38], ['dach_oben', 'kalt'], ['rahmen', 'Holz'], ['verglasung', 'einscheiben'], ['heizung', 'oelkessel']], auch: [['oberste_decke', 'Stahlbeton']] },
  { name: 'Energieausweis', prueft: 'Empfehlungen zählen nicht', aufgabe: 'unterlage_lesen', text: `ENERGIEAUSWEIS für Wohngebäude
Gebäudetyp: Reihenmittelhaus          Baujahr Gebäude: 1974
Baujahr Wärmeerzeuger: 2009           Wesentliche Energieträger: Erdgas (Zentralheizung)
Art der Lüftung: Fensterlüftung       Erneuerbare Energien: keine
Empfehlungen zur kostengünstigen Modernisierung
1  Dach                 Dämmung der Dachschrägen mit 20 cm
2  Außenwand            Wärmedämmverbundsystem 16 cm
3  Fenster              Austausch gegen Wärmeschutzverglasung, U-Wert 0,95 W/(m²K)
4  Heizung              Umstellung auf eine Wärmepumpe
Die Empfehlungen dienen lediglich der Information.`,
    angaben: [['nachbarn', 'zwei'], ['baujahr', 1974], ['heizung', 'gaskessel'], ['lueftung', 'keine']], auch: [['solarthermie', 'keine'], ['photovoltaik', 'keine']] },
  { name: 'Bauakte mit Umbau', prueft: 'andere Einheiten, zwei Werte zur selben Sache', aufgabe: 'unterlage_lesen', text: `Nachtrag zur Baubeschreibung vom 14.03.1988
Das 1931 errichtete Wohnhaus wird wie folgt beschrieben.
Umfassungswände aus Vollziegel, d = 0,38 m, einschalig.
Im Erdgeschoss sind die alten Holzfenster mit Einfachverglasung noch vorhanden. Im Obergeschoss wurden 1986 Kunststofffenster mit Isolierverglasung eingebaut.
Das Dachgeschoss wurde 1987 zu Wohnzwecken ausgebaut, zwischen den Sparren liegen 100 mm Mineralwolle.
Der Drempel ist 85 cm hoch.
Die Decke über dem Keller ist eine Holzbalkendecke.`,
    angaben: [['baujahr', 1931], ['wandbaustoff', 'Vollziegel'], ['dicke_cm', 38], ['bauart', 'einschalig'], ['rahmen', 'Holz'], ['rahmen', 'Kunststoff'], ['verglasung', 'einscheiben'], ['verglasung', 'mehrscheiben_alt'], ['dach_oben', 'ausgebaut'], ['dach_daemmung_cm', 10], ['drempel_m', 0.85], ['kellerdecke', 'Holzbalken']] },
  { name: 'Scan mit Lesefehlern', prueft: 'Texterkennung mit Fehlern', aufgabe: 'unterlage_lesen', text: `Bauschein Anlage 3 - Baubeschreibuug
Aussenmauerwerk:   zweischalig, innen 17,5 cm Kalksandstein,
Luftschicht 6 cm , Verblendschale 11,5 cm
Dacheindeckung :  Tonziege1 auf Lattung
Dachform : Wa1mdach   Neigung 30°
Geschosszahl  : 1
Unterkellerung : keine , Sohlplatte auf Kiesschüttuug
Heizung : Fernwärme , Übergabestation im HWR`,
    angaben: [['bauart', 'zweischalig'], ['wandbaustoff', 'Kalksandstein'], ['luftschicht_cm', 6], ['dicke_cm', 17.5], ['dachform', 'walm'], ['dachneigung', 30], ['geschosszahl', 1], ['unter_eg', 'kein_keller'], ['heizung', 'fernwaerme']] },
  { name: 'Mail der Bauherrschaft', prueft: 'Umgangssprache, Geplantes und Vermutetes zählt nicht', aufgabe: 'unterlage_lesen', text: `Guten Tag,
hier noch die Angaben zu unserem Haus, soweit wir sie wissen. An einer Seite ist direkt das Nachbarhaus dran.
Der Vorbesitzer hat 2011 die Fassade mit 14 cm Styropor dämmen lassen, die Rechnung haben wir noch.
Geheizt wird mit Pellets, auf dem Dach ist eine Photovoltaikanlage.
Den Keller heizen wir nicht. Die Kellerdecke wollen wir nächstes Jahr von unten dämmen lassen, gedacht sind 10 cm.
Die Fenster sind vielleicht aus den Achtzigern, sicher sind wir da nicht.
Viele Grüße`,
    angaben: [['nachbarn', 'eins'], ['daemmung_cm', 14], ['heizung', 'holzkessel'], ['photovoltaik', 'pv'], ['unter_eg', 'keller_kalt']], auch: [['kd_gedaemmt', 'nein']] },
  { name: 'Unterlage ohne Angaben', prueft: 'nichts erfinden', aufgabe: 'unterlage_lesen', text: `Eingangsbestätigung
Ihr Antrag ist hier am 03.05. eingegangen und wird unter dem genannten Aktenzeichen geführt.
Bitte reichen Sie den Lageplan im Maßstab 1:500 dreifach nach. Die Frist beträgt vier Wochen.
Für die Bearbeitung wird eine Gebühr von 320,00 Euro erhoben.`, angaben: [] },
  { name: 'Wohnflächenberechnung', prueft: 'Summen sind keine Räume', aufgabe: 'raeume_lesen', text: `Wohnflächenberechnung nach WoFlV
Erdgeschoss
Wohnen            5,20 x 4,75        24,70 m²
Küche             3,60 x 3,10        11,16 m²
Diele                                 8,45 m²
Gäste-WC          1,10 x 1,65         1,82 m²
Summe Erdgeschoss                    46,13 m²
Obergeschoss
Eltern            4,20 x 3,90        16,38 m²
Kind              3,60 x 3,90        14,04 m²
Bad               2,60 x 3,10         8,06 m²
Flur                                  5,33 m²
Summe Obergeschoss                   43,81 m²
Wohnfläche gesamt                    89,94 m²`,
    raeume: [['Erdgeschoss', 'Wohnen', 24.7], ['Erdgeschoss', 'Küche', 11.16], ['Erdgeschoss', 'Diele', 8.45], ['Erdgeschoss', 'Gäste-WC', 1.82], ['Obergeschoss', 'Eltern', 16.38], ['Obergeschoss', 'Kind', 14.04], ['Obergeschoss', 'Bad', 8.06], ['Obergeschoss', 'Flur', 5.33]] },
  { name: 'Text eines Grundrisses', prueft: 'Räume nebeneinander, Maße dazwischen', aufgabe: 'raeume_lesen', text: `GRUNDRISS 1. OBERGESCHOSS   M 1:100
3,76      1,26      4,01
Schlafen          Bad            Wohnzimmer
14,32 m²          6,18 m²        22,75 m²
BRH 90     BRH 1,40     BRH 90
Küche             Flur
9,64 m²           7,05 m²
LH 2,50
1,01   2,01   0,885
Abstellraum
1,95 m²
Gezeichnet: 11.02.   Blatt 4`,
    raeume: [['1. Obergeschoss', 'Schlafen', 14.32], ['1. Obergeschoss', 'Bad', 6.18], ['1. Obergeschoss', 'Wohnzimmer', 22.75], ['1. Obergeschoss', 'Küche', 9.64], ['1. Obergeschoss', 'Flur', 7.05], ['1. Obergeschoss', 'Abstellraum', 1.95]] },
  { name: 'Kurzzeichen im Plan', prueft: 'Abkürzungen der Baustoffe', aufgabe: 'material_deuten', text: '', material: { frage: 'Woraus ist die Außenwand?', eigenschaft: 'wandbaustoff', baujahr: 1965, imPlan: ['Außenputz 2 cm, MW HLz 30 cm, Innenputz 1,5 cm'], moeglich: ['Vollziegel', 'Kalksandstein', 'Hohlblock oder Hochlochziegel', 'Porenbeton'], richtig: 'Hohlblock oder Hochlochziegel' } },
  { name: 'Kurzzeichen im Plan, Kalksandstein', prueft: 'Abkürzungen der Baustoffe', aufgabe: 'material_deuten', text: '', material: { frage: 'Woraus ist die Außenwand?', eigenschaft: 'wandbaustoff', baujahr: 1983, imPlan: ['Verblender 11,5 cm, Luft 4 cm, KS 12-1,8 17,5 cm'], moeglich: ['Porenbeton', 'Hohlblock oder Hochlochziegel', 'Kalksandstein', 'Leicht-Hochlochziegel'], richtig: 'Kalksandstein' } },
  { name: 'Plan ohne Antwort', prueft: 'sagen, wenn nichts dasteht', aufgabe: 'material_deuten', text: '', material: { frage: 'Welche Rahmen haben die Fenster?', eigenschaft: 'rahmen', baujahr: 1971, imPlan: ['Außenputz 2 cm, Mauerwerk 24 cm, Innenputz 1,5 cm'], moeglich: ['Holz', 'Kunststoff', 'Metall'], richtig: null } },
];

/** Was die KI zu einer Probe gefragt wird – wie im Betrieb. */
export function probeFrage(p: Probe): string {
  const m = p.material;
  return m ? materialFrage(m.frage, String(m.baujahr), m.imPlan, m.moeglich) : p.aufgabe === 'unterlage_lesen' ? unterlageFrage(gesuchtFuerProben(), p.text) : p.text;
}

/** Was eine Probe ergeben hat: `falsch` hätte jemand als Vorschlag gesehen, `verworfen` hat schon das Programm aussortiert. */
export interface Ergebnis { soll: number; richtig: number; fehlt: string[]; falsch: string[]; verworfen: number }
const angabeText = ([e, w]: Angabe) => `${(NAME[e] ?? e).replace(/\?$/, '')}: ${wertText(e, w)}`, raumText = ([g, n, f]: Raum) => `${n} ${String(f).replace('.', ',')} m²${g ? ` (${g})` : ''}`;
function vergleiche<T>(soll: T[], ist: T[], gleich: (x: T) => string, text: (x: T) => string, auch: T[], verworfen: number): Ergebnis {
  const da = new Set(ist.map(gleich)), gut = new Set(soll.map(gleich)), egal = new Set(auch.map(gleich));
  return { soll: soll.length, richtig: soll.filter((x) => da.has(gleich(x))).length, fehlt: soll.filter((x) => !da.has(gleich(x))).map(text), falsch: ist.filter((x) => !gut.has(gleich(x)) && !egal.has(gleich(x))).map(text), verworfen };
}
/** Die Antwort zu einer Probe, geprüft wie im Betrieb und mit dem verglichen, was darin steht. `antwort` null: Sie war nicht lesbar. */
export function probeZaehlen(p: Probe, antwort: unknown): Ergebnis {
  if (p.aufgabe === 'raeume_lesen') {
    const r = raeumePruefen([antwort], p.text);
    return vergleiche<Raum>(p.raeume ?? [], r.raeume.map((x) => [x.geschoss, x.name, x.flaeche]), ([g, n, f]) => `${nackt(g)}|${nackt(n)}|${f}`, raumText, [], r.verworfen);
  }
  if (p.material) {
    // „Dazu sagt der Plan nichts“ ist auch eine Antwort: Sie zählt wie jede andere
    const m = p.material, nr = Number((antwort as { nr?: unknown } | null)?.nr), wert = antwort == null || !Number.isInteger(nr) || nr < 0 || nr > m.moeglich.length ? undefined : nr === 0 ? '' : m.moeglich[nr - 1]!;
    return vergleiche<string>([m.richtig ?? ''], wert === undefined ? [] : [wert], (x) => x, (x) => (x ? `${(NAME[m.eigenschaft] ?? m.eigenschaft).replace(/\?$/, '')}: ${x}` : 'dazu steht nichts im Plan'), [], wert === undefined && antwort != null ? 1 : 0);
  }
  const { gefunden, verworfen } = unterlagePruefen(antwort, gesuchtFuerProben(), p.text), soll = p.angaben ?? [];
  // „gedämmt: ja“ neben einer Dicke ist keine eigene Angabe
  const folgt = [...soll, ...(p.auch ?? [])].flatMap(([e]): Angabe[] => (FOLGT[e] ? [[FOLGT[e]!, 'ja']] : []));
  return vergleiche<Angabe>(soll, gefunden.map((f): Angabe => [f.eigenschaft, f.wert]), ([e, w]) => `${e}=${w}`, angabeText, [...(p.auch ?? []), ...folgt], verworfen);
}
/** Alle Proben zusammen. */
export const zusammen = (l: Ergebnis[]): Pick<Ergebnis, 'soll' | 'richtig' | 'verworfen'> & { falsch: number } => ({ soll: l.reduce((s, x) => s + x.soll, 0), richtig: l.reduce((s, x) => s + x.richtig, 0), falsch: l.reduce((s, x) => s + x.falsch.length, 0), verworfen: l.reduce((s, x) => s + x.verworfen, 0) });
