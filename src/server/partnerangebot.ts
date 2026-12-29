// Online-Angebot im Partnerportal (Entscheidung 06.12.2026): Zu jedem Versand eines LV bekommt jede Bieter:in einen eigenen Link
// (Freigabe „angebot“, Ziel = ihr Angebot, gültig bis zur Angebotsabgabe). Dort trägt sie die Preise ein oder lädt ihre GAEB-Datei
// (X84) hoch, holt sich jederzeit eine PDF-Quittung und sagt am Ende „Jetzt bin ich fertig“ – danach geht nichts mehr (fertig ist
// fertig). Je LV eingestellt: zusätzliche Positionen ja/nein, Bedarfspositionen Pflicht wie im LV / nie / immer, ändern bis „Fertig“
// oder bis zur Frist. Jeder Stand wird ein Eingang (server/partnereingang.ts); bei öffentlichen Ausschreibungen hält das Bauportal ihn
// bis zur Eröffnung zurück. Seiten ohne Skript, wie alle Partnerseiten.
import type { Modulregister } from '../kern/modul';
import type { Werte } from '../kern/modell';
import { wirksam } from '../kern/erben';
import { datumText as datum, zeitBerlin } from '../kern/datum';
import { htmlText as sicher } from '../kern/xml';
import { gaebDekodieren, gaebLesen } from '../module/ava/gaeb';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';
import { werteAus } from './druck';
import { skizzeImg } from '../kern/druck';
import { ansichtImDruck, istZuschlag, zaehltZurSumme, zuschlagAuf } from '../kern/lvarten';
import { gp, gpVon, lvMenge, nachKennung } from '../module/ava/rechnung';
import { epText, geld, mengeText, rund2, rundAuf } from '../kern/werttext';
import { zahlLesen } from '../kern/modell';

/** Vergabearten der VOB/A (öffentliche Auftraggeber): Angebote sieht das Büro erst bei der Eröffnung. */
export const OEFFENTLICH = new Set(['Öffentliche Ausschreibung', 'Beschränkte Ausschreibung', 'Freihändige Vergabe / Verhandlungsvergabe']);
const MIT_PREIS = new Set(['normal', 'bedarf', 'alternativ', 'pauschal', 'stundenlohn', 'zuschlag']);

export interface Entwurf {
  ep: Record<string, number | null>; angaben: Record<string, string>;
  zusatz: { kurztext: string; langtext?: string; menge: number | null; einheit: string; ep: number | null }[];   // langtext: Wunsch 07.12.2026
  nachlass: number | null; skonto: number | null; skonto_tage: number | null; bemerkung: string;
  fertig: string | null; geaendert: string | null;
  /** gezeichnete Unterschrift (hier oder am Handy, Wunsch 07.12.2026): steht in der Karte, geht aber erst mit „Jetzt bin ich fertig“ ins Angebots-PDF */
  unterschrift?: Unterschrift | null;
}
export interface Unterschrift { bild: string /* PNG, Base64 */; name: string; zeit: string }
const LEER: Entwurf = { ep: {}, angaben: {}, zusatz: [], nachlass: null, skonto: null, skonto_tage: null, bemerkung: '', fertig: null, geaendert: null, unterschrift: null };
/** Die Unterschrift als Bild mit Name und Zeit (Karte und Angebots-PDF). */
const unterschriftHtml = (u: Unterschrift) => `<img class="unterschrift-bild" src="data:image/png;base64,${u.bild.replace(/[^A-Za-z0-9+/=]/g, '')}" alt="Unterschrift von ${sicher(u.name)}"><div class="unterschrift-name">${sicher(u.name)} · ${sicher(zeitBerlin(u.zeit))}</div>`;

export interface Lage {
  lv: Werte; lvId: string; angebot: string; positionen: { id: string; w: Werte }[];
  einstellung: { aendern: string; bedarf: string; zusatz: boolean; oeffentlich: boolean };
  entwurf: Entwurf;
  /** Nachfrage (Wunsch 10.12.2026): nach der Abgabe geänderte oder neue Positionen des LV – nur sie sind dann wieder offen (Preis und Angaben) */
  nachfrage?: Set<string>;
}
/** Felder einer Position, deren Änderung eine Nachfrage auslöst (Nummerieren, Reihenfolge … nicht) */
const NACHFRAGE_FELDER = ['kurztext', 'langtext', 'menge', 'einheit', 'art'];
/** Nach der Abgabe geänderte oder neu angelegte Positionen (Protokoll), null ohne Abgabe. */
async function nachfrageVon(db: Db, positionen: string[], fertig: string | null): Promise<Set<string>> {
  if (!fertig || !positionen.length) return new Set();
  return new Set((await db.query(`select distinct objekt_id::text as id from kern_befehl where objekt = 'lv_position' and objekt_id = any($1::uuid[]) and zeit > $2
    and (art = 'anlegen' or werte ?| $3::text[])`, [positionen, fertig, NACHFRAGE_FELDER])).rows.map((r) => String(r.id)));
}
/** Ist die Position für die Bieter:in offen? Vor der Abgabe alle, danach nur die der Nachfrage. */
export const positionOffen = (l: Lage, id: string): boolean => !l.entwurf.fertig || !!l.nachfrage?.has(id);
/** Ist das Angebot zu (abgegeben und keine Nachfrage offen)? */
export const angebotZu = (l: Lage): boolean => !!l.entwurf.fertig && !l.nachfrage?.size;

