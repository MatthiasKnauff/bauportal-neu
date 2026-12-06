// Online-Angebot im Partnerportal (Entscheidung 06.12.2026): Zu jedem Versand eines LV bekommt jede Bieter:in einen eigenen Link
// (Freigabe „angebot“, Ziel = ihr Angebot, gültig bis zur Angebotsabgabe). Dort trägt sie die Preise ein oder lädt ihre GAEB-Datei
// (X84) hoch, holt sich jederzeit eine PDF-Quittung und sagt am Ende „Jetzt bin ich fertig“ – danach geht nichts mehr (fertig ist
// fertig). Je LV eingestellt: zusätzliche Positionen ja/nein, Bedarfspositionen Pflicht wie im LV / nie / immer, ändern bis „Fertig“
// oder bis zur Frist. Jeder Stand wird ein Eingang (server/partnereingang.ts); bei öffentlichen Ausschreibungen hält das Bauportal ihn
// bis zur Eröffnung zurück. Seiten ohne Skript, wie alle Partnerseiten.
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { wirksam } from '../kern/erben';
import { datumText as datum } from '../kern/datum';
import { htmlText as sicher } from '../kern/xml';
import { gaebDekodieren, gaebLesen } from '../module/ava/gaeb';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';
import { werteAus } from './druck';

/** Vergabearten der VOB/A (öffentliche Auftraggeber): Angebote sieht das Büro erst bei der Eröffnung. */
export const OEFFENTLICH = new Set(['Öffentliche Ausschreibung', 'Beschränkte Ausschreibung', 'Freihändige Vergabe / Verhandlungsvergabe']);
const MIT_PREIS = new Set(['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn', 'zuschlag']);
const IN_SUMME = new Set(['normal', 'pauschal', 'stundenlohn']);

export interface Entwurf {
  ep: Record<string, number | null>; angaben: Record<string, string>;
  zusatz: { kurztext: string; menge: number | null; einheit: string; ep: number | null }[];
  nachlass: number | null; skonto: number | null; skonto_tage: number | null; bemerkung: string;
  fertig: string | null; geaendert: string | null;
}
const LEER: Entwurf = { ep: {}, angaben: {}, zusatz: [], nachlass: null, skonto: null, skonto_tage: null, bemerkung: '', fertig: null, geaendert: null };

export interface Lage {
  lv: Werte; lvId: string; angebot: string; positionen: { id: string; w: Werte }[];
  einstellung: { aendern: string; bedarf: string; zusatz: boolean; oeffentlich: boolean };
  entwurf: Entwurf;
}

/** Zahl aus der Eingabe (1.234,56 oder 1234.56) – leer: null. */
export function zahlAus(s: string | null | undefined): number | null {
  const t = String(s ?? '').trim().replace(/\s|€/g, '');
  if (!t) return null;
  // deutsch: Komma ist das Dezimalzeichen, Punkte trennen Tausender (1.500 = 1500); sonst Punkt als Dezimalzeichen (1234.56)
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
const geld = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const menge = (n: unknown) => (n == null || n === '' ? '' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: 3 }));

/** Alles, was die Seite braucht: LV (mit den geerbten Einstellungen), Positionen, Stand der Bieter:in. */
export async function angebotLage(db: Db, register: Modulregister, freigabe: { id: string; f: Werte }): Promise<Lage | null> {
  const a = (await db.query('select id, lv from o_angebot where id::text = $1 and not geloescht', [String(freigabe.f.ziel ?? '')])).rows[0];
  const le = a ? await lvEinstellung(db, register, String(a.lv)) : null;
  if (!a || !le) return null;
  const { lv } = le;
  const pm = register.modell('lv_position')!;
  const positionen = (await db.query('select * from o_lv_position where lv = $1 and not geloescht and nachtrag is null', [a.lv])).rows
    .map((z) => ({ id: String(z.id), w: werteAus(pm, z) })).filter((p) => p.w.entfaellt !== true)
    .sort((x, y) => (Number(x.w.reihe ?? 0) - Number(y.w.reihe ?? 0)) || String(x.w.oz ?? '').localeCompare(String(y.w.oz ?? ''), 'de', { numeric: true }));
  const e = (await db.query('select daten from kern_partner_angebot where freigabe = $1', [freigabe.id])).rows[0];
  return { lv, lvId: String(a.lv), angebot: String(a.id), positionen, einstellung: le.einstellung, entwurf: { ...LEER, ...((e?.daten ?? {}) as Partial<Entwurf>) } };
}

