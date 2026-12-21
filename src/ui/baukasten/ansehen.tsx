// Baustein „Ansehen“: Fotos und PDFs im Fenster des Bauportals ansehen und blättern – nie ein neuer Tab oder der Betrachter des
// Browsers (wie im bisherigen Bauportal: am Handy käme man sonst nicht zurück). ‹ › , Pfeiltasten und Wischen gehen durch die Reihe,
// Esc oder × schließt, „Herunterladen“ holt das Original. Aufruf: ansehen([{ url, name, typ }], start).
import { For, Show, createEffect, createResource, createSignal, on, onCleanup, onMount } from 'solid-js';
import { PdfAnsicht } from './pdfansicht';
import { Zeichen } from './zeichen';
import { Dialog } from './dialog';
import { darf, ruf, zustand } from '../unterbau/api';
import { base64 } from './dateiwahl';
import { hinweis, fehlerMelden } from '../unterbau/meldungen';
import { angeheftet } from '../../kern/skizze';
import { telefon } from '../unterbau/geraet';
import { Skizzenwerkzeug, WERKZEUG_AB_WERK, auswahl, gemeinsam, nachStrich, pdfMitSkizze, Skizzenebene, strichSpeichern, stricheAendern, striche, zeigerAlsStriche, type Dabei, type Zeiger } from './skizze';
import { herunterladen } from '../unterbau/herunterladen';
import { MailText } from './mailtext';

/** skizze: auf dieses PDF lässt sich skizzieren (E3, 27.11.2026) – die Striche liegen als eigene Ebene darauf (Ziel, Projekt). */
/** vorschau: kleines Bild für die Reihe links (sonst das Foto selbst bzw. „PDF“) */
export interface Ansehbar { url: string; name: string; typ: 'bild' | 'pdf' | 'mail'; skizze?: { projekt: string; ziel: string }; vorschau?: string }
const [reihe, setReihe] = createSignal<{ l: Ansehbar[]; i: number; nachZu?: () => void } | null>(null);
/** nachZu: nach dem Schließen (z. B. Eingeladene:r verlässt den Plan → zur Planliste, 18.12.2026) */
export const ansehen = (l: Ansehbar[], start = 0, mitSkizze = false, nachZu?: () => void) => {
  if (!l.length) return;
  const i = Math.max(0, Math.min(l.length - 1, start));
  setReihe({ l, i, nachZu }); if (mitSkizze) setGleichSkizzieren(true);
};
/** Der Pfad eines Plans im Projektordner aus dem Ziel der Skizze („datei:<pfad>“) – leer für Dokumente und alles andere. */
const planPfadVon = (ziel: string) => (ziel.startsWith('datei:') && !ziel.startsWith('datei:dokument/') ? ziel.slice(6) : '');
/** Im Bauportal PDF-Editor öffnen (Wunsch 03.12.2026): Link mit Schlüssel nur für diese Datei (server/pdfeditor.ts). */
async function imEditorOeffnen(projekt: string, pfad: string) {
  try { location.href = (await ruf<{ link: string }>(`/api/pdfeditor/oeffnen?projekt=${encodeURIComponent(projekt)}&pfad=${encodeURIComponent(pfad)}`)).link; }
  catch (err) { hinweis(`Der Bauportal PDF-Editor ließ sich nicht öffnen: ${(err as Error).message}`, { art: 'fehler' }); }
}
/** Stellschraube: „👥 Einladen …“ beim Skizzieren – gesetzt von der App (ui/skizzeeinladen.tsx), der Baustein kennt sie nicht */
export const [einladenBeimSkizzieren, setEinladenBeimSkizzieren] = createSignal<((e: { ziel: string; projekt: string; name: string; pfad?: string }) => void) | undefined>();
/** gleich beim Skizzieren beginnen (Einladung zum gemeinsamen Skizzieren) */
const [gleichSkizzieren, setGleichSkizzieren] = createSignal(false);
/** Art nach dem Dateinamen: Bild, PDF – sonst nichts zum Ansehen (dann lädt der Aufrufer die Datei herunter). */
export const ansehArt = (name: string): Ansehbar['typ'] | null => (/\.(jpe?g|png|webp|gif)$/i.test(name) ? 'bild' : /\.pdf$/i.test(name) ? 'pdf' : null);

