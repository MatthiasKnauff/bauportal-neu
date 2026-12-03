// Rechnung prüfen direkt im Dokument (wie bisher, GO 17.11.2026 K1 N1): die Rechnung der Firma, wie sie bei der Rechnung liegt,
// darüber an Ort und Stelle die geprüften Werte – geprüfte Menge, Auftrags-EP und neuer Gesamtpreis rot über der durchgestrichenen
// Zahl der Firma; Netto ebenso und unten „Zahlbetrag lt. Prüfung“. Die Stellen der Zahlen kommen vom Einlesen (rechnungimport.Auslese).
// Nur Anzeige – geprüft wird im Aufmaß wie immer; jede Änderung dort steht sofort hier.
import { For, Show, createMemo, createResource, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { geprueft as istGeprueft, standAus, zeilenBis } from '../module/ava/aufmass';
import { bedingungenAus, leiter } from '../module/ava/rechnung';
import type { Auslese, Rahmen } from '../module/ava/rechnungimport';
import { ozSchluessel } from '../module/ava/aufmasslesen';
import { angeboteVon } from './avadaten';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { epVon, leistungJetzt, rechnungenVon } from './rechnungpruefen';
import { lebende, sicht, wirksameWerte } from './unterbau/abgleich';
import { modell } from './unterbau/api';

const de = (n: number, st = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });
const mengeText = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
interface Korrektur { seite: number; rahmen: Rahmen; text: string; summe?: boolean; ohneStrich?: boolean }
/** Prüfzeichen (wie bisher): ✔ grün, wo die Zeile der Firma stimmt, ✘ rot, wo korrigiert ist – rechts neben der Zeile. */
interface Zeichen { seite: number; x: number; y: number; ok: boolean }

/** Die Auslese der Rechnung (beim Einlesen gemerkt) – leer, wenn es keine gibt. */
export function ausleseVon(r: Zeile): Auslese | null {
  try { const a = JSON.parse(String(r.werte.auslese ?? '')) as Auslese; return a && typeof a === 'object' && a.stellen ? a : null; } catch { return null; }
}
/** Das Dokument der Firma bei der Rechnung (PDF). */
export const dokumentDer = (r: Zeile) => lebende('dokument').filter((d) => d.werte.bezug_objekt === 'rechnung' && d.werte.bezug === r.id && /\.pdf$/i.test(String(d.werte.name ?? '')))
  .sort((a, b) => String(b.werte.eingang ?? '').localeCompare(String(a.werte.eingang ?? '')))[0];

/** Korrekturen je Stelle: wo die geprüfte Zahl von der der Firma abweicht (Menge, EP, GP, Netto) und der Zahlbetrag lt. Prüfung. */
export function korrekturen(r: Zeile, zeichen?: Zeichen[]): Korrektur[] {
  const A = ausleseVon(r); if (!A) return [];
  const lvId = String(r.werte.lv ?? ''), R = rechnungenVon(lvId);
  const pos = new Map(lebende('lv_position').filter((q) => q.werte.lv === lvId).map((q) => [ozSchluessel(q.werte.oz), q]));
  const stand = standAus(zeilenBis(lebende('aufmass').filter((z) => z.werte.lv === lvId), R, r)), ep = epVon(lvId), aus: Korrektur[] = [];
  const gleich = (x: number, y: number, eps = 0.005) => Math.abs(x - y) < eps;
  for (const [oz, s] of Object.entries(A.stellen)) {
    const q = pos.get(ozSchluessel(oz)); if (!q) continue;
    // geprüft ist, was im Aufmaß steht – solange die Position nicht angefasst ist, bleibt die Zahl der Firma stehen
    if (!stand.has(q.id) && !istGeprueft(r)) continue;
    const m = stand.get(q.id) ?? 0, e = ep(q), f = s.werte;
    if (s.menge && (f.menge == null || !gleich(f.menge, m, 1e-6))) aus.push({ seite: s.seite, rahmen: s.menge, text: mengeText(m) });
    if (s.ep && e != null && f.ep != null && !gleich(f.ep, e)) aus.push({ seite: s.seite, rahmen: s.ep, text: de(e) });
    const gp = e != null ? Math.round(m * e * 100) / 100 : null;
    if (s.gp && gp != null && (f.gp == null || !gleich(f.gp, gp))) aus.push({ seite: s.seite, rahmen: s.gp, text: de(gp) });
    const zz = [s.menge, s.ep, s.gp].filter(Boolean) as Rahmen[], y = zz.length ? (zz[0]![1] + zz[0]![3]) / 2 : (s.zeile[1] + s.zeile[3]) / 2;
    zeichen?.push({ seite: s.seite, x: Math.min(0.985, Math.max(s.zeile[2], ...zz.map((z) => z[2])) + 0.012), y, ok: aus.every((k) => !(k.seite === s.seite && zz.includes(k.rahmen))) });
  }
  const netto = Math.round(leistungJetzt(r) * 100) / 100;
  if (A.summen.netto && !gleich(A.summen.netto.wert, netto)) aus.push({ seite: A.summen.netto.seite, rahmen: A.summen.netto.rahmen, text: de(netto), summe: true });
  // unten: Zahlbetrag lt. Prüfung (die Rechenleiter der Rechnung)
  const unten = A.summen.brutto ?? A.summen.ust ?? A.summen.netto;
  if (unten) {
    const bed = bedingungenAus(wirksameWerte(modell('lv'), sicht.lv?.[lvId]?.werte), angeboteVon(lvId).find((x) => x.werte.beauftragt === true)?.werte);
    const L = leiter(R, r.id, bed, (x) => leistungJetzt(x, ep));
    const z = L.find((x) => x.titel === 'Zahlbetrag') ?? L.filter((x) => x.summe).at(-1);
    if (z) aus.push({ seite: unten.seite, rahmen: [Math.max(0, unten.rahmen[0] - 0.3), unten.rahmen[3] + 0.006, unten.rahmen[2], unten.rahmen[3] + 0.03], text: `Zahlbetrag lt. Prüfung: ${de(z.betrag)} €`, summe: true, ohneStrich: true });
  }
  return aus;
}