/** Das LV mit den geerbten Werten (LV ← Projekt ← Büro) und seine Einstellungen fürs Online-Angebot. */
export async function lvEinstellung(db: Db, register: Modulregister, lvId: string): Promise<{ lv: Werte; einstellung: Lage['einstellung'] } | null> {
  const lm = register.modell('lv')!, lz = (await db.query('select * from o_lv where id::text = $1 and not geloescht', [lvId])).rows[0];
  if (!lz) return null;
  const roh = werteAus(lm, lz);
  const pz = (await db.query('select * from o_projekt where id = $1', [roh.projekt])).rows[0], bz = (await db.query('select * from o_buero where id = $1', [BUERO_ID])).rows[0];
  const lv = wirksam(lm, roh, [pz ? werteAus(register.modell('projekt')!, pz) : undefined, bz ? werteAus(register.modell('buero')!, bz) : undefined]).werte;
  return { lv, einstellung: { aendern: String(lv.online_aendern || 'fertig'), bedarf: String(lv.online_bedarf || 'lv'), zusatz: lv.online_zusatz === true, oeffentlich: OEFFENTLICH.has(String(lv.vergabeart ?? '')) } };
}

/** Muss die Position ausgefüllt werden? */
export function pflicht(p: { w: Werte }, bedarf: string): boolean {
  const art = String(p.w.art || 'normal');
  if (IN_SUMME.has(art)) return true;
  if (art === 'bedarf') return bedarf === 'immer' || (bedarf === 'lv' && p.w.mit_gp === true);
  return false;
}
const zaehlt = (p: { w: Werte }) => IN_SUMME.has(String(p.w.art || 'normal')) || (p.w.art === 'bedarf' && p.w.mit_gp === true);
export function summe(l: Lage): { netto: number; nachNachlass: number } {
  let s = 0;
  for (const p of l.positionen) if (zaehlt(p) && l.entwurf.ep[p.id] != null) s += (Number(p.w.art === 'pauschal' ? 1 : p.w.menge ?? 0)) * l.entwurf.ep[p.id]!;
  for (const z of l.entwurf.zusatz) if (z.ep != null) s += (z.menge ?? 1) * z.ep;
  const n = Math.round(s * 100) / 100;
  return { netto: n, nachNachlass: Math.round(n * (1 - (l.entwurf.nachlass ?? 0) / 100) * 100) / 100 };
}
/** Was vor „Fertig“ noch fehlt (Pflichtpositionen ohne Preis). */
export function fehlt(l: Lage): string[] {
  return l.positionen.filter((p) => pflicht(p, l.einstellung.bedarf) && l.entwurf.ep[p.id] == null).map((p) => String(p.w.oz || p.w.kurztext || '?'));
}

/** Formular → Entwurf (nur Positionen dieses LV; zusätzliche nur, wenn erlaubt). */
export function entwurfAusFormular(l: Lage, b: URLSearchParams): Entwurf {
  const e: Entwurf = { ...l.entwurf, ep: { ...l.entwurf.ep }, angaben: { ...l.entwurf.angaben } };
  for (const p of l.positionen) {
    if (!MIT_PREIS.has(String(p.w.art || 'normal'))) continue;
    if (b.has(`ep_${p.id}`)) e.ep[p.id] = zahlAus(b.get(`ep_${p.id}`));
    if (b.has(`ag_${p.id}`)) e.angaben[p.id] = String(b.get(`ag_${p.id}`) ?? '').trim().slice(0, 500);
  }
  if (l.einstellung.zusatz) {
    const z: Entwurf['zusatz'] = [];
    for (let i = 0; i < 60; i++) {
      const k = String(b.get(`zk_${i}`) ?? '').trim().slice(0, 300);
      if (k) z.push({ kurztext: k, menge: zahlAus(b.get(`zm_${i}`)), einheit: String(b.get(`ze_${i}`) ?? '').trim().slice(0, 20), ep: zahlAus(b.get(`zp_${i}`)) });
    }
    e.zusatz = z;
  }
  e.nachlass = zahlAus(b.get('nachlass')); e.skonto = zahlAus(b.get('skonto')); e.skonto_tage = zahlAus(b.get('skonto_tage'));
  e.bemerkung = String(b.get('bemerkung') ?? '').trim().slice(0, 3000);
  return e;
}

