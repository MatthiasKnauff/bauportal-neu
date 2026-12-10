// Mailclient in Post & Vorgänge (Mock „Mailclient im Bauportal“, MC-1 … MC-6 vom 10.12.2026): links die Postfächer (das allgemeine vorn,
// Posteingang und Gesendet) und was im Postausgang noch zurückholbar ist, in der Mitte die Mails, rechts die gewählte zum Lesen und das
// Schreiben. Text und Anhänge holt der Server beim Öffnen (server/mailclient.ts); gelesen/ungelesen gilt je Person.
import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, untrack, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { feldtext } from '../kern/druck';
import type { Feld } from '../kern/modell';
import { FeldEingabe } from './baukasten/feld';
import type { Mitte } from './baukasten/anpassung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { VerwerfenFrage } from './baukasten/dialog';
import { projektName } from './projekt';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, neueKennung, ruf, zustand } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

type Postfach = { id: string; adresse: string; eigen: boolean; senden: boolean };
type Inhalt = { text: string; anhaenge: { id: string; name: string; groesse: number }[]; an: string[]; cc: string[]; nurVorschau: boolean };
type Gesendet = { id: string; an: string; betreff: string; zeit: string; vorschau: string };
export interface Entwurf { an: string; cc: string; betreff: string; text: string; von: string; projekt?: string; bezug?: string }

// erst, wenn jemand angemeldet ist (je Anmeldung neu)
const [postfaecher] = createResource(() => zustand()?.benutzer?.id, () => ruf<{ postfaecher: Postfach[] }>('/api/mail/postfaecher').then((r) => r.postfaecher, (e) => { fehlerMelden(e); return [] as Postfach[]; }));
// gewählt: „ein:<Adresse>“ (Posteingang) oder „aus:<Postfach>“ (Gesendet); leer = das erste Postfach
const [ordner, setOrdner] = createSignal('');
const [entwurf, setEntwurf] = createSignal<Entwurf | null>(null);
const [gesendetWahl, setGesendetWahl] = createSignal<Gesendet | null>(null);
// der geladene Text der gewählten Mail (rechts) – für das Zitat beim Antworten, ohne ihn ein zweites Mal zu holen
const [gelesen, setGelesen] = createSignal<{ id: string; i: Inhalt } | null>(null);
const aktuell = () => ordner() || (postfaecher()?.[0] ? `ein:${postfaecher()![0]!.adresse}` : '');
const zeitText = (z: unknown) => feldtext({ name: 'zeit', titel: '', art: 'zeitpunkt' }, String(z ?? ''), () => '');
const vonText = (m: Zeile) => String(m.werte.von_name || m.werte.von || '');
const signatur = () => { const s = String(sicht.benutzer?.[ich().id]?.werte.mailsignatur ?? '').trim(); return s ? `\n\n${s}` : ''; };
const standardVon = () => postfaecher()?.find((p) => p.senden)?.id ?? 'buero';

/** Eine Mail als To-do (Wunsch 10.12.2026 – auch aus dem Widget): Betreff als Titel, Absender und Vorschau als Notiz, die Mail bekommt das To-do. */
export function todoAusMail(m: Zeile): void {
  if (m.werte.aufgabe && sicht.aufgabe?.[String(m.werte.aufgabe)]) { hinweis('Zu dieser Mail gibt es schon ein To-do.'); return; }
  const id = neueKennung();
  ausfuehrenMehrere([
    { objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: String(m.werte.betreff ?? 'Mail').slice(0, 200), projekt: m.werte.projekt ?? null, personen: ich().id, von: ich().id,
      notiz: `Mail von ${vonText(m)} (${zeitText(m.werte.zeit)}):\n${String(m.werte.vorschau ?? '')}` } },
    { objekt: 'eingang', art: 'aendern', objektId: m.id, werte: { aufgabe: id } },
  ], 'To-do aus der Mail');
  hinweis('To-do angelegt – steht unter „Alles offen“.');
}

