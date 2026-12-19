// Dateien ändern wie bisher in „Alle Dateien“ (GO 17.11.2026 im alten Portal): Kontextmenü an Dateien und Ordnern, Strg+C/X/V, F2, Entf,
// „Kopieren nach …“ / „Verschieben nach …“ (auch in ein anderes Projekt), Neuer Ordner, Löschen in den Papierkorb (30 Tage) mit
// Wiederherstellen. Jede Änderung ist ein Schritt in der einen Reihe von Rückgängig (↶, Strg+Z) – der Server gibt die Gegenschritte
// zurück. Ausgeführt wird am Server (server/ablage.ts → Dateidienst /aktion); der Testserver ändert die Ablage nie.
import { For, Show, createSignal } from 'solid-js';
import { PAPIERKORB, aehnlicheOrdner, projektKuerzel } from '../kern/ablageordner';
import { Dialog } from './baukasten/dialog';
import type { Menuepunkt } from './baukasten/kontextmenue';
import type { AuswahlBefehl } from './baukasten/auswahl';
import { OrdnerBaum, ordnerInhalt } from './dateien';
import { lebende, schrittExtern, sicht } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { projektTitel } from '../kern/werttext';
import { fokus } from './baukasten/fokus';
import { vomServer } from './unterbau/vomserver';
import { FeldEingabe } from './baukasten/feld';

type Schritt = { art: string; projekt: string; pfade?: string[]; ziel?: string; zielProjekt?: string; name?: string };
const [lage] = vomServer(() => true, () => ruf<{ nurLesen: boolean }>('/api/ablage/zustand'), { nurLesen: true });
/** Ändern geht nicht: Testserver (liest nur) oder ohne Recht – mit dem Grund als Hinweis */
export const nurLesen = () => (lage()?.nurLesen ? 'Der Testserver darf den Dateiserver nur lesen – Dateien ändern geht auf dem Produktivserver' : !darf('dokument', 'schreiben') ? 'Dateien ändern darf, wer Dokumente schreiben darf' : '');
export const imPapierkorb = (pf: string) => pf === PAPIERKORB || pf.startsWith(`${PAPIERKORB}/`);
const name = (pf: string) => pf.split('/').pop()!;
const ordnerVon = (pf: string) => pf.split('/').slice(0, -1).join('/');

/** Ausführen und als Schritt in die Reihe von Rückgängig stellen; nachher: Liste neu lesen */
async function aktion(s: Schritt, titel: string, nachher: () => void): Promise<string[]> {
  const post = (b: unknown) => ruf<{ neu: string[]; zurueck: Schritt[] }>('/api/ablage/aktion', b);
  try {
    const r = await post(s);
    let gegen = r.zurueck, vorwaerts: Schritt[] = [];
    schrittExtern(titel, {
      zurueck: async () => { const x = await post({ schritte: gegen }); vorwaerts = x.zurueck; nachher(); },
      wieder: async () => { const x = await post({ schritte: vorwaerts }); gegen = x.zurueck; nachher(); },
    });
    hinweis(titel); nachher();
    return r.neu;
  } catch (e) { fehlerMelden(e); return []; }
}

// Zwischenablage (Strg+C / Strg+X) – gilt über Projekte hinweg
const [ablage, setAblage] = createSignal<{ art: 'kopieren' | 'verschieben'; projekt: string; pfade: string[] } | null>(null);
// Fenster: Name (Umbenennen, Neuer Ordner) und „… nach“
// aehnlich: Namen daneben, die dem neuen ähneln – vor dem Anlegen zeigen, mit „… nehmen“ (Wunsch 15.12.2026)
const [nameFrage, setNameFrage] = createSignal<{ titel: string; wert: string; ok: (n: string) => void; aehnlich?: (n: string) => string[]; nehmen?: (vorhanden: string) => void } | null>(null);
const [nachFrage, setNachFrage] = createSignal<{ art: 'kopieren' | 'verschieben'; projekt: string; pfade: string[]; nachher: () => void; zielProjekt?: string } | null>(null);

