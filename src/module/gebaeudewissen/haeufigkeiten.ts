// Gebäudewissen, Ebene 3 – Häufigkeiten statt Typwerte. Aus Baujahr, Region und Hausart folgt kein fester Aufbau, sondern eine
// Verteilung: „ein Haus von 1975 im Norden ist eher zweischalig, mit rund 27 % schon einmal gedämmt“. Das Baujahr beeinflusst die
// Wahrscheinlichkeit, es ist kein Beweis. Die Zahlen stehen im Katalog „Baualtersklassen“ (Plan-Dokument, Punkt 13), jede mit Quelle, Fundstelle,
// Stand und Fehlerangabe – hier stehen nur die Regeln, wie aus ihnen das Vorwissen zu einem Haus wird. Die Quelle (IWU, 16.982 Gebäude, Stand 2016)
// kennt nur Wohngebäude; für anderes gibt es keine solche.
import type { Werte } from '../../kern/modell';
import { NUR_WENN, type Aussage, type Stufe } from './aussagen';
import { ENERGIE_TITEL, ZENSUS_BAUJAHR, ZENSUS_ENERGIE, ZENSUS_TYP, ZENSUS_WERK, umgebungLesen, zaehlungenLesen, type Energie } from '../../kern/zensus';

/** Landesteile der Erhebung: Nord = SH, NI, HB, HH, NW · Süd = BW, BY, HE, SL, RP · Ost = neue Länder mit Berlin. */
export type Region = 'nord' | 'sued' | 'ost';
export type Hausart = 'efh' | 'mfh';

/** Eine Zahl des Katalogs: wie oft es diesen Wert eines Merkmals gibt, in % – für Häuser, auf die die Bedingungen zutreffen (leer: für alle). */
export interface Haeufigkeit { merkmal: string; wert: string | number; anteil: number; von: number | null; bis: number | null; landesteil: string; hausart: string; /** das Werk, ohne Fundstelle */ werk: string; fundstelle: string; /** Werk mit Fundstelle: „IWU … (Tabelle 23)“ */ quelle: string; stufe: Stufe }
export type Haeufigkeiten = Haeufigkeit[];
const ZAHL = /_(cm|m)$|^dachneigung_|^innenwand_je_bgf$/;   // Merkmale, deren Werte Maße sind
/** Die Häufigkeiten aus den Einträgen des Katalogs „Baualtersklassen“. */
export const haeufigkeitenAus = (eintraege: Werte[]): Haeufigkeiten => eintraege.filter((w) => w.merkmal && Number(w.anteil) >= 0).map((w) => ({ merkmal: String(w.merkmal), wert: ZAHL.test(String(w.merkmal)) ? Number(w.wert) : String(w.wert), anteil: Number(w.anteil),
  von: w.jahr_von == null ? null : Number(w.jahr_von), bis: w.jahr_bis == null ? null : Number(w.jahr_bis), landesteil: String(w.landesteil ?? ''), hausart: String(w.hausart ?? ''), werk: String(w.quelle ?? ''), fundstelle: String(w.fundstelle ?? ''), quelle: [String(w.quelle ?? ''), w.fundstelle && `(${String(w.fundstelle)})`].filter(Boolean).join(' '), stufe: (w.stufe === 'D' ? 'D' : 'C') as Stufe }));
/** Die Zahlen eines Merkmals unter genau diesen Bedingungen. */
const unter = (h: Haeufigkeiten, merkmal: string, o: { jahr?: number; landesteil?: string; hausart?: string } = {}) => h.filter((x) => x.merkmal === merkmal && x.landesteil === (o.landesteil ?? '') && x.hausart === (o.hausart ?? '')
  && (o.jahr == null ? x.von == null : x.von != null && x.von <= o.jahr && o.jahr <= x.bis!));

