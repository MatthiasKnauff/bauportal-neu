// Posteingang: Art, Zuordnung zu den eigenen Projekten, persönlich angesprochen, nur CC, Prüfpflicht, Abrufzeiten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angesprochen, artVon, betreffKern, letzterTermin, merkmale, namenVon, nurKenntnis, pruefpflicht, sichtbarBis, vorgangVorschlag, zuordnen, automatisch, starkerGrund, type RohMail } from '../src/module/post/eingang';

const mail = (x: Partial<RohMail>): RohMail => ({ id: 'm1', postfach: 'ich@buero.de', von: '', vonName: '', an: ['ich@buero.de'], cc: [], betreff: '', zeit: '2026-11-30T08:00:00Z', vorschau: '', suchtext: '', anhaenge: [], link: '', ...x });
const P = [merkmale({ id: 'p1', name: 'Erweiterung Tierheim Grillostraße', nummer: 'A481', strasse: 'Grillostraße 24', ort: 'Essen' }, [{ name: 'Dachbau Krüger GmbH', email: 'info@dachbau-krueger.de' }, { name: 'Max Privat', email: 'max@gmail.com' }]),
  merkmale({ id: 'p2', name: 'Wohnhaus Musterweg', nummer: 'B12', strasse: 'Musterweg 1', ort: 'Essen' }, [])];

test('Posteingang: Art der Mail', () => {
  assert.equal(artVon(mail({ betreff: 'Schlussrechnung Dach' })), 'Schlussrechnung');
  assert.equal(artVon(mail({ betreff: 'Unterlagen', anhaenge: ['RE-Nr 4711.pdf'] })), 'Rechnung');
  assert.equal(artVon(mail({ betreff: 'Kurze Frage' })), 'Nachricht');
});

