// Post & Vorgänge in der Oberfläche: was ein Vorgang ab Werk mitbringt (Datum, wer, Satz der Art), der Satz im Schreiben an die Firma,
// „Neu …“ wie bisher (Vorgang festhalten, Nachricht, Schreiben nach VOB/B) und die Mängel bzw. Ausfälle der Firma aus dem Bautagebuch.
import { For, Show, createEffect, createMemo, createSignal, type JSX } from 'solid-js';
import { vomServer } from './unterbau/vomserver';
import type { OnlineEingang } from '../module/post/online';
import { holen, merken } from './unterbau/speicher';
import { Auswahlliste } from './baukasten/auswahlliste';
import { neueTodoOeffnen, projektOptionen } from './neuetodo';
import type { Vorlage, Zeile } from '../kern/befehl';
import { neuerBericht } from '../module/bautagebuch/beipackzettel';
import { kopieWerte, type ObjektModell, type Werte } from '../kern/modell';
import { FOLGESATZ, FOLGESCHRITTE, KUENDIGUNG, RUEGEN, VORGANGSARTEN } from '../module/post/beipackzettel';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { Tabelle, type Sortierung, type TabellenSteuer } from './baukasten/tabelle';
import { alsFensterOeffnen } from './baukasten/detailkarte';
import { dateiZeigen } from './baukasten/ansehen';
import { herunterladen } from './unterbau/herunterladen';
import type { Mitte } from './baukasten/anpassung';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { NachrichtAnhaenge, mailSchreiben } from './versand';
import { karteOeffnen } from './unterbau/kartendialog';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { appOeffnen, springeZu } from './sprung';
import { abnahmeNeu } from './abnahme';
import { besprechungVorgabe } from './baubesprechung';
import { bezugAuf, erkennen, mitBezug, ruegeText, ruegeVorschlaege } from '../module/post/ruegesuche';
import type { Befehl } from './suche';
import { projektId } from './projekt';
import { heuteIso, datumText } from '../kern/datum';
import { tabelleEinlesen, zuordnungVorschlagen } from './baukasten/tabelleeinlesen';
import { projektZuText, todoAusZeile, type ProjektKurz } from '../module/post/todoimport';
import { nurZeichen } from '../kern/werttext';
import type { Feld } from '../kern/modell';

const datumDe = (iso: unknown) => { const t = String(iso ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(t) ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '[Datum]'; };

/** Der Satz der Art im Schreiben an die Firma – mit Anrede, Projekt und Frist eingesetzt (der Ausdruck setzt in einem Wert nichts mehr ein);
 *  leer bei Notizen. */
/** Eine Mail des Posteingangs öffnen: im Mailprogramm (Outlook im Browser), sonst ihre Karte. Auch das Mail-Widget der Startseite. */
/** Postfach jetzt lesen (sonst nach dem Rhythmus unter Mein Konto) – in „Alles offen“ und im Mail-Widget der Startseite. */
export const postfachLesen = () => void ruf<{ neu: number; fehler: string[] }>('/api/eingang/abrufen', {})
  .then((r) => hinweis(r.fehler.length && !r.neu ? r.fehler[0]! : `${r.neu ? `${r.neu} neue ${r.neu === 1 ? 'Mail' : 'Mails'} zu deinen Projekten` : 'Keine neuen Mails zu deinen Projekten'}`),
    fehlerMelden);
// im Mailclient des Bauportals öffnen (10.12.2026) – vorher Outlook im Browser
export const mailOeffnen = (m: Zeile) => springeZu('eingang', m.id, { modul: 'post', ansicht: 'mails' });

export function satzDerArt(w: Werte): string {
  const roh = VORGANGSARTEN.find((a) => a.wert === w.art)?.satz ?? '';
  if (!roh) return '';
  // Folgeschritt einer Rüge: der Satz nach der Rüge, auf die er zurückgeht (vor oder nach der Abnahme)
  const satz = roh.replace('{folgesatz}', FOLGESATZ[String(w.art)]?.[ruegeDavor(w)?.werte.art === 'ruege13' ? 'nach' : 'vor'] ?? '');
  const projekt = w.projekt ? verweisname('projekt', String(w.projekt)) : '';
  const text = satz.replace(/\{projekt\}/g, projekt).replace(/\{frist\}/g, datumDe(w.frist)) + (w.art === 'ruege4' ? (w.kuendigung === true ? KUENDIGUNG.ja : KUENDIGUNG.nein) : '');
  // bezieht sich die Rüge auf früheren Schriftverkehr: der Satz dazu hinter dem ersten Satz (wie bisher)
  const bz = w.bezug_auf ? lebende('postvorgang').find((v) => v.id === w.bezug_auf) : undefined;
  return `Sehr geehrte Damen und Herren,\n\n${mitBezug(text, bz ? bezugAuf(bz) : null)}`;
}

const inTagen = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
/** Neuer Vorgang: heute, von mir, als Gesprächsnotiz. */
export const vorgangVorgabe = (): Werte => ({ art: 'gespraech', datum: heuteIso(), uhrzeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), von: ich().id });

/** Die Rüge, auf die ein Folgeschritt zurückgeht (über „bezieht sich auf“, auch über die Nachfrist hinweg). */
function ruegeDavor(w: Werte): Zeile | undefined {
  for (let v = w.bezug_auf ? sicht.postvorgang?.[String(w.bezug_auf)] : undefined, n = 0; v && n < 5; v = v.werte.bezug_auf ? sicht.postvorgang?.[String(v.werte.bezug_auf)] : undefined, n++)
    if (v.werte.art === 'ruege4' || v.werte.art === 'ruege13') return v;
  return undefined;
}
/** Unter der Frist einer Rüge: der nächste Schritt als neuer Vorgang, der sich auf diesen bezieht – Firma, Mängel und Sachverhalt kommen mit. */
export function NaechsterSchritt(p: { z: Zeile }) {
  const w = () => p.z.werte;
  const schon = (k: string) => lebende('postvorgang').some((v) => v.werte.bezug_auf === p.z.id && v.werte.art === k);
  const anlegen = (k: string) => vorgangAnlegen(String(w().projekt), k, { firma: w().firma ?? null, person: w().person ?? null, bezug_auf: p.z.id, maengel: w().maengel ?? null, text: w().text ?? null,
    betreff: `${VORGANGSARTEN.find((a) => a.wert === k)!.titel}${w().betreff ? ` – ${String(w().betreff)}` : ''}`, ...(k === 'nachfrist' ? { frist: inTagen(7) } : {}) });
  return (
    <Show when={darf('postvorgang', 'schreiben') && w().erledigt !== true}>
      <For each={(FOLGESCHRITTE[String(w().art)] ?? []).filter((k) => !schon(k))}>{(k) =>
        <button type="button" class="knopf klein" title="Legt den nächsten Vorgang an – er bezieht sich auf diesen; Mustertext vor dem Versand prüfen" onClick={() => anlegen(k)}>Nächster Schritt: {VORGANGSARTEN.find((a) => a.wert === k)!.titel} …</button>}</For>
    </Show>
  );
}