/** Antworten, allen antworten, weiterleiten: der Entwurf mit Zitat. */
function antwort(m: Zeile, art: 'antworten' | 'allen' | 'weiter', i?: Inhalt): Entwurf {
  const b = String(m.werte.betreff ?? ''), mein = new Set([String(m.werte.postfach ?? '').toLowerCase(), String(sicht.benutzer?.[ich().id]?.werte.email ?? '').toLowerCase()]);
  const zitat = `\n\n----- Ursprüngliche Nachricht -----\nVon: ${vonText(m)} <${String(m.werte.von ?? '')}>\nGesendet: ${zeitText(m.werte.zeit)}\nBetreff: ${b}\n\n${i?.text ?? String(m.werte.vorschau ?? '')}`;
  const weitere = art === 'allen' ? [...(i?.an ?? []), ...(i?.cc ?? [])].filter((a) => !mein.has(a.toLowerCase()) && a.toLowerCase() !== String(m.werte.von ?? '').toLowerCase()) : [];
  return { an: art === 'weiter' ? '' : String(m.werte.von ?? ''), cc: weitere.join(', '), betreff: `${art === 'weiter' ? 'WG' : 'AW'}: ${b.replace(/^((AW|WG|RE|FW|Fwd):\s*)+/i, '')}`,
    text: signatur() + zitat, von: standardVon(), projekt: m.werte.projekt ? String(m.werte.projekt) : undefined, bezug: m.id };
}

export function MailsLinks(_: Mitte): JSX.Element {
  const [jetzt, setJetzt] = createSignal(Date.now());
  const t = setInterval(() => setJetzt(Date.now()), 15000); onCleanup(() => clearInterval(t));
  // im Postausgang, noch nicht hinaus (MC-3 C): zurückholen = aus dem Postausgang nehmen und wieder zum Bearbeiten öffnen
  const wartend = createMemo(() => lebende('nachricht').filter((n) => n.werte.stand === 'wartet' && n.werte.senden_ab && Date.parse(String(n.werte.senden_ab)) > jetzt()));
  const zurueck = (n: Zeile) => {
    ausfuehren({ objekt: 'nachricht', art: 'loeschen', objektId: n.id }, 'Mail zurückgeholt');
    setEntwurf({ an: String(n.werte.an ?? ''), cc: String(n.werte.cc ?? ''), betreff: String(n.werte.betreff ?? ''), text: String(n.werte.text ?? ''), von: String(n.werte.postfach || 'buero'), projekt: n.werte.projekt ? String(n.werte.projekt) : undefined });
  };
  const ungelesen = (adr: string) => lebende('eingang').filter((m) => String(m.werte.postfach ?? '').toLowerCase() === adr && m.werte.gelesen !== true).length;
  return (
    <nav class="ml-links" aria-label="Postfächer">
      <For each={postfaecher() ?? []} fallback={<p class="still-text klein-text">Für dich ist noch kein Postfach eingerichtet (Mein Konto → Postfach).</p>}>{(p) => <>
        <button type="button" class="ml-ordner" classList={{ an: aktuell() === `ein:${p.adresse}` }} onClick={() => { setOrdner(`ein:${p.adresse}`); setGesendetWahl(null); }}>
          <span>{p.adresse} · Posteingang</span><Show when={ungelesen(p.adresse)}><b>{ungelesen(p.adresse)}</b></Show></button>
        <button type="button" class="ml-ordner" classList={{ an: aktuell() === `aus:${p.id}` }} onClick={() => { setOrdner(`aus:${p.id}`); setGesendetWahl(null); }}><span>{p.adresse} · Gesendet</span></button>
      </>}</For>
      <Show when={wartend().length}>
        <small class="ml-ueber">Postausgang – noch zurückholbar</small>
        <For each={wartend()}>{(n) => <div class="ml-wartet"><span>„{String(n.werte.betreff ?? '')}“ geht um {zeitText(n.werte.senden_ab).slice(-5)} hinaus</span>
          <button type="button" class="knopf klein" onClick={() => zurueck(n)}>zurückholen</button></div>}</For>
      </Show>
    </nav>
  );
}

