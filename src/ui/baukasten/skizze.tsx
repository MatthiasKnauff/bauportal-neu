// Baustein „Skizze“: Skizzieren über einem Ausdruck oder einer PDF-Seite (E3/E4/E5, 27.11.2026): jeder Strich ist ein Eintrag „skizzenstrich“ –
// Rückgängig wie überall, und wer gleichzeitig dieselbe Seite offen hat, sieht die Striche über den Abgleich.
// Gezeichnet wird mit denselben Bausteinen wie im PDF (kern/skizze.ts).
import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from 'solid-js';
import { EIN_TIPP, FARBEN, FARB_TITEL, FORM_TITEL, WERKZEUGE, ZWEI_PUNKTE, angeheftet, aufSeite, skaliert, strichGruppe, strichLinien, strichPfad, verschoben, type Angeheftet, type BildAdresse, type Form, type Strich } from '../../kern/skizze';
import { ausfuehren, ausfuehrenMehrere, lebendeMit, sicht } from '../unterbau/abgleich';
import { ich, neueKennung, rufOhneUhr } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { FeldEingabe } from './feld';
import { UnterschriftFenster } from './unterschrift';
import { StempelWahl, stempelListe } from './stempel';
import { zeigeMenue, type Menuepunkt } from './kontextmenue';
import { telefon } from '../unterbau/geraet';

const ZEICHEN: Record<Form, string> = { stift: '✏️', marker: '🖍', pfeil: '↗', rechteck: '▭', wolke: '☁', kreis: '⭕', haken: '✔️', kreuz: '✖', text: 'T', bild: '✍' };

/** form „auswahl“: nichts zeichnen, sondern Striche der Skizze auswählen (antippen oder Rahmen aufziehen) – nie Inhalte des PDFs.
 *  form „radier“ (Radiergummi, Wunsch 04.12.2026 wie im PDF-Editor): über Striche wischen löscht sie beim Loslassen (nur eigene). */
export interface Werkzeug { form: Form | 'auswahl' | 'radier'; farbe: string; text: string; bild?: string; verhaeltnis?: number; stempel?: boolean }   // verhaeltnis: Breite zu Höhe des Bildes (Stempel oder Unterschrift)
/** Die ausgewählten Striche (Kennungen) – eine Auswahl für die eine Fläche, auf der gerade skizziert wird. */
export const [auswahl, setAuswahl] = createSignal<ReadonlySet<string>>(new Set());
/** Was der Radiergummi beim Loslassen erwischt hat – die Werkzeugleiste löscht davon die eigenen (sie kennt, wem ein Strich gehört). */
const [radiert, setRadiert] = createSignal<string[]>([]);
/** Nach dem Setzen einer Unterschrift geht es mit dem Stift weiter. */
export const nachStrich = (w: Werkzeug): Werkzeug => (w.form === 'bild' ? { ...w, form: 'stift', bild: undefined, verhaeltnis: undefined, stempel: undefined, text: '' } : w);
export const WERKZEUG_AB_WERK: Werkzeug = { form: 'stift', farbe: FARBEN[0]!, text: '' };

/** Wer einen Strich gezeichnet hat: Benutzer:in oder Partner:in (Freigabe) – für den Vermerk in der Leiste und im PDF. */
export const strichVon = (w: Record<string, unknown>): string =>
  String((w.von ? sicht.benutzer?.[String(w.von)]?.werte.name : undefined) ?? (w.partner ? sicht.freigabe?.[String(w.partner)]?.werte.name : undefined) ?? (w.partner ? 'Extern' : ''));
/** Wer auf einem Ziel skizziert hat, mit der Zahl der Striche – in der Reihenfolge des ersten Strichs. */
export function zeichnerVon(zeilen: { werte: Record<string, unknown> }[]): { name: string; anzahl: number; zuletzt: string }[] {
  const m = new Map<string, { name: string; anzahl: number; zuletzt: string }>();
  for (const z of zeilen) { const n = strichVon(z.werte); if (!n) continue; const x = m.get(n) ?? { name: n, anzahl: 0, zuletzt: '' }; x.anzahl++; x.zuletzt = String(z.werte.zeit ?? '') > x.zuletzt ? String(z.werte.zeit ?? '') : x.zuletzt; m.set(n, x); }
  return [...m.values()];
}

/** Die Striche auf einem Ziel, älteste zuerst. */
export const striche = (ziel: string) => [...lebendeMit('skizzenstrich', 'ziel', ziel)].sort((a, b) => String(a.werte.zeit).localeCompare(String(b.werte.zeit)) || a.id.localeCompare(b.id));

export function strichSpeichern(projekt: string, ziel: string, anker: string, s: Strich): void {
  ausfuehren({ objekt: 'skizzenstrich', art: 'anlegen', objektId: neueKennung(), werte: {
    projekt, ziel, anker, form: s.form, farbe: s.farbe, punkte: JSON.stringify(s.punkte.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])),
    text: s.text ?? null, bild: s.bild ?? null, von: ich().id, zeit: new Date().toISOString() } }, 'Skizzieren');
}

/** Verschobene oder vergrößerte Striche speichern – nur eigene (wie beim Löschen); ein Schritt für Rückgängig. */
export function stricheAendern(neu: { id: string; punkte: [number, number][] }[]): void {
  const eigen = neu.filter((x) => sicht.skizzenstrich?.[x.id]?.werte.von === ich().id), fremd = neu.length - eigen.length;
  if (eigen.length) ausfuehrenMehrere(eigen.map((x) => ({ objekt: 'skizzenstrich', art: 'aendern' as const, objektId: x.id, werte: { punkte: JSON.stringify(x.punkte) } })), eigen.length === 1 ? 'Strich verschieben' : `${eigen.length} Striche verschieben`);
  if (fremd) hinweis(`${fremd} ${fremd === 1 ? 'Strich ist' : 'Striche sind'} von jemand anderem – die bleiben, wo sie sind.`);
}

/** Die Werkzeugleiste: Form, Farbe, Text – und den eigenen letzten Strich wieder weg. */
/** reihe: gleich der Reihe nach unterschreiben lassen ('' = ich, sonst der Name einer anderen Person am Gerät) – z. B. Bauleitung, dann Bieter:in. */
/** ablage: woher die Striche kommen und wie eigene gelöscht werden, wenn nicht aus dem Abgleich (z. B. Partnerportal ohne Anmeldung) –
 *  dann ohne Unterschrift und Stempel. */
