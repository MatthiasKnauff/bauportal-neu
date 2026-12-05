// Druckdialog des Bauzeitenplans: Format, Ausrichtung, Maßstab, Zeitraum, Spalten und was mitgedruckt wird – mit
// Vorschau aus derselben Funktion, die auf dem Server das PDF baut. Die Einstellungen merkt sich das Gerät.
import { Datumsfeld } from './baukasten/datum';
import { Auswahlliste } from './baukasten/auswahlliste';
import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import { DRUCKSPALTEN, FORMATE, STANDARD, planDruck, type Detailstufe, type Druckoptionen } from '../module/bauzeitenplan/druck';
import type { Plan } from '../module/bauzeitenplan/plan';
import { sicht } from './unterbau/abgleich';
import { darf, ladeDatei, ruf, zustand } from './unterbau/api';
import { mailSchreiben } from './versand';
import { Dialog } from './baukasten/dialog';
import { hinweis } from './unterbau/meldungen';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { heuteIso } from '../kern/datum';
import { merken, holen } from './unterbau/speicher';

const MERKER = 'bzp.druck';
const gemerkt = (): Druckoptionen => ({ ...STANDARD, ...holen<Partial<Druckoptionen>>(MERKER, {}) });

export function PlanDrucken(p: { plan: Plan; projekt: string; version: string; onZu: () => void; detail?: Detailstufe; markiert?: string[] /* im Plan markierte Leistungen */ }) {
  // Detail wie gerade in der Ansicht (Grob · Mittel · Fein) – hier noch umstellbar, nicht gemerkt
  const [o, setO] = createSignal<Druckoptionen>({ ...gemerkt(), detail: p.detail ?? 'fein' });
  const setze = <K extends keyof Druckoptionen>(k: K, w: Druckoptionen[K]) => { const n = { ...o(), [k]: w }; setO(n); const { detail: _d, ...bleibt } = n; merken(MERKER, bleibt); };
  const [laeuft, setLaeuft] = createSignal(false);
  const test = () => zustand()!.umgebung === 'test';
  const projekt = () => sicht.projekt?.[p.projekt]?.werte ?? {};
  const daten = () => ({
    titel: `Bauzeitenplan ${[projekt().nummer, projekt().name].filter(Boolean).join(' · ')}`, unter: `Version „${sicht.version?.[p.version]?.werte.name ?? ''}“`,
    buero: String(sicht.buero?.[BUERO_ID]?.werte.name ?? ''), zeilen: p.plan.zeilen, links: p.plan.links, kal: p.plan.kal, ende: p.plan.erg.endeDatum, heute: heuteIso(),
  });
  const mit = () => ({ ...o(), markiert: p.markiert ?? [] });   // die Markierung gilt nur für diesen Druck, gemerkt wird nur der Haken
  const seite = createMemo(() => planDruck(daten(), mit()));
  // Vorschau so breit wie ihr Platz: das Blatt passt immer ganz hinein
  const [platz, setPlatz] = createSignal(680);
  const beobachten = (el: HTMLElement) => { const r = new ResizeObserver(() => setPlatz(Math.max(200, el.clientWidth - 30))); r.observe(el); onCleanup(() => r.disconnect()); };
  const zoom = () => Math.min(1, platz() / (seite().blatt.b * 3.7795));
  const vorschau = () => seite().html.replace('</style>', `body { background: #e9e9e4; zoom: ${zoom()}; padding: 12px; } .blatt { margin: 0 auto 16px; box-shadow: 0 1px 6px rgba(0,0,0,.25); }</style>`);
  const pdf = async () => { setLaeuft(true); try { await ladeDatei('/api/bauzeitenplan/pdf', { version: p.version, optionen: mit() }); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } finally { setLaeuft(false); } };
  const ablegen = async () => { setLaeuft(true); try { const r = await ruf<{ pfad: string }>('/api/bauzeitenplan/ablegen', { version: p.version, optionen: mit() }); hinweis(`Im Projektordner abgelegt: ${r.pfad}`); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } finally { setLaeuft(false); } };
  // Drucken wie bisher über den Drucker des Rechners: die Seiten in einem unsichtbaren Rahmen, dessen Druckdialog öffnet sich
  const drucken = () => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.srcdoc = seite().html;
    f.onload = () => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); }; document.body.appendChild(f);
  };
  // Senden wie bisher: der eine Mail-Dialog, Anhang ist der Plan mit diesen Einstellungen (entsteht beim Versand aus dem dann aktuellen Stand)
  const senden = () => { const v = String(sicht.version?.[p.version]?.werte.name ?? '');
    mailSchreiben({ ids: [], projekt: p.projekt, titel: 'Bauzeitenplan senden', betreff: `Bauzeitenplan ${[projekt().nummer, projekt().name].filter(Boolean).join(' · ')}`,
      anhaenge: [{ titel: `Bauzeitenplan „${v}“.pdf`, anhang: { art: 'bauzeitenplan', version: p.version, optionen: JSON.stringify(mit()) } }] }); p.onZu(); };
  const haken = (k: keyof Druckoptionen, titel: string) => <label class="druck-haken"><input type="checkbox" checked={o()[k] as boolean} onChange={(e) => setze(k, e.currentTarget.checked as never)} /> {titel}</label>;
  const zahl = (k: keyof Druckoptionen, titel: string, min: number, max: number, schritt = 1) => (
    <label class="druck-feld">{titel} <input type="number" min={min} max={max} step={schritt} value={Number(o()[k] ?? 0)} onChange={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n)) setze(k, Math.max(min, Math.min(max, n)) as never); }} /></label>
  );
  return (
    <Dialog titel="Bauzeitenplan drucken" gross onAbbrechen={p.onZu}
      knoepfe={<>
        <button class="knopf" title="Alle Einstellungen wie ab Werk" onClick={() => { setO({ ...STANDARD, detail: o().detail }); merken(MERKER, {}); }}>Standard</button>
        <button class="knopf" onClick={p.onZu}>Schließen</button>
        <button class="knopf" title="Mit dem Drucker des Rechners (wie bisher „Drucken …“)" onClick={drucken}>Drucken …</button>
        <button class="knopf" disabled={!darf('nachricht', 'schreiben')} title="Als PDF per Mail an Beteiligte des Projekts (wie bisher „✉ Senden“)" onClick={senden}>Senden …</button>
        <button class="knopf" disabled={laeuft() || test()} title={test() ? 'Der Testserver darf den Dateiserver nur lesen – ablegen geht auf dem Produktivserver' : 'Als PDF in den Ordner „Bauzeitenplan“ des Projekts'} onClick={ablegen}>Im Projektordner ablegen</button>
        <button class="knopf haupt" disabled={laeuft()} onClick={pdf}>{laeuft() ? 'PDF wird erzeugt …' : 'PDF herunterladen'}</button>
      </>}>
      <div class="plandruck">
        <div class="plandruck-optionen">
          <fieldset><legend>Titel</legend>
            <label class="druck-feld">Titel <input type="text" value={o().titel ?? ''} placeholder={daten().titel} onChange={(e) => setze('titel', e.currentTarget.value.trim() || undefined)} /></label>
          </fieldset>
          <fieldset><legend>Papier</legend>
            <div class="druck-feld">Format <Auswahlliste titel="Format" wert={o().format} onWert={(w) => setze('format', w)}
              optionen={Object.entries(FORMATE).map(([k, f]) => ({ wert: k, titel: `${f.titel}${f.b ? ` (${f.b} × ${f.h} mm)` : ''}` }))} /></div>
            <Show when={o().format === 'EIGEN'}>{zahl('eigenB', 'Breite mm', 50, 5000)}{zahl('eigenH', 'Höhe mm', 50, 5000)}</Show>
            <Show when={o().format === 'ROLLE'}>{zahl('rolle', 'Rollenbreite mm', 200, 1600)}<p class="still-text klein-text">Die Länge ergibt sich aus dem Plan.</p></Show>
            <Show when={o().format !== 'ROLLE'}><div class="reihe" role="radiogroup">
              <label class="druck-haken"><input type="radio" checked={o().quer} onChange={() => setze('quer', true)} /> quer</label>
              <label class="druck-haken"><input type="radio" checked={!o().quer} onChange={() => setze('quer', false)} /> hoch</label></div></Show>
            {zahl('rand', 'Rand mm', 0, 40)}
          </fieldset>
          <fieldset><legend>Detail</legend>
            <div class="reihe" role="radiogroup" aria-label="Detail">
              <For each={[['grob', 'Grob'], ['mittel', 'Mittel'], ['fein', 'Fein']] as const}>{([w, t]) =>
                <label class="druck-haken" title={w === 'grob' ? 'nur die obersten Gruppen' : w === 'mittel' ? 'Gruppen, die innersten zugeklappt' : 'alle Leistungen'}><input type="radio" name="plan-detail" checked={(o().detail ?? 'fein') === w} onChange={() => setze('detail', w)} /> {t}</label>}</For>
            </div>
          </fieldset>
          <fieldset><legend>Maßstab</legend>
            <label class="druck-haken"><input type="radio" checked={o().anpassen === 'breite'} onChange={() => setze('anpassen', 'breite')} /> an Seitenbreite anpassen</label>
            <Show when={o().anpassen === 'breite' && o().format !== 'ROLLE'}>{zahl('seitenBreit', 'auf Seiten breit', 1, 20)}</Show>
            <label class="druck-haken"><input type="radio" checked={o().anpassen === 'fest'} onChange={() => setze('anpassen', 'fest')} /> feste Zeitskala</label>
            <Show when={o().anpassen === 'fest'}>{zahl('mmJeTag', 'mm je Tag', 0.2, 20, 0.1)}</Show>
            {zahl('seitenHoch', 'Zeilen auf Seiten hoch (0: aus)', 0, 20)}
            {zahl('schrift', 'Schrift pt', 5, 14, 0.5)}
          </fieldset>
          <fieldset><legend>Zeitraum</legend>
            <label class="druck-feld">von <Datumsfeld titel="von" wert={o().von ?? ''} vorschlaege={[]} onWert={(w) => setze('von', /^\d{4}-/.test(w) ? w : undefined)} /></label>
            <label class="druck-feld">bis <Datumsfeld titel="bis" wert={o().bis ?? ''} vorschlaege={[{ titel: '+1 Monat', monate: 1, ab: 'von' }, { titel: '+3 Monate', monate: 3, ab: 'von' }, { titel: '+6 Monate', monate: 6, ab: 'von' }]} zusammenhang={{ von: o().von ?? null }} onWert={(w) => setze('bis', /^\d{4}-/.test(w) ? w : undefined)} /></label>
            <p class="still-text klein-text">Leer: der ganze Plan.</p>
          </fieldset>
          <fieldset><legend>Spalten</legend>
            <For each={DRUCKSPALTEN}>{(sp) => <label class="druck-haken"><input type="checkbox" checked={o().spalten.includes(sp.id)} onChange={(e) => setze('spalten', DRUCKSPALTEN.map((x) => x.id).filter((id) => (id === sp.id ? e.currentTarget.checked : o().spalten.includes(id))))} /> {sp.titel}</label>}</For>
            {haken('tabelleJedeSeite', 'Tabelle auf jeder Seite')}
          </fieldset>
          <fieldset><legend>Mitdrucken</legend>
            {haken('kritisch', 'Kritischer Weg')}{haken('baender', 'Bänderung (jede zweite Zeile getönt)')}
            <Show when={(p.markiert ?? []).length}>{haken('markieren', `Markierte Leistungen hervorheben (${p.markiert!.length})`)}</Show>{haken('heute', 'Heute-Linie')}{haken('legende', 'Legende')}{haken('kopf', 'Kopfzeile')}{haken('seitenzahl', 'Fußzeile mit Seitenzahl')}
            <div class="druck-feld">Pfeile <Auswahlliste titel="Pfeile" wert={o().pfeile} onWert={(w) => setze('pfeile', w as Druckoptionen['pfeile'])}
              optionen={[{ wert: 'keine', titel: 'keine' }, { wert: 'kritisch', titel: 'kritischer Weg' }, { wert: 'alle', titel: 'alle' }]} /></div>
          </fieldset>
        </div>
        <div class="plandruck-vorschau" ref={beobachten}>
          <p class="still-text klein-text">{seite().seiten} {seite().seiten === 1 ? 'Seite' : 'Seiten'} · {Math.round(seite().blatt.b)} × {Math.round(seite().blatt.h)} mm</p>
          <iframe title="Vorschau" srcdoc={vorschau()} />
        </div>
      </div>
    </Dialog>
  );
}
