// Gebäudemodell, Ansicht „Nach Raum“ (Entscheidungen von Matthias zum Entwurf „Bad“, 23.12.2026, A–C): Ein Raum zeigt alles, was zu ihm
// gehört. Flächen mit Aufbau – Boden, Wand, Decke: die raumseitigen Schichten hängen am Raum („hat den Aufbau“ mit Rolle, wie im Raumbuch);
// die tragende Wand bleibt ein eigenes Bauteil. Stückteile und Technik – was im Raum steht oder hängt („gehört zu“ dem Raum), mit Anzahl und
// Belegstufe. Über der Liste der Zustand: „Im Zustand“ sagt bleibt, neu, entfällt – bei den Flächen aus dem Vergleich mit dem Zustand davor
// (Konzept: „Ermittlung des Umfangs einer Sanierungsmaßnahme durch den Vergleich zweier Gebäudezustände“).
// Die Ansicht zeigt nur, was im Gebäudemodell steht; eingetragen wird über die Karte rechts (Aussage mit Beleg, gebaeudeeingabe.tsx).
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText } from '../kern/werttext';
import { ERBT_VON, geltung, type Aussage, type Zustand } from '../module/gebaeudewissen/aussagen';
import { RAUMTEILE, raumFlaeche } from '../module/gebaeudemodell/raumbuch';
import type { Mitte } from './baukasten/anpassung';
import { Klappe } from './baukasten/baum';
import { Belegstufe, belegVon } from './baukasten/belegstufe';
import { setNeuAuftrag } from './baukasten/neuimfenster';
import { alleAussagen, eigenschaftZeigen, gewaehlterZustand, imZustand } from './gebaeudeeingabe';
import { lebendeMit, sicht } from './unterbau/abgleich';

/** Das Bauteil, dessen Karte rechts steht (statt der Karte des Raums) – gewählt in der Ansicht „Nach Raum“. */
export const [raumBauteil, setRaumBauteil] = createSignal<string | null>(null);

const TEIL_TITEL: Record<string, string> = { boden: 'Boden', wand: 'Wände', decke: 'Decke' };
/** woraus die Fläche eines Teils gerechnet ist (module/gebaeudemodell/raumbuch.ts: Wand = Umfang × lichte Höhe) */
const EINGAENGE: Record<string, string[]> = { boden: ['flaeche'], wand: ['umfang', 'hoehe'], decke: ['flaeche'] };
const EINHEIT: Record<string, string> = { m2: 'm²', m3: 'm³', m: 'm', stk: 'St', psch: 'psch' };
type Im = 'bleibt' | 'neu' | 'entfällt';
interface Flaeche { teil: string; titel: string; im: Im; aufbau: string; beleg: string | undefined }

/** Boden, Wand, Decke eines Raums im Zustand z gegenüber dem Zustand davor: bleibt, neu – und der bisherige Aufbau, der dafür entfällt. */
export function flaechenVon(aussagen: Aussage[], raum: string, z: Zustand): Flaeche[] {
  const vor = ERBT_VON[z], aus: Flaeche[] = [];
  for (const t of RAUMTEILE) {
    const jetzt = geltung(aussagen, raum, t.teil, z).gilt, davor = vor ? geltung(aussagen, raum, t.teil, vor).gilt : null, titel = TEIL_TITEL[t.teil]!;
    // wie bei den Bauteilen (imZustand): Im Bestand ist da, was da ist – ohne Aussage zum Zustand davor ist nichts „neu“
    const bestand = z === 'ursprung' || z === 'bestand';
    if (jetzt) aus.push({ teil: t.teil, titel, im: davor ? (davor.wert === jetzt.wert ? 'bleibt' : 'neu') : bestand ? 'bleibt' : 'neu', aufbau: String(jetzt.wert), beleg: jetzt.beleg });
    if (davor && jetzt && davor.wert !== jetzt.wert) aus.push({ teil: t.teil, titel: `${titel}, bisher`, im: 'entfällt', aufbau: String(davor.wert), beleg: davor.beleg });
  }
  return aus;
}
/** Technik (Kostengruppe 400 nach DIN 276) steht für sich, alles andere unter den Stückteilen. */
const istTechnik = (b: Zeile) => String(sicht.kostengruppe?.[String(b.werte.kostengruppe ?? '')]?.werte.nummer ?? '').startsWith('4');
/** Der schwächste Beleg der Eingänge eines gerechneten Werts (Entscheidung zum Entwurf, 23.12.2026) – fehlt einem Eingang der Beleg: keiner. */
function schwaechster(raum: Zeile, felder: string[]): { feld: string; beleg: string } | null {
  let aus: { feld: string; beleg: string; stufe: string } | null = null;
  for (const feld of felder) { const b = belegVon(raum, feld); if (!b) return null; const stufe = String(b.werte.stufe ?? ''); if (!aus || stufe > aus.stufe) aus = { feld, beleg: b.id, stufe }; }
  return aus;
}
const imKlasse = (im: Im) => `im-zustand ${im === 'neu' ? 'neu' : im === 'entfällt' ? 'weg' : ''}`;

