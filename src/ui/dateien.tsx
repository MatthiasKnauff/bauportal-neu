// Modul „Pläne und Dateien“: der Ordner des gewählten Projekts auf dem Dateiserver.
// Setzt nur fertige Bausteine in den Rahmen: Baum (Ordner) | Tabelle (Inhalt) | Details (Datei).
// Die Dateien bleiben auf dem Dateiserver und werden nicht ins Gerät geholt – diese Ansicht braucht Verbindung.
import { ABLAGE_ID } from '../module/verwaltung/beipackzettel';
import { alleDateienLaden, type Gelistet } from './alledateien';
import { ordnernamenKnopf, projektordnerKnopf } from './projektordner';
import { ProjektFehlt } from './projektwahl';
import { DETAILS_ALLEIN, FensterKnopf, Kartenrahmen } from './baukasten/kartenrahmen';
import { detailsEmpfangen, detailsSenden } from './unterbau/fensterabgleich';
import { dateiZeigen } from './baukasten/ansehen';
import { dateiZiel } from '../kern/skizze';
import { base64 } from './baukasten/dateiwahl';
import { ablageZiel, setAblageZiel } from './dokumentablage';
import { anzahlMelden } from './ansichtanzahl';
import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount, type JSX } from 'solid-js';
import { auswahlAnlegen } from './baukasten/auswahl';
import { dateiMenue, dateiTaste, imPapierkorb, ordnerMenue, zugDarf, zugFallen, zugStart, type DateiOrt } from './dateiaktionen';
import { appOeffnen } from './sprung';
import { createStore } from 'solid-js/store';
import type { Zeile } from '../kern/befehl';
import type { ObjektModell } from '../kern/modell';

import { LEER, artWeg, erfuellt, umschalten, type Bedingung } from '../kern/filterbedingung';
import { FilterLinks, Filtersuche, type FilterArt } from './baukasten/filterkaesten';
import { darf, ruf } from './unterbau/api';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Baum, type Knoten } from './baukasten/baum';
import { groesse, type Eintrag } from './ordnerfenster';
import { Rahmen, type RahmenSteuer } from './baukasten/rahmen';
import { Tabelle } from './baukasten/tabelle';
import { Kacheln } from './baukasten/kacheln';
import { zeigeMenue } from './baukasten/kontextmenue';
import type { Knopf } from './baukasten/menueleiste';
import { gewaehltesProjekt } from './projekt';
import { OfficeFassungen, OfficeNeu, imOffice, officeAn, officeOeffnen } from './office';
import { endungVon as endung } from '../kern/ablageordner';
import { holen, merken, merkenText } from './unterbau/speicher';
import { PAPIERKORB } from '../kern/ablageordner';
import { MIT_VORSCHAU } from '../module/dateien/vorschauarten';
import { Mittetext } from './baukasten/leereseite';


// Der Inhalt der Projektordner, einmal geholt für alle Stellen (Dateien-Ansicht, Ordner beim Ablegen): Projekt|Pfad -> Einträge
const [inhalt, setInhalt] = createStore<Record<string, Eintrag[]>>({});
const schluessel = (projekt: string, pfad: string) => `${projekt}|${pfad}`;
export const ordnerInhalt = (projekt: string, pfad: string): Eintrag[] | undefined => inhalt[schluessel(projekt, pfad)];
/** Einen Ordner holen (neu: auch wenn er schon da ist) – Fehler gehen an den Aufrufer. */
export async function ordnerHolen(projekt: string, pfad: string, neu = false): Promise<void> {
  if (inhalt[schluessel(projekt, pfad)] && !neu) return;
  setInhalt(schluessel(projekt, pfad), (await ruf<{ eintraege: Eintrag[] }>(`/api/ablage/liste?projekt=${projekt}&pfad=${encodeURIComponent(pfad)}`)).eintraege);
}
export const ordnerVergessen = (projekt: string) => { for (const k of Object.keys(inhalt)) if (k.startsWith(`${projekt}|`)) setInhalt(k, undefined!); };
/** Der Projektordner hat sich auf dem Dateiserver geändert (z. B. Ordnernamen angeglichen): vergessen und die offene Ansicht von vorn lesen. */
const [ordnerStand, setOrdnerStand] = createSignal(0);
export const ordnerNeuLesen = (projekt: string) => { ordnerVergessen(projekt); setOrdnerStand(ordnerStand() + 1); };
/** Die Unterordner als Knoten für den Baum-Baustein – bis wohin geholt ist; „dazu“: Pfade, die es noch nicht gibt (werden angelegt). */
export function ordnerKnoten(projekt: string, wurzel: string, dazu: string[] = []): Knoten[] {
  const extra = new Set(dazu.flatMap((d) => d.split('/').filter(Boolean).map((_, i, t) => t.slice(0, i + 1).join('/'))));
  const unter = (p: string): Knoten[] => {
    const da = (ordnerInhalt(projekt, p) ?? []).filter((e) => e.ordner).map((e) => e.name);
    const neu = [...extra].filter((x) => x.split('/').length === (p ? p.split('/').length + 1 : 1) && (p ? x.startsWith(`${p}/`) : true) && !da.includes(x.split('/').pop()!)).map((x) => x.split('/').pop()!);
    return [...da.map((n) => ({ n, neu: false })), ...neu.map((n) => ({ n, neu: true }))].map(({ n, neu: istNeu }) => { const kind = p ? `${p}/${n}` : n;
      return { id: kind, titel: istNeu ? `${n} (wird angelegt)` : n, kinder: unter(kind), hatKinder: !istNeu && (!ordnerInhalt(projekt, kind) || (ordnerInhalt(projekt, kind) ?? []).some((e) => e.ordner)) }; });
  };
  return [{ id: '', titel: wurzel, kinder: unter('') }];
}
/** Ordner im Projektordner wählen (Baum-Baustein, gleicher Speicher wie die Dateien-Ansicht): der gewählte ist vorausgewählt und aufgeklappt. */
export function OrdnerBaum(p: { projekt: string; wurzel: string; gewaehlt: string; onWahl: (pfad: string) => void; onDoppelklick?: (pfad: string) => void }): JSX.Element {
  const [stoerung, setStoerung] = createSignal('');
  const kette = (pfad: string) => ['', ...pfad.split('/').filter(Boolean).map((_, i, t) => t.slice(0, i + 1).join('/'))];
  const holen = (pfad: string) => ordnerHolen(p.projekt, pfad).then(() => setStoerung(''), (e: Error) => setStoerung(e.message));
  // der Vorschlag und alles darüber gleich holen, damit er aufgeklappt dasteht
  createEffect(on(() => [p.projekt, p.gewaehlt], () => { for (const x of kette(p.gewaehlt)) if (!x || (ordnerInhalt(p.projekt, x.split('/').slice(0, -1).join('/')) ?? []).some((e) => e.ordner && e.name === x.split('/').pop())) void holen(x); }));
  const offen = kette(p.gewaehlt);
  return (
    <div class="ordner-baum">
      <Show when={!stoerung()} fallback={<p class="feld-fehler" role="alert">{stoerung()}</p>}>
        <Baum titel="Ordnerbaum des Projektordners" knoten={ordnerKnoten(p.projekt, p.wurzel, [p.gewaehlt])} gewaehlt={p.gewaehlt} offen={offen} onWahl={p.onWahl} onDoppelklick={p.onDoppelklick} onAuf={(id) => void holen(id)} symbol={() => '▤'} />
      </Show>
    </div>
  );
}