/** Preise aus der GAEB-Datei der Bieter:in (X84, auch X83 mit Preisen) – zugeordnet über die Kennung, sonst die OZ. */
export function entwurfAusGaeb(l: Lage, daten: Uint8Array): { entwurf: Entwurf; treffer: number } {
  const g = gaebLesen(gaebDekodieren(daten));
  const e: Entwurf = { ...l.entwurf, ep: { ...l.entwurf.ep }, angaben: { ...l.entwurf.angaben } };
  let treffer = 0;
  for (const x of g.posten) {
    if (x.ep == null) continue;
    const p = l.positionen.find((q) => (q.w.kennung && q.w.kennung === x.kennung)) ?? l.positionen.find((q) => String(q.w.oz ?? '').replace(/\s/g, '') === x.oz.replace(/\s/g, ''));
    if (!p || !MIT_PREIS.has(String(p.w.art || 'normal'))) continue;
    e.ep[p.id] = x.ep; if (x.angaben) e.angaben[p.id] = x.angaben; treffer += 1;
  }
  return { entwurf: e, treffer };
}

export async function entwurfSpeichern(db: Db, freigabe: string, e: Entwurf): Promise<void> {
  await db.query('insert into kern_partner_angebot (freigabe, daten) values ($1, $2) on conflict (freigabe) do update set daten = excluded.daten', [freigabe, JSON.stringify(e)]);
}

const MELDUNG: Record<string, [string, boolean]> = {
  gespeichert: ['Gespeichert.', true], fertig: ['Danke – Ihr Angebot ist abgegeben. Ändern geht jetzt nicht mehr; die Quittung können Sie weiter herunterladen.', true],
  fehlt: ['Noch nicht abgegeben – es fehlen Preise für Pflichtpositionen (rot markiert).', false], gaeb: ['Die Preise aus Ihrer GAEB-Datei sind eingetragen – bitte prüfen und speichern bzw. abgeben.', true],
  gaeb_leer: ['In der Datei waren keine Preise zu Positionen dieses LV.', false], gaeb_fehler: ['Die Datei ließ sich nicht als GAEB lesen (X84, X83 oder D84).', false],
  verlaengerung: ['Ihre Bitte um Verlängerung ist angekommen. Eine Woche wird ohne Weiteres gewährt; das neue Datum steht gleich oben.', true],
  zu: ['Das Angebot ist abgegeben – ändern geht nicht mehr.', false],
  unterschrift: ['Danke – die unterschriebene Seite ist beim Büro angekommen.', true], unterschrift_art: ['Bitte die Seite als PDF oder Foto (JPG, PNG) schicken.', false],
  genug: ['Heute sind schon genug Dateien angekommen – bitte morgen wieder oder per Mail an das Büro.', false],
};

