// Bauportal Office (wie bisher): Word-, Excel-, PowerPoint- und OpenDocument-Dateien öffnen sich zum Bearbeiten in einem Fenster über
// der Seite; gespeichert wird von selbst in dieselbe Datei, die vorige Fassung liegt unter „_Fassungen“ und lässt sich in der Karte
// zurückholen. „＋ Neu“ legt im Ordner ein leeres Dokument, eine Tabelle, Präsentation, Zeichnung oder eine Kopie einer Büro-Vorlage an.
// Server: server/office.ts. Der Editor (Collabora) läuft unter /office der eigenen Adresse.
import { kopiere } from './baukasten/zwischenablage';
import type { Zeile } from '../kern/befehl';
import type { ObjektModell } from '../kern/modell';
import { Tabelle } from './baukasten/tabelle';
import { ABLAGE_ID } from '../module/verwaltung/beipackzettel';
import { Einzeln } from './einzelneinstellung';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { For, Show, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { Rahmen } from './baukasten/rahmen';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ruf } from './unterbau/api';
import { sicht } from './unterbau/abgleich';
import { OrdnerFeld } from './ordnerfeld';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { BUERO_DOKUMENTE, OFFICE_NEU, PAPIERE, bearbeitbar, type Papier } from '../module/dateien/office';
import { vomServer } from './unterbau/vomserver';

const [an, setAn] = createSignal<boolean | null>(null);
/** Ist Bauportal Office eingerichtet? (einmal beim Server gefragt) */
export const officeAn = () => {
  if (an() === null) { setAn(false); void ruf<{ an: boolean }>('/api/office/an').then((r) => setAn(r.an)); }
  return !!an();
};
export const imOffice = (name: string) => officeAn() && bearbeitbar(name);

interface Offen { projekt: string; pfad: string; nachher?: () => void; url: string; token: string; ttl: number; schreiben: boolean; herkunft: string }
const [offen, setOffen] = createSignal<Offen | null>(null);
// Größe der Office-Oberfläche (Menüleisten und Ansicht) wie die Zoomstufe des Browsers – ab Werk 90 %, gemerkt je Gerät
const [groesse, setGroesse] = createSignal<number>(holen('bp.office.groesse', 0.9));
const groesseSetzen = (g: number) => { setGroesse(g); merken('bp.office.groesse', g); };

/** Datei im Editor öffnen (nachher: z. B. den Ordner neu lesen, wenn das Fenster zu ist). */
export async function officeOeffnen(projekt: string, pfad: string, nachher?: () => void): Promise<void> {
  try { setOffen({ projekt, pfad, nachher, ...(await ruf<Omit<Offen, 'projekt' | 'pfad' | 'nachher'>>(`/api/office/oeffnen?projekt=${projekt}&pfad=${encodeURIComponent(pfad)}`)) }); }
  catch (e) { fehlerMelden(e); }
}

// Aussehen des Editors (wie bisher): Registerkarten statt Menüzeile, Seitenleiste zu, Lineal aus; Farben aus der Darstellung
const UI = 'UIMode=tabbed;TextRuler=false;TextSidebar=false;SpreadsheetSidebar=false;PresentationSidebar=false;SaveAsMode=group';
function farben(): string {
  const cs = getComputedStyle(document.documentElement), v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const af = v('--akzent', '#2563eb');
  return `--co-primary-element:${af};--co-primary-element-light:color-mix(in srgb, ${af} 18%, white);--co-primary-light:color-mix(in srgb, ${af} 10%, white);--co-text-accent:${af}`;
}

export function OfficeFenster() {
  return <Show when={offen()} keyed>{(o) => <Editor o={o} />}</Show>;
}