// So sieht eine Datei für den Tabellen-Baustein aus (nur Anzeige, kein Objekt der Datenbank).
const DATEI: ObjektModell = {
  name: 'datei', titel: 'Datei', titelMehrzahl: 'Dateien', anzeigeFeld: 'name', rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', inListe: true, breite: 380 },
    { name: 'art', titel: 'Art', art: 'text', inListe: true, breite: 110 },
    { name: 'groesse', titel: 'Größe', art: 'zahl', inListe: true, breite: 110 },
    { name: 'geaendert', titel: 'Geändert', art: 'text', inListe: true, breite: 160 },
  ],
};
const zeit = (iso: string) => new Date(iso).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' });

// ---------- Darstellung wie im bisherigen Bauportal: Liste oder Kacheln S / M / L (je Gerät gemerkt) ----------
type Form = 'liste' | 's' | 'm' | 'l';
const FORM = 'bp.dateien.form';
const GROESSEN: { form: Exclude<Form, 'liste'>; titel: string; breite: number }[] = [{ form: 's', titel: 'Klein', breite: 120 }, { form: 'm', titel: 'Mittel', breite: 180 }, { form: 'l', titel: 'Groß', breite: 280 }];
const [form, setFormRoh] = createSignal<Form>((() => { try { const f = localStorage.getItem(FORM); return f === 's' || f === 'm' || f === 'l' || f === 'liste' ? f : 'm'; } catch { return 'm'; } })());   // ab Werk Kacheln M (wie bisher)
const setForm = (f: Form) => { setFormRoh(f); merkenText(FORM, f); };
const kachelBreite = () => GROESSEN.find((g) => g.form === form())?.breite ?? 180;
/** Knöpfe „Liste“ und „Kacheln“ (mit Größe) für die Menüleiste – in beiden Dateiansichten gleich. */
const formKnoepfe = (): Knopf[] => [
  { titel: 'Liste', zeichen: 'tabelle', gruppe: 'Ansicht', an: form() === 'liste', tun: () => setForm('liste') },
  { titel: form() === 'liste' ? 'Kacheln' : `Kacheln ${GROESSEN.find((g) => g.form === form())!.titel.toLowerCase()}`, zeichen: 'kacheln', gruppe: 'Ansicht', an: form() !== 'liste',
    tun: (e) => zeigeMenue(e, GROESSEN.map((g) => ({ titel: `${g.form === form() ? '✓ ' : ''}${g.titel}`, tun: () => setForm(g.form) }))) },
];
export const vorschauAdresse = (projekt: string, pfad: string, geaendert: string, breite: number) =>
  `/api/ablage/vorschau?projekt=${projekt}&pfad=${encodeURIComponent(pfad)}&geaendert=${encodeURIComponent(geaendert)}&breite=${breite}`;
/** Eine Kachel: Vorschaubild (oder bei anderen Arten die Endung groß), darunter der Name. */
export function DateiKachel(p: { name: string; ordner?: boolean; vorschau?: string }) {
  const [fehlt, setFehlt] = createSignal(false);
  return (
    <figure class="datei-kachel" title={p.name}>
      <Show when={p.vorschau && !fehlt()} fallback={<div class="datei-kachel-art" classList={{ ordner: !!p.ordner }}>{p.ordner ? '▤' : (endung(p.name).toUpperCase() || 'Datei')}</div>}>
        <img src={p.vorschau} alt="" loading="lazy" decoding="async" onError={() => setFehlt(true)} />
      </Show>
      <figcaption>{p.name}</figcaption>
    </figure>
  );
}

