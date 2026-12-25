// Das LV folgt dem Gebäudemodell (Entscheidungen von Matthias, 24.12.2026): dieselbe Position bleibt mit ihrer Nummer, Eigenes bleibt mit Hinweis, Neues und
// Entfallenes – gerechnet auf Bauteilen, Aufbauten und Schichten wie im Modell
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Vorlage } from '../src/kern/befehl';
import type { Werte } from '../src/kern/modell';
import { alsFreie, eigenerStimmt, entfallenLesen, folgtVonSelbst, gesehen, lvFolgen, modellNehmen, sagtLesen, vorherLesen, type LvStand } from '../src/module/ava/lvfolgen';
import { abgleichen, standVon, teilplan, type LvZeilePlan } from '../src/module/ava/lvplan';
import { zeilenBefehle } from '../src/module/ava/lvzeilen';
import { MODELL, bauteileInsLv, ueberListen, type LvGliederung } from '../src/module/ava/modellplan';

type E = { id: string; werte: Werte };
const P: Record<string, Werte> = Object.fromEntries([['D16', 'WDVS EPS 032, 16 cm', '023 Putz- und Stuckarbeiten', 'WDVS', 109.8], ['D20', 'WDVS EPS 032, 20 cm', '023 Putz- und Stuckarbeiten', 'WDVS', 118.4], ['OP', 'Oberputz mineralisch, 2 mm', '023 Putz- und Stuckarbeiten', 'Oberputz', 21.9],
  ['GR', 'Fassadengerüst', '001 Gerüstarbeiten', 'Gerüst', 9.5], ['SO', 'Sockelputz', '023 Putz- und Stuckarbeiten', 'Sockel', 45]].map(([code, kurz, bereich, gruppe, ep]) => [code as string, { code, kurz, langtext: `${String(kurz)} – Langtext`, einheit: 'm²', bereich, gruppe, ep } as Werte]));
