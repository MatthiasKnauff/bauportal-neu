// Baustein „Kartenrahmen“: der Rahmen jeder Karte rechts – Kopf (Titel, eigene Knöpfe, die eine Heftzwecke), Reiter, Inhalt.
// Die Detailkarte nutzt ihn ebenso wie Datei-, Foto-, Aufmaß- und Aufbau-Karte und das Bautagebuch rechts – so sehen Kopf,
// Heftzwecke und Schließen überall gleich aus. Geschlossen wird angeheftet über die Heftzwecke (bzw. Esc), am Handy über „‹ Liste“;
// ein Kreuz nur, wo die Karte frei schwebt (ohne Heftzwecke).
import { For, Show, type JSX } from 'solid-js';

export interface KartenReiter { titel: string; inhalt: () => JSX.Element ; /** Stellschraube: dieser Reiter steht für sich (z. B. „Kataloge“ im LV) – solange er gewählt ist, entfallen Titel und Blätterzeile der Karte */ ohneTitel?: boolean;
  /** Stellschraube: Marke am Reiter (Klassen, z. B. „rot“ bei Ungelesenem, „rot blinkt“ bei frisch Eingegangenem) und ein Titel, der sich ändert (z. B. mit Anzahl) */ marke?: () => string | undefined; titelText?: () => string }

/** Ein freies Browserfenster rechts neben dem Browserfenster, oben bündig – nur noch für das kleine Fenster „Zu tun“ und die Einträge, die
 *  man daraus öffnet (aus dem Bauportal selbst zieht man Fenster seit 11.12.2026 über den Rand hinaus, unterbau/ausserhalb). */
export function fensterNebenan(adresse: string, name: string, groesse?: { b: number; h: number }): void {
  const knopf = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const karte = knopf?.closest<HTMLElement>('.karte, .schwebefenster') ?? null;
  const b = groesse?.b ?? Math.max(480, Math.round(karte ? karte.getBoundingClientRect().width : 480)), h = groesse?.h ?? Math.max(600, outerHeight);
  window.open(adresse, name, `popup,width=${b},height=${h},left=${Math.round(screenX + outerWidth + 8)},top=${Math.round(screenY)}`);
}

export function Kartenrahmen(p: {
  label: string;                      // Name für Vorlesen
  titel?: JSX.Element;                // Überschrift im Kopf (ohne: kein Kopf – die Heftzwecke steht dann in der Reiterzeile)
  knoepfe?: JSX.Element;              // eigene Knöpfe im Kopf, vor der Heftzwecke (z. B. ‹ › beim Blättern)
  heftzwecke?: JSX.Element;           // die Heftzwecke der rechten Seite (vom Rahmen)
  onZu?: () => void;                  // „‹ Liste“ am Handy; ohne Heftzwecke auch ein Kreuz
  unterKopf?: JSX.Element;            // Zeile unter Kopf und Reitern (z. B. „3 von 42“ beim Blättern)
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
  /** Stellschraube (auf einer Seite aus Karten): die Karte nimmt den Rest der Höhe, ihr Inhalt rollt in sich */
  fuellt?: boolean;
  ref?: (el: HTMLElement) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  children?: JSX.Element;
}): JSX.Element {
  const reiter = () => p.reiter ?? [];
  const wahl = () => Math.min(p.reiterWahl ?? 0, Math.max(0, reiter().length - 1));
  const eigen = () => !!reiter()[wahl()]?.ohneTitel;
  // rechte Seite mit Reitern (Heftzwecke vom Rahmen): keine Überschrift – oben stehen gleich die Reiter, rechts daneben die Knöpfe (Wunsch 12.12.2026)
  const kopf = () => !p.ohneKopf && p.titel !== undefined && !eigen() && !(reiter().length && p.heftzwecke);
  return (
    <aside class={`karte ${p.klasse ?? ''}`} classList={{ 'ohne-rahmen': !!p.ohneRahmen, 'karte-breit': !!p.breit, untereinander: !!p.untereinander, fuellt: !!p.fuellt }} style={p.maxBreite ? { 'max-width': `calc(${p.maxBreite} * var(--px))` } : undefined} aria-label={p.label} ref={p.ref} tabindex={p.onKeyDown ? -1 : undefined} onKeyDown={p.onKeyDown}>
      <Show when={kopf()}>
        <div class="karte-kopf">
          <Show when={p.onZu}><button class="knopf still nur-schmal" onClick={p.onZu}>‹ Liste</button></Show>
          <h2>{p.titel}</h2>
          {p.knoepfe}
          <Show when={p.heftzwecke}><span class="nur-breit-flex">{p.heftzwecke}</span></Show>
          <Show when={p.onZu && !p.heftzwecke}><button class="knopf still nur-breit" aria-label="Karte schließen" title="Schließen (Esc)" onClick={p.onZu}>×</button></Show>
        </div>
      </Show>
      <Show when={reiter().length}>
        <div class="karte-reiter" role="tablist" aria-label={`${p.label} – Reiter`}>
          <For each={reiter()}>{(r, i) => <button type="button" role="tab" class={r.marke?.() ?? ''} aria-selected={wahl() === i()} onClick={() => p.onReiterWahl?.(i())}>{r.titelText?.() ?? r.titel}</button>}</For>
          <Show when={!kopf() && (p.knoepfe || p.heftzwecke)}><span class="karte-reiter-zwecke">{p.knoepfe}{p.heftzwecke}</span></Show>
          <Show when={!kopf() && p.onZu && !p.ohneKopf}><button class="knopf still nur-schmal" onClick={p.onZu}>‹ Liste</button></Show>
        </div>
      </Show>
      {/* unter den Reitern (12.12.2026): so springen die Reiter nicht, wenn die Zeile (z. B. „8 von 27“) kommt oder geht */}
      <Show when={!eigen()}>{p.unterKopf}</Show>
      <div class="karte-inhalt" classList={{ 'ohne-rand': !!p.ohneInhaltRand }}>
        <Show when={reiter().length} fallback={p.children}>{reiter()[wahl()]!.inhalt()}</Show>
      </div>
    </aside>
  );
}

/** Reiter rechts, solange nichts gewählt ist (Stellschraube detailsReiter von Ansicht und Nachschlagen): „Details“ mit dem Hinweis, daneben die
 *  weiteren Reiter; ist ein Eintrag gewählt, stehen dieselben Reiter an seiner Karte. Am Handy sind Details ein eigener Schritt (titel, onZu). */
export function ReiterOhneWahl(p: { hinweis: string; r: { reiter: KartenReiter[]; wahl: () => string | null; onWahl: (titel: string | null) => void; ohneHinweis?: boolean };
  heftzwecke?: JSX.Element; schmal?: boolean }): JSX.Element {
  const l = () => [...(p.r.ohneHinweis ? [] : [{ titel: 'Details', inhalt: () => <p class="still-text">{p.hinweis}</p> }]), ...p.r.reiter];
  return <Kartenrahmen label="Details" klasse="karte-hinweis" reiter={l()} reiterWahl={Math.max(0, l().findIndex((x) => x.titel === p.r.wahl()))}
    onReiterWahl={(i) => p.r.onWahl(i || p.r.ohneHinweis ? l()[i]!.titel : null)} heftzwecke={p.heftzwecke} titel={p.schmal ? 'Details' : undefined} onZu={p.schmal ? () => p.r.onWahl(null) : undefined} />;
}
