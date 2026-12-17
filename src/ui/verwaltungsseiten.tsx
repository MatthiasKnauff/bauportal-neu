// Seiten der Verwaltung und „Für mich“ (aus ansichten.tsx gelöst, Ratschlag Prüf-KI 01.12.2026): Ablage und Projektordner,
// Ablageordner je Rolle, Kennwort eines Benutzers, Mein Konto, Darstellung.
import { MeineAblage } from './ablagefrage';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { MeineMeldungen } from './meldungen';
import { MeineUnterschrift } from './baukasten/unterschrift';
import { HandyGeraete } from './handy';
import { FeldEingabe } from './baukasten/feld';
import { MeinPostfach } from './versand';
import { Darstellungsseite } from './designwahl';
import { For, Show, createEffect, createResource, createSignal } from 'solid-js';
import { rolleId } from '../kern/rechte';
import type { Zeile } from '../kern/befehl';
import { ausfuehren, ausfuehrenMehrere, sicht, lebende } from './unterbau/abgleich';
import { darf, ich, istAdmin, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { FormularDialog } from './baukasten/formular';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { Detailkarte } from './baukasten/detailkarte';
import { VorOrtErkennen } from './vorort';
import { Rahmen } from './baukasten/rahmen';
import { MeinOrdnerWahl } from './dateien';
import { OrdnerFenster } from './ordnerfenster';
import { projektLoeschenOeffnen } from './projektloeschen';
import { spaltenZiehbar } from './baukasten/spalten';
import { pruefzeile } from './baukasten/pruefzeile';
import { SIGNATUR_PLATZHALTER, SIGNATUR_STANDARD, htmlBereinigen, htmlHatInhalt, signaturHtml, signaturText, textZuHtml } from '../kern/signatur';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { SCHRITT_TITEL } from './bautagebuch';
import { holen, merken } from './unterbau/speicher';
import { appOeffnen } from './sprung';


// ---------- Projektkarte: Ordner auf dem Dateiserver (Entscheidung 15.12.2026: nur noch in der Karte, die Liste unter „Ablage & Server“ entfällt) ----------
export function ProjektOrdnerWahl(p: { projekt: Zeile }) {
  const [wahl, setWahl] = createSignal(false);
  const setzen = (ordner: string) => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: p.projekt.id, werte: { ordner } }, ordner ? `Ordner von „${String(p.projekt.werte.name ?? '')}“ zuordnen` : `Ordner von „${String(p.projekt.werte.name ?? '')}“: wieder nach Projektnummer`);
  return (
    <fieldset class="projekt-ordner"><legend>Ordner auf dem Dateiserver</legend>
      <div class="reihe"><span title={String(p.projekt.werte.ordner ?? '')}>{String(p.projekt.werte.ordner ?? '') || <span class="still-text">nach Projektnummer</span>}</span>
        <Show when={darf('projekt', 'schreiben')}><span class="reihe knoepfe-zeile">
          <button type="button" class="knopf klein" onClick={() => setWahl(true)} aria-label={`Ordner für ${String(p.projekt.werte.name ?? '')} wählen`}>wählen …</button>
          <Show when={p.projekt.werte.ordner}><button type="button" class="knopf klein still" title="wieder nach der Projektnummer finden (Ordner, dessen Name mit ihr beginnt)" onClick={() => setzen('')}>nach Projektnummer</button></Show></span></Show></div>
      <Show when={wahl()}><OrdnerFenster start={String(p.projekt.werte.ordner ?? '')} onZu={() => setWahl(false)} onWahl={(pfad) => { setWahl(false); setzen(pfad); }} /></Show>
    </fieldset>
  );
}

/** Unten in der Projektkarte (Entscheidung 15.12.2026): Archivieren und Löschen – derselbe Ort, ob aus der Kopfleiste oder der Verwaltung. */
export function ProjektAktionen(p: { projekt: Zeile }) {
  const archiv = () => p.projekt.werte.status === 'archiviert';
  return (
    <Show when={darf('projekt', 'schreiben') || darf('projekt', 'loeschen')}>
      <div class="reihe projekt-aktionen">
        <Show when={darf('projekt', 'schreiben')}><button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: p.projekt.id, werte: { status: archiv() ? 'aktiv' : 'archiviert' } }, archiv() ? `„${String(p.projekt.werte.name ?? '')}“ wieder aktiv` : `„${String(p.projekt.werte.name ?? '')}“ archivieren`)}>{archiv() ? 'Wieder aktiv' : 'Archivieren'}</button></Show>
        <Show when={darf('projekt', 'loeschen')}><button type="button" class="knopf klein gefahr" onClick={() => projektLoeschenOeffnen(p.projekt.id)}>Löschen …</button></Show>
      </div>
    </Show>
  );
}

