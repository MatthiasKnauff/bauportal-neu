// Anschreiben und Anlagenliste des Antragspakets (wie bisher): an die Bauaufsicht, Betreff nach Verfahren und Art des Antrags
// (Änderung oder Ergänzung nennen den Ursprung mit Datum und Aktenzeichen), Grundstück, Text und die Anlagen mit ihrem Stand.
// Druckquelle für das Druckwerk – der Ausdruck „bauantrag.anschreiben“ lässt sich wie jeder andere im Layout anpassen.
import type { Druckquelle, DruckTabelle } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { BAUVORLAGEN } from './antrag';
import { datumText as de } from '../../kern/datum';
import { textVon as s } from '../../kern/werttext';

const VERFAHREN: Record<string, string> = { baugenehmigung: 'Antrag auf Baugenehmigung', vorbescheid: 'Antrag auf Vorbescheid', freistellung: 'Genehmigungsfreistellung – Bauvorlagen' };

export interface Briefdaten { antrag: Werte; projekt: Werte; behoerde?: Werte; bauherr?: Werte; ursprung?: Werte; bauvorlagen: Werte[] }

/** Ausfertigungen (wie bisher, 30.11.2026): die Zahl zählt alle Exemplare (1–20); mit Anschreiben an die Bauherrschaft geht eines
 *  davon an sie – im Brief an die Bauaufsicht steht ihr Anteil. */
