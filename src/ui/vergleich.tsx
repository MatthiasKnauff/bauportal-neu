// Gebäudemodell, Ansicht „Vergleich“ (Entscheidung von Matthias zum Entwurf, 23.12.2026; Konzept: „die automatische Ermittlung des Umfangs
// einer Sanierungsmaßnahme durch den Vergleich zweier Gebäudezustände“): was sich vom Zustand davor zum gewählten Zustand ändert – was
// entfällt und was neu ist. Bauteile nach ihrem Feld „Zustand“ (wie in der Spalte „Im Zustand“), Boden, Wand und Decke der Räume aus dem
// Vergleich der Aussagen beider Zustände (module/gebaeudewissen/raumansicht.ts). Nichts hiervon wird eingegeben.
import { Objektzeichen } from './baukasten/objektzeichen';
import { BausteinTeilzeichen, teilZuSehen } from './gebaeudeteile';
import { For, Show, createEffect, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText, rund2 } from '../kern/werttext';
import { einheitGleich } from '../kern/einheiten';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { ERBT_VON, ZUSTAENDE, geltung, schwaechster, type Stufe, type Zustand } from '../module/gebaeudewissen/aussagen';
import { flaechenVon } from '../module/gebaeudewissen/raumansicht';
import { RAUMBUCH, mengeAus, raumFlaeche } from '../module/gebaeudemodell/raumbuch';
import type { Mitte } from './baukasten/anpassung';
import { Belegstufe, belegVon } from './baukasten/belegstufe';
import { alleAussagen, gewaehlterZustand, imZustand } from './gebaeudeeingabe';
import { lebendeMit, sicht } from './unterbau/abgleich';

/** Der schwächste Beleg der Eingänge eines gerechneten Werts, und das Feld des Raums, an dem er steht (dorthin führt der Klick). */
export function schwaechstesFeld(raum: Zeile, felder: string[]): { feld: string; beleg: string } | null {
  const ids = felder.map((f) => belegVon(raum, f)?.id), beleg = schwaechster(ids, (id) => sicht.beleg?.[id]?.werte.stufe as Stufe | undefined);
  return beleg ? { feld: felder[ids.indexOf(beleg)]!, beleg } : null;
}
/** `mass`: an welchem Maß des Raums die Fläche am schwächsten hängt */
export interface Posten { mass?: { feld: string; beleg: string } | null; id: string; was: string; wo: string; menge: string; aufbau: string; zeile: Zeile; feld: string; beleg?: string; raum?: boolean;
  im: 'neu' | 'entfällt'; raumId: string; geschossId: string }
const geschoss = (id: unknown) => String(sicht.geschoss?.[String(id ?? '')]?.werte.name ?? '');
const raumName = (id: unknown) => { const r = sicht.raum?.[String(id ?? '')]; return r && !r.geloescht ? [r.werte.nummer, r.werte.name].filter(Boolean).join(' ') : ''; };
/** Was sich in einer Version vom Zustand davor zum Zustand z ändert: Bauteile (Feld „Zustand“) und je Raum Boden, Wand, Decke – auch für die
 *  Ansicht „Maßnahmen“, die es nach ihrem Bereich aufteilt. */
export function aenderungen(bauteile: Zeile[], version: unknown, z: Zustand): Posten[] {
  const aus: Posten[] = [];
  for (const b of bauteile) {
    const im = imZustand(b.werte.zustand, z);
    // ein Bauteil, das bleibt, aber geplant einen anderen Aufbau hat als davor: der alte entfällt, der neue kommt (dieselbe Regel führt die Leistungen – bauteilwechsel.ts)
    if (im === 'bleibt' && ERBT_VON[z] && !istGefuehrt(b.werte.kennung) && new Set(lebendeMit('beziehung', 'von', b.id).flatMap((x) => (x.werte.art === 'hat_aufbau' ? [x.werte.nach] : []))).size > 1) {
      const gesagt = alleAussagen('bauteil', b.id), alt = geltung(gesagt, b.id, 'aufbau', ERBT_VON[z]).gilt, neu = geltung(gesagt, b.id, 'aufbau', z).gilt;
      if (alt && neu && alt.wert !== neu.wert) for (const [wie, g] of [['entfällt', alt], ['neu', neu]] as const) aus.push({ im: wie, raumId: String(b.werte.raum ?? ''), geschossId: String(b.werte.geschoss ?? ''), id: b.id, was: `${String(b.werte.name ?? '')}: Aufbau`, wo: geschoss(b.werte.geschoss),
        menge: mengeMitEinheit(b.werte), aufbau: String(sicht.aufbau?.[String(g.wert)]?.werte.name ?? ''), zeile: b, feld: 'aufbau', beleg: g.beleg ?? '' });
      continue;
    }
    // die Sammelzeilen aus dem Raumbuch (je Aufbau eine, über alle Räume) stehen hier je Raum – sonst zählte dieselbe Fläche doppelt
    if ((im !== 'neu' && im !== 'entfällt') || String(b.werte.kennung ?? '').startsWith(RAUMBUCH)) continue;
    const a = sicht.aufbau?.[String(b.werte.aufbau ?? '')];
    aus.push({ im, raumId: String(b.werte.raum ?? ''), geschossId: String(b.werte.geschoss ?? ''), id: b.id, was: String(b.werte.name ?? ''), wo: [geschoss(b.werte.geschoss), raumName(b.werte.raum)].filter(Boolean).join(' · '),
      menge: mengeMitEinheit(b.werte), aufbau: String((a && !a.geloescht ? a.werte.name : b.werte.abmessung) ?? ''), zeile: b, feld: 'menge' });
  }
  for (const r of lebendeMit('raum', 'version', version)) for (const f of flaechenVon(alleAussagen('raum', r.id), r.id, z)) {
    if (f.im === 'bleibt') continue;
    const m = raumFlaeche(r.werte, f.teil);
    aus.push({ im: f.im, raumId: r.id, geschossId: String(r.werte.geschoss ?? ''), id: r.id, was: f.titel.replace(', bisher', ''), wo: [geschoss(r.werte.geschoss), raumName(r.id)].filter(Boolean).join(' · '),
      menge: m == null ? '' : `${mengeText(rund2(m))} m²`, aufbau: String(sicht.aufbau?.[f.aufbau]?.werte.name ?? ''), zeile: r, feld: f.teil, beleg: f.beleg ?? '', raum: true, mass: m == null ? null : schwaechstesFeld(r, mengeAus(r.werte, f.teil)) });
  }
  return aus.sort((a, b) => a.wo.localeCompare(b.wo, 'de', { numeric: true }) || a.was.localeCompare(b.was, 'de', { numeric: true }));
}

