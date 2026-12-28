// Leistungskatalog → Abhängigkeiten (wie im bisherigen Bauportal): eine Leistung steht in der Mitte (Richtdauer, Art), links
// ihre Vorgänger, rechts ihre Nachfolger; Klick auf eine Kiste holt sie in die Mitte. „＋ Vorgänger …“ / „＋ Nachfolger …“
// oder eine Leistung aus der Katalogspalte (erste Spalte, vom Suchfeld oben gefiltert) auf eine Seite ziehen = neue Abhängigkeit; ✕ löst sie; Klick auf den Pfeil
// wechselt Ende → Anfang / Anfang → Anfang, daneben der Abstand. Kreise lehnt die Ansicht ab. Darunter die Probe: die
// Bauzeit des gewählten Projekts, aus seinem Gebäudemodell gerechnet, mit dem Katalog, wie er jetzt ist – und wie er beim Öffnen war.
// Neu geschrieben; gespeichert wird in „folgt auf“ der Leistung (dieselbe Schreibweise, die der Terminplan liest).
import { For, Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { mengeText } from '../kern/werttext';
import type { Mitte } from './baukasten/anpassung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausfuehren } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { projektId } from './projekt';
import { tageAusModell } from './planmodell';

type Art = 'ea' | 'aa';
interface Bezug { id: string; art: Art; abstand: number }
const kennung = (z: Zeile) => String(z.werte.kennung || '') || `eigen:${String(z.werte.name ?? '')}`;
const lesen = (w: unknown): Bezug[] => String(w ?? '').split(/\s+/).filter(Boolean).map((x) => {
  const [id, art, ab] = x.split(':');
  return { id: id!, art: ['ss', 'aa'].includes((art ?? '').toLowerCase()) ? 'aa' : 'ea', abstand: Number(ab ?? 0) || 0 };
});
const schreiben = (l: Bezug[]) => l.map((b) => (b.art === 'ea' && !b.abstand ? b.id : `${b.id}:${b.art}${b.abstand ? `:${b.abstand}` : ''}`)).join(' ');
const PFEIL: Record<Art, string> = { ea: 'Ende → Anfang', aa: 'Anfang → Anfang' };

/** Erste Spalte der Mitte (Entscheidung 02.12.2026, Variante A): alle Leistungen nach Abschnitt, gefiltert vom Suchfeld darüber (Matthias 03.12.: die Suche gehört zum Katalog) –
 *  anklicken holt sie in die Mitte, per Drag & Drop auf eine Seite verknüpft. */
function KatalogListe(p: Mitte) {
  const gefiltert = () => p.zeilen().length < p.alle().length;
  const gruppen = createMemo(() => {
    const g = new Map<string, Zeile[]>();
    for (const z of [...p.zeilen()].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0))) {
      const a = String(z.werte.abschnitt || 'ohne Abschnitt'); (g.get(a) ?? g.set(a, []).get(a)!).push(z);
    }
    return [...g];
  });
  return (
    <section class="kn-seite kn-liste" aria-label="Leistungskatalog">
      <h3>Leistungskatalog</h3>
      <div class="kn-suche">{p.suchfeld?.()}</div>
      <p class="still-text klein-text">per Drag & Drop auf eine Seite = Abhängigkeit</p>
      <Show when={gruppen().length} fallback={<p class="still-text klein-text">Keine Leistung passt zur Suche.</p>}>
        <For each={gruppen()}>{([titel, l]) => (
          <details open={gefiltert() || l.some((z) => z.id === p.gewaehlt())}>
            <summary><b>{titel}</b> <span class="still-text">{l.length}</span></summary>
            <For each={l}>{(z) => (
              <button type="button" class="kn-eintrag" classList={{ aktiv: z.id === p.gewaehlt() }} draggable={true}
                onDragStart={(e) => { e.dataTransfer!.setData('text/plain', z.id); e.dataTransfer!.effectAllowed = 'link'; }} onClick={() => p.onWahl(z.id)}>{String(z.werte.name ?? '')}</button>
            )}</For>
          </details>
        )}</For>
      </Show>
    </section>
  );
}

