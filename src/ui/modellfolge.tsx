// Was dem Gebäudemodell folgt – LV (lvfolge.tsx) und Terminplan (planmodell.tsx) zeigen es gleich: ein Band „… sind dem Gebäudemodell gefolgt“ mit
// „Was hat sich geändert?“ und „Gesehen“, eins „Das Gebäudemodell weicht ab“ mit dem Knopf zum Übernehmen, dazu die Fenster mit vorher und jetzt.
import { For, Show, createSignal, type JSX } from 'solid-js';
import { anzahlText } from '../kern/werttext';
import { Dialog } from './baukasten/dialog';
import { Zeichen } from './baukasten/zeichen';

/** Eine Position oder Leistung, die sich geändert hat; mehrere Zeilen, wo mehreres anders ist (Menge, Preis …). */
export interface Aenderung { nummer?: string; name: string; art: 'neu' | 'anders' | 'weg'; was: { vorher: string; jetzt: string; neu?: boolean }[] }
/** „3 geändert, 1 neu“ */
export const aenderungenText = (L: Aenderung[]): string => (['anders', 'neu', 'weg'] as const).map((a) => ({ a, n: L.filter((x) => x.art === a).length })).filter((x) => x.n)
  .map(({ a, n }) => `${n} ${a === 'anders' ? 'geändert' : a === 'neu' ? 'neu' : 'entfallen'}`).join(', ');

function Aenderungstabelle(p: { zeilen: Aenderung[]; was: string; nummer?: string }): JSX.Element {
  return <table class="form-tabelle lvf-tabelle"><colgroup><Show when={p.nummer}><col class="lvf-oz" /></Show><col /><col class="lvf-alt" /><col class="lvf-neu" /></colgroup>
    <thead><tr><Show when={p.nummer}><th>{p.nummer}</th></Show><th>{p.was}</th><th>vorher</th><th>jetzt</th></tr></thead>
    <tbody><For each={p.zeilen}>{(z) => <For each={z.was}>{(w, i) => <tr class={`lvf-${z.art}`}><Show when={p.nummer}><td>{i() ? '' : z.nummer}</td></Show><td class="lvf-name">{i() ? '' : z.name}</td><td>{w.vorher}</td><td>{w.neu ? <b>neu: </b> : null}{w.jetzt}</td></tr>}</For>}</For></tbody></table>;
}

/** Stellschrauben: eins/viele (Position/Positionen), nummer (Überschrift der Spalte davor), gefolgt mit onGesehen, kommt mit onUebernehmen –
 *  jeweils nur, wo es erlaubt ist; ohne bleibt es beim Ansehen. zusatz: Satz hinter „weicht ab“, hinweis: Satz über der Tabelle. */
export function ModellFolge(p: { eins: string; viele: string; nummer?: string; unter?: string; breite: number; gefolgt: Aenderung[]; onGesehen?: () => void;
  kommt: Aenderung[] | undefined; onUebernehmen?: () => void; uebernehmen?: string; titel?: string; zusatz?: string; hinweis?: string; dazwischen?: JSX.Element }): JSX.Element {
  const [offen, setOffen] = createSignal<'gefolgt' | 'kommt' | null>(null), zu = () => setOffen(null), wort = () => p.uebernehmen ?? 'Übernehmen';
  const gesehen = () => { p.onGesehen!(); zu(); }, uebernehmen = () => { p.onUebernehmen!(); zu(); };
  return <>
    <Show when={p.gefolgt.length}><div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} />
      <span><b>{anzahlText(p.gefolgt.length, p.eins, p.viele)} {p.gefolgt.length === 1 ? 'ist' : 'sind'} dem Gebäudemodell gefolgt</b> <span class="still-text">{aenderungenText(p.gefolgt)}</span></span>
      <button type="button" class="knopf klein" onClick={() => setOffen('gefolgt')}>Was hat sich geändert?</button><Show when={p.onGesehen}><button type="button" class="knopf klein" onClick={gesehen}>Gesehen</button></Show></div></Show>
    {p.dazwischen}
    <Show when={p.kommt}>{(kommt) => <div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} />
      <span><b>Das Gebäudemodell weicht ab:</b> {aenderungenText(kommt())}{p.zusatz}</span>
      <button type="button" class="knopf klein" onClick={() => setOffen('kommt')}>{p.onUebernehmen ? `${wort()} …` : 'Ansehen'}</button></div>}</Show>
    <Show when={offen() === 'gefolgt'}><Dialog titel="Aus dem Gebäudemodell geändert" unter={p.unter} breite={p.breite} onAbbrechen={zu}
      knoepfe={<><button type="button" class="knopf" onClick={zu}>Schließen</button><Show when={p.onGesehen}><button type="button" class="knopf haupt" onClick={gesehen}>Gesehen</button></Show></>}>
      <Aenderungstabelle zeilen={p.gefolgt} was={p.eins} nummer={p.nummer} /></Dialog></Show>
    <Show when={offen() === 'kommt' && p.kommt}>{(kommt) => <Dialog titel={p.titel ?? 'Aus dem Gebäudemodell übernehmen'} unter={p.unter} breite={p.breite} onAbbrechen={zu}
      knoepfe={<Show when={p.onUebernehmen} fallback={<button type="button" class="knopf haupt" onClick={zu}>Schließen</button>}><button type="button" class="knopf" onClick={zu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={uebernehmen}>{wort()}</button></Show>}>
      <Show when={p.hinweis}><p class="still-text">{p.hinweis}</p></Show>
      <Aenderungstabelle zeilen={kommt()} was={p.eins} nummer={p.nummer} /></Dialog>}</Show>
  </>;
}
