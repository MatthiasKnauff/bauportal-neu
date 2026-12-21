// Hausregeln (Konzept „Treffsichere Kostenberechnung“, entschieden 20.12.2026): Aus den Antworten des Assistenten und der geschätzten
// Geometrie entsteht das ganze Haus – je Kostengruppe der 3. Ebene ein Bauteil mit Vorlage aus dem Bauteil-Baukasten und Menge nach
// der Bezugseinheit der DIN 276. Die Bauteile der Schätzung (Wände, Decken, Dach …) bekommen ihre Vorlage, dazu kommt, was ein Haus
// sonst noch braucht: Baugrube, Putz, Estrich und Böden, Türen, Treppen, Gerüst, Sanitär, Heizung, Lüftung, Elektro.
// Wo eine Antwort fehlt, gilt die Vorgabe – das steht als Annahme in der Vorschau. Reine Rechnung: Server und Tests.
import type { Werte } from '../../kern/modell';
import { schaetzen, traufhoehe, type Schaetzung } from './schaetzung';
import type { Zusatzschicht } from './baukasten';

/** Ein Bauteil aus den Hausregeln: Vorlage (Code im Baukasten), Menge in deren Einheit; wahl: je Schicht der Vorlage die Option, deren Text passt. */
export interface Hausteil {
  schluessel: string; art: string; name: string; lage: string; menge: number; einheit: string; vorlage: string; kg: string;
  wahl?: Record<string, RegExp>;
  davor?: Zusatzschicht[];   // Schichten vor denen der Vorlage (Bestand: Höhenausgleich unter dem neuen Estrich)
}
/** bestand: Bauteile der Schätzung, die bleiben, wie sie sind (Marke „Bestand“, ohne Vorlage, also ohne Kosten – Entscheidung 21.12.2026) */
/** zuschlag: Preiszuschlag in % je Bauteil bzw. Zeile (Denkmal: Hülle und Fenster, Entscheidung 21.12.2026) – landet am Bauteil im Feld „zuschlag“ */
export interface Hausregeln { vorlagen: Record<string, string>; teile: Hausteil[]; annahmen: string[]; bestand: string[]; zuschlag: Record<string, number> }
/** Denkmal: Zuschlag auf Fassade, Fenster und Dach (Entscheidung 21.12.2026) */
export const DENKMAL_ZUSCHLAG = 20;

const rund = (x: number) => Math.round(x * 100) / 100;
/** Was ein Anbau vom Haus mitnutzt – dafür keine eigenen Zeilen */
const NICHT_IM_ANBAU = ['wasseranschluss', 'zaehler', 'waermeerzeuger', 'schornstein', 'haustuer', 'kueche', 'pv', 'speicher', 'klingel', 'ueberspannung', 'grundleitung'];
/** Gattung nach der Gebäudeart (Entscheidung 21.12.2026: eigene Regeln für Halle/Logistik, Büro/Verwaltung, Kita/Schule und Tierhaltung) */
export type Gattung = 'wohnen' | 'halle' | 'objekt' | 'tier';
export const gattungVon = (nutzung: unknown): Gattung => (['gewerbe', 'landwirtschaft', 'garage'].includes(String(nutzung)) ? 'halle'
  : ['buero', 'bildung', 'gesundheit', 'handel', 'sonder'].includes(String(nutzung)) ? 'objekt' : nutzung === 'tier' ? 'tier' : 'wohnen');
const massnahmenVon = (a: Werte) => String(a.massnahme ?? '').split(/[,\s]+/).filter(Boolean);
export const neubauVon = (a: Werte) => { const m = massnahmenVon(a); return !m.length || m.includes('neubau'); };
/** Was im Bestand erneuert wird (Frage „Was wird erneuert?“) – leer bei Kern- oder Wohnungssanierung und Innenausbau: Bäder, Elektro, Böden,
 *  Wände/Decken (Entscheidung 21.12.2026). */
export const KERN_AB_WERK = ['baeder', 'elektro', 'boeden', 'waende'];
/** Höhenausgleich der alten Rohdecke unter einem neuen Bodenaufbau im Bestand (Position der Positionsdatenbank). */
export const AUSGLEICH_BESTAND: Zusatzschicht = { name: 'Ausgleich', text: 'Höhenausgleich der Rohdecke, Trockenschüttung bis 60 mm', teile: [['025.01.004.02002', 1]] };
/** Ab Werk erneuert, solange in der Tabelle nichts gewählt ist: Kern-/Wohnungssanierung und Innenausbau die Innenbereiche, energetische Sanierung
 *  Fassade, Fenster und Dach, Dachgeschossausbau der Ausbau (Entscheidungen 21.12.2026). */
export const ERNEUERT_AB_WERK: Record<string, string[]> = {
  kernsanierung: KERN_AB_WERK, wohnungssanierung: KERN_AB_WERK, innenausbau: KERN_AB_WERK,
  energetisch: ['fassade', 'fenster', 'dach'], dachausbau: ['boeden', 'waende', 'baeder', 'elektro', 'heizung', 'tueren'],
};
/** Nutzungsänderung (Umbau mit anderer Gebäudeart vorher, 21.12.2026): ab Werk der Innenausbau neu – Trennwände und Oberflächen, Böden, Türen,
 *  Sanitär, Elektro, Heizung und Brandschutz; wird es Wohnen, dazu Küchen. Vorher kam beim Umbau ohne Wahl gar nichts heraus. */
export const NUTZUNGSAENDERUNG_AB_WERK = ['waende', 'boeden', 'tueren', 'baeder', 'elektro', 'heizung', 'brandschutz'];
export const nutzungGeaendert = (a: Werte) => massnahmenVon(a).includes('umbau') && !!a.nutzung_vorher && a.nutzung_vorher !== (a.nutzung || 'efh');
export const mengeVon = (w: unknown): Set<string> => new Set(String(w ?? '').split(',').filter(Boolean));
export function erneuertVon(a: Werte): Set<string> {
  const b = String(a.bereiche ?? '').split(',').filter(Boolean);
  if (b.length || String(a.bereiche_neu ?? '') || String(a.bereiche_rueckbau ?? '')) return new Set(b);
  const ab = massnahmenVon(a).flatMap((m) => ERNEUERT_AB_WERK[m] ?? []);
  if (nutzungGeaendert(a)) ab.push(...NUTZUNGSAENDERUNG_AB_WERK, ...(gattungVon(a.nutzung || 'efh') === 'wohnen' ? ['kuechen'] : []));
  return new Set(ab);
}
/** Flächen der sanierten Wohnungen („72, 68“) – leer: die ganze Wohn-/Nutzfläche */
export const sanierteFlaechen = (a: Werte): number[] => String(a.saniert_flaechen ?? '').split(/[;,\s]+/).map((x) => Number(x.replace(',', '.'))).filter((x) => x > 0);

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

