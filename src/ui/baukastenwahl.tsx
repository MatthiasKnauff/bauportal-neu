// Aufbau aus dem Bauteil-Baukasten (wie bisher in den Baukosten „Aufbau wählen“): Vorlage suchen, je Schicht eine Option wählen,
// Preis je Einheit live aus den Positionen der Positionsdatenbank. OK ersetzt die Schichten des Aufbaus durch die gewählten –
// Rechnung in module/gebaeudemodell/baukasten.ts.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { alleCodes, ausVorlage, waermeBehalten, optionText, preisVon, standardWahl, teileDerWahl, vorlageLesen, type Preis, type VorlageDaten } from '../module/gebaeudemodell/baukasten';
import { mitPlan, type Vorlagenteil, type Vorlagenvorschlag } from '../module/gebaeudemodell/vorlagenwahl';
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
 *  gleichartige Schichten behalten Baustoff, λ und Dicke aus dem Wärmeschutz (Entscheidung 20.12.2026). `plan`: welche Schicht der Vorlage welcher aus dem Plan
 *  entspricht (vorlagenwahl.ts) – dann bleibt die Dicke aus dem Plan, und was die Vorlage nicht kennt, bleibt stehen. */
/** Baustoff des Katalogs nach seiner Kennung (21.12.2026: Schichten aus dem Baukasten bekommen ihn gleich). */
export const baustoffNachKennung = (k: string): string | null => lebendeMit('baustoff', 'kennung', k)[0]?.id ?? null;
export function vorlageBefehle(a: Zeile, v: Werte, d: VorlageDaten, wahl: number[], plan?: Pick<Vorlagenvorschlag, 'paare' | 'uebrig'>): Vorlage[] {
  const { aufbau, schichten } = ausVorlage(v, d, wahl, baustoffNachKennung);
  const zus = { projekt: a.werte.projekt ?? null, version: a.werte.version ?? null, aufbau: a.id };
  const alt = lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0));
  return [
    { objekt: 'aufbau', art: 'aendern', objektId: a.id, werte: { ...aufbau, ...(String(a.werte.name ?? '').trim() ? {} : { name: String(v.name ?? '') }) } },
    ...alt.map((s) => ({ objekt: 'aufbau_schicht', art: 'loeschen' as const, objektId: s.id })),
    ...(plan ? mitPlan(schichten, d, alt.map((s) => s.werte), plan) : waermeBehalten(schichten, alt.map((s) => s.werte))).map((w) => ({ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...zus, ...w } })),
  ];
}
/** Ein Aufbau aus dem Plan, der im Baukasten aus mehreren Vorlagen besteht (Rohdecke, Fußboden, Unterseite): die Schichten jeder Vorlage an ihrer Stelle im Plan. */
export function vorlagenBefehle(a: Zeile, l: { v: Werte; d: VorlageDaten; teil: Vorlagenteil }[]): Vorlage[] {
  const alt = lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)), fest = l.flatMap((x) => x.d.fest), zus = { projekt: a.werte.projekt ?? null, version: a.werte.version ?? null, aufbau: a.id };
  const estrich = l.findIndex((x) => /^(324|353)/.test(x.teil.code)), abwaerts = estrich < l.findIndex((x) => /^(322|351)/.test(x.teil.code));   // im Plan von oben nach unten oder umgekehrt
  const neu = l.flatMap(({ v, d, teil }) => { const folge = d.schichten.map((s, i) => ({ s, i })).sort((x, y) => ((x.s.o ?? 50) - (y.s.o ?? 50)) * (abwaerts ? -1 : 1));
    return mitPlan(folge.flatMap(({ s, i }) => ausVorlage(v, { fest: [], schichten: [s] }, [teil.wahl[i]!], baustoffNachKennung).schichten), d, teil.stellen.map((j) => alt[j]!.werte), teil, baustoffNachKennung('bs-luft_ruhend')); });
  return [
    { objekt: 'aufbau', art: 'aendern', objektId: a.id, werte: { ...ausVorlage(l[0]!.v, { fest: [], schichten: [] }, []).aufbau, teile: fest.length ? JSON.stringify(fest) : null, vorlage: l.map((x) => x.teil.code).join('+') } },
    ...alt.map((s) => ({ objekt: 'aufbau_schicht', art: 'loeschen' as const, objektId: s.id })),
    ...neu.map((w, i) => ({ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...zus, ...w, reihe: i + 1 } })),
  ];
}
/** Vorlage auf einen Aufbau anwenden – ein Schritt im Protokoll. */
export const vorlageUebernehmen = (a: Zeile, v: Werte, d: VorlageDaten, wahl: number[]) => ausfuehrenMehrere(vorlageBefehle(a, v, d, wahl), `Aufbau aus dem Baukasten (${String(v.code)})`);

