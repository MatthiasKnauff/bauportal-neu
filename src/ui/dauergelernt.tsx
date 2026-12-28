// Leistungskatalog: was die Pläne des Büros über die Dauer einer Leistung sagen (module/bauzeitenplan/lernen.ts) – in der Karte der
// Leistung, nur zum Übernehmen (nie automatisch), mit „Nicht mehr vorschlagen“. Gezählt wird je Projekt die gültige Version des Plans.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText } from '../kern/werttext';
import { dauerGelernt, richtdauerVorschlag, vorgaengerGelernt, vorgaengerVorschlag } from '../module/bauzeitenplan/lernen';
import { ausfuehren, lebende } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { geltendeVersion } from './unterbau/versionswahl';
import { sollLesen } from '../module/bauzeitenplan/soll';

/** Je Katalog-Leistung die gelernten Verhältnisse. */
/** Plan einer Leistung: die gültige Version ihres Projekts – sonst zählt sie nicht. */
const gueltigerPlan = () => {
  const gilt = new Map<string, string | undefined>();
  const version = (projekt: string) => (gilt.has(projekt) ? gilt.get(projekt) : gilt.set(projekt, geltendeVersion(projekt, 'bauzeitenplan')?.id).get(projekt));
  return (v: { werte: Record<string, unknown> }) => { const p = String(v.werte.projekt ?? ''); return p && v.werte.version === version(p) ? String(v.werte.version) : null; };
};
/** Dauer einer Leistung im gültigen Soll ihrer Version (nur Soll-Stände, die die Dauer kennen). */
const sollDauer = () => {
  const je = new Map<string, number>();
  for (const s of lebende('soll')) if (s.werte.gilt === true) for (const z of sollLesen(s.werte.stand)) if (z.dauer) je.set(z.id, z.dauer);
  return (v: { id: string }) => je.get(v.id) ?? null;
};
const gelerntAlle = () => dauerGelernt(lebende('vorgang'), gueltigerPlan(), sollDauer());

export function DauerGelernt(p: { vorlage: Zeile }): JSX.Element {
  const gelernt = createMemo(gelerntAlle);   // einmal je Karte, nicht je Zugriff
  const id = () => String(p.vorlage.werte.kennung || '') || `eigen:${String(p.vorlage.werte.name)}`;
  const v = () => (p.vorlage.werte.nicht_lernen === true ? null : richtdauerVorschlag(Number(p.vorlage.werte.dauer) || 0, gelernt().get(id()), String(p.vorlage.werte.gelernt_aus ?? '')));
  const pct = () => Math.round((v()!.faktor - 1) * 100);
  const schreiben = () => darf('leistungsvorlage', 'schreiben');
  return (
    <Show when={v()}>
      <div class="hinweis-kasten">
        <b>Aus den Plänen gelernt:</b> in {v()!.plaene} Plänen im Mittel {Math.abs(pct())} % {pct() > 0 ? 'länger' : 'kürzer'} als vorgeschlagen
        – Richtdauer {mengeText(p.vorlage.werte.dauer)} → <b>{mengeText(v()!.dauer)} AT</b>.
        <Show when={schreiben()}><div class="knopfreihe">
          <button type="button" class="knopf klein haupt" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { dauer: v()!.dauer, gelernt_aus: [String(p.vorlage.werte.gelernt_aus ?? '').trim(), ...v()!.aus].filter(Boolean).join(' ') } }, 'Richtdauer aus den Plänen')}>Übernehmen</button>
          <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { nicht_lernen: true } }, 'Nicht mehr vorschlagen')}>Nicht mehr vorschlagen</button>
        </div></Show>
      </div>
    </Show>
  );
}

/** Vorgänger, die das Büro in mehreren Plänen von Hand dazugehängt hat (wie bisher) – je Vorschlag „Übernehmen“ (kommt in „folgt auf“)
 *  oder „Nicht mehr vorschlagen“. */
export function VorgaengerGelernt(p: { vorlage: Zeile }): JSX.Element {
  const gelernt = createMemo(() => vorgaengerGelernt(lebende('vorgang'), lebende('verknuepfung'), gueltigerPlan()));
  const id = () => String(p.vorlage.werte.kennung || '');
  const liste = () => (id() ? vorgaengerVorschlag(String(p.vorlage.werte.vorgaenger ?? ''), String(p.vorlage.werte.nicht_lernen_vor ?? ''), gelernt().get(id())) : []);
  const name = (k: string) => String(lebende('leistungsvorlage').find((x) => x.werte.kennung === k)?.werte.name ?? k);
  const dazu = (feld: string, k: string) => [String(p.vorlage.werte[feld] ?? '').trim(), k].filter(Boolean).join(' ');
  const schreiben = () => darf('leistungsvorlage', 'schreiben');
  return (
    <Show when={liste().length}>
      <div class="hinweis-kasten">
        <b>Aus den Plänen gelernt:</b> von Hand dazugehängt
        <For each={liste()}>{(x) => <div class="knopfreihe">
          <span>nach „{name(x.id)}“ – in {x.plaene} Plänen</span>
          <Show when={schreiben()}>
            <button type="button" class="knopf klein haupt" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { vorgaenger: dazu('vorgaenger', x.id) } }, `„${String(p.vorlage.werte.name ?? '')}“ folgt auf „${name(x.id)}“`)}>Übernehmen</button>
            <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: p.vorlage.id, werte: { nicht_lernen_vor: dazu('nicht_lernen_vor', x.id) } }, 'Nicht mehr vorschlagen')}>Nicht mehr vorschlagen</button>
          </Show>
        </div>}</For>
      </div>
    </Show>
  );
}