// ---------- Verwaltung: VPN-Tunnel zum Büro (08.12.2026, Mock „Bauportal: Tunnel in Ablage & Server“) ----------
// Nur sichtbar, wenn das Bauportal außer Haus läuft und ein Tunnel eingerichtet ist (Deploy-Automatik). Grün: Kontakt in den letzten
// 3 Minuten und Dateiserver erreichbar; sonst rot mit Hinweisen, was im Büro zu prüfen ist.
interface TunnelStand { an: boolean; endpunkt?: string; handshake?: number; jetzt?: number; dateiserver?: string; erreichbar?: boolean }
function VpnTunnel() {
  const [t, setT] = createSignal<TunnelStand | null>(null);
  void ruf<TunnelStand>('/api/ablage/tunnel').then(setT);
  const vor = (s: TunnelStand) => (s.handshake ? Math.max(0, Math.round(((s.jetzt ?? 0) - s.handshake) / 60)) : null);
  // Maßstab ist der Dateiserver: antwortet er, steht der Tunnel. Die letzte Aushandlung schreibt der Tunnel nur alle paar Sekunden –
  // gleich nach dem Start steht dort noch keine, obwohl die Verbindung schon läuft (08.12.2026).
  const gut = (s: TunnelStand) => !!s.erreichbar;
  return (
    <Show when={t()?.an ? t() : null}>{(s) => (
      <fieldset class="vpn-tunnel">
        <legend>Verbindung zum Büro</legend>
        <div class="reihe" classList={{ 'gut-text': gut(s()), 'feld-fehler': !gut(s()) }}>
          <strong>{gut(s()) ? 'VPN-Tunnel – verbunden' : vor(s()) === null ? 'VPN-Tunnel – noch keine Verbindung'
            : vor(s())! <= 3 ? 'VPN-Tunnel steht – der Dateiserver antwortet nicht' : `VPN-Tunnel – seit ${vor(s())} Min. keine Verbindung`}</strong>
        </div>
        <p class="still-text">Gegenstelle {s().endpunkt || '–'}{vor(s()) !== null ? ` · letzter Kontakt vor ${vor(s())} Min.` : ''} · Dateiserver {s().dateiserver} {s().erreichbar ? 'erreichbar' : 'nicht erreichbar'}</p>
        <Show when={!gut(s())}><p class="hinweis-kasten">Pläne &amp; Dateien und die Projektordner sind solange nicht erreichbar. Im Büro prüfen: Ist der Router online? Ist dort die VPN-Verbindung (WireGuard) „Bauportal“ aktiv? Hat sich die öffentliche Adresse des Büros geändert?</p></Show>
        <p class="still-text">Das Bauportal läuft außer Haus; nur der Dateiserver ist über den VPN-Tunnel erreichbar. Eingerichtet über die Deploy-Automatik – dort auch ändern.</p>
      </fieldset>
    )}</Show>
  );
}

// ---------- Verwaltung: Verbindung zur Ablage ----------
export function AblageVerbindung() {
  const m = () => modell('ablage');
  const z = () => sicht.ablage?.[m().einzeln!];
  const [lage, setLage] = createSignal<{ eingerichtet: boolean; kennwortGesetzt: boolean; nurLesen: boolean } | null>(null);
  const pz = pruefzeile();
  const [kennwort, setKennwort] = createSignal(false);
  const holeLage = () => ruf<{ eingerichtet: boolean; kennwortGesetzt: boolean; nurLesen: boolean }>('/api/ablage/zustand').then(setLage);
  void holeLage();
  const pruefen = () => pz.pruefen('Verbindung wird geprüft …', async () => { const r = await ruf<{ ordner: number; dateien: number }>('/api/ablage/pruefen', {}); return `Verbindung steht. In der Freigabe liegen ${r.ordner} Ordner und ${r.dateien} Dateien.`; });
  return (
    <Rahmen schluessel="verwaltung.ablage" inhalt={<section class="blatt frei"><VpnTunnel /><Show when={z()} fallback={<p class="still-text">Wird geladen …</p>}>{(zeile) => (
      <Detailkarte modell={m()} zeile={zeile()} zusatz={() => (
        <fieldset>
          <legend>Kennwort und Prüfung</legend>
          
          <Show when={lage()?.nurLesen}><p class="hinweis-kasten">Testserver: Die Ablage wird hier nur gelesen. Auf dem Dateiserver wird nichts angelegt, geändert oder gelöscht.</p></Show>
          <div class="reihe"><button class="knopf" onClick={() => setKennwort(true)}>Kennwort eintragen …</button><button class="knopf haupt" onClick={pruefen}>Verbindung prüfen</button></div>
          <pz.Zeile />
          <Show when={kennwort()}>
            <FormularDialog titel="Kennwort für den Dateiserver" onZu={() => setKennwort(false)} knopf="Speichern" pfad="/api/ablage/kennwort" felder={[{ name: 'kennwort', titel: 'Kennwort des Benutzers auf dem Dateiserver', typ: 'password', auto: 'new-password' }]}
                onFertig={() => { setKennwort(false); hinweis('Kennwort gespeichert.'); void holeLage(); }} />
          </Show>
        </fieldset>
      )} />
    )}</Show><AblageRollen /></section>} />
  );
}

