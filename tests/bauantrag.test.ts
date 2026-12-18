// Bauantrag: Vorschläge aus den Quellen, Dateien erkennen, Frist zum Nachreichen, was fehlt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANTRAG_FELDER, bvStand, erkennen, fehlt, nachFrist, vorschlaege } from '../src/module/bauantrag/antrag';

test('Bauantrag: Vorschläge aus Projekt, Büro, Konto und Gebäudemodell', () => {
  const v = vorschlaege({ projekt: { name: 'Haus M', massnahme: 'Neubau' }, antrag: {}, buero: { bundesland: 'Nordrhein-Westfalen', bauvorlage_von: 'chef' },
    ich: { id: 'ich', werte: {} }, gebaeude: [{ bgf: 200.04, bri: 600, einheiten: 2, geschosszahl: 2 }, { bgf: 50, geschosszahl: 1 }] });
  assert.equal(v['antrag.art']!.wert, 'Errichtung');
  assert.equal(v['antrag.bezeichnung']!.wert, 'Haus M');
  assert.equal(v['antrag.bundesland']!.von, 'vom Büro');
  assert.deepEqual([v['antrag.ev_wahl']!.wert, v['antrag.entwurf']!.wert], ['buero', 'chef']);
  assert.deepEqual([v['projekt.bgf']!.wert, v['projekt.we']!.wert, v['projekt.geschosse']!.wert], [250, 2, 2]);
  const ich = vorschlaege({ projekt: {}, antrag: {}, buero: {}, ich: { id: 'ich', werte: { bauvorlage: true } }, gebaeude: [] });
  assert.deepEqual([ich['antrag.ev_wahl']!.wert, ich['antrag.entwurf']!.wert], ['persoenlich', 'ich']);
});

test('Bauantrag: Dateien am Namen erkennen, Stand, Frist', () => {
  const d = [{ pfad: 'Pläne/Grundriss EG.pdf' }, { pfad: 'Pläne/Grundriss OG.dwg' }, { pfad: 'Fabrik/Notiz.txt' }, { pfad: 'Nachweise/BRI-Berechnung.xlsx' }, { pfad: 'Flächen-Berechnung.pdf' }];
  assert.deepEqual(erkennen('grundrisse', d).map((x) => x.pfad), ['Pläne/Grundriss EG.pdf', 'Pläne/Grundriss OG.dwg']);
  assert.deepEqual(erkennen('berechnungen', d).map((x) => x.pfad), ['Flächen-Berechnung.pdf', 'Nachweise/BRI-Berechnung.xlsx']);   // „bri“ nur als Wort, nicht in „Fabrik“
  assert.equal(bvStand('statik', undefined, 0), 'offen');
  assert.equal(bvStand('statik', { stand: 'nachgereicht' }, 0), 'nachgereicht');
  assert.equal(bvStand('antrag', undefined, 0), 'da');
  assert.equal(nachFrist({ bis: '2026-12-01' }, () => undefined), '2026-12-01');
  assert.equal(nachFrist({ vorgang: 'v1', vorlauf: 7, bis: '2026-12-01' }, () => '2027-03-08'), '2027-03-01');   // wandert mit dem Plan
});

test('Bauantrag: was fehlt', () => {
  const werte = new Map<string, unknown>([['antrag.verfahren', 'baugenehmigung']]);
  const f = fehlt((a) => werte.get(`${a.ziel}.${a.feld}`) as never, (a) => !a.nurBuero, [{ schluessel: 'statik', stand: 'offen' }, { schluessel: 'waerme', stand: 'nachgereicht' }, { schluessel: 'brandschutz', stand: 'offen' }]);
  assert.ok(!f.feld.some((a) => a.feld === 'verfahren'));
  assert.ok(f.feld.some((a) => a.ziel === 'projekt' && a.feld === 'gemarkung'));
  assert.equal(f.feld.length, ANTRAG_FELDER.filter((a) => a.pflicht && !a.nurBuero).length - 1);
  assert.deepEqual(f.bauvorlagen, ['statik']);   // nachgereicht fehlt nicht, Brandschutz ist keine Pflicht
});

