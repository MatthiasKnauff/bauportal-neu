// Adressen: einen vorhandenen Kontakt mit Strg+V ergänzen (Entscheidung 18.12.2026, Mock „Adressen ergänzen mit Strg+V“). In der gewählten
// Karte eingefügter Text (Mail-Signatur, Impressum) – was neu ist, steht rot: gefüllt, ersetzt (alt durchgestrichen daneben) oder als weiterer
// Kontaktweg dazu; eine weitere Person; was nicht zugeordnet ist, liegt als Kärtchen unten und lässt sich per Drag & Drop in jedes Feld ziehen.
// „Übernehmen“ schreibt alles Rote in einem Schritt (Rückgängig), „Verwerfen“ lässt den Kontakt, wie er war. Die Rechnung: kern/kontaktergaenzen.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { kontaktTeile } from '../kern/kontaktlesen';
import { EINMAL, ERGAENZ_FELDER, MEHRFACH, ergaenzung, type ErgaenzFeld, type Ergaenzung } from '../kern/kontaktergaenzen';
import { Dialog } from './baukasten/dialog';
import { Kreuz } from './baukasten/kreuz';
import { ausfuehrenMehrere, lebende, rueckgaengig, sicht } from './unterbau/abgleich';
import { modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const [offen, setOffen] = createSignal<{ kontakt: Zeile; e: Ergaenzung } | null>(null);

/** Text (oder gelesenes Bild) in der Karte eines Kontakts eingefügt: false, wenn nichts darin steckt, das ihn ergänzt. */
export function kontaktErgaenzen(id: string, text: string): boolean {
  const k = sicht.kontakt?.[id];
  if (!k || k.geloescht) return false;
  const { v, rest } = kontaktTeile(text);
  const wege = lebende('kontaktweg').filter((x) => x.werte.kontakt === id).flatMap((x) => [x.werte.wert, x.werte.telefon, x.werte.mobil, x.werte.email].map((w) => String(w ?? '')).filter(Boolean));
  const e = ergaenzung(k.werte, v, rest, wege);
  if (!Object.keys(e.neu).length && !e.dazu.length && !e.person && !e.rest.length) { hinweis('Im eingefügten Text steht nichts, was diesen Kontakt ergänzt.'); return true; }
  setOffen({ kontakt: k, e });
  return true;
}

type Quelle = { von: 'neu'; feld: ErgaenzFeld } | { von: 'dazu'; i: number } | { von: 'rest'; i: number };

export function KontaktErgaenzenFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(o) => <Fenster kontakt={o.kontakt} start={o.e} />}</Show>;
}

