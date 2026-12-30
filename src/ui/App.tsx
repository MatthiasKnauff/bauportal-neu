// Das Portal: Einrichtung, Anmeldung, Startseite mit den Kacheln und der Rahmen um jedes Modul (Kopfleiste, Reiter, Rückgängig).
import { RegelAssistentFenster } from './regeln';
import { LoeschAssistentFenster } from './baukasten/loeschassistent';
import './avaloeschen';
import './gebaeudeloeschen';
import { Zeichen, type Zeichenname } from './baukasten/zeichen';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { zeitBerlin, datumKurz } from '../kern/datum';
import { projektnummerVerwenden } from '../kern/werttext';
import { KopfLogo } from './kopflogo';
import { DateiFrageFenster } from './dateifrage';
import { MiniListe } from './allesoffen';
import { NeueTodoFenster } from './neuetodo';
import { Benachrichtigungen } from './benachrichtigung';
import { pulsStarten } from './unterbau/puls';
import { DateiAktionenFenster } from './dateiaktionen';
import { SkizzeEinladenFenster, SkizzeEinladungen, skizzeOeffnen } from './skizzeeinladen';
import { KatalogEinlesen } from './katalogeinlesen';
import { ProjektordnerFenster } from './projektordner';
import { OfficeFenster } from './office';
import { ErinnerungFenster, NeuWahl } from './post';
import { FreigebenFenster } from './freigaben';
import { AblagefrageFenster } from './ablagefrage';
import { FotoAbgleichFenster } from './fotoabgleich';
import { M365Fenster } from './verwaltungsseiten';
import { AbnahmeVorOrt } from './abnahme';
import { Ansehen } from './baukasten/ansehen';
import { designBeobachten, meineWahl } from './unterbau/design';
import { ERSATZ, desktopGewaehlt, desktopWaehlen, handy, handyPlus, handyleistePlaetze, setHandystufe } from './unterbau/geraet';
import { Projektwahl } from './projektwahl';
import { For, Match, Show, Switch, createEffect, createMemo, createRoot, createSignal, on, onCleanup, onMount, untrack } from 'solid-js';
import { createStore } from 'solid-js/store';
import { MERKER, Netzfehler, Serverfehler, appErlaubt, istAdmin, darf, darfBereich, ich, merkeZustand, modell, ruf, setZustand, wartetLange, zustand, type Zustand } from './unterbau/api';
import { fotoLage } from './baukasten/bilder';
import { karteImFenster, setKarteImFenster } from './unterbau/kartendialog';
import { abgelaufen, geraetLeeren, lage, lebende, letzteSchritte, projektOeffnen, rueckgaengig, rueckgaengigBis, sicht, starte, verlauf, wartendAnzahl, wiederholen } from './unterbau/abgleich';
import { MeldenFenster, meineFragen } from './melden';
import { LiveHelfen, LiveTeilen, liveOffen, teiltGerade } from './live';
import { VorfuehrenLeiste, VorfuehrenStarten, fuehrtGeradeVor } from './vorfuehren';
import { AnmeldungAmHandy, HandyBestaetigen, HandyEinrichten, PdfEditorVerbinden } from './handy';
import type { HandyVorgang } from './baukasten/qrwarten';
import { HandyUnterschreiben } from './baukasten/unterschrift';
import { WasIstNeu, neuFuerMich } from './wasistneu';
import { NEUIGKEITEN } from '../kern/neuigkeiten';
import { Scheinwerfer, type Schritt } from './baukasten/scheinwerfer';
import { Verlauf } from './baukasten/verlauf';
import { WerDarfHier } from './rechte';
import { NeuImFensterZeigen } from './baukasten/detailkarte';
import { adresseLesen, offenerEintrag, ortMelden, setKarteSchliessen, verlaufBeobachten, type Ort } from './adresse';
import { AnsichtZeigen, FENSTER, KarteImFensterZeigen, handyAppVon, karteVon, sichtbar, vorgabeFuer } from './ansichten';
import { PreisFenster } from './preisrecherche';
import { KiGespraech, kiGespraechOeffnen } from './kigespraech';
import { steuerungSetzen } from './kisteuerung';
import { Kontextmenue, type Menuepunkt } from './baukasten/kontextmenue';
import { Detailkarte } from './baukasten/detailkarte';
import { Abfolgeleiste } from './baukasten/abfolgeleiste';
import { type Rueckgaengig } from './baukasten/menueleiste';
import { Kopfleiste } from './baukasten/kopfleiste';
import { Suche, type Seite, type Treffer } from './suche';
import { Hilfe } from './hilfe';
import { Startseite } from './startseite';
import { ErkenntnisFenster, WikiWarnung, erkenntnisFesthalten } from './wiki';
import { ruegeAusSuche } from './post';
import { setSprung, springeZu, sprung } from './sprung';
import { AppUmgebung } from './baukasten/rahmen';
import { projektId, setProjektId } from './projekt';
import { BelegFrageFenster, gebaeudeeingabeStarten } from './gebaeudeeingabe';
import { IfcAusgabeFenster } from './ifcausgabe';
import { Uebernahmefenster } from './uebernahme';
import { WohnflaechenFenster } from './wohnflaechen';
import { OrcaImportfenster } from './orcaimport';
import { Aufraeumen } from './aufraeumen';
import { TabelleEinlesen } from './baukasten/tabelleeinlesen';
import { KontaktVomBildschirm, setEinfuegenAn } from './bildschirmkontakt';
import { KontaktErgaenzenFenster } from './kontaktergaenzen';
import { AngebotEinlesenFenster } from './angeboteinlesen';
import { sobaldDa } from './unterbau/sobald';
import { KatalogAusProjekten } from './katalogausprojekten';
import { RechnungEinlesen } from './rechnungeinlesen';
import { DokumentAblage } from './dokumentablage';
import { KontaktAuswahlFenster } from './kontaktauswahl';
import { FeldSetzen } from './baukasten/feldsetzen';
import { ProjektLoeschen } from './projektloeschen';
import { LvLoeschen } from './lvloeschen';
import { VergabeAufheben } from './vergabeaufheben';
import { KorbNachUebernehmen } from './kopierquelle';
import { Druck } from './druck';
import { KostenlisteFenster } from './vergleichsprojekt';
import { AufbauVorschlaegeFenster } from './aufbauvorschlaege';
import { KiFenster } from './baukasten/ki';
import { kiDa, kiModus, kiModusSetzen } from './baukasten/kistand';
import { ExcelVorschau } from './kostenexcel';
import { Grundstueckskarte } from './grundstueckskarte';
import { Auswahlliste } from './baukasten/auswahlliste';
import './projektarchiv';   // Status „Archiviert“ verschiebt auch den Projektordner (14.12.2026)
import { RueckfrageFenster } from './rueckfrage';
import { AnsichtAlsBanner, AnsichtAlsFenster, ansichtAlsMoeglich, ansichtAlsOeffnen } from './ansichtals';
import { Formular, FormularEingabe } from './baukasten/formular';
import { Hinweise } from './baukasten/hinweise';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { BUNDESLAENDER } from '../module/verwaltung/beipackzettel';
import { MailAnAlleFenster } from './versand';
import { holen, vergessen } from './unterbau/speicher';
import { ansichtAnzahl } from './ansichtanzahl';
import { Mittetext } from './baukasten/leereseite';
import { projektTitel } from '../kern/werttext';

