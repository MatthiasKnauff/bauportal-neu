// Seite der beauftragten Firma (Wunsch: Bieter-Seite nach dem Zuschlag, 07.12.2026) – Rechnung und Nachtrag einreichen.
// Abschlags- und Schlussrechnung:
// Die Firma trägt je Position den Leistungsstand (Menge bisher insgesamt, bei Pauschalen den Anteil in %) ein, hängt ihre Rechnung,
// das Aufmaß und Fotos an und reicht ein. Im Bauportal entsteht daraus die Rechnung mit den „Mengen laut Firma“ zum Prüfen
// (server/partnereingang.ts) und ein To-do für die Bauleitung. Was die Firma eingereicht hat, steht hier (kern_partner_eingereicht),
// damit die nächste Rechnung auf dem letzten Stand aufsetzt – auch auf dem eigenen Server des Partnerportals.
// Nachtrag: Bezeichnung, Grund, Begründung und die Positionen mit Preis; im Bauportal ein Nachtrag „Angebot liegt vor“ mit seinen Positionen.
import { randomUUID } from 'node:crypto';
import type { Db } from './db';
import type { Lage } from './partnerangebot';
import { mengeAus, preisAus, zahlAus } from './partnerangebot';
import { htmlText as sicher } from '../kern/xml';
import { datumText as datumDe } from '../kern/datum';
import type { Werte } from '../kern/modell';
import { epText, mengeText, geld, rund2, rundAuf } from '../kern/werttext';
import { istZuschlag, zuschlagAuf } from '../kern/lvarten';
import { gp, gpVon, lvMenge, nachKennung } from '../module/ava/rechnung';
import type { FrageEingereicht } from './partnerfrage';
import { gaebDekodieren, gaebMengen } from '../module/ava/gaeb';
import { mengenZuordnen } from '../module/ava/aufmasslesen';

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
  return (await db.query("select daten from kern_partner_eingereicht where freigabe = $1 and art = 'rechnung' order by zeit desc", [freigabe])).rows.map((r) => r.daten as Eingereicht);
}
export async function einreichenMerken(db: Db, freigabe: string, art: 'rechnung' | 'nachtrag' | 'frage', r: Eingereicht | NachtragEingereicht | FrageEingereicht): Promise<void> {
  await db.query('insert into kern_partner_eingereicht (id, freigabe, art, zeit, daten) values ($1, $2, $3, $4, $5)', [r.id, freigabe, art, r.zeit, JSON.stringify(r)]);
}

export interface NachtragEingereicht {
  id: string; name: string; grund: string; begruendung: string; zeit: string; betrag: number; anlagen: string[];
  positionen: { kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null }[];
}
/** Gründe, die die Firma wählen kann (Werte wie NACHTRAGSGRUENDE im Bauportal). */
export const GRUENDE_FIRMA = [{ wert: 'zusaetzlich', titel: 'zusätzliche Leistung' }, { wert: 'geaendert', titel: 'geänderte Leistung' }, { wert: 'mengen', titel: 'Mengenänderung' },
  { wert: 'stundenlohn', titel: 'Stundenlohnarbeiten' }, { wert: 'sonstiges', titel: 'sonstiges' }];