export interface Strichablage { striche: () => { id: string; werte: Record<string, unknown> }[]; eigen: (z: { werte: Record<string, unknown> }) => boolean; loeschen: (ids: string[]) => void }
/** Kompakt überall (02.12.2026): kleine Knöpfe statt großer Kacheln – das Blatt bleibt zum Zeichnen frei (Handy, Druckvorschau, Ansehen). */
/** Stellschraube einladen: „👥 Einladen …“ – andere zum gemeinsamen Skizzieren holen (ui/skizzeeinladen.tsx) */
/** Ein- und ausblenden (Wunsch 18.12.2026): „▾ ausblenden“ klappt die Werkzeuge auf eine Zeile zusammen (aktuelles Werkzeug, Farbe,
 *  „Werkzeuge ▴“) – das Blatt bleibt zum Zeichnen frei. Auf Touch-Geräten klappt sie nach der Wahl von Werkzeug oder Farbe von selbst zu,
 *  außer das Werkzeug braucht noch etwas (Text eintippen, Auswahl löschen, Unterschrift setzen). Gilt überall, wo skizziert wird. */
/** Stellschraube dabei: wer gerade mitskizziert (gemeinsam) – Vermerk mit Farbe wie der Zeiger; darunter, wer auf diesem Blatt skizziert hat. */
/** Stellschraube kompakt (Entscheidung 18.12.2026, ab Werk am Handy): eine Zeile unten – Werkzeug ▾ · Farbe ▾ · ↶ · ⋯ –, quer eine Spalte
 *  rechts; Werkzeug und Farbe klappen als Auswahl auf und gehen nach der Wahl zu. Unter ⋯: Unterschreiben, Stempel, Einladen, „Alle meine
 *  Striche löschen“ und was der Ort dazugibt (mehr, z. B. Ansicht und Layout der Druckvorschau). Nichts zu rollen, hoch wie quer. */
