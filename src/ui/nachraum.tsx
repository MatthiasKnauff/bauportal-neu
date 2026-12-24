// Gebäudemodell, Ansicht „Nach Raum“ (Entscheidungen von Matthias zum Entwurf „Bad“, 23.12.2026, A–C): Ein Raum zeigt alles, was zu ihm
// gehört. Flächen mit Aufbau – Boden, Wand, Decke: die raumseitigen Schichten hängen am Raum („hat den Aufbau“ mit Rolle, wie im Raumbuch);
// die tragende Wand bleibt ein eigenes Bauteil. Stückteile und Technik – was im Raum steht oder hängt („gehört zu“ dem Raum), mit Anzahl und
// Belegstufe. Über der Liste der Zustand: „Im Zustand“ sagt bleibt, neu, entfällt – bei den Flächen aus dem Vergleich mit dem Zustand davor
// (Konzept: „Ermittlung des Umfangs einer Sanierungsmaßnahme durch den Vergleich zweier Gebäudezustände“).
// Die Ansicht zeigt nur, was im Gebäudemodell steht; eingetragen wird über die Karte rechts (Aussage mit Beleg, gebaeudeeingabe.tsx).
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText } from '../kern/werttext';
import { TEIL_TITEL, flaechenVon, raumTeile, type Im } from '../module/gebaeudewissen/raumansicht';
import { raumleistungLesen } from '../module/gebaeudewissen/raumvergleich';
import { TECHNIK_ARTEN } from '../module/gebaeudemodell/beipackzettel';
import { mengeAus, raumFlaeche, wechselVon } from '../module/gebaeudemodell/raumbuch';
import { LEISTUNGSARTEN } from '../module/gebaeudemodell/wissenmodell';
import { schwaechster, type Stufe } from '../module/gebaeudewissen/aussagen';
import type { Mitte } from './baukasten/anpassung';
import { Klappe } from './baukasten/baum';
import { Belegstufe, belegVon } from './baukasten/belegstufe';
import { alleAussagen, eigenschaftZeigen, gewaehlterZustand, imZustand } from './gebaeudeeingabe';
import { RaumHinzu, WieAndererRaum } from './raumhinzu';
import { SchichtFenster } from './schichtfenster';
import { lebendeMit, sicht } from './unterbau/abgleich';

/** Das Bauteil, dessen Karte rechts steht (statt der Karte des Raums) – gewählt in der Ansicht „Nach Raum“. */
export const [raumBauteil, setRaumBauteil] = createSignal<string | null>(null);

const EINHEIT: Record<string, string> = { m2: 'm²', m3: 'm³', m: 'm', stk: 'St', psch: 'psch' };
/** Technik – Elektro, Sanitär, Heizung, Lüftung (Bauteilart) – steht für sich, alles andere unter den Stückteilen. */
const istTechnik = (b: Zeile) => TECHNIK_ARTEN.includes(String(b.werte.art ?? ''));
/** Der schwächste Beleg der Eingänge eines gerechneten Werts, und das Feld des Raums, an dem er steht (dorthin führt der Klick). */
function schwaechstesFeld(raum: Zeile, felder: string[]): { feld: string; beleg: string } | null {
  const ids = felder.map((f) => belegVon(raum, f)?.id), beleg = schwaechster(ids, (id) => sicht.beleg?.[id]?.werte.stufe as Stufe | undefined);
  return beleg ? { feld: felder[ids.indexOf(beleg)]!, beleg } : null;
}
const imKlasse = (im: Im) => `im-zustand ${im === 'neu' ? 'neu' : im === 'entfällt' ? 'weg' : ''}`;

/** Die Räume, in denen eine Leistung anfällt: der eine, zu dem sie gehört – oder alle, aus denen ihre Menge kommt. */
export const leistungsRaeume = (l: Zeile): string[] => [...new Set([String(l.werte.raum ?? ''), ...String(l.werte.raeume ?? '').split(',')])].filter(Boolean);

