// Terminplan aus dem Gebäudemodell (Entscheidungen von Matthias, 24.12.2026): ein Balken ist die Arbeit eines Gewerks, Dauer = Stunden der Positionen ÷ (Leute × 8),
// Reihenfolge und Trocknung aus dem Leistungskatalog; der Plan folgt dem Modell, was von Hand gesetzt ist, bleibt. Gerechnet auf erfundenen Bauteilen.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Vorlage } from '../src/kern/befehl';
import type { Werte } from '../src/kern/modell';
import { ARBEITEN, DAZU_AB_WERK, EIGENE_FOLGE, REGEL_DACH, arbeitVon } from '../src/module/bauzeitenplan/arbeiten';
import { AUS_MODELL, planAusModell, planPositionen, planquelleAus, tageAus, type Modellzeilen, type Plansoll } from '../src/module/bauzeitenplan/ausmodell';
import { alsGefuehrt, leuteSetzen, planEntfallen, planFolgen, planGesehen, planVorher, type Gefuehrt } from '../src/module/bauzeitenplan/planfolgen';

type E = { id: string; werte: Werte };
const KATALOG: { werte: Werte }[] = (JSON.parse(readFileSync(new URL('./daten/leistungen.json', import.meta.url), 'utf8')).eintraege as { schluessel: string; werte: Werte }[]).map((e) => ({ werte: { ...e.werte, kennung: e.schluessel } }));
/** Nummer, Gruppe der Positionsdatenbank, Kurztext, Stunden je Einheit */
const POS: Record<string, Werte> = Object.fromEntries(([['PUTZ', '023.02.010', 'Innenputz', 0.4], ['EST', '025.02.010', 'Zementestrich', 0.2], ['FLI', '024.02.010', 'Bodenfliesen', 1], ['MAL', '034.02.010', 'Dispersionsanstrich', 0.1], ['D16', '023.04.010', 'WDVS EPS 032, 16 cm', 0.8], ['D20', '023.04.020', 'WDVS EPS 032, 20 cm', 1], ['RIE', '023.04.040', 'Brandriegel Mineralwolle im EPS-WDVS, Höhe 20 cm', 0.1],
  ['DACH', '020.01.010', 'Dachdeckung Betondachstein', 0.8], ['GER', '001.01.010', 'Fassadengerüst', 0.15], ['OHNE', '027.05.010', 'ohne Zeitansatz', 0], ['VOR', '001.01.020', 'Gerüst vorhalten', 0.5, 'm²Wo']] as [string, string, string, number, string?][]).map(([code, gruppe, kurz, stunden, einheit]) => [code, { code, gruppe, kurz, stunden, ...(einheit ? { einheit } : {}) }]));
