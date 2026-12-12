// Vergabe aufheben wie im bisherigen Bauportal (dort ava-kern.js vergabeAufheben/auftragLoeschen; hier nachgezogen 11.12.2026 – vorher
// sperrten Rechnungen und Nachträge das Aufheben, und ein Nachtrag ohne Zeile führte in eine Sackgasse): Aufgehoben wird nur die
// Beauftragung. Ohne Rechnungen und Nachträge steht das LV einfach wieder in der Ausschreibung. Mit Nachträgen oder Rechnungen bleiben
// Auftrag, Nachträge und Rechnungen erhalten, ruhen aber (Feld auftrag_ruht am LV = das Angebot): sie zählen nicht mehr in Kostenkontrolle,
// Prognose und To-dos, die Nachtragspositionen stehen nicht in der Ausschreibung. „Wieder beauftragen“ holt alles zurück. Mit Rechnungen
// will das Fenster den Namen der Firma.
import { Show, createSignal, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { Dialog } from './baukasten/dialog';
import { ausfuehrenMehrere, lebende, rueckgaengig, sicht } from './unterbau/abgleich';
import { darf, ich } from './unterbau/api';
import { jsonAus } from '../kern/werttext';
import { hinweis } from './unterbau/meldungen';

const name = (id: unknown) => String(sicht.kontakt?.[String(id ?? '')]?.werte.name ?? '') || 'die Firma';
const beauftragt = (lv: string) => lebende('angebot').find((x) => x.werte.lv === lv && x.werte.beauftragt === true);
/** Das Angebot, dessen Auftrag ruht (Vergabe aufgehoben, Nachträge/Rechnungen sind geblieben) – sonst nichts. */
export const ruhenderAuftrag = (lv: Zeile | undefined): Zeile | undefined => {
  const a = lv?.werte.auftrag_ruht ? sicht.angebot?.[String(lv.werte.auftrag_ruht)] : undefined;
  return a && !a.geloescht ? a : undefined;
};
/** Was am Auftrag hängt: Rechnungen, Nachträge mit Zeilen im LV oder Betrag – und leere Nachträge (die gehen einfach mit weg). */
function haengtDaran(lv: string) {
  const mitZeile = new Set(lebende('lv_position').filter((q) => q.werte.lv === lv && q.werte.nachtrag).map((q) => String(q.werte.nachtrag)));
  const alle = lebende('nachtrag').filter((x) => x.werte.lv === lv), leer = alle.filter((x) => !mitZeile.has(x.id) && !Number(x.werte.betrag ?? 0));
  return { rechnungen: lebende('rechnung').filter((r) => r.werte.lv === lv).length, nachtraege: alle.length - leer.length, leer };
}
const befehle = (lv: Zeile, a: Zeile, ruht: boolean, leer: Zeile[]): Vorlage[] => [
  ...leer.map((x) => ({ objekt: 'nachtrag', art: 'loeschen' as const, objektId: x.id })),
  // ruht der Auftrag, bleibt sein Datum stehen – „Wieder beauftragen“ stellt ihn her, wie er war
  { objekt: 'angebot', art: 'aendern', objektId: a.id, werte: ruht ? { beauftragt: false } : { beauftragt: false, auftragsdatum: null } },
  { objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'versendet', ...(ruht ? { auftrag_ruht: a.id } : {}) } }];