export function NachRaum(p: Mitte) {
  const [zu, setZu] = createSignal<Set<string>>(new Set());
  const ebene = (r: Zeile) => Number(sicht.geschoss?.[String(r.werte.geschoss ?? '')]?.werte.ebene ?? 0);
  const ortName = (r: Zeile) => [sicht.geschoss?.[String(r.werte.geschoss ?? '')]?.werte.name, sicht.zone?.[String(r.werte.zone ?? '')]?.werte.name].filter(Boolean).join(' · ');
  const raeume = createMemo(() => [...p.zeilen()].sort((a, b) => ebene(a) - ebene(b) || ortName(a).localeCompare(ortName(b), 'de', { numeric: true })
    || String(a.werte.nummer || a.werte.name).localeCompare(String(b.werte.nummer || b.werte.name), 'de', { numeric: true })));
  createEffect(() => p.setReihe(raeume().map((r) => r.id)));
  // „Im Raum hinzufügen“: das Fenster „Bauteil anlegen“ mit Raum und Geschoss vorbelegt – was dort eingetragen wird, ist eine Aussage mit Beleg
  const hinzu = (r: Zeile) => setNeuAuftrag({ objekt: 'bauteil', start: { projekt: r.werte.projekt ?? null, version: r.werte.version ?? null, art: 'sonstiges', raum: r.id, geschoss: r.werte.geschoss ?? null, einheit: 'stk', menge: 1 },
    onId: (id) => { p.onWahl(r.id); setRaumBauteil(id); } });
  createEffect(() => { const r = raeume().find((x) => x.id === p.gewaehlt());
    p.setKnoepfe([{ titel: 'Im Raum hinzufügen', zeichen: 'neu', gruppe: 'Neu', gesperrt: !r, hilfe: r ? `Ein Bauteil in „${String(r.werte.name ?? '')}“ anlegen` : 'Erst einen Raum anklicken', tun: () => r && hinzu(r) }]); });
  const waehlen = (r: Zeile, bauteil: string | null, feld?: string) => { setRaumBauteil(bauteil); p.onWahl(r.id); if (feld) eigenschaftZeigen(r.id, feld); p.detailsZeigen?.(); };

  return <div class="nachraum">
    <Show when={raeume().length} fallback={<p class="still-text nr-leer">Noch keine Räume – über „Raum“ anlegen, aus einem Plan einlesen (IFC) oder im Assistenten eintragen.</p>}>
      <For each={raeume()}>{(r) => {
        const flaechen = createMemo(() => flaechenVon(alleAussagen('raum', r.id), r.id, gewaehlterZustand()));
        const teile = createMemo(() => lebendeMit('bauteil', 'raum', r.id).filter((b) => imZustand(b.werte.zustand, gewaehlterZustand()) !== null)
          .sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true })));
        const stueck = () => teile().filter((b) => !istTechnik(b)), technik = () => teile().filter(istTechnik);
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
            <Show when={flaechen().length || teile().length} fallback={<p class="still-text nr-nichts">Zu diesem Raum ist im gewählten Zustand noch nichts gesagt.</p>}>
              <table class="tabelle nr-tabelle">
                <colgroup><col /><col style={{ width: '120px' }} /><col style={{ width: '150px' }} /><col style={{ width: '42%' }} /></colgroup>
                <thead><tr><th scope="col"><span>Was</span></th><th scope="col"><span>Im Zustand</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Aufbau / Ausführung</span></th></tr></thead>
                <Show when={flaechen().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Flächen mit Aufbau <span class="still-text">· Schichten, raumseitig</span></th></tr>
                  <For each={flaechen()}>{(f) => { const m = raumFlaeche(r.werte, f.teil), s = () => schwaechster(r, EINGAENGE[f.teil]!), a = sicht.aufbau?.[f.aufbau];
                    return <tr class="nr-zeile" onClick={() => waehlen(r, null, f.teil)}>
                      <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); waehlen(r, null, f.teil); }}>{f.titel}</button></td>
                      <td><span class={imKlasse(f.im)}>{f.im}</span></td>
                      <td class="zahl">{m == null ? '' : `${mengeText(Math.round(m * 100) / 100)} m²`}<Show when={m != null && s()} keyed>{(x) => <Belegstufe zeile={r} feld={x.feld} beleg={x.beleg} />}</Show></td>
                      <td>{String(a?.werte.name ?? '')}<Belegstufe zeile={r} feld={f.teil} beleg={f.beleg ?? ''} /></td>
                    </tr>; }}</For>
                </tbody></Show>
                <Show when={stueck().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Stückteile <span class="still-text">· ohne Schichten</span></th></tr>
                  <For each={stueck()}>{bauteilZeile}</For>
                </tbody></Show>
                <Show when={technik().length}><tbody>
                  <tr class="nr-gruppe"><th colspan="4" scope="rowgroup">Technik am Raum <span class="still-text">· Kostengruppe 400</span></th></tr>
                  <For each={technik()}>{bauteilZeile}</For>
                </tbody></Show>
              </table>
            </Show>
          </Show>
        </section>; }}</For>
    </Show>
  </div>;
}
