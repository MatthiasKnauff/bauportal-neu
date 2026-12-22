// Gebäudewissen (Versuch, 22.12.2026): der Durchstich des neuen Gebäudemodells zum Ansehen – die Außenwände eines Gebäudes als
// Aussagen mit Beleg, mehrere plausible Gebäude zugleich, Bandbreiten für U-Wert, Kosten und Dauer, Rückfragen nach Wirkung und
// der LV-Entwurf mit Schranke. Rechnung: module/gebaeudewissen (ohne KI). Größe aus der Schätzung des Assistenten, Preise und Zeitansätze aus den
// Baudaten (Positionsdatenbank, nach Nummer), der Bestand der Außenwand aus dem Katalog „Bestandsaufbauten nach Baualter“. Was hier gewählt wird, steht als Aussage an der Hülle des Gebäudes (Objekte wissen_element, wissen_aussage) – mit Rückgängig.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Werte } from '../kern/modell';
import { euro0 } from '../kern/werttext';
import { SEITEN } from '../kern/massenmodell';
import { schaetzen } from '../module/gebaeudemodell/schaetzung';
import { STUFE, aussagenAusZeilen, type Aussage, type Stufe } from '../module/gebaeudewissen/aussagen';
import { bestandLesen, type Bestandsbauart } from '../module/gebaeudewissen/bestand';
import { BAUALTER, bauzeit, vorwissenAussenwand, vorwissenDach, vorwissenDrempel, vorwissenObersteDecke, type Region } from '../module/gebaeudewissen/haeufigkeiten';
import { GUENSTIGSTES, PREIS_QUELLE } from '../module/gebaeudewissen/preisstreuung';
import { STOFFE } from '../module/gebaeudewissen/stoffe';
import { OGD_STAERKEN, durchstich, merker, type Element, type Katalog, type Preis } from '../module/gebaeudewissen/wand';
import { alleCodes, vorlageLesen, type VorlageDaten } from '../module/gebaeudemodell/baukasten';
import { stoffAus } from '../module/waermeschutz/regeln';
import type { Mitte } from './baukasten/anpassung';
import { Wahl } from './fensterbau';
import { ausfuehrenMehrere, lebende, lebendeMit } from './unterbau/abgleich';
import { rufOhneUhr } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';

const STAERKEN = [0, 12, 14, 16, 18, 20, 24];
// Ausgebautes Dach: von innen (Rückbau Bekleidung, Bekleidung mit Zwischensparrendämmung 160 mm, Dampfbremse) und von außen (Dachfang, Rückbau
// Deckung, Aufsparrendämmung PIR 140 mm, Konterlattung, Lattung, Tonziegel) – jeweils die Positionen „Bestand“ für mittlere Neigung
const DACH_INNEN = { rueckbau: '039.06.004.01003', bekleidung: '039.05.001.01002', dampfbremse: '016.03.005.01004' };
const DACH_AUSSEN = { fang: '001.01.007.01001', rueckbau: '394.06.001', daemmung: '016.03.004.01003', konterlattung: '016.02.003.01003', lattung: '020.01.003.01002', eindeckung: '020.02.001.01020' };
const OGD: Record<number, string> = { 16: '016.03.006.01001', 24: '016.03.006.02001' };   // Dämmung oberste Geschossdecke begehbar, 160 / 240 mm
const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const NAME: Record<string, string> = { dach_gedaemmt: 'Dach schon gedämmt?', dach_daemmung_cm: 'Dämmstärke im Dach (Bestand)', dach_verfahren: 'Dach dämmen', ogd_gedaemmt: 'Oberste Decke schon gedämmt?', ogd_daemmung_cm: 'Dämmstärke der obersten Decke im Bestand', baujahr: 'Baujahr', landesteil: 'Landesteil', bauart: 'Bauart der Außenwand', gedaemmt: 'Außenwand schon gedämmt?', daemmung_cm: 'Dämmstärke im Bestand', dicke_cm: 'Dicke des Mauerwerks', wandbaustoff: 'Wandbaustoff', zwischenraum: 'Zwischen den Schalen', dachform: 'Dachform', dachneigung: 'Dachneigung', drempel_m: 'Drempelhöhe', haus_laenge: 'Hauslänge (Traufseite)', haus_breite: 'Hausbreite (Giebelseite)', laenge: 'Länge (abgewickelt)', hoehe: 'Höhe', oeffnungen_m2: 'Öffnungen', fensterbank_m: 'Fensterbänke' };
const EINHEIT: Record<string, string> = { dach_daemmung_cm: 'cm', ogd_daemmung_cm: 'cm', dachneigung: '°', drempel_m: 'm', haus_laenge: 'm', haus_breite: 'm', laenge: 'm', hoehe: 'm', oeffnungen_m2: 'm²', fensterbank_m: 'm', dicke_cm: 'cm', daemmung_cm: 'cm' };
const WERT: Record<string, string> = { keine: 'nein', innen: 'von innen, zwischen den Sparren', aussen: 'von außen, auf den Sparren', sattel: 'Satteldach', walm: 'Walmdach', pult: 'Pultdach', nord: 'Nord (auch NRW)', sued: 'Süd', ost: 'Ost', einschalig: 'einschalig', zweischalig: 'zweischalig', fachwerk: 'Fachwerk', holz: 'Holzbau', platte: 'Platte / Betonfertigteile', sonst: 'Sonstiges', ja: 'ja', nein: 'nein' };

