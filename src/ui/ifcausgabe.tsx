// „IFC ausgeben“ im Gebäudemodell (Konzept: „IFC-Schnittstelle für Import und Export“; Plan-Dokument, Phase 6): Zustand und Grundlage wählen –
// in den eingelesenen Plan geschrieben (zurück ins Zeichenprogramm) oder als neue Datei aus dem Gebäudemodell. Was darin steht, rechnet
// module/gebaeudemodell/ifcausgabe.ts, geschrieben wird es im IFC-Dienst.
import { For, Show, createResource, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Zustand } from '../module/gebaeudewissen/aussagen';
import { flaechenVon } from '../module/gebaeudewissen/raumansicht';
import { ifcModell, staendeVon, type IfcQuelle } from '../module/gebaeudemodell/ifcausgabe';
import { uWertVon } from './aufbauwert';
import { Dialog } from './baukasten/dialog';
import { alleAussagen } from './gebaeudeeingabe';
import { projektName } from './projekt';
import { lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { ladeDatei, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';

const [offen, setOffen] = createSignal<{ projekt: string; version: string } | null>(null);
export const ifcAusgeben = (projekt: string, version: string): void => { setOffen({ projekt, version }); };

/** Die eingelesenen Pläne einer Version (je Datei der neueste Stand) mit dem Zustand, für den sie gelesen wurden. */
function plaene(projekt: string, version: string): { id: string; quelle: string; datum: string; zustand: string }[] {
  const belege = lebende('beleg').filter((b) => b.werte.projekt === projekt && String(b.werte.kennung ?? '').startsWith('ifc:')), alt = new Set(belege.map((b) => b.werte.loest_ab).filter(Boolean));
  return belege.filter((b) => !alt.has(b.id)).flatMap((b) => {
    const kette = staendeVon(b.id, belege), z = lebendeMit('beziehung', 'version', version).find((x) => kette.has(String(x.werte.beleg)));
    return z ? [{ id: b.id, quelle: String(b.werte.quelle ?? ''), datum: String(b.werte.datum ?? ''), zustand: String(z.werte.zustand ?? '') }] : [];
  });
}
function quelle(projekt: string, version: string, z: Zustand, plan: string | null): IfcQuelle {
  return {
    projekt: projektName(projekt),
    alle: (objekt) => lebendeMit(objekt, 'version', version),
    flaechen: (raum) => flaechenVon(alleAussagen('raum', raum), raum, z),
    beleg: (id) => { const b = sicht.beleg?.[id]; return b && !b.geloescht ? { stufe: String(b.werte.stufe) as 'A' | 'B' | 'C' | 'D', quelle: String(b.werte.quelle ?? '') } : undefined; },
    baustoff: (id) => verweisname('baustoff', id),
    kostengruppe: (id) => verweisname('kostengruppe', id),
    uwert: (b) => { const a = sicht.aufbau?.[String(b.werte.aufbau ?? '')]; return a && !a.geloescht && ['aussenwand', 'dach', 'decke', 'bodenplatte', 'fenster', 'tuer'].includes(String(b.werte.art)) && b.werte.lage !== 'innen' ? uWertVon(a) : null; },
    grundlage: staendeVon(plan, lebende('beleg')),
  };
}

export function IfcAusgabeFenster() {
  return <Show when={offen()} keyed>{(o) => {
    const [da] = createResource(() => ruf<string[]>(`/api/gebaeudemodell/ifc/plaene/${o.projekt}`));
    const [zustand, setZustand] = createSignal<Zustand>('ziel'), [gewaehlt, setPlan] = createSignal<string | null>(null), [schichten, setSchichten] = createSignal(true), [laeuft, setLaeuft] = createSignal(false);
    const alle = plaene(o.projekt, o.version);
    // In einen Plan passt, was er zeigt: der Bestandsplan zu beiden Zuständen (was entfällt, ist Abbruch), der Plan der Planung nur zum geplanten
    const passend = () => alle.filter((p) => zustand() === 'ziel' || p.zustand !== 'ziel').sort((a, b) => Number(b.zustand === zustand()) - Number(a.zustand === zustand())).map((p) => ({ ...p, liegtVor: (da() ?? []).includes(p.id) }));
    const plan = () => { const L = passend().filter((p) => p.liegtVor), g = gewaehlt(); return g !== null ? (g && L.some((p) => p.id === g) ? g : '') : L[0]?.id ?? ''; };
    const zu = () => setOffen(null);
    const karte = (an: boolean, titel: string, text: string, tun: () => void, aus = false) => (
      <button type="button" role="radio" class="beleg-karte ifc-karte" aria-checked={an} classList={{ aktiv: an }} disabled={aus} onClick={tun}><span><b>{titel}</b><br /><small>{text}</small></span></button>);
    const holen = async () => {
      setLaeuft(true);
      try {
        const version: Zeile | undefined = sicht.version?.[o.version], name = `${projektName(o.projekt)} ${String(version?.werte.name ?? '')} ${zustand() === 'ziel' ? 'geplant' : 'Bestand'}`;
        await ladeDatei('/api/gebaeudemodell/ifc/ausgeben', { version: o.version, plan: plan() || null, schichten: schichten(), name, modell: ifcModell(quelle(o.projekt, o.version, zustand(), plan() || null), zustand()) });
        hinweis('Die IFC-Datei ist fertig.'); zu();
      } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
    };
    return <Dialog titel="IFC ausgeben" unter={String(sicht.version?.[o.version]?.werte.name ?? '')} onAbbrechen={zu}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" disabled={laeuft() || da.loading} onClick={() => void holen()}>{laeuft() ? 'Wird geschrieben …' : 'Herunterladen'}</button></>}>
      <p class="feld-titel">Welcher Zustand?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Zustand">
        {karte(zustand() === 'ziel', 'Geplanter Zustand', 'Was bleibt, was neu ist und was abgebrochen wird – jedes Bauteil ist so gekennzeichnet.', () => setZustand('ziel'))}
        {karte(zustand() === 'bestand', 'Bestand heute', 'Nur, was jetzt dasteht.', () => setZustand('bestand'))}
      </div>
      <p class="feld-titel">Worein wird geschrieben?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Grundlage">
        <For each={passend()}>{(p) => karte(plan() === p.id, `In den Plan „${p.quelle}“`, p.liegtVor ? `Für den Weg zurück ins Zeichenprogramm: Die Datei bleibt, wie sie ist, und bekommt Zustand, Aufbau und Herkunft dazu.${p.datum ? ` Eingelesen am ${p.datum.split('-').reverse().join('.')}.` : ''}`
          : 'Diese Datei liegt noch nicht vor. Lies den Plan einmal neu ein, dann geht es.', () => setPlan(p.id), !p.liegtVor)}</For>
        {karte(plan() === '', 'In eine neue Datei', alle.length ? 'Aus dem Gebäudemodell, mit den Körpern aus dem Plan als feste Körper.' : 'Aus dem Gebäudemodell. Ohne Plan ist der Körper angenommen: je Geschoss ein Rechteck 1,5 : 1, so steht es auch in der Datei.', () => setPlan(''))}
      </div>
      <label class="as-haken"><input type="checkbox" checked={schichten()} onChange={(e) => setSchichten(e.currentTarget.checked)} /> Schichten auch als eigene Teile, mit Fläche, Dicke und Volumen</label>
      <p class="still-text klein-text">Für die Mengenermittlung. Schalte es aus, wenn dein Zeichenprogramm damit nicht zurechtkommt. Der Aufbau steht in jedem Fall am Bauteil.</p>
    </Dialog>;
  }}</Show>;
}
