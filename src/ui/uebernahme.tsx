// Übernahme – ein Fenster für alle Quellen: IFC-Datei, Assistent oder Katalog → Vorschau, was sich ändern
// würde → Übernehmen. Nichts ändert sich ohne Bestätigung; die Übernahme ist ein Vorgang (alles oder nichts).
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { createStore, unwrap } from 'solid-js/store';
import { Eingabefehler, gilt, leerwert, pruefeWerte, type Wert, type Werte } from '../kern/modell';
import { lebende, sicht, verweisname } from './unterbau/abgleich';
import { modell, ruf } from './unterbau/api';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { fehlerMelden, hinweis } from './unterbau/meldungen';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { spaltenZiehbar } from './baukasten/spalten';

import type { Vorschau } from '../kern/antworten';
import { KERN_AB_WERK, erneuertVon, mengeVon, reichtFuer } from '../module/gebaeudemodell/hausregeln';
import { DIALOG, SCHNELLWAHL, TEILE, type Frage, type Schnellwahl } from '../module/gebaeudemodell/dialog';
import { Registerleiste } from './baukasten/registerleiste';
import { Auswahlliste } from './baukasten/auswahlliste';
import { neubauVon } from '../module/gebaeudemodell/hausregeln';
import { Knopfreihe } from './baukasten/knopfreihe';
import { anzeige } from './baukasten/feld';
import { kiAn, kiFragenJson } from './baukasten/ki';
import { DOKUMENTE, ocrText, vorschlagAus } from './dateilesen';
import { wohnflaechenLesen, type RaumAngabe } from '../module/gebaeudemodell/wohnflaeche';
import { tabelleLesen } from '../kern/tabellendatei';
import { ProjektDateiWahl, type Gewaehlt } from './projektdateiwahl';
import { mitProjektordner } from './projekt';
import { zeitBerlin } from '../kern/datum';
export type { Vorschau };

interface Quelle { titel: string; wartetext: string; fertig: string; zurueck?: () => void; danach?: () => void }
type Lage = { art: 'liest' } | { art: 'vorschau'; v: Vorschau } | { art: 'uebernimmt' } | { art: 'fehler'; text: string };
const [stand, setStand] = createSignal<(Quelle & { lage: Lage }) | null>(null);

/** Holt die Vorschau einer Quelle und zeigt sie; „Übernehmen“ führt sie aus. */
export async function vorschauZeigen(q: Quelle, holen: () => Promise<Vorschau>): Promise<void> {
  setStand({ ...q, lage: { art: 'liest' } });
  try { setStand({ ...q, lage: { art: 'vorschau', v: await holen() } }); }
  catch (e) { setStand({ ...q, lage: { art: 'fehler', text: (e as Error).message } }); }
}

// IFC einlesen (Entscheidungen von Matthias, 23.12.2026): erst die Datei lesen, dann fragen – für welchen Zustand gilt sie, zeigt sie das
// ganze Gebäude, ist sie der neue Stand einer schon eingelesenen (mit Vorschlag nach den Kennungen in der Datei) –, dann die Vorschau.
interface IfcGelesen { projekt: string; version: string; name: string; token: string; bekannt: boolean; staende: { beleg: string; quelle: string; datum: string; anteil: number; zustand: string }[] }
const [ifcWahl, setIfcWahl] = createSignal<IfcGelesen | null>(null);
export function ifcEinlesen(projekt: string, version: string): void {
  dateiWaehlen('.ifc', (datei) => void ruf<Omit<IfcGelesen, 'projekt' | 'version' | 'name'>>(`/api/gebaeudemodell/ifc/lesen?projekt=${projekt}&version=${version}&name=${encodeURIComponent(datei.name)}`, datei)
    .then((r) => setIfcWahl({ projekt, version, name: datei.name, ...r }), fehlerMelden));
}
function IfcWahlFenster(p: { g: IfcGelesen }) {
  const [zustand, setZustand] = createSignal<'' | 'bestand' | 'ziel'>(''), [umfang, setUmfang] = createSignal<'' | 'ganz' | 'teil'>('');
  // Vorschlag: die Datei, aus der das meiste schon stammt – aber nur, wenn sie für denselben Zustand eingelesen wurde (die Planung ist nicht
  // der neue Stand des Bestandsplans, auch bei gleichen Kennungen)
  const vorschlag = () => p.g.staende.find((s) => s.anteil >= 0.5 && s.zustand === zustand())?.beleg ?? '';
  const [gewaehlt, setStand2] = createSignal<string | null>(null), stand = () => gewaehlt() ?? vorschlag();
  const zu = () => setIfcWahl(null);
  const weiter = () => {
    if (!zustand() || !umfang()) { hinweis('Bitte wählen, für welchen Zustand die Datei gilt und ob sie das ganze Gebäude zeigt.', { art: 'fehler' }); return; }
    const g = p.g, wahl = { projekt: g.projekt, version: g.version, token: g.token, zustand: zustand(), umfang: umfang(), loestAb: g.bekannt ? null : stand() || null };
    zu();
    void vorschauZeigen({ titel: `IFC einlesen – ${g.name}`, wartetext: 'Die Datei wird mit dem Gebäudemodell verglichen. Bei großen Dateien dauert das einen Moment …', fertig: `„${g.name}“ ist ins Gebäudemodell übernommen.` },
      () => ruf<Vorschau>('/api/gebaeudemodell/ifc/vorschau', wahl));
  };
  const karte = (an: boolean, titel: string, text: string, tun: () => void) => (
    <button type="button" role="radio" class="beleg-karte ifc-karte" aria-checked={an} classList={{ aktiv: an }} onClick={tun}><span><b>{titel}</b><br /><small>{text}</small></span></button>);
  return (
    <Dialog titel="Plan einlesen" unter={p.g.name} onAbbrechen={zu} geaendert={() => !!zustand() || !!umfang()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={zu}>Abbrechen</button><button class="knopf haupt" onClick={weiter}>Weiter zur Vorschau</button></>}>
      <p class="feld-titel">Für welchen Zustand gilt die Datei?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Zustand">
        {karte(zustand() === 'bestand', 'Bestand heute', 'So steht das Gebäude jetzt da.', () => setZustand('bestand'))}
        {karte(zustand() === 'ziel', 'Geplanter Zustand', 'So soll das Gebäude werden.', () => setZustand('ziel'))}
      </div>
      <p class="feld-titel">Was zeigt die Datei?</p>
      <div class="beleg-wahl" role="radiogroup" aria-label="Umfang">
        {karte(umfang() === 'ganz', 'Das ganze Gebäude', 'Im geplanten Zustand gilt: Was im Bestand steht und hier fehlt, wird abgebrochen.', () => setUmfang('ganz'))}
        {karte(umfang() === 'teil', 'Nur einen Teil', 'Zum Beispiel einen Anbau oder ein Geschoss. Was hier fehlt, bleibt.', () => setUmfang('teil'))}
      </div>
      <Show when={!p.g.bekannt} fallback={<p class="still-text">Genau diese Datei wurde schon eingelesen – es wird nur übernommen, was noch fehlt.</p>}>
        <p class="feld-titel">Ist das ein neuer Stand einer schon eingelesenen Datei?</p>
        <div class="beleg-wahl" role="radiogroup" aria-label="Stand">
          <For each={p.g.staende}>{(s) => karte(stand() === s.beleg, `Neuer Stand von „${s.quelle}“`,
            `${s.datum ? `eingelesen am ${s.datum.split('-').reverse().join('.')} · ` : ''}${Math.round(s.anteil * 100)} % von dem, was diese Datei zeigt, stammt schon daraus${s.beleg === vorschlag() ? ' – Vorschlag' : ''}${s.zustand ? ` · eingelesen für „${s.zustand === 'bestand' ? 'Bestand heute' : 'Geplanter Zustand'}“` : ''}. Was sich geändert hat, steht danach neu daneben; was fehlt, wird entfernt (zurückholbar).`, () => setStand2(s.beleg))}</For>
          {karte(stand() === '', 'Eine weitere Datei', 'Kein neuer Stand: Die Datei kommt dazu, nichts wird entfernt.', () => setStand2(''))}
        </div>
      </Show>
    </Dialog>
  );
}