test('Posteingang: Zuordnung zu den eigenen Projekten', () => {
  assert.deepEqual(zuordnen(mail({ betreff: 'A481 Baubesprechung', von: 'x@y.de' }), P, [])?.projekt, 'p1');
  assert.equal(zuordnen(mail({ betreff: 'Angebot', von: 'info@dachbau-krueger.de' }), P, [])?.grund, 'Absender: Dachbau Krüger GmbH');
  // lieber keine Zuordnung als eine falsche (21.12.2026): die Firma allein (andere Adresse derselben Domain) reicht nicht, mit dem gelernten Absender schon
  assert.equal(zuordnen(mail({ betreff: 'Angebot', von: 'chef@dachbau-krueger.de' }), P, []), null);
  assert.equal(zuordnen(mail({ betreff: 'Angebot', von: 'chef@dachbau-krueger.de' }), P, [], { 'chef@dachbau-krueger.de': 'p1' })?.grund, 'Firma: Dachbau Krüger GmbH · Absender schrieb schon zu diesem Projekt');
  assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'peter@gmail.com' }), P, []), null);   // Freemail-Domain zählt nicht als Firma
  // Stichworte allein oder nur der gelernte Absender reichen nicht (21.12.2026), zusammen schon
  assert.equal(zuordnen(mail({ betreff: 'Tierheim Grillo Stand', von: 'a@b.de' }), P, []), null);
  assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'a@b.de' }), P, [], { 'a@b.de': 'p2' }), null);
  assert.equal(zuordnen(mail({ betreff: 'Tierheim Grillo Stand', von: 'a@b.de' }), P, [], { 'a@b.de': 'p1' })?.grund, 'Stichworte: grillo, tierheim · Absender schrieb schon zu diesem Projekt');
  // Projektnummer und Teile des Namens, egal ob im Betreff oder im Text und wie geschrieben (Wunsch 11.12.2026)
  for (const text of ['zum BV A 481 anbei', 'Projekt A-481: Termin', 'a.481 Nachtrag']) assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'x@y.de', suchtext: text }), P, [])?.projekt, 'p1', text);
  assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'x@y.de', suchtext: 'Wie besprochen zum Tierheim die Unterlagen' }), P, []), null);
  const Q = [merkmale({ id: 'q1', name: 'Kita Sonnenschein', nummer: '2026-014', strasse: 'Am Hang 3', ort: 'Essen' }, []), merkmale({ id: 'q2', name: 'Kita Regenbogen', nummer: '2026-015', strasse: 'Zeche 9', ort: 'Essen' }, [])];
  assert.equal(zuordnen(mail({ betreff: 'Rückfrage 2026/014', von: 'x@y.de' }), Q, [])?.projekt, 'q1');
  assert.equal(zuordnen(mail({ betreff: 'Kita Regenbogen Elektro', von: 'x@y.de' }), Q, [])?.projekt, 'q2');
  assert.equal(zuordnen(mail({ betreff: 'Kita Termin', von: 'x@y.de' }), Q, []), null);   // „Kita“ tragen zwei Projekte – allein sagt es nichts
  assert.equal(zuordnen(mail({ betreff: 'Tel. 0201 4810', von: 'x@y.de' }), P, []), null);
  // Antwort im selben Mailverlauf, Baustelle mit Hausnummer, ruhende Projekte zählen mit – aktive gehen vor
  assert.equal(zuordnen(mail({ betreff: 'AW: Frage', von: 'x@y.de', verlauf: 'v1' }), P, [], {}, { v1: 'p2' })?.grund, 'Antwort im selben Mailverlauf');
  for (const text of ['Baustelle Grillostr. 24', 'Anlieferung Grillo-Straße 24 morgen', 'grillostrasse24']) assert.match(zuordnen(mail({ betreff: 'Lieferung', von: 'x@y.de', suchtext: text }), Q.concat(P), [])?.grund ?? '', /^Baustelle: Grillostraße 24/, text);
  assert.equal(zuordnen(mail({ betreff: 'Lieferung', von: 'x@y.de', suchtext: 'Grillostraße 245' }), Q, []), null);
  const R = [merkmale({ id: 'r1', name: 'Praxis Altbau', nummer: 'C10', strasse: '', ort: '', ruht: true }, [{ name: 'Maler Blau', email: 'info@maler-blau.de' }]), merkmale({ id: 'r2', name: 'Praxis Neubau', nummer: 'C20', strasse: '', ort: '' }, [{ name: 'Maler Blau', email: 'info@maler-blau.de' }])];
  // ein Absender in zwei Projekten entscheidet nicht – auch nicht „aktiv vor ruhend“ (21.12.2026: lieber keine Zuordnung als eine falsche)
  assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'info@maler-blau.de' }), R, []), null);
  assert.equal(zuordnen(mail({ betreff: 'Gewährleistung C10', von: 'info@maler-blau.de' }), R, [])?.projekt, 'r1');
  const pers = zuordnen(mail({ betreff: 'Frage', von: 'a@b.de', suchtext: 'Hallo Matthias, kannst du …' }), P, namenVon('Matthias Knauff'));
  assert.deepEqual([pers?.projekt, pers?.persoenlich], [null, true]);
  assert.ok(!angesprochen('Mit freundlichen Grüßen, Matthias', ['matthias']));
  assert.ok(nurKenntnis(mail({ an: ['x@y.de'], cc: ['ich@buero.de'] }), new Set(['ich@buero.de'])));
});

