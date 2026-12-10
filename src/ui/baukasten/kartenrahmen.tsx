// Baustein „Kartenrahmen“: der Rahmen jeder Karte rechts – Kopf (Titel, eigene Knöpfe, die eine Heftzwecke), Reiter, Inhalt.
// Die Detailkarte nutzt ihn ebenso wie Datei-, Foto-, Aufmaß- und Aufbau-Karte und das Bautagebuch rechts – so sehen Kopf,
// Heftzwecke und Schließen überall gleich aus. Geschlossen wird angeheftet über die Heftzwecke (bzw. Esc), am Handy über „‹ Liste“;
// ein Kreuz nur, wo die Karte frei schwebt (ohne Heftzwecke).
import { For, Show, type JSX } from 'solid-js';

export interface KartenReiter { titel: string; inhalt: () => JSX.Element ; /** Stellschraube: dieser Reiter steht für sich (z. B. „Kataloge“ im LV) – solange er gewählt ist, entfallen Titel und Blätterzeile der Karte */ ohneTitel?: boolean }

/** Die rechte Seite allein im eigenen Browserfenster (?details=<Ansicht>&reiter=<Reiter>): der Rahmen zeigt dort nur seine Details. */
const ADRESSE = new URLSearchParams(location.search);
export const DETAILS_ALLEIN = ADRESSE.get('details');
export const REITER_ALLEIN = ADRESSE.get('reiter');

/** Ein freies Browserfenster (Entscheidung 09.12.2026, im ganzen Programm): rechts neben dem Browserfenster, oben bündig – nicht mehr
 *  darüber. Breite ab Werk wie die angeklickte Karte (mindestens 480), Höhe wie das Browserfenster. Steht rechts kein Bildschirm mehr,
 *  legt der Browser es selbst an den Rand. groesse: feste Größe (z. B. die Druckvorschau). */
export function fensterNebenan(adresse: string, name: string, groesse?: { b: number; h: number }): void {
  const knopf = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const karte = knopf?.closest<HTMLElement>('.karte, .schwebefenster') ?? null;
  const b = groesse?.b ?? Math.max(480, Math.round(karte ? karte.getBoundingClientRect().width : 480)), h = groesse?.h ?? Math.max(600, outerHeight);
  window.open(adresse, name, `popup,width=${b},height=${h},left=${Math.round(screenX + outerWidth + 8)},top=${Math.round(screenY)}`);
}
/** Der Knopf ⧉ „In eigenem Fenster öffnen“ – an Karten und an den Reitern rechts gleich. */
export const FensterKnopf = (p: { onClick: () => void; zeichen?: string }) => (
  <button type="button" class="knopf still nur-breit" aria-label="In eigenem Fenster öffnen" title="In eigenem Fenster öffnen – z. B. auf dem zweiten Bildschirm" onClick={() => p.onClick()}>{p.zeichen ?? '⧉'}</button>);

