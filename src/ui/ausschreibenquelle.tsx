// ausschreiben.de als Quelle in der Kopierquelle (Entscheidung 18.12.2026 „Suche + Baum im Bauportal“): oben die Suche, ohne Suche die
// Hersteller-Kataloge A–Z; aufgeklappt ihr Baum (Ordner und Positionen). Positionen anhaken und „← Übernehmen“ oder ins LV ziehen –
// den Text holt der Server erst dann (server/ausschreiben.ts), den Schätzpreis das LV (Positionen aus dem Netz ohne Preis).
// Zeilen wie im Katalogbaum (dieselben Klassen), Auswahl über den Baustein Auswahl der Kopierquelle.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Werte } from '../kern/modell';
import type { AdeKnoten, AdeTreffer } from '../module/ava/ausschreiben';
import { Klappe, Ordner } from './baukasten/baum';
import { Haken, type Auswahl } from './baukasten/auswahl';
import { Filtersuche } from './baukasten/filterkaesten';
import { ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

export const ADE_PREFIX = 'ade:';
export type AdeZeile = { id: string; werte: Werte };
const zeile = (guid: string, titel: string, katalog: string, hersteller: string): AdeZeile => ({ id: ADE_PREFIX + guid, werte: { kurz: titel, guid, ade_katalog: katalog, hersteller } });

let kataloge: Promise<{ key: string; titel: string }[]> | null = null;
const baeume = new Map<string, Promise<AdeKnoten[]>>();

export function AusschreibenBaum(p: { auswahl: Auswahl; reihe: () => string[]; klick: (e: MouseEvent, id: string) => void; ziehen: (e: PointerEvent, id: string) => void;
  onGeladen: (z: AdeZeile[]) => void; vorn?: JSX.Element; aktionen?: JSX.Element }): JSX.Element {
  const [liste, setListe] = createSignal<{ key: string; titel: string }[] | null>(null);
  const [auf, setAuf] = createSignal(new Set<string>());
  const [inhalt, setInhalt] = createSignal<Record<string, AdeKnoten[] | 'laedt'>>({});
  const [treffer, setTreffer] = createSignal<{ treffer: AdeTreffer[]; gesamt: number } | null>(null);
  const [eingabe, setEingabe] = createSignal('');
  (kataloge ??= ruf<{ kataloge: { key: string; titel: string }[] }>('/api/netz/ausschreiben/kataloge').then((r) => r.kataloge)).then(setListe, (f: unknown) => { kataloge = null; fehlerMelden(f); setListe([]); });
  const klappen = (k: string) => { const s = new Set(auf()); if (s.has(k)) { s.delete(k); setAuf(s); return; } s.add(k); setAuf(s); };
  const katalogAuf = (k: { key: string; titel: string }) => {
    klappen(k.key); if (inhalt()[k.key]) return;
    setInhalt({ ...inhalt(), [k.key]: 'laedt' });
    if (!baeume.has(k.key)) baeume.set(k.key, ruf<{ baum: AdeKnoten[] }>(`/api/netz/ausschreiben/baum/${encodeURIComponent(k.key)}`).then((r) => r.baum));
    baeume.get(k.key)!.then((b) => { setInhalt({ ...inhalt(), [k.key]: b }); const alle: AdeZeile[] = [];
      const sammeln = (l: AdeKnoten[]) => l.forEach((x) => (x.ordner ? sammeln(x.kinder ?? []) : alle.push(zeile(x.id, x.titel, k.key, k.titel)))); sammeln(b); p.onGeladen(alle); },
    (f: unknown) => { baeume.delete(k.key); const n = { ...inhalt() }; delete n[k.key]; setInhalt(n); fehlerMelden(f); });
  };
  let warte: ReturnType<typeof setTimeout> | undefined;
  const suchen = async (t: string) => {
    if (t.trim().length < 3) { setTreffer(null); return; }
    try { const r = await ruf<{ treffer: AdeTreffer[]; gesamt: number }>(`/api/netz/ausschreiben/suche?text=${encodeURIComponent(t.trim())}`);
      p.onGeladen(r.treffer.map((x) => zeile(x.id, x.titel, x.katalog, x.katalogName))); setTreffer(r); } catch (f) { fehlerMelden(f); }
  };
  const tippen = (t: string) => { setEingabe(t); clearTimeout(warte); warte = setTimeout(() => void suchen(t), 400); };
  const position = (z: AdeZeile, tiefe: number, unter?: string) => (
    <div role="listitem" class="kb-pos" data-qid={z.id} classList={{ an: p.auswahl.hat(z.id) }} style={{ '--tiefe': tiefe }} onClick={(e) => p.klick(e, z.id)} onPointerDown={(e) => p.ziehen(e, z.id)}>
      <Haken auswahl={p.auswahl} id={z.id} name="Position" reihe={p.reihe} />
      <span class="kb-text"><span>{String(z.werte.kurz ?? '')}</span><Show when={unter}><small class="still-text">{unter}</small></Show></span>
    </div>);
  const knoten = (l: AdeKnoten[], tiefe: number, k: { key: string; titel: string }): JSX.Element => <For each={l}>{(x) => x.ordner ? (() => { const s = `${k.key}/${x.id}`;
    return <><div role="listitem" class="kb-gewerk ade-ordner" style={{ 'padding-left': `calc(${tiefe * 32 + 1} * var(--px))` }} onClick={() => klappen(s)}>
      <Klappe zu={!auf().has(s)} onKlick={(e) => { e.stopPropagation(); klappen(s); }} /><Ordner offen={auf().has(s)} /><span class="kb-text">{x.titel}</span></div>
      <Show when={auf().has(s)}>{knoten(x.kinder ?? [], tiefe + 1, k)}</Show></>; })() : position(zeile(x.id, x.titel, k.key, k.titel), tiefe)}</For>;
  return (
    <div class="katalogbaum">
      <div class="kb-kopf">
        {p.vorn}
        {p.aktionen}
        <Filtersuche text={eingabe()} onText={tippen} arten={[]} ids={() => []} onWeiter={() => void suchen(eingabe())} onNehmen={() => {}} platzhalter="ausschreiben.de durchsuchen – z. B. Innenputz Kalk" name="ausschreiben.de durchsuchen" flach />
      </div>
      <div class="kb-liste" role="list" aria-label="ausschreiben.de">
        <Show when={treffer()} fallback={
          <Show when={liste()} fallback={<p class="still-text">Die Kataloge von ausschreiben.de werden geladen …</p>}>
            <For each={liste()!}>{(k) => <>
              <div role="listitem" class="kb-gewerk" classList={{ offen: auf().has(k.key) }} onClick={() => katalogAuf(k)}>
                <Klappe zu={!auf().has(k.key)} onKlick={(e) => { e.stopPropagation(); katalogAuf(k); }} /><span class="kb-text"><b>{k.titel}</b></span></div>
              <Show when={auf().has(k.key)}>
                <Show when={inhalt()[k.key] !== 'laedt' && inhalt()[k.key]} fallback={<div class="kb-pos still-text" style={{ '--tiefe': 1 }}>lädt …</div>}>{(b) => knoten(b() as AdeKnoten[], 1, k)}</Show>
              </Show>
            </>}</For>
          </Show>}>
          {(t) => <>
            <For each={t().treffer}>{(x) => position(zeile(x.id, x.titel, x.katalog, x.katalogName), 0, x.katalogName)}</For>
            <Show when={!t().treffer.length}><p class="still-text">Nichts gefunden.</p></Show>
            <Show when={t().gesamt > t().treffer.length}><p class="still-text klein-text">{t().treffer.length} von {t().gesamt} Treffern – genauer suchen grenzt ein.</p></Show>
          </>}
        </Show>
      </div>
    </div>
  );
}