const ANBAU = '11111111-1111-4111-8111-111111111111';
/** Ein kleines Haus: Räume mit Putz, Estrich, Fliesen, Anstrich; auf Wunsch gedämmt, mit Anbau. */
function modell(o: { dach?: number; fassade?: number; daemmung?: string | null; anbau?: boolean; ohneFliesen?: boolean; putz?: number; riegel?: boolean; vorhalten?: 'dazu' | 'allein' } = {}): Modellzeilen {
  const aufbauten: E[] = [], bauteile: E[] = [], b = (id: string, name: string, kg: string, art: string, menge: number, codes: string[], teil?: string) => {
    aufbauten.push({ id: `a-${id}`, werte: { name, vorlage: `${kg}.01`, teile: JSON.stringify(codes.map((c) => [c, 1])) } });
    bauteile.push({ id, werte: { name, art, menge, einheit: 'm2', aufbau: `a-${id}`, zustand: 'neu', kennung: teil ? `gw:neu.${id}@${teil}:ziel` : '', geschoss: 'eg' } }); };
  b('wand', 'Innenwände putzen', '345', 'sonstiges', o.putz ?? 200, ['PUTZ']); b('anstrich', 'Anstrich', '345', 'sonstiges', 300, ['MAL']); b('estrich', 'Estrich', '353', 'sonstiges', 100, ['EST']);
  if (!o.ohneFliesen) b('fliesen', 'Fliesen', '353', 'sonstiges', 20, ['FLI']);
  if (o.daemmung !== null) { b('daemm', 'Außenwand dämmen', '335', 'aussenwand', o.fassade ?? 100, [o.daemmung ?? 'D16', ...(o.riegel ? ['RIE'] : [])]); b('ger', 'Gerüst', '392', 'sonstiges', 200, o.vorhalten === 'allein' ? ['VOR'] : ['GER', ...(o.vorhalten ? ['VOR'] : [])]); }
  if (o.anbau) { b('awand', 'Innenputz Anbau', '345', 'sonstiges', 50, ['PUTZ'], ANBAU); b('aestrich', 'Estrich Anbau', '353', 'sonstiges', 40, ['EST'], ANBAU); }
  if (o.dach) b('dach', 'Dach decken', '363', 'dach', o.dach, ['DACH']);
  b('nichts', 'Schließanlage', '344', 'sonstiges', 1, ['OHNE']);
  return { bauteile, leistungen: [], geschosse: [{ id: 'eg', werte: { name: 'EG' } }], raeume: [], aufbauten, schichten: [], gebaeude: [{ id: 'haus', werte: { name: 'Gebäude' } }], teile: o.anbau ? [{ id: ANBAU, werte: { name: 'Anbau', gebaeude: 'haus' } }] : [], kgs: [] };
}
const quelle = (o: Parameters<typeof modell>[0] = {}) => planquelleAus(modell(o), POS, KATALOG);
const plan = (o: Parameters<typeof modell>[0] = {}, dazu = { an: [] as string[], aus: [] as string[] }) => planAusModell(quelle(o), dazu);
const balken = (s: Plansoll, k: string) => s.vorgaenge.find((x) => x.kennung === AUS_MODELL + k)!;
/** Anfang jedes Balkens in Arbeitstagen */
function anfaenge(s: Plansoll): Map<string, number> { const aus = new Map<string, number>(), d = new Map(s.vorgaenge.map((x) => [x.kennung, x.dauer]));
  const an = (k: string, weg: string[] = []): number => { assert.ok(!weg.includes(k), `Kreis: ${[...weg, k].join(' → ')}`); const da = aus.get(k); if (da !== undefined) return da; const w = Math.max(0, ...s.verbindungen.filter((v) => v.nach === k).map((v) => an(v.von, [...weg, k]) + d.get(v.von)!)); aus.set(k, w); return w; };
  for (const x of s.vorgaenge) an(x.kennung); return aus; }

