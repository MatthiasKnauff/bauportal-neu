// Musteraufbauten für den Wärmeschutz (wie bisher: gegliedert wie ein Bauteilkatalog – Wände, Decken, Dächer, je Dämmdicke eine Variante).
// Ein Muster wird zu einem Aufbau des Gebäudemodells mit Schichten in dessen Reihenfolge (außen → innen, Decken oben → unten); die
// Baustoffe kommen aus dem Baustoff-Katalog (Kennung „bs-<schlüssel>“). Hier nur die Daten und die Umrechnung, ohne Oberfläche.

import { kommaText } from '../../kern/werttext';
/** Eine Schicht: Baustoff, Dicke in cm, optional Gefach (Holz) mit Breite und Abstand in cm. */
export interface MusterSchicht { b: string; d: number; gefach?: { b: string; breite: number; abstand: number } }
/** typ: wie ws_bauteil.typ. Schichten hier von der warmen Seite aus (innen → außen bzw. bei Böden und Kellerdecken oben → unten) – „aufbauSchichten“ dreht sie, wo das Modell andersherum zählt. */
export interface Muster { gruppe: string; typ: string; name: string; schichten: MusterSchicht[] }

const s = (b: string, d: number): MusterSchicht => ({ b, d });
const g = (b: string, d: number, breite: number, abstand: number, holz = 'holz_nadel'): MusterSchicht => ({ b, d, gefach: { b: holz, breite, abstand } });
const cm = (d: number) => kommaText(d);
const je = <T>(L: T[], f: (x: T) => void) => L.forEach(f);

/** Typen, deren Schichten im Gebäudemodell andersherum stehen als hier (Wände außen → innen, Dächer und oberste Decke oben → unten). */
const GEDREHT = new Set(['wand', 'erdwand', 'innenwand', 'ogd', 'steildach', 'flachdach']);

