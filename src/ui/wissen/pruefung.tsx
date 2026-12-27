// „Angenommen und festgestellt“ über alle Häuser: Treffen die Annahmen aus den Bibliotheken so oft zu, wie sie es behaupten? Gerechnet am Server
// (auf dem Gerät sind nur die Gebäudemodelle der geöffneten Projekte), nur auf Knopfdruck.
import { For, Show, createSignal } from 'solid-js';
import { NAME } from '../../module/gebaeudewissen/namen';
import { HAEUSER_AB, type Auswertung } from '../../module/gebaeudewissen/pruefung';
import { Dialog } from '../baukasten/dialog';
import { ruf } from '../unterbau/api';
import { fehlerMelden } from '../unterbau/meldungen';

const TEIL: Record<string, string> = { aussenwand: 'Außenwand', dachwand: 'Wand des Dachgeschosses', decke_oben: 'Oberste Geschossdecke', dach: 'Dach', fenster: 'Fenster', kellerdecke: 'Kellerdecke', boden: 'Boden' };
const URTEIL = { wenige: 'noch zu wenige', stimmt: 'stimmt', zu_sicher: 'trifft seltener zu als angegeben', zu_vorsichtig: 'trifft öfter zu als angegeben' };
const prozent = (x: number) => `${Math.round(x * 100)} %`, mitZeichen = (x: number) => `${Math.round(x * 100) > 0 ? '+' : ''}${prozent(x)}`;
const name = (x: Auswertung) => `${x.art && TEIL[x.art] ? `${TEIL[x.art]}: ` : ''}${NAME[x.eigenschaft] ?? x.eigenschaft}`;

export function UeberAlleHaeuser() {
  const [da, setDa] = createSignal<{ haeuser: number; je: Auswertung[] } | null>(null);
  const holen = () => ruf<{ haeuser: number; je: Auswertung[] }>('/api/gebaeudewissen/pruefung').then(setDa).catch(fehlerMelden);
  const mitChance = () => da()!.je.filter((x) => x.treffer), geschaetzt = () => da()!.je.filter((x) => x.abweichung);
  return <><div class="reihe as-knoepfe"><button type="button" class="knopf" onClick={() => void holen()}>Über alle Häuser …</button></div>
    <Show when={da()}>
      <Dialog titel="Angenommen und festgestellt" unter={`${da()!.haeuser} ${da()!.haeuser === 1 ? 'Haus' : 'Häuser'}`} breit knoepfe={<button type="button" class="knopf haupt" onClick={() => setDa(null)}>Schließen</button>}>
        <Show when={mitChance().length}>
          <table class="tabelle nr-tabelle as-haus"><colgroup><col style={{ width: '38%' }} /><col style={{ width: '11%' }} /><col style={{ width: '11%' }} /><col style={{ width: '13%' }} /><col /></colgroup><thead><tr><th scope="col"><span>Annahme mit Häufigkeit</span></th><th scope="col" class="zahl"><span>Häuser</span></th><th scope="col" class="zahl"><span>traf zu</span></th><th scope="col" class="zahl"><span>erwartet</span></th><th scope="col"><span>Urteil</span></th></tr></thead>
            <tbody><For each={mitChance()}>{(x) => <tr><td>{name(x)}</td><td class="zahl">{x.haeuser}</td><td class="zahl">{prozent(x.treffer!.getroffen)}</td><td class="zahl">{prozent(x.treffer!.erwartet)}</td><td>{URTEIL[x.treffer!.urteil]}</td></tr>}</For></tbody></table>
        </Show>
        <Show when={geschaetzt().length}>
          <table class="tabelle nr-tabelle as-haus"><colgroup><col style={{ width: '49%' }} /><col style={{ width: '13%' }} /><col style={{ width: '17%' }} /><col /></colgroup><thead><tr><th scope="col"><span>Einzelne Schätzung</span></th><th scope="col" class="zahl"><span>Häuser</span></th><th scope="col" class="zahl"><span>im Mittel</span></th><th scope="col" class="zahl"><span>Abweichung</span></th></tr></thead>
            <tbody><For each={geschaetzt()}>{(x) => <tr><td>{name(x)}</td><td class="zahl">{x.haeuser}</td><td class="zahl">{mitZeichen(x.abweichung!.mittel)}</td><td class="zahl">{prozent(x.abweichung!.betrag)}</td></tr>}</For></tbody></table>
        </Show>
        <Show when={!da()!.je.length}><p class="still-text">Noch ist an keinem Haus etwas festgestellt, das vorher angenommen war.</p></Show>
        <p class="still-text klein-text">Gezählt sind die Häuser aller Projekte, die du sehen darfst, jeweils aus der gültigen Version. „Erwartet“ ist die Chance, die die Annahme selbst nennt; eine Spanne soll in 80 % der Fälle treffen. Ein Urteil gibt es ab {HAEUSER_AB} Häusern, bis 10 Prozentpunkte daneben gilt als „stimmt“. Bei Schätzungen heißt „im Mittel“: zu groß (+) oder zu klein (−); „Abweichung“ ist die übliche Größe des Fehlers.</p>
      </Dialog>
    </Show></>;
}