export interface DateiOrt { projekt: string; nachher: () => void }
const titelVon = (pfade: string[]) => (pfade.length > 1 ? `${pfade.length} Einträge` : `„${name(pfade[0]!)}“`);

export const kopieren = (o: DateiOrt, pfade: string[], art: 'kopieren' | 'verschieben') => { if (!pfade.length) return; setAblage({ art, projekt: o.projekt, pfade }); hinweis(`${titelVon(pfade)} ${art === 'kopieren' ? 'kopiert' : 'ausgeschnitten'} – „Einfügen“ (Strg+V) in einem Ordner.`); };
export const einfuegen = (o: DateiOrt, ziel: string) => {
  const a = ablage(); if (!a) return;
  if (a.art === 'verschieben') setAblage(null);
  void aktion({ art: a.art, projekt: a.projekt, pfade: a.pfade, ziel, zielProjekt: o.projekt }, `${titelVon(a.pfade)} ${a.art === 'kopieren' ? 'eingefügt' : 'verschoben'}`, o.nachher);
};
export const umbenennen = (o: DateiOrt, pfad: string) => setNameFrage({ titel: 'Umbenennen', wert: name(pfad), ok: (n) => { if (n !== name(pfad)) void aktion({ art: 'umbenennen', projekt: o.projekt, pfade: [pfad], name: n }, `Umbenannt in „${n}“`, o.nachher); } });
/** danach: der neue (oder ein vorhandener ähnlicher) Ordner, z. B. im Ablegen-Fenster gleich gewählt · daneben: die Ordner, die es dort schon gibt –
 *  ähnelt der Name einem davon, fragt das Fenster vorher (Wunsch 15.12.2026) */
export const neuerOrdner = (o: DateiOrt, ziel: string, danach?: (pfad: string) => void, daneben: string[] = []) => {
  const nr = projektKuerzel(sicht.projekt?.[o.projekt]?.werte);
  setNameFrage({ titel: 'Neuer Ordner', wert: 'Neuer Ordner', aehnlich: (n) => aehnlicheOrdner(n, daneben, nr), nehmen: (x) => danach?.(ziel ? `${ziel}/${x}` : x),
    ok: (n) => void aktion({ art: 'ordner', projekt: o.projekt, ziel, name: n }, `Ordner „${n}“ angelegt`, o.nachher).then((neu) => { if (neu[0]) danach?.(neu[0]); }) });
};
export const loeschen = (o: DateiOrt, pfade: string[]) => { if (pfade.length) void aktion({ art: 'loeschen', projekt: o.projekt, pfade }, `${titelVon(pfade)} in den Papierkorb gelegt`, o.nachher); };
export const wiederherstellen = (o: DateiOrt, pfade: string[]) => { if (pfade.length) void aktion({ art: 'wiederherstellen', projekt: o.projekt, pfade }, `${titelVon(pfade)} wiederhergestellt`, o.nachher); };
/** zielProjekt: vorgewählt (z. B. das Projekt, in das eine Akquise umgewandelt wurde) – sonst derselbe Ort */
export const nach = (o: DateiOrt, pfade: string[], art: 'kopieren' | 'verschieben', zielProjekt?: string) => setNachFrage({ art, projekt: o.projekt, pfade, nachher: o.nachher, zielProjekt });