/** Zahl aus der Eingabe (1.234,56 oder 1234.56) – leer: null. Sätze und Tage auf zwei Stellen. */
export function zahlAus(s: string | null | undefined, stellen = 2): number | null {
  const n = zahlLesen(String(s ?? '').replace(/€/g, ''));
  return n != null && Number.isFinite(n) ? rundAuf(n, stellen) : null;
}
/** Menge aus der Eingabe: drei Stellen, wie Mengen überall stehen. */
export const mengeAus = (s: string | null | undefined): number | null => zahlAus(s, 3);
/** Einheitspreis aus der Eingabe: drei Stellen, so wie ihn `epText` zeigt („0,125“ je kg – auf zwei gerundet stand 0,13 im Angebot). */
export const preisAus = mengeAus;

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
  const entwurf = { ...LEER, ...((e?.daten ?? {}) as Partial<Entwurf>) };
  return { lv, lvId: String(a.lv), angebot: String(a.id), positionen, einstellung: le.einstellung, entwurf, nachfrage: await nachfrageVon(db, positionen.map((p) => p.id), entwurf.fertig) };
}

/** Vorschau fürs Büro (Wunsch 09.12.2026, Knopf „Bieteransicht“ im Versand): die Seite eines LV, wie eine Bieter:in sie bekommt –
 *  ohne Link, ohne Angebot, leer ausgefüllt. */
export async function vorschauLage(db: Db, register: Modulregister, lvId: string): Promise<Lage | null> {
  const le = await lvEinstellung(db, register, lvId);
  if (!le) return null;
  const pm = register.modell('lv_position')!;
  const positionen = (await db.query('select * from o_lv_position where lv::text = $1 and not geloescht and nachtrag is null', [lvId])).rows
    .map((z) => ({ id: String(z.id), w: werteAus(pm, z) })).filter((p) => p.w.entfaellt !== true)
    .sort((x, y) => (Number(x.w.reihe ?? 0) - Number(y.w.reihe ?? 0)) || String(x.w.oz ?? '').localeCompare(String(y.w.oz ?? ''), 'de', { numeric: true }));
  return { lv: le.lv, lvId, angebot: '', positionen, einstellung: le.einstellung, entwurf: { ...LEER } };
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
  return p.w.art === 'bedarf' ? bedarf === 'immer' || (bedarf === 'lv' && p.w.mit_gp === true) : zaehltZurSumme(p.w);
}
/** Gesamtpreis je Position mit den Preisen der Bieter:in – gerechnet wie im Bauportal (module/ava/rechnung.ts); ohne Preis null. */
function gesamtpreise(l: Lage): (id: string) => number | null {
  const alle = nachKennung(l.positionen.map((p) => ({ id: p.id, werte: p.w }))), ep = (y: { id: string }) => l.entwurf.ep[y.id] ?? null;
  return (id) => (ep({ id }) == null ? null : gpVon(alle.get(id)!, alle, lvMenge, ep));
}
/** Gesamtpreis einer zusätzlichen Position (ohne Menge: eine Leistung im Ganzen). */
const gpZusatz = (z: Entwurf['zusatz'][number]) => gp(z.menge ?? 1, z.ep);
export function summe(l: Lage): { netto: number; nachNachlass: number } {
  const gpDer = gesamtpreise(l);
  const n = rund2(l.positionen.filter((p) => zaehltZurSumme(p.w)).reduce((s, p) => s + (gpDer(p.id) ?? 0), 0) + l.entwurf.zusatz.reduce((s, z) => s + gpZusatz(z), 0));
  return { netto: n, nachNachlass: rund2(n * (1 - (l.entwurf.nachlass ?? 0) / 100)) };
}
/** Was vor „Fertig“ noch fehlt (Pflichtpositionen ohne Preis). */
export function fehlt(l: Lage): string[] {
  return l.positionen.filter((p) => pflicht(p, l.einstellung.bedarf) && l.entwurf.ep[p.id] == null).map((p) => String(p.w.oz || p.w.kurztext || '?'));
}