/** GAEB einlesen: ohne LV ein neues LV (X81–X83/X86), mit LV der Abgleich – oder ein Angebot (X84) bzw. Nebenangebot (X85) zu diesem LV. */
export const GAEB = '.x83,.x84,.x85,.x86,.x81,.x82,.xml,.p83,.p84,.p85,.p86,.p81,.p82,.X83,.X84,.X85,.X86,.P83,.P84,.P85,.P86';
export function gaebEinlesen(projekt: string, lv?: string): void {
  dateiWaehlen(GAEB, (datei) => gaebDatei(projekt, lv, datei));
}
/** Eine schon gewählte (oder ins LV gezogene) GAEB-Datei lesen. */
export function gaebDatei(projekt: string, lv: string | undefined, datei: File): void {
  void vorschauZeigen({ titel: `GAEB einlesen – ${datei.name}`, wartetext: 'Die Datei wird gelesen und mit dem Projekt verglichen …', fertig: `„${datei.name}“ ist übernommen.` },
      () => ruf<Vorschau>(`/api/ava/gaeb/vorschau?projekt=${projekt}${lv ? `&lv=${lv}` : ''}&datei=${encodeURIComponent(datei.name)}`, datei));   // der Dateiname wird die Herkunft der Positionen
}

// ---------- Assistent: Fragen zum Gebäude, daraus ein erstes geschätztes Modell ----------
const FRAGEN = ['Gebäude', 'Größe', 'Bauweise', 'Technik und Ausbau', 'Baustelle', 'Bestand', 'Anbau', 'Aufstockung'];
const NEU = '';
const [fragen, setFragen] = createSignal<{ projekt: string; version: string } | null>(null);
const [antworten, setAntworten] = createStore<{ gebaeude: string; werte: Werte; ki: Record<string, string>; raeume: RaumAngabe[] }>({ gebaeude: NEU, werte: {}, ki: {}, raeume: [] });

