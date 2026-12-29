// Berechnungen zum Bauantrag (21.12.2026) – reine Rechnung aus Gebäudemodell und Projektdaten, so wie das Büro sie bisher
// je Antrag von Hand in Excel aufgestellt hat: Brutto-Rauminhalt (DIN 277), Wohn- und Zubehörflächen (WoFlV), Maß der baulichen
// Nutzung (GRZ, GFZ, Vollgeschosse nach § 2 Abs. 6 BauO NRW 2018), Stellplatzbedarf und Regenrückhaltung.
// Alles kommt aus dem Modell: Geschosse (BGF, Höhe, Ebene, Fläche mit lichter Höhe ≥ 2,30 m), Räume (Fläche, Anrechnung nach WoFlV)
// und das Grundstück des Projekts. Was fehlt, steht als Hinweis dabei – nichts wird geschätzt.
import type { Druckquelle, DruckTabelle, Geholt, Hole } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { anzahlText, epText, rund2, rundAuf, textVon as s, zahlFest } from '../../kern/werttext';
import { nurGeschaetzt } from '../gebaeudewissen/gefuehrt';

const n = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const summe = (a: number[]) => a.reduce((x, y) => x + y, 0);

export interface Modelldaten { projekt: Werte; gebaeude: Werte[]; geschosse: Werte[]; raeume: Werte[] }
export interface Zeile { zellen: string[]; art?: 'summe' | 'hinweis' | 'titel' }
export interface Berechnung { titel: string; spalten: { titel: string; rechts?: boolean; breite?: number }[]; zeilen: Zeile[]; hinweise: string[] }

const geschosseVon = (d: Modelldaten, g: Werte, id: string) =>
  d.geschosse.filter((x) => s(x.gebaeude) === id).sort((a, b) => (n(a.ebene) ?? 0) - (n(b.ebene) ?? 0) || s(a.name).localeCompare(s(b.name), 'de'));
const oberirdisch = (g: Werte) => (n(g.ebene) ?? 0) >= 0;
const gebaeudeName = (g: Werte, mehrere: boolean) => (mehrere ? s(g.name) : '');

/** Fläche, wie sie im Ausdruck steht (zwei Stellen) – gerechnet wird mit ihr, sonst gingen Zeilen und Summe nicht auf (29.12.2026). */
const flaecheVon = (v: unknown): number | null => { const f = n(v); return f == null ? null : rund2(f); };
/** BRI eines Geschosses: BGF × Höhe – null, wenn eins fehlt. */
const geschossBri = (x: Werte): number | null => { const f = flaecheVon(x.flaeche), h = n(x.hoehe); return f == null || h == null ? null : rund2(f * rundAuf(h, 3)); };

/** Brutto-Rauminhalt nach DIN 277: je Geschoss BGF × Geschosshöhe (OKFF bis OKFF, oberstes Geschoss bis Oberkante Dachhaut). */
export function bri(d: Modelldaten): Berechnung {
  const mehrere = d.gebaeude.length > 1, zeilen: Zeile[] = [], hinweise: string[] = []; let gesamt = 0;
  for (const g of d.gebaeude) {
    const ge = geschosseVon(d, g, s(g.id)); if (!ge.length) { hinweise.push(`${s(g.name)}: keine Geschosse im Gebäudemodell.`); continue; }
    if (mehrere) zeilen.push({ zellen: [s(g.name), '', '', ''], art: 'titel' });
    let teil = 0;
    for (const x of ge) {
      const f = flaecheVon(x.flaeche), h = n(x.hoehe), v = geschossBri(x);
      if (v == null) { hinweise.push(`${s(x.name)}${gebaeudeName(g, mehrere) ? ` (${s(g.name)})` : ''}: ${f == null ? 'Brutto-Grundfläche' : 'Geschosshöhe'} fehlt – zählt nicht mit.`); zeilen.push({ zellen: [s(x.name), f == null ? '–' : zahlFest(f, 2), epText(h, '–'), '–'] }); continue; }
      teil += v; zeilen.push({ zellen: [s(x.name), zahlFest(f!, 2), epText(h), zahlFest(v, 2)] });
    }
    gesamt += teil; if (mehrere) zeilen.push({ zellen: [`Summe ${s(g.name)}`, '', '', zahlFest(teil, 2)], art: 'summe' });
    const angabe = n(g.bri); if (angabe != null && Math.abs(angabe - teil) > Math.max(1, teil * 0.02)) hinweise.push(`${s(g.name)}: am Gebäude steht ein BRI von ${zahlFest(angabe, 2)} m³, die Geschosse ergeben ${zahlFest(teil, 2)} m³.`);
  }
  zeilen.push({ zellen: ['Brutto-Rauminhalt gesamt', '', '', zahlFest(gesamt, 2)], art: 'summe' });
  return { titel: 'Brutto-Rauminhalt nach DIN 277', spalten: [{ titel: 'Geschoss' }, { titel: 'BGF in m²', rechts: true, breite: 22 }, { titel: 'Höhe in m', rechts: true, breite: 20 }, { titel: 'BRI in m³', rechts: true, breite: 22 }], zeilen, hinweise };
}

