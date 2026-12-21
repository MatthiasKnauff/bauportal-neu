// App Bauantrag in der Oberfläche (wie bisher): Schritte als Abfolge oben, je Schritt die Angaben mit Herkunft. Jede Angabe steht dort, wo
// sie hingehört (Antrag, Projekt, Adressen, Konto, Büro) – geändert wird sie dort, mit denselben Bausteinen wie überall (Feldeingabe,
// Detailkarte-Raster, Auswahlliste). Leere Felder zeigen, was die Quellen vorschlagen (wie das Erben). Gerechnet: module/bauantrag/antrag.ts.
import { dateienVomRechner } from './baukasten/dateienziehen';
import { nachreichenAus } from '../module/post/quellen';
import { For, Index, Show, createEffect, createMemo, createResource, createRoot, createSignal, onCleanup, useContext, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { gilt, type Feld, type Wert } from '../kern/modell';
import { BERECHNUNGEN, kennzahlen, modelldaten } from '../module/bauantrag/berechnungen';
import { ANTRAG_FELDER, AUSDRUCK_VORLAGEN, BAUVORLAGEN, HAUPTSCHRITTE, SCHRITTE, hauptschrittVon, ZIEL_OBJEKT, bvStand, erkennen, fehlt, giltFeld, nachFrist, vorschlaege, type AntragFeld, type Datei, type SchrittId, type Ziel } from '../module/bauantrag/antrag';
import { BAUANTRAG_EINSTELLUNG_ID, BV_STAENDE, PUNKT_ARTEN, WEGE } from '../module/bauantrag/beipackzettel';
import { karteOeffnen } from './unterbau/kartendialog';
import { PLATZ_FELDER, vordruckQuellen, anlageFuer, ausfuellen, falt, kreuze, platzText, schluessel, texte, zuordnung, type Antragswerte, type Formularfeld, type Platzierung } from '../module/bauantrag/formular';
import { wertAusText, jsonAus } from '../kern/werttext';
import { ProjektDateiWahl, type Gewaehlt } from './projektdateiwahl';
import { Dialog } from './baukasten/dialog';
import { datenVon, kostenVersionen } from './baukosten';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { mailSchreiben } from './versand';
import { base64 } from './baukasten/dateiwahl';
import { BUERO_ID, KONTO_FELDER } from '../module/verwaltung/beipackzettel';
import { rueckgaengig, ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf, kontoSetzen } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { projektId, mitProjektordner, OHNE_ORDNER } from './projekt';
import { planDerVersion, planVersionen } from './plandaten';
import { feldAendern } from './baukasten/detailkarte';
import { FeldEingabe } from './baukasten/feld';
import { Abfolgeleiste } from './baukasten/abfolgeleiste';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { AppUmgebung } from './baukasten/rahmen';
import { Seitenliste, type SeitenAbschnitt } from './baukasten/seitenliste';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { datumText as kurz, heuteIso } from '../kern/datum';
import { ausfertigungen } from '../module/bauantrag/anschreiben';
import { TRENNBLAETTER, istTrenner, paketFolge, paketReihe, schluesselListe, trennListe, trennTitel, type Stueck } from '../module/bauantrag/paket';
import { Reihenliste } from './baukasten/reihenliste';
import { FRAGEN, RAUMZAHLEN, SCHLUESSEL as ST_SCHLUESSEL, altNeuLesen, antwortText, geltende, kiFrage, raeumeLesen, raeumeText, vorschlaege as statVorschlaege, type Antworten, type StatFrage } from '../module/bauantrag/statistik';
import { kiAn, kiFragenJson } from './baukasten/ki';
import { DOKUMENTE, ocrText, vorschlagAus } from './dateilesen';
import { dokumenteAblegen } from './dokumentablage';

import { dateiZeigen } from './baukasten/ansehen';
import { appOeffnen } from './sprung';
import { neueVersionOeffnen } from './baukasten/versionen';
import { spaltenZiehbar } from './baukasten/spalten';
import { Unterschreiben, alsAnfrage, type Signatur } from './baukasten/signieren';
import { druckOeffnen, signMeAn } from './druck';
import { antwortPruefen } from './unterbau/api';
import { Knopfreihe } from './baukasten/knopfreihe';

/** Der Eintrag dieses Antrags (je Version einer – angelegt, sobald etwas eingetragen wird). */
const antragVon = (p: Mitte): Zeile | undefined => p.alle()[0];
const projekt = () => { const id = projektId(); return id ? sicht.projekt?.[id] : undefined; };
const gebaeude = () => {
  const pr = projektId(); if (!pr) return [];
  const v = lebende('version').filter((x) => x.werte.projekt === pr && x.werte.bereich === 'gebaeudemodell');
  const g = v.find((x) => x.werte.gueltig) ?? v[0];
  return g ? lebendeMit('gebaeude', 'version', g.id).map((x) => x.werte) : [];
};

/** Kennzahlen aus den Berechnungen zum Antrag (gültige Gebäudemodell-Version) – Vorschläge, wenn am Gebäude nichts steht. */
const holeAlle = (objekt: string, feld: string, wert: string) => (feld === 'id' ? lebende(objekt).filter((x) => x.id === wert) : lebendeMit(objekt, feld, wert));
const berechnet = () => kennzahlen(modelldaten(holeAlle, projektId() || ''));

/** Was beim Einreichen festgehalten wird: die wirksamen Angaben je „ziel.feld“ und die Werte für die Vordrucke. */
interface Festgehalten { felder: Record<string, Wert>; werte: Antragswerte }

/** Alles, was ein Schritt braucht: Einträge je Ziel, Vorschläge, wirksame Werte, Schreiben. */
function antragDaten(p: Mitte) {
  const a = () => antragVon(p);
  // Kosten der gültigen Kostenermittlung (App Baukosten, wie bisher): Rohbau ≈ KG 300, Herstellung = KG 300 + 400
  const kd = datenVon(() => projektId() ?? '', () => kostenVersionen(projektId() ?? '')[0]?.id ?? '');
  const kosten = () => { const v = kostenVersionen(projektId() ?? '')[0]; return v ? { name: String(v.werte.name ?? ''), kg300: kd.ergebnis().kg300, kg400: kd.ergebnis().kg400 } : undefined; };
  const vs = () => vorschlaege({ projekt: projekt()?.werte ?? {}, antrag: a()?.werte ?? {}, buero: sicht.buero?.[BUERO_ID]?.werte ?? {},
    ich: { id: ich().id, werte: sicht.benutzer?.[ich().id]?.werte ?? {} }, gebaeude: gebaeude(), kosten: kosten(), berechnet: berechnet() });
  const eigen = (ziel: Ziel, feld: string): Wert | undefined => zeile(ziel)?.werte[feld];
  const lebend = (ziel: Ziel, feld: string): Wert | undefined => { const w = eigen(ziel, feld); return w === null || w === undefined || w === '' ? vs()[`${ziel}.${feld}`]?.wert : w; };
  /** Stand beim Einreichen (GO 30.11.2026): solange der Antrag nicht Entwurf ist, gelten die Werte der letzten Einreichung – spätere
   *  Änderungen im Projekt, in den Adressen oder am Büro ändern den eingereichten Antrag nicht. Der Stand selbst bleibt änderbar. */
  const fest = (): Festgehalten | null => {
    const z = a(); if (!z || txt(z.werte.stand || 'entwurf') === 'entwurf') return null;
    const e = lebende('einreichung').filter((x) => x.werte.version === z.werte.version && x.werte.stand_json).sort((x, y) => txt(y.werte.datum).localeCompare(txt(x.werte.datum)))[0];
    return e ? jsonAus<Festgehalten | null>(e.werte.stand_json, null) : null;
  };
  const wirksam = (ziel: Ziel, feld: string): Wert | undefined => {
    const f = fest(), k = `${ziel}.${feld}`;
    return f && k in f.felder && !(ziel === 'antrag' && ['stand', 'aktenzeichen', 'eingereicht_am'].includes(feld)) ? f.felder[k] : lebend(ziel, feld);
  };
  function zeile(ziel: Ziel): Zeile | undefined {
    if (ziel === 'antrag') return a();
    if (ziel === 'projekt') return projekt();
    if (ziel === 'buero') return sicht.buero?.[BUERO_ID];
    if (ziel === 'bauherr') { const k = projekt()?.werte.bauherrschaft; return k ? sicht.kontakt?.[String(k)] : undefined; }
    const e = wirksam('antrag', 'entwurf'); return e ? sicht.benutzer?.[String(e)] : undefined;
  }
  const darfZiel = (ziel: Ziel, feld: string) => {
    if (ziel === 'entwurf') { const z = zeile('entwurf'); return !!z && (darf('benutzer', 'schreiben') || (z.id === ich().id && KONTO_FELDER.includes(feld))); }
    return darf(ZIEL_OBJEKT[ziel], 'schreiben') && (ziel === 'antrag' || !!zeile(ziel));
  };
  const schreiben = (ziel: Ziel, f: Feld, w: Wert): string | undefined => {
    const z = zeile(ziel);
    if (ziel === 'antrag' && !z) {
      const fest = p.fest();
      // Auswahlfelder ohne Wert bekämen beim Anlegen ihre erste Möglichkeit – die Entwurfsverfasser:in richtet sich aber nach dem Vorschlag
      ausfuehren({ objekt: 'bauantrag', art: 'anlegen', objektId: neueKennung(), werte: { projekt: fest.projekt ?? null, version: fest.version ?? null, ev_wahl: vs()['antrag.ev_wahl']?.wert ?? null, [f.name]: w } }, `${f.titel} eintragen`);
      return undefined;
    }
    if (!z) return 'Dazu fehlt noch der Eintrag';
    // eigenes Konto: über „Mein Konto“ (Benutzer ändert sonst nur die Verwaltung)
    if (ziel === 'entwurf' && z.id === ich().id && !darf('benutzer', 'schreiben')) {
      void kontoSetzen(f.name, w).catch(fehlerMelden);
      return undefined;
    }
    return feldAendern(modell(ZIEL_OBJEKT[ziel]), z, f, w);
  };
  const giltA = (af: AntragFeld) => {
    if (!giltFeld(af, String(wirksam('antrag', 'ev_wahl') ?? ''))) return false;
    if (af.ziel !== 'antrag') return true;
    const f = modell('bauantrag').felder.find((x) => x.name === af.feld)!;
    return gilt(f, { ...Object.fromEntries(['bezug', 'stand'].map((n) => [n, wirksam('antrag', n) ?? null])), ...a()?.werte });
  };
  return { a, vs, zeile, wirksam, lebend, fest, darfZiel, schreiben, giltA, kosten };
}

// ---------- Bauvorlagen: Dateien im Projektordner (je Projekt einmal gelesen, „↻“ liest neu) ----------
const [neuLesen, setNeuLesen] = createSignal(0);
const [dateienFehler, setDateienFehler] = createSignal('');
const [dateien] = createResource(() => [projektId(), neuLesen()] as const, async ([pr]) => {
  if (!pr) return [] as Datei[];
  // nicht lesbar (Ablage nicht eingerichtet, Dateiserver weg): sagen, warum keine Unterlagen erkannt werden – nicht still leer
  try { setDateienFehler(''); return (await ruf<{ dateien: Datei[] }>(`/api/ablage/alle?projekt=${pr}`)).dateien; } catch (e) { setDateienFehler((e as Error).message); return [] as Datei[]; }
});
/** Von Hand dazu (wie bisher): Dokumente an der Bauvorlage – vom Rechner abgelegt oder aus dem Projektordner gewählt –, dazu frühere Pfade (Übernahme). */
const handDateien = (w: Zeile | undefined): Datei[] => [
  ...String(w?.werte.dateien ?? '').split('\n').filter(Boolean).map((pfad) => ({ pfad })),
  ...(w ? lebende('dokument').filter((d) => d.werte.bezug_objekt === 'bauvorlage' && d.werte.bezug === w.id)
    .map((d) => ({ pfad: d.werte.ort === 'ablage' ? String(d.werte.pfad ?? '') : '', name: String(d.werte.name ?? ''), dok: d.id })) : [])];   // pfad: nur, was im Projektordner liegt (das Paket liest dort)
const vorgaengeDesPlans = () => {
  const pr = projektId(); if (!pr) return [];
  const v = planVersionen(pr).find((x) => x.werte.gueltig) ?? planVersionen(pr)[0];
  return v ? planDerVersion(v.id).zeilen.filter((z) => z.termin && !z.termin.gruppe) : [];
};
const beginnVon = (id: string) => vorgaengeDesPlans().find((z) => z.id === id)?.termin.anfang;

/** Für „Alles offen“: Bauvorlagen „wird nachgereicht“ mit ihrer Frist (die Leistung im Bauzeitenplan des jeweiligen Projekts). */
/** Bauvorlagen „wird nachgereicht“ (für „Alles offen“) – dieselbe Rechnung wie am Server (module/post/quellen.ts); Bezug: der gültige Plan, sonst der erste */
export function nachzureichen(nurProjekt?: string | null) {
  return nachreichenAus({ lebende, name: verweisname }, (pr) => { const pv = planVersionen(pr).find((x) => x.werte.gueltig) ?? planVersionen(pr)[0]; return pv ? planDerVersion(pv.id) : undefined; }, nurProjekt ?? null);
}

function bauvorlagenStand(p: Mitte) {
  const eintraege = () => lebende('bauvorlage').filter((b) => b.werte.version === p.fest().version);
  return () => BAUVORLAGEN.map((b) => {
    const e = eintraege().find((x) => x.werte.schluessel === b.schluessel);
    // was im Projektordner am Namen erkannt wird – außer dem, was jemand hier herausgenommen hat (ohne)
    const ohne = new Set(String(e?.werte.ohne ?? '').split('\n').filter(Boolean));
    const funde = [...erkennen(b.schluessel, dateien() ?? []).filter((x) => !ohne.has(x.pfad)), ...handDateien(e)];
    // die Berechnungen rechnet das Bauportal selbst, sobald es ein Gebäudemodell gibt (ohne Datei: als Ausdruck ins Paket)
    const ausPortal = b.schluessel in AUSDRUCK_VORLAGEN && gebaeude().length > 0;
    return { ...b, eintrag: e, dateien: funde, stand: bvStand(b.schluessel, e?.werte, funde.length, ausPortal), ausPortal };
  });
}

/** Was fehlt – für die Abfolge (Zahl je Schritt) und „Prüfen“. */
function offenVon(p: Mitte) {
  const d = antragDaten(p), bv = bauvorlagenStand(p);
  return () => fehlt((af) => d.wirksam(af.ziel, af.feld), d.giltA, bv());
}

/** Online-Formular der Statistischen Ämter (Bt-online): Land wählen, ausfüllen, PDF erzeugen – keine Schnittstelle, das PDF kommt auf die Zeile „Statistik“ */
const STATISTIK_ONLINE = 'https://bau.statistik-bw.de/baut/servlet/LaenderServlet';
const dateiLink = (x: Datei) => (x.dok ? `/api/dokument/original/${x.dok}` : `/api/ablage/datei?projekt=${projektId()}&pfad=${encodeURIComponent(x.pfad)}`);

/** Ein Schritt mit Angaben: Abschnitte wie in der Karte, jedes Feld mit seiner Herkunft. */
/** Gebäudeklasse wie bisher als Skizzen (§ 2 Abs. 3 BauO NRW 2018): Höhe = Fußboden des obersten Geschosses mit Aufenthaltsraum über Gelände im Mittel. */
const GK: [string, string, string][] = [['1', 'freistehend, ≤ 7 m, höchstens 2 Nutzungseinheiten mit zusammen ≤ 400 m² (auch freistehende Land-/Forstwirtschaft)', 'freistehend · ≤ 7 m · ≤ 2 NE, ≤ 400 m²'],
  ['2', 'nicht freistehend, ≤ 7 m, höchstens 2 Nutzungseinheiten mit zusammen ≤ 400 m²', '≤ 7 m · ≤ 2 NE, ≤ 400 m²'], ['3', 'sonstige Gebäude ≤ 7 m', 'sonstige · ≤ 7 m'],
  ['4', '≤ 13 m, jede Nutzungseinheit ≤ 400 m²', '≤ 13 m · NE je ≤ 400 m²'], ['5', 'sonstige Gebäude, auch über 13 m und unterirdische', 'sonstige · über 13 m']];
function GkSkizze(p: { n: string }): JSX.Element {   // y: Gelände 92, 7 m ≈ y 52, 13 m ≈ y 18
  const haus = (x: number, w: number, top: number, dach = true) => <><rect x={x} y={top} width={w} height={92 - top} fill="var(--flaeche)" stroke="currentColor" stroke-width="1.6" />
    {dach ? <path d={`M${x - 3} ${top}L${x + w / 2} ${top - 12}L${x + w + 3} ${top}`} fill="none" stroke="currentColor" stroke-width="1.6" /> : null}</>;
  const fl = (x: number, w: number, ys: number[]) => ys.map((y) => <path d={`M${x} ${y}h${w}`} stroke="currentColor" stroke-width=".7" opacity=".5" />);
  const b: Record<string, () => JSX.Element> = { 1: () => <>{haus(38, 34, 60)}{fl(38, 34, [76])}</>, 2: () => <>{haus(24, 30, 60)}{haus(54, 30, 60)}{fl(24, 60, [76])}</>, 3: () => <>{haus(18, 74, 58, false)}{fl(18, 74, [70, 81])}</>,
    4: () => <>{haus(30, 50, 26, false)}{fl(30, 50, [37, 48, 59, 70, 81])}</>, 5: () => <>{haus(36, 38, 4, false)}{fl(36, 38, [13, 22, 31, 40, 49, 58, 67, 76, 84])}</> };
  return <svg viewBox="0 0 120 100" aria-hidden="true"><path d="M4 52h112" stroke="#2a5bd7" stroke-dasharray="3 3" stroke-width=".9" /><text x="116" y="49" font-size="7" text-anchor="end" fill="#2a5bd7">7 m</text>
    <path d="M4 18h112" stroke="#b7791f" stroke-dasharray="3 3" stroke-width=".9" /><text x="116" y="15" font-size="7" text-anchor="end" fill="#b7791f">13 m</text>{b[p.n]!()}<path d="M2 92h116" stroke="currentColor" stroke-width="2" /></svg>;
}
function Gebaeudeklasse(p: { wert: Wert; gesperrt: boolean; onWert: (w: Wert) => void; kopf: JSX.Element }): JSX.Element {
  return <div class="feld breit ba-gk-feld">{p.kopf}
    <div class="ba-gk" role="radiogroup" aria-label="Gebäudeklasse"><For each={GK}>{([n, t, k]) =>
      <button type="button" role="radio" aria-checked={String(p.wert ?? '') === n} classList={{ aktiv: String(p.wert ?? '') === n }} title={t} disabled={p.gesperrt} onClick={() => p.onWert(n)}>
        <GkSkizze n={n} /><b>GK {n}</b><small>{k}</small></button>}</For></div>
    <small class="still-text klein-text">Höhe = Fußboden des obersten Geschosses mit Aufenthaltsraum über Gelände im Mittel (§ 2 Abs. 3 BauO NRW) · NE = Nutzungseinheit</small></div>;
}

/** Unten wie bisher: ‹ voriger Schritt · nächster Schritt › */
function SchrittWeiter(p: { schritt: SchrittId }): JSX.Element {
  const app = useContext(AppUmgebung);
  const i = SCHRITTE.findIndex((s) => s.id === p.schritt), vor = SCHRITTE[i - 1], nach = SCHRITTE[i + 1];
  return <div class="ba-weiter"><span>{vor ? <button type="button" class="knopf" onClick={() => app?.onReiter(vor.id)}>‹ {vor.titel}</button> : null}</span>
    <span>{nach ? <button type="button" class="knopf haupt" onClick={() => app?.onReiter(nach.id)}>{nach.titel} ›</button> : null}</span></div>;
}

function Angaben(p: Mitte & { schritt: SchrittId; vorne?: JSX.Element; children?: JSX.Element }): JSX.Element {
  const d = antragDaten(p), vsM = createMemo(d.vs);
  const felder = () => ANTRAG_FELDER.filter((a) => a.schritt === p.schritt && d.giltA(a));
  const abschnitte = () => [...new Set(felder().map((a) => a.abschnitt ?? ''))];
  const [fehler, setFehler] = createSignal<Record<string, string | undefined>>({});
  const feldVon = (a: AntragFeld): Feld => {
    const f = modell(ZIEL_OBJEKT[a.ziel]).felder.find((x) => x.name === a.feld)!;
    const anzeige: Feld = { ...f, titel: a.titel ?? f.titel, pflicht: !!a.pflicht, kartenBreite: f.kartenBreite ?? (['langtext'].includes(f.art) ? undefined : 3) };
    // „zum Antrag“: die anderen Anträge dieses Projekts zur Auswahl
    if (a.ziel === 'antrag' && a.feld === 'ursprung') return { ...anzeige, art: 'auswahl', alsListe: true, ziel: undefined,
      optionen: [{ wert: '', titel: '–' }, ...lebende('version').filter((v) => v.werte.projekt === projektId() && v.werte.bereich === 'bauantrag' && v.id !== p.fest().version).map((v) => ({ wert: v.id, titel: String(v.werte.name ?? '') }))] };
    return anzeige;
  };
  // eingereicht (wie bisher): die Angaben stehen fest – Änderungen als neue Version „Änderung“ oder Stand zurück auf Entwurf
  const eingereicht = () => !!d.a() && txt(d.wirksam('antrag', 'stand')) !== 'entwurf';
  const hinweisOhne = (ziel: Ziel) => (ziel === 'bauherr' ? 'Erst oben die Bauherrschaft aus den Adressen wählen.' : ziel === 'entwurf' ? 'Erst die bauvorlageberechtigte Person wählen.' : '');
  return (
    <div class="blatt frei ba-schritt">
      <TeileLeiste {...p} />
      {p.vorne}
      <Kartenrahmen maxBreite={900} untereinander label={SCHRITTE.find((s) => s.id === p.schritt)!.titel} ohneKopf>
        <Show when={eingereicht()}><p class="ba-fest">Der Antrag ist {modell('bauantrag').felder.find((f) => f.name === 'stand')!.optionen!.find((o) => o.wert === txt(d.wirksam('antrag', 'stand')))?.titel} – die Angaben stehen fest. Für einen Nachtrag oder eine Änderung links bei den Versionen eine neue Version „Aus der aktuellen Version“ anlegen – sie übernimmt alles und ist wieder ein Entwurf – oder unter „Prüfen & Ausdruck“ den Stand zurück auf Entwurf stellen.</p></Show>
        <For each={abschnitte()}>{(ab) => (
          <fieldset data-gruppe={ab}><legend>{ab}</legend>
            <For each={felder().filter((a) => (a.abschnitt ?? '') === ab)}>{(a) => {
              const k = `${a.ziel}.${a.feld}`, f = feldVon(a);
              const v = () => vsM()[k];
              if (a.feld === 'gebaeudeklasse') return <Gebaeudeklasse wert={d.wirksam(a.ziel, a.feld) ?? null} gesperrt={!d.darfZiel(a.ziel, a.feld) || eingereicht()}
                kopf={<label>{f.titel}{f.pflicht ? ' *' : ''}</label>}
                onWert={(w) => setFehler({ ...fehler(), [k]: d.schreiben(a.ziel, modell(ZIEL_OBJEKT[a.ziel]).felder.find((x) => x.name === a.feld)!, w) })} />;
              return <FeldEingabe feld={f} wert={d.fest() ? d.wirksam(a.ziel, a.feld) ?? null : d.zeile(a.ziel)?.werte[a.feld] ?? null} objekt={ZIEL_OBJEKT[a.ziel]} zusammenhang={d.zeile(a.ziel)?.werte ?? { projekt: projektId() }}
                erbe={v() && !d.fest() ? { wert: v()!.wert, von: v()!.von } : undefined} gesperrt={!d.darfZiel(a.ziel, a.feld) || (eingereicht() && a.abschnitt !== 'Stand')}
                fehler={fehler()[k] ?? (d.zeile(a.ziel) || a.ziel === 'antrag' || felder().find((x) => x.ziel === a.ziel) !== a ? undefined : hinweisOhne(a.ziel) || undefined)}
                onWert={(w) => setFehler({ ...fehler(), [k]: d.schreiben(a.ziel, modell(ZIEL_OBJEKT[a.ziel]).felder.find((x) => x.name === a.feld)!, w) })} />;
            }}</For>
          </fieldset>
        )}</For>
      </Kartenrahmen>
      {p.children}
      <Show when={p.schritt !== 'pruefen'}><SchrittWeiter schritt={p.schritt} /></Show>
    </div>
  );
}

/** Bauvorlagen: Checkliste mit erkannten Dateien und Stand; „wird nachgereicht“ mit wer und bis wann. */
function Bauvorlagen(p: Mitte): JSX.Element {
  const liste = createMemo(bauvorlagenStand(p));
  const schreiben = () => darf('bauvorlage', 'schreiben');
  const setzen = (schluessel: string, eintrag: Zeile | undefined, werte: Record<string, Wert>, titel: string) => {
    if (eintrag) ausfuehren({ objekt: 'bauvorlage', art: 'aendern', objektId: eintrag.id, werte }, titel);
    else ausfuehren({ objekt: 'bauvorlage', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, schluessel, ...werte } }, titel);
  };
  const feld = (n: string) => modell('bauvorlage').felder.find((f) => f.name === n)!;
  const vorgaenge = createMemo(() => vorgaengeDesPlans().map((z) => ({ wert: z.id, titel: `${z.name} – Beginn ${kurz(z.termin.anfang)}` })));
  p.setKnoepfe([{ titel: 'Projektordner neu einlesen', zeichen: 'aktualisieren', gruppe: 'Datei', tun: () => setNeuLesen(neuLesen() + 1) }]);
  // Dateien von Hand (wie bisher): vom Rechner (auch hineinziehen) in den Projektordner, oder aus dem Projektordner wählen – an der Bauvorlage nur der Verweis
  const eintragFuer = (b: { schluessel: string; eintrag?: Zeile }): string => {
    if (b.eintrag) return b.eintrag.id;
    const id = neueKennung();
    ausfuehren({ objekt: 'bauvorlage', art: 'anlegen', objektId: id, werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, schluessel: b.schluessel } }, 'Bauvorlage');
    return id;
  };
  const vomRechner = (b: { schluessel: string; titel: string; eintrag?: Zeile }, f: File[]) =>
    dokumenteAblegen(f, { zu: { objekt: 'bauvorlage', id: eintragFuer(b), titel: `Bauvorlage ${b.titel}`, art: 'bauvorlage' } });
  const [ausOrdner, setAusOrdner] = createSignal<{ schluessel: string; titel: string; eintrag?: Zeile } | null>(null);
  const gewaehlt = async (liste: Gewaehlt[]) => {
    const b = ausOrdner()!; setAusOrdner(null);
    for (const { pfad, groesse: bytes } of liste) {
      try { await ruf('/api/dokument/verweis', { id: neueKennung(), projekt: projektId(), pfad, groesse: bytes, art: `Bauvorlage ${b.titel}`, bezug_objekt: 'bauvorlage', bezug: eintragFuer(b) }); hinweis(`„${pfad.split('/').pop()}“ gehört jetzt zu „${b.titel}“.`); }
      catch (e) { fehlerMelden(e); }
    }
  };
  // Jede Datei lässt sich wieder herausnehmen (Wunsch 11.12.2026 – bisher nur die von Hand zugeordneten): zugeordnete Dokumente lösen,
  // frühere Pfade aus der Liste nehmen, am Namen erkannte als „gehört nicht dazu“ merken. Die Datei selbst bleibt im Projektordner.
  const loesen = (x: Datei, b: { titel: string; schluessel: string; eintrag?: Zeile }) => {
    const was = `„${x.name ?? x.pfad.split('/').pop()}“ nicht mehr bei „${b.titel}“`;
    if (x.dok) { ausfuehren({ objekt: 'dokument', art: 'loeschen', objektId: x.dok }, was); return; }
    const zeilen = (f: string) => String(b.eintrag?.werte[f] ?? '').split('\n').filter(Boolean);
    if (zeilen('dateien').includes(x.pfad)) ausfuehren({ objekt: 'bauvorlage', art: 'aendern', objektId: b.eintrag!.id, werte: { dateien: zeilen('dateien').filter((y) => y !== x.pfad).join('\n') } }, was);
    else ausfuehren({ objekt: 'bauvorlage', art: 'aendern', objektId: eintragFuer(b), werte: { ohne: [...zeilen('ohne'), x.pfad].join('\n') } }, was);
    hinweis(`${was}. Die Datei bleibt im Projektordner.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  return (
    <div class="blatt ba-vorlagen">
      <Show when={ausOrdner()}><ProjektDateiWahl projekt={projektId()!} titel={`Aus dem Projektordner: ${ausOrdner()!.titel}`} onWahl={(l) => void gewaehlt(l)} onZu={() => setAusOrdner(null)} /></Show>
      <Show when={dateien.loading}><p class="still-text klein-text">Projektordner wird gelesen …</p></Show>
      <Show when={dateienFehler()}><p class="feld-fehler">Projektordner nicht lesbar: {dateienFehler()}</p></Show>
      <Show when={!mitProjektordner(projektId() ?? '')}><p class="still-text klein-text">{OHNE_ORDNER}</p></Show>
      <ul class="ba-liste">
        <Index each={liste()}>{(b) => (
          <li class="ba-vorlage" classList={{ fehlt: b().stand === 'offen' && b().pflicht, weg: b().stand === 'entfaellt' }}
            onDragOver={(e) => { if (schreiben() && b().schluessel !== 'antrag' && dateienVomRechner(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); } }}
            onDrop={(e) => { const f = [...(e.dataTransfer?.files ?? [])]; if (!f.length || !schreiben() || b().schluessel === 'antrag') return; e.preventDefault(); e.stopPropagation(); vomRechner(b(), f); }}>
            <div class="ba-vorlage-kopf">
              <b>{b().titel}{b().pflicht ? ' *' : ''}</b>
              <Knopfreihe klein titel={`Stand ${b().titel}`} optionen={BV_STAENDE} wert={b().stand} gesperrt={!schreiben() || b().schluessel === 'antrag'}
                onWert={(w) => setzen(b().schluessel, b().eintrag, { stand: w }, `${b().titel}: ${BV_STAENDE.find((s) => s.wert === w)?.titel ?? w}`)} />
            </div>
            <Show when={b().schluessel === 'antrag'}><small class="still-text">kommt aus „Vordrucke“ (amtlicher Vordruck, aus dem Antrag ausgefüllt)</small></Show>
            <Show when={b().ausPortal && !b().dateien.length}><small class="still-text">rechnet das Bauportal unter „Berechnungen“ aus Gebäudemodell und Projektdaten – kommt als Ausdruck ins Paket; eine eigene Datei hier ersetzt ihn</small></Show>
            <Show when={b().schluessel !== 'antrag' && schreiben() && darf('dokument', 'schreiben')}>{(_) => { let wahl!: HTMLInputElement; return (
              <div class="ba-dazu">
                <button type="button" class="knopf klein still" title="Dateien vom Rechner (oder auf die Zeile ziehen) – sie werden im Projektordner abgelegt" onClick={() => wahl.click()}>📎 Vom Rechner …</button>
                <input ref={wahl} type="file" multiple hidden accept="application/pdf,.pdf,image/*,.tif,.tiff" onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) vomRechner(b(), f); }} />
                <button type="button" class="knopf klein still" disabled={!mitProjektordner(projektId() ?? '')} onClick={() => setAusOrdner(b())}
                  title={mitProjektordner(projektId() ?? '') ? 'Eine Datei aus dem Projektordner – sie bleibt, wo sie ist' : OHNE_ORDNER}>📁 Aus dem Projektordner …</button>
                <Show when={b().schluessel === 'statistik'}><a class="knopf klein still" href={STATISTIK_ONLINE} target="_blank" rel="noopener" title="Bogen bei den Statistischen Ämtern online ausfüllen, das erzeugte PDF speichern und hier mit „Vom Rechner …“ (oder Hineinziehen) dazunehmen. Ohne das füllt das Bauportal den leeren Bogen unter „Vordrucke“ aus dem Antrag.">🌐 Online ausfüllen ↗</a></Show>
              </div>); }}</Show>
            <Show when={b().dateien.length}>
              <div class="ba-dateien"><For each={b().dateien}>{(x) => <span class="ba-datei">
                <a href={dateiLink(x)} title={x.pfad} onClick={(e) => { e.preventDefault(); const name = x.name || x.pfad.split('/').pop()!;
                  // wie bisher: ein PDF steht rechts (Reiter „PDF“), andere Dateien im Ansehen
                  if (/\.pdf$/i.test(name)) { setRechtsEinzeln({ titel: name, laden: async () => holeBlob(await fetch(dateiLink(x)), 'Die Datei lässt sich nicht laden') }); setRechtsReiter('PDF'); p.detailsZeigen?.(); }
                  else dateiZeigen([{ name, url: dateiLink(x), laden: dateiLink(x) }], name); }}>{x.name || x.pfad.split('/').pop()}</a>
                <Show when={schreiben()}><button type="button" class="ba-loesen" title="Aus der Bauvorlage nehmen (die Datei bleibt im Projektordner)" aria-label={`${x.name || x.pfad.split('/').pop()} lösen`} onClick={() => loesen(x, b())}>✕</button></Show></span>}</For>
                <Show when={!b().eintrag?.werte.stand && b().stand === 'da'}><small class="still-text">erkannt am Dateinamen</small></Show></div>
            </Show>
            <Show when={b().stand === 'nachgereicht'}>
              <div class="ba-nach">
                <FeldEingabe feld={{ ...feld('liefert'), kartenBreite: undefined }} wert={b().eintrag?.werte.liefert ?? null} gesperrt={!schreiben()} zusammenhang={{ projekt: projektId() }} objekt="bauvorlage"
                  onWert={(w) => setzen(b().schluessel, b().eintrag, { liefert: w }, `${b().titel}: liefert`)} />
                <FeldEingabe feld={feld('bis')} wert={b().eintrag?.werte.bis ?? null} gesperrt={!schreiben() || !!b().eintrag?.werte.vorgang}
                  onWert={(w) => setzen(b().schluessel, b().eintrag, { bis: w }, `${b().titel}: bis`)} />
                <FeldEingabe feld={{ name: 'vorgang', titel: 'oder vor Beginn von (Bauzeitenplan)', art: 'auswahl', alsListe: true, optionen: [{ wert: '', titel: '(festes Datum)' }, ...vorgaenge()] }} platzhalter={vorgaenge().length ? 'Leistung wählen …' : 'kein Bauzeitenplan'} wert={(b().eintrag?.werte.vorgang as string | null) ?? null} gesperrt={!schreiben() || !vorgaenge().length} onWert={(w0) => { const w = String(w0); setzen(b().schluessel, b().eintrag, { vorgang: w || null }, `${b().titel}: vor Beginn von`); }} />
                <Show when={b().eintrag?.werte.vorgang}>
                  <FeldEingabe feld={feld('vorlauf')} wert={b().eintrag?.werte.vorlauf ?? null} gesperrt={!schreiben()} onWert={(w) => setzen(b().schluessel, b().eintrag, { vorlauf: w }, `${b().titel}: Tage vorher`)} />
                </Show>
                <Show when={nachFrist(b().eintrag?.werte ?? {}, beginnVon)}>{(fr) => <b class="ba-frist">Frist {kurz(fr())}</b>}</Show>
                <Show when={b().eintrag?.werte.liefert}>
                  {/* vorbereitete Nachfrage (wie bisher) – geht über den Postausgang, nie von selbst */}
                  <div><button type="button" class="knopf klein" onClick={() => mailSchreiben({ titel: 'Nachfrage Bauvorlage', projekt: projektId() ?? undefined, ids: [String(b().eintrag!.werte.liefert)],
                    betreff: `${b().titel} – ${String(projekt()?.werte.name ?? '')}`, quelle: () => `bauvorlage|${b().eintrag!.id}`,
                    text: `{anrede}\n\nfür den Bauantrag ${String(projekt()?.werte.name ?? '')} fehlt uns noch: ${b().titel}.${nachFrist(b().eintrag!.werte, beginnVon) ? ` Bitte senden Sie uns die Unterlage bis zum ${kurz(nachFrist(b().eintrag!.werte, beginnVon))}.` : ''}\n\nMit freundlichen Grüßen\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` })}>✉ Jetzt nachfragen …</button></div>
                </Show>
              </div>
            </Show>
          </li>
        )}</Index>
      </ul>
      <SchrittWeiter schritt="bauvorlagen" />
    </div>
  );
}

// ---------- Vordrucke: amtliche Formulare des Landes, aus dem Antrag ausgefüllt ----------
const txt = (w: Wert | undefined) => (w === null || w === undefined ? '' : String(w));
/** Die Werte des Antrags in den Teilen, in denen Vordrucke sie brauchen. */
function antragswerte(d: ReturnType<typeof antragDaten>, bv: string[]): Antragswerte {
  const f = d.fest(); if (f) return { ...f.werte, bauvorlagen: bv };
  const k = (id: Wert | undefined) => (id ? sicht.kontakt?.[String(id)]?.werte ?? {} : {});
  const bh = d.zeile('bauherr')?.werte ?? {}, ev = d.zeile('entwurf')?.werte ?? {}, bu = d.zeile('buero')?.werte ?? {};
  const W = (z: Ziel, f: string) => txt(d.wirksam(z, f)), zahl = (z: Ziel, f: string) => { const v = Number(d.wirksam(z, f)); return Number.isFinite(v) && d.wirksam(z, f) != null && d.wirksam(z, f) !== '' ? v : null; };
  const persoenlich = W('antrag', 'ev_wahl') === 'persoenlich';
  return {
    behoerde: txt(k(d.wirksam('projekt', 'behoerde')).name), bh_name: txt(bh.name), bh_vertreter: txt(k(d.wirksam('projekt', 'bh_vertreter')).name),
    bh_strasse: txt(bh.strasse), bh_plz: txt(bh.plz), bh_ort: txt(bh.ort), bh_tel: txt(bh.telefon), bh_mail: txt(bh.email),
    ev_name: persoenlich ? txt(ev.name) : txt(bu.name), ev_beruf: txt(ev.beruf), ev_kammer: txt(ev.kammer), ev_kammernr: txt(ev.kammernr),
    ev_strasse: txt(bu.strasse), ev_plz: txt(bu.plz), ev_ort: txt(bu.ort), ev_tel: txt(bu.telefon), ev_mail: persoenlich ? txt(ev.email) || txt(bu.email) : txt(bu.email),
    gs_strasse: W('projekt', 'strasse'), gs_plz: W('projekt', 'plz'), gs_ort: W('projekt', 'ort'), gemarkung: W('projekt', 'gemarkung'), flur: W('projekt', 'flur'), flurstueck: W('projekt', 'flurstueck'),
    bezeichnung: W('antrag', 'bezeichnung'), rohbau: zahl('antrag', 'rohbau'), herstellung: zahl('antrag', 'herstellung'),
    verfahren: W('antrag', 'verfahren'), verfahrensart: W('antrag', 'verfahrensart'), gebaeudeklasse: W('projekt', 'gebaeudeklasse'), sonderbau: W('projekt', 'sonderbau'),
    bauvorlagen: bv, heute: heuteIso(),
  };
}
const felderVon = (v: Zeile): Formularfeld[] => jsonAus<Formularfeld[]>(v.werte.felder, []);
const platzierungenVon = (v: Zeile): Platzierung[] => jsonAus<Platzierung[]>(v.werte.platzierungen, []);

/** Platzieren (wie bisher): Werte auf einen Vordruck ohne Formularfelder setzen – wählen, was, dann auf die Stelle klicken; ✕ nimmt es weg.
 *  Gilt für den Vordruck (in jedem Antrag); gedruckt wird der jeweilige Wert des Antrags. */
function Platzieren(p: { vordruck: Zeile; onZu: () => void }): JSX.Element {
  const [pdf] = createResource(() => p.vordruck.id, async (id) => { const r = await fetch(`/api/vordruck/${id}`); if (!r.ok) throw new Error('Vordruck nicht lesbar'); return r.blob(); });
  const [was, setWas] = createSignal('bh_name'), [text, setText] = createSignal(''), [groesse, setGroesse] = createSignal(10);
  const liste = () => platzierungenVon(sicht.vordruck?.[p.vordruck.id] ?? p.vordruck);
  const speichern = (l: Platzierung[], titel: string) => ausfuehren({ objekt: 'vordruck', art: 'aendern', objektId: p.vordruck.id, werte: { platzierungen: JSON.stringify(l) } }, titel);
  const titelVon = (x: Platzierung) => (x.feld.startsWith('a:') || x.feld === 'frei' ? x.text ?? '' : PLATZ_FELDER.find((f) => f.wert === x.feld)?.titel ?? x.feld);
  const setzen = (e: MouseEvent) => {
    const blatt = (e.target as HTMLElement).closest<HTMLElement>('[data-ziel^="seite:"]'); if (!blatt) return;
    const r = blatt.getBoundingClientRect(), seite = Number(blatt.dataset.ziel!.slice(6));
    const w = was(), t = text().trim();
    if ((w === 'frei' || w === 'angabe') && !t) { hinweis(w === 'frei' ? 'Erst den Text eintragen.' : 'Erst die Bezeichnung der Angabe eintragen.'); return; }
    const neu: Platzierung = { id: neueKennung(), feld: w === 'angabe' ? `a:${falt(t).replace(/ /g, '_').slice(0, 70)}` : w, ...(w === 'frei' || w === 'angabe' ? { text: t } : {}),
      seite, x: Math.round(((e.clientX - r.left) / r.width) * 10000) / 10000, y: Math.round(((e.clientY - r.top) / r.height) * 10000) / 10000, groesse: groesse() };
    speichern([...liste(), neu], 'Wert platzieren');
  };
  // Marken über den Seiten: Lage aus den Seiten (neu gemessen, wenn sich die Breite ändert oder Seiten fertig gezeichnet sind)
  const [takt, setTakt] = createSignal(0);
  let ebene!: HTMLDivElement;
  // erst wenn das PDF geladen ist, gibt es die Ebene über den Seiten – dann die Seiten beobachten
  const beobachten = (el: HTMLDivElement) => {
    ebene = el;
    queueMicrotask(() => {
      const c = el.parentElement; if (!c) return;
      const ro = new ResizeObserver(() => setTakt(takt() + 1)), mo = new MutationObserver(() => setTakt(takt() + 1));
      ro.observe(c); mo.observe(c, { subtree: true, attributes: true, attributeFilter: ['style'] });
      onCleanup(() => { ro.disconnect(); mo.disconnect(); });
    });
  };
  const lage = (x: Platzierung) => {
    void takt();
    const b = ebene?.parentElement?.querySelector<HTMLElement>(`[data-ziel="seite:${x.seite}"]`); if (!b) return { display: 'none' };
    return { left: `${b.offsetLeft + x.x * b.offsetWidth}px`, top: `${b.offsetTop + x.y * b.offsetHeight}px`, 'font-size': `${x.groesse * (b.offsetWidth / 595)}pt` };
  };
  return (
    <Dialog titel={`Platzieren – ${String(p.vordruck.werte.titel ?? '')}`} gross onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf haupt" onClick={p.onZu}>Fertig</button>}>
      <div class="ba-platz">
        <div class="ba-platz-wahl">
          <FeldEingabe feld={{ name: 'was', titel: 'Was setzen?', art: 'auswahl', alsListe: true, optionen: [...PLATZ_FELDER, { wert: 'angabe', titel: 'Angabe (gilt im ganzen Projekt) …' }] }} wert={was()} onWert={(w0) => { const w = String(w0); setWas(w || 'bh_name'); }} />
          <Show when={was() === 'frei' || was() === 'angabe'}>
            <FeldEingabe sofort feld={{ name: 'text', titel: was() === 'frei' ? 'Text' : 'Bezeichnung der Angabe', art: 'text' }} wert={text()} onWert={(w) => setText(String(w ?? ''))} />
          </Show>
          <FeldEingabe feld={{ name: 'groesse', titel: 'Schriftgröße (pt)', art: 'zahl' }} wert={groesse()} onWert={(w) => setGroesse(Math.min(30, Math.max(5, Number(String(w ?? '').replace(',', '.')) || 10)))} />
          <p class="still-text klein-text">Dann auf die Stelle im Vordruck klicken (links unten am Text). {liste().length} platziert.</p>
        </div>
        <div class="ba-platz-pdf" onClick={setzen}>
          <Show when={!pdf.error && pdf()} fallback={<p class="still-text">{pdf.error ? 'Der Vordruck lässt sich nicht laden.' : 'Vordruck wird geladen …'}</p>}>{(b) => (
            <PdfAnsicht inhalt={b()} titel="Vordruck" darueber={<div class="ba-platz-ebene" ref={beobachten}>
              <For each={liste()}>{(x) => <span class="ba-platz-marke" style={lage(x)} title={titelVon(x)} onClick={(e) => e.stopPropagation()}>{titelVon(x)}
                <button type="button" aria-label={`${titelVon(x)} entfernen`} onClick={() => speichern(liste().filter((y) => y.id !== x.id), 'Platzierung entfernen')}>✕</button></span>}</For>
            </div>} />
          )}</Show>
        </div>
      </div>
    </Dialog>
  );
}

/** Vordrucke eines Antrags: die des Landes, der Vorschlag zum Verfahren, die gewählten, die Angaben und die Werte je Vordruck. */
function vordruckWahl(p: Mitte, d: ReturnType<typeof antragDaten>) {
  const bv = createMemo(bauvorlagenStand(p));
  const land = () => txt(d.wirksam('antrag', 'bundesland'));
  const desLandes = createMemo(() => lebende('vordruck').filter((v) => v.werte.land === land() && v.werte.entfallen !== true)
    .sort((a, b) => txt(a.werte.nr).localeCompare(txt(b.werte.nr), 'de', { numeric: true }) || txt(b.werte.fassung).localeCompare(txt(a.werte.fassung))));
  const vorschlag = () => { const nr = anlageFuer(txt(d.wirksam('antrag', 'verfahren')), txt(d.wirksam('projekt', 'sonderbau')), txt(d.wirksam('antrag', 'verfahrensart'))); return desLandes().find((v) => v.werte.nr === nr); };
  const gewaehlt = () => { const g = txt(d.a()?.werte.vordrucke); return g ? g.split(',').filter(Boolean) : vorschlag() ? [vorschlag()!.id] : []; };
  const angaben = createMemo(() => Object.fromEntries(lebende('vordruck_angabe').filter((x) => x.werte.projekt === projektId()).map((x) => [txt(x.werte.schluessel), txt(x.werte.wert)])));
  const W = createMemo(() => antragswerte(d, bv().filter((b) => b.stand === 'da').map((b) => b.schluessel)));
  const werteVon = (v: Zeile) => ausfuellen(felderVon(v), W(), angaben(), v.id);
  /** Platzierte Werte (Vordrucke ohne Formularfelder) als Texte an ihrer Stelle. */
  const stempelVon = (v: Zeile) => { const T = texte(W()); return platzierungenVon(v).map((x) => ({ seite: x.seite, x: x.x, y: x.y, groesse: x.groesse, text: platzText(x, T, angaben(), W().heute) })).filter((x) => x.text); };
  return { bv, land, desLandes, vorschlag, gewaehlt, angaben, W, werteVon, stempelVon };
}

/** Offene Angaben eines Vordrucks: Formularfelder ohne Antragswert und platzierte Angaben (Vordrucke ohne Felder). */
function angabenVon(v: Zeile, W: Antragswerte, angaben: Record<string, string>) {
  const f = ausfuellen(felderVon(v), W, angaben, v.id);
  return [...f.angaben, ...platzierungenVon(v).filter((x) => x.feld.startsWith('a:') && !f.angaben.some((y) => y.schluessel === x.feld))
    .filter((x, i, l) => l.findIndex((y) => y.feld === x.feld) === i)
    .map((x) => ({ schluessel: x.feld, titel: x.text ?? x.feld, feld: { name: x.feld, tu: x.text ?? '', typ: 'text' as const, an: '', zustaende: [], radio: false }, wert: angaben[x.feld] ?? '', amt: false }))];
}
const vordruckTitel = (v: Zeile) => `${v.werte.nr ? `Anlage ${txt(v.werte.nr)} – ` : ''}${txt(v.werte.titel)}`;

/** Schritt 1, wie bisher „Amtliche Vordrucke für diesen Antrag“: anhaken, was dazugehört – gezeigt die gewählten und der Vorschlag,
 *  auf Wunsch alle des Landes. Neue Vordrucke lädt das Büro hier hoch (oben in der Menüleiste). */
function VordruckWahl(p: Mitte): JSX.Element {
  const d = antragDaten(p), { land, desLandes, vorschlag, gewaehlt, W, angaben, stempelVon } = vordruckWahl(p, d);
  const [platzieren, setPlatzieren] = createSignal<Zeile | null>(null);
  const [alle, setAlle] = createSignal(false);
  const zeigen = () => (alle() ? desLandes() : desLandes().filter((v) => gewaehlt().includes(v.id) || v.id === vorschlag()?.id));
  const umschalten = (id: string) => {
    const neu = gewaehlt().includes(id) ? gewaehlt().filter((x) => x !== id) : [...gewaehlt(), id];
    d.schreiben('antrag', modell('bauantrag').felder.find((f) => f.name === 'vordrucke')!, neu.join(','));
  };
  const hochladen = () => dateiWaehlen('.pdf', async (f) => {
    try { const r = await ruf<{ felder: number }>('/api/vordruck', { name: f.name, inhalt: await base64(f), land: land() }); hinweis(`Vordruck hochgeladen – ${r.felder} Formularfelder.`); }
    catch (e) { fehlerMelden(e); }
  });
  // Seite der Vordrucke für das Land des Antrags (Verwaltung → Apps → Bauantrag, je Bundesland) – leer: dieses Land nicht aus dem Netz
  const quelle = () => { const e = sicht.bauantrag_einstellung?.[BAUANTRAG_EINSTELLUNG_ID]?.werte; return vordruckQuellen(e?.vordrucke_quellen, e?.vordrucke_quelle).get(land()) ?? ''; };
  const abgleichen = () => void ruf<{ neu: string[]; geaendert: string[]; entfallen: string[]; fehler: string }>('/api/vordruck/abgleichen', {}).then((r) =>
    hinweis(r.fehler || [r.neu.length ? `${r.neu.length} neu` : '', r.geaendert.length ? `${r.geaendert.length} mit neuer Fassung` : '', r.entfallen.length ? `${r.entfallen.length} nicht mehr veröffentlicht` : ''].filter(Boolean).join(' · ') || 'Die Vordrucke sind aktuell.', r.fehler ? { art: 'fehler' } : {}),
  fehlerMelden);
  p.setKnoepfe(darf('vordruck', 'schreiben') ? [{ titel: 'Vordruck hochladen …', zeichen: 'datei_hoch', gruppe: 'Vordrucke', tun: hochladen },
    ...(quelle() ? [{ titel: 'Aus dem Netz holen', zeichen: 'aktualisieren', gruppe: 'Vordrucke', tun: abgleichen }] : [])] : []);
  return (
    <Kartenrahmen maxBreite={900} untereinander label="Amtliche Vordrucke für diesen Antrag" titel="Amtliche Vordrucke für diesen Antrag" klasse="ba-vordrucke" unterKopf={<p class="karte-untertitel still-text klein-text">{desLandes().length ? `${gewaehlt().length} gewählt · Vorschlag nach Verfahren und Vorhaben` : ''}</p>}>
      <Show when={land() && !desLandes().some((v) => /statist|erhebungsbogen/i.test(txt(v.werte.titel)))}>
        {/* wie bisher: den leeren Statistikbogen erzeugen die Statistischen Ämter je Land – einmal herunterladen und hier hochladen */}
        <div class="ba-hinweis"><b>Statistischer Erhebungsbogen</b> – für {land()} liegt er noch nicht vor. Auf der Seite der Statistischen Ämter das Land wählen,
          „Leeren Erhebungsbogen für Baugenehmigung ausdrucken (PDF)“ → Ausführen, das PDF speichern und hier mit „Vordruck hochladen …“ hochladen – einmal fürs Büro.
          {' '}<a href={STATISTIK_ONLINE} target="_blank" rel="noopener">Statistische Ämter öffnen ↗</a></div>
      </Show>
      <Show when={land()} fallback={<p class="still-text">Erst oben das Bundesland wählen.</p>}>
        <Show when={desLandes().length} fallback={<p class="still-text">Für {land()} liegen noch keine Vordrucke vor. {darf('vordruck', 'schreiben') ? '„Vordruck hochladen …“ oben – einmal fürs Büro, danach in jedem Antrag.' : 'Das Büro lädt sie einmal hoch.'}</p>}>
          <ul class="ba-liste">
            <For each={zeigen()}>{(v) => {
              const an = () => gewaehlt().includes(v.id);
              const f = createMemo(() => ausfuellen(felderVon(v), W(), angaben(), v.id));
              return (
                <li class="ba-vorlage" classList={{ gewaehlt: an() }}>
                  <div class="ba-vorlage-kopf">
                    <button type="button" role="switch" aria-checked={an()} class="schalter" classList={{ aktiv: an() }} disabled={!darf('bauantrag', 'schreiben')} aria-label={`${txt(v.werte.titel)} im Antrag`} onClick={() => umschalten(v.id)}><span /></button>
                    <b>{vordruckTitel(v)}</b>
                    <small class="still-text">{v.id === vorschlag()?.id ? 'passt zum Verfahren · ' : ''}{felderVon(v).length} Felder, {f().zugeordnet} aus dem Antrag{v.werte.fassung ? ` · Fassung ${kurz(txt(v.werte.fassung))}` : ''}</small>
                    <Show when={darf('vordruck', 'schreiben')}><button type="button" class="knopf klein" title="Werte auf den Vordruck setzen – für Vordrucke ohne Formularfelder" onClick={() => setPlatzieren(v)}>Platzieren …{platzierungenVon(v).length ? ` (${platzierungenVon(v).length})` : ''}</button></Show>
                    <button type="button" class="knopf klein" onClick={() => void vordruckAnsehen(v, W(), angaben(), stempelVon(v))}>Ausgefüllt ansehen</button>
                  </div>
                </li>
              );
            }}</For>
          </ul>
          <Show when={alle() || zeigen().length < desLandes().length}>
            <div><button type="button" class="knopf klein" onClick={() => setAlle(!alle())}>{alle() ? 'nur gewählte und vorgeschlagene zeigen' : `alle ${desLandes().length} Vordrucke zeigen`}</button></div>
          </Show>
        </Show>
      </Show>
      {/* woher „Aus dem Netz holen“ (und der tägliche Abgleich) die Vordrucke dieses Landes liest – einstellbar fürs Büro je Bundesland */}
      <p class="still-text klein-text"><Show when={quelle()} fallback={`Für ${land()} ist keine Seite für Vordrucke aus dem Netz eingetragen`}>Vordrucke aus dem Netz von <a href={quelle()} target="_blank" rel="noopener">{quelle()} ↗</a></Show>
        <Show when={darf('bauantrag_einstellung', 'schreiben')}> · <a href="#" onClick={(e) => { e.preventDefault(); appOeffnen('verwaltung', 'app_bauantrag'); }}>{quelle() ? 'ändern' : 'eintragen'} unter Verwaltung → Apps → Bauantrag</a></Show></p>
      <Show when={platzieren()}>{(v) => <Platzieren vordruck={v()} onZu={() => setPlatzieren(null)} />}</Show>
    </Kartenrahmen>
  );
}

/** Einen Vordruck ausgefüllt in einem neuen Fenster zeigen. */
async function vordruckAnsehen(v: Zeile, W: Antragswerte, angaben: Record<string, string>, stempel: ReturnType<ReturnType<typeof vordruckWahl>['stempelVon']>) {
  await PDF_OEFFNEN(`/api/vordruck/${v.id}/ausfuellen`, { werte: ausfuellen(felderVon(v), W, angaben, v.id).werte, stempel }, 'Der Vordruck lässt sich nicht ausfüllen');
}

/** Schritt 5 wie bisher „Angaben der Vordrucke“: eine Liste für alle gewählten Vordrucke – jedes Feld einmal. Was die Behörde ausfüllt
 *  oder was unterschrieben wird, steht unten und zählt nicht. Eine Angabe gilt in jedem Vordruck mit derselben Beschriftung, auch im nächsten Antrag. */
function VordruckAngaben(p: Mitte): JSX.Element {
  const d = antragDaten(p), { desLandes, gewaehlt, W, angaben } = vordruckWahl(p, d);
  const [nurOffen, setNurOffen] = createSignal(false);
  const gewaehlte = () => desLandes().filter((v) => gewaehlt().includes(v.id));
  // jedes Feld einmal, mit den Vordrucken, in denen es steht
  const zeilen = createMemo(() => {
    const je = new Map<string, { schluessel: string; titel: string; typ: string; wert: string; amt: boolean; in: string[] }>();
    for (const v of gewaehlte()) for (const x of angabenVon(v, W(), angaben())) {
      const z = je.get(x.schluessel); const nr = txt(v.werte.nr) || txt(v.werte.titel);
      if (z) { if (!z.in.includes(nr)) z.in.push(nr); } else je.set(x.schluessel, { schluessel: x.schluessel, titel: x.titel, typ: x.feld.typ, wert: x.wert, amt: x.amt, in: [nr] });
    }
    return [...je.values()];
  });
  const offen = (z: { wert: string; typ: string }) => !z.wert && z.typ !== 'kreuz';
  // die Reihenfolge bleibt beim Eintragen stehen (wie bisher – nichts springt): einmal je Wahl festgehalten
  const [folge, setFolge] = createSignal<{ k: string; ord: string[] } | null>(null);
  const sicht_ = () => {
    const Z = zeilen().filter((z) => !z.amt), k = `${gewaehlt().join(',')}|${nurOffen()}`;
    if (folge()?.k !== k) { const o = Z.filter(offen); queueMicrotask(() => setFolge({ k, ord: (nurOffen() ? o : [...o, ...Z.filter((z) => !offen(z))]).map((z) => z.schluessel) })); }
    const ord = folge()?.k === k ? folge()!.ord : Z.map((z) => z.schluessel);
    const pos = new Map(ord.map((x, i) => [x, i]));
    return [...Z.filter((z) => pos.has(z.schluessel)).sort((a, b) => pos.get(a.schluessel)! - pos.get(b.schluessel)!), ...Z.filter((z) => !pos.has(z.schluessel) && (!nurOffen() || offen(z)))];
  };
  const angabeSetzen = (schluessel: string, wert: string) => {
    const z = lebende('vordruck_angabe').find((x) => x.werte.projekt === projektId() && x.werte.schluessel === schluessel);
    if (z) ausfuehren({ objekt: 'vordruck_angabe', art: 'aendern', objektId: z.id, werte: { wert } }, 'Angabe im Vordruck');
    else ausfuehren({ objekt: 'vordruck_angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projektId(), schluessel, wert } }, 'Angabe im Vordruck');
  };
  const eingereicht = () => !!d.a() && txt(d.wirksam('antrag', 'stand')) !== 'entwurf';
  const gesperrt = () => !darf('vordruck_angabe', 'schreiben') || eingereicht();
  const kreuzFeld = (titel: string): Feld => ({ name: 'wert', titel, art: 'auswahl', optionen: [{ wert: '', titel: '–' }, { wert: 'ja', titel: 'angekreuzt' }, { wert: 'nein', titel: 'nicht angekreuzt' }] });
  const wertFeld = (z: { titel: string; typ: string }) => (z.typ === 'kreuz' ? kreuzFeld(z.titel) : { name: 'wert', titel: z.titel, art: 'text' as const });
  const amt = () => zeilen().filter((z) => z.amt);
  // wie bisher: „Offene nacheinander ausfüllen“ und Enter springen zum nächsten leeren Feld (nach dem aktuellen, sonst zum ersten)
  let tabelleAng!: HTMLTableElement;
  const naechstesOffenes = (von: Element | null) => {
    const L = [...tabelleAng.querySelectorAll<HTMLInputElement>('input[type="text"]:not([disabled]):not([readonly])')].filter((x) => !x.value.trim() && x !== von);
    const x = (von ? L.find((y) => von.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) : undefined) ?? L[0];
    if (x) { x.focus(); x.scrollIntoView({ block: 'center' }); } else hinweis('Keine offenen Felder mehr.');
  };
  const zeile = (z: ReturnType<typeof zeilen>[number]) => (
    <tr classList={{ 'ang-offen': offen(z) }}><td>{z.titel}</td>
      <td class="ang-wert"><FeldEingabe feld={wertFeld(z)} ohneBeschriftung wert={z.wert || null} gesperrt={gesperrt()} onWert={(w) => angabeSetzen(z.schluessel, txt(w))} /></td>
      <td class="ang-in still-text">{z.in.join(' · ')}</td></tr>);
  return (
    <div class="blatt frei ba-schritt">
      <TeileLeiste {...p} schritt="vordrucke" />
      <Kartenrahmen maxBreite={900} untereinander label="Angaben der Vordrucke" titel="Angaben der Vordrucke" klasse="ba-ang" unterKopf={<p class="karte-untertitel still-text klein-text">jedes Feld aller gewählten Vordrucke – einmal eintragen genügt</p>}>
        <Show when={gewaehlte().length} fallback={<p class="still-text">Noch kein Vordruck gewählt – in Schritt 1 „Verfahren &amp; Formulare“ anhaken. Vordrucke ohne Formularfelder (z. B. der Erhebungsbogen als leeres PDF): dort „Platzieren …“.</p>}>
          <div class="ang-kopf">
            <b>{gewaehlte().length} Vordruck{gewaehlte().length === 1 ? '' : 'e'}</b>
            <span class="ba-chip">{zeilen().filter((z) => !z.amt).length} Felder</span>
            <span class="ba-chip ok">{zeilen().filter((z) => !z.amt && !offen(z)).length} gefüllt</span>
            {zeilen().filter((z) => !z.amt && offen(z)).length ? <span class="ba-chip of">{zeilen().filter((z) => !z.amt && offen(z)).length} offen</span> : <span class="ba-chip ok">nichts offen</span>}
            <span class="luecke" />
            <button type="button" class="knopf klein" aria-pressed={nurOffen()} onClick={() => setNurOffen(!nurOffen())}>{nurOffen() ? 'Alle zeigen' : 'Nur offene zeigen'}</button>
            <Show when={!gesperrt() && zeilen().some((z) => !z.amt && offen(z))}><button type="button" class="knopf klein haupt" onClick={() => naechstesOffenes(null)}>Offene nacheinander ausfüllen</button></Show>
          </div>
          <table ref={(el) => { tabelleAng = el; spaltenZiehbar('bauantrag.angaben')(el); }} class="ang-tabelle"
            onKeyDown={(e) => { const t = e.target as HTMLInputElement; if (e.key !== 'Enter' || t.nodeName !== 'INPUT' || e.defaultPrevented) return; e.preventDefault(); t.blur(); queueMicrotask(() => naechstesOffenes(t)); }}><thead><tr><th>Angabe</th><th>Wert</th><th>steht in</th></tr></thead>
            <tbody><For each={sicht_()} fallback={<tr><td colspan="3" class="still-text">Nichts offen.</td></tr>}>{zeile}</For></tbody></table>
          <Show when={amt().length}>
            <details class="ang-amt"><summary>Füllt die Behörde oder wird unterschrieben ({amt().length})</summary>
              <table class="ang-tabelle"><tbody><For each={amt()}>{zeile}</For></tbody></table></details>
          </Show>
          <p class="still-text klein-text">Was zu einem Antragsfeld gehört, steht in den Schritten 1–4 und wird dort gespeichert. Alle übrigen Angaben stehen am Projekt: Sie gelten in jedem Vordruck, in dem sie vorkommen, und im nächsten Antrag. Enter springt zum nächsten offenen Feld.</p>
        </Show>
      </Kartenrahmen>
      <SchrittWeiter schritt="vordrucke" />
    </div>
  );
}

/** Eigene Unterlagen eines Antrags (wie bisher): Dokumente am Antrag – im Projektordner abgelegt; ins Paket kommen die PDF. */
const eigeneUnterlagen = (antrag: string | undefined): (Datei & { dok: string })[] => (antrag ? lebende('dokument').filter((x) => x.werte.bezug_objekt === 'bauantrag' && x.werte.bezug === antrag)
  .map((x) => ({ pfad: x.werte.ort === 'ablage' ? String(x.werte.pfad ?? '') : '', name: String(x.werte.name ?? ''), dok: x.id })) : []);

/** Schritt 1 wie bisher „Eigene Unterlagen“: PDF, Scan oder Foto – z. B. Formular der Stadt, Nachbarzustimmung, Vordruck eines anderen Landes. */
function EigeneUnterlagen(p: Mitte): JSX.Element {
  const d = antragDaten(p);
  const liste = () => eigeneUnterlagen(d.a()?.id);
  const darf_ = () => !!d.a() && darf('dokument', 'schreiben') && txt(d.wirksam('antrag', 'stand')) === 'entwurf';
  const ablegen = (f: File[]) => { const a = d.a(); if (a && f.length) dokumenteAblegen(f, { zu: { objekt: 'bauantrag', id: a.id, titel: 'Eigene Unterlage zum Bauantrag', art: 'bauantrag_unterlage' } }); };
  let wahl!: HTMLInputElement;
  return (
    <div class="ba-ablegen" onDragOver={(e) => { if (darf_() && dateienVomRechner(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={(e) => { const f = [...(e.dataTransfer?.files ?? [])]; if (!f.length || !darf_()) return; e.preventDefault(); e.stopPropagation(); ablegen(f); }}>
      <Kartenrahmen maxBreite={900} untereinander label="Eigene Unterlagen" titel="Eigene Unterlagen" unterKopf={<p class="karte-untertitel still-text klein-text">PDF, Scan oder Foto – z. B. Formular der Stadt, Nachbarzustimmung, Vordruck eines anderen Landes</p>}>
      <Show when={liste().length}>
        <div class="ba-dateien"><For each={liste()}>{(x) => { const name = x.name || x.pfad.split('/').pop() || 'Unterlage'; return <span class="ba-datei">
          <a href={dateiLink(x)} onClick={(e) => { e.preventDefault(); if (/\.pdf$/i.test(name)) { setRechtsEinzeln({ titel: name, laden: async () => holeBlob(await fetch(dateiLink(x)), 'Die Datei lässt sich nicht laden') }); setRechtsReiter('PDF'); p.detailsZeigen?.(); } else dateiZeigen([{ name, url: dateiLink(x), laden: dateiLink(x) }], name); }}>{name}</a>
          <Show when={darf_()}><button type="button" class="ba-loesen" title="Aus dem Antrag nehmen (die Datei bleibt im Projektordner)" aria-label={`${name} herausnehmen`} onClick={() => ausfuehren({ objekt: 'dokument', art: 'loeschen', objektId: x.dok }, `„${name}“ nicht mehr im Antrag`)}>✕</button></Show></span>; }}</For></div>
      </Show>
      <Show when={darf_()} fallback={<Show when={!d.a()}><p class="still-text klein-text">Erst Angaben eintragen – dann entsteht der Antrag.</p></Show>}>
        <div class="ba-dazu"><button type="button" class="knopf klein still" title="Dateien vom Rechner (oder hierher ziehen) – sie werden im Projektordner abgelegt" onClick={() => wahl.click()}>📎 Dateien hierher ziehen oder auswählen …</button>
          <input ref={wahl} type="file" multiple hidden accept="application/pdf,.pdf,image/*,.heic,.heif,.tif,.tiff" onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; ablegen(f); }} /></div>
      </Show>
    </Kartenrahmen></div>
  );
}

/** Schritt 1 wie bisher: Verfahren, Name des Antrags, amtliche Vordrucke für diesen Antrag. */
function Verfahren(p: Mitte): JSX.Element {
  const v = () => (p.fest().version ? sicht.version?.[String(p.fest().version)] : undefined);
  return (
    <Angaben {...p} schritt="verfahren">
      <Kartenrahmen maxBreite={900} untereinander label="Bezeichnung" titel="Bezeichnung">
        <FeldEingabe feld={{ name: 'name', titel: 'Name des Antrags (nur hier in der Liste)', art: 'text' }} wert={v()?.werte.name ?? null} gesperrt={!v() || !darf('version', 'schreiben')}
          onWert={(w) => { const x = v(); if (x && txt(w).trim()) ausfuehren({ objekt: 'version', art: 'aendern', objektId: x.id, werte: { name: txt(w).trim() } }, 'Antrag umbenennen'); }} />
      </Kartenrahmen>
      <VordruckWahl {...p} />
      <EigeneUnterlagen {...p} />
    </Angaben>
  );
}

/** Ein PDF vom Server in einem neuen Fenster zeigen (Fenster gleich öffnen, sonst blockt der Browser es); x-fehlt meldet, was fehlte. */
const PDF_OEFFNEN = async (pfad: string, body: unknown, fehlerText: string) => {
  const fenster = window.open('', '_blank');
  try {
    const r = await fetch(pfad, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await antwortPruefen(r, fehlerText);
    const fehlt = decodeURIComponent(r.headers.get('x-fehlt') ?? '');
    if (fehlt) hinweis(`Nicht im Paket (kein PDF oder nicht lesbar): ${fehlt}`);
    const url = URL.createObjectURL(await r.blob());
    if (fenster) fenster.location.href = url; else window.open(url, '_blank');
  } catch (e) { fenster?.close(); fehlerMelden(e); }
};

/** Was ins Antragspaket kann: die gewählten Vordrucke, die eigenen Unterlagen und die PDF der vorliegenden Bauvorlagen (dieselbe Datei nur
 *  einmal, wie bisher 30.11.2026) – in der Reihenfolge des Antrags mit fünf Trennblättern (module/bauantrag/paket.ts). */
function paketTeile(v: ReturnType<typeof vordruckWahl>, antrag: () => Zeile | undefined) {
  const vordrucke = () => v.desLandes().filter((x) => v.gewaehlt().includes(x.id));
  const eigene = () => eigeneUnterlagen(antrag()?.id).filter((x) => /\.pdf$/i.test(x.name || x.pfad));
  const dateien = () => [...v.bv().filter((b) => b.stand === 'da').flatMap((b) => b.dateien.filter((x) => /\.pdf$/i.test(x.pfad)).map((x) => ({ b: { titel: b.titel }, pfad: x.pfad })))]
    .filter((x, i, alle) => alle.findIndex((y) => y.pfad === x.pfad) === i);
  const stuecke = createMemo<(Stueck & { unter: string; anfrage: () => Record<string, unknown> })[]>(() => [
    ...vordrucke().map((x) => ({ key: `v:${x.id}`, art: 'vordruck' as const, titel: `${x.werte.nr ? `Anlage ${txt(x.werte.nr)} – ` : ''}${txt(x.werte.titel)}`, unter: 'ausgefüllt',
      anfrage: () => ({ art: 'vordruck', id: x.id, werte: v.werteVon(x).werte, stempel: v.stempelVon(x) }) })),
    ...eigene().map((x) => ({ key: `e:${x.dok}`, art: 'eigene' as const, titel: x.name || x.pfad.split('/').pop()!, unter: 'Eigene Unterlage', anfrage: () => ({ art: 'dokument', id: x.dok }) })),
    ...dateien().map((x) => ({ key: `d:${x.pfad}`, art: 'datei' as const, titel: x.pfad.split('/').pop()!, gruppe: x.b.titel, unter: x.b.titel, anfrage: () => ({ art: 'datei', pfad: x.pfad }) })),
    // vom Bauportal gerechnete Bauvorlagen (Berechnungen) – nur, wenn keine eigene Datei dafür vorliegt
    ...v.bv().filter((b) => b.ausPortal && !b.dateien.length && b.stand === 'da').map((b) => { const x = AUSDRUCK_VORLAGEN[b.schluessel]!; return { key: `a:${b.schluessel}`, art: 'ausdruck' as const, titel: x.titel, gruppe: b.titel, unter: 'aus dem Bauportal', anfrage: () => ({ art: 'ausdruck', id: x.ausdruck }) }; }),
  ]);
  const trenn = () => trennListe(antrag()?.werte.trennblaetter);
  const reihe = createMemo(() => paketReihe(stuecke(), schluesselListe(antrag()?.werte.paket_reihe)));
  const aus = () => new Set(schluesselListe(antrag()?.werte.paket_aus));
  const titelVon = (k: string) => (istTrenner(k) ? trennTitel(trenn(), Number(k.slice(1))) : stuecke().find((x) => x.key === k)?.titel ?? '');
  /** Anfrage an /api/bauantrag/paket – an: was hinein soll; bh und ausf entscheidet der Aufrufer */
  const anfrage = (o: { bauherrschaft: boolean; hintereinander: boolean }) => {
    const a = antrag(), je = new Map(stuecke().map((x) => [x.key, x]));
    return { antrag: a?.id, deckblatt: !a?.werte.ohne_deckblatt, ...o,
      folge: paketFolge(reihe(), (k) => !aus().has(k)).map((f) => (f.trenner ? { art: 'trenner', nr: f.nr, titel: titelVon(f.key) } : { ...je.get(f.key)!.anfrage(), titel: titelVon(f.key) })) };
  };
  const anzahl = () => stuecke().filter((x) => !aus().has(x.key)).length;
  return { stuecke, reihe, aus, trenn, titelVon, anfrage, anzahl };
}

const [rechtsReiter, setRechtsReiter] = createSignal<string | null>('PDF');
/** Rechts statt des Pakets (wie bisher): ein angeklickter Vordruck oder Plan – „← Antragspaket“ kehrt zurück. */
const [rechtsEinzeln, setRechtsEinzeln] = createSignal<{ titel: string; laden: () => Promise<Blob> } | null>(null);
function EinzelVorschau(p: { titel: string; laden: () => Promise<Blob> }): JSX.Element {
  const [pdf] = createResource(() => p.laden, (l) => l());
  return (
    <div class="ba-vorschau">
      <div class="ba-vorschau-kopf"><span class="still-text klein-text">📄 {p.titel}</span><button type="button" class="knopf klein" onClick={() => setRechtsEinzeln(null)}>← Antragspaket</button></div>
      <Show when={!pdf.error} fallback={<p class="feld-fehler">{(pdf.error as Error)?.message}</p>}>
        <Show when={pdf()} fallback={<p class="still-text">Wird geladen …</p>}>{(b) => <PdfAnsicht inhalt={b()} titel={p.titel} />}</Show>
      </Show>
    </div>
  );
}
const holeBlob = async (r: Response, fehler: string) => (await antwortPruefen(r, fehler)).blob();

/** Links unter den Schritten wie bisher: die gewählten amtlichen Vordrucke (offene Angaben) und die Pläne & Anlagen (Stand) – ein Klick zeigt sie rechts. */
function AntragLinks(p: Mitte): JSX.Element {
  const app = useContext(AppUmgebung);
  const d = antragDaten(p), v = vordruckWahl(p, d);
  const vordrucke = () => v.desLandes().filter((x) => v.gewaehlt().includes(x.id));
  const offenIn = (x: Zeile) => angabenVon(x, v.W(), v.angaben()).filter((a) => !a.amt && !a.wert && a.feld.typ !== 'kreuz').length;
  const MARKE: Record<string, { text: string; offen?: boolean }> = { da: { text: '✓' }, offen: { text: 'fehlt', offen: true }, nachgereicht: { text: 'später' }, entfaellt: { text: '–' } };
  const plaene = () => v.bv().filter((b) => b.schluessel !== 'antrag' && b.schluessel !== 'statistik' && (b.pflicht || b.stand !== 'offen'));
  const abschnitte = (): SeitenAbschnitt[] => [
    { titel: 'Amtliche Vordrucke', schluessel: 'ba_vordrucke', eintraege: vordrucke().map((x) => { const n = offenIn(x); return { id: `v:${x.id}`, titel: vordruckTitel(x), zeichen: 'pdf', marke: n ? { text: `${n} offen`, offen: true } : { text: '✓' } }; }) },
    ...(eigeneUnterlagen(d.a()?.id).length ? [{ titel: 'Eigene Unterlagen', schluessel: 'ba_eigene', eintraege: eigeneUnterlagen(d.a()?.id).map((x) => ({ id: `e:${x.dok}`, titel: x.name || x.pfad.split('/').pop() || 'Unterlage', zeichen: 'pdf', marke: { text: /\.pdf$/i.test(x.name || x.pfad) ? 'PDF' : '' } })) }] : []),
    { titel: 'Pläne & Anlagen', schluessel: 'ba_plaene', eintraege: plaene().map((b) => ({ id: `b:${b.schluessel}`, titel: b.titel, zeichen: 'dateien', marke: MARKE[b.stand] ?? { text: '' } })) },
  ];
  const wahl = (id: string) => {
    if (id.startsWith('v:')) {
      const x = sicht.vordruck?.[id.slice(2)]; if (!x) return;
      setRechtsEinzeln({ titel: vordruckTitel(x), laden: async () => holeBlob(await fetch(`/api/vordruck/${x.id}/ausfuellen`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ werte: v.werteVon(x).werte, stempel: v.stempelVon(x) }) }), 'Der Vordruck lässt sich nicht ausfüllen') });
    } else if (id.startsWith('e:')) {
      const x = eigeneUnterlagen(d.a()?.id).find((y) => y.dok === id.slice(2)); if (!x) return;
      const name = x.name || x.pfad.split('/').pop() || 'Unterlage';
      if (!/\.pdf$/i.test(name)) { dateiZeigen([{ name, url: dateiLink(x), laden: dateiLink(x) }], name); return; }
      setRechtsEinzeln({ titel: name, laden: async () => holeBlob(await fetch(dateiLink(x)), 'Die Datei lässt sich nicht laden') });
    } else {
      const b = v.bv().find((y) => y.schluessel === id.slice(2)), f = b?.dateien.find((x) => /\.pdf$/i.test(x.pfad || x.name || ''));
      app?.onReiter('bauvorlagen');
      if (f) setRechtsEinzeln({ titel: f.name || f.pfad.split('/').pop()!, laden: async () => holeBlob(await fetch(dateiLink(f)), 'Die Datei lässt sich nicht laden') });
    }
    setRechtsReiter('PDF'); p.detailsZeigen?.();
  };
  return <Seitenliste name="Unterlagen des Antrags" abschnitte={abschnitte()} aktiv="" onWahl={wahl} klappbar />;
}

/** Was ein Feld im Vordruck aus dem Antrag bekommt und wo es zurückgeschrieben wird (wie bisher „gehört zum Antrag – ändert Maske und alle
 *  Vordrucke“). Zusammengesetzte Werte (PLZ Ort, Anschrift, Kammer + Nummer) ändert man in der Maske. */
const ZURUECK: Record<string, [Ziel, string]> = { bh_name: ['bauherr', 'name'], bh_strasse: ['bauherr', 'strasse'], bh_ort: ['bauherr', 'ort'], bh_tel: ['bauherr', 'telefon'], bh_mail: ['bauherr', 'email'],
  gs_ort: ['projekt', 'ort'], gemarkung: ['projekt', 'gemarkung'], flur: ['projekt', 'flur'], flurstueck: ['projekt', 'flurstueck'],
  bezeichnung: ['antrag', 'bezeichnung'], rohbau: ['antrag', 'rohbau'], herstellung: ['antrag', 'herstellung'] };

/** Rechts wie bisher (Reiter „Im PDF ausfüllen“): der gewählte Vordruck, darauf seine Felder zum Eintragen. Blau: gehört zum Antrag (ändert
 *  Maske und alle Vordrucke), gelb: nur eine Angabe der Vordrucke, rot umrandet: noch leer. Änderungen gelten sofort, mit Rückgängig. */
function ImPdf(p: Mitte): JSX.Element {
  const d = antragDaten(p), v = vordruckWahl(p, d);
  const gew = () => v.desLandes().filter((x) => v.gewaehlt().includes(x.id));
  const [wahl, setWahl] = createSignal<string | null>(null);
  const akt = () => gew().find((x) => x.id === wahl()) ?? gew()[0];
  const [blatt] = createResource(() => akt()?.id, async (id) => holeBlob(await fetch(`/api/vordruck/${id}`), 'Der Vordruck lässt sich nicht laden'));
  const [lagen] = createResource(() => akt()?.id, async (id) => ((await (await fetch(`/api/vordruck/${id}/felder`)).json()) as { felder?: Formularfeld[] }).felder ?? []);
  const F = () => (akt() ? felderVon(akt()!) : []);
  const aus = createMemo(() => (akt() ? ausfuellen(F(), v.W(), v.angaben(), akt()!.id) : { werte: {} as Record<string, string | boolean>, zugeordnet: 0, angaben: [] }));
  const Z = createMemo(() => zuordnung(F(), texte(v.W())));
  const K = createMemo(() => kreuze(F(), v.W()));
  const eingereicht = () => !!d.a() && txt(d.wirksam('antrag', 'stand')) !== 'entwurf';
  const angabeSetzen = (sch: string, wert: string, titel: string) => {
    const z = lebende('vordruck_angabe').find((x) => x.werte.projekt === projektId() && x.werte.schluessel === sch);
    if (z) ausfuehren({ objekt: 'vordruck_angabe', art: 'aendern', objektId: z.id, werte: { wert } }, `„${titel}“ im PDF geändert`);
    else ausfuehren({ objekt: 'vordruck_angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projektId(), schluessel: sch, wert } }, `„${titel}“ im PDF geändert`);
  };
  /** Text eingetragen: zum Antrag zurück (dort, wo er herkommt) oder als Angabe. */
  const textSetzen = (f: Formularfeld, text: string) => {
    const k = Z()[f.name], titel = f.tu || f.name;
    if (k) {
      const z = ZURUECK[k]; if (!z) { hinweis('Dieser Wert setzt sich aus mehreren Angaben zusammen – bitte in der Maske ändern.'); return; }
      const mf = modell(ZIEL_OBJEKT[z[0]]).felder.find((x) => x.name === z[1])!;
      const w = text.trim() === '' ? null : wertAusText(mf, text.trim());
      if (w === undefined) { hinweis(`„${text}“ passt nicht in ${mf.titel}.`, { art: 'fehler' }); return; }
      const fe = d.schreiben(z[0], mf, w); if (fe) hinweis(fe, { art: 'fehler' });
      return;
    }
    angabeSetzen(schluessel(f, akt()!.id), text, titel);
  };
  const vomAntrag = (f: Formularfeld) => !!Z()[f.name] || (f.typ === 'kreuz' && f.name in K());
  const auf = (nr: number) => <For each={(lagen() ?? []).flatMap((f) => (f.lagen ?? []).filter((l) => l.seite === nr).map((l) => ({ f, l })))}>{({ f, l }) => {
    const stil = { left: `${l.x * 100}%`, top: `${l.y * 100}%`, width: `${l.w * 100}%`, height: `${l.h * 100}%` };
    const wert = () => aus().werte[f.name];
    const art = () => (vomAntrag(f) ? 'antrag' : 'angabe');
    const zu = () => eingereicht() || (art() === 'antrag' && (f.typ === 'kreuz' || !ZURUECK[Z()[f.name] ?? ''])) || !darf(art() === 'antrag' ? 'bauantrag' : 'vordruck_angabe', 'schreiben');
    if (f.typ === 'kreuz') {
      const an = () => (f.radio || (f.lagen?.length ?? 0) > 1 ? wert() === l.an : wert() === true || wert() === l.an);
      return <button type="button" class={`ba-pdf-feld kreuz ${art()}`} classList={{ an: an() }} style={stil} title={f.tu || f.name} aria-label={f.tu || f.name} aria-pressed={an()} disabled={zu()}
        onClick={() => { const sch = schluessel(f, akt()!.id); angabeSetzen(sch, f.radio || (f.lagen?.length ?? 0) > 1 ? (an() ? '' : l.an) : (an() ? '' : 'ja'), f.tu || f.name); }} />;
    }
    const leer = () => !txt(wert() as Wert);
    const ein = { class: `ba-pdf-feld ${art()}`, style: stil, title: `${art() === 'antrag' ? '⇄ ' : ''}${f.tu || f.name}`, 'aria-label': f.tu || f.name, readOnly: zu(), autocomplete: 'off' };
    return f.mehrzeilig
      ? <textarea {...ein} classList={{ offen: leer() }} value={txt(wert() as Wert)} onChange={(e) => textSetzen(f, e.currentTarget.value)} />
      : <input {...ein} classList={{ offen: leer() }} value={txt(wert() as Wert)} onChange={(e) => textSetzen(f, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
  }}</For>;
  return (
    <div class="ba-vorschau ba-impdf">
      <Show when={gew().length} fallback={<p class="still-text">Noch kein Vordruck gewählt – in Schritt 1 anhaken.</p>}>
        <div class="ba-impdf-kopf">
          <Knopfreihe klein titel="Vordruck" optionen={gew().map((x) => ({ wert: x.id, titel: x.werte.nr ? `Anl. ${txt(x.werte.nr)}` : txt(x.werte.titel).slice(0, 22), hinweis: vordruckTitel(x) }))} wert={akt()?.id} onWert={setWahl} />
          <span class="ba-impdf-legende"><span><i class="l-antrag" />gehört zum Antrag – ändert Maske und alle Vordrucke</span><span><i class="l-angabe" />nur in den Vordrucken</span><span><i class="l-leer" />noch leer</span></span>
        </div>
        <Show when={(lagen() ?? []).length || lagen.loading} fallback={<p class="still-text klein-text">Dieser Vordruck hat keine Formularfelder – Werte mit „Platzieren …“ in Schritt 1 setzen.</p>}>
          <Show when={blatt()} fallback={<p class="still-text">Wird geladen …</p>}>{(b) => <PdfAnsicht inhalt={b()} titel={vordruckTitel(akt()!)} aufSeite={auf} />}</Show>
        </Show>
      </Show>
    </div>
  );
}

/** Rechts wie bisher (Reiter „PDF“): das Antragspaket als Vorschau – nach jeder Änderung neu (gesammelt, nach 1,2 s). */
function PaketVorschau(p: Mitte): JSX.Element {
  return <Show when={rechtsEinzeln()} keyed fallback={<PaketGanz {...p} />}>{(e) => <EinzelVorschau titel={e.titel} laden={e.laden} />}</Show>;
}
/** Die Vorschau des Antragspakets gibt es einmal in der App (nicht je eingebauter Ansicht): die rechte Seite wird beim Speichern neu
 *  aufgebaut – hinge die Anfrage an ihr, ginge jedes Mal eine neue los und die alten stauten sich (höchstens 6 Verbindungen je Server,
 *  dann wartet sogar das Speichern). So fragt nur eine geänderte Anfrage neu, gesammelt nach 1,2 s; eine neue bricht die laufende ab. */
const paketVorschau = createRoot(() => {
  const [ruhig, setRuhig] = createSignal('');
  let uhr = 0, gewuenscht = '', laufend: AbortController | null = null;
  const [pdf] = createResource(() => ruhig() || false, async (body) => {
    laufend?.abort(); laufend = new AbortController();
    const r = await fetch('/api/bauantrag/paket', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: laufend.signal });
    await antwortPruefen(r, 'Das Paket ließ sich nicht erstellen');
    return r.blob();
  });
  const wunsch = (a: string) => { if (a === gewuenscht) return; gewuenscht = a; clearTimeout(uhr); uhr = window.setTimeout(() => setRuhig(a), ruhig() ? 1200 : 0); };
  return { pdf, wunsch };
});
function PaketGanz(p: Mitte): JSX.Element {
  const d = antragDaten(p), v = vordruckWahl(p, d), t = paketTeile(v, d.a);
  createEffect(() => paketVorschau.wunsch(d.a() ? JSON.stringify(t.anfrage({ bauherrschaft: false, hintereinander: false })) : ''));
  const pdf = paketVorschau.pdf;
  return (
    <div class="ba-vorschau">
      <Show when={d.a()} fallback={<p class="still-text">Noch kein Antrag – erst Angaben eintragen.</p>}>
        <p class="still-text klein-text">Antragspaket · {t.anzahl()} Unterlage{t.anzahl() === 1 ? '' : 'n'} · was hinein soll und die Reihenfolge unter „Prüfen &amp; PDF“</p>
        <Show when={!pdf.error} fallback={<p class="feld-fehler">{(pdf.error as Error)?.message}</p>}>
          <Show when={pdf()} fallback={<p class="still-text">Vorschau wird erstellt …</p>}>{(b) => <PdfAnsicht inhalt={b()} titel="Antragspaket" />}</Show>
        </Show>
      </Show>
    </div>
  );
}

/** Antragspaket (wie bisher): was hinein soll und in welcher Reihenfolge – Anschreiben, Deckblatt mit Inhaltsverzeichnis, Vordrucke,
 *  eigene Unterlagen und Bauvorlagen-Dateien, geteilt durch fünf Trennblätter (Titel änderbar, ↺ Standard). Gemerkt am Antrag. */
function Paket(p: Mitte): JSX.Element {
  const d = antragDaten(p), v = vordruckWahl(p, d), t = paketTeile(v, d.a);
  const [bh, setBh] = createSignal(true), [ausf, setAusf] = createSignal(true);   // nur für dieses PDF (je Sitzung)
  const entwurf = () => txt(d.wirksam('antrag', 'stand')) === 'entwurf';
  // Ausfertigungen (wie bisher): 1–5 als Knöpfe oder freie Zahl bis 20 – die Zahl zählt alle Exemplare, eines davon für die Bauherrschaft
  const A = () => ausfertigungen(d.a()?.werte ?? {});
  const fest = () => !entwurf() || !darf('bauantrag', 'schreiben');
  const setze = (werte: Record<string, Wert>, was: string) => { const a = d.a(); if (a) ausfuehren({ objekt: 'bauantrag', art: 'aendern', objektId: a.id, werte }, was); };
  const zahl = (n: number) => { const z = Math.max(1, Math.min(20, Math.round(n))); if (z !== A().insgesamt) setze({ ausfertigungen: z }, `${z}-fache Ausfertigung`); };
  const erstellen = () => void PDF_OEFFNEN('/api/bauantrag/paket', t.anfrage({ bauherrschaft: A().bauherrschaft && bh(), hintereinander: ausf() }), 'Das Paket ließ sich nicht erstellen');
  const schalten = (k: string) => { const a = new Set(t.aus()); const weg = !a.has(k); if (weg) a.add(k); else a.delete(k); setze({ paket_aus: JSON.stringify([...a]) }, `${t.titelVon(k)} ${weg ? 'nicht ins Paket' : 'ins Paket'}`); };
  const trennSetzen = (nr: number, titel: string) => { const l = [...t.trenn()]; while (l.length < 5) l.push(''); l[nr - 1] = titel.trim() === TRENNBLAETTER[nr - 1] ? '' : titel.trim(); setze({ trennblaetter: JSON.stringify(l) }, titel.trim() ? `Trennblatt ${nr} umbenannt` : `Trennblatt ${nr}: Standardtitel`); };
  const haken = (titel: string, an: boolean, tun: () => void, unter?: string, gesperrt?: boolean) => (
    <label class="ba-paket-zeile"><input type="checkbox" checked={an} disabled={gesperrt} onChange={tun} /> <span>{titel}{unter ? <small class="still-text"> · {unter}</small> : null}</span></label>);
  const zeile = (k: string) => {
    if (!istTrenner(k)) { const x = t.stuecke().find((y) => y.key === k)!; return haken(x.titel, !t.aus().has(k), () => schalten(k), x.unter, fest()); }
    const nr = Number(k.slice(1)), eigen = () => !!(t.trenn()[nr - 1] ?? '').trim();
    return <div class="ba-trenner">
      <input type="checkbox" checked={!t.aus().has(k)} disabled={fest()} aria-label={`Trennblatt ${nr} ins Paket`} onChange={() => schalten(k)} />
      <span class="ba-trenner-nr">Trennblatt {nr}</span>
      <input class="ba-trenner-titel" classList={{ eigen: eigen() }} value={t.titelVon(k)} disabled={fest()} aria-label={`Titel Trennblatt ${nr}`} onChange={(e) => trennSetzen(nr, e.currentTarget.value)} />
      <Show when={eigen() && !fest()}><button type="button" class="knopf klein" title="Zurück zum Standardtitel" aria-label={`Trennblatt ${nr}: Standardtitel`} onClick={() => trennSetzen(nr, '')}>↺</button></Show>
    </div>;
  };
  return (
    <Kartenrahmen maxBreite={900} untereinander label="Antragspaket" titel="Antragspaket" klasse="ba-paket">
      <Show when={d.a()} fallback={<p class="still-text">Erst Angaben eintragen – dann entsteht der Antrag.</p>}>
        <div class="ba-ausf">
          <span>Ausfertigungen insgesamt</span>
          <Knopfreihe titel="Ausfertigungen insgesamt" optionen={['1', '2', '3', '4', '5'].map((n) => ({ wert: n, titel: n }))} wert={String(A().insgesamt)} gesperrt={fest()} onWert={(w) => zahl(Number(w))} />
          <label class="ba-ausf-frei">oder <input type="number" min="1" max="20" aria-label="Ausfertigungen, freie Zahl" placeholder="…" value={A().insgesamt > 5 ? A().insgesamt : ''} disabled={fest()}
            onChange={(e) => { if (e.currentTarget.value !== '') zahl(Number(e.currentTarget.value) || 1); }} /> (bis 20)</label>
          <small class="still-text">{A().bauherrschaft ? (A().insgesamt > 1 ? `davon ${A().behoerde} für die Bauaufsicht und 1 für die Bauherrschaft` : 'die eine Ausfertigung geht an die Bauaufsicht') : 'alle für die Bauaufsicht'}</small>
        </div>
        <label class="ba-paket-zeile"><input type="checkbox" checked={A().bauherrschaft} disabled={fest()} onChange={(e) => setze({ ohne_bh_anschreiben: !e.currentTarget.checked }, 'Anschreiben an die Bauherrschaft')} />
          <span>Anschreiben an die Bauherrschaft<small class="still-text"> · begleitet ihre Ausfertigung – eine der {A().insgesamt}</small></span></label>
        <Show when={A().bauherrschaft}>{haken('Anschreiben an die Bauherrschaft in dieses PDF', bh(), () => setBh(!bh()), 'einmal vorne')}</Show>
        {haken(`Anschreiben an die Bauaufsicht mit Anlagenliste (${A().behoerde}-fach)`, true, () => undefined, 'aus dem Druckwerk (Layout anpassbar)', true)}
        {haken('Deckblatt mit Inhaltsverzeichnis', !d.a()!.werte.ohne_deckblatt, () => setze({ ohne_deckblatt: !d.a()!.werte.ohne_deckblatt }, 'Deckblatt mit Inhaltsverzeichnis'), 'Abschnitte und Seitenzahlen aus der Reihenfolge unten', fest())}
        <h4 class="ba-paket-reihe">Reihenfolge mit Trennblättern <small class="still-text">· zum Umstellen ziehen; ein Trennblatt ohne Unterlage dahinter fällt weg</small></h4>
        <Reihenliste ids={t.reihe()} label="Reihenfolge im Antragspaket" klasse="ba-paket-liste" gesperrt={fest()} zeile={zeile}
          zeilenKlassen={(k) => ({ an: !t.aus().has(k), trenner: istTrenner(k) })} onReihe={(o) => setze({ paket_reihe: JSON.stringify(o) }, 'Reihenfolge im Antragspaket')} />
        <Show when={A().insgesamt > 1}>{haken(`${A().insgesamt} Ausfertigungen hintereinander`, ausf(), () => setAusf(!ausf()), `ein PDF zum Durchdrucken, jede mit dem Vermerk „Ausfertigung 1 von ${A().insgesamt}“`)}</Show>
        <div class="ba-paket-fuss">
          <button type="button" class="knopf haupt" onClick={erstellen}>Paket als PDF</button>
        </div>
        <Show when={signMeAn()}><PaketUnterschreiben antrag={d.a()!.id} anfrage={() => t.anfrage({ bauherrschaft: false, hintereinander: false })} /></Show>
      </Show>
    </Kartenrahmen>
  );
}

/** Elektronisch unterschreiben mit sign-me (Entscheidung 06.12.2026, über das Portal von sign-me): das Paket als PDF/A, dort qualifiziert
 *  unterschreiben, das unterschriebene PDF zurück – es liegt dann im Ordner der Baugenehmigung und hängt am Antrag (Baustein signieren). */
const unterschrieben = (antrag: string) => lebende('dokument').filter((x) => x.werte.bezug_objekt === 'bauantrag' && x.werte.bezug === antrag && x.werte.art === 'Bauantrag (elektronisch unterschrieben)')
  .sort((a, b) => String(b.werte.eingang ?? '').localeCompare(String(a.werte.eingang ?? '')));
function PaketUnterschreiben(p: { antrag: string; anfrage: () => Record<string, unknown> }): JSX.Element {
  const pdfa = async () => {
    const r = await fetch('/api/bauantrag/paket', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...p.anfrage(), pdfa: true }) });
    await antwortPruefen(r, 'Das PDF/A ließ sich nicht erstellen');
    return { blob: await r.blob(), name: `Bauantrag ${String(sicht.bauantrag?.[p.antrag]?.werte.name ?? '').trim() || 'Paket'} (PDF-A).pdf` };
  };
  return <Unterschreiben erklaerung="Für die digitale Einreichung: das Paket als PDF/A laden (eine Ausfertigung), bei sign-me qualifiziert unterschreiben und das unterschriebene PDF hier zurückgeben." pdfa={pdfa}
    zurueckgeben={async (f) => (await ruf<{ signaturen: Signatur[] }>('/api/bauantrag/unterschrieben', { antrag: p.antrag, ...(await alsAnfrage(f)) })).signaturen} dokumente={() => unterschrieben(p.antrag)} />;
}

/** Nach der Einreichung (08.12.2026): Nachforderungen der Behörde und Auflagen der Genehmigung – je Punkt Frist und „erledigt“;
 *  offene stehen in „Alles offen“ (Regel „Bauantrag: nachreichen, Nachforderungen, Auflagen“). Klick öffnet die Karte des Punkts. */
function VonDerBehoerde(p: Mitte): JSX.Element {
  const liste = () => lebende('antragspunkt').filter((x) => x.werte.version === p.fest().version)
    .sort((a, b) => Number(a.werte.erledigt === true) - Number(b.werte.erledigt === true) || txt(a.werte.frist || '9').localeCompare(txt(b.werte.frist || '9')));
  const m = modell('antragspunkt'), f = (n: string) => m.felder.find((x) => x.name === n)!;
  const leer = (): Record<string, Wert> => ({ art: 'nachforderung', text: '', datum: heuteIso(), frist: null });
  const [w, setW] = createSignal(leer());
  const dazu = () => { if (!txt(w().text).trim()) { hinweis('Bitte eintragen, was die Behörde verlangt.', { art: 'fehler' }); return; }
    ausfuehren({ objekt: 'antragspunkt', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, ...w(), erledigt: false } }, `${PUNKT_ARTEN.find((a) => a.wert === w().art)?.titel ?? 'Punkt'} festhalten`);
    setW({ ...leer(), art: w().art ?? 'nachforderung' }); };
  // KI-Schicht (20.12.2026): ein Schreiben der Behörde (PDF, Scan) lesen – die Punkte stehen als Vorschlag mit Haken, Festhalten legt die gewählten an und legt das Schreiben ab
  type Punkt = { art: string; text: string; frist: string; an: boolean };
  const [brief, setBrief] = createSignal<{ datei: File; art: string; datum: string; aktenzeichen: string; punkte: Punkt[]; ocr?: string } | null>(null), [liest, setLiest] = createSignal(false);
  const ARTEN: Record<string, string> = { nachforderung: 'Nachforderung', genehmigung: 'Baugenehmigung', vorbescheid: 'Vorbescheid', ablehnung: 'Ablehnung', sonstiges: 'Schreiben' };
  const schreibenLesen = () => dateiWaehlen(DOKUMENTE, async (f: File) => {
    setLiest(true);
    try {
      const g = await vorschlagAus(f); if (!g) return;
      const text = g.zeilen.map((z) => z.text).join('\n').slice(0, 20000);
      const j = await kiFragenJson<{ art?: string; datum?: string; aktenzeichen?: string; frist?: string; punkte?: { art?: string; text?: string; frist?: string }[] }>('bescheid_lesen', text, { projekt: p.fest().projekt ? String(p.fest().projekt) : undefined });
      if (!j) return;
      const iso = (d: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d ?? '')) ? String(d) : '');
      setBrief({ datei: f, art: ARTEN[String(j.art ?? '')] ? String(j.art) : 'sonstiges', datum: iso(j.datum) || heuteIso(), aktenzeichen: String(j.aktenzeichen ?? '').trim(),
        punkte: (j.punkte ?? []).filter((x) => String(x.text ?? '').trim()).map((x) => ({ art: x.art === 'auflage' ? 'auflage' : 'nachforderung', text: String(x.text).trim().slice(0, 200), frist: iso(x.frist) || iso(j.frist), an: true })),
        ...(g.ocr ? { ocr: ocrText(g) } : {}) });
    } finally { setLiest(false); }
  });
  const briefFesthalten = () => {
    const b = brief()!; const P = b.punkte.filter((x) => x.an);
    ausfuehrenMehrere(P.map((x) => ({ objekt: 'antragspunkt', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, art: x.art, text: x.text, datum: b.datum, frist: x.frist || null, erledigt: false, notiz: b.aktenzeichen ? `Az. ${b.aktenzeichen}` : '' } })),
      `${P.length} ${P.length === 1 ? 'Punkt' : 'Punkte'} aus dem Schreiben der Behörde (von der KI gelesen)`);
    const an = antragVon(p); if (an) dokumenteAblegen([b.datei], { zu: { objekt: 'bauantrag', id: an.id, titel: `${ARTEN[b.art]} vom ${kurz(b.datum)}`, art: 'bauantrag_unterlage' } });
    setBrief(null);
  };
  return (
    <Kartenrahmen maxBreite={900} untereinander label="Von der Behörde" titel="Nachforderungen & Auflagen" klasse="ba-behoerde">
      <p class="still-text klein-text">Was die Behörde nach der Einreichung verlangt (Nachforderung) oder mit der Genehmigung auferlegt (Auflage). Offene Punkte stehen mit ihrer Frist in „Alles offen“.</p>
      <Show when={darf('antragspunkt', 'schreiben') && kiAn(p.fest().projekt ? String(p.fest().projekt) : undefined)}>
        <div><button type="button" class="knopf klein" disabled={liest()} title="Nachforderung, Genehmigung mit Auflagen oder Bescheid als PDF oder Scan – die KI liest die Punkte mit Fristen heraus, du wählst, was festgehalten wird" onClick={schreibenLesen}>{liest() ? 'Die KI liest …' : '✨ Schreiben der Behörde lesen …'}</button></div>
      </Show>
      <Show when={brief()}>{(b) => (
        <Dialog titel={`${ARTEN[b().art]} vom ${kurz(b().datum)}${b().aktenzeichen ? ` · Az. ${b().aktenzeichen}` : ''}`} breit onAbbrechen={() => setBrief(null)}
          knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setBrief(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!b().punkte.some((x) => x.an)} onClick={briefFesthalten}>{b().punkte.filter((x) => x.an).length} Punkte festhalten</button></>}>
          <p class="still-text klein-text">Vorschlag der KI aus „{b().datei.name}“{b().ocr ? ` · ${b().ocr}` : ''} – bitte prüfen; angehakte Punkte werden festgehalten, das Schreiben kommt zum Bauantrag.</p>
          <Show when={!b().punkte.length}><p class="still-text">Die KI hat keine Forderungen oder Auflagen gefunden.</p></Show>
          <ul class="ba-verlauf"><For each={b().punkte}>{(x, i) => <li>
            <label><input type="checkbox" checked={x.an} onChange={(e) => setBrief({ ...b(), punkte: b().punkte.map((y, k) => (k === i() ? { ...y, an: e.currentTarget.checked } : y)) })} />{' '}
              <b>{PUNKT_ARTEN.find((a) => a.wert === x.art)?.titel}</b> {x.text}{x.frist ? ` · Frist ${kurz(x.frist)}` : ''}</label></li>}</For></ul>
        </Dialog>)}</Show>
      <Show when={darf('antragspunkt', 'schreiben')}>
        <div class="ba-nach">
          <For each={['art', 'text', 'datum', 'frist']}>{(n) => <FeldEingabe feld={{ ...f(n), kartenBreite: undefined }} wert={w()[n] ?? null} sofort onWert={(x) => setW({ ...w(), [n]: x })} />}</For>
        </div>
        <div><button type="button" class="knopf" onClick={dazu}>Festhalten</button></div>
      </Show>
      <Show when={liste().length}>
        <ul class="ba-verlauf"><For each={liste()}>{(x) => <li classList={{ 'still-text': x.werte.erledigt === true }}>
          <label title="Erledigt"><input type="checkbox" checked={x.werte.erledigt === true} disabled={!darf('antragspunkt', 'schreiben')}
            onChange={(e) => ausfuehren({ objekt: 'antragspunkt', art: 'aendern', objektId: x.id, werte: { erledigt: e.currentTarget.checked } }, e.currentTarget.checked ? 'Punkt erledigt' : 'Punkt wieder offen')} /></label>{' '}
          <button type="button" class="knopf-link" onClick={() => karteOeffnen({ objekt: 'antragspunkt', id: x.id, titel: PUNKT_ARTEN.find((a) => a.wert === x.werte.art)?.titel ?? 'Punkt' })}>
            <b>{PUNKT_ARTEN.find((a) => a.wert === x.werte.art)?.titel ?? ''}</b> {txt(x.werte.text)}</button>
          {x.werte.frist ? ` · Frist ${kurz(txt(x.werte.frist))}` : ''}{x.werte.datum ? ` · Schreiben vom ${kurz(txt(x.werte.datum))}` : ''}</li>}</For></ul>
      </Show>
    </Kartenrahmen>
  );
}

/** Einreichen (wie bisher): Weg, Datum, Aktenzeichen, Notiz – stellt den Antrag auf „eingereicht“; jede Einreichung steht im Verlauf. */
function Einreichen(p: Mitte): JSX.Element {
  const d = antragDaten(p);
  const liste = () => lebende('einreichung').filter((x) => x.werte.version === p.fest().version).sort((a, b) => txt(b.werte.datum).localeCompare(txt(a.werte.datum)));
  const m = modell('einreichung'), f = (n: string) => m.felder.find((x) => x.name === n)!;
  const [w, setW] = createSignal<Record<string, Wert>>({ weg: 'papier', datum: heuteIso(), aktenzeichen: '', notiz: '' });
  const bv = createMemo(bauvorlagenStand(p));
  const einreichen = () => {
    const a = d.a(); if (!a) return;
    // Stand festhalten: was der Antrag in diesem Moment sagt (auch Projekt, Adressen, Büro) – gilt, solange er eingereicht ist
    const festgehalten: Festgehalten = { felder: Object.fromEntries(ANTRAG_FELDER.map((x) => [`${x.ziel}.${x.feld}`, d.lebend(x.ziel, x.feld) ?? null])),
      werte: antragswerte(d, bv().filter((b) => b.stand === 'da').map((b) => b.schluessel)) };
    ausfuehrenMehrere([
      { objekt: 'einreichung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.fest().projekt ?? null, version: p.fest().version ?? null, ...w(), von: ich().id, stand_json: JSON.stringify(festgehalten) } },
      { objekt: 'bauantrag', art: 'aendern', objektId: a.id, werte: { stand: 'eingereicht', eingereicht_am: w().datum ?? null, ...(txt(w().aktenzeichen) ? { aktenzeichen: txt(w().aktenzeichen) } : {}) } },
    ], 'Antrag einreichen');
    setW({ ...w(), notiz: '' });
  };
  return (
    <Kartenrahmen maxBreite={900} untereinander label="Einreichen" titel="Einreichen" klasse="ba-einreichen">
      <Show when={d.a() && darf('einreichung', 'schreiben')}>
        <div class="ba-nach">
          <For each={['weg', 'datum', 'aktenzeichen', 'notiz']}>{(n) => <FeldEingabe feld={{ ...f(n), kartenBreite: undefined }} wert={w()[n] ?? null} sofort onWert={(x) => setW({ ...w(), [n]: x })} />}</For>
        </div>
        {/* digital über das Bauportal des Landes: dafür braucht es das elektronisch unterschriebene Paket (Antragspaket → sign-me) */}
        <Show when={w().weg === 'bauportal'}>
          <Show when={unterschrieben(d.a()!.id)[0]} fallback={<p class="warn-kasten klein-text">Digital einreichen: Noch kein elektronisch unterschriebenes Paket – {signMeAn() ? 'im Antragspaket unter „Elektronisch unterschreiben (sign-me)“' : 'sign-me lässt sich in Verwaltung → Büro einschalten'}.</p>}>{(x) => (
            <p class="still-text klein-text">Elektronisch unterschrieben: <a href={`/api/dokument/original/${x().id}`} target="_blank" rel="noopener">{String(x().werte.name ?? '')}</a> (zurück am {kurz(String(x().werte.eingang ?? ''))})</p>)}</Show>
        </Show>
        <div><button type="button" class="knopf haupt" disabled={!w().datum} onClick={einreichen}>Als eingereicht vermerken</button></div>
      </Show>
      <Show when={liste().length}>
        <ul class="ba-verlauf"><For each={liste()}>{(x) => <li><b>{kurz(txt(x.werte.datum))}</b> {WEGE.find((g) => g.wert === x.werte.weg)?.titel ?? ''}{x.werte.aktenzeichen ? ` · Az. ${txt(x.werte.aktenzeichen)}` : ''}{x.werte.notiz ? ` · ${txt(x.werte.notiz)}` : ''}{x.werte.von ? <small class="still-text"> · {txt(sicht.benutzer?.[txt(x.werte.von)]?.werte.name)}</small> : null}</li>}</For></ul>
      </Show>
    </Kartenrahmen>
  );
}

/** Schritt 7 wie bisher „Prüfen & Ausdruck“: was noch fehlt (mit Sprung dorthin), der Stand des Antrags, das Antragspaket und das Einreichen. */
function Pruefen(p: Mitte): JSX.Element {
  const app = useContext(AppUmgebung);
  const offen = createMemo(offenVon(p));
  const titel = (a: AntragFeld) => a.titel ?? modell(ZIEL_OBJEKT[a.ziel]).felder.find((f) => f.name === a.feld)?.titel ?? a.feld;
  const schritte = () => SCHRITTE.filter((s) => !['pruefen', 'bauvorlagen', 'vordrucke'].includes(s.id)).map((s) => ({ ...s, felder: offen().feld.filter((a) => a.schritt === s.id) })).filter((s) => s.felder.length);
  return (
    <Angaben {...p} schritt="pruefen" vorne={
      <Kartenrahmen maxBreite={900} untereinander label="Prüfen" titel="Prüfen" klasse="ba-pruefen">
        {/* wie bisher: je fehlender Angabe eine Zeile mit Sprung in ihren Schritt */}
        <Show when={offen().feld.length || offen().bauvorlagen.length} fallback={<p class="ba-ok">✓ Alle Pflichtangaben und Pflicht-Bauvorlagen sind da.</p>}>
          <ul class="ba-fehlt">
            <For each={schritte().flatMap((x) => x.felder.map((a) => ({ a, s: x })))}>{(x) => <li>● {titel(x.a)} fehlt – <a href="#" onClick={(e) => { e.preventDefault(); app?.onReiter(x.s.id); }}>{x.s.titel}</a></li>}</For>
            <For each={offen().bauvorlagen}>{(k) => <li>● Bauvorlage „{BAUVORLAGEN.find((b) => b.schluessel === k)?.titel}“ fehlt – <a href="#" onClick={(e) => { e.preventDefault(); app?.onReiter('bauvorlagen'); }}>Bauvorlagen</a></li>}</For>
          </ul>
        </Show>
      </Kartenrahmen>}>
      <Paket {...p} />
      <Einreichen {...p} />
      <VonDerBehoerde {...p} />
    </Angaben>
  );
}

/** Abfolge oben (Wunsch 04.12.2026): vier Schritte – Formulare wählen · Ausfüllen · Dokumente · Ausdruck –, rot mit Zahl, wo Pflichtangaben fehlen.
 *  Ein Klick öffnet den ersten Teil des Schritts; beim Ausfüllen stehen die Teile darunter in einer eigenen Leiste. */
function abfolge(p: Mitte, ansicht: string) {
  const offen = offenVon(p)();
  const zahl = (s: SchrittId) => (s === 'bauvorlagen' ? offen.bauvorlagen.length : s === 'pruefen' || s === 'vordrucke' ? 0 : offen.feld.filter((a) => a.schritt === s).length);
  const schritte = HAUPTSCHRITTE.map((h) => ({ id: h.schritte[0]!, titel: h.titel, offen: h.schritte.reduce((n, s) => n + zahl(s), 0) }));
  const erster = schritte.find((s) => s.offen)?.id ?? 'pruefen';
  return { schritte, stand: erster, hier: hauptschrittVon(ansicht.split('.').pop() ?? '')?.schritte[0] ?? ansicht };
}

/** Beim Ausfüllen (mehrere Teile): die Teile als Leiste über den Angaben – wo es offen ist, rot mit Zahl. */
/** Statistikbogen (Wunsch 03.12.2026: „online ausfüllen, begleitet“): Frage für Frage mit Ausfüllhinweis, Vorschlag aus Gebäudemodell und
 *  Kostenermittlung (grau, gilt bis zur eigenen Eingabe – wie die übrigen Angaben) und auf Wunsch einem KI-Vorschlag mit Begründung,
 *  der erst mit „Übernehmen“ gilt. Die Antworten sind Angaben im Vordruck (statistik:<nr>) – „Platzieren …“ auf dem leeren Bogen nutzt sie,
 *  die Übersicht dient zum Abschreiben ins Online-Formular der Statistischen Ämter (eine Schnittstelle bieten sie nicht). */
function Statistikbogen(p: Mitte): JSX.Element {
  const d = antragDaten(p);
  const eigen = createMemo(() => { const r: Antworten = {}; for (const x of lebende('vordruck_angabe')) {
    const m = /^statistik:(\d+)$/.exec(txt(x.werte.schluessel)); if (m && x.werte.projekt === projektId()) r[Number(m[1])] = txt(x.werte.wert); } return r; });
  // erst die eigenen Antworten, dann mit den Vorschlägen (Vorschläge hängen an Antworten wie „Neubau“ – zweimal gerechnet genügt)
  const vor = createMemo(() => { const q = { gebaeude: gebaeude(), kosten: d.kosten(), vollgeschosse: berechnet().vollgeschosse, herstellung: typeof d.wirksam('antrag', 'herstellung') === 'number' ? d.wirksam('antrag', 'herstellung') as number : null };
    const v1 = statVorschlaege(q, eigen()); const a1 = { ...Object.fromEntries(Object.entries(v1).map(([k, x]) => [k, x.wert])), ...eigen() };
    return statVorschlaege(q, a1); });
  const wirksam = createMemo((): Antworten => ({ ...Object.fromEntries(Object.entries(vor()).map(([k, x]) => [k, x.wert])), ...Object.fromEntries(Object.entries(eigen()).filter(([, w]) => w !== '')) }));
  const fragen = () => geltende(wirksam());
  const [nr, setNr] = createSignal<number | 'uebersicht'>(FRAGEN[0]!.nr);
  const frage = () => (nr() === 'uebersicht' ? undefined : fragen().find((f) => f.nr === nr()) ?? fragen()[0]);
  const eingereicht = () => !!d.a() && txt(d.wirksam('antrag', 'stand')) !== 'entwurf';
  const gesperrt = () => !darf('vordruck_angabe', 'schreiben') || eingereicht();
  const setzen = (n: number, wert: string) => {
    const s = ST_SCHLUESSEL(n), z = lebende('vordruck_angabe').find((x) => x.werte.projekt === projektId() && x.werte.schluessel === s);
    const t = `Statistikbogen Frage ${n}`;
    if (z) ausfuehren({ objekt: 'vordruck_angabe', art: 'aendern', objektId: z.id, werte: { wert } }, t);
    else ausfuehren({ objekt: 'vordruck_angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projektId(), schluessel: s, wert } }, t);
  };
  const beantwortet = (f: StatFrage) => !!String(wirksam()[f.nr] ?? '').trim();
  const bvSt = createMemo(bauvorlagenStand(p));
  const entfaellt = () => bvSt().find((b) => b.schluessel === 'statistik')?.stand === 'entfaellt';
  const abschnitte = (): SeitenAbschnitt[] => [...[...new Set(fragen().map((f) => f.abschnitt))].map((ab): SeitenAbschnitt => ({ titel: ab, eintraege: fragen().filter((f) => f.abschnitt === ab)
    .map((f) => ({ id: String(f.nr), titel: f.titel, kuerzel: String(f.nr), marke: beantwortet(f) ? { text: eigen()[f.nr] ? '✓' : 'Vorschlag' } : { text: 'offen', offen: true } })) })),
    { titel: 'Ergebnis', eintraege: [{ id: 'uebersicht', titel: 'Übersicht zum Abschreiben', zeichen: 'liste' }] }];
  const weiter = (schritt: number) => { const L = fragen(), i = L.findIndex((f) => f.nr === frage()?.nr), n = L[i + schritt]; setNr(n ? n.nr : schritt > 0 ? 'uebersicht' : L[0]!.nr); setKi(null); };
  // KI (Datenschutz zuerst: über den KI-Ausgang, anonymisiert; nur Angaben zum Gebäude, keine Namen) – ein Vorschlag, übernommen wird von Hand
  const [ki, setKi] = createSignal<{ nr: number; wert: string; begruendung: string } | 'laeuft' | null>(null);
  const beschreibung = () => { const g = gebaeude()[0] ?? {}; const t = (k: string) => { const f = modell('gebaeude').felder.find((x) => x.name === k); const w = g[k];
    if (w === null || w === undefined || w === '') return ''; const o = f?.optionen; const txtw = o ? String(w).split(',').map((x) => o.find((y) => y.wert === x)?.titel ?? x).join(', ') : String(w); return `${f?.titel ?? k}: ${txtw}`; };
    return [txt(d.wirksam('antrag', 'bezeichnung')) && `Vorhaben: ${txt(d.wirksam('antrag', 'bezeichnung'))}`, ...['nutzung', 'massnahme', 'einheiten', 'geschosszahl', 'wohnflaeche', 'bri', 'tragwerk', 'heizung', 'lueftung', 'dach_oben', 'keller'].map(t),
      ...fragen().filter((f) => beantwortet(f) && f.nr !== frage()?.nr).map((f) => `Frage ${f.nr} (${f.titel}): ${antwortText(f, wirksam()[f.nr])}`)].filter(Boolean).join('\n'); };
  const kiFragen = async (f: StatFrage) => {
    if (!kiAn(projektId() || undefined)) return;
    setKi('laeuft');
    const j = await kiFragenJson<{ wert?: unknown; begruendung?: unknown }>('statistik', kiFrage(f, beschreibung()), { projekt: projektId() || undefined });
    if (!j) { setKi(null); return; }
    setKi({ nr: f.nr, wert: String(j.wert ?? '').trim(), begruendung: String(j.begruendung ?? '').trim() });
  };
  const feldVon = (f: StatFrage): Feld => (f.art === 'wahl' ? { name: 'wert', titel: f.titel, art: 'auswahl', kacheln: true, optionen: f.optionen!.map(([k, t]) => ({ wert: k, titel: t, beschreibung: `Schlüssel ${k}` })) }
    : f.art === 'mehrfach' ? { name: 'wert', titel: f.titel, art: 'mehrfach', optionen: f.optionen!.map(([k, t]) => ({ wert: k, titel: t })) }
    : f.art === 'zahl' ? { name: 'wert', titel: f.einheit ? `${f.titel} (${f.einheit})` : f.titel, art: 'zahl' } : { name: 'wert', titel: f.titel, art: 'text' });
  const raeume = (f: StatFrage, wert: string, setze: (w: string) => void, titel?: string) => { const r = raeumeLesen(wert); return (
    <fieldset class="stb-raeume"><legend>{titel ?? 'Wohnungen mit … Räumen'}</legend>
      <For each={RAUMZAHLEN}>{(k) => <FeldEingabe feld={{ name: `r${k}`, titel: k === 7 ? '7 und mehr' : String(k), art: 'zahl', kartenBreite: 1 }} wert={r[k] ?? null} gesperrt={gesperrt()}
        onWert={(w) => setze(raeumeText({ ...r, [k]: typeof w === 'number' ? w : null }))} />}</For></fieldset>); };
  const eingabe = (f: StatFrage) => {
    const e = () => eigen()[f.nr] ?? '', v = () => vor()[f.nr];
    if (f.art === 'raeume') return raeume(f, e(), (w) => setzen(f.nr, w));
    if (f.art === 'altneu' || f.art === 'raeume_altneu') { const [a, n] = altNeuLesen(e()); const setz = (i: 0 | 1, w: string) => setzen(f.nr, i ? `${a}|${w}` : `${w}|${n}`);
      return f.art === 'altneu'
        ? <div class="stb-altneu"><For each={[0, 1] as const}>{(i) => <FeldEingabe feld={{ name: `w${i}`, titel: `${i ? 'nachher' : 'vorher'} (${f.einheit})`, art: 'zahl' }} wert={(i ? n : a) ? Number(i ? n : a) : null} gesperrt={gesperrt()} onWert={(w) => setz(i, w === null ? '' : String(w))} />}</For></div>
        : <div class="stb-altneu">{raeume(f, a, (w) => setz(0, w), 'vorher: Wohnungen mit … Räumen')}{raeume(f, n, (w) => setz(1, w), 'nachher: Wohnungen mit … Räumen')}</div>; }
    const wert = (): Wert => { const w = e() || v()?.wert || ''; return f.art === 'zahl' ? (w === '' ? null : Number(w)) : w || null; };
    return <FeldEingabe feld={feldVon(f)} ohneBeschriftung wert={wert()} herkunft={!e() && v() ? v()!.herkunft : undefined} gesperrt={gesperrt()} ohneKi
      onWert={(w) => setzen(f.nr, w === null || w === undefined ? '' : String(w))} />;
  };
  const kopieren = (t: string) => void navigator.clipboard?.writeText(t).then(() => hinweis('Kopiert.'), () => hinweis('Kopieren ging nicht.', { art: 'fehler' }));
  return (
    <div class="blatt frei ba-schritt">
      <TeileLeiste {...p} schritt="statistik" />
      <Kartenrahmen maxBreite={900} untereinander label="Statistikbogen" titel="Statistikbogen" klasse="ba-ang stb-bogen" unterKopf={<p class="karte-untertitel still-text klein-text">Erhebungsbogen zur Baugenehmigung (Hochbaustatistik) – Frage für Frage</p>}>
        <div class="ang-kopf">
          <span class="ba-chip">{fragen().length} Fragen</span>
          <span class="ba-chip ok">{fragen().filter(beantwortet).length} beantwortet</span>
          {fragen().some((f) => !beantwortet(f)) ? <span class="ba-chip of">{fragen().filter((f) => !beantwortet(f)).length} offen</span> : <span class="ba-chip ok">nichts offen</span>}
          <span class="luecke" />
          <a class="knopf klein still" href={STATISTIK_ONLINE} target="_blank" rel="noopener" title="Online-Formular der Statistischen Ämter (Land wählen) – die Übersicht hier zum Abschreiben daneben legen">Statistische Ämter öffnen ↗</a>
        </div>
        <Show when={entfaellt()}><p class="still-text">Der Erhebungsbogen ist bei den Bauvorlagen auf „entfällt“ gestellt – die Fragen bleiben trotzdem ausfüllbar.</p></Show>
        <div class="stb-raster">
          <Seitenliste name="Fragen des Statistikbogens" abschnitte={abschnitte()} aktiv={nr() === 'uebersicht' ? 'uebersicht' : String(frage()?.nr ?? '')} onWahl={(id) => { setNr(id === 'uebersicht' ? 'uebersicht' : Number(id)); setKi(null); }} />
          <Show when={frage()} keyed fallback={
            <div class="stb-frage">
              <h4>Übersicht zum Abschreiben</h4>
              <p class="still-text">Die Antworten in der Reihenfolge des Bogens – mit dem Schlüssel, den das Online-Formular und der Papierbogen verwenden. Auf den leeren Bogen setzt sie „Platzieren …“ unter „Angaben der Vordrucke“.</p>
              <table ref={spaltenZiehbar('bauantrag.statistik')} class="ang-tabelle stb-tabelle"><thead><tr><th>Nr.</th><th>Frage</th><th>Antwort</th><th /></tr></thead>
                <tbody><For each={fragen()}>{(f) => { const t = () => antwortText(f, wirksam()[f.nr]); return (
                  <tr classList={{ 'ang-offen': !t() }}><td>{f.nr}</td><td>{f.titel}</td><td>{t() || <span class="still-text">offen</span>}</td>
                    <td><Show when={t()}><button type="button" class="knopf klein still" title="Antwort kopieren" aria-label={`Antwort ${f.nr} kopieren`} onClick={() => kopieren(t())}>⧉</button></Show></td></tr>); }}</For></tbody></table>
            </div>}>{(f) => (
            <div class="stb-frage">
              <h4><span class="stb-nr">{f.nr}</span>{f.titel}</h4>
              <p class="stb-hinweis">{f.hinweis}</p>
              {eingabe(f)}
              <Show when={!eigen()[f.nr] && vor()[f.nr]}>{(v) => <p class="still-text klein-text">Grau: Vorschlag aus {v().herkunft} – gilt, bis du etwas anderes wählst.</p>}</Show>
              <Show when={kiAn(projektId() || undefined) && !gesperrt()}>
                <div class="stb-ki">
                  <Show when={ki()} fallback={<button type="button" class="knopf klein" onClick={() => void kiFragen(f)}>✨ KI fragen</button>}>{(k) => {
                    const x = k(); if (x === 'laeuft') return <span class="still-text">Die KI überlegt …</span>;
                    if (x.nr !== f.nr) return <button type="button" class="knopf klein" onClick={() => void kiFragen(f)}>✨ KI fragen</button>;
                    return <div class="stb-ki-antwort"><b>Vorschlag der KI: {x.wert ? antwortText(f, x.wert) : 'keine sichere Antwort'}</b><span>{x.begruendung}</span>
                      <div class="stb-knoepfe"><button type="button" class="knopf klein still" onClick={() => setKi(null)}>Verwerfen</button>
                        <Show when={x.wert}><button type="button" class="knopf klein haupt" onClick={() => { setzen(f.nr, x.wert); setKi(null); }}>Übernehmen</button></Show></div></div>; }}</Show>
                </div>
              </Show>
              <div class="stb-knoepfe stb-weiter"><button type="button" class="knopf" onClick={() => weiter(-1)} disabled={fragen()[0]?.nr === f.nr}>‹ Zurück</button>
                <button type="button" class="knopf haupt" onClick={() => weiter(1)}>Weiter ›</button></div>
            </div>)}</Show>
        </div>
      </Kartenrahmen>
      <SchrittWeiter schritt="statistik" />
    </div>
  );
}

/** Berechnungen zum Antrag (21.12.2026): BRI, Wohnflächen nach WoFlV, GRZ/GFZ mit Vollgeschossen, Stellplätze, Regenrückhaltung – aus dem
 *  Gebäudemodell (gültige Version) und den Projektdaten, auf dem Bildschirm wie im Ausdruck (Druckquelle „bauantrag.<id>“). */
function Berechnungen(p: Mitte): JSX.Element {
  const d = antragDaten(p);
  const daten = createMemo(() => modelldaten(holeAlle, projektId() || ''));
  const ergebnisse = createMemo(() => BERECHNUNGEN.map((b) => ({ ...b, e: b.rechnen(daten()) })));
  const [wahl, setWahl] = createSignal<string>(BERECHNUNGEN[0].id);
  const aktiv = () => ergebnisse().find((b) => b.id === wahl()) ?? ergebnisse()[0]!;
  const abschnitte = (): SeitenAbschnitt[] => [{ titel: 'Berechnungen', eintraege: ergebnisse().map((b) => ({ id: b.id, titel: b.titel, marke: b.e.hinweise.length ? { text: `${b.e.hinweise.length}`, offen: true } : { text: '✓' } })) }];
  const gm = () => daten().gebaeude.length;
  return (
    <div class="blatt frei ba-schritt">
      <TeileLeiste {...p} schritt="berechnungen" />
      <Kartenrahmen maxBreite={1000} untereinander label="Berechnungen" titel="Berechnungen zum Bauantrag" klasse="ba-ang stb-bogen" unterKopf={<p class="karte-untertitel still-text klein-text">Aus dem Gebäudemodell (Geschosse, Räume) und den Projektdaten (Grundstück) – gedruckt sind sie die Bauvorlage „Berechnungen“.</p>}>
        <div class="ang-kopf">
          <span class="ba-chip">{gm()} {gm() === 1 ? 'Gebäude' : 'Gebäude'} · {daten().geschosse.length} Geschosse · {daten().raeume.length} Räume</span>
          <span class="luecke" />
          <button type="button" class="knopf klein still" onClick={() => appOeffnen('gebaeudemodell', 'geschosse')}>Gebäudemodell …</button>
          <button type="button" class="knopf klein still" onClick={() => appOeffnen('projekte', 'projekte')}>Projektdaten …</button>
          <Show when={darf('bauantrag', 'schreiben') || antragVon(p)}><button type="button" class="knopf klein" disabled={!gm()} onClick={() => {
            // ohne Eintrag des Antrags: anlegen wie bei der ersten Angabe (ein Schritt), dann drucken
            let id = antragVon(p)?.id;
            if (!id) { const fest = p.fest(); id = neueKennung(); ausfuehren({ objekt: 'bauantrag', art: 'anlegen', objektId: id, werte: { projekt: fest.projekt ?? null, version: fest.version ?? null, ev_wahl: d.vs()['antrag.ev_wahl']?.wert ?? null } }, 'Antrag anlegen'); }
            druckOeffnen('bauantrag.berechnungen', id); }}>Drucken …</button></Show>
        </div>
        <Show when={!gm()}><p class="still-text">Kein Gebäudemodell im Projekt – die Berechnungen brauchen Geschosse (BGF, Höhe) und Räume (Fläche). Im Gebäudemodell anlegen oder den Grundriss einlesen.</p></Show>
        <div class="stb-raster">
          <Seitenliste name="Berechnungen" abschnitte={abschnitte()} aktiv={aktiv().id} onWahl={setWahl} />
          <div class="stb-frage">
            <h4>{aktiv().e.titel}</h4>
            <table class="ang-tabelle ba-rechnung"><thead><tr><For each={aktiv().e.spalten}>{(sp) => <th classList={{ rechts: !!sp.rechts }}>{sp.titel}</th>}</For></tr></thead>
              <tbody><For each={aktiv().e.zeilen}>{(z) => <tr classList={{ 'ba-summe': z.art === 'summe', 'ba-titel': z.art === 'titel', 'ba-hinweis': z.art === 'hinweis' }}>
                <For each={z.zellen}>{(t, i) => <td classList={{ rechts: !!aktiv().e.spalten[i()]?.rechts }} colSpan={z.art === 'hinweis' && i() === 0 ? z.zellen.length : undefined}>{z.art === 'hinweis' && i() > 0 ? '' : t}</td>}</For></tr>}</For></tbody></table>
            <Show when={aktiv().e.hinweise.length}><ul class="ba-hinweise"><For each={aktiv().e.hinweise}>{(h) => <li>{h}</li>}</For></ul></Show>
          </div>
        </div>
      </Kartenrahmen>
    </div>
  );
}

function TeileLeiste(p: Mitte & { schritt: SchrittId }): JSX.Element {
  const app = useContext(AppUmgebung), h = hauptschrittVon(p.schritt);
  const offen = offenVon(p);
  const zahl = (s: SchrittId) => (s === 'vordrucke' ? 0 : offen().feld.filter((a) => a.schritt === s).length);
  return <Show when={h && h.schritte.length > 1}>
    <div class="ba-teile"><Abfolgeleiste eingebettet schritte={h!.schritte.map((s) => ({ id: s, titel: SCHRITTE.find((x) => x.id === s)!.titel, offen: zahl(s) }))} aktiv={p.schritt} onWahl={(id) => app?.onReiter(id)} /></div>
  </Show>;
}

/** Menüleiste wie bisher: Neu → Antrag · Vordrucke → Vordrucke des Landes · rechts Ausgabe → Drucken (das Antragspaket in „Prüfen & Ausdruck“); kein Suchfeld. */
const bauantragKnoepfe = () => [
  ...(darf('version', 'schreiben') ? [{ titel: 'Antrag', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => neueVersionOeffnen() }] : []),
  { titel: 'Vordrucke des Landes', zeichen: 'kataloge', gruppe: 'Vordrucke', tun: () => appOeffnen('bauantrag', 'alle_vordrucke') },
  { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: () => appOeffnen('bauantrag', 'pruefen') },
];
export const BAUANTRAG_OBEN: Anpassung = { abfolge, breiteJeApp: true, ohneNeu: true, linksTitel: 'Antrag', menueMitte: () => <></>, knoepfe: bauantragKnoepfe,
  // rechts wie bisher: das Antragspaket als PDF (statt des Hinweises „Details“)
  links: (p) => <AntragLinks {...p} />,
  detailsReiter: (p) => ({ reiter: [{ titel: 'PDF', inhalt: () => <PaketVorschau {...p} /> }, { titel: 'Im PDF ausfüllen', inhalt: () => <ImPdf {...p} /> }], wahl: rechtsReiter, onWahl: setRechtsReiter, ohneHinweis: true }),
  detailsHinweis: 'Jede Angabe steht dort, wo sie hingehört: am Antrag, in den Projektdaten, in den Adressen, am Büro oder an deinem Konto – eine Änderung hier ändert sie dort. Ein grauer Wert ist ein Vorschlag (die Marke sagt, woher); er gilt, bis du etwas Eigenes einträgst.' };
export const BAUANTRAG_MITTE: Record<string, Anpassung> = {
  'bauantrag.verfahren': { mitte: (p) => <Verfahren {...p} /> },
  'bauantrag.beteiligte': { mitte: (p) => <Angaben {...p} schritt="beteiligte" /> },
  'bauantrag.grundstueck': { mitte: (p) => <Angaben {...p} schritt="grundstueck" /> },
  'bauantrag.vorhaben': { mitte: (p) => <Angaben {...p} schritt="vorhaben" /> },
  'bauantrag.berechnungen': { mitte: (p) => <Berechnungen {...p} /> },
  'bauantrag.vordrucke': { mitte: (p) => <VordruckAngaben {...p} /> },
  'bauantrag.statistik': { mitte: (p) => <Statistikbogen {...p} /> },
  'bauantrag.bauvorlagen': { mitte: (p) => <Bauvorlagen {...p} /> },
  'bauantrag.pruefen': { mitte: (p) => <Pruefen {...p} /> },
  'bauantrag.alle_vordrucke': { menueMitte: undefined, detailsReiter: undefined, links: undefined },   // dort wieder das Suchfeld (eine Liste)
};
