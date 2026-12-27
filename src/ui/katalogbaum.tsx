// Kataloge im LV wie bisher (Wunsch 07.12.2026, Bild aus dem alten Bauportal): ein Katalog als Baum – oben Gliederung (welche Gewerke
// aufgeklappt sind), Suche, Alle · Neubau · Altbau, „★ Oft geöffnet“; darunter die Gewerke mit ihrer Zahl, aufgeklappt die Positionen,
// eingerückt hinter der Pfeilspitze. Die Daten kommen aus dem Verbund aller Kataloge (Nachschlag „katalogposition“: Katalog › Bereich › Gruppe),
// Positionen erst beim Aufklappen. Was angehakt ist, übernimmt die Kopierquelle (Mengen/Preise und „← Übernehmen“ wie bisher dort).
import { For, Show, createEffect, createMemo, createSignal, on, type JSX } from 'solid-js';
import type { Werte } from '../kern/modell';
import { LEER, enthaeltDazu, nichtWechseln, umschalten, type Bedingung } from '../kern/filterbedingung';
import { Klappe } from './baukasten/baum';
import { Zeichen } from './baukasten/zeichen';
import { geld } from '../kern/werttext';
import { holen as gemerkt, merken } from './unterbau/speicher';
import { hinweis } from './unterbau/meldungen';
import { WahlHaken, type Auswahl } from './baukasten/auswahl';
import { Filterkaesten, Filtersuche, type FilterArt } from './baukasten/filterkaesten';
import { spaltenwahl } from './baukasten/spalten';
import { Spaltenfeld } from './baukasten/spaltenfeld';

export type Katalogzeile = { id: string; werte: Werte };
type Ast = { pfad: string[]; anzahl: number };
const N = 'katalogposition', SEITE = 200;
/** Spalten der Positionszeilen; spur: Breite im Raster (Kurztext und Gewerk teilen sich den Rest; Gewerk bleibt mindestens 70 breit, 11.12.2026 – schrumpfte bei schmaler Seite auf null) */
const SPALTEN = [{ name: 'oz', titel: 'OZ', spur: 'calc(66 * var(--px))' }, { name: 'kurz', titel: 'Kurztext', spur: 'minmax(calc(90 * var(--px)), 1.5fr)' }, { name: 'gewerk', titel: 'Gewerk', spur: 'minmax(calc(70 * var(--px)), .7fr)' },
  { name: 'eh', titel: 'EH', spur: 'calc(32 * var(--px))' }, { name: 'ep', titel: 'EP', spur: 'calc(64 * var(--px))' }, { name: 'bau', titel: 'N/A', spur: 'calc(22 * var(--px))' }];
