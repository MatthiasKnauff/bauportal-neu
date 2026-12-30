// Karte einer Position in den Katalogen (Positionsdatenbank und eigene Positionen): darunter die eigenen Preise wie bisher –
// Aufträge und Median der Angebote aus den Vergaben, von Hand notierte – und „In eigene Positionen übernehmen“.
// Rechnung in module/kataloge/erfahrung.ts; notiert wird über die normale Karte des Preises (Baustein Detailkarte im Fenster).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { type Erfahrung, eigenerUnsicher, eigenerMedian, erfahrungspreise, JAHRE, median } from '../module/kataloge/erfahrung';
import { karteOeffnen } from './unterbau/kartendialog';
import { reihe, umrechnungFuer } from './umrechnung';
import { umrechnen } from '../module/kataloge/umrechnung';
import { NeuFenster } from './baukasten/detailkarte';
import { modell } from './unterbau/api';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { heuteIso as tag, datumText, tagBerlin } from '../kern/datum';
import { spaltenZiehbar } from './baukasten/spalten';
import { euro, projektTitel } from '../kern/werttext';

const ART = { auftrag: 'Auftrag', median: 'Median Angebote', hand: 'notiert', angebot: 'angeboten' } as const;
const name = (objekt: string, id: string | null, felder: string[]) => { const w = id ? sicht[objekt]?.[id]?.werte : undefined; return w ? felder.map((f) => w[f]).filter(Boolean).join(' ') : ''; };

/** „Als eigene Position“ (wie bisher): die Katalogposition als eigene anlegen und ihre Karte öffnen, dort anpassen. */
export function alsEigenePosition(z: Zeile): void {
  const w = z.werte, id = neueKennung();
  ausfuehren({ objekt: 'eigene_position', art: 'anlegen', objektId: id, werte: {
    bereich: w.bereich ?? null, code: w.kennung ?? w.code ?? null, kurz: w.kurz ?? null, einheit: w.einheit ?? null, kg: w.kg ?? null, gewerk: w.gewerk ?? null,
    grundtext: w.grundtext ?? null, langtext: w.langtext ?? null, ep_von: w.ep_von ?? null, ep_mittel: w.ep_mittel ?? null, ep_bis: w.ep_bis ?? null,
    preisstand: w.preisstand ?? null, stichworte: w.stichworte ?? null, hinweis: w.hinweis ?? null, herkunft: `${w.katalog ? String(w.katalog) : 'Positionsdatenbank'} ${String(w.code ?? '')}` } }, 'Als eigene Position übernehmen');
  hinweis(`„${String(w.kurz ?? '')}“ steht jetzt unter Eigene Positionen – dort anpassen.`);
  karteOeffnen({ objekt: 'eigene_position', id, titel: `Eigene Position · ${String(w.code ?? '')}` });
}

/** Eigene Preise einer Position (Nr.); `katalog`: die Position kommt aus der Positionsdatenbank (dann „übernehmen“);
 *  `ohneHeute`: den Preis heute zeigt schon die Karte darüber (Kataloge). */
