// Puls (wie bisher, Kopfleiste): jede Minute, in der jemand aktiv im Bauportal arbeitet (Fenster sichtbar, Eingabe in der letzten Minute),
// meldet die Oberfläche App, Ansicht und Projekt – daraus macht „Zeiten“ Vorschläge für die eigenen Projektzeiten. Nur die Person selbst
// sieht sie; ohne Verbindung fällt die Minute aus (kein Nachholen).
import { rufOhneUhr } from './api';

let letzteEingabe = 0, uhr: ReturnType<typeof setInterval> | undefined;
/** Einmal nach dem Anmelden starten; wo: was gerade offen ist. */
export function pulsStarten(wo: () => { app: string; ansicht: string; projekt: string }): () => void {
  const merken = () => { letzteEingabe = Date.now(); };
  for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, merken, { passive: true, capture: true });
  uhr = setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - letzteEingabe > 65_000) return;
    const w = wo(); if (!w.app) return;
    void rufOhneUhr('/api/zeiten/puls', w).catch(() => undefined);
  }, 60_000);
  return () => { clearInterval(uhr); for (const e of ['pointerdown', 'keydown', 'wheel']) removeEventListener(e, merken, { capture: true }); };
}
