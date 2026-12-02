// App Baukosten (wie im bisherigen Bauportal „Kosten“): Übersicht · Bauteile · DIN 276 · Mittelabfluss. Kosten = Bauteile des
// Gebäudemodells × Preis der Positionen ihres Aufbaus (Rechnung: module/baukosten/rechnen.ts). Hier nur Preise und Mengen überschreiben
// (Kostenansatz), Zuschläge und Stufe (Kostenermittlung, angelegt beim ersten Eintragen). Mehrere Kostenermittlungen sind Versionen.
import { For, Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { STUFEN } from '../module/baukosten/beipackzettel';
import { ZIEL_QUELLE, einstellungen, kostenzeilen, mittelabfluss, rechnen, type Ansatz, type Ergebnis, type Kostenzeile } from '../module/baukosten/rechnen';
import { teileLesen } from '../module/gebaeudemodell/baukasten';
import { modellBauteile } from './lvquelle';
import { positionenZu } from './positionen';
import { faktorVon } from './umrechnung';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { FeldEingabe } from './baukasten/feld';
import { feldAendern } from './baukasten/detailkarte';
import { spaltenZiehbar } from './baukasten/spalten';
import { neueVersionOeffnen } from './baukasten/versionen';
import { appOeffnen } from './sprung';
import type { Anpassung, Mitte } from './baukasten/anpassung';

const euro = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v).toLocaleString('de-DE')} €`);
const pz = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const BAND = { gruen: ['im Ziel', 'gut'], gelb: ['am Rand des Ziels', 'warn'], rot: ['außerhalb des Ziels', 'gefahr'] } as const;

/** Alles, was die Ansichten einer Kostenermittlung brauchen – einmal je Mitte gerechnet. */
function daten(p: Mitte) {
  const projekt = () => String(p.fest().projekt ?? ''), version = () => String(p.fest().version ?? '');
  const ke = () => p.alle()[0] as Zeile | undefined;
  const e = createMemo(() => einstellungen(ke()?.werte));
  const ansaetze = createMemo(() => lebende('kostenansatz').filter((a) => a.werte.version === version()));
  const ergebnis = createMemo((): Ergebnis => {
    const b = modellBauteile(projekt()), a = sicht.aufbau ?? {}, s = lebende('aufbau_schicht');
    const ids = new Set(b.map((x) => String(x.werte.aufbau ?? '')));
    const pos = positionenZu([...Object.values(a).filter((x) => x && ids.has(x.id)).flatMap((x) => teileLesen(x!.werte.teile)), ...s.filter((x) => ids.has(String(x.werte.aufbau))).flatMap((x) => teileLesen(x.werte.teile))].map((t) => t[0]));
    const an: Record<string, Ansatz> = Object.fromEntries(ansaetze().map((x) => [String(x.werte.schluessel), { ep: x.werte.ep as number | null, menge: x.werte.menge as number | null }]));
    const zeilen = kostenzeilen(b, a, s, sicht.kostengruppe ?? {}, pos, faktorVon, an);
    return rechnen(zeilen, e());
  });
  /** Feld der Kostenermittlung eintragen – beim ersten Mal wird sie angelegt. */
  const eintragen = (name: string, w: Wert) => {
    const m = modell('kostenermittlung'), f = m.felder.find((x) => x.name === name)!, z = ke();
    if (z) return feldAendern(m, z, f, w);
    ausfuehren({ objekt: 'kostenermittlung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: version(), [name]: w } }, `${f.titel} eintragen`);
    return undefined;
  };
  /** Preis oder Menge einer Kostenzeile von Hand; leer nimmt wieder den Wert aus Modell bzw. Datenbank. */
  const ansatz = (z: Kostenzeile, name: 'ep' | 'menge', w: Wert) => {
    const da = ansaetze().find((x) => x.werte.schluessel === z.schluessel), titel = `${name === 'ep' ? 'Preis' : 'Menge'} „${z.name}“`;
    if (!da) { if (w != null) ausfuehren({ objekt: 'kostenansatz', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: version(), schluessel: z.schluessel, [name]: w } }, titel); return; }
    const rest = name === 'ep' ? da.werte.menge : da.werte.ep;
    if (w == null && rest == null) ausfuehren({ objekt: 'kostenansatz', art: 'loeschen', objektId: da.id }, titel);
    else ausfuehren({ objekt: 'kostenansatz', art: 'aendern', objektId: da.id, werte: { [name]: w } }, titel);
  };
  return { projekt, version, ke, e, ergebnis, eintragen, ansatz, schreiben: () => darf('kostenermittlung', 'schreiben') };
}
type Daten = ReturnType<typeof daten>;
const feld = (name: string) => modell('kostenermittlung').felder.find((f) => f.name === name)!;

/** Zahl der Kostenermittlung als Eingabe (Baustein Feld), grau die Vorgabe. */
function Zahl(p: { d: Daten; name: 'risiko' | 'nk' | 'nk_fest' | 'mwst' | 'rate'; titel: string }) {
  return <span class="kos-zahl"><FeldEingabe feld={feld(p.name)} ohneBeschriftung gesperrt={!p.d.schreiben()} wert={(p.d.ke()?.werte[p.name] ?? null) as Wert}
    erbe={p.name === 'nk_fest' ? undefined : { wert: p.d.e()[p.name], von: 'Vorgabe' }} onWert={(w) => p.d.eintragen(p.name, w)} /></span>;
}

function Kosten(p: { d: Daten }) {
  const c = () => p.d.ergebnis();
  return (
    <table class="kos-summen" aria-label="Kosten">
      <tbody>
        <tr><td>Bauteile KG 300</td><td /><td class="z">{euro(c().kg300)}</td></tr>
        <tr><td>Bauteile KG 400</td><td /><td class="z">{euro(c().kg400)}</td></tr>
        <Show when={c().extra}><tr><td>weitere Kostengruppen</td><td /><td class="z">{euro(c().extra)}</td></tr></Show>
        <tr><td>Unvorhergesehenes</td><td><Zahl d={p.d} name="risiko" titel="Unvorhergesehenes" /> %</td><td class="z">{euro(c().risiko)}</td></tr>
        <tr><td>Baunebenkosten KG 700</td><td><Show when={p.d.e().nk_fest == null}><Zahl d={p.d} name="nk" titel="Baunebenkosten" /> % oder </Show><Zahl d={p.d} name="nk_fest" titel="Baunebenkosten fest" /> €</td><td class="z">{euro(c().nk)}</td></tr>
        <tr class="summe"><td>Summe netto</td><td /><td class="z">{euro(c().total)}</td></tr>
        <tr><td>Umsatzsteuer</td><td><Zahl d={p.d} name="mwst" titel="Umsatzsteuer" /> %</td><td class="z">{euro(c().mwst)}</td></tr>
        <tr class="summe"><td>Summe brutto</td><td /><td class="z">{euro(c().brutto)}</td></tr>
      </tbody>
    </table>
  );
}

function Genauigkeit(p: { d: Daten }) {
  return <Show when={p.d.ergebnis().genau} fallback={<p class="still-text">Noch keine Bauteile mit Preis – die Genauigkeit entsteht, sobald die ersten Bauteile des Gebäudemodells einen Aufbau mit Positionen haben.</p>}>{(g) => {
    const s = () => p.d.ergebnis().bauwerk + p.d.ergebnis().extra;
    const min = () => Math.min(g().unten, s() * (1 - g().ziel[1] / 100)), max = () => Math.max(g().oben, s() * (1 + g().ziel[1] / 100));
    const x = (v: number) => `${(((v - min()) / (max() - min() || 1)) * 100).toFixed(1)}%`;
    const stufe = () => STUFEN.find((t) => t.wert === p.d.e().stufe)?.titel ?? '';
    return <>
      <div class="kos-band" role="img" aria-label={`Band von ${euro(g().unten)} bis ${euro(g().oben)}`}>
        <div class="kos-ziel" style={{ left: x(s() * (1 - g().ziel[0] / 100)), right: `calc(100% - ${x(s() * (1 + g().ziel[0] / 100))})` }} />
        <div class={`kos-spanne ${BAND[g().ampel][1]}`} style={{ left: x(g().unten), right: `calc(100% - ${x(g().oben)})` }} />
        <div class="kos-mitte" style={{ left: x(s()) }} />
      </div>
      <div class="kos-bandzahlen"><span>{euro(g().unten)}</span><b>{euro(s())}</b><span>{euro(g().oben)}</span></div>
      <p><b class={`kos-ampel ${BAND[g().ampel][1]}`}>−{pz(g().minus)} / +{pz(g().plus)}</b> · {BAND[g().ampel][0]} der {stufe()} (Ziel ±{g().ziel[0]}–{g().ziel[1]} %)</p>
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

/** Ohne Bauteile mit Aufbau: wohin. */
function OhneBauteile(p: { d: Daten }) {
  return <Show when={!p.d.ergebnis().zeilen.length}>
    <p class="kos-hinweis">Im Gebäudemodell hat noch kein Bauteil einen Aufbau – die Kosten entstehen aus Bauteilen mit Aufbau (Menge × Preis seiner Positionen).
      {' '}<button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'bauteile')}>Bauteile im Gebäudemodell …</button></p></Show>;
}

function Uebersicht(p: Mitte) {
  const d = daten(p);
  // wie bisher: Fläche der Räume und Bauwerkskosten je m²
  const flaeche = () => { const ids = new Set(modellBauteile(d.projekt()).map((b) => String(b.werte.version))); return lebende('raum').filter((r) => ids.has(String(r.werte.version))).reduce((s, r) => s + (Number(r.werte.flaeche) || 0), 0); };
  return (
    <div class="kos-seite">
      <OhneBauteile d={d} />
      <div class="auswahl" role="radiogroup" aria-label="Stufe">
        <For each={STUFEN}>{(s) => <button type="button" role="radio" aria-checked={d.e().stufe === s.wert} classList={{ aktiv: d.e().stufe === s.wert }} disabled={!d.schreiben()}
          onClick={() => d.e().stufe !== s.wert && d.eintragen('stufe', s.wert)}>{s.titel}</button>}</For>
      </div>
      <div class="kos-zwei">
        <section class="kos-karte"><h3>Kosten</h3><Kosten d={d} />
          <p class="still-text klein-text">{d.ergebnis().zeilen.length} Bauteile aus dem Gebäudemodell{flaeche() ? ` · ${flaeche().toLocaleString('de-DE', { maximumFractionDigits: 2 })} m² Räume · ${Math.round(d.ergebnis().bauwerk / flaeche()).toLocaleString('de-DE')} €/m² Bauwerk` : ''}</p></section>
        <section class="kos-karte"><h3>Genauigkeit</h3><Genauigkeit d={d} /></section>
      </div>
    </div>
  );
}

function Bauteile(p: Mitte) {
  const d = daten(p);
  // je Kostengruppe der 2. Ebene (330 Außenwände …), ohne Kostengruppe zuletzt
  const kgName = (nr: string) => String(lebende('kostengruppe').find((k) => k.werte.nummer === nr)?.werte.name ?? '');
  const gruppen = createMemo(() => {
    const g = new Map<string, Kostenzeile[]>();
    for (const z of d.ergebnis().zeilen) { const k = /^\d{3}/.test(z.kg) ? `${z.kg.slice(0, 2)}0` : ''; (g.get(k) ?? g.set(k, []).get(k)!).push(z); }
    return [...g].sort((x, y) => (!x[0] ? 1 : !y[0] ? -1 : x[0].localeCompare(y[0]))).map(([k, z]) => [k ? `${k} ${kgName(k)}` : 'ohne Kostengruppe', z] as const);
  });
  const fa = (n: string) => modell('kostenansatz').felder.find((f) => f.name === n)!;
  return (
    <div class="kos-seite">
      <OhneBauteile d={d} />
      <Show when={d.ergebnis().zeilen.length}>
        <table class="kos-zeilen" ref={spaltenZiehbar('baukosten.bauteile')}>
          <thead><tr><th data-spalte="name">Bauteil</th><th data-spalte="kg">KG</th><th data-spalte="element">Element</th><th data-spalte="menge" class="z">Menge</th><th data-spalte="einheit">Einheit</th>
            <th data-spalte="ep" class="z">EP</th><th data-spalte="spanne" class="z">Spanne</th><th data-spalte="betrag" class="z">Betrag</th></tr></thead>
          <tbody>
            <For each={gruppen()}>{([titel, zeilen]) => <>
              <tr class="kos-gruppe"><td colspan="7">{titel}</td><td class="z">{euro(zeilen.reduce((s, z) => s + z.betrag, 0))}</td></tr>
              <For each={zeilen}>{(z) => <tr classList={{ offen: z.ep == null }} data-schluessel={z.schluessel}>
                <td>{z.name}<Show when={z.aufbau}><div class="still-text klein-text">{z.aufbau}</div></Show></td>
                <td>{z.kg}</td>
                <td>{z.element ? <code>{z.element}</code> : <span class="still-text">{z.aufbau ? 'eigener Aufbau' : 'kein Aufbau'}</span>}</td>
                <td class="z"><FeldEingabe feld={fa('menge')} ohneBeschriftung gesperrt={!d.schreiben()} wert={z.handMenge ? z.menge : null}
                  erbe={{ wert: z.mengeModell, von: 'Gebäudemodell' }} onWert={(w) => d.ansatz(z, 'menge', w)} /></td>
                <td>{z.einheit}</td>
                <td class="z"><FeldEingabe feld={fa('ep')} ohneBeschriftung gesperrt={!d.schreiben()} wert={z.handEp ? z.ep : null}
                  erbe={{ wert: z.handEp ? null : z.ep, von: 'Positionsdatenbank' }} onWert={(w) => d.ansatz(z, 'ep', w)} /></td>
                <td class="z still-text">{z.epVon != null && z.epBis != null ? `${Math.round(z.epVon)}–${Math.round(z.epBis)}` : '–'}</td>
                <td class="z">{z.ep == null ? <span class="still-text">offen</span> : euro(z.betrag)}</td>
              </tr>}</For>
            </>}</For>
            <tr class="summe"><td colspan="7">Summe Bauteile</td><td class="z">{euro(d.ergebnis().bauwerk + d.ergebnis().extra)}</td></tr>
          </tbody>
        </table>
      </Show>
    </div>
  );
}

function Din(p: Mitte) {
  const d = daten(p), c = () => d.ergebnis();
  const kgName = (nr: string) => String(lebende('kostengruppe').find((k) => k.werte.nummer === nr)?.werte.name ?? '');
  const Zeile = (q: { kg: string; wert: number; haupt?: boolean }) => <tr classList={{ 'kos-gruppe': !!q.haupt }}><td>{q.kg}</td><td>{kgName(q.kg)}</td><td class="z">{euro(q.wert)}</td></tr>;
  const unter = (h: '3' | '4') => Object.entries(c().kg2).filter(([k]) => k[0] === h).sort();
  const weitere = (vor: boolean) => Object.entries(c().kg1).filter(([k]) => k !== '300' && k !== '400' && (vor ? k < '300' : k > '400')).sort();
  return (
    <div class="kos-seite">
      <table class="kos-din" ref={spaltenZiehbar('baukosten.din')}>
        <thead><tr><th data-spalte="kg">KG</th><th data-spalte="name">Bezeichnung</th><th data-spalte="betrag" class="z">Betrag</th></tr></thead>
        <tbody>
          <For each={weitere(true)}>{([k, v]) => <Zeile kg={k} wert={v} haupt />}</For>
          <Zeile kg="300" wert={c().kg300} haupt /><For each={unter('3')}>{([k, v]) => <Zeile kg={k} wert={v} />}</For>
          <Zeile kg="400" wert={c().kg400} haupt /><For each={unter('4')}>{([k, v]) => <Zeile kg={k} wert={v} />}</For>
          <For each={weitere(false)}>{([k, v]) => <Zeile kg={k} wert={v} haupt />}</For>
          <tr><td /><td>Unvorhergesehenes ({d.e().risiko.toLocaleString('de-DE')} %)</td><td class="z">{euro(c().risiko)}</td></tr>
          <Zeile kg="700" wert={c().nk} haupt />
          <tr class="summe"><td /><td>Summe netto</td><td class="z">{euro(c().total)}</td></tr>
        </tbody>
      </table>
      <p class="still-text klein-text">Nur Anzeige – die Kostengruppen entstehen aus den Bauteilen (Kostengruppe am Bauteil im Gebäudemodell).</p>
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
  const tag = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
  return (
    <div class="kos-seite">
      <Show when={plan() && monate().length} fallback={<p class="still-text">{!plan() ? 'Für das Projekt gibt es noch keinen Bauzeitenplan.' : 'Der Bauzeitenplan hat noch keine Leistungen mit Dauer.'}
        {' '}<button type="button" class="knopf klein" onClick={() => appOeffnen('bauzeitenplan', 'plan')}>Bauzeitenplan …</button></p>}>
        <p class="kos-mittel-kopf">Bauzeitenplan „{plan()!.name}“ · {tag(leistungen().map((l) => l.anfang).sort()[0] ?? '')} – {tag(leistungen().map((l) => l.ende).sort().at(-1) ?? '')} · Basis {euro(basis())} · mit Preissteigerung
          {' '}<Zahl d={d} name="rate" titel="Preissteigerung" /> % je Jahr: {euro(monate().at(-1)?.kumuliert)}</p>
        <table class="kos-mittel" ref={spaltenZiehbar('baukosten.mittel')}>
          <thead><tr><th data-spalte="monat">Monat</th><th data-spalte="betrag" class="z">Betrag</th><th data-spalte="mit" class="z">mit Steigerung</th><th data-spalte="kum" class="z">kumuliert</th><th data-spalte="balken" /></tr></thead>
          <tbody><For each={monate()}>{(m) => <tr><td>{m.monat.slice(5)}/{m.monat.slice(0, 4)}</td><td class="z">{euro(m.betrag)}</td><td class="z">{euro(m.mitSteigerung)}</td><td class="z">{euro(m.kumuliert)}</td>
            <td class="kos-balken"><span style={{ width: `${((m.mitSteigerung / max()) * 100).toFixed(1)}%` }} /></td></tr>}</For></tbody>
        </table>
      </Show>
    </div>
  );
}

/** Menüleiste wie bisher: Neu → Version (Kopie der Kostenermittlung); kein Suchfeld. */
const knoepfe = () => [
  ...(darf('version', 'schreiben') ? [{ titel: 'Version', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => neueVersionOeffnen() }] : []),
  { titel: 'Bauteile im Modell', zeichen: 'gebaeude', gruppe: 'Modell', tun: () => appOeffnen('gebaeudemodell', 'bauteile') },
];
export const BAUKOSTEN_OBEN: Anpassung = { ohneNeu: true, linksTitel: 'Kosten', menueMitte: () => <></>, knoepfe };
export const BAUKOSTEN_MITTE: Record<string, Anpassung> = {
  'baukosten.uebersicht': { mitte: (p) => <Uebersicht {...p} /> },
  'baukosten.bauteile': { mitte: (p) => <Bauteile {...p} /> },
  'baukosten.din': { mitte: (p) => <Din {...p} /> },
  'baukosten.mittel': { mitte: (p) => <Mittelabfluss {...p} /> },
};
