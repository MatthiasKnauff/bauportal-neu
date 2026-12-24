// App Wärmeschutz in der Oberfläche (wie bisher der Bauteilnachweis): Abfolge Grundlagen → Bauteile → Prüfung → Nachweis. Die Bauteile
// zeigen auf Aufbauten des Gebäudemodells – deren Schichten (Baustoff aus dem Katalog) stehen in der Karte des Bauteils, gerechnet wird
// beim Tippen (module/waermeschutz: physik.ts, regeln.ts, nachweis.ts). Der Nachweis (Grundlagen) entsteht beim ersten Eintragen.
import { projektTitel as projektTitelVon, jsonAus, zahlOderNull } from '../kern/werttext';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Wert, Werte } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { neuesBauteil } from '../module/waermeschutz/beipackzettel';
import { bauantragEingereicht, de, grenzen, grundlagen, typTitel, zehnProzent, zeilen, type Daten, type Zeile as WsZeile } from '../module/waermeschutz/nachweis';
import { AUFBAU_ART, fassung, ohneSchichten, sollVon, typVonArt } from '../module/waermeschutz/regeln';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { darf, modell, neueKennung, feldVon } from './unterbau/api';
import { FeldEingabe } from './baukasten/feld';
import { Auswahlliste } from './baukasten/auswahlliste';
import { MUSTER, aufbauSchichten, baustoffKennung, musterBaustoffe, type Muster } from '../module/waermeschutz/muster';
import { feldAendern } from './baukasten/detailkarte';
import { Unterliste } from './baukasten/unterliste';
import { Ergebnisleiste, Gefachdraufsicht, Querschnitt } from './schichtaufbau';
import { neueVersionOeffnen } from './baukasten/versionen';
import { hinweis } from './unterbau/meldungen';
import { karteOeffnen } from './unterbau/kartendialog';
import { druckOeffnen } from './druck';
import { appOeffnen } from './sprung';
import { bauteileNachher, modellVersion } from './lvquelle';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { Waermeschutz3d } from './waermeschutz3d';

const feld = feldVon;
const KLASSE = ['gut', 'gut', 'warn', 'gefahr', 'gefahr'] as const;

/** Alles, was die Ansichten eines Nachweises brauchen – je Projekt und Version. */
export function wsDaten(projekt: () => string, version: () => string) {
  const nachweis = () => lebende('ws_nachweis').find((n) => n.werte.version === version()) as Zeile | undefined;
  const daten = (): Daten => ({
    bauteile: lebende('ws_bauteil').filter((b) => b.werte.version === version()),
    schichten: (a) => lebendeMit('aufbau_schicht', 'aufbau', a).map((s) => s.werte),
    baustoff: (id) => (id ? sicht.baustoff?.[String(id)]?.werte : undefined),
    modellFlaeche: (a0) => { const a = String(sicht.aufbau?.[a0]?.werte.ursprung || a0);   // Arbeitsstand: die Fläche der Bauteile des Modell-Aufbaus
      const b = lebende('bauteil').filter((x) => x.werte.aufbau === a && String(x.werte.einheit ?? 'm2') === 'm2'); return b.length ? b.reduce((s, x) => s + (Number(x.werte.menge) || 0), 0) : null; },
    aufbauName: (a) => String(sicht.aufbau?.[a]?.werte.name ?? ''),
    aufbauU: (a) => zahlOderNull(sicht.aufbau?.[a]?.werte.u_wert),
  });
  const liste = createMemo(() => zeilen(nachweis()?.werte, daten()));
  const g = () => grundlagen(nachweis()?.werte);
  const eingereicht = () => bauantragEingereicht(lebende('einreichung').filter((e) => e.werte.projekt === projekt()).map((e) => e.werte));
  /** Feld des Nachweises eintragen – beim ersten Mal wird er angelegt. */
  const eintragen = (name: string, w: Wert) => {
    const m = modell('ws_nachweis'), f = feld('ws_nachweis', name), z = nachweis();
    if (z) { feldAendern(m, z, f, w); return; }
    ausfuehren({ objekt: 'ws_nachweis', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), version: version(), [name]: w } }, `${f.titel} eintragen`);
  };
  return { projekt, version, nachweis, zeilen: liste, g, eingereicht, fassung: () => fassung(g().antrag, eingereicht(), heuteIso()), eintragen,
    schreiben: () => darf('ws_nachweis', 'schreiben') };
}
type Ws = ReturnType<typeof wsDaten>;
const ausMitte = (p: Mitte) => wsDaten(() => String(p.fest().projekt ?? ''), () => String(p.fest().version ?? ''));

/** Feld des Nachweises (Baustein Feld); grau die Vorgabe bzw. was der Bauantrag weiß. */
function NFeld(p: { d: Ws; name: string; erbe?: { wert: Wert; von: string } }) {
  return <FeldEingabe feld={feld('ws_nachweis', p.name)} objekt="ws_nachweis" gesperrt={!p.d.schreiben()} wert={(p.d.nachweis()?.werte[p.name] ?? null) as Wert} erbe={p.erbe} onWert={(w) => p.d.eintragen(p.name, w)} />;
}