// ---------- Die Umgebung des Hauses: Zensus 2022 im Gitter von 1 km (Entscheidung von Matthias, 26.12.2026) ----------
// Womit geheizt wird und ob Häuser frei stehen, hängt am Ort: Am Essener Hauptbahnhof hängen 60 von 100 Wohngebäuden an der Fernwärme, zwei Kilometer
// weiter 2. Die Erhebung des IWU kennt dafür nur drei Landesteile. Der Auszug der Zelle (am Projekt, kern/zensus.ts) tritt deshalb zu den Häufigkeiten;
// seine Zahlen sind Anzahlen von Gebäuden, keine Prozente.
export const UMGEBUNG_ENERGIE = 'zensus_energie', UMGEBUNG_BAUWEISE = 'zensus_bauweise', BAUWEISE_LAND = 'zensus_bauweise_land';
/** Die Häufigkeiten, dazu was die Zelle der Baustelle zählt: je Baujahr-Klasse und Hausart die Energieträger, bei Ein- und Zweifamilienhäusern die Bauweise. */
export function mitUmgebung(h: Haeufigkeiten, auszug: unknown): Haeufigkeiten {
  const u = umgebungLesen(auszug);
  if (!u) return h;
  const fundstelle = `Gitterzelle ${u.zelle.replace(/^N(\d+)E(\d+)$/, 'N $1, E $2')}`, je = new Map<string, Haeufigkeit>();
  const zaehlen = (merkmal: string, wert: string, hausart: string, klasse: [number, number] | null, n: number) => { const k = [merkmal, wert, hausart, klasse?.[0]].join('|'), x = je.get(k);
    if (x) x.anteil += n; else je.set(k, { merkmal, wert, anteil: n, von: klasse?.[0] ?? null, bis: klasse?.[1] ?? null, landesteil: '', hausart, werk: ZENSUS_WERK, fundstelle, quelle: `${ZENSUS_WERK} (${fundstelle})`, stufe: 'C' }); };
  for (const x of zaehlungenLesen(u.z)) { const typ = ZENSUS_TYP[x.typ], klasse = ZENSUS_BAUJAHR[x.baujahr];
    if (!typ || !klasse) continue;
    zaehlen(UMGEBUNG_ENERGIE, ZENSUS_ENERGIE[x.energie]!, typ.hausart, klasse, x.n);
    if (typ.bauweise) zaehlen(UMGEBUNG_BAUWEISE, typ.bauweise, typ.hausart, klasse, x.n);
  }
  for (const [wert, n] of Object.entries(u.de)) if (n > 0) zaehlen(BAUWEISE_LAND, wert, 'efh', null, n);
  return [...h, ...je.values()];
}
/** Ab so vielen Häusern gilt eine Auszählung (eigene Festlegung, ohne Quelle – Entscheidung von Matthias, 26.12.2026); darunter wird gröber gezählt. */
export const MINDESTENS = 30;
const HAEUSER: Record<string, string> = { efh: 'Ein- und Zweifamilienhäusern', mfh: 'Mehrfamilienhäusern' };
const klasseText = ([von, bis]: [number, number]) => (von === 0 ? `bis ${bis}` : bis === 9999 ? `ab ${von}` : `${von} bis ${bis}`);
/** Was die Zelle zu einem Merkmal zählt – so fein wie möglich: Häuser dieser Art und Bauzeit, sonst dieser Art, sonst (`alle`) alle Wohngebäude der Zelle.
 *  Jede Stufe braucht MINDESTENS Häuser. Null: kein Auszug, oder die Zelle zählt zu wenige. */
function ausUmgebung(h: Haeufigkeiten, merkmal: string, jahr: number | undefined, hausart: Hausart, alle: boolean): { je: Map<string, number>; fundstelle: string; wovon: string } | null {
  const l = h.filter((x) => x.merkmal === merkmal), klasse = jahr == null ? undefined : ZENSUS_BAUJAHR.find(([von, bis]) => von <= jahr && jahr <= bis);
  const stufen: [(x: Haeufigkeit) => boolean, string][] = [...(klasse ? [[(x: Haeufigkeit) => x.hausart === hausart && x.von === klasse[0], `${HAEUSER[hausart]} der Baujahre ${klasseText(klasse)}`] as [(x: Haeufigkeit) => boolean, string]] : []),
    [(x) => x.hausart === hausart, HAEUSER[hausart]!], ...(alle ? [[() => true, 'Wohngebäuden'] as [(x: Haeufigkeit) => boolean, string]] : [])];
  for (const [passt, wovon] of stufen) {
    const je = new Map<string, number>(); let n = 0;
    for (const x of l) if (passt(x)) { je.set(String(x.wert), (je.get(String(x.wert)) ?? 0) + x.anteil); n += x.anteil; }
    if (n >= MINDESTENS) return { je, fundstelle: l[0]!.fundstelle, wovon: `${n} ${wovon}` };
  }
  return null;
}

