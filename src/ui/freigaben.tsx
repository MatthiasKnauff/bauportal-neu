// Partnerportal – Freigeben (wie bisher „Teilen ohne Anmeldung“, jetzt über das Partnerportal): je Person ein persönlicher Link mit
// Ablaufdatum; die Liste der Links mit Kopieren, Senden, Öffnen, Zurückziehen und Löschen. Jede Änderung ist ein Befehl (Rückgängig).
// Was der Link zeigt, rechnet module/projekte/freigabe.ts; die Seite selbst liefert server/partner.ts.
import { For, Show, createResource, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { OPTIONEN_AB_WERK, freigabeDateien, neuerSchluessel, type FreigabeDatei, type Freigabeoptionen, type Planquelle, type Tabellenstand } from '../module/projekte/freigabe';
import { OrdnerFenster } from './ordnerfenster';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { mailSchreiben } from './versand';
import { BUERO_ID, PARTNERPORTAL_ID } from '../module/verwaltung/beipackzettel';
import { datumText as datum, heuteIso } from '../kern/datum';

export type FreigebenAuftrag = {
  projekt: string; inhalt: 'bauzeitenplan'; titel: string;
  version: string;                 // die Version, aus der ein fester Stand kommt (mitlaufend zeigt immer die gültige)
  gewerke: string[];               // zur Wahl „nur Gewerk“
  stand: () => Planquelle;         // die Daten für einen festen Stand
} | {
  projekt: string; inhalt: 'kosten' | 'tagesbericht'; titel: string;
  version: string;                 // Kostenermittlung (Version) bzw. Tagesbericht, dessen Stand freigegeben wird – immer fest
  teile?: { id: string; titel: string }[];   // was die Bauherr:in sehen soll (Tagesbericht: Wetter, Notizen, Fotos …) – alle vorgewählt
  stand: (teile: string[]) => Tabellenstand; // Kosten: Zusammenfassung und DIN 276 wie im Ausdruck; Tagesbericht: die gewählten Teile
} | {
  projekt: string; inhalt: 'gebaeude'; titel: string;
  version: string;                 // Gebäudemodell (Version) für einen festen Stand – mitlaufend zeigt immer die gültige; wie im bisherigen Bauherrenportal „Gebäude“
} | {
  projekt: string; inhalt: 'dokumente' | 'plaene'; titel: string;
  dateien: FreigabeDatei[];        // vorgewählte Dateien im Projektordner (weitere lassen sich dazunehmen)
};
const [auftrag, setAuftrag] = createSignal<FreigebenAuftrag | null>(null);
/** Das Fenster „Freigeben“ öffnen (z. B. aus dem Bauzeitenplan). */
export const freigeben = (a: FreigebenAuftrag) => setAuftrag(a);
/** Wo das Partnerportal läuft: der eigene Server (Verwaltung → Partnerportal) oder hier im Bauportal. */
export const partnerAdresse = () => String(sicht.partnerportal?.[PARTNERPORTAL_ID]?.werte.adresse ?? '').trim().replace(/\/+$/, '') || location.origin;
export const partnerLink = (schluessel: string) => `${partnerAdresse()}/partner/${schluessel}`;

const plus = (monate: number) => { const d = new Date(); d.setMonth(d.getMonth() + monate); return d.toLocaleDateString('sv'); };

/** Einen Link per Mail schicken – über den einen Mail-Dialog (zentrale Versandstelle). */
// mit Konto (06.12.2026): der Link öffnet sich erst nach der Anmeldung im Partnerportal
const ohneAnmeldung = (f: { werte: Record<string, Wert> }) => (f.werte.konto ? 'nach der Anmeldung mit Ihrem Zugang' : 'ohne Anmeldung');
export const freigabeSenden = (f: { werte: Record<string, Wert> }, titel: string, projekt: string, freie: string[] = [], ohne = ohneAnmeldung(f)) => mailSchreiben({ titel: `${titel} senden`, projekt, ids: f.werte.kontakt ? [String(f.werte.kontakt)] : [], freie,
  betreff: `${titel} ${verweisname('projekt', projekt)}`,
  text: `{anrede}\n\nüber diesen Link sehen Sie ${f.werte.inhalt === 'kosten' || f.werte.inhalt === 'tagesbericht' ? `${f.werte.inhalt === 'kosten' ? 'die' : 'den'} ${titel} im Stand vom ${datum(f.werte.erstellt)} – ${ohne}` : f.werte.inhalt === 'bauzeitenplan' || f.werte.inhalt === 'gebaeude' ? `${f.werte.inhalt === 'gebaeude' ? 'das Gebäude als 3D-Ansicht' : `den ${titel}`} – ${ohne}, ${f.werte.art === 'fest' ? 'im Stand vom ' + datum(f.werte.erstellt) : 'immer im aktuellen Stand'}` : `${f.werte.inhalt === 'angebot' ? `Ihr Online-Angebot – ${ohne}, zum Ausfüllen und Abgeben` : f.werte.inhalt === 'plaene' ? `die Pläne – ${ohne}, zum Ansehen und Einzeichnen` : `die Dokumente und Fotos – ${ohne}, zum Ansehen und Herunterladen`}`}${f.werte.gueltig_bis ? `, gültig bis ${datum(f.werte.gueltig_bis)}` : ''}:\n\n${partnerLink(String(f.werte.schluessel))}\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` });
/** Einen Link zum Einzeichnen in Dateien anlegen (derselbe Befehl wie in „Freigeben“) – gibt seine Werte zurück. */
export function planLinkAnlegen(q: { projekt: string; wer: string; kontakt: string | null; dateien: FreigabeDatei[]; bis: string }): Record<string, Wert> {
  const werte: Record<string, Wert> = { projekt: q.projekt, name: q.wer, kontakt: q.kontakt, inhalt: 'plaene', ziel: JSON.stringify(q.dateien), stand: null, optionen: null,
    gueltig_bis: q.bis || null, zurueckgezogen: false, schluessel: neuerSchluessel(), erstellt: new Date().toISOString() };
  ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte }, `Link zum Einzeichnen für ${q.wer}`);
  return werte;
}

