// Bautagebuch wie gewohnt: links Kalender (oder Liste) und die Abschnitte des Berichts, in der Mitte der Bericht als
// Seite – Kopf mit Datum, Wetter und Kontrollen, darunter je Abschnitt eine Karte –, rechts das Detail des angeklickten
// Eintrags. Die Abschnitte sind dieselben Bausteine wie in „Schritt für Schritt“ (Unterliste, Bilder, Feld).
import { WikiHinweis } from './wiki';
import { Prozent } from './baukasten/prozent';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Seitenliste } from './baukasten/seitenliste';
import { appOeffnen, springeZu } from './sprung';
import { For, Show, createEffect, createMemo, createResource, createRoot, createSignal, on, onCleanup, untrack, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Feld, Wert } from '../kern/modell';
import { ausfuehren, ausfuehrenMehrere, rueckgaengig, sicht, lebende, beimServer } from './unterbau/abgleich';
import { RUEGE_AB, erwartet, laufendAm, taetigkeitVorschlag, type Laufend } from '../module/bautagebuch/soll';
import { MIT_ERLEDIGT, neuerBericht } from '../module/bautagebuch/beipackzettel';
import { planDerVersion, planVersionen } from './plandaten';
import { ausdrucke, darf, holeDatei, ich, modell, neueKennung, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import type { Mitte } from './baukasten/anpassung';
import { Bilder, FotoGross, fotoLage, fotosHochladen } from './baukasten/bilder';
import { fotosAbgleichen } from './fotoabgleich';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { Detailkarte, feldAendern, alsFensterOeffnen, loesche } from './baukasten/detailkarte';
import { FeldEingabe, anzeige, verweisNeu, verweisWahl } from './baukasten/feld';
import { Schrittweise } from './baukasten/schrittweise';
import { Unterliste } from './baukasten/unterliste';
import { Zaehler } from './baukasten/zaehler';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Verlauf } from './baukasten/verlauf';
import { Diktieren } from './diktat';
import { druckOeffnen, perMailSenden } from './druck';
import { setAblageZiel } from './dokumentablage';
import { Zeichen, type Zeichenname } from './baukasten/zeichen';
import { Dialog } from './baukasten/dialog';
import { handy } from './unterbau/geraet';
import { bauherrVon, projektId, setProjektId } from './projekt';
import { heuteIso as heute } from '../kern/datum';
import { merkenText as merke, holenText as hole } from './unterbau/speicher';

