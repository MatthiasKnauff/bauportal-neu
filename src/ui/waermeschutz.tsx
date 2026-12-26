// App Wärmeschutz in der Oberfläche (wie bisher der Bauteilnachweis): Abfolge Grundlagen → Bauteile → Prüfung → Nachweis. Die Bauteile
// zeigen auf Aufbauten des Gebäudemodells – deren Schichten (Baustoff aus dem Katalog) stehen in der Karte des Bauteils, gerechnet wird
// beim Tippen (module/waermeschutz: physik.ts, regeln.ts, nachweis.ts). Der Nachweis (Grundlagen) entsteht beim ersten Eintragen.
import { projektTitel as projektTitelVon, jsonAus, zahlOderNull } from '../kern/werttext';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Wert, Werte } from '../kern/modell';
import { heuteIso } from '../kern/datum';
import { neuesBauteil } from '../module/waermeschutz/beipackzettel';
import { bauantragEingereicht, de, grenzen, grundlagen, typTitel, zehnProzent, zeilen, type Daten, type Zeile as WsZeile, vomGebaeude, bauteileIm } from '../module/waermeschutz/nachweis';
import { belegeAusZeilen } from '../module/gebaeudewissen/aussagen';
import { AUFBAU_ART, fassung, ohneSchichten, sollVon } from '../module/waermeschutz/regeln';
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
import { schichtenVon } from './aufbauwert';
import { modellVersion } from './lvquelle';
import { gueltigeVersion } from './projekt';
import { belegVorgabe, belegWaehlen } from './gebaeudeeingabe';
import { GEGEN } from '../module/gebaeudemodell/wissenmodell';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { huelleAus, huellflaeche, unbeheizt, wsZustand } from '../module/waermeschutz/huelle';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { AltnachweisHinweis } from './altnachweis';
import { Waermeschutz3d } from './waermeschutz3d';

const feld = feldVon;
const KLASSE = ['gut', 'gut', 'warn', 'gefahr', 'gefahr'] as const;

