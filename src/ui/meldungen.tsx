// Meldungen (02.12.2026, „maximal einfach“ – zu viele Meldungen ohne einfache Einstellung sind der Tod der Software):
// alles, was das Bauportal von sich aus meldet, an EINER Stelle. Verwaltung → Meldungen fürs Büro: Notbremse, Bündeln, Regeln für
// „Alles offen“ (Bürovorlage, Stand je Person, Bausteine – regeln.tsx), Erinnerungen aus dem Bauzeitenplan. Mein Konto → Meldungen für mich:
// meine Regeln (Assistent, Bausteine, Mails an/aus), an wen Fristen erinnern, Zurückgestelltes.
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, type JSX } from 'solid-js';
import type { Wert } from '../kern/modell';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';
import { FeldEingabe } from './baukasten/feld';
import { Rahmen } from './baukasten/rahmen';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, ich, modell, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { heuteIso, datumText } from '../kern/datum';
import { FuerAlle, RegelBausteine, RegelnUebersicht, eingerichtetAm, regelAssistent } from './regeln';

const feld = (objekt: string, name: string) => modell(objekt).felder.find((f) => f.name === name)!;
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
    {/* Regeln für „Alles offen“ (17.12.2026): Bürovorlage per Assistent, Stand je Person, Regeln als Bausteine – statt der Tabelle */}
    <Kartenrahmen label="Regeln für „Alles offen“" titel="Regeln für „Alles offen“">
      <p class="still-text klein-text">Erst richtet das Büro die Vorlage ein und gibt sie frei, danach jede Person ihre Regeln – bis dahin zeigt „Alles offen“ nur eigene Aufgaben und Erinnerungen. „Pflicht“: niemand kann die Regel für sich abschalten.</p>
      <RegelnUebersicht />
    </Kartenrahmen>
    <Kartenrahmen label="Bürovorlage als Bausteine" titel="Bürovorlage als Bausteine">
      <p class="still-text klein-text">Je Regel: Wenn … und … dann … melden … – Werte über ▾. Gezählt wird live, was die Regel gerade bewirkt.</p>
      <RegelBausteine m="buero" />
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
  const zurueck = () => lebende('zutun_zustand').filter((x) => x.werte.benutzer === ich().id && (x.werte.aus === true || String(x.werte.bis ?? '') > heuteIso()));
  return (
    <>
      {/* Meine Regeln für „Alles offen“ (17.12.2026): Assistent und Bausteine statt der Tabelle */}
      <Kartenrahmen label="Meine Regeln für „Alles offen“" titel="Meine Regeln für „Alles offen“">
      <p class="still-text klein-text">Was „Alles offen“ dir zeigt und wie du davon erfährst. Ab Werk gilt die Vorlage des Büros; hier weichst du für dich ab. Was jemand dir ausdrücklich schickt, kommt immer.{String(meins().email ?? '') ? '' : ' Ohne E-Mail-Adresse am Konto gehen keine Mails hinaus.'}
        {eingerichtetAm() ? ` Eingerichtet am ${datumText(eingerichtetAm())}.` : ''}</p>
      <div class="reihe"><button type="button" class="knopf" onClick={() => regelAssistent('ich')}>{eingerichtetAm() ? 'Assistent neu starten …' : 'Regeln einrichten …'}</button></div>
      <FuerAlle m="ich" />
      <FeldEingabe feld={feld('benutzer', 'erinnerung')} wert={meins().erinnerung ?? ''} onWert={(w) => konto('erinnerung', w)} />
      <RegelBausteine m="ich" />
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
