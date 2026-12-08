// Fenster und Türen aus dem LV heraus (Wunsch 08.12.2026): eine Position, die aus der Fenster- oder Türliste kommt, zeigt unter
// „Fotos & Dokumente“ ihre Ansicht und führt mit einem Klick zum Element – voll bearbeitbar im Fensterbau bzw. Türbauer. Stehen
// mehrere Elemente in der Position (gleiche Ausführung), gibt es je Element einen Knopf. Die Ansicht lässt sich aus dem LV nehmen
// (sie kommt dann auch beim Abgleichen nicht wieder) und wieder zeigen.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { quelleVon, skizzeFuer, type LvZeilePlan } from '../module/ava/lvplan';
import { quelleLesen, type Gattung } from '../module/ava/tueren';
import { skizzeImg } from '../kern/druck';
import { ausfuehren, sicht } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { karteOeffnen } from './unterbau/kartendialog';
import { tuerQuelle } from './lvquelle';

/** Woher die Position kommt: Fenster oder Tür – oder nichts davon. Billig (nur der Schlüssel), für das Kennzeichen in jeder Zeile des LV. */
export function elementArt(pos: Zeile | undefined): Gattung | null {
  if (!pos?.werte.quelle) return null;
  const q = quelleLesen(quelleVon(pos));
  return q.gattung && sicht.tuerliste?.[q.liste] && !sicht.tuerliste[q.liste]!.geloescht ? q.gattung : null;
}
/** Die Elemente der Liste, aus denen die Position entsteht (über den Plan der Quelle – derselbe wie beim Abgleichen). */
export function elementeVon(pos: Zeile): { g: Gattung; ids: string[]; plan?: LvZeilePlan } | null {
  const g = elementArt(pos); if (!g) return null;
  const liste = sicht.tuerliste![quelleLesen(quelleVon(pos)).liste]!;
  const z = tuerQuelle(liste, g).plan().find((x) => x.schluessel === pos.werte.quelle);
  return { g, ids: (z?.herkunft ?? []).filter((id) => sicht.tuer?.[id] && !sicht.tuer[id]!.geloescht), ...(z ? { plan: z } : {}) };
}
const nr = (id: string) => String(sicht.tuer?.[id]?.werte.nr || '?');
/** Das Element im Fenster öffnen: die Karte der Liste mit Fensterbau bzw. Türbauer – ‹ › blättert durch die Elemente der Position. */
export function elementOeffnen(id: string, g: Gattung, reihe: string[]): void {
  const titel = (x: string) => `${g === 'fenster' ? 'Fenster' : 'Tür'} ${nr(x)} bearbeiten`;
  karteOeffnen({ objekt: 'tuer', id, titel: titel(id), titelVon: titel, reihe: () => reihe, schwebend: true, verborgen: ['projekt', 'liste'] });
}

/** Unter „Fotos & Dokumente“ der Position: Ansicht, Elemente, Bearbeiten. */
export function PositionElement(p: { pos: Zeile }): JSX.Element {
  const e = createMemo(() => elementeVon(p.pos));
  const name = () => (e()?.g === 'fenster' ? 'Fenster' : 'Tür');
  const schreiben = () => darf('lv_position', 'schreiben');
  const ohne = () => p.pos.werte.ohne_skizze === true;
  // „Im LV zeigen“ nimmt die Ansicht nur aus dem Ausdruck – hier bleibt sie blass stehen. Maße: Vorgabe Türen mit, Fenster ohne.
  const ansicht = (aus: boolean) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ohne_skizze: aus ? true : null } }, aus ? 'Ansicht nicht im LV' : 'Ansicht im LV');
  const mitMass = () => p.pos.werte.skizze_mass === 'ja' || (p.pos.werte.skizze_mass !== 'nein' && !!e()?.plan?.massVorgabe);
  const mass = (an: boolean) => { const w = { skizze_mass: an ? 'ja' : 'nein' }, z = e()?.plan;
    ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { ...w, ...(z ? { skizze: skizzeFuer(z, w) || null } : {}) } }, an ? 'Ansicht mit Maßen' : 'Ansicht ohne Maße'); };
  return (
    <Show when={e() || p.pos.werte.skizze}>
      <div class="pos-element">
        <Show when={p.pos.werte.skizze}><div class="pos-element-bild" classList={{ blass: ohne() }} title={ohne() ? 'Steht nicht im LV (nur hier zu sehen)' : undefined} innerHTML={skizzeImg(p.pos.werte.skizze)} /></Show>
        <div class="pos-element-text">
          <Show when={e()}>{(x) => <>
            <b>{x().g === 'fenster' ? 'Aus der Fensterliste' : 'Aus der Türliste'}</b>
            <Show when={x().ids.length} fallback={<span class="still-text">Das Element steht nicht mehr in der Liste.</span>}>
              <div class="knopf-reihe"><For each={x().ids}>{(id) => <button type="button" class="knopf klein" title={`${name()} ${nr(id)} im ${x().g === 'fenster' ? 'Fensterbau' : 'Türbauer'} öffnen – danach das LV abgleichen`}
                onClick={() => elementOeffnen(id, x().g, x().ids)}>{nr(id)} bearbeiten …</button>}</For></div>
              <span class="still-text klein-text">Änderungen {e()?.g === 'fenster' ? 'am Fenster' : 'an der Tür'} kommen mit „abgleichen“ (Leiste über dem LV) in Text und Ansicht der Position.</span>
            </Show></>}
          </Show>
          <Show when={p.pos.werte.skizze}>
            <label class="pos-element-schalter"><input type="checkbox" checked={!ohne()} disabled={!schreiben()} onChange={(ev) => ansicht(!ev.currentTarget.checked)} /> Ansicht im LV zeigen</label>
            <label class="pos-element-schalter"><input type="checkbox" checked={mitMass()} disabled={!schreiben() || !e()?.plan?.skizzeMass} onChange={(ev) => mass(ev.currentTarget.checked)} /> mit Maßen</label>
          </Show>
        </div>
      </div>
    </Show>
  );
}
