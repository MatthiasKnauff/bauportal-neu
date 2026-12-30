// Abzüge des Auftrags (wie im bisherigen Bauportal Reiter „Abzüge“, Wunsch 09.12.2026 „deutlich flexibler“): die Vorgabe für alle
// Rechnungen dieses Auftrags – feste Bausteine an/aus (Nachlass, Sicherheitseinbehalt, bisherige Zahlungen, Vertragsstrafe,
// Bauabzugsteuer, Skonto) und eigene Zeilen netto (Umlagen wie Bauwasser, Baustrom) oder brutto (Gegenforderung, Aufrechnung),
// in % oder €, in ihrer Reihenfolge (Drag & Drop, auch über die Umsatzsteuer hinweg). Gerechnet wird in module/ava/rechnung.ts (leiter); je Rechnung lässt sich
// jede Zeile in der Karte der Rechnung noch an- und ausschalten.
import { kommaText } from '../kern/werttext';
import { For, Show, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { FESTE_ABZUEGE, UMLAGEN, leiterAus, type AbzugsLeiter, type EigenerAbzug } from '../module/ava/rechnung';
import { Reihenliste } from './baukasten/reihenliste';
import { Schalter } from './baukasten/feld';
import { ausfuehren } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { zahlLesen } from '../kern/modell';

const zahlText = (n: number) => kommaText(n);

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
    const v = zahlLesen(feld.value.replace('%', '').replace('€', '')) ?? 0;
    if (!Number.isFinite(v) || v < 0) { hinweis('Bitte eine Zahl eintragen, z. B. 0,5 (Prozent) oder 250 (Euro).', { art: 'fehler' }); feld.value = zahlText(z.wert); return; }
    aendere(z.id, { wert: v }, `${z.name}: Wert`);
  };
  // eine Liste über die Umsatzsteuer hinweg (wie bisher, 15.12.2026): was unter „Abzüge brutto“ abgelegt wird, ist brutto
  const KOPF_N = '§netto', KOPF_B = '§brutto';
  const ids = () => [KOPF_N, ...l().eigen.filter((z) => z.seite === 'netto').map((z) => z.id), KOPF_B, ...l().eigen.filter((z) => z.seite === 'brutto').map((z) => z.id)];
  const umstellen = (neu: string[]) => {
    const b = neu.indexOf(KOPF_B); let wechsel = '';
    const eigen = neu.filter((id) => !id.startsWith('§')).map((id) => { const z = l().eigen.find((x) => x.id === id)!, seite = neu.indexOf(id) > b ? 'brutto' as const : 'netto' as const;
      if (seite !== z.seite) wechsel = `${z.name}: ${seite === 'netto' ? 'vor' : 'nach'} der Umsatzsteuer`; return { ...z, seite }; });
    speichern({ ...l(), eigen }, wechsel || 'Reihenfolge der Abzüge');
  };
  const Kopf = (q: { seite: 'netto' | 'brutto' }) => (<div class="abz-kopf">
    <h4>Abzüge {q.seite}</h4>
    <p class="still-text klein-text">{q.seite === 'netto' ? 'Umlagen in % vom Leistungsstand nach Nachlass, in € einmal im Hauptauftrag.' : 'Gegenforderungen, Aufrechnung … in % vom Zahlbetrag, in € nur in der Schlussrechnung – ohne Umsatzsteuer.'}</p>
    <Show when={!l().eigen.some((z) => z.seite === q.seite)}><p class="still-text klein-text">Noch keine eigenen Abzüge {q.seite} – hierher ziehen oder unten anlegen.</p></Show>
  </div>);
  return (
    <div class="abz-editor">
      <p class="still-text klein-text">Gilt für alle Rechnungen dieses Auftrags. In der Karte einer Rechnung lässt sich jede Zeile nur für diese Rechnung an- und ausschalten.</p>
      <Reihenliste ids={ids()} label="Abzüge (Reihenfolge, über die Umsatzsteuer hinweg)" gesperrt={!darfS()} klasse="abz-liste" fest={(id) => id.startsWith('§')}
        zeilenKlassen={(id) => ({ aus: !id.startsWith('§') && !l().eigen.find((z) => z.id === id)?.an })} onReihe={umstellen}
        zeile={(id) => { if (id === KOPF_N) return <Kopf seite="netto" />; if (id === KOPF_B) return <Kopf seite="brutto" />;
          const z = () => l().eigen.find((x) => x.id === id)!;
          return <div class="abz-zeile">
            <Schalter titel="" wert={z().an} gesperrt={!darfS()} onWert={(an) => aendere(id, { an }, `${z().name} ${an ? 'an' : 'aus'}`)} />
            <input class="abz-name" value={z().name} disabled={!darfS()} aria-label="Bezeichnung" onChange={(e) => aendere(id, { name: e.currentTarget.value.trim() || 'Abzug' }, 'Bezeichnung')} />
            <input class="abz-wert" inputmode="decimal" value={zahlText(z().wert)} disabled={!darfS()} aria-label="Wert" onChange={(e) => wertSetzen(z(), e.currentTarget)} />
            <span class="abz-typ" role="group" aria-label="Prozent oder Euro">
              <For each={[['pct', '%'], ['eur', '€']] as const}>{([t, txt]) => <button type="button" classList={{ an: z().typ === t }} aria-pressed={z().typ === t} disabled={!darfS()} onClick={() => aendere(id, { typ: t }, `${z().name}: ${txt}`)}>{txt}</button>}</For>
            </span>
            <button type="button" class="knopf klein still" aria-label="Abzug entfernen" disabled={!darfS()} onClick={() => speichern({ ...l(), eigen: l().eigen.filter((x) => x.id !== id) }, `Abzug „${z().name}“ entfernen`)}>✕</button>
          </div>; }} />
      <Show when={darfS()}><div class="abz-knoepfe"><For each={UMLAGEN.filter((u) => !l().eigen.some((z) => z.name === u))}>{(u) => <button type="button" class="knopf klein" onClick={() => neu(u, 'netto')}>+ {u}</button>}</For>
        <button type="button" class="knopf klein" onClick={() => neu('Abzug', 'netto')}>+ eigener Abzug netto</button>
        <button type="button" class="knopf klein" onClick={() => neu('Gegenforderung', 'brutto')}>+ eigener Abzug brutto</button></div></Show>
      <h4>Feste Abzüge</h4>
      <div class="abz-fest"><For each={Object.entries(FESTE_ABZUEGE)}>{([k, t]) => <Schalter titel={t} wert={festAn(k)} gesperrt={!darfS()} onWert={(an) => festSetzen(k, an)} />}</For></div>
    </div>
  );
}