export const NACHTRAG_ZEILEN = 5;
export async function nachtraegeVon(db: Db, freigabe: string): Promise<NachtragEingereicht[]> {
  return (await db.query("select daten from kern_partner_eingereicht where freigabe = $1 and art = 'nachtrag' order by zeit desc", [freigabe])).rows.map((r) => r.daten as NachtragEingereicht);
}
export function nachtragAusFormular(feld: (n: string) => string): { n: Omit<NachtragEingereicht, 'anlagen'>; fehler: string | null } {
  const positionen: NachtragEingereicht['positionen'] = [];
  for (let i = 0; i < NACHTRAG_ZEILEN; i++) {
    const kurztext = feld(`nk_${i}`).trim().slice(0, 300);
    if (kurztext) positionen.push({ kurztext, langtext: feld(`nl_${i}`).trim().slice(0, 4000), menge: mengeAus(feld(`nm_${i}`)), einheit: feld(`ne_${i}`).trim().slice(0, 20), ep: preisAus(feld(`np_${i}`)) });
  }
  const name = feld('name').trim().slice(0, 200), grund = GRUENDE_FIRMA.some((g) => g.wert === feld('grund')) ? feld('grund') : 'sonstiges';
  const betrag = rund2(positionen.reduce((s, p) => s + gp(p.menge, p.ep), 0));
  const n = { id: randomUUID(), name, grund, begruendung: feld('begruendung').trim().slice(0, 4000), zeit: new Date().toISOString(), betrag, positionen };
  return { n, fehler: !name ? 'nachtrag_name' : !positionen.length || positionen.some((p) => p.menge == null || p.ep == null) ? 'nachtrag_positionen' : null };
}

/** Abschnitt „Nachtrag einreichen“ samt der bisher eingereichten. */
export function nachtragHtml(s: string, bisher: NachtragEingereicht[]): string {
  const zeilen = Array.from({ length: NACHTRAG_ZEILEN }, (_, i) => `<tr><td><input type="text" name="nk_${i}" maxlength="300" aria-label="Kurztext Position ${i + 1}">
      <textarea name="nl_${i}" rows="2" maxlength="4000" placeholder="Langtext (optional)" aria-label="Langtext Position ${i + 1}"></textarea></td>
      <td class="r" data-t="Menge"><input class="z" type="text" inputmode="decimal" name="nm_${i}" aria-label="Menge Position ${i + 1}"></td><td data-t="Einheit"><input class="e" type="text" name="ne_${i}" aria-label="Einheit Position ${i + 1}"></td>
      <td class="r" data-t="EP €"><input class="z" type="text" inputmode="decimal" name="np_${i}" aria-label="EP Position ${i + 1}"></td></tr>`).join('');
  const liste = bisher.length ? `<h3>Bisher eingereicht</h3><table class="kosten"><thead><tr><th>Nachtrag</th><th class="r">netto €</th><th>eingereicht</th></tr></thead><tbody>${bisher.map((n) =>
    `<tr><td>${sicher(n.name)}</td><td class="r">${geld(n.betrag)}</td><td>${sicher(new Date(n.zeit).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }))}</td></tr>`).join('')}</tbody></table>` : '';
  return `<section class="block nachtrag"><h3>Nachtrag einreichen</h3>
    <p class="h">Für Leistungen, die nicht im Auftrag stehen oder sich geändert haben. Die Bauleitung prüft das Nachtragsangebot.</p>
    <form method="post" action="/partner/${s}/nachtrag" enctype="multipart/form-data">
      <div class="kond"><label>Bezeichnung <input type="text" name="name" required maxlength="200"></label>
        <label>Grund <select name="grund">${GRUENDE_FIRMA.map((g) => `<option value="${g.wert}">${g.titel}</option>`).join('')}</select></label></div>
      <p><label>Begründung <textarea name="begruendung" maxlength="4000" rows="3"></textarea></label></p>
      <table class="kosten karten"><thead><tr><th>Leistung</th><th class="r">Menge</th><th>Einheit</th><th class="r">EP €</th></tr></thead><tbody>${zeilen}</tbody></table>
      <label class="ablage"><b>Anlagen hierher ziehen</b><span>Kalkulation, Fotos, Pläne – PDF oder Foto, auch mehrere</span><span class="gewaehlt"></span>
        <input type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png" multiple aria-label="Anlagen zum Nachtrag"></label>
      <p class="knoepfe"><button type="submit">Nachtrag einreichen</button></p>
    </form>${liste}</section>`;
}