test('Bauantrag: Anschreiben – Betreff nach Art des Antrags, Anlagen mit Stand', async () => {
  const { brief, empfaenger } = await import('../src/module/bauantrag/anschreiben');
  const p = { name: 'Haus M', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen', gemarkung: 'Altenessen', flur: '3', flurstueck: '117' };
  const b = brief({ antrag: { verfahren: 'baugenehmigung', bezug: 'neu' }, projekt: p, bauherr: { name: 'Familie Muster' },
    bauvorlagen: [{ schluessel: 'lageplan', stand: 'da' }, { schluessel: 'statik', stand: 'nachgereicht' }, { schluessel: 'brandschutz', stand: 'entfaellt' }] });
  assert.equal(b.betreff, 'Antrag auf Baugenehmigung – Haus M');   // wie bisher: Verfahren – Vorhaben, das Grundstück darunter
  assert.equal(b.zeilen[0], 'Musterweg 1, 45127 Essen · Gemarkung Altenessen, Flur 3, Flurstück 117');
  assert.match(b.zeilen.join('\n'), /überreichen wir Ihnen den Antrag auf Baugenehmigung für das Vorhaben „Haus M“ auf dem Grundstück Musterweg 1/);
  assert.deepEqual(b.anlagen.map((x) => [x.nr, x.titel, x.stand]), [[1, 'Antragsformular', 'liegt bei'], [2, 'Amtlicher Lageplan', 'liegt bei'], [3, 'Standsicherheitsnachweis', 'wird nachgereicht']]);
  const e = brief({ antrag: { bezug: 'ergaenzung' }, projekt: p, ursprung: { eingereicht_am: '2026-10-01', aktenzeichen: '63-123/26' }, bauvorlagen: [{ schluessel: 'statik', stand: 'nachgereicht' }] });
  assert.equal(e.betreff, 'Ergänzung zum Bauantrag vom 01.10.2026, Az. 63-123/26 – Haus M');
  assert.match(e.zeilen.join('\n'), /folgende Unterlagen nach:\n\n– Standsicherheitsnachweis/);
  const { anlagenZeilen } = await import('../src/module/bauantrag/anschreiben');
  const az = anlagenZeilen({ antrag: { verfahren: 'baugenehmigung', ausfertigungen: 3 }, projekt: p, bauvorlagen: [{ schluessel: 'lageplan', stand: 'da' }, { schluessel: 'statik', stand: 'nachgereicht' }] });
  assert.deepEqual(az, { titel: 'Anlagen (Bauvorlagen in 2-facher Ausfertigung)', zeilen: [{ text: '1  Antragsformular' }, { text: '2  Amtlicher Lageplan' }, { text: 'Wird nachgereicht: Standsicherheitsnachweis', fett: true }] });
  // Ausfertigungen (wie bisher): die Zahl zählt alle Exemplare, eines davon geht an die Bauherrschaft – außer ohne ihr Anschreiben
  const { ausfertigungen, briefBauherrschaft } = await import('../src/module/bauantrag/anschreiben');
  assert.deepEqual(ausfertigungen({ ausfertigungen: 3 }), { insgesamt: 3, bauherrschaft: true, behoerde: 2 });
  assert.deepEqual(ausfertigungen({ ausfertigungen: 3, ohne_bh_anschreiben: true }), { insgesamt: 3, bauherrschaft: false, behoerde: 3 });
  assert.deepEqual(ausfertigungen({}), { insgesamt: 1, bauherrschaft: true, behoerde: 1 });
  assert.equal(ausfertigungen({ ausfertigungen: 99 }).insgesamt, 20);
  assert.match(b.zeilen.join('\n'), /Die Bauvorlagen liegen in 1-facher Ausfertigung bei/);
  assert.match(brief({ antrag: { ausfertigungen: 4 }, projekt: p, bauvorlagen: [] }).zeilen.join('\n'), /in 3-facher Ausfertigung/);
  assert.match(e.zeilen.join('\n'), /Die Unterlagen liegen in 1-facher Ausfertigung bei/);
  const h = briefBauherrschaft({ antrag: { bezug: 'neu', bezeichnung: 'Neubau Einfamilienhaus' }, projekt: p, bauvorlagen: [] });
  assert.equal(h.betreff, 'Antrag auf Baugenehmigung – Neubau Einfamilienhaus');
  assert.match(h.zeilen.join('\n'), /anbei erhalten Sie den Antrag auf Baugenehmigung für das Vorhaben „Neubau Einfamilienhaus“ auf dem Grundstück Musterweg 1, 45127 Essen · Gemarkung Altenessen, Flur 3, Flurstück 117, wie er bei der Bauaufsicht eingereicht wird – eine Ausfertigung für Ihre Unterlagen/);
  assert.deepEqual(empfaenger({ name: 'Stadt Essen – Bauaufsicht', strasse: 'Lindenallee 10', plz: '45127', ort: 'Essen' }), ['Stadt Essen – Bauaufsicht', 'Lindenallee 10', '45127 Essen']);
});

test('Bauantrag: Rohbau- und Herstellungskosten aus der gültigen Kostenermittlung, sonst der Kostenrahmen', () => {
  const basis = { projekt: { kostenrahmen: 500000 }, antrag: {}, buero: {}, ich: { id: 'ich', werte: {} }, gebaeude: [] };
  const v = vorschlaege({ ...basis, kosten: { name: 'Startversion', kg300: 120000.4, kg400: 30000 } });
  assert.deepEqual(v['antrag.rohbau'], { wert: 120000, von: 'Kostenermittlung „Startversion“' });
  assert.deepEqual(v['antrag.herstellung'], { wert: 150000, von: 'Kostenermittlung „Startversion“' });
  assert.deepEqual(vorschlaege(basis)['antrag.herstellung'], { wert: 500000, von: 'Kostenrahmen der Projektdaten' });
});

// Statistikbogen: Fragen je Art der Bautätigkeit, Vorschläge aus Gebäudemodell und Kosten, Texte zum Abschreiben
import { FRAGEN, antwortText, geltende, raeumeLesen, raeumeText, vorschlaege as statVorschlaege } from '../src/module/bauantrag/statistik';
test('Statistikbogen: Neubau EFH mit Wärmepumpe – Vorschläge und geltende Fragen', () => {
  const v = statVorschlaege({ gebaeude: [{ nutzung: 'efh', massnahme: ['neubau'], heizung: 'wp_luft', lueftung: 'zentral', tragwerk: 'holzrahmen', bri: 812.4, geschosszahl: 2, wohnflaeche: 148.6 }],
    kosten: { name: 'KS 1', kg300: 380000, kg400: 95400 } }, {});
  assert.equal(v[12]!.wert, '0'); assert.equal(v[11]!.wert, '475'); assert.equal(v[14]!.wert, '1'); assert.equal(v[16]!.wert, '1');
  assert.equal(v[18]!.wert, '7'); assert.equal(v[19]!.wert, '3'); assert.equal(v[20]!.wert, '07'); assert.equal(v[22]!.wert, '07');
  assert.equal(v[24]!.wert, '1'); assert.equal(v[26]!.wert, '02,05'); assert.equal(v[27]!.wert, '812'); assert.equal(v[30]!.wert, '149'); assert.equal(v[29]!.wert, '0');
  const a = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.wert]));
  const nrn = geltende(a).map((f) => f.nr);
  assert.ok(nrn.includes(16) && !nrn.includes(17) && !nrn.includes(32) && !nrn.includes(9), nrn.join(','));
  assert.deepEqual(geltende({ 12: '3', 34: '3' }).map((f) => f.nr).filter((n) => n > 30), [32, 34, 36, 37, 38, 39]);
  assert.equal(antwortText(FRAGEN.find((f) => f.nr === 20)!, '07'), '07 · Umweltthermie (Luft, Wasser)');
  assert.equal(antwortText(FRAGEN.find((f) => f.nr === 11)!, '475'), '475 Tsd. €');
  assert.equal(raeumeText({ ...raeumeLesen('4:1'), 7: 2 }), '4:1;7:2');
  assert.equal(antwortText(FRAGEN.find((f) => f.nr === 31)!, '4:1;7:2'), '1× 4 Räume, 2× 7+ Räume');
});