export function Skizzenwerkzeug(p: { ziel: string; wert: Werkzeug; onWert: (w: Werkzeug) => void; reihe?: string[]; ablage?: Strichablage; einladen?: () => void; dabei?: () => Dabei[];
  kompakt?: boolean; mehr?: () => Menuepunkt[];
  /** Stellschraube imFluss (kompakt): die Leiste steht im Aufbau des Orts (z. B. neben dem Blatt der Druckvorschau) statt fest am Bildschirmrand */
  imFluss?: boolean }) {
  const alle = () => (p.ablage ? p.ablage.striche() : striche(p.ziel));
  const istEigen = (z: { werte: Record<string, unknown> }) => (p.ablage ? p.ablage.eigen(z) : z.werte.von === ich().id);
  const loeschen = (ids: string[], titel: string) => { if (p.ablage) p.ablage.loeschen(ids); else ausfuehrenMehrere(ids.map((id) => ({ objekt: 'skizzenstrich', art: 'loeschen' as const, objektId: id })), titel); };
  const eigene = () => alle().filter(istEigen);
  const kompakt = () => p.kompakt ?? telefon();
  const [offen, setOffen] = createSignal<'werkzeug' | 'farbe' | null>(null);   // kompakt: welche Auswahl aufgeklappt ist
  const [zu, setZu] = createSignal(false);
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const vonSelbstZu = (form: Werkzeug['form']) => { if (touch && !['text', 'auswahl', 'bild'].includes(form)) setZu(true); };
  const zeichenVon = (f: Werkzeug['form']) => (f === 'auswahl' ? '⬚' : f === 'radier' ? '🧽' : ZEICHEN[f]);
  const titelVon = (f: Werkzeug['form']) => (f === 'auswahl' ? 'Auswählen' : f === 'radier' ? 'Radiergummi' : FORM_TITEL[f]);
  const [unterschreiben, setUnterschreiben] = createSignal(false);
  const [stempeln, setStempeln] = createSignal(false);
  const [rest, setRest] = createSignal([...(p.reihe ?? [])]);
  const [wer, setWer] = createSignal<string | undefined>(undefined);   // vorgegeben: wer jetzt unterschreibt
  const naechste = () => { const [x, ...r] = rest(); if (x === undefined) return; setRest(r); setWer(x); setUnterschreiben(true); };
  onMount(naechste);
  // ist eine Unterschrift gesetzt (Werkzeug wieder Stift), kommt die nächste der Reihe
  createEffect(on(() => p.wert.form, (f, vorher) => { if (vorher === 'bild' && f !== 'bild' && rest().length) naechste(); }, { defer: true }));
  const weg = () => { const l = eigene().at(-1); if (l) loeschen([l.id], 'Strich löschen'); };
  // wie bisher: „alle eigenen“ – die Striche der anderen bleiben; Rückgängig holt sie in einem Schritt zurück
  const alleWeg = () => { const l = eigene(); if (l.length) loeschen(l.map((z) => z.id), `${l.length} eigene Striche löschen`); };
  // Auswählen: nur Striche dieser Skizze (nie Inhalte des PDFs); löschen lassen sich nur die eigenen
  const gewaehlt = () => alle().filter((z) => auswahl().has(z.id));
  const gewaehltEigene = () => gewaehlt().filter(istEigen);
  const auswahlWeg = () => {
    const l = gewaehltEigene(), fremd = gewaehlt().length - l.length;
    if (l.length) loeschen(l.map((z) => z.id), l.length === 1 ? 'Strich löschen' : `${l.length} Striche löschen`);
    if (fremd) hinweis(`${fremd} ${fremd === 1 ? 'Strich ist' : 'Striche sind'} von jemand anderem – die bleiben.`);
    setAuswahl(new Set<string>());
  };
  createEffect(on(radiert, (ids) => {
    if (!ids.length) return;
    setRadiert([]);
    const l = alle().filter((z) => ids.includes(z.id)), eig = l.filter(istEigen), fremd = l.length - eig.length;
    if (eig.length) loeschen(eig.map((z) => z.id), eig.length === 1 ? 'Strich wegradiert' : `${eig.length} Striche wegradiert`);
    if (fremd) hinweis(`${fremd} ${fremd === 1 ? 'Strich ist' : 'Striche sind'} von jemand anderem – die bleiben.`);
  }, { defer: true }));
  const taste = (e: KeyboardEvent) => {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || p.wert.form !== 'auswahl' || !auswahl().size) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;
    e.preventDefault(); auswahlWeg();
  };
  onMount(() => { addEventListener('keydown', taste); onCleanup(() => { removeEventListener('keydown', taste); setAuswahl(new Set<string>()); }); });
  const formWahl = () => <FeldEingabe knoepfeKlein feld={{ name: 'form', titel: 'Werkzeug', art: 'auswahl', alsKnoepfe: true, optionen: [{ wert: 'auswahl', titel: 'Auswählen', zeichen: '⬚' }, { wert: 'radier', titel: 'Radiergummi', zeichen: '🧽' }, ...WERKZEUGE.map((f) => ({ wert: f, titel: FORM_TITEL[f], zeichen: ZEICHEN[f] }))] }}
    wert={p.wert.form} onWert={(w) => { if (w !== 'auswahl') setAuswahl(new Set<string>()); const f = (w as Werkzeug['form']) || 'stift'; p.onWert({ ...p.wert, form: f, bild: undefined }); vonSelbstZu(f); setOffen(null); }} />;
  const farbWahl = () => <FeldEingabe knoepfeKlein feld={{ name: 'farbe', titel: 'Farbe', art: 'auswahl', alsKnoepfe: true, alsFarben: true, optionen: FARBEN.map((wert, i) => ({ wert, titel: FARB_TITEL[i]! })) }}
    wert={p.wert.farbe} onWert={(w) => { p.onWert({ ...p.wert, farbe: String(w || FARBEN[0]) }); vonSelbstZu(p.wert.form); setOffen(null); }} />;
  const fenster = () => <>
    <Show when={unterschreiben()}><UnterschriftFenster anderer={wer()} onZu={() => { setUnterschreiben(false); setWer(undefined); setRest([]); }}
      onFertig={(g) => { setUnterschreiben(false); setWer(undefined); const i = new Image(); i.onload = () => p.onWert({ ...p.wert, form: 'bild', bild: g.bild, text: g.text, stempel: false, verhaeltnis: i.naturalWidth / i.naturalHeight }); i.src = `/api/bild/${g.bild}`; }} /></Show>
    <Show when={stempeln()}><StempelWahl onZu={() => setStempeln(false)} onWahl={(bild, verhaeltnis) => { setStempeln(false); p.onWert({ ...p.wert, form: 'bild', bild, verhaeltnis, stempel: true, text: '' }); }} /></Show>
  </>;
  const weitere = (e: MouseEvent) => zeigeMenue(e, [
    ...(p.ablage ? [] : [{ titel: '✍ Unterschreiben …', tun: () => setUnterschreiben(true) }, ...(stempelListe().length ? [{ titel: 'Stempel …', tun: () => setStempeln(true) }] : []),
      ...(p.einladen ? [{ titel: '👥 Einladen …', tun: () => p.einladen!() }] : [])]),
    { titel: 'Alle meine Striche löschen', gesperrt: eigene().length < 2, tun: alleWeg },
    ...(p.mehr?.() ?? [])]);
  if (kompakt()) return (
    <div class="skizze-leiste" classList={{ 'im-fluss': !!p.imFluss }}>
      <Show when={offen() === 'werkzeug'}><div class="skizze-wahl">{formWahl()}</div></Show>
      <Show when={offen() === 'farbe'}><div class="skizze-wahl farben">{farbWahl()}</div></Show>
      <Show when={p.wert.form === 'text'}><div class="skizze-wahl skizze-zusatz">
        <FeldEingabe feld={{ name: 'text', titel: 'Text (dann auf die Stelle tippen)', art: 'text' }} wert={p.wert.text} onWert={(w) => p.onWert({ ...p.wert, text: String(w ?? '') })} /></div></Show>
      <Show when={p.wert.form === 'bild'}><div class="skizze-wahl skizze-zusatz"><span>Auf die Stelle tippen, an die {p.wert.stempel ? 'der Stempel' : 'die Unterschrift'} kommt.</span>
        <button type="button" class="knopf klein" onClick={() => p.onWert(nachStrich(p.wert))}>Doch nicht</button></div></Show>
      <div class="skizze-leiste-knoepfe">
        <button type="button" class="knopf an" aria-haspopup="true" aria-expanded={offen() === 'werkzeug'} title="Werkzeug wählen" onClick={() => setOffen(offen() === 'werkzeug' ? null : 'werkzeug')}>
          <span aria-hidden="true">{zeichenVon(p.wert.form)}</span><span class="skizze-leiste-text"> {titelVon(p.wert.form)} ▾</span></button>
        <button type="button" class="knopf" aria-haspopup="true" aria-expanded={offen() === 'farbe'} title="Farbe wählen" aria-label="Farbe wählen" onClick={() => setOffen(offen() === 'farbe' ? null : 'farbe')}>
          <i class="skizze-farbe" style={{ background: p.wert.farbe }} aria-hidden="true" /><span class="skizze-leiste-text"> ▾</span></button>
        <button type="button" class="knopf" disabled={!eigene().length} title="Meinen letzten Strich löschen" aria-label="Meinen letzten Strich löschen" onClick={weg}>↶<span class="skizze-leiste-text"> Strich</span></button>
        <Show when={p.wert.form === 'auswahl'}><button type="button" class="knopf" disabled={!gewaehltEigene().length} title="Ausgewählte löschen" onClick={auswahlWeg}>🗑<span class="skizze-leiste-text"> {gewaehltEigene().length || ''}</span></button></Show>
        <span class="luecke" />
        <button type="button" class="knopf" aria-label="Weitere Befehle" title="Weitere Befehle" onClick={weitere}>⋯</button>
      </div>
      {fenster()}
    </div>
  );
  return (
    <div class="skizze-werkzeug" classList={{ zu: zu() }}>
      <Show when={!zu()} fallback={<div class="skizze-kompakt">
        <button type="button" class="knopf klein" aria-expanded="false" title="Werkzeuge einblenden" onClick={() => setZu(false)}>
          <span aria-hidden="true">{zeichenVon(p.wert.form)}</span> {titelVon(p.wert.form)} <i class="skizze-farbe" style={{ background: p.wert.farbe }} aria-hidden="true" /> Werkzeuge ▴</button>
        <button type="button" class="knopf klein" disabled={!eigene().length} title="Meinen letzten Strich löschen" aria-label="Meinen letzten Strich löschen" onClick={weg}>↶ Strich</button>
        {/* auch zugeklappt sichtbar, was als Nächstes kommt (sonst stand der Hinweis nur in den ausgeblendeten Werkzeugen) */}
        <Show when={p.wert.form === 'bild'}><span class="still-text klein-text">Jetzt auf die Stelle tippen, an die {p.wert.stempel ? 'der Stempel' : 'die Unterschrift'} kommt.</span></Show>
      </div>}>
      <div class="skizze-kopf"><button type="button" class="knopf mini still" aria-expanded="true" title="Werkzeuge ausblenden – das Blatt bleibt frei" onClick={() => setZu(true)}>▾ ausblenden</button></div>
      {formWahl()}
      <Show when={p.wert.form === 'radier'}><p class="still-text klein-text">Über Striche wischen – beim Loslassen sind die eigenen weg (Rückgängig holt sie zurück).</p></Show>
      <Show when={p.wert.form === 'auswahl'}>
        <p class="still-text klein-text">Einen Strich antippen oder einen Rahmen aufziehen – mit Umschalt dazu nehmen. Entf löscht die ausgewählten eigenen.</p>
        <button class="knopf" disabled={!gewaehltEigene().length} onClick={auswahlWeg}>Ausgewählte löschen{gewaehlt().length ? ` (${gewaehltEigene().length}${gewaehltEigene().length < gewaehlt().length ? ` von ${gewaehlt().length}` : ''})` : ''}</button>
      </Show>
      {farbWahl()}
      <Show when={p.wert.form === 'text'}>
        <FeldEingabe feld={{ name: 'text', titel: 'Text (dann auf die Stelle tippen)', art: 'text' }} wert={p.wert.text} onWert={(w) => p.onWert({ ...p.wert, text: String(w ?? '') })} />
      </Show>
      <Show when={p.wert.form === 'bild'} fallback={<Show when={!p.ablage}><div class="skizze-loeschen"><button class="knopf klein" onClick={() => setUnterschreiben(true)}>✍ Unterschreiben …</button>
        <Show when={stempelListe().length}><button class="knopf klein" onClick={() => setStempeln(true)}>Stempel …</button></Show>
        <Show when={p.einladen}><button class="knopf klein" title="Kolleg:innen oder Externe einladen – alle sehen Striche und Zeiger gleichzeitig" onClick={() => p.einladen!()}>👥 Einladen …</button></Show></div></Show>}>
        <p class="still-text">Jetzt auf die Stelle tippen, an die {p.wert.stempel ? 'der Stempel' : 'die Unterschrift'} kommt.</p>
        <button class="knopf still" onClick={() => p.onWert(nachStrich(p.wert))}>Doch nicht</button>
      </Show>
      {fenster()}
      <div class="skizze-loeschen"><button class="knopf klein" disabled={!eigene().length} onClick={weg}>Meinen letzten Strich löschen</button>
        <button class="knopf klein" disabled={eigene().length < 2} onClick={alleWeg}>Alle meine Striche löschen</button></div>
      <Show when={p.dabei?.().length}><p class="skizze-dabei" aria-live="polite">Gerade dabei: <For each={p.dabei!()}>{(x) => <span><i style={{ background: farbeVon(x.von) }} />{x.name}</span>}</For></p></Show>
      <Show when={!p.ablage && zeichnerVon(alle()).length}><p class="still-text klein-text skizze-von">Skizziert von: {zeichnerVon(alle()).map((x) => `${x.name} (${x.anzahl})`).join(' · ')}</p></Show>
      <p class="still-text klein-text nur-breit">Die Skizze liegt als eigene Ebene auf dem Ausdruck und bleibt, wenn er sich ändert. Wer die Seite gerade offen hat, sieht sie sofort.</p>
      </Show>
    </div>
  );
}

