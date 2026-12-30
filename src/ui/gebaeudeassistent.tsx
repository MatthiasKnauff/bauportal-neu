// Gebäudemodell, Ansicht „Assistent“ (Entscheidungen von Matthias zum Entwurf „Neuer Assistent“, 22. und 24.12.2026; Konzept, Teil 2, Abschnitt 6: Gebäude
// anlegen · Modell erzeugen · Unsicherheiten erkennen · gezielt rückfragen · Modell verbessern). Fünf Schritte, jeder lässt sich wieder öffnen. Er speichert
// nur Aussagen mit Beleg und Entscheidungen; Bauteile legt allein der Generator am Server an. Die frühere Ansicht „Wissen (Versuch)“ ist darin aufgegangen:
// „alles auf einer Seite“ zeigt sie zusammen.
import { ohneNeubaukosten } from '../module/gebaeudewissen/neubau';
import { For, Match, Show, Switch, createSignal } from 'solid-js';
import { euro0, zahlFest } from '../kern/werttext';
import { LEUTE } from '../module/bauzeitenplan/arbeiten';
import type { Durchstich } from '../module/gebaeudewissen/wand';
import { Abfolgeleiste } from './baukasten/abfolgeleiste';
import type { Mitte } from './baukasten/anpassung';
import { LandeshausFenster } from './landeshaus';
import { holen, merken } from './unterbau/speicher';
import { AnbauTafel } from './wissen/anbau';
import { Angaben } from './wissen/angaben';
import { Anlegen } from './wissen/anlegen';
import { Ergebnis } from './wissen/ergebnis';
import { Rueckfragen, gerundet } from './wissen/fragen';
import { Haus } from './wissen/haus';
import { Entscheidungen, KeineNeubaukosten, NeubauErgebnis, NeubauHaus } from './wissen/neubau';
import { spanne, wissenRechnung, type WissenRechnung } from './wissen/rechnung';
import { Unterlagen } from './wissen/unterlagen';
import { Widersprueche } from './wissen/widersprueche';
import { Teilzeichen as Zeichen, einheit } from './gebaeudeteile';
import { HAUS, Teilregister, teilAnsehen, teilZeigen } from './wissen/teile';
import { Ziel } from './wissen/ziel';
import { Zweck } from './wissen/zweck';

const SCHRITTE = [{ id: 'anlegen', titel: 'Gebäude anlegen' }, { id: 'haus', titel: 'Das Haus' }, { id: 'ziel', titel: 'Zweck und Ziel' }, { id: 'fragen', titel: 'Rückfragen' }, { id: 'ergebnis', titel: 'Ergebnis' }];
/** … und im Neubau: Statt nach dem Bestand zu fragen, ist zu entscheiden. */
const SCHRITTE_NEUBAU = SCHRITTE.map((s) => ({ ...s, titel: { ziel: 'Zweck', fragen: 'Entscheidungen' }[s.id] ?? s.titel }));
/** Der offene Schritt („alles“: alle zusammen auf einer Seite) – gemerkt je Gerät. */
const [schritt, setSchritt] = createSignal(holen('bp_gm_assistent', 'haus'));

