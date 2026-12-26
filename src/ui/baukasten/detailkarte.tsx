// Baustein „Detailkarte“ (Platz rechts): alle Felder eines Objekts, erzeugt aus dem Datenmodell.
// Jede Änderung eines Feldes ist ein Befehl – sofort wirksam, mit Rückgängig.
import { Objektzeichen } from './objektzeichen';
import { Belegstufe } from './belegstufe';
import { hatKette, loeschAssistent } from './loeschassistent';
import { Kartenrahmen } from './kartenrahmen';
import { neuAuftrag, setNeuAuftrag } from './neuimfenster';
import { For, Show, createEffect, createMemo, createSignal, untrack, type JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { Eingabefehler, artTitelVon, gilt, kartenFolge, leerwert, pruefeWerte, type Feld, type ObjektModell, type Wert, type Werte } from '../../kern/modell';
import type { Zeile } from '../../kern/befehl';
import { ausfuehren, ebenenWerte, fest, lebende, objektname, rueckgaengig, sicht, verlauf, verweisname } from '../unterbau/abgleich';
import { feldtext } from '../../kern/druck';
import { aehnlicheEintraege } from '../../kern/aehnlich';
import { karteOeffnen } from '../unterbau/kartendialog';
import { wirksam } from '../../kern/erben';
import { darf, modell, neueKennung, rufOhneUhr } from '../unterbau/api';
import { Dialog, VerwerfenFrage } from './dialog';
import { FeldEingabe, anzeige, erbeAmFeld } from './feld';
import { hinweis } from '../unterbau/meldungen';
import { spaltenZiehbar } from './spalten';

export function gruppen(m: ObjektModell, werte: Werte, verborgen: string[] = []): { titel: string; felder: Feld[] }[] {
  const aus: { titel: string; felder: Feld[] }[] = [];
  for (const f of kartenFolge(m.felder)) {
    if (f.verborgen || f.nurLesen || verborgen.includes(f.name) || !gilt(f, werte, m)) continue;   // nurLesen: unten als Vermerk
    if (f.karteWenn && !gilt({ ...f, wenn: f.karteWenn }, werte, m)) continue;   // steht nur als Spalte – in der Karte führt es ein eigener Baustein
    const t = f.gruppe ?? '';
    let g = aus.find((x) => x.titel === t);
    if (!g) aus.push((g = { titel: t, felder: [] }));
    g.felder.push(f);
  }
  return aus;
}

/** Ändert ein Feld eines Objekts – ein Befehl, sofort wirksam, mit Rückgängig. Liefert den Fehlertext, wenn die Eingabe nicht passt. */
/** Stellschraube für Felder, deren Änderung mehr ist als ein Wert (z. B. Projekt archivieren: auch der Ordner auf dem Dateiserver) – „objekt.feld“;
 *  gibt der Weg true zurück, hat er die Änderung übernommen (Karte, Zelle der Liste – alle Wege über feldAendern). */
export const feldWege: Record<string, (z: Zeile, w: Wert) => boolean> = {};
export function feldAendern(m: ObjektModell, z: Zeile, f: Feld, w: Wert, herkunft?: string): string | undefined {
  try {
    const sauber = pruefeWerte(m, { [f.name]: w }, false);
    if (sauber[f.name] !== z.werte[f.name] && feldWege[`${m.name}.${f.name}`]?.(z, sauber[f.name] ?? null)) return undefined;
    if (sauber[f.name] !== z.werte[f.name]) { ausfuehren({ objekt: m.name, art: 'aendern', objektId: z.id, werte: sauber, ...(herkunft ? { herkunft } : {}) }, `${f.titel} von „${objektname(m, z.werte)}“ ändern`); plzErgaenzen(m, z.id, f.name); }
    return undefined;
  } catch (e) {
    if (e instanceof Eingabefehler) return e.felder[f.name]; throw e;
  }
}

/** Stellschraube plzAus (Wunsch 07.12.2026): nach Straße oder Ort die leere PLZ ergänzen, wenn sie sich eindeutig ergibt – im Hintergrund,
 *  ein Befehl mit der Herkunft „aus dem Netz“ (rückgängig wie jede Änderung); nicht eindeutig oder nicht gefunden: bleibt leer. */
function plzErgaenzen(m: ObjektModell, id: string, geaendert: string): void {
  for (const g of m.felder) {
    if (!g.plzAus?.includes(geaendert)) continue;
    const w = () => sicht[m.name]?.[id]?.werte ?? {};
    const [st, o] = g.plzAus.map((n) => String(w()[n] ?? '').trim());
    if (String(w()[g.name] ?? '') || !st || !o) continue;
    void rufOhneUhr<{ plz: string }>('/api/plz', { strasse: st, ort: o }).then(({ plz }) => {
      const z = sicht[m.name]?.[id];
      if (!plz || !z || String(z.werte[g.name] ?? '') || String(z.werte[g.plzAus![0]] ?? '').trim() !== st || String(z.werte[g.plzAus![1]] ?? '').trim() !== o) return;
      ausfuehren({ objekt: m.name, art: 'aendern', objektId: id, werte: { [g.name]: plz }, herkunft: 'netz' }, `PLZ von „${objektname(m, z.werte)}“ ergänzt`);
    }).catch(() => { /* Kartendienst nicht erreichbar: die PLZ bleibt leer, wie ohne Ergänzung */ });
  }
}

/** Stellschraube: Objekte mit eigenem Löschablauf (z. B. das Projekt: „Was soll gelöscht werden?“ statt nur des Eintrags). */
export const eigenesLoeschen: Record<string, (z: Zeile) => void> = {};
/** Reiter, die jede Karte bekommen kann (z. B. „Dokumente“, wenn zum Eintrag abgelegte Dokumente gehören) – ohne Rückgabe kein Reiter. */
export const reiterFuerAlle: ((modell: ObjektModell, z: Zeile) => { titel: string; inhalt: () => JSX.Element } | undefined)[] = [];

export function loesche(m: ObjektModell, z: Zeile): void {
  if (eigenesLoeschen[m.name]) { eigenesLoeschen[m.name]!(z); return; }
  // hängt etwas daran (Kette aus den Verweisen mit „eltern“): der Löschassistent zeigt sie und nimmt sie auf Wunsch mit (17.12.2026)
  if (hatKette({ objekt: m.name, id: z.id })) { loeschAssistent({ objekt: m.name, id: z.id }); return; }
  const name = objektname(m, z.werte);
  ausfuehren({ objekt: m.name, art: 'loeschen', objektId: z.id }, `„${name}“ löschen`);
  hinweis(`„${name}“ gelöscht.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
}

/** Einen Eintrag als frei bewegliches Fenster über der Seite öffnen (Baustein Schwebefenster) – über den Rand des Browsers gezogen steht er
 *  als eigenes Fenster auf jedem Bildschirm (Wunsch 11.12.2026; vorher ein zweites Browserfenster mit Titelleiste). */
export function alsFensterOeffnen(m: ObjektModell, id: string): void {
  const z = sicht[m.name]?.[id];
  karteOeffnen({ objekt: m.name, id, titel: z ? `${m.titel} ${objektname(m, z.werte)}` : m.titel, schwebend: true });
}

export interface AngabenReiter { titel: string; felder: string[]; dazu?: (z: Zeile) => JSX.Element;
  tabelle?: { titel?: string; kopf: [string, string]; zeilen: { text: string; feld: string }[] };
  links?: boolean;   // Beschriftung links neben dem Feld (wie bisher im Fenster „Eigenschaften“ einer Position)
  /** Felder nebeneinander in einer Reihe unter den übrigen, Beschriftung darüber – Breiten im Verhältnis ihrer kartenBreite (z. B. Menge · Einheit · EP · Rechenweg) */
  block?: string[];
  /** Stellschraube (17.12.2026): ein Feld durch eine eigene Eingabe ersetzen, die Beschriftung bleibt (z. B. die Ordnungszahl in Blöcken);
   *  liefert sie nichts (undefined), steht das Feld wie sonst da */
  statt?: Record<string, (z: Zeile) => JSX.Element | undefined>;
}
export function Detailkarte(p: {
  modell: ObjektModell; zeile: Zeile;
  onZu?: () => void;
  heftzwecke?: JSX.Element;   // Heftzwecke der Seitenleiste (vom Rahmen)
  zusatz?: (z: Zeile) => JSX.Element;
  reiter?: (z: Zeile) => { titel: string; inhalt: () => JSX.Element }[];   // weitere Reiter neben den Angaben (z. B. Projekte eines Kontakts)
  /** Stellschraube: eigene Knöpfe im Kopf der Karte, vor der Heftzwecke */
  kopfKnoepfe?: JSX.Element;
  reiterGewaehlt?: string | null; onReiterGewaehlt?: (titel: string | null) => void;   // von außen: welcher Reiter gilt (Titel; null = die Angaben)
  symbole?: Partial<Record<'schliessen' | 'zuklappen', string>>;
  verborgen?: string[];                    // Felder, die der Zusammenhang schon festlegt (Projekt, Version)
  oben?: (z: Zeile) => JSX.Element;        // über den Angaben (z. B. Anrufen, E-Mail, Route beim Kontakt)
  /** Ergebnis neben den Angaben (z. B. Ansicht des Fensters): im breiten Fenster links und beim Rollen stehend, die Gruppen rechts; schmaler darüber (Entscheidung 07.12.2026) */
  seite?: (z: Zeile) => JSX.Element;
  einschub?: Record<string, (z: Zeile) => JSX.Element>;
  feldKontext?: Record<string, (z: Zeile, e: MouseEvent, el: HTMLTextAreaElement) => void>;   // eigenes Kontextmenü an einem langen Text (Feldname)   // nach dieser Gruppe (Titel) oder diesem Feld (Name), über die ganze Breite (z. B. weitere Nummern unter Telefon/Mobil)
  blaettern?: { nr: number; anzahl: number; onSchritt: (schritt: -1 | 1) => void };   // „3 von 42“ mit ‹ › durch die gezeigten Einträge
  ohneKopf?: boolean;                      // ohne Kopfzeile – das Fenster drumherum trägt den Titel (Karte im Fenster, schwebende Karte)
  ohneRahmen?: boolean;                    // ohne eigenen Rahmen – sie steht schon in einer Fläche (Fenster, Bautagebuch rechts)
  breit?: boolean;                         // Stellschraube des Kartenrahmens: füllt ihren Platz (z. B. das Protokoll groß in der Mitte)
  gruppenAlsKarten?: boolean;              // als ganze Seite (Einstellungen der Verwaltung): jede Gruppe in einer eigenen Karte mit ihrem Titel, außen kein Rahmen
  gruppe?: string;                         // zu dieser Gruppe springen und ihr erstes Feld wählen (z. B. „Wetter“ beim Stift am Wetter)
  nurGruppen?: string[];                   // nur diese Gruppen (z. B. die Kopfdaten des Tagesberichts direkt im Bericht)
  /** Stellschraube: die Angaben in Reitern statt in Gruppen – je Reiter diese Felder in dieser Reihenfolge, Beschriftung links, dazu etwas
   *  darunter, vorneweg auf Wunsch eine kleine Tabelle (wie bisher das Fenster „Eigenschaften“ einer Position: Allgemein · Weiteres · Menge · Grafik,
   *  unter „Weiteres“ die Kostengruppen als Tabelle). Felder wie in jeder Karte (Beschriftung darüber). Ohne Rückgabe wie sonst. */
  angabenReiter?: (z: Zeile) => AngabenReiter[] | undefined;
  /** Stellschraube: eine Seite mit einklappbaren Abschnitten wie bisher (Projektdaten, Ausschreibungsdaten): der erste offen, rechts im Kopf kurz,
   *  was drinsteht („2 eigene Werte · sonst vom Projekt“); offen/zu gemerkt (schluessel). oben: ein erster Abschnitt aus diesen Feldern
   *  (aus allen Gruppen, z. B. „Nur dieses LV“), kurz: eigene Kopfzeile dafür. */
  ohneKi?: boolean;                        // ohne „KI-Vorschlag“ an langen Texten (z. B. im Fenster „Eigenschaften“ einer Position, kommt später)
  nurFelder?: string[];                    // nur diese Felder, soweit sie gelten (Druckvorschau: der angeklickte Wert; LV rechts: die Felder wie bisher) – oben, zusatz und eigene reiter bleiben
  kopfTitel?: (z: Zeile) => string;
  angabenTitel?: string;
  /** Stellschraube gesperrtWenn: nur ansehen je Eintrag (z. B. To-dos anderer: ändern nur Zuständige und wer es angelegt hat, 18.12.2026) */
  gesperrtWenn?: (z: Zeile) => boolean;
  gesperrt?: boolean;                      // nur ansehen, auch wer schreiben darf (z. B. Positionen eines beauftragten LV, bis „Freischalten“)                   // Name des ersten Reiters, wenn es weitere gibt (Vorgabe: der Name des Objekts; im LV wie bisher „Details“)        // Titel im Kopf statt des Namens (z. B. „01.0020 Decken streichen“ wie bisher in den Details des LV)
  abschnitte?: { schluessel: string; oben?: { titel: string; felder: string[]; kurz?: (z: Zeile) => string } };
  bestaetigen?: boolean;                   // statt × unten Abbrechen (nimmt mit Rückfrage alles seit dem Öffnen zurück) und OK – beides ruft onZu
}) {
  const schreiben = () => darf(p.modell.name, 'schreiben') && !p.gesperrt && !p.gesperrtWenn?.(p.zeile);
  // OK/Abbrechen: Schritte seit dem Öffnen dieses Eintrags (ein anderer Eintrag zählt neu)
  const start = createMemo(() => { void p.zeile.id; return untrack(() => verlauf().zurueck); });
  const schritte = () => Math.max(0, verlauf().zurueck - start());
  const [frage, setFrage] = createSignal(false);
  const verwerfen = () => { setFrage(false); for (let i = schritte(); i > 0; i--) rueckgaengig(); p.onZu?.(); };
  const [fehler, setFehler] = createStore<Record<string, string | undefined>>({});
  const titel = () => objektname(p.modell, p.zeile.werte);
  const [reiter, setReiter] = createSignal(0);
  const reiterListe = () => [...(p.reiter?.(p.zeile) ?? []), ...reiterFuerAlle.flatMap((r) => r(p.modell, p.zeile) ?? [])];
  const aendern = (f: Feld, w: Wert, herkunft?: string) => setFehler(f.name, feldAendern(p.modell, p.zeile, f, w, herkunft));
  // Erben (z. B. LV ← Projekt ← Büro): leere Felder zeigen den Wert der Ebene darüber; „wenn“ richtet sich nach den wirksamen Werten
  const ebenen = () => ebenenWerte(p.modell, p.zeile.werte);
  const wirksame = () => (p.modell.erben ? wirksam(p.modell, p.zeile.werte, ebenen()).werte : p.zeile.werte);
  // Gruppen nach Titel (Text) und Felder als Teile des Modells: eine Änderung zeichnet nichts neu (Fokus, offene Gruppen bleiben)
  const gruppenListe = createMemo(() => gruppen(p.modell, wirksame(), p.verborgen).filter((g) => (p.nurGruppen ? p.nurGruppen.includes(g.titel) : !p.modell.eigeneFenster?.includes(g.titel))));
  const gruppenTitel = createMemo(() => gruppenListe().map((g) => g.titel), undefined, { equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]) });
  const erbe = (f: Feld) => erbeAmFeld(p.modell, p.zeile, f);
  let karte!: HTMLElement;
  createEffect(() => {
    const g = p.gruppe; if (!g) return;
    queueMicrotask(() => { const f = [...karte.querySelectorAll<HTMLElement>('[data-gruppe]')].find((x) => x.dataset.gruppe === g); if (!f) return; f.scrollIntoView({ block: 'start' }); f.querySelector<HTMLElement>('input, select, textarea, button')?.focus(); });
  });
  // ein Feld der Karte – in den Gruppen wie in den Reitern gleich
  const feldZeile = (f: Feld, ohneBeschriftung?: boolean, ohneEinschub?: boolean) => <><FeldEingabe feld={f} ohneBeschriftung={ohneBeschriftung} ohneKi={p.ohneKi} breit={f.name === p.modell.anzeigeFeld} wert={p.zeile.werte[f.name] ?? null} erbe={erbe(f)} fehler={fehler[f.name]} gesperrt={!schreiben() || !!f.nurLesen || fest(p.modell.name, p.zeile.werte, f.name)} herkunft={p.zeile.herkunft?.[f.name]} marke={p.zeile.beleg?.[f.name] ? <Belegstufe zeile={p.zeile} feld={f.name} /> : undefined} objekt={p.modell.name} zusammenhang={p.zeile.werte} onWert={(w, herkunft) => aendern(f, w, herkunft)}  kontext={p.feldKontext?.[f.name] ? (e, el) => p.feldKontext![f.name]!(p.zeile, e, el) : undefined} />{ohneEinschub ? null : p.einschub?.[f.name]?.(p.zeile)}</>;
  // Reiter statt Gruppen: die Felder, die gerade gelten (wenn, verborgen), in der Reihenfolge des Reiters
  const geltende = createMemo(() => new Map(gruppenListe().flatMap((g) => g.felder).map((f) => [f.name, f])));
  const tabs = () => p.angabenReiter?.(p.zeile);
  const tabInhalt = (t: AngabenReiter) => () => <>
    <fieldset data-gruppe={t.titel} classList={{ 'beschriftung-links': !!t.links }}>
      <Show when={t.tabelle}>{(tb) => <div class="feld breit karten-tabelle-feld"><label>{tb().titel ?? ''}</label><table ref={spaltenZiehbar(`karte.${p.modell.name}.${t.titel}`)} class="karten-tabelle"><thead><tr><th>{tb().kopf[0]}</th><th>{tb().kopf[1]}</th></tr></thead>
        <tbody><For each={tb().zeilen.filter((x) => geltende().has(x.feld))}>{(x) => <tr><td>{x.text}</td><td>{feldZeile(geltende().get(x.feld)!, true)}</td></tr>}</For></tbody></table></div>}</Show>
      {/* statt: auch für ein Feld „nur lesen“ (z. B. die OZ) – die eigene Eingabe prüft selbst, was geht */}
      <For each={t.felder.filter((n) => geltende().has(n) || !!t.statt?.[n])}>{(n) => { const s = t.statt?.[n]?.(p.zeile), f = geltende().get(n) ?? p.modell.felder.find((x) => x.name === n)!;
        return s ? <div class="feld"><label>{f.titel}</label>{s}</div> : geltende().has(n) ? feldZeile(f) : null; }}</For>
      <Show when={t.block?.some((n) => geltende().has(n))}><div class="feld-block" style={{ 'grid-template-columns': t.block!.filter((n) => geltende().has(n)).map((n) => `minmax(0, ${Math.max(geltende().get(n)!.kartenBreite ?? 3, 2)}fr)`).join(' ') }}>
        {/* im Block die kurze Beschriftung des Felds (wie im Tabellenkopf), damit sie in die schmale Spalte passt */}
        <For each={t.block!.filter((n) => geltende().has(n))}>{(n) => { const f = geltende().get(n)!; return feldZeile(f.kurz ? { ...f, titel: f.kurz } : f, false, true); }}</For></div>
        {/* was sonst unter einem Feld steht (Einschub, z. B. Materialpreis im Netz), kommt unter den ganzen Block – sonst bräche es die Reihe (21.12.2026) */}
        <For each={t.block!.filter((n) => geltende().has(n))}>{(n) => p.einschub?.[n]?.(p.zeile)}</For></Show>
      {t.dazu?.(p.zeile)}</fieldset>
    <Show when={!darf(p.modell.name, 'schreiben')}><p class="still-text klein-text">Du kannst diese Angaben ansehen, aber nicht ändern.</p></Show>
  </>;
  const alleReiter = () => { if (p.nurFelder) { const r = p.reiter?.(p.zeile) ?? []; return r.length ? [{ titel: p.angabenTitel ?? p.modell.titel, inhalt: nurDiese }, ...r] : undefined; }
    const t = tabs(); return t && t.length === 1 && !reiterListe().length ? undefined : t ? [...t.map((x) => ({ titel: x.titel, inhalt: tabInhalt(x) })), ...reiterListe()] : reiterListe().length ? [{ titel: p.angabenTitel ?? p.modell.titel, inhalt: angaben }, ...reiterListe()] : undefined; };
  // ---- nur einzelne Felder (Stellschraube nurFelder) ----
  const nurListe = () => p.nurFelder!.map((n) => p.modell.felder.find((f) => f.name === n)).filter((f): f is Feld => !!f && gilt(f, wirksame(), p.modell));
  const nurDiese = () => <>
    {p.oben?.(p.zeile)}
    <Show when={nurListe().length}><fieldset data-gruppe=""><For each={nurListe()}>{(f) => feldZeile(f)}</For></fieldset></Show>
    {p.zusatz?.(p.zeile)}
    <Show when={!darf(p.modell.name, 'schreiben')}><p class="still-text klein-text">Du kannst diese Angaben ansehen, aber nicht ändern.</p></Show>
  </>;
  // ---- Abschnitte (Stellschraube abschnitte) ----
  const abschnittListe = createMemo(() => {
    const a = p.abschnitte; if (!a) return [];
    const ob = a.oben, namen = new Set(ob?.felder ?? []);
    const alle = new Map(gruppen(p.modell, wirksame(), p.verborgen).flatMap((g) => g.felder).map((f) => [f.name, f]));
    const oben = ob ? [{ titel: ob.titel, felder: ob.felder.map((n) => alle.get(n)).filter((f): f is Feld => !!f) }] : [];
    return [...oben, ...gruppenListe().map((g) => ({ titel: g.titel, felder: g.felder.filter((f) => !namen.has(f.name)) })).filter((g) => g.felder.length)];
  });
  const leerWert = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length);
  const kurz = (g: { titel: string; felder: Feld[] }, i: number) => {
    if (i === 0 && p.abschnitte?.oben?.kurz) return p.abschnitte.oben.kurz(p.zeile);
    const erbend = g.felder.filter((f) => f.erbt && p.modell.erben);
    if (erbend.length) {
      const n = erbend.filter((f) => !leerWert(p.zeile.werte[f.name])).length;
      const q = [...new Set(erbend.filter((f) => leerWert(p.zeile.werte[f.name])).map((f) => erbe(f)?.von).filter((x): x is string => !!x))];
      return [n ? `${n} eigene${n === 1 ? 'r Wert' : ' Werte'}` : '', q.length ? (n ? 'sonst ' : 'alles ') + q.join(' / ') : ''].filter(Boolean).join(' · ');
    }
    return g.felder.filter((f) => !leerWert(p.zeile.werte[f.name]) && f.art !== 'ja_nein' && f.art !== 'langtext').slice(0, 2).map((f) => anzeige(f, p.zeile.werte[f.name] as Wert)).filter(Boolean).join(' · ').slice(0, 60);
  };
  // eingeklappte Gruppen (modell.eingeklappt): aufgeklappt bleibt aufgeklappt – je Objektart gemerkt
  const gruppenSchluessel = (t: string) => `bp.klapp.${p.modell.name}:${t}`;
  const gruppeOffen = (t: string) => { try { return localStorage.getItem(gruppenSchluessel(t)) === '1'; } catch { return false; } };
  const klappSchluessel = (t: string) => `bp.klapp.${p.abschnitte!.schluessel}:${t}`;
  const offen = (t: string, i: number) => { try { const v = localStorage.getItem(klappSchluessel(t)); return v == null ? i === 0 : v === '1'; } catch { return i === 0; } };
  // nach Titel gezeichnet, die Felder als Teile des Modells: eine Änderung zeichnet nichts neu (Fokus und offene Abschnitte bleiben)
  const abschnittTitel = createMemo(() => abschnittListe().map((g) => g.titel), undefined, { equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]) });
  const abschnitte = () => <For each={abschnittTitel()}>{(titel, i) => {
    const g = { titel, get felder() { return abschnittListe().find((x) => x.titel === titel)?.felder ?? []; } };
    return <details class="abschnitt" data-gruppe={titel} open={untrack(() => offen(titel, i()))} onToggle={(e) => { try { localStorage.setItem(klappSchluessel(titel), e.currentTarget.open ? '1' : '0'); } catch { /* ohne Speicher */ } }}>
      {/* nur Dreieck und Titel klappen (16.12.2026: ein Klick auf den Hinweis rechts schloss den Abschnitt, der Inhalt sprang) */}
      <summary><b>{titel}</b><small class="abschnitt-kurz" onClick={(e) => e.preventDefault()}>{kurz(g, i())}</small></summary>
      <div class="feldgruppe-inhalt"><For each={g.felder}>{(f) => feldZeile(f)}</For></div>{p.einschub?.[titel]?.(p.zeile)}
    </details>;
  }}</For>;
  const angaben = () => <>
    {p.oben?.(p.zeile)}
    {/* die Gruppen in einem Kasten: im breiten Fenster zwei Spalten, die Felder wachsen nicht endlos mit (Wunsch 07.12.2026, stil.css .karte-gruppen) */}
    <Show when={!p.abschnitte}><div classList={{ 'karte-mit-seite': !!p.seite }}><Show when={p.seite}><div class="karte-seite">{p.seite!(p.zeile)}</div></Show><div class="karte-gruppen"><For each={gruppenTitel()}>{(titel) => {
      const g = { titel, get felder() { return gruppenListe().find((x) => x.titel === titel)?.felder ?? []; } };
      const felder = () => <For each={g.felder}>{(f) => feldZeile(f)}</For>;
      return <>{p.modell.eingeklappt?.includes(g.titel) && !p.gruppenAlsKarten
        ? <details class="feldgruppe" data-gruppe={g.titel} open={p.gruppe === g.titel || untrack(() => gruppeOffen(g.titel)) || undefined} onToggle={(e) => { try { localStorage.setItem(gruppenSchluessel(g.titel), e.currentTarget.open ? '1' : '0'); } catch { /* ohne Speicher */ } }}><summary>{g.titel}</summary><div class="feldgruppe-inhalt">{felder()}</div></details>
        : p.gruppenAlsKarten
          ? <Kartenrahmen label={g.titel || p.modell.titel} titel={g.titel === p.modell.titel || !g.titel ? p.kopfTitel?.(p.zeile) || p.modell.titel : g.titel}><fieldset data-gruppe={g.titel}>{felder()}</fieldset>{p.einschub?.[g.titel]?.(p.zeile)}</Kartenrahmen>
          : <fieldset data-gruppe={g.titel}><Show when={g.titel}><legend>{g.titel === p.modell.titel ? artTitelVon(p.modell, p.zeile.werte) : g.titel}</legend></Show>{felder()}</fieldset>}{p.gruppenAlsKarten ? null : p.einschub?.[g.titel]?.(p.zeile)}</>;
    }}</For></div></div></Show>
    <Show when={p.abschnitte}>{abschnitte()}</Show>
    {p.zusatz?.(p.zeile)}
    {/* Felder „nur lesen“ (z. B. Angelegt von) als schlichter Vermerk, kein Eingabefeld (05.12.2026) */}
    <For each={p.modell.felder.filter((f) => f.nurLesen && !(p.verborgen ?? []).includes(f.name) && p.zeile.werte[f.name] != null && p.zeile.werte[f.name] !== '')}>{(f) =>
      <p class="still-text klein-text karte-vermerk">{f.titel} {feldtext(f, p.zeile.werte[f.name], verweisname)}</p>}</For>
    <Show when={!darf(p.modell.name, 'schreiben')}><p class="still-text klein-text">Du kannst diese Angaben ansehen, aber nicht ändern.</p></Show>
    <Show when={schreiben() && fest(p.modell.name, p.zeile.werte)}><p class="still-text klein-text">Unterschrieben und gesperrt – Ergänzungen bitte als Nachtrag.</p></Show>
    <Show when={p.onZu && !p.modell.einzeln && darf(p.modell.name, 'loeschen') && !p.gesperrtWenn?.(p.zeile) && !fest(p.modell.name, p.zeile.werte)}>
      <div class="karte-fuss"><button class="knopf gefahr" onClick={() => loesche(p.modell, p.zeile)}>{artTitelVon(p.modell, p.zeile.werte)} löschen</button></div>
    </Show>
    <Show when={p.bestaetigen && p.onZu}>
      <Show when={frage()} fallback={<div class="fenster-knoepfe karte-bestaetigen">
        <button type="button" class="knopf" onClick={() => (schritte() ? setFrage(true) : p.onZu!())}>Abbrechen</button>
        <button type="button" class="knopf haupt" onClick={() => p.onZu!()}>OK</button></div>}>
        <VerwerfenFrage onWeiter={() => setFrage(false)} onVerwerfen={verwerfen} />
      </Show>
    </Show>
  </>;
  return (
    <Kartenrahmen label={`${p.modell.titel} ${titel()}`} ref={(el) => (karte = el)} titel={<><Objektzeichen objekt={p.modell.name} />{p.kopfTitel?.(p.zeile) || titel() || p.modell.titel}</>} onZu={p.bestaetigen ? undefined : p.onZu} heftzwecke={p.heftzwecke}
      ohneKopf={p.ohneKopf || p.gruppenAlsKarten} ohneRahmen={p.ohneRahmen || p.gruppenAlsKarten} breit={p.breit} ohneInhaltRand={p.gruppenAlsKarten} klasse={p.gruppenAlsKarten ? 'karten-seite' : undefined} schliessenZeichen={p.symbole?.schliessen}
      knoepfe={p.kopfKnoepfe}
      unterKopf={<Show when={p.blaettern && p.blaettern.anzahl > 1}>{(_) => { const b = () => p.blaettern!; return (
        <div class="karte-blaettern">
          <button class="knopf klein still" aria-label="Voriger Eintrag" disabled={b().nr <= 1} onClick={() => b().onSchritt(-1)}>‹</button>
          <span>{b().nr} von {b().anzahl}</span>
          <button class="knopf klein still" aria-label="Nächster Eintrag" disabled={b().nr >= b().anzahl} onClick={() => b().onSchritt(1)}>›</button>
        </div>); }}</Show>}
      reiter={alleReiter()}
      reiterWahl={p.onReiterGewaehlt ? Math.max(0, (alleReiter() ?? []).findIndex((r, i) => i > 0 && r.titel === p.reiterGewaehlt)) : reiter()}
      onReiterWahl={(i) => (p.onReiterGewaehlt ? p.onReiterGewaehlt(i ? alleReiter()?.[i]?.titel ?? null : null) : setReiter(i))}>
      {p.nurFelder ? nurDiese() : tabs()?.length === 1 && !reiterListe().length ? tabInhalt(tabs()![0]!)() : angaben()}
    </Kartenrahmen>
  );
}

/** Fenster zum Anlegen eines Objekts – Felder aus dem Datenmodell, auf Wunsch vorbelegt (Duplizieren). Beim Tippen zeigt es ähnliche vorhandene
 *  Einträge desselben Zusammenhangs (Wunsch 04.12.2026) mit „Öffnen“ und „Ergänzen“ – dann gibt onZu den vorhandenen mit neu = false. */
export function NeuFenster(p: { modell: ObjektModell; start: Werte; verborgen?: string[]; /** nur diese Felder, in dieser Reihenfolge (Stellschraube `neuFelder`) */ felder?: string[]; onZu: (id?: string, neu?: boolean) => void;
  /** Zeile unter dem Titel (z. B. „Erkannt aus dem Bildschirm – bitte prüfen“) und ein weiterer Knopf vor „Anlegen“ */
  unter?: string; knopf?: JSX.Element;
  /** Stellschraube: an einem ähnlichen vorhandenen „Nehmen“ statt „Öffnen“ – onZu gibt ihn mit neu = false (Auswahl eines Verweis-Felds) */
  nehmen?: boolean }) {
  // Verweise (Projekt, Version) kommen aus dem Zusammenhang über „start“ und stehen nicht im Fenster.
  const start: Werte = {};
  for (const f of p.modell.felder) start[f.name] = p.start[f.name] ?? leerwert(f);
  const [werte, setWerte] = createStore<Werte>({ ...start });   // eigene Kopie: der Store schreibt sonst in „start“, und nichts gälte als geändert
  const [fehler, setFehler] = createStore<Record<string, string | undefined>>({});
  const ok = () => {
    try {
      const sauber = pruefeWerte(p.modell, { ...werte }, true);
      const id = neueKennung();
      ausfuehren({ objekt: p.modell.name, art: 'anlegen', objektId: id, werte: sauber }, `„${objektname(p.modell, sauber) || p.modell.titel}“ anlegen`);
      p.onZu(id);
    } catch (e) {
      if (!(e instanceof Eingabefehler)) throw e;
      for (const f of p.modell.felder) setFehler(f.name, e.felder[f.name]);
    }
  };
  // ähnliche vorhandene: nur im selben Zusammenhang (z. B. LVs desselben Projekts) – Name, E-Mail und Telefon wie beim Aufräumen
  const nach = (art: Feld['art'], w: Werte) => p.modell.felder.filter((f) => f.art === art).map((f) => String(w[f.name] ?? '')).filter(Boolean);
  // verglichen wird nur ein getippter Name (Anzeigefeld als Text) – ein zusammengesetzter Ersatzname wie „Datum 04.12.2026“ wäre bei jedem Tag „ähnlich“
  const nameFeld = p.modell.felder.find((f) => f.name === p.modell.anzeigeFeld && f.art === 'text');
  const kandidat = (w: Werte) => ({ name: nameFeld ? String(w[nameFeld.name] ?? '') : '', emails: nach('email', w), telefone: nach('telefon', w) });
  const aehnlich = createMemo(() => {
    const neu = kandidat(werte);
    if (!neu.name.trim() && !neu.emails.length && !neu.telefone.length) return [];
    const imZusammenhang = lebende(p.modell.name).filter((z) => (p.verborgen ?? []).every((k) => p.start[k] == null || p.start[k] === '' || z.werte[k] === p.start[k]));
    const nachId = new Map(imZusammenhang.map((z) => [z.id, z]));
    return aehnlicheEintraege(neu, imZusammenhang.map((z) => ({ id: z.id, ...kandidat(z.werte) }))).map((a) => ({ ...a, zeile: nachId.get(a.id)! }));
  });
  // als Blase an der Eingabe, die zum Treffer geführt hat (Wunsch 07.12.2026): E-Mail bzw. Telefon, sonst der Name
  const blaseAn = () => { const g = aehnlich()[0]?.grund; if (!g) return '';
    const art = g === 'gleiche E-Mail' ? 'email' : g === 'gleiche Telefonnummer' ? 'telefon' : '';
    return (art && p.modell.felder.find((f) => f.art === art && werte[f.name])?.name) || nameFeld?.name || ''; };
  const schonDa = () => <div class="neu-aehnlich">
    <strong>Schon vorhanden – ähnlich:</strong>
    <ul><For each={aehnlich()}>{(a) => <li>
      <span class="neu-aehnlich-name">{objektname(p.modell, a.zeile.werte) || p.modell.titel}</span><small class="still-text">{a.grund}</small>
      <button type="button" class="knopf klein" title="Diesen Eintrag nehmen statt einen neuen anzulegen" onClick={() => (p.nehmen ? p.onZu(a.id, false) : imFenster(a.id))}>{p.nehmen ? 'Nehmen' : 'Öffnen'}</button>
      <Show when={darf(p.modell.name, 'schreiben')}><button type="button" class="knopf klein" title="Die Angaben von hier in die leeren Felder des vorhandenen übernehmen" onClick={() => ergaenzen(a.zeile)}>Ergänzen</button></Show>
    </li>}</For></ul>
  </div>;
  const leer = (w: unknown) => w == null || w === '' || (Array.isArray(w) && !w.length);
  // Öffnen und Ergänzen (Wunsch 07.12.2026): statt anzulegen den vorhandenen Eintrag als Popup über der Ansicht – man bleibt, wo man ist
  const imFenster = (id: string) => { const z = sicht[p.modell.name]?.[id]; p.onZu(); karteOeffnen({ objekt: p.modell.name, id, titel: `${p.modell.titel}: ${z ? objektname(p.modell, z.werte) : ''}`, okAbbrechen: true }); };
  // Ergänzen: was hier eingetragen ist, kommt in die leeren Felder des vorhandenen – ein Befehl, rückgängig wie jede Änderung
  const ergaenzen = (z: Zeile) => {
    const dazu = Object.fromEntries(p.modell.felder.filter((f) => !p.verborgen?.includes(f.name) && !leer(werte[f.name]) && werte[f.name] !== start[f.name] && leer(z.werte[f.name])).map((f) => [f.name, werte[f.name]]));
    if (!Object.keys(dazu).length) { hinweis(`„${objektname(p.modell, z.werte)}“ hat diese Angaben schon – nichts zu ergänzen.`); imFenster(z.id); return; }
    try {
      const sauber = pruefeWerte(p.modell, { ...z.werte, ...dazu }, false);
      ausfuehren({ objekt: p.modell.name, art: 'aendern', objektId: z.id, werte: Object.fromEntries(Object.keys(dazu).map((k) => [k, sauber[k]!])) }, `„${objektname(p.modell, z.werte)}“ ergänzen`);
      imFenster(z.id);
    } catch (e) {
      if (!(e instanceof Eingabefehler)) throw e;
      for (const f of p.modell.felder) setFehler(f.name, e.felder[f.name]);
    }
  };
  return (
    <Dialog titel={`${artTitelVon(p.modell, werte)} anlegen`} unter={p.unter} breit onAbbrechen={() => p.onZu()} geaendert={() => p.modell.felder.some((f) => werte[f.name] !== start[f.name])}
      knoepfe={<><button class="knopf" data-abbrechen onClick={() => p.onZu()}>Abbrechen</button>{p.knopf}<button class="knopf haupt" onClick={ok}>Anlegen</button></>}>
      <form class="raster" onSubmit={(e) => { e.preventDefault(); ok(); }}>
        <For each={(p.felder ? p.felder.flatMap((n) => p.modell.felder.find((f) => f.name === n) ?? []) : kartenFolge(p.modell.felder)).filter((f) => (f.art !== 'langtext' || f.name === p.modell.anzeigeFeld) && !f.verborgen && !p.verborgen?.includes(f.name) && !(f.gruppe && p.modell.neuOhne?.includes(f.gruppe)) && gilt(f, werte, p.modell))}>{(f) => (
          <FeldEingabe feld={f} wert={werte[f.name] ?? null} fehler={fehler[f.name]} sofort objekt={p.modell.name} zusammenhang={werte} onWert={(w) => setWerte(f.name, w)}
            blase={blaseAn() === f.name ? schonDa() : undefined} />
        )}</For>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Das Fenster zum Anlegen aus einem Verweis-Feld (Stellschraube „neuAnlegen“, baukasten/neuimfenster.ts) – einmal in der Oberfläche. */
export function NeuImFensterZeigen() {
  return <Show when={neuAuftrag()} keyed>{(a) => <NeuFenster modell={modell(a.objekt)} start={a.start} nehmen
    onZu={(id) => { setNeuAuftrag(null); if (id) a.onId(id); }} />}</Show>;
}
