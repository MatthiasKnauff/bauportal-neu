// Mailclient in Post & Vorgänge (Mock „Mailclient im Bauportal“, MC-1 … MC-6 vom 10.12.2026): links die Postfächer (das allgemeine vorn,
// Posteingang und Gesendet) und was im Postausgang noch zurückholbar ist, in der Mitte die Mails, rechts die gewählte zum Lesen und das
// Schreiben. Text und Anhänge holt der Server beim Öffnen (server/mailclient.ts); gelesen/ungelesen gilt je Person.
import { Registerleiste, registerUnter, type Register } from './baukasten/registerleiste';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { MailText } from './baukasten/mailtext';
import { Menueleiste, type Knopf } from './baukasten/menueleiste';
import { Detailkarte } from './baukasten/detailkarte';
import { htmlText } from '../kern/xml';
import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, untrack, type JSX } from 'solid-js';
import { Schwebefenster } from './baukasten/schwebefenster';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { feldtext } from '../kern/druck';
import type { Feld } from '../kern/modell';
import { FeldEingabe } from './baukasten/feld';
import type { Mitte } from './baukasten/anpassung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Auswahlleiste, Haken, auswahlAnlegen, auswahlKlick, auswahlMenue, type AuswahlBefehl } from './baukasten/auswahl';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { VerwerfenFrage } from './baukasten/dialog';
import { projektId, projektName, setProjektId } from './projekt';
import { ablageZiel, dokumenteAblegen, setAblageZiel } from './dokumentablage';
import { partnerAdresse } from './freigaben';
import { anhaengeVon } from '../module/verwaltung/versand';
import { Zeichen } from './baukasten/zeichen';
import { woerter } from './baukasten/schlagworte';
import { zeigeMenue } from './baukasten/kontextmenue';
import { ausfuehren, ausfuehrenMehrere, lebende, rueckgaengig, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { PostVerlauf, VERLAUF_ARTEN, alleProjekte, verlaufPasst, verlaufZeilen, type VerlaufArt } from './post';

type Postfach = { id: string; adresse: string; eigen: boolean; senden: boolean };
type Inhalt = { text: string; anhaenge: { id: string; name: string; groesse: number }[]; an: string[]; cc: string[]; nurVorschau: boolean };
type Gesendet = { id: string; an: string; betreff: string; zeit: string; vorschau: string };
/** Eine Mail direkt aus dem Posteingang des Postfachs (auch ohne Eintrag im Posteingang des Bauportals). */
type Live = { id: string; gelesen?: boolean; verlauf?: string | null; projekt?: string | null; grund?: string | null; quelle: string | null; von: string; vonName: string; betreff: string; zeit: string; vorschau: string; anhaenge: string; link: string; postfach: string };
/** Rechts gewählt, ohne Eintrag im Bauportal: eine gesendete Mail oder eine aus dem Posteingang, noch keinem Projekt zugeordnet. */
type Direkt = { pf: string; art: 'Gesendet' | 'Posteingang'; mid: string; kopf: string; betreff: string; zeit: string; live?: Live };
/** Eine angehängte Datei (server/maildatei.ts): als Anhang mit der Mail oder als Link übers Partnerportal */
export interface MailDatei { id: string; name: string; groesse: number; link: boolean }
export interface Entwurf { an: string; cc: string; betreff: string; text: string; html?: string; von: string; projekt?: string; bezug?: string; dateien?: MailDatei[] }
/** ab hier fragt der Mailclient: Link oder Anhang (wie server/maildatei.ts) */
const ANHANG_GRENZE = 25 * 1024 * 1024, DATEI_HOECHSTENS = 250 * 1024 * 1024;
const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: b < 10 * 1024 * 1024 ? 1 : 0 })} MB`;

// erst, wenn jemand angemeldet ist (je Anmeldung neu)
const [postfaecher] = createResource(() => zustand()?.benutzer?.id, () => ruf<{ postfaecher: Postfach[] }>('/api/mail/postfaecher').then((r) => r.postfaecher, (e) => { fehlerMelden(e); return [] as Postfach[]; }));
// gewählt: „ein:<Adresse>“ (Posteingang) oder „aus:<Postfach>“ (Gesendet); leer = das erste Postfach
const [ordner, setOrdner] = createSignal('');
const [entwurf, setEntwurf] = createSignal<Entwurf | null>(null);
const [direktWahl, setDirektWahl] = createSignal<Direkt | null>(null);
// der geladene Text der gewählten Mail (rechts) – für das Zitat beim Antworten, ohne ihn ein zweites Mal zu holen
const [gelesen, setGelesen] = createSignal<{ id: string; i: Inhalt } | null>(null);
/** Gelesen/ungelesen der Mails ohne Eintrag, hier schon geändert (bis der Posteingang neu geholt ist) */
const [liveGelesen, setLiveGelesen] = createSignal<Record<string, boolean>>({});
const [nachProjekten, setNachProjekten] = createSignal(holen('bp.mails.nachprojekten', false));
// Projekte als Register über dem Posteingang (Entscheidung 17.12.2026, Variante B): „alle“, „-“ = ohne Projekt oder ein Projekt (gemerkt);
// „Nur dieses Projekt“ (16.12.2026) wählt das Register des oben gewählten Projekts. Die Reihe der Projekt-Register stellt man per Drag & Drop um (gemerkt).
const [projektReiter, setProjektReiter] = createSignal<string>(holen('bp.mails.reiter', 'alle'));
const reiterWaehlen = (id: string) => { setProjektReiter(id); merken('bp.mails.reiter', id); };
const [reiterReihe, setReiterReihe] = createSignal<string[]>(holen('bp.mails.reiterreihe', []));
/** Register für Projekte mit Mails der letzten 30 Tage; Projekte mit nur älteren Mails stehen unter „weitere …“ (Entscheidung 17.12.2026) */
const REITER_TAGE = 30;
const [zu, setZu] = createSignal<Record<string, boolean>>(holen('bp.mails.zu', {}));
/** Schreiben (Antworten, Weiterleiten, neue Mail) als Pop-up – oder, wenn so umgestellt (gemerkt), rechts unter der Mail (Wunsch 12.12.2026) */
const [schreibenRechts, setSchreibenRechts] = createSignal(holen('bp.mails.schreibenrechts', false));
/** „gelesen“ beim Öffnen von selbst – oder nur über den Knopf (Mein Konto → Posteingang, Wunsch 17.12.2026); der Server richtet sich nach derselben Einstellung */
const gelesenVonSelbst = () => sicht.benutzer?.[ich().id]?.werte.mail_gelesen !== 'knopf';
const liveIstGelesen = (l: Live) => liveGelesen()[l.id] ?? l.gelesen === true;
/** Gelesen/ungelesen setzen (je Person): mit Eintrag im Bauportal am Eintrag, sonst direkt im Postfach. */
const gelesenSetzen = (x: { z: Zeile } | { l: Live }, an: boolean) => {
  if ('z' in x) ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: x.z.id, werte: { gelesen: an } }, an ? 'Mail gelesen' : 'Mail ungelesen');
  else void ruf('/api/mail/gelesen', { mail: x.l.id, gelesen: an }).then(() => setLiveGelesen((g) => ({ ...g, [x.l.id]: an })), fehlerMelden);
};
const aktuell = () => ordner() || (postfaecher()?.[0] ? `ein:${postfaecher()![0]!.adresse}` : '');
const zeitText = (z: unknown) => feldtext({ name: 'zeit', titel: '', art: 'zeitpunkt' }, String(z ?? ''), () => '');
const vonText = (m: Zeile) => String(m.werte.von_name || m.werte.von || '');
const signatur = () => { const s = String(sicht.benutzer?.[ich().id]?.werte.mailsignatur ?? '').trim(); return s ? `\n\n${s}` : ''; };
const zeitVon = (x: { z: Zeile } | { l: Live }) => ('z' in x ? String(x.z.werte.zeit ?? '') : x.l.zeit);
const pfVon = (adresse: string) => postfaecher()?.find((p) => p.adresse === adresse)?.id;
/** Eine Mail aus dem Postfach wie einen Eintrag – für Antworten und Weiterleiten. */
const alsZeile = (l: Live): Zeile => ({ id: '', werte: { von: l.von, von_name: l.vonName, betreff: l.betreff, zeit: l.zeit, vorschau: l.vorschau, postfach: l.postfach } } as unknown as Zeile);
const standardVon = () => postfaecher()?.find((p) => p.senden)?.id ?? 'buero';

/** Eine Mail als To-do (Wunsch 10.12.2026 – auch aus dem Widget): Betreff als Titel, Absender und Vorschau als Notiz, die Mail bekommt das To-do. */
export function todoAusMail(m: Zeile): void {
  if (m.werte.aufgabe && sicht.aufgabe?.[String(m.werte.aufgabe)]) { hinweis('Zu dieser Mail gibt es schon ein To-do.'); return; }
  const id = neueKennung();
  ausfuehrenMehrere([
    { objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: String(m.werte.betreff ?? 'Mail').slice(0, 200), projekt: m.werte.projekt ?? null, personen: ich().id, von: ich().id,
      notiz: `Mail von ${vonText(m)} (${zeitText(m.werte.zeit)}):\n${String(m.werte.vorschau ?? '')}` } },
    { objekt: 'eingang', art: 'aendern', objektId: m.id, werte: { aufgabe: id } },
  ], 'To-do aus der Mail');
  hinweis('To-do angelegt – steht unter „Alles offen“.');
}

/** Antworten, allen antworten, weiterleiten: der Entwurf mit Zitat. */
function antwort(m: Zeile, art: 'antworten' | 'allen' | 'weiter', i?: Inhalt): Entwurf {
  const b = String(m.werte.betreff ?? ''), mein = new Set([String(m.werte.postfach ?? '').toLowerCase(), String(sicht.benutzer?.[ich().id]?.werte.email ?? '').toLowerCase()]);
  const zitat = `\n\n----- Ursprüngliche Nachricht -----\nVon: ${vonText(m)} <${String(m.werte.von ?? '')}>\nGesendet: ${zeitText(m.werte.zeit)}\nBetreff: ${b}\n\n${i?.text ?? String(m.werte.vorschau ?? '')}`;
  const weitere = art === 'allen' ? [...(i?.an ?? []), ...(i?.cc ?? [])].filter((a) => !mein.has(a.toLowerCase()) && a.toLowerCase() !== String(m.werte.von ?? '').toLowerCase()) : [];
  return { an: art === 'weiter' ? '' : String(m.werte.von ?? ''), cc: weitere.join(', '), betreff: `${art === 'weiter' ? 'WG' : 'AW'}: ${b.replace(/^((AW|WG|RE|FW|Fwd):\s*)+/i, '')}`,
    text: signatur() + zitat, von: standardVon(), projekt: m.werte.projekt ? String(m.werte.projekt) : undefined, ...(m.id ? { bezug: m.id } : {}) };
}

/** Arten unter „Mails“ (ohne Erinnerungen und To-dos – die stehen unter „Alles offen“, Entscheidung 15.12.2026) */
const ARTEN_UNTER_MAILS = VERLAUF_ARTEN.filter((a) => a.k !== 'alle' && a.k !== 'eingegangen' && a.k !== 'entwurf');
const imProjekt = (pr: unknown) => alleProjekte() || !projektId() || pr === projektId();
export function MailsLinks(_: Mitte): JSX.Element {
  const zeilenJeArt = createMemo(() => verlaufZeilen(imProjekt, []));
  const artZahl = (k: VerlaufArt) => zeilenJeArt().filter((z) => verlaufPasst(z, k)).length;
  const [jetzt, setJetzt] = createSignal(Date.now());
  const t = setInterval(() => setJetzt(Date.now()), 15000); onCleanup(() => clearInterval(t));
  // im Postausgang, noch nicht hinaus (MC-3 C): zurückholen = aus dem Postausgang nehmen und wieder zum Bearbeiten öffnen
  const wartend = createMemo(() => lebende('nachricht').filter((n) => n.werte.stand === 'wartet' && n.werte.senden_ab && Date.parse(String(n.werte.senden_ab)) > jetzt()));
  const zurueck = (n: Zeile) => {
    ausfuehren({ objekt: 'nachricht', art: 'loeschen', objektId: n.id }, 'Mail zurückgeholt');
    // wie geschrieben: Text, Format, Bezug und die angehängten Dateien (die Links stehen im Text)
    const q = String(n.werte.quelle ?? ''), dateien = anhaengeVon(n.werte).flatMap((a) => (a.art === 'maildatei' ? [{ id: a.id, name: a.name, groesse: 0, link: false }] : []));
    setEntwurf({ an: String(n.werte.an ?? ''), cc: String(n.werte.cc ?? ''), betreff: String(n.werte.betreff ?? ''), text: String(n.werte.text ?? ''), ...(n.werte.html ? { html: String(n.werte.html) } : {}),
      von: String(n.werte.postfach || 'buero'), projekt: n.werte.projekt ? String(n.werte.projekt) : undefined, ...(q.startsWith('eingang|') ? { bezug: q.slice(8) } : {}), ...(dateien.length ? { dateien } : {}) });
  };
  const ungelesen = (adr: string) => lebende('eingang').filter((m) => String(m.werte.postfach ?? '').toLowerCase() === adr && m.werte.gelesen !== true).length;
  return (
    <nav class="ml-links" aria-label="Postfächer">
      <For each={postfaecher() ?? []} fallback={<p class="still-text klein-text">Für dich ist noch kein Postfach eingerichtet (Mein Konto → Postfach).</p>}>{(p) => <>
        <button type="button" class="ml-ordner" classList={{ an: aktuell() === `ein:${p.adresse}` }} onClick={() => { setOrdner(`ein:${p.adresse}`); setDirektWahl(null); }}>
          <span>{p.adresse} · Posteingang</span><Show when={ungelesen(p.adresse)}><b>{ungelesen(p.adresse)}</b></Show></button>
        <button type="button" class="ml-ordner" classList={{ an: aktuell() === `aus:${p.id}` }} onClick={() => { setOrdner(`aus:${p.id}`); setDirektWahl(null); }}><span>{p.adresse} · Gesendet</span></button>
      </>}</For>
      {/* je Art (Wunsch 15.12.2026): der Schriftverkehr unter „Mails“ – ein Klick zeigt in der Mitte nur diese Art (wie im Verlauf: dieses oder alle Projekte) */}
      <small class="ml-ueber">Nach Art{alleProjekte() ? ' · alle Projekte' : ''}</small>
      <For each={ARTEN_UNTER_MAILS}>{(a) => <button type="button" class="ml-ordner" classList={{ an: aktuell() === `art:${a.k}` }} onClick={() => { setOrdner(`art:${a.k}`); setDirektWahl(null); }}>
        <span>{a.titel}</span><Show when={artZahl(a.k)}><small>{artZahl(a.k)}</small></Show></button>}</For>
      <Show when={wartend().length}>
        <small class="ml-ueber">Postausgang – noch zurückholbar</small>
        <For each={wartend()}>{(n) => <div class="ml-wartet"><span>„{String(n.werte.betreff ?? '')}“ geht um {zeitText(n.werte.senden_ab).slice(-5)} hinaus</span>
          <button type="button" class="knopf klein" onClick={() => zurueck(n)}>zurückholen</button></div>}</For>
      </Show>
    </nav>
  );
}

export function MailsMitte(m: Mitte): JSX.Element {
  return <Show when={aktuell().startsWith('art:') ? aktuell().slice(4) as VerlaufArt : null} keyed fallback={<MailListe {...m} />}>
    {(k) => <PostVerlauf {...m} fest={() => ({ ...m.fest(), projekt: projektId() ?? null })} festArt={k} mailZeigen={mailImFenster} />}</Show>;
}
function MailListe(m: Mitte): JSX.Element {
  const [gesendet, { refetch }] = createResource(() => (aktuell().startsWith('aus:') ? aktuell().slice(4) : null), (pf) => ruf<{ mails: Gesendet[] }>(`/api/mail/gesendet?pf=${encodeURIComponent(pf)}`).then((r) => r.mails, (e) => { fehlerMelden(e); return [] as Gesendet[]; }));
  // der ganze Posteingang aus dem Postfach (Wunsch 10.12.2026); Mails mit Eintrag im Bauportal (Projekt, gelesen, erledigt) zeigen diesen
  const [eingangLive, { refetch: eingangNeu }] = createResource(() => (aktuell().startsWith('ein:') ? pfVon(aktuell().slice(4)) : undefined),
    (pf) => ruf<{ mails: Live[] }>(`/api/mail/posteingang?pf=${encodeURIComponent(pf)}`).then((r) => r.mails, (e) => { fehlerMelden(e); return [] as Live[]; }));
  type Eintrag = { z: Zeile } | { l: Live };
  const projektVon = (x: Eintrag) => String(('z' in x ? x.z.werte.projekt : x.l.projekt) ?? '');
  const alleMails = createMemo((): Eintrag[] => {
    if (!aktuell().startsWith('ein:')) return [];
    const eintraege = m.zeilen().filter((z) => String(z.werte.postfach ?? '').toLowerCase() === aktuell().slice(4));
    const nachMail = new Map(eintraege.map((z) => [String(z.werte.mail_id ?? ''), z]));
    const live = eingangLive() ?? [], dabei = new Set(live.map((l) => l.id));
    return [...live.map((l): Eintrag => (nachMail.has(l.id) ? { z: nachMail.get(l.id)! } : { l })), ...eintraege.filter((z) => !dabei.has(String(z.werte.mail_id ?? ''))).map((z): Eintrag => ({ z }))]
      .sort((a, b) => zeitVon(b).localeCompare(zeitVon(a)));
  });
  const istNeu = (x: Eintrag) => ('z' in x ? x.z.werte.gelesen !== true : !liveIstGelesen(x.l));
  // die Register: „Alle“, „Ohne Projekt“, dann je Projekt – eigene Reihe zuerst, die übrigen nach ihrer neuesten Mail
  // die Register (Entscheidung 17.12.2026): „Alle“ und „Ohne Projekt“ fest vorn, dann je Projekt mit Mail in den letzten 30 Tagen – eigene Reihe zuerst,
  // die übrigen nach ihrer neuesten Mail; Projekte mit älteren Mails nur unter „weitere …“
  const reiterDaten = createMemo(() => {
    const je = new Map<string, Eintrag[]>();
    for (const x of alleMails()) { const pr = projektVon(x); je.set(pr, [...(je.get(pr) ?? []), x]); }
    const grenze = new Date(Date.now() - REITER_TAGE * 864e5).toISOString(), reihe = reiterReihe(), neueste = (id: string) => zeitVon(je.get(id)![0]!);
    const reg = (id: string, titel: string, l: Eintrag[]): Register => ({ id, titel, zahl: l.length, neu: l.filter(istNeu).length });
    const projekte = [...je.keys()].filter(Boolean), frisch = projekte.filter((id) => neueste(id) >= grenze);
    frisch.sort((a, b) => { const ia = reihe.indexOf(a), ib = reihe.indexOf(b);
      return ia >= 0 || ib >= 0 ? (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib) : neueste(b).localeCompare(neueste(a)); });
    return { register: [reg('alle', 'Alle', alleMails()), reg('-', 'Ohne Projekt', je.get('') ?? []), ...frisch.map((id) => reg(id, projektName(id), je.get(id)!))],
      weitere: projekte.filter((id) => neueste(id) < grenze).sort((a, b) => neueste(b).localeCompare(neueste(a))).map((id) => reg(id, projektName(id), je.get(id)!)) };
  });
  const register = () => reiterDaten().register;
  // ein gemerktes Projekt ohne Mails in diesem Postfach hat kein Register – dann gilt „Alle“
  const reiter = () => ([...register(), ...reiterDaten().weitere].some((r) => r.id === projektReiter()) ? projektReiter() : 'alle');
  const mails = createMemo(() => { const r = reiter(); return r === 'alle' ? alleMails() : alleMails().filter((x) => projektVon(x) === (r === '-' ? '' : r)); });
  const gewaehlt = () => (m.gewaehlt() ? sicht.eingang?.[m.gewaehlt()!] : undefined);
  // von außen gewählt (Widget, Suche): sein Posteingang
  createEffect(() => { const z = gewaehlt(), a = String(z?.werte.postfach ?? '').toLowerCase(); if (a && aktuell() !== `ein:${a}`) untrack(() => setOrdner(`ein:${a}`)); });
  const schreiben = darf('eingang', 'schreiben');
  createEffect(() => m.setKnoepfe([
    { titel: 'Neue Mail', zeichen: 'neu', gruppe: 'Neu', haupt: true, handyPlus: true, tun: () => { m.onWahl(null); setDirektWahl(null); setEntwurf({ an: '', cc: '', betreff: '', text: signatur(), von: standardVon() }); } },
    ...mailKnoepfe(gewaehlt, direktWahl),
    // Wunsch 11.12.2026: die Liste nach Projekten gegliedert (gemerkt) – „ohne Projekt“ zuerst, darunter je Projekt, die neueste Mail bestimmt die Folge
    { titel: 'Nur dieses Projekt', zeichen: 'filter', gruppe: 'Ansicht', an: !!projektId() && reiter() === projektId(), gesperrt: !projektId(), hilfe: projektId() ? `Nur Mails zu ${projektName(projektId()!)} zeigen` : 'Erst oben ein Projekt wählen',
      tun: () => reiterWaehlen(reiter() === projektId() ? 'alle' : projektId()!) },
    { titel: 'Nach Projekten', zeichen: 'projekte', gruppe: 'Ansicht', an: nachProjekten(), hilfe: 'Die Mails nach Projekten gliedern – ein Klick auf die Überschrift klappt ein Projekt zu', tun: () => { setNachProjekten(!nachProjekten()); merken('bp.mails.nachprojekten', nachProjekten()); } },
    // nach geänderten Regeln (16.12.2026): automatisch Zugeordnetes neu rechnen – von Hand Zugeordnetes bleibt; ein Schritt, Rückgängig
    { titel: 'Zuordnungen neu berechnen', zeichen: 'projekte', gruppe: 'Postfach', rechts: true, hilfe: 'Mails, die der Posteingang selbst einem Projekt zugeordnet hat, nach den heutigen Regeln neu zuordnen – von Hand Zugeordnetes bleibt',
      tun: () => void ruf<{ aenderungen: { id: string; projekt: string | null; grund: string }[]; geprueft: number }>('/api/eingang/neu-zuordnen', {}).then((r) => {
        if (!r.aenderungen.length) { hinweis(`${r.geprueft} automatisch zugeordnete Mails geprüft – alle stimmen nach den heutigen Regeln.`); return; }
        ausfuehrenMehrere(r.aenderungen.map((x) => ({ objekt: 'eingang', art: 'aendern' as const, objektId: x.id, werte: { projekt: x.projekt, grund: x.grund }, herkunft: 'posteingang' })), 'Zuordnungen neu berechnet');
        hinweis(`${r.aenderungen.length} von ${r.geprueft} Mails neu zugeordnet.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
      }, fehlerMelden) },
    { titel: 'Jetzt abrufen', zeichen: 'aktualisieren', gruppe: 'Postfach', rechts: true, tun: () => { if (aktuell().startsWith('aus:')) void refetch(); else void ruf<{ neu: number; fehler: string[] }>('/api/eingang/abrufen', {}).then((r) => { void eingangNeu(); hinweis(r.fehler.length ? r.fehler.join(' · ') : r.neu ? `${r.neu} neue Mail${r.neu === 1 ? '' : 's'}` : 'Keine neuen Mails.'); }, fehlerMelden); } },
  ]));
  const leer = () => <p class="still-text ml-leer">{eingangLive.loading ? 'Wird gelesen …' : 'Keine Mails in diesem Postfach.'}</p>;
  // Rechtsklick (Wunsch 12.12.2026): gelesen/ungelesen, dazu was die Menüleiste für eine Mail kann
  /** der schon geladene Text dieser Mail (fürs Zitat), wenn sie gerade rechts steht */
  const geladen = (x: Eintrag) => { const g = gelesen(); return g && g.id === ('z' in x ? x.z.id : `d:${x.l.quelle ?? x.l.id}`) ? g.i : undefined; };
  const istGelesen = (x: Eintrag) => ('z' in x ? x.z.werte.gelesen === true : liveIstGelesen(x.l));
  const menue = (e: MouseEvent, x: Eintrag) => { e.preventDefault();
    if (auswahl.anzahl() > 1 && auswahl.hat(schluessel(x))) { auswahlMenue(auswahl, befehle, e); return; }
    zeigeMenue(e, [
      ...(schreiben || !('z' in x) ? [{ titel: istGelesen(x) ? 'Als ungelesen markieren' : 'Als gelesen markieren', tun: () => gelesenSetzen(x, !istGelesen(x)) }] : []),
      { titel: 'Antworten', tun: () => setEntwurf(antwort('z' in x ? x.z : alsZeile(x.l), 'antworten', geladen(x))) },
      { titel: 'Weiterleiten', tun: () => setEntwurf(antwort('z' in x ? x.z : alsZeile(x.l), 'weiter', geladen(x))) },
      ...('z' in x && schreiben ? [{ titel: x.z.werte.erledigt === true ? 'Wieder offen' : 'Erledigt', tun: () => ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: x.z.id, werte: { erledigt: x.z.werte.erledigt !== true } }, x.z.werte.erledigt ? 'Mail wieder offen' : 'Mail erledigt') },
        { titel: 'To-do daraus', tun: () => todoAusMail(x.z) }] : []),
    ]); };
  // Mehrere Mails wählen (16.12.2026, wie in den Tabellen – Baustein Auswahl): Strg/Umschalt+Klick, die bisher gewählte zählt mit;
  // ab dann Haken an jeder Zeile, Befehle in der Leiste unten und im Kontextmenü
  const schluessel = (x: Eintrag) => ('z' in x ? x.z.id : `l:${x.l.quelle ?? x.l.id}`);
  const reihe = () => mails().map(schluessel);
  const auswahl = auswahlAnlegen();
  const jetzigeWahl = () => { const g = m.gewaehlt(), d = direktWahl(); return g ? mails().find((x) => 'z' in x && x.z.id === g) : d ? mails().find((x) => 'l' in x && (x.l.quelle ?? x.l.id) === d.mid) : undefined; };
  const mehrfach = (e: MouseEvent, x: Eintrag) => {
    if (!auswahl.anzahl() && (e.ctrlKey || e.metaKey || e.shiftKey)) { const j = jetzigeWahl(); if (j && j !== x) auswahl.umschalten(schluessel(j)); }
    return auswahlKlick(auswahl, e, schluessel(x), reihe);
  };
  const tasteKlick = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } };
  const gewaehlteEintraege = (ids: string[]) => mails().filter((x) => ids.includes(schluessel(x)));
  /** Mails einem Projekt zuordnen (leer: ohne Projekt) – über „Projekt zuordnen“ oder per Drag & Drop auf ein Register; ein Schritt, Rückgängig */
  const zuordnen = (l: Eintrag[], projekt: string) => {
    if (!l.length) return;
    const werte = { projekt: projekt || null, grund: projekt ? 'von Hand zugeordnet' : 'von Hand: ohne Projekt' };
    ausfuehrenMehrere(l.map((x) => ('z' in x ? { objekt: 'eingang', art: 'aendern' as const, objektId: x.z.id, werte } : eintragAus(x.l, werte))), `${l.length} Mails zugeordnet`);
    hinweis(`${l.length === 1 ? 'Mail' : `${l.length} Mails`} ${projekt ? `${projektName(projekt)} zugeordnet` : 'ohne Projekt'}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  // Drag & Drop auf ein Register (Wunsch 17.12.2026): die angefasste Mail – oder, ist sie mit anderen gewählt, alle gewählten – kommt in dieses Projekt
  const [ablage, setAblage] = createSignal<string | null>(null);
  const ziehen = (e: PointerEvent, x: Eintrag) => {
    if (!schreiben || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    zeilenZiehen<string>({ start: e, ids: () => (auswahl.hat(schluessel(x)) ? [...auswahl.ids()] : [schluessel(x)]),
      ziel: (ev) => { const r = registerUnter(ev); return r && r !== 'alle' ? r : null; }, onZug: (z) => setAblage(z ? z.ziel : null),
      onAblegen: (z) => zuordnen(gewaehlteEintraege(z.ids).filter((y) => projektVon(y) !== (z.ziel === '-' ? '' : z.ziel)), z.ziel === '-' ? '' : z.ziel) });
  };
  const befehle: AuswahlBefehl[] = [
    { titel: 'Als gelesen markieren', tun: (ids) => { for (const x of gewaehlteEintraege(ids)) gelesenSetzen(x, true); } },
    { titel: 'Als ungelesen markieren', tun: (ids) => { for (const x of gewaehlteEintraege(ids)) gelesenSetzen(x, false); } },
    ...(schreiben ? [{ titel: 'Erledigt', gesperrt: (ids: string[]) => (gewaehlteEintraege(ids).some((x) => 'z' in x) ? undefined : 'Nur Mails, die schon im Bauportal stehen'),
      tun: (ids: string[]) => { const z = gewaehlteEintraege(ids).flatMap((x) => ('z' in x ? [x.z] : []));
        ausfuehrenMehrere(z.map((q) => ({ objekt: 'eingang', art: 'aendern' as const, objektId: q.id, werte: { erledigt: true } })), `${z.length} Mails erledigt`);
        hinweis(`${z.length} Mails erledigt.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); } },
      { titel: 'Projekt zuordnen', menue: (ids: string[]) => [...(projektId() ? [{ wert: projektId()!, titel: projektName(projektId()!) }] : []), OHNE_PROJEKT]
        .map((o) => ({ titel: o.wert ? `Zu ${o.titel}` : 'Ohne Projekt', tun: () => zuordnen(gewaehlteEintraege(ids), o.wert) })) }] : []),
  ];
  const zeile = (x: Eintrag): JSX.Element => ('z' in x ? (
          <div role="button" tabindex="0" class="ml-zeile" onKeyDown={tasteKlick} onContextMenu={(e) => menue(e, x)} onPointerDown={(e) => ziehen(e, x)} classList={{ an: m.gewaehlt() === x.z.id, neu: x.z.werte.gelesen !== true, erledigt: x.z.werte.erledigt === true, markiert: auswahl.hat(schluessel(x)), 'mit-haken': auswahl.anzahl() > 0 }} onClick={(e) => { if (mehrfach(e, x)) return; setEntwurf(null); setDirektWahl(null); m.onWahl(x.z.id); }} onDblClick={() => setMailFenster({ z: x.z })}>
            <span class="ml-kopf"><b>{vonText(x.z)}</b><small>{zeitText(x.z.werte.zeit)}{x.z.werte.anhaenge ? ' · 📎' : ''}</small></span>
            <span class="ml-betreff">{String(x.z.werte.betreff ?? '(ohne Betreff)')}</span>
            <small class="ml-projekt" classList={{ ohne: !x.z.werte.projekt }}>{x.z.werte.projekt ? projektName(String(x.z.werte.projekt)) : 'ohne Projekt – zuordnen'}{x.z.werte.erledigt === true ? ' · erledigt ✓' : ''}</small>
            <Show when={x.z.werte.stichworte}><small class="ml-stichworte">{woerter(String(x.z.werte.stichworte)).map((w) => `#${w}`).join(' ')}</small></Show>
            <Show when={auswahl.anzahl() > 0}><Haken auswahl={auswahl} id={schluessel(x)} name={String(x.z.werte.betreff ?? 'Mail')} reihe={reihe} /></Show>
          </div>) : (
          <div role="button" tabindex="0" class="ml-zeile" onKeyDown={tasteKlick} onContextMenu={(e) => menue(e, x)} onPointerDown={(e) => ziehen(e, x)} onDblClick={() => { const d = direktWahl(); if (d) setMailFenster({ d }); }} classList={{ an: direktWahl()?.mid === (x.l.quelle ?? x.l.id), neu: !liveIstGelesen(x.l), markiert: auswahl.hat(schluessel(x)), 'mit-haken': auswahl.anzahl() > 0 }}
            onClick={(e) => { if (mehrfach(e, x)) return; m.onWahl(null); setEntwurf(null); setDirektWahl({ pf: pfVon(aktuell().slice(4)) ?? '', art: 'Posteingang', mid: x.l.quelle ?? x.l.id, kopf: `Von ${x.l.vonName || x.l.von} <${x.l.von}>`, betreff: x.l.betreff, zeit: x.l.zeit, live: x.l }); }}>
            <span class="ml-kopf"><b>{x.l.vonName || x.l.von}</b><small>{zeitText(x.l.zeit)}{x.l.anhaenge ? ' · 📎' : ''}</small></span>
            <span class="ml-betreff">{x.l.betreff || '(ohne Betreff)'}</span>
            <small class="ml-projekt" classList={{ ohne: !x.l.projekt }} title={x.l.grund ?? undefined}>{x.l.projekt ? projektName(x.l.projekt) : 'ohne Projekt – zuordnen'}</small>
            <Show when={auswahl.anzahl() > 0}><Haken auswahl={auswahl} id={schluessel(x)} name={x.l.betreff || 'Mail'} reihe={reihe} /></Show>
          </div>));
  // nach Projekten: „ohne Projekt“ zuerst (dort ist zu tun), dann die Projekte nach ihrer neuesten Mail
  const gruppen = createMemo(() => {
    const G = new Map<string, Eintrag[]>();
    for (const x of mails()) { const p = 'z' in x ? String(x.z.werte.projekt ?? '') : (x.l.projekt ?? ''); G.set(p, [...(G.get(p) ?? []), x]); }
    return [...G].map(([id, l]) => ({ id: id || '-', titel: id ? projektName(id) : 'Ohne Projekt', mails: l, neu: l.filter(istNeu).length }))
      .sort((a, b) => Number(b.id === '-') - Number(a.id === '-') || zeitVon(b.mails[0]!).localeCompare(zeitVon(a.mails[0]!)));
  });
  return (<>
    <Show when={aktuell().startsWith('ein:')}>
      <Registerleiste label="Projekte" register={register()} weitere={reiterDaten().weitere} wahl={reiter()} onWahl={reiterWaehlen} fest={2} ablage={ablage()}
        onReihe={(ids) => { setReiterReihe(ids); merken('bp.mails.reiterreihe', ids); }} />
    </Show>
    <div class="ml-liste">
      <Show when={aktuell().startsWith('aus:')} fallback={
        <Show when={nachProjekten()} fallback={<For each={mails()} fallback={leer()}>{zeile}</For>}>
          <For each={gruppen()} fallback={leer()}>{(g) => <>
            <button type="button" class="ml-gruppe" aria-expanded={!zu()[g.id]} onClick={() => { setZu({ ...zu(), [g.id]: !zu()[g.id] }); merken('bp.mails.zu', zu()); }}>
              <span class="ml-gruppe-pfeil" classList={{ zu: !!zu()[g.id] }}><Zeichen name="runter" groesse={14} /></span><b>{g.titel}</b><span class="anzahl">{g.mails.length}</span><Show when={g.neu}><span class="ml-gruppe-neu">{g.neu} neu</span></Show></button>
            <Show when={!zu()[g.id]}><For each={g.mails}>{zeile}</For></Show></>}</For>
        </Show>}>
        <For each={gesendet() ?? []} fallback={<p class="still-text ml-leer">{gesendet.loading ? 'Wird gelesen …' : 'Nichts gesendet.'}</p>}>{(g) => (
          <button type="button" class="ml-zeile" onDblClick={() => { const d = direktWahl(); if (d) setMailFenster({ d }); }} classList={{ an: direktWahl()?.mid === g.id }} onClick={() => { m.onWahl(null); setEntwurf(null); setDirektWahl({ pf: aktuell().slice(4), art: 'Gesendet', mid: g.id, kopf: `an ${g.an}`, betreff: g.betreff, zeit: g.zeit }); }}>
            <span class="ml-kopf"><b>an {g.an}</b><small>{zeitText(g.zeit)}</small></span><span class="ml-betreff">{g.betreff || '(ohne Betreff)'}</span>
          </button>)}</For>
      </Show>
    </div>
    <Auswahlleiste auswahl={auswahl} reihe={reihe} befehle={befehle} />
    {/* Schreiben als Pop-up (ab Werk): geschlossen wird über Verwerfen oder Senden – Verwerfen fragt, wenn schon etwas geschrieben ist */}
    <Show when={!schreibenRechts() && entwurf()} keyed>{(e) => <Schwebefenster titel={e.betreff || 'Neue Mail'} schluessel="mailschreiben" breite={780} hoehe={680} kopfAusInhalt ohneKreuz onZu={() => setEntwurf(null)}>
      <Schreiben e={e} /></Schwebefenster>}</Show>
    <MailFenster />
  </>);
}