/** Eine Datei öffnen wie überall im Bauportal: Fotos und PDFs ansehen (mit den übrigen der Liste zum Blättern), alles andere herunterladen. */
/** Gespeicherte Mails (.eml) aus dem Projektordner wie im Postfach ansehen (Wunsch 11.12.2026) – gelesen vom Server, nicht im Browser. */
const MAIL_AUS = '/api/ablage/datei?';
/** Namen können Pfade sein (Dateien mit Unterordnern, 18.12.2026) – gezeigt und heruntergeladen wird der Dateiname, der Pfad steht im Hinweis */
const kurz = (n: string) => n.split('/').pop() || n;
const artVon = (x: { name: string; url: string }): Ansehbar['typ'] | null => ansehArt(x.name) ?? (/\.eml$/i.test(x.name) && x.url.startsWith(MAIL_AUS) ? 'mail' : null);
export function dateiZeigen(liste: { name: string; url: string; laden: string; skizze?: Ansehbar['skizze']; vorschau?: string }[], name: string): void {
  const d = liste.find((x) => x.name === name); if (!d) return;
  if (!artVon(d)) { const a = document.createElement('a'); a.href = d.laden; a.download = kurz(name); a.click(); return; }
  const l = liste.filter((x) => artVon(x));
  ansehen(l.map((x) => ({ url: x.url, name: x.name, typ: artVon(x)!, skizze: x.skizze, vorschau: x.vorschau })), l.indexOf(d));
}

