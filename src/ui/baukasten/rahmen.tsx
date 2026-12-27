// Baustein „Rahmen“: der feste Aufbau jeder App.
//   Abfolge-Leiste (nur bei Apps mit Abfolge) · Menüleiste · darunter drei Plätze: Baum | Inhalt | Details
// Die App setzt fertige Bausteine auf die Plätze. Ein leerer Platz fehlt einfach; wer zugeklappt ist,
// gibt seinen Platz an die Mitte ab. Am Handy stehen die Plätze nacheinander statt nebeneinander.
import { Kartenrahmen } from './kartenrahmen';
import { For, Show, createContext, createEffect, createSignal, onCleanup, onMount, useContext, type JSX } from 'solid-js';
import { Zeichen, istZeichen } from './zeichen';
import { FARBEN } from './seitenliste';
import { Schwebefenster } from './schwebefenster';
import { HinausKnopf, HinausKnopfDesFensters } from './hinausknopf';
import type { Loesart } from '../unterbau/ausserhalb';
import { karteImFenster } from '../unterbau/kartendialog';
import { Seitenliste, type SeitenAbschnitt } from './seitenliste';
import { Abfolgeleiste, type Schritt } from './abfolgeleiste';
import { Menueleiste, type Knopf, type Reiter, type Rueckgaengig } from './menueleiste';
import { handy, handystufe, nurAnsehen, setHandyPlus } from '../unterbau/geraet';
import { ruf, zustand } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { merkenText, holenText } from '../unterbau/speicher';
import { ziehenAmFenster } from '../unterbau/ziehen';

/** Was das Portal jeder Ansicht mitgibt: die Reiter der App und Rückgängig/Wiederholen. */
/** Wie weit die linke Seite je App gerollt ist: jede Ansicht baut ihren Rahmen neu – beim Wechsel der Ansicht bleibt die
 *  Liste links stehen, wo sie war, statt nach oben zu springen (02.12.2026). */
const LINKS_GEROLLT = new Map<string, number>();

export const AppUmgebung = createContext<{ reiter: () => Reiter[]; aktiv: () => string; onReiter: (id: string) => void; rueckgaengig: Rueckgaengig;
  /** Stellschraube der App: oben in der Mitte jeder ihrer Ansichten (z. B. in der Verwaltung „Wer darf hier hinein?“) – in der Mitte,
   *  nicht über allen Plätzen: sonst springt die Liste links, wenn eine Ansicht die Zeile hat und die nächste nicht (02.12.2026) */
  ueberInhalt?: () => JSX.Element;
  /** Sprünge in andere Apps ganz oben links (Beipackzettel „spruenge“) */
  spruenge?: () => { titel: string; tun: () => void }[] }>();

export interface RahmenSteuer { detailsZeigen: () => void; detailsZuklappen: () => void; heftzweckeRechts: () => JSX.Element }   // die eine Heftzwecke der rechten Seite – auch im Kopf der Karte

const LINKS = 240, RECHTS = 400;   // Breiten ab Werk wie bisher – rechts breit genug für zwei Spalten in der Karte

/** Nicht angeheftete Seite (Fehler 05.12.2026): geht die Maus in etwas, das aus ihr aufgeklappt ist (Auswahlliste, Kalender, Vorschläge,
 *  Kontextmenü, Fenster – liegen über allem am Seitenende), hat sie die Seite nicht verlassen.
 *  Stellschraube auch: wohin die Maus außerdem darf, ohne dass zugeht – an der Schiene die aufgeklappte Seite daneben (Fehler 17.12.2026:
 *  wer an den Rand fuhr und ohne Umweg über die Seite wieder weg, hatte sie offen stehen, bis er einmal hinein- und wieder hinausfuhr). */
