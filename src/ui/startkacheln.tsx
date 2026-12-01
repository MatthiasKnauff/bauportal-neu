// Widgets der Startseite zum oben gewählten Projekt (wie bisher): „Bauzeitenplan“ – die nächsten drei Wochen als Balken, rot im
// Verzug, grün fertig – und „Bautagebuch“ – der letzte Tagesbericht. Ein Klick öffnet die App. Gelesen wird im Gerät.
import { For, Show, createMemo, type JSX } from 'solid-js';
import { isoAus, tagAus } from '../module/bauzeitenplan/kalender';
import { sicht, lebende } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { datumKurz as kurz, datumText, heuteIso } from '../kern/datum';

const projektName = (id: string) => { const w = sicht.projekt?.[id]?.werte; return [w?.nummer, w?.name].filter(Boolean).join(' · '); };
const WOCHEN = 3;

/** Bauzeitenplan des Projekts: was in den nächsten drei Wochen läuft (ab Montag dieser Woche), je Leistung ein Balken, Strich = heute. */
export function BauzeitWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const plan = createMemo(() => {
    if (!darf('vorgang', 'lesen')) return null;
    const v = aktuelleVersion(p.projekt);
    if (!v) return null;
    const heute = heuteIso(), t = tagAus(heute), von = t - ((new Date(`${heute}T12:00`).getDay() + 6) % 7), bis = von + WOCHEN * 7 - 1;
    const pos = (iso: string) => Math.max(0, Math.min(100, ((tagAus(iso) - von) / (WOCHEN * 7)) * 100));
    const zeilen = planDerVersion(v.id).zeilen.filter((z) => !z.termin.gruppe && tagAus(z.termin.ende) >= von && tagAus(z.termin.anfang) <= bis)
      .sort((a, b) => (a.termin.anfang < b.termin.anfang ? -1 : 1));
    return { version: String(v.werte.name ?? ''), von: isoAus(von), bis: isoAus(bis), heute: pos(heute) + 100 / (WOCHEN * 7) / 2,
      zeilen: zeilen.slice(0, 12).map((z) => ({ name: z.name, a: pos(z.termin.anfang), b: Math.min(100, pos(z.termin.ende) + 100 / (WOCHEN * 7)), ms: z.termin.f <= z.termin.s,
        art: z.fortschritt >= 100 ? 'fertig' : z.termin.ende < heute ? 'verzug' : '', titel: `${z.name} · ${datumText(z.termin.anfang)}–${datumText(z.termin.ende)} · ${Math.round(z.fortschritt)} %` })), mehr: Math.max(0, zeilen.length - 12) };
  });
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('bauzeitenplan')} title="Bauzeitenplan öffnen">
      <Show when={plan()} fallback={<span class="still-text">Für dieses Projekt gibt es noch keinen Bauzeitenplan – mit dem Assistenten in einer Minute angelegt.</span>}>{(pl) => (
        <>
          <span class="still-text klein-text">{kurz(pl().von)} – {kurz(pl().bis)} · <i class="bz-l verzug" /> im Verzug <i class="bz-l fertig" /> fertig</span>
          <For each={pl().zeilen} fallback={<span class="still-text">In diesen drei Wochen ist nichts geplant.</span>}>{(z) => (
            <span class="bz-z" title={z.titel}><span class="bz-n">{z.name}</span><span class="bz-b"><i classList={{ [z.art]: !!z.art, ms: z.ms }} style={{ left: `${z.a}%`, ...(z.ms ? {} : { width: `${Math.max(1.5, z.b - z.a)}%` }) }} /><u style={{ left: `${pl().heute}%` }} /></span></span>)}</For>
          <Show when={pl().mehr}><span class="still-text klein-text">… und {pl().mehr} weitere</span></Show>
        </>)}</Show>
    </button>
  );
}

/** Bautagebuch des Projekts: wie viele Berichte, der letzte – und ob heute noch einer fehlt. */
export function TagebuchWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const berichte = createMemo(() => lebende('tagesbericht').filter((b) => b.werte.projekt === p.projekt).sort((a, b) => (String(a.werte.datum) < String(b.werte.datum) ? 1 : -1)));
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('bautagebuch')} title="Bautagebuch öffnen">
      <span class="still-text">{berichte().length ? `${berichte().length === 1 ? '1 Bericht' : `${berichte().length} Berichte`} · zuletzt Nr. ${berichte()[0]!.werte.nummer ?? ''} vom ${kurz(String(berichte()[0]!.werte.datum ?? ''))}` : 'Noch keine Tagesberichte.'}</span>
      <Show when={berichte()[0] && String(berichte()[0]!.werte.datum) < heuteIso()}><span class="pk-hinweis">Heute noch kein Bericht</span></Show>
    </button>
  );
}
export { projektName };
