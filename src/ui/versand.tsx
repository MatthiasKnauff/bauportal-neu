// Zentrale Versandstelle in der Oberfläche: Verwaltung → Mail & Versand (Mailserver, Kennwort, Prüfen) und „Mail an alle“ –
// ein Dialog für jede Liste von Kontakten (Adressen, Gewerke & Firmen). Verschickt wird nie von hier, sondern über den
// Postausgang (server/versand.ts): Jede Mail ist eine Nachricht, die man dort sieht.
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { BUERO_ID, MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { alsVorlage, anhaengeVon, anhangText, anredeVon, passtAnmeldung, vorlageEinsetzen, type Anhang } from '../module/verwaltung/versand';
import { Detailkarte } from './baukasten/detailkarte';
import { FeldEingabe, verweisNeu } from './baukasten/feld';
import type { Feld } from '../kern/modell';
import { gilt, type Werte } from '../kern/modell';
import { ProjektDateiWahl, type Gewaehlt } from './projektdateiwahl';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { FormularDialog } from './baukasten/formular';
import { Rahmen } from './baukasten/rahmen';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { appOeffnen, springeZu } from './sprung';

import { dateiWaehlen } from './baukasten/dateiwahl';
import { base64 } from './baukasten/dateiwahl';
import { datumPlus, datumText, heuteIso } from '../kern/datum';
import { pruefzeile } from './baukasten/pruefzeile';
import { nummerUndName } from '../kern/werttext';
import { signaturText } from '../kern/signatur';
/** Meine Signatur (Mein Konto → E-Mail-Signatur) – für {signatur} in jedem Mail-Fenster */
export const meineSignatur = () => signaturText(sicht.benutzer?.[ich().id]?.werte, sicht.buero?.[BUERO_ID]?.werte);

// ---------- Postfach einrichten (Büro in der Verwaltung, eigenes unter Mein Konto) ----------
interface PostfachLage { buero: { kennwort: boolean; m365: boolean }; mein: { id: string; kennwort: boolean; m365: boolean } | null; appGeheimnis: boolean; nurTest: boolean }
const [postfachLage, setPostfachLage] = createSignal<PostfachLage | null>(null);
export const postfachLageHolen = () => ruf<PostfachLage>('/api/postfach/zustand').then(setPostfachLage);
export { postfachLage };

/** Kennwort bzw. Microsoft-Anmeldung und Prüfen – für jedes Postfach derselbe Baustein. postfach: „buero“ oder die Kennung. */
export function PostfachEinrichten(p: { postfach: string; werte: Record<string, unknown> | undefined }) {
  const pz = pruefzeile();
  const [kennwort, setKennwort] = createSignal(false);
  if (!postfachLage()) void postfachLageHolen();
  const lage = () => (p.postfach === 'buero' ? postfachLage()?.buero : postfachLage()?.mein);
  const m365 = () => p.werte?.art === 'm365';
  const alsApp = () => p.werte?.art === 'm365app';   // nur Büro: die App verschickt selbst, niemand meldet sich an
  const pruefen = () => pz.pruefen('Anmeldung wird geprüft …', async () => { await ruf('/api/postfach/pruefen', { postfach: p.postfach }); return 'Das Postfach nimmt die Anmeldung an. Verschickt wurde dabei nichts.'; });
  const anmelden = () => pz.pruefen('Einen Moment …', async () => { const r = await ruf<{ adresse: string }>('/api/postfach/m365/start', { postfach: p.postfach }); window.open(r.adresse, '_blank', 'noopener,width=520,height=720'); return 'Im neuen Fenster bei Microsoft anmelden – danach hier „Anmeldung prüfen“.'; });
  return (
    <fieldset>
      <legend>{m365() || alsApp() ? 'Anmeldung bei Microsoft 365' : 'Kennwort und Prüfung'}</legend>
      <p class="still-text klein-text">{alsApp()
        ? `Die App des Büros verschickt als ${String(p.werte?.absender ?? '(Absender fehlt)')} – ohne Anmeldung einer Person, kein Kennwort gespeichert.`
        : m365()
        ? (lage()?.m365 ? `Angemeldet${p.werte?.m365_konto ? ` als ${String(p.werte.m365_konto)}` : ''} – kein Kennwort gespeichert.` : 'Noch nicht bei Microsoft angemeldet.')
        : (lage()?.kennwort ? 'Ein Kennwort ist gespeichert (verschlüsselt).' : 'Noch kein Kennwort gespeichert.')}</p>
      <Show when={m365() && lage()?.m365 && !passtAnmeldung((p.werte ?? {}) as Werte)}><p class="hinweis-kasten">Angemeldet ist {String(p.werte?.m365_konto)}, das Postfach ist aber {String(p.werte?.absender)}. So liest und verschickt das Bauportal nicht über dieses Postfach – bei Microsoft mit {String(p.werte?.absender)} anmelden{p.postfach === 'buero' ? ' oder oben die Art „Microsoft 365 (App, ohne Anmeldung)“ wählen' : ''}.</p></Show>
      <Show when={postfachLage()?.nurTest}><p class="hinweis-kasten">Testserver: Hier wird nichts verschickt – Nachrichten bleiben im Postausgang „zurückgehalten“.</p></Show>
      <div class="reihe">
        <Show when={!alsApp()}><Show when={m365()} fallback={<button class="knopf" onClick={() => setKennwort(true)}>Kennwort eintragen …</button>}><button class="knopf" onClick={() => void anmelden()}>Mit Microsoft anmelden …</button></Show></Show>
        <button class="knopf haupt" onClick={() => void pruefen()}>Anmeldung prüfen</button>
      </div>
      <pz.Zeile />
      <Show when={kennwort()}>
        <FormularDialog titel="Kennwort des Postfachs" onZu={() => setKennwort(false)} knopf="Speichern" pfad="/api/postfach/kennwort" fest={{ postfach: p.postfach }} felder={[{ name: 'kennwort', titel: 'Kennwort am Mailserver', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setKennwort(false); hinweis('Kennwort gespeichert.'); void postfachLageHolen(); }} />
      </Show>
    </fieldset>
  );
}

// ---------- Verwaltung → Mail & Versand ----------
/** Notbremse und Bündeln stehen unter Verwaltung → Meldungen (eine Stelle für alles, was das Bauportal von sich aus meldet). */
const MELDUNGEN_FELDER = ['mail_aus', 'buendeln', 'uhrzeit'];
/** Wie bisher „Testmail an mich“: über das Postfach des Büros an die eigene Adresse – geht wie jede Mail über den Postausgang. */
function testmail() {
  const an = String(sicht.benutzer?.[ich().id]?.werte.email ?? '');
  if (!an.includes('@')) { hinweis('In deinem Konto fehlt die E-Mail-Adresse (Verwaltung → Benutzer).', { art: 'fehler' }); return; }
  ausfuehren({ objekt: 'nachricht', art: 'anlegen', objektId: neueKennung(), werte: { an, betreff: 'Testmail aus dem Bauportal',
    text: 'Diese Mail kam über das Postfach des Büros – der Versand funktioniert.', art: 'mitteilung', stand: 'wartet' } }, 'Testmail an mich');
  hinweis(`Testmail an ${an} steht im Postausgang und geht mit der nächsten Runde hinaus (spätestens in einer Minute; der Testserver verschickt nichts).`);
}
export function MailVersand() {
  const m = () => modell('mailserver');
  const z = () => sicht.mailserver?.[MAILSERVER_ID];
  const [geheimnis, setGeheimnis] = createSignal(false);
  void postfachLageHolen();
  return (
    <Rahmen schluessel="verwaltung.mail" inhalt={<section class="blatt frei"><Show when={z()} fallback={<p class="still-text">Wird geladen …</p>}>{(zeile) => (
      <Detailkarte modell={m()} zeile={zeile()} verborgen={MELDUNGEN_FELDER} zusatz={() => (<>
        <p class="still-text klein-text">Postfach des Büros – über das gehen alle Mails des Bauportals, wenn niemand „von mir“ wählt. Jede Mail steht erst im Postausgang, Erinnerungen werden gebündelt.
          Eigene Postfächer richten die Benutzer:innen unter „Mein Konto“ ein.</p>
        <PostfachEinrichten postfach="buero" werte={zeile().werte} />
        <fieldset>
          <legend>Microsoft 365 für das Büro</legend>
          <p class="still-text klein-text">Einmal die App des Büros in Entra ID eintragen (Mandant, Anwendungs-ID oben, Geheimnis hier) – Weiterleitungsadresse der App: {location.origin}/api/postfach/m365/zurueck,
            delegierte Berechtigungen (Microsoft Graph) Mail.Send, Mail.Read (Posteingang), User.Read, offline_access – danach „Administratorzustimmung erteilen“.
            Bei der Art „App, ohne Anmeldung“ braucht es stattdessen die Anwendungsberechtigungen Mail.Send und Mail.Read (mit Administratorzustimmung); die Weiterleitungsadresse entfällt.
            Mail.Read als Anwendung braucht es auch für „Eigenes Postfach jeder Benutzer:in über die App lesen“ (unten) und für die gemeinsamen Postfächer unter „Postfächer zuweisen“.
            Damit die App nur das Büro-Postfach erreicht, in Exchange Online eine Zugriffsrichtlinie (Application Access Policy bzw. RBAC for Applications) auf dieses Postfach setzen. {postfachLage()?.appGeheimnis ? 'Ein Geheimnis ist gespeichert.' : 'Noch kein Geheimnis gespeichert.'}</p>
          <div class="reihe"><button class="knopf" onClick={() => setGeheimnis(true)}>Geheimnis der App eintragen …</button>
            <button class="knopf still" onClick={() => springeZu('nachricht', '', { modul: 'verwaltung', ansicht: 'postausgang' })}>Postausgang</button>
            <Show when={darf('nachricht', 'schreiben')}><button class="knopf still" title="Wie bisher: eine Mail an die eigene Adresse über das Postfach des Büros – sie steht erst im Postausgang" onClick={testmail}>Testmail an mich</button></Show></div>
          <Show when={geheimnis()}>
            <FormularDialog titel="Geheimnis der App (Microsoft 365)" onZu={() => setGeheimnis(false)} knopf="Speichern" pfad="/api/postfach/app-geheimnis" felder={[{ name: 'geheimnis', titel: 'Geheimer Clientschlüssel (Wert)', typ: 'password', auto: 'off' }]}
                onFertig={() => { setGeheimnis(false); hinweis('Geheimnis gespeichert.'); void postfachLageHolen(); }} />
          </Show>
        </fieldset>
      </>)} />
    )}</Show></section>} />
  );
}

/** Mein Konto: das eigene Postfach (wie beim Büro: Mailserver oder Microsoft 365) – Felder wie im Modell, gespeichert über /api/postfach/mein. */
export function MeinPostfach() {
  void postfachLageHolen();
  const m = () => modell('postfach');
  const z = () => Object.values(sicht.postfach ?? {}).find((x) => !x.geloescht && x.werte.inhaber === ich().id);
  const setzen = (name: string, w: unknown) => void ruf('/api/postfach/mein', { [name]: w }).then(() => postfachLageHolen(), fehlerMelden);
  const felder = () => m().felder.filter((f) => f.name !== 'inhaber' && f.name !== 'm365_konto' && gilt(f, (z()?.werte ?? { art: '' }) as Werte, m()));
  return (
    <Kartenrahmen label="Mein Postfach" titel="Mein Postfach">
      <p class="still-text klein-text">Projektmails gehen ab Werk über das Büro. Mit einem eigenen Postfach kannst du beim Schreiben „von mir“ wählen.</p>
      <Show when={z()} fallback={<button class="knopf" onClick={() => setzen('absender', String(sicht.benutzer?.[ich().id]?.werte.email ?? ''))}>Eigenes Postfach einrichten</button>}>{(pf) => <>
        <div class="formular"><For each={felder()}>{(f) => <FeldEingabe feld={f} wert={(pf().werte[f.name] as never) ?? null} onWert={(w) => setzen(f.name, w)} />}</For></div>
        <PostfachEinrichten postfach={pf().id} werte={pf().werte} />
      </>}</Show>
    </Kartenrahmen>
  );
}

// ---------- Mail an alle ----------
/** Stellschrauben des einen Mail-Dialogs (Adressen, Gewerke & Firmen, Versand an Bieter:innen). */
export interface MailAuftrag {
  ids: string[]; titel: string; projekt?: string;
  betreff?: string; text?: string;
  /** Adressen ohne Kontakt, schon eingetragen (z. B. Kolleg:innen zum gemeinsamen Skizzieren) */
  freie?: string[];
  /** vorab angehakt (leer: alle mit E-Mail-Adresse) */
  vorab?: string[];
  /** Anhänge – entstehen erst beim Versand aus dem dann aktuellen Stand (titel nur zur Anzeige) */
  anhaenge?: { titel: string; anhang: Anhang }[];
  /** Dateien dazunehmen (wie bisher „Datei versenden“): aus dem Projektordner oder vom Gerät – sie werden Dokumente des Projekts und gehen im Original mit */
  dateien?: boolean;
  /** derselbe Schritt hält zusätzlich etwas fest, z. B. „angeschrieben am“ – Rückgängig nimmt beides zurück; dazu die Namen der
   *  im Fenster dazugenommenen Dateien (Stellschraube dateien, z. B. für die Planversandliste) */
  dazu?: (kontaktIds: string[], dateien: string[]) => Vorlage[];
  /** Quelle je Kontakt (Herkunft der Nachricht); ab Werk der Kontakt selbst */
  quelle?: (kontaktId: string) => string;
  /** E-Mail-Adresse und Anrede je Kontakt, wenn sie hier anders gelten (z. B. Ansprechperson der Bieter:in); ab Werk aus den Adressen */
  an?: (kontaktId: string) => string | undefined;
  anrede?: (kontaktId: string) => string | undefined;
  /** „↺ Text der Vorlage“: Betreff und Text wieder wie ab Werk bzw. in der Vorlage */
  vorlage?: { betreff: string; text: string };
  /** „Text merken“ (z. B. für dieses LV) – wird beim Senden gerufen, wenn der Haken sitzt und sich etwas geändert hat */
  merken?: { titel: string; tun: (betreff: string, text: string) => Vorlage[] };
  /** je Kontakt eigene Anhänge und Platzhalter (z. B. mehrere LVs auf einmal: jede Firma ihre LVs, {lvs} als Liste) */
  anhaengeJe?: (kontaktId: string) => { titel: string; anhang: Anhang }[];
  platzhalter?: (kontaktId: string) => Record<string, string>;
  /** Stellschraube „jeEmpfaenger“ (Wunsch 17.12.2026, LV-Versand): die Mail jeder Empfänger:in einzeln ansehen (◀ ▶ blättern, Klick auf den Namen),
   *  jede einzeln änderbar; „Vorlage für alle“ bearbeitet den gemeinsamen Text */
  jeEmpfaenger?: boolean;
}
const [mailAn, setMailAn] = createSignal<MailAuftrag | null>(null);
/** dasselbe „als Kontakt anlegen“ wie in jedem Kontaktfeld (Baustein verweisNeu) */
const KONTAKT_FELD: Feld = { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt' };
/** „Mail an alle“ für gewählte Kontakte öffnen (je Kontakt eine eigene Mail, {anrede} wird ersetzt). */
export const mailAnAlle = (ids: string[], titel = 'Mail an alle', projekt?: string) => setMailAn({ ids, projekt, titel });
/** Derselbe Dialog mit allen Stellschrauben (z. B. Unterlagen an Bieter:innen). */
export const mailSchreiben = (a: MailAuftrag) => setMailAn(a);

export function MailAnAlleFenster() {
  return <Show when={mailAn()} keyed>{(x) => <MailDialog a={x} onZu={() => setMailAn(null)} />}</Show>;
}
function MailDialog(p: { a: MailAuftrag; onZu: () => void }) {
  const a = p.a;
  const [betreff, setBetreff] = createSignal(a.betreff ?? '');
  // {signatur} gleich sichtbar einsetzen (wie bisher): die eigene Signatur, ab Werk Name, Funktion und Büro
  const [text, setText] = createSignal((a.text ?? '{anrede}\n\n\n\nMit freundlichen Grüßen\n\n{signatur}').replaceAll('{signatur}', meineSignatur()));
  // Empfänger: die übergebenen Kontakte und, wer im Fenster dazukommt (aus den Adressen gewählt) – wie bisher in jedem Mail-Fenster
  const [dazuIds, setDazuIds] = createSignal<string[]>([]);
  const kontakte = createMemo(() => [...a.ids, ...dazuIds().filter((id) => !a.ids.includes(id))].map((id) => sicht.kontakt?.[id]).filter((k): k is Zeile => !!k && !k.geloescht));
  const waehlbar = () => lebende('kontakt').filter((k) => String(k.werte.email ?? '').includes('@') && !kontakte().some((x) => x.id === k.id))
    .map((k) => ({ wert: k.id, titel: `${String(k.werte.name ?? '')} · ${String(k.werte.email)}` })).sort((x, y) => x.titel.localeCompare(y.titel, 'de'));
  const kontaktDazu = (id: string) => { setDazuIds((l) => [...l, id]); setGewaehlt((g) => new Set([...g, id])); };
  const adresse = (k: Zeile) => String(a.an?.(k.id) || k.werte.email || ''), anrede = (k: Zeile) => a.anrede?.(k.id) || anredeVon(k.werte);
  const mitAdresse = () => kontakte().filter((k) => adresse(k).includes('@')), ohne = () => kontakte().filter((k) => !adresse(k).includes('@'));
  const [merk, setMerk] = createSignal(true), [kopie, setKopie] = createSignal(false), [vonMir, setVonMir] = createSignal(false);
  const meinPostfach = () => Object.values(sicht.postfach ?? {}).find((x) => !x.geloescht && x.werte.inhaber === ich().id && String(x.werte.absender ?? '').includes('@'));
  const bueroAdresse = () => String(sicht.mailserver?.[MAILSERVER_ID]?.werte.absender ?? '');
  // „Kopie an mich“ (28.11.2026): an die eigene Adresse (Verwaltung → Benutzer), sonst an die Adresse des Büros
  const meineMail = () => [sicht.benutzer?.[ich().id]?.werte.email, sicht.buero?.[BUERO_ID]?.werte.email].map((x) => String(x ?? '')).find((x) => x.includes('@')) ?? '';
  const anBuero = () => !String(sicht.benutzer?.[ich().id]?.werte.email ?? '').includes('@');
  const [gewaehlt, setGewaehlt] = createSignal(new Set(a.vorab ?? a.ids));
  const mit = () => mitAdresse().filter((k) => gewaehlt().has(k.id));
  const umschalten = (id: string) => setGewaehlt((g) => { const n = new Set(g); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Stellschraube dateien: gewählte Dateien sind Dokumente des Projekts (Projektordner: Verweis; vom Gerät: abgelegt)
  const [dateien, setDateien] = createSignal<{ titel: string; anhang: Anhang }[]>([]), [ordner, setOrdner] = createSignal(false), [legt, setLegt] = createSignal('');
  const dazuNehmen = (id: string, titel: string) => setDateien((l) => [...l, { titel, anhang: { art: 'dokument', id } }]);
  const ausOrdner = async (liste: Gewaehlt[]) => {
    setOrdner(false);
    for (const { pfad, groesse: bytes } of liste) {
      const r = await ruf<{ id: string; name: string }>('/api/dokument/verweis', { id: neueKennung(), projekt: a.projekt!, pfad, groesse: bytes, art: 'Versandte Datei' }).catch((e: Error) => { fehlerMelden(e); return null; });
      if (r) dazuNehmen(r.id, r.name);
    }
  };
  const vomGeraet = async (d: File) => {
    setLegt(d.name);
    try {
      // PDF und Bilder bekommen ein Vorschaubild (gelesen vom Dateidienst), Word, Excel und Text gehen ohne
      const inhalt = await base64(d), g = /\.(pdf|jpe?g|png|webp|tiff?)$/i.test(d.name) ? await ruf<{ vorschau: string; seiten: string[] }>('/api/dokument/lesen', { name: d.name, inhalt }) : { vorschau: '', seiten: [] };
      // Ordner wie beim Ablegen nach der erkannten Art, sonst „Eingang“ (Entscheidung 07.12.2026) – rechnet der Server aus dem gelesenen Text
      const r = await ruf<{ id: string; name: string }>('/api/dokument/ablegen', { id: neueKennung(), projekt: a.projekt!, art: 'Versandte Datei', name: d.name, ordner_erkennen: 'ja', text: g.seiten.join('\n').slice(0, 100000), inhalt, vorschau: g.vorschau, eingang: heuteIso() });
      dazuNehmen(r.id, r.name);
    } finally { setLegt(''); }
  };
  // Adressen ohne Kontakt (von Hand; Anrede „Sehr geehrte Damen und Herren,“)
  const [freie, setFreie] = createSignal<string[]>(a.freie ?? []), [neueAdresse, setNeueAdresse] = createSignal('');
  const adresseDazu = () => {
    const x = neueAdresse().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) { hinweis('Bitte eine gültige E-Mail-Adresse eintragen.', { art: 'fehler' }); return; }
    if (!freie().includes(x)) setFreie((l) => [...l, x]); setNeueAdresse('');
  };
  // Textvorlagen fürs ganze Büro (wie bisher „📋 Vorlage“): einsetzen, aus dem Geschriebenen speichern, verwalten unter Verwaltung → Textvorlagen
  const projektName = () => (a.projekt ? verweisname('projekt', a.projekt) : '');
  const vorlageNehmen = (id: string) => {
    const v = sicht.textvorlage?.[id]; if (!v) return;
    const o = { projekt: projektName(), frist: datumText(datumPlus(heuteIso(), { tage: 7 })), ich: String(sicht.benutzer?.[ich().id]?.werte.name ?? '') };
    if (String(v.werte.betreff ?? '').trim()) setBetreff(vorlageEinsetzen(String(v.werte.betreff), o));
    setText(vorlageEinsetzen(String(v.werte.text ?? ''), o));
  };
  const vorlageSpeichern = () => {
    if (!text().trim()) { hinweis('Erst einen Text schreiben.', { art: 'fehler' }); return; }
    const name = (betreff().trim() || text().trim().split('\n')[0]!).slice(0, 60);
    ausfuehren({ objekt: 'textvorlage', art: 'anlegen', objektId: neueKennung(), werte: { name, betreff: alsVorlage(betreff().trim(), projektName()), text: alsVorlage(text().trim(), projektName()) } }, 'Als Vorlage speichern');
    hinweis(`Als Vorlage „${name}“ gespeichert${projektName() ? ' – der Projektname wird beim Einsetzen ersetzt' : ''}.`);
  };
  const anzahl = () => mit().length + freie().length;
  const fuellen = (t: string, k?: Zeile) => Object.entries(k ? a.platzhalter?.(k.id) ?? {} : {}).reduce((x, [n, w]) => x.replaceAll(`{${n}}`, w), t.replaceAll('{anrede}', k ? anrede(k) : 'Sehr geehrte Damen und Herren,').replaceAll('{firma}', k ? String(k.werte.name ?? '') : ''));
  // Stellschraube jeEmpfaenger: eigens geänderte Mails je Kontakt; sonst gilt die Vorlage, ausgefüllt für die Empfänger:in
  const [eigene, setEigene] = createSignal<Record<string, { betreff: string; text: string }>>({});
  const [zeige, setZeige] = createSignal<string>('vorlage');   // Kontakt oder „vorlage“; ab Werk die Vorlage (Entscheidung 18.12.2026 – vorher die erste Empfänger:in)
  const mailVon = (k: Zeile) => eigene()[k.id] ?? { betreff: fuellen(betreff().trim(), k), text: fuellen(text(), k) };
  const offen = () => (!a.jeEmpfaenger || zeige() === 'vorlage' ? null : mit().find((k) => k.id === zeige()) ?? mit()[0] ?? null);
  const stelle = () => { const k = offen(); return k ? mit().indexOf(k) : -1; };
  const blaettern = (d: number) => { const n = mit().length; if (!n) return; const i = stelle() + d; setZeige(i < 0 || i >= n ? 'vorlage' : mit()[i]!.id); };
  const eigenSetzen = (feld: 'betreff' | 'text', w: string) => { const k = offen()!; setEigene((e) => ({ ...e, [k.id]: { ...mailVon(k), [feld]: w } })); };
  const ok = () => {
    if (!betreff().trim()) { hinweis('Bitte einen Betreff eintragen.', { art: 'fehler' }); return; }
    if (a.dateien && !dateien().length) { hinweis('Bitte mindestens eine Datei wählen.', { art: 'fehler' }); return; }
    const anhaengeFuer = (k: Zeile) => [...(a.anhaengeJe?.(k.id) ?? a.anhaenge ?? []), ...dateien()].map((x) => anhangText(x.anhang)).join('\n') || null;
    const namen = [...mit().map((k) => String(k.werte.name ?? '')), ...freie()];
    const erste = mit()[0], pf = vonMir() ? meinPostfach()!.id : null;
    ausfuehrenMehrere([...mit().map((k) => ({ objekt: 'nachricht', art: 'anlegen' as const, objektId: neueKennung(), werte: { an: adresse(k), kontakt: k.id, betreff: mailVon(k).betreff.trim(), postfach: pf,
      text: mailVon(k).text, art: 'mitteilung', stand: 'wartet', projekt: a.projekt ?? null, quelle: a.quelle?.(k.id) ?? `kontakt|${k.id}`, anhaenge: anhaengeFuer(k) } })),
    ...freie().map((x) => ({ objekt: 'nachricht', art: 'anlegen' as const, objektId: neueKennung(), werte: { an: x, kontakt: null, betreff: fuellen(betreff().trim()), postfach: pf,
      text: fuellen(text()), art: 'mitteilung', stand: 'wartet', projekt: a.projekt ?? null, quelle: `adresse|${x}`, anhaenge: [...(a.anhaenge ?? []), ...dateien()].map((y) => anhangText(y.anhang)).join('\n') || null } })),
    // Kopie an mich (wie bisher): eine Mail wie die erste, ohne Anhänge
    ...(kopie() && namen.length && meineMail().includes('@') ? [{ objekt: 'nachricht', art: 'anlegen' as const, objektId: neueKennung(), werte: { an: meineMail(), betreff: `Kopie: ${erste ? mailVon(erste).betreff.trim() : fuellen(betreff().trim())}`, postfach: pf,
      text: `Kopie der Mail an ${namen.length} ${namen.length === 1 ? 'Empfänger:in' : 'Empfänger:innen'} (${namen.join(', ')}):\n\n${erste ? mailVon(erste).text : fuellen(text())}`, art: 'mitteilung', stand: 'wartet', projekt: a.projekt ?? null, quelle: 'kopie' } }] : []),
    ...(a.merken && merk() && (betreff() !== (a.betreff ?? '') || text() !== (a.text ?? '')) ? a.merken.tun(betreff(), text()) : []),
    ...(a.dazu?.(mit().map((k) => k.id), dateien().map((x) => x.titel)) ?? [])], `${a.titel}: ${anzahl()} Mails`);
    hinweis(`${anzahl()} ${anzahl() === 1 ? 'Mail steht' : 'Mails stehen'} im Postausgang – rückgängig mit Strg+Z, solange sie noch nicht verschickt sind.`);
    p.onZu();
  };
  return (
    <Dialog titel={a.titel} breit onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!anzahl() || !darf('nachricht', 'schreiben') || !!legt()} onClick={ok}>In den Postausgang ({anzahl()})</button></>}>
      <div class="formular">
        <p class="still-text">Je Kontakt eine eigene Mail – niemand sieht die anderen. <b>{'{anrede}'}</b> wird ersetzt, z. B. „{mit()[0] ? anrede(mit()[0]!) : 'Sehr geehrte Damen und Herren,'}“.</p>
        {/* An (wie jedes Feld: Titel darüber): die vorgeschlagenen Kontakte zum An- und Abhaken, Adressen von Hand als Kapseln,
            darunter weitere aus den Adressen oder eine Adresse eintippen – immer da, auch wenn noch niemand vorgeschlagen ist */}
        <div class="mail-an-feld"><span class="feld-titel" id="mail-an-titel">An{anzahl() ? ` (${anzahl()})` : ''}</span>
          <div class="mail-an" role="group" aria-labelledby="mail-an-titel">
            <Show when={mitAdresse().length || freie().length} fallback={<p class="still-text klein-text">{a.projekt ? 'Im Projekt hat noch niemand mit E-Mail-Adresse eine Rolle.' : 'Noch keine Empfänger:in.'} Unten einen Kontakt aus den Adressen wählen oder eine Adresse eintragen.</p>}>
              <div class="mail-an-liste">
                <For each={mitAdresse()}>{(k) => <label><input type="checkbox" checked={gewaehlt().has(k.id)} onChange={() => umschalten(k.id)} /> <Show when={a.jeEmpfaenger} fallback={<span class="mail-an-name">{String(k.werte.name ?? '')}</span>}>
                  <button type="button" class="knopf-link mail-an-name" classList={{ aktiv: offen()?.id === k.id }} title="Mail an diese Empfänger:in ansehen und ändern" onClick={() => setZeige(k.id)}>{String(k.werte.name ?? '')}{eigene()[k.id] ? ' ✎' : ''}</button></Show> <small class="still-text">{adresse(k)}</small></label>}</For>
                <For each={freie()}>{(x) => <span class="pille">{x}<Show when={verweisNeu(KONTAKT_FELD, () => {})}><button type="button" class="knopf klein still" title="Als Kontakt in die Adressen" aria-label={`${x} als Kontakt anlegen`}
                  onClick={() => verweisNeu(KONTAKT_FELD, (id) => { setFreie((l) => l.filter((y) => y !== x)); kontaktDazu(id); })!.tun(x)}>＋ Kontakt</button></Show><button type="button" class="knopf klein still" aria-label={`${x} herausnehmen`} onClick={() => setFreie((l) => l.filter((y) => y !== x))}>✕</button></span>}</For>
              </div>
            </Show>
            <div class="mail-an-dazu">
              {/* Firma, Name oder E-Mail eintippen – gibt es sie nicht, „als Kontakt anlegen …“ (17.12.2026, wie in jedem Kontaktfeld) */}
              <Auswahlliste titel="Kontakt aus den Adressen" platzhalter="＋ Kontakt aus den Adressen …" optionen={waehlbar()} wert={null} onWert={kontaktDazu} neu={verweisNeu(KONTAKT_FELD, kontaktDazu)} />
              <div class="feld"><input type="email" aria-label="Weitere Adresse" placeholder="Weitere Adresse, z. B. name@firma.de" value={neueAdresse()} onInput={(e) => setNeueAdresse(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adresseDazu(); } }} /></div>
              <button type="button" class="knopf" disabled={!neueAdresse().trim()} onClick={adresseDazu}>Dazu</button>
            </div>
          </div>
        </div>
        {/* jeEmpfaenger: ◀ ▶ blättert durch die Mails (vor der ersten bzw. nach der letzten steht die Vorlage für alle) */}
        <Show when={a.jeEmpfaenger && mit().length}>
          <div class="mail-blaettern">
            <button type="button" class="knopf klein" aria-label="Vorherige Mail" onClick={() => blaettern(-1)}>◀</button>
            <span class="mail-blaettern-titel">{offen() ? <>Mail an <b>{String(offen()!.werte.name ?? '')}</b> ({stelle() + 1} von {mit().length}){eigene()[offen()!.id] ? ' · eigens geändert' : ''}</> : <>Vorlage für alle ({mit().length} {mit().length === 1 ? 'Mail' : 'Mails'})</>}</span>
            <button type="button" class="knopf klein" aria-label="Nächste Mail" onClick={() => blaettern(1)}>▶</button>
          </div>
          {/* Knöpfe immer in der Zeile darunter, der Pfeil ▶ steht ganz rechts – nichts springt beim Blättern (17.12.2026) */}
          <div class="reihe mail-blaettern-knoepfe">
            <Show when={offen()} fallback={<button type="button" class="knopf klein" onClick={() => setZeige(mit()[0]?.id ?? 'vorlage')}>Mails ansehen</button>}>
              <button type="button" class="knopf klein" onClick={() => setZeige('vorlage')}>Vorlage für alle bearbeiten</button></Show>
            <Show when={offen() && eigene()[offen()!.id]}><button type="button" class="knopf klein still" onClick={() => { const id = offen()!.id; setEigene((e) => { const n = { ...e }; delete n[id]; return n; }); }}>↺ wie die Vorlage</button></Show>
          </div>
          <Show when={offen() && eigene()[offen()!.id]}><p class="still-text klein-text">Diese Mail ist eigens geändert – Änderungen an der Vorlage gelten für sie nicht mehr.</p></Show>
        </Show>
        <Show when={offen()} fallback={<>
          <div class="feld"><label for="mail-betreff">Betreff</label><input id="mail-betreff" value={betreff()} onInput={(e) => setBetreff(e.currentTarget.value)} /></div>
          <div class="feld"><label for="mail-text">Text</label><textarea id="mail-text" rows={10} value={text()} onInput={(e) => setText(e.currentTarget.value)} /></div></>}>
          {(k) => <>
            <div class="feld"><label for="mail-betreff">Betreff</label><input id="mail-betreff" value={mailVon(k()).betreff} onInput={(e) => eigenSetzen('betreff', e.currentTarget.value)} /></div>
            <div class="feld"><label for="mail-text">Text</label><textarea id="mail-text" rows={10} value={mailVon(k()).text} onInput={(e) => eigenSetzen('text', e.currentTarget.value)} /></div>
            <Show when={a.anhaengeJe ?? a.anhaenge}><p class="still-text klein-text">Anhänge: <b>{[...(a.anhaengeJe?.(k().id) ?? a.anhaenge ?? []), ...dateien()].map((x) => x.titel).join(' · ') || 'keine'}</b></p></Show></>}
        </Show>
        {/* Absender (28.11.2026): Projektmails ab Werk über das Büro; mit eigenem Postfach wählbar „von mir“ */}
        <Show when={meinPostfach()}>
          <div class="auswahl segment" role="radiogroup" aria-label="Absender">
            <button type="button" role="radio" aria-checked={!vonMir()} classList={{ aktiv: !vonMir() }} onClick={() => setVonMir(false)}>über das Büro{bueroAdresse() ? ` (${bueroAdresse()})` : ''}</button>
            <button type="button" role="radio" aria-checked={vonMir()} classList={{ aktiv: vonMir() }} onClick={() => setVonMir(true)}>von mir ({String(meinPostfach()!.werte.absender ?? '')})</button>
          </div>
        </Show>
        <div class="reihe mail-optionen">
          <Show when={a.merken}><label><input type="checkbox" checked={merk()} onChange={(e) => setMerk(e.currentTarget.checked)} /> {a.merken!.titel}</label></Show>
          <label title={meineMail() ? `Eine Kopie geht an ${meineMail()}${anBuero() ? ' (Büro – eigene Adresse unter Verwaltung → Benutzer)' : ''}` : 'Dafür fehlt eine E-Mail-Adresse (Verwaltung → Benutzer oder Büro)'}><input type="checkbox" disabled={!meineMail().includes('@')} checked={kopie()} onChange={(e) => setKopie(e.currentTarget.checked)} /> Kopie an mich</label>
          <Auswahlliste titel="Textvorlage" aussehen="kapsel" platzhalter="Vorlage …" wert={null} onWert={vorlageNehmen}
            optionen={lebende('textvorlage').map((v) => ({ wert: v.id, titel: String(v.werte.name ?? '') })).sort((x, y) => x.titel.localeCompare(y.titel, 'de'))}
            aktionen={[{ titel: 'Als Vorlage speichern', tun: vorlageSpeichern, gesperrt: !darf('textvorlage', 'schreiben') }, { titel: 'Vorlagen verwalten …', tun: () => { p.onZu(); appOeffnen('verwaltung', 'textvorlagen'); } }]} />
          <Show when={a.vorlage}><button type="button" class="knopf klein still" onClick={() => { setBetreff(a.vorlage!.betreff); setText(a.vorlage!.text); }}>↺ Text der Vorlage</button></Show>
        </div>
        <Show when={a.dateien && a.projekt}>
          <fieldset class="mail-dateien"><legend>Dateien ({dateien().length})</legend>
            <For each={dateien()}>{(x, i) => <div class="mail-datei"><span>{x.titel}</span><button type="button" class="knopf klein still" aria-label={`${x.titel} herausnehmen`} onClick={() => setDateien((l) => l.filter((_, j) => j !== i()))}>✕</button></div>}</For>
            <Show when={legt()}><p class="still-text klein-text">„{legt()}“ wird abgelegt …</p></Show>
            <div class="knopf-reihe">
              <button type="button" class="knopf klein" onClick={() => setOrdner(true)}>Aus dem Projektordner …</button>
              <button type="button" class="knopf klein" disabled={!!legt()} onClick={() => dateiWaehlen('application/pdf,.pdf,image/*,.doc,.docx,.xls,.xlsx,.odt,.ods,.rtf,.txt,.csv', vomGeraet, { mehrere: true })}>Vom Gerät …</button>
            </div>
            <p class="still-text klein-text">Die Dateien gehen im Original mit und stehen danach beim Projekt (vom Gerät im Projektordner unter „Post“).</p>
          </fieldset>
          <Show when={ordner()}><ProjektDateiWahl projekt={a.projekt!} titel="Anhänge aus dem Projektordner" onWahl={(l) => void ausOrdner(l)} onZu={() => setOrdner(false)} /></Show>
        </Show>
        <Show when={a.anhaenge?.length}><p class="still-text klein-text">Anhänge (entstehen beim Versand aus dem dann aktuellen Stand): <b>{a.anhaenge!.map((x) => x.titel).join(' · ')}</b></p></Show>
        <Show when={a.anhaengeJe && mit().length}><p class="still-text klein-text">Anhänge je Firma (entstehen beim Versand): <For each={mit().slice(0, 6)}>{(k, i) => <>{i() ? ' · ' : ''}<b>{String(k.werte.name ?? '')}</b>: {a.anhaengeJe!(k.id).length} Dateien</>}</For>{mit().length > 6 ? ' …' : ''}</p></Show>
        <Show when={ohne().length}><p class="still-text klein-text">Ohne E-Mail-Adresse, bekommen nichts ({ohne().length}): <For each={ohne().slice(0, 10)}>{(k, i) => <>{i() ? ', ' : ''}{String(k.werte.name ?? '')}</>}</For>{ohne().length > 10 ? ' …' : ''}</p></Show>
      </div>
    </Dialog>
  );
}

/** Postausgang: welche Anhänge eine Nachricht bekommt – lesbar statt „druck|ava.lv|…“; sie entstehen erst beim Versand. */
/** Stellschraube kurz: nur die Namen in einer Zeile (z. B. im Schriftverkehr eines Vorgangs) */
export function NachrichtAnhaenge(p: { nachricht: Zeile; kurz?: boolean }) {
  const liste = () => anhaengeVon(p.nachricht.werte).map((a) => {
    if (a.art === 'dokument') { const d = sicht.dokument?.[a.id]; return d && !d.geloescht ? String(d.werte.name ?? 'Dokument') : 'Dokument – gibt es nicht mehr'; }
    if (a.art === 'datei') return `${a.pfad.split('/').pop()} (Projektordner)`;
    if (a.art === 'maildatei') return a.name;
    if (a.art === 'termin') return 'termin.ics (Kalendereinladung)';
    if (a.art === 'bauzeitenplan') { const v = sicht.version?.[a.version]; return v && !v.geloescht ? `Bauzeitenplan „${String(v.werte.name ?? '')}“.pdf` : 'Bauzeitenplan – die Version gibt es nicht mehr'; }
    if (a.art === 'x83') { const lv = sicht.lv?.[a.id]; return lv && !lv.geloescht ? `LV ${nummerUndName(lv.werte)}.X83` : 'X83 – das LV gibt es nicht mehr'; }
    const d = zustand()!.module.flatMap((m) => m.ausdrucke ?? []).find((x) => x.id === a.ausdruck), z = d && sicht[d.objekt]?.[a.id];
    return d && z && !z.geloescht ? `${d.titel}: ${String(z.werte[modell(d.objekt).anzeigeFeld] ?? '')}.pdf` : 'PDF – der Eintrag ist nicht mehr da';
  });
  if (p.kurz) return <Show when={liste().length}><div class="klein-text still-text">📎 {liste().join(' · ')}</div></Show>;
  return <Show when={liste().length}><fieldset><legend>Anhänge</legend><p class="klein-text">{liste().join(' · ')}</p>
    <p class="still-text klein-text">Entstehen beim Verschicken aus dem dann aktuellen Stand – mit den Rechten der Person, die die Nachricht angelegt hat.</p></fieldset></Show>;
}