// ---------- Verwaltung: Ablageordner je Rolle (kern/ablageordner) – Vorgabe des Büros oder fest ----------
function AblageRollen() {
  const rollen = () => zustand()!.module.flatMap((m) => m.ablagerollen ?? []);
  const arten = (rolle: string) => zustand()!.module.flatMap((m) => [...(m.dokumentarten ?? []).filter((d) => d.rolle === rolle).map((d) => d.titel), ...(m.ausdrucke ?? []).filter((a) => a.rolle === rolle).map((a) => `${a.titel} (Ausdruck)`)]);
  const regel = (rolle: string) => lebende('ablageregel').find((x) => x.werte.rolle === rolle);
  const setze = (rolle: string, werte: { ordner?: string; fest?: boolean }) => {
    const r = regel(rolle);
    if (r) ausfuehren({ objekt: 'ablageregel', art: 'aendern', objektId: r.id, werte }, 'Ablageordner einstellen');
    else ausfuehren({ objekt: 'ablageregel', art: 'anlegen', objektId: neueKennung(), werte: { rolle, ordner: '', fest: false, ...werte } }, 'Ablageordner einstellen');
  };
  const schreiben = () => darf('ablageregel', 'schreiben');
  // heißt ein Ordner jetzt anders: fragen, ob der vorhandene Ordner in den Projekten mit umbenannt wird (Entscheidung 06.12.2026: jedes Mal fragen)
  const [frage, setFrage] = createSignal<{ alt: string; neu: string; projekte: string[]; nurLesen: boolean; von: string; nach: string } | null>(null);
  const ordnerSetzen = (r: { id: string; ordner: string }, wert: string) => {
    const alt = String(regel(r.id)?.werte.ordner ?? '') || r.ordner, neu = wert || r.ordner;
    setze(r.id, { ordner: wert });
    if (alt !== neu) void ruf<{ projekte: string[]; nurLesen: boolean; von?: string; nach?: string }>('/api/ablage/rolle-umbenennen', { alt, neu })
      .then((x) => { if (x.projekte.length) setFrage({ alt, neu, projekte: x.projekte, nurLesen: x.nurLesen, von: x.von ?? '', nach: x.nach ?? '' }); }, fehlerMelden);
  };
  const umbenennen = (f: { alt: string; neu: string }) => {
    setFrage(null);
    void ruf<{ umbenannt: number; fehler: string[] }>('/api/ablage/rolle-umbenennen', { ...f, los: true }).then(
      (x) => hinweis(x.fehler.length ? `In ${x.umbenannt} Projekten umbenannt – nicht in: ${x.fehler.join(' · ')}` : `In ${x.umbenannt} Projekten umbenannt.`, x.fehler.length ? { art: 'fehler' } : undefined),
      fehlerMelden);
  };
  return (
    <Kartenrahmen label="Ablage je Dokumentart" titel="Ablage je Dokumentart">
      <p class="still-text klein-text">Beim Ablegen wird der Ordner nur vorgeschlagen; eine andere Wahl merkt sich das Projekt. Leer: Vorschlag wie im Projektordner A481. „fest“: Es wird immer dieser Ordner genommen. Platzhalter: {'{projekt} {lv} {gewerk} {firma} {datum} {art} {nr}'}.</p>
      <table ref={spaltenZiehbar('ablagerollen')} class="ablagerollen">
        <thead><tr><th>Rolle</th><th>Ordner im Projektordner</th><th>fest</th></tr></thead>
        <tbody>
          <For each={rollen()}>{(r) => (
            <tr>
              <td>{r.titel}<small class="still-text">{arten(r.id).join(' · ')}</small></td>
              <td><input value={String(regel(r.id)?.werte.ordner ?? '')} placeholder={r.ordner} disabled={!schreiben()} aria-label={`Ordner für ${r.titel}`}
                onChange={(e) => ordnerSetzen(r, e.currentTarget.value.trim())} /></td>
              <td><input type="checkbox" checked={regel(r.id)?.werte.fest === true} disabled={!schreiben()} aria-label={`${r.titel} fest`}
                onChange={(e) => setze(r.id, { fest: e.currentTarget.checked })} /></td>
            </tr>
          )}</For>
        </tbody>
      </table>
      <Show when={frage()}>{(f) => (
        <Dialog titel="Ordner auch in den Projekten umbenennen?" onAbbrechen={() => setFrage(null)}
          knoepfe={<><button type="button" class="knopf" onClick={() => setFrage(null)}>Nein, nur für neue Ablagen</button>
            <button type="button" class="knopf haupt" disabled={f().nurLesen} onClick={() => umbenennen(f())}>In {f().projekte.length} {f().projekte.length === 1 ? 'Projekt' : 'Projekten'} umbenennen</button></>}>
          <p>„{f().von}“ heißt jetzt „{f().nach}“. Den alten Ordner gibt es in {f().projekte.length === 1 ? 'diesem Projekt' : `diesen ${f().projekte.length} Projekten`}:</p>
          <ul><For each={f().projekte.slice(0, 12)}>{(p) => <li>{p}</li>}</For></ul>
          <Show when={f().projekte.length > 12}><p class="still-text">… und {f().projekte.length - 12} weitere</p></Show>
          <p class="still-text klein-text">Die Dateien bleiben darin; Dokumente und Fotos im Bauportal folgen ihnen.</p>
          <Show when={f().nurLesen}><p class="hinweis-kasten">Testserver: Die Ablage wird hier nur gelesen – umbenennen geht auf dem Produktivserver.</p></Show>
        </Dialog>)}</Show>
    </Kartenrahmen>
  );
}

