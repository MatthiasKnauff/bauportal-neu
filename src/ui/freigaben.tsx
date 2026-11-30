// Partnerportal – Freigeben (wie bisher „Teilen ohne Anmeldung“, jetzt über das Partnerportal): je Person ein persönlicher Link mit
// Ablaufdatum; die Liste der Links mit Kopieren, Senden, Öffnen, Zurückziehen und Löschen. Jede Änderung ist ein Befehl (Rückgängig).
// Was der Link zeigt, rechnet module/projekte/freigabe.ts; die Seite selbst liefert server/partner.ts.
import { For, Show, createSignal } from 'solid-js';
import type { Wert } from '../kern/modell';
import { OPTIONEN_AB_WERK, neuerSchluessel, type Freigabeoptionen, type Planquelle } from '../module/projekte/freigabe';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';

export interface FreigebenAuftrag {
  projekt: string; inhalt: 'bauzeitenplan'; titel: string;
  version: string;                 // die Version, aus der ein fester Stand kommt (mitlaufend zeigt immer die gültige)
  gewerke: string[];               // zur Wahl „nur Gewerk“
  stand: () => Planquelle;         // die Daten für einen festen Stand
}
const [auftrag, setAuftrag] = createSignal<FreigebenAuftrag | null>(null);
/** Das Fenster „Freigeben“ öffnen (z. B. aus dem Bauzeitenplan). */
export const freigeben = (a: FreigebenAuftrag) => setAuftrag(a);
export const partnerLink = (schluessel: string) => `${location.origin}/partner/${schluessel}`;

const plus = (monate: number) => { const d = new Date(); d.setMonth(d.getMonth() + monate); return d.toLocaleDateString('sv'); };
const datum = (iso: Wert | undefined) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');

export function FreigebenFenster() {
  return <Show when={auftrag()} keyed>{(a) => <Freigeben a={a} onZu={() => setAuftrag(null)} />}</Show>;
}

