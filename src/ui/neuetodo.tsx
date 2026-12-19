// Neue To-do (Wunsch 05.12.2026): ein kleines Fenster für alle Wege – ＋ neben „Meine To-dos“, ＋ am Projektkasten, Menüleiste „Aufgabe“
// und „Neu …“ → Aufgabe. Oben das Projekt (ab Werk das aktuelle, wählbar), darunter was zu tun ist; Abbrechen · OK.
import { Show, createSignal, type JSX } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, lebende } from './unterbau/abgleich';
import { ich, neueKennung } from './unterbau/api';
import { springeZu } from './sprung';
import { FeldEingabe } from './baukasten/feld';

const [offen, setOffen] = createSignal<{ projekt: string | null } | null>(null);
/** Das Fenster öffnen – projekt: vorgewählt (z. B. das aktuelle oder das des Kastens). */
export const neueTodoOeffnen = (projekt: string | null) => setOffen({ projekt });

/** Projekte zur Wahl (wie oben in der Kopfleiste): laufende, nach Nummer – auf Wunsch mit „ohne Projekt“. */
export const projektOptionen = (ohne: boolean) => [...(ohne ? [{ wert: '', titel: 'ohne Projekt' }] : []), ...lebende('projekt').filter((x) => x.werte.status !== 'archiviert')
  .map((x) => ({ wert: x.id, titel: [x.werte.nummer, x.werte.name].filter(Boolean).join(' · ') })).sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true }))];

export function NeueTodoFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(o) => <NeueTodo projekt={o.projekt} onZu={() => setOffen(null)} />}</Show>;
}

function NeueTodo(p: { projekt: string | null; onZu: () => void }): JSX.Element {
  const [titel, setTitel] = createSignal(''), [projekt, setProjekt] = createSignal(p.projekt ?? '');
  const ok = () => {
    const t = titel().trim(); if (!t) return;
    const id = neueKennung(), pr = projekt() || null;
    ausfuehren({ objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: t, von: ich().id, personen: ich().id, projekt: pr } }, 'To-do anlegen');
    p.onZu(); springeZu('aufgabe', id, { projekt: pr, modul: 'post', ansicht: 'offen' });
  };
  return (
    <Dialog titel="Neue To-do" breite={440} onAbbrechen={p.onZu} geaendert={() => !!titel().trim()}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!titel().trim()} onClick={ok}>OK</button></>}>
      <div class="formular">
        <FeldEingabe feld={{ name: 'projekt', titel: 'Projekt', art: 'auswahl', alsListe: true, optionen: projektOptionen(true) }} wert={projekt()} onWert={(w) => setProjekt(String(w))} />
        <div class="feld"><label for="neue-todo">Was ist zu tun?</label><input id="neue-todo" autofocus placeholder="z. B. „Statik nachfordern“" value={titel()} onInput={(e) => setTitel(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }} /></div>
      </div>
    </Dialog>
  );
}
