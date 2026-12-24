// Gebäudemodell, Ansicht „Räume“: „Wohnflächen einlesen“ – ein Eingang wie „Plan einlesen“ (Plan-Dokument: „Wohnflächenberechnung → Räume mit
// Flächen, Stufe B, mit der Datei als Quelle“). Aus der Excel- oder CSV-Datei werden Räume und ihre Flächen als Aussagen mit einem Beleg je
// Datei; Geschosse, die es noch nicht gibt, entstehen mit. Für welchen Zustand die Datei gilt und ob sie der neue Stand einer schon
// eingelesenen ist, wird gefragt wie beim Plan (Entscheidungen von Matthias, 23.12.2026). Ohne KI, ohne eigenen Weg am Server.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { tabelleLesen } from '../kern/tabellendatei';
import { mengeText } from '../kern/werttext';
import { geltung, gibtEs, type Zustand } from '../module/gebaeudewissen/aussagen';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { ebeneVon, wohnflaechenLesen, wohnflaechenPlan, type RaumAngabe } from '../module/gebaeudemodell/wohnflaeche';
import { Auswahlliste } from './baukasten/auswahlliste';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { Dialog } from './baukasten/dialog';
import { alleAussagen, eingabeFuerZustand } from './gebaeudeeingabe';
import { ausfuehrenMehrere, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

const VOR = 'wohnflaeche:';
interface Gelesen { projekt: string; version: string; name: string; kennung: string; raeume: RaumAngabe[] }
const [offen, setOffen] = createSignal<Gelesen | null>(null);

export function wohnflaechenEinlesen(projekt: string, version: string): void {
  dateiWaehlen('.xlsx,.xls,.xlsm,.csv', async (datei) => {
    try {
      const inhalt = new Uint8Array(await datei.arrayBuffer()), t = await tabelleLesen(datei.name, inhalt), raeume = wohnflaechenLesen([t.kopf, ...t.zeilen]);
      if (!raeume.length) { hinweis(`„${datei.name}“: keine Räume mit Fläche gefunden. Gelesen wird eine Liste mit dem Geschoss als Überschrift und je Raum einer Fläche.`, { art: 'fehler' }); return; }
      const summe = [...new Uint8Array(await crypto.subtle.digest('SHA-256', inhalt))].map((x) => x.toString(16).padStart(2, '0')).join('');
      setOffen({ projekt, version, name: datei.name, kennung: VOR + summe.slice(0, 32), raeume });
    } catch (e) { fehlerMelden(e); }
  });
}
export const WohnflaechenFenster = () => <Show when={offen()} keyed>{(g) => <Fenster g={g} />}</Show>;

const flaecheVon = (r: RaumAngabe) => r.grund ?? r.flaeche;
function Fenster(p: { g: Gelesen }) {
  const g = p.g, zu = () => setOffen(null), klein = (t: string) => t.trim().toLowerCase();
  const gebaeude = lebendeMit('gebaeude', 'version', g.version), [haus, setHaus] = createSignal(gebaeude.length === 1 ? gebaeude[0]!.id : '');
  const [zustand, setZustand] = createSignal<Zustand | ''>(''), [loestAb, setLoestAb] = createSignal('');
  // dieselbe Datei noch einmal: derselbe Beleg – nichts wird doppelt gesagt
  const belege = lebendeMit('beleg', 'projekt', g.projekt).filter((b) => String(b.werte.kennung ?? '').startsWith(VOR)), bekannt = belege.find((b) => b.werte.kennung === g.kennung);
  // verglichen wird mit dem, was im gewählten Zustand gilt (ohne Wahl: geplant). Ohne Aussage „gibt es“ zählt ein Baustein als neu – er steht
  // dann erst ab „Geplant“ da.
  const daIm = (o: 'raum' | 'geschoss', x: Zeile) => gibtEs(alleAussagen(o, x.id), x.id, zustand() || 'ziel')?.ja ?? zustand() !== 'bestand';
  const plan = createMemo(() => {
    const geschosse = lebendeMit('geschoss', 'version', g.version).filter((x) => !haus() || x.werte.gebaeude === haus());
    return wohnflaechenPlan(g.raeume, geschosse.map((x) => ({ id: x.id, name: String(x.werte.name ?? ''), ebene: x.werte.ebene == null || x.werte.ebene === '' ? null : Number(x.werte.ebene) })),
      lebendeMit('raum', 'version', g.version).map((r) => { const w = geltung(alleAussagen('raum', r.id), r.id, 'flaeche', zustand() || 'ziel').gilt?.wert ?? r.werte.flaeche;
        return { id: r.id, name: String(r.werte.name ?? ''), geschoss: String(r.werte.geschoss ?? ''), flaeche: w == null ? null : Number(w), da: daIm('raum', r) }; }));
  });
  const zahl = (tun: string) => plan().filter((x) => x.tun === tun).length, ohneGrund = g.raeume.some((r) => r.grund == null);
  const TUN = { neu: 'neu', dazu: 'in diesem Zustand noch nicht', aendern: 'andere Fläche', gleich: 'steht schon da' };
  const uebernehmen = () => {
    const z = zustand();
    if (!gebaeude.length) { hinweis('In dieser Version gibt es noch kein Gebäude – erst eines anlegen.', { art: 'fehler' }); return; }
    if (!haus()) { hinweis('Bitte das Gebäude wählen, zu dem die Räume gehören.', { art: 'fehler' }); return; }
    if (!z) { hinweis('Bitte wählen, für welchen Zustand die Datei gilt.', { art: 'fehler' }); return; }
    const beleg = bekannt?.id ?? neueKennung(), zusammenhang = { projekt: g.projekt, version: g.version }, befehle: Vorlage[] = [];
    if (!bekannt) befehle.push({ objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: g.projekt, quelle: `Wohnflächenberechnung „${g.name}“`, methode: 'plan', stufe: 'B', kennung: g.kennung, ...(loestAb() ? { loest_ab: loestAb() } : {}) } });
    const geschosse = new Map<string, string>(), gesagt = new Set<string>(), oberstes = Math.max(0, ...g.raeume.map((r) => ebeneVon(r.geschoss, 0) ?? 0));
    for (const x of plan()) {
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
    eingabeFuerZustand(z, () => ausfuehrenMehrere(befehle, `Wohnflächen aus „${g.name}“ einlesen`), beleg);
    hinweis(`${neu} ${neu === 1 ? 'Raum' : 'Räume'} neu, ${anders} mit neuer Fläche – „${g.name}“ ist der Beleg.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const karte = (an: boolean, titel: string, text: string, tun: () => void) => (
    <button type="button" role="radio" class="beleg-karte ifc-karte" aria-checked={an} classList={{ aktiv: an }} onClick={tun}><span><b>{titel}</b><br /><small>{text}</small></span></button>);
  return (
    <Dialog titel="Wohnflächen einlesen" unter={g.name} breit onAbbrechen={zu} geaendert={() => !!zustand()}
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
      <p class="feld-titel">{plan().length} {plan().length === 1 ? 'Raum' : 'Räume'}: {[[zahl('neu'), 'neu'], [zahl('dazu'), 'in diesem Zustand noch nicht da'], [zahl('aendern'), 'mit anderer Fläche'], [zahl('gleich'), 'schon so da']].filter(([n]) => n).map((x) => x.join(' ')).join(', ')}</p>
      <div class="wfl-liste"><table class="matrix" aria-label="Räume der Datei"><thead><tr><th>Geschoss</th><th>Raum</th><th class="z">Fläche in m²</th><th>Im Gebäudemodell</th></tr></thead>
        <tbody><For each={plan()}>{(x) => <tr><td>{x.angabe.geschoss}{x.geschoss ? '' : ' (neu)'}</td><td>{x.angabe.name}</td><td class="z">{mengeText(flaecheVon(x.angabe))}</td>
          <td>{TUN[x.tun]}{x.tun === 'aendern' && x.bisher != null ? `, bisher ${mengeText(x.bisher)}` : ''}</td></tr>}</For></tbody></table></div>
      <Show when={ohneGrund}><p class="still-text klein-text">Die Datei nennt nur die Fläche nach Wohnflächenverordnung. Unter Dachschrägen und auf Balkonen ist sie kleiner als der Boden des Raums – dort bitte die Grundfläche nachtragen.</p></Show>
      <p class="still-text klein-text">Räume, die im Gebäudemodell stehen und in der Datei fehlen, bleiben, wie sie sind.</p>
    </Dialog>
  );
}