/** Endungen der GAEB-Dateien mit Mengen, die die Firma zur Rechnung anhängen kann. */
export const GAEB_MENGE = '.x31,.x89,.p89';
/** Mengen aus einer angehängten GAEB-Datei – null, wenn es keine ist (dann gilt die Datei als falsche Art). */
export function gaebAnlage(daten: Uint8Array): { oz: string; menge: number | null }[] | null {
  try { const g = gaebMengen(gaebDekodieren(daten)); return g.dp === '31' || g.dp === '89' ? g.paare : null; } catch { return null; }
}

const ABGERECHNET = new Set(['normal', 'pauschal', 'zuschlag']);
/** Positionen, die abgerechnet werden: keine Titel und Hinweise, Bedarfs- und Alternativpositionen nur mit vereinbartem Preis. */
export const abrechenbar = (l: Lage, preise: Record<string, number>) => l.positionen.filter((p) => {
  const art = String(p.w.art || 'normal');
  return ABGERECHNET.has(art) || (['bedarf', 'alternativ'].includes(art) && preise[p.id] != null);
});

/** Netto-Leistungsstand: Menge × EP (Pauschale: Anteil × EP), eine Zuschlagsposition aus dem Stand ihrer Positionen – wie im Bauportal. */
export function betragVon(l: Lage, preise: Record<string, number>, mengen: Record<string, number>): number {
  const P = abrechenbar(l, preise).map((p) => ({ id: p.id, werte: p.w })), alle = nachKennung(P);
  return rund2(P.reduce((s, p) => s + gpVon(p, alle, (y) => mengen[y.id] ?? 0, (y) => preise[y.id] ?? 0), 0));
}

/** Aus dem Formular: Art, Nummer, Datum, Mengen (Pauschale in %). Fehler: was fehlt.
 *  gaeb: Mengen aus der angehängten GAEB-Datei der Firma (X31 Mengenermittlung, X89 Rechnung) – sie gelten vor dem Formular. */
export function ausFormular(l: Lage, preise: Record<string, number>, feld: (n: string) => string, gaeb: { oz: string; menge: number | null }[] = []): { r: Omit<Eingereicht, 'anlagen'>; fehler: string | null } {
  const mengen: Record<string, number> = {};
  const pos = abrechenbar(l, preise).filter((p) => !istZuschlag(p.w.art));   // ein Zuschlag folgt aus seinen Positionen, niemand trägt ihn ein
  for (const p of pos) {
    const psch = p.w.art === 'pauschal', z = (psch ? zahlAus : mengeAus)(feld(`m_${p.id}`));
    if (z == null) continue;
    mengen[p.id] = psch ? rundAuf(z / 100 * lvMenge({ werte: p.w }), 4) : z;
  }
  for (const t of mengenZuordnen(gaeb, pos.map((p) => ({ id: p.id, werte: p.w }))).treffer) mengen[t.position] = t.menge;
  const art = feld('art') === 'schluss' ? 'schluss' : 'abschlag', nummer = feld('nummer').trim().slice(0, 60), datum = /^\d{4}-\d{2}-\d{2}$/.test(feld('datum')) ? feld('datum') : '';
  const r = { id: randomUUID(), art, nummer, datum, mengen, betrag: betragVon(l, preise, mengen), zeit: new Date().toISOString() } as const;
  return { r, fehler: !nummer ? 'nummer' : !datum ? 'datum' : !Object.keys(mengen).length ? 'mengen' : null };
}