const LEISTUNG: LvGliederung = { bloecke: 'leistung', ebenen: 'gliederung', titel: 'kg' }, AUFBAU: LvGliederung = { bloecke: 'aufbau', ebenen: 'gliederung', titel: 'kg' };
/** Zwei Außenwände mit WDVS und Oberputz, ein Gerüst; `daemmung`: welche Position die Dämmschicht trägt. */
const plan = (o: { daemmung?: string; menge?: number; sockel?: boolean; ohneGeruest?: boolean; g?: LvGliederung; stufen?: Record<string, string> } = {}): LvZeilePlan[] => {
  const b = (id: string, aufbau: string, menge: number): E => ({ id, werte: { art: 'sonstiges', aufbau, menge, einheit: 'm2', kostengruppe: 'k335' } });
  const schichten: E[] = [{ id: 'schicht-d', werte: { aufbau: 'a1', material: 'Dämmung', reihe: 1, teile: JSON.stringify([[o.daemmung ?? 'D16', 1]]) } }, { id: 'schicht-o', werte: { aufbau: 'a1', material: 'Oberputz', reihe: 2, teile: '[["OP",1]]' } }, { id: 'schicht-g', werte: { aufbau: 'a2', material: 'Gerüst', reihe: 1, teile: '[["GR",1]]' } }, { id: 'schicht-s', werte: { aufbau: 'a3', material: 'Sockel', reihe: 1, teile: '[["SO",1]]' } }];
  return bauteileInsLv([b('wand-nor', 'a1', o.menge ?? 100), b('wand-sue', 'a1', 114), ...(o.ohneGeruest ? [] : [b('geruest-', 'a2', 230)]), ...(o.sockel ? [b('sockel--', 'a3', 12)] : [])], { a1: { id: 'a1', werte: { name: 'WDVS' } }, a2: { id: 'a2', werte: { name: 'Gerüst' } }, a3: { id: 'a3', werte: { name: 'Sockel' } } }, schichten,
    { k335: { id: 'k335', werte: { nummer: '335', name: 'Außenwandbekleidungen' } } }, P, (w) => Number(w.ep), o.g ?? LEISTUNG, undefined, o.stufen ? (x) => o.stufen![x.id] ?? null : undefined);
};
/** Eine kleine Datenbank: LVs und Positionen, auf die die Befehle wirken. */
function buero() {
  let n = 0; const lvs = new Map<string, E>(), pos = new Map<string, E & { geloescht?: boolean }>(), neueKennung = () => `n${++n}`;
  const tue = (befehle: Vorlage[]) => { for (const b of befehle) { const w = (b as { werte?: Werte }).werte ?? {};
    if (b.objekt === 'lv') { const l = lvs.get(b.objektId)!; l.werte = { ...l.werte, ...w }; continue; }
    if (b.art === 'anlegen') pos.set(b.objektId, { id: b.objektId, werte: { modell_vorher: '', modell_sagt: '', ep_herkunft: '', katalog: '', ...w } }); else { const p = pos.get(b.objektId)!; if (b.art === 'loeschen') p.geloescht = true; else if (b.art === 'wiederherstellen') p.geloescht = false; else p.werte = { ...p.werte, ...w }; } } };
  const von = (lv: string) => [...pos.values()].filter((p) => p.werte.lv === lv && !p.geloescht).sort((a, b) => String(a.werte.oz).localeCompare(String(b.werte.oz)));
  const neuesLv = (id: string, p: LvZeilePlan[], nimm: (z: LvZeilePlan) => boolean = () => true) => { lvs.set(id, { id, werte: { projekt: 'P', status: 'bearbeitung', lv_weg: '', modell_entfallen: '' } }); const gewaehlt = new Set(p.filter((z) => z.art === 'normal' && nimm(z)).map((z) => z.schluessel)); tue(zeilenBefehle(lvs.get(id)!, [], { neu: teilplan(p, [], MODELL, gewaehlt), aendern: [], neueKennung })); };
  const folge = (p: LvZeilePlan[], o: { ergaenzung?: string } = {}) => { const stand = [...lvs.values()].map((lv): LvStand => ({ lv, positionen: von(lv.id), geloescht: [...pos.values()].filter((x) => x.geloescht && x.werte.lv === lv.id), plan: p })), r = lvFolgen(stand);
    const b = r.folgen.filter((f) => (o.ergaenzung ? f.lv.id === o.ergaenzung : true)).flatMap((f) => f.befehle({ neueKennung, jetzt: '2026-12-24T18:00', ergaenzung: !!o.ergaenzung })); tue(b); return { ...r, befehle: b }; };
  return { lvs, pos, tue, von, neuesLv, folge, zeile: (lv: string, t: RegExp) => von(lv).find((p) => p.werte.art === 'normal' && t.test(String(p.werte.kurztext)))!, setze: (p: E, w: Werte) => tue([{ objekt: 'lv_position', art: 'aendern', objektId: p.id, werte: w }]) };
}

test('LV folgt dem Modell: aus 16 cm werden 20 – dieselbe Position mit ihrer Nummer, neuer Text, Preis der neuen Position, gemerkt was vorher war', () => {
  for (const g of [LEISTUNG, AUFBAU]) {
    const b = buero(); b.neuesLv('l1', plan({ g })); const vorher = b.zeile('l1', /WDVS EPS/), oz = b.von('l1').map((p) => p.werte.oz);
    assert.equal(vorher.werte.ep, 109.8); assert.equal(b.folge(plan({ g })).befehle.length, 0, 'gleich: nichts zu tun');
    const r = b.folge(plan({ daemmung: 'D20', menge: 120, g })), w = b.pos.get(vorher.id)!.werte;
    assert.deepEqual([w.kurztext, w.menge, w.ep, w.katalog, w.oz], ['WDVS EPS 032, 20 cm', 234, 118.4, 'D20', vorher.werte.oz]);
    assert.deepEqual({ ...vorherLesen(w) }, { zeit: '2026-12-24T18:00', kurztext: 'WDVS EPS 032, 16 cm', menge: 214, ep: 109.8, langtext: vorherLesen(w)!.langtext });
    assert.deepEqual(b.von('l1').map((p) => p.werte.oz), oz); assert.equal(r.offen.length, 0); assert.equal(b.folge(plan({ daemmung: 'D20', menge: 120, g })).befehle.length, 0);
    // zurück auf den alten Stand: nichts ist mehr geändert
    b.folge(plan({ g })); assert.equal(b.pos.get(vorher.id)!.werte.modell_vorher, null); assert.equal(b.pos.get(vorher.id)!.werte.ep, 109.8);
  }
});

