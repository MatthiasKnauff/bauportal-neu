// Aufbau aus dem Bauteil-Baukasten (wie bisher in den Baukosten „Aufbau wählen“): Vorlage suchen, je Schicht eine Option wählen,
// Preis je Einheit live aus den Positionen der Positionsdatenbank. OK ersetzt die Schichten des Aufbaus durch die gewählten –
// Rechnung in module/gebaeudemodell/baukasten.ts.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { alleCodes, ausVorlage, waermeBehalten, optionText, preisVon, standardWahl, teileDerWahl, vorlageLesen, type Preis, type VorlageDaten } from '../module/gebaeudemodell/baukasten';
import { kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { positionenZu } from './positionen';
import { faktorVon } from './umrechnung';
import { ausfuehrenMehrere, lebendeMit } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { geld } from '../kern/werttext';

/** Die Befehle, die eine Vorlage des Baukastens auf einen Aufbau anwenden: Aufbau ändern, alte Schichten weg, neue aus der Wahl –
 *  gleichartige Schichten behalten Baustoff, λ und Dicke aus dem Wärmeschutz (Entscheidung 20.12.2026). */
/** Baustoff des Katalogs nach seiner Kennung (21.12.2026: Schichten aus dem Baukasten bekommen ihn gleich). */
export const baustoffNachKennung = (k: string): string | null => lebendeMit('baustoff', 'kennung', k)[0]?.id ?? null;
export function vorlageBefehle(a: Zeile, v: Werte, d: VorlageDaten, wahl: number[]): Vorlage[] {
  const { aufbau, schichten } = ausVorlage(v, d, wahl, baustoffNachKennung);
  const zus = { projekt: a.werte.projekt ?? null, version: a.werte.version ?? null, aufbau: a.id };
  const alt = lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0));
  return [
    { objekt: 'aufbau', art: 'aendern', objektId: a.id, werte: { ...aufbau, ...(String(a.werte.name ?? '').trim() ? {} : { name: String(v.name ?? '') }) } },
    ...alt.map((s) => ({ objekt: 'aufbau_schicht', art: 'loeschen' as const, objektId: s.id })),
    ...waermeBehalten(schichten, alt.map((s) => s.werte)).map((w) => ({ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...zus, ...w } })),
  ];
}
/** Vorlage auf einen Aufbau anwenden – ein Schritt im Protokoll. */
export const vorlageUebernehmen = (a: Zeile, v: Werte, d: VorlageDaten, wahl: number[]) => ausfuehrenMehrere(vorlageBefehle(a, v, d, wahl), `Aufbau aus dem Baukasten (${String(v.code)})`);

/** „123,45 € (98,00 – 150,10)“ je Einheit */
export const preisText = (p: Preis, einheit: string) => `${geld(p.mittel)} €/${einheit} (${geld(p.von)} – ${geld(p.bis)})${p.fehlt.length ? ` · ${p.fehlt.length} ${p.fehlt.length === 1 ? 'Position fehlt' : 'Positionen fehlen'} in der Positionsdatenbank` : ''}`;

export function BaukastenWahl(p: { aufbau: Zeile; onZu: () => void }) {
  const kg = kostengruppeNummer(p.aufbau.werte.art, '', '');
  const [suche, setSuche] = createSignal(kg ? kg.slice(0, 2) : '');
  const [treffer, setTreffer] = createSignal<{ id: string; werte: Werte }[]>([]);
  const [gesamt, setGesamt] = createSignal<number | null>(null);
  const [vorlage, setVorlage] = createSignal<Werte | null>(null);
  const [wahl, setWahl] = createSignal<number[]>([]);
  let nr = 0, warte: ReturnType<typeof setTimeout> | undefined;
  const suchen = async (text: string) => {
    const n = ++nr;
    try {
      const r = await fetch(`/api/nachschlagen/bauteilvorlage?${new URLSearchParams({ suche: text, anzahl: '100' })}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { gesamt: number; zeilen: { id: string; werte: Werte }[] };
      if (n === nr) { setTreffer(d.zeilen); setGesamt(d.gesamt); }
    } catch { hinweis('Der Baukasten ließ sich nicht durchsuchen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  void suchen(suche());
  const tippen = (t: string) => { setSuche(t); clearTimeout(warte); warte = setTimeout(() => void suchen(t), 200); };
  const daten = createMemo(() => (vorlage() ? vorlageLesen(vorlage()!.aufbau) : null));
  const waehlen = (w: Werte) => { setVorlage(w); setWahl(standardWahl(vorlageLesen(w.aufbau))); };
  const positionen = createMemo(() => (daten() ? positionenZu(alleCodes(daten()!)) : {}));
  const einheit = () => String(vorlage()?.einheit ?? '');
  const preis = () => (daten() ? preisVon(teileDerWahl(daten()!, wahl()), positionen(), faktorVon) : null);

  const uebernehmen = () => {
    const v = vorlage(), d = daten();
    if (!v || !d) return;
    vorlageUebernehmen(p.aufbau, v, d, wahl());
    p.onZu();
  };

  return (
    <Dialog titel="Aufbau aus dem Baukasten" breit onAbbrechen={p.onZu} geaendert={() => !!vorlage()}
      knoepfe={<>
        <button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!vorlage()} onClick={uebernehmen}>OK</button>
      </>}>
      <Show when={vorlage()} fallback={<>
        <input class="bk-suche" type="search" placeholder="Vorlage suchen (Nummer, z. B. 331, oder Text)" aria-label="Vorlage suchen" value={suche()} onInput={(e) => tippen(e.currentTarget.value)} />
        <p class="still-text">{gesamt() === null ? 'lädt …' : gesamt() === 0 ? 'Keine Vorlage gefunden – der Baukasten kommt über Verwaltung → Updates.' : `${gesamt()!.toLocaleString('de-DE')} Vorlagen`}</p>
        <ul class="bk-liste">
          <For each={treffer()}>{(t) => (
            <li><button type="button" class="bk-vorlage" onClick={() => waehlen(t.werte)}>
              <span class="bk-nr">{String(t.werte.code)}</span><span>{String(t.werte.name)}</span><span class="still-text">{String(t.werte.einheit)}</span>
            </button></li>)}</For>
        </ul>
      </>}>{(v) => <>
        <p><b>{String(v().code)} {String(v().name)}</b> <button type="button" class="knopf klein" onClick={() => setVorlage(null)}>andere Vorlage …</button></p>
        <p class="still-text">{String(v().lang ?? '')}</p>
        <div class="bk-schichten">
          <For each={daten()!.schichten}>{(s, i) => (
            <label class="bk-schicht"><span>{s.name}</span>
              <Auswahlliste titel={s.name} wert={String(wahl()[i()] ?? 0)}
                optionen={s.optionen.map((o, j) => {
                  const pr = o.teile.length ? preisVon(o.teile, positionen(), faktorVon) : null;
                  return { wert: String(j), titel: `${optionText(o)}${pr ? ` · ${geld(pr.mittel)} €` : ''}` };
                })}
                onWert={(w) => setWahl(wahl().map((x, k) => (k === i() ? Number(w) : x)))} />
            </label>)}</For>
        </div>
        <Show when={preis()}>{(pr) => <p class="bk-preis">Preis je {einheit()}: {preisText(pr(), einheit())}</p>}</Show>
        <p class="still-text">Menge: {String(v().bezug ?? '')}. OK ersetzt die Schichten dieses Aufbaus durch die gewählten; Dicke und λ für den U-Wert lassen sich danach je Schicht eintragen.</p>
      </>}</Show>
    </Dialog>
  );
}