/** Die Zeichenebene (29.11.2026, ganz neu): eine eigene Ebene ÜBER dem Blatt – das Blatt selbst (Ausdruck, PDF-Seiten) wird beim Skizzieren
 *  nie angefasst oder neu gezeichnet. Gespeicherte Striche, die Zeiger der anderen und der Strich, der gerade entsteht, liegen hier; jeder
 *  Strich hängt wie bisher an einem Anker im Blatt (data-ziel/data-stelle) und wandert mit, wenn sich das Blatt ändert. Gezeichnet wird mit
 *  allen Zwischenpunkten der Maus (getCoalescedEvents), einmal je Bild. Maße ab der linken oberen Ecke des Ankers in seinen Einheiten
 *  (Ausdruck mm, PDF-Seite Tausendstel der Breite); jePx: Einheiten je Bildschirmpunkt; dicke: Linie in Einheiten.
 *  Die Ebene liegt im selben (positionierten) Kasten wie das Blatt; stand: ändert sich, wenn das Blatt neu gezeichnet ist. */
export function Skizzenebene(p: { an: () => boolean; werkzeug: () => Werkzeug; striche: () => Angeheftet[]; zeiger?: () => Angeheftet[]; stand?: () => unknown;
  jePx: (anker: Element) => number; dicke: number; bild?: BildAdresse; onStrich: (anker: string, s: Strich) => void; onZeigen?: (anker: string, x: number, y: number, entwurf?: Zeiger['entwurf']) => void;
  /** Stellschraube: Auswählen kann verschieben und (Unterschrift, Stempel) die Größe ändern – ohne: nur auswählen und löschen */
  onAendern?: (neu: { id: string; punkte: [number, number][] }[]) => void }) {
  let ebene!: HTMLDivElement, fest!: SVGGElement, live!: SVGGElement;
  const [mass, setMass] = createSignal(0);   // Größe der Ebene: danach die Lage der Anker neu messen
  onMount(() => { const ro = new ResizeObserver(() => setMass((n) => n + 1)); ro.observe(ebene); onCleanup(() => ro.disconnect()); });
  // Anker im Blatt finden – auch durch abgeschirmte Kästen hindurch (die Druckvorschau steht in einer Schatten-Wurzel)
  const blatt = (): ParentNode => { const k = ebene.parentElement!; const h = [...k.children].find((c) => c !== ebene && (c as HTMLElement).shadowRoot) as HTMLElement | undefined; return h?.shadowRoot ?? k; };
  const ankerEl = (anker: string): Element | null => { const [art, ...r] = anker.split(':'), wert = r.join(':').replace(/"/g, '\\"'); return blatt().querySelector(art === 'ziel' ? `[data-ziel="${wert}"]` : `[data-stelle="${wert}"]`); };
  const lage = (el: Element) => { const o = ebene.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, s: 1 / p.jePx(el) }; };
  // gespeicherte Striche und Zeiger: neu nur, wenn sich Striche, Blatt oder Größe ändern – nie beim Zeichnen
  createEffect(() => {
    void mass(); void p.stand?.();
    const alle = [...p.striche(), ...(p.zeiger?.() ?? [])], je = new Map<string, Angeheftet[]>();
    for (const x of alle) je.set(x.anker, [...(je.get(x.anker) ?? []), x]);
    let html = '';
    for (const [anker, l] of je) { const el = ankerEl(anker); if (!el) continue; const g = lage(el);
      html += `<g transform="translate(${g.x.toFixed(1)} ${g.y.toFixed(1)}) scale(${g.s})">${l.map((x) => strichGruppe(x, p.dicke, p.bild)).join('')}</g>`; }
    fest.innerHTML = html;
  });
  // Antippen: welcher Anker liegt unter dem Finger? (die Ebene kurz durchlässig, dann im Blatt nachsehen)
  const ankerUnter = (x: number, y: number): { el: Element; anker: string } | null => {
    ebene.style.pointerEvents = 'none';
    let el = document.elementFromPoint(x, y);
    while (el && (el as HTMLElement).shadowRoot) { const innen = (el as HTMLElement).shadowRoot!.elementFromPoint(x, y); if (!innen || innen === el) break; el = innen; }
    ebene.style.pointerEvents = '';
    const ziel = el?.closest?.('[data-ziel]:not([data-ziel="blatt"])'), stelle = el?.closest?.('[data-stelle]:not([data-stelle="seite"])');
    const a = ziel && (!stelle || stelle.contains(ziel)) ? ziel : stelle ?? el?.closest?.('[data-ziel="blatt"]');   // das nähere von beiden
    return a ? { el: a, anker: a.hasAttribute('data-ziel') ? `ziel:${a.getAttribute('data-ziel')}` : `stelle:${a.getAttribute('data-stelle')}` } : null;
  };
  const punkt = (x: number, y: number, el: Element): [number, number] => { const r = el.getBoundingClientRect(), k = p.jePx(el); return [(x - r.left) * k, (y - r.top) * k]; };
  // r, k, g: Lage und Maßstab des Ankers, einmal beim Aufsetzen gemessen (18.12.2026: je Mauspunkt neu gemessen, musste der Browser nach jedem
  // gezeichneten Bild die ganze Druckvorschau neu durchrechnen – der eigene Strich zog zäh nach). Während eines Strichs bewegt sich das Blatt nicht.
  let lauf: { el: Element; anker: string; punkte: [number, number][]; start: [number, number]; id: number; r: DOMRect; k: number; g: { x: number; y: number; s: number } } | null = null, bild = 0, zuletztGezeigt = 0;
  const imLauf = (x: number, y: number): [number, number] => [(x - lauf!.r.left) * lauf!.k, (y - lauf!.r.top) * lauf!.k];
  const zeigen = () => {   // einmal je Bild: nur der eine Strich, der gerade entsteht
    if (bild) return;
    bild = requestAnimationFrame(() => { bild = 0; if (!lauf) { live.innerHTML = ''; return; } const w = p.werkzeug(), g = lauf.g;
      if (w.form === 'auswahl' || w.form === 'radier') return;
      live.setAttribute('transform', `translate(${g.x} ${g.y}) scale(${g.s})`);
      live.innerHTML = strichPfad({ form: w.form, farbe: w.farbe, punkte: lauf.punkte, text: w.text, bild: w.bild }, p.dicke, p.bild); });
  };
  // Auswählen: Antippen nimmt den obersten Strich (Umschalt: dazu/weg), Aufziehen alle im Rahmen – nur Striche der Skizze
  let zug: { x: number; y: number; id: number; rahmen: HTMLDivElement; dazu: boolean } | null = null;
  // Verschieben (gewählte Striche greifen und ziehen) bzw. Größe ändern (Griff unten rechts an Unterschrift und Stempel)
  let schub: { x: number; y: number; id: number; ids: string[]; griff: boolean; dx: number; dy: number; f: number; bewegt: boolean } | null = null;
  const strichVon = (id: string) => p.striche().find((x) => x.id === id);
  const kNach = (id: string) => { const x = strichVon(id), el = x && ankerEl(x.anker); return el ? p.jePx(el) : 1; };
  const trifft = (sel: string, x: number, y: number, t = 6) => [...fest.querySelectorAll(sel)].filter((el) => { const b = el.getBoundingClientRect(); return x >= b.left - t && x <= b.right + t && y >= b.top - t && y <= b.bottom + t; });
  const schubZeigen = () => { if (!schub) return; for (const id of schub.ids) { const g = fest.querySelector(`[data-strich="${CSS.escape(id)}"]`); if (!g) continue; const k = kNach(id), st = strichVon(id)!.strich;
    if (schub.griff) { const [a0] = st.punkte as [number, number][]; g.setAttribute('transform', `translate(${a0![0]} ${a0![1]}) scale(${schub.f}) translate(${-a0![0]} ${-a0![1]})`); }
    else g.setAttribute('transform', `translate(${schub.dx * k} ${schub.dy * k})`); } };
  // Radiergummi: was der Zeiger berührt, wird blass; beim Loslassen geht die Liste an die Werkzeugleiste
  let wisch: { id: number; ids: Set<string> } | null = null;
  const wischen = (x: number, y: number) => {
    const t = 6;
    for (const el of fest.querySelectorAll<SVGElement>('[data-strich]')) {
      const id = el.getAttribute('data-strich'); if (!id || wisch!.ids.has(id)) continue;
      const b = el.getBoundingClientRect();
      if (x >= b.left - t && x <= b.right + t && y >= b.top - t && y <= b.bottom + t) { wisch!.ids.add(id); el.style.opacity = '0.2'; }
    }
  };
  const runter = (ev: PointerEvent) => {
    if (!p.an() || ev.button > 0) return;
    ev.preventDefault();
    const w = p.werkzeug();
    if (w.form === 'radier') { wisch = { id: ev.pointerId, ids: new Set() }; wischen(ev.clientX, ev.clientY); ebene.setPointerCapture(ev.pointerId); return; }
    if (w.form === 'auswahl' && p.onAendern) {
      const griff = trifft('[data-griff]', ev.clientX, ev.clientY, 10)[0]?.getAttribute('data-griff');
      const treffer = griff ? null : trifft('[data-strich]', ev.clientX, ev.clientY).slice(-1)[0]?.getAttribute('data-strich');
      const ids = griff ? [griff] : treffer ? (auswahl().has(treffer) ? [...auswahl()] : [treffer]) : [];
      if (ids.length) {
        if (!griff && !auswahl().has(treffer!)) setAuswahl(new Set([treffer!]));
        schub = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, ids, griff: !!griff, dx: 0, dy: 0, f: 1, bewegt: false };
        ebene.setPointerCapture(ev.pointerId); return;
      }
    }
    if (w.form === 'auswahl') {
      const rahmen = document.createElement('div'); rahmen.className = 'skizze-auswahlrahmen'; document.body.appendChild(rahmen);
      zug = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, rahmen, dazu: ev.shiftKey || ev.ctrlKey || ev.metaKey };
      ebene.setPointerCapture(ev.pointerId); return;
    }
    if ((w.form === 'text' && !w.text.trim()) || (w.form === 'bild' && !w.bild)) return;
    const a = ankerUnter(ev.clientX, ev.clientY); if (!a) return;
    { const r = a.el.getBoundingClientRect(), k = p.jePx(a.el), q: [number, number] = [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k]; lauf = { ...a, punkte: [q], start: q, id: ev.pointerId, r, k, g: lage(a.el) }; }
    ebene.setPointerCapture(ev.pointerId); zeigen();
  };
  const bewegt = (ev: PointerEvent) => {
    if (wisch && ev.pointerId === wisch.id) { for (const e of ev.getCoalescedEvents?.() ?? [ev]) wischen(e.clientX, e.clientY); return; }
    if (schub && ev.pointerId === schub.id) {
      const dx = ev.clientX - schub.x, dy = ev.clientY - schub.y;
      if (!schub.bewegt && Math.hypot(dx, dy) < 4) return; schub.bewegt = true;
      if (schub.griff) { const g = fest.querySelector(`[data-strich="${CSS.escape(schub.ids[0]!)}"]`), st = strichVon(schub.ids[0]!)?.strich;
        if (g && st) { const k = kNach(schub.ids[0]!), [a0, b0] = st.punkte as [number, number][], w = Math.abs(b0![0] - a0![0]) / k, h = Math.abs(b0![1] - a0![1]) / k;
          schub.f = Math.max(0.25, Math.min(6, Math.max((w + dx) / w, (h + dy) / h))); } }
      else { schub.dx = dx; schub.dy = dy; }
      schubZeigen(); return;
    }
    if (zug && ev.pointerId === zug.id) {
      const l = Math.min(zug.x, ev.clientX), o = Math.min(zug.y, ev.clientY);
      Object.assign(zug.rahmen.style, { left: `${l}px`, top: `${o}px`, width: `${Math.abs(ev.clientX - zug.x)}px`, height: `${Math.abs(ev.clientY - zug.y)}px` }); return;
    }
    // der eigene Zeiger für die anderen (gesendet wird ohnehin nur alle 300 ms) – auch ohne zu zeichnen, dann höchstens alle 100 ms nachgesehen
    if (p.onZeigen && p.an() && (lauf || Date.now() - zuletztGezeigt > 100)) { zuletztGezeigt = Date.now(); const a = lauf ?? ankerUnter(ev.clientX, ev.clientY); if (a) { const q = lauf ? imLauf(ev.clientX, ev.clientY) : punkt(ev.clientX, ev.clientY, a.el); p.onZeigen(a.anker, q[0], q[1], lauf && !['auswahl', 'radier', 'bild', 'text'].includes(p.werkzeug().form) ? { form: p.werkzeug().form as Form, farbe: p.werkzeug().farbe, punkte: lauf.punkte.slice(-600) } : undefined); } }
    if (!lauf || ev.pointerId !== lauf.id) return;
    const f = p.werkzeug().form; if (f === 'auswahl' || f === 'radier' || EIN_TIPP.includes(f)) return;
    // Pfeil wie im PDF-Editor: die Spitze dort, wo man zu ziehen beginnt (im Strich liegt die Spitze am letzten Punkt)
    if (ZWEI_PUNKTE.includes(f)) { const q = imLauf(ev.clientX, ev.clientY); lauf.punkte = f === 'pfeil' ? [q, lauf.start] : [lauf.start, q]; }
    else for (const e of ev.getCoalescedEvents?.() ?? [ev]) { const q = imLauf(e.clientX, e.clientY), l = lauf.punkte.at(-1)!; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.25 * p.dicke) lauf.punkte.push(q); }
    zeigen();
  };
  const hoch = (ev: PointerEvent) => {
    if (wisch && ev.pointerId === wisch.id) {
      const ids = [...wisch.ids]; wisch = null;
      for (const el of fest.querySelectorAll<SVGElement>('[data-strich]')) el.style.opacity = '';   // fremde bleiben sichtbar, eigene verschwinden mit dem Löschen
      if (ids.length) setRadiert(ids); return;
    }
    if (schub && ev.pointerId === schub.id) {
      const sb = schub; schub = null;
      if (!sb.bewegt) { if (!sb.griff) setAuswahl(new Set(sb.ids.length > 1 && auswahl().size > 1 ? [...auswahl()] : sb.ids.slice(-1))); return; }
      const neu = sb.ids.flatMap((id) => { const x = strichVon(id); if (!x) return []; const k = kNach(id);
        return [{ id, punkte: sb.griff ? skaliert(x.strich.punkte as [number, number][], sb.f) : verschoben(x.strich.punkte as [number, number][], sb.dx * k, sb.dy * k) }]; });
      p.onAendern!(neu);
      queueMicrotask(() => { for (const id of sb.ids) fest.querySelector(`[data-strich="${CSS.escape(id)}"]`)?.removeAttribute('transform'); });
      return;
    }
    if (zug && ev.pointerId === zug.id) {
      const z = zug; zug = null; z.rahmen.remove();
      const r = { l: Math.min(z.x, ev.clientX), o: Math.min(z.y, ev.clientY), r: Math.max(z.x, ev.clientX), u: Math.max(z.y, ev.clientY) };
      const getippt = r.r - r.l < 5 && r.u - r.o < 5, t = 6, alle = [...fest.querySelectorAll('[data-strich]')];
      const treffer = getippt ? alle.filter((el) => { const b = el.getBoundingClientRect(); return ev.clientX >= b.left - t && ev.clientX <= b.right + t && ev.clientY >= b.top - t && ev.clientY <= b.bottom + t; }).slice(-1)
        : alle.filter((el) => { const b = el.getBoundingClientRect(); return b.left < r.r && b.right > r.l && b.top < r.u && b.bottom > r.o; });
      const ids = treffer.map((el) => el.getAttribute('data-strich')!).filter(Boolean);
      if (z.dazu) { const n = new Set(auswahl()); for (const id of ids) { if (n.has(id) && getippt) n.delete(id); else n.add(id); } setAuswahl(n); } else setAuswahl(new Set(ids));
      return;
    }
    if (!lauf || ev.pointerId !== lauf.id) return;
    const l = lauf, w = p.werkzeug(); lauf = null; zeigen();
    if (w.form === 'auswahl' || w.form === 'radier') return;
    // Unterschrift: der Kasten beginnt an der angetippten Stelle (Maß wie die Linien: beim Ausdruck rund 100 × 36 mm – Wunsch 11.12.2026: doppelt so groß)
    if (w.form === 'bild') {   // Unterschrift: Kasten wie eine Unterschriftszeile; Stempel: nach seinem Seitenverhältnis, mittig an der Stelle
      const [x0, y0] = l.punkte[0]!, v = w.verhaeltnis ?? 216 / 78, h0 = w.stempel ? p.dicke * 36 : p.dicke * 78, b = Math.min(w.stempel ? p.dicke * 110 : p.dicke * 216, h0 * v), h = b / v;
      // der Kasten bleibt auf dem Blatt (18.12.2026): am Rand angetippt, rückt er hinein – sonst lag der Griff zum Vergrößern außerhalb, nicht erreichbar
      const s = (l.el.closest('[data-ziel]') ?? l.el).getBoundingClientRect(), rand = { l: (s.left - l.r.left) * l.k, r: (s.right - l.r.left) * l.k, o: (s.top - l.r.top) * l.k, u: (s.bottom - l.r.top) * l.k };
      const links = w.stempel ? x0 - b / 2 : x0, x = Math.max(rand.l, Math.min(rand.r - b, links)) + (w.stempel ? b / 2 : 0), y = Math.max(rand.o + h / 2, Math.min(rand.u - h / 2, y0));   // Unterschrift 15.12.2026 noch einmal 30 % größer; Rahmen im Seitenverhältnis des Bildes
      p.onStrich(l.anker, { form: 'bild', farbe: w.farbe, punkte: w.stempel ? [[x - b / 2, y - h / 2], [x + b / 2, y + h / 2]] : [[x, y - h / 2], [x + b, y + h / 2]], text: w.text, bild: w.bild }); return;
    }
    if (!(ZWEI_PUNKTE.includes(w.form) && l.punkte.length < 2)) p.onStrich(l.anker, { form: w.form, farbe: w.farbe, punkte: l.punkte, ...(w.form === 'text' ? { text: w.text.trim() } : {}) });
    { const q = l.punkte.at(-1); if (q && p.onZeigen) p.onZeigen(l.anker, q[0], q[1]); }   // den Entwurf bei den anderen gleich zurücknehmen – jetzt kommt der fertige Strich
  };
  return (
    <div class="skizzenebene" classList={{ an: p.an(), auswahl: p.werkzeug().form === 'auswahl', radier: p.werkzeug().form === 'radier' }} ref={ebene} style={{ 'touch-action': p.an() ? 'none' : 'auto' }}
      onPointerDown={runter} onPointerMove={bewegt} onPointerUp={hoch} onPointerCancel={hoch} aria-hidden="true">
      <svg class="skizzenebene-svg"><g ref={fest} /><g ref={live} /></svg>
    </div>
  );
}

