// Gebäudemodell, Ansicht „Räume“: „Wohnflächen einlesen“ – ein Eingang wie „Plan einlesen“ (Plan-Dokument: „Wohnflächenberechnung → Räume mit
// Flächen, Stufe B, mit der Datei als Quelle“). Aus der Excel- oder CSV-Datei werden Räume und ihre Flächen als Aussagen mit einem Beleg je
// Datei; Geschosse, die es noch nicht gibt, entstehen mit. Für welchen Zustand die Datei gilt und ob sie der neue Stand einer schon
// eingelesenen ist, wird gefragt wie beim Plan (Entscheidungen von Matthias, 23.12.2026). Excel und CSV ohne KI. Ist die KI an, liest sie auch einen
// Grundriss oder eine Liste als PDF oder Scan (27.12.2026, Plan-Dokument, Phase 6): Dann gilt nur, was angehakt ist – vorgewählt ist nichts.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { tabelleLesen } from '../kern/tabellendatei';
import { mengeText } from '../kern/werttext';
import { geltung, gibtEs, type Zustand } from '../module/gebaeudewissen/aussagen';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { ebeneVon, raeumePruefen, wohnflaechenLesen, wohnflaechenPlan, type RaumAngabe } from '../module/gebaeudemodell/wohnflaeche';
import { Auswahlliste } from './baukasten/auswahlliste';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { Dialog } from './baukasten/dialog';
import { kiAn } from './baukasten/ki';
import { DOKUMENTE } from './dateilesen';
import { alleAussagen, eingabeFuerZustand } from './gebaeudeeingabe';
import { unterlageLesen } from './kiunterlage';
import { ausfuehrenMehrere, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

const VOR = 'wohnflaeche:', TABELLEN = '.xlsx,.xls,.xlsm,.csv';
/** Geschosse zur Wahl, wenn die Datei keins nennt – neben denen, die schon dastehen. */
const UEBLICH = ['Kellergeschoss', 'Erdgeschoss', '1. Obergeschoss', '2. Obergeschoss', '3. Obergeschoss', 'Dachgeschoss'];
interface Gelesen { projekt: string; version: string; name: string; kennung: string; raeume: RaumAngabe[]; /** von der KI gelesen: was dazu zu sagen ist */ ki?: { verworfen: number; ocr: string; gekuerzt: boolean } }
const [offen, setOffen] = createSignal<Gelesen | null>(null);

export function wohnflaechenEinlesen(projekt: string, version: string): void {
  const mitKi = kiAn(projekt);
  dateiWaehlen(`${TABELLEN}${mitKi ? `,${DOKUMENTE}` : ''}`, async (datei) => {
    try {
      const inhalt = new Uint8Array(await datei.arrayBuffer()), summe = [...new Uint8Array(await crypto.subtle.digest('SHA-256', inhalt))].map((x) => x.toString(16).padStart(2, '0')).join(''), g = { projekt, version, name: datei.name, kennung: VOR + summe.slice(0, 32) };
      if (!TABELLEN.split(',').some((e) => datei.name.toLowerCase().endsWith(e))) {
        const u = await unterlageLesen<unknown>(datei, 'raeume_lesen', (teil) => teil, projekt); if (!u) return;
        const { raeume, verworfen } = raeumePruefen(u.antworten, u.text);
        if (!raeume.length) { hinweis(`„${datei.name}“: Die KI hat keine Räume mit Fläche gefunden. Sie liest nur Text – die Flächen müssen im Grundriss stehen.`, { art: 'fehler' }); return; }
        setOffen({ ...g, raeume, ki: { verworfen, ocr: u.ocr, gekuerzt: u.gekuerzt } }); return;
      }
      const t = await tabelleLesen(datei.name, inhalt), raeume = wohnflaechenLesen([t.kopf, ...t.zeilen]);
      if (!raeume.length) { hinweis(`„${datei.name}“: keine Räume mit Fläche gefunden. Gelesen wird eine Liste mit dem Geschoss als Überschrift und je Raum einer Fläche.`, { art: 'fehler' }); return; }
      setOffen({ ...g, raeume });
    } catch (e) { fehlerMelden(e); }
  });
}
export const WohnflaechenFenster = () => <Show when={offen()} keyed>{(g) => <Fenster g={g} />}</Show>;

const flaecheVon = (r: RaumAngabe) => r.grund ?? r.flaeche;
function Fenster(p: { g: Gelesen }) {
  const g = p.g, zu = () => setOffen(null), klein = (t: string) => t.trim().toLowerCase();
  const gebaeude = lebendeMit('gebaeude', 'version', g.version), [haus, setHaus] = createSignal(gebaeude.length === 1 ? gebaeude[0]!.id : '');
  const [zustand, setZustand] = createSignal<Zustand | ''>(''), [loestAb, setLoestAb] = createSignal('');
  // von der KI gelesen: Es gilt nur, was angehakt ist; nennt die Datei zu Räumen kein Geschoss, wird es hier gewählt
  const [an, setAn] = createSignal<ReadonlySet<number>>(new Set()), [ohneOrt, setOhneOrt] = createSignal(''), ortFehlt = g.raeume.some((r) => !r.geschoss) && !!g.ki;
  const raeume = createMemo(() => g.raeume.map((r) => (r.geschoss || !ohneOrt() ? r : { ...r, geschoss: ohneOrt() }))), gewaehlt = () => plan().filter((_, i) => !g.ki || an().has(i));
  const haken = (i: number, ja: boolean) => setAn((s) => { const n = new Set(s); if (ja) n.add(i); else n.delete(i); return n; });
  const orte = () => { const da = lebendeMit('geschoss', 'version', g.version).filter((x) => !haus() || x.werte.gebaeude === haus()).sort((x, y) => Number(x.werte.ebene) - Number(y.werte.ebene)).map((x) => String(x.werte.name ?? '')).filter(Boolean); return [...new Set(da.length ? da : UEBLICH)]; };
  // dieselbe Datei noch einmal: derselbe Beleg – nichts wird doppelt gesagt
  const belege = lebendeMit('beleg', 'projekt', g.projekt).filter((b) => String(b.werte.kennung ?? '').startsWith(VOR)), bekannt = belege.find((b) => b.werte.kennung === g.kennung);
  // verglichen wird mit dem, was im gewählten Zustand gilt (ohne Wahl: geplant). Ohne Aussage „gibt es“ zählt ein Baustein als neu – er steht
  // dann erst ab „Geplant“ da.
  const daIm = (o: 'raum' | 'geschoss', x: Zeile) => gibtEs(alleAussagen(o, x.id), x.id, zustand() || 'ziel')?.ja ?? zustand() !== 'bestand';
  const plan = createMemo(() => {
    const geschosse = lebendeMit('geschoss', 'version', g.version).filter((x) => !haus() || x.werte.gebaeude === haus());
    return wohnflaechenPlan(raeume(), geschosse.map((x) => ({ id: x.id, name: String(x.werte.name ?? ''), ebene: x.werte.ebene == null || x.werte.ebene === '' ? null : Number(x.werte.ebene) })),
      lebendeMit('raum', 'version', g.version).map((r) => { const w = geltung(alleAussagen('raum', r.id), r.id, 'flaeche', zustand() || 'ziel').gilt?.wert ?? r.werte.flaeche;
        return { id: r.id, name: String(r.werte.name ?? ''), geschoss: String(r.werte.geschoss ?? ''), flaeche: w == null ? null : Number(w), da: daIm('raum', r) }; }));
  });
  const zahl = (tun: string) => gewaehlt().filter((x) => x.tun === tun).length, ohneGrund = g.raeume.some((r) => r.grund == null);
  const TUN = { neu: 'neu', dazu: 'in diesem Zustand noch nicht', aendern: 'andere Fläche', gleich: 'steht schon da' };
  const uebernehmen = () => {
    const z = zustand();
    if (!gebaeude.length) { hinweis('In dieser Version gibt es noch kein Gebäude – erst eines anlegen.', { art: 'fehler' }); return; }
    if (!haus()) { hinweis('Bitte das Gebäude wählen, zu dem die Räume gehören.', { art: 'fehler' }); return; }
    if (!z) { hinweis('Bitte wählen, für welchen Zustand die Datei gilt.', { art: 'fehler' }); return; }
    if (g.ki && !gewaehlt().length) { hinweis('Bitte anhaken, welche Räume stimmen.', { art: 'fehler' }); return; }
    if (gewaehlt().some((x) => g.ki && !x.angabe.geschoss)) { hinweis('Bitte wählen, in welchem Geschoss die Räume liegen.', { art: 'fehler' }); return; }
    const beleg = bekannt?.id ?? neueKennung(), zusammenhang = { projekt: g.projekt, version: g.version }, befehle: Vorlage[] = [];
    if (!bekannt) befehle.push({ objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: g.projekt, quelle: g.ki ? `Räume aus „${g.name}“` : `Wohnflächenberechnung „${g.name}“`, ...(g.ki ? { von_ki: true } : {}), methode: 'plan', stufe: 'B', kennung: g.kennung, ...(loestAb() ? { loest_ab: loestAb() } : {}) } });
    const geschosse = new Map<string, string>(), gesagt = new Set<string>(), oberstes = Math.max(0, ...raeume().map((r) => ebeneVon(r.geschoss, 0) ?? 0));
    for (const x of gewaehlt()) {
      const name = x.angabe.geschoss || 'ohne Geschoss'; let geschoss = x.geschoss ?? geschosse.get(klein(name));
      if (!geschoss) { geschoss = neueKennung(); geschosse.set(klein(name), geschoss); const ebene = ebeneVon(name, oberstes);
        befehle.push({ objekt: 'geschoss', art: 'anlegen', objektId: geschoss, werte: { ...zusammenhang, gebaeude: haus(), name, ...(ebene === null ? {} : { ebene }) } }); }
      // ein Geschoss oder Raum, den es in diesem Zustand noch nicht gibt: Die Datei sagt, dass es ihn gibt („Zustand“ leer = im gewählten Zustand)
      // – ein Geschoss, das der Generator aus den Angaben zum Gebäude führt, steht schon da: Die Räume hängen sich daran, sein Zustand folgt den Angaben
      else if (x.geschoss && !gesagt.has(x.geschoss) && !istGefuehrt(sicht.geschoss?.[x.geschoss]?.werte.kennung) && !daIm('geschoss', lebendeMit('geschoss', 'version', g.version).find((y) => y.id === x.geschoss)!)) { gesagt.add(x.geschoss); befehle.push({ objekt: 'geschoss', art: 'aendern', objektId: x.geschoss, werte: { zustand: '' } }); }
      if (x.tun === 'neu') befehle.push({ objekt: 'raum', art: 'anlegen', objektId: neueKennung(), werte: { ...zusammenhang, geschoss, name: x.angabe.name, flaeche: flaecheVon(x.angabe) } });
      else if (x.tun !== 'gleich') befehle.push({ objekt: 'raum', art: 'aendern', objektId: x.raum!, werte: { ...(x.tun === 'dazu' ? { zustand: '' } : {}), flaeche: flaecheVon(x.angabe) } });
    }
    const neu = zahl('neu'), anders = zahl('dazu') + zahl('aendern');
    zu();
    if (!befehle.some((b) => b.objekt !== 'beleg')) { hinweis('Alle Räume stehen schon mit diesen Flächen im Gebäudemodell.'); return; }
    eingabeFuerZustand(z, () => ausfuehrenMehrere(befehle, `Wohnflächen aus „${g.name}“ einlesen`), beleg, !!g.ki);
    hinweis(`${neu} ${neu === 1 ? 'Raum' : 'Räume'} neu, ${anders} mit neuer Fläche – „${g.name}“ ist der Beleg.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const karte = (an: boolean, titel: string, text: string, tun: () => void) => (
    <button type="button" role="radio" class="beleg-karte ifc-karte" aria-checked={an} classList={{ aktiv: an }} onClick={tun}><span><b>{titel}</b><br /><small>{text}</small></span></button>);
  return (
    <Dialog titel="Wohnflächen einlesen" unter={g.name} breit onAbbrechen={zu} geaendert={() => !!zustand() || an().size > 0}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={uebernehmen}>Übernehmen</button></>}>
      <Show when={gebaeude.length > 1}><label class="rh-feld"><span>Gebäude</span><Auswahlliste titel="Gebäude" wert={haus()} platzhalter="Gebäude wählen …" onWert={(w) => setHaus(w ?? '')} optionen={gebaeude.map((x) => ({ wert: x.id, titel: String(x.werte.name ?? '') }))} /></label></Show>
      <p class="feld-titel">Für welchen Zustand gilt die Datei?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Zustand">
        {karte(zustand() === 'bestand', 'Bestand heute', 'So sind die Räume jetzt.', () => setZustand('bestand'))}
        {karte(zustand() === 'ziel', 'Geplanter Zustand', 'So sollen die Räume werden.', () => setZustand('ziel'))}
      </div>
      <Show when={!bekannt} fallback={<p class="still-text">Genau diese Datei wurde schon eingelesen – es wird nur übernommen, was noch fehlt.</p>}>
        <Show when={belege.length}><p class="feld-titel">Ist das ein neuer Stand einer schon eingelesenen Datei?</p>
          <div class="beleg-wahl" role="radiogroup" aria-label="Stand">
            <For each={belege}>{(b) => karte(loestAb() === b.id, `Neuer Stand von „${String(b.werte.quelle ?? '')}“`, 'Ihre Flächen gelten dann als überholt.', () => setLoestAb(b.id))}</For>
            {karte(loestAb() === '', 'Eine weitere Datei', 'Beide Dateien stehen nebeneinander.', () => setLoestAb(''))}
          </div></Show>
      </Show>
      <Show when={ortFehlt}><label class="rh-feld"><span>Geschoss der Räume, zu denen die Datei keins nennt</span><Auswahlliste titel="Geschoss" wert={ohneOrt()} platzhalter="Geschoss wählen …" onWert={(w) => setOhneOrt(w ?? '')} optionen={orte().map((x) => ({ wert: x, titel: x }))} /></label></Show>
      <Show when={g.ki}><p class="still-text klein-text">Von der KI gelesen: Vergleiche mit der Datei und hake an, was stimmt. Nur das wird übernommen.</p></Show>
      <p class="feld-titel">{g.ki ? `${gewaehlt().length} von ${plan().length} Räumen angehakt, ${mengeText(Math.round(gewaehlt().reduce((s, x) => s + flaecheVon(x.angabe), 0) * 100) / 100)} m²` : `${plan().length} ${plan().length === 1 ? 'Raum' : 'Räume'}`}{gewaehlt().length ? ': ' : ''}{[[zahl('neu'), 'neu'], [zahl('dazu'), 'in diesem Zustand noch nicht da'], [zahl('aendern'), 'mit anderer Fläche'], [zahl('gleich'), 'schon so da']].filter(([n]) => n).map((x) => x.join(' ')).join(', ')}</p>
      <div class="wfl-liste"><table class="matrix" aria-label="Räume der Datei"><thead><tr><Show when={g.ki}><th><input type="checkbox" aria-label="alle Räume" checked={an().size === g.raeume.length} onChange={(e) => setAn(e.currentTarget.checked ? new Set(g.raeume.map((_, i) => i)) : new Set<number>())} /></th></Show><th>Geschoss</th><th>Raum</th><th class="z">Fläche in m²</th><th>Im Gebäudemodell</th></tr></thead>
        <tbody><For each={plan()}>{(x, i) => <tr><Show when={g.ki}><td><input type="checkbox" aria-label={`${x.angabe.name} ${mengeText(flaecheVon(x.angabe))} m²`} checked={an().has(i())} onChange={(e) => haken(i(), e.currentTarget.checked)} /></td></Show><td>{x.angabe.geschoss || '–'}{x.geschoss || !x.angabe.geschoss ? '' : ' (neu)'}</td><td>{x.angabe.name}</td><td class="z">{mengeText(flaecheVon(x.angabe))}</td>
          <td>{TUN[x.tun]}{x.tun === 'aendern' && x.bisher != null ? `, bisher ${mengeText(x.bisher)}` : ''}</td></tr>}</For></tbody></table></div>
      <Show when={g.ki}>{(k) => <>
        <Show when={k().verworfen}><p class="still-text klein-text">{k().verworfen === 1 ? 'Ein Raum, den die KI genannt hat, fehlt hier: Sein Name oder seine Fläche steht' : `${k().verworfen} Räume, die die KI genannt hat, fehlen hier: Ihr Name oder ihre Fläche steht`} so nicht in der Datei.</p></Show>
        <Show when={k().ocr}><p class="still-text klein-text">{k().ocr}</p></Show>
        <Show when={k().gekuerzt}><p class="gw-warn">Die Datei ist sehr lang – gelesen ist nur ihr Anfang.</p></Show></>}</Show>
      <Show when={ohneGrund}><p class="still-text klein-text">{g.ki ? 'Nennt die Datei Wohnflächen, sind sie' : 'Die Datei nennt nur die Fläche nach Wohnflächenverordnung. Sie ist'} unter Dachschrägen und auf Balkonen kleiner als der Boden des Raums – dort bitte die Grundfläche nachtragen.</p></Show>
      <p class="still-text klein-text">Räume, die im Gebäudemodell stehen und in der Datei fehlen, bleiben, wie sie sind.</p>
    </Dialog>
  );
}