// Ziehen wie bisher: Dateien (Kacheln, Zeilen) auf einen Ordner im Baum – verschieben, mit Strg kopieren
let zug: { projekt: string; pfade: string[] } | null = null;
addEventListener('dragend', () => { zug = null; });
export function zugStart(o: DateiOrt, pfade: string[], e: DragEvent) {
  if (!pfade.length || pfade.every(imPapierkorb)) { e.preventDefault(); return; }
  zug = { projekt: o.projekt, pfade };
  e.dataTransfer!.effectAllowed = 'copyMove';
  e.dataTransfer!.setData('text/plain', pfade.map(name).join('\n'));
  if (pfade.length > 1) { const g = document.createElement('div'); g.className = 'zieh-geist'; g.textContent = `${pfade.length} Einträge`; document.body.append(g); e.dataTransfer!.setDragImage(g, -12, -8); setTimeout(() => g.remove(), 0); }
}
/** darf auf diesen Ordner abgelegt werden? Nicht in sich selbst, nicht in den Papierkorb (dafür Entf), nicht am Testserver */
export const zugDarf = (ziel: string) => !!zug && !nurLesen() && !imPapierkorb(ziel) && !zug.pfade.some((p) => ziel === p || ziel.startsWith(`${p}/`));
export function zugFallen(o: DateiOrt, ziel: string, mitKopie: boolean) {
  const z = zug; zug = null;
  if (!z || (!mitKopie && z.projekt === o.projekt && z.pfade.every((p) => ordnerVon(p) === ziel))) return;
  const art = mitKopie ? 'kopieren' : 'verschieben';
  void aktion({ art, projekt: z.projekt, pfade: z.pfade, ziel, zielProjekt: o.projekt }, `${titelVon(z.pfade)} ${mitKopie ? 'kopiert' : 'verschoben'} nach „${ziel ? name(ziel) : 'Projektordner'}“`, o.nachher);
}

/** Kontextmenü an einer oder mehreren Dateien (Reihenfolge = Wichtigkeit, höchstens 9 Punkte) */
export function dateiMenue(o: DateiOrt, pfade: string[], oeffnen?: () => void, laden?: () => void): Menuepunkt[] {
  const ro = nurLesen(), eins = pfade.length === 1;
  if (pfade.every(imPapierkorb)) return [{ titel: 'Wiederherstellen', gesperrt: !!ro, hinweis: ro || undefined, tun: () => wiederherstellen(o, pfade) }];
  return [
    ...(eins && oeffnen ? [{ titel: 'Öffnen', kuerzel: 'Enter', tun: oeffnen }] : []),
    { titel: 'Kopieren', kuerzel: 'Strg+C', tun: () => kopieren(o, pfade, 'kopieren') },
    { titel: 'Ausschneiden', kuerzel: 'Strg+X', gesperrt: !!ro, tun: () => kopieren(o, pfade, 'verschieben') },
    ...(eins ? [{ titel: 'Umbenennen …', kuerzel: 'F2', gesperrt: !!ro, tun: () => umbenennen(o, pfade[0]!) }] : []),
    { titel: 'Einfügen', kuerzel: 'Strg+V', gesperrt: !!ro || !ablage(), tun: () => einfuegen(o, ordnerVon(pfade[0]!)) },
    ...(eins && laden ? [{ titel: 'Herunterladen', tun: laden }] : []),
    { titel: 'Kopieren nach …', gesperrt: !!ro, tun: () => nach(o, pfade, 'kopieren') },
    { titel: 'Verschieben nach …', gesperrt: !!ro, tun: () => nach(o, pfade, 'verschieben') },
    { titel: 'Löschen', kuerzel: 'Entf', gefahr: true, gesperrt: !!ro, tun: () => loeschen(o, pfade) },
  ];
}
/** Befehle für die Auswahlleiste (am Handy: lange tippen wählt, Entscheidung 18.12.2026) – dieselben Schritte wie im Kontextmenü, Löschen wie am PC
 *  in den Papierkorb des Projektordners (30 Tage, Rückgängig). */
