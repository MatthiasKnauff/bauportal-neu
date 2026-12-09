// Bauzeitenplan → Doppelklick auf eine Leistung: „Leistungsinformationen“ wie im bisherigen Bauportal (gantt-befehle.js taskDialog).
// Ein bewegliches Fenster (Baustein Karte im Fenster, schwebend) mit ↑ ↓ ×, Reitern Allgemein · Vorgänger (n) · Abschnitte · Notizen,
// unten Rückgängig · OK · Abbrechen. Allgemein: Bezeichnung, Kasten „Zeit und Stand“ (Dauer, Fortschritt 0–100 mit Schieber, später
// fertig um … AT mit Grund, geplant), Anfang nicht früher als mit dem berechneten Zeitraum, Gewerk, Balkenfarbe, Unternehmer:in,
// Gesamtpuffer · kritisch. Eine Leistungsgruppe zeigt Dauer und % abgeschlossen nur an (aus ihren Leistungen) und hat keine Abschnitte.
import { For, Show, createMemo, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Feld, Wert } from '../kern/modell';
import { vorgaengerSetzen } from '../module/bauzeitenplan/bearbeiten';
import type { Art } from '../module/bauzeitenplan/rechnung';
import type { AngabenReiter } from './baukasten/detailkarte';
import { FeldEingabe } from './baukasten/feld';
import { Prozent } from './baukasten/prozent';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Farbwahl } from './baukasten/farbwahl';
import { karteOeffnen } from './unterbau/kartendialog';
import { planDerVersion } from './plandaten';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';

