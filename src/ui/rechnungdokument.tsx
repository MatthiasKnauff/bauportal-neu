// Rechnung prüfen direkt im Dokument (wie bisher, GO 17.11.2026 K1 N1): die Rechnung der Firma, wie sie bei der Rechnung liegt,
// darüber an Ort und Stelle die geprüften Werte – geprüfte Menge, Auftrags-EP und neuer Gesamtpreis rot über der durchgestrichenen
// Zahl der Firma; Netto ebenso und unten „Zahlbetrag lt. Prüfung“. Die Stellen der Zahlen kommen vom Einlesen (rechnungimport.Auslese).
// Nur Anzeige – geprüft wird im Aufmaß wie immer; jede Änderung dort steht sofort hier.
import { datumText } from '../kern/datum';
import { For, Show, createMemo, createResource, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ausleseVon, hakenSchluessel, hakenVon, hakenWeiter, notizRahmen, ohneAuto, pruefMarken, summenKarte } from '../module/ava/belegpruefung';
import type { Rahmen } from '../module/ava/rechnungimport';
import { geld } from '../kern/werttext';
import { abrechnungAus } from '../module/ava/freigabe';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { ocrZuUnsicher } from './dateilesen';
import { ausfuehren, lebende, lebendeMit } from './unterbau/abgleich';
import { darf, holeDatei, neueKennung } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { ziehenAmFenster } from './unterbau/ziehen';
import { zahlAufnehmen, zahlZiel } from './baukasten/zahlaufnehmen';
import { FeldEingabe } from './baukasten/feld';
import { Haken } from './baukasten/haken';

/** Was die Sicht hat, als Abrechnung (dieselbe Rechnung wie im Ausdruck). */
const hole = (o: string, f: string, w: string) => lebende(o).filter((k) => (f === 'id' ? k.id : String(k.werte[f] ?? '')) === w);
export { ausleseVon };
/** Wann die Rechnungsfreigabe dieser Rechnung zuletzt per Mail hinausging (Postausgang, verschickt) – leer: noch nicht. */
export const freigabeVerschickt = (r: Zeile) => lebende('nachricht').filter((n) => n.werte.stand === 'verschickt' && String(n.werte.anhaenge ?? '').split('\n').includes(`druck|ava.freigabe|${r.id}`))
  .map((n) => String(n.werte.verschickt_am ?? '')).sort().at(-1) ?? '';
/** Sperre wie bisher: verschickt ist verschickt – Notizen bleiben so, bis eine Korrekturversion beginnt (danach „GEPRÜFT NEU“). */
export const notizenGesperrt = (r: Zeile) => { const v = freigabeVerschickt(r), k = String(r.werte.korrektur_am ?? ''); return !!v && !(k && k > v); };

/** Das Dokument der Firma bei der Rechnung (PDF). */
export const dokumentDer = (r: Zeile) => lebende('dokument').filter((d) => d.werte.bezug_objekt === 'rechnung' && d.werte.bezug === r.id && /\.pdf$/i.test(String(d.werte.name ?? '')))
  .sort((a, b) => String(b.werte.eingang ?? '').localeCompare(String(a.werte.eingang ?? '')))[0];

