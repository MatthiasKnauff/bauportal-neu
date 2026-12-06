// Baustein „Dateien aus dem Projektordner wählen“ (06.12.2026): statt sich durch Ordner zu klicken – Pläne (je Plan der neueste
// Stand, wie in Pläne & Dateien → Pläne) oder alle Dateien, mit Suche, mehrere anhaken. Eine Stelle für Unterlagen der Ausschreibung,
// Anhänge im Mail-Fenster und den Bauantrag.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { alleDateienLaden } from './alledateien';
import { projektPlaene } from './planliste';
import { groesse } from './ordnerfenster';
import { holen, merken } from './unterbau/speicher';
import type { Datei } from '../module/dateien/planname';

export interface Gewaehlt { pfad: string; groesse: number }
type Eintrag = Gewaehlt & { titel: string; unter: string; suche: string };

const name = (pfad: string) => pfad.split('/').pop() ?? pfad;
const ordner = (pfad: string) => pfad.split('/').slice(0, -1).join(' › ');
const ZEIGEN = 200;   // mehr Zeilen auf einmal hilft niemandem – die Suche grenzt ein

export function ProjektDateiWahl(p: { projekt: string; titel?: string; mehrere?: boolean; onWahl: (l: Gewaehlt[]) => void; onZu: () => void }): JSX.Element {
  const { daten, stoerung, liest, laden, standText } = alleDateienLaden<{ dateien: Datei[]; abgeschnitten: boolean; stand?: string }>(() => p.projekt);
  void laden();
  const { plaene } = projektPlaene(() => p.projekt, () => daten()?.dateien ?? []);
  const [art, setArt] = createSignal<'plaene' | 'alle'>(holen('dateiwahl.art', 'plaene'));
  const [suche, setSuche] = createSignal('');
  const [wahl, setWahl] = createSignal<Map<string, Gewaehlt>>(new Map());
  const eintraege = createMemo((): Eintrag[] => art() === 'plaene'
    ? plaene().flatMap((x) => { const s = x.staende.find((y) => y.pdf); if (!s) return [];
      const titel = x.frei ? name(s.pdf!.pfad) : [x.proj, x.kennung, x.nr, x.titel].filter(Boolean).join(' ');
      const unter = [s.index ? `Index ${s.index}` : x.frei ? '' : 'Ursprungsplan', x.gewerk, x.planartName, groesse(s.pdf!.groesse)].filter(Boolean).join(' · ');
      return [{ pfad: s.pdf!.pfad, groesse: s.pdf!.groesse, titel, unter, suche: `${titel} ${unter} ${s.pdf!.pfad}`.toLowerCase() }]; })
    : (daten()?.dateien ?? []).map((d) => ({ pfad: d.pfad, groesse: d.groesse, titel: name(d.pfad), unter: [ordner(d.pfad) || 'Projektordner', groesse(d.groesse)].join(' · '), suche: d.pfad.toLowerCase() }))
      .sort((a, b) => a.titel.localeCompare(b.titel, 'de')));
  // jedes Wort muss vorkommen (wie in den anderen Suchen)
  const treffer = createMemo(() => { const w = suche().toLowerCase().split(/\s+/).filter(Boolean); return eintraege().filter((e) => w.every((x) => e.suche.includes(x))); });
  const umschalten = (e: Eintrag) => setWahl((m) => {
    const n = new Map(p.mehrere === false ? [] : m);
    if (m.has(e.pfad)) n.delete(e.pfad); else n.set(e.pfad, { pfad: e.pfad, groesse: e.groesse });
    return n;
  });
  const artSetzen = (a: 'plaene' | 'alle') => { setArt(a); merken('dateiwahl.art', a); };
  const n = () => wahl().size;
  return (
    <Dialog titel={p.titel ?? 'Aus dem Projektordner wählen'} breite={720} onAbbrechen={p.onZu} geaendert={() => n() > 0}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!n()} onClick={() => p.onWahl([...wahl().values()])}>{n() > 1 ? `${n()} Dateien nehmen` : 'Nehmen'}</button></>}>
      <div class="dw-kopf">
        <div class="auswahl segment klein" role="radiogroup" aria-label="Was wählen">
          <button type="button" role="radio" aria-checked={art() === 'plaene'} classList={{ aktiv: art() === 'plaene' }} onClick={() => artSetzen('plaene')}>Pläne</button>
          <button type="button" role="radio" aria-checked={art() === 'alle'} classList={{ aktiv: art() === 'alle' }} onClick={() => artSetzen('alle')}>Alle Dateien</button></div>
        <input type="search" class="dw-suche" placeholder={art() === 'plaene' ? 'Pläne durchsuchen (Nummer, Titel, Gewerk, Index)' : 'Dateien durchsuchen (Name, Ordner)'} aria-label="Suchen"
          value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} autofocus />
      </div>
      <Show when={!stoerung()} fallback={<p class="feld-fehler" role="alert">{stoerung()}</p>}>
        <Show when={daten()} fallback={<p class="still-text">Projektordner wird gelesen …</p>}>
          <ul class="ordnerliste dw-liste">
            <For each={treffer().slice(0, ZEIGEN)}>{(e) => <li><label classList={{ an: wahl().has(e.pfad) }}>
              <input type="checkbox" class="auswahl-haken" checked={wahl().has(e.pfad)} onChange={() => umschalten(e)} />
              <span><b>{e.titel}</b><small>{e.unter}</small></span></label></li>}</For>
            <Show when={!treffer().length}><li class="still-text">{eintraege().length ? 'Kein Treffer.' : art() === 'plaene' ? 'Keine Pläne im Projektordner.' : 'Der Projektordner ist leer.'}</li></Show>
            <Show when={treffer().length > ZEIGEN}><li class="still-text">… und {treffer().length - ZEIGEN} weitere – bitte die Suche verfeinern.</li></Show>
          </ul>
          <p class="still-text klein-text dw-fuss">{treffer().length} {art() === 'plaene' ? (treffer().length === 1 ? 'Plan' : 'Pläne') : (treffer().length === 1 ? 'Datei' : 'Dateien')}{standText()}
            {' '}<button type="button" class="knopf-link" disabled={liest()} onClick={() => void laden(true)}>Neu einlesen</button></p>
        </Show>
      </Show>
    </Dialog>
  );
}
