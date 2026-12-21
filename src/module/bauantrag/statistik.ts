// Statistikbogen (Erhebungsbogen Baugenehmigung der Hochbaustatistik, § 3 HBauStatG) – reine Rechnung:
// die Fragen des Bogens in seiner Reihenfolge (Nummern wie im Bogen, damit man sie online oder auf Papier wiederfindet),
// wann eine Frage gilt und was das Bauportal aus Gebäudemodell und Kostenermittlung schon vorschlagen kann.
// Die Antworten stehen als „Angabe im Vordruck“ (statistik:<nr>) am Projekt – derselbe Baustein wie die übrigen Angaben.

export type StatArt = 'wahl' | 'zahl' | 'text' | 'mehrfach' | 'raeume' | 'altneu' | 'raeume_altneu';
export interface StatFrage {
  nr: number; abschnitt: 'Allgemein' | 'Neubau' | 'Bestand'; titel: string; art: StatArt;
  optionen?: [string, string][]; einheit?: string; hinweis: string;
  /** gilt nur, wenn … (Antworten nach Nummer) */
  wenn?: (a: Antworten) => boolean;
}
export type Antworten = Record<number, string>;
export const SCHLUESSEL = (nr: number) => `statistik:${nr}`;

const ENERGIE: [string, string][] = [['02', 'Öl'], ['03', 'Gas'], ['04', 'Strom'], ['05', 'Fernwärme/-kälte'], ['06', 'Geothermie'], ['07', 'Umweltthermie (Luft, Wasser)'],
  ['08', 'Solarthermie'], ['09', 'Holz'], ['10', 'Biogas/Biomethan'], ['11', 'sonstige Biomasse'], ['12', 'sonstiger Energieträger']];
/** weiterer Energieträger: eigene Schlüssel 13–23 in derselben Reihenfolge */
const WEITERE: [string, string][] = [['00', 'keiner'], ...ENERGIE.map(([k, t]): [string, string] => [String(Number(k) + 11), t])];
const neubau = (a: Antworten) => a[12] === '0';
const bestand = (a: Antworten) => a[12] === '3';
const wohnen = (art: string | undefined) => art === '1' || art === '2';

