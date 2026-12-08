// Kataloge im LV wie bisher (Wunsch 07.12.2026, Bild aus dem alten Bauportal): ein Katalog als Baum – oben Gliederung (welche Gewerke
// aufgeklappt sind), Suche, Alle · Neubau · Altbau, „★ Oft geöffnet“; darunter die Gewerke mit ihrer Zahl, aufgeklappt die Positionen,
// eingerückt hinter der Pfeilspitze. Die Daten kommen aus dem Verbund aller Kataloge (Nachschlag „katalogposition“: Katalog › Bereich › Gruppe),
// Positionen erst beim Aufklappen. Was angehakt ist, übernimmt die Kopierquelle (Mengen/Preise und „← Übernehmen“ wie bisher dort).
import { For, Show, createEffect, createMemo, createSignal, on, type JSX } from 'solid-js';
import type { Werte } from '../kern/modell';
import { LEER, umschalten, type Bedingung } from '../kern/filterbedingung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Klappe } from './baukasten/baum';
import { Zeichen } from './baukasten/zeichen';
import { geld } from '../kern/werttext';
import { holen as gemerkt, merken } from './unterbau/speicher';
import { hinweis } from './unterbau/meldungen';
import { Haken, type Auswahl } from './baukasten/auswahl';
import { Filtersuche, type FilterArt } from './baukasten/filterkaesten';