/** Anrechnung eines Raums nach WoFlV: 1 (voll), 0,5 (lichte Höhe 1–2 m, unbeheizter Wintergarten), 0,25 (Balkon, Loggia, Terrasse), 0 (Zubehörraum). */
export const ANRECHNUNG: { wert: string; titel: string; faktor: number }[] = [
  { wert: '', titel: 'automatisch', faktor: -1 }, { wert: 'voll', titel: 'Wohnfläche (voll)', faktor: 1 }, { wert: 'halb', titel: 'zur Hälfte (Wintergarten, Schwimmbad)', faktor: 0.5 },
  { wert: 'viertel', titel: 'zu einem Viertel (Balkon, Loggia, Terrasse)', faktor: 0.25 }, { wert: 'keine', titel: 'Zubehörraum (Keller, Abstellraum, Heizung, Garage)', faktor: 0 }];
const ZUBEHOER = /keller|abstell|heiz|technik|wasch|trocken|garage|carport|vorrat|lager|hausanschluss|müll|muell|fahrrad/i;
const AUSSEN = /balkon|loggia|terrasse|dachgarten/i;
const WINTERGARTEN = /wintergarten|schwimmbad|pool/i;
/** Anrechnungsfaktor eines Raums: gewählt, sonst nach Name/Nutzung und Lage (Keller = Zubehör). */
export function anrechnung(r: Werte, geschoss: Werte | undefined): { faktor: number; grund: string } {
  const w = s(r.woflv); const a = ANRECHNUNG.find((x) => x.wert === w && w);
  if (a) return { faktor: a.faktor, grund: 'gewählt' };
  const text = `${s(r.name)} ${s(r.nutzung)}`;
  if (AUSSEN.test(text)) return { faktor: 0.25, grund: 'Balkon/Terrasse (§ 4 Nr. 4 WoFlV)' };
  if (WINTERGARTEN.test(text)) return { faktor: 0.5, grund: 'Wintergarten/Schwimmbad (§ 4 Nr. 3 WoFlV)' };
  if (ZUBEHOER.test(text)) return { faktor: 0, grund: 'Zubehörraum (§ 2 Abs. 3 WoFlV)' };
  if (geschoss && !oberirdisch(geschoss)) return { faktor: 0, grund: 'Kellergeschoss (§ 2 Abs. 3 WoFlV)' };
  return { faktor: 1, grund: 'Wohnfläche' };
}

/** Wohnfläche eines Raums: Grundfläche, davon unter Dachschräge 1–2 m (halb) und unter 1 m (nicht), Faktor → angerechnete Fläche. */
export function raumflaeche(r: Werte, geschoss: Werte | undefined): { f: number; faktor: number; grund: string; halb: number; niedrig: number; angerechnet: number } | null {
  const f = flaecheVon(r.flaeche); if (f == null) return null;
  const { faktor, grund } = anrechnung(r, geschoss);
  const halb = Math.min(flaecheVon(r.flaeche_schraege) ?? 0, f), niedrig = Math.min(flaecheVon(r.flaeche_niedrig) ?? 0, rund2(f - halb));
  return { f, faktor, grund, halb, niedrig, angerechnet: rund2(faktor === 0 ? 0 : faktor < 1 ? f * faktor : f - halb - niedrig + halb * 0.5) };
}