/** Menge einer Zeile des Gebäudemodells mit ihrer Einheit („12,5 m²“) – ohne Menge leer */
const mengeMitEinheit = (w: Zeile['werte']) => (w.menge != null && w.menge !== '' ? `${mengeText(w.menge)} ${einheitGleich(String(w.einheit ?? ''))}` : '');
/** … mit ihrer Belegstufe (Bauteil, Leistung) */
export const Zeilenmenge = (p: { z: Zeile }) => <>{mengeMitEinheit(p.z.werte)}<Belegstufe zeile={p.z} feld="menge" /></>;
/** Die Menge einer Änderung mit ihrer Belegstufe: am Bauteil die der Menge, am Raum die des schwächsten Maßes, aus dem die Fläche folgt. */
export const Postenmenge = (p: { x: Posten }) => <>{p.x.menge}<Show when={p.x.raum} fallback={<Belegstufe zeile={p.x.zeile} feld="menge" />}><Show when={p.x.mass} keyed>{(m) => <Belegstufe zeile={p.x.zeile} feld={m.feld} beleg={m.beleg} />}</Show></Show></>;

export function Vergleich(p: Mitte) {
  const z = gewaehlterZustand, vor = () => ERBT_VON[z()];
  const posten = createMemo(() => { const alle = aenderungen(p.zeilen(), p.fest().version, z()).filter((x) => teilZuSehen(x.zeile.werte)); return { neu: alle.filter((x) => x.im === 'neu'), weg: alle.filter((x) => x.im === 'entfällt') }; });
  createEffect(() => p.setReihe([...posten().weg, ...posten().neu].filter((x) => !x.raum).map((x) => x.id)));
  const gruppe = (titel: string, klasse: string, liste: () => Posten[]) => <Show when={liste().length}><tbody>
    <tr class="nr-gruppe"><th colspan="4" scope="rowgroup"><span class={`im-zustand ${klasse}`}>{titel}</span> <span class="still-text">· {liste().length}</span></th></tr>
    <For each={liste()}>{(x) => <tr class="nr-zeile" classList={{ gewaehlt: p.gewaehlt() === x.id }} onClick={() => { p.onWahl(x.id); p.detailsZeigen?.(); }}>
      <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); p.onWahl(x.id); p.detailsZeigen?.(); }}><Objektzeichen objekt={x.raum ? undefined : 'bauteil'} /><BausteinTeilzeichen objekt={x.raum ? 'raum' : 'bauteil'} zeile={x.zeile} />{x.was}</button></td>
      <td>{x.wo}</td>
      <td class="zahl"><Postenmenge x={x} /></td>
      <td><Show when={x.aufbau}><Objektzeichen objekt="aufbau" /></Show>{x.aufbau}<Show when={x.raum} fallback={<Belegstufe zeile={x.zeile} feld="aufbau" {...(x.beleg ? { beleg: x.beleg } : {})} />}><Belegstufe zeile={x.zeile} feld={x.feld} beleg={x.beleg} /></Show></td>
    </tr>}</For>
  </tbody></Show>;

  return <div class="nachraum">
    <Show when={vor()} keyed fallback={<p class="still-text nr-leer">„Wie gebaut“ ist der erste Zustand – davor gibt es nichts zu vergleichen. Oben einen späteren Zustand wählen.</p>}>{(v) => <>
      <p class="still-text vg-kopf">Was sich ändert von „{ZUSTAENDE[v]}“ zu „{ZUSTAENDE[z()]}“ – nichts hiervon wird eingegeben, es folgt aus dem Gebäudemodell.</p>
      <Show when={posten().neu.length || posten().weg.length} fallback={<p class="still-text nr-leer">Zwischen diesen beiden Zuständen ändert sich nichts.</p>}>
        <section class="nr-raum"><table class="tabelle nr-tabelle nr-karten">
          <colgroup><col /><col style={{ width: '24%' }} /><col style={{ width: '150px' }} /><col style={{ width: '34%' }} /></colgroup>
          <thead><tr><th scope="col"><span>Was</span></th><th scope="col"><span>Wo</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Aufbau / Ausführung</span></th></tr></thead>
          {gruppe('entfällt', 'weg', () => posten().weg)}
          {gruppe('neu', 'neu', () => posten().neu)}
        </table></section>
      </Show></>}</Show>
  </div>;
}
