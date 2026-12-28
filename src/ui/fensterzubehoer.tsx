// Zubehör der Fenster (06.12.2026): das Fenster „Zubehör der Liste“ (Zeilen der Vorbemerkung mit Ausführungen – frei oder aus den Katalogen)
// und je Element „Das Element hat …“ in der Karte. Die Rechnung steht in module/ava/fensterzubehoer.ts.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { naechsterName, type Werte } from '../kern/modell';
import { ZUBEHOER_VORLAGEN, ausfuehrungText, wirksam, zubehoerDerListe, zubehoerDesFensters, type Ausfuehrung, type Variante, type ZubehoerArt } from '../module/ava/fensterzubehoer';
import { Auswahlliste } from './baukasten/auswahlliste';
import { gebaeudedaten } from './lvquelle';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';
import { euro } from '../kern/werttext';

/** In der Karte eines Elements: je Zeile der Vorbemerkung „nein“ oder eine Ausführung. */
export function ElementZubehoer(p: { zeile: Zeile }): JSX.Element {
  const liste = () => sicht.tuerliste?.[String(p.zeile.werte.liste ?? '')]?.werte;
  const arten = () => zubehoerDerListe(liste());
  const hat = () => zubehoerDesFensters(p.zeile.werte);
  const setzen = (k: string, j: number | null, titel: string) => {
    const n = { ...hat() }; if (j === null) delete n[k]; else n[k] = j;
    ausfuehren({ objekt: 'tuer', art: 'aendern', objektId: p.zeile.id, werte: { zubehoer: Object.keys(n).length ? JSON.stringify(n) : null } }, `${String(p.zeile.werte.nr || 'Element')}: ${titel}`);
  };
  return (
    <section class="fb-zubehoer" aria-label="Zubehör">
      <span class="fb-titel">Das Element hat … <small>(die Auswahl kommt aus der Vorbemerkung der Liste – Menü „Liste“ → Zubehör)</small></span>
      <For each={arten()}>{(a) => (
        <div class="fb-zub-zeile"><span>{a.titel}</span>
          <div class="wahl-chips" role="radiogroup" aria-label={a.titel}>
            <button type="button" role="radio" aria-checked={hat()[a.k] === undefined} classList={{ aktiv: hat()[a.k] === undefined }} disabled={!darf('tuer', 'schreiben')} onClick={() => setzen(a.k, null, `${a.titel}: nein`)}>nein</button>
            <For each={a.ausf}>{(x, j) => <button type="button" role="radio" aria-checked={hat()[a.k] === j()} classList={{ aktiv: hat()[a.k] === j() }} disabled={!darf('tuer', 'schreiben')} title={ausfuehrungText(wirksam(a, x, [p.zeile], gebaeudedaten(String(p.zeile.werte.projekt ?? ''))))}
              onClick={() => setzen(a.k, j(), `${a.titel}: ${a.ausf.length > 1 ? x.name : 'ja'}`)}>{a.ausf.length > 1 ? x.name : 'ja'}</button>}</For>
          </div>
        </div>)}</For>
    </section>
  );
}

type Treffer = Variante & { einheit: string; ep: number | null };
async function baudatenSuchen(text: string, anzahl = 25): Promise<Treffer[]> {
  const r = await fetch(`/api/nachschlagen/position?${new URLSearchParams({ suche: text, anzahl: String(anzahl) })}`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`Kataloge: Fehler ${r.status}`);
  const d = (await r.json()) as { zeilen: { werte: Werte }[] };
  return d.zeilen.map((z) => ({ code: String(z.werte.code ?? ''), kurz: String(z.werte.kurz ?? ''), einheit: String(z.werte.einheit ?? ''), ep: z.werte.ep_mittel == null ? null : Number(z.werte.ep_mittel) }));
}
/** Die Varianten einer Position: alle Positionen derselben Grundposition (Nummer LB.GG.PPP.VVAAA – gleiche ersten drei Stufen). */
async function variantenVon(code: string): Promise<Variante[]> {
  const grund = code.split('.').slice(0, 3).join('.');
  if (grund.split('.').length < 3) return [];
  return (await baudatenSuchen(`${grund}.`, 200)).filter((t) => t.code.startsWith(`${grund}.`));
}