/** Formular → Entwurf (nur Positionen dieses LV; zusätzliche nur, wenn erlaubt). */
export function entwurfAusFormular(l: Lage, b: URLSearchParams): Entwurf {
  const e: Entwurf = { ...l.entwurf, ep: { ...l.entwurf.ep }, angaben: { ...l.entwurf.angaben } };
  for (const p of l.positionen) {
    if (!MIT_PREIS.has(String(p.w.art || 'normal')) || !positionOffen(l, p.id)) continue;
    if (b.has(`ep_${p.id}`)) e.ep[p.id] = preisAus(b.get(`ep_${p.id}`));
    if (b.has(`ag_${p.id}`)) e.angaben[p.id] = String(b.get(`ag_${p.id}`) ?? '').trim().slice(0, 500);
  }
  if (l.entwurf.fertig) return e;   // Nachfrage: nur die geänderten Positionen – Zusätzliches, Nachlass und Skonto bleiben wie abgegeben
  if (l.einstellung.zusatz) {
    const z: Entwurf['zusatz'] = [];
    for (let i = 0; i < 60; i++) {
      const k = String(b.get(`zk_${i}`) ?? '').trim().slice(0, 300);
      const lt = String(b.get(`zl_${i}`) ?? '').trim().slice(0, 4000);
      if (k) z.push({ kurztext: k, ...(lt ? { langtext: lt } : {}), menge: mengeAus(b.get(`zm_${i}`)), einheit: String(b.get(`ze_${i}`) ?? '').trim().slice(0, 20), ep: preisAus(b.get(`zp_${i}`)) });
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

export const MELDUNG: Record<string, [string, boolean]> = {
  gespeichert: ['Gespeichert.', true], fertig: ['Danke – Ihr Angebot ist abgegeben. Ändern geht jetzt nicht mehr; die Quittung können Sie weiter herunterladen.', true],
  fehlt: ['Noch nicht abgegeben – es fehlen Preise für Pflichtpositionen (rot markiert).', false], gaeb: ['Die Preise aus Ihrer GAEB-Datei sind eingetragen – bitte prüfen und speichern bzw. abgeben.', true],
  gaeb_leer: ['In der Datei waren keine Preise zu Positionen dieses LV.', false], gaeb_fehler: ['Die Datei ließ sich nicht als GAEB lesen (X84 oder X83).', false],
  verlaengerung: ['Ihre Bitte um Verlängerung ist angekommen. Eine Woche wird ohne Weiteres gewährt; das neue Datum steht gleich oben.', true],
  zu: ['Das Angebot ist abgegeben – ändern geht nicht mehr.', false],
  rechnung: ['Danke – Ihre Rechnung ist eingereicht. Die Bauleitung prüft sie.', true], rechnung_nummer: ['Bitte die Rechnungsnummer eintragen.', false],
  rechnung_datum: ['Bitte das Rechnungsdatum eintragen.', false], nachtrag: ['Danke – Ihr Nachtrag ist eingereicht. Die Bauleitung prüft ihn.', true],
  nachtrag_name: ['Bitte eine Bezeichnung für den Nachtrag eintragen.', false], nachtrag_positionen: ['Bitte mindestens eine Position mit Kurztext, Menge und EP eintragen.', false], rechnung_mengen: ['Bitte bei mindestens einer Position den Leistungsstand eintragen.', false],
  unterschrift: ['Die Unterschrift steht jetzt unten in der Karte „Unterschrift“ – mit „Jetzt bin ich fertig“ geht sie mit dem Angebot an das Büro.', true], datei_art: ['Bitte als PDF oder Foto (JPG, PNG) schicken – zur Rechnung auch als GAEB X31 oder X89.', false],
  unterlagen: ['Danke – Ihre Unterlagen sind beim Büro angekommen.', true],
  frage: ['Danke – Ihre Frage ist beim Büro angekommen. Die Antwort bekommen alle Bieter:innen per Mail.', true], frage_leer: ['Bitte die Frage eintragen.', false],
  genug: ['Heute sind schon genug Dateien angekommen – bitte morgen wieder oder per Mail an das Büro.', false],
};

/** Menge mit Einheit – eine Zuschlagsposition nennt die Positionen, auf die ihr Satz rechnet. */
const mengeZelle = (w: Werte) => (istZuschlag(w.art) ? `% auf ${zuschlagAuf(w).length} Pos.` : `${mengeText(w.menge)} ${sicher(String(w.einheit ?? ''))}`);

/** Die Seite des Online-Angebots (Formular oder, nach „Fertig“, nur lesen). */
export function angebotHtml(l: Lage, basis: string /* „/partner/<Link>“ – in der Bieteransicht des Büros „/api/bieteransicht/<LV>“ */, f: Werte, meldung: string, handy?: { t: string; qr: string }, fotos: Record<string, string[]> = {}, fragen = '', unterlagen: { schluessel: string; name: string }[] = []): string {
  // zugeklappt beginnen (Wunsch 07.12.2026): nur die obersten Titel – außer es fehlen Preise (dann stehen die roten Zeilen offen da)
  const offen = meldung === 'fehlt', titelOz = l.positionen.filter((p) => p.w.art === 'titel').map((p) => String(p.w.oz ?? '')).filter(Boolean);
  const unterTitel = (oz: string) => titelOz.some((t) => t !== oz && oz.startsWith(`${t}.`));
  const weg = (oz: string) => (!offen && unterTitel(oz) ? ' hidden' : '');
  // die Ansicht der Position (Fenster, Tür) wie im gedruckten LV – vor den Fotos (Wunsch 10.12.2026)
  const bilder = (id: string, w: Werte) => `${ansichtImDruck(w, undefined) ? `<div class="pfotos">${skizzeImg(w.skizze)}</div>` : ''}${fotos[id]?.length ? `<div class="pfotos">${fotos[id]!.map((k) => `<a href="${basis}/foto/${k}" target="_blank" rel="noopener"><img loading="lazy" src="${basis}/foto/${k}" alt="Foto zur Position"></a>`).join('')}</div>` : ''}`;
  const zu = !!l.entwurf.fertig, nf = l.nachfrage?.size ?? 0, frei = !angebotZu(l), rot = new Set(meldung === 'fehlt' ? l.positionen.filter((p) => pflicht(p, l.einstellung.bedarf) && l.entwurf.ep[p.id] == null).map((p) => p.id) : []);
  const m = MELDUNG[meldung], sm = summe(l), gpDer = gesamtpreise(l);
  const zeile = (p: { id: string; w: Werte }) => {
    const art = String(p.w.art || 'normal'), oz = sicher(String(p.w.oz ?? ''));
    // Gliederung auf- und zuklappen (Wunsch 07.12.2026): Klick auf einen Titel blendet alles darunter aus (data-oz, ANGEBOT_SKRIPT)
    if (art === 'titel') return `<tr class="titel" data-oz="${oz}" tabindex="0" aria-expanded="${offen ? 'true' : 'false'}"${weg(oz)}><td><span class="klapp" aria-hidden="true">${offen ? '▾' : '▸'}</span> ${oz}</td><td colspan="5"><b>${sicher(String(p.w.kurztext ?? ''))}</b></td></tr>`;
    if (!MIT_PREIS.has(art)) return `<tr class="text" data-oz="${oz}"${weg(oz)}><td></td><td colspan="5"><div class="kt">${sicher(String(p.w.kurztext ?? ''))}</div><p class="lt">${sicher(String(p.w.langtext ?? '')).replace(/\n/g, '<br>')}</p>${bilder(p.id, p.w)}</td></tr>`;
    const ep = l.entwurf.ep[p.id];
    const zusatzArt = art === 'bedarf' ? ' <small>(Bedarf)</small>' : art === 'alternativ' ? ' <small>(Alternative)</small>' : art === 'zuschlag' ? ' <small>(Zuschlag in %)</small>' : '';
    const fest = !positionOffen(l, p.id), klasse = [rot.has(p.id) ? 'rot' : '', nf && !fest ? 'nachfrage' : ''].filter(Boolean).join(' ');
    return `<tr${klasse ? ` class="${klasse}"` : ''} data-oz="${oz}"${weg(oz)}><td>${oz}</td><td><div class="kt">${sicher(String(p.w.kurztext ?? ''))}${zusatzArt}${pflicht(p, l.einstellung.bedarf) ? '' : ' <small>– freiwillig</small>'}</div><p class="lt">${sicher(String(p.w.langtext ?? '')).replace(/\n/g, '<br>')}</p>${bilder(p.id, p.w)}
      ${fest ? (l.entwurf.angaben[p.id] ? `<p>Angaben: ${sicher(l.entwurf.angaben[p.id]!)}</p>` : '') : `<label>Angaben (Fabrikat, Typ …) <input type="text" name="ag_${p.id}" value="${sicher(l.entwurf.angaben[p.id] ?? '')}" maxlength="500"></label>`}</td>
      <td class="r" data-t="Menge">${mengeZelle(p.w)}</td>
      <td class="r" data-t="EP €">${fest ? epText(ep) : `<input class="z" type="text" inputmode="decimal" name="ep_${p.id}" value="${epText(ep)}" aria-label="Einheitspreis ${oz}">`}</td><td class="r" data-t="GP €">${geld(gpDer(p.id))}</td></tr>`;
  };
  const zusatz = l.einstellung.zusatz ? `<h3>Zusätzliche Positionen</h3><p class="h">Was Sie zusätzlich anbieten möchten (z. B. eine nötige Leistung, die im LV fehlt).</p>
    <table class="kosten karten"><thead><tr><th>Kurztext</th><th class="r">Menge</th><th>Einheit</th><th class="r">EP €</th></tr></thead><tbody>${[...l.entwurf.zusatz, ...(zu ? [] : [null, null, null])].map((z, i) => zu
      ? `<tr><td><div class="kt">${sicher(z!.kurztext)}</div>${z!.langtext ? `<p class="lt">${sicher(z!.langtext).replace(/\n/g, '<br>')}</p>` : ''}</td><td class="r" data-t="Menge">${mengeText(z!.menge)}</td><td data-t="Einheit">${sicher(z!.einheit)}</td><td class="r" data-t="EP €">${epText(z!.ep)}</td></tr>`
      : `<tr><td><input type="text" name="zk_${i}" value="${sicher(z?.kurztext ?? '')}" aria-label="Kurztext zusätzliche Position ${i + 1}">
          <textarea name="zl_${i}" rows="2" maxlength="4000" placeholder="Langtext (optional)" aria-label="Langtext zusätzliche Position ${i + 1}">${sicher(z?.langtext ?? '')}</textarea></td><td class="r" data-t="Menge"><input class="z" type="text" name="zm_${i}" value="${mengeText(z?.menge)}" aria-label="Menge"></td><td data-t="Einheit"><input class="e" type="text" name="ze_${i}" value="${sicher(z?.einheit ?? '')}" aria-label="Einheit"></td><td class="r" data-t="EP €"><input class="z" type="text" name="zp_${i}" value="${epText(z?.ep)}" aria-label="EP"></td></tr>`).join('')}</tbody></table>` : '';
  const feld = (name: string, titel: string, wert: string) => (zu ? `<p>${titel}: ${wert || '–'}</p>` : `<label>${titel} <input class="z" type="text" name="${name}" value="${sicher(wert)}"></label>`);
  // Dateien per Drag & Drop (das Dateifeld liegt unsichtbar über der Fläche – Ziehen und Klicken gehen ohne Skript)
  const ablage = (zweck: string, titel: string, hinweis: string, mehrere: boolean) => `<form method="post" action="${basis}/datei" enctype="multipart/form-data">
    <input type="hidden" name="zweck" value="${zweck}"><label class="ablage"><b>${titel}</b><span>${hinweis}</span><span class="gewaehlt"></span>
    <input type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png"${mehrere ? ' multiple' : ''} required aria-label="${titel}"></label>
    <p class="knoepfe"><button type="submit" class="zweit">Schicken</button></p></form>`;
  // Aufbau in Schritten (Wunsch 10.12.2026): Datei fürs eigene Programm oben und unten herunterladen, Preise online oder per GAEB (Hochladen
  // nur unten), Unterschrift, Unterlagen (auch die unterschriebene letzte Seite oder das ganze LV), zuletzt abgeben
  const herunter = (klein = false) => `<p class="knoepfe dateiwahl${klein ? ' klein' : ''}"><a class="knopf haupt" href="${basis}/x83" download>LV als GAEB-Datei (X83) für Ihr Programm</a>
    <a class="knopf" href="${basis}/quittung">PDF-Quittung (Stand jetzt)</a></p>`;
  const schritt = (n: number, titel: string) => `<h3 class="schritt"><span class="nr">${n}</span>${titel}</h3>`;
  // Unterlagen zur Ausschreibung (Wunsch 15.12.2026): was das Büro dem LV beigelegt hat (Pläne, Vorbemerkungen, Datenblätter …) – als Links
  const beilagen = unterlagen.length ? `<div class="unterlagen-lv"><b>Unterlagen zur Ausschreibung</b><ul class="unterlagen">${unterlagen.map((u) => `<li><a href="${basis}/unterlagen/${u.schluessel}" download>${sicher(u.name)}</a></li>`).join('')}</ul></div>` : '';
  return `<div class="angebot"><div class="titelkarte"><h2>Angebot: ${sicher(String(l.lv.nummer ?? ''))} ${sicher(String(l.lv.name ?? ''))}</h2>
    ${nf ? `<p class="hinweis nachfrage">Nachfrage des Büros: ${nf} ${nf === 1 ? 'Position wurde' : 'Positionen wurden'} nach Ihrer Abgabe geändert oder ergänzt (gelb markiert). Nur dort tragen Sie Preis und Angaben neu ein – alles andere gilt wie abgegeben. Danach wieder „Jetzt bin ich fertig“.</p>` : ''}
    <p class="jkopf"><span>${zu ? `<b>Abgegeben am ${sicher(zeitBerlin(l.entwurf.fertig!))}</b>` : `Abgabe bis <b>${sicher(datum(String(f.gueltig_bis ?? '')))}${l.lv.abgabe_zeit ? `, ${sicher(String(l.lv.abgabe_zeit))}` : ''}</b>`}</span>
    <span>${l.einstellung.aendern === 'frist' && !zu ? 'Sie können bis zur Frist ändern – es gilt der letzte gespeicherte Stand.' : zu ? '' : 'Bis Sie „Jetzt bin ich fertig“ sagen, können Sie ändern.'}</span></p>
    ${zu ? '' : `<p class="h">So geht es: Preise hier eintragen <i>oder</i> die GAEB-Datei in Ihr Programm laden, dort das Angebot erstellen und unten wieder hochladen. Danach unterschreiben und abgeben.</p>`}
    ${herunter()}${beilagen}</div>
    ${m ? `<p class="${m[1] ? 'ok' : 'fehler'}">${m[0]}</p>` : ''}
    <p class="mitsehen-hinweis" role="status">● Das Büro sieht gerade mit – Ihre Eingaben kommen dort sofort an.</p>
    <form method="post" action="${basis}/angebot" id="pa-angebot">
    <section class="block">${schritt(1, 'Leistungsverzeichnis – Preise eintragen')}
    <table class="kosten lv karten"><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Menge</th><th class="r">EP €</th><th class="r">GP €</th></tr></thead><tbody>${l.positionen.map(zeile).join('')}</tbody></table>
    <p class="summe">Summe netto: <b>${geld(sm.netto)} €</b>${l.entwurf.nachlass ? ` · nach Nachlass: <b>${geld(sm.nachNachlass)} €</b>` : ''}</p>
    ${frei ? '<p class="knoepfe"><button type="submit" name="aktion" value="speichern" class="zweit">Zwischendurch speichern</button></p>' : ''}</section>
    ${zusatz ? `<section class="block">${zusatz}</section>` : ''}
    <section class="block">${schritt(2, 'Konditionen')}<div class="kond">${feld('nachlass', 'Nachlass in %', geld(l.entwurf.nachlass))}${feld('skonto', 'Skonto in %', geld(l.entwurf.skonto))}${feld('skonto_tage', 'binnen Tagen', mengeText(l.entwurf.skonto_tage))}</div>
    ${zu ? (l.entwurf.bemerkung ? `<p>Bemerkung: ${sicher(l.entwurf.bemerkung)}</p>` : '') : `<p><label for="pa-bem">Bemerkung zum Angebot</label><textarea id="pa-bem" name="bemerkung" maxlength="3000">${sicher(l.entwurf.bemerkung)}</textarea></p>`}</section>
    </form>
    ${zu ? '' : `<section class="block">${schritt(3, 'Angebot aus Ihrem Programm')}
      <p class="h">Die GAEB-Datei in Ihre Angebotssoftware laden, dort die Preise eintragen und das Angebot als GAEB X84 hier hochladen – die Preise stehen danach oben im LV.</p>
      ${herunter(true)}
      <form method="post" action="${basis}/angebot/gaeb" enctype="multipart/form-data" class="gaeb">
      <label class="ablage"><b>Angebotsdatei (GAEB X84) hierher ziehen</b><span>oder klicken zum Auswählen</span><span class="gewaehlt"></span><input id="pa-gaeb" type="file" name="datei" accept=".x84,.x83,.d84,.x86,.xml" aria-label="GAEB-Datei"></label>
      <p class="knoepfe"><button type="submit" class="zweit">Hochladen und Preise übernehmen</button></p></form></section>`}
    <section class="block">${schritt(zu ? 3 : 4, 'Unterschrift')}
        ${l.entwurf.unterschrift ? `<div class="unterschrift">${unterschriftHtml(l.entwurf.unterschrift)}</div>
          <p class="h">${zu ? 'Teil des abgegebenen Angebots.' : 'Kommt mit „Jetzt bin ich fertig – Angebot abgeben“ in das Angebots-PDF. Noch einmal zeichnen ersetzt sie.'}</p>` : ''}
        ${handy && !zu ? `<div class="unterschreiben"><form method="post" action="${basis}/zeichnen/${handy.t}" class="zeichnen-form"><input type="hidden" name="zurueck" value="1"><p class="h">${l.entwurf.unterschrift ? 'Neu unterschreiben' : 'Mit Finger, Stift oder Maus unterschreiben'}:</p>
          <canvas class="zeichnen" aria-label="Feld zum Unterschreiben"></canvas><input type="hidden" name="bild">
          <p><label>Name der unterschreibenden Person <input type="text" name="name" required maxlength="120" style="width:100%;box-sizing:border-box;font:inherit;padding:6px 8px;border:1px solid #cfcfc8;border-radius:8px"></label></p>
          <p class="knoepfe"><button type="button" class="zweit" data-loeschen>Zurücksetzen</button> <button type="submit">Unterschrift schicken</button></p></form>
          <div class="handyqr nur-gross">${handy.qr}<p class="h">Lieber am Handy unterschreiben? Den Code mit der Handykamera scannen – der Link gilt 30 Minuten.</p></div></div>` : ''}
        ${zu ? '' : '<p class="h">Oder: die PDF-Quittung drucken, unterschreiben und unten unter „Unterlagen“ hochladen.</p>'}
    </section>
    <section class="block">${schritt(zu ? 4 : 5, 'Unterlagen')}<p class="h">Datenblätter, Nachweise, Zertifikate … als PDF oder Foto. Hier geht auch die unterschriebene letzte Seite des LV (Unterschriftenseite) oder das ganze unterschriebene LV – je nachdem, was wir mit Ihnen besprochen haben.
        Mit „Jetzt bin ich fertig“ kommen alle Unterlagen zusammen mit dem Angebot und der Unterschrift in ein PDF für die Ablage des Büros.</p>
        ${ablage('unterlage', 'Dateien hierher ziehen', 'oder klicken zum Auswählen – auch mehrere', true)}</section>
    ${!frei ? '' : `<section class="block abgeben">${schritt(zu ? 5 : 6, 'Abgeben')}
      <p class="knoepfe"><button type="submit" form="pa-angebot" name="aktion" value="speichern" class="zweit">Speichern</button> <button type="submit" form="pa-angebot" name="aktion" value="fertig">Jetzt bin ich fertig – Angebot abgeben</button></p>
      <p class="h">Nach „Jetzt bin ich fertig“ ist das Angebot abgegeben und lässt sich nicht mehr ändern.</p></section>`}
    ${fragen}
    ${zu ? '' : `<form method="post" action="${basis}/angebot"><input type="hidden" name="aktion" value="verlaengerung"><p class="h">Reicht die Zeit nicht? <button type="submit" class="zweit">Um Verlängerung bitten</button></p></form>`}</div>`;
}

/** Seite der beauftragten Firma nach dem Zuschlag (Wunsch: Bieter-Seite nach dem Zuschlag): die Unterlagen des Auftrags als PDF
 *  und Dateien an die Bauleitung schicken. unterlagen: welche es gibt (art, titel). */
export function auftragHtml(l: Lage, s: string, unterlagen: { art: string; titel: string }[], meldung: string, rechnung = ''): string {
  const m = MELDUNG[meldung];
  const ablage = `<form method="post" action="/partner/${s}/datei" enctype="multipart/form-data">
    <input type="hidden" name="zweck" value="unterlage"><label class="ablage"><b>Dateien hierher ziehen</b><span>oder klicken zum Auswählen – auch mehrere</span><span class="gewaehlt"></span>
    <input type="file" name="datei" accept=".pdf,.jpg,.jpeg,.png" multiple required aria-label="Dateien an die Bauleitung"></label>
    <p class="knoepfe"><button type="submit" class="zweit">Schicken</button></p></form>`;
  return `<div class="angebot"><h2>Ihr Auftrag: ${sicher(String(l.lv.nummer ?? ''))} ${sicher(String(l.lv.name ?? ''))}</h2>
    ${m ? `<p class="${m[1] ? 'ok' : 'fehler'}">${m[0]}</p>` : ''}
    <section class="block"><h3>Unterlagen zum Auftrag</h3>
    ${unterlagen.length ? `<ul class="unterlagen">${unterlagen.map((u) => `<li><a class="knopf zweit" href="/partner/${s}/unterlage/${u.art}">${sicher(u.titel)} (PDF)</a></li>`).join('')}</ul>`
      : '<p class="h">Die Unterlagen stehen hier, sobald das Büro sie fertig hat.</p>'}</section>
    ${rechnung}
    <section class="block"><h3>Dateien an die Bauleitung</h3><p class="h">Nachweise, Fotos, Lieferscheine … als PDF oder Foto.</p>${ablage}</section></div>`;
}

/** Seite zum Unterschreiben am Handy (aus dem QR-Code). stand: '' Formular, 'leer' ohne Unterschrift/Name, 'genug', 'danke'. */
export function zeichnenHtml(s: string, t: string, stand: '' | 'leer' | 'genug' | 'danke'): string {
  if (stand === 'danke') return '<main class="angebot"><section class="block"><h3>Danke – Ihre Unterschrift steht jetzt im Angebot.</h3><p>Am Rechner die Angebotsseite neu laden; mit „Jetzt bin ich fertig“ geht sie mit dem Angebot an das Büro. Sie können dieses Fenster schließen.</p></section></main>';
  const m = stand === 'leer' ? '<p class="fehler">Bitte unterschreiben und den Namen eintragen.</p>' : stand === 'genug' ? '<p class="fehler">Heute sind schon genug Dateien angekommen – bitte morgen wieder.</p>' : '';
  // am Handy (Entscheidung 16.12.2026): unterschrieben wird quer – hochkant steht nur „Handy drehen“; quer stehen Name und Knöpfe rechts
  // neben der Fläche, damit das Namensfeld (und die Tastatur) die Unterschrift nicht verdeckt
  return `<form method="post" action="/partner/${s}/zeichnen/${t}" class="zeichnen-form zeichnen-voll">
    <p class="h"><b>Unterschrift zum Online-Angebot</b> – mit dem Finger auf die Linie.</p>${m}
    <div class="zeichnen-drehen" role="status"><span aria-hidden="true">📱</span><b>Bitte das Handy quer drehen</b><small>Dann ist genug Platz zum Unterschreiben.</small></div>
    <div class="zeichnen-platz"><canvas class="zeichnen" aria-label="Feld zum Unterschreiben"></canvas><i class="zeichnen-linie" aria-hidden="true"></i></div><input type="hidden" name="bild">
    <div class="zeichnen-unten knoepfe"><input type="text" name="name" required maxlength="120" placeholder="Name der unterschreibenden Person" aria-label="Name der unterschreibenden Person">
    <button type="button" class="zweit" data-loeschen>Zurücksetzen</button> <button type="submit">Schicken</button></div></form>`;
}

/** Das einzige Skript der Partnerseiten (mit Nonce): Unterschrift zeichnen und als Bild mitschicken; gewählte oder hineingezogene Dateien nennen. */
export const ANGEBOT_SKRIPT = `document.addEventListener('DOMContentLoaded',function(){
(function(){var f=document.getElementById('pa-angebot');if(!f||f.closest('fieldset[disabled]')||!window.fetch||!window.URLSearchParams)return;var an=false,t=0;
function senden(){t=0;if(!an)return;var d=new URLSearchParams(new FormData(f));d.set('aktion','speichern');fetch(f.action,{method:'POST',body:d,headers:{'x-live':'1'},credentials:'same-origin'}).catch(function(){});}
f.addEventListener('input',function(){if(!an)return;clearTimeout(t);t=setTimeout(senden,800);});
function frag(){fetch(f.action.replace(/\\/angebot$/,'/live'),{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.json();}).then(function(j){var neu=!!j.mitsehen,war=an;an=neu;if(neu&&!war)senden();document.body.classList.toggle('mitsehen',an);}).catch(function(){});}
frag();setInterval(frag,5000);})();
document.querySelectorAll('.rechnung form').forEach(function(f){var lesen=${zahlLesen.toString()},rund=${rundAuf.toString()};function z(v){var n=lesen(String(v||'').replace(/€/g,''));return n!=null&&isFinite(n)?n:0;}
function g(n){return n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});}
function neu(){var s=0,je={};function ein(r,menge,da){var b=rund(menge*Number(r.getAttribute('data-ep')),2);s+=b;je[r.getAttribute('data-id')]=b;r.querySelector('.gp').textContent=da?g(b):'';}
f.querySelectorAll('tr[data-f]').forEach(function(r){var i=r.querySelector('input');ein(r,rund(z(i&&i.value)*Number(r.getAttribute('data-f')),4),i&&i.value);});
f.querySelectorAll('tr[data-auf]').forEach(function(r){var m=r.getAttribute('data-auf').split(',').reduce(function(t,id){return t+(je[id]||0);},0)/100;ein(r,m,m);});f.querySelector('.rsumme').textContent=g(s)+' €';}
f.addEventListener('input',neu);neu();});
document.querySelectorAll('table.lv tr.titel').forEach(function(t){function um(){var oz=t.getAttribute('data-oz')+'.',auf=t.getAttribute('aria-expanded')!=='true';t.setAttribute('aria-expanded',auf?'true':'false');t.querySelector('.klapp').textContent=auf?'▾':'▸';
var r=t.nextElementSibling;while(r&&(r.getAttribute('data-oz')||'').indexOf(oz)===0){if(auf){r.hidden=false;if(r.classList.contains('titel')){r.setAttribute('aria-expanded','true');r.querySelector('.klapp').textContent='▾';}}else r.hidden=true;r=r.nextElementSibling;}}
function merk(){try{var l=[];document.querySelectorAll('table.lv tr.titel[aria-expanded="true"]').forEach(function(x){l.push(x.getAttribute('data-oz'));});sessionStorage.setItem('pa-auf',JSON.stringify(l));}catch(e){}}
try{if(t.getAttribute('aria-expanded')!=='true'&&!t.hidden&&JSON.parse(sessionStorage.getItem('pa-auf')||'[]').indexOf(t.getAttribute('data-oz'))>=0)um();}catch(e){}
t.addEventListener('click',function(e){if(e.target.closest('input,a,button'))return;um();merk();});t.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();um();merk();}});});
document.addEventListener('keydown',function(e){var i=e.target;if(e.key!=='Enter'||!i.matches||!i.matches('table.lv input[name^="ep_"]'))return;e.preventDefault();
var l=Array.prototype.slice.call(document.querySelectorAll('table.lv input[name^="ep_"]')),n=l[l.indexOf(i)+(e.shiftKey?-1:1)];if(!n)return;
var r=n.closest('tr'),oz=r.getAttribute('data-oz')||'';document.querySelectorAll('table.lv tr.titel').forEach(function(t){var o=t.getAttribute('data-oz')+'.';if(oz.indexOf(o)===0&&t.getAttribute('aria-expanded')!=='true')t.click();});
n.focus();n.select();});
document.querySelectorAll('.zeichnen-form').forEach(function(f){var c=f.querySelector('canvas'),x=c.getContext('2d'),zug=false,leer=true;
function gross(){var r=c.getBoundingClientRect(),d=window.devicePixelRatio||1;c.width=Math.round(r.width*d);c.height=Math.round(r.height*d);x.scale(d,d);x.lineWidth=2.2;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#1a2a6c';leer=true;}
function stimmt(){var r=c.getBoundingClientRect(),d=window.devicePixelRatio||1;return c.width===Math.round(r.width*d)&&c.height===Math.round(r.height*d);}
gross();function pkt(e){var r=c.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];}
if(window.ResizeObserver)new ResizeObserver(function(){if(leer&&!stimmt())gross();}).observe(c);
c.addEventListener('pointerdown',function(e){if(leer&&!stimmt())gross();zug=true;leer=false;c.setPointerCapture(e.pointerId);var p=pkt(e);x.beginPath();x.moveTo(p[0],p[1]);});
c.addEventListener('pointermove',function(e){if(!zug)return;var p=pkt(e);x.lineTo(p[0],p[1]);x.stroke();});
c.addEventListener('pointerup',function(){zug=false;});
f.querySelector('[data-loeschen]').addEventListener('click',function(){x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);gross();});
f.addEventListener('submit',function(e){if(leer){e.preventDefault();c.style.borderColor='#a33';return;}f.querySelector('input[name=bild]').value=c.toDataURL('image/png');});});
document.querySelectorAll('.ablage').forEach(function(a){var i=a.querySelector('input[type=file]'),g=a.querySelector('.gewaehlt');
i.addEventListener('change',function(){g.textContent=Array.prototype.map.call(i.files,function(d){return d.name;}).join(', ');});
['dragenter','dragover'].forEach(function(n){a.addEventListener(n,function(){a.classList.add('drueber');});});
['dragleave','drop'].forEach(function(n){a.addEventListener(n,function(){a.classList.remove('drueber');});});});});`;

/** Die Quittung als Druckseite (für das PDF). */
export function quittungHtml(l: Lage, bieter: string, buero: string): string {
  const sm = summe(l), gpDer = gesamtpreise(l), zeilen = l.positionen.filter((p) => MIT_PREIS.has(String(p.w.art || 'normal')) || p.w.art === 'titel');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>.lt{font-size:8.5pt;color:#333;margin-top:1mm}body{font:10pt Arial,sans-serif;margin:18mm 16mm}h1{font-size:14pt;margin:0 0 4mm}table{width:100%;border-collapse:collapse}th,td{padding:2px 4px;border-bottom:0.3pt solid #bbb;text-align:left;vertical-align:top}.r{text-align:right;white-space:nowrap}tr.t td{font-weight:bold;background:#f2f2f2}.s{margin-top:4mm;font-size:11pt}.u{margin-top:18mm;display:flex;gap:20mm}.u div{flex:1;border-top:0.5pt solid #000;padding-top:1mm;font-size:8pt}.usig{margin:12mm 0 -17mm calc(50% + 10mm)}.usig img{max-height:16mm;max-width:70mm;display:block}.usig .unterschrift-name{font-size:8pt}</style></head><body>
    <h1>Angebot ${sicher(String(l.lv.nummer ?? ''))} ${sicher(String(l.lv.name ?? ''))}</h1>
    <p>Bieter:in: <b>${sicher(bieter)}</b> · an: ${sicher(buero)}<br>${l.entwurf.fertig ? `Abgegeben am ${sicher(new Date(l.entwurf.fertig).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))}` : `Stand (noch nicht abgegeben): ${sicher(new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))}`}</p>
    <table><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Menge</th><th class="r">EP €</th><th class="r">GP €</th></tr></thead><tbody>
    ${zeilen.map((p) => p.w.art === 'titel' ? `<tr class="t"><td>${sicher(String(p.w.oz ?? ''))}</td><td colspan="4">${sicher(String(p.w.kurztext ?? ''))}</td></tr>`
      : `<tr><td>${sicher(String(p.w.oz ?? ''))}</td><td>${sicher(String(p.w.kurztext ?? ''))}${String(p.w.langtext ?? '').trim() ? `<div class="lt">${sicher(String(p.w.langtext).trim()).replace(/\n/g, '<br>')}</div>` : ''}${l.entwurf.angaben[p.id] ? `<br><i>${sicher(l.entwurf.angaben[p.id]!)}</i>` : ''}</td><td class="r">${mengeZelle(p.w)}</td><td class="r">${epText(l.entwurf.ep[p.id])}</td><td class="r">${geld(gpDer(p.id))}</td></tr>`).join('')}
    ${l.entwurf.zusatz.map((z) => `<tr><td>+</td><td>${sicher(z.kurztext)}${z.langtext ? `<div class="lt">${sicher(z.langtext).replace(/\n/g, '<br>')}</div>` : ''}</td><td class="r">${mengeText(z.menge)} ${sicher(z.einheit)}</td><td class="r">${epText(z.ep)}</td><td class="r">${z.ep == null ? '' : geld(gpZusatz(z))}</td></tr>`).join('')}
    </tbody></table>
    <p class="s">Summe netto: <b>${geld(sm.netto)} €</b>${l.entwurf.nachlass ? ` · Nachlass ${geld(l.entwurf.nachlass)} %: <b>${geld(sm.nachNachlass)} €</b>` : ''}${l.entwurf.skonto ? ` · Skonto ${geld(l.entwurf.skonto)} % binnen ${mengeText(l.entwurf.skonto_tage)} Tagen` : ''}</p>
    ${l.entwurf.bemerkung ? `<p>Bemerkung: ${sicher(l.entwurf.bemerkung)}</p>` : ''}
    ${l.entwurf.unterschrift ? `<div class="usig">${unterschriftHtml(l.entwurf.unterschrift)}</div>` : ''}
    <div class="u"><div>Ort, Datum</div><div>Unterschrift und Stempel der Bieter:in</div></div></body></html>`;
}