/** Wohn- und Zubehörflächen nach WoFlV, je Geschoss: Grundfläche, davon unter Dachschräge 1–2 m (halb) und unter 1 m (nicht), Anrechnung. */
export function wohnflaeche(d: Modelldaten): Berechnung {
  const mehrere = d.gebaeude.length > 1, zeilen: Zeile[] = [], hinweise: string[] = []; let wohn = 0, zubehoer = 0;
  for (const g of d.gebaeude) {
    if (mehrere) zeilen.push({ zellen: [s(g.name), '', '', '', ''], art: 'titel' });
    for (const x of geschosseVon(d, g, s(g.id))) {
      const rs = d.raeume.filter((r) => s(r.geschoss) === s(x.id)).sort((a, b) => s(a.nummer).localeCompare(s(b.nummer), 'de', { numeric: true }) || s(a.name).localeCompare(s(b.name), 'de'));
      if (!rs.length) continue;
      zeilen.push({ zellen: [s(x.name), '', '', '', ''], art: 'titel' }); let gw = 0, gz = 0;
      for (const r of rs) {
        const rf = raumflaeche(r, x); if (!rf) { hinweise.push(`${s(r.name)} (${s(x.name)}): Fläche fehlt.`); continue; }
        const { f, faktor, grund, halb, niedrig, angerechnet } = rf;
        const abzug = faktor === 1 && (halb || niedrig) ? ` (davon ${halb ? `${zahlFest(halb, 2)} m² zur Hälfte` : ''}${halb && niedrig ? ', ' : ''}${niedrig ? `${zahlFest(niedrig, 2)} m² nicht` : ''})` : '';
        zeilen.push({ zellen: [s(r.name), s(r.nutzung), zahlFest(f, 2), faktor === 0 ? 'Zubehör' : faktor < 1 ? `× ${faktor.toLocaleString('de-DE')}` : abzug ? 'Schräge' : 'voll', zahlFest(angerechnet, 2)] });
        if (abzug) zeilen.push({ zellen: [grund + abzug, '', '', '', ''], art: 'hinweis' });
        if (faktor === 0) gz += f; else gw += angerechnet;
      }
      wohn += gw; zubehoer += gz; zeilen.push({ zellen: [`Summe ${s(x.name)}`, '', '', gz ? `Zubehör ${zahlFest(gz, 2)}` : '', zahlFest(gw, 2)], art: 'summe' });
    }
    const angabe = n(g.wohnflaeche); if (angabe != null && wohn && Math.abs(angabe - wohn) > Math.max(1, wohn * 0.02)) hinweise.push(`${s(g.name)}: am Gebäude steht eine Wohn-/Nutzfläche von ${zahlFest(angabe, 2)} m², die Räume ergeben ${zahlFest(wohn, 2)} m².`);
  }
  if (!zeilen.length) hinweise.push('Keine Räume im Gebäudemodell – die Wohnfläche braucht das Raumbuch (Grundriss einlesen oder Räume anlegen).');
  zeilen.push({ zellen: ['Wohnfläche nach WoFlV gesamt', '', '', zubehoer ? `Zubehör ${zahlFest(zubehoer, 2)}` : '', zahlFest(wohn, 2)], art: 'summe' });
  return { titel: 'Wohn- und Zubehörflächen nach der Wohnflächenverordnung', spalten: [{ titel: 'Raum' }, { titel: 'Nutzung' }, { titel: 'Grundfläche m²', rechts: true, breite: 22 }, { titel: 'Anrechnung', rechts: true, breite: 22 }, { titel: 'Wohnfläche m²', rechts: true, breite: 22 }], zeilen, hinweise };
}