function Grundlagen(p: Mitte) {
  const d = ausMitte(p), S = () => sollVon(d.g().soll);
  return (
    <div class="kos-seite">
      <div class="kos-zwei">
        <section class="kos-karte"><h3>Grundlagen</h3>
          <NFeld d={d} name="vorhaben" erbe={{ wert: 'aenderung', von: 'Vorgabe' }} />
          <NFeld d={d} name="nutzung" /><NFeld d={d} name="gebaeudeklasse" /><NFeld d={d} name="baujahr" />
          <NFeld d={d} name="zone" erbe={{ wert: '19', von: 'Vorgabe' }} />
          <NFeld d={d} name="antrag_datum" erbe={d.eingereicht() ? { wert: d.eingereicht(), von: 'Bauantrag eingereicht' } : undefined} />
          <NFeld d={d} name="flaeche_aw" />
          <p class="still-text"><b>{d.fassung().text}</b>
            {d.g().vorhaben === 'neubau' ? ' · Neubau: Der Gesamtnachweis (Referenzgebäude, §§ 15 ff.) ist nicht Teil dieses Bauteilnachweises – die U-Werte hier dienen als Angabe.' : ''}
            {Number(d.nachweis()?.werte.baujahr) > 1983 ? ' · Bauteile nach dem 31.12.1983 errichtet: bei manchen Maßnahmen entfällt die Anforderung (Anlage 7, Fußnoten 2 und 5).' : ''}</p>
        </section>
        <section class="kos-karte"><h3>Anforderung</h3>
          <NFeld d={d} name="soll" erbe={{ wert: 'gm7', von: 'Vorgabe' }} />
          <p class="still-text">{S().quelle} · Stand {S().stand}</p>
          <Show when={S().wert === 'gm7'}><p class="still-text">Der Höchstwert hängt an der Maßnahme je Bauteil (Bauteile → Maßnahme).</p></Show>
        </section>
      </div>
    </div>
  );
}

/** Bewertung als Marke (fünf Stufen bezogen aufs Soll). */
const Stufe = (p: { z: WsZeile }) => <Show when={p.z.stufe} fallback={<span class="still-text">{p.z.u == null ? 'offen' : 'keine Anforderung'}</span>}>{(s) =>
  <span class={`kos-ampel ${KLASSE[s().stufe]}`} title={`${s().prozent} % des Höchstwerts`}>{s().zeichen} {s().text}</span>}</Show>;

function Pruefung(p: Mitte) {
  const d = ausMitte(p), gm7 = () => d.g().soll === 'gm7', zehn = () => zehnProzent(d.zeilen(), d.nachweis()?.werte);
  return (
    <div class="kos-seite">
      <Show when={d.zeilen().length} fallback={<p class="kos-hinweis">Noch keine Bauteile. <button type="button" class="knopf klein" onClick={() => appOeffnen('waermeschutz', 'bauteile')}>Bauteile …</button></p>}>
        <table class="kos-zeilen" aria-label="Prüfung der Bauteile">
          <thead><tr><th>Bauteil</th><th>{gm7() ? 'Anlage 7' : 'Art'}</th><th class="z">Fläche m²</th><th class="z">U W/(m²K)</th><th class="z">U max</th><th>Bewertung</th><th class="z">Tauwasser</th><th class="z">fRsi ≥ 0,70</th></tr></thead>
          <tbody><For each={d.zeilen()}>{(z) => (
            <tr classList={{ offen: z.u == null }} onClick={() => appOeffnen('waermeschutz', 'bauteile')} title="Zum Bauteil">
              <td>{[z.kurz, z.name].filter(Boolean).join(' ')}</td><td>{gm7() ? (z.massnahme ? `Nr. ${z.massnahme.nr}` : 'keine Anforderung') : z.typTitel}</td>
              <td class="z">{de(z.flaeche, 1)}</td><td class="z">{z.u == null ? (z.fehlt.length ? `λ fehlt: ${z.fehlt.join(', ')}` : '–') : de(z.u, 3)}</td><td class="z">{de(z.umax)}</td><td><Stufe z={z} /></td>
              <td class="z">{z.r ? (z.r.glaser.tauwasser ? `${de(z.r.glaser.mc, 3)} kg/m²` : 'kein') : '–'}</td>
              <td class="z"><Show when={z.r} fallback="–">{(r) => <span class={`kos-ampel ${r().frsi >= 0.7 ? 'gut' : 'gefahr'}`}>{r().frsi >= 0.7 ? '✓' : '✗'} {de(r().frsi)}</span>}</Show></td>
            </tr>)}</For></tbody>
        </table>
      </Show>
      <Show when={zehn()}>{(x) => <p><b>10-%-Regel (§ 36 Satz 2):</b> geänderte Außenwand {de(x().geaendert, 1)} m² von {de(x().gesamt, 1)} m² = {de(x().anteil * 100, 0)} % → {x().gilt ? 'die Anforderungen gelten.' : 'höchstens 10 % – die Anforderungen der Anlage 7 gelten nicht.'}</p>}</Show>
      <p class="still-text klein-text">U nach DIN EN ISO 6946, Tauwasser nach DIN 4108-3 (Glaser, −5/20 °C), Mindestwärmeschutz DIN 4108-2 (fRsi). Die Baustoffe tragen Richtwerte – für den Nachweis die Bemessungswerte der eingebauten Produkte eintragen.</p>
    </div>
  );
}

