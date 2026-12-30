// Reiter „Bauteile“ rechts im LV (wie bisher; Kontextmenü „Aus dem Gebäudemodell …“ öffnet ihn): die Bauteile mit Aufbau, je Kostengruppe und Aufbau mit ihren Schichten – anhaken,
// was in dieses LV gehört (ein LV je Gewerk nimmt meist nur einen Teil). Übernommenes bleibt mit dem Modell verbunden
// (Leiste über dem LV: Abgleichen). Die Rechnung steht in module/ava/modellplan.ts.
import { zahlBis } from '../kern/werttext';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { quelleVon } from '../module/ava/lvplan';
import { MODELL, ohneAufbau, ueberListen } from '../module/ava/modellplan';
import { lvAbgleichen, lvVersion, modellBauteile, modellQuelle, positionenVon } from './lvquelle';
import { Haken } from './baukasten/haken';

export function ModellInsLv(p: { lv: Zeile }) {
  const projekt = String(p.lv.werte.projekt);
  const q = modellQuelle(projekt), plan = createMemo(() => q.plan(p.lv));
  const imLv = createMemo(() => new Set(positionenVon(p.lv.id).filter((x) => quelleVon(x) === MODELL).map((x) => String(x.werte.quelle))));
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const ohne = () => ohneAufbau(modellBauteile(projekt, lvVersion(projekt)));
  /** Titel (KG) → Aufbauten → Positionen, für die Anzeige. */
  const baum = createMemo(() => {
    const aus: { titel: string; schluessel: string; aufbauten: { titel: string; schluessel: string; pos: { schluessel: string; text: string; menge: string }[] }[] }[] = [];
    for (const z of plan()) {
      if (z.art === 'titel') { aus.push({ titel: z.kurztext, schluessel: z.schluessel, aufbauten: [] }); continue; }
      if (!aus.length) aus.push({ titel: 'Ohne Titel (eine Ebene)', schluessel: MODELL, aufbauten: [] });   // Gliederung „eine Ebene“: keine Titel
      const a = aus[aus.length - 1]!.aufbauten, k = z.schluessel.split('|').slice(0, 3).join('|');   // Schlüssel des Aufbaus
      if (z.art === 'hinweis') { a.push({ titel: z.kurztext.replace(/^Aufbau /, ''), schluessel: k, pos: [] }); continue; }
      if (a[a.length - 1]?.schluessel !== k) a.push({ titel: z.kurztext, schluessel: k, pos: [] });   // Aufbau ohne Schichten: eine Position
      a[a.length - 1]!.pos.push({ schluessel: z.schluessel, text: z.kurztext, menge: `${zahlBis(z.menge ?? 0, 3)} ${z.einheit}` });
    }
    return aus;
  });
  const unter = (k: string) => plan().filter((z) => z.art === 'normal' && z.schluessel.startsWith(`${k}|`) && !imLv().has(z.schluessel)).map((z) => z.schluessel);
  const alleAn = (k: string) => { const u = unter(k); return u.length > 0 && u.every((x) => wahl().has(x)); };
  const setze = (keys: string[], an: boolean) => { const n = new Set(wahl()); for (const k of keys) { if (an) n.add(k); else n.delete(k); } setWahl(n); };
  const ok = () => { lvAbgleichen(p.lv, q, wahl()); setWahl(new Set<string>()); };
  return (
    <div class="lv-quelle">
      <div class="formular modell-lv">
        <Show when={baum().length} fallback={<p class="still-text">Im Gebäudemodell gibt es noch keine Bauteile mit Aufbau. Aufbauten unter Gebäudemodell → Aufbauten anlegen und den Bauteilen zuweisen.</p>}>
          <p class="still-text">Anhaken, was in dieses LV gehört. Je Schicht eine Position, Menge = Summe der Bauteile mit diesem Aufbau; davor der Aufbau als Hinweistext. Schon übernommene Positionen sind grau – sie gleichen sich über die Leiste über dem LV an.</p>
          <For each={baum()}>{(t) => (
            <div class="modell-lv-kg">
              <Haken titel={<b>{t.titel}</b>} wert={alleAn(t.schluessel)} gesperrt={!unter(t.schluessel).length} onWert={(an) => setze(unter(t.schluessel), an)} />
              <For each={t.aufbauten}>{(a) => (
                <div class="modell-lv-aufbau">
                  <Haken titel={<>{a.titel}</>} wert={alleAn(a.schluessel)} gesperrt={!unter(a.schluessel).length} onWert={(an) => setze(unter(a.schluessel), an)} />
                  <For each={a.pos}>{(x) => (
                    <label class="druck-haken modell-lv-pos" classList={{ still: imLv().has(x.schluessel) }}>
                      <input type="checkbox" checked={imLv().has(x.schluessel) || wahl().has(x.schluessel)} disabled={imLv().has(x.schluessel)} onChange={(e) => setze([x.schluessel], e.currentTarget.checked)} />
                      <span>{x.text}</span><span class="modell-lv-menge">{x.menge}</span></label>)}</For>
                </div>)}</For>
            </div>)}</For>
        </Show>
        <Show when={ohne().length}><p class="still-text">{ohne().length} {ohne().length === 1 ? 'Bauteil hat' : 'Bauteile haben'} noch keinen Aufbau und {ohne().length === 1 ? 'fehlt' : 'fehlen'} hier: {ohne().slice(0, 8).map((b) => String(b.werte.name)).join(', ')}{ohne().length > 8 ? ' …' : ''}.</p></Show>
        <Show when={ueberListen(modellBauteile(projekt, lvVersion(projekt)))}>{(satz) => <p class="still-text">{satz()}</p>}</Show>
      </div>
      <div class="kq-fuss"><span class="still-text klein-text">{wahl().size ? `${wahl().size} ${wahl().size === 1 ? 'Position' : 'Positionen'} gewählt` : 'Anhaken wählt · ein Aufbau bringt seine Schichten mit'}</span>
        <button type="button" class="knopf haupt" disabled={!wahl().size} onClick={ok}>← Übernehmen</button></div>
    </div>
  );
}
