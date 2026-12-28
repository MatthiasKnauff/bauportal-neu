// Honorar (wie bisher): der Auftrag rechts – oben die Stufen (Anfrage → … → Abgeschlossen) mit „Weiter ›“, unten die Berechnung:
// Grundhonorar aus der Honorartafel, je Leistungsphase beauftragt, Anteil, Honorar, erbracht und was die Zeiterfassung dafür zeigt,
// dazu Umbauzuschlag, Nebenkosten, netto, MwSt., brutto und die Hinweise. Gerechnet wird mit module/honorar/rechnen.ts.
import { Haken } from './baukasten/haken';
import { handy } from './unterbau/geraet';
import { DruckBlatt } from './druck';
import { For, Show, createEffect, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { LPH, MWST, STATUS, weiterberechnen, honorarHinweis, honorarKurz, kostenQuelle, abrechnung, anrechenbar, gezahlt, auftragAus, fremdZeilen, type Fachplaner, type FremdRechnung, phasenLesen, rechne, naechsteReNummer, satzText, zahl, type Phasen, type Zeitsumme } from '../module/honorar/rechnen';
import { HONORAR_EINSTELLUNG_ID, RE_TEXT, VERSION_FELDER } from '../module/honorar/beipackzettel';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { standLesen, versionsStand, type Stand } from '../module/honorar/druck';
import { fehlt, xrechnung } from '../module/honorar/erechnung';
import { herunterladen } from './unterbau/herunterladen';
import { druckOeffnen } from './druck';
import { festerStand, kostenVersionen } from './baukosten';
import { sicht, verweisname } from './unterbau/abgleich';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { neueKennung } from './unterbau/api';
import { heuteIso, datumText } from '../kern/datum';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { artTitelVon, naechsteLaufnummer, naechsterName, type ObjektModell } from '../kern/modell';
import { Tabelle } from './baukasten/tabelle';
import { alsFensterOeffnen, loesche } from './baukasten/detailkarte';
import { appOeffnen, springeZu } from './sprung';
import { Abfolgeleiste } from './baukasten/abfolgeleiste';
import { FeldEingabe } from './baukasten/feld';
import { Dialog } from './baukasten/dialog';
import { FormularDialog } from './baukasten/formular';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, wirksameWerte } from './unterbau/abgleich';
import { darf, modell, ruf } from './unterbau/api';
import { Detailkarte } from './baukasten/detailkarte';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { euro0, euro, projektTitel, nachNummer, rund2 } from '../kern/werttext';
import { Zeichen } from './baukasten/zeichen';
import { projektdatenOeffnen } from './avakopf';
import { vomServer } from './unterbau/vomserver';
import { Knopfreihe } from './baukasten/knopfreihe';

