// Übernahme – ein Fenster für alle Quellen: IFC-Datei, GAEB oder Katalog → Vorschau, was sich ändern
// würde → Übernehmen. Nichts ändert sich ohne Bestätigung; die Übernahme ist ein Vorgang (alles oder nichts).
import { For, Show, createSignal } from 'solid-js';
import { modell, ruf } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { spaltenZiehbar } from './baukasten/spalten';
import type { Geloescht, Vorschau } from '../kern/antworten';
import { datumText } from '../kern/datum';
export type { Vorschau };

interface Quelle { titel: string; wartetext: string; fertig: string; zurueck?: () => void; danach?: () => void }
type Lage = { art: 'liest' } | { art: 'vorschau'; v: Vorschau } | { art: 'uebernimmt' } | { art: 'fehler'; text: string };
const [stand, setStand] = createSignal<(Quelle & { lage: Lage }) | null>(null);

/** Holt die Vorschau einer Quelle und zeigt sie (null: Die Quelle fragt erst noch etwas in ihrem eigenen Fenster); „Übernehmen“ führt sie aus. */
export async function vorschauZeigen(q: Quelle, holen: () => Promise<Vorschau | null>): Promise<void> {
  setStand({ ...q, lage: { art: 'liest' } });
  try { const v = await holen(); setStand(v ? { ...q, lage: { art: 'vorschau', v } } : null); }
  catch (e) { setStand({ ...q, lage: { art: 'fehler', text: (e as Error).message } }); }
}