/** Reihenfolge im Apps-Menü wie im bisherigen Bauportal (nach der Startseite) */
const APPS_REIHE = ['bautagebuch', 'bauzeitenplan', 'adressen', 'baukosten', 'post', 'dateien', 'ava', 'kataloge', 'zeiten', 'bauantrag', 'waermeschutz', 'wiki', 'akquise', 'personal', 'gebaeudemodell', 'honorar', 'verwaltung'];

/** Der Testserver sagt, was er wird und von wann sein Build ist: Alle Test-Builds bis zur nächsten Freigabe tragen dieselbe Nummer –
 *  am Zeitpunkt ist zu sehen, ob der neue Stand schon läuft („wird v0.1.282 · Stand 23.12.26, 04:29“). */
const testStand = () => { const z = zustand()!, wann = z.stand ? zeitBerlin(z.stand) : ''; return `wird ${z.version}${wann ? ` · Stand ${wann}` : ''}`; };

export function App() {
  const [bereit, setBereit] = createSignal(false);
  const [stoerung, setStoerung] = createSignal('');

  const laden = async () => {
    setStoerung('');
    let z: Zustand;
    try {
      z = await ruf<Zustand>('/api/zustand');
      merkeZustand(z);
    } catch (e) {
      // ohne Netz: mit dem zuletzt bekannten Zustand und den Daten im Gerät weiterarbeiten
      const alt = holen<Zustand | null>(MERKER, null);
      if (!(e instanceof Netzfehler) || !alt) { setStoerung((e as Error).message); return; }
      z = alt;
    }
    setZustand(z);
    if (z.benutzer && !z.benutzer.vorlaeufig) {
      gebaeudeeingabeStarten();
      await starte(z);
      // das Gebäudemodell kommt mit dem geöffneten Projekt aufs Gerät (Entscheidung 41)
      createRoot(() => createEffect(() => { const p = projektId(); if (p) void projektOeffnen(p).catch(fehlerMelden); }));
      setBereit(true);
    }
  };
  onMount(laden);
  // Design der Person in jedem Fenster des Bauportals (wie bisher): Portal und die kleinen Fenster („Zu tun“ und die Karten daraus)
  designBeobachten();

  return (
    <>
      <Show when={zustand()?.umgebung === 'test'}><div class="banner">Testserver – {testStand()}</div></Show>
      <AnsichtAlsBanner /><AnsichtAlsFenster /><RueckfrageFenster />
      <Switch fallback={<Mittetext text={stoerung() || 'Bauportal wird geladen …'}><Show when={stoerung()}><button class="knopf" onClick={laden}>Erneut versuchen</button></Show></Mittetext>}>
        {/* Handy: Seiten hinter den QR-Codes der Handy-Anmeldung – auch ohne Anmeldung am Handy */}
        <Match when={zustand() && handyLink.anmelden}><HandyBestaetigen token={handyLink.anmelden!} /></Match>
        <Match when={zustand() && handyLink.einrichten}><HandyEinrichten token={handyLink.einrichten!} /></Match>
        <Match when={zustand() && handyLink.unterschrift}><HandyUnterschreiben token={handyLink.unterschrift!} /></Match>
        <Match when={zustand() && !zustand()!.eingerichtet}><Einrichtung /></Match>
        <Match when={zustand() && (!zustand()!.benutzer || abgelaufen())}><Anmeldung hinweis={abgelaufen() ? 'Deine Anmeldung ist abgelaufen. Deine Änderungen im Gerät bleiben erhalten.' : ''} /></Match>
        <Match when={zustand()?.benutzer?.vorlaeufig}><EigenesKennwort /></Match>
        <Match when={bereit() && handyLink.pdfeditor}><PdfEditorVerbinden code={handyLink.pdfeditor!} /></Match>
        <Match when={bereit() && miniLink}><MiniListe art={miniLink!} /></Match>
        <Match when={bereit() && einzelkarte}><Kartenfenster objekt={einzelkarte![0]!} id={einzelkarte![1]!} /></Match>
        <Match when={bereit()}><Portal /></Match>
      </Switch>
      <Hinweise />
      <Kontextmenue />
      <Uebernahmefenster />
      <IfcAusgabeFenster />
      <OrcaImportfenster />
      <Aufraeumen />
      <TabelleEinlesen />
      <KontaktVomBildschirm /><KontaktErgaenzenFenster />
      <AngebotEinlesenFenster />
      <KatalogAusProjekten />
      <RechnungEinlesen />
      <ExcelVorschau />
      <Grundstueckskarte />
      <Ansehen />
      <KontaktAuswahlFenster />
      <FeldSetzen />
      <ProjektLoeschen />
      <LvLoeschen />
      <VergabeAufheben />
      <KorbNachUebernehmen />
      <MailAnAlleFenster />
      <LoeschAssistentFenster /><RegelAssistentFenster />
      <DateiAktionenFenster />
      <SkizzeEinladenFenster />
      <Show when={bereit() && !einzelkarte && !miniLink}><SkizzeEinladungen /></Show>
      <Show when={bereit() && !einzelkarte && !miniLink && darf('aufgabe', 'lesen')}><Benachrichtigungen /></Show>
      <KarteImFensterZeigen />
      <NeuImFensterZeigen />
      <Druck />
      <NeuWahl /><NeueTodoFenster /><KatalogEinlesen /><ProjektordnerFenster /><OfficeFenster /><ErinnerungFenster /><FreigebenFenster /><AblagefrageFenster /><FotoAbgleichFenster /><M365Fenster /><ErkenntnisFenster /><WikiWarnung />
      <AbnahmeVorOrt />
      <KiFenster />
      <PreisFenster />
      <KostenlisteFenster /><AufbauVorschlaegeFenster /><BelegFrageFenster /><WohnflaechenFenster />
      <DateiFrageFenster />
      <Show when={fotoLage() || wartetLange() > 0}><div class="warte" role="status">{fotoLage() || 'Einen Moment …'}</div></Show>
    </>
  );
}