export function dateiBefehle(o: DateiOrt): AuswahlBefehl[] {
  const ro = () => nurLesen() || undefined;
  return [
    { titel: 'Kopieren nach …', gesperrt: ro, tun: (ids) => nach(o, ids, 'kopieren') },
    { titel: 'Verschieben nach …', gesperrt: ro, tun: (ids) => nach(o, ids, 'verschieben') },
    { titel: 'Löschen', gefahr: true, gesperrt: ro, tun: (ids) => loeschen(o, ids) },
  ];
}
/** Kontextmenü an einem Ordner im Baum */
export function ordnerMenue(o: DateiOrt, pfad: string): Menuepunkt[] {
  const ro = nurLesen();
  if (pfad === PAPIERKORB) return [{ titel: 'Gelöschtes bleibt 30 Tage, dann ist es endgültig weg', gesperrt: true }];
  if (imPapierkorb(pfad)) return [{ titel: 'Wiederherstellen', gesperrt: !!ro, tun: () => wiederherstellen(o, [pfad]) }];
  return [
    { titel: 'Neuer Ordner …', gesperrt: !!ro, tun: () => neuerOrdner(o, pfad, undefined, (ordnerInhalt(o.projekt, pfad) ?? []).filter((e) => e.ordner).map((e) => e.name)) },
    { titel: 'Einfügen', kuerzel: 'Strg+V', gesperrt: !!ro || !ablage(), tun: () => einfuegen(o, pfad) },
    ...(pfad ? [
      { titel: 'Kopieren', tun: () => kopieren(o, [pfad], 'kopieren') },
      { titel: 'Ausschneiden', gesperrt: !!ro, tun: () => kopieren(o, [pfad], 'verschieben') },
      { titel: 'Kopieren nach …', gesperrt: !!ro, tun: () => nach(o, [pfad], 'kopieren') },
      { titel: 'Verschieben nach …', gesperrt: !!ro, tun: () => nach(o, [pfad], 'verschieben') },
      { titel: 'Umbenennen …', gesperrt: !!ro, tun: () => umbenennen(o, pfad) },
      { titel: 'Löschen', gefahr: true, gesperrt: !!ro, tun: () => loeschen(o, [pfad]) }] : []),
  ];
}
/** Tasten wie bisher: Strg+C/X/V, F2, Entf – nicht in Eingabefeldern */
export function dateiTaste(e: KeyboardEvent, o: DateiOrt, gewaehlt: () => string[], ordner: () => string): void {
  if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return;
  const g = gewaehlt(), ro = nurLesen(), strg = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (strg && k === 'c' && g.length) { e.preventDefault(); kopieren(o, g, 'kopieren'); }
  else if (strg && k === 'x' && g.length && !ro) { e.preventDefault(); kopieren(o, g, 'verschieben'); }
  else if (strg && k === 'v' && ablage() && !ro) { e.preventDefault(); einfuegen(o, ordner()); }
  else if (e.key === 'F2' && g.length === 1 && !ro) { e.preventDefault(); umbenennen(o, g[0]!); }
  else if (e.key === 'Delete' && g.length && !ro) { e.preventDefault(); if (g.every(imPapierkorb)) return; loeschen(o, g); }
}

