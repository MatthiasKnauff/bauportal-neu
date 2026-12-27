// Assistent, KI-Schicht: eine Unterlage zum Haus lesen (Plan-Dokument, Phase 6; Entscheidung 27 vom 22.12.2026: Ein Vorschlag der KI gilt erst, wenn ein Mensch
// ihn bestätigt hat). Die KI nennt, was darin über das Haus steht, je Angabe mit der Stelle; was es so nicht gibt, fällt vorher heraus (unterlagen.ts). Nichts ist
// vorgewählt. Bestätigtes wird eine Aussage für den Bestand heute mit einem Beleg je Unterlage (Stufe B) – neben dem, was sonst gesagt ist.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage } from '../../kern/befehl';
import { pruefsumme } from '../../kern/pruefsumme';
import { EINHEIT, NAME, wertText } from '../../module/gebaeudewissen/namen';
import { FOLGT, UNTERLAGE, gesuchteAngaben, inTeilen, unterlageFrage, unterlagePruefen, type Gefunden } from '../../module/gebaeudewissen/unterlagen';
import { dateiWaehlen } from '../baukasten/dateiwahl';
import { Dialog } from '../baukasten/dialog';
import { kiAn, kiFragenJson } from '../baukasten/ki';
import { DOKUMENTE, ocrText, vorschlagAus } from '../dateilesen';
import { ausfuehrenMehrere } from '../unterbau/abgleich';
import { neueKennung } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import type { WissenRechnung } from './rechnung';

/** So viel Text geht auf einmal an die KI (mit den gesuchten Angaben bleibt es unter der Grenze des KI-Ausgangs) – und so viele Teile höchstens. */
const TEIL = 14000, TEILE = 12;
const schluessel = (f: Gefunden) => `${f.eigenschaft}=${f.wert}`;
const name = (eig: string) => (NAME[eig] ?? eig).replace(/\?$/, '');

