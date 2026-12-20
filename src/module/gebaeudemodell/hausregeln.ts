// Hausregeln (Konzept „Treffsichere Kostenberechnung“, entschieden 20.12.2026): Aus den Antworten des Assistenten und der geschätzten
// Geometrie entsteht das ganze Haus – je Kostengruppe der 3. Ebene ein Bauteil mit Vorlage aus dem Bauteil-Baukasten und Menge nach
// der Bezugseinheit der DIN 276. Die Bauteile der Schätzung (Wände, Decken, Dach …) bekommen ihre Vorlage, dazu kommt, was ein Haus
// sonst noch braucht: Baugrube, Putz, Estrich und Böden, Türen, Treppen, Gerüst, Sanitär, Heizung, Lüftung, Elektro.
// Wo eine Antwort fehlt, gilt die Vorgabe – das steht als Annahme in der Vorschau. Reine Rechnung: Server und Tests.
import type { Werte } from '../../kern/modell';
import { traufhoehe, type Schaetzung } from './schaetzung';

/** Ein Bauteil aus den Hausregeln: Vorlage (Code im Baukasten), Menge in deren Einheit; wahl: je Schicht der Vorlage die Option, deren Text passt. */
export interface Hausteil {
  schluessel: string; art: string; name: string; lage: string; menge: number; einheit: string; vorlage: string; kg: string;
  wahl?: Record<string, RegExp>;
}
export interface Hausregeln { vorlagen: Record<string, string>; teile: Hausteil[]; annahmen: string[] }

const rund = (x: number) => Math.round(x * 100) / 100;
const neubauVon = (a: Werte) => { const m = String(a.massnahme ?? '').split(/[,\s]+/).filter(Boolean); return !m.length || m.includes('neubau'); };

/** Einheit der Bauteile (wie die Vorlagen sie führen): m², m³, St, psch → m2, m3, stk, psch */
const E: Record<string, string> = { m2: 'm2', m3: 'm3', m: 'm', st: 'stk', psch: 'psch' };

/** Bauteilart einer zusätzlichen Zeile nach ihrer Kostengruppe – so finden Wärmeschutz, Raumbuch und LV sie wie gewohnt. */
function artVon(kg: string): { art: string; lage: string } {
  if (kg === '334') return { art: 'tuer', lage: 'aussen' };
  if (kg === '344') return { art: 'tuer', lage: 'innen' };
  if (kg === '353') return { art: 'bodenbelag', lage: 'innen' };
  if (kg === '345' || kg === '336') return { art: 'wandbekleidung', lage: 'innen' };
  if (kg === '354') return { art: 'deckenbekleidung', lage: 'innen' };
  return { art: 'sonstiges', lage: '' };
}

/**
 * Die Hausregeln für eine Schätzung. a: die Antworten (leer = Vorgabe). Nur beim Neubau kommt das ganze Haus dazu – im Bestand nur,
 * was die Fragen zum Bestand sagen (Kellerabdichtung); dort ist zu verschieden, was bleibt.
 */
/** Was ein eingelesener Plan (IFC) schon mitbringt – das legen die Hausregeln dann nicht noch einmal an. Mit Plan zählen dessen Aufbauten
 *  (Schichten aus dem CAD), also auch keine zusätzliche Deckung, Dämmung oder WDVS. */
export interface PlanDeckt { raeume: boolean; tueren: boolean; treppen: boolean }

