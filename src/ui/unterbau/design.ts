// Wendet das Design des angemeldeten Benutzers an: Standard, darüber das gewählte Design (hell/dunkel/wie das Gerät),
// darüber eigene Rundung und Akzentfarbe. Schriften kommen vom eigenen Server (/api/schriften.css).
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { schriftmass, SCHRIFTWAHL, STIL, helligkeit, satzFuer, VARIABLEN, type Design } from '../../kern/design';
import { ausfuehren, sicht } from './abgleich';
import { ich, neueKennung } from './api';
import type { Werte } from '../../kern/modell';
import type { Zeile } from '../../kern/befehl';
import { jsonAus } from '../../kern/werttext';

const json = (w: unknown) => jsonAus<Record<string, string>>(w, {});
// gelöschte Designs gelten nicht mehr – wer eins gewählt hatte, sieht wieder den Standard
export const designAus = (z: Zeile | undefined): Design | null => (z && !z.geloescht ? { hell: json(z.werte.hell), dunkel: json(z.werte.dunkel) } : null);
export const meineWahl = () => Object.values(sicht.design_wahl ?? {}).find((z) => !z.geloescht && z.werte.benutzer === ich()?.id);
/** Eigene Darstellung ändern (Design, Schrift, Leiste unten, Startseite …) – als Befehl, also rückgängig zu machen. */
export function meineDarstellungSetzen(werte: Werte, titel: string): void {
  const x = meineWahl();
  if (x) ausfuehren({ objekt: 'design_wahl', art: 'aendern', objektId: x.id, werte }, titel);
  else ausfuehren({ objekt: 'design_wahl', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, modus: 'hell', ...werte } }, titel);
}

const [schriftStand, setSchriftStand] = createSignal(0);
/** Nach dem Holen neuer Schriften: Stylesheet neu laden. */
export const schriftenNeu = () => setSchriftStand((n) => n + 1);

/** Variablen setzen – auch für die Vorschau im Design-Fenster. */
export function anwenden(satz: Record<string, string>, dunkel: boolean, ziel: HTMLElement = document.documentElement) {
  for (const v of VARIABLEN) { if (satz[v] !== undefined) ziel.style.setProperty(`--${v}`, satz[v]!); else ziel.style.removeProperty(`--${v}`); }
  // dunkle Designs (z. B. Schiefer) bleiben dunkel, auch wenn hell gewählt ist – maßgeblich ist der Hintergrund
  ziel.style.colorScheme = (satz.grund && /^#[0-9a-f]{6}$/i.test(satz.grund) ? helligkeit(satz.grund) < 0.5 : dunkel) ? 'dark' : 'light';
}

export function designBeobachten() {
  const geraetDunkel = matchMedia('(prefers-color-scheme: dark)');
  const [dunkelGeraet, setDunkelGeraet] = createSignal(geraetDunkel.matches);
  const los = (e: MediaQueryListEvent) => setDunkelGeraet(e.matches);
  geraetDunkel.addEventListener('change', los); onCleanup(() => geraetDunkel.removeEventListener('change', los));
  createEffect(() => {
    const w = meineWahl(), modus = String(w?.werte.modus ?? 'hell');
    const dunkel = modus === 'dunkel' || (modus === 'system' && dunkelGeraet());
    const d = w?.werte.design ? designAus(sicht.design?.[String(w.werte.design)]) : null;
    anwenden(satzFuer(d, dunkel, w?.werte.rund === null || w?.werte.rund === undefined ? null : Number(w.werte.rund), w?.werte.akzent ? String(w.werte.akzent) : null, w?.werte.kopf ? String(w.werte.kopf) : null), dunkel);
    schriftUndStil(w?.werte ?? {});
  });
  createEffect(() => {
    const n = schriftStand();
    let l = document.getElementById('bp-schriften') as HTMLLinkElement | null;
    if (!l) { l = document.createElement('link'); l.id = 'bp-schriften'; l.rel = 'stylesheet'; document.head.appendChild(l); }
    l.href = `/api/schriften.css?${n}`;
  });
}

/** Schrift, Schriftgröße und Stil der Person: Schrift über --schrift, Größe als Maßstab der Oberfläche, Stil als data-Attribute am <html> (Regeln in stil.css). */
export function schriftUndStil(w: Record<string, unknown>, ziel: HTMLElement = document.documentElement) {
  const s = SCHRIFTWAHL.find(([k]) => k && k === w.schrift);
  if (s) ziel.style.setProperty('--schrift', s[2]);
  ziel.style.setProperty('--px', `${schriftmass(w.schriftmass) / 100}px`);   // Maßstab aller Maße (stil.css: calc(N * var(--px))), kein zoom
  if (ziel === document.documentElement) setMass(schriftmass(w.schriftmass) / 100);
  for (const x of STIL) { const v = String(w[x.feld] ?? ''); if (v) ziel.dataset[x.feld] = v; else delete ziel.dataset[x.feld]; }
  // Stil „kantig“ und „Schatten aus“ setzen die Variablen selbst (statt sie in stil.css mit !important zu übersteuern) – nach anwenden()
  if (w.rahmen === 'kantig') ziel.style.setProperty('--rund', '0');
  if (w.schatten === 'aus') ziel.style.setProperty('--schatten', 'none');
}

/** Maßstab der Oberfläche für Maße, die im Code stehen und zu CSS-Maßen passen müssen (Zeilenhöhen, Symbolgrößen): masz(30) = 30 × Maßstab. */
const [mass, setMass] = createSignal(1);
export { mass };
export const masz = (px: number): number => px * mass();

/** Schwebendes Element (position: fixed) an eine Stelle des Bildschirms legen, ganz im Bild (gemessen): rechts oder unten
 *  zu lang → hineingerückt. Sonst wird die Seite breiter, und das Handy zoomt sie heraus. */
export function fixLage(el: HTMLElement, x: number, y: number): void {
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  const r = el.getBoundingClientRect();
  if (r.right > innerWidth - 8) el.style.left = `${Math.max(8, innerWidth - 8 - r.width)}px`;
  if (r.bottom > innerHeight - 8) el.style.top = `${Math.max(8, innerHeight - 8 - r.height)}px`;
}
