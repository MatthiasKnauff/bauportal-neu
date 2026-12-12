// Meldungen (02.12.2026, „maximal einfach“ – zu viele Meldungen ohne einfache Einstellung sind der Tod der Software):
// alles, was das Bauportal von sich aus meldet, an EINER Stelle. Verwaltung → Meldungen fürs Büro: Notbremse, Bündeln,
// Benachrichtigungen in „Alles offen“ (Zu-tun-Regeln) mit Zähler, Erinnerungen aus dem Bauzeitenplan. Mein Konto → Meldungen für mich:
// Benachrichtigungen per Mail an/aus (auch bis zu einem Tag), an wen Fristen erinnern, Hinweise für mich abweichend, Zurückgestelltes.
import { BenachrichtigungSchalter } from './benachrichtigung';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Wert, Werte } from '../kern/modell';
import { ZUTUN_REGELN, regelnFuer } from '../module/post/zutun';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { POST_EINSTELLUNG_ID, UMFANG_WAHL, WIE_WAHL } from '../module/post/beipackzettel';
import { Auswahlliste } from './baukasten/auswahlliste';
import { FeldEingabe } from './baukasten/feld';
import { Rahmen } from './baukasten/rahmen';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, modell, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { heuteIso, datumText } from '../kern/datum';
import { spaltenZiehbar } from './baukasten/spalten';
import { eigeneRegelSetzen, jeRegel, meineRegeln } from './allesoffen';

/** Wo eine Einstellung herkommt (12.12.2026 statt der Spalte „im Büro“): klein neben der Wahl – „Büro“ oder „persönlich“, persönlich mit dem Weg zurück */
const Herkunft = (p: { eigen: boolean; zurueck: () => void }) => <span class="meld-herkunft">{p.eigen
  ? <>persönlich · <button type="button" class="verweis-knopf" title="Wieder wie im Büro" onClick={() => p.zurueck()}>wie Büro</button></> : 'Büro'}</span>;
const feld = (objekt: string, name: string) => modell(objekt).felder.find((f) => f.name === name)!;
/** Zahl der Hinweise je Regel – „jetzt 3“, leer bei 0. */
const Zaehler = (p: { n: { liste: number; melden: number } | undefined; wie?: string }) => <span class="meld-zahl" classList={{ leer: !p.n?.liste }}
  title="Live mit diesen Einstellungen: so viele Punkte stehen gerade in „Alles offen“, so viele davon gehen als Meldung oder Mail hinaus">
  {p.n?.liste ? `${p.n.liste} in der Liste${p.n.melden ? ` · ${p.n.melden} als ${p.wie === 'mail' ? 'Mail' : 'Meldung'}` : ''}` : '–'}</span>;

/** Eine Einstellung eines einzelnen Eintrags des Büros (Mailserver, Post & Vorgänge) – gespeichert als Befehl wie überall. */
export function Einzeln(p: { objekt: string; id: string; felder: string[] }): JSX.Element {
  const z = () => sicht[p.objekt]?.[p.id];
  const setzen = (name: string, w: Wert) => ausfuehren({ objekt: p.objekt, art: 'aendern', objektId: p.id, werte: { [name]: w } }, feld(p.objekt, name).titel);
  return <Show when={z()}>{(zeile) => <div class="meld-felder"><For each={p.felder}>{(n) =>
    <FeldEingabe feld={feld(p.objekt, n)} wert={zeile().werte[n] ?? null} gesperrt={!darf(p.objekt, 'schreiben')} onWert={(w) => setzen(n, w)} />}</For></div>}</Show>;
}