const tag = (iso?: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
const feld = (name: string, titel?: string): Feld => { const f = modell('vorgang').felder.find((x) => x.name === name)!; return titel ? { ...f, titel } : f; };
const planVon = (v: Zeile) => planDerVersion(String(v.werte.version ?? ''));
const terminVon = (v: Zeile) => planVon(v).erg.termine.get(v.id);
const setzen = (v: Zeile, name: string, w: Wert, titel: string) => ausfuehren({ objekt: 'vorgang', art: 'aendern', objektId: v.id, werte: { [name]: w } }, `${titel}: ${String(v.werte.name ?? '')}`);
const ART: [Art, string][] = [['ea', 'Ende → Anfang'], ['aa', 'Anfang → Anfang'], ['ee', 'Ende → Ende'], ['ae', 'Anfang → Ende']];

/** Eine Zeile wie bisher: Beschriftung links, Feld rechts (Baustein Feld ohne eigene Beschriftung) */
function Z(p: { titel: string; children: JSX.Element; breit?: boolean }) {
  return <div class="lf-z" classList={{ breit: !!p.breit }}><span class="lf-l">{p.titel}</span><div class="lf-f">{p.children}</div></div>;
}
const eingabe = (v: Zeile, name: string, titel: string) => <FeldEingabe feld={feld(name, titel)} wert={(v.werte[name] ?? null) as Wert} ohneBeschriftung gesperrt={!darf('vorgang', 'schreiben')}
  onWert={(w) => setzen(v, name, w, titel)} objekt="vorgang" />;

/** % abgeschlossen einer Leistungsgruppe wie bisher: ihre Leistungen nach der Dauer gewichtet */
function gruppenFortschritt(v: Zeile): number {
  const z = planVon(v).zeilen, i = z.findIndex((x) => x.id === v.id); if (i < 0) return 0;
  let summe = 0, fertig = 0;
  for (let j = i + 1; j < z.length && z[j]!.ebene > z[i]!.ebene; j++) { const x = z[j]!; if (x.termin.gruppe) continue; summe += x.dauer; fertig += (x.dauer * x.fortschritt) / 100; }
  return summe ? Math.round((fertig / summe) * 100) : 0;
}

/** Reiter „Allgemein“ */
function Allgemein(p: { v: Zeile }) {
  const t = createMemo(() => terminVon(p.v)), gruppe = () => !!t()?.gruppe;
  const farbe = () => String(p.v.werte.farbe ?? '');
  return <div class="lf">
    <Z titel="Bezeichnung" breit>{eingabe(p.v, 'name', 'Bezeichnung')}</Z>
    <Show when={!gruppe()} fallback={<>
      <Z titel="Dauer"><span class="lf-ro">{t() ? t()!.f - t()!.s : 0} Tage</span></Z><Z titel="% Abgeschlossen"><span class="lf-ro">{gruppenFortschritt(p.v)} %</span></Z></>}>
      <fieldset class="lf-zeit"><legend>Zeit und Stand</legend>
        <Z titel="Dauer">{eingabe(p.v, 'dauer', 'Dauer')}<span class="lf-ro">Tage</span></Z>
        <Z titel="Fortschritt" breit><Prozent titel="Fortschritt" schieber wert={Number(p.v.werte.fortschritt ?? 0)} gesperrt={!darf('vorgang', 'schreiben')} onWert={(w) => setzen(p.v, 'fortschritt', w, 'Fortschritt')} /></Z>
        <Z titel="Später fertig um" breit><div class="lf-reihe">{eingabe(p.v, 'ueberzug', 'Später fertig um')}<span class="lf-ro">AT</span><span class="lf-l">Grund</span>{eingabe(p.v, 'ueberzug_grund', 'Grund')}</div></Z>
        <p class="lf-still">geplant {tag(t()?.anfang)} – {tag(t()?.ende)}</p>
      </fieldset>
    </Show>
    <Z titel="Anfang nicht früher als">{eingabe(p.v, 'anfang_nicht_vor', 'Anfang nicht früher als')}</Z>
    <Z titel="Berechnet"><span class="lf-ro">{tag(t()?.anfang)} – {tag(t()?.ende)}</span></Z>
    <Z titel="Gewerk">{eingabe(p.v, 'gewerk', 'Gewerk')}</Z>
    <Z titel="Balkenfarbe"><div class="lf-reihe lf-farbe"><Auswahlliste titel="Balkenfarbe" optionen={[{ wert: '', titel: 'vom Gewerk' }, { wert: 'eigen', titel: 'eigene Farbe' }]} wert={farbe() ? 'eigen' : ''} gesperrt={!darf('vorgang', 'schreiben')}
      onWert={(w) => setzen(p.v, 'farbe', w ? (farbe() || '#8db3e2') : '', 'Balkenfarbe')} />
      <Show when={farbe()} fallback={<span class="lf-ro">{p.v.werte.gewerk ? '' : 'Standard'}</span>}><Farbwahl titel="eigene Balkenfarbe" wert={farbe()} aktiv knapp onWert={(c) => setzen(p.v, 'farbe', c, 'Balkenfarbe')} /></Show></div></Z>
    <Z titel="Unternehmer:in" breit>{eingabe(p.v, 'unternehmer', 'Unternehmer:in')}</Z>
    <Z titel="Gesamtpuffer"><span class="lf-ro">{gruppe() ? '–' : `${t()?.puffer ?? 0} Tage`}<Show when={t()?.kritisch}> · <b class="lf-krit">kritisch</b></Show></span></Z>
    <p class="lf-still">Leeres Feld „Anfang nicht früher als“ = so früh wie möglich planen.</p>
  </div>;
}

/** Reiter „Vorgänger“ wie bisher als Tabelle: Leistung · Art · Zeitabstand · ✕, darunter „+ Vorgänger hinzufügen“ */
function Vorgaenger(p: { v: Zeile }) {
  const version = () => String(p.v.werte.version ?? '');
  const reihe = createMemo(() => lebende('vorgang').filter((x) => x.werte.version === version()).sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0)));
  const links = createMemo(() => lebende('verknuepfung').filter((l) => l.werte.version === version()));
  const nrVon = (id: string) => reihe().findIndex((x) => x.id === id) + 1;
  const liste = () => links().filter((l) => l.werte.nach === p.v.id).map((l) => ({ nr: nrVon(String(l.werte.von)), art: String(l.werte.art || 'ea') as Art, abstand: Number(l.werte.abstand ?? 0) })).filter((x) => x.nr > 0);
  const schreiben = (l: { nr: number; art: Art; abstand: number }[], titel: string) => {
    const V = reihe().map((x) => ({ id: x.id, reihe: Number(x.werte.reihe ?? 0), ebene: Number(x.werte.ebene ?? 0), master: x.werte.master === true, kopieVon: (x.werte.kopie_von as string | null) ?? null }));
    const L = links().map((x) => ({ id: x.id, von: String(x.werte.von), nach: String(x.werte.nach), art: String(x.werte.art || 'ea') as Art, abstand: Number(x.werte.abstand ?? 0),
      vonAbschnitt: x.werte.von_abschnitt == null ? null : Number(x.werte.von_abschnitt), nachAbschnitt: x.werte.nach_abschnitt == null ? null : Number(x.werte.nach_abschnitt) }));
    try { ausfuehrenMehrere(vorgaengerSetzen(V as never, L as never, p.v.id, l, { projekt: p.v.werte.projekt ?? null, version: version() }, neueKennung), `${titel}: ${String(p.v.werte.name ?? '')}`); }
    catch (x) { fehlerMelden(x); }
  };
  const optionen = () => reihe().filter((x) => x.id !== p.v.id).map((x, i) => ({ wert: String(nrVon(x.id)), titel: `${nrVon(x.id)} – ${String(x.werte.name ?? '')}`, i }));
  const darfS = () => darf('verknuepfung', 'schreiben');
  return <div class="lf">
    <table class="lf-tab"><thead><tr><th>Leistung</th><th>Art</th><th class="lf-ab">Zeitabstand</th><th /></tr></thead><tbody>
      <For each={liste()} fallback={<tr><td colspan="4" class="lf-still">Keine Vorgänger</td></tr>}>{(x, k) => <tr>
        <td><Auswahlliste titel="Leistung" optionen={optionen()} wert={String(x.nr)} gesperrt={!darfS()} onWert={(w) => schreiben(liste().map((y, j) => (j === k() ? { ...y, nr: Number(w) } : y)), 'Vorgänger')} /></td>
        <td><Auswahlliste titel="Art" optionen={ART.map(([w, t]) => ({ wert: w, titel: t }))} wert={x.art} gesperrt={!darfS()} onWert={(w) => schreiben(liste().map((y, j) => (j === k() ? { ...y, art: w as Art } : y)), 'Vorgänger')} /></td>
        <td class="lf-ab"><input type="number" value={x.abstand} aria-label="Zeitabstand in Arbeitstagen" disabled={!darfS()} onChange={(e) => schreiben(liste().map((y, j) => (j === k() ? { ...y, abstand: Math.round(Number(e.currentTarget.value) || 0) } : y)), 'Zeitabstand')} /> AT</td>
        <td><button type="button" class="knopf klein still" title="Entfernen" aria-label="Vorgänger entfernen" disabled={!darfS()} onClick={() => schreiben(liste().filter((_, j) => j !== k()), 'Vorgänger entfernt')}>✕</button></td>
      </tr>}</For></tbody></table>
    <Show when={darfS()}><div class="lf-neu"><Auswahlliste titel="Vorgänger hinzufügen" platzhalter="+ Vorgänger hinzufügen …" optionen={optionen().filter((o) => !liste().some((x) => String(x.nr) === o.wert))} wert={null}
      onWert={(w) => schreiben([...liste(), { nr: Number(w), art: 'ea', abstand: 0 }], 'Vorgänger')} /></div></Show>
  </div>;
}

