// Post & Vorgänge in der Oberfläche: was ein Vorgang ab Werk mitbringt (Datum, wer, Satz der Art), der Satz im Schreiben an die Firma,
// „Neu …“ wie bisher (Vorgang festhalten, Nachricht, Schreiben nach VOB/B) und die Mängel bzw. Ausfälle der Firma aus dem Bautagebuch.
import { For, Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { KUENDIGUNG, RUEGEN, VORGANGSARTEN } from '../module/post/beipackzettel';
import { ausfuehren, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { mailSchreiben } from './versand';
import { springeZu } from './sprung';

const datumDe = (iso: unknown) => { const t = String(iso ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(t) ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '[Datum]'; };

/** Der Satz der Art im Schreiben an die Firma – mit Anrede, Projekt und Frist eingesetzt (der Ausdruck setzt in einem Wert nichts mehr ein);
 *  leer bei Notizen. */
export function satzDerArt(w: Werte): string {
  const satz = VORGANGSARTEN.find((a) => a.wert === w.art)?.satz ?? '';
  if (!satz) return '';
  const projekt = w.projekt ? verweisname('projekt', String(w.projekt)) : '';
  const text = satz.replace(/\{projekt\}/g, projekt).replace(/\{frist\}/g, datumDe(w.frist)) + (w.art === 'ruege4' ? (w.kuendigung === true ? KUENDIGUNG.ja : KUENDIGUNG.nein) : '');
  return `Sehr geehrte Damen und Herren,\n\n${text}`;
}

const inTagen = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
/** Neuer Vorgang: heute, von mir, als Gesprächsnotiz. */
export const vorgangVorgabe = (): Werte => ({ art: 'gespraech', datum: new Date().toLocaleDateString('sv'), uhrzeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), von: ich().id });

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
    ausfuehren({ objekt: 'postvorgang', art: 'aendern', objektId: p.z.id, werte: { text: [alt, eintraege().map(zeile).join('\n')].filter(Boolean).join('\n\n') } }, 'Aus dem Bautagebuch übernehmen');
  };
  return (
    <Show when={darf('postvorgang', 'schreiben') && eintraege().length}>
      <button type="button" class="knopf klein" onClick={uebernehmen}>
        {w().art === 'terminruege' ? `Ausfälle der Firma aus dem Bautagebuch übernehmen (${eintraege().length})` : `Offene Mängel der Firma aus dem Bautagebuch übernehmen (${eintraege().length})`}</button>
    </Show>
  );
}

// „Neu …“ wie bisher: was angelegt werden soll, in Gruppen
const NEU: { gruppe: string; wahl: { k: string; zeichen: string; titel: string; text: string }[] }[] = [
  { gruppe: 'Nachrichten & Vorgänge', wahl: [
    { k: 'nachricht', zeichen: '✉', titel: 'Nachricht', text: 'An Firmen und Beteiligte – mit Signatur, landet im Verlauf' },
    { k: 'gespraech', zeichen: '📝', titel: 'Vorgang festhalten', text: 'Telefonat, Besprechung, Notiz – auf Wunsch als PDF an die Firma' }] },
  { gruppe: 'Schreiben an Firmen (VOB/B)', wahl: [
    { k: 'ruege4', zeichen: '⚠', titel: 'Mängelrüge vor Abnahme', text: '§ 4 Abs. 7 – Mängel während der Ausführung beseitigen, ggf. mit Kündigungsandrohung' },
    { k: 'ruege13', zeichen: '🏁', titel: 'Mängelrüge nach Abnahme', text: '§ 13 Abs. 5 – Mängelansprüche in der Gewährleistung' },
    { k: 'terminruege', zeichen: '⏱', titel: 'Terminrüge', text: '§ 5 Abs. 3/4 – Aufforderung zur Abhilfe bei Rückstand oder fehlender Besetzung' }] },
];
export const [neuWahlOffen, setNeuWahlOffen] = createSignal<string | null>(null);   // Projekt, für das „Neu …“ offen ist

/** „Neu …“: Auswahl, was angelegt wird – ein Vorgang steht danach gleich in seiner Karte. */
export function NeuWahl() {
  const neu = (k: string) => {
    const projekt = neuWahlOffen()!; setNeuWahlOffen(null);
    if (k === 'nachricht') {
      const ids = [...new Set(lebende('projekt_kontakt').filter((z) => z.werte.projekt === projekt).map((z) => String(z.werte.kontakt ?? '')).filter(Boolean))];
      mailSchreiben({ titel: 'Nachricht', projekt, ids, vorab: [], betreff: '', anhaenge: [] });
      return;
    }
    const id = neueKennung(), w: Werte = { ...vorgangVorgabe(), projekt, art: k, ...(RUEGEN.includes(k) ? { frist: inTagen(14), betreff: VORGANGSARTEN.find((a) => a.wert === k)!.titel.replace(/ \(.*\)$/, '') } : {}), ...(k === 'ruege4' ? { kuendigung: true } : {}) };
    w.einleitung = satzDerArt(w) || null;
    ausfuehren({ objekt: 'postvorgang', art: 'anlegen', objektId: id, werte: w }, `${VORGANGSARTEN.find((a) => a.wert === k)?.titel ?? 'Vorgang'} anlegen`);
    springeZu('postvorgang', id, { projekt, modul: 'post', ansicht: 'vorgaenge' });
  };
  return (
    <Show when={neuWahlOffen()}>
      <Dialog titel="Neu anlegen" onAbbrechen={() => setNeuWahlOffen(null)} knoepfe={<button type="button" class="knopf" onClick={() => setNeuWahlOffen(null)}>Abbrechen</button>}>
        {/* dieselben Kacheln wie überall (Baustein Feld, Auswahl als Kacheln) – je Gruppe eine Auswahl */}
        <For each={NEU}>{(g) => <FeldEingabe feld={{ name: g.gruppe, titel: g.gruppe, art: 'auswahl', kacheln: true, optionen: g.wahl.map((x) => ({ wert: x.k, titel: x.titel, zeichen: x.zeichen, beschreibung: x.text })) }}
          wert={null} onWert={(w) => { if (w) neu(String(w)); }} />}</For>
      </Dialog>
    </Show>
  );
}
