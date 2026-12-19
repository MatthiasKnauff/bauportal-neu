// „Alles offen“ in der Oberfläche (wie bisher, eine Liste, zwei Orte): in Post & Vorgänge die ganze Liste, nach Zeit gegliedert,
// mit Auswahl oben, Haken und „+ Neue Aufgabe“; die Startseite zeigt die nächsten Punkte daraus (startkacheln.tsx).
// Gerechnet wird in module/post/offen.ts – hier nur, woher die Einträge kommen und wie sie aussehen.
import { eingerichtetAm, freigabe, regelAssistent } from './regelnstand';
import { vomServer } from './unterbau/vomserver';
import { projektTitel } from '../kern/werttext';
import { erledigen as todoErledigen, erledigte, herkunftLesen, teilen, uebernehmen as todoUebernehmen, zuruecklegen } from '../module/post/todo';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import type { Werte } from '../kern/modell';
import type { Zeile } from '../kern/befehl';
import { For, Show, createEffect, createMemo, createSignal, onCleanup, type JSX } from 'solid-js';
import type { OnlineEingang } from '../module/post/online';
import { verzeichnisDrucken } from './druck';
import { allesOffen, nachZeit, naechste, passtFilter, OFFEN_FILTER, OFFEN_WORT, type OffenPunkt } from '../module/post/offen';
import { punktWie, spaeterBis, ZUTUN_REGELN, type RegelStand } from '../module/post/zutun';
import { ausPlaenen, budgetAus, offenFuer, planversandAus, regelnVon, kontextVon, eingerichtetVon, type OffenDaten } from '../module/post/quellen';
import { zeigeMenue } from './baukasten/kontextmenue';
import { Zeichen } from './baukasten/zeichen';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { vorgangVorschlag, vorschlag } from '../module/post/eingang';
import { anhangText } from '../module/verwaltung/versand';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { projektId, setProjektId, waehleVersion } from './projekt';
import { planDerVersion, planVersionen } from './plandaten';
import { appOeffnen, springeZu } from './sprung';
import { nachzureichen } from './bauantrag';
import { alsFensterOeffnen, Detailkarte } from './baukasten/detailkarte';
import { karteOeffnen } from './unterbau/kartendialog';
import { neueTodoOeffnen } from './neuetodo';
import { Griff } from './baukasten/rahmen';
import { zeigeMenueUnter } from './baukasten/kontextmenue';
import { xlsxSchreiben } from '../kern/xlsx';
import { herunterladen } from './unterbau/herunterladen';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import type { Mitte } from './baukasten/anpassung';
import { holen, merken } from './unterbau/speicher';
import { postfachLesen, setNeuWahlOffen, todosEinlesen, vorgangAnlegen } from './post';
import { datumKurz as kurz, heuteIso as heute, datumPlus, datumText, tagVonZeit } from '../kern/datum';
import { POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';
import { fensterNebenan } from './baukasten/kartenrahmen';


/** Die Zu-tun-Regeln, wie sie für mich gelten (Büro, dann meine Abweichungen). */
export const meineRegeln = () => regelnVon(offenDaten());
/** Regler je Projekt (lauter · leiser · aus), leer: wie eingestellt */
export const projektStufe = (projekt: string) => String(lebende('zutun_projekt').find((z) => z.werte.projekt === projekt)?.werte.stufe ?? '');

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
      .then((r) => setUrlaubListe(r.antraege.filter((a) => a.status === 'offen' || a.rueckzug)));
  }
  return urlaubListe();
}
/** Die Daten für „Alles offen“ aus dem Abgleich – dieselbe Rechnung wie am Server (module/post/quellen.ts) */
export const offenDaten = (): OffenDaten => ({ lebende, darf: (o, a) => darf(o, a), name: verweisname, ich: ich().id, heute: heute(),
  honorarZiel: Number(sicht.honorar_einstellung?.[HONORAR_EINSTELLUNG_ID]?.werte.zahlungsziel) || 14 });
export function offenePunkte(projekt?: string | null, roh = false, regeln?: Record<string, RegelStand>): OffenPunkt[] {
  const rg = regeln ?? meineRegeln(), an = (k: string) => roh || rg[k]?.an !== false || !!rg[k]?.zusatz.length;
  const projekte = projekt ? [projekt] : [...new Set(lebende('version').filter((v) => v.werte.bereich === 'bauzeitenplan' && v.werte.gueltig).map((v) => String(v.werte.projekt)))];
  const plaene = darf('vorgang', 'lesen') && (an('terminruege') || an('verzug') || an('vergabe') || an('firma') || an('tagesbericht')) ? projekte.flatMap((pr) => {
    const v = planVersionen(pr).find((x) => x.werte.gueltig);
    return v ? [{ projekt: pr, plan: planDerVersion(v.id) }] : [];
  }) : [];
  const budget = an('budget') && darf('lv', 'lesen') && darf('kostenermittlung', 'lesen') ? budgetAus({ lebende }, projekt ?? null) : [];
  const plaeneOffen = an('planversand') && darf('planversand', 'lesen') ? planversandAus({ lebende }, projekt ?? null) : [];
  return offenFuer(offenDaten(), { ...ausPlaenen(plaene, heute()), budget, plaene: plaeneOffen,
    nachreichen: darf('bauvorlage', 'lesen') ? nachzureichen(projekt) : [], urlaubOffen: darf('zeit_person', 'schreiben') ? urlaubOffen() : [] }, { projekt, roh, rg });
}

/** Eine Zu-tun-Regel nur für mich abweichend einstellen (Mein Konto → Meldungen, „Diese Art nicht mehr zeigen“). */
export function eigeneRegelSetzen(key: string, werte: Werte, text = 'Zu-tun-Regel für mich'): void {
  const e = lebende('zutun_eigen').find((x) => x.werte.benutzer === ich().id && x.werte.regel === key);
  if (e) ausfuehren({ objekt: 'zutun_eigen', art: 'aendern', objektId: e.id, werte }, text);
  else ausfuehren({ objekt: 'zutun_eigen', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, regel: key, ...werte } }, text);
}
/** Wie viele Hinweise jede Regel gerade für mich erzeugt – so, als wäre sie an (Zähler unter Meldungen). */
/** Je Art, live mit den Einstellungen (05.12.2026): wie viele Punkte gerade in der Liste stehen und wie viele davon als Meldung oder Mail
 *  hinausgehen (Umfang, Regler je Projekt). rg: andere Regeln als meine – z. B. die des Büros (Verwaltung → Meldungen, ohne „für“). */
