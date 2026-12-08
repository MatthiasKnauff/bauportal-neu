// Baustein „Nachschlagen“: große Kataloge (Positionsdatenbank …) durchsuchen, ohne sie auf das Gerät zu laden.
// Dieselben Bausteine wie jede Liste – Rahmen, Baum links, Tabelle, Detailkarte rechts –, nur kommen die Zeilen
// seitenweise vom Server: Suche und Ast links fragen neu, beim Rollen ans Ende kommt die nächste Seite. Nur lesen.
import { For, Show, createEffect, createMemo, createSignal, on, type JSX } from 'solid-js';
import { vorschlagsliste } from './vorschlagsliste';
import { holen as gemerkt, merken } from '../unterbau/speicher';
import type { Zeile } from '../../kern/befehl';
import type { Feld, ObjektModell } from '../../kern/modell';
import type { Nachschlag } from '../../kern/modul';
import { Rahmen, type RahmenSteuer } from './rahmen';
import type { Knopf } from './menueleiste';
import { Baum, type Knoten } from './baum';
import { Tabelle, type Sortierung } from './tabelle';
import { Auswahlleiste, auswahlAnlegen, auswahlMenue, type AuswahlBefehl } from './auswahl';
import { Seitenliste } from './seitenliste';
import { ausfuehren, lebende } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { Detailkarte } from './detailkarte';
import { Schwebefenster } from './schwebefenster';
import { ReiterOhneWahl, type KartenReiter } from './kartenrahmen';
import { Filterkaesten, type FilterArt } from './filterkaesten';
import { LEER, enthaeltDazu, umschalten, werteIn, type Bedingung } from '../../kern/filterbedingung';
import type { Menuepunkt } from './kontextmenue';
import { herunterladen } from './herunterladen';
import { xlsxSchreiben } from '../../kern/xlsx';
import { hinweis } from '../unterbau/meldungen';
import { heuteIso } from '../../kern/datum';

const TRENNER = '\u001f';
const holen = async <T,>(adresse: string): Promise<T> => {
  const r = await fetch(adresse, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`Fehler ${r.status}`);
  return r.json() as Promise<T>;
};

/** Stellschraube „zusatz“: weitere Abschnitte unter der Karte eines Eintrags (z. B. die eigenen Preise einer Position). */
/** Stellschraube „knoepfe“: weitere Knöpfe der Menüleiste (z. B. der Allplan-Katalog aus dem Baukasten). */
/** Stellschrauben wie bei jeder Ansicht: zeilenMenue (rechte Maustaste), zeilenKlasse (Zeile kennzeichnen), detailsReiter (weitere Reiter rechts,
 *  z. B. der Korb der Positionen) – mit gewählter Zeile an ihrer Karte, sonst neben dem Hinweis. */
