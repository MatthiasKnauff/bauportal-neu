// Papierkorb: was der Server je Schritt liefert (server/papierkorb.ts) und die Seite zeigt (ui/papierkorb.tsx).
export interface PapierkorbEintrag { objekt: string; id: string; name: string; projekt: string | null }
/** Ein Schritt: gleiche Person, gleicher Zeitpunkt – was zusammen gelöscht wurde (zuerst das Ganze, dann was daran hing). */
export interface PapierkorbSchritt { zeit: string; wer: string; eintraege: PapierkorbEintrag[] }
