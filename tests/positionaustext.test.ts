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
  const { ausschreibenKennung, positionAusAusschreiben, textAusHtml } = await import('../src/module/ava/kopierquelle');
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
