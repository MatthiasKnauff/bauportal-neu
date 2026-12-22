// Gebäudewissen – das Haus für die Rechnung. Aus dem Gebäude, den gespeicherten Aussagen und dem Vorwissen (Häufigkeiten je Bauzeit)
// entstehen die Elemente und Aussagen, mit denen der Rechenkern rechnet; aus den Daten der Kataloge (Positionen, Bauteilvorlagen,
// Bestandsaufbauten, Baustoffe) sein Katalog. Reine Funktionen ohne Datenbank und ohne KI: Die Ansicht und der Server (der die Bauteile
// des Gebäudemodells aus dem Gebäudewissen nachführt) rufen dieselben auf – so rechnen beide mit demselben Haus.
// Die Größe kommt vorerst aus der Schätzung des bisherigen Assistenten (schaetzung.ts), bis das Gebäudewissen sie selbst führt.
import type { Werte } from '../../kern/modell';
import { SEITEN } from '../../kern/massenmodell';
import { alleCodes, vorlageLesen, type VorlageDaten } from '../gebaeudemodell/baukasten';
import { schaetzen } from '../gebaeudemodell/schaetzung';
import type { Stoff } from '../waermeschutz/physik';
import { aussagenAusZeilen, type Aussage, type BelegDaten, type Stufe } from './aussagen';
import { bestandLesen, type Bestandsbauart } from './bestand';
import { bauzeit, vorwissenAussenwand, vorwissenDach, vorwissenDrempel, vorwissenObersteDecke, type Bauzeit, type Region } from './haeufigkeiten';
import { STOFFE } from './stoffe';
import type { Element, Katalog, Preis } from './wand';

// Die Positionen der Baudaten, mit denen gerechnet wird (Positionsdatenbank, nach Nummer): Gerüst, Fensterbank schmal/breit.
export const GERUEST = '001.01.001.02001', BANK_SCHMAL = '022.03.001.01001', BANK_BREIT = '022.03.001.02001';
// Die Außenwand rechnet aus zwei Bauteilvorlagen des Katalogs – ihre Schichten, Varianten und Positionen kommen von dort:
export const VORLAGE_WDVS = '335.01', VORLAGE_RUECKBAU = '394.07';   // „WDVS EPS“ und „Rückbau WDVS/Fassade“
// Ausgebautes Dach: von innen (Rückbau Bekleidung, Bekleidung mit Zwischensparrendämmung 160 mm, Dampfbremse) und von außen (Dachfang, Rückbau
// Deckung, Aufsparrendämmung PIR 140 mm, Konterlattung, Lattung, Tonziegel) – jeweils die Positionen „Bestand“ für mittlere Neigung
export const DACH_INNEN = { rueckbau: '039.06.004.01003', bekleidung: '039.05.001.01002', dampfbremse: '016.03.005.01004' };
export const DACH_AUSSEN = { fang: '001.01.007.01001', rueckbau: '394.06.001', daemmung: '016.03.004.01003', konterlattung: '016.02.003.01003', lattung: '020.01.003.01002', eindeckung: '020.02.001.01020' };
export const OGD: Record<number, string> = { 16: '016.03.006.01001', 24: '016.03.006.02001' };   // Dämmung oberste Geschossdecke begehbar, 160 / 240 mm
/** Übliche Neigung je Dachform, solange niemand sie festgestellt hat. */
export const NEIGUNG: Record<string, number> = { sattel: 35, walm: 30, pult: 12 };
export const KOLONNE = 3, STUNDEN_JE_TAG = 8;   // Annahme für die Dauer: drei Leute, acht Stunden – der Zeitansatz (h je Einheit) kommt aus der Position
/** So viele plausible Gebäude werden je Bereich höchstens durchgerechnet – in der Ansicht und am Server dieselbe Zahl: Beide führen dann
 *  dasselbe Gebäude als das wahrscheinlichste. */
export const VARIANTEN = 256;

/** Eine Position der Baudaten mit ihrem Zeitansatz. */
export type KatPos = Preis & { stunden: number; genauigkeit: string };
export interface Vorlagen { wdvs: VorlageDaten; rueckbauFassade: VorlageDaten }
/** Was aus den Katalogen gebraucht wird: Positionen nach Nummer, die beiden Vorlagen der Außenwand, die Bestandsaufbauten je Bauart, die Baustoffe nach Kennung. */
export interface Katalogdaten { positionen: Map<string, KatPos>; vorlagen: Vorlagen | null; bestand: Record<string, VorlageDaten>; baustoffe: Record<string, Stoff> }

