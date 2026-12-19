// Dokumente ablegen: eine PDF, ein Scan oder Foto irgendwo ins Fenster ziehen → der Dateidienst liest den Text (Scans mit
// Texterkennung) → die Erkennung (kern/dokumenterkennung) schlägt Art, Projekt, Firma, Nummer, Datum und Betrag vor →
// ein Dialog zeigt alles zum Prüfen → „Ablegen“ legt das Original in den Projektordner und den Eintrag an (Rechnung, Angebot …).
// Vorbelegt ist die Art der Seite, auf der man steht; erkennt der Text ausdrücklich etwas anderes (eine Rechnung, ein anderes
// Projekt), steht das Erkannte drin und das Feld blinkt rot. Was es gibt, sagen die Beipackzettel (dokumentarten).
import { Rahmen } from './baukasten/rahmen';
import { angebotEinlesenOeffnen } from './angeboteinlesen';
import { groesse } from './ordnerfenster';
import { dateiZeigen } from './baukasten/ansehen';
import { dateiZiel } from '../kern/skizze';
import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount, untrack, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { HERKUNFT_TEXT, ablageordner, ordnerEinsetzen, projektKuerzel, wahlBezug, type Ablagerolle } from '../kern/ablageordner';
import { dokumentErkennen, type Erkennung } from '../kern/dokumenterkennung';
import type { Feld, ObjektModell, Wert, Werte } from '../kern/modell';
import type { Ansicht, Beipackzettel, Dokumentart } from '../kern/modul';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { base64 } from './baukasten/dateiwahl';
import { reiterFuerAlle } from './baukasten/detailkarte';
import { Dialog } from './baukasten/dialog';
import { Auswahlliste } from './baukasten/auswahlliste';
import { DateiKachel, OrdnerBaum, OrdnerFeld } from './dateien';
import { nichtMehrFragen, ohneFrage } from './ablagefrage';
import { FeldEingabe } from './baukasten/feld';
import { projektId, mitProjektordner } from './projekt';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { darf, neueKennung, ruf, rufOhneUhr } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { heuteIso as heute } from '../kern/datum';
import { spaltenZiehbar } from './baukasten/spalten';
import { nummerUndName } from '../kern/werttext';
import { antwortFehler } from './unterbau/api';
import { vomServer } from './unterbau/vomserver';

interface Gelesen { seiten: string[]; ocr: boolean; vorschau: string }
/** Was nach dem Ablegen geschehen soll (Eingangsordner: Scan verschieben) und ob die Seite vorbelegt (sonst nur die Erkennung). */
export interface Woher {
  quelle?: string; ohneSeite?: boolean; nachher?: () => Promise<void>;
  /** an einen vorhandenen Eintrag hängen (z. B. Foto oder Skizze an eine Position): Art vorgegeben, Projekt des Eintrags, das Dokument gehört dazu */
  zu?: { objekt: string; id: string; titel: string; art: string };
  /** ohne Fenster ablegen (z. B. Fotos per Drag & Drop an eine Position): Art, Ordner und Name wie vorgeschlagen, sobald die Datei gelesen ist */
  direkt?: boolean;
  /** Ordner, der vorgeschlagen wird – „hier“, wo hingezogen wurde (z. B. der Ordner eines Plans) */
  ordner?: string;
}
const NEUES_LV = 'neues-lv-aus-angebot';
interface Offen { datei: File; woher: Woher; stand: () => { gelesen?: Gelesen; fehler?: string; summe?: string }; setStand: (s: { gelesen?: Gelesen; fehler?: string; summe?: string }) => void }
const ENDUNGEN = /\.(pdf|jpe?g|png|webp|tiff?)$/i;

const [warteschlange, setWarteschlange] = createSignal<Offen[]>([]);
const [modelle, setModelle] = createSignal<ObjektModell[]>([]);

/** Dateien zum Ablegen geben (Hineinziehen, Eingangsordner): eine nach der anderen. */
/** Stellschraube der Seite: wohin hineingezogene Dateien gehören (z. B. Unterlagen eines LV, Fotos des Tagesberichts) – sonst in die allgemeine Ablage. */
/** wo: das Element, über dem losgelassen wurde (z. B. eine Zeile des LV – ein Bild auf einer Position kommt an die Position, 18.12.2026) */
import { dateienVomRechner } from './baukasten/dateienziehen';
export const [ablageZiel, setAblageZiel] = createSignal<{ titel: string; dateien: (f: File[], wo: Element | null) => void }>();