function Nachweis(p: Mitte) {
  const d = ausMitte(p);
  const drucken = () => { if (!d.nachweis()) d.eintragen('vorhaben', d.g().vorhaben); const n = d.nachweis(); if (n) druckOeffnen('waermeschutz.nachweis', n.id); };
  const off = () => d.zeilen().filter((z) => z.ok === false).length;
  return (
    <div class="kos-seite">
      <div class="kos-zwei">
        <section class="kos-karte"><h3>Nachweis als PDF</h3>
          <p>Bauvorhaben und Ergebnis, Übersicht der Bauteile, je Bauteil die Schichten mit λ, R und U gegen die Anforderung – auf Wunsch Temperaturverlauf und Tauwasser (Glaser). Drucken, Senden und Ablegen im Projektordner wie bei jedem Ausdruck.</p>
          <Show when={off()}><p class="kos-hinweis">{off()} {off() === 1 ? 'Bauteil erfüllt' : 'Bauteile erfüllen'} die Anforderung nicht.</p></Show>
          <p><button type="button" class="knopf haupt" disabled={!d.zeilen().length} onClick={drucken}>Nachweis drucken …</button></p>
        </section>
        <section class="kos-karte"><h3>Eingereicht</h3>
          <NFeld d={d} name="eingereicht" /><NFeld d={d} name="notiz" />
        </section>
      </div>
    </div>
  );
}

// ---------- Karte eines Bauteils: Schichten des Aufbaus und das Ergebnis ----------
/** Glaser-Diagramm: über der diffusionsäquivalenten Luftschichtdicke der Sättigungsdampfdruck und der Dampfdruck (Tauperiode). */
function Glaser(p: { z: WsZeile }) {
  const B = 420, H = 180, L = 40, R = 12;
  const g = () => p.z.r!.glaser, sd = () => Math.max(g().sdGes, 0.01), pmax = () => Math.max(...g().knoten.map((k) => k.ps), g().pi) * 1.05;
  const x = (s: number) => L + (s / sd()) * (B - L - R), y = (v: number) => 8 + (1 - v / pmax()) * (H - 28);
  return (
    <svg class="ws-grafik" viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Dampfdruck nach Glaser">
      <For each={grenzen(g()).slice(1, -1)}>{(k) => <line x1={x(k.sd)} x2={x(k.sd)} y1={8} y2={H - 20} stroke="var(--rand)" />}</For>
      <polyline fill="none" stroke="var(--akzent)" stroke-width="2" points={g().knoten.map((k) => `${x(k.sd)},${y(k.ps)}`).join(' ')} />
      <polyline fill="none" stroke="var(--gefahr)" stroke-width="2" stroke-dasharray={g().tauwasser ? undefined : '5 3'} points={g().linie.map((k) => `${x(k.sd)},${y(k.p)}`).join(' ')} />
      <text x={4} y={y(g().pi)} class="ws-klein">{de(g().pi, 0)} Pa</text>
      <text x={L} y={H - 4} class="ws-klein">sd 0 (innen)</text><text x={B - R} y={H - 4} text-anchor="end" class="ws-klein">sd {de(g().sdGes, 2)} m (außen)</text>
    </svg>
  );
}

/** Hitzeschutz (wie bisher, DIN EN ISO 13786): die Temperaturwelle außen (±10 K, Höchstwert 15 Uhr) und innen über zwei Tage – gedämpft um das
 *  Dekrement, verschoben um die Phasenverschiebung. */
