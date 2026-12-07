// Abschlags- und Schlussrechnung auf der Seite der beauftragten Firma (Wunsch: Bieter-Seite nach dem Zuschlag, 07.12.2026):
// Die Firma trägt je Position den Leistungsstand (Menge bisher insgesamt, bei Pauschalen den Anteil in %) ein, hängt ihre Rechnung,
// das Aufmaß und Fotos an und reicht ein. Im Bauportal entsteht daraus die Rechnung mit den „Mengen laut Firma“ zum Prüfen
// (server/partnereingang.ts) und ein To-do für die Bauleitung. Was die Firma eingereicht hat, steht hier (kern_partner_rechnung),
// damit die nächste Rechnung auf dem letzten Stand aufsetzt – auch auf dem eigenen Server des Partnerportals.
import { randomUUID } from 'node:crypto';
import type { Db } from './db';
import type { Lage } from './partnerangebot';
import { zahlAus } from './partnerangebot';
import { htmlText as sicher } from '../kern/xml';
import { datumText as datumDe } from '../kern/datum';
import type { Werte } from '../kern/modell';

export interface Eingereicht {
  id: string; art: 'abschlag' | 'schluss'; nummer: string; datum: string;
  /** Leistungsstand je Position (kumuliert); bei Pauschalen der Anteil als Menge (50 % von 1 psch = 0,5) */
  mengen: Record<string, number>; betrag: number; zeit: string; anlagen: string[];
}

/** Die vereinbarten Einheitspreise des Auftrags (aus dem beauftragten Angebot). */
export async function auftragPreise(db: Db, angebot: string): Promise<Record<string, number>> {
  return Object.fromEntries((await db.query('select position::text as p, ep from o_angebot_preis where angebot::text = $1 and not geloescht and ep is not null', [angebot])).rows
    .map((r) => [String(r.p), Number(r.ep)]));
}

/** Was die Firma bisher eingereicht hat, das Neueste zuerst. */
export async function eingereicht(db: Db, freigabe: string): Promise<Eingereicht[]> {
  return (await db.query('select daten from kern_partner_rechnung where freigabe = $1 order by zeit desc', [freigabe])).rows.map((r) => r.daten as Eingereicht);
}
export async function einreichenMerken(db: Db, freigabe: string, r: Eingereicht): Promise<void> {
  await db.query('insert into kern_partner_rechnung (id, freigabe, zeit, daten) values ($1, $2, $3, $4)', [r.id, freigabe, r.zeit, JSON.stringify(r)]);
}

const ABGERECHNET = new Set(['normal', 'pauschal', 'zuschlag']);
/** Positionen, die abgerechnet werden: keine Titel und Hinweise, Bedarfs- und Alternativpositionen nur mit vereinbartem Preis. */
export const abrechenbar = (l: Lage, preise: Record<string, number>) => l.positionen.filter((p) => {
  const art = String(p.w.art || 'normal');
  return ABGERECHNET.has(art) || (['bedarf', 'alternativ'].includes(art) && preise[p.id] != null);
});

/** Netto-Leistungsstand: Menge × EP (Pauschale: Anteil × EP). */
export function betragVon(l: Lage, preise: Record<string, number>, mengen: Record<string, number>): number {
  let s = 0;
  for (const p of abrechenbar(l, preise)) s += (mengen[p.id] ?? 0) * (preise[p.id] ?? 0);
  return Math.round(s * 100) / 100;
}

/** Aus dem Formular: Art, Nummer, Datum, Mengen (Pauschale in %). Fehler: was fehlt. */
export function ausFormular(l: Lage, preise: Record<string, number>, feld: (n: string) => string): { r: Omit<Eingereicht, 'anlagen'>; fehler: string | null } {
  const mengen: Record<string, number> = {};
  for (const p of abrechenbar(l, preise)) {
    const z = zahlAus(feld(`m_${p.id}`));
    if (z == null) continue;
    mengen[p.id] = String(p.w.art) === 'pauschal' ? Math.round(z * Number(p.w.menge ?? 1)) / 100 : z;
  }
  const art = feld('art') === 'schluss' ? 'schluss' : 'abschlag', nummer = feld('nummer').trim().slice(0, 60), datum = /^\d{4}-\d{2}-\d{2}$/.test(feld('datum')) ? feld('datum') : '';
  const r = { id: randomUUID(), art, nummer, datum, mengen, betrag: betragVon(l, preise, mengen), zeit: new Date().toISOString() } as const;
  return { r, fehler: !nummer ? 'nummer' : !datum ? 'datum' : !Object.keys(mengen).length ? 'mengen' : null };
}

