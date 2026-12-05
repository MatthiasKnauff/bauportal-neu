// Verwaltung → Datensicherung (wie bisher): die Momentaufnahmen der Datenbank – jede Nacht um 2:30 Uhr von selbst, „Jetzt sichern“
// zusätzlich. Herunterladen zum Aufheben außer Haus. Server: src/server/sicherung.ts, gemacht im Container der Datenbank.
import { For, Show, createResource, onCleanup } from 'solid-js';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { ruf } from './unterbau/api';
import { groesse } from './ordnerfenster';

interface Sicherung { name: string; zeit: string; art: 'auto' | 'manuell'; groesse: number }
interface Stand { liste: Sicherung[]; wartet: boolean; fehler: string; ordner: boolean }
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
