// Der Sockel zu einer neuen Fassadendämmung (sockel.ts; Entscheidung von Matthias, 26.12.2026): Er zählt von selbst mit und lässt sich abschalten; mit Keller kommt er
// dazu, ohne Keller geht er von der Fassadendämmung ab. Preise sind erfunden (je Position 1).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import { arbeitVon } from '../src/module/bauzeitenplan/arbeiten';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { sollAus } from '../src/module/gebaeudewissen/generator';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, OGD, annahmeWerte, annahmenAus, eigeneZeilen, hausAus, katalogAus, vorlagenAus, type KatPos } from '../src/module/gebaeudewissen/haus';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { HOEHE, LEIBUNG, LEIBUNG_JE_M2, SOCKEL, VORLAGE_SOCKEL, leibungVon, sockelLagen } from '../src/module/gebaeudewissen/sockel';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, reich, stoff, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte));
const o = (t: string, code: string, faktor = 1, std = false) => ({ k: t, t, teile: [[code, faktor]] as [string, number][], ...(std ? { std } : {}) });
const sockel = { fest: [['ABD', 1.7]] as [string, number][], schichten: [{ name: 'Sockeldämmung', optionen: [o('XPS im WDVS 12 cm', 'XPS12', 1, true), o('XPS im WDVS 16 cm', 'XPS16', 1, true), o('ohne Dämmung, Zementsockelputz', 'PUTZ')] }, { name: 'Oberfläche', optionen: [{ k: '', t: 'Putz im System', teile: [], std: true }] }, { name: 'Abschluss', optionen: [o('Sockelprofil', 'PROFIL', 1.7, true)] }] };
const vorlagen = (mit: boolean) => vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...(mit ? [{ code: VORLAGE_SOCKEL, aufbau: JSON.stringify(sockel) }] : [])] as Werte[]).vorlagen!;
const codes = (lb: boolean) => [...(lb ? [LEIBUNG] : []), 'ABD', 'XPS12', 'XPS16', 'PUTZ', 'PROFIL', GERUEST, BANK_SCHMAL, BANK_BREIT, ...Object.values(OGD), ...[vorlageWdvs, vorlageRueckbau].flatMap((v) => [...v.fest.map(([c]) => c), ...v.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c)))])];
const katalog = (mit = true, lb = true) => katalogAus({ positionen: new Map(codes(lb).map((code): [string, KatPos] => [code, { code, kurz: code, lambda: 0.032, einheit: 'm²', von: 1, mittel: 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }])), vorlagen: vorlagen(mit), bestand: { wand: reich }, haeufigkeiten: HK, baustoffe: { ...RECHENWERTE, hb: stoff('Hohlblock', 0.7), ks: stoff('Kalksandstein', 0.7), verblender: stoff('Verblender', 0.9) } }, bauzeit('1958–1968'))!;
const haus: Werte = { nutzung: 'efh', geschosszahl: 2, grundflaeche: 80, dach_oben: 'kalt', dachform: 'sattel', nachbarn: 'frei', keller: 'ohne' };
function rechne(g: Werte, cm: number, sagt: string | null = null, k = katalog()) {
  const belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]), z = (eigenschaft: string, w: string | number, zustand = 'ziel') => ({ id: randomUUID() as string, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'E' } as Werte });
  const zeilen = [z('baujahr', '1958–1968', 'bestand'), z('bauart', 'einschalig', 'bestand'), z('gedaemmt', 'nein', 'bestand'), ...(cm ? [z('daemmung_cm', cm)] : []), ...(sagt ? [z(SOCKEL, sagt)] : [])];
  for (const gr of annahmenAus(g, 'H', eigeneZeilen(zeilen, belege), k.bestand, HK)) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte('H', x, gr.kennung) }); }
  const h = hausAus(g, 'H', zeilen, belege, k.bestand, HK)!, d = durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256), soll = sollAus('G', d.bauteile, { baustoffId: () => null, lambda: () => null }, h.planTeile, d.bestand, h.flaechenBeleg);
  const l = (kennung: string) => soll.leistungen.find((x) => x.kennung === kennung);
  return { h, d, soll, sockel: l('gw:sockel'), leibung: l('gw:leibung'), eg: l('gw:wand.geschoss:0:herstellen'), og: l('gw:wand.geschoss:1:herstellen'), wand: soll.bauteile.find((b) => b.kennung === 'gw:wand.geschoss:0:ziel') };
}

test('Sockel ohne Keller: der unterste Streifen der Erdgeschosswand – er kommt aus seiner Vorlage, die Fassadendämmung wird um ihn kleiner', () => {
  const r = rechne(haus, 16), eg = r.d.bauteile.find((b) => b.element === 'wand.geschoss:0')!, hoehe = r.h.geschosse.find((x) => x.ebene === 0)!.hoehe, m2 = (eg.brutto! / hoehe) * HOEHE;
  assert.ok(Math.abs(Number(r.sockel!.werte.menge) - m2) < 0.01 && m2 > 10); assert.equal(r.sockel!.kg, '335'); assert.match(String(r.sockel!.werte.name), /angenommen/); assert.equal(r.sockel!.belege!.menge, null);
  assert.ok(Math.abs(Number(r.eg!.werte.menge) - (eg.flaeche - m2)) < 0.02); assert.match(String(r.eg!.werte.rechenweg), /− Sockel/); assert.ok(Math.abs(Number(r.wand!.werte.menge) - eg.flaeche) < 0.02, 'das Bauteil selbst behält seine Fläche');
  assert.doesNotMatch(String(r.og!.werte.rechenweg), /Sockel/, 'nur im Erdgeschoss');
  const menge = (code: string) => r.d.lv.amBauteil.find((x) => x.code === code)?.menge ?? 0; assert.ok(Math.abs(menge('XPS16') - m2) < 0.01 && Math.abs(menge('ABD') - 1.7 * m2) < 0.01 && Math.abs(menge('PROFIL') - 1.7 * m2) < 0.01 && !menge('XPS12'));
  // was der Assistent rechnet, steht auch in den Leistungen: Preis je Position 1
  const teile = new Map(r.soll.aufbauten.map((a) => [a.kennung, a.schichten.flatMap((s) => (s.werte.teile ? (JSON.parse(String(s.werte.teile)) as [string, number][]) : [])).reduce((n, [, f]) => n + f, 0)]));
  assert.ok(Math.abs(r.soll.leistungen.filter((x) => x.kennung.startsWith('gw:')).reduce((n, x) => n + Number(x.werte.menge) * (teile.get(x.aufbau!) ?? 0), 0) - r.d.kosten!.mitte) < 0.5);
  assert.ok(r.d.wahrscheinlichste!.schritte.some((s) => s.name === 'Sockel dämmen und abdichten' && s.tage > 0));
});

