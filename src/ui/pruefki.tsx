// Verwaltung → Prüf-KI: Zugang für eine andere KI, die das Bauportal kontrolliert und berät.
// Schlüssel (für KIs, die selbst Anfragen schicken) gilt eine einstellbare Zeit, ab Werk 7 Tage; Lese-Link (für Chat-KIs,
// Schlüssel in der Adresse, nur lesen) 24 Stunden. Beides wird genau einmal angezeigt, gespeichert ist nur die Prüfsumme;
// ein neuer ersetzt den alten. Ratschläge einer Chat-KI kommen als Text zurück und werden hier eingefügt.
import { Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ruf } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { FeldEingabe } from './baukasten/feld';

const wann = (iso: unknown) => { const d = new Date(String(iso ?? '')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }); };
const gilt = (iso: unknown) => !!iso && Date.parse(String(iso)) > Date.now();

export function PruefSchluessel(p: { zugang: Zeile }) {
  const [neu, setNeu] = createSignal<{ art: 'schluessel' | 'link'; schluessel: string; bis: string } | null>(null);
  const [frage, setFrage] = createSignal<'schluessel' | 'link' | null>(null);
  const [einfuegen, setEinfuegen] = createSignal(false), [text, setText] = createSignal('');
  const erzeugen = async (art: 'schluessel' | 'link') => {
    setFrage(null);
    try { setNeu({ art, ...(await ruf<{ schluessel: string; bis: string }>(art === 'link' ? '/api/pruefer/link' : '/api/pruefer/schluessel', { zugang: p.zugang.id })) }); }
    catch (e) { fehlerMelden(e); }
  };
  const anleitung = () => { const n = neu()!; return n.art === 'link'
    ? `Du prüfst das Bauportal und berätst uns. Öffne diese Adresse (nur lesen, gilt bis ${wann(n.bis)}):\n${location.origin}/api/pruefer?schluessel=${n.schluessel}\nDort stehen Auftrag, Regeln und alle Wege als Adressen zum Öffnen. Schreibe deine Ratschläge am Ende als JSON-Liste [{"titel": "…", "text": "…", "baustein": "Datei oder Objekt", "regel": "…"}].`
    : `Du prüfst das Bauportal und berätst uns. Schnittstelle: ${location.origin}/api/pruefer\nJede Anfrage mit dem Kopf „Authorization: Bearer ${n.schluessel}“ (gilt bis ${wann(n.bis)}). Beginne mit GET /api/pruefer – dort stehen Auftrag, Regeln und alle Wege. Ratschläge schickst du mit POST /api/pruefer/ratschlag.`; };
  const uebernehmen = async () => {
    try { const r = await ruf<{ anzahl: number }>('/api/pruefer/einfuegen', { zugang: p.zugang.id, text: text() }); setEinfuegen(false); setText(''); hinweis(`${r.anzahl} Ratschläge eingefügt – unter Ratschläge.`); }
    catch (e) { fehlerMelden(e); }
  };
  const stand = (iso: unknown, was: string) => (gilt(iso) ? `${was} gilt bis ${wann(iso)}` : iso ? `${was} abgelaufen (${wann(iso)})` : `noch kein ${was}`);
  return (
    <fieldset>
      <legend>Schlüssel</legend>
      <p class="still-text klein-text">Mit dem Schlüssel liest die Prüf-KI Aufbau, Prüfung, Quelltext und Betrieb und schickt Ratschläge – Daten aus Projekten sieht sie nicht, ändern kann sie nichts. Ausschalten sperrt sie sofort; abgelaufene Schlüssel gelten nicht mehr.</p>
      <p class="klein-text">{stand(p.zugang.werte.schluessel_bis, 'Schlüssel')} · {stand(p.zugang.werte.link_bis, 'Lese-Link')}</p>
      <div class="reihe">
        <button class="knopf" onClick={() => setFrage('schluessel')} title="Für KIs, die selbst Anfragen schicken (z. B. Claude Code, Gemini CLI)">Neuen Schlüssel erzeugen …</button>
        <button class="knopf" onClick={() => setFrage('link')} title="Für Chat-KIs (Gemini, ChatGPT …): Schlüssel in der Adresse, nur lesen, 24 Stunden">Lese-Link für eine Chat-KI …</button>
        <button class="knopf" onClick={() => setEinfuegen(true)} title="Die Antwort einer Chat-KI hier einfügen – daraus werden Ratschläge">Ratschläge einfügen …</button>
      </div>
      <Show when={frage()}>{(art) => (
        <Dialog titel={art() === 'link' ? 'Lese-Link erzeugen' : 'Neuen Schlüssel erzeugen'} onAbbrechen={() => setFrage(null)}
          knoepfe={<><button class="knopf" onClick={() => setFrage(null)}>Abbrechen</button><button class="knopf haupt" onClick={() => void erzeugen(art())}>Erzeugen</button></>}>
          <p>{art() === 'link' ? 'Ein neuer Lese-Link ersetzt den bisherigen. Er gilt 24 Stunden und erlaubt nur Lesen.' : `Ein neuer Schlüssel ersetzt den bisherigen – die Prüf-KI braucht dann den neuen. Er gilt ${Number(p.zugang.werte.gueltig_tage) > 0 ? Number(p.zugang.werte.gueltig_tage) : 7} Tage.`}</p>
        </Dialog>
      )}</Show>
      <Show when={neu()}>
        <Dialog titel={neu()!.art === 'link' ? 'Lese-Link für die Chat-KI' : 'Schlüssel für die Prüf-KI'} breit onAbbrechen={() => setNeu(null)}
          knoepfe={<><button class="knopf" onClick={() => void navigator.clipboard.writeText(anleitung()).then(() => hinweis('Auftrag kopiert'))}>Auftrag kopieren</button><button class="knopf haupt" onClick={() => setNeu(null)}>Fertig</button></>}>
          <p>Wird nur jetzt angezeigt. Gib den Auftrag der KI – am einfachsten mit „Auftrag kopieren“. Nach dem Teilen in Chats oder Bildschirmfotos lieber neu erzeugen.</p>
          <pre class="pruef-schluessel">{anleitung()}</pre>
        </Dialog>
      </Show>
      <Show when={einfuegen()}>
        <Dialog titel="Ratschläge einfügen" breit onAbbrechen={() => setEinfuegen(false)}
          knoepfe={<><button class="knopf" onClick={() => setEinfuegen(false)}>Abbrechen</button><button class="knopf haupt" disabled={!text().trim()} onClick={() => void uebernehmen()}>Einfügen</button></>}>
          <div class="formular">
            <p class="still-text klein-text">Die Antwort der KI hineinkopieren – am besten mit der JSON-Liste am Ende. Ohne Liste wird jeder Absatz ein Ratschlag (erste Zeile Titel).</p>
            <FeldEingabe sofort ohneKi feld={{ name: 'antwort', titel: 'Antwort der KI', art: 'langtext', zeilen: 12 }} wert={text()} onWert={(w) => setText(String(w ?? ''))} />
          </div>
        </Dialog>
      </Show>
    </fieldset>
  );
}
