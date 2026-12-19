// Verwaltung → Datensicherung (wie bisher): die Momentaufnahmen der Datenbank – jede Nacht um 2:30 Uhr von selbst, „Jetzt sichern“
// zusätzlich. Herunterladen zum Aufheben außer Haus. Server: src/server/sicherung.ts, gemacht im Container der Datenbank.
// Stufe 2 (06.12.2026): jede neue Sicherung von selbst außer Haus ablegen – Ziel, Kennwort und Stand in der Karte „Außer Haus“;
// Dazu auf OneDrive (06.12.2026): verschlüsselt in den OneDrive eines Kontos des Büros (Karte „Auf OneDrive“).
// Zurückspielen wie bisher aus der Verwaltung, auch eine Sicherung von außer Haus (Rückfrage, vorher entsteht eine Sicherung „vor“).
import { projektTitel, nachNummer } from '../kern/werttext';
import { For, Show, createSignal, onCleanup } from 'solid-js';
import { Detailkarte } from './baukasten/detailkarte';
import { Dialog } from './baukasten/dialog';
import { FormularDialog } from './baukasten/formular';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { ladeDatei, modell, ruf } from './unterbau/api';
import { lebende, sicht } from './unterbau/abgleich';
import { vomServer } from './unterbau/vomserver';
import { Auswahlliste } from './baukasten/auswahlliste';
import { SICHERUNGSZIEL_ID, SICHERUNG_ONEDRIVE_ID } from '../module/verwaltung/beipackzettel';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { groesse } from './ordnerfenster';

