// Kataloge → Einlesen (wie bisher „Import“): GAEB-Datei (X81–X86), sirAdos-Katalogdatei (*.ava) oder ein LV der
// Ausschreibung als Katalog des Büros. Gelesen wird am Server (server/baudatenimport.ts); gleicher Name ersetzt den Katalog.
import { projektNummer } from '../kern/werttext';
import { Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { base64 } from './baukasten/dateiwahl';
import { lebende, sicht } from './unterbau/abgleich';
import { ruf, holeDatei } from './unterbau/api';
import { herunterladen } from './unterbau/herunterladen';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { FeldEingabe } from './baukasten/feld';

/** offen: leer = neuer Katalog, sonst der Katalog, der neu eingelesen wird */
export const [einlesenOffen, setEinlesenOffen] = createSignal<{ katalog?: Zeile } | null>(null);
const ARTEN = [{ wert: 'gaeb', titel: 'GAEB-Datei (X81–X86, z. B. sirAdos-Export)' }, { wert: 'ava', titel: 'sirAdos-Katalogdatei (*.ava)' }, { wert: 'lv', titel: 'LV der Ausschreibung' }];

export function KatalogEinlesen() {
  return <Show when={einlesenOffen()}>{(o) => <Einlesen katalog={o().katalog} />}</Show>;
}

function Einlesen(p: { katalog?: Zeile }) {
  const [art, setArt] = createSignal('gaeb');
  const [datei, setDatei] = createSignal<File | null>(null);
  const [lv, setLv] = createSignal<string | null>(null);
  const [name, setName] = createSignal(String(p.katalog?.werte.name ?? ''));
  const [stand, setStand] = createSignal('');
  const [lizenz, setLizenz] = createSignal(String(p.katalog?.werte.lizenz ?? ''));
  const [laeuft, setLaeuft] = createSignal(false);
  const lvs = () => lebende('lv').filter((l) => !l.werte.ohne_lv).map((l) => ({ wert: l.id, titel: [projektNummer(sicht.projekt?.[String(l.werte.projekt)]?.werte), l.werte.nummer, l.werte.name].filter(Boolean).join(' · ') }));
  const waehlen = () => dateiWaehlen(art() === 'ava' ? '.ava,.mdb' : '.x81,.x82,.x83,.x84,.x85,.x86,.xml,.p81,.p82,.p83,.p84,.p85,.p86', (f) => { setDatei(f); if (!name()) setName(f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').slice(0, 80)); });
  const bereit = () => !!name().trim() && (art() === 'lv' ? !!lv() : !!datei()) && !laeuft();
  const einlesen = async () => {
    setLaeuft(true);
    try {
      const f = datei();
      const r = await ruf<{ anzahl: number; ersetzt: boolean }>('/api/baudaten/import', { name: name(), art: art(), lv: art() === 'lv' ? lv() : undefined,
        inhalt: art() !== 'lv' && f ? await base64(f) : undefined, dateiname: f?.name, preisstand: stand() || undefined, lizenz: lizenz() || undefined });
      hinweis(`${r.anzahl.toLocaleString('de-DE')} Positionen in „${name()}“ eingelesen${r.ersetzt ? ' – der bisherige Stand ist ersetzt' : ''}. Zu finden unter Kataloge → Eingelesene Kataloge und in der Kopierquelle.`);
      setEinlesenOffen(null);
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Dialog titel={p.katalog ? `Katalog „${String(p.katalog.werte.name)}“ neu einlesen` : 'Katalog einlesen'} breit onAbbrechen={() => setEinlesenOffen(null)} geaendert={() => !!datei() || !!lv()}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setEinlesenOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!bereit()} onClick={() => void einlesen()}>{laeuft() ? 'liest …' : 'Einlesen'}</button></>}>
      <div class="raster">
        <label class="feld breit"><span>Woraus</span><Auswahlliste titel="Woraus" optionen={ARTEN} wert={art()} onWert={(w) => { setArt(w); setDatei(null); }} /></label>
        <Show when={art() === 'lv'} fallback={
          <div class="feld breit"><span>Datei</span><div><button type="button" class="knopf" onClick={waehlen}>Datei wählen …</button> <span class="still-text">{datei()?.name ?? 'noch keine'}</span></div></div>}>
          <label class="feld breit"><span>LV</span><Auswahlliste titel="LV" platzhalter="LV wählen …" optionen={lvs()} wert={lv()} onWert={setLv} /></label>
        </Show>
        <label class="feld breit"><span>Name des Katalogs</span><input type="text" value={name()} onInput={(e) => setName(e.currentTarget.value)} disabled={!!p.katalog} /></label>
        <FeldEingabe sofort feld={{ name: 'stand', titel: 'Preisstand (JJJJ-MM, leer: aus der Datei)', art: 'text' }} platzhalter="z. B. 2019-07" wert={stand()} onWert={(w) => setStand(String(w ?? '').trim())} />
        <label class="feld breit"><span>Lizenz / Nutzungsbedingungen</span><textarea rows={2} value={lizenz()} onInput={(e) => setLizenz(e.currentTarget.value)} /></label>
      </div>
      <p class="still-text">Lizenzierte Daten (z. B. sirAdos) bleiben im Büro: Sie liegen nur in der Datenbank dieses Bauportals. Ein Katalog mit demselben Namen wird ersetzt.</p>
    </Dialog>
  );
}

/** Karte eines eingelesenen Katalogs: neu einlesen, löschen (mit allen Positionen – nicht rückgängig zu machen, daher die Rückfrage). */
export function ImportKatalogKarte(p: { katalog: Zeile }) {
  const [frage, setFrage] = createSignal(false);
  const loeschen = async () => {
    setFrage(false);
    try { await ruf(`/api/baudaten/import/${p.katalog.id}/loeschen`, {}); hinweis(`Katalog „${String(p.katalog.werte.name)}“ ist gelöscht.`); }
    catch (e) { fehlerMelden(e); }
  };
  return (
    <div class="karte-fuss">
      <button type="button" class="knopf" onClick={() => setEinlesenOffen({ katalog: p.katalog })}>Neu einlesen …</button>{' '}
      <button type="button" class="knopf gefahr" onClick={() => setFrage(true)}>Katalog löschen …</button>
      <Show when={frage()}>
        <Dialog titel="Katalog löschen?" onAbbrechen={() => setFrage(false)}
          knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setFrage(false)}>Abbrechen</button><button type="button" class="knopf gefahr" onClick={() => void loeschen()}>Löschen</button></>}>
          <p>„{String(p.katalog.werte.name)}“ mit {Number(p.katalog.werte.anzahl ?? 0).toLocaleString('de-DE')} Positionen löschen? Das lässt sich nicht rückgängig machen – nur neu einlesen. Positionen, die schon in LVs stehen, bleiben dort.</p>
        </Dialog>
      </Show>
    </div>
  );
}

/** Allplan-Kundenkataloge (ZIP) holen – Fehler (z. B. Baukasten noch nicht eingespielt) als Hinweis. */
export async function allplanKatalog(): Promise<void> {
  try {
    herunterladen((await holeDatei('/api/baudaten/allplan.zip')).blob, 'allplan-bauteilkatalog.zip');
    hinweis('Allplan-Katalog geladen – Ordner kukat1 … kukat5 in den Bürostandard kopieren (siehe LIESMICH.txt im ZIP).');
  } catch (e) { fehlerMelden(e); }
}