export function FreigebenFenster() {
  return <Show when={auftrag()} keyed>{(a) => <Freigeben a={a} onZu={() => setAuftrag(null)} />}</Show>;
}

function Freigeben(p: { a: FreigebenAuftrag; onZu: () => void }) {
  const a = p.a;
  const [kontakt, setKontakt] = createSignal<string | null>(null), [name, setName] = createSignal('');
  const [bis, setBis] = createSignal(plus(3)), [art, setArt] = createSignal<'mitlaufend' | 'fest'>('mitlaufend');
  const [o, setO] = createSignal<Freigabeoptionen>({ ...OPTIONEN_AB_WERK });
  const plan = a.inhalt === 'bauzeitenplan' ? a : null;
  const kosten = a.inhalt === 'kosten' || a.inhalt === 'tagesbericht' ? a : null;   // immer ein fester Stand
  const geb = a.inhalt === 'gebaeude' ? a : null;   // mitlaufend oder fest wie der Bauzeitenplan
  const [teile, setTeile] = createSignal<string[]>(kosten?.teile?.map((t) => t.id) ?? []);
  const [dateien, setDateien] = createSignal<FreigabeDatei[]>(a.inhalt === 'dokumente' || a.inhalt === 'plaene' ? a.dateien : []), [ordner, setOrdner] = createSignal(false);
  // wie im bisherigen Bauherrenportal: an das Büro schreiben und Dateien schicken – je Link, Vorgabe aus
  // dauerhafte Partner:in mit Anmeldung (06.12.2026): der Link steht in ihrer Übersicht und öffnet sich nur angemeldet
  const [konto, setKonto] = createSignal<string | null>(null);
  const [nachrichten, setNachrichten] = createSignal(false), [hochladen, setHochladen] = createSignal(false);
  const [einzeichnen, setEinzeichnen] = createSignal(a.inhalt === 'plaene');   // Pläne zum Scribbeln: PDFs mit Zeichenebene für die Partner:in
  const inhalt = () => (plan ? 'bauzeitenplan' : geb ? 'gebaeude' : kosten ? kosten.inhalt : einzeichnen() ? 'plaene' : 'dokumente');
  const schreiben = () => darf('freigabe', 'schreiben');
  const liste = () => lebende('freigabe').filter((f) => f.werte.projekt === a.projekt && (plan ? f.werte.inhalt === 'bauzeitenplan' : geb ? f.werte.inhalt === 'gebaeude' : kosten ? f.werte.inhalt === kosten.inhalt && f.werte.ziel === kosten.version : f.werte.inhalt === 'dokumente' || f.werte.inhalt === 'plaene')).sort((x, y) => String(y.werte.erstellt ?? '').localeCompare(String(x.werte.erstellt ?? '')));
  const anlegen = () => {
    const wer = (kontakt() ? verweisname('kontakt', kontakt()!) : '') || name().trim();
    if (!wer) { hinweis('Bitte wählen oder eintragen, für wen der Link ist.', { art: 'fehler' }); return; }
    if (!plan && !geb && !kosten && !dateien().length) { hinweis('Bitte mindestens eine Datei wählen.', { art: 'fehler' }); return; }
    if (kosten?.teile && !teile().length) { hinweis('Bitte mindestens einen Teil wählen.', { art: 'fehler' }); return; }
    const fest = (!!plan || !!geb) && art() === 'fest';
    ausfuehren({ objekt: 'freigabe', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt: a.projekt, name: wer, kontakt: kontakt(), inhalt: inhalt(), ...(plan || geb ? { art: art() } : kosten ? { art: 'fest' } : {}),
      ziel: plan ? (fest ? plan.version : null) : geb ? (fest ? geb.version : null) : kosten ? kosten.version : JSON.stringify(dateien()),
      stand: fest && plan ? JSON.stringify(plan.stand()) : kosten ? JSON.stringify(kosten.stand(teile())) : null, optionen: plan ? JSON.stringify(o()) : null, gueltig_bis: bis() || null, zurueckgezogen: false,
      nachrichten: nachrichten(), hochladen: hochladen(), konto: konto(), schluessel: neuerSchluessel(), erstellt: new Date().toISOString() } }, `Freigabe für ${wer}`);
    setKontakt(null); setName(''); setKonto(null);
    hinweis(`Link für ${wer} angelegt – jetzt kopieren oder senden.`);
  };
  const kopieren = (s: string) => void navigator.clipboard.writeText(partnerLink(s)).then(() => hinweis('Link kopiert.'), () => hinweis(partnerLink(s)));
  const senden = (f: { werte: Record<string, Wert> }) => freigabeSenden(f, a.titel, a.projekt);
  return (
    <Dialog titel={`${a.titel} freigeben`} breit onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf" onClick={p.onZu}>Schließen</button>}>
      <div class="freigeben">
        <p class="still-text klein-text">Ein persönlicher Link je Person über das Partnerportal – ohne Anmeldung, zum Ansehen{plan || geb || kosten ? '' : ' und Herunterladen'}, mit Ablaufdatum und jederzeit zurückziehbar. Auf Wunsch schreibt die Person dort an das Büro oder schickt Dateien – das kommt als To-do bei dir an, Dateien liegen im Projektordner unter „Partnerportal“.</p>
        <Show when={schreiben()}>
          <fieldset class="freigeben-neu"><legend>Neuer Link</legend>
            <div class="raster">
              <FeldEingabe feld={{ name: 'kontakt', titel: 'Für wen (aus den Adressen)', art: 'verweis', ziel: 'kontakt' }} wert={kontakt()} onWert={(w) => setKontakt(w ? String(w) : null)} />
              <Show when={!kontakt()}><FeldEingabe feld={{ name: 'name', titel: 'oder Name', art: 'text' }} wert={name()} sofort onWert={(w) => setName(String(w ?? ''))} /></Show>
              <FeldEingabe feld={{ name: 'bis', titel: 'Gültig bis', art: 'datum', datumVorschlaege: [{ titel: '1 Monat', monate: 1 }, { titel: '3 Monate', monate: 3 }, { titel: '6 Monate', monate: 6 }] }}
                wert={bis()} onWert={(w) => setBis(w ? String(w) : '')} />
              <FeldEingabe feld={{ name: 'konto', titel: 'Mit Anmeldung (Konto im Partnerportal, Verwaltung → Partner:innen)', art: 'verweis', ziel: 'partner_konto' }} wert={konto()} onWert={(w) => setKonto(w ? String(w) : null)} />
              <FeldEingabe feld={{ name: 'nachrichten', titel: 'Darf Nachrichten an das Büro schreiben', art: 'ja_nein' }} wert={nachrichten()} onWert={(w) => setNachrichten(!!w)} />
              <FeldEingabe feld={{ name: 'hochladen', titel: 'Darf Dateien schicken (PDF, Fotos, Word, Excel)', art: 'ja_nein' }} wert={hochladen()} onWert={(w) => setHochladen(!!w)} />
              <Show when={plan || geb}>
                <FeldEingabe feld={{ name: 'art', titel: 'Stand', art: 'auswahl', optionen: [{ wert: 'mitlaufend', titel: 'mitlaufend' }, { wert: 'fest', titel: 'fester Stand' }] }}
                  wert={art()} onWert={(w) => setArt(w === 'fest' ? 'fest' : 'mitlaufend')} />
              </Show>
              <Show when={plan}>{(pl) => <>
                <FeldEingabe feld={{ name: 'fortschritt', titel: 'Fortschritt zeigen', art: 'ja_nein' }} wert={o().fortschritt} onWert={(w) => setO({ ...o(), fortschritt: !!w })} />
                <FeldEingabe feld={{ name: 'meilensteine', titel: 'Meilensteine zeigen', art: 'ja_nein' }} wert={o().meilensteine} onWert={(w) => setO({ ...o(), meilensteine: !!w })} />
                <Show when={pl().gewerke.length}>
                  <FeldEingabe feld={{ name: 'gewerk', titel: 'Nur ein Gewerk', art: 'auswahl', alsListe: true, optionen: [{ wert: '', titel: 'alle Gewerke' }, ...pl().gewerke.map((g) => ({ wert: g, titel: g }))] }}
                    wert={o().gewerk} onWert={(w) => setO({ ...o(), gewerk: String(w ?? '') })} />
                </Show></>}
              </Show>
            </div>
            <Show when={!kosten} fallback={<>
              <Show when={kosten?.teile}>{(T) => <div class="freigabe-teile" role="group" aria-label="Was zu sehen ist">
                <For each={T()}>{(t) => <label class="druck-haken"><input type="checkbox" checked={teile().includes(t.id)} onChange={(e) => setTeile(e.currentTarget.checked ? [...teile(), t.id] : teile().filter((x) => x !== t.id))} /> {t.titel}</label>}</For>
              </div>}</Show>
              <p class="still-text klein-text">Fester Stand: zeigt {kosten!.inhalt === 'kosten' ? 'die Kostenermittlung, wie sie jetzt ist – Zusammenfassung und Kosten nach DIN 276' : 'den Bericht, wie er jetzt ist – nur die angehakten Teile'}. Spätere Änderungen sieht die Bauherr:in erst mit einem neuen Link.</p></>}>
            <Show when={plan || geb} fallback={<div class="freigabe-dateien">
              <For each={dateien()}>{(d, i) => <div class="mail-datei"><span>{d.name} <small class="still-text">{d.pfad.includes('/') ? d.pfad.slice(0, d.pfad.lastIndexOf('/')) : ''}</small></span>
                <button type="button" class="knopf klein still" aria-label={`${d.name} herausnehmen`} onClick={() => setDateien((l) => l.filter((_, j) => j !== i()))}>✕</button></div>}</For>
              <div class="knopf-reihe"><button type="button" class="knopf klein" onClick={() => setOrdner(true)}>Weitere aus dem Projektordner …</button></div>
              <FeldEingabe feld={{ name: 'einzeichnen', titel: 'Pläne zum Einzeichnen (PDFs mit Skizze – die Striche sieht das Büro sofort)', art: 'ja_nein' }} wert={einzeichnen()} onWert={(w) => setEinzeichnen(!!w)} />
              <Show when={ordner()}><OrdnerFenster start="" datei={{ projekt: a.projekt, onDatei: (pfad) => { setOrdner(false); if (!dateien().some((x) => x.pfad === pfad)) setDateien((l) => [...l, { pfad, name: pfad.split('/').pop()! }]); } }}
                onWahl={() => setOrdner(false)} onZu={() => setOrdner(false)} /></Show>
            </div>}>
              <p class="still-text klein-text">{art() === 'fest' ? (geb ? 'Fester Stand: zeigt genau diese Version des Gebäudemodells – spätere Versionen sieht die Partner:in nicht.' : 'Fester Stand: zeigt genau den Plan von jetzt – spätere Änderungen sieht die Partner:in nicht.') : 'Mitlaufend: zeigt immer die gültige Version im aktuellen Stand.'}</p>
            </Show>
            </Show>
            <div class="knopf-reihe"><button type="button" class="knopf haupt" onClick={anlegen}>Link anlegen</button></div>
          </fieldset>
        </Show>
        <h3>Links ({liste().length})</h3>
        <Show when={liste().length} fallback={<p class="still-text">Noch keine Links.</p>}>
          <For each={liste()}>{(f) => {
            const aus = () => f.werte.zurueckgezogen === true || (!!f.werte.gueltig_bis && String(f.werte.gueltig_bis).slice(0, 10) < heuteIso());
            return <div class="freigabe-link" classList={{ aus: aus() }}>
              <div class="freigabe-kopf"><b>{String(f.werte.name ?? '')}</b>
                <span class="pille">{kosten ? `Stand ${datum(f.werte.erstellt)}` : plan || geb ? (f.werte.art === 'fest' ? `fest · ${datum(f.werte.erstellt)}` : 'mitlaufend') : `${freigabeDateien(f.werte).length} Dateien${f.werte.inhalt === 'plaene' ? ' · zum Einzeichnen' : ''}`}</span>
                <span class="still-text klein-text">{f.werte.zurueckgezogen === true ? 'zurückgezogen' : aus() ? `abgelaufen am ${datum(f.werte.gueltig_bis)}` : f.werte.gueltig_bis ? `gültig bis ${datum(f.werte.gueltig_bis)}` : 'ohne Ablauf'}
                  {f.werte.geoeffnet ? ` · zuletzt geöffnet ${datum(f.werte.geoeffnet)}` : ' · noch nicht geöffnet'}
                  {[f.werte.konto ? `mit Anmeldung (${verweisname('partner_konto', String(f.werte.konto))})` : '', f.werte.nachrichten === true ? 'schreibt' : '', f.werte.hochladen === true ? 'schickt Dateien' : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}</span></div>
              <div class="knopf-reihe">
                <button type="button" class="knopf klein" onClick={() => kopieren(String(f.werte.schluessel))}>Kopieren</button>
                <button type="button" class="knopf klein" disabled={aus()} onClick={() => senden(f)}>Senden …</button>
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

/** Unter der Karte einer Partner:in (Verwaltung → Partner:innen): Zugang senden, Stand der Anmeldung, überall abmelden, zweiten Faktor zurücksetzen. */
export function PartnerKontoZusatz(p: { zeile: Zeile }): JSX.Element {
  const [stand, { refetch }] = createResource(() => p.zeile.id, (id) => ruf<{ kennwort: boolean; geraete: number }>('/api/partner/stand', { konto: id }));
  const schreiben = () => darf('partner_konto', 'schreiben') && p.zeile.werte.gesperrt !== true;
  const tun = (pfad: string, text: string) => void ruf<{ an?: string }>(pfad, { konto: p.zeile.id }).then((r) => { hinweis(r.an ? `${text} an ${r.an}.` : text); void refetch(); }, fehlerMelden);
  const freigaben = () => lebende('freigabe').filter((f) => f.werte.konto === p.zeile.id);
  // der Server legt nur den Anmeldelink an (7 Tage, einmal) – die Mail geht über den einen Mail-Dialog, das Büro sieht sie vorher
  const zugangSenden = () => void ruf<{ an: string; adresse: string }>('/api/partner/zugang', { konto: p.zeile.id }).then((r) => {
    const buero = String(sicht.buero?.[BUERO_ID]?.werte.name ?? '');
    mailSchreiben({ titel: 'Zugang zum Partnerportal senden', ids: [], freie: [r.an], betreff: `Ihr Zugang zum Partnerportal von ${buero}`,
      text: `{anrede}\n\nwir haben für Sie einen Zugang zum Partnerportal eingerichtet. Dort sehen Sie, was wir für Sie freigegeben haben.\n\nMit diesem Link melden Sie sich an (einmal gültig, 7 Tage):\n${r.adresse}\n\nDanach können Sie unter „Mein Zugang“ ein Kennwort festlegen und Ihr Handy koppeln.\n\nMit freundlichen Grüßen\n${buero}` });
  }, fehlerMelden);
  return (
    <div class="partner-konto">
      <p class="still-text klein-text">{stand() ? `${stand()!.kennwort ? 'Kennwort festgelegt' : 'kein Kennwort (meldet sich per Link an)'} · ${p.zeile.werte.zweiter_faktor === true ? 'mit zweitem Faktor' : 'ohne zweiten Faktor'} · ${stand()!.geraete} angemeldete${stand()!.geraete === 1 ? 's Gerät' : ' Geräte'}` : ''}
        {` · ${freigaben().length} Freigabe${freigaben().length === 1 ? '' : 'n'}`}</p>
      <Show when={schreiben()}>
        <div class="knopf-reihe">
          <button type="button" class="knopf klein" onClick={zugangSenden}>Zugang senden …</button>
          <button type="button" class="knopf klein" disabled={!stand()?.geraete} onClick={() => tun('/api/partner/abmelden', 'Auf allen Geräten abgemeldet')}>Überall abmelden</button>
          <Show when={p.zeile.werte.zweiter_faktor === true}>
            <button type="button" class="knopf klein" title="Handy verloren: der zweite Faktor wird zurückgesetzt, die Partner:in ist überall abgemeldet und richtet ihn nach der nächsten Anmeldung neu ein" onClick={() => tun('/api/partner/zweiter-faktor-aus', 'Zweiter Faktor zurückgesetzt')}>Zweiten Faktor zurücksetzen</button>
          </Show>
        </div>
      </Show>
    </div>
  );
}

/** Unter der Einstellung „Partnerportal“: Stand des Abgleichs mit dem eigenen Server und „Jetzt abgleichen“. */
export function PartnerportalStand(): JSX.Element {
  const [stand, { refetch }] = createResource(() => ruf<{ adresse: string | null; schluessel: boolean; letzter: { zeit: string; eingaenge?: number; dateien?: number; fehler: string | null } | null }>('/api/partner/abgleich'));
  const [laeuft, setLaeuft] = createSignal(false);
  const jetzt = () => { setLaeuft(true); void ruf('/api/partner/abgleich', {}).then(() => refetch(), fehlerMelden).finally(() => setLaeuft(false)); };
  const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'medium' });
  return (
    <div class="partner-konto">
      <Show when={stand()} fallback={<p class="still-text klein-text">Stand wird geladen …</p>}>{(s) => (
        <>
          <p class="still-text klein-text">{!s().schluessel ? 'Läuft im Bauportal mit – für einen eigenen Server fehlt der Schlüssel im Stack (PARTNERPORTAL_SCHLUESSEL).'
            : !s().adresse ? 'Läuft im Bauportal mit (keine Adresse eingetragen).'
            : !s().letzter ? `Eigener Server: ${s().adresse} – noch nicht abgeglichen.`
            : s().letzter!.fehler ? `Eigener Server: ${s().adresse} – letzter Abgleich ${zeit(s().letzter!.zeit)} ging nicht: ${s().letzter!.fehler}`
            : `Eigener Server: ${s().adresse} – zuletzt abgeglichen ${zeit(s().letzter!.zeit)} (alle 30 Sekunden).`}</p>
          <Show when={s().adresse}><div class="knopf-reihe"><button type="button" class="knopf klein" disabled={laeuft()} onClick={jetzt}>{laeuft() ? 'Gleicht ab …' : 'Jetzt abgleichen'}</button></div></Show>
        </>
      )}</Show>
    </div>
  );
}
