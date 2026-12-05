// „Alles offen“ in der Oberfläche (wie bisher, eine Liste, zwei Orte): in Post & Vorgänge die ganze Liste, nach Zeit gegliedert,
// mit Auswahl oben, Haken und „+ Neue Aufgabe“; die Startseite zeigt die nächsten Punkte daraus (startkacheln.tsx).
// Gerechnet wird in module/post/offen.ts – hier nur, woher die Einträge kommen und wie sie aussehen.
import { erledigen as todoErledigen, erledigte, herkunftLesen, teilen, uebernehmen as todoUebernehmen, zuruecklegen } from '../module/post/todo';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import { planStandLesen } from '../module/dateien/planname';
import type { Werte } from '../kern/modell';
import type { Zeile } from '../kern/befehl';
import { For, Show, createEffect, createMemo, createSignal, type JSX } from 'solid-js';
import { verzeichnisDrucken } from './druck';
import { allesOffen, nachZeit, naechste, passtFilter, OFFEN_FILTER, OFFEN_WORT, type OffenPunkt } from '../module/post/offen';
import { laufendAm } from '../module/bautagebuch/soll';
import { wikiStand } from '../module/wiki/wiki';
import { anwenden, regelnFuer, spaeterBis, wertVon, ZUTUN_REGELN } from '../module/post/zutun';
import { zeigeMenue } from './baukasten/kontextmenue';
import { Zeichen } from './baukasten/zeichen';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht, verweisname } from './unterbau/abgleich';
import { vorschlag } from '../module/post/eingang';
import { anhangText } from '../module/verwaltung/versand';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { projektId, setProjektId, waehleVersion } from './projekt';
import { planDerVersion, planVersionen } from './plandaten';
import { appOeffnen, springeZu } from './sprung';
import { nachzureichen } from './bauantrag';
import { inEigenemFenster, Detailkarte } from './baukasten/detailkarte';
import { karteOeffnen } from './kartendialog';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Griff } from './baukasten/rahmen';
import { xlsxSchreiben } from '../kern/xlsx';
import { herunterladen } from './baukasten/herunterladen';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import type { Mitte } from './baukasten/anpassung';
import { holen, merken } from './unterbau/speicher';
import { setNeuWahlOffen, vorgangAnlegen } from './post';
import { festerStand } from './baukosten';
import { lvZahlen } from './avadaten';
import { datumKurz as kurz, heuteIso as heute, datumPlus, datumText } from '../kern/datum';
import { POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';


/** Die Zu-tun-Regeln, wie sie für mich gelten (Büro, dann meine Abweichungen). */
export const meineRegeln = () => regelnFuer(lebende('zutun_regel'), lebende('zutun_eigen').filter((x) => x.werte.benutzer === ich().id));

/** Alle offenen Punkte, die ich sehen darf – nach den Zu-tun-Regeln, ohne Zurückgestelltes; auf Wunsch nur eines Projekts.
 *  Verzug, Leistungen und laufende Firmen kommen aus den gültigen Bauzeitenplänen. „roh“: so, als wären alle Regeln an und nichts
 *  zurückgestellt – für den Zähler je Regel (Meldungen). */
// Offene Urlaubsanträge (für wer Urlaub entscheidet) kommen vom Server – Anträge anderer stehen nicht im eigenen Abgleich; höchstens jede Minute neu
const [urlaubListe, setUrlaubListe] = createSignal<NonNullable<Parameters<typeof allesOffen>[0]['urlaubOffen']>>([]);
let urlaubGeholt = 0;
function urlaubOffen() {
  if (Date.now() - urlaubGeholt > 60000) {
    urlaubGeholt = Date.now();
    void ruf<{ antraege: { id: string; name: string; von: string; bis: string; art: string; tage: number; vertretung: string; rueckzug: boolean; status: string }[] }>('/api/zeiten/antraege')
      .then((r) => setUrlaubListe(r.antraege.filter((a) => a.status === 'offen' || a.rueckzug)), () => undefined);
  }
  return urlaubListe();
}
export function offenePunkte(projekt?: string | null, roh = false): OffenPunkt[] {
  const im = <T extends { werte: Record<string, unknown> }>(l: T[]) => (projekt ? l.filter((z) => z.werte.projekt === projekt) : l);
  const rg = meineRegeln(), an = (k: string) => roh || rg[k]?.an !== false;
  const projekte = projekt ? [projekt] : [...new Set(lebende('version').filter((v) => v.werte.bereich === 'bauzeitenplan' && v.werte.gueltig).map((v) => String(v.werte.projekt)))];
  const plaene = darf('vorgang', 'lesen') && (an('terminruege') || an('verzug') || an('vergabe') || an('firma') || an('tagesbericht')) ? projekte.flatMap((pr) => {
    const v = planVersionen(pr).find((x) => x.werte.gueltig);
    return v ? [{ projekt: pr, plan: planDerVersion(v.id) }] : [];
  }) : [];
  const laufend = plaene.flatMap(({ projekt: pr, plan }) => laufendAm(plan, heute()).map((l) => ({ projekt: pr, firma: l.firma, leistung: l.name, id: l.id, verzug: l.verzug, ende: l.ende, ist: l.ist, gewerk: l.gewerk })));
  const leistungen = plaene.flatMap(({ projekt: pr, plan }) => plan.reihe.flatMap((v) => {
    const t = plan.erg.termine.get(v.id);
    return t && !t.gruppe && t.anfang ? [{ projekt: pr, id: v.id, name: String(v.werte.name ?? ''), gewerk: String(v.werte.gewerk ?? ''), firma: String(v.werte.firma ?? ''), anfang: String(t.anfang) }] : [];
  }));
  const wert = (k: string) => (an(k) ? wertVon(rg, k) : undefined);
  // Budget: je Projekt Aufträge + beauftragte Nachträge (wie die Kostenkontrolle) gegen den festgehaltenen Stand der Kostenermittlung
  const budget = an('budget') && darf('lv', 'lesen') && darf('kostenermittlung', 'lesen') ? [...new Set(im(lebende('lv')).filter((l) => !l.werte.archiviert).map((l) => String(l.werte.projekt)))].flatMap((pr) => {
    const k = festerStand(pr);
    if (!k) return [];
    const auftraege = lebende('lv').filter((l) => l.werte.projekt === pr && !l.werte.archiviert).reduce((s, l) => { const z = lvZahlen(l.id); return s + (z.auftrag ? z.stand.aktuell : 0); }, 0);
    return auftraege ? [{ projekt: pr, id: k.id, auftraege, budget: k.ergebnis.kg300 + k.ergebnis.kg400 }] : [];
  }) : [];
  // Pläne nicht versendet: Stand der letzten Einlesung je Projekt gegen die Planversandliste
  const plaeneOffen = an('planversand') && darf('planversand', 'lesen') ? im(lebende('plan_projekt')).map((s) => ({ projekt: String(s.werte.projekt), id: s.id, plaene: planStandLesen(s.werte.plaene),
    versendet: new Set(lebende('planversand').filter((v) => v.werte.projekt === s.werte.projekt).flatMap((v) => String(v.werte.dateien ?? '').split('\n').filter(Boolean))) })) : [];
  const meine = new Set(lebende('projekt_mitglied').filter((m) => m.werte.benutzer === ich().id).map((m) => String(m.werte.projekt)));
  const mitMitgliedern = new Set(lebende('projekt_mitglied').map((m) => String(m.werte.projekt)));
  const punkte = allesOffen({ budget, plaene: plaeneOffen, werte: { planTage: wertVon(rg, 'planversand'), budgetToleranz: wertVon(rg, 'budget'), verzugAb: wertVon(rg, 'terminruege'), vergabeWochen: wert('vergabe'), firmaTage: wert('firma'), berichtTage: wert('tagesbericht') },
    ich: { id: ich().id, email: String(sicht.benutzer?.[ich().id]?.werte.email ?? '') }, heute: heute(),
    aufgaben: im(lebende('aufgabe')), eintraege: im(lebende('bericht_eintrag')), berichte: sicht.tagesbericht ?? {}, vorgaenge: im(lebende('postvorgang')),
    nachrichten: im(lebende('nachricht')), verzug: laufend, laufend, leistungen, name: verweisname,
    rechnungen: darf('rechnung', 'schreiben') ? im(lebende('rechnung')) : [], nachtraege: darf('nachtrag', 'schreiben') ? im(lebende('nachtrag')) : [],
    angebote: darf('angebot', 'lesen') ? im(lebende('angebot')) : [], lvs: darf('lv', 'lesen') ? im(lebende('lv')) : [],
    nachreichen: darf('bauvorlage', 'lesen') ? nachzureichen(projekt) : [],
    akquisen: darf('akquise', 'lesen') ? lebende('akquise') : [],
    personalFristen: darf('personal_frist', 'lesen') ? lebende('personal_frist') : [],
    personen: darf('personal_person', 'lesen') ? lebende('personal_person') : [],
    urlaubOffen: darf('zeit_person', 'schreiben') ? urlaubOffen() : [],
    eigeneAntraege: lebende('zeit_antrag').filter((a) => a.werte.benutzer === ich().id),
    honorar: darf('honorar_auftrag', 'lesen') ? im(lebende('honorar_auftrag')) : [],
    honorarRechnungen: darf('honorar_rechnung', 'lesen') ? im(lebende('honorar_rechnung')).map((z) => ({ z, ziel: Number(sicht.honorar_einstellung?.[HONORAR_EINSTELLUNG_ID]?.werte.zahlungsziel) || 14 })) : [],
    mails: im(lebende('eingang').filter((x) => x.werte.benutzer === ich().id)), mailTage: Number(sicht.benutzer?.[ich().id]?.werte.eingang_tage) || 1,
    vordrucke: projekt || !darf('vordruck', 'schreiben') ? [] : lebende('vordruck').filter((v) => ['neu', 'geaendert', 'entfallen'].includes(String(v.werte.abgleich ?? ''))).map((v) => ({ id: v.id, titel: `${v.werte.nr ? `Anlage ${String(v.werte.nr)} ` : ''}${String(v.werte.titel ?? '')}`.trim(), abgleich: String(v.werte.abgleich) })),
    wiki: projekt || !darf('wiki_pruefung', 'schreiben') ? [] : lebende('wiki_eintrag').filter((w) => !wikiStand(w, lebende('wiki_pruefung')).geprueft).map((w) => ({ id: w.id, titel: String(w.werte.titel ?? '') })) });
  if (roh) return punkte;
  return anwenden(punkte, rg, { ich: ich().id, heute: heute(), meine: (pr) => meine.has(pr) || !mitMitgliedern.has(pr), zustand: lebende('zutun_zustand').filter((x) => x.werte.benutzer === ich().id) });
}

/** Eine Zu-tun-Regel nur für mich abweichend einstellen (Mein Konto → Meldungen, „Diese Art nicht mehr zeigen“). */
export function eigeneRegelSetzen(key: string, werte: Werte, text = 'Zu-tun-Regel für mich'): void {
  const e = lebende('zutun_eigen').find((x) => x.werte.benutzer === ich().id && x.werte.regel === key);
  if (e) ausfuehren({ objekt: 'zutun_eigen', art: 'aendern', objektId: e.id, werte }, text);
  else ausfuehren({ objekt: 'zutun_eigen', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, regel: key, ...werte } }, text);
}
/** Wie viele Hinweise jede Regel gerade für mich erzeugt – so, als wäre sie an (Zähler unter Meldungen). */
export function jeRegel(): Record<string, number> {
  const n: Record<string, number> = {};
  for (const x of offenePunkte(null, true)) if (x.regel) n[x.regel] = (n[x.regel] ?? 0) + 1;
  return n;
}
/** Ein Klick: diese Art Hinweis für mich aus (wie bisher „nur für mich“) – Rückgängig wie überall, wieder an unter Mein Konto → Meldungen. */
export function artAus(x: OffenPunkt): void {
  const r = ZUTUN_REGELN.find((y) => y.key === x.regel);
  if (!r) return;
  eigeneRegelSetzen(r.key, { an: false }, `Nicht mehr zeigen: ${r.titel}`);
  setOffenWahl(null);
  hinweis(`„${r.titel}“ ist für dich aus – wieder an unter Mein Konto → Meldungen.`);
}
/** Kontextmenü eines Punkts: öffnen, später, ausblenden, diese Art nicht mehr zeigen. */
function punktMenue(e: MouseEvent, x: OffenPunkt): void {
  e.preventDefault();
  const hinweisPunkt = !!x.regel && darf('zutun_zustand', 'schreiben');
  zeigeMenue(e, [{ titel: 'Öffnen', tun: () => punktOeffnen(x) },
    ...(hinweisPunkt ? [{ titel: 'Später: morgen', tun: () => zurueckstellen(x, { bis: spaeterBis(heute(), 'morgen') }) },
      { titel: 'Später: nächsten Montag', tun: () => zurueckstellen(x, { bis: spaeterBis(heute(), 'montag') }) },
      { titel: 'Später: in einer Woche', tun: () => zurueckstellen(x, { bis: spaeterBis(heute(), 'woche') }) },
      { titel: 'Ausblenden', tun: () => zurueckstellen(x, { aus: true }) },
      { titel: `Diese Art nicht mehr zeigen`, tun: () => artAus(x) }] : []),
    ...(kalenderZiel(x) ? [{ titel: 'In meinen Kalender (Einladung per Mail)', tun: () => inMeinenKalender(kalenderZiel(x)!, x.titel, x.projekt) }] : [])]);
}

