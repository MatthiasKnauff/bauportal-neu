import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionAusText } from '../src/module/ava/kopierquelle';

test('Text aus einer Internetseite ins LV gezogen: erste Zeile Kurztext, der Rest Langtext; ein langer Absatz wird geteilt', () => {
  const w = positionAusText('\n  Innenwandputz Q2 \n\nKalkzementputz einlagig, Dicke 15 mm,\nauf Mauerwerk.\n\n\n\nInklusive Eckschutzschienen.\n');
  assert.equal(w?.kurztext, 'Innenwandputz Q2');
  assert.equal(w?.langtext, 'Kalkzementputz einlagig, Dicke 15 mm,\nauf Mauerwerk.\n\nInklusive Eckschutzschienen.');
  const l = positionAusText('Wärmedämmverbundsystem aus Mineralwolle. Dämmstoffdicke 160 mm, verklebt und verdübelt, Armierung und Oberputz.');
  assert.equal(l?.kurztext, 'Wärmedämmverbundsystem aus Mineralwolle');
  assert.match(String(l?.langtext), /^Wärmedämmverbundsystem aus Mineralwolle\. Dämmstoffdicke/);
  assert.equal(positionAusText('   \n  '), null);
});

test('Eintrag aus einem Katalogbaum (Link mit Titel): Ordner wird Gliederungspunkt, sonst Position – mit dem Link als Herkunft', async () => {
  const { zeileAusLink, herkunftLesen } = await import('../src/module/ava/kopierquelle');
  const p = zeileAusLink('  Blasen und Wellen   überarbeiten ', 'https://ausschreiben.de/catalog/x/catalogItem/1', false)!;
  assert.equal(p.titel, false); assert.equal(p.werte.kurztext, 'Blasen und Wellen überarbeiten'); assert.equal(p.werte.langtext, '');
  assert.deepEqual(herkunftLesen(p.werte.herkunft), { art: 'netz', name: 'ausschreiben.de', url: 'https://ausschreiben.de/catalog/x/catalogItem/1' });
  const o = zeileAusLink('Untergrund Beton', 'https://ausschreiben.de/catalog/x/catalogItem/2', true)!;
  assert.equal(o.titel, true); assert.equal(o.werte.art, 'titel');
  assert.equal(zeileAusLink('', 'https://x.de', false), null);
});

test('ausschreiben.de: Kennung aus dem Link, Text aus den Druckbild-Absätzen, Einheit gleichgesetzt', async () => {
  const { ausschreibenKennung, positionAusAusschreiben, textAusHtml } = await import('../src/module/ava/ausschreiben');
  assert.equal(ausschreibenKennung('https://ausschreiben.de/catalog/x/catalogItem/0f0f0f0f-1234-4abc-8def-0123456789ab'), '0f0f0f0f-1234-4abc-8def-0123456789ab');
  assert.equal(ausschreibenKennung('https://example.de/catalog/x/catalogItem/0f0f0f0f-1234-4abc-8def-0123456789ab'), null);
  const html = '<p style="font-weight:bold;"><span>1 Allgemein</span></p><p><span>Die Ware vor dem Einbau auf </span></p><p><span>Sch&#228;den pr&#252;fen.</span></p>'
    + '<p><span>Auf alten Fliesen</span></p><p><span>Auf Beton</span></p><p>&nbsp;</p><p style="font-weight:bold;"><span>2 Lagerung</span></p><p><span>Trocken &amp; stehend.</span></p>';
  assert.equal(textAusHtml(html), '1 Allgemein\nDie Ware vor dem Einbau auf Schäden prüfen.\nAuf alten Fliesen\nAuf Beton\n\n2 Lagerung\nTrocken & stehend.');
  const p = positionAusAusschreiben({ viewGroups: [{ viewGroup: 100, viewGroupItems: [{ viewGroup: 100, title: ' Belag  verlegen ', text: '<p>Lose verlegen.</p>', additionalInfos: [{ title: 'unit', text: 'Stk' }] }] },
    { viewGroup: 210, viewGroupItems: [{ viewGroup: 210, title: 'Bild', text: null }] }] });
  assert.deepEqual(p, { kurztext: 'Belag verlegen', langtext: 'Lose verlegen.', einheit: 'St' });
  assert.equal(positionAusAusschreiben({ viewGroups: [] }), null);
});

test('Schätzpreis: ähnlichste Katalogposition mit gleicher Einheit, ab 60 % automatisch; Herkunft gilt, solange der EP gleich ist', async () => {
  const { aehnlicheKatalogpositionen, automatisch, schaetzWerte, schaetzHerkunft } = await import('../src/module/kataloge/schaetzpreis');
  const zeilen: { id: string; werte: Record<string, string> }[] = [{ id: 'a', werte: { kurz: 'Fugen mit Dichtstoff verschließen', einheit: 'm', katalog: 'Positionsdatenbank', code: '1.2' } },
    { id: 'b', werte: { kurz: 'Fugen mit Dichtstoff verschließen', einheit: 'Stk' } },
    { id: 'c', werte: { kurz: 'Fugen reinigen', einheit: 'lfm' } }];
  const k = aehnlicheKatalogpositionen('Fugen verschließen mit Dichtstoff', 'm', zeilen);
  assert.deepEqual(k.map((x) => x.id), ['a', 'c']);   // b hat eine andere Einheit, lfm ist m
  assert.equal(automatisch(k), true);
  const w = schaetzWerte(k[0]!, 12.5, 'mittel', false)!;
  assert.equal(w.ep, 12.5); assert.equal(w.einheit, 'm');
  assert.equal(schaetzHerkunft({ ...w })?.name, 'Positionsdatenbank · 1.2 · Fugen mit Dichtstoff verschließen');
  assert.equal(schaetzHerkunft({ ...w, ep: 13 }), null);   // von Hand geändert: kein Schätzpreis mehr
  assert.equal(automatisch(aehnlicheKatalogpositionen('Fugen reinigen und ausblasen', 'm', zeilen).slice(0)), false);
});