/** Abschnitt „Rechnung einreichen“ samt der bisher eingereichten. */
export function rechnungHtml(l: Lage, s: string, preise: Record<string, number>, bisher: Eingereicht[]): string {
  const letzte = bisher[0]?.mengen ?? {}, pos = abrechenbar(l, preise);
  const zeile = (p: { id: string; w: Werte }) => {
    const psch = p.w.art === 'pauschal', oz = sicher(String(p.w.oz ?? '')), vorher = letzte[p.id], menge = lvMenge({ werte: p.w });
    if (istZuschlag(p.w.art)) return `<tr data-id="${p.id}" data-ep="${preise[p.id] ?? 0}" data-auf="${zuschlagAuf(p.w).join(',')}"><td>${oz}</td><td><div class="kt">${sicher(String(p.w.kurztext ?? ''))}</div></td>
      <td class="r"></td><td class="r" data-t="Zuschlag">${epText(preise[p.id])} %</td><td class="r" data-t="Bezug">auf ${zuschlagAuf(p.w).length} Pos.</td><td class="r gp" data-t="Betrag €"></td></tr>`;
    const wert = vorher == null ? '' : mengeText(psch && menge ? rund2(vorher / menge * 100) : vorher);
    return `<tr data-id="${p.id}" data-ep="${preise[p.id] ?? 0}" data-f="${psch ? menge / 100 : 1}"><td>${oz}</td><td><div class="kt">${sicher(String(p.w.kurztext ?? ''))}</div></td>
      <td class="r" data-t="Auftrag">${mengeText(menge)} ${sicher(String(p.w.einheit ?? ''))}</td><td class="r" data-t="EP €">${epText(preise[p.id])}</td>
      <td class="r" data-t="Stand"><input class="z" type="text" inputmode="decimal" name="m_${p.id}" value="${wert}" aria-label="${psch ? 'Anteil in % ' : 'Menge bisher '}${oz}">${psch ? ' %' : ''}</td><td class="r gp" data-t="Betrag €"></td></tr>`;
  };
  const liste = bisher.length ? `<h3>Bisher eingereicht</h3><table class="kosten"><thead><tr><th>Rechnung</th><th>Datum</th><th class="r">Leistungsstand netto €</th><th>eingereicht</th></tr></thead><tbody>${bisher.map((r) =>
    `<tr><td>${r.art === 'schluss' ? 'Schlussrechnung' : 'Abschlagsrechnung'} ${sicher(r.nummer)}</td><td>${datumDe(r.datum)}</td><td class="r">${geld(r.betrag)}</td><td>${sicher(new Date(r.zeit).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }))}</td></tr>`).join('')}</tbody></table>` : '';
  return `<section class="block rechnung"><h3>Rechnung einreichen</h3>
    <p class="h">Tragen Sie den Leistungsstand insgesamt ein (bisher erbrachte Menge, bei Pauschalen den Anteil in %). Die letzte Rechnung ist schon eingetragen. Rechnung, Aufmaß und Fotos hängen Sie unten an.
      Haben Sie das Aufmaß als GAEB-Datei (X31 Mengenermittlung oder X89 Rechnung), hängen Sie sie einfach mit an – deren Mengen gelten dann.</p>
    <form method="post" action="/partner/${s}/rechnung" enctype="multipart/form-data">
      <div class="kond"><label>Art <select name="art"><option value="abschlag">Abschlagsrechnung</option><option value="schluss">Schlussrechnung</option></select></label>
        <label>Rechnungsnummer <input type="text" name="nummer" required maxlength="60"></label><label>Rechnungsdatum <input type="date" name="datum" required></label></div>
      <table class="kosten lv karten"><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Auftrag</th><th class="r">EP €</th><th class="r">Stand</th><th class="r">Betrag €</th></tr></thead><tbody>${pos.map(zeile).join('')}</tbody></table>
      <p class="summe">Leistungsstand netto: <b class="rsumme">${geld(betragVon(l, preise, letzte))} €</b></p>
      <label class="ablage"><b>Rechnung, Aufmaß, Fotos hierher ziehen</b><span>oder klicken zum Auswählen – auch mehrere, PDF, Foto oder GAEB (X31/X89)</span><span class="gewaehlt"></span>
        <input type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png,${GAEB_MENGE}" multiple aria-label="Rechnung, Aufmaß und Fotos"></label>
      <p class="knoepfe"><button type="submit">Rechnung einreichen</button></p>
      <p class="h">Die Bauleitung bekommt Bescheid und prüft die Rechnung.</p>
    </form>${liste}</section>`;
}