const AUFGEKLAPPT = '.auswahlliste-fenster, .datum-fenster, .filter-vorschlaege, .kontextmenue, .fenster-hinter, .schwebefenster';
function verlassen(e: MouseEvent, zu: () => void, auch?: string): void {
  const seite = e.currentTarget as Element, erlaubt = auch ? `${AUFGEKLAPPT}, ${auch}` : AUFGEKLAPPT;
  if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest(erlaubt))) { zu(); return; }
  // im Aufgeklappten: zu erst, wenn die Maus weder dort noch auf der Seite ist
  const bewegt = (m: PointerEvent) => { const t = m.target instanceof Element ? m.target : null;
    if (t && seite.contains(t)) { weg(); return; } if (t?.closest(erlaubt)) return; weg(); zu(); };
  const weg = () => document.removeEventListener('pointermove', bewegt);
  document.addEventListener('pointermove', bewegt);
}

/** Griff ⋮ zwischen zwei Plätzen: ziehen ändert die Breite, Pfeiltasten in Schritten, Doppelklick setzt zurück.
 *  Stellschraube dezent: zwischen zwei Teilen einer Seite (z. B. Vorschläge und To-dos) – schmaler und leiser als zwischen den drei Plätzen.
 *  Stellschraube waagerecht: der Griff liegt quer und ändert eine Höhe (z. B. die Summen unter dem Preisspiegel). */
export function Griff(p: { titel: string; wert: number; min: number; max: number; werk: number; richtung: 1 | -1; onWert: (w: number) => void; onFertig: (w: number) => void; dezent?: boolean; waagerecht?: boolean;
  /** Stellschraube: schon unter 900 px Breite weg (die Teile stehen dort untereinander), sonst erst am Handy */
  nurBreit?: boolean }) {
  const klemmen = (w: number) => Math.max(p.min, Math.min(p.max, w));
  const ziehen = (e: PointerEvent) => {
    e.preventDefault();
    const pos = (m: PointerEvent) => (p.waagerecht ? m.clientY : m.clientX);
    const start = pos(e), w0 = p.wert, el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId); el.classList.add('zieht');
    const bewegen = (m: PointerEvent) => p.onWert(klemmen(w0 + (pos(m) - start) * p.richtung));
    ziehenAmFenster(bewegen, () => { el.classList.remove('zieht'); p.onFertig(p.wert); }, e);
  };
  const taste = (e: KeyboardEvent) => {
    const d = e.key === (p.waagerecht ? 'ArrowUp' : 'ArrowLeft') ? -16 : e.key === (p.waagerecht ? 'ArrowDown' : 'ArrowRight') ? 16 : 0;
    if (!d) return;
    e.preventDefault(); const w = klemmen(p.wert + d * p.richtung); p.onWert(w); p.onFertig(w);
  };
  return (
    <div class="griff-trenner" classList={{ dezent: !!p.dezent, 'nur-breit': !!p.nurBreit, waagerecht: !!p.waagerecht }} role="separator" aria-orientation={p.waagerecht ? 'horizontal' : 'vertical'} aria-label={p.titel} aria-valuenow={p.wert} aria-valuemin={p.min} aria-valuemax={p.max} tabindex="0"
      title={`Ziehen ändert die ${p.waagerecht ? 'Höhe' : 'Breite'} · Doppelklick: wie ab Werk`} onPointerDown={ziehen} onKeyDown={taste} onDblClick={() => { p.onWert(p.werk); p.onFertig(p.werk); }}><span>{p.waagerecht ? '⋯' : '⋮'}</span></div>
  );
}

/** Links oben: die Ansichten der App in Abschnitten, mit farbigem Symbol – Baustein Seitenliste. */
function Ansichtsliste(p: { reiter: Reiter[]; aktiv: string; onWahl: (id: string) => void; spruenge?: { titel: string; tun: () => void }[] }) {
  const abschnitte = (): SeitenAbschnitt[] => { const l: SeitenAbschnitt[] = (p.spruenge ?? []).map((s) => ({ titel: s.titel, schluessel: `sprung:${s.titel}`, eintraege: [], sprung: s.tun })); for (const r of p.reiter) { const t = r.abschnitt ?? ''; const e = { id: r.id, titel: r.titel, zeichen: r.zeichen, anzahl: r.anzahl }; const x = l.find((a) => a.schluessel === t); if (x) x.eintraege.push(e); else l.push({ schluessel: t, titel: r.abgesetzt ? `${t} – ${zustand()?.benutzer?.name ?? ''}` : t, eintraege: [e], abgesetzt: r.abgesetzt }); } return l; };
  return <Seitenliste name="Ansichten" abschnitte={abschnitte()} aktiv={p.aktiv} onWahl={p.onWahl} klappbar />;
}