/** Ein PDF mit den Strichen darauf (E4: „PDF herunterladen“ mit Skizze) – auf dem Gerät, als Linien im PDF (nicht als Bild),
 *  auf jeder Seite unten der Vermerk „kommentiert von … am …“. Die Datei im Projektordner bleibt, wie sie ist. */
export async function pdfMitSkizze(daten: Uint8Array, zeilen: { werte: Record<string, unknown> }[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
  const dok = await PDFDocument.load(daten, { ignoreEncryption: true });
  const schrift = await dok.embedFont(StandardFonts.Helvetica);
  const farbe = (hex: string) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
  // Helvetica kennt nur WinAnsi: Umlaute ja, anderes wird zum Fragezeichen
  const lesbar = (t: string) => t.replace(/[^\x20-\x7e\u00a0-\u00ff€]/g, '?');
  const seiten = dok.getPages(), striche = angeheftet(zeilen);
  const zeit = new Date().toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const wer = zeichnerVon(zeilen).map((x) => x.name).join(', ');   // Vermerk: wer gezeichnet hat (Wunsch 03.12.2026)
  for (const [i, seite] of seiten.entries()) {
    const hier = striche.filter((x) => x.anker === `ziel:seite:${i + 1}`);
    if (!hier.length) continue;
    const c = seite.getCropBox(), box = { x: c.x, y: c.y, breite: c.width, hoehe: c.height }, r = seite.getRotation().angle;
    const s = ((r % 180 === 0 ? c.width : c.height) / 1000);   // pt je Tausendstel der gezeigten Breite
    for (const { strich } of hier) {
      const f = farbe(strich.farbe);
      for (const zug of strichLinien(strich, 2.5)) for (let k = 1; k < zug.length; k++) {
        const [a, b] = [aufSeite(zug[k - 1]!, box, r), aufSeite(zug[k]!, box, r)];
        const marker = strich.form === 'marker';
        seite.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: (marker ? 15 : 2.5) * s, color: f, lineCap: 1, opacity: marker ? 0.35 : 1 });
      }
      if (strich.form === 'bild' && strich.bild) {   // Unterschrift: das Bild unten links im Kasten, Name und Datum direkt unter dieser Ecke (11.12.2026 – vorher mittig, der Vermerk stand weit daneben)
        const png = await dok.embedPng(new Uint8Array(await (await fetch(`/api/bild/${strich.bild}`, { credentials: 'same-origin' })).arrayBuffer()));
        const [a, b] = strich.punkte as [[number, number], [number, number]];
        const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]), k = Math.min(w / png.width, h / png.height);
        const bw = png.width * k, bh = png.height * k, x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]) + (h - bh);
        const [x, y] = aufSeite([x0, y0 + bh], box, r);
        seite.drawImage(png, { x, y, width: bw * s, height: bh * s, rotate: degrees(r) });
        if (strich.text) { const [tx, ty] = aufSeite([Math.min(a[0], b[0]), Math.max(a[1], b[1]) + 9], box, r); seite.drawText(lesbar(strich.text), { x: tx, y: ty, size: 10 * s, font: schrift, color: rgb(0.2, 0.2, 0.2), rotate: degrees(r) }); }
        continue;
      }
      if (strich.form === 'text' && strich.text) { const [x, y] = aufSeite(strich.punkte[0]!, box, r); seite.drawText(lesbar(strich.text), { x, y, size: 17.5 * s, font: schrift, color: f, rotate: degrees(r) }); }
    }
    // unten links (wie gezeigt): die Höhe der Seite in Tausendsteln ihrer gezeigten Breite
    const [x, y] = aufSeite([12, ((r % 180 === 0 ? c.height : c.width) / s) - 10], box, r);
    seite.drawText(lesbar(`kommentiert${wer ? ` von ${wer}` : ''} am ${zeit} (Skizze aus dem Bauportal)`), { x, y, size: Math.max(6, 12 * s), font: schrift, color: rgb(0.88, 0.2, 0.17), rotate: degrees(r) });
  }
  return dok.save();
}