/** Verwaltung → Meldungen: fürs ganze Büro. */
export function MeldungenBuero(): JSX.Element {
  const mail = () => sicht.mailserver?.[MAILSERVER_ID]?.werte;
  const buero = createMemo(() => regelnFuer(lebende('zutun_regel'), [], { teams: lebende('projektteam'), benutzer: lebende('benutzer') }));
  // live: die Regeln des Büros, „für“ außen vor (so zählt, was die Einstellung bewirkt – nicht, ob sie gerade dich meint)
  const zahl = createMemo(() => jeRegel(Object.fromEntries(Object.entries(buero()).map(([k, s]) => [k, { ...s, fuer: [], ohne: [] }]))));
  const zeile = (key: string) => lebende('zutun_regel').find((z) => z.werte.regel === key);
  const regelSetzen = (key: string, n: string, w: Wert) => { const z = zeile(key); if (z) ausfuehren({ objekt: 'zutun_regel', art: 'aendern', objektId: z.id, werte: { [n]: w } }, `Zu-tun-Regel: ${feld('zutun_regel', n).titel}`); };
  const schreiben = () => darf('zutun_regel', 'schreiben');
  return <Rahmen schluessel="verwaltung.meldungen" inhalt={<section class="blatt frei meldungen"><Kartenrahmen label="Meldungen" titel="Meldungen">
    <p class="still-text klein-text">Alles, was das Bauportal von sich aus meldet – an einer Stelle und zurückhaltend voreingestellt. Jede:r kann unter Mein Konto → Meldungen für sich abweichen.</p>
    <Show when={mail()}>
      <div class="meld-notbremse" classList={{ aktiv: !!mail()!.mail_aus }}>
        <h3>Notbremse</h3>
        <p class="still-text klein-text">„Benachrichtigungen aus“ hält alles an, was das Bauportal von sich aus mailt (Erinnerungen, Benachrichtigungen); „gar nichts verschicken“ auch, was jemand selbst abschickt. Was dabei fällig wird, steht als „zurückgehalten“ im Postausgang und geht nicht nachträglich hinaus.</p>
        <Einzeln objekt="mailserver" id={MAILSERVER_ID} felder={['mail_aus']} />
      </div>
    </Show>
    </Kartenrahmen>
    <Show when={mail()}><Kartenrahmen label="Erinnerungen per Mail" titel="Erinnerungen per Mail">
      <p class="still-text klein-text">Je Adresse in einer Mail zusammen. Erinnerungen, deren Termin mehr als drei Tage zurückliegt, gehen nie nachträglich hinaus.</p>
      <Einzeln objekt="mailserver" id={MAILSERVER_ID} felder={['buendeln', 'uhrzeit']} />
    </Kartenrahmen></Show>
    <Kartenrahmen label="Benachrichtigungen" titel="Benachrichtigungen">
    <p class="still-text klein-text">Je Art: aus · nur Liste („Alles offen“) · Meldung (dazu eine Windows-Meldung über Edge, wer sie auf dem Gerät eingeschaltet hat) · Mail (dazu eine Mail, gebündelt wie die Erinnerungen). „Meldung/Mail zu“: zu allen Ereignissen der Art oder nur zu den übernommenen (meine To-dos). Dazu für wen (leer: alle Beteiligten), für welche Projekte und ab welcher Schwelle; je Projekt lauter oder leiser in der Projektkarte. Die Zahl zeigt, wie viele Punkte die Art gerade für dich erzeugen würde.</p>
    <table ref={spaltenZiehbar('meldungen.regeln')} class="zutun-regeln meld-regeln">
      <thead><tr><th>Art</th><th>Wie</th><th>Meldung/Mail zu</th><th>Schwelle</th><Show when={schreiben()}><th>für</th></Show><th>Projekte</th><th>jetzt (live)</th></tr></thead>
      <tbody><For each={ZUTUN_REGELN}>{(r) => <Show when={zeile(r.key)}>{(z) => (
        <tr classList={{ aus: buero()[r.key]!.wie === 'aus' }}>
          <td><b>{r.titel}</b><br /><span class="still-text klein-text">{r.text}</span></td>
          <td><FeldEingabe feld={feld('zutun_regel', 'wie')} wert={buero()[r.key]!.wie} ohneBeschriftung knoepfeKlein gesperrt={!schreiben()} onWert={(w) => regelSetzen(r.key, 'wie', w)} /></td>
          <td><FeldEingabe feld={feld('zutun_regel', 'umfang')} wert={buero()[r.key]!.umfang} ohneBeschriftung knoepfeKlein gesperrt={!schreiben() || buero()[r.key]!.wie === 'aus' || buero()[r.key]!.wie === 'liste'} onWert={(w) => regelSetzen(r.key, 'umfang', w)} /></td>
          <td><Show when={r.schwelle}>{(s) => <label class="zutun-schwelle"><input type="number" min="0" max="365" disabled={!schreiben()} aria-label={`${r.titel}: ${s().titel}`}
            value={z().werte.wert == null ? String(s().wert) : String(z().werte.wert)} onChange={(e) => regelSetzen(r.key, 'wert', e.currentTarget.value === '' ? null : Number(e.currentTarget.value))} /> <span class="still-text klein-text">{s().einheit}</span></label>}</Show></td>
          <Show when={schreiben()}><td class="meld-fuer">
            <FeldEingabe feld={feld('zutun_regel', 'fuer_rollen')} wert={z().werte.fuer_rollen ?? null} knoepfeKlein onWert={(w) => regelSetzen(r.key, 'fuer_rollen', w)} />
            <FeldEingabe feld={{ ...feld('zutun_regel', 'fuer'), titel: 'für Personen und Teams' }} wert={z().werte.fuer ?? null} knoepfeKlein onWert={(w) => regelSetzen(r.key, 'fuer', w)} />
          </td></Show>
          <td><FeldEingabe feld={feld('zutun_regel', 'projekte')} wert={z().werte.projekte ?? 'alle'} ohneBeschriftung knoepfeKlein gesperrt={!schreiben()} onWert={(w) => regelSetzen(r.key, 'projekte', w)} /></td>
          <td><Zaehler n={zahl()[r.key]} wie={buero()[r.key]!.wie} /></td>
        </tr>)}</Show>}</For></tbody>
    </table>
    </Kartenrahmen>
      <Kartenrahmen label="Erinnerungen aus dem Bauzeitenplan" titel="Erinnerungen aus dem Bauzeitenplan">
    <p class="still-text klein-text">Kommt eine Firma zum ersten Mal auf die Baustelle, bekommt die Bauleitung des Projekts einige Tage vorher eine Erinnerung – nur aus der gültigen Version. Wird eine Leistung gelöscht oder verschoben, verschwindet die wartende Erinnerung gleich mit.</p>
    <Einzeln objekt="post_einstellung" id={POST_EINSTELLUNG_ID} felder={['plan_erinnern', 'vorlauf', 'luecke']} />
  </Kartenrahmen>
    <Kartenrahmen label="Alles offen" titel="Alles offen">
      <p class="still-text klein-text">„Erledigte“ in Post &amp; Vorgänge zeigt unten in beiden Listen, was in so vielen Tagen erledigt wurde – danach verschwindet es (ab Werk 7).</p>
      <Einzeln objekt="post_einstellung" id={POST_EINSTELLUNG_ID} felder={['erledigt_tage']} />
    </Kartenrahmen></section>} />;
}