/** Alle Positionsnummern, die die Rechnung braucht – die festen und die, die die beiden Vorlagen nennen. */
export const positionsnummern = (vorlagen: Vorlagen | null): string[] => [...new Set([GERUEST, BANK_SCHMAL, BANK_BREIT, ...(vorlagen ? [...alleCodes(vorlagen.wdvs), ...alleCodes(vorlagen.rueckbauFassade)] : []),
  ...Object.values(OGD), ...Object.values(DACH_INNEN), ...Object.values(DACH_AUSSEN)])];
/** Ab Fassung 2 des Bauteil-Baukastens sagt jede Rückbau-Variante, welche Schichten sie abdeckt – ohne das findet der Rückbau seine Variante nicht. */
export const baukastenVeraltet = (vorlagen: Vorlagen | null): boolean => !!vorlagen && !vorlagen.rueckbauFassade.schichten.some((s) => s.optionen.some((o) => o.deckt));
/** Die Bestandsaufbauten, für die Bauzeit des Hauses gelesen: was damals üblich war, und der amtliche Pauschalwert dieser Zeit. */
export const bestandFuer = (roh: Record<string, VorlageDaten>, zeit: Bauzeit | null): Record<string, Bestandsbauart> | null =>
  (zeit && Object.keys(roh).length ? Object.fromEntries(Object.entries(roh).map(([art, v]) => [art, bestandLesen(v, zeit)])) : null);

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
      stunden: Number(w.stunden) || 0, genauigkeit: String(w.genauigkeit ?? '') });
  }
  return je;
}
/** Die beiden Vorlagen der Außenwand aus Einträgen des Katalogs „Bauteilvorlagen“. `veraltet`: der Baukasten ist älter als Fassung 2. */
export function vorlagenAus(eintraege: Werte[]): { vorlagen: Vorlagen | null; veraltet: boolean } {
  const lies = (code: string): VorlageDaten | null => { const w = eintraege.find((x) => x.code === code); return w ? vorlageLesen(w.aufbau) : null; };
  const wdvs = lies(VORLAGE_WDVS), rueckbauFassade = lies(VORLAGE_RUECKBAU);
  return { vorlagen: wdvs && rueckbauFassade ? { wdvs, rueckbauFassade } : null, veraltet: baukastenVeraltet(rueckbauFassade ? { wdvs: wdvs ?? rueckbauFassade, rueckbauFassade } : null) };
}
/** Die Bestandsaufbauten der Außenwand je Bauart aus Einträgen des Katalogs „Bestandsaufbauten nach Baualter“. */
export const bestandsaufbautenAus = (eintraege: Werte[]): Record<string, VorlageDaten> =>
  Object.fromEntries(eintraege.filter((w) => w.bauteil === 'Außenwand' && w.bauart).map((w) => [String(w.bauart), vorlageLesen(w.aufbau)]));

/** Der Katalog des Rechenkerns aus den Daten der Kataloge. null: Es fehlt etwas, ohne das sich nicht rechnen lässt (Vorlagen, Gerüst,
 *  Fensterbank, Bestandsaufbauten dieser Bauzeit oder die Baustoffe). */