// Kopf und Abfolge ausblenden (Entscheidung 01.12.2026, in allen Apps): die Heftzwecke oben rechts schaltet reihum –
// 0 alles da · 1 Kopfleiste weg · 2 auch die Abfolge-Leiste weg (nur in Apps mit Abfolge); die Menüleiste bleibt immer stehen.
// Ein weiterer Klick holt alles auf einmal zurück. Gemerkt je App und Gerät. Ausgeblendet erscheint das Weggeblendete, sobald die
// Maus an die Oberkante kommt – über dem Inhalt, nichts verschiebt sich; weg ist es, wenn die Maus es verlässt (nicht beim Tippen).
const OBEN_TEXT = ['Kopfleiste ausblenden – mehr Platz', 'Auch die Abfolge ausblenden – beide erscheinen, wenn die Maus an die Oberkante kommt', 'Kopfleiste und Abfolge wieder anheften'];
function obenSetzen(stufe: number) {
  const r = document.documentElement;
  if (stufe) r.dataset.oben = String(stufe); else delete r.dataset.oben;
  delete r.dataset.obenZeigen;
}
let obenBeobachtet = false;
function obenBeobachten() {
  if (obenBeobachtet) return; obenBeobachtet = true;
  let weg: ReturnType<typeof setTimeout> | undefined;
  document.addEventListener('mousemove', (e) => {
    const r = document.documentElement;
    if (!r.dataset.oben) return;
    if (e.clientY <= 6 && !r.dataset.obenZeigen) {
      clearTimeout(weg); r.dataset.obenZeigen = '1';
      requestAnimationFrame(() => r.style.setProperty('--kopf-h', `${(document.querySelector('.kopf') as HTMLElement | null)?.offsetHeight ?? 0}px`));
      return;
    }
    if (!r.dataset.obenZeigen) return;
    // Eingeblendet stehen Kopf und Menüband fest (position: fixed) – offsetParent ist dann leer, deshalb nach der Größe fragen.
    // Was aus ihnen aufklappt (Menüs, Auswahllisten), gehört dazu: darüber bleiben beide stehen.
    if ((e.target as Element | null)?.closest?.('.kopf, .abfolge, [role=menu], .auswahlliste-fenster')) { clearTimeout(weg); return; }
    const unten = Math.max(...[...document.querySelectorAll<HTMLElement>('.kopf, .abfolge')].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect().bottom), 0);
    if (e.clientY <= unten + 12) { clearTimeout(weg); return; }
    const tippen = (document.activeElement as HTMLElement | null)?.closest('.kopf, .abfolge') && (document.activeElement as HTMLElement).matches('input, textarea');
    if (!tippen) { clearTimeout(weg); weg = setTimeout(() => delete r.dataset.obenZeigen, 350); }
  });
}

const HEFT_GROESSE = 18;   // eine Größe für alle Heftzwecken

