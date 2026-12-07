// Verwaltung → Übernahme: die Daten des bisherigen Bautagebuchs ins neue Bauportal holen. Am einfachsten holt das
// Bauportal selbst: Es meldet sich am alten Bautagebuch an, holt den Export (Vorschau wie bei jeder Übernahme) und danach
// die Fotos. Ohne Verbindung geht es weiter mit dem Export als Datei und den Fotos als Dateien.
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createResource, createSignal, onCleanup } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { Formular } from './baukasten/formular';
import { ruf } from './unterbau/api';
import { vorschaubild } from './baukasten/bilder';
import { base64 } from './baukasten/dateiwahl';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { Rahmen } from './baukasten/rahmen';
import { vorschauZeigen, type Vorschau } from './uebernahme';

export function Altdaten() {
  type Fotos = { offen: string[]; erledigt: number; laeuft: { n: number; von: number; fehler: string[]; fertig: boolean } | null };
  const [fotos, { refetch }] = createResource(() => ruf<Fotos>('/api/altdaten/fotos'));
  const [quelle, quelleNeu] = createResource(() => ruf<{ adresse: string; name: string; kennwortGesetzt: boolean }>('/api/altdaten/quelle'));
  const [verbindung, setVerbindung] = createSignal(false);
  const verbunden = () => !!(quelle()?.adresse && quelle()?.name && quelle()?.kennwortGesetzt);
  // solange Fotos geholt werden, alle zwei Sekunden nachsehen
  const uhr = setInterval(() => { const l = fotos()?.laeuft; if (l && !l.fertig) void refetch(); }, 2000);
  onCleanup(() => clearInterval(uhr));
  const holen = () => void vorschauZeigen({ titel: 'Aus dem alten Bautagebuch übernehmen', wartetext: 'Anmeldung am alten Bautagebuch, der Export wird geholt und mit dem Bauportal verglichen …', fertig: 'Die Daten sind übernommen. Die Fotos werden jetzt nachgeholt.', danach: () => void refetch() },
    () => ruf<Vorschau>('/api/altdaten/abholen', {}));
  const darstellung = () => void vorschauZeigen({ titel: 'Benutzer übernehmen', wartetext: 'Die Benutzer werden aus dem bisherigen Bauportal geholt und zugeordnet …', fertig: 'Die Benutzer sind übernommen – alle melden sich mit ihrem bisherigen Kennwort an.' },
    () => ruf<Vorschau>('/api/altdaten/darstellung', {}));
  type AltPlan = { id: string; name: string; leistungen: number; geaendert: string; uebernommen: boolean };
  const [plaene, setPlaene] = createSignal<AltPlan[] | null>(null);
  const [planLage, setPlanLage] = createSignal('');
  const plaeneHolen = async () => {
    setPlanLage('Wird abgerufen …');
    try { setPlaene((await ruf<{ plaene: AltPlan[] }>('/api/altdaten/plaene', {})).plaene); } catch (e) { fehlerMelden(e); } finally { setPlanLage(''); }
  };
  const einen = (pl: AltPlan) => void vorschauZeigen({ titel: `Bauzeitenplan übernehmen – ${pl.name}`, wartetext: 'Der Plan wird geholt und mit dem Bauportal verglichen …', fertig: `„${pl.name}“ ist übernommen.`, danach: () => void plaeneHolen() },
    () => ruf<Vorschau>('/api/altdaten/plan', { id: pl.id }));
  // Alle nacheinander, ohne Rückfrage je Plan – die Vorschau wäre bei vielen Plänen nur Klickerei
  const alle = async () => {
    const l = plaene() ?? [];
    let n = 0, fehler = 0;
    for (const pl of l) {
      setPlanLage(`Plan ${++n} von ${l.length} …`);
      try { const v = await ruf<Vorschau>('/api/altdaten/plan', { id: pl.id }); if (v.befehle) await ruf('/api/uebernehmen', { token: v.token }); }
      catch (e) { fehler++; if (fehler <= 3) hinweis(`${pl.name}: ${(e as Error).message}`, { art: 'fehler' }); }
    }
    setPlanLage('');
    hinweis(`${l.length - fehler} von ${l.length} Bauzeitenplänen übernommen.`);
    void plaeneHolen();
  };
  // 5. Datenbank des alten Bauportals (07.12.2026): AVA, Pläne, To-dos … direkt aus der alten Datenbank, nur lesend
  type Zugang = { host: string; port: number; datenbank: string; benutzer: string; kennwortGesetzt: boolean; bereiche: { id: string; titel: string }[] };
  const [zugang, zugangNeu] = createResource(() => ruf<Zugang>('/api/altdb/zugang'));
  const [dbVerbindung, setDbVerbindung] = createSignal(false);
  const [zahlen, setZahlen] = createSignal<Record<string, number> | null>(null);
  const [dbLage, setDbLage] = createSignal('');
  const dbBereit = () => !!(zugang()?.host && zugang()?.benutzer && zugang()?.kennwortGesetzt);
  const pruefen = async () => { setDbLage('Verbindung wird geprüft …'); try { setZahlen((await ruf<{ je: Record<string, number> }>('/api/altdb/pruefen', {})).je); } catch (e) { fehlerMelden(e); } finally { setDbLage(''); } };
  const bereich = (b: { id: string; titel: string }) => void vorschauZeigen({ titel: `Aus der alten Datenbank: ${b.titel}`, wartetext: 'Die alte Datenbank wird gelesen und mit dem Bauportal verglichen …', fertig: `${b.titel}: übernommen.` },
    () => ruf<Vorschau>(`/api/altdb/bereich/${b.id}`, {}));
  const fotosHolen = async () => { try { await ruf('/api/altdaten/fotos-holen', {}); void refetch(); } catch (e) { fehlerMelden(e); } };
  const [lage, setLage] = createSignal('');
  let exportWahl!: HTMLInputElement, fotoWahl!: HTMLInputElement;
  const exportGewaehlt = () => {
    const datei = exportWahl.files?.[0];
    exportWahl.value = '';
    if (datei) void vorschauZeigen({ titel: `Bautagebuch übernehmen – ${datei.name}`, wartetext: 'Der Export wird gelesen und mit dem Bauportal verglichen …', fertig: 'Die Daten des Bautagebuchs sind übernommen.', danach: () => void refetch() },
      () => ruf<Vorschau>('/api/altdaten/vorschau', datei));
  };
  const fotosGewaehlt = async () => {
    const offen = new Set(fotos()?.offen ?? []);
    const dateien = [...(fotoWahl.files ?? [])].filter((d) => offen.has(d.name));
    const gewaehlt = fotoWahl.files?.length ?? 0;
    fotoWahl.value = '';
    if (!dateien.length) { hinweis(gewaehlt ? 'Keine der gewählten Dateien gehört zu einem übernommenen Bericht.' : 'Keine Datei gewählt.', { art: 'fehler' }); return; }
    let n = 0, fehler = 0;
    for (const d of dateien) {
      setLage(`Foto ${++n} von ${dateien.length} wird abgelegt …`);
      try { await ruf('/api/altdaten/foto', { datei: d.name, original: await base64(d), vorschau: await base64(await vorschaubild(d)) }); }
      catch (e) { fehler++; if (fehler <= 3) hinweis(`${d.name}: ${(e as Error).message}`, { art: 'fehler' }); }
    }
    setLage('');
    hinweis(`${dateien.length - fehler} Fotos abgelegt${fehler ? `, ${fehler} mit Fehler` : ''}.`);
    void refetch();
  };
  return (
    <Rahmen schluessel="verwaltung.uebernahme" inhalt={<section class="blatt frei">
      <Kartenrahmen label="Übernahme" titel="Aus dem bisherigen Bautagebuch übernehmen">
      <p class="still-text">Projekte, Kontakte, Berichte mit ihren Einträgen und Fotos. Das alte Bautagebuch bleibt dabei unverändert und läuft weiter. Die Übernahme lässt sich wiederholen: Sie ergänzt, was neu dazugekommen ist, und legt nichts doppelt an.</p>
      <div class="update-kasten">
        <h3>1. Daten</h3>
        <p class="still-text">{verbunden() ? <>Verbindung: <strong>{quelle()!.adresse}</strong>, angemeldet als {quelle()!.name}. </> : 'Trag die Adresse des alten Bautagebuchs und ein Administrator-Konto ein. Das Bauportal meldet sich dort an und holt alles selbst, nur lesend. '}Vor dem Übernehmen siehst du, was angelegt würde.</p>
        <div class="reihe">
          <Show when={verbunden()}><button class="knopf haupt" onClick={holen}>Jetzt holen</button></Show>
          <button class="knopf" classList={{ haupt: !verbunden() }} onClick={() => setVerbindung(true)}>{verbunden() ? 'Verbindung ändern …' : 'Verbindung eintragen …'}</button>
          <input ref={exportWahl} type="file" accept=".json,application/json" hidden onChange={exportGewaehlt} />
          <button class="knopf still" onClick={() => exportWahl.click()}>oder Export als Datei …</button>
        </div>
        <Show when={verbindung()}>
          <Dialog titel="Verbindung zum alten Bautagebuch" onAbbrechen={() => setVerbindung(false)} knoepfe={<button class="knopf" onClick={() => setVerbindung(false)}>Abbrechen</button>}>
            <Formular knopf="Speichern" pfad="/api/altdaten/quelle" vorgaben={{ adresse: quelle()?.adresse ?? '', name: quelle()?.name ?? '' }}
              text={`Das Kennwort wird verschlüsselt gespeichert. ${quelle()?.kennwortGesetzt ? 'Es ist schon eines hinterlegt – leer lassen, um es zu behalten.' : ''}`}
              felder={[{ name: 'adresse', titel: 'Adresse des alten Bautagebuchs (z. B. https://bauportal.firma.de/bautagebuch)' }, { name: 'name', titel: 'Anmeldename (Administrator:in)', auto: 'username' }, { name: 'kennwort', titel: 'Kennwort', typ: 'password', auto: 'current-password' }]}
              onFertig={() => { setVerbindung(false); hinweis('Verbindung gespeichert.'); void quelleNeu.refetch(); }} />
          </Dialog>
        </Show>
      </div>
      <div class="update-kasten">
        <h3>2. Fotos</h3>
        <Show when={fotos()} fallback={<p class="still-text">{fotos.error ? (fotos.error as Error).message : 'Wird abgefragt …'}</p>}>{(f) => (
          <Show when={f().offen.length + f().erledigt} fallback={<p class="still-text">Erst die Daten übernehmen – danach steht hier, welche Fotos fehlen.</p>}>
            <p class="still-text">{f().erledigt} Fotos sind übernommen, {f().offen.length} fehlen noch.</p>
            <Show when={f().laeuft}>{(l) => (
              <p class="still-text" role="status">{l().fertig ? `Fotos geholt: ${l().von - l().fehler.length} von ${l().von}.` : `Fotos werden geholt: ${l().n} von ${l().von || '…'}`}{l().fehler.length ? ` ${l().fehler.length} ohne Erfolg, z. B. ${l().fehler[0]}` : ''}</p>
            )}</Show>
            <Show when={f().offen.length && !(f().laeuft && !f().laeuft!.fertig)}>
              <input ref={fotoWahl} type="file" accept="image/*" multiple hidden onChange={() => void fotosGewaehlt()} />
              <div class="reihe">
                <Show when={verbunden()}><button class="knopf haupt" onClick={() => void fotosHolen()}>Fotos vom alten Bautagebuch holen</button></Show>
                <button class="knopf" classList={{ still: verbunden(), haupt: !verbunden() }} disabled={!!lage()} onClick={() => fotoWahl.click()}>{lage() || (verbunden() ? 'oder Fotos als Dateien …' : 'Fotos wählen …')}</button>
              </div>
              <Show when={!verbunden()}><p class="still-text klein-text">Die Fotos liegen im alten Bautagebuch im Ordner <code>data/uploads</code>. Das Bauportal nimmt nur, was zu einem übernommenen Bericht gehört, und ordnet es über den Dateinamen zu.</p></Show>
            </Show>
          </Show>
        )}</Show>
      </div>
      <div class="update-kasten">
        <h3>3. Bauzeitenpläne</h3>
        <Show when={verbunden()} fallback={<p class="still-text">Mit der Verbindung aus Schritt 1 holt das Bauportal auch die Pläne der alten Gantt-App. Einzelne Pläne lassen sich außerdem im Balkenplan unter „Export / Import“ aus einer Datei einlesen.</p>}>
          <p class="still-text">Jeder Plan kommt als eigene Version in sein Projekt – in das aus dem Bautagebuch übernommene, wenn er damit verknüpft war. Wiederholbar: Von Hand Geändertes bleibt.</p>
          <div class="reihe">
            <button class="knopf" disabled={!!planLage()} onClick={() => void plaeneHolen()}>{plaene() ? 'Liste neu abrufen' : 'Pläne abrufen'}</button>
            <Show when={plaene()?.length}><button class="knopf haupt" disabled={!!planLage()} onClick={() => void alle()}>{planLage() || 'Alle übernehmen'}</button></Show>
          </div>
          <Show when={plaene()}>{(l) => (
            <ul class="planliste">
              <For each={l()} fallback={<li class="still-text">Im alten Bauportal gibt es keine Bauzeitenpläne.</li>}>{(pl) => (
                <li>
                  <span><strong>{pl.name}</strong> <span class="still-text">· {pl.leistungen} Leistungen{pl.uebernommen ? ' · schon übernommen' : ''}</span></span>
                  <button class="knopf klein" disabled={!!planLage()} onClick={() => einen(pl)}>{pl.uebernommen ? 'Erneut übernehmen' : 'Übernehmen'}</button>
                </li>
              )}</For>
            </ul>
          )}</Show>
        </Show>
      </div>
      <div class="update-kasten">
        <h3>4. Benutzer</h3>
        <Show when={verbunden()} fallback={<p class="still-text">Mit der Verbindung aus Schritt 1 übernimmt das Bauportal die Benutzer: Name, Rolle, Kennwort und Darstellung.</p>}>
          <p class="still-text">Wer hier noch fehlt, wird angelegt (Rolle wie bisher; gesperrt, wenn dort nicht mehr aktiv). Alle melden sich mit ihrem bisherigen Kennwort an – übernommen wird nur sein Prüfwert, nie das Kennwort selbst; wer hier schon ein Kennwort hat, behält es. Dazu je Person Farbschema, Akzent, Schrift, Größe und Stil – jede:r kann das danach unter „Darstellung“ ändern.</p>
          <div class="reihe"><button class="knopf haupt" onClick={darstellung}>Benutzer übernehmen</button></div>
        </Show>
      </div>
      <div class="update-kasten">
        <h3>5. Weitere Daten aus der Datenbank</h3>
        <p class="still-text">AVA, Pläne, To-dos, Wiki, Baukosten, Honorar und Zeiten liest das Bauportal direkt aus der Datenbank des bisherigen Bauportals – mit einem Benutzer, der dort nur lesen darf. Erst die Daten aus Schritt 1 übernehmen (Projekte und Adressen), dann diese. Wiederholbar wie alles hier.</p>
        <p class="still-text">{dbBereit() ? <>Verbindung: <strong>{zugang()!.host}:{zugang()!.port}</strong>, Datenbank {zugang()!.datenbank}, Benutzer {zugang()!.benutzer}.</> : 'Noch keine Verbindung eingetragen.'}</p>
        <div class="reihe">
          <Show when={dbBereit()}><button class="knopf" disabled={!!dbLage()} onClick={() => void pruefen()}>{dbLage() || 'Verbindung prüfen'}</button></Show>
          <button class="knopf" classList={{ haupt: !dbBereit() }} onClick={() => setDbVerbindung(true)}>{dbBereit() ? 'Verbindung ändern …' : 'Verbindung eintragen …'}</button>
        </div>
        <Show when={dbBereit() && zugang()?.bereiche.length}>
          <ul class="planliste">
            <For each={zugang()!.bereiche}>{(b) => (
              <li><span><strong>{b.titel}</strong><Show when={zahlen()}> <span class="still-text">· {zahlen()![b.id] ?? 0} Zeilen in der alten Datenbank</span></Show></span>
                <button class="knopf klein" onClick={() => bereich(b)}>Übernehmen …</button></li>)}</For>
          </ul>
        </Show>
        <Show when={dbVerbindung()}>
          <Dialog titel="Verbindung zur alten Datenbank" onAbbrechen={() => setDbVerbindung(false)} knoepfe={<button class="knopf" onClick={() => setDbVerbindung(false)}>Abbrechen</button>}>
            <Formular knopf="Speichern" pfad="/api/altdb/zugang" vorgaben={{ host: zugang()?.host ?? '', port: String(zugang()?.port ?? 5432), datenbank: zugang()?.datenbank ?? 'bautagebuch', benutzer: zugang()?.benutzer ?? '' }}
              text={`Nur lesen: Im alten Stack einen Benutzer anlegen, der nur SELECT darf, und den Port der Datenbank im LAN freigeben. Das Kennwort wird verschlüsselt gespeichert. ${zugang()?.kennwortGesetzt ? 'Es ist schon eines hinterlegt – leer lassen, um es zu behalten.' : ''}`}
              felder={[{ name: 'host', titel: 'Rechner (z. B. 192.168.233.22)' }, { name: 'port', titel: 'Port (z. B. 5433)' }, { name: 'datenbank', titel: 'Datenbank (bisher: bautagebuch)' }, { name: 'benutzer', titel: 'Benutzer (nur lesen)', auto: 'username' }, { name: 'kennwort', titel: 'Kennwort', typ: 'password', auto: 'current-password' }]}
              onFertig={() => { setDbVerbindung(false); hinweis('Verbindung gespeichert.'); void zugangNeu.refetch(); }} />
          </Dialog>
        </Show>
      </div>
      </Kartenrahmen>
    </section>} />
  );
}
