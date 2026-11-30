// Schichtmaterialien für mehrschichtige Bauteile (wie im bisherigen Bauportal, Allplan-Katalog Ebene „k000“): aus den Optionen der
// Baukasten-Vorlagen wird je Material ohne Dickenangabe ein Schichtmaterial – „WDVS EPS 12/16/20“ → „Dämmung WDVS EPS“; die Dicke kommt
// aus der Allplan-Schicht. Beim IFC-Einlesen wird aus den Schichten der Aufbau: je Schicht die Option dieses Materials mit der nächsten Dicke.
// Namen, Gruppen und Reihenfolge wie bisher (gegen den alten Stand geprüft). Reine Rechnung: auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { vorlageLesen, type Teil } from '../gebaeudemodell/baukasten';

// Python-Regeln mit Unicode-\b und \w: in JavaScript nachgebildet (sonst zählen ä, ö, ü, ß nicht als Buchstaben)
const W = '[\\p{L}\\p{N}_]';
const rx = (s: string, f = '') => {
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

const SCH_PHYS = rx('tragschicht|^wand$|innenschale|vormauer|schale$|dämm|putz|bekleidung|beplankung|belag|estrich|abdichtung|^beton|platte$|deckung|'
  + 'dampfsperre|trennlage|fliesen|parkett|anstrich|oberfläche|untergrund|innenseite|außenseite|fassade|klinker|riemchen|lattung|^kies|'
  + 'begrünung|ständerwerk|unterkonstruktion|wandbaustoff|tapete|dielen|aufbeton|luftdicht|installationsebene|sparren|balkenlage', 'i');
const SCH_NICHT = rx('fuge|sockel|kopf|rand|leibung|anschluss|durch|zulage|einbau|schalung|bewehrung', 'i');
const SCH_ZAHL = () => rx('(?<![\\w,])(\\d+(?:,\\d+)?)(?![\\w,])', 'g');
export const SCHICHT_GRUPPEN: [string, RegExp][] = ([['Tragschicht', 'trag|wand|schale|beton|platte|ständer|holz|sparren|balken'], ['Dämmung', 'dämm'], ['Putz', 'putz'],
  ['Bekleidung, Fassade', 'bekleid|fassade|vormauer|klinker|riemchen|beplank|außen|unterkonstr|lattung'], ['Abdichtung, Folien', 'abdicht|dampf|trenn|luftdicht'],
  ['Estrich, Belag', 'estrich|belag|fliesen|parkett|dielen|untergrund'], ['Dachdeckung', 'deckung|kies|begrün'], ['Oberfläche innen', '.']] as [string, string][]).map(([g, r]) => [g, rx(r, 'i')]);
const SCH_GRUPPE_TEXT: [string, RegExp][] = ([['Dachdeckung', 'eindeckung|deckung|stehfalz|dachbahn|begrünung|kiesschütt|sandwich|trapezblech|unterdeck'],
  ['Putz', 'putz(?!träger)|spachtelung q|dünnlagen'], ['Dämmung', 'dämm|wdvs'], ['Abdichtung, Folien', 'abdicht|sperre|bremse|folie|trennlage'],
  ['Estrich, Belag', 'estrich|belag|parkett|bodenfliesen|dielen|laminat|teppich|vinyl|linoleum|kautschuk|kork|naturfaser|terrazzo|mosaik'],
  ['Oberfläche innen', 'anstrich|tapete|lasur|farbe|vlies|beschichtung|ölen|spachteltechnik|wandfliesen'],
  ['Bekleidung, Fassade', 'bekleid|fassade|riemchen|klinker|vorsatzschale|akustik|unterkonstruktion']] as [string, string][]).map(([g, r]) => [g, rx(r, 'i')]);
export const SCHICHT_KATEGORIEN: [string, RegExp][] = ([
  ['Mauerwerk', 'mauerwerk|kalksand|\\bKS\\b|ziegel(?!.*eindeck)|\\bHlz\\b|\\bMz\\b|porenbeton|\\bPP\\d?\\b|hohlblock|\\bHbl\\b|planstein|lehmstein|ausmauerung|glasbaustein'],
  ['Beton', 'beton|\\bStB\\b|elementwand|elementdecke|filigran|bodenplatte|\\bWU\\b'],
  ['Trockenbau', 'metallständer|montagewand|\\bCW\\b|wandbauplatte|\\bGWP\\b|vorsatzschale|installationswand|installationsschacht|schachtwand|trockenputz|gipsfaser|feuchtraumwand'],
  ['Holzbau', 'brettsperr|\\bCLT\\b|\\bBSP\\b|\\bKVH\\b|holzständer|sparren|balken|dachschalung|rauspund|sichtschalung'],
  ['Dämmung', 'dämm|\\bWDVS\\b|\\bEPS\\b|\\bXPS\\b|\\bPIR\\b|mineralwolle|holzfaser|schaumglas'],
  ['Putz', 'putz(?!träger)|spachtelung q|dünnlagen'],
  ['Estrich', 'estrich'],
  ['Belag', 'belag|parkett|bodenfliesen|dielen?\\b|laminat|teppich|vinyl|linoleum|kautschuk|kork|naturfaser|terrazzo|mosaik|granit|kalkstein|solnhofer|betonwerkstein'],
  ['Fliesen', 'fliesen|feinsteinzeug|dünnplatte'],
  ['Abdichtung', 'abdicht|sperre|bremse|folie|trennlage|\\bKMB\\b|\\bMDS\\b|\\bFPO\\b|\\bEPDM\\b|\\bPVC\\b|bitumen|dichtschlämme'],
  ['Dach', 'eindeckung|deckung|dachlattung|stehfalz|dachbahn|begrünung|kiesschütt|sandwich|trapez|unterdeck|dachziegel|schiefer|pfanne|biber|wellplatte'],
  ['Fassade', 'fassade|holzschalung|vorgehängt|\\bVHF\\b|riemchen|klinker|unterkonstruktion|faserzement|\\bHPL\\b|kassette|lochblech|streckmetall'],
  ['Bekleidung', 'bekleid|akustik|gipskarton|\\bGK[BF]?\\b|holzwolle|\\bOSB\\b|dreischicht|furnier|profilbrett|lamellen|prallwand|rasterdecke|siebdruck|spanplatte'],
  ['Anstrich', 'anstrich|tapete|lasur|farbe|vlies|beschichtung|versiegel|ölen|geölt|spachteltechnik|dispersion|silikat|silikon|reinacrylat|glasgewebe'],
] as [string, string][]).map(([g, r]) => [g, rx(r, 'i')]);
const KAT_VORRANG: [string, RegExp][] = ([['Anstrich', 'lasier|lasur|\\bölen\\b|pigmentiert'], ['Dämmung', 'dämm'], ['Abdichtung', 'abdicht|sperre'], ['Putz', 'putz(?!träger)'],
  ['Estrich', 'estrich'], ['Fassade', 'fassade|stülpschalung'], ['Bekleidung', 'bekleidung']] as [string, string][]).map(([g, r]) => [g, rx(r, 'i')]);
const SCH_GAENGIG = ['Mauerwerk KS', 'Mauerwerk Hlz', 'Mauerwerk PP4', 'Beton StB', 'Beton StB C25', 'Beton WU', 'Trockenbau CW', 'Trockenbau Vorsat.*',
  'Dämmung WDVS EPS', 'Dämmung WDVS MW', 'Dämmung XPS', 'Dämmung EPS-T', 'Putz Gips', 'Putz Kalkzement', 'Putz LP \\+ Scheibe',
  'Estrich ZE', 'Estrich CA', 'Belag Fliesen', 'Belag Linoleum', 'Belag Vinyl LVT', 'Anstrich Dispersi.*', 'Anstrich Malervli.*'].map((r) => rx(`^(?:${r})$`, 'i'));
const KAT_WORT: Record<string, string[]> = { Mauerwerk: ['Mauerwerk'], Beton: ['Beton'], Trockenbau: ['Trockenbau'], Holzbau: ['Holzbau'], Dämmung: ['Dämmung'], Putz: ['Putz'],
  Estrich: ['Estrich'], Belag: ['Belag'], Fliesen: ['Fliesen'], Abdichtung: ['Abdichtung'], Dach: ['Dach'], Fassade: ['Fassade'], Bekleidung: ['Bekleidung'], Anstrich: ['Anstrich'] };
const SCH_ABK: [RegExp, string][] = ([['\\bKS\\b', 'Kalksandstein'], ['\\bHlz\\b', 'Hochlochziegel'], ['\\bMz\\b', 'Vollziegel'], ['\\bHbl\\b', 'Hohlblock'], ['\\bPP\\d?\\b', 'Porenbeton'],
  ['\\bStB\\b', 'Stahlbeton'], ['\\bWU\\b', 'WU-Beton'], ['\\bCW\\b', 'Metallständer'], ['\\bGWP\\b', 'Gipswandbauplatte'], ['\\bGF\\b', 'Gipsfaser'],
  ['\\bGKB\\b', 'Gipskarton'], ['\\bGKF\\b', 'Gipskarton Brandschutz'], ['\\bGK\\b', 'Gipskarton'], ['\\bBSP\\b|\\bCLT\\b', 'Brettsperrholz'],
  ['\\bMW\\b', 'Mineralwolle'], ['\\bHF\\b', 'Holzfaser'], ['\\bEPS\\b', 'EPS'], ['\\bXPS\\b', 'XPS'], ['\\bPIR\\b', 'PIR'], ['\\bKZ\\b', 'Kalkzement'],
  ['\\bLP\\b', 'Leichtputz'], ['\\bZE\\b', 'Zementestrich'], ['\\bCA\\b', 'Anhydritestrich'], ['\\bKD\\b', 'Kerndämmung'], ['\\bID\\b', 'Innendämmung'],
  ['\\bFZ\\b', 'Faserzement'], ['\\bVHF\\b', 'vorgehängt'], ['\\bNSi\\b', 'Nichtsicht'], ['\\bWSi\\b', 'Sichtqualität'], ['\\bOSB\\b', 'OSB'],
  ['\\bHPL\\b', 'HPL-Platte'], ['\\bKMB\\b', 'Bitumendickbesch.'], ['\\bMDS\\b', 'Dichtschlämme'], ['\\bDS\\b', 'Dampfsperre'], ['\\bTSD\\b', 'Trittschalldämmung'],
  ['\\bSFB\\b', 'Stahlfaserbeton'], ['\\bEP\\b', 'Epoxid'], ['\\bPU\\b', 'PU'], ['\\bBit\\b', 'Bitumen']] as [string, string][]).map(([r, n]) => [rx(r, 'g'), n]);
const SCH_KG = /^(322|324|325|33[1-35-7]|34[1-35]|35[1345]|36[134])$/;   // Bauteile, die man in Schichten zeichnet
const SCH_MUELL = rx('mess|injekt|demont|kantteil|kofferung|zulage|anschluss|freileg|rückbau|abbruch|ausbau|ausbesser|sockel|aufzug|pumpensumpf|'
  + 'bestand|beids|blower|höhe|verglast|fuge|durchdring|nach zeichnung|×$|vorbereit|vorbehandel|abschlag|aufpreis|abwasch|aufnehmen|'
  + 'entfern|kugelstrahl|fräsen|treppenstufe|trittstufe|armierungsgewebe|risssanier|lüftungshaube|attika|gesims|haftbrücke|'
  + 'grundierung|spritzbewurf|schleifen|stelzlager|balkonbelag|warnmark|lasurtechnik|wischtechnik|egalis|\\bab$|-ab\\b|wieder', 'i');

const strip = (s: string, z: string) => { let a = 0, b = s.length; while (a < b && z.includes(s[a]!)) a++; while (b > a && z.includes(s[b - 1]!)) b--; return s.slice(a, b); };
/** „WDVS EPS 16“ → Familie „WDVS EPS“, Dicke 16, in mm? */
export function familieVon(k: string): { name: string; dicke: number | null; mm: boolean } {
  const d = SCH_ZAHL().exec(k);
  const f = strip(k.replace(/ mm/g, ' ').replace(/ cm/g, ' ').replace(SCH_ZAHL(), '').replace(/\s+/g, ' '), ' ,+-×');
  return { name: f, dicke: d ? Number(d[1]!.replace(',', '.')) : null, mm: ` ${k} `.includes(' mm ') || k.split(/\s+/).includes('mm') };
}
/** Schlüssel der ersten Fassung („S-KS …“, 17 Zeichen) – beim Einlesen weiter gültig. */
export const schichtSchluessel = (name: string) => `S-${strip(name.replace(/\s*\+\s*/g, '+').replace(/[^A-Za-z0-9ÄÖÜäöüß+]+/g, '-'), '-').slice(0, 15).replace(/-+$/, '')}`;
const lesbar = (name: string) => SCH_ABK.reduce((t, [r, n]) => t.replace(r, n), name).replace(/\s+/g, ' ').trim();
/** Kurztext ohne Dicken und Mengen: „Innenputz Wand Gipsputz, 15 mm, Q2“ → „Innenputz Wand Gipsputz, Q2“. */
export function schichtText(kurz: string): string {
  let t = kurz.replace(rx('(d\\s*=\\s*)?\\d+(?:[.,]\\d+)?\\s*(?:[×x/–-]\\s*\\d+(?:[.,]\\d+)?\\s*)?(mm|cm|m)\\b', 'g'), '');
  t = t.replace(/[<>≤≥]\s*\d+\S*|\.\.\.|…/gu, '');
  t = t.replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/\(\)/g, '');
  t = t.replace(/,\s*(,\s*)+/g, ', ');
  return strip(t.replace(/(\s+(bis|ca\.|i\. M\.|≤|–|-|d =))+\s*$|[,/–\s]+$/u, ''), ' ,');
}