test('Antragspaket: Reihenfolge mit fünf Trennblättern, Neues ans Ende seines Abschnitts, leere Abschnitte fallen weg', async () => {
  const { paketReihe, paketFolge, abschnittVon, trennTitel } = await import('../src/module/bauantrag/paket');
  const S = [
    { key: 'v:1', art: 'vordruck' as const, titel: 'Bauantrag' },
    { key: 'd:a/Lageplan.pdf', art: 'datei' as const, titel: 'Lageplan.pdf', gruppe: 'Lageplan' },
    { key: 'd:a/EG.pdf', art: 'datei' as const, titel: 'EG.pdf', gruppe: 'Bauzeichnungen' },
    { key: 'd:a/BRI.pdf', art: 'datei' as const, titel: 'BRI.pdf', gruppe: 'Berechnung des Brutto-Rauminhalts' },
    { key: 'e:x', art: 'eigene' as const, titel: 'Vollmacht.pdf' },
  ];
  assert.deepEqual(S.map(abschnittVon), [1, 2, 3, 4, 5]);
  const r = paketReihe(S, []);
  assert.deepEqual(r, ['t1', 'v:1', 't2', 'd:a/Lageplan.pdf', 't3', 'd:a/EG.pdf', 't4', 'd:a/BRI.pdf', 't5', 'e:x']);
  // gespeichert: EG vor den Lageplan gezogen; ein neues Stück (zweiter Vordruck) kommt ans Ende von Abschnitt 1, Weggefallenes fällt raus
  const g = ['t1', 'v:1', 't2', 'd:a/EG.pdf', 'd:a/Lageplan.pdf', 't3', 't4', 'd:a/BRI.pdf', 't5', 'e:x', 'd:weg.pdf'];
  const r2 = paketReihe([...S, { key: 'v:2', art: 'vordruck', titel: 'Baubeschreibung' }], g);
  assert.deepEqual(r2, ['t1', 'v:1', 'v:2', 't2', 'd:a/EG.pdf', 'd:a/Lageplan.pdf', 't3', 't4', 'd:a/BRI.pdf', 't5', 'e:x']);
  // Trennblatt 3 ohne Stück dahinter fällt weg, die übrigen werden durchgezählt; ausgeschaltetes Trennblatt: kein Blatt
  const f = paketFolge(r2, (k) => k !== 't5');
  assert.deepEqual(f.filter((x) => x.trenner).map((x) => [x.key, (x as { nr: number }).nr]), [['t1', 1], ['t2', 2], ['t4', 3]]);
  assert.equal(f.filter((x) => !x.trenner).length, 6);
  assert.equal(trennTitel(['', 'Lagepläne'], 2), 'Lagepläne');
  assert.equal(trennTitel([], 3), 'Bauzeichnungen');
});
