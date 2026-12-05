// ↩ ins Gebäudemodell: Stand je Feld (Änderungen im LV bleiben), Rückgabe an die eine Schicht
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abgleichen, imLvGeaendert, standVon, type LvZeilePlan } from '../src/module/ava/lvplan';
import { rueckgabe, schichtAusText } from '../src/module/ava/rueckfuehrung';
import type { Werte } from '../src/kern/modell';
type E = { id: string; werte: Werte };

const z = (schluessel: string, kurztext: string, menge = 10, herkunft = ['b1']): LvZeilePlan => ({ schluessel, art: 'normal', kurztext, langtext: 'L', menge, einheit: 'm²', herkunft });

test('Stand je Feld: Änderungen im LV bleiben, Änderungen der Quelle kommen beim Abgleichen', () => {
  const plan = z('modell|330|a1|s1|m2', 'Kalksandstein, d = 17,5 cm');
  const p = { id: 'p', werte: { quelle: plan.schluessel, kurztext: 'Porenbeton, d = 17,5 cm', langtext: 'L', menge: 10, quelle_stand: standVon(plan), art: 'normal' } };
  assert.deepEqual(imLvGeaendert(p, plan), ['kurztext'], 'im LV geändert, Modell unverändert');
  assert.equal(abgleichen([plan], [p], 'modell').aendern.length, 0, 'Abgleichen überschreibt die Änderung im LV nicht');
  // das Modell ändert die Menge: die kommt, der Text im LV bleibt
  const a = abgleichen([{ ...plan, menge: 12 }], [p], 'modell');
  assert.deepEqual(a.aendern[0]!.werte.menge, 12);
  assert.equal(a.aendern[0]!.werte.kurztext, undefined);
  // ohne Stand (ältere Zeilen): wie bisher – die Quelle gilt
  const alt: E = { id: 'p', werte: { ...p.werte, quelle_stand: null } };
  assert.equal(abgleichen([plan], [alt], 'modell').aendern[0]!.werte.kurztext, 'Kalksandstein, d = 17,5 cm');
});

test('↩ ins Gebäudemodell: nur die eine Schicht, Nummern tauschen, Mengen bleiben', () => {
  assert.deepEqual(schichtAusText('Porenbeton, d = 24 cm'), { material: 'Porenbeton', dicke: 24 });
  assert.deepEqual(schichtAusText('Porenbeton d=17,5cm'), { material: 'Porenbeton', dicke: 17.5 });
  assert.deepEqual(schichtAusText('Gipsputz'), { material: 'Gipsputz' });
  const schichten: E[] = [{ id: 's1', werte: { aufbau: 'a1', material: 'Kalksandstein', dicke: 17.5 } }, { id: 's2', werte: { aufbau: 'a1', teile: JSON.stringify([['012.0100', 1], ['012.0200', 0.5]]) } }];
  const aufbauten = { a1: { id: 'a1', werte: { name: 'AW 1', teile: JSON.stringify([['012.0200', 1]]) } } };
  const bauteile = { b1: { id: 'b1', werte: { aufbau: 'a1' } } };
  const p = (quelle: string, w: Record<string, unknown>) => ({ id: 'p', werte: { quelle, ...w } });
  const r1 = rueckgabe(p('modell|330|a1|s1|m2', { kurztext: 'Porenbeton, d = 24 cm' }), ['b1'], ['kurztext'], bauteile, aufbauten, schichten)!;
  assert.deepEqual(r1.befehle, [{ objekt: 'aufbau_schicht', art: 'aendern', objektId: 's1', werte: { material: 'Porenbeton', dicke: 24 } }]);
  assert.equal(rueckgabe(p('modell|330|a1|s1|m2', { kurztext: 'x' }), ['b1'], ['menge'], bauteile, aufbauten, schichten), null, 'nur die Menge: nichts zurück');
  const r2 = rueckgabe(p('modell|330|a1|s2|012.0100|m2', { katalog: '012.0300' }), ['b1'], [], bauteile, aufbauten, schichten)!;
  assert.deepEqual(JSON.parse(String(r2.befehle[0]!.werte.teile)), [['012.0300', 1], ['012.0200', 0.5]]);
  assert.equal(r2.befehle[1]!.werte.quelle, 'modell|330|a1|s2|012.0300|m2', 'die Zeile behält ihre Verbindung zum Modell');
  assert.equal(rueckgabe(p('modell|330|a1|s2|012.0100|m2', { katalog: '012.0100', kurztext: 'anders' }), ['b1'], ['kurztext'], bauteile, aufbauten, schichten), null, 'Text einer Baudaten-Position bleibt im LV');
  // je Leistung: in allen Aufbauten der Bauteile
  const r3 = rueckgabe(p('modell|L|330|Mauerwerk|012.0200|m2', { katalog: '012.0900' }), ['b1'], [], bauteile, aufbauten, schichten)!;
  assert.deepEqual(r3.befehle.map((b) => b.objektId), ['a1', 's2', 'p']);
});
