// Angaben des LV-Deckblatts vor dem Versand (Wunsch 15.12.2026): fehlt etwas, was auf dem Deckblatt steht, fragt ein Assistent Schritt für
// Schritt danach – „Schließen“ unterbricht (alles Eingetragene gilt schon), „ausfüllen“ am LV nimmt ihn wieder auf, bei den Angaben, die noch fehlen.
import { Dialog } from './baukasten/dialog';
import { Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { deckblattAngaben, fehlendeAngaben, type DeckblattAngabe } from '../kern/deckblatt';
import { nummerUndName } from '../kern/werttext';
import { Schrittweise, type Schritt } from './baukasten/schrittweise';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, sicht, wirksameWerte } from './unterbau/abgleich';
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

/** Das Fenster des Assistenten – einmal in der Ansicht, die ihn braucht. */
export function LvAngabenFenster(): JSX.Element {
  return <><TrotzdemFrage /><Show when={frage()} keyed>{(f) => {
    // die Schritte stehen beim Öffnen fest – was man einträgt, verschwindet nicht unter den Händen
    const schritte: Schritt[] = f.lvs.flatMap((l) => fehltAmLv(l).map((x): Schritt => {
      const m = modell(x.amProjekt ? 'projekt' : 'lv'), feld = m.felder.find((y) => y.name === x.feld)!;
      const id = x.amProjekt ? String(l.werte.projekt ?? '') : l.id;
      const zeile = () => (x.amProjekt ? sicht.projekt?.[id] : sicht.lv?.[id]);
      return { titel: `${feld.titel}${f.lvs.length > 1 || x.amProjekt ? ` · ${x.amProjekt ? 'Projekt' : `LV ${nummerUndName(l.werte)}`}` : ''}`,
        inhalt: () => <div class="lva-schritt">
          <p class="still-text">{x.amProjekt ? 'Steht auf dem Deckblatt des LV und gilt für das ganze Projekt.' : `Steht auf dem Deckblatt von LV ${nummerUndName(l.werte)}.`}</p>
          <FeldEingabe feld={feld} wert={zeile()?.werte[x.feld] ?? null} objekt={m.name} zusammenhang={zeile()?.werte} gesperrt={!darf(m.name, 'schreiben')}
            onWert={(w) => ausfuehren({ objekt: m.name, art: 'aendern', objektId: id, werte: { [x.feld]: w } }, feld.titel)} />
        </div> };
    }));
    // Versand auch mit unvollständigen Angaben (16.12.2026): fehlt noch etwas, erst die Rückfrage mit der Liste – „Trotzdem versenden“
    const fertig = () => { const w = f.weiter; if (!w) return; if (!f.lvs.some((l) => fehltAmLv(l).length)) w(); else setTrotzdem({ lvs: f.lvs, weiter: w }); };
    if (!schritte.length) { queueMicrotask(() => { setFrage(null); fertig(); }); return null; }
    return <Schrittweise knopf="" titel={f.lvs.length > 1 ? `Angaben fürs Deckblatt · ${f.lvs.length} LVs` : `Angaben fürs Deckblatt · LV ${nummerUndName(f.lvs[0]!.werte)}`} schritte={schritte}
      steuer={(oeffnen) => queueMicrotask(oeffnen)} onZu={() => setFrage(null)} onFertig={fertig}
      zusatz={f.weiter ? { titel: 'Ohne diese Angaben versenden …', tun: fertig } : undefined} />;
  }}</Show></>;
}