// Die Positionen der Baudaten, mit denen der Versuch rechnet (Positionsdatenbank, nach Nummer): Gerüst, Fensterbank schmal/breit.
// Die Außenwand rechnet aus zwei Bauteilvorlagen des Katalogs – ihre Schichten, Varianten und Positionen kommen von dort:
const GERUEST = '001.01.001.02001', BANK_SCHMAL = '022.03.001.01001', BANK_BREIT = '022.03.001.02001';
const VORLAGE_WDVS = '335.01', VORLAGE_RUECKBAU = '394.07';   // „WDVS EPS“ und „Rückbau WDVS/Fassade“
// Der Bestand der Außenwand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (je Bauart ein Eintrag), die Rechenwerte der
// Baustoffe aus dem Katalog „Baustoffe (Wärmeschutz)“.
const MAUERMASSE = [24, 30, 36.5, 49];   // übliche Wanddicken zum Anklicken, neben denen des Katalogs
const AENDERUNG: Record<string, string> = { bleibt: 'bleibt', neu: 'neu', ersetzt: 'ersetzt', entfaellt: 'entfällt', erneuert: 'erneuern' };
const NEIGUNG: Record<string, number> = { sattel: 35, walm: 30, pult: 12 }, DREMPEL = [0, 0.3, 0.5, 0.8, 1, 1.25, 1.5, 1.8];
const KOLONNE = 3, STUNDEN_JE_TAG = 8;   // Annahme für die Dauer: drei Leute, acht Stunden – der Zeitansatz (h je Einheit) kommt aus der Position
type KatPos = Preis & { stunden: number; genauigkeit: string };
const GENAU: Record<string, string> = { A: 'Standard', B: 'üblich', C: 'stark abhängig' };