const vorhandene = (version: string) => Object.values(sicht.gebaeude ?? {}).filter((z) => !z.geloescht && z.werte.version === version);
function laden(gebaeude: string): void {
  const m = modell('gebaeude');
  const z = gebaeude ? sicht.gebaeude?.[gebaeude] : undefined;
  // Was die Schätzung selbst ans Gebäude geschrieben hat (BGF, Herkunft „geschätzt“), kommt nicht als Antwort zurück – sonst rechnete der
  // nächste Durchlauf mit der alten BGF statt mit der Wohnfläche (Fehler 21.12.2026: Bodenplatte 740 m² statt 556 m²)
  const r = z ? unwrap(z) : undefined;
  const eingegeben = (name: string) => r && r.herkunft?.[name] !== 'geschaetzt';
  // Räume: die, die der Assistent selbst angelegt hat (Kennung „assistent:“) – Räume aus einem Plan oder von Hand bleiben außen vor
  const raeume = Object.values(sicht.raum ?? {}).filter((x) => !x.geloescht && String(x.werte.kennung ?? '').startsWith(`assistent:${gebaeude}:`))
    .sort((a, b) => String(a.werte.kennung).localeCompare(String(b.werte.kennung), 'de', { numeric: true }))
    .map((x) => ({ geschoss: verweisname('geschoss', String(x.werte.geschoss ?? '')), name: String(x.werte.name ?? ''), flaeche: Number(x.werte.flaeche ?? 0), art: 'wohn' as const }));
  setAntworten({ gebaeude, werte: Object.fromEntries(m.felder.filter((f) => FRAGEN.includes(f.gruppe ?? '')).map((f) => [f.name, r && eingegeben(f.name) ? (r.werte[f.name] ?? leerwert(f)) : leerwert(f)])), ki: {}, raeume });
}

export function assistentStarten(projekt: string, version: string): void {
  laden(vorhandene(version)[0]?.id ?? NEU);
  setFragen({ projekt, version });
}