export function jeRegel(rg?: Record<string, RegelStand>): Record<string, { liste: number; melden: number }> {
  const r = rg ?? meineRegeln(), punkte = offenePunkte(null, false, r), n: Record<string, { liste: number; melden: number }> = {};
  const kontext = kontextVon(offenDaten()), { vorschlaege } = teilen(punkte, lebende('aufgabe')), uebernommen = new Set(punkte.filter((x) => !vorschlaege.some((y) => y.key === x.key)).map((x) => x.key));
  for (const x of punkte) if (x.regel) {
    const z = (n[x.regel] ??= { liste: 0, melden: 0 }); z.liste++;
    const w = punktWie(x, r, { stufe: projektStufe, uebernommen, kontext }); if (w === 'mail' || w === 'meldung') z.melden++;
  }
  return n;
}
/** Ein Klick: diese Art Hinweis für mich aus (wie bisher „nur für mich“) – Rückgängig wie überall, wieder an unter Mein Konto → Meldungen. */
export function artAus(x: OffenPunkt): void {
  const r = ZUTUN_REGELN.find((y) => y.key === x.regel);
  if (!r) return;
  eigeneRegelSetzen(r.key, { wie: 'aus', an: null }, `Nicht mehr zeigen: ${r.titel}`);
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
/** An der Karte (Aufgabe: Fälligkeit, Mangel/Weisung: Frist), wie bisher: „In meinen Kalender“ – solange offen und mit Datum.
 *  „+1 Woche“ usw. stehen nur noch im Datumsfeld selbst (Vorschläge im Kalender) – vorher gab es sie doppelt (05.12.2026). */
export const FristKnoepfe = (p: { objekt: string; z: Zeile; datum: string }) => {
  const wert = () => String(p.z.werte[p.datum] ?? '');
  return <Show when={p.z.werte.erledigt !== true && wert()}>
    <div class="reihe">
      <button type="button" class="knopf klein" title="Als Termin in meinen Kalender (Einladung per E-Mail)"
        onClick={() => inMeinenKalender({ objekt: p.objekt, id: p.z.id }, String(p.z.werte.titel ?? p.z.werte.text ?? '').split('\n')[0]!, String(p.z.werte.projekt ?? '') || null)}>📅 In meinen Kalender</button>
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
/** Zu welchem Vorgang die Mail vermutlich gehört (Entscheidung 06.12.2026: Vorschlag, der Mensch bestätigt) – nur, solange keiner gewählt ist. */
function mailVorgang(id: string) {
  const m = sicht.eingang?.[id]?.werte;
  if (!m || m.vorgang) return null;
  const mails = (k: unknown) => String(sicht.kontakt?.[String(k ?? '')]?.werte.email ?? '').split(/[;,\s]+/).filter((x) => x.includes('@'));
  const V = lebendeMit('postvorgang', 'projekt', m.projekt).map((v) => ({ id: v.id, projekt: String(v.werte.projekt ?? ''), betreff: String(v.werte.betreff ?? ''),
    datum: String(v.werte.datum ?? ''), erledigt: v.werte.erledigt === true, firmaMails: mails(v.werte.firma) }));
  const r = vorgangVorschlag({ betreff: String(m.betreff ?? ''), von: String(m.von ?? ''), zeit: String(m.zeit ?? ''), projekt: m.projekt ? String(m.projekt) : null }, V);
  return r ? { ...r, betreff: String(sicht.postvorgang?.[r.id]?.werte.betreff ?? ''), datum: String(sicht.postvorgang?.[r.id]?.werte.datum ?? '') } : null;
}
/** Aus der Mail eine Aufgabe für mich mit Frist; die Mail steht dann nicht mehr extra in der Liste (wie bei der Prüfpflicht). */
function mailAufgabe(x: OffenPunkt, v: { titel: string; faellig: string; notiz: string }) {
  const id = neueKennung();
  ausfuehrenMehrere([{ objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: v.titel, faellig: v.faellig, notiz: v.notiz, von: ich().id, personen: ich().id, projekt: x.projekt || null } },
    { objekt: 'eingang', art: 'aendern', objektId: x.ziel.id, werte: { aufgabe: id } }], `Aufgabe aus der Mail: ${v.titel}`);
  setOffenWahl(null);
  hinweis(`Aufgabe angelegt – fällig am ${datumText(v.faellig)}.`);
}

// Entscheidung E5 (11.12.2026): neu online Eingegangenes (zentraler Eingang, server/onlineeingang.ts) steht zusätzlich als Vorschlag in
// „Alles offen“, bis ich es gesehen habe – öffnen führt in die Ansicht dazu und hakt es für mich ab.
const onlineNach = new Map<string, OnlineEingang>();
const [onlineGesehen, setOnlineGesehen] = createSignal<ReadonlySet<string>>(new Set());
const onlinePunkt = (x: OnlineEingang): OffenPunkt => { onlineNach.set(x.id, x);
  return { key: `online:${x.id}`, art: 'eingegangen', titel: `${x.titel} – ${x.von}`, text: x.text || 'online eingereicht', projekt: x.projekt, faellig: tagVonZeit(x.zeit), ziel: { objekt: 'online', id: x.id } }; };
/** Ein Punkt öffnen: dorthin, wo er herkommt. */
export function punktOeffnen(x: OffenPunkt): void {
  const projekt = x.projekt || null;
  if (x.ziel.objekt === 'online') { const e = onlineNach.get(x.ziel.id);
    setOnlineGesehen(new Set([...onlineGesehen(), x.ziel.id])); void ruf('/api/online/gesehen', { ids: [x.ziel.id] }).catch(fehlerMelden);
    if (e?.lv) springeZu('lv', e.lv, { projekt, modul: 'ava', ansicht: e.ansicht }); else { if (projekt) setProjektId(projekt); appOeffnen('ava', e?.ansicht ?? ''); }
    return; }
  if (x.ziel.objekt === 'aufgabe') springeZu('aufgabe', x.ziel.id, { modul: 'post', ansicht: 'offen' });
  else if (x.ziel.objekt === 'bericht_eintrag') springeZu('bericht_eintrag', x.ziel.id, { projekt, modul: 'bautagebuch', ansicht: x.art === 'weisung' ? 'weisungen' : x.art === 'mangel' ? 'maengel' : 'aufgaben' });
  else if (x.ziel.objekt === 'postvorgang') springeZu('postvorgang', x.ziel.id, { projekt, modul: 'post', ansicht: 'vorgaenge' });
  else if (x.ziel.objekt === 'vorgang') springeZu('vorgang', x.ziel.id, { projekt, modul: 'bauzeitenplan' });
  else if (x.ziel.objekt === 'plan_projekt') { if (projekt) setProjektId(projekt); appOeffnen('dateien', 'plaene'); }
  else if (x.ziel.objekt === 'kostenermittlung') { if (projekt) setProjektId(projekt); appOeffnen('ava', 'kostenkontrolle'); }
  else if (x.ziel.objekt === 'rechnung' || x.ziel.objekt === 'nachtrag') {
    const lv = String(sicht[x.ziel.objekt]?.[x.ziel.id]?.werte.lv ?? '');
    if (lv) springeZu('lv', lv, { projekt, modul: 'ava', ansicht: x.ziel.objekt === 'rechnung' ? 'rechnungen' : 'auftraege' }); else alsFensterOeffnen(modell(x.ziel.objekt), x.ziel.id);
  } else if (x.ziel.objekt === 'eingang') {
    const l = String(sicht.eingang?.[x.ziel.id]?.werte.link ?? '');
    if (/^https:\/\//.test(l)) window.open(l, '_blank', 'noopener'); else alsFensterOeffnen(modell('eingang'), x.ziel.id);
  } else if (x.ziel.objekt === 'bauvorlage') {
    const v = String(sicht.bauvorlage?.[x.ziel.id]?.werte.version ?? '');
    if (projekt && v) waehleVersion(projekt, 'bauantrag', v);
    if (projekt) setProjektId(projekt);
    appOeffnen('bauantrag', 'bauvorlagen');
  } else if (x.ziel.objekt === 'vordruck') springeZu('vordruck', x.ziel.id, { modul: 'bauantrag', ansicht: 'alle_vordrucke' });
  else if (x.ziel.objekt === 'wiki_eintrag') springeZu('wiki_eintrag', x.ziel.id, { modul: 'wiki', ansicht: 'eintraege' });
  else if (x.ziel.objekt === 'nachricht') alsFensterOeffnen(modell('nachricht'), x.ziel.id);
  else if (x.ziel.objekt === 'lv') springeZu('lv', x.ziel.id, { projekt, modul: 'ava' });
  else if (x.ziel.objekt === 'zeit_antrag') appOeffnen('zeiten', x.art === 'urlaub' && x.key.startsWith('ua:') ? 'antraege' : 'monat');
  else if (x.ziel.objekt === 'personal_person') springeZu('personal_person', x.ziel.id, { modul: 'personal', ansicht: 'personen' });
  else if (x.ziel.objekt === 'projekt') { setProjektId(x.ziel.id); appOeffnen(x.art === 'bericht' ? 'bautagebuch' : 'ava'); }
  else springeZu('kontakt', x.ziel.id, { modul: 'adressen' });
}

/** Doppelklick (wie überall „Eigenschaften“): die Karte des Eintrags als Fenster über der Ansicht – man bleibt in Alles offen. */
function eigenschaften(x: OffenPunkt): void {
  if (sicht[x.ziel.objekt]?.[x.ziel.id]) karteOeffnen({ objekt: x.ziel.objekt, id: x.ziel.id, titel: `Eigenschaften · ${x.titel}`.slice(0, 120), verborgen: ['projekt'], loeschbar: x.ziel.objekt === 'aufgabe' });
  else punktOeffnen(x);
}

/** Projekt klein über der Zeile (Wunsch 05.12.2026): Nummer und Name, gekürzt */
const projektKurz = (id: string) => { const w = sicht.projekt?.[id]?.werte; return w ? projektTitel(w, ' · ') : ''; };

/** Eine Zeile der Liste – dieselbe in Post & Vorgänge und auf der Startseite. onUebernehmen: ein Vorschlag, den man in die eigenen
 *  To-dos ziehen (Drag & Drop) oder mit → übernehmen kann. */
export function OffenZeile(p: { x: OffenPunkt; gewaehlt?: boolean; onKlick: () => void; mitProjekt?: boolean; onUebernehmen?: () => void; onZurueck?: () => void;
  /** eigene To-do (nicht aus einem Vorschlag): in einen anderen Projekt-Kasten ziehen ändert ihr Projekt */
  umziehbar?: boolean;
  /** erledigt (unten bei „Erledigte“): durchgestrichen, der Haken nimmt „erledigt“ zurück */ erledigt?: boolean;
  /** kompakt (Vorschläge neben den Kästen „Nach Projekten“): Titel in einer Zeile, ohne Text – das Projekt klein darüber wie sonst */ kompakt?: boolean }): JSX.Element {
  const erledigen = (e: Event) => {
    e.stopPropagation();
    const h = p.x.haken!, a = h.objekt === 'aufgabe' ? sicht.aufgabe?.[h.id] : undefined;
    // eine To-do aus einem Vorschlag erledigt den Vorschlag gleich mit (z. B. den Mangel) – ein Schritt
    if (p.erledigt) ausfuehren({ objekt: h.objekt, art: 'aendern', objektId: h.id, werte: h.werte ?? { erledigt: false } }, `Wieder offen: ${p.x.titel}`);
    else if (a) ausfuehrenMehrere(todoErledigen(a), `Erledigt: ${p.x.titel}`);
    else ausfuehren({ objekt: h.objekt, art: 'aendern', objektId: h.id, werte: h.werte ?? { erledigt: true } }, `Erledigt: ${p.x.titel}`);
  };
  return (
    <div class="ao-zeile" role="listitem" classList={{ erledigt: !!p.erledigt, kompakt: !!p.kompakt, gewaehlt: !!p.gewaehlt, ueberfaellig: !!p.x.faellig && p.x.faellig < heute(), ziehbar: !!p.onUebernehmen || !!p.onZurueck || !!p.umziehbar }} onContextMenu={(e) => punktMenue(e, p.x)}
      draggable={!!p.onUebernehmen || !!p.onZurueck || !!p.umziehbar} onDragStart={(e) => {
        if (p.onUebernehmen) e.dataTransfer!.setData('text/x-bp-offen', p.x.key);
        if (p.onZurueck) e.dataTransfer!.setData('text/x-bp-todo', p.x.ziel.id);
        if (p.umziehbar) e.dataTransfer!.setData('text/x-bp-todo-projekt', p.x.ziel.id);
        e.dataTransfer!.effectAllowed = 'move'; }}>
      <Show when={p.x.haken} fallback={<span class="ao-haken leer" />}>
        <button type="button" class="ao-haken" disabled={!darf(p.x.haken!.objekt, 'schreiben')} title={p.erledigt ? 'Wieder offen' : 'Erledigt'} aria-label={`${p.erledigt ? 'Wieder offen' : 'Erledigt'}: ${p.x.titel}`} onClick={erledigen} /></Show>
      <button type="button" class="ao-inhalt" title="Klick: Details · Doppelklick: Eigenschaften als Fenster" onClick={() => p.onKlick()} onDblClick={() => eigenschaften(p.x)}>
        <Show when={p.mitProjekt && p.x.projekt}><span class="ao-projekt-klein">{projektKurz(p.x.projekt)}</span></Show>
        <span class="ao-titel"><Show when={(p.x.art !== 'aufgabe' && p.x.art !== 'andere') || p.x.herkunft}><span class={`ao-art ao-${p.x.herkunft ?? p.x.art}`}>{OFFEN_WORT[p.x.herkunft ?? p.x.art]}</span></Show><Show when={p.x.wichtig}><span class="ao-wichtig" title="wichtig">❗</span></Show>{p.x.titel}</span>
        <Show when={!p.kompakt}><span class="ao-text">{p.x.text}</span></Show>
      </button>
      <em class="ao-datum">{kurz(p.x.faellig)}</em>
      {/* zurück zu den Vorschlägen rechts – wie → bei den Vorschlägen; so stehen die Haken genau untereinander (05.12.2026) */}
      <Show when={p.onZurueck}><button type="button" class="ao-rueber" title="Zurück zu den Vorschlägen (oder hinüberziehen)" aria-label={`Zurück zu den Vorschlägen: ${p.x.titel}`} onClick={(e) => { e.stopPropagation(); p.onZurueck!(); }}><Zeichen name="todo_raus" groesse={17} /></button></Show>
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
  // Vorgabe für alle (Wunsch 10.12.2026, Ansicht von Matthias): Alle Projekte, Nach Projekten (Vorschläge links, To-dos je Projekt) – wer umgestellt hat, behält es
  // Wunsch 12.12.2026: ab Werk „Meine Projekte“ – Vorschläge nur aus den Projekten, an denen ich mitarbeite (und ohne Projekt); die eigenen To-dos alle
  type Umfang = 'projekt' | 'meine' | 'alle';
  const [umfang, setUmfang] = createSignal<Umfang>(holen<Umfang>('post.offen.umfang', holen('post.offen.projekt', false) ? 'projekt' : 'meine'));
  const umfangSetzen = (u: Umfang) => { setUmfang(u); merken('post.offen.umfang', u); };
  /** ohne gewähltes Projekt gilt „Meine Projekte“ */
  const wirksam = (): Umfang => (umfang() === 'projekt' && !projektId() ? 'meine' : umfang());
  const nurProjekt = () => wirksam() === 'projekt';
  const meine = createMemo(() => new Set(lebende('projekt_mitglied').filter((x) => x.werte.benutzer === ich().id).map((x) => String(x.werte.projekt))));
  // was mich persönlich erreicht (meine Mails, Erinnerungen an mich), bleibt immer – „Meine Projekte“ betrifft die Vorschläge aus den Projekten
  const PERSOENLICH = new Set<OffenPunkt['art']>(['mail', 'erinnerung']);
  const vorschlagZeigen = (x: OffenPunkt) => wirksam() !== 'meine' || !x.projekt || PERSOENLICH.has(x.art) || meine().has(x.projekt);
  // Wunsch 05.12.2026, je Person gemerkt: Erledigte unten in beiden Listen · To-dos in Kästen je Projekt (Vorschläge dann kompakt)
  const [mitErledigt, setMitErledigt] = createSignal(holen('post.offen.erledigt', false)), [jeProjekt, setJeProjekt] = createSignal(holen('post.offen.jeprojekt', true));
  // Breite der Vorschläge neben den Kästen (Wunsch 05.12.2026): ziehbar wie zwischen den Plätzen, nur dezenter – gemerkt je Gerät
  const [vorschlagB, setVorschlagB] = createSignal(holen('post.offen.vorschlagbreite', 360));
  const [meineH, setMeineH] = createSignal(holen('post.offen.meinehoehe', 260));
  const erledigtTage = () => Number(sicht.post_einstellung?.[POST_EINSTELLUNG_ID]?.werte.erledigt_tage ?? 7) || 7;
  // Entscheidung E2 (11.12.2026): „Wichtiges zuerst“ als Schalter (gemerkt) statt als Filter – Wichtiges steht in jeder Gruppe oben, nichts verschwindet
  const [wichtigZuerst, setWichtigZuerst] = createSignal(holen('post.offen.wichtigzuerst', false));
  const zuerst = (L: OffenPunkt[]) => (wichtigZuerst() ? [...L].sort((a, b) => Number(!!b.wichtig) - Number(!!a.wichtig)) : L);
  const projekt = () => (nurProjekt() ? projektId() : null);
  const [online, { refetch: onlineNeu }] = vomServer(() => projekt() ?? '', (pr) => ruf<{ eingaenge: OnlineEingang[] }>(`/api/online/eingang${pr ? `?projekt=${encodeURIComponent(pr)}` : ''}`).then((r) => r.eingaenge), [] as OnlineEingang[]);
  { const uhr = setInterval(() => { if (document.visibilityState === 'visible') void onlineNeu(); }, 60000); onCleanup(() => clearInterval(uhr)); }
  const alle = createMemo(() => [...(online() ?? []).filter((x) => !x.gesehen && !onlineGesehen().has(x.id)).map(onlinePunkt), ...offenePunkte(projekt())]);
  // was im gewählten Umfang zu sehen ist – die Zahlen an den Filtern zählen genau das (Fehler 15.12.2026: „Alle 5“ über einer Liste mit
  // einem Punkt – gezählt war auch, was „Meine Projekte“ ausblendet und was schon als To-do übernommen ist)
  const imUmfang = createMemo(() => { const t = teilen(alle(), lebende('aufgabe')); return [...t.todos, ...t.vorschlaege.filter(vorschlagZeigen)]; });
  const filterWahl = () => OFFEN_FILTER.filter((f) => f.k === 'alle' || imUmfang().some((x) => passtFilter(x, f.k)));
  const aktiv = () => (filterWahl().some((f) => f.k === filter()) ? filter() : 'alle');
  const passtSuche = (x: OffenPunkt) => { const q = suche().trim().toLowerCase(); return !q || `${x.titel} ${x.text} ${OFFEN_WORT[x.art]} ${x.projekt ? verweisname('projekt', x.projekt) : ''}`.toLowerCase().includes(q); };
  // zwei Spalten (05.12.2026): links Vorschläge, rechts die eigenen To-dos – beide gefiltert wie bisher
  const geteilt = createMemo(() => teilen(imUmfang().filter((x) => passtFilter(x, aktiv()) && passtSuche(x)), lebende('aufgabe')));
  // Reihenfolge der Projekte (Wunsch 05.12.2026): nach Projektnummer, dann nach Name; ohne Nummer danach, ohne Projekt zuletzt
  const projektFolge = (a: string, b: string) => { const nr = (k: string) => String(sicht.projekt?.[k]?.werte.nummer ?? ''), name = (k: string) => String(sicht.projekt?.[k]?.werte.name ?? '');
    return Number(!a) - Number(!b) || Number(!nr(a)) - Number(!nr(b)) || nr(a).localeCompare(nr(b), 'de', { numeric: true }) || name(a).localeCompare(name(b), 'de'); };
  // Vorschläge: nach Zeit – „Nach Projekten“ auch sie je Projekt (Wunsch 10.12.2026, gleiche Reihenfolge wie die Kästen der To-dos),
  // innerhalb eines Projekts nach Zeit
  const gruppen = createMemo(() => {
    const zeit = nachZeit(geteilt().vorschlaege, heute()).map((g) => ({ ...g, punkte: zuerst(g.punkte) }));
    if (!jeProjekt()) return zeit;
    const m = new Map<string, OffenPunkt[]>();
    for (const x of zeit.flatMap((g) => g.punkte)) m.set(x.projekt, [...(m.get(x.projekt) ?? []), x]);
    return [...m.entries()].map(([k, L0]) => { const L = zuerst(L0); return { titel: k ? verweisname('projekt', k) : 'ohne Projekt', punkte: L, rot: L.some((x) => !!x.faellig && x.faellig < heute()), k }; })
      .sort((a, b) => projektFolge(a.k, b.k));
  });
  const todoGruppen = createMemo(() => nachZeit(geteilt().todos, heute()).map((g) => ({ ...g, punkte: zuerst(g.punkte) })));
  const erledigt = createMemo(() => { if (!mitErledigt()) return { todos: [], vorschlaege: [] };
    const e = erledigte({ aufgaben: lebende('aufgabe'), eintraege: lebende('bericht_eintrag'), ich: ich().id, ab: datumPlus(heute(), { tage: -erledigtTage() }), projekt: projekt() ?? null, team: (id) => sicht.projektteam?.[id]?.werte });
    return { todos: e.todos.filter(passtSuche), vorschlaege: e.vorschlaege.filter((x) => passtFilter(x, aktiv()) && passtSuche(x)) }; });
  // Nach Projekten: je Projekt ein Kasten mit den eigenen To-dos
  // Drag & Drop einer eigenen To-do in einen anderen Projekt-Kasten: sie gehört dann zu diesem Projekt (ohne Projekt: keinem)
  const [kastenZiel, setKastenZiel] = createSignal<string | null>(null);
  const inProjekt = (id: string, projekt: string) => {
    const a = sicht.aufgabe?.[id];
    if (!a || String(a.werte.projekt ?? '') === projekt) return;
    ausfuehren({ objekt: 'aufgabe', art: 'aendern', objektId: id, werte: { projekt: projekt || null } }, `To-do ${projekt ? `zu ${verweisname('projekt', projekt)}` : 'ohne Projekt'}: ${String(a.werte.titel ?? '')}`);
  };
  const kaesten = createMemo(() => {
    const m = new Map<string, OffenPunkt[]>();
    for (const x of todoGruppen().flatMap((g) => g.punkte)) m.set(x.projekt, [...(m.get(x.projekt) ?? []), x]);
    for (const x of erledigt().todos) if (!m.has(x.projekt)) m.set(x.projekt, []);
    const name = (k: string) => (k ? verweisname('projekt', k) : 'ohne Projekt');
    return [...m.entries()].map(([k, L0]) => { const L = zuerst(L0); return { k, titel: name(k), punkte: L, erledigt: erledigt().todos.filter((x) => x.projekt === k), rot: L.some((x) => !!x.faellig && x.faellig < heute()) }; })
      .sort((a, b) => projektFolge(a.k, b.k));
  });
  // To-dos anderer (Entscheidung 18.12.2026): eigener Bereich unter „Meine To-dos“, je Projekt – im Umfang wie die Vorschläge (Meine · Alle · dieses Projekt)
  const andere = createMemo(() => (aktiv() === 'alle' || aktiv() === 'aufgabe' ? teilen(alle(), lebende('aufgabe')).andere.filter((x) => vorschlagZeigen(x) && passtSuche(x)) : []));
  const andereKaesten = createMemo(() => {
    const m = new Map<string, OffenPunkt[]>();
    for (const x of nachZeit(andere(), heute()).flatMap((g) => g.punkte)) m.set(x.projekt, [...(m.get(x.projekt) ?? []), x]);
    return [...m.entries()].map(([k, L]) => ({ k, titel: k ? verweisname('projekt', k) : 'ohne Projekt', punkte: zuerst(L), rot: L.some((x) => !!x.faellig && x.faellig < heute()) })).sort((a, b) => projektFolge(a.k, b.k));
  });
  const rueber = (x: OffenPunkt) => { const id = inMeineTodos(x); if (id && offenWahl()?.key === x.key) { setOffenWahl(null); p.onWahl(id); } };
  const [ziel, setZiel] = createSignal(false);
  const fallen = (e: DragEvent) => { e.preventDefault(); setZiel(false); const k = e.dataTransfer?.getData('text/x-bp-offen'); const x = k ? alle().find((y) => y.key === k) : undefined; if (x) rueber(x); };
  // und zurück: eine übernommene To-do nach links gezogen liegt wieder bei den Vorschlägen
  const [zielLinks, setZielLinks] = createSignal(false);
  const zurueckFallen = (e: DragEvent) => { e.preventDefault(); setZielLinks(false); const id = e.dataTransfer?.getData('text/x-bp-todo'); if (id) { if (p.gewaehlt() === id) p.onWahl(null); zuDenVorschlaegen(id); } };
  const waehle = (x: OffenPunkt) => { if (x.ziel.objekt === 'aufgabe') { setOffenWahl(null); p.onWahl(x.ziel.id); } else { p.onWahl(null); setOffenWahl(x); } };
  p.setNeu(() => neueTodoOeffnen(projektId() ?? null));   // Menüleiste „Aufgabe“: dasselbe kleine Fenster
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
  const filterText = () => [nurProjekt() ? verweisname('projekt', projektId()!) : wirksam() === 'meine' ? 'meine Projekte' : 'alle Projekte', suche().trim() ? `„${suche().trim()}“` : ''].filter(Boolean).join(' · ');
  createEffect(() => p.setKnoepfe([
    { titel: 'Neu …', zeichen: 'neu', gruppe: 'Neu', tun: () => setNeuWahlOffen(projektId() ?? '') },
    { titel: 'Erledigte', zeichen: 'haken', gruppe: 'Ansicht', an: mitErledigt(), tun: () => { setMitErledigt(!mitErledigt()); merken('post.offen.erledigt', mitErledigt()); } },
    { titel: 'Wichtiges zuerst', zeichen: 'weisung', gruppe: 'Ansicht', an: wichtigZuerst(), hilfe: 'Wichtiges steht in jeder Gruppe oben', tun: () => { setWichtigZuerst(!wichtigZuerst()); merken('post.offen.wichtigzuerst', wichtigZuerst()); } },
    { titel: 'Nach Projekten', zeichen: 'kacheln', gruppe: 'Ansicht', an: jeProjekt(), tun: () => { setJeProjekt(!jeProjekt()); merken('post.offen.jeprojekt', jeProjekt()); } },
    ...(darf('eingang', 'schreiben') ? [{ titel: 'Postfach lesen', zeichen: 'aktualisieren', gruppe: 'Post', tun: postfachLesen }] : []),
    // Ausgabe (Wunsch 05.12.2026): was die Liste gerade zeigt – To-dos als Liste, Mängel als Mängelliste, alles als Excel
    // ein „Drucken“ (Wunsch 05.12.2026: Gleiches zusammenfassen) – was gedruckt wird, entscheidet das Menü: To-do-Liste oder Mängelliste
    ...(todoIds().length || maengel().length ? [{ titel: 'Drucken', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: (e: MouseEvent) => {
      const punkte = [...(todoIds().length ? [{ titel: `To-do-Liste (${todoIds().length})`, tun: () => verzeichnisDrucken('post.todoliste', [{ titel: 'Die To-dos der Liste', ids: todoIds(), filter: filterText() }]) }] : []),
        ...(maengel().length ? [{ titel: `Mängelliste (${maengel().length})`, tun: () => verzeichnisDrucken('bautagebuch.maengelliste', [{ titel: 'Die offenen Mängel der Liste', ids: maengel(), filter: `offen · ${filterText()}` }]) }] : [])];
      if (punkte.length === 1) punkte[0]!.tun(); else zeigeMenueUnter(e.currentTarget as Element, punkte); } }] : []),
    { titel: 'Excel', zeichen: 'export', gruppe: 'Ausgabe', rechts: true, tun: excelAusgeben },
    // Import neben Excel (Wunsch 19.12.2026): die To-dos stehen hier – derselbe Import wie im Verlauf, das gewählte Projekt als Vorgabe
    ...(darf('aufgabe', 'schreiben') ? [{ titel: 'Import To-dos …', zeichen: 'import', gruppe: 'Ausgabe', rechts: true, tun: () => todosEinlesen(projekt() ?? null) }] : []),
    // Regeln (17.12.2026): der Assistent jederzeit neu aufrufbar
    { titel: 'Regeln …', zeichen: 'einstellungen', gruppe: 'Regeln', rechts: true, hilfe: 'Was „Alles offen“ zeigt und wie du davon erfährst – Schritt für Schritt', tun: () => regelAssistent('ich') },
  ]));
  return (
    <div class="alles-offen">
      <div class="nv-kopf">
        {/* der Umschalter Projekt/Alle steht vorn: die Filter dahinter werden mit der Wahl mehr oder weniger – er springt so nicht weg (08.12.2026) */}
        <div class="auswahl segment klein ao-umfang" role="radiogroup" aria-label="Welche Projekte">
          <Show when={projektId()}><button type="button" role="radio" aria-checked={nurProjekt()} classList={{ aktiv: nurProjekt() }} onClick={() => umfangSetzen('projekt')}>{String(sicht.projekt?.[projektId()!]?.werte.nummer || verweisname('projekt', projektId()!))}</button></Show>
          <button type="button" role="radio" aria-checked={wirksam() === 'meine'} classList={{ aktiv: wirksam() === 'meine' }} title="Vorschläge aus den Projekten, an denen du mitarbeitest – deine To-dos alle" onClick={() => umfangSetzen('meine')}>Meine Projekte</button>
          <button type="button" role="radio" aria-checked={umfang() === 'alle'} classList={{ aktiv: umfang() === 'alle' }} onClick={() => umfangSetzen('alle')}>Alle Projekte</button></div>
        <Show when={filterWahl().length > 1}><div class="auswahl klein" role="radiogroup" aria-label="Was zeigen">   {/* nur „Alle“ – nichts zu wählen */}
          <For each={filterWahl()}>{(f) => <button type="button" role="radio" aria-checked={aktiv() === f.k} classList={{ aktiv: aktiv() === f.k }}
            onClick={() => { setFilter(f.k); merken('post.offen.filter', f.k); }}>{f.titel} {imUmfang().filter((x) => passtFilter(x, f.k)).length}</button>}</For></div></Show>
      </div>
      <div class="ao-zwei" classList={{ 'ao-je-projekt': jeProjekt() }} style={{ '--vorschlag-b': `${vorschlagB()}px` }}>
        <section class="ao-spalte" classList={{ ziel: zielLinks() }} aria-label="Vorschläge"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-todo')) { e.preventDefault(); setZielLinks(true); } }} onDragLeave={() => setZielLinks(false)} onDrop={zurueckFallen}>
          <RegelnHinweis />
          <h2 class="ao-spalte-kopf">Vorschläge <small class="still-text">{geteilt().vorschlaege.length} · was das Bauportal findet – herüberziehen, später oder ausblenden</small></h2>
          <div class="ao-liste" role="list">
            <For each={gruppen()} fallback={<p class="still-text">Keine Vorschläge.</p>}>{(g) => <>
              <h3 class="ao-gruppe" classList={{ rot: g.rot }}>{g.titel} · {g.punkte.length}</h3>
              <For each={g.punkte}>{(x) => <OffenZeile x={x} mitProjekt={!jeProjekt()} kompakt={jeProjekt()} gewaehlt={offenWahl()?.key === x.key} onKlick={() => waehle(x)}
                onUebernehmen={darf('aufgabe', 'schreiben') ? () => rueber(x) : undefined} />}</For>
            </>}</For>
            <Erledigt punkte={erledigt().vorschlaege} mitProjekt kompakt={jeProjekt()} onKlick={waehle} />
          </div>
        </section>
        <Show when={jeProjekt()}><Griff titel="Breite der Vorschläge" dezent wert={vorschlagB()} min={220} max={900} werk={360} richtung={1} onWert={setVorschlagB} onFertig={(w) => merken('post.offen.vorschlagbreite', w)} /></Show>
        <section class="ao-spalte ao-todos" classList={{ ziel: ziel(), 'mit-anderen': andere().length > 0 }} style={{ '--ao-meine-h': `${meineH()}px` }} aria-label="Meine To-dos"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-offen')) { e.preventDefault(); setZiel(true); } }} onDragLeave={() => setZiel(false)} onDrop={fallen}>
          <h2 class="ao-spalte-kopf">Meine To-dos <Show when={darf('aufgabe', 'schreiben')}><button type="button" class="ao-plus" title="Neue To-do" aria-label="Neue To-do" onClick={() => neueTodoOeffnen(projektId() ?? null)}><Zeichen name="neu" /></button></Show> <small class="still-text">{geteilt().todos.filter((x) => x.art !== 'warte').length} · nur was du anlegst oder herüberziehst</small></h2>
          <Show when={jeProjekt()} fallback={<div class="ao-liste ao-meine" role="list">
            <For each={todoGruppen()} fallback={<p class="still-text">{aktiv() === 'warte' ? 'Du wartest auf nichts.' : 'Noch keine To-dos – einen Vorschlag von links herüberziehen oder oben anlegen.'}</p>}>{(g) => <>
              <h3 class="ao-gruppe" classList={{ rot: g.rot }}>{g.titel} · {g.punkte.length}</h3>
              <For each={g.punkte}>{(x) => <OffenZeile x={x} mitProjekt gewaehlt={p.gewaehlt() === x.ziel.id} onKlick={() => waehle(x)}
                onZurueck={darf('aufgabe', 'schreiben') && ausVorschlag(x) ? () => { if (p.gewaehlt() === x.ziel.id) p.onWahl(null); zuDenVorschlaegen(x.ziel.id); } : undefined} />}</For>
            </>}</For>
            <Erledigt punkte={erledigt().todos} mitProjekt onKlick={waehle} />
          </div>}>
            <div class="ao-kaesten ao-meine">
              <For each={kaesten()} fallback={<p class="still-text">Noch keine To-dos.</p>}>{(k) => (
                <section class="ao-kasten" aria-label={k.titel} classList={{ ziel: kastenZiel() === k.k }}
                  onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-todo-projekt')) { e.preventDefault(); e.stopPropagation(); setKastenZiel(k.k); } }}
                  onDragLeave={(e) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node)) setKastenZiel(null); }}
                  onDrop={(e) => { const id = e.dataTransfer?.getData('text/x-bp-todo-projekt'); if (!id) return; e.preventDefault(); e.stopPropagation(); setKastenZiel(null); inProjekt(id, k.k); }}><h3 class="ao-kasten-kopf" classList={{ rot: k.rot }}>{k.titel} <small class="still-text">{k.punkte.length}</small>
                  <Show when={darf('aufgabe', 'schreiben')}><button type="button" class="ao-plus" title={`Neue To-do: ${k.titel}`} aria-label={`Neue To-do: ${k.titel}`} onClick={() => neueTodoOeffnen(k.k || null)}><Zeichen name="neu" /></button></Show></h3>
                  <div class="ao-liste" role="list">
                    <For each={k.punkte}>{(x) => <OffenZeile x={x} gewaehlt={p.gewaehlt() === x.ziel.id} onKlick={() => waehle(x)}
                      umziehbar={darf('aufgabe', 'schreiben') && x.ziel.objekt === 'aufgabe' && !ausVorschlag(x) && kaesten().length > 1}
                      onZurueck={darf('aufgabe', 'schreiben') && ausVorschlag(x) ? () => { if (p.gewaehlt() === x.ziel.id) p.onWahl(null); zuDenVorschlaegen(x.ziel.id); } : undefined} />}</For>
                    <Erledigt punkte={k.erledigt} onKlick={waehle} />
                  </div></section>)}</For>
            </div>
          </Show>
          <Show when={andere().length}>
            {/* Trenner (Wunsch 18.12.2026): die Höhe der eigenen To-dos über den To-dos anderer ziehen – gemerkt */}
            <Griff titel="Höhe von „Meine To-dos“" dezent waagerecht wert={meineH()} min={80} max={1200} werk={260} richtung={1} onWert={setMeineH} onFertig={(w) => merken('post.offen.meinehoehe', w)} />
            <h2 class="ao-spalte-kopf ao-andere-kopf">To-dos anderer <small class="still-text">{andere().length} · zu Projekten, die du siehst, und was dir jemand zeigt – abhaken nur die Zuständigen</small></h2>
            <div class="ao-kaesten ao-andere">
              <For each={andereKaesten()}>{(k) => (
                <section class="ao-kasten" aria-label={`To-dos anderer: ${k.titel}`}><h3 class="ao-kasten-kopf" classList={{ rot: k.rot }}>{k.titel} <small class="still-text">{k.punkte.length}</small></h3>
                  <div class="ao-liste" role="list"><For each={k.punkte}>{(x) => <OffenZeile x={x} gewaehlt={p.gewaehlt() === x.ziel.id} onKlick={() => waehle(x)} />}</For></div>
                </section>)}</For>
            </div>
          </Show>
        </section>
      </div>
    </div>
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
          <Show when={w().ziel.objekt === 'eingang' && darf('eingang', 'schreiben') && mailVorgang(w().ziel.id)}>{(v) => (
            <p class="ao-vorschlag"><button type="button" class="knopf" title={`Vorschlag: ${v().grund}`}
              onClick={() => ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: w().ziel.id, werte: { vorgang: v().id } }, `Mail zum Vorgang „${v().betreff}“`)}>
              Zum Vorgang: {v().betreff}{v().datum ? ` (${datumText(v().datum)})` : ''}</button> <small class="still-text">{v().grund}</small></p>)}</Show>
          <Show when={w().ziel.objekt === 'eingang' && sicht.eingang?.[w().ziel.id]?.werte.vorgang}>{(vg) => (
            <p class="still-text">Gehört zu Vorgang <button type="button" class="verweis-knopf" onClick={() => springeZu('postvorgang', String(vg()), { projekt: w().projekt || null, modul: 'post', ansicht: 'vorgaenge' })}>
              {verweisname('postvorgang', String(vg()))}</button></p>)}</Show>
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
/** Stellschrauben fürs kleine Fenster (Widget, 05.12.2026): nurTodos – nur „Meine To-dos“; anzahl – so viele je Liste; oeffnen – wohin ein Klick führt; kopf – zusätzlich rechts im Kopf */
export function ZuTun(p: { onAlle: () => void; oben?: JSX.Element; nurTodos?: boolean; anzahl?: number; oeffnen?: (x: OffenPunkt) => void; kopf?: JSX.Element }): JSX.Element {
  const auf = (x: OffenPunkt) => (p.oeffnen ?? punktOeffnen)(x), n = () => p.anzahl ?? 5;
  const offen = createMemo(() => offenePunkte(null).filter((x) => x.art !== 'warte'));
  const geteilt = createMemo(() => teilen(offen(), lebende('aufgabe')));
  const faellig = () => offen().filter((x) => x.faellig && x.faellig <= heute()).length;
  const [ziel, setZiel] = createSignal(false);
  const fallen = (e: DragEvent) => { e.preventDefault(); setZiel(false); const k = e.dataTransfer?.getData('text/x-bp-offen'); const x = k ? offen().find((y) => y.key === k) : undefined; if (x) inMeineTodos(x); };
  return (
    <Show when={darf('aufgabe', 'lesen')}>
      <section class="zutun" aria-label="Zu tun">
        <div class="zutun-kopfzeile"><button type="button" class="zutun-kopf" onClick={() => p.onAlle()}><h2>{p.nurTodos ? 'Meine To-dos' : 'Zu tun'}</h2>
          <span class="still-text">{faellig() ? `${faellig()} fällig · ` : ''}{p.nurTodos ? geteilt().todos.length : offen().length} offen – alles zeigen ›</span></button>{p.kopf}</div>
        {p.oben}
        <div class="ao-liste zutun-todos" classList={{ ziel: ziel() }} role="list" aria-label="Meine To-dos"
          onDragOver={(e) => { if (e.dataTransfer?.types.includes('text/x-bp-offen')) { e.preventDefault(); setZiel(true); } }} onDragLeave={() => setZiel(false)} onDrop={fallen}>
          {/* ＋ wie in „Alles offen“ (05.12.2026): kleines Fenster mit Projektwahl, das aktuelle vorgewählt */}
          <h3 class="ao-gruppe"><Show when={!p.nurTodos}>Meine To-dos · {geteilt().todos.length} </Show><Show when={darf('aufgabe', 'schreiben')}><button type="button" class="ao-plus" title="Neue To-do" aria-label="Neue To-do"
            onPointerDown={(e) => e.stopPropagation()} onClick={() => neueTodoOeffnen(projektId() ?? null)}><Zeichen name="neu" /></button></Show></h3>
          <For each={naechste(geteilt().todos, heute(), n())} fallback={<p class="still-text">Keine – einen Vorschlag mit → oder per Drag & Drop hierher holen.</p>}>{(x) => <OffenZeile x={x} mitProjekt onKlick={() => auf(x)}
            onZurueck={darf('aufgabe', 'schreiben') && ausVorschlag(x) ? () => zuDenVorschlaegen(x.ziel.id) : undefined} />}</For>   {/* − wie in „Alles offen“ (Wunsch 07.12.2026) */}
        </div>
        <Show when={!p.nurTodos && geteilt().vorschlaege.length}>
          <div class="ao-liste" role="list" aria-label="Vorschläge">
            <h3 class="ao-gruppe">Vorschläge · {geteilt().vorschlaege.length}</h3>
            <For each={naechste(geteilt().vorschlaege, heute(), n())}>{(x) => <OffenZeile x={x} mitProjekt onKlick={() => auf(x)} onUebernehmen={darf('aufgabe', 'schreiben') ? () => void inMeineTodos(x) : undefined} />}</For>
          </div>
        </Show>
      </section>
    </Show>
  );
}

