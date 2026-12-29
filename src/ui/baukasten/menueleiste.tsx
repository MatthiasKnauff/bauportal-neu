// Baustein „Menüleiste“: ein Band wie im bisherigen Bauportal – Knöpfe mit Symbol über dem Text, in Gruppen mit kleiner
// Überschrift. Ganz links immer RÜCKGÄNGIG, in der Mitte die Suche der Ansicht (FINDEN), rechts Ausgabe und Teilen.
// Für jede App gleich aufgebaut. Am Handy eine Zeile (29.11.2026): links die Ansicht als Auswahl („Berichte ▾“), Zurück, die
// Knöpfe mit amHandy, die Lupe – alles Weitere in „⋯“ (Kontextmenü, höchstens 9 Punkte).
import { HOECHSTENS, zeigeMenue, zeigeMenueUnter, type Menuepunkt } from './kontextmenue';
import { handy } from '../unterbau/geraet';
import { For, Show, createEffect, createSignal, on, onCleanup, onMount, type JSX } from 'solid-js';
import { Zeichen, istZeichen } from './zeichen';

export interface Reiter { id: string; titel: string; abschnitt?: string; zeichen?: string; abgesetzt?: boolean; anzahl?: number /* Zahl in der Liste links */ }
export interface Rueckgaengig { zurueck: () => boolean; vor: () => boolean; onZurueck: () => void; onVor: () => void;
  /** wie bisher „▾ n“: so viele Schritte gibt es zurück, die letzten (neueste zuerst) und bis zu welchem zurück */
  zahl?: () => number; letzte?: (n: number) => string[]; onBis?: (n: number) => void;
  aeltere?: () => void }   // „Ältere Stände …“ am Ende der Liste (Verlauf aller Einträge der Ansicht)
export interface Knopf {
  titel: string; tun: (e: MouseEvent) => void;   // das Ereignis z. B. für ein Menü am Knopf
  zeichen?: string;            // Symbol (Baustein Zeichen)
  gruppe?: string;             // Überschrift der Gruppe, z. B. „Neu“, „Ansicht“, „Ausgabe“
  rechts?: boolean;            // hinter der Suche (Ausgabe, Teilen)
  haupt?: boolean; gesperrt?: boolean; an?: boolean;   // an = eingeschaltet (z. B. Kacheln statt Tabelle)
  hilfe?: string;              // Tooltip statt des Titels – z. B. warum ein Knopf gerade grau ist
  rot?: boolean;               // in Rot (Löschen) – wie im bisherigen Bauportal
  handyPlus?: boolean;         // am Handy das ＋ unten in der Leiste (sonst der Hauptknopf)
  nurHandy?: boolean;          // nur am Handy (dort ohnehin unten als ＋) – nicht in der Menüleiste
  amHandy?: boolean | 'betont'; // am Handy sichtbar in der Leiste (sonst dort in „⋯“) – nur was man unterwegs ständig braucht; betont: gefüllt mit Text (wie bisher „PDF“)
  handyLinks?: boolean;        // nur am Handy: steht links statt „Ansicht ▾“ (mit inhalt, z. B. die Wahl des Berichts) – Ansicht und Zurück wandern dann in „⋯“
  inhalt?: () => JSX.Element;  // statt eines Knopfs ein eigenes Element in der Gruppe (z. B. die Fortschrittsstufen im Bauzeitenplan); tun bleibt dann ungenutzt
}

/** Knöpfe zu Gruppen zusammenfassen – alle mit derselben Überschrift bilden eine Gruppe, an der Stelle ihres ersten Knopfs
 *  (z. B. „Datei“: Import vom Modul, Excel und Drucken von der Ansicht). Ohne Überschrift nur aufeinanderfolgende. */
function gruppen(k: Knopf[]): { titel: string; knoepfe: Knopf[] }[] {
  const aus: { titel: string; knoepfe: Knopf[] }[] = [];
  for (const x of k) { const t = x.gruppe ?? ''; const g = t ? aus.find((y) => y.titel === t) : aus[aus.length - 1]?.titel === '' ? aus[aus.length - 1] : undefined; if (g) g.knoepfe.push(x); else aus.push({ titel: t, knoepfe: [x] }); }
  return aus;
}