export function Rahmen(p: {
  schluessel: string;                       // merkt sich je Ansicht, was zugeklappt ist
  breiteJe?: string;                        // die Breiten links/rechts gemerkt unter diesem Schlüssel statt je Ansicht (z. B. eine App mit Abfolge: in jeder Stufe gleich, 18.12.2026)
  rechtsWerk?: number;                      // Stellschraube: Breite der Details ab Werk (z. B. die Rechnungskarte breit wie bisher)
  kopf?: JSX.Element;                       // über Abfolge und Menüleiste: was die ganze Ansicht betrifft (z. B. das gewählte LV)
  abfolge?: { schritte: Schritt[]; aktiv: string; hier?: string; onWahl?: (id: string) => void };
  knoepfe?: Knopf[]; menueMitte?: JSX.Element; menueMitteTitel?: string;
  unterMenue?: JSX.Element;                 // unter der Menüleiste (Dialoge, Umfang „Dieses Projekt / Alle“)
  linksOben?: () => JSX.Element;            // oben in der Gliederung, steht still beim Rollen – z. B. die Auswahl der Version
  baum?: JSX.Element; baumTitel?: string;
  baumZuerst?: boolean;                     // Baum bzw. eigene Darstellung links über den Ansichten der App
  inhalt: JSX.Element;
  details?: JSX.Element; detailsTitel?: string;
  /** Stellschraube: die Reiter der rechten Seite (ohne „Details“) – zugeklappt steht je Reiter eine Lasche an der Schiene (wie im alten Portal, 08.12.2026) */
  detailsReiter?: { titel: string[]; wahl: () => string | null | undefined; onWahl: (t: string | null) => void };
  detailsHinweis?: string;                  // ohne Details: was rechts zu tun ist (am großen Bildschirm; rechts bleibt so immer da)
  steuer?: (s: RahmenSteuer) => void;
}) {
  const app = useContext(AppUmgebung);
  const ansichten = () => app?.reiter() ?? [];
  // Die Heftzwecke gilt für die ganze Seitenleiste – in allen Ansichten und Apps gleich, nicht je Reiter
  const merk = (seite: string) => `bp_rahmen_${seite}`;
  const lies = (seite: string) => holenText(merk(seite)) === 'zu';
  const [linksZu, setLinksZuRoh] = createSignal(lies('links'));
  const [rechtsZu, setRechtsZuRoh] = createSignal(lies('rechts'));
  const [baumAmHandy, setBaumAmHandy] = createSignal(false);
  const setze = (seite: string, setter: (b: boolean) => void) => (zu: boolean) => { setter(zu); merkenText(merk(seite), zu ? 'zu' : 'auf'); };
  const setLinksZu = setze('links', setLinksZuRoh), setRechtsZu = setze('rechts', setRechtsZuRoh);
  // Heftzwecke wie im bisherigen Bauportal: „zu“ heißt gelöst – dann blendet sich die Seite aus und gleitet bei Bedarf über den Inhalt
  const [linksSchwebt, setLinksSchwebt] = createSignal(false), [rechtsSchwebt, setRechtsSchwebt] = createSignal(false);
  // Breite links und rechts: am Griff ⋮ zwischen den Plätzen ziehen (Doppelklick: wie ab Werk) – gemerkt je Ansicht (oder unter breiteJe)
  const breiteMerk = (seite: string) => `bp_rahmen_${p.breiteJe ?? p.schluessel}_breite_${seite}`;
  const zahl = (seite: string, d: number) => Number(holenText(breiteMerk(seite))) || d;
  const [linksBreite, setLinksBreite] = createSignal(zahl('links', LINKS));
  const [rechtsBreite, setRechtsBreite] = createSignal(zahl('rechts', p.rechtsWerk ?? RECHTS));
  const breiteMerken = (seite: string, w: number) => { merkenText(breiteMerk(seite), String(Math.round(w))); };

  // Am Handy stehen die Plätze nacheinander: der Baum ist dort ein eigener Schritt, unabhängig vom Zuklappen am großen Bildschirm.
  const schmal = handy;
  // Details als bewegliches Fenster (wie bisher: jeder Bereich rechts ließ sich abdocken): rechts frei, die Details schweben über der Seite
  // gemerkt je App (08.12.2026): in der Türliste gelöst heißt nicht, dass die Details auch im LV oder in den Adressen fehlen
  const freiMerk = `bp_rahmen_${p.schluessel.split('.')[0]}_rechts_frei`;
  const [rechtsFrei, setRechtsFreiRoh] = createSignal(holenText(freiMerk) === 'ja');
  const setRechtsFrei = (an: boolean) => { setRechtsFreiRoh(an); merkenText(freiMerk, an ? 'ja' : 'nein'); };
  const rechtsWeg = () => (rechtsZu() || rechtsFrei()) && !schmal();   // am Handy gibt es kein Zuklappen: Details sind dort ein eigener Schritt
  // zeigt ein bewegliches Fenster die Karte (z. B. „Eigenschaften“ einer Position), steht dasselbe nicht noch einmal rechts (Wunsch 12.12.2026) –
  // die rechte Seite ist so lange weg und kommt danach so zurück, wie sie war (angeheftet oder im Ausblendmodus): an rechtsZu ändert sich nichts
  const verdeckt = () => !!karteImFenster()?.schwebend && !schmal();
  // Am Handy (wie im bisherigen Bauportal): der Hauptknopf „Neu“ wandert als ＋ in die Leiste unten – nur in Apps, die dort alles können;
  // in Apps zum Ansehen mit Handgriffen gibt es dort nichts Neues anzulegen.
  const plusDa = () => schmal() && ['voll', 'eigen'].includes(handystufe());
  createEffect(() => { const l = p.knoepfe ?? [], h = l.find((k) => k.handyPlus && !k.gesperrt) ?? l.find((k) => k.haupt && !k.gesperrt); setHandyPlus(plusDa() && h ? { titel: h.titel, tun: () => h.tun(new MouseEvent('click')) } : null); });
  onCleanup(() => setHandyPlus(null));
  // Am Handy nur zum Ansehen (wie im bisherigen Bauportal): keine Befehle – nur die Reiter der Ansichten bleiben
  const knoepfe = (): Knopf[] => nurAnsehen() ? [] : [
    ...(p.knoepfe ?? []).filter((k) => !k.nurHandy).filter((k) => !schmal() || !(k.haupt || k.gruppe === 'Neu') || (!plusDa() && handystufe() !== 'ansicht')),
    // Links ein-/ausblenden: am Rechner über die Heftzwecke des Bereichs (kein eigener Knopf – 27.11.2026); am Handy der einzige Weg zum Baum
    ...(schmal() && (p.baum || ansichten().length > 1) ? [{ titel: p.baumTitel ?? 'Links', zeichen: 'gliederung', gruppe: 'Ansicht', an: baumAmHandy(), tun: () => setBaumAmHandy(!baumAmHandy()) }] : []),
  ];
  const linksTitel = () => ansichten().find((a) => a.id === app?.aktiv())?.titel ?? p.baumTitel ?? 'Gliederung';
  // Alle Heftzwecken gleich groß (Bereiche links und rechts, Kopf und Menüleiste)
  const heftzwecke = (zu: () => boolean, setZu: (b: boolean) => void, schwebt: (b: boolean) => void) => (
    <button type="button" class="heftzwecke" classList={{ geloest: zu() }} aria-pressed={!zu()} aria-label={zu() ? 'Anheften' : 'Lösen – blendet sich aus'} title={zu() ? 'Anheften' : 'Lösen – blendet sich aus und erscheint, wenn die Maus an den Rand kommt'}
      onClick={(e) => { e.stopPropagation(); setZu(!zu()); schwebt(false); }}><Zeichen name={zu() ? 'loesen' : 'anheften'} groesse={HEFT_GROESSE} /></button>
  );
  // rechts neben der Heftzwecke: als bewegliches Fenster lösen bzw. im Fenster wieder andocken
  const loesenKnopf = () => (
    <button type="button" class="heftzwecke nur-breit-flex" aria-label={rechtsFrei() ? 'Wieder rechts andocken' : 'Als bewegliches Fenster lösen'} title={rechtsFrei() ? 'Wieder rechts andocken' : 'Als bewegliches Fenster lösen – frei verschieben, Größe an der Ecke'}
      onClick={(e) => { e.stopPropagation(); setRechtsFrei(!rechtsFrei()); setRechtsSchwebt(false); }}><Zeichen name={rechtsFrei() ? 'andocken' : 'abdocken'} groesse={HEFT_GROESSE} /></button>);
  // gelöst steht die rechte Seite als bewegliches Fenster über der Seite – mit „Loslösen“ daneben auch außerhalb des Browsers (baukasten/hinausknopf)
  // angedockt dazu ⧉: gleich als freies Fenster neben den Browser (Wunsch 12.12.2026) – „Zurück zum Tab“ dockt dann wieder an
  const [gleichHinaus, setGleichHinaus] = createSignal<Loesart | undefined>();
  const heftzweckeRechts = () => <><Show when={rechtsFrei()} fallback={<HinausKnopf hinaus={(art) => { setGleichHinaus(art); setRechtsFrei(true); setRechtsSchwebt(false); queueMicrotask(() => setGleichHinaus(undefined)); }} />}><HinausKnopfDesFensters /></Show>{loesenKnopf()}<Show when={!rechtsFrei()}>{heftzwecke(rechtsZu, setRechtsZu, setRechtsSchwebt)}</Show></>;
  p.steuer?.({ detailsZeigen: () => { if (rechtsZu() && !rechtsFrei()) setRechtsSchwebt(true); }, detailsZuklappen: () => { setRechtsZu(true); setRechtsSchwebt(false); }, heftzweckeRechts });
  const linksInhalt = () => (<>
    <div class="platz-kopf nur-breit-flex"><span>{p.baumTitel ?? ''}</span>{heftzwecke(linksZu, setLinksZu, setLinksSchwebt)}</div>
    {p.linksOben?.()}
    <div class="platz-rollen" ref={(el) => { const k = p.schluessel.split('.')[0]!; queueMicrotask(() => { el.scrollTop = LINKS_GEROLLT.get(k) ?? 0; }); el.addEventListener('scroll', () => LINKS_GEROLLT.set(k, el.scrollTop), { passive: true }); }}>
      <Show when={p.baumZuerst}>{p.baum}</Show>
      <Show when={ansichten().length > 1}><Ansichtsliste reiter={ansichten()} aktiv={app!.aktiv()} onWahl={app!.onReiter} spruenge={app!.spruenge?.()} /></Show>
      <Show when={!p.baumZuerst}>{p.baum}</Show>
    </div>
  </>);
  // Zugeklappt (Entscheidung 01.12.2026, wie im alten Portal): links eine Leiste nur mit den Symbolen der Ansichten; mit der Maus darüber
  // (irgendwo) gleitet der ganze Bereich auf, oben bündig mit der Leiste; ohne Ansichten der Name senkrecht. Rechts eine Leiste mit „Details“ senkrecht (später z. B. „Vorschau“).
  // Oben die Heftzwecke zum Anheften; über dem Namen gleitet der Bereich wie bisher über den Inhalt.
  const SchieneLinks = () => (
    <nav class="schiene links" aria-label={`${linksTitel()} – zugeklappt`} onMouseEnter={() => setLinksSchwebt(true)} onMouseLeave={(e) => verlassen(e, () => setLinksSchwebt(false), '.platz-links.schwebend')}>
      {heftzwecke(linksZu, setLinksZu, setLinksSchwebt)}
      <Show when={ansichten().length > 1} fallback={<button type="button" class="schiene-senk" title="Einblenden" onMouseEnter={() => setLinksSchwebt(true)} onClick={() => setLinksSchwebt(true)}><span>{linksTitel()}</span></button>}>
        <For each={ansichten()}>{(r, i) => <>
          <Show when={i() > 0 && (r.abschnitt ?? '') !== (ansichten()[i() - 1]!.abschnitt ?? '')}><hr /></Show>
          <button type="button" class="schiene-knopf" classList={{ an: r.id === app?.aktiv() }} title={r.titel} aria-label={r.titel} aria-current={r.id === app?.aktiv() ? 'page' : undefined} onClick={() => app?.onReiter(r.id)}>
            <span class="ansichten-zeichen" style={{ background: FARBEN[i() % FARBEN.length] }}>{r.zeichen && istZeichen(r.zeichen) ? <Zeichen name={r.zeichen} groesse={17} /> : r.titel.slice(0, 1)}</span></button></>}</For>
      </Show>
    </nav>);
  const SchieneRechts = () => (
    <nav class="schiene rechts" aria-label="Details – zugeklappt" onMouseLeave={(e) => verlassen(e, () => setRechtsSchwebt(false), '.platz-rechts.schwebend')}>
      {heftzwecke(rechtsZu, setRechtsZu, setRechtsSchwebt)}
      <Show when={p.detailsReiter} fallback={
        <button type="button" class="schiene-senk an" title="Einblenden" onMouseEnter={() => setRechtsSchwebt(true)} onClick={() => setRechtsSchwebt(true)}><span>{p.detailsTitel ?? 'Details'}</span></button>}>{(r) => (
        <For each={[null, ...r().titel]}>{(t) => { const zeigen = () => { r().onWahl(t); setRechtsSchwebt(true); };
          return <button type="button" class="schiene-senk lasche" classList={{ an: (r().wahl() ?? null) === t }} title={`${t ?? 'Details'} einblenden`} onMouseEnter={zeigen} onClick={zeigen}><span>{t ?? 'Details'}</span></button>; }}</For>)}
      </Show>
    </nav>);
  // Beim Öffnen einer Ansicht kommen die Details ein Bild später (Geschwindigkeit, 19.12.2026: der Wechsel der Ansicht soll in einem Bild
  // stehen – die Detailkarte war bis zu einem Drittel davon); der Platz rechts steht sofort, es springt nichts. Spätere Wechsel der Auswahl sofort.
  const [detailsDa, setDetailsDa] = createSignal(false);
  onMount(() => { const r = requestAnimationFrame(() => setDetailsDa(true)); onCleanup(() => cancelAnimationFrame(r)); });
  const rechtsInhalt = () => (!detailsDa() ? undefined : p.details ?? (
    <Kartenrahmen klasse="karte-hinweis" label="Details" titel="Details" heftzwecke={heftzweckeRechts()}>
      <p class="still-text">{p.detailsHinweis}</p>
    </Kartenrahmen>));
  // Kopf und Menüband: Stufe je App (erster Teil des Schlüssels)
  const obenMerk = () => `bp.oben.${p.schluessel.split('.')[0]}`;
  const [oben, setOben] = createSignal(0);
  createEffect(() => { const s = Math.min(2, Math.max(0, Number(holenText(obenMerk())) || 0)); setOben(s); obenSetzen(s); obenBeobachten(); });
  onCleanup(() => obenSetzen(0));
  const obenText = () => (oben() === 1 && !p.abfolge ? 'Kopfleiste wieder anheften' : OBEN_TEXT[oben()]);
  // ohne Abfolge gibt es nur „Kopfleiste weg“ und zurück
  const obenWeiter = () => { const s = oben() === 0 ? 1 : oben() === 1 && p.abfolge ? 2 : 0; setOben(s); obenSetzen(s); merkenText(obenMerk(), String(s)); };
  return (
    <div class="rahmen">
      {p.kopf}
      <Show when={p.abfolge}>{(a) => <Abfolgeleiste schritte={a().schritte} aktiv={a().aktiv} hier={a().hier} onWahl={a().onWahl} />}</Show>
      <Menueleiste rueckgaengig={nurAnsehen() ? undefined : app?.rueckgaengig} reiter={app?.reiter()} aktiv={app?.aktiv()} onReiter={app?.onReiter} knoepfe={knoepfe()}
        ende={<button type="button" class="heftzwecke oben-heftzwecke nur-breit-flex" classList={{ geloest: oben() !== 0 }} aria-label={obenText()} title={obenText()} onClick={obenWeiter}>
          <Zeichen name={oben() === 0 ? 'anheften' : 'loesen'} groesse={HEFT_GROESSE} />
        </button>} mitteTitel={p.menueMitteTitel}>{p.menueMitte}</Menueleiste>
      <Show when={nurAnsehen()}><HandyHinweis /></Show>
      {p.unterMenue}
      <div class="plaetze" classList={{ 'mit-details': !!p.details && !rechtsWeg(), 'baum-offen': baumAmHandy() }}
        style={{ '--links-breite': `${linksBreite()}px`, '--rechts-breite': `${rechtsBreite()}px` }}>
        <Show when={p.baum || p.linksOben || ansichten().length > 1}>
          <Show when={!linksZu() || baumAmHandy()} fallback={<SchieneLinks />}>
            <aside class="platz-links" aria-label={p.baumTitel ?? 'Gliederung'} onClick={() => setBaumAmHandy(false)}>{linksInhalt()}</aside>
            <Griff titel={`Breite ${p.baumTitel ?? 'Gliederung'}`} wert={linksBreite()} min={160} max={520} werk={LINKS} richtung={1} onWert={setLinksBreite} onFertig={(w) => breiteMerken('links', w)} />
          </Show>
          <Show when={linksZu() && linksSchwebt() && !schmal()}>
            <aside class="platz-links schwebend" aria-label={p.baumTitel ?? 'Gliederung'} onMouseLeave={(e) => verlassen(e, () => setLinksSchwebt(false), '.schiene.links')}>{linksInhalt()}</aside>
          </Show>
        </Show>
        <section class="platz-mitte">{app?.ueberInhalt?.()}{p.inhalt}</section>
        <Show when={(p.details || (p.detailsHinweis && !schmal())) && !verdeckt()}>
          <Show when={!rechtsWeg()} fallback={<Show when={!rechtsFrei()}><SchieneRechts /></Show>}>
            <Griff titel="Breite der Details" wert={rechtsBreite()} min={280} max={1000} werk={p.rechtsWerk ?? RECHTS} richtung={-1} onWert={setRechtsBreite} onFertig={(w) => breiteMerken('rechts', w)} />
            <div class="platz-rechts">{rechtsInhalt()}</div>
          </Show>
          <Show when={rechtsFrei() && !schmal()}>
            {/* gelöst mindestens 660 px breit (Wunsch 07.12.2026): die Felder einer Karte haben Platz; ab 900 px (an der Ecke gezogen) steht ein Ergebnis wie die Fensteransicht links daneben */}
            <Schwebefenster titel={p.detailsTitel ?? 'Details'} kopfAusInhalt schluessel="details" breite={Math.max(rechtsBreite(), 660)} hoehe={560} onZu={() => setRechtsFrei(false)}
              gleichHinaus={gleichHinaus()} onHereinholen={() => setRechtsFrei(false)}>
              <div class="details-frei">{rechtsInhalt()}</div>
            </Schwebefenster>
          </Show>
          <Show when={rechtsWeg() && !rechtsFrei() && rechtsSchwebt()}>
            <div class="platz-rechts schwebend" onMouseLeave={(e) => verlassen(e, () => setRechtsSchwebt(false), '.schiene.rechts')}>{rechtsInhalt()}</div>
          </Show>
        </Show>
      </div>
    </div>
  );
}

/** Am Handy nur ansehen (wie bisher): Hinweis oben und „Link an mich senden“ – die Adresse dieser Stelle als Mail an mich, am Rechner weiter. */
function HandyHinweis() {
  const [gesendet, setGesendet] = createSignal(''), [laeuft, setLaeuft] = createSignal(false);
  const senden = async () => {
    setLaeuft(true);
    try { setGesendet((await ruf<{ an: string }>('/api/handy/link', { url: location.href, titel: document.title })).an); }
    catch (e) { hinweis(`Nicht gesendet: ${(e as Error).message}`, { art: 'fehler' }); }
    finally { setLaeuft(false); }
  };
  return (
    <p class="handy-hinweis" role="note">
      <span>{handystufe() === 'keine' ? 'Diese App am Rechner öffnen.' : 'Am Handy nur zum Ansehen – bearbeiten am Rechner.'}</span>
      <button type="button" class="knopf klein" disabled={laeuft() || !!gesendet()} onClick={senden}>{gesendet() ? `✓ gesendet an ${gesendet()}` : 'Link an mich senden'}</button>
    </p>
  );
}
