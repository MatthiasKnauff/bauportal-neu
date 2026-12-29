// App Baukosten (wie im bisherigen Bauportal „Kosten“): Übersicht · Bauteile · DIN 276 · Mittelabfluss. Kosten = Bauteile des
// Gebäudemodells × Preis der Positionen ihres Aufbaus (Rechnung: module/baukosten/rechnen.ts). Hier nur Preise und Mengen überschreiben
// (Kostenansatz), Zuschläge und Stufe (Kostenermittlung, angelegt beim ersten Eintragen). Mehrere Kostenermittlungen sind Versionen.
import { ohneNeubaukosten } from '../module/gebaeudewissen/neubau';
import { Zeichen } from './baukasten/zeichen';
import { Objektlegende, Objektzeichen } from './baukasten/objektzeichen';
import { For, Show, createMemo, createSignal, onMount } from 'solid-js';
import { holen, merken } from './unterbau/speicher';
import type { Vorlage, Zeile } from '../kern/befehl';
import { Eingabefehler, pruefeWerte, type Feld, type Wert, type Werte } from '../kern/modell';
import { heuteIso, datumText } from '../kern/datum';
import { netzpreisLesen, type Netzpreis } from '../kern/preisrecherche';
import { kannPreisSuchen, preisSuchen } from './preisrecherche';
import { STUFEN } from '../module/baukosten/beipackzettel';
import { ansaetzeAus, ZIEL_QUELLE, bereichVon, einstellungen, kostenzeilen, mittelabfluss, modellZeilen, postenAus, rechnen, standGeaendert, standLesen, type Basiszeile, type Einstellungen, type Ergebnis, type Kostenzeile } from '../module/baukosten/rechnen';
import { teileLesen } from '../module/gebaeudemodell/baukasten';
import { ausKostenliste, mitZuschlaegen, vergleichswerte } from '../module/baukosten/kennwerte';
import { indexHeute, indexZu } from '../module/kataloge/umrechnung';
import { bgfVon, rahmenVon } from './kostenrahmen';
import type { Projektgroesse } from '../module/gebaeudemodell/kosten';
import { modellOeffnungen, lvAbgleichen, modellBauteile, modellPosten, modellVersion, type LvQuelle } from './lvquelle';
import { Unterliste } from './baukasten/unterliste';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { positionenGeholt, positionenZu } from './positionen';
import { faktorVon, katalogPreis, reihe } from './umrechnung';
import { GLIEDERUNG_AB_WERK, MODELL, bauteileInsLv, gliederungLesen, gliederungText, modellCodes, type LvGliederung } from '../module/ava/modellplan';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { darf, modell, neueKennung, ruf } from './unterbau/api';
import { FeldEingabe } from './baukasten/feld';
import { feldAendern } from './baukasten/detailkarte';
import { spaltenZiehbar } from './baukasten/spalten';
import { neueVersionOeffnen } from './baukasten/versionen';
import { appOeffnen } from './sprung';
import { druckOeffnen } from './druck';
import { KostenPruefung } from './kostenpruefung';
import { GRADE, GRAD_QUELLE, gradVon, istBelegt, stufeImSatz, stufeNachGrad, urteilVon } from '../module/baukosten/grad';
import { freigeben } from './freigaben';
import { kostenTabelle } from '../module/baukosten/excel';
import { xlsxSchreiben } from '../kern/xlsx';
import { herunterladen } from './unterbau/herunterladen';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { geltendeVersion, projektId } from './projekt';
import { excelMetaLesen, type Befund } from '../module/baukosten/exceleinlesen';
import { Befunde, excelEinlesen, kgName } from './kostenexcel';
import { euro0, projektTitel, prozentText as pz } from '../kern/werttext';
import { Knopfreihe } from './baukasten/knopfreihe';
import { Haken } from './baukasten/haken';
import { Belegstufe } from './baukasten/belegstufe';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { moeglichLesen } from '../module/gebaeudewissen/generator';
import { mengeZeigen, mengenstufe } from './gebaeudeeingabe';
import { BausteinTeilzeichen, Teillegende, einheitZu, einheitenVon } from './gebaeudeteile';
import { jeGebaeude } from '../module/gebaeudewissen/gebaeudeteile';

/** Kostenstand für die Bauherr:in (Partnerportal): Kostengruppen 1. Ebene wie bisher, dazu Unvorhergesehenes, Baunebenkosten und die Summen. */
function kostenFreigeben(d: ReturnType<typeof datenVon>) {
  const c = d.ergebnis(), g = c.genau, m = d.grad(), stufe = STUFEN.find((t) => t.wert === d.e().stufe)?.titel ?? 'Kosten';
  const zeilen: [string, string][] = [['300 Bauwerk – Baukonstruktionen', euro0(c.kg300)], ['400 Bauwerk – Technische Anlagen', euro0(c.kg400)],
    ...(c.extra ? [['weitere Kostengruppen', euro0(c.extra)] as [string, string]] : []), ['Unvorhergesehenes', euro0(c.risiko)], ['700 Baunebenkosten', euro0(c.nk)],
    ['Summe netto', euro0(c.total)], ['Umsatzsteuer', euro0(c.mwst)], ['Summe brutto', euro0(c.brutto)]];
  const text = `${stufe}, Stand ${new Date().toLocaleDateString('de-DE')}.${m && !m.reicht ? ` Vorläufig: Für ${stufeImSatz(String(d.e().stufe)).fuer} reichen die Mengen noch nicht (${m.fehlt.join(', ')}).` : g ? ` Genauigkeit etwa −${pz(g.minus)} / +${pz(g.plus)}.` : ''}`;
  freigeben({ projekt: d.projekt(), inhalt: 'kosten', titel: `Kostenstand ${stufe}`, stand: () => ({ titel: `${stufe} – ${verweisname('projekt', d.projekt())}`, text, zeilen }) });
}

/** Alles, was die Ansichten einer Kostenermittlung brauchen – je Projekt und Version gerechnet (am Computer aus der Mitte, am Handy
 *  aus der gewählten, sonst gültigen Version). */