/** Berichte nach Datum und Nummer – aufsteigend (Ausdruck mehrerer) oder neueste zuerst (Liste, Wahl, Aufschlagen). */
const folge = (a: Zeile, b: Zeile) => String(a.werte.datum ?? '').localeCompare(String(b.werte.datum ?? '')) || Number(a.werte.nummer ?? 0) - Number(b.werte.nummer ?? 0);
const neuesteZuerst = (l: Zeile[]) => [...l].sort((a, b) => folge(b, a));
const datumText = (d: unknown) => (d ? new Date(`${String(d)}T12:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

// Was rechts steht: ein Eintrag des Berichts, der Bericht selbst zum Bearbeiten – oder nichts
const [eintrag, setEintrag] = createSignal<string | null>(null);
const [bearbeiten, setBearbeiten] = createSignal(false);
const [bearbeitenBei, setBearbeitenBei] = createSignal<string>();   // Gruppe, die direkt im Bericht offen ist (Stift am Kopf: Bericht, am Wetter: Wetter)
const [foto, setFoto] = createSignal<string | null>(null);   // rechts groß gezeigtes Foto des Berichts
// Im Kalender mit Umschalt+Klick markierter Zeitraum (wie bisher) – „Mehrere Berichte drucken“ nimmt ihn
const [markiert, setMarkiert] = createSignal<{ von: string; bis: string } | null>(null);

/** Die Abschnitte eines Berichts – Reihenfolge wie im alten Bautagebuch. */
/** Projekt nach Standort (wie bisher): das nächste aktive Projekt – näher als 600 m wird es gewählt, sonst nur genannt. */
const NAH_M = 600;
const entfernung = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
async function projektNachStandort(): Promise<void> {
  if (!navigator.geolocation) { hinweis('Dieses Gerät gibt keinen Standort heraus.', { art: 'fehler' }); return; }
  const pos = await new Promise<GeolocationPosition | null>((ok) => navigator.geolocation.getCurrentPosition(ok, () => ok(null), { enableHighAccuracy: true, timeout: 15000 }));
  if (!pos) { hinweis('Standort nicht verfügbar – in den Einstellungen des Geräts erlauben.', { art: 'fehler' }); return; }
  let r: { projekt: { id: string; name: string; meter: number } | null };
  try { r = await ruf('/api/projekt/naechstes', { lat: pos.coords.latitude, lon: pos.coords.longitude }); } catch (e) { fehlerMelden(e); return; }
  const n = r.projekt;
  if (!n) { hinweis('Kein aktives Projekt mit Anschrift der Baustelle gefunden.'); return; }
  if (n.meter > NAH_M) { hinweis(`Kein Projekt in der Nähe. Am nächsten: ${n.name} (${entfernung(n.meter)}).`); return; }
  if (n.id === projektId()) { hinweis(`Du bist bei „${n.name}“ (${entfernung(n.meter)}).`); return; }
  setProjektId(n.id); hinweis(`Projekt nach Standort gewählt: ${n.name} (${entfernung(n.meter)})`);
}

const ABSCHNITTE: { id: string; titel: string; zeichen: Zeichenname; art?: string }[] = [
  { id: 'anwesend', titel: 'Anwesende', zeichen: 'personen', art: 'anwesend' },
  { id: 'notiz', titel: 'Notizen', zeichen: 'notiz', art: 'notiz' },
  { id: 'fotos', titel: 'Bilder', zeichen: 'foto' },
  { id: 'mangel', titel: 'Mängel', zeichen: 'mangel', art: 'mangel' },
  { id: 'aufgabe', titel: 'Zu erledigen', zeichen: 'aufgabe', art: 'aufgabe' },
  { id: 'weisung', titel: 'Weisungen', zeichen: 'weisung', art: 'weisung' },
];
const offen = (bericht: string, a: (typeof ABSCHNITTE)[number]) =>
  MIT_ERLEDIGT.includes(a.art ?? '') ? lebende('bericht_eintrag').filter((e) => e.werte.bericht === bericht && e.werte.art === a.art && e.werte.erledigt !== true).length : 0;
// Am Handy (wie im bisherigen Bautagebuch): die Abschnitte als Kacheln; ein angetippter Abschnitt steht allein, „‹ Bericht“ führt zurück
const [fokus, setFokus] = createSignal<string | null>(null);
/** Handgriff von der Startseite (Handy, 15.12.2026): „Bautagebuch heute“ bzw. „Foto“ (schon aufgenommen) – die Berichtsseite holt ihn einmal ab */
export const [btAbsicht, setBtAbsicht] = createSignal<{ art: 'heute' } | { art: 'foto'; dateien: File[] } | null>(null);
const [hinzu, setHinzu] = createSignal(false);   // Blatt „Hinzufügen“ – das ＋ unten in der Leiste
const anzahl = (bericht: string, a: (typeof ABSCHNITTE)[number]) =>
  a.art ? lebende('bericht_eintrag').filter((e) => e.werte.bericht === bericht && e.werte.art === a.art).length : lebende('foto').filter((f) => f.werte.bericht === bericht).length;
// Das „+“ jedes Abschnitts – auch aus dem Menüband erreichbar (Eintrag, Foto, Mangel)
const neuIn = new Map<string, () => void>();
const zumAbschnitt = (id: string) => document.getElementById(`abschnitt-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** Wie weit der Bericht ist (wie bisher der Ring „n/m Abschnitte ausgefüllt“): Kopf, Wetter, Anwesende und Bilder brauchen etwas;
 *  Notizen, Mängel, Aufgaben und Weisungen dürfen leer bleiben. */
function Ausgefuellt(p: { bericht: Zeile }) {
  const teile = () => { const w = p.bericht.werte, n = (id: string) => anzahl(p.bericht.id, ABSCHNITTE.find((a) => a.id === id)!) > 0;
    return [true, w.temperatur != null || !!w.wetter, n('anwesend'), true, n('fotos'), true, true, true]; };
  const fertig = () => teile().filter(Boolean).length, alle = () => teile().length, pr = () => Math.round((fertig() / alle()) * 100);
  return <div class="bt-ring-zeile"><span class="bt-ring" style={{ background: `conic-gradient(var(--akzent) 0 ${pr()}%, var(--still-hell) 0)` }}><b>{fertig()}/{alle()}</b></span>
    <span class="klein-text">{pr() >= 100 ? 'alle Abschnitte ausgefüllt' : 'Abschnitte ausgefüllt'}</span></div>;
}

// ---------- links: Kalender oder Liste, darunter die Abschnitte ----------
export function BerichtLinks(p: Mitte) {
  const [form, setForm] = createSignal(hole('bp.bautagebuch.links', 'kalender'));
  const gewaehlt = () => (p.gewaehlt() ? sicht.tagesbericht?.[p.gewaehlt()!] : undefined);
  const [monat, setMonat] = createSignal((String(gewaehlt()?.werte.datum ?? '') || heute()).slice(0, 7));
  createEffect(on(() => gewaehlt()?.werte.datum, (d) => { if (d) setMonat(String(d).slice(0, 7)); }));
  const proTag = createMemo(() => {
    const m = new Map<string, Zeile[]>();
    for (const z of p.alle()) { const d = String(z.werte.datum ?? ''); if (d) (m.get(d) ?? m.set(d, []).get(d)!).push(z); }
    return m;
  });
  const tage = createMemo(() => {
    const [j, mo] = monat().split('-').map(Number) as [number, number];
    const erster = new Date(j, mo - 1, 1), versatz = (erster.getDay() + 6) % 7, n = new Date(j, mo, 0).getDate();
    return [...Array(versatz).fill(null), ...Array.from({ length: n }, (_, i) => `${monat()}-${String(i + 1).padStart(2, '0')}`)] as (string | null)[];
  });
  const blaettern = (s: number) => { const [j, mo] = monat().split('-').map(Number) as [number, number]; const d = new Date(j, mo - 1 + s, 1); setMonat(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const titelMonat = () => new Date(`${monat()}-15T12:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  const waehle = (id: string) => { setEintrag(null); setBearbeiten(false); p.onWahl(id); };
  const liste = () => neuesteZuerst(p.zeilen());
  return (
    <div class="bt-links">
      <div class="auswahl segment bt-form" role="radiogroup" aria-label="Berichte zeigen als">
        <For each={[['kalender', 'Kalender'], ['liste', 'Liste']] as const}>{([k, t]) =>
          <button type="button" role="radio" aria-checked={form() === k} classList={{ aktiv: form() === k }} onClick={(e) => { e.stopPropagation(); setForm(k); merke('bp.bautagebuch.links', k); }}>{t}</button>}</For>
      </div>
      <Show when={form() === 'kalender'} fallback={
        <ul class="bt-berichte"><For each={liste()} fallback={<li class="still-text">Keine Berichte.</li>}>{(z) => (
          <li><button classList={{ an: z.id === p.gewaehlt() }} onClick={() => waehle(z.id)}>
            <strong>Nr. {String(z.werte.nummer ?? '')}</strong> <span>{datumText(z.werte.datum)}</span>
          </button></li>)}</For></ul>}>
        <div class="bt-kalender" onClick={(e) => e.stopPropagation()}>
          <div class="bt-monat"><button class="knopf klein still" aria-label="Voriger Monat" onClick={() => blaettern(-1)}>‹</button><strong>{titelMonat()}</strong><button class="knopf klein still" aria-label="Nächster Monat" onClick={() => blaettern(1)}>›</button></div>
          <div class="bt-tage" role="grid" aria-label={titelMonat()}>
            <For each={['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']}>{(t) => <span class="bt-wt">{t}</span>}</For>
            <For each={tage()}>{(d) => d ? (() => { const b = () => proTag().get(d) ?? []; return (
              <button class="bt-tag" classList={{ bericht: b().length > 0, an: !!gewaehlt() && gewaehlt()!.werte.datum === d, heute: d === heute(), markiert: !!markiert() && d >= markiert()!.von && d <= markiert()!.bis }}
                disabled={!b().length} aria-label={`${datumText(d)}${b().length ? `: ${b().length} Bericht${b().length > 1 ? 'e' : ''}` : ''}`}
                title={b().length ? 'Umschalt+Klick: Zeitraum bis hier markieren (zum Drucken)' : undefined}
                onClick={(e) => { const z = b(); if (!z.length) return;
                  if (e.shiftKey && gewaehlt()?.werte.datum) { const a = String(gewaehlt()!.werte.datum); setMarkiert(a < d ? { von: a, bis: d } : { von: d, bis: a }); return; }
                  setMarkiert(null); waehle(z[z.length - 1]!.id); }}>{Number(d.slice(8))}</button>); })() : <span />}</For>
          </div>
        </div>
      </Show>
      <Show when={markiert()}>{(mk) => <p class="bt-markiert klein-text">Markiert: {datumText(mk().von)} – {datumText(mk().bis)} · {((n) => (n === 1 ? '1 Bericht' : `${n} Berichte`))(p.alle().filter((z) => String(z.werte.datum) >= mk().von && String(z.werte.datum) <= mk().bis).length)}
        <button type="button" class="knopf klein" disabled={!ausdrucke('tagesbericht').length} onClick={() => { const ids = p.alle().filter((z) => String(z.werte.datum) >= mk().von && String(z.werte.datum) <= mk().bis)
          .sort(folge).map((z) => z.id); if (ids.length) druckOeffnen(ausdrucke('tagesbericht')[0]!.id, ids[0]!, ids); }}>Drucken …</button> <button type="button" class="knopf klein still" aria-label="Markierung aufheben" onClick={() => setMarkiert(null)}>×</button></p>}</Show>
      <Show when={gewaehlt()}>{(g) => <Ausgefuellt bericht={g()} />}</Show>
      <Show when={gewaehlt()}>{(g) => (
        <Seitenliste name="Abschnitte des Berichts" aktiv="" abschnitte={[{ titel: `Tagesbericht Nr. ${String(g().werte.nummer ?? '')} · ${datumText(g().werte.datum)}`,
          eintraege: [{ id: 'kopf', titel: 'Tagesbericht', zeichen: 'bericht' }, ...ABSCHNITTE.map((a) => ({ id: a.id, titel: a.titel, zeichen: a.zeichen, anzahl: anzahl(g().id, a) }))] },
          // wie im bisherigen Bautagebuch: darunter das Projekt – alle Berichte als Liste, die Projektdaten, die Kontakte (Adressen mit den Beteiligten des Projekts)
          { titel: 'Projekt', eintraege: [{ id: 'p:alle', titel: 'Alle Berichte', zeichen: 'liste', anzahl: p.zeilen().length },
            ...(g().werte.projekt ? [{ id: 'p:daten', titel: 'Projektdaten', zeichen: 'projekte' }, { id: 'p:kontakte', titel: 'Kontakte', zeichen: 'adressen' }] : [])] }]}
          onWahl={(id) => { if (id === 'p:alle') { setForm('liste'); merke('bp.bautagebuch.links', 'liste'); } else if (id === 'p:daten') springeZu('projekt', String(g().werte.projekt)); else if (id === 'p:kontakte') appOeffnen('bautagebuch', 'kontakte'); else zumAbschnitt(id); }} />
      )}</Show>
    </div>
  );
}

// ---------- Mitte: der Bericht als Seite ----------
/** Firmen zur Auswahl: zuerst die Beteiligten des Projekts, dann alle übrigen Kontakte. */
/** Firmen zur Wahl wie im Feld „Firma“ der Einträge (Stellschrauben imProjekt, neuAnlegen) – mit dem Gewerk dahinter wie bisher. */
const firmaFeld = () => modell('bericht_eintrag').felder.find((f) => f.name === 'firma')!;
const mitGewerk = (l: { wert: string; titel: string }[]) => l.map((o) => ({ ...o, titel: [o.titel, sicht.kontakt?.[o.wert]?.werte.gewerk].filter(Boolean).join(' – ') }));
const firmenFuer = (projekt: unknown) => () => { const w = verweisWahl(firmaFeld(), { projekt: projekt as Wert }, 'bericht_eintrag');
  return { optionen: mitGewerk(w.optionen), weitere: w.weitere && { ...w.weitere, optionen: mitGewerk(w.weitere.optionen) } }; };

/** Anwesende wie im bisherigen Bautagebuch: je Firma Kürzel, Name (öffnet den Kontakt), Personen mit − / +, ✕ – darunter die
 *  Art der Tätigkeit. Unten „＋ Firma hinzufügen“ mit den Beteiligten des Projekts zuerst. */
const kuerzel = (name: string) => name.replace(/\b(GmbH|AG|KG|UG|mbH|Co|e\.?\s?K|Fa\.?|Firma|und|u\.)\b/gi, ' ').split(/[\s\-&+.,]+/).filter((w) => /^[A-Za-zÄÖÜäöü]/.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
/** Der gültige Bauzeitenplan des Projekts (der zählt auf der Baustelle) – oder keiner. */
function planZumBericht(b: Zeile) {
  if (!darf('vorgang', 'lesen')) return null;
  const v = planVersionen(String(b.werte.projekt ?? ''));
  const g = v.find((x) => x.werte.gueltig) ?? v[0];
  return g ? planDerVersion(g.id) : null;
}
const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const atText = (n: number) => `${String(n).replace('.', ',')} AT`;

/** Fortschritt einer Firma: ihre laufenden Leistungen mit Balken, „laut Plan“ und Prozent zum Anklicken – geht direkt in den Bauzeitenplan. */
function Fortschritt(p: { leistungen: Laufend[] }) {
  const schreiben = () => darf('vorgang', 'schreiben');
  const setzen = (l: Laufend, w: number) => { const z = sicht.vorgang?.[l.id]; if (z) feldAendern(modell('vorgang'), z, modell('vorgang').felder.find((f) => f.name === 'fortschritt')!, w); };
  return (
    <For each={p.leistungen}>{(l) => (
      <div class="fs-zeile">
        <div class="fs-name"><b>{l.name}</b>
          <span class="fs-balken" title={`gemeldet ${l.ist} %`}><i style={{ width: `${l.ist}%` }} classList={{ hinten: l.verzug >= RUEGE_AB, knapp: l.verzug >= 1 && l.verzug < RUEGE_AB }} /><em style={{ left: `${l.soll}%` }} title={`laut Plan ${l.soll} %`} /></span>
          <small>laut Plan {l.soll} % · Ende {kurzDatum(l.ende)}{l.verzug >= RUEGE_AB ? <span class="fs-verzug"> · ≈ {atText(l.verzug)} im Verzug – Terminrüge möglich</span> : l.verzug >= 1 ? ` · ≈ ${atText(l.verzug)} hinterher` : ''}</small>
        </div>
        <Prozent wert={l.ist} onWert={(w) => setzen(l, w)} titel={`Fortschritt ${l.name}`} gesperrt={!schreiben()} markiert={Math.round(l.soll / 25) * 25} hinweis="etwa laut Plan" />
      </div>
    )}</For>
  );
}

/** Anwesende laut Bauzeitenplan: erwartete Firmen als vorausgefüllte Zeilen – erst ✓ trägt sie ein. Leistungen ohne Firma je Gewerk:
 *  Firma hier eintragen, dann steht sie auch im Bauzeitenplan. */
function Vorschlaege(p: { bericht: Zeile; neu: (werte: Record<string, Wert>, titel: string) => void }) {
  const plan = () => planZumBericht(p.bericht);
  const tag = () => String(p.bericht.werte.datum ?? '');
  const aus = () => new Set(String(p.bericht.werte.soll_aus ?? '').split('\n').filter(Boolean));
  const ausblenden = (k: string) => feldAendern(modell('tagesbericht'), p.bericht, modell('tagesbericht').felder.find((f) => f.name === 'soll_aus')!, [...aus(), k].join('\n'));
  const da = () => erwartet(plan()!, tag(), new Set(lebende('bericht_eintrag').filter((e) => e.werte.bericht === p.bericht.id && e.werte.art === 'anwesend' && e.werte.firma).map((e) => String(e.werte.firma))), aus());
  const name = (k: string) => String(sicht.kontakt?.[k]?.werte.name ?? 'Firma');
  return (
    <Show when={plan() && tag() && darf('bericht_eintrag', 'schreiben') && (da().firmen.length || da().ohne.length)}>
      <div class="soll">
        <Show when={da().firmen.length}><div class="soll-h">Laut Bauzeitenplan vorausgefüllt – bestätigen, „nicht da“ oder löschen</div></Show>
        <For each={da().firmen}>{(v) => {
          const [text, setText] = createSignal(v.leistungen.join(', '));
          const [anzahl, setAnzahl] = createSignal<number | null>(1);
          return (
            <div class="soll-zeile">
              <div class="aw-kopf"><span class="aw-kuerzel" aria-hidden="true">{kuerzel(name(v.firma))}</span><span class="aw-name"><b>{name(v.firma)}</b> <small class="still-text">laut Bauzeitenplan</small></span>
                <Zaehler titel="Personen" wert={anzahl()} onWert={(w) => setAnzahl(w == null ? null : Number(w))} /></div>
              <textarea class="aw-taetigkeit" rows={1} aria-label={`Art der Tätigkeit ${name(v.firma)}`} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
              <div class="soll-knoepfe">
                <button type="button" class="knopf klein haupt" title="Bestätigen – als anwesend eintragen" onClick={() => p.neu({ firma: v.firma, personen: anzahl() ?? 1, text: text() }, 'Anwesend laut Bauzeitenplan')}>✓ Bestätigen</button>
                <button type="button" class="knopf klein" title="Nicht da – auf Wunsch mit Begründung (zählt für die Terminrüge)" onClick={() => p.neu({ firma: v.firma, personen: 0, text: '', nicht_da: true }, 'Nicht da')}>✗ nicht da</button>
                <button type="button" class="knopf klein still" aria-label={`Vorschlag ${name(v.firma)} löschen`} title="Vorschlag löschen – nicht nötig, ohne Folgen" onClick={() => ausblenden(v.firma)}>🗑</button>
              </div>
            </div>
          );
        }}</For>
        <Show when={da().ohne.length}>
          <div class="soll-h">Laut Bauzeitenplan heute außerdem – dort ist keine Firma eingetragen. Firma hier eintragen, dann steht sie auch im Bauzeitenplan:</div>
          <For each={da().ohne}>{(o) => {
            const firmaFuerGewerk = (k: string) => ausfuehrenMehrere([...o.ids.map((id) => ({ objekt: 'vorgang', art: 'aendern' as const, objektId: id, werte: { firma: k } })),
              { objekt: 'bericht_eintrag', art: 'anlegen' as const, objektId: neueKennung(), werte: neuWerte(p.bericht, { firma: k, personen: 1, text: o.leistungen.join(', ') }) }], 'Firma übernehmen – auch in den Bauzeitenplan');
            return (
            <div class="soll-zeile ohne">
              <div class="aw-name"><b>{o.gewerk}</b> <small class="still-text">{o.leistungen.join(', ')}</small></div>
              <div class="soll-knoepfe">
                <Show when={darf('vorgang', 'schreiben')}>
                  <Auswahlliste titel={`Firma für ${o.gewerk}`} mindestens={200} platzhalter="Firma eintragen …" wert={null} optionen={firmenFuer(p.bericht.werte.projekt)().optionen} weitere={firmenFuer(p.bericht.werte.projekt)().weitere} neu={verweisNeu(firmaFeld(), (k) => firmaFuerGewerk(k))}
                    onWert={(k) => { if (k) firmaFuerGewerk(k); }} />
                </Show>
                <button type="button" class="knopf klein still" title="Heute nicht – Hinweis ausblenden" aria-label={`${o.gewerk} heute nicht`} onClick={() => ausblenden(`g:${o.gewerk}`)}>–</button>
              </div>
            </div>
          ); }}</For>
        </Show>
      </div>
    </Show>
  );
}
/** Werte eines neuen Anwesenden am Ende der Liste. */
function neuWerte(b: Zeile, w: Record<string, Wert>): Record<string, Wert> {
  const reihe = Math.max(0, ...lebende('bericht_eintrag').filter((e) => e.werte.bericht === b.id && e.werte.art === 'anwesend').map((z) => Number(z.werte.reihe ?? 0))) + 1;
  return { projekt: b.werte.projekt ?? null, bericht: b.id, art: 'anwesend', reihe, ...w };
}

function Anwesende(p: { bericht: Zeile }) {
  const m = () => modell('bericht_eintrag');
  const feld = (n: string) => m().felder.find((f) => f.name === n)!;
  const schreiben = () => darf('bericht_eintrag', 'schreiben');
  const zeilen = () => lebende('bericht_eintrag').filter((e) => e.werte.bericht === p.bericht.id && e.werte.art === 'anwesend')
    .sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0));
  const name = (z: Zeile) => { const k = z.werte.firma ? sicht.kontakt?.[String(z.werte.firma)] : undefined; return k ? String(k.werte.name ?? '') : String(z.werte.text ?? ''); };
  const neu = (w: Record<string, Wert>, titel: string) => ausfuehren({ objekt: 'bericht_eintrag', art: 'anlegen', objektId: neueKennung(), werte: neuWerte(p.bericht, w) }, titel);
  /** Von Hand eingetragene Firma (wie bisher): Tätigkeit laut Bauzeitenplan, sonst nach Gewerk, und eine Person vorgeschlagen. */
  const vonHand = (k: string) => { const w = sicht.kontakt?.[k]?.werte;
    neu({ firma: k, personen: 1, text: taetigkeitVorschlag(planZumBericht(p.bericht), String(p.bericht.werte.datum ?? ''), k, String(w?.gewerk ?? ''), String(w?.name ?? '')) }, 'Firma eintragen'); };
  // laufende Leistungen je Firma (Fortschritt) – Leistungen ohne Firma gehören nicht zu den Anwesenden
  const laufend = createMemo(() => { const pl = planZumBericht(p.bericht), t = String(p.bericht.werte.datum ?? ''); return pl && t ? laufendAm(pl, t) : []; });
  return (
    <div class="anwesende">
      <WikiHinweis worte={() => laufend().flatMap((l) => [l.name, l.gewerk])} />
      <For each={zeilen()}>{(z) => (
        <div class="aw-zeile" classList={{ 'nicht-da': z.werte.nicht_da === true }}>
          <div class="aw-kopf">
            <span class="aw-kuerzel" aria-hidden="true">{kuerzel(name(z))}</span>
            <Show when={z.werte.firma} fallback={<span class="aw-name">{name(z) || 'ohne Firma'}</span>}>
              <button type="button" class="aw-name verweis-knopf" title="Kontakt öffnen" onClick={() => alsFensterOeffnen(modell('kontakt'), String(z.werte.firma))}>{name(z)}</button>
            </Show>
            <Show when={z.werte.nicht_da === true} fallback={<Zaehler titel="Personen" wert={z.werte.personen ?? null} gesperrt={!schreiben()} onWert={(w) => feldAendern(m(), z, feld('personen'), w)} />}>
              <small class="aw-nicht-da">nicht da</small>
            </Show>
            <EintragFotos eintrag={z} />
            <Show when={darf('bericht_eintrag', 'loeschen')}><button type="button" class="knopf klein still" aria-label={`${name(z)} entfernen`} title={z.werte.nicht_da === true ? 'Rückgängig – wieder als Vorschlag' : 'Entfernen'} onClick={() => loesche(m(), z)}>✕</button></Show>
          </div>
          <textarea class="aw-taetigkeit" rows={1} placeholder={z.werte.nicht_da === true ? 'Begründung (auf Wunsch), z. B. kommt nächste Woche' : 'Art der Tätigkeit'} aria-label={`${z.werte.nicht_da === true ? 'Begründung' : 'Art der Tätigkeit'} ${name(z)}`} value={String(z.werte.text ?? '')} readOnly={!schreiben()}
            onChange={(e) => feldAendern(m(), z, feld('text'), e.currentTarget.value)} />
          <Show when={z.werte.firma && laufend().some((l) => l.firma === z.werte.firma)}><Fortschritt leistungen={laufend().filter((l) => l.firma === z.werte.firma)} /></Show>
        </div>
      )}</For>
      <Vorschlaege bericht={p.bericht} neu={neu} />
      <Show when={schreiben()}>
        <Auswahlliste titel="Firma hinzufügen" platzhalter="＋ Firma hinzufügen …" wert={null} optionen={firmenFuer(p.bericht.werte.projekt)().optionen} weitere={firmenFuer(p.bericht.werte.projekt)().weitere} neu={verweisNeu(firmaFeld(), (k) => vonHand(k))}
          onWert={(k) => { if (k) vonHand(k); }} />
      </Show>
    </div>
  );
}
/** Fotos an einen Eintrag hängen (Kamera in der Zeile oder hineingezogen). */
/** Fotos in einen Bericht (Wunsch 10.12.2026): passen Datum, Uhrzeit oder Ort der Fotos nicht, fragt erst das Fenster (fotoabgleich.tsx). */
const passenZumBericht = (berichtId: unknown, d: File[]) => { const b = sicht.tagesbericht?.[String(berichtId ?? '')]; return b ? fotosAbgleichen({ id: String(berichtId), geloescht: false, werte: b.werte }, d) : Promise.resolve(true); };
const fotosInBericht = async (b: Zeile, d: File[]) => { if (await passenZumBericht(b.id, d)) await fotosHochladen('/api/foto', { projekt: b.werte.projekt ?? null, bericht: b.id }, d); };
const fotosAnEintrag = async (z: Zeile, d: File[]) => {
  if (!d.length) { hinweis('Nur Fotos lassen sich an einen Eintrag hängen.'); return; }
  if (!darf('foto', 'schreiben')) { hinweis('Dazu fehlt dir das Recht.'); return; }
  if (!(await passenZumBericht(z.werte.bericht, d))) return;
  await fotosHochladen('/api/foto', { projekt: z.werte.projekt ?? null, bericht: z.werte.bericht ?? null, eintrag: z.id }, d);
};
/** Fotos gleich beim Anlegen eines Eintrags: erst wenn der Eintrag beim Server ist (sonst kennt er ihn noch nicht), dann hoch. */
const fotosZumNeuen = async (b: Zeile, id: string, d: File[]) => {
  await beimServer(id);
  await fotosAnEintrag({ id, geloescht: false, werte: { projekt: b.werte.projekt ?? null, bericht: b.id } }, d);
};
/** Foto zuordnen (wie bisher nach „Foto aufnehmen“ im ＋): nur unter „Bilder“ oder an einen Eintrag des Berichts. */
function FotoZuordnen(p: { bericht: Zeile; dateien: File[]; onZu: () => void }) {
  const titel = (art: string) => ABSCHNITTE.find((a) => a.art === art)?.titel ?? '';
  const eintraege = () => lebende('bericht_eintrag').filter((e) => e.werte.bericht === p.bericht.id && e.werte.art !== 'anwesend' && String(e.werte.text ?? '').trim())
    .sort((a, b) => ABSCHNITTE.findIndex((x) => x.art === a.werte.art) - ABSCHNITTE.findIndex((x) => x.art === b.werte.art) || Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0));
  const ablegen = (eintrag?: Zeile) => {
    const d = p.dateien, fest = { projekt: p.bericht.werte.projekt ?? null, bericht: p.bericht.id };   // vor dem Schließen lesen – danach gibt es das Fenster nicht mehr
    p.onZu();
    void (eintrag ? fotosAnEintrag(eintrag, d) : fotosInBericht({ id: fest.bericht, geloescht: false, werte: { projekt: fest.projekt } }, d)); };
  return (
    <Dialog titel="Foto zuordnen" onAbbrechen={p.onZu} knoepfe={<button class="knopf" onClick={p.onZu}>Abbrechen</button>}>
      <div class="bt-zuordnen">
        <button type="button" class="knopf" onClick={() => ablegen()}>Nur unter „Bilder“ ablegen</button>
        <For each={eintraege()}>{(e) => <button type="button" class="knopf bt-zuordnen-eintrag" onClick={() => ablegen(e)}><small>{titel(String(e.werte.art))}</small>{String(e.werte.text).split('\n')[0]!.slice(0, 60)}</button>}</For>
      </div>
    </Dialog>
  );
}
/** Fotos zu einem Eintrag (wie bisher): klein in der Zeile, groß unter „Bilder“; die Kamera nimmt eins dazu. */
function EintragFotos(p: { eintrag: Zeile }): JSX.Element {
  const fotos = createMemo(() => lebende('foto').filter((f) => f.werte.eintrag === p.eintrag.id));
  let wahl!: HTMLInputElement;
  const dazu = async () => { const d = [...(wahl.files ?? [])]; wahl.value = ''; await fotosAnEintrag(p.eintrag, d); };
  return (
    <span class="bt-eintragfotos" onClick={(e) => e.stopPropagation()}>
      <For each={fotos()}>{(f) => <button type="button" class="bt-mini" title={String(f.werte.beschriftung || f.werte.name || 'Foto')} onClick={() => { setEintrag(null); setFoto(f.id); }}><img src={`/api/foto/vorschau/${f.id}`} alt={String(f.werte.beschriftung || 'Foto')} loading="lazy" /></button>}</For>
      <Show when={darf('foto', 'schreiben')}>
        <button type="button" class="knopf klein still" title="Foto zu diesem Eintrag" aria-label="Foto zu diesem Eintrag" disabled={!!fotoLage()} onClick={() => wahl.click()}><Zeichen name="foto" groesse={16} /></button>
        <input ref={wahl} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={() => void dazu()} />
      </Show>
    </span>
  );
}
/** Summe der Personen der Anwesenden – steht im Kopf des Abschnitts. */
const personen = (bericht: string) => lebende('bericht_eintrag').filter((e) => e.werte.bericht === bericht && e.werte.art === 'anwesend').reduce((s, e) => s + (Number(e.werte.personen) || 0), 0);

/** Die Listen eines Berichts – dieselben in der Seite und im Ablauf „Schritt für Schritt“. */
function listen(bericht: Zeile, seite: boolean): Record<string, () => JSX.Element> {
  const fest = (art: string) => ({ projekt: bericht.werte.projekt ?? null, bericht: bericht.id, art });
  // am Handy wie bisher: unter der Liste nur „＋ … hinzufügen“, das Feld öffnet sich erst darauf (Entscheidung 10.12.2026)
  const wahl = { ...(seite ? { ohneTitel: true, neuAufTippen: handy(), onWahl: (id: string) => { setBearbeiten(false); setFoto(null); setEintrag(id); } } : {}), zusatz: (z: Zeile) => <EintragFotos eintrag={z} />,
    onDateien: (z: Zeile, d: File[]) => void fotosAnEintrag(z, d.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name))),
    ...(darf('foto', 'schreiben') ? { neuFotos: (id: string, d: File[]) => void fotosZumNeuen(bericht, id, d) } : {}) };
  return {
    anwesend: () => <Anwesende bericht={bericht} />,
    notiz: () => <Unterliste titel="Notizen" objekt="bericht_eintrag" fest={fest('notiz')} haupt="text" neben={['frist', 'frist_uhrzeit']} platzhalter="Notiz eingeben" {...wahl} gewaehlt={seite ? eintrag() : undefined} />,
    fotos: () => <Show when={darf('foto', 'lesen')}><Bilder titel="Bilder" ohneTitel={seite} objekt="foto" fest={{ projekt: bericht.werte.projekt ?? null, bericht: bericht.id }} beschriftung="beschriftung" hochladen="/api/foto" vorher={(d) => passenZumBericht(bericht.id, d)}
      {...(seite ? { gewaehlt: foto(), onWahl: (id: string) => { setEintrag(null); setBearbeiten(false); setFoto(id); } } : {})} /></Show>,
    mangel: () => <Unterliste titel="Mängel" objekt="bericht_eintrag" fest={fest('mangel')} haupt="text" haken="erledigt" neben={['firma', 'frist', 'frist_uhrzeit']} platzhalter="Mangel eingeben" {...wahl} gewaehlt={seite ? eintrag() : undefined} />,
    aufgabe: () => <Unterliste titel="Zu erledigen" objekt="bericht_eintrag" fest={fest('aufgabe')} haupt="text" haken="erledigt" neben={['frist', 'frist_uhrzeit']} platzhalter="Aufgabe eingeben" {...wahl} gewaehlt={seite ? eintrag() : undefined} />,
    weisung: () => <Unterliste titel="Weisungen" objekt="bericht_eintrag" fest={fest('weisung')} haupt="text" haken="erledigt" neben={['firma', 'frist', 'frist_uhrzeit']} platzhalter="Weisung eingeben" {...wahl} gewaehlt={seite ? eintrag() : undefined} />,
  };
}

/** Wetter für die Projektadresse zum Datum und zur Uhrzeit des Berichts eintragen (Herkunft „vom Wetterdienst“, Rückgängig wie überall). */
async function wetterEintragen(b: Zeile, still = false) {
  try {
    const { ort, ...w } = await ruf<{ ort: string; wetter: string; temperatur: number; luftfeuchte: number; wind: number; niederschlag: number }>('/api/wetter', { projekt: b.werte.projekt, datum: b.werte.datum, uhrzeit: b.werte.uhrzeit });
    ausfuehren({ objekt: 'tagesbericht', art: 'aendern', objektId: b.id, werte: w, herkunft: 'wetterdienst' }, 'Wetter eintragen');
    hinweis(`Wetter für ${ort} am ${datumText(b.werte.datum)} ${still ? 'automatisch ' : ''}eingetragen.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  } catch (e) { if (!still) fehlerMelden(e); }
}

export function WetterHolen(p: { bericht: Zeile }) {
  const [laeuft, setLaeuft] = createSignal(false);
  const holen = async () => { setLaeuft(true); try { await wetterEintragen(p.bericht); } finally { setLaeuft(false); } };
  return <Show when={darf('tagesbericht', 'schreiben')}><button class="knopf klein still" title="Wetter vom Standort der Baustelle holen" disabled={laeuft()} onClick={holen}>{laeuft() ? 'Wetter wird geholt …' : '📍 Standort'}</button></Show>;
}

/** Wie bisher: Ein Bericht ohne Wetter (z. B. nachträglich angelegt) bekommt das Wetter zu seinem Datum automatisch – einmal je Bericht und Sitzung;
 *  ändern sich Datum oder Uhrzeit und kam das Wetter vom Wetterdienst, wird es nachgezogen. Von Hand Eingetragenes bleibt. */
const wetterVersucht = new Set<string>();
const WETTERFELDER = ['wetter', 'temperatur', 'luftfeuchte', 'wind', 'niederschlag'];
function wetterAutomatisch(b: () => Zeile) {
  createEffect(on(() => [String(b().werte.datum ?? ''), String(b().werte.uhrzeit ?? '')] as const, ([datum], vorher) => {
    const z = b(), pw = sicht.projekt?.[String(z.werte.projekt ?? '')]?.werte;
    if (!darf('tagesbericht', 'schreiben') || !datum || datum > heute() || !(pw?.ort || pw?.plz)) return;
    if (vorher) { if (WETTERFELDER.some((k) => z.herkunft?.[k] === 'wetterdienst')) void wetterEintragen(z, true); return; }
    if (wetterVersucht.has(z.id) || WETTERFELDER.some((k) => z.werte[k] != null && z.werte[k] !== '')) return;
    wetterVersucht.add(z.id); void wetterEintragen(z, true);
  }));
}

/** Die Schritte von „Schritt für Schritt“ – auch für Verwaltung → Apps → Bautagebuch (welche ich auslasse). */
export const SCHRITT_TITEL = ['Wetter', ...ABSCHNITTE.map((x) => x.titel), 'Kontrollen'];
/** „Schritt für Schritt“ durch einen Bericht – am Handy auf der Baustelle. */
function Schritte(p: { bericht: Zeile; steuer?: (oeffnen: () => void, waehlen: () => void) => void }) {
  const m = modell('tagesbericht');
  const felder = (gruppe: string) => () => (
    <div class="schritt-felder">
      <For each={m.felder.filter((f) => f.gruppe === gruppe && !f.verborgen)}>{(f) =>
        <FeldEingabe feld={f} wert={sicht.tagesbericht?.[p.bericht.id]?.werte[f.name] ?? null} onWert={(w) => feldAendern(m, sicht.tagesbericht![p.bericht.id]!, f, w)} />}</For>
    </div>
  );
  const l = listen(p.bericht, false);
  const schritte = [
    { titel: 'Wetter', inhalt: () => <><WetterHolen bericht={p.bericht} />{felder('Wetter')()}</> },
    ...ABSCHNITTE.map((a) => ({ titel: a.titel, inhalt: l[a.id]! })),
    { titel: 'Kontrollen', inhalt: felder('Kontrollen') },
  ];
  // Schritte wählen (wie bisher je Benutzer:in, auf allen Geräten)
  const wahl = { aus: () => String(sicht.benutzer?.[ich().id]?.werte.schritte_aus ?? '').split(',').filter(Boolean),
    setzen: (aus: string[]) => void ruf('/api/konto/einstellung', { feld: 'schritte_aus', wert: aus.join(',') }).catch(fehlerMelden) };
  return <Schrittweise knopf="Schritt für Schritt" titel="Tagesbericht" schritte={schritte} steuer={p.steuer} wahl={wahl} />;
}

// Werkzeuge des Berichts (Diktieren, Schritt für Schritt) stehen wie im bisherigen Bauportal in der Menüleiste;
// ihre Fenster hängen hier am Bericht – geöffnet über die gemeldeten Funktionen.
interface Werkzeuge { diktat?: () => void; schritte?: () => void; schritteWaehlen?: () => void }
/** neu/loeschen: am Handy wie bisher ＋ und 🗑 oben in der Karte (am PC stehen sie in der Menüleiste). */
function Kopf(p: { bericht: Zeile; werkzeuge: Werkzeuge; neu?: () => void; loeschen?: () => void }) {
  const m = modell('tagesbericht');
  const w = () => p.bericht.werte;
  const feld = (n: string) => m.felder.find((f) => f.name === n)!;
  const bauleitung = () => String(w().bauleitung ?? '').split(',').filter(Boolean).map((id) => String(sicht.benutzer?.[id]?.werte.name ?? '')).filter(Boolean).join(', ');
  const zahl = (x: unknown, e: string) => (x == null || x === '' ? '' : `${Number(x).toLocaleString('de-DE')} ${e}`);
  const wetter = () => [zahl(w().temperatur, '°C'), anzeige(feld('wetter'), w().wetter as never), w().niederschlag == null ? '' : Number(w().niederschlag) ? zahl(w().niederschlag, 'mm') : 'trocken', zahl(w().wind, 'km/h'), zahl(w().luftfeuchte, '%')].filter((x) => x && x !== 'keine Angabe');
  const kontrollen = () => m.felder.filter((f) => f.gruppe === 'Kontrollen' && f.art === 'ja_nein');
  const schreiben = () => darf('tagesbericht', 'schreiben');
  const nichtHeute = () => !!w().datum && w().datum !== heute();
  const projekt = () => (w().projekt ? sicht.projekt?.[String(w().projekt)]?.werte : undefined);
  const baustelle = () => { const x = projekt(); return x ? [x.strasse, [x.plz, x.ort].filter(Boolean).join(' ')].filter(Boolean).map(String).join(', ') : ''; };
  return (
    <>
    {/* am Handy plakativer (Entscheidung 15.12.2026, Variante B): Kopf in einer Zeile – Nr. · heute, darunter Datum, Uhrzeit, Bauleitung; die Kontrollen als Chips */}
    <section class="bt-kopf bt-karte" classList={{ 'bt-kopf-kompakt': handy() }} id="abschnitt-kopf" aria-label="Tagesbericht">
      <div class="bt-kopf-zeile">
        <span class="bt-symbol"><Zeichen name="bericht" groesse={18} /></span>
        <div class="bt-kopf-titel">
          <Show when={handy()} fallback={<h2>Tagesbericht <span class="bt-nr">Nr. {String(w().nummer ?? '')}</span></h2>}>
            <h2>Nr. {String(w().nummer ?? '')} · <span classList={{ 'bt-nicht-heute': nichtHeute() }}>{nichtHeute() ? datumText(w().datum) : 'heute'}</span></h2>
            <small class="bt-kopf-unter">{[datumText(w().datum), w().uhrzeit ? `${String(w().uhrzeit)} Uhr` : '', bauleitung()].filter(Boolean).join(' · ')}</small>
          </Show>
        </div>
        {/* ein Stift für den ganzen Kopf (29.11.2026: vorher je einer für Kopfdaten und Wetter – derselbe Zweck) */}
        <Show when={p.neu}><button type="button" class="knopf still bt-kopf-knopf" aria-label="Neuer Bericht" title="Neuer Bericht (heute)" onClick={() => p.neu!()}><Zeichen name="neu" groesse={18} /></button></Show>
        <Show when={p.loeschen}><button type="button" class="knopf still bt-kopf-knopf" aria-label="Bericht löschen" title="Bericht löschen" onClick={() => p.loeschen!()}><Zeichen name="loeschen" groesse={18} /></button></Show>
        <Show when={schreiben()}><KopfStift gruppe="Kopf" name="Kopfdaten bearbeiten" titel="Kopfdaten bearbeiten: Nummer, Datum, Uhrzeit, Bauleitung, Wetter" /></Show>
      </div>
      {/* wie bisher: Datum, Bauleitung, Bauherrschaft und Baustelle unter dem Titel über die ganze Breite – am Handy wird die Titelzeile sonst zu eng */}
      <Show when={!handy()}>
      <p class="bt-info">
        <span classList={{ 'bt-nicht-heute': nichtHeute() }} title={nichtHeute() ? 'Älterer Bericht – Neues kommt in den Bericht von heute' : undefined}>
          <Zeichen name="kalender" groesse={15} />{datumText(w().datum)}{nichtHeute() ? ' · nicht von heute' : ''}{w().uhrzeit ? ` · ${String(w().uhrzeit)} Uhr` : ''}</span>
        <Show when={bauleitung()}><span title="Bauleitung vor Ort"><Zeichen name="person" groesse={15} />{bauleitung()}</span></Show>
        <Show when={bauherrVon(projekt(), sicht.kontakt)}>{(n) => <span title="Bauherrschaft"><Zeichen name="haus" groesse={15} />{n()}</span>}</Show>
        <Show when={baustelle()}><span class="bt-adresse" title="Baustelle"><Zeichen name="standort" groesse={15} />{baustelle()}</span></Show>
      </p>
      </Show>
      <Show when={bearbeiten() && bearbeitenBei() === 'Kopf'}><KopfFelder bericht={p.bericht} gruppen={['Bericht', 'Wetter']} /></Show>
      <div class="bt-kopf-zeile bt-wetter">
        <div class="bt-wetter-inhalt">
        <span><Zeichen name="wetter" groesse={16} /> {(handy() ? wetter().slice(0, 3) : wetter()).join(' · ') || 'kein Wetter eingetragen'}</span>   {/* am Handy kurz: Temperatur, Wetter, Niederschlag */}
        <WetterHolen bericht={p.bericht} />
        <span class="bt-schalter">
          <For each={kontrollen()}>{(f) => (
            <button type="button" role="switch" aria-checked={w()[f.name] === true} classList={{ an: w()[f.name] === true }} disabled={!schreiben()} title={f.titel}
              onClick={() => feldAendern(m, p.bericht, f, w()[f.name] !== true)}><i />{kurz(f)}</button>
          )}</For>
        </span>
        </div>
      </div>
      <Show when={darf('bericht_eintrag', 'schreiben')}><span class="bt-werkzeuge"><Diktieren bericht={p.bericht} steuer={(f) => (p.werkzeuge.diktat = f)} /><Schritte bericht={p.bericht} steuer={(f, w) => { p.werkzeuge.schritte = f; p.werkzeuge.schritteWaehlen = w; }} /></span></Show>
    </section>
    <div class="bt-stand">
      <Verlauf objekt="tagesbericht" id={p.bericht.id} unter={[{ objekt: 'bericht_eintrag', feld: 'bericht' }, { objekt: 'foto', feld: 'bericht' }]} zurueck={darf('tagesbericht', 'schreiben') ? { ohne: ['foto'], hinweis: 'Fotos bleiben' } : undefined}
        vorne={(l) => {
          // Stand des PDF wie im bisherigen Bautagebuch: nie exportiert · exportiert · seit dem Export geändert (eine Änderung nach dem Eintrag des PDF)
          const i = l?.findIndex((e) => e.objekt === 'tagesbericht' && !!e.werte && 'pdf' in e.werte) ?? -1;
          return <Show when={w().pdf} fallback={<span class="still-text">Noch nicht als PDF exportiert</span>}>
            <Show when={i > 0} fallback={<span class="gut-text" title={String(w().pdf)}>✓ Als PDF exportiert: {String(w().pdf)}</span>}>
              <span class="warn-text" title={`Letzter Export: ${String(w().pdf)}`}>Seit dem Export geändert – letzter Export: {String(w().pdf)}</span></Show></Show>;
        }} />
    </div>
    </>
  );
}
/** Stift wie bisher: öffnet die Felder direkt im Bericht; an derselben Stelle das grüne Häkchen zum Übernehmen (Enter übernimmt auch). */
function KopfStift(p: { gruppe: string; name: string; titel: string }) {
  const an = () => bearbeiten() && bearbeitenBei() === p.gruppe;
  return <button class="knopf bt-stift" classList={{ ok: an() }} aria-label={an() ? 'Übernehmen' : p.name} title={an() ? 'Übernehmen (Enter)' : p.titel}
    onClick={() => { if (an()) setBearbeiten(false); else { setBearbeitenBei(p.gruppe); setBearbeiten(true); } }}>{an() ? '✓' : <Zeichen name="bearbeiten" groesse={18} />}</button>;
}
/** Die Felder einer Gruppe des Tagesberichts direkt im Bericht – dieselbe Detailkarte, nur diese Gruppe. */
function KopfFelder(p: { bericht: Zeile; gruppen: string[] }) {
  return <div class="bt-kopf-felder" onKeyDown={(e) => { const t = e.target as HTMLElement; if ((e.key === 'Enter' && t.tagName === 'INPUT') || e.key === 'Escape') { e.preventDefault(); t.blur(); setBearbeiten(false); } }}>
    <Detailkarte modell={modell('tagesbericht')} zeile={p.bericht} ohneKopf ohneRahmen nurGruppen={p.gruppen} verborgen={['projekt']} /></div>;
}
const KURZ: Record<string, string> = { aufgeraeumt: 'aufgeräumt', masskontrolle: 'Maßkontrolle', fotodoku: 'Fotos', firmen_angesprochen: 'Firmen angesprochen' };
const kurz = (f: Feld) => KURZ[f.name] ?? f.titel;

/** einzeln: der Abschnitt allein auf eigener Seite (Handy, „← Bericht“) – wie bisher ohne Zuklappen und ohne ＋ im Kopf, Neues über „＋ … hinzufügen“ darunter */
function Abschnitt(p: { a: (typeof ABSCHNITTE)[number]; bericht: Zeile; inhalt: () => JSX.Element; einzeln?: boolean }) {
  const schluessel = `bp.bautagebuch.zu.${p.a.id}`;
  const [gemerktZu, setZu] = createSignal(hole(schluessel, '') === 'zu');
  const zu = () => !p.einzeln && gemerktZu();
  let karte!: HTMLElement;
  const neu = () => { setZu(false); merke(schluessel, ''); queueMicrotask(() => { karte.scrollIntoView({ behavior: 'smooth', block: 'start' }); // das Eingabefeld für Neues – der Reihe nach gesucht (ein Sammel-Selektor fände sonst zuerst ein Feld in einem vorhandenen Eintrag)
    const hinzu = karte.querySelector<HTMLElement>('.unterliste-hinzu'); if (hinzu) { hinzu.click(); return; }   // am Handy: das Feld erst aufmachen
    (['.unterliste-neu', '[aria-label^="Firma hinzufügen"]', '.bilder input[type=file]', '.bilder button'].map((x) => karte.querySelector<HTMLElement>(x)).find(Boolean))?.focus(); }); };
  neuIn.set(p.a.id, neu); onCleanup(() => { if (neuIn.get(p.a.id) === neu) neuIn.delete(p.a.id); });
  return (
    <section class={`bt-karte bt-${p.a.id}`} id={`abschnitt-${p.a.id}`} ref={karte} aria-label={p.a.titel}>
      <div class="bt-karte-kopf">
        <span class="bt-symbol"><Zeichen name={p.a.zeichen} groesse={18} /></span>
        <h3>{p.a.titel}</h3><span class="bt-anzahl">{anzahl(p.bericht.id, p.a)}</span>
        <Show when={p.a.id === 'anwesend' && personen(p.bericht.id)}><span class="still-text klein-text">{personen(p.bericht.id)} {personen(p.bericht.id) === 1 ? 'Person' : 'Personen'}</span></Show>
        <Show when={!p.einzeln}><button class="knopf still" aria-label={zu() ? `${p.a.titel} aufklappen` : `${p.a.titel} zuklappen`} aria-expanded={!zu()} onClick={() => { setZu(!zu()); merke(schluessel, zu() ? 'zu' : ''); }}><span class="bt-klapp" classList={{ zu: zu() }}><Zeichen name="runter" groesse={20} /></span></button></Show>
        <Show when={!p.einzeln && darf(p.a.id === 'fotos' ? 'foto' : 'bericht_eintrag', 'schreiben')}><button class="knopf bt-plus" aria-label={`${p.a.titel}: neuer Eintrag`} onClick={neu}><Zeichen name="neu" groesse={18} /></button></Show>
      </div>
      <Show when={!zu()}>{p.inhalt()}</Show>
    </section>
  );
}

/** Am Handy wie bisher oben: Bericht | Kontakte (die Kontakte des Projekts mit Anrufen, Mail, Route) – derselbe Umschalter wie in den Handyansichten. */
export function BtReiter(p: { hier: 'berichte' | 'kontakte' }): JSX.Element {
  return <div class="ph-umschalter bt-reiter" role="tablist">
    <For each={[['berichte', 'Bericht', 'bericht'], ['kontakte', 'Kontakte', 'adressen']] as const}>{([id, titel, z]) =>
      <button type="button" role="tab" aria-selected={p.hier === id} classList={{ an: p.hier === id }} onClick={() => { if (p.hier !== id) appOeffnen('bautagebuch', id); }}>
        <Zeichen name={z} groesse={15} /> {titel}</button>}</For>
  </div>;
}

/** Ältere Berichte, die man in dieser Sitzung bewusst ändert (wie bisher: einmal je Bericht fragen). */
const altOk = new Set<string>();

export function Berichtsseite(p: Mitte) {
  /** Ein Bericht je Tag (wie bisher): Neues – Eintrag, Foto, Diktat, Schritt für Schritt – kommt in den Bericht von heute; fehlt er, wird er angelegt. */
  const heuteHolen = (dann: () => void) => {
    const h = p.alle().filter((z) => z.werte.datum === heute()).sort((a, b) => Number(b.werte.nummer ?? 0) - Number(a.werte.nummer ?? 0))[0];
    let id = h?.id;
    if (!id) {
      if (!darf('tagesbericht', 'schreiben') || !projektId()) { dann(); return; }
      id = neueKennung();
      ausfuehren({ objekt: 'tagesbericht', art: 'anlegen', objektId: id, werte: { projekt: projektId()!, ...neuerBericht(p.alle(), ich().id) } }, 'Tagesbericht für heute anlegen');
      hinweis('Neuer Bericht für heute angelegt.');
    }
    if (id === p.gewaehlt()) { dann(); return; }
    p.onWahl(id); dann();   // der Bericht ist damit schon aufgebaut (Solid rechnet sofort), seine Abschnitte sind angemeldet
  };
  /** Neuer Bericht (wie bisher im ＋): heute, nächste Nummer – auch wenn es schon einen von heute gibt. */
  const neuerBerichtHeute = () => {
    if (!darf('tagesbericht', 'schreiben') || !projektId()) return;
    const id = neueKennung();
    ausfuehren({ objekt: 'tagesbericht', art: 'anlegen', objektId: id, werte: { projekt: projektId()!, ...neuerBericht(p.alle(), ich().id) } }, 'Tagesbericht anlegen');
    p.onWahl(id);
  };
  const [zuordnen, setZuordnen] = createSignal<File[] | null>(null);
  // Handgriff von der Startseite: in den Bericht von heute (fehlt er, wird er angelegt) – ein Foto gleich zum Zuordnen
  createEffect(() => { const a = btAbsicht(); if (!a || !projektId()) return; untrack(() => { setBtAbsicht(null); heuteHolen(() => { if (a.art === 'foto') setZuordnen(a.dateien); }); }); });
  // Ein älterer Bericht wird nur nach Rückfrage geändert (einmal je Bericht und Sitzung) – Tippen in Felder, Schalter, Knöpfe der Einträge
  const [frage, setFrage] = createSignal<{ weiter: () => void } | null>(null);
  const alt = () => { const b = bericht(); return !!b && !!b.werte.datum && String(b.werte.datum) < heute() && !altOk.has(b.id) && darf('tagesbericht', 'schreiben'); };
  const FELDER = 'input:not([type=file]):not([type=checkbox]), textarea, select';   // beim Hineintippen
  const KNOEPFE = 'input[type=checkbox], [role=switch], [role=checkbox], .bt-plus, .zaehler-feld button, .soll-knoepfe button, .aw-zeile button.knopf, .anwesende .auswahlliste-knopf';   // beim Klicken
  const pruefen = (e: Event) => {
    const t = e.target as HTMLElement;
    if (!alt() || frage() || !t.closest?.(e.type === 'focusin' ? FELDER : KNOEPFE) || t.closest('[role=dialog]')) return;
    e.preventDefault(); e.stopPropagation(); if (e.type === 'focusin') t.blur();
    const ziel = (t.closest(e.type === 'focusin' ? FELDER : KNOEPFE) as HTMLElement);
    setFrage({ weiter: () => { altOk.add(bericht()!.id); setFrage(null); if (e.type === 'focusin') ziel.focus(); else ziel.click(); } });
  };
  // Ohne Wahl: der neueste Bericht – wie beim Aufschlagen des Bautagebuchs
  createEffect(() => {
    if (p.gewaehlt() && sicht.tagesbericht?.[p.gewaehlt()!] && !sicht.tagesbericht[p.gewaehlt()!]!.geloescht) return;
    const neu = neuesteZuerst(p.alle())[0];
    if (neu) p.onWahl(neu.id);
  });
  createEffect(on(() => p.gewaehlt(), () => { setEintrag(null); setBearbeiten(false); setFoto(null); setFokus(null); }, { defer: true }));
  const bericht = () => (p.gewaehlt() ? sicht.tagesbericht?.[p.gewaehlt()!] : undefined);
  const werkzeuge: Werkzeuge = {};
  // Hineingezogene Fotos (wie bisher): sonst wohin im Bericht → unter „Bilder“ dieses Berichts (auf einen Eintrag: an den Eintrag, Unterliste)
  createEffect(() => {
    const b = bericht();
    setAblageZiel(b && darf('foto', 'schreiben') ? { titel: `Bilder · Tagesbericht Nr. ${String(b.werte.nummer ?? '')} vom ${datumText(b.werte.datum)}`, dateien: (f) => {
      const bilder = f.filter((x) => /^image\//.test(x.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(x.name));
      if (bilder.length < f.length) hinweis('Hier gehen nur Fotos – der Rest wurde übergangen.');
      if (bilder.length) void fotosInBericht(b, bilder);
    } } : undefined);
  });
  onCleanup(() => setAblageZiel(undefined));
  // Menüleiste wie im bisherigen Bauportal: NEU Eintrag, Foto, Mangel, Diktieren · BERICHT Schritt für Schritt, Löschen · AUSGABE PDF
  createEffect(() => {
    const b = bericht();
    p.setKnoepfe([
      // am Handy wie bisher ganz links in der Leiste: der Bericht zum Wechseln (Nr. · Datum)
      ...(b && handy() ? [{ titel: 'Bericht wählen', handyLinks: true, tun: () => undefined, inhalt: () => <Auswahlliste titel="Bericht wählen" aussehen="titel" wert={b.id} onWert={(w) => p.onWahl(w)}
        optionen={neuesteZuerst(p.alle()).map((z) => ({ wert: z.id, titel: [String(z.werte.nummer ?? ''), datumText(z.werte.datum), String(z.werte.uhrzeit ?? '')].filter(Boolean).join(' · ') }))} /> }] : []),   // wie bisher: Nummer, dann das Datum – „Nr.“ kostete am Handy den Platz fürs Datum

      { titel: 'Standort', zeichen: 'standort', gruppe: 'Finden', amHandy: true, tun: () => void projektNachStandort() }, ...(b ? [
      // am Handy das ＋ unten: Blatt mit den Abschnitten (Foto, Notiz, Mangel …)
      ...(darf('bericht_eintrag', 'schreiben') ? [{ titel: 'Foto, Notiz, Mangel … hinzufügen', zeichen: 'neu', gruppe: 'Neu', nurHandy: true, handyPlus: true, tun: () => heuteHolen(() => setHinzu(true)) }] : []),
      ...(darf('bericht_eintrag', 'schreiben') ? [{ titel: 'Eintrag', zeichen: 'notiz', gruppe: 'Neu', tun: () => heuteHolen(() => neuIn.get('notiz')?.()) }] : []),
      ...(darf('foto', 'schreiben') ? [{ titel: 'Foto', zeichen: 'foto', gruppe: 'Neu', tun: () => heuteHolen(() => neuIn.get('fotos')?.()) }] : []),
      ...(darf('bericht_eintrag', 'schreiben') ? [{ titel: 'Mangel', zeichen: 'mangel', gruppe: 'Neu', tun: () => heuteHolen(() => neuIn.get('mangel')?.()) },
        { titel: 'Diktieren', zeichen: 'diktieren', gruppe: 'Neu', tun: () => heuteHolen(() => werkzeuge.diktat?.()) },
        { titel: 'Schritt für Schritt', zeichen: 'schrittweise', gruppe: 'Bericht', tun: () => heuteHolen(() => werkzeuge.schritte?.()) }] : []),
      ...(darf('tagesbericht', 'loeschen') ? [{ titel: 'Löschen', zeichen: 'loeschen', rot: true, gruppe: 'Bericht', tun: () => loesche(modell('tagesbericht'), b) }] : []),
      ...ausdrucke('tagesbericht').map((a) => ({ titel: 'PDF', zeichen: 'pdf', gruppe: 'Ausgabe', rechts: true, amHandy: 'betont' as const, tun: () => druckOeffnen(a.id, b.id) })),
      // wie bisher „Teilen → Senden“: der Bericht als PDF per Mail an Beteiligte
      ...ausdrucke('tagesbericht').slice(0, 1).map((a) => ({ titel: 'Senden', zeichen: 'senden', gruppe: 'Teilen', rechts: true, tun: () => perMailSenden(a.id, b.id) })),
    ] : [])]);
  });
  return (
    <div class="bt-seite" ref={(el) => { el.addEventListener('focusin', pruefen, true); el.addEventListener('click', pruefen, true); }}>
      <Show when={handy()}><BtReiter hier="berichte" /></Show>
      <Show when={frage()}>{(f) => (
        <Dialog titel="Bericht nicht von heute" onAbbrechen={() => setFrage(null)} knoepfe={<>
          <button class="knopf" onClick={() => setFrage(null)}>Abbrechen</button>
          <button class="knopf" onClick={() => f().weiter()}>Bericht vom {datumText(bericht()?.werte.datum)} ändern</button>
          <button class="knopf haupt" onClick={() => { setFrage(null); heuteHolen(() => undefined); }}>Bericht für heute</button></>}>
          <p>Das ist der Bericht vom {datumText(bericht()?.werte.datum)} – nicht von heute. Neues gehört in den Bericht von heute. Den Bericht vom {datumText(bericht()?.werte.datum)} nur ändern, wenn du das wirklich willst.</p>
        </Dialog>)}</Show>
      <Show when={bericht()?.id} keyed fallback={<p class="leer">{p.alle().length ? 'Links einen Bericht wählen.' : darf('tagesbericht', 'schreiben') ? 'Noch kein Tagesbericht. Mit „+ Tagesbericht“ legst du den ersten an.' : 'Noch kein Tagesbericht.'}</p>}>{(id) => {
        // je Bericht neu aufgebaut: die Abschnitte gehören zu genau diesem Bericht
        const b = () => sicht.tagesbericht![id]!;
        const l = listen(b(), true);
        wetterAutomatisch(b);
        return (<>
          <Show when={handy() ? fokus() : null} keyed fallback={<>
            {/* am Handy wie bisher: der Bericht oben zum Wechseln (Nr. · Datum), die Liste links ist dort zugeklappt */}
            <Kopf bericht={b()} werkzeuge={werkzeuge} neu={handy() && darf('tagesbericht', 'schreiben') ? neuerBerichtHeute : undefined}
              loeschen={handy() && darf('tagesbericht', 'loeschen') ? () => loesche(modell('tagesbericht'), b()) : undefined} />
            {/* am Handy wie bisher: groß „Bericht Schritt für Schritt“, daneben ⚙ Schritte wählen */}
            <Show when={handy() && darf('bericht_eintrag', 'schreiben')}>
              <div class="bt-schritt-handy">
                <button type="button" class="knopf haupt bt-schritt-knopf" onClick={() => heuteHolen(() => werkzeuge.schritte?.())}><Zeichen name="schrittweise" groesse={18} /> Bericht Schritt für Schritt</button>
                <button type="button" class="knopf" aria-label="Schritte wählen" title="Schritte wählen" onClick={() => werkzeuge.schritteWaehlen?.()}><Zeichen name="einstellungen" groesse={18} /></button>
              </div>
            </Show>
            <Show when={darf('bericht_eintrag', 'lesen')}>
              <Show when={handy()} fallback={<For each={ABSCHNITTE}>{(a) => <Abschnitt a={a} bericht={b()} inhalt={l[a.id]!} />}</For>}>
                <div class="bt-kacheln">
                  <For each={ABSCHNITTE}>{(a) => (
                    <button type="button" class={`bt-kachel bt-${a.id}`} onClick={() => setFokus(a.id)}>
                      <span class="bt-symbol"><Zeichen name={a.zeichen} groesse={18} /></span><b>{a.titel}</b>
                      <Show when={anzahl(b().id, a)} fallback={<span class="anzahl leer">0</span>}>   {/* groß auch die Null (15.12.2026) */}
                        <span class="anzahl">{anzahl(b().id, a)}</span><Show when={offen(b().id, a)}><small class="gefahr-text">{offen(b().id, a)} offen</small></Show>
                      </Show>
                    </button>
                  )}</For>
                </div>
              </Show>
            </Show>
          </>}>
            {/* je Abschnitt neu aufgebaut (keyed): beim Zurück fragt nichts mehr nach dem geschlossenen Abschnitt */}
            {(f) => { const a = ABSCHNITTE.find((x) => x.id === f)!; return (<>
              <button type="button" class="knopf klein bt-zurueck" onClick={() => setFokus(null)}><Zeichen name="pfeil_links" groesse={16} /> Bericht</button>
              <Abschnitt a={a} bericht={b()} inhalt={l[a.id]!} einzeln />
            </>); }}
          </Show>
          <Show when={hinzu()}>
            <Dialog titel="Hinzufügen" vonUnten onAbbrechen={() => setHinzu(false)}>
              <div class="bt-kacheln mitte">
                {/* wie bisher zuerst: Foto aufnehmen · aus der Mediathek – danach zuordnen (nur unter Bilder oder an einen Eintrag) */}
                <Show when={darf('foto', 'schreiben')}>
                  <label class="bt-kachel"><span class="bt-symbol"><Zeichen name="foto" groesse={26} /></span><b>Foto aufnehmen</b>
                    <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; setHinzu(false); if (f.length) setZuordnen(f); }} /></label>
                  <label class="bt-kachel"><span class="bt-symbol"><Zeichen name="bericht" groesse={26} /></span><b>Foto aus Mediathek</b>
                    <input type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; setHinzu(false); if (f.length) setZuordnen(f); }} /></label>
                </Show>
                <Show when={darf('bericht_eintrag', 'schreiben')}>
                  <button type="button" class="bt-kachel" onClick={() => { setHinzu(false); werkzeuge.diktat?.(); }}><span class="bt-symbol"><Zeichen name="diktieren" groesse={26} /></span><b>Diktieren</b></button>
                </Show>
                <For each={ABSCHNITTE.filter((a) => a.id !== 'fotos' && darf('bericht_eintrag', 'schreiben'))}>{(a) => (
                  <button type="button" class={`bt-kachel bt-${a.id}`} onClick={() => { setHinzu(false); setFokus(a.id); queueMicrotask(() => neuIn.get(a.id)?.()); }}>
                    <span class="bt-symbol"><Zeichen name="neu" groesse={26} /></span><b>{a.titel}</b>
                  </button>
                )}</For>
                <Show when={darf('bericht_eintrag', 'schreiben')}>
                  <button type="button" class="bt-kachel" onClick={() => { setHinzu(false); neuerBerichtHeute(); }}><span class="bt-symbol"><Zeichen name="bericht" groesse={26} /></span><b>Neuer Bericht</b></button>
                </Show>
              </div>
            </Dialog>
          </Show>
          <Show when={zuordnen()}>{(f) => <FotoZuordnen bericht={b()} dateien={f()} onZu={() => setZuordnen(null)} />}</Show>
        </>);
      }}</Show>
    </div>
  );
}

// ---------- rechts: Reiter Details | Foto | PDF wie im bisherigen Bautagebuch ----------
// Details: der angeklickte Eintrag oder der Bericht zum Bearbeiten · Foto: das angeklickte Foto groß · PDF: der Bericht als PDF
type RechtsReiter = 'details' | 'foto' | 'pdf';
const [reiterRechts, setReiterRechts] = createSignal<RechtsReiter>('details');
createRoot(() => {
  createEffect(on(foto, (f) => { if (f) setReiterRechts('foto'); }, { defer: true }));
  createEffect(on(() => eintrag(), (e) => { if (e) setReiterRechts('details'); }, { defer: true }));
});
const HINWEIS_RECHTS = 'Im Bericht einen Eintrag anklicken – hier stehen dann Text, Firma, Frist und Erledigt, direkt änderbar. Der Stift im Kopf öffnet den ganzen Bericht.';

/** Mehrere Berichte in einem PDF (wie im bisherigen Bautagebuch): ein Zeitraum oder alle Berichte des Projekts – weiter in die Druckvorschau. */
function MehrereDrucken(p: { bericht: Zeile; ausdruck: string; zu: () => void }) {
  const alle = () => lebende('tagesbericht').filter((z) => z.werte.projekt === p.bericht.werte.projekt && z.werte.datum)
    .sort(folge);
  const datumFeld = (name: string, titel: string): Feld => ({ name, titel, art: 'datum' });
  const [art, setArt] = createSignal<'zeit' | 'alle'>('zeit');
  const [von, setVon] = createSignal<Wert>(markiert()?.von ?? String(p.bericht.werte.datum ?? ''));
  const [bis, setBis] = createSignal<Wert>(markiert()?.bis ?? String(p.bericht.werte.datum ?? ''));
  const ids = () => {
    if (art() === 'alle') return alle().map((z) => z.id);
    const [a, b] = [String(von() ?? ''), String(bis() ?? '')].sort();
    return alle().filter((z) => String(z.werte.datum) >= a! && String(z.werte.datum) <= (b || a)!).map((z) => z.id);
  };
  const weiter = () => { const l = ids(); if (!l.length) return; p.zu(); druckOeffnen(p.ausdruck, l[0]!, l); };
  return (
    <Dialog titel="Mehrere Berichte drucken" onAbbrechen={p.zu}
      knoepfe={<><button class="knopf" onClick={p.zu}>Abbrechen</button><button class="knopf haupt" disabled={!ids().length} onClick={weiter}>Weiter zur Vorschau</button></>}>
      <div class="formular">
        <div class="auswahl segment" role="radiogroup" aria-label="Welche Berichte">
          <For each={[['zeit', 'Zeitraum'], ['alle', 'Alle Berichte des Projekts']] as const}>{([k, t]) =>
            <button type="button" role="radio" aria-checked={art() === k} classList={{ aktiv: art() === k }} onClick={() => setArt(k)}>{t}</button>}</For>
        </div>
        <Show when={art() === 'zeit'}>
          <div class="reihe"><FeldEingabe feld={datumFeld('von', 'von')} wert={von()} onWert={setVon} /><FeldEingabe feld={datumFeld('bis', 'bis')} wert={bis()} onWert={setBis} /></div>
        </Show>
        <p class="still-text">{ids().length === 1 ? '1 Bericht' : `${ids().length} Berichte`} – alle in einem PDF, jeder auf eigenen Seiten.</p>
      </div>
    </Dialog>
  );
}

function BerichtPdf(p: { bericht: Zeile }) {
  const a = () => ausdrucke('tagesbericht')[0];
  const [stand, setStand] = createSignal(0);   // „Neu erzeugen“
  const [mehrere, setMehrere] = createSignal(false);
  const [pdf] = createResource(() => (a() ? { id: p.bericht.id, n: stand(), a: a()!.id } : false), async ({ id, a: ausdruck }) => (await holeDatei('/api/druck/pdf', { ausdruck, objekt: id })).blob);
  return (
    <div class="bt-pdf">
      <div class="reihe"><button class="knopf klein" disabled={pdf.loading} onClick={() => setStand(stand() + 1)}>{pdf.loading ? 'PDF wird erzeugt …' : 'Neu erzeugen'}</button>
        <Show when={a()}><button class="knopf klein" onClick={() => druckOeffnen(a()!.id, p.bericht.id)}>Drucken / ablegen …</button>
          <button class="knopf klein" onClick={() => setMehrere(true)}>Mehrere Berichte drucken …</button></Show></div>
      <Show when={mehrere()}><MehrereDrucken bericht={p.bericht} ausdruck={a()!.id} zu={() => setMehrere(false)} /></Show>
      <Show when={!pdf.error} fallback={<p class="fehler-text">{(pdf.error as Error)?.message}</p>}>
        <Show when={pdf.latest} fallback={<p class="still-text">PDF wird erzeugt …</p>}>{(b) => <PdfAnsicht inhalt={b()} titel="Tagesbericht als PDF" />}</Show>
      </Show>
    </div>
  );
}

const REITER_RECHTS = [['details', 'Details'], ['foto', 'Foto'], ['pdf', 'PDF']] as const;
export function BerichtDetails(z: Zeile, heftzwecke?: () => JSX.Element): JSX.Element {
  const fotos = () => lebende('foto').filter((f) => f.werte.bericht === z.id).sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0) || String(a.werte.name).localeCompare(String(b.werte.name)));
  const gezeigt = () => (foto() && fotos().some((f) => f.id === foto()) ? foto()! : fotos()[0]?.id);
  const details = () => (
    <Show when={eintrag() && sicht.bericht_eintrag?.[eintrag()!] && !sicht.bericht_eintrag[eintrag()!]!.geloescht ? sicht.bericht_eintrag[eintrag()!] : undefined}
      fallback={<p class="still-text bt-rechts-leer">{HINWEIS_RECHTS}</p>}>
      {(e) => <Detailkarte modell={modell('bericht_eintrag')} zeile={e()} ohneRahmen bestaetigen onZu={() => setEintrag(null)} verborgen={['projekt', 'bericht', 'reihe']} />}
    </Show>
  );
  return (<>
    {/* am Handy steht die Seite rechts allein da: derselbe Zurück-Knopf wie in den Abschnitten (Fehler 15.12.2026 – aus der Großansicht eines Fotos kam man nicht zurück) */}
    <Show when={handy()}><button type="button" class="knopf klein bt-zurueck" onClick={() => { setFoto(null); setEintrag(null); }}><Zeichen name="pfeil_links" groesse={16} /> {fokus() ? ABSCHNITTE.find((a) => a.id === fokus())?.titel ?? 'Bericht' : 'Bericht'}</button></Show>
    <Kartenrahmen klasse="bt-rechts" label="Details" heftzwecke={heftzwecke?.()} ohneInhaltRand
      reiterWahl={REITER_RECHTS.findIndex(([k]) => k === reiterRechts())} onReiterWahl={(i) => setReiterRechts(REITER_RECHTS[i]![0])}
      reiter={REITER_RECHTS.map(([k, t]) => ({ titel: t, inhalt: () => k === 'details' ? details()
        : k === 'foto' ? <Show when={gezeigt()} fallback={<p class="still-text bt-rechts-leer">Noch keine Fotos in diesem Bericht. Im Bericht ein Foto anklicken – hier steht es dann groß.</p>}>
          {(id) => <FotoGross ohneRahmen objekt="foto" id={id()} alle={fotos()} beschriftung="beschriftung" onWahl={setFoto} onZu={() => { setFoto(null); setReiterRechts('details'); }} />}
        </Show>
        : <BerichtPdf bericht={z} /> }))} />
  </>);
}
/** Rechts ist am großen Bildschirm immer da (Reiter); am Handy nur, wenn ein Eintrag gewählt ist oder der Bericht bearbeitet wird. */
export const berichtDetailsDa = () => !!eintrag() || !!foto();
