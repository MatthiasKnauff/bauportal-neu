// Grundstückskarte (Anforderung 43, vorgezogen 03.12.2026): aus den Projektdaten (Gruppe Grundstück) ein frei bewegliches Fenster mit den
// öffentlichen Geodaten um die Baustelle – Ebenen einzeln schaltbar (zuerst Kataster, dazu Luftbild und Bodenrichtwerte) – und daneben
// (breit) bzw. darunter (schmal) die Werte: Flurstück, Fläche, Geländehöhe, Bodenrichtwert. Klick auf einen Wert schaltet seine Ebene ein.
// „Im eigenen Fenster“ öffnet dieselbe Karte als Browserfenster (?grundstueck=<Projekt>). Die Bilder holt der Server (kern/grundstueckskarte).
import { datumText } from '../kern/datum';
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { EBENEN, STUFEN, STUFE_AB_WERK, ausschnitt, stadtDienste, type StadtThema, ebene, kachelnFuer, reiheLesen, schichten, sichtbar, type Richtwert } from '../kern/grundstueckskarte';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import type { Flurstueck } from '../kern/kataster';
import { Dialog } from './baukasten/dialog';
import { ruf } from './unterbau/api';
import { sicht } from './unterbau/abgleich';
import { holen, merken } from './unterbau/speicher';
import { karteDrucken } from './druck';
import { massstabAus } from '../kern/kartendruck';

interface Werte { punkt: { e: number; n: number }; flurstuecke: Flurstueck[]; werte: Record<string, string | number>; richtwerte: Richtwert[]; hinweise: string[] }
const [offen, setOffen] = createSignal<{ projekt: string; vollbild?: boolean } | null>(null);
/** Aus den Projektdaten: die Karte zur Baustelle des Projekts öffnen. */
export const grundstueckOeffnen = (projekt: string) => setOffen({ projekt });

const zahl = (v: number, st = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });

/** Die Karte: Bilder der eingeschalteten Ebenen übereinander, verschieben mit der Maus, Maßstab mit Rad oder ＋/−. */
export interface Marke { id: string; e: number; n: number; titel: string; an?: boolean }
export interface Ansicht { bbox: string; mpp: number; b: number; h: number }
/** Stellschrauben: marken – Punkte auf der Karte (die Baustelle; in der App „Karte“ alle Baustellen), onMarke – Klick auf einen Punkt,
 *  ziel – wohin „◎“ zurückführt, onPunkt – Klick auf eine Stelle der Karte (ohne Verschieben), onAnsicht – der jetzige Ausschnitt. */
