// „IFC ausgeben“ im Gebäudemodell (Konzept: „IFC-Schnittstelle für Import und Export“; Plan-Dokument, Phase 6): Zustand und Grundlage wählen –
// in den eingelesenen Plan geschrieben (zurück ins Zeichenprogramm) oder als neue Datei aus dem Gebäudemodell. Was darin steht, rechnet
// module/gebaeudemodell/ifcausgabe.ts, geschrieben wird es im IFC-Dienst.
import { Haken } from './baukasten/haken';
import { Show, createResource, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Zustand } from '../module/gebaeudewissen/aussagen';
import { IFC_BELEG } from '../module/gebaeudewissen/planhaus';
import { flaechenVon } from '../module/gebaeudewissen/raumansicht';
import { ifcModell, plaeneVon, staendeVon, type IfcQuelle } from '../module/gebaeudemodell/ifcausgabe';
import { uWertVon } from './aufbauwert';
import { Dialog } from './baukasten/dialog';
import { Kartenwahl } from './baukasten/optionen';
import { alleAussagen } from './gebaeudeeingabe';
import { projektName } from './projekt';
import { lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { ladeDatei, ruf } from './unterbau/api';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { datumText } from '../kern/datum';

const [offen, setOffen] = createSignal<{ projekt: string; version: string } | null>(null);
export const ifcAusgeben = (projekt: string, version: string): void => { setOffen({ projekt, version }); };

/** Die eingelesenen Pläne einer Version (je Datei der neueste Stand, der in dieser Version eingelesen ist) mit dem Zustand, für den sie gelesen wurden. */
function plaene(projekt: string, version: string): { id: string; quelle: string; datum: string; zustand: string }[] {
  const hier = [...lebendeMit('beziehung', 'version', version), ...lebendeMit('angabe', 'version', version)], belege = lebende('beleg').filter((b) => b.werte.projekt === projekt && String(b.werte.kennung ?? '').startsWith(IFC_BELEG));
  return plaeneVon(belege, hier);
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
      <Kartenwahl frage="Welcher Zustand?" name="Zustand" wert={zustand()} onWert={setZustand} optionen={[
        { wert: 'ziel', titel: 'Geplanter Zustand', text: 'Was bleibt, was neu ist und was abgebrochen wird – jedes Bauteil ist so gekennzeichnet. Dazu die Leistungen mit Menge und Kostengruppe, ohne Preise.' },
        { wert: 'bestand', titel: 'Bestand heute', text: 'Nur, was jetzt dasteht.' }]} />
      <Kartenwahl frage="Worein wird geschrieben?" name="Grundlage" wert={plan()} onWert={setPlan} optionen={[...passend().map((p) => ({ wert: p.id, titel: `In den Plan „${p.quelle}“`, gesperrt: !p.liegtVor,
          text: p.liegtVor ? `Für den Weg zurück ins Zeichenprogramm: Die Datei bleibt, wie sie ist, und bekommt Zustand, Aufbau und Herkunft dazu.${p.datum ? ` Eingelesen am ${datumText(p.datum)}.` : ''}` : 'Diese Datei liegt noch nicht vor. Lies den Plan einmal neu ein, dann geht es.' })),
        { wert: '', titel: 'In eine neue Datei', text: alle.length ? 'Aus dem Gebäudemodell, mit den Körpern aus dem Plan als feste Körper.' : 'Aus dem Gebäudemodell. Ohne Plan ist der Körper angenommen: je Geschoss ein Rechteck 1,5 : 1, so steht es auch in der Datei.' }]} />
      <Haken text titel="Schichten auch als eigene Teile, mit Fläche, Dicke und Volumen" wert={schichten()} onWert={setSchichten} />
      <p class="still-text klein-text">Für die Mengenermittlung. Schalte es aus, wenn dein Zeichenprogramm damit nicht zurechtkommt. Der Aufbau steht in jedem Fall am Bauteil.</p>
    </Dialog>;
  }}</Show>;
}
