// Gebäude und Gebäudeteile, überall dasselbe Zeichen (Entscheidungen T1 und T2 vom 26.12.2026; Matthias, 27.12.2026: „konsequenter ausarbeiten“): ein kleines Haus für ein Gebäude,
// ein Quadrat für einen weiteren Teil, jedes in seiner Farbe. Zu sehen nur, wo eine Version mehr als ein Gebäude oder Teile hat. Zu welchem Teil etwas gehört, rechnet
// module/gebaeudewissen/gebaeudeteile.ts. Dazu das Register: was die Zeichen heißen, über Listen zugleich die Auswahl, welche Teile zu sehen sind.
import { For, Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { einheitVon, einheiten, jeGebaeude, TEILFARBEN, type Einheit } from '../module/gebaeudewissen/gebaeudeteile';
import { gemerkt, geaendert, lebendeMit, sicht } from './unterbau/abgleich';

const OBJEKTE = ['gebaeude', 'gebaeudeteil'];
/** Die Gebäude und Teile einer Version; leer, solange es nur ein Gebäude ohne weitere Teile gibt – dann ist nichts zu unterscheiden. */
export const einheitenVon = (version: unknown): Einheit[] => gemerkt(OBJEKTE, `einheiten:${String(version ?? '')}`, () => { const l = version ? einheiten(lebendeMit('gebaeude', 'version', version), lebendeMit('gebaeudeteil', 'version', version)) : []; return l.length > 1 ? l : []; });
const nachId = (version: unknown): Map<string, Einheit> => gemerkt(OBJEKTE, `einheitJe:${String(version ?? '')}`, () => new Map(einheitenVon(version).map((e) => [e.id, e])));
/** Das Gebäude oder der Teil zu einer Kennung – undefined, wo es nur eines gibt. */
export const einheit = (version: unknown, id: string | null | undefined): Einheit | undefined => (id ? nachId(version).get(id) : undefined);
const nachschlag = (objekt: string, id: string) => sicht[objekt]?.[id];
/** Zu welchem Gebäude oder Teil ein Baustein gehört – undefined, wo es nur eines gibt oder er über mehrere zählt. */
export const einheitZu = (w: Werte): Einheit | undefined => (nachId(w.version).size ? einheit(w.version, einheitVon(w, nachschlag)) : undefined);
/** … einer Zeile: Gebäude und Gebäudeteil sind es selbst. */
const einheitDer = (objekt: string, z: Zeile): Einheit | undefined => (OBJEKTE.includes(objekt) ? einheit(z.werte.version, z.id) : einheitZu(z.werte));

export const teilfarbe = (e: Einheit): string => TEILFARBEN[e.farbe]!;
/** Das farbige Zeichen. `stumm`: der Name steht daneben. */
export const Teilzeichen = (p: { von: Einheit | undefined; stumm?: boolean }) => <Show when={p.von}>{(e) => <span class={`teilzeichen tz-${e().farbe}`} classList={{ gebaeude: !e().teil }} style={{ '--teilfarbe': teilfarbe(e()) }} {...(p.stumm ? { 'aria-hidden': 'true' as const } : { role: 'img', 'aria-label': e().titel, title: e().titel })} />}</Show>;
/** Vor dem Namen eines Bausteins: zu welchem Gebäude oder Teil er gehört. */
export const BausteinTeilzeichen = (p: { objekt: string; zeile: Zeile }) => <Teilzeichen von={einheitDer(p.objekt, p.zeile)} />;
/** In der Karte eines Bausteins: dasselbe in Worten. */
export const GehoertZu = (p: { objekt: string; zeile: Zeile }) => <Show when={einheitDer(p.objekt, p.zeile)}>{(e) => <p class="gehoert-zu klein-text"><span class="still-text">{OBJEKTE.includes(p.objekt) ? 'Zeichen in allen Listen:' : 'Gehört zu:'}</span> <Teilzeichen von={e()} stumm />{e().titel}</p>}</Show>;

/** Das Register: ein Klick auf den Namen zeigt nur diesen Teil, der Haken daneben nimmt ihn zur gemeinsamen Anzeige dazu oder heraus; „alle zeigen“ zeigt wieder alles.
 *  `gewaehlt`: leer = alle. */
export function Register(p: { eintraege: { name: string; von: Einheit | undefined; id: string }[]; gewaehlt: string[]; onWahl: (ids: string[]) => void; klasse?: string }) {
  const an = (id: string) => !p.gewaehlt.length || p.gewaehlt.includes(id);
  const haken = (id: string) => { const jetzt = p.eintraege.map((t) => t.id).filter(an), dann = jetzt.includes(id) ? jetzt.filter((x) => x !== id) : [...jetzt, id];
    if (dann.length) p.onWahl(dann.length === p.eintraege.length ? [] : dann); };
  return <div class={`teilregister ${p.klasse ?? ''}`} role="group" aria-label="Gebäudeteile">
    <For each={p.eintraege}>{(t) => <span class="teilreiter" classList={{ an: an(t.id) }}>
      <input type="checkbox" checked={an(t.id)} aria-label={`${t.name} anzeigen`} onChange={(e) => { haken(t.id); e.currentTarget.checked = an(t.id); }} />
      <button type="button" aria-pressed={p.gewaehlt.length === 1 && p.gewaehlt[0] === t.id} title="nur diesen Teil zeigen" onClick={() => p.onWahl([t.id])}><Teilzeichen von={t.von} stumm />{t.name}</button></span>}</For>
    <Show when={p.gewaehlt.length}><button type="button" class="verweis-knopf klein-text" onClick={() => p.onWahl([])}>alle zeigen</button></Show></div>;
}

// Welche Teile die Listen des Gebäudemodells gerade zeigen – eine Auswahl für alle Listen, bis das Bauportal neu geladen wird
const [auswahl, setAuswahl] = createSignal<string[]>([]);
/** Die gewählten Teile einer Version; leer = alle (auch, wenn die Auswahl zu einer anderen Version gehört). */
export const gewaehlteTeile = (version: unknown): string[] => (auswahl().length ? auswahl().filter((id) => nachId(version).has(id)) : []);
/** Ist ein Baustein mit diesen Werten zu sehen? Was über mehrere Teile zählt, nur wenn alle zu sehen sind. */
export function teilZuSehen(w: Werte): boolean { const l = gewaehlteTeile(w.version); return !l.length || l.includes(einheitZu(w)?.id ?? ''); }
/** Woran die Auswahl hängt – für Listen, die ohne Abhören rechnen. */
export const teilwahlFolgt = (): void => { if (auswahl().length) for (const o of [...OBJEKTE, 'geschoss', 'raum']) geaendert(o); };

/** Einmal über einer Liste: was die Zeichen heißen – und welche Teile zu sehen sind. */
export const Teilwahl = (p: { version: unknown }) => <Show when={einheitenVon(p.version).length}><Register klasse="teillegende" eintraege={jeGebaeude(einheitenVon(p.version)).map((e) => ({ id: e.id, name: e.titel, von: e }))} gewaehlt={gewaehlteTeile(p.version)} onWahl={setAuswahl} /></Show>;
/** … nur die Legende. */
export const Teillegende = (p: { version: unknown }) => <Show when={einheitenVon(p.version).length}><div class="legendenzeile"><span class="objektlegende teillegende" aria-label="Gebäudeteile"><For each={jeGebaeude(einheitenVon(p.version))}>{(e) => <span><Teilzeichen von={e} stumm />{e.titel}</span>}</For></span></div></Show>;