/** Neben den Rückfragen: was das Ergebnis gerade ist – jede Antwort macht die Spanne enger. */
function Zwischenstand(p: { e: Durchstich; neubau: boolean }) {
  return <section class="gw-kasten as-stand" aria-label="Ergebnis bisher"><h4>Ergebnis bisher</h4>
    <Show when={p.e.kosten && p.e.kosten.mitte > 0} fallback={<p class="still-text klein-text">Noch keine Kosten – es ist nichts geplant (Schritt 3).</p>}>
      <p class="gw-zeile"><span class="still-text klein-text">Kosten netto, {p.neubau ? 'nicht entschieden' : 'Bestand offen'}</span><br /><b>{spanne(p.e.kosten, (n) => euro0(gerundet(n)))}</b></p>
      <p class="gw-zeile"><span class="still-text klein-text">dazu Preis am Markt</span><br />{spanne(p.e.kostenMarkt, (n) => euro0(gerundet(n)))}</p>
      <p class="gw-zeile"><span class="still-text klein-text">Dauer mit {LEUTE} Leuten</span><br />{spanne(p.e.tage, (n) => zahlFest(Math.ceil(n)))} Arbeitstage</p></Show>
    <Show when={!p.neubau}><p class="gw-zeile"><span class="still-text klein-text">U-Wert Außenwand heute</span><br />{spanne(p.e.uBestand, (n) => zahlFest(n, 2))} W/m²K</p></Show>
    <Show when={p.e.uDachBestand}><p class="gw-zeile"><span class="still-text klein-text">U-Wert Dach heute</span><br />{spanne(p.e.uDachBestand, (n) => zahlFest(n, 2))} W/m²K</p></Show>
    <p class="still-text klein-text">8 von 10 möglichen Fällen liegen in der Spanne.</p></section>;
}

/** Mit einem Anbau oder einer Aufstockung gibt es auch im Bestand etwas zu entscheiden: seine Bauweise, Fenster, Fußboden. */
const AnbauEntscheidungen = (p: { w: WissenRechnung; e: () => Durchstich }) => <Show when={p.w.anbauten().length}><h3 class="as-zwischen">Entscheidungen {p.w.anbauten().every((t) => t.werte.lage === 'aufstockung') ? 'zur Aufstockung' : p.w.aufstockung() ? 'zu Anbau und Aufstockung' : 'zum Anbau'}</h3><Entscheidungen w={p.w} e={p.e} /></Show>;