export function dokumenteAblegen(dateien: File[], woher: Woher = {}): void {
  const passend = dateien.filter((d) => ENDUNGEN.test(d.name));
  if (passend.length < dateien.length) hinweis('Ablegen geht bei PDF und Bildern (Scan, Foto) – der Rest wurde übergangen.', { art: 'fehler' });
  if (!passend.length) return;
  const neu = passend.map((datei): Offen => { const [stand, setStand] = createSignal({}); return { datei, woher, stand, setStand }; });
  setWarteschlange([...warteschlange(), ...neu]);
  for (const o of neu) void lesen(o);
}
/** SHA-256 der Datei im Browser (Dubletten-Schutz): gefragt wird nur mit der Prüfsumme, ob der Inhalt schon im Projekt liegt. */
const summeVon = async (f: File) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function lesen(o: Offen) {
  try { const [gelesen, summe] = await Promise.all([ruf<Gelesen>('/api/dokument/lesen', { name: o.datei.name, inhalt: await base64(o.datei) }), summeVon(o.datei).catch(() => undefined)]); o.setStand({ gelesen, summe }); }
  catch (e) { o.setStand({ fehler: (e as Error).message }); }
}
const weiter = () => setWarteschlange(warteschlange().slice(1));

/** Alle Dokumentarten der Apps, mit der App, die sie mitbringt. */
const artenAus = (module: Beipackzettel[]) => module.flatMap((m) => (m.dokumentarten ?? []).map((d) => ({ ...d, modul: m.id })));
type Art = Dokumentart & { modul: string };