export function NachRaum(p: Mitte) {
  const [zu, setZu] = createSignal<Set<string>>(new Set());
  const ebene = (r: Zeile) => Number(sicht.geschoss?.[String(r.werte.geschoss ?? '')]?.werte.ebene ?? 0);
  const ortName = (r: Zeile) => [sicht.geschoss?.[String(r.werte.geschoss ?? '')]?.werte.name, sicht.zone?.[String(r.werte.zone ?? '')]?.werte.name].filter(Boolean).join(' · ');
  const raeume = createMemo(() => [...p.zeilen()].sort((a, b) => ebene(a) - ebene(b) || ortName(a).localeCompare(ortName(b), 'de', { numeric: true })
    || String(a.werte.nummer || a.werte.name).localeCompare(String(b.werte.nummer || b.werte.name), 'de', { numeric: true })));
  createEffect(() => p.setReihe(raeume().map((r) => r.id)));
  // „Hinzufügen“ (ein Suchfeld für alles) und „Wie ein anderer Raum …“ – für den gewählten Raum
  const [fenster, setFenster] = createSignal<{ art: 'hinzu' | 'wie'; raum: string } | null>(null);
  createEffect(() => { const r = raeume().find((x) => x.id === p.gewaehlt()), hilfe = r ? undefined : 'Erst einen Raum anklicken';
    p.setKnoepfe([{ titel: 'Hinzufügen', zeichen: 'neu', gruppe: 'Neu', gesperrt: !r, hilfe: hilfe ?? `Boden, Wand, Decke, Stückteil oder Technik in „${String(r!.werte.name ?? '')}“`, tun: () => r && setFenster({ art: 'hinzu', raum: r.id }) },
      { titel: 'Wie ein anderer Raum …', zeichen: 'kopieren', gruppe: 'Neu', gesperrt: !r, hilfe: hilfe ?? 'Die Ausstattung eines schon erfassten Raums übernehmen', tun: () => r && setFenster({ art: 'wie', raum: r.id }) }]); });
  const [schichten, setSchichten] = createSignal<{ raum: Zeile; teil: string; von: string; nach: string } | null>(null);
  const waehlen = (r: Zeile, bauteil: string | null, feld?: string) => { setRaumBauteil(bauteil); p.onWahl(r.id); if (feld) eigenschaftZeigen(r.id, feld); p.detailsZeigen?.(); };

  return <div class="nachraum">
    <Show when={fenster()} keyed>{(f) => { const r = sicht.raum?.[f.raum]; return !r ? undefined : f.art === 'hinzu'
      ? <RaumHinzu raum={r} onZu={() => setFenster(null)} onBauteil={(id) => { setRaumBauteil(id); p.onWahl(r.id); }} /> : <WieAndererRaum raum={r} onZu={() => setFenster(null)} />; }}</Show>
    <Show when={schichten()} keyed>{(s) => <SchichtFenster {...s} onZu={() => setSchichten(null)} />}</Show>
    <Show when={raeume().length} fallback={<p class="still-text nr-leer">Noch keine Räume – über „Raum“ anlegen, aus einem Plan einlesen (IFC) oder in „Räume“ aus einer Wohnflächenberechnung.</p>}>
      <For each={raeume()}>{(r) => {
        const flaechen = createMemo(() => flaechenVon(alleAussagen('raum', r.id), r.id, gewaehlterZustand()));
        const teile = createMemo(() => lebendeMit('bauteil', 'raum', r.id).filter((b) => imZustand(b.werte.zustand, gewaehlterZustand()) !== null)
          .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true })));
        const stueck = () => teile().filter((b) => !istTechnik(b)), technik = () => teile().filter(istTechnik);
        // was in diesem Raum zu tun ist: von Hand eingetragen – oder aus dem Vergleich von Bestand und Planung; dieselbe Arbeit in mehreren Räumen ist eine Leistung
        const leistungen = createMemo(() => (['ursprung', 'bestand'].includes(gewaehlterZustand()) ? [] : lebendeMit('leistung', 'version', p.fest().version).filter((l) => leistungsRaeume(l).includes(r.id)))
          .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true })));
        const istZu = () => zu().has(r.id), gewaehlt = () => p.gewaehlt() === r.id;
        const kopf = () => [ortName(r), r.werte.flaeche != null && r.werte.flaeche !== '' ? `${mengeText(r.werte.flaeche)} m²` : '', r.werte.hoehe ? `Höhe ${mengeText(r.werte.hoehe)} m` : ''].filter(Boolean).join(' · ');
        const bauteilZeile = (b: Zeile) => { const im = imZustand(b.werte.zustand, gewaehlterZustand()), aufbau = sicht.aufbau?.[String(b.werte.aufbau ?? '')];
          return <tr class="nr-zeile" classList={{ gewaehlt: gewaehlt() && raumBauteil() === b.id }} onClick={() => waehlen(r, b.id)}>
            <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); waehlen(r, b.id); }}>{String(b.werte.name ?? '')}</button></td>
            <td><Show when={im} keyed>{(x) => <span class={imKlasse(x)}>{x}</span>}</Show></td>
            <td class="zahl">{b.werte.menge != null && b.werte.menge !== '' ? `${mengeText(b.werte.menge)} ${EINHEIT[String(b.werte.einheit ?? '')] ?? ''}` : ''}<Belegstufe zeile={b} feld="menge" /></td>
            <td>{aufbau && !aufbau.geloescht ? <>{String(aufbau.werte.name ?? '')}<Belegstufe zeile={b} feld="aufbau" /></> : <>{String(b.werte.abmessung ?? '')}<Belegstufe zeile={b} feld="abmessung" /></>}</td>
          </tr>; };
        return <section class="nr-raum" classList={{ gewaehlt: gewaehlt() && !raumBauteil() }} aria-label={`Raum ${String(r.werte.name ?? '')}`}>
          <header class="nr-kopf" onClick={() => waehlen(r, null)}>
            <Klappe zu={istZu()} onKlick={() => setZu((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} titel={istZu() ? `${String(r.werte.name ?? '')} aufklappen` : `${String(r.werte.name ?? '')} zuklappen`} />
            <button type="button" class="nr-raumname" aria-pressed={gewaehlt() && !raumBauteil()} onClick={(e) => { e.stopPropagation(); waehlen(r, null); }}>{[r.werte.nummer, r.werte.name].filter(Boolean).join(' ')}</button>
            <span class="still-text">{kopf()}</span>
          </header>
          <Show when={!istZu()}>
            <Show when={flaechen().length || teile().length || leistungen().length} fallback={<p class="still-text nr-nichts">Zu diesem Raum ist im gewählten Zustand noch nichts gesagt.</p>}>
              <table class="tabelle nr-tabelle">
                <colgroup><col /><col style={{ width: '120px' }} /><col style={{ width: '150px' }} /><col style={{ width: '42%' }} /></colgroup>
                <thead><tr><th scope="col"><span>Was</span></th><th scope="col"><span>Im Zustand</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Aufbau / Ausführung</span></th></tr></thead>
                <Show when={flaechen().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Flächen mit Aufbau <span class="still-text">· Schichten, raumseitig</span></th></tr>
                  <For each={flaechen()}>{(f) => { const w = f.im !== 'entfällt' && !['ursprung', 'bestand'].includes(gewaehlterZustand()) ? wechselVon(r.werte, raumTeile(alleAussagen('raum', r.id), r.id), f.teil) : null, m = raumFlaeche(r.werte, f.teil), s = () => schwaechstesFeld(r, mengeAus(r.werte, f.teil)), a = sicht.aufbau?.[f.aufbau];
                    return <tr class="nr-zeile" onClick={() => waehlen(r, null, f.teil)}>
                      <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); waehlen(r, null, f.teil); }}>{f.titel}</button></td>
                      <td><span class={imKlasse(f.im)}>{f.im}</span></td>
                      <td class="zahl">{m == null ? '' : `${mengeText(Math.round(m * 100) / 100)} m²`}<Show when={m != null && s()} keyed>{(x) => <Belegstufe zeile={r} feld={x.feld} beleg={x.beleg} />}</Show></td>
                      <td><div class="nr-aufbau"><span>{String(a?.werte.name ?? '')}<Belegstufe zeile={r} feld={f.teil} beleg={f.beleg ?? ''} /></span>
                        <Show when={w?.von && w.nach ? { raum: r, teil: f.teil, von: w.von, nach: w.nach } : null}>{(x) => <button type="button" class="knopf klein nr-schichten" aria-label={`Schichten: ${f.titel}`} title="Was bleibt, was wird erneuert – Schicht für Schicht" onClick={(e) => { e.stopPropagation(); setSchichten(x()); }}>Schichten …</button>}</Show></div></td>
                    </tr>; }}</For>
                </tbody></Show>
                <Show when={stueck().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Stückteile <span class="still-text">· ohne Schichten</span></th></tr>
                  <For each={stueck()}>{bauteilZeile}</For>
                </tbody></Show>
                <Show when={technik().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Technik am Raum <span class="still-text">· Elektro, Sanitär, Heizung, Lüftung</span></th></tr>
                  <For each={technik()}>{bauteilZeile}</For>
                </tbody></Show>
                <Show when={leistungen().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Leistungen <span class="still-text">· was dafür zu tun ist</span></th></tr>
                  <For each={leistungen()}>{(l) => { const n = leistungsRaeume(l).length, aus = raumleistungLesen(l.werte.kennung), name = (id: unknown) => { const a = sicht.aufbau?.[String(id ?? '')]; return a && !a.geloescht ? String(a.werte.name ?? '') : ''; };
                    // aus dem Vergleich: „Boden“ und welcher Aufbau geht oder kommt – von Hand: ihr Name und ihre Position
                    const was = aus ? TEIL_TITEL[aus.teil] ?? '' : String(l.werte.name ?? ''), womit = aus ? name(l.werte.art === 'rueckbau' ? aus.von : aus.nach) : name(l.werte.aufbau);
                    return <tr class="nr-zeile" classList={{ gewaehlt: gewaehlt() && raumBauteil() === l.id }} onClick={() => waehlen(r, l.id)} title={[l.werte.name, l.werte.rechenweg].filter(Boolean).join('\n')}>
                      <td><button type="button" class="nr-name" aria-label={String(l.werte.name ?? '')} onClick={(e) => { e.stopPropagation(); waehlen(r, l.id); }}>{was}</button></td>
                      <td>{LEISTUNGSARTEN.find((o) => o.wert && o.wert === l.werte.art)?.titel ?? ''}</td>
                      <td class="zahl">{l.werte.menge != null && l.werte.menge !== '' ? `${mengeText(l.werte.menge)} ${EINHEIT[String(l.werte.einheit ?? '')] ?? ''}` : ''}<Belegstufe zeile={l} feld="menge" /></td>
                      <td>{womit}{n > 1 ? <span class="still-text"> · in {n} Räumen zusammen</span> : ''}</td>
                    </tr>; }}</For>
                </tbody></Show>
              </table>
            </Show>
          </Show>
        </section>; }}</For>
    </Show>
  </div>;
}
