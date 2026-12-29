// Schätzpreise aus den Baudaten für Positionen ohne Preis (Entscheidung 18.12.2026): beim Ziehen von ausschreiben.de und über
// „Schätzpreise suchen“ im LV. Ab 60 % Nähe gilt die ähnlichste Katalogposition, darunter stehen die drei ähnlichsten zur Wahl.
// Preisart wie in der Kopierquelle (dort „ohne Preise“ gewählt: Katalog mittel – hier wird ja ausdrücklich ein Preis gesucht).
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Werte } from '../kern/modell';
import { epText } from '../kern/werttext';
import { PREISART, type Preisart } from '../module/kataloge/erfahrung';
import { aehnlicheKatalogpositionen, automatisch, schaetzName, schaetzWerte, type Kandidat } from '../module/kataloge/schaetzpreis';
import { katalogEpNach } from './katalogpreise';
import { holen } from './unterbau/speicher';
import { ruf } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { istHinweis } from '../kern/lvarten';
import { istZuschlag } from '../module/ava/rechnung';

export const schaetzPreisart = (): Preisart => { const a = holen<{ preisart?: Preisart }>('bp.kopierquelle', {}).preisart; return a && a in PREISART && a !== 'aus' ? a : 'mittel'; };

/** Die drei ähnlichsten Katalogpositionen (Volltextsuche am Server, Nähe und Einheit hier) mit ihrem Preis nach der Wahl. */
export async function kandidatenSuchen(kurz: string, einheit: string): Promise<(Kandidat & { ep: number | null })[]> {
  if (!kurz.trim()) return [];
  const { zeilen } = await ruf<{ zeilen: { id: string; werte: Werte }[] }>(`/api/nachschlagen/katalogposition?anzahl=40&aehnlich=${encodeURIComponent(kurz)}`);
  const art = schaetzPreisart();
  return aehnlicheKatalogpositionen(kurz, einheit, zeilen).map((k) => ({ ...k, ep: katalogEpNach(art, k.werte) })).filter((k) => k.ep != null);
}

export type Gesetzt = { id: string; werte: Werte }[];
/** Braucht diese Position einen Schätzpreis? Eine echte Position (kein Titel, kein Hinweis, kein Zuschlag) mit Kurztext und ohne EP – im LV und beim Aufteilen gleich. */
export const ohnePreis = (q: { werte: Werte }): boolean => q.werte.art !== 'titel' && !istHinweis(q.werte.art) && !istZuschlag(q.werte.art) && (q.werte.ep == null || q.werte.ep === '') && !!String(q.werte.kurztext ?? '').trim();
export type Offen = { id: string; oz: string; kurz: string; einheit: string; kandidaten: (Kandidat & { ep: number | null })[] };
/** Schätzpreise für Positionen: automatisch, wo ein Treffer ab 60 % da ist (gesetzt), die übrigen mit Kandidaten zurück (zur Wahl). */
export async function schaetzpreiseSuchen(pos: { id: string; werte: Werte }[]): Promise<{ gesetzt: Gesetzt; offen: Offen[] }> {
  const gesetzt: Gesetzt = [], offen: Offen[] = [], art = schaetzPreisart();
  const je = async (p: { id: string; werte: Werte }) => {
    const kurz = String(p.werte.kurztext ?? ''), eh = String(p.werte.einheit ?? '');
    const k = await kandidatenSuchen(kurz, eh);
    const w = automatisch(k) ? schaetzWerte(k[0]!, k[0]!.ep, art, !!eh.trim()) : null;
    if (w) gesetzt.push({ id: p.id, werte: w }); else if (k.length) offen.push({ id: p.id, oz: String(p.werte.oz ?? ''), kurz, einheit: eh, kandidaten: k });
  };
  for (let i = 0; i < pos.length; i += 4) await Promise.all(pos.slice(i, i + 4).map(je));   // je vier Positionen gleichzeitig
  offen.sort((a, b) => pos.findIndex((x) => x.id === a.id) - pos.findIndex((x) => x.id === b.id));
  return { gesetzt, offen };
}

/** Wahl für die Positionen ohne sicheren Treffer: je Position eine der drei ähnlichsten oder „ohne Preis“. */
export function SchaetzpreisFenster(p: { offen: Offen[]; setzen: (l: Gesetzt) => void; onZu: () => void }): JSX.Element {
  const [wahl, setWahl] = createSignal<Record<string, string>>({});
  const art = schaetzPreisart();
  const ok = () => { const l: Gesetzt = [];
    for (const o of p.offen) { const k = o.kandidaten.find((x) => x.id === wahl()[o.id]); const w = k ? schaetzWerte(k, k.ep, art, !!o.einheit.trim()) : null; if (w) l.push({ id: o.id, werte: w }); }
    if (l.length) p.setzen(l); p.onZu(); };
  return <Dialog titel="Schätzpreise aus den Baudaten" unter={PREISART[art]} breite={760} onAbbrechen={p.onZu} geaendert={() => Object.keys(wahl()).length > 0}
    knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <p class="still-text">Für diese Positionen gibt es keine Position der Baudaten, die zu mindestens 60 % passt. Ähnliche zur Wahl:</p>
    <div class="sp-liste"><For each={p.offen}>{(o) => <div class="sp-zeile">
      <span class="sp-pos"><b>{o.oz}</b> {o.kurz}<Show when={o.einheit}> <span class="still-text">({o.einheit})</span></Show></span>
      <Auswahlliste titel={`Schätzpreis für ${o.oz}`} wert={wahl()[o.id] ?? ''} onWert={(w) => setWahl({ ...wahl(), [o.id]: w })}
        optionen={[{ wert: '', titel: 'ohne Preis' }, ...o.kandidaten.map((k) => ({ wert: k.id, titel: `${Math.round(k.naehe * 100)} % · ${epText(k.ep!)} € je ${String(k.werte.einheit ?? '')} · ${schaetzName(k.werte)}` }))]} />
    </div>}</For></div>
  </Dialog>;
}