test('LV folgt dem Modell: ein eigener Text und ein eigener Preis bleiben – was das Modell sagt, steht daneben, bis es entschieden ist', () => {
  const b = buero(); b.neuesLv('l1', plan()); const p = b.zeile('l1', /WDVS EPS/);
  b.setze(p, { kurztext: 'WDVS 16 cm, Sockel ausgenommen', ep: 99 }); assert.equal(b.folge(plan()).befehle.length, 0, 'das Modell ist gleich: kein Hinweis');
  b.folge(plan({ daemmung: 'D20', menge: 120 })); let w = b.pos.get(p.id)!.werte;
  assert.deepEqual([w.kurztext, w.ep, w.menge], ['WDVS 16 cm, Sockel ausgenommen', 99, 234], 'die Menge gehört dem Modell');
  assert.deepEqual(sagtLesen(w), { kurztext: 'WDVS EPS 032, 20 cm', ep: 118.4 }); assert.equal(b.folge(plan({ daemmung: 'D20', menge: 120 })).befehle.length, 0);
  b.setze(p, eigenerStimmt()); assert.equal(b.folge(plan({ daemmung: 'D20', menge: 120 })).befehle.length, 0, 'entschieden bleibt entschieden');
  b.folge(plan({ daemmung: 'D16', menge: 120 })); w = b.pos.get(p.id)!.werte; assert.equal(sagtLesen(w)!.kurztext, 'WDVS EPS 032, 16 cm', 'ändert sich das Modell wieder, fragt es wieder');
  b.setze(p, modellNehmen(w)); w = b.pos.get(p.id)!.werte; assert.deepEqual([w.kurztext, w.ep, w.modell_sagt], ['WDVS EPS 032, 16 cm', 109.8, null]);
});

test('LV folgt dem Modell: eine eigene Menge von früher bleibt mit Hinweis stehen', () => {
  const b = buero(); b.neuesLv('l1', plan()); const p = b.zeile('l1', /Oberputz/); b.setze(p, { menge: 300, quelle_stellen: null });
  b.folge(plan()); const w = b.pos.get(p.id)!.werte; assert.equal(w.menge, 300); assert.deepEqual(sagtLesen(w), { menge: 214 });
});

test('LV folgt dem Modell: Neues kommt in das eine LV mit diesem Leistungsbereich – steht er in zweien oder keinem, ordnet es niemand von selbst zu', () => {
  const putz = (z: LvZeilePlan) => /^023/.test(z.aufteilung!), geruest = (z: LvZeilePlan) => /^001/.test(z.aufteilung!);
  const b = buero(); b.neuesLv('putz', plan(), putz); b.neuesLv('geruest', plan(), geruest);
  b.folge(plan({ sockel: true })); const s = b.zeile('putz', /Sockel/); assert.equal(s.werte.menge, 12); assert.equal(vorherLesen(s.werte)!.neu, true); assert.ok(!b.zeile('geruest', /Sockel/)); assert.equal(s.werte.ep, 45);
  const c = buero(); c.neuesLv('a', plan(), (z) => z.katalog === 'D16'); c.neuesLv('b', plan(), (z) => z.katalog === 'OP'); const r = c.folge(plan({ sockel: true }));
  assert.deepEqual(r.offen.map((z) => z.katalog).sort(), ['GR', 'SO']); assert.ok(!c.zeile('a', /Sockel/) && !c.zeile('b', /Sockel/));
  // im LV gelöscht: kommt nicht wieder, auch nicht mit einer anderen Dicke
  const d = buero(); d.neuesLv('l1', plan()); d.tue([{ objekt: 'lv_position', art: 'loeschen', objektId: d.zeile('l1', /WDVS EPS/).id }]);
  d.folge(plan({ daemmung: 'D20' })); assert.ok(!d.zeile('l1', /WDVS EPS/));
});

