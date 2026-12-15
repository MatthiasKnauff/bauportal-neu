// Ablagefrage (Regel 10.12.2026, fürs ganze System): bevor das Bauportal eine Datei im Projektordner speichert, zeigt es den gewählten Ordner –
// änderbar im Baum des Projektordners. Für eindeutig zuzuordnende Dateien lässt sich die Frage abschalten: ganz (Mein Konto → Ablage) oder je Art
// mit „nicht mehr fragen“ im Fenster. Ein Baustein für die Druckvorschau, Protokolle, Unterschriften und den Ablegen-Dialog.
import { For, Show, createSignal, type JSX } from 'solid-js';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Schalter } from './baukasten/feld';
import { Dialog } from './baukasten/dialog';
import { OrdnerBaum, OrdnerFeld } from './dateien';
import { sicht } from './unterbau/abgleich';
import { ich, ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

const werte = () => sicht.benutzer?.[ich().id]?.werte ?? {};
/** Arten, die ohne Rückfrage abgelegt werden (je Benutzer:in, auf allen Geräten) – je Zeile „Schlüssel=Titel“. */
export const nichtFragenListe = () => String(werte().ablage_nicht_fragen ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  .map((x) => { const i = x.indexOf('='); return i < 0 ? { art: x, titel: x } : { art: x.slice(0, i), titel: x.slice(i + 1) }; });
/** Ohne Rückfrage ablegen? Nur bei eindeutig zuzuordnenden Dateien – ganz abgeschaltet oder für diese Art. */
export const ohneFrage = (art: string, eindeutig = true) => eindeutig && (werte().ablage_ohne_frage === true || nichtFragenListe().some((x) => x.art === art));
const merken = (feld: string, wert: unknown) => ruf('/api/konto/einstellung', { feld, wert: wert ?? '' }).catch(fehlerMelden);
export const nichtMehrFragen = (art: string, an: boolean, titel = art) => {
  const l = nichtFragenListe().filter((x) => x.art !== art);
  return merken('ablage_nicht_fragen', [...l, ...(an ? [{ art, titel }] : [])].map((x) => `${x.art}=${x.titel}`).join('\n'));
};
export const alleOhneFrage = (an: boolean) => merken('ablage_ohne_frage', an);

export interface Ablagefrage { art: string; titel: string; projekt: string; ordner: string; name?: string; eindeutig?: boolean; weiter: (ordner: string) => void | Promise<void> }
const [offen, setOffen] = createSignal<Ablagefrage | null>(null);
/** Vor dem Speichern: ohne Rückfrage gleich weiter, sonst das Fenster mit dem Ordner (änderbar). */
export function ablegenFragen(f: Ablagefrage): void {
  if (ohneFrage(f.art, f.eindeutig ?? true)) { void f.weiter(f.ordner); return; }
  setOffen(f);
}

/** Das Fenster – einmal in der App eingehängt. */
export function AblagefrageFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(f) => {
    const [ordner, setOrdner] = createSignal(f.ordner), [nicht, setNicht] = createSignal(false);
    const zu = () => setOffen(null);
    const ok = async () => { zu(); if (nicht()) await nichtMehrFragen(f.art, true, f.titel); await f.weiter(ordner().trim().replace(/^\/+|\/+$/g, '')); };
    const wurzel = () => String(sicht.projekt?.[f.projekt]?.werte.name ?? 'Projektordner');
    return (
      <Dialog titel={`Ablegen – ${f.titel}`} breit onAbbrechen={zu}
        knoepfe={<><button type="button" class="knopf" onClick={zu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={() => void ok()}>Ablegen</button></>}>
        {/* breit genug: der Baum rechts neben dem Übrigen (Wunsch 15.12.2026) */}
        <div class="formular ablagefrage"><div class="ablage-angaben">
          <p class="still-text">Wird abgelegt in <b>{wurzel()}{ordner() ? ` / ${ordner()}` : ''}</b>{f.name ? <> als <b>{f.name}</b></> : ''} – im Baum einen anderen Ordner wählen oder eintippen.</p>
          <div class="feld"><span>Ordner im Projektordner</span><OrdnerFeld projekt={f.projekt} wurzel={wurzel()} wert={ordner()} onWert={setOrdner} /></div>
          <Show when={f.eindeutig ?? true}><label class="druck-haken"><input type="checkbox" checked={nicht()} onChange={(e) => setNicht(e.currentTarget.checked)} /> für „{f.titel}“ nicht mehr fragen (Mein Konto → Ablage stellt es zurück)</label></Show></div>
          <OrdnerBaum projekt={f.projekt} wurzel={wurzel()} gewaehlt={ordner()} onWahl={setOrdner} onDoppelklick={(x) => { setOrdner(x); void ok(); }} />
        </div>
      </Dialog>
    );
  }}</Show>;
}

/** Mein Konto → Ablage: die Rückfrage ganz abschalten (nur eindeutig zuzuordnende Dateien) und die Arten, die nicht mehr fragen. */
export function MeineAblage(): JSX.Element {
  return (
    <Kartenrahmen label="Ablage" titel="Ablage">
      <p class="still-text klein-text">Bevor das Bauportal eine Datei im Projektordner speichert, zeigt es den Ordner – änderbar. Bei Dateien, die eindeutig zu einem Eintrag gehören (Protokoll, Rechnung, Vertrag …), lässt sich das abschalten.</p>
      <Schalter titel="Eindeutig zuzuordnende Dateien ohne Rückfrage ablegen" wert={werte().ablage_ohne_frage === true} onWert={(an) => void alleOhneFrage(an)} />
      <Show when={nichtFragenListe().length} fallback={<p class="still-text klein-text">Noch keine Art auf „nicht mehr fragen“ gestellt.</p>}>
        <p class="still-text klein-text">Ohne Rückfrage abgelegt werden:</p>
        <ul class="ablage-nicht-fragen"><For each={nichtFragenListe()}>{(x) => <li><span>{x.titel}</span><button type="button" class="knopf klein" onClick={() => void nichtMehrFragen(x.art, false)}>wieder fragen</button></li>}</For></ul>
      </Show>
    </Kartenrahmen>
  );
}