// ---------- Verwaltung: Anmeldung eines Benutzers (wie bisher): Startkennwort, Überall abmelden, wo angemeldet ----------
export interface Sitzung { kurz: string; benutzer: string; name: string; geraet: string; adresse: string; erstellt: string; zuletzt: string; dieses: boolean }
const wann = (iso: string) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 24 * 60 ? `vor ${Math.round(m / 60)} Std.` : new Date(iso).toLocaleDateString('de-DE'); };

/** Angemeldet (wie bisher): Gerät, Adresse, zuletzt aktiv, Beenden – für eine Person (Karte, Mein Konto) oder alle (Verwaltung → System). */
export function Sitzungen(p: { benutzer?: string; mitName?: boolean }) {
  const [liste, setListe] = createSignal<Sitzung[] | null>(null);
  const laden = () => ruf<{ sitzungen: Sitzung[] }>(`/api/sitzungen${p.benutzer ? `?benutzer=${p.benutzer}` : ''}`).then((r) => setListe(r.sitzungen), fehlerMelden);
  void laden();
  const beenden = (x: Sitzung) => ruf('/api/sitzungen/beenden', { kurz: x.kurz }).then(() => { hinweis(`Anmeldung von ${x.name} beendet.`); void laden(); }, fehlerMelden);
  return (
    <Show when={liste()} fallback={<p class="still-text klein-text">Wird geladen …</p>}>{(l) => (
      <Show when={l().length} fallback={<p class="still-text klein-text">Nirgends angemeldet.</p>}>
        <table class="matrix sitzungen"><thead><tr><Show when={p.mitName}><th>Benutzer:in</th></Show><th>Gerät</th><th>Adresse</th><th>Zuletzt aktiv</th><th /></tr></thead>
          <tbody><For each={l()}>{(x) => <tr>
            <Show when={p.mitName}><th scope="row">{x.name}</th></Show>
            {/* die erste Spalte ist die Kopfzelle der Zeile – der Baustein „matrix“ setzt sie links, die übrigen mittig */}
            <Show when={p.mitName} fallback={<th scope="row">{x.geraet || '–'}<Show when={x.dieses}> <span class="pille">dieses Gerät</span></Show></th>}>
              <td>{x.geraet || '–'}<Show when={x.dieses}> <span class="pille">dieses Gerät</span></Show></td></Show><td>{x.adresse || '–'}</td><td title={new Date(x.zuletzt).toLocaleString('de-DE')}>{wann(x.zuletzt)}</td>
            <td><Show when={!x.dieses}><button type="button" class="knopf klein" onClick={() => void beenden(x)}>Beenden</button></Show></td></tr>}</For></tbody></table>
      </Show>)}
    </Show>
  );
}