export interface Opt { vorlage: string; kg: string; schicht: number; option: number; dicke: number | null; teile: Teil[] }
export interface Familie { schluessel: string; name: string; roh: string; text: string; gruppe: string; kgs: Set<string>; opts: Opt[]; auch: string[]; haeufig: number }

/** Alle Schichtmaterialien: Schlüssel (z. B. „Mauerwerk KS“, höchstens 17 Zeichen) → Familie mit ihren Optionen. Reihenfolge wie bisher. */
export function schichtFamilien(vorlagen: Werte[], positionen: Record<string, Werte | undefined>): Map<string, Familie> {
  type F = { name: string; roh: string; gruppe: string; kgs: Set<string>; opts: Opt[]; auch: string[]; text?: string };
  const fam = new Map<string, F>(), erste = new Map<string, Teil[]>();
  for (const v of vorlagen) {
    const kg = String(v.kg ?? '');
    if (!kg.startsWith('3') || !SCH_KG.test(kg)) continue;
    vorlageLesen(v.aufbau).schichten.forEach((s, sn) => {
      if (!SCH_PHYS.test(s.name) || SCH_NICHT.test(s.name)) return;
      s.optionen.forEach((o, on) => {
        if (!o.k.trim() || !o.teile.length) return;
        let { name, dicke } = familieVon(o.k);
        const { mm } = familieVon(o.k);
        if (name.length < 2 || !rx('[A-Za-zÄÖÜäöü]{2}').test(name) || /m³|^d =/.test(name) || SCH_MUELL.test(name)) return;
        if (dicke != null && (mm || dicke >= 50)) dicke = dicke / 10;   // Millimeter (Dämmung 80, CLT 100 …) → cm
        const alt = schichtSchluessel(name);
        name = lesbar(name);
        const key = schichtSchluessel(name);
        let x = fam.get(key);
        if (!x) { x = { name, roh: familieVon(o.k).name, gruppe: SCHICHT_GRUPPEN.find(([, r]) => r.test(s.name))![0], kgs: new Set(), opts: [], auch: [] }; fam.set(key, x); }
        x.kgs.add(kg);
        x.opts.push({ vorlage: String(v.code), kg, schicht: sn, option: on, dicke, teile: o.teile });
        if (alt !== key && !x.auch.includes(alt)) x.auch.push(alt);
        if (!erste.has(key)) erste.set(key, o.teile);
      });
    });
  }
  const haupt = (key: string) => { const T = erste.get(key)!.filter((t) => positionen[t[0]]); return T.length ? T.reduce((a, b) => (Number(positionen[b[0]]!.ep_mittel ?? 0) * b[1] > Number(positionen[a[0]]!.ep_mittel ?? 0) * a[1] ? b : a)) : null; };
  // beim Zusammenlegen bleibt der Name, der im Positionstext vorkommt, sonst der kürzere
  const rang = (key: string): [number, number] => { const h = haupt(key), txt = String(h ? positionen[h[0]]!.kurz ?? '' : '').toLowerCase(), n = fam.get(key)!.name.toLowerCase();
    return [txt.includes(n) ? 0 : 1, txt.includes(n) ? -n.length : n.length]; };
  const texte = new Map<string, string>();
  for (const key of [...fam.keys()].sort((a, b) => { const x = rang(a), y = rang(b); return x[0] - y[0] || x[1] - y[1]; })) {
    const f = fam.get(key)!, h = haupt(key), kurz = String(h ? positionen[h[0]]!.kurz ?? '' : '');
    if (SCH_MUELL.test(kurz)) { fam.delete(key); continue; }
    f.text = schichtText(kurz) || f.name;
    f.gruppe = SCH_GRUPPE_TEXT.find(([, r]) => r.test(`${f.name} ${kurz}`))?.[0] ?? f.gruppe;
    const da = texte.get(f.text);
    if (da) { const z = fam.get(da)!; f.kgs.forEach((k) => z.kgs.add(k)); z.opts.push(...f.opts); z.auch.push(key, ...f.auch); fam.delete(key); }
    else texte.set(f.text, key);
  }
  // Verständliche Bezeichnung „Kategorie Material“ (Mauerwerk KS, Putz Gips, Dämmung WDVS EPS …) – die Kategorie ist der Ordner
  const G = new Map<string, Familie>();
  for (const [key, x] of fam) {
    const such = `${x.text} ${x.name}`;
    const treffer = SCHICHT_KATEGORIEN.flatMap(([k, r], n) => { const m = r.exec(such); return m ? [[m.index, n, k] as [number, number, string]] : []; });
    let kat = treffer.length ? treffer.sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]![2] : 'Sonstiges';
    const w1 = such.split(/\s+/).filter(Boolean)[0] ?? '';
    for (const [k, r] of KAT_VORRANG) if (r.test(k !== 'Anstrich' ? w1 : such)) { kat = k; break; }
    const roh = x.roh || x.name, kw = (KAT_WORT[kat] ?? [kat]).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    let kurz = roh.replace(rx(`\\b(${kw})\\b`, 'gi'), '');
    if (kat === 'Putz' || kat === 'Estrich') kurz = kurz.replace(rx(`(\\w{3,})(${kw})\\b`, 'gi'), '$1');
    kurz = strip(kurz.replace(/\s+/g, ' '), ' ,+-/') || roh;
    let neu = `${kat} ${kurz}`.trim().slice(0, 17).replace(/[ ,+-]+$/, ''), n = 2;
    while (G.has(neu)) { neu = `${neu.slice(0, 15).trimEnd()} ${n}`; n++; }
    const auch = [...new Set([key, ...x.auch])];
    const g = SCH_GAENGIG.findIndex((r) => r.test(neu));
    G.set(neu, { schluessel: neu, name: x.name, roh, text: x.text!, gruppe: kat, kgs: x.kgs, opts: x.opts, auch, haeufig: new Set(x.opts.map((o) => o.vorlage)).size + (g >= 0 ? 1000 - 10 * g : 0) });
  }
  return G;
}

