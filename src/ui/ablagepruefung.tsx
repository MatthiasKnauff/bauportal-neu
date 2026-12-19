// Verwaltung → System → Ablage aufräumen (wie im alten Bauportal, GO 05.12.2026; neu nach Mock, entschieden 07.12.2026):
// oben die Suche (Zeitraum rückwärts oder ab Datum, alle Projekte oder Auswahl mit Häkchen, „Nur in Ordnern mit Änderungen“, tiefe Suche
// über die Inhalte), darunter die geänderten Projektordner und die Funde des gewählten Ordners – je Fund eine Empfehlung, „Kein Problem“
// und, wo es sicher geht, ein Knopf zum Ausführen (nur Administrator:innen, nie am Testserver; Löschen = Papierkorb, „Zurück“ holt es wieder).
// Läuft im Hintergrund weiter, auch wenn die Seite zu ist. Bericht als Excel. Server: src/server/ablagepruefung.ts, Auswertung:
// module/dateien/ablagepruefung.ts. Die Einstellungen der Suche merkt sich der Browser.
import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup } from 'solid-js';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { Fortschritt } from './baukasten/fortschritt';
import { Auswahlliste } from './baukasten/auswahlliste';
import { herunterladen } from './unterbau/herunterladen';
import { Datumsfeld } from './baukasten/datum';
import { ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { sicht } from './unterbau/abgleich';
import { holen, merken } from './unterbau/speicher';
import { groesse } from './ordnerfenster';
import { xlsxSchreiben } from '../kern/xlsx';
import { projektTitel, nachNummer } from '../kern/werttext';
import { FUND_ARTEN, type Ergebnis, type Fund, type FundArt, type Zeitraum } from '../module/dateien/ablagepruefung';

interface Antwort {
  stand: { laeuft: boolean; start: string; prozent: number; text: string; dateien: number; fehler: string; halt: boolean };
  ergebnis: Ergebnis | null; /** Stand der Vorabsuche ('' = keine) */ vorab: string; ok: string[]; /** Ordner, die bewusst kein Projekt sind */ keinProjekt?: string[]; erledigt: string[]; zurueck: number; ausfuehren: boolean;
}
const zeitText = (z: string) => (z ? new Date(z).toLocaleString('de', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const tag = (z: string) => (z ? new Date(z).toLocaleDateString('de') : '');
const explorer = (p: string) => p.replace(/\//g, '\\');
const ARTEN = Object.keys(FUND_ARTEN) as FundArt[];
const ZEITEN: [Zeitraum, string][] = [['tag', '1 Tag'], ['woche', '1 Woche'], ['monat', '1 Monat'], ['jahr', '1 Jahr']];
/** Farbe je Art: rot = gehört woanders hin, gelb = doppelt, grau = aufräumen */
const ROT = new Set<FundArt>(['ort', 'inhalt', 'verwaist']), GELB = new Set<FundArt>(['doppelt', 'ordner', 'ohne_nr']);

export function AblageAufraeumen() {
  const [d, { mutate, refetch }] = createResource(() => ruf<Antwort>('/api/ablagepruefung'));
  const [zr, setZr] = createSignal<Zeitraum>(holen('ablagepruefung.zeitraum', 'monat')), [ab, setAb] = createSignal(holen('ablagepruefung.ab', ''));
  const [auswahl, setAuswahl] = createSignal<string[]>(holen('ablagepruefung.projekte', [] as string[]));
  const [alle, setAlle] = createSignal(holen('ablagepruefung.alle', true));
  const [nurGeaendert, setNurGeaendert] = createSignal(holen('ablagepruefung.nurGeaendert', true)), [tief, setTief] = createSignal(holen('ablagepruefung.tief', false));
  const [ordner, setOrdner] = createSignal(''), [mitOk, setMitOk] = createSignal(false);
  const uhr = setInterval(() => { if (d()?.stand.laeuft) void refetch(); }, 3000);
  onCleanup(() => clearInterval(uhr));
  const tun = (pfad: string, body: unknown = {}) => ruf<Antwort>(pfad, body).then(mutate, fehlerMelden);
  const setze = <T,>(k: string, f: (w: T) => void) => (w: T) => { f(w); merken(`ablagepruefung.${k}`, w); };

  const projekte = createMemo(() => Object.values(sicht.projekt ?? {}).filter((x) => !x.geloescht)
    .sort(nachNummer)
    .map((x) => ({ wert: x.id, titel: projektTitel(x.werte) + (x.werte.status === 'archiviert' ? ' (archiviert)' : '') })));
  const gewaehlt = () => auswahl().filter((id) => sicht.projekt?.[id] && !sicht.projekt[id]!.geloescht);
  const seitText = () => (zr() === 'frei' ? tag(ab() ? `${ab()}T00:00:00` : '') : ZEITEN.find(([k]) => k === zr())?.[1].replace(/^1 /, 'seit 1 ') ?? '');
  const umfang = () => `${alle() ? 'Alle Projekte' : `${gewaehlt().length} ${gewaehlt().length === 1 ? 'Projekt' : 'Projekte'}`} · geändert ${zr() === 'frei' ? `seit ${seitText()}` : seitText()}`
    + `${nurGeaendert() ? ' · nur Ordner mit Änderungen' : ' · alle Ordner'}${tief() ? ' · mit Inhalten' : ''}`;
  const starten = (frisch = false) => void tun('/api/ablagepruefung/start', { zeitraum: zr(), ab: ab(), projekte: alle() ? [] : gewaehlt(), nurGeaendert: nurGeaendert(), tief: tief(), frisch });
  /** Die Vorabsuche (nachts oder die letzte Suche über alles) ist höchstens 24 Stunden alt und passt zur Auswahl: Sie wird übernommen. */
  const vorabGilt = () => { const v = d()?.vorab; return !!v && Date.now() - Date.parse(v) <= 24 * 3600000 && alle() && nurGeaendert() && zr() !== 'alles'; };

  // einmal je Antwort gerechnet (bei Tausenden Funden fror die Seite ein, 07.12.2026): Funde, „Kein Problem“, ausgeführt, je Ordner
  const ok = createMemo(() => new Set(d()?.ok ?? [])), erledigt = createMemo(() => new Set(d()?.erledigt ?? []));
  const alleFunde = createMemo(() => ARTEN.flatMap((a) => (d()?.ergebnis?.funde[a] ?? []).map((f) => ({ ...f, art: f.art ?? a }))));
  const oben = (p: string) => p.split('/')[0]!;
  // Funde des gewählten Ordners (ohne Wahl: der erste mit Funden); Funde der ersten Ebene (verwaist, ohne Nummer) unter „Erste Ebene“
  const geaendert = () => d()?.ergebnis?.geaendert ?? [];
  const ERSTE = '\u0000erste';
  const zumOrdner = (f: Fund) => (f.art === 'verwaist' || f.art === 'ohne_nr' ? ERSTE : oben(f.zeilen[0]?.pfad ?? ''));
  const jeOrdner = createMemo(() => { const m = new Map<string, Fund[]>(); for (const f of alleFunde()) { const k = zumOrdner(f); m.set(k, [...(m.get(k) ?? []), f]); } return m; });
  const hatErste = () => jeOrdner().has(ERSTE);
  const aktiv = () => ordner() || geaendert().find((g) => g.funde)?.ordner || (hatErste() ? ERSTE : geaendert()[0]?.ordner) || '';
  const funde = createMemo(() => (jeOrdner().get(aktiv()) ?? []).filter((f) => mitOk() || !ok().has(f.schluessel)));
  // gezeigt werden je 100 – „weitere zeigen“ hängt unten an (nichts springt)
  const SEITE = 100;
  const [anzahl, setAnzahl] = createSignal(SEITE);
  createEffect(on(aktiv, () => setAnzahl(SEITE), { defer: true }));
  const ausfuehrbar = () => funde().filter((f) => f.aktion && !erledigt().has(f.schluessel) && !ok().has(f.schluessel));
  const darfAusfuehren = () => !!d()?.ausfuehren;

  const excel = () => {
    const e = d()!.ergebnis!;
    const zeilen = [['Art', 'Fund', 'Angabe', 'Empfehlung', 'Pfad', 'Größe', 'Geändert', 'Hinweis', 'Kein Problem', 'Ausgeführt'],
      ...alleFunde().flatMap((f) => f.zeilen.map((z) => [FUND_ARTEN[f.art!], f.titel, f.text, f.rat ?? '', explorer(z.pfad), z.groesse || '', z.geaendert.slice(0, 10), z.hinweis,
        ok().has(f.schluessel) ? 'ja' : '', erledigt().has(f.schluessel) ? 'ja' : '']))];
    herunterladen(new Blob([xlsxSchreiben(zeilen, 'Ablage aufräumen')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Ablage aufräumen ${e.zeit.slice(0, 10)}.xlsx`);
  };
  const kopieren = (p: string) => void navigator.clipboard?.writeText(explorer(p)).then(() => hinweis('Pfad kopiert'), () => hinweis(explorer(p)));

  const FundKarte = (f: Fund) => {
    const [alleZeilen, setAlleZeilen] = createSignal(f.zeilen.length <= 3);
    return (
      <article class="ab-fund" classList={{ ok: ok().has(f.schluessel), erledigt: erledigt().has(f.schluessel) }}>
        <div class="ab-fund-kopf">
          <span class="ab-art" classList={{ rot: ROT.has(f.art!), gelb: GELB.has(f.art!) }}>{FUND_ARTEN[f.art!]}</span>
          <Show when={f.tief}><span class="ab-tief">aus der tiefen Suche</span></Show>
          <span class="still-text klein-text ab-wann">{tag(f.zeilen.reduce((m, z) => (z.geaendert > m ? z.geaendert : m), ''))}</span>
        </div>
        <div class="ab-was"><b>{f.titel}</b><Show when={f.text}><span class="still-text"> · {f.text}</span></Show></div>
        <div class="ab-pfade">
          <For each={alleZeilen() ? f.zeilen : f.zeilen.slice(0, 2)}>{(z) => (
            <div class="ab-zeile"><span class="ab-pfad" title="Klick kopiert den Pfad (für den Explorer)" onClick={() => kopieren(z.pfad)}>{explorer(z.pfad)}</span>
              <span class="still-text">{z.groesse && f.art !== 'ordner' ? groesse(z.groesse) : ''}</span>
              <span class="ab-hinweis" classList={{ gut: z.hinweis === 'vermutlich richtig' }}>{z.hinweis}</span></div>)}</For>
          <Show when={!alleZeilen()}><button type="button" class="knopf klein" onClick={() => setAlleZeilen(true)}>alle {f.zeilen.length} zeigen</button></Show>
        </div>
        <div class="ab-rat">
          <span class="ab-empfehlung"><Show when={f.rat}><b>Empfehlung:</b> {f.rat}</Show></span>
          <Show when={erledigt().has(f.schluessel)} fallback={<>
            <button type="button" class="knopf" title={ok().has(f.schluessel) ? 'Den Fund wieder in der Liste zeigen' : 'So ist es richtig – den Fund ausblenden. Auf dem Dateiserver ändert sich nichts; der Fund kommt wieder, sobald sich an seinen Dateien etwas ändert.'}
              onClick={() => void tun('/api/ablagepruefung/ok', { schluessel: f.schluessel, an: !ok().has(f.schluessel) })}>{ok().has(f.schluessel) ? 'Doch zeigen' : 'Kein Problem'}</button>
            <Show when={f.ohneProjekt}>{(o) => { const an = () => (d()?.keinProjekt ?? []).includes(o()); return (
              <button type="button" class="knopf" title={an() ? `„${o()}“ wieder als möglichen Projektordner melden` : `„${o()}“ ist bewusst kein Projektordner (z. B. Akquise, Büro) – alle Hinweise „ohne Projekt“ dazu ausblenden. Auf dem Dateiserver ändert sich nichts.`}
                onClick={() => void tun('/api/ablagepruefung/keinprojekt', { ordner: o(), an: !an() })}>{an() ? `„${o()}“ doch melden` : `„${o()}“ ist kein Projekt`}</button>); }}</Show>
            <Show when={f.aktion && darfAusfuehren()}><button type="button" class="knopf haupt" onClick={() => void tun('/api/ablagepruefung/ausfuehren', { schluessel: [f.schluessel] })}>
              {f.aktion!.art === 'loeschen' ? 'In den Papierkorb' : 'Verschieben'}</button></Show>
          </>}><span class="ab-erledigt">ausgeführt</span></Show>
        </div>
      </article>
    );
  };

  return (
    <Rahmen schluessel="verwaltung.ablagepruefung" inhalt={<section class="blatt frei ab-seite">
      <Show when={!d.error && d()} fallback={<p class="still-text">{d.error ? (d.error as Error).message : 'Wird gelesen …'}</p>}>{(a) => (<>
        {/* zwei Spalten (08.12.2026): links Suche und geänderte Ordner, rechts die Funde des gewählten Ordners – jede rollt für sich */}
        <div class="ab-spalten"><div class="ab-links">
        <Kartenrahmen label="Ablage aufräumen" titel="Ablage aufräumen">
          <p class="still-text">Sucht auf dem Dateiserver nach Doppeltem, Dateien am falschen Ort, alten Ständen und leeren Ordnern – und sagt zu jedem Fund, was zu tun ist.
            Ausführen ist freiwillig; Löschen legt in den Papierkorb.</p>
          <Show when={!a().stand.laeuft && a().stand.fehler}><p class="feld-fehler" role="alert">Die Untersuchung ist abgebrochen: {a().stand.fehler}</p></Show>
          <div class="ab-gruppe"><span class="ab-label">Geändert seit</span>
            <div class="ab-reihe" role="group" aria-label="Zeitraum">
              <For each={ZEITEN}>{([k, t]) => (
                <button type="button" class="knopf klein ab-chip" classList={{ haupt: zr() === k }} aria-pressed={zr() === k} disabled={a().stand.laeuft} onClick={() => setze('zeitraum', setZr)(k)}>{t}</button>)}</For>
              <span class="still-text">oder ab</span>
              <Datumsfeld titel="ab Datum" wert={zr() === 'frei' ? ab() : ''} vorschlaege={[]} gesperrt={a().stand.laeuft}
                onWert={(w) => { setze('ab', setAb)(w); setze('zeitraum', setZr)(w ? 'frei' : 'monat'); }} />
            </div></div>
          <div class="ab-gruppe"><span class="ab-label">Projekte</span>
            <div class="ab-reihe">
              <button type="button" class="knopf klein ab-chip" classList={{ haupt: alle() }} aria-pressed={alle()} disabled={a().stand.laeuft} onClick={() => setze('alle', setAlle)(true)}>Alle Projekte</button>
              <Auswahlliste titel="Projekte wählen" aussehen="chip" aktiv={!alle()} gesperrt={a().stand.laeuft} optionen={projekte()} wert={null}
                platzhalter={gewaehlt().length ? `${gewaehlt().length} ${gewaehlt().length === 1 ? 'Projekt' : 'Projekte'} gewählt` : 'Auswahl …'}
                gewaehlt={(w) => gewaehlt().includes(w)}
                onWert={(w) => { setze('projekte', setAuswahl)([w]); setze('alle', setAlle)(false); }}
                haken={{ titel: 'mit untersuchen', an: (w) => gewaehlt().includes(w), onHaken: (w, an) => {
                  setze('projekte', setAuswahl)(an ? [...gewaehlt().filter((x) => x !== w), w] : gewaehlt().filter((x) => x !== w)); setze('alle', setAlle)(false); } }} />
            </div></div>
          <label class="ab-schalter"><input type="checkbox" checked={nurGeaendert()} disabled={a().stand.laeuft} onChange={(e) => setze('nurGeaendert', setNurGeaendert)(e.currentTarget.checked)} />
            <span><b>Nur in Ordnern mit Änderungen</b> – Projektordner, in denen sich im Zeitraum nichts getan hat, werden übersprungen. Ohne Haken: alle Ordner der gewählten Projekte.</span></label>
          <label class="ab-schalter"><input type="checkbox" checked={tief()} disabled={a().stand.laeuft} onChange={(e) => setze('tief', setTief)(e.currentTarget.checked)} />
            <span><b>Tiefe Suche</b> – liest auch die Inhalte (Text in PDF, Word, Excel, Mails; keine Texterkennung): Projektnummer im Dokument passt nicht zum Ordner, Rechnung im Ordner der Ausschreibung … dauert länger.</span></label>
          <div class="reihe ab-los">
            <span class="still-text klein-text">{umfang()}</span>
            <button type="button" class="knopf haupt" disabled={a().stand.laeuft || (!alle() && !gewaehlt().length) || (zr() === 'frei' && !ab())} onClick={() => starten()}>Suchen</button>
          </div>
          <Show when={vorabGilt() && !a().stand.laeuft}><div class="reihe ab-los">
            <span class="still-text klein-text">Die Vorabsuche von {zeitText(a().vorab)} wird übernommen: Gelesen werden nur die Ordner, in denen sich im Zeitraum etwas getan hat. Was danach auf dem Dateiserver geändert wurde, fehlt dabei.</span>
            <button type="button" class="knopf klein" onClick={() => starten(true)}>Alles neu lesen</button>
          </div></Show>
          <Show when={a().stand.laeuft}>
            <Fortschritt titel="Suche läuft" prozent={a().stand.prozent} start={a().stand.start}
              text={`${a().stand.text}${a().stand.dateien ? ` · ${a().stand.dateien.toLocaleString('de')} Dateien gelesen` : ''} · läuft im Hintergrund weiter, auch wenn die Seite zu ist`}
              knopf={<button type="button" class="knopf klein" disabled={a().stand.halt} onClick={() => void tun('/api/ablagepruefung/halt')}>{a().stand.halt ? 'Wird angehalten …' : 'Anhalten'}</button>} />
          </Show>
        </Kartenrahmen>

        <Show when={a().ergebnis} fallback={<Show when={!a().stand.laeuft}><p class="still-text">Noch nicht gesucht.</p></Show>}>{(e) => <>
          <div class="ab-kopf">
            <h2>Geänderte Ordner</h2>
            <span class="still-text klein-text">{zeitText(e().zeit)}{e().wer ? ` · ${e().wer}` : ''}{e().seit ? ` · seit ${tag(e().seit!)}` : ''}
              {' '}· {e().geaendert.length} {e().geaendert.length === 1 ? 'Ordner' : 'Ordner'} geändert{e().uebersprungen ? ` · ${e().uebersprungen} ohne Änderung übersprungen` : ''}{e().vorab ? ` · ${e().vorab!.ordner} davon aus der Vorabsuche von ${zeitText(e().vorab!.zeit)} übernommen` : ''}
              {' '}· {e().dateien.toLocaleString('de')} Dateien, {groesse(e().bytes)} · {Math.max(1, Math.round(e().dauer / 60))} Min.{e().angehalten ? ' · angehalten – nicht ausgewertet' : ''}</span>
          </div>
          <Show when={e().fehlt.length}><details class="klein-text"><summary>{e().fehlt.length} Ordner nicht (ganz) gelesen</summary><For each={e().fehlt}>{(x) => <div class="still-text">{x}</div>}</For></details></Show>
          <div class="ab-ordner" role="listbox" aria-label="Geänderte Ordner">
            <Show when={hatErste()}><button type="button" role="option" aria-selected={aktiv() === ERSTE} class="ab-ordnerzeile" classList={{ an: aktiv() === ERSTE }} onClick={() => setOrdner(ERSTE)}>
              <span><b>Erste Ebene</b><small>Ordner ohne Projekt oder ohne Projektnummer</small></span>
              <span class="ab-zahl-pille rot">{jeOrdner().get(ERSTE)?.length ?? 0} Funde</span></button></Show>
            <For each={e().geaendert} fallback={<p class="still-text">Im Zeitraum wurde nichts geändert.</p>}>{(g) => (
              <button type="button" role="option" aria-selected={aktiv() === g.ordner} class="ab-ordnerzeile" classList={{ an: aktiv() === g.ordner }} onClick={() => setOrdner(g.ordner)}>
                <span><b>{g.ordner}</b><small>{g.dateien.toLocaleString('de')} {g.dateien === 1 ? 'Datei' : 'Dateien'} neu oder geändert · zuletzt {zeitText(g.zuletzt)}</small></span>
                <span class="ab-zahl-pille" classList={{ gut: !g.funde, rot: g.funde > 0 }}>{g.funde ? `${g.funde} ${g.funde === 1 ? 'Fund' : 'Funde'}` : 'in Ordnung'}</span>
              </button>)}</For>
          </div>

        </>}</Show></div>
        <Show when={a().ergebnis}><div class="ab-rechts">
          <div class="ab-kopf">
            <h2>{aktiv() === ERSTE ? 'Erste Ebene' : aktiv()} – {funde().length} {funde().length === 1 ? 'Fund' : 'Funde'}</h2>
            <div class="reihe">
              <Show when={a().zurueck}><button type="button" class="knopf" onClick={() => void tun('/api/ablagepruefung/zurueck')}>Zurück</button></Show>
              <Show when={darfAusfuehren() && ausfuehrbar().length > 1}><button type="button" class="knopf" onClick={() => void tun('/api/ablagepruefung/ausfuehren', { schluessel: ausfuehrbar().map((f) => f.schluessel) })}>
                Alle Empfehlungen ausführen ({ausfuehrbar().length})</button></Show>
              <button type="button" class="knopf" onClick={() => setMitOk(!mitOk())}>{mitOk() ? '„Kein Problem“ ausblenden' : '„Kein Problem“ auch zeigen'}</button>
              <button type="button" class="knopf" onClick={excel}>Bericht als Excel</button>
            </div>
          </div>
          <Show when={!darfAusfuehren()}><p class="still-text klein-text">Der Testserver darf den Dateiserver nur lesen – ausführen geht auf dem Produktivserver.</p></Show>
          <For each={funde().slice(0, anzahl())} fallback={<p class="still-text">Keine Funde.</p>}>{(f) => FundKarte(f)}</For>
          <Show when={funde().length > anzahl()}><p class="reihe"><span class="still-text">{anzahl()} von {funde().length.toLocaleString('de')} gezeigt</span>
            <button type="button" class="knopf" onClick={() => setAnzahl(anzahl() + SEITE)}>Weitere {Math.min(SEITE, funde().length - anzahl())} zeigen</button></p></Show>
        </div></Show></div>
      </>)}</Show>
    </section>} />
  );
}
