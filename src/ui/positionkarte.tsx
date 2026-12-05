// Karte einer Position in den Baudaten wie bisher: oben Katalog · Nr. · Leistungsbereich › Gruppe (die Bezeichnung steht im Kopf der Karte), Einheit · KG ·
// Genauigkeit, die Preisspanne heute als drei Kacheln (tief · mittel · hoch), der Langtext, die Knöpfe (In den Korb, Text kopieren, Favorit,
// Als eigene Position), darunter die Kalkulation (Zeitansatz, Stoff, Gerät, EP zum Preisstand, Umrechnung auf heute). Nur lesen –
// die Felder der Karte bleiben dafür aus (Stellschraube nurFelder), die eigenen Preise folgen darunter.
import { Show, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { katalogLohn, STOFFZUSCHLAG } from '../module/kataloge/umrechnung';
import { katalogPreis, loehne, umrechnungFuer } from './umrechnung';
import { KorbKnopf } from './korb';
import { alsEigenePosition } from './eigenepreise';
import { darf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const geld = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const zahl = (v: unknown, n = 2) => (v == null || v === '' ? '' : Number(v).toLocaleString('de-DE', { maximumFractionDigits: n }));
const GENAUIGKEIT: Record<string, string> = { A: 'Standardleistung (−15 % / +20 %)', B: 'mit Produkt-/Mengeneinfluss (−22 % / +30 %)', C: 'stark produkt-/orts-/mengenabhängig (−32 % / +50 %)' };
/** Zuschlag auf Stoff und Gerät in der Kalkulation der Positionsdatenbank (wie bisher). */
const ZUSCHLAG = STOFFZUSCHLAG;

export function PositionKarte(p: { zeile: Zeile; quelle: string; favorit?: { an: boolean; umschalten?: () => void } }): JSX.Element {
  const w = () => p.zeile.werte;
  const u = () => umrechnungFuer(w().preisstand);
  const heute = (f: string) => katalogPreis(w(), f);
  const lang = () => [w().grundtext, w().langtext].map((t) => String(t ?? '').trim()).filter(Boolean).join('\n');
  const eigen = () => String(p.zeile.id).startsWith('eigene_position:');
  const kopieren = async () => {
    const t = [`${String(w().code ?? '')} ${String(w().kurz ?? '')}`.trim(), lang(), `Einheit: ${String(w().einheit ?? '')}`, heute('ep_mittel') != null ? `EP: ${geld(heute('ep_mittel'))}` : ''].filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(t); hinweis('In die Zwischenablage kopiert.'); } catch { hinweis('Kopieren nicht möglich.', { art: 'fehler' }); }
  };
  const stunden = () => (w().stunden == null || w().stunden === '' ? null : Number(w().stunden));
  const stoffGeraet = () => (Number(w().stoff) || 0) + (Number(w().geraet) || 0);
  return (
    <div class="pos-karte">
      <div class="still-text klein-text"><span class="pos-marke">{String(w().katalog || (eigen() ? 'Eigene Positionen' : 'Positionsdatenbank'))}</span>
        {String(w().code ?? '')}{w().bereich ? ` · ${String(w().bereich)}` : ''}{w().gruppe ? ` › ${String(w().gruppe)}` : ''}</div>
      <div class="still-text klein-text">Einheit <b>{String(w().einheit ?? '')}</b>
        <Show when={w().kg}> · DIN 276 KG <b>{String(w().kg)}</b></Show>
        <Show when={w().genauigkeit}> · Genauigkeit <b>{String(w().genauigkeit)}</b> <span title={GENAUIGKEIT[String(w().genauigkeit)] ?? ''}>ⓘ</span></Show>
        <Show when={w().bau}> · {String(w().bau)}</Show>
        <Show when={w().stichworte}> · {String(w().stichworte)}</Show></div>
      <div class="pos-preise" title={u().text ? `Katalog ${String(w().preisstand ?? '')} umgerechnet: ${u().text}` : 'Preise netto'}>
        <div><small>tief</small><b>{geld(heute('ep_von'))}</b></div>
        <div class="mittel"><small>mittel</small><b>{geld(heute('ep_mittel'))}</b></div>
        <div><small>hoch</small><b>{geld(heute('ep_bis'))}</b></div>
      </div>
      <Show when={lang()}><pre class="pos-lang">{lang()}</pre></Show>
      <Show when={w().hinweis}><p class="still-text klein-text">Hinweis: {String(w().hinweis)}</p></Show>
      <div class="pos-knoepfe">
        <KorbKnopf quelle={p.quelle} zeile={p.zeile} nurKnopf />
        <button type="button" class="knopf klein" title="Kurz- und Langtext, Einheit und Preis kopieren" onClick={() => void kopieren()}>⧉ Text kopieren</button>
        <Show when={p.favorit?.umschalten}><button type="button" class="knopf klein" onClick={() => p.favorit!.umschalten!()}>{p.favorit!.an ? '★ Favorit' : '☆ Favorit'}</button></Show>
        <Show when={!eigen() && darf('eigene_position', 'schreiben')}><button type="button" class="knopf klein" title="Als eigene Position übernehmen und anpassen" onClick={() => alsEigenePosition(p.zeile)}>⎘ Als eigene Position</button></Show>
      </div>
      <Show when={!eigen()}><p class="still-text klein-text">🔒 Katalogposition – schreibgeschützt. Für eigene Texte oder Preise „Als eigene Position“ übernehmen.</p></Show>
      <Show when={stunden() != null || stoffGeraet()}>
        <h4 class="pos-abschnitt">Kalkulation{w().preisstand ? ` (Preisstand ${String(w().preisstand)})` : ''}</h4>
        <table class="pos-tabelle"><tbody>
          <Show when={stunden() != null}><tr><td>Zeitansatz</td><td>{zahl(stunden(), 3)} h/{String(w().einheit ?? '')}</td></tr></Show>
          <Show when={w().gewerk && Number(stunden()) > 0}><tr><td>Verrechnungslohn {String(w().gewerk)}</td><td>{loehne()[String(w().gewerk)]
            ? <>{geld(loehne()[String(w().gewerk)]!)}/h <span class="still-text">(Büro; Katalog {geld(katalogLohn(w()))}/h)</span></>
            : <>{geld(katalogLohn(w()))}/h <span class="still-text">(Katalog)</span></>}</td></tr></Show>
          <tr><td>Stoff + Gerät (+ {ZUSCHLAG * 100} %)</td><td>{geld(stoffGeraet() * (1 + ZUSCHLAG))}</td></tr>
          <tr><td><b>EP zum Preisstand</b></td><td><b>{geld(w().ep_mittel == null || w().ep_mittel === '' ? null : Number(w().ep_mittel))}</b></td></tr>
          <tr><td>{loehne()[String(w().gewerk ?? '')] && stunden() ? 'Stoff + Gerät auf heute (Index × Faktor)' : 'Umrechnung auf heute (Index × Faktor)'}</td><td>× {zahl(u().faktor, 4)}</td></tr>
          <tr><td><b>EP heute</b></td><td><b>{geld(heute('ep_mittel'))}</b></td></tr>
        </tbody></table>
      </Show>
    </div>
  );
}

/** Mittlerer Preis heute als Text für die Liste („11,80 €“, „–“ ohne Preis). */
export const preisHeute = (w: Zeile['werte']): string => geld(katalogPreis(w));
