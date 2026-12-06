// Verwaltung → Datensicherung (wie bisher): die Momentaufnahmen der Datenbank – jede Nacht um 2:30 Uhr von selbst, „Jetzt sichern“
// zusätzlich. Herunterladen zum Aufheben außer Haus. Server: src/server/sicherung.ts, gemacht im Container der Datenbank.
// Stufe 2 (06.12.2026): jede neue Sicherung von selbst außer Haus ablegen – Ziel, Kennwort und Stand in der Karte „Außer Haus“.
import { For, Show, createResource, createSignal, onCleanup } from 'solid-js';
import { Detailkarte } from './baukasten/detailkarte';
import { Dialog } from './baukasten/dialog';
import { Formular } from './baukasten/formular';
import { hinweis } from './unterbau/meldungen';
import { modell } from './unterbau/api';
import { sicht } from './unterbau/abgleich';
import { SICHERUNGSZIEL_ID } from '../module/verwaltung/beipackzettel';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { ruf } from './unterbau/api';
import { groesse } from './ordnerfenster';

interface Sicherung { name: string; zeit: string; art: 'auto' | 'manuell'; groesse: number }
interface Stand { liste: Sicherung[]; wartet: boolean; fehler: string; ordner: boolean }
interface Aussen { an: boolean; name: string; zeit: string; fehler: string; ziel: string; testserver: boolean }
const zeitText = (z: string) => new Date(z).toLocaleString('de', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function Datensicherung() {
  const [s, { mutate, refetch }] = createResource(() => ruf<Stand>('/api/sicherung'));
  // wartet eine Sicherung auf den Container der Datenbank, fragt die Seite nach, bis sie da ist (er sieht jede Minute nach)
  const uhr = setInterval(() => { if (s()?.wartet) void refetch(); }, 10000);
  onCleanup(() => clearInterval(uhr));
  const jetzt = async () => mutate(await ruf<Stand>('/api/sicherung/jetzt', {}));
  return (
    <Rahmen schluessel="verwaltung.sicherung" inhalt={<section class="blatt frei">
      <Show when={s()} fallback={<p class="still-text">{s.error ? (s.error as Error).message : 'Sicherungen werden gelesen …'}</p>}>{(st) => (<>
        <Kartenrahmen label="Datensicherung" titel="Datensicherung">
          <p class="still-text">Jede Nacht um 2:30 Uhr entsteht eine Momentaufnahme der Datenbank; je Art bleiben die letzten 30. Fotos, Pläne und Dokumente
            liegen auf dem Dateiserver und sind nicht Teil der Datenbank. Zum Aufheben außer Haus eine Sicherung herunterladen.</p>
          <Show when={!st().ordner}><p class="feld-fehler" role="alert">Der Ordner der Datensicherung fehlt – der Container der Datenbank legt ihn beim Start an.</p></Show>
          <Show when={st().fehler}><p class="feld-fehler" role="alert">Die letzte Sicherung ist fehlgeschlagen: {st().fehler}</p></Show>
          <div class="reihe">
            <button type="button" class="knopf haupt" disabled={!st().ordner || st().wartet} onClick={() => void jetzt()}>{st().wartet ? 'Sicherung läuft gleich an …' : 'Jetzt sichern'}</button>
          </div>
        </Kartenrahmen>
        <AusserHaus />
        <Kartenrahmen label="Sicherungen" titel={`Sicherungen (${st().liste.length})`}>
          <Show when={st().liste.length} fallback={<p class="still-text">Noch keine Sicherung.</p>}>
            <ul class="sicherung-liste"><For each={st().liste}>{(x) => (
              <li><span>{zeitText(x.zeit)}</span><span class="still-text">{x.art === 'auto' ? 'nachts' : 'von Hand'}</span><span class="zahl">{groesse(x.groesse)}</span>
                <a class="knopf klein" href={`/api/sicherung/datei/${encodeURIComponent(x.name)}`} download={x.name}>Herunterladen</a></li>
            )}</For></ul>
          </Show>
          <p class="still-text klein-text">Zurückspielen geht mit pg_restore in eine leere Datenbank (Server-Verwaltung) – die Dateien sind im Format „custom“ von pg_dump.</p>
        </Kartenrahmen>
      </>)}</Show>
    </section>} />
  );
}

/** Außer Haus (Stufe 2): Ziel einstellen, Kennwort setzen, Stand ansehen, von Hand ablegen. */
function AusserHaus() {
  const z = () => sicht.sicherungsziel?.[SICHERUNGSZIEL_ID];
  // der Stand richtet sich nach der Einstellung: an/aus, Freigabe und Ordner – geändert, wird er neu gelesen
  const [a, { mutate }] = createResource(() => ['an', 'freigabe', 'ordner'].map((f) => String(z()?.werte[f] ?? '')).join('|'), () => ruf<Aussen>('/api/sicherung/aussen'));
  const [kennwort, setKennwort] = createSignal(false), [laeuft, setLaeuft] = createSignal(false);
  const jetzt = async () => {
    setLaeuft(true);
    try { const x = await ruf<Aussen>('/api/sicherung/aussen', {}); mutate(x); hinweis(x.fehler ? `Nicht abgelegt: ${x.fehler}` : 'Außer Haus abgelegt.', x.fehler ? { art: 'fehler' } : undefined); }
    catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } finally { setLaeuft(false); }
  };
  return (
    <Kartenrahmen label="Außer Haus" titel="Außer Haus">
      <p class="still-text">Jede neue Sicherung wird von selbst zusätzlich auf einem anderen Dateiserver abgelegt (z. B. einem NAS), dort bleiben die letzten 14.
        Ohne eigene Freigabe kommt sie in die Freigabe der Ablage, Ordner „_Bauportal Datensicherung“.</p>
      <Show when={z()}>{(zeile) => <Detailkarte modell={modell('sicherungsziel')} zeile={zeile()} />}</Show>
      <Show when={a()}>{(x) => <>
        <Show when={x().testserver}><p class="hinweis-kasten">Testserver: Hier wird nichts außer Haus abgelegt – das macht der Produktivserver.</p></Show>
        <Show when={x().an} fallback={<p class="still-text">Zurzeit aus.</p>}>
          <p classList={{ 'feld-fehler': !!x().fehler, 'still-text': !x().fehler }} role={x().fehler ? 'alert' : undefined}>
            {x().fehler ? `Zuletzt nicht abgelegt: ${x().fehler}` : x().name ? `Zuletzt abgelegt: ${x().name} am ${zeitText(x().zeit)}` : 'Noch nichts abgelegt.'}
            {x().ziel ? ` · Ziel: ${x().ziel}` : ''}</p>
        </Show>
        <div class="reihe">
          <button type="button" class="knopf" onClick={() => setKennwort(true)}>Kennwort der eigenen Freigabe …</button>
          <button type="button" class="knopf" disabled={!x().an || x().testserver || laeuft()} onClick={() => void jetzt()}>{laeuft() ? 'Wird abgelegt …' : 'Neueste jetzt außer Haus ablegen'}</button>
        </div></>}</Show>
      <Show when={kennwort()}>
        <Dialog titel="Kennwort für die Datensicherung außer Haus" onAbbrechen={() => setKennwort(false)} knoepfe={<button class="knopf" onClick={() => setKennwort(false)}>Abbrechen</button>}>
          <Formular knopf="Speichern" pfad="/api/sicherung/kennwort" felder={[{ name: 'kennwort', titel: 'Kennwort des Benutzers auf diesem Dateiserver', typ: 'password', auto: 'new-password' }]}
            onFertig={() => { setKennwort(false); hinweis('Kennwort gespeichert.'); }} />
        </Dialog>
      </Show>
    </Kartenrahmen>
  );
}