/** Wie bisher „Als Termin in meinen Kalender“: Aufgaben mit Fälligkeit und Mängel/Weisungen mit Frist – die Einladung (termin.ics)
 *  kommt per Mail über die zentrale Versandstelle; Outlook & Co. zeigen sie als Termin zum Annehmen. */
const kalenderZiel = (x: OffenPunkt): { objekt: string; id: string } | null =>
  x.faellig && x.haken && (x.haken.objekt === 'aufgabe' || x.haken.objekt === 'bericht_eintrag') && !x.haken.werte ? { objekt: x.haken.objekt, id: x.haken.id } : null;
/** Knöpfe an der Karte (Aufgabe: Fälligkeit, Mangel/Weisung: Frist), wie bisher: „+1 Woche“, „+2 Wo.“ (vom Datum aus, ein vergangenes
 *  ab heute) und „In meinen Kalender“ – solange offen. */
export const FristKnoepfe = (p: { objekt: string; z: Zeile; datum: string }) => {
  const wert = () => String(p.z.werte[p.datum] ?? '');
  const plus = (tage: number) => { const ab = wert() && wert() > heute() ? wert() : heute(), d = new Date(`${ab}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + tage);
    ausfuehren({ objekt: p.objekt, art: 'aendern', objektId: p.z.id, werte: { [p.datum]: d.toISOString().slice(0, 10) } }, `${modell(p.objekt).felder.find((f) => f.name === p.datum)?.titel ?? 'Frist'} + ${tage / 7} ${tage === 7 ? 'Woche' : 'Wochen'}`); };
  return <Show when={p.z.werte.erledigt !== true && darf(p.objekt, 'schreiben')}>
    <div class="reihe">
      <button type="button" class="knopf klein" onClick={() => plus(7)}>+1 Woche</button>
      <button type="button" class="knopf klein" onClick={() => plus(14)}>+2 Wo.</button>
      <Show when={wert()}><button type="button" class="knopf klein" title="Als Termin in meinen Kalender (Einladung per E-Mail)"
        onClick={() => inMeinenKalender({ objekt: p.objekt, id: p.z.id }, String(p.z.werte.titel ?? p.z.werte.text ?? '').split('\n')[0]!, String(p.z.werte.projekt ?? '') || null)}>📅 In meinen Kalender</button></Show>
    </div>
  </Show>;
};
export function inMeinenKalender(z: { objekt: string; id: string }, titel: string, projekt?: string | null): void {
  const an = String(sicht.benutzer?.[ich().id]?.werte.email ?? '');
  if (!an.includes('@')) { hinweis('In deinem Konto fehlt die E-Mail-Adresse (Verwaltung → Benutzer).', { art: 'fehler' }); return; }
  ausfuehren({ objekt: 'nachricht', art: 'anlegen', objektId: neueKennung(), werte: { an, betreff: `Termin: ${titel.slice(0, 120)}`,
    text: 'Im Anhang der Termin für deinen Kalender – öffnen und annehmen.', art: 'mitteilung', stand: 'wartet', projekt: projekt || null,
    quelle: `${z.objekt}|${z.id}`, anhaenge: anhangText({ art: 'termin', objekt: z.objekt, id: z.id }) } }, 'In meinen Kalender');
  hinweis('Die Einladung für deinen Kalender geht per Mail hinaus.');
}

/** Später zeigen oder ausblenden (je Person, wie bisher) – nur Hinweise nach einer Zu-tun-Regel, eigene Aufgaben erledigt man. */
export function zurueckstellen(x: OffenPunkt, w: { bis?: string; aus?: boolean }): void {
  const da = lebende('zutun_zustand').find((z) => z.werte.benutzer === ich().id && z.werte.key === x.key);
  const werte = { bis: w.bis ?? null, aus: w.aus === true };
  if (da) ausfuehren({ objekt: 'zutun_zustand', art: 'aendern', objektId: da.id, werte }, w.aus ? `Ausgeblendet: ${x.titel}` : `Später: ${x.titel}`);
  else ausfuehren({ objekt: 'zutun_zustand', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, key: x.key, titel: x.titel.slice(0, 200), ...werte } }, w.aus ? `Ausgeblendet: ${x.titel}` : `Später: ${x.titel}`);
  setOffenWahl(null);
  hinweis(w.aus ? 'Ausgeblendet – unter Mein Konto → Zu tun wieder zeigen.' : `Zurückgestellt bis ${datumText(w.bis!)}.`);
}

/** Vorschlag zu einer Mail (wie bisher): antworten in zwei Tagen, Termin einen Tag vorher, Behinderung, Mangel – sonst nichts. */
function mailVorschlag(id: string) {
  const m = sicht.eingang?.[id]?.werte;
  return m ? vorschlag({ betreff: String(m.betreff ?? ''), vorschau: String(m.vorschau ?? ''), von: String(m.von ?? ''), vonName: String(m.von_name ?? ''), zeit: String(m.zeit ?? '') }, String(m.art ?? 'Nachricht')) : null;
}
/** Aus der Mail eine Aufgabe für mich mit Frist; die Mail steht dann nicht mehr extra in der Liste (wie bei der Prüfpflicht). */
function mailAufgabe(x: OffenPunkt, v: { titel: string; faellig: string; notiz: string }) {
  const id = neueKennung();
  ausfuehrenMehrere([{ objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: v.titel, faellig: v.faellig, notiz: v.notiz, von: ich().id, personen: ich().id, projekt: x.projekt || null } },
    { objekt: 'eingang', art: 'aendern', objektId: x.ziel.id, werte: { aufgabe: id } }], `Aufgabe aus der Mail: ${v.titel}`);
  setOffenWahl(null);
  hinweis(`Aufgabe angelegt – fällig am ${datumText(v.faellig)}.`);
}

/** Ein Punkt öffnen: dorthin, wo er herkommt. */
export function punktOeffnen(x: OffenPunkt): void {
  const projekt = x.projekt || null;
  if (x.ziel.objekt === 'aufgabe') springeZu('aufgabe', x.ziel.id, { modul: 'post', ansicht: 'offen' });
  else if (x.ziel.objekt === 'bericht_eintrag') springeZu('bericht_eintrag', x.ziel.id, { projekt, modul: 'bautagebuch', ansicht: x.art === 'weisung' ? 'weisungen' : x.art === 'mangel' ? 'maengel' : 'aufgaben' });
  else if (x.ziel.objekt === 'postvorgang') springeZu('postvorgang', x.ziel.id, { projekt, modul: 'post', ansicht: 'vorgaenge' });
  else if (x.ziel.objekt === 'vorgang') springeZu('vorgang', x.ziel.id, { projekt, modul: 'bauzeitenplan' });
  else if (x.ziel.objekt === 'plan_projekt') { if (projekt) setProjektId(projekt); appOeffnen('dateien', 'plaene'); }
  else if (x.ziel.objekt === 'kostenermittlung') { if (projekt) setProjektId(projekt); appOeffnen('ava', 'kostenkontrolle'); }
  else if (x.ziel.objekt === 'rechnung' || x.ziel.objekt === 'nachtrag') {
    const lv = String(sicht[x.ziel.objekt]?.[x.ziel.id]?.werte.lv ?? '');
    if (lv) springeZu('lv', lv, { projekt, modul: 'ava', ansicht: x.ziel.objekt === 'rechnung' ? 'rechnungen' : 'auftraege' }); else inEigenemFenster(modell(x.ziel.objekt), x.ziel.id);
  } else if (x.ziel.objekt === 'eingang') {
    const l = String(sicht.eingang?.[x.ziel.id]?.werte.link ?? '');
    if (/^https:\/\//.test(l)) window.open(l, '_blank', 'noopener'); else inEigenemFenster(modell('eingang'), x.ziel.id);
  } else if (x.ziel.objekt === 'bauvorlage') {
    const v = String(sicht.bauvorlage?.[x.ziel.id]?.werte.version ?? '');
    if (projekt && v) waehleVersion(projekt, 'bauantrag', v);
    if (projekt) setProjektId(projekt);
    appOeffnen('bauantrag', 'bauvorlagen');
  } else if (x.ziel.objekt === 'vordruck') springeZu('vordruck', x.ziel.id, { modul: 'bauantrag', ansicht: 'alle_vordrucke' });
  else if (x.ziel.objekt === 'wiki_eintrag') springeZu('wiki_eintrag', x.ziel.id, { modul: 'wiki', ansicht: 'eintraege' });
  else if (x.ziel.objekt === 'nachricht') inEigenemFenster(modell('nachricht'), x.ziel.id);
  else if (x.ziel.objekt === 'lv') springeZu('lv', x.ziel.id, { projekt, modul: 'ava' });
  else if (x.ziel.objekt === 'zeit_antrag') appOeffnen('zeiten', x.art === 'urlaub' && x.key.startsWith('ua:') ? 'antraege' : 'monat');
  else if (x.ziel.objekt === 'personal_person') springeZu('personal_person', x.ziel.id, { modul: 'personal', ansicht: 'personen' });
  else if (x.ziel.objekt === 'projekt') { setProjektId(x.ziel.id); appOeffnen(x.art === 'bericht' ? 'bautagebuch' : 'ava'); }
  else springeZu('kontakt', x.ziel.id, { modul: 'adressen' });
}

/** Doppelklick (wie überall „Eigenschaften“): die Karte des Eintrags als Fenster über der Ansicht – man bleibt in Alles offen. */
function eigenschaften(x: OffenPunkt): void {
  if (sicht[x.ziel.objekt]?.[x.ziel.id]) karteOeffnen({ objekt: x.ziel.objekt, id: x.ziel.id, titel: `Eigenschaften · ${x.titel}`.slice(0, 120), verborgen: ['projekt'] });
  else punktOeffnen(x);
}

/** Eine Zeile der Liste – dieselbe in Post & Vorgänge und auf der Startseite. onUebernehmen: ein Vorschlag, den man in die eigenen
 *  To-dos ziehen (Drag & Drop) oder mit → übernehmen kann. */
export function OffenZeile(p: { x: OffenPunkt; gewaehlt?: boolean; onKlick: () => void; mitProjekt?: boolean; onUebernehmen?: () => void; onZurueck?: () => void;
  /** erledigt (unten bei „Erledigte“): durchgestrichen, der Haken nimmt „erledigt“ zurück */ erledigt?: boolean;
  /** kompakt (Vorschläge neben den Kästen „Nach Projekten“): eine Zeile, Projektnummer statt zweiter Zeile */ kompakt?: boolean }): JSX.Element {
  const erledigen = (e: Event) => {
    e.stopPropagation();
    const h = p.x.haken!, a = h.objekt === 'aufgabe' ? sicht.aufgabe?.[h.id] : undefined;
    // eine To-do aus einem Vorschlag erledigt den Vorschlag gleich mit (z. B. den Mangel) – ein Schritt
    if (p.erledigt) ausfuehren({ objekt: h.objekt, art: 'aendern', objektId: h.id, werte: h.werte ?? { erledigt: false } }, `Wieder offen: ${p.x.titel}`);
    else if (a) ausfuehrenMehrere(todoErledigen(a), `Erledigt: ${p.x.titel}`);
    else ausfuehren({ objekt: h.objekt, art: 'aendern', objektId: h.id, werte: h.werte ?? { erledigt: true } }, `Erledigt: ${p.x.titel}`);
  };
  return (
    <div class="ao-zeile" role="listitem" classList={{ erledigt: !!p.erledigt, kompakt: !!p.kompakt, gewaehlt: !!p.gewaehlt, ueberfaellig: !!p.x.faellig && p.x.faellig < heute(), ziehbar: !!p.onUebernehmen || !!p.onZurueck }} onContextMenu={(e) => punktMenue(e, p.x)}
      draggable={!!p.onUebernehmen || !!p.onZurueck} onDragStart={(e) => { e.dataTransfer!.setData(p.onZurueck ? 'text/x-bp-todo' : 'text/x-bp-offen', p.onZurueck ? p.x.ziel.id : p.x.key); e.dataTransfer!.effectAllowed = 'move'; }}>
      <Show when={p.onZurueck}><button type="button" class="ao-rueber" title="Zurück zu den Vorschlägen (oder hinüberziehen)" aria-label={`Zurück zu den Vorschlägen: ${p.x.titel}`} onClick={(e) => { e.stopPropagation(); p.onZurueck!(); }}><Zeichen name="todo_raus" groesse={17} /></button></Show>
      <Show when={p.x.haken} fallback={<span class="ao-haken leer" />}>
        <button type="button" class="ao-haken" disabled={!darf(p.x.haken!.objekt, 'schreiben')} title={p.erledigt ? 'Wieder offen' : 'Erledigt'} aria-label={`${p.erledigt ? 'Wieder offen' : 'Erledigt'}: ${p.x.titel}`} onClick={erledigen} /></Show>
      <button type="button" class="ao-inhalt" title="Klick: Details · Doppelklick: Eigenschaften als Fenster" onClick={() => p.onKlick()} onDblClick={() => eigenschaften(p.x)}>
        <span class="ao-titel"><span class={`ao-art ao-${p.x.art}`}>{OFFEN_WORT[p.x.art]}</span><Show when={p.x.wichtig}><span class="ao-wichtig" title="wichtig">❗</span></Show>{p.x.titel}</span>
        <Show when={!p.kompakt}><span class="ao-text">{[p.mitProjekt && p.x.projekt ? verweisname('projekt', p.x.projekt) : '', p.x.text].filter(Boolean).join(' · ')}</span></Show>
      </button>
      <Show when={p.kompakt && p.mitProjekt && p.x.projekt}><span class="ao-nr">{String(sicht.projekt?.[p.x.projekt]?.werte.nummer ?? '')}</span></Show>
      <em class="ao-datum">{kurz(p.x.faellig)}</em>
      <Show when={p.onUebernehmen}><button type="button" class="ao-rueber" title="In meine To-dos (oder herüberziehen)" aria-label={`In meine To-dos: ${p.x.titel}`} onClick={(e) => { e.stopPropagation(); p.onUebernehmen!(); }}><Zeichen name="todo_rein" groesse={17} /></button></Show>
    </div>
  );
}

const [offenWahl, setOffenWahl] = createSignal<OffenPunkt | null>(null);
/** Einen Vorschlag in die eigenen To-dos übernehmen (→ oder Drag & Drop) – gibt die Kennung der neuen Aufgabe. */
export function inMeineTodos(x: OffenPunkt): string | null {
  if (!darf('aufgabe', 'schreiben')) return null;
  const v = todoUebernehmen(x, ich().id, neueKennung(), lebende('aufgabe'));
  ausfuehren(v, `In meine To-dos: ${x.titel}`);
  return v.objektId;
}
/** Eine übernommene To-do zurück zu den Vorschlägen (Drag & Drop nach links oder ←) – weder erledigt noch gelöscht. */
function zuDenVorschlaegen(aufgabeId: string): void {
  const a = sicht.aufgabe?.[aufgabeId], v = a && darf('aufgabe', 'schreiben') ? zuruecklegen(a) : null;
  if (v) ausfuehren(v, `Zurück zu den Vorschlägen: ${String(a!.werte.titel ?? '')}`);
}
/** Kam die To-do aus einem Vorschlag? Nur dann kann sie zurück nach links. */
const ausVorschlag = (x: OffenPunkt) => x.ziel.objekt === 'aufgabe' && !!herkunftLesen(sicht.aufgabe?.[x.ziel.id]?.werte.herkunft);
const [suche, setSuche] = createSignal('');
/** Suchen in der Menüleiste: die Liste sucht selbst (Titel, Text, Projekt). */
export function OffenSuche(): JSX.Element {
  return <input class="suche" type="search" placeholder="Offenes durchsuchen" aria-label="Suchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} />;
}
/** Ist rechts ein Punkt gewählt, der keine eigene Aufgabe ist? */
export const offenGewaehlt = () => !!offenWahl();

export function AllesOffen(p: Mitte): JSX.Element {
  setOffenWahl(null); setSuche('');
  const [filter, setFilter] = createSignal<string>(holen('post.offen.filter', 'alle'));
  const [nurProjekt, setNurProjekt] = createSignal(holen('post.offen.projekt', true));
  // Wunsch 05.12.2026, je Person gemerkt: Erledigte unten in beiden Listen · To-dos in Kästen je Projekt (Vorschläge dann kompakt)
  const [mitErledigt, setMitErledigt] = createSignal(holen('post.offen.erledigt', false)), [jeProjekt, setJeProjekt] = createSignal(holen('post.offen.jeprojekt', false));
  // Breite der Vorschläge neben den Kästen (Wunsch 05.12.2026): ziehbar wie zwischen den Plätzen, nur dezenter – gemerkt je Gerät
  const [vorschlagB, setVorschlagB] = createSignal(holen('post.offen.vorschlagbreite', 360));
  const erledigtTage = () => Number(sicht.post_einstellung?.[POST_EINSTELLUNG_ID]?.werte.erledigt_tage ?? 14) || 14;
  const projekt = () => (nurProjekt() ? projektId() : null);
  const alle = createMemo(() => offenePunkte(projekt()));
  const filterWahl = () => OFFEN_FILTER.filter((f) => f.k === 'alle' || alle().some((x) => passtFilter(x, f.k)));
  const aktiv = () => (filterWahl().some((f) => f.k === filter()) ? filter() : 'alle');
  const passtSuche = (x: OffenPunkt) => { const q = suche().trim().toLowerCase(); return !q || `${x.titel} ${x.text} ${OFFEN_WORT[x.art]} ${x.projekt ? verweisname('projekt', x.projekt) : ''}`.toLowerCase().includes(q); };
  // zwei Spalten (05.12.2026): links Vorschläge, rechts die eigenen To-dos – beide gefiltert wie bisher
  const geteilt = createMemo(() => teilen(alle().filter((x) => passtFilter(x, aktiv()) && passtSuche(x)), lebende('aufgabe')));
  const gruppen = createMemo(() => nachZeit(geteilt().vorschlaege, heute()));
  const todoGruppen = createMemo(() => nachZeit(geteilt().todos, heute()));
  const erledigt = createMemo(() => { if (!mitErledigt()) return { todos: [], vorschlaege: [] };
    const e = erledigte({ aufgaben: lebende('aufgabe'), eintraege: lebende('bericht_eintrag'), ich: ich().id, ab: datumPlus(heute(), { tage: -erledigtTage() }), projekt: projekt() ?? null });
    return { todos: e.todos.filter(passtSuche), vorschlaege: e.vorschlaege.filter((x) => passtFilter(x, aktiv()) && passtSuche(x)) }; });
  // Nach Projekten: je Projekt ein Kasten mit den eigenen To-dos (Projekte mit Überfälligem zuerst, ohne Projekt zuletzt)
  const kaesten = createMemo(() => {
    const m = new Map<string, OffenPunkt[]>();
    for (const x of todoGruppen().flatMap((g) => g.punkte)) m.set(x.projekt, [...(m.get(x.projekt) ?? []), x]);
    for (const x of erledigt().todos) if (!m.has(x.projekt)) m.set(x.projekt, []);
    const name = (k: string) => (k ? verweisname('projekt', k) : 'ohne Projekt');
    return [...m.entries()].map(([k, L]) => ({ k, titel: name(k), punkte: L, erledigt: erledigt().todos.filter((x) => x.projekt === k), rot: L.some((x) => !!x.faellig && x.faellig < heute()) }))
      .sort((a, b) => Number(!a.k) - Number(!b.k) || Number(b.rot) - Number(a.rot) || a.titel.localeCompare(b.titel, 'de', { numeric: true }));
  });
  const rueber = (x: OffenPunkt) => { const id = inMeineTodos(x); if (id && offenWahl()?.key === x.key) { setOffenWahl(null); p.onWahl(id); } };
  const [ziel, setZiel] = createSignal(false);
  const fallen = (e: DragEvent) => { e.preventDefault(); setZiel(false); const k = e.dataTransfer?.getData('text/x-bp-offen'); const x = k ? alle().find((y) => y.key === k) : undefined; if (x) rueber(x); };
  // und zurück: eine übernommene To-do nach links gezogen liegt wieder bei den Vorschlägen
  const [zielLinks, setZielLinks] = createSignal(false);
  const zurueckFallen = (e: DragEvent) => { e.preventDefault(); setZielLinks(false); const id = e.dataTransfer?.getData('text/x-bp-todo'); if (id) { if (p.gewaehlt() === id) p.onWahl(null); zuDenVorschlaegen(id); } };
  const waehle = (x: OffenPunkt) => { if (x.ziel.objekt === 'aufgabe') { setOffenWahl(null); p.onWahl(x.ziel.id); } else { p.onWahl(null); setOffenWahl(x); } };
  // Neue To-do (Wunsch 05.12.2026): ＋ öffnet ein kleines Fenster – im Kasten eines Projekts für dieses Projekt, sonst mit Projektwahl (ab Werk das aktuelle)
  const [neuFuer, setNeuFuer] = createSignal<{ projekt: string | null; fest: boolean } | null>(null);
  const neuAnlegen = (titel: string, projekt: string | null) => {
    const id = neueKennung();
    ausfuehren({ objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel, von: ich().id, personen: ich().id, projekt } }, 'Aufgabe anlegen');
    setNeuFuer(null); setOffenWahl(null); p.onWahl(id);
  };
  p.setNeu(() => setNeuFuer({ projekt: projektId() ?? null, fest: false }));   // Menüleiste „Aufgabe“: dasselbe kleine Fenster
  // Mängelliste als PDF zum Weitergeben (wie bisher): die offenen Mängel, die die Liste gerade zeigt
  const maengel = () => [...gruppen(), ...todoGruppen()].flatMap((g) => g.punkte).filter((x) => x.art === 'mangel').map((x) => x.ziel.id);
  const todoIds = () => [...todoGruppen().flatMap((g) => g.punkte), ...erledigt().todos].filter((x) => x.ziel.objekt === 'aufgabe').map((x) => x.ziel.id);
  // Excel: beide Listen, wie gezeigt (mit Erledigten, wenn an) – eine echte .xlsx, Datum rechnet in Excel weiter
  const excelAusgeben = () => {
    const datum = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(`${iso.slice(0, 10)}T12:00:00`) : null);
    const zeile = (liste: string, x: OffenPunkt, erl: boolean) => [liste, OFFEN_WORT[x.art], x.titel, x.text, x.projekt ? verweisname('projekt', x.projekt) : '', datum(x.faellig), erl ? 'erledigt' : 'offen'];
    const zeilen = [['Liste', 'Art', 'Titel', 'Angaben', 'Projekt', 'Fällig', 'Stand'],
      ...todoGruppen().flatMap((g) => g.punkte).map((x) => zeile('Meine To-dos', x, false)), ...erledigt().todos.map((x) => zeile('Meine To-dos', x, true)),
      ...gruppen().flatMap((g) => g.punkte).map((x) => zeile('Vorschläge', x, false)), ...erledigt().vorschlaege.map((x) => zeile('Vorschläge', x, true))];
    herunterladen(new Blob([xlsxSchreiben(zeilen, 'Alles offen')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Alles offen ${filterText()} ${heute()}.xlsx`.replace(/[\\/:*?"<>|„“]+/g, ''));
  };
  const filterText = () => [nurProjekt() && projektId() ? verweisname('projekt', projektId()!) : 'alle Projekte', suche().trim() ? `„${suche().trim()}“` : ''].filter(Boolean).join(' · ');
  createEffect(() => p.setKnoepfe([
    ...(projektId() ? [{ titel: 'Neu …', zeichen: 'neu', gruppe: 'Neu', tun: () => setNeuWahlOffen(projektId()!) }] : []),
    { titel: 'Erledigte', zeichen: 'haken', gruppe: 'Ansicht', an: mitErledigt(), tun: () => { setMitErledigt(!mitErledigt()); merken('post.offen.erledigt', mitErledigt()); } },
    { titel: 'Nach Projekten', zeichen: 'kacheln', gruppe: 'Ansicht', an: jeProjekt(), tun: () => { setJeProjekt(!jeProjekt()); merken('post.offen.jeprojekt', jeProjekt()); } },
    ...(darf('eingang', 'schreiben') ? [{ titel: 'Postfach lesen', zeichen: 'aktualisieren', gruppe: 'Post', tun: () => void ruf<{ neu: number; aufgaben: number; fehler: string[] }>('/api/eingang/abrufen', {})
      .then((r) => hinweis(r.fehler.length && !r.neu ? r.fehler[0]! : `${r.neu ? `${r.neu} neue ${r.neu === 1 ? 'Mail' : 'Mails'} zu deinen Projekten` : 'Keine neuen Mails zu deinen Projekten'}${r.aufgaben ? ` · ${r.aufgaben} ${r.aufgaben === 1 ? 'Aufgabe' : 'Aufgaben'} mit Prüfpflicht` : ''}`),
        (e: Error) => hinweis(e.message, { art: 'fehler' })) }] : []),
    // Ausgabe (Wunsch 05.12.2026): was die Liste gerade zeigt – To-dos als Liste, Mängel als Mängelliste, alles als Excel
    ...(todoIds().length ? [{ titel: 'To-do-Liste', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: () => verzeichnisDrucken('post.todoliste', [{ titel: 'Die To-dos der Liste', ids: todoIds(), filter: filterText() }]) }] : []),
    ...(maengel().length ? [{ titel: 'Mängelliste', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: () => verzeichnisDrucken('bautagebuch.maengelliste', [{ titel: 'Die offenen Mängel der Liste', ids: maengel(), filter: `offen · ${filterText()}` }]) }] : []),
    { titel: 'Excel', zeichen: 'export', gruppe: 'Ausgabe', rechts: true, tun: excelAusgeben },
  ]));
  return (
    <div class="alles-offen">
      <div class="nv-kopf">
        <Show when={filterWahl().length > 1}><div class="auswahl klein" role="radiogroup" aria-label="Was zeigen">   {/* nur „Alle“ – nichts zu wählen */}
          <For each={filterWahl()}>{(f) => <button type="button" role="radio" aria-checked={aktiv() === f.k} classList={{ aktiv: aktiv() === f.k }}
            onClick={() => { setFilter(f.k); merken('post.offen.filter', f.k); }}>{f.titel} {alle().filter((x) => passtFilter(x, f.k)).length}</button>}</For></div></Show>
        <Show when={projektId()}><div class="auswahl segment klein ao-umfang" role="radiogroup" aria-label="Welche Projekte">
          <button type="button" role="radio" aria-checked={nurProjekt()} classList={{ aktiv: nurProjekt() }} onClick={() => { setNurProjekt(true); merken('post.offen.projekt', true); }}>{String(sicht.projekt?.[projektId()!]?.werte.nummer || verweisname('projekt', projektId()!))}</button>
          <button type="button" role="radio" aria-checked={!nurProjekt()} classList={{ aktiv: !nurProjekt() }} onClick={() => { setNurProjekt(false); merken('post.offen.projekt', false); }}>Alle Projekte</button></div></Show>
      </div>
      <div class="ao-zwei" classList={{ 'ao-je-projekt': jeProjekt() }} style={{ '--vorschlag-b': `${vorschlagB()}px` }}>
        <section class="ao-spalte" classList={{ ziel: zielLinks() }} aria-label="Vorschläge"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-todo')) { e.preventDefault(); setZielLinks(true); } }} onDragLeave={() => setZielLinks(false)} onDrop={zurueckFallen}>
          <h2 class="ao-spalte-kopf">Vorschläge <small class="still-text">{geteilt().vorschlaege.length} · was das Bauportal findet – herüberziehen, später oder ausblenden</small></h2>
          <div class="ao-liste" role="list">
            <For each={gruppen()} fallback={<p class="still-text">Keine Vorschläge.</p>}>{(g) => <>
              <h3 class="ao-gruppe" classList={{ rot: g.rot }}>{g.titel} · {g.punkte.length}</h3>
              <For each={g.punkte}>{(x) => <OffenZeile x={x} mitProjekt={!projekt()} kompakt={jeProjekt()} gewaehlt={offenWahl()?.key === x.key} onKlick={() => waehle(x)}
                onUebernehmen={darf('aufgabe', 'schreiben') ? () => rueber(x) : undefined} />}</For>
            </>}</For>
            <Erledigt punkte={erledigt().vorschlaege} mitProjekt={!projekt()} kompakt={jeProjekt()} onKlick={waehle} />
          </div>
        </section>
        <Show when={jeProjekt()}><Griff titel="Breite der Vorschläge" dezent wert={vorschlagB()} min={220} max={900} werk={360} richtung={1} onWert={setVorschlagB} onFertig={(w) => merken('post.offen.vorschlagbreite', w)} /></Show>
        <section class="ao-spalte ao-todos" classList={{ ziel: ziel() }} aria-label="Meine To-dos"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-offen')) { e.preventDefault(); setZiel(true); } }} onDragLeave={() => setZiel(false)} onDrop={fallen}>
          <h2 class="ao-spalte-kopf">Meine To-dos <Show when={darf('aufgabe', 'schreiben')}><button type="button" class="ao-plus" title="Neue To-do" aria-label="Neue To-do" onClick={() => setNeuFuer({ projekt: projektId() ?? null, fest: false })}>＋</button></Show> <small class="still-text">{geteilt().todos.filter((x) => x.art !== 'warte').length} · nur was du anlegst oder herüberziehst</small></h2>
          <Show when={jeProjekt()} fallback={<div class="ao-liste" role="list">
            <For each={todoGruppen()} fallback={<p class="still-text">{aktiv() === 'warte' ? 'Du wartest auf nichts.' : 'Noch keine To-dos – einen Vorschlag von links herüberziehen oder oben anlegen.'}</p>}>{(g) => <>
              <h3 class="ao-gruppe" classList={{ rot: g.rot }}>{g.titel} · {g.punkte.length}</h3>
              <For each={g.punkte}>{(x) => <OffenZeile x={x} mitProjekt={!projekt()} gewaehlt={p.gewaehlt() === x.ziel.id} onKlick={() => waehle(x)}
                onZurueck={darf('aufgabe', 'schreiben') && ausVorschlag(x) ? () => { if (p.gewaehlt() === x.ziel.id) p.onWahl(null); zuDenVorschlaegen(x.ziel.id); } : undefined} />}</For>
            </>}</For>
            <Erledigt punkte={erledigt().todos} mitProjekt={!projekt()} onKlick={waehle} />
          </div>}>
            <div class="ao-kaesten">
              <For each={kaesten()} fallback={<p class="still-text">Noch keine To-dos.</p>}>{(k) => (
                <section class="ao-kasten" aria-label={k.titel}><h3 class="ao-kasten-kopf" classList={{ rot: k.rot }}>{k.titel} <small class="still-text">{k.punkte.length}</small>
                  <Show when={darf('aufgabe', 'schreiben')}><button type="button" class="ao-plus" title={`Neue To-do: ${k.titel}`} aria-label={`Neue To-do: ${k.titel}`} onClick={() => setNeuFuer({ projekt: k.k || null, fest: true })}>＋</button></Show></h3>
                  <div class="ao-liste" role="list">
                    <For each={k.punkte}>{(x) => <OffenZeile x={x} gewaehlt={p.gewaehlt() === x.ziel.id} onKlick={() => waehle(x)}
                      onZurueck={darf('aufgabe', 'schreiben') && ausVorschlag(x) ? () => { if (p.gewaehlt() === x.ziel.id) p.onWahl(null); zuDenVorschlaegen(x.ziel.id); } : undefined} />}</For>
                    <Erledigt punkte={k.erledigt} onKlick={waehle} />
                  </div></section>)}</For>
            </div>
          </Show>
        </section>
      </div>
      <Show when={neuFuer()} keyed>{(n) => <NeueTodo projekt={n.projekt} fest={n.fest} onZu={() => setNeuFuer(null)} onAnlegen={neuAnlegen} />}</Show>
    </div>
  );
}

/** Kleines Fenster „Neue To-do“: Titel, Projekt (im Kasten fest, sonst wählbar – ab Werk das aktuelle). */
function NeueTodo(p: { projekt: string | null; fest: boolean; onZu: () => void; onAnlegen: (titel: string, projekt: string | null) => void }): JSX.Element {
  const [titel, setTitel] = createSignal(''), [projekt, setProjekt] = createSignal(p.projekt ?? '');
  const ok = () => { const t = titel().trim(); if (t) p.onAnlegen(t, projekt() || null); };
  const projekte = () => [{ wert: '', titel: 'ohne Projekt' }, ...lebende('projekt').filter((x) => x.werte.status !== 'archiviert').map((x) => ({ wert: x.id, titel: [x.werte.nummer, x.werte.name].filter(Boolean).join(' · ') }))
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true }))];
  return (
    <Dialog titel="Neue To-do" unter={p.fest ? (p.projekt ? verweisname('projekt', p.projekt) : 'ohne Projekt') : undefined} breite={420} onAbbrechen={p.onZu} geaendert={() => !!titel().trim()}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!titel().trim()} onClick={ok}>Anlegen</button></>}>
      <div class="formular">
        <div class="feld"><label for="neue-todo">Was ist zu tun?</label><input id="neue-todo" autofocus placeholder="z. B. „Statik nachfordern“" value={titel()} onInput={(e) => setTitel(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }} /></div>
        <Show when={!p.fest}><div class="feld"><span class="feld-titel">Projekt</span><Auswahlliste titel="Projekt" optionen={projekte()} wert={projekt()} onWert={setProjekt} /></div></Show>
      </div>
    </Dialog>
  );
}

