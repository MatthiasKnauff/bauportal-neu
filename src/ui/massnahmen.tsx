// Gebäudemodell, Ansicht „Maßnahmen“ (Entscheidungen von Matthias zum Entwurf „Maßnahme und Leistung“, 23.12.2026): Eine Maßnahme wird von
// Hand angelegt – Bezeichnung, von/zu Zustand, Bereich aus Räumen (auch Wohnungen und Geschossen). Was sich in ihrem Bereich zwischen den
// Zuständen ändert, gehört von selbst zu ihr (dieselbe Rechnung wie die Ansicht „Vergleich“); der Rest steht unter „Noch keiner Maßnahme
// zugeordnet“. Dazu ihre Leistungen: Arbeit ohne Bauteil, von Hand, mit Menge und Beleg.
import { Objektzeichen } from './baukasten/objektzeichen';
import { BausteinTeilzeichen } from './gebaeudeteile';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText } from '../kern/werttext';
import { ZUSTAENDE, type Zustand } from '../module/gebaeudewissen/aussagen';
import { HUELLE_TEILE } from '../module/gebaeudemodell/wissenmodell';
import { inFolge, raumImBereich } from '../module/gebaeudewissen/raumvergleich';
import { istAnlage } from '../module/gebaeudewissen/technik';
import type { Werte } from '../kern/modell';
import type { Mitte } from './baukasten/anpassung';
import { Belegstufe } from './baukasten/belegstufe';
import { setNeuAuftrag } from './baukasten/neuimfenster';
import { RaumHinzu } from './raumhinzu';
import { RaumSchadstoffe } from './schadstoffe';
import { leistungsRaeume } from './nachraum';
import { lebendeMit, sicht } from './unterbau/abgleich';
import { Postenmenge, aenderungen, type Posten } from './vergleich';

const EINHEIT: Record<string, string> = { m2: 'm²', m3: 'm³', m: 'm', stk: 'St', psch: 'psch', h: 'h' };
const liste = (w: unknown): string[] => (Array.isArray(w) ? w.map(String) : typeof w === 'string' && w ? w.split(',') : []);
/** In welchem Teil der Hülle ein Bauteil liegt (HUELLE_TEILE): Außenwände, Fenster, Dach und oberste Geschossdecke, Kellerdecke und Boden – oder ob es zu den Anlagen des Hauses gehört. */
const teilVon = ({ art, lage, kennung }: Werte): string => (art === 'aussenwand' ? 'aussenwand' : art === 'fenster' && lage !== 'innen' ? 'fenster' : art === 'dach' || (art === 'decke' && lage !== 'innen') ? 'dach'
  : art === 'bodenplatte' || /^gw:kellerdecke:/.test(String(kennung ?? '')) ? 'unten' : art === 'heizung' || art === 'lueftung' || istAnlage(/^gw:([a-z]+):/.exec(String(kennung ?? ''))?.[1] ?? '') ? 'technik' : '');
/** Gehört ein Posten zum Bereich der Maßnahme? Über seinen Raum, dessen Wohnung oder sein Geschoss – oder den Teil der Hülle. */
export function imBereich(m: Zeile, x: { raumId: string; geschossId: string; teil?: string }): boolean {
  const huelle = liste(m.werte.huelle);
  return huelle.includes('gebaeude') || (!!x.teil && huelle.includes(x.teil)) || (!!x.geschossId && liste(m.werte.geschosse).includes(x.geschossId)) || (!!x.raumId && raumImBereich(m.werte, { ...sicht.raum?.[x.raumId]?.werte, id: x.raumId }));
}

