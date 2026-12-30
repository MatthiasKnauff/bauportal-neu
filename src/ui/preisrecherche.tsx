// Preis im Internet suchen (Plan zur KI-Schicht, freigegeben 29.12.2026) – für eine Kostenzeile oder eine LV-Position: Das Fenster zeigt vorher, was
// hinausgeht (Leistung, Einheit, Menge, Bundesland), nennt Spanne, Fundstellen und Datum und übernimmt erst nach dem Klick. Der Preis behält seine
// Herkunft: am Kostenansatz (Feld „quelle“) und an der Position („ep_herkunft“). Ohne KI außerhalb des Büros gibt es den Knopf nicht.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { datumText, heuteIso } from '../kern/datum';
import type { Feld, Wert } from '../kern/modell';
import { LEISTUNG_LAENGE, nettoSpanne, preisFrage, preisHindernis, preisLesen, spanneText, type Netzfund, type Netzpreis, type Preisfund } from '../kern/preisrecherche';
import { mengeText } from '../kern/werttext';
import { UST } from '../module/ava/rechnung';
import { BUNDESLAENDER } from '../module/bauzeitenplan/kalender';
import { Netzquellen, kiFrage, kiFuersNetz } from './baukasten/ki';
import { kiAn } from './baukasten/kistand';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { Chipwahl } from './baukasten/optionen';
import { sicht } from './unterbau/abgleich';

interface Suche { leistung: string; einheit: string; menge: number | null; projekt: string; /** der schon übernommene Preis: seine Fundstellen stehen oben */ bisher?: Netzpreis | null; uebernehmen: (preis: Netzpreis) => void }
const [suche, setSuche] = createSignal<Suche | null>(null);
export const preisSuchen = (s: Suche) => setSuche(s);
export const kannPreisSuchen = (projekt: string): boolean => kiAn(projekt) && !!kiFuersNetz(projekt);

const LEISTUNG: Feld = { name: 'leistung', titel: 'Leistung', art: 'langtext', zeilen: 3, grenze: LEISTUNG_LAENGE };
const EP: Feld = { name: 'ep', titel: 'Einheitspreis netto in €', art: 'zahl', geld: true };