test('Terminplan: Die Dauer ist die Zahl der Stunden, geteilt durch zwei Leute mal acht Stunden – angefangene Tage zählen ganz', () => {
  assert.equal(tageAus(80, 2), 5); assert.equal(tageAus(80.5, 2), 6); assert.equal(tageAus(80, 4), 3); assert.equal(tageAus(1, 2), 1);
  const s = plan(), p = balken(s, 'putz');
  assert.equal(p.stunden, 80); assert.equal(p.leute, 2); assert.equal(p.dauer, 5); assert.equal(p.gewerk, 'Putz');
  assert.deepEqual(p.quellen, [{ id: 'wand', name: 'Innenwände putzen', menge: 200, einheit: 'm²', stunden: 80 }]);
  assert.equal(balken(s, 'geruest').stunden, 20); assert.equal(balken(s, 'geruest_ab').stunden, 10);   // zwei Drittel stellen, ein Drittel abbauen
  assert.deepEqual(s.ohneZeit.map((x) => x.id), ['nichts'], 'ohne Zeitansatz: kein Balken, aber gesagt');
  // Vorhalten (je Woche) läuft neben den Arbeiten her: Es verlängert keinen Balken und gilt nicht als „ohne Zeitansatz“ (25.12.2026: acht Tage „Baustelle einrichten“ für ein Einfamilienhaus)
  assert.equal(balken(plan({ vorhalten: 'dazu' }), 'geruest').stunden, 20); const nur = plan({ vorhalten: 'allein' }); assert.ok(!balken(nur, 'geruest')); assert.deepEqual(nur.ohneZeit.map((x) => x.id), ['nichts']);
  assert.equal(planPositionen(modell()).length, 7);
});
test('Terminplan: Die Reihenfolge folgt dem Leistungskatalog – Putz, Estrich, Trocknung, Fliesen; jede Verbindung nennt ihren Grund, nichts dreht sich im Kreis', () => {
  const s = plan(), a = anfaenge(s), von = (k: string) => a.get(AUS_MODELL + k)!, bis = (k: string) => von(k) + balken(s, k).dauer;
  assert.ok(von('estrich') >= bis('putz')); assert.ok(von('estr_tr') >= bis('estrich')); assert.ok(von('fliesen') >= bis('estr_tr'), 'gefliest wird, wenn der Estrich trocken ist'); assert.ok(von('maler') >= bis('putz_tr'));
  assert.ok(von('wdvs') >= bis('geruest')); assert.ok(von('geruest_ab') >= bis('wdvs')); assert.ok(von('reinig') >= bis('fliesen'));
  assert.equal(von('be'), 0); assert.ok(s.verbindungen.every((v) => v.grund.length > 5));
  assert.equal(balken(s, 'wdvs').name, 'Fassade dämmen und putzen, 16 cm');
  // die Höhe des Brandriegels ist nicht die Dicke der Dämmung (25.12.2026: Mit 16 cm Dämmung fehlte die Dicke, weil der Riegel 20 cm hoch ist)
  assert.equal(balken(plan({ riegel: true }), 'wdvs').name, 'Fassade dämmen und putzen, 16 cm'); assert.equal(balken(plan({ riegel: true, daemmung: 'D20' }), 'wdvs').name, 'Fassade dämmen und putzen, 20 cm');
  assert.equal(new Set(s.vorgaenge.map((x) => x.kennung)).size, s.vorgaenge.length);
});
test('Terminplan: Trocknung, Reinigung und Abnahme kommen aus dem Katalog dazu, einzeln abschaltbar; Planung nur, wenn jemand sie einschaltet', () => {
  const s = plan(); for (const k of ['be', 'putz_tr', 'estr_tr', 'reinig', 'abn', 'doku']) assert.ok(balken(s, k), k);
  assert.equal(balken(s, 'estr_tr').dauer, 20); assert.equal(balken(s, 'estr_tr').stunden, null); assert.equal(balken(s, 'abn').dauer, 0);
  assert.ok(!s.vorgaenge.some((x) => x.phase.includes('Planung') && x.kennung !== 'modell:abn'), 'keine Planung ab Werk');
  const ohne = plan({}, { an: ['baugen'], aus: ['estr_tr'] }); assert.ok(!balken(ohne, 'estr_tr')); assert.ok(balken(ohne, 'baugen'));
  const a = anfaenge(ohne); assert.ok(a.get('modell:fliesen')! >= a.get('modell:estrich')! + balken(ohne, 'estrich').dauer, 'ohne Trocknung folgen die Fliesen auf den Estrich');
});
test('Terminplan: Ein Gewerk hat einen Trupp – Haus und Anbau stehen getrennt, wo sie zu verschiedenen Zeiten dran sind, sonst in einem Balken', () => {
  const s = plan({ anbau: true }), a = anfaenge(s);
  for (const g of new Set(s.vorgaenge.map((x) => x.gewerk))) { const L = s.vorgaenge.filter((x) => x.gewerk === g && x.stunden).map((x) => [a.get(x.kennung)!, a.get(x.kennung)! + x.dauer]).sort((x, y) => x[0]! - y[0]!); L.forEach((x, i) => assert.ok(!i || x[0]! >= L[i - 1]![1]!, `${g}: zwei Balken zugleich`)); }
  const putz = s.vorgaenge.filter((x) => x.kennung.startsWith('modell:putz') && !x.dazu); assert.equal(putz.reduce((x, y) => x + y.stunden!, 0), 100, 'keine Stunde geht verloren');
  assert.ok(putz.every((x) => x.teil), 'mit Anbau steht dabei, wo');
});
test('Terminplan: Jede Arbeit kennt ihre Leistungen im Katalog, jede Zuordnung führt zu einer Arbeit', () => {
  const da = new Set(KATALOG.map((x) => String(x.werte.kennung))), fehlt: string[] = [];
  for (const [k, a] of Object.entries(ARBEITEN)) for (const id of [...a.kat, ...(a.wie ? [a.wie] : []), ...(a.auch ?? [])]) if (!da.has(id)) fehlt.push(`${k}: ${id}`);
  for (const r of EIGENE_FOLGE) for (const k of [r.auf, ...r.nach]) if (!ARBEITEN[k]) fehlt.push(`Folge ${k}`);
  for (const k of DAZU_AB_WERK) if (!da.has(k)) fehlt.push(`dazu ${k}`);
  assert.deepEqual(fehlt, []);
  assert.equal(arbeitVon('023.02.010', '345'), 'putz'); assert.equal(arbeitVon('023.04.010', '335'), 'wdvs'); assert.equal(arbeitVon('999.99', ''), 'weitere');
});