/** Was an einem Bauteil gesagt ist – für seinen heutigen Stand. */
const gesagtAn = (projekt: string) => ({ angaben: (id: string) => lebendeMit('angabe', 'traeger', id), beziehungen: (id: string) => lebendeMit('beziehung', 'von', id), belege: () => belegeAusZeilen(lebendeMit('beleg', 'projekt', projekt)) });
/** Alles, was die Ansichten eines Nachweises brauchen – je Projekt und Version. `versuch`: Dicken (je Schicht), mit denen nur gerechnet wird – nichts davon ist gespeichert. */
export function wsDaten(projekt: () => string, version: () => string, versuch: () => Record<string, number> = () => ({})) {
  const nachweis = () => lebende('ws_nachweis').find((n) => n.werte.version === version()) as Zeile | undefined;
  const modellV = () => gueltigeVersion(projekt(), 'gebaeudemodell')?.id ?? '';
  const teile = createMemo(() => bauteileIm(nachweis()?.werte, lebendeMit('bauteil', 'version', modellV()), gesagtAn(projekt())));
  const kalt = createMemo(() => unbeheizt(teile(), lebendeMit('geschoss', 'version', modellV()), wsZustand(nachweis()?.werte)));
  const daten = (): Daten => ({
    bauteile: lebende('ws_bauteil').filter((b) => b.werte.version === version()),
    schichten: (a) => lebendeMit('aufbau_schicht', 'aufbau', a).map((s) => { const v = versuch()[s.id]; return v == null ? s.werte : { ...s.werte, dicke: v }; }),
    baustoff: (id) => (id ? sicht.baustoff?.[String(id)]?.werte : undefined),
    // ein Arbeitsstand von früher: die Fläche der Bauteile des Aufbaus, aus dem er entstanden ist
    modellFlaeche: (a0, kennung) => huellflaeche((wsZustand(nachweis()?.werte) === 'bestand' ? teile().filter((b) => b.werte.aufbau === (sicht.aufbau?.[a0]?.werte.ursprung || a0)) : lebendeMit('bauteil', 'aufbau', String(sicht.aufbau?.[a0]?.werte.ursprung || a0))), kennung, wsZustand(nachweis()?.werte), kalt()),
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
  const da = createMemo(() => { const geb = lebendeMit('gebaeude', 'version', gueltigeVersion(d.projekt(), 'gebaeudemodell')?.id ?? ''); return vomGebaeude({ projekt: sicht.projekt?.[d.projekt()]?.werte, gebaeude: geb, angaben: geb.flatMap((g) => lebendeMit('angabe', 'gebaeude', g.id)), belege: lebendeMit('beleg', 'projekt', d.projekt()) }); });
  const erbe = (f: 'nutzung' | 'gebaeudeklasse', von: string) => (da()[f] ? { wert: da()[f], von } : undefined), jahr = () => Number(d.nachweis()?.werte.baujahr || da().baujahr) || 0;
  return (
    <div class="kos-seite">
      <div class="kos-zwei">
        <section class="kos-karte"><h3>Grundlagen</h3>
          <NFeld d={d} name="vorhaben" erbe={{ wert: 'aenderung', von: 'Vorgabe' }} />
          <NFeld d={d} name="nutzung" erbe={erbe('nutzung', 'Gebäudemodell')} /><NFeld d={d} name="gebaeudeklasse" erbe={erbe('gebaeudeklasse', 'Projekt')} /><NFeld d={d} name="baujahr" erbe={Number(da().baujahr) ? { wert: Number(da().baujahr), von: 'Gebäudemodell' } : undefined} />
          <Show when={!d.nachweis()?.werte.baujahr && da().baujahr && !Number(da().baujahr)}><p class="still-text">Baujahr laut Gebäudemodell: {da().baujahr}</p></Show>
          <NFeld d={d} name="zustand" erbe={{ wert: 'ziel', von: 'Vorgabe' }} />
          <NFeld d={d} name="zone" erbe={{ wert: '19', von: 'Vorgabe' }} />
          <NFeld d={d} name="antrag_datum" erbe={d.eingereicht() ? { wert: d.eingereicht(), von: 'Bauantrag eingereicht' } : undefined} />
          <NFeld d={d} name="flaeche_aw" />
          <p class="still-text"><b>{d.fassung().text}</b>
            {d.g().vorhaben === 'neubau' ? ' · Neubau: Der Gesamtnachweis (Referenzgebäude, §§ 15 ff.) ist nicht Teil dieses Bauteilnachweises – die U-Werte hier dienen als Angabe.' : ''}
            {jahr() > 1983 ? ' · Bauteile nach dem 31.12.1983 errichtet: bei manchen Maßnahmen entfällt die Anforderung (Anlage 7, Fußnoten 2 und 5).' : ''}</p>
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

// Eine andere Dicke wird nur ausprobiert (Entscheidung von Matthias, 25.12.2026; Konzept: „Diese Module dürfen nicht unabhängig voneinander eigene Bauteilinformationen
// anlegen“): Gerechnet wird sofort, gespeichert erst mit „Übernehmen“ – im Gebäudemodell, mit Beleg. Kopien des Aufbaus (Feld „ursprung“, Wunsch vom 05.12.2026) entstehen
// nicht mehr; eine von früher lässt sich noch ins Gebäudemodell geben oder verwerfen.
const BAUPHYSIK = ['material', 'dicke', 'baustoff', 'lambda', 'mu', 'sd', 'gefach_baustoff', 'gefach_breite', 'gefach_abstand', 'gefach_flucht'];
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

/** Andere Dicken ausprobieren: Das Ergebnis der Karte rechnet sofort damit, gespeichert wird erst mit „Übernehmen“. Schließt man die Karte, ist der Versuch weg. */
function Ausprobieren(p: { aufbau: Zeile; dicken: Record<string, number>; setze: (d: Record<string, number>) => void; vorher?: WsZeile; jetzt: WsZeile; schreiben: boolean }) {
  const liste = () => schichtenVon(p.aufbau.id).filter((s) => Number(s.werte.dicke) > 0), geaendert = () => liste().filter((s) => p.dicken[s.id] != null);
  const tippen = (s: Zeile, text: string) => { const n = Number(text.replace(',', '.')), { [s.id]: _, ...rest } = p.dicken; p.setze(!text.trim() || !(n > 0) || n > 200 || n === Number(s.werte.dicke) ? rest : { ...rest, [s.id]: n }); };
  const [neu, setNeu] = createSignal(1);   // Verwerfen baut die Felder neu – mit den gespeicherten Dicken
  const uebernehmen = () => { ausfuehrenMehrere(geaendert().map((s) => ({ objekt: 'aufbau_schicht', art: 'aendern' as const, objektId: s.id, werte: { dicke: p.dicken[s.id]! } })), `Dicke aus dem Wärmeschutz: „${String(p.aufbau.werte.name ?? '')}“`); p.setze({}); };
  // was der Assistent führt, ändert man dort: Sonst stünde beim nächsten Rechnen wieder die Dicke aus den Angaben zum Gebäude da
  const gefuehrt = () => istGefuehrt(p.aufbau.werte.kennung);
  return (
    <section class="ws-versuch" aria-label="Ausprobieren"><p class="feld-titel">Andere Dicke ausprobieren (cm)</p>
      <Show when={neu()} keyed><div class="ws-versuch-liste"><For each={liste()}>{(s) => <label class="klein-text"><span>{String(s.werte.material || 'Schicht')}</span>
        <input class="feld-eingabe" inputmode="decimal" value={de(Number(s.werte.dicke), 1).replace(/,0$/, '')} onInput={(e) => tippen(s, e.currentTarget.value)} /></label>}</For></div></Show>
      <Show when={geaendert().length}>
        <p>{geaendert().map((s) => `${String(s.werte.material || 'Schicht')} ${de(Number(s.werte.dicke), 1)} → ${de(p.dicken[s.id]!, 1)} cm`).join(', ')}: U = {de(p.vorher?.u, 3)} → <b>{de(p.jetzt.u, 3)}</b><br />
          <span class="still-text klein-text">Nichts gespeichert – Kosten und Ausschreibung bleiben, bis du übernimmst.</span></p>
        <p><button type="button" class="knopf klein" onClick={() => { p.setze({}); setNeu(neu() + 1); }}>Verwerfen</button>
          <Show when={p.schreiben && !gefuehrt()}> <button type="button" class="knopf klein haupt" onClick={uebernehmen}>Ins Gebäudemodell übernehmen</button></Show></p>
        <Show when={gefuehrt()}><p class="still-text klein-text">Diesen Aufbau führt der Assistent. Die Dämmung wählst du dort in Schritt 3. <button type="button" class="knopf klein still" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Zum Assistenten</button></p></Show>
      </Show>
    </section>
  );
}

/** Der U-Wert eines Fensters oder einer Tür laut Datenblatt (Plan-Dokument, Punkt 5: Der Nachweis führt keine eigenen Bauteilangaben): Er wird am Aufbau im Gebäudemodell
 *  gespeichert, bei den Fenstern des Assistenten als Angabe zum Gebäude – mit dem gewählten Beleg. Nur ein Bauteil ohne solchen Aufbau hat ihn noch selbst. */
function Datenblatt(p: { b: Zeile; aufbau: Zeile | undefined; u: number | null }) {
  const eigen = () => zahlOderNull(p.b.werte.uw), a = () => (p.aufbau && !p.aufbau.geloescht ? p.aufbau : undefined), k = () => String(a()?.werte.kennung ?? '');
  const angabe = () => (/^gw:fenster[^:]*:/.test(k()) && a()!.werte.gebaeude ? (/^gw:fenster[^:]*:bestand/.test(k()) ? { eigenschaft: 'fenster_uw', zustand: 'bestand' } : { eigenschaft: 'fenster_uw_neu', zustand: 'ziel' }) : null);
  const ort = () => (angabe() ? 'gebaeude' : a() && !istGefuehrt(k()) ? 'aufbau' : 'nachweis');
  const da = () => lebendeMit('angabe', 'gebaeude', String(a()?.werte.gebaeude ?? '')).filter((x) => x.werte.eigenschaft === angabe()?.eigenschaft && x.werte.zustand === angabe()?.zustand);
  const setze = (text: string): void => {
    const n = text.trim() === '' ? null : Number(text.replace(',', '.')), pr = String(p.b.werte.projekt ?? ''); if (n != null && !(n > 0 && n < 10)) { hinweis('Der U-Wert liegt zwischen 0 und 10 W/(m²K).', { art: 'fehler' }); return; }
    if (ort() === 'nachweis') { feldAendern(modell('ws_bauteil'), p.b, feld('ws_bauteil', 'uw'), n); return; }
    if (eigen() != null) feldAendern(modell('ws_bauteil'), p.b, feld('ws_bauteil', 'uw'), null);
    if (ort() === 'aufbau') { feldAendern(modell('aufbau'), a()!, feld('aufbau', 'u_wert'), n); return; }
    const beleg = belegVorgabe(pr), w = angabe()!; if (!beleg) { belegWaehlen(pr, () => setze(text)); return; }
    const z = da().find((x) => x.werte.beleg === beleg), titel = 'U-Wert der Fenster laut Datenblatt';
    if (n == null) { if (z) ausfuehrenMehrere([{ objekt: 'angabe', art: 'loeschen', objektId: z.id }], titel); return; }
    ausfuehrenMehrere([z ? { objekt: 'angabe', art: 'aendern', objektId: z.id, werte: { zahl: n } } : { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: pr, version: a()!.werte.version ?? null, gebaeude: a()!.werte.gebaeude!, ...w, zahl: n, wort: '', einheit: 'W/(m²K)', beleg } }], titel);
  };
  return <div class="ws-datenblatt"><label class="klein-text"><span>U-Wert laut Datenblatt in W/(m²K)</span> <input class="feld-eingabe" inputmode="decimal" disabled={!darf(ort() === 'nachweis' ? 'ws_bauteil' : ort() === 'aufbau' ? 'aufbau' : 'angabe', 'schreiben')} value={de(p.u)} onChange={(e) => setze(e.currentTarget.value)} /></label>
    <p class="still-text klein-text">{ort() === 'nachweis' ? 'Steht nur in diesem Nachweis.' : <>Aus dem Gebäudemodell: „{String(a()!.werte.name ?? '')}“{eigen() != null ? ', überschrieben in diesem Nachweis' : ''}. Eine Änderung gilt für {ort() === 'gebaeude' ? 'alle Fenster dieses Zustands' : 'alle Bauteile mit diesem Aufbau'}.</>}</p></div>;
}

function BauteilBauphysik(p: { b: Zeile }) {
  const [dicken, setDicken] = createSignal<Record<string, number>>({}), pr = () => String(p.b.werte.projekt ?? ''), ve = () => String(p.b.werte.version ?? '');
  const d = wsDaten(pr, ve, dicken), ohneVersuch = wsDaten(pr, ve);
  const z = () => d.zeilen().find((x) => x.id === p.b.id), vorher = () => ohneVersuch.zeilen().find((x) => x.id === p.b.id);
  const aufbau = () => (p.b.werte.aufbau ? sicht.aufbau?.[String(p.b.werte.aufbau)] : undefined);
  const schreiben = () => darf('aufbau_schicht', 'schreiben') && darf('aufbau', 'schreiben');
  // Schichtaufbau (Ergebnisleiste, Querschnitt): bearbeiten nur im Arbeitsstand – wie die Liste der Schichten
  const schichten = () => { const a = aufbau(); return a && !a.geloescht ? schichtenVon(a.id).map((x) => (dicken()[x.id] == null ? x : { ...x, werte: { ...x.werte, dicke: dicken()[x.id]! } })) : []; };
  const bearbeitbar = () => schreiben() && !!aufbau()?.werte.ursprung;
  const fest = () => ({ projekt: aufbau()?.werte.projekt ?? null, version: aufbau()?.werte.version ?? null, aufbau: aufbau()?.id ?? null });
  return (
    <Show when={z()}>{(x) => <>
      <Show when={ohneSchichten(x().typ)}><Datenblatt b={p.b} aufbau={aufbau()} u={x().u} /></Show>
      <Show when={!ohneSchichten(x().typ)}>
        <Show when={aufbau() && !aufbau()!.geloescht ? aufbau() : undefined} fallback={<p class="still-text">Oben einen Aufbau aus dem Gebäudemodell wählen{schreiben() ? ' oder ' : '.'}<Show when={schreiben()}><button type="button" class="knopf klein" onClick={() => aufbauAnlegen(p.b)}>Neuer Aufbau</button> oder <span class="ws-muster"><VorlageWahl b={p.b} /></span></Show></p>}>
          {(a) => <>
            <Unterliste titel="Schichten (wie im Plan: außen → innen, Decken oben → unten)" objekt="aufbau_schicht" fest={{ projekt: a().werte.projekt ?? null, version: a().werte.version ?? null, aufbau: a().id }} nurLesen={!a().werte.ursprung}
              haupt="material" neben={['dicke', 'baustoff', 'lambda', 'mu']} platzhalter="Schicht eingeben und Enter" verschieben
              zusatz={(s) => <button type="button" class="knopf klein still" title="Gefach (Sparren, Ständer, Balken): zweiter Baustoff mit Breite und Abstand"
                onClick={() => karteOeffnen({ objekt: 'aufbau_schicht', id: s.id, titel: `Gefach – ${String(s.werte.material || 'Schicht')}`, nurGruppen: ['Gefach'] })}>{s.werte.gefach_baustoff ? 'Gefach ✓' : 'Gefach …'}</button>} />
            <Show when={a().werte.ursprung} fallback={<p class="still-text klein-text">Der Aufbau „{String(a().werte.name ?? '')}“ kommt aus dem Gebäudemodell.
                <Show when={darf('ws_katalog', 'schreiben')}> <button type="button" class="knopf klein still" onClick={() => inDenKatalog(p.b, a())}>In den Bauteilkatalog …</button></Show></p>}>
              <p class="still-text klein-text">Arbeitsstand von früher im Wärmeschutz – das Gebäudemodell (Kosten, Ausschreibung) ändert sich erst mit ↩.
                <Show when={schreiben()}> <button type="button" class="knopf klein haupt" onClick={() => arbeitsstandEnde(p.b, a(), true)}>↩ Ins Gebäudemodell</button>
                  <button type="button" class="knopf klein still" onClick={() => arbeitsstandEnde(p.b, a(), false)}>Verwerfen</button></Show></p>
            </Show>
            <Show when={!a().werte.ursprung}><Ausprobieren aufbau={a()} dicken={dicken()} setze={setDicken} vorher={vorher()} jetzt={x()} schreiben={schreiben()} /></Show>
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

// ---------- Die Hülle des Gebäudemodells ----------
const AN_DECKE = ['dachraum', 'keller', 'aussenluft', 'unbeheizt', 'beheizt'];
/** Über der Liste: für welchen Zustand gerechnet wird, was fehlt – und je Decke die Frage, was auf der anderen Seite liegt (Entscheidung von Matthias, 25.12.2026). */
function HuelleBand(p: { projekt: string; version: string }) {
  const nachweis = () => lebende('ws_nachweis').find((n) => n.werte.version === p.version)?.werte, v = () => gueltigeVersion(p.projekt, 'gebaeudemodell')?.id ?? '';
  const huelle = createMemo(() => huelleAus({ bauteile: bauteileIm(nachweis(), lebendeMit('bauteil', 'version', v()), gesagtAn(p.projekt)), geschosse: lebendeMit('geschoss', 'version', v()), ersetzt: lebendeMit('beziehung', 'version', v()).filter((x) => x.werte.art === 'ersetzt'), aufbau: (id) => sicht.aufbau?.[id],
    schichten: (id) => lebendeMit('aufbau_schicht', 'aufbau', id).map((x) => x.werte), dachform: lebendeMit('gebaeude', 'version', v())[0]?.werte.dachform, zustand: wsZustand(nachweis()) }));
  const antworten = (b: Zeile, w: string) => feldAendern(modell('bauteil'), b, feld('bauteil', 'grenzt_an'), w);
  return (
    <Show when={v()} fallback={<p class="kos-hinweis">Für das Projekt gibt es noch kein Gebäudemodell. Der Nachweis rechnet mit dessen Hülle. <button type="button" class="knopf klein" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Gebäude anlegen …</button></p>}>
      <div class="ws-huelle">
        <p class="still-text klein-text">Hülle des Gebäudemodells, {wsZustand(nachweis()) === 'ziel' ? 'geplanter Zustand' : 'Bestand heute'}{huelle().zeilen.some((x) => x.abgeleitet) ? '. Woran Außenwand, Dach, Fenster und Bodenplatte grenzen, ist abgeleitet, wo es im Gebäudemodell nicht steht' : ''}{huelle().ohneAufbau.length ? `. ${huelle().ohneAufbau.length} ${huelle().ohneAufbau.length === 1 ? 'Bauteil hat' : 'Bauteile haben'} noch keinen Aufbau und ${huelle().ohneAufbau.length === 1 ? 'fehlt' : 'fehlen'} hier` : ''}.</p>
        <For each={huelle().fragen}>{(b) => <p class="kos-hinweis">„{String(b.werte.name ?? 'Decke')}“ – was liegt auf der anderen Seite?{' '}
          <Show when={darf('bauteil', 'schreiben')}><For each={AN_DECKE}>{(w) => <><button type="button" class="knopf klein" onClick={() => antworten(b, w)}>{GEGEN.find((g) => g.wert === w)!.titel}</button>{' '}</>}</For></Show></p>}</For>
        <AltnachweisHinweis projekt={p.projekt} version={p.version} modell={v()} />
      </div>
    </Show>
  );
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
    // die Bauteile kommen aus dem Gebäudemodell (server/waermefolgen.ts) – eigene gibt es nicht mehr (Plan-Dokument, Punkt 5)
    ohneNeu: true, oben: (z) => <HuelleBand projekt={String(z.projekt ?? '')} version={String(z.version ?? '')} />, knoepfe: wsKnoepfe,
  },
};
/** Karte eines Aufbaus im Bauteilkatalog des Büros: seine Schichten. */
export const WS_KATALOG: Anpassung = { kartenZusatz: (z) => <KatalogSchichten k={z} /> };
/** Stellschrauben des Objekts: Karte mit Schichten und Ergebnis; neues Bauteil mit Kürzel und Maßnahme wie bisher. */
export const WS_BAUTEIL: Anpassung = {
  kartenZusatz: (z) => <BauteilBauphysik b={z} />,
  neuVorgabe: (vorhandene, schon) => neuesBauteil(vorhandene, 'wand', grundlagen(lebende('ws_nachweis').find((n) => n.werte.version === schon.version)?.werte).vorhaben === 'neubau'),
};
