// Gebäudemodell → mehrere LVs (Wunsch 05.12.2026): bei der Übernahme entscheiden, welche Leistungen in welches LV gehen. Vorschlag: je
// Leistungsbereich (ohne Position aus dem Baukasten: je Kostengruppe) ein LV – ein vorhandenes LV mit passendem Gewerk oder Namen wird
// ergänzt, sonst ein neues angelegt. Was schon in einem LV steht, bleibt dort (es gleicht sich über die Leiste über dem LV ab).
// Alles läuft als ein Schritt (ein Rückgängig). Die Rechnung steckt in module/ava/modellplan.ts (aufteilung je Zeile).
import { naechsteLaufnummer } from '../kern/modell';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { einVorgang, type Vorlage, type Zeile } from '../kern/befehl';
import { quelleVon } from '../module/ava/lvplan';
import { MODELL, gliederungText, ueberListen } from '../module/ava/modellplan';
import { Auswahlliste } from './baukasten/auswahlliste';
import { lvAbgleichBefehle, lvName, lvOffen, lvVersion, modellBauteile, modellQuelle, positionenVon } from './lvquelle';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { nachNummer } from '../kern/werttext';
import { ohnePreis, schaetzpreiseSuchen } from './schaetzpreis';

/** Je LV aus dem Modell: Leistungen im Block, Titel nach Kostengruppe – ein LV je Leistungsbereich braucht keinen Titel je Bereich. */
const GLIEDERUNG = gliederungText({ bloecke: 'leistung', ebenen: 'gliederung', titel: 'kg' });
const NEU = 'neu', NICHT = '';
const flach = (s: string) => s.toLowerCase().replace(/^[\d\s.]+/, '').replace(/arbeiten$/, '').trim();
/** Gewerk nach VOB/C zum Leistungsbereich (z. B. „012 Mauerarbeiten“ → Mauerarbeiten, DIN 18330) – gleicher Name zuerst, sonst der eine enthält den anderen.
 *  Neue LVs bekommen es gleich (19.12.2026: vorher ohne Gewerk – „Firmen mit passendem Gewerk oben“ griff dann nicht). */
function gewerkZu(bereich: string): string | null {
  const f = flach(bereich); if (f.length < 3) return null;
  const alle = lebende('gewerk').map((g) => ({ id: g.id, n: flach(String(g.werte.name ?? '')) })).filter((g) => g.n.length > 2);
  // erst gleich, dann ein Gewerk, das den Bereich ganz enthält (Dachabdichtung → Dachdeckungs- und Dachabdichtungsarbeiten), dann das längste, das im Bereich steckt
  return (alle.find((g) => g.n === f) ?? alle.find((g) => g.n.includes(f)) ?? alle.filter((g) => f.includes(g.n)).sort((x, y) => y.n.length - x.n.length)[0])?.id ?? null;
}

export interface Aufteilen { gruppen: () => { name: string; anzahl: number; schon: string[] }[]; ziel: (g: string) => string; setZiel: (g: string, z: string) => void; ausfuehren: () => string[] }

