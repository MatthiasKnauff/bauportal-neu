// Baustein „Alle Dateien laden“: die Dateiliste eines Ordners (Projektordner, Mein Ordner, Akte) wie bisher – sofort aus der
// gespeicherten Liste mit „Stand“; „Neu einlesen“ liest den Ordner jetzt, die Liste bleibt so lange stehen. Für „Alle Dateien“ und „Pläne“.
import { createSignal } from 'solid-js';
import { ruf } from './unterbau/api';

export interface Gelistet { pfad: string; groesse: number; geaendert: string }

export function alleDateienLaden<T extends { dateien: Gelistet[]; abgeschnitten: boolean; stand?: string }>(ort: () => string | undefined) {
  const [daten, setDaten] = createSignal<T | null>(null), [stoerung, setStoerung] = createSignal(''), [liest, setLiest] = createSignal(false);
  const laden = async (neu = false) => {
    const id = ort(); if (!id) return;
    if (!neu) setDaten(null); setStoerung(''); setLiest(true);
    try { const d = await ruf<T>(`/api/ablage/alle?projekt=${id}${neu ? '&neu=1' : ''}`); setDaten(() => d); } catch (e) { setStoerung((e as Error).message); } finally { setLiest(false); }
  };
  const standText = () => (liest() && daten() ? ' · wird neu eingelesen …' : daten()?.stand ? ` · Stand ${new Date(daten()!.stand!).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '');
  return { daten, stoerung, liest, laden, standText };
}
