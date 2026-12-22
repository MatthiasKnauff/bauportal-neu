// Gebäudewissen – der Durchstich: Außenwände einmal durch alle Ebenen. Aus Aussagen (Länge, Höhe, Bauart, schon gedämmt?) und der
// Entscheidung fürs Ziel (Dämmstärke) entstehen U-Wert vorher und nachher, Teilelemente (Dämmung, Gerüst, Fensterbank), Positionen
// mit Preisen von/mittel/bis, die Arbeitsschritte der Maßnahme mit Dauer und ein LV-Entwurf – jeweils als Bandbreite über die
// plausiblen Gebäude. Preise und Zeitwerte kommen von außen (Katalog des Bauportals), der U-Wert vom Baustein des Wärmeschutzes.
// Reine Rechnung ohne Datenbank und ohne KI.
import { uWert, type Schicht, type Stoff } from '../waermeschutz/physik';
import { geltung, type Aussage, type Stufe, type Wert } from './aussagen';
import { Netz, type Regel } from './netz';
import { GEWERK } from './preisstreuung';
import { dach, type Dachform } from './dach';
import { alsOffen, bandAus, falte, varianten, verdichte, type Band, type OffeneEigenschaft, type Variante, type Verteilung } from './varianten';

export interface Element { id: string; art: 'huelle' | 'aussenwand' | 'dachwand' | 'decke_oben' | 'dach'; teilVon?: string; name: string }   // dachwand: die Wand des Dachgeschosses – Giebel und Drempel aus der Dachgeometrie
export interface Preis { code: string; kurz: string; einheit: string; von: number; mittel: number; bis: number; jeTag?: number /* Menge je Arbeitstag – für Positionen, die ihr eigener Arbeitsschritt sind */ }
/** Ausgebautes Steildach dämmen – zwei Verfahren mit ihren Positionen (Stoffe dazu: gipskarton, holz, daemmung_zwischen, daemmung_auf). */
export interface DachKatalog {
  innen: { cm: number; rueckbau: Preis; bekleidung: Preis; dampfbremse: Preis };                                         // zwischen den Sparren, von innen: Bekleidung ab, Dämmung und Dampfbremse, neue Bekleidung
  aussen: { cm: number; fang: Preis; rueckbau: Preis; daemmung: Preis; konterlattung: Preis; lattung: Preis; eindeckung: Preis };   // auf den Sparren, von außen: Deckung ab, Dämmung, Lattung, neue Deckung
}
export interface Leistung { schluessel: string; name: string; leistungswert: number /* Menge je Arbeitstag */ }
export interface Katalog {
  stoffe: Record<string, Stoff>;                       // innenputz, mauerwerk, luft, verblender, daemmung_alt, daemmung_neu, aussenputz
  wdvs: (cm: number, altputz: boolean) => Preis | null; // Position der Dämmung in dieser Stärke – auf Altputz eine andere als auf neuem Untergrund
  rueckbau: (cm: number) => Preis | null;              // Rückbau eines vorhandenen WDVS dieser Stärke
  geruest: Preis; fensterbank: (cm: number) => Preis;  // die Fensterbank hängt an der Dämmstärke (Ausladung)
  dach?: DachKatalog;
  deckendaemmung?: (cm: number) => Preis | null;       // Dämmung der obersten Geschossdecke in dieser Stärke (Stoffe dazu: beton, daemmung_decke)
  leistungen: { geruestAuf: Leistung; rueckbau: Leistung; wdvs: Leistung; fensterbank: Leistung; geruestAb: Leistung; deckendaemmung?: Leistung };
  bedingungen: string[];                               // was an keinem Bauteil hängt (allgemeine und gewerkspezifische Bedingungen, Arbeiten nach Aufwand)
}
export interface Teilelement { element: string; art: 'rueckbau' | 'daemmung' | 'geruest' | 'fensterbank' | 'decke' | 'dach'; menge: number; einheit: string; preis: Preis }
export interface Schritt { name: string; menge: number; tage: number }
export interface WandErgebnis { flaeche: number; uBestand: number; uZiel: number; flaecheDecke: number; uDeckeBestand: number | null; uDeckeZiel: number | null; flaecheDach: number; uDachBestand: number | null; uDachZiel: number | null; teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; schritte: Schritt[]; tage: number }

