// Regeln für „Alles offen“ (Wunsch 17.12.2026, Mock „Alles offen – Regeln per Assistent“, alle Entscheidungen grün): ersetzt die Tabellen
// „Benachrichtigungen“ in Verwaltung → Meldungen und Mein Konto → Meldungen.
// · Assistent Schritt für Schritt (Baustein Schrittweise): erst das Büro (Bürovorlage, dann freigeben), danach jede Person – vorausgefüllt
//   „auf Grundlage der aktuellen Einstellungen“ oder „neu beginnen“; jederzeit neu aufrufbar. Bis die Person ihn durchlaufen hat, zeigt
//   „Alles offen“ nur eigene Aufgaben und Erinnerungen (zutun.ts anwenden: eingerichtet).
// · Bausteine (wie Blockly): je Regel „Wenn … und … dann … melden …“, Werte über ▾ änderbar; eigene Regeln frei zusammenstecken (zutun_zusatz).
// · Pflicht: das Büro legt einzelne Regeln fest, die niemand für sich abschaltet.
// · Übersicht in der Verwaltung: wer eingerichtet hat.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Wert, Werte } from '../kern/modell';
import type { Vorlage } from '../kern/befehl';
import { BEREICHE, ZUTUN_REGELN, regelnFuer, type Bereich, type Regel, type RegelStand } from '../module/post/zutun';
import { POST_EINSTELLUNG_ID, UMFANG_WAHL } from '../module/post/beipackzettel';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { Schrittweise } from './baukasten/schrittweise';
import { Auswahlliste } from './baukasten/auswahlliste';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { datumText, heuteIso } from '../kern/datum';
import { BenachrichtigungSchalter } from './benachrichtigung';
import { eigeneRegelSetzen, jeRegel, meineRegeln } from './allesoffen';

import { assistent, eingerichtetAm, freigabe, regelAssistent, setAssistent, type Modus } from './regelnstand';
export { eingerichtetAm, regelAssistent };
const feld = (objekt: string, name: string) => modell(objekt).felder.find((f) => f.name === name)!;
/** wie gemeldet wird – in den Bausteinen ohne „aus“ (das ist der Schalter vorn) */
const MELDEN = [{ wert: 'liste', titel: 'nur in „Alles offen“' }, { wert: 'meldung', titel: 'dazu Meldung (Handy, Windows)' }, { wert: 'mail', titel: 'dazu Mail' }];
const PROJEKTE = [{ wert: 'meine', titel: 'meine Projekte' }, { wert: 'alle', titel: 'alle, die ich sehe' }];

export const buerostand = () => regelnFuer(lebende('zutun_regel'), [], { teams: lebende('projektteam'), benutzer: lebende('benutzer') });
const stand = (m: Modus): Record<string, RegelStand> => (m === 'buero' ? buerostand() : meineRegeln());
const bueroZeile = (key: string) => lebende('zutun_regel').find((z) => z.werte.regel === key);

/** Eine Regel einstellen – im Büro an der Regel des Büros, für mich als eigene Abweichung (ein Eintrag je Art) */
function setzen(m: Modus, key: string, werte: Werte, text = 'Regel für „Alles offen“'): void {
  if (m === 'ich') { eigeneRegelSetzen(key, werte, text); return; }
  const z = bueroZeile(key);
  if (z) ausfuehren({ objekt: 'zutun_regel', art: 'aendern', objektId: z.id, werte }, text);
  else ausfuehren({ objekt: 'zutun_regel', art: 'anlegen', objektId: neueKennung(), werte: { regel: key, ...werte } }, text);
}
/** Die Arten, die mich angehen: die das Büro für mich (oder alle) eingestellt hat und deren Sache ich sehen darf (wie bisher, 12.12.2026) */
export function regelnSichtbar(m: Modus): Regel[] {
  if (m === 'buero') return ZUTUN_REGELN;
  const b = buerostand(), eigen = new Set(lebende('zutun_eigen').filter((x) => x.werte.benutzer === ich().id).map((x) => String(x.werte.regel)));
  return ZUTUN_REGELN.filter((r) => (!r.objekt || darf(r.objekt, 'lesen')) && (!b[r.key]!.fuer.length || b[r.key]!.fuer.includes(ich().id) || eigen.has(r.key)));
}
const darfAendern = (m: Modus) => (m === 'buero' ? darf('zutun_regel', 'schreiben') : true);