export function katalogAus(d: Katalogdaten, zeit: Bauzeit | null): Katalog | null {
  const q = d.positionen, vorlagen = d.vorlagen, geruest = q.get(GERUEST), schmal = q.get(BANK_SCHMAL), breit = q.get(BANK_BREIT), wand = bestandFuer(d.bestand, zeit);
  if (!vorlagen || baukastenVeraltet(vorlagen) || !geruest || !schmal || !wand || !Object.keys(d.baustoffe).length) return null;
  const jeTag = (stunden: number, anteil = 1) => (stunden > 0 ? (KOLONNE * STUNDEN_JE_TAG) / (stunden * anteil) : 0);
  const preis = (code: string): Preis | null => { const x = q.get(code); return x ? { ...x, jeTag: jeTag(x.stunden) || undefined } : null; };
  const mitTag = <T extends Record<string, string>>(codes: T): { [K in keyof T]: Preis } | null => {
    const aus: Record<string, Preis> = {};
    for (const [name, code] of Object.entries(codes)) { const x = preis(code); if (!x) return null; aus[name] = x; }
    return aus as { [K in keyof T]: Preis };
  };
  // Zeitansatz der ersten Position einer Schicht der Vorlage – der Rückhalt, falls die Positionen eines Schritts keinen eigenen haben
  const zeitVon = (v: VorlageDaten, schicht: RegExp) => q.get(v.schichten.find((x) => schicht.test(x.name))?.optionen.find((o) => o.teile.length)?.teile[0]?.[0] ?? '')?.stunden ?? 0;
  const innen = mitTag(DACH_INNEN), aussen = mitTag(DACH_AUSSEN);
  return { stoffe: { ...STOFFE, ...d.baustoffe }, bestand: { wand }, preis, vorlagen, ...(innen && aussen ? { dach: { innen: { cm: 16, ...innen }, aussen: { cm: 14, ...aussen } } } : {}), deckendaemmung: (cm) => q.get(OGD[cm] ?? '') ?? null, geruest, fensterbank: (cm) => (cm > 14 && breit ? breit : schmal),
    // Gerüst: zwei Drittel des Zeitansatzes für den Aufbau, ein Drittel für den Abbau (Annahme)
    leistungen: { geruestAuf: { schluessel: 'ga', name: 'Gerüst stellen', leistungswert: jeTag(geruest.stunden, 2 / 3) }, rueckbau: { schluessel: 'r', name: 'Altes WDVS zurückbauen', leistungswert: jeTag(zeitVon(vorlagen.rueckbauFassade, /fassade/i)) }, wdvs: { schluessel: 'w', name: 'Dämmung ansetzen, armieren, putzen', leistungswert: jeTag(zeitVon(vorlagen.wdvs, /dämm/i) || 0.88) },
      fensterbank: { schluessel: 'f', name: 'Fensterbänke setzen', leistungswert: jeTag(schmal.stunden) }, geruestAb: { schluessel: 'gb', name: 'Gerüst abbauen', leistungswert: jeTag(geruest.stunden, 1 / 3) },
      ...(q.get(OGD[16]!) ? { deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: jeTag(q.get(OGD[16]!)!.stunden) } } : {}) },
    bedingungen: ['Baustelleneinrichtung', 'Schutz von Fenstern und Belägen', 'Anschlüsse an Dach, Sockel und Bestand nach Aufwand', 'Entsorgung'] };
}

/** Was an der Hülle gespeichert ist, zum Nachschlagen: die Aussage zu einer Eigenschaft in einem Zustand, und ihr Wort. */
export function gespeichertes(zeilen: { id: string; werte: Werte }[]) {
  const eigene = (eig: string, zustand = 'bestand') => zeilen.find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand);
  const wort = (eig: string) => String(eigene(eig)?.werte.wort ?? '');
  return { eigene, wort, zeit: bauzeit(wort('baujahr')), region: (wort('landesteil') || 'nord') as Region };
}

export interface Haus { elemente: Element[]; aussagen: Aussage[] }
/** Das Haus für die Rechnung: je oberirdischem Geschoss eine Außenwand, dazu – je nach Dach – die oberste Geschossdecke oder das ausgebaute
 *  Dach. Die Größe aus der Schätzung des Assistenten (Stufe C), Bauart und Dämmung aus den Häufigkeiten der Bauzeit, dazu alles, was als
 *  Angabe am Gebäude gespeichert ist (`zeilen`, mit ihren Belegen). `huelle`: woran die Angaben zur Hülle hängen – die Kennung des Gebäudes.
 *  null: Die Angaben zum Gebäude reichen für eine Schätzung nicht. */
