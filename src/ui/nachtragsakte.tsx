// Nachtrag in Aufträge (wie bisher rechts die Akte): Klick auf den Gliederungspunkt eines Nachtrags zeigt seine Karte. Mit Prüfablauf
// oben die Stufen, die Summe aus den Positionen, bei „strittig“ der Abschlag nach § 650c Abs. 3 BGB und die Nachtragsempfehlung;
// einfach nur Nummer, Stand, Grund, Termine und Betrag. Ob der Prüfablauf gilt: am LV (geerbt vom Projekt, Büro) bzw. ab der
// Auftragssumme, die das Büro festlegt (module/ava/nachtragsablauf.ts).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { NACHTRAGSSTAENDE } from '../module/ava/beipackzettel';
import { mitPruefablauf, strittigerAbschlag } from '../module/ava/nachtragsablauf';
import { nachtragNetto, zahl } from '../module/ava/rechnung';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { allePositionenVon, epVon, lvZahlen } from './avadaten';
import { kiAn, kiFragenJson } from './baukasten/ki';
import { ausfuehren } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { NACHTRAGSGRUENDE } from '../module/ava/beipackzettel';
import { druckOeffnen } from './druck';
import { sicht, wirksameWerte } from './unterbau/abgleich';
import { modell } from './unterbau/api';
import { euro } from '../kern/werttext';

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
  // KI-Schicht (20.12.2026): den Nachtrag gegen den Auftrag prüfen – Befunde je Position und ein Vorschlag für den Prüfvermerk; nur Hinweise
  type Befund = { oz: string; art: string; text: string; p: number };
  const [ki, setKi] = createSignal<{ befunde: Befund[]; vermerk: string } | 'laeuft' | null>(null);
  const projekt = () => String(p.nachtrag.werte.projekt ?? '') || undefined;
  const pruefen = async () => {
    setKi('laeuft');
    const alle = allePositionenVon(lvId()), ep = epVon(lvId()), z = (n: number | null) => (n == null ? '–' : n.toLocaleString('de-DE'));
    const pos = alle.filter((q) => q.werte.nachtrag === p.nachtrag.id && q.werte.art !== 'titel'), auftrag = alle.filter((q) => !q.werte.nachtrag && q.werte.art !== 'titel');
    const text = [`Nachtrag ${String(p.nachtrag.werte.nummer ?? '')}: ${String(p.nachtrag.werte.name ?? '')}`,
      `Grund: ${NACHTRAGSGRUENDE.find((g) => g.wert === p.nachtrag.werte.grund)?.titel ?? String(p.nachtrag.werte.grund ?? '–')}`, `Begründung der Firma: ${String(p.nachtrag.werte.begruendung ?? '–')}`, '', 'Positionen des Nachtrags:',
      ...pos.map((q) => `${String(q.werte.oz ?? '')}: ${String(q.werte.kurztext ?? '')} | ${z(zahl(q.werte.menge))} ${String(q.werte.einheit ?? '')} | EP ${z(zahl(q.werte.ep))} €`), '', 'Positionen des Auftrags:',
      ...auftrag.map((q) => `${String(q.werte.oz ?? '')}: ${String(q.werte.kurztext ?? '')} | ${z(zahl(q.werte.menge))} ${String(q.werte.einheit ?? '')} | EP ${z(ep(q))} €`)].join('\n').slice(0, 20000);
    const j = await kiFragenJson<{ befunde?: Partial<Befund>[]; vermerk?: string }>('nachtrag_pruefen', text, { projekt: projekt() });
    setKi(j ? { befunde: (j.befunde ?? []).map((b) => ({ oz: String(b.oz ?? ''), art: String(b.art ?? ''), text: String(b.text ?? ''), p: Number(b.p) || 0 })), vermerk: String(j.vermerk ?? '').trim() } : null);
  };
  const ART: Record<string, string> = { enthalten: 'schon enthalten?', preis: 'Preis', menge: 'Menge', grund: 'Begründung', ok: 'nichts auffällig' };
  return (
    <div class="lv-ueberblick">
      <Show when={mit()}>
        <div class="lvu-stufen" role="img" aria-label={`Stand: ${titel(st())}`}>
          <For each={STUFEN}>{(s, i) => <div classList={{ fertig: i() < stufe() || (i() === 3 && stufe() === 3), jetzt: i() === stufe() && stufe() < 3 }}><i /><span>{titel(s)}</span></div>}</For>
        </div>
      </Show>
      <dl class="angaben">
        <dt>aus den Positionen</dt><dd>{euro(netto())}</dd>
        <Show when={mit() && p.nachtrag.werte.angeboten_betrag != null && p.nachtrag.werte.geprueft_betrag != null}>
          <dt>geprüft zu angeboten</dt><dd>{euro(zahl(p.nachtrag.werte.geprueft_betrag) - zahl(p.nachtrag.werte.angeboten_betrag))}</dd></Show>
      </dl>
      <Show when={st() === 'strittig'}><p class="lvu-warn" role="note">Keine Einigung, die Bauherr:in hat angeordnet (§ 650b BGB). In Abschlagsrechnungen darf die Firma 80 % des Angebots ansetzen{strittigerAbschlag(p.nachtrag.werte.angeboten_betrag) != null ? `: ${euro(strittigerAbschlag(p.nachtrag.werte.angeboten_betrag)!)}` : ''} (§ 650c Abs. 3 BGB).</p></Show>
      <Show when={st() === 'abgelehnt'}><p class="still-text klein-text">Abgelehnt – zählt nicht zur Prognose.</p></Show>
      <Show when={mit()}><div class="reihe"><button type="button" class="knopf klein" onClick={() => druckOeffnen('ava.nachtragsempfehlung', p.nachtrag.id)}>Nachtragsempfehlung drucken</button>
        <Show when={kiAn(projekt()) && darf('nachtrag', 'schreiben')}><button type="button" class="knopf klein" disabled={ki() === 'laeuft'} title="Die KI prüft die Nachtragspositionen gegen den Auftrag: schon enthalten, Preis, Menge, Begründung – nur Hinweise" onClick={() => void pruefen()}>{ki() === 'laeuft' ? 'Die KI prüft …' : '✨ Nachtrag prüfen'}</button></Show></div></Show>
      <Show when={(() => { const k = ki(); return k && k !== 'laeuft' ? k : null; })()}>{(k) => { const x = k(); return (
        <div class="kos-hinweis" role="note"><b>Prüfung der KI</b> <span class="still-text">– nur Hinweise, entschieden wird im Büro</span>
          <div class="kos-befunde-rahmen"><ul class="kos-befunde"><For each={x.befunde}>{(b) => <li>{b.oz ? <b>Pos. {b.oz}: </b> : null}<i>{ART[b.art] ?? b.art}</i> – {b.text} <span class="still-text">({Math.round(b.p * 100)} %)</span></li>}</For></ul></div>
          <Show when={x.vermerk}><p class="still-text klein-text">Vorschlag Prüfvermerk: {x.vermerk} <button type="button" class="knopf klein still" onClick={() => { ausfuehren({ objekt: 'nachtrag', art: 'aendern', objektId: p.nachtrag.id, werte: { pruefvermerk: [String(p.nachtrag.werte.pruefvermerk ?? '').trim(), x.vermerk].filter(Boolean).join('\n') } }, 'Prüfvermerk (Vorschlag der KI)'); setKi(null); }}>übernehmen</button></p></Show>
        </div>); }}</Show>
    </div>
  );
}