/** Das ganze Fenster nimmt Dateien an; solange gezogen wird, zeigt ein Rahmen, dass hier abgelegt wird. Dazu der Dialog. */
export function DokumentAblage(p: { module: Beipackzettel[]; modul?: Beipackzettel; ansicht?: Ansicht }) {
  setModelle(p.module.flatMap((m) => m.objekte));
  const [zieht, setZieht] = createSignal(false);
  let tiefe = 0;
  const mitDateien = (e: DragEvent) => dateienVomRechner(e.dataTransfer);
  const rein = (e: DragEvent) => { if (!mitDateien(e)) return; e.preventDefault(); tiefe++; setZieht(true); };
  const ueber = (e: DragEvent) => { if (mitDateien(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; } };
  const raus = (e: DragEvent) => { if (!mitDateien(e)) return; tiefe = Math.max(0, tiefe - 1); if (!tiefe) setZieht(false); };
  const fallen = (e: DragEvent) => {
    if (!mitDateien(e)) return;
    e.preventDefault();
    const z = ablageZiel(), f = [...(e.dataTransfer?.files ?? [])];
    if (z) { z.dateien(f, e.target instanceof Element ? e.target : null); return; }   // das Ziel setzt die Seite nur, wenn man dort ablegen darf
    if (!darf('dokument', 'schreiben')) { hinweis('Zum Ablegen fehlt dir das Recht.', { art: 'fehler' }); return; }
    dokumenteAblegen(f);
  };
  // der Rahmen geht weg, wo immer losgelassen wird – auch wenn ein Teil der Seite die Dateien selbst nimmt (z. B. ein Eintrag im Bautagebuch)
  const ende = () => { tiefe = 0; setZieht(false); };
  onMount(() => { addEventListener('dragenter', rein); addEventListener('dragover', ueber); addEventListener('dragleave', raus); addEventListener('drop', ende, true); addEventListener('drop', fallen); });
  onCleanup(() => { removeEventListener('dragenter', rein); removeEventListener('dragover', ueber); removeEventListener('dragleave', raus); removeEventListener('drop', ende, true); removeEventListener('drop', fallen); });
  const arten = createMemo(() => artenAus(p.module));
  // vorbelegt: die Art der Seite, sonst die erste der App, sonst „Sonstiges Dokument“
  const vorbelegt = () => arten().find((a) => a.modul === p.modul?.id && a.ansichten?.includes(p.ansicht?.id ?? '')) ?? arten().find((a) => a.modul === p.modul?.id) ?? arten().find((a) => !a.objekt)!;
  return (
    <>
      <Show when={zieht()}><div class="ablage-ziel" aria-hidden="true"><div>Loslassen zum Ablegen<small>{ablageZiel()?.titel ?? `${vorbelegt()?.titel} · PDF, Scan oder Foto`}</small></div></div></Show>
      <Show when={warteschlange()[0]} keyed>{(o) => <Ablegen o={o} arten={arten()} rollen={p.module.flatMap((m) => m.ablagerollen ?? [])} vor={o.woher.zu ? arten().find((a) => a.art === o.woher.zu!.art)! : o.woher.ohneSeite ? arten().find((a) => !a.objekt)! : vorbelegt()} rest={warteschlange().length - 1} />}</Show>
    </>
  );
}

const lvName = (lv: Zeile | undefined) => (lv ? nummerUndName(lv.werte) : '');

function Ablegen(p: { o: Offen; arten: Art[]; rollen: Ablagerolle[]; vor: Art; rest: number }) {
  const g = () => p.o.stand().gelesen;
  const kontakte = createMemo(() => [...lebende('kontakt')].sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de')));
  const projekte = createMemo(() => lebende('projekt'));
  const buero = String(sicht.buero?.[BUERO_ID]?.werte.name ?? '');
  const erkannt = createMemo((): Erkennung | undefined => g() && dokumentErkennen(g()!.seiten.join('\n'), { arten: p.arten, projekte: projekte().map((z) => ({ id: z.id, ...z.werte })), kontakte: kontakte().map((z) => ({ id: z.id, name: z.werte.name })), ausser: buero ? [buero] : [] }));
  // Erkanntes schlägt die Vorbelegung, wenn der Text es ausdrücklich sagt (mehr Merkmale) – dann blinkt das Feld
  const zu = p.o.woher.zu;
  const [art, setArt] = createSignal(p.vor.art), [projekt, setProjekt] = createSignal(zu ? String(sicht[zu.objekt]?.[zu.id]?.werte.projekt ?? '') : projektId() ?? '');
  const [rot, setRot] = createSignal<Set<string>>(new Set());
  const [werte, setWerte] = createSignal<Record<string, Wert>>({});   // lv, firma, nummer, datum, betrag
  const [vonHand, setVonHand] = createSignal<Set<string>>(new Set());
  const [name, setName] = createSignal<string | null>(null);
  let vorbelegt = false;
  createEffect(() => { const e = erkannt(); if (e && !vorbelegt) untrack(() => vorbelegen(e)); });
  const vorbelegen = (e: Erkennung) => {
    vorbelegt = true;
    const r = new Set<string>();
    if (!zu && e.art && e.art !== p.vor.art && (e.punkte[e.art] ?? 0) > (e.punkte[p.vor.art] ?? 0)) { setArt(e.art); r.add('art'); }
    if (!zu && e.projekt && e.projekt !== projekt()) { if (projekt()) r.add('projekt'); setProjekt(e.projekt); }
    setRot(p.o.woher.ohneSeite ? new Set<string>() : r);
    setWerte({ firma: e.firma, nummer: e.nummer || null, datum: e.datum || null, betrag: e.betrag, lv: lvVorschlag(e.firma) });
  };
  const a = () => p.arten.find((x) => x.art === art())!;
  const lvs = createMemo(() => lebende('lv').filter((l) => l.werte.projekt === projekt()));
  // LV: bei Rechnungen der Auftrag der Firma, bei Angeboten das LV, zu dem die Firma angeschrieben wurde – nur wenn eindeutig
  const lvVorschlag = (firma: string | null): string | null => {
    if (!firma) return lvs().length === 1 ? lvs()[0]!.id : null;
    const ang = lebende('angebot').filter((x) => x.werte.bieter === firma && lvs().some((l) => l.id === x.werte.lv));
    const auftrag = ang.filter((x) => x.werte.beauftragt === true);
    const l = [...new Set((auftrag.length ? auftrag : ang).map((x) => String(x.werte.lv)))];
    return l.length === 1 ? l[0]! : null;
  };
  // an einen vorhandenen Eintrag gehängt (zu): das Dokument gehört zu ihm – ein neues Zielobjekt der Art entsteht nicht
  const modell = () => (!zu && a().objekt ? modelle().find((m) => m.name === a().objekt) : undefined);
  /** Das Feld des Zielobjekts zu einer erkannten Angabe – mit Titel und Art von dort. */
  const feld = (k: keyof NonNullable<Dokumentart['felder']>): Feld | undefined => { const n = a().felder?.[k]; return n ? modell()?.felder.find((f) => f.name === n) : undefined; };
  const setze = (k: string, w: Wert) => { setWerte({ ...werte(), [k]: w }); setVonHand(new Set([...vonHand(), k])); setRot(new Set([...rot()].filter((x) => x !== k))); };
  const firmaName = () => String(sicht.kontakt?.[String(werte().firma ?? '')]?.werte.name ?? '');
  const lv = () => sicht.lv?.[String(werte().lv ?? '')];
  const endung = () => p.o.datei.name.split('.').pop()!.toLowerCase();
  // an einen Eintrag gehängt (Unterlage, Foto zur Position …): der Name der Datei bleibt; sonst Datum, Art, Firma, Nummer
  const vorschlagName = () => {
    if (zu) return p.o.datei.name.replace(/[\\/:*?"<>|]+/g, '-');
    const w = werte(), d = typeof w.datum === 'string' && w.datum ? w.datum : heute();
    return `${[d, a().titel, firmaName(), w.nummer ? `Nr. ${String(w.nummer)}` : ''].filter(Boolean).join(' ')}.${endung()}`.replace(/[\\/:*?"<>|]+/g, '-');
  };
  // Ablageordner (kern/ablageordner): immer nur ein Vorschlag – fest in der Verwaltung, sonst wie zuletzt im Projekt, Büro, ab Werk
  const rolle = () => p.rollen.find((r) => r.id === a().rolle)!;
  const regel = () => { const r = lebende('ablageregel').find((x) => x.werte.rolle === a().rolle); return r ? { ordner: String(r.werte.ordner ?? ''), fest: r.werte.fest === true } : undefined; };
  const lvGewerk = () => { const g = lv()?.werte.gewerk; return g ? String(sicht.gewerk?.[String(g)]?.werte[modelle().find((m) => m.name === 'gewerk')?.anzeigeFeld ?? 'name'] ?? '') : ''; };
  const gewerk = () => lvGewerk() || String(sicht.kontakt?.[String(werte().firma ?? '')]?.werte.gewerk ?? '');
  const muster = () => (regel()?.ordner.trim() ? regel()!.ordner : rolle().ordner);
  const bezug = () => wahlBezug(muster(), { firma: (werte().firma as string | null) ?? null, gewerk: gewerk() || null });
  const gemerkt = () => lebende('ablagewahl').find((x) => x.werte.projekt === projekt() && x.werte.art === art() && String(x.werte.bezug ?? '') === bezug());
  const platz = () => ({ projekt: projektKuerzel(sicht.projekt?.[projekt()]?.werte), lv: lvName(lv()), firma: firmaName(), gewerk: gewerk(), datum: heute() });
  const vorschlag = createMemo(() => ablageordner(rolle(), { regel: regel(), wahl: gemerkt() ? String(gemerkt()!.werte.ordner ?? '') : undefined }, platz()));
  const [eigenerOrdner, setEigenerOrdner] = createSignal<string | null>(p.o.woher.ordner ?? null);
  // der vorgeschlagene Ordner, wie es ihn im Projekt schon gibt (Fehler 10.12.2026: „8. Fotos + Bautagebuch (wird angelegt)“ neben „A481 8. Fotos …“)
  const [da] = createResource(() => (projekt() && vorschlag().ordner ? { projekt: projekt(), ordner: vorschlag().ordner } : undefined),
    (q) => ruf<{ ordner: string }>(`/api/ablage/vorhanden?projekt=${q.projekt}&ordner=${encodeURIComponent(q.ordner)}`).then((x) => x.ordner, () => q.ordner));
  const vorgeschlagen = () => da() ?? vorschlag().ordner;
  const ordnerText = () => (vorschlag().herkunft === 'fest' ? vorgeschlagen() : eigenerOrdner() ?? vorgeschlagen());
  const ordner = () => ordnerEinsetzen(ordnerText(), {});   // erst beim Ablegen bereinigt – beim Tippen springt nichts
  /** Eine andere Wahl merkt sich das Projekt (je Dokumentart und Firma/Gewerk) – als Befehl, mit dem Ablegen rückgängig zu machen. */
  const wahlMerken = (): Vorlage[] => {
    if (vorschlag().herkunft === 'fest' || ordner() === vorschlag().ordner || ordner() === vorgeschlagen()) return [];
    const g = gemerkt();
    return [g ? { objekt: 'ablagewahl', art: 'aendern', objektId: g.id, werte: { ordner: ordner() } }
      : { objekt: 'ablagewahl', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), art: art(), bezug: bezug(), ordner: ordner() } }];
  };
  const fehlt = () => !projekt() ? 'Projekt wählen' : feld('lv')?.pflicht && !werte().lv ? 'LV wählen' : feld('firma')?.pflicht && !werte().firma ? 'Firma wählen' : '';
  // Dubletten-Schutz (02.12.2026): liegt derselbe Inhalt schon im Projekt, wird nur ein Verweis darauf eingetragen;
  // eine zweite Kopie nur, wenn ausdrücklich eingeschaltet (aus beim Öffnen)
  const [schon] = vomServer(() => (p.o.stand().summe && projekt() ? [projekt(), p.o.stand().summe!] as const : undefined),
    ([pr, su]) => rufOhneUhr<{ ort?: string; pfad?: string; name?: string }>(`/api/datei/schon?projekt=${pr}&summe=${su}`), {} as { ort?: string; pfad?: string; name?: string });
  const [zweiteKopie, setZweiteKopie] = createSignal(false);
  const [laeuft, setLaeuft] = createSignal(false);
  const ablegen = async () => {
    const m = modell(), ziel = neueKennung();
    let bezug: string | undefined;
    if (m) {
      const f = a().felder ?? {}, w = werte();
      const basis: Werte = { projekt: projekt(), ...(a().vorgaben ?? {}) };
      if (f.lv) basis[f.lv] = w.lv ?? null;
      if (f.firma) basis[f.firma] = w.firma ?? null;
      if (f.eingang) basis[f.eingang] = heute();
      const erkannteFelder: Werte = {}, handFelder: Werte = {};
      for (const k of ['nummer', 'datum', 'betrag'] as const) if (f[k] && w[k] != null && w[k] !== '') (vonHand().has(k) ? handFelder : erkannteFelder)[f[k]!] = w[k]!;
      const vorhanden = a().vorhanden?.length ? lebende(m.name).find((z) => a().vorhanden!.every((n) => z.werte[n] === basis[n])) : undefined;
      bezug = vorhanden?.id ?? ziel;
      const befehle: Vorlage[] = vorhanden
        ? [{ objekt: m.name, art: 'aendern', objektId: vorhanden.id, werte: Object.fromEntries(Object.entries({ ...basis, ...handFelder }).filter(([k]) => !a().vorhanden!.includes(k) && k !== 'projekt')) }]
        : [{ objekt: m.name, art: 'anlegen', objektId: ziel, werte: { ...basis, ...handFelder } }];
      if (Object.keys(erkannteFelder).length) befehle.push({ objekt: m.name, art: 'aendern', objektId: bezug, werte: erkannteFelder, herkunft: 'dokument' });
      ausfuehrenMehrere([...befehle, ...wahlMerken()], `${a().titel} abgelegt`);
    } else if (wahlMerken().length) ausfuehrenMehrere(wahlMerken(), `Ablageordner für „${a().titel}“ gemerkt`);
    setLaeuft(true);
    try {
      const r = await ruf<{ ort: string; name: string; pfad: string; schon?: boolean }>('/api/dokument/ablegen', { id: neueKennung(), projekt: projekt(), art: a().titel, name: name() ?? vorschlagName(), unterordner: ordner(),
        inhalt: await base64(p.o.datei), vorschau: g()!.vorschau, bezug_objekt: m?.name ?? zu?.objekt ?? '', bezug: bezug ?? zu?.id ?? '', eingang: heute(), quelle: p.o.woher.quelle ?? '', zweite_kopie: zweiteKopie() ? 'ja' : '' });
      if (nichtFragen()) void nichtMehrFragen(`dok:${art()}`, true, a().titel);
      await p.o.woher.nachher?.();
      hinweis(r.schon ? `Gleicher Inhalt lag schon im Projekt („${r.pfad}“) – eingetragen ist ein Verweis darauf, keine zweite Kopie.`
        : `„${r.name}“ ${r.ort === 'ablage' ? `liegt im Projektordner unter ${ordner()}` : 'liegt im Bauportal (Testserver oder Projekt ohne Ordner)'}.`);
      weiter();
    } catch (e) { fehlerMelden(e); }
    finally { setLaeuft(false); }
  };
  const blink = (k: string, inhalt: JSX.Element) => <div class="dok-feld" classList={{ 'dok-rot': rot().has(k) }}>{inhalt}</div>;
  const zusammenhang = () => ({ projekt: projekt() });
  // direkt (eindeutig zuzuordnen): ohne Rückfrage ablegen nur, wenn die Rückfrage abgeschaltet ist (Regel 10.12.2026: sonst immer das Fenster
  // mit dem gewählten Ordner, änderbar) – sobald gelesen und nichts fehlt; ein Fehler beim Lesen steht als Meldung da
  const ohneRueckfrage = () => !!p.o.woher.direkt && ohneFrage(`dok:${art()}`);
  const [nichtFragen, setNichtFragen] = createSignal(false);
  let direktLos = false;
  createEffect(() => {
    if (!ohneRueckfrage() || direktLos) return;
    if (p.o.stand().fehler) { direktLos = true; hinweis(`${p.o.datei.name}: ${p.o.stand().fehler}`, { art: 'fehler' }); weiter(); return; }
    if (g() && !fehlt()) { direktLos = true; void ablegen(); }
  });
  const sichtbar = () => !ohneRueckfrage() || (!!g() && !!fehlt());
  const wurzelName = () => String(sicht.projekt?.[projekt()]?.werte.name ?? 'Projektordner');
  return (<Show when={sichtbar()}>
    <Dialog titel={`Ablegen – ${p.o.datei.name}${p.rest ? ` (noch ${p.rest})` : ''}`} gross onAbbrechen={weiter} geaendert={() => true}
      knoepfe={<><button class="knopf" onClick={weiter}>Abbrechen</button>
        <button class="knopf haupt" disabled={!g() || !!fehlt() || laeuft()} title={fehlt()} onClick={() => void ablegen()}>Ablegen</button></>}>
      <Show when={!p.o.stand().fehler} fallback={<p class="feld-fehler">Die Datei ließ sich nicht lesen: {p.o.stand().fehler}</p>}>
        <Show when={g()} fallback={<p class="still-text">Die Datei wird gelesen{/\.pdf$/i.test(p.o.datei.name) ? '' : ' (Texterkennung)'} …</p>}>
          <div class="dok-ablage">
            <img class="dok-bild" src={`data:image/jpeg;base64,${g()!.vorschau}`} alt="Erste Seite" />
            <div class="dok-felder">
              <Show when={schon()?.pfad}>{(pf) => <div class="dok-schon" role="status">
                <b>Diese Datei liegt schon im Projekt</b><span>{pf()}</span>
                <span class="still-text klein-text">{zweiteKopie() ? 'Es wird eine zweite Kopie abgelegt.' : 'Abgelegt wird nur ein Verweis darauf – keine zweite Kopie.'}</span>
                <label class="haken-zeile"><input type="checkbox" checked={zweiteKopie()} onChange={(e) => setZweiteKopie(e.currentTarget.checked)} /> trotzdem eine zweite Kopie ablegen</label>
              </div>}</Show>
              <Show when={rot().size}><p class="dok-hinweis">Rot: Das Dokument sagt etwas anderes als die Seite, auf der du bist – bitte prüfen.</p></Show>
              {blink('art', <FeldEingabe feld={{ name: 'art', titel: 'Art', art: 'auswahl', alsListe: true, optionen: p.arten.map((x) => ({ wert: x.art, titel: x.titel })) }} wert={art()} onWert={(w0) => { const w = String(w0); setArt(w); setRot(new Set([...rot()].filter((x) => x !== 'art'))); }} />)}
              {blink('projekt', <FeldEingabe feld={{ name: 'projekt', titel: 'Projekt', art: 'auswahl', alsListe: true, optionen: projekte().map((z) => ({ wert: z.id, titel: [z.werte.nummer, z.werte.name].filter(Boolean).join(' · ') })) }} wert={projekt()} onWert={(w0) => { const w = String(w0); setProjekt(w); setRot(new Set([...rot()].filter((x) => x !== 'projekt'))); setWerte({ ...werte(), lv: null }); }} />)}
              <Show when={a().felder?.firma || muster().includes('{firma}')}><FeldEingabe feld={{ name: 'firma', titel: feld('firma')?.titel ?? 'Firma', art: 'auswahl', alsListe: true, optionen: [{ wert: '', titel: '– keine –' }, ...kontakte().map((k) => ({ wert: k.id, titel: String(k.werte.name ?? '') }))] }} wert={(werte().firma as string) ?? ''} onWert={(w0) => { const w = String(w0); setze('firma', w || null); if (!werte().lv) setWerte({ ...werte(), lv: lvVorschlag(w || null) }); }} /></Show>
              <Show when={a().felder?.lv || /\{(lv|gewerk)\}/.test(muster())}><div class="feld"><label>Leistungsverzeichnis</label><Auswahlliste titel="Leistungsverzeichnis" wert={(werte().lv as string) ?? ''} optionen={[{ wert: '', titel: '– keins –' }, ...lvs().map((l) => ({ wert: l.id, titel: lvName(l) })),
                  // Angebot ohne passendes LV (Wunsch 07.12.2026): die Kette „Angebot einlesen“ legt LV und Angebot aus dieser Datei an, danach ist das LV hier gewählt
                  ...(art() === 'angebot' && projekt() && darf('lv', 'schreiben') ? [{ wert: NEUES_LV, titel: '＋ Neues LV aus diesem Angebot' }] : [])]}
                  onWert={(w) => { if (w === NEUES_LV) { angebotEinlesenOeffnen({ projekt: String(projekt()), lv: null, bieter: (werte().firma as string) || null, datei: p.o.datei, onFertig: (lv) => setze('lv', lv) }); return; } setze('lv', w || null); }} /></div></Show>
              <For each={(['nummer', 'datum', 'betrag'] as const).filter((k) => feld(k))}>{(k) => (
                <FeldEingabe feld={feld(k)!} wert={werte()[k] ?? null} onWert={(w) => setze(k, w)} herkunft={vonHand().has(k) || werte()[k] == null ? undefined : 'dokument'} zusammenhang={zusammenhang()} />
              )}</For>
              <div class="feld"><label>Dateiname im Projektordner</label><input value={name() ?? vorschlagName()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Dateiname im Projektordner" /></div>
              <div class="feld"><label>Ordner im Projektordner</label>
                <OrdnerFeld projekt={projekt()} wurzel={wurzelName()} wert={ordnerText()} gesperrt={vorschlag().herkunft === 'fest'} onWert={(x) => setEigenerOrdner(x)} />
                <small class="still-text">{eigenerOrdner() != null && ordner() !== vorschlag().ordner ? 'eigene Wahl – das Projekt merkt sie sich' : HERKUNFT_TEXT[vorschlag().herkunft]}</small></div>
              <Show when={p.o.woher.direkt}><label class="haken-zeile"><input type="checkbox" checked={nichtFragen()} onChange={(e) => setNichtFragen(e.currentTarget.checked)} /> für „{a().titel}“ nicht mehr fragen (Mein Konto → Ablage stellt es zurück)</label></Show>
              <p class="still-text klein-text">{g()!.ocr ? 'Text per Texterkennung gelesen · ' : ''}{zu ? `gehört zu: ${zu.titel}` : modell() ? `daraus wird: ${modell()!.titel}` : 'wird nur abgelegt'}</p>
            </div>
            {/* immer der Baum des Projektordners (wie in „Pläne und Dateien“), der Vorschlag vorausgewählt und aufgeklappt – breit genug rechts
                neben dem Übrigen, sonst unter dem Bild (Wunsch 15.12.2026) */}
            <Show when={mitProjektordner(projekt()) && vorschlag().herkunft !== 'fest'}>
              <div class="dok-baum"><span class="still-text klein-text">Ordner im Projektordner</span>
                <OrdnerBaum projekt={projekt()} wurzel={wurzelName()} gewaehlt={ordner()} onWahl={(x) => setEigenerOrdner(x)}
                  onDoppelklick={(x) => { setEigenerOrdner(x); if (g() && !fehlt() && !laeuft()) void ablegen(); }} /></div>
            </Show>
          </div>
        </Show>
      </Show>
    </Dialog></Show>
  );
}

// Jede Karte, zu deren Eintrag Dokumente abgelegt sind, bekommt den Reiter „Dokumente“
reiterFuerAlle.push((m, z) => {
  if (m.name === 'dokument') return undefined;
  const d = lebendeMit('dokument', 'bezug', z.id);
  return d.length ? { titel: `Dokumente (${d.length})`, inhalt: () => <DokumentListe dokumente={d} /> } : undefined;
});

/** Stellschraube loeschen: je Kachel ein ×, das das Dokument entfernt (z. B. an der LV-Position – Wunsch 07.12.2026). */
export function DokumentListe(p: { dokumente: Zeile[]; loeschen?: (d: Zeile) => void }) {
  return (
    <div class="dok-liste">
      <For each={p.dokumente}>{(d) => (<div class="dok-kachel-platz">
        <a class="dok-kachel" href={`/api/dokument/original/${d.id}`} title="Ansehen" onClick={(e) => { e.preventDefault();
          const l = p.dokumente.map((x) => ({ name: String(x.werte.name ?? 'Dokument'), url: `/api/dokument/original/${x.id}`, laden: `/api/dokument/original/${x.id}`,
            // Skizze (E3): liegt das Original im Projektordner, dieselbe Ebene wie unter „Pläne und Dateien“
            skizze: { projekt: String(x.werte.projekt ?? ''), ziel: dateiZiel(x.werte.ort === 'ablage' && x.werte.pfad ? String(x.werte.pfad) : `dokument/${x.id}`) } }));
          dateiZeigen(l, String(d.werte.name ?? 'Dokument')); }}>
          {/* derselbe Baustein wie in „Pläne und Dateien“: ohne Vorschaubild (Word, Excel, oder es ließ sich nicht erzeugen) die Endung groß */}
          <DateiKachel name={String(d.werte.name ?? '')} vorschau={`/api/dokument/vorschau/${d.id}`} />
        </a>
        <Show when={p.loeschen}><button type="button" class="dok-weg" title="Löschen" aria-label={`${String(d.werte.name ?? 'Dokument')} löschen`} onClick={() => p.loeschen!(d)}>×</button></Show>
      </div>)}</For>
    </div>
  );
}

// ---------- Eingangsordner: Scans vom Kopierer, je Datei „Ablegen“ (erkannt wie beim Hineinziehen), danach „verarbeitet“ ----------
interface EingangDatei { name: string; groesse: number; geaendert: string }
export function EingangAnsicht(): JSX.Element {
  const [stand, setStand] = createSignal<{ dateien: EingangDatei[]; nurLesen: boolean; fertig: string } | null>(null);
  const [fehler, setFehler] = createSignal('');
  const laden = async () => { try { setStand(await ruf('/api/eingang')); setFehler(''); } catch (e) { setFehler((e as Error).message); } };
  onMount(() => { void laden(); const uhr = setInterval(() => void laden(), 60000); onCleanup(() => clearInterval(uhr)); });   // überwacht, solange die Seite offen ist
  const quelle = (d: EingangDatei) => `eingang:${d.name}|${d.geaendert}`;
  const abgelegt = createMemo(() => new Set(lebende('dokument').map((x) => String(x.werte.quelle ?? ''))));
  const ablegen = async (liste: EingangDatei[]) => {
    for (const d of liste) {
      const r = await fetch(`/api/eingang/datei?name=${encodeURIComponent(d.name)}`);
      if (!r.ok) { fehlerMelden(await antwortFehler(r, `„${d.name}“ ließ sich nicht holen`)); continue; }
      dokumenteAblegen([new File([await r.blob()], d.name)], { quelle: quelle(d), ohneSeite: true,
        nachher: async () => { await ruf('/api/eingang/fertig', { name: d.name }); await laden(); } });
    }
  };
  const neue = () => (stand()?.dateien ?? []).filter((d) => ENDUNGEN.test(d.name) && !abgelegt().has(quelle(d)));
  return (
    <Rahmen schluessel="dateien.eingang"
      knoepfe={[{ titel: 'Neu laden', zeichen: 'aktualisieren', gruppe: 'Eingang', tun: () => void laden() },
        { titel: `Alle neuen ablegen (${neue().length})`, zeichen: 'datei_hoch', gruppe: 'Eingang', gesperrt: !neue().length || !darf('dokument', 'schreiben'), tun: () => void ablegen(neue()) }]}
      inhalt={<div class="blatt">
      <Show when={!fehler()} fallback={<p class="feld-fehler">{fehler()}</p>}>
        <Show when={stand()} fallback={<p class="still-text">Der Eingangsordner wird gelesen …</p>}>{(s) => (
          <>
            <p class="still-text klein-text">{s().nurLesen ? 'Testserver: Die Scans bleiben im Eingangsordner liegen – er darf den Dateiserver nur lesen. Abgelegte sind markiert.' : `Nach dem Ablegen wandert der Scan nach „${s().fertig}“.`} Die Liste wird jede Minute neu gelesen.</p>
            <Show when={s().dateien.length} fallback={<p class="still-text">Der Eingangsordner ist leer.</p>}>
              <table ref={spaltenZiehbar('ablage.eingang')} class="einlesen-tabelle eingang-tabelle">
                <thead><tr><th>Datei</th><th>eingegangen</th><th class="zahl">Größe</th><th /></tr></thead>
                <tbody>
                  <For each={s().dateien}>{(d) => (
                    <tr classList={{ schon: abgelegt().has(quelle(d)) }}>
                      <td title={d.name}>{d.name}</td><td>{new Date(d.geaendert).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</td><td class="zahl">{groesse(d.groesse)}</td>
                      <td><Show when={ENDUNGEN.test(d.name)} fallback={<span class="still-text klein-text">keine PDF/Bild</span>}>
                        <Show when={!abgelegt().has(quelle(d))} fallback={<span class="still-text klein-text">abgelegt</span>}>
                          <button type="button" class="knopf klein" disabled={!darf('dokument', 'schreiben')} onClick={() => void ablegen([d])}>Ablegen</button>
                        </Show></Show></td>
                    </tr>
                  )}</For>
                </tbody>
              </table>
            </Show>
          </>
        )}</Show>
      </Show>
    </div>} />
  );
}