/** Mitte: Vorgänger | Leistung | Nachfolger; die Probe direkt unter der Leistung – beide bleiben stehen, wenn die Listen daneben lang sind. */
export function KatalogNetz(p: Mitte) {
  const schreibenDarf = () => darf('leistungsvorlage', 'schreiben');
  const nachKennung = createMemo(() => new Map(p.alle().map((z) => [kennung(z), z])));
  const mitte = createMemo(() => p.alle().find((z) => z.id === p.gewaehlt()) ?? [...p.alle()].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0))[0]);
  const vor = createMemo(() => (mitte() ? lesen(mitte()!.werte.vorgaenger).filter((b) => nachKennung().has(b.id)) : []));
  const nach = createMemo(() => { const m = mitte(); if (!m) return []; const k = kennung(m); return p.alle().flatMap((z) => lesen(z.werte.vorgaenger).filter((b) => b.id === k).map((b) => ({ z, b }))); });
  // liegt „ziel“ vor „id“? Dann gäbe ein Pfeil id → ziel einen Kreis
  const vorfahr = (id: string, ziel: string, gesehen = new Set<string>()): boolean => {
    if (id === ziel) return true;
    if (gesehen.has(id)) return false; gesehen.add(id);
    const z = nachKennung().get(id);
    return !!z && lesen(z.werte.vorgaenger).some((b) => vorfahr(b.id, ziel, gesehen));
  };
  const setzen = (z: Zeile, l: Bezug[], titel: string) => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: z.id, werte: { vorgaenger: schreiben(l) } }, titel);
  const name = (z: Zeile | undefined) => String(z?.werte.name ?? '');
  /** neuer Pfeil von → nach (beides Leistungen) */
  const verbinden = (vonZ: Zeile, nachZ: Zeile) => {
    const v = kennung(vonZ), n = kennung(nachZ), l = lesen(nachZ.werte.vorgaenger);
    if (v === n || l.some((b) => b.id === v)) return;
    if (vorfahr(v, n)) { hinweis(`„${name(nachZ)}“ liegt schon vor „${name(vonZ)}“ – das gäbe einen Kreis.`, { art: 'fehler' }); return; }
    setzen(nachZ, [...l, { id: v, art: 'ea', abstand: 0 }], `„${name(vonZ)}“ vor „${name(nachZ)}“`);
  };
  const loesen = (nachZ: Zeile, id: string) => setzen(nachZ, lesen(nachZ.werte.vorgaenger).filter((b) => b.id !== id), `Abhängigkeit von „${name(nachZ)}“ gelöst`);
  const aendern = (nachZ: Zeile, id: string, w: Partial<Bezug>) => setzen(nachZ, lesen(nachZ.werte.vorgaenger).map((b) => (b.id === id ? { ...b, ...w } : b)), `Abhängigkeit von „${name(nachZ)}“ geändert`);
  const fallen = (e: DragEvent, seite: 'vor' | 'nach') => {
    e.preventDefault();
    const z = p.alle().find((x) => x.id === e.dataTransfer?.getData('text/plain')), m = mitte();
    if (!z || !m || !schreibenDarf()) return;
    if (seite === 'vor') verbinden(z, m); else verbinden(m, z);
  };
  const optionen = () => p.alle().filter((z) => z.id !== mitte()?.id).map((z) => ({ wert: z.id, titel: name(z) })).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  const art = (z: Zeile) => (z.werte.meilenstein ? 'Meilenstein' : z.werte.wartezeit ? 'Wartezeit' : '');

  const Kiste = (q: { z: Zeile; b: Bezug; ziel: Zeile; id: string }) => (
    <div class="kn-bezug">
      <div class="kn-pfeil">
        <button type="button" class="knopf mini still" disabled={!schreibenDarf()} title="Klick: Ende → Anfang ↔ Anfang → Anfang" onClick={() => aendern(q.ziel, q.id, { art: q.b.art === 'ea' ? 'aa' : 'ea' })}>{PFEIL[q.b.art]} ↓</button>
        <label class="kn-abstand" title="Abstand in Arbeitstagen">+<input type="number" value={q.b.abstand} disabled={!schreibenDarf()} aria-label="Abstand in Arbeitstagen"
          onChange={(e) => aendern(q.ziel, q.id, { abstand: Number(e.currentTarget.value) || 0 })} /> AT</label>
      </div>
      <div class="kn-kiste" role="button" tabindex="0" onClick={() => p.onWahl(q.z.id)} onKeyDown={(e) => { if (e.key === 'Enter') p.onWahl(q.z.id); }}>
        <b>{name(q.z)}</b>
        <small>{[q.z.werte.gewerk, art(q.z), `${mengeText(q.z.werte.dauer ?? 0)} AT`].filter(Boolean).join(' · ')}</small>
        <Show when={schreibenDarf()}><button type="button" class="kn-weg" aria-label="Abhängigkeit lösen" title="Abhängigkeit lösen" onClick={(e) => { e.stopPropagation(); loesen(q.ziel, q.id); }}>✕</button></Show>
      </div>
    </div>
  );

  // Probe: Gesamtbauzeit mit dem Katalog jetzt – und wie er beim Öffnen war
  const jetzt = createMemo(() => tageAusModell(projektId() ?? ''));
  const anfang = new Map<string, number>();
  const vorher = () => { const k = projektId() ?? '', j = jetzt(); if (j !== null && !anfang.has(k)) anfang.set(k, j); return anfang.get(k) ?? null; };

  return (
    <div class="kn">
      <Show when={mitte()} fallback={<p class="still-text">Der Leistungskatalog ist leer.</p>}>{(m) => (
        <div class="kn-spalten">
          <KatalogListe {...p} />
          <section class="kn-seite" onDragOver={(e) => e.preventDefault()} onDrop={(e) => fallen(e, 'vor')} aria-label="Vorgänger">
            <h3>Vorgänger</h3>
            <For each={vor()}>{(b) => <Kiste z={nachKennung().get(b.id)!} b={b} ziel={m()} id={b.id} />}</For>
            <Show when={schreibenDarf()}><Auswahlliste titel="Vorgänger hinzufügen" platzhalter="＋ Vorgänger …" wert={null} optionen={optionen()}
              onWert={(id) => { const z = p.alle().find((x) => x.id === id); if (z) verbinden(z, m()); }} /></Show>
          </section>
          <div class="kn-mittelspalte">
            <section class="kn-mitte">
              <h3>{name(m())}</h3>
              <p class="still-text klein-text">{[m().werte.abschnitt, m().werte.gewerk].filter(Boolean).join(' · ')}</p>
              <label class="kn-feld">Richtdauer <input type="number" min="0" value={Number(m().werte.dauer ?? 0)} disabled={!schreibenDarf()} aria-label="Richtdauer in Arbeitstagen"
                onChange={(e) => ausfuehren({ objekt: 'leistungsvorlage', art: 'aendern', objektId: m().id, werte: { dauer: Number(e.currentTarget.value) || 0 } }, `Richtdauer von „${name(m())}“`)} /> AT</label>
              <p class="still-text klein-text">Gilt für Leistungen, die nicht im Gebäudemodell stehen. Was dort steht, dauert so lange, wie die Stunden seiner Positionen sagen.</p>
            </section>
            <Show when={jetzt() !== null}><div class="kn-probe"><b>Probe an diesem Projekt</b>
              <span>Bauzeit <b>{jetzt()} Arbeitstage</b><Show when={vorher() !== null && vorher() !== jetzt()}> (vorher {vorher()})</Show></span></div></Show>
          </div>
          <section class="kn-seite" onDragOver={(e) => e.preventDefault()} onDrop={(e) => fallen(e, 'nach')} aria-label="Nachfolger">
            <h3>Nachfolger</h3>
            <For each={nach()}>{(x) => <Kiste z={x.z} b={x.b} ziel={x.z} id={kennung(m())} />}</For>
            <Show when={schreibenDarf()}><Auswahlliste titel="Nachfolger hinzufügen" platzhalter="＋ Nachfolger …" wert={null} optionen={optionen()}
              onWert={(id) => { const z = p.alle().find((x) => x.id === id); if (z) verbinden(m(), z); }} /></Show>
          </section>
        </div>
      )}</Show>
    </div>
  );
}