export const FRAGEN: StatFrage[] = [
  { nr: 6, abschnitt: 'Allgemein', titel: 'Wirtschaftliche Zuordnung der Bauherrschaft', art: 'wahl', optionen: [['1', 'öffentliche Bauherrschaft'], ['2', 'Wohnungsunternehmen'], ['3', 'Immobilienfonds'],
    ['4', 'Land- und Forstwirtschaft, Tierhaltung, Fischerei'], ['5', 'produzierendes Gewerbe'], ['6', 'Handel, Banken, Versicherungen, Dienstleistungen, Verkehr'], ['7', 'privater Haushalt'], ['8', 'Organisation ohne Erwerbszweck']],
    hinweis: 'Gemeint ist, wer im eigenen Namen baut – nicht, wer das Vorhaben betreut. Mehrere Privatpersonen gemeinsam: privater Haushalt. Maßgeblich ist der Stand bei der Genehmigung, auch wenn später verkauft wird.' },
  { nr: 7, abschnitt: 'Allgemein', titel: 'Wie viele Gebäude umfasst der Bogen?', art: 'wahl', optionen: [['1', 'nur ein Gebäude'], ['2', 'mehrere, völlig gleiche Gebäude'], ['3', 'mehrere, nicht völlig gleiche']],
    hinweis: 'Grundsätzlich ein Bogen je Gebäude (Doppelhaus: zwei, Reihenhäuser: je Haus einer). Nur völlig gleiche Gebäude dürfen zusammen gemeldet werden.' },
  { nr: 8, abschnitt: 'Allgemein', titel: 'Wiederaufbau, Ersatzbau oder Wiederherstellung?', art: 'wahl', optionen: [['1', 'ja'], ['2', 'nein']],
    hinweis: 'Ja, wenn ein abgebrochenes oder zerstörtes Gebäude ersetzt wird – dann fragt der Bogen nach dem Jahr des Abgangs.' },
  { nr: 9, abschnitt: 'Allgemein', titel: 'Jahr des Abbruchs bzw. der Zerstörung', art: 'zahl', einheit: 'Jahr', wenn: (a) => a[8] === '1', hinweis: 'Vierstellig, z. B. 2025.' },
  { nr: 11, abschnitt: 'Allgemein', titel: 'Veranschlagte Kosten des Bauwerks', art: 'zahl', einheit: 'Tsd. €',
    hinweis: 'Kostengruppen 300 und 400 nach DIN 276 einschließlich Mehrwertsteuer, in Tausend Euro gerundet – ohne Grundstück, Außenanlagen und Baunebenkosten.' },
  { nr: 12, abschnitt: 'Allgemein', titel: 'Art der Bautätigkeit', art: 'wahl', optionen: [['0', 'Neubau (Errichtung eines neuen Gebäudes)'], ['3', 'Baumaßnahme an einem bestehenden Gebäude']],
    hinweis: 'Umbau, Ausbau, Erweiterung (Anbau, Aufstockung) und Nutzungsänderung sind Baumaßnahmen am Bestand. Ein Anbau, der ein eigenständiges Gebäude ist, zählt als Neubau.' },
  // ---- Neubau ----
  { nr: 13, abschnitt: 'Neubau', titel: 'Bauart', art: 'wahl', optionen: [['1', 'konventionell'], ['2', 'Fertigteilbau']], wenn: neubau,
    hinweis: 'Fertigteilbau: überwiegend aus geschosshohen oder raumgroßen, im Werk vorgefertigten Teilen montiert (z. B. Fertighaus). Sonst konventionell.' },
  { nr: 14, abschnitt: 'Neubau', titel: 'Gebäudeart', art: 'wahl', optionen: [['1', 'Wohngebäude (ohne Wohnheim)'], ['2', 'Wohnheim'], ['3', 'Nichtwohngebäude']], wenn: neubau,
    hinweis: 'Wohngebäude: mindestens die Hälfte der Fläche dient Wohnzwecken. Gemischt genutzt mit überwiegend Gewerbe: Nichtwohngebäude.' },
  { nr: 15, abschnitt: 'Neubau', titel: 'Sollen Eigentumswohnungen entstehen?', art: 'wahl', optionen: [['1', 'ja'], ['2', 'nein']], wenn: (a) => neubau(a) && wohnen(a[14]),
    hinweis: 'Ja, wenn Wohnungseigentum nach dem WEG gebildet werden soll.' },
  { nr: 16, abschnitt: 'Neubau', titel: 'Haustyp', art: 'wahl', optionen: [['1', 'Einzelhaus'], ['2', 'Doppelhaushälfte'], ['3', 'gereihtes Haus'], ['4', 'sonstiger Haustyp']], wenn: (a) => neubau(a) && a[14] === '1',
    hinweis: 'Einzelhaus steht frei. Doppelhaushälfte und gereihtes Haus: je Haus ein eigener Bogen.' },
  { nr: 17, abschnitt: 'Neubau', titel: 'Art des Nichtwohngebäudes', art: 'text', wenn: (a) => neubau(a) && a[14] === '3',
    hinweis: 'Kurz beschreiben, wofür das Gebäude überwiegend genutzt wird (z. B. „Bürogebäude“, „Lagerhalle“). Die dreistellige Signierziffer trägt das Statistische Amt nach, wenn du sie nicht kennst.' },
  { nr: 18, abschnitt: 'Neubau', titel: 'Überwiegend verwendeter Baustoff der Tragkonstruktion', art: 'wahl', wenn: neubau,
    optionen: [['1', 'Ziegel'], ['2', 'Kalksandstein'], ['3', 'Porenbeton'], ['4', 'Leichtbeton/Bims'], ['5', 'Stahl'], ['6', 'Stahlbeton'], ['7', 'Holz'], ['8', 'sonstiger Baustoff']],
    hinweis: 'Der Baustoff, der in den tragenden Teilen (Wände, Stützen) überwiegt – nicht der Dämmstoff oder die Fassade.' },
  { nr: 19, abschnitt: 'Neubau', titel: 'Art der Beheizung', art: 'wahl', wenn: neubau,
    optionen: [['1', 'Fernheizung'], ['2', 'Blockheizung'], ['3', 'Zentralheizung'], ['4', 'Etagenheizung'], ['5', 'Einzelraumheizung'], ['6', 'keine Heizung']],
    hinweis: 'Zentralheizung: eine Anlage im Gebäude versorgt alle Räume (auch Wärmepumpe). Blockheizung: eine Anlage versorgt mehrere Gebäude. Fernheizung: Wärme aus einem Netz.' },
  { nr: 20, abschnitt: 'Neubau', titel: 'Hauptsächlicher Energieträger der Heizung', art: 'wahl', optionen: ENERGIE, wenn: (a) => neubau(a) && a[19] !== '6',
    hinweis: 'Wärmepumpe mit Außenluft: Umweltthermie; mit Erdsonden: Geothermie. Pellets und Scheitholz: Holz.' },
  { nr: 21, abschnitt: 'Neubau', titel: 'Weiterer Energieträger der Heizung', art: 'wahl', optionen: WEITERE, wenn: (a) => neubau(a) && a[19] !== '6',
    hinweis: 'Nur der wichtigste zweite, z. B. Solarthermie zur Heizungsunterstützung oder Strom für einen Heizstab.' },
  { nr: 22, abschnitt: 'Neubau', titel: 'Hauptsächlicher Energieträger für Warmwasser', art: 'wahl', optionen: [['00', 'keine Warmwasserbereitung'], ...ENERGIE], wenn: neubau,
    hinweis: 'Meist derselbe wie bei der Heizung; Durchlauferhitzer: Strom.' },
  { nr: 23, abschnitt: 'Neubau', titel: 'Weiterer Energieträger für Warmwasser', art: 'wahl', optionen: WEITERE, wenn: neubau, hinweis: 'z. B. Solarthermie auf dem Dach.' },
  { nr: 24, abschnitt: 'Neubau', titel: 'Lüftungsanlage', art: 'wahl', optionen: [['1', 'ja, mit Wärmerückgewinnung'], ['2', 'ja, ohne Wärmerückgewinnung'], ['3', 'nein']], wenn: neubau,
    hinweis: 'Fensterlüftung und einzelne Abluftventilatoren (Bad, Küche): nein.' },
  { nr: 25, abschnitt: 'Neubau', titel: 'Kühlungsanlage', art: 'wahl', optionen: [['1', 'ja, elektrisch'], ['2', 'ja, thermisch'], ['3', 'nein']], wenn: neubau,
    hinweis: 'Eine reversible Wärmepumpe, die aktiv kühlt, ist eine elektrische Kühlung.' },
  { nr: 26, abschnitt: 'Neubau', titel: 'Wie werden die Anforderungen des GEG an erneuerbare Energien erfüllt?', art: 'mehrfach', wenn: neubau,
    optionen: [['01', 'Holz, Bioöl, Biogas, Biomethan'], ['02', 'sonstige erneuerbare Energie (z. B. Wärmepumpe, Solar)'], ['04', 'Kraft-Wärme-Kopplung'], ['05', 'Wärmerückgewinnung'],
      ['06', 'sonstige Abwärme'], ['08', 'Fernwärme'], ['09', 'gemeinschaftliche Wärmeversorgung'], ['11', 'Befreiung'], ['12', 'Sonstiges']],
    hinweis: 'Mehrere Antworten möglich – alles, was zur Erfüllung beiträgt (Nachweis aus dem GEG-Nachweis bzw. Wärmeschutz).' },
  { nr: 27, abschnitt: 'Neubau', titel: 'Rauminhalt (Brutto-Rauminhalt nach DIN 277)', art: 'zahl', einheit: 'm³', wenn: neubau, hinweis: 'In vollen Kubikmetern.' },
  { nr: 28, abschnitt: 'Neubau', titel: 'Anzahl der Vollgeschosse', art: 'zahl', wenn: neubau, hinweis: 'Vollgeschosse nach Landesbauordnung (NRW: § 2 Abs. 5 BauO NRW) – Keller und Dachgeschoss nur, wenn sie Vollgeschosse sind.' },
  { nr: 29, abschnitt: 'Neubau', titel: 'Nutzfläche (ohne Wohnfläche)', art: 'zahl', einheit: 'm²', wenn: neubau,
    hinweis: 'Nur Flächen, die nicht Wohnzwecken dienen (Büro, Laden, Lager). Bei reinen Wohngebäuden meist 0.' },
  { nr: 30, abschnitt: 'Neubau', titel: 'Wohnfläche aller Wohnungen (WoFlV)', art: 'zahl', einheit: 'm²', wenn: neubau, hinweis: 'Nach Wohnflächenverordnung; bei Nichtwohngebäuden nur, wenn Wohnungen darin sind.' },
  { nr: 31, abschnitt: 'Neubau', titel: 'Wohnungen nach Anzahl der Räume (einschließlich Küche)', art: 'raeume', wenn: neubau,
    hinweis: 'Räume ab 6 m² zählen, die Küche mit; Bad, Flur und Abstellraum nicht. Je Raumzahl die Anzahl der Wohnungen.' },
  // ---- Bestand ----
  { nr: 32, abschnitt: 'Bestand', titel: 'Ändert sich der Nutzungsschwerpunkt (Wohnen ↔ Nichtwohnen)?', art: 'wahl', optionen: [['1', 'nein'], ['2', 'ja']], wenn: bestand,
    hinweis: 'Ja, wenn aus einem Wohngebäude ein Nichtwohngebäude wird oder umgekehrt – dann gehört zusätzlich ein Abgangsbogen dazu.' },
  { nr: 34, abschnitt: 'Bestand', titel: 'Gebäudeart nach der Maßnahme', art: 'wahl', optionen: [['1', 'Wohngebäude (ohne Wohnheim)'], ['2', 'Wohnheim'], ['3', 'Nichtwohngebäude']], wenn: bestand,
    hinweis: 'Die künftige Nutzung nach Abschluss der Baumaßnahme.' },
  { nr: 35, abschnitt: 'Bestand', titel: 'Sollen Eigentumswohnungen entstehen?', art: 'wahl', optionen: [['1', 'ja'], ['2', 'nein']], wenn: (a) => bestand(a) && wohnen(a[34]), hinweis: 'Ja, wenn Wohnungseigentum gebildet werden soll.' },
  { nr: 36, abschnitt: 'Bestand', titel: 'Art des Nichtwohngebäudes', art: 'text', wenn: (a) => bestand(a) && a[34] === '3', hinweis: 'Kurz beschreiben, wofür das Gebäude danach überwiegend genutzt wird.' },
  { nr: 37, abschnitt: 'Bestand', titel: 'Nutzfläche vorher / nachher', art: 'altneu', einheit: 'm²', wenn: bestand, hinweis: 'Nur Flächen, die nicht Wohnzwecken dienen – vor und nach der Maßnahme.' },
  { nr: 38, abschnitt: 'Bestand', titel: 'Wohnfläche vorher / nachher', art: 'altneu', einheit: 'm²', wenn: bestand, hinweis: 'Nach Wohnflächenverordnung – vor und nach der Maßnahme.' },
  { nr: 39, abschnitt: 'Bestand', titel: 'Wohnungen nach Anzahl der Räume, vorher / nachher', art: 'raeume_altneu', wenn: bestand, hinweis: 'Räume wie bei Frage 31 gezählt, je Zustand.' },
];