export const h = (min: number) => (min ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h` : '–');
const STUFEN = STATUS.filter(([k]) => k !== 'abgelehnt');
/** „Weiter ›“ je Stufe (wie bisher) – setzt die nächste Stufe und trägt das Datum dazu ein, wenn es noch fehlt. */
const WEITER: Record<string, { titel: string; nach: string; datum?: string }> = {
  anfrage: { titel: 'Angebot erstellen ›', nach: 'angebot', datum: 'anfrage_datum' }, angebot: { titel: 'Auftrag erhalten ›', nach: 'beauftragt', datum: 'auftrag_datum' },
  beauftragt: { titel: 'Vertrag ›', nach: 'vertrag', datum: 'vertrag_datum' }, vertrag: { titel: 'Abrechnung ›', nach: 'abrechnung' }, abrechnung: { titel: 'Abgeschlossen ›', nach: 'abgeschlossen' },
};
const setzen = (z: Zeile, werte: Record<string, string | number | boolean | null>, titel: string) => ausfuehren({ objekt: 'honorar_auftrag', art: 'aendern', objektId: z.id, werte }, titel);

/** „Auftrag erhalten ›“ (wie bisher): gilt noch keine Version, gilt danach die neueste – Stufe und „gilt“ in einem Schritt. Sonst undefined. */
function weiterMitVersion(z: Zeile, x: { nach: string; datum?: string }): true | undefined {
  const vs = versionsGruppen(z);
  if (x.nach !== 'beauftragt' || !vs.length || vs.some((v) => v.gilt)) return undefined;
  ausfuehrenMehrere([{ objekt: 'honorar_auftrag', art: 'aendern', objektId: z.id, werte: { status: x.nach, ...(x.datum && !z.werte[x.datum] ? { [x.datum]: heuteIso() } : {}) } },
    ...vs[0]!.glieder.map((v) => ({ objekt: 'honorar_version', art: 'aendern' as const, objektId: v.id, werte: { gilt: true } }))], `Auftrag erhalten – „${vs[0]!.name}“ gilt`);
  return true;
}

/** Versionen je Auftrag oder je Projekt (wie bisher, je Projekt umstellbar; ohne Wahl je Auftrag). */
const projektWahl = (projekt: unknown) => lebende('honorar_projekt').find((x) => x.werte.projekt === projekt);
const versionenJe = (projekt: unknown): 'auftrag' | 'projekt' => (projektWahl(projekt)?.werte.versionen === 'projekt' ? 'projekt' : 'auftrag');
/** Eine Version, wie sie in der Liste steht: je Auftrag eine Zeile, je Projekt die Zeilen derselben Gruppe (eine je Auftrag). */
type VGruppe = { schluessel: string; name: string; datum: string; gilt: boolean; netto: number; glieder: Zeile[] };
function versionsGruppen(z: Zeile, je = versionenJe(z.werte.projekt)): VGruppe[] {
  const vs = lebende('honorar_version').filter((v) => (je === 'projekt' ? v.werte.projekt === z.werte.projekt && !!v.werte.gruppe : v.werte.auftrag === z.id && !v.werte.gruppe));
  const m = new Map<string, Zeile[]>();
  for (const v of vs) { const k = String(v.werte.gruppe || v.id); m.set(k, [...(m.get(k) ?? []), v]); }
  return [...m].map(([schluessel, g]) => ({ schluessel, name: String(g[0]!.werte.name ?? ''), datum: String(g[0]!.werte.datum ?? ''), gilt: g.every((v) => v.werte.gilt === true),
    netto: g.reduce((s, v) => s + zahl(v.werte.netto), 0), glieder: g }))
    .sort((a, b) => b.datum.localeCompare(a.datum) || b.name.localeCompare(a.name, 'de', { numeric: true }));
}

/** Gruppe der Karte je Stufe – die Angaben dieses Schritts (wie bisher je Stufe eine Karte) */
const SCHRITT_GRUPPE: Record<string, string> = { anfrage: 'Anfrage', angebot: 'Angebot', beauftragt: 'Auftrag', vertrag: 'Vertrag', abrechnung: 'Abrechnung' };
/** gezeigter Schritt je Auftrag – gilt, solange die Stufe dieselbe ist (sonst, auch nach Rückgängig, der aktuelle) */
const [gezeigt, setGezeigt] = createSignal<Record<string, { s: string; bei: string }>>({});
const tageBis = (iso: unknown) => (iso ? Math.round((new Date(`${String(iso)}T12:00:00`).getTime() - Date.now()) / 864e5) : null);

/** Oben in der Karte (wie bisher „Honorar in Schritten“): die Stufenleiste – ein Klick zeigt den Schritt, darunter steht nur dieser
 *  Schritt mit seinen Angaben und Knöpfen; „Weiter ›“ setzt die nächste Stufe, „Als aktuellen Schritt setzen“ einen anderen. */
/** Schritt Abrechnung (wie bisher): erbracht, Honorar netto, abgerechnet, offen (brutto) – darunter „＋ Abschlag“ und „Schlussrechnung“. */
function AbrechnungZahlen(p: { z: Zeile }) {
  const { zeiten, k } = honorarVon(() => p.z);
  const re = () => rechnungenVon(p.z.id).filter((r) => r.werte.status !== 'storniert' && r.werte.status !== 'entwurf');
  const abgerechnet = () => re().reduce((s, r) => s + zahl(r.werte.betrag), 0);
  const offen = () => re().filter((r) => r.werte.status !== 'bezahlt').reduce((s, r) => s + zahl(r.werte.betrag) * (1 + MWST / 100), 0);
  return (<>
    <dl class="ho-abr"><div><dt>erbracht</dt><dd>{euro0(k().erbracht)}</dd></div><div><dt>Honorar netto</dt><dd>{euro0(k().netto)}</dd></div>
      <div><dt>abgerechnet</dt><dd>{euro0(abgerechnet())}</dd></div><div><dt>offen (brutto)</dt><dd>{euro0(offen())}</dd></div></dl>
    <Show when={darf('honorar_rechnung', 'schreiben')}><div class="reihe">
      <button type="button" class="knopf klein" onClick={() => rechnungAnlegen(p.z, 'abschlag', zeiten()?.je ?? {})}>＋ Abschlag</button>
      <button type="button" class="knopf klein" onClick={() => rechnungAnlegen(p.z, 'schluss', zeiten()?.je ?? {})}>Schlussrechnung</button></div></Show>
  </>);
}
/** Der Schritt, der beim Auftrag gerade zu sehen ist: der gewählte, sonst der aktuelle (abgelehnt → Angebot). */
function gezeigterSchritt(z: Zeile): string {
  const st = String(z.werte.status || 'anfrage'), g = gezeigt()[z.id];
  return g && g.bei === st ? g.s : st === 'abgelehnt' ? 'angebot' : st;
}
function Stufen(p: { z: Zeile }) {
  const st = () => String(p.z.werte.status || 'anfrage'), cur = () => (st() === 'abgelehnt' ? 'angebot' : st());
  const zeig = () => gezeigterSchritt(p.z), i = () => STUFEN.findIndex(([k]) => k === zeig()), c = () => STUFEN.findIndex(([k]) => k === cur());
  const schreiben = () => darf('honorar_auftrag', 'schreiben');
  const w = () => (zeig() === cur() ? WEITER[st()] : undefined);
  const tag = () => (i() < c() ? 'erledigt' : i() === c() ? (st() === 'abgelehnt' ? 'abgelehnt' : 'aktuell') : i() === c() + 1 ? 'nächster Schritt' : 'später');
  const versionen = () => lebendeMit('honorar_version', 'auftrag', p.z.id), gilt = () => versionen().find((v) => v.werte.gilt === true);
  const bf = () => tageBis(p.z.werte.angebot_bindefrist);
  const gruppe = () => SCHRITT_GRUPPE[zeig()];
  const { k: rechnung } = honorarVon(() => p.z), erbracht = () => rechnung().erbracht;
  const wert = (f: string) => String(p.z.werte[f] ?? ''), d = (f: string) => datumText(wert(f));
  const optText = (f: string) => modell('honorar_auftrag').felder.find((x) => x.name === f)?.optionen?.find((o) => o.wert === wert(f))?.titel ?? '';
  // zweite Zeile im Pfeil-Kasten wie bisher (ohne Angabe: jetzt / als Nächstes / –)
  const unterzeile = (id: string): string => ({
    anfrage: [d('anfrage_datum'), wert('anfrage_von')].filter(Boolean).join(' · '),
    angebot: st() === 'abgelehnt' ? `abgelehnt${wert('abgelehnt_datum') ? ` ${d('abgelehnt_datum')}` : ''}` : wert('angebot_gesendet') ? `gesendet ${d('angebot_gesendet')}` : versionen().length ? `${versionen().length} Version${versionen().length === 1 ? '' : 'en'}` : '',
    beauftragt: wert('auftrag_datum') ? [d('auftrag_datum'), wert('auftrag_durch') ? optText('auftrag_durch') : ''].filter(Boolean).join(' · ') : '',
    vertrag: d('vertrag_datum'), abrechnung: erbracht() ? `erbracht ${euro0(erbracht())}` : '',
  } as Record<string, string>)[id] ?? '';
  return (
    <div class="ho-stufen">
      <Abfolgeleiste eingebettet pfeile schritte={STUFEN.map(([id, titel], n) => ({ id, titel, abgelehnt: id === 'angebot' && st() === 'abgelehnt',
        zeile: unterzeile(id) || (n < c() ? 'erledigt' : n === c() ? 'jetzt' : n === c() + 1 ? 'als Nächstes' : '–') }))} aktiv={cur()} hier={zeig()} onWahl={(id) => setGezeigt({ ...gezeigt(), [p.z.id]: { s: id, bei: st() } })} />
      <section class="ho-schritt" classList={{ jetzt: i() === c(), fertig: i() < c() }} aria-label={`Schritt ${STUFEN[i()]?.[1] ?? ''}`}>
        <h3>{STUFEN[i()]?.[1]} <span class="still-text klein-text">{tag()}</span>
          <Show when={schreiben() && zeig() !== cur()}> <button type="button" class="knopf klein still" title="Diesen Schritt als aktuellen Stand des Auftrags setzen"
            onClick={() => setzen(p.z, { status: zeig() }, `Stufe: ${STUFEN[i()]?.[1] ?? ''}`)}>Als aktuellen Schritt setzen</button></Show></h3>
        <Show when={zeig() === 'angebot'}>
          <p class="klein-text">Versionen: {versionen().length ? `${versionen().length}${gilt() ? ` · gilt: ${String(gilt()!.werte.name ?? '')}` : ''}` : 'noch keine'}
            <Show when={bf() != null && st() === 'angebot'}> · <span classList={{ 'warn-text': bf()! < 7 }}>{bf()! < 0 ? 'Bindefrist abgelaufen' : `noch ${bf()} Tag${bf() === 1 ? '' : 'e'} gebunden`}</span></Show></p>
        </Show>
        <Show when={zeig() === 'abrechnung'}><AbrechnungZahlen z={p.z} /></Show>
        <Show when={zeig() === 'beauftragt'}><p class="klein-text">beauftragte Version: {gilt() ? String(gilt()!.werte.name ?? '') : versionen().length ? 'keine als „gilt“ markiert' : 'der jetzige Stand'}</p></Show>
        <Show when={gruppe()} fallback={<p class="still-text">{zeig() === cur() ? 'Der Auftrag ist abgeschlossen.' : 'Nach der Schlussrechnung hier abschließen.'}</p>}>
          <Detailkarte modell={modell('honorar_auftrag')} zeile={p.z} ohneKopf ohneRahmen nurGruppen={[gruppe()!]} verborgen={['projekt']} />
        </Show>
        <Show when={schreiben()}><div class="reihe">
          <Show when={zeig() === 'angebot'}>
            <Show when={darf('honorar_version', 'schreiben')}><button type="button" class="knopf klein" title="Den jetzigen Stand als Version festhalten (z. B. „Angebot 2“)" onClick={() => neueVersion(p.z)}>Neue Version</button></Show>
            <button type="button" class="knopf klein" title="Honorarangebot als PDF – drucken, senden, ablegen" onClick={() => druckOeffnen('honorar.angebot', p.z.id)}>Angebot (PDF) …</button>
            <Show when={st() === 'angebot'}><button type="button" class="knopf klein" onClick={() => setzen(p.z, { status: 'abgelehnt', abgelehnt_datum: p.z.werte.abgelehnt_datum || heuteIso() }, 'Angebot abgelehnt')}>abgelehnt</button></Show>
            <Show when={st() === 'abgelehnt'}><span class="warn-text">abgelehnt{p.z.werte.abgelehnt_grund ? `: ${String(p.z.werte.abgelehnt_grund)}` : ''}</span><button type="button" class="knopf klein" onClick={() => setzen(p.z, { status: 'angebot' }, 'Wieder Angebot')}>wieder öffnen</button></Show>
          </Show>
          <Show when={zeig() === 'anfrage' && cur() === 'anfrage'}><button type="button" class="knopf klein" onClick={() => druckOeffnen('honorar.angebot', p.z.id)}>Angebot (PDF) …</button></Show>
          <Show when={['beauftragt', 'vertrag'].includes(zeig())}><button type="button" class="knopf klein" title="Aus dem Stand des Auftrags – in der Vorschau unterschreiben (Skizzieren → Unterschreiben)" onClick={() => druckOeffnen('honorar.vertrag', p.z.id)}>Vertrag (PDF) …</button></Show>
          <Show when={['beauftragt', 'vertrag'].includes(zeig()) && p.z.werte.vertrag_verbraucher === true && p.z.werte.vertrag_ort !== 'buero'}><button type="button" class="knopf klein" title="Verbraucher:in, Vertrag außerhalb der Geschäftsräume oder im Fernabsatz: Widerrufsrecht (§§ 312b, 312c, 356 BGB)" onClick={() => druckOeffnen('honorar.widerruf', p.z.id)}>Widerrufsbelehrung (PDF) …</button></Show>
          <Show when={w()}>{(x) => <button type="button" class="knopf klein haupt" onClick={() => { weiterMitVersion(p.z, x()) ?? setzen(p.z, { status: x().nach, ...(x().datum && !p.z.werte[x().datum!] ? { [x().datum!]: heuteIso() } : {}) }, x().titel.replace(' ›', '')); }}>{x().titel}</button>}</Show>
        </div></Show>
      </section>
    </div>
  );
}

/** Die Zeiten eines Projekts je Tätigkeit (Summen vom Server – die einzelnen Zeiten sieht jede:r nur für sich). */
export function zeitenVon(z: () => Zeile) {
  const [zeiten] = vomServer(() => ({ projekt: String(z().werte.projekt ?? ''), einheit: Number(z().werte.einheit) || 15, satz: Number(z().werte.satz_h) || 0 }),
    (q) => ruf<{ je: Record<string, Zeitsumme>; personen: { name: string; min: number }[] }>(`/api/honorar/zeiten?projekt=${q.projekt}&einheit=${q.einheit}&satz=${q.satz}`), { je: {}, personen: [] });
  return zeiten;
}
export const nkAufwandVon = (auftrag: string) => lebendeMit('honorar_nk', 'auftrag', auftrag).reduce((s, n) => s + zahl(n.werte.betrag), 0);
/** Die Rechnung eines Auftrags mit den Zeiten des Projekts und den Nebenkosten nach Aufwand – überall dieselbe (Angaben, Abrechnung, Handy). */
export function honorarVon(z: () => Zeile) {
  const zeiten = zeitenVon(z);
  const k = createMemo(() => rechne(auftragAus(z().werte), zeiten()?.je ?? {}, nkAufwandVon(z().id)));
  return { zeiten, k };
}
const rechnungenVon = (auftrag: string) => [...lebendeMit('honorar_rechnung', 'auftrag', auftrag)].sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')) || a.id.localeCompare(b.id));
const einstellung = () => sicht.honorar_einstellung?.[HONORAR_EINSTELLUNG_ID]?.werte ?? {};
/** Die Auftraggeber:in, wie sie gilt: der eigene Wert, sonst die Bauherr:in des Projekts (Feld erbt, wie bisher). */
export const auftraggeberVon = (au: Zeile | undefined): string => (au ? String(wirksameWerte(modell('honorar_auftrag'), au.werte).auftraggeber ?? '') : '');
/** E-Rechnung (XRechnung) einer gestellten Honorarrechnung – aus demselben Stand wie das PDF; fehlt etwas Vorgeschriebenes, sagt der Hinweis, was. */
function eRechnungLaden(r: Zeile): void {
  const au = sicht.honorar_auftrag?.[String(r.werte.auftrag ?? '')], b = sicht.buero?.[BUERO_ID]?.werte ?? {}, t = (x: unknown) => String(x ?? '').trim();
  const kId = t(r.werte.empfaenger) || auftraggeberVon(au), k = kId ? sicht.kontakt?.[kId]?.werte ?? {} : {};
  const pr = sicht.projekt?.[t(r.werte.projekt)]?.werte ?? {};
  const d = { nr: t(r.werte.nr), datum: t(r.werte.datum), art: t(r.werte.art) || 'abschlag', text: t(r.werte.text) || undefined, zahlungsziel: Number(einstellung().zahlungsziel) || 14,
    leistung: [t(au?.werte.name), projektTitel(pr, ' · ')].filter(Boolean).join(' · '), referenz: t(k.leitweg) || t(pr.nummer),
    verkaeufer: { name: t(b.name), strasse: t(b.strasse), plz: t(b.plz), ort: t(b.ort), email: t(b.email), telefon: t(b.telefon), steuer: t(b.steuernummer), iban: t(b.iban), bic: t(b.bic) || undefined, kontoinhaber: t(b.kontoinhaber) || undefined },
    kaeufer: { name: t(k.name), strasse: t(k.strasse), plz: t(k.plz), ort: t(k.ort), email: t(k.email) || undefined }, stand: standLesen(r.werte), auftragsdatum: t(au?.werte.auftrag_datum) || undefined };
  const f = fehlt(d);
  if (f.length || !d.stand) { hinweis(`Für die E-Rechnung fehlt: ${f.join(' · ')}`, { art: 'fehler' }); return; }
  herunterladen(xrechnung({ ...d, stand: d.stand }), `${d.nr.replace(/[^\p{L}\p{N} ._-]/gu, '-')} XRechnung.xml`, 'application/xml');
}

/** Die Berechnung einer Rechnung (§ 15): der Leistungsstand des Auftrags jetzt, abzüglich der gestellten und bezahlten Rechnungen davor. */
function standFuer(au: Zeile, r: { id?: string; werte: Record<string, unknown> }, zeiten: Record<string, Zeitsumme>): Stand {
  const a = auftragAus(au.werte), k = rechne(a, zeiten, nkAufwandVon(au.id));
  const vorher = rechnungenVon(au.id).filter((x) => x.id !== r.id && ['gestellt', 'bezahlt'].includes(String(x.werte.status)));
  // abgezogen werden die Zahlungen (Wunsch 17.12.2026, wie A494 A10); stornierte Rechnungen davor stehen mit „Storniert“ da
  const datum = String(r.werte.datum ?? '') || heuteIso();
  const storniert = rechnungenVon(au.id).filter((x) => x.id !== r.id && x.werte.status === 'storniert' && String(x.werte.datum ?? '') <= datum);
  const frueher = [...vorher, ...storniert].sort((x, y) => String(x.werte.datum ?? '').localeCompare(String(y.werte.datum ?? '')) || String(x.werte.nr ?? '').localeCompare(String(y.werte.nr ?? ''), 'de', { numeric: true }))
    .map((x) => { const g = gezahlt(x.werte); return { nr: String(x.werte.nr ?? ''), art: String(x.werte.art ?? 'abschlag'), datum: String(x.werte.datum ?? ''), betrag: zahl(x.werte.betrag),
      zahlung: g?.netto ?? null, zahlungBrutto: g?.brutto ?? null, ...(x.werte.status === 'storniert' ? { storniert: true } : {}) }; });
  const { F, R } = fremdVon(au.id), fremd = fremdZeilen(F, R, new Set([...vorher.map((x) => x.id), ...(r.id ? [r.id] : [])])).map(({ text, betrag }) => ({ text, betrag }));
  const e = einstellung(), satzVon = (art: string) => (art === 'inhaber' ? zahl(e.satz_inhaber) : art === 'mitarbeiter' ? zahl(e.satz) : 0);
  const zusatz = lebendeMit('honorar_zusatz', 'auftrag', au.id).filter((x) => !x.werte.datum || String(x.werte.datum) <= datum)
    .sort((x, y) => String(x.werte.datum ?? '').localeCompare(String(y.werte.datum ?? '')))
    .map((x) => { const art = String(x.werte.art || 'leistung'), menge = x.werte.menge == null ? 1 : zahl(x.werte.menge), ep = x.werte.ep == null ? satzVon(art) : zahl(x.werte.ep);
      return { text: String(x.werte.text ?? ''), menge, einheit: art === 'leistung' ? '' : 'Std.', ep, ohne: x.werte.ohne === true, betrag: rund2(menge * ep) }; });
  return { ...abrechnung(a, k, frueher, zahl(r.werte.anteil), fremd, zusatz), art: a.art, kosten: a.kosten, zone: a.zone, satz: a.satz, grund: k.grund, summeLph: k.summeLph, nk_art: a.nk_art, nk_p: a.nk_p, umbau_p: a.umbau, mwst_p: MWST,
    kosten_info: String(au.werte.kosten_info ?? '').trim(), ziel: Number(e.zahlungsziel) || 14 };
}
/** Fachplaner eines Auftrags und ihre Rechnungen (für die Weiterberechnung). */
function fremdVon(auftrag: string): { F: Fachplaner[]; R: FremdRechnung[] } {
  const F = lebendeMit('honorar_fremd', 'auftrag', auftrag).map((f) => ({ id: f.id, leistung: String(f.werte.leistung ?? ''),
    firma: String(sicht.kontakt?.[String(f.werte.kontakt ?? '')]?.werte.name ?? ''), beauftragt: String(f.werte.beauftragt || 'buero'), weiter: String(f.werte.weiter || 'zuschlag'),
    zuschlag_p: zahl(f.werte.zuschlag_p), auftrag_netto: f.werte.auftrag_netto == null ? null : zahl(f.werte.auftrag_netto) }));
  const ids = new Set(F.map((f) => f.id));
  const R = lebende('honorar_fremd_re').filter((r) => ids.has(String(r.werte.fremd))).sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')))
    .map((r) => ({ id: r.id, fremd: String(r.werte.fremd), nr: String(r.werte.nr ?? ''), datum: String(r.werte.datum ?? ''), netto: zahl(r.werte.netto), status: String(r.werte.status || 'eingang'), weiter: r.werte.weiter !== false, re: String(r.werte.re ?? '') }));
  return { F, R };
}
const betraege = (s: Stand) => ({ stand: JSON.stringify(s), betrag: s.betrag, mwst: s.mwst, brutto: s.brutto });

/** Abschlag bzw. Schlussrechnung anlegen (wie bisher): je Auftrag höchstens ein Entwurf, nach einer gestellten Schlussrechnung keine mehr. */
function rechnungAnlegen(au: Zeile, art: 'abschlag' | 'schluss', zeiten: Record<string, Zeitsumme>) {
  const l = rechnungenVon(au.id).filter((r) => r.werte.status !== 'storniert');
  if (l.some((r) => r.werte.status === 'entwurf')) { hinweis('Es gibt schon einen Entwurf – erst stellen oder löschen.', { art: 'fehler' }); return; }
  if (l.some((r) => r.werte.art === 'schluss')) { hinweis('Die Schlussrechnung ist gestellt – danach keine weitere Rechnung.', { art: 'fehler' }); return; }
  const n = naechsteLaufnummer(l.filter((r) => r.werte.art === 'abschlag').map((r) => r.werte.titel), 1), id = neueKennung();
  const werte = { projekt: au.werte.projekt as string, auftrag: au.id, art, titel: art === 'schluss' ? 'Schlussrechnung' : `${n}. Abschlagsrechnung`, status: 'entwurf', datum: heuteIso(),
    empfaenger: auftraggeberVon(au) || null, text: RE_TEXT.replace('{ziel}', String(einstellung().zahlungsziel || 14)), anteil: null, nr: '' };
  ausfuehren({ objekt: 'honorar_rechnung', art: 'anlegen', objektId: id, werte: { ...werte, ...betraege(standFuer(au, { id, werte }, zeiten)) } }, `${werte.titel} anlegen`);
  hinweis(`${werte.titel} als Entwurf angelegt – unter „Rechnungen“.`);
}

/** Fachplaner am Auftrag (wie bisher): je Fachplaner Auftrag, eingegangene Rechnungen, weiterberechnet und offen – Hinweis über dem Auftrag. */
function FachplanerAmAuftrag(p: { z: Zeile; mitNeu?: boolean }) {
  // wie bisher: Tabelle je Fachplaner:in – Auftrag, Rechnungen an uns, weiterberechnet, Zuschlag, offen, Stand; aufgeklappt die Angaben
  // zum Ändern und ihre Rechnungen (Karte der Rechnung per Klick)
  const l = () => { const { F, R } = fremdVon(p.z.id); return F.map((f) => {
    const rs = R.filter((r) => r.fremd === f.id), ein = rs.filter((r) => r.status !== 'abgelehnt').reduce((s, r) => s + r.netto, 0);
    const w = rs.map((r) => ({ r, w: weiterberechnen(f, r) })), weiter = w.filter((x) => x.r.re).reduce((s, x) => s + x.w.netto + x.w.zuschlag, 0), offen = w.filter((x) => !x.r.re).reduce((s, x) => s + x.w.netto + x.w.zuschlag, 0);
    const pruefen = rs.filter((r) => ['eingang', 'geprueft'].includes(r.status)).length;
    const stand = f.beauftragt === 'bauherr' ? 'nur Koordination' : pruefen ? `${pruefen} zu prüfen` : offen ? 'noch nicht weiterberechnet' : rs.length ? 'abgerechnet' : 'keine Rechnung';
    return { f, rs, ein, weiter, offen, stand, ueber: f.auftrag_netto != null && f.auftrag_netto > 0 && ein > f.auftrag_netto + 0.005 };
  }); };
  const [auf, setAuf] = createSignal<Set<string>>(new Set());
  const klapp = (id: string) => { const n = new Set(auf()); if (n.has(id)) n.delete(id); else n.add(id); setAuf(n); };
  const neu = () => { const id = neueKennung(); ausfuehren({ objekt: 'honorar_fremd', art: 'anlegen', objektId: id, werte: { auftrag: p.z.id, projekt: p.z.werte.projekt ?? null, leistung: 'Fachplanung', beauftragt: 'buero', weiter: 'zuschlag', zuschlag_p: zahl(einstellung().fremd_zuschlag) } }, 'Fachplaner:in');
    klapp(id); };   // bleibt im Auftrag (17.12.2026: vorher Sprung in die Ansicht „Fachplaner“ – man kam nicht zurück): die neue Zeile steht aufgeklappt zum Ausfüllen
  const summe = (k: 'ein' | 'weiter' | 'offen') => l().filter((x) => x.f.beauftragt !== 'bauherr').reduce((s, x) => s + x[k], 0);
  return <Show when={l().length || p.mitNeu}>
    <div class="reihe ho-re-kopf"><h4>Fachplaner:in & Fremdleistungen</h4><Show when={l().length}><span class="still-text klein-text">über uns: Auftrag {euro(l().filter((x) => x.f.beauftragt !== 'bauherr').reduce((s, x) => s + (x.f.auftrag_netto ?? 0), 0))} · eingegangen {euro(summe('ein'))} · weiterberechnet {euro(summe('weiter'))} · offen {euro(summe('offen'))}</span></Show></div>
    <Show when={l().length} fallback={<p class="still-text klein-text">Noch keine Fachplaner:innen. Tragwerk, TGA, Brandschutz, Vermessung … die über uns beauftragt sind, werden mit ihren Rechnungen hier geführt und in unserer Rechnung weiterberechnet.</p>}>
      <table class="ho-re-liste ho-fremd-liste"><thead><tr><th>Fachplaner:in</th><th>beauftragt</th><th class="zahl">Auftrag netto</th><th class="zahl">Rechnungen an uns</th><th class="zahl">weiterberechnet</th><th class="zahl">Zuschlag</th><th class="zahl">offen</th><th>Stand</th></tr></thead>
        <tbody><For each={l()}>{(x) => <>
          <tr class="ho-fremd-zeile" classList={{ auf: auf().has(x.f.id) }} onClick={() => klapp(x.f.id)}>
            <td><button type="button" class="knopf mini still" aria-expanded={auf().has(x.f.id)} aria-label={auf().has(x.f.id) ? 'Zuklappen' : 'Aufklappen'}>{auf().has(x.f.id) ? '▾' : '▸'}</button> <b>{x.f.leistung || 'Fachplanung'}</b><br /><small class="still-text">{x.f.firma || '– Firma fehlt –'}</small></td>
            <td>{x.f.beauftragt === 'bauherr' ? 'Bauherr:in direkt' : 'über uns'}</td>
            <Show when={x.f.beauftragt !== 'bauherr'} fallback={<td colSpan={5} class="still-text">von der Bauherr:in direkt beauftragt – keine Abrechnung über uns</td>}>
              <td class="zahl">{x.f.auftrag_netto != null ? euro(x.f.auftrag_netto) : '–'}</td><td class="zahl" classList={{ 'fehler-text': x.ueber }} title={x.ueber ? 'Mehr als der Auftrag' : undefined}>{euro(x.ein)}</td>
              <td class="zahl">{euro(x.weiter)}</td><td class="zahl">{x.f.weiter === 'zuschlag' ? `${String(x.f.zuschlag_p).replace('.', ',')} %` : x.f.weiter === 'durch' ? 'durchgereicht' : 'nicht'}</td><td class="zahl">{euro(x.offen)}</td>
            </Show>
            <td>{x.stand}</td></tr>
          <Show when={auf().has(x.f.id) && sicht.honorar_fremd?.[x.f.id]}>{(z) => <tr class="ho-fremd-auf"><td colSpan={8}>
            <Detailkarte modell={modell('honorar_fremd')} zeile={z()} ohneKopf ohneRahmen breit verborgen={['projekt', 'auftrag']} />
            {/* die Rechnungen dieser Fachplaner:in gleich hier (17.12.2026: vorher Sprung in die Ansicht „Fachplaner-Rechnungen“) – aufklappen zum Ausfüllen */}
            <Show when={x.rs.length}><ul class="ho-fremd-re"><For each={x.rs}>{(r) => <li><button type="button" class="verweis" aria-expanded={auf().has(r.id)} onClick={() => klapp(r.id)}>
              {auf().has(r.id) ? '▾' : '▸'} Rechnung {r.nr || '–'}{r.datum ? ` vom ${datumText(r.datum)}` : ''} · {euro(r.netto)} · {r.status}{r.re ? ' · weiterberechnet' : ''}</button>
              <Show when={auf().has(r.id) && sicht.honorar_fremd_re?.[r.id]}>{(rz) => <Detailkarte modell={modell('honorar_fremd_re')} zeile={rz()} ohneKopf ohneRahmen breit verborgen={['projekt', 'fremd']} />}</Show></li>}</For></ul></Show>
            <Show when={darf('honorar_fremd_re', 'schreiben')}><button type="button" class="knopf klein" onClick={() => { const id = neueKennung();
              ausfuehren({ objekt: 'honorar_fremd_re', art: 'anlegen', objektId: id, werte: { fremd: x.f.id, projekt: p.z.werte.projekt ?? null, status: 'eingang', weiter: true, datum: heuteIso() } }, 'Fachplaner-Rechnung'); klapp(id); }}>＋ Rechnung</button></Show>
          </td></tr>}</Show>
        </>}</For></tbody></table>
    </Show>
    <Show when={p.mitNeu && darf('honorar_fremd', 'schreiben')}><button type="button" class="knopf klein haupt" onClick={neu}>＋ Fachplaner:in</button></Show>
  </Show>;
}

const RE_STAND: Record<string, string> = { entwurf: 'Entwurf', gestellt: 'gestellt', bezahlt: 'bezahlt', storniert: 'storniert' };
/** Rechnungen am Auftrag: kurz je Rechnung, dazu „Abschlag anlegen“ und „Schlussrechnung“. */
function RechnungenAmAuftrag(p: { z: Zeile; zeiten: () => Record<string, Zeitsumme> }) {
  const l = () => rechnungenVon(p.z.id);
  return (
    <div class="ho-rechnungen">
      <div class="reihe ho-re-kopf"><h4>Rechnungen</h4><span class="still-text klein-text">{(() => { const g = l().filter((r) => r.werte.status !== 'storniert' && r.werte.status !== 'entwurf'), n = g.reduce((s, r) => s + zahl(r.werte.betrag), 0), b = g.filter((r) => r.werte.status === 'bezahlt').reduce((s, r) => s + zahl(r.werte.betrag), 0);
        return `abgerechnet ${euro(n)} netto · bezahlt ${euro(b * (1 + MWST / 100))} · offen ${euro((n - b) * (1 + MWST / 100))} brutto`; })()}</span></div>
      <Show when={l().length} fallback={<p class="still-text klein-text">Noch keine Rechnung.</p>}>
        <table class="ho-re-liste"><thead><tr><th>Rechnung</th><th>Datum</th><th class="zahl">netto</th><th class="zahl">brutto</th><th>Stand</th><th /></tr></thead>
          <tbody><For each={l()}>{(r) => <tr classList={{ 'still-text': r.werte.status === 'storniert' }}>
            <td><b>{String(r.werte.titel ?? '')}</b><br /><small class="still-text">Nr. {String(r.werte.nr || '–')}</small></td><td>{datumText(String(r.werte.datum ?? ''))}</td>
            <td class="zahl">{euro(zahl(r.werte.betrag))}</td><td class="zahl">{euro(zahl(r.werte.brutto))}</td>
            <td>{RE_STAND[String(r.werte.status ?? 'entwurf')] ?? String(r.werte.status ?? '')}{r.werte.status === 'bezahlt' && r.werte.bezahlt_am ? ` ${datumText(String(r.werte.bezahlt_am))}` : ''}</td>
            <td><RechnungKnoepfe r={r} /></td></tr>}</For></tbody></table>
      </Show>
      {/* wie bisher: Entwürfe gleich hier ausfüllen – Nummer, Datum, (Pauschal: erbracht %), Empfänger:in, Text */}
      <For each={l().filter((r) => r.werte.status === 'entwurf')}>{(r) => (
        <div class="ho-re-entwurf"><b>Entwurf: {String(r.werte.titel ?? '')}</b>
          <Detailkarte modell={modell('honorar_rechnung')} zeile={r} ohneKopf ohneRahmen breit nurFelder={['nr', 'datum', ...(p.z.werte.art === 'pauschal' ? ['anteil'] : []), 'empfaenger', 'text']} />
          <Show when={zahl(r.werte.betrag) < 0}><p class="warn-text klein-text">Die bisherigen Rechnungen übersteigen die erbrachte Leistung – der Betrag ist negativ (Gutschrift).</p></Show>
          <p class="still-text klein-text">Der Entwurf rechnet mit dem aktuellen Leistungsstand{p.z.werte.art === 'hoai' ? ' („erbracht %“ je Leistungsphase)' : ''}; beim Stellen wird er eingefroren.</p>
        </div>)}</For>
      <Show when={darf('honorar_rechnung', 'schreiben') && p.z.werte.status !== 'anfrage' && p.z.werte.status !== 'abgelehnt'}>
        <div class="reihe"><button type="button" class="knopf klein" onClick={() => rechnungAnlegen(p.z, 'abschlag', p.zeiten())}>Abschlag anlegen</button>
          <button type="button" class="knopf klein" onClick={() => rechnungAnlegen(p.z, 'schluss', p.zeiten())}>Schlussrechnung</button></div>
      </Show>
    </div>
  );
}

/** Die Rechnung rechts: Betrag und Stand, „Neu rechnen“ (Entwurf), „Stellen“, „Bezahlt“, „Stornieren“, PDF. */
/** Was man mit einer Rechnung tun kann (wie bisher): PDF; Entwurf → „Stellen“ (die Berechnung wird eingefroren); gestellt → „Bezahlt“,
 *  „zum Entwurf“ (nur die letzte), „Stornieren“; bezahlt → „nicht bezahlt“. Ein Baustein für die Karte und die Liste am Auftrag. */
function RechnungKnoepfe(p: { r: Zeile }) {
  const au = () => sicht.honorar_auftrag?.[String(p.r.werte.auftrag ?? '')];
  const zeiten = zeitenVon(() => au() ?? p.r);
  const st = () => String(p.r.werte.status ?? 'entwurf');
  const schreiben = () => darf('honorar_rechnung', 'schreiben');
  const neu = () => { const a = au(); return a ? standFuer(a, p.r, zeiten()?.je ?? {}) : null; };
  const auf = (werte: Record<string, string | number | boolean | null>, titel: string) => ausfuehren({ objekt: 'honorar_rechnung', art: 'aendern', objektId: p.r.id, werte }, titel);
  const letzte = () => { const l = rechnungenVon(String(p.r.werte.auftrag ?? '')).filter((x) => x.werte.status !== 'storniert'); return l[0]?.id === p.r.id; };
  const stellen = () => {
    const n = neu(); if (!n) return;
    const jahr = Number(String(p.r.werte.datum || heuteIso()).slice(0, 4));
    const muster = String(einstellung().re_muster || '{jahr}-{lfd:03}'), jeJahr = muster.includes('{jahr');   // ohne Jahr in der Nummer zählt sie über alle Jahre weiter
    const vergeben = Object.values(sicht.honorar_rechnung ?? {}).filter((x) => x.id !== p.r.id && x.werte.nr && (!jeJahr || String(x.werte.datum ?? '').startsWith(String(jahr)))).map((x) => String(x.werte.nr));
    // beim Stellen festhalten, welche Fachplaner-Rechnungen hier weiterberechnet sind (ein Schritt, ein Rückgängig)
    const a = au()!, { F, R } = fremdVon(a.id), neuFremd = fremdZeilen(F, R, new Set()).filter((x) => x.neu).map((x) => x.id);
    ausfuehrenMehrere([{ objekt: 'honorar_rechnung', art: 'aendern', objektId: p.r.id, werte: { status: 'gestellt', nr: String(p.r.werte.nr || naechsteReNummer(muster, jahr, vergeben)), datum: String(p.r.werte.datum || heuteIso()), ...betraege(n) } },
      ...neuFremd.map((id) => ({ objekt: 'honorar_fremd_re', art: 'aendern' as const, objektId: id, werte: { re: p.r.id } }))], `${String(p.r.werte.titel)} stellen`);
  };
  // Storno und „zum Entwurf“: die Fachplaner-Rechnungen sind wieder frei für die nächste Rechnung
  const frei = () => lebendeMit('honorar_fremd_re', 're', p.r.id).map((x) => ({ objekt: 'honorar_fremd_re', art: 'aendern' as const, objektId: x.id, werte: { re: null } }));
  const stornieren = () => ausfuehrenMehrere([{ objekt: 'honorar_rechnung', art: 'aendern', objektId: p.r.id, werte: { status: 'storniert' } }, ...frei()], 'Rechnung stornieren');
  return (
    <span class="reihe ho-re-knoepfe">
      <button type="button" class="knopf klein" onClick={() => druckOeffnen('honorar.rechnung', p.r.id)}>PDF …</button>
      <Show when={st() === 'gestellt' || st() === 'bezahlt'}><button type="button" class="knopf klein" title="E-Rechnung im Format XRechnung (XML) – für Auftraggeber:innen, die E-Rechnungen verlangen (öffentliche mit Leitweg-ID)" onClick={() => eRechnungLaden(p.r)}>E-Rechnung</button></Show>
      <Show when={schreiben() && st() === 'entwurf'}><button type="button" class="knopf klein haupt" title="Rechnung stellen: die Berechnung wird eingefroren" onClick={stellen}>Stellen</button></Show>
      <Show when={schreiben() && st() === 'gestellt'}><button type="button" class="knopf klein haupt" onClick={() => auf({ status: 'bezahlt', bezahlt_am: heuteIso(), bezahlt: zahl(p.r.werte.brutto) }, 'Rechnung bezahlt')}>Bezahlt</button>
        <Show when={letzte()}><button type="button" class="knopf klein" title="Nur bei der letzten Rechnung" onClick={() => ausfuehrenMehrere([{ objekt: 'honorar_rechnung', art: 'aendern', objektId: p.r.id, werte: { status: 'entwurf' } }, ...frei()], 'Rechnung zum Entwurf')}>zum Entwurf</button></Show></Show>
      <Show when={schreiben() && st() === 'bezahlt'}><button type="button" class="knopf klein" title="Zahlung zurücknehmen" onClick={() => auf({ status: 'gestellt', bezahlt_am: null, bezahlt: null }, 'Rechnung nicht bezahlt')}>nicht bezahlt</button></Show>
      <Show when={schreiben() && (st() === 'gestellt' || st() === 'bezahlt')}><button type="button" class="knopf klein" onClick={stornieren}>Stornieren</button></Show>
    </span>
  );
}
/** Die Rechnung rechts: Betrag und Stand, „Neu rechnen“ (Entwurf) und die Knöpfe. */
function RechnungKarte(p: { r: Zeile }) {
  const au = () => sicht.honorar_auftrag?.[String(p.r.werte.auftrag ?? '')];
  const zeiten = zeitenVon(() => au() ?? p.r);
  const s = () => standLesen(p.r.werte);
  const st = () => String(p.r.werte.status ?? 'entwurf');
  const neu = () => { const a = au(); return a ? standFuer(a, p.r, zeiten()?.je ?? {}) : null; };
  const veraltet = () => st() === 'entwurf' && !!neu() && JSON.stringify(neu()) !== JSON.stringify(s());
  const auf = (werte: Record<string, string | number | boolean | null>, titel: string) => ausfuehren({ objekt: 'honorar_rechnung', art: 'aendern', objektId: p.r.id, werte }, titel);
  return (
    <div class="ho-re">
      <Show when={s()}>{(x) => <dl class="ho-summen">
        <dt>Leistung kumuliert</dt><dd>{euro(x().kum)}</dd>
        <Show when={x().bisher}><dt>bisherige Rechnungen</dt><dd>− {euro(x().bisher)}</dd></Show>
        <dt class="ho-netto">Rechnungsbetrag netto</dt><dd class="ho-netto">{euro(x().betrag)}</dd>
        <dt>MwSt. {x().mwst_p} %</dt><dd>{euro(x().mwst)}</dd><dt>brutto</dt><dd>{euro(x().brutto)}</dd>
      </dl>}</Show>
      <Show when={!String(sicht.buero?.[BUERO_ID]?.werte.steuernummer ?? '').trim()}><p class="hinweis-kasten klein-text">Auf die Rechnung gehört die Steuernummer oder USt-IdNr. des Büros (§ 14 Abs. 4 UStG) – bitte unter Verwaltung → Büro eintragen.</p></Show>
      <Show when={veraltet()}><p class="hinweis-kasten klein-text">Der Leistungsstand des Auftrags hat sich geändert. <button type="button" class="knopf klein" onClick={() => { const n = neu(); if (n) auf(betraege(n), 'Rechnung neu rechnen'); }}>Neu rechnen</button></p></Show>
      <RechnungKnoepfe r={p.r} />
      <Show when={st() !== 'entwurf'}><p class="still-text klein-text">Gestellt – die Berechnung ist festgehalten. Ein Storno gibt den Betrag für die nächste Rechnung wieder frei.</p></Show>
    </div>
  );
}

/** Anrechenbare Kosten aus der gültigen Kostenermittlung (wie bisher): KG 300 + KG 400 nach § 33 Abs. 2. Sie folgen ihr, solange am Auftrag kein
 *  eigener Wert steht (leer oder mit Herkunft „aus der Kostenermittlung“) und noch keine Rechnung gestellt ist – nachgezogen, wenn der Auftrag
 *  gezeigt wird (wie bisher beim Öffnen). Danach: von Hand eingetragen = eigener Wert (↺ folgt wieder), gestellt = festgehalten. */
const nachgezogen = new Set<string>();   // je Auftrag und Betrag einmal – ein Rückgängig wird nicht gleich wieder überschrieben
function KostenAusBaukosten(p: { z: Zeile }) {
  const st = () => festerStand(String(p.z.werte.projekt ?? '')), name = () => String(kostenVersionen(String(p.z.werte.projekt ?? ''))[0]?.werte.name ?? '');
  const betrag = () => { const x = st(); return x ? anrechenbar(x.ergebnis.kg300, x.ergebnis.kg400) : 0; };
  const fest = () => lebendeMit('honorar_rechnung', 'auftrag', p.z.id).some((r) => r.werte.status === 'gestellt' || r.werte.status === 'bezahlt');
  const quelle = () => kostenQuelle(p.z.werte.kosten, p.z.herkunft?.kosten, fest());
  const folgt = () => quelle() === 'kosten';
  const anders = () => Math.abs(zahl(p.z.werte.kosten) - betrag()) > 0.5;
  const uebernehmen = (titel: string) => ausfuehren({ objekt: 'honorar_auftrag', art: 'aendern', objektId: p.z.id, herkunft: 'kosten',
    werte: { kosten: betrag(), kosten_info: `Kostenermittlung „${name()}“: KG 300 ${euro0(st()!.ergebnis.kg300)} + KG 400 ${euro0(st()!.ergebnis.kg400)} (§ 33 Abs. 2)` } }, titel);
  createEffect(() => {
    if (p.z.werte.art !== 'hoai' || !st() || !betrag() || !folgt() || !anders() || !darf('honorar_auftrag', 'schreiben')) return;
    const k = `${p.z.id}:${betrag()}`; if (nachgezogen.has(k)) return; nachgezogen.add(k);
    uebernehmen('Anrechenbare Kosten folgen der Kostenermittlung');
  });
  return <Show when={st() && betrag()}>
    <Show when={!fest()} fallback={<p class="klein-text still-text">festgehalten – Rechnung gestellt{anders() ? ` · die Kostenermittlung sagt jetzt ${euro0(betrag())}` : ''}</p>}>
      <Show when={!folgt() && darf('honorar_auftrag', 'schreiben')}>
        <p class="klein-text"><button type="button" class="knopf klein" title="Wieder der Kostenermittlung folgen – KG 300 voll, KG 400 bis 25 % voll, darüber zur Hälfte (§ 33 Abs. 2)"
          onClick={() => uebernehmen('Anrechenbare Kosten wieder aus der Kostenermittlung')}>↺ {euro0(betrag())} aus der Kostenermittlung</button>
          <span class="still-text"> – am Auftrag steht ein eigener Wert</span></p>
      </Show>
    </Show>
  </Show>;
}

/** Die Berechnung unter den Angaben: Leistungsphasen (beauftragt, Anteil, erbracht direkt änderbar – ein Schritt, ein Rückgängig). */
function Berechnung(p: { z: Zeile; teil?: 'phasen' | 'summe' }) {
  const a = createMemo(() => auftragAus(p.z.werte));
  const { zeiten, k } = honorarVon(() => p.z);
  const schreiben = () => darf('honorar_auftrag', 'schreiben');
  const phase = (key: string, werte: Partial<Phasen[string]>, titel: string) => {
    const l = phasenLesen(p.z.werte.lph); l[key] = { ...l[key]!, ...werte };
    setzen(p.z, { lph: JSON.stringify(l) }, titel);
  };
  const prozent = (v: string) => Math.max(0, Math.min(100, zahl(v)));
  return (
    <div class="ho-rechnung">
      <Show when={a().art === 'hoai' && p.teil !== 'summe'}>
        <KostenAusBaukosten z={p.z} />
        <p class="still-text klein-text">{k().spanne ? `Honorartafel § 35, Zone ${['I', 'II', 'III', 'IV', 'V'][a().zone - 1]}: ${euro(k().spanne![0])} bis ${euro(k().spanne![1])} · ${satzText(a().satz)} → Grundhonorar ${euro(k().grund)}` : 'Anrechenbare Kosten eintragen (25.000 € bis 25 Mio. €).'}</p>
        <table class="ho-phasen">
          <colgroup><col /><col class="ho-sp-p" /><col class="ho-sp-eur" /><col class="ho-sp-p" /><col class="ho-sp-eur" /></colgroup>
          <thead><tr><th>Leistungsphase</th><th class="zahl" title="Anteil laut Vertrag (Vorgabe § 34 Abs. 3)">%</th><th class="zahl">Honorar</th><th class="zahl" title="erbracht in % der Phase (für Abschläge)">erbr. %</th><th class="zahl" title="Aufwand laut Zeiterfassung">Aufwand</th></tr></thead>
          <tbody><For each={k().phasen}>{(ph) => (
            <tr classList={{ aus: !ph.an, ueber: !!ph.honorar && ph.istKosten > ph.honorar }}>
              <td><Haken text einzeilig gesperrt={!schreiben()} hinweis={`${ph.key.replace('lph', 'LPh ')} ${ph.name} – Vorgabe ${ph.vorgabe} %`} titel={<span>{ph.key.replace('lph', 'LPh ')} {ph.name}</span>} wert={ph.an} onWert={(an) => phase(ph.key, { an }, `${ph.name} ${an ? 'beauftragt' : 'nicht beauftragt'}`)} /></td>
              <td class="zahl"><input class="ho-zahl" value={String(ph.p).replace('.', ',')} disabled={!schreiben() || !ph.an} title={`Vorgabe ${ph.vorgabe} %`} aria-label={`Anteil ${ph.name}`}
                onChange={(e) => phase(ph.key, { p: prozent(e.currentTarget.value) }, `Anteil ${ph.name}`)} /></td>
              <td class="zahl">{ph.an ? euro0(ph.honorar) : '–'}</td>
              <td class="zahl"><input class="ho-zahl" value={String(ph.erbracht).replace('.', ',')} disabled={!schreiben() || !ph.an} aria-label={`erbracht ${ph.name}`} title={phasenLesen(p.z.werte.lph)[ph.key]?.notiz ?? ''}
                onChange={(e) => phase(ph.key, { erbracht: prozent(e.currentTarget.value) }, `Leistungsstand ${ph.name}`)} /></td>
              <td class="zahl" title={ph.istMin ? `${h(ph.istMin)} laut Zeiterfassung` : 'keine Zeiten'}>{ph.istKosten ? euro0(ph.istKosten) : ph.istMin ? h(ph.istMin) : '–'}</td>
            </tr>)}</For></tbody>
        </table>
      </Show>
      <Show when={p.teil !== 'phasen'}>
      <dl class="ho-summen">
        <dt>{a().art === 'hoai' ? `Leistungsphasen (${a().art === 'hoai' ? k().phasen.filter((x) => x.an).reduce((s, x) => s + x.p, 0).toLocaleString('de-DE') : ''} %)` : a().art === 'pauschal' ? 'Pauschalhonorar' : 'nach Aufwand (abgerechnete Zeiten)'}</dt><dd>{euro(k().summeLph)}</dd>
        <Show when={k().umbau}><dt>Umbauzuschlag {a().umbau.toLocaleString('de-DE')} %</dt><dd>{euro(k().umbau)}</dd></Show>
        <dt>Nebenkosten {a().nk_art === 'pauschal' ? `${a().nk_p.toLocaleString('de-DE')} %` : 'nach Aufwand'}</dt><dd>{euro(k().nk)}</dd>
        <dt class="ho-netto">Honorar netto</dt><dd class="ho-netto">{euro(k().netto)}</dd>
        <dt>MwSt. 19 %</dt><dd>{euro(k().mwst)}</dd>
        <dt>brutto</dt><dd>{euro(k().brutto)}</dd>
        <Show when={a().art === 'hoai' && k().erbracht}><dt>erbracht (für Abschläge)</dt><dd>{euro(k().erbracht)}</dd></Show>
        <dt>Zeiterfassung</dt><dd>{h(k().istMin)}{k().istKosten ? ` · ${euro(k().istKosten)}` : ''}</dd>
      </dl>
      {/* wie bisher: bei Nebenkosten nach Aufwand der Hinweis auf die erfasste Fahrzeit – eingetragen wird sie von Hand als Fahrt (Ansicht Nebenkosten) */}
      <Show when={a().nk_art === 'aufwand' && zeiten()?.je.fahrt?.min}>{(_) => { const f = zeiten()!.je.fahrt!;
        return <p class="still-text klein-text">Fahrzeit laut Zeiten: {h(f.min)}{f.kosten ? ` (${euro0(f.kosten)} zum Stundensatz)` : ''} – bei Bedarf als Fahrt bei den Nebenkosten eintragen.</p>; }}</Show>
      <Show when={zeiten()?.personen.length}><p class="still-text klein-text">Zeiten im Projekt: {zeiten()!.personen.map((x) => `${x.name} ${h(x.min)}`).join(' · ')}</p></Show>
      <Show when={k().warnungen.length}><ul class="ho-warnungen"><For each={k().warnungen}>{(w) => <li>{w}</li>}</For></ul></Show>
      </Show>
      <Show when={!p.teil}>
        <VersionenAmAuftrag z={p.z} netto={() => k().netto} />
        <FachplanerAmAuftrag z={p.z} />
        <RechnungenAmAuftrag z={p.z} zeiten={() => zeiten()?.je ?? {}} />
      </Show>
    </div>
  );
}

/** Versionen des Angebots (wie bisher): je Auftrag oder je Projekt (umstellbar, die anderen bleiben erhalten). „Jetzigen Stand speichern“
 *  (Name vorgeschlagen „Angebot n“) – je Projekt mit allen Aufträgen des Projekts; eine gilt (die beauftragte – bei „Auftrag erhalten“ die
 *  neueste, wenn keine markiert ist), PDF je Version (je Projekt der Teil dieses Auftrags), „Laden“ sichert vorher den jetzigen Stand als
 *  Version und holt dann die gewählte zurück. Alles Befehle – Rückgängig wie überall. */
/** Eine Version anlegen (Befehle): je Auftrag oder – je Projekt – mit allen Aufträgen des Projekts in einer Gruppe. */
function versionAnlegen(z: Zeile, n: string, nettoHier?: () => number) {
  const je = versionenJe(z.werte.projekt), gruppe = je === 'projekt' ? neueKennung() : null;
  const auftraege = je === 'projekt' ? lebendeMit('honorar_auftrag', 'projekt', z.werte.projekt) : [z];
  const netto = (a: Zeile) => (a.id === z.id && nettoHier ? nettoHier() : rechne(auftragAus(a.werte), {}, nkAufwandVon(a.id)).netto);
  return auftraege.map((a) => ({ objekt: 'honorar_version', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: a.werte.projekt ?? null, auftrag: a.id, name: n, datum: heuteIso(), gilt: false,
    netto: rund2(netto(a)), stand: JSON.stringify({ ...Object.fromEntries(VERSION_FELDER.map((f) => [f, a.werte[f] ?? null])), name: a.werte.name ?? null }), auftraggeber: a.werte.auftraggeber ?? null, gruppe } }));
}
/** „Neue Version“ im Schritt Angebot (wie bisher): der jetzige Stand als „Angebot n“. */
function neueVersion(z: Zeile) { const n = naechsterName('Angebot', versionsGruppen(z).map((v) => v.name)); ausfuehrenMehrere(versionAnlegen(z, n), `Version „${n}“ gespeichert`); }
function VersionenAmAuftrag(p: { z: Zeile; netto: () => number }) {
  const je = () => versionenJe(p.z.werte.projekt);
  const liste = () => versionsGruppen(p.z, je());
  const andere = () => versionsGruppen(p.z, je() === 'projekt' ? 'auftrag' : 'projekt').length;
  const [name, setName] = createSignal('');
  const vorschlag = () => naechsterName('Angebot', liste().map((v) => v.name));
  const neu = (n: string) => versionAnlegen(p.z, n, p.netto);
  const speichern = () => { const n = name().trim() || vorschlag(); ausfuehrenMehrere(neu(n), `Version „${n}“ gespeichert`); setName(''); };
  const setzeAlle = (v: VGruppe, werte: Record<string, string | boolean>) => v.glieder.map((x) => ({ objekt: 'honorar_version', art: 'aendern' as const, objektId: x.id, werte }));
  const gilt = (v: VGruppe, an: boolean) => ausfuehrenMehrere([...liste().filter((x) => an && x.schluessel !== v.schluessel).flatMap((x) => x.glieder.filter((g) => g.werte.gilt)
    .map((g) => ({ objekt: 'honorar_version', art: 'aendern' as const, objektId: g.id, werte: { gilt: false } }))), ...setzeAlle(v, { gilt: an })], an ? `„${v.name}“ gilt` : 'gilt nicht mehr');
  // Laden: je Auftrag der Version die Felder von damals; einen inzwischen gelöschten Auftrag legt es neu an (wie bisher)
  const laden = (v: VGruppe) => { const da = new Set(lebende('honorar_auftrag').map((a) => a.id));
    ausfuehrenMehrere([...neu(`vor dem Laden von „${v.name}“`), ...v.glieder.map((g) => { const s = versionsStand(g.werte), werte = Object.fromEntries(VERSION_FELDER.map((f) => [f, (s[f] ?? null) as never]));
      const a = String(g.werte.auftrag ?? '');
      return da.has(a) ? { objekt: 'honorar_auftrag', art: 'aendern' as const, objektId: a, werte }
        : { objekt: 'honorar_auftrag', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...werte, projekt: g.werte.projekt ?? null, name: String(s.name ?? 'Auftrag'), status: 'angebot', datum: heuteIso() } }; })], `„${v.name}“ geladen`); };
  const umstellen = (w: string) => { const z = projektWahl(p.z.werte.projekt);
    ausfuehren(z ? { objekt: 'honorar_projekt', art: 'aendern', objektId: z.id, werte: { versionen: w } } : { objekt: 'honorar_projekt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.z.werte.projekt ?? null, versionen: w } },
      w === 'projekt' ? 'Versionen je Projekt' : 'Versionen je Auftrag'); };
  const schreiben = () => darf('honorar_version', 'schreiben');
  const meins = (v: VGruppe) => v.glieder.find((g) => g.werte.auftrag === p.z.id);
  return (
    <section class="ho-versionen">
      <div class="reihe"><h4>Versionen</h4>
        <FeldEingabe knoepfeKlein ohneBeschriftung gesperrt={!darf('honorar_projekt', 'schreiben')} feld={{ name: 'versionen', titel: 'Versionen', art: 'auswahl', alsKnoepfe: true, optionen: [{ wert: 'auftrag', titel: 'je Auftrag' }, { wert: 'projekt', titel: 'je Projekt' }] }}
          wert={je()} onWert={(w) => { if (w && w !== je()) umstellen(String(w)); }} /></div>
      <Show when={andere()}><p class="still-text klein-text">{andere()} {andere() === 1 ? 'Version' : 'Versionen'} {je() === 'projekt' ? 'je Auftrag' : 'je Projekt'} – erscheinen wieder, wenn du zurückstellst.</p></Show>
      <Show when={liste().length} fallback={<p class="still-text klein-text">Noch keine Version. „Jetzigen Stand speichern“ hält die Berechnung fest{je() === 'projekt' ? ' – mit allen Aufträgen des Projekts' : ''} – z. B. „Angebot 1“, dann weiterrechnen und „Angebot 2“ speichern.</p>}>
        <table class="ho-vl"><tbody><For each={liste()}>{(v) => (
          <tr classList={{ gilt: v.gilt }}>
            <td><input class="ho-vname" value={v.name} disabled={!schreiben()} aria-label="Name der Version"
              onChange={(e) => { const n = e.currentTarget.value.trim(); if (n && n !== v.name) ausfuehrenMehrere(setzeAlle(v, { name: n }), 'Version umbenannt'); }} /></td>
            <td class="still-text klein-text">{datumText(v.datum)}</td>
            <td class="zahl">{euro(v.netto)}<Show when={je() === 'projekt'}><span class="still-text klein-text"> · {v.glieder.length} {v.glieder.length === 1 ? 'Auftrag' : 'Aufträge'}</span></Show></td>
            <td class="ho-va">
              <button type="button" class="knopf klein" classList={{ haupt: v.gilt }} aria-pressed={v.gilt} disabled={!schreiben()} title={v.gilt ? 'gilt nicht mehr' : 'Diese Version gilt (z. B. beauftragt)'} onClick={() => gilt(v, !v.gilt)}>{v.gilt ? '✓ gilt' : 'gilt'}</button>
              <button type="button" class="knopf klein" disabled={!meins(v)} title={meins(v) ? 'Angebot dieses Auftrags aus der Version' : 'Diesen Auftrag gab es in der Version noch nicht'} onClick={() => druckOeffnen('honorar.angebot_version', meins(v)!.id)}>PDF</button>
              <button type="button" class="knopf klein" disabled={!schreiben()} title="Diesen Stand zurückholen – der jetzige wird vorher als Version gesichert" onClick={() => laden(v)}>Laden</button>
              <button type="button" class="knopf klein gefahr" disabled={!schreiben()} title="Version löschen" aria-label="Version löschen" onClick={() => ausfuehrenMehrere(v.glieder.map((g) => ({ objekt: 'honorar_version', art: 'loeschen' as const, objektId: g.id })), `Version „${v.name}“ gelöscht`)}>Löschen</button>
            </td>
          </tr>)}</For></tbody></table>
      </Show>
      <Show when={schreiben()}><div class="reihe"><input class="ho-vname" placeholder={vorschlag()} value={name()} aria-label="Name der neuen Version" onInput={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') speichern(); }} />
        <button type="button" class="knopf klein" onClick={speichern}>＋ Jetzigen Stand speichern</button></div></Show>
    </section>
  );
}

const ueberschlagRechnung = (z: Zeile) => { const a = auftragAus({ ...z.werte, art: 'hoai', nk_art: 'pauschal' }); return { a, k: rechne(a) }; };
/** Am Handy (Wunsch 09.12.2026): das Ergebnis steht oben in der Karte, direkt über den Eingaben – unten folgt wie bisher die ganze Rechnung. */
function UeberschlagErgebnis(p: { z: Zeile }) {
  const k = createMemo(() => ueberschlagRechnung(p.z).k);
  return <div class="ho-ergebnis" aria-live="polite"><span>Honorar netto <strong>{euro(k().netto)}</strong></span><span class="still-text">brutto {euro(k().brutto)}</span></div>;
}
/** Überschlag (wie bisher): dieselbe Rechnung wie ein Auftrag nach HOAI; „In ein Projekt übernehmen“ macht daraus einen Auftrag im Stand Angebot. */
function Ueberschlag(p: { z: Zeile }) {
  const r = createMemo(() => ueberschlagRechnung(p.z)), a = () => r().a, k = () => r().k;
  const projekte = () => lebende('projekt').filter((x) => x.werte.status !== 'archiviert').sort(nachNummer);
  const uebernehmen = (projekt: string) => {
    const id = neueKennung(), w = p.z.werte;
    ausfuehrenMehrere([{ objekt: 'honorar_auftrag', art: 'anlegen', objektId: id, werte: { projekt, name: String(w.wofuer ?? 'Auftrag'), status: 'angebot', art: 'hoai', datum: heuteIso(), kosten: a().kosten, zone: String(a().zone), satz: a().satz, umbau: a().umbau,
      nk_art: 'pauschal', nk_p: a().nk_p, einheit: 15, lph: JSON.stringify(a().lph), kosten_info: 'aus dem Überschlag', notiz: String(w.notiz ?? '') } },
      { objekt: 'honorar_ueberschlag', art: 'loeschen', objektId: p.z.id }], 'Überschlag in ein Projekt übernehmen');
    hinweis('Als Auftrag (Angebot) im Projekt angelegt – unter Aufträge.');
  };
  return (
    <div class="ho-rechnung">
      <p class="still-text klein-text">{k().spanne ? `Honorartafel § 35: ${euro(k().spanne![0])} bis ${euro(k().spanne![1])} · ${satzText(a().satz)} → Grundhonorar ${euro(k().grund)}` : 'Anrechenbare Kosten eintragen (25.000 € bis 25 Mio. €).'}</p>
      <dl class="ho-summen">
        <dt>Leistungsphasen ({k().phasen.filter((x) => x.an).reduce((s, x) => s + x.p, 0).toLocaleString('de-DE')} %)</dt><dd>{euro(k().summeLph)}</dd>
        <Show when={k().umbau}><dt>Umbauzuschlag</dt><dd>{euro(k().umbau)}</dd></Show>
        <dt>Nebenkosten {a().nk_p.toLocaleString('de-DE')} %</dt><dd>{euro(k().nk)}</dd>
        <dt class="ho-netto">Honorar netto</dt><dd class="ho-netto">{euro(k().netto)}</dd><dt>brutto</dt><dd>{euro(k().brutto)}</dd>
      </dl>
      {/* wie bisher „＋ Neue Akquise daraus“: eine Akquise mit dem Namen des Überschlags, der Überschlag hängt daran (sichtbar in der App Akquise) */}
      <Show when={!p.z.werte.akquise && darf('akquise', 'schreiben') && darf('honorar_ueberschlag', 'schreiben')}>
        <p><button type="button" class="knopf klein" onClick={() => { const id = neueKennung(), n = String(p.z.werte.wofuer || 'Neue Akquise');
          ausfuehrenMehrere([{ objekt: 'akquise', art: 'anlegen', objektId: id, werte: { name: n, stand: 'anfrage', archiviert: false } },
            { objekt: 'honorar_ueberschlag', art: 'aendern', objektId: p.z.id, werte: { akquise: id } }], `Akquise „${n}“ aus dem Überschlag`);
          hinweis(`Akquise „${n}“ angelegt – der Überschlag hängt daran (App Akquise).`); }}>＋ Neue Akquise daraus</button></p>
      </Show>
      <Show when={darf('honorar_auftrag', 'schreiben') && projekte().length}>
        <FeldEingabe feld={{ name: 'projekt', titel: 'In ein Projekt übernehmen', art: 'auswahl', alsListe: true, optionen: projekte().map((x) => ({ wert: x.id, titel: projektTitel(x.werte) })) }} platzhalter="Projekt wählen …" wert={null} onWert={(v0) => { const v = String(v0); if (v) uebernehmen(v); }} />
      </Show>
    </div>
  );
}

/** Was der Auftrag in jeder Karte bringt (auch abgedockt, im eigenen Fenster): die Berechnung. */
/** Kennwort der PDFs im Projektordner (wie bisher in den Einstellungen): Verträge und Rechnungen, die abgelegt werden, sind damit
 *  verschlüsselt (AES-256) und lassen sich auch ohne Bauportal öffnen – nur mit dem Kennwort. Es wird nie wieder angezeigt. */
function PdfKennwort(p: { objekt: string }) {
  const [lage, { refetch, fehler }] = vomServer(() => p.objekt, (o) => ruf<{ gesetzt: boolean }>(`/api/druck/kennwort?objekt=${o}`), { gesetzt: false });
  const [offen, setOffen] = createSignal<'setzen' | 'entfernen' | null>(null);
  const schreiben = () => darf(p.objekt, 'schreiben');
  const entfernen = async () => { try { await ruf('/api/druck/kennwort', { objekt: p.objekt, entfernen: true }); hinweis('Kennwort entfernt – was ab jetzt abgelegt wird, ist ohne Kennwort lesbar.'); } catch (e) { fehlerMelden(e); } setOffen(null); refetch(); };
  return (
    <fieldset class="ho-kennwort">
      <legend>Kennwort der PDFs im Projektordner</legend>
      <p class="still-text klein-text">Verträge und Rechnungen, die im Projektordner abgelegt werden, sind damit verschlüsselt (AES-256). Sie lassen sich auch ohne Bauportal öffnen – nur mit diesem Kennwort. Das Kennwort wird nie wieder angezeigt – bitte gut aufbewahren. Es gilt für alles, was ab jetzt abgelegt wird.</p>
      <div class="reihe"><span classList={{ 'feld-fehler': !!fehler() }}>{lage() === undefined ? '…' : fehler() ? `Nicht abzufragen: ${fehler()}` : lage()!.gesetzt ? '●●●●●●●● gesetzt' : 'kein Kennwort – PDFs offen'}</span>
        <Show when={schreiben()}><button type="button" class="knopf klein" onClick={() => setOffen('setzen')}>{lage()?.gesetzt ? 'Ändern …' : 'Kennwort setzen …'}</button>
          <Show when={lage()?.gesetzt}><button type="button" class="knopf klein" onClick={() => setOffen('entfernen')}>Entfernen …</button></Show></Show></div>
      <Show when={offen() === 'setzen'}>
        <FormularDialog titel="Kennwort der PDFs" onZu={() => setOffen(null)} knopf="Speichern" pfad="/api/druck/kennwort" fest={{ objekt: p.objekt }} felder={[{ name: 'kennwort', titel: 'Kennwort (mindestens 8 Zeichen)', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setOffen(null); hinweis('Kennwort gespeichert – neue PDFs im Projektordner sind verschlüsselt.'); void refetch(); }} />
      </Show>
      <Show when={offen() === 'entfernen'}>
        <Dialog titel="Kennwort entfernen" onAbbrechen={() => setOffen(null)} knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={() => void entfernen()}>Entfernen</button></>}>
          <p>Was ab jetzt im Projektordner abgelegt wird, ist dann ohne Kennwort lesbar. Schon abgelegte PDFs behalten ihr Kennwort.</p>
        </Dialog>
      </Show>
    </fieldset>
  );
}

// Auftrag auch im Fenster (z. B. ohne Projekt aus der Übersicht) mit den Stufen
export const HONORAR_KARTE: Record<string, Anpassung> = { honorar_einstellung: { kartenZusatz: () => <PdfKennwort objekt="honorar_einstellung" /> }, honorar_auftrag: { kartenOben: (z) => <Stufen z={z} />, kartenZusatz: (z) => <Berechnung z={z} />, fensterGroesse: { breite: 980, hoehe: 1400 } }, honorar_rechnung: { kartenZusatz: (r) => <RechnungKarte r={r} /> },
  honorar_ueberschlag: { kartenZusatz: (z) => <Ueberschlag z={z} />, kartenOben: (z) => (handy() ? <UeberschlagErgebnis z={z} /> : undefined) } };

export const HONORAR_MITTE: Record<string, Anpassung> = {
  'honorar.ueberschlag': { neuVorgabe: () => ({ zone: '3', satz: 0, umbau: 0, nk_p: 5, datum: heuteIso(), lph: JSON.stringify(Object.fromEntries(LPH.map(([k, , p]) => [k, { an: true, p, erbracht: 0 }]))) }) },
  'honorar.fachplaner': { neuVorgabe: () => ({ beauftragt: 'buero', weiter: 'zuschlag', zuschlag_p: zahl(einstellung().fremd_zuschlag) }) },
  'honorar.fremdrechnungen': { neuVorgabe: () => ({ status: 'eingang', weiter: true, datum: heuteIso() }) },
  'honorar.rechnungen': { ohneNeu: true, detailsHinweis: 'Eine Rechnung anklicken. Neue Rechnungen legst du am Auftrag an („Abschlag anlegen“, „Schlussrechnung“).' },
  // Übersicht: dieselbe Karte wie unter „Aufträge“ (Stufen, Angebot als PDF), neu ohne Projekt möglich
  'honorar.uebersicht': { mitte: (m) => <HonorarUebersicht {...m} />, ohneDetails: true,   // ein Klick öffnet den Auftrag unter „Aufträge“ (wie bisher groß in der Mitte)
    kartenOben: (z) => <Stufen z={z} />, kartenReiter: (z) => [{ titel: 'Angebot (PDF)', inhalt: () => <DruckBlatt ausdruck="honorar.angebot" objekt={z.id} /> }],
    // Entscheidung 17.12.2026: Menüleiste wie unter „Aufträge“; neu angelegt wird hier ohne Projekt – so heißt der Knopf auch
    neuTitel: 'Anfrage ohne Projekt', neuVorgabe: (v, schon) => HONORAR_MITTE['honorar.auftraege']!.neuVorgabe!(v, schon) },
  'honorar.auftraege': {
    // wie bisher (15.12.2026): der Auftrag groß in der Mitte, links die Aufträge nach Stufe, rechts das PDF – zeichnet sich bei jeder Änderung neu
    mitte: (m) => <HonorarAuftraegeMitte {...m} />, links: (m) => <HonorarAuftraegeLinks {...m} />,
    // wie bisher (16.12.2026): oben „Honorar · n Aufträge“, darunter gleich der Auftrag mit seinen Stufen – die Bereiche erst danach
    linksTitel: (m) => { const n = m.alle().length; return `Honorar · ${n} ${n === 1 ? 'Eintrag' : 'Anfragen & Aufträge'}`; }, linksZuerst: true, neuTitel: 'Anfrage',
    detailsTitel: 'PDF', details: (z, heftzwecke) => (   // im Kartenrahmen wie alle Details – sonst bestimmte die Vorschau die Breite selbst und pendelte (16.12.2026)
      <Kartenrahmen label="PDF" titel="PDF" heftzwecke={heftzwecke()} ohneInhaltRand>
        <Show when={honorarPdf(z)} keyed>{(a) => <DruckBlatt ausdruck={a} objekt={z.id} />}</Show>
      </Kartenrahmen>), rechtsBreite: 440,
    // neu wie bisher: Stufe Anfrage, heute, nach HOAI mit allen Leistungsphasen, Zone III, Nebenkosten 5 %
    neuVorgabe: () => ({ status: 'anfrage', datum: heuteIso(), art: 'hoai', zone: '3', satz: 0, nk_art: 'pauschal', nk_p: 5, einheit: 15, lph: JSON.stringify(Object.fromEntries(LPH.map(([k, , p]) => [k, { an: true, p, erbracht: 0 }]))) }),
  },
};

// ---------- Aufträge wie im bisherigen Bauportal (15.12.2026): der gewählte Auftrag groß in der Mitte, links die Aufträge nach Stufe, rechts das PDF ----------
/** Der Auftrag in der Mitte: Stufen mit dem Schritt, darunter die Abschnitte in der Reihenfolge wie bisher. */
function AuftragMitte(p: { z: Zeile }) {
  const m = modell('honorar_auftrag');
  const { zeiten, k: rechnung } = honorarVon(() => p.z), netto = () => rechnung().netto;
  // wie bisher: je gezeigtem Schritt nur, was dorthin gehört (Anfrage: Grunddaten · Angebot: + Versionen, Berechnung, Summe ·
  // Auftrag: Grunddaten, Versionen, Summe · Vertrag: nur der Schritt · Abrechnung: Rechnungen, Berechnung, Fachplaner, Summe · Abgeschlossen: Rechnungen, Summe)
  const sch = () => gezeigterSchritt(p.z), ist = (...l: string[]) => l.includes(sch());
  return (
    <div class="ho-mitte">
      <Stufen z={p.z} />
      <Show when={ist('abrechnung', 'abgeschlossen')}><section class="ho-block"><RechnungenAmAuftrag z={p.z} zeiten={() => zeiten()?.je ?? {}} /></section></Show>
      <Show when={ist('anfrage', 'angebot', 'beauftragt')}><section class="ho-block"><Detailkarte modell={m} zeile={p.z} ohneKopf ohneRahmen breit nurFelder={['name', 'projekt', 'auftraggeber', 'datum', 'art']} />
        {/* wie bisher „✎ Projektdaten“ am Auftrag (Wunsch 17.12.2026): Bauherr:in, Baustelle, Beteiligte, ohne die App zu wechseln – dieselben wie in der AVA */}
        <Show when={p.z.werte.projekt && darf('projekt', 'schreiben')}><p class="klein-text"><button type="button" class="knopf klein" title="Projektdaten: Bauherr:in, Baustelle, Beteiligte, Termine – gelten für alle Apps des Projekts"
          onClick={() => projektdatenOeffnen(String(p.z.werte.projekt))}><Zeichen name="bearbeiten" groesse={14} /> Projektdaten</button></p></Show></section></Show>
      <Show when={ist('angebot', 'beauftragt')}><section class="ho-block"><VersionenAmAuftrag z={p.z} netto={netto} /></section></Show>
      <Show when={ist('angebot', 'abrechnung')}>
        <section class="ho-block"><h3>{p.z.werte.art === 'hoai' ? 'Grundlagen (HOAI 2021, Gebäude)' : 'Grundlagen'}</h3>
          <Detailkarte modell={m} zeile={p.z} ohneKopf ohneRahmen breit nurGruppen={['Grundlagen']} />
          <Berechnung z={p.z} teil="phasen" /></section>
      </Show>
      <Show when={ist('abrechnung')}><section class="ho-block"><FachplanerAmAuftrag z={p.z} mitNeu /></section></Show>
      <Show when={!ist('anfrage', 'vertrag')}>
        <section class="ho-block"><h3>Summe</h3><Berechnung z={p.z} teil="summe" /></section>
        <section class="ho-block"><h3>Text im Angebot</h3><Detailkarte modell={m} zeile={p.z} ohneKopf ohneRahmen breit nurFelder={['notiz']} /></section>
      </Show>
      {/* umbenennen und löschen in jeder Stufe (16.12.2026) – die Bezeichnung steht sonst nur in Anfrage, Angebot und Auftrag */}
      <section class="ho-block ho-fuss">
        <Show when={!ist('anfrage', 'angebot', 'beauftragt')}><Detailkarte modell={m} zeile={p.z} ohneKopf ohneRahmen breit nurFelder={['name']} /></Show>
        <Show when={darf('honorar_auftrag', 'loeschen')}><div class="karte-fuss"><button type="button" class="knopf gefahr" onClick={() => loesche(m, p.z)}>{artTitelVon(m, p.z.werte)} löschen</button></div></Show>
      </section>
    </div>
  );
}
/** „Später“ beim Hinweis auf abgelegte Überschläge – bis zum nächsten Laden (wie bisher). */
const [ueSpaeter, setUeSpaeter] = createSignal(false);
export function HonorarAuftraegeMitte(mp: Mitte): JSX.Element {
  const id = () => mp.gewaehlt() ?? mp.zeilen()[0]?.id ?? null;
  const z = () => { const i = id(); return i ? sicht.honorar_auftrag?.[i] : undefined; };
  createEffect(() => { if (!mp.gewaehlt() && mp.zeilen()[0]) mp.onWahl(mp.zeilen()[0]!.id); });
  createEffect(() => mp.setReihe(mp.zeilen().map((x) => x.id)));
  const ue = () => lebende('honorar_ueberschlag').length;
  return <>
    <Show when={ue() && !ueSpaeter()}><div class="hinweis-kasten ho-ue-hinweis"><b>💼 {ue()} abgelegte{ue() === 1 ? 'r' : ''} Überschl{ue() === 1 ? 'ag' : 'äge'}</b> – daraus ein Honorarangebot machen?
      <span class="reihe"><button type="button" class="knopf klein haupt" onClick={() => appOeffnen('honorar', 'ueberschlag')}>Ansehen …</button><button type="button" class="knopf klein" onClick={() => setUeSpaeter(true)}>Später</button></span></div></Show>
    <Show when={z()} keyed fallback={<div class="leer-hinweis"><h3>Hier gibt es noch keine Anfrage und keinen Auftrag</h3><p class="still-text">Neu anlegen – nach HOAI, nach Aufwand oder pauschal: „Anfrage“ oben.</p></div>}>{(a) => <AuftragMitte z={a} />}</Show>
  </>;
}
/** Links (Wunsch 17.12.2026): alle Aufträge des Projekts untereinander, egal in welcher Stufe – der gewählte markiert; die Stufen stehen nur
 *  einmal, in der Abfolge-Leiste der Mitte (vorher wie im alten Bauportal: der gewählte oben mit eigener Stufenliste, die anderen nach Stufe gruppiert). */
export function HonorarAuftraegeLinks(mp: Mitte): JSX.Element {
  const ueberschlaege = () => lebende('honorar_ueberschlag').length;
  return (
    <nav class="ho-links" aria-label="Aufträge">
      <For each={mp.zeilen()}>{(z) => <LinksAuftrag z={z} gewaehlt={mp.gewaehlt() === z.id} onWahl={() => mp.onWahl(z.id)} />}</For>
      <Show when={ueberschlaege()}><button type="button" class="verweis ho-links-ue" onClick={() => appOeffnen('honorar', 'ueberschlag')}>💼 Abgelegte Überschläge ({ueberschlaege()})</button></Show>
    </nav>
  );
}
/** Ein Auftrag in der Liste links: Bezeichnung, darunter Stufe und Projekt, rechts der kurze Hinweis der Stufe – oder „!“, wenn der Aufwand laut
 *  Zeiten über dem Honorar liegt (die Warnungen beim Darüberfahren). */
function LinksAuftrag(p: { z: Zeile; gewaehlt: boolean; onWahl: () => void }): JSX.Element {
  const { k } = honorarVon(() => p.z);
  const h = () => honorarKurz(p.z.werte, heuteIso(), lebendeMit('honorar_version', 'auftrag', p.z.id).length);
  const warn = () => k().warnungen;
  const stufe = () => STATUS.find(([s]) => s === String(p.z.werte.status || 'anfrage'))?.[1] ?? '';
  return <button type="button" class="ho-links-auftrag" classList={{ gewaehlt: p.gewaehlt }} aria-current={p.gewaehlt ? 'true' : undefined} onClick={() => p.onWahl()}>
    <span class="ho-links-zeile">{String(p.z.werte.name ?? '').trim() || 'ohne Bezeichnung'}<Show when={warn().length || h().kurz}>
      <b class="ho-links-hinweis" classList={{ gefahr: !!warn().length }} title={warn().length ? warn().join('\n') : h().lang}>{warn().length ? '!' : h().kurz}</b></Show></span>
    <small class="still-text">{stufe()} · {projektKurz(p.z.werte.projekt)}</small></button>;
}
const projektKurz = (id: unknown) => { const p = id ? sicht.projekt?.[String(id)] : undefined; return p ? String(p.werte.nummer || String(p.werte.name ?? '').split(' ')[0]) : 'ohne Projekt'; };
/** Rechts das PDF wie bisher: bis zum Auftrag das Angebot, danach der Vertrag. */
export const honorarPdf = (z: Zeile) => (['beauftragt', 'vertrag'].includes(String(z.werte.status)) ? 'honorar.vertrag' : 'honorar.angebot');

// ---------- Übersicht über alle Projekte (Entscheidung 15.12.2026, Variante B) ----------
const UEBERSICHT: ObjektModell = { name: 'honorar_uebersicht', titel: 'Auftrag', titelMehrzahl: 'Aufträge', anzeigeFeld: 'name', rechte: { lesen: [], schreiben: [], loeschen: [] }, felder: [
  { name: 'stufe', titel: 'Stufe', art: 'text', inListe: true, breite: 120 },
  { name: 'projektname', titel: 'Projekt', art: 'text', inListe: true, breite: 240 },
  { name: 'name', titel: 'Auftrag', art: 'text', inListe: true, breite: 260 },
  { name: 'auftraggeber', titel: 'Auftraggeber:in', art: 'text', inListe: true, breite: 200 },
  { name: 'hinweis', titel: 'Hinweis', art: 'text', inListe: true, breite: 200 },
  { name: 'netto', titel: 'Honorar netto in €', art: 'zahl', inListe: true, breite: 130 },
  { name: 'datum', titel: 'seit', art: 'datum', inListe: true, breite: 110 },
] };
const OFFEN_STUFEN = new Set(['anfrage', 'angebot', 'beauftragt', 'vertrag', 'abrechnung']);
/** Alle Aufträge aller Projekte nach Stufen (wie bisher links in der Liste): oben die Stufen als Filter mit Zahl, darunter die Tabelle.
 *  Ein Klick zeigt den Auftrag rechts (mit den Stufen), ein Doppelklick öffnet ihn in seinem Projekt – ohne Projekt im Fenster. */
export function HonorarUebersicht(m: Mitte): JSX.Element {
  const [stufe, setStufe] = createSignal<string>('offen');
  const zeilen = createMemo((): Zeile[] => m.alle().map((z) => {
    const w = z.werte, hi = honorarHinweis(w, heuteIso()), pr = w.projekt ? sicht.projekt?.[String(w.projekt)] : undefined;
    return { ...z, werte: { stufe: STATUS.find(([k]) => k === w.status)?.[1] ?? String(w.status ?? ''), projektname: pr ? projektTitel(pr.werte) : '– ohne Projekt –', name: w.name,
      auftraggeber: auftraggeberVon(z) ? verweisname('kontakt', auftraggeberVon(z)) : '', hinweis: hi.text, netto: rechne(auftragAus(w)).netto || null, datum: w.anfrage_datum || w.datum || null, status: w.status ?? null } } as Zeile;
  }));
  const passt = (z: Zeile, s: string) => (s === 'offen' ? OFFEN_STUFEN.has(String(z.werte.status)) : s === 'alle' || z.werte.status === s);
  const wahl: [string, string][] = [['offen', 'Offen'], ...STATUS, ['alle', 'Alle']];
  const oeffnen = (z: Zeile) => { const w = sicht.honorar_auftrag?.[z.id]?.werte; if (w?.projekt) springeZu('honorar_auftrag', z.id, { projekt: String(w.projekt), modul: 'honorar', ansicht: 'auftraege' }); else alsFensterOeffnen(modell('honorar_auftrag'), z.id); };
  return (
    <div class="ho-uebersicht">
      <Knopfreihe klein titel="Stufe" optionen={wahl.filter(([k]) => k === 'offen' || k === 'alle' || zeilen().some((z) => passt(z, k))).map(([k, t]) => ({ wert: k, titel: `${t} ${zeilen().filter((z) => passt(z, k)).length}` }))}
        wert={stufe()} onWert={setStufe} />
      <Tabelle modell={UEBERSICHT} zeilen={zeilen().filter((z) => passt(z, stufe()))} gewaehlt={m.gewaehlt()} onWahl={(id) => { m.onWahl(id); const z = id ? sicht.honorar_auftrag?.[id] : undefined; if (z) oeffnen(z); }} onDoppelklick={oeffnen}
        leer={zeilen().length ? 'Nichts in dieser Stufe.' : 'Noch keine Honoraraufträge – „Neu“ legt eine Anfrage an, auch ohne Projekt.'} />
    </div>
  );
}
