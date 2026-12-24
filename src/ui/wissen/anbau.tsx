// Assistent – der Anbau an ein Haus im Bestand (Prüfstein von Matthias, 24.12.2026: „Kernsanierung eines Einfamilienhauses mit Anbau“): Räume, Geschosse und
// Dach genügen. Er ist ein Gebäudeteil des Hauses; was an ihm noch nicht entschieden ist, kommt wie beim Neubau als Entscheidung mit ihren Folgen. Rechnung:
// module/gebaeudewissen/anbau.ts und neubau.ts; Bauteile und Leistungen schreibt der Generator am Server.
import { For, Index, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import type { Wert } from '../../kern/modell';
import { euro0 } from '../../kern/werttext';
import { anbauLesen, istAnbauElement } from '../../module/gebaeudewissen/anbau';
import { FEHLT_AM_ANBAU, programmFlaeche, programmLesen, schichtenEigenschaft, type Programmzeile } from '../../module/gebaeudewissen/neubau';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { Dialog } from '../baukasten/dialog';
import { Wahl } from '../fensterbau';
import { eingabeFuerZustand } from '../gebaeudeeingabe';
import { ausfuehren, ausfuehrenMehrere, rueckgaengig, sicht } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { gerundet } from './fragen';
import { Teiltafel } from './neubau';
import { Huelltafel } from './huelle';
import type { WissenRechnung } from './rechnung';

const zahl = (n: number, stellen = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: stellen });
const lies = (t: string): number => { const n = Number(t.replace(/\./g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) && n > 0 ? n : 0; };
const kosten = (e: Durchstich | null, id: string) => (e?.bauteile ?? []).filter((b) => istAnbauElement(b.element) && anbauLesen(b.element).teil === id).reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0);

