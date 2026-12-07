// Kopierquelle (wie im bisherigen Bauportal, Reiter „Baudaten“): rechts neben dem LV ein anderes LV (dieses oder ein anderes Projekt), ein
// Katalog als Baum (katalogbaum.tsx) oder der Baudaten-Korb – nur lesen. Zeilen anhaken (ein Titel bringt alles darunter mit) und „← Übernehmen“: sie kommen unter die
// markierte Zeile des LV (ohne Markierung ans Ende der Ebene, in der zuletzt gearbeitet wurde). Mengen und Preise wahlweise.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { lvZeilen } from '../module/ava/lvbaum';
import { ablageAus, ablageAusKatalog, type Ablage } from '../module/ava/kopierquelle';
import { istText } from '../kern/lvarten';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Ebenen, astKlappen, Klappe, Ordner } from './baukasten/baum';
import { lvFolge } from './avakopf';
import { lebende, sicht } from './unterbau/abgleich';
import { faktorVon } from './umrechnung';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { merken as speichern, holen } from './unterbau/speicher';
import { Dialog } from './baukasten/dialog';
import { KatalogBaum, katalogeLaden, katalogNamen, type Katalogzeile } from './katalogbaum';
import { ausKorb, korb, korbLeeren, korbWerte } from './korb';
import { geld } from '../kern/werttext';

/** Wohin gezogene Zeilen fallen: „LV bearbeiten“ meldet sich hier an (Einfügelinie unter der Maus, Einfügen an der Stelle). */
export interface LvZielfeld { ziel: (ev: PointerEvent) => { nach: string | null; y: number } | null; zug: (z: { nach: string | null; y: number } | null) => void; ablegen: (a: Ablage, nach: string | null) => void; rollen: () => HTMLElement }
export const [lvZielfeld, setLvZielfeld] = createSignal<LvZielfeld | null>(null);
/** Auftrag an „LV bearbeiten“: diese Zeilen einfügen (dort entscheidet die Markierung, wohin). */
export const [lvAblage, setLvAblage] = createSignal<Ablage | null>(null);

// Quellen: ein Katalog als Baum (alle Kataloge des Verbunds: Positionsdatenbank, eingelesene, eigene Positionen – Wunsch 07.12.2026 wie bisher),
// der Baudaten-Korb oder ein LV eines Projekts
const BAUM = 'katalog:baum:', KORB = 'katalog:korb';
const baumName = (q: string) => (q.startsWith(BAUM) ? q.slice(BAUM.length) : null);
const MERKER = 'bp.kopierquelle';
const merken = (w: Record<string, unknown>) => speichern(MERKER, { ...gemerkt(), ...w });
const gemerkt = (): { quelle?: string; lv?: string; mengen?: boolean; preise?: boolean } => holen(MERKER, {});

// Frage nach dem Übernehmen aus dem Korb – außerhalb der Kopierquelle gemerkt: das Einfügen zeichnet die rechte Seite neu
const [korbFrage, setKorbFrage] = createSignal<string[] | null>(null);