export function Ansehen() {
  const jetzt = () => { const r = reihe(); return r ? r.l[r.i] : undefined; };
  const schritt = (d: -1 | 1) => { const r = reihe(); if (r && r.l[r.i + d]) { setSkizzieren(false); setReihe({ ...r, i: r.i + d }); } };
  const zu = () => { const nach = reihe()?.nachZu; setSkizzieren(false); setReihe(null); nach?.(); };
  // Vergrößern wie bisher (ansehen.js): − / % / +, Strg+Mausrad, Doppelklick (100 % → größer, sonst eine Stufe zurück);
  // 100 % = auf Breite. Beim Blättern wieder 100 %.
  const [zoom, setZoom] = createSignal(1);
  createEffect(on(() => reihe()?.i, () => setZoom(1)));
  const stufe = (d: -1 | 1) => setZoom((z) => Math.max(0.3, Math.min(5, d > 0 ? z * 1.4 : z / 1.4)));
  const rad = (e: WheelEvent) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); stufe(e.deltaY < 0 ? 1 : -1); };
  // Ansehen · Skizzieren (E1): je Seite eine Ebene mit den Strichen, gezeichnet in Tausendsteln der Seitenbreite
  const [skizzieren, setSkizzieren] = createSignal(false);
  createEffect(() => { if (gleichSkizzieren() && reihe()) { setGleichSkizzieren(false); setSkizzieren(true); } });
  const [werkzeug, setWerkzeug] = createSignal(WERKZEUG_AB_WERK);
  const skizze = () => (jetzt()?.typ === 'pdf' ? jetzt()!.skizze : undefined);
  const kannSkizzieren = () => !!skizze() && darf('skizzenstrich', 'schreiben');
  const aufDatei = () => (skizze() ? striche(skizze()!.ziel) : []);
  const [mit, setMit] = createSignal<{ zeiger: () => Zeiger[]; dabei: () => Dabei[]; zeigen: (anker: string, x: number, y: number, entwurf?: Zeiger['entwurf']) => void } | null>(null);
  createEffect(() => { const s = skizze(); if (!skizzieren() || !s) { setMit(null); return; } setMit(gemeinsam(s.ziel)); onCleanup(() => setMit(null)); });
  // Skizzieren: die Zeichenebene über den Seiten (Maße in Tausendsteln der Seitenbreite) – die Seiten selbst werden nie neu gezeichnet
  const zeichenebene = () => <Skizzenebene an={skizzieren} werkzeug={werkzeug} dicke={2.5} jePx={(a) => 1000 / a.getBoundingClientRect().width}
    striche={() => angeheftet(aufDatei()).map((x) => ({ ...x, gewaehlt: !!x.id && auswahl().has(x.id) }))} zeiger={() => zeigerAlsStriche(mit()?.zeiger() ?? [], 6)}
    onStrich={(anker, st) => { const s = skizze(); if (s) strichSpeichern(s.projekt, s.ziel, anker, st); setWerkzeug(nachStrich(werkzeug())); }} onAendern={stricheAendern} onZeigen={(anker, x, y, entwurf) => mit()?.zeigen(anker, x, y, entwurf)} />;
  // Wahlweise im PDF-Editor kommentieren
  const imEditor = () => { const s = skizze(); if (s) void imEditorOeffnen(s.projekt, planPfad()); };
  const [frage, setFrage] = createSignal(false);
  const taste = (e: KeyboardEvent) => {
    if (!reihe()) return;
    if (e.key === 'Escape') { e.preventDefault(); zu(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); schritt(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); schritt(1); }
  };
  onMount(() => { addEventListener('keydown', taste, true); onCleanup(() => removeEventListener('keydown', taste, true)); });
  let wischX = 0;
  // wie bisher am Rechner: links die Reihe als kleine Bilder (mehrere Dateien) bzw. die Seiten eines PDFs ab drei Seiten
  const [breit, setBreit] = createSignal(false);
  onMount(() => { const m = matchMedia('(pointer: fine) and (min-width: 900px)'), f = () => setBreit(m.matches); f(); m.addEventListener('change', f); onCleanup(() => m.removeEventListener('change', f)); });
  const mitReihe = () => breit() && (reihe()?.l.length ?? 0) > 1;
  let reiheEl: HTMLElement | undefined;
  createEffect(on(() => reihe()?.i, () => queueMicrotask(() => reiheEl?.querySelector('.aktiv')?.scrollIntoView({ block: 'nearest' }))));
  const [pdf] = createResource(() => (jetzt()?.typ === 'pdf' ? jetzt()!.url : false), async (url) => (await fetch(url)).blob());
  const original = () => { const j = jetzt(); if (!j) return; const a = document.createElement('a'); a.href = j.url + (j.url.includes('?') ? '&' : '?') + 'laden=1'; a.download = kurz(j.name); a.click(); };
  // „mit Skizze?“ (E4): nur, wenn auf dem PDF skizziert ist – dann entsteht das PDF mit den Strichen hier auf dem Gerät
  const laden = () => (aufDatei().length ? setFrage(true) : original());
  const mitSkizze = async () => {
    setFrage(false);
    const j = jetzt(), b = pdf(); if (!j || !b) return;
    let neu: Uint8Array;
    try { neu = await pdfMitSkizze(new Uint8Array(await b.arrayBuffer()), aufDatei()); }
    catch (err) { hinweis(`Das PDF mit Skizze ließ sich nicht erzeugen: ${(err as Error).message}`, { art: 'fehler' }); return; }
    herunterladen(new Blob([neu as BlobPart], { type: 'application/pdf' }), kurz(j.name).replace(/\.pdf$/i, ' (mit Skizze).pdf'));
  };
  // „In den Plan übernehmen“ (E3): das PDF mit den Kommentaren neben den Plan im Projektordner – nur für Dateien dort
  const planPfad = () => planPfadVon(skizze()?.ziel ?? '');
  const test = () => zustand()?.umgebung === 'test';
  const [laeuft, setLaeuft] = createSignal(false);
  const uebernehmen = async () => {
    const s = skizze(), b = pdf(); if (!s || !b) return;
    setLaeuft(true);
    try {
      const neu = await pdfMitSkizze(new Uint8Array(await b.arrayBuffer()), aufDatei());
      const r = await ruf<{ pfad: string }>('/api/ablage/kommentiert', { projekt: s.projekt, pfad: planPfad(), inhalt: await base64(new Blob([neu as BlobPart])) });
      hinweis(`Neben den Plan gelegt: ${r.pfad}`);
    } catch (err) { fehlerMelden(err); }
    finally { setLaeuft(false); }
  };
  return (
    <Show when={reihe() && jetzt()}>{(_) => (
      <div class="ansehen" role="dialog" aria-modal="true" aria-label={`Ansehen: ${kurz(jetzt()!.name)}`}
        onPointerDown={(e) => { wischX = e.clientX; }} onPointerUp={(e) => { const d = e.clientX - wischX; if (!skizzieren() && e.pointerType !== 'mouse' && Math.abs(d) > 60) schritt(d < 0 ? 1 : -1); }}>
        <div class="ansehen-kopf">
          <button class="knopf still auf-dunkel ohne-rand" aria-label="Voriges" disabled={reihe()!.i <= 0} onClick={() => schritt(-1)}><Zeichen name="links" groesse={20} /></button>
          <span class="ansehen-zahl">{reihe()!.i + 1} von {reihe()!.l.length}</span>
          <button class="knopf still auf-dunkel ohne-rand" aria-label="Nächstes" disabled={reihe()!.i >= reihe()!.l.length - 1} onClick={() => schritt(1)}><Zeichen name="rechts" groesse={20} /></button>
          <span class="ansehen-name" title={jetzt()!.name}>{kurz(jetzt()!.name)}</span>
          <Show when={kannSkizzieren()}>
            <button class="knopf still auf-dunkel ohne-rand" aria-pressed={skizzieren()} title={skizzieren() ? 'Zurück zum Ansehen' : 'Auf dem PDF skizzieren'} onClick={() => setSkizzieren(!skizzieren())}>{skizzieren() ? 'Ansehen' : '✏️ Skizzieren'}</button>
          </Show>
          <Show when={kannSkizzieren() && planPfad()}>
            <button class="knopf still auf-dunkel ohne-rand nur-breit" title="Im Bauportal PDF-Editor für Windows kommentieren – die Skizzen landen hier wie auf der Webseite" onClick={imEditor}>Im Bauportal PDF-Editor</button>
          </Show>
          <Show when={jetzt()!.typ !== 'mail'}>
          <span class="ansehen-zoom nur-breit-flex" role="group" aria-label="Vergrößerung">
            <button class="knopf still auf-dunkel ohne-rand" aria-label="Verkleinern" onClick={() => stufe(-1)}>−</button>
            <button class="knopf still auf-dunkel ohne-rand ansehen-prozent" title="Auf Breite (zurück auf 100 %)" onClick={() => setZoom(1)}>{Math.round(zoom() * 100)} %</button>
            <button class="knopf still auf-dunkel ohne-rand" aria-label="Vergrößern" onClick={() => stufe(1)}>+</button></span></Show>
          <button class="knopf still auf-dunkel ohne-rand" aria-label="Herunterladen" title="Original herunterladen" onClick={laden}><Zeichen name="export" groesse={18} /></button>
          <button class="knopf still auf-dunkel ohne-rand" aria-label="Schließen" title="Schließen (Esc)" onClick={zu}><Zeichen name="schliessen" groesse={20} /></button>
        </div>
        <div class="ansehen-koerper">
        <Show when={mitReihe()}>
          <nav class="ansehen-reihe" ref={reiheEl} aria-label="Dateien der Reihe"><For each={reihe()!.l}>{(x, k) =>
            <button type="button" classList={{ aktiv: k() === reihe()!.i }} title={x.name} onClick={() => { setSkizzieren(false); setReihe({ ...reihe()!, i: k() }); }}>
              <span class="ansehen-reihe-bild"><Show when={x.vorschau || x.typ === 'bild'} fallback={<b>{x.typ === 'mail' ? '✉' : 'PDF'}</b>}><img src={x.vorschau ?? x.url} alt="" loading="lazy" /></Show></span>
              <small>{kurz(x.name)}</small></button>}</For></nav>
        </Show>
        <div class="ansehen-inhalt" classList={{ gross: zoom() !== 1 }} onWheel={rad} onDblClick={() => { if (!skizzieren()) stufe(zoom() === 1 ? 1 : -1); }}>
          <Show when={jetzt()!.typ !== 'mail'} fallback={<MailAnsicht url={jetzt()!.url.replace(MAIL_AUS, '/api/ablage/mail?')} />}>
          <Show when={jetzt()!.typ === 'bild'} fallback={<Show when={pdf.state === 'ready' && pdf()} fallback={<p class="still-text">PDF wird geladen …</p>}>{(b) => <PdfAnsicht inhalt={b()} titel={kurz(jetzt()!.name)} zoom={zoom()} seitenleiste={breit() && !mitReihe()} darueber={skizze() ? zeichenebene() : undefined} />}</Show>}>
            <img src={jetzt()!.url} alt={kurz(jetzt()!.name)} style={zoom() !== 1 ? { width: `${zoom() * 100}%`, 'max-width': 'none', 'max-height': 'none' } : undefined} />
          </Show>
          </Show>
          <Show when={skizzieren() && skizze()}>{(s) => {
            const leiste = () => <Skizzenwerkzeug ziel={s().ziel} wert={werkzeug()} onWert={setWerkzeug} dabei={() => mit()?.dabei() ?? []}
              einladen={einladenBeimSkizzieren() ? () => einladenBeimSkizzieren()!({ ziel: s().ziel, projekt: s().projekt, name: jetzt()!.name, pfad: s().ziel.startsWith('datei:') && !s().ziel.startsWith('datei:dokument/') ? s().ziel.slice(6) : undefined }) : undefined}
              mehr={() => (planPfad() ? [{ titel: 'In den Plan übernehmen', gesperrt: laeuft() || !aufDatei().length || test(), tun: () => void uebernehmen() }] : [])} />;
            // am Handy (18.12.2026): nur die kompakte Leiste unten bzw. quer rechts, „In den Plan übernehmen“ unter ⋯
            return <Show when={!telefon()} fallback={leiste()}><div class="ansehen-skizze">{leiste()}
              <Show when={planPfad()}><button class="knopf" disabled={laeuft() || !aufDatei().length || test()} title={test() ? 'Der Testserver darf den Dateiserver nur lesen – übernehmen geht auf dem Produktivserver' : 'Ein PDF mit den Kommentaren neben den Plan legen (kein neuer Planindex)'}
                onClick={() => void uebernehmen()}>{laeuft() ? 'Wird übernommen …' : 'In den Plan übernehmen'}</button></Show></div></Show>;
          }}</Show>
        </div>
        </div>
        <Show when={frage()}>
          <Dialog titel="Mit Skizze?" onAbbrechen={() => setFrage(false)} knoepfe={<>
            <button class="knopf" onClick={() => setFrage(false)}>Abbrechen</button>
            <button class="knopf" onClick={() => { setFrage(false); original(); }}>Ohne Skizze</button>
            <button class="knopf haupt" onClick={() => void mitSkizze()}>Mit Skizze</button></>}>
            <p>Auf diesem PDF ist skizziert ({aufDatei().length} {aufDatei().length === 1 ? 'Strich' : 'Striche'}). Soll die Skizze mit ins PDF?</p>
          </Dialog>
        </Show>
      </div>
    )}</Show>
  );
}