/** Eigenschaften, die es nur unter einer Bedingung gibt: Name → hängt an (Eigenschaft, Wert), sonst gilt … */
const BEDINGT: Record<string, { von: string; wert: Wert; sonst: Wert }> = { daemmung_cm: { von: 'gedaemmt', wert: 'ja', sonst: 0 }, ogd_daemmung_cm: { von: 'ogd_gedaemmt', wert: 'ja', sonst: 0 }, dach_daemmung_cm: { von: 'dach_gedaemmt', wert: 'ja', sonst: 0 } };
const EIGEN_WAND = ['laenge', 'hoehe', 'oeffnungen_m2', 'fensterbank_m'];
const EIGEN_DACHWAND = ['haus_laenge', 'haus_breite', 'oeffnungen_m2', 'fensterbank_m'];
const EIGEN_DACH = ['dachform', 'dachneigung', 'drempel_m'];   // an der Hülle – nur gefragt, wenn es eine Dachwand gibt
const EIGEN_BAU = ['bauart', 'dicke_cm', 'gedaemmt', 'daemmung_cm'];
const EIGEN_DECKE = ['haus_laenge', 'haus_breite'];
const EIGEN_STEILDACH = ['dach_gedaemmt', 'dach_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es ein ausgebautes Steildach gibt
/** Verfahren, ein ausgebautes Steildach zu dämmen. */
export type Dachverfahren = 'keine' | 'innen' | 'aussen';
const EIGEN_OGD = ['ogd_gedaemmt', 'ogd_daemmung_cm'];   // an der Hülle – nur gefragt, wenn es eine oberste Geschossdecke gibt
/** Dämmstärken der obersten Geschossdecke, die es als Position gibt (cm). */
export const OGD_STAERKEN = [16, 24];
/** Was fürs verbindliche LV belegt sein muss (Stufe A oder B) – sonst bleibt es ein Entwurf (Schranke). */
const MASSGEBLICH = [...EIGEN_WAND, ...EIGEN_DACHWAND, ...EIGEN_DACH, 'bauart', 'gedaemmt', 'ogd_gedaemmt', 'dach_gedaemmt'];

/** Aufbau der Bestandswand von innen nach außen aus Bauart, Dicke und vorhandener Dämmung. */
function schichtenBestand(k: Katalog, bauart: Wert, dickeCm: number, gedaemmt: Wert, daemmCm: number): Schicht[] {
  const s = k.stoffe, m = dickeCm / 100, d = gedaemmt === 'ja' ? daemmCm / 100 : 0;
  const alt = d > 0 ? [{ stoff: s.daemmung_alt!, d }] : [];
  if (bauart === 'zweischalig')   // Innenschale, Kerndämmung oder Luft, Verblender 11,5 cm
    return [{ stoff: s.innenputz!, d: 0.015 }, { stoff: s.mauerwerk!, d: Math.max(0.115, m - 0.115 - 0.06) }, ...(d > 0 ? alt : [{ stoff: s.luft!, d: 0.06 }]), { stoff: s.verblender!, d: 0.115 }];
  return [{ stoff: s.innenputz!, d: 0.015 }, { stoff: s.mauerwerk!, d: m }, ...alt, { stoff: s.aussenputz!, d: 0.02 }];
}

/** Sitzt außen ein WDVS? Bei einschaligem Mauerwerk ist eine vorhandene Dämmung ein WDVS; bei zweischaligem liegt sie im Kern und bleibt. */
const wdvsDa = (bauart: Wert, gedaemmt: Wert) => gedaemmt === 'ja' && bauart === 'einschalig';

/** Die Regeln für eine Wand. Eingänge heißen „<wand>.<eigenschaft>“; Bauart und Dämmung des Bestands stehen an der Hülle
 *  („<huelle>.<eigenschaft>“) und gelten für alle ihre Wände gemeinsam. */
/** Was für alle Wände einer Hülle gleich ist, wird einmal an der Hülle gerechnet: Aufbau und U-Werte. */
export function huelleRegeln(h: string, k: Katalog): Regel<unknown>[] {
  const hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const bau = [hn('bauart'), hn('dicke_cm'), hn('gedaemmt'), hn('daemmung_cm')];
  return [
    { ziel: hn('schichten'), aus: bau, rechne: (v) => schichtenBestand(k, v[bau[0]!] as Wert, z(v[bau[1]!]), v[bau[2]!] as Wert, z(v[bau[3]!])), text: 'Aufbau aus Bauart, Dicke und vorhandener Dämmung' },
    { ziel: hn('u_bestand'), aus: [hn('schichten')], rechne: (v) => uWert({ typ: 'wand', schichten: v[hn('schichten')] as Schicht[] }).u, text: 'U-Wert nach DIN EN ISO 6946' },
    { ziel: hn('u_ziel'), aus: [hn('schichten'), ...bau, hn('ziel_daemmung_cm')], rechne: (v) => {
      const cm = z(v[hn('ziel_daemmung_cm')]);
      if (!(cm > 0)) return uWert({ typ: 'wand', schichten: v[hn('schichten')] as Schicht[] }).u;
      // ein vorhandenes WDVS wird vorher zurückgebaut – die neue Dämmung sitzt auf der Wand ohne die alte
      const alt = schichtenBestand(k, v[bau[0]!] as Wert, z(v[bau[1]!]), wdvsDa(v[bau[0]!] as Wert, v[bau[2]!] as Wert) ? 'nein' : v[bau[2]!] as Wert, z(v[bau[3]!]));
      return uWert({ typ: 'wand', schichten: [...alt, { stoff: k.stoffe.daemmung_neu!, d: cm / 100 }, { stoff: k.stoffe.aussenputz!, d: 0.01 }] }).u;
    }, text: 'Bestandsaufbau (ohne ein zurückgebautes WDVS) + neue Dämmung + Putz' },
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
export function dachRegeln(d: string, h: string, k: Katalog): Regel<unknown>[] {
  const n = (e: string) => `${d}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x), st = k.stoffe;
  const form = [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung')], bau = [hn('dach_gedaemmt'), hn('dach_daemmung_cm')];
  const geo = (v: Record<string, unknown>) => dach(String(v[form[2]!]) as Dachform, z(v[form[0]!]), z(v[form[1]!]), z(v[form[3]!]));
  const sparren = (stoff: Stoff, cm: number): Schicht => ({ stoff, d: cm / 100, gefach: { stoff: st.holz!, anteil: 0.12, flucht: true } });
  const bestand = (v: Record<string, unknown>): Schicht[] => [{ stoff: st.gipskarton!, d: 0.0125 }, v[bau[0]!] === 'ja' && z(v[bau[1]!]) > 0 ? sparren(st.daemmung_alt!, z(v[bau[1]!])) : { stoff: st.luft!, d: 0.05 }];
  return [
    { ziel: n('flaeche'), aus: form, rechne: (v) => geo(v).dachflaeche, text: 'Dachfläche aus Hausmaßen, Dachform und Neigung' },
    { ziel: n('traufe'), aus: form, rechne: (v) => geo(v).traufe, text: 'Trauflänge aus Hausmaßen und Dachform' },
    { ziel: hn('dach_u_bestand'), aus: bau, rechne: (v) => uWert({ typ: 'steildach', schichten: bestand(v) }).u, text: 'U-Wert des Dachs (DIN EN ISO 6946, Sparrenanteil berücksichtigt)' },
    { ziel: hn('dach_u_ziel'), aus: [...bau, hn('ziel_dach_verfahren')], rechne: (v) => {
      const wie = v[hn('ziel_dach_verfahren')], kat = k.dach;
      if (!kat || wie === 'keine') return uWert({ typ: 'steildach', schichten: bestand(v) }).u;
      return uWert({ typ: 'steildach', schichten: wie === 'innen' ? [{ stoff: st.gipskarton!, d: 0.0125 }, sparren(st.daemmung_zwischen!, kat.innen.cm)] : [...bestand(v), { stoff: st.daemmung_auf!, d: kat.aussen.cm / 100 }] }).u;
    }, text: 'von innen: neue Dämmung zwischen den Sparren · von außen: Bestand + Dämmung auf den Sparren' },
    { ziel: n('teile'), aus: [n('flaeche'), n('traufe'), hn('ziel_dach_verfahren')], rechne: (v): Teilelement[] => {
      const wie = v[hn('ziel_dach_verfahren')], kat = k.dach, f = z(v[n('flaeche')]);
      if (!kat || (wie !== 'innen' && wie !== 'aussen')) return [];
      const teil = (preis: Preis, menge = f): Teilelement => ({ element: d, art: 'dach', menge, einheit: preis.einheit, preis });
      return wie === 'innen' ? [teil(kat.innen.rueckbau), teil(kat.innen.bekleidung), teil(kat.innen.dampfbremse)]
        : [teil(kat.aussen.fang, z(v[n('traufe')])), teil(kat.aussen.rueckbau), teil(kat.aussen.daemmung), teil(kat.aussen.konterlattung), teil(kat.aussen.lattung), teil(kat.aussen.eindeckung)];
    }, text: 'Positionen des gewählten Verfahrens auf der ganzen Dachfläche; der Dachfang nach Trauflänge' },
  ];
}

export function wandRegeln(w: string, h: string, k: Katalog, dachwand = false): Regel<unknown>[] {
  const n = (e: string) => `${w}.${e}`, hn = (e: string) => `${h}.${e}`, z = (x: unknown) => Number(x);
  const bau = [hn('bauart'), hn('dicke_cm'), hn('gedaemmt'), hn('daemmung_cm')];
  return [
    dachwand
      ? { ziel: n('brutto'), aus: [n('haus_laenge'), n('haus_breite'), hn('dachform'), hn('dachneigung'), hn('drempel_m')], rechne: (v) => {
          const d = dach(String(v[hn('dachform')]) as Dachform, z(v[n('haus_laenge')]), z(v[n('haus_breite')]), z(v[hn('dachneigung')]), z(v[hn('drempel_m')]));
          return d.giebel + d.drempel;
        }, text: 'Giebel über dem Drempel + Drempel ringsum, aus Dachform, Neigung und Drempelhöhe' }
      : { ziel: n('brutto'), aus: [n('laenge'), n('hoehe')], rechne: (v) => z(v[n('laenge')]) * z(v[n('hoehe')]), text: 'Länge × Höhe' },
    { ziel: n('flaeche'), aus: [n('brutto'), n('oeffnungen_m2')], rechne: (v) => Math.max(0, z(v[n('brutto')]) - z(v[n('oeffnungen_m2')])), text: 'Bruttofläche − Öffnungen' },
    { ziel: n('teile'), aus: [n('flaeche'), n('brutto'), n('fensterbank_m'), hn('ziel_daemmung_cm'), bau[0]!, bau[2]!, bau[3]!], rechne: (v): Teilelement[] => {
      const cm = z(v[hn('ziel_daemmung_cm')]), bauart = v[bau[0]!] as Wert, alt = wdvsDa(bauart, v[bau[2]!] as Wert);
      // Die Maßnahme hängt am Bestand: auf verputztem Mauerwerk gilt die Position „Altputz“, ein vorhandenes WDVS wird vorher zurückgebaut
      const p = k.wdvs(cm, bauart === 'einschalig'), ab = alt ? k.rueckbau(z(v[bau[3]!])) : null;
      if (!(cm > 0) || !p) return [];
      const fb = z(v[n('fensterbank_m')]), flaeche = z(v[n('flaeche')]);
      return [
        ...(ab ? [{ element: w, art: 'rueckbau' as const, menge: flaeche, einheit: 'm2', preis: ab }] : []),
        { element: w, art: 'daemmung', menge: flaeche, einheit: 'm2', preis: p },
        { element: w, art: 'geruest', menge: z(v[n('brutto')]), einheit: 'm2', preis: k.geruest },
        ...(fb > 0 ? [{ element: w, art: 'fensterbank' as const, menge: fb, einheit: 'm', preis: k.fensterbank(cm) }] : []),
      ];
    }, text: 'Teilelemente der Maßnahme nach dem Bestand: Rückbau eines vorhandenen WDVS, Dämmung auf der Nettofläche (auf Altputz eigene Position), Gerüst auf der Bruttofläche, Fensterbänke nach Länge' },
  ];
}

/** Die Maßnahme ist der Unterschied zwischen Bestand und Ziel; ihre Arbeitsschritte kommen aus dem Verfahren (Leistungskatalog). */
function massnahme(teile: Teilelement[], k: Katalog): Schritt[] {
  const summe = (art: Teilelement['art']) => teile.filter((t) => t.art === art).reduce((s, t) => s + t.menge, 0);
  const g = summe('geruest'), r = summe('rueckbau'), d = summe('daemmung'), f = summe('fensterbank'), dk = summe('decke'), l = k.leistungen;
  const schritt = (x: Leistung, menge: number): Schritt => ({ name: x.name, menge, tage: menge / x.leistungswert });
  return [
    ...(d > 0 ? [schritt(l.geruestAuf, g), ...(r > 0 ? [schritt(l.rueckbau, r)] : []), schritt(l.wdvs, d), ...(f > 0 ? [schritt(l.fensterbank, f)] : []), schritt(l.geruestAb, g)] : []),
    ...(dk > 0 && l.deckendaemmung ? [schritt(l.deckendaemmung, dk)] : []),
    // am Dach ist jede Position ihr eigener Schritt, in der Reihenfolge des Verfahrens
    ...teile.filter((t) => t.art === 'dach' && t.preis.jeTag).map((t): Schritt => ({ name: t.preis.kurz, menge: t.menge, tage: t.menge / t.preis.jeTag! })),
  ];
}

export interface Durchstich {
  offen: OffeneEigenschaft[];                // unbekannte Tatsachen des Bestands (mit Häufigkeiten)
  entscheidungen: OffeneEigenschaft[];       // unentschiedene Werte des Ziels – keine Streuung, sondern Wahl
  fehlt: string[];                           // Eingänge ohne jede Aussage
  varianten: number; abgedeckt: number;
  uBestand: Band | null; uZiel: Band | null; uDeckeBestand: Band | null; uDeckeZiel: Band | null; uDachBestand: Band | null; uDachZiel: Band | null; kosten: Band | null; kostenMarkt: Band | null; kostenVon: Band | null; kostenBis: Band | null; tage: Band | null;
  wahrscheinlichste: WandErgebnis | null;    // das gewichtigste Gebäude, ganz durchgerechnet
  lv: { amBauteil: { code: string; kurz: string; einheit: string; menge: number }[]; ohneBauteil: string[]; verbindlich: boolean; schranke: string[] };
  rueckfragen: { name: string; gewinn: number; breiteJetzt: number; breiteDanach: number }[];
  herkunft: (ziel: string) => { aussagen: string[]; weg: { ziel: string; text: string; aus: string[] }[] };
  folgen: (aussage: string) => string[];
}

/** Alles zusammen: Geltung je Eigenschaft bestimmen, offene Eigenschaften sammeln, die plausiblen Gebäude durchrechnen. */
export function durchstich(elemente: Element[], aussagen: Aussage[], k: Katalog, wahl: Record<string, Wert> = {}, zweck: 'kosten' | 'u' = 'kosten', grenze = 64): Durchstich {
  const huelle = elemente.find((e) => e.art === 'huelle')!, waende = elemente.filter((e) => e.art === 'aussenwand' || e.art === 'dachwand'), decken = elemente.filter((e) => e.art === 'decke_oben'), daecher = elemente.filter((e) => e.art === 'dach');
  const fest: Record<string, Wert> = {}, offen: OffeneEigenschaft[] = [], entscheidungen: OffeneEigenschaft[] = [], fehlt: string[] = [], stufen: Record<string, Stufe> = {};
  const nimm = (el: string, eig: string, zustand: 'bestand' | 'ziel', name: string) => {
    if (name in wahl) { fest[name] = wahl[name]!; return; }
    const g = geltung(aussagen, el, eig, zustand);
    if (g.gilt) { fest[name] = g.gilt.wert; stufen[name] = g.gilt.stufe; }
    else if (g.offen === 'unbekannt') offen.push(alsOffen(name, g.moeglich));
    else if (g.offen === 'unentschieden') entscheidungen.push(alsOffen(name, g.moeglich));
    else fehlt.push(name);
  };
  for (const e of [...(waende.length ? EIGEN_BAU : []), ...(decken.length ? EIGEN_OGD : []), ...(daecher.length ? EIGEN_STEILDACH : [])]) {
    const name = `${huelle.id}.${e}`, b = BEDINGT[e];
    // eine Eigenschaft, die es nur unter einer Bedingung gibt (Dämmstärke nur bei gedämmter Wand), ist sonst nicht offen
    if (b && `${huelle.id}.${b.von}` in fest && fest[`${huelle.id}.${b.von}`] !== b.wert && !(name in wahl)) fest[name] = b.sonst;
    else nimm(huelle.id, e, 'bestand', name);
  }
  if (waende.length) nimm(huelle.id, 'daemmung_cm', 'ziel', `${huelle.id}.ziel_daemmung_cm`);
  if (decken.length) nimm(huelle.id, 'ogd_daemmung_cm', 'ziel', `${huelle.id}.ziel_ogd_daemmung_cm`);
  for (const d of decken) for (const e of EIGEN_DECKE) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  const dachwand = waende.some((w) => w.art === 'dachwand');
  for (const e of EIGEN_DACH) if (dachwand || (daecher.length && e !== 'drempel_m')) nimm(huelle.id, e, 'bestand', `${huelle.id}.${e}`);
  if (daecher.length) nimm(huelle.id, 'dach_verfahren', 'ziel', `${huelle.id}.ziel_dach_verfahren`);
  for (const d of daecher) for (const e of EIGEN_DECKE) nimm(d.id, e, 'bestand', `${d.id}.${e}`);
  for (const w of waende) for (const e of w.art === 'dachwand' ? EIGEN_DACHWAND : EIGEN_WAND) nimm(w.id, e, 'bestand', `${w.id}.${e}`);

  const netz = new Netz<unknown>([...(waende.length ? huelleRegeln(huelle.id, k) : []), ...waende.flatMap((w) => wandRegeln(w.id, huelle.id, k, w.art === 'dachwand')),
    ...decken.slice(0, 1).flatMap((d) => deckeRegeln(d.id, huelle.id, k)), ...daecher.slice(0, 1).flatMap((d) => dachRegeln(d.id, huelle.id, k))]);
  for (const [n, w] of Object.entries(fest)) netz.setze(n, w);
  // Offene Entscheidungen streuen nicht: gerechnet wird mit der ersten Möglichkeit, bis gewählt ist (die Wahl kommt über `wahl`)
  for (const e of entscheidungen) netz.setze(e.name, e.moeglich[0]!.wert);

  // Was nichts miteinander zu tun hat, wird getrennt gerechnet: Außenwände, oberste Decke und Dach hängen an verschiedenen offenen
  // Eigenschaften. Je Gruppe werden ihre plausiblen Zustände einzeln durchgerechnet; die Summen (Kosten, Dauer) entstehen danach als
  // Summe unabhängiger Größen (Faltung) – so wächst die Rechnung mit der Summe, nicht mit dem Produkt der Möglichkeiten.
  type Teil = { teile: Teilelement[]; kosten: { von: number; mittel: number; bis: number }; tage: number; flaeche: number; uBestand: number | null; uZiel: number | null };
  const kostenVon = (teile: Teilelement[]) => { const summe = (was: 'von' | 'mittel' | 'bis') => teile.reduce((s, t) => s + t.menge * t.preis[was], 0); return { von: summe('von'), mittel: summe('mittel'), bis: summe('bis') }; };
  const bereiche: { art: 'wand' | 'decke' | 'dach'; elemente: Element[]; u: [string, string] }[] = [
    ...(waende.length ? [{ art: 'wand' as const, elemente: waende, u: [`${huelle.id}.u_bestand`, `${huelle.id}.u_ziel`] as [string, string] }] : []),
    ...decken.slice(0, 1).map((d) => ({ art: 'decke' as const, elemente: [d], u: [`${huelle.id}.ogd_u_bestand`, `${huelle.id}.ogd_u_ziel`] as [string, string] })),
    ...daecher.slice(0, 1).map((d) => ({ art: 'dach' as const, elemente: [d], u: [`${huelle.id}.dach_u_bestand`, `${huelle.id}.dach_u_ziel`] as [string, string] })),
  ];
  const offenNamen = new Set(offen.map((o) => o.name));
  const rechneBereich = (bereich: (typeof bereiche)[number]): Teil | null => {
    const ub = netz.lies(bereich.u[0]), uz = netz.lies(bereich.u[1]);
    if (typeof ub !== 'number' || typeof uz !== 'number') return null;
    let flaeche = 0; const teile: Teilelement[] = [];
    for (const e of bereich.elemente) {
      const f = netz.lies(`${e.id}.flaeche`), t = netz.lies(`${e.id}.teile`);
      if (typeof f !== 'number' || !Array.isArray(t)) return null;
      flaeche += f; teile.push(...(t as Teilelement[]));
    }
    return { teile, kosten: kostenVon(teile), tage: massnahme(teile, k).reduce((s, x) => s + x.tage, 0), flaeche, uBestand: ub, uZiel: uz };
  };
  // die offenen Eigenschaften je Bereich: alles, woran seine Ausgaben hängen
  const gruppen = bereiche.map((bereich) => {
    const haengtAn = new Set<string>();
    for (const ziel of [...bereich.u, ...bereich.elemente.flatMap((e) => [`${e.id}.flaeche`, `${e.id}.teile`])]) for (const n of netz.herkunft(ziel).aussagen) if (offenNamen.has(n)) haengtAn.add(n);
    const eigen = offen.filter((o) => haengtAn.has(o.name)), namen = eigen.map((o) => o.name);
    // Zustände, die sich nur in einer Eigenschaft unterscheiden, die es bei ihnen gar nicht gibt, sind derselbe Zustand
    const gleich = new Map<string, Variante>();
    for (const v of varianten(eigen, grenze * 4)) {   // erst zusammenlegen, dann begrenzen
      const werte = { ...v.werte };
      for (const [e, b] of Object.entries(BEDINGT)) { const n = `${huelle.id}.${e}`, von = `${huelle.id}.${b.von}`; if (n in werte && (von in werte ? werte[von] : fest[von]) !== b.wert) werte[n] = b.sonst; }
      const key = namen.map((n) => String(werte[n])).join('|'), da = gleich.get(key);
      if (da) da.gewicht += v.gewicht; else gleich.set(key, { werte, gewicht: v.gewicht });
    }
    const vs = [...gleich.values()].sort((a, b) => b.gewicht - a.gewicht).slice(0, grenze);
    const zustaende = vs.flatMap((v) => { for (const [n, w] of Object.entries(v.werte)) netz.setze(n, w); const t = rechneBereich(bereich); return t ? [{ v, t }] : []; });
    return { bereich, eigen, zustaende, abgedeckt: Math.min(1, vs.reduce((s, v) => s + v.gewicht, 0)) };
  });
  const rechenbar = gruppen.length > 0 && gruppen.every((g) => g.zustaende.length > 0);
  const anzahl = rechenbar ? gruppen.reduce((n, g) => n * g.zustaende.length, 1) : 0, abgedeckt = rechenbar ? gruppen.reduce((a, g) => a * g.abgedeckt, 1) : 0;
  type Gruppe = (typeof gruppen)[number];
  const verteilung = (g: Gruppe, f: (t: Teil) => number, nur?: (v: Variante) => boolean): Verteilung => g.zustaende.filter((z) => !nur || nur(z.v)).map((z) => ({ x: f(z.t), g: z.v.gewicht }));
  /** Summe über alle Bereiche; `statt` ersetzt die Verteilung eines Bereichs (für die Rückfragen: „wenn diese Eigenschaft bekannt wäre“). */
  const summe = (f: (t: Teil) => number, statt?: { g: Gruppe; v: Verteilung }): Verteilung =>
    gruppen.reduce<Verteilung>((s, g) => falte(s, statt?.g === g ? statt.v : verdichte(verteilung(g, f), 64)), [{ x: 0, g: 1 }]);
  const b = (f: (t: Teil) => number) => (rechenbar ? bandAus(summe(f), anzahl, abgedeckt) : null);
  const uBand = (art: 'wand' | 'decke' | 'dach', f: (t: Teil) => number | null) => { const g = gruppen.find((x) => x.bereich.art === art); return g?.zustaende.length ? bandAus(verteilung(g, (t) => f(t) ?? NaN).filter((p) => Number.isFinite(p.x)), g.zustaende.length, g.abgedeckt) : null; };
  // Kosten mit der gemessenen Streuung der Angebote: die Summe mal jede Stützstelle der Preisverteilung
  const kostenMittel = rechenbar ? summe((t) => t.kosten.mittel) : [];
  const kostenMarkt = rechenbar ? bandAus(kostenMittel.flatMap((p) => GEWERK.map(([faktor, anteil]) => ({ x: p.x * faktor, g: p.g * anteil }))), anzahl, abgedeckt) : null;
  // das gewichtigste Gebäude: je Bereich der gewichtigste Zustand, zusammen durchgerechnet
  const beste: WandErgebnis | null = rechenbar ? (() => {
    const je = (art: string) => gruppen.find((g) => g.bereich.art === art)?.zustaende[0]?.t ?? null;
    const w = je('wand'), d = je('decke'), a = je('dach'), teile = gruppen.flatMap((g) => g.zustaende[0]!.t.teile), schritte = massnahme(teile, k);
    return { flaeche: w?.flaeche ?? 0, uBestand: w?.uBestand ?? 0, uZiel: w?.uZiel ?? 0, flaecheDecke: d?.flaeche ?? 0, uDeckeBestand: d?.uBestand ?? null, uDeckeZiel: d?.uZiel ?? null,
      flaecheDach: a?.flaeche ?? 0, uDachBestand: a?.uBestand ?? null, uDachZiel: a?.uZiel ?? null, teile, kosten: kostenVon(teile), schritte, tage: schritte.reduce((s, x) => s + x.tage, 0) };
  })() : null;
  // Rückfragen nach Wirkung: um wie viel schrumpft die Spanne im Mittel, wenn diese eine Eigenschaft bekannt wäre?
  const mass = (t: Teil) => (zweck === 'kosten' ? t.kosten.mittel : t.uBestand ?? 0);
  const breite = (v: Verteilung) => { const x = bandAus(v, 0, 0); return x ? x.bis - x.von : 0; };
  const gesamt = (statt?: { g: Gruppe; v: Verteilung }) => (zweck === 'kosten' ? summe(mass, statt) : (() => { const g = gruppen.find((x) => x.bereich.art === 'wand'); return !g ? [] : statt?.g === g ? statt.v : verteilung(g, mass); })());
  const jetzt = rechenbar ? breite(gesamt()) : 0;
  /** Spanne im Mittel, wenn bekannt wäre, in welchem Teil einer Aufteilung der Zustand liegt (hier: nach dem Wert einer Eigenschaft). */
  const breiteNach = (g: Gruppe, name: string): number => {
    const werte = [...new Set(g.zustaende.map((z) => z.v.werte[name]))];
    let danach = 0, gewicht = 0;
    for (const w of werte) {
      const v = verteilung(g, mass, (x) => x.werte[name] === w), anteil = v.reduce((s, p) => s + p.g, 0);
      if (anteil > 0) { danach += anteil * breite(gesamt({ g, v: verdichte(v, 64) })); gewicht += anteil; }
    }
    return gewicht > 0 ? danach / gewicht : jetzt;
  };
  const fragen = !rechenbar ? [] : offen.map((o) => {
    const g = gruppen.find((x) => x.eigen.includes(o));
    if (!g) return { name: o.name, breiteJetzt: jetzt, breiteDanach: jetzt, gewinn: 0 };
    // eine Eigenschaft, die es nur unter einer Bedingung gibt (Dämmstärke nur, wenn gedämmt): ihr Wert verrät die Bedingung mit –
    // gezählt wird nur, was sie darüber hinaus bringt
    const bed = BEDINGT[o.name.slice(huelle.id.length + 1)], eltern = bed ? `${huelle.id}.${bed.von}` : '';
    const vorher = bed && g.eigen.some((x) => x.name === eltern) ? breiteNach(g, eltern) : jetzt, breiteDanach = breiteNach(g, o.name);
    return { name: o.name, breiteJetzt: vorher, breiteDanach, gewinn: vorher - breiteDanach };
  }).sort((x, y) => y.gewinn - x.gewinn);

  const positionen = new Map<string, { code: string; kurz: string; einheit: string; menge: number }>();
  for (const t of beste?.teile ?? []) { const p = positionen.get(t.preis.code) ?? { code: t.preis.code, kurz: t.preis.kurz, einheit: t.einheit, menge: 0 }; p.menge += t.menge; positionen.set(t.preis.code, p); }
  const schranke = [
    ...offen.filter((o) => MASSGEBLICH.some((m) => o.name.endsWith(`.${m}`))).map((o) => `${o.name} ist nur angenommen`),
    ...Object.entries(stufen).filter(([n, s]) => (s === 'C' || s === 'D') && MASSGEBLICH.some((m) => n.endsWith(`.${m}`))).map(([n]) => `${n} ist nicht belegt`),
    ...entscheidungen.map((e) => `${e.name} ist nicht entschieden`), ...fehlt.map((f) => `${f} fehlt`),
  ];
  return {
    offen, entscheidungen, fehlt, varianten: anzahl, abgedeckt,
    uBestand: uBand('wand', (t) => t.uBestand), uZiel: uBand('wand', (t) => t.uZiel), uDeckeBestand: uBand('decke', (t) => t.uBestand), uDeckeZiel: uBand('decke', (t) => t.uZiel),
    uDachBestand: uBand('dach', (t) => t.uBestand), uDachZiel: uBand('dach', (t) => t.uZiel),
    kosten: b((t) => t.kosten.mittel), kostenMarkt, kostenVon: b((t) => t.kosten.von), kostenBis: b((t) => t.kosten.bis), tage: b((t) => t.tage),
    wahrscheinlichste: beste,
    lv: { amBauteil: [...positionen.values()], ohneBauteil: k.bedingungen, verbindlich: !schranke.length, schranke },
    rueckfragen: fragen,
    herkunft: (ziel) => netz.herkunft(ziel), folgen: (a) => netz.folgen(a),
  };
}