export function Gebaeudewissen(p: Mitte) {
  const gebaeude = () => lebendeMit('gebaeude', 'version', String(p.fest().version ?? ''))[0];
  const [zweck, setZweck] = createSignal<'kosten' | 'u'>('kosten');
  // Was bekannt und entschieden ist, steht als Aussage an der Hülle – die Ansicht liest es von dort und schreibt es dorthin
  const version = () => String(p.fest().version ?? '');
  const huelle = () => { const g = gebaeude(); return g ? lebendeMit('wissen_element', 'version', version()).find((e) => e.werte.art === 'huelle' && e.werte.gebaeude === g.id) : undefined; };
  const hid = () => huelle()?.id ?? 'huelle';
  const gespeichert = createMemo(() => { const h = huelle(); return h ? lebendeMit('wissen_aussage', 'element', h.id) : []; });
  const eigene = (eig: string, zustand = 'bestand') => gespeichert().find((z) => z.werte.eigenschaft === eig && z.werte.zustand === zustand);
  const wort = (eig: string) => String(eigene(eig)?.werte.wort ?? '');
  const baujahr = () => wort('baujahr'), region = () => (wort('landesteil') || 'nord') as Region, bauart = () => wort('bauart'), gedaemmt = () => wort('gedaemmt');
  // die Bauzeit: die gewählte Baualtersklasse als Spanne, mit einem Jahr mitten darin für Häufigkeiten und Pauschalwerte
  const zeit = createMemo(() => bauzeit(baujahr()));
  const ziel = () => String(Number(eigene('daemmung_cm', 'ziel')?.werte.zahl ?? 0));
  /** Eine Antwort setzen (leer: zurück auf „unbekannt“) – die bisherige Aussage dazu geht, die neue kommt, als ein Schritt. */
  function setze(eig: string, wert: string | number, o: { zustand?: 'ziel'; stufe: Stufe; methode: string; quelle: string; titel: string; einheit?: string }): void {
    const g = gebaeude(); if (!g) return;
    const h = huelle(), hId = h?.id ?? crypto.randomUUID(), z = { projekt: g.werte.projekt ?? null, version: version() }, alt = eigene(eig, o.zustand ?? 'bestand');
    ausfuehrenMehrere([
      ...(h ? [] : [{ objekt: 'wissen_element', art: 'anlegen' as const, objektId: hId, werte: { ...z, gebaeude: g.id, art: 'huelle', name: 'Hülle' } }]),
      ...(alt ? [{ objekt: 'wissen_aussage', art: 'loeschen' as const, objektId: alt.id }] : []),
      ...(wert === '' ? [] : [{ objekt: 'wissen_aussage', art: 'anlegen' as const, objektId: crypto.randomUUID(), werte: { ...z, element: hId, eigenschaft: eig,
        ...(typeof wert === 'number' ? { zahl: wert, einheit: o.einheit ?? 'cm' } : { wort: wert }), zustand: o.zustand ?? 'bestand', stufe: o.stufe, methode: o.methode, quelle: o.quelle } }]),
    ], o.titel);
  }
  const vorOrt = (eig: string, titel: string) => (w: string) => setze(eig, w, { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel });

  // Bauteilvorlagen, Preise und Zeitansätze aus den Baudaten: erst die Vorlagen, dann alle Positionen, die sie nennen – nach Nummern
  const [preise] = vomServer(() => true, async () => {
    type Zeilen = { gesamt: number; zeilen: { id: string; werte: Werte }[] };
    const nach = (katalog: string, codes: string[]) => rufOhneUhr<Zeilen>(`/api/nachschlagen/${katalog}?anzahl=${codes.length}&codes=${encodeURIComponent(JSON.stringify(codes))}`);
    const vz = (await nach('bauteilvorlage', [VORLAGE_WDVS, VORLAGE_RUECKBAU])).zeilen;
    // Bestandsaufbauten der Außenwand: je Bauart ein Eintrag (der Katalog ist klein – alle auf einmal)
    const bestand: Record<string, VorlageDaten> = {};
    for (const { werte: w } of (await rufOhneUhr<Zeilen>('/api/nachschlagen/bestandsaufbau?anzahl=200')).zeilen) if (w.bauteil === 'Außenwand' && w.bauart) bestand[String(w.bauart)] = vorlageLesen(w.aufbau);
    const lies = (code: string): VorlageDaten | null => { const w = vz.find((x) => x.werte.code === code)?.werte; return w ? vorlageLesen(w.aufbau) : null; };
    const wdvs = lies(VORLAGE_WDVS), rueckbauFassade = lies(VORLAGE_RUECKBAU), vorlagen = wdvs && rueckbauFassade ? { wdvs, rueckbauFassade } : null;
    // ab Fassung 2 des Bauteil-Baukastens sagt jede Rückbau-Variante, welche Schichten sie abdeckt – ohne das findet der Rückbau seine Variante nicht
    const veraltet = !!rueckbauFassade && !rueckbauFassade.schichten.some((s) => s.optionen.some((o) => o.deckt));
    const codes = [...new Set([GERUEST, BANK_SCHMAL, BANK_BREIT, ...(vorlagen ? [...alleCodes(vorlagen.wdvs), ...alleCodes(vorlagen.rueckbauFassade)] : []), ...Object.values(OGD), ...Object.values(DACH_INNEN), ...Object.values(DACH_AUSSEN)])];
    const { zeilen, gesamt } = await nach('katalogposition', codes);
    // nichts gefunden: fehlt die Positionsdatenbank ganz, oder fehlen nur diese Nummern?
    const vorhanden = gesamt > 0 ? gesamt : (await rufOhneUhr<{ gesamt: number }>('/api/nachschlagen/katalogposition?anzahl=1')).gesamt;
    const je = new Map<string, KatPos>();
    for (const { werte: w } of zeilen) { const mittel = Number(w.ep_mittel); if (mittel > 0) je.set(String(w.code), { code: String(w.code), kurz: String(w.kurz ?? ''), einheit: String(w.einheit ?? ''),
      von: Number(w.ep_von) || mittel, mittel, bis: Number(w.ep_bis) || mittel, stunden: Number(w.stunden) || 0, genauigkeit: String(w.genauigkeit ?? '') }); }
    return { je, vorhanden, vorlagen, veraltet, bestand, fehlen: [GERUEST, BANK_SCHMAL].filter((c) => !je.has(c)) };
  }, null);
  // die Dämmstärken, die die WDVS-Vorlage anbietet
  const staerken = createMemo(() => {
    const cm = (preise()?.vorlagen?.wdvs.schichten.find((x) => /dämm/i.test(x.name))?.optionen ?? []).flatMap((o) => { const m = /(\d+) cm/.exec(o.t || o.k); return m ? [Number(m[1])] : []; });
    return cm.length ? [0, ...[...new Set(cm)].sort((x, y) => x - y)] : STAERKEN;
  });

  // Rechenwerte der Baustoffe aus dem Katalog, unter ihrer Kennung
  const baustoffe = createMemo(() => Object.fromEntries(lebende('baustoff').filter((x) => x.werte.kennung).map((x) => [String(x.werte.kennung), stoffAus(x.werte)])));
  // die Bestandsaufbauten, für die Bauzeit dieses Hauses gelesen: was damals üblich war, und der amtliche Pauschalwert dieser Zeit
  const bestand = createMemo((): Record<string, Bestandsbauart> | null => {
    const roh = preise()?.bestand, z = zeit();
    return roh && z && Object.keys(roh).length ? Object.fromEntries(Object.entries(roh).map(([art, v]) => [art, bestandLesen(v, z)])) : null;
  });
  const katalog = createMemo((): Katalog | null => {
    const q = preise()?.je, vorlagen = preise()?.vorlagen, geruest = q?.get(GERUEST), schmal = q?.get(BANK_SCHMAL), breit = q?.get(BANK_BREIT), wand = bestand();
    if (!q || !vorlagen || preise()?.veraltet || !geruest || !schmal || !wand || !Object.keys(baustoffe()).length) return null;
    const jeTag = (stunden: number, anteil = 1) => (stunden > 0 ? (KOLONNE * STUNDEN_JE_TAG) / (stunden * anteil) : 0);
    const preis = (code: string): Preis | null => { const x = q.get(code); return x ? { ...x, jeTag: jeTag(x.stunden) || undefined } : null; };
    const mitTag = <T extends Record<string, string>>(codes: T): { [K in keyof T]: Preis } | null => {
      const aus: Record<string, Preis> = {};
      for (const [name, code] of Object.entries(codes)) { const x = preis(code); if (!x) return null; aus[name] = x; }
      return aus as { [K in keyof T]: Preis };
    };
    // Zeitansatz der ersten Position einer Schicht der Vorlage – der Rückhalt, falls die Positionen eines Schritts keinen eigenen haben
    const zeit = (v: VorlageDaten, schicht: RegExp) => q.get(v.schichten.find((x) => schicht.test(x.name))?.optionen.find((o) => o.teile.length)?.teile[0]?.[0] ?? '')?.stunden ?? 0;
    const innen = mitTag(DACH_INNEN), aussen = mitTag(DACH_AUSSEN);
    return { stoffe: { ...STOFFE, ...baustoffe() }, bestand: { wand }, preis, vorlagen, ...(innen && aussen ? { dach: { innen: { cm: 16, ...innen }, aussen: { cm: 14, ...aussen } } } : {}), deckendaemmung: (cm) => q.get(OGD[cm] ?? '') ?? null, geruest, fensterbank: (cm) => (cm > 14 && breit ? breit : schmal),
      // Gerüst: zwei Drittel des Zeitansatzes für den Aufbau, ein Drittel für den Abbau (Annahme)
      leistungen: { geruestAuf: { schluessel: 'ga', name: 'Gerüst stellen', leistungswert: jeTag(geruest.stunden, 2 / 3) }, rueckbau: { schluessel: 'r', name: 'Altes WDVS zurückbauen', leistungswert: jeTag(zeit(vorlagen.rueckbauFassade, /fassade/i)) }, wdvs: { schluessel: 'w', name: 'Dämmung ansetzen, armieren, putzen', leistungswert: jeTag(zeit(vorlagen.wdvs, /dämm/i) || 0.88) },
        fensterbank: { schluessel: 'f', name: 'Fensterbänke setzen', leistungswert: jeTag(schmal.stunden) }, geruestAb: { schluessel: 'gb', name: 'Gerüst abbauen', leistungswert: jeTag(geruest.stunden, 1 / 3) },
        ...(q.get(OGD[16]!) ? { deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: jeTag(q.get(OGD[16]!)!.stunden) } } : {}) },
      bedingungen: ['Baustelleneinrichtung', 'Schutz von Fenstern und Belägen', 'Anschlüsse an Dach, Sockel und Bestand nach Aufwand', 'Entsorgung'] };
  });

  // Aussagen: Größe aus der Schätzung des Assistenten (Stufe C), Bauart und Dämmung aus den Häufigkeiten – bis hier jemand „weiß ich“ wählt (Stufe A)
  const aussagen = createMemo((): { elemente: Element[]; aussagen: Aussage[] } | null => {
    const g = gebaeude(), s = g ? schaetzen(g.werte) : null;
    if (!g || !s || 'fehlt' in s) return null;
    const jahr = zeit()?.jahr;
    // je oberirdischem Geschoss eine Wand – Flächen aus der Schätzung des Assistenten (das Dachgeschoss zählt dort nur mit Giebel und Drempel)
    const a = (el: string, eig: string, wert: string | number, stufe: Stufe, quelle: string, zustand: 'bestand' | 'ziel' = 'bestand'): Aussage => ({ id: `${el}.${eig}.${quelle}`, element: el, eigenschaft: eig, wert, stufe, quelle, zustand });
    const schaetz = 'Schätzung aus den Angaben zum Gebäude', runde = (n: number) => Math.round(n * 10) / 10;
    const form = String(g.werte.dachform ?? ''), geneigt = g.werte.dach_oben === 'ausgebaut' && ['sattel', 'walm', 'pult'].includes(form);
    const oberstes = Math.max(...s.geschosse.map((x) => x.ebene));
    const waende = s.geschosse.filter((x) => x.ebene >= 0 && x.hoehe > 0).flatMap((x) => {
      const von = (art: string) => s.bauteile.filter((t) => t.art === art && t.geschoss === x.schluessel).reduce((m, t) => m + t.menge, 0);
      const netto = von('aussenwand'), fenster = von('fenster');
      return netto > 0 ? [{ id: `wand.${x.schluessel}`, name: x.name, hoehe: x.hoehe, brutto: netto + fenster, fenster, dach: geneigt && x.ebene === oberstes }] : [];
    });
    // Hausmaße für das Dach: das Rechteck der Schätzung (Länge : Breite = 1,5 : 1) über dem größten Geschoss – der Giebel steht an der kurzen Seite
    const grund = Math.max(...s.geschosse.filter((x) => x.ebene >= 0).map((x) => x.flaeche)), hausBreite = Math.sqrt(grund / SEITEN), hausLaenge = hausBreite * SEITEN;
    if (!waende.length) return null;
    // kaltes Dach: die oberste Geschossdecke ist die Grenze nach oben
    const kalt = g.werte.dach_oben === 'kalt';
    const rechteck = 'Grundriss als Rechteck 1,5 : 1 angenommen';
    return {
      elemente: [{ id: hid(), art: 'huelle', name: 'Hülle' }, ...waende.map((w): Element => ({ id: w.id, art: w.dach ? 'dachwand' : 'aussenwand', teilVon: hid(), name: `Außenwand ${w.name}` })),
        ...(kalt ? [{ id: 'decke_oben', art: 'decke_oben' as const, teilVon: hid(), name: 'Oberste Geschossdecke' }] : []),
        ...(geneigt ? [{ id: 'dach', art: 'dach' as const, teilVon: hid(), name: 'Dach' }] : [])],
      aussagen: [
        ...waende.flatMap((w) => [
          ...(w.dach ? [a(w.id, 'haus_laenge', runde(hausLaenge), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen'), a(w.id, 'haus_breite', runde(hausBreite), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen')]
            : [a(w.id, 'laenge', runde(w.brutto / w.hoehe), 'C', schaetz), a(w.id, 'hoehe', w.hoehe, 'C', schaetz)]),
          a(w.id, 'oeffnungen_m2', runde(w.fenster), 'C', schaetz), a(w.id, 'fensterbank_m', runde(w.fenster / 1.3), 'C', 'Fensterfläche ÷ 1,30 m Höhe')]),
        // Dach: Form aus den Angaben zum Gebäude; Neigung und Drempelhöhe, solange niemand sie festgestellt hat, als Annahme –
        // für die Drempelhöhe gibt es keine Statistik, die vier Höhen gelten deshalb als gleich wahrscheinlich
        ...(geneigt ? [a(hid(), 'dachform', form, 'B', 'Angabe am Gebäude'),
          ...(eigene('dachneigung') ? [] : [a(hid(), 'dachneigung', NEIGUNG[form]!, 'D', 'übliche Neigung dieser Dachform')]),
          ...(eigene('drempel_m') || !jahr ? [] : vorwissenDrempel(hid(), jahr))] : []),
        ...(jahr ? vorwissenAussenwand(hid(), jahr, region()) : []),
        ...aussagenAusZeilen(gespeichert()),
        ...(eigene('daemmung_cm', 'ziel') ? [] : [a(hid(), 'daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')]),
        ...(geneigt ? [a('dach', 'haus_laenge', runde(hausLaenge), 'C', rechteck), a('dach', 'haus_breite', runde(hausBreite), 'C', rechteck),
          ...(jahr ? vorwissenDach(hid(), jahr) : []),
          ...(eigene('dach_verfahren', 'ziel') ? [] : [a(hid(), 'dach_verfahren', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
        ...(kalt ? [a('decke_oben', 'haus_laenge', runde(hausLaenge), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen'), a('decke_oben', 'haus_breite', runde(hausBreite), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen'),
          ...(jahr ? vorwissenObersteDecke(hid(), jahr) : []),
          ...(eigene('ogd_daemmung_cm', 'ziel') ? [] : [a(hid(), 'ogd_daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
      ],
    };
  });
  // Was zwischen zwei Klicks gleich bleibt, wird nicht neu gerechnet: Eine Antwort zum Dach lässt Wände und Decke stehen (Grenze: 50 ms je Klick)
  const merk = merker();
  const d = createMemo(() => { const x = aussagen(), k = katalog(); return x && k ? durchstich(x.elemente, x.aussagen, k, {}, zweck(), 256, merk) : null; });
  // Entscheidung mit Alternativen: die beiden Wege fürs Dach nebeneinander – alles andere bleibt, wie es gerade gewählt ist.
  // Der Rechenkern stellt die Wege selbst nebeneinander und rechnet dafür nur das Dach.
  const dachwege = createMemo(() => {
    const x = aussagen(), r = d();
    if (!x || !r || !katalog()?.dach || !x.elemente.some((e) => e.art === 'dach')) return null;
    const [ohne, innen, aussen] = r.wege(`${hid()}.ziel_dach_verfahren`, ['keine', 'innen', 'aussen']);
    if (!ohne || !innen || !aussen) return null;
    const weg = (w: typeof ohne, titel: string) => ({ wie: String(w.wert), titel, mehr: (w.kosten?.mitte ?? 0) - (ohne.kosten?.mitte ?? 0), von: (w.kostenMarkt?.von ?? 0) - (ohne.kostenMarkt?.von ?? 0), bis: (w.kostenMarkt?.bis ?? 0) - (ohne.kostenMarkt?.bis ?? 0), u: w.uDachZiel, tage: (w.tage?.mitte ?? 0) - (ohne.tage?.mitte ?? 0) });
    return [weg(innen, 'von innen, zwischen den Sparren'), weg(aussen, 'von außen, auf den Sparren')];
  });
  const spanne = (b: { von: number; mitte: number; bis: number } | null, f: (n: number) => string) => (!b ? '–' : b.von === b.bis ? f(b.mitte) : `${f(b.von)} bis ${f(b.bis)}`);
  const feste = createMemo(() => (aussagen()?.aussagen ?? []).filter((x) => x.gewicht == null));

  return (
    <div class="gw">
      <Show when={gebaeude()} fallback={<p class="still-text">Noch kein Gebäude in dieser Version – erst unter „Gebäude“ eines anlegen.</p>}>
        <p class="still-text klein-text">Versuch zum neuen Gebäudemodell: Außenwände dämmen, einmal durch alle Ebenen. Was du anklickst, wird als Aussage am Gebäude gespeichert (Rückgängig wie überall).</p>
        <section class="gw-kasten"><h4>Was über das Haus bekannt ist</h4>
          <Wahl titel="Baujahr" werte={[...BAUALTER.map((k): [string, string] => [k.name, k.name]), ...(baujahr() && !BAUALTER.some((k) => k.name === baujahr()) ? [[baujahr(), `${baujahr()} (bisherige, gröbere Angabe)`] as [string, string]] : [])]} wert={baujahr()} onWert={(w) => setze('baujahr', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Baujahr setzen' })} />
          <Wahl titel="Landesteil" werte={[['nord', 'Nord (auch NRW)'], ['sued', 'Süd'], ['ost', 'Ost']]} wert={region()} onWert={(w) => setze('landesteil', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Landesteil setzen' })} />
          <Wahl titel="Bauart der Außenwand" werte={[['', 'unbekannt'], ['einschalig', 'einschalig'], ['zweischalig', 'zweischalig']]} wert={bauart()} onWert={vorOrt('bauart', 'Bauart der Außenwand setzen')} />
          <For each={(bestand()?.[bauart()] ?? []).filter((x) => x.eig)}>{(schicht) => {
            // was der Katalog für diese Bauart und Bauzeit kennt – und was hier schon festgestellt ist, auch wenn es nicht dazugehört
            const ueblich = () => { const u = schicht.optionen.filter((o) => o.ueblich); return u.length ? u : schicht.optionen; };
            const werte = () => [...new Set([...ueblich().map((o) => o.w), ...(wort(schicht.eig!) ? [wort(schicht.eig!)] : [])])];
            const dicke = () => (schicht.eigDicke && eigene(schicht.eigDicke) ? Number(eigene(schicht.eigDicke)!.werte.zahl) : 0);
            const dicken = () => [...new Set([...schicht.optionen.filter((o) => o.w === wort(schicht.eig!)).map((o) => o.d), ...MAUERMASSE, ...(dicke() ? [dicke()] : [])])].sort((x, y) => x - y);
            return (<>
              <Show when={werte().length > 1 || wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eig!] ?? schicht.name} werte={[['', 'unbekannt'], ...werte().map((w): [string, string] => [w, w])]} wert={wort(schicht.eig!)} onWert={vorOrt(schicht.eig!, `${NAME[schicht.eig!] ?? schicht.name} setzen`)} />
              </Show>
              <Show when={schicht.eigDicke && wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eigDicke!] ?? 'Dicke'} werte={[['', 'unbekannt'], ...dicken().map((d): [string, string] => [String(d), `${zahl(d, Number.isInteger(d) ? 0 : 1)} cm`])]} wert={dicke() ? String(dicke()) : ''}
                  onWert={(w) => setze(schicht.eigDicke!, w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: `${NAME[schicht.eigDicke!] ?? 'Dicke'} setzen`, einheit: 'cm' })} />
              </Show>
            </>);
          }}</For>
          <Wahl titel="Außenwand schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={gedaemmt()} onWert={vorOrt('gedaemmt', 'Dämmung im Bestand setzen')} />
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'decke_oben')}>
            <Wahl titel="Oberste Geschossdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('ogd_gedaemmt')} onWert={vorOrt('ogd_gedaemmt', 'Dämmung der obersten Decke setzen')} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dach')}>
            <Wahl titel="Dach schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('dach_gedaemmt')} onWert={vorOrt('dach_gedaemmt', 'Dämmung des Dachs setzen')} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dachwand')}>
            <Wahl titel="Drempelhöhe (Wand unter der Dachschräge)" werte={[['', 'unbekannt'], ...DREMPEL.map((m): [string, string] => [String(m), m ? `${zahl(m, 2)} m` : 'kein Drempel'])]} wert={eigene('drempel_m') ? String(Number(eigene('drempel_m')!.werte.zahl)) : ''}
              onWert={(w) => setze('drempel_m', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Drempelhöhe setzen', einheit: 'm' })} />
            <Wahl titel="Dachneigung" werte={[['', 'unbekannt'], ...[25, 30, 35, 40, 45, 50].map((n): [string, string] => [String(n), `${n}°`])]} wert={eigene('dachneigung') ? String(Number(eigene('dachneigung')!.werte.zahl)) : ''}
              onWert={(w) => setze('dachneigung', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Dachneigung setzen', einheit: '°' })} />
          </Show>
        </section>
        <section class="gw-kasten"><h4>Maßnahme</h4>
          <Wahl titel="Neue Dämmung (EPS 032)" werte={staerken().map((cm): [string, string] => [String(cm), cm ? `${cm} cm` : 'keine'])} wert={ziel()} onWert={(w) => setze('daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Dämmung wählen' })} />
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dach') && katalog()?.dach}>
            <Wahl titel="Dach dämmen" werte={[['', 'nein'], ['innen', 'von innen, zwischen den Sparren (16 cm)'], ['aussen', 'von außen, auf den Sparren (14 cm), neue Deckung']]} wert={String(eigene('dach_verfahren', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('dach_verfahren', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Verfahren für das Dach wählen' })} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'decke_oben')}>
            <Wahl titel="Oberste Geschossdecke dämmen (Dämmstärke insgesamt)" werte={[['0', 'keine'], ...OGD_STAERKEN.map((cm): [string, string] => [String(cm), `${cm} cm`])]} wert={String(Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0))}
              onWert={(w) => setze('ogd_daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der obersten Decke wählen' })} />
          </Show>
        </section>
        <Show when={d()} fallback={<p class="still-text">{!baujahr() ? 'Bitte zuerst das Baujahr wählen – daraus kommen die Häufigkeiten für Bauart und Dämmung.' : aussagen() ? (preise.loading ? 'Preise aus den Baudaten werden geholt …' : !preise()?.vorhanden ? 'Auf diesem Server ist die Positionsdatenbank nicht eingespielt (Verwaltung → Updates → Positionsdatenbank → Einspielen) – ohne sie rechnet der Versuch nicht.' : preise()?.veraltet ? 'Der Bauteil-Baukasten auf diesem Server ist älter als Fassung 2 – bitte neu einspielen (Verwaltung → Updates → Bauteil-Baukasten → Einspielen). Erst ab Fassung 2 sagt jede Rückbau-Variante, welche Schichten sie abdeckt.' : !preise()?.vorlagen ? `Auf diesem Server fehlen die Bauteilvorlagen ${VORLAGE_WDVS} (WDVS EPS) und ${VORLAGE_RUECKBAU} (Rückbau WDVS/Fassade) – ohne sie rechnet der Versuch die Außenwand nicht (Verwaltung → Updates).` : !Object.keys(preise()?.bestand ?? {}).length ? 'Auf diesem Server ist der Katalog „Bestandsaufbauten nach Baualter“ nicht eingespielt (Verwaltung → Updates → Bestandsaufbauten nach Baualter → Einspielen) – aus ihm kommt, wie die Außenwand gebaut ist.' : !zeit() ? 'Das gespeicherte Baujahr ist keine Baualtersklasse – bitte oben eine wählen.' : !Object.keys(baustoffe()).length ? 'Auf diesem Server ist der Katalog „Baustoffe (Wärmeschutz)“ nicht eingespielt (Verwaltung → Updates → Baustoffe (Wärmeschutz) → Einspielen) – aus ihm kommen die Rechenwerte der Schichten des Bestands.' : `In der Positionsdatenbank fehlen die Nummern ${preise()!.fehlen.join(', ')} – ohne Gerüst und Fensterbank rechnet der Versuch nicht.`) : 'Dem Gebäude fehlen Angaben zur Größe (Wohnfläche und Geschosse).'}</p>}>{(e) => (<>
          <section class="gw-kasten"><h4>Ergebnis <span class="still-text klein-text">{e().varianten} plausible Gebäude durchgerechnet{e().abgedeckt < 0.995 ? ` (decken ${zahl(e().abgedeckt * 100)} % ab)` : ''} · Spanne = 10 bis 90 %</span></h4>
            <div class="gw-zahlen">
              <div><span class="still-text klein-text">U-Wert heute</span><b>{spanne(e().uBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K{e().uAmtlich != null ? ` · amtlich pauschal ${zahl(e().uAmtlich!, 2)}` : ''}</span></div>
              <div><span class="still-text klein-text">U-Wert danach</span><b>{spanne(e().uZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              <Show when={e().uDachBestand}>
                <div><span class="still-text klein-text">Dach heute</span><b>{spanne(e().uDachBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
                <div><span class="still-text klein-text">Dach danach</span><b>{spanne(e().uDachZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              </Show>
              <Show when={e().uDeckeBestand}>
                <div><span class="still-text klein-text">Oberste Decke heute</span><b>{spanne(e().uDeckeBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
                <div><span class="still-text klein-text">Oberste Decke danach</span><b>{spanne(e().uDeckeZiel, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
              </Show>
              <div><span class="still-text klein-text">Kosten netto</span><b>{e().kostenMarkt ? `${euro0(e().kostenMarkt!.von)} bis ${euro0(e().kostenMarkt!.bis)}` : '–'}</b><span class="klein-text">mittel {euro0(e().kosten?.mitte)}</span></div>
              <div><span class="still-text klein-text">Dauer ({KOLONNE} Leute)</span><b>{spanne(e().tage, (n) => zahl(Math.ceil(n)))}</b><span class="klein-text">Arbeitstage</span></div>
            </div>
            <Show when={e().kosten && e().kostenMarkt && e().kosten!.mitte > 0}>
              <p class="klein-text gw-zeile"><b>Woher die Spanne kommt</b> (um den mittleren Wert {euro0(e().kosten!.mitte)}):</p>
              <p class="klein-text gw-zeile">Bestand offen: {e().kosten!.von === e().kosten!.bis ? 'nichts mehr' : `${euro0(e().kosten!.von)} bis ${euro0(e().kosten!.bis)}`}<br />
                Preis am Markt: {euro0(e().kosten!.mitte * 0.85)} bis {euro0(e().kosten!.mitte * 1.2)} <span class="still-text">– so weit streuen die Summen eines Gewerks um das mittlere Angebot ({PREIS_QUELLE})</span><br />
                Menge: je 10 % Wandfläche rund {euro0(e().kosten!.mitte * 0.1)} <span class="still-text">– die Wandfläche ist geschätzt (Stufe C); wie weit sie streut, ist noch nicht bestimmt</span></p>
              <p class="still-text klein-text">Die Spanne tief/hoch der Baudaten ist je Genauigkeitsklasse vergeben, keine gemessene Wahrscheinlichkeit – deshalb rechnet die Spanne oben mit den gemessenen Angeboten.
                Ob der Katalogpreis selbst in der Mitte der Angebote liegt, ist noch nicht geprüft. Das günstigste Angebot lag im Mittel {zahl((1 - GUENSTIGSTES) * 100)} % unter dem mittleren.</p>
            </Show>
          </section>
          <Show when={e().luecken.length}><p class="gw-warn klein-text">Nicht alle möglichen Gebäude ließen sich rechnen ({zahl(e().nichtRechenbar * 100, 1)} % fehlen in der Spanne): {e().luecken.join('; ')}.</p></Show>
          <Show when={e().ohnePreis.length}><p class="gw-warn klein-text">In der Positionsdatenbank fehlen Nummern, die diese Rechnung braucht: {e().ohnePreis.join(', ')} – die Außenwand ist damit nicht rechenbar.</p></Show>
          <For each={e().aenderungen}>{(x) => (
            <section class="gw-kasten"><h4>Was sich ändert – {x.bauteil} <span class="still-text klein-text">von außen nach innen · wahrscheinlichstes Gebäude</span></h4>
              <Show when={x.vergleich.bauteil !== 'bleibt'} fallback={<p class="still-text klein-text">Ohne Maßnahme bleibt sie, wie sie ist.</p>}>
                <For each={x.vergleich.schichten}>{(s) => (
                  <p class="gw-zeile"><span class={`gw-aend gw-${s.aenderung}`}>{AENDERUNG[s.aenderung]}</span> <b>{s.schicht}</b> {s.aenderung === 'ersetzt' ? `${s.bestand} → ${s.ziel}` : s.ziel || s.bestand}
                    <Show when={s.wegen}> <span class="still-text klein-text">wegen {s.wegen}</span></Show>
                    <Show when={s.leisten.length}> <span class="still-text klein-text">{s.leisten.map(([code, faktor]) => { const q = preise()?.je.get(code); return `${q?.kurz ?? code}${faktor !== 1 ? ` (${zahl(faktor, 2)} ${q?.einheit ?? ''} je m²)` : ''}`; }).join(' · ')}</span></Show>
                    <Show when={s.aenderung === 'neu' && !s.leisten.length}> <span class="still-text klein-text">ohne eigene Position</span></Show>
                    <Show when={s.rueckbau}> <span class="still-text klein-text">wird zurückgebaut</span></Show></p>)}</For>
                <Show when={(e().wahrscheinlichste?.teile ?? []).some((t) => t.art === 'rueckbau')}>
                  <p class="klein-text gw-zeile"><b>Rückbau</b> nach der Vorlage „Rückbau WDVS/Fassade“: {[...new Set((e().wahrscheinlichste?.teile ?? []).filter((t) => t.art === 'rueckbau').map((t) => t.preis.kurz))].join(' · ')}</p></Show>
                <p class="still-text klein-text">Was zu leisten ist, ergibt sich aus dem Unterschied zwischen Bestand und Ziel. Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (Kataloge → Bestandsaufbauten): was in der Bauzeit üblich war – welcher Stein es ist, bleibt offen, bis jemand nachgesehen hat. Die neuen Schichten und ihre Positionen kommen aus der Bauteilvorlage {VORLAGE_WDVS} „WDVS EPS“, der Rückbau aus {VORLAGE_RUECKBAU} „Rückbau WDVS/Fassade“ des Katalogs.
                  Gerüst und Fensterbänke rechnen noch mit festen Positionen.</p>
              </Show>
            </section>)}</For>
          <Show when={dachwege()}>{(wege) => (
            <section class="gw-kasten"><h4>Dach dämmen – die beiden Wege im Vergleich <span class="still-text klein-text">Mehrkosten gegenüber „Dach bleibt"</span></h4>
              <For each={wege()}>{(w) => <p class="gw-zeile"><b>{w.titel}</b>: rund {euro0(w.mehr)} <span class="klein-text">({euro0(w.von)} bis {euro0(w.bis)}) · U-Wert danach {spanne(w.u, (n) => zahl(n, 2))} W/m²K · {zahl(Math.ceil(w.tage))} Arbeitstage</span></p>}</For>
              <p class="still-text klein-text">Gerechnet auf der ganzen Dachfläche. Von innen bleibt der Sparren als Wärmebrücke und die Räume sind während der Arbeit nicht nutzbar; von außen kommt eine neue Deckung dazu. Anschlüsse, Gauben, Dachfenster und Dachrinnen sind nicht enthalten.</p>
            </section>)}</Show>
          <Show when={e().offen.length}>
            <section class="gw-kasten"><h4>Offen – was am meisten bringt <span class="still-text klein-text">für</span>
              <span class="wahl-chips" role="radiogroup" aria-label="Rückfragen für"><button type="button" role="radio" aria-checked={zweck() === 'kosten'} classList={{ aktiv: zweck() === 'kosten' }} onClick={() => setZweck('kosten')}>Kosten</button>
                <button type="button" role="radio" aria-checked={zweck() === 'u'} classList={{ aktiv: zweck() === 'u' }} onClick={() => setZweck('u')}>Wärmeschutz</button></span></h4>
              <For each={e().rueckfragen}>{(r) => { const eig = r.name.split('.').at(-1)!; return (
                <p class="gw-zeile"><b>{NAME[eig] ?? eig}</b> <span class="klein-text">{r.anteil >= 0.005 ? `klärt ${zahl(r.anteil * 100)} % der Unsicherheit ${zweck() === 'kosten' ? 'bei den Kosten' : 'beim U-Wert'}` : 'ändert an diesem Ergebnis nichts'}</span><br />
                  <span class="still-text klein-text">{r.moeglich.slice(0, 5).map((m) => `${typeof m.wert === 'number' ? `${zahl(m.wert, eig === 'drempel_m' ? 2 : !Number.isInteger(m.wert) ? 1 : 0)} ${EINHEIT[eig] ?? ''}` : WERT[String(m.wert)] ?? String(m.wert)} ${zahl(m.gewicht * 100)} %${(() => { const f = r.anteil >= 0.005 ? r.folgen.find((x) => x.wert === m.wert) : undefined; return f ? ` → ${zweck() === 'kosten' ? `rund ${euro0(f.mittel)}` : `${zahl(f.mittel, 2)} W/m²K`}` : ''; })()}`).join(' · ')}{r.moeglich.length > 5 ? ` · und ${r.moeglich.length - 5} weitere` : ''} – {r.quelle}</span></p>); }}</For>
              <p class="still-text klein-text">Der Anteil sagt, wie viel der Streuung des Ergebnisses im Mittel wegfällt, wenn die Angabe bekannt ist (gemessen an der Varianz). Gemeint ist nur die Unsicherheit aus den offenen Angaben zum Gebäude – die Preisstreuung am Markt bleibt bis zur Vergabe. Hinter dem Pfeil steht das mittlere Ergebnis bei dieser Antwort. Die Anteile ergeben zusammen nicht immer 100 %: Der Rest entsteht erst im Zusammenspiel mehrerer Angaben.</p>
            </section>
          </Show>
          <section class="gw-kasten"><h4>Aussagen mit Beleg</h4>
            <For each={aussagen()?.elemente ?? []}>{(el) => (<Show when={feste().some((x) => x.element === el.id)}>
              <p class="gw-zeile klein-text"><b>{el.name}</b></p>
              <For each={feste().filter((x) => x.element === el.id)}>{(x) => <p class="gw-zeile"><span class={`gw-stufe gw-${x.stufe}`} title={STUFE[x.stufe]}>{x.stufe}</span> {x.zustand === 'ziel' && x.eigenschaft === 'ogd_daemmung_cm' ? 'Dämmung der obersten Decke insgesamt (Ziel)' : x.zustand === 'ziel' && x.eigenschaft === 'daemmung_cm' ? 'Neue Dämmung (Ziel)' : NAME[x.eigenschaft] ?? x.eigenschaft}: <b>{typeof x.wert === 'number' ? `${zahl(x.wert, 1)} ${EINHEIT[x.eigenschaft] ?? ''}` : WERT[String(x.wert)] ?? String(x.wert)}</b> <span class="still-text klein-text">{x.quelle}</span></p>}</For>
            </Show>)}</For>
          </section>
          <section class="gw-kasten"><h4>LV-Entwurf <span class={e().lv.verbindlich ? 'gw-gut klein-text' : 'gw-warn klein-text'}>{e().lv.verbindlich ? 'Grundlagen belegt' : 'nur Entwurf – noch nicht ausschreibungsreif'}</span></h4>
            <Show when={e().lv.amBauteil.length} fallback={<p class="still-text klein-text">Ohne Maßnahme keine Positionen.</p>}>
              <For each={e().lv.amBauteil}>{(q) => <p class="gw-zeile">{zahl(q.menge, 1)} {q.einheit === 'm2' ? 'm²' : q.einheit} · {q.kurz} <span class="still-text klein-text">{q.code}{(() => { const k = preise()?.je.get(q.code); return k ? ` · ${zahl(k.von, 2)} / ${zahl(k.mittel, 2)} / ${zahl(k.bis, 2)} € · Genauigkeit ${k.genauigkeit}${GENAU[k.genauigkeit] ? ` (${GENAU[k.genauigkeit]})` : ''}` : ''; })()}</span></p>}</For>
              <p class="still-text klein-text">Die Positionen gelten für das wahrscheinlichste Gebäude. Auf verputztem einschaligem Mauerwerk wird der Altputz geprüft und grundiert, ein vorhandenes WDVS wird vorher zurückgebaut.
                Bei zweischaligem Mauerwerk ist statt des WDVS auch eine Kerndämmung möglich – das ist eine Entscheidung und hier noch nicht gerechnet.</p>
              <p class="still-text klein-text">Arbeitsschritte: {e().wahrscheinlichste?.schritte.map((s) => `${s.name} (${zahl(s.tage, 1)} Tage)`).join(' → ')}</p>
              <p class="still-text klein-text">Hängt an keinem Bauteil und kommt von Hand dazu: {e().lv.ohneBauteil.join(', ')}.</p>
            </Show>
            <Show when={!e().lv.verbindlich}><p class="klein-text">Noch zu belegen: {[...new Set(e().lv.schranke.map((s) => { const [n, ...rest] = s.split(' '); const teile = n!.split('.'), eig = teile.at(-1)!; return `${NAME[eig] ?? eig} ${rest.join(' ')}`; }))].join('; ')}.</p></Show>
          </section>
        </>)}</Show>
      </Show>
    </div>
  );
}