export function DateienAnsicht() {
  const projekt = gewaehltesProjekt;
  const [pfad, setPfad] = createSignal('');
  const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);
  const [stoerung, setStoerung] = createSignal('');
  let rahmen!: RahmenSteuer;
  // rechte Seite im eigenen Browserfenster: es zeigt die gewählte Datei im gewählten Ordner (unterbau/fensterabgleich)
  if (DETAILS_ALLEIN) detailsEmpfangen('dateien', (x) => { const o = String(x.extra ?? ''); if (o !== pfad()) { setPfad(o); void hole(o); } setGewaehlt(x.gewaehlt); });
  else detailsSenden('dateien', () => ({ gewaehlt: gewaehlt(), reiter: null, extra: pfad() }), (offen) => rahmen?.detailsAbgedockt(offen));

  // geladene Ordner aus dem gemeinsamen Speicher (Pfad -> Inhalt)
  const ordner = new Proxy({} as Record<string, Eintrag[] | undefined>, { get: (_, k) => (projekt() ? ordnerInhalt(projekt()!.id, String(k)) : undefined) });
  const hole = async (p: string, neu = false) => {
    try { await ordnerHolen(projekt()!.id, p, neu); setStoerung(''); }
    catch (e) { if (p === pfad()) setStoerung((e as Error).message); }
  };
  // Projekt gewechselt (oder sein Ordner geändert): von vorn
  createEffect(on(() => [projekt()?.id, projekt()?.werte.ordner] as const, (neu, alt) => { if (alt && alt[0] === neu[0] && alt[1] !== neu[1] && projekt()) ordnerVergessen(projekt()!.id); setPfad(''); setGewaehlt(null); setStoerung(''); if (projekt()) void hole('', true); }));
  createEffect(on(ordnerStand, () => { setPfad(''); setGewaehlt(null); if (projekt()) void hole('', true); }, { defer: true }));
  const gehe = (p: string) => { setPfad(p); setGewaehlt(null); void hole(p); };

  const knoten = createMemo((): Knoten[] => (projekt() ? ordnerKnoten(projekt()!.id, String(projekt()!.werte.name ?? 'Projekt')) : []));   // ohne Projekt (Ansicht offen, Projekt noch nicht gewählt) gibt es keinen Baum
  const zeilen = createMemo((): Zeile[] => (ordner[pfad()] ?? []).map((e) => ({ id: e.name, geloescht: false,
    werte: { name: e.name, art: e.ordner ? 'Ordner' : (endung(e.name).toUpperCase() || 'Datei'), groesse: e.ordner ? null : e.groesse, geaendert: e.geaendert } })));
  const eintrag = (name: string | null) => (ordner[pfad()] ?? []).find((e) => e.name === name);
  const datei = createMemo(() => { const e = eintrag(gewaehlt()); return e && !e.ordner ? e : undefined; });
  const adresse = (name: string, laden = false) => `/api/ablage/datei?projekt=${projekt()!.id}&pfad=${encodeURIComponent(pfad() ? `${pfad()}/${name}` : name)}${laden ? '&laden=1' : ''}`;
  const oeffne = (z: Zeile) => { const e = eintrag(z.id); if (!e) return; if (e.ordner) gehe(pfad() ? `${pfad()}/${e.name}` : e.name); else zeigen(e.name); };
  // Fotos und PDFs im Fenster des Bauportals ansehen (mit ‹ › durch die übrigen im Ordner), alles andere herunterladen – nie ein neuer Tab
  // Skizze auf PDFs (E3): Ziel ist der Pfad im Projektordner
  const skizze = (name: string) => ({ projekt: projekt()!.id, ziel: dateiZiel(pfad() ? `${pfad()}/${name}` : name) });
  const zeigen = (name: string) => (imOffice(name) ? void officeOeffnen(projekt()!.id, pfad() ? `${pfad()}/${name}` : name, () => void hole(pfad(), true))
    : dateiZeigen((ordner[pfad()] ?? []).filter((x) => !x.ordner && !imOffice(x.name)).map((x) => ({ name: x.name, url: adresse(x.name), laden: adresse(x.name, true), skizze: skizze(x.name) })), name));
  const [neu, setNeu] = createSignal(false);

  const krumen = () => pfad().split('/').filter(Boolean);

  return (
    <Show when={projekt()} fallback={<Rahmen schluessel="dateien" inhalt={<ProjektFehlt />} />}>
      <Rahmen schluessel="dateien" steuer={(s) => (rahmen = s)}
        knoepfe={[...(officeAn() && darf('dokument', 'schreiben') ? [{ titel: 'Neu', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => setNeu(true) } as Knopf] : []),
          ...formKnoepfe(), { titel: 'Aktualisieren', zeichen: 'aktualisieren', gruppe: 'Ansicht', tun: () => void hole(pfad(), true) },
          // Namen im Projektordner ans Projekt angleichen (Kürzel der Vorlage, Stammordner) – mit Vorschau, danach neu lesen
          ...ordnernamenKnopf(projekt()?.id).map((k) => ({ ...k, gruppe: 'Ordner' }))]}
        menueMitte={
          <nav class="krumen" aria-label="Pfad">
            <button onClick={() => gehe('')}>{String(projekt()!.werte.name)}</button>
            <For each={krumen()}>{(t, i) => <><span aria-hidden="true">›</span><button onClick={() => gehe(krumen().slice(0, i() + 1).join('/'))}>{t}</button></>}</For>
          </nav>
        }
        baumTitel="Ordner"
        baum={<Baum titel="Ordner" knoten={knoten()} gewaehlt={pfad()} onWahl={gehe} onAuf={(id) => void hole(id)} symbol={() => '▤'} knotenMenue={(k) => [{ titel: 'Öffnen', tun: () => gehe(k.id) }]} />}
        inhalt={
          <Show when={!stoerung()} fallback={<Mittetext text={stoerung()} />}>
            <Show when={form() === 'liste'} fallback={
              <Kacheln zeilen={zeilen()} gewaehlt={gewaehlt()} breite={kachelBreite()} leer={ordner[pfad()] ? 'Dieser Ordner ist leer.' : 'Ordner wird gelesen …'}
                onWahl={(id) => setGewaehlt(id)} onOeffnen={() => { const e = eintrag(gewaehlt()); if (e?.ordner) gehe(pfad() ? `${pfad()}/${e.name}` : e.name); else if (e) rahmen.detailsZeigen(); }}
                inhalt={(z) => { const e = eintrag(z.id)!; return <DateiKachel name={e.name} ordner={e.ordner} vorschau={!e.ordner && MIT_VORSCHAU.includes(endung(e.name)) ? vorschauAdresse(projekt()!.id, pfad() ? `${pfad()}/${e.name}` : e.name, e.geaendert, kachelBreite()) : undefined} />; }} />}>
            <Tabelle modell={DATEI} zeilen={zeilen()} gewaehlt={gewaehlt()} onWahl={(id) => { setGewaehlt(id); if (id && eintrag(id) && !eintrag(id)!.ordner) rahmen.detailsZeigen(); }} onOeffnen={oeffne}
              leer={ordner[pfad()] ? 'Dieser Ordner ist leer.' : 'Ordner wird gelesen …'}
              zelle={(f, z) => (f.name === 'groesse' ? (z.werte.groesse === null ? '' : groesse(Number(z.werte.groesse))) : f.name === 'geaendert' ? zeit(String(z.werte.geaendert)) : f.name === 'name' && z.werte.art === 'Ordner' ? <span class="ordnername">▤ {String(z.werte.name)}</span> : undefined)}
              zeilenMenue={(z) => (z.werte.art === 'Ordner' ? [{ titel: 'Öffnen', tun: () => oeffne(z) }] : [
                { titel: 'Öffnen', tun: () => oeffne(z) },
                { titel: 'Herunterladen', tun: () => { location.href = adresse(z.id, true); } },
              ])} />
            </Show>
          </Show>
        }
        detailsTitel={datei()?.name}
        details={datei() ? <DateiKarte name={datei()!.name} groesse={datei()!.groesse} geaendert={datei()!.geaendert} ordner={pfad()} adresse={(laden) => adresse(datei()!.name, laden)} fenster={rahmen?.detailsFenster ? () => rahmen.detailsFenster!(null) : undefined}
          vorschau={vorschauAdresse(projekt()!.id, pfad() ? `${pfad()}/${datei()!.name}` : datei()!.name, datei()!.geaendert, 640)}
          office={{ projekt: projekt()!.id, pfad: pfad() ? `${pfad()}/${datei()!.name}` : datei()!.name, nachher: () => void hole(pfad(), true) }}
          onZu={() => setGewaehlt(null)} heftzwecke={rahmen.heftzweckeRechts()} /> : undefined} />
      <Show when={neu()}><OfficeNeu projekt={projekt()!.id} ordner={pfad()} onZu={() => setNeu(false)}
        onFertig={(p) => { setNeu(false); if (imOffice(p)) { void hole(pfad(), true); void officeOeffnen(projekt()!.id, p, () => void hole(pfad(), true)); } else void hole(pfad(), true).then(() => zeigen(p.split('/').at(-1)!)); }} /></Show>
    </Show>
  );
}

