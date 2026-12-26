// Das gewählte Projekt (eine Auswahl oben, gilt in allen Apps) und die gewählte Version je Projekt und Bereich.
// Beides merkt sich das Gerät.
import { createSignal } from 'solid-js';
import { holen, merken } from './unterbau/speicher';
import { sicht } from './unterbau/abgleich';
import { kuerzel } from '../module/projekte/projektordner';
import { projektTitel } from '../kern/werttext';

const [projektIdRoh, setProjektIdRoh] = createSignal<string | null>(holen('bp_projekt', null));
export const projektId = projektIdRoh;
export function setProjektId(id: string | null): void { setProjektIdRoh(id); merken('bp_projekt', id); }
/** Das oben gewählte Projekt – nur, wenn es das (noch) gibt. */
/** „A528 Neubau Müller“ eines Projekts (sonst „Projekt“) – einmal hier (Prüfung 07.12.2026). */
/** Bundesland der Baustelle (z. B. „NW“) – leer, solange der Server es nicht gefunden hat; dann gelten bundesweite Feiertage. */
export const bundeslandVon = (id: string): string => String(sicht.projekt?.[id]?.werte.bundesland ?? '');
export const projektName = (id: string): string => projektTitel(sicht.projekt?.[id]?.werte) || 'Projekt';
export const gewaehltesProjekt = () => { const id = projektId(); const z = id ? sicht.projekt?.[id] : undefined; return z && !z.geloescht ? z : undefined; };

// gewählte Version je Projekt und Bereich: unterbau/versionswahl.ts (auch die Bausteine brauchen sie)
export { gewaehlteVersion, geltendeVersion, gueltigeVersion, waehleVersion } from './unterbau/versionswahl';

/** Name der Bauherr:in eines Projekts (Kontakt aus den Projektdaten). */
export const bauherrVon = (w: Record<string, unknown> | undefined, kontakte: Record<string, { werte: Record<string, unknown> }> | undefined): string =>
  (w?.bauherrschaft ? String(kontakte?.[String(w.bauherrschaft)]?.werte.name ?? '') : '');

/** Hat das Projekt (wohl) einen Ordner auf dem Dateiserver? Eingetragen – oder wie bisher an der Projektnummer zu erkennen („A999 …“);
 *  ob es ihn wirklich gibt, sagt der Server beim Öffnen. */
/** Ohne Projektordner gibt es nichts daraus zu wählen – gesagt wird, wie das Projekt einen bekommt (statt den Knopf zu verstecken). */
export const OHNE_ORDNER = 'Dieses Projekt hat noch keinen Projektordner: Er wird über die Projektnummer gefunden (Ordner, der z. B. mit „A497“ beginnt) oder in Verwaltung → Ablage & Server → Projektordner zugeordnet – oder in Pläne & Dateien über „Projektordner anlegen …“ nach der Projektvorlage angelegt.';
export const mitProjektordner = (id: string): boolean => {
  const w = sicht.projekt?.[id]?.werte;
  return !!String(w?.ordner ?? '').trim() || !!kuerzel(String(w?.nummer ?? ''));
};