/** gilt die Frage bei diesen Antworten? */
export const gilt = (f: StatFrage, a: Antworten) => !f.wenn || f.wenn(a);
/** die Fragen, die bei diesen Antworten zu beantworten sind */
export const geltende = (a: Antworten) => FRAGEN.filter((f) => gilt(f, a));
export const offene = (a: Antworten) => geltende(a).filter((f) => !String(a[f.nr] ?? '').trim());

/** Wohnungen nach Räumen: „1:0;2:1;…;7:0“ ↔ Zahlen 1–7 (7 = sieben oder mehr) */
export const RAUMZAHLEN = [1, 2, 3, 4, 5, 6, 7];
export function raeumeLesen(s: string | undefined): Record<number, number | null> {
  const r: Record<number, number | null> = {};
  for (const t of String(s ?? '').split(';')) { const m = /^(\d):(\d+)$/.exec(t.trim()); if (m) r[Number(m[1])] = Number(m[2]); }
  return r;
}
export const raeumeText = (r: Record<number, number | null>) => RAUMZAHLEN.filter((k) => r[k] != null).map((k) => `${k}:${r[k]}`).join(';');
/** alt/neu: „alt|neu“ */
export const altNeuLesen = (s: string | undefined): [string, string] => { const [a = '', n = ''] = String(s ?? '').split('|'); return [a, n]; };

