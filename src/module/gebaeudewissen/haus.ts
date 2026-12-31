// Gebäudewissen – das Haus für die Rechnung. Aus dem Gebäude, den gespeicherten Aussagen und dem Vorwissen (Häufigkeiten je Bauzeit)
// entstehen die Elemente und Aussagen, mit denen der Rechenkern rechnet; aus den Daten der Kataloge (Positionen, Bauteilvorlagen,
// Bestandsaufbauten, Baustoffe) sein Katalog. Reine Funktionen ohne Datenbank und ohne KI: Die Ansicht und der Server (der die Bauteile
// des Gebäudemodells aus dem Gebäudewissen nachführt) rufen dieselben auf – so rechnen beide mit demselben Haus.
// Die Flächen eines Wohngebäudes kommen aus dem Flächenschätzverfahren des IWU (flaechen.ts, Stufe C), die anderer Gebäude aus den eigenen
// Richtwerten der Größenschätzung (schaetzung.ts, Stufe D: ohne Quelle) – ein Plan und das 3D-Gebäudemodell des Landes gehen vor.
import { arbeitszeit } from '../kataloge/umrechnung';
import { LEUTE, STUNDEN_JE_TAG } from '../bauzeitenplan/arbeiten';   // Annahme für die Dauer, dieselbe wie im Terminplan – der Zeitansatz (h je Einheit) kommt aus der Position
import type { Werte } from '../../kern/modell';
import { SEITEN } from '../../kern/massenmodell';
import { pruefsumme } from '../../kern/pruefsumme';
import { alleCodes, vorlageLesen, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { DG_ANTEIL, KELLERHOEHE, nutzanteil, schaetzen } from '../gebaeudemodell/schaetzung';
import type { Stoff } from '../waermeschutz/physik';
import { BIBLIOTHEK, aussagenAusZeilen, geltung, schwaechster, sonstText, wennText, type Aussage, type BelegDaten, type Stufe, type Zustand } from './aussagen';
import { bestandLesen, vorwissenBauteil, vorwissenBestand, type Bestandsbauart, type Bestandsbibliothek } from './bestand';
import { bauzeit, beheizung, istNichtwohnbau, istStatistik, vorwissenAnlagen, vorwissenAussenwand, vorwissenDach, vorwissenDrempel, vorwissenFenster, vorwissenHeizung, vorwissenKellerdecke, vorwissenNachbarn, vorwissenObersteDecke, dachneigungen, innenwandKennwert, INNENWAND, type Bauzeit, type Haeufigkeiten, type Hausart, type Region } from './haeufigkeiten';
import { dach, type Dachform } from './dach';
import { FASSADENSTOFFE, fassadenvorlagen } from './fassadenstoff';
import { QUELLE_FAELLE, type Annahme, type Fall } from './faelle';
import { LEIBUNG, LEIBUNG_JE_M2, LEIBUNG_M, leibungVon } from './sockel';
import { GESCHOSSHOEHE, HOEHE, SOCKEL, SOCKEL_HOEHE, SOCKEL_LAGE, VORLAGE_SOCKEL } from './sockel';
import { BODENFLAECHE, DACHGESCHOSS_ANTEIL, DACHSCHRAEGE, FASSADE, GESCHOSSANTEIL, NACHBARN, QUELLE_FLAECHEN, WOHNUNGSANTEIL, flaechenAnnahmen, wohnflaecheVon, wohnhausFlaechen, type Nachbarschaft } from './flaechen';
import { WERT } from './namen';
import { schadstoffregelnAus, type Befunde, type Verdachtsregel } from './schadstoffe';
import type { Preisstreuung } from './preisstreuung';
import { BAUSTOFF, waermeleitstufe } from './stoffe';
import { ANLAGEN, istAnlage, type Anlage } from './technik';
import { KERNDAEMMUNG, ortElement, type Element, type Katalog, type Preis, type Zielort } from './wand';
import { BRUTTO, FLAECHE, GEDECKT, IM_PLAN } from './groessen';
import type { PlanTeil, Planmasse } from './plan';
import { ABGESCHALTET, ALTES_DACH, imHaus, istAufstockung, mitAufstockung, ohneHinfaelliges, teilAlsNeubau, type Anbau, type Unterbau } from './anbau';
import { innenElemente, ortsziele, type Huellteil, type Innenstand, type Ortsziel } from './innen';
import { ALS_ANGABE, NASSRAUM, OBERSTE_DECKE, QUELLE_NEUBAU, entschiedenAus, istNeubau, koerperArt, neuEigenschaft, neubauAnnahmen, neuelement, neuteile, obersteDecke, passende, programmFlaeche, programmLesen, schichtenVon, UEBERSTAND, type Aufsatz, type Baukoerper, type Neuteil, type Neuvorlage } from './neubau';
import { HAUSMASS } from './hausmass';
import { NICHTS_IM_PLAN, dachHuelleLesen, huelleLesen, type Gelesen } from './planwand';
import { rund2, rundAuf } from '../../kern/werttext';

// Die Positionen der Baudaten, mit denen gerechnet wird (Positionsdatenbank, nach Nummer): Gerüst, Fensterbank schmal/breit.
export const GERUEST = '001.01.001.02001', BANK_SCHMAL = '022.03.001.01001', BANK_BREIT = '022.03.001.02001';
/** Die Fensterbank außen zur Dämmstärke: ab mehr als 14 cm die mit der größeren Ausladung. */
export const bankFuer = (cm: number) => (cm > 14 ? BANK_BREIT : BANK_SCHMAL);
/** Fensterfläche ÷ Höhe = Breite, wo der Plan die Breite nicht nennt (eigener Richtwert). */
export const BANK_HOEHE = 1.3;
// Die Außenwand rechnet aus zwei Bauteilvorlagen des Katalogs – ihre Schichten, Varianten und Positionen kommen von dort:
export const VORLAGE_WDVS = '335.01', VORLAGE_RUECKBAU = '394.07';   // „WDVS EPS“ und „Rückbau WDVS/Fassade“
// … die Fenster aus zwei weiteren: „Fenstertausch Bestand“ (je Stück) und „Fenster ausbauen“
export const VORLAGE_FENSTER = '334.15', VORLAGE_FENSTERAUSBAU = '394.14';
// … das Dach von innen aus „Dachausbau Schräge kompakt“: Dämmung zwischen den Sparren, Dampfbremse, Unterkonstruktion und Bekleidung in einer Position
export const VORLAGE_DACHSCHRAEGE = '364.03', VORLAGE_DACHRUECKBAU = '394.06';   // „Rückbau Dachaufbau“: nur für die alte Dämmung, wenn ein Schadstoff darin nachgewiesen ist
// … die Kellerdecke von unten aus „Kellerdeckendämmung“, eine vorhandene Dämmung geht nach „Dämmung ausbauen“
export const VORLAGE_KELLERDECKE = '354.07', VORLAGE_DAEMMUNG_AB = '394.16';
/** Alle Vorlagen, mit denen gerechnet wird – Ansicht und Server lesen genau diese. */
export const VORLAGEN = [VORLAGE_WDVS, ...Object.values(FASSADENSTOFFE).map((s) => s.vorlage), VORLAGE_RUECKBAU, VORLAGE_FENSTER, VORLAGE_FENSTERAUSBAU, VORLAGE_DACHSCHRAEGE, VORLAGE_DACHRUECKBAU, VORLAGE_KELLERDECKE, VORLAGE_DAEMMUNG_AB, VORLAGE_SOCKEL, ...new Set(Object.values(ANLAGEN).flatMap((a) => Object.values(a.vorlagen)))];
// Dach, was nicht aus der Vorlage kommt: von innen der Rückbau der alten Bekleidung mit Dämmung; von außen Dachfang, Rückbau Deckung,
// Aufsparrendämmung PIR 140 mm, Konterlattung, Lattung, Tonziegel – jeweils die Positionen „Bestand“ für mittlere Neigung
export const DACH_INNEN = { rueckbau: '039.06.004.01003' };
export const DACH_AUSSEN = { fang: '001.01.007.01001', rueckbau: '394.06.001', daemmung: '016.03.004.01003', konterlattung: '016.02.003.01003', lattung: '020.01.003.01002', eindeckung: '020.02.001.01020' };
export const OGD: Record<number, string> = { 16: '016.03.006.01001', 24: '016.03.006.02001' };   // Dämmung oberste Geschossdecke begehbar, 160 / 240 mm
/** So viele plausible Gebäude werden je Bereich höchstens durchgerechnet – in der Ansicht und am Server dieselbe Zahl: Beide führen dann
 *  dasselbe Gebäude als das wahrscheinlichste. */
export const VARIANTEN = 256;

/** Eine Position der Baudaten mit ihrem Zeitansatz. */
export type KatPos = Preis & { stunden: number; genauigkeit: string };
export type Vorlagen = Katalog['vorlagen'];
/** Die Bestandsaufbauten des Katalogs, wie sie dort stehen: Außenwände je Bauart, Fenster je Verglasung, Kellerdecke und Boden. */
export interface Bestandsvorlagen { wand: Record<string, VorlageDaten>; fenster?: Record<string, VorlageDaten>; unten?: Record<string, VorlageDaten>; oben?: Record<string, VorlageDaten>; /** wann mit einem Schadstoff zu rechnen ist (ab Fassung 3) */ schadstoffe?: Verdachtsregel[] }
/** Was aus den Katalogen gebraucht wird: Positionen nach Nummer, die Vorlagen des Baukastens, die Bestandsaufbauten, die Baustoffe nach Kennung. */
export interface Katalogdaten { positionen: Map<string, KatPos>; vorlagen: Vorlagen | null; bestand: Bestandsvorlagen; baustoffe: Record<string, Stoff>; /** wie oft es was im Bestand gibt (Katalog „Baualtersklassen“) */ haeufigkeiten: Haeufigkeiten; /** wie weit Angebotspreise streuen – der Server braucht es nicht: Welches Gebäude das wahrscheinlichste ist, hängt an keinem Preis */ markt?: Preisstreuung | null }

/** Alle Positionsnummern, die die Rechnung braucht – die festen und die, die die Vorlagen nennen. */
export const positionsnummern = (vorlagen: Vorlagen | null): string[] => {
  return [...new Set([GERUEST, KERNDAEMMUNG, LEIBUNG, BANK_SCHMAL, BANK_BREIT, ...Object.entries(vorlagen ?? {}).flatMap(([name, v]) => (name === 'bau' ? Object.values(v as Record<string, Neuvorlage>).map((x) => x.daten) : istAnlage(name) || name === 'fassade' ? Object.values(v as Record<string, VorlageDaten>) : [v as VorlageDaten])).flatMap((v) => alleCodes(v)),
    ...Object.values(OGD), ...Object.values(DACH_INNEN), ...Object.values(DACH_AUSSEN)])];
};
/** Ab Fassung 2 des Bauteil-Baukastens sagt jede Rückbau-Variante, welche Schichten sie abdeckt – ohne das findet der Rückbau seine Variante nicht. */
export const baukastenVeraltet = (vorlagen: Vorlagen | null): boolean => !!vorlagen && !vorlagen.rueckbauFassade.schichten.some((s) => s.optionen.some((o) => o.deckt));
/** Ab Fassung 2 kennt der Katalog der Baustoffe alle Rechenwerte, die die Rechnung selbst nennt (auch die amtlichen für vorhandene Dämmung). */
export const baustoffeVeraltet = (baustoffe: Record<string, Stoff>): boolean => Object.values(BAUSTOFF).some((k) => !baustoffe[k]);
/** Die Bestandsaufbauten, für die Bauzeit des Hauses gelesen: was damals üblich war, und der amtliche Pauschalwert dieser Zeit. */
export const bestandFuer = (roh: Bestandsvorlagen | undefined, zeit: Bauzeit | null): Bestandsbibliothek | null => {
  if (!zeit || !Object.keys(roh?.wand ?? {}).length) return null;
  const lies = (je: Record<string, VorlageDaten>): Record<string, Bestandsbauart> => Object.fromEntries(Object.entries(je).map(([art, v]) => [art, bestandLesen(v, zeit)]));
  return { wand: lies(roh!.wand), ...(Object.keys(roh!.fenster ?? {}).length ? { fenster: lies(roh!.fenster!) } : {}),
    ...(roh!.unten?.kellerdecke && roh!.unten.boden ? { unten: lies(roh!.unten) as NonNullable<Bestandsbibliothek['unten']> } : {}),
    ...(roh!.oben?.dach && roh!.oben.decke ? { oben: lies(roh!.oben) as NonNullable<Bestandsbibliothek['oben']> } : {}) };
};

// ---------- Lesen aus den Katalogen: dieselben Funktionen in der Ansicht (Einträge über die Nachschlage-Adressen) und am Server (aus der Datenbank) ----------
/** Positionen nach Nummer aus Einträgen der Positionsdatenbank (Katalog „position“ – dieselbe Quelle wie die Kostenberechnung, damit die
 *  Bauteile im Gebäudemodell kosten, was hier gerechnet wird). Ein Eintrag ohne mittleren Preis zählt nicht.
 *  `faktor`: Preis heute ÷ Katalogpreis – in der Oberfläche die Umrechnung, die überall für Katalogpreise gilt (Baupreisindex, Regionalfaktor,
 *  Verrechnungslöhne des Büros: ui/umrechnung.ts). Ohne: Katalogpreise – so rechnet der Server, der nur wissen muss, welches Gebäude das
 *  wahrscheinlichste ist und was an ihm zu tun ist; das hängt an keinem Preis. */
export function positionenAus(eintraege: Iterable<Werte | undefined>, faktor: (w: Werte) => number = () => 1): Map<string, KatPos> {
  const je = new Map<string, KatPos>();
  for (const w of eintraege) {
    const mittel = Number(w?.ep_mittel);
    if (!w || !(mittel > 0)) continue;
    const f = faktor(w);
    je.set(String(w.code), { code: String(w.code), kurz: String(w.kurz ?? ''), einheit: String(w.einheit ?? ''), von: (Number(w.ep_von) || mittel) * f, mittel: mittel * f, bis: (Number(w.ep_bis) || mittel) * f,
      stunden: arbeitszeit(w), genauigkeit: String(w.genauigkeit ?? ''), ...((l) => (l ? { lambda: l } : {}))(waermeleitstufe(`${String(w.kurz ?? '')} ${String(w.grundtext ?? '')}`)) });
  }
  return je;
}
/** Die Nummern der Vorlagen, die gelesen werden müssen – `mehr`: dazu die, aus denen ein Neubau entsteht oder der Ausbau im Bestand erneuert wird. */
export const vorlagenNummern = (mehr: string[] = []): string[] => [...new Set([...VORLAGEN, ...mehr])];
/** Die Vorlagen aus Einträgen des Katalogs „Bauteilvorlagen“ – die der Außenwand müssen da sein, ohne die der Fenster gibt es keine Fensterrechnung. `veraltet`: der Baukasten ist älter als Fassung 2. */
export function vorlagenAus(eintraege: Werte[], mehr: string[] = []): { vorlagen: Vorlagen | null; veraltet: boolean } {
  const lies = (code: string): VorlageDaten | null => { const w = eintraege.find((x) => x.code === code); return w ? vorlageLesen(w.aufbau) : null; };
  const wdvs = lies(VORLAGE_WDVS), rueckbauFassade = lies(VORLAGE_RUECKBAU), fenstertausch = lies(VORLAGE_FENSTER), fensterausbau = lies(VORLAGE_FENSTERAUSBAU), dachschraege = lies(VORLAGE_DACHSCHRAEGE), dachRueckbau = lies(VORLAGE_DACHRUECKBAU), kellerdecke = lies(VORLAGE_KELLERDECKE), daemmungRueckbau = lies(VORLAGE_DAEMMUNG_AB), sockel = lies(VORLAGE_SOCKEL);
  // die Anlagen: was neu kommen kann, soweit der Baukasten die Vorlage hat
  const anlagen = Object.fromEntries((Object.keys(ANLAGEN) as Anlage[]).flatMap((a) => { const v = Object.entries(ANLAGEN[a].vorlagen).flatMap(([wert, code]) => { const x = lies(code); return x ? [[wert, x]] : []; }); return v.length ? [[a, Object.fromEntries(v)]] : []; })) as Partial<Record<Anlage, Record<string, VorlageDaten>>>;
  return { vorlagen: wdvs && rueckbauFassade ? { wdvs, fassade: fassadenvorlagen(lies), rueckbauFassade, ...(fenstertausch && fensterausbau ? { fenstertausch, fensterausbau } : {}), ...(dachschraege ? { dachschraege } : {}), ...(dachRueckbau ? { dachRueckbau } : {}), ...(kellerdecke && daemmungRueckbau ? { kellerdecke, daemmungRueckbau } : {}), ...(sockel ? { sockel } : {}), ...anlagen,
    ...(mehr.length ? { bau: { [OBERSTE_DECKE]: obersteDecke(OGD), ...Object.fromEntries(eintraege.filter((w) => mehr.includes(String(w.code))).map((w): [string, Neuvorlage] => [String(w.code), { name: String(w.name ?? w.code).replace(/ je (m²|m|St)( .*)?$/, ''), einheit: String(w.einheit ?? ''), daten: vorlageLesen(w.aufbau) }])) } } : {}) } : null, veraltet: baukastenVeraltet(rueckbauFassade ? { wdvs: wdvs ?? rueckbauFassade, rueckbauFassade } : null) };
}
/** Die Bestandsaufbauten aus Einträgen des Katalogs „Bestandsaufbauten nach Baualter“ – das Feld „Bauart“ nennt bei der Außenwand die Bauart, beim Fenster die Verglasung. */
export function bestandsaufbautenAus(eintraege: Werte[]): Bestandsvorlagen {
  const je = (bauteil: string): Record<string, VorlageDaten> => Object.fromEntries(eintraege.filter((w) => w.bauteil === bauteil && w.bauart).map((w) => [String(w.bauart), vorlageLesen(w.aufbau)]));
  return { wand: je('Außenwand'), fenster: je('Fenster'), unten: { ...je('Kellerdecke'), ...je('Boden') }, oben: { ...je('Dach'), ...je('Oberste Decke') }, schadstoffe: schadstoffregelnAus(eintraege) };
}

/** Der Katalog des Rechenkerns aus den Daten der Kataloge. null: Es fehlt etwas, ohne das sich nicht rechnen lässt (Vorlagen, Gerüst,
 *  Fensterbank, Bestandsaufbauten dieser Bauzeit, die Häufigkeiten oder die Baustoffe). `befunde`: was zu Schadstoffen festgestellt ist.
 *  `neubau`: Es gibt keinen Bestand und keine Bauzeit – dafür die Vorlagen, aus denen gebaut wird. */
export function katalogAus(d: Katalogdaten, zeit: Bauzeit | null, befunde: Befunde = {}, neubau = false): Katalog | null {
  const q = d.positionen, vorlagen = d.vorlagen, geruest = q.get(GERUEST), schmal = q.get(BANK_SCHMAL), breit = q.get(BANK_BREIT), bestand = neubau ? (d.vorlagen?.bau ? { wand: {} } : null) : bestandFuer(d.bestand, zeit);
  if (!vorlagen || baukastenVeraltet(vorlagen) || !geruest || !schmal || !bestand || baustoffeVeraltet(d.baustoffe) || !d.haeufigkeiten.length) return null;
  const jeTag = (stunden: number, anteil = 1) => (stunden > 0 ? (LEUTE * STUNDEN_JE_TAG) / (stunden * anteil) : 0);
  const preis = (code: string): Preis | null => { const x = q.get(code); return x ? { ...x, jeTag: jeTag(x.stunden) || undefined } : null; };
  const mitTag = <T extends Record<string, string>>(codes: T): { [K in keyof T]: Preis } | null => {
    const aus: Record<string, Preis> = {};
    for (const [name, code] of Object.entries(codes)) { const x = preis(code); if (!x) return null; aus[name] = x; }
    return aus as { [K in keyof T]: Preis };
  };
  // Zeitansatz der ersten Position einer Schicht der Vorlage – der Rückhalt, falls die Positionen eines Schritts keinen eigenen haben
  const zeitVon = (v: VorlageDaten, schicht: RegExp) => q.get(v.schichten.find((x) => schicht.test(x.name))?.optionen.find((o) => o.teile.length)?.teile[0]?.[0] ?? '')?.stunden ?? 0;
  const innen = mitTag(DACH_INNEN), aussen = mitTag(DACH_AUSSEN);
  return { stoffe: d.baustoffe, ...(d.markt ? { markt: d.markt } : {}), bestand, schadstoffe: d.bestand.schadstoffe ?? [], befunde, preis, vorlagen, ...(innen && aussen ? { dach: { innen, aussen: { cm: 14, ...aussen } } } : {}), deckendaemmung: (cm) => q.get(OGD[cm] ?? '') ?? null, ...((p) => (p ? { leibung: p } : {}))(preis(LEIBUNG)), geruest, fensterbank: (cm) => (bankFuer(cm) === BANK_BREIT && breit ? breit : schmal),
    // Gerüst: zwei Drittel des Zeitansatzes für den Aufbau, ein Drittel für den Abbau (Annahme)
    leistungen: { geruestAuf: { schluessel: 'ga', name: 'Gerüst stellen', leistungswert: jeTag(geruest.stunden, 2 / 3) }, rueckbau: { schluessel: 'r', name: 'Altes WDVS zurückbauen', leistungswert: jeTag(zeitVon(vorlagen.rueckbauFassade, /fassade/i)) }, wdvs: { schluessel: 'w', name: 'Dämmung ansetzen, armieren, putzen', leistungswert: jeTag(zeitVon(vorlagen.wdvs, /dämm/i) || 0.88) },
      fensterbank: { schluessel: 'f', name: 'Fensterbänke setzen', leistungswert: jeTag(schmal.stunden) }, geruestAb: { schluessel: 'gb', name: 'Gerüst abbauen', leistungswert: jeTag(geruest.stunden, 1 / 3) },
      ...(q.get(OGD[16]!) ? { deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: jeTag(q.get(OGD[16]!)!.stunden) } } : {}) },
    bedingungen: ['Baustelleneinrichtung', 'Schutz von Fenstern und Belägen', 'Anschlüsse an Dach und Bestand nach Aufwand', 'Entsorgung'] };
}