/** Zahl der Hinweise je Regel – „jetzt 3“, leer bei 0. */
export const Zaehler = (p: { n: { liste: number; melden: number } | undefined; wie?: string }) => <span class="meld-zahl" classList={{ leer: !p.n?.liste }}
  title="Live mit diesen Einstellungen: so viele Punkte stehen gerade in „Alles offen“, so viele davon gehen als Meldung oder Mail hinaus">
  {p.n?.liste ? `${p.n.liste} in der Liste${p.n.melden ? ` · ${p.n.melden} als ${p.wie === 'mail' ? 'Mail' : 'Meldung'}` : ''}` : '–'}</span>;

// ———————————————————————— Bausteine ————————————————————————

/** Ein Baustein „Wenn … und … dann … melden …“ – Werte über ▾. */
function Baustein(p: { m: Modus; r: Regel; s: RegelStand; mitZahl: boolean; zahl?: { liste: number; melden: number } }): JSX.Element {
  const an = () => p.s.wie !== 'aus';
  const gesperrt = () => !darfAendern(p.m);
  const pflichtFuerMich = () => p.m === 'ich' && p.s.pflicht;
  const z = () => bueroZeile(p.r.key);
  return (
    <div class="rb-block" classList={{ aus: !an() }} role="group" aria-label={p.r.titel}>
      <label class="rb-schalter" title={pflichtFuerMich() ? 'Pflicht des Büros – lässt sich nicht abschalten' : an() ? 'Regel abschalten' : 'Regel einschalten'}>
        <input type="checkbox" checked={an()} disabled={gesperrt() || pflichtFuerMich()} onChange={(e) => setzen(p.m, p.r.key, { wie: e.currentTarget.checked ? 'liste' : 'aus', ...(p.m === 'ich' ? { an: null } : {}) })} />
        <b>{p.r.titel}</b>
        <Show when={p.s.pflicht}><span class="rb-pflicht">Pflicht</span></Show>
      </label>
      {/* wo die Einstellung herkommt (wie bisher): Büro oder persönlich, persönlich mit dem Weg zurück */}
      <Show when={p.m === 'ich'}><span class="meld-herkunft">{p.s.eigen ? <>persönlich · <button type="button" class="verweis-knopf" title="Wieder wie im Büro"
        onClick={() => setzen('ich', p.r.key, { wie: '', an: null, umfang: '', wert: null, projekte: '' })}>wie Büro</button></> : 'wie Büro'}</span></Show>
      <div class="rb-satz">
        <span class="rb-teil rb-wenn">Wenn <span class="rb-wert fest" title={p.r.text}>{p.r.titel}</span></span>
        <Show when={p.r.schwelle}>{(sw) => <span class="rb-teil rb-und">und {sw().titel}
          <input type="number" min="0" max="365" class="rb-zahl" disabled={gesperrt() || !an()} aria-label={`${p.r.titel}: ${sw().titel}`}
            value={String(p.s.wert ?? sw().wert)} onChange={(e) => setzen(p.m, p.r.key, { wert: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })} /> {sw().einheit}</span>}</Show>
        <span class="rb-teil rb-und">und <Auswahlliste titel={`${p.r.titel}: Projekte`} optionen={PROJEKTE} wert={p.s.projekte} gesperrt={gesperrt() || !an()} onWert={(w) => setzen(p.m, p.r.key, { projekte: w })} /></span>
        <span class="rb-teil rb-dann">dann in „Alles offen“
          <Show when={p.m === 'buero'} fallback={<> für mich</>}>
            <Show when={z()}>{(zz) => <span class="rb-fuer"> für <FeldEingabe feld={{ ...feld('zutun_regel', 'fuer_rollen'), titel: 'für Rollen' }} wert={zz().werte.fuer_rollen ?? null} knoepfeKlein ohneBeschriftung gesperrt={gesperrt()} onWert={(w) => setzen('buero', p.r.key, { fuer_rollen: w })} />
              <FeldEingabe feld={{ ...feld('zutun_regel', 'fuer'), titel: 'für Personen und Teams' }} wert={zz().werte.fuer ?? null} knoepfeKlein ohneBeschriftung gesperrt={gesperrt()} onWert={(w) => setzen('buero', p.r.key, { fuer: w })} /></span>}</Show>
          </Show></span>
        <span class="rb-teil rb-melden">und melden <Auswahlliste titel={`${p.r.titel}: melden`} optionen={MELDEN} wert={an() ? p.s.wie : 'liste'} gesperrt={gesperrt() || !an()} onWert={(w) => setzen(p.m, p.r.key, { wie: w, ...(p.m === 'ich' ? { an: null } : {}) })} />
          {/* Meldung/Mail zu allen Ereignissen der Art oder nur zu den übernommenen To-dos (wie bisher, 05.12.2026) */}
          <Show when={p.s.wie === 'meldung' || p.s.wie === 'mail'}> zu <Auswahlliste titel={`${p.r.titel}: Meldung/Mail zu`} optionen={UMFANG_WAHL} wert={p.s.umfang} gesperrt={gesperrt()} onWert={(w) => setzen(p.m, p.r.key, { umfang: w })} /></Show></span>
        <Show when={p.m === 'buero'}><label class="rb-teil rb-pflicht-wahl" title="Niemand kann diese Regel für sich abschalten">
          <input type="checkbox" checked={z()?.werte.pflicht === true} disabled={gesperrt()} onChange={(e) => setzen('buero', p.r.key, { pflicht: e.currentTarget.checked })} /> Pflicht</label></Show>
        <Show when={p.mitZahl}><Zaehler n={p.zahl} wie={p.s.wie} /></Show>
      </div>
    </div>
  );
}