test('Posteingang: Zuordnung – Bezeichnung schlägt Absender, Verlauf und Signatur zählen nicht, mehrdeutige Firmen anteilig (16.12.2026)', () => {
  const firma = { name: 'Elektro Funke GmbH', email: 'info@funke-elektro.de' };
  const S = [merkmale({ id: 's1', name: 'GLS D43 Essen', nummer: '', strasse: 'Hafenstraße 5', ort: 'Essen' }, []),
    merkmale({ id: 's2', name: 'Beckerfelder Straße', nummer: 'A480', strasse: 'Beckerfelder Straße 84', ort: 'Duisburg' }, [firma]),
    merkmale({ id: 's3', name: 'Tierheim', nummer: 'A470', strasse: 'Grillostraße 24', ort: 'Essen' }, [firma])];
  // die Projektbezeichnung im Betreff schlägt den Absender, der zu einem anderen Projekt gehört
  assert.equal(zuordnen(mail({ betreff: 'GLS D43 – Angebot Elektro', von: 'info@funke-elektro.de' }), S, [])?.projekt, 's1');
  assert.match(zuordnen(mail({ betreff: 'Angebot', von: 'x@y.de', suchtext: 'anbei das Angebot für GLS D43, Grüße' }), S, [])?.grund ?? '', /^Projekt im Text: GLS D43/);
  // eine Firma in zwei Projekten entscheidet allein nichts mehr nach Reihenfolge – der Text sagt, welches
  assert.equal(zuordnen(mail({ betreff: 'Rechnung', von: 'info@funke-elektro.de', suchtext: 'Rechnung Tierheim, Nachtrag' }), S, [])?.projekt, 's3');
  // der zitierte Verlauf (alte Mails, eigene Signatur) zählt nicht
  const alt = 'Danke, passt so. Von: Matthias Knauff Gesendet: Montag, 14. Dezember 2026 Betreff: A480 Beckerfelder Straße 84';
  assert.equal(zuordnen(mail({ betreff: 'Termin', von: 'x@y.de', suchtext: alt }), S, []), null);
  assert.equal(zuordnen(mail({ betreff: 'Termin', von: 'x@y.de', suchtext: 'Treffen am Tierheim. Am 14.12.2026 um 10:12 schrieb Max Muster: A480' }), S, [])?.projekt, 's3');
  // Wortanfänge zählen nicht: „Hafenstraße“ steckt nicht in „Hafenrundfahrt“, ein Firmenname nicht mitten in einem Wort
  assert.equal(zuordnen(mail({ betreff: 'Deine Rechnung', von: 'rechnung@mobilfunk.example', suchtext: 'Ihre Hafenrundfahrt-Option, Tarif Tierheimat' }), S, []), null);
  // Absender, Firma, Bezeichnung: alles zusammen zählt
  assert.equal(zuordnen(mail({ betreff: 'Frage', von: 'info@funke-elektro.de' }), S, [], { 'info@funke-elektro.de': 's2' })?.projekt, 's2');
});

test('Posteingang: Prüfpflicht, Abrufzeit, wie lange sichtbar', () => {
  const p = pruefpflicht(mail({ betreff: 'AR 3', von: 'info@dachbau-krueger.de', vonName: 'Dachbau Krüger' }), 'Rechnung', '2026-11-30');
  assert.equal(p?.faellig, '2026-12-21'); assert.match(p!.titel, /^Rechnung von Dachbau Krüger prüfen und freigeben: AR 3/);
  assert.equal(pruefpflicht(mail({}), 'Plan', '2026-11-27')?.faellig, '2026-12-11');   // 10 Werktage ab Freitag
  assert.equal(pruefpflicht(mail({}), 'Nachricht', '2026-11-30'), null);
  assert.equal(letzterTermin('tag', '08:00', '2026-11-30T07:59'), '2026-11-29T08:00');
  assert.equal(letzterTermin('zweimal', '08:00', '2026-11-30T14:10'), '2026-11-30T13:00');
  assert.equal(letzterTermin('hand', '08:00', '2026-11-30T14:10'), '');
  assert.equal(sichtbarBis('2026-11-27T10:00', 1), '2026-11-30');   // Freitag → bis Montag
});

test('Posteingang: Vorschlag wie bisher – antworten in zwei Tagen, Termin einen Tag vorher, Behinderung, Mangel', async () => {
  const { vorschlag } = await import('../src/module/post/eingang');
  const m = (betreff: string, vorschau = '') => ({ betreff, vorschau, von: 'mueller@bau.de', vonName: 'Müller', zeit: '2026-11-30T09:12:00' });
  assert.deepEqual(vorschlag(m('Fensteranschluss', 'Könnten Sie uns bis Freitag die Details schicken?'), 'Nachricht')?.faellig, '2026-12-02');
  assert.equal(vorschlag(m('Fensteranschluss', 'Bitte um Rückmeldung'), 'Nachricht')?.titel, 'Müller antworten: Fensteranschluss');
  // Eingang kurz nach Mitternacht in Berlin (in UTC noch der Vortag): die Frist zählt ab dem Berliner Tag (20.12.2026)
  assert.equal(vorschlag({ ...m('Fallrohr', 'Können Sie uns sagen, wo es hinkommt?'), zeit: '2026-12-19T23:20:00.000Z' }, 'Nachricht')?.faellig, '2026-12-22');
  assert.equal(vorschlag(m('Lieferschein Beton', 'anbei der Lieferschein.'), 'Nachricht'), null, 'ohne Frage kein Vorschlag');
  assert.equal(vorschlag(m('Einladung Baubesprechung am 10.12.', ''), 'Termin')?.faellig, '2026-12-09');
  assert.equal(vorschlag({ ...m('Einladung Baubesprechung am 12.1.', ''), zeit: '2026-12-29T09:00:00Z' }, 'Termin')?.faellig, '2027-01-11', 'über den Jahreswechsel');
  assert.equal(vorschlag(m('Termin 3.11.', ''), 'Termin'), null, 'vergangener Termin');
  assert.equal(vorschlag(m('Bedenkenanzeige Abdichtung'), 'Behinderung')?.faellig, '2026-12-02');
  assert.equal(vorschlag(m('Mängelmeldung Treppe'), 'Mangel')?.faellig, '2026-12-05');
  assert.equal(vorschlag(m('Rechnung 7'), 'Rechnung'), null, 'Rechnungen gehen über die Prüfpflicht');
  assert.match(vorschlag(m('Mängelmeldung Treppe'), 'Mangel')!.notiz, /von Müller \(mueller@bau\.de\), eingegangen 30\.11\.2026/);
});

