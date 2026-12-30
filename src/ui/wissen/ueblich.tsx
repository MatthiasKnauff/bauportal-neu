// Assistent, KI-Schicht: „Was war üblich?“ neben einer Rückfrage (Plan zur KI-Schicht, Schritt 3: „recherchiert typische Konstruktionen“). Hinaus gehen nur die Frage
// mit ihren Antworten, Gebäudeart, Bauzeit und Bundesland. Die Antwort ist zum Lesen da: Sie speichert nichts und hebt keine Antwort hervor – ein Baujahr „darf
// nicht automatisch als Beweis für eine bestimmte Konstruktion verwendet werden“ (Konzept).
import { Show, createSignal } from 'solid-js';
import { heuteIso } from '../../kern/datum';
import type { Netzfund } from '../../kern/preisrecherche';
import { NUTZUNGEN } from '../../module/gebaeudemodell/beipackzettel';
import { BUNDESLAENDER } from '../../module/bauzeitenplan/kalender';
import { ueblichFrage } from '../../module/gebaeudewissen/unterlagen';
import { Netzquellen, kiFrage, kiFuersNetz } from '../baukasten/ki';
import { kiAn } from '../baukasten/kistand';
import { bundeslandVon } from '../projekt';
import type { WissenRechnung } from './rechnung';

export function Ueblich(p: { w: WissenRechnung; projekt: string; frage: string; antworten: string[] }) {
  const [laeuft, setLaeuft] = createSignal(false), [fund, setFund] = createSignal<{ text: string; netz: Netzfund } | null>(null), [fehler, setFehler] = createSignal('');
  const text = () => ueblichFrage({ frage: p.frage, antworten: p.antworten, bauzeit: p.w.baujahr(), art: NUTZUNGEN.find((n) => n.wert === p.w.gebaeude()?.werte.nutzung)?.titel, land: BUNDESLAENDER.find((b) => b.wert === bundeslandVon(p.projekt))?.titel });
  const suchen = async () => {
    const ki = kiFuersNetz(p.projekt); if (!ki || laeuft()) return;
    setLaeuft(true); setFehler(''); setFund(null);
    try { const r = await kiFrage('konstruktion_suchen', text(), { projekte: [p.projekt], anbindung: ki.id }); setFund({ text: r.vorschlag, netz: { quellen: r.quellen ?? [], vorschlaege: r.vorschlaege, am: heuteIso() } }); }
    catch (e) { setFehler((e as Error).message); } finally { setLaeuft(false); }
  };
  return <Show when={kiAn(p.projekt) && kiFuersNetz(p.projekt) && p.w.baujahr()}>
    <p class="gw-zeile klein-text"><button type="button" class="knopf klein" disabled={laeuft()} onClick={() => void suchen()}>{laeuft() ? 'Sucht im Internet …' : '✨ Was war üblich?'}</button>
      {' '}<span class="still-text">Sucht im Internet mit dieser Frage, Gebäudeart, Bauzeit und Bundesland.</span></p>
    <Show when={fehler()}><p class="feld-fehler" role="alert">{fehler()}</p></Show>
    <Show when={fund()}>{(f) => <div class="ueblich" role="status"><p>{f().text}</p>
      <Show when={f().netz.quellen.length} fallback={<p class="gw-warn">Dazu nennt die KI keine Quelle – verlass dich nicht darauf.</p>}><Netzquellen netz={f().netz} /></Show>
      <p class="still-text klein-text">Nur zur Orientierung: Es sagt, was üblich war, nicht, wie dieses Haus gebaut ist. Gespeichert wird nichts.</p></div>}</Show>
  </Show>;
}
