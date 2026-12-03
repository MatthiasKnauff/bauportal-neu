// Personal (wie bisher): an der Karte der Person Steuer-ID, SV-Nummer und IBAN – verdeckt, „Aufdecken“ und Ändern über den Server
// (stehen im Einsichtsprotokoll, nie der Wert) –, die Fristen der Person und wer zuletzt Einsicht hatte.
import { For, Show, createResource, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { GEHEIM } from '../module/personal/beipackzettel';
import type { Anpassung } from './baukasten/anpassung';
import { lebende } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { Antraege, Team } from './zeiten';

const tag = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '');
function Geheim(p: { z: Zeile }) {
  const uid = () => String(p.z.werte.benutzer ?? '');
  const [zeigen, setZeigen] = createSignal(false);
  const [d, { refetch }] = createResource(() => ({ uid: uid(), zeigen: zeigen() }), (q) => (q.uid ? ruf<{ werte: Record<string, string> }>(`/api/personal/geheim?benutzer=${q.uid}${q.zeigen ? '&zeigen=1' : ''}`) : Promise.resolve({ werte: {} as Record<string, string> })).catch((e: Error) => { hinweis(e.message, { art: 'fehler' }); return { werte: {} as Record<string, string> }; }));
  const [einsicht, { refetch: neuEinsicht }] = createResource(() => (zeigen() ? 1 : 0) + uid(), () => ruf<{ eintraege: { zeit: string; name: string; feld: string; was: string }[] }>(`/api/personal/einsicht?benutzer=${uid()}`).catch(() => ({ eintraege: [] })));
  const setzen = (feld: string, wert: string) => void ruf('/api/personal/geheim', { benutzer: uid(), feld, wert }).then(() => { hinweis('Gespeichert – steht im Einsichtsprotokoll (ohne den Wert).'); void refetch(); void neuEinsicht(); }, (e: Error) => hinweis(e.message, { art: 'fehler' }));
  const fristen = () => lebende('personal_frist').filter((f) => f.werte.benutzer === uid() && f.werte.erledigt !== true).sort((a, b) => String(a.werte.bis).localeCompare(String(b.werte.bis)));
  return (
    <div class="pe-zusatz">
      <h4>Steuer-ID, Sozialversicherung, Bank</h4>
      <div class="raster">
        <For each={GEHEIM}>{([f, t]) => <div class="feld"><label>{t}</label>
          <input value={d()?.werte[f] ?? ''} readOnly={!zeigen()} placeholder={zeigen() ? '' : '–'} aria-label={t}
            onChange={(e) => { if (zeigen()) setzen(f, e.currentTarget.value); }} /></div>}</For>
      </div>
      <Show when={darf('personal_person', 'schreiben')}>
        <p><button type="button" class="knopf klein" onClick={() => setZeigen(!zeigen())}>{zeigen() ? 'Wieder verdecken' : 'Aufdecken (steht im Protokoll) …'}</button></p>
      </Show>
      <Show when={einsicht()?.eintraege.length}><p class="still-text klein-text">Zuletzt: {einsicht()!.eintraege.slice(0, 3).map((x) => `${tag(x.zeit)} ${x.name} ${x.was}`).join(' · ')}</p></Show>
      <h4>Fristen</h4>
      <Show when={fristen().length} fallback={<p class="still-text klein-text">Keine offenen Fristen – unter „Fristen“ anlegen.</p>}>
        <ul><For each={fristen()}>{(f) => <li>{String(f.werte.titel ?? '')} · fällig {tag(String(f.werte.bis ?? ''))}</li>}</For></ul>
      </Show>
      <p class="still-text klein-text">Die Personalakte (Dokumente) liegt auf dem Dateiserver unter „Büro/Personal/{String(lebende('benutzer').find((b) => b.id === uid())?.werte.name ?? '')}“.</p>
    </div>
  );
}

export const PERSONAL_KARTE: Record<string, Anpassung> = { personal_person: { kartenZusatz: (z) => <Geheim z={z} /> } };
export const PERSONAL_MITTE: Record<string, Anpassung> = {
  'personal.abwesenheiten': { mitte: () => <Team eintragen />, ohneNeu: true },
  'personal.antraege': { mitte: () => <Antraege />, ohneNeu: true },
  'personal.fristen': { neuVorgabe: () => ({ intervall: 0, vorab: 30, erledigt: false }) },
};