/** „Zubehör der Liste …“: die Zeilen der Vorbemerkung bearbeiten. OK speichert, Abbrechen verwirft (mit Rückfrage). */
export function ZubehoerDialog(p: { liste: string; zu: () => void }): JSX.Element {
  const start = JSON.stringify(zubehoerDerListe(sicht.tuerliste?.[p.liste]?.werte));
  const [arten, setArten] = createSignal<ZubehoerArt[]>(JSON.parse(start) as ZubehoerArt[]);
  const [suche, setSuche] = createSignal<{ i: number; j: number; text: string; treffer: Treffer[] | null } | null>(null);
  const aendern = (fn: (l: ZubehoerArt[]) => void) => { const l = JSON.parse(JSON.stringify(arten())) as ZubehoerArt[]; fn(l); setArten(l); };
  const ausf = (i: number, j: number, w: Partial<Ausfuehrung>) => aendern((l) => { Object.assign(l[i]!.ausf[j]!, w); });
  const suchen = (i: number, j: number, text: string) => { setSuche({ i, j, text, treffer: null }); baudatenSuchen(text).then((t) => setSuche((s) => (s && s.i === i && s.j === j ? { ...s, treffer: t } : s)), fehlerMelden); };
  const speichern = () => { ausfuehren({ objekt: 'tuerliste', art: 'aendern', objektId: p.liste, werte: { zubehoer: JSON.stringify(arten()) } }, 'Zubehör der Liste'); p.zu(); };
  const listeW = () => sicht.tuerliste?.[p.liste]?.werte;
  const gebaeude = () => gebaeudedaten(String(listeW()?.projekt ?? ''));
  const fensterMit = (k: string, j: number) => lebende('tuer').filter((f) => f.werte.liste === p.liste && zubehoerDesFensters(f.werte)[k] === j);
  /** Position aus den Katalogen übernehmen: mit ihren Varianten – das Bauportal schlägt dann die passende vor (bis „von Hand“ gewählt wird). */
  const nehmen = (i: number, j: number, t: Treffer) => {
    ausf(i, j, { code: t.code, kurz: t.kurz, einheit: t.einheit, ep: t.ep, varianten: undefined, hand: undefined }); setSuche(null);
    variantenVon(t.code).then((v) => { if (v.length > 1) aendern((l) => { const x = l[i]?.ausf[j]; if (x?.code === t.code) Object.assign(x, { varianten: v, hand: false }); }); }, fehlerMelden);
  };
  const naechste = () => ZUBEHOER_VORLAGEN.find((v) => !arten().some((a) => a.k === v.k));
  return (
    <Dialog titel="Zubehör der Liste (Vorbemerkung)" breite={860} onAbbrechen={p.zu} geaendert={() => JSON.stringify(arten()) !== start}
      knoepfe={<><button type="button" class="knopf" onClick={p.zu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!darf('tuerliste', 'schreiben')} onClick={speichern}>OK</button></>}>
      <p class="still-text klein-text">Jede Zeile steht einmal in der Vorbemerkung der Fenster, wird beim Element eine Auswahl („nein“ oder Ausführung) und im LV je Ausführung eine Position – die Menge zählt das Bauportal aus den Fenstern (Meter aus den Breiten, sonst Stück).</p>
      <div class="zb-liste">
        <For each={arten()}>{(a, i) => (
          <div class="zb-art">
            <div class="reihe zb-kopf">
              <input aria-label="Bezeichnung" value={a.titel} onChange={(e) => aendern((l) => { l[i()]!.titel = e.currentTarget.value; })} />
              <input aria-label="Mehrzahl in der Vorbemerkung" value={a.mehr} onChange={(e) => aendern((l) => { l[i()]!.mehr = e.currentTarget.value; })} />
              <div class="wahl-chips" role="radiogroup" aria-label="Einheit">
                <For each={['m', 'St'] as const}>{(eh) => <button type="button" role="radio" aria-checked={a.eh === eh} classList={{ aktiv: a.eh === eh }} onClick={() => aendern((l) => { l[i()]!.eh = eh; })}>{eh === 'm' ? 'Meter (Breite)' : 'Stück'}</button>}</For>
              </div>
              <button type="button" class="knopf klein still" aria-label={`${a.titel} entfernen`} onClick={() => aendern((l) => { l.splice(i(), 1); })}>✕</button>
            </div>
            <For each={a.ausf}>{(x, j) => (
              <div class="zb-ausf">
                <input class="zb-name" aria-label="Name der Ausführung" value={x.name} onChange={(e) => ausf(i(), j(), { name: e.currentTarget.value })} />
                <Show when={x.code} fallback={<textarea aria-label="Text der Vorbemerkung" rows={2} value={x.frei ?? ''} onChange={(e) => ausf(i(), j(), { frei: e.currentTarget.value })} />}>
                  <div class="zb-bd"><span><b>{x.code}</b> {x.kurz} <span class="still-text">{x.einheit} {euro(x.ep)}</span>
                    <button type="button" class="knopf klein still" title="Die Verknüpfung mit den Katalogen lösen – dann freier Text" onClick={() => ausf(i(), j(), { code: undefined, kurz: undefined, einheit: undefined, ep: undefined, varianten: undefined, hand: undefined, frei: x.kurz })}>lösen</button></span>
                  <Show when={x.varianten?.length}>{(() => {
                    const w = () => wirksam(a, x, fensterMit(a.k, j()), gebaeude());
                    return <div class="zb-variante">
                      <Auswahlliste titel="Variante" aussehen="kapsel" wert={x.hand ? x.code! : 'auto'} onWert={(c) => { const v = x.varianten!.find((y) => y.code === c); ausf(i(), j(), v ? { code: v.code, kurz: v.kurz, einheit: v.einheit, ep: v.ep ?? null, hand: true } : { hand: false }); }}
                        optionen={[{ wert: 'auto', titel: 'vom Bauportal gewählt (aus Wanddicke und Traufhöhe)' }, ...x.varianten!.map((v) => ({ wert: v.code, titel: `${v.kurz} · ${v.code}${v.ep == null ? '' : ` · ${euro(v.ep)}`}` }))]} />
                      <small classList={{ 'still-text': !!x.hand, 'zb-auto': !x.hand }}>{x.hand ? 'von Hand gewählt' : w().grund ? `gilt: ${w().kurz} – ${w().grund}` : 'noch keine Angaben (Wanddicke der Fenster, Geschosse im Gebäudemodell) – es gilt die gewählte Position'}</small>
                    </div>;
                  })()}</Show></div>
                </Show>
                <button type="button" class="knopf klein" onClick={() => suchen(i(), j(), a.titel)}>Aus den Katalogen …</button>
                <Show when={a.ausf.length > 1}><button type="button" class="knopf klein still" aria-label="Ausführung entfernen" onClick={() => aendern((l) => { l[i()]!.ausf.splice(j(), 1); })}>✕</button></Show>
                <Show when={suche() && suche()!.i === i() && suche()!.j === j()}>
                  <div class="zb-suche">
                    <input aria-label="In den Katalogen suchen" value={suche()!.text} onKeyDown={(e) => { if (e.key === 'Enter') suchen(i(), j(), e.currentTarget.value); }} />
                    <Show when={suche()!.treffer} fallback={<p class="still-text klein-text">Suche läuft …</p>}>
                      <ul class="zb-treffer">
                        <For each={suche()!.treffer!}>{(t) => <li><button type="button" onClick={() => nehmen(i(), j(), t)}>
                          <span>{t.kurz}</span><small>{t.code}</small><small>{t.einheit} {euro(t.ep)}</small></button></li>}</For>
                        <Show when={!suche()!.treffer!.length}><li class="still-text">Nichts gefunden – anderer Suchbegriff (Enter).</li></Show>
                      </ul>
                    </Show>
                  </div>
                </Show>
              </div>)}</For>
            <button type="button" class="knopf klein still" onClick={() => aendern((l) => { l[i()]!.ausf.push({ name: naechsterName('Ausführung', l[i()]!.ausf.map((x) => x.name)), frei: '' }); })}>＋ weitere Ausführung</button>
          </div>)}</For>
      </div>
      <div class="reihe zb-dazu">
        <Show when={naechste()}><button type="button" class="knopf klein" onClick={() => aendern((l) => { l.push(JSON.parse(JSON.stringify(naechste())) as ZubehoerArt); })}>＋ {naechste()!.titel}</button></Show>
        <button type="button" class="knopf klein" onClick={() => aendern((l) => { l.push({ k: `z${Date.now().toString(36)}`, titel: 'Neue Zeile', mehr: 'Neue Zeile', eh: 'St', ausf: [{ name: 'Standard', frei: '' }] }); })}>＋ eigene Zeile</button>
      </div>
    </Dialog>
  );
}