/** Was an der Hülle gespeichert ist, zum Nachschlagen: die Aussage zu einer Eigenschaft in einem Zustand, und ihr Wort. `gemeint`: der Zustand, wenn keiner
 *  genannt ist – ein Neubau hat nur den geplanten. */
export function gespeichertes(zeilen: { id: string; werte: Werte }[], gemeint: 'bestand' | 'ziel' = 'bestand') {
  const eigene = (eig: string, zustand: string = gemeint) => zeilen.find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand);
  const wort = (eig: string) => String(eigene(eig)?.werte.wort ?? '');
  return { eigene, wort, zeit: bauzeit(Number(eigene('baujahr')?.werte.zahl) || wort('baujahr')), region: (wort('landesteil') || 'nord') as Region };
}

/** Die Aussagen, die jemand zum Gebäude gesagt hat – ohne die Annahmen, die das Programm aus den Bibliotheken führt. Gibt es zu einer Eigenschaft mehrere
 *  (die Neigung vom Ortstermin und die aus dem 3D-Gebäudemodell des Landes), steht die geltende vorn: Wer nachschlägt, findet sie. */
export function eigeneZeilen<Z extends { id: string; werte: Werte }>(zeilen: Z[], belege: Map<string, BelegDaten>): Z[] {
  const eigen = zeilen.filter((z) => !belege.get(String(z.werte.beleg ?? ''))?.kennung?.startsWith(BIBLIOTHEK)), je = new Map<string, Z[]>();
  for (const z of eigen) { const k = `${String(z.werte.eigenschaft)}|${String(z.werte.zustand)}`, l = je.get(k); if (l) l.push(z); else je.set(k, [z]); }
  const vorn = new Set([...je.values()].flatMap((l) => { if (l.length < 2) return []; const a = aussagenAusZeilen(l, belege), g = a[0] ? geltung(a, a[0].element, a[0].eigenschaft, a[0].zustand).gilt : null; return g ? [g.id] : []; }));
  return vorn.size ? [...eigen.filter((z) => vorn.has(z.id)), ...eigen.filter((z) => !vorn.has(z.id))] : eigen;
}

/** Das Gebäude, wie es im Zustand `zustand` beschrieben ist: Was „Wissen“ zu Dachgeschoss, Dachform, Keller, Nachbarhäusern und Tragwerk als Aussage kennt, geht vor
 *  der Angabe am Gebäude; Wärmeerzeuger und Lüftung gibt es nur als Aussage. Für alle, die das Haus im Ganzen beschreiben (Kostenrahmen, Bauantrag). `zeilen`: die Aussagen am Gebäude ohne Träger. */