/** Schritt 3: die Anbauten, und einer mehr. */
export function Anbauten({ w }: { w: WissenRechnung }) {
  const [offen, setOffen] = createSignal<Zeile | 'neu' | null>(null), schreiben = () => darf('gebaeudeteil', 'schreiben');
  const entfernen = (id: string, name: string) => { ausfuehren({ objekt: 'gebaeudeteil', art: 'loeschen', objektId: id }, `Anbau „${name}“ entfernen`); hinweis(`„${name}“ ist entfernt.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  return <section class="gw-kasten" aria-label="Anbau"><h4>Kommt etwas dazu? <span class="still-text klein-text">ein Anbau an dieses Haus</span></h4>
    <For each={w.anbauten()}>{(t) => <p class="gw-zeile"><b>{t.name}</b>: {programmLesen(t.werte.programm).map((z) => `${z.was} ${zahl(z.anzahl * z.flaeche)} m²`).join(' · ')}, {t.werte.dach_oben === 'kalt' ? 'geneigtes Dach' : 'Flachdach'} – rund {euro0(gerundet(kosten(w.d(), t.id)))}
      <Show when={schreiben()}>{' '}<button type="button" class="verweis-knopf klein-text" onClick={() => setOffen(sicht.gebaeudeteil![t.id]!)}>ändern</button> · <button type="button" class="verweis-knopf klein-text" onClick={() => entfernen(t.id, t.name)}>entfernen</button></Show></p>}</For>
    <Show when={schreiben()} fallback={<Show when={!w.anbauten().length}><p class="still-text">Kein Anbau geplant.</p></Show>}><button type="button" class="knopf klein" onClick={() => setOffen('neu')}>＋ Anbau …</button></Show>
    <Show when={offen()} keyed>{(z) => <AnbauFenster w={w} da={z === 'neu' ? null : z} onZu={() => setOffen(null)} />}</Show></section>;
}

const DAECHER: [string, string][] = [['nichts', 'Flachdach'], ['kalt', 'geneigtes Dach, unbeheizter Dachraum']];
function AnbauFenster({ w, da, onZu }: { w: WissenRechnung; da: Zeile | null; onZu: () => void }) {
  const g = w.gebaeude()!, vor = programmLesen(da?.werte.programm);
  const [name, setName] = createSignal(String(da?.werte.name ?? '') || (w.anbauten().length ? `Anbau ${w.anbauten().length + 1}` : 'Anbau')), [geschosse, setGeschosse] = createSignal(String(Number(da?.werte.geschosszahl) || 1)), [dach, setDach] = createSignal(String(da?.werte.dach_oben ?? '') || 'nichts');
  const [zeilen, setZeilen] = createSignal<{ was: string; flaeche: string }[]>(vor.length ? vor.map((z) => ({ was: z.was, flaeche: zahl(z.anzahl * z.flaeche) })) : [{ was: 'Wohnzimmer', flaeche: '' }]);
  const programm = (): Programmzeile[] => zeilen().map((z) => ({ was: z.was.trim() || 'Raum', zimmer: 0, anzahl: 1, flaeche: lies(z.flaeche) })).filter((z) => z.flaeche > 0);
  const setze = (i: number, x: Partial<{ was: string; flaeche: string }>) => setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...x } : z)));
  const ok = () => {
    if (!programm().length || !lies(geschosse())) { hinweis('Bitte mindestens einen Raum mit seiner Fläche und die Zahl der Geschosse nennen.', { art: 'fehler' }); return; }
    const werte: Record<string, Wert> = { name: name().trim() || 'Anbau', geschosszahl: Math.round(lies(geschosse())), dach_oben: dach(), dachform: dach() === 'nichts' ? 'flach' : 'sattel', keller: 'ohne', programm: JSON.stringify(programm()), wohnflaeche: programmFlaeche(programm()) };
    if (da) { const neu = Object.fromEntries(Object.entries(werte).filter(([k, x]) => (da.werte[k] ?? null) !== x)); if (Object.keys(neu).length) ausfuehren({ objekt: 'gebaeudeteil', art: 'aendern', objektId: da.id, werte: neu }, 'Anbau ändern'); }
    else { const b = w.belegFuer({ stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung' });
      eingabeFuerZustand('ziel', () => ausfuehrenMehrere([...b.befehle, { objekt: 'gebaeudeteil', art: 'anlegen', objektId: neueKennung(), werte: { projekt: g.werte.projekt ?? null, version: w.version(), gebaeude: g.id, lage: 'anbau', ...werte } }], 'Anbau anlegen'), b.id); }
    onZu();
  };
  return <Dialog titel={da ? 'Anbau ändern' : 'Anbau an dieses Haus'} breit onAbbrechen={onZu} geaendert={() => programm().length > 0 && JSON.stringify(programm()) !== JSON.stringify(vor)}
    knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <div class="as-felder"><label class="feld as-feld"><span>Bezeichnung</span><input type="text" style={{ width: '190px' }} value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label class="feld as-feld"><span>Geschosse</span><input type="text" inputmode="numeric" style={{ width: '90px' }} value={geschosse()} onInput={(e) => setGeschosse(e.currentTarget.value)} /><small>ohne Keller</small></label></div>
    <Wahl titel="Dach" werte={DAECHER} wert={dach()} onWert={setDach} />
    <h4 class="as-zwischen">Räume <span class="still-text klein-text">„Bad“ und „Küche“ bekommen ihre Anschlüsse</span></h4>
    <table class="tabelle nr-tabelle as-programm"><thead><tr><th scope="col"><span>Raum</span></th><th scope="col" class="zahl"><span>m²</span></th><th scope="col"><span class="nur-vorlesen">Zeile entfernen</span></th></tr></thead>
      <tbody><Index each={zeilen()}>{(z, i) => <tr><td><input type="text" aria-label={`Raum, Zeile ${i + 1}`} value={z().was} onChange={(e) => setze(i, { was: e.currentTarget.value })} /></td><td class="zahl"><input type="text" inputmode="decimal" aria-label={`m², Zeile ${i + 1}`} value={z().flaeche} onChange={(e) => setze(i, { flaeche: e.currentTarget.value })} /></td>
        <td><Show when={zeilen().length > 1}><button type="button" class="knopf klein" aria-label={`Zeile ${i + 1} entfernen`} onClick={() => setZeilen((l) => l.filter((_, j) => j !== i))}>–</button></Show></td></tr>}</Index></tbody>
      <tfoot><tr><td>Zusammen</td><td class="zahl"><b>{zahl(programmFlaeche(programm()))}</b></td><td /></tr></tfoot></table>
    <button type="button" class="knopf klein" onClick={() => setZeilen((l) => [...l, { was: '', flaeche: '' }])}>+ Raum</button>
    <p class="still-text klein-text">Der Anbau steht mit seiner Längsseite am Haus: Dort hat er keine Außenwand, dafür je Geschoss eine Öffnung zum Haus. Haustür, Wärmeerzeuger, Hausanschluss und Zählerschrank hat das Haus schon. Bauweise, Fenster und Fußboden entscheidest du in Schritt 4 – bis dahin rechnet das Bauportal mit allen üblichen Wegen.</p>
  </Dialog>;
}

/** Schritt 2 und Ergebnis: was am Anbau gebaut wird, nach Bereichen – je Anbau eine Tafel. */
export function AnbauTafel({ w, e, fehlt }: { w: WissenRechnung; e: () => Durchstich; fehlt?: boolean }) {
  return <For each={w.anbauten().map((t) => t.id)}>{(id) => { const t = createMemo(() => w.anbauten().find((x) => x.id === id)), teile = createMemo(() => e().bauteile.filter((b) => istAnbauElement(b.element) && anbauLesen(b.element).teil === id));
    return <Show when={t() && teile().length}><section class="gw-kasten"><h4>{t()!.name} <span class="still-text klein-text">rund {euro0(gerundet(kosten(e(), id)))} netto</span></h4>
      <p class="still-text klein-text">Grau ist noch nicht entschieden: Gezeigt wird der erste übliche Weg, gerechnet mit allen. Die Größe folgt aus den Räumen nach eigenen Richtwerten (Stufe D), als Rechteck mit der Längsseite am Haus.</p>
      <Teiltafel w={w} teile={teile} sagen={{ eigenschaft: schichtenEigenschaft, an: { art: 'gebaeudeteil', id }, gesagt: (v) => t()!.zeilen.some((z) => z.werte.eigenschaft === schichtenEigenschaft(v)), text: `Die Wahl gilt für „${t()!.name}“.` }} />
      <Show when={fehlt}><Huelltafel e={e} an={id} /><p class="still-text klein-text">Nicht enthalten: {FEHLT_AM_ANBAU.join(', ')}.</p></Show></section></Show>; }}</For>;
}