/** In der Gruppe „Neu“ trägt jedes Symbol ein kleines ＋ (außer es ist selbst eins) – wie im bisherigen Bauportal. */
const NEU = /^Neu\b/;
function Bandknopf(p: { k: Knopf; neu?: boolean }) {
  if (p.k.inhalt) return <div class="band-eigen" title={p.k.titel}>{p.k.inhalt()}</div>;
  return (
    <button type="button" class="band-knopf" classList={{ haupt: p.k.haupt, an: p.k.an, rot: p.k.rot, 'band-neu': p.neu && p.k.zeichen !== 'neu', betont: p.k.amHandy === 'betont' }} disabled={p.k.gesperrt} aria-label={p.k.titel} aria-pressed={p.k.an === undefined ? undefined : p.k.an}
      title={p.k.hilfe ?? p.k.titel} onClick={(e) => p.k.tun(e)}>
      <Show when={p.k.zeichen && istZeichen(p.k.zeichen)} fallback={<span class="band-zeichen-text">{p.k.zeichen ?? ''}</span>}><Zeichen name={p.k.zeichen as never} groesse={20} /></Show>
      <span class="band-text">{p.k.titel}</span>
    </button>
  );
}
function Gruppe(p: { titel: string; children: JSX.Element; class?: string }) {
  return <div class={`band-gruppe ${p.class ?? ''}`} role="group" aria-label={p.titel || undefined}><div class="band-inhalt">{p.children}</div><Show when={p.titel}><div class="band-titel">{p.titel}</div></Show></div>;
}

type MenueleisteP = { rueckgaengig?: Rueckgaengig; reiter?: Reiter[]; aktiv?: string; onReiter?: (id: string) => void; knoepfe?: Knopf[]; children?: JSX.Element; mitteTitel?: string; ende?: JSX.Element };   // ende: ganz rechts (Heftzwecke); mitteTitel: Name der Mitte (ab Werk „Finden“)
// Die Knöpfe, die gerade zu sehen sind (29.12.2026, KI-Gespräch: „drück auf Drucken“) – die Leiste sagt es selbst, niemand sucht sie auf der Seite
const leisten = new Set<() => Knopf[]>();
export const sichtbareKnoepfe = (): Knopf[] => [...leisten].flatMap((l) => l()).filter((k) => !k.inhalt && !k.gesperrt && (handy() || !k.nurHandy));
export function Menueleiste(p: MenueleisteP) {
  const meine = () => p.knoepfe ?? []; leisten.add(meine); onCleanup(() => leisten.delete(meine));
  return <Show when={handy()} fallback={<Band {...p} />}><HandyLeiste {...p} /></Show>;
}

/** Mehr als 9 Punkte: nach Überschrift (Gruppe bzw. Abschnitt) in Untermenüe – so bleibt jedes Menü bei höchstens 9. */
function gebuendelt(l: { gruppe: string; punkt: Menuepunkt }[]): Menuepunkt[] {
  if (l.length <= HOECHSTENS) return l.map((x) => x.punkt);
  const aus: Menuepunkt[] = [];
  for (const x of l) { if (!x.gruppe) { aus.push(x.punkt); continue; } const g = aus.find((y) => y.titel === x.gruppe && y.unter); if (g) g.unter!.push(x.punkt); else aus.push({ titel: x.gruppe, unter: [x.punkt] }); }
  return aus.map((y) => (y.unter?.length === 1 ? y.unter[0]! : y));
}