/** Eine selbst zusammengesteckte Regel (nur für mich): noch einmal dieselbe Art mit eigener Schwelle, eigenen Projekten und eigener Meldung. */
function ZusatzBaustein(p: { z: { id: string; werte: Werte } }): JSX.Element {
  const r = () => ZUTUN_REGELN.find((x) => x.key === p.z.werte.regel);
  const setz = (werte: Werte) => ausfuehren({ objekt: 'zutun_zusatz', art: 'aendern', objektId: p.z.id, werte }, 'Eigene Regel');
  return <Show when={r()}>{(rr) => (
    <div class="rb-block rb-eigen" role="group" aria-label={`Eigene Regel: ${rr().titel}`}>
      <span class="rb-schalter"><b>Eigene Regel</b>
        <button type="button" class="verweis-knopf" title="Diese eigene Regel entfernen" onClick={() => ausfuehren({ objekt: 'zutun_zusatz', art: 'loeschen', objektId: p.z.id }, 'Eigene Regel entfernen')}>✕ entfernen</button></span>
      <div class="rb-satz">
        <span class="rb-teil rb-wenn">Wenn <Auswahlliste titel="Wenn" optionen={ZUTUN_REGELN.map((x) => ({ wert: x.key, titel: x.titel }))} wert={String(p.z.werte.regel)} onWert={(w) => setz({ regel: w })} /></span>
        <Show when={rr().schwelle}>{(sw) => <span class="rb-teil rb-und">und {sw().titel}
          <input type="number" min="0" max="365" class="rb-zahl" aria-label={`Eigene Regel: ${sw().titel}`} value={String(p.z.werte.wert ?? sw().wert)}
            onChange={(e) => setz({ wert: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })} /> {sw().einheit}</span>}</Show>
        <span class="rb-teil rb-und">und <Auswahlliste titel="Eigene Regel: Projekte" optionen={PROJEKTE} wert={String(p.z.werte.projekte || 'meine')} onWert={(w) => setz({ projekte: w })} /></span>
        <span class="rb-teil rb-dann">dann in „Alles offen“ für mich</span>
        <span class="rb-teil rb-melden">und melden <Auswahlliste titel="Eigene Regel: melden" optionen={MELDEN} wert={String(p.z.werte.wie || 'liste')} onWert={(w) => setz({ wie: w })} /></span>
      </div>
    </div>)}</Show>;
}