test('LV folgt dem Modell: Entfallenes geht aus dem LV und kommt mit dem Modell wieder; woran jemand etwas eingetragen hat, bleibt mit Menge 0', () => {
  const b = buero(); b.neuesLv('l1', plan({ g: AUFBAU })); const p = b.zeile('l1', /gerüst/i), anzahl = b.von('l1').length;
  b.folge(plan({ ohneGeruest: true, g: AUFBAU })); assert.ok(!b.zeile('l1', /gerüst/i)); assert.equal(b.von('l1').length, anzahl - 2, 'der Hinweis „Aufbau Gerüst“ geht mit');
  assert.deepEqual(entfallenLesen(b.lvs.get('l1')!.werte).map((x) => [x.kurztext, x.menge]), [['Fassadengerüst', 230]]); assert.equal(b.folge(plan({ ohneGeruest: true, g: AUFBAU })).befehle.length, 0);
  b.folge(plan({ g: AUFBAU })); assert.equal(b.zeile('l1', /gerüst/i).id, p.id, 'dieselbe Position'); assert.equal(b.von('l1').length, anzahl); assert.equal(b.lvs.get('l1')!.werte.modell_entfallen, null); assert.equal(b.zeile('l1', /gerüst/i).werte.modell_vorher, null);
  b.setze(p, { ep: 11 }); b.folge(plan({ ohneGeruest: true, g: AUFBAU })); let w = b.zeile('l1', /gerüst/i).werte; assert.equal(w.menge, 0); assert.equal(vorherLesen(w)!.weg, true);
  assert.equal(b.folge(plan({ ohneGeruest: true, g: AUFBAU })).befehle.length, 0); assert.equal(gesehen(b.von('l1'), b.lvs.get('l1')!).length, 0, 'gesehen allein entscheidet es nicht');
  b.folge(plan({ g: AUFBAU })); w = b.zeile('l1', /gerüst/i).werte; assert.deepEqual([w.menge, w.ep, w.modell_vorher], [230, 11, null], 'steht es wieder im Modell, hat es wieder seine Menge');
  b.folge(plan({ ohneGeruest: true, g: AUFBAU })); b.setze(p, alsFreie(b.pos.get(p.id)!.werte)); w = b.pos.get(p.id)!.werte; assert.deepEqual([w.quelle, w.menge], [null, 230]);
});

test('Nach dem Versand: auf Klick als Ergänzung – die Nummern bleiben, nichts wird gelöscht', () => {
  const b = buero(); b.neuesLv('l1', plan()); assert.ok(!folgtVonSelbst(b.lvs.get('l1')!, 'versendet', null) && !folgtVonSelbst(b.lvs.get('l1')!, 'angebote', null)); assert.ok(folgtVonSelbst({ id: 'x', werte: {} }, 'bearbeitung', null) && !folgtVonSelbst({ id: 'x', werte: {} }, 'bearbeitung', 'knopf'));
  const oz = new Map(b.von('l1').map((p) => [p.id, p.werte.oz])); b.folge(plan({ daemmung: 'D20', sockel: true, ohneGeruest: true }), { ergaenzung: 'l1' });
  for (const [id, o] of oz) assert.equal(b.pos.get(id)!.werte.oz, o); assert.ok([...oz.keys()].every((id) => !b.pos.get(id)!.geloescht));
  const s = b.zeile('l1', /Sockel/), d = b.zeile('l1', /20 cm/), g = b.zeile('l1', /gerüst/i); assert.ok(s.werte.ergaenzung && d.werte.ergaenzung && g.werte.ergaenzung && g.werte.menge === 0); assert.ok(!b.zeile('l1', /Oberputz/).werte.ergaenzung);
  assert.equal(new Set(b.von('l1').map((p) => p.werte.oz)).size, b.von('l1').length, 'jede Nummer einmal');
});

test('Nach dem Versand kommt wieder, was vorher entfallen war: als neue Position mit Ergänzung und freier Nummer, der Vermerk „entfallen“ geht', () => {
  const b = buero(); b.neuesLv('l1', plan()); const alt = b.zeile('l1', /gerüst/i); b.folge(plan({ ohneGeruest: true })); assert.ok(b.pos.get(alt.id)!.geloescht && entfallenLesen(b.lvs.get('l1')!.werte).length === 1);
  b.folge(plan(), { ergaenzung: 'l1' }); const neu = b.zeile('l1', /gerüst/i); assert.ok(neu.id !== alt.id && neu.werte.ergaenzung === true && !!neu.werte.oz && b.pos.get(alt.id)!.geloescht); assert.equal(entfallenLesen(b.lvs.get('l1')!.werte).length, 0);
  assert.equal(new Set(b.von('l1').map((p) => p.werte.oz)).size, b.von('l1').length); b.folge(plan(), { ergaenzung: 'l1' }); assert.equal(b.von('l1').filter((p) => /gerüst/i.test(String(p.werte.kurztext)) && p.werte.art === 'normal').length, 1, 'nicht zweimal');
});

