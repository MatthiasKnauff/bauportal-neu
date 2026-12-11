// Baustein „Loslösen“: der Knopf oben rechts in einem Fenster (Dialog, bewegliches Fenster) – macht es zu einem freien Fenster außerhalb
// des Browsers (unterbau/ausserhalb), das sich auf jeden Bildschirm schieben lässt. Schließen holt es zurück. Ein Baustein für alle Fenster
// (Wunsch 11.12.2026: „im Grundsoftware-Modul, nicht bei jedem einzeln“).
import { createContext, useContext, type JSX } from 'solid-js';
import { hinausMoeglich } from '../unterbau/ausserhalb';

/** Für Fenster ohne eigenen Kopf (abgedockte Details): der Kopf darin holt sich das Loslösen seines Fensters hier. */
export const FensterHinaus = createContext<(() => void) | undefined>();

export function HinausKnopf(p: { hinaus: () => void }): JSX.Element {
  return <button type="button" class="kreuz hinaus-knopf" aria-label="Loslösen – als freies Fenster" title="Loslösen – als freies Fenster außerhalb des Browsers (z. B. auf den zweiten Bildschirm schieben); Schließen holt es zurück"
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (hinausMoeglich()) p.hinaus(); }}>⧉</button>;
}
/** Der Knopf des Fensters, in dem diese Stelle steht – nichts, wenn es keines ist oder es sich nicht lösen lässt. */
export function HinausKnopfDesFensters(): JSX.Element {
  const hinaus = useContext(FensterHinaus);
  return hinaus ? <HinausKnopf hinaus={hinaus} /> : null;
}