function Freigeben(p: { a: FreigebenAuftrag; onZu: () => void }) {
  const a = p.a;
  const [kontakt, setKontakt] = createSignal<string | null>(null), [name, setName] = createSignal('');
  const [bis, setBis] = createSignal(plus(3)), [art, setArt] = createSignal<'mitlaufend' | 'fest'>('mitlaufend');
  const [o, setO] = createSignal<Freigabeoptionen>({ ...OPTIONEN_AB_WERK });
  const schreiben = () => darf('freigabe', 'schreiben');
  const liste = () => lebende('freigabe').filter((f) => f.werte.projekt === a.projekt && f.werte.inhalt === a.inhalt).sort((x, y) => String(y.werte.erstellt ?? '').localeCompare(String(x.werte.erstellt ?? '')));
  const anlegen = () => {
    const wer = (kontakt() ? verweisname('kontakt', kontakt()!) : '') || name().trim();
    if (!wer) { hinweis('Bitte wählen oder eintragen, für wen der Link ist.', { art: 'fehler' }); return; }
    ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt: a.projekt, name: wer, kontakt: kontakt(), inhalt: a.inhalt, art: art(), ziel: art() === 'fest' ? a.version : null,
      stand: art() === 'fest' ? JSON.stringify(a.stand()) : null, optionen: JSON.stringify(o()), gueltig_bis: bis() || null, zurueckgezogen: false,
      schluessel: neuerSchluessel(), erstellt: new Date().toISOString() } }, `Freigabe für ${wer}`);
    setKontakt(null); setName('');
    hinweis(`Link für ${wer} angelegt – jetzt kopieren oder senden.`);
  };
  const kopieren = (s: string) => void navigator.clipboard.writeText(partnerLink(s)).then(() => hinweis('Link kopiert.'), () => hinweis(partnerLink(s)));
  const senden = (f: { werte: Record<string, Wert> }) => mailSchreiben({ titel: `${a.titel} senden`, projekt: a.projekt, ids: f.werte.kontakt ? [String(f.werte.kontakt)] : [],
    betreff: `${a.titel} ${verweisname('projekt', a.projekt)}`,
    text: `{anrede}\n\nüber diesen Link sehen Sie den ${a.titel} – ohne Anmeldung, ${f.werte.art === 'fest' ? 'im Stand vom ' + datum(f.werte.erstellt) : 'immer im aktuellen Stand'}${f.werte.gueltig_bis ? `, gültig bis ${datum(f.werte.gueltig_bis)}` : ''}:\n\n${partnerLink(String(f.werte.schluessel))}\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}`,
    freieAdresse: true });
  return (
    <Dialog titel={`${a.titel} freigeben`} breit onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf" onClick={p.onZu}>Schließen</button>}>
      <div class="freigeben">
        <p class="still-text klein-text">Ein persönlicher Link je Person über das Partnerportal – ohne Anmeldung, nur zum Ansehen, mit Ablaufdatum und jederzeit zurückziehbar.</p>
        <Show when={schreiben()}>
          <fieldset class="freigeben-neu"><legend>Neuer Link</legend>
            <div class="raster">
              <FeldEingabe feld={{ name: 'kontakt', titel: 'Für wen (aus den Adressen)', art: 'verweis', ziel: 'kontakt' }} wert={kontakt()} onWert={(w) => setKontakt(w ? String(w) : null)} />
              <Show when={!kontakt()}><FeldEingabe feld={{ name: 'name', titel: 'oder Name', art: 'text' }} wert={name()} sofort onWert={(w) => setName(String(w ?? ''))} /></Show>
              <FeldEingabe feld={{ name: 'bis', titel: 'Gültig bis', art: 'datum', datumVorschlaege: [{ titel: '1 Monat', monate: 1 }, { titel: '3 Monate', monate: 3 }, { titel: '6 Monate', monate: 6 }] }}
                wert={bis()} onWert={(w) => setBis(w ? String(w) : '')} />
              <FeldEingabe feld={{ name: 'art', titel: 'Stand', art: 'auswahl', optionen: [{ wert: 'mitlaufend', titel: 'mitlaufend' }, { wert: 'fest', titel: 'fester Stand' }] }}
                wert={art()} onWert={(w) => setArt(w === 'fest' ? 'fest' : 'mitlaufend')} />
              <FeldEingabe feld={{ name: 'fortschritt', titel: 'Fortschritt zeigen', art: 'ja_nein' }} wert={o().fortschritt} onWert={(w) => setO({ ...o(), fortschritt: !!w })} />
              <FeldEingabe feld={{ name: 'meilensteine', titel: 'Meilensteine zeigen', art: 'ja_nein' }} wert={o().meilensteine} onWert={(w) => setO({ ...o(), meilensteine: !!w })} />
              <Show when={a.gewerke.length}>
                <FeldEingabe feld={{ name: 'gewerk', titel: 'Nur ein Gewerk', art: 'auswahl', alsListe: true, optionen: [{ wert: '', titel: 'alle Gewerke' }, ...a.gewerke.map((g) => ({ wert: g, titel: g }))] }}
                  wert={o().gewerk} onWert={(w) => setO({ ...o(), gewerk: String(w ?? '') })} />
              </Show>
            </div>
            <p class="still-text klein-text">{art() === 'fest' ? 'Fester Stand: zeigt genau den Plan von jetzt – spätere Änderungen sieht die Partner:in nicht.' : 'Mitlaufend: zeigt immer die gültige Version im aktuellen Stand.'}</p>
            <div class="knopf-reihe"><button type="button" class="knopf haupt" onClick={anlegen}>Link anlegen</button></div>
          </fieldset>
        </Show>
        <h3>Links ({liste().length})</h3>
        <Show when={liste().length} fallback={<p class="still-text">Noch keine Links.</p>}>
          <For each={liste()}>{(f) => {
            const aus = () => f.werte.zurueckgezogen === true || (!!f.werte.gueltig_bis && String(f.werte.gueltig_bis).slice(0, 10) < new Date().toLocaleDateString('sv'));
            return <div class="freigabe-link" classList={{ aus: aus() }}>
              <div class="freigabe-kopf"><b>{String(f.werte.name ?? '')}</b>
                <span class="pille">{f.werte.art === 'fest' ? `fest · ${datum(f.werte.erstellt)}` : 'mitlaufend'}</span>
                <span class="still-text klein-text">{f.werte.zurueckgezogen === true ? 'zurückgezogen' : aus() ? `abgelaufen am ${datum(f.werte.gueltig_bis)}` : f.werte.gueltig_bis ? `gültig bis ${datum(f.werte.gueltig_bis)}` : 'ohne Ablauf'}
                  {f.werte.geoeffnet ? ` · zuletzt geöffnet ${datum(f.werte.geoeffnet)}` : ' · noch nicht geöffnet'}</span></div>
              <div class="knopf-reihe">
                <button type="button" class="knopf klein" onClick={() => kopieren(String(f.werte.schluessel))}>Kopieren</button>
                <button type="button" class="knopf klein" disabled={aus()} onClick={() => senden(f)}>Senden …</button>
                <button type="button" class="knopf klein" onClick={() => window.open(partnerLink(String(f.werte.schluessel)), '_blank', 'noopener')}>Öffnen</button>
                <Show when={schreiben()}>
                  <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'freigabe', art: 'aendern', objektId: f.id, werte: { zurueckgezogen: f.werte.zurueckgezogen !== true } }, f.werte.zurueckgezogen === true ? 'Link wieder freigeben' : 'Link zurückziehen')}>
                    {f.werte.zurueckgezogen === true ? 'Wieder freigeben' : 'Zurückziehen'}</button>
                </Show>
                <Show when={darf('freigabe', 'loeschen')}><button type="button" class="knopf klein still" onClick={() => ausfuehren({ objekt: 'freigabe', art: 'loeschen', objektId: f.id }, 'Link löschen')}>Löschen</button></Show>
              </div>
            </div>;
          }}</For>
        </Show>
      </div>
    </Dialog>
  );
}
