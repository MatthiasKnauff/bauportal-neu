// Partnerportal – Freigeben (Neuanfang 06.12.2026): der Terminplan für die Bauherr:in, je Person ein persönlicher Link mit Ablaufdatum
// (ohne Anmeldung); die Liste der Links mit Kopieren, Senden, Öffnen, Zurückziehen und Löschen. Jede Änderung ist ein Befehl (Rückgängig).
// Die Links der Bieter:innen (Online-Angebot) entstehen beim Versand des LV (ui/ava.tsx). Die Seite selbst liefert server/partner.ts.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Wert } from '../kern/modell';
import { OPTIONEN_AB_WERK, neuerSchluessel, type Freigabeoptionen, type Planquelle } from '../module/projekte/freigabe';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, neueKennung, ruf, zustand } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
import { BUERO_ID, PARTNERPORTAL_ID } from '../module/verwaltung/beipackzettel';
import { datumText as datum, heuteIso } from '../kern/datum';
import { vomServer } from './unterbau/vomserver';

export type FreigebenAuftrag = { projekt: string; inhalt: 'vergabe'; titel: string; lv: string; lvTitel: string }
  | { projekt: string; inhalt: 'kosten'; titel: string; stand: () => { titel: string; text: string; zeilen: [string, string][] } }   // Kostenstand (19.12.2026): immer ein fester Stand
  | {   // Vergabevorschlag: die Bauherr:in gibt online frei (08.12.2026)
  projekt: string; inhalt: 'bauzeitenplan'; titel: string;
  version: string;                 // die Version, aus der ein fester Stand kommt (mitlaufend zeigt immer die gültige)
  gewerke: string[];               // zur Wahl „nur diese Gewerke“
  stand: () => Planquelle;         // die Daten für einen festen Stand
};
const [auftrag, setAuftrag] = createSignal<FreigebenAuftrag | null>(null);
/** Das Fenster „Freigeben“ öffnen (aus dem Bauzeitenplan). */
export const freigeben = (a: FreigebenAuftrag) => setAuftrag(a);
/** Wo das Partnerportal läuft: der eigene Server (Verwaltung → Partnerportal) oder hier im Bauportal. */
// Wohin die Links zeigen: auf den eigenen Server nur, wenn das Bauportal wirklich dorthin abgleicht (Adresse UND Schlüssel im Stack) –
// sonst kennt der eigene Server die Freigabe nicht („Link gilt nicht“, 06.12.2026). Das sagt der Server; ohne Abgleich das Bauportal selbst.
const [abgleichAdresse] = vomServer(() => (zustand()?.benutzer ? String(sicht.partnerportal?.[PARTNERPORTAL_ID]?.werte.adresse ?? '') : undefined),
  () => ruf<{ adresse: string | null }>('/api/partner/abgleich').then((x) => x.adresse), null as string | null);
export const partnerAdresse = () => (abgleichAdresse() ?? '').replace(/\/+$/, '') || location.origin;
export const partnerLink = (schluessel: string) => `${partnerAdresse()}/partner/${schluessel}`;

const plus = (monate: number) => { const d = new Date(); d.setMonth(d.getMonth() + monate); return d.toLocaleDateString('sv'); };

/** Einen Link per Mail schicken – über den einen Mail-Dialog (zentrale Versandstelle). */
export const freigabeSenden = (f: { werte: Record<string, Wert> }, titel: string, projekt: string, freie: string[] = []) => mailSchreiben({ titel: `${titel} senden`, projekt, ids: f.werte.kontakt ? [String(f.werte.kontakt)] : [], freie,
  betreff: `${titel} ${verweisname('projekt', projekt)}`,
  text: f.werte.inhalt === 'skizze' ? `{anrede}\n\nüber diesen Link öffnen Sie den ${titel} und können darin einzeichnen – ohne Anmeldung${f.werte.gueltig_bis ? `, gültig bis ${datum(f.werte.gueltig_bis)}` : ''}. Ihre Striche sehen wir im Büro; den Plan können Sie dort auch herunterladen:\n\n${partnerLink(String(f.werte.schluessel))}`
  : f.werte.inhalt === 'vergabe' ? `{anrede}\n\nüber diesen Link sehen Sie unseren Vergabevorschlag und können die Vergabe dort freigeben oder eine Rückfrage stellen. Beim ersten Aufruf legen Sie ein Passwort fest${f.werte.gueltig_bis ? `; der Link gilt bis ${datum(f.werte.gueltig_bis)}` : ''}:\n\n${partnerLink(String(f.werte.schluessel))}\n\nMit freundlichen Grüßen\n{signatur}`
  : `{anrede}\n\nüber diesen Link sehen Sie den ${titel} – ohne Anmeldung, ${f.werte.art === 'fest' ? 'im Stand vom ' + datum(f.werte.erstellt) : 'immer im aktuellen Stand'}${f.werte.gueltig_bis ? `, gültig bis ${datum(f.werte.gueltig_bis)}` : ''}:\n\n${partnerLink(String(f.werte.schluessel))}\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` });