function Hitze(p: { z: WsZeile }) {
  const B = 420, H = 170, L = 30, R = 10, ym = 78, A = 52;
  const s = () => p.z.r!.sommer, x = (h: number) => L + (h / 48) * (B - L - R);
  const welle = (amp: number, vers: number) => Array.from({ length: 193 }, (_, i) => i / 4).map((h) => `${x(h).toFixed(1)},${(ym - amp * Math.cos(((h - 15 - vers) / 24) * 2 * Math.PI)).toFixed(1)}`).join(' ');
  return (
    <svg class="ws-grafik" viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Temperaturwelle außen und innen über zwei Tage">
      <For each={[0, 6, 12, 18, 24, 30, 36, 42, 48]}>{(h) => <><line x1={x(h)} x2={x(h)} y1={16} y2={H - 34} stroke="var(--rand)" /><text x={x(h)} y={H - 22} text-anchor="middle" class="ws-klein">{h} h</text></>}</For>
      <line x1={L} x2={B - R} y1={ym} y2={ym} stroke="var(--rand-stark)" />
      <polyline fill="none" stroke="var(--gefahr)" stroke-width="2" points={welle(A, 0)} />
      <polyline fill="none" stroke="var(--akzent)" stroke-width="2" points={welle(A * Math.min(1, s().dekrement), s().phasenverschiebung)} />
      <text x={(x(15) + x(15 + s().phasenverschiebung)) / 2} y={ym - A - 6} text-anchor="middle" class="ws-klein">um {de(s().phasenverschiebung, 1)} h verschoben</text>
      <text x={L} y={H - 6} class="ws-klein" fill="var(--gefahr)">außen ±10 K</text>
      <text x={L + 110} y={H - 6} class="ws-klein" fill="var(--akzent)">innen ±{de(10 * Math.min(1, s().dekrement), 1)} K</text>
    </svg>
  );
}

/** Was zu einem neuen Aufbau gehört: Name und Schichten (Werte einer aufbau_schicht, ohne Zusammenhang) – aus einem Muster oder dem Bauteilkatalog. */
interface Vorlage { name: string; schichten: Werte[]; titel: string }
const ZUSAMMENHANG = ['projekt', 'version', 'aufbau', 'reihe', 'kennung', 'teile'];
/** Ein Musteraufbau als Vorlage – die Baustoffe kommen aus dem Katalog (fehlt einer: null). */
function ausMuster(m: Muster): Vorlage | null {
  const stoff = new Map(lebende('baustoff').map((x) => [String(x.werte.kennung ?? ''), x]));
  if (musterBaustoffe(m).some((k) => !stoff.has(baustoffKennung(k)))) return null;
  return { name: m.name, titel: `Musteraufbau „${m.name}“ übernommen`, schichten: aufbauSchichten(m).map((x) => {
    const st = stoff.get(baustoffKennung(x.b))!;
    return { material: String(st.werte.name ?? ''), dicke: x.d, baustoff: st.id, ...(x.gefach ? { gefach_baustoff: stoff.get(baustoffKennung(x.gefach.b))!.id, gefach_breite: x.gefach.breite, gefach_abstand: x.gefach.abstand } : {}) };
  }) };
}
const katalogSchichten = (k: Zeile): Werte[] => { const L = jsonAus<Werte[]>(k.werte.schichten, []); return Array.isArray(L) ? L : []; };
const ausKatalog = (k: Zeile): Vorlage => ({ name: String(k.werte.name ?? ''), titel: `Aufbau „${String(k.werte.name ?? '')}“ aus dem Bauteilkatalog`, schichten: katalogSchichten(k) });

/** Neuer Aufbau im Gebäudemodell für dieses Bauteil (in der geltenden Version) – leer (die Schichten trägt man danach hier ein) oder aus
 *  einer Vorlage mit ihren Schichten (wie bisher „＋ Bauteil … als Musteraufbau oder aus dem Bauteilkatalog des Büros“). */