export function Kartenrahmen(p: {
  label: string;                      // Name für Vorlesen
  titel?: JSX.Element;                // Überschrift im Kopf (ohne: kein Kopf – die Heftzwecke steht dann in der Reiterzeile)
  knoepfe?: JSX.Element;              // eigene Knöpfe im Kopf, vor der Heftzwecke (z. B. ‹ › beim Blättern, „In eigenem Fenster“)
  heftzwecke?: JSX.Element;           // die Heftzwecke der rechten Seite (vom Rahmen)
  onZu?: () => void;                  // „‹ Liste“ am Handy; ohne Heftzwecke auch ein Kreuz
  unterKopf?: JSX.Element;            // Zeile unter dem Kopf (z. B. „3 von 42“ beim Blättern)
  schliessenZeichen?: string;         // anderes Zeichen für das Kreuz
  reiter?: KartenReiter[];            // Reiter oben; der gewählte zeigt seinen Inhalt statt children
  reiterWahl?: number; onReiterWahl?: (i: number) => void;
  ohneKopf?: boolean;                 // das Fenster drumherum trägt den Titel (Karte im Fenster, schwebende Karte)
  ohneRahmen?: boolean;               // steht schon in einer Fläche – ohne eigenen Rand und Schatten
  ohneInhaltRand?: boolean;           // Inhalt bis an den Rand (z. B. großes Foto, PDF)
  klasse?: string;
  /** Stellschraube „breit“: die Karte füllt ihren Platz statt der Breite der rechten Seite (z. B. das Protokoll in der Mitte) */
  breit?: boolean;
  /** Stellschrauben (10.12.2026, statt Überschreiben von außen): höchstens so breit (px) · Inhalt untereinander mit Abstand (Karten einer Seite, z. B. die Schritte im Bauantrag) */
  maxBreite?: number; untereinander?: boolean;
  ref?: (el: HTMLElement) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  children?: JSX.Element;
}): JSX.Element {
  const reiter = () => p.reiter ?? [];
  const wahl = () => Math.min(p.reiterWahl ?? 0, Math.max(0, reiter().length - 1));
  const eigen = () => !!reiter()[wahl()]?.ohneTitel;
  const kopf = () => !p.ohneKopf && p.titel !== undefined && !eigen();
  return (
    <aside class={`karte ${p.klasse ?? ''}`} classList={{ 'ohne-rahmen': !!p.ohneRahmen, 'karte-breit': !!p.breit, untereinander: !!p.untereinander }} style={p.maxBreite ? { 'max-width': `calc(${p.maxBreite} * var(--px))` } : undefined} aria-label={p.label} ref={p.ref} tabindex={p.onKeyDown ? -1 : undefined} onKeyDown={p.onKeyDown}>
      <Show when={kopf()}>
        <div class="karte-kopf">
          <Show when={p.onZu}><button class="knopf still nur-schmal" onClick={p.onZu}>‹ Liste</button></Show>
          <h2>{p.titel}</h2>
          {p.knoepfe}
          <Show when={p.heftzwecke}><span class="nur-breit-flex">{p.heftzwecke}</span></Show>
          <Show when={p.onZu && !p.heftzwecke}><button class="knopf still nur-breit" aria-label="Karte schließen" title="Schließen (Esc)" onClick={p.onZu}>{p.schliessenZeichen ?? '×'}</button></Show>
        </div>
      </Show>
      <Show when={!eigen()}>{p.unterKopf}</Show>
      <Show when={reiter().length}>
        <div class="karte-reiter" role="tablist" aria-label={`${p.label} – Reiter`}>
          <For each={reiter()}>{(r, i) => <button type="button" role="tab" aria-selected={wahl() === i()} onClick={() => p.onReiterWahl?.(i())}>{r.titel}</button>}</For>
          <Show when={!kopf() && (p.knoepfe || p.heftzwecke)}><span class="karte-reiter-zwecke">{p.knoepfe}{p.heftzwecke}</span></Show>
        </div>
      </Show>
      <div class="karte-inhalt" classList={{ 'ohne-rand': !!p.ohneInhaltRand }}>
        <Show when={reiter().length} fallback={p.children}>{reiter()[wahl()]!.inhalt()}</Show>
      </div>
    </aside>
  );
}

/** Reiter rechts, solange nichts gewählt ist (Stellschraube detailsReiter von Ansicht und Nachschlagen): „Details“ mit dem Hinweis, daneben die
 *  weiteren Reiter; ist ein Eintrag gewählt, stehen dieselben Reiter an seiner Karte. Am Handy sind Details ein eigener Schritt (titel, onZu). */
export function ReiterOhneWahl(p: { hinweis: string; r: { reiter: KartenReiter[]; wahl: () => string | null; onWahl: (titel: string | null) => void; ohneHinweis?: boolean };
  heftzwecke?: JSX.Element; schmal?: boolean; fenster?: (reiter: string | null) => void }): JSX.Element {
  if (DETAILS_ALLEIN && REITER_ALLEIN) p.r.onWahl(REITER_ALLEIN);   // im eigenen Fenster: der Reiter, aus dem es geöffnet wurde
  const l = () => [...(p.r.ohneHinweis ? [] : [{ titel: 'Details', inhalt: () => <p class="still-text">{p.hinweis}</p> }]), ...p.r.reiter];
  return <Kartenrahmen label="Details" klasse="karte-hinweis" reiter={l()} reiterWahl={Math.max(0, l().findIndex((x) => x.titel === p.r.wahl()))}
    onReiterWahl={(i) => p.r.onWahl(i || p.r.ohneHinweis ? l()[i]!.titel : null)} heftzwecke={p.heftzwecke} titel={p.schmal ? 'Details' : undefined} onZu={p.schmal ? () => p.r.onWahl(null) : undefined}
    knoepfe={p.fenster && !p.schmal ? <FensterKnopf onClick={() => p.fenster!(p.r.wahl())} /> : undefined} />;
}
