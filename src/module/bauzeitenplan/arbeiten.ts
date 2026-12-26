// Welche Arbeit eines Gewerks eine Leistung des Gebäudemodells ist (Entscheidung von Matthias, 24.12.2026: ein Balken ist die Arbeit eines Gewerks). Eine Arbeit
// steht für eine oder mehrere Leistungen des Katalogs „Leistungen für den Bauzeitenplan“: Von dort kommen Gewerk, Reihenfolge und Trocknungszeiten. Zu ihr gehören
// die Positionen, aus denen ihre Stunden kommen – erkannt an der Gruppe der Positionsdatenbank (023.02 = Innenputz) und, wo die nicht reicht, an der Kostengruppe.
// Hier stehen nur Namen und Zuordnungen, keine Zeiten.

/** Annahme für die Dauer (Entscheidung 24.12.2026, ohne Quelle): zwei Leute je Gewerk, acht Stunden am Tag – je Balken änderbar. */
export const LEUTE = 2, STUNDEN_JE_TAG = 8;

/** `kat`: die Leistungen des Katalogs, für die der Balken steht – die erste ist die Hauptleistung und gibt Gewerk, Bauphase und Reihenfolge vor. `gemeinsam`: gibt es am Bauvorhaben nur einmal, auch wenn Haus und Anbau darauf warten. */
export interface Arbeit { name: string; kat: string[]; gemeinsam?: true; /** Der Katalog kennt die Arbeit nicht: Gewerk und Bauphase wie bei dieser Leistung */ wie?: string; /** die Dicke der Dämmung steht im Namen */ dicke?: true; /** Auch diese Leistung sagt, worauf die Arbeit folgt (Fenster: im Bestand auf den Rückbau, im Neubau auf den Rohbau) */ auch?: string[] }
export const ARBEITEN: Record<string, Arbeit> = {
  be: { name: 'Baustelle einrichten', kat: ['be', 'bauzaun', 'baustrom', 'container', 'kran', 'baustr', 'verkehr'], gemeinsam: true },
  schutz: { name: 'Schutz der Räume', kat: ['schutz'], gemeinsam: true },
  schad: { name: 'Schadstoffe ausbauen', kat: ['schad'] },
  rueckbau: { name: 'Rückbau', kat: ['entk', 'wand_ab', 'putz_ab', 'estrich_ab', 'tga_ab', 'schorn_ab', 'entsorg'] },
  dach_ab: { name: 'Dach zurückbauen', kat: ['dach_ab'] },
  fassade_ab: { name: 'Fassade zurückbauen', kat: [], wie: 'entk' },
  aushub: { name: 'Baugrube und Planum', kat: ['aushub', 'oberboden', 'bodenaust', 'roden'] },
  wasserh: { name: 'Wasserhaltung', kat: ['wasserh'] },
  verbau: { name: 'Baugrube sichern', kat: ['verbau'] },
  pfahl: { name: 'Pfähle', kat: ['pfahl'] },
  erder: { name: 'Fundamenterder', kat: ['erder'] },
  grundl: { name: 'Grundleitungen', kat: ['grundl', 'kanal'] },
  grund: { name: 'Fundament und Bodenplatte', kat: ['grund', 'sauber', 'unterfang', 'wu'] },
  keller: { name: 'Keller: Wände und Decke', kat: ['keller'] },
  keller_abd: { name: 'Keller abdichten', kat: ['keller_abd', 'bk_abd'], auch: ['bk_abd'] },
  verfuell: { name: 'Arbeitsraum verfüllen', kat: ['verfuell', 'bk_verf', 'bk_drain'], auch: ['bk_verf'] },
  mauer: { name: 'Rohbau: Wände und Decken', kat: ['mauer', 'stuetzen', 'fertigt', 'ringanker', 'brandw', 'schacht', 'balkon'] },
  holz_mont: { name: 'Wände und Decken in Holz', kat: ['holz_mont'] },
  innenw: { name: 'Innenwände mauern', kat: ['innenw'] },
  durchbr: { name: 'Durchbrüche und Stahlträger', kat: ['durchbr', 'anschluss', 'stahlbau'], auch: ['anschluss'] },
  treppe: { name: 'Treppen', kat: ['treppe'] },
  schornstein: { name: 'Schornstein', kat: ['schornstein'] },
  geruest: { name: 'Gerüst stellen', kat: ['geruest', 'geruest_stand'] },
  zimmer: { name: 'Dachstuhl', kat: ['zimmer', 'gaube'] },
  dach_deck: { name: 'Dach decken', kat: ['dach_deck', 'lattung', 'dachfenster', 'dach_zub'] },
  dach_daemm: { name: 'Dach dämmen', kat: ['dach_daemm', 'dampfsp'], dicke: true },
  flachdach: { name: 'Flachdach dämmen und abdichten', kat: ['flachdach', 'lichtkuppel'] },
  gruendach: { name: 'Dach begrünen', kat: ['gruendach'] },
  klempner: { name: 'Rinnen, Fallrohre, Bleche', kat: ['klempner', 'attika'], auch: ['attika'] },
  blitzschutz: { name: 'Blitzschutz', kat: ['blitzschutz'] },
  pv: { name: 'Photovoltaik', kat: ['pv'] },
  solar: { name: 'Solarthermie', kat: ['solar'] },
  fenster: { name: 'Fenster und Außentüren', kat: ['fenster', 'fenster_neu', 'fenster_ab', 'haustuer', 'fensteranschl', 'pr_fassade'], auch: ['fenster_neu'] },
  sonnenschutz: { name: 'Rollläden und Sonnenschutz', kat: ['sonnenschutz', 'insekt'] },
  fensterbank_a: { name: 'Fensterbänke außen', kat: ['fensterbank_a'] },
  wdvs: { name: 'Fassade dämmen und putzen', kat: ['wdvs', 'laibung'], dicke: true },
  klinker: { name: 'Verblendmauerwerk', kat: ['klinker'] },
  vhf: { name: 'Fassade bekleiden', kat: ['vhf', 'holzfassade'] },
  aussenputz: { name: 'Außenputz und Anstrich', kat: ['aussenputz', 'sockel_a'] },
  gel_aus: { name: 'Geländer und Vordächer außen', kat: ['gel_aus', 'vordach', 'stahltr'] },
  geruest_ab: { name: 'Gerüst abbauen', kat: ['geruest_ab'] },
  oberste: { name: 'Oberste Decke dämmen', kat: ['oberste'], dicke: true },
  kellerdecke: { name: 'Kellerdecke dämmen', kat: [], wie: 'oberste', dicke: true },
  hak: { name: 'Hausanschlüsse', kat: ['hak', 'gas', 'fernw'], gemeinsam: true },
  waermeerz: { name: 'Wärmeerzeuger und Speicher', kat: ['waermeerz', 'speicher'], gemeinsam: true },
  san_roh: { name: 'Leitungen und Vorwände', kat: ['san_roh', 'vorwand', 'hebe'] },
  hz_roh: { name: 'Heizungsleitungen', kat: ['hz_roh'] },
  el_roh: { name: 'Elektro', kat: ['el_roh', 'zaehler', 'netz', 'bma', 'sibe', 'knx'] },
  lueft: { name: 'Lüftung', kat: ['lueft', 'klima'] },
  rohrdaemm: { name: 'Leitungen dämmen und abschotten', kat: ['rohrdaemm', 'schott'] },
  innendaemm: { name: 'Innendämmung', kat: ['innendaemm'], dicke: true },
  trocken: { name: 'Trockenbauwände', kat: ['trocken', 'trockestr', 'brandbekl', 'revision'] },
  decke_abh: { name: 'Decken bekleiden', kat: ['decke_abh', 'akustik'] },
  putz: { name: 'Innenputz', kat: ['putz', 'beiputz'] },
  fensterbank_i: { name: 'Fensterbänke innen', kat: ['fensterbank_i'] },
  fbh: { name: 'Fußbodenheizung', kat: ['fbh'] },
  boden_abd: { name: 'Boden abdichten', kat: [], wie: 'keller_abd' },
  estrich: { name: 'Estrich', kat: ['estrich'] },
  fliesen: { name: 'Fliesen', kat: ['fliesen', 'fliesen_vb'] },
  naturstein: { name: 'Naturstein', kat: ['naturstein'] },
  maler: { name: 'Wände und Decken streichen', kat: ['maler', 'spachtel_wd', 'tapete', 'lack'] },
  tischler: { name: 'Innentüren', kat: ['tischler', 't30', 'glaswand', 'schliess'] },
  boden: { name: 'Bodenbeläge und Sockel', kat: ['boden', 'boden_vorb', 'parkett_alt', 'parkett_ob', 'sockel', 'teppich', 'beschicht'] },
  treppe_belag: { name: 'Treppenbelag und Geländer', kat: ['treppe_belag', 'gelaender', 'holztreppe'] },
  einbau: { name: 'Einbauten', kat: ['einbau', 'kueche'] },
  aufzug: { name: 'Aufzug', kat: ['aufzug'], gemeinsam: true },
  san_fein: { name: 'Sanitärobjekte', kat: ['san_fein', 'bad_moebel', 'dusche_glas', 'bad_acc', 'tw_spuel'] },
  hz_fein: { name: 'Heizkörper und Inbetriebnahme', kat: ['hz_fein', 'hydr'] },
  el_fein: { name: 'Leuchten und Prüfung', kat: ['el_fein', 'rwm', 'eprue', 'briefk'] },
  aussenanl: { name: 'Außenanlagen', kat: ['aussenanl', 'zufahrt', 'terrasse', 'zaun', 'garten', 'stellpl', 'mauer_a', 'entw_a', 'aussenlicht'], gemeinsam: true },
  reinig: { name: 'Endreinigung', kat: ['reinig', 'fensterrein'], gemeinsam: true },
  weitere: { name: 'Weitere Leistungen', kat: [], wie: 'be' },
};