// Gemeinsam skizzieren (E5, wie bisher): wo die anderen gerade zeigen. Solange skizziert wird, meldet das Gerät etwa
// dreimal je Sekunde den eigenen Zeiger (nur bei Bewegung) und holt jede Sekunde die der anderen.
export interface Zeiger { von: string; name: string; anker: string; x: number; y: number; entwurf?: { form: Form; farbe: string; punkte: [number, number][] } }
const ZEIGERFARBEN = ['#e5484d', '#2f7fe0', '#1f9d55', '#e08a00', '#8e4ec6', '#0e9aa7'];
export const farbeVon = (id: string) => ZEIGERFARBEN[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % ZEIGERFARBEN.length]!;

/** Aufrufen, wenn das Skizzieren beginnt; die Rückgabe beendet es. zeiger: die der anderen; zeigen: den eigenen melden. */
export interface Dabei { von: string; name: string }
export function gemeinsam(ziel: string): { zeiger: () => Zeiger[]; dabei: () => Dabei[]; zeigen: (anker: string, x: number, y: number, entwurf?: Zeiger['entwurf']) => void; ende: () => void } {
  const [zeiger, setZeiger] = createSignal<Zeiger[]>([]);
  const [dabei, setDabei] = createSignal<Dabei[]>([]);
  let offen: { anker: string; x: number; y: number; entwurf?: Zeiger['entwurf'] } | null = null, zuletzt = 0, aus = false;
  const senden = async (z?: { anker: string; x: number; y: number; entwurf?: Zeiger['entwurf'] } | { anker: '' }) => {
    try {
      const r = await rufOhneUhr<{ zeiger: Zeiger[]; dabei?: Dabei[] }>('/api/skizze/zeiger', { ziel, ...(z ?? {}) });
      if (!aus) { setZeiger((alt) => (JSON.stringify(alt) === JSON.stringify(r.zeiger) ? alt : r.zeiger)); setDabei((alt) => (JSON.stringify(alt) === JSON.stringify(r.dabei ?? []) ? alt : r.dabei ?? [])); }   // nur bei Änderung – sonst zeichnete jede Antwort neu
    }
    catch { /* ohne Netz: keine Zeiger, die Striche kommen über den Abgleich nach */ }
  };
  const takt = setInterval(() => { if (offen && Date.now() - zuletzt > 120) { zuletzt = Date.now(); const z = offen; offen = null; void senden(z); } else if (Date.now() - zuletzt > (dabei().length ? 250 : 1000)) { zuletzt = Date.now(); void senden(); } }, 60);
  void senden();   // gleich ankündigen: die anderen sehen sofort, wer dazugekommen ist
  const ende = () => { if (aus) return; aus = true; clearInterval(takt); setZeiger([]); setDabei([]); void senden({ anker: '' }); };
  onCleanup(ende);
  // mit jemandem zusammen: Zeiger und der Strich, der gerade entsteht, alle 120 ms; zuhören alle 250 ms (18.12.2026, vorher 300 ms bzw. 1 s)
  return { zeiger, dabei, zeigen: (anker, x, y, entwurf) => { offen = { anker, x, y, ...(entwurf ? { entwurf } : {}) }; }, ende };
}

/** Die Zeiger der anderen als Striche (Ring und Name in ihrer Farbe) – gezeichnet wie die Skizze. groesse: Ring in Einheiten des Ziels. */
export const zeigerAlsStriche = (l: Zeiger[], groesse: number): Angeheftet[] => l.flatMap((z) => {
  const farbe = farbeVon(z.von);
  return [...(z.entwurf ? [{ anker: z.anker, strich: { form: z.entwurf.form, farbe: z.entwurf.farbe, punkte: z.entwurf.punkte } }] : []),{ anker: z.anker, strich: { form: 'kreis' as const, farbe, punkte: [[z.x - groesse, z.y - groesse], [z.x + groesse, z.y + groesse]] as [number, number][] } },
    { anker: z.anker, strich: { form: 'text' as const, farbe, punkte: [[z.x + groesse * 1.4, z.y + groesse * 2.6]] as [number, number][], text: z.name } }];
});