export function ausfertigungen(antrag: Werte): { insgesamt: number; behoerde: number; bauherrschaft: boolean } {
  const insgesamt = Math.max(1, Math.min(20, Math.round(Number(antrag.ausfertigungen) || 1))), bauherrschaft = !antrag.ohne_bh_anschreiben;
  return { insgesamt, bauherrschaft, behoerde: bauherrschaft ? Math.max(1, insgesamt - 1) : insgesamt };
}
const grundstueckVon = (p: Werte) => [[s(p.strasse), [s(p.plz), s(p.ort)].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  [s(p.gemarkung) && `Gemarkung ${s(p.gemarkung)}`, s(p.flur) && `Flur ${s(p.flur)}`, s(p.flurstueck) && `Flurstück ${s(p.flurstueck)}`].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
const betreffVon = (b: Briefdaten): string => {
  const bezug = s(b.antrag.bezug) || 'neu';
  const vom = b.ursprung ? [de(b.ursprung.eingereicht_am) ? `vom ${de(b.ursprung.eingereicht_am)}` : '', s(b.ursprung.aktenzeichen) ? `Az. ${s(b.ursprung.aktenzeichen)}` : ''].filter(Boolean).join(', ') : '';
  return bezug === 'aenderung' ? `Änderungsantrag zum Bauantrag${vom ? ` ${vom}` : ''}` : bezug === 'ergaenzung' ? `Ergänzung zum Bauantrag${vom ? ` ${vom}` : ''}` : VERFAHREN[s(b.antrag.verfahren) || 'baugenehmigung']!;
};

/** Anschreiben an die Bauherrschaft: begleitet ihre Ausfertigung des Antrags (Aufbau wie bisher: Betreff „Verfahren – Vorhaben“, Grundstück darunter). */
export function briefBauherrschaft(b: Briefdaten): { betreff: string; zeilen: string[] } {
  const vorhaben = s(b.antrag.bezeichnung) || s(b.projekt.beschreibung) || s(b.projekt.name), gs = grundstueckVon(b.projekt), verf = betreffVon(b);
  const ihn = verf.startsWith('Ergänzung') ? ['die', 'sie'] : ['den', 'er'];
  return { betreff: [verf, vorhaben].filter(Boolean).join(' – '), zeilen: [
    ...(gs ? [gs, ''] : []),
    'Guten Tag,', '',
    `anbei erhalten Sie ${ihn[0]} ${verf} für das Vorhaben „${vorhaben || '–'}“${gs ? ` auf dem Grundstück ${gs}` : ''}, wie ${ihn[1]} bei der Bauaufsicht eingereicht wird – eine Ausfertigung für Ihre Unterlagen.`, '',
    'Bitte prüfen Sie die Unterlagen und unterschreiben Sie dort, wo es vorgesehen ist. Für Rückfragen stehen wir Ihnen gern zur Verfügung.',
  ] };
}

/** Betreff und Text des Anschreibens – reine Rechnung. Aufbau wie im bisherigen Bauportal (18.12.2026 übernommen): Betreff „Verfahren –
 *  Vorhaben“, darunter das Grundstück; der Text nennt Vorhaben und Grundstück, bei einer Ergänzung die nachgereichten Unterlagen, bei einer
 *  Änderung, was sich ändert. Die Anlagen stehen nach Gruß und Unterschrift (anlagenZeilen). */
export function brief(b: Briefdaten): { betreff: string; zeilen: string[]; anlagen: { nr: number; titel: string; stand: string }[] } {
  const a = b.antrag, p = b.projekt, bezug = s(a.bezug) || 'neu';
  const verfahren = VERFAHREN[s(a.verfahren) || 'baugenehmigung']!;
  const vorhaben = s(a.bezeichnung) || s(p.beschreibung) || s(p.name);
  const betreff = [betreffVon(b), vorhaben].filter(Boolean).join(' – ');
  const grundstueck = grundstueckVon(p), auf = `für das Vorhaben „${vorhaben || '–'}“${grundstueck ? ` auf dem Grundstück ${grundstueck}` : ''}`;
  const anlagen = BAUVORLAGEN.map((v) => ({ v, e: b.bauvorlagen.find((x) => x.schluessel === v.schluessel) }))
    .map(({ v, e }) => ({ titel: v.titel, stand: e?.stand ? String(e.stand) : v.schluessel === 'antrag' ? 'da' : '' }))
    .filter((x) => (bezug === 'ergaenzung' ? x.stand === 'nachgereicht' || x.stand === 'da' : x.stand === 'da' || x.stand === 'nachgereicht'))
    .map((x, i) => ({ nr: i + 1, titel: x.titel, stand: x.stand === 'nachgereicht' ? (bezug === 'ergaenzung' ? 'liegt bei (nachgereicht)' : 'wird nachgereicht') : 'liegt bei' }));
  const n = ausfertigungen(a).behoerde, verf = verfahren, nach = anlagen.filter((x) => x.stand === 'liegt bei (nachgereicht)');   // bei der Ergänzung: was nachgereicht wird
  const zeilen = [
    ...(grundstueck ? [grundstueck, ''] : []),
    'Sehr geehrte Damen und Herren,', '',
    bezug === 'aenderung' ? `im Auftrag der Bauherrschaft überreichen wir Ihnen zum ${betreffVon(b).replace(/^Änderungsantrag zum /, '')} ${auf} einen Änderungsantrag.`
      : bezug === 'ergaenzung' ? `zum ${betreffVon(b).replace(/^Ergänzung zum /, '')} ${auf} reichen wir im Auftrag der Bauherrschaft folgende Unterlagen nach:`
        : `im Auftrag der Bauherrschaft überreichen wir Ihnen den ${verf} ${auf}.`,
    ...(bezug === 'ergaenzung' ? ['', ...((nach.length ? nach : anlagen).map((x) => `– ${x.titel}`).concat(anlagen.length ? [] : ['– …']))] : []),
    ...(bezug === 'aenderung' && s(a.aenderung) ? ['', `Geändert wird: ${s(a.aenderung)}`] : []), '',
    bezug === 'aenderung' ? `Die geänderten Bauvorlagen liegen in ${n}-facher Ausfertigung bei; alle übrigen Bauvorlagen gelten unverändert. Für Rückfragen stehen wir Ihnen gern zur Verfügung.`
      : bezug === 'ergaenzung' ? `Die Unterlagen liegen in ${n}-facher Ausfertigung bei. Für Rückfragen stehen wir Ihnen gern zur Verfügung.`
        : `Die Bauvorlagen liegen in ${n}-facher Ausfertigung bei; eine Aufstellung finden Sie unten. Für Rückfragen stehen wir Ihnen gern zur Verfügung.`,
  ];
  return { betreff, zeilen, anlagen };
}

/** Die Anlagen unter der Unterschrift (wie bisher): Überschrift mit den Ausfertigungen, was beiliegt, darunter fett „Wird nachgereicht: …“. */
export function anlagenZeilen(b: Briefdaten): { titel: string; zeilen: { text: string; fett?: boolean }[] } {
  const x = brief(b).anlagen, bei = x.filter((y) => y.stand !== 'wird nachgereicht'), nach = x.filter((y) => y.stand === 'wird nachgereicht');
  return { titel: `Anlagen (Bauvorlagen in ${ausfertigungen(b.antrag).behoerde}-facher Ausfertigung)`,
    zeilen: [...bei.map((y, i) => ({ text: `${i + 1}  ${y.titel}` })), ...(nach.length ? [{ text: `Wird nachgereicht: ${nach.map((y) => y.titel).join('; ')}`, fett: true }] : [])] };
}

/** Anschrift der Bauaufsicht in Zeilen. */
export const empfaenger = (k?: Werte): string[] => (k ? [s(k.name), s(k.zusatz), s(k.strasse), [s(k.plz), s(k.ort)].filter(Boolean).join(' ')].filter(Boolean) : []);

const brieftabellen = (hole: Parameters<Druckquelle['tabellen']>[0], e: { id: string; werte: Werte }): Briefdaten => {
  const p = hole('projekt', 'id', s(e.werte.projekt))[0]?.werte ?? {};
  const k = (id: unknown) => (s(id) ? hole('kontakt', 'id', s(id))[0]?.werte : undefined);
  return { antrag: e.werte, projekt: p, behoerde: k(p.behoerde), bauherr: k(p.bauherrschaft), ursprung: s(e.werte.ursprung) ? hole('bauantrag', 'version', s(e.werte.ursprung))[0]?.werte : undefined,
    bauvorlagen: hole('bauvorlage', 'version', s(e.werte.version)).map((x) => x.werte) };
};

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  'bauantrag.empfaenger': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'kontakt', feld: 'id', aus: { objekt: 'projekt', feld: 'behoerde' } }],
    tabellen: (hole, e): DruckTabelle[] => { const z = empfaenger(brieftabellen(hole, e).behoerde); return z.length ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: z.map((t) => ({ zellen: [t] })) }] : []; },
  },
  'bauantrag.empfaenger_bh': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'kontakt', feld: 'id', aus: { objekt: 'projekt', feld: 'bauherrschaft' } }],
    tabellen: (hole, e): DruckTabelle[] => { const z = empfaenger(brieftabellen(hole, e).bauherr); return z.length ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: z.map((t) => ({ zellen: [t] })) }] : []; },
  },
  'bauantrag.brief_bh': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'bauantrag', feld: 'version', wert: 'ursprung' }],
    tabellen: (hole, e): DruckTabelle[] => { const b = briefBauherrschaft(brieftabellen(hole, e)); return [{ titel: b.betreff, fliesstext: true, spalten: [{ titel: '' }], zeilen: b.zeilen.map((t) => ({ zellen: [t] })) }]; },
  },
  'bauantrag.brief': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'kontakt', feld: 'id', aus: { objekt: 'projekt', feld: 'bauherrschaft' } },
      { objekt: 'bauvorlage', feld: 'version', wert: 'version' }, { objekt: 'bauantrag', feld: 'version', wert: 'ursprung' }],
    tabellen: (hole, e): DruckTabelle[] => { const b = brief(brieftabellen(hole, e)); return [{ titel: b.betreff, fliesstext: true, spalten: [{ titel: '' }], zeilen: b.zeilen.map((t) => ({ zellen: [t] })) }]; },
  },
  'bauantrag.anlagen': {
    braucht: [{ objekt: 'projekt', feld: 'id', wert: 'projekt' }, { objekt: 'bauvorlage', feld: 'version', wert: 'version' }, { objekt: 'bauantrag', feld: 'version', wert: 'ursprung' }],
    tabellen: (hole, e): DruckTabelle[] => { const b = anlagenZeilen(brieftabellen(hole, e)); return b.zeilen.length ? [{ titel: b.titel, fliesstext: true, spalten: [{ titel: '' }],
      zeilen: b.zeilen.map((z) => ({ zellen: [z.text], ...(z.fett ? { art: 'summe' as const } : {}) })) }] : []; },
  },
};