/** Die Fenster der Dateiaktionen (einmal in der App) */
export function DateiAktionenFenster() {
  const [text, setText] = createSignal('');
  const [zielProjekt, setZielProjekt] = createSignal(''), [zielOrdner, setZielOrdner] = createSignal('');
  const projekte = () => lebende('projekt').filter((p) => p.werte.ordner && p.werte.status !== 'archiviert')
    .map((p) => ({ wert: p.id, titel: projektTitel(p.werte) })).sort((a, b) => a.titel.localeCompare(b.titel, 'de', { numeric: true }));
  // „Mein Ordner“ steht obenan, wenn er gewählt ist (wie bisher: auch zwischen Projekt und eigenem Ordner)
  const [mein] = vomServer(() => !!nachFrage(), () => ruf<{ ordner: string }>('/api/meinordner'), { ordner: '' });
  const ziele = () => [...(mein()?.ordner ? [{ wert: 'ich', titel: `Mein Ordner – ${mein()!.ordner}` }] : []), ...projekte()];
  return <>
    <Show when={nameFrage()} keyed>{(f) => { setText(f.wert); const [warnung, setWarnung] = createSignal<{ name: string; aehnlich: string[] } | null>(null);
      const ok = (trotzdem = false) => { const n = text().trim(); if (!n) return;
        const a = trotzdem ? [] : f.aehnlich?.(n) ?? [];
        if (a.length) { setWarnung({ name: n, aehnlich: a }); return; }
        setNameFrage(null); f.ok(n); };
      return <Dialog titel={f.titel} onAbbrechen={() => setNameFrage(null)} knoepfe={<><button type="button" class="knopf" onClick={() => setNameFrage(null)}>Abbrechen</button>
        <button type="button" class="knopf haupt" onClick={() => ok(!!warnung() && warnung()!.name === text().trim())}>{warnung() && warnung()!.name === text().trim() ? 'Trotzdem anlegen' : 'OK'}</button></>}>
        <label class="feld"><span>Name</span><input value={text()} aria-label="Name" onInput={(e) => { setText(e.currentTarget.value); setWarnung(null); }} onKeyDown={(e) => { if (e.key === 'Enter') ok(); }}
          ref={(el) => fokus(el, () => { const i = el.value.lastIndexOf('.'); el.setSelectionRange(0, i > 0 ? i : el.value.length); })} /></label>
        <Show when={warnung()}>{(w) => <div class="hinweis-kasten" role="alert"><span>Ähnlich gibt es hier schon:</span>
          <For each={w().aehnlich}>{(x) => <button type="button" class="knopf klein" onClick={() => { setNameFrage(null); f.nehmen?.(x); }}>„{x}“ nehmen</button>}</For></div>}</Show>
      </Dialog>; }}</Show>
    <Show when={nachFrage()} keyed>{(f) => { setZielProjekt(f.zielProjekt ?? f.projekt); setZielOrdner('');
      const wurzel = () => (zielProjekt() === 'ich' ? mein()?.ordner ?? 'Mein Ordner' : String(lebende('projekt').find((p) => p.id === zielProjekt())?.werte.ordner ?? 'Projektordner'));
      const ok = () => { setNachFrage(null); void aktion({ art: f.art, projekt: f.projekt, pfade: f.pfade, ziel: zielOrdner(), zielProjekt: zielProjekt() }, `${titelVon(f.pfade)} ${f.art === 'kopieren' ? 'kopiert' : 'verschoben'}${zielProjekt() !== f.projekt ? (zielProjekt() === 'ich' ? ' (Mein Ordner)' : ' (anderes Projekt)') : ''}`, f.nachher); };
      return <Dialog titel={f.art === 'kopieren' ? 'Kopieren nach' : 'Verschieben nach'} unter={titelVon(f.pfade)} breite={520} onAbbrechen={() => setNachFrage(null)}
        knoepfe={<><button type="button" class="knopf" onClick={() => setNachFrage(null)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>{f.art === 'kopieren' ? 'Kopieren' : 'Verschieben'}</button></>}>
        <FeldEingabe feld={{ name: 'projekt', titel: 'Projekt', art: 'auswahl', alsListe: true, optionen: ziele() }} wert={zielProjekt()} onWert={(w0) => { const w = String(w0); setZielProjekt(w); setZielOrdner(''); }} />
        <Show when={zielProjekt()} keyed>{(pr) => <OrdnerBaum projekt={pr} wurzel={wurzel()} gewaehlt={zielOrdner()} onWahl={setZielOrdner} onDoppelklick={(x) => { setZielOrdner(x); ok(); }} />}</Show>
        <p class="still-text klein-text">Ziel: {[wurzel(), zielOrdner()].filter(Boolean).join('/')} – gibt es den Namen dort schon, bekommt die Datei „(2)“ angehängt; überschrieben wird nie.</p>
      </Dialog>; }}</Show>
  </>;
}
