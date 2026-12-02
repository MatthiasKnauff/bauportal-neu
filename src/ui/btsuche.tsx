// Bautagebuch → Suche (wie bisher): über alle Projekte oder nur das gewählte – Funde nach Art, mit Datum, Projekt, Bericht und
// markierter Fundstelle; ein Klick öffnet den Bericht (Einträge und Fotos: ihren Bericht), das Projekt oder den Kontakt.
// Gesucht wird in module/bautagebuch/suche.ts.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { suchen, type Fund } from '../module/bautagebuch/suche';
import { Rahmen } from './baukasten/rahmen';
import { anzeige } from './baukasten/feld';
import { lebende, sicht, verweisname } from './unterbau/abgleich';
import { modell } from './unterbau/api';
import { projektId, setProjektId } from './projekt';
import { appOeffnen, springeZu } from './sprung';
import { holen, merken } from './unterbau/speicher';
import { datumText } from '../kern/datum';

const [frage, setFrage] = createSignal('');

export function BautagebuchSuche(): JSX.Element {
  const [nurProjekt, setNurProjekt] = createSignal(holen('bautagebuch.suche.projekt', false));
  const projekt = () => (nurProjekt() ? projektId() : null);
  const name = (o: string, id: string) => (o === 'wetter' ? anzeige(modell('tagesbericht').felder.find((f) => f.name === 'wetter')!, id) : id ? verweisname(o, id) : '');
  const ergebnis = createMemo(() => suchen({ projekte: lebende('projekt'), berichte: lebende('tagesbericht'), eintraege: lebende('bericht_eintrag'), fotos: lebende('foto'),
    kontakte: lebende('kontakt'), name }, frage(), projekt()));
  const oeffnen = (f: Fund) => {
    const o = f.ziel.objekt, z = sicht[o]?.[f.ziel.id];
    if (o === 'kontakt') { springeZu('kontakt', f.ziel.id, { modul: 'bautagebuch', ansicht: 'kontakte' }); return; }
    if (o === 'projekt') { setProjektId(f.ziel.id); appOeffnen('bautagebuch', 'berichte'); return; }
    const bericht = o === 'tagesbericht' ? f.ziel.id : String(z?.werte.bericht ?? '');
    if (bericht) springeZu('tagesbericht', bericht, { projekt: String(z?.werte.projekt ?? ''), modul: 'bautagebuch', ansicht: 'berichte' });
    else { setProjektId(String(z?.werte.projekt ?? '')); appOeffnen('bautagebuch', o === 'foto' ? 'fotos' : 'berichte'); }
  };
  const pname = () => (projektId() ? verweisname('projekt', projektId()!) : '');
  return <Rahmen schluessel="bautagebuch.suche"
    menueMitte={<>
      <input class="suche" type="search" autofocus placeholder="Bautagebuch durchsuchen – z. B. „Riss Treppenhaus“" aria-label="Bautagebuch durchsuchen" value={frage()} onInput={(e) => setFrage(e.currentTarget.value)} />
      <div class="auswahl klein" role="radiogroup" aria-label="Wo suchen">
        <button type="button" role="radio" aria-checked={!nurProjekt()} classList={{ aktiv: !nurProjekt() }} onClick={() => { setNurProjekt(false); merken('bautagebuch.suche.projekt', false); }}>Alle Projekte</button>
        <Show when={projektId()}><button type="button" role="radio" aria-checked={nurProjekt()} classList={{ aktiv: nurProjekt() }} onClick={() => { setNurProjekt(true); merken('bautagebuch.suche.projekt', true); }}>Nur {pname()}</button></Show>
      </div>
      <span class="zaehler">{frage().trim() ? `${ergebnis().funde.length}${ergebnis().abgeschnitten ? '+' : ''} Funde` : ''}</span>
    </>}
    inhalt={<div class="bt-suche">
      <Show when={frage().trim()} fallback={<p class="still-text">Durchsucht {nurProjekt() && projektId() ? pname() : 'alle Projekte'}: Projekte, Berichte (Datum, Bauleitung, Wetter), Mängel, Notizen, Anwesende, Weisungen, Zu erledigen, Fotobeschreibungen{nurProjekt() ? '' : ' und Kontakte'}. Alle Wörter müssen vorkommen; Groß-/Kleinschreibung und Umlaute spielen keine Rolle („haeser“ findet „Häser“).</p>}>
        <ul class="bt-funde" role="list"><For each={ergebnis().funde} fallback={<li class="still-text">Nichts gefunden.</li>}>{(f) => (
          <li><button type="button" class="bt-fund" onClick={() => oeffnen(f)}>
            <span class="bt-fund-art"><b>{f.art}</b>{f.datum ? <small>{datumText(f.datum)}</small> : null}</span>
            <span class="bt-fund-text"><small class="still-text">{[f.projekt, f.bericht].filter(Boolean).join(' · ')}</small>
              <span><For each={f.stuecke}>{(s) => (s.m ? <mark>{s.t}</mark> : s.t)}</For></span></span>
          </button></li>)}</For></ul>
        <Show when={ergebnis().abgeschnitten}><p class="still-text">Es werden nur die ersten 150 Funde gezeigt – bitte genauer suchen.</p></Show>
      </Show>
    </div>} />;
}
