// Windows-App des Bauportals anbieten (08.12.2026, wie im alten Bauportal): unter Windows im Browser einmal ein Fenster
// (Nicht mehr fragen · Später = 7 Tage · App installieren) und immer ein Punkt im Menü unter dem Namen. Gemerkt je Gerät –
// installiert wird je Rechner. In der App selbst (window.bpDesktop) nichts davon.

import { Show, createSignal, onMount } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ruf, rufOhneUhr } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

type Antwort = { app: { url: string; version: string } | null };

const MERKEN = 'bp_windowsapp';
const SPAETER_MS = 7 * 24 * 3600_000;

/** Browser unter Windows, nicht schon in der App */
export const windowsAppMoeglich = (): boolean => /Windows/i.test(navigator.userAgent) && !('bpDesktop' in window);

/** Neuesten Installer holen und herunterladen */
export async function windowsAppLaden(): Promise<void> {
  try {
    const { app } = await ruf<Antwort>('/api/windows-app');
    if (!app) return hinweis('Die Windows-App ist noch nicht freigegeben.');
    location.href = app.url;
  } catch (e) { fehlerMelden(e); }
}

/** Das Fenster beim Start: nur unter Windows, nicht nach „Nicht mehr fragen“, „Später“ für 7 Tage */
export function WindowsAppAngebot() {
  const stand = localStorage.getItem(MERKEN) ?? '';
  const [offen, setOffen] = createSignal(false);
  // angeboten wird nur, was es gibt: der Server nennt einen Installer (ohne Freigabe oder ohne Verbindung zu GitHub kein Fenster)
  onMount(() => {
    if (!windowsAppMoeglich() || stand === 'nie' || Number(stand) > Date.now()) return;
    rufOhneUhr<Antwort>('/api/windows-app').then((a) => setOffen(!!a.app), () => setOffen(false));
  });
  const zu = (merken: string) => { localStorage.setItem(MERKEN, merken); setOffen(false); };
  return (
    <Show when={offen()}>
      <Dialog titel="Bauportal als Windows-App" onAbbrechen={() => zu(String(Date.now() + SPAETER_MS))}
        knoepfe={<>
          <button type="button" class="knopf" onClick={() => zu('nie')}>Nicht mehr fragen</button>
          <button type="button" class="knopf" onClick={() => zu(String(Date.now() + SPAETER_MS))}>Später</button>
          <button type="button" class="knopf haupt" onClick={() => { zu('nie'); void windowsAppLaden(); }}>App installieren</button>
        </>}>
        <p>Das Bauportal gibt es auch als App für Windows – mit dem Bauportal PDF-Editor gleich daneben: Pläne öffnen sich dort als Register,
          neben dem Bauportal oder in einem eigenen Fenster, Skizzen gehen sofort ins Bauportal zurück.</p>
        <p class="still-text">Später jederzeit über das Menü unter deinem Namen → „Windows-App installieren …“.</p>
      </Dialog>
    </Show>
  );
}