type AbgleichStand = { adresse: string | null; eingetragen: string; verbunden: boolean; letzter: { zeit: string; eingaenge?: number; dateien?: number; fehler: string | null } | null };
export function FreigebenFenster() {
  return <Show when={auftrag()} keyed>{(a) => <Freigeben a={a} onZu={() => setAuftrag(null)} />}</Show>;
}

function Freigeben(p: { a: FreigebenAuftrag; onZu: () => void }) {
  const a = p.a;
  const [kontakt, setKontakt] = createSignal<string | null>(null), [name, setName] = createSignal('');
  const [bis, setBis] = createSignal(plus(a.inhalt === 'vergabe' ? 1 : 3)), [art, setArt] = createSignal<'mitlaufend' | 'fest'>('mitlaufend');
  const [o, setO] = createSignal<Freigabeoptionen>({ ...OPTIONEN_AB_WERK });
  const schreiben = () => darf('freigabe', 'schreiben');
  const liste = () => lebende('freigabe').filter((f) => f.werte.projekt === a.projekt && f.werte.inhalt === a.inhalt && (a.inhalt !== 'vergabe' || f.werte.ziel === a.lv)).sort((x, y) => String(y.werte.erstellt ?? '').localeCompare(String(x.werte.erstellt ?? '')));
  const anlegen = () => {
    const wer = (kontakt() ? verweisname('kontakt', kontakt()!) : '') || name().trim();
    if (!wer) { hinweis('Bitte wählen oder eintragen, für wen der Link ist.', { art: 'fehler' }); return; }
    if (a.inhalt === 'vergabe') ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt: a.projekt, name: wer, kontakt: kontakt(), inhalt: 'vergabe', art: 'mitlaufend', ziel: a.lv, stand: JSON.stringify({ titel: a.lvTitel }), optionen: null,
      gueltig_bis: bis() || null, zurueckgezogen: false, schluessel: neuerSchluessel(), erstellt: new Date().toISOString() } }, `Freigabe für ${wer}`);
    else if (a.inhalt === 'kosten') ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt: a.projekt, name: wer, kontakt: kontakt(), inhalt: 'kosten', art: 'fest', ziel: null, stand: JSON.stringify(a.stand()), optionen: null,
      gueltig_bis: bis() || null, zurueckgezogen: false, schluessel: neuerSchluessel(), erstellt: new Date().toISOString() } }, `Freigabe für ${wer}`);
    else { const fest = art() === 'fest';
    ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt: a.projekt, name: wer, kontakt: kontakt(), inhalt: 'bauzeitenplan', art: art(), ziel: fest ? a.version : null,
      stand: fest ? JSON.stringify(a.stand()) : null, optionen: JSON.stringify(o()), gueltig_bis: bis() || null, zurueckgezogen: false,
      schluessel: neuerSchluessel(), erstellt: new Date().toISOString() } }, `Freigabe für ${wer}`); }
    setKontakt(null); setName('');
    hinweis(`Link für ${wer} angelegt – jetzt kopieren oder senden.`);
  };
  const kopieren = (s: string) => void navigator.clipboard.writeText(partnerLink(s)).then(() => hinweis('Link kopiert.'), () => hinweis(partnerLink(s)));
  return (
    <Dialog titel={`${a.titel} freigeben`} breit onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf" onClick={p.onZu}>Schließen</button>}>
      <div class="freigeben">
        <p class="still-text klein-text">{a.inhalt === 'vergabe' ? 'Ein persönlicher Link für die Bauherr:in über das Partnerportal – mit eigenem Passwort. Dort sieht sie den Vergabevorschlag als PDF und gibt die Vergabe frei oder stellt eine Rückfrage. Die Freigabe steht danach am LV, dazu kommt ein To-do.' : 'Ein persönlicher Link je Person über das Partnerportal – ohne Anmeldung, zum Ansehen, mit Ablaufdatum und jederzeit zurückziehbar.'}</p>
        <Show when={schreiben()}>
          <fieldset class="freigeben-neu"><legend>Neuer Link</legend>
            <div class="raster">
              <FeldEingabe feld={{ name: 'kontakt', titel: 'Für wen (aus den Adressen)', art: 'verweis', ziel: 'kontakt' }} wert={kontakt()} onWert={(w) => setKontakt(w ? String(w) : null)} />
              <Show when={!kontakt()}><FeldEingabe feld={{ name: 'name', titel: 'oder Name', art: 'text' }} wert={name()} sofort onWert={(w) => setName(String(w ?? ''))} /></Show>
              <FeldEingabe feld={{ name: 'bis', titel: 'Gültig bis', art: 'datum', datumVorschlaege: [{ titel: '1 Monat', monate: 1 }, { titel: '3 Monate', monate: 3 }, { titel: '6 Monate', monate: 6 }] }}
                wert={bis()} onWert={(w) => setBis(w ? String(w) : '')} />
              <Show when={a.inhalt === 'bauzeitenplan' && a} keyed>{(a) => <>
              <FeldEingabe feld={{ name: 'art', titel: 'Stand', art: 'auswahl', optionen: [{ wert: 'mitlaufend', titel: 'mitlaufend' }, { wert: 'fest', titel: 'fester Stand' }] }}
                wert={art()} onWert={(w) => setArt(w === 'fest' ? 'fest' : 'mitlaufend')} />
              <FeldEingabe feld={{ name: 'fortschritt', titel: 'Fortschritt zeigen', art: 'ja_nein' }} wert={o().fortschritt} onWert={(w) => setO({ ...o(), fortschritt: !!w })} />
              <FeldEingabe feld={{ name: 'meilensteine', titel: 'Meilensteine zeigen', art: 'ja_nein' }} wert={o().meilensteine} onWert={(w) => setO({ ...o(), meilensteine: !!w })} />
              {/* nur bestimmte Gewerke: Häkchen je Gewerk (Baustein Feld „mehrfach“) – keins gewählt = alle */}
              <Show when={a.gewerke.length}>
                <FeldEingabe feld={{ name: 'gewerke', titel: 'Nur diese Gewerke (keins gewählt = alle)', art: 'mehrfach', optionen: a.gewerke.map((g, i) => ({ wert: String(i), titel: g })) }}
                  wert={o().gewerke.map((g) => a.gewerke.indexOf(g)).filter((i) => i >= 0).join(',')} onWert={(w) => setO({ ...o(), gewerke: String(w ?? '').split(',').filter(Boolean).map((i) => a.gewerke[Number(i)]!).filter(Boolean) })} />
              </Show>
              </>}</Show>
            </div>
            <p class="still-text klein-text">{a.inhalt === 'vergabe' ? 'Zeigt den Vergabevorschlag im aktuellen Stand.' : a.inhalt === 'kosten' ? 'Fester Stand: zeigt die Kosten von jetzt – für einen neueren Stand einen neuen Link anlegen.' : art() === 'fest' ? 'Fester Stand: zeigt genau den Plan von jetzt – spätere Änderungen sieht die Bauherr:in nicht.' : 'Mitlaufend: zeigt immer die gültige Version im aktuellen Stand.'}</p>
            <div class="knopf-reihe"><button type="button" class="knopf haupt" onClick={anlegen}>Link anlegen</button></div>
          </fieldset>
        </Show>
        <Show when={a.inhalt === 'vergabe' && sicht.lv?.[a.lv]?.werte.vergabe_frei_am ? sicht.lv[a.lv]!.werte : null}>{(w) =>
          <p><span class="pille gut">freigegeben</span> am {datum(w().vergabe_frei_am)}{w().vergabe_frei_durch ? ` durch ${String(w().vergabe_frei_durch)}` : ''}</p>}</Show>
        <h3>Links ({liste().length})</h3>
        <Show when={liste().length} fallback={<p class="still-text">Noch keine Links.</p>}>
          <For each={liste()}>{(f) => {
            const aus = () => f.werte.zurueckgezogen === true || (!!f.werte.gueltig_bis && String(f.werte.gueltig_bis).slice(0, 10) < heuteIso());
            return <div class="freigabe-link" classList={{ aus: aus() }}>
              <div class="freigabe-kopf"><b>{String(f.werte.name ?? '')}</b>
                <span class="pille">{a.inhalt === 'vergabe' ? 'mit Passwort' : f.werte.art === 'fest' ? `fest · ${datum(f.werte.erstellt)}` : 'mitlaufend'}</span>
                <span class="still-text klein-text">{f.werte.zurueckgezogen === true ? 'zurückgezogen' : aus() ? `abgelaufen am ${datum(f.werte.gueltig_bis)}` : f.werte.gueltig_bis ? `gültig bis ${datum(f.werte.gueltig_bis)}` : 'ohne Ablauf'}
                  {f.werte.geoeffnet ? ` · zuletzt geöffnet ${datum(new Date(String(f.werte.geoeffnet)).toLocaleDateString('sv'))}` : ' · noch nicht geöffnet'}</span></div>
              <div class="knopf-reihe">
                <button type="button" class="knopf klein" onClick={() => kopieren(String(f.werte.schluessel))}>Kopieren</button>
                <button type="button" class="knopf klein" disabled={aus()} onClick={() => freigabeSenden(f, a.titel, a.projekt)}>Senden …</button>
                <button type="button" class="knopf klein" onClick={() => window.open(partnerLink(String(f.werte.schluessel)), '_blank', 'noopener')}>Öffnen</button>
                <Show when={schreiben()}>
                  <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'freigabe', art: 'aendern', objektId: f.id, werte: { zurueckgezogen: f.werte.zurueckgezogen !== true } }, f.werte.zurueckgezogen === true ? 'Link wieder freigeben' : 'Link zurückziehen')}>
                    {f.werte.zurueckgezogen === true ? 'Wieder freigeben' : 'Zurückziehen'}</button>
                </Show>
                <Show when={darf('freigabe', 'loeschen')}><button type="button" class="knopf klein gefahr" onClick={() => ausfuehren({ objekt: 'freigabe', art: 'loeschen', objektId: f.id }, 'Link löschen')}>Löschen</button></Show>
              </div>
            </div>;
          }}</For>
        </Show>
      </div>
    </Dialog>
  );
}

