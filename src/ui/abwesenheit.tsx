// Abwesenheit zurücknehmen oder löschen (wie bisher, 17.11.2026): Klick auf eine Abwesenheit im Kalender „Mitarbeiter:innen“ – ein Fenster:
// Tage zurückgeben · Ganzen Zeitraum · Löschen (nur Fehleinträge), wen benachrichtigen (vorgeschlagen ist „der andere“), Grund. Vergangene
// Tage ändert nur, wer Urlaub entscheidet. Ausgeführt am Server (server/zeiten.ts), ein Schritt in Rückgängig. Felder: Baustein FeldEingabe.
import { For, Show, createResource, createSignal } from 'solid-js';
import type { Feld, Wert } from '../kern/modell';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { schrittExtern } from './unterbau/abgleich';
import { ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

interface Lage { benutzer: string; name: string; art: string; artText: string; von: string; bis: string; tage: string[]; offen: boolean; ab: string;
  an: { id: string; name: string; rolle: string; vor: boolean }[]; antrag: { status: string; entschieden_von: string } | null }
const [offen, setOffen] = createSignal<{ benutzer: string; tag: string; nachher: () => void } | null>(null);
/** Fenster öffnen – benutzer und tag der angeklickten Abwesenheit; nachher: den Kalender neu lesen */
export const abwesenheitOeffnen = (benutzer: string, tag: string, nachher: () => void) => setOffen({ benutzer, tag, nachher });

const datumLang = (t: string) => new Date(`${t}T12:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const datumKurz = (t: string) => new Date(`${t}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
const zahl = (n: number) => String(n).replace('.', ',');
const STATUS: Record<string, string> = { genehmigt: 'genehmigt', offen: 'beantragt, noch offen' };

export function AbwesenheitFenster() {
  return <Show when={offen()} keyed>{(o) => <Fenster {...o} zu={() => setOffen(null)} />}</Show>;
}

function Fenster(p: { benutzer: string; tag: string; nachher: () => void; zu: () => void }) {
  const [l] = createResource(() => ruf<Lage>(`/api/zeiten/abwesenheit?benutzer=${p.benutzer}&tag=${p.tag}`).catch((e: Error) => { hinweis(e.message, { art: 'fehler' }); p.zu(); return undefined; }));
  const [modus, setModus] = createSignal('');
  const [wahl, setWahl] = createSignal<string[]>([]);
  const [an, setAn] = createSignal<Set<string> | null>(null);
  const [grund, setGrund] = createSignal('');
  const [laeuft, setLaeuft] = createSignal(false);
  const gesperrt = (t: string) => !!l()?.ab && t < l()!.ab;
  // Anfang wie bisher: ein offener Antrag oder ein einzelner Tag → ganzer Zeitraum, sonst Tage ab dem angeklickten
  const m = () => modus() || (l()!.offen || (l()!.tage.length === 1 && !l()!.tage.some(gesperrt)) ? 'ganz' : 'tage');
  const gewaehlt = () => (wahl().length || modus() ? wahl() : l()!.tage.filter((t) => !gesperrt(t) && t >= p.tag));
  const anAn = () => an() ?? new Set(l()!.an.filter((x) => x.vor).map((x) => x.id));
  const faktor = () => (l()!.art === 'urlaub_halb' ? 0.5 : 1);
  const MODUS: Feld = { name: 'modus', titel: 'Was', art: 'auswahl', alsKnoepfe: true, optionen: [] };
  const modi = () => ({ ...MODUS, optionen: [['tage', 'Tage zurückgeben'], ['ganz', 'Ganzen Zeitraum'], ['loeschen', 'Löschen']].filter(([k]) => !(l()!.offen && k === 'tage')).map(([wert, titel]) => ({ wert: wert!, titel: titel! })) });
  const tageFeld = (): Feld => ({ name: 'tage', titel: 'Tage, die zurückgehen', art: 'mehrfach', optionen: l()!.tage.filter((t) => !gesperrt(t)).map((t) => ({ wert: t, titel: datumKurz(t) })) });
  const erklaerung = () => {
    const x = l()!, k = gewaehlt().length * faktor();
    if (m() === 'tage') return `${zahl(k)} Tag${k === 1 ? '' : 'e'}${x.art.startsWith('urlaub') ? ' gehen zurück aufs Urlaubskonto' : ' werden wieder Arbeitstage'}.${x.antrag ? ' Der Antrag bleibt („teilweise zurückgenommen“).' : ''}${x.tage.some(gesperrt) ? ' Vergangene Tage ändert, wer Urlaub entscheidet.' : ''}`;
    if (m() === 'ganz') return x.offen ? 'Der offene Antrag wird zurückgenommen – er bleibt im Verlauf.' : `Alle ${zahl(x.tage.length * faktor())} Tage werden frei.${x.antrag ? ' Der Antrag bleibt als „zurückgezogen“.' : ''}`;
    return `Nur für Fehleinträge: Die Tage werden frei${x.antrag ? ', der Antrag kommt in den Papierkorb.' : '.'}`;
  };
  const knopf = () => (m() === 'tage' ? `${zahl(gewaehlt().length * faktor())} Tag${gewaehlt().length * faktor() === 1 ? '' : 'e'} zurückgeben` : m() === 'ganz' ? 'Zurücknehmen' : 'Löschen');
  const los = async () => {
    const x = l()!; setLaeuft(true);
    const auftrag = { benutzer: x.benutzer, tag: p.tag, aktion: m(), tage: gewaehlt(), an: [...anAn()], grund: grund() };
    const senden = (b: typeof auftrag) => ruf<{ text: string; rueck: unknown }>('/api/zeiten/abwesenheit', b);
    try {
      let r = await senden(auftrag);
      p.zu(); hinweis(`${r.text}${anAn().size ? ' – benachrichtigt' : ''}.`); p.nachher();
      // Wiederholen schickt denselben Auftrag noch einmal, ohne erneut zu benachrichtigen
      schrittExtern(r.text, {
        zurueck: async () => { await ruf('/api/zeiten/abwesenheit/zurueck', r.rueck); p.nachher(); },
        wieder: async () => { r = await senden({ ...auftrag, an: [] }); p.nachher(); },
      });
    } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } finally { setLaeuft(false); }
  };
  return (
    <Show when={l()}>{(x) => (
      <Dialog titel={`${x().artText} · ${x().name}`} unter={`${x().von === x().bis ? datumLang(x().von) : `${datumLang(x().von)} – ${datumLang(x().bis)}`} · ${zahl(x().tage.length * faktor())} Arbeitstag${x().tage.length * faktor() === 1 ? '' : 'e'}${x().antrag ? ` · ${STATUS[x().antrag!.status] ?? x().antrag!.status}${x().antrag!.entschieden_von && x().antrag!.status === 'genehmigt' ? ` von ${x().antrag!.entschieden_von}` : ''}` : ''}`}
        onAbbrechen={p.zu} geaendert={() => !!modus() || !!wahl().length || !!grund()} knoepfe={<>
          <button type="button" class="knopf" onClick={p.zu}>Abbrechen</button>
          <button type="button" class="knopf haupt" classList={{ gefahr: m() === 'loeschen' }} disabled={laeuft() || (m() === 'tage' && !gewaehlt().length)} onClick={() => void los()}>{knopf()}</button></>}>
        <FeldEingabe feld={modi()} wert={m()} onWert={(w: Wert) => { setModus(String(w)); if (!wahl().length) setWahl(gewaehlt()); }} />
        <Show when={m() === 'tage'}><FeldEingabe feld={tageFeld()} wert={gewaehlt().join(',')} onWert={(w: Wert) => { if (!modus()) setModus('tage'); setWahl(String(w ?? '').split(',').filter(Boolean)); }} /></Show>
        <p class="still-text">{erklaerung()}</p>
        <For each={x().an}>{(a) => <FeldEingabe feld={{ name: `an-${a.id}`, titel: `${a.name} benachrichtigen (${a.rolle})`, art: 'ja_nein' }} wert={anAn().has(a.id)}
          onWert={(w: Wert) => { const s = new Set(anAn()); if (w) s.add(a.id); else s.delete(a.id); setAn(s); }} />}</For>
        <FeldEingabe feld={{ name: 'grund', titel: 'Grund (optional, steht in der Nachricht und im Protokoll)', art: 'text' }} wert={grund()} onWert={(w: Wert) => setGrund(String(w ?? ''))} sofort />
      </Dialog>
    )}</Show>
  );
}
