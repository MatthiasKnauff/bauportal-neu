// Verwaltung → Bauantrag: von welcher Seite die Vordrucke je Bundesland geholt werden (täglich, wie bisher NRW von der Architektenkammer).
// Eine Zeile je Bundesland; leer heißt: für dieses Land nichts aus dem Netz (NRW: ab Werk die Seite der AKNW). Ein Befehl je Änderung.
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { BUNDESLAENDER } from '../module/verwaltung/beipackzettel';
import { QUELLE_NRW } from '../module/bauantrag/formular';
import { ausfuehren } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { jsonAus } from '../kern/werttext';

export function VordruckQuellen(p: { zeile: Zeile }): JSX.Element {
  const liste = (): Record<string, string> => { const o = jsonAus<Record<string, string>>(p.zeile.werte.vordrucke_quellen, {}); return typeof o === 'object' ? o : {}; };
  const nrwAlt = () => String(p.zeile.werte.vordrucke_quelle ?? '').trim();
  const setzen = (land: string, url: string) => {
    const u = url.trim();
    if (u && !/^https?:\/\//i.test(u)) { hinweis('Bitte eine Internetadresse eintragen (https://…).', { art: 'fehler' }); return; }
    const neu = { ...liste() };
    if (u) neu[land] = u; else delete neu[land];
    if (JSON.stringify(neu) === JSON.stringify(liste())) return;
    ausfuehren({ objekt: 'bauantrag_einstellung', art: 'aendern', objektId: p.zeile.id, werte: { vordrucke_quellen: Object.keys(neu).length ? JSON.stringify(neu) : '' } }, `Vordrucke ${land}: Seite ${u ? 'eintragen' : 'entfernen'}`);
  };
  return (
    <Kartenrahmen label="Vordrucke aus dem Netz" titel="Vordrucke aus dem Netz">
      <p class="still-text klein-text">Je Bundesland die Seite, auf der die amtlichen Vordrucke (PDF) liegen – das Bauportal holt sie täglich und meldet Neues in „Alles offen“. Leer: für dieses Land nichts aus dem Netz; NRW ab Werk von der Architektenkammer.</p>
      <table class="form-tabelle"><tbody>
        <For each={BUNDESLAENDER}>{(land) => (
          <tr><th scope="row">{land}</th>
            <td><div class="feld"><input type="url" aria-label={`Seite der Vordrucke ${land}`} value={liste()[land] ?? ''} disabled={!darf('bauantrag_einstellung', 'schreiben')}
              placeholder={land === 'Nordrhein-Westfalen' ? nrwAlt() || QUELLE_NRW : 'https://…'} onChange={(e) => setzen(land, e.currentTarget.value)} /></div></td></tr>
        )}</For>
      </tbody></table>
    </Kartenrahmen>
  );
}
