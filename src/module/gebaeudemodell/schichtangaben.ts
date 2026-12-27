// Angaben einer Schicht aus dem Text ihrer Baukasten-Option (Wunsch 21.12.2026): Dicke aus „5 cm“ / „d = 30 cm“ / „80 mm“ und der
// passende Baustoff aus dem Katalog „Baustoffe (Wärmeschutz)“ – nur für Schichten, die man zeichnet (Beton, Dämmung, Putz …), nicht für
// Fugen, Anschlüsse oder Prüfungen. Ein Vorschlag wie jeder andere: von Hand Geändertes geht vor (waermeBehalten), λ kommt vom Baustoff.
// Reine Rechnung: auf dem Server (Gebäudewissen) und im Browser (Aus dem Baukasten …) gleich.

// Python-Regeln mit Unicode-\b und \w: in JavaScript nachgebildet (sonst zählen ä, ö, ü, ß nicht als Buchstaben)
const W = '[\\p{L}\\p{N}_]';
export const rx = (s: string, f = '') => {
  let aus = '', inKlasse = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === '\\') {
      const n = s[i + 1]!; i++;
      aus += n === 'w' ? (inKlasse ? '\\p{L}\\p{N}_' : W) : n === 'b' && !inKlasse ? `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))` : `\\${n}`;
      continue;
    }
    if (c === '[') inKlasse = true; else if (c === ']') inKlasse = false;
    aus += c;
  }
  return new RegExp(aus, `${f}u`);
};

export const SCH_PHYS = rx('tragschicht|^wand$|innenschale|vormauer|schale$|dämm|putz|bekleidung|beplankung|belag|estrich|abdichtung|^beton|platte$|deckung|'
  + 'dampfsperre|trennlage|fliesen|parkett|anstrich|oberfläche|untergrund|innenseite|außenseite|fassade|klinker|riemchen|lattung|^kies|'
  + 'begrünung|ständerwerk|unterkonstruktion|wandbaustoff|tapete|dielen|aufbeton|luftdicht|installationsebene|sparren|balkenlage', 'i');
export const SCH_NICHT = rx('fuge|sockel|kopf|rand|leibung|anschluss|durch|zulage|einbau|schalung|bewehrung', 'i');

