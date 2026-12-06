// Baustein „Leere Seite“ (wie im bisherigen Bauportal): gibt es für das Projekt noch nichts, steht in der Mitte ein großer Titel,
// ein Satz, was hierher gehört, und – wer darf – der Knopf zum Anlegen. Eine Gestalt für alle Apps (Stil .leer-seite).
// Stellschrauben: titel, darunter beliebiger Inhalt (Satz, Knöpfe), mitte – die Seite füllt die Mitte (sonst nur der Kasten).
import type { JSX } from 'solid-js';

export function LeereSeite(p: { titel: JSX.Element; mitte?: boolean; children?: JSX.Element }): JSX.Element {
  return <div class="leer-seite" classList={{ mitte: !!p.mitte }}><h2>{p.titel}</h2>{p.children}</div>;
}