/** Baualtersklassen der amtlichen Datenaufnahme im Wohngebäudebestand (Bekanntmachung vom 8.10.2020). Sie sind feiner als die der Erhebung
 *  (Katalog „Baualtersklassen“); jede liegt ganz in einer von dort. */
export const BAUALTER: { name: string; von: number; bis: number }[] = [
  { name: 'bis 1918', von: 0, bis: 1918 }, { name: '1919–1948', von: 1919, bis: 1948 }, { name: '1949–1957', von: 1949, bis: 1957 }, { name: '1958–1968', von: 1958, bis: 1968 },
  { name: '1969–1978', von: 1969, bis: 1978 }, { name: '1979–1983', von: 1979, bis: 1983 }, { name: '1984–1994', von: 1984, bis: 1994 }, { name: '1995–2001', von: 1995, bis: 2001 }, { name: 'ab 2002', von: 2002, bis: 9999 },
];
/** Die gröberen Klassen, die die Ansicht bis zum 22.12.2026 anbot – damit gespeicherte Angaben werden weiter gelesen. */
const BAUALTER_GROB = [{ name: 'bis 1948', von: 0, bis: 1948 }, { name: '1979–1994', von: 1979, bis: 1994 }, { name: 'ab 1995', von: 1995, bis: 9999 }];
/** Wann gebaut wurde: die Spanne, und ein Jahr mitten darin für alles, was an einem Jahr hängt (Häufigkeiten, Pauschalwerte). */
export interface Bauzeit { von: number; bis: number; jahr: number }
/** Bauzeit aus einem Baujahr (Zahl) oder dem Namen einer Baualtersklasse – null, wenn die Angabe nichts davon ist. */
export function bauzeit(wert: unknown): Bauzeit | null {
  if (typeof wert === 'number') return wert > 0 ? { von: wert, bis: wert, jahr: wert } : null;
  const k = [...BAUALTER, ...BAUALTER_GROB].find((x) => x.name === wert);
  return k ? { von: k.von, bis: k.bis, jahr: k.von === 0 ? k.bis - 8 : k.bis === 9999 ? k.von + 5 : Math.round((k.von + k.bis) / 2) } : null;
}

/** Aus Zahlen des Katalogs die Möglichkeiten einer Eigenschaft – jede mit ihrer Quelle. Gibt es die Eigenschaft nur unter einer Bedingung (NUR_WENN: die
 *  Dämmstärke nur bei gedämmtem Bauteil), gilt die Verteilung unter ihr. */
const verteilt = (element: string, eigenschaft: string, zeilen: Pick<Haeufigkeit, 'wert' | 'anteil' | 'quelle' | 'stufe'>[]): Aussage[] => {
  const summe = zeilen.reduce((s, x) => s + x.anteil, 0), nur = NUR_WENN[eigenschaft];
  return zeilen.filter((x) => x.anteil > 0).map((x) => ({ id: `${element}.${eigenschaft}=${x.wert}`, element, eigenschaft, wert: x.wert, stufe: x.stufe, quelle: x.quelle, zustand: 'bestand' as const, gewicht: x.anteil / summe,
    ...(nur ? { wenn: [{ eigenschaft: nur.eigenschaft, wert: nur.wert }], sonst: nur.sonst } : {}) }));
};
/** Ja oder nein, wo der Katalog nur das Ja nennt. */
const jaNein = (element: string, eigenschaft: string, ja: Haeufigkeit[]): Aussage[] => ja.flatMap((x) => verteilt(element, eigenschaft, [x, { ...x, wert: 'nein', anteil: 100 - x.anteil }]));
/** Hausart der Häufigkeiten aus der Erhebung der Nichtwohngebäude (IWU, ENOB:dataNWG). */
const NICHTWOHN = 'nwg';
/** Gebäudearten, für die sie gilt. Ein Wohn- und Geschäftshaus zählt weiter wie ein Wohngebäude, ebenso ein Haus ohne Angabe. */
const NICHTWOHNBAU = new Set(['buero', 'bildung', 'gesundheit', 'gewerbe', 'handel', 'tier', 'sonder', 'garage', 'landwirtschaft']);
export const istNichtwohnbau = (nutzung: unknown): boolean => NICHTWOHNBAU.has(String(nutzung ?? ''));
/** Ob ein Bauteil nachträglich gedämmt ist und, wenn ja, wie dick – nach dem Baujahr. Für Nichtwohngebäude gilt ihre eigene Erhebung, wo der Katalog sie
 *  nennt; wie dick gedämmt wurde, zählt sie nicht – dafür bleibt die der Wohngebäude. */
