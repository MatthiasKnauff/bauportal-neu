// Stundennachweis als PDF (Entscheidung 08.12.2026: Zeiten → Monat, für die eigene Person): je Tag des Monats Kommen, Gehen, Pause,
// Arbeitszeit, Abwesenheit und ob bestätigt, darunter die Stunden je Projekt und Tätigkeit. Gedruckt wird ein Tag des Monats (zeit_tag) –
// der Monat ist seiner; gelesen werden nur die eigenen Tage und Zeiten (eigenFeld), im Browser und auf dem Server gleich.
import { datumText } from '../../kern/datum';
import type { DruckTabelle, Druckquelle } from '../../kern/druck';
import { projektTitel } from '../../kern/werttext';
import { ABW, ARTEN, dauer, minuten } from './rechnen';

const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const ABW_NAME = new Map(ABW), ART_NAME = new Map(ARTEN);

export const NACHWEIS_QUELLE: Druckquelle = {
  braucht: [
    { objekt: 'zeit_tag', feld: 'benutzer', wert: 'benutzer' },
    { objekt: 'zeit_eintrag', feld: 'benutzer', wert: 'benutzer' },
    { objekt: 'projekt', feld: 'id', aus: { objekt: 'zeit_eintrag', feld: 'projekt' } },
  ],
  tabellen: (hole, eintrag) => {
    const monat = String(eintrag.werte.tag ?? '').slice(0, 7), wer = String(eintrag.werte.benutzer ?? '');
    if (!/^\d{4}-\d{2}$/.test(monat)) return [];
    const T = hole('zeit_tag', 'benutzer', wer).filter((z) => String(z.werte.tag).startsWith(monat)).sort((a, b) => String(a.werte.tag).localeCompare(String(b.werte.tag)));
    const E = hole('zeit_eintrag', 'benutzer', wer).filter((z) => String(z.werte.tag).startsWith(monat));
    const titel = `${MONATE[Number(monat.slice(5)) - 1]} ${monat.slice(0, 4)}`;
    let summe = 0;
    const tage: DruckTabelle = {
      titel: `Arbeitszeit ${titel}`, eng: true,
      spalten: [{ titel: 'Datum' }, { titel: 'Tag' }, { titel: 'Kommen' }, { titel: 'Gehen' }, { titel: 'Pause', rechts: true }, { titel: 'Arbeitszeit', rechts: true }, { titel: 'Abwesenheit' }, { titel: 'bestätigt' }],
      zeilen: T.map((z) => {
        const t = String(z.werte.tag), fest = !!z.werte.bestaetigt, k = minuten(z.werte.kommen), g = minuten(z.werte.gehen), p = Number(z.werte.pause) || 0;
        const ist = fest && k != null && g != null ? Math.max(0, g - k - p) : null;
        if (ist != null) summe += ist;
        return { zellen: [datumText(t), WT[new Date(`${t}T12:00:00Z`).getUTCDay()]!, fest ? String(z.werte.kommen ?? '') : '', fest ? String(z.werte.gehen ?? '') : '',
          fest ? dauer(p) : '', ist != null ? dauer(ist) : '', z.werte.abw ? ABW_NAME.get(String(z.werte.abw)) ?? String(z.werte.abw) : '', fest ? 'ja' : z.werte.abw ? '' : 'offen'] };
      }),
    };
    tage.zeilen.push({ zellen: ['Summe (bestätigte Tage)', '', '', '', '', dauer(summe), '', ''], art: 'summe' });
    // Stunden je Projekt und Tätigkeit aus den Zeiten des Monats
    const je = new Map<string, number>();
    for (const z of E) {
      const v = minuten(z.werte.von), b = minuten(z.werte.bis); if (v == null || b == null || b <= v) continue;
      const pr = String(z.werte.projekt ?? ''), name = pr ? projektTitel(hole('projekt', 'id', pr)[0]?.werte) || 'Projekt' : 'ohne Projekt';
      const k = `${name}\u0000${ART_NAME.get(String(z.werte.art ?? '')) ?? ''}`;
      je.set(k, (je.get(k) ?? 0) + b - v);
    }
    const L = [...je].sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true }));
    const projekte: DruckTabelle = {
      titel: 'Stunden je Projekt und Tätigkeit', eng: true,
      spalten: [{ titel: 'Projekt' }, { titel: 'Tätigkeit' }, { titel: 'Stunden', rechts: true }],
      zeilen: [...L.map(([k, m]) => { const [p, a] = k.split('\u0000'); return { zellen: [p!, a!, dauer(m)] }; }),
        { zellen: ['Summe', '', dauer(L.reduce((s, [, m]) => s + m, 0))], art: 'summe' as const }],
    };
    return L.length ? [tage, projekte] : [tage];
  },
};

export const DRUCKQUELLEN: Record<string, Druckquelle> = { 'zeiten.nachweis': NACHWEIS_QUELLE };