/** Wo der Katalog zu einer Arbeit nichts sagt: was vorher fertig sein muss, mit dem Grund. */
/** Eine eigene Regel, die sich am Plan abschalten lässt (Entscheidung von Matthias, 25.12.2026): Der Ausbau beginnt erst unter dem gedeckten Dach – ab Werk an. Steht in `Dazu.aus`. */
export const REGEL_DACH = 'regel:dach';
export const EIGENE_FOLGE: { auf: string; nach: string[]; grund: string; wahl?: string }[] = [
  { auf: 'be', nach: ['schad', 'rueckbau', 'dach_ab', 'fassade_ab', 'kellerdecke'], grund: 'Erst muss die Baustelle eingerichtet sein.' },
  { auf: 'geruest', nach: ['fassade_ab', 'dach_ab'], grund: 'Gearbeitet wird vom Gerüst aus.' },
  { auf: 'fassade_ab', nach: ['fenster', 'wdvs', 'klinker', 'vhf', 'aussenputz'], grund: 'Die alte Bekleidung muss vorher herunter.' },
  { auf: 'dach_ab', nach: ['zimmer', 'dach_deck', 'dach_daemm', 'flachdach'], grund: 'Das alte Dach muss vorher herunter.' },
  { auf: 'dach_ab', nach: ['durchbr', 'mauer', 'holz_mont', 'treppe'], grund: 'Neue Geschosse stehen erst, wenn das alte Dach herunter ist.' },
  { auf: 'flachdach', nach: ['san_roh', 'hz_roh', 'el_roh', 'lueft', 'trocken', 'putz'], grund: 'Erst muss das Dach dicht sein.', wahl: REGEL_DACH },
  // … ebenso unter einem geneigten Dach (25.12.2026: Im Neubau begannen Elektro und Innenputz vor der Dachdeckung)
  { auf: 'dach_deck', nach: ['san_roh', 'hz_roh', 'el_roh', 'lueft', 'trocken', 'putz'], grund: 'Erst muss das Dach dicht sein.', wahl: REGEL_DACH },
  { auf: 'grund', nach: ['boden_abd'], grund: 'Erst muss die Bodenplatte fertig sein.' }, { auf: 'flachdach', nach: ['boden_abd'], grund: 'Erst muss das Dach dicht sein.' }, { auf: 'dach_deck', nach: ['boden_abd'], grund: 'Erst muss das Dach dicht sein.' },
  { auf: 'boden_abd', nach: ['fbh', 'estrich'], grund: 'Die Abdichtung liegt unter dem Estrich.' },
  { auf: 'schad', nach: ['rueckbau'], grund: 'Erst die Schadstoffe, dann der übrige Rückbau.' },
];