/** Dicke in cm aus dem Optionstext – nur mit Einheit; Bereiche („10–16 cm“) und Flächenangaben („0,4 m je m²“) zählen nicht. */
export function dickeAus(text: string): number | null {
  const m = /(?:^|[\s,(=])(\d+(?:,\d+)?)\s*(cm|mm)\b(?!\s*[×x/–-])/u.exec(text);
  if (!m || /\d\s*[–-]\s*$/u.test(text.slice(0, m.index + 1))) return null;
  const z = Number(m[1]!.replace(',', '.'));
  return m[2] === 'mm' ? z / 10 : z;
}

/** Baustoff (Kennung im Katalog) nach Stichworten – es gilt, was im Text zuerst steht („Haftbrücke auf Beton“: keiner, „Gipsputz, Anstrich“:
 *  Gipsputz); an derselben Stelle die frühere Regel, also das Genauere zuerst. Kennung leer: bewusst keiner (Haftbrücke, Anstrich, Vlies …). Abkürzungen in Großbuchstaben (KS, CA, ZE …) zählen nur so geschrieben – „ca.“ ist kein Calciumsulfat. */
const regel = (wort: string, abk: string, k: string): [RegExp | null, RegExp | null, string] => [wort ? rx(wort, 'i') : null, abk ? rx(abk) : null, k];
// „WDVS Mineralwolle“, „Kerndämmung EPS“, „Zwischensparrendämmung Holzfaser“: Der genannte Dämmstoff gilt, das Wort für die Art der Dämmung nur, wo keiner dasteht (27.12.2026)
const OHNE_STOFF = '(?!.*(mineral|steinwolle|glaswolle|holzfaser|zellulose|hanf|jute|flachs|schafwolle|kork|stroh|schilf|seegras|wiesengras|perlit|aerogel|vakuum|resol|phenolharz|polystyrol|schaumglas|silikat|\\b(EPS|XPS|PIR|PUR|MW)\\b))';
const BAUSTOFFE = [
  regel('haftbrücke auf|grundier|egalis|lasur|anstrich|geotextil|vlies|spachtel', '', ''),
  regel('sauberkeit|magerbeton|unbewehrt', '\\bC\\s?(8|12|16)/', 'bs-beton_normal'),
  regel('stahlbeton|stahlfaserbeton|elementdecke|elementwand|filigran|bewehr', '\\bStB\\b|\\bWU\\b|WU-|\\bC\\s?(20|25|30|35|40)/', 'bs-beton_stb1'),
  regel('porenbeton', '\\bPP\\d?\\b', 'bs-porenbeton_500'),
  regel('leichtbeton|bims', '\\bHbl\\b', 'bs-beton_leicht'),
  regel('\\bbeton\\b|betonplatte', '', 'bs-beton_mittel'),
  regel('wärmedämmziegel|poroton|planziegel wärmedämmend', '\\bHlzW\\b', 'bs-hlz_daemm_10'),
  regel('klinker|vormauer', '', 'bs-vmz'),
  regel('hochlochziegel|mauerziegel|planziegel|ziegel(?!.*(dach|deck|pfanne))', '\\bHlz\\b', 'bs-hlz_1200'),
  regel('kalksand', '\\bKS\\b', 'bs-ks_1800'),
  regel('aerogel.{0,20}granulat', '', 'bs-aerogel_granulat_019'),
  regel('aerogel', '', 'bs-aerogel_016'),
  regel('vakuum', '\\bVIP\\b', 'bs-vip'),
  regel('trittschall.{0,20}holzfaser', '', 'bs-wf_040_platte'),
  regel('trittschall', '\\bTSD\\b', 'bs-trittschall_mw'),
  regel(`perimeter${OHNE_STOFF}`, '\\bXPS\\b', 'bs-xps_035'),
  regel('EPS.{0,20}\\b032\\b', '', 'bs-eps_032'),
  regel('EPS.*grau|grau.*EPS|neopor', '', 'bs-eps_031'),
  regel('polystyrol|styropor', '\\bEPS\\b', 'bs-eps_035'),
  regel('resol|phenolharz', '', 'bs-phenol_022'),
  regel('', '\\b(PUR|PIR)\\b.{0,30}(\\b023\\b|alukaschiert)', 'bs-pur_023'),
  regel('', '\\b(PUR|PIR)\\b.{0,30}\\b024\\b', 'bs-pur_024'),
  regel('', '\\b(PUR|PIR)\\b.{0,30}\\b027\\b', 'bs-pur_027'),
  regel('', '\\bPIR\\b|\\bPUR\\b', 'bs-pur_026'),
  regel('schaumglasschotter', '', 'bs-schaumglasschotter'),
  regel('schaumglas', '', 'bs-schaumglas'),
  regel('holzfaser-putzträger', '', 'bs-wf_046_putz'),
  regel('zwischensparren\\w* holzfaser|holzfaser zwischen|holzfaser.*flex', '', 'bs-wf_038'),
  regel('holzfaser.{0,10}\\b042\\b', '', 'bs-wf_042_flachdach'),
  regel('holzfaser', '', 'bs-wf_040_platte'),
  regel('zellulose', '', 'bs-zellulose_038'),
  regel('flachs', '', 'bs-flachs_038'),
  regel('hanf', '', 'bs-hanf_040'),
  regel('backkork|korkplatte|korkdämm', '', 'bs-kork_040'),
  regel('korkschrot', '', 'bs-korkschrot'),
  regel('(einblas|eingeblasen).{0,20}stroh|stroh.{0,20}(einblas|eingeblasen)', '', 'bs-stroh_einblas_043'),
  regel('strohballen|baustroh', '', 'bs-stroh'),
  regel('schilfrohr', '', 'bs-schilf_065'),
  regel('seegras', '', 'bs-seegras_045'),
  regel('wiesengras', '', 'bs-wiesengras_042'),
  regel('perlit', '', 'bs-perlite'),
  regel('jute', '', 'bs-jute_039'),
  regel('schafwolle', '', 'bs-schafwolle_036'),
  regel('mineraldämmplatte.{0,10}\\b042\\b', '', 'bs-mineralschaum_042'),
  regel('mineraldämmplatte|mineralschaum', '', 'bs-mineralschaum'),
  regel('(calcium|kalzium)silikat', '', 'bs-calciumsilikat'),
  regel('mineralwolle-lamelle', '', 'bs-mw_lamelle_041'),
  regel('(mineralwolle|steinwolle|glaswolle).{0,10}\\b032\\b', '', 'bs-mw_032'),
  regel('mineralwolle.{0,10}\\b038\\b', '', 'bs-mw_038'),
  regel(`mineralwolle|steinwolle|glaswolle|(zwischensparren|kerndämm)${OHNE_STOFF}`, '\\bMW\\b', 'bs-mw_035'),
  regel(`wdvs${OHNE_STOFF}`, '', 'bs-eps_035'),
  regel('kalkzement|außenputz|unterputz|sockelputz|sanierputz', '\\bKZ\\b', 'bs-putz_kalkzement'),
  regel('gipsputz|kalkgips|innenputz|maschinenputz', '', 'bs-putz_kalkgips'),
  regel('kalkputz', '', 'bs-putz_kalk'),
  regel('lehmputz', '', 'bs-putz_lehm'),
  regel('oberputz|scheibenputz|kratzputz|edelputz|leichtputz', '', 'bs-putz_wdvs'),
  regel('gussasphalt', '', 'bs-gussasphalt'),
  regel('anhydrit|calciumsulfat', '\\bCA\\b', 'bs-estrich_anhydrit'),
  regel('zementestrich|estrich', '\\bZE\\b|\\bCT\\b', 'bs-estrich_zement'),
  regel('fliesen|feinsteinzeug|keramik|spaltplatte', '', 'bs-fliesen'),
  regel('parkett', '', 'bs-parkett'),
  regel('linoleum', '', 'bs-bodenbelag_lino'),
  regel('kautschuk|gummi', '', 'bs-bodenbelag_gummi'),
  regel('vinyl|designbelag', '\\bPVC\\b-?[Bb]elag|\\bLVT\\b', 'bs-bodenbelag_pvc'),
  regel('gipsfaser', '\\bGF\\b', 'bs-gf'),
  regel('gipskarton', '\\bGK[BF]?\\b', 'bs-gkb'),
  regel('', '\\bOSB\\b', 'bs-osb'),
  regel('brettsperr', '\\bCLT\\b|\\bBSP\\b', 'bs-brettsperrholz'),
  regel('brettschicht', '\\bBSH\\b', 'bs-bsh'),
  regel('schalung|rauspund|dielen', '', 'bs-schalung'),
  regel('sparren(?!\\w*dämm)|balken|holzständer|nadelholz|konstruktionsvollholz', '\\bKVH\\b', 'bs-holz_nadel'),
  regel('faserzement', '', 'bs-faserzement'),
  regel('aluminium|alu-', '', 'bs-aluminium'),
  regel('edelstahl', '', 'bs-edelstahl'),
  regel('stahl-trapez|trapezprofil|cortenstahl|stahlblech', '', 'bs-stahl'),
  regel('dampfsperre|dampfbremse', '', 'bs-bitumen_dsp'),
  regel('kunststoffbahn|kunststoffdachbahn', '\\bFPO\\b|\\bEPDM\\b', 'bs-fpo'),
  regel('bitumen|dachbahn|schweißbahn', '\\bKMB\\b', 'bs-bitumen_bahn'),
  regel('PE-folie|trennlage', '\\bPE\\b', 'bs-pe_trenn'),
  regel('kies|schotter', '', 'bs-kies'),
  regel('dachziegel|dachstein|pfanne|biber', '', 'bs-dachziegel'),
  regel('schiefer', '', 'bs-schiefer'),
];
function baustoffIn(t: string): string | null | undefined {
  let best: { i: number; k: string } | undefined;
  for (const [w, a, k] of BAUSTOFFE) for (const r of [w, a]) {
    const m = r?.exec(t);
    if (m && (!best || m.index < best.i)) best = { i: m.index, k };
  }
  return best ? best.k || null : undefined;   // undefined: nichts erkannt · null: bewusst keiner
}

const UNTERLAGE = rx('unterlage|sauberkeit', 'i');
/** Eine Schicht, die man zeichnet (Beton, Dämmung, Putz …) – nicht Fugen, Anschlüsse, Entwässerung, Prüfungen. „Unterlage“ (Sauberkeitsschicht)
 *  zählt hier mit – für die Schichtmaterialien des Katalogs (SCH_PHYS) bleibt sie außen vor. */
export const zeichenSchicht = (schicht: string) => !SCH_NICHT.test(schicht) && (SCH_PHYS.test(schicht) || UNTERLAGE.test(schicht));
/** Dicke (cm) und Baustoff (Kennung) einer Schicht aus Schichtname und Optionstext – null, wo nichts sicher passt. */
export function schichtAngaben(schicht: string, text: string): { dicke: number | null; baustoff: string | null } {
  if (!zeichenSchicht(schicht)) return { dicke: null, baustoff: null };
  const ganz = `${schicht} ${text}`;
  const r = baustoffIn(text);
  return { dicke: dickeAus(text), baustoff: r === undefined ? baustoffIn(ganz) ?? null : r };
}