export function MailsMitte(m: Mitte): JSX.Element {
  const [gesendet, { refetch }] = createResource(() => (aktuell().startsWith('aus:') ? aktuell().slice(4) : null), (pf) => ruf<{ mails: Gesendet[] }>(`/api/mail/gesendet?pf=${encodeURIComponent(pf)}`).then((r) => r.mails, (e) => { fehlerMelden(e); return [] as Gesendet[]; }));
  const mails = createMemo(() => (aktuell().startsWith('ein:') ? m.zeilen().filter((z) => String(z.werte.postfach ?? '').toLowerCase() === aktuell().slice(4)) : [])
    .sort((a, b) => String(b.werte.zeit ?? '').localeCompare(String(a.werte.zeit ?? ''))));
  const gewaehlt = () => (m.gewaehlt() ? sicht.eingang?.[m.gewaehlt()!] : undefined);
  // von außen gewählt (Widget, Suche): sein Posteingang
  createEffect(() => { const z = gewaehlt(), a = String(z?.werte.postfach ?? '').toLowerCase(); if (a && aktuell() !== `ein:${a}`) untrack(() => setOrdner(`ein:${a}`)); });
  const inhalt = () => (gelesen()?.id === m.gewaehlt() ? gelesen()!.i : undefined);
  const schreiben = darf('eingang', 'schreiben');
  const mitMail = (f: (z: Zeile) => void) => () => { const z = gewaehlt(); if (z) f(z); else hinweis('Erst eine Mail anklicken.'); };
  m.setKnoepfe([
    { titel: 'Neue Mail', zeichen: 'neu', gruppe: 'Neu', haupt: true, handyPlus: true, tun: () => { m.onWahl(null); setGesendetWahl(null); setEntwurf({ an: '', cc: '', betreff: '', text: signatur(), von: standardVon() }); } },
    { titel: 'Antworten', zeichen: 'senden', gruppe: 'Mail', amHandy: true, tun: mitMail((z) => setEntwurf(antwort(z, 'antworten', inhalt()))) },
    { titel: 'Allen antworten', zeichen: 'senden', gruppe: 'Mail', tun: mitMail((z) => setEntwurf(antwort(z, 'allen', inhalt()))) },
    { titel: 'Weiterleiten', zeichen: 'senden', gruppe: 'Mail', tun: mitMail((z) => setEntwurf(antwort(z, 'weiter', inhalt()))) },
    ...(schreiben ? [
      { titel: 'Erledigt', zeichen: 'erledigt', gruppe: 'Bearbeiten', tun: mitMail((z) => ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: z.id, werte: { erledigt: z.werte.erledigt !== true } }, z.werte.erledigt ? 'Mail wieder offen' : 'Mail erledigt')) },
      { titel: 'Ungelesen', gruppe: 'Bearbeiten', tun: mitMail((z) => ausfuehren({ objekt: 'eingang', art: 'aendern', objektId: z.id, werte: { gelesen: false } }, 'Mail ungelesen')) },
      { titel: 'To-do daraus', zeichen: 'aufgabe', gruppe: 'Bearbeiten', tun: mitMail(todoAusMail) },
    ] : []),
    { titel: 'Jetzt abrufen', zeichen: 'aktualisieren', gruppe: 'Postfach', rechts: true, tun: () => { if (aktuell().startsWith('aus:')) void refetch(); else void ruf<{ neu: number; fehler: string[] }>('/api/eingang/abrufen', {}).then((r) => hinweis(r.fehler.length ? r.fehler.join(' · ') : r.neu ? `${r.neu} neue Mail${r.neu === 1 ? '' : 's'}` : 'Keine neuen Mails.'), fehlerMelden); } },
  ]);
  return (
    <div class="ml-liste">
      <Show when={aktuell().startsWith('aus:')} fallback={
        <For each={mails()} fallback={<p class="still-text ml-leer">Keine Mails in diesem Postfach.</p>}>{(z) => (
          <button type="button" class="ml-zeile" classList={{ an: m.gewaehlt() === z.id, neu: z.werte.gelesen !== true, erledigt: z.werte.erledigt === true }} onClick={() => { setEntwurf(null); m.onWahl(z.id); }}>
            <span class="ml-kopf"><b>{vonText(z)}</b><small>{zeitText(z.werte.zeit)}{z.werte.anhaenge ? ' · 📎' : ''}</small></span>
            <span class="ml-betreff">{String(z.werte.betreff ?? '(ohne Betreff)')}</span>
            <small class="ml-projekt" classList={{ ohne: !z.werte.projekt }}>{z.werte.projekt ? projektName(String(z.werte.projekt)) : 'ohne Projekt – zuordnen'}{z.werte.erledigt === true ? ' · erledigt ✓' : ''}</small>
          </button>)}</For>}>
        <For each={gesendet() ?? []} fallback={<p class="still-text ml-leer">{gesendet.loading ? 'Wird gelesen …' : 'Nichts gesendet.'}</p>}>{(g) => (
          <button type="button" class="ml-zeile" classList={{ an: gesendetWahl()?.id === g.id }} onClick={() => { m.onWahl(null); setEntwurf(null); setGesendetWahl(g); }}>
            <span class="ml-kopf"><b>an {g.an}</b><small>{zeitText(g.zeit)}</small></span><span class="ml-betreff">{g.betreff || '(ohne Betreff)'}</span>
          </button>)}</For>
      </Show>
    </div>
  );
}