export function hausregeln(s: Schaetzung, a: Werte, plan?: PlanDeckt): Hausregeln {
  const annahmen: string[] = [];
  const vorlagen: Record<string, string> = {};
  const teile: Hausteil[] = [];
  const angenommen = (feld: string, text: string) => { if (a[feld] == null || a[feld] === '') annahmen.push(text); };
  const v = (feld: string, vorgabe: string): string => (a[feld] == null || a[feld] === '' ? vorgabe : String(a[feld]));
  const dazu = (schluessel: string, name: string, vorlage: string, menge: number, einheit: string, wahl?: Record<string, RegExp>) => {
    if (!(menge > 0)) return;
    const kg = vorlage.slice(0, 3);
    teile.push({ schluessel: `haus:${schluessel}`, ...artVon(kg), name, menge: rund(menge), einheit: E[einheit] ?? einheit, vorlage, kg, ...(wahl ? { wahl } : {}) });
  };

  const summe = (art: string, unter = false) => s.bauteile.filter((b) => b.art === art && (!unter || !b.geschoss?.endsWith(':-1'))).reduce((x, b) => x + b.menge, 0);
  const keller = s.geschosse.some((g) => g.ebene < 0);
  const gr = s.bauteile.find((b) => b.art === 'bodenplatte')?.menge ?? (s.geschosse[0]?.flaeche ?? 0);
  const umfang = 2 * (Math.sqrt(gr / 1.5) * 2.5);
  const fenster = summe('fenster');
  const wandOben = s.bauteile.filter((b) => b.art === 'aussenwand' && !b.name.startsWith('Kellerwand')).reduce((x, b) => x + b.menge, 0);
  const kellerwand = s.bauteile.filter((b) => b.name.startsWith('Kellerwand')).reduce((x, b) => x + b.menge, 0);
  const fassade = wandOben + fenster;
  const nutz = Number(a.wohnflaeche) > 0 ? Number(a.wohnflaeche) : s.bgf * 0.75;
  const einheiten = Math.max(1, Math.round(Number(a.einheiten) || 1));
  const traufe = traufhoehe(s.geschosse, Number(a.geschosszahl) || null) ?? 0;   // ein ausgebautes Dach liegt über der Traufe

  // ---------- Vorlagen der geschätzten Bauteile ----------
  const tragwerk = v('tragwerk', 'massiv'), fass = v('fassade', 'putz'), rahmen = v('fenster', 'kunststoff');
  const dachform = v('dachform', 'sattel'), deckung = v('dachdeckung', ''), innen = v('innenausbau', 'putz');
  angenommen('tragwerk', 'Tragwerk offen – gerechnet als Massivbau (Mauerwerk)');
  angenommen('fassade', 'Fassade offen – gerechnet als Putzfassade');
  angenommen('fenster', 'Fensterrahmen offen – gerechnet mit Kunststoff');
  const wandVorlage = tragwerk === 'holzrahmen' ? '331.07' : tragwerk === 'brettsperrholz' ? '331.17'
    : tragwerk === 'stahlbeton' ? (fass === 'vhf' ? '331.05' : '331.04')
    : fass === 'wdvs' ? '331.01' : fass === 'klinker' ? '331.03' : fass === 'vhf' ? '331.11' : '331.02';
  const kellerVorlage = a.keller === 'wu' ? '331.09' : a.keller === 'fertig' ? '331.10' : '331.08';
  for (const b of s.bauteile) {
    const c = b.art === 'aussenwand' ? (b.name.startsWith('Kellerwand') ? kellerVorlage : wandVorlage)
      : b.art === 'fenster' ? ({ holz: '334.02', holzalu: '334.03', alu: '334.04' } as Record<string, string>)[rahmen] ?? '334.01'
      : b.art === 'innenwand' ? (innen === 'trockenbau' || tragwerk === 'holzrahmen' ? (tragwerk === 'holzrahmen' ? '341.05' : '342.01') : '341.01')
      : b.art === 'decke' ? (tragwerk === 'holzrahmen' ? '351.04' : tragwerk === 'brettsperrholz' ? '351.05' : '351.01')
      : b.art === 'dach' ? (dachform === 'flach' ? (tragwerk === 'holzrahmen' ? '361.03' : '361.04') : '361.01')
      : b.art === 'bodenplatte' ? (keller ? '322.05' : '322.04')
      : b.art === 'fundament' ? '322.01' : '';
    if (c) vorlagen[b.schluessel] = c;
  }

  // ---------- Bestand: nur die Kellerfragen ----------
  if (!neubauVon(a)) {
    const bk = String(a.bestandskeller ?? '');
    const kw = kellerwand || (keller ? umfang * 2.5 : 0);
    if (['aussen', 'beides', 'ausbau'].includes(bk)) dazu('kellerabdichtung', 'Kellerwand nachträglich abdichten', '331.18', kw, 'm2');
    if (['innen', 'beides', 'ausbau'].includes(bk)) dazu('kellersanierputz', 'Kellerwand innen Sanierputz', '336.06', kw, 'm2');
    if (bk === 'ausbau') dazu('kellerboden', 'Kellerboden nachträglich abdichten', '325.06', gr, 'm2');
    return { vorlagen, teile, annahmen };
  }

  // ---------- Dach: Deckung und Dämmung zur Konstruktion, Entwässerung, Bekleidung im ausgebauten Dach ----------
  const dach = summe('dach');
  if (dach && plan) {
    if (dachform === 'flach') { dazu('attika', 'Attika: Anschluss und Abdeckung', '363.18', umfang, 'm'); dazu('dachablauf', 'Flachdach-Entwässerung', '363.23', Math.max(2, Math.ceil(dach / 150)), 'st'); }
    else dazu('rinne', 'Dachrinne und Fallrohr', '363.21', umfang * (dachform === 'walm' ? 1 : dachform === 'pult' ? 0.3 : 0.6), 'm');
  } else if (dach) {
    if (dachform === 'flach') {
      angenommen('dachdeckung', 'Dachabdichtung offen – gerechnet als Warmdach mit Bitumen');
      dazu('dachabdichtung', 'Flachdach: Dämmung und Abdichtung', tragwerk === 'holzrahmen' ? '363.15' : deckung === 'gruen' ? '363.13' : deckung === 'kunststoff' ? '363.10' : '363.09', dach, 'm2');
      dazu('attika', 'Attika: Anschluss und Abdeckung', '363.18', umfang, 'm');
      dazu('dachablauf', 'Flachdach-Entwässerung', '363.23', Math.max(2, Math.ceil(dach / 150)), 'st');
    } else {
      angenommen('dachdeckung', 'Dachdeckung offen – gerechnet mit Dachziegeln');
      dazu('dachdeckung', 'Dachdeckung', deckung === 'schiefer' ? '363.02' : deckung === 'metall' ? '363.03' : deckung === 'gruen' ? '363.08' : '363.01', dach, 'm2');
      dazu('dachdaemmung', 'Dachdämmung zwischen den Sparren', '363.04', a.dach_oben === 'kalt' ? 0 : dach, 'm2');
      dazu('rinne', 'Dachrinne und Fallrohr', '363.21', umfang * (dachform === 'walm' ? 1 : dachform === 'pult' ? 0.3 : 0.6), 'm');
      if (a.dach_oben === 'ausgebaut') dazu('dachschraege', 'Dachschräge innen bekleiden', '364.01', dach * 0.8, 'm2');
    }
    if (a.dach_oben === 'kalt' && dachform !== 'flach') dazu('ogd', 'Oberste Geschossdecke dämmen', '354.07', gr, 'm2');
  }

  // ---------- Baugrube und Gründung ----------
  angenommen('bodenklasse', 'Baugrund offen – gerechnet mit leicht lösbarem Boden (Z0)');
  const boden = v('bodenklasse', 'leicht'), entsorgung = v('entsorgung', 'z0');
  const aushubWahl = { Aushub: boden === 'schwer' ? /Fels|B2/ : boden === 'mittel' ? /B2/ : /B1 ≤3,5|0,8 m B1/,
    Bodenverbleib: entsorgung === 'z2' ? /Z2/ : entsorgung === 'z12' ? /Z1\.2/ : entsorgung === 'z11' ? /Z1\.1/ : /Z0/ };
  if (keller) {
    const tiefe = (s.geschosse.find((g) => g.ebene < 0)?.hoehe ?? 2.65) + 0.3;
    dazu('baugrube', 'Baugrube ausheben', '311.01', (Math.sqrt(gr / 1.5) + 2) * (Math.sqrt(gr / 1.5) * 1.5 + 2) * tiefe, 'm3', aushubWahl);
    dazu('verfuellen', 'Arbeitsraum verfüllen', '311.04', (umfang + 4) * 0.8 * tiefe, 'm3');
    if (a.keller !== 'wu') dazu('draenage', 'Ringdränage', '326.01', umfang + 4, 'm');
  } else {
    dazu('baugrube', 'Baugrube ohne Keller', '311.06', gr * 1.1, 'm2', aushubWahl);
  }
  dazu('oberboden', 'Oberboden abtragen', '311.05', gr * 2, 'm2');
  if (a.grundwasser === 'ja') dazu('wasserhaltung', 'Wasserhaltung', '313.01', 1, 'psch');
  if (a.baustelle === 'hang') dazu('boeschung', 'Böschungssicherung am Hang', '312.08', umfang * 1.5, 'm2');
  if (a.baustelle === 'luecke') dazu('beweissicherung', 'Beweissicherung Nachbargebäude', '393.03', 2, 'st');

  // ---------- Fassade, Öffnungen ----------
  if (!plan && fass === 'wdvs' && !['331.01', '331.04'].includes(wandVorlage)) dazu('wdvs', 'Wärmedämmverbundsystem', '335.01', wandOben, 'm2');
  if (!plan?.tueren) dazu('haustuer', 'Haustür', '334.10', einheiten > 2 ? 1 : einheiten, 'st');
  // Weitere Fragen (20.12.2026) – jede nur, wenn sie nach den früheren Antworten noch gilt (Hierarchie im Beipackzettel)
  if (keller) dazu('kellerfenster', a.kellernutzung === 'wohn' ? 'Kellerfenster mit Lichtschacht' : 'Kellerfenster', '334.14', Math.max(2, Math.round(gr / 25)), 'st');
  if (keller && a.kellernutzung !== 'wohn') dazu('kellerdecke', 'Kellerdeckendämmung', '354.07', gr, 'm2');
  if (a.dach_oben === 'ausgebaut' && Number(a.dachfenster) > 0) dazu('dachfenster', 'Dachflächenfenster', '362.01', Number(a.dachfenster), 'st');
  if (a.balkon === 'terrasse' || a.balkon === 'beides') dazu('terrassentuer', 'Terrassentür', '334.08', 1, 'st');
  if (a.balkon === 'balkon' || a.balkon === 'beides') { dazu('balkon', 'Balkone', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? '359.04' : '359.03', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? einheiten : einheiten * 6, tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? 'st' : 'm2'); dazu('balkontuer', 'Balkontüren', '334.08', einheiten, 'st'); }
  if (a.garage === 'carport') dazu('carport', 'Carport', '371.02', 1, 'st');
  if (a.garage === 'garage' || a.garage === 'doppel') dazu('garage', a.garage === 'doppel' ? 'Doppelgarage (Fertiggarage)' : 'Fertiggarage', '371.01', a.garage === 'doppel' ? 2 : 1, 'st');
  angenommen('sonnenschutz', 'Sonnenschutz offen – gerechnet mit Rollläden');
  const sonne = v('sonnenschutz', 'rollladen');
  if (sonne !== 'keiner') dazu('sonnenschutz', sonne === 'raffstore' ? 'Raffstores' : 'Rollläden', '338.12', fenster, 'm2', { Sonnenschutz: sonne === 'raffstore' ? /raff/i : /rollladen/i });

  // ---------- Räume (geschätztes Raumbuch: Anteile der Wohnfläche) ----------
  angenommen('baeder', `Anzahl der Bäder offen – gerechnet mit ${einheiten}`);
  const baeder = Number(a.baeder) > 0 ? Number(a.baeder) : einheiten;
  const wc = a.wc != null && a.wc !== '' ? Number(a.wc) || 0 : nutz / einheiten >= 120 ? einheiten : 0;
  angenommen('wc', `Gäste-WC offen – gerechnet mit ${wc}`);
  const raeume = Math.max(3 * einheiten, Math.round(nutz / 16));
  const nass = baeder * 7 + wc * 2.5;
  const fbh = v('waermeverteilung', 'fbh') === 'fbh';
  const belag = v('bodenbelag', 'parkett'), estrich = v('estrich', 'zement');
  angenommen('bodenbelag', 'Bodenbelag offen – gerechnet mit Parkett');
  const bodenVorlage = estrich === 'trocken' ? '353.07' : fbh ? '353.05' : belag === 'fliesen' ? '353.01' : belag === 'vinyl' ? '353.03' : belag === 'teppich' ? '353.04' : '353.02';
  if (!plan?.raeume) dazu('boeden', 'Böden: Estrich und Belag', bodenVorlage, nutz - nass, 'm2', fbh ? { Belag: belag === 'fliesen' ? /fliese/i : belag === 'vinyl' ? /vinyl|lvt/i : belag === 'teppich' ? /linoleum/i : /parkett/i, Heizestrich: estrich === 'calciumsulfat' ? /CA/ : /ZE/ } : undefined);
  if (!plan?.raeume) dazu('nassboden', 'Böden in Bad und WC', '353.09', nass, 'm2');
  if (!plan?.raeume && keller) dazu('kellerboden', 'Kellerboden', '324.03', gr * 0.8, 'm2');
  const putz = innen === 'trockenbau' ? null : '345.01';
  const innenwand = summe('innenwand', true);
  if (!plan?.raeume && putz) dazu('wandputz', 'Innenwände: Putz und Anstrich', putz, innenwand * 2 - baeder * 20, 'm2');
  else if (!plan?.raeume) dazu('wandanstrich', 'Innenwände: Spachtel und Anstrich', '345.03', innenwand * 2 - baeder * 20, 'm2');
  if (!plan?.raeume) dazu('aussenwandinnen', 'Außenwände innen', innen === 'trockenbau' ? '336.02' : '336.01', wandOben * 0.9, 'm2');
  if (!plan?.raeume) dazu('fliesen', 'Wandfliesen Bad und WC', '345.02', baeder * 20 + wc * 6, 'm2');
  if (!plan?.raeume) dazu('deckenputz', 'Decken: Putz und Anstrich', innen === 'trockenbau' ? '354.02' : '354.01', nutz, 'm2');
  if (!plan?.tueren) dazu('innentueren', 'Innentüren', '344.01', raeume - baeder - wc, 'st');
  if (!plan?.tueren) dazu('badtueren', 'Türen Bad und WC', '344.02', baeder + wc, 'st');

  // ---------- Treppen ----------
  const laeufe = s.geschosse.length - 1;
  angenommen('treppe', 'Treppenart offen – gerechnet als Stahlbeton mit Belag');
  const treppe = v('treppe', 'beton');
  if (laeufe > 0 && !plan?.treppen) {
    if (treppe === 'beton') { dazu('treppe', 'Treppenlauf Stahlbeton', '351.06', laeufe, 'st'); dazu('treppenbelag', 'Treppenbelag', '353.13', laeufe * 16, 'st'); }
    else dazu('treppe', treppe === 'stahl' ? 'Treppe Stahl' : 'Treppe Holz', '351.07', laeufe, 'st', { Treppe: treppe === 'stahl' ? /Stahl 1,00/ : /Holz gerade/ });
    dazu('gelaender', 'Treppengeländer', '359.01', laeufe * 4, 'm');
  }

  // ---------- Baustelle ----------
  dazu('be', 'Baustelleneinrichtung', '391.07', s.bgf, 'm2');
  dazu('geruest', 'Fassadengerüst', traufe > 8 ? '392.01' : '392.02', fassade * 1.15, 'm2');
  dazu('reinigung', 'Baureinigung', '397.03', s.bgf, 'm2');

  // ---------- Technik ----------
  dazu('grundleitung', 'Grundleitungen', '411.01', umfang * 0.6, 'm');
  dazu('fallleitung', 'Fall- und Sammelleitungen', '411.02', (baeder + wc + einheiten) * Math.max(3, traufe), 'm');
  dazu('wasseranschluss', 'Hauswasseranschluss', '412.02', 1, 'st');
  dazu('bad', a.badausstattung === 'barrierefrei' ? 'Bad barrierefrei / gehoben (Sanitär komplett)' : 'Bad (Sanitär komplett)', a.badausstattung === 'barrierefrei' ? '412.17' : '412.15', baeder, 'st');
  dazu('wc', 'Gäste-WC (Sanitär komplett)', '412.16', wc, 'st');
  dazu('kueche', 'Küchenanschluss', '412.13', einheiten, 'st');
  angenommen('heizung', 'Wärmeerzeuger offen – gerechnet mit Luft-Wasser-Wärmepumpe');
  const heizung = v('heizung', 'wp_luft');
  const erzeuger = ({ wp_luft: '421.01', wp_sole: '421.03', gas: '421.04', fernwaerme: '421.07', pellet: '421.06' } as Record<string, string>)[heizung];
  if (erzeuger) dazu('waermeerzeuger', 'Wärmeerzeuger', erzeuger, 1, 'st');
  if (heizung === 'gas' || heizung === 'pellet' || a.kamin === 'ja') dazu('schornstein', a.kamin === 'ja' && heizung !== 'gas' && heizung !== 'pellet' ? 'Schornstein für den Kaminofen' : 'Abgasanlage', '429.01', traufe + 2, 'm');
  dazu('waermeverteilung', 'Wärmeverteilung', '422.03', nutz, 'm2');
  if (fbh) dazu('heizflaechen', 'Fußbodenheizung', '423.03', nutz, 'm2');
  else dazu('heizflaechen', 'Heizkörper', '423.01', raeume, 'st');
  dazu('badheizkoerper', 'Badheizkörper', '423.02', baeder, 'st');
  const lueftung = v('lueftung', 'fenster');
  if (lueftung === 'zentral') dazu('lueftung', 'Lüftung zentral mit Wärmerückgewinnung', '431.01', einheiten, 'st');
  else if (lueftung === 'dezentral') dazu('lueftung', 'Dezentrale Lüfter', '431.02', Math.ceil(raeume / 2), 'st');
  else dazu('lueftung', 'Abluft Bad und WC', '431.03', baeder + wc, 'st');
  if (a.pv === 'pv' || a.pv === 'pv_speicher') dazu('pv', 'Photovoltaik', '442.01', 1, 'st');
  if (a.pv === 'pv_speicher') dazu('speicher', 'Batteriespeicher', '442.02', 1, 'st');
  angenommen('elektro', 'Elektro-Ausstattung offen – gerechnet mit mittlerer Ausstattung');
  const elektro = v('elektro', 'mittel');
  dazu('elektro', 'Elektroinstallation', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? '444.02' : '444.01', nutz, 'm2',
    { Ausstattung: elektro === 'einfach' ? /Stufe 1/ : elektro === 'mittel' ? /Stufe 2 rw/ : /Stufe 3 rw/ });
  dazu('zaehler', 'Zählerschrank und Hausanschluss', '444.06', 1, 'st');
  dazu('ueberspannung', 'Überspannungsschutz', '446.03', 1, 'st');
  if (elektro !== 'einfach') dazu('beleuchtung', 'Beleuchtung', '445.07', nutz, 'm2', { Leuchten: elektro === 'mittel' ? /Standard/ : /Komfort/ });
  dazu('klingel', 'Türsprechanlage', '452.01', einheiten, 'st');
  dazu('rauchmelder', 'Rauchwarnmelder', '456.01', raeume, 'st');
  if (elektro !== 'einfach') dazu('netzwerk', 'Datendosen', '457.01', raeume, 'st');
  if (elektro === 'smarthome') dazu('knx', 'Raumautomation (Smart Home)', '481.01', raeume, 'st');
  // Außerhalb des Bauwerks, nur auf Wunsch: Außenanlagen (KG 500) und öffentliche Erschließung (KG 220) – dafür hat der Baukasten keine
  // Vorlagen, die Zeile steht ohne Preis da und bekommt ihren Betrag von Hand
  if (a.aussenanlagen === 'ja') teile.push({ schluessel: 'haus:aussenanlagen', art: 'sonstiges', lage: 'aussen', name: 'Außenanlagen (Betrag von Hand)', menge: 1, einheit: 'psch', vorlage: '', kg: '500' });
  if (a.erschliessung === 'ja') teile.push({ schluessel: 'haus:erschliessung', art: 'sonstiges', lage: 'aussen', name: 'Öffentliche Erschließung (Betrag von Hand)', menge: 1, einheit: 'psch', vorlage: '', kg: '220' });
  return { vorlagen, teile, annahmen };
}

