// Die übliche Ansicht eines Objekts: Sie baut nichts selbst, sondern setzt die fertigen Bausteine
// in den Rahmen – Baum links, Tabelle in die Mitte, Detailkarte rechts – und verbindet sie.
import { herunterladen } from './unterbau/herunterladen';
import { anzahlMelden } from './ansichtanzahl';
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, untrack, useContext, type JSX } from 'solid-js';
import { sprungAbholen } from './sprung';
import { karteSchliessen, setOffenerEintrag } from './adresse';
import { unwrap, $RAW } from 'solid-js/store';
import { ReiterOhneWahl } from './baukasten/kartenrahmen';
import { Eingabefehler, keineVon, kopieWerte, pruefeWerte, type ObjektModell, type Wert, type Werte } from '../kern/modell';
import { enthaeltDazu, satz, werteIn } from '../kern/filterbedingung';
import { objektFilter } from './baukasten/objektfilter';
import { projektId } from './projekt';
import { Filterkaesten, Filtersuche } from './baukasten/filterkaesten';
import type { Vorlage, Zeile } from '../kern/befehl';
import { ausfuehrenMehrere, geaendert, lebende, objektname, rueckgaengig, sicht, verweisname } from './unterbau/abgleich';
import { ausdrucke, darf, neueKennung, zustand } from './unterbau/api';
import { druckOeffnen, verzeichnisDrucken } from './druckauftrag';
import type { Anpassung } from './baukasten/anpassung';
import type { Knopf } from './baukasten/menueleiste';
import { Baum, type Knoten } from './baukasten/baum';
import type { Menuepunkt } from './baukasten/kontextmenue';
import { Seitenliste } from './baukasten/seitenliste';
import { sammelfilter, type LinksFilter, type SuchArt } from '../kern/modul';
import { Schwebefenster } from './baukasten/schwebefenster';
import { Detailkarte, NeuFenster, alsFensterOeffnen, loesche, feldAendern, eigenesLoeschen } from './baukasten/detailkarte';
import { loeschAssistent } from './baukasten/loeschassistent';
import { anzeige, excelWert } from './baukasten/feld';
import { AppUmgebung, Rahmen, type RahmenSteuer } from './baukasten/rahmen';
import { Tabelle, sortieren, type ExcelBedienung, type Sortierung, type TabellenSteuer } from './baukasten/tabelle';
import { wertAusText, vergleich } from '../kern/werttext';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Kacheln, Standardkarte } from './baukasten/kacheln';
import { Auswahlleiste, auswahlAnlegen, auswahlMenue, type AuswahlBefehl } from './baukasten/auswahl';
import { feldSetzenOeffnen } from './baukasten/feldsetzen';
import { Dialog } from './baukasten/dialog';
import { spaltenFuer } from './baukasten/spalten';
import { xlsxSchreiben } from '../kern/xlsx';
import { hinweis } from './unterbau/meldungen';
import { handy, handystufe } from './unterbau/geraet';
import { heuteIso } from '../kern/datum';
import { holen, holenText, merken, merkenText } from './unterbau/speicher';

const TRENNER = '\u0001';