/** Ein neuer Aufbau aus mehreren Vorlagen, die zusammen ein Bauteil sind (Dachstuhl und Deckung): ihre Schichten in der Reihenfolge des Querschnitts, jede mit ihren Positionen. */
export function aufbauAusVorlagen(zus: { projekt: Werte[string]; version: Werte[string] }, vorlagen: { v: Werte; d: VorlageDaten }[], art: string): { id: string; befehle: Vorlage[] } {
  if (vorlagen.length === 1) return aufbauAusVorlage(zus, vorlagen[0]!.v, vorlagen[0]!.d, standardWahl(vorlagen[0]!.d), art);
  const id = neueKennung(), fest = vorlagen.flatMap((x) => x.d.fest);
  const schichten = vorlagen.flatMap(({ v, d }) => { const wahl = standardWahl(d); return d.schichten.flatMap((s, i) => ausVorlage(v, { fest: [], schichten: [s] }, [wahl[i]!], baustoffNachKennung).schichten.map((w) => ({ w, o: s.o ?? 100 }))); }).sort((a, b) => a.o - b.o);
  return { id, befehle: [{ objekt: 'aufbau', art: 'anlegen', objektId: id, werte: { ...zus, ...ausVorlage(vorlagen[0]!.v, { fest: [], schichten: [] }, []).aufbau, teile: fest.length ? JSON.stringify(fest) : null, vorlage: vorlagen.map((x) => String(x.v.code ?? '')).join('+'), name: vorlagen.map((x) => String(x.v.name ?? '')).join(' · '), art } },
    ...schichten.map(({ w }, i): Vorlage => ({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: neueKennung(), werte: { ...zus, aufbau: id, ...w, reihe: i + 1 } }))] };
}

/** Der Aufbau einer Version für eine Vorlage mit dieser Wahl ihrer Optionen: der vorhandene mit denselben Schichten (die Räume teilen sich ihn) –
 *  sonst die Befehle, die ihn anlegen. Was von der üblichen Wahl abweicht, steht im Namen: Sonst hießen zwei verschiedene Böden gleich. */
export function aufbauAusVorlage(zus: { projekt: Werte[string]; version: Werte[string] }, v: Werte, d: VorlageDaten, wahl: number[], art: string): { id: string; befehle: Vorlage[] } {
  const { aufbau, schichten } = ausVorlage(v, d, wahl, baustoffNachKennung), material = schichten.map((s) => String(s.material)).join('\u0000');
  const da = lebendeMit('aufbau', 'vorlage', String(v.code ?? '')).find((a) => a.werte.version === zus.version && !a.werte.ursprung
    && lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)).map((s) => String(s.werte.material ?? '')).join('\u0000') === material);
  if (da) return { id: da.id, befehle: [] };
  const id = neueKennung(), ueblich = standardWahl(d), anders = d.schichten.flatMap((s, i) => (wahl[i] !== ueblich[i] && s.optionen[wahl[i]!] ? [optionText(s.optionen[wahl[i]!]!)] : []));
  return { id, befehle: [{ objekt: 'aufbau', art: 'anlegen', objektId: id, werte: { ...zus, ...aufbau, name: [String(v.name ?? v.code ?? ''), ...anders].join(' · '), art } },
    ...schichten.map((s): Vorlage => ({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: neueKennung(), werte: { ...zus, aufbau: id, ...s } }))] };
}

/** „123,45 € (98,00 – 150,10)“ je Einheit */
export const preisText = (p: Preis, einheit: string) => `${geld(p.mittel)} €/${einheit} (${geld(p.von)} – ${geld(p.bis)})${p.fehlt.length ? ` · ${p.fehlt.length} ${p.fehlt.length === 1 ? 'Position fehlt' : 'Positionen fehlen'} in der Positionsdatenbank` : ''}`;

/** Je Schicht einer Vorlage eine Option wählen, mit ihrem Preis und dem Preis des Ganzen je Einheit. */
export function SchichtWahl(p: { daten: VorlageDaten; wahl: number[]; einheit: string; onWahl: (wahl: number[]) => void }) {
  const positionen = createMemo(() => positionenZu(alleCodes(p.daten))), preis = () => preisVon(teileDerWahl(p.daten, p.wahl), positionen(), faktorVon);
  return <>
    <div class="bk-schichten">
      <For each={p.daten.schichten}>{(s, i) => (
        <label class="bk-schicht"><span>{s.name}</span>
          <Auswahlliste titel={s.name} wert={String(p.wahl[i()] ?? 0)}
            optionen={s.optionen.map((o, j) => {
              const pr = o.teile.length ? preisVon(o.teile, positionen(), faktorVon) : null;
              return { wert: String(j), titel: `${optionText(o)}${pr ? ` · ${geld(pr.mittel)} €` : ''}` };
            })}
            onWert={(w) => p.onWahl(p.wahl.map((x, k) => (k === i() ? Number(w) : x)))} />
        </label>)}</For>
    </div>
    <Show when={preis()}>{(pr) => <p class="bk-preis">Preis je {p.einheit}: {preisText(pr(), p.einheit)}</p>}</Show>
  </>;
}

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
        <SchichtWahl daten={daten()!} wahl={wahl()} einheit={String(v().einheit ?? '')} onWahl={setWahl} />
        <p class="still-text">Menge: {String(v().bezug ?? '')}. OK ersetzt die Schichten dieses Aufbaus durch die gewählten; Dicke und λ für den U-Wert lassen sich danach je Schicht eintragen.</p>
      </>}</Show>
    </Dialog>
  );
}
