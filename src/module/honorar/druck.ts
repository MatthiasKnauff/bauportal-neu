// Ausdruck der Honorarrechnung (wie bisher): Blatt 1 Empfänger und Rechnungsbetrag, Blatt 2 die Erläuterung – Grundlagen, Leistungsstand
// je Phase, Umbauzuschlag, Nebenkosten, Fremdleistungen und die bisherigen Rechnungen. Gedruckt wird aus der Berechnung, die an der
// Rechnung steht (beim Stellen eingefroren) – im Browser und auf dem Server gleich.
import { datumText } from '../../kern/datum';
import { leistungszeitraum } from './erechnung';
import type { DruckTabelle, Druckquelle } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { empfaenger } from '../bauantrag/anschreiben';
import { ARTEN, MWST, auftragAus, rechne, satzText, tafelNachbarn, ZONEN, type abrechnung } from './rechnen';
import { BUERO_ID } from '../verwaltung/beipackzettel';
import { HONORAR_EINSTELLUNG_ID } from './beipackzettel';
import { euro, projektTitel, jsonAus } from '../../kern/werttext';

/** Werte einer Version (honorar_version.stand) – die Felder des Auftrags zur Zeit der Version */
export function versionsStand(w: Werte): Werte { const x = jsonAus<Werte>(w.stand, {}); return typeof x === 'object' ? x : {}; }

/** Was an der Rechnung steht: die Abrechnung und die Grundlagen des Auftrags zur Zeit der Rechnung. */
// Stände von vor dem 17.12.2026 haben weder zusatz/zwischen noch kosten_info/ziel – der Ausdruck kommt ohne sie aus
export type Stand = Omit<ReturnType<typeof abrechnung>, 'zusatz' | 'zusatzSumme' | 'zwischen'> & Partial<Pick<ReturnType<typeof abrechnung>, 'zusatz' | 'zusatzSumme' | 'zwischen'>>
  & { art: string; kosten: number; zone: number; satz: number; grund: number; summeLph: number; nk_art: string; nk_p: number; umbau_p: number; mwst_p: number; kosten_info?: string; ziel?: number };
export function standLesen(w: Werte): Stand | null { const x = jsonAus<Stand | null>(w.stand, null); return x && typeof x === 'object' && 'betrag' in x ? x : null; }

