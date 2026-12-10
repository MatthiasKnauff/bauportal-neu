// Posteingang prüfen (Wunsch 10.12.2026, neben dem Postausgang): die Mails der letzten Tage aus den eigenen Postfächern – je Mail, ob sie
// im Widget steht und wenn nicht, warum nicht (selbst geschickt, nur in Kopie, keinem Projekt zugeordnet). „Zeitraum neu einlesen“
// holt verpasste Mails nach; was schon da ist, kommt nicht doppelt. Gelesen wird wie beim „Postfach lesen“ (server/eingang.ts).
import { For, Show, createSignal } from 'solid-js';
import { Rahmen } from './baukasten/rahmen';
import { ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { sicht } from './unterbau/abgleich';

type Stand = 'neu' | 'da' | 'selbst' | 'kopie' | 'ohne_projekt';
interface Zeile { zeit: string; von: string; betreff: string; postfach: string; stand: Stand; projekt?: string | null }
const STAND: Record<Stand, [string, string]> = {
  da: ['steht im Widget (oder ist erledigt)', 'gut'], neu: ['kommt beim nächsten Lesen ins Widget', 'gut'],
  selbst: ['selbst geschickt – nicht im Widget', ''], kopie: ['nur in Kopie und nicht angesprochen – nicht im Widget', ''],
  ohne_projekt: ['keinem deiner Projekte zuzuordnen – nicht im Widget', 'rot'] };
const zeitText = (z: string) => { const d = new Date(z); return Number.isNaN(d.getTime()) ? z : d.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }); };

export function PosteingangPruefen() {
  const [tage, setTage] = createSignal(7);
  const [zeilen, setZeilen] = createSignal<Zeile[] | null>(null);
  const [fehler, setFehler] = createSignal<string[]>([]);
  const [laeuft, setLaeuft] = createSignal(false);
  const pruefen = async () => {
    setLaeuft(true);
    try { const r = await ruf<{ bericht?: Zeile[]; fehler: string[] }>('/api/eingang/pruefen', { tage: tage() }); setZeilen(r.bericht ?? []); setFehler(r.fehler); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  const nachholen = async () => {
    setLaeuft(true);
    try { const r = await ruf<{ neu: number; fehler: string[] }>('/api/eingang/nachholen', { tage: tage() });
      hinweis(r.neu ? `${r.neu} ${r.neu === 1 ? 'Mail ist' : 'Mails sind'} jetzt im Widget.` : 'Nichts nachzuholen – alles Zuordenbare steht schon im Widget.'); setFehler(r.fehler); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
    void pruefen();
  };
  const projektName = (id?: string | null) => (id ? String(sicht.projekt?.[id]?.werte.name ?? '') : '');
  const zaehl = (s: Stand) => (zeilen() ?? []).filter((z) => z.stand === s).length;
  return (
    <Rahmen schluessel="verwaltung.posteingang"
      knoepfe={[{ titel: laeuft() ? 'Wird gelesen …' : 'Prüfen', zeichen: 'suche', gruppe: 'Posteingang', gesperrt: laeuft(), tun: () => void pruefen() },
        { titel: 'Zeitraum neu einlesen', zeichen: 'aktualisieren', gruppe: 'Posteingang', gesperrt: laeuft(), hilfe: 'Verpasste Mails des Zeitraums ins Widget holen', tun: () => void nachholen() }]}
      inhalt={<div class="blatt">
        <p class="still-text">Die Mails deiner Postfächer der letzten Tage – und ob sie im Mail-Widget der Startseite stehen. Gelesen wird nur, nichts wird geändert; „Zeitraum neu einlesen“ holt verpasste Mails nach.</p>
        <label class="feld reihe" style={{ 'max-width': 'calc(260 * var(--px))' }}><span>Zeitraum (Tage)</span>
          <input type="number" min="1" max="31" value={tage()} onChange={(e) => setTage(Math.min(31, Math.max(1, Number(e.currentTarget.value) || 7)))} /></label>
        <For each={fehler()}>{(f) => <p class="feld-fehler">{f}</p>}</For>
        <Show when={zeilen()} fallback={<p class="still-text">{laeuft() ? 'Die Postfächer werden gelesen …' : '„Prüfen“ liest die Postfächer.'}</p>}>{(l) => (
          <>
            <p><b>{l().length}</b> Mails · {zaehl('da') + zaehl('neu')} im Widget · {zaehl('ohne_projekt')} ohne Projekt · {zaehl('kopie')} nur in Kopie · {zaehl('selbst')} selbst geschickt</p>
            <table class="einlesen-tabelle">
              <thead><tr><th>Eingang</th><th>Von</th><th>Betreff</th><th>Im Widget?</th></tr></thead>
              <tbody><For each={l()}>{(z) => (
                <tr><td>{zeitText(z.zeit)}</td><td>{z.von}</td><td title={z.postfach}>{z.betreff || '(ohne Betreff)'}</td>
                  <td><span class={`pille ${STAND[z.stand][1]}`}>{STAND[z.stand][0]}</span>{projektName(z.projekt) ? <small class="still-text"> · {projektName(z.projekt)}</small> : null}</td></tr>
              )}</For></tbody>
            </table>
          </>
        )}</Show>
      </div>} />
  );
}