export function gebaeudeMitAussagen(g: Werte, zeilen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>, zustand: Zustand): Werte {
  const a = aussagenAusZeilen(eigeneZeilen(zeilen, belege), belege), gilt = (eig: string) => { const x = a.find((y) => y.eigenschaft === eig); return x ? geltung(a, x.element, eig, zustand).gilt?.wert : undefined; };
  const unten = gilt('unter_eg'), aus: Werte = { ...g };
  for (const eig of ['dach_oben', 'dachform', 'nachbarn'] as const) { const w = gilt(eig); if (w != null) aus[eig] = String(w); }
  for (const [feld, { teil, wege }] of Object.entries(ALS_ANGABE)) { const w = gilt(feld) ?? wege[String(gilt(neuEigenschaft(teil)))]; if (w != null) aus[feld] = String(w); }
  const volle = Number(gilt('geschosszahl')); if (volle > 0) aus.geschosszahl = volle;
  if (unten === 'kein_keller') aus.keller = 'ohne'; else if ((unten != null || gilt('keller_da') === 'ja') && (!g.keller || g.keller === 'ohne')) aus.keller = 'vorhanden';
  return aus;
}

export const LANDESMODELL = 'landesmodell';   // Kennung des Belegs: 3D-Gebäudemodell des Landes
export { HAUSMASS };

/** Hat niemand die Dachform gesagt, wird mit einem Satteldach gerechnet (Aussage der Stufe D) – auch wenn schon feststeht, was über dem obersten Geschoss liegt. Ohne geneigtes Dach: leer. */
export const dachformUeblich = (dachOben: string): string => (['ausgebaut', 'kalt'].includes(dachOben) ? 'sattel' : '');

/** Was die Rechnung vom Gebäude vorab braucht: die Schätzung der Größe, je oberirdischem Geschoss eine Wand, das Dach, Bauzeit und Landesteil.
 *  `eigen`: die Aussagen, die jemand gesagt hat (ohne Annahmen); `fall`: was für einen von mehreren möglichen Fällen angenommen wird (faelleAus). null: Die
 *  Angaben zum Gebäude reichen für eine Schätzung nicht. */
function grundlagen(g: Werte, eigen: { id: string; werte: Werte }[], h: Haeufigkeiten, plan?: Planmasse, fall: Annahme = {}) {
  // ein Neubau: Seine Größe ist das Flächenprogramm, gesagt ist alles für den geplanten Zustand
  const neu = istNeubau(g);
  // eine Aufstockung hat die Grundfläche des Hauses darunter – ihre Räume sagen nur, was darin entsteht
  const auf = g.auf ? JSON.parse(String(g.auf)) as Aufsatz : null;
  if (neu) g = { ...g, wohnflaeche: auf ? null : programmFlaeche(programmLesen(g.programm)), grundflaeche: auf ? g.grundflaeche ?? null : null, bgf: null };
  const { eigene, wort, zeit, region } = gespeichertes(eigen, neu ? 'ziel' : 'bestand');
  // wie viele volle Geschosse: hier gesagt (ein Plan zeigt sie, planhaus.ts) – sonst die Angabe am Gebäude
  const volle = Number(eigene('geschosszahl')?.werte.zahl); if (volle > 0) g = { ...g, geschosszahl: volle };
  // was über dem obersten Geschoss liegt und welche Form das Dach hat: hier gesagt – sonst die Angabe am Gebäude
  const dachGesagt = wort('dach_oben') || String(g.dach_oben ?? ''), dachOben = dachGesagt || fall.dach_oben || '', form = wort('dachform') || String(g.dachform ?? '') || dachformUeblich(dachOben), steildach = ['sattel', 'walm', 'pult'].includes(form);
  // … und wie groß das Haus ist: Die Grundfläche kann auch hier gesagt sein (aus dem 3D-Gebäudemodell des Landes)
  const ueblich = dachneigungen(h), grad = Object.fromEntries(Object.entries(ueblich).map(([f, x]) => [f, Number(x.wert)]));
  const s = schaetzen({ ...g, ...(auf ? { wohnflaeche: null } : {}), dach_oben: dachOben, dachform: form, grundflaeche: Number(eigene(HAUSMASS.grund)?.werte.zahl) || g.grundflaeche || null }, grad);
  if ('fehlt' in s) return null;
  // was unter dem Erdgeschoss liegt: hier gesagt – sonst aus den Angaben zum Keller am Gebäude (ob er beheizt ist, sagt dort die Kellernutzung)
  const untenGesagt = g.nutzung === 'wohnung' ? '' : wort('unter_eg') || (g.keller === 'ohne' ? 'kein_keller' : ['wu', 'gemauert', 'fertig'].includes(String(g.keller)) ? ({ nutz: 'keller_kalt', wohn: 'keller_warm' }[String(g.kellernutzung)] ?? '') : ''), unten = untenGesagt || (g.nutzung === 'wohnung' ? '' : fall.unter_eg ?? '');
  // was davon nur für diesen Fall angenommen ist
  const angenommen: Annahme = { ...(!dachGesagt && fall.dach_oben ? { dach_oben: fall.dach_oben } : {}), ...(!untenGesagt && unten ? { unter_eg: unten } : {}) };
  // Dachausbau: Heute ist das Dach kalt, geplant ist das Dachgeschoss ausgebaut – dann kommt die Hülle des Dachgeschosses neu dazu
  const kalt = dachOben === 'kalt', geneigt = dachOben === 'ausgebaut' && steildach, ausbau = kalt && steildach && eigene('dach_oben', 'ziel')?.werte.wort === 'ausgebaut';
  const oberstes = Math.max(...s.geschosse.map((x) => x.ebene)), hausart = (['efh', 'mfh'] as const).find((x) => x === g.nutzung), mitDg = dachOben === 'ausgebaut' && form !== 'flach';
  // Wohngebäude: Fassade, Fenster, Boden und Dach nach dem Flächenschätzverfahren – ein Staffelgeschoss kennt es nicht. Ohne Geschosszahl ist auch das nur geschätzt
  const messbar = Number(g.geschosszahl) > 0, flaechen = hausart && dachOben !== 'staffel' && !g.anbau ? wohnhausFlaechen({ vollgeschosse: Math.max(1, Math.round(Number(g.geschosszahl) || 0)), dachgeschoss: mitDg, kellerBeheizt: unten === 'keller_warm',
    keller: unten.startsWith('keller') || s.geschosse.some((x) => x.ebene < 0), wohnflaeche: Number(g.wohnflaeche) || null, grundflaeche: Number(eigene(HAUSMASS.grund)?.werte.zahl) || Number(g.grundflaeche) || null, bgf: Number(g.bgf) || null, raumhoehe: Number(g.raumhoehe) || null }) : null;
  const stufe: Stufe = flaechen && messbar ? 'C' : 'D', schaetz = flaechen ? `${QUELLE_FLAECHEN}${messbar ? '' : ' – Geschosszahl nicht angegeben'}${Object.values(angenommen).length ? ` – für den Fall ${Object.values(angenommen).map((x) => WERT[x] ?? x).join(', ')}` : ''}` : 'Schätzung aus den Angaben zum Gebäude (eigene Richtwerte, ohne Quelle)';
  const nachbarn = wort(NACHBARN) || String(g.nachbarn ?? ''), fassade = flaechen?.fassade[(nachbarn || 'frei') as Nachbarschaft] ?? 0;
  // die Wand des Dachgeschosses: sind Neigung und Drempel festgestellt, nach der Geometrie des Dachs – sonst ihr Anteil an der Fassade eines Geschosses
  const dachMasse = !!eigene('dachneigung') && !!eigene('drempel_m');
  // je oberirdischem Geschoss eine Wand – Flächen aus der Größenschätzung (das Dachgeschoss zählt dort nur mit Giebel und Drempel)
  const waende = s.geschosse.filter((x) => x.ebene >= 0 && x.hoehe > 0).flatMap((x) => {
    const von = (art: string) => s.flaechen.filter((t) => t.art === art && t.geschoss === x.schluessel).reduce((m, t) => m + t.m2, 0);
    const amDach = mitDg && x.ebene === oberstes, anteil = amDach ? DACHGESCHOSS_ANTEIL : 1, fenster = flaechen ? (flaechen.fenster * anteil) / flaechen.geschosse * (g.fensteranteil === 'gross' ? 1.4 : 1) : von('fenster');
    const netto = flaechen ? Math.max(0, fassade * anteil - fenster) : von('aussenwand');
    // was der Plan zu dieser Ebene sagt – im Dachgeschoss sind das Giebel und Drempel
    return netto > 0 ? [{ id: `wand.${x.schluessel}`, ebene: x.ebene, name: x.name, hoehe: x.hoehe, netto, fenster, dach: geneigt && x.ebene === oberstes, ungeheizt: false as boolean, anteil: flaechen && !(geneigt && amDach && dachMasse) ? anteil : null as number | null, plan: plan?.ebenen.get(x.ebene) }] : [];
  });
  if (!waende.length) return null;
  // ein Anbau steht mit einer Längsseite am Haus: Dort hat er keine Außenwand (Rechteck 1,5 : 1)
  // – eine Aufstockung hat Wände ringsum, außer zu den Nachbarhäusern
  if (g.anbau) for (const w of waende) { const frei = auf ? auf.frei : (SEITEN + 2) / (2 * SEITEN + 2); w.netto *= frei; w.fenster *= frei; }
  // Hausmaße für das Dach: das Rechteck der Schätzung (Länge : Breite = 1,5 : 1) über dem größten Geschoss – der Giebel steht an der kurzen Seite
  // – steht die Grundfläche fest, das Rechteck dieser Größe
  const geschaetzt = flaechen?.boden ?? Math.max(...s.geschosse.filter((x) => x.ebene >= 0).map((x) => x.flaeche)), grund = Number(eigene(HAUSMASS.grund)?.werte.zahl) || geschaetzt, hausBreite = Math.sqrt(grund / SEITEN), hausLaenge = hausBreite * SEITEN;
  // die Wand des neuen Dachgeschosses: Giebel und Drempel – Fenster darin sind nicht bekannt
  if (ausbau) waende.push({ id: `wand.geschoss:${oberstes + 1}`, ebene: oberstes + 1, name: 'Dachgeschoss', hoehe: 0, netto: flaechen ? fassade * DACHGESCHOSS_ANTEIL : dach(form as Dachform, hausLaenge, hausBreite, grad[form] ?? 0).giebel, fenster: 0, dach: true, ungeheizt: false, anteil: flaechen && !dachMasse ? DACHGESCHOSS_ANTEIL : null, plan: plan?.ebenen.get(oberstes + 1) });
  // Giebel und Drempel über einem kalten Dachraum (Entscheidung von Matthias, 25.12.2026): keine warme Hülle. Ob sie mit der Fassade gedämmt werden, fragt der
  // Assistent je Haus (GIEBEL); bis zur Antwort zählen sie in Kosten und Dauer mit, im Wärmeverlust nie. Ihre Fläche folgt aus der Dachgeometrie (das
  // Flächenschätzverfahren kennt sie nicht) – zeigt ein Plan das ganze Haus, zählen nur die Wände, die er über dem obersten Geschoss zeigt.
  const kaltgiebel = (!plan?.ebenen.size || !!plan.ebenen.get(oberstes + 1)) && kalt && steildach && !ausbau && g.nutzung !== 'wohnung' && dach(form as Dachform, hausLaenge, hausBreite, grad[form] ?? 0).giebel > 0;
  if (kaltgiebel) waende.push({ id: 'wand.giebel', ebene: oberstes + 1, name: 'Giebel am kalten Dachraum', hoehe: 0, netto: dach(form as Dachform, hausLaenge, hausBreite, grad[form] ?? 0).giebel, fenster: 0, dach: true, ungeheizt: true, anteil: null, plan: plan?.ebenen.get(oberstes + 1) });
  // Zeigt ein Plan nur einen Teil eines Geschosses, sind das zwei Wände: die aus dem Plan mit ihren Maßen und der geschätzte Rest (Entscheidung vom 24.12.2026)
  const alleWaende = waende.flatMap((w) => { const t = plan?.teile.get(w.ebene); if (!t || w.plan) return [{ ...w, ganz: w.netto + w.fenster, imPlan: 0, imPlanBeleg: null as string | null }];
    const zeigt = t.waende.reduce((m, x) => m + x.flaeche, 0) + (t.fenster ?? 0);
    return [{ ...w, id: `${w.id}.plan`, name: `${w.name} (im Plan)`, netto: 0, fenster: 0, ganz: 0, anteil: null, plan: t, imPlan: 0, imPlanBeleg: null },
      { ...w, name: `${w.name} (übrige)`, netto: Math.max(0, w.netto + w.fenster - zeigt - Math.max(0, w.fenster - (t.fenster ?? 0))), fenster: Math.max(0, w.fenster - (t.fenster ?? 0)), ganz: w.netto + w.fenster, imPlan: zeigt, imPlanBeleg: t.waende[0]!.beleg }]; });
  // die Geschosse des Hauses: Grundfläche wie belegt, sonst geschätzt; ein Dach- oder Staffelgeschoss im Verhältnis der Schätzung, ein Keller auch, wenn er nur
  // hier gesagt ist. Der Dachausbau bringt geplant ein Geschoss dazu. Eine einzelne Wohnung hat keine eigenen Geschosse.
  const belegGrund = eigene(HAUSMASS.grund)?.werte.beleg as string | undefined;
  const geschosse: HausGeschoss[] = g.nutzung === 'wohnung' ? [] : [
    ...(unten.startsWith('keller') && !s.geschosse.some((x) => x.ebene < 0) ? [{ schluessel: 'geschoss:-1', name: 'Keller', ebene: -1, hoehe: KELLERHOEHE, flaeche: geschaetzt }] : []),
    ...(flaechen ? s.geschosse.map((x) => ({ ...x, flaeche: geschaetzt * (mitDg && x.ebene === oberstes ? DACHGESCHOSS_ANTEIL : 1) })) : s.geschosse),
    ...(ausbau ? [{ schluessel: '', name: 'Dachgeschoss', ebene: oberstes + 1, hoehe: s.geschosse.at(-1)!.hoehe, flaeche: geschaetzt * (flaechen ? DACHGESCHOSS_ANTEIL : DG_ANTEIL), neu: true }] : [])]
    .map((x) => { const voll = Math.abs(x.flaeche - geschaetzt) < 0.05; return { ebene: x.ebene, name: x.name, hoehe: x.hoehe, flaeche: rundAuf((x.flaeche * grund) / geschaetzt, 1), ...('neu' in x ? { neu: true } : {}), ...(voll && belegGrund ? { beleg: belegGrund } : {}) }; });
  // kaltes Dach: die oberste Geschossdecke ist die Grenze nach oben
  // das geneigte Dach: nach der festgestellten Neigung über der Grundfläche – sonst nach dem Flächenschätzverfahren, bei anderen Gebäuden nach den Richtwerten
  const neigung = Number(eigene('dachneigung')?.werte.zahl) || 0, dachflaeche = flaechen ? (neigung ? grund / Math.cos((neigung * Math.PI) / 180) : flaechen.schraege) : s.flaechen.filter((t) => t.art === 'dach').reduce((m, t) => m + t.m2, 0);
  // … und steht über den Geschossen des Hauses
  if (auf) for (const x of [...geschosse, ...alleWaende]) { x.name = x.name === 'Erdgeschoss' ? `${auf.ab}. Obergeschoss` : x.name.replace(/^(\d+)(?=\. Obergeschoss)/, (n) => String(Number(n) + auf.ab)); x.ebene += auf.ab; }
  // einer Aufstockung müssen die Räume nicht genannt sein: Was keiner ist, zählt als Wohnraum
  const nutz = auf ? Math.max(auf.raeume ? programmFlaeche(programmLesen(g.programm)) : 0, geschosse.reduce((m, x) => m + x.flaeche, 0) * nutzanteil(g.nutzung)) : Number(g.wohnflaeche) || 0;
  return { neu, auf, nutz, laenge: hausLaenge, breite: hausBreite, ueblich, grad, eigene, angenommen, geschaetzt, grund, dachOben, geschosse, oberstes, dachflaeche, neigung, flaechen, stufe, schaetz, nachbarn, jahr: zeit?.jahr, region, hausart, nichtwohn: istNichtwohnbau(g.nutzung), form, geneigt, kalt, ausbau, kaltgiebel, unten, waende: alleWaende, hausBreite, hausLaenge };
}
type Grundlagen = NonNullable<ReturnType<typeof grundlagen>>;