/** Vollgeschoss nach § 2 Abs. 6 BauO NRW 2018: oberirdisch, lichte Höhe ≥ 2,30 m über mehr als drei Viertel der Grundfläche des darunterliegenden Geschosses. */
export function vollgeschoss(x: Werte, darunter: Werte | undefined): { ist: boolean; text: string } {
  if (!oberirdisch(x)) return { ist: false, text: 'Kellergeschoss' };
  const f = flaecheVon(x.flaeche), f230 = flaecheVon(x.flaeche_230) ?? f, bezug = darunter && oberirdisch(darunter) ? flaecheVon(darunter.flaeche) : f;
  if (f == null || f230 == null || bezug == null) return { ist: false, text: 'Fläche fehlt' };
  const grenze = bezug * 0.75;
  if (f230 > grenze) return { ist: true, text: `${zahlFest(f230, 2)} m² ≥ 2,30 m > ¾ von ${zahlFest(bezug, 2)} m² (${zahlFest(grenze, 2)} m²)` };
  return { ist: false, text: `${zahlFest(f230, 2)} m² ≥ 2,30 m ≤ ¾ von ${zahlFest(bezug, 2)} m² (${zahlFest(grenze, 2)} m²)` };
}

/** Die Geschosse nach Ebenen, von unten: Haus und Anbau auf derselben Ebene sind zusammen ein Geschoss (29.12.2026 – vorher maß sich der Anbau am
 *  Geschoss daneben, und das Geschoss darüber am Anbau statt am Haus). Ohne Ebene steht jedes für sich. */
function ebenenVon(ge: Werte[]): { teile: Werte[]; ganz: Werte }[] {
  const L: { teile: Werte[]; ganz: Werte }[] = [];
  for (const x of ge) { const l = L.at(-1); if (l && n(x.ebene) != null && n(l.ganz.ebene) === n(x.ebene)) l.teile.push(x); else L.push({ teile: [x], ganz: x }); }
  const zusammen = (t: Werte[], feld: (x: Werte) => number | null) => (t.some((x) => feld(x) == null) ? null : rund2(summe(t.map((x) => feld(x)!))));
  return L.map(({ teile, ganz }) => (teile.length < 2 ? { teile, ganz } : { teile, ganz: { ebene: ganz.ebene ?? null, flaeche: zusammen(teile, (x) => flaecheVon(x.flaeche)), flaeche_230: zusammen(teile, (x) => flaecheVon(x.flaeche_230) ?? flaecheVon(x.flaeche)) } }));
}

/** Maß der baulichen Nutzung: Vollgeschosse, Geschossfläche und GFZ, überbaute Grundfläche und GRZ (§§ 19, 20 BauNVO). */
export function nutzung(d: Modelldaten): Berechnung {
  const mehrere = d.gebaeude.length > 1, zeilen: Zeile[] = [], hinweise: string[] = []; let gf = 0, ueberbaut = 0, vollgeschosse = 0;
  for (const g of d.gebaeude) {
    const ge = geschosseVon(d, g, s(g.id)); if (mehrere) zeilen.push({ zellen: [s(g.name), '', '', ''], art: 'titel' });
    let groesstes = 0;
    ebenenVon(ge).forEach(({ teile, ganz }, i, L) => {
      const v = vollgeschoss(ganz, L[i - 1]?.ganz); if (v.ist) vollgeschosse++;
      if (oberirdisch(ganz)) groesstes = Math.max(groesstes, summe(teile.map((x) => flaecheVon(x.flaeche) ?? 0)));
      for (const x of teile) { const f = flaecheVon(x.flaeche) ?? 0; if (v.ist) gf += f; zeilen.push({ zellen: [s(x.name), f ? zahlFest(f, 2) : '–', v.ist ? 'ja' : 'nein', teile.length > 1 ? `Ebene zusammen: ${v.text}` : v.text] }); }
    });
    ueberbaut += n(g.grundflaeche) ?? groesstes;
    if (n(g.grundflaeche) == null && groesstes) hinweise.push(`${s(g.name)}: überbaute Grundfläche aus dem größten oberirdischen Geschoss (${zahlFest(groesstes, 2)} m²) – am Gebäude lässt sie sich genau eintragen.`);
  }
  zeilen.push({ zellen: ['Geschossfläche GF (Vollgeschosse)', zahlFest(gf, 2), String(vollgeschosse), ''], art: 'summe' });
  const grund = n(d.projekt.flaeche), neben = n(d.projekt.versiegelt) ?? 0;
  if (grund) {
    zeilen.push({ zellen: ['Grundstücksfläche', zahlFest(grund, 2), '', 'aus den Projektdaten'] });
    zeilen.push({ zellen: ['Geschossflächenzahl GFZ', zahlFest(gf / grund, 3), '', `${zahlFest(gf, 2)} m² / ${zahlFest(grund, 2)} m²`], art: 'summe' });
    zeilen.push({ zellen: ['Überbaute Grundfläche', zahlFest(ueberbaut, 2), '', ''] });
    zeilen.push({ zellen: ['Grundflächenzahl GRZ', zahlFest(ueberbaut / grund, 3), '', `${zahlFest(ueberbaut, 2)} m² / ${zahlFest(grund, 2)} m²`], art: 'summe' });
    if (neben) zeilen.push({ zellen: ['GRZ mit Zufahrten, Stellplätzen, Nebenanlagen (§ 19 Abs. 4 BauNVO)', zahlFest((ueberbaut + neben) / grund, 3), '', `${zahlFest(ueberbaut + neben, 2)} m² / ${zahlFest(grund, 2)} m²`], art: 'summe' });
  } else hinweise.push('Grundstücksfläche fehlt in den Projektdaten (Grundstück) – ohne sie keine GRZ/GFZ.');
  const bplan = s(d.projekt.bplan); if (bplan) hinweise.push(`Zulässig nach Bebauungsplan „${bplan}“ – die Festsetzungen (GRZ, GFZ, Zahl der Vollgeschosse) bitte daneben halten.`);
  return { titel: 'Maß der baulichen Nutzung (GRZ, GFZ, Vollgeschosse)', spalten: [{ titel: 'Geschoss' }, { titel: 'Fläche m²', rechts: true, breite: 22 }, { titel: 'Vollgeschoss', rechts: true, breite: 20 }, { titel: 'Nachweis § 2 Abs. 6 BauO NRW' }], zeilen, hinweise };
}

