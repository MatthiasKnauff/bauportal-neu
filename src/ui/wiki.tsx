// Wiki in der Oberfläche: in der Karte eines Eintrags der Stand der Prüfung und „Fachlich geprüft“, in der Liste das Zeichen
// „zu prüfen“, und am „?“ jeder App „Erkenntnis fürs Wiki“ (kurz festhalten – Kapitel, Projekt und App gehen mit).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { KAPITEL } from '../module/wiki/beipackzettel';
import { fassung, titelAus, wikiStand } from '../module/wiki/wiki';
import { fruehereMaengel, wikiHinweise, type MangelTreffer, type WikiTreffer } from '../module/wiki/hinweise';
import { holen, merken } from './unterbau/speicher';
import { inEigenemFenster } from './baukasten/detailkarte';
import { ausfuehren, lebende, nachEigenemSchritt, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { datumText as tag, heuteIso } from '../kern/datum';
import { ordnerName } from '../kern/ablageordner';
import { AlleDateien } from './dateien';
import { Rahmen } from './baukasten/rahmen';
import { appOeffnen } from './sprung';
import { Mittetext } from './baukasten/leereseite';


/** Unter der Karte: geprüft (von, am) oder zu prüfen – und für Prüfer:innen „Fachlich geprüft – ins Wiki“. */
export function WikiPruefung(p: { z: Zeile }): JSX.Element {
  const stand = () => wikiStand(p.z, lebende('wiki_pruefung'));
  const pruefen = () => ausfuehren({ objekt: 'wiki_pruefung', art: 'anlegen', objektId: neueKennung(),
    werte: { eintrag: p.z.id, fassung: fassung(p.z.werte), von: ich().id, am: heuteIso() } }, 'Wiki-Eintrag geprüft');
  return (
    <div class="karte-fuss wiki-pruefung">
      <Show when={stand().geprueft} fallback={<>
        <span class="wiki-stand offen">{stand().frueher ? 'Wieder zu prüfen – Titel oder Text haben sich nach der Prüfung geändert' : 'Zu prüfen'}</span>
        <Show when={darf('wiki_pruefung', 'schreiben')}><button type="button" class="knopf haupt" onClick={pruefen}>Fachlich geprüft – ins Wiki</button></Show>
      </>}>
        <span class="wiki-stand gut">Geprüft{stand().von ? ` von ${verweisname('benutzer', stand().von!)}` : ''}{stand().am ? ` am ${tag(stand().am)}` : ''}</span>
      </Show>
      <button type="button" class="knopf klein" title={`Fotos und Unterlagen auf dem Dateiserver unter „Büro/Wiki/${wikiOrdner(p.z)}“`} onClick={() => wikiDateienOeffnen(p.z)}>Dateien …</button>
    </div>
  );
}

// ---------- Dateien eines Eintrags (wie bisher): „Büro/Wiki/<Ordner>“ in der Ablage, wie die Dateien einer Akquise ----------
const wikiOrdner = (z: Zeile) => String(z.werte.ordner || ordnerName(String(z.werte.titel || titelAus(String(z.werte.text ?? ''))).slice(0, 80)) || 'Eintrag');
const [wikiOffen, setWikiOffen] = createSignal<Zeile | null>(null);
function wikiDateienOeffnen(z: Zeile) {
  // der Ordner bleibt fest, sobald die Dateien das erste Mal geöffnet werden – eindeutig unter den Einträgen
  if (!z.werte.ordner && darf('wiki_eintrag', 'schreiben')) {
    const basis = wikiOrdner(z), belegt = new Set(lebende('wiki_eintrag').filter((x) => x.id !== z.id).map((x) => String(x.werte.ordner ?? '').toLowerCase()));
    let o = basis; for (let n = 2; belegt.has(o.toLowerCase()); n++) o = `${basis} (${n})`;
    ausfuehren({ objekt: 'wiki_eintrag', art: 'aendern', objektId: z.id, werte: { ordner: o } }, `Ordner des Wiki-Eintrags „${o}“`);
  }
  setWikiOffen(z); appOeffnen('wiki', 'dateien');
}
export const WikiDateien = () => (
  <Show when={wikiOffen()} keyed fallback={<Rahmen schluessel="wiki.dateien" inhalt={<Mittetext text="Die Dateien öffnest du in der Karte eines Wiki-Eintrags." />} />}>
    {(z) => <AlleDateien ort={{ pid: `wiki:${z.id}`, titel: `Büro/Wiki/${wikiOrdner(sicht.wiki_eintrag?.[z.id] ?? z)}`, schluessel: 'wiki.dateien' }} />}
  </Show>
);

/** In der Liste: der Titel mit „zu prüfen“ davor, solange der Eintrag nicht geprüft ist. */
export function WikiTitel(p: { z: Zeile }): JSX.Element {
  const offen = () => !wikiStand(p.z, lebende('wiki_pruefung')).geprueft;
  return <span>{offen() ? <span class="wiki-marke">zu prüfen</span> : null}{String(p.z.werte.titel ?? '') || titelAus(String(p.z.werte.text ?? ''))}</span>;
}

// ---------- „?“ → „Erkenntnis fürs Wiki“ (wie bisher): aus jeder App kurz festhalten ----------
const [erkenntnisVon, setErkenntnisVon] = createSignal<{ app: string; projekt: string | null } | null>(null);
/** Öffnet „Erkenntnis fürs Wiki“ – app: wo man gerade ist (steht als Herkunft dabei), projekt: das oben gewählte. */
export const erkenntnisFesthalten = (app: string, projekt: string | null) => setErkenntnisVon({ app, projekt });

export function ErkenntnisFenster(): JSX.Element {
  const [text, setText] = createSignal(''), [kapitel, setKapitel] = createSignal<string | null>(null), [mitProjekt, setMitProjekt] = createSignal(true);
  const zu = () => { setErkenntnisVon(null); setText(''); setKapitel(null); setMitProjekt(true); };
  const ok = () => {
    const t = text().trim(), v = erkenntnisVon()!;
    if (!t) { hinweis('Bitte kurz eintragen, was du gelernt hast.', { art: 'fehler' }); return; }
    // nur, was gesetzt ist (eine Auswahl nimmt kein „leer“ als Wert)
    ausfuehren({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: neueKennung(), werte: { text: t, titel: titelAus(t), von: ich().id, am: heuteIso(),
      ...(kapitel() ? { kapitel: kapitel() } : {}), ...(v.app ? { quelle: v.app } : {}), ...(mitProjekt() && v.projekt ? { projekte: v.projekt } : {}) } }, 'Erkenntnis fürs Wiki');
    hinweis('Steht im Wiki – zu prüfen.');
    zu();
  };
  return (
    <Show when={erkenntnisVon()}>{(v) => (
      <Dialog titel="Erkenntnis fürs Wiki" onAbbrechen={zu} geaendert={() => !!text().trim()} knoepfe={<>
        <button type="button" class="knopf" data-abbrechen onClick={zu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!darf('wiki_eintrag', 'schreiben')} onClick={ok}>OK</button></>}>
        <div class="formular">
          <FeldEingabe feld={{ name: 'text', titel: 'Was haben wir gelernt?', art: 'langtext' }} wert={text()} sofort onWert={(w) => setText(String(w ?? ''))} />
          <FeldEingabe feld={{ name: 'kapitel', titel: 'Kapitel (wenn klar)', art: 'auswahl', optionen: KAPITEL.map((k) => ({ wert: k, titel: k })) }} wert={kapitel()} onWert={(w) => setKapitel(w ? String(w) : null)} />
          <Show when={v().projekt}><FeldEingabe feld={{ name: 'mit', titel: `Aus dem Projekt ${verweisname('projekt', v().projekt!)}`, art: 'ja_nein' }} wert={mitProjekt()} onWert={(w) => setMitProjekt(w === true)} /></Show>
          <p class="still-text klein-text">Der Eintrag kommt ins Wiki und ist zu prüfen, bis ihn jemand mit Prüfrecht fachlich bestätigt.{v().app ? ` Herkunft: ${v().app}.` : ''}</p>
        </div>
      </Dialog>
    )}</Show>
  );
}

// ---------- Wiki in den Apps (wie bisher): Hinweis aus geprüften Einträgen, Warnung beim Eintippen ----------
const WEG = 'wiki.nichtMehr';   // Einträge, die ich nicht mehr gezeigt bekommen will (je Gerät, wie bisher)
const [weg, setWeg] = createSignal<string[]>(holen<string[]>(WEG, []));
const ausblenden = (ids: string[]) => { const n = [...new Set([...weg(), ...ids])]; setWeg(n); merken(WEG, n); };
const zeigeEintrag = (id: string) => inEigenemFenster(modell('wiki_eintrag'), id);

/** Streifen „Aus dem Wiki“: geprüfte Erkenntnisse, die zu den Worten passen (Gewerk, Leistungen, Gliederung) – Klick zeigt den Eintrag. */
export function WikiHinweis(p: { worte: () => unknown[] }): JSX.Element {
  const L = createMemo(() => (darf('wiki_eintrag', 'lesen') ? wikiHinweise(lebende('wiki_eintrag'), lebende('wiki_pruefung'), p.worte()).filter((x) => !weg().includes(x.id)) : []));
  return (
    <Show when={L().length}>
      <div class="wiki-hinweis" role="note"><span aria-hidden="true">💡</span><div>
        <b>Aus dem Wiki:</b> {L().length === 1 ? 'eine geprüfte Erkenntnis' : `${L().length} geprüfte Erkenntnisse`} –{' '}
        <For each={L()}>{(x, i) => <>{i() ? ' · ' : ''}<button type="button" class="verweis" title={x.kurz} onClick={() => zeigeEintrag(x.id)}>{x.titel}</button></>}</For>
        <button type="button" class="wiki-nein" onClick={() => ausblenden(L().map((x) => x.id))}>Nicht mehr zeigen</button>
      </div></div>
    </Show>
  );
}

// Warnung beim Eintippen (LV-Position, Leistung im Bauzeitenplan): passende geprüfte Einträge und frühere Mängel – kleine Karte unten rechts,
// bis ✕ oder zur nächsten; derselbe Text warnt je Sitzung nur einmal
const [warnung, setWarnung] = createSignal<{ text: string; wiki: WikiTreffer[]; maengel: MangelTreffer[] } | null>(null);
const gewarnt = new Set<string>();
export function wikiWarnen(text: string, mehr: unknown[] = []): void {
  const t = text.trim();
  if (t.length < 4 || gewarnt.has(t.toLowerCase()) || !darf('wiki_eintrag', 'lesen')) return;
  gewarnt.add(t.toLowerCase());
  const wiki = wikiHinweise(lebende('wiki_eintrag'), lebende('wiki_pruefung'), [t, ...mehr]).filter((x) => !weg().includes(x.id));
  const maengel = darf('bericht_eintrag', 'lesen') ? fruehereMaengel(lebende('bericht_eintrag'), sicht.tagesbericht ?? {}, (id) => verweisname('projekt', id), t) : [];
  if (wiki.length || maengel.length) setWarnung({ text: t, wiki, maengel });
}
// eigene Schritte: neuer Kurztext einer Position, neuer Name einer Leistung
nachEigenemSchritt.add(({ wieder }) => {
  for (const v of wieder) {
    if (v.objekt === 'lv_position' && typeof v.werte?.kurztext === 'string') wikiWarnen(v.werte.kurztext);
    if (v.objekt === 'vorgang' && typeof v.werte?.name === 'string') wikiWarnen(v.werte.name, [sicht.vorgang?.[v.objektId]?.werte.gewerk]);
  }
});

export function WikiWarnung(): JSX.Element {
  return (
    <Show when={warnung()}>{(w) => (
      <div class="wiki-warnung" role="status">
        <div class="wiki-warnung-kopf"><b>⚠ Aufpassen bei „{w().text.slice(0, 60)}“</b><button type="button" class="knopf klein still" aria-label="Schließen" onClick={() => setWarnung(null)}>✕</button></div>
        <Show when={w().wiki.length}><small>Aus dem Wiki</small>
          <For each={w().wiki}>{(x) => <button type="button" class="verweis" title={x.kurz} onClick={() => zeigeEintrag(x.id)}>{x.titel}</button>}</For></Show>
        <Show when={w().maengel.length}><small>Frühere Mängel</small>
          <For each={w().maengel}>{(x) => <div class="wiki-mangel">{x.text}<small>{[x.projekt, tag(x.datum), x.bericht ? `Bericht ${x.bericht}` : ''].filter(Boolean).join(' · ')}</small></div>}</For></Show>
      </div>
    )}</Show>
  );
}
