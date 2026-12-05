// Korb (wie im bisherigen Bauportal): in den Baudaten Positionen sammeln – je Person, auf allen Geräten gleich (Objekt korb_position,
// jede Änderung ein Befehl mit Rückgängig). In der Ausschreibung steht er in der Kopierquelle als „Baudaten-Korb“; nach dem Übernehmen
// fragt sie, ob er geleert werden soll. Hier: Knopf an der Karte, Kontextmenü der Liste, Reiter „Korb“ rechts.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { ausfuehrenMehrere, lebende, rueckgaengig } from './unterbau/abgleich';
import { ich, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import type { Menuepunkt } from './baukasten/kontextmenue';
import type { AuswahlBefehl } from './baukasten/auswahl';
import type { Knopf } from './baukasten/menueleiste';
import { karteOeffnen } from './kartendialog';
import { darf } from './unterbau/api';
import type { KartenReiter } from './baukasten/kartenrahmen';

/** Kataloge, aus denen gesammelt wird (Nachschlagen der Baudaten). */
export const KORB_QUELLEN = ['position', 'importposition', 'katalogposition'] as const;

/** Meine Positionen im Korb, in der Reihenfolge, in der sie dazukamen. */
export const korb = (): Zeile[] => lebende('korb_position').filter((x) => x.werte.benutzer === ich().id).sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0));
const eintrag = (quelle: string, schluessel: string) => korb().find((x) => x.werte.quelle === quelle && x.werte.schluessel === schluessel);
/** Die Position, wie sie beim Sammeln war (alle Felder des Katalogs) – so geht sie ins LV wie aus dem Katalog selbst. */
export const korbWerte = (z: Zeile): Werte => { try { return JSON.parse(String(z.werte.werte ?? '{}')) as Werte; } catch { return {}; } };