/** Rechts: die gewählte Mail zum Lesen (Text und Anhänge vom Server), darunter das Schreiben, wenn gerade geantwortet wird. */
export function MailLesen(p: { z: Zeile; heftzwecke: () => JSX.Element; standard: () => JSX.Element }): JSX.Element {
  const [i] = createResource(() => p.z.id, (id) => ruf<Inhalt>(`/api/mail/inhalt?id=${encodeURIComponent(id)}`).then((x) => { setGelesen({ id, i: x }); return x; },
    (e: Error) => ({ text: e.message, anhaenge: [], an: [], cc: [], nurVorschau: true })));
  return <div class="ml-rechts">
    <Show when={entwurf()} keyed>{(e) => <Schreiben e={e} />}</Show>
    <Kartenrahmen label="Mail" titel={String(p.z.werte.betreff ?? '(ohne Betreff)')} heftzwecke={p.heftzwecke()}>
      <p class="still-text">Von {vonText(p.z)} &lt;{String(p.z.werte.von ?? '')}&gt; · {zeitText(p.z.werte.zeit)}<Show when={i()?.an.length}> · an {i()!.an.join(', ')}</Show></p>
      <div class="ml-text">{i.loading ? 'Wird geladen …' : i()?.text}</div>
      <Show when={i()?.nurVorschau}><p class="still-text klein-text">Nur die Vorschau – der ganze Text kommt bei Mails, die ab jetzt eingehen (Microsoft 365).</p></Show>
      <Show when={i()?.anhaenge.length}><div class="ml-anhaenge"><For each={i()!.anhaenge}>{(a) =>
        <a class="knopf klein" href={`/api/mail/anhang?id=${encodeURIComponent(p.z.id)}&a=${encodeURIComponent(a.id)}`} download={a.name}>📎 {a.name} <small>({Math.max(1, Math.round(a.groesse / 1024))} KB)</small></a>}</For></div></Show>
    </Kartenrahmen>
    {/* Projekt, Vorgang, Aufgabe, Erledigt: die übliche Karte der Mail */}
    {p.standard()}
  </div>;
}
/** Rechts ohne gewählte Mail: eine neue Mail, eine gesendete zum Lesen oder der Hinweis. */
export function MailOhneWahl(): JSX.Element {
  return <Show when={entwurf()} keyed fallback={<Show when={gesendetWahl()} keyed fallback={<p class="still-text ml-leer">Eine Mail anklicken – hier steht sie dann zum Lesen.</p>}>{(g) => <GesendetLesen g={g} />}</Show>}>
    {(e) => <div class="ml-rechts"><Schreiben e={e} /></div>}</Show>;
}
function GesendetLesen(p: { g: Gesendet }): JSX.Element {
  const pf = aktuell().slice(4), g = p.g;
  const [i] = createResource(() => g.id, (id) => ruf<Inhalt>(`/api/mail/gesendet/inhalt?pf=${encodeURIComponent(pf)}&mid=${encodeURIComponent(id)}`).catch((x: Error) => ({ text: x.message, anhaenge: [], an: [], cc: [], nurVorschau: true })));
  return <div class="ml-rechts"><Kartenrahmen label="Gesendet" titel={g.betreff || '(ohne Betreff)'}>
    <p class="still-text">an {g.an} · {zeitText(g.zeit)}</p>
    <div class="ml-text">{i.loading ? 'Wird geladen …' : i()?.text}</div>
    <Show when={i()?.anhaenge.length}><div class="ml-anhaenge"><For each={i()!.anhaenge}>{(a) =>
      <a class="knopf klein" href={`/api/mail/anhang?pf=${encodeURIComponent(pf)}&mid=${encodeURIComponent(g.id)}&a=${encodeURIComponent(a.id)}`} download={a.name}>📎 {a.name}</a>}</For></div></Show>
  </Kartenrahmen></div>;
}