/** Eine gespeicherte Mail beim Ansehen: Kopf (Von, An, Cc, Datum, Betreff, Anhänge) und der Text wie geschrieben (Baustein Mailtext). */
function MailAnsicht(p: { url: string }) {
  const [m] = createResource(() => p.url, (u) => ruf<{ von: string; an: string; cc: string; betreff: string; datum: string; text: string; anhaenge: { name: string }[] }>(u));
  const zeile = (t: string, w: string) => (w ? <><dt>{t}</dt><dd>{w}</dd></> : null);
  return (
    <div class="ansehen-mail">
      <Show when={!m.error} fallback={<p class="fehler-text">Die Mail lässt sich nicht lesen – bitte herunterladen.</p>}>
        <Show when={m()} fallback={<p class="still-text">Mail wird gelesen …</p>}>{(x) => <>
          <h2>{x().betreff || '(ohne Betreff)'}</h2>
          <dl class="ansehen-mail-kopf">{zeile('Von', x().von)}{zeile('An', x().an)}{zeile('Cc', x().cc)}
            {zeile('Datum', x().datum ? new Date(x().datum).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '')}
            {zeile('Anhänge', x().anhaenge.map((a) => a.name).join(', '))}</dl>
          <MailText adresse={p.url} text={x().text} laedt={false} /></>}</Show>
      </Show>
    </div>
  );
}