/** Reiter des Fensters (Stellschraube fensterReiter der Karte) */
export function leistungReiter(v: Zeile): AngabenReiter[] {
  const gruppe = !!terminVon(v)?.gruppe, n = lebende('verknuepfung').filter((l) => l.werte.nach === v.id).length, mitAbs = !gruppe && Number(v.werte.dauer ?? 0) > 1;
  return [
    { titel: 'Allgemein', felder: [], dazu: (z) => <Allgemein v={z} /> },
    { titel: n ? `Vorgänger (${n})` : 'Vorgänger', felder: [], dazu: (z) => <Vorgaenger v={z} /> },
    ...(mitAbs ? [{ titel: 'Abschnitte', felder: ['unterbrechung'], links: true }] : []),
    { titel: v.werte.notiz ? 'Notizen •' : 'Notizen', felder: ['notiz'] },
  ];
}

/** Doppelklick auf eine Leistung: das Fenster; ↑ ↓ blättert durch die sichtbaren Leistungen */
export function leistungOeffnen(id: string, reihe: () => string[], onEintrag?: (id: string) => void): void {
  const name = (x: string) => String(sicht.vorgang?.[x]?.werte.name ?? '') || 'neue Leistung';
  karteOeffnen({ objekt: 'vorgang', id, titel: `Leistungsinformationen – ${name(id)}`, titelVon: (x) => `Leistungsinformationen – ${name(x)}`, schwebend: true, okAbbrechen: true, reihe, onEintrag });
}