export function Karte(p: { mitte: { e: number; n: number }; marken: Marke[]; ziel?: { e: number; n: number }; onMarke?: (id: string) => void; onPunkt?: (pt: { e: number; n: number }) => void;
  onAnsicht?: (a: Ansicht) => void; stufe: number; an: Set<string>; reihe: string[]; onMitte: (m: { e: number; n: number }) => void; onStufe: (s: number) => void;
  /** Deckkraft je Ebene in % (Ebenenwahl) – ohne Angabe die ab Werk */
  deckkraft?: (id: string) => number;
  /** Stellschraube „ueber“: eigene Zeichnung über den Ebenen (SVG in Bildpunkten) – bild rechnet UTM 32 in die Lage im Bild um
   *  (z. B. die Gebäudehöhen aus dem 3D-Gebäudemodell in der App „Karte“); zieht beim Verschieben mit */
  ueber?: (bild: (e: number, n: number) => [number, number]) => JSX.Element }) {
  let feld!: HTMLDivElement;
  const [groesse, setGroesse] = createSignal({ b: 0, h: 0 });
  const [zug, setZug] = createSignal({ x: 0, y: 0 });
  onMount(() => {
    const ro = new ResizeObserver(() => setGroesse({ b: Math.min(2048, Math.round(feld.clientWidth)), h: Math.min(2048, Math.round(feld.clientHeight)) }));
    ro.observe(feld); onCleanup(() => ro.disconnect());
  });
  const mpp = () => STUFEN[p.stufe]!;
  const bbox = createMemo(() => (groesse().b ? ausschnitt(p.mitte.e, p.mitte.n, mpp(), groesse().b, groesse().h).join(',') : ''));
  createEffect(() => { if (bbox()) p.onAnsicht?.({ bbox: bbox(), mpp: mpp(), b: groesse().b, h: groesse().h }); });
  // Kacheln als Text „i,j,links,oben“: bleibt eine Kachel beim Verschieben dieselbe, bleibt auch ihr Bild stehen (nichts lädt neu)
  const kacheln = createMemo(() => (groesse().b ? kachelnFuer(p.mitte, p.stufe, groesse().b, groesse().h).map((k) => `${k.i},${k.j},${k.links},${k.oben}`) : []));
  const ziehen = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); feld.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const bewegt = (x: PointerEvent) => setZug({ x: x.clientX - x0, y: x.clientY - y0 });
    const fertig = (ev: PointerEvent) => {
      feld.removeEventListener('pointermove', bewegt); feld.removeEventListener('pointerup', fertig);
      const z = zug(); setZug({ x: 0, y: 0 });
      if (Math.abs(z.x) + Math.abs(z.y) > 3) { p.onMitte({ e: p.mitte.e - z.x * mpp(), n: p.mitte.n + z.y * mpp() }); return; }
      // ein Klick (kaum bewegt): diese Stelle wählen
      const r = feld.getBoundingClientRect();
      p.onPunkt?.({ e: Math.round((p.mitte.e + (ev.clientX - r.left - r.width / 2) * mpp()) * 100) / 100, n: Math.round((p.mitte.n - (ev.clientY - r.top - r.height / 2) * mpp()) * 100) / 100 });
    };
    feld.addEventListener('pointermove', bewegt); feld.addEventListener('pointerup', fertig);
  };
  const rad = (e: WheelEvent) => { e.preventDefault(); p.onStufe(Math.max(0, Math.min(STUFEN.length - 1, p.stufe + (e.deltaY > 0 ? 1 : -1)))); };
  // Punkte: Lage im Bild aus dem Abstand zur Mitte
  const lage = (m: Marke) => ({ left: `calc(50% + ${(m.e - p.mitte.e) / mpp() + zug().x}px)`, top: `calc(50% - ${(m.n - p.mitte.n) / mpp() - zug().y}px)` });
  return (
    <div class="gk-karte" classList={{ klickbar: !!p.onPunkt }} ref={feld} onPointerDown={ziehen} onWheel={rad} role="img" aria-label="Karte">
      <Show when={bbox()}>
        <For each={bilder(p.reihe, p.an, mpp())}>{(x) =>
          <div class="gk-schicht" data-ebene={x.ebene.id} aria-label={x.titel} style={{ translate: `${zug().x}px ${zug().y}px`, opacity: String((p.deckkraft?.(x.ebene.id) ?? x.ebene.deckkraft ?? 100) / 100) }}>
            <For each={kacheln()}>{(kk) => { const [i, j, l, o] = kk.split(',').map(Number);
              return <img class="gk-kachel" alt="" draggable={false} loading="eager" style={{ left: `${l}px`, top: `${o}px` }} onError={(ev) => { ev.currentTarget.style.visibility = 'hidden'; }}
                src={`/api/grundstueck/kachel?${new URLSearchParams({ ebene: x.ebene.id, s: String(p.stufe), i: String(i), j: String(j), ...(x.n != null ? { n: String(x.n), v: bplanStand() } : {}) })}`} />; }}</For>
          </div>}</For>
      </Show>
      <Show when={p.ueber && groesse().b}>
        <svg class="gk-ueber" width={groesse().b} height={groesse().h} style={{ translate: `${zug().x}px ${zug().y}px` }} aria-hidden="true">
          {p.ueber!((e, n) => [groesse().b / 2 + (e - p.mitte.e) / mpp(), groesse().h / 2 - (n - p.mitte.n) / mpp()])}
        </svg>
      </Show>
      <For each={p.marken}>{(m) => <span class="gk-marke" classList={{ an: !!m.an, klickbar: !!p.onMarke }} style={lage(m)} title={m.titel} role={p.onMarke ? 'button' : undefined} aria-label={p.onMarke ? m.titel : undefined}
        onPointerDown={(e) => { if (p.onMarke) e.stopPropagation(); }} onClick={() => p.onMarke?.(m.id)} />}</For>
      <div class="gk-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" class="knopf klein" aria-label="Näher" disabled={p.stufe === 0} onClick={() => p.onStufe(p.stufe - 1)}>＋</button>
        <button type="button" class="knopf klein" aria-label="Weiter weg" disabled={p.stufe === STUFEN.length - 1} onClick={() => p.onStufe(p.stufe + 1)}>−</button>
        <Show when={p.ziel}><button type="button" class="knopf klein" title="Gewählten Ort in die Mitte" aria-label="Zur Baustelle" onClick={() => p.onMitte(p.ziel!)}>◎</button></Show>
      </div>
      <span class="gk-massstab">{zahl(mpp() * 100)} m</span>
    </div>
  );
}
/** Die Bilder von unten nach oben in der gewählten Schichtung (kern: schichten – genau die eingeschalteten); Bebauungspläne:
 *  ein Bild je Dienst einer Stadt (Büro → Kartendienste). */
