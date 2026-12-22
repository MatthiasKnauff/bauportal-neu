// Gebäudewissen (Versuch, 22.12.2026): der Durchstich des neuen Gebäudemodells zum Ansehen – die Außenwände eines Gebäudes als
// Aussagen mit Beleg, mehrere plausible Gebäude zugleich, Bandbreiten für U-Wert, Kosten und Dauer, Rückfragen nach Wirkung und
// der LV-Entwurf mit Schranke. Rechnung: module/gebaeudewissen (ohne KI). Größe aus der Schätzung des Assistenten, Preise und Zeitansätze aus den
// Baudaten (Positionsdatenbank, nach Nummer). Was hier gewählt wird, steht als Aussage an der Hülle des Gebäudes (Objekte wissen_element, wissen_aussage) – mit Rückgängig.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Werte } from '../kern/modell';
import { euro0 } from '../kern/werttext';
import { SEITEN } from '../kern/massenmodell';
import { schaetzen } from '../module/gebaeudemodell/schaetzung';
import { STUFE, aussagenAusZeilen, type Aussage, type Stufe } from '../module/gebaeudewissen/aussagen';
import { QUELLE, vorwissenAussenwand, vorwissenDach, vorwissenObersteDecke, type Region } from '../module/gebaeudewissen/haeufigkeiten';
import { GUENSTIGSTES, PREIS_QUELLE } from '../module/gebaeudewissen/preisstreuung';
import { STOFFE } from '../module/gebaeudewissen/stoffe';
import { OGD_STAERKEN, durchstich, type Element, type Katalog, type Preis } from '../module/gebaeudewissen/wand';
import type { Mitte } from './baukasten/anpassung';
import { Wahl } from './fensterbau';
import { ausfuehrenMehrere, lebendeMit } from './unterbau/abgleich';
import { rufOhneUhr } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';

const STAERKEN = [0, 12, 14, 16, 18, 20, 24];
// Ausgebautes Dach: von innen (Rückbau Bekleidung, Bekleidung mit Zwischensparrendämmung 160 mm, Dampfbremse) und von außen (Dachfang, Rückbau
// Deckung, Aufsparrendämmung PIR 140 mm, Konterlattung, Lattung, Tonziegel) – jeweils die Positionen „Bestand“ für mittlere Neigung
const DACH_INNEN = { rueckbau: '039.06.004.01003', bekleidung: '039.05.001.01002', dampfbremse: '016.03.005.01004' };
const DACH_AUSSEN = { fang: '001.01.007.01001', rueckbau: '394.06.001', daemmung: '016.03.004.01003', konterlattung: '016.02.003.01003', lattung: '020.01.003.01002', eindeckung: '020.02.001.01020' };
const OGD: Record<number, string> = { 16: '016.03.006.01001', 24: '016.03.006.02001' };   // Dämmung oberste Geschossdecke begehbar, 160 / 240 mm
const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const NAME: Record<string, string> = { dach_gedaemmt: 'Dach schon gedämmt?', dach_daemmung_cm: 'Dämmstärke im Dach (Bestand)', dach_verfahren: 'Dach dämmen', ogd_gedaemmt: 'Oberste Decke schon gedämmt?', ogd_daemmung_cm: 'Dämmstärke der obersten Decke im Bestand', baujahr: 'Baujahr', landesteil: 'Landesteil', bauart: 'Bauart der Außenwand', gedaemmt: 'Außenwand schon gedämmt?', daemmung_cm: 'Dämmstärke im Bestand', dicke_cm: 'Wanddicke', dachform: 'Dachform', dachneigung: 'Dachneigung', drempel_m: 'Drempelhöhe', haus_laenge: 'Hauslänge (Traufseite)', haus_breite: 'Hausbreite (Giebelseite)', laenge: 'Länge (abgewickelt)', hoehe: 'Höhe', oeffnungen_m2: 'Öffnungen', fensterbank_m: 'Fensterbänke' };
const EINHEIT: Record<string, string> = { dach_daemmung_cm: 'cm', ogd_daemmung_cm: 'cm', dachneigung: '°', drempel_m: 'm', haus_laenge: 'm', haus_breite: 'm', laenge: 'm', hoehe: 'm', oeffnungen_m2: 'm²', fensterbank_m: 'm', dicke_cm: 'cm', daemmung_cm: 'cm' };
const WERT: Record<string, string> = { keine: 'nein', innen: 'von innen, zwischen den Sparren', aussen: 'von außen, auf den Sparren', sattel: 'Satteldach', walm: 'Walmdach', pult: 'Pultdach', nord: 'Nord (auch NRW)', sued: 'Süd', ost: 'Ost', einschalig: 'einschalig', zweischalig: 'zweischalig', fachwerk: 'Fachwerk', holz: 'Holzbau', platte: 'Platte / Betonfertigteile', sonst: 'Sonstiges', ja: 'ja', nein: 'nein' };