function Einrichtung() {
  const [schritt, setSchritt] = createSignal(1);
  const [w, setW] = createStore({ bueroname: '', bundesland: '', name: '', anmeldename: '', kennwort: '', musterprojekt: true });
  const [fehler, setFehler] = createStore<{ text: string; felder: Record<string, string> }>({ text: '', felder: {} });
  const [laeuft, setLaeuft] = createSignal(false);
  const weiter = async (e: Event) => {
    e.preventDefault();
    setFehler({ text: '', felder: {} });
    if (schritt() === 2) {
      const f: Record<string, string> = {};
      if (!w.name.trim()) f.name = 'Bitte deinen Namen eintragen';
      if (w.anmeldename.trim().length < 2) f.anmeldename = 'Bitte einen Anmeldenamen eintragen';
      if (w.kennwort.length < 10) f.kennwort = 'Das Kennwort braucht mindestens 10 Zeichen';
      if (Object.keys(f).length) { setFehler({ text: '', felder: f }); return; }
    }
    if (schritt() < 3) { setSchritt(schritt() + 1); return; }
    setLaeuft(true);
    try { await ruf('/api/einrichtung', { ...w }); location.reload(); }
    catch (err) {
      const felder = err instanceof Serverfehler ? err.felder ?? {} : {};
      setFehler({ text: Object.keys(felder).length ? '' : (err as Error).message, felder });
      if (Object.keys(felder).length) setSchritt(2);
    } finally { setLaeuft(false); }
  };
  const feld = (name: 'bueroname' | 'name' | 'anmeldename' | 'kennwort', titel: string, typ = 'text', auto = 'off') => (
    <FormularEingabe id={'e-' + name} feld={{ name, titel, typ, auto }} wert={w[name]} fehler={fehler.felder[name]} onWert={(x) => setW(name, x)} />
  );
  return (
    <div class="mitte">
      <form class="formular" onSubmit={weiter}>
        <Abfolgeleiste bisher eingebettet aktiv={String(schritt())} onWahl={(id) => setSchritt(Number(id))} schritte={[{ id: '1', titel: 'Büro' }, { id: '2', titel: 'Konto' }, { id: '3', titel: 'Ausprobieren' }]} />
        <Switch>
          <Match when={schritt() === 1}>
            <h1>Bauportal einrichten</h1>
            <p class="still-text">Dieses Bauportal ist neu. In drei Schritten ist es startklar – alles lässt sich später in der Verwaltung ändern.</p>
            {feld('bueroname', 'Name des Büros')}
            <div class="feld">
              <label for="e-land">Bundesland</label>
              <Auswahlliste id="e-land" titel="Bundesland" wert={w.bundesland} onWert={(x) => setW('bundesland', x)}
                optionen={[{ wert: '', titel: 'später wählen' }, ...BUNDESLAENDER.map((b) => ({ wert: b, titel: b }))]} />
              <div class="still-text klein-text">Vorgabe für Bauanträge und Landesrecht, je Projekt änderbar.</div>
            </div>
          </Match>
          <Match when={schritt() === 2}>
            <h1>Dein Konto</h1>
            <p class="still-text">Das erste Konto darf alles (Administrator:in). Weitere Benutzer legst du danach in der Verwaltung an.</p>
            {feld('name', 'Dein Name', 'text', 'name')}
            {feld('anmeldename', 'Anmeldename (z. B. Kürzel oder E-Mail-Adresse)', 'text', 'username')}
            {feld('kennwort', 'Kennwort (mindestens 10 Zeichen)', 'password', 'new-password')}
          </Match>
          <Match when={schritt() === 3}>
            <h1>Zum Ausprobieren</h1>
            <p class="still-text">Ein Musterprojekt mit drei Kontakten zeigt, wie alles zusammenhängt. Es lässt sich jederzeit löschen.</p>
            <div class="feld quer">
              <label for="e-muster">Musterprojekt anlegen</label>
              <button type="button" id="e-muster" role="switch" aria-checked={w.musterprojekt} class="schalter" classList={{ aktiv: w.musterprojekt }} onClick={() => setW('musterprojekt', !w.musterprojekt)}><span /></button>
            </div>
          </Match>
        </Switch>
        <Show when={fehler.text}><div class="feld-fehler" role="alert">{fehler.text}</div></Show>
        <div class="reihe">
          <Show when={schritt() > 1}><button type="button" class="knopf" onClick={() => setSchritt(schritt() - 1)}>Zurück</button></Show>
          <button class="knopf haupt" type="submit" disabled={laeuft()}>{schritt() < 3 ? 'Weiter' : 'Einrichten und anmelden'}</button>
        </div>
      </form>
    </div>
  );
}

const handyLink = (() => { const q = new URLSearchParams(location.search); return { anmelden: q.get('handy'), einrichten: q.get('handy-einrichten'), unterschrift: q.get('handy-unterschrift'), pdfeditor: q.get('pdfeditor') }; })();

/** Startkennwort (wie bisher): beim ersten Anmelden ein eigenes Kennwort vergeben – vorher geht nichts anderes. */
function EigenesKennwort() {
  return (
    <div class="mitte">
      <Formular titel="Eigenes Kennwort vergeben" knopf="Kennwort speichern" pfad="/api/kennwort"
        text={`Willkommen, ${zustand()!.benutzer!.name}! Du bist mit einem Startkennwort angemeldet. Bitte vergib jetzt ein eigenes – mindestens 10 Zeichen.`}
        felder={[
          { name: 'altesKennwort', titel: 'Startkennwort', typ: 'password', auto: 'current-password' },
          { name: 'kennwort', titel: 'Neues Kennwort (mindestens 10 Zeichen)', typ: 'password', auto: 'new-password' },
        ]} onFertig={() => location.reload()} />
      <p><button type="button" class="knopf still" onClick={() => void ruf('/api/abmelden', {}).finally(() => location.reload())}>Abmelden</button></p>
    </div>
  );
}

// „Kennwort vergessen“ (Wunsch 10.12.2026): der Link aus der Mail öffnet das Bauportal mit ?kennwort=<Schlüssel>
const kennwortLink = new URLSearchParams(location.search).get('kennwort');
function Anmeldung(p: { hinweis: string }) {
  // außerhalb des Büronetzes kommt nach dem Kennwort der QR-Code für das Handy (ui/handy.tsx)
  const [handy, setHandy] = createSignal<HandyVorgang | null>(null);
  const [art, setArt] = createSignal<'anmelden' | 'vergessen' | 'gesendet' | 'neu' | 'gesetzt'>(kennwortLink ? 'neu' : 'anmelden');
  const zurAnmeldung = () => { history.replaceState(null, '', location.pathname); setArt('anmelden'); };
  return (
    <div class="mitte">
      <Show when={handy()} keyed fallback={<>
        <Show when={art() === 'anmelden'}>
          <Formular titel="Bauportal" text={p.hinweis || undefined} knopf="Anmelden" pfad="/api/anmelden" onFertig={(a) => { const h = (a as { handy?: HandyVorgang }).handy; if (h) setHandy(h); else location.reload(); }}
            felder={[
              { name: 'anmeldename', titel: 'Anmeldename', auto: 'username' },
              { name: 'kennwort', titel: 'Kennwort', typ: 'password', auto: 'current-password' },
            ]} />
          <p><button type="button" class="knopf still" onClick={() => setArt('vergessen')}>Kennwort vergessen?</button></p>
        </Show>
        <Show when={art() === 'vergessen'}>
          <Formular titel="Kennwort vergessen" text="Wir schicken dir einen Link zum Neusetzen an die E-Mail-Adresse, die bei deinem Konto hinterlegt ist." knopf="Link schicken" pfad="/api/kennwort/vergessen"
            felder={[{ name: 'wer', titel: 'Anmeldename oder E-Mail-Adresse', auto: 'username' }]} onFertig={() => setArt('gesendet')} />
          <p><button type="button" class="knopf still" onClick={zurAnmeldung}>Zurück zur Anmeldung</button></p>
        </Show>
        <Show when={art() === 'gesendet'}>
          <Mittetext text="Wenn es dazu ein Konto mit E-Mail-Adresse gibt, kommt gleich eine Mail mit dem Link zum Neusetzen (eine Stunde gültig)." />
          <p><button type="button" class="knopf still" onClick={zurAnmeldung}>Zurück zur Anmeldung</button></p>
        </Show>
        <Show when={art() === 'neu'}>
          <Formular titel="Neues Kennwort" text="Vergib ein neues Kennwort – mindestens 10 Zeichen. Danach meldest du dich damit an." knopf="Kennwort speichern" pfad="/api/kennwort/neu"
            fest={{ schluessel: kennwortLink }} felder={[{ name: 'kennwort', titel: 'Neues Kennwort', typ: 'password', auto: 'new-password' }]} onFertig={() => setArt('gesetzt')} />
          <p><button type="button" class="knopf still" onClick={zurAnmeldung}>Zurück zur Anmeldung</button></p>
        </Show>
        <Show when={art() === 'gesetzt'}>
          <Mittetext text="Dein neues Kennwort gilt. Alle bisherigen Anmeldungen sind beendet." />
          <p><button type="button" class="knopf haupt" onClick={zurAnmeldung}>Zur Anmeldung</button></p>
        </Show>
      </>}>{(v) => <AnmeldungAmHandy v={v} onZurueck={() => setHandy(null)} />}</Show>
    </div>
  );
}