/** Lesbarer Text einer Antwort (für die Übersicht zum Abschreiben ins Online-Formular). */
export function antwortText(f: StatFrage, wert: string | undefined): string {
  const w = String(wert ?? '');
  if (!w) return '';
  if (f.art === 'wahl') { const o = f.optionen?.find(([k]) => k === w); return o ? `${o[0]} · ${o[1]}` : w; }
  if (f.art === 'mehrfach') return w.split(',').map((k) => f.optionen?.find(([x]) => x === k)).filter(Boolean).map((o) => `${o![0]} · ${o![1]}`).join('; ');
  if (f.art === 'raeume') { const r = raeumeLesen(w); return RAUMZAHLEN.filter((k) => r[k]).map((k) => `${r[k]}× ${k === 7 ? '7+' : k} Räume`).join(', ') || 'keine Wohnungen'; }
  if (f.art === 'raeume_altneu') { const [a, n] = altNeuLesen(w); return `vorher ${antwortText({ ...f, art: 'raeume' }, a) || '–'} · nachher ${antwortText({ ...f, art: 'raeume' }, n) || '–'}`; }
  if (f.art === 'altneu') { const [a, n] = altNeuLesen(w); return `vorher ${a || '–'} · nachher ${n || '–'}${f.einheit ? ` ${f.einheit}` : ''}`; }
  return `${w}${f.einheit && f.einheit !== 'Jahr' ? ` ${f.einheit}` : ''}`;
}