/** Die Rechnung der Firma mit den Korrekturen der Prüfung darüber (Baustein PDF-Ansicht, Stellschraube aufSeite). */
export function RechnungImDokument(p: { r: Zeile }): JSX.Element {
  const dok = createMemo(() => dokumentDer(p.r));
  const [pdf] = createResource(() => dok()?.id, async (id) => (await fetch(`/api/dokument/original/${id}`, { credentials: 'same-origin' })).blob());
  const Z = createMemo(() => { const z: Zeichen[] = []; return { k: korrekturen(p.r, z), z }; });
  const K = () => Z().k, n = () => K().filter((k) => !k.ohneStrich).length;   // der Zahlbetrag ist keine Korrektur
  const prozent = (x: number) => `${(x * 100).toFixed(3)}%`;
  const auf = (n: number) => <For each={K().filter((k) => k.seite === n)}>{(k) => <>
    <Show when={!k.ohneStrich}><span class="re-dok-strich" style={{ left: prozent(k.rahmen[0]), top: prozent((k.rahmen[1] + k.rahmen[3]) / 2), width: prozent(k.rahmen[2] - k.rahmen[0]) }} /></Show>
    <span class="re-dok-wert" classList={{ summe: !!k.summe }} style={k.ohneStrich ? { right: prozent(1 - k.rahmen[2]), top: prozent(k.rahmen[1]) } : { right: prozent(1 - k.rahmen[2]), bottom: prozent(1 - k.rahmen[1]) }}>{k.text}</span></>}</For>;
  const zeichenAuf = (n: number) => <For each={Z().z.filter((z) => z.seite === n)}>{(z) => <span class="re-dok-zeichen" classList={{ ok: z.ok }} style={{ left: prozent(z.x), top: prozent(z.y) }} aria-label={z.ok ? 'stimmt' : 'korrigiert'}>{z.ok ? '✔' : '✘'}</span>}</For>;
  return (
    <Show when={dok()}>
      <details class="re-dok" open>
        <summary>Rechnung der Firma im Dokument{n() ? ` · ${n()} ${n() === 1 ? 'Korrektur' : 'Korrekturen'}` : ''}<span class="still-text klein-text"> · {String(dok()!.werte.name ?? '')}</span></summary>
        <Show when={ausleseVon(p.r)} fallback={<p class="still-text klein-text">Zu diesem Dokument sind keine Stellen gelesen – die Korrekturen erscheinen, wenn die Rechnung mit „Rechnung einlesen …“ kommt.</p>}>
          <p class="still-text klein-text">Rot über der Zahl der Firma: was die Prüfung ergibt (Aufmaß, Auftragspreise). Geprüft wird im Aufmaß – jede Änderung steht sofort hier.</p>
        </Show>
        <Show when={pdf()} fallback={<p class="still-text">Wird geladen …</p>}>{(b) => <div class="re-dok-seiten"><PdfAnsicht inhalt={b()} titel={String(dok()!.werte.name ?? 'Rechnung')} aufSeite={(n) => <>{auf(n)}{zeichenAuf(n)}</>} /></div>}</Show>
      </details>
    </Show>
  );
}