const gedaemmt = (h: Haeufigkeiten, element: string, jahr: number, ob: string, dicke: string, nichtwohn: boolean, merkmal = { ob, dicke }): Aussage[] => {
  const eigene = nichtwohn ? unter(h, merkmal.ob, { jahr, hausart: NICHTWOHN }) : [];
  return [...jaNein(element, ob, eigene.length ? eigene : unter(h, merkmal.ob, { jahr })), ...verteilt(element, dicke, unter(h, merkmal.dicke, { jahr }))];
};

/** Vorwissen zur Außenwand eines Gebäudes im Bestand: Bauart, ob schon gedämmt, und wenn ja wie dick. */
export const vorwissenAussenwand = (h: Haeufigkeiten, element: string, baujahr: number, region: Region, nichtwohn = false): Aussage[] =>
  [...verteilt(element, 'bauart', unter(h, 'bauart', { landesteil: region })), ...gedaemmt(h, element, baujahr, 'gedaemmt', 'daemmung_cm', nichtwohn)];
/** Vorwissen zur Verglasung nach Baujahr des Hauses. */
export const vorwissenFenster = (h: Haeufigkeiten, element: string, baujahr: number): Aussage[] => verteilt(element, 'verglasung', unter(h, 'verglasung', { jahr: baujahr }));
/** Vorwissen zum ausgebauten Steildach und zur obersten Geschossdecke unter kaltem Dach: ob gedämmt und wenn ja wie dick. Der Bericht zählt beide zusammen; er
 *  trennt sie nur für nachträglich gedämmte Altbauten, mit etwas dickerer Dämmung im Dach (13,5 gegen 12,5 cm). */
const DACH = { ob: 'dach_gedaemmt', dicke: 'dach_daemmung_cm' };
export const vorwissenDach = (h: Haeufigkeiten, element: string, baujahr: number, nichtwohn = false): Aussage[] => gedaemmt(h, element, baujahr, 'dach_gedaemmt', 'dach_daemmung_cm', nichtwohn, DACH);
export const vorwissenObersteDecke = (h: Haeufigkeiten, element: string, baujahr: number, nichtwohn = false): Aussage[] => gedaemmt(h, element, baujahr, 'ogd_gedaemmt', 'ogd_daemmung_cm', nichtwohn, DACH);
/** Vorwissen zur Decke über dem unbeheizten Keller: ob nachträglich gedämmt und wenn ja wie dick. */
export const vorwissenKellerdecke = (h: Haeufigkeiten, element: string, baujahr: number, nichtwohn = false): Aussage[] => gedaemmt(h, element, baujahr, 'kd_gedaemmt', 'kd_daemmung_cm', nichtwohn);

/** Wie oft Dachgeschoss oder Keller beheizt sind bzw. ob es einen Keller gibt, in % – je Hausart, für den Altbau bis 1978 und sonst über alle Baujahre. */
export const beheizung = (h: Haeufigkeiten, merkmal: 'dachgeschoss' | 'keller', baujahr: number, hausart?: Hausart): Record<string, number> => {
  const alt = unter(h, merkmal, { jahr: baujahr, hausart }); return Object.fromEntries((alt.length ? alt : unter(h, merkmal, { hausart })).map((x) => [String(x.wert), x.anteil]));
};