/** Dicken, die der Baukasten für ein Schichtmaterial kennt (cm). */
export const dickenVon = (f: Familie) => [...new Set(f.opts.map((o) => o.dicke).filter((d): d is number => d != null))].sort((a, b) => a - b);

/** Schichtmaterial einer Schicht im Plan: Schlüssel (neu oder alt, „S-…“) am Anfang des Materialnamens. */
export function familieZu(text: string, F: Map<string, Familie>): Familie | null {
  const t = text.trim();
  if (!t) return null;
  for (const f of F.values()) if (t === f.schluessel || t.startsWith(`${f.schluessel} `) || f.auch.some((a) => t === a || t.startsWith(`${a} `))) return f;
  return null;
}

/** Option eines Schichtmaterials für eine Dicke (cm): bevorzugt aus der Kostengruppe des Bauteils, dann die nächste Dicke. */
export function optionFuer(f: Familie, dicke: number | null, kg?: string | null): Opt {
  const hier = kg ? f.opts.filter((o) => o.kg === kg || o.kg.slice(0, 2) === kg.slice(0, 2)) : [];
  const L = hier.length ? hier : f.opts;
  if (dicke == null) return L[0]!;
  return [...L].sort((a, b) => Math.abs((a.dicke ?? 1e9) - dicke) - Math.abs((b.dicke ?? 1e9) - dicke))[0]!;
}
