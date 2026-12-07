// Stellschraube „neuAnlegen“ eines Verweis-Felds (Wunsch 07.12.2026): Was in der Auswahl nicht gefunden wird, legt „＋ … anlegen“ nicht mehr
// gleich an, sondern öffnet das Fenster zum Anlegen (Baustein NeuFenster, mit dem Getippten vorbelegt) – mit der Prüfung, ob es den Eintrag
// schon gibt; „Nehmen“ wählt dann den vorhandenen. Ein Fenster für alle Felder; gezeigt von NeuImFensterZeigen (detailkarte.tsx).
import { createSignal } from 'solid-js';
import type { Werte } from '../../kern/modell';

export interface NeuAuftrag { objekt: string; start: Werte; onId: (id: string) => void }
export const [neuAuftrag, setNeuAuftrag] = createSignal<NeuAuftrag | null>(null);
