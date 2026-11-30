// Wiki in der Oberfläche: in der Karte eines Eintrags der Stand der Prüfung und „Fachlich geprüft“, in der Liste das Zeichen
// „zu prüfen“, und am „?“ jeder App „Erkenntnis fürs Wiki“ (kurz festhalten – Kapitel, Projekt und App gehen mit).
import { Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { KAPITEL } from '../module/wiki/beipackzettel';
import { fassung, titelAus, wikiStand } from '../module/wiki/wiki';
import { ausfuehren, lebende, verweisname } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';

const tag = (iso?: string) => (iso && iso.length >= 10 ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** Unter der Karte: geprüft (von, am) oder zu prüfen – und für Prüfer:innen „Fachlich geprüft – ins Wiki“. */
export function WikiPruefung(p: { z: Zeile }): JSX.Element {
  const stand = () => wikiStand(p.z, lebende('wiki_pruefung'));
  const pruefen = () => ausfuehren({ objekt: 'wiki_pruefung', art: 'anlegen', objektId: neueKennung(),
    werte: { eintrag: p.z.id, fassung: fassung(p.z.werte), von: ich().id, am: new Date().toLocaleDateString('sv') } }, 'Wiki-Eintrag geprüft');
  return (
    <div class="karte-fuss wiki-pruefung">
      <Show when={stand().geprueft} fallback={<>
        <span class="wiki-stand offen">{stand().frueher ? 'Wieder zu prüfen – Titel oder Text haben sich nach der Prüfung geändert' : 'Zu prüfen'}</span>
        <Show when={darf('wiki_pruefung', 'schreiben')}><button type="button" class="knopf haupt" onClick={pruefen}>Fachlich geprüft – ins Wiki</button></Show>
      </>}>
        <span class="wiki-stand gut">Geprüft{stand().von ? ` von ${verweisname('benutzer', stand().von!)}` : ''}{stand().am ? ` am ${tag(stand().am)}` : ''}</span>
      </Show>
    </div>
  );
}

/** In der Liste: der Titel mit „zu prüfen“ davor, solange der Eintrag nicht geprüft ist. */
export function WikiTitel(p: { z: Zeile }): JSX.Element {
  const offen = () => !wikiStand(p.z, lebende('wiki_pruefung')).geprueft;
  return <span>{offen() ? <span class="wiki-marke">zu prüfen</span> : null}{String(p.z.werte.titel ?? '') || titelAus(String(p.z.werte.text ?? ''))}</span>;
}

// ---------- „?“ → „Erkenntnis fürs Wiki“ (wie bisher): aus jeder App kurz festhalten ----------
const [erkenntnisVon, setErkenntnisVon] = createSignal<{ app: string; projekt: string | null } | null>(null);
/** Öffnet „Erkenntnis fürs Wiki“ – app: wo man gerade ist (steht als Herkunft dabei), projekt: das oben gewählte. */
export const erkenntnisFesthalten = (app: string, projekt: string | null) => setErkenntnisVon({ app, projekt });

export function ErkenntnisFenster(): JSX.Element {
  const [text, setText] = createSignal(''), [kapitel, setKapitel] = createSignal<string | null>(null), [mitProjekt, setMitProjekt] = createSignal(true);
  const zu = () => { setErkenntnisVon(null); setText(''); setKapitel(null); setMitProjekt(true); };
  const ok = () => {
    const t = text().trim(), v = erkenntnisVon()!;
    if (!t) { hinweis('Bitte kurz eintragen, was du gelernt hast.', { art: 'fehler' }); return; }
    // nur, was gesetzt ist (eine Auswahl nimmt kein „leer“ als Wert)
    ausfuehren({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: neueKennung(), werte: { text: t, titel: titelAus(t), von: ich().id, am: new Date().toLocaleDateString('sv'),
      ...(kapitel() ? { kapitel: kapitel() } : {}), ...(v.app ? { quelle: v.app } : {}), ...(mitProjekt() && v.projekt ? { projekte: v.projekt } : {}) } }, 'Erkenntnis fürs Wiki');
    hinweis('Steht im Wiki – zu prüfen.');
    zu();
  };
  return (
    <Show when={erkenntnisVon()}>{(v) => (
      <Dialog titel="Erkenntnis fürs Wiki" onAbbrechen={zu} geaendert={() => !!text().trim()} knoepfe={<>
        <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!darf('wiki_eintrag', 'schreiben')} onClick={ok}>OK</button></>}>
        <div class="formular">
          <FeldEingabe feld={{ name: 'text', titel: 'Was haben wir gelernt?', art: 'langtext' }} wert={text()} sofort onWert={(w) => setText(String(w ?? ''))} />
          <FeldEingabe feld={{ name: 'kapitel', titel: 'Kapitel (wenn klar)', art: 'auswahl', optionen: KAPITEL.map((k) => ({ wert: k, titel: k })) }} wert={kapitel()} onWert={(w) => setKapitel(w ? String(w) : null)} />
          <Show when={v().projekt}><FeldEingabe feld={{ name: 'mit', titel: `Aus dem Projekt ${verweisname('projekt', v().projekt!)}`, art: 'ja_nein' }} wert={mitProjekt()} onWert={(w) => setMitProjekt(w === true)} /></Show>
          <p class="still-text klein-text">Der Eintrag kommt ins Wiki und ist zu prüfen, bis ihn jemand mit Prüfrecht fachlich bestätigt.{v().app ? ` Herkunft: ${v().app}.` : ''}</p>
        </div>
      </Dialog>
    )}</Show>
  );
}