export function KontoAnmeldung(p: { benutzer: Zeile }) {
  const [start, setStart] = createSignal<string | null>(null), [neu, setNeu] = createSignal(0);
  const name = () => String(p.benutzer.werte.name ?? '');
  const erzeugen = () => ruf<{ kennwort: string }>('/api/kennwort/start', { benutzerId: p.benutzer.id }).then((r) => { setStart(r.kennwort); setNeu((n) => n + 1); }, fehlerMelden);
  const ueberall = () => ruf('/api/sitzungen/beenden', { benutzer: p.benutzer.id }).then(() => { hinweis(`${name()} ist überall abgemeldet.`); setNeu((n) => n + 1); }, fehlerMelden);
  const kopieren = async () => { try { await navigator.clipboard.writeText(start()!); hinweis('Kopiert.'); } catch { hinweis('Bitte markieren und kopieren.', { art: 'fehler' }); } };
  return (
    <Show when={istAdmin() && p.benutzer.id !== ich().id}>
      <fieldset>
        <legend>Anmeldung</legend>
        <p class="still-text klein-text">Neue Benutzer:innen melden sich mit einem Startkennwort an und vergeben dabei ein eigenes. „Startkennwort erzeugen“ ersetzt das bisherige Kennwort und meldet überall ab.</p>
        <div class="reihe"><button type="button" class="knopf" onClick={() => void erzeugen()}>Startkennwort erzeugen …</button>
          <button type="button" class="knopf" onClick={() => void ueberall()}>Überall abmelden</button></div>
        <Show when={neu() + 1} keyed><Sitzungen benutzer={p.benutzer.id} /></Show>
      </fieldset>
      <Show when={start()}>
        <Dialog titel={`Startkennwort für ${name()}`} onAbbrechen={() => setStart(null)} knoepfe={<><button type="button" class="knopf" onClick={() => void kopieren()}>Kopieren</button><button type="button" class="knopf haupt" onClick={() => setStart(null)}>Fertig</button></>}>
          <p>Wird nur jetzt angezeigt. {name()} vergibt beim ersten Anmelden ein eigenes Kennwort.</p>
          <p class="startkennwort" aria-label="Startkennwort">{start()}</p>
          <Show when={!p.benutzer.werte.kein_personal}><p class="still-text klein-text">Datenschutzhinweise und Einwilligung: unter Personal bei {name()} drucken, unterschreiben lassen und unterschrieben in die Akte legen.</p></Show>
        </Dialog>
      </Show>
    </Show>
  );
}