/** Kleines Fenster immer im Vordergrund (05.12.2026): „Zu tun“ oder „Meine To-dos“ als eigenes, schmales Fenster (Bild-im-Bild von Edge und
 *  Chrome – bleibt über allen Programmen); darin das Bauportal mit ?mini=… – ein Klick auf einen Punkt öffnet ihn als Karte im eigenen Fenster. */
export async function kleinesFenster(art: 'zutun' | 'todos'): Promise<void> {
  const pip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
  if (!pip) { fensterNebenan(`/?mini=${art}`, `bauportal-${art}`, { b: 380, h: 620 }); return; }   // ohne Bild-im-Bild: ein kleines Fenster
  const w = await pip.requestWindow({ width: 380, height: 620 });
  w.document.body.style.margin = '0';
  const f = w.document.createElement('iframe');
  f.src = `/?mini=${art}`; f.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
  w.document.body.append(f);
}
/** Inhalt des kleinen Fensters */
export function MiniListe(p: { art: 'zutun' | 'todos' }): JSX.Element {
  const portal = () => window.open('/?app=post&ansicht=offen', 'bauportal');
  return <div class="mini-liste"><ZuTun nurTodos={p.art === 'todos'} anzahl={20} onAlle={portal} oeffnen={(x) => fensterNebenan(`/?karte=${x.ziel.objekt}:${x.ziel.id}`, `bauportal-karte-${x.ziel.id}`, { b: 560, h: 760 })} /></div>;
}