/** Position → Arbeit, die erste passende Zeile gilt: Anfang der Gruppe der Positionsdatenbank, dazu wo nötig die Kostengruppe (Anfang). */
const ZUORDNUNG: [gruppe: string, arbeit: string, kg?: RegExp][] = [
  ['000.06', 'schutz', /^39[348]/], ['000', 'be'], ['090', 'be'], ['099', 'schutz'], ['098.02.003', 'dach_ab', /^398/], ['098', 'schutz'], ['001', 'geruest'],
  ['002.03.0', 'verfuell', /^(326|33)/], ['002', 'verfuell', /^33/], ['002', 'aushub'], ['003', 'aussenanl'], ['006.02', 'pfahl'], ['006.04', 'pfahl'], ['006', 'verbau'], ['008', 'wasserh'],
  ['009', 'grundl'], ['010', 'verfuell'], ['011', 'grundl'],
  ['012.06', 'wdvs', /^335/], ['012', 'durchbr', /^(349|394|395)/], ['012.02', 'klinker', /^335/], ['012', 'innenw', /^342/], ['012', 'schornstein', /^42/], ['012', 'mauer'],
  ['013', 'grund', /^32/], ['013', 'aufzug', /^46/], ['013', 'durchbr', /^(349|394)/], ['013', 'mauer'],
  ['014.01', 'fensterbank_i'], ['014.05', 'vhf', /^335/], ['014', 'naturstein'],
  ['016.03', 'oberste', /^353/], ['016.03', 'dach_daemm', /^36/], ['016.03', 'innendaemm', /^336/], ['016', 'holz_mont', /^(33|34|35)/], ['016.02', 'dach_deck', /^363/], ['016', 'zimmer'],
  ['017', 'durchbr'], ['018.03', 'wdvs', /^335/], ['018', 'keller_abd', /^33/], ['018', 'boden_abd', /^(324|35)/], ['018', 'grund', /^32/], ['018', 'fliesen', /^34/], ['018', 'keller_abd'],
  ['020', 'dach_deck'], ['021.06', 'gruendach', /^371/], ['021', 'flachdach'], ['022.03', 'fensterbank_a'], ['022', 'klempner'],
  ['023.02', 'putz'], ['023.05', 'putz'], ['023.04', 'kellerdecke', /^354/], ['023.04', 'wdvs'], ['023.03', 'aussenputz'], ['023', 'putz', /^(34|35|336)/], ['023', 'wdvs'],
  ['024', 'fliesen'], ['025', 'estrich'], ['026', 'fenster'], ['027.03', 'treppe_belag', /^35/], ['027.03', 'fensterbank_i', /^33/], ['027.02', 'einbau'], ['027', 'tischler'],
  ['028', 'boden'], ['029', 'fenster', /^334/], ['029', 'tischler'], ['030', 'sonnenschutz'], ['031.01', 'fenster', /^334/], ['031.01', 'tischler'], ['031.02', 'gel_aus', /^33/], ['031', 'treppe_belag', /^3[45]/], ['031', 'gel_aus'],
  ['032.02', 'san_fein', /^4/], ['032', 'fenster', /^33/], ['032', 'tischler'], ['033', 'reinig'],
  ['034', 'aussenputz', /^(33[1-5]|339)/], ['034', 'aussenputz', /^36[23]/], ['034', 'maler'], ['035', 'maler'], ['036', 'boden'], ['037', 'maler'], ['038', 'vhf'],
  ['039.07', 'estrich'], ['039.04', 'decke_abh'], ['039.05', 'decke_abh'], ['039.03', 'decke_abh', /^(35|36)/], ['039.03', 'innendaemm', /^336/], ['039', 'trocken'],
  ['040.05', 'hz_fein'], ['040', 'waermeerz'], ['041.03', 'fbh'], ['041.04', 'hz_fein'], ['041', 'hz_roh'], ['042.02', 'hak'], ['042', 'san_roh'], ['044', 'san_roh'], ['045.01', 'san_roh'], ['045', 'san_fein'], ['046', 'san_roh'],
  ['047', 'rohrdaemm'], ['049', 'san_roh'], ['050.01', 'erder'], ['050.02', 'blitzschutz'], ['053.05', 'pv', /^442/], ['055.03', 'pv', /^442/], ['058', 'el_fein'], ['05', 'el_roh'], ['06', 'el_roh'], ['069', 'aufzug'], ['070', 'el_roh'],
  ['075', 'lueft'], ['078', 'lueft'], ['080', 'aussenanl'], ['081', 'mauer'], ['082', 'zimmer'], ['083', 'schad'], ['084', 'rueckbau'], ['087', 'rueckbau'], ['091', 'weitere'],
  // Leistungen, die in der Positionsdatenbank nach der Kostengruppe geordnet sind
  ['31', 'aushub'], ['32', 'grund'], ['33', 'mauer'], ['34', 'trocken'], ['35', 'mauer'], ['36', 'dach_deck'], ['37', 'aussenanl'], ['38', 'einbau'], ['39', 'be'],
  ['41', 'san_roh'], ['42', 'hz_roh'], ['43', 'lueft'], ['44', 'el_roh'], ['45', 'el_roh'], ['46', 'aufzug'], ['47', 'san_roh'], ['48', 'el_roh'],
];

