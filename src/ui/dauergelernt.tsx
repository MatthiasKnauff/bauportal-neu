// Leistungskatalog: was die Pläne des Büros über die Dauer einer Leistung sagen (module/bauzeitenplan/lernen.ts) – in der Karte der
// Leistung, nur zum Übernehmen (nie automatisch), mit „Nicht mehr vorschlagen“. Gezählt wird je Projekt die gültige Version des Plans.
import { Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { dauerGelernt, richtdauerVorschlag } from '../module/bauzeitenplan/lernen';
import { ausfuehren, lebende } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { geltendeVersion } from './unterbau/versionswahl';

/** Je Katalog-Leistung die gelernten Verhältnisse. */
const gelerntAlle = () => {
  const gilt = new Map<string, string | undefined>();
  const version = (projekt: string) => (gilt.has(projekt) ? gilt.get(projekt) : gilt.set(projekt, geltendeVersion(projekt, 'bauzeitenplan')?.id).get(projekt));
  return dauerGelernt(lebende('vorgang'), (v) => { const p = String(v.werte.projekt ?? ''); return p && v.werte.version === version(p) ? String(v.werte.version) : null; });
};

export function DauerGelernt(p: { vorlage: Zeile }): JSX.Element {
  const gelernt = createMemo(gelerntAlle);   // einmal je Karte, nicht je Zugriff
  const id = () => String(p.vorlage.werte.kennung || '') || `eigen:${String(p.vorlage.werte.name)}`;
  const v = () => (p.vorlage.werte.nicht_lernen === true ? null : richtdauerVorschlag(Number(p.vorlage.werte.dauer) || 0, gelernt().get(id())));
  const pct = () => Math.round((v()!.faktor - 1) * 100);
  const schreiben = () => darf('leistungsvorlage', 'schreiben');
  return (
    <Show when={v()}>
      <div class="hinweis-kasten">
        <b>Aus den Plänen gelernt:</b> in {v()!.plaene} Plänen im Mittel {Math.abs(pct())} % {pct() > 0 ? 'länger' : 'kürzer'} als vorgeschlagen
        – Richtdauer {String(p.vorlage.werte.dauer ?? '')} → <b>{v()!.dauer} AT</b>.
        <Show when={schreiben()}><div class="knopfreihe">
          <button type="button" class="knopf klein haupt" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { dauer: v()!.dauer } }, 'Richtdauer aus den Plänen')}>Übernehmen</button>
          <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { nicht_lernen: true } }, 'Nicht mehr vorschlagen')}>Nicht mehr vorschlagen</button>
        </div></Show>
      </div>
    </Show>
  );
}