/** Rechnung und Wahl – ausfuehren legt an und gleicht ab, gibt die Kennungen der betroffenen LVs zurück. */
export function aufteilenAnlegen(projekt: string): Aufteilen {
  const q = modellQuelle(projekt);
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === projekt && lvOffen(l))
    .sort(nachNummer);
  // je Gruppe: Zahl der Positionen und in welchen LVs davon schon etwas steht (jedes LV in seiner eigenen Gliederung gerechnet)
  const gruppen = createMemo(() => {
    const m = new Map<string, { name: string; anzahl: number; schon: string[] }>();
    for (const z of q.plan()) if (z.art === 'normal') { const g = z.aufteilung || 'ohne Zuordnung'; (m.get(g) ?? m.set(g, { name: g, anzahl: 0, schon: [] }).get(g)!).anzahl++; }
    for (const lv of lebendeMit('lv', 'projekt', projekt)) {
      const im = new Set(positionenVon(lv.id).filter((x) => quelleVon(x) === MODELL).map((x) => String(x.werte.quelle)));
      if (!im.size) continue;
      for (const z of q.plan(lv)) if (z.art === 'normal' && im.has(z.schluessel)) { const e = m.get(z.aufteilung || 'ohne Zuordnung'); if (e && !e.schon.includes(lv.id)) e.schon.push(lv.id); }
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  });
  /** Vorschlag: das LV, in dem die Gruppe schon steht – sonst eines mit passendem Gewerk oder Namen – sonst neu. */
  const vorschlag = (g: { name: string; schon: string[] }): string => {
    const offen = lvs().map((l) => l.id);
    const da = g.schon.find((x) => offen.includes(x)); if (da) return da;
    const f = flach(g.name);
    const passt = lvs().find((l) => { const n = [String(sicht.gewerk?.[String(l.werte.gewerk ?? '')]?.werte.name ?? ''), String(l.werte.name ?? '')].map(flach).filter(Boolean);
      return f.length > 2 && n.some((x) => x.includes(f) || f.includes(x)); });
    return passt?.id ?? NEU;
  };
  const [wahl, setWahl] = createSignal<Record<string, string>>({});
  const ziel = (g: string) => wahl()[g] ?? vorschlag(gruppen().find((x) => x.name === g) ?? { name: g, schon: [] });
  const ausfuehren = (): string[] => {
    const befehle: Vorlage[] = [], betroffen: string[] = [];
    const nummern: unknown[] = lebendeMit('lv', 'projekt', projekt).map((l) => l.werte.nummer);
    // Ziel → Gruppen; je neuer Gruppe ein eigenes LV
    const je = new Map<string, { lv: Zeile; neu: boolean; gruppen: Set<string> }>();
    for (const g of gruppen()) {
      const z = ziel(g.name); if (z === NICHT) continue;
      if (z === NEU) {
        const id = neueKennung(), werte = { projekt, nummer: naechsteLaufnummer(nummern), name: g.name, gewerk: gewerkZu(g.name), status: 'bearbeitung', kosten_gliederung: GLIEDERUNG };
        nummern.push(werte.nummer);
        je.set(id, { lv: { id, werte } as unknown as Zeile, neu: true, gruppen: new Set([g.name]) });
      } else (je.get(z) ?? je.set(z, { lv: sicht.lv![z]!, neu: false, gruppen: new Set() }).get(z)!).gruppen.add(g.name);
    }
    let pos = 0;
    for (const [id, x] of je) {
      // nur, was noch in keinem LV steht – Übernommenes gleicht sich in seinem LV ab
      const schon = new Set(gruppen().filter((g) => x.gruppen.has(g.name)).flatMap((g) => g.schon));
      const fremd = new Set([...schon].filter((l) => l !== id).flatMap((l) => { const lv = sicht.lv?.[l]; if (!lv) return [];
        const im = new Set(positionenVon(l).filter((p) => quelleVon(p) === MODELL).map((p) => String(p.werte.quelle)));
        return q.plan(lv).filter((z) => im.has(z.schluessel)).map((z) => z.herkunft.join(',') + '|' + (z.katalog ?? z.kurztext)); }));
      const gewaehlt = new Set(q.plan(x.lv).filter((z) => z.art === 'normal' && x.gruppen.has(z.aufteilung || 'ohne Zuordnung') && !fremd.has(z.herkunft.join(',') + '|' + (z.katalog ?? z.kurztext))).map((z) => z.schluessel));
      if (!gewaehlt.size && !x.neu) continue;
      const b = lvAbgleichBefehle(x.lv, q, gewaehlt);
      // das LV und seine Positionen in einem Vorgang: Der Server führt es dem Modell nach, sobald es da ist – ein halbes hielte er für unvollständig
      befehle.push(...einVorgang([...(x.neu ? [{ objekt: 'lv', art: 'anlegen' as const, objektId: id, werte: x.lv.werte }] : []), ...b.befehle], neueKennung)); pos += b.abgleich.neu.filter((z) => z.art === 'normal').length; betroffen.push(id);
    }
    if (!befehle.length) { hinweis('Nichts Neues – alles Gewählte steht schon in den LVs.'); return []; }
    ausfuehrenMehrere(befehle, 'Gebäudemodell auf LVs aufteilen');
    const verteilt = `${pos} ${pos === 1 ? 'Position' : 'Positionen'} auf ${betroffen.length} ${betroffen.length === 1 ? 'LV' : 'LVs'} verteilt`;
    // Schätzpreise gleich mit (Entscheidung 20.12.2026) – eindeutige aus den Baudaten; wo mehrere passen, wählt man im LV über „Schätzpreise“
    const ohne = betroffen.flatMap((l) => positionenVon(l)).filter(ohnePreis);
    if (!ohne.length) { hinweis(`${verteilt}.`); return betroffen; }
    void schaetzpreiseSuchen(ohne).then((r) => {
      if (r.gesetzt.length) ausfuehrenMehrere(r.gesetzt.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x.id, werte: x.werte })), 'Schätzpreise aus den Baudaten');
      hinweis(`${verteilt} – ${r.gesetzt.length} von ${ohne.length} mit Schätzpreis${r.offen.length ? `, für ${r.offen.length} im LV unter „Schätzpreise“ wählen` : ''}.`);
    }, (e: unknown) => hinweis(`${verteilt}. Schätzpreise: ${(e as Error).message}`, { art: 'fehler' }));
    return betroffen;
  };
  return { gruppen, ziel, setZiel: (g, z) => setWahl({ ...wahl(), [g]: z }), ausfuehren };
}

