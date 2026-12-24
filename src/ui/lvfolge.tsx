// Das LV und das Gebäudemodell (Entscheidungen von Matthias, 24.12.2026; module/ava/lvfolgen.ts): über dem LV ein Band – was dem Modell gefolgt ist („Was hat sich
// geändert?“, „Gesehen“), oder, wenn es nicht von selbst folgt oder schon versandt ist, worin das Modell abweicht, mit dem Knopf zum Übernehmen bzw. als Ergänzung.
// An der Position: woher sie kommt, wo man sie ändert, und „Dein Text und das Modell“, wo im LV etwas Eigenes steht.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { einVorgang, type Zeile } from '../kern/befehl';
import { alsFreie, eigenerStimmt, entfallenLesen, folgtVonSelbst, gesehen, lvFolgen, modellNehmen, sagtLesen, vorherLesen, type Folge, type LvStand, type Sagt } from '../module/ava/lvfolgen';
import { quelleVon, type LvZeilePlan } from '../module/ava/lvplan';
import { MODELL } from '../module/ava/modellplan';
import { geld } from '../kern/werttext';
import { Dialog } from './baukasten/dialog';
import { Zeichen } from './baukasten/zeichen';
import { zahlText } from './lvbearbeiten';
import { lvStandVon, lvVersandt } from './avadaten';
import { lvName, lvOffen, modellQuelle, positionenVon } from './lvquelle';
import { ModellAufteilen, aufteilenAnlegen } from './modellaufteilen';
import { appOeffnen, springeZu } from './sprung';
import { ausfuehren, ausfuehrenMehrere, lebendeMit, rueckgaengig, sicht, wirksameWerte } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

export const ausModell = (p: Zeile | undefined): boolean => !!p && quelleVon(p) === MODELL;
const vonSelbst = (lv: Zeile) => folgtVonSelbst(lv, lvStandVon(lv), wirksameWerte(modell('lv'), lv.werte).folgt_modell);
/** Alle LVs des Projekts gegen das Modell. Die Pläne hängen nur am Modell (gleich gegliederte LVs teilen sich einen) – eine Eingabe im LV rechnet sie nicht neu. */
function gegenModell(projekt: () => string): () => ReturnType<typeof lvFolgen> {
  const lvs = createMemo(() => lebendeMit('lv', 'projekt', projekt()).filter((lv) => positionenVon(lv.id).some((p) => quelleVon(p) === MODELL)));
  const gliederung = (lv: Zeile) => String(lv.werte.kosten_gliederung ?? ''), arten = createMemo(() => JSON.stringify([...new Set(lvs().map(gliederung))]));
  const plaene = createMemo(() => { const q = modellQuelle(projekt()), l = JSON.parse(arten()) as string[]; if (!l.length) return null;
    // erst der Plan: Er holt die Positionen, die noch fehlen – gezeigt wird er, sobald sie da sind
    const P = new Map(l.map((g): [string, LvZeilePlan[]] => [g, q.plan({ id: '', werte: { kosten_gliederung: g } } as unknown as Zeile)])); return q.bereit!() ? P : null; });
  return createMemo(() => { const P = plaene(); if (!P) return { folgen: [], offen: [] };
    return lvFolgen(lvs().map((lv): LvStand => ({ lv, positionen: positionenVon(lv.id), geloescht: Object.values(sicht.lv_position ?? {}).filter((p) => p.geloescht && p.werte.lv === lv.id && quelleVon(p) === MODELL && !p.werte.nachtrag), plan: P.get(gliederung(lv)) ?? [] }))); });
}

