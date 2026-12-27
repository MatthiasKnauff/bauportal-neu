// Eingabe von Hand ins Gebäudemodell (Entscheidung 37; Entwurf zur Bedienung, entschieden am 23.12.2026): Was in einer Liste oder Karte an
// einem Baustein eingetragen wird, geht als Aussage mit Beleg an den Server – das Feld errechnet danach das Programm. Welcher Beleg gilt, ist
// je Projekt gewählt („Eingaben gelten als …“); ist keiner gewählt, geht bei der ersten Eingabe die Karte „Woher weißt du das?“ auf.
// Die Übersetzung selbst ist reine Rechnung (module/gebaeudewissen/eingabe.ts); hier hängt sie an den Stellschrauben des Abgleichs.
import { Objektlegende } from './baukasten/objektzeichen';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { Eingabefehler, pruefeWerte, type Wert, type Werte } from '../kern/modell';
import { GIBT_ES, ZUSTAENDE, aussagenAusZeilen, belegeAusZeilen, geltung, schwaechster, type Aussage, type Stufe, type Zustand } from '../module/gebaeudewissen/aussagen';
import { ABBRUCH, ANGENOMMEN, GW, WECHSEL, belegstufe, ohneQuelle } from '../module/gebaeudewissen/gefuehrt';
import { moeglichLesen } from '../module/gebaeudewissen/generator';
import { folgtAus, wirktAuf, type Bezug, type Modellsicht } from '../module/gebaeudewissen/abhaengig';
import { raumTeile } from '../module/gebaeudewissen/raumansicht';
import { teileLesen } from '../module/gebaeudemodell/baukasten';
import { RAUMBUCH, type RaumTeile } from '../module/gebaeudemodell/raumbuch';
import type { Vergleichsaufbau } from '../module/gebaeudewissen/raumvergleich';
import { beziehungenAlsAussagen, darstellung } from '../module/gebaeudewissen/darstellung';
import { alsAussagen, istEingabe, werteVonFrueher } from '../module/gebaeudewissen/eingabe';
import { METHODEN, STUFEN, STUFE_DER_METHODE } from '../module/gebaeudemodell/wissenmodell';
import { ableitenMit, ausfuehren, ausfuehrenMehrere, eingabeUebersetzen, lebende, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { neueKennung, zustand } from './unterbau/api';
import { appOeffnen, springeZu } from './sprung';
import { hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { Dialog } from './baukasten/dialog';
import { Chipwahl } from './baukasten/optionen';
import { Verlauf } from './baukasten/verlauf';
import { FeldEingabe, anzeige } from './baukasten/feld';
import { beiBelegstufe, beiOffen, beiOhneBeleg } from './baukasten/belegstufe';

const modellVon = (name: string) => zustand()?.module.flatMap((m) => m.objekte).find((m) => m.name === name);

const aussagenAn = (traeger: string) => lebendeMit('angabe', 'traeger', traeger);
const beziehungenVon = (von: string) => lebendeMit('beziehung', 'von', von);

// ---------- der gewählte Beleg je Projekt und der gewählte Zustand ----------
const [vorgaben, setVorgaben] = createSignal<Record<string, string>>(holen('bp_gm_beleg', {}));
/** Die Belege eines Projekts, die ein Mensch wählen kann – nicht die, die das Programm selbst führt (Bibliotheken, eingelesene Dateien). */
export const waehlbareBelege = (projekt: string): Zeile[] => lebende('beleg').filter((b) => b.werte.projekt === projekt && !b.werte.kennung);
/** „Eingaben gelten als …“: der gewählte Beleg des Projekts – nur, wenn es ihn noch gibt. */
export const belegVorgabe = (projekt: string): string | null => { const id = vorgaben()[projekt], b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? id! : null; };
export function setBelegVorgabe(projekt: string, beleg: string | null): void {
  const neu = { ...vorgaben() }; if (beleg) neu[projekt] = beleg; else delete neu[projekt];
  setVorgaben(neu); merken('bp_gm_beleg', neu);
}
const [zustandRoh, setZustandRoh] = createSignal<Zustand>(holen('bp_gm_zustand', 'ziel'));
/** Der über den Listen gewählte Zustand – beim Öffnen der zuletzt gewählte. */
export const gewaehlterZustand = zustandRoh;
export function setGewaehlterZustand(z: Zustand): void { setZustandRoh(z); merken('bp_gm_zustand', z); }

// ---------- Zustandswahl über den Listen (Entwurf, Frage 2 und 3: fünf Knöpfe je App; Spalte „Im Zustand“) ----------
export const KURZ: Record<Zustand, string> = { ursprung: 'Wie gebaut', bestand: 'Bestand heute', ziel: 'Geplant', ausfuehrung: 'Ausführung', fertig: 'Fertiggestellt' };
/** Die fünf Zustände des Gebäudes zum Umschalten – kurze Namen, der volle beim Darüberfahren. */
/** `legende` (Stellschraube): dahinter, was die Zeichen vor Bauteil und Aufbau heißen – wo die Liste darunter sie zeigt. */
export function Zustandswahl(p: { legende?: boolean }) {
  return <div class="zustandswahl" role="radiogroup" aria-label="Zustand des Gebäudes">
    <span class="still-text klein-text">Zustand</span>
    <For each={Object.keys(KURZ) as Zustand[]}>{(z) =>
      <button type="button" role="radio" class="chip" title={ZUSTAENDE[z]} aria-checked={gewaehlterZustand() === z} classList={{ aktiv: gewaehlterZustand() === z }} onClick={() => setGewaehlterZustand(z)}>{KURZ[z]}</button>}</For>
    <Show when={p.legende}><Objektlegende /></Show>
  </div>;
}
/** Was ein Bauteil im gewählten Zustand ist – gegenüber dem Zustand davor: bleibt, neu, entfällt; null: Es gibt es dort (noch oder schon)
 *  nicht. Abgelesen am Feld „Zustand“ des Bauteils (neu · Bestand · Abbruch). Frühere Modernisierungen (wie gebaut → Bestand heute) und
 *  Abweichungen der Ausführung kennt das Modell noch nicht: Dort bleibt alles. */
export function imZustand(bauteilZustand: unknown, z: Zustand = gewaehlterZustand()): 'bleibt' | 'neu' | 'entfällt' | null {
  const b = String(bauteilZustand ?? '');   // '' = neu
  if (z === 'ursprung' || z === 'bestand') return b === '' ? null : 'bleibt';
  if (z === 'fertig') return b === 'abbruch' ? null : 'bleibt';
  return b === '' ? 'neu' : b === 'abbruch' ? 'entfällt' : 'bleibt';
}

// ---------- „Woher weißt du das?“ ----------
const [frage, setFrage] = createSignal<{ projekt: string; danach?: () => void } | null>(null);
/** Die Karte zum Wählen oder Anlegen des Belegs – `danach` läuft mit dem gewählten Beleg (die Eingabe, die darauf gewartet hat). */
export const belegWaehlen = (projekt: string, danach?: () => void) => setFrage({ projekt, danach });

/** Die Wahl des Belegs: die Belege des Projekts als Karten, dazu „Neuer Beleg“ mit Quelle, Art der Ermittlung und Stufe. `fertig()` gibt
 *  die Kennung des gewählten Belegs (legt einen neuen an) – oder null mit Hinweis, wenn die Quelle fehlt. */
export function belegWahl(projekt: string) {
  const belege = () => waehlbareBelege(projekt);
  const [wahl, setWahl] = createSignal<string>(belegVorgabe(projekt) ?? (belege().length ? belege()[0]!.id : 'neu'));
  const [quelle, setQuelle] = createSignal(''), [methode, setMethode] = createSignal('gemessen'), [stufe, setStufe] = createSignal('A');
  const stufeVon = (b: Zeile) => String(b.werte.stufe ?? '');
  const fertig = (): string | null => {
    if (wahl() !== 'neu') return wahl();
    if (!quelle().trim()) { hinweis('Bitte die Quelle nennen – z. B. „Ortstermin 14.12.“ oder „Grundriss EG, Index C“.', { art: 'fehler' }); return null; }
    const id = neueKennung();
    ausfuehren({ objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt, quelle: quelle().trim(), methode: methode(), stufe: stufe() } }, `Beleg „${quelle().trim()}“ angelegt`);
    return id;
  };
  const Ansicht = () => <>
    <div class="beleg-wahl" role="radiogroup" aria-label="Beleg">
      <For each={belege()}>{(b) => (
        <button type="button" role="radio" class="beleg-karte" aria-checked={wahl() === b.id} classList={{ aktiv: wahl() === b.id }} onClick={() => setWahl(b.id)}>
          <span class={`belegstufe stufe-${stufeVon(b).toLowerCase()}`}>{stufeVon(b)}</span><span>{String(b.werte.quelle ?? '')}</span>
          <small>{METHODEN.find((m) => m.wert === b.werte.methode)?.titel ?? ''}</small>
        </button>
      )}</For>
      <button type="button" role="radio" class="beleg-karte" aria-checked={wahl() === 'neu'} classList={{ aktiv: wahl() === 'neu' }} onClick={() => setWahl('neu')}>
        <span class="beleg-plus">＋</span><span>Neuer Beleg</span>
      </button>
    </div>
    <Show when={wahl() === 'neu'}>
      <div class="beleg-neu">
        <label>Quelle<input type="text" value={quelle()} placeholder="z. B. Ortstermin 14.12." onInput={(e) => setQuelle(e.currentTarget.value)} /></label>
        <div><span class="feld-titel">Wie ermittelt</span>
          <div class="chips" role="radiogroup" aria-label="Wie ermittelt"><For each={METHODEN.filter((m) => !['berechnet', 'statistik', 'annahme'].includes(m.wert))}>{(m) =>
            <button type="button" role="radio" class="chip" aria-checked={methode() === m.wert} classList={{ aktiv: methode() === m.wert }} onClick={() => { setMethode(m.wert); setStufe(STUFE_DER_METHODE[m.wert] ?? stufe()); }}>{m.titel}</button>}</For></div></div>
        <div><span class="feld-titel">Belegstufe</span>
          <div class="chips" role="radiogroup" aria-label="Belegstufe"><For each={STUFEN}>{(s) =>
            <button type="button" role="radio" class="chip" aria-checked={stufe() === s.wert} classList={{ aktiv: stufe() === s.wert }} onClick={() => setStufe(s.wert)}>{s.titel}</button>}</For></div></div>
      </div>
    </Show>
  </>;
  return { Ansicht, fertig, geaendert: () => wahl() === 'neu' && !!quelle().trim() };
}

function Fenster(p: { projekt: string; danach?: () => void }) {
  const w = belegWahl(p.projekt), zu = () => setFrage(null);
  const ok = () => { const id = w.fertig(); if (!id) return; setBelegVorgabe(p.projekt, id); zu(); p.danach?.(); };
  return (
    <Dialog titel="Woher weißt du das?" onAbbrechen={zu} geaendert={w.geaendert}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
      <p class="still-text">Jeder Wert im Gebäudemodell trägt seinen Beleg. Was du einträgst, gilt als gesagt von der Quelle, die du hier wählst – bis du eine andere wählst.</p>
      <w.Ansicht />
    </Dialog>
  );
}

// ---------- Eigenschaftskarte: was zu einem Wert gesagt ist (Konzept, Ebene 2: Wert, Quelle, Methode, Vertrauensniveau, Status, Gültigkeit, Alternative) ----------
const [gewaehlt, setGewaehlt] = createSignal<{ id: string; feld: string } | null>(null);
/** Die Eigenschaftskarte zu einem Wert öffnen – rechts im Detailbereich, über der Karte des Bausteins. */
export const eigenschaftZeigen = (id: string, feld: string) => setGewaehlt({ id, feld });
/** Aus einer anderen App zum Bauteil oder zur Leistung, mit der Eigenschaftskarte der Menge: was dazu gesagt ist und woraus sie folgt. */
export const mengeZeigen = (id: string): void => {
  const objekt = sicht.bauteil?.[id] ? 'bauteil' : 'leistung', z = sicht[objekt]?.[id]; if (!z) return;
  eigenschaftZeigen(id, 'menge'); springeZu(objekt, id, { projekt: String(z.werte.projekt ?? ''), version: String(z.werte.version ?? ''), modul: 'gebaeudemodell', ansicht: objekt === 'bauteil' ? 'bauteile' : 'massnahmen' });
};
/** Die Belegstufe der Menge eines Bauteils oder einer Leistung. */
export const mengenstufe = (z: Pick<Zeile, 'werte' | 'herkunft' | 'beleg'>): string | null => belegstufe(z, 'menge', (b) => sicht.beleg?.[b]?.werte.stufe);
const VERTRAUEN: Record<string, string> = { A: 'hohe Verlässlichkeit', B: 'quellengebunden', C: 'plausible Annahme', D: 'Prüfbedarf' };
const [aendern, setAendern] = createSignal<{ objekt: string; id: string; feld: string } | null>(null);

/** Alles, was an einem Baustein gesagt ist: seine Aussagen und seine Beziehungen als Aussagen über die Verweisfelder. */
export function alleAussagen(objekt: string, id: string): Aussage[] {
  const m = modellVon(objekt); if (!m) return [];
  const paare = (l: Zeile[]) => l.map((x) => ({ id: x.id, werte: x.werte as Werte, seq: x.seq })), belege = belegeAusZeilen(paare(lebende('beleg')));
  return [...aussagenAusZeilen(paare(aussagenAn(id)), belege), ...beziehungenAlsAussagen(m, paare(beziehungenVon(id)), belege)];
}
/** Wohin ein Klick auf einen Baustein führt: in seine Liste (nicht in die erste Ansicht seiner Art – das wäre beim Bauteil das 3D). */
const LISTE: Record<string, string> = { bauteil: 'bauteile', raum: 'raeume', aufbau: 'aufbauten' };
/** Was „Folgt aus“ und „Wirkt auf“ vom Modell einer Version brauchen (abhaengig.ts) – die Aufbauten der Räume einmal für alle gelesen. */
export function modellsicht(version: string): Modellsicht {
  const paare = (l: Zeile[]) => l.map((x) => ({ id: x.id, werte: x.werte as Werte, seq: x.seq })), teile = new Map<string, RaumTeile>();
  let gesagt: Aussage[] | undefined;
  return {
    // der Nachweis hat seine eigene Version und rechnet mitunter mit einer Kopie des Aufbaus – gemeint ist der im Modell
    alle: (objekt) => (objekt === 'ws_bauteil' ? lebende(objekt).map((w) => ({ id: w.id, werte: { ...w.werte, aufbau: sicht.aufbau?.[String(w.werte.aufbau ?? '')]?.werte.ursprung || w.werte.aufbau || null } })) : lebendeMit(objekt, 'version', version)),
    raumTeile: (raum) => { gesagt ??= beziehungenAlsAussagen(modellVon('raum')!, paare(lebendeMit('beziehung', 'version', version).filter((z) => z.werte.art === 'hat_aufbau' && z.werte.von_art === 'raum')), belegeAusZeilen(paare(lebende('beleg'))));
      let t = teile.get(raum); if (!t) teile.set(raum, t = raumTeile(gesagt, raum)); return t; },
  };
}
/** Ein Aufbau mit seinen Schichten, wie ihn der Vergleich der Raumflächen liest (raumvergleich.ts). */
export const vergleichsaufbau = (id: string): Vergleichsaufbau => { const a = sicht.aufbau?.[id]; return { name: String(a?.werte.name ?? ''), fest: teileLesen(a?.werte.teile), schichten: lebendeMit('aufbau_schicht', 'aufbau', id) }; };
/** Ist der Wert noch offen, weil Angaben zum Gebäude fehlen? Der angenommene Aufbau – an ihm selbst, am Bauteil, das ihn hat, und an seinen Schichten. */
const offenAn = (z: Zeile, feld: string) => { if (feld === 'material') return moeglichLesen(z.werte.moeglich);
  if (feld === 'dicke') { const m = moeglichLesen(z.werte.moeglich); return m?.dicke && m.dicke[0] !== m.dicke[1] ? m : null; }
  return moeglichLesen(feld === 'aufbau' ? sicht.aufbau?.[String(z.werte.aufbau ?? '')]?.werte.moeglich : feld === 'name' ? z.werte.moeglich : null); };
const prozent = (x: number) => `${Math.round(x * 100)} %`;
/** Die Kennung eines Bausteins – eine Schicht gehört zu ihrem Aufbau: Ob das Programm sie führt, sagt dessen Kennung. */
const kennungVon = (objekt: string, zeile: Zeile) => String((objekt === 'aufbau_schicht' ? sicht.aufbau?.[String(zeile.werte.aufbau ?? '')] : zeile)?.werte.kennung ?? '');
/** Woraus das Programm eine geführte Zeile errechnet – leer: Es führt sie nicht. */
const woherVon = (kennung: string) => (kennung.startsWith(RAUMBUCH) ? 'den Räumen (Raumbuch)' : kennung.startsWith(GW) ? 'den Angaben zum Gebäude' : kennung.startsWith(ABBRUCH) ? 'dem Bauteil, das entfällt' : kennung.startsWith(WECHSEL) ? 'dem Vergleich von Bestand und Planung' : '');
/** Oben in der Karte einer Zeile, die das Programm führt: dass ihre Werte errechnet sind – und der Weg dorthin, wo man sie ändert. */
export function ErrechnetHinweis(p: { objekt: string; zeile: Zeile }) {
  const kennung = () => kennungVon(p.objekt, p.zeile), gebaeude = () => String(p.zeile.werte.gebaeude ?? '');
  return <Show when={woherVon(kennung())}>{(woher) => <div class="errechnet-hinweis klein-text" role="note">
    <span>Die grauen Felder rechnet das Bauportal aus {woher()}. Geändert werden sie dort.</span>
    <Show when={kennung().startsWith(GW)}><button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Im Assistenten ändern</button></Show>
    <Show when={kennung().startsWith(GW) && p.objekt === 'geschoss' && gebaeude()}><button type="button" class="knopf klein" title="Die Geschosshöhe folgt aus der Raumhöhe, die am Gebäude steht" onClick={() => springeZu('gebaeude', gebaeude(), { projekt: String(p.zeile.werte.projekt ?? ''), version: String(p.zeile.werte.version ?? ''), ansicht: 'gebaeude' })}>Raumhöhe am Gebäude ändern</button></Show>
    <Show when={kennung().startsWith(RAUMBUCH)}><button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'nachraum')}>In „Nach Raum“ ändern</button></Show>
  </div>}</Show>;
}
/** Oben in der Karte eines Bausteins: die Eigenschaftskarte des Werts, der gerade gewählt ist. */
export function Eigenschaftskarte(p: { objekt: string; zeile: Zeile }) {
  const feld = () => { const g = gewaehlt(); return g && g.id === p.zeile.id ? modellVon(p.objekt)?.felder.find((f) => f.name === g.feld) : undefined; };
  return <Show when={feld()} keyed>{(f) => {
    // was im gewählten Zustand gilt (über der Liste gewählt) – „Gilt für“ nennt den Zustand, für den es gesagt ist
    // das Feld „Zustand“ des Bauteils kommt aus „gibt es“ (Entscheidung 7): Die Karte zeigt, was dazu im gewählten Zustand gesagt ist
    const gibt = f.errechnet === 'gibt_es';
    const g = () => geltung(alleAussagen(p.objekt, p.zeile.id), p.zeile.id, gibt ? GIBT_ES : f.name, gewaehlterZustand());
    const beleg = (a: Aussage) => (a.beleg ? sicht.beleg?.[a.beleg] : undefined);
    const einheit = () => (f.art === 'zahl' && f.einheit ? String(p.zeile.werte[f.einheit] ?? '').replace(/^m2$/, 'm²').replace(/^m3$/, 'm³') : '');
    const text = (a: Aussage) => { if (gibt) return a.wert === 'ja' ? 'gibt es' : 'gibt es nicht'; const w = f.art === 'ja_nein' ? a.wert === 'ja' : a.wert; return `${anzeige(f, w as never)}${einheit() ? ' ' + einheit() : ''}`; };
    const status = () => { const a = g().gilt; if (!a) return g().moeglich.length ? 'offen' : '–';
      return beleg(a)?.werte.methode === 'entscheidung' ? 'festgelegt' : a.stufe === 'A' || a.stufe === 'B' ? 'bestätigt' : 'angenommen'; };
    const sonst = () => { const a = g().gilt; return [...g().widerspruch.filter((x) => x !== a).map((x) => ({ a: x, s: 'Widerspruch' })),
      ...g().ueberholt.map((x) => ({ a: x, s: a && String(x.wert) === String(a.wert) ? 'traf zu' : x.loestAb || x.stufe === 'C' || x.stufe === 'D' || (a?.loestAb ?? []).includes(x.beleg ?? '') ? 'überholt' : 'widerlegt' })),
      ...g().moeglich.map((x) => ({ a: x, s: x.gewicht != null ? `${Math.round(x.gewicht * 100)} %` : 'möglich' })), ...g().vorschlag.map((x) => ({ a: x, s: 'Vorschlag der KI' }))]; };
    // eine Zeile, die das Programm führt (aus dem Raumbuch, vom Generator): An ihr selbst ist nichts gesagt – ihr Wert ist errechnet, der Beleg der
    // schwächste seiner Eingänge; geändert wird er dort, wo er herkommt
    // … eine Schicht gehört zu ihrem Aufbau: Ob das Programm sie führt, sagt dessen Kennung
    const kennung = kennungVon(p.objekt, p.zeile), woher = woherVon(kennung);
    const schwach = () => { const id = woher ? p.zeile.beleg?.[f.name] : undefined, b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? b : undefined; };
    // Abhängigkeiten (Konzept, Ebene 5; Entwurf vom 23.12.2026): woraus ein errechneter Wert folgt, und worauf ein Wert wirkt
    const bezuege = createMemo(() => { const m = modellsicht(String(p.zeile.werte.version ?? ''));
      return [{ titel: 'Folgt aus', liste: folgtAus(p.objekt, p.zeile, f.name, m) }, { titel: 'Wirkt auf', liste: wirktAuf(p.objekt, p.zeile, f.name, m) }].filter((x) => x.liste.length); });
    const hin = (z: NonNullable<Bezug['ziel']>) => { setGewaehlt(z.feld ? { id: z.id, feld: z.feld } : null); springeZu(z.objekt, z.id, { projekt: String(p.zeile.werte.projekt ?? ''), version: String(p.zeile.werte.version ?? ''), ansicht: LISTE[z.objekt] }); };
    const stufeAus = (belege: Bezug['belege']) => { const id = schwaechster(belege ?? [], (b) => sicht.beleg?.[b]?.werte.stufe as Stufe | undefined); return id ? String(sicht.beleg?.[id]?.werte.stufe) : ''; };
    return <section class="eigenschaftskarte" aria-label={`Eigenschaft ${f.titel}`}>
      <div class="ek-kopf"><span class="still-text klein-text">{String(p.zeile.werte.name ?? p.zeile.werte.material ?? '')} · {f.titel}</span>
        <button type="button" class="knopf klein" onClick={() => setGewaehlt(null)}>Schließen</button></div>
      <Show when={woher} fallback={<div class="ek-wert">{g().gilt ? text(g().gilt!) : 'offen'} <span class="marke-klein">{status()}</span></div>}>
        <div class="ek-wert">{anzeige(f, p.zeile.werte[f.name] as never)}{einheit() ? ` ${einheit()}` : ''} <span class="marke-klein">{offenAn(p.zeile, f.name) ? 'offen' : 'errechnet'}</span></div>
        <Show when={schwach()} keyed>{(b) => { const st = String(b.werte.stufe ?? '') as Stufe; return <dl class="ek-liste">
          <dt>Belegstufe</dt><dd><span class={`belegstufe stufe-${st.toLowerCase()}`}>{st}</span> {STUFEN.find((s) => s.wert === st)?.titel.replace(/^. – /, '')}</dd>
          <dt>Schwächste Quelle</dt><dd>{String(b.werte.quelle ?? '')}</dd></dl>; }}</Show>
        <Show when={!schwach() && (ohneQuelle(p.zeile, f.name) || aufbauAngenommen(p.zeile, f.name))}><dl class="ek-liste"><dt>Belegstufe</dt><dd><span class="belegstufe stufe-d">D</span> {STUFEN.find((s) => s.wert === 'D')?.titel.replace(/^. – /, '')}</dd>
          <dt>Quelle</dt><dd>{aufbauAngenommen(p.zeile, f.name) ? 'angenommen, ohne Quelle – am Bauteil eintragen, woraus es ist' : 'eigener Richtwert des Bauportals, ohne Quelle'}</dd></dl></Show>
        {/* offen: der gezeigte ist der wahrscheinlichste – mit Trefferchance, Spanne und dem, was es noch sein kann */}
        <Show when={offenAn(p.zeile, f.name)} keyed>{(m) => <>
          <dl class="ek-liste"><Show when={!m.entscheidung} fallback={<><dt>Stand</dt><dd>noch nicht entschieden – gezeigt wird der erste übliche Weg</dd></>}><dt>Trefferchance</dt><dd>{prozent(m.wahl[0]![1])}</dd></Show>
            <Show when={m.dicke ?? m.u}>{(d) => <><dt>Spanne</dt><dd>{m.dicke ? (p.objekt === 'aufbau_schicht' ? 'Dicke' : 'Wandstärke') : 'U-Wert'} {d()[0] === d()[1] ? '' : `${d()[0].toLocaleString('de-DE')} bis `}{d()[1].toLocaleString('de-DE')} {m.dicke ? 'cm' : 'W/(m²K)'}</dd></>}</Show></dl>
          <div class="ek-sonst"><b>{m.entscheidung ? 'Zur Wahl' : 'Möglichkeiten'}</b><For each={m.wahl}>{([t, c]) => <div class="ek-zeile"><span>{t}</span><Show when={!m.entscheidung}><small>{prozent(c)}</small></Show></div>}</For></div>
          <Show when={!m.entscheidung && m.wahl.some((x) => x[1] > m.wahl[0]![1])}><p class="still-text klein-text">Gezeigt wird, was zum wahrscheinlichsten Haus im Ganzen gehört – für sich genommen ist hier etwas anderes häufiger.</p></Show>
        </>}</Show>
        <p class="still-text klein-text">Errechnet aus {woher} – geändert wird der Wert dort.</p></Show>
      <Show when={g().gilt} keyed>{(a) => <dl class="ek-liste">
        <dt>Belegstufe</dt><dd><span class={`belegstufe stufe-${a.stufe.toLowerCase()}`}>{a.stufe}</span> {STUFEN.find((s) => s.wert === a.stufe)?.titel.replace(/^. – /, '')}</dd>
        <dt>Vertrauen</dt><dd>{VERTRAUEN[a.stufe]}</dd>
        <dt>Quelle</dt><dd>{a.quelle}</dd>
        <dt>Methode</dt><dd>{METHODEN.find((m) => m.wert === beleg(a)?.werte.methode)?.titel ?? '–'}</dd>
        <dt>Gilt für</dt><dd>{ZUSTAENDE[a.zustand]}{a.seit ? `, seit ${a.seit}` : ''}</dd>
        {/* Konzept, Ebene 2: „Letzte Änderung“ – wer die Aussage zuletzt geändert hat und wann, dahinter ihr ganzer Verlauf */}
        <dt>Geändert</dt><dd class="ek-geaendert"><Verlauf objekt={sicht.beziehung?.[a.id] ? 'beziehung' : 'angabe'} id={a.id} dicht titel={`Verlauf – ${f.titel}`}
          vorne={(liste) => <span>{liste?.[0] ? `${liste[0].wer}, ${new Date(liste[0].zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</span>} /></dd>
      </dl>}</Show>
      <Show when={sonst().length}><div class="ek-sonst"><b>Was sonst gesagt ist</b>
        <For each={sonst()}>{(x) => <div class="ek-zeile"><span class={`belegstufe stufe-${x.a.stufe.toLowerCase()}`}>{x.a.stufe}</span><span>{text(x.a)} · {x.a.quelle}</span><small>{x.s}</small></div>}</For></div></Show>
      <For each={bezuege()}>{(b) => <div class="ek-sonst"><b>{b.titel}</b><For each={b.liste}>{(x) => { const st = stufeAus(x.belege), zeile = <><Show when={st}><span class={`belegstufe stufe-${st.toLowerCase()}`}>{st}</span></Show><span>{x.text}</span></>;
        return <Show when={x.ziel} fallback={<div class="ek-zeile">{zeile}</div>}>{(z) => <button type="button" class="ek-zeile ek-hin" onClick={() => hin(z())}>{zeile}<small>›</small></button>}</Show>; }}</For></div>}</For>
      <Show when={!woher}><div class="reihe"><button type="button" class="knopf haupt" onClick={() => setAendern({ objekt: p.objekt, id: p.zeile.id, feld: f.name })}>Ändern …</button></div></Show>
    </section>;
  }}</Show>;
}

/** „Ändern …“: der neue Wert – immer mit Beleg. OK speichert und schließt, Abbrechen verwirft. */
function AendernFenster(p: { objekt: string; id: string; feld: string }) {
  const m = modellVon(p.objekt)!, f = m.felder.find((x) => x.name === p.feld)!, z = () => sicht[p.objekt]?.[p.id];
  const projekt = String(z()?.werte.projekt ?? ''), w = belegWahl(projekt);
  const [wert, setWert] = createSignal<Wert>(z()?.werte[p.feld] ?? null), [fehler, setFehler] = createSignal<string>();
  const zu = () => setAendern(null);
  const ok = () => {
    let sauber: Werte;
    try { sauber = pruefeWerte(m, { [f.name]: wert() }, false); } catch (e) { if (e instanceof Eingabefehler) { setFehler(e.felder[f.name]); return; } throw e; }
    const id = w.fertig(); if (!id) return;
    setBelegVorgabe(projekt, id); zu();
    ausfuehren({ objekt: p.objekt, art: 'aendern', objektId: p.id, werte: sauber }, `${f.titel} von „${String(z()?.werte.name ?? m.titel)}“ ändern`);
  };
  return (
    <Dialog titel={`${f.titel} ändern`} unter={String(z()?.werte.name ?? '')} onAbbrechen={zu} geaendert={() => wert() !== (z()?.werte[p.feld] ?? null) || w.geaendert()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
      <FeldEingabe feld={f} wert={wert()} fehler={fehler()} objekt={p.objekt} zusammenhang={z()?.werte ?? {}} sofort onWert={(x) => { setWert(x); setFehler(undefined); }} />
      <p class="feld-titel">Woher weißt du das?</p>
      <w.Ansicht />
    </Dialog>
  );
}

/** „Eingaben gelten als …“: zeigt den gewählten Beleg des Projekts und öffnet die Wahl. */
export function BelegVorgabe(p: { projekt: string }) {
  const b = () => { const id = belegVorgabe(p.projekt); return id ? sicht.beleg?.[id] : undefined; };
  return <div class="beleg-vorgabe">
    <span class="still-text klein-text">Eingaben gelten als</span>
    <button type="button" class="knopf klein" title="Woher weißt du, was du einträgst? Jeder Wert im Gebäudemodell trägt seinen Beleg." onClick={() => belegWaehlen(p.projekt)}>
      <Show when={b()} fallback="Beleg wählen …">{(z) => <><span class={`belegstufe stufe-${String(z().werte.stufe ?? '').toLowerCase()}`}>{String(z().werte.stufe ?? '')}</span> {String(z().werte.quelle ?? '')} ▾</>}</Show>
    </button>
  </div>;
}
export function BelegFrageFenster() { return <><Show when={frage()} keyed>{(f) => <Fenster projekt={f.projekt} danach={f.danach} />}</Show>
  <Show when={altOffen()} keyed>{(projekt) => <AltFenster projekt={projekt} />}</Show>
  <Show when={aendern()} keyed>{(x) => <AendernFenster objekt={x.objekt} id={x.id} feld={x.feld} />}</Show></>; }

// ---------- die Stellschrauben des Abgleichs ----------

/** Einmal beim Start: Eingaben am Gebäudemodell werden Aussagen; die Anzeige folgt sofort. */
// Eingaben, die ausdrücklich für einen Zustand gelten (Entscheidungen von Matthias, 23.12.2026: Vorschläge des Raumbuchs sind geplant; Werte
// von früher gelten für den Zustand, der je Projekt gewählt wird) – nicht für den, in dem der Baustein schon steht
/** Der Beleg für alle Befehle eines Vorgangs – oder je Befehl der seine (Räume: die gesagten und die geschätzten). */
type Belegwahl = string | ((v: Vorlage) => string);
let festerZustand: Zustand | null = null, festerBeleg: Belegwahl | null = null, bestaetigt = false;
/** `tun` trägt ein (ausfuehren, ausfuehrenMehrere): Was dabei an Bausteinen gesagt wird, gilt für den Zustand z. Der Beleg muss gewählt sein.
 *  `ja`: Die KI hat es gelesen, und jemand hat es gerade bestätigt. */
export function eingabeFuerZustand(z: Zustand, tun: () => void, beleg: Belegwahl | null = null, ja = false): void {
  const vor = [festerZustand, festerBeleg, bestaetigt] as const; festerZustand = z; festerBeleg = beleg; bestaetigt = ja;
  try { tun(); } finally { [festerZustand, festerBeleg, bestaetigt] = vor; }
}

// ---------- Werte von früher (Altbestand, Entscheidungen 43 und 23.12.2026): je Projekt Belegstufe und Zustand wählen ----------
const BAUSTEINE_MIT_WERTEN = ['gebaeudeteil', 'geschoss', 'zone', 'raum', 'bauteil', 'aufbau', 'aufbau_schicht'];
/** Die Bausteine eines Projekts mit Werten von Hand, zu denen es noch keine Aussage gibt – als Befehle, die sie neu sagen. */
function vonFrueher(projekt: string): { befehle: Vorlage[]; werte: number } {
  const befehle: Vorlage[] = []; let werte = 0;
  const versionen = new Set(lebendeMit('version', 'projekt', projekt).map((v) => v.id));
  const arbeitsstand = new Set(lebendeMit('aufbau', 'projekt', projekt).filter((a) => a.werte.ursprung).map((a) => a.id));
  for (const o of BAUSTEINE_MIT_WERTEN) { const m = modellVon(o); if (!m) continue;
    for (const z of lebendeMit(o, 'projekt', projekt)) {
      if (!versionen.has(String(z.werte.version ?? ''))) continue;   // was in einer gelöschten Version steht, zählt nicht: Dort lässt sich nichts mehr sagen
      if (o === 'aufbau_schicht' && arbeitsstand.has(String(z.werte.aufbau ?? ''))) continue;
      const w = werteVonFrueher(m, z); if (!w) continue;
      befehle.push({ objekt: o, art: 'aendern', objektId: z.id, werte: w }); werte += Object.keys(w).length; } }
  return { befehle, werte };
}
const [altOffen, setAltOffen] = createSignal<string | null>(null);
/** Links unter der Version: der Hinweis auf Werte von früher – ein Klick öffnet die Wahl von Beleg und Zustand. */
export function WerteVonFrueher(p: { projekt: string }) {
  const n = createMemo(() => vonFrueher(p.projekt).werte);
  return <Show when={n()}><button type="button" class="knopf klein alt-hinweis" title="Werte, die vor der Umstellung von Hand eingetragen wurden, haben noch keinen Beleg. Du wählst, als was sie gelten."
    onClick={() => setAltOffen(p.projekt)}>{n().toLocaleString('de-DE')} {n() === 1 ? 'Wert' : 'Werte'} von früher ohne Beleg …</button></Show>;
}
function AltFenster(p: { projekt: string }) {
  const w = belegWahl(p.projekt), zu = () => setAltOffen(null);
  const [z, setZ] = createSignal<Zustand | null>(null);
  const stand = vonFrueher(p.projekt);
  const ok = () => {
    const zustand = z(); if (!zustand) { hinweis('Bitte wählen, für welchen Zustand die Werte gelten.', { art: 'fehler' }); return; }
    const beleg = w.fertig(); if (!beleg) return;
    eingabeFuerZustand(zustand, () => ausfuehrenMehrere(stand.befehle, `Werte von früher: ${stand.werte} als Aussagen mit Beleg`), beleg);
    zu(); hinweis(`${stand.werte.toLocaleString('de-DE')} Werte von früher stehen jetzt als Aussagen mit ihrem Beleg im Gebäudemodell.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  return (
    <Dialog titel="Werte von früher" onAbbrechen={zu} geaendert={() => !!z() || w.geaendert()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
      <p class="still-text">In diesem Projekt stehen {stand.werte.toLocaleString('de-DE')} Werte an {stand.befehle.length.toLocaleString('de-DE')} Bausteinen, die vor der Umstellung von Hand eingetragen wurden – noch ohne Beleg. Sie werden zu Aussagen. Als was sie gelten, wählst du hier; nichts wird still vergeben. Werte aus einem Plan oder einer Schätzung bleiben, wie sie sind.</p>
      <Chipwahl titel="Gilt für den Zustand" wert={z()} onWert={setZ} optionen={[['bestand', KURZ.bestand], ['ziel', KURZ.ziel]]} />
      <h4 class="rh-gruppe">Woher stammen die Werte?</h4>
      <w.Ansicht />
    </Dialog>
  );
}

/** Der Aufbau einer Leistung, den das Programm ohne Quelle angenommen hat (die Innentür ohne Angabe): Stufe D. */
const aufbauAngenommen = (z: Zeile, feld: string): boolean => feld === 'aufbau' && String(z.werte.kennung ?? '').startsWith(ABBRUCH) && !z.beleg?.aufbau && String(sicht.aufbau?.[String(z.werte.aufbau ?? '')]?.werte.name ?? '').includes(ANGENOMMEN);
export function gebaeudeeingabeStarten(): void {
  beiBelegstufe((z, feld) => eigenschaftZeigen(z.id, feld));
  beiOhneBeleg((z, feld) => (ohneQuelle(z, feld) || aufbauAngenommen(z, feld) ? 'D' : null));
  beiOffen((z, feld) => { const m = offenAn(z, feld); return m ? (m.entscheidung ? 'offen' : prozent(m.wahl[0]![1])) : null; });
  eingabeUebersetzen((vs: Vorlage[], titel: string) => {
    const zeile = (v: Vorlage) => sicht[v.objekt]?.[v.objektId];
    const treffer = vs.filter((v) => istEingabe(modellVon(v.objekt), v, zeile(v)));
    if (!treffer.length) return vs;
    const projekt = String(treffer[0]!.werte?.projekt ?? zeile(treffer[0]!)?.werte.projekt ?? '');
    const beleg = festerBeleg ?? belegVorgabe(projekt);
    if (!beleg) { belegWaehlen(projekt, () => ausfuehrenMehrere(vs, titel)); return null; }
    const hinweise: string[] = [];
    const aus = vs.flatMap((v) => {
      const m = modellVon(v.objekt);
      if (!istEingabe(m, v, zeile(v))) return [v];
      const r = alsAussagen(m, v, { zeile: (o, id) => sicht[o]?.[id], aussagen: aussagenAn, beziehungen: beziehungenVon, quelle: (id) => String(sicht.beleg?.[id]?.werte.quelle ?? ''), neueKennung }, { beleg: typeof beleg === 'function' ? beleg(v) : beleg, zustand: festerZustand ?? gewaehlterZustand(), fest: !!festerZustand, bestaetigt });
      hinweise.push(...r.hinweise);
      return r.befehle;
    });
    for (const h of hinweise) hinweis(h);
    return aus;
  });
  ableitenMit({
    ziel: (objekt, w) => (objekt === 'angabe' ? (w.traeger && w.traeger_art ? [String(w.traeger_art), String(w.traeger)] : null) : objekt === 'beziehung' ? (w.von && w.von_art ? [String(w.von_art), String(w.von)] : null) : null),
    rechnen(objekt, z) {
      const m = modellVon(objekt);
      if (!m) return z;
      const paare = (l: Zeile[]) => l.map((x) => ({ id: x.id, werte: x.werte as Werte, seq: x.seq })), belege = belegeAusZeilen(paare(lebende('beleg')));
      const soll = darstellung(m, z.id, [...aussagenAusZeilen(paare(aussagenAn(z.id)), belege), ...beziehungenAlsAussagen(m, paare(beziehungenVon(z.id)), belege)]);
      const werte = { ...z.werte }, beleg = { ...(z.beleg ?? {}) }, herkunft = { ...(z.herkunft ?? {}) };
      for (const f of m.felder) {
        if (!f.errechnet) continue;
        const s = soll.get(f.name);
        if (s) { werte[f.name] = s.wert; herkunft[f.name] = 'aussage'; if (s.beleg) beleg[f.name] = s.beleg; else delete beleg[f.name]; }
        else if (herkunft[f.name] === 'aussage') { werte[f.name] = f.art === 'zahl' || f.art === 'verweis' ? null : f.art === 'ja_nein' ? false : ''; delete beleg[f.name]; }
      }
      return { ...z, werte, herkunft, beleg };
    },
  });
}