/** Unter der Einstellung „Partnerportal“: Stand des Abgleichs mit dem eigenen Server und „Jetzt abgleichen“. */
export function PartnerportalStand(): JSX.Element {
  const [stand, { refetch }] = vomServer(() => true, () => ruf<AbgleichStand>('/api/partner/abgleich'), undefined as AbgleichStand | undefined);
  const [laeuft, setLaeuft] = createSignal(false);
  const tun = (pfad: string, danach?: string) => { setLaeuft(true); void ruf(pfad, {}).then(() => { refetch(); if (danach) hinweis(danach); }, fehlerMelden).finally(() => setLaeuft(false)); };
  const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'medium' });
  return (
    <div class="partner-stand">
      <Show when={stand()} fallback={<p class="still-text klein-text">Stand wird geladen …</p>}>{(s) => (
        <>
          <p class="still-text klein-text">{!s().eingetragen ? 'Läuft im Bauportal mit (keine Adresse eingetragen).'
            : !s().verbunden ? `Noch nicht verbunden mit ${s().eingetragen} – bis dahin laufen die Links im Bauportal mit.`
            : !s().letzter ? `Verbunden mit ${s().adresse} – noch nicht abgeglichen.`
            : s().letzter!.fehler ? `Verbunden mit ${s().adresse} – letzter Abgleich ${zeit(s().letzter!.zeit)} ging nicht: ${s().letzter!.fehler}`
            : `Verbunden mit ${s().adresse} – zuletzt abgeglichen ${zeit(s().letzter!.zeit)} (alle 30 Sekunden).`}</p>
          <Show when={s().eingetragen && darf('partnerportal', 'schreiben')}>
            <div class="knopf-reihe">
              <Show when={!s().verbunden} fallback={<>
                <button type="button" class="knopf klein" disabled={laeuft()} onClick={() => tun('/api/partner/abgleich')}>{laeuft() ? 'Gleicht ab …' : 'Jetzt abgleichen'}</button>
                <button type="button" class="knopf klein" disabled={laeuft()} title="Die Verbindung lösen – danach laufen die Links wieder im Bauportal, das Partnerportal kann neu verbunden werden" onClick={() => tun('/api/partner/trennen', 'Getrennt – die Links laufen wieder im Bauportal.')}>Trennen</button></>}>
                <button type="button" class="knopf klein haupt" disabled={laeuft()} title="Einen Schlüssel erzeugen und dem Partnerportal übergeben – es nimmt nur die erste Verbindung an" onClick={() => tun('/api/partner/verbinden', 'Verbunden – der Abgleich läuft.')}>{laeuft() ? 'Verbindet …' : 'Verbinden'}</button>
              </Show>
            </div>
          </Show>
        </>)}</Show>
    </div>
  );
}