/** Die Seite des Online-Angebots (Formular oder, nach „Fertig“, nur lesen). */
export function angebotHtml(l: Lage, s: string, f: Werte, meldung: string): string {
  const zu = !!l.entwurf.fertig, rot = new Set(meldung === 'fehlt' ? l.positionen.filter((p) => pflicht(p, l.einstellung.bedarf) && l.entwurf.ep[p.id] == null).map((p) => p.id) : []);
  const m = MELDUNG[meldung], sm = summe(l);
  const zeile = (p: { id: string; w: Werte }) => {
    const art = String(p.w.art || 'normal'), oz = sicher(String(p.w.oz ?? ''));
    if (art === 'titel') return `<tr class="titel"><td>${oz}</td><td colspan="5"><b>${sicher(String(p.w.kurztext ?? ''))}</b></td></tr>`;
    if (!MIT_PREIS.has(art)) return `<tr class="text"><td>${oz}</td><td colspan="5"><details><summary>${sicher(String(p.w.kurztext ?? ''))}</summary><p>${sicher(String(p.w.langtext ?? '')).replace(/\n/g, '<br>')}</p></details></td></tr>`;
    const ep = l.entwurf.ep[p.id], gp = ep == null ? null : (art === 'pauschal' ? 1 : Number(p.w.menge ?? 0)) * ep;
    const zusatzArt = art === 'bedarf' ? ' <small>(Bedarf)</small>' : art === 'alternativ' ? ' <small>(Alternative)</small>' : art === 'zuschlag' ? ' <small>(Zuschlag in %)</small>' : '';
    return `<tr${rot.has(p.id) ? ' class="rot"' : ''}><td>${oz}</td><td><details><summary>${sicher(String(p.w.kurztext ?? ''))}${zusatzArt}${pflicht(p, l.einstellung.bedarf) ? '' : ' <small>– freiwillig</small>'}</summary><p>${sicher(String(p.w.langtext ?? '')).replace(/\n/g, '<br>')}</p>
      ${zu ? (l.entwurf.angaben[p.id] ? `<p>Angaben: ${sicher(l.entwurf.angaben[p.id]!)}</p>` : '') : `<label>Angaben (Fabrikat, Typ …) <input type="text" name="ag_${p.id}" value="${sicher(l.entwurf.angaben[p.id] ?? '')}" maxlength="500"></label>`}</details></td>
      <td class="r">${menge(p.w.menge)} ${sicher(String(p.w.einheit ?? ''))}</td>
      <td class="r">${zu ? geld(ep) : `<input class="z" type="text" inputmode="decimal" name="ep_${p.id}" value="${geld(ep)}" aria-label="Einheitspreis ${oz}">`}</td><td class="r">${geld(gp)}</td></tr>`;
  };
  const zusatz = l.einstellung.zusatz ? `<h3>Zusätzliche Positionen</h3><p class="h">Was Sie zusätzlich anbieten möchten (z. B. eine nötige Leistung, die im LV fehlt).</p>
    <table class="kosten"><thead><tr><th>Kurztext</th><th class="r">Menge</th><th>Einheit</th><th class="r">EP €</th></tr></thead><tbody>${[...l.entwurf.zusatz, ...(zu ? [] : [null, null, null])].map((z, i) => zu
      ? `<tr><td>${sicher(z!.kurztext)}</td><td class="r">${menge(z!.menge)}</td><td>${sicher(z!.einheit)}</td><td class="r">${geld(z!.ep)}</td></tr>`
      : `<tr><td><input type="text" name="zk_${i}" value="${sicher(z?.kurztext ?? '')}" aria-label="Kurztext zusätzliche Position ${i + 1}"></td><td class="r"><input class="z" type="text" name="zm_${i}" value="${menge(z?.menge)}" aria-label="Menge"></td><td><input class="e" type="text" name="ze_${i}" value="${sicher(z?.einheit ?? '')}" aria-label="Einheit"></td><td class="r"><input class="z" type="text" name="zp_${i}" value="${geld(z?.ep)}" aria-label="EP"></td></tr>`).join('')}</tbody></table>` : '';
  const feld = (name: string, titel: string, wert: string) => (zu ? `<p>${titel}: ${wert || '–'}</p>` : `<label>${titel} <input class="z" type="text" name="${name}" value="${sicher(wert)}"></label>`);
  return `<h2>Angebot: ${sicher(String(l.lv.nummer ?? ''))} ${sicher(String(l.lv.name ?? ''))}</h2>
    <p class="jkopf"><span>${zu ? `<b>Abgegeben am ${sicher(new Date(l.entwurf.fertig!).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }))}</b>` : `Abgabe bis ${sicher(datum(String(f.gueltig_bis ?? '')))}${l.lv.abgabe_zeit ? `, ${sicher(String(l.lv.abgabe_zeit))}` : ''}`}</span>
    <span>${l.einstellung.aendern === 'frist' && !zu ? 'Sie können bis zur Frist ändern – es gilt der letzte gespeicherte Stand.' : zu ? '' : 'Bis Sie „Jetzt bin ich fertig“ sagen, können Sie ändern.'}</span></p>
    ${m ? `<p class="${m[1] ? 'ok' : 'fehler'}">${m[0]}</p>` : ''}
    <p><a class="knopf" href="/partner/${s}/quittung">PDF-Quittung (Stand jetzt)</a></p>
    ${zu ? '' : `<form method="post" action="/partner/${s}/angebot/gaeb" enctype="multipart/form-data" class="gaeb"><label for="pa-gaeb">Preise aus Ihrem Programm übernehmen (GAEB X84)</label> <input id="pa-gaeb" type="file" name="datei" accept=".x84,.x83,.d84,.x86,.xml"> <button type="submit">Einlesen</button></form>`}
    <form method="post" action="/partner/${s}/angebot">
    <table class="kosten lv"><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Menge</th><th class="r">EP €</th><th class="r">GP €</th></tr></thead><tbody>${l.positionen.map(zeile).join('')}</tbody></table>
    ${zusatz}
    <h3>Konditionen</h3><div class="kond">${feld('nachlass', 'Nachlass in %', geld(l.entwurf.nachlass))}${feld('skonto', 'Skonto in %', geld(l.entwurf.skonto))}${feld('skonto_tage', 'binnen Tagen', menge(l.entwurf.skonto_tage))}</div>
    ${zu ? (l.entwurf.bemerkung ? `<p>Bemerkung: ${sicher(l.entwurf.bemerkung)}</p>` : '') : `<label for="pa-bem">Bemerkung zum Angebot</label><textarea id="pa-bem" name="bemerkung" maxlength="3000">${sicher(l.entwurf.bemerkung)}</textarea>`}
    <p class="summe">Summe netto: <b>${geld(sm.netto)} €</b>${l.entwurf.nachlass ? ` · nach Nachlass: <b>${geld(sm.nachNachlass)} €</b>` : ''}</p>
    ${zu ? '' : `<p class="knoepfe"><button type="submit" name="aktion" value="speichern" class="zweit">Speichern</button> <button type="submit" name="aktion" value="fertig">Jetzt bin ich fertig – Angebot abgeben</button></p>
      <p class="h">Nach „Jetzt bin ich fertig“ ist das Angebot abgegeben und lässt sich nicht mehr ändern.</p>`}
    </form>
    <form method="post" action="/partner/${s}/unterschrift" enctype="multipart/form-data" class="gaeb"><label for="pa-u">Unterschriebene erste oder letzte Seite der Quittung (PDF oder Foto)</label> <input id="pa-u" type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png" required> <button type="submit">Schicken</button></form>
    ${zu ? '' : `<form method="post" action="/partner/${s}/angebot"><input type="hidden" name="aktion" value="verlaengerung"><p class="h">Reicht die Zeit nicht? <button type="submit" class="zweit">Um Verlängerung bitten</button></p></form>`}`;
}