function AssistentFenster(p: { projekt: string; version: string }) {
  const m = modell('gebaeude');
  const [fehler, setFehler] = createStore<Record<string, string | undefined>>({});
  const weiter = () => {
    try {
      // Nur was gerade gilt, geht mit (Fragen zum Bestand nicht beim reinen Neubau); die Bezeichnung ist im Assistenten freiwillig – leer heißt das Gebäude „Gebäude“
      const werte = pruefeWerte(m, Object.fromEntries(Object.entries(antworten.werte).filter(([k, w]) => gilt(m.felder.find((f) => f.name === k)!, antworten.werte, m) && !(k === 'name' && !w))), false);
      const zu = fragen()!;   // vor dem Schließen merken: danach gibt es dieses Fenster nicht mehr
      setFragen(null);
      void vorschauZeigen({ titel: 'Assistent – Vorschau', wartetext: 'Das Gebäudemodell wird aus den Angaben geschätzt …', fertig: 'Die Angaben sind ins Gebäudemodell übernommen.', zurueck: () => setFragen(zu) },
        () => ruf<Vorschau>('/api/gebaeudemodell/assistent/vorschau', { ...zu, gebaeude: antworten.gebaeude || null, antworten: werte, raeume: unwrap(antworten.raeume).filter((r) => r.name.trim() && r.flaeche > 0) }));
    } catch (e) {
      if (!(e instanceof Eingabefehler)) throw e;
      for (const f of m.felder) setFehler(f.name, e.felder[f.name]);
    }
  };
  const antwort = (name: string, w: Wert, vonKi?: string) => {
    setAntworten('werte', name, w); setAntworten('ki', name, vonKi ?? '');
    // Kern-/Wohnungssanierung: „Was wird erneuert?“ vorbelegt mit Bäder, Elektro, Böden, Wände/Decken (Entscheidung 21.12.2026) – abwählbar
    if (name === 'massnahme' && /kernsanierung|wohnungssanierung|innenausbau/.test(String(w ?? '')) && !antworten.werte.bereiche) setAntworten('werte', 'bereiche', KERN_AB_WERK.join(','));
    const werte = { ...antworten.werte, [name]: w };
    for (const f of m.felder) {
      if (!(f.name in antworten.werte) || f.name === name) continue;
      const alt = antworten.werte[f.name];
      if (alt === '' || alt == null) continue;
      if (!gilt(f, werte, m)) { setAntworten('werte', f.name, leerwert(f)); continue; }   // die Frage fällt weg
      if (f.optionen && f.art !== 'mehrfach') { const o = f.optionen.find((x) => x.wert === String(alt)); if (o?.wenn && !gilt({ ...f, wenn: o.wenn }, werte, m)) setAntworten('werte', f.name, ''); }   // die Antwort fällt weg
    }
  };
  // KI-Schicht (21.12.2026): Unterlagen auswerten – Bauakte, Baubeschreibung, Schriftverkehr, Mails (Dateien oder eingefügter Text) → die KI
  // beantwortet die Fragen des Assistenten daraus, jede Antwort trägt die Marke „von der KI“ mit Fundstelle; geändert gilt sie als eingegeben.
  const [unterlagen, setUnterlagen] = createSignal<{ name: string; text: string }[]>([]), [eingefuegt, setEingefuegt] = createSignal(''), [liest, setLiest] = createSignal<'' | 'datei' | 'ki'>('');
  const [gelesen, setGelesen] = createSignal('');
  const dateiLesen = async (f: File) => {
    setLiest('datei');
    try { const g = await vorschlagAus(f); if (g) setUnterlagen((u) => [...u, { name: `${f.name}${g.ocr ? ` (${ocrText(g)})` : ''}`, text: g.zeilen.map((z) => z.text).join('\n') }]); }
    finally { setLiest(''); }
  };
  const dateienLesen = () => dateiWaehlen(DOKUMENTE, dateiLesen, { mehrere: true });
  // aus dem Projektordner (Baustein ProjektDateiWahl): die Datei bleibt, wo sie ist – gelesen wird eine Kopie
  const [ausOrdner, setAusOrdner] = createSignal(false);
  const ordnerGewaehlt = async (l: Gewaehlt[]) => {
    setAusOrdner(false);
    for (const { pfad } of l) {
      try { const r = await fetch(`/api/ablage/datei?projekt=${p.projekt}&pfad=${encodeURIComponent(pfad)}`); if (!r.ok) throw new Error(`„${pfad}“ ließ sich nicht laden.`);
        await dateiLesen(new File([await r.blob()], pfad.split('/').pop() ?? pfad)); }
      catch (e) { fehlerMelden(e); }
    }
  };
  // Mails des Projekts aus dem Posteingang: anhaken, der Text (Betreff, Absender, Vorschau) geht als Unterlage mit
  const [ausMails, setAusMails] = createSignal(false);
  const mails = () => lebende('eingang').filter((z) => z.werte.projekt === p.projekt).sort((a, b) => String(b.werte.zeit ?? '').localeCompare(String(a.werte.zeit ?? '')));
  const mailDazu = (z: Zeile) => setUnterlagen((u) => [...u, { name: `Mail „${String(z.werte.betreff ?? '')}“ (${String(z.werte.von_name ?? z.werte.von ?? '')}, ${zeitBerlin(String(z.werte.zeit ?? ''))})`,
    text: `Betreff: ${String(z.werte.betreff ?? '')}\nVon: ${String(z.werte.von_name ?? '')} ${String(z.werte.von ?? '')}\nEingang: ${zeitBerlin(String(z.werte.zeit ?? ''))}\n\n${String(z.werte.vorschau ?? '')}` }]);
  const fragenText = () => m.felder.filter((f) => f.name in antworten.werte && f.name !== 'name' && gilt(f, antworten.werte, m)).map((f) =>
    `${f.name} | ${f.titel} | ${f.art}${f.optionen ? ' | ' + f.optionen.map((o) => `${o.wert}: ${o.titel}`).join(', ') : f.einheit ? ` | ${f.einheit}` : ''}`).join('\n');
  const auswerten = async () => {
    const teile = [...unterlagen(), ...(eingefuegt().trim() ? [{ name: 'Eingefügter Text', text: eingefuegt().trim() }] : [])];
    if (!teile.length) return;
    setLiest('ki');
    try {
      const text = [`Fragen (Kennung | Frage | Art | Antworten oder Einheit):`, fragenText(), '', ...teile.map((t) => `Unterlage „${t.name}“:\n${t.text}`)].join('\n').slice(0, 20000);
      const j = await kiFragenJson<{ antworten?: { feld?: string; wert?: unknown; p?: number; fundstelle?: string }[] }>('gebaeude_lesen', text, { projekt: p.projekt });
      if (!j) return;
      let n = 0;
      for (const a of j.antworten ?? []) {
        const f = m.felder.find((x) => x.name === a.feld && x.name in antworten.werte); if (!f || a.wert == null || a.wert === '') continue;
        let w: Wert;
        if (f.art === 'mehrfach') { const k = String(a.wert).split(',').map((x) => x.trim()).filter((x) => f.optionen?.some((o) => o.wert === x)); if (!k.length) continue; w = k.join(','); }
        else if (f.optionen) { const o = f.optionen.find((o) => o.wert === String(a.wert).trim() || o.titel.toLowerCase() === String(a.wert).trim().toLowerCase()); if (!o) continue; w = o.wert; }
        else if (f.art === 'zahl') { const z = Number(String(a.wert).replace(',', '.')); if (!Number.isFinite(z)) continue; w = z; }
        else if (f.art === 'ja_nein') w = a.wert === true || a.wert === 'true' || a.wert === 'ja';
        else w = String(a.wert).trim();
        antwort(f.name, w, `${String(a.fundstelle ?? '').trim() || 'aus den Unterlagen'}${a.p != null ? ` · ${Math.round(Number(a.p) * 100)} %` : ''}`); n++;
      }
      setGelesen(n ? `${n} ${n === 1 ? 'Antwort' : 'Antworten'} aus ${teile.length} ${teile.length === 1 ? 'Unterlage' : 'Unterlagen'} vorausgefüllt – bitte prüfen.` : 'Die KI hat in den Unterlagen nichts zu den Fragen gefunden.');
    } finally { setLiest(''); }
  };
  // Schnellwahl (Entscheidung 21.12.2026): häufige Vorhaben füllen Maßnahme und Bauteiltabelle vor; „＋ Anbau“/„＋ Aufstockung“ ergänzen
  const schnell = (x: Schnellwahl) => {
    const alt = mengeVon(antworten.werte.massnahme);
    if (!x.dazu) for (const n of ['bereiche', 'bereiche_neu', 'bereiche_rueckbau']) setAntworten('werte', n, '');
    antwort('massnahme', (x.dazu ? [...new Set([...alt].filter((m) => m !== 'neubau').concat(x.massnahme))] : x.massnahme).join(','));
    if (x.bereiche) antwort('bereiche', x.bereiche.join(','));
    if (x.neu) antwort('bereiche_neu', x.neu.join(','));
    if (x.rueckbau) antwort('bereiche_rueckbau', x.rueckbau.join(','));
  };
  // Bauteiltabelle: je Zeile genau eine Spalte. Solange nichts gewählt ist, zeigt sie, womit die Hausregeln rechnen (ab Werk je Maßnahme);
  // die erste Änderung schreibt alle drei Felder ausdrücklich.
  const tabellenStand = (t: NonNullable<Frage['tabelle']>) => {
    const felder = t.spalten.flatMap((sp) => (sp.feld ? [sp.feld] : []));
    const leer = felder.every((f) => !String(antworten.werte[f] ?? ''));
    return Object.fromEntries(felder.map((f) => [f, leer ? (f === 'bereiche' ? erneuertVon(antworten.werte) : new Set<string>()) : mengeVon(antworten.werte[f])])) as Record<string, Set<string>>;
  };
  const spalteVon = (t: NonNullable<Frage['tabelle']>, zeile: string) => { const st = tabellenStand(t); return t.spalten.find((sp) => sp.feld && st[sp.feld]!.has(zeile))?.titel ?? t.spalten.find((sp) => !sp.feld)!.titel; };
  const tabelleSetzen = (t: NonNullable<Frage['tabelle']>, zeile: string, titel: string) => {
    const st = tabellenStand(t), ziel = t.spalten.find((sp) => sp.titel === titel)?.feld;
    for (const [f, m] of Object.entries(st)) { m.delete(zeile); if (f === ziel) m.add(zeile); antwort(f, t.zeilen.map((z) => z.wert).filter((w) => m.has(w)).join(',')); }
  };
  // Räume (freiwillig, fürs Raumbuch): eintippen, Wohnflächenberechnung einlesen (ohne KI), Grundriss nur über die KI-Schicht
  // einzeln je Wert setzen – derselbe Eintrag bleibt (sonst baute die Liste die Zeile neu, und das Feld verlöre beim Tippen den Fokus)
  const raumSetzen = (i: number, w: Partial<RaumAngabe>) => { for (const [k, v] of Object.entries(w)) setAntworten('raeume', i, k as keyof RaumAngabe, v as never); };
  const raeumeDazu = (l: RaumAngabe[], woher: string) => {
    if (!l.length) { hinweis(`${woher}: keine Räume mit Fläche gefunden.`); return; }
    setAntworten('raeume', (alt) => [...alt.filter((r) => r.name.trim()), ...l]);
    hinweis(`${l.length} ${l.length === 1 ? 'Raum' : 'Räume'} aus ${woher} – bitte prüfen.`);
  };
  const wflLesen = () => dateiWaehlen('.xlsx,.xls,.xlsm,.csv', async (f) => {
    try { const t = await tabelleLesen(f.name, new Uint8Array(await f.arrayBuffer())); raeumeDazu(wohnflaechenLesen([t.kopf, ...t.zeilen]), `„${f.name}“`); } catch (e) { fehlerMelden(e); }
  });
  const [grundrissLiest, setGrundrissLiest] = createSignal(false);
  const grundrissLesen = () => dateiWaehlen(DOKUMENTE, async (f) => {
    setGrundrissLiest(true);
    try {
      const g = await vorschlagAus(f); if (!g) return;
      const j = await kiFragenJson<{ raeume?: { geschoss?: unknown; name?: unknown; flaeche?: unknown }[] }>('raeume_lesen', g.zeilen.map((z) => z.text).join('\n').slice(0, 20000), { projekt: p.projekt });
      if (j) raeumeDazu((j.raeume ?? []).map((r) => ({ geschoss: String(r.geschoss ?? 'EG').slice(0, 60), name: String(r.name ?? '').trim(), flaeche: Number(String(r.flaeche ?? '').replace(',', '.')), art: 'wohn' as const }))
        .filter((r) => r.name && r.flaeche > 0), `„${f.name}“ (KI)`);
    } finally { setGrundrissLiest(false); }
  });
  const wohnSumme = () => Math.round(antworten.raeume.filter((r) => r.art === 'wohn').reduce((s, r) => s + (r.flaeche > 0 ? r.flaeche : 0), 0) * 100) / 100;
  const RaeumeListe = () => (
    <div class="as-raeume">
      <div class="reihe">
        <button type="button" class="knopf" onClick={wflLesen}>Wohnflächenberechnung einlesen …</button>
        <Show when={kiAn(p.projekt)}><button type="button" class="knopf" disabled={grundrissLiest()} title="PDF oder Bild eines Grundrisses – die KI liest die Raumstempel, du prüfst die Liste" onClick={grundrissLesen}>{grundrissLiest() ? 'Die KI liest …' : 'Grundriss auswerten …'}</button></Show>
        <button type="button" class="knopf" onClick={() => setAntworten('raeume', (l) => [...l, { geschoss: l.at(-1)?.geschoss ?? 'EG', name: '', flaeche: 0, art: 'wohn' }])}>＋ Raum</button>
      </div>
      <Show when={antworten.raeume.length} fallback={<p class="still-text klein-text">Noch keine Räume – überspringen geht auch: Böden und Wände schätzen die Hausregeln aus der Fläche.</p>}>
        <table class="matrix as-raumtabelle" aria-label="Räume">
          <thead><tr><th>Geschoss</th><th>Raum</th><th>Fläche in m²</th><th aria-label="Entfernen" /></tr></thead>
          <tbody><For each={antworten.raeume}>{(r, i) => (
            <tr>
              <td><FeldEingabe ohneBeschriftung sofort feld={{ name: 'geschoss', titel: `Geschoss Raum ${i() + 1}`, art: 'text' }} wert={r.geschoss} onWert={(w) => raumSetzen(i(), { geschoss: String(w ?? '') })} /></td>
              <td><FeldEingabe ohneBeschriftung sofort feld={{ name: 'name', titel: `Raum ${i() + 1}`, art: 'text' }} wert={r.name} onWert={(w) => raumSetzen(i(), { name: String(w ?? '') })} /></td>
              <td><FeldEingabe ohneBeschriftung sofort passend feld={{ name: 'flaeche', titel: `Fläche Raum ${i() + 1}`, art: 'zahl' }} wert={r.flaeche || null} onWert={(w) => raumSetzen(i(), { flaeche: Number(String(w ?? '').replace(',', '.')) || 0 })} /></td>
              <td><button type="button" class="verweis-knopf" aria-label={`Raum ${i() + 1} entfernen`} onClick={() => setAntworten('raeume', (l) => l.filter((_, k) => k !== i()))}>×</button></td>
            </tr>
          )}</For></tbody>
        </table>
        <p class="still-text klein-text">{antworten.raeume.length} Räume · Wohnfläche {wohnSumme().toLocaleString('de-DE')} m²
          <Show when={wohnSumme() > 0 && Number(antworten.werte.wohnflaeche ?? 0) !== wohnSumme()}> · <button type="button" class="verweis-knopf" onClick={() => antwort('wohnflaeche', wohnSumme())}>als Wohn-/Nutzfläche übernehmen</button></Show></p>
      </Show>
    </div>
  );
  // Dialog (Entscheidung 21.12.2026): eine Frage nach der anderen, die beantworteten als Verlauf darüber – zurückspringen per Klick
  const feldVonName = (n: string) => m.felder.find((f) => f.name === n);
  const felderDer = (q: (typeof DIALOG)[number]) => q.felder.map(feldVonName).filter((f): f is NonNullable<typeof f> => !!f && f.name in antworten.werte && gilt(f, antworten.werte, m));
  // Reiter je Gebäudeteil (Entscheidung 21.12.2026): Bestand bzw. Neubau, Anbau, Aufstockung – je Reiter seine Fragen und sein eigener Schritt;
  // „＋ Teil“ nimmt einen Anbau oder eine Aufstockung zur Maßnahme dazu
  const [reiter, setReiter] = createSignal<'' | 'anbau' | 'aufstockung'>('');
  const teile = () => TEILE.filter((t) => !t.massnahme || mengeVon(antworten.werte.massnahme).has(t.massnahme));
  const teilDazu = (id: string) => { const t = TEILE.find((x) => x.id === id); if (!t?.massnahme) return;
    antwort('massnahme', [...new Set([...mengeVon(antworten.werte.massnahme)].filter((m) => m !== 'neubau').concat(t.massnahme))].join(',')); setReiter(t.id); setSchritt(0); };
  const fragenJetzt = () => DIALOG.filter((q) => (q.teil ?? '') === (teile().some((t) => t.id === reiter()) ? reiter() : '') && (q.sonder || felderDer(q).length));
  const [schritt, setSchritt] = createSignal(0);
  // am Ende eines Reiters geht „Weiter →“ zum nächsten Gebäudeteil
  const naechsterTeil = () => { const l = teile(), i = l.findIndex((t) => t.id === reiter()); return l[i + 1]; };
  const reiterWahl = (id: string) => { setReiter(id as '' | 'anbau' | 'aufstockung'); setSchritt(0); };
  const hier = () => fragenJetzt()[Math.min(schritt(), fragenJetzt().length - 1)]!;
  const letzte = () => schritt() >= fragenJetzt().length - 1;
  const antwortText = (q: (typeof DIALOG)[number]) => q.sonder === 'raeume' ? (antworten.raeume.length ? `${antworten.raeume.length} Räume, ${wohnSumme().toLocaleString('de-DE')} m² Wohnfläche` : 'keine – die Hausregeln schätzen') : q.tabelle
    ? q.tabelle.spalten.filter((sp) => sp.feld).map((sp) => { const m = tabellenStand(q.tabelle!)[sp.feld!]!; return m.size ? `${sp.titel}: ${q.tabelle!.zeilen.filter((z) => m.has(z.wert)).map((z) => z.titel).join(', ')}` : ''; }).filter(Boolean).join(' · ') || 'alles bleibt'
    : felderDer(q).map((f) => { const w = antworten.werte[f.name]; return w === '' || w == null || w === false ? '' : f.art === 'ja_nein' ? f.titel : anzeige(f, w); }).filter(Boolean).join(' · ') || 'übersprungen – es gilt die Vorgabe';
  return (
    <Dialog titel="Assistent – Angaben zum Gebäude" breit onAbbrechen={() => setFragen(null)}
      knoepfe={<><button class="knopf" onClick={() => setFragen(null)}>Abbrechen</button>
        <span class="knopf-paar">
          <button class="knopf" disabled={schritt() === 0} onClick={() => setSchritt(schritt() - 1)}>← Zurück</button>
          <button class="knopf" classList={{ haupt: letzte() && !naechsterTeil() }} onClick={weiter}>Vorschau</button>
          <Show when={!letzte() || naechsterTeil()}><button class="knopf haupt" onClick={() => (letzte() ? reiterWahl(naechsterTeil()!.id) : setSchritt(schritt() + 1))}>Weiter →</button></Show>
        </span></>}>
      <div class="reicht-leiste" role="status" aria-label="Wozu die Angaben reichen">
        <For each={reichtFuer(antworten.werte)}>{(r) => (
          <span class={`reicht ${r.stand}`} title={r.fehlt.length ? `${r.stand === 'rot' ? 'Es fehlt' : 'Genauer mit'}: ${r.fehlt.join(', ')}` : 'Die Angaben reichen'}>{r.titel}</span>
        )}</For>
      </div>
      <p class="still-text">Wenige Angaben genügen: Aus Art, Größe und Bauweise entsteht ein erstes, geschätztes Gebäudemodell. Jede Frage lässt sich überspringen – dann gilt eine Vorgabe. Alles lässt sich später ändern; ein eingelesener Plan ersetzt die Schätzung.</p>
      <Show when={vorhandene(p.version).length}>
        <FeldEingabe feld={{ name: 'gebaeude', titel: 'Für welches Gebäude?', art: 'auswahl', alsListe: true, optionen: [...vorhandene(p.version).map((z) => ({ wert: z.id, titel: String(z.werte.name ?? '') })), { wert: NEU, titel: '+ neues Gebäude' }] }}
          wert={antworten.gebaeude} onWert={(w) => laden(String(w ?? NEU))} />
      </Show>
      <Show when={kiAn(p.projekt)}>
        <fieldset class="fragen as-unterlagen"><legend>Unterlagen auswerten</legend>
          <p class="still-text klein-text">Alte Bauakte, Baubeschreibung, Schriftverkehr oder Mails – die KI liest sie und füllt die Fragen unten vor, mit Fundstelle. Jede Antwort bleibt ein Vorschlag, bis du sie prüfst.</p>
          <div class="reihe">
            <button type="button" class="knopf" disabled={!!liest()} onClick={dateienLesen}>Vom Rechner …</button>
            <button type="button" class="knopf" disabled={!!liest() || !mitProjektordner(p.projekt)} title={mitProjektordner(p.projekt) ? 'Dateien aus dem Projektordner – sie bleiben, wo sie sind' : 'Dieses Projekt hat noch keinen Projektordner'} onClick={() => setAusOrdner(true)}>Aus dem Projektordner …</button>
            <button type="button" class="knopf" disabled={!!liest() || !mails().length} title={mails().length ? 'Mails dieses Projekts aus dem Posteingang' : 'Im Posteingang ist diesem Projekt noch keine Mail zugeordnet'} onClick={() => setAusMails(true)}>Aus dem Posteingang …</button>
            <For each={unterlagen()}>{(u, i) => <span class="as-unterlage">{u.name} <button type="button" class="verweis-knopf" aria-label={`${u.name} entfernen`} onClick={() => setUnterlagen((x) => x.filter((_, k) => k !== i()))}>×</button></span>}</For>
          </div>
          <FeldEingabe sofort ohneKi feld={{ name: 'eingefuegt', titel: 'Oder Text einfügen (z. B. eine Mail)', art: 'langtext', zeilen: 3 }} wert={eingefuegt()} onWert={(w) => setEingefuegt(String(w ?? ''))} />
          <div class="reihe">
            <button type="button" class="knopf haupt" disabled={!!liest() || (!unterlagen().length && !eingefuegt().trim())} onClick={() => void auswerten()}>{liest() === 'ki' ? 'Die KI liest …' : liest() === 'datei' ? 'Datei wird gelesen …' : 'Auswerten'}</button>
            <Show when={gelesen()}><span class="still-text klein-text">{gelesen()}</span></Show>
          </div>
        </fieldset>
        <Show when={ausOrdner()}><ProjektDateiWahl projekt={p.projekt} titel="Unterlagen aus dem Projektordner" mehrere onWahl={(l) => void ordnerGewaehlt(l)} onZu={() => setAusOrdner(false)} /></Show>
        <Show when={ausMails()}><MailWahl mails={mails()} onWahl={(l) => { setAusMails(false); l.forEach(mailDazu); }} onZu={() => setAusMails(false)} /></Show>
      </Show>
      <Show when={teile().length > 1 || mengeVon(antworten.werte.massnahme).size}>
        <div class="as-teile">
          <Registerleiste label="Gebäudeteile" register={teile().map((t) => ({ id: t.id || 'haupt', titel: t.titel(neubauVon(antworten.werte)) }))} wahl={reiter() || 'haupt'} onWahl={(id) => reiterWahl(id === 'haupt' ? '' : id)} />
          <Show when={!neubauVon(antworten.werte) || teile().length > 1}>
            <Auswahlliste titel="Gebäudeteil dazu" aussehen="chip" platzhalter="＋ Teil" wert={null} optionen={TEILE.filter((t) => t.massnahme && !teile().includes(t)).map((t) => ({ wert: t.id, titel: t.titel(false) }))} onWert={teilDazu} />
          </Show>
        </div>
      </Show>
      {/* Hierarchie (20.12.2026): Eine Antwort, die eine spätere Frage oder Antwort ausschließt, leert sie – so bleibt nichts Unsichtbares stehen,
          und die Hausregeln rechnen dafür mit ihrer Vorgabe. Die Regeln stehen im Beipackzettel (Stellschraube „wenn“ an Feld und Option). */}
      <div class="as-verlauf" role="log" aria-label="Bisherige Antworten">
        <For each={fragenJetzt().slice(0, Math.min(schritt(), fragenJetzt().length - 1))}>{(q, i) => (
          <button type="button" class="as-zurueck" title="Zu dieser Frage zurück" onClick={() => setSchritt(i())}>
            <span class="as-frage">{q.frage(antworten.werte)}</span><span class="as-antwort">{antwortText(q)}</span>
          </button>
        )}</For>
      </div>
      <Show when={hier()} keyed>{(q) => (
        <fieldset class="fragen as-jetzt"><legend>{q.frage(antworten.werte)} <span class="still-text klein-text">Frage {Math.min(schritt(), fragenJetzt().length - 1) + 1} von {fragenJetzt().length}</span></legend>
          <Show when={q.id === 'was'}>
            <div class="as-schnell" role="group" aria-label="Schnellwahl">
              <span class="still-text klein-text">Schnellwahl:</span>
              <For each={SCHNELLWAHL}>{(x) => <button type="button" class="knopf klein" onClick={() => schnell(x)}>{x.titel}</button>}</For>
            </div>
          </Show>
          <Show when={q.sonder === 'raeume'}><RaeumeListe /></Show>
          <Show when={q.tabelle} fallback={<div class="raster">
            <For each={felderDer(q)}>{(f) => (<>
              <FeldEingabe feld={f.name === 'name' ? { ...f, pflicht: false } : f} wert={antworten.werte[f.name] ?? null} fehler={fehler[f.name]} sofort zusammenhang={antworten.werte} herkunft={antworten.ki[f.name] ? 'ki' : undefined} onWert={(w) => antwort(f.name, w)} />
              <Show when={antworten.ki[f.name]}><span class="as-fundstelle still-text klein-text">{antworten.ki[f.name]}</span></Show>
            </>)}</For>
          </div>}>{(t) => (
            <table class="matrix as-tabelle" aria-label="Bauteiltabelle">
              <thead><tr><th scope="col">Bauteilgruppe</th><th scope="col">{t().spalten.map((sp) => sp.titel).join(' · ')}</th></tr></thead>
              <tbody><For each={t().zeilen}>{(z) => (
                <tr><th scope="row">{z.titel}</th>
                  <td><Knopfreihe segment klein titel={z.titel} optionen={t().spalten.map((sp) => ({ wert: sp.titel, titel: sp.titel }))} wert={spalteVon(t(), z.wert)} onWert={(w) => tabelleSetzen(t(), z.wert, w)} /></td></tr>
              )}</For></tbody>
            </table>
          )}</Show>
        </fieldset>
      )}</Show>
    </Dialog>
  );
}