export function hausAus(g: Werte, huelle: string, zeilen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>): Haus | null {
  const s = schaetzen(g);
  if ('fehlt' in s) return null;
  const { eigene, zeit, region } = gespeichertes(zeilen), jahr = zeit?.jahr;
  // je oberirdischem Geschoss eine Wand – Flächen aus der Schätzung des Assistenten (das Dachgeschoss zählt dort nur mit Giebel und Drempel)
  const a = (el: string, eig: string, wert: string | number, stufe: Stufe, quelle: string, zustand: 'bestand' | 'ziel' = 'bestand'): Aussage => ({ id: `${el}.${eig}.${quelle}`, element: el, eigenschaft: eig, wert, stufe, quelle, zustand });
  const schaetz = 'Schätzung aus den Angaben zum Gebäude', runde = (n: number) => Math.round(n * 10) / 10;
  const form = String(g.dachform ?? ''), geneigt = g.dach_oben === 'ausgebaut' && ['sattel', 'walm', 'pult'].includes(form);
  const oberstes = Math.max(...s.geschosse.map((x) => x.ebene));
  const waende = s.geschosse.filter((x) => x.ebene >= 0 && x.hoehe > 0).flatMap((x) => {
    const von = (art: string) => s.bauteile.filter((t) => t.art === art && t.geschoss === x.schluessel).reduce((m, t) => m + t.menge, 0);
    const netto = von('aussenwand'), fenster = von('fenster');
    return netto > 0 ? [{ id: `wand.${x.schluessel}`, name: x.name, hoehe: x.hoehe, brutto: netto + fenster, fenster, dach: geneigt && x.ebene === oberstes }] : [];
  });
  if (!waende.length) return null;
  // Hausmaße für das Dach: das Rechteck der Schätzung (Länge : Breite = 1,5 : 1) über dem größten Geschoss – der Giebel steht an der kurzen Seite
  const grund = Math.max(...s.geschosse.filter((x) => x.ebene >= 0).map((x) => x.flaeche)), hausBreite = Math.sqrt(grund / SEITEN), hausLaenge = hausBreite * SEITEN;
  // kaltes Dach: die oberste Geschossdecke ist die Grenze nach oben
  const kalt = g.dach_oben === 'kalt';
  const rechteck = 'Grundriss als Rechteck 1,5 : 1 angenommen';
  return {
    elemente: [{ id: huelle, art: 'huelle', name: 'Hülle' }, ...waende.map((w): Element => ({ id: w.id, art: w.dach ? 'dachwand' : 'aussenwand', teilVon: huelle, name: `Außenwand ${w.name}` })),
      ...(kalt ? [{ id: 'decke_oben', art: 'decke_oben' as const, teilVon: huelle, name: 'Oberste Geschossdecke' }] : []),
      ...(geneigt ? [{ id: 'dach', art: 'dach' as const, teilVon: huelle, name: 'Dach' }] : [])],
    aussagen: [
      ...waende.flatMap((w) => [
        ...(w.dach ? [a(w.id, 'haus_laenge', runde(hausLaenge), 'C', rechteck), a(w.id, 'haus_breite', runde(hausBreite), 'C', rechteck)]
          : [a(w.id, 'laenge', runde(w.brutto / w.hoehe), 'C', schaetz), a(w.id, 'hoehe', w.hoehe, 'C', schaetz)]),
        a(w.id, 'oeffnungen_m2', runde(w.fenster), 'C', schaetz), a(w.id, 'fensterbank_m', runde(w.fenster / 1.3), 'C', 'Fensterfläche ÷ 1,30 m Höhe')]),
      // Dach: Form aus den Angaben zum Gebäude; Neigung und Drempelhöhe, solange niemand sie festgestellt hat, als Annahme –
      // für die Drempelhöhe gibt es keine Statistik, die vier Höhen gelten deshalb als gleich wahrscheinlich
      ...(geneigt ? [a(huelle, 'dachform', form, 'B', 'Angabe am Gebäude'),
        ...(eigene('dachneigung') ? [] : [a(huelle, 'dachneigung', NEIGUNG[form]!, 'D', 'übliche Neigung dieser Dachform')]),
        ...(eigene('drempel_m') || !jahr ? [] : vorwissenDrempel(huelle, jahr))] : []),
      ...(jahr ? vorwissenAussenwand(huelle, jahr, region) : []),
      ...aussagenAusZeilen(zeilen, belege),
      ...(eigene('daemmung_cm', 'ziel') ? [] : [a(huelle, 'daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')]),
      ...(geneigt ? [a('dach', 'haus_laenge', runde(hausLaenge), 'C', rechteck), a('dach', 'haus_breite', runde(hausBreite), 'C', rechteck),
        ...(jahr ? vorwissenDach(huelle, jahr) : []),
        ...(eigene('dach_verfahren', 'ziel') ? [] : [a(huelle, 'dach_verfahren', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
      ...(kalt ? [a('decke_oben', 'haus_laenge', runde(hausLaenge), 'C', rechteck), a('decke_oben', 'haus_breite', runde(hausBreite), 'C', rechteck),
        ...(jahr ? vorwissenObersteDecke(huelle, jahr) : []),
        ...(eigene('ogd_daemmung_cm', 'ziel') ? [] : [a(huelle, 'ogd_daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
    ],
  };
}
