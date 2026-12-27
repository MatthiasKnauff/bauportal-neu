// Gebäudemodell → 3D: das Modell der Version aus dem eingelesenen Plan (IFC), in der Mitte als 3D-Ansicht.
// Ein Bauteil anklicken zeigt rechts seine Karte; Färbungen nach Bauteilart, Lage und ob ein Aufbau zugeordnet ist.
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { Show, createEffect, createMemo, createResource } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { BAUTEILARTEN } from '../module/gebaeudemodell/beipackzettel';
import type { Mitte } from './baukasten/anpassung';
import { Ansicht3d, type Faerbung, type Netz } from './baukasten/ansicht3d';
import { lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { folge, jeGebaeude } from '../module/gebaeudewissen/gebaeudeteile';
import { einheitZu, einheitenVon, gewaehlteTeile, teilZuSehen, teilfarbe } from './gebaeudeteile';
import { massenmodell } from '../kern/massenmodell';
import { anbauVon, koerperTeile, ohneAltesDach } from '../module/gebaeudewissen/anbau';
import { gewaehlterZustand } from './gebaeudeeingabe';
import { ruf } from './unterbau/api';
import { LeereSeite } from './baukasten/leereseite';

const ARTFARBE: Record<string, string> = {
  aussenwand: '#d9c7a7', innenwand: '#ece8df', decke: '#b9b6ad', dach: '#8a5a44', bodenplatte: '#8f8b82', fundament: '#6f6b63',
  fenster: '#7fb3dc', tuer: '#a7805a', stuetze: '#c27c4e', treppe: '#9b8fc0', sonstiges: '#c9c6bd',
};

/** Das Netz einer Version vom Server – fehlt es noch (wird gerechnet oder nie eingelesen), null. Auch für den Grundriss. */
/** Die Nachbarhäuser einer Antwort – fehlen sie, weil der Dienst des Landes nicht antwortet, mit dem Grund als Meldung (Karte und eigenes Haus stehen trotzdem da). */
export const nachbarn = (u: { teile: Netz['elemente']; fehler?: string }): Netz['elemente'] => { if (u.fehler) throw new Error(`Die Nachbarhäuser fehlen: ${u.fehler}. Später noch einmal „Umgebung“ wählen.`); return u.teile; };
export async function netzLaden(version: string): Promise<Netz | null> {
  const r = await fetch(`/api/netz/${version}`, { credentials: 'same-origin' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Die 3D-Ansicht lässt sich nicht laden (${r.status})`);
  return (await r.json()) as Netz;
}

/** Das Netz der Version, neu geladen, wenn der Server ein neues abgelegt hat (er vermerkt es an der Version – kommt über den Abgleich). */
export const netzDerVersion = (version: () => string) =>
  createResource(() => `${version()}|${String(sicht.version?.[version()]?.werte.netz ?? '')}`, (s) => netzLaden(s.split('|')[0]!));

/** Ohne Plan: das Massenmodell aus Geschossen und Bauteilen der Version (kern/massenmodell) – auch für die Karte in 3D. */
export function massenDerVersion(version: string, bauteile: Zeile[]) {
  const reihe = new Map([...lebendeMit('gebaeude', 'version', version)].sort(folge).map((g, i) => [g.id, i])), stelle = (g: Zeile) => reihe.get(String(g.werte.gebaeude)) ?? 0;   // die Gebäude in ihrer Reihenfolge nebeneinander
  const { geschosse: gs, bauteile: da } = ohneAltesDach(lebendeMit('geschoss', 'version', version).filter((g) => teilZuSehen({ ...g.werte })).sort((a, b) => stelle(a) - stelle(b)), bauteile, ['ursprung', 'bestand'].includes(gewaehlterZustand()));
  const { haus, anbauten } = koerperTeile(da.map((z) => ({ kennung: String(z.werte.kennung || z.id), art: String(z.werte.art ?? ''), geschoss: z.werte.geschoss ? String(z.werte.geschoss) : null, menge: Number(z.werte.menge ?? 0), ...(z.werte.gebaeude ? { haus: String(z.werte.gebaeude) } : {}), ohneUeberstand: istGefuehrt(z.werte.kennung) /* der Generator rechnet die Dachfläche ohne ihn */ })), (b) => b.kennung);
  return massenmodell(gs.map((g) => ({ kennung: g.id, name: String(g.werte.name ?? ''), ebene: Number(g.werte.ebene ?? 0), hoehe: Number(g.werte.hoehe ?? 0), flaeche: Number(g.werte.flaeche ?? 0), haus: String(g.werte.gebaeude ?? '') })), haus, anbauten);
}

export function Gebaeude3d(p: Mitte) {
  const version = () => String(p.fest().version ?? '');
  const [netz] = netzDerVersion(version);
  // ohne Plan: das Massenmodell – anklickbar wie das aus dem IFC
  const masse = createMemo(() => massenDerVersion(version(), p.alle()));
  const nachKennung = createMemo(() => new Map(p.alle().filter((z) => z.werte.kennung).map((z) => [String(z.werte.kennung), z])));
  const bt = (k: string): Zeile | undefined => nachKennung().get(k) ?? (k ? p.alle().find((z) => z.id === k) : undefined);
  // Strg-Klick wählt dazu – in die Auswahl der Ansicht (wie Strg in der Tabelle): unten die Leiste mit „Gemeinsam bearbeiten …“
  const kennungVon = (id: string | null | undefined) => (id ? String(sicht.bauteil?.[id]?.werte.kennung ?? '') : '');
  const gewaehlt = () => {
    const s = new Set((p.auswahl ? [...p.auswahl.ids()] : []).map(kennungVon).filter(Boolean));
    const k = kennungVon(p.gewaehlt()); if (k) s.add(k);
    return s;
  };
  const wahl = (k: string | null, mehr: boolean) => {
    const z = k ? bt(k) : undefined;
    if (mehr && !z) return;   // Strg-Klick daneben: die Auswahl bleibt (wie in der Tabelle)
    if (mehr && z && p.auswahl) {
      // das bisher angeklickte Bauteil gehört mit zur Auswahl
      const g = p.gewaehlt(); if (g && g !== z.id && !p.auswahl.hat(g)) p.auswahl.umschalten(g);
      p.auswahl.umschalten(z.id);
      return;
    }
    p.auswahl?.leeren();
    p.onWahl(z?.id ?? null);
  };
  // Was das Modell zeigt, ist die Reihe der Ansicht (Auswahlleiste „x von y gewählt“, Gemeinsam bearbeiten, Blättern in der Karte)
  createEffect(() => p.setReihe(p.zeilen().map((z) => z.id)));
  // Sammelfilter links (UND, ODER, NICHT): das Modell zeigt nur, was er durchlässt – Teile ohne eigenes Bauteil nur ungefiltert
  const gefiltert = createMemo(() => (p.zeilen().length === p.alle().length && !gewaehlteTeile(version()).length ? null : new Set(p.zeilen().map((z) => String(z.werte.kennung ?? '')))));
  const zeigen = (k: string) => { const g = gefiltert(); return !g || g.has(k); };
  // Umgebung (Entscheidung 04.12.2026): die Nachbarhäuser aus LoD2 rund um die Baustelle des Projekts – der Server rechnet sie in die Achsen des
  // Modells: mit Georeferenz des Plans genau, sonst die Mitte des Grundrisses auf dem Punkt der Baustelle, gedreht nach der Nordrichtung
  const projekt = () => String(sicht.version?.[version()]?.werte.projekt ?? p.fest().projekt ?? '');
  const umgebung = { quelle: 'Geobasis NRW, 3D-Gebäudemodell LoD2',
    laden: async () => nachbarn(await ruf<{ teile: Netz['elemente']; fehler?: string }>('/api/grundstueck/umgebung', { projekt: projekt(), version: version() })) };
  const artTitel = (a: unknown) => BAUTEILARTEN.find((x) => x.wert === a)?.titel ?? '';
  const faerbungen = createMemo((): Faerbung[] => [
    { key: 'art', titel: 'Bauteilart', farbe: (k) => ARTFARBE[String(bt(k)?.werte.art ?? '')] ?? null,
      legende: BAUTEILARTEN.filter((a) => p.alle().some((z) => z.werte.art === a.wert)).map((a) => [ARTFARBE[a.wert] ?? '#ccc', a.titel]) },
    { key: 'lage', titel: 'außen / innen', farbe: (k) => ({ aussen: '#5b8def', innen: '#e8a33d' } as Record<string, string>)[String(bt(k)?.werte.lage ?? '')] ?? null,
      legende: [['#5b8def', 'außen'], ['#e8a33d', 'innen'], ['#e4e2dc', 'ohne Angabe / nicht im Modell']] },
    { key: 'aufbau', titel: 'Aufbau', farbe: (k) => { const z = bt(k); return !z ? null : z.werte.aufbau ? '#4caf7a' : '#d9645b'; },
      legende: [['#4caf7a', 'Aufbau zugeordnet'], ['#d9645b', 'ohne Aufbau'], ['#e4e2dc', 'nicht im Modell']] },
    ...(einheitenVon(version()).length ? [{ key: 'teil', titel: 'Gebäudeteil', farbe: (k: string) => { const z = bt(k), e = z && einheitZu(z.werte); return e ? teilfarbe(e) : null; },
      legende: [...jeGebaeude(einheitenVon(version())).map((e): [string, string] => [teilfarbe(e), e.titel]), ['#e4e2dc', 'nicht im Modell'] as [string, string]] }] : []),
  ]);
  const info = (k: string) => { const z = bt(k); if (!z) return 'nicht im Modell (z. B. Einzelteil eines Fensters)'; const g = z.werte.geschoss ? verweisname('geschoss', String(z.werte.geschoss)) : ''; return [String(z.werte.name ?? ''), artTitel(z.werte.art), g].filter(Boolean).join(' · '); };
  return (
    <div class="mitte-3d">
      <Show when={netz.state !== 'errored'} fallback={<p class="still-text">{String((netz.error as Error)?.message ?? 'Die 3D-Ansicht lässt sich nicht laden.')}</p>}>
        <Show when={netz()} keyed fallback={
          <Show when={netz.state === 'ready'} fallback={<p class="still-text">3D-Ansicht wird geladen …</p>}>
            <Show when={masse()} keyed fallback={<LeereSeite titel="Noch keine 3D-Ansicht">
              <p class="still-text">Die 3D-Ansicht entsteht aus dem Plan: „IFC einlesen“ im Menüband, oder aus den Geschossen, sobald sie Fläche und Höhe haben.</p>
            </LeereSeite>}>{(m) => <>
              <p class="still-text klein-text mitte-3d-hinweis">Massenmodell aus Geschossen und Bauteilen (Rechteck 1,5 : 1, wie geschätzt){p.alle().some((z) => anbauVon(z.werte.kennung) && z.werte.art === 'bodenplatte') ? '. Der Anbau steht mit einer Längsseite am Haus; an welcher, ist angenommen' : ''}{new Set(lebendeMit('geschoss', 'version', version()).map((g) => g.werte.gebaeude)).size > 1 ? '. Mehrere Gebäude stehen nebeneinander; wie sie zueinander liegen, ist angenommen' : ''} – die genaue Form kommt mit dem Plan („IFC einlesen“).</p>
              <Ansicht3d netz={m} faerbungen={faerbungen()} gewaehlt={gewaehlt} onWahl={wahl} info={info} zeigen={zeigen} umgebung={projekt() ? umgebung : undefined} /></>}</Show>
          </Show>}>
          {(n) => <Ansicht3d netz={n} faerbungen={faerbungen()} gewaehlt={gewaehlt} onWahl={wahl} info={info} zeigen={zeigen} umgebung={projekt() ? umgebung : undefined} />}
        </Show>
      </Show>
    </div>
  );
}