/** Die Regeln als Bausteine – im Büro die Vorlage, für mich meine Regeln (mit eigenen, zusammengesteckten). Optional nur ein Bereich. */
export function RegelBausteine(p: { m: Modus; bereich?: Bereich; ohneZaehler?: boolean; ohneZusammenstecken?: boolean }): JSX.Element {
  const s = createMemo(() => stand(p.m));
  const zahl = createMemo(() => (p.ohneZaehler ? {} : p.m === 'buero'
    ? jeRegel(Object.fromEntries(Object.entries(buerostand()).map(([k, x]) => [k, { ...x, fuer: [], ohne: [] }])))   // „für“ außen vor: was die Einstellung bewirkt
    : jeRegel()));
  const regeln = () => regelnSichtbar(p.m).filter((r) => !p.bereich || r.bereich === p.bereich);
  const zusatz = () => (p.m === 'ich' ? lebende('zutun_zusatz').filter((z) => z.werte.benutzer === ich().id && (!p.bereich || ZUTUN_REGELN.find((r) => r.key === z.werte.regel)?.bereich === p.bereich)) : []);
  const [neu, setNeu] = createSignal(false);
  const zusammenstecken = (key: string) => {
    setNeu(false);
    ausfuehren({ objekt: 'zutun_zusatz', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, regel: key, wie: 'liste', projekte: 'meine' } }, 'Eigene Regel zusammengesteckt');
  };
  return (
    <div class="rb-liste">
      <For each={regeln()}>{(r) => <Baustein m={p.m} r={r} s={s()[r.key]!} mitZahl={!p.ohneZaehler} zahl={(zahl() as Record<string, { liste: number; melden: number }>)[r.key]} />}</For>
      <For each={zusatz()}>{(z) => <ZusatzBaustein z={z} />}</For>
      <Show when={p.m === 'ich' && !p.ohneZusammenstecken}>
        <Show when={neu()} fallback={<button type="button" class="knopf still rb-neu" onClick={() => setNeu(true)}>＋ Regel zusammenstecken</button>}>
          <div class="rb-block rb-eigen"><span class="rb-schalter"><b>Eigene Regel</b></span>
            <div class="rb-satz"><span class="rb-teil rb-wenn">Wenn <Auswahlliste titel="Wenn" offenLassen optionen={regelnSichtbar('ich').filter((r) => !p.bereich || r.bereich === p.bereich).map((r) => ({ wert: r.key, titel: r.titel }))}
              wert="" onWert={(w) => { if (w) zusammenstecken(String(w)); }} /></span>
              <span class="rb-teil still-text">… dann Schwelle, Projekte und Meldung wählen</span>
              <button type="button" class="verweis-knopf" onClick={() => setNeu(false)}>abbrechen</button></div></div>
        </Show>
      </Show>
    </div>
  );
}

// ———————————————————————— „Für alle Regeln“ ————————————————————————

/** Was für alle Regeln gilt: im Büro das Bündeln der Mails, für mich Mails an/aus und die Meldungen auf diesem Gerät */
export function FuerAlle(p: { m: Modus }): JSX.Element {
  const meins = () => sicht.benutzer?.[ich().id]?.werte ?? {};
  const konto = (n: string, w: Wert) => void ruf('/api/konto/einstellung', { feld: n, wert: w ?? '' }).then(() => hinweis('Gespeichert.'), fehlerMelden);
  const mail = () => sicht.mailserver?.[MAILSERVER_ID];
  const mailSetzen = (n: string, w: Wert) => ausfuehren({ objekt: 'mailserver', art: 'aendern', objektId: MAILSERVER_ID, werte: { [n]: w } }, feld('mailserver', n).titel);
  return (
    <div class="rb-fuer-alle">
      <Show when={p.m === 'buero'} fallback={<>
        <FeldEingabe feld={feld('benutzer', 'mails')} wert={meins().mails ?? ''} onWert={(w) => konto('mails', w)} />
        <Show when={meins().mails === 'aus'}><FeldEingabe feld={feld('benutzer', 'mails_bis')} wert={meins().mails_bis ?? null} onWert={(w) => konto('mails_bis', w)} /></Show>
        <BenachrichtigungSchalter />
      </>}>
        <Show when={mail()}>{(m) => <div class="meld-felder"><For each={['buendeln', 'uhrzeit']}>{(n) =>
          <FeldEingabe feld={feld('mailserver', n)} wert={m().werte[n] ?? null} gesperrt={!darf('mailserver', 'schreiben')} onWert={(w) => mailSetzen(n, w)} />}</For></div>}</Show>
      </Show>
    </div>
  );
}

