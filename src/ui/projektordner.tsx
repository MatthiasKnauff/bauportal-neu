// Projektordner nach der Projektvorlage des Büros (wie bisher): nach „Anlegen“ eines Projekts fragt ein Fenster, ob der Ordner auf
// dem Dateiserver nach der Vorlage angelegt werden soll; liegen dort schon lose Dateien, steht je Datei ein Vorschlag, wohin sie gehört.
// Gibt es den Ordner schon mit Unterordnern, wird er nur zugeordnet. Ist die Ablage nicht eingerichtet, passiert nichts.
// Der Testserver liest die Ablage nur – er sagt das im Fenster und legt nichts an. Server: server/ablage.ts (/api/ablage/projektordner).
import { For, Show, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausfuehren, beimServer, sicht } from './unterbau/abgleich';
import { ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { darf } from './unterbau/api';
import type { Knopf } from './baukasten/menueleiste';

interface Stand { zustand: 'neu' | 'leer' | 'dateien' | 'fertig' | 'ohne_vorlage'; pfad: string; vorlage: string; ordner: string[]; dateien: { name: string; ziel: string }[]; testserver: boolean; zugeordnet: boolean }

const [offen, setOffen] = createSignal<{ projekt: string; stand: Stand } | null>(null);
const name = (id: string) => String(sicht.projekt?.[id]?.werte.name ?? '');
const zuordnen = (id: string, pfad: string) => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: id, werte: { ordner: pfad } }, `Ordner von „${name(id)}“ zuordnen`);

/** Nach dem Anlegen eines Projekts (Anpassung „nachNeu“, Projektwahl) – oder nachträglich über „Projektordner anlegen …“
 *  (ausdruecklich, 08.12.2026: z. B. war die Ablage beim Anlegen noch nicht erreichbar): fragt den Dateiserver und öffnet bei Bedarf
 *  das Fenster. Nach dem Anlegen passiert ohne Ablage still nichts (wie bisher); auf Zuruf sagt es, warum nicht. */
export async function projektordnerFragen(projekt: string, ausdruecklich = false): Promise<void> {
  await beimServer(projekt);   // erst wenn der Server das neue Projekt kennt
  let s: Stand;
  try { s = await ruf<Stand>(`/api/ablage/projektordner?projekt=${encodeURIComponent(projekt)}`); }
  catch (e) { if (ausdruecklich) fehlerMelden(e); return; }   // Ablage nicht eingerichtet oder nicht erreichbar
  if (s.zustand === 'fertig') {
    if (!s.zugeordnet) { zuordnen(projekt, s.pfad); hinweis(`Den Projektordner „${s.pfad}“ gibt es schon – er ist jetzt zugeordnet.`); }
    else if (ausdruecklich) hinweis(`Das Projekt hat seinen Ordner schon: „${s.pfad}“.`);
    return;
  }
  if (s.zustand === 'ohne_vorlage') {
    if (ausdruecklich) hinweis('In der Freigabe gibt es keine Projektvorlage (Ordner „… Projektvorlage …“ oder Verwaltung → Ablage & Server → Projektvorlage) – den Ordner bitte von Hand anlegen und zuordnen.', { art: 'fehler' });
    return;
  }
  setOffen({ projekt, stand: s });
}

/** Knopf für Pläne & Dateien: solange dem Projekt kein Ordner zugeordnet ist (dieselbe Frage wie nach dem Anlegen). */
export const projektordnerKnopf = (projekt: string | undefined): Knopf[] =>
  (projekt && !String(sicht.projekt?.[projekt]?.werte.ordner ?? '').trim() && darf('projekt', 'schreiben')
    ? [{ titel: 'Projektordner anlegen …', zeichen: 'dateien', gruppe: 'Ansicht', tun: () => void projektordnerFragen(projekt, true) }] : []);

export function ProjektordnerFenster() {
  return <Show when={offen()}>{(o) => <Fenster projekt={o().projekt} stand={o().stand} />}</Show>;
}

function Fenster(p: { projekt: string; stand: Stand }) {
  const s = p.stand, id = p.projekt;   // fest: nach dem Schließen gibt es die Angaben des Fensters nicht mehr
  const [ziele, setZiele] = createSignal<Record<string, string>>(Object.fromEntries(s.dateien.map((d) => [d.name, d.ziel])));
  const [laeuft, setLaeuft] = createSignal(false);
  const kopf = s.zustand === 'neu' ? `Für „${name(id)}“ gibt es auf dem Dateiserver noch keinen Projektordner.`
    : s.zustand === 'leer' ? `Der Projektordner von „${name(id)}“ ist noch leer.`
      : `Im Projektordner von „${name(id)}“ liegen ${s.dateien.length === 1 ? 'eine Datei' : `${s.dateien.length} Dateien`}, aber noch keine Ordner.`;
  const optionen = [{ wert: '', titel: 'bleibt liegen' }, ...s.ordner.map((o) => ({ wert: o, titel: o }))];
  const anlegen = async () => {
    setLaeuft(true);
    try {
      const r = await ruf<{ testserver: boolean; pfad: string; ordner: number; dateien: number; einsortiert: number; fehler: string[] }>('/api/ablage/projektordner',
        { projekt: id, zuordnung: Object.entries(ziele()).filter(([, z]) => z).map(([name, ziel]) => ({ name, ziel })) });
      setOffen(null);
      if (r.testserver) { hinweis('Testserver: Projektordner nicht angelegt (die Ablage wird hier nur gelesen).'); return; }
      if (!sicht.projekt?.[id]?.werte.ordner) zuordnen(id, r.pfad);
      hinweis(`Projektordner angelegt – ${r.ordner} Ordner${r.dateien ? `, ${r.dateien} Datei${r.dateien === 1 ? '' : 'en'} aus der Vorlage` : ''}${r.einsortiert ? `, ${r.einsortiert} einsortiert` : ''}.${r.fehler.length ? ` Hinweise: ${r.fehler.slice(0, 3).join(' · ')}` : ''}`,
        r.fehler.length ? { art: 'fehler' } : {});
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Dialog titel="Projektordner anlegen?" breit onAbbrechen={() => setOffen(null)}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setOffen(null)}>Nicht jetzt</button>
        <button type="button" class="knopf haupt" disabled={laeuft()} onClick={() => void anlegen()}>{laeuft() ? 'legt an …' : 'Anlegen'}</button></>}>
      <p>{kopf} Soll er nach der Projektvorlage des Büros angelegt werden?</p>
      <p class="still-text">Ort: {s.pfad} · Vorlage: {s.vorlage}</p>
      <details class="po-ordner"><summary>{s.ordner.length} Ordner der Vorlage</summary><ul><For each={s.ordner}>{(o) => <li>{o}</li>}</For></ul></details>
      <Show when={s.dateien.length}>
        <p><b>Dateien einsortieren</b> <span class="still-text">– Vorschlag je Datei, änderbar; was nicht passt, bleibt liegen</span></p>
        <div class="po-dateien"><For each={s.dateien}>{(d) => (
          <div class="po-datei"><span title={d.name}>{d.name}</span>
            <Auswahlliste titel={`Ziel für ${d.name}`} optionen={optionen} wert={ziele()[d.name] ?? ''} onWert={(w) => setZiele({ ...ziele(), [d.name]: w ?? '' })} /></div>)}</For></div>
      </Show>
      <Show when={s.testserver}><p class="hinweis-kasten">Testserver: Die Ablage wird nur gelesen – es wird nichts angelegt oder verschoben.</p></Show>
    </Dialog>
  );
}