/** Erledigte unten in einer Liste (Wunsch 05.12.2026): durchgestrichen und blass, der Haken nimmt „erledigt“ zurück. */
function Erledigt(p: { punkte: OffenPunkt[]; mitProjekt?: boolean; kompakt?: boolean; onKlick: (x: OffenPunkt) => void }): JSX.Element {
  return <Show when={p.punkte.length}>
    <h3 class="ao-gruppe erledigt">Erledigt · {p.punkte.length}</h3>
    <For each={p.punkte}>{(x) => <OffenZeile x={x} erledigt mitProjekt={p.mitProjekt} kompakt={p.kompakt} onKlick={() => p.onKlick(x)} />}</For>
  </Show>;
}

/** Rechts: worum es beim gewählten Punkt geht – die Karte des Eintrags (Mangel, Vorgang, Nachricht) oder bei Termin und Verzug,
 *  was die Firma betrifft, mit dem Weg zur Terminrüge. Eigene Aufgaben zeigt die Karte der Ansicht. */
export function OffenDetails(p: { heftzwecke: () => JSX.Element }): JSX.Element {
  const x = () => offenWahl();
  // Mangel/Weisung/Zu erledigen: dazu die Knöpfe zur Frist (wie bisher „+1 Woche“, „In meinen Kalender“)
  const karte = (objekt: string, id: string, punkt: OffenPunkt) => { const z = sicht[objekt]?.[id]; return z && !z.geloescht ? <Detailkarte modell={modell(objekt)} zeile={z} heftzwecke={p.heftzwecke()} onZu={() => setOffenWahl(null)} verborgen={['projekt']}
    zusatz={(x) => <><Show when={objekt === 'bericht_eintrag'}><FristKnoepfe objekt="bericht_eintrag" z={x} datum="frist" />
      {/* wie bisher „Mängelrüge an die Firma“: der Vorgang mit der Firma des Mangels (die offenen Mängel der Firma wählt er selbst) */}
      <Show when={x.werte.art === 'mangel' && x.werte.firma && x.werte.erledigt !== true && darf('postvorgang', 'schreiben')}>
        <div class="reihe"><button type="button" class="knopf klein" onClick={() => vorgangAnlegen(String(x.werte.projekt), 'ruege4', { firma: String(x.werte.firma) })}>✉ Mängelrüge an die Firma</button></div></Show></Show>
      {/* Später zeigen / ausblenden über die Stellschraube der Karte (zusatz) – nicht als zweites Element neben der Karte */}
      <Zurueckstellen x={punkt} /></>} /> : undefined; };
  return <Show when={x()}>{(w) => {
    const k = w().ziel.objekt === 'bericht_eintrag' || w().ziel.objekt === 'postvorgang' || w().ziel.objekt === 'nachricht' ? karte(w().ziel.objekt, w().ziel.id, w()) : undefined;
    return k ? k : (
      <Kartenrahmen label={w().titel} titel={w().titel} heftzwecke={p.heftzwecke()} onZu={() => setOffenWahl(null)}>
          <p>{w().text}</p>
          <Show when={w().projekt}><p class="still-text">Projekt: {verweisname('projekt', w().projekt)}</p></Show>
          {/* wie bisher („war da“): ein Tag, an dem die Firma doch da war – der Eintrag im Tagesbericht gilt dann als da */}
          <Show when={w().tage?.length}><ul class="ao-tage"><For each={w().tage}>{(t) => <li><span>{datumText(t.tag)}</span>
            <Show when={darf('bericht_eintrag', 'schreiben')}><button type="button" class="knopf klein" title="Firma war doch da – im Tagesbericht als anwesend"
              onClick={() => ausfuehren({ objekt: 'bericht_eintrag', art: 'aendern', objektId: t.eintrag, werte: { nicht_da: false } }, `War doch da (${datumText(t.tag)})`)}>war doch da</button></Show></li>}</For></ul></Show>
          <div class="knopfreihe">
            <button type="button" class="knopf" onClick={() => punktOeffnen(w())}>{w().art === 'verzug' ? 'Im Bauzeitenplan zeigen' : w().art === 'termin' ? 'Firma zeigen' : 'Öffnen'}</button>
            <Show when={(w().art === 'termin' || w().art === 'verzug') && w().projekt && darf('postvorgang', 'schreiben')}>
              <button type="button" class="knopf haupt" onClick={() => vorgangAnlegen(w().projekt, 'terminruege', { firma: w().firma ?? null })}>Terminrüge schreiben</button></Show>
          </div>
          <Show when={w().ziel.objekt === 'eingang' && mailVorschlag(w().ziel.id)}>{(v) => (
            <p class="ao-vorschlag"><button type="button" class="knopf" onClick={() => mailAufgabe(w(), v())}>Aufgabe: {v().titel} – bis {datumText(v().faellig)}</button></p>)}</Show>
          <Zurueckstellen x={w()} />
      </Kartenrahmen>);
  }}</Show>;
}