/** Was jede:r am eigenen Konto selbst einstellt (KONTO_FELDER) – speichern und melden. */
const kontoEinstellung = (feld: string, wert: unknown) => ruf('/api/konto/einstellung', { feld, wert: wert ?? '' }).then(() => hinweis('Gespeichert.'), fehlerMelden);
export function MeinKonto() {
  const rolle = () => String(sicht.rolle?.[ich().rolle]?.werte.titel ?? '');
  const [kennwort, setKennwort] = createSignal(false);   // Kennwort ändern erst über den Knopf (Wunsch 01.12.2026), nicht offen oben auf der Seite
  return <Rahmen schluessel="verwaltung.konto" inhalt={<section class="blatt frei"><Kartenrahmen label="Mein Konto" titel={ich().name}>
    <p class="still-text">{rolle()} · angemeldet als {ich().anmeldename}</p>
    <p><button type="button" class="knopf" onClick={() => setKennwort(true)}>Kennwort ändern …</button></p>
    <Show when={kennwort()}>
      <FormularDialog titel="Kennwort ändern" onZu={() => setKennwort(false)} knopf="Kennwort ändern" pfad="/api/kennwort" text="Auf anderen Geräten wirst du dabei abgemeldet."
          felder={[
            { name: 'altesKennwort', titel: 'Bisheriges Kennwort', typ: 'password', auto: 'current-password' },
            { name: 'kennwort', titel: 'Neues Kennwort (mindestens 10 Zeichen)', typ: 'password', auto: 'new-password' },
          ]}
          onFertig={() => { setKennwort(false); hinweis('Kennwort geändert.'); }} />
    </Show>
  </Kartenrahmen>
    <MeineUnterschrift />   {/* weiter oben (Wunsch 09.12.2026): gleich unter Name und Kennwort */}
    <Kartenrahmen label="Wo ich angemeldet bin" titel="Wo ich angemeldet bin"><Sitzungen benutzer={ich().id} /></Kartenrahmen>
    <MeineMeldungen />
    <MeinOrdnerWahl />
    <Kartenrahmen label="Bauvorlage" titel="Bauvorlage">
    <p class="still-text klein-text">Für Bauanträge: bist du bauvorlageberechtigt, schlägt der Antrag dich als Entwurfsverfasser:in vor.</p>
    <For each={['bauvorlage', 'beruf', 'kammer', 'kammernr']}>{(n) => <FeldEingabe feld={modell('benutzer').felder.find((f) => f.name === n)!} wert={sicht.benutzer?.[ich().id]?.werte[n] ?? null}
      onWert={(w) => void kontoEinstellung(n, w)} />}</For>
    </Kartenrahmen>
    <Kartenrahmen label="Geräte" titel="Geräte"><HandyGeraete einrichten /></Kartenrahmen>
    <VorOrtErkennen />
    <MeineSignatur />
    <MeinPostfach />
    <MeineAblage />
    <Kartenrahmen label="Posteingang" titel="Posteingang">
    <p class="still-text klein-text">Mails zu deinen Projekten aus deinem Postfach (oben „Postfach“) – als Übersicht in „Alles offen“; Rechnungen, Nachträge, Angebote und Pläne gleich als Aufgabe mit Frist. Gelesen wird nur, nichts im Postfach geändert.</p>
    <PosteingangEinstellung />
    </Kartenrahmen>
  </section>} />;
}
/** Wann das Postfach gelesen wird (Rhythmus, Uhrzeit, Tage in „Alles offen“) – in Mein Konto und am Mail-Widget der Startseite (Wunsch 10.12.2026). */
export function PosteingangEinstellung() {
  return <For each={['eingang_rhythmus', 'eingang_uhrzeit', 'eingang_tage', 'mail_gelesen']}>{(n) => <FeldEingabe feld={modell('benutzer').felder.find((f) => f.name === n)!} wert={sicht.benutzer?.[ich().id]?.werte[n] ?? ({ eingang_rhythmus: 'tag', eingang_uhrzeit: '08:00', eingang_tage: 1, mail_gelesen: 'oeffnen' } as Record<string, string | number>)[n]!}
    onWert={(w) => void kontoEinstellung(n, w)} />}</For>;
}
/** Mein Konto → E-Mail-Signatur (wie bisher): eigene als Text mit Platzhaltern, wahlweise als HTML aus Outlook/Word eingefügt (hat Vorrang in der Mail). */
function MeineSignatur() {
  const w = () => sicht.benutzer?.[ich().id]?.werte;
  const speichern = kontoEinstellung;
  const html = () => signaturHtml(w(), sicht.buero?.[BUERO_ID]?.werte);
  // Einfügen: das HTML aus der Zwischenablage, bereinigt – nichts tippt sich in das Feld (es zeigt nur, was gilt)
  const einfuegen = (e: ClipboardEvent) => { e.preventDefault(); const roh = e.clipboardData?.getData('text/html') || textZuHtml(e.clipboardData?.getData('text/plain') ?? '');
    const h = htmlBereinigen(roh); if (!htmlHatInhalt(h)) { hinweis('In der Zwischenablage war keine Signatur.', { art: 'fehler' }); return; } void speichern('mailsignatur_html', h); };
  let vorschau!: HTMLDivElement;
  createEffect(() => { vorschau.innerHTML = html(); });
  return <Kartenrahmen label="E-Mail-Signatur" titel="E-Mail-Signatur">
    <p class="still-text klein-text">Steht in jeder Mail, die du aus dem Bauportal schreibst, an der Stelle von {'{signatur}'}. Leer gilt die Signatur ab Werk.</p>
    <For each={['funktion', 'telefon', 'mailsignatur']}>{(n) => <FeldEingabe feld={modell('benutzer').felder.find((f) => f.name === n)!} wert={w()?.[n] ?? null} onWert={(v) => void speichern(n, v)} />}</For>
    <details class="klein-text"><summary>Platzhalter</summary><ul><For each={Object.entries(SIGNATUR_PLATZHALTER)}>{([k, t]) => <li><code>{`{${k}}`}</code> {t}</li>}</For></ul>
      <p>Ab Werk: <code style={{ 'white-space': 'pre-line' }}>{SIGNATUR_STANDARD}</code></p></details>
    <p class="still-text klein-text"><b>So sieht sie aus:</b></p>
    <pre class="signatur-vorschau">{signaturText(w(), sicht.buero?.[BUERO_ID]?.werte)}</pre>
    <p class="still-text klein-text"><b>Mit Logo und Formatierung:</b> die Signatur in Outlook oder Word markieren, kopieren und hier einfügen (Strg+V). Sie geht dann als HTML mit – die Platzhalter gelten auch darin.</p>
    <div class="signatur-html" tabindex="0" role="textbox" aria-label="HTML-Signatur hier einfügen" onPaste={einfuegen} ref={vorschau} data-leer={html() ? undefined : 'Hier klicken und Strg+V'} />
    <Show when={w()?.mailsignatur_html}><p><button type="button" class="knopf klein" onClick={() => void speichern('mailsignatur_html', '')}>HTML-Signatur entfernen</button></p></Show>
  </Kartenrahmen>;
}
/** Verwaltung → Apps → Bautagebuch (wie bisher ⚙ im Bautagebuch): der Bericht-Assistent „Schritt für Schritt“ – welche Schritte ich auslasse
 *  (je Benutzer:in, auf allen Geräten; dieselbe Wahl wie im Assistenten selbst). Die Ordner für Berichte und Fotos stehen bei den Ablageregeln. */