/** Stellplatzbedarf: Wohnungen × Schlüssel der örtlichen Stellplatzsatzung (Projektdaten), gegen die vorhandenen Stellplätze. */
export function stellplaetze(d: Modelldaten): Berechnung {
  const we = summe(d.gebaeude.map((g) => n(g.einheiten) ?? 0)), schluessel = n(d.projekt.stellplatz_je_we) ?? 1, vorhanden = n(d.projekt.stellplaetze);
  const noetig = Math.ceil(rund2(we * schluessel)), zeilen: Zeile[] = [], hinweise: string[] = [];
  zeilen.push({ zellen: ['Wohnungen (Gebäudemodell)', String(we)] });
  zeilen.push({ zellen: ['Stellplätze je Wohnung (örtliche Satzung)', schluessel.toLocaleString('de-DE')] });
  zeilen.push({ zellen: ['Notwendige Stellplätze', String(noetig)], art: 'summe' });
  if (vorhanden == null) hinweise.push('Vorhandene Stellplätze fehlen in den Projektdaten (Grundstück).');
  else { zeilen.push({ zellen: ['Nachgewiesene Stellplätze', String(vorhanden)] }); zeilen.push({ zellen: [vorhanden >= noetig ? 'Der Stellplatzbedarf ist gedeckt.' : `Es ${noetig - vorhanden === 1 ? 'fehlt' : 'fehlen'} ${anzahlText(noetig - vorhanden, 'Stellplatz', 'Stellplätze')}.`, ''], art: 'hinweis' }); }
  if (!we) hinweise.push('Keine Wohnungen im Gebäudemodell (Einheiten am Gebäude) – bei Nichtwohngebäuden gilt der Schlüssel der Satzung je Nutzung.');
  return { titel: 'Stellplatznachweis', spalten: [{ titel: '' }, { titel: 'Anzahl', rechts: true, breite: 20 }], zeilen, hinweise };
}