const FELDER: Feld[] = [{ name: 'an', titel: 'An', art: 'text' }, { name: 'cc', titel: 'Kopie', art: 'text' }, { name: 'betreff', titel: 'Betreff', art: 'text' }];
const TEXT: Feld = { name: 'text', titel: 'Text', art: 'langtext' };
function Schreiben(p: { e: Entwurf }): JSX.Element {
  const [w, setW] = createSignal<Entwurf>({ ...p.e });
  const setze = (k: keyof Entwurf, v: string) => setW({ ...w(), [k]: v });
  const [laeuft, setLaeuft] = createSignal(false), [frage, setFrage] = createSignal(false);
  // Abbrechen verwirft mit Rückfrage (Bedienregel) – nur wenn schon etwas geschrieben ist
  const verwerfen = () => (JSON.stringify(w()) === JSON.stringify(p.e) ? setEntwurf(null) : setFrage(true));
  const senden = () => {
    if (!w().an.includes('@')) { hinweis('Bitte eine E-Mail-Adresse bei „An“ eintragen.', { art: 'fehler' }); return; }
    if (!w().betreff.trim()) { hinweis('Bitte einen Betreff eintragen.', { art: 'fehler' }); return; }
    setLaeuft(true);
    void ruf<{ ab: string }>('/api/mail/senden', w()).then((r) => { setEntwurf(null); hinweis(`Geht um ${zeitText(r.ab).slice(-5)} hinaus – bis dahin links unter „Postausgang“ zurückholbar.`); }, fehlerMelden).finally(() => setLaeuft(false));
  };
  const vonOptionen = () => (postfaecher() ?? []).filter((x) => x.senden).map((x) => ({ wert: x.id, titel: x.adresse }));
  return <Kartenrahmen label="Schreiben" titel={w().betreff || 'Neue Mail'}>
    <div class="ml-schreiben">
      <label>Von <Auswahlliste titel="Von" wert={w().von} optionen={vonOptionen()} onWert={(v) => setze('von', v)} /></label>
      <For each={FELDER}>{(f) => <label>{f.titel} <FeldEingabe feld={f} wert={w()[f.name as keyof Entwurf] || null} sofort ohneBeschriftung ohneKi onWert={(v) => setze(f.name as keyof Entwurf, String(v ?? ''))} /></label>}</For>
      <FeldEingabe feld={TEXT} wert={w().text || null} sofort ohneKi onWert={(v) => setze('text', String(v ?? ''))} />
      <Show when={frage()} fallback={<div class="knopf-reihe"><span class="zt-luecke" />
        <button type="button" class="knopf" onClick={verwerfen}>Verwerfen</button>
        <button type="button" class="knopf haupt" disabled={laeuft()} onClick={senden}>Senden</button></div>}>
        <VerwerfenFrage onWeiter={() => setFrage(false)} onVerwerfen={() => setEntwurf(null)} /></Show>
    </div>
  </Kartenrahmen>;
}
export const mailEntwurfZeigen = setEntwurf;
