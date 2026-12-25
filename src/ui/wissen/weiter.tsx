// Vom Ergebnis des Assistenten in die Apps, die mit denselben Zeilen weiterrechnen – ein Kasten für Bestand und Neubau.
import { For, Show } from 'solid-js';
import { appOeffnen } from '../sprung';
import { appErlaubt, zustand } from '../unterbau/api';

/** Wohin es vom Ergebnis aus weitergeht – jede App liest das Gebäudemodell selbst. */
const APPS = [{ id: 'baukosten', titel: 'Kosten' }, { id: 'waermeschutz', titel: 'Wärmeschutz' }, { id: 'ava', titel: 'Ausschreibung' }, { id: 'bauzeitenplan', titel: 'Termine' }];
/** Vom Ergebnis in die Apps, die mit denselben Zeilen weiterrechnen. Der Vergleich gehört zum Bestand – im Neubau ist alles neu. */
export const WeiterDamit = (p: { vergleich?: boolean }) => <section class="gw-kasten"><h4>Weiter damit <span class="still-text klein-text">dieselben Bauteile, dieselben Leistungen</span></h4>
  <div class="reihe as-knoepfe"><For each={APPS.filter((a) => appErlaubt(a.id) && zustand()?.module.some((m) => m.id === a.id))}>{(a) => <button type="button" class="knopf" onClick={() => appOeffnen(a.id)}>{a.titel}</button>}</For>
    <Show when={p.vergleich}><button type="button" class="knopf" onClick={() => appOeffnen('gebaeudemodell', 'vergleich')}>Vergleich: heute und geplant</button></Show></div></section>;