/** Eine Mail drucken (Wunsch 15.12.2026): Kopf (Betreff, Von, Eingang, An) und der Text so, wie er geschrieben wurde – über den Druck des Browsers.
 *  Ein Rahmen ohne Skripte; gedruckt wird von hier aus. */
async function mailDrucken(z: Zeile, i: Inhalt | undefined, d: Direkt | null): Promise<void> {
  const adresse = sicht.eingang?.[z.id] ? `/api/mail/html?id=${encodeURIComponent(z.id)}` : d ? `/api/mail/html?pf=${encodeURIComponent(d.pf)}&mid=${encodeURIComponent(d.mid)}` : null;
  const html = adresse && !i?.nurVorschau ? (await ruf<{ html: string }>(adresse).catch(() => ({ html: '' }))).html : '';
  const kopf = [['Betreff', String(z.werte.betreff ?? '')], ['Von', `${vonText(z)} <${String(z.werte.von ?? '')}>`], ['Eingang', zeitText(z.werte.zeit)], ...(i?.an.length ? [['An', i.an.join(', ')]] : [])]
    .map(([k, v]) => `<tr><th>${htmlText(k!)}</th><td>${htmlText(v!)}</td></tr>`).join('');
  const rahmen = document.createElement('iframe');
  rahmen.setAttribute('sandbox', 'allow-modals allow-same-origin'); rahmen.style.cssText = 'position:fixed;width:0;height:0;border:0;';
  rahmen.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${htmlText(String(z.werte.betreff ?? 'Mail'))}</title><style>body{font-family:Arial,sans-serif;font-size:11pt;margin:15mm}table.kopf{border-collapse:collapse;margin-bottom:6mm}table.kopf th{text-align:left;padding:1mm 4mm 1mm 0;color:#555;font-weight:normal}pre{white-space:pre-wrap;font-family:inherit}</style></head><body><table class="kopf">${kopf}</table><hr>${html || `<pre>${htmlText(i?.text ?? '')}</pre>`}</body></html>`;
  rahmen.onload = () => { rahmen.contentWindow?.print(); setTimeout(() => rahmen.remove(), 60000); };
  document.body.appendChild(rahmen);
}

/** Anhänge, die sich ablegen lassen (wie beim Hineinziehen: PDF und Bilder). */
const ABLEGBAR = /\.(pdf|jpe?g|png|webp|tiff?)$/i;
/** Einen Anhang holen und in den Projektordner ablegen – das Projekt der Mail ist dabei gewählt. */
async function imProjektordner(url: string, name: string, mail: Zeile): Promise<void> {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) { hinweis(`„${name}“ ließ sich nicht holen.`, { art: 'fehler' }); return; }
  const b = await r.blob();
  if (mail.werte.projekt && mail.werte.projekt !== projektId()) setProjektId(String(mail.werte.projekt));
  dokumenteAblegen([new File([b], name, { type: b.type })], { quelle: `Mail: ${String(mail.werte.betreff ?? '')}`.slice(0, 200) });
}