// ———————————————————————— Assistent ————————————————————————

export function RegelAssistentFenster(): JSX.Element {
  return <Show when={assistent()} keyed>{(m) => <Assistent m={m} onZu={() => setAssistent(null)} />}</Show>;
}

function Assistent(p: { m: Modus; onZu: () => void }): JSX.Element {
  const [grundlage, setGrundlage] = createSignal<'aktuell' | 'neu'>('aktuell');
  // „Neu beginnen“: alles aus (Pflicht-Regeln des Büros bleiben für mich an) – ein Schritt, ein Rückgängig
  const neuBeginnen = () => {
    setGrundlage('neu');
    const s = stand(p.m);
    if (p.m === 'buero') ausfuehrenMehrere(ZUTUN_REGELN.map((r) => bueroZeile(r.key)).filter((z): z is NonNullable<typeof z> => !!z)
      .map((z) => ({ objekt: 'zutun_regel', art: 'aendern' as const, objektId: z.id, werte: { wie: 'aus', pflicht: false } })), 'Bürovorlage: neu beginnen');
    else {
      const eigene = lebende('zutun_eigen').filter((x) => x.werte.benutzer === ich().id);
      ausfuehrenMehrere([
        ...regelnSichtbar('ich').filter((r) => !s[r.key]!.pflicht).map((r) => { const e = eigene.find((x) => x.werte.regel === r.key);
          return e ? { objekt: 'zutun_eigen', art: 'aendern', objektId: e.id, werte: { wie: 'aus', an: null } } as Vorlage
            : { objekt: 'zutun_eigen', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, regel: r.key, wie: 'aus' } } as Vorlage; }),
        ...lebende('zutun_zusatz').filter((z) => z.werte.benutzer === ich().id).map((z): Vorlage => ({ objekt: 'zutun_zusatz', art: 'loeschen', objektId: z.id }))], 'Meine Regeln: neu beginnen');
    }
  };
  const fertig = () => {
    if (p.m === 'buero') {
      ausfuehren({ objekt: 'post_einstellung', art: 'aendern', objektId: POST_EINSTELLUNG_ID, werte: { regeln_freigabe: heuteIso() } }, 'Bürovorlage freigegeben');
      hinweis('Bürovorlage freigegeben – jede Person richtet jetzt ihre Regeln ein (Hinweis in „Alles offen“).');
    } else void ruf('/api/konto/einstellung', { feld: 'regeln_eingerichtet', wert: heuteIso() }).then(() => hinweis('Deine Regeln gelten – „Alles offen“ füllt sich.'), fehlerMelden);
  };
  const an = (b?: Bereich) => regelnSichtbar(p.m).filter((r) => (!b || r.bereich === b) && stand(p.m)[r.key]!.wie !== 'aus').length;
  const schritte = [
    { titel: 'Start', inhalt: () => (
      <div class="ra-start">
        <p>{p.m === 'buero' ? 'Die Bürovorlage gilt für alle, sobald du sie freigibst. Danach richtet jede Person ihre Regeln ein – vorausgefüllt mit dieser Vorlage.'
          : `Was soll „Alles offen“ dir zeigen, und wie willst du davon erfahren? ${freigabe() ? `Vorausgefüllt ist die Vorlage des Büros (freigegeben am ${datumText(freigabe())}).` : ''}`}</p>
        <div class="ra-wahl">
          <button type="button" class="ra-karte" classList={{ aktiv: grundlage() === 'aktuell' }} onClick={() => setGrundlage('aktuell')}>
            <b>Auf Grundlage der aktuellen Einstellungen</b><span>Jede Frage ist mit dem heutigen Stand vorausgefüllt.</span></button>
          <button type="button" class="ra-karte" classList={{ aktiv: grundlage() === 'neu' }} onClick={neuBeginnen}>
            <b>Neu beginnen</b><span>Alles aus, jede Frage von vorn{p.m === 'ich' ? ' (Pflicht-Regeln des Büros bleiben an)' : ''}.</span></button>
        </div>
      </div>) },
    { titel: 'Wie melden', inhalt: () => (
      <div>
        <p class="still-text">{p.m === 'buero' ? 'Mails gehen gebündelt hinaus – so oft und um diese Uhrzeit. Je Regel wählst du in den nächsten Schritten: nur in „Alles offen“, dazu eine Meldung (Handy, Windows) oder dazu eine Mail.'
          : 'Für alle Regeln: Mails an mich und die Meldungen auf diesem Gerät. Je Regel wählst du in den nächsten Schritten: nur in „Alles offen“, dazu eine Meldung oder dazu eine Mail.'}</p>
        <FuerAlle m={p.m} />
      </div>) },
    ...BEREICHE.filter((b) => regelnSichtbar(p.m).some((r) => r.bereich === b.k)).map((b) => ({ titel: b.titel, inhalt: () => (
      <div>
        <p class="still-text">Jede Zeile ist eine Regel: Schalter vorn an oder aus, dahinter die Werte über ▾. {p.m === 'buero' ? '„Pflicht“: niemand kann die Regel für sich abschalten.' : 'Mit „＋ Regel zusammenstecken“ baust du eine eigene dazu.'}</p>
        <RegelBausteine m={p.m} bereich={b.k} ohneZaehler />
      </div>) })),
    { titel: p.m === 'buero' ? 'Prüfen & freigeben' : 'Prüfen & übernehmen', inhalt: () => (
      <div class="ra-pruefen">
        <ul class="ra-summe"><For each={BEREICHE}>{(b) => <Show when={regelnSichtbar(p.m).some((r) => r.bereich === b.k)}><li><b>{b.titel}</b>: {an(b.k)} von {regelnSichtbar(p.m).filter((r) => r.bereich === b.k).length} Regeln an</li></Show>}</For></ul>
        <p>{p.m === 'buero' ? (freigabe() ? `Zuletzt freigegeben am ${datumText(freigabe())}. Freigeben schickt allen, die schon eingerichtet haben, einen Hinweis in „Alles offen“.` : '„Freigeben“: ab jetzt sehen alle in „Alles offen“ den Hinweis, ihre Regeln einzurichten.')
          : '„Übernehmen“: ab jetzt füllt sich „Alles offen“ nach diesen Regeln. Den Assistenten kannst du jederzeit wieder aufrufen.'}</p>
      </div>) },
  ];
  return <Schrittweise knopf="" titel={p.m === 'buero' ? 'Bürovorlage für „Alles offen“' : 'Meine Regeln für „Alles offen“'} schritte={schritte}
    steuer={(oeffnen) => oeffnen()} onZu={p.onZu} fertig={{ text: p.m === 'buero' ? 'Freigeben' : 'Übernehmen', tun: fertig }} />;
}