export function inKorb(quelle: string, zeilen: Zeile[]): void {
  const neu = zeilen.filter((z) => !eintrag(quelle, z.id));
  if (!neu.length) return;
  const reihe = Math.max(0, ...korb().map((x) => Number(x.werte.reihe ?? 0)));
  ausfuehrenMehrere(neu.map((z, i) => ({ objekt: 'korb_position', art: 'anlegen', objektId: neueKennung(),
    werte: { benutzer: ich().id, quelle, schluessel: z.id, code: String(z.werte.code ?? ''), kurz: String(z.werte.kurz ?? ''), einheit: String(z.werte.einheit ?? ''), werte: JSON.stringify(z.werte), reihe: reihe + i + 1 } })),
  neu.length === 1 ? 'In den Korb gelegt' : `${neu.length} Positionen in den Korb gelegt`);
}
export function ausKorb(ids: string[], titel = 'Aus dem Korb genommen'): void {
  if (!ids.length) return;
  ausfuehrenMehrere(ids.map((id) => ({ objekt: 'korb_position', art: 'loeschen', objektId: id })), titel);
  hinweis(`${titel}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}
export const korbLeeren = () => ausKorb(korb().map((x) => x.id), 'Korb geleert');

/** An der Karte einer Position: hinein oder wieder heraus. */
/** Stellschraube „nurKnopf“: nur der Knopf, ohne eigene Zeile – für eine Knopfreihe (z. B. die Karte einer Position). */
export function KorbKnopf(p: { quelle: string; zeile: Zeile; nurKnopf?: boolean }): JSX.Element {
  const e = () => eintrag(p.quelle, p.zeile.id);
  const knopf = <button type="button" class="knopf klein" classList={{ haupt: !!e() }} title={e() ? 'Aus dem Korb nehmen' : 'Sammeln – in der Ausschreibung unter Kopierquelle „Baudaten-Korb“'}
    onClick={() => (e() ? ausKorb([e()!.id]) : inKorb(p.quelle, [p.zeile]))}>{e() ? '✓ Im Korb' : '＋ In den Korb'}</button>;
  return p.nurKnopf ? knopf : <div class="reihe korb-knopf">{knopf}</div>;
}

// was gerade per Drag & Drop aus einer Liste der Baudaten kommt
let zug: { quelle: string; zeilen: Zeile[] } | null = null;

/** Reiter „Korb“ rechts in den Baudaten (wie bisher): was gesammelt ist, einzeln herausnehmen oder leeren. */
export function KorbListe(): JSX.Element {
  const [ziel, setZiel] = createSignal(false);
  return <div class="korb-liste" classList={{ ziel: ziel() }} onDragOver={(e) => { if (zug) { e.preventDefault(); setZiel(true); } }} onDragLeave={() => setZiel(false)}
    onDrop={(e) => { e.preventDefault(); setZiel(false); if (zug) inKorb(zug.quelle, zug.zeilen); zug = null; }}>
    <p class="still-text klein-text">{korb().length} {korb().length === 1 ? 'Position' : 'Positionen'} – in der Ausschreibung unter Kopierquelle „Baudaten-Korb“ übernehmen.</p>
    <Show when={korb().length} fallback={<p class="still-text">Der Korb ist leer. Positionen mit „＋ In den Korb“ an der Karte, über die rechte Maustaste, mehrere mit Haken oder per Drag & Drop hierher sammeln.</p>}>
      <ul role="list" aria-label="Positionen im Korb">
        <For each={korb()}>{(x) => <li class="korb-zeile">
          <span class="korb-nr">{String(x.werte.code ?? '')}</span><span class="korb-text">{String(x.werte.kurz ?? '')}</span><span class="korb-eh">{String(x.werte.einheit ?? '')}</span>
          <button type="button" class="knopf klein still" title="Aus dem Korb nehmen" aria-label={`${String(x.werte.kurz ?? '')} aus dem Korb nehmen`} onClick={() => ausKorb([x.id])}>✕</button>
        </li>}</For>
      </ul>
      <div class="reihe"><button type="button" class="knopf klein gefahr" onClick={korbLeeren}>Korb leeren</button></div>
    </Show>
  </div>;
}

const [reiterWahl, setReiterWahl] = createSignal<string | null>(null);
/** Stellschrauben für das Nachschlagen eines Katalogs: Kontextmenü, Kennzeichen „im Korb“, Reiter rechts. */
export function korbStellschrauben(quelle: string): { zeilenMenue: (z: Zeile) => Menuepunkt[]; zeilenKlasse: (z: Zeile) => Record<string, boolean>;
  detailsReiter: { reiter: KartenReiter[]; wahl: () => string | null; onWahl: (titel: string | null) => void };
  auswahlBefehle: (zeilen: (ids: string[]) => Zeile[]) => AuswahlBefehl[]; ziehen: (zeilen: Zeile[], e: DragEvent) => void } {
  return {
    // wie bisher: mehrere wählen, dann „＋ In den Korb“ oder „Aus dem Korb“
    auswahlBefehle: (zeilen) => [
      { titel: '＋ In den Korb', tun: (ids) => { inKorb(quelle, zeilen(ids)); setReiterWahl('Korb'); } },
      { titel: 'Aus dem Korb', tun: (ids) => ausKorb(ids.map((id) => eintrag(quelle, id)?.id).filter((x): x is string => !!x)),
        gesperrt: (ids) => (ids.some((id) => eintrag(quelle, id)) ? undefined : 'Keine der gewählten liegt im Korb') },
    ],
    ziehen: (zeilen, e) => { zug = { quelle, zeilen }; setReiterWahl('Korb'); e.dataTransfer?.setData('text/plain', zeilen.map((z) => String(z.werte.kurz ?? '')).join('\n')); },
    zeilenMenue: (z) => [eintrag(quelle, z.id) ? { titel: 'Aus dem Korb nehmen', tun: () => ausKorb([eintrag(quelle, z.id)!.id]) }
      : { titel: 'In den Korb', tun: () => { inKorb(quelle, [z]); setReiterWahl('Korb'); } }],
    zeilenKlasse: (z) => ({ 'im-korb': !!eintrag(quelle, z.id) }),
    detailsReiter: { reiter: [{ titel: 'Korb', inhalt: () => <KorbListe /> }], wahl: reiterWahl, onWahl: setReiterWahl },
  };
}

/** ＋ Eigene Position (wie bisher oben in den Baudaten): legt sie an und öffnet ihre Karte – Kurztext und alles Weitere dort. */
function eigeneNeu(): void {
  const id = neueKennung();
  ausfuehrenMehrere([{ objekt: 'eigene_position', art: 'anlegen', objektId: id, werte: { kurz: 'Neue eigene Position' } }], 'Eigene Position anlegen');
  karteOeffnen({ objekt: 'eigene_position', id, titel: 'Eigene Position' });
}

/** Oben in den Baudaten (wie bisher): ＋ Eigene Position und der Korb mit Anzahl (zeigt rechts den Reiter „Korb“). */
export function baudatenKnoepfe(_quelle: string): Knopf[] {
  return [
    ...(darf('eigene_position', 'schreiben') ? [{ titel: 'Eigene Position', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => eigeneNeu() }] : []),
    { titel: `Korb${korb().length ? ` ${korb().length}` : ''}`, zeichen: 'liste', gruppe: 'Korb', an: reiterWahl() === 'Korb', tun: () => setReiterWahl(reiterWahl() === 'Korb' ? null : 'Korb') },
  ];
}