/** Ein Eintrag im Posteingang des Bauportals für eine Mail direkt aus dem Postfach (noch ohne Eintrag) – beim Zuordnen, Erledigen, To-do. */
function eintragAus(l: Live, werte: Record<string, Wert>): Vorlage {
  return { objekt: 'eingang', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, betreff: l.betreff.slice(0, 300) || '(ohne Betreff)', von_name: l.vonName.slice(0, 160), von: l.von || null,
    zeit: l.zeit, art: 'Nachricht', projekt: l.projekt || null, grund: l.grund || null, vorschau: l.vorschau, anhaenge: l.anhaenge || null, link: l.link || null, postfach: l.postfach, mail_id: l.id,
    quelle_id: l.quelle, verlauf: l.verlauf ?? null, gelesen: true, erledigt: false, ...werte } };
}

/** Die Mail in einem eigenen Fenster (Doppelklick in der Liste, Wunsch 11.12.2026). */
const [mailFenster, setMailFenster] = createSignal<{ z: Zeile } | { d: Direkt } | null>(null);
/** die Knöpfe zu einer Mail – in der Menüleiste (die gewählte) und im Mail-Fenster (die dort offene), Wunsch 15.12.2026 */
function mailKnoepfe(z: () => Zeile | undefined, d: () => Direkt | null): Knopf[] {
  const inhaltZu = (id: string) => (gelesen()?.id === id ? gelesen()!.i : undefined);
  // eine Mail direkt aus dem Postfach (ohne Eintrag, z. B. im Mail-Fenster geöffnet) bekommt erst ihren Eintrag (16.12.2026: vorher „Erst eine Mail anklicken“,
  // obwohl sie offen war)
  const mitMail = (f: (z: Zeile) => void) => () => { const x = z(), l = d()?.live;
    if (x) { f(x); return; }
    if (!l) { hinweis('Erst eine Mail anklicken.'); return; }
    const v = eintragAus(l, {}); ausfuehren(v, `Mail „${l.betreff}“ in den Posteingang`); const neu = sicht.eingang?.[v.objektId]; if (neu) f(neu); };
  // Antworten und Weiterleiten gehen auch bei einer Mail ohne Eintrag (direkt aus dem Postfach)
  const mitJederMail = (f: (z: Zeile, i?: Inhalt) => void) => () => { const x = z(), y = d();
    if (x) f(x, inhaltZu(x.id)); else if (y?.live) f(alsZeile(y.live), inhaltZu(`d:${y.mid}`)); else hinweis('Erst eine Mail im Posteingang anklicken.'); };
  return [
    { titel: 'Antworten', zeichen: 'senden', gruppe: 'Mail', amHandy: true, tun: mitJederMail((x, i) => setEntwurf(antwort(x, 'antworten', i))) },
    { titel: 'Allen antworten', zeichen: 'senden', gruppe: 'Mail', tun: mitJederMail((x, i) => setEntwurf(antwort(x, 'allen', i))) },
    { titel: 'Weiterleiten', zeichen: 'senden', gruppe: 'Mail', tun: mitJederMail((x, i) => setEntwurf(antwort(x, 'weiter', i))) },
    ...(darf('eingang', 'schreiben') ? [
      { titel: 'Erledigt', zeichen: 'erledigt', gruppe: 'Bearbeiten', tun: mitMail((x) => ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: x.id, werte: { erledigt: x.werte.erledigt !== true } }, x.werte.erledigt ? 'Mail wieder offen' : 'Mail erledigt')) },
      // ein Knopf zum Umschalten (17.12.2026): zeigt, was ein Klick tut
      (() => { const x = z(), l = d()?.live, an = x ? x.werte.gelesen === true : l ? liveIstGelesen(l) : true;
        return { titel: an ? 'Ungelesen' : 'Gelesen', gruppe: 'Bearbeiten', hilfe: an ? 'Die Mail wieder als ungelesen markieren' : 'Die Mail als gelesen markieren',
          tun: () => { if (x) gelesenSetzen({ z: x }, !an); else if (l) gelesenSetzen({ l }, !an); else hinweis('Erst eine Mail anklicken.'); } }; })(),
      { titel: 'To-do daraus', zeichen: 'aufgabe', gruppe: 'Bearbeiten', tun: mitMail(todoAusMail) },
    ] : []),
    { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Datei', rechts: true, tun: mitJederMail((x, i) => void mailDrucken(x, i, d())) },
  ];
}