/** Mehrere Merkmale zugleich: Der Bericht nennt die Anteile nach Baualter, nach Landesteil und nach Hausart, aber nicht für alle drei zusammen.
 *  Zusammengerechnet ist, wie jedes Merkmal den Anteil an allen Gebäuden verschiebt – das setzt voraus, dass sie unabhängig voneinander wirken; geprüft hat
 *  das niemand. `gegen`: der Anteil der Häuser ohne (zu einem Katalog, der nur das Ja nennt). */
function zusammen(h: Haeufigkeiten, merkmal: string, wert: string | number, je: { jahr?: number; landesteil?: string; hausart?: string }, gegen = false): number {
  const lies = (o: Parameters<typeof unter>[2]) => { const x = unter(h, merkmal, o).find((y) => y.wert === wert); return x ? (gegen ? 100 - x.anteil : x.anteil) : null; }, alle = lies({});
  if (!alle) return 0;
  return ([['jahr', je.jahr], ['landesteil', je.landesteil], ['hausart', je.hausart]] as const).reduce((p, [k, w]) => { const x = w == null ? null : lies({ [k]: w }); return x == null ? p : (p * x) / alle; }, alle);
}
/** Die Quelle einer zusammengerechneten Zahl: das Werk mit allen Fundstellen des Merkmals, und dass es eine eigene Rechnung ist. */
const werkMitFundstellen = (h: Haeufigkeiten, merkmal: string) => { const l = h.filter((x) => x.merkmal === merkmal); return `${l[0]?.werk ?? ''} (${[...new Set(l.map((x) => x.fundstelle))].join(', ')})`; };
const gerechnet = (h: Haeufigkeiten, merkmal: string, womit: string) => `${werkMitFundstellen(h, merkmal)}, eigene Rechnung: ${womit} zusammen, als wirkten sie unabhängig`;
/** Hat jemand gezählt? Dann ist es Statistik, sonst nur eine Annahme (Belegstufe D des Katalogs). */
export const istStatistik = (h: Haeufigkeiten, quelle: string): boolean => h.some((x) => x.stufe === 'C' && !!x.werk && quelle.startsWith(x.werk));
/** Der Zensus zählt den Energieträger, nicht das Gerät: Welche Wärmeerzeuger der Erhebung des IWU zu einem Energieträger gehören (eigene Zuordnung –
 *  Etagenheizungen und Flüssiggas zum Gas, Öfen zu Holz und Kohle). Innerhalb eines Energieträgers verteilt das IWU. */
const ERZEUGER_ZU: Record<Energie, string[]> = { gas: ['gaskessel', 'etagenheizung', 'fluessiggas'], heizoel: ['oelkessel'], holz: ['holzkessel', 'oefen'], biomasse: ['andere_heizung'], umwelt: ['waermepumpe'], strom: ['stromheizung'], kohle: ['oefen'], fernwaerme: ['fernwaerme'] };
/** Vorwissen zum Wärmeerzeuger eines Wohngebäudes. Kennt das Projekt seine Umgebung (Zensus 2022, Stand Mai 2022), sagt sie den Energieträger – gezählt für
 *  Häuser dieser Art und Bauzeit im Quadratkilometer der Baustelle; die Erhebung des IWU verteilt ihn auf die Geräte. Sonst die Erhebung allein (Stand 2016:
 *  Seither sind Wärmepumpen dazugekommen und Ölkessel weniger geworden). */