/** Die Tabelle: je Leistungsbereich die Zahl der Positionen und das Ziel-LV (vorhanden · neu · nicht übernehmen). */
export function ModellAufteilen(p: { a: Aufteilen; projekt: string }) {
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === p.projekt && lvOffen(l));
  return (
    <div class="modell-aufteilen">
      <Show when={p.a.gruppen().length} fallback={<p class="still-text">Im Gebäudemodell gibt es noch keine Bauteile mit Aufbau – Aufbauten unter Gebäudemodell → Aufbauten anlegen und den Bauteilen zuweisen.</p>}>
        <p class="still-text">Je Leistungsbereich ein LV ist vorgeschlagen; ein vorhandenes LV mit passendem Gewerk oder Namen wird ergänzt. Was schon in einem LV steht, bleibt dort.
          Ändert sich danach das Modell, folgt das LV bis zum Versand von selbst (umstellbar in den Ausschreibungsdaten); Leistung und Menge änderst du im Modell, Wortlaut und Preis im LV.</p>
        <table class="form-tabelle mau-tabelle">
          <colgroup><col class="mau-lb" /><col class="mau-zahl" /><col class="mau-schon" /><col /></colgroup>
          <thead><tr><th>Leistungsbereich</th><th class="zahl">Positionen</th><th>schon in</th><th>ins LV</th></tr></thead>
          <tbody>
            <For each={p.a.gruppen()}>{(g) => <tr>
              <td>{g.name}</td><td class="zahl">{g.anzahl}</td>
              <td class="still-text">{g.schon.map((l) => (sicht.lv?.[l] ? lvName(sicht.lv[l]!) : '')).join(', ')}</td>
              <td><Auswahlliste titel={`Ziel für ${g.name}`} wert={p.a.ziel(g.name)} onWert={(w) => p.a.setZiel(g.name, w)}
                optionen={[{ wert: NEU, titel: `Neues LV „${g.name}“` }, ...lvs().map((l) => ({ wert: l.id, titel: lvName(l) })), { wert: NICHT, titel: 'nicht übernehmen' }]} /></td>
            </tr>}</For>
          </tbody>
        </table>
        <Show when={ueberListen(modellBauteile(p.projekt, lvVersion(p.projekt)))}>{(satz) => <p class="still-text">{satz()}</p>}</Show>
      </Show>
    </div>
  );
}