export function EigenePreise(p: { zeile: Zeile; katalog?: boolean; ohneHeute?: boolean }): JSX.Element {
  const code = () => String(p.zeile.werte.kennung ?? p.zeile.werte.code ?? '').trim();   // eingelesene: „Katalog:Nr.“
  const u = () => umrechnungFuer(p.zeile.werte.preisstand);
  const heute = (f: string) => umrechnen(p.zeile.werte[f], u());
  const ref = () => heute('ep_mittel');
  const liste = createMemo(() => (code() ? erfahrungspreise({ positionen: lebende('lv_position'), angebote: lebende('angebot'), preise: lebende('angebot_preis'), lvs: sicht.lv ?? {}, hand: lebende('erfahrungspreis') },
    tag(), ref, code(), { kurz: String(p.zeile.werte.kurz ?? ''), einheit: String(p.zeile.werte.einheit ?? '') }, reihe()).get(code()) ?? [] : []));
  // unsicher (rot, mit Warnung): von einer nur ähnlichen Position – der Tooltip nennt sie; „angeboten“ heißt angeboten, aber nie vergeben
  const warnung = (e: Erfahrung) => (e.aehnlich ? `Unsicher: Dieser Preis gehört nicht zu dieser Katalogposition, sondern zu einer Position mit ähnlichem Text – Pos. ${e.aehnlich.oz} „${e.aehnlich.kurztext}“ (${Math.round(e.aehnlich.naehe * 100)} % Übereinstimmung der Wörter, gleiche Einheit). ${e.notiz}. Bitte prüfen, ob die Leistung wirklich dieselbe ist.` : e.art === 'angebot' ? `${e.notiz} – angeboten, aber nicht beauftragt.` : e.notiz);
  const [notieren, setNotieren] = createSignal(false);
  const uebernehmen = () => alsEigenePosition(p.zeile);
  return (
    <Show when={code() && darf('erfahrungspreis', 'lesen')}>
      <Show when={!p.ohneHeute && u().text && p.zeile.werte.ep_mittel != null && p.zeile.werte.ep_mittel !== ''}>
        <fieldset class="preis-heute"><legend>Preis heute</legend>
          <p class="zahl-zeile"><Show when={heute('ep_von') != null && heute('ep_bis') != null} fallback={<b>{euro(heute('ep_mittel'))}</b>}>{euro(heute('ep_von'))} – <b>{euro(heute('ep_mittel'))}</b> – {euro(heute('ep_bis'))}</Show></p>
          <p class="still-text klein-text">Katalog {String(p.zeile.werte.preisstand ?? '')} umgerechnet: {u().text}</p>
        </fieldset>
      </Show>
      <fieldset class="eigene-preise"><legend>Eigene Preise (letzte {JAHRE} Jahre)</legend>
        <Show when={liste().length} fallback={<p class="still-text">Noch keine – Preise aus beauftragten Angeboten kommen von selbst dazu, sobald die Position aus den Katalogen ins LV übernommen wurde.</p>}>
          <p classList={{ 'preis-unsicher': eigenerUnsicher(liste()) === 'aehnlich' }} title={eigenerUnsicher(liste()) === 'aehnlich' ? 'Unsicher: nur aus Positionen mit ähnlichem Text – unten steht, aus welchen.' : eigenerUnsicher(liste()) === 'angebot' ? 'Aus Angeboten, die nicht beauftragt wurden.' : undefined}>Median {euro(eigenerMedian(liste()) ?? median(liste().map((e) => e.ep)))} aus {liste().length} {liste().length === 1 ? 'Preis' : 'Preisen'}{liste().some((e) => e.aehnlich) ? ` – davon ${liste().filter((e) => e.aehnlich).length} nur ähnlich` : ''}{liste().some((e) => e.damals) ? ' · ältere mit dem Baupreisindex auf heute hochgerechnet (↗)' : ''}</p>
          <table ref={spaltenZiehbar('eigenepreise')} class="eigene-preise-tabelle">
            <tbody><For each={liste()}>{(e) => (
              <tr classList={{ notiert: !!e.id, unsicher: !!e.aehnlich }} title={warnung(e)} onClick={() => e.id && karteOeffnen({ objekt: 'erfahrungspreis', id: e.id, titel: `Eigener Preis · ${code()}` })}>
                <td>{e.datum ? datumText(tagBerlin(e.datum)) : ''}</td><td>{e.aehnlich ? `ähnlich: ${e.aehnlich.oz}` : ART[e.art]}</td>
                <td>{e.firma ? name('kontakt', e.firma, ['name']) : ''}{e.projekt ? <span class="still-text"> · {projektTitel(sicht.projekt?.[e.projekt]?.werte)}</span> : ''}</td>
                <td class="zahl" title={e.damals ? `damals ${euro(e.damals.ep)} – auf heute hochgerechnet: ${e.damals.text}` : undefined}>{euro(e.ep)}<Show when={e.damals}><span class="still-text klein-text"> ↗</span></Show></td></tr>)}</For></tbody>
          </table>
        </Show>
        <div class="ep-fuss">
          <Show when={darf('erfahrungspreis', 'schreiben')}><button type="button" class="knopf" onClick={() => setNotieren(true)}>＋ Preis notieren</button></Show>
          <Show when={p.katalog && !p.ohneHeute && darf('eigene_position', 'schreiben')}><button type="button" class="knopf" onClick={uebernehmen}>In eigene Positionen übernehmen</button></Show>
        </div>
        <Show when={notieren()}><NeuFenster modell={modell('erfahrungspreis')} start={{ code: code(), datum: tag() }} verborgen={['code']} onZu={() => setNotieren(false)} /></Show>
      </fieldset>
    </Show>
  );
}