/** Eine Gruppe von Annahmen aus einer Bibliothek (Häufigkeiten je Bauzeit, Übersicht, Regel, Katalog): ein Beleg und seine Aussagen. Die
 *  Kennung des Belegs trägt die Prüfsumme des Inhalts – dieselbe Bibliothek mit demselben Inhalt ist derselbe Beleg, ein anderer Inhalt
 *  (neuer Stand der Bibliothek, andere Baualtersklasse) ein neuer. */
export interface Annahmen { kennung: string; quelle: string; methode: 'statistik' | 'annahme'; stufe: Stufe; aussagen: Aussage[] }
/** Woran eine Annahme in ihrer Gruppe wiedererkannt wird: Eigenschaft, Wert, Zustand, Gewicht, Bedingung und Ersatzwert. */
export const annahmeSchluessel = (x: Pick<Aussage, 'eigenschaft' | 'wert' | 'zustand' | 'gewicht' | 'wenn' | 'sonst'>): string =>
  [x.eigenschaft, typeof x.wert, String(x.wert), x.zustand, x.gewicht == null ? '' : x.gewicht.toFixed(9), wennText(x.wenn), sonstText(x.sonst)].join('\u0001');
/** Eine Annahme als gespeicherte Zeile (Objekt „angabe“): am Gebäude, ohne Träger, mit dem Beleg ihrer Bibliothek. */
export const annahmeWerte = (gebaeude: string, x: Aussage, beleg: string, anbau = false): Werte => ({ ...(anbau ? { traeger: gebaeude, traeger_art: 'gebaeudeteil' } : { gebaeude }), eigenschaft: x.eigenschaft, ...(typeof x.wert === 'number' ? { zahl: x.wert } : { wort: String(x.wert) }),
  zustand: x.zustand, ...(x.gewicht != null ? { gewicht: x.gewicht } : {}), wenn: wennText(x.wenn), sonst: sonstText(x.sonst), beleg });
const gruppe = (x: Pick<Aussage, 'stufe' | 'quelle'>) => `${x.stufe}\u0000${x.quelle}`;
function gruppiert(annahmen: Aussage[], h: Haeufigkeiten): Annahmen[] {
  const je = new Map<string, Aussage[]>();
  for (const x of annahmen) { const l = je.get(gruppe(x)); if (l) l.push(x); else je.set(gruppe(x), [x]); }
  return [...je.values()].map((aussagen) => {
    const { stufe, quelle } = aussagen[0]!;
    return { kennung: BIBLIOTHEK + pruefsumme([stufe, quelle, ...aussagen.map(annahmeSchluessel).sort()].join('\u0002')), quelle, methode: quelle.startsWith(QUELLE_FLAECHEN) || istStatistik(h, quelle) ? 'statistik' as const : 'annahme' as const, stufe, aussagen };
  });
}
/** Die Annahmen aus den Bibliotheken, an ihrer Stelle in der Rechnung: zum Dach, zur Außenwand, zur obersten Geschossdecke, zum Bestand. */
function annahmenJeTeil(l: Grundlagen, huelle: string, bibliothek: Bestandsbibliothek | null, h: Haeufigkeiten) {
  const { eigene, jahr } = l;
  return {
    // Neigung und Drempelhöhe, solange niemand sie festgestellt hat – für die Drempelhöhe gibt es keine Statistik
    // (nur, wo die Rechnung sie braucht: Bei einem Wohngebäude folgen Dachfläche und Wand des Dachgeschosses aus dem Flächenschätzverfahren)
    dachform: ((l.geneigt || l.ausbau) && !l.flaechen) || l.kaltgiebel ? [
      ...(eigene('dachneigung') ? [] : [l.ueblich[l.form]].filter((x) => !!x).map((x) => ({ id: `${huelle}.dachneigung`, element: huelle, eigenschaft: 'dachneigung', wert: x.wert, stufe: x.stufe, quelle: x.quelle, zustand: 'bestand' as const }))),
      // über einem kalten Dachraum: Für einen Drempel dort gibt es keine Zahlen – gerechnet wird ohne, bis ihn jemand feststellt
      ...(eigene('drempel_m') ? [] : l.kaltgiebel ? [{ id: `${huelle}.drempel_m`, element: huelle, eigenschaft: 'drempel_m', wert: 0, stufe: 'D' as const, quelle: 'kalter Dachraum: Drempel nicht bekannt – ohne gerechnet', zustand: 'bestand' as const }] : !jahr ? [] : vorwissenDrempel(h, huelle, jahr))] : [],
    // die Flächen des Hauses und wie viele Nachbarhäuser angrenzen (Wohngebäude)
    flaechen: l.flaechen ? flaechenAnnahmen(huelle, l.flaechen, l.stufe, l.schaetz) : [], nachbarn: l.flaechen && !l.nachbarn && l.hausart ? vorwissenNachbarn(h, huelle, l.hausart, jahr) : [],
    wand: jahr ? vorwissenAussenwand(h, huelle, jahr, l.region, l.nichtwohn) : [],
    // … ob sie gedämmt sind, sagt die Erhebung; woraus sie ohne Dämmung bestehen, der Katalog
    dach: l.geneigt && jahr ? [...vorwissenDach(h, huelle, jahr, l.nichtwohn), ...(bibliothek?.oben ? vorwissenBauteil(huelle, bibliothek.oben.dach, 'ursprung', true) : [])] : [],
    decke: l.kalt && jahr ? [...vorwissenObersteDecke(h, huelle, jahr, l.nichtwohn), ...(bibliothek?.oben ? vorwissenBauteil(huelle, bibliothek.oben.decke, 'ursprung', true) : [])] : [],
    // was in der Bauzeit üblich war, aus dem Katalog „Bestandsaufbauten nach Baualter“
    bestand: bibliothek ? vorwissenBestand(huelle, bibliothek.wand) : [],
    // die Decke über dem unbeheizten Keller: welche es ist, der Katalog; ob sie gedämmt ist, die Erhebung
    unten: bibliothek?.unten && l.unten === 'keller_kalt' && jahr ? [...vorwissenBauteil(huelle, bibliothek.unten.kellerdecke), ...vorwissenKellerdecke(h, huelle, jahr, l.nichtwohn)] : [],
    // die Anlagen: womit Wohngebäude dieses Alters, Landesteils und dieser Art geheizt werden, ob sie eine Lüftung oder Solaranlagen haben – für andere
    // Gebäude gibt es keine solchen Zahlen
    ...(jahr && l.hausart ? { heizung: vorwissenHeizung(h, huelle, jahr, l.region, l.hausart), ...vorwissenAnlagen(h, huelle, jahr, l.region, l.hausart) } : { heizung: [], lueftung: [], solarthermie: [], photovoltaik: [] }),
    // die Fenster: wie alt die Verglasung ist, sagt die Erhebung; welche Rahmen es dazu gibt, der Katalog
    fenster: bibliothek?.fenster && jahr ? [...vorwissenFenster(h, huelle, jahr), ...vorwissenBestand(huelle, bibliothek.fenster, 'verglasung', 'bestand')] : [],
  };
}
/** Die zuletzt gerechneten Annahmen eines Neubaus, mit dem, woraus sie folgen. */
let zuletztNeu: { gleich: string; h: Haeufigkeiten; annahmen: Annahmen[] } | undefined;
/** Die Annahmen, die aus den Bibliotheken für dieses Gebäude gerade folgen – je Bibliothek und Inhalt eine Gruppe mit ihrem Beleg. Der Server
 *  führt sie als gespeicherte Aussagen am Gebäude nach (Entscheidung 38); gerechnet wird nur mit dem, was gespeichert ist.
 *  `eigen`: die Aussagen, die jemand gesagt hat (eigeneZeilen); `bibliothek`: die Bestandsaufbauten der Bauzeit aus dem Katalog. */
export function annahmenAus(g: Werte, huelle: string, eigen: { id: string; werte: Werte }[], bibliothek: Bestandsbibliothek | null, h: Haeufigkeiten): Annahmen[] {
  // ist die Gestalt des Hauses offen, folgt für jeden möglichen Fall etwas – was in mehreren dasselbe ist, steht einmal da
  const je = new Map<string, Annahmen>();
  if (istNeubau(g)) {
    // für alle Fälle eines Hauses sind sie dieselben: Wer die Fälle nacheinander rechnet (hausAus), bekommt sie ab dem zweiten, wie sie dastehen – solange Haus und Gesagtes gleich sind
    const gleich = JSON.stringify([huelle, g, eigen.map((z) => z.werte)]); if (zuletztNeu?.gleich === gleich && zuletztNeu.h === h) return zuletztNeu.annahmen;
    const faelle = faelleAus(g, eigen, false, h).flatMap((f) => { const l = grundlagen(g, eigen, h, undefined, f.wahl); return l ? [l] : []; });
    // wie die Teile gebaut werden können, steht einmal da – über alle Fälle (mit und ohne Keller, geneigtes und flaches Dach)
    const wege = new Map(faelle.flatMap((l) => neubauAnnahmen(huelle, passende(neuteile(koerperAus(l, g, h)), entschiedenAus(eigen)))).map((x) => [x.id, x]));
    for (const x of [...faelle.flatMap((l) => gruppiert(neuFlaechen(l, huelle, h), h)), ...gruppiert([...wege.values()], h)]) je.set(x.kennung, x);
    zuletztNeu = { gleich, h, annahmen: [...je.values()] }; return zuletztNeu.annahmen;
  }
  for (const f of faelleAus(g, eigen, !!bibliothek?.unten, h)) { const l = grundlagen(g, eigen, h, undefined, f.wahl); for (const x of l ? gruppiert(Object.values(annahmenJeTeil(l, huelle, bibliothek, h)).flat(), h) : []) je.set(x.kennung, x); }
  return [...je.values()];
}
/** Die möglichen Fälle, solange niemand gesagt hat, ob das Dachgeschoss ausgebaut ist oder was unter dem Erdgeschoss liegt – der häufigste zuerst. Nur für
 *  Wohngebäude mit Baujahr: Für andere gibt es keine Häufigkeiten. Ist alles gesagt, gibt es einen Fall ohne Annahme. `unten`: Der Katalog kennt Kellerdecke und Boden. */
