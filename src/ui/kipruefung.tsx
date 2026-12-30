// Verwaltung → KI: wie zuverlässig eine Anbindung liest. Elf erfundene Unterlagen gehen über den KI-Ausgang, die Antworten werden geprüft wie im Betrieb und
// mit dem verglichen, was wirklich darin steht (module/gebaeudewissen/pruefsammlung.ts). Gefragt wird nur auf Knopfdruck. Die Ergebnisse bleiben auf dem Gerät.
import { For, Show, createSignal, onCleanup } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { minuteBerlin, minuteText } from '../kern/datum';
import { anzahlText, euro, zahlFest } from '../kern/werttext';
import { PROBEN, probeFrage, probeZaehlen, zusammen, type Ergebnis } from '../module/gebaeudewissen/pruefsammlung';
import { Dialog } from './baukasten/dialog';
import { kiFrage, kiJson } from './baukasten/ki';
import { fehlerMelden } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';

type Lauf = { anbindung: string; name: string; modell: string; am: string; proben: number; sekunden: number; euro: number } & ReturnType<typeof zusammen>;
const MERKER = 'bp_ki_pruefung', LAEUFE = 10;
const anteil = (richtig: number, soll: number) => (soll ? `${zahlFest((richtig / soll) * 100)} %` : '–');

export function KiPruefung(p: { anbindung: Zeile }) {
  const [offen, setOffen] = createSignal(false);
  const bereit = () => !!p.anbindung.werte.modell && p.anbindung.werte.aktiv === true;
  return <><fieldset><legend>Wie gut liest diese KI?</legend>
    <p class="still-text klein-text">Erfundene Unterlagen, bei denen feststeht, was darin steht: Baubeschreibung, Energieausweis, Scan, Mail, Flächenliste, Grundriss, Kurzzeichen im Plan.</p>
    <div class="reihe"><button type="button" class="knopf" disabled={!bereit()} title={bereit() ? '' : 'Erst Modell wählen und einschalten'} onClick={() => setOffen(true)}>Lesen prüfen …</button></div>
  </fieldset><Show when={offen()}><Pruefung anbindung={p.anbindung} onZu={() => setOffen(false)} /></Show></>;
}

function Pruefung(p: { anbindung: Zeile; onZu: () => void }) {
  const [erg, setErg] = createSignal<Ergebnis[]>([]), [laeuft, setLaeuft] = createSignal(false), [laeufe, setLaeufe] = createSignal(holen<Lauf[]>(MERKER, []));
  let weiter = true; onCleanup(() => { weiter = false; });
  const pruefen = async () => {
    setErg([]); setLaeuft(true); const start = Date.now(); let kosten = 0;
    try {
      for (const x of PROBEN) {
        const r = await kiFrage(x.aufgabe, probeFrage(x), { anbindung: p.anbindung.id }); if (!weiter) return;
        // nicht lesbar ist auch ein Ergebnis: Dann fehlt alles
        let antwort: unknown = null; try { antwort = kiJson(r.vorschlag); } catch { /* bleibt leer */ }
        kosten += r.euro; setErg((l) => [...l, probeZaehlen(x, antwort)]);
      }
      const lauf: Lauf = { anbindung: p.anbindung.id, name: String(p.anbindung.werte.name), modell: String(p.anbindung.werte.modell), am: minuteBerlin(new Date()), proben: PROBEN.length, sekunden: Math.round((Date.now() - start) / 1000), euro: kosten, ...zusammen(erg()) };
      setLaeufe((l) => [lauf, ...l].slice(0, LAEUFE)); merken(MERKER, laeufe());
    } catch (e) { if (weiter) fehlerMelden(e); } finally { setLaeuft(false); }
  };
  const summe = () => zusammen(erg());
  return (
    <Dialog titel="Wie gut liest diese KI?" unter={`${p.anbindung.werte.name} · ${p.anbindung.werte.modell}`} breit
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>{laeuft() ? 'Abbrechen' : 'Schließen'}</button><button type="button" class="knopf haupt" disabled={laeuft()} onClick={() => void pruefen()}>{laeuft() ? `Unterlage ${erg().length + 1} von ${PROBEN.length} …` : erg().length ? 'Noch einmal prüfen' : 'Prüfen'}</button></>}>
      <Show when={!erg().length && !laeuft()}><p>{PROBEN.length} Anfragen gehen an diese KI{p.anbindung.werte.art !== 'ollama' ? ' und kosten, was der Anbieter dafür verlangt' : ''}. Die Unterlagen sind erfunden, es geht nichts aus dem Büro hinaus.</p></Show>
      <Show when={erg().length}>
        <p class="kip-summe" role="status"><b>{anteil(summe().richtig, summe().soll)} richtig gelesen</b> ({summe().richtig} von {summe().soll}) · {anzahlText(summe().falsch, 'falscher Vorschlag', 'falsche Vorschläge')}{summe().verworfen ? ` · ${summe().verworfen} vom Bauportal aussortiert` : ''}</p>
        <table class="tabelle nr-tabelle as-haus"><colgroup><col style={{ width: '30%' }} /><col style={{ width: '15%' }} /><col /></colgroup><thead><tr><th scope="col"><span>Unterlage</span></th><th scope="col" class="zahl"><span>richtig</span></th><th scope="col"><span>fehlt oder falsch</span></th></tr></thead>
          <tbody><For each={erg()}>{(x, i) => <tr><td>{PROBEN[i()]!.name}<div class="still-text klein-text">{PROBEN[i()]!.prueft}</div></td><td class="zahl">{x.soll ? `${x.richtig} von ${x.soll}` : x.falsch.length ? '–' : 'ja'}</td>
            <td><Show when={x.falsch.length}><div class="gefahr-text">falsch: {x.falsch.join(' · ')}</div></Show><Show when={x.fehlt.length}><div>fehlt: {x.fehlt.join(' · ')}</div></Show></td></tr>}</For></tbody></table>
      </Show>
      <Show when={laeufe().length}>
        <h3>Frühere Prüfungen auf diesem Gerät</h3>
        <table class="tabelle nr-tabelle as-haus kip-laeufe"><colgroup><col style={{ width: '40%' }} /><col style={{ width: '24%' }} /><col style={{ width: '10%' }} /><col style={{ width: '9%' }} /><col style={{ width: '8%' }} /><col /></colgroup><thead><tr><th scope="col"><span>KI und Modell</span></th><th scope="col"><span>wann</span></th><th scope="col" class="zahl"><span>richtig</span></th><th scope="col" class="zahl"><span>falsch</span></th><th scope="col" class="zahl"><span>Dauer</span></th><th scope="col" class="zahl"><span>Kosten</span></th></tr></thead>
          <tbody><For each={laeufe()}>{(l) => <tr><td>{l.name} · {l.modell}</td><td>{minuteText(l.am)}</td><td class="zahl">{anteil(l.richtig, l.soll)}</td><td class="zahl">{l.falsch}</td><td class="zahl">{l.sekunden} s</td><td class="zahl">{l.euro ? euro(l.euro) : '–'}</td></tr>}</For></tbody></table>
      </Show>
      <p class="still-text klein-text">„Falsch“ ist, was als Vorschlag dagestanden hätte, ohne in der Unterlage zu stehen. „Aussortiert“ hat das Bauportal selbst, weil die Stelle dazu fehlt. Die Proben sind kurz und wenige: Das Ergebnis vergleicht Modelle, für echte Unterlagen verspricht es nichts.</p>
    </Dialog>
  );
}