function bauen(): Muster[] {
  const M: Muster[] = [];
  const m = (gruppe: string, typ: string, name: string, schichten: MusterSchicht[]) => M.push({ gruppe, typ, name, schichten });
  const IP = s('putz_kalkgips', 1.5), AP = s('putz_leicht', 2), WDVS = s('putz_wdvs', 0.8), HL = s('luft_belueftet', 4), ZIEGEL = s('dachziegel', 2);

  // Außenwand · Mauerwerk monolithisch
  const MONO: [string, string, number[]][] = [
    ['poroton_t7', 'Planziegel T7', [36.5, 42.5, 49]], ['poroton_t8', 'Planziegel T8', [36.5, 42.5, 49]], ['poroton_t9', 'Planziegel T9', [36.5, 42.5, 49]],
    ['poroton_t10', 'Planziegel T10', [36.5, 42.5, 49]], ['poroton_t12', 'Planziegel T12', [36.5, 42.5, 49]], ['poroton_t14', 'Planziegel T14', [36.5, 42.5, 49]],
    ['porenbeton_350', 'Porenbeton PP2-0,35', [36.5, 42.5, 48]], ['porenbeton_400', 'Porenbeton PP2-0,40', [36.5, 42.5, 48]], ['ytong_thermultra', 'Porenbeton ThermUltra', [36.5, 42.5, 48]]];
  for (const [b, n, D] of MONO) je(D, (d) => m('Außenwand · Mauerwerk monolithisch', 'wand', `${n} ${cm(d)} cm, verputzt`, [IP, s(b, d), AP]));
  m('Außenwand · Mauerwerk monolithisch', 'wand', 'Leichtbeton-Mauerstein (Bims) 36,5 cm, Wärmedämmputz 6 cm', [IP, s('bims', 36.5), s('putz_waermedaemm_t1', 6)]);

  // Außenwand · Mauerwerk/Beton mit WDVS: je Tragschicht × Dämmstoff × Dicke
  const TRAG: [string, number, string][] = [['ks_1800', 17.5, 'KS 17,5'], ['hlz_1200', 17.5, 'Hlz 17,5'], ['beton_stb', 20, 'Stahlbeton 20'], ['porenbeton_400', 24, 'Porenbeton 24']];
  const DAEMM: [string, string, number[]][] = [['eps_035', 'EPS 035', [12, 14, 16, 20, 24]], ['eps_032', 'EPS 032', [12, 14, 16, 18, 20, 24]], ['eps_031', 'EPS 031', [12, 16, 20]], ['mw_fassade_035', 'Mineralwolle 035', [14, 16, 20]],
    ['wf_040_platte', 'Holzfaser 040', [12, 16, 20]], ['phenol_021', 'Phenolharz 021', [8, 10, 12]], ['phenol_022', 'Resol 022', [8, 10, 12, 14, 16]], ['mineralschaum', 'Mineraldämmplatte 045', [14, 16, 20]]];
  for (const [t, td, tn] of TRAG) for (const [b, bn, D] of DAEMM) je(D, (d) => m('Außenwand · Mauerwerk/Beton mit WDVS', 'wand', `${tn} + WDVS ${bn} ${d} cm`, [s('putz_kalkgips', 1), s(t, td), s(b, d), WDVS]));

  // Außenwand · zweischalig
  je([10, 12, 14, 16, 18], (d) => m('Außenwand · zweischalig', 'wand', `KS 17,5 + Kerndämmung MW 035 ${d} cm + Verblender 11,5`, [IP, s('ks_1800', 17.5), s('mw_035', d), s('ziegel_2000', 11.5)]));
  for (const [b, n, D] of [['mw_032', 'MW 032', [12, 14, 16, 20]], ['eps_032', 'EPS 032', [12, 16]], ['pur_024', 'PUR/PIR 024', [10, 12, 14]], ['phenol_022', 'Resol 022', [10, 12]]] as [string, string, number[]][])
    je(D, (d) => m('Außenwand · zweischalig', 'wand', `KS 17,5 + Kerndämmung ${n} ${d} cm + Verblender 11,5`, [IP, s('ks_1800', 17.5), s(b, d), s('ziegel_2000', 11.5)]));
  je([12, 14, 16], (d) => m('Außenwand · zweischalig', 'wand', `Hlz 17,5 + Kerndämmung EPS 035 ${d} cm + Verblender 11,5`, [IP, s('hlz_1200', 17.5), s('eps_035', d), s('ziegel_2000', 11.5)]));
  je([8, 10, 12], (d) => m('Außenwand · zweischalig', 'wand', `KS 17,5 + MW 035 ${d} cm + Luftschicht 4 + Verblender (belüftet)`, [IP, s('ks_1800', 17.5), s('mw_035', d), s('luft_belueftet', 4), s('ziegel_2000', 11.5)]));

  // Außenwand · hinterlüftete Fassade (Dämmung zwischen Traglattung)
  for (const [t, td, tn] of [['ks_1800', 17.5, 'KS 17,5'], ['beton_stb', 20, 'Stahlbeton 20']] as [string, number, string][])
    je([14, 16, 20, 24], (d) => m('Außenwand · hinterlüftete Fassade', 'wand', `${tn} + MW 035 ${d} cm + Faserzement hinterlüftet`, [IP, s(t, td), g('mw_035', d, 6, 62.5), s('luft_belueftet', 4), s('faserzement', 0.8)]));
  je([16, 20], (d) => m('Außenwand · hinterlüftete Fassade', 'wand', `KS 17,5 + MW 035 ${d} cm + Holzschalung hinterlüftet`, [IP, s('ks_1800', 17.5), g('mw_035', d, 6, 62.5), s('luft_belueftet', 3), s('schalung', 2.4)]));

  // Außenwand · Holzbau
  je([16, 20, 24], (d) => {
    m('Außenwand · Holzbau', 'wand', `Holzrahmen ${d} MW 035 + Holzfaser 6 + hinterlüftet`, [s('gkb', 1.25), s('osb', 1.5), g('mw_035', d, 6, 62.5), s('wf_050_unterdeck', 6), s('luft_belueftet', 3), s('schalung', 2.4)]);
    m('Außenwand · Holzbau', 'wand', `Holzrahmen ${d} Zellulose + Holzfaser-Putzträger 6, verputzt`, [s('gf', 1.25), s('osb', 1.8), g('zellulose_038', d, 6, 62.5), s('wf_046_putz', 6), s('putz_wdvs', 0.8)]);
    m('Außenwand · Holzbau', 'wand', `Holzrahmen ${d} Holzfaser flex + Installationsebene 6`, [s('gkb', 1.25), g('wf_038', 6, 6, 62.5), s('osb', 1.5), g('gutex_thermoflex', d, 6, 62.5), s('wf_050_unterdeck', 6), s('luft_belueftet', 3), s('schalung', 2.4)]);
  });
  je([16, 20, 24], (d) => m('Außenwand · Holzbau', 'wand', `Brettsperrholz 10 + Holzfaser ${d} cm, verputzt`, [s('brettsperrholz', 10), s('wf_040_platte', d), s('putz_wdvs', 0.8)]));

  // Außenwand · Bestand und Innendämmung
  for (const [d, n] of [[24, 'Vollziegel 24'], [36.5, 'Vollziegel 36,5'], [49, 'Vollziegel 49']] as [number, string][])
    m('Außenwand · Bestand', 'wand', `${n} (Bestand), verputzt`, [s('putz_kalk', 1.5), s('vmz', d), s('putz_kalkzement', 2)]);
  m('Außenwand · Bestand', 'wand', 'Bimsstein 30 (Bestand, 1950er)', [s('putz_kalk', 1.5), s('bims', 30), s('putz_kalkzement', 2)]);
  m('Außenwand · Bestand', 'wand', 'Sandstein 50 (Bestand)', [s('putz_kalk', 2), s('naturstein_sand', 50)]);
  m('Außenwand · Bestand', 'wand', 'Fachwerk mit Lehmausfachung 14 (Bestand)', [s('putz_lehm', 2), g('lehmstein', 14, 14, 90, 'holz_laub'), s('putz_kalk', 2)]);
  for (const [b, n, D] of [['wf_040_platte', 'Holzfaser', [4, 6, 8]], ['multipor_042', 'Mineraldämmplatte', [6, 8, 10, 12]], ['calciumsilikat', 'Calciumsilikat', [3, 5, 8]]] as [string, string, number[]][])
    je(D, (d) => m('Außenwand · Innendämmung', 'wand', `Innendämmung ${n} ${d} cm auf Vollziegel 36,5`, [s(b === 'wf_040_platte' ? 'putz_lehm' : 'putz_kalk', 1), s(b, d), s('putz_kalk', 1), s('vmz', 36.5), s('putz_kalkzement', 2)]));

  // Wand gegen Erdreich / gegen unbeheizt
  je([8, 10, 12, 16, 20], (d) => m('Wand gegen Erdreich', 'erdwand', `Stahlbeton 25 + Perimeterdämmung XPS ${d} cm`, [s('putz_kalkzement', 1), s('beton_stb', 25), s('bitumen_bahn', 0.5), s('xps_035', d)]));
  je([12, 16], (d) => m('Wand gegen Erdreich', 'erdwand', `KS 24 + Perimeterdämmung XPS ${d} cm`, [s('putz_kalkzement', 1), s('ks_2000', 24), s('bitumen_bahn', 0.5), s('xps_035', d)]));
  m('Wand gegen Erdreich', 'erdwand', 'Stahlbeton 25 + Schaumglas 12 cm', [s('beton_stb', 25), s('bitumen_bahn', 0.5), s('schaumglas', 12)]);
  je([8, 10, 12], (d) => m('Wand gegen unbeheizt', 'innenwand', `KS 17,5 + MW 035 ${d} cm (kalte Seite)`, [IP, s('ks_1800', 17.5), s('mw_035', d), s('gkb', 1.25)]));
  je([17.5, 24], (d) => m('Wand gegen unbeheizt', 'innenwand', `Planziegel T10 ${cm(d)} cm, beidseitig verputzt`, [IP, s('poroton_t10', d), IP]));

  // Bodenplatte gegen Erdreich (oben → unten)
  je([8, 10, 12], (d) => {
    m('Bodenplatte', 'bodenplatte', `Fliesen, Estrich, EPS 035 ${d} cm über der Platte, Stahlbeton 25`, [s('fliesen', 1), s('estrich_zement', 6.5), s('pe_trenn', 0.02), s('eps_035', d), s('beton_stb', 25)]);
    m('Bodenplatte', 'bodenplatte', `Parkett, Estrich, Trittschall 3 + XPS ${d} cm unter der Platte`, [s('parkett', 1.5), s('estrich_zement', 6.5), s('trittschall_mw', 3), s('beton_stb', 25), s('xps_035', d)]);
  });
  je([12, 16, 20], (d) => m('Bodenplatte', 'bodenplatte', `Estrich, PUR 023 ${d} cm über der Platte, Stahlbeton 25`, [s('fliesen', 1), s('estrich_zement', 6.5), s('pur_023', d), s('beton_stb', 25)]));
  m('Bodenplatte', 'bodenplatte', 'Bestand: Estrich auf Betonplatte ohne Dämmung', [s('fliesen', 1), s('estrich_zement', 5), s('beton_normal', 15)]);

  // Kellerdecke, Decke gegen Außenluft (oben → unten)
  je([8, 10, 12, 14], (d) => m('Kellerdecke', 'kellerdecke', `Estrich, Trittschall 3, Stahlbeton 20 + unterseitig MW 035 ${d} cm`, [s('parkett', 1.5), s('estrich_zement', 6.5), s('trittschall_mw', 3), s('beton_stb', 20), s('mw_035', d)]));
  je([8, 10, 12], (d) => m('Kellerdecke', 'kellerdecke', `Bestand Stahlbeton 16 + unterseitig Mineraldämmplatte ${d} cm`, [s('fliesen', 1), s('estrich_zement', 5), s('beton_stb', 16), s('mineralschaum', d)]));
  for (const [b, n, D] of [['eps_035', 'EPS 035', [8, 10, 12, 14, 16]], ['pur_026', 'PUR/PIR 026', [12, 14]], ['phenol_022', 'Resol 022', [8, 10]]] as [string, string, number[]][])
    je(D, (d) => m('Kellerdecke', 'kellerdecke', `Bestand Stahlbeton 16 + unterseitig ${n} ${d} cm`, [s('fliesen', 1), s('estrich_zement', 5), s('beton_stb', 16), s(b, d)]));
  je([12, 16, 20], (d) => m('Decke gegen Außenluft', 'decke_aussen', `Stahlbeton 20 + unterseitig MW 035 ${d} cm, verputzt (Durchfahrt)`, [s('parkett', 1.5), s('estrich_zement', 6.5), s('trittschall_mw', 3), s('beton_stb', 20), s('mw_fassade_035', d), s('putz_wdvs', 0.8)]));

  // Oberste Geschossdecke (innen → außen = unten → oben)
  je([16, 20, 24, 30], (d) => m('Oberste Geschossdecke', 'ogd', `Stahlbeton 18 + EPS 035 ${d} cm + OSB begehbar`, [s('putz_kalkgips', 1), s('beton_stb', 18), s('eps_035', d), s('osb', 2.2)]));
  je([20, 24, 30], (d) => m('Oberste Geschossdecke', 'ogd', `Holzbalkendecke mit Zellulose ${d} cm, OSB begehbar`, [s('gkb', 1.25), s('dampfbremse_2', 0.02), g('zellulose_038', d, 10, 80), s('osb', 2.2)]));

  // Steildach (innen → außen; was über der Hinterlüftung liegt, zählt nicht)
  je([16, 18, 20, 22, 24], (d) => {
    m('Steildach · Zwischensparren', 'steildach', `Zwischensparren MW 035 ${d} cm + Holzfaser-Unterdeck 6`, [s('gkb', 1.25), s('dampfbremse_2', 0.02), g('mw_035', d, 8, 70), s('wf_050_unterdeck', 6), HL, ZIEGEL]);
    m('Steildach · Zwischensparren', 'steildach', `Zwischensparren MW 035 ${d} cm + Untersparren 6 + Unterdeckbahn`, [s('gkb', 1.25), g('mw_035', 6, 5, 62.5), s('dampfbremse_2', 0.02), g('mw_035', d, 8, 70), s('unterdeckbahn', 0.05), HL, ZIEGEL]);
  });
  je([16, 20, 24], (d) => m('Steildach · Zwischensparren', 'steildach', `Zwischensparren Holzfaser flex ${d} cm + Holzfaser 8`, [s('gf', 1.25), s('proclima_intello', 0.02), g('gutex_thermoflex', d, 8, 70), s('gutex_multitherm', 8), HL, ZIEGEL]));
  for (const [b, n, D] of [['mw_032', 'MW 032', [16, 18, 20, 22, 24]], ['hanf_040', 'Hanf/Jute 040', [16, 20]], ['zellulose_038', 'Zellulose', [20, 24]]] as [string, string, number[]][])
    je(D, (d) => m('Steildach · Zwischensparren', 'steildach', `Zwischensparren ${n} ${d} cm + Holzfaser-Unterdeck 6`, [s('gkb', 1.25), s('dampfbremse_2', 0.02), g(b, d, 8, 70), s('wf_050_unterdeck', 6), HL, ZIEGEL]));
  je([10, 12, 14, 16, 18], (d) => m('Steildach · Aufsparren', 'steildach', `Aufsparren PIR ${d} cm auf Schalung, Sparren sichtbar`, [s('schalung', 2.4), s('dampfsperre_100', 0.05), s('bauder_pir_sf', d), HL, ZIEGEL]));
  je([16, 20, 24], (d) => m('Steildach · Aufsparren', 'steildach', `Aufsparren Holzfaser ${d} cm auf Schalung`, [s('schalung', 2.4), s('proclima_intello', 0.02), s('gutex_ultratherm', d), HL, ZIEGEL]));
  m('Steildach · Bestand', 'steildach', 'Bestand: Sparren 12 mit MW 040 8 cm, Gipskarton', [s('gkb', 1.25), g('mw_040', 8, 8, 80), s('luft_ruhend', 4), HL, ZIEGEL]);
  m('Steildach · Bestand', 'steildach', 'Bestand: Sparren 14 ungedämmt, Lattung, Ziegel', [s('gkb', 1.25), g('luft_ruhend', 14, 8, 80), HL, ZIEGEL]);

  // Flachdach (innen → außen)
  je([14, 16, 20, 24, 28], (d) => m('Flachdach · Warmdach', 'flachdach', `Stahlbeton 20 + Dampfsperre + EPS 035 ${d} cm + Abdichtung`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('bitumen_dsp', 0.4), s('eps_035', d), s('bitumen_bahn', 1)]));
  je([10, 12, 14, 16, 20], (d) => m('Flachdach · Warmdach', 'flachdach', `Stahlbeton 20 + Dampfsperre + PIR 023 ${d} cm + Kunststoffbahn`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('bitumen_dsp', 0.4), s('pur_023', d), s('fpo', 0.2)]));
  je([16, 20, 24], (d) => m('Flachdach · Warmdach', 'flachdach', `Stahlbeton 20 + Dampfsperre + Mineralwolle 038 ${d} cm + Abdichtung`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('bitumen_dsp', 0.4), s('mw_038', d), s('bitumen_bahn', 1)]));
  je([12, 16, 20], (d) => m('Flachdach · Warmdach', 'flachdach', `Stahlbeton 20 + Schaumglas ${d} cm (verklebt) + Abdichtung`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('schaumglas', d), s('bitumen_bahn', 1)]));
  je([16, 20, 24], (d) => m('Flachdach · Umkehrdach', 'flachdach', `Stahlbeton 20 + Abdichtung + XPS ${d} cm + Kies 5`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('bitumen_bahn', 1), s('xps_030', d), s('kies', 5)]));
  je([16, 20], (d) => m('Flachdach · Gründach', 'flachdach', `Stahlbeton 20 + PIR ${d} cm + Abdichtung + Extensivbegrünung`, [s('putz_kalkgips', 1), s('beton_stb', 20), s('bitumen_dsp', 0.4), s('pur_023', d), s('bitumen_bahn', 1), s('erdreich', 8)]));
  je([20, 24], (d) => m('Flachdach · Holz', 'flachdach', `Holzbalken ${d} MW 035 + Aufdach PIR 6 + Abdichtung (unbelüftet)`, [s('gkb', 1.25), s('proclima_intello', 0.02), g('mw_035', d, 8, 62.5), s('osb', 2.2), s('pur_023', 6), s('bitumen_bahn', 1)]));
  m('Flachdach · Holz', 'flachdach', 'Holzbalken 24 Zellulose, belüftet über Konterlattung', [s('gkb', 1.25), s('dampfbremse_2', 0.02), g('zellulose_038', 24, 8, 62.5), s('wf_050_unterdeck', 2.2), s('luft_belueftet', 6), s('schalung', 2.4), s('bitumen_bahn', 1)]);
  return M;
}

export const MUSTER: Muster[] = bauen();
/** Kennung eines Baustoffs im Katalog */
export const baustoffKennung = (b: string) => `bs-${b}`;
/** Die Baustoffe, die ein Muster braucht (Hauptstoff und Gefach). */
export const musterBaustoffe = (x: Muster) => [...new Set(x.schichten.flatMap((y) => [y.b, ...(y.gefach ? [y.gefach.b] : [])]))];
/** Die Schichten in der Reihenfolge des Gebäudemodells (außen → innen, Decken oben → unten). */
export const aufbauSchichten = (x: Muster): MusterSchicht[] => (GEDREHT.has(x.typ) ? [...x.schichten].reverse() : x.schichten);