test('Mail einem Vorgang zuordnen: Vorschlag aus Betreff, Absender und offen', () => {
  const V = [
    { id: 'r1', projekt: 'p1', betreff: 'Mängelrüge Fenster Bad', datum: '2026-11-20', erledigt: false, firmaMails: ['info@fenster-meier.de'] },
    { id: 'r0', projekt: 'p1', betreff: 'Mängelrüge Fenster Bad', datum: '2026-10-01', erledigt: true, firmaMails: ['info@fenster-meier.de'] },
    { id: 'b1', projekt: 'p1', betreff: 'Behinderungsanzeige Gerüst', datum: '2026-11-25', erledigt: false, firmaMails: ['bau@geruest.de'] },
    { id: 'x1', projekt: 'p2', betreff: 'Mängelrüge Fenster Bad', datum: '2026-11-21', erledigt: false, firmaMails: ['info@fenster-meier.de'] },
  ];
  const m = (betreff: string, von = 'info@fenster-meier.de', projekt: string | null = 'p1') => vorgangVorschlag({ betreff, von, zeit: '2026-12-01T09:00:00Z', projekt }, V);
  assert.equal(betreffKern('AW: WG: Re: Mängelrüge Fenster Bad'), 'maengelruege fenster bad');
  assert.deepEqual(m('AW: Mängelrüge Fenster Bad'), { id: 'r1', grund: 'gleicher Betreff, Absender ist die Firma' }, 'offen und neuer vor erledigt');
  assert.deepEqual(m('Re: Mängelrüge Fenster Bad', 'kollege@andere.de'), { id: 'r1', grund: 'gleicher Betreff' });
  assert.deepEqual(m('Rückfrage', 'bau@geruest.de'), { id: 'b1', grund: 'einziger offener Vorgang mit dieser Firma' });
  assert.equal(m('Rückfrage', 'fremd@x.de'), null, 'ohne Betreff und Firma: kein Vorschlag');
  assert.equal(m('AW: Mängelrüge Fenster Bad', 'info@fenster-meier.de', null), null, 'ohne Projekt: kein Vorschlag');
  assert.equal(vorgangVorschlag({ betreff: 'AW: Mängelrüge Fenster Bad', von: '', zeit: '2026-11-19T10:00:00Z', projekt: 'p1' }, V)?.id, 'r0', 'nur Vorgänge bis zur Mail');
});