// IFC einlesen (Entscheidungen von Matthias, 23.12.2026): erst die Datei lesen, dann fragen – für welchen Zustand gilt sie, zeigt sie das
// ganze Gebäude, ist sie der neue Stand einer schon eingelesenen (mit Vorschlag nach den Kennungen in der Datei) –, dann die Vorschau.
interface IfcGelesen { projekt: string; version: string; name: string; token: string; bekannt: boolean; staende: { beleg: string; quelle: string; datum: string; anteil: number; zustand: string; gebaeude: string }[]; gebaeude: { id: string; name: string }[]; gehoertZu: string }
const [ifcWahl, setIfcWahl] = createSignal<IfcGelesen | null>(null);
export function ifcEinlesen(projekt: string, version: string): void {
  dateiWaehlen('.ifc', (datei) => void ruf<Omit<IfcGelesen, 'projekt' | 'version' | 'name'>>(`/api/gebaeudemodell/ifc/lesen?projekt=${projekt}&version=${version}&name=${encodeURIComponent(datei.name)}`, datei)
    .then((r) => setIfcWahl({ projekt, version, name: datei.name, ...r }), fehlerMelden));
}
type Einlesewahl = Record<string, unknown>;
const [geloeschtes, setGeloeschtes] = createSignal<{ name: string; wahl: Einlesewahl; liste: Geloescht[] } | null>(null);
/** Die Vorschau – oder vorher die Frage nach dem, was von Hand gelöscht wurde und die Datei wieder zeigt (Entscheidung 26.12.2026: jedes Mal fragen). */
function ifcVorschau(name: string, wahl: Einlesewahl): void {
  void vorschauZeigen({ titel: `IFC einlesen – ${name}`, wartetext: 'Die Datei wird mit dem Gebäudemodell verglichen. Bei großen Dateien dauert das einen Moment …', fertig: `„${name}“ ist ins Gebäudemodell übernommen.` },
    async () => { const r = await ruf<Vorschau | { geloescht: Geloescht[] }>('/api/gebaeudemodell/ifc/vorschau', wahl); if (!('geloescht' in r)) return r; setGeloeschtes({ name, wahl, liste: r.geloescht }); return null; });
}
function GeloeschtesFenster(p: { g: { name: string; wahl: Einlesewahl; liste: Geloescht[] } }) {
  const [antwort, setAntwort] = createSignal<Record<string, 'weg' | 'holen'>>({}), offen = () => p.g.liste.filter((x) => !antwort()[x.kennung]).length;
  const alle = (w: 'weg' | 'holen') => setAntwort(Object.fromEntries(p.g.liste.map((x) => [x.kennung, w]))), mit = (w: 'weg' | 'holen') => p.g.liste.filter((x) => antwort()[x.kennung] === w).map((x) => x.kennung);
  const zu = () => setGeloeschtes(null), weiter = () => { const { name, wahl } = p.g, mehr = { weg: mit('weg'), holen: mit('holen') }; zu(); ifcVorschau(name, { ...wahl, ...mehr }); };
  return (
    <Dialog titel="Von Hand gelöscht – im Plan wieder da" unter={p.g.name} breit onAbbrechen={zu} geaendert={() => Object.keys(antwort()).length > 0}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" disabled={offen() > 0} title={offen() ? `Noch ${offen()} ohne Antwort` : undefined} onClick={weiter}>Weiter zur Vorschau</button></>}>
      <p class="still-text">{p.g.liste.length === 1 ? 'Diesen Eintrag hast du oder jemand aus dem Büro gelöscht.' : `Diese ${p.g.liste.length} Einträge hat jemand aus dem Büro gelöscht.`} Der Plan zeigt {p.g.liste.length === 1 ? 'ihn' : 'sie'} noch. Was soll gelten?</p>
      <Show when={p.g.liste.length > 1}><p><button type="button" class="knopf klein" onClick={() => alle('weg')}>Alle bleiben weg</button> <button type="button" class="knopf klein" onClick={() => alle('holen')}>Alle wieder holen</button></p></Show>
      <table ref={spaltenZiehbar('uebernahme.geloescht')} class="matrix vorschau-tabelle">
        <thead><tr><th>Eintrag</th><th>Geschoss</th><th>Menge</th><th>Was soll gelten?</th></tr></thead>
        <tbody><For each={p.g.liste}>{(x) => <tr><th scope="row">{x.name}<Show when={x.objekt === 'raum'}> <small>Raum</small></Show></th><td>{x.geschoss || '–'}</td><td>{x.menge == null ? '–' : `${x.menge.toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${x.einheit === 'm2' ? 'm²' : x.einheit === 'm3' ? 'm³' : x.einheit}`}</td>
          <td><div class="wahl-chips" role="radiogroup" aria-label={x.name}><For each={[['weg', 'bleibt weg'], ['holen', 'wieder holen']] as const}>{([w, titel]) => <button type="button" role="radio" classList={{ aktiv: antwort()[x.kennung] === w }} aria-checked={antwort()[x.kennung] === w} onClick={() => setAntwort({ ...antwort(), [x.kennung]: w })}>{titel}</button>}</For></div></td></tr>}</For></tbody>
      </table>
    </Dialog>);
}
function IfcWahlFenster(p: { g: IfcGelesen }) {
  const [zustand, setZustand] = createSignal<'' | 'bestand' | 'ziel'>(''), [umfang, setUmfang] = createSignal<'' | 'ganz' | 'teil'>('');
  // Vorschlag: die Datei, aus der das meiste schon stammt – aber nur, wenn sie für denselben Zustand eingelesen wurde (die Planung ist nicht
  // der neue Stand des Bestandsplans, auch bei gleichen Kennungen)
  const vorschlag = () => p.g.staende.find((s) => s.anteil >= 0.5 && s.zustand === zustand())?.beleg ?? '';
  const [gewaehlt, setStand2] = createSignal<string | null>(null), stand = () => gewaehlt() ?? vorschlag();
  // Zu welchem Gebäude gehört die Datei? Gefragt wird nur, wenn es nicht klar ist (Entscheidung 24.12.2026) – ein neuer Stand gehört zu dem des bisherigen, eine
  // schon eingelesene Datei zu dem, das sie zeigt
  const [gewaehltesGebaeude, setGebaeude] = createSignal(p.g.gehoertZu);
  const vomStand = () => (p.g.bekannt ? p.g.gehoertZu : p.g.staende.find((s) => s.beleg === stand())?.gebaeude ?? ''), gebaeude = () => vomStand() || gewaehltesGebaeude();
  const zu = () => setIfcWahl(null);
  const weiter = () => {
    if (!zustand() || !umfang()) { hinweis('Bitte wählen, für welchen Zustand die Datei gilt und ob sie das ganze Gebäude zeigt.', { art: 'fehler' }); return; }
    if (p.g.gebaeude.length && !gebaeude()) { hinweis('Bitte wählen, zu welchem Gebäude die Datei gehört.', { art: 'fehler' }); return; }
    const g = p.g, wahl = { gebaeude: gebaeude(), projekt: g.projekt, version: g.version, token: g.token, zustand: zustand(), umfang: umfang(), loestAb: g.bekannt ? null : stand() || null };
    zu();
    ifcVorschau(g.name, wahl);
  };
  const karte = (an: boolean, titel: string, text: string, tun: () => void) => (
    <button type="button" role="radio" class="beleg-karte ifc-karte" aria-checked={an} classList={{ aktiv: an }} onClick={tun}><span><b>{titel}</b><br /><small>{text}</small></span></button>);
  return (
    <Dialog titel="Plan einlesen" unter={p.g.name} onAbbrechen={zu} geaendert={() => !!zustand() || !!umfang()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={weiter}>Weiter zur Vorschau</button></>}>
      <p class="feld-titel">Für welchen Zustand gilt die Datei?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Zustand">
        {karte(zustand() === 'bestand', 'Bestand heute', 'So steht das Gebäude jetzt da.', () => setZustand('bestand'))}
        {karte(zustand() === 'ziel', 'Geplanter Zustand', 'So soll das Gebäude werden.', () => setZustand('ziel'))}
      </div>
      <p class="feld-titel">Was zeigt die Datei?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Umfang">
        {karte(umfang() === 'ganz', 'Das ganze Gebäude', 'Im geplanten Zustand gilt: Was im Bestand steht und hier fehlt, wird abgebrochen.', () => setUmfang('ganz'))}
        {karte(umfang() === 'teil', 'Nur einen Teil', 'Zum Beispiel einen Anbau oder ein Geschoss. Was hier fehlt, bleibt.', () => setUmfang('teil'))}
      </div>
      <Show when={!p.g.bekannt} fallback={<p class="still-text">Genau diese Datei wurde schon eingelesen – es wird nur übernommen, was noch fehlt.</p>}>
        <p class="feld-titel">Ist das ein neuer Stand einer schon eingelesenen Datei?</p>
        <div class="beleg-wahl" role="radiogroup" aria-label="Stand">
          <For each={p.g.staende}>{(s) => karte(stand() === s.beleg, `Neuer Stand von „${s.quelle}“`,
            `${s.datum ? `eingelesen am ${datumText(s.datum)} · ` : ''}${Math.round(s.anteil * 100)} % von dem, was diese Datei zeigt, stammt schon daraus${s.beleg === vorschlag() ? ' – Vorschlag' : ''}${s.zustand ? ` · eingelesen für „${s.zustand === 'bestand' ? 'Bestand heute' : 'Geplanter Zustand'}“` : ''}. Was sich geändert hat, steht danach neu daneben; was fehlt, wird entfernt (zurückholbar).`, () => setStand2(s.beleg))}</For>
          {karte(stand() === '', 'Eine weitere Datei', 'Kein neuer Stand: Die Datei kommt dazu, nichts wird entfernt.', () => setStand2(''))}
        </div>
      </Show>
      <Show when={p.g.gebaeude.length && !vomStand()}>
        <p class="feld-titel">Zu welchem Gebäude gehört die Datei?</p>
        <div class="beleg-wahl" role="radiogroup" aria-label="Gebäude">
          <For each={p.g.gebaeude}>{(x) => karte(gebaeude() === x.id, x.name, x.id === p.g.gehoertZu ? 'Vorschlag – nach den Kennungen in der Datei.' : 'Schon im Gebäudemodell.', () => setGebaeude(x.id))}</For>
          {karte(gebaeude() === 'neu', 'Ein weiteres Gebäude', 'Es kommt neu dazu.', () => setGebaeude('neu'))}
        </div>
      </Show>
    </Dialog>
  );
}