interface Sicherung { name: string; zeit: string; art: 'auto' | 'manuell' | 'vor'; groesse: number }
interface Stand { liste: Sicherung[]; wartet: boolean; fehler: string; ordner: boolean; zurueck: { wartet: string; fertig: string; fehler: string } }
const ART: Record<Sicherung['art'], string> = { auto: 'nachts', manuell: 'von Hand', vor: 'vor dem Zurückspielen' };
/** Was zurückgespielt werden soll – die Rückfrage dazu */
type Von = 'haus' | 'aussen' | 'onedrive';
const VON_TEXT: Record<Von, string> = { haus: '', aussen: ', von außer Haus', onedrive: ', von OneDrive' };
const [zurueckWahl, setZurueckWahl] = createSignal<{ x: Sicherung; von: Von } | null>(null);
const [loeschWahl, setLoeschWahl] = createSignal<Sicherung | null>(null);
interface Aussen { an: boolean; name: string; zeit: string; fehler: string; ziel: string; testserver: boolean }
const zeitText = (z: string) => new Date(z).toLocaleString('de', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function Datensicherung() {
  // Baustein vomServer: ein Ladefehler (z. B. während der Server nach dem Zurückspielen neu startet) wird gemeldet statt als Fehler der Seite
  // durchzuschlagen – vorher warf das Lesen von s() den Fehler „Keine Verbindung zum Server“ in die Seite (Fehler 19.12.2026)
  const [s, { mutate, refetch, fehler }] = vomServer(() => true, () => ruf<Stand>('/api/sicherung'), undefined as Stand | undefined);
  // wartet eine Sicherung auf den Container der Datenbank, fragt die Seite nach, bis sie da ist (er sieht jede Minute nach)
  const uhr = setInterval(() => { if (s()?.wartet || s()?.zurueck.wartet) refetch(); }, 10000);
  onCleanup(() => clearInterval(uhr));
  const jetzt = async () => mutate(await ruf<Stand>('/api/sicherung/jetzt', {}));
  return (
    <Rahmen schluessel="verwaltung.sicherung" inhalt={<section class="blatt frei">
      <Show when={s()} fallback={<p class="still-text">{fehler() ?? 'Sicherungen werden gelesen …'}</p>}>{(st) => (<>
        <Kartenrahmen label="Datensicherung" titel="Datensicherung">
          <p class="still-text">Jede Nacht um 2:30 Uhr entsteht eine Momentaufnahme der Datenbank; je Art bleiben die letzten 30. Fotos, Pläne und Dokumente
            liegen auf dem Dateiserver und sind nicht Teil der Datenbank. Zum Aufheben außer Haus eine Sicherung herunterladen.</p>
          <Show when={!st().ordner}><p class="feld-fehler" role="alert">Der Ordner der Datensicherung fehlt – der Container der Datenbank legt ihn beim Start an.</p></Show>
          <Show when={st().fehler}><p class="feld-fehler" role="alert">Die letzte Sicherung ist fehlgeschlagen: {st().fehler}</p></Show>
          <Show when={st().zurueck.wartet}><p class="hinweis-kasten" role="status">Wird zurückgespielt: {st().zurueck.wartet} – der Container der Datenbank fängt in der nächsten Minute an; danach startet das Bauportal neu und jedes Gerät lädt neu.</p></Show>
          <Show when={!st().zurueck.wartet && st().zurueck.fehler}><p class="feld-fehler" role="alert">{st().zurueck.fehler}</p></Show>
          <Show when={!st().zurueck.wartet && !st().zurueck.fehler && st().zurueck.fertig}><p class="still-text">Zuletzt zurückgespielt: {st().zurueck.fertig}</p></Show>
          <div class="reihe">
            <button type="button" class="knopf haupt" disabled={!st().ordner || st().wartet} onClick={() => void jetzt()}>{st().wartet ? 'Sicherung läuft gleich an …' : 'Jetzt sichern'}</button>
          </div>
        </Kartenrahmen>
        <Projektpaket />
        <AusserHaus />
        <AufOnedrive />
        <Kartenrahmen label="Sicherungen" titel={`Sicherungen (${st().liste.length})`}>
          <Show when={st().liste.length} fallback={<p class="still-text">Noch keine Sicherung.</p>}>
            <ul class="sicherung-liste"><For each={st().liste}>{(x) => (
              <li><span>{zeitText(x.zeit)}</span><span class="still-text">{ART[x.art]}</span><span class="zahl">{groesse(x.groesse)}</span>
                <a class="knopf klein" href={`/api/sicherung/datei/${encodeURIComponent(x.name)}`} download={x.name}>Herunterladen</a>
                <button type="button" class="knopf klein" disabled={!!st().zurueck.wartet} onClick={() => setZurueckWahl({ x, von: 'haus' })}>Zurückspielen …</button>
                <button type="button" class="knopf klein still" disabled={st().zurueck.wartet === x.name} onClick={() => setLoeschWahl(x)}>Löschen …</button></li>
            )}</For></ul>
          </Show>
          <p class="still-text klein-text">Die Dateien sind im Format „custom“ von pg_dump – zurückspielen lassen sie sich auch mit pg_restore.</p>
        </Kartenrahmen>
        <Show when={loeschWahl()}>{(x) => (
          <Dialog titel="Sicherung löschen" onAbbrechen={() => setLoeschWahl(null)} knoepfe={<>
            <button class="knopf" onClick={() => setLoeschWahl(null)}>Abbrechen</button>
            <button class="knopf haupt" onClick={() => void ruf<Stand>('/api/sicherung/loeschen', { name: x().name }).then((neu) => { mutate(neu); setLoeschWahl(null); hinweis('Sicherung gelöscht.'); }, fehlerMelden)}>Löschen</button></>}>
            <p>Die Sicherung vom <b>{zeitText(x().zeit)}</b> ({ART[x().art]}) endgültig löschen? Das lässt sich nicht rückgängig machen.</p>
          </Dialog>)}</Show>
        <Show when={zurueckWahl()}>{(w) => <Zurueckspielen x={w().x} von={w().von} onFertig={(neu) => { setZurueckWahl(null); if (neu) mutate(neu); }} />}</Show>
      </>)}</Show>
    </section>} />
  );
}

/** Außer Haus (Stufe 2): Ziel einstellen, Kennwort setzen, Stand ansehen, von Hand ablegen. */
function AusserHaus() {
  const z = () => sicht.sicherungsziel?.[SICHERUNGSZIEL_ID];
  // der Stand richtet sich nach der Einstellung: an/aus, Freigabe und Ordner – geändert, wird er neu gelesen
  const [a, { mutate }] = vomServer(() => ['an', 'freigabe', 'ordner'].map((f) => String(z()?.werte[f] ?? '')).join('|'), () => ruf<Aussen>('/api/sicherung/aussen'), undefined as Aussen | undefined);
  const [kennwort, setKennwort] = createSignal(false), [laeuft, setLaeuft] = createSignal(false);
  const jetzt = async () => {
    setLaeuft(true);
    try { const x = await ruf<Aussen>('/api/sicherung/aussen', {}); mutate(x); hinweis(x.fehler ? `Nicht abgelegt: ${x.fehler}` : 'Außer Haus abgelegt.', x.fehler ? { art: 'fehler' } : undefined); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Kartenrahmen label="Außer Haus" titel="Außer Haus">
      <p class="still-text">Jede neue Sicherung wird von selbst zusätzlich auf einem anderen Dateiserver abgelegt (z. B. einem NAS), dort bleiben die letzten 14.
        Ohne eigene Freigabe kommt sie in die Freigabe der Ablage, Ordner „_Bauportal Datensicherung“. Dazu kommen die Dateien, die nur im Bauportal liegen
        (Projekte ohne Ordner auf dem Dateiserver) – fehlen sie nach einem Ausfall, holt das Bauportal sie beim Start von dort zurück.</p>
      <Show when={z()}>{(zeile) => <Detailkarte modell={modell('sicherungsziel')} zeile={zeile()} />}</Show>
      <Show when={a()}>{(x) => <>
        <Show when={x().testserver}><p class="hinweis-kasten">Testserver: Hier wird nichts außer Haus abgelegt – das macht der Produktivserver.</p></Show>
        <Show when={x().an} fallback={<p class="still-text">Zurzeit aus.</p>}>
          <p classList={{ 'feld-fehler': !!x().fehler, 'still-text': !x().fehler }} role={x().fehler ? 'alert' : undefined}>
            {x().fehler ? `Zuletzt nicht abgelegt: ${x().fehler}` : x().name ? `Zuletzt abgelegt: ${x().name} am ${zeitText(x().zeit)}` : 'Noch nichts abgelegt.'}
            {x().ziel ? ` · Ziel: ${x().ziel}` : ''}</p>
        </Show>
        <Show when={x().an}><Fernliste titel="Sicherungen außer Haus" pfad="/api/sicherung/aussen/liste" von="aussen" /></Show>
        <div class="reihe">
          <button type="button" class="knopf" onClick={() => setKennwort(true)}>Kennwort der eigenen Freigabe …</button>
          <button type="button" class="knopf" disabled={!x().an || x().testserver || laeuft()} onClick={() => void jetzt()}>{laeuft() ? 'Wird abgelegt …' : 'Neueste jetzt außer Haus ablegen'}</button>
        </div></>}</Show>
      <Show when={kennwort()}>
        <FormularDialog titel="Kennwort für die Datensicherung außer Haus" onZu={() => setKennwort(false)} knopf="Speichern" pfad="/api/sicherung/kennwort" felder={[{ name: 'kennwort', titel: 'Kennwort des Benutzers auf diesem Dateiserver', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setKennwort(false); hinweis('Kennwort gespeichert.'); }} />
      </Show>
    </Kartenrahmen>
  );
}

interface Onedrive { an: boolean; name: string; zeit: string; fehler: string; ziel: string; kennwort: boolean; testserver: boolean }
/** Auf OneDrive (Entscheidung 06.12.2026): verschlüsselt in den OneDrive eines Kontos des Büros – Konto, Kennwort, Stand, von Hand hochladen. */
function AufOnedrive() {
  const z = () => sicht.sicherung_onedrive?.[SICHERUNG_ONEDRIVE_ID];
  const [o, { mutate }] = vomServer(() => ['an', 'konto', 'ordner'].map((f) => String(z()?.werte[f] ?? '')).join('|'), () => ruf<Onedrive>('/api/sicherung/onedrive'), undefined as Onedrive | undefined);
  const [kennwort, setKennwort] = createSignal(false), [laeuft, setLaeuft] = createSignal(false);
  const jetzt = async () => {
    setLaeuft(true);
    try { const x = await ruf<Onedrive>('/api/sicherung/onedrive', {}); mutate(x); hinweis(x.fehler ? `Nicht hochgeladen: ${x.fehler}` : 'Auf OneDrive hochgeladen.', x.fehler ? { art: 'fehler' } : undefined); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Kartenrahmen label="Auf OneDrive" titel="Auf OneDrive">
      <p class="still-text">Jede neue Sicherung wird zusätzlich verschlüsselt (AES-256) in den OneDrive eines Kontos des Büros hochgeladen, dort bleiben die letzten 14.
        Lesen lässt sie sich nur mit dem Kennwort – auch im Ernstfall ohne Bauportal (Anleitung LIESMICH daneben). Die App des Büros in Microsoft 365 braucht dafür in Entra
        die Anwendungsberechtigung „Files.ReadWrite.All“.</p>
      <Show when={z()}>{(zeile) => <Detailkarte modell={modell('sicherung_onedrive')} zeile={zeile()} />}</Show>
      <Show when={o()}>{(x) => <>
        <Show when={x().testserver}><p class="hinweis-kasten">Testserver: Hier wird nichts hochgeladen – das macht der Produktivserver.</p></Show>
        <Show when={x().an} fallback={<p class="still-text">Zurzeit aus.</p>}>
          <p classList={{ 'feld-fehler': !!x().fehler, 'still-text': !x().fehler }} role={x().fehler ? 'alert' : undefined}>
            {x().fehler ? `Zuletzt nicht hochgeladen: ${x().fehler}` : x().name ? `Zuletzt hochgeladen: ${x().name} am ${zeitText(x().zeit)}` : 'Noch nichts hochgeladen.'}
            {x().ziel ? ` · Ziel: ${x().ziel}` : ''}</p>
        </Show>
        <Show when={x().an && x().kennwort}><Fernliste titel="Sicherungen auf OneDrive" pfad="/api/sicherung/onedrive/liste" von="onedrive" /></Show>
        <Show when={!x().kennwort}><p class="feld-fehler">Es fehlt noch das Kennwort zum Verschlüsseln.</p></Show>
        <div class="reihe">
          <button type="button" class="knopf" onClick={() => setKennwort(true)}>{x().kennwort ? 'Kennwort ändern …' : 'Kennwort festlegen …'}</button>
          <button type="button" class="knopf" disabled={!x().an || x().testserver || laeuft()} onClick={() => void jetzt()}>{laeuft() ? 'Wird hochgeladen …' : 'Neueste jetzt hochladen'}</button>
        </div></>}</Show>
      <Show when={kennwort()}>
        <FormularDialog titel="Kennwort zum Verschlüsseln" onZu={() => setKennwort(false)} vor={<><p class="hinweis-kasten">Bitte das Kennwort zusätzlich sicher aufbewahren (z. B. im Tresor der Büroleitung): Ohne es lassen sich die Sicherungen auf OneDrive nicht mehr lesen.
            Ein neues Kennwort gilt ab der nächsten Sicherung – die älteren bleiben mit dem alten verschlüsselt.</p></>} knopf="Speichern" pfad="/api/sicherung/onedrive/kennwort" felder={[{ name: 'kennwort', titel: 'Kennwort (mindestens 12 Zeichen)', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setKennwort(false); hinweis('Kennwort gespeichert.'); void ruf<Onedrive>('/api/sicherung/onedrive').then(mutate); }} />
      </Show>
    </Kartenrahmen>
  );
}

/** Die Sicherungen außer Haus bzw. auf OneDrive – gelesen erst beim Aufklappen (der Dateiserver kann weit weg sein). */
function Fernliste(p: { titel: string; pfad: string; von: Von }) {
  const [auf, setAuf] = createSignal(false);
  const [l, { fehler: lFehler }] = vomServer(auf, () => ruf<{ liste: Sicherung[] }>(p.pfad), undefined as { liste: Sicherung[] } | undefined);
  return (
    <details class="sicherung-aussen" onToggle={(e) => setAuf(e.currentTarget.open)}>
      <summary>{p.titel}{l() ? ` (${l()!.liste.length})` : ''}</summary>
      <Show when={l()} fallback={<p class="still-text">{lFehler() ?? 'Wird gelesen …'}</p>}>{(x) => (
        <ul class="sicherung-liste"><For each={x().liste}>{(y) => (
          <li><span>{zeitText(y.zeit)}</span><span class="still-text">{ART[y.art]}</span><span class="zahl">{groesse(y.groesse)}</span>
            <button type="button" class="knopf klein" onClick={() => setZurueckWahl({ x: y, von: p.von })}>Zurückspielen …</button></li>)}</For></ul>)}</Show>
    </details>
  );
}

/** Rückfrage vor dem Zurückspielen (wie bisher): was verloren geht, was vorher gesichert wird, dass alles neu startet. */
function Zurueckspielen(p: { x: Sicherung; von: Von; onFertig: (neu?: Stand) => void }) {
  const [laeuft, setLaeuft] = createSignal(false);
  const los = async () => {
    setLaeuft(true);
    try {
      if (p.von === 'onedrive') await ruf('/api/sicherung/onedrive/holen', { name: p.x.name });   // holen und entschlüsseln, dann wie im Haus
      p.onFertig(await ruf<Stand>('/api/sicherung/zurueckspielen', { name: p.x.name, aussen: p.von === 'aussen' })); hinweis('Zurückspielen ist beauftragt.');
    }
    catch (e) { fehlerMelden(e); setLaeuft(false); }
  };
  return (
    <Dialog titel="Sicherung zurückspielen" onAbbrechen={() => p.onFertig()} knoepfe={<>
      <button class="knopf" disabled={laeuft()} onClick={() => p.onFertig()}>Abbrechen</button>
      <button class="knopf haupt" disabled={laeuft()} onClick={() => void los()}>{laeuft() ? (p.von !== 'haus' ? 'Wird geholt …' : 'Wird beauftragt …') : 'Zurückspielen'}</button></>}>
      <p>Die Datenbank wird auf den Stand vom <b>{zeitText(p.x.zeit)}</b> ({ART[p.x.art]}{VON_TEXT[p.von]}) zurückgesetzt.</p>
      <p class="warn-kasten">Alles, was seitdem im Bauportal eingetragen wurde, ist danach nicht mehr da. Vorher entsteht eine Sicherung „vor dem Zurückspielen“ –
        mit ihr lässt sich das wieder rückgängig machen. Dateien auf dem Dateiserver bleiben, wie sie sind.</p>
      <p class="still-text">Das Bauportal startet danach neu; wer gerade arbeitet, sieht kurz „getrennt“, dann lädt die Seite neu.</p>
    </Dialog>
  );
}

/** Ein einzelnes Projekt sichern, endgültig löschen und später wieder einspielen (Entscheidung 07.12.2026, nur Administrator:innen):
 *  Löschen geht erst, wenn das Paket nach der letzten Änderung heruntergeladen wurde. Dateien im Projektordner bleiben. */
function Projektpaket() {
  const projekte = () => [...lebende('projekt')].sort(nachNummer);
  const [wahl, setWahl] = createSignal<string | null>(null);
  const [stand, { refetch }] = vomServer(wahl, (id) => ruf<{ paket: { zeit: string; von: string } | null; aktuell: boolean }>(`/api/projektpaket/${id}/stand`), undefined as { paket: { zeit: string; von: string } | null; aktuell: boolean } | undefined);
  const [frage, setFrage] = createSignal(false), [laeuft, setLaeuft] = createSignal(false);
  const projekt = () => (wahl() ? sicht.projekt?.[wahl()!] : undefined);
  const titel = () => projektTitel(projekt()?.werte);
  let datei!: HTMLInputElement;
  // der Stand („Paket von …“) erst, wenn das Paket da ist – vorher auf Verdacht nach 1,5 s (Fehler 17.12.2026: bei großen Projekten zu früh)
  const herunterladen = () => void ladeDatei(`/api/projektpaket/${wahl()}`).then(() => refetch(), fehlerMelden);
  const loeschen = async () => {
    setLaeuft(true);
    try { const r = await ruf<{ eintraege: number }>(`/api/projektpaket/${wahl()}/loeschen`, {}); hinweis(`„${titel()}“ endgültig gelöscht (${r.eintraege} Einträge) – das Paket holt es zurück.`); setFrage(false); setWahl(null); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  const einspielen = async (f: File) => {
    try {
      const r = await fetch('/api/projektpaket/einspielen', { method: 'POST', headers: { 'content-type': 'application/gzip' }, body: f, credentials: 'same-origin' });
      const d = await r.json() as { eintraege?: number; projekt?: { nummer: string; name: string }; fehler?: string };
      if (!r.ok) throw new Error(d.fehler ?? 'Das Paket ließ sich nicht einspielen');
      hinweis(`„${projektTitel(d.projekt)}“ eingespielt (${d.eintraege} Einträge).`);
    } catch (e) { fehlerMelden(e); }
  };
  return (
    <Kartenrahmen label="Einzelnes Projekt" titel="Einzelnes Projekt">
      <p class="still-text">Ein Projekt als Paket sichern (alle Einträge und sein Protokoll), danach aus der Datenbank endgültig löschen und später wieder einspielen.
        Die Dateien im Projektordner bleiben, wo sie sind.</p>
      <div class="reihe">
        <Auswahlliste titel="Projekt" platzhalter="Projekt wählen" optionen={projekte().map((x) => ({ wert: x.id, titel: projektTitel(x.werte) }))} wert={wahl()} onWert={setWahl} />
        <button type="button" class="knopf" disabled={!wahl()} onClick={herunterladen}>Paket herunterladen</button>
        <button type="button" class="knopf gefahr" disabled={!wahl() || !stand()?.aktuell} title={stand()?.aktuell ? 'Endgültig aus der Datenbank löschen' : 'Erst das Paket herunterladen'} onClick={() => setFrage(true)}>Endgültig löschen …</button>
        <button type="button" class="knopf" onClick={() => datei.click()}>Paket einspielen …</button>
        <input ref={datei} type="file" accept=".bauportal" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void einspielen(f); }} />
      </div>
      <Show when={wahl() ? stand() : undefined}>{(s) => <p class="still-text klein-text">{s().paket ? `Paket vom ${zeitText(s().paket!.zeit)} (${s().paket!.von})${s().aktuell ? ' – aktuell' : ' – danach geändert, für das Löschen neu herunterladen'}` : 'Noch kein Paket heruntergeladen.'}</p>}</Show>
      <Show when={frage()}>
        <Dialog titel="Projekt endgültig löschen" onAbbrechen={() => setFrage(false)} knoepfe={<>
          <button class="knopf" disabled={laeuft()} onClick={() => setFrage(false)}>Abbrechen</button>
          <button class="knopf gefahr" disabled={laeuft()} onClick={() => void loeschen()}>{laeuft() ? 'löscht …' : 'Endgültig löschen'}</button></>}>
          <p>„<b>{titel()}</b>“ mit allen Einträgen und seinem Protokoll aus der Datenbank löschen?</p>
          <p class="warn-kasten">Das lässt sich nur mit dem heruntergeladenen Paket rückgängig machen („Paket einspielen …“). Die Dateien im Projektordner bleiben.</p>
        </Dialog>
      </Show>
    </Kartenrahmen>
  );
}