/** Unter der Einleitung: passt sie nicht zur Art (oder zur Frist), lässt sich der Satz der Art einsetzen (wie bisher der Mustertext je Art). */
export function EinleitungDerArt(p: { z: Zeile }) {
  const satz = () => satzDerArt(p.z.werte);
  return (
    <Show when={darf('postvorgang', 'schreiben') && satz() && String(p.z.werte.einleitung ?? '') !== satz()}>
      <button type="button" class="knopf klein still" onClick={() => ausfuehren({ objekt: 'postvorgang', art: 'aendern', objektId: p.z.id, werte: { einleitung: satz() } }, 'Satz der Art einsetzen')}>
        Satz zur Art einsetzen{p.z.werte.einleitung ? ' (ersetzt den Text)' : ''}</button>
    </Show>
  );
}

/** Bei Rügen unter dem Sachverhalt: die offenen Mängel der Firma (bzw. ihre Ausfälle für die Terminrüge) aus dem Bautagebuch übernehmen. */
export function AusDemBautagebuch(p: { z: Zeile }) {
  const w = () => p.z.werte;
  const eintraege = () => {
    if (!RUEGEN.includes(String(w().art)) || !w().firma) return [];
    const termin = w().art === 'terminruege';
    return lebende('bericht_eintrag').filter((e) => e.werte.projekt === w().projekt && e.werte.firma === w().firma
      && (termin ? e.werte.art === 'anwesend' && e.werte.nicht_da === true : e.werte.art === 'mangel' && e.werte.erledigt !== true));
  };
  const zeile = (e: Zeile, i: number) => {
    const b = sicht.tagesbericht?.[String(e.werte.bericht)], am = b ? datumDe(b.werte.datum) : '';
    return w().art === 'terminruege' ? `${i + 1}. ${am}: laut Bauzeitenplan erwartet, nicht auf der Baustelle${e.werte.text ? ` (${String(e.werte.text)})` : ''}`
      : `${i + 1}. ${String(e.werte.text ?? '')}${am ? ` (festgestellt am ${am})` : ''}`;
  };
  const uebernehmen = () => {
    const alt = String(w().text ?? '').trim();
    // die Mängel merkt sich die Rüge (wie bisher): ihre Fotos stehen dann als Anlage im Ausdruck
    const maengel = [...new Set([...String(w().maengel ?? '').split(',').filter(Boolean), ...(w().art === 'terminruege' ? [] : eintraege().map((e) => e.id))])].join(',');
    ausfuehren({ objekt: 'postvorgang', art: 'aendern', objektId: p.z.id, werte: { text: [alt, eintraege().map(zeile).join('\n')].filter(Boolean).join('\n\n'), ...(maengel ? { maengel } : {}) } }, 'Aus dem Bautagebuch übernehmen');
  };
  return (
    <Show when={darf('postvorgang', 'schreiben') && eintraege().length}>
      <button type="button" class="knopf klein" onClick={uebernehmen}>
        {w().art === 'terminruege' ? `Ausfälle der Firma aus dem Bautagebuch übernehmen (${eintraege().length})` : `Offene Mängel der Firma aus dem Bautagebuch übernehmen (${eintraege().length})`}</button>
    </Show>
  );
}

/** Mängel, die in der Rüge selbst stehen (nummerierte Zeilen des Sachverhalts, wie bisher „Liste ergänzbar“) und noch nicht im
 *  Bautagebuch: auf Knopfdruck ins heutige Bautagebuch (der Bericht entsteht, wenn es ihn noch nicht gibt) – mit Firma und Frist der
 *  Rüge; die Rüge merkt sie sich wie übernommene. Ein Schritt. */
export function NeueMaengelInsBautagebuch(p: { z: Zeile }) {
  const w = () => p.z.werte;
  const neue = () => {
    if (!['ruege4', 'ruege13'].includes(String(w().art)) || !w().firma || !w().projekt) return [];
    const da = new Set(lebende('bericht_eintrag').filter((e) => e.werte.projekt === w().projekt && e.werte.art === 'mangel').map((e) => String(e.werte.text ?? '').trim().toLowerCase()));
    return String(w().text ?? '').split('\n').map((z) => /^\s*\d+[.)]\s+(.+?)\s*(?:\(festgestellt am [^)]*\))?\s*$/.exec(z)?.[1]?.trim() ?? '')
      .filter((t) => t && !da.has(t.toLowerCase())).filter((t, i, a) => a.indexOf(t) === i);
  };
  const eintragen = () => {
    const heute = new Date().toLocaleDateString('sv'), berichte = lebende('tagesbericht').filter((b) => b.werte.projekt === w().projekt);
    const befehle: Vorlage[] = [];
    let bericht = berichte.find((b) => b.werte.datum === heute)?.id;
    if (!bericht) { bericht = neueKennung(); befehle.push({ objekt: 'tagesbericht', art: 'anlegen', objektId: bericht, werte: { ...neuerBericht(berichte, ich().id), projekt: w().projekt ?? null } }); }
    const ids = neue().map((text) => { const id = neueKennung(); befehle.push({ objekt: 'bericht_eintrag', art: 'anlegen', objektId: id,
      werte: { projekt: w().projekt ?? null, bericht: bericht!, art: 'mangel', text, firma: w().firma ?? null, frist: w().frist ?? null } }); return id; });
    befehle.push({ objekt: 'postvorgang', art: 'aendern', objektId: p.z.id, werte: { maengel: [...String(w().maengel ?? '').split(',').filter(Boolean), ...ids].join(',') } });
    ausfuehrenMehrere(befehle, 'Mängel der Rüge ins Bautagebuch');
    hinweis(`${ids.length === 1 ? 'Ein Mangel steht' : `${ids.length} Mängel stehen`} jetzt im Bautagebuch vom ${datumText(heute)}.`);
  };
  return (
    <Show when={darf('bericht_eintrag', 'schreiben') && neue().length}>
      <button type="button" class="knopf klein" title={neue().join(' · ')} onClick={eintragen}>{neue().length === 1 ? 'Neuen Mangel' : `${neue().length} neue Mängel`} ins heutige Bautagebuch</button>
    </Show>
  );
}