// Die Positionen der Baudaten, mit denen der Versuch rechnet (Positionsdatenbank, nach Nummer): Gerüst, Fensterbank schmal/breit, WDVS je Stärke
const GERUEST = '001.01.001.02001', BANK_SCHMAL = '022.03.001.01001', BANK_BREIT = '022.03.001.02001';
const WDVS: Record<number, string> = { 12: '023.04.001.01001', 14: '023.04.001.02001', 16: '023.04.001.03001', 18: '023.04.001.04001', 20: '023.04.001.05001', 24: '023.04.001.06001' };
const altputz = (code: string) => code.replace(/001$/, '021');   // dieselbe Position auf Altputz
const RUECKBAU_10 = '394.07.001', RUECKBAU_20 = '394.07.005';   // Rückbau WDVS EPS bis 10 cm bzw. bis 20 cm (dickere rechnen mit der zweiten)
const NEIGUNG: Record<string, number> = { sattel: 35, walm: 30, pult: 12 }, DREMPEL = [0, 0.5, 1, 1.5];
const OHNE_STATISTIK = 'ohne Statistik: gleich wahrscheinlich angenommen';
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
  const JAHR: Record<string, number> = { 'bis 1948': 1940, '1949–1957': 1955, '1958–1968': 1965, '1969–1978': 1975, '1979–1994': 1990, 'ab 1995': 2000 };

  // Preise und Zeitansätze aus den Baudaten – eine Abfrage nach Nummern
  const [preise] = vomServer(() => true, async () => {
    const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, RUECKBAU_10, RUECKBAU_20, ...Object.values(WDVS), ...Object.values(WDVS).map(altputz), ...Object.values(OGD), ...Object.values(DACH_INNEN), ...Object.values(DACH_AUSSEN)];
    const { zeilen, gesamt } = await rufOhneUhr<{ gesamt: number; zeilen: { id: string; werte: Werte }[] }>(`/api/nachschlagen/katalogposition?anzahl=${codes.length}&codes=${encodeURIComponent(JSON.stringify(codes))}`);
    // nichts gefunden: fehlt die Positionsdatenbank ganz, oder fehlen nur diese Nummern?
    const vorhanden = gesamt > 0 ? gesamt : (await rufOhneUhr<{ gesamt: number }>('/api/nachschlagen/katalogposition?anzahl=1')).gesamt;
    const je = new Map<string, KatPos>();
    for (const { werte: w } of zeilen) { const mittel = Number(w.ep_mittel); if (mittel > 0) je.set(String(w.code), { code: String(w.code), kurz: String(w.kurz ?? ''), einheit: String(w.einheit ?? ''),
      von: Number(w.ep_von) || mittel, mittel, bis: Number(w.ep_bis) || mittel, stunden: Number(w.stunden) || 0, genauigkeit: String(w.genauigkeit ?? '') }); }
    return { je, vorhanden, fehlen: codes.filter((c) => !je.has(c)) };
  }, null);

  const katalog = createMemo((): Katalog | null => {
    const q = preise()?.je, geruest = q?.get(GERUEST), schmal = q?.get(BANK_SCHMAL), breit = q?.get(BANK_BREIT);
    const ab = q?.get(RUECKBAU_10);
    if (!q || !geruest || !schmal || !ab) return null;
    const jeTag = (stunden: number, anteil = 1) => (stunden > 0 ? (KOLONNE * STUNDEN_JE_TAG) / (stunden * anteil) : 0);
    const mitTag = <T extends Record<string, string>>(codes: T): { [K in keyof T]: Preis } | null => {
      const aus: Record<string, Preis> = {};
      for (const [name, code] of Object.entries(codes)) { const x = q.get(code); if (!x) return null; aus[name] = { ...x, jeTag: jeTag(x.stunden) || undefined }; }
      return aus as { [K in keyof T]: Preis };
    };
    const innen = mitTag(DACH_INNEN), aussen = mitTag(DACH_AUSSEN);
    return { stoffe: STOFFE, ...(innen && aussen ? { dach: { innen: { cm: 16, ...innen }, aussen: { cm: 14, ...aussen } } } : {}), deckendaemmung: (cm) => q.get(OGD[cm] ?? '') ?? null, wdvs: (cm, alt) => q.get(alt ? altputz(WDVS[cm] ?? '') : WDVS[cm] ?? '') ?? null, rueckbau: (cm) => (cm > 0 ? (cm > 10 ? q.get(RUECKBAU_20) ?? ab : ab) : null), geruest, fensterbank: (cm) => (cm > 14 && breit ? breit : schmal),
      // Gerüst: zwei Drittel des Zeitansatzes für den Aufbau, ein Drittel für den Abbau (Annahme)
      leistungen: { geruestAuf: { schluessel: 'ga', name: 'Gerüst stellen', leistungswert: jeTag(geruest.stunden, 2 / 3) }, rueckbau: { schluessel: 'r', name: 'Altes WDVS zurückbauen', leistungswert: jeTag(ab.stunden) }, wdvs: { schluessel: 'w', name: 'Dämmung ansetzen, armieren, putzen', leistungswert: jeTag(q.get(WDVS[16]!)?.stunden ?? 0.88) },
        fensterbank: { schluessel: 'f', name: 'Fensterbänke setzen', leistungswert: jeTag(schmal.stunden) }, geruestAb: { schluessel: 'gb', name: 'Gerüst abbauen', leistungswert: jeTag(geruest.stunden, 1 / 3) },
        ...(q.get(OGD[16]!) ? { deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: jeTag(q.get(OGD[16]!)!.stunden) } } : {}) },
      bedingungen: ['Baustelleneinrichtung', 'Schutz von Fenstern und Belägen', 'Anschlüsse an Dach, Sockel und Bestand nach Aufwand', 'Entsorgung'] };
  });

  // Aussagen: Größe aus der Schätzung des Assistenten (Stufe C), Bauart und Dämmung aus den Häufigkeiten – bis hier jemand „weiß ich“ wählt (Stufe A)
  const aussagen = createMemo((): { elemente: Element[]; aussagen: Aussage[] } | null => {
    const g = gebaeude(), s = g ? schaetzen(g.werte) : null;
    if (!g || !s || 'fehlt' in s) return null;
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
          ...(eigene('drempel_m') ? [] : DREMPEL.map((m): Aussage => ({ ...a(hid(), 'drempel_m', m, 'D', OHNE_STATISTIK), id: `${hid()}.drempel_m.${m}`, gewicht: 1 / DREMPEL.length })))] : []),
        a(hid(), 'dicke_cm', 30, 'D', 'übliche Dicke, nicht geprüft'),
        ...(baujahr() ? vorwissenAussenwand(hid(), JAHR[baujahr()]!, region()) : []),
        ...aussagenAusZeilen(gespeichert()),
        ...(eigene('daemmung_cm', 'ziel') ? [] : [a(hid(), 'daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')]),
        ...(geneigt ? [a('dach', 'haus_laenge', runde(hausLaenge), 'C', rechteck), a('dach', 'haus_breite', runde(hausBreite), 'C', rechteck),
          ...(baujahr() ? vorwissenDach(hid(), JAHR[baujahr()]!) : []),
          ...(eigene('dach_verfahren', 'ziel') ? [] : [a(hid(), 'dach_verfahren', 'keine', 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
        ...(kalt ? [a('decke_oben', 'haus_laenge', runde(hausLaenge), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen'), a('decke_oben', 'haus_breite', runde(hausBreite), 'C', 'Grundriss als Rechteck 1,5 : 1 angenommen'),
          ...(baujahr() ? vorwissenObersteDecke(hid(), JAHR[baujahr()]!) : []),
          ...(eigene('ogd_daemmung_cm', 'ziel') ? [] : [a(hid(), 'ogd_daemmung_cm', 0, 'D', 'noch keine Maßnahme gewählt', 'ziel')])] : []),
      ],
    };
  });
  const d = createMemo(() => { const x = aussagen(), k = katalog(); return x && k ? durchstich(x.elemente, x.aussagen, k, {}, zweck(), 256) : null; });
  // Entscheidung mit Alternativen: die beiden Wege fürs Dach nebeneinander – alles andere bleibt, wie es gerade gewählt ist
  const dachwege = createMemo(() => {
    const x = aussagen(), k = katalog();
    if (!x || !k?.dach || !x.elemente.some((e) => e.art === 'dach')) return null;
    const mit = (wie: string) => durchstich(x.elemente, x.aussagen, k, { [`${hid()}.ziel_dach_verfahren`]: wie }, 'kosten', 64);   // für den Vergleich reichen die gewichtigsten Gebäude
    const ohne = mit('keine'), weg = (wie: string, titel: string) => { const r = mit(wie); return { wie, titel, mehr: (r.kosten?.mitte ?? 0) - (ohne.kosten?.mitte ?? 0), von: (r.kostenMarkt?.von ?? 0) - (ohne.kostenMarkt?.von ?? 0), bis: (r.kostenMarkt?.bis ?? 0) - (ohne.kostenMarkt?.bis ?? 0), u: r.uDachZiel, tage: (r.tage?.mitte ?? 0) - (ohne.tage?.mitte ?? 0) }; };
    return [weg('innen', 'von innen, zwischen den Sparren'), weg('aussen', 'von außen, auf den Sparren')];
  });
  const spanne = (b: { von: number; mitte: number; bis: number } | null, f: (n: number) => string) => (!b ? '–' : b.von === b.bis ? f(b.mitte) : `${f(b.von)} bis ${f(b.bis)}`);
  const feste = createMemo(() => (aussagen()?.aussagen ?? []).filter((x) => x.gewicht == null));

  return (
    <div class="gw">
      <Show when={gebaeude()} fallback={<p class="still-text">Noch kein Gebäude in dieser Version – erst unter „Gebäude“ eines anlegen.</p>}>
        <p class="still-text klein-text">Versuch zum neuen Gebäudemodell: Außenwände dämmen, einmal durch alle Ebenen. Was du anklickst, wird als Aussage am Gebäude gespeichert (Rückgängig wie überall).</p>
        <section class="gw-kasten"><h4>Was über das Haus bekannt ist</h4>
          <Wahl titel="Baujahr" werte={Object.keys(JAHR).map((j): [string, string] => [j, j])} wert={baujahr()} onWert={(w) => setze('baujahr', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Baujahr setzen' })} />
          <Wahl titel="Landesteil" werte={[['nord', 'Nord (auch NRW)'], ['sued', 'Süd'], ['ost', 'Ost']]} wert={region()} onWert={(w) => setze('landesteil', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Landesteil setzen' })} />
          <Wahl titel="Bauart der Außenwand" werte={[['', 'unbekannt'], ['einschalig', 'einschalig'], ['zweischalig', 'zweischalig']]} wert={bauart()} onWert={vorOrt('bauart', 'Bauart der Außenwand setzen')} />
          <Wahl titel="Außenwand schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={gedaemmt()} onWert={vorOrt('gedaemmt', 'Dämmung im Bestand setzen')} />
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'decke_oben')}>
            <Wahl titel="Oberste Geschossdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('ogd_gedaemmt')} onWert={vorOrt('ogd_gedaemmt', 'Dämmung der obersten Decke setzen')} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dach')}>
            <Wahl titel="Dach schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('dach_gedaemmt')} onWert={vorOrt('dach_gedaemmt', 'Dämmung des Dachs setzen')} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dachwand')}>
            <Wahl titel="Drempelhöhe (Wand unter der Dachschräge)" werte={[['', 'unbekannt'], ...DREMPEL.map((m): [string, string] => [String(m), m ? `${zahl(m, 1)} m` : 'kein Drempel'])]} wert={eigene('drempel_m') ? String(Number(eigene('drempel_m')!.werte.zahl)) : ''}
              onWert={(w) => setze('drempel_m', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Drempelhöhe setzen', einheit: 'm' })} />
            <Wahl titel="Dachneigung" werte={[['', 'unbekannt'], ...[25, 30, 35, 40, 45, 50].map((n): [string, string] => [String(n), `${n}°`])]} wert={eigene('dachneigung') ? String(Number(eigene('dachneigung')!.werte.zahl)) : ''}
              onWert={(w) => setze('dachneigung', w === '' ? '' : Number(w), { stufe: 'A', methode: 'gemessen', quelle: 'vor Ort festgestellt', titel: 'Dachneigung setzen', einheit: '°' })} />
          </Show>
        </section>
        <section class="gw-kasten"><h4>Maßnahme</h4>
          <Wahl titel="Neue Dämmung (EPS 032)" werte={STAERKEN.map((cm): [string, string] => [String(cm), cm ? `${cm} cm` : 'keine'])} wert={ziel()} onWert={(w) => setze('daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Neue Dämmung wählen' })} />
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'dach') && katalog()?.dach}>
            <Wahl titel="Dach dämmen" werte={[['', 'nein'], ['innen', 'von innen, zwischen den Sparren (16 cm)'], ['aussen', 'von außen, auf den Sparren (14 cm), neue Deckung']]} wert={String(eigene('dach_verfahren', 'ziel')?.werte.wort ?? '')}
              onWert={(w) => setze('dach_verfahren', w, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Verfahren für das Dach wählen' })} />
          </Show>
          <Show when={(aussagen()?.elemente ?? []).some((e) => e.art === 'decke_oben')}>
            <Wahl titel="Oberste Geschossdecke dämmen (Dämmstärke insgesamt)" werte={[['0', 'keine'], ...OGD_STAERKEN.map((cm): [string, string] => [String(cm), `${cm} cm`])]} wert={String(Number(eigene('ogd_daemmung_cm', 'ziel')?.werte.zahl ?? 0))}
              onWert={(w) => setze('ogd_daemmung_cm', Number(w) > 0 ? Number(w) : '', { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Dämmung der obersten Decke wählen' })} />
          </Show>
        </section>
        <Show when={d()} fallback={<p class="still-text">{!baujahr() ? 'Bitte zuerst das Baujahr wählen – daraus kommen die Häufigkeiten für Bauart und Dämmung.' : aussagen() ? (preise.loading ? 'Preise aus den Baudaten werden geholt …' : !preise()?.vorhanden ? 'Auf diesem Server ist die Positionsdatenbank nicht eingespielt (Verwaltung → Updates → Positionsdatenbank → Einspielen) – ohne sie rechnet der Versuch nicht.' : `In der Positionsdatenbank fehlen die Nummern ${preise()!.fehlen.join(', ')} – ohne Gerüst, Fensterbank und Rückbau rechnet der Versuch nicht.`) : 'Dem Gebäude fehlen Angaben zur Größe (Wohnfläche und Geschosse).'}</p>}>{(e) => (<>
          <section class="gw-kasten"><h4>Ergebnis <span class="still-text klein-text">{e().varianten} plausible Gebäude durchgerechnet{e().abgedeckt < 0.995 ? ` (decken ${zahl(e().abgedeckt * 100)} % ab)` : ''} · Spanne = 10 bis 90 %</span></h4>
            <div class="gw-zahlen">
              <div><span class="still-text klein-text">U-Wert heute</span><b>{spanne(e().uBestand, (n) => zahl(n, 2))}</b><span class="klein-text">W/m²K</span></div>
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
          <Show when={dachwege()}>{(wege) => (
            <section class="gw-kasten"><h4>Dach dämmen – die beiden Wege im Vergleich <span class="still-text klein-text">Mehrkosten gegenüber „Dach bleibt"</span></h4>
              <For each={wege()}>{(w) => <p class="gw-zeile"><b>{w.titel}</b>: rund {euro0(w.mehr)} <span class="klein-text">({euro0(w.von)} bis {euro0(w.bis)}) · U-Wert danach {spanne(w.u, (n) => zahl(n, 2))} W/m²K · {zahl(Math.ceil(w.tage))} Arbeitstage</span></p>}</For>
              <p class="still-text klein-text">Gerechnet auf der ganzen Dachfläche. Von innen bleibt der Sparren als Wärmebrücke und die Räume sind während der Arbeit nicht nutzbar; von außen kommt eine neue Deckung dazu. Anschlüsse, Gauben, Dachfenster und Dachrinnen sind nicht enthalten.</p>
            </section>)}</Show>
          <Show when={e().offen.length}>
            <section class="gw-kasten"><h4>Offen – was am meisten bringt <span class="still-text klein-text">für</span>
              <span class="wahl-chips" role="radiogroup" aria-label="Rückfragen für"><button type="button" role="radio" aria-checked={zweck() === 'kosten'} classList={{ aktiv: zweck() === 'kosten' }} onClick={() => setZweck('kosten')}>Kosten</button>
                <button type="button" role="radio" aria-checked={zweck() === 'u'} classList={{ aktiv: zweck() === 'u' }} onClick={() => setZweck('u')}>Wärmeschutz</button></span></h4>
              <For each={e().rueckfragen}>{(r) => { const o = e().offen.find((x) => x.name === r.name)!, eig = r.name.split('.').at(-1)!; return (
                <p class="gw-zeile"><b>{NAME[eig] ?? eig}</b> <span class="klein-text">{r.gewinn > 1e-9 ? `macht die Spanne um ${zweck() === 'kosten' ? euro0(r.gewinn) : `${zahl(r.gewinn, 2)} W/m²K`} enger` : 'ändert an diesem Ergebnis nichts'}</span><br />
                  <span class="still-text klein-text">{[...o.moeglich].sort((a, b) => b.gewicht - a.gewicht).slice(0, 4).map((m) => `${WERT[String(m.wert)] ?? `${zahl(Number(m.wert), eig === 'drempel_m' || !Number.isInteger(Number(m.wert)) ? 1 : 0)} ${EINHEIT[eig] ?? ''}`} ${zahl(m.gewicht * 100)} %`).join(' · ')} – {eig === 'drempel_m' ? OHNE_STATISTIK : QUELLE}</span></p>); }}</For>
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
              <p class="still-text klein-text">Die Positionen gelten für das wahrscheinlichste Gebäude. Auf verputztem einschaligem Mauerwerk gilt die Position „Altputz“, ein vorhandenes WDVS wird vorher zurückgebaut.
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