// ———————————————————————— Übersicht in der Verwaltung ————————————————————————

/** Verwaltung → Meldungen: Stand der Bürovorlage und wer eingerichtet hat */
export function RegelnUebersicht(): JSX.Element {
  const personen = () => lebende('benutzer').filter((b) => b.werte.gesperrt !== true).sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));
  return (
    <div class="ra-uebersicht">
      <table class="meld-regeln">
        <thead><tr><th>Person</th><th>Stand</th></tr></thead>
        <tbody>
          <tr><td><b>Bürovorlage</b></td><td classList={{ rot: !freigabe() }}>{freigabe() ? `freigegeben ${datumText(freigabe())}` : 'noch nicht freigegeben'}</td></tr>
          <For each={personen()}>{(b) => <tr><td>{String(b.werte.name ?? '')}</td>
            <td classList={{ still: !eingerichtetAm(b.id) }}>{eingerichtetAm(b.id) ? `eingerichtet ${datumText(eingerichtetAm(b.id))}${freigabe() > eingerichtetAm(b.id) ? ' · Vorlage seitdem geändert' : ''}` : 'noch nicht'}</td></tr>}</For>
        </tbody>
      </table>
      <Show when={darf('zutun_regel', 'schreiben')}><div class="reihe"><button type="button" class="knopf haupt" onClick={() => regelAssistent('buero')}>Bürovorlage bearbeiten …</button></div></Show>
    </div>
  );
}
