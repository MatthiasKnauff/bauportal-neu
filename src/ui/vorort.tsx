// Mein Konto → Vor Ort erkennen (wie bisher): Einstellungen (Detailkarte), die persönliche Adresse für den iPhone-Kurzbefehl
// (auch für „Fahrt beginnt“ bei CarPlay verbindet), Anleitung, Test mit diesem Gerät und die letzten Besuche.
// Die Adresse trägt einen persönlichen Schlüssel – wer sie kennt, kann Besuche melden; „Neuer Schlüssel“ macht die alte ungültig.
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createMemo, createResource } from 'solid-js';
import { VORORT_AB_WERK } from '../module/zeiten/beipackzettel';
import { tagname } from '../module/bauzeitenplan/kalender';
import { Detailkarte } from './baukasten/detailkarte';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { ich, modell, neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const projektName = (id: string) => [sicht.projekt?.[id]?.werte.nummer, sicht.projekt?.[id]?.werte.name].filter(Boolean).join(' ') || 'Projekt';

export function VorOrtErkennen() {
  const [ich_, { mutate }] = createResource(() => ruf<{ schluessel: string }>('/api/vorort/ich'));
  const adresse = (ein = false) => (ich_()?.schluessel ? `${location.origin}/api/vorort?k=${ich_()!.schluessel}${ein ? '&ereignis=ein' : ''}&lat=` : '');
  const einstellung = createMemo(() => lebende('vorort_einstellung').find((z) => z.werte.benutzer === ich().id));
  const besuche = createMemo(() => lebende('vorort_besuch').filter((z) => z.werte.benutzer === ich().id).sort((a, b) => String(b.werte.tag).localeCompare(String(a.werte.tag))).slice(0, 10));
  const einrichten = () => ausfuehren({ objekt: 'vorort_einstellung', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, ...VORORT_AB_WERK } }, 'Vor Ort erkennen eingerichtet');
  const kopieren = (t: string) => void navigator.clipboard.writeText(t).then(() => hinweis('Adresse kopiert.'), () => hinweis('Kopieren ging nicht – bitte markieren und kopieren.', { art: 'fehler' }));
  const neu = () => void ruf<{ schluessel: string }>('/api/vorort/neu', {}).then((r) => { mutate(r); hinweis('Neuer Schlüssel – die alte Adresse gilt nicht mehr. Im Kurzbefehl die neue eintragen.'); }, (e: Error) => hinweis(e.message, { art: 'fehler' }));
  const testen = () => {
    if (!navigator.geolocation) { hinweis('Dieses Gerät gibt keinen Standort heraus.', { art: 'fehler' }); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => void fetch(`${adresse()}${p.coords.latitude}&lon=${p.coords.longitude}`).then((r) => r.text()).then((t) => hinweis(t), (e: Error) => hinweis(e.message, { art: 'fehler' })),
      () => hinweis('Kein Standort – bitte den Zugriff erlauben.', { art: 'fehler' }), { enableHighAccuracy: true, timeout: 15000 });
  };
  return (
    <Kartenrahmen label="Vor Ort erkennen" titel="Vor Ort erkennen (iPhone)">
      <p class="still-text klein-text">Dein iPhone meldet über einen Kurzbefehl, wo du bist. Liegt der Standort in der Arbeitszeit an einer Baustelle, merkt sich das Bauportal nur <b>Projekt, Tag und Uhrzeit</b> – keine Koordinaten. Die Besuche erscheinen in „Zeiten“ als Vorschlag; fehlt für den Tag der Tagesbericht, wird er angelegt.</p>
      <Show when={einstellung()} fallback={<p><button type="button" class="knopf" onClick={einrichten}>📍 Vor Ort erkennen einrichten</button></p>}>
        {(z) => <Detailkarte modell={modell('vorort_einstellung')} zeile={z()} ohneKopf />}
      </Show>
      <Show when={einstellung() && adresse()}>
        <h4>Deine persönliche Adresse für den Kurzbefehl</h4>
        <div class="vorort-adresse"><span class="feld"><input readonly value={adresse()} onFocus={(e) => e.currentTarget.select()} /></span>
          <button type="button" class="knopf klein" onClick={() => kopieren(adresse())}>Kopieren</button>
          <button type="button" class="knopf klein" title="Die alte Adresse wird ungültig – z. B. wenn das iPhone weg ist" onClick={neu}>Neuer Schlüssel</button></div>
        <h4>Fahrten automatisch (CarPlay)</h4>
        <p class="still-text klein-text">Ein zweiter Kurzbefehl „Fahrt beginnt“ bei <b>CarPlay verbindet</b> startet die Fahrt, „Baustelle melden“ bei <b>CarPlay trennt</b> beendet sie. Richtung und Projekt ergeben sich aus dem Ziel: an einer Baustelle „zur Baustelle“, am Büro „zurück ins Büro“ (Projekt der letzten Baustelle), sonst „Fahrt“. Die Fahrt steht dann in den Zeiten.</p>
        <div class="vorort-adresse"><span class="feld"><input readonly value={adresse(true)} onFocus={(e) => e.currentTarget.select()} /></span>
          <button type="button" class="knopf klein" onClick={() => kopieren(adresse(true))}>Kopieren</button></div>
        <p class="still-text klein-text">Nicht weitergeben – wer die Adresse kennt, kann Besuche für dich melden.</p>
        <details class="vorort-anleitung"><summary><b>Anleitung: Kurzbefehl einrichten</b> (einmalig, ca. 5 Minuten)</summary>
          <ol>
            <li>Auf dem iPhone die App <b>Kurzbefehle</b> öffnen → <b>＋</b>. Fragt iOS „Was soll dein Kurzbefehl tun?“, nichts eintippen, sondern <b>Bearbeiten</b>. Oben auf den Namen tippen → Umbenennen: „Baustelle melden“.</li>
            <li>Aktion <b>„Aktuellen Standort abrufen“</b> hinzufügen.</li>
            <li>Aktion <b>„Inhalte von URL abrufen“</b> hinzufügen. Auf das Feld <b>URL</b> tippen und die Adresse oben einfügen (endet mit <code>&amp;lat=</code>). Direkt dahinter die Variable <b>Aktueller Standort → Breitengrad</b>, dann <code>&amp;lon=</code> und die Variable <b>Aktueller Standort → Längengrad</b>.</li>
            <li>Optional: Aktion <b>„Mitteilung anzeigen“</b> mit dem Ergebnis – dann siehst du z. B. „Vor Ort: A481 …“.</li>
            <li>Einmal antippen zum Testen (Standortzugriff erlauben) – unten unter „Letzte Besuche“ erscheint die Baustelle, wenn du dort bist.</li>
            <li><b>Automatisch starten:</b> <b>Automation</b> → <b>＋</b> → <b>CarPlay</b> → „Trennt“ → <b>Sofort ausführen</b>, „Vor dem Ausführen bestätigen“ bzw. „Bei Ausführung benachrichtigen“ aus → „Baustelle melden“. Zur Sicherheit zwei Automationen <b>Tageszeit</b> (11:00 und 15:00, Mo–Fr), ebenfalls sofort ausführen.</li>
            <li><b>Fahrten (CarPlay verbindet):</b> „Baustelle melden“ duplizieren, umbenennen in „Fahrt beginnt“ und in der URL die Adresse aus „Fahrten automatisch“ einsetzen (mit <code>&amp;ereignis=ein</code>). Dann eine Automation <b>CarPlay → „Verbindet“</b> → sofort ausführen → „Fahrt beginnt“.</li>
            <li><b>Ohne CarPlay:</b> in der Arbeitszeit alle 30 Minuten einen Auslöser <b>Tageszeit</b> (07:00, 07:30 … 17:00, Mo–Fr). Jede Meldung braucht nur ein paar Sekunden GPS.</li>
          </ol>
          <p class="still-text klein-text">Ist der Kurzbefehl fertig, lässt er sich über „Teilen → iCloud-Link kopieren“ an Kolleg:innen weitergeben – jede:r trägt dann nur die eigene Adresse ein. Die Automationen legt jede:r selbst an (das erlaubt Apple nicht anders).</p>
        </details>
        <p><button type="button" class="knopf" title="Mit dem Standort dieses Geräts ausprobieren" onClick={testen}>📍 Jetzt mit diesem Gerät testen</button></p>
        <h4>Letzte Besuche</h4>
        <Show when={besuche().length} fallback={<p class="still-text">Noch keine Besuche gemeldet.</p>}>
          <ul class="vorort-besuche"><For each={besuche()}>{(b) => <li>{tagname(String(b.werte.tag))} · <b>{projektName(String(b.werte.projekt ?? ''))}</b> · {String(b.werte.von)}{b.werte.bis && b.werte.bis !== b.werte.von ? `–${String(b.werte.bis)}` : ''} Uhr{b.werte.bericht ? ' · Tagesbericht angelegt' : ''}</li>}</For></ul>
        </Show>
      </Show>
    </Kartenrahmen>
  );
}