/** GAEB einlesen: ohne LV ein neues LV (X81–X83/X86), mit LV der Abgleich – oder ein Angebot (X84) bzw. Nebenangebot (X85) zu diesem LV. */
export const GAEB = '.x83,.x84,.x85,.x86,.x81,.x82,.xml,.p83,.p84,.p85,.p86,.p81,.p82,.X83,.X84,.X85,.X86,.P83,.P84,.P85,.P86';
export function gaebEinlesen(projekt: string, lv?: string): void {
  dateiWaehlen(GAEB, (datei) => gaebDatei(projekt, lv, datei));
}
/** Eine schon gewählte (oder ins LV gezogene) GAEB-Datei lesen. */
export function gaebDatei(projekt: string, lv: string | undefined, datei: File): void {
  void vorschauZeigen({ titel: `GAEB einlesen – ${datei.name}`, wartetext: 'Die Datei wird gelesen und mit dem Projekt verglichen …', fertig: `„${datei.name}“ ist übernommen.` },
      () => ruf<Vorschau>(`/api/ava/gaeb/vorschau?projekt=${projekt}${lv ? `&lv=${lv}` : ''}&datei=${encodeURIComponent(datei.name)}`, datei));   // der Dateiname wird die Herkunft der Positionen
}

export function Uebernahmefenster() {
  const zu = () => setStand(null);
  const uebernehmen = async (q: Quelle, v: Vorschau) => {
    setStand({ ...q, lage: { art: 'uebernimmt' } });
    try { await ruf('/api/uebernehmen', { token: v.token }); zu(); hinweis(q.fertig); q.danach?.(); }
    catch (e) { setStand({ ...q, lage: { art: 'fehler', text: (e as Error).message } }); }
  };
  return (<>
    <Show when={ifcWahl()} keyed>{(g) => <IfcWahlFenster g={g} />}</Show>
    <Show when={geloeschtes()} keyed>{(g) => <GeloeschtesFenster g={g} />}</Show>
    <Show when={stand()}>{(s) => (
      <Dialog titel={s().titel} breit onAbbrechen={s().lage.art === 'liest' || s().lage.art === 'uebernimmt' ? undefined : zu}
        knoepfe={(() => { const x = s(); const l = x.lage; return l.art === 'vorschau'
          ? <><button class="knopf" onClick={zu}>Abbrechen</button><Show when={x.zurueck}><button class="knopf" onClick={() => { zu(); x.zurueck!(); }}>Zurück zu den Angaben</button></Show><button class="knopf haupt" disabled={!l.v.befehle && !l.v.eintraege} onClick={() => uebernehmen(x, l.v)}>Übernehmen</button></>
          : <><Show when={l.art === 'fehler' && x.zurueck}><button class="knopf" onClick={() => { zu(); x.zurueck!(); }}>Zurück zu den Angaben</button></Show><button class="knopf" disabled={l.art !== 'fehler'} onClick={zu}>Schließen</button></>; })()}>
        {(() => { const x = s(); const l = x.lage;
          if (l.art === 'liest') return <p class="still-text">{x.wartetext}</p>;
          if (l.art === 'uebernimmt') return <p class="still-text">Die Änderungen werden übernommen …</p>;
          if (l.art === 'fehler') return <p class="feld-fehler" role="alert">{l.text}</p>;
          const auch = Object.values(l.v.je).some((z) => z.auch);
          return (<>
            <p class="still-text">Das würde sich ändern. Noch ist nichts übernommen.</p>
            <table ref={spaltenZiehbar('uebernahme.vorschau')} class="matrix vorschau-tabelle">
              <thead><tr><th>Bereich</th><th>neu</th><th>geändert</th><Show when={auch}><th title="Steht so schon im Bestand und gilt nach diesem Plan auch im geplanten Zustand">gilt auch geplant</th></Show><th>entfällt</th><th>unverändert</th></tr></thead>
              <tbody><For each={Object.entries(l.v.je)}>{([o, z]) => <tr><th scope="row">{modell(o)?.titelMehrzahl ?? o}</th><td>{z.neu}</td><td>{z.geaendert}</td><Show when={auch}><td>{z.auch ?? 0}</td></Show><td>{z.entfernt}</td><td>{z.unveraendert}</td></tr>}</For></tbody>
            </table>
            <ul class="vorschau-hinweise"><For each={l.v.hinweise}>{(h) => <li>{h}</li>}</For></ul>
          </>);
        })()}
      </Dialog>
    )}</Show>
  </>);
}