/** anbau: die Hausregeln für einen Anbau – ein kleiner Neubau, aber ohne das, was das Haus schon hat (Hausanschlüsse, Wärmeerzeuger, Zähler,
 *  Haustür, Küche, PV); dazu der Anschluss an den Bestand (Durchbruch, Abbruch Außenwand anteilig, Entscheidung 21.12.2026). */
/** WC-Anlagen eines Nichtwohngebäudes (Prüfung 21.12.2026: statt eines Bades je Einheit) – grob nach Fläche: etwa ein WC je 100 m² (Büro,
 *  Handel), Kita/Schule mit mehr Waschtischen, Halle mit Duschen im Sozialtrakt; Fläche und Fliesen der Sanitärräume. */
export function objektSanitaer(gattung: Gattung, nutz: number): { wc: number; waschtische: number; urinale: number; duschen: number; flaeche: number; fliesen: number } {
  if (gattung === 'wohnen') return { wc: 0, waschtische: 0, urinale: 0, duschen: 0, flaeche: 0, fliesen: 0 };
  const wc = Math.max(2, Math.ceil(nutz / (gattung === 'halle' ? 500 : 100)));
  const waschtische = gattung === 'objekt' && nutz > 0 ? Math.max(wc, Math.ceil(nutz / 60)) : wc;
  const urinale = gattung === 'tier' ? 0 : Math.floor(wc / 3), duschen = gattung === 'halle' ? Math.max(1, Math.ceil(wc / 2)) : gattung === 'tier' ? 1 : 0;
  return { wc, waschtische, urinale, duschen, flaeche: wc * 3 + duschen * 2, fliesen: wc * 12 + duschen * 10 };
}

/** anbau = 'aufstockung' (Entscheidung 21.12.2026): wie ein Anbau, aber auf dem Bestand – keine Baugrube und Gründung (die oberste Decke des
 *  Bestands trägt), dafür Abbruch des alten Dachs und eine Deckenöffnung für die Treppe. */
