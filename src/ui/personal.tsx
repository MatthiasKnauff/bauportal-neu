// Personal (wie bisher): an der Karte der Person Steuer-ID, SV-Nummer und IBAN – verdeckt, „Aufdecken“ und Ändern über den Server
// (stehen im Einsichtsprotokoll, nie der Wert) –, die Fristen der Person und wer zuletzt Einsicht hatte.
import { datumText } from '../kern/datum';
import { For, Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { GEHEIM, PERSONAL_EINSTELLUNG_ID } from '../module/personal/beipackzettel';
import { merkmalSetzen } from '../kern/modell';
import type { Anpassung } from './baukasten/anpassung';
import { lebende, sicht } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { Antraege, Team } from './zeiten';
import { AlleDateien } from './dateien';
import { Rahmen } from './baukasten/rahmen';
import { appOeffnen } from './sprung';
import { Mittetext } from './baukasten/leereseite';
import { vomServer } from './unterbau/vomserver';

// Gehalt als Feld (wie bisher nur mit dem Schalter in Verwaltung → Apps → Personal) – Felder mit nurMit „gehalt_feld“
merkmalSetzen('gehalt_feld', () => sicht.personal_einstellung?.[PERSONAL_EINSTELLUNG_ID]?.werte.gehalt_feld === true);

// welche Akte die Ansicht „Personalakte“ zeigt – gesetzt aus der Karte der Person
const [akteFuer, setAkteFuer] = createSignal<{ benutzer: string; name: string } | null>(null);
export const PersonalAkte = () => (
  <Show when={akteFuer()} keyed fallback={<Rahmen schluessel="personal.akte" inhalt={<Mittetext text="Die Akte öffnest du in der Karte einer Person (Personal → Mitarbeiter:innen)." />} />}>
    {(a) => <AlleDateien ort={{ pid: `akte:${a.benutzer}`, titel: `Akte ${a.name}`, schluessel: 'personal.akte', ohneVorschau: true }} />}
  </Show>
);
function Geheim(p: { z: Zeile }) {
  const uid = () => String(p.z.werte.benutzer ?? '');
  const [zeigen, setZeigen] = createSignal(false);
  const [d, { refetch }] = vomServer(() => ({ uid: uid(), zeigen: zeigen() }), (q) => (q.uid ? ruf<{ werte: Record<string, string> }>(`/api/personal/geheim?benutzer=${q.uid}${q.zeigen ? '&zeigen=1' : ''}`) : Promise.resolve({ werte: {} as Record<string, string> })), { werte: {} as Record<string, string> });
  const [einsicht, { refetch: neuEinsicht }] = vomServer(() => (zeigen() ? 1 : 0) + uid(), () => ruf<{ eintraege: { zeit: string; name: string; feld: string; was: string }[] }>(`/api/personal/einsicht?benutzer=${uid()}`), { eintraege: [] as { zeit: string; name: string; feld: string; was: string }[] });
  const setzen = (feld: string, wert: string) => void ruf('/api/personal/geheim', { benutzer: uid(), feld, wert }).then(() => { hinweis('Gespeichert – steht im Einsichtsprotokoll (ohne den Wert).'); void refetch(); void neuEinsicht(); }, fehlerMelden);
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
      <Show when={einsicht()?.eintraege.length}><p class="still-text klein-text">Zuletzt: {einsicht()!.eintraege.slice(0, 3).map((x) => `${datumText(x.zeit)} ${x.name} ${x.was}`).join(' · ')}</p></Show>
      <h4>Fristen</h4>
      <Show when={fristen().length} fallback={<p class="still-text klein-text">Keine offenen Fristen – unter „Fristen“ anlegen.</p>}>
        <ul><For each={fristen()}>{(f) => <li>{String(f.werte.titel ?? '')} · fällig {datumText(String(f.werte.bis ?? ''))}</li>}</For></ul>
      </Show>
      <h4>Akte 🔒</h4>
      <Show when={darf('personal_person', 'schreiben')} fallback={<p class="still-text klein-text">Die Personalakte sieht nur, wer Personal pflegt.</p>}>
        <p><button type="button" class="knopf klein" onClick={() => { setAkteFuer({ benutzer: uid(), name: String(lebende('benutzer').find((b) => b.id === uid())?.werte.name ?? '') }); appOeffnen('personal', 'akte'); }}>Akte öffnen …</button>
          <span class="still-text klein-text"> Dokumente auf dem Dateiserver – das Öffnen steht im Einsichtsprotokoll.</span></p>
      </Show>
    </div>
  );
}

export const PERSONAL_KARTE: Record<string, Anpassung> = { personal_person: { kartenZusatz: (z) => <Geheim z={z} /> } };
export const PERSONAL_MITTE: Record<string, Anpassung> = {
  'personal.abwesenheiten': { mitte: () => <Team eintragen />, ohneNeu: true },
  // die Anträge haben ihre eigene Liste – oben kein Suchfeld über die Arbeitszeitmodelle (das Objekt der Ansicht)
  'personal.antraege': { mitte: () => <Antraege />, menueMitte: () => <></>, ohneNeu: true },
  'personal.fristen': { neuVorgabe: () => ({ intervall: 0, vorab: 30, erledigt: false }) },
};