/** Die Quittung als Druckseite (für das PDF). */
export function quittungHtml(l: Lage, bieter: string, buero: string): string {
  const sm = summe(l), zeilen = l.positionen.filter((p) => MIT_PREIS.has(String(p.w.art || 'normal')) || p.w.art === 'titel');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>body{font:10pt Arial,sans-serif;margin:18mm 16mm}h1{font-size:14pt;margin:0 0 4mm}table{width:100%;border-collapse:collapse}th,td{padding:2px 4px;border-bottom:0.3pt solid #bbb;text-align:left;vertical-align:top}.r{text-align:right;white-space:nowrap}tr.t td{font-weight:bold;background:#f2f2f2}.s{margin-top:4mm;font-size:11pt}.u{margin-top:18mm;display:flex;gap:20mm}.u div{flex:1;border-top:0.5pt solid #000;padding-top:1mm;font-size:8pt}</style></head><body>
    <h1>Angebot ${sicher(String(l.lv.nummer ?? ''))} ${sicher(String(l.lv.name ?? ''))}</h1>
    <p>Bieter:in: <b>${sicher(bieter)}</b> · an: ${sicher(buero)}<br>${l.entwurf.fertig ? `Abgegeben am ${sicher(new Date(l.entwurf.fertig).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))}` : `Stand (noch nicht abgegeben): ${sicher(new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))}`}</p>
    <table><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Menge</th><th class="r">EP €</th><th class="r">GP €</th></tr></thead><tbody>
    ${zeilen.map((p) => p.w.art === 'titel' ? `<tr class="t"><td>${sicher(String(p.w.oz ?? ''))}</td><td colspan="4">${sicher(String(p.w.kurztext ?? ''))}</td></tr>`
      : `<tr><td>${sicher(String(p.w.oz ?? ''))}</td><td>${sicher(String(p.w.kurztext ?? ''))}${l.entwurf.angaben[p.id] ? `<br><i>${sicher(l.entwurf.angaben[p.id]!)}</i>` : ''}</td><td class="r">${menge(p.w.menge)} ${sicher(String(p.w.einheit ?? ''))}</td><td class="r">${geld(l.entwurf.ep[p.id])}</td><td class="r">${l.entwurf.ep[p.id] == null ? '' : geld((p.w.art === 'pauschal' ? 1 : Number(p.w.menge ?? 0)) * l.entwurf.ep[p.id]!)}</td></tr>`).join('')}
    ${l.entwurf.zusatz.map((z) => `<tr><td>+</td><td>${sicher(z.kurztext)}</td><td class="r">${menge(z.menge)} ${sicher(z.einheit)}</td><td class="r">${geld(z.ep)}</td><td class="r">${z.ep == null ? '' : geld((z.menge ?? 1) * z.ep)}</td></tr>`).join('')}
    </tbody></table>
    <p class="s">Summe netto: <b>${geld(sm.netto)} €</b>${l.entwurf.nachlass ? ` · Nachlass ${geld(l.entwurf.nachlass)} %: <b>${geld(sm.nachNachlass)} €</b>` : ''}${l.entwurf.skonto ? ` · Skonto ${geld(l.entwurf.skonto)} % binnen ${menge(l.entwurf.skonto_tage)} Tagen` : ''}</p>
    ${l.entwurf.bemerkung ? `<p>Bemerkung: ${sicher(l.entwurf.bemerkung)}</p>` : ''}
    <div class="u"><div>Ort, Datum</div><div>Unterschrift und Stempel der Bieter:in</div></div></body></html>`;
}