const pz = (v: number) => `${(v ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const zwei = (zeilen: [string, string, ('summe' | undefined)?][]): DruckTabelle => ({ spalten: [{ titel: '' }, { titel: '', rechts: true }], zeilen: zeilen.map(([a, b, art]) => ({ zellen: [a, b], ...(art ? { art } : {}) })) });

/** Vertragstext, wenn das Büro (noch) keinen eigenen hat – ein Vorschlag, vor der ersten Verwendung prüfen. */
export const VERTRAG_TEXT_AB_WERK = 'Änderungen und Ergänzungen dieses Vertrags bedürfen der Textform.\nSoweit dieser Vertrag nichts anderes regelt, gelten die §§ 650p ff. BGB und die HOAI 2021.\nSollte eine Bestimmung dieses Vertrags unwirksam sein, bleibt der Vertrag im Übrigen wirksam.';
const absaetze = (titel: string, l: string[]): DruckTabelle => ({ titel, fliesstext: true, spalten: [{ titel: '' }], zeilen: l.filter(Boolean).map((t) => ({ zellen: [t] })) });

// Anlage 1 zu Art. 246a § 1 Abs. 2 Satz 2 EGBGB – Muster für die Widerrufsbelehrung, Dienstleistung, Frist ab Vertragsschluss
// (Gestaltungshinweise 1 a und 6). Wortlaut des Gesetzes – nur {buero} wird gefüllt, damit die Gesetzlichkeitsfiktion gilt.
const BELEHRUNG: [('h' | 'p'), string][] = [
  ['h', 'Widerrufsrecht'],
  ['p', 'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.'],
  ['p', 'Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.'],
  ['p', 'Um Ihr Widerrufsrecht auszuüben, müssen Sie uns ({buero}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.'],
  ['p', 'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.'],
  ['h', 'Folgen des Widerrufs'],
  ['p', 'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.'],
  ['p', 'Haben Sie verlangt, dass die Dienstleistungen während der Widerrufsfrist beginnen sollen, so haben Sie uns einen angemessenen Betrag zu zahlen, der dem Anteil der bis zu dem Zeitpunkt, zu dem Sie uns von der Ausübung des Widerrufsrechts hinsichtlich dieses Vertrags unterrichten, bereits erbrachten Dienstleistungen im Vergleich zum Gesamtumfang der im Vertrag vorgesehenen Dienstleistungen entspricht.'],
];
// Anlage 2 zu Art. 246a § 1 Abs. 2 Satz 1 Nr. 1 EGBGB – Muster-Widerrufsformular
const FORMULAR = ['(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)', '– An {buero}:',
  '– Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*)/die Erbringung der folgenden Dienstleistung (*)',
  '– Bestellt am (*)/erhalten am (*)', '– Name des/der Verbraucher(s)', '– Anschrift des/der Verbraucher(s)', '– Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)', '– Datum', '(*) Unzutreffendes streichen.'];
/** Name, Anschrift, Telefon und E-Mail des Büros – so verlangt es das Muster. */
const bueroLang = (b: Werte, kurz = false) => [b.name, b.strasse, [b.plz, b.ort].filter(Boolean).join(' '), !kurz && b.telefon ? `Telefon ${String(b.telefon)}` : '', b.email ? (kurz ? String(b.email) : `E-Mail ${String(b.email)}`) : ''].filter(Boolean).map(String).join(', ');
const bueroBraucht = [{ objekt: 'buero', feld: 'id', fest: BUERO_ID }] as Druckquelle['braucht'];

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'honorar.widerruf': {
    braucht: bueroBraucht,
    tabellen: (hole): DruckTabelle[] => { const b = hole('buero', 'id', BUERO_ID)[0]?.werte ?? {};
      const t: DruckTabelle[] = []; let aktuell: DruckTabelle | null = null;
      for (const [art, text] of BELEHRUNG) { if (art === 'h') { aktuell = absaetze(text, []); t.push(aktuell); } else aktuell!.zeilen.push({ zellen: [text.replace('{buero}', bueroLang(b))] }); }
      t.push(absaetze('', ['Ende der Widerrufsbelehrung']));
      return t; },
  },
  'honorar.widerruf_formular': {
    braucht: bueroBraucht,
    tabellen: (hole): DruckTabelle[] => { const b = hole('buero', 'id', BUERO_ID)[0]?.werte ?? {}; return [absaetze('', FORMULAR.map((x) => x.replace('{buero}', bueroLang(b, true))))]; },
  },
  'honorar.vorzeitig': {   // nur, wenn der vorzeitige Beginn gewünscht ist
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => (e.werte.vertrag_vorzeitig === true ? [absaetze('Verlangen des vorzeitigen Beginns (§ 357a Abs. 2 BGB)', ['☐ Ich/wir verlange(n) ausdrücklich, dass das Architekturbüro mit den vereinbarten Leistungen schon vor Ablauf der Widerrufsfrist beginnt. Mir/uns ist bekannt, dass ich/wir bei einem Widerruf einen angemessenen Betrag für die bis dahin erbrachten Leistungen zu zahlen habe(n) und dass das Widerrufsrecht erlischt, wenn die Leistungen vollständig erbracht sind.'])] : []),
  },
  'honorar.vertrag_parteien': {
    braucht: [{ objekt: 'kontakt', feld: 'id', wert: 'auftraggeber' }, { objekt: 'buero', feld: 'id', fest: BUERO_ID }],
    tabellen: (hole, e): DruckTabelle[] => {
      const ag = empfaenger(hole('kontakt', 'id', String(e.werte.auftraggeber ?? ''))[0]?.werte), b = hole('buero', 'id', BUERO_ID)[0]?.werte ?? {};
      const buero = [String(b.name ?? ''), String(b.strasse ?? ''), [b.plz, b.ort].filter(Boolean).join(' ')].filter(Boolean);
      return [absaetze('', ['zwischen', ...(ag.length ? ag : ['Auftraggeber:in (bitte am Auftrag eintragen)']), '– nachstehend „Auftraggeber:in“ –', 'und', ...buero, '– nachstehend „Architekt:in“ –'])];
    },
  },
  'honorar.vertrag': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'honorar_nk', feld: 'auftrag', wert: 'id' }, { objekt: 'honorar_einstellung', feld: 'id', fest: HONORAR_EINSTELLUNG_ID }],
    tabellen: (hole, e): DruckTabelle[] => {
      const a = auftragAus(e.werte), k = rechne(a, {}, hole('honorar_nk', 'auftrag', e.id).reduce((x, n) => x + (Number(n.werte.betrag) || 0), 0));
      const p = hole('projekt', 'id', String(e.werte.projekt ?? ''))[0]?.werte ?? {}, ein = hole('honorar_einstellung', 'id', HONORAR_EINSTELLUNG_ID)[0]?.werte ?? {};
      const adr = [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      let n = 0; const par = (titel: string) => `§ ${++n}  ${titel}`;
      const t: DruckTabelle[] = [absaetze(par('Gegenstand des Vertrags'), [`Bauvorhaben: ${projektTitel(p)}${adr ? ` (${adr})` : ''}`,
        `Leistung: ${String(e.werte.name ?? '')}${e.werte.auftrag_umfang ? ` – ${String(e.werte.auftrag_umfang)}` : ''}`])];
      if (a.art === 'hoai') {
        t.push(absaetze(par('Leistungen der Architekt:in'), ['Die Architekt:in erbringt für das Objekt die Grundleistungen des Leistungsbilds Gebäude und Innenräume (§ 34 HOAI 2021 mit Anlage 10.1) in folgenden Leistungsphasen:']));
        t.push({ spalten: [{ titel: 'Leistungsphase' }, { titel: 'Anteil', rechts: true }], zeilen: k.phasen.filter((x) => x.an).map((x) => ({ zellen: [`${x.key.replace('lph', 'LPh ')} ${x.name}`, pz(x.p)] })) });
        t.push(absaetze('', ['Besondere Leistungen werden nur erbracht und vergütet, wenn sie gesondert vereinbart sind.']));
      } else t.push(absaetze(par('Leistungen der Architekt:in'), [`Die Architekt:in erbringt folgende Leistungen: ${String(e.werte.name ?? '')}.`, String(e.werte.notiz ?? '').slice(0, 1200)]));
      const h: [string, string, ('summe' | undefined)?][] = [];
      if (a.art === 'hoai') h.push(['Anrechenbare Kosten (netto, vorläufig)', euro(a.kosten)], ['Honorarzone', ZONEN[a.zone - 1] ?? ''], ['Honorarsatz', satzText(a.satz)], ['Honorar der beauftragten Leistungsphasen', euro(k.summeLph)], ...(k.umbau ? [[`Umbauzuschlag ${pz(a.umbau)} (§ 36 HOAI)`, euro(k.umbau)] as [string, string]] : []));
      else if (a.art === 'pauschal') h.push(['Pauschalhonorar (netto)', euro(k.summeLph)]);
      h.push([`Nebenkosten (§ 14 HOAI) ${a.nk_art === 'pauschal' ? `pauschal ${pz(a.nk_p)}` : 'nach Aufwand mit Nachweis'}`, a.nk_art === 'pauschal' && a.art !== 'stunden' ? euro(k.nk) : '']);
      if (a.art !== 'stunden') h.push(['Honorar netto', euro(k.netto), 'summe']);
      t.push(absaetze(par('Honorar'), [a.art === 'hoai' ? 'Das Honorar richtet sich nach der HOAI 2021 (§§ 33–35). Grundlage sind die anrechenbaren Kosten nach der Kostenberechnung, solange diese nicht vorliegt nach der Kostenschätzung (§ 6 Abs. 1 HOAI).'
        : a.art === 'stunden' ? `Abrechnung nach Aufwand: ${e.werte.satz_h ? `${euro(Number(e.werte.satz_h))} je Stunde` : 'Stundensätze je Mitarbeiter:in nach Vereinbarung'}, je angefangene ${Number(e.werte.einheit) || 15} Minuten, mit Stundennachweis.` : '']), zwei(h),
        absaetze('', [`Hinzu kommt die gesetzliche Umsatzsteuer (derzeit ${pz(MWST)}).`]));
      t.push(absaetze(par('Zahlungen'), [`Abschlagszahlungen können in angemessenen zeitlichen Abständen für nachgewiesene Leistungen gefordert werden (§ 15 Abs. 2 HOAI). Das Honorar wird fällig, wenn die Leistung abgenommen und eine prüffähige Schlussrechnung überreicht worden ist (§ 15 Abs. 1 HOAI). Rechnungen sind innerhalb von ${Number(ein.zahlungsziel) || 14} Tagen nach Zugang zu bezahlen.`]));
      t.push(absaetze(par('Termine'), [String(e.werte.vertrag_termine || 'Die Termine werden zwischen den Vertragsparteien einvernehmlich festgelegt.')]));
      if (ein.haftpflicht) t.push(absaetze(par('Haftpflichtversicherung'), [`Die Architekt:in unterhält eine Berufshaftpflichtversicherung: ${String(ein.haftpflicht)}.`]));
      const weitere = [...String(ein.vertrag_text || VERTRAG_TEXT_AB_WERK).split('\n'), ...String(e.werte.vertrag_besonderes ?? '').split('\n')].map((x) => x.trim()).filter(Boolean);
      t.push(absaetze(par('Weitere Vereinbarungen'), weitere.map((x, i) => `${i + 1}. ${x}`)));
      return t;
    },
  },
  // Honorarangebot bzw. Honoraraufstellung (wie bisher): Grundlagen, Leistungsphasen mit Anteil und Honorar, Umbau, Nebenkosten, Summen
  'honorar.angebot': {
    braucht: [{ objekt: 'honorar_nk', feld: 'auftrag', wert: 'id' }, { objekt: 'honorar_einstellung', feld: 'id', fest: HONORAR_EINSTELLUNG_ID }],
    tabellen: (hole, e): DruckTabelle[] => {
      const a = auftragAus(e.werte), k = rechne(a, {}, hole('honorar_nk', 'auftrag', e.id).reduce((x, n) => x + (Number(n.werte.betrag) || 0), 0));
      // Stundensatz wie bisher: der des Auftrags, sonst der des Büros (Einstellungen Honorar), sonst je Mitarbeiter:in
      const satz = Number(e.werte.satz_h) || Number(hole('honorar_einstellung', 'id', HONORAR_EINSTELLUNG_ID)[0]?.werte.satz) || 0;
      // wie bisher: bei HOAI „Grundlagen (HOAI 2021, Gebäude, §§ 33–35)“ mit der Herkunft der Kosten, bei Aufwand Stundensatz und Einheit
      const t: DruckTabelle[] = [{ titel: a.art === 'hoai' ? 'Grundlagen (HOAI 2021, Gebäude, §§ 33–35)' : 'Grundlagen', ...zwei([['Honorar', ARTEN.find(([x]) => x === a.art)?.[1] ?? a.art],
        ...(a.art === 'hoai' ? [['Anrechenbare Kosten (netto)', euro(a.kosten)], ...(e.werte.kosten_info ? [[`   ${String(e.werte.kosten_info)}`, '']] : []), ['Honorarzone', ZONEN[a.zone - 1] ?? ''], ['Honorarsatz', satzText(a.satz)], ['Honorar für 100 % der Leistungen (Honorartafel § 35 HOAI)', euro(k.grund)]] as [string, string][]
          : a.art === 'stunden' ? [[`Stundensatz ${satz ? euro(satz) : 'je Mitarbeiter:in'} · Abrechnung je angefangene ${Number(e.werte.einheit) || 15} Minuten`, '']] as [string, string][] : [])]) }];
      if (a.art === 'hoai') t.push({ titel: 'Leistungen (§ 34 HOAI)', spalten: [{ titel: 'Leistungsphase' }, { titel: 'Anteil', rechts: true }, { titel: 'Honorar', rechts: true }],
        zeilen: [...k.phasen.filter((p) => p.an).map((p) => ({ zellen: [`${p.key.replace('lph', 'LPh ')} ${p.name}`, pz(p.p), euro(p.honorar)] })),
          { zellen: ['Summe Leistungsphasen', pz(k.phasen.filter((p) => p.an).reduce((x, p) => x + p.p, 0)), euro(k.summeLph)], art: 'summe' as const }] });
      const z: [string, string, ('summe' | undefined)?][] = [];
      if (a.art !== 'hoai') z.push([a.art === 'pauschal' ? 'Pauschalhonorar' : 'Bisheriger Aufwand', euro(k.summeLph)]);
      if (k.umbau) z.push([`Umbauzuschlag ${pz(a.umbau)} (§ 36 HOAI)`, euro(k.umbau)]);
      // nach Aufwand wie bisher mit der Summe der eingetragenen Nebenkosten – ohne Einträge „nach Nachweis“
      z.push([a.nk_art === 'pauschal' ? `Nebenkosten ${pz(a.nk_p)} (§ 14 HOAI)` : 'Nebenkosten nach Aufwand (§ 14 HOAI)', a.nk_art === 'pauschal' || k.nk ? euro(k.nk) : 'nach Nachweis']);
      z.push(['Honorar netto', euro(k.netto), 'summe'], [`zzgl. ${pz(MWST)} Umsatzsteuer`, euro(k.mwst)], ['Honorar brutto', euro(k.brutto), 'summe']);
      t.push({ titel: 'Honorar', ...zwei(z) });
      return t;
    },
  },
  // dieselben Tabellen aus dem Stand einer Version (Felder des Auftrags zur Zeit der Version; Nebenkosten nach Aufwand die des Auftrags)
  'honorar.angebot_version': {
    braucht: [{ objekt: 'honorar_nk', feld: 'auftrag', wert: 'auftrag' }, { objekt: 'honorar_einstellung', feld: 'id', fest: HONORAR_EINSTELLUNG_ID }],
    tabellen: (hole, e): DruckTabelle[] => DRUCKQUELLEN['honorar.angebot']!.tabellen(hole, { id: String(e.werte.auftrag ?? ''), werte: versionsStand(e.werte) }),
  },
  'honorar.bindefrist_version': {
    braucht: [],
    tabellen: (hole, e): DruckTabelle[] => DRUCKQUELLEN['honorar.bindefrist']!.tabellen(hole, { id: e.id, werte: versionsStand(e.werte) }),
  },
  'honorar.bindefrist': {   // nur mit Bindefrist
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => (e.werte.angebot_bindefrist ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: [{ zellen: [`An dieses Angebot halten wir uns bis zum ${datumText(String(e.werte.angebot_bindefrist))} gebunden.`] }] }] : []),
  },
  'honorar.angebot_an': {
    braucht: [{ objekt: 'kontakt', feld: 'id', wert: 'auftraggeber' }],
    tabellen: (hole, e): DruckTabelle[] => { const z = empfaenger(hole('kontakt', 'id', String(e.werte.auftraggeber ?? ''))[0]?.werte); return z.length ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: z.map((t) => ({ zellen: [t] })) }] : []; },
  },
  'honorar.empfaenger': {
    braucht: [{ objekt: 'kontakt', feld: 'id', wert: 'empfaenger' }],
    tabellen: (hole, e): DruckTabelle[] => { const z = empfaenger(hole('kontakt', 'id', String(e.werte.empfaenger ?? ''))[0]?.werte); return z.length ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: z.map((t) => ({ zellen: [t] })) }] : []; },
  },
  'honorar.betrag': {
    braucht: [{ objekt: 'honorar_auftrag', feld: 'id', wert: 'auftrag' }],   // Auftragsdatum: Beginn des Leistungszeitraums der ersten Rechnung
    tabellen: (h, e): DruckTabelle[] => {
      const s = standLesen(e.werte); if (!s) return [];
      // Leistungszeitraum (§ 14 UStG, Entscheidung 16.12.2026): seit der Vorrechnung bis zum Rechnungsdatum – derselbe wie in der XRechnung
      const datum = String(e.werte.datum ?? ''), au = h('honorar_auftrag', 'id', String(e.werte.auftrag ?? ''))[0];
      const lz = datum ? leistungszeitraum(s, datum, String(au?.werte.auftrag_datum ?? '') || undefined) : undefined;
      const t: DruckTabelle[] = lz ? [zwei([['Leistungszeitraum', lz.von ? `${datumText(lz.von)} – ${datumText(lz.bis)}` : `bis ${datumText(lz.bis)}`]])] : [];
      // Rechnungsbetrag und Zahlbetrag in drei Spalten netto · MwSt · brutto (Wunsch 17.12.2026, wie A494 A10): die Leistung kumuliert,
      // abzüglich der Zahlungen auf die Rechnungen davor (stornierte genannt, noch offene mit ihrem Betrag) – Stände von vorher: der Rechnungen
      const mw = (n: number) => Math.round(n * s.mwst_p) / 100, drei = (n: number, m = mw(n)) => [euro(n), euro(m), euro(Math.round((n + m) * 100) / 100)];
      const zeilen: DruckTabelle['zeilen'] = [{ zellen: ['Rechnungsbetrag', ...drei(s.kum)] }];
      if (s.frueher.length) zeilen.push({ zellen: ['abzüglich:', '', '', ''] });
      for (const f of s.frueher) {
        const was = `${f.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${f.nr}`;
        if (f.storniert) zeilen.push({ zellen: [`Storniert: ${was}`, '', '', ''] });
        else if (f.zahlung === undefined) zeilen.push({ zellen: [`${was} vom ${datumText(f.datum)}`, ...drei(-f.betrag)] });
        else if (f.zahlung === null) zeilen.push({ zellen: [`${was} vom ${datumText(f.datum)} (offen)`, ...drei(-f.betrag)] });
        else zeilen.push({ zellen: [`Zahlung auf ${was}`, ...drei(-f.zahlung, -(Math.round(((f.zahlungBrutto ?? 0) - f.zahlung) * 100) / 100))] });
      }
      zeilen.push({ zellen: [s.frueher.length ? 'Zahlbetrag' : 'Rechnungsbetrag', euro(s.betrag), euro(s.mwst), euro(s.brutto)], art: 'summe' });
      if (!s.frueher.length) zeilen.splice(0, 1);
      t.push({ spalten: [{ titel: '' }, { titel: 'netto', rechts: true }, { titel: `MwSt. ${pz(s.mwst_p)}`, rechts: true }, { titel: 'brutto', rechts: true }], zeilen, zusammen: zeilen.length });
      if (s.ziel && s.brutto > 0) t.push(absaetze('', [`Bitte überweisen Sie den Betrag innerhalb von ${s.ziel} Tagen auf unsere unten stehende Kontoverbindung.`]));
      return t;
    },
  },
  'honorar.erlaeuterung': {
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => {
      const s = standLesen(e.werte); if (!s) return [];
      const t: DruckTabelle[] = [];
      t.push({ titel: 'Grundlagen', ...zwei([['Honorar', ARTEN.find(([k]) => k === s.art)?.[1] ?? s.art],
        ...(s.art === 'hoai' ? [['Anrechenbare Kosten', euro(s.kosten)], ...(s.kosten_info ? [['Kostengrundlage', s.kosten_info]] : []), ['Honorarzone', ZONEN[s.zone - 1] ?? ''], ['Honorarsatz', satzText(s.satz)], ['Honorar für 100 % der Leistungen', euro(s.grund)]] as [string, string][] : []),
        ['Honorar gesamt (beauftragte Leistungen)', euro(s.summeLph)]]) });
      // Honorartafel § 35 um die anrechenbaren Kosten (Wunsch 17.12.2026, wie A494 A10): Tafelwert darunter, interpoliert, darüber
      const tn = s.art === 'hoai' ? tafelNachbarn(s.kosten, s.zone) : null;
      if (tn) t.push({ titel: `Honorartafel § 35 HOAI, Honorarzone ${ZONEN[s.zone - 1] ?? ''}`, spalten: [{ titel: 'anrechenbare Kosten', rechts: true }, { titel: '' }, { titel: 'Basishonorarsatz', rechts: true }, { titel: 'Mittelsatz', rechts: true }, { titel: 'oberer Honorarsatz', rechts: true }],
        zeilen: tn.map((z) => ({ zellen: [euro(z.kosten), z.art === 'tafel' ? 'Tafelwert' : 'interpoliert', euro(z.basis), euro(z.mitte), euro(z.oben)], ...(z.art === 'wert' ? { art: 'summe' as const } : {}) })) });
      if (s.zeilen.length) t.push({ titel: 'Leistungsstand', spalten: [{ titel: 'Leistungsphase' }, { titel: 'Anteil', rechts: true }, { titel: 'Honorar', rechts: true }, { titel: 'erbracht', rechts: true }, { titel: 'Betrag', rechts: true }],
        zeilen: [...s.zeilen.map((z) => ({ zellen: [`${z.key.replace('lph', 'LPh ')} ${z.name}`, pz(z.p), euro(z.honorar), pz(z.erbracht), euro(z.betrag)] })), { zellen: ['Summe Leistungsphasen', '', '', s.anteil != null ? pz(s.anteil) : '', euro(s.lph)], art: 'summe' as const }] });
      else t.push(zwei([[s.art === 'pauschal' ? `Pauschalhonorar, erbracht ${pz(s.anteil ?? 0)}` : 'Leistungen nach Aufwand', euro(s.lph)]]));
      if (s.zusatz?.length) t.push({ titel: 'Zusätzliche Arbeiten', spalten: [{ titel: '' }, { titel: 'Menge', rechts: true }, { titel: 'Preis', rechts: true }, { titel: 'Betrag', rechts: true }],
        zeilen: [...s.zusatz.map((x) => ({ zellen: x.ohne ? [x.text, '', '', 'ohne Berechnung'] : [x.text, `${x.menge.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${x.einheit ? ` ${x.einheit}` : ''}`, euro(x.ep), euro(x.betrag)] })),
          { zellen: ['Summe zusätzliche Arbeiten', '', '', euro(s.zusatzSumme ?? 0)], art: 'summe' as const }] });
      const z: [string, string, ('summe' | undefined)?][] = [];
      if (s.umbau) z.push([`Umbauzuschlag ${pz(s.umbau_p)}`, euro(s.umbau)]);
      if (s.zwischen != null && (s.umbau || s.zusatzSumme)) z.push(['Zwischensumme', euro(s.zwischen), 'summe']);
      z.push([s.nk_art === 'pauschal' ? `zuzüglich Nebenkosten ${pz(s.nk_p)}` : 'Nebenkosten nach Aufwand', euro(s.nk)]);
      for (const f of s.fremd) z.push([f.text, euro(f.betrag)]);
      z.push(['Summe netto (Leistung kumuliert)', euro(s.kum), 'summe']);
      const mw = Math.round(s.kum * s.mwst_p) / 100;
      z.push([`${pz(s.mwst_p)} MwSt.`, euro(mw)], ['Rechnungsbetrag brutto', euro(Math.round((s.kum + mw) * 100) / 100), 'summe']);
      t.push(zwei(z));
      return t;
    },
  },
};