/** Ein Plan mit Herkunft je Feld, auf den die Befehle wirken. */
function buero() {
  let n = 0; type Z = E & { geloescht?: boolean; h: Record<string, string> };
  const V = new Map<string, Z>(), L = new Map<string, Z>(), zp: E = { id: 'zp', werte: {} };
  const tue = (B: Vorlage[]) => { for (const b of B) { const w = b.werte ?? {}, T = b.objekt === 'vorgang' ? V : L; if (b.objekt === 'zeitplan') { Object.assign(zp.werte, w); continue; }
    if (b.art === 'loeschen') { T.get(b.objektId)!.geloescht = true; if (b.objekt === 'vorgang') for (const l of L.values()) if (l.werte.von === b.objektId || l.werte.nach === b.objektId) l.geloescht = true; continue; }
    const z = T.get(b.objektId) ?? { id: b.objektId, werte: {}, h: {} }; Object.assign(z.werte, w); for (const k of Object.keys(w)) { if (b.herkunft && (!b.herkunftFelder || b.herkunftFelder.includes(k))) z.h[k] = b.herkunft; else delete z.h[k]; } T.set(b.objektId, z); } };
  const mit = (z: Z): Gefuehrt => alsGefuehrt(z, (f) => z.h[f]);
  const lebt = (T: Map<string, Z>) => [...T.values()].filter((z) => !z.geloescht).map(mit), tot = (T: Map<string, Z>) => [...T.values()].filter((z) => z.geloescht);
  const folge = (o: Parameters<typeof modell>[0] = {}) => { const f = planFolgen({ projekt: 'P', version: 'V', zeitplan: zp, vorgaenge: lebt(V), geloescht: tot(V), verbindungen: lebt(L), verbindungenGeloescht: tot(L) }, quelle(o)), b = f.befehle({ neueKennung: () => `n${++n}`, jetzt: '2026-12-24T20:00' }); tue(b); return { ...f, b }; };
  return { zp, V, L, tue, folge, lebt: () => lebt(V), balken: (k: string) => lebt(V).find((v) => v.werte.kennung === AUS_MODELL + k), setze: (k: string, w: Werte) => tue([{ objekt: 'vorgang', art: 'aendern', objektId: [...V.values()].find((v) => !v.geloescht && v.werte.kennung === AUS_MODELL + k)!.id, werte: w }]) };
}
test('Terminplan folgt: der erste Plan steht ohne Meldungen da, gleich gerechnet ist nichts zu tun', () => {
  const b = buero(), r = b.folge(); assert.equal(r.neu.length, b.lebt().length); assert.ok(b.lebt().every((v) => !v.werte.modell_vorher)); assert.equal(b.folge().b.length, 0);
  assert.deepEqual(b.lebt().map((v) => v.werte.reihe), b.lebt().map((_, i) => i + 1));
});
test('Terminplan folgt: aus 16 cm werden 20 – derselbe Balken, neue Dauer, gemerkt was vorher war; „Gesehen“ nimmt die Marke weg', () => {
  const b = buero(); b.folge(); const id = b.balken('wdvs')!.id; const r = b.folge({ daemmung: 'D20' }), w = b.balken('wdvs')!;
  assert.equal(r.sichtbar, true); assert.equal(w.id, id); assert.equal(w.werte.dauer, 7); assert.equal(w.werte.name, 'Fassade dämmen und putzen, 20 cm');
  assert.deepEqual([planVorher(w.werte)!.dauer, planVorher(w.werte)!.name], [5, 'Fassade dämmen und putzen, 16 cm']);
  b.folge({ daemmung: 'D16' }); assert.ok(!b.balken('wdvs')!.werte.modell_vorher, 'wieder wie vorher: keine Meldung');
  b.folge({ daemmung: 'D20' }); b.tue(planGesehen(b.lebt(), b.zp)); assert.ok(!b.balken('wdvs')!.werte.modell_vorher); assert.equal(b.folge({ daemmung: 'D20' }).b.length, 0);
});
test('Terminplan folgt: Was von Hand gesetzt ist, bleibt – Dauer, Leute, Name; ein gelöschter Balken und ein gelöschter Pfeil kommen nicht wieder; Fertiges ändert seine Dauer nicht mehr', () => {
  const b = buero(); b.folge(); b.setze('putz', { dauer: 9 }); b.setze('maler', { name: 'Anstrich in zwei Farben' });
  b.tue([leuteSetzen(b.balken('estrich')!, 4)]); assert.equal(b.balken('estrich')!.werte.dauer, 1); b.setze('fliesen', { fortschritt: 100 });
  b.tue([{ objekt: 'vorgang', art: 'loeschen', objektId: b.balken('reinig')!.id }]); const pfeil = [...b.L.values()].find((l) => !l.geloescht && l.werte.nach === b.balken('wdvs')!.id)!; b.tue([{ objekt: 'verknuepfung', art: 'loeschen', objektId: pfeil.id }]);
  b.folge({ putz: 400 }); b.folge({ putz: 400, daemmung: 'D20' });
  assert.equal(b.balken('putz')!.werte.dauer, 9); assert.equal(b.balken('putz')!.werte.stunden, 160, 'die Stunden sagt weiter das Modell'); assert.equal(b.balken('maler')!.werte.name, 'Anstrich in zwei Farben');
  assert.equal(b.balken('estrich')!.werte.leute, 4); assert.ok(!b.balken('reinig')); assert.ok(![...b.L.values()].some((l) => !l.geloescht && l.werte.kennung === pfeil.werte.kennung)); assert.equal(b.folge({ putz: 400, daemmung: 'D20' }).b.length, 0);
});
test('Terminplan folgt: Was im Modell wegfällt, geht aus dem Plan und kommt mit ihm wieder; hat jemand etwas eingetragen, bleibt es gekennzeichnet stehen', () => {
  const b = buero(); b.folge(); b.folge({ ohneFliesen: true }); assert.ok(!b.balken('fliesen')); assert.deepEqual(planEntfallen(b.zp.werte), [{ name: 'Fliesen', dauer: 2 }]);
  b.folge(); const f = b.balken('fliesen')!; assert.equal(planVorher(f.werte)!.neu, true); b.setze('fliesen', { firma: 'k1' }); b.folge({ ohneFliesen: true }); assert.equal(planVorher(b.balken('fliesen')!.werte)!.weg, true); assert.equal(b.folge({ ohneFliesen: true }).b.length, 0);
  assert.ok(!planGesehen(b.lebt(), b.zp).some((x) => x.objektId === f.id), 'zu entscheiden – „Gesehen“ reicht nicht'); b.folge(); assert.equal(planVorher(b.balken('fliesen')!.werte)?.weg, undefined);
});
test('Terminplan folgt: Eigene Leistungen bleiben, wo sie stehen; Neues kommt hinter seinen Vorgänger, ein eigener Pfeil wird nicht zum Kreis', () => {
  const b = buero(); b.folge({ daemmung: null }); const putz = b.balken('putz')!;
  b.tue([{ objekt: 'vorgang', art: 'anlegen', objektId: 'eigen', werte: { name: 'Küche liefern', dauer: 1, reihe: 2.5, kennung: '' } }, { objekt: 'verknuepfung', art: 'anlegen', objektId: 'le', werte: { von: b.balken('reinig')!.id, nach: 'eigen', art: 'ea', abstand: 0 } }]);
  const vor = b.lebt().sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe)).map((v) => v.id); b.folge(); const nach = b.lebt().sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe)).map((v) => v.id);
  assert.deepEqual(nach.filter((x) => vor.includes(x)), vor, 'nichts springt'); assert.ok(nach.length > vor.length); assert.ok(b.balken('putz')!.id === putz.id);
  const L = [...b.L.values()].filter((l) => !l.geloescht).map((l) => [String(l.werte.von), String(l.werte.nach)]), g = (a: string, weg: string[]): void => { assert.ok(!weg.includes(a), 'Kreis'); for (const [x, y] of L) if (x === a) g(y!, [...weg, a]); }; g(b.balken('be')!.id, []);
});