function Fenster(p: { kontakt: Zeile; start: Ergaenzung }): JSX.Element {
  const [e, setE] = createSignal<Ergaenzung>(structuredClone(p.start));
  const [ziel, setZiel] = createSignal<ErgaenzFeld | null>(null);
  const m = modell('kontakt'), titel = (f: ErgaenzFeld) => m.felder.find((x) => x.name === f)?.titel ?? f;
  const alt = (f: ErgaenzFeld) => String(p.kontakt.werte[f] ?? '');
  const zu = () => setOffen(null);
  let gezogen: Quelle | null = null;
  // aus der Quelle nehmen: der Wert und die Ergänzung ohne ihn
  const nehmen = (x: Ergaenzung, q: Quelle): [string, Ergaenzung] => {
    if (q.von === 'neu') { const { [q.feld]: w, ...neu } = x.neu; return [w ?? '', { ...x, neu }]; }
    if (q.von === 'dazu') return [x.dazu[q.i]!.wert, { ...x, dazu: x.dazu.filter((_, i) => i !== q.i) }];
    return [x.rest[q.i]!, { ...x, rest: x.rest.filter((_, i) => i !== q.i) }];
  };
  // in ein Feld legen: Notiz hängt an; ein Feld für mehrere mit Wert → weiterer Kontaktweg; sonst ersetzt – was dort rot stand, geht zu den Kärtchen
  const ablegen = (f: ErgaenzFeld) => {
    const q = gezogen; gezogen = null; setZiel(null);
    if (!q || (q.von === 'neu' && q.feld === f)) return;
    const [w, ohne] = nehmen(e(), q); if (!w) return;
    if (f === 'notiz') { setE({ ...ohne, neu: { ...ohne.neu, notiz: [ohne.neu.notiz, w].filter(Boolean).join('\n') } }); return; }
    if (MEHRFACH.includes(f) && alt(f) && !ohne.neu[f]) { setE({ ...ohne, dazu: [...ohne.dazu, { feld: f as 'telefon' | 'mobil' | 'email', wert: w }] }); return; }
    const vorher = ohne.neu[f];
    setE({ ...ohne, neu: { ...ohne.neu, [f]: w }, rest: vorher ? [...ohne.rest, vorher] : ohne.rest });
  };
  const weg = (q: Quelle) => setE(nehmen(e(), q)[1]);
  const kaertchen = (q: Quelle, text: string, plus = false) => (
    <span class="ke-karte" draggable={true} title="Per Drag & Drop in ein anderes Feld ziehen" onDragStart={(ev) => { gezogen = q; ev.dataTransfer?.setData('text/plain', text); }}>
      {plus ? '＋ ' : ''}{text}<Kreuz titel="Weglassen" onZu={() => weg(q)} /></span>);
  const anzahl = () => Object.keys(e().neu).length + e().dazu.length + (e().person ? 1 : 0);
  const uebernehmen = () => {
    const x = e(), id = p.kontakt.id, befehle: Vorlage[] = [];
    const werte = { ...x.neu, ...(x.neu.notiz ? { notiz: [alt('notiz'), x.neu.notiz].filter(Boolean).join('\n') } : {}) };
    if (Object.keys(werte).length) befehle.push({ objekt: 'kontakt', art: 'aendern', objektId: id, werte });
    for (const d of x.dazu) befehle.push({ objekt: 'kontaktweg', art: 'anlegen', objektId: neueKennung(), werte: { kontakt: id, art: d.feld === 'email' ? 'email' : 'telefon', wert: d.wert, ...(d.feld === 'mobil' ? { bezeichnung: 'Mobil' } : {}) } });
    if (x.person) befehle.push({ objekt: 'kontaktweg', art: 'anlegen', objektId: neueKennung(), werte: { kontakt: id, art: 'person', wert: x.person.name, anrede: x.person.anrede || '',
      bezeichnung: x.person.funktion || null, telefon: x.person.telefon || null, mobil: x.person.mobil || null, email: x.person.email || null } });
    if (befehle.length) { ausfuehrenMehrere(befehle, `„${String(p.kontakt.werte.name ?? '')}“ ergänzt`); hinweis(`„${String(p.kontakt.werte.name ?? '')}“ ergänzt.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); }
    zu();
  };
  return (
    <Dialog titel={`„${String(p.kontakt.werte.name ?? 'Kontakt')}“ ergänzen`} unter="Aus dem eingefügten Text – rot ist neu und noch nicht gespeichert" breite={640} onAbbrechen={zu}
      knoepfe={<><button type="button" class="knopf" onClick={zu}>Verwerfen</button><button type="button" class="knopf haupt" disabled={!anzahl()} onClick={uebernehmen}>Übernehmen</button></>}>
      <div class="ke-felder">
        <For each={[...ERGAENZ_FELDER]}>{(f) => (
          <div class="ke-feld" classList={{ ziel: ziel() === f }} onDragOver={(ev) => { if (gezogen) { ev.preventDefault(); setZiel(f); } }} onDragLeave={() => setZiel(null)} onDrop={(ev) => { ev.preventDefault(); ablegen(f); }}>
            <span class="ke-titel">{titel(f)}</span>
            <span class="ke-wert">
              <Show when={alt(f)}><span classList={{ 'ke-alt': !!e().neu[f] && EINMAL.includes(f) }}>{alt(f)}</span></Show>
              <Show when={e().neu[f]}>{(w) => kaertchen({ von: 'neu', feld: f }, w())}</Show>
              <For each={e().dazu.map((d, i) => ({ d, i })).filter((x) => x.d.feld === f)}>{(x) => kaertchen({ von: 'dazu', i: x.i }, x.d.wert, true)}</For>
            </span>
          </div>)}</For>
      </div>
      <Show when={e().person}>{(pp) => (
        <div class="ke-person"><b>Weitere Person</b> <span class="ke-neu">{[pp().anrede, pp().name].filter(Boolean).join(' ')}{pp().funktion ? ` · ${pp().funktion}` : ''}{[pp().telefon, pp().mobil, pp().email].filter(Boolean).map((w) => ` · ${w}`).join('')}</span>
          <Kreuz titel="Keine weitere Person" onZu={() => setE({ ...e(), person: null })} /></div>)}</Show>
      <Show when={e().rest.length}>
        <div class="ke-rest"><b>Nicht zugeordnet – per Drag &amp; Drop in ein Feld ziehen</b>
          <div><For each={e().rest}>{(t, i) => kaertchen({ von: 'rest', i: i() }, t)}</For></div></div>
      </Show>
    </Dialog>
  );
}