/** Später zeigen (morgen, nächster Montag, in einer Woche) oder ausblenden – für Hinweise nach einer Zu-tun-Regel. */
function Zurueckstellen(p: { x: OffenPunkt }): JSX.Element {
  return (
    <Show when={p.x.regel && darf('zutun_zustand', 'schreiben')}>
      <div class="ao-spaeter" role="group" aria-label="Später zeigen">
        <span class="still-text">Später:</span>
        <button type="button" class="knopf klein" onClick={() => zurueckstellen(p.x, { bis: spaeterBis(heute(), 'morgen') })}>morgen</button>
        <button type="button" class="knopf klein" onClick={() => zurueckstellen(p.x, { bis: spaeterBis(heute(), 'montag') })}>nächsten Montag</button>
        <button type="button" class="knopf klein" onClick={() => zurueckstellen(p.x, { bis: spaeterBis(heute(), 'woche') })}>in einer Woche</button>
        <button type="button" class="knopf klein" onClick={() => zurueckstellen(p.x, { aus: true })}>Ausblenden</button>
        <button type="button" class="knopf klein" title="Diese Art Hinweis für dich ausschalten – wieder an unter Mein Konto → Meldungen" onClick={() => artAus(p.x)}>Diese Art nicht mehr zeigen</button>
      </div>
    </Show>
  );
}