/** eine eingegangene Mail im eigenen Fenster zeigen (Doppelklick, auch aus dem Verlauf) */
export const mailImFenster = (z: Zeile) => setMailFenster({ z });
/** Doppelklick: die Mail in einem eigenen Fenster – groß zum Lesen, mit „Loslösen“ auch auf den zweiten Bildschirm. Steht in jeder Ansicht,
 *  die Mails so öffnet (Mails, Verlauf). */
export function MailFenster(): JSX.Element {
  return (
    <Show when={mailFenster()} keyed>{(f) => <Schwebefenster titel="Mail" schluessel="mail" breite={900} hoehe={720} onZu={() => setMailFenster(null)}>
      {/* eigene Knöpfe wie in der Menüleiste, für die Mail in diesem Fenster (Wunsch 15.12.2026) */}
      <Menueleiste knoepfe={mailKnoepfe(() => ('z' in f ? sicht.eingang?.[f.z.id] : undefined), () => ('d' in f ? f.d : null))} />
      <div class="ml-fenster">{'z' in f ? <MailLesen z={f.z} imFenster heftzwecke={() => null} /> : <DirektLesen d={f.d} imFenster />}</div></Schwebefenster>}</Show>
  );
}

/** Rechts: die gewählte Mail zum Lesen (Text und Anhänge vom Server), darunter das Schreiben, wenn gerade geantwortet wird. */
/** unter der Mail: nur, was man an ihr einstellt – Betreff und Absender stehen schon oben (Wunsch 15.12.2026: sah aus wie zwei Mails) */
const ZUORDNUNG = ['projekt', 'stichworte', 'vorgang', 'aufgabe', 'erledigt'];
export function MailLesen(p: { z: Zeile; heftzwecke: () => JSX.Element; imFenster?: boolean }): JSX.Element {
  const [i] = createResource(() => p.z.id, (id) => ruf<Inhalt>(`/api/mail/inhalt?id=${encodeURIComponent(id)}`).then((x) => { setGelesen({ id, i: x }); return x; },
    (e: Error) => ({ text: e.message, anhaenge: [], an: [], cc: [], nurVorschau: true })));
  return <div class="ml-rechts">
    <Show when={!p.imFenster && schreibenRechts() && entwurf()} keyed>{(e) => <Schreiben e={e} />}</Show>
    <Kartenrahmen label="Mail" klasse="ml-mail" breit={p.imFenster} titel={String(p.z.werte.betreff ?? '(ohne Betreff)')} heftzwecke={p.heftzwecke()}>
      <p class="still-text">Von {vonText(p.z)} &lt;{String(p.z.werte.von ?? '')}&gt; · {zeitText(p.z.werte.zeit)}<Show when={i()?.an.length}> · an {i()!.an.join(', ')}</Show></p>
      <MailText adresse={i() && !i()!.nurVorschau ? `/api/mail/html?id=${encodeURIComponent(p.z.id)}` : null} text={i()?.text} laedt={i.loading} />
      <Show when={i()?.nurVorschau}><p class="still-text klein-text">Nur die Vorschau – der ganze Text kommt bei Mails, die ab jetzt eingehen.</p></Show>
      <Show when={i()?.anhaenge.length}><div class="ml-anhaenge"><For each={i()!.anhaenge}>{(a) => { const url = `/api/mail/anhang?id=${encodeURIComponent(p.z.id)}&a=${encodeURIComponent(a.id)}`;
        return <span class="ml-anhang">
          <a class="knopf klein" href={url} download={a.name}>📎 {a.name} <small>({Math.max(1, Math.round(a.groesse / 1024))} KB)</small></a>
          {/* Wunsch 10.12.2026: den Anhang gleich in den Projektordner – derselbe Weg wie beim Hineinziehen (Ordner vor dem Ablegen zu sehen) */}
          <Show when={ABLEGBAR.test(a.name) && darf('dokument', 'schreiben')}><button type="button" class="knopf klein still" title="In den Projektordner ablegen" aria-label={`${a.name} in den Projektordner`}
            onClick={() => void imProjektordner(url, a.name, p.z)}><Zeichen name="dateien" groesse={15} /></button></Show>
        </span>; }}</For></div></Show>
      {/* in derselben Karte (16.12.2026: zwei Bereiche – Mails direkt aus dem Postfach hatten nur einen) */}
      <div class="ml-zuordnung"><Detailkarte modell={modell('eingang')} zeile={p.z} ohneKopf ohneRahmen nurFelder={ZUORDNUNG} /></div>
    </Kartenrahmen>
  </div>;
}
/** Rechts ohne gewählte Mail: eine neue Mail, eine direkt aus dem Postfach (Gesendet, Posteingang ohne Eintrag) oder der Hinweis. */
export function MailOhneWahl(): JSX.Element {
  return <Show when={schreibenRechts() && entwurf()} keyed fallback={<Show when={direktWahl()} keyed fallback={<p class="still-text ml-leer">Eine Mail anklicken – hier steht sie dann zum Lesen.</p>}>{(d) => <DirektLesen d={d} />}</Show>}>
    {(e) => <div class="ml-rechts"><Schreiben e={e} /></div>}</Show>;
}
/** ganz oben in der Zuordnung (Wunsch 15.12.2026) – auch eine falsch erkannte Mail lässt sich so aus dem Projekt nehmen */
const OHNE_PROJEKT = { wert: '', titel: '– ohne Projekt –' };