export function faelleAus(g: Werte, eigen: { id: string; werte: Werte }[], unten: boolean, h: Haeufigkeiten): Fall[] {
  const neu = istNeubau(g), { wort, zeit } = gespeichertes(eigen, neu ? 'ziel' : 'bestand'), einer: Fall[] = [{ wahl: {}, gewicht: 1 }], form = wort('dachform') || String(g.dachform ?? '');
  const mal = (faelle: Fall[], l: Partial<Record<keyof Annahme, [string, number][]>>): Fall[] => Object.entries(l).reduce((aus, [e, je]) => { const s = je.reduce((m, [, p]) => m + p, 0); return je.length ? aus.flatMap((f) => je.map(([w, p]) => ({ ...f, wahl: { ...f.wahl, [e]: w }, gewicht: (f.gewicht * p) / s }))) : aus; }, faelle);
  // ein Neubau: Dach und Keller sind zu entscheiden – bis dahin jeder Weg gleich, es gibt keine Häufigkeiten
  if (neu) return mal([{ wahl: {}, gewicht: 1, quelle: QUELLE_NEUBAU }], { dach_oben: wort('dach_oben') || g.dach_oben || form === 'flach' ? [] : [['ausgebaut', 1], ['kalt', 1], ['nichts', 1]], unter_eg: wort('unter_eg') || g.keller ? [] : [['kein_keller', 1], ['keller_kalt', 1]] });
  if (!zeit || !h.length || !['efh', 'mfh'].includes(String(g.nutzung ?? ''))) return einer;
  const art = g.nutzung as Hausart, d = beheizung(h, 'dachgeschoss', zeit.jahr, art), k = beheizung(h, 'keller', zeit.jahr, art), mitKeller = ['wu', 'gemauert', 'fertig'].includes(String(g.keller)) || wort('keller_da') === 'ja';
  const oben: [string, number][] = wort('dach_oben') || g.dach_oben || form === 'flach' ? [] : [['kalt', d.unbeheizt ?? 0], ['ausgebaut', (d.teilbeheizt ?? 0) + (d.vollbeheizt ?? 0)]];
  const unter: [string, number][] = !unten || wort('unter_eg') || g.keller === 'ohne' || (mitKeller && g.keller && g.kellernutzung) ? [] : [['keller_kalt', k.unbeheizt ?? 0], ['keller_warm', (k.teilbeheizt ?? 0) + (k.vollbeheizt ?? 0)], ...(mitKeller ? [] : [['kein_keller', k.ohne ?? 0] as [string, number]])];
  return mal(einer, { dach_oben: oben, unter_eg: unter }).sort((x, y) => y.gewicht - x.gewicht);
}

/** Der Baukörper des Neubaus: Geschosse, Außenwände, Fenster und Dach wie bei jedem Haus aus der Größe – daraus rechnen die Teile ihre Mengen (neubau.ts). */
function koerperAus(l: Grundlagen, g: Werte, h: Haeufigkeiten): Baukoerper {
  const programm = programmLesen(g.programm), dach = l.dachOben === 'ausgebaut' && l.form !== 'flach' ? 'ausgebaut' as const : l.dachOben === 'kalt' && l.form !== 'flach' ? 'kalt' as const : 'flach' as const;
  return { hausart: l.hausart ?? null, geschosse: l.geschosse, waende: l.waende.map(({ ebene, name, netto, fenster }) => ({ ebene, name, netto, fenster })), dach, dachflaeche: l.flaechen ? l.dachflaeche : l.grund / Math.cos(((l.grad[l.form] ?? 0) * Math.PI) / 180), grund: l.grund, laenge: l.laenge, breite: l.breite,
    nutz: l.nutz, innenwandJeBgf: Number(innenwandKennwert(h)?.wert) || 0, programm, ...(g.anbau ? { anbau: true } : {}), ...(l.auf ? { auf: l.auf } : {}), baeder: programm.filter((z) => !g.anbau || NASSRAUM.test(z.was)).reduce((s, z) => s + z.anzahl, 0), verfahren: !!l.flaechen, offen: { dach: !!l.angenommen.dach_oben, keller: !!l.angenommen.unter_eg } };
}
/** … dazu, was die Bibliotheken über seine Größe sagen: die Flächen der Hülle (Wohngebäude) und wie viel Innenwand es je m² gibt. */
function neuFlaechen(l: Grundlagen, huelle: string, h: Haeufigkeiten): Aussage[] {
  const w = innenwandKennwert(h);
  return [...(l.flaechen ? flaechenAnnahmen(huelle, l.flaechen, l.stufe, l.schaetz) : []).map((x) => ({ ...x, zustand: 'ziel' as const })), ...(w ? [{ id: `${huelle}.${INNENWAND}`, element: huelle, eigenschaft: INNENWAND, wert: w.wert, stufe: w.stufe, quelle: w.quelle, zustand: 'ziel' as const }] : [])];
}
/** Der Neubau für die Rechnung: Der Bestand ist leer, jeder Teil des Hauses ist ein Element mit seinen Wegen. Was entschieden ist, steht als Aussage für den
 *  geplanten Zustand da; ohne sie gelten die üblichen Wege des Baukastens als Annahmen (gespeichert wie alle Annahmen, Stufe D). */
function neuHaus(l: Grundlagen, g: Werte, huelle: string, zeilen: { id: string; werte: Werte }[], eigen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>, h: Haeufigkeiten, neu: Neubaustand): Haus {
  const k = koerperAus(l, g, h), da = gespeicherte(annahmenAus(g, huelle, eigen, null, h), zeilen, eigen, belege);
  const dort = (t: Neuteil): Neuteil => (neu.arten?.size ? { ...t, wege: t.wege.map((w) => ({ ...w, teile: w.teile.map((x) => ({ ...x, m: x.m.filter((m) => { const an = m.koerper ?? m.zu; return !an || !neu.arten!.has(koerperArt(an).art); }) })).filter((x) => x.m.length) })) } : t);
  // was als eigenes Bauteil dasteht (aus einem Plan, von Hand), gibt es schon – das Programm stellt keins daneben
  const alle = passende(neuteile(k), entschiedenAus(eigen)), teile = alle.map(dort).filter((t, i) => t.wege.some((w) => w.teile.length) || !alle[i]!.wege.some((w) => w.teile.length));
  const gesagt = aussagenAusZeilen(eigen, belege), schichten = Object.fromEntries(gesagt.flatMap((x) => { const v = schichtenVon(x.eigenschaft); return v ? [[v, String(x.wert).split('|')]] : []; }));
  // eine Entscheidung für einen Weg, den es an diesem Haus nicht (mehr) gibt, zählt nicht
  const weg = new Map(teile.map((t) => [neuEigenschaft(t.teil), t.wege.map((w) => w.wert)])), gilt = gesagt.filter((x) => !x.eigenschaft.startsWith('neu_') || weg.get(x.eigenschaft)?.includes(String(x.wert)));
  const formel = da.zeilen(neuFlaechen(l, huelle, h)), belegZu = (eig: string) => formel.find((x) => x.eigenschaft === eig)?.beleg, beleg = belegZu(BODENFLAECHE), wandBeleg = belegZu(INNENWAND);
  return { elemente: [{ id: huelle, art: 'huelle', name: 'Haus' }, ...teile.map((t): Element => ({ id: `neu.${t.teil}`, art: 'neu', teilVon: huelle, name: t.name, neu: neuelement(t, schichten, neu.vorlagen) }))],
    geschosse: l.geschosse.map((x) => ({ ...x, neu: true, ...(beleg ? { beleg } : {}) })), dachHeute: null,
    aussagen: [...da.zeilen(neubauAnnahmen(huelle, teile)), ...Object.entries(l.angenommen).map(([e, w]): Aussage => ({ id: `${huelle}.${e}.${QUELLE_NEUBAU}`, element: huelle, eigenschaft: e, wert: w, stufe: 'D', quelle: QUELLE_NEUBAU, zustand: 'ziel' })), ...formel, ...gilt],
    planTeile: new Map(), flaechenBeleg: new Map([...(beleg ? [['flaechen', beleg] as const] : []), ...(beleg && wandBeleg ? [['innenwand', schwaechster([beleg, wandBeleg], (b) => belege.get(b)?.stufe)!] as const] : [])]), fehlend: [...da.fehlend], wandImPlan: [], dachImPlan: [], ausgelassen: alle.filter((t) => !teile.some((x) => x.teil === t.teil) || JSON.stringify(dort(t)) !== JSON.stringify(t)).map((t) => t.name) };
}
/** Was die Rechnung dazu braucht, wenn nach den Vorlagen des Baukastens gebaut wird: die Vorlagen (wie die Wege heißen); im Neubau, welche Bauteilarten schon als
 *  eigene Bauteile dastehen; im Bestand die Räume und was in ihnen neu werden soll, dazu die Anbauten. */
export interface Neubaustand { vorlagen?: Record<string, Neuvorlage>; arten?: Set<string>; innen?: Innenstand; /** Anbauten an ein Haus, das steht, und Aufstockungen */ anbauten?: Anbau[]; /** was im alten Dachgeschoss abzubrechen ist, steht schon Stück für Stück da (Wände im Plan, Aufbauten der Räume) */ dachgeschossErfasst?: boolean; /** Bauteilarten, die ab dieser Ebene schon als eigene neue Bauteile dastehen (aus einer Planung) – eine Aufstockung stellt keine daneben */ artenAb?: (ab: number) => Set<string> }
/** Was an einem Haus geplant anders ist, weil Geschosse dazukommen: die neuen – und was mit dem alten Dach geht. */
export interface Aufgestockt { id: string; name: string; beleg: string | null; /** Ebene des ersten neuen Geschosses */ ab: number; geschosse: HausGeschoss[]; /** Teile des Rechenmodells, die abgebrochen werden (Dach, Giebel, Wände und Fenster des alten Dachgeschosses) */ geht: Set<string>; /** … und die Bauteile aus dem Plan dazu */ gehtImPlan: string[]; /** das alte Dachgeschoss geht mit seinen Räumen */ dachgeschoss: boolean; /** unter dem alten Flachdach liegt eine Rohdecke – sie bleibt */ rohdecke: number; /** Teile, die eine Planung schon als eigene Bauteile zeigt */ ausgelassen: string[] }

/** Die gespeicherten Zeilen zu Annahmen, mit ihrem Beleg – was noch nicht gespeichert ist, fehlt (Kennung der Gruppe in `fehlend`). */
function gespeicherte(gruppen: Annahmen[], zeilen: { id: string; werte: Werte }[], eigen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>) {
  const kennung = new Map(gruppen.map((x) => [gruppe(x), x.kennung])), da = new Map<string, Aussage>(), fehlend = new Set<string>(), gesagt = new Set(eigen);
  for (const x of aussagenAusZeilen(zeilen.filter((z) => !gesagt.has(z)), belege)) da.set(`${belege.get(x.beleg!)!.kennung}\u0002${annahmeSchluessel(x)}`, x);
  return { fehlend, zeilen: (annahmen: Aussage[]): Aussage[] => annahmen.flatMap((x) => {
    const k = kennung.get(gruppe(x))!, zeile = da.get(`${k}\u0002${annahmeSchluessel(x)}`);
    if (!zeile) fehlend.add(k);
    return zeile ? [zeile] : [];
  }) };
}

/** Was die Bibliotheken für dieses Haus sagen würden, wäre nur bekannt, wann, wo und wie es grob gebaut ist – auch zu dem, was inzwischen
 *  festgestellt ist (Neigung, Drempel): das Angenommene der Prüffälle (pruefung.ts). */