function aufbauAnlegen(b: Zeile, vorlage?: Vorlage) {
  const pr = String(b.werte.projekt ?? ''), v = modellVersion(pr);
  if (!v) { hinweis('Für das Projekt gibt es noch kein Gebäudemodell – erst dort eine Version anlegen.'); return; }
  const id = neueKennung(), typ = String(b.werte.typ), fest = { projekt: pr, version: v.id };
  const schichten = (vorlage?.schichten ?? []).map((w, i) => ({ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...w, ...fest, aufbau: id, reihe: i + 1 } }));
  ausfuehrenMehrere([{ objekt: 'aufbau', art: 'anlegen', objektId: id, werte: { ...fest, name: vorlage?.name ?? String(b.werte.name || typTitel(typ)), art: AUFBAU_ART[typ] ?? '' } }, ...schichten,
    { objekt: 'ws_bauteil', art: 'aendern', objektId: b.id, werte: { aufbau: id } }], vorlage?.titel ?? 'Aufbau für das Bauteil anlegen');
}
/** Musteraufbau oder Aufbau aus dem Bauteilkatalog des Büros wählen: die zur Art des Bauteils oben, die übrigen über die Suche. */
function VorlageWahl(p: { b: Zeile }) {
  const typ = () => String(p.b.werte.typ), katalog = () => lebende('ws_katalog');
  const opt = (passt: boolean) => [
    ...katalog().filter((k) => (k.werte.typ === typ()) === passt).map((k) => ({ wert: `k:${k.id}`, titel: `Bauteilkatalog des Büros – ${String(k.werte.name ?? '')}` })),
    ...MUSTER.map((x, i) => ({ x, i })).filter(({ x }) => (x.typ === typ()) === passt).map(({ x, i }) => ({ wert: `m:${i}`, titel: `${x.gruppe} – ${x.name}` }))];
  const waehlen = (w: string) => {
    if (w.startsWith('k:')) { const k = sicht.ws_katalog?.[w.slice(2)]; if (k) aufbauAnlegen(p.b, ausKatalog(k)); return; }
    const v = ausMuster(MUSTER[Number(w.slice(2))]!);
    if (!v) { hinweis('Die Baustoffe des Musters fehlen im Katalog – unter Verwaltung → Updates die Baustoffe einspielen.', { art: 'fehler' }); return; }
    aufbauAnlegen(p.b, v);
  };
  return <Auswahlliste titel="Musteraufbau oder Bauteilkatalog" platzhalter="Musteraufbau oder Katalog …" wert={null} optionen={opt(true)} weitere={{ titel: 'Andere Bauteile', optionen: opt(false) }} onWert={waehlen} />;
}
/** Den Aufbau eines Bauteils in den Bauteilkatalog des Büros übernehmen (wie bisher) – die neue Karte zeigt ihn zum Umbenennen. */
function inDenKatalog(b: Zeile, a: Zeile) {
  const id = neueKennung(), schichten = [...lebendeMit('aufbau_schicht', 'aufbau', a.id)].sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe))
    .map((x) => Object.fromEntries(Object.entries(x.werte).filter(([k, w]) => !ZUSAMMENHANG.includes(k) && w != null && w !== '')));
  ausfuehren({ objekt: 'ws_katalog', art: 'anlegen', objektId: id, werte: { name: String(a.werte.name ?? ''), typ: String(b.werte.typ ?? ''), herkunft: projektTitel(String(b.werte.projekt ?? '')), schichten: JSON.stringify(schichten) } },
    `„${String(a.werte.name ?? '')}“ in den Bauteilkatalog übernommen`);
  karteOeffnen({ objekt: 'ws_katalog', id, titel: 'Bauteilkatalog des Büros' });
}
const projektTitel = (id: string) => projektTitelVon(sicht.projekt?.[id]?.werte, ' · ');
/** Karte eines Katalog-Aufbaus: die Schichten (wie im Plan) zum Nachsehen. */
function KatalogSchichten(p: { k: Zeile }) {
  const stoffName = (id: unknown) => String(sicht.baustoff?.[String(id ?? '')]?.werte.name ?? '');
  return <table class="kos-zeilen" aria-label="Schichten"><thead><tr><th>Schicht (außen → innen, Decken oben → unten)</th><th class="zahl">Dicke cm</th><th>Baustoff</th><th>Gefach</th></tr></thead>
    <tbody><For each={katalogSchichten(p.k)} fallback={<tr><td colspan="4" class="still-text">Keine Schichten.</td></tr>}>{(x) =>
      <tr><td>{String(x.material ?? '')}</td><td class="zahl">{de(Number(x.dicke) || 0, 2)}</td><td>{stoffName(x.baustoff)}</td>
        <td>{x.gefach_baustoff ? `${stoffName(x.gefach_baustoff)} ${de(Number(x.gefach_breite) || 0, 1)}/${de(Number(x.gefach_abstand) || 0, 1)} cm` : ''}</td></tr>}</For></tbody></table>;
}

