// Preis einer Katalogposition nach der Wahl (wie bisher „Preise aus den Baudaten“): Katalog tief · mittel · hoch (heute, Region, eigener Lohn)
// oder die eigenen Preise aus Vergaben. Ein Baustein für die Kopierquelle und die Schätzpreise gezogener Positionen (18.12.2026).
import { createMemo, createRoot } from 'solid-js';
import type { Werte } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { erfahrungspreise, preisNachWahl, type Erfahrung, type Preisart } from '../module/kataloge/erfahrung';
import { lebende, sicht } from './unterbau/abgleich';
import { katalogPreis, reihe as indexReihe } from './umrechnung';

const vorrat = createRoot(() => {
  const quellen = createMemo(() => ({ positionen: lebende('lv_position'), angebote: lebende('angebot'), preise: lebende('angebot_preis'), lvs: sicht.lv ?? {}, hand: lebende('erfahrungspreis') }));
  const je = createMemo(() => { void quellen(); return new Map<string, Erfahrung[]>(); });   // je Nr. einmal gerechnet, bis sich die Quellen ändern
  return { quellen, je };
});

/** Eigene Preise zu einer Katalogposition (Aufträge, Angebote, von Hand notierte; dazu ähnliche Positionen ohne Nr.), neueste zuerst. */
export function eigenePreise(w: Werte): Erfahrung[] {
  const code = String(w.kennung ?? w.code ?? '').trim(), m = vorrat.je(); if (!code) return [];
  if (!m.has(code)) m.set(code, erfahrungspreise(vorrat.quellen(), heuteIso(), () => katalogPreis(w), code, { kurz: String(w.kurz ?? ''), einheit: String(w.einheit ?? '') }, indexReihe()).get(code) ?? []);
  return m.get(code)!;
}

/** Preis einer Katalogposition nach der Wahl – heute (Baupreisindex, Region, eigener Lohn); eigene Preise, wie sie notiert oder vergeben wurden. */
export const katalogEpNach = (art: Preisart, w: Werte): number | null => preisNachWahl(art, { von: katalogPreis(w, 'ep_von'), mittel: katalogPreis(w), bis: katalogPreis(w, 'ep_bis') },
  art.startsWith('eigen') ? eigenePreise(w) : []);
