// Baustein „Registerleiste“: waagerechte Register über einer Liste (z. B. die Projekte über dem Posteingang, Entscheidung 17.12.2026: Variante B).
// Eine Zeile, nie ein Rollbalken: Was nicht mehr in die Breite passt, steht hinten unter „weitere n …“ (Auswahlliste mit Suche).
// Ist das gewählte Register darunter, zeigt der Knopf seinen Namen und ist hervorgehoben.
import { For, Show, createSignal, onCleanup, onMount, createEffect, type JSX } from 'solid-js';
import { Auswahlliste } from './auswahlliste';
import { zeilenZiehen } from './zeilenzug';

/** zahl: rechts neben dem Titel (z. B. Mails) · neu: davon neu – hervorgehoben · hilfe: beim Darüberfahren (z. B. der ganze Name) */
export interface Register { id: string; titel: string; zahl?: number; neu?: number; hilfe?: string }

export function Registerleiste(p: { label: string; register: Register[]; wahl: string; onWahl: (id: string) => void;
  /** Stellschraube „fest“: so viele Register vorn bleiben immer sichtbar und stehen still (z. B. „Alle“, „Ohne Projekt“) */ fest?: number;
  /** Stellschraube „onReihe“ (Wunsch 17.12.2026): die übrigen Register per Drag & Drop umstellen – bekommt die neue Reihe (ohne die festen) */
  onReihe?: (ids: string[]) => void;
  /** Stellschraube „ablage“ (Wunsch 17.12.2026): etwas wird gerade auf dieses Register gezogen (z. B. Mails zum Zuordnen) – es ist markiert.
   *  Das Ziel findet der Ziehende über data-register am Register (registerUnter). */
  ablage?: string | null;
  /** Stellschraube „weitere“: Register, die nie in der Zeile stehen, nur unter „weitere …“ (z. B. Projekte ohne Mail in den letzten 30 Tagen) */
  weitere?: Register[];
  /** Stellschraube „onWeg“ (Wunsch 18.12.2026): ein × an jedem Register außer den festen – blendet es aus (wohin, entscheidet die Ansicht) */
  onWeg?: (id: string) => void }): JSX.Element {
  let leiste!: HTMLDivElement;
  // wie viele Register in die Zeile passen – gemessen an der Lage der Knöpfe (umbrechende stehen tiefer)
  const [passen, setPassen] = createSignal(Infinity);
  const messen = () => {
    const k = [...leiste.querySelectorAll<HTMLElement>(':scope > button[role="tab"]')];
    if (!k.length) { setPassen(Infinity); return; }
    const oben = k[0]!.offsetTop, n = k.findIndex((b) => b.offsetTop > oben);
    setPassen(n < 0 ? Infinity : Math.max(p.fest ?? 0, n));
  };
  onMount(() => { const ro = new ResizeObserver(() => { setPassen(Infinity); queueMicrotask(messen); }); ro.observe(leiste); onCleanup(() => ro.disconnect()); });
  // neu messen, wenn sich die Register ändern: erst alle zeigen, dann zählen, was in die Zeile passt
  createEffect(() => { void p.register.map((r) => r.titel + (r.zahl ?? '')).join('|'); void p.weitere?.length; setPassen(Infinity); queueMicrotask(messen); });
  const sichtbar = () => p.register.slice(0, passen());
  const uebrig = () => [...p.register.slice(passen()), ...(p.weitere ?? [])];
  const imRest = () => uebrig().find((r) => r.id === p.wahl);
  // Ziehen: Ziel = Stelle in der Reihe (vor diesem Register); die festen vorn bleiben, wo sie sind
  const [linie, setLinie] = createSignal<number | null>(null);
  const zielBei = (ev: PointerEvent): number | null => {
    const k = [...leiste.querySelectorAll<HTMLElement>(':scope > button[role="tab"]')];
    let i = k.findIndex((b) => { const r = b.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2; });
    if (i < 0) i = k.length;
    return Math.max(p.fest ?? 0, i);
  };
  const greifen = (e: PointerEvent, i: number) => {
    if (!p.onReihe || e.button !== 0 || i < (p.fest ?? 0)) return;
    const id = p.register[i]!.id;
    zeilenZiehen<number>({ start: e, waagerecht: true, ids: () => [id], ziel: zielBei, onZug: (z) => setLinie(z ? z.ziel : null),
      onAblegen: (z) => {
        const rest = p.register.slice(p.fest ?? 0).map((r) => r.id), von = rest.indexOf(id);
        let nach = z.ziel - (p.fest ?? 0); if (nach > von) nach--;
        if (nach === von) return;
        rest.splice(von, 1); rest.splice(nach, 0, id); p.onReihe!(rest);
      } });
  };
  return (
    <div class="registerleiste" classList={{ 'mit-mehr': uebrig().length > 0 }} role="tablist" aria-label={p.label} ref={leiste}>
      <For each={sichtbar()}>{(r, i) => (
        <button type="button" role="tab" data-register={r.id} aria-selected={p.wahl === r.id} classList={{ an: p.wahl === r.id, ablage: p.ablage === r.id, 'linie-vor': linie() === i(), 'linie-nach': linie() === p.register.length && i() === sichtbar().length - 1, ziehbar: !!p.onReihe && i() >= (p.fest ?? 0) }}
          title={(r.hilfe ?? r.titel) + (p.onReihe && i() >= (p.fest ?? 0) ? ' – per Drag & Drop umstellen' : '')} onClick={() => p.onWahl(r.id)} onPointerDown={(e) => greifen(e, i())}>
          <span class="registerleiste-titel">{r.titel}</span>
          <Show when={r.zahl !== undefined}><small classList={{ neu: !!r.neu }}>{r.neu ? r.neu : r.zahl}</small></Show>
          <Show when={p.onWeg && i() >= (p.fest ?? 0)}><span class="registerleiste-weg" role="button" aria-label={`${r.titel} ausblenden`} title="Ausblenden – steht dann unter „weitere …“"
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); p.onWeg!(r.id); }}>×</span></Show>
        </button>)}</For>
      <Show when={uebrig().length}>
        <span class="registerleiste-mehr">
          <Auswahlliste titel={`${p.label}: weitere`} aussehen="chip" aktiv={!!imRest()} suchen wert={imRest()?.id ?? null}
            platzhalter={imRest()?.titel ?? `weitere ${uebrig().length} …`}
            optionen={uebrig().map((r) => ({ wert: r.id, titel: r.titel, ...(r.zahl !== undefined ? { anzahl: r.zahl } : {}) }))} onWert={p.onWahl} />
        </span>
      </Show>
    </div>
  );
}

/** Das Register unter der Maus (beim Hineinziehen von etwas anderem, z. B. Mails) – oder null. */
export function registerUnter(ev: PointerEvent): string | null {
  const el = (ev.view ?? window).document.elementFromPoint(ev.clientX, ev.clientY);
  return el?.closest<HTMLElement>('.registerleiste [data-register]')?.dataset.register ?? null;
}