/** Unter der Frist einer Mängelrüge (wie bisher „Frist in die Mängel eintragen“): die Frist bei den übernommenen Mängeln im Bautagebuch
 *  setzen – ein Schritt, nur wo sie noch anders ist. */
export function FristInDieMaengel(p: { z: Zeile }) {
  const anders = () => {
    const f = p.z.werte.frist; if (!f || !RUEGEN.includes(String(p.z.werte.art))) return [];
    return String(p.z.werte.maengel ?? '').split(',').map((id) => sicht.bericht_eintrag?.[id]).filter((e): e is Zeile => !!e && !e.geloescht && e.werte.frist !== f);
  };
  const eintragen = () => ausfuehrenMehrere(anders().map((e) => ({ objekt: 'bericht_eintrag', art: 'aendern' as const, objektId: e.id, werte: { frist: p.z.werte.frist ?? null } })), 'Frist in die Mängel eintragen');
  return (
    <Show when={darf('bericht_eintrag', 'schreiben') && anders().length}>
      <button type="button" class="knopf klein" onClick={eintragen}>Frist bei {anders().length === 1 ? 'dem Mangel' : `den ${anders().length} Mängeln`} im Bautagebuch eintragen</button>
    </Show>
  );
}

// „Neu …“ wie bisher: was angelegt werden soll, in Gruppen
const NEU: { gruppe: string; wahl: { k: string; zeichen: string; titel: string; text: string }[] }[] = [
  { gruppe: 'Nachrichten & Vorgänge', wahl: [
    { k: 'nachricht', zeichen: '✉', titel: 'Nachricht', text: 'An Firmen und Beteiligte – mit Signatur, landet im Verlauf' },
    { k: 'gespraech', zeichen: '📝', titel: 'Vorgang festhalten', text: 'Telefonat, Besprechung, Notiz – auf Wunsch als PDF an die Firma' },
    { k: 'datei', zeichen: '📎', titel: 'Datei versenden', text: 'Dateien aus der Ablage oder vom Gerät' },
    { k: 'erinnerung', zeichen: '⏰', titel: 'Erinnerung', text: 'An mich oder Kolleg:innen, an einem Tag – gebündelt per Mail' },
    { k: 'aufgabe', zeichen: '☑', titel: 'To-do', text: 'Für mich oder Kolleg:innen – steht unter „Alles offen“ und auf der Startseite' }] },
  { gruppe: 'Schreiben an Firmen (VOB/B)', wahl: [
    { k: 'ruege4', zeichen: '⚠', titel: 'Mängelrüge vor Abnahme', text: '§ 4 Abs. 7 – Mängel während der Ausführung beseitigen, ggf. mit Kündigungsandrohung' },
    { k: 'ruege13', zeichen: '🏁', titel: 'Mängelrüge nach Abnahme', text: '§ 13 Abs. 5 – Mängelansprüche in der Gewährleistung' },
    { k: 'terminruege', zeichen: '⏱', titel: 'Terminrüge', text: '§ 5 Abs. 3/4 – Aufforderung zur Abhilfe bei Rückstand oder fehlender Besetzung' }] },
  { gruppe: 'Vor Ort', wahl: [
    { k: 'abnahme', zeichen: '🏁', titel: 'Abnahme', text: 'Vor Ort: Mängel, Erklärung, drei Unterschriften' },
    { k: 'besprechung', zeichen: '👥', titel: 'Baubesprechung', text: 'Protokoll mit Punkten – übernimmt Ort, Zeit und Teilnehmer:innen der letzten' }] },
];
export const [neuWahlOffen, setNeuWahlOffen] = createSignal<string | null>(null);   // Projekt, für das „Neu …“ offen ist ('' = noch keins gewählt; null = zu)
const [erinnerungFuer, setErinnerungFuer] = createSignal<string | null>(null);   // Projekt der neuen Erinnerung

