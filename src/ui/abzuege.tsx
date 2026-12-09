// Abzüge des Auftrags (wie im bisherigen Bauportal Reiter „Abzüge“, Wunsch 09.12.2026 „deutlich flexibler“): die Vorgabe für alle
// Rechnungen dieses Auftrags – feste Bausteine an/aus (Nachlass, Sicherheitseinbehalt, bisherige Zahlungen, Vertragsstrafe,
// Bauabzugsteuer, Skonto) und eigene Zeilen netto (Umlagen wie Bauwasser, Baustrom) oder brutto (Gegenforderung, Aufrechnung),
// in % oder €, in ihrer Reihenfolge (Drag & Drop). Gerechnet wird in module/ava/rechnung.ts (leiter); je Rechnung lässt sich
// jede Zeile in der Karte der Rechnung noch an- und ausschalten.
import { For, Show, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { FESTE_ABZUEGE, UMLAGEN, leiterAus, type AbzugsLeiter, type EigenerAbzug } from '../module/ava/rechnung';
import { Reihenliste } from './baukasten/reihenliste';
import { Schalter } from './baukasten/feld';
import { ausfuehren } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const zahlText = (n: number) => String(n).replace('.', ',');

export function AbzugsEditor(p: { lv: Zeile }): JSX.Element {
  const l = (): AbzugsLeiter => leiterAus(p.lv.werte.abzuege);
  const darfS = () => darf('lv', 'schreiben');
  const speichern = (n: AbzugsLeiter, titel: string) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: p.lv.id, werte: { abzuege: JSON.stringify(n) } }, titel);
  const aendere = (id: string, w: Partial<EigenerAbzug>, titel: string) => speichern({ ...l(), eigen: l().eigen.map((z) => (z.id === id ? { ...z, ...w } : z)) }, titel);
  const neu = (name: string, seite: 'netto' | 'brutto') => speichern({ ...l(), eigen: [...l().eigen, { id: neueKennung(), name, seite, typ: 'pct', wert: 0, an: true }] }, `Abzug „${name}“`);
  const festAn = (k: string) => (k === 'bauabzug' ? p.lv.werte.bauabzug === true : !l().aus.includes(k));
  const festSetzen = (k: string, an: boolean) => {
    if (k === 'bauabzug') { ausfuehren({ objekt: 'lv', art: 'aendern', objektId: p.lv.id, werte: { bauabzug: an } }, `Bauabzugsteuer ${an ? 'an' : 'aus'}`); return; }
    speichern({ ...l(), aus: an ? l().aus.filter((x) => x !== k) : [...l().aus, k] }, `${FESTE_ABZUEGE[k]} ${an ? 'an' : 'aus'}`);
  };
  const wertSetzen = (z: EigenerAbzug, feld: HTMLInputElement) => {
    const t = feld.value.trim().replace('%', '').replace('€', '').replace(/\./g, '').replace(',', '.'), v = t ? Number(t) : 0;
    if (!Number.isFinite(v) || v < 0) { hinweis('Bitte eine Zahl eintragen, z. B. 0,5 (Prozent) oder 250 (Euro).', { art: 'fehler' }); feld.value = zahlText(z.wert); return; }
    aendere(z.id, { wert: v }, `${z.name}: Wert`);
  };
  const reihe = (seite: 'netto' | 'brutto') => l().eigen.filter((z) => z.seite === seite);
  const Zeilen = (q: { seite: 'netto' | 'brutto' }) => (
    <Show when={reihe(q.seite).length} fallback={<p class="still-text klein-text">Noch keine eigenen Abzüge {q.seite}.</p>}>
      <Reihenliste ids={reihe(q.seite).map((z) => z.id)} label={`Abzüge ${q.seite} (Reihenfolge)`} gesperrt={!darfS()} klasse="abz-liste"
        zeilenKlassen={(id) => ({ aus: !l().eigen.find((z) => z.id === id)?.an })}
        onReihe={(ids) => { const andere = l().eigen.filter((z) => z.seite !== q.seite); speichern({ ...l(), eigen: [...(q.seite === 'netto' ? [] : andere), ...ids.map((id) => l().eigen.find((z) => z.id === id)!), ...(q.seite === 'netto' ? andere : [])] }, 'Reihenfolge der Abzüge'); }}
        zeile={(id) => { const z = () => l().eigen.find((x) => x.id === id)!;
          return <div class="abz-zeile">
            <Schalter titel="" wert={z().an} gesperrt={!darfS()} onWert={(an) => aendere(id, { an }, `${z().name} ${an ? 'an' : 'aus'}`)} />
            <input class="abz-name" value={z().name} disabled={!darfS()} aria-label="Bezeichnung" onChange={(e) => aendere(id, { name: e.currentTarget.value.trim() || 'Abzug' }, 'Bezeichnung')} />
            <input class="abz-wert" inputmode="decimal" value={zahlText(z().wert)} disabled={!darfS()} aria-label="Wert" onChange={(e) => wertSetzen(z(), e.currentTarget)} />
            <span class="abz-typ" role="group" aria-label="Prozent oder Euro">
              <For each={[['pct', '%'], ['eur', '€']] as const}>{([t, txt]) => <button type="button" classList={{ an: z().typ === t }} aria-pressed={z().typ === t} disabled={!darfS()} onClick={() => aendere(id, { typ: t }, `${z().name}: ${txt}`)}>{txt}</button>}</For>
            </span>
            <button type="button" class="knopf klein still" title={q.seite === 'netto' ? 'auf die Bruttoseite' : 'auf die Nettoseite'} disabled={!darfS()} onClick={() => aendere(id, { seite: q.seite === 'netto' ? 'brutto' : 'netto' }, `${z().name} ${q.seite === 'netto' ? 'brutto' : 'netto'}`)}>{q.seite === 'netto' ? '→ brutto' : '→ netto'}</button>
            <button type="button" class="knopf klein still" aria-label="Abzug entfernen" disabled={!darfS()} onClick={() => speichern({ ...l(), eigen: l().eigen.filter((x) => x.id !== id) }, `Abzug „${z().name}“ entfernen`)}>✕</button>
          </div>; }} />
    </Show>);
  return (
    <div class="abz-editor">
      <p class="still-text klein-text">Gilt für alle Rechnungen dieses Auftrags. In der Karte einer Rechnung lässt sich jede Zeile nur für diese Rechnung an- und ausschalten.</p>
      <h4>Abzüge netto</h4>
      <p class="still-text klein-text">Umlagen in % vom Leistungsstand nach Nachlass, in € einmal im Hauptauftrag.</p>
      <Zeilen seite="netto" />
      <Show when={darfS()}><div class="abz-knoepfe"><For each={UMLAGEN.filter((u) => !l().eigen.some((z) => z.name === u))}>{(u) => <button type="button" class="knopf klein" onClick={() => neu(u, 'netto')}>+ {u}</button>}</For>
        <button type="button" class="knopf klein" onClick={() => neu('Abzug', 'netto')}>+ eigener Abzug netto</button></div></Show>
      <h4>Abzüge brutto</h4>
      <p class="still-text klein-text">Gegenforderungen, Aufrechnung … in % vom Zahlbetrag, in € nur in der Schlussrechnung – ohne Umsatzsteuer.</p>
      <Zeilen seite="brutto" />
      <Show when={darfS()}><div class="abz-knoepfe"><button type="button" class="knopf klein" onClick={() => neu('Gegenforderung', 'brutto')}>+ eigener Abzug brutto</button></div></Show>
      <h4>Feste Abzüge</h4>
      <div class="abz-fest"><For each={Object.entries(FESTE_ABZUEGE)}>{([k, t]) => <Schalter titel={t} wert={festAn(k)} gesperrt={!darfS()} onWert={(an) => festSetzen(k, an)} />}</For></div>
    </div>
  );
}