test('Sockel mit Keller: Er liegt unter der Fassade und kommt dazu – die Fassadendämmung bleibt, wie sie ist', () => {
  const r = rechne({ ...haus, keller: 'gemauert', kellernutzung: 'nutz' }, 16), eg = r.d.bauteile.find((b) => b.element === 'wand.geschoss:0')!; assert.equal(r.h.aussagen.find((x) => x.eigenschaft === 'sockel_lage')!.wert, 'darunter');
  assert.ok(Math.abs(Number(r.eg!.werte.menge) - eg.flaeche) < 0.02); assert.equal(eg.sockel!.ab, 0); assert.ok(Number(r.sockel!.werte.menge) > 10); assert.match(String(r.sockel!.werte.rechenweg), /über dem Keller/);
});

test('Sockel abgeschaltet, ohne neue Dämmung oder ohne Vorlage: keiner – die fehlende Vorlage steht als Lücke da', () => {
  const an = rechne(haus, 16), aus = rechne(haus, 16, 'nein'), eg = aus.d.bauteile.find((b) => b.element === 'wand.geschoss:0')!; assert.equal(aus.sockel, undefined); assert.ok(Math.abs(Number(aus.eg!.werte.menge) - eg.flaeche) < 0.02); assert.ok(aus.d.kosten!.mitte !== an.d.kosten!.mitte);
  assert.ok(rechne(haus, 16, 'ja').sockel); const ohne = rechne(haus, 0); assert.equal(ohne.sockel, undefined); assert.ok(!ohne.h.aussagen.some((x) => x.eigenschaft.startsWith('sockel')));
  const alt = rechne(haus, 16, null, katalog(false)); assert.equal(alt.sockel, undefined); assert.ok(alt.d.kosten && alt.d.luecken.some((x) => x.includes(VORLAGE_SOCKEL))); assert.ok(Math.abs(Number(alt.eg!.werte.menge) - alt.d.bauteile.find((b) => b.element === 'wand.geschoss:0')!.flaeche) < 0.02, 'ohne Sockel wird auch nichts abgezogen');
});

test('Sockeldämmung passend zur Fassade: nie dicker als sie; seine Abdichtung gehört zur Arbeit an der Fassade', () => {
  const k = { vorlagen: { sockel } }, dick = (cm: number) => sockelLagen(k, cm).find((x) => /dämm/i.test(x.name))?.teile[0]![0]; assert.deepEqual([10, 12, 14, 16, 24, 0].map(dick), ['XPS12', 'XPS12', 'XPS12', 'XPS16', 'XPS16', undefined]);
  assert.equal(arbeitVon('018.03 Sockel, Balkone, Fugen', '335'), 'wdvs'); assert.equal(arbeitVon('018.01 Abdichtung', '335'), 'keller_abd');
});

test('Leibungen zur Fassadendämmung: nach Länge, zwei Seiten und Sturz – ohne einzelne Fenster aus der Fensterfläche, als eigene Leistung', () => {
  assert.equal(leibungVon(1.2, 1.5), 4.2);
  const r = rechne(haus, 16), fenster = r.h.aussagen.filter((a) => a.eigenschaft === 'leibung_m' && Number(a.wert) > 0), summe = fenster.reduce((s, a) => s + Number(a.wert), 0);
  assert.ok(fenster.length === 2 && summe > 20, 'je Wand mit Fenstern eine Angabe'); assert.ok(fenster.every((a) => a.stufe === 'D'), 'geschätzt aus der Fensterfläche');
  assert.ok(Math.abs(Number(r.leibung!.werte.menge) - summe) < 0.05); assert.equal(r.leibung!.kg, '335'); assert.equal(r.leibung!.werte.einheit, 'm'); assert.equal(r.leibung!.belege!.menge, null);
  assert.ok(Math.abs((r.d.lv.amBauteil.find((x) => x.code === LEIBUNG)?.menge ?? 0) - summe) < 0.05);
  assert.ok(Math.abs(LEIBUNG_JE_M2 - 2.25) < 0.01);
  assert.equal(rechne(haus, 0).leibung, undefined, 'ohne neue Dämmung keine Leibungen');
});

test('Fehlt die Leibungsdämmung in den Baudaten, zählt sie nicht – und das steht als Lücke da', () => {
  const r = rechne(haus, 16, null, katalog(true, false));
  assert.equal(r.leibung, undefined); assert.ok(r.d.luecken.some((x) => /Leibung/.test(x)));
});
