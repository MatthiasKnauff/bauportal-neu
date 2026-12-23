// Die eine Stelle, an der die Oberfläche mit dem Server spricht – und der Zustand des Programms für diesen Benutzer
// (wer bin ich, welche Module, was darf ich).
import { createSignal } from 'solid-js';
import { nurAnsehen } from './geraet';
import type { Beipackzettel } from '../../kern/modul';
import type { Rechtart } from '../../kern/modell';
import type { Rechte } from '../../kern/rechte';
import { merken, vergessen } from './speicher';
import { herunterladen } from './herunterladen';

export interface Benutzer { id: string; name: string; anmeldename: string; rolle: string; admin: boolean; vorlaeufig?: boolean; /** Ansicht als … (nur ansehen) */ als?: { echt: string; echtName: string; titel: string } }   // rolle: Kennung des Objekts „rolle“
export interface Zustand {
  version: string; stand?: string; umgebung: string; kennung: string; eingerichtet: boolean;
  benutzer: Benutzer | null; module: Beipackzettel[];
  rechte?: Rechte; projekte?: string[]; sichtKennung?: string;
}

/** Der Zustand des Programms für diesen Benutzer – eine Stelle für die ganze Oberfläche. */
export const [zustand, setZustand] = createSignal<Zustand | null>(null);
export const ich = () => zustand()!.benutzer!;
export const istAdmin = () => zustand()?.benutzer?.admin === true;
/** Bereich der Verwaltung sehen („lesen“) oder ändern („schreiben“) – Administrator:innen immer. */
export const darfBereich = (bereich: string, art: 'lesen' | 'schreiben' = 'lesen') => istAdmin() || zustand()?.rechte?.[`bereich:${bereich}`]?.[art] === true;
/** Für die Oberfläche: Knopf zeigen oder nicht. Entschieden wird in der Datenbank. */
// Am Handy in Apps, die dort nur zum Ansehen sind, gilt kein Recht zum Ändern – so blenden alle Bausteine das Bearbeiten von selbst aus.
export const darf = (objekt: string, art: Rechtart) => zustand()?.rechte?.[objekt]?.[art] === true && (art === 'lesen' || !nurAnsehen());
/** Darf die App öffnen (Verwaltung jede:r, sonst Recht „app:<id>“) – für das App-Menü und Sprünge in andere Apps. */
export const appErlaubt = (id: string) => id === 'verwaltung' || istAdmin() || darf(`app:${id}`, 'lesen');
export const ausdrucke = (objekt: string) => zustand()!.module.flatMap((m) => m.ausdrucke ?? []).filter((a) => a.objekt === objekt);
export const modell = (name: string) => zustand()!.module.flatMap((m) => m.objekte).find((m) => m.name === name)!;
/** Ein Feld eines Objekts aus dem Beipackzettel. */
export const feldVon = (objekt: string, name: string) => modell(objekt).felder.find((f) => f.name === name)!;
export const MERKER = 'bp_zustand';
export function merkeZustand(z: Zustand): void {
  setZustand(z);
  if (z.benutzer) merken(MERKER, z); else vergessen(MERKER);
}

export class Serverfehler extends Error {
  constructor(text: string, public status: number, public felder?: Record<string, string>) { super(text); }
}
/** Kein Netz oder Server nicht erreichbar. */
export class Netzfehler extends Error {}

/** Zahl der Aufrufe, die schon länger als 1,5 Sekunden laufen – dann zeigt die Oberfläche einen Warte-Hinweis. */
export const [wartetLange, setWartetLange] = createSignal(0);

/** Etwas tun, das dauern kann – nach 1,5 Sekunden zählt es als „wartet“ (Warte-Hinweis), bis es fertig ist. */
export async function mitWarteHinweis<T>(tun: () => Promise<T>): Promise<T> {
  let lange = false;
  const uhr = setTimeout(() => { lange = true; setWartetLange((n) => n + 1); }, 1500);
  try { return await tun(); }
  finally { clearTimeout(uhr); if (lange) setWartetLange((n) => n - 1); }
}

export const ruf = <T,>(pfad: string, body?: unknown): Promise<T> => mitWarteHinweis(() => rufOhneUhr<T>(pfad, body));

/** Wie ruf, aber ohne Warte-Hinweis – für das regelmäßige Abfragen im Hintergrund (z. B. Live-Hilfe), das nie „wartet“. */
/** Eine persönliche Einstellung im eigenen Konto speichern – die eine Stelle für /api/konto/einstellung (20.12.2026, vorher an neun Stellen einzeln) */
export const kontoSetzen = (feld: string, wert: unknown): Promise<unknown> => ruf('/api/konto/einstellung', { feld, wert: wert ?? '' });
export async function rufOhneUhr<T>(pfad: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    // Dateien gehen als Ganzes, alles andere als JSON
    r = await fetch(pfad, body === undefined ? {} : body instanceof Blob ? { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Netzfehler('Keine Verbindung zum Server');
  }
  if (r.status >= 502 && r.status <= 504) throw new Netzfehler('Server nicht erreichbar');
  const daten = await r.json().catch(() => ({}));
  if (!r.ok) throw new Serverfehler(daten.fehler ?? `Fehler ${r.status}`, r.status, daten.felder);
  return daten as T;
}

/** Antwort des Servers, die nicht ok ist: der Fehler mit seiner Meldung (sonst dem Ersatztext). Für alles, was fetch selbst aufruft
 *  (eigene Inhaltsart, Abbruch, Zusatzköpfe) – vorher las jede Stelle die Meldung selbst aus. */
export async function antwortFehler(r: Response, sonst = `Fehler ${r.status}`): Promise<Serverfehler> {
  return new Serverfehler(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? sonst, r.status);
}
/** Die Antwort, wenn sie ok ist – sonst wird ihr Fehler geworfen. */
export async function antwortPruefen(r: Response, sonst?: string): Promise<Response> { if (!r.ok) throw await antwortFehler(r, sonst); return r; }

/** Holt eine Datei vom Server (z. B. ein PDF) – als Inhalt mit dem Namen, den der Server ihr gibt. Ohne body: einfaches Holen (GET). */
export const holeDatei = (pfad: string, body?: unknown): Promise<{ blob: Blob; name: string }> => mitWarteHinweis(async () => {
  let r: Response;
  try { r = await fetch(pfad, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Netzfehler('Keine Verbindung zum Server'); }
  await antwortPruefen(r);
  return { blob: await r.blob(), name: decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'Datei') };
});

/** Holt eine Datei vom Server und legt sie über den Browser beim Benutzer ab (Baustein „Herunterladen“) – fertig, wenn sie da ist.
 *  Ohne body: einfaches Holen (GET). */
export async function ladeDatei(pfad: string, body?: unknown): Promise<void> {
  const d = await holeDatei(pfad, body);
  herunterladen(d.blob, d.name);
}

/** Den Druckdialog des Browsers für ein PDF öffnen, das schon da ist (z. B. die Seiten eines Formats – „Drucken nach Format“). */
export function druckeBlob(blob: Blob): void {
  const rahmen = document.createElement('iframe');
  rahmen.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  rahmen.src = URL.createObjectURL(blob);
  rahmen.onload = () => { rahmen.contentWindow?.focus(); rahmen.contentWindow?.print(); };
  document.body.appendChild(rahmen);
  setTimeout(() => { URL.revokeObjectURL(rahmen.src); rahmen.remove(); }, 10 * 60000);   // der Druckdialog braucht das PDF, solange er offen ist
}

export function neueKennung(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // ohne https bietet der Browser randomUUID nicht an
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