/** Am Handy: eine Zeile – Ansicht ▾ · wenige Knöpfe · Lupe · ⋯ (↶ steht oben im Kopf) (wie im bisherigen Bauportal „Kontakte ▾“ und „»“). */
function HandyLeiste(p: MenueleisteP) {
  let mitte: HTMLDivElement | undefined, mehrKnopf!: HTMLButtonElement;
  const [suche, setSuche] = createSignal(false);       // die Mitte enthält ein Suchfeld → nur die Lupe, das Feld klappt auf
  const [sucheAuf, setSucheAuf] = createSignal(false);
  const [gesucht, setGesucht] = createSignal(false);   // im Suchfeld steht etwas – die Lupe zeigt es an
  const pruefen = () => { const f = mitte?.querySelector('input'); setSuche(!!f); setGesucht(!!f?.value); };
  onMount(() => { if (!mitte) return; pruefen(); const mo = new MutationObserver(pruefen); mo.observe(mitte, { childList: true, subtree: true }); mitte.addEventListener('input', pruefen);
    // das Suchfeld bleibt offen, solange etwas darin steht (man sieht, wonach gefiltert ist) – leer klappt es beim Verlassen wieder zur Lupe;
    // wohin der Fokus geht, sagt das Ereignis selbst (relatedTarget)
    mitte.addEventListener('focusout', (e) => { pruefen(); if (!gesucht() && !mitte!.contains(e.relatedTarget as Node | null)) setSucheAuf(false); }); onCleanup(() => mo.disconnect()); });
  const aufmachen = () => { setSucheAuf(true); queueMicrotask(() => mitte?.querySelector('input')?.focus()); };
  const linksEigen = () => (p.knoepfe ?? []).find((k) => k.handyLinks && k.inhalt);
  const sichtbar = () => (p.knoepfe ?? []).filter((k) => !k.nurHandy && !k.handyLinks && (k.amHandy || k.inhalt));
  const imMehr = () => (p.knoepfe ?? []).filter((k) => !k.nurHandy && !k.handyLinks && !k.amHandy && !k.inhalt);
  const punkt = (k: Knopf): Menuepunkt => ({ titel: k.titel, gefahr: k.rot, gesperrt: k.gesperrt, an: k.an,
    tun: () => { const r = mehrKnopf.getBoundingClientRect(); k.tun(new MouseEvent('click', { clientX: r.left, clientY: r.bottom })); } });
  const mehrPunkte = (): Menuepunkt[] => {
    const l: { gruppe: string; punkt: Menuepunkt }[] = [];
    // links steht etwas Eigenes: die Ansichten stehen dann vorn im Menü (Rückgängig steht am Handy oben im Kopf, wie bisher)
    if (linksEigen() && (p.reiter?.length ?? 0) > 1) l.push({ gruppe: '', punkt: { titel: 'Ansicht', unter: ansichten() } });
    for (const k of imMehr()) l.push({ gruppe: k.gruppe ?? '', punkt: punkt(k) });
    return gebuendelt(l);
  };
  const ansichten = (): Menuepunkt[] => gebuendelt((p.reiter ?? []).map((r) => ({ gruppe: r.abschnitt ?? '', punkt: { titel: r.titel, an: r.id === p.aktiv, tun: () => p.onReiter?.(r.id) } })));
  return (
    <div class="menueleiste menueleiste-handy" classList={{ 'suche-auf': sucheAuf() }} role="toolbar" aria-label="Menüleiste">
      {/* keyed: neu gezeichnet, sobald die App einen neuen Knopf schickt (Fehler 15.12.2026 – „k().inhalt!()“ übersetzt Solid zu einer einmal
          festgehaltenen Funktion: die Berichtswahl am Handy blieb auf dem ersten Bericht stehen) */}
      <Show when={linksEigen()} keyed>{(k) => <div class="mh-links" title={k.titel}>{k.inhalt!()}</div>}</Show>
      <Show when={!linksEigen() && (p.reiter?.length ?? 0) > 1}>
        <button type="button" class="mh-ansicht" aria-haspopup="menu" aria-label="Ansicht wählen" onClick={(e) => zeigeMenueUnter(e.currentTarget, ansichten())}>
          <span>{p.reiter!.find((r) => r.id === p.aktiv)?.titel ?? 'Ansicht'}</span> ▾</button>
      </Show>
      <span class="mh-luecke" />
      <For each={sichtbar()}>{(k) => <Bandknopf k={k} />}</For>
      <Show when={p.children}>
        <div class="menue-mitte mh-mitte" classList={{ 'mh-versteckt': suche() && !sucheAuf() }} ref={mitte}>{p.children}</div>
        {/* die Suche ist am Handy der häufigste Weg (Wunsch 06.12.2026: auffälliger) – ein breites Feld „Suchen“ statt nur der Lupe */}
        <Show when={suche() && !sucheAuf()}>
          <button type="button" class="mh-suchen" classList={{ an: gesucht(), klein: !!linksEigen() }} aria-label="Suchen" title="Suchen" onClick={aufmachen}>
            <Zeichen name="suche" groesse={20} /><span>{gesucht() ? 'Gefiltert …' : 'Suchen'}</span></button>
        </Show>
      </Show>
      <Show when={mehrPunkte().length}>
        <button type="button" class="band-knopf mh-mehr" ref={mehrKnopf} aria-label="Weitere Befehle" title="Weitere Befehle" aria-haspopup="menu" onClick={(e) => zeigeMenueUnter(e.currentTarget, mehrPunkte())}>⋯</button>
      </Show>
    </div>
  );
}

