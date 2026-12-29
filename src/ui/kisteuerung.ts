// KI-Gespräch: was die Oberfläche dafür mitgibt – wo man gerade ist und wie man irgendwohin kommt. Die App (App.tsx) sagt es einmal.
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import type { Seite } from './suche';

export interface Steuerung {
  seiten: () => Seite[]; onSeite: (s: Seite) => void;
  /** die offene App und Seite, der offene Eintrag; jeProjekt: Die Seite zeigt nur das gewählte Projekt */
  ort: () => { app: string; seite: string; titel: string; jeProjekt: boolean; eintrag: { objekt: string; id: string } | null };
  /** was ein neuer Eintrag ab Werk mitbekommt (Stellschraube neuVorgabe der Ansichten) */
  vorgabe: (objekt: string, vorhandene: Zeile[], schon: Werte) => Werte;
  /** in der Karte nur anzusehen (Stellschraube kartenGesperrt), z. B. die To-do einer anderen Person */
  nurAnsehen: (objekt: string, z: Zeile) => boolean;
}
let gesetzt: Steuerung | undefined;
export const steuerungSetzen = (s: Steuerung): void => { gesetzt = s; };
export const steuerung = (): Steuerung => gesetzt!;