const menge = (n: unknown, e: unknown) => (n == null || n === '' ? '–' : `${zahlText(Number(n))} ${String(e ?? '')}`), preis = (n: unknown) => (n == null || n === '' ? '–' : geld(Number(n)));
interface Aenderung { oz: string; name: string; art: 'neu' | 'anders' | 'weg'; was: { feld: string; vorher: string; jetzt: string }[]; id?: string }
const FELD: Record<string, string> = { kurztext: 'Kurztext', langtext: 'Langtext', menge: 'Menge', ep: 'Schätzpreis' };
/** Was schon gefolgt ist – aus dem, was an den Positionen gemerkt ist. */
function gefolgt(lv: Zeile, positionen: Zeile[]): Aenderung[] {
  return [...positionen.flatMap((p): Aenderung[] => { const v = vorherLesen(p.werte); if (!v) return []; const w = p.werte, kopf = { id: p.id, oz: String(w.oz ?? ''), name: String(w.kurztext ?? '') };
    if (v.weg) return [{ ...kopf, art: 'weg', was: [{ feld: 'Menge', vorher: menge(v.menge, w.einheit), jetzt: 'steht nicht mehr im Gebäudemodell' }] }];
    if (v.neu) return [{ ...kopf, art: 'neu', was: [{ feld: 'Neu', vorher: '', jetzt: `${menge(w.menge, w.einheit)} · ${preis(w.ep)}` }] }];
    return [{ ...kopf, art: 'anders', was: [...('kurztext' in v ? [{ feld: FELD.kurztext!, vorher: String(v.kurztext ?? ''), jetzt: String(w.kurztext ?? '') }] : []), ...('menge' in v ? [{ feld: FELD.menge!, vorher: menge(v.menge, w.einheit), jetzt: menge(w.menge, w.einheit) }] : []),
      ...('ep' in v ? [{ feld: FELD.ep!, vorher: preis(v.ep), jetzt: preis(w.ep) }] : []), ...('langtext' in v && !('kurztext' in v) ? [{ feld: FELD.langtext!, vorher: '', jetzt: 'geändert' }] : [])] }]; }),
  ...entfallenLesen(lv.werte).map((x): Aenderung => ({ oz: x.oz, name: x.kurztext, art: 'weg', was: [{ feld: 'Entfallen', vorher: `${menge(x.menge, x.einheit)} · ${preis(x.ep)}`, jetzt: 'steht nicht mehr im Gebäudemodell und ist aus dem LV genommen' }] }))];
}
/** Was kommen würde. */
const anstehend = (f: Folge): Aenderung[] => [
  ...f.anders.map(({ p, werte }): Aenderung => { const s = (werte.modell_sagt ? sagtLesen(werte) : null) ?? {}, w = { ...werte }; return { oz: String(p.werte.oz ?? ''), name: String(p.werte.kurztext ?? ''), art: 'anders', was: (['kurztext', 'menge', 'ep', 'langtext'] as const).filter((k) => w[k] !== undefined || s[k] !== undefined).map((k) => {
    const neu = w[k] ?? s[k], eigen = w[k] === undefined, t = (x: unknown) => (k === 'menge' ? menge(x, p.werte.einheit) : k === 'ep' ? preis(x) : k === 'langtext' ? 'geändert' : String(x ?? '')); return { feld: FELD[k]!, vorher: k === 'langtext' ? '' : t(p.werte[k]), jetzt: `${t(neu)}${eigen ? ' – deiner bleibt, mit Hinweis' : ''}` }; }) }; }),
  ...f.neu.map((z): Aenderung => ({ oz: '', name: z.kurztext, art: 'neu', was: [{ feld: 'Neu', vorher: '', jetzt: `${menge(z.menge, z.einheit)} · ${preis(z.ep)}` }] })),
  ...f.weg.map((p): Aenderung => ({ oz: String(p.werte.oz ?? ''), name: String(p.werte.kurztext ?? ''), art: 'weg', was: [{ feld: 'Entfällt', vorher: menge(p.werte.menge, p.werte.einheit), jetzt: 'steht nicht mehr im Gebäudemodell' }] }))];
const zahlWort = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;
const inWorten = (L: Aenderung[]) => (['anders', 'neu', 'weg'] as const).map((a) => ({ a, n: L.filter((x) => x.art === a).length })).filter((x) => x.n).map(({ a, n }) => `${n} ${a === 'anders' ? 'geändert' : a === 'neu' ? 'neu' : 'entfallen'}`).join(', ');

