// Startseite: unter den Apps der Stand des oben gewählten Projekts – was im Bauzeitenplan gerade läuft und als Nächstes
// kommt und der letzte Tagesbericht. Was zu tun ist, steht darüber („Zu tun“, allesoffen.tsx). Ein Klick öffnet die App. Gelesen wird im Gerät.
import { For, Show, createMemo, type JSX } from 'solid-js';
import { isoAus, tagAus } from '../module/bauzeitenplan/kalender';
import { sicht, lebende } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { aktuelleVersion, planDerVersion } from './plandaten';

const kurz = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : '');

export function Projektkacheln(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }) {
  const heute = new Date().toLocaleDateString('sv');
  const name = () => { const w = sicht.projekt?.[p.projekt]?.werte; return [w?.nummer, w?.name].filter(Boolean).join(' · '); };
  const plan = createMemo(() => {
    if (!darf('vorgang', 'lesen')) return null;
    const v = aktuelleVersion(p.projekt);
    if (!v) return null;
    const pl = planDerVersion(v.id);
    const blatt = pl.zeilen.filter((z) => !z.termin.gruppe && z.termin.f > z.termin.s);
    const bis = isoAus(tagAus(heute) + 7);
    return { version: String(v.werte.name), ende: pl.erg.endeDatum, n: blatt.length,
      laeuft: blatt.filter((z) => z.termin.anfang <= heute && z.termin.ende >= heute && z.fortschritt < 100),
      bald: blatt.filter((z) => z.termin.anfang > heute && z.termin.anfang <= bis).sort((a, b) => (a.termin.anfang < b.termin.anfang ? -1 : 1)) };
  });
  const tagebuch = createMemo(() => {
    if (!darf('tagesbericht', 'lesen')) return null;
    const berichte = lebende('tagesbericht').filter((b) => b.werte.projekt === p.projekt).sort((a, b) => (String(a.werte.datum) < String(b.werte.datum) ? 1 : -1));
    return { letzter: berichte[0], anzahl: berichte.length };
  });
  const Kachel = (k: { titel: string; app: string; ansicht?: string; children: JSX.Element }) =>
    <button class="projektkachel" onClick={() => p.onApp(k.app, k.ansicht)}><strong>{k.titel}</strong>{k.children}</button>;
  return (
    <section class="projektkacheln" aria-label={`Stand im Projekt ${name()}`}>
      <h2>{name()}</h2>
      <div class="projektkacheln-reihe">
        <Show when={plan()} fallback={<Show when={darf('vorgang', 'lesen')}><Kachel titel="Bauzeitenplan" app="bauzeitenplan"><span class="still-text">Noch kein Bauzeitenplan – mit dem Assistenten in einer Minute angelegt.</span></Kachel></Show>}>{(pl) => (
          <Kachel titel={`Bauzeitenplan · ${pl().version}`} app="bauzeitenplan">
            <span class="still-text">{pl().n} Leistungen · Ende {kurz(pl().ende)}</span>
            <h4>Läuft gerade</h4>
            <For each={pl().laeuft.slice(0, 4)} fallback={<span class="still-text">nichts</span>}>{(z) => <span class="pk-zeile"><i style={{ background: z.farbe }} />{z.name}<em>bis {kurz(z.termin.ende)}</em></span>}</For>
            <Show when={pl().bald.length}><h4>Beginnt in 7 Tagen</h4><For each={pl().bald.slice(0, 3)}>{(z) => <span class="pk-zeile"><i style={{ background: z.farbe }} />{z.name}<em>ab {kurz(z.termin.anfang)}</em></span>}</For></Show>
          </Kachel>
        )}</Show>
        <Show when={tagebuch()}>{(t) => (
          <>
            <Kachel titel="Bautagebuch" app="bautagebuch">
              <span class="still-text">{t().anzahl ? `${t().anzahl} Berichte · zuletzt Nr. ${t().letzter!.werte.nummer ?? ''} vom ${kurz(String(t().letzter!.werte.datum ?? ''))}` : 'Noch keine Tagesberichte.'}</span>
              <Show when={t().letzter && String(t().letzter!.werte.datum) < heute}><span class="pk-hinweis">Heute noch kein Bericht</span></Show>
            </Kachel>
          </>
        )}</Show>
      </div>
    </section>
  );
}