export function Unterlagen({ w }: { w: WissenRechnung }) {
  const projekt = () => String(w.gebaeude()?.werte.projekt ?? '');
  const [liest, setLiest] = createSignal(''), [fund, setFund] = createSignal<{ datei: string; kennung: string; gefunden: Gefunden[]; verworfen: number; ocr: string; gekuerzt: boolean } | null>(null), [an, setAn] = createSignal<ReadonlySet<string>>(new Set());
  // was schon gelesen ist: je Unterlage ihre Aussagen an diesem Gebäude
  const gelesen = createMemo(() => w.belegZeilen().filter((b) => String(b.werte.kennung ?? '').startsWith(UNTERLAGE)).flatMap((b) => { const aussagen = w.gespeichert().filter((z) => z.werte.beleg === b.id); return aussagen.length ? [{ beleg: b, aussagen }] : []; }));
  const lesen = () => dateiWaehlen(DOKUMENTE, async (f) => {
    setLiest('Die Datei wird gelesen …');
    try {
      const g = await vorschlagAus(f); if (!g) return;
      const zeilen = g.zeilen.map((z) => z.text), text = zeilen.join('\n'), alle = inTeilen(zeilen, TEIL), teile = alle.slice(0, TEILE), gesucht = gesuchteAngaben(w.bestand(), new Date().getFullYear()), angaben: unknown[] = [];
      if (!teile.length) { hinweis('In der Datei ist kein Text zu erkennen.', { art: 'fehler' }); return; }
      for (const [i, teil] of teile.entries()) {
        setLiest(teile.length > 1 ? `Die KI liest Teil ${i + 1} von ${teile.length} …` : 'Die KI liest …');
        const j = await kiFragenJson<{ angaben?: unknown }>('unterlage_lesen', unterlageFrage(gesucht, teil), { projekt: projekt() }); if (!j) return;
        if (Array.isArray(j.angaben)) angaben.push(...j.angaben);
      }
      setAn(new Set<string>()); setFund({ datei: f.name, kennung: UNTERLAGE + pruefsumme(text), ...unterlagePruefen({ angaben }, gesucht, text), ocr: ocrText(g), gekuerzt: alle.length > teile.length });
    } finally { setLiest(''); }
  });
  // zu jeder Eigenschaft höchstens ein Wert: Nennt die Unterlage zwei, entscheidet der Haken. Eine Dämmstärke nimmt „gedämmt: ja“ mit – ohne das zählt sie nicht
  const haken = (f: Gefunden, ja: boolean) => setAn((s) => { const folgt = FOLGT[f.eigenschaft], dazu = [schluessel(f), ...(folgt ? [`${folgt}=ja`] : [])], eigen = [f.eigenschaft, ...(folgt ? [folgt] : [])];
    return new Set(ja ? [...[...s].filter((k) => !eigen.includes(k.split('=')[0]!)), ...dazu] : [...s].filter((k) => k !== schluessel(f) && !(k.split('=')[0]! in FOLGT && FOLGT[k.split('=')[0]!] === f.eigenschaft))); });
  /** Was zu dieser Eigenschaft schon gesagt ist. */
  const bisher = (f: Gefunden) => { const z = w.eigene(f.eigenschaft); if (!z) return null; const b = w.belege().get(String(z.werte.beleg ?? '')), wert = z.werte.zahl != null ? Number(z.werte.zahl) : String(z.werte.wort ?? '');
    return `Bisher gesagt: ${wertText(f.eigenschaft, wert)} (${b?.stufe ?? 'D'}, ${b?.quelle ?? ''})${wert !== f.wert && b?.stufe === 'A' ? ' – das bleibt gültig, der Beleg ist stärker' : ''}`; };
  const uebernehmen = () => {
    const x = fund(), g = w.gebaeude(); if (!x || !g) return;
    const wahl = x.gefunden.filter((f) => an().has(schluessel(f))), da = w.belegZeilen().find((b) => b.werte.kennung === x.kennung), beleg = da?.id ?? neueKennung();
    const stellen = new Map(String(da?.werte.notiz ?? '').split('\n').filter(Boolean).map((z) => [z.split(':')[0]!, z])); for (const f of wahl) stellen.set(name(f.eigenschaft), `${name(f.eigenschaft)}: „${f.stelle}“`);
    const notiz = [...stellen.values()].join('\n');
    ausfuehrenMehrere([
      da ? { objekt: 'beleg', art: 'aendern', objektId: beleg, werte: { notiz } } : { objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: projekt(), kennung: x.kennung, quelle: x.datei, methode: 'plan', stufe: 'B', von_ki: true, notiz } },
      ...wahl.map((f): Vorlage => { const alt = w.gespeichert().find((z) => z.werte.beleg === beleg && z.werte.eigenschaft === f.eigenschaft && z.werte.zustand === 'bestand');
        const inhalt = { ...(typeof f.wert === 'number' ? { zahl: f.wert, wort: '', einheit: EINHEIT[f.eigenschaft] ?? '' } : { wort: f.wert, zahl: null, einheit: '' }), bestaetigt: true };
        return alt ? { objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: inhalt } : { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: w.version(), gebaeude: g.id, eigenschaft: f.eigenschaft, zustand: 'bestand', beleg, ...inhalt } }; }),
    ], `${wahl.length} ${wahl.length === 1 ? 'Angabe' : 'Angaben'} aus „${x.datei}“ übernehmen`);
    setFund(null);
  };
  const entfernen = (g: ReturnType<typeof gelesen>[number]) => ausfuehrenMehrere(g.aussagen.map((z) => ({ objekt: 'angabe', art: 'loeschen' as const, objektId: z.id })), `Angaben aus „${String(g.beleg.werte.quelle)}“ entfernen`);
  return <Show when={kiAn(projekt()) || gelesen().length}><section class="gw-kasten" aria-label="Unterlagen"><h4>Unterlagen zum Haus</h4>
    <For each={gelesen()}>{(g) => <p class="gw-zeile klein-text"><span class="belegstufe stufe-b">B</span> {String(g.beleg.werte.quelle)}: {g.aussagen.map((z) => `${name(String(z.werte.eigenschaft))} ${wertText(String(z.werte.eigenschaft), z.werte.zahl != null ? Number(z.werte.zahl) : String(z.werte.wort ?? ''))}`).join(' · ')}
      {' '}<button type="button" class="verweis-knopf" onClick={() => entfernen(g)}>Entfernen</button></p>}</For>
    <Show when={kiAn(projekt())}><p class="still-text klein-text">Baubeschreibung, Energieausweis oder Bauakte: Die KI sucht heraus, was darin über das Haus steht. Es gilt erst, was du bestätigst.</p>
      <button type="button" class="knopf klein" disabled={!!liest()} onClick={lesen}>{liest() || '✨ Unterlage lesen …'}</button></Show>
    <Show when={fund()}>{(x) => <Dialog titel={`Aus „${x().datei}“`} breit onAbbrechen={() => setFund(null)} geaendert={() => an().size > 0}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setFund(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!an().size} onClick={uebernehmen}>{an().size === 1 ? '1 Angabe' : `${an().size} Angaben`} übernehmen</button></>}>
      <Show when={x().gefunden.length} fallback={<p class="still-text">Die KI hat darin nichts gefunden, was der Assistent über das Haus wissen will.</p>}>
        <p class="still-text klein-text">Hake an, was stimmt. Es gilt dann für das Haus, wie es heute ist – lass weg, was seit der Unterlage geändert wurde.</p>
        <ul class="unterlage-funde"><For each={x().gefunden}>{(f) => <li><label><input type="checkbox" checked={an().has(schluessel(f))} onChange={(e) => haken(f, e.currentTarget.checked)} /><span><b>{name(f.eigenschaft)}: {wertText(f.eigenschaft, f.wert)}</b><small>„{f.stelle}“</small><Show when={bisher(f)}>{(b) => <small class="still-text">{b()}</small>}</Show></span></label></li>}</For></ul></Show>
      <Show when={x().verworfen}><p class="still-text klein-text">{x().verworfen === 1 ? 'Ein Vorschlag der KI fehlt hier: Er ließ' : `${x().verworfen} Vorschläge der KI fehlen hier: Sie ließen`} sich in der Unterlage nicht wiederfinden oder {x().verworfen === 1 ? 'hatte' : 'hatten'} keinen möglichen Wert.</p></Show>
      <Show when={x().ocr}><p class="still-text klein-text">{x().ocr}</p></Show>
      <Show when={x().gekuerzt}><p class="gw-warn">Die Unterlage ist sehr lang – gelesen ist nur ihr Anfang. Teile sie auf und lies den Rest als eigene Datei.</p></Show>
    </Dialog>}</Show>
  </section></Show>;
}