export function ObjektAnsicht(p: {
  schluessel: string; modell: ObjektModell; baum?: string[]; anpassung?: Anpassung;
  baumZiehen?: boolean;          // Stellschraube: Zeilen auf einen Ast des Baums ziehen setzt dessen Werte (wie bisher im Wiki: Kapitel)
  linksFilter?: LinksFilter[];   // links Filter in Abschnitten statt des Baums
  suchArten?: SuchArt[];   // weitere Arten der Filterbedingung, nur über das Suchfeld
  fest?: () => Werte;            // Zusammenhang: nur Einträge mit diesen Werten (Projekt, Version); neue bekommen sie
  unterMenue?: JSX.Element;      // z. B. die Dialoge der Versionen
  linksOben?: () => JSX.Element; // oben in der Gliederung, z. B. die Auswahl der Version
  nebenSuche?: () => JSX.Element; // Stellschraube: neben dem Suchfeld, z. B. „Dieses Projekt · Alle Projekte“ (Wunsch 18.12.2026 – oben links ließ es die Gliederung springen)
}) {
  const m = p.modell;
  const a = p.anpassung ?? {};
  // Spaltensätze der Tabelle (Stellschraube tabelle.saetze): der gewählte Reiter, je Ansicht gemerkt
  const satzSchluessel = `bp_spaltensatz_${p.schluessel}`;
  const [satzId, setSatzId] = createSignal<string>(holenText(satzSchluessel));
  const spSatz = () => (a.tabelle?.saetze?.length ? a.tabelle.saetze.find((x) => x.id === satzId()) ?? a.tabelle.saetze[0] : undefined);
  const satzWaehlen = (id: string) => { setSatzId(id); merkenText(satzSchluessel, id); };
  const app = useContext(AppUmgebung);
  const baumFelder = (p.baum ?? []).map((n) => m.felder.find((f) => f.name === n)!);
  // Sammelfilter links: die Filter der Ansicht – oder, wo sie keine nennt, je Auswahl-/Verweisfeld der Liste einer (UND, ODER, NICHT)
  const lfs: LinksFilter[] = p.linksFilter ?? sammelfilter(m, [...Object.keys(p.fest?.() ?? {}), ...Object.keys(a.fest?.() ?? {}), ...(p.baum ?? [])]);
  const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);
  const [ast, setAst] = createSignal('');            // gewählter Knoten im Baum ('' = alle)
  const [dazuText, setDazuText] = createSignal('');   // „Filter hinzufügen“ links: Vorschläge nach Art; Enter nimmt auch Unvollständiges als „enthält“   // Filterbedingung (links und Vorschläge im Suchfeld): UND, ODER, NICHT
  const [neu, setNeu] = createSignal<Werte | null>(null);
  const [mitteKnoepfe, setMitteKnoepfe] = createSignal<Knopf[]>([]);   // Befehle einer eigenen Mitte
  const [reihe, setReihe] = createSignal<string[] | null>(null);   // Reihenfolge, die Tabelle oder eigene Mitte (Balkenplan) gerade zeigen
  // Tabelle oder Kacheln – nur, wo das Modul Kacheln einstellt; gemerkt je Objektart, am Handy zuerst Kacheln
  const FORM = `bp.form.${m.name}`;
  // Sortierung je Ansicht – Tabelle und Kacheln gemeinsam (wie im bisherigen Bauportal), je Gerät gemerkt
  const SORT = `bp.sort.${p.schluessel}`;
  const [sort, setSortRoh] = createSignal<Sortierung>(holen<Sortierung | null>(SORT, null) ?? { feld: m.sortierFeld ?? m.anzeigeFeld, ab: false });
  const setSort = (x: Sortierung) => { setSortRoh(x); merken(SORT, x); };
  const [kacheln, setKacheln] = createSignal(!!a.kachel && (() => { try { const x = localStorage.getItem(FORM); return x ? x === 'kacheln' : !!a.kachelnZuerst || handy(); } catch { return false; } })());
  // Am Handy immer Karten (Entscheidung 29.11.2026): ohne eigene Kachel des Moduls die Standardkarte aus dem Beipackzettel
  const listenKarte = (z: Zeile) => <Standardkarte titel={objektname(m, z.werte)} zeilen={kartenFelder()
    .map((f) => { const w = roh(z).werte, e = f.einheit ? m.felder.find((x) => x.name === f.einheit) : undefined, text = anzeige(f, w[f.name]); return { titel: f.titel, text: text && e ? `${text} ${anzeige(e, w[e.name])}`.trim() : text }; }).filter((x) => x.text).slice(0, 4)} />;
  const kartenFelder = () => a.karteFelder?.flatMap((n) => m.felder.find((f) => f.name === n) ?? []) ?? spaltenFuer(m).sichtbare().filter((f) => f.name !== m.anzeigeFeld);
  const kachelInhalt = () => a.kachel ?? (handy() ? listenKarte : undefined);
  const alsKarten = () => !!kachelInhalt() && (handy() || kacheln());
  const formWechseln = () => { setKacheln(!kacheln()); merkenText(FORM, kacheln() ? 'kacheln' : 'tabelle'); };
  let rahmen!: RahmenSteuer, tabelle!: TabellenSteuer, suchfeld!: HTMLInputElement, wurzel!: HTMLDivElement;

  const fest = (): Werte => ({ ...p.fest?.(), ...a.fest?.() });
  // Listen hängen am Zähler der Objektart, nicht an jedem Feld jeder Zeile (siehe abgleich.ts) – gelesen wird ohne Abhören.
  const roh = (z: Zeile) => unwrap(z);
  const lebend = createMemo(() => {
    geaendert(m.name); a.nurFolgt?.();
    const f = Object.entries(fest());
    return untrack(() => Object.values(sicht[m.name] ?? {}).filter((z) => { const r = roh(z); return !r.geloescht && f.every(([k, w]) => (r.werte[k] ?? null) === w) && (!a.nur || a.nur(r.werte)); }));   // null = leer (auch, wenn das Feld fehlt)
  });
  // Neu im gewählten Ast des Baums: bekommt dessen Werte (z. B. eine neue Position im gewählten LV) – abgelesen an einem Eintrag dort
  const werteDesAsts = (id: string): Werte => {
    if (!id) return {};
    const soll = id.slice(2), tiefe = soll.split(TRENNER).length, z = lebend().find((x) => pfad(x, tiefe) === soll);
    return z ? Object.fromEntries(baumFelder.slice(0, tiefe).map((f) => [f.name, roh(z).werte[f.name] ?? null])) : {};
  };
  const ausAst = (): Werte => werteDesAsts(ast());
  // Drag & Drop in den Baum (Stellschraube baumZiehen): die gezogenen Zeilen (die markierten, sonst die eine) bekommen die Werte des Asts
  const baumZiehen = !!p.baumZiehen && baumFelder.length > 0 && darf(m.name, 'schreiben');
  let gezogen: string[] = [];
  const zeileZiehen = (z: Zeile, e: DragEvent) => {
    gezogen = auswahl?.hat(z.id) ? [...auswahl.ids()] : [z.id];
    e.dataTransfer?.setData('text/plain', gezogen.map((id) => verweisname(m.name, id)).join('\n')); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    addEventListener('dragend', () => { gezogen = []; }, { once: true });
  };
  const inAstLegen = (id: string) => {
    const w = werteDesAsts(id), ids = gezogen.filter((x) => baumFelder.some((f) => (sicht[m.name]?.[x]?.werte[f.name] ?? null) !== (w[f.name] ?? null)));
    gezogen = [];
    if (ids.length) ausfuehrenMehrere(ids.map((x) => ({ objekt: m.name, art: 'aendern' as const, objektId: x, werte: w })), `${ids.length === 1 ? verweisname(m.name, ids[0]!) : `${ids.length} ${m.titelMehrzahl}`} → ${Object.values(w).map((v) => String(v ?? '–')).join(' · ')}`);
  };
  // Neue Einträge übernehmen auch den Filter links, wo er genau einen Wert hat (wie im bisherigen Bauportal: Art und Gewerk vorbelegt)
  const ausFilter = (): Werte => Object.fromEntries(lfs.flatMap((lf, nr) => { const w = lf.feld ? werteIn(bed(), `l${nr}`) : []; return w.length === 1 ? [[lf.feld!, w[0]!]] : []; }));
  const neuStart = (werte: Werte = {}) => {
    a.vorNeu?.(); const da = { ...ausFilter(), ...ausAst(), ...werte, ...fest() }, start = { ...(a.neuVorgabe?.(lebend(), da, karte()) ?? {}), ...da };
    if (!a.neuSofort) { setNeu(start); return; }
    const id = neueKennung();
    ausfuehrenMehrere([{ objekt: m.name, art: 'anlegen', objektId: id, werte: start }], `${a.neuTitel ?? m.titel} anlegen`);
    setGewaehlt(id); rahmen.detailsZeigen(); a.nachNeu?.(id);
  };
  const pfad = (z: Zeile, tiefe: number) => baumFelder.slice(0, tiefe).map((f) => anzeige(f, roh(z).werte[f.name])).join(TRENNER);
  // ---------- Filter (Baustein Objektfilter): Abschnitte links, Suchfeld, Spaltenköpfe ----------
  // die Kennungen der lebenden Einträge – ein Wert je Datenstand (die Vorschläge der Suche zählen nur neu, wenn er sich ändert)
  const lebendIds = createMemo(() => lebend().map((z) => z.id));
  const filter = objektFilter({ schluessel: p.schluessel, modell: m, lfs, suchArten: p.suchArten, lebend, projektId });
  const { suche, setSuche, bed, setBed, arten, nimm, entwurf, setEntwurf, wirksam, spalteFest, linksAbschnitte, linksAn, linksNicht, linksWahl } = filter;
  const gefiltert = createMemo(() => filter.filtern(lebend()));
  // Baum: Gliederung nach den Feldern, die der Beipackzettel nennt – mit Anzahl je Knoten. Aus den gefilterten Einträgen (Wunsch 21.12.2026):
  // mit Filter fallen Äste ohne Treffer weg – „außen“ zeigt keine Innenwände und unter „Decke“ nur Geschosse mit Außendecke.
  const knoten = createMemo((): Knoten[] => {
    const ebene = (zeilen: Zeile[], tiefe: number, vor: string): Knoten[] => {
      if (tiefe >= baumFelder.length) return [];
      const f = baumFelder[tiefe]!;
      const gruppen = new Map<string, Zeile[]>();
      for (const z of zeilen) { const w = anzeige(f, roh(z).werte[f.name]); (gruppen.get(w) ?? gruppen.set(w, []).get(w)!).push(z); }
      return [...gruppen.entries()].sort((x, y) => (x[0] === '' ? 1 : y[0] === '' ? -1 : vergleich.compare(x[0], y[0]))).map(([w, l]) => {
        const id = vor + w;
        return { id: 'k' + TRENNER + id, titel: w || `ohne ${f.titel}`, anzahl: l.length, kinder: ebene(l, tiefe + 1, id + TRENNER) };
      });
    };
    return [{ id: '', titel: `Alle ${m.titelMehrzahl}`, anzahl: gefiltert().length, kinder: ebene(gefiltert(), 0, '') }];
  });
  const zeilen = createMemo(() => {
    let l = gefiltert();
    if (ast()) { const soll = ast().slice(2); const tiefe = soll.split(TRENNER).length; l = l.filter((z) => pfad(z, tiefe) === soll); }
    return l;
  });
  // Rechenspalten (Stellschraube rechenSpalten): nur die Tabelle bekommt die Felder und die Zeilen mit ihren Werten
  const mTabelle: ObjektModell = a.rechenSpalten ? { ...m, felder: [...m.felder, ...a.rechenSpalten.map((r) => ({ nurLesen: true, ...r.feld }))] } : m;
  // dieselbe Zeile bleibt dasselbe Objekt, solange sich weder der Eintrag noch seine Rechenwerte ändern – sonst zeichnete die Tabelle bei
  // jeder Änderung alle Zeilen neu und eine angefangene Eingabe in der Zelle ginge verloren (Fehler 16.12.2026)
  const vorige = new Map<string, { z: Zeile; w: Wert[]; aus: Zeile }>();
  const tabellenZeilen = createMemo(() => {
    if (!a.rechenSpalten) return zeilen();
    const l = zeilen().map((z) => {
      const w = a.rechenSpalten!.map((r) => r.wert(z)), v = vorige.get(z.id);
      if (v && v.z === z && v.w.every((x, i) => x === w[i])) return v.aus;
      // liest durch auf den Eintrag (bleibt aktuell), nur die Rechenwerte kommen dazu
      const extra = Object.fromEntries(a.rechenSpalten!.map((r, i) => [r.feld.name, w[i]!]));
      const werte = new Proxy(z.werte, { get: (t, k) => (typeof k === 'string' && k in extra ? extra[k] : Reflect.get(t, k)),
        has: (t, k) => k in extra || Reflect.has(t, k), ownKeys: (t) => [...new Set([...Reflect.ownKeys(t), ...Object.keys(extra)])],
        getOwnPropertyDescriptor: (t, k) => (typeof k === 'string' && k in extra ? { value: extra[k], enumerable: true, configurable: true } : Reflect.getOwnPropertyDescriptor(t, k)) });
      // die Tabelle sortiert auf den rohen Daten (unwrap) – auch dort mit den Rechenwerten
      const r = unwrap(z), roh = { ...r, werte: Object.assign(Object.create(r.werte) as Zeile['werte'], extra) };   // Rechenwerte vorn, der Rest liest durch
      const aus = new Proxy(z, { get: (t, k) => (k === 'werte' ? werte : k === $RAW ? roh : Reflect.get(t, k)) });
      vorige.set(z.id, { z, w, aus }); return aus;
    });
    return l;
  });
  // Kacheln in derselben Sortierung wie die Tabelle – danach blättert auch die Karte
  const kachelZeilen = createMemo(() => sortieren(zeilen(), m, sort()));
  // Die Karte zeigt nur, was zum Zusammenhang gehört: nach dem Wechsel von Projekt oder Version bleibt keine fremde Karte stehen.
  const karte = createMemo(() => { const id = gewaehlt(); return id ? lebend().find((z) => z.id === id) : undefined; });

  // Sprung aus der Suche über alles: den Eintrag wählen und die Karte zeigen
  // Stellschraube anzahlLinks: die Zahl der Einträge hinter der Ansicht in der Liste links (wie bisher „Planversandliste 7“)
  if (a.anzahlLinks) createEffect(() => anzahlMelden(p.schluessel.replace(/\.alle$/, ''), lebend().length));
  // anderes Projekt (feste Werte gewechselt): ein Eintrag, der nicht mehr dazugehört, ist nicht mehr gewählt (Fehler 15.12.2026 – das Bautagebuch
  // zeigte nach dem Projektwechsel den Bericht des vorigen Projekts, die Berichtswahl am Handy blieb leer)
  createEffect(on(() => JSON.stringify(fest()), () => { const id = untrack(gewaehlt); if (id && !lebend().some((z) => z.id === id)) setGewaehlt(null); }, { defer: true }));
  createEffect(() => { const s = sprungAbholen(m.name); if (s) { setGewaehlt(s.id); if (!s.still) queueMicrotask(() => rahmen.detailsZeigen()); } });
  // Browser-Zurück (07.12.2026): der offene Eintrag ist ein Schritt im Verlauf; zurück zu „ohne Eintrag“ schließt die Karte
  {
    createEffect(() => { const id = gewaehlt(); setOffenerEintrag(id ? { objekt: m.name, id } : null); });
    createEffect(on(karteSchliessen, () => setGewaehlt(null), { defer: true }));
    onCleanup(() => setOffenerEintrag(null));
  }
  // Doppelklick wie im bisherigen Bauportal: der Eintrag öffnet sich im frei beweglichen Fenster
  const [schwebend, setSchwebend] = createSignal<string | null>(null);
  const schwebZeile = createMemo(() => { const id = schwebend(); return id ? lebend().find((z) => z.id === id) : undefined; });
  const insErsteFeld = () => { rahmen.detailsZeigen(); queueMicrotask(() => wurzel.querySelector<HTMLElement>('.karte input:not([readonly]), .karte textarea')?.focus()); };
  const duplizieren = (z: Zeile) => {
    const werte = kopieWerte(m, z.werte);
    werte[m.anzeigeFeld] = `${z.werte[m.anzeigeFeld]} (Kopie)`;
    neuStart(werte);
  };
  // ---------- Bedienung wie in Excel (Stellschraube tabelle.excel): Zellen schreiben, einfügen, ausfüllen – je Aktion ein Schritt ----------
  const ausTexten = (texte: Record<string, string>): { werte: Werte; falsch: string[] } => {
    const werte: Werte = {}, falsch: string[] = [];
    for (const [n, t] of Object.entries(texte)) { const f = m.felder.find((x) => x.name === n); if (!f) continue; const w = wertAusText(f, t); if (w === undefined) falsch.push(f.titel); else werte[n] = w; }
    return { werte, falsch };
  };
  const excelBedienung = (): ExcelBedienung | undefined => (!a.tabelle?.excel || !darf(m.name, 'schreiben') ? undefined : {
    onZellen: (aenderungen, titel) => {
      const je = new Map<string, { z: Zeile; texte: Record<string, string> }>();
      for (const x of aenderungen) { const e = je.get(x.z.id) ?? { z: x.z, texte: {} }; e.texte[x.f.name] = x.text; je.set(x.z.id, e); }
      const befehle: Vorlage[] = [], falsch = new Set<string>();
      for (const { z, texte } of je.values()) {
        const r = ausTexten(texte); r.falsch.forEach((f) => falsch.add(f));
        try {
          const sauber = pruefeWerte(m, r.werte, false);
          const anders = Object.fromEntries(Object.entries(sauber).filter(([n, w]) => (w ?? '') !== (z.werte[n] ?? '')));
          if (Object.keys(anders).length) befehle.push({ objekt: m.name, art: 'aendern', objektId: z.id, werte: anders });
        } catch (e) { if (e instanceof Eingabefehler) Object.keys(e.felder).forEach((n) => falsch.add(m.felder.find((f) => f.name === n)?.titel ?? n)); else throw e; }
      }
      if (befehle.length) ausfuehrenMehrere(befehle, `${titel} (${befehle.length} ${befehle.length === 1 ? 'Zeile' : 'Zeilen'})`);
      if (falsch.size) hinweis(`Nicht übernommen, weil der Wert nicht passt: ${[...falsch].join(', ')}.`, { art: 'fehler' });
    },
    onNeueZeilen: (zeilen) => {
      a.vorNeu?.();
      const befehle: Vorlage[] = [];
      for (const texte of zeilen) { const r = ausTexten(texte); befehle.push({ objekt: m.name, art: 'anlegen', objektId: neueKennung(), werte: { ...r.werte, ...fest() } }); }
      ausfuehrenMehrere(befehle, `${befehle.length} ${befehle.length === 1 ? 'Zeile' : 'Zeilen'} eingefügt`);
    },
    onZeileEinfuegen: (nach) => {
      a.vorNeu?.();
      const id = neueKennung(), da = { ...fest() };
      ausfuehrenMehrere([{ objekt: m.name, art: 'anlegen', objektId: id, werte: { ...(a.neuVorgabe?.(nach ? [nach] : lebend(), da, nach) ?? {}), ...da } }], `${m.titel} einfügen`);
      setGewaehlt(id);
    },
    onDuplizieren: (ids) => {
      const befehle: Vorlage[] = ids.map((id) => ({ objekt: m.name, art: 'anlegen' as const, objektId: neueKennung(),
        werte: { ...(a.neuVorgabe?.(lebend(), fest()) ?? {}), ...kopieWerte(m, roh(lebend().find((z) => z.id === id)!).werte) } }));
      ausfuehrenMehrere(befehle, `${ids.length} ${ids.length === 1 ? 'Zeile' : 'Zeilen'} duplizieren`);
    },
    onZeilenLoeschen: darfLoeschen() ? (ids) => { ausfuehrenMehrere(ids.map((id) => ({ objekt: m.name, art: 'loeschen' as const, objektId: id })), `${ids.length} ${ids.length === 1 ? 'Zeile' : 'Zeilen'} löschen`);
      hinweis(`${ids.length} ${ids.length === 1 ? 'Zeile' : 'Zeilen'} gelöscht.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); } : undefined,
  });
  let mitteNeu: (() => void) | undefined;   // wie die eigene Mitte neu anlegt, falls sie das selbst regelt
  // Mehrere wählen (Haken bzw. Strg-Klick, Leiste unten) – auch in einer eigenen Mitte (z. B. Strg-Klick im 3D-Modell), sie bekommt die Auswahl mit
  const mitAuswahl = !!a.auswahl || (!m.einzeln && darf(m.name, 'schreiben'));
  const auswahl = mitAuswahl ? auswahlAnlegen() : undefined;
  /** Suchfeld mit Zähler – oben in der Menüleiste, mit „sucheInMitte“ dort, wo die Mitte es hinstellt (z. B. über dem Leistungskatalog) */
  const Suchfeld = () => <>
          <Show when={arten().length} fallback={
            <input ref={suchfeld} class="suche" type="search" placeholder={`${m.titelMehrzahl} durchsuchen`} aria-label="Suchen" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)}
              onKeyDown={(e) => { if ((e.key === 'ArrowDown' || e.key === 'Enter') && tabelle && !alsKarten()) { e.preventDefault(); tabelle.fokus(); tabelle.ersteWaehlen(); } }} />}>
            <Filtersuche ref={(el) => (suchfeld = el)} text={suche()} onText={setSuche} arten={arten()} ids={lebendIds} onNehmen={nimm} platzhalter={`${m.titelMehrzahl} durchsuchen und filtern`}
              onWeiter={() => { if (tabelle && !alsKarten()) { tabelle.fokus(); tabelle.ersteWaehlen(); } }} />
          </Show>
          {p.nebenSuche?.()}
          <span class="zaehler">{zeilen().length === lebend().length ? `${lebend().length} ${lebend().length === 1 ? m.titel : m.titelMehrzahl}` : `${zeilen().length} von ${lebend().length}`}</span>
  </>;
  const mitteP = { suchfeld: Suchfeld, auswahl, alle: lebend, zeilen, fest, gewaehlt, onWahl: setGewaehlt, onOeffnen: insErsteFeld, setReihe, setKnoepfe: setMitteKnoepfe, setNeu: (f: () => void) => { mitteNeu = f; }, detailsZeigen: () => rahmen.detailsZeigen() };
  // Blättern in der Karte: in der Reihenfolge, die die Mitte gerade zeigt
  const blaettern = () => {
    const ids = (!alsKarten() && reihe()) || kachelZeilen().map((z) => z.id);
    const i = ids.indexOf(gewaehlt() ?? '');
    return i < 0 ? undefined : { nr: i + 1, anzahl: ids.length, onSchritt: (s: -1 | 1) => { const n = ids[i + s]; if (n) setGewaehlt(n); } };
  };
  const darfLoeschen = () => darf(m.name, 'loeschen') && !m.einzeln;
  // ---------- Mehrere wählen (nur wo das Modul Befehle dafür einstellt) ----------
  // Von Haus aus in jeder Liste, die man ändern darf: Haken, Leiste unten mit „Gemeinsam bearbeiten …“ und Excel
  const reiheJetzt = () => ((!alsKarten() && reihe()) || kachelZeilen().map((z) => z.id));
  /** Statt der Tabelle steht die eigene Seite für „noch nichts da“ (Stellschraube leer) – dann gibt es auch nichts auszugeben. */
  const leerSeite = () => !!a.leer && !lebend().length;
  // Excel: eine echte .xlsx (Zahlen und Daten rechnen in Excel weiter), Name wie die Liste mit Datum
  const excelSpeichern = (zeilen: (string | number | Date | null)[][]) =>
    herunterladen(new Blob([xlsxSchreiben(zeilen, m.titelMehrzahl)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${m.titelMehrzahl} ${heuteIso()}.xlsx`);
  const excel = (ids: string[]) => {
    const menge = new Set(ids);
    const zeilen = tabelle && !alsKarten() ? tabelle.alsZeilen(menge) : (() => { const sp = spaltenFuer(m).sichtbare(); return [sp.map((f) => f.titel), ...lebend().filter((z) => menge.has(z.id)).map((z) => sp.map((f) => excelWert(f, roh(z).werte[f.name])))]; })();
    excelSpeichern(zeilen);
  };
  // Verwendet = ein anderes Objekt verweist darauf (außer eigenen Unterzeilen wie den Kontaktwegen, deren Verweis verborgen ist)
  const verwendet = (ids: string[]) => {
    const menge = new Set(ids), da = new Set<string>();
    for (const x of zustand()!.module.flatMap((mo) => mo.objekte)) for (const f of x.felder.filter((f) => f.art === 'verweis' && f.ziel === m.name && !f.verborgen))
      for (const z of lebende(x.name)) { const v = String(z.werte[f.name] ?? ''); if (menge.has(v)) da.add(v); }
    return da;
  };
  const [wegFrage, setWegFrage] = createSignal<{ frei: string[]; bleiben: number } | null>(null);
  const papierkorb: AuswahlBefehl = { titel: 'In den Papierkorb', gefahr: true, gesperrt: () => (darfLoeschen() ? undefined : 'Dazu fehlt dir das Recht'),
    tun: (ids) => { const v = verwendet(ids), frei = ids.filter((i) => !v.has(i)); if (!frei.length) { hinweis(`Alle gewählten ${m.titelMehrzahl} werden verwendet – nichts gelöscht.`); return; } setWegFrage({ frei, bleiben: ids.length - frei.length }); } };
  const wegLegen = (frei: string[]) => {
    setWegFrage(null);
    ausfuehrenMehrere(frei.map((id) => ({ objekt: m.name, art: 'loeschen' as const, objektId: id })), `${frei.length} ${frei.length === 1 ? m.titel : m.titelMehrzahl} in den Papierkorb`);
    frei.forEach((id) => auswahl?.ids().has(id) && auswahl.umschalten(id));
    hinweis(`${frei.length} ${frei.length === 1 ? m.titel : m.titelMehrzahl} im Papierkorb.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  // Verzeichnis drucken (wo das Modul eins hat): die gefilterte Liste in ihrer Reihenfolge oder die Auswahl – oben steht, welche es sind
  const verzeichnis = () => ausdrucke(m.name).find((x) => x.verzeichnis);
  const filterText = () => {
    const ar = arten(), teile = [
      ...(wirksam().gruppen.length ? [satz(wirksam(), (k) => ar.find((x) => x.key === k)?.titel ?? k, (k, w) => ar.find((x) => x.key === k)?.wertTitel?.(w) ?? w)] : []),
      ...(suche().trim() ? [`Text „${suche().trim()}“`] : []),
    ];
    return teile.length ? teile.join(' · ') : `alle ${m.titelMehrzahl}`;
  };
  // Im Fenster wählbar: die Auswahl (wenn eine da ist), die gefilterte Liste, alle
  const drucken = (ids?: string[]) => {
    const v = verzeichnis(); if (!v) return;
    const gewaehlt = ids ?? (auswahl?.anzahl() ? reiheJetzt().filter((id) => auswahl.hat(id)) : undefined);
    const gefiltert = reiheJetzt(), alle = [...lebend()].sort((x, y) => String(x.werte[m.anzeigeFeld] ?? '').localeCompare(String(y.werte[m.anzeigeFeld] ?? ''), 'de')).map((z) => z.id);
    verzeichnisDrucken(v.id, [
      ...(gewaehlt?.length ? [{ titel: 'Die Auswahl', ids: gewaehlt, filter: `Auswahl (${gewaehlt.length})` }] : []),
      ...(gefiltert.length !== alle.length ? [{ titel: 'Die gefilterte Liste', ids: gefiltert, filter: filterText() }] : []),
      { titel: `Alle ${m.titelMehrzahl}`, ids: alle, filter: '' },
    ]);
  };
  // Einzelausdruck (z. B. Tagesbericht): die gewählten Einträge nacheinander in einem PDF
  const einzeln = () => ausdrucke(m.name).find((x) => !x.verzeichnis);
  const hilfen = () => ({ excel, drucken: verzeichnis() ? (ids: string[]) => drucken(ids) : undefined,
    einzelnDrucken: einzeln() ? (ids: string[]) => druckOeffnen(einzeln()!.id, ids[0]!, ids) : undefined, aendern: (ids: string[]) => feldSetzenOeffnen(m.name, ids, Object.keys(fest()), 'gewählt') });
  const standard = (h: ReturnType<typeof hilfen>): AuswahlBefehl[] => [{ titel: 'Gemeinsam bearbeiten …', tun: h.aendern }, { titel: 'Excel', tun: h.excel },
    ...(h.einzelnDrucken ? [{ titel: 'Drucken', tun: h.einzelnDrucken }] : [])];
  // rechte Maustaste auf einer Zeile oder Kachel – überall dasselbe Menü
  const zeilenMenue = (z: Zeile): Menuepunkt[] => [
    { titel: 'Öffnen', tun: insErsteFeld },
    { titel: 'Als Fenster öffnen', tun: () => alsFensterOeffnen(m, z.id) },
    ...(a.zeilenMenue?.(z) ?? []),
    ...(darf(m.name, 'schreiben') ? [{ titel: 'Duplizieren …', tun: () => duplizieren(z) }] : []),
    ...(darfLoeschen() ? [{ titel: 'Löschen', gefahr: true, tun: () => loesche(m, z) }] : []),
  ];
  // rechte Maustaste auf einem Knoten der Gliederung (wie bisher): zeigen, hier anlegen, alle hier wählen, gemeinsam bearbeiten, Excel, Drucken
  const imKnoten = (id: string) => { const l = filter.filtern(lebend()); if (!id) return sortieren(l, m, sort()).map((z) => z.id);
    const soll = id.slice(2), tiefe = soll.split(TRENNER).length; return sortieren(l.filter((z) => pfad(z, tiefe) === soll), m, sort()).map((z) => z.id); };
  const knotenMenue = (k: Knoten): Menuepunkt[] => {
    const ids = imKnoten(k.id), h = hilfen(), da = ids.length > 0;
    return [{ titel: 'Anzeigen', tun: () => setAst(k.id) },
      ...(!a.ohneNeu && darf(m.name, 'schreiben') ? [{ titel: `Neu hier: ${a.neuTitel ?? m.titel} …`, tun: () => { setAst(k.id); neuStart(); } }] : []),
      ...(auswahl ? [{ titel: `Alle hier wählen (${ids.length})`, gesperrt: !da, tun: () => auswahl.alle(ids, true) }] : []),
      ...(auswahl && darf(m.name, 'schreiben') ? [{ titel: 'Gemeinsam bearbeiten …', gesperrt: !da, tun: () => h.aendern(ids) }] : []),
      { titel: 'Excel', gesperrt: !da, tun: () => h.excel(ids) },
      ...(h.drucken ? [{ titel: 'Drucken …', gesperrt: !da, tun: () => h.drucken!(ids) }] : [])];
  };
  const auswahlBefehle = (): AuswahlBefehl[] => (auswahl ? [...(a.auswahl ?? standard)(hilfen()), papierkorb] : []);
  // Am Handy erscheinen die Haken erst, wenn etwas gewählt ist (lange tippen)
  if (auswahl) { createEffect(() => document.documentElement.classList.toggle('auswahl-an', auswahl.anzahl() > 0)); onCleanup(() => document.documentElement.classList.remove('auswahl-an')); }
  // Gelöschte fallen aus der Auswahl
  if (auswahl) createEffect(() => { const da = new Set(lebend().map((z) => z.id)); untrack(() => { for (const id of auswahl.ids()) if (!da.has(id)) auswahl.umschalten(id); }); });
  // der Knopf zum Anlegen, wie er in der Menüleiste heißt (eigener Hauptknopf des Moduls, sonst „Neu“ mit dem Titel) – am Handy das ＋ unten
  const neuKnopf = () => (a.ohneNeu ? a.knoepfe?.(fest()).find((k) => k.haupt)?.titel : darf(m.name, 'schreiben') ? `+ ${a.neuTitel ?? m.titel}` : undefined);
  const ohnePlus = () => handy() && !['voll', 'eigen'].includes(handystufe());   // am Handy nur zum Ansehen: kein ＋, also auch kein Hinweis darauf
  const leer = () => lebend().length ? 'Kein Treffer für diese Auswahl.' : `Noch ${keineVon(m)}.${neuKnopf() && !ohnePlus() ? ` Mit ${handy() ? '＋ unten' : `„${neuKnopf()}“`} legst du den ersten Eintrag an.` : ''}`;

  // weitere Reiter rechts neben „Details“ (Stellschraube detailsReiter): mit gewähltem Eintrag stehen sie an seiner Karte (wie ihre eigenen Reiter),
  // ohne Wahl am Hinweis „Details“ – nie zwei Karten ineinander. Am Handy sind Details ein eigener Schritt: dort nur mit Wahl oder gewünschtem Reiter.
  const hinweisRechts = a.detailsHinweis ?? `${a.mitte ? 'Einen Eintrag' : 'Eine Zeile'} anklicken – hier stehen dann alle Angaben, direkt änderbar.`;
  const reiterRechts = a.detailsReiter?.(mitteP);
  if (reiterRechts) createEffect(on(gewaehlt, (g) => { if (g) reiterRechts.onWahl(null); }, { defer: true }));
  const hinweisMitReitern = () => <ReiterOhneWahl hinweis={hinweisRechts} r={reiterRechts!} heftzwecke={rahmen.heftzweckeRechts()} schmal={handy()} />;
  // die Karte, die rechts steht (eine Ansicht mit eigenen Details kann sie mitbenutzen)
  const standardKarte = () => <Show when={karte()}>{(z) => <Detailkarte modell={m} zeile={z()} blaettern={blaettern()} onZu={() => setGewaehlt(null)} heftzwecke={rahmen.heftzweckeRechts()} zusatz={a.kartenZusatz} oben={a.kartenOben} seite={a.kartenSeite} einschub={a.kartenEinschub} gesperrtWenn={a.kartenGesperrt} reiter={reiterRechts ? (z) => [...(a.kartenReiter?.(z) ?? []), ...reiterRechts.reiter] : a.kartenReiter} angabenTitel={a.kartenAngabenTitel}
    reiterGewaehlt={reiterRechts?.wahl()} onReiterGewaehlt={reiterRechts?.onWahl} verborgen={Object.keys(fest())} />}</Show>;
  return (
    <div class="ansicht" ref={wurzel} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && (e.target as HTMLElement).closest('.karte')) { e.preventDefault(); tabelle?.fokus(); } }}>
      <Rahmen schluessel={p.schluessel} breiteJe={a.breiteJeApp ? p.schluessel.split('.')[0] : undefined} rechtsWerk={a.rechtsBreite} steuer={(s) => (rahmen = s)}
        kopf={a.kopf?.(mitteP)}
        abfolge={(() => { const f = a.abfolge?.(mitteP, app?.aktiv() ?? ''); return f ? { schritte: f.schritte, aktiv: f.stand, hier: f.hier, onWahl: app?.onReiter } : undefined; })()}
        knoepfe={[
          ...(darf(m.name, 'schreiben') && !a.ohneNeu ? [{ titel: a.neuTitel ?? m.titel, zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: () => (a.mitte && mitteNeu ? mitteNeu() : neuStart()) }] : []),
          ...(a.knoepfe?.(fest(), auswahl) ?? []),
          ...(a.mitte ? mitteKnoepfe() : []),
          // Löschen … (Wunsch 17.12.2026: überall oben rechts) – der gewählte Eintrag im Löschassistenten (mit allem, was daran hängt), außer die Ansicht hat ein eigenes
          // (Gruppe Kette oder ein eigener Löschen-Knopf wie im Bautagebuch – sonst stand Löschen doppelt im Menü)
          ...(karte() && darfLoeschen() && ![...(a.knoepfe?.(fest(), auswahl) ?? []), ...(a.mitte ? mitteKnoepfe() : [])].some((k) => k.gruppe === 'Kette' || k.zeichen === 'loeschen')
            ? [{ titel: 'Löschen …', zeichen: 'loeschen', gruppe: 'Kette', rot: true, rechts: true, tun: () => { const z = karte()!; if (eigenesLoeschen[m.name]) eigenesLoeschen[m.name]!(z); else loeschAssistent({ objekt: m.name, id: z.id }); } }] : []),
          ...(a.kachel && !a.mitte && !handy() ? [{ titel: 'Karten', zeichen: 'kacheln', gruppe: 'Ansicht', an: kacheln(), tun: () => { if (!kacheln()) formWechseln(); } },
            { titel: 'Tabelle', zeichen: 'tabelle', gruppe: 'Ansicht', an: !kacheln(), tun: () => { if (kacheln()) formWechseln(); } }] : []),
          // Spalten wählen: Rechtsklick auf den Tabellenkopf (kein eigener Knopf – Entscheidung 27.11.2026)
          ...(a.mitte || alsKarten() || leerSeite() ? [] : [{ titel: 'Excel', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => excelSpeichern(tabelle.alsZeilen()) }]),
          ...(verzeichnis() && !a.ohneDrucken ? [{ titel: 'Drucken', zeichen: 'drucken', gruppe: 'Datei', rechts: true, tun: () => drucken() }] : []),
        ]}
        menueMitteTitel={a.menueMitte ? '' : undefined}
        menueMitte={a.sucheInMitte ? <></> : a.menueMitte ? a.menueMitte(mitteP) : <Suchfeld />}
        unterMenue={<>{p.unterMenue}{a.oben?.(fest())}</>}
        linksOben={p.linksOben}
        baumTitel={typeof a.linksTitel === 'function' ? a.linksTitel(mitteP) : a.linksTitel ?? 'Gliederung'}
        baumZuerst={a.linksZuerst}
        // links über der Gliederung immer die Filterkästen: Filter links, aus dem Suchfeld und aus den Spaltenköpfen – verknüpfbar
        baum={a.links ? a.links(mitteP) : lfs.length ? <><div class="filter-dazu"><Filtersuche breit text={dazuText()} onText={setDazuText} arten={arten()} ids={lebendIds} onNehmen={nimm} onEnthaelt={(art, t) => setBed(enthaeltDazu(bed(), art, t))} onWeiter={() => undefined} platzhalter={`Filter hinzufügen: ${arten().filter((x) => x.vorschlagen !== false).slice(0, 3).map((x) => x.titel).join(', ')} …`} name="Filter hinzufügen" /></div><Show when={!a.tabelle?.filterOben}><Filterkaesten bedingung={bed()} arten={arten()} onAendern={setBed} /></Show><Show when={baumFelder.length}><Baum titel={`Gliederung ${m.titelMehrzahl}`} knoten={knoten()} gewaehlt={ast()} onWahl={setAst} knotenMenue={knotenMenue} /></Show><Seitenliste art="filter" name="Filter" abschnitte={linksAbschnitte()} aktiv={linksAn} nicht={linksNicht} onWahl={linksWahl} /></>
          : baumFelder.length ? <><Show when={!a.tabelle?.filterOben}><Filterkaesten bedingung={bed()} arten={arten()} onAendern={setBed} /></Show><Baum titel={`Gliederung ${m.titelMehrzahl}`} knoten={knoten()} gewaehlt={ast()} onWahl={setAst} knotenMenue={knotenMenue}
            ablegen={baumZiehen ? { darf: (id) => !!id && gezogen.length > 0, fallen: (id) => inAstLegen(id) } : undefined} /></>
          : bed().gruppen.length && !a.tabelle?.filterOben ? <Filterkaesten bedingung={bed()} arten={arten()} onAendern={setBed} /> : undefined}
        inhalt={a.mitte ? a.mitte(mitteP) : leerSeite() ? a.leer!(fest(), () => neuStart()) : alsKarten() ?
          <div class="kachel-flaeche">
            {/* wie im bisherigen Bauportal: über den Karten die Zahl und die Sortierung */}
            <Show when={handy() && filter.projektSchalter()}>{(ps) => <div class="auswahl handy-projekt-schalter" role="radiogroup" aria-label="Welche Einträge">
              <button type="button" role="radio" aria-checked={ps().an} classList={{ aktiv: ps().an }} onClick={() => ps().setzen(true)}>Am Projekt</button>
              <button type="button" role="radio" aria-checked={!ps().an} classList={{ aktiv: !ps().an }} onClick={() => ps().setzen(false)}>Alle</button></div>}</Show>
            <div class="kachel-sortierung">
              <span class="still-text">{zeilen().length} {zeilen().length === 1 ? m.titel : m.titelMehrzahl}</span>
              <Auswahlliste titel="Sortieren nach" breite={180} wert={sort().feld} optionen={m.felder.filter((f) => (f.inListe || f.imFilter) && !f.verborgen).map((f) => ({ wert: f.name, titel: f.titel }))} onWert={(f) => setSort({ feld: f, ab: false })} />
              <button type="button" class="knopf klein still" aria-label={sort().ab ? 'absteigend – umkehren' : 'aufsteigend – umkehren'} title="Richtung umkehren" onClick={() => setSort({ ...sort(), ab: !sort().ab })}>{sort().ab ? '↓' : '↑'}</button>
            </div>
            <Kacheln zeilen={kachelZeilen()} gewaehlt={gewaehlt()} leer={leer()} inhalt={kachelInhalt()!} breite={a.kachelBreite} dicht={a.kachelDicht} onWahl={setGewaehlt} onOeffnen={() => rahmen.detailsZeigen()}
              auswahl={auswahl} auswahlMenue={auswahl ? (e) => auswahlMenue(auswahl, auswahlBefehle(), e) : undefined} name={(z) => objektname(m, z.werte)} zeilenMenue={zeilenMenue} />
          </div> :
          <div class="tabelle-mit-reitern">
          <Show when={a.tabelle?.saetze?.length}>
            <div class="spaltensaetze" role="tablist" aria-label="Ansichten der Tabelle">
              <For each={a.tabelle!.saetze}>{(st) => <button type="button" role="tab" title={st.titel} aria-selected={spSatz()?.id === st.id} classList={{ aktiv: spSatz()?.id === st.id }} onClick={() => satzWaehlen(st.id)}>
                {st.titel}<Show when={st !== a.tabelle!.saetze!.at(-1)}> <small>{st.spalten.length}</small></Show></button>}</For>
              <Show when={a.tabelle?.filterOben}><Filterkaesten einzeilig bedingung={bed()} arten={arten()} onAendern={setBed} /></Show>
            </div>
          </Show>
          <Show when={spSatz()?.id ?? '-'} keyed>{(_satz) =>
          <Tabelle ziehen={baumZiehen ? zeileZiehen : undefined} modell={mTabelle} zeilen={tabellenZeilen()} sort={sort} onSort={setSort} onReihe={setReihe} gewaehlt={gewaehlt()} leer={leer()} steuer={(s) => (tabelle = s)} zelle={a.zelle} vorName={a.vorName}
            spaltenSatz={spSatz()} excel={excelBedienung()} gruppenKopf={a.tabelle?.gruppenKopf} zeilenNummern={a.tabelle?.zeilenNummern} festeSpalten={a.tabelle?.festeSpalten}
            ohneFilterzeile={a.tabelle?.ohneFilterzeile} filter={entwurf()} onFilter={(feld, text) => setEntwurf({ ...entwurf(), [feld]: text })} onFilterFest={spalteFest} filterWerte={(f) => lebend().map((z) => anzeige(f, roh(z).werte[f.name]))}
            onZelle={darf(m.name, 'schreiben') ? (z, f, w) => feldAendern(m, z, f, w) : undefined}
            onWahl={setGewaehlt} onOeffnen={insErsteFeld} onDoppelklick={a.doppelklick ?? (a.details ? undefined : (z) => setSchwebend(z.id))} onSuche={() => suchfeld.focus()}
            onLoeschen={darfLoeschen() ? (z) => loesche(m, z) : undefined}
            auswahl={auswahl} auswahlMenue={auswahl ? (e) => auswahlMenue(auswahl, auswahlBefehle(), e) : undefined}
            zeilenMenue={zeilenMenue} />}</Show>
          {/* Bedienhinweis zugeklappt (Wunsch 09.12.2026): nur eine Zeile, der Text klappt beim Anklicken auf */}
          <Show when={a.tabelle?.hinweis}><details class="tabelle-hinweis still-text klein-text"><summary>{a.tabelle?.excel ? 'Funktionen wie in Excel' : 'Bedienung'}</summary>{a.tabelle!.hinweis}</details></Show>
          </div>
        }
        detailsTitel={a.detailsTitel ?? ((karte() && objektname(m, karte()!.werte)) || m.titel)}
        detailsReiter={reiterRechts ? { titel: reiterRechts.reiter.map((r) => r.titel), wahl: reiterRechts.wahl, onWahl: reiterRechts.onWahl } : undefined}
        detailsHinweis={a.ohneDetails || a.rechtsNurMitInhalt ? undefined : hinweisRechts}
        // am Handy stehen Details statt der Liste – ohne Wahl also nie (sonst fehlte z. B. unter „Mails“ die Liste, 16.12.2026)
        details={a.ohneDetails ? undefined : karte() ? (a.details ? a.details(karte()!, () => rahmen.heftzweckeRechts(), standardKarte) : standardKarte())
          : (gewaehlt() && a.detailsFremd?.(gewaehlt()!, () => rahmen.heftzweckeRechts(), () => setGewaehlt(null))) || ((handy() ? undefined : a.detailsOhneWahl?.(() => rahmen.heftzweckeRechts())) ?? (reiterRechts && (!handy() || reiterRechts.wahl()) ? hinweisMitReitern() : undefined))} />
      <Show when={schwebZeile()}>{(z) => <Schwebefenster titel={objektname(m, z().werte) || m.titel} onZu={() => { setSchwebend(null); tabelle?.fokus(); }}>
        <Detailkarte modell={m} zeile={z()} ohneKopf ohneRahmen onZu={() => setSchwebend(null)} zusatz={a.kartenZusatz} oben={a.kartenOben} seite={a.kartenSeite} einschub={a.kartenEinschub} gesperrtWenn={a.kartenGesperrt} reiter={a.kartenReiter} angabenTitel={a.kartenAngabenTitel} verborgen={Object.keys(fest())} />
      </Schwebefenster>}</Show>
      <Show when={auswahl}>{(aw) => <Auswahlleiste auswahl={aw()} reihe={reiheJetzt} befehle={auswahlBefehle().filter((x) => !x.nurMenue)} />}</Show>
      <Show when={wegFrage()}>{(w) => (
        <Dialog titel="In den Papierkorb" onAbbrechen={() => setWegFrage(null)} knoepfe={<>
          <button class="knopf" onClick={() => setWegFrage(null)}>Abbrechen</button>
          <button class="knopf haupt gefahr" onClick={() => wegLegen(w().frei)}>In den Papierkorb</button></>}>
          <p>{w().frei.length} {w().frei.length === 1 ? m.titel : m.titelMehrzahl} in den Papierkorb legen? Zurückholen geht mit „Zurück“ oder aus dem Verlauf.</p>
          <Show when={w().bleiben}><p class="still-text">{w().bleiben} gewählte {w().bleiben === 1 ? 'bleibt, weil er' : 'bleiben, weil sie'} anderswo verwendet {w().bleiben === 1 ? 'wird' : 'werden'} (Projekt, Bautagebuch, Bauzeitenplan …).</p></Show>
        </Dialog>)}</Show>
      <Show when={neu()}>{(start) => <NeuFenster modell={m} start={start()} verborgen={Object.keys(fest())} felder={a.neuFelder} onZu={(id, neu) => { setNeu(null); if (id) { setGewaehlt(id); rahmen.detailsZeigen(); if (neu !== false) a.nachNeu?.(id); } }} />}</Show>
    </div>
  );
}
