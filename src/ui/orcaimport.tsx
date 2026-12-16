// Neues LV aus einer ORCA-Projektdatei (.ava, Wunsch 13.12.2026): die Datei liest der Server (dieselbe Stelle wie die Quelle „ORCA“
// in den Katalogen, server/ava.ts), hier werden die LVs (ORCA: Gewerke) per Häkchen gewählt – je LV, welche Angebotspreise die
// Schätzpreise werden (wie in den Katalogen: eine Bieter:in, das Mittel oder ohne Preise; vorgewählt das günstigste Angebot).
// Alle gewählten LVs entstehen in einem Schritt (ein Rückgängig). Hat ein LV in ORCA einen Auftrag mit Nachträgen, kommen sie mit
// (Häkchen „mit Nachträgen“, vorgewählt wie beim Kopieren eines LV – 16.12.2026) als Nachträge N1, N2 … mit Stand „beauftragt“ und den Auftragspreisen.
import { For, Show, createSignal } from 'solid-js';
import { orcaPreis, type OrcaGewerk, type OrcaProjekt } from '../module/ava/orca';
import { herkunftText } from '../module/ava/kopierquelle';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { geld } from '../kern/werttext';
import { ausfuehrenMehrere, lebendeMit } from './unterbau/abgleich';
import { neueKennung, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import type { Vorlage } from '../kern/befehl';

type Stand = { projekt: string; datei: string; p?: OrcaProjekt; wahl: Record<string, boolean>; preise: Record<string, string>; ohneNt: Record<string, boolean> };
const [stand, setStand] = createSignal<Stand | null>(null);

/** Vorgabe wie in den Katalogen: das als günstigstes markierte Angebot, sonst das erste, sonst ohne Preise. */
const preisVorgabe = (g: OrcaGewerk) => String(g.bieter.find((b) => b.guenstig)?.nr ?? g.bieter[0]?.nr ?? 'aus');
const preisWahl = (s: Stand, g: OrcaGewerk): number | 'mittel' | 'aus' => { const w = s.preise[g.id] ?? preisVorgabe(g); return w === 'mittel' || w === 'aus' ? w : Number(w); };

/** Die gewählte ORCA-Datei lesen und das Fenster zur Auswahl öffnen. */
export async function orcaNeueLvs(projekt: string, datei: File): Promise<void> {
  setStand({ projekt, datei: datei.name, wahl: {}, preise: {}, ohneNt: {} });
  try { const p = await ruf<OrcaProjekt>('/api/ava/orca', datei); setStand((s) => (s ? { ...s, p } : s)); }
  catch (e) { setStand(null); fehlerMelden(e); }
}

/** Quellverweis wie beim Ziehen aus dem Reiter „Kataloge“ (16.12.2026: vorher nur der Dateiname – die Position zeigte „ohne Quelle“). */
const herkunft = (s: Stand, g: OrcaGewerk, pos: string) => herkunftText({ art: 'orca', name: [`ORCA ${s.datei}`, [g.oz, g.name].filter(Boolean).join(' '), `Pos. ${pos}`].filter(Boolean).join(' · ') });

function anlegen(s: Stand): void {
  const gewerke = (s.p?.gewerke ?? []).filter((g) => s.wahl[g.id]);
  if (!gewerke.length) return;
  const vergeben = new Set(lebendeMit('lv', 'projekt', s.projekt).map((l) => String(l.werte.nummer ?? '')));
  const befehle: Vorlage[] = [];
  for (const g of gewerke) {
    const lv = neueKennung(), nr = g.oz && !vergeben.has(g.oz) ? g.oz : '', w = preisWahl(s, g);
    if (nr) vergeben.add(nr);
    befehle.push({ objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: s.projekt, name: g.name || 'LV aus ORCA', nummer: nr, status: 'bearbeitung' } });
    g.zeilen.forEach((z, i) => befehle.push({ objekt: 'lv_position', art: 'anlegen', objektId: neueKennung(), werte: { projekt: s.projekt, lv, oz: z.oz, art: z.art, kurztext: z.kurztext,
      langtext: z.langtext || null, menge: z.menge, einheit: z.einheit || null, ep: z.art === 'titel' || z.art === 'hinweis' ? null : orcaPreis(z, w), reihe: i + 1, ...(z.art === 'titel' ? {} : { herkunft: herkunft(s, g, z.ozOrca || z.oz) }) } }));
    // Nachträge des Auftrags: je Nachtrag Gliederungspunkt „N1 …“ und seine Positionen (EP: der Auftragspreis)
    if (!s.ohneNt[g.id]) (g.nachtraege ?? []).forEach((n, k) => {
      const nt = neueKennung(), nr = `N${k + 1}`;
      let reihe = g.zeilen.length + 1 + k * 1000;
      befehle.push({ objekt: 'nachtrag', art: 'anlegen', objektId: nt, werte: { projekt: s.projekt, lv, nummer: nr, name: n.titel, stand: 'beauftragt' } },
        { objekt: 'lv_position', art: 'anlegen', objektId: neueKennung(), werte: { projekt: s.projekt, lv, nachtrag: nt, oz: nr, art: 'titel', kurztext: n.titel, reihe: reihe++ } },
        ...n.zeilen.map((z, j): Vorlage => ({ objekt: 'lv_position', art: 'anlegen', objektId: neueKennung(), werte: { projekt: s.projekt, lv, nachtrag: nt, oz: `${nr}.${String((j + 1) * 10).padStart(4, '0')}`, art: 'normal',
          kurztext: z.kurztext, langtext: z.langtext || null, menge: z.menge, einheit: z.einheit || null, ep: z.ep, reihe: reihe++, herkunft: herkunft(s, g, `${n.titel} · ${j + 1}`) } })));
    });
  }
  ausfuehrenMehrere(befehle, gewerke.length === 1 ? `LV aus ORCA: ${gewerke[0]!.name}` : `${gewerke.length} LVs aus ORCA`);
  hinweis(`${gewerke.length === 1 ? `LV „${gewerke[0]!.name}“` : `${gewerke.length} LVs`} aus „${s.datei}“ angelegt.`);
  setStand(null);
}