/** Ob der Giebel über einem kalten Dachraum mit der Fassade gedämmt wird (ja, nein) – gefragt je Haus (Entscheidung von Matthias, 25.12.2026). */
const LEIBUNG_TEXT = ' × 2,25 m je m² (Fenster von 1,75 m², 1,30 m hoch – eigener Richtwert)';
export const GIEBEL = 'giebel_daemmen';
const RAHMEN = ['geschosszahl', 'keller_da', 'nachbarn', 'baujahr', 'landesteil', 'dach_oben', 'dachform', 'unter_eg'];
export const angenommenFuer = (g: Werte, huelle: string, eigen: { id: string; werte: Werte }[], bibliothek: Bestandsbibliothek | null, h: Haeufigkeiten): Aussage[] =>
  annahmenAus(g, huelle, eigen.filter((z) => RAHMEN.includes(String(z.werte.eigenschaft))), bibliothek, h).flatMap((x) => x.aussagen);

/** Ein Geschoss des Hauses, wie die Angaben es hergeben – der Generator führt es im Gebäudemodell, wo noch keines dieser Ebene steht. */
export interface HausGeschoss { ebene: number; name: string; hoehe: number; flaeche: number; /** gibt es erst geplant */ neu?: boolean; /** woher die Fläche kommt, wenn sie belegt ist */ beleg?: string }
/** Das oberste volle Geschoss von heute – auf ihm steht eine Aufstockung. */
export const unterDach = (h: Pick<Haus, 'geschosse'> | null): HausGeschoss | undefined => h?.geschosse.filter((x) => !x.neu && x.name !== 'Dachgeschoss').at(-1);
/** Steht im alten Dachgeschoss schon einzeln da, was abzubrechen ist, wird es nicht noch einmal pauschal gerechnet. `ab`: die Ebene, ab der abgebrochen wird. */
export function mitErfasstem(rechne: (erfasst: boolean) => Haus | null, erfasst: (ab: number) => boolean): Haus | null { const h = rechne(false); return h?.aufgestockt?.dachgeschoss && erfasst(h.aufgestockt.ab) ? rechne(true) : h; }
export interface Haus { /** auf das Haus kommen Geschosse */ aufgestockt?: Aufgestockt; elemente: Element[]; geschosse: HausGeschoss[]; /** das Dach, wo es heute nicht zur Hülle gehört, die der Rechenkern rechnet (kaltes Dach, Flachdach) */ dachHeute: { flaeche: number; name: string; beleg?: string } | null; aussagen: Aussage[]; /** je Wand (und fürs Dach) des Rechenmodells die Bauteile aus dem Plan, mit denen gerechnet wird – der Generator hängt das Geplante an sie */ planTeile: Map<string, PlanTeil[]>; /** Dach, Decke und Boden, deren Fläche ohne Bauteile aus einem Plan belegt ist – mit dem Beleg */ flaechenBeleg: Map<string, string>; /** Fenster einer Wohnung, die sich im Plan nicht zuordnen lassen */ ohneOrt?: string[]; /** Neubau: Teile, die (auch) als eigene Bauteile dastehen und deshalb nicht noch einmal gerechnet werden */ ausgelassen?: string[]; /** Belege von Annahmen, die für dieses Gebäude gelten und noch nicht gespeichert sind (Kennungen) – der Server führt sie nach */ fehlend: string[]; /** was im Plan über die Schichten der Außenwände steht, im Wortlaut – für die Rückfragen, die er nicht eindeutig beantwortet */ wandImPlan: Gelesen['texte']; /** … und über die der Dachflächen */ dachImPlan: Gelesen['texte'] }
/** Das Haus für die Rechnung: je oberirdischem Geschoss eine Außenwand, dazu – je nach Dach – die oberste Geschossdecke oder das ausgebaute
 *  Dach. Die Größe aus der Größenschätzung (Stufe C), dazu alles, was als Aussage am Gebäude gespeichert ist (`zeilen`, mit ihren
 *  Belegen): was jemand gesagt hat, und die Annahmen aus den Bibliotheken – von diesen nur die, die für das Gebäude gerade gelten
 *  (annahmenAus); Annahmen einer anderen Bauzeit oder eines älteren Stands der Bibliothek stehen daneben und zählen nicht.
 *  `huelle`: woran die Aussagen zur Hülle hängen – die Kennung des Gebäudes. null: Die Angaben zum Gebäude reichen für eine Schätzung nicht.
 *  `plan`: die Außenwände, Fenster und Dachflächen, die als Bauteile im Gebäudemodell stehen (plan.ts) – ihre Maße lösen die Schätzung ab; die Schätzung
 *  bleibt daneben stehen (überholt), damit sich später zeigt, wie gut sie war. `fall`: einer der möglichen Fälle, solange die Gestalt des Hauses
 *  offen ist (faelleAus) – ohne Angabe der häufigste: So steht das Haus im Gebäudemodell, die angenommenen Teile sind als „angenommen“ benannt.
 *  Ein Neubau (neubau.ts) hat keinen Bestand: Er besteht aus den Teilen, die zu bauen sind. */