export function AppBautagebuch() {
  const aus = () => String(sicht.benutzer?.[ich().id]?.werte.schritte_aus ?? '').split(',').filter(Boolean);
  const setzen = (t: string, an: boolean) => void ruf('/api/konto/einstellung', { feld: 'schritte_aus', wert: (an ? aus().filter((x) => x !== t) : [...aus(), t]).join(',') }).catch(fehlerMelden);
  return <Rahmen schluessel="verwaltung.app_bautagebuch" inhalt={<section class="blatt frei"><Kartenrahmen label="Bautagebuch" titel="Bautagebuch">
    <p><b>Bericht-Assistent</b> <span class="still-text">– „Schritt für Schritt“ auf Knopfdruck im Bericht. Diese Schritte zeigt er dir (gilt für dich, auf allen Geräten):</span></p>
    <For each={SCHRITT_TITEL}>{(t) => <label class="haken-zeile"><input type="checkbox" checked={!aus().includes(t)} onChange={(e) => setzen(t, e.currentTarget.checked)} /> {t}</label>}</For>
    <p class="still-text klein-text">Diktieren: das Diktat steht nach dem Sprechen zum Prüfen da – übernommen wird erst mit „Übernehmen“, am Handy oder später am Rechner.</p>
    <p class="still-text klein-text">Wohin Berichte und Fotos im Projektordner kommen, steht unter Ablage &amp; Server → Ablageregeln.
      <button type="button" class="knopf klein" onClick={() => appOeffnen('verwaltung', 'ablage')}>Ablage &amp; Server öffnen</button></p>
  </Kartenrahmen></section>} />;
}
/** Verwaltung → Apps → Bauzeitenplan (wie bisher): Bearbeiten – gilt auf diesem Gerät, dieselben Schalter wie im Plan unter „Ansicht“. */
export function AppBauzeitenplan() {
  const [fragen, setFragen] = createSignal<boolean>(holen('bzp.loeschfragen', true)), [autom, setAutom] = createSignal<boolean>(holen('bzp.autom', true));
  return <Rahmen schluessel="verwaltung.app_bauzeitenplan" inhalt={<section class="blatt frei"><Kartenrahmen label="Bauzeitenplan" titel="Bauzeitenplan">
    <p><b>Bearbeiten</b></p>
    <label class="haken-zeile"><input type="checkbox" checked={fragen()} onChange={(e) => { setFragen(e.currentTarget.checked); merken('bzp.loeschfragen', e.currentTarget.checked); }} /> Beim Löschen von Leistungen fragen</label>
    <label class="haken-zeile"><input type="checkbox" checked={autom()} onChange={(e) => { setAutom(e.currentTarget.checked); merken('bzp.autom', e.currentTarget.checked); }} /> Neue Leistungen automatisch mit der vorherigen verknüpfen</label>
    <p class="still-text klein-text">Gilt auf diesem Gerät. Beides lässt sich auch im Plan umschalten.</p>
    <p><b>Kataloge, Phasen, Firmen und Vorlagen</b></p>
    <p class="still-text klein-text">Leistungskatalog und Vorlagen pflegst du im Bauzeitenplan unter „Leistungskatalog“, die Angaben zum Gebäude im Reiter „Planung“.</p>
  </Kartenrahmen></section>} />;
}
export function Darstellung() {
  return <Rahmen schluessel="verwaltung.darstellung" inhalt={<Darstellungsseite />} />;
}

