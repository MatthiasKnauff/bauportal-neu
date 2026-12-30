// Assistent, KI-Schicht: eine Unterlage zum Haus lesen (Plan-Dokument, Phase 6; Entscheidung 27 vom 22.12.2026: Ein Vorschlag der KI gilt erst, wenn ein Mensch
// ihn bestätigt hat). Die KI nennt, was darin über das Haus steht, je Angabe mit der Stelle; was es so nicht gibt, fällt vorher heraus (unterlagen.ts). Nichts ist
// vorgewählt. Bestätigtes wird eine Aussage für den Bestand heute mit einem Beleg je Unterlage (Stufe B) – neben dem, was sonst gesagt ist. Auch eine Mail zum
// Projekt oder ihr Anhang lässt sich so lesen (30.12.2026); die Unterlage wird auf Wunsch mit abgelegt und hängt dann am Beleg.
import { Haken } from '../baukasten/haken';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage } from '../../kern/befehl';
import { pruefsumme } from '../../kern/pruefsumme';
import { EINHEIT, NAME, wertText } from '../../module/gebaeudewissen/namen';
import { FOLGT, UNTERLAGE, gesuchteAngaben, unterlageFrage, unterlagePruefen, type Gefunden } from '../../module/gebaeudewissen/unterlagen';
import { dateiZeigen } from '../baukasten/ansehen';
import { dateiWaehlen } from '../baukasten/dateiwahl';
import { Dialog } from '../baukasten/dialog';
import { kiAn } from '../baukasten/kistand';
import { DOKUMENTE, dateiAblegen } from '../dateilesen';
import { textLesen, unterlageLesen, type KiUnterlage } from '../kiunterlage';
import { ausfuehrenMehrere, lebendeMit } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { fehlerMelden } from '../unterbau/meldungen';
import { MailWahl, projektMails, type Mailstueck } from './mailwahl';
import type { WissenRechnung } from './rechnung';

const schluessel = (f: Gefunden) => `${f.eigenschaft}=${f.wert}`;
/** Was gelesen wurde: `methode` am Beleg (eine Unterlage oder die Auskunft in einer Mail), `datei` zum Ablegen. */
interface Fund { quelle: string; methode: 'plan' | 'angabe'; datei: File; kennung: string; gefunden: Gefunden[]; verworfen: number; ocr: string; gekuerzt: boolean }
const name = (eig: string) => (NAME[eig] ?? eig).replace(/\?$/, '');

