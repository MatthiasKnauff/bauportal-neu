// Ausdruck der Honorarrechnung (wie bisher): Blatt 1 Empfänger und Rechnungsbetrag, Blatt 2 die Erläuterung – Grundlagen, Leistungsstand
// je Phase, Umbauzuschlag, Nebenkosten, Fremdleistungen und die bisherigen Rechnungen. Gedruckt wird aus der Berechnung, die an der
// Rechnung steht (beim Stellen eingefroren) – im Browser und auf dem Server gleich.
import type { DruckTabelle, Druckquelle } from '../../kern/druck';
import type { Werte } from '../../kern/modell';
import { empfaenger } from '../bauantrag/anschreiben';
import { ARTEN, auftragAus, rechne, satzText, ZONEN, type abrechnung } from './rechnen';

/** Was an der Rechnung steht: die Abrechnung und die Grundlagen des Auftrags zur Zeit der Rechnung. */
export type Stand = ReturnType<typeof abrechnung> & { art: string; kosten: number; zone: number; satz: number; grund: number; summeLph: number; nk_art: string; nk_p: number; umbau_p: number; mwst_p: number };
export function standLesen(w: Werte): Stand | null { try { const x = JSON.parse(String(w.stand || '')) as Stand; return x && typeof x === 'object' && 'betrag' in x ? x : null; } catch { return null; } }