/** Mein Konto → Meldungen: nur für mich. */
export function MeineMeldungen(): JSX.Element {
  const meins = () => sicht.benutzer?.[ich().id]?.werte ?? {};
  const konto = (n: string, w: Wert) => void ruf('/api/konto/einstellung', { feld: n, wert: w ?? '' }).then(() => hinweis('Gespeichert.'), fehlerMelden);
  const eigene = () => lebende('zutun_eigen').filter((x) => x.werte.benutzer === ich().id);
  const buero = () => regelnFuer(lebende('zutun_regel'), []);
  const eigen = (key: string) => eigene().find((x) => x.werte.regel === key);
  const setzen = (key: string, werte: Werte) => eigeneRegelSetzen(key, werte);
  const wieWahl = (key: string) => String(eigen(key)?.werte.wie ?? '');
  const zurueck = () => lebende('zutun_zustand').filter((x) => x.werte.benutzer === ich().id && (x.werte.aus === true || String(x.werte.bis ?? '') > heuteIso()));
  const zahl = createMemo(() => jeRegel());
  // nur die Arten, die mich angehen (12.12.2026): die das Büro für mich (oder alle) eingestellt hat und deren Sache ich sehen darf
  const regelnFuerMich = createMemo(() => { const b = regelnFuer(lebende('zutun_regel'), [], { teams: lebende('projektteam'), benutzer: lebende('benutzer') });
    return ZUTUN_REGELN.filter((r) => (!r.objekt || darf(r.objekt, 'lesen')) && (!b[r.key]!.fuer.length || b[r.key]!.fuer.includes(ich().id) || !!eigen(r.key))); });
  return (
    <>
      <Kartenrahmen label="Benachrichtigungen per Mail" titel="Benachrichtigungen per Mail">
      <p class="still-text klein-text">Erinnerungen und Benachrichtigungen, die das Bauportal von sich aus schickt. Ab Werk gilt, was das Büro eingestellt hat (Verwaltung → Meldungen); hier weichst du nur für dich ab. Was jemand dir ausdrücklich schickt, kommt immer.{String(meins().email ?? '').includes('@') ? '' : ' Für Mails fehlt in deinem Konto noch die E-Mail-Adresse.'}</p>
      <FeldEingabe feld={feld('benutzer', 'mails')} wert={meins().mails ?? ''} onWert={(w) => konto('mails', w)} />
      <Show when={meins().mails === 'aus'}><FeldEingabe feld={feld('benutzer', 'mails_bis')} wert={meins().mails_bis ?? null} onWert={(w) => konto('mails_bis', w)} /></Show>
      <FeldEingabe feld={feld('benutzer', 'erinnerung')} wert={meins().erinnerung ?? ''} onWert={(w) => konto('erinnerung', w)} />
      </Kartenrahmen>
      <BenachrichtigungSchalter />
      <Kartenrahmen label="Benachrichtigungen" titel="Benachrichtigungen">
      <table ref={spaltenZiehbar('zutun.regeln')} class="zutun-regeln">
        <thead><tr><th>Art</th><th>für mich</th><th>Meldung/Mail zu</th><th>Schwelle</th><th>jetzt (live)</th></tr></thead>
        <tbody><For each={regelnFuerMich()}>{(r) => (
          <tr>
            <td><b>{r.titel}</b><br /><span class="still-text klein-text">{r.text}</span></td>
            <td><Auswahlliste titel={`${r.titel}: für mich`} optionen={WIE_WAHL} wert={wieWahl(r.key) || buero()[r.key]!.wie} onWert={(w) => setzen(r.key, { wie: w, an: null })} />
              <Herkunft eigen={!!wieWahl(r.key)} zurueck={() => setzen(r.key, { wie: '', an: null })} /></td>
            <td><Auswahlliste titel={`${r.titel}: Meldung/Mail zu`} optionen={UMFANG_WAHL} wert={String(eigen(r.key)?.werte.umfang || buero()[r.key]!.umfang)} onWert={(w) => setzen(r.key, { umfang: w })} />
              <Herkunft eigen={!!eigen(r.key)?.werte.umfang} zurueck={() => setzen(r.key, { umfang: '' })} /></td>
            <td><Show when={r.schwelle}>{(s) => <label class="zutun-schwelle"><input type="number" min="0" max="365" aria-label={`${r.titel}: ${s().titel}`} placeholder={String(buero()[r.key]!.wert ?? '')}
              value={eigen(r.key)?.werte.wert == null ? '' : String(eigen(r.key)!.werte.wert)}
              onChange={(e) => setzen(r.key, { wert: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })} /> <span class="still-text klein-text">{s().titel}</span></label>}</Show></td>
            <td><Zaehler n={zahl()[r.key]} wie={meineRegeln()[r.key]?.wie} /></td>
          </tr>)}</For></tbody>
      </table>
      <Show when={zurueck().length}>
        <h4>Zurückgestellt und ausgeblendet</h4>
        <ul class="zutun-zurueck"><For each={zurueck()}>{(z) => (
          <li>{String(z.werte.titel ?? z.werte.key)} <span class="still-text">· {z.werte.aus === true ? 'ausgeblendet' : `bis ${datumText(String(z.werte.bis))}`}</span>{' '}
            <button type="button" class="verweis-knopf" onClick={() => ausfuehren({ objekt: 'zutun_zustand', art: 'loeschen', objektId: z.id }, 'Wieder zeigen')}>wieder zeigen</button></li>)}</For></ul>
      </Show>
      </Kartenrahmen>
    </>
  );
}