/** Eine Mail direkt aus dem Postfach lesen; aus dem Posteingang lässt sie sich einem Projekt zuordnen – dann steht sie im Posteingang des Bauportals. */
function DirektLesen(p: { d: Direkt; imFenster?: boolean }): JSX.Element {
  const d = p.d;
  const [i] = createResource(() => d.mid, (mid) => ruf<Inhalt>(`/api/mail/inhalt?pf=${encodeURIComponent(d.pf)}&mid=${encodeURIComponent(mid)}${d.live ? `&mail=${encodeURIComponent(d.live.id)}` : ''}`)
    .then((x) => { setGelesen({ id: `d:${mid}`, i: x }); if (d.live && gelesenVonSelbst()) setLiveGelesen((g) => ({ ...g, [d.live!.id]: true })); return x; }, (x: Error) => ({ text: d.live?.vorschau || x.message, anhaenge: [], an: [], cc: [], nurVorschau: true })));
  const projekte = () => lebende('projekt').map((x) => ({ wert: x.id, titel: projektName(x.id) })).sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true }));
  const zuordnen = (projekt: string) => { const l = d.live!;
    ausfuehren(eintragAus(l, { projekt: projekt || null, grund: projekt ? 'von Hand zugeordnet' : 'von Hand: ohne Projekt' }), projekt ? `Mail „${l.betreff}“ zugeordnet` : `Mail „${l.betreff}“ ohne Projekt`);
    setDirektWahl(null); };
  return <div class="ml-rechts"><Kartenrahmen label={d.art} klasse="ml-mail" breit={p.imFenster} titel={d.betreff || '(ohne Betreff)'}>
    <p class="still-text">{d.kopf} · {zeitText(d.zeit)}<Show when={d.live && i()?.an.length}> · an {i()!.an.join(', ')}</Show></p>
    <MailText adresse={i() && !i()!.nurVorschau ? `/api/mail/html?pf=${encodeURIComponent(d.pf)}&mid=${encodeURIComponent(d.mid)}` : null} text={i()?.text} laedt={i.loading} />
    <Show when={i()?.anhaenge.length}><div class="ml-anhaenge"><For each={i()!.anhaenge}>{(a) =>
      <a class="knopf klein" href={`/api/mail/anhang?pf=${encodeURIComponent(d.pf)}&mid=${encodeURIComponent(d.mid)}&a=${encodeURIComponent(a.id)}`} download={a.name}>📎 {a.name}</a>}</For></div></Show>
    <Show when={d.live && darf('eingang', 'schreiben')}>
      <div class="ml-zuordnung"><label class="ml-zuordnen">Projekt <Auswahlliste titel="Projekt" wert={d.live?.projekt ?? ''} optionen={[OHNE_PROJEKT, ...projekte()]} onWert={(v) => { if (v !== (d.live?.projekt ?? '')) zuordnen(v); }} /></label></div></Show>
  </Kartenrahmen></div>;
}