const [offen, setOffen] = createSignal<string | null>(null);
/** Vergabe aufheben (Preisspiegel, Besprechung & Vergabe, Aufträge). */
export function vergabeAufheben(lv: Zeile): void {
  const a = beauftragt(lv.id); if (!a) return;
  const h = haengtDaran(lv.id);
  if (h.rechnungen || h.nachtraege) { setOffen(lv.id); return; }
  ausfuehrenMehrere(befehle(lv, a, false, h.leer), `Vergabe an ${name(a.werte.bieter)} aufheben`);
  hinweis(`Die Beauftragung von ${name(a.werte.bieter)} ist aufgehoben – das LV steht wieder in der Ausschreibung, die Angebote sind wieder änderbar.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}
/** Den ruhenden Auftrag wieder herstellen: Auftrag, Nachträge und Rechnungen zählen wieder. */
export function wiederBeauftragen(lv: Zeile): void {
  const a = ruhenderAuftrag(lv); if (!a) return;
  ausfuehrenMehrere([{ objekt: 'angebot', art: 'aendern', objektId: a.id, werte: { beauftragt: true } }, { objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'vergeben', auftrag_ruht: null } }], `Wieder beauftragen: ${name(a.werte.bieter)}`);
  hinweis(`${name(a.werte.bieter)} ist wieder beauftragt – Nachträge und Rechnungen zählen wieder.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}
/** Der Hinweis über Aufträge, Aufmaßprüfung und Rechnungen, solange der Auftrag ruht – mit „Wieder beauftragen“. */
export function RuhtHinweis(p: { lv: Zeile | undefined }): JSX.Element {
  return <Show when={ruhenderAuftrag(p.lv)}>{(a) => { const h = () => haengtDaran(p.lv!.id);
    const was = () => [h().nachtraege ? `${h().nachtraege} ${h().nachtraege === 1 ? 'Nachtrag' : 'Nachträge'}` : '', h().rechnungen ? `${h().rechnungen} ${h().rechnungen === 1 ? 'Rechnung' : 'Rechnungen'}` : ''].filter(Boolean).join(' und ');
    return <p class="hinweis-kasten lvt-hinweis-oben ruht-hinweis">Die Beauftragung von <b>{name(a().werte.bieter)}</b> ist aufgehoben. {was() || 'Der Auftrag'} {h().nachtraege + h().rechnungen === 1 ? 'ruht' : 'ruhen'} – sie zählen nicht in Kostenkontrolle, Prognose und To-dos.
      <Show when={darf('lv', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => wiederBeauftragen(p.lv!)}>Wieder beauftragen</button></Show></p>; }}</Show>;
}

function Fenster(p: { lv: string }) {
  const lv = () => sicht.lv?.[p.lv], a = () => beauftragt(p.lv), h = () => haengtDaran(p.lv);
  const wer = () => name(a()?.werte.bieter), soll = () => wer().trim();
  const [getippt, setGetippt] = createSignal('');
  const zu = () => setOffen(null);
  const los = () => { const l = lv(), x = a(); zu(); if (!l || !x) return;
    ausfuehrenMehrere(befehle(l, x, true, h().leer), `Beauftragung von ${wer()} aufheben`);
    hinweis(`Die Beauftragung von ${wer()} ist aufgehoben – das LV steht wieder in der Ausschreibung. Nachträge und Rechnungen ruhen; „Wieder beauftragen“ unter „Aufträge“ holt alles zurück.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  const n = () => h().rechnungen;
  return (
    <Dialog titel="Vergabe aufheben" breite={600} onAbbrechen={zu}
      knoepfe={<><button type="button" class="knopf" onClick={zu}>Abbrechen</button>
        <button type="button" class="knopf gefahr" disabled={!!n() && getippt().trim().toLowerCase() !== soll().toLowerCase()} onClick={los}>Beauftragung aufheben</button></>}>
      <p>Beauftragung von <b>{wer()}</b> aufheben?</p>
      <div class="lv-kette-spalten">
        <div class="weg"><b>Wird aufgehoben</b><ul><li>die Beauftragung – das LV steht wieder in der Ausschreibung</li></ul></div>
        <div class="bleibt"><b>Bleibt, ruht aber</b><ul><li>der Auftrag mit seinen Preisen</li>
          <Show when={h().nachtraege}><li>{h().nachtraege} {h().nachtraege === 1 ? 'Nachtrag' : 'Nachträge'}</li></Show>
          <Show when={n()}><li>{n()} {n() === 1 ? 'Rechnung' : 'Rechnungen'} mit Aufmaß und Zahlungen</li></Show></ul></div>
      </div>
      <p class="still-text klein-text">Was ruht, zählt nicht mehr in Kostenkontrolle, Prognose und To-dos. „Wieder beauftragen“ (unter „Aufträge“) holt alles zurück. Ein schon unterschriebener Vertrag gilt rechtlich weiter – das Aufheben hier ersetzt keine Kündigung oder Aufhebungsvereinbarung.</p>
      <Show when={n()}><label class="feld"><span>Es gibt schon {n()} {n() === 1 ? 'Rechnung' : 'Rechnungen'}. Zum Bestätigen „{soll()}“ eintippen</span>
        <input value={getippt()} aria-label="Name der Firma zum Bestätigen" onInput={(e) => setGetippt(e.currentTarget.value)} /></label></Show>
    </Dialog>
  );
}
// „Auftrag löschen“ unter Aufträge (entschieden 12.12.2026): weg ist nur der Auftrag mit seinem Baum – die Beauftragung, die Nachträge und ihre
// Positionen. Das LV aus der Ausschreibung bleibt. Rechnungen bleiben auch, haben danach aber keinen Auftrag mehr (Warnung vorher). Was gelöscht
// wurde, merkt sich das LV (auftrag_weg) – „Auftrag wiederherstellen“ holt es zurück.
type AuftragWeg = { angebot: string; datum?: string; nachtraege: string[]; positionen: string[]; wann: string };
const [loeschenOffen, setLoeschenOffen] = createSignal<string | null>(null);
/** Auftrag löschen (Aufträge) – fragt immer nach, mit Rechnungen mit Warnung. */
export const auftragLoeschen = (lv: Zeile): void => { if (beauftragt(lv.id)) setLoeschenOffen(lv.id); };
export const geloeschterAuftrag = (lv: Zeile | undefined): AuftragWeg | undefined => (lv?.werte.auftrag_weg ? jsonAus<AuftragWeg>(lv.werte.auftrag_weg, undefined as unknown as AuftragWeg) : undefined);
export function auftragWiederherstellen(lv: Zeile): void {
  const w = geloeschterAuftrag(lv); if (!w) return;
  ausfuehrenMehrere([
    ...w.nachtraege.map((id) => ({ objekt: 'nachtrag', art: 'wiederherstellen' as const, objektId: id })),
    ...w.positionen.map((id) => ({ objekt: 'lv_position', art: 'wiederherstellen' as const, objektId: id })),
    { objekt: 'angebot', art: 'aendern', objektId: w.angebot, werte: { beauftragt: true, ...(w.datum ? { auftragsdatum: w.datum } : {}) } },
    { objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'vergeben', auftrag_weg: null } }], 'Auftrag wiederherstellen');
  hinweis(`Der Auftrag an ${name(sicht.angebot?.[w.angebot]?.werte.bieter)} ist wieder da – mit Nachträgen.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}
function LoeschenFenster(p: { lv: string }) {
  const lv = () => sicht.lv?.[p.lv], a = () => beauftragt(p.lv);
  const nt = () => lebende('nachtrag').filter((x) => x.werte.lv === p.lv);
  const pos = () => { const n = new Set(nt().map((x) => x.id)); return lebende('lv_position').filter((q) => q.werte.lv === p.lv && n.has(String(q.werte.nachtrag ?? ''))); };
  const rechnungen = () => lebende('rechnung').filter((r) => r.werte.lv === p.lv).length;
  const zu = () => setLoeschenOffen(null);
  const los = () => { const l = lv(), x = a(); zu(); if (!l || !x) return;
    const w: AuftragWeg = { angebot: x.id, datum: x.werte.auftragsdatum ? String(x.werte.auftragsdatum) : undefined, nachtraege: nt().map((n) => n.id), positionen: pos().map((q) => q.id),
      wann: `${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · ${ich().name}` };
    ausfuehrenMehrere([
      ...w.positionen.map((id) => ({ objekt: 'lv_position', art: 'loeschen' as const, objektId: id })),
      ...w.nachtraege.map((id) => ({ objekt: 'nachtrag', art: 'loeschen' as const, objektId: id })),
      { objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { beauftragt: false, auftragsdatum: null } },
      { objekt: 'lv', art: 'aendern', objektId: l.id, werte: { status: 'versendet', auftrag_weg: JSON.stringify(w) } }], `Auftrag an ${name(x.werte.bieter)} löschen`);
    hinweis(`Der Auftrag an ${name(x.werte.bieter)} ist gelöscht – das LV bleibt. „Auftrag wiederherstellen“ unter „Aufträge“ holt ihn zurück.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  return (
    <Dialog titel="Auftrag löschen" breite={600} onAbbrechen={zu}
      knoepfe={<><button type="button" class="knopf" onClick={zu}>Abbrechen</button><button type="button" class="knopf gefahr" onClick={los}>Auftrag löschen</button></>}>
      <p>Auftrag an <b>{name(a()?.werte.bieter)}</b> löschen?</p>
      <div class="lv-kette-spalten">
        <div class="weg"><b>Wird gelöscht</b><ul><li>der Auftrag (die Beauftragung)</li>
          <Show when={nt().length}><li>{nt().length} {nt().length === 1 ? 'Nachtrag' : 'Nachträge'}{pos().length ? ` mit ${pos().length} ${pos().length === 1 ? 'Position' : 'Positionen'}` : ''}</li></Show></ul></div>
        <div class="bleibt"><b>Bleibt</b><ul><li>das LV aus der Ausschreibung mit den Angeboten</li><Show when={rechnungen()}><li>{rechnungen()} {rechnungen() === 1 ? 'Rechnung' : 'Rechnungen'}</li></Show></ul></div>
      </div>
      <Show when={rechnungen()}><p class="hinweis-kasten">Achtung: {rechnungen() === 1 ? 'Die Rechnung hat' : `Die ${rechnungen()} Rechnungen haben`} danach keinen Auftrag mehr.</p></Show>
      <p class="still-text klein-text">„Rückgängig“ oder „Auftrag wiederherstellen“ (unter „Aufträge“) holt den Auftrag mit seinen Nachträgen zurück.</p>
    </Dialog>
  );
}
/** Über Aufträge, Aufmaßprüfung und Rechnungen, solange der Auftrag gelöscht ist – mit „Auftrag wiederherstellen“. */
export function AuftragWegHinweis(p: { lv: Zeile | undefined }): JSX.Element {
  return <Show when={!beauftragt(p.lv?.id ?? '') && geloeschterAuftrag(p.lv)}>{(w) =>
    <p class="hinweis-kasten lvt-hinweis-oben ruht-hinweis">Der Auftrag an <b>{name(sicht.angebot?.[w().angebot]?.werte.bieter)}</b> ist gelöscht ({w().wann}).
      <Show when={darf('lv', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => auftragWiederherstellen(p.lv!)}>Auftrag wiederherstellen</button></Show></p>}</Show>;
}
/** Einmal in der App eingehängt. */
export function VergabeAufheben() {
  return <><Show when={offen()} keyed>{(id) => <Fenster lv={id} />}</Show><Show when={loeschenOffen()} keyed>{(id) => <LoeschenFenster lv={id} />}</Show></>;
}