/** Karte einer Datei rechts: Vorschau bei Bildern, Angaben, Öffnen und Herunterladen – in beiden Ansichten gleich. */
export function DateiKarte(p: { name: string; groesse: number; geaendert: string; ordner: string; adresse: (laden?: boolean) => string; vorschau?: string /* ohne: kein Vorschaubild (z. B. Personalakte) */; onZu: () => void; heftzwecke: JSX.Element;
  /** Stellschraube: Bauportal Office – Bearbeiten im Editor und frühere Fassungen (Datei im Projektordner) */
  office?: { projekt: string; pfad: string; nachher: () => void };
  /** Stellschraube: beim Ansehen skizzieren (Plan in der Planliste) – worauf die Striche liegen */
  skizze?: { projekt: string; ziel: string };
  /** Stellschraube: Angaben aus der Datei (Fotodaten, PDF, Office) und „Pfad kopieren“ (Datei im Projektordner, wie bisher) */
  info?: { projekt: string; pfad: string; basis: string };
  /** Stellschraube: ⧉ die Karte im eigenen Browserfenster (die rechte Seite der Ansicht) */
  fenster?: () => void;
  /** Stellschraube: was die Ansicht unten in der Karte dazu zeigt (z. B. Plan, Stände, Versand in der Planliste) */
  zusatz?: JSX.Element }) {
  const [fehlt, setFehlt] = createSignal(false);
  /** Vorschaubild und „Öffnen“: Office-Dateien im Bauportal Office, sonst ansehen (was der Browser kann) bzw. laden */
  const oeffnen = () => (p.office && imOffice(p.name) ? void officeOeffnen(p.office.projekt, p.office.pfad, p.office.nachher)
    : dateiZeigen([{ name: p.name, url: p.adresse(), laden: p.adresse(true), skizze: p.skizze }], p.name));
  return (
    <Kartenrahmen label={`Datei ${p.name}`} titel={p.name} onZu={p.onZu} heftzwecke={p.heftzwecke} knoepfe={p.fenster ? <FensterKnopf onClick={p.fenster} /> : undefined}>
        <Show when={p.vorschau && MIT_VORSCHAU.includes(endung(p.name)) && !fehlt()}><a class="vorschau-verweis" href={p.adresse()} title={p.office && imOffice(p.name) ? 'Bearbeiten' : 'Ansehen'} onClick={(e) => { e.preventDefault(); oeffnen(); }}><img class="vorschau" src={p.vorschau} alt={`Vorschau ${p.name}`} onError={() => setFehlt(true)} /></a></Show>
        <dl class="angaben">
          <dt>Art</dt><dd>{endung(p.name).toUpperCase() || 'Datei'}</dd>
          <dt>Größe</dt><dd>{groesse(p.groesse)}</dd>
          <dt>Geändert</dt><dd>{zeit(p.geaendert)}</dd>
          <dt>Ordner</dt><dd>{p.ordner || '(oberste Ebene)'}</dd>
        </dl>
        <div class="reihe">
          <Show when={p.office && imOffice(p.name)} fallback={
            <a class="knopf haupt" href={p.adresse()} onClick={(e) => { e.preventDefault(); oeffnen(); }}>Öffnen</a>}>
            <button type="button" class="knopf haupt" onClick={() => void officeOeffnen(p.office!.projekt, p.office!.pfad, p.office!.nachher)}>Bearbeiten</button>
          </Show>
          <a class="knopf" href={p.adresse(true)}>Herunterladen</a>
        </div>
        <Show when={p.office && imOffice(p.name)}><OfficeFassungen projekt={p.office!.projekt} pfad={p.office!.pfad} nachher={p.office!.nachher} /></Show>
        <Show when={p.info}>{(i) => <DateiInfo projekt={i().projekt} pfad={i().pfad} basis={i().basis} stand={p.geaendert} />}</Show>
        <p class="still-text klein-text">Das Original liegt auf dem Dateiserver und bleibt dort.</p>
      {p.zusatz}
    </Kartenrahmen>
  );
}

