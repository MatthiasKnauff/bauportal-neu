// Nachtrag in Aufträge (wie bisher rechts die Akte): Klick auf den Gliederungspunkt eines Nachtrags zeigt seine Karte. Mit Prüfablauf
// oben die Stufen, die Summe aus den Positionen, bei „strittig“ der Abschlag nach § 650c Abs. 3 BGB und die Nachtragsempfehlung;
// einfach nur Nummer, Stand, Grund, Termine und Betrag. Ob der Prüfablauf gilt: am LV (geerbt vom Projekt, Büro) bzw. ab der
// Auftragssumme, die das Büro festlegt (module/ava/nachtragsablauf.ts).
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { NACHTRAGSSTAENDE } from '../module/ava/beipackzettel';
import { mitPruefablauf, strittigerAbschlag } from '../module/ava/nachtragsablauf';
import { nachtragNetto, zahl } from '../module/ava/rechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { allePositionenVon, lvZahlen } from './avadaten';
import { druckOeffnen } from './druck';
import { sicht, wirksameWerte } from './unterbau/abgleich';
import { modell } from './unterbau/api';

/** Gilt für dieses LV der Prüfablauf? */
export function pruefablaufFuer(lvId: string): boolean {
  const l = sicht.lv?.[lvId]; if (!l) return false;
  return mitPruefablauf(wirksameWerte(modell('lv'), l.werte).nachtrag_ablauf, sicht.buero?.[BUERO_ID]?.werte.nachtrag_grenze, lvZahlen(lvId).haupt);
}
/** Felder, die ohne Prüfablauf nicht in der Karte stehen. */
export const NUR_PRUEFABLAUF = ['anlass', 'vor_ausfuehrung', 'angeboten_betrag', 'geprueft_betrag', 'beauftragt_betrag', 'pruefvermerk', 'bauzeit', 'frist_angebot', 'frist_pruefung', 'frist_bauherr'];
const STUFEN = ['angemeldet', 'angeboten', 'geprueft', 'beauftragt'];

/** Oben in der Karte eines Nachtrags: Stufen, Summe aus den Positionen, Abschlag bei „strittig“, Nachtragsempfehlung. */
export function NachtragOben(p: { nachtrag: Zeile }): JSX.Element {
  const lvId = () => String(p.nachtrag.werte.lv ?? '');
  const mit = createMemo(() => pruefablaufFuer(lvId()));
  const st = () => String(p.nachtrag.werte.stand ?? 'angemeldet');
  const stufe = () => (st() === 'strittig' ? 2 : st() === 'abgelehnt' ? -1 : STUFEN.indexOf(st()));
  const netto = createMemo(() => nachtragNetto(p.nachtrag, allePositionenVon(lvId())));
  const titel = (w: string) => NACHTRAGSSTAENDE.find((x) => x.wert === w)?.titel ?? w;
  const eur = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  return (
    <div class="lv-ueberblick">
      <Show when={mit()}>
        <div class="lvu-stufen" role="img" aria-label={`Stand: ${titel(st())}`}>
          <For each={STUFEN}>{(s, i) => <div classList={{ fertig: i() < stufe() || (i() === 3 && stufe() === 3), jetzt: i() === stufe() && stufe() < 3 }}><i /><span>{titel(s)}</span></div>}</For>
        </div>
      </Show>
      <dl class="angaben">
        <dt>aus den Positionen</dt><dd>{eur(netto())}</dd>
        <Show when={mit() && p.nachtrag.werte.angeboten_betrag != null && p.nachtrag.werte.geprueft_betrag != null}>
          <dt>geprüft zu angeboten</dt><dd>{eur(zahl(p.nachtrag.werte.geprueft_betrag) - zahl(p.nachtrag.werte.angeboten_betrag))}</dd></Show>
      </dl>
      <Show when={st() === 'strittig'}><p class="lvu-warn" role="note">Keine Einigung, die Bauherr:in hat angeordnet (§ 650b BGB). In Abschlagsrechnungen darf die Firma 80 % des Angebots ansetzen{strittigerAbschlag(p.nachtrag.werte.angeboten_betrag) != null ? `: ${eur(strittigerAbschlag(p.nachtrag.werte.angeboten_betrag)!)}` : ''} (§ 650c Abs. 3 BGB).</p></Show>
      <Show when={st() === 'abgelehnt'}><p class="still-text klein-text">Abgelehnt – zählt nicht zur Prognose.</p></Show>
      <Show when={mit()}><div class="reihe"><button type="button" class="knopf klein" onClick={() => druckOeffnen('ava.nachtragsempfehlung', p.nachtrag.id)}>Nachtragsempfehlung drucken</button></div></Show>
    </div>
  );
}
