// Gebäudemodell, „Nach Raum“ → „Schichten …“ (Entscheidung von Matthias, 24.12.2026): Boden, Wand oder Decke eines Raums, Schicht für Schicht – was
// bleibt, was neu ist, was mitgeht, weil es davor liegt. Eine Schicht, die gleich geplant ist, lässt sich trotzdem erneuern; eine, die sonst mitginge,
// lässt sich stehen lassen. Gerechnet wird mit derselben Funktion wie am Server (raumvergleich.ts); gesagt wird es als Aussage am Raum für den geplanten
// Zustand – Rückbau und Herstellen folgen daraus.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { teileLesen, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { VORLAGEN_RUECKBAU_RAUM, schichtEigenschaft, schichtwahlen, wechsel, type Schichtstand, type Schichtwahl, type Vergleichsaufbau } from '../module/gebaeudewissen/raumvergleich';
import { TEIL_TITEL } from '../module/gebaeudewissen/raumansicht';
import { Dialog } from './baukasten/dialog';
import { alleAussagen } from './gebaeudeeingabe';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { neueKennung, rufOhneUhr } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';

const TEXT: Record<string, string> = { bleibt: 'bleibt', erneuert: 'erneuern', ersetzt: 'ersetzt', neu: 'neu', entfaellt: 'entfällt' };
const KLASSE: Record<string, string> = { bleibt: '', erneuert: 'neu', ersetzt: 'neu', neu: 'neu', entfaellt: 'weg' };
const ENTSCHEIDUNG = { quelle: 'Entscheidung', methode: 'entscheidung', stufe: 'B' } as const;

export function SchichtFenster(p: { raum: Zeile; teil: string; von: string; nach: string; onZu: () => void }) {
  const gespeichert = () => schichtwahlen(alleAussagen('raum', p.raum.id), p.raum.id)[p.teil] ?? {};
  const [wahl, setWahl] = createSignal<Schichtwahl>(gespeichert());
  const [vorlagen] = vomServer(() => true, async () => (await rufOhneUhr<{ zeilen: { werte: Werte }[] }>(`/api/nachschlagen/bauteilvorlage?anzahl=20&codes=${encodeURIComponent(JSON.stringify(VORLAGEN_RUECKBAU_RAUM))}`)).zeilen.map((z) => vorlageLesen(z.werte.aufbau)), []);
  const aufbau = (id: string): Vergleichsaufbau => { const a = sicht.aufbau?.[id]; return { name: String(a?.werte.name ?? ''), fest: teileLesen(a?.werte.teile), schichten: lebendeMit('aufbau_schicht', 'aufbau', id) }; };
  const stand = (w: Schichtwahl) => wechsel(p.teil, aufbau(p.von), aufbau(p.nach), vorlagen() ?? [], w).schichten;
  const schichten = createMemo(() => stand(wahl()));
  const geaendert = () => JSON.stringify(Object.entries(wahl()).sort()) !== JSON.stringify(Object.entries(gespeichert()).sort());
  /** Eine Schicht anders sagen – ist es das, was ohnehin herauskommt, braucht es keine Aussage. */
  const setze = (stelle: string, was: 'erneuern' | 'bleibt') => setWahl((alt) => { const { [stelle]: _weg, ...rest } = alt, von_selbst = stand(rest).find((s) => s.stelle === stelle)?.was;
    return (was === 'bleibt' ? von_selbst === 'bleibt' : von_selbst !== 'bleibt') ? rest : { ...rest, [stelle]: was }; });
  const ok = () => {
    if (geaendert()) {
      const zus = { projekt: p.raum.werte.projekt ?? null, version: p.raum.werte.version ?? null }, da = lebende('beleg').find((b) => b.werte.projekt === zus.projekt && Object.entries(ENTSCHEIDUNG).every(([k, w]) => b.werte[k] === w)), beleg = da?.id ?? neueKennung();
      const alt = gespeichert(), neu = wahl(), befehle: Vorlage[] = [];
      for (const stelle of new Set([...Object.keys(alt), ...Object.keys(neu)])) {
        if (alt[stelle] === neu[stelle]) continue;
        const eigenschaft = schichtEigenschaft(p.teil, stelle), z = lebendeMit('angabe', 'traeger', p.raum.id).filter((x) => x.werte.eigenschaft === eigenschaft && x.werte.zustand === 'ziel');
        if (!neu[stelle]) befehle.push(...z.map((x): Vorlage => ({ objekt: 'angabe', art: 'loeschen', objektId: x.id })));
        else if (z[0]) befehle.push({ objekt: 'angabe', art: 'aendern', objektId: z[0].id, werte: { wort: neu[stelle]!, beleg } });
        else befehle.push({ objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { ...zus, traeger: p.raum.id, traeger_art: 'raum', eigenschaft, wort: neu[stelle]!, zustand: 'ziel', beleg } });
      }
      const braucht = befehle.some((b) => b.werte?.beleg === beleg);
      ausfuehrenMehrere([...(da || !braucht ? [] : [{ objekt: 'beleg', art: 'anlegen' as const, objektId: beleg, werte: { projekt: zus.projekt, ...ENTSCHEIDUNG } }]), ...befehle], `Schichten: ${TEIL_TITEL[p.teil] ?? ''}`);
    }
    p.onZu();
  };
  const zeile = (s: Schichtstand) => <tr>
    <td>{s.schicht}<Show when={s.wegen}><br /><small class="still-text">geht mit: {s.wegen}</small></Show></td>
    <td>{s.heute || '–'}</td><td>{s.geplant || '–'}</td>
    <td><Show when={s.waehlbar} fallback={<span class={`im-zustand ${KLASSE[s.was]}`}>{TEXT[s.was]}</span>}>
      <div class="wahl-chips" role="radiogroup" aria-label={s.schicht}><For each={['bleibt', 'erneuern'] as const}>{(w) => { const an = () => (w === 'bleibt') === (s.was === 'bleibt');
        return <button type="button" role="radio" aria-checked={an()} classList={{ aktiv: an() }} onClick={() => setze(s.stelle, w)}>{w}</button>; }}</For></div></Show></td></tr>;
  return <Dialog titel={`${TEIL_TITEL[p.teil] ?? 'Fläche'}, Schicht für Schicht`} unter={[p.raum.werte.nummer, p.raum.werte.name].filter(Boolean).join(' ')} breite={820} onAbbrechen={p.onZu} geaendert={geaendert}
    knoepfe={<><button class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
    <Show when={!vorlagen.loading} fallback={<p class="still-text">Der Katalog wird geholt …</p>}>
      <Show when={schichten().length} fallback={<p class="still-text">Zu diesen Aufbauten sind keine Schichten eingetragen (Ansicht „Aufbauten“) – deshalb lässt sich nichts einzeln wählen.</p>}>
      <table class="tabelle nr-tabelle"><colgroup><col style={{ width: '24%' }} /><col /><col /><col style={{ width: '190px' }} /></colgroup>
        <thead><tr><th scope="col"><span>Schicht</span></th><th scope="col"><span>Bestand heute</span></th><th scope="col"><span>Geplant</span></th><th scope="col"><span>Was geschieht</span></th></tr></thead>
        <tbody><For each={schichten()}>{zeile}</For></tbody></table>
      <p class="still-text klein-text">Die Raumseite steht unten. Was gleich geplant ist, bleibt und kostet nichts – außer es liegt vor einer Schicht, die sich ändert. „Erneuern“ nimmt mit, was davor liegt.</p>
      </Show>
    </Show>
  </Dialog>;
}