type Info = { gruppen: [string, [string, string][]][]; gps: [number, number] | null; naehe?: { projekt: string; meter: number; eigenes: boolean }; fehler?: string };
/** Was in der Datei steht (wie bisher, beim ersten Ansehen gelesen und gemerkt): Aufnahme, Kamera, Ort mit der nächsten Baustelle, PDF-Seiten
 *  und -Format, Verfasser:in der Office-Datei – dazu „Pfad kopieren“. */
function DateiInfo(p: { projekt: string; pfad: string; basis: string; stand: string }) {
  const [info] = createResource(() => `${p.projekt}|${p.pfad}|${p.stand}`, () => ruf<Info>(`/api/ablage/info?projekt=${p.projekt}&pfad=${encodeURIComponent(p.pfad)}&stand=${encodeURIComponent(p.stand)}`).catch((e: Error) => ({ gruppen: [], gps: null, fehler: e.message } as Info)));
  const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
  // der Ordner der Datei mit dem Server davor (Wunsch 08.12.2026): in die Adresszeile des Explorers eingefügt, steht man gleich im Verzeichnis –
  // ohne Dateiname, mit \\ statt / (Freigabe aus Verwaltung → Ablage & Server)
  const kopieren = () => { const frei = String(sicht.ablage?.[ABLAGE_ID]?.werte.freigabe ?? '').replace(/[\\/]+$/, '');
    const t = [frei, p.basis, p.pfad.split('/').slice(0, -1).join('/')].filter(Boolean).join('/').replace(/\//g, '\\');
    void navigator.clipboard.writeText(t).then(() => hinweis('Ordner kopiert – im Explorer in die Adresszeile einfügen.'), () => hinweis(t)); };
  return <div class="datei-info">
    <Show when={info()} fallback={<p class="still-text klein-text">Lese Angaben aus der Datei …</p>}>{(i) => <>
      <For each={i().gruppen}>{([titel, l]) => <><h4>{titel}</h4><dl class="angaben"><For each={l}>{([k, w]) => <><dt>{k}</dt><dd>{w}</dd></>}</For></dl></>}</For>
      <Show when={i().gps}>{(g) => <><h4>Ort</h4><dl class="angaben"><dt>Koordinaten</dt><dd>{g().map((v) => String(v).replace('.', ',')).join(' · ')}</dd>
        <Show when={i().naehe}>{(n) => <><dt>Nähe</dt><dd>{n().projekt} ({km(n().meter)}){n().eigenes ? '' : ' – anderes Projekt'}</dd></>}</Show></dl>
        <a class="knopf klein" href={`https://www.openstreetmap.org/?mlat=${g()[0]}&mlon=${g()[1]}#map=17/${g()[0]}/${g()[1]}`} target="_blank" rel="noopener">In der Karte zeigen ↗</a></>}</Show>
      <Show when={i().fehler}><p class="still-text klein-text">{i().fehler}</p></Show>
    </>}</Show>
    <div class="reihe"><button type="button" class="knopf klein" title="Den Ordner der Datei mit dem Server davor – zum Einfügen in die Adresszeile des Explorers" onClick={kopieren}>Pfad kopieren</button></div>
  </div>;
}

// ---------- Alle Dateien: der ganze Projektordner mit Unterordnern, gefiltert nach Art, Zeitraum, Ordner und Suche ----------
const ARTEN: [string, string, string[]][] = [
  ['pdf', 'PDF', ['pdf']], ['foto', 'Fotos', ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp', 'tif', 'tiff']],
  ['cad', 'CAD', ['dwg', 'dxf', 'ifc', 'pln', 'plt', 'ndw', 'skp', 'rvt', 'nd1']], ['office', 'Office', ['doc', 'docx', 'xls', 'xlsx', 'xlsm', 'ppt', 'pptx', 'odt', 'ods', 'rtf', 'txt', 'csv']],
  ['mail', 'Mails', ['msg', 'eml']],
];
const artVon = (name: string) => ARTEN.find(([, , e]) => e.includes(endung(name)))?.[0] ?? 'andere';
/** Kacheln nach Zeit gruppiert wie bisher (neueste zuerst) */
const zeitGruppe = (iso: string) => { const t = (Date.now() - new Date(iso).getTime()) / 86400000; return t <= 7 ? 'Diese Woche' : t <= 30 ? 'Dieser Monat' : 'Älter'; };
const ZEITEN: [string, string, number][] = [['7', 'letzte 7 Tage', 7], ['30', 'letzte 30 Tage', 30], ['365', 'letztes Jahr', 365]];
const ALLE: ObjektModell = {
  ...DATEI, name: 'datei_alle',
  felder: [DATEI.felder[0]!, { name: 'ordner', titel: 'Ordner', art: 'text', inListe: true, breite: 260 }, ...DATEI.felder.slice(1)],
};

/** Alle Dateien des Projektordners – mit mein: „Mein Ordner“ (wie bisher, GO 19.11.2026): der eigene Ordner unter den Benutzerordnern,
 *  nur für die Person selbst; dieselben Wege wie im Projekt (Liste, Ansehen, Kopieren/Verschieben auch in Projekte, Papierkorb). */
/** Ort ohne Projekt (Stellschraube ort): Personalakte, Akquise … – Kennung am Server (z. B. „akte:<Person>“), Titel des obersten Ordners,
 *  Schlüssel der Ansicht; ohneVorschau: keine Vorschaubilder und keine Angaben aus den Dateien (Personalakte) */
/** Eigener Ordner eines Objekts in der Ablage (Akquise, Wiki-Eintrag …): beim ersten Öffnen aus dem Namen festgelegt, eindeutig unter
 *  den Objekten derselben Art („Name (2)“), danach fest am Objekt – Umbenennen trennt die Dateien nicht. */
export function ordnerFestlegen(objekt: string, z: Zeile, basis: string, was: string): void {
  if (z.werte.ordner || !darf(objekt, 'schreiben')) return;
  const belegt = new Set(lebende(objekt).filter((x) => x.id !== z.id).map((x) => String(x.werte.ordner ?? '').toLowerCase()));
  let o = basis; for (let n = 2; belegt.has(o.toLowerCase()); n++) o = `${basis} (${n})`;
  ausfuehren({ objekt, art: 'aendern', objektId: z.id, werte: { ordner: o } }, `Ordner ${was} „${o}“`);
}
export interface DateiOrtFremd { pid: string; titel: string; schluessel: string; ohneVorschau?: boolean }
export function AlleDateien(p: { mein?: boolean; ort?: DateiOrtFremd }) {
  const projekt = gewaehltesProjekt;
  const [mein] = createResource(() => p.mein, () => ruf<{ ordner: string }>('/api/meinordner').catch(() => ({ ordner: '' })));
  // Personalakte, Akquise (wie bisher): derselbe Baustein mit einem Ort ohne Projekt – was dort erlaubt ist und protokolliert wird, regelt der Server
  const pid = (): string | undefined => (p.ort ? p.ort.pid : p.mein ? (mein()?.ordner ? 'ich' : undefined) : projekt()?.id);
  const eigen = !!(p.mein || p.ort);   // nicht am Projekt: kein Office, keine Skizzen; Hineinziehen legt in den gewählten Ordner
  const schluessel = p.ort ? p.ort.schluessel : p.mein ? 'dateien.ich' : 'dateien.alle';
  // Dateien vom Rechner hineinziehen (eigener Ordner, Akte): in den links gewählten Ordner, ohne Erkennung – wie bisher in der Akte
  if (eigen) {
    const vorher = ablageZiel();
    createEffect(() => { const id = pid(); setAblageZiel(id ? { titel: `Ablegen in „${ordner() || (p.ort ? p.ort.titel : mein()?.ordner) || ''}“`, dateien: (f) => void hochladen(id, f) } : vorher); });
    onCleanup(() => setAblageZiel(vorher));
  }
  const hochladen = async (id: string, f: File[]) => {
    let n = 0;
    for (const d of f) { try { await ruf('/api/ablage/hochladen', { projekt: id, ordner: ordner(), name: d.name, inhalt: await base64(d) }); n++; } catch (e) { hinweis(`${d.name}: ${(e as Error).message}`, { art: 'fehler' }); } }
    if (n) { hinweis(`${n === 1 ? 'Dokument' : `${n} Dokumente`} abgelegt – in „${ordner() || 'oberster Ordner'}“.`); void laden(true); }
  };
  const { daten, stoerung, laden, standText } = alleDateienLaden<{ dateien: Gelistet[]; ordner?: string[]; abgeschnitten: boolean; stand?: string }>(pid);
  // Ordnerbaum links wie bisher: Ordner wählen (Zahl mit Unterordnern), „mit Unterordnern“ oder „nur dieser Ordner“; der Papierkorb zeigt
  // sich nur, wenn er gewählt ist
  const [ordner, setOrdner] = createSignal(''), [unter, setUnter] = createSignal(holen('alle.unter', true));
  createEffect(() => { const d = daten(); if (d) anzahlMelden(schluessel, d.dateien.filter((x) => !imPapierkorb(x.pfad)).length); });   // „Alle Dateien 1.234“ links wie bisher
  // Dateien ändern wie bisher (Kontextmenü, Strg+C/X/V, F2, Entf, Papierkorb) – mehrere mit Strg/Umschalt wählen
  const auswahl = auswahlAnlegen();
  const ort = (): DateiOrt => ({ projekt: pid()!, nachher: () => void laden(true) });
  const markierte = () => (auswahl.anzahl() ? [...auswahl.ids()] : gewaehlt() ? [gewaehlt()!] : []);
  const taste = (e: KeyboardEvent) => { if (pid()) dateiTaste(e, ort(), markierte, () => ordner()); };
  onMount(() => addEventListener('keydown', taste)); onCleanup(() => removeEventListener('keydown', taste));
  const [bed, setBed] = createSignal<Bedingung>(LEER);   // Sammelfilter wie in den Adressen: Art, Geändert, Ordner – UND, ODER, NICHT
  const [suche, setSuche] = createSignal('');
  const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);
  let rahmen!: RahmenSteuer;
  createEffect(on(() => [pid(), p.ort ? p.ort.pid : p.mein ? mein()?.ordner : projekt()?.werte.ordner], () => { setGewaehlt(null); setBed(LEER); setOrdner(''); void laden(); }));
  const oben = (pfad: string) => (pfad.includes('/') ? pfad.split('/')[0]! : '');
  const alle = createMemo(() => (daten()?.dateien ?? []).map((d) => ({ ...d, name: d.pfad.split('/').pop()!, art: artVon(d.pfad), ordner: d.pfad.split('/').slice(0, -1).join('/') })));
  type D = ReturnType<typeof alle>[number];
  const nachPfad = createMemo(() => new Map(alle().map((d) => [d.pfad, d])));
  // je Art die Werte einer Datei; „Geändert“: alle Zeiträume, in die sie fällt (7 Tage liegt auch in 30 Tagen)
  const werteVon = (d: D, art: string): string[] => (art === 'art' ? [d.art] : art === 'ordner' ? [oben(d.pfad)].filter(Boolean)
    : ZEITEN.filter(([, , tage]) => Date.now() - new Date(d.geaendert).getTime() <= tage * 86400000).map(([k]) => k));
  const TITEL: Record<string, string> = { art: 'Art', zeit: 'Geändert', ordner: 'Ordner' };
  const wertTitel: Record<string, (w: string) => string> = { art: (w) => ARTEN.find((a) => a[0] === w)?.[1] ?? 'Sonstige', zeit: (w) => ZEITEN.find((z) => z[0] === w)?.[1] ?? w };
  const arten = createMemo((): FilterArt[] => ['art', 'zeit', 'ordner'].map((k) => ({ key: k, titel: TITEL[k]!, wertTitel: wertTitel[k], eineWahl: k === 'zeit', werte: (id) => { const d = nachPfad().get(id); return d ? werteVon(d, k) : []; } })));
  const imOrdner = (d: D) => imPapierkorb(d.pfad) === imPapierkorb(ordner()) && (!ordner() || d.ordner === ordner() || (unter() && d.ordner.startsWith(`${ordner()}/`)));
  const passt = (d: D, b: Bedingung) => {
    if (!imOrdner(d)) return false;
    if (b.gruppen.length && !erfuellt(b, (k) => werteVon(d, k))) return false;
    const w = suche().toLowerCase().split(/\s+/).filter(Boolean);
    return w.every((x) => d.pfad.toLowerCase().includes(x));
  };
  const treffer = createMemo(() => alle().filter((d) => passt(d, bed())));
  // Anzahl je Wert: was der übrige Filter durchlässt und diesen Wert hat
  const zahl = (art: string, wert: string) => { const b = artWeg(bed(), art); return alle().filter((d) => passt(d, b) && werteVon(d, art).includes(wert)).length; };
  const abschnitte = createMemo(() => [
    { titel: 'Art', eintraege: [...ARTEN.map(([k, t]) => ({ id: `art:${k}`, titel: t, anzahl: zahl('art', k) })), { id: 'art:andere', titel: 'Sonstige', anzahl: zahl('art', 'andere') }] },
    { titel: 'Geändert', eintraege: ZEITEN.map(([k, t]) => ({ id: `zeit:${k}`, titel: t, anzahl: zahl('zeit', k) })) },
  ]);
  const baumKnoten = createMemo((): Knoten[] => {
    const n = new Map<string, number>();
    for (const o of daten()?.ordner ?? []) n.set(o, n.get(o) ?? 0);
    for (const d of alle()) { const t = d.ordner ? d.ordner.split('/') : []; for (let i = 1; i <= t.length; i++) { const k = t.slice(0, i).join('/'); n.set(k, (n.get(k) ?? 0) + 1); } }
    const kinder = (k: string): Knoten[] => [...n.keys()].filter((x) => x.split('/').length === (k ? k.split('/').length + 1 : 1) && (!k || x.startsWith(`${k}/`)))
      .sort((a, b) => Number(imPapierkorb(a)) - Number(imPapierkorb(b)) || a.localeCompare(b, 'de', { numeric: true }))
      .map((x) => ({ id: x, titel: x === PAPIERKORB ? '🗑 Papierkorb' : x.split('/').pop()!, anzahl: n.get(x) ?? 0, kinder: kinder(x) }));
    return [{ id: '', titel: (p.ort ? p.ort.titel : p.mein ? mein()?.ordner : String(projekt()?.werte.ordner ?? 'Projektordner').split('/').pop()) || 'Projektordner', anzahl: alle().filter((d) => !imPapierkorb(d.pfad)).length, kinder: kinder('') }];
  });
  const zeilen = createMemo((): Zeile[] => [...treffer()].sort((a, b) => (a.geaendert < b.geaendert ? 1 : -1)).map((d) => ({ id: d.pfad, geloescht: false,
    werte: { name: d.name, ordner: d.ordner, art: endung(d.name).toUpperCase() || 'Datei', groesse: d.groesse, geaendert: d.geaendert } })));
  const datei = createMemo(() => alle().find((d) => d.pfad === gewaehlt()));
  const adresse = (pfad: string, laden = false) => `/api/ablage/datei?projekt=${pid()!}&pfad=${encodeURIComponent(pfad)}${laden ? '&laden=1' : ''}`;
  // Bauportal Office und Skizzen hängen am Projekt – im eigenen Ordner wird angesehen bzw. heruntergeladen
  const office = (pfad: string) => !eigen && imOffice(pfad);
  const zeigen = (pfad: string) => (office(pfad) ? void officeOeffnen(pid()!, pfad, () => void laden())
    : dateiZeigen(zeilen().filter((z) => !office(z.id)).map((z) => ({ name: z.id, url: adresse(z.id), laden: adresse(z.id, true), ...(eigen ? {} : { skizze: { projekt: pid()!, ziel: dateiZiel(z.id) } }) })), pfad));
  return (
    <Show when={pid()} fallback={<Rahmen schluessel={schluessel} inhalt={p.mein
      ? <Mittetext text={mein.loading ? 'Wird gelesen …' : 'Noch kein eigener Ordner gewählt.'}><Show when={!mein.loading}><button type="button" class="knopf" onClick={() => appOeffnen('verwaltung', 'konto')}>In Mein Konto festlegen</button></Show></Mittetext>
      : <ProjektFehlt />} />}>
      <Rahmen schluessel={schluessel} steuer={(x) => (rahmen = x)}
        knoepfe={[...formKnoepfe(), { titel: 'Neu einlesen', zeichen: 'aktualisieren', gruppe: 'Ansicht', tun: () => void laden(true) }, ...projektordnerKnopf(p.ort || p.mein ? undefined : projekt()?.id), ...ordnernamenKnopf(p.ort || p.mein ? undefined : projekt()?.id)]}
        menueMitte={<>
          <Filtersuche text={suche()} onText={setSuche} arten={arten()} ids={() => alle().map((d) => d.pfad)} onNehmen={(k, w, nicht) => setBed(umschalten(bed(), k, w, nicht))} onWeiter={() => undefined}
            platzhalter="Dateien durchsuchen und filtern (Name, Ordner, Art)" name="Dateien durchsuchen" />
          <Show when={ordner()}><button type="button" class="chip" classList={{ aktiv: !unter() }} title="Umschalten: mit Unterordnern ↔ nur dieser Ordner" onClick={() => { setUnter(!unter()); merken('alle.unter', unter()); }}>{unter() ? 'mit Unterordnern' : 'nur dieser Ordner'}</button></Show>
          <span class="zaehler">{daten() ? `${treffer().length === alle().length ? alle().length : `${treffer().length} von ${alle().length}`} Dateien${daten()!.abgeschnitten ? ' – sehr viele, nicht alle eingelesen' : ''}${standText()}` : ''}</span>
        </>}
        baumTitel="Filter"
        baum={<><FilterLinks bedingung={bed()} arten={arten()} onAendern={setBed} abschnitte={abschnitte()} />
          <div class="alle-baum"><Baum titel="Ordner" knoten={baumKnoten()} gewaehlt={ordner()} onWahl={(id) => { setOrdner(id); setGewaehlt(null); auswahl.leeren(); }} offen={['']} knotenMenue={(k) => ordnerMenue(ort(), k.id)} ablegen={{ darf: zugDarf, fallen: (id, k) => zugFallen(ort(), id, k) }} /></div></>}
        inhalt={
          <Show when={!stoerung()} fallback={<Mittetext text={stoerung()} />}>
            <Show when={daten()} fallback={<Mittetext text="Der Projektordner wird gelesen …" />}>
              <Show when={form() === 'liste'} fallback={
                <Kacheln ziehen={(z, e) => zugStart(ort(), auswahl.hat(z.id) ? [...auswahl.ids()] : [z.id], e)} zeilen={zeilen()} gewaehlt={gewaehlt()} breite={kachelBreite()} leer="Keine Dateien zu diesen Filtern." gruppe={(z) => zeitGruppe(String(z.werte.geaendert))} onWahl={(id) => setGewaehlt(id)}
                  auswahl={auswahl} auswahlMenue={(e) => zeigeMenue(e, dateiMenue(ort(), [...auswahl.ids()]))} name={(z) => String(z.werte.name)}
                  zeilenMenue={(z) => dateiMenue(ort(), [z.id], () => zeigen(z.id), () => { location.href = adresse(z.id, true); })} onOeffnen={() => rahmen.detailsZeigen()}
                  inhalt={(z) => <DateiKachel name={String(z.werte.name)} vorschau={!p.ort?.ohneVorschau && MIT_VORSCHAU.includes(endung(String(z.werte.name))) ? vorschauAdresse(pid()!, z.id, String(z.werte.geaendert), kachelBreite()) : undefined} />} />}>
              <Tabelle ziehen={(z, e) => zugStart(ort(), auswahl.hat(z.id) ? [...auswahl.ids()] : [z.id], e)} modell={ALLE} zeilen={zeilen()} gewaehlt={gewaehlt()} reihenfolgeFest onWahl={(id) => { setGewaehlt(id); if (id) rahmen.detailsZeigen(); }}
                onOeffnen={(z) => zeigen(z.id)} leer="Keine Dateien zu diesen Filtern."
                zelle={(f, z) => (f.name === 'groesse' ? groesse(Number(z.werte.groesse)) : f.name === 'geaendert' ? zeit(String(z.werte.geaendert)) : String(z.werte[f.name] ?? ''))}
                auswahl={auswahl} auswahlMenue={(e) => zeigeMenue(e, dateiMenue(ort(), [...auswahl.ids()]))}
                zeilenMenue={(z) => dateiMenue(ort(), [z.id], () => zeigen(z.id), () => { location.href = adresse(z.id, true); })} />
              </Show>
            </Show>
          </Show>
        }
        detailsTitel={datei()?.name}
        details={datei() ? <DateiKarte name={datei()!.name} groesse={datei()!.groesse} geaendert={datei()!.geaendert} ordner={datei()!.ordner} adresse={(l) => adresse(datei()!.pfad, l)}
          vorschau={p.ort?.ohneVorschau ? undefined : vorschauAdresse(pid()!, datei()!.pfad, datei()!.geaendert, 640)} office={eigen ? undefined : { projekt: pid()!, pfad: datei()!.pfad, nachher: () => void laden() }}
          info={p.ort?.ohneVorschau ? undefined : { projekt: pid()!, pfad: datei()!.pfad, basis: eigen ? '' : String(projekt()!.werte.ordner ?? '') }}
          onZu={() => setGewaehlt(null)} heftzwecke={rahmen.heftzweckeRechts()} /> : undefined} />
    </Show>
  );
}


/** Mein Konto → „Mein Ordner“ (wie bisher, GO 19.11.2026): einen Unterordner der Benutzerordner wählen – kein freier Pfad. Vorgeschlagen ist
 *  der Ordner mit dem eigenen Namen, wenn es ihn gibt. Sehen und ändern nur die Person selbst. */
type MeinStand = { ordner: string; wurzel?: string; liste?: string[]; vorschlag?: string; fehler?: string };
export function MeinOrdnerWahl() {
  const [d, { mutate }] = createResource(() => ruf<MeinStand>('/api/meinordner?liste=1').catch((e: Error): MeinStand => ({ ordner: '', fehler: e.message })));
  const setzen = (o: string) => void ruf<{ ordner: string }>('/api/meinordner', { ordner: o }).then((r) => { mutate({ ...d()!, ordner: r.ordner }); hinweis(r.ordner ? `Mein Ordner: ${r.ordner}` : 'Kein eigener Ordner mehr gewählt.'); }, fehlerMelden);
  return <Kartenrahmen label="Mein Ordner" titel="Mein Ordner">
    <p class="still-text klein-text">Dein Ordner auf dem Dateiserver – in „Pläne &amp; Dateien“ unter „Benutzerordner“, nur für dich sichtbar.{d()?.wurzel ? ` Gewählt wird ein Ordner in ${d()!.wurzel}.` : ''}</p>
    <Show when={!d()?.fehler} fallback={<p class="feld-fehler">{d()!.fehler}</p>}>
      <div class="feld"><label>Ordner</label>
        <Auswahlliste titel="Mein Ordner" platzhalter={d()?.vorschlag && !d()?.ordner ? `Vorschlag: ${d()!.vorschlag}` : 'Ordner wählen'} wert={d()?.ordner ?? ''}
          optionen={[{ wert: '', titel: '– keiner –' }, ...(d()?.liste ?? []).map((x) => ({ wert: x, titel: x }))]} onWert={setzen} /></div>
      <Show when={d()?.vorschlag && !d()?.ordner}><p><button type="button" class="knopf" onClick={() => setzen(d()!.vorschlag!)}>„{d()!.vorschlag}“ übernehmen</button></p></Show>
    </Show>
  </Kartenrahmen>;
}