/** Regenrückhaltung (wie bisher gerechnet): versiegelte Fläche = überbaut + Zufahrten; gefordert 15 l je m², Abfluss 0,5 l/s je 200 m². */
export function regen(d: Modelldaten): Berechnung {
  const grund = n(d.projekt.flaeche), neben = n(d.projekt.versiegelt) ?? 0, zeilen: Zeile[] = [], hinweise: string[] = [];
  const ueberbaut = summe(d.gebaeude.map((g) => n(g.grundflaeche) ?? Math.max(0, ...geschosseVon(d, g, s(g.id)).filter(oberirdisch).map((x) => flaecheVon(x.flaeche) ?? 0))));
  // gemessen wird an den Werten, wie sie dastehen
  const versiegelt = rund2(ueberbaut + neben), noetig = rund2(versiegelt * 15), hoechstens = rundAuf(versiegelt * 0.5 / 200, 3), rueck = n(d.projekt.regen_volumen), abfluss = n(d.projekt.regen_abfluss);
  if (grund) zeilen.push({ zellen: ['Grundstücksfläche', zahlFest(grund, 2), 'm²'] });
  zeilen.push({ zellen: ['Gebäudefläche (überbaut)', zahlFest(ueberbaut, 2), 'm²'] });
  zeilen.push({ zellen: ['Zufahrten, Stellplätze, Wege', zahlFest(neben, 2), 'm²'] });
  zeilen.push({ zellen: ['Versiegelte Fläche', zahlFest(versiegelt, 2), 'm²'], art: 'summe' });
  zeilen.push({ zellen: ['Rückhaltung gefordert (15 l je m²)', zahlFest(noetig, 2), 'l'] });
  if (rueck != null) zeilen.push({ zellen: ['Rückhaltung nach Anlage', zahlFest(rueck, 2), 'l'] }); else hinweise.push('Rückhaltevolumen der Anlage fehlt in den Projektdaten (Grundstück).');
  zeilen.push({ zellen: ['Höchste Abflussmenge (0,5 l/s je 200 m²)', zahlFest(hoechstens, 3), 'l/s'] });
  if (abfluss != null) zeilen.push({ zellen: ['Abfluss der Anlage (Drossel)', zahlFest(abfluss, 3), 'l/s'] });
  const ok = rueck != null && rueck >= noetig && (abfluss == null || abfluss <= hoechstens);
  if (rueck != null) zeilen.push({ zellen: [ok ? 'Rückhaltung und Abfluss sind eingehalten.' : 'Rückhaltung oder Abfluss reichen nicht.', '', ''], art: 'hinweis' });
  hinweise.push('15 l/m² und 0,5 l/s je 200 m² sind die Werte, mit denen das Büro bisher gerechnet hat – maßgeblich ist die Entwässerungssatzung der Gemeinde.');
  return { titel: 'Regenrückhaltung und Abflussmenge', spalten: [{ titel: '' }, { titel: 'Wert', rechts: true, breite: 22 }, { titel: '', breite: 10 }], zeilen, hinweise };
}

/** Die Kennzahlen für den Antrag in einem Griff (Vorschläge für Vorhaben & Kenndaten). */
export function kennzahlen(d: Modelldaten): { bri: number | null; wohnflaeche: number | null; bgf: number | null; vollgeschosse: number | null } {
  if (!d.gebaeude.length) return { bri: null, wohnflaeche: null, bgf: null, vollgeschosse: null };
  const r1 = (v: number) => rundAuf(v, 1);
  let briS = 0, bgfS = 0, voll = 0;
  for (const g of d.gebaeude) { const ge = geschosseVon(d, g, s(g.id)); for (const x of ge) { bgfS += flaecheVon(x.flaeche) ?? 0; briS += geschossBri(x) ?? 0; }
    ebenenVon(ge).forEach(({ ganz }, i, L) => { if (vollgeschoss(ganz, L[i - 1]?.ganz).ist) voll++; }); }
  let wohn = 0, hat = false;
  for (const r of d.raeume) { const rf = raumflaeche(r, d.geschosse.find((x) => s(x.id) === s(r.geschoss))); if (!rf) continue; hat = true; wohn += rf.angerechnet; }
  return { bri: briS ? r1(briS) : null, bgf: bgfS ? r1(bgfS) : null, wohnflaeche: hat && wohn ? r1(wohn) : null, vollgeschosse: voll || null };
}