// Neue Erinnerung (wie bisher): woran, Notiz, Projekt, wann, an wen – je Person eine Nachricht „Erinnerung“ im Postausgang, fällig
// an dem Tag; die zentrale Versandstelle verschickt sie gebündelt zur eingestellten Uhrzeit. Rückgängig wie überall.
function NeueErinnerung(p: { projekt: string; onZu: () => void }) {
  const heute = heuteIso;
  const plus = (t: number) => new Date(Date.now() + t * 86400000).toLocaleDateString('sv');
  const [titel, setTitel] = createSignal(''), [notiz, setNotiz] = createSignal(''), [projekt, setProjekt] = createSignal<string | null>(p.projekt || null);
  const [wann, setWann] = createSignal<string>(plus(7)), [an, setAn] = createSignal<string>(ich().id);
  const ohneMail = () => an().split(',').filter(Boolean).filter((id) => !String(sicht.benutzer?.[id]?.werte.email ?? '').includes('@'));
  const ok = () => {
    const t = titel().trim(), ids = an().split(',').filter(Boolean).filter((id) => String(sicht.benutzer?.[id]?.werte.email ?? '').includes('@'));
    if (!t) { hinweis('Bitte eintragen, woran erinnert werden soll.', { art: 'fehler' }); return; }
    if (!ids.length) { hinweis('Bitte mindestens eine Person mit E-Mail-Adresse wählen (Verwaltung → Benutzer).', { art: 'fehler' }); return; }
    const pname = projekt() ? verweisname('projekt', projekt()!) : '', quelle = `erinnerung|${neueKennung()}`;
    ausfuehrenMehrere(ids.map((id) => ({ objekt: 'nachricht', art: 'anlegen' as const, objektId: neueKennung(), werte: { an: String(sicht.benutzer![id]!.werte.email), betreff: `Erinnerung: ${t}`,
      text: [notiz().trim(), pname ? `Projekt: ${pname}` : '', `Eingetragen von ${ich().name} am ${datumText(heute())}.`].filter(Boolean).join('\n\n'),
      art: 'erinnerung', stand: 'wartet', faellig: wann() || null, projekt: projekt(), quelle } })), 'Erinnerung anlegen');
    hinweis(`Erinnerung steht im Postausgang – fällig am ${datumText((wann() || heute()))}.`);
    p.onZu();
  };
  return (
    <Dialog titel="Neue Erinnerung" onAbbrechen={p.onZu} geaendert={() => !!titel() || !!notiz()} knoepfe={<>
      <button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button>
      <button type="button" class="knopf haupt" disabled={!darf('nachricht', 'schreiben')} onClick={ok}>OK</button></>}>
      <div class="formular">
        <FeldEingabe feld={{ name: 'titel', titel: 'Woran erinnern?', art: 'text' }} wert={titel()} sofort onWert={(w) => setTitel(String(w ?? ''))} />
        <FeldEingabe feld={{ name: 'notiz', titel: 'Notiz', art: 'langtext' }} wert={notiz()} sofort onWert={(w) => setNotiz(String(w ?? ''))} />
        <FeldEingabe feld={{ name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt' }} wert={projekt()} onWert={(w) => setProjekt(w ? String(w) : null)} />
        <FeldEingabe feld={{ name: 'wann', titel: 'Wann?', art: 'datum', datumVorschlaege: [{ titel: 'morgen', tage: 1 }, { titel: '+1 Woche', wochen: 1 }, { titel: '+2 Wochen', wochen: 2 }] }}
          wert={wann()} onWert={(w) => setWann(w ? String(w) : '')} />
        <FeldEingabe feld={{ name: 'an', titel: 'An wen (E-Mail)?', art: 'mehrfach', ziel: 'benutzer' }} zusammenhang={{ projekt: projekt() }}
          wert={an()} onWert={(w) => setAn(String(w ?? ''))} />
        <Show when={ohneMail().length}><p class="still-text klein-text">Ohne E-Mail-Adresse, bekommen nichts: {ohneMail().map((id) => String(sicht.benutzer?.[id]?.werte.name ?? '')).join(', ')} – Adresse unter Verwaltung → Benutzer.</p></Show>
        <p class="still-text klein-text">Verschickt wird am gewählten Tag gebündelt zur Uhrzeit der zentralen Versandstelle (Verwaltung → Mail & Versand).</p>
      </div>
    </Dialog>
  );
}
/** Das Fenster „Neue Erinnerung“ – steht neben „Neu …“ im Rahmen der App. */
export function ErinnerungFenster() {
  return <Show when={erinnerungFuer() !== null}><NeueErinnerung projekt={erinnerungFuer()!} onZu={() => setErinnerungFuer(null)} /></Show>;
}

/** Neuer Vorgang der Art (bei Rügen mit Frist in zwei Wochen und dem Satz der Art) – danach steht er in seiner Karte. */
export function vorgangAnlegen(projekt: string, k: string, mehr: Werte = {}): void {
  const id = neueKennung(), w: Werte = { ...vorgangVorgabe(), projekt, art: k, ...(RUEGEN.includes(k) ? { frist: inTagen(14), betreff: VORGANGSARTEN.find((a) => a.wert === k)!.titel.replace(/ \(.*\)$/, '') } : {}), ...(k === 'ruege4' ? { kuendigung: true } : {}), ...mehr };
  w.einleitung = satzDerArt(w) || null;
  ausfuehren({ objekt: 'postvorgang', art: 'anlegen', objektId: id, werte: w }, `${VORGANGSARTEN.find((a) => a.wert === k)?.titel ?? 'Vorgang'} anlegen`);
  springeZu('postvorgang', id, { projekt, modul: 'post', ansicht: 'vorgaenge' });
}

/** „Neu …“: Auswahl, was angelegt wird – ein Vorgang steht danach gleich in seiner Karte. */
export function NeuWahl() {
  // oben das Projekt (Wunsch 05.12.2026): ab Werk das aktuelle, hier noch wählbar
  const [wahl, setWahl] = createSignal('');
  createEffect(() => { const o = neuWahlOffen(); if (o !== null) setWahl(o); });
  const neu = (k: string) => {
    const projekt = wahl();
    if (k === 'aufgabe') { setNeuWahlOffen(null); neueTodoOeffnen(projekt || null); return; }   // dasselbe kleine Fenster wie ＋
    if (!projekt) { hinweis('Bitte oben ein Projekt wählen.', { art: 'fehler' }); return; }
    setNeuWahlOffen(null);
    if (k === 'abnahme') { springeZu('abnahme', abnahmeNeu(projekt), { projekt, modul: 'post', ansicht: 'abnahmen' }); return; }
    // die Seiten „Vorgänge“, „Abnahmen“ und „Besprechungen“ stehen nicht mehr im Menü (E1, 11.12.2026) – angelegt wird hier, gefunden im Verlauf
    if (k === 'besprechung') { const id = neueKennung(); ausfuehren({ objekt: 'baubesprechung', art: 'anlegen', objektId: id, werte: { projekt, ...besprechungVorgabe(lebende('baubesprechung'), { projekt }) } }, 'Baubesprechung anlegen');
      springeZu('baubesprechung', id, { projekt, modul: 'post', ansicht: 'besprechungen' }); return; }
    if (k === 'erinnerung') { setErinnerungFuer(projekt); return; }
    if (k === 'nachricht' || k === 'datei') {
      // An: die Beteiligten des Projekts und die beauftragten Firmen aus der Ausschreibung – dazu frei eingetippte Adressen
      const beauftragt = lebende('angebot').filter((x) => x.werte.beauftragt === true && sicht.lv?.[String(x.werte.lv)]?.werte.projekt === projekt).map((x) => String(x.werte.bieter ?? ''));
      const ids = [...new Set([...lebendeMit('projekt_kontakt', 'projekt', projekt).map((z) => String(z.werte.kontakt ?? '')), ...beauftragt].filter(Boolean))];
      mailSchreiben({ titel: k === 'datei' ? 'Datei versenden' : 'Nachricht', projekt, ids, vorab: [], betreff: '', anhaenge: [], dateien: k === 'datei' });
      return;
    }
    vorgangAnlegen(projekt, k);
  };
  return (
    <Show when={neuWahlOffen() !== null}>
      <Dialog titel="Neu anlegen" onAbbrechen={() => setNeuWahlOffen(null)} knoepfe={<button type="button" class="knopf" onClick={() => setNeuWahlOffen(null)}>Abbrechen</button>}>
        <div class="feld"><span class="feld-titel">Projekt</span><Auswahlliste titel="Projekt" platzhalter="Projekt wählen …" optionen={projektOptionen(false)} wert={wahl() || null} onWert={setWahl} /></div>
        {/* dieselben Kacheln wie überall (Baustein Feld, Auswahl als Kacheln) – je Gruppe eine Auswahl */}
        <For each={NEU}>{(g) => <FeldEingabe feld={{ name: g.gruppe, titel: g.gruppe, art: 'auswahl', kacheln: true, optionen: g.wahl.map((x) => ({ wert: x.k, titel: x.titel, zeichen: x.zeichen, beschreibung: x.text })) }}
          wert={null} onWert={(w) => { if (w) neu(String(w)); }} />}</For>
      </Dialog>
    </Show>
  );
}

// ---------- Verlauf (wie bisher): was mit wem hin und her ging – Vorgänge und gesendete Nachrichten eines Projekts in einer Liste ----------
// Gezeigt mit dem Baustein Tabelle (Spaltenwahl, Sortieren, Filterzeile); die Zeilen sind ein Blick auf zwei Objektarten, kein eigenes Objekt.
const VERLAUF: ObjektModell = { name: 'postverlauf', titel: 'Eintrag', titelMehrzahl: 'Verlauf', anzeigeFeld: 'betreff', rechte: { lesen: [], schreiben: [], loeschen: [] }, felder: [
  { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110 },
  { name: 'projektname', titel: 'Projekt', art: 'text', inListe: true, breite: 200 },
  { name: 'art', titel: 'Art', art: 'text', inListe: true, breite: 220 },
  { name: 'mit', titel: 'Mit wem', art: 'text', inListe: true, breite: 220 },
  { name: 'betreff', titel: 'Betreff', art: 'text', inListe: true, breite: 360 },
  { name: 'von', titel: 'Von', art: 'text', inListe: true, breite: 160 },
  { name: 'stand', titel: 'Stand', art: 'text', inListe: true, breite: 130 },
  { name: 'stichworte', titel: 'Stichwörter', art: 'text', inListe: true, breite: 180 },
] };
// Entwurf „Post & Vorgänge neu“ (entschieden 11.12.2026): der Verlauf ist die Chronik des Projekts – dazu, was online eingegangen ist (zentraler
// Eingang), und die Besprechungen; ab Werk dieses Projekt, umschaltbar auf alle (E4)
/** in einem Projekt: ohne die Spalte „Projekt“ */
const VERLAUF_EIN_PROJEKT: ObjektModell = { ...VERLAUF, felder: VERLAUF.felder.filter((f) => f.name !== 'projektname') };
export const VERLAUF_ARTEN = [{ k: 'alle', titel: 'Alles' }, { k: 'mail', titel: 'Mails' }, { k: 'eingegangen', titel: 'Online eingegangen' }, { k: 'vorgang', titel: 'Vorgänge' }, { k: 'ruege', titel: 'Rügen' }, { k: 'entwurf', titel: 'Entwürfe' }, { k: 'abnahme', titel: 'Abnahmen' }, { k: 'besprechung', titel: 'Besprechungen' }, { k: 'nachricht', titel: 'Nachrichten' }, { k: 'pdf', titel: 'PDFs' }] as const;

/** Schreiben an die Firma (Arten mit Satz, z. B. Rügen, Anordnung, Bedenken): ein Entwurf, bis es per Mail rausging oder als PDF gemacht
 *  wurde (wie bisher „Briefe“ – gespeicherte, noch nicht versendete Schreiben). Notizen sind keine Schreiben. */
export function istSchreiben(v: Zeile): boolean { return !!VORGANGSARTEN.find((a) => a.wert === v.werte.art)?.satz; }
export function verschickt(v: Zeile): string {
  const mail = lebende('nachricht').filter((n) => n.werte.quelle === `postvorgang|${v.id}` && n.werte.stand !== 'verworfen');
  const raus = mail.find((n) => n.werte.stand === 'verschickt');
  return raus ? `verschickt ${datumText(String(raus.werte.verschickt_am ?? ''))}`.trim() : mail.length ? 'im Postausgang' : v.werte.pdf ? 'als PDF' : '';
}
/** Schriftverkehr eines Vorgangs (Wunsch 05.12.2026): die Mails dazu (mit und ohne PDF) mit Stand und Anhängen – Klick öffnet die
 *  Nachricht im Fenster; dazu die abgelegten PDFs des Vorgangs zum Öffnen. Aus denselben Einträgen wie der Verlauf. */
export function VorgangSchriftverkehr(p: { z: Zeile }): JSX.Element {
  const mails = () => lebende('nachricht').filter((n) => n.werte.quelle === `postvorgang|${p.z.id}` && n.werte.stand !== 'verworfen')
    .sort((a, b) => String(b.werte.verschickt_am || b.werte.faellig || '').localeCompare(String(a.werte.verschickt_am || a.werte.faellig || '')));
  const pdfs = () => lebende('dokument').filter((d) => d.werte.bezug_objekt === 'postvorgang' && d.werte.bezug === p.z.id);
  // eingegangene Mails, die jemand diesem Vorgang zugeordnet hat (Posteingang, je Person – jede:r sieht die eigenen)
  const eingegangen = () => [...lebendeMit('eingang', 'vorgang', p.z.id)].sort((a, b) => String(b.werte.zeit ?? '').localeCompare(String(a.werte.zeit ?? '')));
  const stand = (n: Zeile) => modell('nachricht').felder.find((f) => f.name === 'stand')?.optionen?.find((o) => o.wert === n.werte.stand)?.titel ?? String(n.werte.stand ?? '');
  return (
    <Show when={mails().length || pdfs().length || eingegangen().length}>
      <fieldset class="vg-schrift"><legend>Schriftverkehr</legend>
        <For each={eingegangen()}>{(m) => (
          <div class="vg-mail"><button type="button" class="verweis-knopf" title="Die Mail öffnen" onClick={() => mailOeffnen(m)}>📨 {String(m.werte.betreff ?? '(ohne Betreff)')}</button>
            <small class="still-text"> von {String(m.werte.von_name || m.werte.von || '')} · eingegangen {datumText(String(m.werte.zeit ?? '').slice(0, 10))}</small></div>)}</For>
        <For each={mails()}>{(n) => (
          <div class="vg-mail">
            <button type="button" class="verweis-knopf" title="Die Mail im Fenster öffnen" onClick={() => karteOeffnen({ objekt: 'nachricht', id: n.id, titel: `Mail · ${String(n.werte.betreff ?? '')}`.slice(0, 120) })}>
              ✉ {String(n.werte.betreff ?? '(ohne Betreff)')}</button>
            <small class="still-text"> an {String(n.werte.an ?? '')} · {stand(n)}{n.werte.verschickt_am ? ` ${datumText(String(n.werte.verschickt_am).slice(0, 10))}` : ''}</small>
            <NachrichtAnhaenge nachricht={n} kurz />
          </div>)}</For>
        <For each={pdfs()}>{(d) => <div class="vg-mail"><a href={`/api/dokument/original/${d.id}`} target="_blank" rel="noopener">📄 {String(d.werte.name ?? 'PDF')}</a> <small class="still-text">im Projektordner</small></div>}</For>
        <Show when={istSchreiben(p.z) && verschickt(p.z) && darf('postvorgang', 'schreiben')}>
          <div><button type="button" class="knopf klein" title="Dasselbe Schreiben als neuer Entwurf – das verschickte bleibt, wie es ist" onClick={() => erneutBearbeiten(p.z)}>✎ Erneut bearbeiten …</button></div>
        </Show>
      </fieldset>
    </Show>
  );
}
/** Ein verschicktes Schreiben (z. B. eine Rüge) erneut bearbeiten (wie bisher): derselbe Brief als neuer Entwurf mit heutigem Datum. */
function erneutBearbeiten(z: Zeile): void {
  const id = neueKennung();
  ausfuehren({ objekt: 'postvorgang', art: 'anlegen', objektId: id, werte: { ...vorgangVorgabe(), ...kopieWerte(modell('postvorgang'), z.werte) } }, `${String(z.werte.betreff ?? 'Schreiben')} erneut bearbeiten`);
  springeZu('postvorgang', id, { projekt: String(z.werte.projekt ?? '') || null });
}
function standVorgang(v: Zeile): string {
  if (v.werte.erledigt) return 'erledigt';
  const raus = istSchreiben(v) ? verschickt(v) || 'Entwurf' : '';
  return [raus, v.werte.frist ? `Frist ${datumText(String(v.werte.frist))}` : ''].filter(Boolean).join(' · ');
}

/** Eine Zeile des Verlaufs: woher sie kommt (quelle), ob Rüge, ob von mir. */
export type VerlaufZeile = Zeile & { projekt: unknown; quelle: 'postvorgang' | 'nachricht' | 'abnahme' | 'dokument' | 'online' | 'baubesprechung' | 'eingang'; ruege: boolean; meins: boolean };
const artTitel = (a: unknown) => VORGANGSARTEN.find((x) => x.wert === a)?.titel ?? String(a ?? '');
/** Alles, was mit den Projekten hin und her ging (im: welche Projekte) – für den Verlauf und die Zahlen in der Gliederung unter „Mails“. */
export function verlaufZeilen(im: (pr: unknown) => boolean, online: OnlineEingang[]): VerlaufZeile[] {
  return [
    ...online.map((x) => ({ id: `online:${x.id}`, geloescht: false, projekt: x.projekt, quelle: 'online' as const, ruege: false, meins: false,
      werte: { datum: x.zeit.slice(0, 10), art: `Eingegangen: ${x.wort}`, mit: x.von, betreff: [x.titel, x.text].filter(Boolean).join(' – '), von: '', stand: x.gesehen ? 'gesehen' : 'neu' } }) as never),
    ...lebende('baubesprechung').filter((b) => im(b.werte.projekt)).map((b) => ({ ...b, projekt: b.werte.projekt, quelle: 'baubesprechung' as const, ruege: false, meins: false,
      werte: { datum: (b.werte.datum as string | null) ?? null, art: 'Besprechung', mit: String(b.werte.ort ?? ''), betreff: [b.werte.nummer ? `Nr. ${String(b.werte.nummer)}` : '', String(b.werte.thema ?? '')].filter(Boolean).join(' · '), von: '', stand: '' } })),
    ...lebende('postvorgang').filter((v) => im(v.werte.projekt)).map((v) => ({ ...v, projekt: v.werte.projekt, quelle: 'postvorgang' as const, ruege: RUEGEN.includes(String(v.werte.art)), meins: v.werte.von === ich().id,
      werte: { datum: v.werte.datum ?? null, art: artTitel(v.werte.art), mit: [v.werte.firma && verweisname('kontakt', String(v.werte.firma)), v.werte.person].filter(Boolean).join(' · '), betreff: v.werte.betreff ?? '',
        von: v.werte.von ? verweisname('benutzer', String(v.werte.von)) : '', stand: standVorgang(v) } })),
    ...lebende('nachricht').filter((n) => im(n.werte.projekt)).map((n) => ({ ...n, projekt: n.werte.projekt, quelle: 'nachricht' as const, ruege: false, meins: false,
      werte: { datum: String(n.werte.verschickt_am || n.werte.faellig || '').slice(0, 10) || null, art: 'Nachricht', mit: n.werte.kontakt ? verweisname('kontakt', String(n.werte.kontakt)) : String(n.werte.an ?? ''),
        betreff: n.werte.betreff ?? '', von: '', stand: modell('nachricht').felder.find((f) => f.name === 'stand')?.optionen?.find((o) => o.wert === n.werte.stand)?.titel ?? '' } })),
    // die Mails des Projekts (Wunsch 15.12.2026): mit Absender, Stichwörtern und ob erledigt
    ...lebende('eingang').filter((m) => m.werte.projekt && im(m.werte.projekt)).map((m) => ({ ...m, projekt: m.werte.projekt, quelle: 'eingang' as const, ruege: false, meins: false,
      werte: { datum: String(m.werte.zeit ?? '').slice(0, 10) || null, art: 'Mail', mit: String(m.werte.von_name || m.werte.von || ''), betreff: String(m.werte.betreff ?? ''),
        von: '', stand: m.werte.erledigt === true ? 'erledigt' : m.werte.gelesen === true ? 'gelesen' : 'neu', stichworte: String(m.werte.stichworte ?? '') } })),
    // Abnahmen vor Ort (wie bisher im Verlauf): mit Firma, Arbeiten und Stand
    ...lebende('abnahme').filter((x) => im(x.werte.projekt)).map((x) => ({ ...x, projekt: x.werte.projekt, quelle: 'abnahme' as const, ruege: false, meins: false,
      werte: { datum: (x.werte.abnahme_am as string | null) ?? null, art: x.werte.nachtrag_zu ? 'Abnahme (Nachtrag)' : 'Abnahme', mit: x.werte.firma ? verweisname('kontakt', String(x.werte.firma)) : '',
        betreff: x.werte.arbeiten ?? '', von: '', stand: x.werte.abgeschlossen ? 'abgeschlossen' : x.werte.inhalt_fest ? 'unterschrieben' : 'offen' } })),
    // erzeugte und abgelegte PDFs (Wunsch 04.12.2026): Tagesbericht, Vertrag, Rechnung, Rügen … – mit dem Eintrag verknüpft, hier mit Datum
    ...lebende('dokument').filter((d) => im(d.werte.projekt) && d.werte.bezug_objekt && d.werte.ort === 'ablage' && /\.pdf$/i.test(String(d.werte.name ?? ''))).map((d) => ({ ...d, projekt: d.werte.projekt, quelle: 'dokument' as const, ruege: false, meins: false,
      werte: { datum: (d.werte.eingang as string | null) ?? null, art: String(d.werte.art ?? 'PDF'), mit: '', betreff: String(d.werte.name ?? ''), von: '', stand: 'im Projektordner' } })),
  ] as VerlaufZeile[];
}
/** Gehört die Zeile zu dieser Art (Chips im Verlauf, Einträge unter „Mails“)? */
export const verlaufPasst = (z: VerlaufZeile, k: VerlaufArt) =>
    k === 'alle' || (k === 'mail' ? z.quelle === 'eingang' : k === 'eingegangen' ? z.quelle === 'online' : k === 'besprechung' ? z.quelle === 'baubesprechung' : k === 'nachricht' ? z.quelle === 'nachricht' : k === 'pdf' ? z.quelle === 'dokument' : k === 'ruege' ? z.ruege : k === 'abnahme' ? z.quelle === 'abnahme'
      : k === 'entwurf' ? z.quelle === 'postvorgang' && String(z.werte.stand).startsWith('Entwurf') : z.quelle === 'postvorgang');

// E4: ab Werk dieses Projekt, umschaltbar auf alle Projekte (gemerkt wie in „Alles offen“) – gilt auch für die Zahlen unter „Mails“
export const [alleProjekte, setAlleProjekte] = createSignal(holen('post.verlauf.alle', false));
export type VerlaufArt = (typeof VERLAUF_ARTEN)[number]['k'];
/** festArt: nur diese Art, ohne die Chips – unter „Mails“ in der Gliederung je Art (Wunsch 15.12.2026) */
/** Was online eingegangen ist, wie es der Verlauf gerade zeigt – für die Karte rechts (ansichten: VerlaufKarte). */
export const [onlineImVerlauf, setOnlineImVerlauf] = createSignal<OnlineEingang[]>([]);
/** Online Eingegangenes in der AVA öffnen (und als gesehen vermerken). */
export function onlineOeffnen(e: OnlineEingang): void {
  void ruf('/api/online/gesehen', { ids: [e.id] }).catch(fehlerMelden);
  if (e.lv) springeZu('lv', e.lv, { projekt: e.projekt, modul: 'ava', ansicht: e.ansicht }); else appOeffnen('ava', e.ansicht ?? '');
}

/** mailZeigen: eine eingegangene Mail im eigenen Fenster (Doppelklick) – das Fenster gehört zu den Mails (mails.tsx). */
export function PostVerlauf(p: Mitte & { festArt?: VerlaufArt; mailZeigen?: (z: Zeile) => void }): JSX.Element {
  const [artWahl, setArt] = createSignal<VerlaufArt>('alle'), art = () => p.festArt ?? artWahl(), [nurMeine, setNurMeine] = createSignal(false), [such, setSuch] = createSignal('');
  const [sortierung, setSortierung] = createSignal<Sortierung>({ feld: 'datum', ab: true });
  let steuer: TabellenSteuer | undefined;
  const projekt = () => String(p.fest().projekt ?? '');
  // ohne gewähltes Projekt (unter „Mails“ geht das): alle
  const im = (pr: unknown) => alleProjekte() || !projekt() || pr === projekt(), pn = (pr: unknown) => (alleProjekte() && pr ? verweisname('projekt', String(pr)) : '');
  // was online eingegangen ist (zentraler Eingang): Angebot, Rechnung, Nachtrag, Bieterfrage, Unterlagen …
  const [online] = vomServer(() => (alleProjekte() ? '' : projekt()), (pr) => ruf<{ eingaenge: OnlineEingang[] }>(`/api/online/eingang${pr ? `?projekt=${encodeURIComponent(pr)}` : ''}`).then((r) => r.eingaenge), [] as OnlineEingang[]);
  createEffect(() => setOnlineImVerlauf(online() ?? []));
  const roh = createMemo(() => verlaufZeilen(im, online() ?? []));
  const zeilen = createMemo((): (Zeile & { projekt: unknown; quelle: 'postvorgang' | 'nachricht' | 'abnahme' | 'dokument' | 'online' | 'baubesprechung' | 'eingang'; ruege: boolean; meins: boolean })[] => roh().map((z) => ({ ...z, werte: { ...z.werte, projektname: pn(z.projekt) } })));
  const passt = verlaufPasst;
  const gezeigt = () => { const q = such().trim().toLowerCase(); return zeilen().filter((z) => passt(z, art())
    && (!nurMeine() || z.meins) && (!q || Object.values(z.werte).join(' ').toLowerCase().includes(q))); };
  // ein Klick zeigt rechts die Karte des Eintrags – was er auch ist (Wunsch 15.12.2026); ein Doppelklick öffnet ihn groß: im Fenster,
  // als Datei zum Ansehen oder (online Eingegangenes, Besprechung) dort, wo er bearbeitet wird. Verbundene Dateien: Reiter „Dokumente“ der Karte.
  const gross = (z: Zeile) => { const v = zeilen().find((x) => x.id === z.id); if (!v) return;
    if (v.quelle === 'online') { const e = (online() ?? []).find((x) => `online:${x.id}` === v.id); if (e) onlineOeffnen(e); }
    else if (v.quelle === 'eingang') p.mailZeigen?.(v);
    else if (v.quelle === 'dokument') { const url = `/api/dokument/original/${v.id}`; const n = String(v.werte.betreff || 'Dokument'); dateiZeigen([{ name: n, url, laden: url }], n); }
    else alsFensterOeffnen(modell(v.quelle), v.id); };
  // Export wie bisher als CSV (für Excel: Semikolon, mit BOM)
  const exportieren = () => { const z = steuer?.alsZeilen() ?? []; herunterladen('﻿' + z.map((r) => r.map((w) => `"${String(w instanceof Date ? w.toLocaleDateString('de-DE') : w ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n'),
    `Verlauf ${verweisname('projekt', projekt())}.csv`, 'text/csv;charset=utf-8'); };
  // „Neu …“ kommt von der Objektart (ansichten: postvorgang) – hier nicht noch einmal (Fehler 15.12.2026: zwei Knöpfe „Neu …“)
  // Import neben Export (Wunsch 18.12.2026): To-do-Listen aus Word, Excel oder Text – Überschrift bzw. Spalte „Projekt“ ordnet das Projekt zu
  p.setKnoepfe([{ titel: 'Import To-dos …', zeichen: 'import', gruppe: 'Datei', tun: () => todosEinlesen(alleProjekte() ? null : projekt() || null) },
    { titel: 'Export CSV', zeichen: 'export', gruppe: 'Datei', tun: exportieren }]);
  return (
    <div class="post-verlauf">
      <div class="nv-kopf">
        <div class="auswahl segment klein ao-umfang" role="radiogroup" aria-label="Welche Projekte">
          <button type="button" role="radio" aria-checked={!alleProjekte()} classList={{ aktiv: !alleProjekte() }} onClick={() => { setAlleProjekte(false); merken('post.verlauf.alle', false); }}>{String(sicht.projekt?.[projekt()]?.werte.nummer || verweisname('projekt', projekt()))}</button>
          <button type="button" role="radio" aria-checked={alleProjekte()} classList={{ aktiv: alleProjekte() }} onClick={() => { setAlleProjekte(true); merken('post.verlauf.alle', true); }}>Alle Projekte</button></div>
        <Show when={!p.festArt}><div class="auswahl klein" role="radiogroup" aria-label="Was zeigen">
          <For each={VERLAUF_ARTEN}>{(a) => <button type="button" role="radio" aria-checked={art() === a.k} classList={{ aktiv: art() === a.k }} onClick={() => setArt(a.k)}>
            {a.titel} {zeilen().filter((z) => passt(z, a.k)).length}</button>}</For></div></Show>
        <label class="vr-nur"><input type="checkbox" checked={nurMeine()} onChange={(e) => setNurMeine(e.currentTarget.checked)} /> nur meine</label>
        <input type="search" class="nv-such" placeholder="Firma, Betreff, Art …" aria-label="Im Verlauf suchen" value={such()} onInput={(e) => setSuch(e.currentTarget.value)} />
      </div>
      <Tabelle modell={alleProjekte() ? VERLAUF : VERLAUF_EIN_PROJEKT} zeilen={gezeigt()} gewaehlt={p.gewaehlt()} onWahl={p.onWahl} onDoppelklick={gross} sort={sortierung} onSort={setSortierung} steuer={(s) => (steuer = s)}
        leer={zeilen().length ? 'Nichts in dieser Auswahl.' : 'Mit diesem Projekt ging noch nichts hin und her – „Neu …“ legt etwas an.'} />
    </div>
  );
}

// ---------- Rüge aus dem Suchfeld (wie bisher): Vorschläge unter „Erledigen“ in der Suche über alles; legt die Rüge als Entwurf an ----------
const RUEGE_TITEL: Record<string, string> = { ruege4: 'Mängelrüge', ruege13: 'Mängelrüge nach Abnahme', terminruege: 'Terminrüge' };
export function ruegeAusSuche(text: string): Befehl[] {
  if (!darf('postvorgang', 'schreiben') || !erkennen(text).art) return [];
  const projekte = Object.fromEntries(lebende('projekt').map((x) => [x.id, String(x.werte.name ?? '')]));
  return ruegeVorschlaege(text, { kontakte: lebende('kontakt'), eintraege: lebende('bericht_eintrag'), abnahmen: lebende('abnahme'), vorgaenge: lebende('postvorgang'),
    nachrichten: lebende('nachricht'), projekte, aktuell: projektId() ?? null }).map((v) => ({
    titel: `${RUEGE_TITEL[v.art]} an ${v.firmaName}${v.maengel[0] ? ` – „${v.maengel[0].slice(0, 60)}“` : v.stichwort ? ` – „${v.stichwort}“` : ''}`,
    unter: [v.projektName, v.art === 'ruege13' ? '§ 13 Abs. 5 VOB/B' : v.art === 'ruege4' ? '§ 4 Abs. 7 VOB/B' : '§ 5 Abs. 3/4 VOB/B',
      v.art === 'terminruege' ? '' : v.maengel.length ? `${v.maengel.length} passende${v.maengel.length > 1 ? '' : 'r'} Mangel` : v.quelle ? `noch kein Mangel erfasst – aus dem Schriftverkehr` : v.stichwort ? 'kein passender Mangel – wird neue Zeile' : `${v.offen} offene Mängel`,
      ...v.hinweise].filter(Boolean).join(' · '),
    tun: () => vorgangAnlegen(v.projekt, v.art, { firma: v.firma, text: ruegeText(v) || null, ...(v.maengelIds.length ? { maengel: v.maengelIds.join(',') } : {}), ...(v.bezug ? { bezug_auf: v.bezug.id } : {}) }),
  }));
}

/** To-dos einlesen (Baustein „Tabelle einlesen“ mit Listen): Gruppe/Projekt · Was ist zu tun? · Notiz · Fällig · Erledigt · wichtig.
 *  Für mich angelegt; Durchgestrichenes (erledigt) ist ab Werk abgewählt. vorgabe: das Projekt, wenn die Zeile keins nennt. */
export function todosEinlesen(vorgabe: string | null): void {
  const m = modell('aufgabe'), projekte = (): ProjektKurz[] => lebende('projekt').map((x) => ({ id: x.id, nummer: String(x.werte.nummer ?? ''), name: String(x.werte.name ?? '') }));
  const gruppeFeld: Feld = { name: 'projekt_text', titel: 'Projekt', kurz: 'Gruppe', art: 'text' };
  const felder = [gruppeFeld, ...['titel', 'notiz', 'faellig', 'erledigt', 'prio'].map((n) => m.felder.find((f) => f.name === n)!)];
  const NAMEN: Record<string, string> = { eintrag: 'titel', todo: 'titel', aufgabe: 'titel', wasistzutun: 'titel', bemerkung: 'notiz', fallig: 'faellig', frist: 'faellig', datum: 'faellig', wichtig: 'prio' };
  tabelleEinlesen({ modell: m, felder, fest: { von: ich().id, personen: ich().id }, vorschau: ['projekt', 'titel', 'notiz', 'faellig', 'erledigt'], titel: 'To-dos', listen: true,
    vorschlagen: (kopf) => zuordnungVorschlagen(kopf, felder).map((n, i) => n || NAMEN[nurZeichen(kopf[i] ?? '')] || ''),
    gruppe: (t) => !!projektZuText(t, projekte()),
    nachbereiten: (w) => (String(w.titel ?? '').trim() ? todoAusZeile(w, projekte(), vorgabe) : null),
    abgewaehlt: (w) => w.erledigt === true,
    braucht: { felder: ['titel'], text: 'Bitte die Spalte mit dem To-do („Was ist zu tun?“) zuordnen.' },
    hinweis: 'Überschriften mit Projektnummer (z. B. „A480 …“) ordnen das Projekt zu; andere Absätze außerhalb der Aufzählung werden zur Notiz der To-do davor. Durchgestrichenes ist erledigt und ab Werk abgewählt.' });
}
