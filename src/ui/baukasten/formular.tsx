// Baustein „Formular“: Felder, die in einem Stück an den Server gehen (Anmeldung, Kennwort).
import { For, Show, createSignal, createUniqueId, type JSX } from 'solid-js';
import { Dialog } from './dialog';
import { createStore } from 'solid-js/store';
import { Serverfehler, ruf } from '../unterbau/api';

export interface Formularfeld { name: string; titel: string; typ?: string; auto?: string }

/** Ein Feld des Formulars (auch für die Einrichtung): Beschriftung, Eingabe mit Typ und autocomplete (Passwortmanager), Fehler vom Server darunter */
export function FormularEingabe(p: { id: string; feld: Formularfeld; wert: string; fehler?: string; onWert: (w: string) => void }) {
  return (
    <div class="feld" classList={{ 'mit-fehler': !!p.fehler }}>
      <label for={p.id}>{p.feld.titel}</label>
      <input id={p.id} type={p.feld.typ ?? 'text'} autocomplete={p.feld.auto ?? 'off'} value={p.wert} onInput={(e) => p.onWert(e.currentTarget.value)} />
      <Show when={p.fehler}><div class="feld-fehler">{p.fehler}</div></Show>
    </div>
  );
}

type FormularWerte = { titel?: string; text?: string; felder: Formularfeld[]; knopf: string; pfad: string; fest?: Record<string, unknown>; vorgaben?: Record<string, string>; onFertig: (antwort: unknown) => void };

export function Formular(p: { /** Stellschraube: der Knopf steht woanders (z. B. unten im Fenster, <button form=…>) – das Formular trägt dann diese Kennung */ formId?: string; titel?: string; text?: string; felder: Formularfeld[]; knopf: string; pfad: string; fest?: Record<string, unknown>; vorgaben?: Record<string, string>; onFertig: (antwort: unknown) => void }) {
  const [werte, setWerte] = createStore<Record<string, string>>({ ...p.vorgaben });
  const [fehler, setFehler] = createStore<{ text: string; felder: Record<string, string> }>({ text: '', felder: {} });
  const [laeuft, setLaeuft] = createSignal(false);
  const senden = async (e: Event) => {
    e.preventDefault();
    setLaeuft(true); setFehler({ text: '', felder: {} });
    try { p.onFertig(await ruf(p.pfad, { ...p.fest, ...werte })); }
    catch (err) {
      if (err instanceof Serverfehler) setFehler({ text: err.felder && Object.keys(err.felder).length ? '' : err.message, felder: err.felder ?? {} });
      else setFehler({ text: (err as Error).message, felder: {} });
    } finally { setLaeuft(false); }
  };
  return (
    <form class="formular" id={p.formId} onSubmit={senden}>
      <Show when={p.titel}><h1>{p.titel}</h1></Show>
      <Show when={p.text}><p class="still-text">{p.text}</p></Show>
      <For each={p.felder}>{(f) => <FormularEingabe id={'f-' + f.name} feld={f} wert={werte[f.name] ?? ''} fehler={fehler.felder[f.name]} onWert={(w) => setWerte(f.name, w)} />}</For>
      <Show when={fehler.text}><div class="feld-fehler" role="alert">{fehler.text}</div></Show>
      <Show when={!p.formId}><button class="knopf haupt" type="submit" disabled={laeuft()}>{p.knopf}</button></Show>
    </form>
  );
}

/** Baustein „Formular im Fenster“ (Kennwort, Schlüssel, Verbindung): wie jedes Fenster unten in einer Zeile Abbrechen links, der Hauptknopf
 *  rechts (Bedienregel) – der Knopf schickt das Formular ab (Stellschraube formId). vor: Hinweis über den Feldern. */
export function FormularDialog(p: Omit<FormularWerte, 'titel'> & { titel: string; onZu: () => void; vor?: JSX.Element }) {
  const id = `formular-${createUniqueId()}`;
  return (
    <Dialog titel={p.titel} onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" onClick={() => p.onZu()}>Abbrechen</button><button type="submit" class="knopf haupt" form={id}>{p.knopf}</button></>}>
      {p.vor}
      <Formular formId={id} text={p.text} felder={p.felder} knopf={p.knopf} pfad={p.pfad} fest={p.fest} vorgaben={p.vorgaben} onFertig={p.onFertig} />
    </Dialog>
  );
}