export function Nachschlagen(p: { schluessel: string; nachschlag: Nachschlag; zusatz?: (z: Zeile) => JSX.Element; knoepfe?: Knopf[];
  zeilenMenue?: (z: Zeile) => Menuepunkt[]; zeilenKlasse?: (z: Zeile) => Record<string, boolean>;
  detailsReiter?: { reiter: KartenReiter[]; wahl: () => string | null; onWahl: (titel: string | null) => void };
  /** filtern: Filter wie in jeder Liste (Filterzeile im Spaltenkopf, Enter macht den Filter fest – links als Kasten, UND/ODER/NICHT), am Server
   *  gerechnet; baumTitel/alleTitel: Beschriftung links (z. B. „Kataloge“ und „Alle Kataloge“ wie bisher in den Katalogen) */
  filtern?: boolean; baumTitel?: string; alleTitel?: string;
  /** Stellschraube „karte“: die Karte eines Eintrags selbst zeigen statt seiner Felder (z. B. eine Position wie bisher in den Katalogen) –
   *  mit dem Favoriten des Eintrags (an, umschalten, wenn man darf); die Felder der Karte bleiben dann aus, zusatz folgt darunter. */
  karte?: (z: Zeile, favorit: { an: boolean; umschalten?: () => void }) => JSX.Element;
  /** Stellschraube „zelle“: eine Zelle selbst zeigen wie in jeder Tabelle (z. B. den Preis umgerechnet auf heute) – sonst wie gehabt */
  zelle?: (f: Feld, z: Zeile) => JSX.Element | undefined;
  /** unter dem Baum links (z. B. der Stand der Preise wie bisher in den Katalogen) */
  linksUnten?: JSX.Element;
  /** links zuerst die Gliederung, darunter die Ansichten der App (wie bisher die Kataloge über den Werkzeugen der Kataloge) */
  linksZuerst?: boolean;
  /** Stellschraube „auswahl“: mehrere Einträge wählen (Baustein Auswahl) mit diesen Befehlen in der Leiste – zeilen holt die gewählten */
  auswahlBefehle?: (zeilen: (ids: string[]) => Zeile[]) => AuswahlBefehl[];
  /** Stellschraube „ziehen“: Einträge per Drag & Drop mitnehmen – die gewählten, wenn der gezogene dazugehört, sonst nur ihn */
  ziehen?: (zeilen: Zeile[], e: DragEvent) => void;
  /** Hinweis im Suchfeld (sonst „… durchsuchen (Nummer oder Text)“) */
  suchHinweis?: string;
  /** Stellschraube „zuletzt“ (wie bisher in den Katalogen): die zuletzt gesuchten Begriffe unter dem Suchfeld (je Gerät, höchstens 8) und
   *  die Suchwörter in der Bezeichnung markiert */
  zuletzt?: boolean }) {
  const n = p.nachschlag;
  // Für Tabelle und Karte wie ein Objekt beschrieben – ohne Rechte zum Schreiben
  const m: ObjektModell = { name: n.name, titel: n.titel, titelMehrzahl: n.titelMehrzahl, anzeigeFeld: n.anzeigeFeld, felder: n.felder, rechte: { lesen: [], schreiben: [], loeschen: [] } };
  const [suche, setSuche] = createSignal('');
  const [ast, setAst] = createSignal('');
  const [zeilen, setZeilen] = createSignal<Zeile[]>([]);
  const [gesamt, setGesamt] = createSignal<number | null>(null);
  const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);
  let rahmen: RahmenSteuer | undefined;   // Doppelklick (wie bisher in den Katalogen): Reiter „Position“ nach vorn, rechts aufklappen
  const [fehler, setFehler] = createSignal('');
  // gewählt bleibt gewählt, auch wenn der Filter die Zeile gerade nicht zeigt – darum jede je geladene Zeile merken
  const auswahl = p.auswahlBefehle ? auswahlAnlegen() : undefined;
  const geladen = new Map<string, Zeile>();
  createEffect(() => zeilen().forEach((z) => geladen.set(z.id, z)));
  const gewaehlte = (ids: string[]) => ids.map((id) => geladen.get(id)).filter((z): z is Zeile => !!z);
  const befehle = () => p.auswahlBefehle?.(gewaehlte) ?? [];
  const ziehen = p.ziehen ? (z: Zeile, e: DragEvent) => p.ziehen!(auswahl?.hat(z.id) ? gewaehlte([...auswahl.ids()]) : [z], e) : undefined;
  const [aeste, setAeste] = createSignal<{ pfad: string[]; anzahl: number }[]>([]);
  // wie bisher in den Katalogen: ★ Favoriten (des Büros, zuerst in der Liste) und Neubau/Altbau links; Sortieren am Spaltenkopf (am Server)
  const [nurFav, setNurFav] = createSignal(false);
  const [zahlen, setZahlen] = createSignal<{ favoriten?: number; bau?: Record<string, number> }>({});
  const [sortierung, setSortierung] = createSignal<Sortierung | null>(null);
  const favoriten = createMemo(() => (n.favoriten ? new Map(lebende(n.favoriten).filter((x) => x.werte.nachschlag === n.name).map((x) => [String(x.werte.schluessel), x.id])) : new Map<string, string>()));
  const favorit = (id: string) => favoriten().has(id);
  const favoritUmschalten = (z: Zeile) => {
    const da = favoriten().get(z.id), titel = String(z.werte[n.anzeigeFeld] ?? '');
    if (da) ausfuehren({ objekt: n.favoriten!, art: 'loeschen', objektId: da }, `„${titel}“ kein Favorit mehr`);
    else ausfuehren({ objekt: n.favoriten!, art: 'anlegen', objektId: neueKennung(), werte: { nachschlag: n.name, schluessel: z.id } }, `„${titel}“ als Favorit`);
  };
  let abfrage = 0, laedt = false;
  // Filter: was in der Filterzeile steht, filtert schon mit; mit Enter wandert es als fester Filter nach links (kern/filterbedingung)
  const [bed, setBed] = createSignal<Bedingung>(LEER);
  const [entwurf, setEntwurf] = createSignal<Record<string, string>>({});
  const wirksam = createMemo(() => Object.entries(entwurf()).reduce((b, [f, t]) => enthaeltDazu(b, `f:${f}`, t), bed()));
  const spalteFest = (feld: string, text: string) => { setBed(enthaeltDazu(bed(), `f:${feld}`, text)); setEntwurf({ ...entwurf(), [feld]: '' }); };
  const arten = (): FilterArt[] => n.felder.map((f) => ({ key: `f:${f.name}`, titel: f.titel, werte: () => [] }));
  const mitFilter = (q: URLSearchParams) => {
    if (wirksam().gruppen.length) q.set('bed', JSON.stringify(wirksam()));
    if (nurFav()) q.set('fav', '1');
    const s = sortierung(); if (s) { q.set('sort', s.feld); if (s.ab) q.set('ab', '1'); }
    return q;
  };

  const gliederung = () => holen<{ aeste: { pfad: string[]; anzahl: number }[]; favoriten?: number; bau?: Record<string, number> }>(`/api/nachschlagen/${n.name}/gliederung`)
    .then((r) => { setAeste(r.aeste); setZahlen({ favoriten: r.favoriten, bau: r.bau }); }, () => setFehler('Die Gliederung ließ sich nicht laden.'));
  void gliederung();
  // ein Favorit mehr oder weniger: Zahlen links und Reihenfolge (Favoriten zuerst) neu – auch wenn jemand anderes es geändert hat
  if (n.favoriten) createEffect(on(() => favoriten().size, () => { void gliederung(); void seite(0); }, { defer: true }));
  const knoten = createMemo((): Knoten[] => {
    const wurzel: Knoten = { id: '', titel: '', kinder: [] };
    for (const a of aeste()) {
      let k = wurzel;
      a.pfad.forEach((teil, i) => {
        if (!teil) return;
        const id = a.pfad.slice(0, i + 1).join(TRENNER);
        let kind = k.kinder!.find((x) => x.id === id);
        if (!kind) { kind = { id, titel: teil, anzahl: 0, kinder: [] }; k.kinder!.push(kind); }
        kind.anzahl! += a.anzahl; k = kind;
      });
    }
    const ohneLeere = (l: Knoten[]): Knoten[] => l.map((x) => ({ ...x, kinder: x.kinder?.length ? ohneLeere(x.kinder) : undefined }));
    return [{ id: '', titel: p.alleTitel ?? `Alle ${n.titelMehrzahl}`, anzahl: aeste().reduce((s, a) => s + a.anzahl, 0), kinder: ohneLeere(wurzel.kinder!) }];
  });

  const seite = async (von: number) => {
    const nr = ++abfrage; laedt = true;
    const q = mitFilter(new URLSearchParams({ suche: suche(), von: String(von) }));
    if (ast()) q.set('pfad', JSON.stringify(ast().split(TRENNER)));
    try {
      const r = await holen<{ gesamt: number; zeilen: { id: string; werte: Zeile['werte'] }[] }>(`/api/nachschlagen/${n.name}?${q}`);
      if (nr !== abfrage) return;   // inzwischen neu gefragt
      const neu = r.zeilen.map((z) => ({ id: z.id, werte: z.werte }) as Zeile);
      setZeilen(von ? [...zeilen(), ...neu] : neu); setGesamt(r.gesamt); setFehler('');
    } catch { if (nr === abfrage) setFehler('Die Einträge ließen sich nicht laden – keine Verbindung zum Server?'); }
    finally { if (nr === abfrage) laedt = false; }
  };
  // Suche (kurz verzögert, damit nicht jeder Buchstabe fragt) und Ast links fragen neu
  let warte: ReturnType<typeof setTimeout> | undefined;
  createEffect(on([suche, ast, wirksam, nurFav, sortierung], () => { clearTimeout(warte); warte = setTimeout(() => void seite(0), 200); }));
  const weiter = () => { if (!laedt && gesamt() !== null && zeilen().length < gesamt()!) void seite(zeilen().length); };

  const zeile = () => zeilen().find((z) => z.id === gewaehlt());
  // Doppelklick: der Eintrag als Fenster (wie in jeder Liste, 08.12.2026) – dieselbe Karte wie rechts
  const [schwebend, setSchwebend] = createSignal<string | null>(null);
  const schwebZeile = createMemo(() => { const id = schwebend(); return id ? zeilen().find((z) => z.id === id) : undefined; });
  const kartenTeile = {
    verborgen: ['favorit'],
    ...(p.karte ? { nurFelder: [] as string[], oben: (x: Zeile) => p.karte!(x, { an: favorit(x.id), umschalten: n.favoriten && favDarf() ? () => favoritUmschalten(x) : undefined }) } : {}),
    zusatz: (x: Zeile) => <>{!p.karte && n.favoriten && favDarf() ? <div class="reihe"><button type="button" class="knopf klein" onClick={() => favoritUmschalten(x)}>{favorit(x.id) ? '★ Favorit' : '☆ Favorit'}</button></div> : null}{p.zusatz?.(x)}</>,
  };
  // Excel (wie bisher der Export der Kataloge): alles, was Suche und Ast gerade zeigen, mit allen Angaben
  const excel = async () => {
    const q = mitFilter(new URLSearchParams({ suche: suche() }));
    if (ast()) q.set('pfad', JSON.stringify(ast().split(TRENNER)));
    try {
      const r = await holen<{ abgeschnitten: boolean; zeilen: Zeile['werte'][] }>(`/api/nachschlagen/${n.name}/alle?${q}`);
      const sp = n.felder.filter((f) => !f.verborgen);
      const tab = [sp.map((f) => f.titel), ...r.zeilen.map((w) => sp.map((f) => { const v = w[f.name]; return v == null || v === '' ? null : f.art === 'zahl' ? Number(v) : String(v); }))];
      herunterladen(new Blob([xlsxSchreiben(tab, n.titelMehrzahl)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${n.titelMehrzahl} ${heuteIso()}.xlsx`);
      if (r.abgeschnitten) hinweis(`Nur die ersten ${r.zeilen.length.toLocaleString('de-DE')} Einträge – genauer suchen oder links einen Ast wählen.`);
    } catch { hinweis('Die Einträge ließen sich nicht holen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  const hinweisRechts = `Eine ${n.titel} anklicken, um sie hier zu sehen.`;
  // ★ in der Liste: Klick schaltet (wie bisher „☆ Favorit“ an der Position); im Menü der Zeile dasselbe
  const favDarf = () => !!n.favoriten && darf(n.favoriten, 'schreiben');
  // zuletzt gesucht: gemerkt beim Verlassen des Felds bzw. mit Enter (ab 3 Zeichen)
  const zuletztSchluessel = `nachschlagen.zuletzt.${p.schluessel}`;
  const [zuletzt, setZuletzt] = createSignal<string[]>(p.zuletzt ? gemerkt<string[]>(zuletztSchluessel, []) : []);
  const zuletztMerken = (q: string) => { const t = q.trim(); if (!p.zuletzt || t.length < 3) return;
    const l = [t, ...zuletzt().filter((x) => x.toLocaleLowerCase('de') !== t.toLocaleLowerCase('de'))].slice(0, 8); setZuletzt(l); merken(zuletztSchluessel, l); };
  const zuletztPassend = () => { const q = suche().trim().toLocaleLowerCase('de'); return zuletzt().filter((x) => x.toLocaleLowerCase('de') !== q && x.toLocaleLowerCase('de').includes(q)); };
  const zv = vorschlagsliste({ eintraege: zuletztPassend, nehmen: (x: string) => setSuche(x) });
  // Suchwörter markiert (ab 2 Zeichen, keine reinen Zahlen) – in der Bezeichnung
  const markiert = (t: string): JSX.Element => {
    const w = suche().split(/\s+/).filter((x) => x.length >= 2 && !/^[\d.,]+$/.test(x)).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!w.length) return t;
    return <>{t.split(new RegExp(`(${w.join('|')})`, 'gi')).map((x, i) => (i % 2 ? <mark>{x}</mark> : x))}</>;
  };
  const zelle = (f: Feld, z: Zeile): JSX.Element | undefined => p.zelle?.(f, z) ?? (p.zuletzt && f.name === n.anzeigeFeld ? markiert(String(z.werte[f.name] ?? '')) : undefined) ?? (f.name === 'favorit' && n.favoriten
    ? <button type="button" class="fav-stern" classList={{ an: favorit(z.id) }} disabled={!favDarf()} aria-label={favorit(z.id) ? 'Favorit – nicht mehr' : 'Als Favorit'} title={favorit(z.id) ? 'Favorit des Büros – Klick: kein Favorit mehr' : 'Als Favorit des Büros'}
        onClick={(e) => { e.stopPropagation(); favoritUmschalten(z); }}>{favorit(z.id) ? '★' : '☆'}</button> : undefined);
  const menue = (z: Zeile): Menuepunkt[] => [...(p.zeilenMenue?.(z) ?? []), ...(favDarf() ? [{ titel: favorit(z.id) ? '☆ Kein Favorit mehr' : '★ Als Favorit', tun: () => favoritUmschalten(z) }] : [])];
  const zaehler = () => (gesamt() === null ? 'lädt …' : `${gesamt()!.toLocaleString('de-DE')} ${gesamt() === 1 ? n.titel : n.titelMehrzahl}`);
  return (<>
    <Rahmen schluessel={p.schluessel} baumZuerst={p.linksZuerst} steuer={(st) => (rahmen = st)}
      knoepfe={[...(p.knoepfe ?? []), { titel: 'Excel', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => void excel() }]}
      menueMitte={<>
        <div class="filterfeld nachschlagen-suche">
          <input class="suche" type="search" placeholder={p.suchHinweis ?? `${n.titelMehrzahl} durchsuchen (Nummer oder Text)`} aria-label="Suchen" value={suche()} autocomplete="off"
            onInput={(e) => { setSuche(e.currentTarget.value); zv.getippt(); }} onFocus={() => zv.oeffnen()} onBlur={(e) => { zv.schliessen(); zuletztMerken(e.currentTarget.value); }}
            onKeyDown={(e) => { if (!zv.taste(e) && e.key === 'Enter') zuletztMerken(e.currentTarget.value); }} />
          <Show when={p.zuletzt && zv.offen() && zuletztPassend().length > 0}>
            <ul class="filter-vorschlaege" {...zv.kasten} aria-label="zuletzt gesucht">
              <li class="filter-vorschlaege-kopf" aria-hidden="true">zuletzt gesucht</li>
              <For each={zuletztPassend()}>{(x, i) => <li {...zv.eintrag(i())}><span>{x}</span></li>}</For>
            </ul>
          </Show>
        </div>
        <span class="zaehler">{zaehler()}</span>
      </>}
      baum={<><Show when={p.filtern}><Filterkaesten bedingung={bed()} arten={arten()} onAendern={setBed} /></Show>
        <Baum titel={p.baumTitel ?? `Gliederung ${n.titelMehrzahl}`} knoten={knoten()} gewaehlt={ast()} onWahl={setAst} />
        <Show when={n.favoriten || n.neubauAltbau}>
          <Seitenliste name="Auswahl" art="filter" abschnitte={[
            ...(n.favoriten ? [{ titel: 'Favoriten', eintraege: [{ id: 'fav', titel: '★ Favoriten', anzahl: zahlen().favoriten }] }] : []),
            ...(n.neubauAltbau ? [{ titel: 'Neubau/Altbau', eintraege: (n.felder.find((f) => f.name === 'bau')?.optionen ?? []).map((o) => ({ id: `bau:${o.wert}`, titel: o.titel, anzahl: zahlen().bau?.[o.wert] ?? 0 })) }] : []),
          ]} aktiv={(id) => (id === 'fav' ? nurFav() : werteIn(bed(), 'f:bau').includes(id.slice(4)))}
            onWahl={(id) => (id === 'fav' ? setNurFav(!nurFav()) : setBed(umschalten(bed(), 'f:bau', id.slice(4))))} />
        </Show>{p.linksUnten}</>}
      inhalt={<>
        <Show when={fehler()}><p class="still-text" role="alert">{fehler()}</p></Show>
        <Tabelle modell={m} zeilen={zeilen()} gewaehlt={gewaehlt()} onWahl={(id) => { setGewaehlt(id); if (id) p.detailsReiter?.onWahl(null); }} reihenfolgeFest onEnde={weiter} zeilenMenue={menue} ziehen={ziehen}
          auswahl={auswahl} auswahlMenue={auswahl ? (e) => auswahlMenue(auswahl, befehle(), e) : undefined}
          sort={() => sortierung() ?? { feld: '', ab: false }} onSort={(x) => setSortierung(x.feld ? x : null)} zelle={zelle} zeilenKlasse={p.zeilenKlasse} onDoppelklick={(z) => { setGewaehlt(z.id); p.detailsReiter?.onWahl(null); setSchwebend(z.id); }}
          filter={p.filtern ? entwurf() : undefined} onFilter={p.filtern ? (f, t) => setEntwurf({ ...entwurf(), [f]: t }) : undefined} onFilterFest={p.filtern ? spalteFest : undefined}
          leer={gesamt() === 0 ? (aeste().length ? 'Kein Treffer.' : `Noch keine ${n.titelMehrzahl} – sie kommen über Verwaltung → Updates.`) : 'lädt …'} />
        <Show when={auswahl}>{(aw) => <Auswahlleiste auswahl={aw()} reihe={() => zeilen().map((z) => z.id)} befehle={befehle().filter((x) => !x.nurMenue)} />}</Show>
      </>}
      details={zeile() ? <Show when={zeile()}>{(z) => <Detailkarte modell={m} zeile={z()} onZu={() => setGewaehlt(null)} heftzwecke={rahmen?.heftzweckeRechts()} {...kartenTeile}
        reiter={p.detailsReiter ? () => p.detailsReiter!.reiter : undefined} reiterGewaehlt={p.detailsReiter?.wahl()} onReiterGewaehlt={p.detailsReiter?.onWahl} />}</Show>
        : p.detailsReiter ? <ReiterOhneWahl hinweis={hinweisRechts} r={p.detailsReiter} heftzwecke={rahmen?.heftzweckeRechts()} fenster={rahmen?.detailsFenster} /> : undefined}
      detailsHinweis={hinweisRechts} />
    <Show when={schwebZeile()}>{(z) => <Schwebefenster titel={String(z().werte[m.anzeigeFeld ?? ''] ?? '') || n.titel} onZu={() => setSchwebend(null)}>
      <Detailkarte modell={m} zeile={z()} ohneKopf ohneRahmen onZu={() => setSchwebend(null)} {...kartenTeile} />
    </Schwebefenster>}</Show>
  </>);
}