// ———————————————————————— Hinweis in „Alles offen“ ————————————————————————

/** Oben in „Alles offen“: solange die Regeln nicht eingerichtet sind (dann ist die Liste leer), oder wenn das Büro die Vorlage danach geändert hat */
export function RegelnHinweis(): JSX.Element {
  const ein = () => eingerichtetVon(offenDaten());
  const geaendert = () => ein() && freigabe() > eingerichtetAm();
  return <>
    <Show when={!ein()}>
      <div class="ra-hinweis" role="note">
        <b>Hier erscheint, was du erledigen sollst.</b>
        <Show when={freigabe()} fallback={<Show when={darf('zutun_regel', 'schreiben')} fallback={<p>Das Büro richtet die Regeln gerade ein. Bis dahin stehen hier deine eigenen Aufgaben und Erinnerungen.</p>}>
          <p>Noch gibt es keine Bürovorlage. Richte sie Schritt für Schritt ein und gib sie frei – danach richtet jede Person ihre Regeln ein.</p>
          <button type="button" class="knopf haupt" onClick={() => regelAssistent('buero')}>Bürovorlage einrichten …</button></Show>}>
          <p>Noch sind keine Regeln eingerichtet. Der Assistent fragt dich Schritt für Schritt, was du sehen willst – vorausgefüllt mit der Vorlage des Büros. Selbst angelegte Aufgaben und Erinnerungen stehen weiter da.</p>
          <button type="button" class="knopf haupt" onClick={() => regelAssistent('ich')}>Regeln einrichten …</button>
        </Show>
      </div>
    </Show>
    <Show when={geaendert()}>
      <p class="ra-hinweis klein" role="note">Das Büro hat die Vorlage am {datumText(freigabe())} geändert. <button type="button" class="verweis-knopf" onClick={() => regelAssistent('ich')}>Meine Regeln ansehen …</button></p>
    </Show>
  </>;
}