test('Stand je Feld (Fenster- & Türliste): Änderungen im LV bleiben, Änderungen der Quelle kommen beim Abgleichen', () => {
  const z: LvZeilePlan = { schluessel: 'liste|330|a1|s1|m2', art: 'normal', kurztext: 'Fenster 1,20', langtext: 'L', menge: 10, einheit: 'St', herkunft: ['b1'] };
  const p: E = { id: 'p', werte: { quelle: z.schluessel, kurztext: 'Fenster 1,20 weiß', langtext: 'L', menge: 10, quelle_stand: standVon(z), art: 'normal' } };
  assert.equal(abgleichen([z], [p], 'liste').aendern.length, 0); const a = abgleichen([{ ...z, menge: 12 }], [p], 'liste'); assert.equal(a.aendern[0]!.werte.menge, 12); assert.equal(a.aendern[0]!.werte.kurztext, undefined);
  assert.equal(abgleichen([z], [{ id: 'p', werte: { ...p.werte, quelle_stand: null } }], 'liste').aendern[0]!.werte.kurztext, 'Fenster 1,20', 'ohne Stand (ältere Zeilen): die Quelle gilt');
});

test('LV folgt dem Modell: neben der Menge steht die schwächste Belegstufe ihrer Bauteile – sie folgt ohne Hinweis und fehlt, wo ein Bauteil keine hat oder die Menge eine eigene ist', () => {
  for (const g of [LEISTUNG, AUFBAU]) {
    const b = buero(), S = { 'wand-nor': 'A', 'wand-sue': 'C', 'geruest-': 'D' }; b.neuesLv('l1', plan({ g, stufen: S }));
    const p = b.zeile('l1', /WDVS EPS/), stufe = () => b.pos.get(p.id)!.werte.quelle_stufe ?? null;
    assert.equal(stufe(), 'C'); assert.equal(b.zeile('l1', /Fassadengerüst/).werte.quelle_stufe, 'D'); assert.equal(b.folge(plan({ g, stufen: S })).befehle.length, 0);
    // festgestellt: bessere Stufe, dieselbe Menge – kein „geändert“
    const r = b.folge(plan({ g, stufen: { ...S, 'wand-sue': 'A' } })); assert.equal(stufe(), 'A'); assert.equal(r.folgen[0]!.anders.length, 0); assert.ok(!b.pos.get(p.id)!.werte.modell_vorher);
    b.folge(plan({ g, stufen: { 'wand-nor': 'A', 'geruest-': 'D' } })); assert.equal(stufe(), null, 'einem Bauteil fehlt die Stufe');
    // aus einer Zeit ohne Folgen: die eigene Menge bleibt stehen, die Stufe des Modells gehört nicht dazu
    b.folge(plan({ g, stufen: S })); b.setze(p, { menge: 200, quelle_stand: standVon({ ...p.werte, menge: 199 }) }); b.folge(plan({ g, stufen: S, menge: 101 })); assert.equal(b.pos.get(p.id)!.werte.menge, 200); assert.equal(stufe(), null);
  }
});
test('LV aus dem Modell: Neue Fenster und Türen fehlen nicht still – ein Satz nennt ihre Menge und den Weg über die Listen', () => {
  const b = (id: string, art: string, menge: number, einheit: string, zustand = 'neu') => ({ id, werte: { art, menge, einheit, zustand } });
  assert.equal(ueberListen([b('w', 'aussenwand', 80, 'm2'), b('f', 'fenster', 9, 'm2', 'bestand'), b('t', 'tuer', 1, 'stk', 'abbruch')]), '');
  assert.match(ueberListen([b('a', 'fenster', 10.9, 'm2'), b('b', 'fenster', 8.2, 'm2'), b('c', 'tuer', 6, 'stk'), b('d', 'tuer', 1, 'stk')]), /^Fenster \(19 m²\) und Türen \(7 Stück\) sind nicht dabei: Sie kommen über die Fensterliste und die Türliste/);
});