const geld = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const zahl = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('de-DE', { maximumFractionDigits: 3 }));

/** Abschnitt „Rechnung einreichen“ samt der bisher eingereichten. */
export function rechnungHtml(l: Lage, s: string, preise: Record<string, number>, bisher: Eingereicht[]): string {
  const letzte = bisher[0]?.mengen ?? {}, pos = abrechenbar(l, preise);
  const zeile = (p: { id: string; w: Werte }) => {
    const psch = String(p.w.art) === 'pauschal', oz = sicher(String(p.w.oz ?? '')), vorher = letzte[p.id];
    const wert = vorher == null ? '' : psch ? zahl(Math.round(vorher / Number(p.w.menge ?? 1) * 10000) / 100) : zahl(vorher);
    return `<tr data-ep="${preise[p.id] ?? 0}" data-f="${psch ? Number(p.w.menge ?? 1) / 100 : 1}"><td>${oz}</td><td><div class="kt">${sicher(String(p.w.kurztext ?? ''))}</div></td>
      <td class="r">${zahl(Number(p.w.menge ?? 0))} ${sicher(String(p.w.einheit ?? ''))}</td><td class="r">${geld(preise[p.id])}</td>
      <td class="r"><input class="z" type="text" inputmode="decimal" name="m_${p.id}" value="${wert}" aria-label="${psch ? 'Anteil in % ' : 'Menge bisher '}${oz}">${psch ? ' %' : ''}</td><td class="r gp"></td></tr>`;
  };
  const liste = bisher.length ? `<h3>Bisher eingereicht</h3><table class="kosten"><thead><tr><th>Rechnung</th><th>Datum</th><th class="r">Leistungsstand netto €</th><th>eingereicht</th></tr></thead><tbody>${bisher.map((r) =>
    `<tr><td>${r.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${sicher(r.nummer)}</td><td>${datumDe(r.datum)}</td><td class="r">${geld(r.betrag)}</td><td>${sicher(new Date(r.zeit).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }))}</td></tr>`).join('')}</tbody></table>` : '';
  return `<section class="block rechnung"><h3>Rechnung einreichen</h3>
    <p class="h">Tragen Sie den Leistungsstand insgesamt ein (bisher erbrachte Menge, bei Pauschalen den Anteil in %). Die letzte Rechnung ist schon eingetragen. Rechnung, Aufmaß und Fotos hängen Sie unten an.</p>
    <form method="post" action="/partner/${s}/rechnung" enctype="multipart/form-data">
      <div class="kond"><label>Art <select name="art"><option value="abschlag">Abschlagsrechnung</option><option value="schluss">Schlussrechnung</option></select></label>
        <label>Rechnungsnummer <input type="text" name="nummer" required maxlength="60"></label><label>Rechnungsdatum <input type="date" name="datum" required></label></div>
      <table class="kosten lv"><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Auftrag</th><th class="r">EP €</th><th class="r">Stand</th><th class="r">Betrag €</th></tr></thead><tbody>${pos.map(zeile).join('')}</tbody></table>
      <p class="summe">Leistungsstand netto: <b class="rsumme">${geld(betragVon(l, preise, letzte))} €</b></p>
      <label class="ablage"><b>Rechnung, Aufmaß, Fotos hierher ziehen</b><span>oder klicken zum Auswählen – auch mehrere, PDF oder Foto</span><span class="gewaehlt"></span>
        <input type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png" multiple aria-label="Rechnung, Aufmaß und Fotos"></label>
      <p class="knoepfe"><button type="submit">Rechnung einreichen</button></p>
      <p class="h">Die Bauleitung bekommt Bescheid und prüft die Rechnung.</p>
    </form>${liste}</section>`;
}