function Aenderungstabelle(p: { zeilen: Aenderung[]; zurueck?: (oz: string, name: string) => void }): JSX.Element {
  return <table class="form-tabelle lvf-tabelle"><colgroup><col class="lvf-oz" /><col /><col class="lvf-alt" /><col class="lvf-neu" /></colgroup>
    <thead><tr><th>OZ</th><th>Position</th><th>vorher</th><th>jetzt</th></tr></thead>
    <tbody><For each={p.zeilen}>{(z) => <For each={z.was}>{(w, i) => <tr class={`lvf-${z.art}`}><td>{i() ? '' : z.oz}</td><td>{i() ? '' : z.name}</td><td>{w.vorher}</td><td>{w.feld === 'Neu' ? <b>neu: </b> : null}{w.jetzt}</td></tr>}</For>}</For></tbody></table>;
}

/** Das Band über dem LV. */
export function LvFolgeBand(p: { lv: Zeile }): JSX.Element {
  const [offen, setOffen] = createSignal<'gefolgt' | 'uebernehmen' | 'aufteilen' | null>(null);
  const positionen = createMemo(() => positionenVon(p.lv.id)), hat = createMemo(() => positionen().some((x) => quelleVon(x) === MODELL));
  const schon = createMemo(() => gefolgt(p.lv, positionen())), projekt = () => String(p.lv.werte.projekt ?? '');
  const alle = gegenModell(projekt), stand = () => (hat() ? alle() : null);
  const folge = createMemo(() => { const f = vonSelbst(p.lv) ? undefined : stand()?.folgen.find((x) => x.lv.id === p.lv.id); return f && (f.neu.length || f.anders.length || f.weg.length) ? f : undefined; });
  const kommt = createMemo(() => (folge() ? anstehend(folge()!) : [])), schreiben = () => darf('lv_position', 'schreiben');
  const eigene = createMemo(() => positionen().filter((x) => x.werte.modell_sagt).length);
  const uebernehmen = () => { const f = folge(); if (!f) return; const ergaenzung = lvVersandt(p.lv), was = inWorten(kommt());   // vorher gezählt: danach weicht nichts mehr ab
    ausfuehrenMehrere(einVorgang(f.befehle({ neueKennung, jetzt: new Date().toISOString(), ergaenzung }), neueKennung), ergaenzung ? 'Ergänzung aus dem Gebäudemodell' : 'LV dem Gebäudemodell nachziehen'); setOffen(null);
    hinweis(ergaenzung ? `LV ${lvName(p.lv)}: ${was} – als Ergänzung gekennzeichnet. Die Bieter:innen erfahren es über eine Nachfrage (Versand).` : `LV ${lvName(p.lv)}: ${was}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  const alleGesehen = () => { ausfuehrenMehrere(gesehen(positionen(), p.lv), 'Änderungen aus dem Gebäudemodell gesehen'); setOffen(null); };
  return <>
    <Show when={schon().length}><div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} />
      <span><b>{schon().length === 1 ? '1 Position ist' : `${schon().length} Positionen sind`} dem Gebäudemodell gefolgt</b> <span class="still-text">{inWorten(schon())}</span></span>
      <button type="button" class="knopf klein" onClick={() => setOffen('gefolgt')}>Was hat sich geändert?</button><Show when={schreiben()}><button type="button" class="knopf klein" onClick={alleGesehen}>Gesehen</button></Show></div></Show>
    <Show when={eigene()}><div class="lvf-band" role="status"><Zeichen name="bearbeiten" groesse={16} /><span>{zahlWort(eigene(), 'Position hat', 'Positionen haben')} einen eigenen Text oder Wert, zu dem das Gebäudemodell jetzt etwas anderes sagt – an der Position entscheiden.</span></div></Show>
    <Show when={folge()}><div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} />
      <span><b>Das Gebäudemodell weicht ab:</b> {inWorten(kommt())}{lvOffen(p.lv) ? '' : ' – nach der Vergabe geht das über einen Nachtrag'}</span>
      <Show when={lvOffen(p.lv) && schreiben()} fallback={<button type="button" class="knopf klein" onClick={() => setOffen('uebernehmen')}>Ansehen</button>}><button type="button" class="knopf klein" onClick={() => setOffen('uebernehmen')}>{lvVersandt(p.lv) ? 'Als Ergänzung aufnehmen …' : 'Übernehmen …'}</button></Show></div></Show>
    <Show when={stand()?.offen.length && schreiben()}><div class="lvf-band still" role="status"><Zeichen name="bausteine" groesse={16} />
      <span>{zahlWort(stand()!.offen.length, 'Leistung', 'Leistungen')} des Gebäudemodells {stand()!.offen.length === 1 ? 'steht' : 'stehen'} noch in keinem LV.</span><button type="button" class="knopf klein" onClick={() => setOffen('aufteilen')}>Auf LVs verteilen …</button></div></Show>
    <Show when={offen() === 'gefolgt'}><Dialog titel="Aus dem Gebäudemodell geändert" unter={lvName(p.lv)} breite={860} onAbbrechen={() => setOffen(null)} knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>Schließen</button><Show when={schreiben()}><button type="button" class="knopf haupt" onClick={alleGesehen}>Gesehen</button></Show></>}>
      <Aenderungstabelle zeilen={schon()} /></Dialog></Show>
    <Show when={offen() === 'uebernehmen' && folge()}><Dialog titel={lvVersandt(p.lv) ? 'Als Ergänzung aufnehmen' : 'Aus dem Gebäudemodell übernehmen'} unter={lvName(p.lv)} breite={860} onAbbrechen={() => setOffen(null)}
      knoepfe={<Show when={lvOffen(p.lv) && schreiben()} fallback={<button type="button" class="knopf haupt" onClick={() => setOffen(null)}>Schließen</button>}><button type="button" class="knopf" onClick={() => setOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={uebernehmen}>{lvVersandt(p.lv) ? 'Als Ergänzung aufnehmen' : 'Übernehmen'}</button></Show>}>
      <Show when={lvVersandt(p.lv)}><p class="still-text">Das LV ist versandt. Die Nummern bleiben, Neues bekommt eine eigene; alles hier wird als Ergänzung gekennzeichnet und geht den Firmen mit der nächsten Nachfrage zu.</p></Show>
      <Aenderungstabelle zeilen={kommt()} /></Dialog></Show>
    <Show when={offen() === 'aufteilen'}><Verteilen projekt={projekt()} onZu={() => setOffen(null)} /></Show>
  </>;
}
function Verteilen(p: { projekt: string; onZu: () => void }): JSX.Element {
  const a = aufteilenAnlegen(p.projekt);
  return <Dialog titel="Gebäudemodell auf LVs verteilen" breite={760} onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={() => { a.ausfuehren(); p.onZu(); }}>OK</button></>}><ModellAufteilen a={a} projekt={p.projekt} /></Dialog>;
}

/** Dorthin, wo man die Leistung einer Position ändert: der Assistent (was er führt), „Nach Raum“ (das Raumbuch), sonst ihr Aufbau. */
export function imModellAendern(pos: Zeile): void {
  const projekt = String(pos.werte.projekt ?? ''), lv = sicht.lv?.[String(pos.werte.lv ?? '')], z = lv && modellQuelle(projekt).plan(lv).find((x) => x.schluessel === pos.werte.quelle);
  const b = z?.herkunft.map((id) => sicht.bauteil?.[id] ?? sicht.leistung?.[id]).find((x) => x && !x.geloescht), k = String(b?.werte.kennung ?? '');
  if (!b) { hinweis('Diese Position steht nicht mehr im Gebäudemodell.'); return; }
  if (k.startsWith('gw:')) appOeffnen('gebaeudemodell', 'wissen');
  else if (k.startsWith('raumbuch:')) appOeffnen('gebaeudemodell', 'nachraum');
  else if (b.werte.aufbau) springeZu('aufbau', String(b.werte.aufbau), { projekt, modul: 'gebaeudemodell', ansicht: 'aufbauten' });
  else springeZu('bauteil', b.id, { projekt, modul: 'gebaeudemodell', ansicht: 'bauteile' });
}
const SAGT: [keyof Sagt, string][] = [['kurztext', 'Kurztext'], ['menge', 'Menge'], ['ep', 'Preis'], ['langtext', 'Langtext']];
/** Rechts an der Position: was dem Modell gehört und was dem LV – und was zu entscheiden ist. */
export function PositionAusModell(p: { pos: Zeile }): JSX.Element {
  const w = () => p.pos.werte, sagt = () => sagtLesen(w()), weg = () => !!vorherLesen(w())?.weg, schreiben = () => darf('lv_position', 'schreiben') && !!sicht.lv?.[String(w().lv ?? '')] && lvOffen(sicht.lv[String(w().lv)]!);
  const setze = (werte: Zeile['werte'], text: string) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte }, text), wert = (k: keyof Sagt, v: unknown) => (k === 'menge' ? menge(v, w().einheit) : k === 'ep' ? preis(v) : String(v ?? ''));
  return <Show when={ausModell(p.pos) && w().art !== 'titel'}>
    <Show when={weg()} fallback={<div class="lvf-karte"><b>Kommt aus dem Gebäudemodell</b><span class="still-text">Leistung und Menge änderst du dort. Wortlaut, Preis und Reihenfolge gehören dem LV.</span>
      <button type="button" class="knopf klein" onClick={() => imModellAendern(p.pos)}>Im Gebäudemodell ändern …</button></div>}>
      <div class="lvf-karte offen"><b>Steht nicht mehr im Gebäudemodell</b><span class="still-text">Du hattest hier etwas Eigenes eingetragen, deshalb steht die Position noch da – mit Menge 0.</span>
        <Show when={schreiben()}><span class="kn-reihe"><button type="button" class="knopf klein" onClick={() => setze(alsFreie(w()), 'Als freie Position behalten')}>Als freie Position behalten</button>
          <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'lv_position', art: 'loeschen', objektId: p.pos.id }, 'Position löschen')}>Löschen</button></span></Show></div></Show>
    <Show when={sagt()}>{(s) => <div class="lvf-karte offen"><b>Dein Wert und das Modell</b>
      <For each={SAGT.filter(([k]) => s()[k] !== undefined)}>{([k, t]) => <span class="lvf-paar"><span class="still-text">{t}</span><span>{k === 'langtext' ? <details><summary>Text des Modells ansehen</summary><p class="lvf-text">{String(s()[k])}</p></details> : <>hier „{wert(k, w()[k])}“, das Modell sagt <b>{wert(k, s()[k])}</b></>}</span></span>}</For>
      <Show when={schreiben()}><span class="kn-reihe"><button type="button" class="knopf klein" onClick={() => setze(modellNehmen(w()), 'Wert des Gebäudemodells nehmen')}>Den des Modells nehmen</button><button type="button" class="knopf klein" onClick={() => setze(eigenerStimmt(), 'Eigener Wert stimmt')}>Meiner stimmt</button></span></Show></div>}</Show>
  </Show>;
}
/** Die Marke in der Zeile: eben geändert, neu, zu entscheiden – mit dem Wert von vorher. */
export function ModellMarke(p: { pos: Zeile | undefined }): JSX.Element {
  const m = () => { const w = p.pos?.werte; if (!w || !ausModell(p.pos)) return null; const v = vorherLesen(w); if (w.modell_sagt) return { t: 'Modell sagt anderes', h: 'Im LV steht ein eigener Text oder Wert – rechts entscheiden', k: 'offen' };
    if (!v) return null; if (v.weg) return { t: 'nicht mehr im Modell', h: 'Rechts entscheiden: behalten oder löschen', k: 'offen' }; if (v.neu) return { t: 'neu', h: 'Aus dem Gebäudemodell dazugekommen', k: '' };
    return { t: 'geändert', h: `Dem Gebäudemodell gefolgt – vorher ${[...('kurztext' in v ? [`„${String(v.kurztext ?? '')}“`] : []), ...('menge' in v ? [menge(v.menge, w.einheit)] : []), ...('ep' in v ? [preis(v.ep)] : []), ...('langtext' in v && !('kurztext' in v) ? ['ein anderer Langtext'] : [])].join(', ')}`, k: '' }; };
  return <Show when={m()}>{(x) => <span class={`lvf-marke ${x().k}`} role="img" aria-label={x().t} title={`${x().t} – ${x().h}`}><Zeichen name="bausteine" groesse={13} /></span>}</Show>;
}