export function hausregeln(s: Schaetzung, a: Werte, plan?: PlanDeckt, anbau?: boolean | 'aufstockung'): Hausregeln {
  const auf = anbau === 'aufstockung';
  const annahmen: string[] = [];
  const vorlagen: Record<string, string> = {};
  const teile: Hausteil[] = [];
  const bestand: string[] = [];
  const zuschlag: Record<string, number> = {};
  const angenommen = (feld: string, text: string) => { if (a[feld] == null || a[feld] === '') annahmen.push(text); };
  const v = (feld: string, vorgabe: string): string => (a[feld] == null || a[feld] === '' ? vorgabe : String(a[feld]));
  const dazu = (schluessel: string, name: string, vorlage: string, menge: number, einheit: string, wahl?: Record<string, RegExp>, davor?: Zusatzschicht[]) => {
    if (!(menge > 0)) return;
    const kg = vorlage.slice(0, 3);
    if (anbau && NICHT_IM_ANBAU.includes(schluessel)) return;
    teile.push({ schluessel: `haus:${schluessel}`, ...artVon(kg), name, menge: rund(menge), einheit: E[einheit] ?? einheit, vorlage, kg, ...(wahl ? { wahl } : {}), ...(davor?.length ? { davor } : {}) });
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
  const gattung = gattungVon(a.nutzung), wohnen = gattung === 'wohnen', halle = gattung === 'halle';
  const mehrereWohnungen = wohnen && (einheiten > 1 || sanierteFlaechen(a).length > 1);   // Wohnungseingangstüren, Unterverteilung je Wohnung
  const traufe = traufhoehe(s.geschosse, Number(a.geschosszahl) || null) ?? 0;   // ein ausgebautes Dach liegt über der Traufe

  // ---------- Vorlagen der geschätzten Bauteile ----------
  const tragwerk = v('tragwerk', 'massiv'), fass = v('fassade', 'putz'), rahmen = v('fenster', a.denkmal === true ? 'holz' : 'kunststoff');   // Denkmal: Holzfenster ab Werk
  const dachform = v('dachform', halle ? 'flach' : 'sattel'), deckung = v('dachdeckung', halle ? 'kunststoff' : ''), innen = v('innenausbau', 'putz');
  angenommen('tragwerk', 'Tragwerk offen – gerechnet als Massivbau (Mauerwerk)');
  angenommen('fassade', 'Fassade offen – gerechnet als Putzfassade');
  angenommen('fenster', a.denkmal === true ? 'Fensterrahmen offen – Denkmal, gerechnet mit Holz' : 'Fensterrahmen offen – gerechnet mit Kunststoff');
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
    // Halle (Prüfung 21.12.2026): Sandwichhülle, Hallendach, Industrie-Bodenplatte, Alu-Fenster – statt der Wohnhaus-Bauteile
    const ch = !halle ? c : b.art === 'aussenwand' && !b.name.startsWith('Kellerwand') ? (a.fassade ? c : '332.04') : b.art === 'dach' ? (tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? '361.09' : '361.08')
      : b.art === 'bodenplatte' ? '322.07' : b.art === 'fenster' ? (a.fenster ? c : '334.04') : c;
    if (ch) vorlagen[b.schluessel] = ch;
    if (auf && (b.art === 'bodenplatte' || b.art === 'fundament')) { delete vorlagen[b.schluessel]; bestand.push(b.schluessel); }   // die Decke des Bestands
  }

  // ---------- Bestand (Entscheidungen 21.12.2026): die Hülle bleibt (ohne Kosten); nach der Bauteiltabelle wird erneuert (mit Rückbau des Alten),
  // kommt neu dazu (ohne Rückbau) oder fällt ersatzlos weg – auf der sanierten Fläche. Baustelleneinrichtung als Zuschlag in der Kostenberechnung. ----------
  if (!neubauVon(a) && !anbau) {
    const ersetzt = erneuertVon(a), dazuNeu = mengeVon(a.bereiche_neu), weg = mengeVon(a.bereiche_rueckbau);
    const neu = new Set([...ersetzt, ...dazuNeu]), kern = massnahmenVon(a).includes('kernsanierung'), dg = massnahmenVon(a).includes('dachausbau');
    const fl = sanierteFlaechen(a), F = fl.length ? fl.reduce((x, y) => x + y, 0) : nutz, anteil = Math.min(1, F / Math.max(1, nutz)), Fbgf = F / 0.8;
    const we = fl.length || einheiten, gOben = Math.max(1, s.geschosse.filter((x) => x.ebene >= 0).length);
    // Hülle: nur Fenster bekommen ihre Vorlage, wenn sie erneuert werden; alles andere ist Bestand
    for (const b of s.bauteile) if (!(b.art === 'fenster' && neu.has('fenster'))) { delete vorlagen[b.schluessel]; bestand.push(b.schluessel); }
    if (a.denkmal === true) for (const b of s.bauteile) if (b.art === 'fenster' && vorlagen[b.schluessel]) zuschlag[b.schluessel] = DENKMAL_ZUSCHLAG;
    const bk = neu.has('keller') ? String(a.bestandskeller ?? '') : '';   // die Frage gibt es nur, wenn der Keller erneuert wird
    const kw = kellerwand || (keller ? umfang * 2.5 : 0);
    if (['aussen', 'beides', 'ausbau'].includes(bk)) dazu('kellerabdichtung', 'Kellerwand nachträglich abdichten', '331.18', kw, 'm2');
    if (['innen', 'beides', 'ausbau'].includes(bk)) dazu('kellersanierputz', 'Kellerwand innen Sanierputz', '336.06', kw, 'm2');
    if (bk === 'ausbau') dazu('kellerboden', 'Kellerboden nachträglich abdichten', '325.06', gr, 'm2');
    // im Nichtwohnbau WC-Anlagen statt Bäder (wie beim Neubau)
    const sanB = objektSanitaer(gattung, F);
    const baederB = !wohnen ? 0 : Number(a.baeder) > 0 ? Number(a.baeder) : we;
    const wcB = !wohnen ? 0 : a.wc != null && a.wc !== '' ? Number(a.wc) || 0 : 0;
    const nassB = wohnen ? baederB * 7 + wcB * 2.5 : sanB.flaeche, raeumeB = wohnen ? Math.max(3 * we, Math.round(F / 16)) : Math.max(4, Math.round(F / 25));
    const dach = summe('dach');
    // Rückbau: was erneuert wird (das Alte muss raus) und was ersatzlos wegfällt – „neu“ kommt ohne Rückbau dazu
    const raus = new Set([...ersetzt, ...weg]);
    let schutt = 0;
    if (kern) { dazu('entkernung', 'Entkernung', '394.04', Fbgf, 'm2'); schutt += Fbgf * 0.25; }
    else {
      const boden = raus.has('boeden') ? F : raus.has('baeder') ? nassB : 0;   // Badsanierung: der Boden im Bad kommt mit raus
      if (boden) { dazu('rueckbau_boden', raus.has('boeden') ? 'Rückbau Bodenaufbau' : 'Rückbau Bodenaufbau Bad und WC', '394.03', boden, 'm2'); schutt += boden * 0.08; }
      const tga = raus.has('elektro') || raus.has('heizung') ? Fbgf : raus.has('baeder') ? nassB / 0.8 : 0;
      if (tga) { dazu('rueckbau_tga', raus.has('elektro') || raus.has('heizung') ? 'Rückbau Haustechnik' : 'Rückbau Sanitär Bad und WC', '394.08', tga, 'm2'); schutt += tga * 0.02; }
      if (raus.has('rohbau')) { const m = summe('innenwand', true) * 0.15 * anteil; dazu('abbruch_waende', 'Abbruch Wände (Umbau)', '394.01', m, 'm2'); schutt += m * 0.2; }
    }
    if (raus.has('dach') && dach) { dazu('rueckbau_dach', 'Rückbau Dachaufbau', '394.06', dach, 'm2'); schutt += dach * 0.15; }
    if (raus.has('fassade') && fass === 'wdvs') { dazu('rueckbau_wdvs', 'Rückbau WDVS', '394.07', wandOben, 'm2'); schutt += wandOben * 0.1; }
    if (neu.has('schadstoffe')) { dazu('schadstoffe', 'Schadstoffsanierung (Annahme 10 % der Fläche)', '394.05', F * 0.1, 'm2'); annahmen.push('Schadstoffe: gerechnet mit 10 % der sanierten Fläche – genauer erst nach Gutachten'); }
    if (raus.has('fenster')) schutt += fenster * 0.05;
    if (schutt) dazu('entsorgung', 'Abbruchabfälle entsorgen', '396.02', schutt, 'm3');
    // Rohbau im Umbau: neue nichttragende Wände und Durchbrüche
    if (neu.has('rohbau')) { dazu('montagewand', 'Neue Wände (Trockenbau im Bestand)', '342.13', summe('innenwand', true) * 0.15 * anteil, 'm2'); dazu('durchbruch', 'Durchbrüche im Bestand', '394.09', Math.max(1, we), 'st'); }
    // Dach, Fassade
    if (neu.has('dach') && dach) {
      const zd = (k: string, n: string, c: string) => { dazu(k, n, c, dach, 'm2'); if (a.denkmal === true) zuschlag[`haus:${k}`] = DENKMAL_ZUSCHLAG; };
      if (dachform === 'flach') zd('dachabdichtung', 'Flachdach: Dämmung und Abdichtung', deckung === 'gruen' ? '363.13' : deckung === 'kunststoff' ? '363.10' : '363.09');
      else { zd('dachdeckung', 'Dachdeckung', deckung === 'schiefer' || a.denkmal === true ? '363.02' : deckung === 'metall' ? '363.03' : '363.01'); zd('dachdaemmung', 'Dachdämmung zwischen den Sparren', '363.04'); }
    }
    if (neu.has('fassade')) { dazu('wdvs', 'Wärmedämmverbundsystem', '335.01', wandOben, 'm2'); if (a.denkmal === true) zuschlag['haus:wdvs'] = DENKMAL_ZUSCHLAG; }
    // Dachgeschossausbau (Entscheidung 21.12.2026): Dämmung, Bekleidung der Schrägen, Dachfenster, Trockenbauwände – Ausbau darunter wie gewählt
    if (dg && dach) {
      if (!neu.has('dach')) dazu('dachdaemmung', 'Dachdämmung zwischen den Sparren', '363.04', dach, 'm2');
      dazu('dachschraege', 'Dachschräge innen bekleiden', '364.01', Math.min(dach, F) * 0.8, 'm2');
      dazu('dachfenster', 'Dachflächenfenster', '362.01', Number(a.dachfenster) > 0 ? Number(a.dachfenster) : Math.max(2, Math.round(F / 15)), 'st');
      dazu('dg_waende', 'Trennwände Trockenbau im Dachgeschoss', '342.01', F * 0.8, 'm2');
      angenommen('dachfenster', `Dachflächenfenster offen – gerechnet mit ${Math.max(2, Math.round(F / 15))}`);
    }
    // Ausbau auf der sanierten Fläche
    const belag = v('bodenbelag', 'parkett'), innen2 = v('innenausbau', dg ? 'trockenbau' : 'putz');
    if (neu.has('boeden')) {
      // im Bestand (Entscheidung 21.12.2026): Parkett verklebt statt schwimmend, darunter Höhenausgleich der alten Rohdecke (Trockenschüttung bis 60 mm, Bestand);
      // im Dachgeschoss Trockenestrich auf der Holzbalkendecke
      if (dg) dazu('boeden', 'Böden: Trockenestrich und Belag', '353.07', F - (neu.has('baeder') ? nassB : 0), 'm2', { Belag: belag === 'fliesen' ? /Feinsteinzeug/ : belag === 'vinyl' ? /Vinyl/ : /parkett/i });
      else dazu('boeden', 'Böden: Estrich und Belag', belag === 'fliesen' ? '353.01' : belag === 'vinyl' ? '353.03' : belag === 'teppich' ? '353.04' : '353.02', F - (neu.has('baeder') ? nassB : 0), 'm2',
        { Parkett: /verklebt, Material ≤ 45/ }, [AUSGLEICH_BESTAND]);
    }
    if (neu.has('baeder')) dazu('nassboden', 'Böden in Bad und WC', '353.09', nassB, 'm2');   // der Boden im Bad gehört zum Bad (Prüfung 21.12.2026)
    if (neu.has('waende')) {
      dazu(innen2 === 'trockenbau' ? 'wandanstrich' : 'wandputz', innen2 === 'trockenbau' ? 'Innenwände: Spachtel und Anstrich' : 'Innenwände: Putz und Anstrich', innen2 === 'trockenbau' ? '345.03' : '345.01', summe('innenwand', true) * 2 * anteil - (neu.has('baeder') ? baederB * 20 : 0), 'm2');
      if (!dg) dazu('aussenwandinnen', 'Außenwände: Putz und Anstrich innen', innen2 === 'trockenbau' ? '336.02' : '336.01', wandOben * 0.9 * anteil, 'm2');
      dazu('deckenputz', 'Decken: Putz und Anstrich', innen2 === 'trockenbau' ? '354.02' : '354.01', dg ? F * 0.3 : F, 'm2');
    }
    if (neu.has('baeder') && !wohnen) {
      dazu('fliesen', 'Wandfliesen Sanitärräume', '345.02', sanB.fliesen, 'm2');
      dazu('wc_anlagen', 'WC wandhängend', '412.05', sanB.wc, 'st'); dazu('waschtische', 'Waschtische', '412.07', sanB.waschtische, 'st');
      dazu('urinale', 'Urinale', '412.12', sanB.urinale, 'st'); dazu('duschen', 'Duschen', '412.09', sanB.duschen, 'st');
      if (!neu.has('lueftung')) dazu('lueftung', 'Abluft WC', '431.03', sanB.wc, 'st');
    } else if (neu.has('baeder')) {
      dazu('fliesen', 'Wandfliesen Bad und WC', '345.02', baederB * 20 + wcB * 6, 'm2');
      dazu('bad', a.badausstattung === 'barrierefrei' ? 'Bad barrierefrei / gehoben (Sanitär komplett)' : 'Bad (Sanitär komplett)', a.badausstattung === 'barrierefrei' ? '412.17' : '412.15', baederB, 'st');
      dazu('wc', 'Gäste-WC (Sanitär komplett)', '412.16', wcB, 'st');
      dazu('badheizkoerper', 'Badheizkörper', '423.02', baederB, 'st');
      if (!neu.has('lueftung')) dazu('lueftung', 'Abluft Bad und WC', '431.03', baederB + wcB, 'st');
    }
    if (neu.has('kuechen')) dazu('kueche', 'Küchenanschluss', '412.13', we, 'st');
    if (neu.has('tueren')) {
      dazu('innentueren', 'Innentüren', '344.01', raeumeB - baederB - wcB, 'st'); dazu('badtueren', 'Türen Bad und WC', '344.02', baederB + wcB, 'st');
      if (mehrereWohnungen) dazu('wohnungstuer', 'Wohnungseingangstüren', '344.05', we, 'st');
    }
    if (neu.has('heizung')) {
      const heizung = v('heizung', 'bleibt');
      const erzeuger = ({ wp_luft: '421.01', wp_sole: '421.03', gas: '421.04', fernwaerme: '421.07', pellet: '421.06' } as Record<string, string>)[heizung];
      if (erzeuger) dazu('waermeerzeuger', 'Wärmeerzeuger', erzeuger, 1, 'st');
      dazu('waermeverteilung', 'Wärmeverteilung', '422.03', F, 'm2');
      if (v('waermeverteilung', 'heizkoerper') === 'fbh') dazu('heizflaechen', 'Fußbodenheizung', '423.04', F, 'm2'); else dazu('heizflaechen', 'Heizkörper', '423.01', raeumeB, 'st');
    }
    if (neu.has('elektro')) {
      const elektro = v('elektro', 'mittel');
      if (wohnen) dazu('elektro', 'Elektroinstallation', '444.01', F, 'm2', { Ausstattung: elektro === 'einfach' ? /Stufe 1/ : elektro === 'mittel' ? /Stufe 2 rw/ : /Stufe 3 rw/ });
      else dazu('elektro', halle ? 'Elektroinstallation Halle' : 'Elektroinstallation Objekt', halle ? '444.05' : '444.04', F, 'm2');
      if (wohnen && elektro !== 'einfach') dazu('beleuchtung', 'Beleuchtung', '445.07', F, 'm2', { Leuchten: elektro === 'mittel' ? /Standard/ : /Komfort/ });
      else if (!wohnen) dazu('beleuchtung', halle ? 'Hallenbeleuchtung' : 'Beleuchtung Objekt', halle ? '445.03' : '445.02', F, 'm2');
      dazu('rauchmelder', 'Rauchwarnmelder', '456.01', raeumeB, 'st');
      if (elektro !== 'einfach') dazu('netzwerk', 'Datendosen', '457.01', raeumeB, 'st');
      if (mehrereWohnungen) dazu('unterverteilung', 'Unterverteilung je Wohnung', '444.07', we, 'st');
    }
    if (neu.has('lueftung')) {
      const l = v('lueftung', 'dezentral');
      if (l === 'zentral') dazu('lueftung', 'Lüftung zentral mit Wärmerückgewinnung', '431.01', we, 'st');
      else if (l === 'dezentral') dazu('lueftung', 'Dezentrale Lüfter mit Wärmerückgewinnung', '431.02', Math.ceil(raeumeB / 2), 'st');
      else dazu('lueftung', 'Abluft Bad und WC', '431.03', baederB + wcB, 'st');
    }
    if (neu.has('barrierefrei') && a.aufzug === true) dazu('aufzug', 'Personenaufzug', ersetzt.has('barrierefrei') ? '461.03' : '461.01', 1, 'st');
    if (neu.has('brandschutz')) { dazu('brandschutztueren', 'Feuer- und Rauchschutztüren', '344.06', gOben, 'st'); dazu('sicherheitsleuchten', 'Sicherheitsleuchten', '445.05', gOben * 2, 'st'); }
    // Tiefgarage (21.12.2026): erneuern = Boden neu beschichten, je Stellplatz rund 25 m² mit Fahrgasse (ohne Stellplätze keine Menge)
    if (ersetzt.has('tiefgarage')) dazu('tg_beschichtung', 'Tiefgarage: Bodenbeschichtung (Nutzestrich/Beschichtung)', '353.06', Math.max(0, Number(a.tg_stellplaetze) || 0) * 25, 'm2');
    if (neu.has('aussenanlagen')) teile.push({ schluessel: 'haus:aussenanlagen', art: 'sonstiges', lage: 'aussen', name: 'Außenanlagen (Betrag von Hand)', menge: 1, einheit: 'psch', vorlage: '', kg: '500' });
    // Baustelle: Reinigung für die sanierte Fläche (Einrichtung als Zuschlag in der Kostenberechnung); Gerüst für Fassade und Dach immer,
    // für Fenster erst ab dem 1. OG – bei einzelnen Wohnungen nur ihr Anteil (Entscheidung 21.12.2026)
    if (neu.has('fassade') || neu.has('dach') || raus.has('fassade')) dazu('geruest', 'Fassadengerüst', traufe > 8 ? '392.01' : '392.02', fassade * 1.15, 'm2');
    else if (neu.has('fenster') && gOben > 1) dazu('geruest', 'Fassadengerüst (Fenster ab 1. OG)', traufe > 8 ? '392.01' : '392.02', fassade * 1.15 * anteil * (gOben - 1) / gOben, 'm2');
    dazu('reinigung', 'Baureinigung', '397.03', Fbgf, 'm2');
    if (kern && !ersetzt.has('heizung') && !ersetzt.has('fenster')) annahmen.push('Kernsanierung: Heizung, Fenster und Dach sind nicht dabei – in der Tabelle auf „erneuern“ stellen, wenn sie dazugehören');
    return { vorlagen, teile, annahmen, bestand, zuschlag };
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

  // ---------- Baugrube und Gründung (nicht bei einer Aufstockung) ----------
  if (!auf) {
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
  }

  // ---------- Fassade, Öffnungen ----------
  if (!plan && fass === 'wdvs' && !['331.01', '331.04'].includes(wandVorlage)) dazu('wdvs', 'Wärmedämmverbundsystem', '335.01', wandOben, 'm2');
  if (!plan?.tueren && wohnen) dazu('haustuer', 'Haustür', '334.10', einheiten > 2 ? 1 : einheiten, 'st');
  else if (!plan?.tueren) { dazu('haustuer', 'Eingangsanlage', '334.12', 1, 'st'); dazu('nebentuer', 'Nebeneingangs- und Fluchttüren', '334.11', Math.max(1, Math.round(gr / 400)), 'st'); }
  if (halle) { dazu('tore', 'Sektional- bzw. Industrietore', '334.13', Number(a.tore) > 0 ? Number(a.tore) : Math.max(1, Math.round(gr / 600)), 'st'); angenommen('tore', `Tore offen – gerechnet mit ${Math.max(1, Math.round(gr / 600))}`); }
  // Weitere Fragen (20.12.2026) – jede nur, wenn sie nach den früheren Antworten noch gilt (Hierarchie im Beipackzettel)
  if (keller) dazu('kellerfenster', a.kellernutzung === 'wohn' ? 'Kellerfenster mit Lichtschacht' : 'Kellerfenster', '334.14', Math.max(2, Math.round(gr / 25)), 'st');
  if (keller && a.kellernutzung !== 'wohn') dazu('kellerdecke', 'Kellerdeckendämmung', '354.07', gr, 'm2');
  if (a.dach_oben === 'ausgebaut' && Number(a.dachfenster) > 0) dazu('dachfenster', 'Dachflächenfenster', '362.01', Number(a.dachfenster), 'st');
  if (a.balkon === 'terrasse' || a.balkon === 'beides') dazu('terrassentuer', 'Terrassentür', '334.08', 1, 'st');
  if (a.balkon === 'balkon' || a.balkon === 'beides') { dazu('balkon', 'Balkone', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? '359.04' : '359.03', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? einheiten : einheiten * 6, tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? 'st' : 'm2'); dazu('balkontuer', 'Balkontüren', '334.08', einheiten, 'st'); }
  if (a.garage === 'carport') dazu('carport', 'Carport', '371.02', 1, 'st');
  if (a.garage === 'garage' || a.garage === 'doppel') dazu('garage', a.garage === 'doppel' ? 'Doppelgarage (Fertiggarage)' : 'Fertiggarage', '371.01', a.garage === 'doppel' ? 2 : 1, 'st');
  const sonneAbWerk = halle || gattung === 'tier' ? 'keiner' : gattung === 'objekt' ? 'raffstore' : 'rollladen';
  if (sonneAbWerk !== 'keiner') angenommen('sonnenschutz', `Sonnenschutz offen – gerechnet mit ${sonneAbWerk === 'raffstore' ? 'Raffstores' : 'Rollläden'}`);
  const sonne = v('sonnenschutz', sonneAbWerk);
  if (sonne !== 'keiner') dazu('sonnenschutz', sonne === 'raffstore' ? 'Raffstores' : 'Rollläden', '338.12', fenster, 'm2', { Sonnenschutz: sonne === 'raffstore' ? /raff/i : /rollladen/i });

  // ---------- Räume (geschätztes Raumbuch: Anteile der Wohnfläche) – Nichtwohngebäude nach ihrer Gattung ----------
  const sanitaer = objektSanitaer(gattung, nutz);
  const raeume = wohnen ? Math.max(3 * einheiten, Math.round(nutz / 16)) : Math.max(4, Math.round(nutz / (halle ? 150 : 25)));
  const baeder = !wohnen ? 0 : Number(a.baeder) > 0 ? Number(a.baeder) : einheiten;
  const wc = !wohnen ? 0 : a.wc != null && a.wc !== '' ? Number(a.wc) || 0 : nutz / einheiten >= 120 ? einheiten : 0;
  const fbh = v('waermeverteilung', wohnen ? 'fbh' : 'heizkoerper') === 'fbh';
  if (wohnen) {
    angenommen('baeder', `Anzahl der Bäder offen – gerechnet mit ${einheiten}`);
    angenommen('wc', `Gäste-WC offen – gerechnet mit ${wc}`);
    const nass = baeder * 7 + wc * 2.5;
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
    if (!plan?.raeume) dazu('aussenwandinnen', 'Außenwände: Putz und Anstrich innen', innen === 'trockenbau' ? '336.02' : '336.01', wandOben * 0.9, 'm2');
    if (!plan?.raeume) dazu('fliesen', 'Wandfliesen Bad und WC', '345.02', baeder * 20 + wc * 6, 'm2');
    if (!plan?.raeume) dazu('deckenputz', 'Decken: Putz und Anstrich', innen === 'trockenbau' ? '354.02' : '354.01', nutz, 'm2');
    if (!plan?.tueren) dazu('innentueren', 'Innentüren', '344.01', raeume - baeder - wc, 'st');
    if (!plan?.tueren) dazu('badtueren', 'Türen Bad und WC', '344.02', baeder + wc, 'st');
    if (!plan?.tueren && mehrereWohnungen) dazu('wohnungstuer', 'Wohnungseingangstüren', '344.05', einheiten, 'st');   // MFH (Prüfung 21.12.2026)
  } else if (!plan?.raeume) {
    // Objekt, Halle, Tierhaltung: Böden nach Nutzung, WC-Anlagen statt Bäder, Objekttüren; die Halle nur im Sozialtrakt (Annahme 10 % der Fläche)
    const innenF = halle ? nutz * 0.1 : nutz, belagAbWerk = gattung === 'tier' ? 'fliesen' : a.nutzung === 'buero' ? 'teppich' : a.nutzung === 'handel' ? 'fliesen' : 'vinyl';
    if (halle) annahmen.push('Halle: Ausbau (Böden, Wände, Türen) nur für einen Sozial- und Bürotrakt von 10 % der Fläche gerechnet');
    const belag = v('bodenbelag', belagAbWerk);
    dazu('boeden', 'Böden: Estrich und Belag', belag === 'fliesen' ? '353.01' : belag === 'teppich' ? '353.04' : belag === 'parkett' || belag === 'massivparkett' ? '353.02' : '353.03', innenF - sanitaer.flaeche, 'm2');
    dazu('nassboden', 'Böden in Sanitärräumen', '353.09', sanitaer.flaeche, 'm2');
    const iw = summe('innenwand', true) * (halle ? 0.1 : 1);
    dazu(innen === 'trockenbau' ? 'wandanstrich' : 'wandputz', innen === 'trockenbau' ? 'Innenwände: Spachtel und Anstrich' : 'Innenwände: Putz und Anstrich', innen === 'trockenbau' ? '345.03' : '345.01', iw * 2 * (gattung === 'tier' ? 0.5 : 1) - sanitaer.fliesen, 'm2');
    // Tierhaltung: Wände bis 1,50 m gefliest (robust, abwaschbar)
    dazu('fliesen', gattung === 'tier' ? 'Wandfliesen (Sanitär und Tierräume bis 1,50 m)' : 'Wandfliesen Sanitärräume', '345.02', sanitaer.fliesen + (gattung === 'tier' ? iw * 2 * 0.5 : 0), 'm2');
    if (!halle) dazu('aussenwandinnen', 'Außenwände: Putz und Anstrich innen', innen === 'trockenbau' ? '336.02' : '336.01', wandOben * 0.9, 'm2');
    dazu('deckenputz', a.nutzung === 'buero' || a.nutzung === 'bildung' ? 'Akustikdecken' : 'Decken: Putz und Anstrich', a.nutzung === 'buero' || a.nutzung === 'bildung' ? '354.04' : '354.01', innenF, 'm2');
    if (!plan?.tueren) dazu('innentueren', 'Innentüren (Objekt)', '344.03', raeume, 'st');
  }
  // ---------- Treppen ----------
  const laeufe = auf ? s.geschosse.length : s.geschosse.length - 1;   // Aufstockung: auch der Lauf vom Bestand hinauf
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
  if (!auf) dazu('grundleitung', 'Grundleitungen', '411.01', umfang * 0.6, 'm');
  dazu('fallleitung', 'Fall- und Sammelleitungen', '411.02', (wohnen ? baeder + wc + einheiten : sanitaer.wc + sanitaer.duschen) * Math.max(3, traufe), 'm');
  dazu('wasseranschluss', 'Hauswasseranschluss', '412.02', 1, 'st');
  dazu('bad', a.badausstattung === 'barrierefrei' ? 'Bad barrierefrei / gehoben (Sanitär komplett)' : 'Bad (Sanitär komplett)', a.badausstattung === 'barrierefrei' ? '412.17' : '412.15', baeder, 'st');
  dazu('wc', 'Gäste-WC (Sanitär komplett)', '412.16', wc, 'st');
  dazu('kueche', wohnen ? 'Küchenanschluss' : 'Teeküche', '412.13', wohnen ? einheiten : Math.max(1, s.geschosse.filter((g) => g.ebene >= 0).length), 'st');
  // Nichtwohngebäude: WC-Anlagen statt Bäder (Prüfung 21.12.2026)
  dazu('wc_anlagen', 'WC wandhängend', '412.05', sanitaer.wc, 'st');
  dazu('waschtische', 'Waschtische', '412.07', sanitaer.waschtische, 'st');
  dazu('urinale', 'Urinale', '412.12', sanitaer.urinale, 'st');
  dazu('duschen', 'Duschen', '412.09', sanitaer.duschen, 'st');
  if (gattung === 'tier') dazu('zapfstellen', 'Zapfstellen zum Reinigen der Tierräume', '412.14', Math.max(2, Math.round(raeume / 3)), 'st');
  angenommen('heizung', 'Wärmeerzeuger offen – gerechnet mit Luft-Wasser-Wärmepumpe');
  const heizung = v('heizung', 'wp_luft');
  const erzeuger = ({ wp_luft: '421.01', wp_sole: '421.03', gas: '421.04', fernwaerme: '421.07', pellet: '421.06' } as Record<string, string>)[heizung];
  if (erzeuger) dazu('waermeerzeuger', 'Wärmeerzeuger', erzeuger, 1, 'st');
  if (heizung === 'gas' || heizung === 'pellet' || a.kamin === 'ja') dazu('schornstein', a.kamin === 'ja' && heizung !== 'gas' && heizung !== 'pellet' ? 'Schornstein für den Kaminofen' : 'Abgasanlage', '429.01', traufe + 2, 'm');
  if (halle) {
    // Halle: Deckenstrahlplatten bzw. Hallenheizung, Verteilung wie in einer Zentrale; der Sozialtrakt mit Heizkörpern
    dazu('waermeverteilung', 'Heizungsleitungen Halle', '422.02', gr / 10, 'm');
    dazu('heizflaechen', 'Deckenstrahlplatten Halle', '423.07', gr / 8, 'm');
    dazu('heizkoerper_sozial', 'Heizkörper Sozialtrakt', '423.01', Math.max(2, Math.round(nutz * 0.1 / 15)), 'st');
  } else {
    dazu('waermeverteilung', 'Wärmeverteilung', '422.03', nutz, 'm2');
    if (fbh) dazu('heizflaechen', 'Fußbodenheizung', '423.03', nutz, 'm2');
    else dazu('heizflaechen', 'Heizkörper', '423.01', raeume, 'st');
  }
  dazu('badheizkoerper', 'Badheizkörper', '423.02', baeder, 'st');
  const lueftung = v('lueftung', gattung === 'objekt' ? 'zentral' : 'fenster');
  if (lueftung === 'zentral' && !wohnen) {
    // Objektbau: RLT-Zentralgerät, Luftleitungen, Durchlässe (Prüfung 21.12.2026)
    dazu('lueftung', 'RLT-Zentralgerät', '431.05', Math.max(1, Math.ceil(nutz / 2500)), 'st');
    dazu('luftleitung', 'Luftleitungen', '431.06', nutz * 0.4, 'm');
    dazu('luftauslass', 'Luftdurchlässe', '431.09', Math.ceil(nutz / 15), 'st');
  } else if (lueftung === 'zentral') dazu('lueftung', 'Lüftung zentral mit Wärmerückgewinnung', '431.01', einheiten, 'st');
  else if (lueftung === 'dezentral') dazu('lueftung', 'Dezentrale Lüfter', '431.02', Math.ceil(raeume / 2), 'st');
  else if (!halle) dazu('lueftung', wohnen ? 'Abluft Bad und WC' : 'Abluft WC', '431.03', wohnen ? baeder + wc : sanitaer.wc, 'st');
  if (a.pv === 'pv' || a.pv === 'pv_speicher') dazu('pv', 'Photovoltaik', '442.01', 1, 'st');
  if (a.pv === 'pv_speicher') dazu('speicher', 'Batteriespeicher', '442.02', 1, 'st');
  angenommen('elektro', 'Elektro-Ausstattung offen – gerechnet mit mittlerer Ausstattung');
  const elektro = v('elektro', 'mittel');
  if (wohnen) dazu('elektro', 'Elektroinstallation', tragwerk === 'holzrahmen' || tragwerk === 'brettsperrholz' ? '444.02' : '444.01', nutz, 'm2',
    { Ausstattung: elektro === 'einfach' ? /Stufe 1/ : elektro === 'mittel' ? /Stufe 2 rw/ : /Stufe 3 rw/ });
  else dazu('elektro', halle ? 'Elektroinstallation Halle' : 'Elektroinstallation Objekt', halle ? '444.05' : '444.04', nutz, 'm2');
  dazu('zaehler', 'Zählerschrank und Hausanschluss', '444.06', 1, 'st');
  if (mehrereWohnungen) dazu('unterverteilung', 'Unterverteilung je Wohnung', '444.07', einheiten, 'st');
  if (a.aufzug === true) dazu('aufzug', 'Personenaufzug', '461.01', 1, 'st');   // nur auf Nachfrage (Entscheidung 21.12.2026)
  dazu('ueberspannung', 'Überspannungsschutz', '446.03', 1, 'st');
  if (wohnen && elektro !== 'einfach') dazu('beleuchtung', 'Beleuchtung', '445.07', nutz, 'm2', { Leuchten: elektro === 'mittel' ? /Standard/ : /Komfort/ });
  else if (!wohnen) dazu('beleuchtung', halle ? 'Hallenbeleuchtung' : 'Beleuchtung Objekt', halle ? '445.03' : '445.02', nutz, 'm2');
  dazu('klingel', 'Türsprechanlage', '452.01', wohnen ? einheiten : 1, 'st');
  if (wohnen) dazu('rauchmelder', 'Rauchwarnmelder', '456.01', raeume, 'st');
  else {
    // Brandmeldeanlage und Sicherheitsbeleuchtung statt Rauchwarnmeldern (Halle, Kita/Schule, Pflege immer; Büro und Handel ab 1.000 m²)
    if (halle || a.nutzung === 'bildung' || a.nutzung === 'gesundheit' || nutz >= 1000) { dazu('bma', 'Brandmelder', '456.02', Math.ceil(nutz / (halle ? 80 : 60)), 'st'); dazu('bmz', 'Brandmelderzentrale', '456.06', 1, 'st'); }
    else dazu('rauchmelder', 'Rauchwarnmelder', '456.01', raeume, 'st');
    dazu('sicherheitsleuchten', 'Sicherheitsleuchten', '445.05', Math.ceil(nutz / (halle ? 100 : 60)), 'st');
    if (halle) dazu('blitzschutz', 'Blitzschutzanlage', '446.02', summe('dach'), 'm2');
  }
  if (elektro !== 'einfach' || !wohnen) dazu('netzwerk', 'Datendosen', '457.01', halle ? Math.max(4, Math.round(nutz * 0.1 / 10)) : wohnen ? raeume : Math.ceil(nutz / 10), 'st');
  if (elektro === 'smarthome') dazu('knx', 'Raumautomation (Smart Home)', '481.01', raeume, 'st');
  // Außerhalb des Bauwerks, nur auf Wunsch: Außenanlagen (KG 500) und öffentliche Erschließung (KG 220) – dafür hat der Baukasten keine
  // Vorlagen, die Zeile steht ohne Preis da und bekommt ihren Betrag von Hand
  if (a.aussenanlagen === 'ja') teile.push({ schluessel: 'haus:aussenanlagen', art: 'sonstiges', lage: 'aussen', name: 'Außenanlagen (Betrag von Hand)', menge: 1, einheit: 'psch', vorlage: '', kg: '500' });
  if (a.erschliessung === 'ja') teile.push({ schluessel: 'haus:erschliessung', art: 'sonstiges', lage: 'aussen', name: 'Öffentliche Erschließung (Betrag von Hand)', menge: 1, einheit: 'psch', vorlage: '', kg: '220' });
  if (auf) {
    dazu('abbruch_dach', 'Abbruch des alten Dachs', '394.06', gr, 'm2');
    dazu('deckenoeffnung', 'Deckenöffnung für die Treppe', '352.01', 1, 'st');
    dazu('entsorgung', 'Abbruchabfälle entsorgen', '396.02', gr * 0.15, 'm3');
  } else if (anbau) {
    const g = Math.max(1, s.geschosse.filter((x) => x.ebene >= 0).length);
    dazu('durchbruch', 'Anschluss an den Bestand: Durchbruch', '394.09', g, 'st');
    dazu('abbruch_anschluss', 'Anschluss an den Bestand: Außenwand anteilig abbrechen', '394.01', Math.sqrt(gr / 1.5) * 2.75 * g * 0.3, 'm2');
  }
  return { vorlagen, teile, annahmen, bestand, zuschlag };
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

/** Das ganze Vorhaben (21.12.2026): Haus oder Bestand mit den Hausregeln, dazu ein Anbau als eigener kleiner Neubau und – wenn so gewählt –
 *  die Kosten je sanierter Wohnung getrennt (je Wohnung eigene Zeilen „Wohnung 2 (68 m²): …“; was das ganze Haus betrifft, einmal).
 *  Die Bauteile der Hülle des Bestands bleiben ohne Kosten (h.bestand). */
const FUERS_HAUS = ['kellerabdichtung', 'kellersanierputz', 'kellerboden', 'rueckbau_dach', 'dachabdichtung', 'dachdeckung', 'dachdaemmung', 'wdvs', 'rueckbau_wdvs', 'geruest', 'waermeerzeuger',
  'aufzug', 'brandschutztueren', 'sicherheitsleuchten', 'aussenanlagen'];
const AUSSEN = ['dach', 'fassade', 'fenster', 'keller', 'barrierefrei', 'brandschutz', 'aussenanlagen'];
export function hausGesamt(s: Schaetzung, a: Werte, plan?: PlanDeckt): { s: Schaetzung; h: Hausregeln } {
  const fl = sanierteFlaechen(a);
  let h: Hausregeln;
  if (!neubauVon(a) && a.je_wohnung === true && fl.length > 1) {
    // fürs Haus die äußeren Gruppen, je Wohnung die inneren – für alle drei Spalten der Tabelle (erneuern, neu, Rückbau)
    const teilen = (m: Iterable<string>, aussen: boolean) => [...m].filter((x) => AUSSEN.includes(x) === aussen).join(',');
    const spalten = (aussen: boolean) => ({ bereiche: teilen(erneuertVon(a), aussen) || 'nichts', bereiche_neu: teilen(mengeVon(a.bereiche_neu), aussen), bereiche_rueckbau: teilen(mengeVon(a.bereiche_rueckbau), aussen) });
    const haus = hausregeln(s, { ...a, ...spalten(true) }, plan);
    const je = fl.flatMap((f, i) => hausregeln(s, { ...a, ...spalten(false), bestandskeller: '', saniert_flaechen: String(f), einheiten: 1,
      baeder: Number(a.baeder) > 0 ? Math.max(1, Math.round(Number(a.baeder) / fl.length)) : '', wc: Number(a.wc) > 0 ? Math.round(Number(a.wc) / fl.length) : a.wc ?? '' }, plan).teile
      .filter((t) => !FUERS_HAUS.includes(t.schluessel.slice(5)))
      .map((t) => ({ ...t, schluessel: `haus:w${i + 1}:${t.schluessel.slice(5)}`, name: `Wohnung ${i + 1} (${String(f).replace('.', ',')} m²): ${t.name}` })));
    h = { ...haus, teile: [...haus.teile.filter((t) => FUERS_HAUS.includes(t.schluessel.slice(5)) || t.schluessel === 'haus:entsorgung'), ...je] };
  } else h = hausregeln(s, a, plan);
  // Anbau: eigener kleiner Neubau mit eigener Fläche, Geschossen, Keller und Dach – Bauweise wie das Gebäude
  const fa = Number(a.anbau_flaeche);
  if (String(a.massnahme ?? '').split(',').includes('anbau') && fa > 0) {
    const flach = (a.anbau_dachform || 'flach') === 'flach';
    const wa: Werte = { ...a, massnahme: 'neubau', wohnflaeche: fa, geschosszahl: Number(a.anbau_geschosse) || 1, keller: a.anbau_keller || 'ohne', kellernutzung: '',
      dachform: a.anbau_dachform || 'flach', dach_oben: flach ? 'nichts' : 'kalt', bgf: null, bri: null, einheiten: 1, baeder: 0, wc: 0, balkon: 'keine', garage: 'keine', dachfenster: null };
    const sa = schaetzen(wa);
    if (!('fehlt' in sa)) {
      const ha = hausregeln(sa, wa, plan, true), p = (k: string) => `anbau:${k}`;
      s = { ...s, bgf: s.bgf + sa.bgf, annahmen: s.annahmen,
        geschosse: [...s.geschosse, ...sa.geschosse.map((g) => ({ ...g, schluessel: p(g.schluessel), name: `Anbau – ${g.name}` }))],
        bauteile: [...s.bauteile, ...sa.bauteile.map((b) => ({ ...b, schluessel: p(b.schluessel), name: `Anbau: ${b.name}`, geschoss: b.geschoss ? p(b.geschoss) : null }))] };
      h = { ...h, vorlagen: { ...h.vorlagen, ...Object.fromEntries(Object.entries(ha.vorlagen).map(([k, v]) => [p(k), v])) },
        teile: [...h.teile, ...ha.teile.map((t) => ({ ...t, schluessel: `haus:anbau:${t.schluessel.slice(5)}`, name: `Anbau: ${t.name}` }))],
        annahmen: [...h.annahmen, ...ha.annahmen.map((x) => `Anbau: ${x}`)], zuschlag: h.zuschlag };
    }
  }
  // Aufstockung: eigener Teil wie der Anbau, Holz- oder Massivbau, auf dem Bestand
  const fu = Number(a.aufstockung_flaeche);
  if (String(a.massnahme ?? '').split(',').includes('aufstockung') && fu > 0) {
    const flach = (a.aufstockung_dachform || 'flach') === 'flach', bauweise = String(a.aufstockung_bauweise || 'holzrahmen');
    const wu: Werte = { ...a, massnahme: 'neubau', wohnflaeche: fu, geschosszahl: Number(a.aufstockung_geschosse) || 1, keller: 'ohne', kellernutzung: '', tragwerk: bauweise,
      fassade: bauweise === 'massiv' ? 'wdvs' : 'vhf', dachform: a.aufstockung_dachform || 'flach', dach_oben: flach ? 'nichts' : 'ausgebaut', bgf: null, bri: null,
      balkon: 'keine', garage: 'keine', dachfenster: null };
    const su = schaetzen(wu);
    if (!('fehlt' in su)) {
      const hu = hausregeln(su, wu, plan, 'aufstockung'), p = (k: string) => `aufstockung:${k}`;
      s = { ...s, bgf: s.bgf + su.bgf, annahmen: s.annahmen,
        geschosse: [...s.geschosse, ...su.geschosse.map((g) => ({ ...g, schluessel: p(g.schluessel), name: `Aufstockung – ${g.name}` }))],
        bauteile: [...s.bauteile, ...su.bauteile.map((b) => ({ ...b, schluessel: p(b.schluessel), name: `Aufstockung: ${b.name}`, geschoss: b.geschoss ? p(b.geschoss) : null }))] };
      h = { ...h, vorlagen: { ...h.vorlagen, ...Object.fromEntries(Object.entries(hu.vorlagen).map(([k, v]) => [p(k), v])) },
        teile: [...h.teile, ...hu.teile.map((t) => ({ ...t, schluessel: `haus:aufstockung:${t.schluessel.slice(5)}`, name: `Aufstockung: ${t.name}` }))],
        bestand: [...h.bestand, ...hu.bestand.map(p)], annahmen: [...h.annahmen, ...hu.annahmen.map((x) => `Aufstockung: ${x}`)], zuschlag: h.zuschlag };
    }
  }
  return { s, h };
}