// Arbeitsstand im Wärmeschutz (Wunsch 05.12.2026): Schichten ändern sich hier erst in einer Kopie des Aufbaus (Feld „ursprung“ – kein
// Bauteil des Modells zeigt darauf, darum nicht in Kosten und LV; Liste und Auswahl im Modell lassen sie weg); ↩ gibt sie ins Gebäudemodell
// zurück – dann rechnen Kosten und Ausschreibung damit.
const BAUPHYSIK = ['material', 'dicke', 'baustoff', 'lambda', 'mu', 'sd', 'gefach_baustoff', 'gefach_breite', 'gefach_abstand', 'gefach_flucht'];
const schichtenVon = (a: string) => [...lebendeMit('aufbau_schicht', 'aufbau', a)].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0));
function arbeitsstand(b: Zeile, a: Zeile) {
  const id = neueKennung();   // in der Version des Modells (Versionen gehören zu ihrem Bereich) – Liste und Auswahl im Modell zeigen sie nicht (ursprung)
  ausfuehrenMehrere([{ objekt: 'aufbau', art: 'anlegen', objektId: id, werte: { ...a.werte, ursprung: a.id } },
    ...schichtenVon(a.id).map((s) => ({ objekt: 'aufbau_schicht', art: 'anlegen' as const, objektId: neueKennung(), werte: { ...s.werte, aufbau: id } })),
    { objekt: 'ws_bauteil', art: 'aendern', objektId: b.id, werte: { aufbau: id } }], `Schichten von „${String(a.werte.name ?? '')}“ im Wärmeschutz ändern`, true);   // Kopie mit ihren Werten – der Arbeitsstand ist noch nicht auf Aussagen umgestellt
}
/** ↩ (zurueck) bzw. verwerfen: das Bauteil zeigt wieder auf den Aufbau des Modells, die Kopie geht weg. */
function arbeitsstandEnde(b: Zeile, k: Zeile, zurueck: boolean) {
  const ur = String(k.werte.ursprung), alt = schichtenVon(ur), neu = schichtenVon(k.id), befehle: Parameters<typeof ausfuehrenMehrere>[0] = [];
  if (zurueck) {
    neu.forEach((s, i) => {
      const w = Object.fromEntries(BAUPHYSIK.map((f) => [f, s.werte[f] ?? null]));
      if (alt[i]) { const d = Object.fromEntries(Object.entries(w).filter(([f, v]) => (alt[i]!.werte[f] ?? null) !== v)); if (Object.keys(d).length) befehle.push({ objekt: 'aufbau_schicht', art: 'aendern', objektId: alt[i]!.id, werte: d }); }
      else befehle.push({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: neueKennung(), werte: { ...s.werte, projekt: sicht.aufbau?.[ur]?.werte.projekt ?? null, version: sicht.aufbau?.[ur]?.werte.version ?? null, aufbau: ur } });
    });
    alt.slice(neu.length).forEach((s) => befehle.push({ objekt: 'aufbau_schicht', art: 'loeschen', objektId: s.id }));
  }
  befehle.push({ objekt: 'ws_bauteil', art: 'aendern', objektId: b.id, werte: { aufbau: ur } }, ...neu.map((s) => ({ objekt: 'aufbau_schicht', art: 'loeschen' as const, objektId: s.id })), { objekt: 'aufbau', art: 'loeschen', objektId: k.id });
  ausfuehrenMehrere(befehle, zurueck ? `Schichten von „${String(k.werte.name ?? '')}“ ins Gebäudemodell` : 'Arbeitsstand im Wärmeschutz verworfen', true);
  if (zurueck) hinweis('Ins Gebäudemodell übernommen – Kosten und Ausschreibung rechnen jetzt damit.');
}