/** Verwaltung → System → Angemeldet (wie bisher): wer wo angemeldet ist, mit Beenden. */
export function Angemeldet() {
  return <Rahmen schluessel="verwaltung.angemeldet" inhalt={<section class="blatt frei"><Kartenrahmen label="Angemeldet" titel="Angemeldet">
    <p class="still-text klein-text">Alle Anmeldungen der letzten 30 Tage – „Beenden“ meldet das Gerät sofort ab. Gesperrte Konten sind überall abgemeldet.</p>
    <Sitzungen mitName />
  </Kartenrahmen></section>} />;
}

// ---------- Verwaltung → Benutzer: aus Microsoft 365 holen (wie bisher) ----------
interface M365Konto { id: string; name: string; email: string; anmeldename: string; titel: string; aktiv: boolean; da: string | null }
const [m365Offen, setM365Offen] = createSignal(false);
export const m365Holen = () => setM365Offen(true);
/** Fenster: die Konten aus Microsoft 365 anhaken und als Benutzer:innen übernehmen (Rolle Mitarbeiter:in, Kennwort danach als Startkennwort). */
export function M365Fenster() {
  return <Show when={m365Offen()}><M365Wahl onZu={() => setM365Offen(false)} /></Show>;
}
function M365Wahl(p: { onZu: () => void }) {
  const [l] = createResource(() => ruf<{ konten: M365Konto[] }>('/api/benutzer/m365').then((r) => r.konten));
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const neu = () => (l() ?? []).filter((k) => !k.da);
  const umschalten = (id: string) => { const n = new Set(wahl()); if (n.has(id)) n.delete(id); else n.add(id); setWahl(n); };
  const uebernehmen = () => {
    const K = neu().filter((k) => wahl().has(k.id));
    if (!K.length) return;
    ausfuehrenMehrere(K.map((k) => ({ objekt: 'benutzer', art: 'anlegen' as const, objektId: neueKennung(), werte: { name: k.name, anmeldename: k.anmeldename, email: k.email, rolle: rolleId('mitarbeiter') } })),
      K.length === 1 ? `${K[0]!.name} aus Microsoft 365` : `${K.length} Benutzer:innen aus Microsoft 365`);
    hinweis(`${K.length} übernommen – das Kennwort bekommen sie als Startkennwort (Karte → Anmeldung).`);
    p.onZu();
  };
  return (
    <Dialog titel="Benutzer aus Microsoft 365" breit onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!wahl().size} onClick={uebernehmen}>{wahl().size ? `${wahl().size} übernehmen` : 'Übernehmen'}</button></>}>
      <Show when={!l.error} fallback={<p class="feld-fehler" role="alert">{(l.error as Error)?.message}</p>}>
        <Show when={l()} fallback={<p class="still-text">Microsoft 365 wird gefragt …</p>}>{(alle) => (<>
          <p class="still-text klein-text">{alle().length} Konten, davon {alle().length - neu().length} schon hier. Übernommen werden Name, Anmeldename und E-Mail, Rolle „Mitarbeiter:in“ – ändern in der Karte.</p>
          <table class="matrix m365-konten"><thead><tr><th /><th>Name</th><th>Anmeldename</th><th>E-Mail</th><th>Funktion</th></tr></thead>
            <tbody><For each={alle()}>{(k) => (
              <tr classList={{ still: !!k.da || !k.aktiv }}>
                <td><input type="checkbox" checked={wahl().has(k.id)} disabled={!!k.da} aria-label={`${k.name} übernehmen`} onChange={() => umschalten(k.id)} /></td>
                <td>{k.name}{k.da ? <small class="still-text"> · schon hier</small> : !k.aktiv ? <small class="still-text"> · in Microsoft gesperrt</small> : null}</td>
                <td>{k.anmeldename}</td><td>{k.email}</td><td>{k.titel}</td></tr>)}</For></tbody></table>
        </>)}</Show>
      </Show>
    </Dialog>
  );
}