export function Massnahmen(p: Mitte) {
  const massnahmen = createMemo(() => inFolge(p.zeilen()));
  const nach = (m: Zeile) => (String(m.werte.nach ?? '') || 'ziel') as Zustand;
  // je Zielzustand einmal rechnen, dann nach Bereich aufteilen – eine Änderung gehört zur ersten Maßnahme, in deren Bereich sie liegt
  // … fällt etwas in mehreren Räumen an (Fenster und Türen einer Wohnung), gehört es zu der Maßnahme, in deren Bereich alle liegen
  type Wo = Parameters<typeof imBereich>[1];
  const gehoert = (m: Zeile, ort: Wo, raeume: string[]) => (raeume.length ? raeume.every((id) => imBereich(m, { ...ort, raumId: id, geschossId: String(sicht.raum?.[id]?.werte.geschoss ?? '') })) : imBereich(m, ort));
  // die Räume eines Bauteils stehen an der Leistung, die es herstellt oder zurückbaut
  const raeumeJe = createMemo(() => new Map(lebendeMit('leistung', 'version', p.fest().version).flatMap((l) => (l.werte.bauteil && l.werte.raeume ? [[String(l.werte.bauteil), leistungsRaeume(l)] as const] : []))));
  const teilung = createMemo(() => {
    const je = new Map<string, Posten[]>(), frei: Posten[] = [], bauteile = lebendeMit('bauteil', 'version', p.fest().version);
    const zustaende = new Set<Zustand>(massnahmen().map(nach)); if (!zustaende.size) zustaende.add('ziel');
    for (const z of zustaende) for (const x of aenderungen(bauteile, p.fest().version, z)) {
      const m = massnahmen().find((k) => nach(k) === z && gehoert(k, { ...x, teil: x.raum ? '' : teilVon(x.zeile.werte) }, x.raum ? [] : raeumeJe().get(x.id) ?? []));
      if (m) (je.get(m.id) ?? je.set(m.id, []).get(m.id)!).push(x); else frei.push(x);
    }
    return { je, frei };
  });
  // „Leistung“: dasselbe Suchfenster wie „Hinzufügen“ in „Nach Raum“ – oder ohne Position, von Hand
  const [neueLeistung, setNeueLeistung] = createSignal<Zeile | null>(null);
  createEffect(() => p.setReihe(massnahmen().map((m) => m.id)));
  createEffect(() => { const l = sicht.leistung?.[p.gewaehlt() ?? ''], m = massnahmen().find((x) => x.id === p.gewaehlt() || (l && !l.geloescht && x.id === l.werte.massnahme));   // auch von einer ihrer Leistungen aus
    p.setKnoepfe([{ titel: 'Leistung', zeichen: 'neu', gruppe: 'Neu', gesperrt: !m, hilfe: m ? `Arbeit ohne Bauteil in „${String(m.werte.name ?? '')}“: Schlitze, Stundenlohn, Schutz …` : 'Erst eine Maßnahme anklicken',
      tun: () => m && setNeueLeistung(m) }]); });
  const wahl = (id: string) => { p.onWahl(id); p.detailsZeigen?.(); };
  const im = (x: Posten) => <span class={`im-zustand ${x.im === 'neu' ? 'neu' : 'weg'}`}>{x.im}</span>;
  const aenderung = (x: Posten) => <tr class="nr-zeile" classList={{ gewaehlt: p.gewaehlt() === x.id }} onClick={() => wahl(x.id)}>
    <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); wahl(x.id); }}><Objektzeichen objekt={x.raum ? undefined : 'bauteil'} /><BausteinTeilzeichen objekt={x.raum ? 'raum' : 'bauteil'} zeile={x.zeile} />{x.was}</button></td><td>{x.wo}</td><td>{im(x)}</td>
    <td class="zahl"><Postenmenge x={x} /></td>
    <td><Show when={x.aufbau}><Objektzeichen objekt="aufbau" /></Show>{x.aufbau}<Show when={x.raum} fallback={<Belegstufe zeile={x.zeile} feld="aufbau" />}><Belegstufe zeile={x.zeile} feld={x.feld} beleg={x.beleg} /></Show></td></tr>;
  const leistungZeile = (l: Zeile) => { const a = sicht.aufbau?.[String(l.werte.aufbau ?? '')], r = sicht.raum?.[String(l.werte.raum ?? '')], b = sicht.bauteil?.[String(l.werte.bauteil ?? '')];
    return <tr class="nr-zeile" classList={{ gewaehlt: p.gewaehlt() === l.id }} onClick={() => wahl(l.id)} title={String(l.werte.rechenweg ?? '')}>
      <td><button type="button" class="nr-name" onClick={(e) => { e.stopPropagation(); wahl(l.id); }}><BausteinTeilzeichen objekt="leistung" zeile={l} />{String(l.werte.name ?? '')}</button></td>
      <td>{r && !r.geloescht ? [r.werte.nummer, r.werte.name].filter(Boolean).join(' ') : leistungsRaeume(l).length > 1 ? `${leistungsRaeume(l).length} Räume` : b && !b.geloescht ? String(b.werte.name ?? '') : '–'}<Belegstufe zeile={l} feld="raum" /></td><td></td>
      <td class="zahl">{l.werte.menge != null && l.werte.menge !== '' ? `${mengeText(l.werte.menge)} ${EINHEIT[String(l.werte.einheit ?? '')] ?? ''}` : ''}<Belegstufe zeile={l} feld="menge" /></td>
      <td>{a && !a.geloescht ? <><Objektzeichen objekt="aufbau" />{String(a.werte.name ?? '')}</> : ''}<Belegstufe zeile={l} feld="aufbau" /></td></tr>; };
  // Leistungen ohne Maßnahme: was der Generator aus dem Vergleich der Zustände führt (Rückbau, Gerüst, Anschlüsse) – oder was von Hand noch keine hat
  // … die des Generators gehören über den Bereich von selbst zu einer Maßnahme (Entscheidung von Matthias, 23.12.2026): nach ihrem Teil der
  // Hülle, ihrem Raum oder dem Bauteil, aus dem ihre Menge kommt
  const ohneMassnahme = createMemo(() => { const je = new Map<string, Zeile[]>(), frei: Zeile[] = [];
    for (const l of lebendeMit('leistung', 'version', p.fest().version).filter((x) => !x.werte.massnahme)) { const b = sicht.bauteil?.[String(l.werte.bauteil ?? '')];
      const ort = { raumId: String(l.werte.raum ?? b?.werte.raum ?? ''), geschossId: String(b?.werte.geschoss ?? ''), teil: String(l.werte.teil ?? '') || (b ? teilVon(b.werte) : '') };
      const m = massnahmen().find((k) => gehoert(k, ort, leistungsRaeume(l)));
      if (m) (je.get(m.id) ?? je.set(m.id, []).get(m.id)!).push(l); else frei.push(l); }
    return { je, frei }; });
  const freieLeistungen = createMemo(() => [...ohneMassnahme().frei].sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true })));
  const kopf = <thead><tr><th scope="col"><span>Was</span></th><th scope="col"><span>Wo</span></th><th scope="col"><span>Änderung</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Aufbau / Position</span></th></tr></thead>;
  const spalten = <colgroup><col /><col style={{ width: '18%' }} /><col style={{ width: '110px' }} /><col style={{ width: '140px' }} /><col style={{ width: '30%' }} /></colgroup>;

  return <div class="nachraum">
    <Show when={neueLeistung()} keyed>{(m) => <RaumHinzu massnahme={m} onZu={() => setNeueLeistung(null)} onBauteil={(id) => p.onWahl(id)}
      ohnePosition={() => setNeuAuftrag({ objekt: 'leistung', start: { projekt: m.werte.projekt ?? null, version: m.werte.version ?? null, massnahme: m.id, menge: 1, einheit: 'psch' }, onId: (id) => p.onWahl(id) })} />}</Show>
    <Show when={massnahmen().length} fallback={<p class="still-text nr-leer">Noch keine Maßnahme – über „Maßnahme“ anlegen: Bezeichnung und Bereich (Räume, Wohnungen oder Geschosse). Was sich dort zwischen „Bestand heute“ und „Geplant“ ändert, gehört dann von selbst dazu.</p>}>
      <For each={massnahmen()}>{(m) => {
        const posten = () => teilung().je.get(m.id) ?? [], leistungen = createMemo(() => [...lebendeMit('leistung', 'massnahme', m.id), ...(ohneMassnahme().je.get(m.id) ?? [])].sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de', { numeric: true })));
        const bereich = () => [...liste(m.werte.huelle).map((w) => HUELLE_TEILE.find((o) => o.wert === w)?.titel ?? ''), ...[...liste(m.werte.raeume).map((id) => sicht.raum?.[id]), ...liste(m.werte.zonen).map((id) => sicht.zone?.[id]), ...liste(m.werte.geschosse).map((id) => sicht.geschoss?.[id])]
          .filter((z) => z && !z.geloescht).map((z) => [z!.werte.nummer, z!.werte.name].filter(Boolean).join(' '))].filter(Boolean).join(', ');
        return <section class="nr-raum" classList={{ gewaehlt: p.gewaehlt() === m.id }} aria-label={`Maßnahme ${String(m.werte.name ?? '')}`}>
          <header class="nr-kopf" onClick={() => wahl(m.id)}>
            <button type="button" class="nr-raumname" aria-pressed={p.gewaehlt() === m.id} onClick={(e) => { e.stopPropagation(); wahl(m.id); }}>{String(m.werte.name ?? '')}</button>
            <span class="still-text">{ZUSTAENDE[(String(m.werte.von ?? '') || 'bestand') as Zustand].split(' (')[0]} → {ZUSTAENDE[nach(m)].split(' (')[0]} · Bereich: {bereich() || 'noch keiner'}</span>
          </header>
          <Show when={posten().length || leistungen().length} fallback={<p class="still-text nr-nichts">{bereich() ? 'In diesem Bereich ändert sich zwischen den beiden Zuständen nichts, und es ist keine Leistung eingetragen.' : 'Noch kein Bereich gewählt – rechts in der Karte Räume, Wohnungen, Geschosse oder Teile der Hülle wählen.'}</p>}>
            <table class="tabelle nr-tabelle nr-karten">{spalten}{kopf}
              <Show when={posten().length}><tbody>
                <tr class="nr-gruppe"><th colspan="5" scope="rowgroup">Folgt aus dem Vergleich der Zustände <span class="still-text">· wird nicht eingegeben</span></th></tr>
                <For each={posten()}>{aenderung}</For></tbody></Show>
              <Show when={leistungen().length}><tbody>
                <tr class="nr-gruppe"><th colspan="5" scope="rowgroup">Leistungen <span class="still-text">· ohne Bauteil, von Hand</span></th></tr>
                <For each={leistungen()}>{leistungZeile}</For></tbody></Show>
            </table>
          </Show>
        </section>; }}</For>
    </Show>
    <Show when={teilung().frei.length || freieLeistungen().length}>
      <section class="nr-raum mn-frei" aria-label="Noch keiner Maßnahme zugeordnet">
        <header class="nr-kopf"><b>Noch keiner Maßnahme zugeordnet</b><span class="still-text">{[teilung().frei.length ? `${teilung().frei.length} ${teilung().frei.length === 1 ? 'Änderung' : 'Änderungen'} in keinem Bereich einer Maßnahme` : '', freieLeistungen().length ? `${freieLeistungen().length} ${freieLeistungen().length === 1 ? 'Leistung' : 'Leistungen'}` : ''].filter(Boolean).join(' · ')}</span></header>
        <table class="tabelle nr-tabelle nr-karten">{spalten}{kopf}
          <Show when={teilung().frei.length}><tbody><For each={teilung().frei}>{aenderung}</For></tbody></Show>
          <Show when={freieLeistungen().length}><tbody>
            <tr class="nr-gruppe"><th colspan="5" scope="rowgroup">Leistungen <span class="still-text">· aus dem Vergleich der Zustände (Rückbau, Gerüst, Anschlüsse) oder von Hand</span></th></tr>
            <For each={freieLeistungen()}>{leistungZeile}</For></tbody></Show>
        </table>
      </section>
    </Show>
    <RaumSchadstoffe version={String(p.fest().version ?? '')} />
  </div>;
}
