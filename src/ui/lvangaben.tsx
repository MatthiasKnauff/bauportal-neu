// Angaben des LV-Deckblatts vor dem Versand (Wunsch 15.12.2026; eine Seite nach dem Mock, entschieden 16.12.2026): fehlt etwas, was auf dem
// Deckblatt steht, öffnet sich die Seite mit allen Angaben – „Schließen“ unterbricht (alles Eingetragene gilt schon), „ausfüllen“ am LV öffnet sie wieder.
import { Dialog } from './baukasten/dialog';
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { deckblattAngaben, fehlendeAngaben, type DeckblattAngabe } from '../kern/deckblatt';
import { nummerUndName } from '../kern/werttext';
import { FeldEingabe, erbeAmFeld } from './baukasten/feld';
import { ausfuehrenMehrere, sicht, wirksameWerte } from './unterbau/abgleich';
import type { Feld, Wert } from '../kern/modell';
import { planTermine } from './plandaten';
import { datumKurz, datumText } from '../kern/datum';
import { ausdrucke, darf, modell } from './unterbau/api';

/** Was auf dem Deckblatt des LV steht und fehlt (Werte des LV mit dem, was es vom Projekt und vom Büro erbt). */
export function fehltAmLv(l: Zeile): DeckblattAngabe[] {
  const a = ausdrucke('lv').find((x) => x.id === 'ava.lv');
  if (!a) return [];
  const pw = sicht.projekt?.[String(l.werte.projekt ?? '')]?.werte ?? {};
  return fehlendeAngaben(deckblattAngaben(a, modell('lv'), modell('projekt')), wirksameWerte(modell('lv'), l.werte), wirksameWerte(modell('projekt'), pw));
}

type Frage = { lvs: Zeile[]; weiter?: () => void };
const [frage, setFrage] = createSignal<Frage | null>(null);

/** Den Assistenten für diese LVs öffnen (nur die Angaben, die jetzt fehlen); weiter: danach, wenn alles da ist (z. B. der Versand). */
export function angabenFragen(lvs: Zeile[], weiter?: () => void): void { setFrage({ lvs, weiter }); }

/** Vor dem Versand: fehlt etwas, zuerst der Assistent – sonst gleich weiter. */
export function vorDemVersand(lvs: Zeile[], weiter: () => void): void {
  if (lvs.some((l) => fehltAmLv(l).length)) angabenFragen(lvs, weiter); else weiter();
}

const [trotzdem, setTrotzdem] = createSignal<{ lvs: Zeile[]; weiter: () => void } | null>(null);
/** Rückfrage vor dem Versand mit fehlenden Angaben: was fehlt (bleibt auf dem Deckblatt leer) – zurück zu den Angaben oder trotzdem versenden. */
function TrotzdemFrage(): JSX.Element {
  return <Show when={trotzdem()} keyed>{(t) => {
    const fehlt = t.lvs.flatMap((l) => fehltAmLv(l).map((x) => `${modell(x.amProjekt ? 'projekt' : 'lv').felder.find((y) => y.name === x.feld)?.titel ?? x.feld}${t.lvs.length > 1 && !x.amProjekt ? ` (LV ${nummerUndName(l.werte)})` : x.amProjekt ? ' (Projekt)' : ''}`));
    return <Dialog titel="Mit fehlenden Angaben versenden?" onAbbrechen={() => setTrotzdem(null)}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => { setTrotzdem(null); angabenFragen(t.lvs, t.weiter); }}>Zurück zu den Angaben</button>
        <button type="button" class="knopf haupt" onClick={() => { setTrotzdem(null); t.weiter(); }}>Trotzdem versenden</button></>}>
      <p>{fehlt.length === 1 ? 'Diese Angabe fehlt noch und bleibt auf dem Deckblatt leer:' : `Diese ${fehlt.length} Angaben fehlen noch und bleiben auf dem Deckblatt leer:`}</p>
      <ul class="warn-liste">{fehlt.map((x) => <li>{x}</li>)}</ul>
    </Dialog>;
  }}</Show>;
}