function Editor(p: { o: Offen }) {
  const o = p.o, name = o.pfad.split('/').at(-1)!, ordner = o.pfad.split('/').slice(0, -1).join('/');
  let rahmen!: HTMLIFrameElement, formular!: HTMLFormElement;
  const [bereit, setBereit] = createSignal(false);       // der Editor hat sich gemeldet
  const [schliesst, setSchliesst] = createSignal(false); // „Speichern“ ist unterwegs – die Antwort schließt das Fenster
  const senden = (id: string, werte: object = {}) => rahmen.contentWindow?.postMessage(JSON.stringify({ MessageId: id, SendTime: Date.now(), Values: werte }), o.herkunft);
  const zu = () => { removeEventListener('message', nachricht); setOffen(null); o.nachher?.(); };
  const nachricht = (e: MessageEvent) => {
    if (e.origin !== o.herkunft || e.source !== rahmen.contentWindow) return;
    let m: { MessageId?: string; Values?: { Status?: string } };
    try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (m.MessageId === 'App_LoadingStatus' && m.Values?.Status === 'Frame_Ready') { setBereit(true); senden('Host_PostmessageReady'); }
    else if (m.MessageId === 'UI_Close') zu();
    else if (m.MessageId === 'Action_Save_Resp' && schliesst()) zu();
  };
  addEventListener('message', nachricht);
  // Schließen: der Editor speichert erst (falls etwas offen ist) und antwortet – dann zu. Ohne laufenden Editor (nur ansehen, nicht
  // geladen) gleich zu; ein zweiter Klick schließt ohne zu warten.
  const schliessen = () => { if (!o.schreiben || !bereit() || schliesst()) { zu(); return; } setSchliesst(true); senden('Action_Save', { DontTerminateEdit: false, DontSaveIfUnmodified: true, Notify: true }); };
  queueMicrotask(() => formular.submit());
  return (
    <div class="office-fenster" role="dialog" aria-modal="true" aria-label={`Bauportal Office: ${name}`}>
      <div class="office-kopf">
        <span class="office-marke">Bauportal Office</span><b>{name}</b><span class="still-text">{ordner}</span>
        <span class="still-text office-stand">{o.schreiben ? 'speichert von selbst' : 'nur ansehen'}</span>
        <button type="button" class="knopf klein still" title="Größe der Office-Oberfläche – wie die Zoomstufe des Browsers (gemerkt auf diesem Gerät)"
          onClick={() => groesseSetzen(groesse() === 1 ? 0.9 : 1)}>{groesse() === 1 ? 'Größe 100 %' : 'Größe 90 %'}</button>
        <button type="button" class="knopf klein" onClick={schliessen}>{schliesst() ? 'speichert … (nochmal: sofort schließen)' : '✕ Schließen'}</button>
      </div>
      <iframe ref={rahmen} name="bauportal-office" title="Bauportal Office" allow="clipboard-read *; clipboard-write *; fullscreen" style={{ zoom: groesse() }} />
      <form ref={formular} method="post" target="bauportal-office" action={o.url} hidden>
        <input type="hidden" name="access_token" value={o.token} /><input type="hidden" name="access_token_ttl" value={String(o.ttl)} />
        <input type="hidden" name="ui_defaults" value={UI} /><input type="hidden" name="css_variables" value={farben()} />
      </form>
    </div>
  );
}