const eur = (v: number) => `${(v ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const pz = (v: number) => `${(v ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const tag = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '');
const zwei = (zeilen: [string, string, ('summe' | undefined)?][]): DruckTabelle => ({ spalten: [{ titel: '' }, { titel: '', rechts: true }], zeilen: zeilen.map(([a, b, art]) => ({ zellen: [a, b], ...(art ? { art } : {}) })) });

export const DRUCKQUELLEN: Record<string, Druckquelle> = {
  // Honorarangebot bzw. Honoraraufstellung (wie bisher): Grundlagen, Leistungsphasen mit Anteil und Honorar, Umbau, Nebenkosten, Summen
  'honorar.angebot': {
    braucht: [{ objekt: 'honorar_nk', feld: 'auftrag', wert: 'id' }],
    tabellen: (hole, e): DruckTabelle[] => {
      const a = auftragAus(e.werte), k = rechne(a, {}, hole('honorar_nk', 'auftrag', e.id).reduce((x, n) => x + (Number(n.werte.betrag) || 0), 0));
      const t: DruckTabelle[] = [{ titel: 'Grundlagen', ...zwei([['Honorar', ARTEN.find(([x]) => x === a.art)?.[1] ?? a.art],
        ...(a.art === 'hoai' ? [['Anrechenbare Kosten', eur(a.kosten)], ['Honorarzone', ZONEN[a.zone - 1] ?? ''], ['Honorarsatz', satzText(a.satz)], ['Honorar für 100 % der Leistungen (Honorartafel § 35 HOAI)', eur(k.grund)]] as [string, string][] : [])]) }];
      if (a.art === 'hoai') t.push({ titel: 'Leistungen (§ 34 HOAI)', spalten: [{ titel: 'Leistungsphase' }, { titel: 'Anteil', rechts: true }, { titel: 'Honorar', rechts: true }],
        zeilen: [...k.phasen.filter((p) => p.an).map((p) => ({ zellen: [`${p.key.replace('lph', 'LPh ')} ${p.name}`, pz(p.p), eur(p.honorar)] })),
          { zellen: ['Summe', pz(k.phasen.filter((p) => p.an).reduce((x, p) => x + p.p, 0)), eur(k.summeLph)], art: 'summe' as const }] });
      const z: [string, string, ('summe' | undefined)?][] = [];
      if (a.art !== 'hoai') z.push([a.art === 'pauschal' ? 'Pauschalhonorar' : 'Honorar nach Aufwand (bisher)', eur(k.summeLph)]);
      if (k.umbau) z.push([`Umbauzuschlag ${pz(a.umbau)} (§ 36 HOAI)`, eur(k.umbau)]);
      z.push([a.nk_art === 'pauschal' ? `Nebenkosten ${pz(a.nk_p)} (§ 14 HOAI)` : 'Nebenkosten nach Aufwand (§ 14 HOAI)', a.nk_art === 'pauschal' ? eur(k.nk) : 'nach Nachweis']);
      z.push(['Honorar netto', eur(k.netto), 'summe'], [`zuzüglich Umsatzsteuer 19 %`, eur(k.mwst)], ['Honorar brutto', eur(k.brutto), 'summe']);
      t.push({ titel: 'Honorar', ...zwei(z) });
      return t;
    },
  },
  'honorar.bindefrist': {   // nur mit Bindefrist
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => (e.werte.angebot_bindefrist ? [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: [{ zellen: [`An dieses Angebot halten wir uns bis zum ${tag(String(e.werte.angebot_bindefrist))} gebunden.`] }] }] : []),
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
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => {
      const s = standLesen(e.werte); if (!s) return [];
      return [zwei([['Leistung kumuliert (siehe Erläuterung)', eur(s.kum)], ...(s.bisher ? [['abzüglich bisheriger Rechnungen', `− ${eur(s.bisher)}`] as [string, string]] : []),
        ['Rechnungsbetrag netto', eur(s.betrag), 'summe'], [`zuzüglich Umsatzsteuer ${pz(s.mwst_p)}`, eur(s.mwst)], ['Rechnungsbetrag brutto', eur(s.brutto), 'summe']])];
    },
  },
  'honorar.erlaeuterung': {
    braucht: [],
    tabellen: (_h, e): DruckTabelle[] => {
      const s = standLesen(e.werte); if (!s) return [];
      const t: DruckTabelle[] = [];
      t.push({ titel: 'Grundlagen', ...zwei([['Honorar', ARTEN.find(([k]) => k === s.art)?.[1] ?? s.art],
        ...(s.art === 'hoai' ? [['Anrechenbare Kosten', eur(s.kosten)], ['Honorarzone', ZONEN[s.zone - 1] ?? ''], ['Honorarsatz', satzText(s.satz)], ['Honorar für 100 % der Leistungen', eur(s.grund)]] as [string, string][] : []),
        ['Honorar gesamt (beauftragte Leistungen)', eur(s.summeLph)]]) });
      if (s.zeilen.length) t.push({ titel: 'Leistungsstand', spalten: [{ titel: 'Leistungsphase' }, { titel: 'Anteil', rechts: true }, { titel: 'Honorar', rechts: true }, { titel: 'erbracht', rechts: true }, { titel: 'Betrag', rechts: true }],
        zeilen: [...s.zeilen.map((z) => ({ zellen: [`${z.key.replace('lph', 'LPh ')} ${z.name}`, pz(z.p), eur(z.honorar), pz(z.erbracht), eur(z.betrag)] })), { zellen: ['Summe Leistungsphasen', '', '', s.anteil != null ? pz(s.anteil) : '', eur(s.lph)], art: 'summe' as const }] });
      else t.push(zwei([[s.art === 'pauschal' ? `Pauschalhonorar, erbracht ${pz(s.anteil ?? 0)}` : 'Leistungen nach Aufwand', eur(s.lph)]]));
      const z: [string, string, ('summe' | undefined)?][] = [];
      if (s.umbau) z.push([`Umbauzuschlag ${pz(s.umbau_p)}`, eur(s.umbau)]);
      z.push([s.nk_art === 'pauschal' ? `Nebenkosten ${pz(s.nk_p)}` : 'Nebenkosten nach Aufwand', eur(s.nk)]);
      for (const f of s.fremd) z.push([f.text, eur(f.betrag)]);
      z.push(['Leistung kumuliert netto', eur(s.kum), 'summe']);
      for (const f of s.frueher) z.push([`abzüglich ${f.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${f.nr} vom ${tag(f.datum)}`, `− ${eur(f.betrag)}`]);
      z.push(['Rechnungsbetrag netto', eur(s.betrag), 'summe']);
      t.push(zwei(z));
      return t;
    },
  },
};
