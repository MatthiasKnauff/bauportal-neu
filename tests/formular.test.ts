// Amtliche Vordrucke: Anlage erkennen, Felder an der Beschriftung zuordnen, Kästchen, Angaben.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anlageFuer, ausfuellen, nrRaten, type Antragswerte, type Formularfeld } from '../src/module/bauantrag/formular';

const t = (name: string, tu: string): Formularfeld => ({ name, tu, typ: 'text', an: '', zustaende: [], radio: false });
const k = (name: string, tu: string): Formularfeld => ({ name, tu, typ: 'kreuz', an: '/Yes', zustaende: ['/Yes'], radio: false });
const W: Antragswerte = { behoerde: 'Stadt Essen', bh_name: 'Familie Muster', bh_vertreter: '', bh_strasse: 'Musterweg 1', bh_plz: '45127', bh_ort: 'Essen', bh_tel: '', bh_mail: '',
  ev_name: 'GK3', ev_beruf: 'Architekt', ev_kammer: 'AKNW', ev_kammernr: '12345', ev_strasse: 'Büroweg 2', ev_plz: '45141', ev_ort: 'Essen', ev_tel: '', ev_mail: '',
  gs_strasse: 'Grillostraße 24a', gs_plz: '45141', gs_ort: 'Essen', gemarkung: 'Altenessen', flur: '3', flurstueck: '117', bezeichnung: 'Neubau EFH', rohbau: 250000, herstellung: 400000.5,
  verfahren: 'baugenehmigung', verfahrensart: '', gebaeudeklasse: '3', sonderbau: 'nein', bauvorlagen: ['lageplan'], heute: '2026-11-30' };

test('Vordrucke: Anlage aus Titel oder Dateiname, passende Anlage zum Verfahren', () => {
  assert.equal(nrRaten('Anlage I/2 zur VV BauPrüfVO'), 'I/2');
  assert.equal(nrRaten('mb2026-220-anlage1.2.pdf'), 'I/2');
  assert.equal(nrRaten('anlage_i_4_werbeanlage.pdf'), 'I/4');
  assert.equal(nrRaten('Baubeschreibung.pdf'), '');
  assert.equal(anlageFuer('freistellung', 'nein', ''), 'I/3');
  assert.equal(anlageFuer('baugenehmigung', 'ja', ''), 'I/1');
  assert.equal(anlageFuer('vorbescheid', 'nein', ''), 'I/2');
});

test('Vordrucke: Felder an der Beschriftung, Kästchen, Angaben', () => {
  const F = [t('Text1', 'Bauherrschaft Name'), t('Text2', 'Bauherrschaft Straße'), t('Text3', 'Bauherrschaft PLZ Ort'), t('Text4', 'Grundstück Gemarkung'),
    t('Text5', 'Grundstück Flur'), t('Text6', 'Grundstück Flurstück'), t('Text7', 'Genaue Bezeichnung des Vorhabens'), t('Text8', 'Rohbaukosten'),
    t('Text9', 'Herstellungskosten'), t('Text10', 'Anzahl der Aufzüge'), t('Text11', 'Aktenzeichen der Bauaufsicht'), t('Text12', ''),
    k('KK1', 'Gebäudeklasse 3'), k('KK2', 'Unterlage Lageplan'), k('KK3', 'Unterlage Baubeschreibung'), k('KK4', 'Gebäudeklasse 4')];
  const a = ausfuellen(F, W, { 'a:anzahl_der_aufzuege': '1' }, 'v1');
  assert.equal(a.werte.Text1, 'Familie Muster');
  assert.equal(a.werte.Text3, '45127 Essen');
  assert.equal(a.werte.Text5, '3');
  assert.equal(a.werte.Text6, '117');
  assert.equal(a.werte.Text8, '250.000,00 €');
  assert.equal(a.werte.KK1, '/Yes'); assert.equal(a.werte.KK2, '/Yes');
  assert.ok(!('KK3' in a.werte) && !('KK4' in a.werte));
  assert.equal(a.werte.Text10, '1');   // Angabe des Projekts
  const s = a.angaben.map((x) => x.schluessel);
  assert.deepEqual(s, ['a:anzahl_der_aufzuege', 'a:aktenzeichen_der_bauaufsicht', 'v:v1:text12']);
  assert.equal(a.angaben.find((x) => x.schluessel === 'a:aktenzeichen_der_bauaufsicht')!.amt, true);
});

test('Vordrucke aus dem Netz: PDF-Links je Anlage, Fassung', async () => {
  const { anlagenLesen, fassungVon } = await import('../src/module/bauantrag/formular');
  const seite = `<p>Am 1. September 2026 ist das neue Recht in Kraft getreten.</p>
    <a href="/fileadmin/202609_Bauantragsformulare/anlage_i_1.pdf">Anlage I-1 Bauantrag (Baugenehmigungsverfahren)</a>
    <a href="/fileadmin/202609_Bauantragsformulare/anlage_i_1.pdf">Anlage I-1 (PDF barrierefrei)</a>
    <a href="https://www.aknw.de/fileadmin/202609_Bauantragsformulare/anlage_i_2.pdf"><span>Anlage I-2</span> Bauantrag vereinfachtes Verfahren</a>
    <a href="/merkblatt.pdf">Merkblatt &amp; Hinweise</a><a href="/seite.html">keine PDF</a>`;
  const A = anlagenLesen(seite, 'https://www.aknw.de/berufspraxis/x');
  assert.deepEqual(A.map((a) => [a.schluessel, a.nr, a.titel]), [['I/1', 'I/1', 'Bauantrag (Baugenehmigungsverfahren)'], ['I/2', 'I/2', 'Bauantrag vereinfachtes Verfahren'],
    ['https://www.aknw.de/merkblatt.pdf', '', 'Merkblatt & Hinweise']]);
  assert.equal(A[0]!.url, 'https://www.aknw.de/fileadmin/202609_Bauantragsformulare/anlage_i_1.pdf');
  assert.equal(fassungVon(A[0]!.url, seite), '09/2026');
  assert.equal(fassungVon('https://x.de/a.pdf', 'Fassung vom 01.01.2027'), '01.01.2027');
});