function BauteilBauphysik(p: { b: Zeile }) {
  const d = wsDaten(() => String(p.b.werte.projekt ?? ''), () => String(p.b.werte.version ?? ''));
  const z = () => d.zeilen().find((x) => x.id === p.b.id);
  const aufbau = () => (p.b.werte.aufbau ? sicht.aufbau?.[String(p.b.werte.aufbau)] : undefined);
  const schreiben = () => darf('aufbau_schicht', 'schreiben') && darf('aufbau', 'schreiben');
  // Schichtaufbau (Ergebnisleiste, Querschnitt): bearbeiten nur im Arbeitsstand – wie die Liste der Schichten
  const schichten = () => { const a = aufbau(); return a && !a.geloescht ? schichtenVon(a.id) : []; };
  const bearbeitbar = () => schreiben() && !!aufbau()?.werte.ursprung;
  const fest = () => ({ projekt: aufbau()?.werte.projekt ?? null, version: aufbau()?.werte.version ?? null, aufbau: aufbau()?.id ?? null });
  return (
    <Show when={z()}>{(x) => <>
      <Show when={ohneSchichten(x().typ) && aufbau() && !aufbau()!.geloescht && zahlOderNull(p.b.werte.uw) == null && x().u != null}>
        <p class="still-text">U-Wert {de(x().u)} W/(m²K) aus dem Gebäudemodell: „{String(aufbau()!.werte.name ?? '')}“. Ein Wert laut Datenblatt oben geht vor.</p></Show>
      <Show when={!ohneSchichten(x().typ)}>
        <Show when={aufbau() && !aufbau()!.geloescht ? aufbau() : undefined} fallback={<p class="still-text">Oben einen Aufbau aus dem Gebäudemodell wählen{schreiben() ? ' oder ' : '.'}<Show when={schreiben()}><button type="button" class="knopf klein" onClick={() => aufbauAnlegen(p.b)}>Neuer Aufbau</button> oder <span class="ws-muster"><VorlageWahl b={p.b} /></span></Show></p>}>
          {(a) => <>
            <Unterliste titel="Schichten (wie im Plan: außen → innen, Decken oben → unten)" objekt="aufbau_schicht" fest={{ projekt: a().werte.projekt ?? null, version: a().werte.version ?? null, aufbau: a().id }} nurLesen={!a().werte.ursprung}
              haupt="material" neben={['dicke', 'baustoff', 'lambda', 'mu']} platzhalter="Schicht eingeben und Enter" verschieben
              zusatz={(s) => <button type="button" class="knopf klein still" title="Gefach (Sparren, Ständer, Balken): zweiter Baustoff mit Breite und Abstand"
                onClick={() => karteOeffnen({ objekt: 'aufbau_schicht', id: s.id, titel: `Gefach – ${String(s.werte.material || 'Schicht')}`, nurGruppen: ['Gefach'] })}>{s.werte.gefach_baustoff ? 'Gefach ✓' : 'Gefach …'}</button>} />
            <Show when={a().werte.ursprung} fallback={<p class="still-text klein-text">Der Aufbau „{String(a().werte.name ?? '')}“ kommt aus dem Gebäudemodell.
                <Show when={schreiben()}> <button type="button" class="knopf klein" onClick={() => arbeitsstand(p.b, a())}>Schichten hier ändern</button></Show>
                <Show when={darf('ws_katalog', 'schreiben')}> <button type="button" class="knopf klein still" onClick={() => inDenKatalog(p.b, a())}>In den Bauteilkatalog …</button></Show></p>}>
              <p class="still-text klein-text">Arbeitsstand im Wärmeschutz – das Gebäudemodell (Kosten, Ausschreibung) ändert sich erst mit ↩.
                <Show when={schreiben()}> <button type="button" class="knopf klein haupt" onClick={() => arbeitsstandEnde(p.b, a(), true)}>↩ Ins Gebäudemodell</button>
                  <button type="button" class="knopf klein still" onClick={() => arbeitsstandEnde(p.b, a(), false)}>Verwerfen</button></Show></p>
            </Show>
          </>}
        </Show>
      </Show>
      <section class="ws-ergebnis" aria-label="Ergebnis">
        <Ergebnisleiste z={x()} schichten={schichten()} schreiben={bearbeitbar()} />
        <Show when={x().flaeche != null}><p class="still-text klein-text">{de(x().flaeche, 1)} m²{x().flaecheAusModell ? ' (aus dem Gebäudemodell)' : ''}</p></Show>
        <Show when={x().fehlt.length}><p class="kos-hinweis">Ohne λ: {x().fehlt.join(', ')} – Baustoff wählen oder λ eintragen.</p></Show>
        <Show when={x().r}>{(r) => <>
          <Show when={r().u.inhomogen}><p class="still-text klein-text">Mit Gefachen: R oben {de(r().u.rOben)} / unten {de(r().u.rUnten)} m²K/W{r().u.zulaessig ? '' : ' – Verhältnis über 1,5: das vereinfachte Verfahren ist nicht zulässig'}.</p></Show>
          <p>Mindestwärmeschutz: <span class={`kos-ampel ${r().frsi >= 0.7 ? 'gut' : 'gefahr'}`}>fRsi {de(r().frsi)} {r().frsi >= 0.7 ? '≥' : '<'} 0,70</span> · Tauwasser: {r().glaser.tauwasser
            ? <span class={`kos-ampel ${r().glaser.trocknet && r().glaser.mc <= 1 ? 'warn' : 'gefahr'}`}>{de(r().glaser.mc, 3)} kg/m², Verdunstung {de(r().glaser.mev, 3)} kg/m² – {r().glaser.trocknet ? 'trocknet aus' : 'trocknet nicht aus'}</span>
            : <span class="kos-ampel gut">kein Tauwasser</span>}</p>
          <For each={r().glaser.holz}>{(h) => <p class={`kos-ampel ${h.zunahme <= h.grenze ? 'gut' : 'gefahr'}`}>Holzfeuchte {h.name}: +{de(h.zunahme * 100, 1)} % (zulässig {de(h.grenze * 100, 0)} %)</p>}</For>
          <p class="still-text">Sommer: Phasenverschiebung {de(r().sommer.phasenverschiebung, 1)} h · Dekrement {de(r().sommer.dekrement)} · Dicke {de(r().dicke * 100, 1)} cm · {de(r().masse, 0)} kg/m²</p>
          <Querschnitt z={x()} schichten={schichten()} schreiben={bearbeitbar()} fest={fest()} /><Gefachdraufsicht z={x()} schichten={schichten()} /><Glaser z={x()} /><Hitze z={x()} />
        </>}</Show>
      </section>
    </>}</Show>
  );
}

// ---------- Aus dem Gebäudemodell ----------
/** Für jeden Aufbau der Hüllbauteile (Außenwand, Dach, Bodenplatte oder Lage außen) ein Bauteil im Nachweis – was schon drin ist, bleibt. Fenster und
 *  Türen haben keine Schichten: Sie kommen mit, wenn ihr Aufbau einen U-Wert trägt. */