test('ausschreiben.de: Katalogbaum, Suchtreffer und Kataloge A–Z lesen', async () => {
  const { baumAusAusschreiben, trefferAusSuche, katalogeAusAz } = await import('../src/module/ava/ausschreiben');
  const roh = [[1, '00000000000000000000000000000001', 'Muster GmbH – Putze', 1, [
    [2, '0f0f0f0f12344abc8def0123456789ab', 'Innenputz', 1, [[3, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'Kalkputz &amp; Glätte', 6]]],
    [4, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'Leer', 1, []]]]];
  assert.deepEqual(baumAusAusschreiben(roh), [{ id: '0f0f0f0f-1234-4abc-8def-0123456789ab', titel: 'Innenputz', ordner: true,
    kinder: [{ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', titel: 'Kalkputz & Glätte', ordner: false }] }]);
  const t = trefferAusSuche({ totalCatalogItemHitsCount: 12, catalogItemHits: [
    { guid: 'DD510435-1949-48D2-AC41-E6F04ED84C35', titleHtml: "Mineralischer <em class='teaser-highlight'>Innenputz</em>", teaserHtml: 'Kalk', catalogKey: 'muster', catalogName: 'Muster', itemType: 0 },
    { guid: 'x', titleHtml: 'Fragen Sie uns', itemType: 400 }] });
  assert.equal(t.gesamt, 12); assert.equal(t.treffer.length, 1);
  assert.deepEqual(t.treffer[0], { id: 'dd510435-1949-48d2-ac41-e6f04ed84c35', titel: 'Mineralischer Innenputz', teaser: 'Kalk', katalog: 'muster', katalogName: 'Muster' });
  assert.deepEqual(katalogeAusAz({ B: [{ key: 'b1', title: 'Beton AG' }], A: [{ key: 'a1', title: 'Alpha ' }, { title: 'ohne Schlüssel' }] }), [{ key: 'a1', titel: 'Alpha' }, { key: 'b1', titel: 'Beton AG' }]);
});

test('To-do: zuständig ist genau eine Person – die erste, die übrigen sehen es; Modell lehnt zwei ab', async () => {
  const { einerZustaendig } = await import('../src/kern/personen');
  const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222', c = '33333333-3333-4333-8333-333333333333';
  assert.equal(einerZustaendig(`${a},${b},s:${c}`), `${a},s:${b},s:${c}`);
  assert.equal(einerZustaendig(null, c), c);
  assert.equal(einerZustaendig(`s:${a}`, c), `${c},s:${a}`);
  const { pruefeWerte } = await import('../src/kern/modell');
  const { aufgabe } = await import('../src/module/post/beipackzettel');
  assert.throws(() => pruefeWerte(aufgabe, { personen: `${a},${b}` }, false), /genau eine Person|Zuständig/);
  assert.equal(pruefeWerte(aufgabe, { personen: `${a},s:${b}` }, false).personen, `${a},s:${b}`);
});

test('ausschreiben.de: ein ganzer Ordner per Drag & Drop – Unterordner als Gliederung, Positionen darunter (18.12.2026)', async () => {
  const { ausschreibenAdresse, knotenSuchen, positionenUnter, ablageAusOrdner } = await import('../src/module/ava/ausschreiben');
  const g = (n: number) => `0000000${n}-0000-4000-8000-00000000000${n}`;
  assert.deepEqual(ausschreibenAdresse(`https://ausschreiben.de/catalog/beispiel%20ag/catalogItem/${g(1).replace(/-/g, '')}`), { katalog: 'beispiel ag', guid: g(1) });
  assert.equal(ausschreibenAdresse('https://example.org/catalog/x/catalogItem/1'), null);
  const baum = [{ id: g(1), titel: 'Wand', ordner: true, kinder: [{ id: g(2), titel: 'Putz', ordner: true, kinder: [{ id: g(3), titel: 'Gipsputz', ordner: false }] }, { id: g(4), titel: 'Anstrich', ordner: false }] }];
  const k = knotenSuchen(baum, g(1))!;
  assert.deepEqual(positionenUnter(k), [g(3), g(4)]);
  const a = ablageAusOrdner(k, 'beispiel', 'Beispiel AG', { [g(3)]: { kurztext: 'Gipsputz Q2', langtext: 'Lang', einheit: 'm²' } });
  assert.deepEqual(a.map((x) => [x.oz, x.titel, x.werte.kurztext]), [['1', true, 'Wand'], ['1.1', true, 'Putz'], ['1.1.1', false, 'Gipsputz Q2'], ['1.2', false, 'Anstrich']]);
  assert.equal(a[2]!.werte.einheit, 'm²');
  assert.ok(String(a[3]!.werte.herkunft).includes('ausschreiben.de · Beispiel AG'));
});