const FELDER: Feld[] = [{ name: 'an', titel: 'An', art: 'text' }, { name: 'cc', titel: 'Kopie', art: 'text' }, { name: 'betreff', titel: 'Betreff', art: 'text' }];
/** Text der Mail formatiert schreiben (Wunsch 11.12.2026: HTML lesen und schreiben): fett, kursiv, unterstrichen, Listen, Link. Die Mail geht
 *  als HTML (entschärft, server/versand) und als reiner Text hinaus; die Signatur steht wie bisher im Text und wird beim Versand zur HTML-Signatur. */
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const alsHtml = (t: string) => t.replace(/[&<>"]/g, (c) => ESC[c]!).replace(/\n/g, '<br>');
function MailEditor(p: { e: Entwurf; onWert: (text: string, html: string) => void }): JSX.Element {
  let feld!: HTMLDivElement;
  const melden = () => p.onWert(feld.innerText.replace(/\n{3,}/g, '\n\n'), feld.innerHTML);
  const tun = (befehl: string, wert?: string) => { feld.focus(); document.execCommand(befehl, false, wert); melden(); };
  const link = () => { const sel = window.getSelection(); if (!sel || sel.isCollapsed) { hinweis('Erst den Text markieren, der zum Link werden soll.'); return; } setLinkFrage(true); };
  const [linkFrage, setLinkFrage] = createSignal(false), [adresse, setAdresse] = createSignal('https://');
  let bereich: Range | null = null;
  const merkeBereich = () => { const s = window.getSelection(); bereich = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null; };
  const linkSetzen = () => { const u = adresse().trim(); setLinkFrage(false); if (!/^(https?:\/\/|mailto:)/i.test(u) || !bereich) return;
    const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(bereich); tun('createLink', u); };
  const K = (t: string, titel: string, f: () => void, kl = '') => <button type="button" class={`knopf klein still ml-fmt ${kl}`} title={titel} aria-label={titel} onMouseDown={(e) => { e.preventDefault(); merkeBereich(); }} onClick={f}>{t}</button>;
  return <div class="ml-editor-rahmen">
    <div class="ml-fmt-leiste" role="toolbar" aria-label="Format">
      {K('F', 'Fett', () => tun('bold'), 'fett')}{K('K', 'Kursiv', () => tun('italic'), 'kursiv')}{K('U', 'Unterstrichen', () => tun('underline'), 'unter')}
      {K('•', 'Aufzählung', () => tun('insertUnorderedList'))}{K('1.', 'Nummerierung', () => tun('insertOrderedList'))}{K('🔗', 'Link', link)}{K('⌫', 'Format entfernen', () => tun('removeFormat'))}
    </div>
    <Show when={linkFrage()}><div class="ml-link-frage"><input type="url" aria-label="Adresse des Links" value={adresse()} onInput={(e) => setAdresse(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); linkSetzen(); } }} />
      <button type="button" class="knopf klein" onClick={() => setLinkFrage(false)}>Abbrechen</button><button type="button" class="knopf klein haupt" onClick={linkSetzen}>Link setzen</button></div></Show>
    <div ref={(el) => { feld = el; el.innerHTML = p.e.html ?? alsHtml(p.e.text); }} class="ml-editor" contentEditable role="textbox" aria-multiline="true" aria-label="Text" onInput={melden} />
  </div>;
}
function Schreiben(p: { e: Entwurf }): JSX.Element {
  const [w, setW] = createSignal<Entwurf>({ ...p.e });
  const setze = (k: 'an' | 'cc' | 'betreff' | 'von', v: string) => setW({ ...w(), [k]: v });
  const [laeuft, setLaeuft] = createSignal(false), [frage, setFrage] = createSignal(false);
  // Anhänge (Wunsch 12.12.2026): über den Knopf oder hineingezogen; ab 25 MB die Frage „Link oder Anhang“
  const [dateien, setDateien] = createSignal<MailDatei[]>(p.e.dateien ?? []);
  const [laden, setLaden] = createSignal(0), [gross, setGross] = createSignal<File[]>([]);
  let wahl!: HTMLInputElement;
  const hoch = async (f: File, link: boolean) => {
    setLaden((n) => n + 1);
    try { const r = await ruf<{ id: string; name: string; groesse: number }>(`/api/mail/datei?name=${encodeURIComponent(f.name)}`, f); setDateien((d) => [...d, { ...r, link }]); }
    catch (e) { fehlerMelden(e); } finally { setLaden((n) => n - 1); }
  };
  const anhaengen = (fs: File[]) => {
    const zuGross = fs.filter((f) => f.size > DATEI_HOECHSTENS);
    if (zuGross.length) hinweis(`${zuGross.map((f) => `„${f.name}“`).join(', ')} ist größer als ${mb(DATEI_HOECHSTENS)} – das geht auch als Link nicht.`, { art: 'fehler' });
    const ok = fs.filter((f) => f.size && f.size <= DATEI_HOECHSTENS);
    for (const f of ok.filter((x) => x.size <= ANHANG_GRENZE)) void hoch(f, false);
    setGross((g) => [...g, ...ok.filter((x) => x.size > ANHANG_GRENZE)]);
  };
  /** die Antwort auf „Link oder Anhang“: die Datei hochladen, die nächste große fragt danach */
  const entscheiden = (f: File, link: boolean) => { setGross((g) => g.filter((x) => x !== f)); void hoch(f, link); };
  const vorher = untrack(ablageZiel);
  setAblageZiel({ titel: 'Anhang für die Mail', dateien: anhaengen });
  onCleanup(() => setAblageZiel(vorher));
  const mitDateien = () => ({ ...w(), dateien: dateien() });
  // Abbrechen verwirft mit Rückfrage (Bedienregel) – nur wenn schon etwas geschrieben ist
  const verwerfen = () => (JSON.stringify(mitDateien()) === JSON.stringify({ ...p.e, dateien: p.e.dateien ?? [] }) ? setEntwurf(null) : setFrage(true));
  const senden = () => {
    if (!w().an.includes('@')) { hinweis('Bitte eine E-Mail-Adresse bei „An“ eintragen.', { art: 'fehler' }); return; }
    if (!w().betreff.trim()) { hinweis('Bitte einen Betreff eintragen.', { art: 'fehler' }); return; }
    if (laden() || gross().length) { hinweis('Erst die Anhänge fertig machen.', { art: 'fehler' }); return; }
    setLaeuft(true);
    const d = dateien();
    void ruf<{ ab: string }>('/api/mail/senden', { ...w(), anhaenge: d.filter((x) => !x.link).map((x) => x.id), links: d.filter((x) => x.link).map((x) => ({ id: x.id, name: x.name, groesse: x.groesse })), linkBasis: partnerAdresse() }).then((r) => { setEntwurf(null); hinweis(`Geht um ${zeitText(r.ab).slice(-5)} hinaus – bis dahin links unter „Postausgang“ zurückholbar.`); }, fehlerMelden).finally(() => setLaeuft(false));
  };
  const vonOptionen = () => (postfaecher() ?? []).filter((x) => x.senden).map((x) => ({ wert: x.id, titel: x.adresse }));
  return <Kartenrahmen label="Schreiben" titel={w().betreff || 'Neue Mail'}>
    <div class="ml-schreiben">
      <label>Von <Auswahlliste titel="Von" wert={w().von} optionen={vonOptionen()} onWert={(v) => setze('von', v)} /></label>
      <For each={FELDER}>{(f) => <label>{f.titel} <FeldEingabe feld={f} wert={w()[f.name as 'an' | 'cc' | 'betreff'] || null} sofort ohneBeschriftung ohneKi onWert={(v) => setze(f.name as 'an' | 'cc' | 'betreff', String(v ?? ''))} /></label>}</For>
      <MailEditor e={p.e} onWert={(text, html) => setW({ ...w(), text, html })} />
      <div class="ml-dateien" aria-label="Anhänge">
        <For each={dateien()}>{(d) => <span class="ml-datei">📎 {d.name}<Show when={d.groesse}><small> ({mb(d.groesse)})</small></Show>
          <label class="ml-datei-link" title="Statt im Anhang als Link übers Partnerportal – die Datei liegt dort so lange, wie das Büro es eingestellt hat">
            <input type="checkbox" checked={d.link} onChange={(e) => { const an = e.currentTarget.checked; setDateien((l) => l.map((x) => (x.id === d.id ? { ...x, link: an } : x))); }} /> als Link</label>
          <button type="button" class="knopf klein still" aria-label={`${d.name} entfernen`} onClick={() => setDateien((l) => l.filter((x) => x.id !== d.id))}>✕</button></span>}</For>
        <Show when={laden()}><span class="still-text klein-text">Wird hochgeladen …</span></Show>
        <button type="button" class="knopf klein" onClick={() => wahl.click()}>📎 Anhang …</button>
        <input ref={wahl} type="file" multiple hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; anhaengen(f); }} />
      </div>
      <Show when={gross()[0]}>{(f) => <div class="hinweis-kasten ml-gross" role="alertdialog" aria-label="Link oder Anhang?">
        <span><b>„{f().name}“ hat {mb(f().size)}.</b><small> Ab 25 MB nehmen viele Mailserver einen Anhang nicht an. Als Link liegt die Datei im Partnerportal, solange das Büro es eingestellt hat.</small></span>
        <button type="button" class="knopf" onClick={() => entscheiden(f(), false)}>Als Anhang</button>
        <button type="button" class="knopf haupt" onClick={() => entscheiden(f(), true)}>Als Link</button></div>}</Show>
      <Show when={frage()} fallback={<div class="knopf-reihe">
        {/* wo geschrieben wird – gemerkt; der Entwurf geht mit */}
        <button type="button" class="knopf klein still" onClick={() => { setEntwurf(mitDateien()); setSchreibenRechts(!schreibenRechts()); merken('bp.mails.schreibenrechts', schreibenRechts()); }}>
          {schreibenRechts() ? 'Als Pop-up schreiben' : 'Rechts neben der Liste schreiben'}</button>
        <span class="zt-luecke" />
        <button type="button" class="knopf" onClick={verwerfen}>Verwerfen</button>
        <button type="button" class="knopf haupt" disabled={laeuft()} onClick={senden}>Senden</button></div>}>
        <VerwerfenFrage onWeiter={() => setFrage(false)} onVerwerfen={() => setEntwurf(null)} /></Show>
    </div>
  </Kartenrahmen>;
}
export const mailEntwurfZeigen = setEntwurf;
