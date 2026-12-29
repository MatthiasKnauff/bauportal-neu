// Sprechen mit der KI (29.12.2026, wie in der Fitness-App bei Claude): Das Gerät hört zu und liest vor, an die KI geht nur der Text – über den
// KI-Ausgang, ohne Namen. Aufgenommen und gespeichert wird nichts. Die Spracherkennung selbst gehört dem Browser: Manche (Chrome, Edge, Safari)
// lassen sie bei ihrem Hersteller rechnen – das sagt das Fenster dazu.
interface Erkennung { lang: string; interimResults: boolean; continuous: boolean; start(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
type Fenster = Window & { SpeechRecognition?: new () => Erkennung; webkitSpeechRecognition?: new () => Erkennung };
const erkennung = () => (window as Fenster).SpeechRecognition ?? (window as Fenster).webkitSpeechRecognition;
export const kannSprechen = (): boolean => !!erkennung() && 'speechSynthesis' in window;

export type Sprechlage = 'hoert' | 'denkt' | 'spricht';
export interface Sprechen { auflegen: () => void; unterbrechen: () => void }
/** Ein Gespräch beginnen – muss direkt aus dem Antippen kommen, sonst bleiben iPhone und iPad stumm. `frage`: der Satz → was vorgelesen wird. */
export function sprechenBeginnen(z: { lage: (l: Sprechlage) => void; mithoeren: (t: string) => void; frage: (satz: string) => Promise<string>; schluss: (grund: string) => void }): Sprechen {
  const Art = erkennung()!, stimme = window.speechSynthesis;
  let aus = false, spricht = false, r: Erkennung | null = null;
  stimme.cancel(); stimme.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }));
  const ende = (grund: string) => { if (aus) return; aus = true; spricht = false; r?.abort(); stimme.cancel(); z.schluss(grund); };
  const hoeren = () => {
    if (aus || spricht || r) return;
    let text = '';
    const h = Object.assign(new Art(), { lang: 'de-DE', interimResults: true, continuous: false }); r = h;
    h.onresult = (e) => { text = Array.from(e.results).map((x) => x[0]!.transcript).join(''); z.mithoeren(text); };
    h.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') ende('Bitte das Mikrofon für diese Seite erlauben.'); else if (e.error === 'network') ende('Die Spracherkennung des Browsers ist gerade nicht erreichbar.'); };
    h.onend = () => { r = null; z.mithoeren(''); if (aus) return; if (text.trim()) void weiter(text.trim()); else setTimeout(hoeren, 300); };
    h.start(); z.lage('hoert');
  };
  const weiter = async (satz: string) => { z.lage('denkt'); const antwort = await z.frage(satz); if (!aus) vorlesen(antwort); };
  // Satz für Satz: Manche Browser brechen lange Texte mitten im Satz ab
  const vorlesen = (text: string) => {
    const saetze = text.match(/[^.!?…]+[.!?…]*\s*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
    if (!saetze.length) { hoeren(); return; }
    spricht = true; z.lage('spricht');
    saetze.forEach((x, i) => { const u = Object.assign(new SpeechSynthesisUtterance(x), { lang: 'de-DE' });
      if (i === saetze.length - 1) u.onend = u.onerror = () => { if (spricht) { spricht = false; hoeren(); } };
      stimme.speak(u); });
  };
  hoeren();
  return { auflegen: () => ende(''), unterbrechen: () => { if (!spricht) return; spricht = false; stimme.cancel(); hoeren(); } };
}