/** „＋ Neu“: leere Datei oder Kopie einer Büro-Vorlage im Ordner anlegen – dann gleich im Editor öffnen. */
/** ordnerWahl (Stellschraube, 16.12.2026): der Ordner lässt sich im Fenster wählen (z. B. aus „Abgelegte Dokumente“) – sonst steht er fest. */
export function OfficeNeu(p: { projekt: string; ordner: string; onZu: () => void; onFertig: (pfad: string) => void; ordnerWahl?: boolean }) {
  const [ordner, setOrdner] = createSignal(p.ordner);
  const [art, setArt] = createSignal('docx');
  const [vorlage, setVorlage] = createSignal('');
  // Vorlagen im Stil des Büros (Wunsch 07.12.2026): Brief, Protokoll, Aktenvermerk … – je Papier eine Zeile (Briefbogen, vorgedrucktes
  // Papier, Bürokopf – 19.12.2026); kein zweiter Schalter, der von der ersten Wahl abhängt (Wunsch 08.12.2026)
  const [buero, setBuero] = createSignal('');
  const [papier, setPapier] = createSignal<Papier>('briefbogen');
  const bueroKnopf = (x: (typeof BUERO_DOKUMENTE)[number], pa: Papier) => (
    <button type="button" classList={{ an: buero() === x.id && (!x.briefpapier || papier() === pa) }} onClick={() => { setBuero(x.id); setPapier(pa); setArt(x.art); setVorlage(''); }}>{x.titel}</button>);
  const bd = () => BUERO_DOKUMENTE.find((x) => x.id === buero());
  const [name, setName] = createSignal('');
  const [laeuft, setLaeuft] = createSignal(false);
  const [vorlagen] = vomServer(() => true, () => ruf<{ ordner: string; vorlagen: { name: string; art: string }[] }>('/api/office/vorlagen'), { ordner: '', vorlagen: [] as { name: string; art: string }[] });
  const anlegen = async () => {
    setLaeuft(true);
    try {
      const r = await ruf<{ pfad: string; testserver: boolean }>('/api/office/neu', { projekt: p.projekt, ordner: ordner().trim().replace(/^\/+|\/+$/g, ''), name: name(), art: art(), vorlage: vorlage() || undefined,
        ...(bd() ? { buero: buero(), ...(bd()!.briefpapier ? { papier: papier() } : {}) } : {}) });
      if (r.testserver) { hinweis('Testserver: Die Ablage wird nur gelesen – die Datei wurde nicht angelegt.'); p.onZu(); return; }
      p.onFertig(r.pfad);
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(false); }
  };
  return (
    <Dialog titel="Neue Datei" onAbbrechen={p.onZu} geaendert={() => !!name() || !!vorlage() || !!buero()}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={laeuft()} onClick={() => void anlegen()}>{laeuft() ? 'legt an …' : 'Anlegen'}</button></>}>
      <div class="raster">
        <div class="feld breit"><span>Leer</span><div class="auswahl">
          <For each={OFFICE_NEU}>{(x) => <button type="button" classList={{ an: !vorlage() && !buero() && art() === x.art }} onClick={() => { setArt(x.art); setVorlage(''); setBuero(''); }}>{x.titel}</button>}</For>
        </div></div>
        <For each={PAPIERE}>{(pa) => <div class="feld breit"><span title={pa.hilfe}>{pa.titel}</span><div class="auswahl">
          <For each={BUERO_DOKUMENTE.filter((x) => x.briefpapier)}>{(x) => bueroKnopf(x, pa.wert)}</For>
        </div></div>}</For>
        <div class="feld breit"><span>Im Stil des Büros</span><div class="auswahl">
          <For each={BUERO_DOKUMENTE.filter((x) => !x.briefpapier)}>{(x) => bueroKnopf(x, 'briefbogen')}</For>
        </div></div>
        <Show when={vorlagen()?.vorlagen.length}>
          <label class="feld breit"><span>oder aus einer Büro-Vorlage</span>
            <Auswahlliste titel="Büro-Vorlage" platzhalter="keine Vorlage" optionen={[{ wert: '', titel: 'keine Vorlage' }, ...vorlagen()!.vorlagen.map((v) => ({ wert: v.name, titel: `${v.name} · ${v.art}` }))]} wert={vorlage()} onWert={(w) => { setVorlage(w ?? ''); if (w) setBuero(''); }} /></label>
        </Show>
        <label class="feld breit"><span>Name (leer: {bd() ? bd()!.name : vorlage() ? 'wie die Vorlage' : OFFICE_NEU.find((x) => x.art === art())!.name})</span><input type="text" value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
      </div>
      {/* Spickzettel (Entscheidung 07.12.2026): welche Platzhalter eigene Vorlagen kennen – zugeklappt */}
      <details class="office-spick"><summary>Platzhalter für eigene Vorlagen …</summary><PlatzhalterListe /></details>
      <Show when={p.ordnerWahl} fallback={<p class="still-text">Ort: {p.ordner || '(oberste Ebene des Projektordners)'} – gibt es den Namen schon, bekommt die neue Datei „ (2)“.</p>}>
        <div class="feld breit"><span>Ordner im Projektordner (leer: oberste Ebene)</span><OrdnerFeld projekt={p.projekt} wurzel={String(sicht.projekt?.[p.projekt]?.werte.name ?? 'Projektordner')} wert={ordner()} onWert={setOrdner} /></div>
        <p class="still-text klein-text">Gibt es den Namen dort schon, bekommt die neue Datei „ (2)“.</p>
      </Show>
    </Dialog>
  );
}

/** In der Karte einer Office-Datei: frühere Fassungen, zurückholbar (der Stand davor wird selbst eine Fassung). */
export function OfficeFassungen(p: { projekt: string; pfad: string; nachher: () => void }) {
  const [liste, { refetch }] = vomServer(() => p.pfad, (pfad) => ruf<{ fassungen: { name: string; groesse: number; geaendert: string }[] }>(`/api/office/fassungen?projekt=${p.projekt}&pfad=${encodeURIComponent(pfad)}`), { fassungen: [] as { name: string; groesse: number; geaendert: string }[] });
  const holen = async (fassung: string) => {
    try {
      const r = await ruf<{ testserver: boolean }>('/api/office/zurueckholen', { projekt: p.projekt, pfad: p.pfad, fassung });
      hinweis(r.testserver ? 'Testserver: nichts geändert (die Ablage wird hier nur gelesen).' : `Fassung „${fassung}“ zurückgeholt – der Stand davor liegt selbst als Fassung bereit.`);
      void refetch(); p.nachher();
    } catch (e) { fehlerMelden(e); }
  };
  return (
    <Show when={liste()?.fassungen.length}>
      <h4>Frühere Fassungen</h4>
      <ul class="office-fassungen"><For each={liste()!.fassungen}>{(f) => (
        <li><span>{f.name.replace(/\.[^.]+$/, '')}</span><button type="button" class="verweis-knopf" onClick={() => void holen(f.name)}>zurückholen</button></li>)}</For></ul>
    </Show>
  );
}