export const BERECHNUNGEN = [{ id: 'bri', titel: 'Brutto-Rauminhalt', rechnen: bri }, { id: 'wohnflaeche', titel: 'Wohn- und Zubehörflächen', rechnen: wohnflaeche },
  { id: 'nutzung', titel: 'GRZ, GFZ, Vollgeschosse', rechnen: nutzung }, { id: 'stellplaetze', titel: 'Stellplatznachweis', rechnen: stellplaetze }, { id: 'regen', titel: 'Regenrückhaltung', rechnen: regen }] as const;

const alsTabelle = (b: Berechnung): DruckTabelle[] => [{ titel: b.titel, spalten: b.spalten, zeilen: b.zeilen.map((z) => (z.art === 'summe' ? { zellen: z.zellen, art: 'summe' as const } : z.art === 'hinweis' ? { zellen: z.zellen, art: 'hinweis' as const } : z.art === 'titel' ? { zellen: z.zellen, art: 'titel' as const } : { zellen: z.zellen })) },
  ...(b.hinweise.length ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: b.hinweise.map((h) => ({ zellen: [h], art: 'hinweis' as const })) }] : [])];

// Gebäudemodell in der gültigen Version des Projekts (wie die Kenndaten des Antrags) – Geschosse und Räume über ihr Gebäude bzw. Geschoss
const BRAUCHT: Druckquelle['braucht'] = [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'version', feld: 'projekt', wert: 'projekt' },
  { objekt: 'gebaeude', feld: 'version', aus: { objekt: 'version', feld: 'id' } }, { objekt: 'geschoss', feld: 'gebaeude', aus: { objekt: 'gebaeude', feld: 'id' } }, { objekt: 'raum', feld: 'geschoss', aus: { objekt: 'geschoss', feld: 'id' } }, { objekt: 'beleg', feld: 'projekt', wert: 'projekt' }];
// Was geplant nicht mehr da ist (altes Dachgeschoss unter einer Aufstockung, ein aufgelöster Raum), zählt nicht: Der Antrag beschreibt das fertige Haus (29.12.2026).
// Nur belegte Maße: Was das Programm geschätzt hat (Geschosse aus den Angaben zum Gebäude, ohne Plan), steht hier leer da – die Berechnung sagt, dass es fehlt.
const lebend = (z: Geholt[], stufe: (beleg: string) => unknown = () => null): Werte[] => z.filter((x) => !x.werte.geloescht && x.werte.zustand !== 'abbruch').map((x) => ({ ...Object.fromEntries(Object.entries(x.werte).filter(([feld]) => !nurGeschaetzt(x, feld, stufe) || !MASSE.has(feld))), id: x.id }));
const MASSE = new Set(['flaeche', 'hoehe', 'bgf', 'bri', 'grundflaeche', 'wohnflaeche']);
/** Die gültige Gebäudemodell-Version des Projekts (sonst die erste). */
export const modellVersion = (hole: Hole, projekt: string): string | undefined => {
  const v = lebend(hole('version', 'projekt', projekt)).filter((x) => x.bereich === 'gebaeudemodell'); return s((v.find((x) => x.gueltig) ?? v[0])?.id) || undefined;
};
export const modelldaten = (hole: Hole, projekt: string): Modelldaten => {
  const p = hole('projekt', 'id', projekt)[0]?.werte ?? {}, v = modellVersion(hole, projekt), stufen = new Map(hole('beleg', 'projekt', projekt).map((b) => [b.id, b.werte.stufe])), stufe = (id: string) => stufen.get(id), gebaeude = v ? lebend(hole('gebaeude', 'version', v), stufe) : [];
  const geschosse = gebaeude.flatMap((g) => lebend(hole('geschoss', 'gebaeude', s(g.id)), stufe)), raeume = geschosse.flatMap((x) => lebend(hole('raum', 'geschoss', s(x.id)), stufe));
  return { projekt: p, gebaeude, geschosse, raeume };
};
export const DRUCKQUELLEN: Record<string, Druckquelle> = Object.fromEntries(BERECHNUNGEN.map((b) => [`bauantrag.${b.id}`, {
  braucht: BRAUCHT, tabellen: (hole, e): DruckTabelle[] => alsTabelle(b.rechnen(modelldaten(hole, s(e.werte.projekt)))),
} satisfies Druckquelle]));