/** Block einer Angabe auf der Seite (Mock „Angaben fürs Deckblatt – kompakt“, entschieden 16.12.2026): Termine (Datum, Uhrzeit), Beteiligte
 *  (Personen und Firmen aus den Adressen), alles andere unter Verfahren. */
const BLOECKE = ['Verfahren', 'Termine', 'Beteiligte'] as const;
const blockVon = (f: Feld): (typeof BLOECKE)[number] => (f.art === 'datum' || /zeit$/.test(f.name) ? 'Termine' : f.art === 'verweis' && f.ziel === 'kontakt' ? 'Beteiligte' : 'Verfahren');

/** Das Fenster der Angaben – einmal in der Ansicht, die es braucht. Eine Seite in drei Blöcken statt einzelner Schritte; Eingetragenes gilt sofort,
 *  ein roter Punkt heißt „fehlt noch auf dem Deckblatt“. Mehrere LVs: oben „Alle“ für gemeinsame Angaben, je LV nur das Abweichende. */
export function LvAngabenFenster(): JSX.Element {
  return <><TrotzdemFrage /><Show when={frage()} keyed>{(f) => {
    const [welches, setWelches] = createSignal<string>(f.lvs.length > 1 ? 'alle' : f.lvs[0]!.id);
    const lvs = () => f.lvs.map((l) => sicht.lv?.[l.id] ?? l);
    const imBlick = () => (welches() === 'alle' ? lvs() : lvs().filter((l) => l.id === welches()));
    const projektId = String(f.lvs[0]!.werte.projekt ?? '');
    const angaben = (() => { const a = ausdrucke('lv').find((x) => x.id === 'ava.lv'); return a ? deckblattAngaben(a, modell('lv'), modell('projekt')) : []; })();
    /** fehlt diese Angabe (in einem der LVs im Blick)? */
    const fehlt = (x: DeckblattAngabe, L = imBlick()) => L.some((l) => fehltAmLv(l).some((y) => y.feld === x.feld && y.amProjekt === x.amProjekt));
    /** Zahl der fehlenden Angaben – die des Projekts nur einmal */
    const zahl = (L: Zeile[]) => angaben.filter((x) => x.amProjekt && fehlt(x, L)).length + L.reduce((n, l) => n + fehltAmLv(l).filter((y) => !y.amProjekt).length, 0);
    const da = () => { const L = imBlick(); return angaben.filter((x) => x.amProjekt).length + L.length * angaben.filter((x) => !x.amProjekt).length - zahl(L); };
    const gesamt = () => angaben.filter((x) => x.amProjekt).length + imBlick().length * angaben.filter((x) => !x.amProjekt).length;
    const zeile = (x: DeckblattAngabe) => {
      const m = modell(x.amProjekt ? 'projekt' : 'lv'), feld = m.felder.find((y) => y.name === x.feld)!;
      const ziele = (): Zeile[] => (x.amProjekt ? [sicht.projekt?.[projektId]].filter((z): z is Zeile => !!z) : imBlick());
      // mehrere LVs: der gemeinsame Wert (sonst leer, „unterschiedlich“) – geschrieben wird in alle
      const werte = () => ziele().map((z) => z.werte[x.feld] ?? null), gleich = () => werte().every((w) => w === werte()[0]);
      const erbe = () => { const z = ziele(), e = z[0] && (z.length === 1 || gleich()) ? erbeAmFeld(m, z[0], feld) : undefined; return e && z.length > 1 ? { ...e, hoch: undefined } : e; };
      const setzen = (w: Wert) => ausfuehrenMehrere(ziele().map((z) => ({ objekt: m.name, art: 'aendern' as const, objektId: z.id, werte: { [x.feld]: w } })), feld.titel);
      // Ausführung aus dem gültigen Bauzeitenplan (Entscheidung 16.12.2026: „laut Bauzeitenplan“, die Daten in Klammern)
      const plan = () => (x.feld === 'ausfuehrung_beginn' && !x.amProjekt ? imBlick().map((l) => ({ l, t: planTermine(projektId, { gewerk: String(wirksameWerte(modell('lv'), l.werte).gewerk ?? '') || undefined }) })).filter((y) => y.t) : []);
      return <div class="lva-reihe" classList={{ fehlt: fehlt(x) }} data-feld={x.feld}>
        <FeldEingabe passend links={190} feld={feld} wert={gleich() ? werte()[0] ?? null : null} objekt={m.name} zusammenhang={ziele()[0]?.werte} erbe={erbe()} gesperrt={!darf(m.name, 'schreiben')} onWert={setzen} />
        <Show when={x.amProjekt}><span class="lva-marke projekt" title="Steht in den Projektdaten und gilt für alle LVs des Projekts">Projekt</span></Show>
        <Show when={!gleich()}><span class="lva-marke" title="Die LVs haben hier verschiedene Werte – ein Eintrag hier gilt für alle">unterschiedlich</span></Show>
        <Show when={plan().length}>{(_) => { const t = plan()[0]!.t!;
          return <button type="button" class="lva-marke plan" title="Aus dem gültigen Bauzeitenplan: die Leistungen dieses Gewerks – frühester Beginn, spätestes Ende. Auf dem Deckblatt steht dann „laut Bauzeitenplan“ mit den Daten in Klammern."
            onClick={() => ausfuehrenMehrere(plan().map(({ l, t: p }) => ({ objekt: 'lv', art: 'aendern' as const, objektId: l.id, werte: { ausfuehrung_beginn: p!.beginn, ausfuehrung_ende: p!.fertig, ausfuehrung_plan: 'plan' } })), 'Ausführung laut Bauzeitenplan')}>
            📅 aus Terminplan: {datumKurz(t.beginn)}–{datumText(t.fertig)}</button>; }}</Show>
      </div>;
    };
    // Versand auch mit unvollständigen Angaben (16.12.2026): fehlt noch etwas, erst die Rückfrage mit der Liste – „Trotzdem versenden“
    const fertig = () => { setFrage(null); const w = f.weiter; if (!w) return; if (!f.lvs.some((l) => fehltAmLv(sicht.lv?.[l.id] ?? l).length)) w(); else setTrotzdem({ lvs: lvs(), weiter: w }); };
    return <Dialog titel="Angaben fürs Deckblatt" unter={f.lvs.length > 1 ? `${f.lvs.length} LVs` : `LV ${nummerUndName(f.lvs[0]!.werte)}`} breit onAbbrechen={() => setFrage(null)}
      knoepfe={<><span class="lva-stand"><b>{da()}</b> von {gesamt()} Angaben da{zahl(imBlick()) ? ` · fehlt noch: ${zahl(imBlick())}` : ''}</span><span class="luecke" />
        <button type="button" class="knopf" data-abbrechen onClick={() => setFrage(null)}>Schließen</button>
        <button type="button" class="knopf haupt" onClick={fertig}>{f.weiter ? 'Fertig – weiter zum Versand' : 'Fertig'}</button></>}>
      <p class="still-text klein-text">Eingetragenes gilt sofort. Ein roter Punkt heißt: fehlt noch auf dem Deckblatt.</p>
      <Show when={f.lvs.length > 1}>
        <div class="lva-lvs" role="tablist" aria-label="LVs">
          <For each={[{ id: 'alle', titel: `Alle ${f.lvs.length} LVs`, L: () => lvs() }, ...f.lvs.map((l) => ({ id: l.id, titel: nummerUndName(l.werte), L: () => lvs().filter((x) => x.id === l.id) }))]}>{(t) =>
            <button type="button" role="tab" aria-selected={welches() === t.id} classList={{ an: welches() === t.id }} onClick={() => setWelches(t.id)}>
              {t.titel}<Show when={zahl(t.L())}><span class="lva-zahl">{zahl(t.L())}</span></Show></button>}</For>
        </div>
      </Show>
      <For each={BLOECKE.map((b) => ({ b, A: angaben.filter((x) => blockVon(modell(x.amProjekt ? 'projekt' : 'lv').felder.find((y) => y.name === x.feld)!) === b) })).filter((g) => g.A.length)}>{(g) =>
        <section class="lva-block"><h3>{g.b}</h3><For each={g.A}>{zeile}</For></section>}</For>
    </Dialog>;
  }}</Show></>;
}