/** Verwaltung → Apps → Office (Wunsch 01.12.2026, kompakter 05.12.2026): in einem Satz, was Office kann; der Ordner der Büro-Vorlagen als
 *  Einstellung (dieselbe wie unter Ablage & Server) mit den Vorlagen darin; die Platzhalter als eine durchsuchbare Liste – Klick kopiert. */
type Ph = { name: string; titel: string };
const PLATZHALTER: ObjektModell = { name: 'office_platzhalter', titel: 'Platzhalter', titelMehrzahl: 'Platzhalter', anzeigeFeld: 'name', rechte: { lesen: [], schreiben: [], loeschen: [] }, felder: [
  { name: 'name', titel: 'Platzhalter', art: 'text', inListe: true, breite: 260 }, { name: 'titel', titel: 'Bedeutung', art: 'text', inListe: true, breite: 420 },
  { name: 'gruppe', titel: 'Gruppe', art: 'text', inListe: true, breite: 200 }] };
/** Platzhalter als durchsuchbare Tabelle – Klick kopiert (Verwaltung → Office und der Spickzettel im Neu-Dialog, 19.12.2026). */
type PhListe = { allgemein: Ph[]; projekt: Ph[]; verweise: { titel: string; felder: Ph[] }[]; buero: Ph[]; eigen: Ph[] };
export function PlatzhalterListe() {
  const [ph] = vomServer(() => true, () => ruf<PhListe>('/api/office/platzhalter'), undefined as PhListe | undefined);
  const kopieren = (n: string) => void kopiere(`{${n}}`, `{${n}} kopiert – in die Vorlage einfügen.`);
  const alle = () => { const p = ph(); return p ? [...p.allgemein.map((x) => ({ ...x, gruppe: 'Allgemein' })), ...p.projekt.map((x) => ({ ...x, gruppe: 'Projekt' })),
    ...p.verweise.flatMap((g) => g.felder.map((x) => ({ ...x, gruppe: `Projekt → ${g.titel}` }))), ...p.buero.map((x) => ({ ...x, gruppe: 'Büro' })), ...p.eigen.map((x) => ({ ...x, gruppe: 'Eigene Variablen' }))] : []; };
  // als Tabelle wie überall (05.12.2026): Filterzeile je Spalte (filtert die Tabelle selbst), Spaltenauswahl, Sortieren – Klick auf eine Zeile kopiert
  const zeilen = () => alle().map((x) => ({ id: x.name, geloescht: false, werte: { name: `{${x.name}}`, titel: x.titel, gruppe: x.gruppe } })) as unknown as Zeile[];
  return <>
    <p class="still-text klein-text">In geschweiften Klammern in einer Vorlage – beim Anlegen setzt das Bauportal den Wert ein. Mehrere zur Wahl: {'{bauherr.name|projekt.bauherr}'} – der erste mit Wert. Klick kopiert.</p>
    <div class="office-platzhalter"><Tabelle modell={PLATZHALTER} zeilen={zeilen()} gewaehlt={null} onWahl={(id) => { if (id) kopieren(id); }}
      leer={ph() ? 'Kein Platzhalter passt.' : 'Wird gelesen …'} /></div>
  </>;
}
export function OfficeEinstellungen() {
  const [v] = vomServer(() => true, () => ruf<{ ordner: string; vorlagen: { name: string }[] }>('/api/office/vorlagen'), { ordner: '', vorlagen: [] as { name: string }[] });
  return <Rahmen schluessel="verwaltung.app_office" inhalt={<section class="blatt frei office-seite">
    <Kartenrahmen label="Office" titel="Office">
      <p class="still-text">Word-, Excel- und PowerPoint-Dateien direkt im Bauportal öffnen und bearbeiten. Neue Dateien entstehen in jeder App mit Dateien über „Neu ▸ aus Vorlage“ – aus den Büro-Vorlagen, dazu „Kopfbogen“ und „Geschäftsbrief“ aus dem Briefbogen des Büros.</p>
      </Kartenrahmen>
      <Kartenrahmen label="Büro-Vorlagen" titel="Büro-Vorlagen">
      <Einzeln objekt="ablage" id={ABLAGE_ID} felder={['vorlagen']} />
      <Show when={v()?.vorlagen.length} fallback={<p class="still-text klein-text">{v.loading ? 'Wird gelesen …' : `Im Ordner „${v()?.ordner || 'Büro/Vorlagen'}“ liegen noch keine Vorlagen.`}</p>}>
        <p class="still-text klein-text">Im Ordner „{v()!.ordner}“: {v()!.vorlagen.map((x) => x.name).join(' · ')}</p>
      </Show>
      </Kartenrahmen>
      <Kartenrahmen label="Platzhalter" titel="Platzhalter"><PlatzhalterListe /></Kartenrahmen>
  </section>} />;
}
