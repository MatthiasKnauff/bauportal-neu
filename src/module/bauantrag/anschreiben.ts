// Anschreiben und Anlagenliste des Antragspakets (wie bisher): an die Bauaufsicht, Betreff nach Verfahren und Art des Antrags
// (Änderung oder Ergänzung nennen den Ursprung mit Datum und Aktenzeichen), Grundstück, Text und die Anlagen mit ihrem Stand.
// Druckquelle für das Druckwerk – der Ausdruck „bauantrag.anschreiben“ lässt sich wie jeder andere im Layout anpassen.
import type { Druckquelle, DruckTabelle } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { BAUVORLAGEN } from './antrag';
import { datumText as de } from '../../kern/datum';

const s = (v: unknown) => String(v ?? '').trim();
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

/** Anschreiben an die Bauherrschaft: begleitet ihre Ausfertigung des Antrags. */
export function briefBauherrschaft(b: Briefdaten): { betreff: string; zeilen: string[] } {
  const vorhaben = s(b.antrag.bezeichnung) || s(b.projekt.beschreibung) || s(b.projekt.name), gs = grundstueckVon(b.projekt), betreff = betreffVon(b);
  return { betreff, zeilen: [
    `Bauvorhaben: ${vorhaben}`, ...(gs ? [`Grundstück: ${gs}`] : []), '',
    'Guten Tag,',
    `anbei erhalten Sie ${betreff.startsWith('Ergänzung') ? 'die' : 'den'} ${betreff}, wie ${betreff.startsWith('Ergänzung') ? 'sie' : 'er'} bei der Bauaufsicht eingereicht wird – eine Ausfertigung für Ihre Unterlagen.`,
    'Bitte prüfen Sie die Unterlagen und unterschreiben Sie dort, wo es vorgesehen ist. Für Rückfragen stehen wir Ihnen gern zur Verfügung.',
  ] };
}

/** Betreff und Text des Anschreibens – reine Rechnung. */
export function brief(b: Briefdaten): { betreff: string; zeilen: string[]; anlagen: { nr: number; titel: string; stand: string }[] } {
  const a = b.antrag, p = b.projekt, bezug = s(a.bezug) || 'neu';
  const verfahren = VERFAHREN[s(a.verfahren) || 'baugenehmigung']!;
  const betreff = betreffVon(b);
  const vorhaben = s(a.bezeichnung) || s(p.beschreibung) || s(p.name);
  const grundstueck = grundstueckVon(p);
  const bh = s(b.bauherr?.name);
  const anlagen = BAUVORLAGEN.map((v) => ({ v, e: b.bauvorlagen.find((x) => x.schluessel === v.schluessel) }))
    .map(({ v, e }) => ({ titel: v.titel, stand: e?.stand ? String(e.stand) : v.schluessel === 'antrag' ? 'da' : '' }))
    .filter((x) => (bezug === 'ergaenzung' ? x.stand === 'nachgereicht' || x.stand === 'da' : x.stand === 'da' || x.stand === 'nachgereicht'))
    .map((x, i) => ({ nr: i + 1, titel: x.titel, stand: x.stand === 'nachgereicht' ? (bezug === 'ergaenzung' ? 'liegt bei (nachgereicht)' : 'wird nachgereicht') : 'liegt bei' }));
  const zeilen = [
    `Bauvorhaben: ${vorhaben}`, ...(grundstueck ? [`Grundstück: ${grundstueck}`] : []), ...(bh ? [`Bauherrschaft: ${bh}`] : []), '',
    'Sehr geehrte Damen und Herren,',
    bezug === 'aenderung' ? `namens und im Auftrag der Bauherrschaft beantragen wir die Änderung des oben genannten Vorhabens.${s(a.aenderung) ? ` Es ändert sich: ${s(a.aenderung)}` : ''}`
      : bezug === 'ergaenzung' ? 'namens und im Auftrag der Bauherrschaft reichen wir zum oben genannten Antrag die folgenden Unterlagen nach.'
        : `namens und im Auftrag der Bauherrschaft reichen wir hiermit den ${verfahren.replace(/^Antrag/, 'Antrag')} für das oben genannte Vorhaben ein.`,
    `${bezug === 'aenderung' ? 'Die geänderten Bauvorlagen liegen' : bezug === 'ergaenzung' ? 'Die Unterlagen liegen' : 'Die Bauvorlagen liegen'} in ${ausfertigungen(a).behoerde}-facher Ausfertigung bei; die Anlagen sind unten aufgeführt. Für Rückfragen stehen wir Ihnen gern zur Verfügung.`,
  ];
  return { betreff, zeilen, anlagen };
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
    tabellen: (hole, e): DruckTabelle[] => { const b = brief(brieftabellen(hole, e)); return b.anlagen.length ? [{ spalten: [{ titel: 'Nr.', rechts: true }, { titel: 'Anlage' }, { titel: 'Stand' }], zeilen: b.anlagen.map((x) => ({ zellen: [String(x.nr), x.titel, x.stand] })) }] : []; },
  },
};