export function hausAus(g: Werte, huelle: string, zeilen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>, bibliothek: Bestandsbibliothek | null, h: Haeufigkeiten, plan?: Planmasse, fall?: Annahme, neubau: Neubaustand = {}): Haus | null {
  // mit einer Aufstockung ist hinfällig, was am alten Dach geplant war
  zeilen = ohneHinfaelliges(zeilen, neubau.anbauten); g = mitAufstockung(g, neubau.anbauten);
  const eigen = eigeneZeilen(zeilen, belege), l = grundlagen(g, eigen, h, plan, fall ?? faelleAus(g, eigen, !!bibliothek?.unten, h)[0]!.wahl), dazu = (e: keyof Annahme) => (l?.angenommen[e] ? ' (angenommen)' : '');
  if (!l) return null;
  if (l.neu) return neuHaus(l, g, huelle, zeilen, eigen, belege, h, neubau);
  const { eigene, waende, geneigt, kalt, ausbau, form, hausLaenge, hausBreite, dachflaeche, geschaetzt } = l;
  const a = (el: string, eig: string, wert: string | number, stufe: Stufe, quelle: string, zustand: 'bestand' | 'ziel' = 'bestand'): Aussage => ({ id: `${el}.${eig}.${quelle}`, element: el, eigenschaft: eig, wert, stufe, quelle, zustand });
  const { stufe, schaetz } = l, runde = (n: number) => rundAuf(n, 1);
  const rechteck = 'Grundriss als Rechteck 1,5 : 1 angenommen';
  // die Annahmen: in der Reihenfolge der Bibliothek, mit der gespeicherten Zeile und ihrem Beleg – was noch nicht gespeichert ist, fehlt
  const teil = annahmenJeTeil(l, huelle, bibliothek, h), { zeilen: gespeichert, fehlend } = gespeicherte(gruppiert(Object.values(teil).flat(), h), zeilen, eigen, belege);
  // Maße aus dem Plan: die Summe der Außenwände einer Ebene und der Dachflächen als Fläche, die Fenster als Öffnungen – mit dem Beleg der
  // Bauteile, aus denen sie kommen (bei mehreren der schwächste). Die geschätzte Fläche steht als Stufe C daneben (überholt).
  const planTeile = new Map<string, PlanTeil[]>(), ausPlan: Aussage[] = [];
  const belegt = (el: string, eig: string, wert: string | number, beleg: string, dazu = ''): Aussage => ({ id: `${el}.${eig}.plan`, element: el, eigenschaft: eig, wert, stufe: belege.get(beleg)!.stufe, quelle: belege.get(beleg)!.quelle + dazu, zustand: 'bestand', beleg });
  const flaecheAus = (el: string, teile: PlanTeil[] | undefined, geschaetzt: number) => {
    const beleg = teile?.length ? schwaechster(teile.map((x) => x.beleg), (id) => belege.get(id)?.stufe) : null; if (!beleg || !belege.has(beleg)) return;
    planTeile.set(el, teile!);
    // die Schätzung daneben – der gezeigte Teil eines Geschosses hat für sich keine
    ausPlan.push(belegt(el, FLAECHE, rund2(teile!.reduce((m, x) => m + x.flaeche, 0)), beleg), ...(geschaetzt > 0 ? [a(el, FLAECHE, runde(geschaetzt), stufe, schaetz)] : []));
  };
  for (const w of waende) {
    flaecheAus(w.id, w.plan?.waende, w.netto);
    const f = w.plan?.fenster, fb = w.plan?.fensterBeleg;
    // die Fensterbänke: so lang wie die Fenster breit sind – kennt der Plan die Breiten nicht, aus der Fläche bei 1,30 m Höhe (eigener Richtwert)
    const breiten = (w.plan?.fensterTeile ?? []).map((x) => Number(x.ort.laenge) || 0), gemessen = breiten.length > 0 && breiten.every((x) => x > 0);
    const masse = (w.plan?.fensterTeile ?? []).map((x): [number, number] => [Number(x.ort.laenge) || 0, Number(x.ort.hoehe) || 0]), mitHoehe = masse.length > 0 && masse.every(([b, h]) => b > 0 && h > 0);
    if (planTeile.has(w.id) && f != null && fb && belege.has(fb)) ausPlan.push(belegt(w.id, 'oeffnungen_m2', rund2(f), fb), gemessen ? belegt(w.id, 'fensterbank_m', runde(breiten.reduce((s, x) => s + x, 0)), fb, ': Summe der Fensterbreiten') : belegt(w.id, 'fensterbank_m', runde(f / BANK_HOEHE), fb, ': Fensterfläche ÷ 1,30 m Höhe'),
      mitHoehe ? belegt(w.id, LEIBUNG_M, runde(masse.reduce((s, [b, h]) => s + leibungVon(b, h), 0)), fb, ': zwei Seiten und Sturz je Fenster') : belegt(w.id, LEIBUNG_M, runde(f * LEIBUNG_JE_M2), fb, LEIBUNG_TEXT));
  }
  if (geneigt || ausbau) { flaecheAus('dach', plan?.dach, dachflaeche); const t = planTeile.get('dach');   // steht es über, wird mehr gedeckt als gedämmt
    if (t?.some((x) => x.gedeckt)) { const beleg = schwaechster(t.map((x) => x.beleg), (id) => belege.get(id)?.stufe)!; ausPlan.push(belegt('dach', GEDECKT, rund2(t.reduce((m, x) => m + (x.gedeckt ?? x.flaeche), 0)), beleg)); } }
  // Maße des ganzen Hauses (3D-Gebäudemodell des Landes), wo kein Plan genauer ist: die Fassade verteilt auf die Geschosse wie die geschätzte, der Giebel
  // am Dachgeschoss, dazu Dachfläche, Decke und Boden. Die Schätzung steht auch hier daneben (überholt). Der Anteil der Fenster bleibt geschätzt.
  const flaechenBeleg = new Map<string, string>(), fensterteil = new Map<string, number>();
  const mass = (el: string, eig: string, von: string, teil: number, schaetzung: number) => {
    const z = eigene(von), beleg = String(z?.werte.beleg ?? ''); if (!z || planTeile.has(el) || !belege.has(beleg)) return;
    const wert = Number(z.werte.zahl) * teil; ausPlan.push(belegt(el, eig, rund2(wert), beleg), a(el, eig, runde(schaetzung), stufe, schaetz));
    if (eig === BRUTTO) fensterteil.set(el, schaetzung > 0 ? wert / schaetzung : 1); else flaechenBeleg.set(el, beleg);
  };
  const voll = waende.filter((w) => !w.dach), summe = voll.reduce((m, w) => m + w.ganz, 0);
  for (const w of voll) mass(w.id, BRUTTO, HAUSMASS.fassade, w.ganz / summe, w.ganz);
  for (const w of waende) if (w.dach) mass(w.id, BRUTTO, HAUSMASS.giebel, 1, w.ganz);
  if (geneigt || ausbau) mass('dach', FLAECHE, HAUSMASS.dach, 1, dachflaeche);
  // Bauart, Baustoff, Dicke und vorhandene Dämmung der Außenwand, soweit die Schichten im Plan sie eindeutig nennen (Entscheidung von Matthias, 24.12.2026)
  // … und ob das ausgebaute Dach gedämmt ist und wie dick (25.12.2026)
  const sagt = (g: Gelesen): Gelesen => { const beleg = g.belege.length ? schwaechster(g.belege, (id) => belege.get(id)?.stufe) : null;
    if (beleg && belege.has(beleg)) for (const [eig, wert] of Object.entries(g.werte)) if (typeof wert !== 'boolean') ausPlan.push(belegt(huelle, eig, wert, beleg)); return g; };
  const imPlan = plan?.waende && bibliothek ? sagt(huelleLesen(plan.waende, bibliothek.wand)) : NICHTS_IM_PLAN, dachImPlan = geneigt && plan?.dachflaechen ? sagt(dachHuelleLesen(plan.dachflaechen)) : NICHTS_IM_PLAN;
  // die Fenster je Wand, in der sie sitzen – ihre Fläche ist die der Öffnungen; aus dem Plan steht jedes für sich da
  const fenster = bibliothek?.fenster ? waende.filter((w) => w.fenster > 0 || (planTeile.has(w.id) && (w.ganz > 0 || !!w.plan?.fenster))).map((w) => ({ w, id: w.id.replace(/^wand/, 'fenster') })) : [];
  for (const f of fenster) if (planTeile.has(f.w.id) && f.w.plan?.fenster != null && f.w.plan.fensterTeile.length) planTeile.set(f.id, f.w.plan.fensterTeile);
  // Fenster und Fassade, die nur in einem Geschoss oder einer Wohnung neu werden (Entscheidung E3 vom 22.12.2026: „Geschosse und Wohnungen zum Anhaken“)
  const ortsaussagen = new Map<string, Aussage>(), ortVon = (x: Ortsziel, teil: Huellteil, wohnung = false): Zielort => { ortsaussagen.set(`${teil}@${x.id}`, { id: `${ortElement(x.id)}.${teil}`, element: ortElement(x.id), eigenschaft: teil, wert: teil === 'daemmung_cm' ? Number(x.ziel.wert) : x.ziel.wert, stufe: x.ziel.stufe, quelle: 'Entscheidung', zustand: 'ziel', ...(x.ziel.beleg ? { beleg: x.ziel.beleg } : {}) }); return { id: x.id, name: x.name, beleg: x.ziel.beleg, ...(wohnung ? { raeume: [...x.raeume].sort() } : {}) }; };
  const wandort = new Map<string, Zielort>(), raumbelege = new Map<string, string[]>(), ohneOrt: string[] = [];
  if (neubau.innen) for (const w of waende) { for (const teil of ['kerndaemmung', 'daemmung_cm'] as const) { const g = ortsziele(neubau.innen, teil, w.ebene).geschoss; if (g) wandort.set(w.id, ortVon(g, teil)); } }
  // der Giebel am kalten Dachraum bleibt, wie er ist: ein eigener Ort ohne neue Dämmung
  const giebelZiel = l.kaltgiebel ? eigene(GIEBEL, 'ziel') : undefined, giebelBeleg = String(giebelZiel?.werte.beleg ?? '');
  if (giebelZiel?.werte.wort === 'nein') wandort.set('wand.giebel', ortVon({ id: 'giebel', name: 'Giebel am kalten Dachraum', flaeche: 0, belege: [], raeume: new Set(), ziel: { wert: '0', stufe: belege.get(giebelBeleg)?.stufe ?? 'B', beleg: giebelBeleg || null } }, 'daemmung_cm'));
  // unter einer Aufstockung gehen das Dachgeschoss und die Giebel mit dem alten Dach: Dort wird nichts mehr gedämmt oder getauscht
  const aufstockung = (neubau.anbauten ?? []).find((t) => istAufstockung(t.werte)), alt = (teil: Huellteil): Zielort => ortVon({ id: 'altesdach', name: ALTES_DACH, flaeche: 0, belege: [], raeume: new Set(), ziel: { wert: teil === 'fenster' ? 'keine' : '0', stufe: 'B', beleg: aufstockung!.beleg ?? null } }, teil);
  if (aufstockung) for (const w of waende) if (w.dach) wandort.set(w.id, alt('daemmung_cm'));
  const fensterEl = fenster.flatMap(({ w, id }): Element[] => {
    const name = `Fenster ${w.name}`, el = (mehr: Partial<Element> = {}): Element => ({ id, art: 'fenster', teilVon: huelle, an: w.id, ebene: w.ebene, name, ...mehr }); if (aufstockung && w.dach) return [el({ ort: alt('fenster') })]; if (!neubau.innen) return [el()];
    const o = ortsziele(neubau.innen, 'fenster', w.ebene), ort = o.geschoss ? { ort: ortVon(o.geschoss, 'fenster') } : {}, imPlan = planTeile.get(id), nutzbar = Math.max(wohnflaecheVon(l.geschosse.find((x) => x.ebene === w.ebene)?.flaeche ?? 0), o.bewohnt), aus: Element[] = [];
    // eine Wohnung hat die Fenster ihrer Räume, wenn der Plan sie zeigt – sonst so viel der Fensterfläche ihres Geschosses, wie sie von dessen Wohnfläche hat
    const vonPlan = (x: Ortsziel) => fenster.filter((f) => f.w.ebene === w.ebene).flatMap((f) => (f.w.plan?.fensterTeile ?? []).filter((t) => x.raeume.has(String(t.ort.raum ?? ''))));
    let rest = 1, uebrig = imPlan;
    for (const x of o.wohnungen) {
      const eigene = (imPlan ?? []).filter((t) => x.raeume.has(String(t.ort.raum ?? ''))), nr = `${id}@${x.id}`, dort = { id: nr, name: `${name} · ${x.name}` };
      if (imPlan) {
        if (!eigene.length) { if (!vonPlan(x).length && !w.id.endsWith('.plan')) ohneOrt.push(`Fenster ${x.name}: Im Plan steht nicht, welche dazugehören – am Fenster den Raum angeben`); continue; }
        const beleg = schwaechster(eigene.map((t) => t.beleg), (b) => belege.get(b)?.stufe); if (!beleg || !belege.has(beleg)) continue;
        planTeile.set(nr, eigene); ausPlan.push(belegt(nr, FLAECHE, rund2(eigene.reduce((m, t) => m + t.flaeche, 0)), beleg)); uebrig = uebrig!.filter((t) => !eigene.includes(t));
      } else {
        const anteil = nutzbar > 0 ? Math.min(rest, x.flaeche / nutzbar) : 0; if (!anteil || vonPlan(x).length) continue;
        rest -= anteil; raumbelege.set(nr, x.belege);
        ausPlan.push(a(nr, WOHNUNGSANTEIL, rundAuf(anteil, 3), [l.flaechen ? stufe : 'D', ...x.belege.map((b) => belege.get(b)?.stufe ?? 'D')].sort().at(-1)!, `Räume der Wohnung ${runde(x.flaeche)} m² von rund ${runde(nutzbar)} m² Wohnfläche des Geschosses`));
      }
      aus.push(el({ ...dort, ort: ortVon(x, 'fenster', true) }));
    }
    if (!aus.length) return [el(ort)];
    if (imPlan) { planTeile.set(id, uebrig!); const beleg = schwaechster(uebrig!.map((t) => t.beleg), (b) => belege.get(b)?.stufe) ?? w.plan!.fensterBeleg!; ausPlan.push(belegt(id, FLAECHE, rund2(uebrig!.reduce((m, t) => m + t.flaeche, 0)), beleg)); }
    else ausPlan.push(a(id, WOHNUNGSANTEIL, rundAuf(rest, 3), l.flaechen ? stufe : 'D', 'was die Wohnungen mit einem eigenen Ziel übrig lassen'));
    return [el({ ...ort, name: `${name} (übrige)` }), ...aus];
  });
  // die untere Grenze: über einem unbeheizten Keller seine Decke, ohne Keller der Boden – ein beheizter Keller hat seine eigene Hülle (noch nicht gerechnet)
  const untenEl = !bibliothek?.unten ? null : l.unten === 'keller_kalt' ? { id: 'kellerdecke', art: 'kellerdecke' as const, teilVon: huelle, ebene: -1, name: 'Kellerdecke' } : l.unten === 'kein_keller' ? { id: 'boden', art: 'boden' as const, teilVon: huelle, ebene: 0, name: 'Bodenplatte' } : null;
  if (kalt) mass('decke_oben', FLAECHE, HAUSMASS.grund, 1, geschaetzt);
  if (untenEl) mass(untenEl.id, FLAECHE, HAUSMASS.grund, 1, geschaetzt);
  // Wohngebäude, wo weder Plan noch Landesmodell etwas sagt: die Flächen aus dem Flächenschätzverfahren, mit dem Beleg der Bibliothek. Die Nettofläche einer Wand
  // und ihre Fenster hängen immer auch daran (der Anteil der Fenster), solange kein Plan sie zeigt
  const formel = gespeichert(teil.flaechen), formelBeleg = formel[0]?.beleg, belegtDurchFormel = (x: Aussage): Aussage => (formelBeleg ? { ...x, beleg: formelBeleg } : x), ausFormel = (el: string, eig: string, wert?: number) => {
    const x = formel.find((y) => y.eigenschaft === eig); if (!x || planTeile.has(el) || flaechenBeleg.has(el)) return;
    ausPlan.push({ ...x, id: `${el}.${FLAECHE}.formel`, element: el, eigenschaft: FLAECHE, wert: wert == null ? x.wert : rund2(wert) }); flaechenBeleg.set(el, x.beleg!);
  };
  if (kalt) ausFormel('decke_oben', BODENFLAECHE);
  if (untenEl) ausFormel(untenEl.id, BODENFLAECHE);
  if (geneigt || ausbau) ausFormel('dach', DACHSCHRAEGE, dachflaeche);
  if (formelBeleg) for (const el of [...waende, ...fensterEl].map((x) => x.id)) if (!planTeile.has(el)) flaechenBeleg.set(el, schwaechster([formelBeleg, ...raumbelege.get(el) ?? []], (id) => belege.get(id)?.stufe) ?? formelBeleg);
  // das Dach über einem kalten Dachraum und das Flachdach: Es gibt sie, auch wenn (noch) nicht mit ihnen gerechnet wird – nur ihre Größe
  const flach = form === 'flach' || ['nichts', 'staffel'].includes(l.dachOben), dachBeleg = String(eigene(HAUSMASS.dach)?.werte.beleg ?? ''), dachMass = belege.has(dachBeleg) ? Number(eigene(HAUSMASS.dach)!.werte.zahl) : 0;
  const dachHeute = g.nutzung === 'wohnung' || geneigt || ausbau || plan?.dach.length || !(flach || (kalt && l.grad[form])) ? null
    : { name: flach ? 'Flachdach' : 'Dach', flaeche: runde(dachMass || (flach ? l.grund : dach(form as Dachform, hausLaenge, hausBreite, Number(eigene('dachneigung')?.werte.zahl) || l.grad[form]!).dachflaeche)), ...(dachMass ? { beleg: dachBeleg } : {}) };
  // die Anlagen: je ein Element, sobald etwas über sie bekannt ist – aus der Erhebung oder gesagt. Einzelne Wohnungen haben keine eigene
  const anlagen = g.nutzung === 'wohnung' ? [] : (Object.keys(ANLAGEN) as Anlage[]).filter((x) => teil[x].length > 0 || !!eigene(x)), einheiten = Number(g.einheiten) || 0;
  const amBoden = zeilen.some((z) => z.werte.eigenschaft === 'daemmung_cm' && z.werte.zustand === 'ziel' && Number(z.werte.zahl) > 0) ? waende.filter((w) => w.ebene === 0 && !w.ungeheizt) : [];
  const aussagen: Aussage[] = [
    ...ausPlan,
    ...waende.flatMap((w) => [
      ...(w.imPlan && w.imPlanBeleg && belege.has(w.imPlanBeleg) ? [belegt(w.id, IM_PLAN, rund2(w.imPlan), w.imPlanBeleg)] : []),
      ...(planTeile.has(w.id) || fensterteil.has(w.id) ? [] : w.anteil != null ? [belegtDurchFormel(a(w.id, GESCHOSSANTEIL, w.anteil, stufe, schaetz))] : w.dach ? [a(w.id, 'haus_laenge', runde(hausLaenge), 'D', rechteck), a(w.id, 'haus_breite', runde(hausBreite), 'D', rechteck)]
        : [a(w.id, 'laenge', runde(w.ganz / w.hoehe), stufe, schaetz), a(w.id, 'hoehe', w.hoehe, stufe, schaetz)]),
      !w.ganz ? a(w.id, 'oeffnungen_m2', 0, 'D', 'der Plan zeigt hier keine Fenster mit Maßen') : (ausbau || w.ungeheizt) && w.dach ? a(w.id, 'oeffnungen_m2', 0, 'D', 'Fenster im Giebel sind nicht bekannt') : g.fensteranteil === 'gross' ? a(w.id, 'oeffnungen_m2', runde(w.fenster * (fensterteil.get(w.id) ?? 1)), 'D', `${schaetz}, 1,4-fach für große Fenster`) : belegtDurchFormel(a(w.id, 'oeffnungen_m2', runde(w.fenster * (fensterteil.get(w.id) ?? 1)), stufe, schaetz)), a(w.id, 'fensterbank_m', runde((w.fenster * (fensterteil.get(w.id) ?? 1)) / 1.3), 'D', 'Fensterfläche ÷ 1,30 m Höhe'),
      ...(w.fenster > 0 && !(planTeile.has(w.id) && w.plan?.fenster != null) ? [a(w.id, LEIBUNG_M, runde(w.fenster * (fensterteil.get(w.id) ?? 1) * LEIBUNG_JE_M2), 'D', `Fensterfläche${LEIBUNG_TEXT}`)] : [])]),
    // der Sockel zur neuen Fassadendämmung (sockel.ts) – nur, wo eine gewählt ist
    ...(amBoden.length ? [...(eigene(SOCKEL, 'ziel') ? [] : [a(huelle, SOCKEL, 'ja', 'D', 'noch nicht gesagt – mitgerechnet', 'ziel')]), ...amBoden.flatMap((w) => [a(w.id, GESCHOSSHOEHE, w.hoehe, 'D', 'Höhe des Geschosses in der Rechnung'), a(w.id, SOCKEL_HOEHE, HOEHE, 'D', `Bauteilvorlage ${VORLAGE_SOCKEL}: Sockelhöhe ca. 0,6 m`),
      a(w.id, SOCKEL_LAGE, l.unten.startsWith('keller') || (!l.unten && !!g.keller && g.keller !== 'ohne') ? 'darunter' : 'in_wand', 'D', 'die Wandfläche beginnt am Fußboden des Erdgeschosses')])] : []),
    // Wohngebäude: die Fassade eines Geschosses je nach Nachbarhäusern – am Gebäude angegeben, hier gesagt oder angenommen
    ...(l.flaechen ? [...(l.nachbarn && !eigene(NACHBARN) ? [a(huelle, NACHBARN, l.nachbarn, 'B', 'Angabe am Gebäude')] : []), ...gespeichert(teil.nachbarn), ...formel.filter((x) => x.eigenschaft === FASSADE)] : []),
    // Dach: Form aus den Angaben zum Gebäude
    ...Object.entries(l.angenommen).map(([e, w]) => a(huelle, e, w, 'D', QUELLE_FAELLE)),
    ...(geneigt || ausbau || l.kaltgiebel ? [...(eigene('dachform') ? [] : [g.dachform ? a(huelle, 'dachform', form, 'B', 'Angabe am Gebäude') : a(huelle, 'dachform', form, 'D', 'Dachform nicht angegeben – als Satteldach gerechnet')]), ...gespeichert(teil.dachform)] : []),
    ...gespeichert(teil.wand),
    ...aussagenAusZeilen(eigen, belege),
    ...(l.kaltgiebel && !giebelZiel ? [a(huelle, GIEBEL, 'ja', 'D', 'noch nicht gesagt – mitgerechnet', 'ziel')] : []),
    ...(eigene('daemmung_cm', 'ziel') ? [] : [a(huelle, 'daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')]),
    ...(geneigt || ausbau ? [a('dach', 'haus_laenge', runde(hausLaenge), 'D', rechteck), a('dach', 'haus_breite', runde(hausBreite), 'D', rechteck),
      ...gespeichert(teil.dach),
      ...(eigene('dach_verfahren', 'ziel') ? [] : [ausbau ? a(huelle, 'dach_verfahren', 'innen', 'D', 'noch nicht gewählt – gerechnet mit der dünnsten Dämmung der Vorlage', 'ziel') : a(huelle, 'dach_verfahren', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
    ...(kalt ? [a('decke_oben', 'haus_laenge', runde(hausLaenge), 'D', rechteck), a('decke_oben', 'haus_breite', runde(hausBreite), 'D', rechteck),
      ...gespeichert(teil.decke),
      ...(eigene('ogd_daemmung_cm', 'ziel') ? [] : [a(huelle, 'ogd_daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
    ...gespeichert(teil.bestand),
    ...(untenEl ? [a(untenEl.id, 'haus_laenge', runde(hausLaenge), 'D', rechteck), a(untenEl.id, 'haus_breite', runde(hausBreite), 'D', rechteck), ...gespeichert(teil.unten),
      ...(untenEl.art === 'boden' || eigene('kellerdecke_daemmung', 'ziel') ? [] : [a(huelle, 'kellerdecke_daemmung', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
    ...anlagen.flatMap((x) => [...gespeichert(teil[x]), einheiten ? a(x, 'einheiten', einheiten, 'B', 'Angabe am Gebäude') : l.hausart === 'mfh' ? a(x, 'einheiten', 3, 'D', 'Mehrfamilienhaus: mindestens drei Wohnungen') : a(x, 'einheiten', 1, 'D', 'Zahl der Wohnungen nicht angegeben – eine angenommen'),
      ...(eigene(x, 'ziel') ? [] : [a(huelle, x, 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')]),
      ...(eigene(`${x}_leistung`, 'ziel') ? [] : [a(huelle, `${x}_leistung`, '', 'D', 'noch nicht gewählt – gerechnet mit der ersten üblichen Variante der Vorlage', 'ziel')])]),
    ...(fenster.length ? [...gespeichert(teil.fenster), ...(eigene('fenster', 'ziel') ? [] : [a(huelle, 'fenster', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
  ];
  // was innen neu wird: je Bereich und Teil ein Element, mit der Entscheidung dazu
  const innen = neubau.innen ? innenElemente(huelle, neubau.innen, neubau.vorlagen) : { elemente: [], aussagen: [] };
  // … und was angebaut wird: jeder Anbau für sich gerechnet wie ein Neubau, dann Teil dieses Hauses
  // … oder aufgestockt: auf der Grundfläche des Geschosses darunter, mit dem Abbruch des alten Dachs. Es gibt eine Aufstockung je Haus
  const mitDachgeschoss = l.dachOben === 'ausgebaut' && form !== 'flach', bleibendes = l.geschosse.filter((x) => !(mitDachgeschoss && x.ebene === l.oberstes) && !x.neu), unter = bleibendes.at(-1), dachgeschoss = !!aufstockung && mitDachgeschoss ? l.geschosse.at(-1)! : null;
  const unterbau = (): Unterbau => { const flachdach = flach && !dachgeschoss, dachteile = plan?.dach ?? [], steht = dachHeute?.flaeche ?? (dachMass || dachflaeche);
    const giebel = waende.filter((w) => w.dach), geruest = Number(eigene('daemmung_cm', 'ziel')?.werte.zahl) > 0 || eigene('kerndaemmung', 'ziel')?.werte.wort === 'ja';
    return { flaeche: unter?.flaeche ?? l.grund, frei: l.flaechen && l.nachbarn && l.flaechen.fassade.frei > 0 ? l.flaechen.fassade[l.nachbarn as Nachbarschaft] / l.flaechen.fassade.frei : 1, ab: (unter?.ebene ?? l.oberstes) + 1,
      // steht für die Fassade darunter schon ein Gerüst da, zählt nur das neue Stück
      unten: { hoehe: bleibendes.filter((x) => x.ebene >= 0).reduce((m, x) => m + x.hoehe, 0), fassade: geruest ? 0 : voll.reduce((m, w) => m + w.ganz, 0) },
      alt: { flach: flachdach, flaechen: dachteile.length ? dachteile.map((x) => ({ id: x.id, name: `Altes Dach abbrechen: ${x.name || 'Dachfläche'}`, flaeche: x.gedeckt ?? x.flaeche, text: `Dachfläche aus dem Plan ${runde(x.gedeckt ?? x.flaeche)} m²` }))
        : [{ name: 'Altes Dach abbrechen', flaeche: steht * (flachdach ? 1 : UEBERSTAND), text: `Dachfläche ${runde(steht)} m²${flachdach ? '' : ' mit 10 % Überstand'}` }],
      giebel: giebel.flatMap((w): Unterbau['alt']['giebel'] => (w.plan?.waende.length ? w.plan.waende.map((x) => ({ id: x.id, name: `Giebel und Drempel abbrechen: ${x.name}`, flaeche: x.flaeche })) : [{ kennung: w.id, name: 'Giebel und Drempel abbrechen', flaeche: w.netto }])),
      dachgeschoss: dachgeschoss && !neubau.dachgeschossErfasst ? dachgeschoss.flaeche : 0, treppe: !!dachgeschoss, gedaemmt: geneigt && eigene('dach_gedaemmt')?.werte.wort === 'ja' } }; };
  let aufgestockt: Aufgestockt | undefined;
  const anbauten = (neubau.anbauten ?? []).filter((t) => !istAufstockung(t.werte) || t === aufstockung).flatMap((t) => { const eigenT = eigeneZeilen(t.zeilen, belege), auf = t === aufstockung ? unterbau() : undefined, n = teilAlsNeubau(g, t.werte, eigenT, auf), lt = grundlagen(n, eigenT, h); if (!lt) return [];
    const x = neuHaus(lt, n, t.id, t.zeilen, eigenT, belege, h, { vorlagen: neubau.vorlagen, ...(auf && neubau.artenAb ? { arten: neubau.artenAb(auf.ab) } : {}) }), teilhaus = imHaus(huelle, t, x); if (!auf) return [{ ...teilhaus, fehlend: x.fehlend }];
    aufgestockt = { id: t.id, name: t.name, beleg: t.beleg ?? null, ab: auf.ab, geschosse: x.geschosse, geht: new Set(['dach', ...waende.filter((w) => w.dach).map((w) => w.id), ...fensterEl.filter((e) => waende.some((w) => w.dach && w.id === e.an)).map((e) => e.id)]),
      gehtImPlan: [...(plan?.dach ?? []).map((y) => y.id), ...waende.filter((w) => w.dach).flatMap((w) => [...(w.plan?.waende ?? []), ...(w.plan?.fensterTeile ?? [])].map((y) => y.id))], dachgeschoss: !!dachgeschoss, rohdecke: auf.alt.flach ? auf.flaeche : 0, ausgelassen: x.ausgelassen ?? [] };
    // was hier nichts zu tun gibt (keine Öffnung, wo schon eine Treppe hinaufführt), steht nicht zur Wahl – abgeschaltet bleibt es sichtbar
    const leer = new Set(teilhaus.elemente.filter((e) => e.neu!.teil.wege.every((w) => !w.teile.length && w.wert !== ABGESCHALTET && w.wert !== 'fenster')).map((e) => e.neu!.teil.teil));
    return [{ elemente: teilhaus.elemente.filter((e) => !leer.has(e.neu!.teil.teil)), aussagen: teilhaus.aussagen.filter((y) => ![...leer].some((z) => y.eigenschaft === neuEigenschaft(z))), fehlend: x.fehlend }]; });
  return {
    elemente: [{ id: huelle, art: 'huelle', name: 'Hülle' }, ...waende.map((w): Element => ({ id: w.id, art: w.dach ? 'dachwand' : 'aussenwand', teilVon: huelle, ebene: w.ebene, name: `${w.ungeheizt ? '' : 'Außenwand '}${w.name}${w.dach ? dazu('dach_oben') : ''}`, ...(w.ungeheizt ? { ungeheizt: true } : {}), ...(wandort.has(w.id) ? { ort: wandort.get(w.id)! } : {}) })),
      ...fensterEl,
      ...(kalt ? [{ id: 'decke_oben', art: 'decke_oben' as const, teilVon: huelle, ebene: l.oberstes, name: `Oberste Geschossdecke${dazu('dach_oben')}` }] : []),
      ...(geneigt || ausbau ? [{ id: 'dach', art: 'dach' as const, teilVon: huelle, name: `Dach${dazu('dach_oben')}`, ...(ausbau ? { kalt: true } : {}) }] : []), ...(untenEl ? [{ ...untenEl, name: `${untenEl.name}${dazu('unter_eg')}` }] : []), ...anlagen.map((x): Element => ({ id: x, art: x, teilVon: huelle, name: ANLAGEN[x].name, ...(x === 'photovoltaik' && (aufstockung ? aufstockung.werte.dach_oben === 'nichts' : flach) ? { flachdach: true } : {}) })), ...innen.elemente, ...anbauten.flatMap((x) => x.elemente)],
    geschosse: l.geschosse.map((x) => (x.beleg || !formelBeleg ? x : { ...x, beleg: formelBeleg })), dachHeute, aussagen: [...aussagen, ...ortsaussagen.values(), ...innen.aussagen, ...anbauten.flatMap((x) => x.aussagen)], planTeile, flaechenBeleg, fehlend: [...fehlend, ...anbauten.flatMap((x) => x.fehlend)], wandImPlan: imPlan.texte, dachImPlan: dachImPlan.texte, ...(aufgestockt ? { aufgestockt } : {}), ...(ohneOrt.length ? { ohneOrt: [...new Set(ohneOrt)] } : {}),
  };
}