// ---------- Vorschläge aus dem Bauportal ----------
type W = Record<string, unknown>;
export interface StatQuellen { gebaeude: W[]; kosten?: { name: string; kg300: number; kg400: number }; herstellung?: number | null; /** Vollgeschosse aus den Berechnungen zum Antrag (21.12.2026) */ vollgeschosse?: number | null }
export interface Vorschlag { wert: string; herkunft: string }

const IM_BESTAND = ['anbau', 'aufstockung', 'umbau', 'wohnungssanierung', 'kernsanierung', 'energetisch', 'instandsetzung', 'innenausbau'];
const liste = (v: unknown) => (Array.isArray(v) ? v.map(String) : String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean));
const zahl = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Was Gebäudemodell und Kostenermittlung schon sagen – je Frage ein Vorschlag mit Herkunft (gilt erst, wenn man ihn übernimmt). */
export function vorschlaege(q: StatQuellen, a: Antworten): Record<number, Vorschlag> {
  const v: Record<number, Vorschlag> = {};
  const g = q.gebaeude[0] ?? {};
  const GM = 'Gebäudemodell';
  const setz = (nr: number, wert: string | number | null | undefined, herkunft: string) => { if (wert !== null && wert !== undefined && String(wert) !== '') v[nr] = { wert: String(wert), herkunft }; };
  if (q.kosten && q.kosten.kg300 + q.kosten.kg400 > 0) setz(11, Math.round((q.kosten.kg300 + q.kosten.kg400) / 1000), `Kostenermittlung „${q.kosten.name}“, KG 300 + 400`);
  else if (zahl(q.herstellung)) setz(11, Math.round(zahl(q.herstellung)! / 1000), 'Herstellungskosten des Antrags');
  const m = liste(g.massnahme);
  if (m.includes('neubau')) setz(12, '0', GM); else if (m.some((x) => IM_BESTAND.includes(x))) setz(12, '3', GM);
  setz(7, q.gebaeude.length === 1 ? '1' : null, GM);
  const art = ({ efh: '1', mfh: '1', wohnung: '1', wohn_geschaeft: '1', buero: '3', bildung: '3', gesundheit: '3', gewerbe: '3', handel: '3', sonder: '3', garage: '3', landwirtschaft: '3' } as Record<string, string>)[String(g.nutzung ?? '')];
  setz(14, art, GM); setz(34, art, GM);
  if (g.nutzung === 'efh') setz(16, '1', `${GM} (Ein-/Zweifamilienhaus – Doppel- oder Reihenhaus prüfen)`);
  setz(18, ({ stahlbeton: '6', holzrahmen: '7', brettsperrholz: '7' } as Record<string, string>)[String(g.tragwerk ?? '')], GM);
  const hz = String(g.heizung ?? '');
  const heiz: Record<string, [string, string, string]> = { wp_luft: ['3', '07', '02'], wp_sole: ['3', '06', '02'], gas: ['3', '03', ''], fernwaerme: ['1', '05', '08'], pellet: ['3', '09', '01'] };
  if (heiz[hz]) { setz(19, heiz[hz]![0], GM); setz(20, heiz[hz]![1], GM); setz(22, heiz[hz]![1], `${GM} (wie die Heizung)`); }
  const lu = ({ zentral: '1', fenster: '3' } as Record<string, string>)[String(g.lueftung ?? '')]; setz(24, lu, GM);
  const geg = [heiz[hz]?.[2], g.lueftung === 'zentral' ? '05' : ''].filter(Boolean).join(','); setz(26, geg, GM);
  setz(27, zahl(g.bri) != null ? Math.round(zahl(g.bri)!) : null, GM);
  if (q.vollgeschosse) setz(28, String(q.vollgeschosse), 'Berechnungen zum Antrag (§ 2 Abs. 6 BauO NRW)');
  else setz(28, zahl(g.geschosszahl), `${GM} (Geschosse – ob Vollgeschosse, prüfen)`);
  const wf = zahl(g.wohnflaeche);
  if (wf != null) { const wohnbau = wohnen(a[14] ?? art); setz(wohnbau ? 30 : 29, Math.round(wf), GM); if (wohnbau) setz(29, 0, GM); }
  return v;
}

/** Text für die KI (über den KI-Ausgang, anonymisiert): eine Frage, ihre Antworten und was über das Vorhaben bekannt ist. */
export function kiFrage(f: StatFrage, beschreibung: string): string {
  return [`Frage ${f.nr} des Erhebungsbogens Baugenehmigung (Hochbaustatistik): ${f.titel}`,
    f.optionen ? `Antworten (Schlüssel · Text):\n${f.optionen.map(([k, t]) => `${k} · ${t}`).join('\n')}` : `Antwort: ${f.art === 'zahl' ? `Zahl${f.einheit ? ` in ${f.einheit}` : ''}` : 'kurzer Text'}`,
    `Ausfüllhinweis: ${f.hinweis}`, `Was über das Vorhaben bekannt ist:\n${beschreibung || '(nichts)'}`].join('\n\n');
}