const holen = async <T,>(adresse: string): Promise<T> => { const r = await fetch(adresse, { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as T; };
const schluessel = (pfad: string[]) => pfad.join('\u001f');
/** Zwischenspeicher je Gewerk (wie bisher): einmal geladen, öffnet es danach sofort – solange die Seite offen ist, auch nach dem Wechsel der Quelle.
 *  Die am häufigsten geöffneten Gewerke eines Katalogs lädt der Baum still vorab (Wunsch 07.12.2026, „schnelles Öffnen durch Vorladen“). */
const vorrat = new Map<string, Promise<{ gesamt: number; zeilen: Katalogzeile[] }>>();
const VORLADEN = 5;
const GETIPPT = new Map<string, string>();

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
  onGeladen: (z: Katalogzeile[]) => void; /** Preis der Position nach der Wahl der Kopierquelle (null: keiner) */ preis: (w: Werte) => number | null; /** Warnung zum Preis (Tooltip; rot: unsicher, z. B. nur von einer ähnlichen Position) */ preisWarnung?: (w: Werte) => { rot: boolean; text: string } | undefined;
  /** Drag & Drop ins LV (wie die übrigen Quellen) */ ziehen?: (e: PointerEvent, id: string) => void;
  /** vorn: die Wahl der Quelle – sie steht neben dem Gewerk in der ersten Zeile · aktionen: Preise, Zähler und „← Übernehmen“ unter den Filtern (Entwurf 08.12.2026) */
  vorn?: JSX.Element; aktionen?: JSX.Element;
  /** das Preisfeld, das die Spalte EP zeigt (ep_von · ep_mittel · ep_bis) – danach filtert die Filterzeile unter „EP“ */ epFeld?: () => string }): JSX.Element {
  const merker = `bp.katalogbaum.${p.katalog}`;
  const g = gemerkt<{ auf?: string[]; oft?: Record<string, number>; bau?: string }>(merker, {});
  const [auf, setAuf] = createSignal(new Set(g.auf ?? []));
  const [oft, setOft] = createSignal<Record<string, number>>(g.oft ?? {});
  const [bau, setBau] = createSignal(g.bau ?? '');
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
  // Filterkästen wie in jeder Liste (08.12.2026): Gewerk (Auswahl oben oder Vorschlag im Suchfeld), Kurztext „enthält …“ (Enter im Suchfeld) –
  // mit UND / ODER / NICHT. Mit Filtern steht statt des Baums die Trefferliste da.
  const [bed, setBed] = createSignal<Bedingung>(LEER);
  const FILTERARTEN: FilterArt[] = [{ key: 'f:gewerk', titel: 'Gewerk', werte: () => [] }, { key: 'f:gruppe', titel: 'Untergruppe', werte: () => [] }, { key: 'f:bereich', titel: 'Gewerk', werte: () => [] }, { key: 'f:kurz', titel: 'Kurztext', werte: () => [] },
    { key: 'f:code', titel: 'OZ', werte: () => [] }, { key: 'f:einheit', titel: 'EH', werte: () => [] }, ...['ep_von', 'ep_mittel', 'ep_bis'].map((f) => ({ key: `f:${f}`, titel: f === 'ep_von' ? 'EP tief' : f === 'ep_bis' ? 'EP hoch' : 'EP', werte: () => [] }))];
  // Filterzeile unter dem Tabellenkopf wie in jeder Tabelle (08.12.2026): Tippen filtert sofort, Enter hält es als Kasten fest; Zahlen auch als
  // „< 100“, „> 50“, „100 – 200“. Neubau/Altbau steht ganz hinten als kleine Wahl.
  const [entwurf, setEntwurf] = createSignal<Record<string, string>>({});
  const epFeld = () => p.epFeld?.() ?? 'ep_mittel';
  const mitFiltern = (): Bedingung => { const a = Object.entries(entwurf()).reduce((x, [f, t]) => (t.trim() ? enthaeltDazu(x, `f:${f}`, t.trim()) : x), bed()), b = bedingung(); return { gruppen: [...a.gruppen, ...b.gruppen], zwischen: [...a.zwischen, ...(a.gruppen.length && b.gruppen.length ? ['und' as const] : []), ...b.zwischen] }; };
  const anfrage = (q: Record<string, string>, filter = false) => { const u = new URLSearchParams(q), b = filter ? mitFiltern() : bedingung(); if (b.gruppen.length) u.set('bed', JSON.stringify(b)); return `/api/nachschlagen/${N}?${u}`; };
  /** Art und Wert eines Gewerks für den Filter: die Gruppe (3. Ebene), sonst der Bereich */
  const filterVon = (a: Ast): [string, string] => (a.pfad.length > 2 ? ['f:gruppe', a.pfad[a.pfad.length - 1]!] : ['f:bereich', a.pfad[1] ?? '']);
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
    if (!t.trim() && !bed().gruppen.length && !Object.values(entwurf()).some((x) => x.trim())) { setTreffer(null); return; }
    try {
      const r = await holen<{ gesamt: number; zeilen: Katalogzeile[] }>(anfrage({ pfad: JSON.stringify([p.katalog]), suche: t, von: '0', anzahl: String(SEITE) }, true));
      p.onGeladen(r.zeilen); setTreffer(r.zeilen); setGesamt(r.gesamt);
    } catch { hinweis('Der Katalog ließ sich nicht durchsuchen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  // das Suchfeld: sucht kurz nach dem Tippen; die Gewerke des Katalogs sind die Vorschläge (mit der Zahl ihrer Positionen)
  // das Getippte bleibt je Katalog (18.12.2026): wird der Baum neu gebaut (Zeile im LV gewählt), steht die Suche wieder da
  const [eingabe, setEingabe] = createSignal(GETIPPT.get(p.katalog) ?? '');
  let warte: ReturnType<typeof setTimeout> | undefined;
  const tippen = (t: string) => { setEingabe(t); GETIPPT.set(p.katalog, t); clearTimeout(warte); warte = setTimeout(() => void suchen(t), t.trim() ? 300 : 0); };
  if (eingabe().trim()) void suchen(eingabe());
  const gewerkArt = (): FilterArt => ({ key: 'gewerk', titel: 'Gewerke', werte: (k) => [k], wertTitel: (k) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); return a ? titelVon(a) : k; },
    anzahl: (k) => gewerke().find((x) => schluessel(x.pfad) === k)?.anzahl ?? 0 });
  const filtern = (b: Bedingung) => { setBed(b); clearTimeout(warte); void suchen(eingabe()); };
  const spalteTippen = (f: string, t: string) => { setEntwurf({ ...entwurf(), [f]: t }); clearTimeout(warte); warte = setTimeout(() => void suchen(eingabe()), 300); };
  const spalteFest = (f: string) => { const t = (entwurf()[f] ?? '').trim(); if (!t) return; setEntwurf({ ...entwurf(), [f]: '' }); filtern(enthaeltDazu(bed(), `f:${f}`, t)); };
  const filterFeld = (f: string, name: string, platz = 'filtern') => <input class="kb-filter" type="search" placeholder={platz} aria-label={`${name} filtern`} value={entwurf()[f] ?? ''}
    onInput={(e) => spalteTippen(f, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); spalteFest(f); } }} />;
  const bauKurz = (w: Werte) => { const b = String(w.bau ?? ''); return b === 'Neubau und Altbau' ? 'N·A' : b.slice(0, 1); };
  const gewerkFilter = (k: string, nicht = false) => { const a = gewerke().find((x) => schluessel(x.pfad) === k); if (a) { const [art, w] = filterVon(a); filtern(umschalten(bed(), art, w, nicht)); } };
  /** Enter im Suchfeld: das Getippte als Kasten „Kurztext enthält …“ festhalten („-Wort“: NICHT) */
  const festhalten = () => { const roh = eingabe().trim(), nicht = roh.startsWith('-'), t = nicht ? roh.slice(1).trim() : roh; if (!t) return;
    let b = enthaeltDazu(bed(), 'f:kurz', t); if (nicht) { const i = b.gruppen.findIndex((g) => g.art === 'f:kurz'); b = nichtWechseln(b, i, b.gruppen[i]!.werte.length - 1); }
    setEingabe(''); filtern(b); };
  let liste!: HTMLDivElement;
  // Spalten wählen und ordnen: derselbe Baustein wie in jeder Tabelle (Spaltenwahl, Rechtsklick auf den Kopf oder Ziehen) – Kurztext bleibt immer
  const spw = spaltenwahl('bp_spalten_katalogbaum', SPALTEN.map((x) => ({ name: x.name, titel: x.titel, inListe: true, fest: x.name === 'kurz' })));
  const [spFeld, setSpFeld] = createSignal<{ x: number; y: number } | null>(null);
  const raster = () => ['calc(20 * var(--px))', ...spw.sichtbare().map((x) => SPALTEN.find((y) => y.name === x.name)!.spur)].join(' ');
  const zelle = (n: string, z: Katalogzeile) => n === 'oz' ? <span class="kb-oz">{String(z.werte.code ?? '')}</span>
    : n === 'kurz' ? <span class="kb-text" title="Doppelklick: alles zur Position (Langtext, Preise)"><span>{String(z.werte.kurz ?? '')}</span></span>
      : n === 'gewerk' ? <span class="kb-gw" title={String(z.werte.gruppe ?? z.werte.bereich ?? '')}>{String(z.werte.gruppe ?? z.werte.bereich ?? '')}</span>
        : n === 'eh' ? <span class="kb-eh">{String(z.werte.einheit ?? '')}</span>
          : n === 'ep' ? <span class="kb-ep" classList={{ unsicher: !!p.preisWarnung?.(z.werte)?.rot }} title={p.preisWarnung?.(z.werte)?.text}>{((x) => (x == null ? '' : geld(x)))(p.preis(z.werte))}</span>
            : <span class="kb-bau" title={String(z.werte.bau ?? '')}>{bauKurz(z.werte)}</span>;
  const kopfzelle = (n: string, titel: string) => (
    <span class={n === 'gewerk' ? 'kb-gw' : n === 'ep' ? 'kb-ep' : n === 'bau' ? 'kb-bau' : n === 'kurz' ? 'kb-kopftext' : undefined} title={n === 'bau' ? 'Neubau / Altbau' : undefined} {...spw.ziehbar(n)}>{titel}
      <Show when={n === 'kurz' && !treffer() && auf().size}><span class="ebenen"><button type="button" title="Alle Gewerke zuklappen" onClick={() => { setAuf(new Set<string>()); merke(); }}>1</button></span></Show></span>);
  const filterzelle = (n: string) => n === 'oz' ? filterFeld('code', 'OZ') : n === 'kurz' ? filterFeld('kurz', 'Kurztext') : n === 'gewerk' ? filterFeld('gewerk', 'Gewerk')
    : n === 'eh' ? filterFeld('einheit', 'EH', '') : n === 'ep' ? filterFeld(epFeld(), 'EP', '< 100')
      : <button type="button" class="kb-bauwahl" title="Neubau / Altbau – Klick wechselt: alle → nur Neubau → nur Altbau" aria-label="Neubau oder Altbau" onClick={() => { setBau(bau() === '' ? 'neubau' : bau() === 'neubau' ? 'altbau' : ''); merke(); }}>{bau() === 'neubau' ? 'N' : bau() === 'altbau' ? 'A' : '·'}</button>;
  const position = (z: Katalogzeile, tiefe: number) => (
    <div role="listitem" class="kb-pos" data-qid={z.id} classList={{ an: p.auswahl.hat(z.id) }} style={{ '--tiefe': tiefe }} onClick={(e) => p.klick(e, z.id)} onDblClick={() => p.onDoppel(z)} onPointerDown={(e) => p.ziehen?.(e, z.id)}>
      <WahlHaken auswahl={p.auswahl} id={z.id} name="Position" reihe={p.reihe} />
      <For each={spw.sichtbare()}>{(x) => zelle(x.name, z)}</For>
    </div>);
  return (
    <div class="katalogbaum">
      {/* eine flache Zeile, die beim Rollen stehen bleibt (08.12.2026): Quelle · Preise · Übernehmen · Suchen (füllt den Rest; in der schmalen Seite die zweite Zeile) */}
      <div class="kb-kopf">
        {p.vorn}
        {p.aktionen}
        {/* Suchen wie in jeder Liste (Baustein Filtersuche): sucht beim Tippen, Vorschläge sind die Gewerke, Enter hält das Getippte als Filter fest */}
        <Filtersuche breit text={eingabe()} onText={tippen} arten={[gewerkArt()]} ids={() => gewerke().map((a) => schluessel(a.pfad))} onWeiter={festhalten}
          onNehmen={(_, k, nicht) => gewerkFilter(k, nicht)} platzhalter="Suchen und filtern – z. B. Kalksandstein 17,5" name={`${p.katalog} durchsuchen`} flach />
      </div>
      <Filterkaesten randlos bedingung={bed()} arten={FILTERARTEN} onAendern={filtern} />
      <div class="kb-liste" role="list" aria-label={`Katalog ${p.katalog}`} ref={liste} style={{ '--kb-raster': raster() }}>
        {/* Tabellenkopf wie bisher */}
        <div class="kb-pos kb-spalten" style={{ '--tiefe': treffer() ? 0 : 1 }} title="Rechtsklick: Spalten wählen und ordnen" onContextMenu={(e) => { e.preventDefault(); setSpFeld({ x: e.clientX, y: e.clientY }); }}><span /><For each={spw.sichtbare()}>{(x) => kopfzelle(x.name, x.titel)}</For></div>
        <div class="kb-pos kb-spalten kb-filterzeile" style={{ '--tiefe': treffer() ? 0 : 1 }}><span /><For each={spw.sichtbare()}>{(x) => filterzelle(x.name)}</For></div>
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
      <Show when={spFeld()}>{(o) => <Spaltenfeld spalten={spw} ort={o()} onZu={() => setSpFeld(null)} />}</Show>
    </div>
  );
}