function Fenster(p: { s: Suche }) {
  const [leistung, setLeistung] = createSignal(p.s.leistung.slice(0, LEISTUNG_LAENGE)), [laeuft, setLaeuft] = createSignal(false), [fehler, setFehler] = createSignal('');
  const [antwort, setAntwort] = createSignal<{ text: string; fund: Preisfund | null; netz: Netzfund } | null>(null), [netto, setNetto] = createSignal<boolean | null>(null), [eigen, setEigen] = createSignal<number | null>(null);
  const land = () => BUNDESLAENDER.find((b) => b.wert === sicht.projekt?.[p.s.projekt]?.werte.bundesland)?.titel;
  const zu = () => setSuche(null);
  const suchen = async () => {
    const ki = kiFuersNetz(p.s.projekt); if (!ki || laeuft()) return;
    setLaeuft(true); setFehler(''); setAntwort(null); setEigen(null);
    try {
      const r = await kiFrage('preis_suchen', preisFrage({ leistung: leistung(), einheit: p.s.einheit, menge: p.s.menge, land: land() }), { projekte: [p.s.projekt], anbindung: ki.id });
      const a = preisLesen(r.vorschlag); setNetto(a.fund?.netto ?? null); setAntwort({ ...a, netz: { quellen: r.quellen ?? [], vorschlaege: r.vorschlaege, am: heuteIso() } });
    } catch (e) { setFehler((e as Error).message); } finally { setLaeuft(false); }
  };
  const fund = () => antwort()?.fund ?? null;
  const hindernis = () => { const f = fund(); return f ? preisHindernis(f, p.s.einheit, antwort()!.netz.quellen.length) : ''; };
  const spanne = createMemo(() => { const f = fund(), n = netto(); return f && !hindernis() && n != null ? nettoSpanne(f, n, UST) : null; });
  const ep = () => eigen() ?? spanne()?.mitte ?? null;
  const uebernehmen = () => {
    const a = antwort(), s = spanne(), e = ep(); if (!a || !s || e == null) return;
    p.s.uebernehmen({ ep: e, von: s.von, bis: s.bis, am: a.netz.am, text: a.text, jahr: a.fund!.jahr, quellen: a.netz.quellen.map(({ url, titel }) => ({ url, titel })) }); zu();
  };
  return (
    <Dialog titel="Preis im Internet suchen" breite={620} onAbbrechen={zu} geaendert={() => !!antwort()?.fund} knoepfe={<>
      <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
      <Show when={antwort()}><button type="button" class="knopf" disabled={laeuft() || !leistung().trim()} onClick={() => void suchen()}>Noch einmal suchen</button></Show>
      <Show when={antwort()?.fund && !hindernis()} fallback={<button type="button" class="knopf haupt" disabled={laeuft() || !leistung().trim()} onClick={() => void suchen()}>{laeuft() ? 'Sucht …' : 'Suchen'}</button>}>
        <button type="button" class="knopf haupt" disabled={ep() == null} onClick={uebernehmen}>Preis übernehmen</button></Show></>}>
      <FeldEingabe feld={LEISTUNG} ohneKi wert={leistung()} onWert={(w: Wert) => setLeistung(String(w ?? ''))} />
      <p class="still-text klein-text">Hinaus gehen nur dieser Text{land() ? ', ' : ' und '}{p.s.menge ? `die Menge (${mengeText(p.s.menge)} ${p.s.einheit})` : `die Einheit (${p.s.einheit})`}{land() ? ` und das Bundesland (${land()})` : ''}. Bitte ohne Namen und Anschriften.</p>
      <Show when={!antwort() && p.s.bisher}>{(b) => <NetzpreisHerkunft preis={b()} />}</Show>
      <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
      <Show when={antwort()}>{(a) => <>
        <p style={{ 'white-space': 'pre-wrap' }}>{a().text}</p>
        <Netzquellen netz={a().netz} />
        <Show when={a().fund} fallback={<p class="kos-hinweis">Einen belastbaren Preis nennt die Antwort nicht.</p>}>{(f) => <Show when={!hindernis()} fallback={<p class="kos-hinweis">{hindernis()}</p>}>
          <Chipwahl titel="Die Preise der Quellen sind" wert={netto()} optionen={[[true, 'netto'], [false, 'brutto']]} onWert={(w) => { setNetto(w); setEigen(null); }} />
          <Show when={f().netto == null}><p class="still-text klein-text">Die Quellen sagen es nicht. Bitte wählen, sonst stimmt der Preis um die Umsatzsteuer nicht.</p></Show>
          <Show when={f().einbau == null}><p class="still-text klein-text">Ob der Einbau dabei ist, sagen die Quellen nicht.</p></Show>
          <Show when={spanne()}>{(s) => <><p>Spanne netto: <b>{spanneText(s())}</b> je {p.s.einheit}</p>
            <FeldEingabe feld={EP} wert={ep()} onWert={(w: Wert) => setEigen(typeof w === 'number' ? w : null)} />
            <p class="still-text klein-text">Vorgeschlagen ist die Mitte der Spanne.</p></>}</Show>
        </Show>}</Show>
      </>}</Show>
    </Dialog>
  );
}
/** Steht einmal in der App. */
export function PreisFenster() { return <Show when={suche()} keyed>{(s) => <Fenster s={s} />}</Show>; }

/** Woher ein übernommener Preis kommt: Tag, Spanne, Fundstellen. */
export function NetzpreisHerkunft(p: { preis: Netzpreis }): JSX.Element {
  return <div class="netzquellen klein-text"><span class="still-text">Preis aus dem Internet, {datumText(p.preis.am)}: Spanne netto {spanneText(p.preis)}</span>
    <ul><For each={p.preis.quellen.filter((q) => /^https?:\/\//.test(q.url))}>{(q) => <li><a href={q.url} target="_blank" rel="noopener noreferrer">{q.titel || q.url}</a></li>}</For></ul></div>;
}