export function GebaeudeAssistent(p: Mitte) {
  const w: WissenRechnung = wissenRechnung(p), { gebaeude, gebaeudeDa, gebaeudeWaehlen, baujahr, neubau, d, landFenster, setLandFenster, landUebernehmen, geantwortet, warum } = w;
  const ohneKosten = () => ohneNeubaukosten(gebaeude()?.werte);
  const projekt = () => String(p.fest().projekt ?? ''), version = () => String(p.fest().version ?? '');
  // ohne Gebäude oder Baujahr beginnt es immer vorn
  const steht = () => !!gebaeude() && (neubau() || !!baujahr()), hier = () => (steht() ? schritt() : 'anlegen'), alles = () => hier() === 'alles';
  // auf der ersten Seite heißen die Schritte schon nach dem, was dort gerade gewählt ist
  const [gewaehlt, setGewaehlt] = createSignal<boolean | null>(null), schritte = () => ((hier() === 'anlegen' ? gewaehlt() : null) ?? neubau() ? SCHRITTE_NEUBAU : SCHRITTE);
  const gehe = (id: string) => { setSchritt(id); setGewaehlt(null); merken('bp_gm_assistent', id); };
  teilAnsehen.gehe = () => { if (!alles()) gehe('haus'); };
  const weiter = (zurueck: string | null, vor: string | null, text = 'Weiter') => <div class="reihe as-weiter"><Show when={zurueck} keyed>{(z) => <button type="button" class="knopf" onClick={() => gehe(z)}>Zurück</button>}</Show><Show when={vor} keyed>{(v) => <button type="button" class="knopf haupt" onClick={() => gehe(v)}>{text}</button>}</Show></div>;
  const mitErgebnis = (inhalt: (e: () => Durchstich) => unknown) => <Show when={d()} fallback={<p class="still-text gw-zeile">{warum()}</p>}>{(e) => <>{inhalt(e)}</>}</Show>;
  return <div class="gw" classList={{ breit: hier() === 'fragen' }}>
    <div class="as-kopf"><div class="as-abfolge"><Abfolgeleiste eingebettet schritte={schritte()} aktiv={hier()} bisher={!steht()} onWahl={gehe} /></div>
      <Show when={steht()}><button type="button" class="verweis-knopf klein-text" aria-pressed={alles()} onClick={() => gehe(alles() ? 'haus' : 'alles')}>{alles() ? 'Schritt für Schritt' : 'alles auf einer Seite'}</button></Show></div>
    <Show when={gebaeudeDa().length > 1 || (gebaeudeDa().length && !gebaeude())}><div class="wahl-chips" role="radiogroup" aria-label="Gebäude"><For each={gebaeudeDa()}>{(g) =>
      <button type="button" role="radio" aria-checked={gebaeude()?.id === g.id} classList={{ aktiv: gebaeude()?.id === g.id }} onClick={() => gebaeudeWaehlen(g.id)}><Zeichen von={einheit(version(), g.id)} stumm />{String(g.werte.name ?? '') || 'Gebäude'}</button>}</For></div></Show>
    <Show when={landFenster() && gebaeude()}><LandeshausFenster projekt={projekt()} dachform={geantwortet('dachform') ? String(geantwortet('dachform')!.werte.wort) : String(gebaeude()!.werte.dachform ?? '')} onZu={() => setLandFenster(false)} onWahl={landUebernehmen} /></Show>
    <Show when={!alles()} fallback={<Show when={!neubau()} fallback={<><Zweck w={w} />{mitErgebnis((e) => <><NeubauHaus w={w} e={e} /><Show when={!ohneKosten()}><Entscheidungen w={w} e={e} /><NeubauErgebnis w={w} e={e} /></Show></>)}</>}><Angaben w={w} /><Zweck w={w} /><Ziel w={w} />{mitErgebnis((e) => <><Haus w={w} e={e} /><Rueckfragen w={w} e={e} /><Widersprueche w={w} /><Unterlagen w={w} /><AnbauEntscheidungen w={w} e={e} /><Ergebnis w={w} e={e} /></>)}</Show>}>
      <Switch>
        <Match when={hier() === 'anlegen'}><Show when={gebaeude()?.id ?? 'neu'} keyed>{(_id) => <Anlegen w={w} projekt={projekt()} version={version()} onFertig={() => gehe('haus')} onNeubau={setGewaehlt} />}</Show></Match>
        <Match when={hier() === 'haus'}>{mitErgebnis((e) => <Show when={!neubau()} fallback={<NeubauHaus w={w} e={e} />}><Teilregister w={w} /><Show when={teilZeigen(HAUS)}><Haus w={w} e={e} /></Show><AnbauTafel w={w} e={e} /></Show>)}{weiter('anlegen', 'ziel', 'Weiter: Wofür brauchst du es?')}</Match>
        <Match when={hier() === 'ziel'}><Zweck w={w} /><Show when={!neubau()}><Ziel w={w} /></Show>{weiter('haus', 'fragen', neubau() ? 'Weiter zu den Entscheidungen' : 'Weiter zu den Rückfragen')}</Match>
        <Match when={hier() === 'fragen'}><div class="as-zwei"><div>{mitErgebnis((e) => <Show when={!neubau()} fallback={<Show when={!ohneKosten()} fallback={<KeineNeubaukosten />}><Entscheidungen w={w} e={e} /></Show>}><Rueckfragen w={w} e={e} /><Widersprueche w={w} /><Unterlagen w={w} /><AnbauEntscheidungen w={w} e={e} /></Show>)}
          <Show when={!neubau()}><details class="as-weitere"><summary>Weitere Angaben – alles, was du über das Haus weißt</summary><Angaben w={w} /></details></Show></div>
          <div><Show when={!ohneKosten() && d()}>{(e) => <Zwischenstand e={e()} neubau={neubau()} />}</Show></div></div>{weiter('ziel', 'ergebnis', 'Zum Ergebnis')}</Match>
        <Match when={hier() === 'ergebnis'}>{mitErgebnis((e) => <Show when={!neubau()} fallback={<Show when={!ohneKosten()} fallback={<KeineNeubaukosten />}><NeubauErgebnis w={w} e={e} /></Show>}><Ergebnis w={w} e={e} /></Show>)}{weiter('fragen', null)}</Match>
      </Switch>
    </Show>
  </div>;
}