function Band(p: MenueleisteP) {
  const links = () => (p.knoepfe ?? []).filter((k) => !k.rechts && !k.handyLinks), rechts = () => (p.knoepfe ?? []).filter((k) => k.rechts && !k.handyLinks);
  // Reicht der Platz nicht – wie im bisherigen Bauportal: erst kleiner Text unter den Symbolen, dann nur Symbole (Text als Hinweis),
  // dann wandern die hinteren Gruppen links in „»“ (aufklappen). Nie waagerecht rollen. Gemerkt wird, wie breit die Leiste in der
  // größeren Form war; erst wenn wieder so viel Platz ist, kehrt sie zurück. Stufe 3 + n: n Gruppen in „»“.
  const [stufe, setStufe] = createSignal(0);
  const [mehrAuf, setMehrAuf] = createSignal<{ x: number; y: number } | null>(null);
  const bedarf: number[] = [];
  let leiste!: HTMLDivElement;
  const linkeGruppen = () => gruppen(links().filter((k) => !k.nurHandy));
  const weg = () => Math.max(0, Math.min(stufe() - 2, linkeGruppen().length - 1));
  const hoechste = () => 2 + Math.max(0, linkeGruppen().length - 1);
  const pruefen = () => {
    const frei = leiste.clientWidth;
    if (stufe() < hoechste() && leiste.scrollWidth > frei + 1) { bedarf[stufe()] = leiste.scrollWidth; setStufe(stufe() + 1); queueMicrotask(pruefen); }
    else if (stufe() > 0 && frei >= (bedarf[stufe() - 1] ?? Infinity)) { setStufe(stufe() - 1); queueMicrotask(pruefen); }
  };
  // andere Knöpfe (z. B. eine andere Arbeitsweise mit wenigen Knöpfen): der gemerkte Bedarf gilt nicht mehr – neu messen, von der vollen Form aus
  createEffect(on(() => (p.knoepfe ?? []).map((k) => `${k.gruppe ?? ''}:${k.titel}`).join('|'), () => { bedarf.length = 0; setStufe(0); queueMicrotask(pruefen); }, { defer: true }));
  const sichtbar = () => linkeGruppen().slice(0, linkeGruppen().length - weg()), imMehr = () => linkeGruppen().slice(linkeGruppen().length - weg());
  // Neu messen, wenn die Leiste oder eine ihrer Gruppen die Größe ändert (20.12.2026): der ResizeObserver meldet nach der ohnehin fälligen
  // Layout-Berechnung des Browsers – vorher maß ein MutationObserver nach jeder Änderung in der Leiste (jeder Klick, der einen Knopf sperrt)
  // und erzwang damit eine zusätzliche Layout-Berechnung der ganzen Seite (bei 2000 Zeilen ~9 ms je Klick). Neue Gruppen werden mit beobachtet.
  onMount(() => { const ro = new ResizeObserver(pruefen); ro.observe(leiste); const beobachten = () => { for (const c of leiste.children) ro.observe(c); };
    beobachten(); const mo = new MutationObserver(beobachten); mo.observe(leiste, { childList: true }); onCleanup(() => { ro.disconnect(); mo.disconnect(); }); });
  return (
    <div class="menueleiste" ref={leiste} classList={{ 'band-klein': stufe() === 1, 'band-kompakt': stufe() >= 2 }} role="toolbar" aria-label="Menüleiste">
      <Show when={p.rueckgaengig}>{(r) => (
        <Gruppe titel="Rückgängig" class="band-verlauf">
          <Bandknopf k={{ titel: 'Zurück', zeichen: 'zurueck', gesperrt: !r().zurueck(), tun: r().onZurueck }} />
          <Bandknopf k={{ titel: 'Wieder', zeichen: 'wieder', gesperrt: !r().vor(), tun: r().onVor }} />
          <Show when={r().letzte}>
            <button type="button" class="band-schritte" aria-label="Letzte Schritte" title="Letzte Schritte – bis zu einem zurück" disabled={!r().zahl?.() && !r().aeltere} aria-haspopup="menu"
              onClick={(e) => { const l = r().letzte!(r().aeltere ? HOECHSTENS - 1 : HOECHSTENS);
                zeigeMenue(e, [...l.map((t, i) => ({ titel: i ? `${t} (und ${i} danach)` : t, tun: () => r().onBis!(i + 1) })), ...(r().aeltere ? [{ titel: 'Ältere Stände …', tun: r().aeltere }] : [])]); }}>▾<small>{r().zahl?.() ?? 0}</small></button>
          </Show>
        </Gruppe>
      )}</Show>
      <For each={sichtbar()}>{(g) => <Gruppe titel={g.titel}><For each={g.knoepfe}>{(k) => <Bandknopf k={k} neu={NEU.test(g.titel)} />}</For></Gruppe>}</For>
      <Show when={weg() > 0}>
        <button type="button" class="band-mehr" aria-label="Weitere Befehle" title="Weitere Befehle" aria-expanded={!!mehrAuf()} aria-haspopup="true"
          onClick={(e) => { if (mehrAuf()) { setMehrAuf(null); return; } const r = e.currentTarget.getBoundingClientRect(); setMehrAuf({ x: Math.max(8, Math.min(r.left, innerWidth - 568)), y: r.bottom + 4 }); }}>»</button>
        <Show when={mehrAuf()}>{(o) => (
          <div class="band-mehr-fenster" role="group" aria-label="Weitere Befehle" style={{ left: `${o().x}px`, top: `${o().y}px` }}
            ref={(el) => { const zu = (ev: Event) => { if (!el.contains(ev.target as Node) && !(ev.target as Element).closest?.('.band-mehr')) setMehrAuf(null); }; queueMicrotask(() => document.addEventListener('pointerdown', zu)); onCleanup(() => document.removeEventListener('pointerdown', zu)); }}
            onClick={(e) => { if ((e.target as Element).closest('.band-knopf')) setMehrAuf(null); }}>
            <For each={imMehr()}>{(g) => <Gruppe titel={g.titel}><For each={g.knoepfe}>{(k) => <Bandknopf k={k} neu={NEU.test(g.titel)} />}</For></Gruppe>}</For>
          </div>
        )}</Show>
      </Show>
      <Show when={p.children}><Gruppe titel={p.mitteTitel ?? 'Finden'} class="band-mitte"><div class="menue-mitte">{p.children}</div></Gruppe></Show>
      <For each={gruppen(rechts())}>{(g) => <Gruppe titel={g.titel}><For each={g.knoepfe}>{(k) => <Bandknopf k={k} />}</For></Gruppe>}</For>
      {p.ende}
    </div>
  );
}