/** Startseite „Zu tun“ (Widget, wie „Alles offen“ in zwei Teilen – 05.12.2026): oben die nächsten eigenen To-dos, darunter die nächsten
 *  Vorschläge mit → (oder per Drag & Drop nach oben ziehen) – über alle Projekte, mit Projektname; der Kopf führt zur ganzen Liste.
 *  oben: eine Zeile über der Liste (die Startseite setzt dort den Stand der Zeiten heute ein, wie bisher). */
export function ZuTun(p: { onAlle: () => void; oben?: JSX.Element }): JSX.Element {
  const offen = createMemo(() => offenePunkte(null).filter((x) => x.art !== 'warte'));
  const geteilt = createMemo(() => teilen(offen(), lebende('aufgabe')));
  const faellig = () => offen().filter((x) => x.faellig && x.faellig <= heute()).length;
  const [ziel, setZiel] = createSignal(false);
  const fallen = (e: DragEvent) => { e.preventDefault(); setZiel(false); const k = e.dataTransfer?.getData('text/x-bp-offen'); const x = k ? offen().find((y) => y.key === k) : undefined; if (x) inMeineTodos(x); };
  return (
    <Show when={darf('aufgabe', 'lesen')}>
      <section class="zutun" aria-label="Zu tun">
        <button type="button" class="zutun-kopf" onClick={() => p.onAlle()}><h2>Zu tun</h2>
          <span class="still-text">{faellig() ? `${faellig()} fällig · ` : ''}{offen().length} offen – alles zeigen ›</span></button>
        {p.oben}
        <div class="ao-liste zutun-todos" classList={{ ziel: ziel() }} role="list" aria-label="Meine To-dos"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-offen')) { e.preventDefault(); setZiel(true); } }} onDragLeave={() => setZiel(false)} onDrop={fallen}>
          <h3 class="ao-gruppe">Meine To-dos · {geteilt().todos.length}</h3>
          <For each={naechste(geteilt().todos, heute(), 5)} fallback={<p class="still-text">Keine – einen Vorschlag mit → oder per Drag & Drop hierher holen.</p>}>{(x) => <OffenZeile x={x} mitProjekt onKlick={() => punktOeffnen(x)} />}</For>
        </div>
        <Show when={geteilt().vorschlaege.length}>
          <div class="ao-liste" role="list" aria-label="Vorschläge">
            <h3 class="ao-gruppe">Vorschläge · {geteilt().vorschlaege.length}</h3>
            <For each={naechste(geteilt().vorschlaege, heute(), 5)}>{(x) => <OffenZeile x={x} mitProjekt onKlick={() => punktOeffnen(x)} onUebernehmen={darf('aufgabe', 'schreiben') ? () => void inMeineTodos(x) : undefined} />}</For>
          </div>
        </Show>
      </section>
    </Show>
  );
}