/** Die Rechnung der Firma mit den Korrekturen der Prüfung darüber (Baustein PDF-Ansicht, Stellschraube aufSeite). */
export function RechnungImDokument(p: { r: Zeile }): JSX.Element {
  const dok = createMemo(() => dokumentDer(p.r));
  const [pdf] = createResource(() => dok()?.id, async (id) => (await holeDatei(`/api/dokument/original/${id}`)).blob);
  const Z = createMemo(() => { const m = pruefMarken(abrechnungAus(hole, p.r), p.r); return { k: m.korrekturen, z: m.zeichen, auto: m.auto }; });
  const K = () => Z().k, n = () => K().filter((k) => !k.ohneStrich).length;   // der Zahlbetrag ist keine Korrektur
  const prozent = (x: number) => `${(x * 100).toFixed(3)}%`;
  const auf = (n: number) => <For each={K().filter((k) => k.seite === n)}>{(k) => <>
    <Show when={!k.ohneStrich}><span class="re-dok-strich" style={{ left: prozent(k.rahmen[0]), top: prozent((k.rahmen[1] + k.rahmen[3]) / 2), width: prozent(k.rahmen[2] - k.rahmen[0]) }} /></Show>
    <span class="re-dok-wert" classList={{ summe: !!k.summe }} style={k.ohneStrich ? { right: prozent(1 - k.rahmen[2]), top: prozent(k.rahmen[1]) } : { right: prozent(1 - k.rahmen[2]), bottom: prozent(1 - k.rahmen[1]) }}>{k.text}</span></>}</For>;
  // Abhaken (wie bisher): Antippen – blauer Haken, noch mal rotes Kreuz, noch mal weg; auch auf den errechneten Zeichen. Gemerkt an der Rechnung.
  const haken = (seite: number, y: number, x: number) => {
    if (!darf('rechnung', 'schreiben') || notizenGesperrt(p.r)) return;
    ausfuehren({ objekt: 'rechnung', art: 'aendern', objektId: p.r.id, werte: { haken: JSON.stringify(hakenWeiter(hakenVon(p.r), hakenSchluessel(seite, y, x), Z().auto)) } }, 'Abhaken im Dokument');
  };
  const zeichenText = (z: { ok: boolean | null }) => (z.ok === null ? '○' : z.ok ? '✔' : '✘');
  const zeichenAuf = (n: number) => <For each={Z().z.filter((z) => z.seite === n)}>{(z) => <button type="button" class="re-dok-zeichen" classList={{ ok: z.ok === true, offen: z.ok === null, hand: !!z.hand }} style={{ left: prozent(z.x), top: prozent(z.y) }}
    aria-label={z.ok === null ? 'noch nicht geprüft' : z.ok ? 'stimmt' : 'korrigiert'} title={z.hand ? (z.ok ? 'von Hand abgehakt – Klick macht daraus ein Kreuz' : 'von Hand angekreuzt – Klick nimmt es weg') : z.ok === null ? 'noch nicht geprüft – Klick: von Hand abhaken' : z.ok ? 'errechnet: stimmt – Klick: rotes Kreuz' : 'errechnet: weicht ab – Klick: von Hand abhaken'}
    onClick={(e) => { e.stopPropagation(); haken(n, z.y, z.x); }}>{zeichenText(z)}</button>}</For>;
  // Notizen (wie bisher L1): mit der Maus einen Rahmen ziehen, Text dazu – „nur intern“ bleibt aus der Prüf-PDF; Klick ändert oder löscht
  const notizen = createMemo(() => lebendeMit('rechnung_notiz', 'rechnung', p.r.id));
  const gesperrt = () => notizenGesperrt(p.r), schreiben = () => darf('rechnung_notiz', 'schreiben') && !gesperrt();
  const [korrigieren, setKorrigieren] = createSignal(false);
  const jetzt = () => { const d = new Date(), z = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const [zug, setZug] = createSignal<{ seite: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [offen, setOffen] = createSignal<{ id?: string; seite: number; rahmen: string; text: string; intern: boolean } | null>(null);
  // mit dem Finger: Wischen rollt die Seite, Antippen hakt ab (Fehler 15.12.2026: am Tablet ging Abhaken gar nicht) – der Klick kommt nur beim Tippen, nie beim Rollen
  let finger = false;
  const tippen = (e: MouseEvent, seite: number) => {
    if (!finger) return; finger = false;
    const q = (e.currentTarget as HTMLElement).getBoundingClientRect(), k = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
    haken(seite, k((e.clientY - q.top) / q.height), Math.max(0, k((e.clientX - q.left) / q.width) - 0.012));
  };
  const runter = (e: PointerEvent, seite: number) => {
    finger = e.pointerType === 'touch';
    if (e.button !== 0 || e.pointerType === 'touch' || gesperrt() || !darf('rechnung', 'schreiben')) return;   // am Handy rollt Wischen die Seite
    const el = e.currentTarget as HTMLElement, q = el.getBoundingClientRect(), x = (e.clientX - q.left) / q.width, y = (e.clientY - q.top) / q.height;
    const k = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
    let bewegt = false;
    const zieh = (m: PointerEvent) => { const a = (m.clientX - q.left) / q.width, b = (m.clientY - q.top) / q.height;
      if (!bewegt && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 8) return; bewegt = true;
      setZug({ seite, x0: k(Math.min(x, a)), y0: k(Math.min(y, b)), x1: k(Math.max(x, a)), y1: k(Math.max(y, b)) }); };
    ziehenAmFenster(zieh, () => { const z = zug(); setZug(null);
      if (!bewegt) { haken(seite, k(y), Math.max(0, k(x) - 0.012)); return; }
      if (schreiben() && bewegt && z && z.x1 - z.x0 > 0.005 && z.y1 - z.y0 > 0.003) setOffen({ seite, rahmen: [z.x0, z.y0, z.x1, z.y1].join(' '), text: '', intern: false }); });
  };
  const speichern = () => { const o = offen()!; if (!o.text.trim()) return;
    ausfuehren(o.id ? { objekt: 'rechnung_notiz', art: 'aendern', objektId: o.id, werte: { text: o.text.trim(), intern: o.intern } }
      : { objekt: 'rechnung_notiz', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.r.werte.projekt ?? null, rechnung: p.r.id, seite: o.seite, rahmen: o.rahmen, text: o.text.trim(), intern: o.intern } }, o.id ? 'Notiz geändert' : 'Notiz angelegt');
    setOffen(null); };
  // Zahlen der Firma in den Rechenweg (wie bisher): steht der Cursor in einem Rechenweg (Aufmaß), nimmt ein Klick auf eine Zahl sie auf – sonst wird abgehakt
  const zahlenAuf = (n: number) => <Show when={zahlZiel()}><For each={ausleseVon(p.r)?.zahlen?.[String(n)] ?? []}>{(z) =>
    <button type="button" class="re-dok-zahl" style={{ left: prozent(z[0]), top: prozent(z[1]), width: prozent(z[2] - z[0]), height: prozent(z[3] - z[1]) }}
      title={`${String(z[4]).replace('.', ',')} in den Rechenweg übernehmen`} aria-label={`${String(z[4]).replace('.', ',')} in den Rechenweg`}
      onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); zahlAufnehmen(z[4]); }} />}</For></Show>;
  // Summen-Karte (wie bisher): Netto, Umsatzsteuer, Brutto laut Firma gegen die Prüfung – Klick zeigt die Zahl im Dokument
  const summen = createMemo(() => summenKarte(abrechnungAus(hole, p.r), p.r));
  const [zeigen, setZeigen] = createSignal<{ seite: number; rahmen: Rahmen } | null>(null);
  const zeigenAuf = (n: number) => <Show when={zeigen()?.seite === n}>{(_) => { const r = zeigen()!.rahmen;
    return <span class="re-dok-zeigen" ref={(el) => queueMicrotask(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }))}
      style={{ left: `calc(${prozent(r[0])} - 4px)`, top: `calc(${prozent(r[1])} - 3px)`, width: `calc(${prozent(r[2] - r[0])} + 8px)`, height: `calc(${prozent(r[3] - r[1])} + 6px)` }} />; }}</Show>;
  const notizenAuf = (n: number) => <>
    <div class="re-dok-ebene" onPointerDown={(e) => runter(e, n)} onClick={(e) => tippen(e, n)} />
    <For each={notizen().filter((x) => Number(x.werte.seite) === n)}>{(x) => { const r = () => notizRahmen(x); return <Show when={r()}>
      <span class="re-dok-nrahmen" classList={{ intern: x.werte.intern === true }} style={{ left: prozent(r()![0]), top: prozent(r()![1]), width: prozent(r()![2] - r()![0]), height: prozent(r()![3] - r()![1]) }} />
      <button type="button" class="re-dok-notiz" classList={{ intern: x.werte.intern === true }} style={{ left: prozent(Math.min(r()![0], 0.7)), top: prozent(r()![3] + 0.004) }} title="Notiz ändern oder löschen" disabled={!schreiben()}
        onClick={() => setOffen({ id: x.id, seite: n, rahmen: String(x.werte.rahmen), text: String(x.werte.text ?? ''), intern: x.werte.intern === true })}>{String(x.werte.text ?? '')}{x.werte.intern === true ? <small> nur intern</small> : ''}</button>
    </Show>; }}</For>
    <Show when={zug()?.seite === n}><span class="re-dok-nrahmen neu" style={{ left: prozent(zug()!.x0), top: prozent(zug()!.y0), width: prozent(zug()!.x1 - zug()!.x0), height: prozent(zug()!.y1 - zug()!.y0) }} /></Show>
  </>;
  return (
    <Show when={dok()}>
      <Show when={korrigieren()}>
        <Dialog titel="Korrekturversion beginnen" onAbbrechen={() => setKorrigieren(false)}
          knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setKorrigieren(false)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={() => { ausfuehren({ objekt: 'rechnung', art: 'aendern', objektId: p.r.id, werte: { korrektur_am: jetzt(), pruef_zusatz: 'NEU' } }, 'Korrekturversion der Prüfung'); setKorrigieren(false); }}>Korrekturversion beginnen</button></>}>
          <p>Die Rechnungsprüfung ist verschickt ({datumText(freigabeVerschickt(p.r))}) und bleibt so abgelegt.</p>
          <p>Für Änderungen eine Korrekturversion beginnen? Die verschickte Fassung bleibt unverändert; die Korrektur wird neu abgelegt („GEPRÜFT NEU“).</p>
        </Dialog>
      </Show>
      <Show when={offen()}>{(o) => (
        <Dialog titel={o().id ? 'Notiz' : 'Notiz zum Rahmen'} onAbbrechen={() => setOffen(null)} geaendert={() => !!o().text.trim()}
          knoepfe={<><Show when={o().id}><button type="button" class="knopf gefahr" onClick={() => { ausfuehren({ objekt: 'rechnung_notiz', art: 'loeschen', objektId: o().id! }, 'Notiz gelöscht'); setOffen(null); }}>Löschen</button></Show>
            <button type="button" class="knopf" data-abbrechen onClick={() => setOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!o().text.trim()} onClick={speichern}>OK</button></>}>
          <div class="formular">
            <FeldEingabe sofort ohneKi feld={{ name: 'text', titel: 'Notiz', art: 'langtext', zeilen: 4 }} platzhalter="z. B. Länge vor Ort nachmessen – laut Plan 1,25 m" wert={o().text} onWert={(w) => setOffen({ ...o(), text: String(w ?? '') })} />
            <Haken titel="nur intern – nicht in der Prüf-PDF für die Firma" wert={o().intern} onWert={(an) => setOffen({ ...o(), intern: an })} />
          </div>
        </Dialog>)}</Show>

      <details class="re-dok" open>
        <summary>Rechnung der Firma im Dokument{n() ? ` · ${n()} ${n() === 1 ? 'Korrektur' : 'Korrekturen'}` : ''}<span class="still-text klein-text"> · {String(dok()!.werte.name ?? '')}</span></summary>
        <Show when={ausleseVon(p.r)} fallback={<p class="still-text klein-text">Zu diesem Dokument sind keine Stellen gelesen – die Korrekturen erscheinen, wenn die Rechnung mit „Rechnung einlesen …“ kommt.</p>}>
          <p class="still-text klein-text">Rot über der Zahl der Firma: was die Prüfung ergibt (Aufmaß, Auftragspreise). ✔ stimmt · ✘ weicht ab · ○ noch nicht geprüft. Antippen: blauer Haken, noch mal rotes Kreuz, noch mal weg. Mit der Maus einen Rahmen ziehen: Notiz dazu.
            <Show when={!ausleseVon(p.r)?.ocr && darf('rechnung', 'schreiben') && !gesperrt()}> <button type="button" class="knopf klein still" onClick={() => ausfuehren({ objekt: 'rechnung', art: 'aendern', objektId: p.r.id, werte: { ohne_auto: !ohneAuto(p.r) } }, ohneAuto(p.r) ? 'Errechnete Zeichen wiederhergestellt' : 'Errechnete Zeichen gelöscht')}>{ohneAuto(p.r) ? 'Errechnete Zeichen wieder zeigen' : 'Errechnete Zeichen löschen'}</button></Show>
            <Show when={ausleseVon(p.r)?.ocr}> Scan{ausleseVon(p.r)?.ocrGuete != null ? ` (Texterkennung ${ausleseVon(p.r)!.ocrGuete} %)` : ''}: ohne errechnete Zeichen – die Texterkennung ist dafür zu unsicher; von Hand abhaken geht.{ocrZuUnsicher({ ocr: true, ocrGuete: ausleseVon(p.r)?.ocrGuete }) ? ' Die gelesenen Zahlen sind zu unsicher zum Weiterrechnen – bitte von Hand prüfen.' : ''}</Show></p>
        </Show>
        <Show when={ausleseVon(p.r)}>
          <table class="karten-tabelle re-summen"><caption><b>Summen</b> <span class="still-text klein-text">laut Firma gegen die Prüfung{summen().zeilen.some((z) => z.stelle) ? '' : ' – im Dokument nicht erkannt'}{summen().begonnen ? '' : ' – noch nichts aufgemessen'}</span></caption>
            <thead><tr><th /><th class="rechts">lt. Firma</th><th class="rechts">geprüft</th><th /></tr></thead>
            <tbody><For each={summen().zeilen}>{(z) => <tr classList={{ zeigbar: !!z.stelle }} title={z.stelle ? 'im Dokument zeigen' : undefined} onClick={() => z.stelle && setZeigen({ seite: z.stelle.seite, rahmen: z.stelle.rahmen })}>
              <td>{z.titel}</td><td class="rechts">{z.firma == null ? '–' : geld(z.firma)}</td><td class="rechts">{z.geprueft == null ? '–' : geld(z.geprueft)}</td>
              <td class="re-summen-ok" classList={{ gut: z.ok === true, schlecht: z.ok === false }}>{z.ok == null ? '' : z.ok ? '✔' : '✘'}</td></tr>}</For>
              <Show when={summen().zahlbetragNetto != null}><tr><td colspan="2" class="still-text">Zahlbetrag netto lt. Prüfung</td><td class="rechts"><b>{geld(summen().zahlbetragNetto!)}</b></td><td /></tr></Show></tbody></table>
        </Show>
        <Show when={gesperrt()}><p class="hinweis-kasten re-dok-sperre">Verschickt am {datumText(freigabeVerschickt(p.r))} – Notizen bleiben, wie sie verschickt sind.
          <Show when={darf('rechnung', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => setKorrigieren(true)}>Korrekturversion beginnen …</button></Show></p></Show>
        <Show when={!pdf.error && pdf()} fallback={<p class="still-text">{pdf.error ? `Das Dokument lässt sich nicht laden: ${(pdf.error as Error).message}` : 'Wird geladen …'}</p>}>{(b) => <div class="re-dok-seiten"><PdfAnsicht inhalt={b()} titel={String(dok()!.werte.name ?? 'Rechnung')} aufSeite={(n) => <>{notizenAuf(n)}{auf(n)}{zeichenAuf(n)}{zahlenAuf(n)}{zeigenAuf(n)}</>} /></div>}</Show>
      </details>
    </Show>
  );
}