export function vorwissenHeizung(h: Haeufigkeiten, element: string, baujahr: number, region: Region, hausart: Hausart): Aussage[] {
  const erhebung = gerechnet(h, 'heizung', 'Baualter, Landesteil und Hausart'), iwu = unter(h, 'heizung').map((x) => ({ ...x, quelle: erhebung, anteil: zusammen(h, 'heizung', x.wert, { jahr: baujahr, landesteil: region, hausart }) }));
  const u = ausUmgebung(h, UMGEBUNG_ENERGIE, baujahr, hausart, true);
  if (!u) return verteilt(element, 'heizung', iwu);
  const je = new Map<string, number>();
  for (const [energie, n] of u.je) { const dort = iwu.filter((x) => ERZEUGER_ZU[energie as Energie]?.includes(String(x.wert))), summe = dort.reduce((s, x) => s + x.anteil, 0);
    for (const x of dort) je.set(String(x.wert), (je.get(String(x.wert)) ?? 0) + n * (summe > 0 ? x.anteil / summe : 1 / dort.length)); }
  const quelle = `${ZENSUS_WERK}, ${u.fundstelle}: Energieträger der Heizung von ${u.wovon} (Stand Mai 2022) – auf die Wärmeerzeuger verteilt nach ${werkMitFundstellen(h, 'heizung')}, eigene Rechnung`;
  return verteilt(element, 'heizung', iwu.map((x) => ({ wert: x.wert, anteil: je.get(String(x.wert)) ?? 0, quelle, stufe: x.stufe })));
}
/** Womit in der Umgebung geheizt wird, in % – für die Anzeige neben der Annahme: [Energieträger, Anteil], der häufigste zuerst. */
export function energieDerUmgebung(h: Haeufigkeiten, baujahr: number | undefined, hausart: Hausart): { wovon: string; fundstelle: string; anteile: [string, number][] } | null {
  const u = ausUmgebung(h, UMGEBUNG_ENERGIE, baujahr, hausart, true), n = u ? [...u.je.values()].reduce((s, x) => s + x, 0) : 0;
  return u ? { wovon: u.wovon, fundstelle: u.fundstelle, anteile: [...u.je].map(([k, x]): [string, number] => [ENERGIE_TITEL[k as Energie] ?? k, (100 * x) / n]).sort((a, b) => b[1] - a[1]) } : null;
}
/** Eine Zahl der Erhebung auf einen neueren Stand gebracht: `merkmal`_heute sagt, wie oft es die Anlage in Häusern dieser Art jetzt gibt. Fortgeschrieben wird die
 *  Chance (ja zu nein), für jedes Baujahr und jeden Landesteil mit demselben Faktor – der neuere Stand kennt beide nicht (eigene Rechnung). */
function fortgeschrieben(h: Haeufigkeiten, merkmal: string, hausart: Hausart, ja: number, nein: number): { ja: number; quelle: string } | null {
  const [neu, alt] = [`${merkmal}_heute`, merkmal].map((m) => unter(h, m, { hausart }).find((x) => x.wert === 'ja')); if (!neu || !alt || !(ja > 0) || !(nein > 0)) return null;
  const chance = (p: number) => p / (100 - p), neueChance = (ja / nein) * (chance(neu.anteil) / chance(alt.anteil));
  return { ja: (100 * neueChance) / (1 + neueChance), quelle: `${gerechnet(h, merkmal, 'Baualter, Landesteil und Hausart')}, fortgeschrieben mit ${neu.quelle}` };
}
/** Vorwissen zu Lüftung, Solarthermie und Photovoltaik eines Wohngebäudes – zusammengerechnet wie beim Wärmeerzeuger. */
export function vorwissenAnlagen(h: Haeufigkeiten, element: string, baujahr: number, region: Region, hausart: Hausart): Record<'lueftung' | 'solarthermie' | 'photovoltaik', Aussage[]> {
  const je = { jahr: baujahr, landesteil: region, hausart };
  // eine Anlage, von der der Katalog sagt, wie oft es sie gibt: der Rest hat keine; `arten`: worauf sich die vorhandenen verteilen
  const solar = (merkmal: string, arten: [string, number][]) => unter(h, merkmal).flatMap((x) => { const ja0 = zusammen(h, merkmal, 'ja', je), nein0 = zusammen(h, merkmal, 'ja', je, true), neu = fortgeschrieben(h, merkmal, hausart, ja0, nein0);
    const z = { ...x, quelle: neu?.quelle ?? gerechnet(h, merkmal, 'Baualter, Landesteil und Hausart') }, ja = neu?.ja ?? ja0;
    return verteilt(element, merkmal, [{ ...z, wert: 'keine', anteil: neu ? 100 - neu.ja : nein0 }, ...arten.map(([wert, teil]) => ({ ...z, wert, anteil: ja * teil }))]); });
  return { lueftung: verteilt(element, 'lueftung', unter(h, 'lueftung').map((x) => ({ ...x, quelle: gerechnet(h, 'lueftung', 'Baualter und Hausart'), anteil: zusammen(h, 'lueftung', x.wert, { jahr: baujahr, hausart }) }))),
    solarthermie: solar('solarthermie', unter(h, 'solarthermie_zweck').map((x) => [String(x.wert), x.anteil / 100])), photovoltaik: solar('photovoltaik', [['pv', 1]]) };
}