export function ausDemModell(projekt: string, version: string, vorhanden: Zeile[], neubau: boolean) {
  const da = new Set(vorhanden.map((b) => String(b.werte.aufbau ?? '')));
  const huelle = bauteileNachher(modellVersion(projekt)?.id).filter((b) => b.werte.aufbau && (!['fenster', 'tuer'].includes(String(b.werte.art)) || zahlOderNull(sicht.aufbau?.[String(b.werte.aufbau)]?.werte.u_wert) != null) && (['aussenwand', 'dach', 'bodenplatte'].includes(String(b.werte.art)) || b.werte.lage === 'aussen'));
  const dachform = lebende('gebaeude').find((g) => g.werte.projekt === projekt && g.werte.version === modellVersion(projekt)?.id)?.werte.dachform;
  const neu: Werte[] = [], liste = [...vorhanden] as { werte: Werte }[];
  for (const a of [...new Set(huelle.map((b) => String(b.werte.aufbau)))].filter((a) => !da.has(a))) {
    const auf = sicht.aufbau?.[a]; if (!auf || auf.geloescht) continue;
    const art = huelle.find((b) => b.werte.aufbau === a)!.werte.art, w = { ...neuesBauteil(liste, typVonArt(auf.werte.art || art, dachform), neubau), name: String(auf.werte.name ?? ''), aufbau: a, projekt, version };
    neu.push(w); liste.push({ werte: w });
  }
  if (!neu.length) { hinweis(modellVersion(projekt) ? 'Alle Aufbauten der Hüllbauteile stehen schon im Nachweis.' : 'Für das Projekt gibt es noch kein Gebäudemodell.'); return; }
  ausfuehrenMehrere(neu.map((w) => ({ objekt: 'ws_bauteil', art: 'anlegen' as const, objektId: neueKennung(), werte: w })), `${neu.length} ${neu.length === 1 ? 'Bauteil' : 'Bauteile'} aus dem Gebäudemodell`);
}

// ---------- Abfolge und Menüleiste ----------
function abfolge(p: Mitte, ansicht: string) {
  const d = ausMitte(p), z = d.zeilen();
  const offen = z.filter((x) => x.u == null).length, nicht = z.filter((x) => x.ok === false).length;
  const schritte = [{ id: 'grundlagen', titel: 'Grundlagen' }, { id: 'bauteile', titel: 'Bauteile', offen }, { id: 'pruefung', titel: 'Prüfung', offen: nicht }, { id: 'nachweis', titel: d.nachweis()?.werte.eingereicht ? 'Eingereicht' : 'Nachweis' }];
  const stand = !z.length ? (d.nachweis() ? 'bauteile' : 'grundlagen') : offen ? 'bauteile' : nicht ? 'pruefung' : 'nachweis';
  return { schritte, stand, hier: ansicht.split('.')[1] };
}
const wsKnoepfe = () => [
  ...(darf('version', 'schreiben') ? [{ titel: 'Nachweis', zeichen: 'neu', gruppe: 'Neu', tun: () => neueVersionOeffnen() }] : []),
  { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Ausgabe', rechts: true, tun: () => appOeffnen('waermeschutz', 'nachweis') },
];
const [rechts3d, setRechts3d] = createSignal<string | null>(null);
export const WAERMESCHUTZ_OBEN: Anpassung = { abfolge, linksTitel: 'Nachweis', knoepfe: wsKnoepfe };
export const WAERMESCHUTZ_MITTE: Record<string, Anpassung> = {
  'waermeschutz.grundlagen': { mitte: (p) => <Grundlagen {...p} />, ohneNeu: true, menueMitte: () => <></> },
  'waermeschutz.pruefung': { mitte: (p) => <Pruefung {...p} />, ohneNeu: true, menueMitte: () => <></> },
  'waermeschutz.nachweis': { mitte: (p) => <Nachweis {...p} />, ohneNeu: true, menueMitte: () => <></> },
  'waermeschutz.bauteile': {
    // rechts wie bisher der Reiter „3D“: das Gebäude nach dem Nachweis gefärbt, Klick wählt das Bauteil
    detailsReiter: (m) => { const d = ausMitte(m);
      return { reiter: [{ titel: '3D', inhalt: () => <Waermeschutz3d projekt={d.projekt()} zeilen={d.zeilen} gewaehlt={m.gewaehlt} onWahl={m.onWahl} /> }], wahl: rechts3d, onWahl: setRechts3d }; },
    knoepfe: (zus) => [...wsKnoepfe(), ...(darf('ws_bauteil', 'schreiben') ? [{ titel: 'Aus dem Gebäudemodell', zeichen: 'gebaeude', gruppe: 'Modell',
      tun: () => { const pr = String(zus.projekt ?? ''), v = String(zus.version ?? ''); ausDemModell(pr, v, lebendeMit('ws_bauteil', 'version', v),
        grundlagen(lebende('ws_nachweis').find((n) => n.werte.version === v)?.werte).vorhaben === 'neubau'); } }] : [])],
  },
};
/** Karte eines Aufbaus im Bauteilkatalog des Büros: seine Schichten. */
export const WS_KATALOG: Anpassung = { kartenZusatz: (z) => <KatalogSchichten k={z} /> };
/** Stellschrauben des Objekts: Karte mit Schichten und Ergebnis; neues Bauteil mit Kürzel und Maßnahme wie bisher. */
export const WS_BAUTEIL: Anpassung = {
  kartenZusatz: (z) => <BauteilBauphysik b={z} />,
  neuVorgabe: (vorhandene, schon) => neuesBauteil(vorhandene, 'wand', grundlagen(lebende('ws_nachweis').find((n) => n.werte.version === schon.version)?.werte).vorhaben === 'neubau'),
};