export function Unterlagen({ w }: { w: WissenRechnung }) {
  const projekt = () => String(w.gebaeude()?.werte.projekt ?? '');
  const [liest, setLiest] = createSignal(''), [fund, setFund] = createSignal<Fund | null>(null), [an, setAn] = createSignal<ReadonlySet<string>>(new Set()), [ablegen, setAblegen] = createSignal(true), [mails, setMails] = createSignal(false);
  const darfAblegen = () => darf('dokument', 'schreiben');
  // was schon gelesen ist: je Unterlage ihre Aussagen an diesem Gebäude
  const gelesen = createMemo(() => w.belegZeilen().filter((b) => String(b.werte.kennung ?? '').startsWith(UNTERLAGE)).flatMap((b) => { const aussagen = w.gespeichert().filter((z) => z.werte.beleg === b.id); return aussagen.length ? [{ beleg: b, aussagen }] : []; }));
  const lesen = async (o: Pick<Fund, 'quelle' | 'methode'> & { datei: () => Promise<File>; text?: string }) => {
    try {
      const gesucht = gesuchteAngaben(w.bestand(), new Date().getFullYear()), frage = (teil: string) => unterlageFrage(gesucht, teil), datei = await o.datei();
      const g: KiUnterlage<{ angaben?: unknown }> | null = o.text === undefined ? await unterlageLesen(datei, 'unterlage_lesen', frage, projekt(), setLiest) : await textLesen(o.text.split(/\r?\n/), '', { aufgabe: 'unterlage_lesen', frage, projekt: projekt(), stand: setLiest });
      if (!g) return;
      const angaben = g.antworten.flatMap((j) => (Array.isArray(j.angaben) ? j.angaben as unknown[] : []));
      // eine Datei wird mit abgelegt, außer jemand will es nicht; der Text einer Mail steht nur in dem Postfach, das ihn bekommen hat – für alle im Projekt nur auf Wunsch
      setAblegen(o.text === undefined); setAn(new Set<string>()); setFund({ quelle: o.quelle, methode: o.methode, datei, kennung: UNTERLAGE + pruefsumme(g.text), ...unterlagePruefen({ angaben }, gesucht, g.text), ocr: g.ocr, gekuerzt: g.gekuerzt });
    } catch (e) { fehlerMelden(e); } finally { setLiest(''); }
  };
  const dateiLesen = () => dateiWaehlen(DOKUMENTE, (f) => lesen({ quelle: f.name, methode: 'plan', datei: async () => f }));
  const mailLesen = (m: Mailstueck) => { setMails(false);
    if ('text' in m) void lesen({ quelle: m.quelle, methode: 'angabe', text: m.text, datei: async () => new File([m.text], `${m.quelle.replace(/[„“\\/:*?"<>|]/g, '').slice(0, 100)}.txt`, { type: 'text/plain' }) });
    else { setLiest('Der Anhang wird geholt …'); void lesen({ quelle: m.quelle, methode: 'plan', datei: async () => { const r = await fetch(m.url); if (!r.ok) throw new Error('Der Anhang ließ sich nicht holen.'); return new File([await r.blob()], m.name); } }); } };
  const abgelegt = (beleg: string) => lebendeMit('dokument', 'bezug', beleg).find((d) => d.werte.bezug_objekt === 'beleg');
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
      da ? { objekt: 'beleg', art: 'aendern', objektId: beleg, werte: { notiz } } : { objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: projekt(), kennung: x.kennung, quelle: x.quelle, methode: x.methode, stufe: 'B', von_ki: true, notiz } },
      ...wahl.map((f): Vorlage => { const alt = w.gespeichert().find((z) => z.werte.beleg === beleg && z.werte.eigenschaft === f.eigenschaft && z.werte.zustand === 'bestand');
        const inhalt = { ...(typeof f.wert === 'number' ? { zahl: f.wert, wort: '', einheit: EINHEIT[f.eigenschaft] ?? '' } : { wort: f.wert, zahl: null, einheit: '' }), bestaetigt: true };
        return alt ? { objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: inhalt } : { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: w.version(), gebaeude: g.id, eigenschaft: f.eigenschaft, zustand: 'bestand', beleg, ...inhalt } }; }),
    ], `${wahl.length} ${wahl.length === 1 ? 'Angabe' : 'Angaben'} aus „${x.quelle}“ übernehmen`);
    setFund(null);
    if (ablegen() && darfAblegen() && !abgelegt(beleg)) void dateiAblegen(x.datei, projekt(), 'Unterlage zum Haus', { objekt: 'beleg', id: beleg }).catch(fehlerMelden);
  };
  const entfernen = (g: ReturnType<typeof gelesen>[number]) => ausfuehrenMehrere(g.aussagen.map((z) => ({ objekt: 'angabe', art: 'loeschen' as const, objektId: z.id })), `Angaben aus „${String(g.beleg.werte.quelle)}“ entfernen`);
  return <Show when={kiAn(projekt()) || gelesen().length}><section class="gw-kasten" aria-label="Unterlagen"><h4>Unterlagen zum Haus</h4>
    <For each={gelesen()}>{(g) => <p class="gw-zeile klein-text"><span class="belegstufe stufe-b">B</span> {String(g.beleg.werte.quelle)}: {g.aussagen.map((z) => `${name(String(z.werte.eigenschaft))} ${wertText(String(z.werte.eigenschaft), z.werte.zahl != null ? Number(z.werte.zahl) : String(z.werte.wort ?? ''))}`).join(' · ')}
      <Show when={abgelegt(g.beleg.id)}>{(d) => <>{' '}<button type="button" class="verweis-knopf" onClick={() => { const url = `/api/dokument/original/${d().id}`, n = String(d().werte.name); dateiZeigen([{ name: n, url, laden: url }], n); }}>Ansehen</button></>}</Show>
      {' '}<button type="button" class="verweis-knopf" onClick={() => entfernen(g)}>Entfernen</button></p>}</For>
    <Show when={kiAn(projekt())}><p class="still-text klein-text">Baubeschreibung, Energieausweis, Bauakte oder eine Mail: Die KI sucht heraus, was darin über das Haus steht. Es gilt erst, was du bestätigst.</p>
      <div class="knopf-reihe"><button type="button" class="knopf klein" disabled={!!liest()} onClick={dateiLesen}>{liest() || '✨ Unterlage lesen …'}</button>
        <Show when={projektMails(projekt()).length}><button type="button" class="knopf klein" disabled={!!liest()} onClick={() => setMails(true)}>✨ Mail lesen …</button></Show></div></Show>
    <Show when={mails()}><MailWahl projekt={projekt()} onWahl={mailLesen} onZu={() => setMails(false)} /></Show>
    <Show when={fund()}>{(x) => <Dialog titel={`Aus „${x().quelle}“`} breit onAbbrechen={() => setFund(null)} geaendert={() => an().size > 0}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setFund(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!an().size} onClick={uebernehmen}>{an().size === 1 ? '1 Angabe' : `${an().size} Angaben`} übernehmen</button></>}>
      <Show when={x().gefunden.length} fallback={<p class="still-text">Die KI hat darin nichts gefunden, was der Assistent über das Haus wissen will.</p>}>
        <p class="still-text klein-text">Hake an, was stimmt. Es gilt dann für das Haus, wie es heute ist – lass weg, was seit der Unterlage geändert wurde.</p>
        <ul class="unterlage-funde"><For each={x().gefunden}>{(f) => <li><Haken mehrzeilig titel={<span><b>{name(f.eigenschaft)}: {wertText(f.eigenschaft, f.wert)}</b><small>„{f.stelle}“</small><Show when={bisher(f)}>{(b) => <small class="still-text">{b()}</small>}</Show></span>} wert={an().has(schluessel(f))} onWert={(w) => haken(f, w)} /></li>}</For></ul>
        <Show when={darfAblegen()}><Haken titel={x().methode === 'angabe' ? 'Text der Mail im Projekt ablegen – dann sehen ihn alle, die das Projekt sehen' : 'Unterlage im Projekt ablegen'} wert={ablegen()} onWert={setAblegen} /></Show></Show>
      <Show when={x().verworfen}><p class="still-text klein-text">{x().verworfen === 1 ? 'Ein Vorschlag der KI fehlt hier: Er ließ' : `${x().verworfen} Vorschläge der KI fehlen hier: Sie ließen`} sich in der Unterlage nicht wiederfinden oder {x().verworfen === 1 ? 'hatte' : 'hatten'} keinen möglichen Wert.</p></Show>
      <Show when={x().ocr}><p class="still-text klein-text">{x().ocr}</p></Show>
      <Show when={x().gekuerzt}><p class="gw-warn">Die Unterlage ist sehr lang – gelesen ist nur ihr Anfang. Teile sie auf und lies den Rest als eigene Datei.</p></Show>
    </Dialog>}</Show>
  </section></Show>;
}