/** Drempelhöhe (Rohbau, in m) nach Bauepoche: Spannen einer Übersicht, keine Statistik (Stufe D). Im fertigen Zustand gehen durch den Fußbodenaufbau noch
 *  etwa 15 bis 20 cm ab; für die Wandfläche zählt das Rohbaumaß. */
export const vorwissenDrempel = (h: Haeufigkeiten, element: string, baujahr: number): Aussage[] => verteilt(element, 'drempel_m', unter(h, 'drempel_m', { jahr: baujahr }));
/** Übliche Neigung je Dachform (Satteldach, Walmdach, Pultdach), solange niemand sie festgestellt hat – keine Statistik. */
export const dachneigungen = (h: Haeufigkeiten): Record<string, Haeufigkeit> => Object.fromEntries(h.filter((x) => x.merkmal.startsWith('dachneigung_')).map((x) => [x.merkmal.slice('dachneigung_'.length), x]));
/** Wie viel Innenwand ein Haus je m² Brutto-Grundfläche hat (Planungskennwert) – für den Neubau, solange kein Grundriss dasteht. */
export const INNENWAND = 'innenwand_je_bgf';
export const innenwandKennwert = (h: Haeufigkeiten): Haeufigkeit | undefined => h.find((x) => x.merkmal === INNENWAND);
/** Vorwissen, wie viele Nachbarhäuser direkt angrenzen – danach richtet sich, wie viel Außenwand ein Haus hat. */
export function vorwissenNachbarn(h: Haeufigkeiten, element: string, hausart: Hausart, baujahr?: number): Aussage[] {
  const iwu = unter(h, 'nachbarn', { hausart }), anteil = (wert: string) => iwu.find((x) => x.wert === wert)?.anteil ?? 0;
  // die Umgebung: Der Zensus zählt bei Ein- und Zweifamilienhäusern freistehende, Doppelhaushälften und Reihenhäuser – zu Mehrfamilienhäusern sagt er dazu nichts
  const u = hausart === 'efh' && iwu.length ? ausUmgebung(h, UMGEBUNG_BAUWEISE, baujahr, hausart, false) : null;
  if (!u) return verteilt(element, 'nachbarn', iwu);
  // Ein Reihenhaus hat ein Nachbarhaus (am Ende) oder zwei. Wie viele am Ende stehen, zählt niemand – gerechnet aus beiden Quellen für ganz Deutschland:
  // Die Erhebung nennt, wie viele Häuser genau ein Nachbarhaus haben; ohne die Doppelhaushälften des Zensus bleiben die Reihenendhäuser.
  const land = (wert: string) => h.find((x) => x.merkmal === BAUWEISE_LAND && x.wert === wert)?.anteil ?? 0, alle = land('frei') + land('doppel') + land('reihe');
  const ende = alle > 0 ? Math.max(0, anteil('eins') - (100 * land('doppel')) / alle) : 0, mitte = anteil('zwei'), amEnde = ende + mitte > 0 ? ende / (ende + mitte) : 0;
  const reihe = u.je.get('reihe') ?? 0, stufe = iwu[0]!.stufe;
  const quelle = `${ZENSUS_WERK}, ${u.fundstelle}: Bauweise von ${u.wovon} (Stand Mai 2022) – Reihenhäuser auf End- und Mittelhäuser verteilt nach ${iwu[0]!.quelle}, eigene Rechnung`;
  return verteilt(element, 'nachbarn', [['frei', u.je.get('frei') ?? 0], ['eins', (u.je.get('doppel') ?? 0) + reihe * amEnde], ['zwei', reihe * (1 - amEnde)]].map(([wert, n]) => ({ wert: wert as string, anteil: n as number, quelle, stufe })));
}