const dienste = (thema: StadtThema) => stadtDienste(sicht.buero?.[BUERO_ID]?.werte.bplan_dienste, thema);
export const bilder = (reihe: string[], an: Set<string>, mpp: number) => schichten(reihe, an, mpp).flatMap((x) => (x.basis === 'stadt'
  ? dienste(x.thema ?? 'bplan').map((d, n) => ({ ebene: x, n, titel: `${x.titel}: ${d.stadt}` }))
  : [{ ebene: x, n: undefined as number | undefined, titel: x.titel }]));
/** Stand der Stadt-Dienste (für die Adresse der Kacheln: ändert die Büroleitung sie, lädt der Browser neu) */
const bplanStand = () => String([...String(sicht.buero?.[BUERO_ID]?.werte.bplan_dienste ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0);

/** Werte zum Grundstück eines Projekts (Flurstück, Fläche, Höhe, Bodenrichtwert) – rechts neben der Karte, auch in der App „Karte“.
 *  Klick auf einen Wert schaltet seine Ebene ein (onEbene). */
/** an: die eingeschalteten Ebenen – dann stehen darunter die Links, die sie an dieser Stelle haben (z. B. das PDF eines Bebauungsplans). */
export function GrundstueckWerte(p: { wo: { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } }; onEbene?: (id: string) => void; an?: Set<string> }) {
  const [werte, setWerte] = createSignal<Werte | null>(null);
  const [fehler, setFehler] = createSignal('');
  // gilt nur die Antwort zum zuletzt gewählten Ort (verglichen am Inhalt – der Ort kann jedes Mal ein neues Objekt sein)
  const schluessel = createMemo(() => JSON.stringify(p.wo));
  createEffect(() => { const k = schluessel(); setWerte(null); setFehler('');
    ruf<Werte>('/api/grundstueck/werte', JSON.parse(k)).then((w) => { if (k === schluessel()) setWerte(w); }, (e: Error) => { if (k === schluessel()) setFehler(e.message); }); });
  // Links aus den Karten (Wunsch 04.12.2026): je eingeschaltete Ebene, was ihr Dienst an der Stelle verlinkt
  type Links = { titel: string; links: { text: string; url: string }[] }[];
  const [links, setLinks] = createSignal<Links | null>(null);
  const linkSchluessel = createMemo(() => (p.an ? JSON.stringify({ ...p.wo, ebenen: [...p.an].sort() }) : ''));
  // je Ebene eine Abfrage: was schnell antwortet, steht gleich da – ein langsamer Dienst hält die anderen nicht auf
  createEffect(() => { const k = linkSchluessel(); setLinks(null); if (!k) return;
    const { ebenen, ...ort } = JSON.parse(k) as { ebenen: string[] };
    for (const id of ebenen) ruf<{ links: Links }>('/api/grundstueck/links', { ...ort, ebenen: [id] }).then((r) => { if (k === linkSchluessel() && r.links.length) setLinks([...(links() ?? []), ...r.links]); }, () => undefined); });
  const fs = () => werte()?.flurstuecke ?? [];   // schon die der Baustelle (unter dem Punkt, gleiche Anschrift)
  const ein = (id: string) => p.onEbene?.(id);
  return (
    <div class="gk-werte">
      <h3>Werte</h3>
      <Show when={werte()} fallback={<p class="still-text">{fehler() || 'Werte werden abgefragt …'}</p>}>{(w) => <>
        <table class="kos-summen klein" aria-label="Werte zum Grundstück"><tbody>
          <For each={fs()}>{(f) => <tr class="gk-wert" onClick={() => ein('kataster')} title="Ebene Kataster einschalten">
            <td>Flurstück<div class="still-text klein-text">{f.gemarkung}, Flur {f.flur}</div></td><td class="z">{f.flurstueck}</td></tr>}</For>
          <Show when={fs().some((f) => f.flaeche != null)}><tr class="gk-wert" onClick={() => ein('kataster')}><td>Fläche</td><td class="z">{zahl(fs().reduce((s, f) => s + (f.flaeche ?? 0), 0))} m²</td></tr></Show>
          <Show when={w().werte.hoehe_nhn != null}><tr><td>Geländehöhe</td><td class="z">{zahl(Number(w().werte.hoehe_nhn), 2)} m ü. NHN</td></tr></Show>
          <For each={w().richtwerte}>{(r) => <tr class="gk-wert" onClick={() => ein('bodenrichtwert')} title="Ebene Bodenrichtwerte einschalten">
            <td>Bodenrichtwert<div class="still-text klein-text">{[r.nutzung, r.zone, r.stichtag && `Stichtag ${datumText(r.stichtag)}`].filter(Boolean).join(' · ')}</div></td>
            <td class="z">{r.wert != null ? `${zahl(r.wert)} ${r.einheit}` : '–'}</td></tr>}</For>
        </tbody></table>
        <Show when={!w().richtwerte.length}><p class="still-text klein-text">Kein Bodenrichtwert am Punkt.</p></Show>
        <For each={w().hinweise}>{(h) => <p class="still-text klein-text">{h}</p>}</For>
      </>}</Show>
      <Show when={links()?.length}><div class="gk-kartenlinks"><h3>Links aus den Karten</h3>
        <For each={links()!}>{(g) => <div><div class="still-text klein-text">{g.titel}</div>
          <For each={g.links}>{(l) => <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>{l.text}</a>}</For></div>}</For></div></Show>
    </div>
  );
}

/** Ebenen ein/aus und ihre Schichtung (gemerkt je Browser unter schluessel) – dieselbe Wahl in der Grundstückskarte und in der App „Karte“.
 *  Liste: unter den Werten (Wunsch 04.12.2026), oben die oberste Schicht; per Drag & Drop umschichten; eingeschaltet mit Legende;
 *  was beim jetzigen Maßstab nichts liefert, steht mit „erst näher“ da. */
export function ebenenWahl(schluessel: string, vorgabe: string[]) {
  const [an, setAn] = createSignal(new Set(holen<string[]>(schluessel, vorgabe)));
  const [reihe, setReiheRoh] = createSignal(reiheLesen(holen<unknown>(`${schluessel}.reihe`, null)));
  const setReihe = (r: string[]) => { setReiheRoh(r); merken(`${schluessel}.reihe`, r); };
  // dieselbe Wahl in einem anderen Fenster (z. B. die rechte Seite im eigenen Fenster): hier mitziehen
  const fremd = (e: StorageEvent) => { if (e.key === schluessel) setAn(new Set(holen<string[]>(schluessel, vorgabe))); else if (e.key === `${schluessel}.reihe`) setReiheRoh(reiheLesen(holen<unknown>(`${schluessel}.reihe`, null)));
    else if (e.key === `${schluessel}.deckkraft`) setDeckRoh(holen<Record<string, number>>(`${schluessel}.deckkraft`, {})); };
  addEventListener('storage', fremd); onCleanup(() => removeEventListener('storage', fremd));
  // Deckkraft je Ebene (Wunsch 04.12.2026, z. B. Bebauungspläne durchscheinend) – gemerkt wie die Wahl
  const [deck, setDeckRoh] = createSignal(holen<Record<string, number>>(`${schluessel}.deckkraft`, {}));
  const deckkraft = (id: string) => deck()[id] ?? ebene(id)?.deckkraft ?? 100;
  const deckSetzen = (id: string, d: number) => { const n = { ...deck(), [id]: d }; setDeckRoh(n); merken(`${schluessel}.deckkraft`, n); };
  const schalten = (id: string, ein?: boolean) => { const s = new Set(an()); if (ein ?? !s.has(id)) s.add(id); else s.delete(id); setAn(s); merken(schluessel, [...s]); };
  const Liste = (q: { mpp: number }) => {
    let liste!: HTMLOListElement;
    const [linie, setLinie] = createSignal<number | null>(null);
    const oben = () => [...reihe()].reverse();   // oben in der Liste = oberste Schicht
    const ziel = (ev: PointerEvent) => { const L = [...liste.querySelectorAll<HTMLElement>(':scope > li')]; const i = L.findIndex((li) => { const r = li.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }); return i < 0 ? L.length : i; };
    const greifen = (ev: PointerEvent, id: string) => {
      if (ev.button !== 0 || (ev.target as HTMLElement).closest('input, a')) return;
      ev.preventDefault();   // kein Markieren von Text beim Ziehen
      zeilenZiehen<number>({ start: ev, ids: () => [id], ziel, onZug: (z) => setLinie(z ? z.ziel : null),
        onAblegen: (z) => { setLinie(null); const o = oben().filter((x) => x !== id), alt = oben().indexOf(id); o.splice(z.ziel > alt ? z.ziel - 1 : z.ziel, 0, id); setReihe([...o].reverse()); } });
    };
    return <><ol class="gk-ebenen" ref={liste} aria-label="Ebenen (oben liegt oben)">
      <For each={oben()}>{(id, i) => { const e = ebene(id)!, nah = () => !sichtbar(e, q.mpp);
        return <li classList={{ an: an().has(id), linie: linie() === i() }} onPointerDown={(ev) => greifen(ev, id)} title="Zum Umschichten ziehen">
          <span class="gk-griff" aria-hidden="true">⋮⋮</span>
          <label class="druck-haken"><input type="checkbox" checked={an().has(id)} onChange={() => schalten(id)} /> {e.titel}</label>
          <Show when={an().has(id) && nah()}><small class="still-text"> – erst näher</small></Show>
          <Show when={an().has(id)}><label class="gk-deck" title="Deckkraft – weniger lässt die Ebenen darunter durchscheinen">
            <input type="range" min="10" max="100" step="5" value={deckkraft(id)} aria-label={`Deckkraft ${e.titel}`} onInput={(ev) => deckSetzen(id, Number(ev.currentTarget.value))} />
            <small class="still-text">{deckkraft(id)} %</small></label></Show>
        </li>; }}</For>
      <Show when={linie() === oben().length}><li class="linie-ende" aria-hidden="true" /></Show>
    </ol>
    {/* Legenden unter der letzten Ebene (Wunsch 04.12.2026) – so verschiebt das Einschalten die Liste nicht */}
    <div class="gk-legenden" aria-label="Legenden">
      <For each={oben().filter((id) => an().has(id) && !['karte', 'luftbild', 'blass'].includes(id) && sichtbar(ebene(id)!, q.mpp))}>{(id) => { const e = ebene(id)!;
        const legenden = () => (e.basis === 'stadt' ? dienste(e.thema ?? 'bplan').map((_, n) => ({ n, i: 0 })) : e.layer.split(',').map((_, i) => ({ n: 0, i })));
        return <section><h4>{e.titel}</h4>
          <div class="gk-legende"><Show when={e.zeichen} fallback={<For each={legenden()}>{(l) => <img src={`/api/grundstueck/legende?${new URLSearchParams({ ebene: id, n: String(l.n), i: String(l.i) })}`} alt={`Legende ${e.titel}`} loading="lazy"
              draggable={false} onError={(x) => { x.currentTarget.style.display = 'none'; }} />}</For>}>
              <ul class="gk-zeichen"><For each={e.zeichen}>{(z) => <li><span class="gk-z" classList={{ zahl: !!z.zahl }} style={z.linie ? { 'border-color': z.linie } : undefined}>{z.zahl ? '123' : ''}</span>{z.text}</li>}</For></ul></Show>
              <Show when={e.erklaerung}><details class="gk-mehr" data-klapp={`gk.erkl.${id}`}><summary>Ausführliche Legende</summary>
                <For each={e.erklaerung}>{(g) => <><b>{g.titel}</b><table class="gk-erkl"><tbody><For each={g.zeilen}>{([k, t]) => <tr><td>{k}</td><td>{t}</td></tr>}</For></tbody></table></>}</For></details></Show></div></section>; }}</For>
    </div></>;
  };
  const quelle = (mpp: number) => <><For each={EBENEN.filter((x) => x.basis === 'stadt' && an().has(x.id) && !dienste(x.thema ?? 'bplan').length)}>{(x) =>
    <p class="still-text klein-text">{x.titel}: noch kein Kartendienst einer Stadt hinterlegt – Verwaltung → Apps → Karte („Stadt | https://…WMS-Adresse | Layer{x.thema === 'denkmal' ? ' | Denkmal' : ''}“).</p>}</For>
    <p class="still-text klein-text">{schichten(reihe(), an(), mpp).map((x) => x.quelle).filter((x, i, a) => a.indexOf(x) === i).join(' · ')} – Datenlizenz Deutschland (Zero bzw. Namensnennung 2.0). Keine amtliche Auskunft.</p></>;
  return { an, schalten, reihe, deckkraft, Liste, quelle };
}

/** Die Karte als PDF (Druck): derselbe Ausschnitt mit Ebenen, Legenden, Werten und Quellen – der Server setzt die Seite. */
/** „PDF / Drucken“: die gewohnte Druckseite mit dem Ausschnitt von jetzt (Mitte, Maßstab passend zur Ansicht, Ebenen mit Deckkraft) */
export function karteAlsPdf(o: { ansicht: Ansicht; reihe: string[]; an: Set<string>; deckkraft?: (id: string) => number; titel: string; wo?: { projekt?: string; anschrift?: string; punkt?: { e: number; n: number } }; punkt?: { e: number; n: number } }) {
  const [x0, y0, x1, y1] = o.ansicht.bbox.split(',').map(Number) as [number, number, number, number];
  karteDrucken({ titel: o.titel, mitte: { e: (x0 + x1) / 2, n: (y0 + y1) / 2 }, massstab: massstabAus(o.ansicht.mpp), punkt: o.punkt, wo: o.wo,
    ebenen: bilder(o.reihe, o.an, o.ansicht.mpp).map((x) => ({ id: x.ebene.id, n: x.n, d: o.deckkraft?.(x.ebene.id) ?? x.ebene.deckkraft ?? 100 })) }, o.wo?.projekt);
}

function Inhalt(p: { projekt: string }) {
  const [fehler, setFehler] = createSignal('');
  const [mitte, setMitte] = createSignal<{ e: number; n: number } | null>(null);
  const [stufe, setStufe] = createSignal(holen<number>('grundstueck.stufe', STUFE_AB_WERK));
  const eb = ebenenWahl('grundstueck.ebenen', EBENEN.filter((x) => x.vorgabe).map((x) => x.id));
  const [ansicht, setAnsicht] = createSignal<Ansicht | null>(null);
  const [punkt, setPunkt] = createSignal<{ e: number; n: number } | null>(null);   // angeklickte Stelle statt der Baustelle
  onMount(async () => {
    try { setMitte(await ruf<{ e: number; n: number }>('/api/grundstueck/ort', { projekt: p.projekt })); }
    catch (e) { setFehler((e as Error).message); }
  });
  const stufeSetzen = (s: number) => { setStufe(s); merken('grundstueck.stufe', s); };
  // die Baustelle bleibt, wo sie ist; die Mitte wandert beim Verschieben
  const [baustelle, setBaustelle] = createSignal<{ e: number; n: number } | null>(null);
  createEffect(() => { if (mitte() && !baustelle()) setBaustelle(mitte()); });
  return (
    <div class="gk">
      <div class="gk-links">
        <Show when={mitte() && baustelle()} fallback={<div class="gk-karte gk-leer"><p class="still-text">{fehler() || 'Die Baustelle wird gesucht …'}</p></div>}>
          <Karte mitte={mitte()!} marken={[{ id: 'baustelle', ...baustelle()!, titel: 'Baustelle', an: !punkt() }, ...(punkt() ? [{ id: 'punkt', ...punkt()!, titel: 'angeklickte Stelle', an: true }] : [])]}
            ziel={punkt() ?? baustelle()!} stufe={stufe()} an={eb.an()} reihe={eb.reihe()} deckkraft={eb.deckkraft} onMitte={setMitte} onStufe={stufeSetzen} onAnsicht={setAnsicht} onPunkt={setPunkt} />
        </Show>
        {eb.quelle(ansicht()?.mpp ?? STUFEN[stufe()]!)}
      </div>
      <div class="gk-rechts">
        <Show when={punkt()}><p class="still-text klein-text">Angeklickte Stelle – <button type="button" class="knopf klein still" onClick={() => setPunkt(null)}>zurück zur Baustelle</button></p></Show>
        <GrundstueckWerte wo={punkt() ? { punkt: punkt()! } : { projekt: p.projekt }} onEbene={(id) => eb.schalten(id, true)} an={eb.an()} />
        <div class="gk-knoepfe"><button type="button" class="knopf klein" disabled={!ansicht()} onClick={() => karteAlsPdf({ ansicht: ansicht()!, reihe: eb.reihe(), an: eb.an(), deckkraft: eb.deckkraft,
          titel: `Grundstückskarte ${[sicht.projekt?.[p.projekt]?.werte.nummer, sicht.projekt?.[p.projekt]?.werte.name].filter(Boolean).join(' ')}`, wo: punkt() ? { punkt: punkt()! } : { projekt: p.projekt }, punkt: punkt() ?? baustelle() ?? undefined })}>PDF / Drucken</button></div>
        <h3>Ebenen</h3>
        <eb.Liste mpp={ansicht()?.mpp ?? STUFEN[stufe()]!} />
      </div>
    </div>
  );
}

/** Einmal in der App eingehängt (wie die anderen Fenster); im eigenen Browserfenster füllt es das Fenster. */
export function Grundstueckskarte() {
  return <Show when={offen()} keyed>{(o) => {
    const pr = () => sicht.projekt?.[o.projekt]?.werte;
    const titel = () => `Grundstückskarte – ${[pr()?.nummer, pr()?.name].filter(Boolean).join(' ')}`;
    const eigenesFenster = () => { window.open(`${location.pathname}?grundstueck=${o.projekt}`, `bp-grundstueck-${o.projekt}`, 'popup,width=1200,height=800'); setOffen(null); };
    if (o.vollbild) document.title = titel();
    return <Dialog titel={titel()} gross vollbild={o.vollbild} onAbbrechen={o.vollbild ? undefined : () => setOffen(null)}
      knoepfe={<Show when={!o.vollbild} fallback={<button type="button" class="knopf" onClick={() => window.close()}>Schließen</button>}>
        <button type="button" class="knopf" onClick={eigenesFenster}>Im eigenen Fenster</button><button type="button" class="knopf haupt" onClick={() => setOffen(null)}>Schließen</button></Show>}>
      <div class="gk-rahmen"><Inhalt projekt={o.projekt} /></div>
    </Dialog>;
  }}</Show>;
}
/** Im eigenen Browserfenster (?grundstueck=<Projekt>). */
export function GrundstueckAllein(p: { projekt: string }) {
  setOffen({ projekt: p.projekt, vollbild: true });
  return <></>;
}