export function OrcaImportfenster() {
  return (
    <Show when={stand()}>{(s) => {
      const gewerke = () => (s().p?.gewerke ?? []).filter((g) => g.zeilen.length);
      const anzahl = () => gewerke().filter((g) => s().wahl[g.id]).length;
      const setzen = (w: Partial<Stand>) => setStand((x) => (x ? { ...x, ...w } : x));
      const alle = (an: boolean) => setzen({ wahl: Object.fromEntries(gewerke().map((g) => [g.id, an])) });
      return (
        <Dialog titel={`ORCA einlesen – ${s().datei}`} breit onAbbrechen={() => setStand(null)}
          knoepfe={<><button class="knopf" onClick={() => setStand(null)}>Abbrechen</button>
            <button class="knopf haupt" disabled={!anzahl()} onClick={() => anlegen(s())}>{anzahl() === 1 ? '1 LV anlegen' : `${anzahl()} LVs anlegen`}</button></>}>
          <Show when={s().p} fallback={<p class="still-text">Die ORCA-Datei wird gelesen …</p>}>
            <p class="still-text">Welche LVs sollen angelegt werden? Je LV wählst du, welche Angebotspreise die Schätzpreise werden.</p>
            <div class="orca-wahl-kopf">
              <label class="druck-haken"><input type="checkbox" checked={anzahl() === gewerke().length && anzahl() > 0} onChange={(e) => alle(e.currentTarget.checked)} /> alle</label>
            </div>
            <ul class="orca-wahl">
              <For each={gewerke()} fallback={<li class="still-text">In der Datei steht kein LV mit Positionen.</li>}>{(g) => (
                <li>
                  <label class="druck-haken"><input type="checkbox" checked={!!s().wahl[g.id]} onChange={(e) => setzen({ wahl: { ...s().wahl, [g.id]: e.currentTarget.checked } })} />
                    <span><b>{[g.oz, g.name].filter(Boolean).join(' ')}</b> <small class="still-text">{g.zeilen.filter((z) => z.art !== 'titel' && z.art !== 'hinweis').length} Positionen</small></span></label>
                  <Show when={g.nachtraege?.length}><label class="druck-haken orca-nt"><input type="checkbox" disabled={!s().wahl[g.id]} checked={!s().ohneNt[g.id]} onChange={(e) => setzen({ ohneNt: { ...s().ohneNt, [g.id]: !e.currentTarget.checked } })} />
                    mit Nachträgen ({g.nachtraege!.length})</label></Show>
                  <Auswahlliste titel={`Preise für ${g.name}`} aussehen="kapsel" vorsatz="Preise:" gesperrt={!s().wahl[g.id]}
                    optionen={[...g.bieter.map((b) => ({ wert: String(b.nr), titel: `${b.guenstig ? '★ ' : ''}${b.name} · ${geld(b.summe)}` })),
                      ...(g.bieter.length > 1 ? [{ wert: 'mittel', titel: 'Mittel der Angebote' }] : []), { wert: 'aus', titel: 'ohne Preise' }]}
                    wert={String(preisWahl(s(), g))} onWert={(w) => setzen({ preise: { ...s().preise, [g.id]: w } })} />
                </li>)}</For>
            </ul>
          </Show>
        </Dialog>
      );
    }}</Show>
  );
}