/** Rückgängig für alle Fenster des Bauportals – Hauptfenster, Karte und Details im eigenen Fenster (07.12.2026: dort fehlte es). */
const RUECKGAENGIG: Rueckgaengig = { zurueck: () => verlauf().zurueck > 0, vor: () => verlauf().vor > 0, onZurueck: rueckgaengig, onVor: wiederholen, zahl: () => verlauf().zurueck, letzte: letzteSchritte, onBis: rueckgaengigBis };
/** Strg+Z / Strg+Y (Strg+Umschalt+Z) – in Feldern gilt das Rückgängig des Browsers; suche: Strg+K (nur im Hauptfenster). */
function rueckgaengigTasten(suche?: () => void): void {
  const taste = (e: KeyboardEvent) => {
    const ziel = e.target as HTMLElement;
    if (suche && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); suche(); return; }   // Suche über alles – auch aus Feldern
    if (!(e.ctrlKey || e.metaKey) || ziel.matches('input, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); rueckgaengig(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); wiederholen(); }
  };
  onMount(() => document.addEventListener('keydown', taste));
  onCleanup(() => document.removeEventListener('keydown', taste));
}

// Eine Karte im eigenen Browserfenster (?karte=objekt:kennung) – nur aus dem kleinen Fenster „Zu tun“ (aus dem Bauportal zieht man Fenster hinaus).
const einzelkarte = new URLSearchParams(location.search).get('karte')?.split(':') ?? null;
/** kleines Fenster „Zu tun“ / „Meine To-dos“ (Widget, 05.12.2026) */
const miniLink = ((m) => (m === 'zutun' || m === 'todos' ? m : null))(new URLSearchParams(location.search).get('mini'));



/** Der Speicherstand unten bzw. in der Kopfleiste – derselbe Text im Hauptfenster und in den eigenen Fenstern. */
const speicherStand = () => lage() === 'verbunden'
  ? (wartendAnzahl() ? 'Wird gespeichert …' : 'Alles gespeichert')
  : lage() === 'laden' ? 'Verbinde …'
  : (wartendAnzahl() ? `Ohne Verbindung – ${wartendAnzahl()} ${wartendAnzahl() === 1 ? 'Änderung wartet' : 'Änderungen warten'}` : 'Ohne Verbindung');

function Kartenfenster(p: { objekt: string; id: string }) {
  const m = modell(p.objekt), id = () => p.id;
  const z = () => { const x = m && sicht[p.objekt]?.[id()]; return x && !x.geloescht ? x : undefined; };
  createEffect(() => { document.title = `${z()?.werte[m?.anzeigeFeld ?? ''] ?? 'Bauportal'}`; });
  // Farbe wie die Karte in ihrer App (und wie im beweglichen Fenster): die App-Farbe des Moduls, zu dem der Eintrag gehört
  createEffect(() => { const f = zustand()?.module.find((mo) => mo.objekte.some((o) => o.name === p.objekt))?.farbe; if (f) document.documentElement.style.setProperty('--app', f); });
  // so hoch wie die Karte (05.12.2026: das Fenster öffnete immer gleich hoch, kurze Karten hatten viel Leerraum) – einmal, wenn sie steht
  // (sobald der Inhalt der Karte steht – statt einer geratenen Wartezeit)
  onMount(() => sobaldDa(() => document.querySelector<HTMLElement>('.kartenfenster .karte-inhalt > *'), () => requestAnimationFrame(() => {
    const k = document.querySelector<HTMLElement>('.kartenfenster .karte'), st = document.querySelector<HTMLElement>('.kartenfenster .status');
    const kopf = k?.querySelector<HTMLElement>('.karte-kopf'), inhalt = k?.querySelector<HTMLElement>('.karte-inhalt');
    if (!k || !inhalt) return;
    // was der Inhalt wirklich braucht (die Karte ist auf Fensterhöhe gestreckt): bis zum Ende des letzten Kinds, dazu der untere Rand
    const letztes = inhalt.lastElementChild as HTMLElement | null, oben = inhalt.getBoundingClientRect().top;
    const inhaltH = (letztes ? letztes.getBoundingClientRect().bottom - oben + inhalt.scrollTop : inhalt.scrollHeight) + parseFloat(getComputedStyle(inhalt).borderBottomWidth || '0') + 8;
    const noetig = (document.querySelector<HTMLElement>('.kartenfenster > .menueleiste')?.offsetHeight ?? 0) + (kopf?.offsetHeight ?? 0) + inhaltH + (st?.offsetHeight ?? 0) + 4;
    const ziel = Math.min(screen.availHeight - 20, noetig + (outerHeight - innerHeight));
    if (Math.abs(ziel - outerHeight) > 24) try { resizeTo(outerWidth, ziel); } catch { /* nicht von uns geöffnet: bleibt */ }
  })));
  rueckgaengigTasten();
  return (
    <div class="kartenfenster">
      {/* Rückgängig und Wieder stehen klein im Kopf der Karte (08.12.2026) – keine eigene Menüleiste nur dafür */}
      <Show when={z()} keyed fallback={<Mittetext text="Diesen Eintrag gibt es nicht (mehr) oder du darfst ihn nicht sehen." />}>
        {(zeile) => <Detailkarte modell={m} zeile={zeile} {...karteVon(p.objekt)} kopfKnoepfe={<>
          <button type="button" class="knopf still" aria-label="Zurück" title="Rückgängig (Strg+Z)" disabled={!RUECKGAENGIG.zurueck()} onClick={() => RUECKGAENGIG.onZurueck()}><Zeichen name="zurueck" groesse={18} /></button>
          <button type="button" class="knopf still" aria-label="Wieder" title="Wiederholen (Strg+Y)" disabled={!RUECKGAENGIG.vor()} onClick={() => RUECKGAENGIG.onVor()}><Zeichen name="wieder" groesse={18} /></button></>} />}
      </Show>
      <div class="status" classList={{ getrennt: lage() === 'getrennt', wartet: wartendAnzahl() > 0 }}><i />{speicherStand()}</div>
    </div>
  );
}

function Portal() {
  const z = () => zustand()!;
  // Schalter „Projektnummer verwenden“ (Büro): gilt für alles, was gleich gezeichnet wird – ohne ihn ist auch das Feld am Projekt weg.
  // Wird er umgestellt, lädt die Seite neu (er steckt in zu vielen Texten, um sie einzeln nachzuziehen).
  const mitNr = () => sicht.buero?.[BUERO_ID]?.werte.projektnummer === true;
  projektnummerVerwenden(mitNr());
  { const f = modell('projekt').felder.find((x) => x.name === 'nummer'); if (f) { f.verborgen = !mitNr(); f.inListe = mitNr(); } }
  createEffect(on(mitNr, () => location.reload(), { defer: true }));
  // App „aus“ für die Rolle (wie bisher): keine Kachel; die Verwaltung bleibt (Mein Konto, Darstellung gehören jeder:m)
  const module = createMemo(() => z().module.filter((m) => appErlaubt(m.id)).map((m) => ({ modul: m, ansichten: m.ansichten.filter(sichtbar) })).filter((m) => m.ansichten.length));
  // '' = Startseite mit den Kacheln. Beim Neuladen bleibt man, wo man war; nach dem Anmelden beginnt man auf der Startseite.
  const gemerkt = (() => { try { return sessionStorage.getItem('bp_modul') ?? ''; } catch { return ''; } })();
  const [modulId, setModulIdRoh] = createSignal(gemerkt);
  const setModulId = (id: string) => { setModulIdRoh(id); try { sessionStorage.setItem('bp_modul', id); } catch { /* gesperrt */ } };
  const [ansichtId, setAnsichtId] = createSignal('');
  // Das Fenster eines Eintrags (z. B. „Eigenschaften“ einer Position oder einer To-do) gehört zu der App, in der es geöffnet wurde: beim
  // Verlassen der App schließt es (Wunsch 11.12.2026 – es blieb über der Startseite stehen)
  let fensterApp: string | null = null;
  createEffect(() => { fensterApp = karteImFenster() ? untrack(modulId) : null; });
  createEffect(() => { const m = modulId(); if (fensterApp !== null && fensterApp !== m && untrack(karteImFenster)) setKarteImFenster(null); });
  const modul = () => module().find((m) => m.modul.id === modulId());
  const ansicht = () => modul()?.ansichten.find((a) => a.id === ansichtId() && !a.fenster) ?? modul()?.ansichten.find((a) => !a.fenster);
  // Ansicht mit „fenster“: öffnet ihr Fenster über der gezeigten Ansicht (FENSTER in ansichten.tsx)
  const [fensterId, setFensterId] = createSignal<string | null>(null);
  const ansichtWaehlen = (id: string) => { if (modul()?.ansichten.find((a) => a.id === id)?.fenster) setFensterId(`${modul()!.modul.id}.${id}`); else setAnsichtId(id); };
  const projekte = createMemo(() => Object.values(sicht.projekt ?? {}).filter((x) => !x.geloescht && x.werte.status !== 'archiviert')
    .map((x) => ({ wert: x.id, titel: projektTitel(x.werte, ' · ') })).sort((x, y) => x.titel.localeCompare(y.titel, 'de', { numeric: true })));
  const schluessel = createMemo(() => (ansicht() ? `${modul()!.modul.id}.${ansicht()!.id}` : undefined));
  // Puls für die Vorschläge in „Zeiten“ (nur die eigenen): App, Ansicht und Projekt der aktiven Minute
  onMount(() => onCleanup(pulsStarten(() => ({ app: modulId(), ansicht: ansicht()?.id ?? '', projekt: projektId() ?? '' }))));
  const [suche, setSuche] = createSignal(false);
  const [hilfe, setHilfe] = createSignal(false);
  // Was ist neu (wie bisher): nach dem Anmelden einmal von selbst, wenn es für dich Neues gibt – sonst über „?“ und das Benutzermenü
  const [wasNeu, setWasNeu] = createSignal(false);
  // „?“ wie bisher als Menü: Hilfe zu dieser App · Was ist neu · Frage stellen · Erkenntnis fürs Wiki · Fehler melden
  const [melden, setMelden] = createSignal<'fehler' | 'frage' | 'live' | null>(null);
  const [vorfuehren, setVorfuehren] = createSignal(false);
  // Live-Hilfe (wie bisher): Helfende (Bereich „System“) sehen am „?“, wer gerade wartet – nur für sie wird nachgesehen
  const [helfen, setHelfen] = createSignal(false);
  const [wartende, setWartende] = createSignal(0);
  const helfer = () => darfBereich('system');
  onMount(() => { const sehen = () => { if (helfer() && document.visibilityState === 'visible') void liveOffen().then((l) => setWartende(l.filter((x) => !x.helfer).length), (e) => { if (!(e instanceof Netzfehler)) throw e; }); };   // ohne Verbindung (z. B. Neustart) still – das zeigt der Punkt oben, wie beim Abgleich
    sehen(); const uhr = setInterval(sehen, 20_000); onCleanup(() => clearInterval(uhr)); });
  const [antworten, setAntworten] = createSignal(0);
  const antwortenZaehlen = () => { void meineFragen().then((l) => setAntworten(l.filter((f) => f.antwort && !f.gelesen).length)); };
  onMount(antwortenZaehlen);
  const hilfeMenue = (): Menuepunkt[] => [
    { zeichen: '📖', titel: 'Hilfe zu dieser App', tun: () => setHilfe(true) },
    { zeichen: '✨', titel: 'Was ist neu', hinweis: neuAnzahl() ? `${neuAnzahl()} neu für dich` : undefined, tun: () => setWasNeu(true) },
    { zeichen: '💬', titel: 'Frage stellen', hinweis: antworten() ? `${antworten()} ${antworten() === 1 ? 'Antwort' : 'Antworten'}` : 'Nachricht mit Foto ans Büro', tun: () => setMelden('frage') },
    ...(darf('wiki_eintrag', 'schreiben') ? [{ zeichen: '💡', titel: 'Erkenntnis fürs Wiki', hinweis: 'kurz festhalten – kommt ins Wiki zum Prüfen', tun: () => erkenntnisFesthalten(modul()?.modul.name ?? 'Startseite', projektId() ?? null) }] : []),
    { zeichen: '🖥️', titel: 'Live-Hilfe', hinweis: teiltGerade() ? 'du teilst gerade' : 'Bildschirm teilen – das Büro schaut mit', gesperrt: teiltGerade(), tun: () => setMelden('live') },
    // Vorführen (Entscheidung 08.12.2026): Link für bis zu 5 Zuschauer:innen mit Bild und Ton
    { zeichen: '🎥', titel: 'Vorführen', hinweis: fuehrtGeradeVor() ? 'läuft gerade' : 'Link für bis zu 5 Zuschauer:innen, mit Ton', gesperrt: fuehrtGeradeVor(), tun: () => setVorfuehren(true) },
    { zeichen: '🐞', titel: 'Fehler melden', hinweis: 'kurz beschreiben, gern mit Bildschirmfoto', tun: () => setMelden('fehler') },
    ...(helfer() ? [{ zeichen: '🛟', titel: 'Live-Hilfe geben', hinweis: wartende() ? `${wartende()} ${wartende() === 1 ? 'wartet' : 'warten'}` : 'gerade wartet niemand', tun: () => setHelfen(true) }] : []),
  ];
  const [rundgang, setRundgang] = createSignal<Schritt[] | null>(null);
  const [aeltere, setAeltere] = createSignal<string | null>(null);   // Rückgängig ▾ → „Ältere Stände …“ der Objektart der Ansicht
  const appIds = () => module().map((m) => m.modul.id);
  const neuAnzahl = () => neuFuerMich(appIds()).length;
  createEffect(() => {
    if (!sicht.benutzer?.[ich().id] && !(z().rechte?.benutzer?.lesen === false)) return;   // erst wenn das eigene Konto da ist (Gäste: gleich)
    const schon = (() => { try { return sessionStorage.getItem('bp_neu_gezeigt') === '1'; } catch { return true; } })();
    if (schon || !untrack(neuAnzahl)) return;
    try { sessionStorage.setItem('bp_neu_gezeigt', '1'); } catch { /* gesperrt */ }
    setWasNeu(true);
  });
  const oeffne = (id: string, ansichtId = '') => { setModulId(id); setAnsichtId(ansichtId); };
  // Browser-Zurück (Entscheidung 07.12.2026, ui/adresse.ts): ein Schritt je Wechsel von App/Ansicht, Projekt oder offenem Eintrag –
  // gesammelt am Ende des Takts, damit ein Wechsel, der mehreres auf einmal ändert, ein Schritt bleibt
  let gemeldet = false;
  createEffect(() => {
    modulId(); ansicht(); projektId(); offenerEintrag();
    if (gemeldet) return;
    gemeldet = true;
    queueMicrotask(() => { gemeldet = false; untrack(() => { const e = offenerEintrag();
      ortMelden({ app: modulId(), ansicht: modulId() ? ansicht()?.id ?? '' : '', projekt: projektId() ?? null, objekt: e?.objekt ?? null, id: e?.id ?? null }); }); });
  });
  const ortAnwenden = (o: Ort) => {
    if (o.projekt && o.projekt !== projektId()) setProjektId(o.projekt);
    if (o.objekt && o.id) springeZu(o.objekt, o.id, { projekt: o.projekt, modul: o.app || undefined, ansicht: o.ansicht || undefined, still: true });
    else { oeffne(o.app, o.ansicht); setKarteSchliessen((n) => n + 1); }
  };
  onMount(() => onCleanup(verlaufBeobachten(ortAnwenden)));
  // Apps-Menü in der Reihenfolge wie bisher; was es nur hier gibt, danach; „LV-Nachverfolgung“ als eigener Eintrag (Ausschreibung → Nachverfolgen)
  const appsReihe = () => {
    const m = module().map((x) => ({ id: x.modul.id, titel: x.modul.name, kurz: x.modul.kurzname, zeichen: x.modul.zeichen, ansicht: undefined as string | undefined }));
    const rang = (id: string) => { const i = APPS_REIHE.indexOf(id); return i < 0 ? APPS_REIHE.length : i; };
    const ava = m.find((x) => x.id === 'ava');
    return [...m.sort((a, b) => rang(a.id) - rang(b.id)), ...(ava ? [{ ...ava, titel: 'LV-Nachverfolgung', kurz: 'LV-Stand', ansicht: 'nachverfolgen' }] : [])];
  };
  // Knopf „Im Bauportal ansehen“ der Neuigkeiten-Mail (kern/rundmail.ts): ?neu=<Neuigkeit> zeigt sie an ihrer Stelle, ?app=…&ansicht=… öffnet die App;
  // danach steht die Adresse wieder ohne diese Angaben da (Neuladen springt nicht noch einmal)
  onMount(() => {
    const q = new URLSearchParams(location.search), nid = q.get('neu'), app = q.get('app'), ans = q.get('ansicht') ?? '';
    // Einladung zum gemeinsamen Skizzieren (ui/skizzeeinladen.tsx): ?skizze=<Ziel> – Druckvorschau oder Datei, gleich beim Skizzieren
    const sk = q.get('skizze');
    if (sk) {
      const projekt = q.get('projekt') ?? '', name = q.get('name') ?? 'Datei.pdf';
      for (const k of ['skizze', 'projekt', 'name']) q.delete(k);
      history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
      skizzeOeffnen(sk, projekt, name);
      return;
    }
    if (!nid && !app) return;
    if (!nid) {   // Adresse mit Stand (Browser-Zurück, Lesezeichen, Neuladen): App, Ansicht, Projekt und Eintrag wiederherstellen
      void adresseLesen().then((o) => { if (o) ortAnwenden(o); }, fehlerMelden);
      return;
    }
    for (const k of ['neu', 'app', 'ansicht']) q.delete(k);
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
    const n = nid ? NEUIGKEITEN.find((x) => x.id === nid) : undefined;
    if (n) {
      if (n.app && module().some((m) => m.modul.id === n.app)) oeffne(n.app, n.ansicht ?? '');
      // der Rundgang zeigt auf sein Ziel – erst, wenn die geöffnete Ansicht es gezeichnet hat
      const r = [{ titel: n.titel, text: n.text, ziel: n.ziel, ueber: `Was ist neu · ${datumKurz(n.zeit)}` }];
      sobaldDa(() => (n.ziel ? document.querySelector(n.ziel) : document.body), () => setRundgang(r), { grenzeMs: 3000, sonst: () => setRundgang(r) });
    } else if (app && module().some((m) => m.modul.id === app)) oeffne(app, ans);
  });
  // Treffer der Suche: Projekt und Version wählen, Ansicht öffnen, die Ansicht holt den Eintrag ab
  // Seiten und Einstellungen für die Suche – aus den Beipackzetteln (Titel, Abschnitt, Hilfe; bei Einstellungsobjekten die Felder)
  const seiten = createMemo((): Seite[] => module().flatMap(({ modul: z, ansichten }) => ansichten.flatMap((a) => {
    const ort = [z.name, a.abschnitt].filter(Boolean).join(' → ');
    const n = a.objekt ?? a.einstellungen, m = n ? z.objekte.find((o) => o.name === n) : undefined;
    const klein = (t: string) => t.toLowerCase();
    return [
      { modul: z.id, ansicht: a.id, titel: a.titel, unter: `Seite · ${ort}`, worte: klein(`${a.titel} ${ort} ${a.hilfe ?? ''}`) },
      // Einstellungen (ein Eintrag für alles, z. B. Büro, Ablage): jedes Feld einzeln
      ...(m?.einzeln ? m.felder.filter((f) => !f.verborgen).map((f) => ({ modul: z.id, ansicht: a.id, titel: f.titel, unter: `Einstellung · ${ort} → ${a.titel}`, worte: klein(`${f.titel} ${f.gruppe ?? ''} ${a.titel} ${ort}`), stelle: f.titel })) : []),
    ];
  })));
  // Treffer „Seite“: App und Ansicht öffnen, das Feld kurz hervorheben
  const zurSeite = (s: Seite) => {
    oeffne(s.modul, s.ansicht);
    if (!s.stelle) return;
    sobaldDa(() => [...document.querySelectorAll<HTMLElement>('.platz-mitte label, .platz-mitte legend, .platz-mitte h3')].find((x) => x.textContent?.trim().startsWith(s.stelle!)), (l) => {
      l.scrollIntoView({ block: 'center' }); l.classList.add('treffer-blink'); l.addEventListener('animationend', () => l.classList.remove('treffer-blink'), { once: true });
    });
  };
  steuerungSetzen({ seiten, onSeite: zurSeite, vorgabe: vorgabeFuer, nurAnsehen: (objekt, z) => !!karteVon(objekt).gesperrtWenn?.(z),
    ort: () => ({ app: modulId(), seite: modulId() ? ansicht()?.id ?? '' : '', titel: modul() ? [modul()!.modul.name, ansicht()?.titel].filter(Boolean).join(' → ') : 'Startseite', jeProjekt: !!ansicht()?.brauchtProjekt, eintrag: offenerEintrag() }) });
  const springe = (t: Treffer) => springeZu(t.m.name, t.id, { projekt: t.projekt, version: t.version, modul: t.modul.id, ansicht: t.ansicht });
  // Ein Sprung (aus der Suche oder aus einer Karte) öffnet Modul und Ansicht; den Eintrag holt die Ansicht selbst ab
  createEffect(() => { const s = sprung(); if (s) untrack(() => { oeffne(s.modul, s.ansicht); if (!s.objekt) setSprung(null); }); });
  // Handystufe der geöffneten App (Startseite: alles) – danach richten sich Rechte, Hinweis und das ＋ unten
  createEffect(() => setEinfuegenAn(modulId() === 'adressen' && darf('kontakt', 'schreiben')));   // ein eingefügtes Bild wird zum Kontakt-Vorschlag
  createEffect(() => setHandystufe(modul()?.modul.ansichten.find((x) => x.id === ansichtId())?.handy ?? modul()?.modul.handy ?? (modulId() ? 'lesen' : 'voll')));
  // App-Farbe der geöffneten App als --app (Verlauf und Strich der Flächen in der Darstellung); ohne App der Akzent
  createEffect(() => { const f = modul()?.modul.farbe; if (f) document.documentElement.style.setProperty('--app', f); else document.documentElement.style.removeProperty('--app'); });
  // Leiste unten am Handy (wie im bisherigen Bauportal): bis zu fünf Plätze, je Person in der Darstellung gewählt.
  // Hat die geöffnete App ein ＋, steht es in der Mitte und nimmt den Platz der App selbst ein.
  const plaetze = () => {
    const da = (k: string) => k === 'start' || k === 'suche' || module().some((m) => m.modul.id === k);
    const L = handyleistePlaetze(meineWahl()?.werte.handyleiste).filter(da).slice(0, 5);
    for (const k of ERSATZ) { if (L.length >= 5) break; if (da(k) && !L.includes(k)) L.splice(L.includes('suche') ? L.indexOf('suche') : L.length, 0, k); }
    return L;
  };
  const leiste = () => {
    const P = handyPlus(), L = plaetze().filter((k) => !P || k !== modulId()).slice(0, P ? 4 : 5);
    return P ? [...L.slice(0, Math.ceil(L.length / 2)), '+', ...L.slice(Math.ceil(L.length / 2))] : L;
  };
  // dasselbe Zeichen wie überall für die App (Beipackzettel „zeichen“) – vorher eine eigene Liste, in der z. B. „Post“ fehlte (dann ein Haus)
  const platzZeichen = (k: string) => (k === 'start' ? 'start' : k === 'suche' ? 'suche' : module().find((m) => m.modul.id === k)?.modul.zeichen ?? 'start') as Zeichenname;
  const platzTitel = (k: string) => (k === 'start' ? 'Start' : k === 'suche' ? 'Suche' : (module().find((m) => m.modul.id === k)?.modul.name ?? k).replace(/ (und|&) .*$/, ''));   // „Post & Vorgänge“ → „Post“ wie bisher

  rueckgaengigTasten(() => setSuche(true));

  const abmelden = async () => {
    if (wartendAnzahl() > 0) { hinweis('Es warten noch Änderungen auf den Server. Bitte erst abmelden, wenn die Verbindung wieder steht.', { art: 'fehler' }); return; }
    try { await ruf('/api/abmelden', {}); } catch { hinweis('Abmelden geht nur mit Verbindung zum Server.', { art: 'fehler' }); return; }
    vergessen(MERKER);
    await geraetLeeren();
    location.reload();
  };

  /** ⚙ wie bisher: in einer App ihre Einstellungen (Verwaltung → Apps), sonst die eigene Darstellung */
  const einstellungenOeffnen = () => {
    const e = z().module.find((m) => m.id === 'verwaltung')?.ansichten.find((a) => a.appEinstellungen && a.appEinstellungen === modul()?.modul.id);
    oeffne('verwaltung', e?.id ?? 'darstellung');
  };
  /** Rückgängig für alle Ansichten (Menüleiste), am Handy oben im Kopf (wie bisher) */
  const rg: Rueckgaengig = { ...RUECKGAENGIG, get aeltere() { const o = ansicht()?.objekt; return o ? () => setAeltere(o) : undefined; } };   // je Ansicht neu gelesen (Getter)

  return (
    <div class="portal">
      <DokumentAblage module={z().module} modul={modul()?.modul} ansicht={ansicht()} />
      <Kopfleiste marke="Bauportal" logo={<KopfLogo />} aktuell={modul()?.modul.name} aktuellId={modul()?.modul.id} aktuellZeichen={modul()?.modul.zeichen} rueckgaengig={rg} ki={{ an: kiModus(), da: kiDa(), onWechsel: kiModusSetzen, onGespraech: () => kiGespraechOeffnen(), schalter: !handy() }} onEinstellungen={einstellungenOeffnen} onStart={() => { setModulId(''); setAnsichtId(''); }}
        status={{ text: speicherStand(), art: lage() === 'getrennt' ? 'getrennt' : wartendAnzahl() > 0 ? 'wartet' : 'gut' }}
        projekt={<Show when={projekte().length || darf('projekt', 'schreiben')}><Projektwahl /></Show>}
        onSuche={() => setSuche(true)} hilfe={hilfeMenue} hilfeNeu={neuAnzahl() + antworten() + wartende()}
        apps={appsReihe()} aktuellAnsicht={ansichtId()} appAdresse={(id, ans) => `${location.pathname}${id ? `?app=${encodeURIComponent(id)}${ans ? `&ansicht=${encodeURIComponent(ans)}` : ''}` : ''}`} projektName={projektId() && sicht.projekt?.[projektId()!] ? String(sicht.projekt[projektId()!]!.werte.name ?? '') : ''} onApp={(id, ans) => oeffne(id, ans ?? '')}
        benutzer={ich().name} menueFuss={`${String(sicht.rolle?.[ich().rolle]?.werte.titel ?? '')} · Version ${z().version}`}
        benutzerMenue={[{ titel: 'Mein Konto · Kennwort …', tun: () => oeffne('verwaltung', 'konto') }, { titel: 'Darstellung …', tun: () => oeffne('verwaltung', 'darstellung') },
          ...(handy() && kiDa() ? [{ titel: kiModus() ? 'KI ausschalten' : 'KI einschalten', tun: () => kiModusSetzen(!kiModus()) }] : []),
          ...(ansichtAlsMoeglich() ? [{ titel: 'Ansicht als …', tun: ansichtAlsOeffnen }] : []), { titel: 'Abmelden', tun: abmelden }]} />
      <main>
        {/* Schlüssel ist der Name der Ansicht: sie bleibt stehen (Auswahl, Suche), auch wenn sich Rechte oder Zustand ändern. */}
        <AppUmgebung.Provider value={{ reiter: () => modul()?.ansichten.filter((a) => a.imMenue !== false || a.id === ansicht()?.id).map((a) => ({ id: a.id, titel: a.titel, abschnitt: a.abschnitt, zeichen: a.zeichen, anzahl: ansichtAnzahl(`${modul()!.modul.id}.${a.id}`), abgesetzt: !!a.abschnitt && !!modul()?.modul.abgesetzt?.includes(a.abschnitt) })) ?? [], aktiv: () => ansicht()?.id ?? '', onReiter: ansichtWaehlen,
          rueckgaengig: rg,
          spruenge: () => (modul()?.modul.spruenge ?? []).filter((s) => appIds().includes(s.modul)).map((s) => ({ titel: s.titel, tun: () => oeffne(s.modul) })),
          ueberInhalt: () => <Show when={ansicht()?.bereich}>{(b) => <WerDarfHier bereich={b()} />}</Show> }}>
          <Show when={schluessel()} keyed fallback={
            <div class="start"><div class="start-innen">
              <Show when={module().length} fallback={<><h1>Guten Tag, {ich().name.split(' ')[0]}</h1><p class="still-text">Für dich ist noch nichts freigegeben. Bitte wende dich an eine Administratorin oder einen Administrator.</p></>}>
                <Startseite name={ich().name.split(' ')[0]!} apps={module().map((m) => m.modul)} onApp={(id, a) => oeffne(id, a ?? '')} onSuche={() => setSuche(true)}
                  projekt={projektId() && sicht.projekt?.[projektId()!] && !sicht.projekt[projektId()!]!.geloescht ? projektId()! : undefined} />
              </Show>
            </div>
            <p class="start-version still-text klein-text">{zustand()!.umgebung === 'test' ? `Testserver · ${testStand()}` : `Version ${zustand()!.version}`}</p>
            {/* nur Testserver, nur Administrator:innen (Wunsch 11.12.2026): ein satt gefülltes Projekt A777 mit erfundenen Daten zum Ausprobieren */}
            <Show when={zustand()!.umgebung === 'test' && istAdmin() && !handy() && !lebende('projekt').some((x) => String(x.werte.nummer ?? '') === 'A777')}>
              <p class="klein-text"><button type="button" class="knopf klein" title="Legt das Projekt „A777 Bauprojekt Bauportal Test“ mit erfundenen Daten an: sechs LVs, bis zu 16 Bieter:innen je LV aus euren Adressen, Preisspiegel, Rechnungen, Bautagebuch, Terminplan. Es geht keine Mail hinaus."
                onClick={(e) => { const k = e.currentTarget; k.disabled = true; void ruf<{ angebote: number }>('/api/testprojekt/anlegen', {}).then((r) => hinweis(`Testprojekt A777 angelegt – 6 LVs, ${r.angebote} Bieter:innen. Oben in der Projektwahl.`), (f) => { k.disabled = false; fehlerMelden(f); }); }}>Testprojekt A777 anlegen</button></p>
            </Show>
            </div>}>
            {(_s: string) => <Show when={handy() && !desktopGewaehlt(modul()!.modul.id) && handyAppVon(modul()!.modul.id, ansicht()?.id)} fallback={<>
              <AnsichtZeigen modul={modul()!.modul} ansicht={ansicht()!} />
              {/* am Handy auf die Desktop-Ansicht umgeschaltet: unten ein kleiner Knopf zurück (wie bisher) */}
              <Show when={handy() && desktopGewaehlt(modul()!.modul.id) && handyAppVon(modul()!.modul.id, ansicht()?.id)}><button type="button" class="knopf klein mv-handyknopf" onClick={() => desktopWaehlen(modul()!.modul.id, false)}>📱 Handy-Ansicht</button></Show></>}>{(eigen) => eigen()()}</Show>}
          </Show>
        </AppUmgebung.Provider>
        <Show when={FENSTER[fensterId() ?? '']} keyed>{(f) => f(() => setFensterId(null), (id: string) => setFensterId(id))}</Show>
      </main>
      <nav class="handyleiste" aria-label="Schnellzugriff" style={{ 'grid-template-columns': `repeat(${leiste().length}, minmax(0, 1fr))` }}>
        <For each={leiste()}>{(k) => (k === '+'
          ? <button class="handyleiste-plus" aria-label={handyPlus()!.titel} title={handyPlus()!.titel} onClick={() => handyPlus()?.tun()}><i><Zeichen name="neu" groesse={24} /></i></button>
          : <button classList={{ an: k === 'start' ? !modulId() : modulId() === k }} onClick={() => (k === 'suche' ? setSuche(true) : oeffne(k === 'start' ? '' : k))}><Zeichen name={platzZeichen(k)} groesse={22} />{platzTitel(k)}</button>)}</For>
      </nav>
      <Show when={suche()}><Suche onTreffer={springe} onZu={() => setSuche(false)} seiten={seiten()} onSeite={zurSeite} erledigen={ruegeAusSuche} /></Show>
      <KiGespraech />
      <LiveTeilen />
      <VorfuehrenLeiste />
      <Show when={vorfuehren()}><VorfuehrenStarten onZu={() => setVorfuehren(false)} /></Show>
      <Show when={helfen()}><LiveHelfen onZu={() => { setHelfen(false); setWartende(0); }} /></Show>
      <Show when={melden()}>{(art) => <MeldenFenster art={art()} app={modul()?.modul.name ?? ''} version={z().version}
        projekt={projektId() && sicht.projekt?.[projektId()!] ? projektTitel(sicht.projekt[projektId()!]!.werte) : ''}
        onZu={() => { setMelden(null); antwortenZaehlen(); }} onGelesen={antwortenZaehlen} />}</Show>
      <Show when={hilfe()}><Hilfe modul={modul()?.modul} ansicht={ansicht()} onZu={() => setHilfe(false)} neu={neuAnzahl()} onWasNeu={() => { setHilfe(false); setWasNeu(true); }} /></Show>
      <Show when={wasNeu()}><WasIstNeu apps={appIds()} onZu={() => setWasNeu(false)} onZeigen={(n, alle) => {
        // Rundgang (wie bisher): in die App, dann Schritt für Schritt durch ihre Neuigkeiten – ab der gewählten, neueste zuerst
        setWasNeu(false); oeffne(n.app!, n.ansicht ?? '');
        const l = alle.filter((x) => x.app === n.app && x.ansicht === n.ansicht), ab = l.findIndex((x) => x.id === n.id);
        setRundgang([...l.slice(ab), ...l.slice(0, ab)].map((x) => ({ titel: x.titel, text: x.text, ziel: x.ziel, ueber: `Was ist neu · ${datumKurz(x.zeit)} ${x.zeit.slice(11, 16)}` })));
      }} /></Show>
      <Show when={rundgang()}>{(r) => <Scheinwerfer schritte={r()} onZu={() => setRundgang(null)} />}</Show>
      <Show when={aeltere()} keyed>{(o) => <Verlauf alle objekt={o} id="" titel={`Ältere Stände – ${modell(o).titelMehrzahl}`} steuerung={{ offen: () => true, zu: () => setAeltere(null) }} />}</Show>
    </div>
  );
}