/** Der Teil des Hauses, an dem zurückgebaut wird. */
export type Ort = 'fassade' | 'fenster' | 'dach' | 'innen' | 'anlage';
/** Rückbau gehört zu dem, was danach dort kommt: Alte Fenster gehen mit den neuen, eine alte Heizung mit der neuen – der Rest ist Arbeit des Abbruchs. */
const RUECKBAU: Record<Ort, string> = { fassade: 'fassade_ab', fenster: 'fenster', dach: 'dach_ab', innen: 'rueckbau', anlage: 'waermeerz' };

/** Zu welcher Arbeit eine Position gehört. `gruppe`: Gruppe der Positionsdatenbank („023.02 Innenputz“) · `kg`: Kostengruppe der Leistung · `rueckbau`: woran zurückgebaut wird. */
export function arbeitVon(gruppe: string, kg: string, rueckbau?: Ort): string {
  if (rueckbau) return gruppe.startsWith('083') ? 'schad' : gruppe.startsWith('001') ? 'geruest' : RUECKBAU[rueckbau];
  return ZUORDNUNG.find(([g, , k]) => gruppe.startsWith(g) && (!k || k.test(kg)))?.[1] ?? 'weitere';
}
/** Zu welcher Arbeit eine Leistung des Katalogs gehört – ohne: Sie steht für sich (Trocknung, Abnahme …). */
export const arbeitZuKatalog: ReadonlyMap<string, string> = new Map(Object.entries(ARBEITEN).flatMap(([k, a]) => a.kat.map((x) => [x, k] as [string, string])));

/** Was nicht im Gebäudemodell steht und von selbst dazukommt (Entscheidung 24.12.2026: Trocknung, Abnahmen, Übergabe aus dem Katalog, einzeln abschaltbar;
 *  Planung und Bauantrag bleiben aus). Trocknung kommt nur, wo auch etwas trocknet. */
export const DAZU_AB_WERK = ['be', 'putz_tr', 'estr_tr', 'bk_tr', 'reinig', 'abn', 'doku'];