function daten(p: Mitte) {
  const d = datenVon(() => String(p.fest().projekt ?? ''), () => String(p.fest().version ?? ''));
  // Menüleiste wie bisher: Ausgabe → Drucken (Bericht; die Kostenermittlung wird dafür angelegt, wenn es sie noch nicht gibt)
  p.setKnoepfe([{ titel: 'Drucken', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: () => { if (!d.ke()) d.eintragen('stufe', d.e().stufe); const z = d.ke(); if (z) druckOeffnen('baukosten.bericht', z.id); } },
    { titel: 'Excel', zeichen: 'export', gruppe: 'Ausgabe', rechts: true, tun: () => excelAusgeben(d) },
    // wie bisher „Teilen → Bauherr:in“, hier wie im Bauzeitenplan „Freigeben“ (19.12.2026 wieder): ein fester Kostenstand (KG 1. Ebene und Summen) als persönlicher Link im Partnerportal
    ...(darf('freigabe', 'lesen') ? [{ titel: 'Freigeben', zeichen: 'senden', gruppe: 'Ausgabe', rechts: true, tun: () => kostenFreigeben(d) }] : [])]);
  return d;
}
export function datenVon(projekt: () => string, version: () => string) {
  const ke = () => lebende('kostenermittlung').find((k) => k.werte.version === version()) as Zeile | undefined;
  const e = createMemo(() => einstellungen(ke()?.werte));
  const ansaetze = createMemo(() => lebende('kostenansatz').filter((a) => a.werte.version === version()));
  // die Zeilen, wie das Gebäudemodell sie jetzt hat – und der festgehaltene Stand (wie bisher; ohne Stand gilt das Modell)
  const modellJetzt_ = createMemo((): { zeilen: Basiszeile[]; fertig: boolean } => {
    const b = modellPosten(projekt()), a = sicht.aufbau ?? {}, s = lebende('aufbau_schicht');
    const ids = new Set(b.map((x) => String(x.werte.aufbau ?? '')));
    const codes = [...Object.values(a).filter((x) => x && ids.has(x.id)).flatMap((x) => teileLesen(x!.werte.teile)), ...s.filter((x) => ids.has(String(x.werte.aufbau))).flatMap((x) => teileLesen(x.werte.teile))].map((t) => t[0]);
    return { zeilen: modellZeilen(b, a, s, sicht.kostengruppe ?? {}, positionenZu(codes), (w) => faktorVon(w, projekt()), (x) => mengenstufe(x as Zeile)), fertig: positionenGeholt(codes) };
  });
  const modellJetzt = () => modellJetzt_().zeilen;
  const stand = createMemo(() => standLesen(ke()?.werte.stand));
  // aus einer Excel-Liste eingelesen: die Zeilen sind ihre Beträge – kein Vergleich mit dem Gebäudemodell
  const excel = createMemo(() => excelMetaLesen(ke()?.werte.excel));
  // erst vergleichen, wenn die Preise der Positionen da sind (sonst sähe jedes Öffnen wie eine Änderung aus)
  const geaendert = () => { const st = stand(); return !!st && !excel() && modellJetzt_().fertig && standGeaendert(st, modellJetzt()); };
  const ergebnis = createMemo((): Ergebnis => {
    return rechnen(kostenzeilen(stand() ?? modellJetzt(), ansaetzeAus(ansaetze())), e());
  });
  /** Feld der Kostenermittlung eintragen – beim ersten Mal wird sie angelegt. */
  const eintragen = (name: string, w: Wert) => {
    const m = modell('kostenermittlung'), f = m.felder.find((x) => x.name === name)!, z = ke();
    if (z) return feldAendern(m, z, f, w);
    // beim Anlegen hält sie den Stand der Bauteile fest (wie bisher)
    ausfuehren({ objekt: 'kostenermittlung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: version(), stand: JSON.stringify(modellJetzt()), [name]: w } }, `${f.titel} eintragen`);
    return undefined;
  };
  /** „Aus dem Gebäudemodell übernehmen“ (wie bisher): neuer Stand; Ansätze von Hand bleiben, solange es das Bauteil gibt. */
  const uebernehmen = () => {
    const z = ke(); if (!z) return;
    const da = new Set(modellJetzt().map((x) => x.schluessel));
    ausfuehrenMehrere([{ objekt: 'kostenermittlung', art: 'aendern', objektId: z.id, werte: { stand: JSON.stringify(modellJetzt()) } },
      ...ansaetze().filter((x) => !da.has(String(x.werte.schluessel))).map((x) => ({ objekt: 'kostenansatz', art: 'loeschen' as const, objektId: x.id }))], 'Bauteile aus dem Gebäudemodell übernehmen');
  };
  /** Preis einer Kostenzeile von Hand; leer nimmt wieder den aus der Positionsdatenbank. */
  const preis = (z: Kostenzeile, w: Wert, herkunft?: string, netz?: Netzpreis) => {
    const quelle: Werte = netz ? { quelle: JSON.stringify(netz) } : {};
    const da = ansaetze().find((x) => x.werte.schluessel === z.schluessel), titel = `Preis „${z.name}“`;
    if (!da) { if (w != null) ausfuehren({ objekt: 'kostenansatz', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: version(), schluessel: z.schluessel, ep: w, ...quelle }, herkunft }, titel); return; }
    ausfuehren(w == null ? { objekt: 'kostenansatz', art: 'loeschen', objektId: da.id } : { objekt: 'kostenansatz', art: 'aendern', objektId: da.id, werte: { ep: w, ...quelle }, herkunft }, titel);
  };
  /** Woher ein Preis aus dem Internet kommt – nur, solange er noch gilt. */
  const netzpreis = (z: Kostenzeile): Netzpreis | null => { const n = z.kiEp ? netzpreisLesen(ansaetze().find((x) => x.werte.schluessel === z.schluessel)?.werte.quelle) : null; return n && n.ep === z.ep ? n : null; };
  /** Das Bauteil oder die Leistung des Gebäudemodells hinter einer Kostenzeile – keines: ein Betrag einer Excel-Liste oder eine Zeile aus der Übernahme. */
  const baustein = (z: Kostenzeile): { objekt: 'bauteil' | 'leistung'; zeile: Zeile } | null => { for (const objekt of ['bauteil', 'leistung'] as const) { const x = sicht[objekt]?.[z.schluessel]; if (x && !x.geloescht) return { objekt, zeile: x }; } return null; };
  /** Die Menge ist eine Angabe am Bauteil (Plan-Dokument, Punkt 4): Wer sie hier ändert, ändert sie im Gebäudemodell, mit seinem Beleg – und in der Zeile des
   *  festgehaltenen Stands. Was das Programm errechnet, folgt dem Modell. Eine Zeile ohne Baustein hat ihre Menge nur im Stand (leer: ein Betrag der
   *  Excel-Liste zählt einmal, sonst null). */
  const mengeAenderbar = (z: Kostenzeile) => !istGefuehrt(baustein(z)?.zeile.werte.kennung);
  const menge = (z: Kostenzeile, eingabe: Wert) => {
    const b = baustein(z), k = ke(), st = stand(), titel = `Menge „${z.name}“`;
    let w: number | null;
    try { w = pruefeWerte(modell('bauteil'), { menge: eingabe }, false).menge as number | null; } catch (e) { if (e instanceof Eingabefehler) return hinweis(e.felder.menge!, { art: 'fehler' }); throw e; }
    const neu = w ?? (b ? null : z.art === 'excel' ? 1 : 0);
    const imStand = k && st && neu != null ? [{ objekt: 'kostenermittlung', art: 'aendern' as const, objektId: k.id, werte: { stand: JSON.stringify(st.map((x) => (x.schluessel === z.schluessel ? { ...x, menge: neu, stufe: undefined } : x))) } }] : [];
    ausfuehrenMehrere([...(b ? [{ objekt: b.objekt, art: 'aendern' as const, objektId: b.zeile.id, werte: { menge: w } }] : []), ...imStand], titel);
  };
  /** Beträge der Excel-Liste ändern (wie bisher direkt in der Liste): Zeilen des Stands, ggf. die Hinweise; ein Ansatz entfernter Zeilen geht mit. */
  const excelAendern = (titel: string, zeilen: (z: Basiszeile[]) => Basiszeile[], meta?: (m: NonNullable<ReturnType<typeof excel>>) => NonNullable<ReturnType<typeof excel>>) => {
    const z = ke(), m = excel(), st = stand(); if (!z || !m || !st) return;
    const neu = zeilen(st), da = new Set(neu.map((x) => x.schluessel));
    ausfuehrenMehrere([{ objekt: 'kostenermittlung', art: 'aendern', objektId: z.id, werte: { stand: JSON.stringify(neu), ...(meta ? { excel: JSON.stringify(meta(m)) } : {}) } },
      ...ansaetze().filter((x) => !da.has(String(x.werte.schluessel))).map((x) => ({ objekt: 'kostenansatz', art: 'loeschen' as const, objektId: x.id }))], titel);
  };
  /** Vorschlag eines Befunds annehmen (441 → 444): die Beträge wandern, der Befund ist erledigt. */
  const vorschlag = (b: Befund) => excelAendern(`${b.kg} → ${b.nach}`, (zs) => zs.map((x) => (x.kg === b.kg ? { ...x, kg: b.nach! } : x)),
    (m) => ({ ...m, befunde: m.befunde.filter((x) => x.kg !== b.kg || x.art !== b.art) }));
  /** Fertigstellungsgrad der Mengen (module/baukosten/grad.ts): was das Gebäudemodell hergibt, und ob es für die Stufe reicht. Eine Excel-Liste hat keine Bauteile: null. */
  const grad = createMemo(() => { if (excel()) return null; const haus = lebendeMit('gebaeude', 'version', modellVersion(projekt())?.id);
    return gradVon(String(e().stufe), { bgf: haus.reduce((s, x) => s + bgfVon(x).m2, 0), nutzflaeche: haus.reduce((s, x) => s + (Number(x.werte.wohnflaeche) || 0), 0) }, ergebnis().zeilen, (z) => { const b = baustein(z); return istBelegt(b ? mengenstufe(b.zeile) : z.stufe); }); });
  return { projekt, version, ke, e, ergebnis, grad, eintragen, preis, netzpreis, baustein, mengeAenderbar, menge, uebernehmen, geaendert, excel, excelAendern, vorschlag, schreiben: () => darf('kostenermittlung', 'schreiben') };
}
type Daten = ReturnType<typeof daten>;
const feld = (name: string) => modell('kostenermittlung').felder.find((f) => f.name === name)!;
const MENGE: Feld = { name: 'menge', titel: 'Menge', art: 'zahl' };
const EXCEL_NAME: Feld = { name: 'name', titel: 'Bezeichnung', art: 'text' }, EXCEL_KG: Feld = { name: 'kg', titel: 'Kostengruppe', art: 'text' };

/** Zahl der Kostenermittlung als Eingabe (Baustein Feld), grau die Vorgabe. */
function Zahl(p: { d: Daten; name: 'risiko' | 'nk' | 'nk_fest' | 'mwst' | 'rate' | 'be' | 'be_min'; titel: string }) {
  return <span class="kos-zahl"><FeldEingabe feld={feld(p.name)} ohneBeschriftung gesperrt={!p.d.schreiben()} wert={(p.d.ke()?.werte[p.name] ?? null) as Wert}
    erbe={p.name === 'nk_fest' ? undefined : { wert: p.d.e()[p.name], von: 'Vorgabe' }} onWert={(w) => p.d.eintragen(p.name, w)} /></span>;
}

function Kosten(p: { d: Daten }) {
  const c = () => p.d.ergebnis();
  return (
    <table class="kos-summen" aria-label="Kosten">
      <tbody>
        <tr><td>Bauteile KG 300</td><td /><td class="z">{euro0(c().kg300)}</td></tr>
        <tr><td>Bauteile KG 400</td><td /><td class="z">{euro0(c().kg400)}</td></tr>
        <Show when={c().be}><tr><td>darin Baustelleneinrichtung</td><td><Zahl d={p.d} name="be" titel="Baustelleneinrichtung" /> %, mindestens <Zahl d={p.d} name="be_min" titel="Baustelleneinrichtung mindestens" /> €</td><td class="z">{euro0(c().be)}</td></tr></Show>
        <Show when={c().extra}><tr><td>weitere Kostengruppen</td><td /><td class="z">{euro0(c().extra)}</td></tr></Show>
        <tr><td>Unvorhergesehenes</td><td><Zahl d={p.d} name="risiko" titel="Unvorhergesehenes" /> %</td><td class="z">{euro0(c().risiko)}</td></tr>
        <tr><td>Baunebenkosten KG 700</td><td><Show when={p.d.e().nk_fest == null && !p.d.ergebnis().zeilen.some((z) => z.kg[0] === '7')}><Zahl d={p.d} name="nk" titel="Baunebenkosten" /> % oder </Show><Zahl d={p.d} name="nk_fest" titel="Baunebenkosten fest" /> €</td><td class="z">{euro0(c().nk)}</td></tr>
        <tr class="summe"><td>Summe netto</td><td /><td class="z">{euro0(c().total)}</td></tr>
        <tr><td>Umsatzsteuer</td><td><Zahl d={p.d} name="mwst" titel="Umsatzsteuer" /> %</td><td class="z">{euro0(c().mwst)}</td></tr>
        <tr class="summe"><td>Summe brutto</td><td /><td class="z">{euro0(c().brutto)}</td></tr>
      </tbody>
    </table>
  );
}

/** Unter dem Band: welchen Grad die Mengen des Modells erreichen, und was für die Stufe fehlt. */
function Fertigstellung(p: { d: Daten }) {
  const fuer = () => stufeImSatz(String(p.d.e().stufe)).fuer;
  // Neubau im Assistenten: Aufbauten, die noch nicht entschieden sind – das Band oben kennt nur den gezeigten Weg
  const offen = () => lebendeMit('aufbau', 'version', modellVersion(p.d.projekt())?.id).filter((x) => moeglichLesen(x.werte.moeglich)?.entscheidung).length;
  return <Show when={p.d.grad()}>{(g) => <><p class="kos-grad" title={GRAD_QUELLE}><b class={`kos-ampel ${g().reicht ? 'gut' : 'warn'}`}>{g().grad ? `FGK ${g().grad}` : 'FGK –'}</b> Mengen des Modells: {GRADE[g().grad]}
    {g().braucht == null ? '' : g().reicht ? ` – reicht für ${fuer()}` : ` – für ${fuer()} braucht es FGK ${g().braucht}: ${g().fehlt.join(', ')}`}.
      <Show when={stufeNachGrad(String(p.d.e().stufe), g())}>{(v) => <> Dazu passt: <b>{STUFEN.find((t) => t.wert === v())?.titel}</b>. <Show when={p.d.schreiben()}><button type="button" class="verweis-knopf" onClick={() => p.d.eintragen('stufe', v())}>Stufe umstellen</button></Show></>}</Show></p>
    <Show when={offen()}><p class="kos-grad"><b class="kos-ampel warn">{offen()} {offen() === 1 ? 'Aufbau ist' : 'Aufbauten sind'} noch nicht entschieden.</b> Gerechnet ist der gezeigte Weg; die Spanne über alle steht im Assistenten. <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Entscheidungen öffnen</button></p></Show></>}</Show>;
}

function Genauigkeit(p: { d: Daten }) {
  return <Show when={p.d.ergebnis().genau} fallback={<p class="still-text">Noch keine Bauteile mit Preis – die Genauigkeit entsteht, sobald die ersten Bauteile des Gebäudemodells einen Aufbau mit Positionen haben.</p>}>{(g) => {
    const s = () => p.d.ergebnis().bauwerk + p.d.ergebnis().extra;
    const min = () => Math.min(g().unten, s() * (1 - g().ziel[1] / 100)), max = () => Math.max(g().oben, s() * (1 + g().ziel[1] / 100));
    const x = (v: number) => `${(((v - min()) / (max() - min() || 1)) * 100).toFixed(1)}%`;
    const urteil = () => urteilVon(g().ampel, String(p.d.e().stufe), p.d.grad());
    return <>
      <div class="kos-band" role="img" aria-label={`Band von ${euro0(g().unten)} bis ${euro0(g().oben)}`}>
        <div class="kos-ziel" style={{ left: x(s() * (1 - g().ziel[0] / 100)), right: `calc(100% - ${x(s() * (1 + g().ziel[0] / 100))})` }} />
        <div class={`kos-spanne ${urteil().klasse}`} style={{ left: x(g().unten), right: `calc(100% - ${x(g().oben)})` }} />
        <div class="kos-mitte" style={{ left: x(s()) }} />
      </div>
      <div class="kos-bandzahlen"><span>{euro0(g().unten)}</span><b>{euro0(s())}</b><span>{euro0(g().oben)}</span></div>
      <p><b class={`kos-ampel ${urteil().klasse}`}>−{pz(g().minus)} / +{pz(g().plus)}</b> · {urteil().text} (Ziel ±{g().ziel[0]}–{g().ziel[1]} %)</p>
      <table class="kos-summen klein"><tbody>
        <tr><td>Preise (Spannen der Positionen)</td><td class="z">±{pz(g().teile.preise)}</td></tr>
        <tr><td>Markt, Index, Region (trifft alle gleich)</td><td class="z">±{pz(g().teile.markt)}</td></tr>
        <tr><td>Mengen (nach Herkunft)</td><td class="z">±{pz(g().teile.mengen)}</td></tr>
        <Show when={g().offen}><tr><td>ohne Preis (offen)</td><td class="z">{g().offen}</td></tr></Show>
      </tbody></table>
      <Show when={g().besser.length}><p class="still-text klein-text">Am meisten genauer wird es durch:</p><ul class="kos-besser"><For each={g().besser}>{(t) => <li>{t}</li>}</For></ul></Show>
      <p class="still-text klein-text">Band mit 90 % Wahrscheinlichkeit, nur aus den Bauteilen. Ziel: {ZIEL_QUELLE}.</p>
    </>;
  }}</Show>;
}

/** Excel wie bisher (gewohnter Aufbau: Kostengruppen mit Summen, darunter die Bauteile; DIN 276:2018-12). */
function excelAusgeben(d: Daten) {
  const pr = sicht.projekt?.[d.projekt()]?.werte, v = sicht.version?.[d.version()]?.werte, stufe = STUFEN.find((t) => t.wert === d.e().stufe)?.titel ?? 'Kosten';
  const zellen = kostenTabelle(d.ergebnis(), d.e(), kgName, { projekt: projektTitel(pr), stufe, stand: datumText(heuteIso()) });
  herunterladen(new Blob([xlsxSchreiben(zellen, stufe.slice(0, 30))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${stufe} ${String(pr?.nummer ?? '')} ${String(v?.name ?? '')}.xlsx`.replace(/\s+/g, ' '));
}

/** Hinweise über den Ansichten (wie bisher): Modell geändert → übernehmen; ohne Bauteile: wohin. */
function OhneBauteile(p: { d: Daten }) {
  return <><Show when={p.d.excel()}>{(m) => <ExcelHinweise d={p.d} m={m()} />}</Show><Show when={p.d.geaendert()}>
    <p class="kos-hinweis" role="note"><b>Das Gebäudemodell hat sich geändert.</b> <span class="still-text">Die Kostenermittlung zeigt noch den Stand von vorher.</span>
      {' '}<Show when={p.d.schreiben()}><button type="button" class="knopf klein haupt" onClick={() => p.d.uebernehmen()}>Aus dem Gebäudemodell übernehmen</button></Show></p></Show>
  <Show when={!p.d.ergebnis().zeilen.length && !p.d.excel()}>
    <p class="kos-hinweis">Noch keine Bauteile – die Kosten entstehen aus den Bauteilen des Gebäudemodells (Menge × Preis der Positionen ihres Aufbaus).
      {' '}<button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'bauteile')}>Bauteile im Gebäudemodell …</button></p></Show></>;
}

/** Aus Excel eingelesen (wie bisher): die Befunde beim Einlesen, bis „Gelesen“; danach eingeklappt mit Anzahl. */
function ExcelHinweise(p: { d: Daten; m: NonNullable<ReturnType<Daten['excel']>> }) {
  const hinweise = () => p.m.befunde.filter((b) => b.art !== 'umgesetzt');
  const gelesen = (g: boolean) => p.d.excelAendern(g ? 'Hinweise gelesen' : 'Hinweise wieder zeigen', (z) => z, (m) => ({ ...m, gelesen: g }));
  return <Show when={!p.m.gelesen && p.m.befunde.length} fallback={<Show when={p.m.befunde.length}><p class="still-text klein-text">Aus „{p.m.datei}“ eingelesen.
    {' '}<button type="button" class="knopf klein" onClick={() => gelesen(false)}>Hinweise aus dem Einlesen ({p.m.befunde.length})</button></p></Show>}>
    <div class="kos-hinweis" role="note"><b>Beim Einlesen von „{p.m.datei}“ aufgefallen</b> <span class="still-text">– {hinweise().length} Hinweise, {p.m.befunde.length - hinweise().length} Kostengruppen auf DIN 276:2018 umgesetzt</span>
      <Befunde befunde={p.m.befunde} onNach={p.d.schreiben() ? p.d.vorschlag : undefined} />
      <Show when={p.d.schreiben()}><button type="button" class="knopf klein" onClick={() => gelesen(true)}>Gelesen</button></Show></div>
  </Show>;
}

/** Ein Neubau aus dem Assistenten, der kein Wohnhaus ist: Seine Bauteile folgen dem Muster eines Wohnhauses, die Summe also auch. */
function KeinWohnbau(p: { projekt: string }) {
  const g = () => lebendeMit('gebaeude', 'version', modellVersion(p.projekt)?.id).filter((x) => ohneNeubaukosten(x.werte));
  return <Show when={g().length}><p class="kos-hinweis" role="note"><b>Diese Summe ist keine brauchbare Schätzung.</b> {g().map((x) => String(x.werte.name ?? '') || 'Das Gebäude').join(', ')}: Der Assistent kennt im Neubau nur Ein- und Mehrfamilienhäuser und hat die Bauteile nach dem Muster eines Wohnhauses angelegt. <button type="button" class="knopf klein" onClick={() => appOeffnen('baukosten', 'kennwerte')}>Kennwerte ansehen</button></p></Show>;
}
function Uebersicht(p: Mitte) {
  const d = daten(p);
  // wie bisher: Fläche der Räume und Bauwerkskosten je m²
  const flaeche = () => { const ids = new Set(modellBauteile(d.projekt()).map((b) => String(b.werte.version))); return lebende('raum').filter((r) => ids.has(String(r.werte.version))).reduce((s, r) => s + (Number(r.werte.flaeche) || 0), 0); };
  return (
    <div class="kos-seite">
      <OhneBauteile d={d} /><KeinWohnbau projekt={d.projekt()} />
      <Knopfreihe titel="Stufe" optionen={STUFEN} wert={String(d.e().stufe ?? '')} gesperrt={!d.schreiben()} onWert={(w) => d.eintragen('stufe', w)} />
      <div class="kos-zwei">
        <section class="kos-karte"><h3>Kosten</h3><Kosten d={d} />
          <p class="still-text klein-text">{d.excel() ? `${d.ergebnis().zeilen.length} Beträge aus „${d.excel()!.datei}“` : `${d.ergebnis().zeilen.length} Bauteile aus dem Gebäudemodell`}{flaeche() ? ` · ${flaeche().toLocaleString('de-DE', { maximumFractionDigits: 2 })} m² Räume · ${Math.round(d.ergebnis().bauwerk / flaeche()).toLocaleString('de-DE')} €/m² Bauwerk` : ''}</p></section>
        <section class="kos-karte"><h3>Genauigkeit</h3><Genauigkeit d={d} /><Fertigstellung d={d} /></section>
      </div>
      <Show when={!d.excel()}><KostenPruefung projekt={d.projekt()} ergebnis={d.ergebnis()} stufe={STUFEN.find((t) => t.wert === d.e().stufe)?.titel ?? ''} schreiben={d.schreiben()} preis={(x, w) => d.preis(x, w, 'ki')} menge={d.menge} mengeAenderbar={d.mengeAenderbar} /></Show>
    </div>
  );
}

function Bauteile(p: Mitte) {
  const d = daten(p);
  // je Kostengruppe der 2. Ebene (330 Außenwände …), ohne Kostengruppe zuletzt
  // gruppiert nach Kostengruppe (2. Ebene), wie bisher nach Bereich – oder, wo es mehrere gibt, nach Gebäude und Gebäudeteil; umschaltbar, gemerkt
  type Nach = 'kg' | 'bereich' | 'teil';
  const [gemerktes, setNach] = createSignal<Nach>(holen<Nach>('baukosten.gruppen', 'kg'));
  const teile = () => jeGebaeude(einheitenVon(modellVersion(d.projekt())?.id)), nach = (): Nach => (gemerktes() === 'teil' && !teile().length ? 'kg' : gemerktes());
  const OHNE_TEIL = 'über mehrere Teile oder nicht zugeordnet', teilVon = (z: Kostenzeile): string => { const b = d.baustein(z); return (b && einheitZu(b.zeile.werte)?.titel) || OHNE_TEIL; };
  const gruppen = createMemo(() => {
    const g = new Map<string, Kostenzeile[]>();
    const schl = (z: Kostenzeile) => (nach() === 'bereich' ? bereichVon(z) : nach() === 'teil' ? teilVon(z) : /^\d{3}/.test(z.kg) ? `${z.kg.slice(0, 2)}0` : '');
    for (const z of d.ergebnis().zeilen) { const k = schl(z); (g.get(k) ?? g.set(k, []).get(k)!).push(z); }
    const reihe = nach() === 'teil' ? [...teile().map((e) => e.titel), OHNE_TEIL] : ['Rohbau', 'Öffnungen – Fenster und Türen', 'Weitere'];
    return [...g].sort((x, y) => (nach() !== 'kg' ? reihe.indexOf(x[0]) - reihe.indexOf(y[0]) : !x[0] ? 1 : !y[0] ? -1 : x[0].localeCompare(y[0])))
      .map(([k, z]) => [nach() !== 'kg' ? k : k ? `${k} ${kgName(k)}` : 'ohne Kostengruppe', z] as const);
  });
  const umschalten = (w: Nach) => { setNach(w); merken('baukosten.gruppen', w); };
  const fa = (n: string) => modell('kostenansatz').felder.find((f) => f.name === n)!;
  // Excel-Liste: Kostengruppe dreistellig (DIN 276:2018), neuer Betrag mit der nächsten Nummer
  const kgAendern = (z: Kostenzeile, k: string) => {
    if (!/^[1-8]\d\d$/.test(k.trim())) { hinweis('Kostengruppe dreistellig, z. B. 334.', { art: 'fehler' }); return; }
    d.excelAendern(`Kostengruppe → ${k.trim()}`, (zs) => zs.map((x) => (x.schluessel === z.schluessel ? { ...x, kg: k.trim(), name: x.name === kgName(x.kg) ? kgName(k.trim()) || x.name : x.name } : x)));
  };
  const betragNeu = () => d.excelAendern('Betrag angelegt', (zs) => {
    const n = Math.max(0, ...zs.map((x) => Number(/^xl:(\d+)$/.exec(x.schluessel)?.[1] ?? 0))) + 1;
    return [...zs, { schluessel: `xl:${n}`, art: 'excel', kg: '', aufbau: '', element: '', name: 'Betrag', einheit: 'psch', menge: 1, ep: 0, epVon: null, epBis: null, quelle: 'hand' }];
  });
  return (
    <div class="kos-seite">
      <OhneBauteile d={d} /><KeinWohnbau projekt={d.projekt()} />
      <Show when={d.ergebnis().zeilen.length}>
        <Knopfreihe klein titel="Gruppieren nach" optionen={[{ wert: 'kg', titel: 'nach Kostengruppe' }, { wert: 'bereich', titel: 'nach Bereich' }, ...(teile().length ? [{ wert: 'teil', titel: 'nach Gebäudeteil' }] : [])]} wert={nach()} onWert={(w) => umschalten(w as Nach)} />
        <div class="legendenzeile"><Objektlegende /></div>
        <Teillegende version={modellVersion(d.projekt())?.id} />
        <table class="kos-zeilen" ref={spaltenZiehbar('baukosten.bauteile')}>
          <thead><tr><th data-spalte="name">Bauteil</th><th data-spalte="kg">KG</th><th data-spalte="element">Element</th><th data-spalte="menge" class="z">Menge</th><th data-spalte="einheit">Einheit</th>
            <th data-spalte="ep" class="z">EP</th><th data-spalte="spanne" class="z">Spanne</th><th data-spalte="betrag" class="z">Betrag</th></tr></thead>
          <tbody>
            <For each={gruppen()}>{([titel, zeilen]) => <>
              <tr class="kos-gruppe"><td colspan="7">{titel}</td><td class="z">{euro0(zeilen.reduce((s, z) => s + z.betrag, 0))}</td></tr>
              <For each={zeilen}>{(z) => <tr classList={{ offen: z.ep == null }} data-schluessel={z.schluessel}>
                <Show when={z.art === 'excel'} fallback={<>
                  <td><Objektzeichen objekt={d.baustein(z)?.objekt} /><Show when={d.baustein(z)}>{(b) => <BausteinTeilzeichen objekt={b().objekt} zeile={b().zeile} />}</Show>{z.name}<Show when={z.aufbau}><div class="still-text klein-text"><Objektzeichen objekt="aufbau" />{z.aufbau}</div></Show></td>
                  <td>{z.kg}</td>
                  <td>{z.element ? <code>{z.element}</code> : <span class="still-text">{z.aufbau ? 'eigener Aufbau' : 'kein Aufbau'}</span>}</td></>}>
                  <td><FeldEingabe feld={EXCEL_NAME} ohneBeschriftung gesperrt={!d.schreiben()} wert={z.name} onWert={(w) => d.excelAendern('Bezeichnung geändert', (zs) => zs.map((x) => (x.schluessel === z.schluessel ? { ...x, name: String(w ?? '').trim().slice(0, 200) || 'Betrag' } : x)))} /></td>
                  <td><FeldEingabe feld={EXCEL_KG} ohneBeschriftung gesperrt={!d.schreiben()} wert={z.kg} onWert={(w) => kgAendern(z, String(w ?? ''))} /></td>
                  <td><span class="still-text">Excel-Liste{d.excel()?.war[z.schluessel] ? ` · war ${d.excel()!.war[z.schluessel]}` : ''}</span>
                    <Show when={d.schreiben()}>{' '}<button type="button" class="knopf klein" title="Betrag entfernen" aria-label={`„${z.name}“ entfernen`} onClick={() => d.excelAendern('Betrag entfernt', (zs) => zs.filter((x) => x.schluessel !== z.schluessel))}>✕</button></Show></td></Show>
                <td class="z"><span class="kos-menge" title={d.mengeAenderbar(z) ? undefined : 'Errechnet das Bauportal aus dem Gebäudemodell – ein Klick auf den Buchstaben zeigt, woraus'}>
                  <FeldEingabe feld={MENGE} ohneBeschriftung gesperrt={!d.schreiben() || !d.mengeAenderbar(z)} wert={z.menge} onWert={(w) => d.menge(z, w)} />
                  <Show when={d.baustein(z)}>{(b) => <Belegstufe zeile={b().zeile} feld="menge" onKlick={() => mengeZeigen(b().zeile.id)} />}</Show></span></td>
                <td>{z.einheit}</td>
                <td class="z"><FeldEingabe feld={fa('ep')} ohneBeschriftung gesperrt={!d.schreiben()} wert={z.handEp ? z.ep : null}
                  erbe={{ wert: z.epModell, von: z.art === 'excel' ? 'Excel-Liste' : 'Positionsdatenbank' }} onWert={(w) => d.preis(z, w)} /></td>
                <td class="z still-text" title={z.kiEp ? `${d.netzpreis(z) ? `Preis aus dem Internet vom ${datumText(d.netzpreis(z)!.am)}` : 'Diesen Preis hat die KI vorgeschlagen'}. Er zählt in der Genauigkeit so unsicher wie ein Preis ohne Spanne (15 %) oder noch unsicherer, bis ihn jemand selbst einträgt.` : undefined}>
                  {z.epVon != null && z.epBis != null ? `${Math.round(z.epVon)}–${Math.round(z.epBis)}` : z.kiEp ? 'von der KI' : '–'}
                  <Show when={d.schreiben() && kannPreisSuchen(d.projekt())}>{' '}<button type="button" class="knopf klein still" title={d.netzpreis(z) ? 'Preis aus dem Internet – Fundstellen ansehen' : 'Preis im Internet suchen'} aria-label={`Preis „${z.name}“ im Internet ${d.netzpreis(z) ? 'ansehen' : 'suchen'}`}
                    onClick={() => preisSuchen({ leistung: [z.name, z.aufbau].filter(Boolean).join(', '), einheit: z.einheit, menge: z.menge || null, projekt: d.projekt(), bisher: d.netzpreis(z), uebernehmen: (n) => d.preis(z, n.ep, 'ki', n) })}><Zeichen name="suche" groesse={14} /></button></Show></td>
                <td class="z">{z.ep == null ? <span class="still-text">offen</span> : euro0(z.betrag)}</td>
              </tr>}</For>
            </>}</For>
            <tr class="summe"><td colspan="7">Summe Bauteile</td><td class="z">{euro0(d.ergebnis().bauwerk + d.ergebnis().extra)}</td></tr>
          </tbody>
        </table>
        <Show when={d.excel() && d.schreiben()}><p><button type="button" class="knopf klein" onClick={betragNeu}>＋ Betrag</button></p></Show>
      </Show>
    </div>
  );
}

/** Größe und Gebäudeart aller Projekte – vom Server, denn auf dem Gerät sind nur die Gebäudemodelle der geöffneten Projekte (Punkt 41). null: noch nicht da. */
const [groessen, setGroessen] = createSignal<Record<string, Projektgroesse> | null>(null);
export const groessenHolen = () => ruf<Record<string, Projektgroesse>>('/api/gebaeudemodell/groessen').then(setGroessen).catch(fehlerMelden);
/** Kennwerte (Entscheidung 02.12.2026): Gegenprobe über NHK 2010 je Gebäude und über eigene Projekte des Büros als Vergleichswerte. */
/** Kennwerte des Projekts – NHK 2010 je Gebäude und eigene Projekte als Vergleich; für die Ansicht Kennwerte und die Kostenprüfung der KI. */
export function kennwerteVon(projekt: () => string) {
  const version = () => modellVersion(projekt());
  const gebaeude = () => lebendeMit('gebaeude', 'version', version()?.id);
  const bgf = () => gebaeude().reduce((x, g) => x + bgfVon(g).m2, 0), bgfGeschaetzt = () => gebaeude().some((g) => bgfVon(g).geschaetzt);
  const art = () => String(gebaeude()[0]?.werte.nutzung ?? '');
  const artName = (a: string) => modell('gebaeude').felder.find((f) => f.name === 'nutzung')?.optionen?.find((o) => o.wert === a)?.titel ?? (a || '–');
  const nhk = createMemo(() => gebaeude().map((g) => ({ g, r: rahmenVon(g) })));
  const nhkSumme = () => { const ok = nhk().map((x) => x.r).filter((r): r is Exclude<typeof r, { fehlt: string }> => 'von' in r); return ok.length ? { von: ok.reduce((a, r) => a + r.summeVon, 0), bis: ok.reduce((a, r) => a + r.summeBis, 0) } : null; };
  // eigene Projekte: gültige Kostenermittlung (festgehaltener Stand) und BGF der gültigen Version des Gebäudemodells (groessenHolen)
  const eigene = createMemo(() => vergleichswerte(lebende('projekt').filter((pr) => pr.id !== projekt()).flatMap((pr) => {
    const k = festerStand(pr.id), g = groessen()?.[pr.id];
    if (!k || !g) return [];
    return [{ projekt: pr.id, name: projektTitel(pr.werte), art: g.art, bgf: g.geschaetzt ? 0 /* ein geschätztes Maß ist kein Vergleichswert */ : g.m2,
      bauwerk: k.ergebnis.bauwerk, stufe: STUFEN.find((t) => t.wert === k.e.stufe)?.titel ?? '' }];
  }).concat(
    // Vergleichsprojekte aus Kostenlisten (Kataloge → Eigene Projekte): netto, vom Jahr auf heute indexiert
    lebende('vergleichsprojekt').map((v) => { const r = reihe(), h = indexHeute(r), b = v.werte.jahr ? indexZu(r, String(v.werte.jahr)) : null;
      return ausKostenliste({ id: v.id, ...v.werte } as never, h && b && b.wohn > 0 ? h.wohn / b.wohn : 1); }).filter((x): x is NonNullable<typeof x> => !!x)), art()));
  return { version, gebaeude, bgf, bgfGeschaetzt, art, artName, nhk, nhkSumme, eigene };
}
function Kennwerte(p: Mitte) {
  const d = daten(p);
  const { version, bgf, bgfGeschaetzt, art, artName, nhk, nhkSumme, eigene } = kennwerteVon(d.projekt);
  const m2 = (v: number) => `${Math.round(v).toLocaleString('de-DE')} €/m²`;
  onMount(() => void groessenHolen());
  const z = () => d.e();
  return (
    <div class="kos-seite">
      <Show when={version()} fallback={<p class="kos-hinweis">Für Kennwerte braucht das Projekt ein Gebäudemodell mit Gebäudeart und Brutto-Grundfläche. <button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'gebaeude')}>Gebäude …</button></p>}>
        <section class="kos-karte"><h3>Vergleich</h3>
          <table class="kos-summen"><tbody>
            <tr><td>Bauteile × Preis (diese Kostenermittlung)</td><td class="z">{euro0(d.ergebnis().brutto)}</td></tr>
            <tr><td>NHK 2010 (Standardstufe 3–4, mit Baunebenkosten)</td><td class="z">{nhkSumme() ? `${euro0(nhkSumme()!.von)} – ${euro0(nhkSumme()!.bis)}` : '–'}</td></tr>
            <tr><td>Eigene Projekte (mit den Zuschlägen dieser Kostenermittlung)</td><td class="z">{eigene() && bgf() ? (eigene()!.von != null ? `${euro0(mitZuschlaegen(eigene()!.von! * bgf(), z()))} – ${euro0(mitZuschlaegen(eigene()!.bis! * bgf(), z()))}` : euro0(mitZuschlaegen(eigene()!.mittel * bgf(), z()))) : '–'}</td></tr>
          </tbody></table>
          <p class="still-text klein-text">Alles brutto. {bgf() ? `${bgf().toLocaleString('de-DE', { maximumFractionDigits: 1 })} m² BGF${bgfGeschaetzt() ? ' (geschätzt)' : ''}, Gebäudeart ${artName(art())}.` : 'Die Brutto-Grundfläche fehlt im Gebäudemodell.'}</p>
        </section>
        <div class="kos-zwei">
          <section class="kos-karte"><h3>NHK 2010 je Gebäude</h3>
            <table class="kos-summen klein"><tbody><For each={nhk()}>{(x) => <tr><td>{String(x.g.werte.name ?? '')}<div class="still-text klein-text">{'von' in x.r ? `NHK Nr. ${x.r.kennwert.nummer} · ${m2(x.r.von)} – ${m2(x.r.bis)} · ${x.r.bgf.toLocaleString('de-DE')} m²` : x.r.fehlt}</div></td>
              <td class="z">{'von' in x.r ? `${euro0(x.r.summeVon)} – ${euro0(x.r.summeBis)}` : '–'}</td></tr>}</For></tbody></table>
            <p class="still-text klein-text">Normalherstellungskosten der ImmoWertV, Anlage 4 – mit dem Baupreisindex auf heute. Neubau; für Umbau und Sanierung gibt es keinen Kennwert.</p>
          </section>
          <section class="kos-karte"><h3>Eigene Projekte</h3>
            <Show when={eigene()} fallback={<p class="still-text">Noch keine Vergleichsprojekte – sie entstehen aus den gültigen Kostenermittlungen anderer Projekte mit Brutto-Grundfläche im Gebäudemodell, oder aus alten Kostenlisten: Kataloge → Eigene Projekte → „Kostenliste einlesen …“.</p>}>{(v) => <>
              <p><b>{m2(v().mittel)}</b> Bauwerk netto im Mittel{v().s != null ? ` · Streuung ±${m2(v().s!)} · 90 % zwischen ${m2(v().von!)} und ${m2(v().bis!)}` : ''}</p>
              <p class="still-text klein-text">{v().n} {v().n === 1 ? 'Projekt' : 'Projekte'}{v().gleicheArt ? ` derselben Gebäudeart (${artName(art())})` : ' aller Gebäudearten (von derselben gibt es noch zu wenige)'}{v().n < 3 ? ' – noch wenig belastbar' : ''}.</p>
              <table class="kos-summen klein"><tbody><For each={v().werte}>{(x) => <tr><td>{x.name}<div class="still-text klein-text">{artName(x.art)} · {x.bgf.toLocaleString('de-DE')} m² · {x.stufe}</div></td><td class="z">{m2(x.jeM2)}</td></tr>}</For></tbody></table>
            </>}</Show>
          </section>
        </div>
      </Show>
    </div>
  );
}

function Din(p: Mitte) {
  const d = daten(p), c = () => d.ergebnis();
  const Zeile = (q: { kg: string; wert: number; haupt?: boolean }) => <tr classList={{ 'kos-gruppe': !!q.haupt }}><td>{q.kg}</td><td>{kgName(q.kg)}</td><td class="z">{euro0(q.wert)}</td></tr>;
  const unter = (h: '3' | '4') => Object.entries(c().kg2).filter(([k]) => k[0] === h).sort();
  const weitere = (vor: boolean) => Object.entries(c().kg1).filter(([k]) => k !== '300' && k !== '400' && k !== '700' && (vor ? k < '300' : k > '400')).sort();
  return (
    <div class="kos-seite">
      <table class="kos-din" ref={spaltenZiehbar('baukosten.din')}>
        <thead><tr><th data-spalte="kg">KG</th><th data-spalte="name">Bezeichnung</th><th data-spalte="betrag" class="z">Betrag</th></tr></thead>
        <tbody>
          <For each={weitere(true)}>{([k, v]) => <Zeile kg={k} wert={v} haupt />}</For>
          <Zeile kg="300" wert={c().kg300} haupt /><For each={unter('3')}>{([k, v]) => <Zeile kg={k} wert={v} />}</For>
          <Zeile kg="400" wert={c().kg400} haupt /><For each={unter('4')}>{([k, v]) => <Zeile kg={k} wert={v} />}</For>
          <For each={weitere(false)}>{([k, v]) => <Zeile kg={k} wert={v} haupt />}</For>
          <Show when={c().ohneKg}><tr class="kos-gruppe"><td /><td>ohne Kostengruppe</td><td class="z">{euro0(c().ohneKg)}</td></tr></Show>
          <tr><td /><td>Unvorhergesehenes ({d.e().risiko.toLocaleString('de-DE')} %)</td><td class="z">{euro0(c().risiko)}</td></tr>
          <Zeile kg="700" wert={c().nk} haupt />
          <tr class="summe"><td /><td>Summe netto</td><td class="z">{euro0(c().total)}</td></tr>
        </tbody>
      </table>
      <p class="still-text klein-text">Nur Anzeige – die Kostengruppen entstehen aus den Bauteilen und Leistungen (Kostengruppe an ihrer Karte im Gebäudemodell).</p>
    </div>
  );
}

function Mittelabfluss(p: Mitte) {
  const d = daten(p);
  const plan = createMemo(() => { const v = aktuelleVersion(d.projekt()); return v ? { name: String(v.werte.name ?? ''), plan: planDerVersion(v.id) } : null; });
  const leistungen = () => plan()?.plan.zeilen.filter((z) => !z.termin.gruppe && z.dauer > 0).map((z) => ({ name: z.name, anfang: z.termin.anfang, ende: z.termin.ende })) ?? [];
  const basis = () => d.ergebnis().bauwerk + d.ergebnis().extra + d.ergebnis().risiko;
  const monate = createMemo(() => mittelabfluss(basis(), leistungen(), d.e().rate, heuteIso()));
  const max = () => Math.max(1, ...monate().map((m) => m.mitSteigerung));
  return (
    <div class="kos-seite">
      <Show when={plan() && monate().length} fallback={<p class="still-text">{!plan() ? 'Für das Projekt gibt es noch keinen Bauzeitenplan.' : 'Der Bauzeitenplan hat noch keine Leistungen mit Dauer.'}
        {' '}<button type="button" class="knopf klein" onClick={() => appOeffnen('bauzeitenplan', 'plan')}>Bauzeitenplan …</button></p>}>
        <p class="kos-mittel-kopf">Bauzeitenplan „{plan()!.name}“ · {datumText(leistungen().map((l) => l.anfang).sort()[0] ?? '')} – {datumText(leistungen().map((l) => l.ende).sort().at(-1) ?? '')} · Basis {euro0(basis())} · mit Preissteigerung
          {' '}<Zahl d={d} name="rate" titel="Preissteigerung" /> % je Jahr: {euro0(monate().at(-1)?.kumuliert)}</p>
        <table class="kos-mittel" ref={spaltenZiehbar('baukosten.mittel')}>
          <thead><tr><th data-spalte="monat">Monat</th><th data-spalte="betrag" class="z">Betrag</th><th data-spalte="mit" class="z">mit Steigerung</th><th data-spalte="kum" class="z">kumuliert</th><th data-spalte="balken" /></tr></thead>
          <tbody><For each={monate()}>{(m) => <tr><td>{m.monat.slice(5)}/{m.monat.slice(0, 4)}</td><td class="z">{euro0(m.betrag)}</td><td class="z">{euro0(m.mitSteigerung)}</td><td class="z">{euro0(m.kumuliert)}</td>
            <td class="kos-balken"><span style={{ width: `${((m.mitSteigerung / max()) * 100).toFixed(1)}%` }} /></td></tr>}</For></tbody>
        </table>
      </Show>
    </div>
  );
}

/** Kostenermittlungen (Versionen) eines Projekts – die gültige zuerst. */
/** Festgehaltener Stand der Kostenermittlung eines Projekts (gültige Version, sonst die erste): Kennwerte eigener Projekte, Budget in „Alles offen“. */
export function festerStand(projekt: string): { id: string; ergebnis: Ergebnis; e: Einstellungen } | null {
  const kv = kostenVersionen(projekt)[0], ke = kv && lebende('kostenermittlung').find((k) => k.werte.version === kv.id), st = ke && standLesen(ke.werte.stand);
  if (!kv || !ke || !st) return null;
  const e = einstellungen(ke.werte);
  return { id: ke.id, ergebnis: rechnen(kostenzeilen(st, ansaetzeAus(lebendeMit('kostenansatz', 'version', kv.id))), e), e };
}

export const kostenVersionen = (projekt: string) => lebende('version').filter((v) => v.werte.projekt === projekt && v.werte.bereich === 'baukosten')
  .sort((a, b) => Number(b.werte.gueltig === true) - Number(a.werte.gueltig === true) || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));

/** „Aus der Kostenermittlung“ (Neues LV, wie bisher): ihre Bauteile mit den Mengen des Gebäudemodells (Positionen folgen dem Modell, Plan-Dokument Punkt 6), nur die gewählten
 *  Kostengruppen – ins LV wie aus dem Gebäudemodell (Titel je Kostengruppe, Aufbau als Hinweis, Positionen der Schichten), dazu je Position
 *  ihr Mittelpreis auf heute als Schätzpreis. Dieselbe Quelle wie das Gebäudemodell: später gleicht das LV mit dem Modell ab. */
export function kostenQuelle(d: ReturnType<typeof datenVon>, kgs: () => Set<string>, gliederung: () => LvGliederung = () => GLIEDERUNG_AB_WERK): LvQuelle & { alle: () => Set<string> } {
  const bauteile = () => {
    const zeilen = new Set(d.ergebnis().zeilen.filter((z) => kgs().has(kg2(z.kg))).map((z) => z.schluessel));
    return postenAus(lebende('bauteil'), lebende('leistung')).filter((b) => zeilen.has(b.id));
  };
  const oeffnungen = () => modellOeffnungen(projektId() ?? '', bauteile());   // übermessen wie aus dem Gebäudemodell
  const codes = () => modellCodes(bauteile(), sicht.aufbau ?? {}, lebende('aufbau_schicht'));
  const plan = () => bauteileInsLv(bauteile(), sicht.aufbau ?? {}, lebende('aufbau_schicht'), sicht.kostengruppe ?? {}, positionenZu(codes()), (w) => katalogPreis(w, 'ep_mittel', projektId() || undefined), gliederung(), oeffnungen(), mengenstufe);
  return { id: MODELL, titel: 'der Kostenermittlung', teil: true, plan, bereit: () => positionenGeholt(codes()),
    alle: () => new Set(plan().filter((z) => z.art === 'normal').map((z) => z.schluessel)) };
}
/** Gliederung des LV als Felder (Baustein Feld, Knöpfe) – wie bisher zwei Schalter und der Titel. */
const GLIEDERUNG_FELDER: Feld[] = [
  { name: 'bloecke', titel: 'Blöcke', art: 'auswahl', optionen: [{ wert: 'aufbau', titel: 'je Aufbau (Schichten)' }, { wert: 'leistung', titel: 'je Leistung (gleiche zusammen)' }] },
  { name: 'ebenen', titel: 'Ebenen', art: 'auswahl', optionen: [{ wert: 'gliederung', titel: 'mit Titeln' }, { wert: 'eine', titel: 'eine Ebene' }] },
  { name: 'titel', titel: 'Titel nach', art: 'auswahl', optionen: [{ wert: 'kg', titel: 'Kostengruppe' }, { wert: 'lb', titel: 'Leistungsbereich' }] },
];
/** Welche Kostenermittlung, welche Kostengruppen (alle vorgewählt), welche Gliederung (am LV gemerkt) – für „Neues LV → Aus der Kostenermittlung“ und „Aus Baukosten“ im LV. */
export function kostenWahl(projekt: string, lv?: Zeile) {
  const versionen = kostenVersionen(projekt);
  const [kVersion, setKVersion] = createSignal(versionen[0]?.id ?? '');
  const d = datenVon(() => projekt, kVersion);
  const liste = createMemo(() => [...new Set(d.ergebnis().zeilen.filter((z) => z.ep != null).map((z) => kg2(z.kg)))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b))));
  const [aus, setAus] = createSignal(new Set<string>());
  const kgs = () => new Set(liste().filter((k) => !aus().has(k)));
  const [gliederung, setGliederung] = createSignal<LvGliederung>(gliederungLesen(lv?.werte.kosten_gliederung));
  // fest, solange schon Positionen aus den Bauteilen im LV stehen – sonst stünden die alten mit Menge 0 neben den neuen
  const fest = () => !!lv && lebende('lv_position').some((x) => x.werte.lv === lv.id && String(x.werte.quelle ?? '').startsWith(`${MODELL}|`));
  const gFeld = (f: Feld) => <FeldEingabe feld={f} wert={gliederung()[f.name as keyof LvGliederung]} gesperrt={fest() || (f.name === 'titel' && (gliederung().bloecke !== 'leistung' || gliederung().ebenen !== 'gliederung'))}
    onWert={(w) => setGliederung({ ...gliederung(), [f.name]: String(w) } as LvGliederung)} />;
  const kgTitel = (nr: string) => (nr ? `${nr} ${kgName(nr)}` : 'ohne Kostengruppe');
  const Wahl = () => <>
    <div class="reihe"><Auswahlliste titel="Kostenermittlung" wert={kVersion()} optionen={versionen.map((v) => ({ wert: v.id, titel: `${String(v.werte.name ?? '')}${v.werte.gueltig ? ' ★' : ''}` }))} onWert={setKVersion} /></div>
    <div class="neues-lv-kgs" role="group" aria-label="Kostengruppen">
      <For each={liste()} fallback={<p class="still-text">In dieser Kostenermittlung hat noch kein Bauteil einen Preis.</p>}>{(k) =>
        <Haken titel={<>{kgTitel(k)}</>} wert={!aus().has(k)} onWert={(an) => { const s2 = new Set(aus()); if (an) s2.delete(k); else s2.add(k); setAus(s2); }} />}</For>
    </div>
    <div class="neues-lv-gliederung" role="group" aria-label="Gliederung des LV"><For each={GLIEDERUNG_FELDER}>{gFeld}</For></div>
    <Show when={fest()}><p class="still-text klein-text">Die Gliederung steht fest, solange Positionen aus den Bauteilen im LV stehen.</p></Show>
  </>;
  const bereit = () => { if (!kgs().size) { hinweis('Bitte mindestens eine Kostengruppe wählen.', { art: 'fehler' }); return false; } return true; };
  return { versionen, version: () => versionen.find((v) => v.id === kVersion()), quelle: kostenQuelle(d, kgs, () => (gliederung().bloecke === 'leistung' && gliederung().ebenen === 'gliederung' ? gliederung() : { ...gliederung(), titel: 'kg' })), Wahl, bereit, gliederung };
}

/** „Aus Baukosten“ in der Menüleiste des LV (wie bisher): Bauteile mit Mengen und Schätzpreisen einer Kostenermittlung ins offene LV. */
export function AusBaukosten(p: { lv: Zeile; onZu: () => void }) {
  const kw = kostenWahl(String(p.lv.werte.projekt ?? ''), p.lv);
  // die Gliederung am LV merken, im selben Schritt – der spätere Abgleich nimmt dieselbe
  const ok = () => { const g = gliederungText(kw.gliederung()), davor: Vorlage[] = g === String(p.lv.werte.kosten_gliederung ?? gliederungText(GLIEDERUNG_AB_WERK)) ? [] : [{ objekt: 'lv', art: 'aendern', objektId: p.lv.id, werte: { kosten_gliederung: g } }];
    if (kw.bereit() && lvAbgleichen(p.lv, kw.quelle, kw.quelle.alle(), davor)) p.onZu(); };
  return (
    <Dialog titel="Aus Baukosten" onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!kw.versionen.length} onClick={ok}>Übernehmen</button></>}>
      <div class="formular">
        <p class="still-text">Bauteile mit Mengen und Preisen als Schätzung – je Aufbau mit seinen Schichten oder je Leistung (gleiche Positionen zusammen), mit Titeln oder in einer Ebene.</p>
        <Show when={kw.versionen.length} fallback={<p class="still-text">Für das Projekt gibt es noch keine Kostenermittlung.</p>}><kw.Wahl /></Show>
      </div>
    </Dialog>
  );
}

/** Kostengruppe der 2. Ebene einer Zeile (331 → 330), ohne: ''. */
export const kg2 = (kg: string) => (/^\d{3}/.test(kg) ? `${kg.slice(0, 2)}0` : '');

/** Am Handy (Beipackzettel handy: 'eigen', gemeinsamer Handy-Baustein mv/ph): sehr knapp, nur ansehen – Summe mit Genauigkeit,
 *  die Kosten nach DIN 276 und die Bauteile; bearbeitet wird am Computer. */
const [handyBereich, setHandyBereich] = createSignal<'summe' | 'din' | 'bauteile'>('summe');
export function BaukostenHandy() {
  const version = () => geltendeVersion(projektId() ?? '', 'baukosten');
  const d = datenVon(() => projektId() ?? '', () => version()?.id ?? '');
  const c = () => d.ergebnis(), stufe = () => STUFEN.find((t) => t.wert === d.e().stufe)?.titel ?? '';
  return (
    <div class="mv">
      <Show when={version()} fallback={<p class="still-text">Für das Projekt gibt es noch keine Kostenermittlung – angelegt wird am Computer.</p>}>
        <div class="mv-oben">
          <p class="mv-titel">{String(version()!.werte.name ?? '')} · {stufe()}</p>
          <div class="ph-umschalter" role="tablist">
            <For each={[['summe', 'Summe'], ['din', 'DIN 276'], ['bauteile', 'Bauteile']] as const}>{([k, t]) =>
              <button role="tab" aria-selected={handyBereich() === k} classList={{ an: handyBereich() === k }} onClick={() => setHandyBereich(k)}>{t}</button>}</For>
          </div>
        </div>
        <Show when={handyBereich() === 'summe'}>
          <div class="mv-kz">
            <div><small>Summe brutto</small><b>{euro0(c().brutto)}</b><span>netto {euro0(c().total)}</span></div>
            <Show when={c().genau}>{(g) => { const u = () => urteilVon(g().ampel, String(d.e().stufe), d.grad()); return <div><small>Genauigkeit</small><b class={`kos-ampel ${u().klasse}`}>±{pz(Math.max(g().minus, g().plus))}</b><span>{u().kurz}</span></div>; }}</Show>
          </div>
          <div class="mv-karte">
            <span class="mv-zeile"><span>Bauwerk KG 300 + 400</span>{euro0(c().bauwerk)}</span>
            <Show when={c().extra}><span class="mv-zeile"><span>weitere Kostengruppen</span>{euro0(c().extra)}</span></Show>
            <span class="mv-zeile"><span>Unvorhergesehenes</span>{euro0(c().risiko)}</span>
            <span class="mv-zeile"><span>Baunebenkosten KG 700</span>{euro0(c().nk)}</span>
            <span class="mv-zeile"><span>Umsatzsteuer</span>{euro0(c().mwst)}</span>
          </div>
          <Show when={d.geaendert()}><p class="still-text klein-text">Das Gebäudemodell hat sich seitdem geändert – übernehmen am Computer.</p></Show>
        </Show>
        <Show when={handyBereich() === 'din'}>
          <div class="mv-liste"><For each={[...Object.entries(c().kg1).filter(([k]) => k !== '300' && k !== '400' && k !== '700'), ['300', c().kg300], ['400', c().kg400], ['700', c().nk]].sort((x, y) => String(x[0]).localeCompare(String(y[0]))) as [string, number][]}>{([k, v]) =>
            <div class="mv-karte"><span class="mv-zeile"><span>{k} {kgName(k)}</span>{euro0(v)}</span></div>}</For><Show when={c().ohneKg}><div class="mv-karte"><span class="mv-zeile"><span>ohne Kostengruppe</span>{euro0(c().ohneKg)}</span></div></Show></div>
        </Show>
        <Show when={handyBereich() === 'bauteile'}>
          <div class="mv-liste"><For each={c().zeilen} fallback={<p class="still-text">Noch keine Bauteile.</p>}>{(z) =>
            <div class="mv-karte" classList={{ warn: z.ep == null }}><span class="mv-kopf"><b>{z.name}</b><span>{z.ep == null ? 'offen' : euro0(z.betrag)}</span></span>
              <small>{z.menge.toLocaleString('de-DE', { maximumFractionDigits: 2 })} {z.einheit}{z.ep != null ? ` × ${z.ep.toLocaleString('de-DE', { maximumFractionDigits: 2 })} €` : ''}{z.aufbau ? ` · ${z.aufbau}` : ''}</small></div>}</For></div>
        </Show>
      </Show>
    </div>
  );
}

/** Menüleiste wie bisher: Neu → Version (Kopie der Kostenermittlung), Aus Excel …; kein Suchfeld. */
const knoepfe = (z: Record<string, string | number | boolean | null> = {}) => [
  ...(darf('version', 'schreiben') ? [{ titel: 'Version', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => neueVersionOeffnen() },
    { titel: 'Aus Excel …', zeichen: 'import', gruppe: 'Neu', tun: excelEinlesen }] : []),
  { titel: 'Bauteile im Modell', zeichen: 'gebaeude', gruppe: 'Modell', tun: () => appOeffnen('gebaeudemodell', 'bauteile') },
];
/** Rechts wie bisher: Reiter „Bauteile“ (die Bauteile des Gebäudemodells – Name, Menge, Aufbau, Kostengruppe; neue von Hand) –
 *  derselbe Baustein wie im Gebäudemodell und im LV. */
const [rechtsReiter, setRechtsReiter] = createSignal<string | null>('Bauteile');
/** nach Kostengruppe wie die Zeilen links, darin nach dem Namen; ohne Kostengruppe zuletzt */
const nachKg = (a: Zeile, b: Zeile) => { const f = (z: Zeile) => `${String(sicht.kostengruppe?.[String(z.werte.kostengruppe ?? '')]?.werte.nummer ?? '') || '999'} ${String(z.werte.name ?? '')}`; return f(a).localeCompare(f(b), 'de', { numeric: true }); };
const BauteileRechts = () => {
  const pr = () => projektId() ?? '', v = () => modellVersion(pr());
  return <Show when={v()} fallback={<p class="still-text">Für das Projekt gibt es noch kein Gebäudemodell. <button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'gebaeude')}>Gebäudemodell …</button></p>}>
    {(ver) => <Unterliste titel={`Bauteile – Gebäudemodell „${String(ver().werte.name ?? '')}“`} objekt="bauteil" fest={{ projekt: pr(), version: ver().id }} haupt="name"
      folge={nachKg} neben={['menge', 'einheit', 'aufbau', 'kostengruppe']} platzhalter="Bauteil von Hand eingeben und Enter" />}</Show>;
};
export const BAUKOSTEN_OBEN: Anpassung = { ohneNeu: true, linksTitel: 'Kosten', menueMitte: () => <></>, knoepfe,
  detailsReiter: () => ({ reiter: [{ titel: 'Bauteile', inhalt: () => <BauteileRechts /> }], wahl: rechtsReiter, onWahl: setRechtsReiter, ohneHinweis: true }) };
export const BAUKOSTEN_MITTE: Record<string, Anpassung> = {
  'baukosten.uebersicht': { mitte: (p) => <Uebersicht {...p} /> },
  'baukosten.bauteile': { mitte: (p) => <Bauteile {...p} /> },
  'baukosten.kennwerte': { mitte: (p) => <Kennwerte {...p} /> },
  'baukosten.din': { mitte: (p) => <Din {...p} /> },
  'baukosten.mittel': { mitte: (p) => <Mittelabfluss {...p} /> },
};