export type Katalogzeile = { id: string; werte: Werte };
type Ast = { pfad: string[]; anzahl: number };
const N = 'katalogposition', SEITE = 200;
const holen = async <T,>(adresse: string): Promise<T> => { const r = await fetch(adresse, { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as T; };
const schluessel = (pfad: string[]) => pfad.join('\u001f');
/** Zwischenspeicher je Gewerk (wie bisher): einmal geladen, öffnet es danach sofort – solange die Seite offen ist, auch nach dem Wechsel der Quelle.
 *  Die am häufigsten geöffneten Gewerke eines Katalogs lädt der Baum still vorab (Wunsch 07.12.2026, „schnelles Öffnen durch Vorladen“). */
const vorrat = new Map<string, Promise<{ gesamt: number; zeilen: Katalogzeile[] }>>();
const VORLADEN = 5;

/** Die Kataloge des Verbunds (oberste Ebene der Gliederung) – für die Wahl der Quelle. */
export const [katalogAeste, setKatalogAeste] = createSignal<Ast[] | null>(null);
export const katalogeLaden = () => { if (!katalogAeste()) void holen<{ aeste: Ast[] }>(`/api/nachschlagen/${N}/gliederung`).then((r) => setKatalogAeste(r.aeste), () => setKatalogAeste([])); };
export const katalogNamen = () => [...new Set((katalogAeste() ?? []).map((a) => a.pfad[0]!))];
/** Zahl der Positionen eines Katalogs (wie bisher in der Wahl der Quelle: „45.965 Positionen“) */
export const katalogAnzahl = (k: string) => (katalogAeste() ?? []).filter((a) => a.pfad[0] === k && a.pfad.length === 2).reduce((s, a) => s + a.anzahl, 0)
  || (katalogAeste() ?? []).filter((a) => a.pfad[0] === k && a.pfad.length > 1).reduce((s, a) => s + a.anzahl, 0);

/** auswahl/klick: gewählte Positionen (Baustein Auswahl, Klick wie in der Kopierquelle); onDoppel: Doppelklick (Karte der Position);
 *  onGeladen: jede geladene Zeile (für „Übernehmen“). */
export function KatalogBaum(p: { katalog: string; auswahl: Auswahl; reihe: () => string[]; klick: (e: MouseEvent, id: string) => void; onDoppel: (z: Katalogzeile) => void;
  onGeladen: (z: Katalogzeile[]) => void; /** Preis der Position nach der Wahl der Kopierquelle (null: keiner) */ preis: (w: Werte) => number | null;
  /** Drag & Drop ins LV (wie die übrigen Quellen) */ ziehen?: (e: PointerEvent, id: string) => void }): JSX.Element {
  const merker = `bp.katalogbaum.${p.katalog}`;
  const g = gemerkt<{ auf?: string[]; oft?: Record<string, number>; bau?: string }>(merker, {});
  const [auf, setAuf] = createSignal(new Set(g.auf ?? []));
  const [oft, setOft] = createSignal<Record<string, number>>(g.oft ?? {});
  const [bau, setBau] = createSignal(g.bau ?? '');
  // wo gesucht wird (wie bisher): überall im Katalog oder nur in einem Gewerk
  const [wo, setWo] = createSignal('');
  const [suche, setSuche] = createSignal(''), [treffer, setTreffer] = createSignal<Katalogzeile[] | null>(null), [gesamt, setGesamt] = createSignal(0);
  const [inhalt, setInhalt] = createSignal<Record<string, { zeilen: Katalogzeile[]; gesamt: number } | 'laedt'>>({});
  const merke = () => merken(merker, { auf: [...auf()].slice(-40), oft: oft(), bau: bau() });
  // Gewerke dieses Katalogs (Bereich › Gruppe) mit Anzahl
  const gewerke = createMemo(() => (katalogAeste() ?? []).filter((a) => a.pfad[0] === p.katalog && a.pfad.length > 1));
  const bereiche = createMemo(() => [...new Set(gewerke().map((a) => a.pfad[1] ?? ''))]);
  const titelVon = (a: Ast) => a.pfad.slice(2).join(' › ') || a.pfad[1] || '';
  // Neubau / Altbau wie bisher: Neubau ohne reine Bestandspositionen, Altbau nur die für den Bestand
  const bedingung = (): Bedingung => (bau() === 'neubau' ? umschalten(umschalten(LEER, 'f:bau', 'Neubau'), 'f:bau', 'Neubau und Altbau')
    : bau() === 'altbau' ? umschalten(umschalten(LEER, 'f:bau', 'Altbau'), 'f:bau', 'Neubau und Altbau') : LEER);
  const anfrage = (q: Record<string, string>) => { const u = new URLSearchParams(q); if (bau()) u.set('bed', JSON.stringify(bedingung())); return `/api/nachschlagen/${N}?${u}`; };
  // erste Seite eines Gewerks aus dem Vorrat (oder einmal holen und merken)
  const ersteSeite = (a: Ast) => { const v = `${bau()}|${schluessel(a.pfad)}`;
    if (!vorrat.has(v)) vorrat.set(v, holen<{ gesamt: number; zeilen: Katalogzeile[] }>(anfrage({ pfad: JSON.stringify(a.pfad), von: '0', anzahl: String(SEITE) })).catch((x: Error) => { vorrat.delete(v); throw x; }));
    return vorrat.get(v)!; };
  const laden = async (a: Ast, von = 0) => {
    const k = schluessel(a.pfad), da = inhalt()[k];
    if (!von) setInhalt({ ...inhalt(), [k]: 'laedt' });
    try {
      const r = von ? await holen<{ gesamt: number; zeilen: Katalogzeile[] }>(anfrage({ pfad: JSON.stringify(a.pfad), von: String(von), anzahl: String(SEITE) })) : await ersteSeite(a);
      p.onGeladen(r.zeilen);
      setInhalt({ ...inhalt(), [k]: { zeilen: [...(von && da && da !== 'laedt' ? da.zeilen : []), ...r.zeilen], gesamt: r.gesamt } });
    } catch { hinweis('Die Positionen ließen sich nicht laden – keine Verbindung zum Server?', { art: 'fehler' }); setInhalt({ ...inhalt(), [k]: { zeilen: [], gesamt: 0 } }); }
  };
  const aufklappen = (a: Ast, an = !auf().has(schluessel(a.pfad))) => {
    const k = schluessel(a.pfad), n = new Set(auf());
    if (an) { n.add(k); setOft({ ...oft(), [k]: (oft()[k] ?? 0) + 1 }); if (!inhalt()[k]) void laden(a); } else n.delete(k);
    setAuf(n); merke();
  };
  // beim Start: die zuletzt aufgeklappten wieder laden; Neubau/Altbau gewechselt: alles neu
  createEffect(on([gewerke, bau], () => { setInhalt({}); for (const a of gewerke()) if (auf().has(schluessel(a.pfad))) void laden(a); if (suche()) void suchen(suche());
    // still vorladen: die am häufigsten geöffneten, eins nach dem anderen
    void (async () => { for (const a of [...gewerke()].filter((x) => oft()[schluessel(x.pfad)]).sort((x, y) => oft()[schluessel(y.pfad)]! - oft()[schluessel(x.pfad)]!).slice(0, VORLADEN)) await ersteSeite(a).catch(() => undefined); })(); }));
  const suchen = async (t: string) => {
    setSuche(t);
    if (!t.trim()) { setTreffer(null); return; }
    try {
      const ast = gewerke().find((a) => schluessel(a.pfad) === wo());
      const r = await holen<{ gesamt: number; zeilen: Katalogzeile[] }>(anfrage({ pfad: JSON.stringify(ast ? ast.pfad : [p.katalog]), suche: t, von: '0', anzahl: String(SEITE) }));
      p.onGeladen(r.zeilen); setTreffer(r.zeilen); setGesamt(r.gesamt);
    } catch { hinweis('Der Katalog ließ sich nicht durchsuchen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  // das Suchfeld: sucht kurz nach dem Tippen; die Gewerke des Katalogs sind die Vorschläge (mit der Zahl ihrer Positionen)
  const [eingabe, setEingabe] = createSignal('');
  let warte: ReturnType<typeof setTimeout> | undefined;
  const tippen = (t: string) => { setEingabe(t); clearTimeout(warte); warte = setTimeout(() => void suchen(t), t.trim() ? 300 : 0); };
  const gewerkArt = (): FilterArt => ({ key: 'gewerk', titel: 'Gewerke', werte: (k) => [k], wertTitel: (k) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); return a ? titelVon(a) : k; },
    anzahl: (k) => gewerke().find((x) => schluessel(x.pfad) === k)?.anzahl ?? 0 });
  let liste!: HTMLDivElement;
  const hin = (a: Ast) => queueMicrotask(() => liste.querySelector(`[data-ast="${CSS.escape(schluessel(a.pfad))}"]`)?.scrollIntoView({ block: 'start' }));
  const position = (z: Katalogzeile, tiefe: number) => (
    <div role="listitem" class="kb-pos" data-qid={z.id} classList={{ an: p.auswahl.hat(z.id) }} style={{ '--tiefe': tiefe }} onClick={(e) => p.klick(e, z.id)} onDblClick={() => p.onDoppel(z)} onPointerDown={(e) => p.ziehen?.(e, z.id)}>
      <Haken auswahl={p.auswahl} id={z.id} name="Position" reihe={p.reihe} />
      <span class="kb-oz">{String(z.werte.code ?? '')}</span>
      <span class="kb-text"><span>{String(z.werte.kurz ?? '')}</span><Show when={z.werte.grundtext && z.werte.grundtext !== z.werte.kurz}><small>{String(z.werte.grundtext)}</small></Show></span>
      <span class="kb-eh">{String(z.werte.einheit ?? '')}</span><span class="kb-ep">{((x) => (x == null ? '' : geld(x)))(p.preis(z.werte))}</span>
    </div>);
  return (
    <div class="katalogbaum">
      <div class="kb-kopf">
        <Auswahlliste titel="Gliederung" vorsatz="Gliederung" platzhalter={`${gewerke().length} ${gewerke().length === 1 ? 'Gewerk' : 'Gewerke'} · ${auf().size ? `${[...auf()].filter((k) => gewerke().some((a) => schluessel(a.pfad) === k)).length} aufgeklappt` : 'anhaken klappt auf'}`} wert={null}
          optionen={gewerke().map((a) => ({ wert: schluessel(a.pfad), titel: `${bereiche().length > 1 ? `${a.pfad[1]} › ` : ''}${titelVon(a)}` }))}
          onWert={(k) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); if (a) { aufklappen(a, true); hin(a); } }}
          haken={{ titel: 'aufgeklappt', an: (k) => auf().has(k), onHaken: (k, an) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); if (a) aufklappen(a, an); } }} />
      </div>
      <div class="kb-kopf">
        {/* Suchen wie in jeder Liste (Baustein Filtersuche, 08.12.2026 „wie bei den Adressen“): sucht beim Tippen, Vorschläge klappen ein Gewerk auf */}
        <Filtersuche text={eingabe()} onText={tippen} arten={[gewerkArt()]} ids={() => gewerke().map((a) => schluessel(a.pfad))} onWeiter={() => { clearTimeout(warte); void suchen(eingabe()); }}
          onNehmen={(_, k) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); if (a) { aufklappen(a, true); hin(a); } }}
          platzhalter="Suchen und filtern – z. B. Kalksandstein 17,5" name={`${p.katalog} durchsuchen`} />
        <Auswahlliste titel="Suchen in" wert={wo()} optionen={[{ wert: '', titel: 'überall' }, ...gewerke().map((a) => ({ wert: schluessel(a.pfad), titel: `nur ${titelVon(a)}` }))]}
          onWert={(w) => { setWo(w); if (suche()) void suchen(suche()); }} />
        <div class="auswahl segment klein" role="radiogroup" aria-label="Neubau oder Altbau">
          <For each={[['', 'Alle'], ['neubau', 'Neubau'], ['altbau', 'Altbau']] as const}>{([w, t]) =>
            <button type="button" role="radio" aria-checked={bau() === w} classList={{ aktiv: bau() === w }} onClick={() => { setBau(w); merke(); }}>{t}</button>}</For>
        </div>
      </div>
      <Show when={auf().size}>
        <div class="kb-oft"><button type="button" class="knopf klein still" onClick={() => { setAuf(new Set<string>()); merke(); }}>⊟ Alles einklappen</button></div>
      </Show>
      <div class="kb-liste" role="list" aria-label={`Katalog ${p.katalog}`} ref={liste}>
        {/* Tabellenkopf wie bisher */}
        <div class="kb-pos kb-spalten" aria-hidden="true" style={{ '--tiefe': treffer() ? 0 : 1 }}><span /><span>OZ</span><span>Kurztext</span><span>EH</span><span class="kb-ep">EP</span></div>
        <Show when={treffer()} fallback={
          <For each={bereiche()}>{(b) => <>
            <Show when={bereiche().length > 1}><div class="kb-bereich">{b}</div></Show>
            <For each={gewerke().filter((a) => (a.pfad[1] ?? '') === b)}>{(a) => { const k = schluessel(a.pfad), offen = () => auf().has(k), i = () => inhalt()[k];
              return <>
                <div role="listitem" class="kb-gewerk" classList={{ offen: offen() }} data-ast={k} onClick={() => aufklappen(a)}>
                  <Klappe zu={!offen()} onKlick={(e) => { e.stopPropagation(); aufklappen(a); }} /><Zeichen name="gliederung" groesse={14} />
                  <span class="kb-text"><b>{titelVon(a)}</b></span><span class="kb-zahl">{a.anzahl}</span>
                </div>
                <Show when={offen()}>
                  <Show when={i() !== 'laedt' && i()} fallback={<div class="kb-pos still-text" style={{ '--tiefe': 1 }}>lädt …</div>}>{(x) => <>
                    <For each={(x() as { zeilen: Katalogzeile[] }).zeilen}>{(z) => position(z, 1)}</For>
                    <Show when={(x() as { gesamt: number }).gesamt > (x() as { zeilen: Katalogzeile[] }).zeilen.length}>
                      <button type="button" class="knopf klein still kb-mehr" onClick={() => void laden(a, (x() as { zeilen: Katalogzeile[] }).zeilen.length)}>
                        weitere {(x() as { gesamt: number }).gesamt - (x() as { zeilen: Katalogzeile[] }).zeilen.length} laden …</button></Show>
                  </>}</Show>
                </Show>
              </>; }}</For>
          </>}</For>}>
          {(t) => <>
            <For each={t()}>{(z) => position(z, 0)}</For>
            <Show when={!t().length}><p class="still-text">Nichts gefunden.</p></Show>
            <Show when={gesamt() > t().length}><p class="still-text klein-text">{t().length} von {gesamt()} Treffern – genauer suchen grenzt ein.</p></Show>
          </>}
        </Show>
      </div>
    </div>
  );
}