/** Wozu die Angaben im Assistenten schon reichen (Wunsch 20.12.2026: Leiste oben im Assistenten, je Verwendung rot → grün). */
export interface Reicht { titel: string; stand: 'rot' | 'gelb' | 'gruen'; fehlt: string[] }
const TITEL: Record<string, string> = {
  nutzung: 'Gebäudeart', groesse: 'Wohnfläche oder BGF', geschosszahl: 'Geschosse', keller: 'Keller', dachform: 'Dachform', dach_oben: 'Dach',
  tragwerk: 'Tragwerk', fassade: 'Fassade', fenster: 'Fenster', heizung: 'Wärmeerzeuger', waermeverteilung: 'Wärmeverteilung', bodenbelag: 'Bodenbelag',
  baeder: 'Bäder', massnahme: 'Maßnahme', bri: 'Rauminhalt (BRI)', raumhoehe: 'Raumhöhe', dachdeckung: 'Dachdeckung', innenausbau: 'Wände innen',
};
export function reichtFuer(a: Werte): Reicht[] {
  const da = (f: string) => (f === 'groesse' ? Number(a.wohnflaeche) > 0 || Number(a.bgf) > 0 : a[f] != null && a[f] !== '');
  const wohnung = a.nutzung === 'wohnung';
  const pruefen = (titel: string, pflicht: string[], gut: string[]): Reicht => {
    const p = pflicht.filter((f) => !da(f)), g = gut.filter((f) => !(wohnung && ['keller', 'dachform', 'dach_oben', 'geschosszahl'].includes(f)) && !da(f));
    return { titel, stand: p.length ? 'rot' : g.length ? 'gelb' : 'gruen', fehlt: [...p, ...g].map((f) => TITEL[f] ?? f) };
  };
  return [
    pruefen('Kostenrahmen', ['groesse'], ['nutzung']),
    pruefen('Kostenberechnung', ['groesse'], ['nutzung', 'geschosszahl', 'keller', 'dachform', 'tragwerk', 'fassade', 'fenster', 'heizung', 'waermeverteilung', 'bodenbelag', 'baeder']),
    pruefen('Wärmeschutz', ['groesse'], ['geschosszahl', 'keller', 'dachform', 'dach_oben', 'tragwerk', 'fassade', 'fenster']),
    pruefen('Terminplanung', ['groesse'], ['massnahme', 'geschosszahl', 'keller', 'tragwerk', 'dachform', 'heizung']),
    pruefen('Bauantrag', ['groesse', 'nutzung'], ['geschosszahl', 'bri', 'raumhoehe']),
  ];
}
