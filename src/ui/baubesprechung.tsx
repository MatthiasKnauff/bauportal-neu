// Baubesprechung (Post & Vorgänge → Besprechungen): unter der Karte die Punkte (Baustein Unterliste – Häkchen „erledigt“, darunter Art,
// zuständig, Frist) und „Offene Punkte übernehmen“ aus der vorigen Besprechung des Projekts. Modell: module/post/baubesprechung.ts.
import { Show, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { offeneVon } from '../module/post/baubesprechung';
import { Unterliste } from './baukasten/unterliste';
import { ausfuehrenMehrere, lebende } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

/** Neue Besprechung: heute, von mir, nächste Nummer im Projekt; Thema, Ort und Teilnehmer:innen wie bei der letzten. */
export function besprechungVorgabe(vorhandene: Zeile[], schon: Record<string, unknown>): Werte {
  const alle = vorhandene.filter((z) => !schon.projekt || z.werte.projekt === schon.projekt).sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')));
  const letzte = alle.at(-1)?.werte;
  return { datum: heuteIso(), von: ich().id, nummer: Math.max(0, ...alle.map((z) => Number(z.werte.nummer) || 0)) + 1, thema: letzte?.thema ?? 'Baubesprechung', ort: letzte?.ort ?? null,
    uhrzeit: letzte?.naechste_uhrzeit ?? letzte?.uhrzeit ?? null, teilnehmer: letzte?.teilnehmer ?? null, teilnehmer_buero: letzte?.teilnehmer_buero ?? ich().id, teilnehmer_text: letzte?.teilnehmer_text ?? null };
}

const punkteVon = (id: string) => lebende('besprechungspunkt').filter((p) => p.werte.besprechung === id);

export function BesprechungPunkte(p: { z: Zeile }): JSX.Element {
  const w = () => p.z.werte;
  // die Besprechung davor im selben Projekt (nach Datum, dann Nummer)
  const vorige = () => lebende('baubesprechung').filter((b) => b.id !== p.z.id && b.werte.projekt === w().projekt
    && (String(b.werte.datum ?? '') < String(w().datum ?? '') || (b.werte.datum === w().datum && Number(b.werte.nummer) < Number(w().nummer))))
    .sort((a, b) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')) || Number(a.werte.nummer) - Number(b.werte.nummer)).at(-1);
  const offen = () => { const v = vorige(); return v ? offeneVon(punkteVon(v.id), punkteVon(p.z.id)).sort((a, b) => Number(a.werte.reihe) - Number(b.werte.reihe)) : []; };
  const uebernehmen = () => {
    const n = Math.max(0, ...punkteVon(p.z.id).map((x) => Number(x.werte.reihe) || 0));
    // der Punkt läuft in dieser Besprechung weiter – sein To-do bleibt dasselbe (es hängt jetzt am neuen Punkt)
    ausfuehrenMehrere(offen().flatMap((x, i): Vorlage[] => { const neu = neueKennung(); return [
      { objekt: 'besprechungspunkt', art: 'aendern' as const, objektId: x.id, werte: { aufgabe: null, weiter: neu } },
      { objekt: 'besprechungspunkt', art: 'anlegen' as const, objektId: neu, werte: { projekt: w().projekt ?? null, besprechung: p.z.id, reihe: n + i + 1, text: x.werte.text ?? '', art: x.werte.art ?? 'aufgabe',
        firma: x.werte.firma ?? null, personen: x.werte.personen ?? null, frist: x.werte.frist ?? null, erledigt: false, aufgabe: x.werte.aufgabe ?? null, aus: x.id } },
    ]; }), 'Offene Punkte der vorigen Besprechung übernehmen');
    hinweis('Übernommen – die Punkte stehen unten und laufen hier weiter.');
  };
  return (
    <div class="besprechung-punkte">
      <Show when={darf('besprechungspunkt', 'schreiben') && offen().length}>
        <div class="knopf-reihe"><button type="button" class="knopf klein" title={offen().map((x) => String(x.werte.text ?? '').split('\n')[0]).join(' · ')} onClick={uebernehmen}>
          {offen().length === 1 ? 'Einen offenen Punkt' : `${offen().length} offene Punkte`} aus Nr. {String(vorige()?.werte.nummer ?? '')} übernehmen</button></div>
      </Show>
      <Unterliste titel="Punkte" objekt="besprechungspunkt" fest={{ projekt: w().projekt ?? null, besprechung: p.z.id }} haupt="text" haken="erledigt" neben={['art', 'firma', 'personen', 'frist']}
        platzhalter="Punkt – was wurde besprochen, was ist zu tun?" />
    </div>
  );
}