test('Zuordnung: eigene Adressen des Büros gehören zu keinem Projekt (16.12.2026: alles landete in einem Projekt mit Kollegin als Bauleitung)', async () => {
  const { eigeneAdressen } = await import('../src/module/post/eingang');
  const eigen = eigeneAdressen(['ich@buero.de', 'mail@buero.de', 'privat@gmail.com']);
  assert.ok(eigen.domains.has('buero.de') && !eigen.domains.has('gmail.com'));
  const holte = merkmale({ id: 'p1', name: 'Auf dem Holte', nummer: 'A450.22', strasse: 'Auf dem Holte 32', ort: 'Bochum' },
    [{ name: 'GK3 Büro GmbH', email: 'kollegin@buero.de' }, { name: 'Dach Meier', email: 'info@dach-meier.de' }], eigen);
  const amts = merkmale({ id: 'p2', name: 'Amtsgerichtsstraße', nummer: 'A484', strasse: 'Amtsgerichtsstr. 9', ort: 'Duisburg' }, [], eigen);
  assert.deepEqual(Object.keys(holte.mails), ['info@dach-meier.de']);
  assert.ok(!Object.keys(holte.domains).includes('buero.de') && !Object.values(holte.firmen).includes('GK3 Büro GmbH'));
  // von mir, ohne Projektbezug: nicht beim Projekt mit der Kollegin
  assert.notEqual(zuordnen(mail({ von: 'kollegin@buero.de', betreff: 'Nachricht von unbekannt', vorschau: 'Viele Grüße GK3 Büro GmbH' }), [holte, amts], ['matthias'])?.projekt, 'p1');
  // die Straße im Betreff gewinnt
  assert.equal(zuordnen(mail({ von: 'p.dunker@rohbau.de', betreff: 'Schlussrechnung Amtsgerichtsstraße', vorschau: 'anbei die Schlussrechnung', cc: ['kollegin@buero.de'] }), [holte, amts], ['matthias'])?.projekt, 'p2');
});

test('Zuordnung: Abwesenheitsnotizen und Unzustellbar nur nach dem, was die Mail selbst sagt; Verlauf nur aus eindeutigen Gründen; Fugen-s (21.12.2026)', () => {
  const T = [merkmale({ id: 't1', name: 'Amtsgerichtsstraße', nummer: 'A484', strasse: 'Amtsgerichtsstr. 9', ort: 'Duisburg' }, [{ name: 'Brandwerk', email: 'info@brandwerk.example' }]),
    merkmale({ id: 't2', name: 'Maybachstraße', nummer: 'A497', strasse: 'Maybachstraße 15a', ort: 'Essen' }, [{ name: 'Hausverwaltung Schmidt', email: 'info@hv-schmidt.example' }])];
  // Abwesenheitsnotiz auf eine Rundmail: der Absender gehört zu einem Projekt – das sagt nichts
  for (const betreff of ['Automatische Antwort: Weihnachtsgrüße von GK3', 'Automatic reply: Weihnachtsgrüße', 'Undeliverable: Weihnachtsgrüße von GK3', 'Unzustellbar: Weihnachtsgrüße'])
    assert.equal(zuordnen(mail({ betreff, von: 'info@brandwerk.example' }), T, []), null, betreff);
  assert.equal(zuordnen(mail({ betreff: 'Eingangsbestätigung', von: 'info@hv-schmidt.example', vorschau: 'Dies ist eine automatische Antwort der Hausverwaltung' }), T, []), null);
  // … wohl aber Projektnummer, Baustelle oder der Verlauf einer Mail zum Projekt
  assert.equal(zuordnen(mail({ betreff: 'Automatische Antwort: A497 Maybachstraße 15a', von: 'x@y.de' }), T, [])?.projekt, 't2');
  assert.equal(zuordnen(mail({ betreff: 'Automatische Antwort: Termin', von: 'info@hv-schmidt.example', verlauf: 'v9' }), T, [], {}, { v9: 't2' })?.grund, 'Antwort im selben Mailverlauf');
  // eindeutig ist nur, was die Mail selbst sagt oder eine Person gesetzt hat
  assert.ok(starkerGrund('Projektnummer A484') && starkerGrund('Baustelle: Amtsgerichtsstr. 9') && starkerGrund('von Hand'));
  assert.ok(!starkerGrund('Absender: Brandwerk') && !starkerGrund('Firma: Brandwerk') && !starkerGrund('Antwort im selben Mailverlauf'));
  assert.ok(automatisch({ betreff: 'Abwesenheitsnotiz', vorschau: '' }) && !automatisch({ betreff: 'AW: Weihnachtsgrüße von GK3', vorschau: 'Danke, Ihnen auch!' }));
  // das Fugen-s fehlt oft: „Amtsgerichtstr. 9“
  for (const text of ['BV: Amtsgerichtstr. 9, 47119 Duisburg', 'Amtsgerichtsstraße 9', 'Amtsgerichts-Str. 9']) assert.equal(zuordnen(mail({ betreff: `Angebote ${text}`, von: 'a@b.example' }), T, [])?.projekt, 't1', text);
  assert.equal(zuordnen(mail({ betreff: 'Amtsgericht 9 Termin', von: 'a@b.example' }), T, [])?.grund?.startsWith('Baustelle'), undefined);
});
