// Eingabe von Hand ins Gebäudemodell (Entscheidung 37; Entwurf zur Bedienung, entschieden am 23.12.2026): Was in einer Liste oder Karte an
// einem Baustein eingetragen wird, geht als Aussage mit Beleg an den Server – das Feld errechnet danach das Programm. Welcher Beleg gilt, ist
// je Projekt gewählt („Eingaben gelten als …“); ist keiner gewählt, geht bei der ersten Eingabe die Karte „Woher weißt du das?“ auf.
// Die Übersetzung selbst ist reine Rechnung (module/gebaeudewissen/eingabe.ts); hier hängt sie an den Stellschrauben des Abgleichs.
import { For, Show, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { aussagenAusZeilen, belegeAusZeilen, type Zustand } from '../module/gebaeudewissen/aussagen';
import { beziehungenAlsAussagen, darstellung } from '../module/gebaeudewissen/darstellung';
import { alsAussagen, istEingabe } from '../module/gebaeudewissen/eingabe';
import { METHODEN, STUFEN } from '../module/gebaeudemodell/wissenmodell';
import { ableitenMit, ausfuehren, ausfuehrenMehrere, eingabeUebersetzen, lebende, sicht } from './unterbau/abgleich';
import { neueKennung, zustand } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { Dialog } from './baukasten/dialog';

const modellVon = (name: string) => zustand()?.module.flatMap((m) => m.objekte).find((m) => m.name === name);

// ---------- der gewählte Beleg je Projekt und der gewählte Zustand ----------
const [vorgaben, setVorgaben] = createSignal<Record<string, string>>(holen('bp_gm_beleg', {}));
/** Die Belege eines Projekts, die ein Mensch wählen kann – nicht die, die das Programm selbst führt (Bibliotheken, eingelesene Dateien). */
export const waehlbareBelege = (projekt: string): Zeile[] => lebende('beleg').filter((b) => b.werte.projekt === projekt && !b.werte.kennung);
/** „Eingaben gelten als …“: der gewählte Beleg des Projekts – nur, wenn es ihn noch gibt. */
export const belegVorgabe = (projekt: string): string | null => { const id = vorgaben()[projekt], b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? id! : null; };
export function setBelegVorgabe(projekt: string, beleg: string | null): void {
  const neu = { ...vorgaben() }; if (beleg) neu[projekt] = beleg; else delete neu[projekt];
  setVorgaben(neu); merken('bp_gm_beleg', neu);
}
const [zustandRoh, setZustandRoh] = createSignal<Zustand>(holen('bp_gm_zustand', 'ziel'));
/** Der über den Listen gewählte Zustand – beim Öffnen der zuletzt gewählte. */
export const gewaehlterZustand = zustandRoh;
export function setGewaehlterZustand(z: Zustand): void { setZustandRoh(z); merken('bp_gm_zustand', z); }

// ---------- „Woher weißt du das?“ ----------
const [frage, setFrage] = createSignal<{ projekt: string; danach?: () => void } | null>(null);
/** Die Karte zum Wählen oder Anlegen des Belegs – `danach` läuft mit dem gewählten Beleg (die Eingabe, die darauf gewartet hat). */
export const belegWaehlen = (projekt: string, danach?: () => void) => setFrage({ projekt, danach });

function Fenster(p: { projekt: string; danach?: () => void }) {
  const belege = () => waehlbareBelege(p.projekt);
  const [wahl, setWahl] = createSignal<string>(belegVorgabe(p.projekt) ?? (belege().length ? belege()[0]!.id : 'neu'));
  const [quelle, setQuelle] = createSignal(''), [methode, setMethode] = createSignal('gemessen'), [stufe, setStufe] = createSignal('A');
  const zu = () => setFrage(null);
  const ok = () => {
    let id = wahl();
    if (id === 'neu') {
      if (!quelle().trim()) { hinweis('Bitte die Quelle nennen – z. B. „Ortstermin 14.12.“ oder „Grundriss EG, Index C“.', { art: 'fehler' }); return; }
      id = neueKennung();
      ausfuehren({ objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt: p.projekt, quelle: quelle().trim(), methode: methode(), stufe: stufe() } }, `Beleg „${quelle().trim()}“ angelegt`);
    }
    setBelegVorgabe(p.projekt, id); zu(); p.danach?.();
  };
  const stufeVon = (b: Zeile) => String(b.werte.stufe ?? '');
  return (
    <Dialog titel="Woher weißt du das?" onAbbrechen={zu} geaendert={() => wahl() === 'neu' && !!quelle().trim()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
      <p class="still-text">Jeder Wert im Gebäudemodell trägt seinen Beleg. Was du einträgst, gilt als gesagt von der Quelle, die du hier wählst – bis du eine andere wählst.</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Beleg">
        <For each={belege()}>{(b) => (
          <button type="button" role="radio" class="beleg-karte" aria-checked={wahl() === b.id} classList={{ aktiv: wahl() === b.id }} onClick={() => setWahl(b.id)}>
            <span class={`belegstufe stufe-${stufeVon(b).toLowerCase()}`}>{stufeVon(b)}</span><span>{String(b.werte.quelle ?? '')}</span>
            <small>{METHODEN.find((m) => m.wert === b.werte.methode)?.titel ?? ''}</small>
          </button>
        )}</For>
        <button type="button" role="radio" class="beleg-karte" aria-checked={wahl() === 'neu'} classList={{ aktiv: wahl() === 'neu' }} onClick={() => setWahl('neu')}>
          <span class="beleg-plus">＋</span><span>Neuer Beleg</span>
        </button>
      </div>
      <Show when={wahl() === 'neu'}>
        <div class="beleg-neu">
          <label>Quelle<input type="text" value={quelle()} placeholder="z. B. Ortstermin 14.12." onInput={(e) => setQuelle(e.currentTarget.value)} /></label>
          <div><span class="feld-titel">Wie ermittelt</span>
            <div class="chips" role="radiogroup" aria-label="Wie ermittelt"><For each={METHODEN.filter((m) => !['berechnet', 'statistik', 'annahme'].includes(m.wert))}>{(m) =>
              <button type="button" role="radio" class="chip" aria-checked={methode() === m.wert} classList={{ aktiv: methode() === m.wert }} onClick={() => setMethode(m.wert)}>{m.titel}</button>}</For></div></div>
          <div><span class="feld-titel">Belegstufe</span>
            <div class="chips" role="radiogroup" aria-label="Belegstufe"><For each={STUFEN}>{(s) =>
              <button type="button" role="radio" class="chip" aria-checked={stufe() === s.wert} classList={{ aktiv: stufe() === s.wert }} onClick={() => setStufe(s.wert)}>{s.titel}</button>}</For></div></div>
        </div>
      </Show>
    </Dialog>
  );
}
/** „Eingaben gelten als …“: zeigt den gewählten Beleg des Projekts und öffnet die Wahl. */
export function BelegVorgabe(p: { projekt: string }) {
  const b = () => { const id = belegVorgabe(p.projekt); return id ? sicht.beleg?.[id] : undefined; };
  return <div class="beleg-vorgabe">
    <span class="still-text klein-text">Eingaben gelten als</span>
    <button type="button" class="knopf klein" title="Woher weißt du, was du einträgst? Jeder Wert im Gebäudemodell trägt seinen Beleg." onClick={() => belegWaehlen(p.projekt)}>
      <Show when={b()} fallback="Beleg wählen …">{(z) => <><span class={`belegstufe stufe-${String(z().werte.stufe ?? '').toLowerCase()}`}>{String(z().werte.stufe ?? '')}</span> {String(z().werte.quelle ?? '')} ▾</>}</Show>
    </button>
  </div>;
}
export function BelegFrageFenster() { return <Show when={frage()} keyed>{(f) => <Fenster projekt={f.projekt} danach={f.danach} />}</Show>; }

// ---------- die Stellschrauben des Abgleichs ----------
const aussagenAn = (traeger: string) => lebende('angabe').filter((z) => z.werte.traeger === traeger);
const beziehungenVon = (von: string) => lebende('beziehung').filter((z) => z.werte.von === von);

/** Einmal beim Start: Eingaben am Gebäudemodell werden Aussagen; die Anzeige folgt sofort. */
export function gebaeudeeingabeStarten(): void {
  eingabeUebersetzen((vs: Vorlage[], titel: string) => {
    const zeile = (v: Vorlage) => sicht[v.objekt]?.[v.objektId];
    const treffer = vs.filter((v) => istEingabe(modellVon(v.objekt), v, zeile(v)));
    if (!treffer.length) return vs;
    const projekt = String(treffer[0]!.werte?.projekt ?? zeile(treffer[0]!)?.werte.projekt ?? '');
    const beleg = belegVorgabe(projekt);
    if (!beleg) { belegWaehlen(projekt, () => ausfuehrenMehrere(vs, titel)); return null; }
    const hinweise: string[] = [];
    const aus = vs.flatMap((v) => {
      const m = modellVon(v.objekt);
      if (!istEingabe(m, v, zeile(v))) return [v];
      const r = alsAussagen(m, v, { zeile: (o, id) => sicht[o]?.[id], aussagen: aussagenAn, beziehungen: beziehungenVon, quelle: (id) => String(sicht.beleg?.[id]?.werte.quelle ?? ''), neueKennung }, { beleg, zustand: gewaehlterZustand() });
      hinweise.push(...r.hinweise);
      return r.befehle;
    });
    for (const h of hinweise) hinweis(h);
    return aus;
  });
  ableitenMit({
    ziel: (objekt, w) => (objekt === 'angabe' ? (w.traeger && w.traeger_art ? [String(w.traeger_art), String(w.traeger)] : null) : objekt === 'beziehung' ? (w.von && w.von_art ? [String(w.von_art), String(w.von)] : null) : null),
    rechnen(objekt, z) {
      const m = modellVon(objekt);
      if (!m) return z;
      const paare = (l: Zeile[]) => l.map((x) => ({ id: x.id, werte: x.werte as Werte })), belege = belegeAusZeilen(paare(lebende('beleg')));
      const soll = darstellung(m, z.id, [...aussagenAusZeilen(paare(aussagenAn(z.id)), belege), ...beziehungenAlsAussagen(m, paare(beziehungenVon(z.id)), belege)]);
      const werte = { ...z.werte }, beleg = { ...(z.beleg ?? {}) }, herkunft = { ...(z.herkunft ?? {}) };
      for (const f of m.felder) {
        if (!f.errechnet) continue;
        const s = soll.get(f.name);
        if (s) { werte[f.name] = s.wert; herkunft[f.name] = 'aussage'; if (s.beleg) beleg[f.name] = s.beleg; else delete beleg[f.name]; }
        else if (herkunft[f.name] === 'aussage') { werte[f.name] = f.art === 'zahl' || f.art === 'verweis' ? null : f.art === 'ja_nein' ? false : ''; delete beleg[f.name]; }
      }
      return { ...z, werte, herkunft, beleg };
    },
  });
}