/** Mails des Projekts anhaken (Posteingang) – neueste zuerst. */
function MailWahl(p: { mails: Zeile[]; onWahl: (l: Zeile[]) => void; onZu: () => void }): JSX.Element {
  const [an, setAn] = createSignal<Set<string>>(new Set());
  const um = (id: string) => setAn((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return <Dialog titel="Unterlagen aus dem Posteingang" onAbbrechen={p.onZu}
    knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!an().size} onClick={() => p.onWahl(p.mails.filter((m) => an().has(m.id)))}>{an().size ? `${an().size} ${an().size === 1 ? 'Mail' : 'Mails'} dazu` : 'Dazu'}</button></>}>
    <ul class="as-mails"><For each={p.mails}>{(m) => <li><label><input type="checkbox" checked={an().has(m.id)} onChange={() => um(m.id)} />{' '}
      <b>{String(m.werte.betreff ?? '')}</b> <span class="still-text klein-text">{String(m.werte.von_name ?? m.werte.von ?? '')} · {zeitBerlin(String(m.werte.zeit ?? ''))}</span></label></li>}</For></ul>
  </Dialog>;
}

export function Uebernahmefenster() {
  const zu = () => setStand(null);
  const uebernehmen = async (q: Quelle, v: Vorschau) => {
    setStand({ ...q, lage: { art: 'uebernimmt' } });
    try { await ruf('/api/uebernehmen', { token: v.token }); zu(); hinweis(q.fertig); q.danach?.(); }
    catch (e) { setStand({ ...q, lage: { art: 'fehler', text: (e as Error).message } }); }
  };
  return (<>
    <Show when={fragen()}>{(f) => <AssistentFenster projekt={f().projekt} version={f().version} />}</Show>
    <Show when={ifcWahl()} keyed>{(g) => <IfcWahlFenster g={g} />}</Show>
    <Show when={stand()}>{(s) => (
      <Dialog titel={s().titel} breit onAbbrechen={s().lage.art === 'liest' || s().lage.art === 'uebernimmt' ? undefined : zu}
        knoepfe={(() => { const x = s(); const l = x.lage; return l.art === 'vorschau'
          ? <><button class="knopf" onClick={zu}>Abbrechen</button><Show when={x.zurueck}><button class="knopf" onClick={() => { zu(); x.zurueck!(); }}>Zurück zu den Angaben</button></Show><button class="knopf haupt" disabled={!l.v.befehle && !l.v.eintraege} onClick={() => uebernehmen(x, l.v)}>Übernehmen</button></>
          : <><Show when={l.art === 'fehler' && x.zurueck}><button class="knopf" onClick={() => { zu(); x.zurueck!(); }}>Zurück zu den Angaben</button></Show><button class="knopf" disabled={l.art !== 'fehler'} onClick={zu}>Schließen</button></>; })()}>
        {(() => { const x = s(); const l = x.lage;
          if (l.art === 'liest') return <p class="still-text">{x.wartetext}</p>;
          if (l.art === 'uebernimmt') return <p class="still-text">Die Änderungen werden übernommen …</p>;
          if (l.art === 'fehler') return <p class="feld-fehler" role="alert">{l.text}</p>;
          return (<>
            <p class="still-text">Das würde sich ändern. Noch ist nichts übernommen.</p>
            <table ref={spaltenZiehbar('uebernahme.vorschau')} class="matrix vorschau-tabelle">
              <thead><tr><th>Bereich</th><th>neu</th><th>geändert</th><th>entfällt</th><th>unverändert</th></tr></thead>
              <tbody><For each={Object.entries(l.v.je)}>{([o, z]) => <tr><th scope="row">{modell(o)?.titelMehrzahl ?? o}</th><td>{z.neu}</td><td>{z.geaendert}</td><td>{z.entfernt}</td><td>{z.unveraendert}</td></tr>}</For></tbody>
            </table>
            <ul class="vorschau-hinweise"><For each={l.v.hinweise}>{(h) => <li>{h}</li>}</For></ul>
          </>);
        })()}
      </Dialog>
    )}</Show>
  </>);
}