test('Terminplan: Endreinigung und Abnahme kommen nach allen Arbeiten – auch nach denen, auf die sie im Katalog nicht folgen (25.12.2026: Abnahme vor dem Ende der Fassade)', () => {
  const s = plan({ daemmung: 'D20', putz: 20, fassade: 900 }), an = anfaenge(s), ende = (k: string) => an.get(k)! + s.vorgaenge.find((x) => x.kennung === k)!.dauer;
  const schluss = s.vorgaenge.filter((x) => x.phase === 'Abschluss'), arbeiten = s.vorgaenge.filter((x) => x.stunden != null), abnahme = s.vorgaenge.find((x) => /^Abnahme/.test(x.name))!;
  assert.ok(schluss.length >= 1 && abnahme && arbeiten.length >= 5, schluss.map((x) => x.name).join(', '));
  const letztes = Math.max(...arbeiten.map((x) => ende(x.kennung)));
  for (const x of [...schluss, abnahme]) assert.ok(an.get(x.kennung)! >= letztes, `${x.name} beginnt am Tag ${an.get(x.kennung)}, die Arbeiten enden am Tag ${letztes}`);
  assert.equal(s.tage, Math.max(...s.vorgaenge.map((x) => ende(x.kennung))));
});

test('Terminplan: Innenputz und Installationen beginnen erst unter dem gedeckten Dach – auch beim geneigten Dach (25.12.2026)', () => {
  const s = plan({ daemmung: null, dach: 200 }), an = anfaenge(s), dach = balken(s, 'dach_deck'), putz = balken(s, 'putz');
  assert.ok(dach && putz && an.get(putz.kennung)! >= an.get(dach.kennung)! + dach.dauer, `Putz ab Tag ${an.get(putz.kennung)}, Dach fertig am Tag ${an.get(dach.kennung)! + dach.dauer}`);
  assert.ok(s.verbindungen.some((v) => v.von === dach.kennung && v.grund === 'Erst muss das Dach dicht sein.'));
  // am Plan abschaltbar (Entscheidung von Matthias, 25.12.2026): Dann wartet der Putz nicht mehr auf das Dach
  const ohne = plan({ daemmung: null, dach: 200 }, { an: [], aus: [REGEL_DACH] }), dach2 = balken(ohne, 'dach_deck')!;
  assert.ok(!ohne.verbindungen.some((v) => v.von === dach2.kennung && v.grund === 'Erst muss das Dach dicht sein.' && /putz|_roh/.test(v.nach)));
});
