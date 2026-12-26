// Baustein „Objektzeichen“: das farbige Zeichen vor dem Namen eines Bauteils oder Aufbaus, dazu die Mini-Legende über einer Liste (Entwurf „Farben für Bauteil
// und Aufbau“, Möglichkeit A mit Mini-Legende, gewählt von Matthias am 26.12.2026). Rot, Grün und die Farben der Belegstufen bleiben für ihre Bedeutung frei.
// Ein weiteres Objekt bekommt ein Zeichen mit einem Eintrag in ARTEN und seinen zwei Farben im Stil.
import { For, Show } from 'solid-js';

const ARTEN: Record<string, { titel: string; bild: string }> = {
  bauteil: { titel: 'Bauteil', bild: '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 8h12M8 3v5M5 8v5M11 8v5"/>' },
  aufbau: { titel: 'Aufbau', bild: '<path d="M3 2v12M7 2v12M10 2v12M13 2v12"/>' },
};
export const hatObjektzeichen = (objekt: string | undefined): boolean => !!objekt && objekt in ARTEN;

/** Das Zeichen zu einem Objekt; für eines ohne Zeichen steht nichts da. `stumm`: in der Legende, wo das Wort daneben steht. */
export const Objektzeichen = (p: { objekt: string | undefined; stumm?: boolean }) => <Show when={hatObjektzeichen(p.objekt)}>
  <span class={`objektzeichen oz-${p.objekt}`} title={p.stumm ? undefined : ARTEN[p.objekt!]!.titel}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true" innerHTML={ARTEN[p.objekt!]!.bild} /></span></Show>;

/** Einmal je Liste: was die Zeichen heißen. */
export const Objektlegende = () => <span class="objektlegende"><For each={Object.keys(ARTEN)}>{(o) => <span><Objektzeichen objekt={o} stumm />{ARTEN[o]!.titel}</span>}</For></span>;