/** Reiter „Baudaten“ rechts im LV (wie bisher; Knopf „Baudaten“ in der Menüleiste öffnet ihn). */
export function Kopierquelle(p: { ziel: Zeile }): JSX.Element {
  const g = gemerkt();
  const projekte = () => lebende('projekt').sort((a, b) => Number(b.id === p.ziel.werte.projekt) - Number(a.id === p.ziel.werte.projekt) || String(a.werte.nummer ?? '').localeCompare(String(b.werte.nummer ?? ''), 'de', { numeric: true }));
  katalogeLaden();
  // früher gemerkte Quellen (Positionsdatenbank, eingelesener Katalog, eigene Positionen) sind jetzt Kataloge im Baum
  const alt = (q?: string) => (q === 'katalog:position' ? BAUM + 'Positionsdatenbank' : q?.startsWith('katalog:import:') ? BAUM + q.slice(15) : q === 'katalog:eigen' ? BAUM + 'Eigene Positionen des Büros' : q);
  const [quelle, setQuelle] = createSignal<string>(((q) => (q && (q.startsWith(BAUM) || q === KORB || sicht.projekt?.[q]) ? q : String(p.ziel.werte.projekt ?? '')))(alt(g.quelle)));
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === quelle() && l.id !== p.ziel.id && !l.werte.ohne_lv).sort(lvFolge);
  const [lvWahl, setLvWahl] = createSignal<string | null>(g.lv ?? null);
  const lvId = () => (lvs().some((l) => l.id === lvWahl()) ? lvWahl() : lvs()[0]?.id ?? null);
  const [mengen, setMengen] = createSignal(g.mengen ?? true), [preise, setPreise] = createSignal(g.preise ?? true);
  const [gewaehlt, setGewaehlt] = createSignal<Set<string>>(new Set());
  const [zu, setZu] = createSignal<Set<string>>(new Set());
  // Gliederungspunkte mit ihrer Ebene (1 = oberste) – für „1 2 3 Alle“ und Alt-Klick (ganzer Ast)
  const klappknoten = () => zeilen().filter((z) => z.titel).map((z) => ({ id: z.id, ebene: z.ebene + 1 }));
  // ---- Quelle LV ----
  const positionen = createMemo(() => { const l = lvId(); return l ? lebende('lv_position').filter((q) => q.werte.lv === l && !q.werte.nachtrag) : []; });
  const nachId = createMemo(() => new Map(positionen().map((q) => [q.id, q])));
  const zeilen = createMemo(() => lvZeilen(positionen()));
  const sichtbar = createMemo(() => { const versteckt = new Set<string>(); return zeilen().filter((z) => { if (z.eltern && (versteckt.has(z.eltern) || zu().has(z.eltern))) { versteckt.add(z.id); return false; } return true; }); });
  const [suche, setSuche] = createSignal('');   // Baudaten-Korb: grenzt ein
  const katalog = () => quelle() === KORB || !!baumName(quelle());
  // im Baum geladene Katalogzeilen – für „Übernehmen“ der angehakten
  const geladen = new Map<string, Katalogzeile>();
  // ---- Quelle Baudaten-Korb (wie bisher): was in den Baudaten gesammelt ist, alles da – die Suche grenzt nur ein ----
  const korbTreffer = createMemo(() => { const w = suche().toLowerCase().split(/\s+/).filter(Boolean);
    return korb().map((x) => ({ id: x.id, werte: korbWerte(x) })).filter((t) => w.every((x) => [t.werte.code, t.werte.kurz, t.werte.grundtext].join(' ').toLowerCase().includes(x))); });
  const liste = () => (quelle() === KORB ? korbTreffer() : [...gewaehlt()].map((id) => geladen.get(id)).filter((z): z is Katalogzeile => !!z));
  // nach dem Übernehmen aus dem Korb (wie bisher): leeren? – alles übernommen: leeren oder behalten; ein Teil: die übernommenen heraus, alles leeren oder behalten
  const nachKorb = (ids: string[]) => { if (quelle() === KORB && ids.length) setKorbFrage(ids); };
  const umschalten = (id: string) => { const n = new Set(gewaehlt()); if (n.has(id)) n.delete(id); else n.add(id); setGewaehlt(n); };
  const anzahl = () => (katalog() ? gewaehlt().size : ablage().filter((x) => !x.titel).length);
  const ablage = (): Ablage => (katalog() ? ablageAusKatalog(liste().filter((t) => gewaehlt().has(t.id)).map((t) => t.werte), { preise: preise(), umrechnen: faktorVon })
    : ablageAus(zeilen(), (id) => nachId().get(id)?.werte, [...gewaehlt()], { mengen: mengen(), preise: preise() }));
  // Ziehen ins LV (Baustein Zeilen ziehen): die angefasste Zeile kommt zur Auswahl, alle gewählten wandern an die Einfügelinie
  const ziehen = (e: PointerEvent, id: string) => {
    const f = lvZielfeld(); if (e.button !== 0 || !f || (e.target as Element).closest('input, button, .klappe')) return;
    zeilenZiehen<{ nach: string | null; y: number }>({ start: e, rollen: f.rollen(),
      ids: () => { if (!gewaehlt().has(id)) setGewaehlt(new Set([...gewaehlt(), id])); return [...gewaehlt()]; },
      ziel: (ev) => f.ziel(ev), onZug: (z) => f.zug(z?.ziel ?? null),
      onAblegen: (z) => { const a = ablage(); if (a.length) { const ids = [...gewaehlt()]; f.ablegen(a, z.ziel.nach); setGewaehlt(new Set<string>()); nachKorb(ids); } } });
  };
  const uebernehmen = () => { const a = ablage(); if (!a.length) return; const ids = [...gewaehlt()]; setLvAblage(a); setGewaehlt(new Set<string>()); nachKorb(ids); };
  const quellen = () => [...katalogNamen().map((k) => ({ wert: BAUM + k, titel: `${k} (Katalog)` })), { wert: KORB, titel: `Baudaten-Korb (${korb().length})` },
    ...projekte().map((x) => ({ wert: x.id, titel: [x.werte.nummer, x.werte.name].filter(Boolean).join(' · ') + (x.id === p.ziel.werte.projekt ? ' (dieses Projekt)' : '') }))];
  return (
    <div class="kopierquelle lv-quelle">
      <div class="kq-kopf">
        <Auswahlliste titel="Quelle" vorsatz="Quelle:" optionen={quellen()} wert={quelle()} onWert={(w) => { setQuelle(w); setGewaehlt(new Set<string>()); merken({ quelle: w }); }} />
        <Show when={!katalog()}>
          <Auswahlliste titel="LV der Quelle" vorsatz="LV:" platzhalter="kein LV" optionen={lvs().map((l) => ({ wert: l.id, titel: [l.werte.nummer, l.werte.name].filter(Boolean).join(' · ') }))} wert={lvId()}
            onWert={(w) => { setLvWahl(w); setGewaehlt(new Set<string>()); merken({ lv: w }); }} />
        </Show>
        <Show when={quelle() === KORB}>
          <input type="search" class="kq-suche" placeholder="Im Korb suchen" aria-label="Baudaten-Korb durchsuchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} />
        </Show>
        <div class="kq-optionen">
          <Show when={!katalog()}><label><input type="checkbox" checked={mengen()} onChange={(e) => { setMengen(e.currentTarget.checked); merken({ mengen: e.currentTarget.checked }); }} /> Mengen</label></Show>
          <label title={katalog() ? 'Mittlerer Preis des Katalogs, auf heute und die Region umgerechnet, als Schätzpreis' : 'Preise der Quelle als Schätzpreis'}><input type="checkbox" checked={preise()} onChange={(e) => { setPreise(e.currentTarget.checked); merken({ preise: e.currentTarget.checked }); }} /> Preise als Schätzung</label>
        </div>
      </div>
      <Show when={!katalog() && zeilen().some((z) => z.titel)}><div class="kq-alle"><Ebenen knoten={klappknoten()} zu={zu()} onZu={setZu} was="Gliederungspunkte" /></div></Show>
      <div class="kq-liste" role="list" aria-label="Zeilen der Kopierquelle">
        <Show when={katalog()} fallback={
          <Show when={sichtbar().length} fallback={<p class="still-text">{lvId() ? 'Dieses LV hat noch keine Zeilen.' : 'In diesem Projekt gibt es kein anderes LV.'}</p>}>
            <For each={sichtbar()}>{(z) => {
              const q = () => nachId().get(z.id)?.werte ?? {};
              return <div role="listitem" class="kq-zeile" classList={{ titel: z.titel, an: gewaehlt().has(z.id) }} style={{ 'padding-left': `calc(${z.ebene * 14 + 4} * var(--px))` }} onClick={() => umschalten(z.id)} onPointerDown={(e) => ziehen(e, z.id)}>
                <input type="checkbox" checked={gewaehlt().has(z.id)} aria-label={z.titel ? 'Titel mit allem darunter wählen' : 'Position wählen'} onClick={(e) => e.stopPropagation()} onChange={() => umschalten(z.id)} />
                <Show when={z.titel} fallback={<i class="klappe-platz" />}><Klappe zu={zu().has(z.id)} onKlick={(e) => setZu(astKlappen(zu(), klappknoten(), z.id, e.altKey))} /><Ordner offen={!zu().has(z.id)} /></Show>
                <span class="kq-oz">{z.oz}</span><span class="kq-text" title={String(q().langtext ?? '')}>{String(q().kurztext ?? '')}</span>
                <Show when={!z.titel && !istText(q().art)}><span class="kq-menge">{q().menge == null ? '' : `${String(q().menge).replace('.', ',')} ${String(q().einheit ?? '')}`}</span><span class="kq-ep">{geld(q().ep == null || q().ep === '' ? null : Number(q().ep))}</span></Show>
              </div>;
            }}</For>
          </Show>}>
          <Show when={baumName(quelle())} keyed fallback={
            <Show when={liste().length} fallback={<p class="still-text">{korb().length ? 'Nichts gefunden.' : 'Der Korb ist leer – in den Baudaten Positionen mit „＋ In den Korb“ sammeln.'}</p>}>
              <For each={liste()}>{(t) => <div role="listitem" class="kq-zeile" classList={{ an: gewaehlt().has(t.id) }} onClick={() => umschalten(t.id)} onPointerDown={(e) => ziehen(e, t.id)}>
                <input type="checkbox" checked={gewaehlt().has(t.id)} aria-label="Position wählen" onClick={(e) => e.stopPropagation()} onChange={() => umschalten(t.id)} />
                <span class="kq-oz">{String(t.werte.code ?? '')}</span><span class="kq-text" title={String(t.werte.grundtext ?? '')}>{String(t.werte.kurz ?? '')}</span>
                <span class="kq-menge">{String(t.werte.einheit ?? '')}</span><span class="kq-ep">{geld(t.werte.ep_mittel == null || t.werte.ep_mittel === '' ? null : Number(t.werte.ep_mittel) * faktorVon(t.werte))}</span></div>}</For>
            </Show>}>
            {(k) => <KatalogBaum katalog={k} gewaehlt={gewaehlt()} onWahl={setGewaehlt} onGeladen={(z) => z.forEach((x) => geladen.set(x.id, x))} preise={preise()} ziehen={ziehen} />}
          </Show>
        </Show>
      </div>
      <div class="kq-fuss">
        <span class="still-text klein-text">{anzahl() ? `${anzahl()} ${anzahl() === 1 ? 'Position' : 'Positionen'} gewählt` : 'Anhaken wählt · ein Titel bringt alles darunter mit'}</span>
        <button type="button" class="knopf haupt" disabled={!anzahl() && !ablage().length} title="Unter der markierten Zeile des LV einfügen (ohne Markierung ans Ende der Ebene)" onClick={uebernehmen}>← Übernehmen</button>
      </div>
    </div>
  );
}

/** Nach dem Übernehmen aus dem Korb (wie bisher): leeren? – einmal in der App eingehängt. */
export function KorbNachUebernehmen(): JSX.Element {
  return (
    <Show when={korbFrage()}>{(ids) => { const alle = () => ids().length >= korb().length;
        const zu = () => setKorbFrage(null);
        return <Dialog titel="Korb" onAbbrechen={zu} knoepfe={<>
          <button type="button" class="knopf" onClick={zu}>Korb behalten</button>
          <Show when={!alle()}><button type="button" class="knopf" onClick={() => { korbLeeren(); zu(); }}>Ganzen Korb leeren</button></Show>
          <button type="button" class="knopf haupt" onClick={() => { if (alle()) korbLeeren(); else ausKorb(ids(), 'Übernommene aus dem Korb genommen'); zu(); }}>{alle() ? 'Korb leeren' : 'Übernommene herausnehmen'}</button></>}>
          <p>{alle() ? 'Alle Positionen aus dem Korb übernommen. Den Korb leeren?' : `${ids().length} von ${korb().length} Positionen aus dem Korb übernommen. Sollen die übernommenen aus dem Korb genommen werden?`}</p>
        </Dialog>; }}</Show>
  );
}
