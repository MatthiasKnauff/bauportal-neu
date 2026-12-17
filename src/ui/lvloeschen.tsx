// LV löschen wie im bisherigen Bauportal (dort 12.11.2026; hier nachgezogen 11.12.2026 – vorher ging die ganze Kette mit in den Papierkorb):
// ohne Angebote, Auftrag und Rechnungen einfach in den Papierkorb. Sonst zeigt das Fenster die Kette – was aus der Ausschreibung geht und
// was bleibt – und will die LV-Nummer; gelöscht wird dann nur das LV (Feld lv_weg): Angebote, Auftrag, Aufmaß und Rechnungen bleiben
// unverändert, das LV steht nur nicht mehr in der Ausschreibung. „Archivieren statt löschen“ nimmt es aus den Listen. Was dazugehört, ergibt sich aus den Verweisen der
// Modelle der AVA (jedes Objekt, das auf etwas aus der Kette verweist, gehört dazu) – kein eigenes Verzeichnis.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage } from '../kern/befehl';
import { eigenesLoeschen } from './baukasten/detailkarte';
import { loeschAssistent } from './baukasten/loeschassistent';
import { Dialog } from './baukasten/dialog';
import { ausfuehren, ausfuehrenMehrere, lebende, rueckgaengig, sicht } from './unterbau/abgleich';
import { ich, zustand } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { nummerUndName } from '../kern/werttext';

const [mehrere, setMehrere] = createSignal<string[] | null>(null);
/** Mehrere LVs auf einmal löschen (Wunsch 15.12.2026: mit Strg/Umschalt in der LV-Liste gewählt) */
export const lvsLoeschen = (ids: string[]) => (ids.length === 1 ? loeschAssistent({ objekt: 'lv', id: ids[0]! }) : setMehrere(ids));
// ein LV: der Löschassistent (17.12.2026) – die Kette mit Bieter:innen, Auftrag und Rechnungen, vorgewählt das LV mit allem, was daran hängt
eigenesLoeschen.lv = (z) => loeschAssistent({ objekt: 'lv', id: z.id });

/** Die Kette eines LV: je Objekt der AVA die Einträge, die (über Verweise, auch mehrstufig) an ihm hängen. */
function kette(lv: string): { objekt: string; titel: string; ids: string[] }[] {
  const ava = zustand()?.module.find((m) => m.id === 'ava');
  const modelle = (ava?.objekte ?? []).filter((m) => m.name !== 'lv');
  const drin = new Set([lv]), je = new Map<string, Set<string>>();
  for (let neu = true; neu;) {
    neu = false;
    for (const m of modelle) {
      const vf = m.felder.filter((f) => f.art === 'verweis').map((f) => f.name);
      for (const z of lebende(m.name)) {
        if (drin.has(z.id) || !vf.some((n) => drin.has(String(z.werte[n] ?? '')))) continue;
        drin.add(z.id); neu = true;
        (je.get(m.name) ?? je.set(m.name, new Set()).get(m.name)!).add(z.id);
      }
    }
  }
  return modelle.filter((m) => je.get(m.name)?.size).map((m) => ({ objekt: m.name, titel: je.get(m.name)!.size === 1 ? m.titel : m.titelMehrzahl, ids: [...je.get(m.name)!] }));
}

/** LV zurück in die Ausschreibung (nach „LV löschen“ mit Kette). */
export const lvWiederherstellen = (id: string) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: id, werte: { lv_weg: '' } }, 'LV wiederhergestellt');

/** Mehrere LVs: je LV wie beim einzelnen – ohne Vereinbartes in den Papierkorb, mit Angeboten, Auftrag oder Rechnungen nur aus der
 *  Ausschreibung (die Kette bleibt). Alles in einem Schritt (ein Rückgängig); mit Kette zum Bestätigen die Zahl der LVs eintippen. */
function MehrereFenster(p: { ids: string[] }) {
  const je = createMemo(() => p.ids.filter((id) => sicht.lv?.[id]).map((id) => {
    const k = kette(id), n = (o: string) => k.find((x) => x.objekt === o)?.ids.length ?? 0;
    const mitKette = n('angebot') > 0 || n('rechnung') > 0 || lebende('angebot').some((a) => a.werte.lv === id && a.werte.beauftragt === true);
    return { id, name: nummerUndName(sicht.lv![id]!.werte) || 'LV', k, mitKette, pos: n('lv_position') };
  }));
  const [getippt, setGetippt] = createSignal('');
  const mitKette = () => je().filter((x) => x.mitKette).length;
  const zu = () => setMehrere(null);
  const loeschen = () => {
    const wann = new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    const befehle: Vorlage[] = je().flatMap((x): Vorlage[] => (x.mitKette ? [{ objekt: 'lv', art: 'aendern', objektId: x.id, werte: { lv_weg: `${wann} · ${ich().name}` } }]
      : [...x.k.flatMap((y) => y.ids.map((id): Vorlage => ({ objekt: y.objekt, art: 'loeschen', objektId: id }))), { objekt: 'lv', art: 'loeschen', objektId: x.id }]));
    zu(); ausfuehrenMehrere(befehle, `${je().length} LVs gelöscht`);
    hinweis(`${je().length} LVs gelöscht.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const archivieren = () => { zu(); ausfuehrenMehrere(je().map((x): Vorlage => ({ objekt: 'lv', art: 'aendern', objektId: x.id, werte: { archiviert: true } })), `${je().length} LVs archiviert`);
    hinweis(`${je().length} LVs im Archiv.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  return (
    <Dialog titel={`${je().length} Leistungsverzeichnisse löschen`} onAbbrechen={zu}
      knoepfe={<><button type="button" class="knopf" onClick={zu}>Abbrechen</button><button type="button" class="knopf" onClick={archivieren}>Archivieren statt löschen</button>
        <button type="button" class="knopf gefahr" disabled={!!mitKette() && getippt().trim() !== String(je().length)} onClick={loeschen}>{je().length} LVs löschen</button></>}>
      <ul class="lv-mehrere">
        <For each={je()}>{(x) => <li><b>{x.name}</b> <span class="still-text">{x.mitKette ? '– nur aus der Ausschreibung: Angebote, Auftrag und Rechnungen bleiben' : `– mit ${x.pos} ${x.pos === 1 ? 'Position' : 'Positionen'} in den Papierkorb`}</span></li>}</For>
      </ul>
      <Show when={mitKette()}><label class="feld"><span>Zum Bestätigen die Zahl der LVs eintippen ({je().length})</span><input value={getippt()} inputmode="numeric" aria-label="Zahl der LVs zum Bestätigen" onInput={(e) => setGetippt(e.currentTarget.value)} /></label></Show>
      <p class="still-text klein-text">„Rückgängig“ holt alle zurück – in einem Schritt.</p>
    </Dialog>
  );
}

/** Einmal in der App eingehängt. */
export function LvLoeschen() {
  return <Show when={mehrere()} keyed>{(ids) => <MehrereFenster ids={ids} />}</Show>;
}
