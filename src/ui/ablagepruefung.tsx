// Verwaltung → System → Ablage aufräumen (wie im alten Bauportal, GO 05.12.2026): den Dateiserver untersuchen lassen – nur lesen.
// Oben der Fortschritt (läuft im Hintergrund weiter, auch wenn die Seite zu ist), darunter je Art eine Kachel mit der Zahl und die
// Funde der gewählten Art; „Kein Problem“ blendet einen Fund aus, ein Klick auf einen Pfad kopiert ihn für den Explorer.
// Bericht als Excel. Server: src/server/ablagepruefung.ts, Auswertung: module/dateien/ablagepruefung.ts.
// Zeitraum (06.12.2026): 1 Tag · 1 Woche · 1 Monat · 1 Jahr · frei ab Datum · alles – gilt für die nächste Untersuchung, gemerkt im Browser.
import { For, Show, createResource, createSignal, onCleanup } from 'solid-js';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { Fortschritt } from './baukasten/fortschritt';
import { herunterladen } from './baukasten/herunterladen';
import { ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { projektId } from './projekt';
import { verweisname } from './unterbau/abgleich';
import { groesse } from './ordnerfenster';
import { xlsxSchreiben } from '../kern/xlsx';
import { Datumsfeld } from './baukasten/datum';
import { holen, merken } from './unterbau/speicher';
import { FUND_ARTEN, ZEITRAUM, type Ergebnis, type Fund, type FundArt, type Zeitraum } from '../module/dateien/ablagepruefung';

interface Antwort { stand: { laeuft: boolean; start: string; prozent: number; text: string; dateien: number; fehler: string; halt: boolean }; ergebnis: Ergebnis | null; ok: string[] }
const zeitText = (z: string) => (z ? new Date(z).toLocaleString('de', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const tag = (z: string) => (z ? new Date(z).toLocaleDateString('de') : '');
const explorer = (p: string) => p.replace(/\//g, '\\');
const ARTEN = Object.keys(FUND_ARTEN) as FundArt[];

export function AblageAufraeumen() {
  const [d, { mutate, refetch }] = createResource(() => ruf<Antwort>('/api/ablagepruefung'));
  const [zr, setZr] = createSignal<Zeitraum>(holen('ablagepruefung.zeitraum', 'alles')), [ab, setAb] = createSignal(holen('ablagepruefung.ab', ''));
  const zeitraum = () => ({ zeitraum: zr(), ab: ab() });
  const [art, setArt] = createSignal<FundArt>('doppelt'), [mitOk, setMitOk] = createSignal(false), [auf, setAuf] = createSignal(new Set<string>());
  const uhr = setInterval(() => { if (d()?.stand.laeuft) void refetch(); }, 3000);
  onCleanup(() => clearInterval(uhr));
  const tun = (pfad: string, body: unknown = {}) => ruf<Antwort>(pfad, body).then(mutate, fehlerMelden);
  const ok = () => new Set(d()?.ok ?? []);
  const funde = () => (d()?.ergebnis?.funde[art()] ?? []).filter((f) => mitOk() || !ok().has(f.schluessel));
  const excel = () => {
    const e = d()!.ergebnis!;
    const zeilen = [['Art', 'Fund', 'Angabe', 'Pfad', 'Größe', 'Geändert', 'Hinweis', 'Kein Problem'],
      ...ARTEN.flatMap((a) => e.funde[a].flatMap((f) => f.zeilen.map((z) => [FUND_ARTEN[a], f.titel, f.text, explorer(z.pfad), z.groesse || '', z.geaendert.slice(0, 10), z.hinweis, ok().has(f.schluessel) ? 'ja' : ''])))];
    herunterladen(new Blob([xlsxSchreiben(zeilen, 'Ablage aufräumen')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Ablage aufräumen ${e.zeit.slice(0, 10)}.xlsx`);
  };
  const kopieren = (p: string) => void navigator.clipboard?.writeText(explorer(p)).then(() => hinweis('Pfad kopiert'), () => hinweis(explorer(p)));
  const FundZeilen = (f: Fund) => {
    const alle = () => auf().has(f.schluessel) || f.zeilen.length <= 3;
    return (
      <div class="ab-fund" classList={{ ok: ok().has(f.schluessel) }}>
        <div class="ab-fund-kopf"><b>{f.titel}</b><Show when={f.text}><span class="still-text">· {f.text}</span></Show>
          <button type="button" class="knopf klein" onClick={() => void tun('/api/ablagepruefung/ok', { schluessel: f.schluessel, an: !ok().has(f.schluessel) })}>{ok().has(f.schluessel) ? 'Doch zeigen' : 'Kein Problem'}</button></div>
        <For each={alle() ? f.zeilen : f.zeilen.slice(0, 2)}>{(z) => (
          <div class="ab-zeile"><span class="ab-pfad" title="Klick kopiert den Pfad (für den Explorer)" onClick={() => kopieren(z.pfad)}>{explorer(z.pfad)}</span>
            <span class="still-text">{z.groesse && art() !== 'ordner' && art() !== 'verwaist' && art() !== 'ohne_nr' ? groesse(z.groesse) : ''}</span>
            <span class="still-text">{tag(z.geaendert)}</span><span class="ab-hinweis" classList={{ gut: z.hinweis === 'vermutlich richtig' }}>{z.hinweis}</span></div>)}</For>
        <Show when={!alle()}><button type="button" class="knopf klein" onClick={() => setAuf(new Set([...auf(), f.schluessel]))}>alle {f.zeilen.length} zeigen</button></Show>
      </div>
    );
  };
  return (
    <Rahmen schluessel="verwaltung.ablagepruefung" inhalt={<section class="blatt frei">
      <Show when={d()} fallback={<p class="still-text">{d.error ? (d.error as Error).message : 'Wird gelesen …'}</p>}>{(a) => (<>
        <Show when={a().stand.laeuft}><Kartenrahmen label="Fortschritt" titel="Untersuchung läuft">
          <Fortschritt titel="Untersuchung läuft" prozent={a().stand.prozent} start={a().stand.start}
            text={`${a().stand.text}${a().stand.dateien ? ` · ${a().stand.dateien.toLocaleString('de')} Dateien gelesen` : ''} · läuft im Hintergrund weiter, auch wenn die Seite zu ist`}
            knopf={<button type="button" class="knopf klein" disabled={a().stand.halt} onClick={() => void tun('/api/ablagepruefung/halt')}>{a().stand.halt ? 'Wird angehalten …' : 'Anhalten'}</button>} />
        </Kartenrahmen></Show>
        <Kartenrahmen label="Ablage aufräumen" titel="Ablage aufräumen">
          <p class="still-text">Untersucht den Dateiserver: doppelte Dateien und Ordner, Dateien am falschen Ort, verwaiste Ordner, Ordner ohne Projektnummer,
            alte Stände und leere Ordner. Es wird nur gelesen – verschoben oder gelöscht wird nichts.</p>
          <Show when={!a().stand.laeuft && a().stand.fehler}><p class="feld-fehler" role="alert">Die Untersuchung ist abgebrochen: {a().stand.fehler}</p></Show>
          <div class="reihe" role="group" aria-label="Zeitraum"><span class="still-text">Geändert in den letzten:</span>
            <For each={Object.keys(ZEITRAUM) as Zeitraum[]}>{(k) => (
              <button type="button" class="knopf klein" classList={{ haupt: zr() === k }} aria-pressed={zr() === k} disabled={a().stand.laeuft}
                onClick={() => { setZr(k); merken('ablagepruefung.zeitraum', k); }}>{ZEITRAUM[k]}</button>)}</For>
            <Show when={zr() === 'frei'}><span class="still-text">ab</span><Datumsfeld titel="ab Datum" wert={ab()} vorschlaege={[]} gesperrt={a().stand.laeuft}
              onWert={(w) => { setAb(w); merken('ablagepruefung.ab', w); }} /></Show>
          </div>
          <div class="reihe">
            <Show when={projektId()}><button type="button" class="knopf" disabled={a().stand.laeuft} onClick={() => void tun('/api/ablagepruefung/start', { projekt: projektId(), ...zeitraum() })}>Nur {verweisname('projekt', projektId()!)}</button></Show>
            <button type="button" class="knopf haupt" disabled={a().stand.laeuft} onClick={() => void tun('/api/ablagepruefung/start', zeitraum())}>{a().ergebnis ? 'Neu untersuchen' : 'Untersuchen'}</button>
            <Show when={a().ergebnis}><button type="button" class="knopf" onClick={excel}>Bericht als Excel</button>
              <button type="button" class="knopf" onClick={() => setMitOk(!mitOk())}>{mitOk() ? '„Kein Problem“ ausblenden' : '„Kein Problem“ auch zeigen'}</button></Show>
          </div>
          <Show when={a().ergebnis}>{(e) => <>
            <p class="still-text klein-text">Letzte Untersuchung: {zeitText(e().zeit)}{e().wer ? ` · ${e().wer}` : ''}{e().bereich === 'projekt' ? ' · nur ein Projekt' : ''}{e().seit ? ` · geändert seit ${tag(e().seit!)}` : ''} · {e().ordner} Ordner oben,
              {' '}{e().dateien.toLocaleString('de')} Dateien, {groesse(e().bytes)} · {Math.max(1, Math.round(e().dauer / 60))} Min.{e().angehalten ? ' · angehalten – nicht ausgewertet' : ''}</p>
            <Show when={e().fehlt.length}><details class="klein-text"><summary>{e().fehlt.length} Ordner nicht (ganz) gelesen</summary><For each={e().fehlt}>{(x) => <div class="still-text">{x}</div>}</For></details></Show>
          </>}</Show>
        </Kartenrahmen>
        <Show when={a().ergebnis} fallback={<Show when={!a().stand.laeuft}><p class="still-text">Noch nicht untersucht.</p></Show>}>{(e) => <>
          <div class="ab-zahlen" role="radiogroup" aria-label="Art der Funde"><For each={ARTEN}>{(k) => (
            <button type="button" role="radio" aria-checked={art() === k} class="ab-zahl" classList={{ an: art() === k }} onClick={() => setArt(k)}>
              <b>{(e().anzahl[k] ?? 0).toLocaleString('de')}</b><small>{FUND_ARTEN[k]}</small></button>)}</For></div>
          <Kartenrahmen label={FUND_ARTEN[art()]} titel={FUND_ARTEN[art()]}>
            <For each={funde()} fallback={<p class="still-text">Nichts gefunden.</p>}>{(f) => FundZeilen(f)}</For>
            <Show when={(e().anzahl[art()] ?? 0) > e().funde[art()].length}><p class="still-text klein-text">… und {(e().anzahl[art()] - e().funde[art()].length).toLocaleString('de')} weitere – nicht gespeichert.</p></Show>
          </Kartenrahmen>
        </>}</Show>
      </>)}</Show>
    </section>} />
  );
}
