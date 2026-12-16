// App Zeiten (wie bisher): Mein Tag (Kommen, Gehen, Pause, Abwesenheit, Zeiten je Projekt und Tätigkeit, Bestätigen), Woche, Monat &
// Urlaub (Abwesenheiten im Kalender, Zeitkonto). Jede:r sieht nur die eigenen Tage. Die Rechnung: module/zeiten/rechnen.ts; das eigene
// Arbeitszeitmodell kommt vom Server (/api/zeiten/ich), die Einstellungen des Büros aus „zeit_einstellung“.
import { AbwesenheitFenster, EintragenFenster, abwesenheitEintragen, abwesenheitOeffnen } from './abwesenheit';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Feld, ObjektModell, Wert } from '../kern/modell';
import { xlsxSchreiben } from '../kern/xlsx';
import { herunterladen } from './baukasten/herunterladen';
import { Tabelle, type TabellenSteuer } from './baukasten/tabelle';
import { heuteIso } from '../kern/datum';
import { tagAus, tagname, wochentag } from '../module/bauzeitenplan/kalender';
import { ABW, ARTEN, TEAM_ART, WIRKUNG, feiertag, pausenLesen, arbeitszeitLesen, dauer, hm, kalenderVon, konto, minuten, ordnen, personAus, sollMin, tagRechnen, tage, uhrzeitLesen, type Eintrag, type Tag } from '../module/zeiten/rechnen';
import { ANTRAG_ARTEN, ANTRAG_STATUS, ZEIT_EINSTELLUNG_ID } from '../module/zeiten/beipackzettel';
import { Dialog } from './baukasten/dialog';
import { vorOrt, vorschlaege, type Puls, type Vorschlag } from '../module/zeiten/vorschlag';
import { Auswahlliste } from './baukasten/auswahlliste';
import { FeldEingabe } from './baukasten/feld';
import { spaltenZiehbar } from './baukasten/spalten';
import type { Anpassung, Mitte } from './baukasten/anpassung';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { feldAendern } from './baukasten/detailkarte';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { projektId, projektName } from './projekt';
import { appOeffnen } from './sprung';
import { druckOeffnen } from './druck';
import { zeigeMenue } from './baukasten/kontextmenue';
import { holen, merken, vergessen } from './unterbau/speicher';
import { setHandyPlus } from './unterbau/geraet';
import { Ablage, Ausschnitt, Zeitstrahl, bereichVon, projektFarbe, type StrahlMehrere, type Karte, type StrahlAktionen, type StrahlTag } from './zeitstrahl';
import { projektTitel, jsonAus, nachNummer } from '../kern/werttext';

const [tag, setTag] = createSignal(heuteIso());
const verschoben = (t: string, n: number) => new Date((tagAus(t) + n) * 864e5).toISOString().slice(0, 10);
// das eigene Arbeitszeitmodell – erst, wenn jemand angemeldet ist (je Anmeldung neu)
const [ich_, { refetch: ichNeu }] = createResource(() => zustand()?.benutzer?.id, () => ruf<{ person: Record<string, unknown> | null; land: string; vertretung?: string }>('/api/zeiten/ich').catch(() => ({ person: null, land: 'NW', vertretung: '' })));
/** Standardvertretung (Personalakte) – bei jeder Abwesenheit vorgeschlagen (Entscheidung 07.12.2026) */
const standardVertretung = () => ich_()?.vertretung ?? '';
const person = () => personAus(ich_()?.person ?? undefined);
const einst = () => sicht.zeit_einstellung?.[ZEIT_EINSTELLUNG_ID]?.werte;
/** Feiertage des Bundeslands und die arbeitsfreien Tage des Büros */
const kalender = createMemo(() => kalenderVon(ich_()?.land ?? 'NW', einst()?.freie_tage));
const takt = () => Number(einst()?.takt) || 15;
const azBuero = () => arbeitszeitLesen(einst()?.arbeitszeit);
const abwName = Object.fromEntries(ABW);

const tagZeile = (t: string) => lebende('zeit_tag').find((z) => z.werte.tag === t) as Zeile | undefined;
const zeitenAm = (t: string) => [...lebendeMit('zeit_eintrag', 'tag', t)].sort((a, b) => String(a.werte.von).localeCompare(String(b.werte.von)));
const alsEintrag = (z: Zeile): Eintrag => ({ id: z.id, von: String(z.werte.von ?? ''), bis: String(z.werte.bis ?? ''), projekt: String(z.werte.projekt ?? ''), art: String(z.werte.art ?? 'sonst'), notiz: String(z.werte.notiz ?? ''), quelle: String(z.werte.quelle ?? 'hand') });
const alsTag = (z: Zeile | undefined, t: string): Partial<Tag> => (z ? { tag: t, kommen: String(z.werte.kommen ?? ''), gehen: String(z.werte.gehen ?? ''), pause: z.werte.pause == null || z.werte.pause === '' ? null : Number(z.werte.pause), pausen: pausenLesen(z.werte.pausen), abw: String(z.werte.abw ?? ''), notiz: String(z.werte.notiz ?? ''), bestaetigt: String(z.werte.bestaetigt ?? '') } : { tag: t });
/** Zeitkonto bis heute aus allen Tagen (Tag „Zeiten“ und Abwesenheiten). */
const kontoHeute = (person: Parameters<typeof konto>[0], kal: Parameters<typeof konto>[1]) =>
  konto(person, kal, lebende('zeit_tag').map((z) => alsTag(z, String(z.werte.tag))), heuteIso(), new Set(lebende('zeit_eintrag').map((z) => String(z.werte.tag))));
const rechnung = (t: string) => tagRechnen(person(), kalender(), azBuero(), t, alsTag(tagZeile(t), t), zeitenAm(t).map(alsEintrag));

/** Den Tag eintragen (beim ersten Mal angelegt). */
function tagSetzen(t: string, werte: Record<string, Wert>, titel: string, dazu: Vorlage[] = []) {
  // Tag zuerst: legt ihn ein weiterer Befehl (z. B. Pausen) auch an, gälte er doppelt – die Werte gehen dann zusammen
  const pz = dazu.find((b) => b.objekt === 'zeit_tag');
  ausfuehrenMehrere(pz ? [{ ...pz, werte: { ...pz.werte, ...werte } }, ...dazu.filter((b) => b !== pz)] : [tagBefehl(t, werte), ...dazu], titel);
}
/** Zeiten des Tages nach einer Änderung neu ordnen (Takt, Überschneidungen, Gleiches verbinden) – ein Schritt, ein Rückgängig. */
function zeitenSchreiben(t: string, neu: Eintrag[], vorrang: string | undefined, titel: string) {
  const befehle = zeitenBefehle(t, neu, vorrang);
  if (befehle.length) ausfuehrenMehrere(befehle, titel);
}
/** Befehle für die Zeiten eines Tages (und seine Pausen): ordnen wie bisher – die gerade geänderte Zeit (vorrang) behält ihre Zeit, dann die
 *  Pausen, dann der Rest. pausen: neu gesetzt ([] = keine, null = wieder die Vorgabe der Arbeitszeit), undefined = wie sie sind. */
function zeitenBefehle(t: string, neu: Eintrag[], vorrang?: string, pausen?: [number, number][] | null): Vorlage[] {
  const alt = new Map(zeitenAm(t).map((z) => [z.id, alsEintrag(z)]));
  const vorher = pausenLesen(tagZeile(t)?.werte.pausen), P = pausen === undefined ? vorher : pausen;
  const pseudo: Eintrag[] = (P ?? []).map(([v, b], i) => ({ id: `__p${i}`, von: hm(v), bis: hm(b), projekt: '\u0001', art: '__pause', notiz: '', quelle: 'hand' }));
  const { zeiten: alle, weg } = ordnen([...neu, ...pseudo], takt(), vorrang);
  const zeiten = alle.filter((e) => e.art !== '__pause');
  const befehle: Vorlage[] = weg.filter((id) => alt.has(id)).map((id) => ({ objekt: 'zeit_eintrag', art: 'loeschen', objektId: id }));
  for (const e of zeiten) {
    const a = e.id ? alt.get(e.id) : undefined;
    const w = { von: e.von, bis: e.bis, projekt: e.projekt || null, art: e.art, notiz: e.notiz, quelle: e.quelle };
    if (!a) befehle.push({ objekt: 'zeit_eintrag', art: 'anlegen', objektId: e.id && !alt.has(e.id) && !e.id.startsWith('__') ? e.id : neueKennung(), werte: { benutzer: ich().id, tag: t, ...w } });
    else { const d = Object.fromEntries(Object.entries(w).filter(([k, v]) => String(a[k as keyof Eintrag] ?? '') !== String(v ?? ''))); if (Object.keys(d).length) befehle.push({ objekt: 'zeit_eintrag', art: 'aendern', objektId: a.id!, werte: d }); }
  }
  const neuP = P === null ? '' : JSON.stringify(alle.filter((e) => e.art === '__pause').map((e) => [minuten(e.von)!, minuten(e.bis)!]));
  if (neuP !== String(tagZeile(t)?.werte.pausen ?? '') && (pausen !== undefined || vorher)) befehle.push(tagBefehl(t, { pausen: neuP }));
  return befehle;
}
/** Befehl für die Zeile des Tages (beim ersten Mal angelegt). */
function tagBefehl(t: string, werte: Record<string, Wert>): Vorlage {
  const z = tagZeile(t);
  return z ? { objekt: 'zeit_tag', art: 'aendern', objektId: z.id, werte } : { objekt: 'zeit_tag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, tag: t, ...werte } };
}

const TEXT = (name: string, titel: string): Feld => ({ name, titel, art: 'text' });
const ZAHL: Feld = { name: 'pause', titel: 'Pause in Minuten', art: 'zahl' };
const projektOptionen = () => [{ wert: '', titel: 'ohne Projekt' }, ...lebende('projekt').filter((p) => !p.werte.archiviert)
  .sort(nachNummer)
  .map((p) => ({ wert: p.id, titel: projektTitel(p.werte) }))];

/** Uhrzeit-Feld: tippen wie „8“, „830“, „8:30“; leer = automatisch. */
function Uhr(p: { titel: string; wert: string; vorgabe?: string; gesperrt: boolean; onWert: (w: string) => void }) {
  return <FeldEingabe feld={TEXT('uhr', p.titel)} ohneBeschriftung gesperrt={p.gesperrt} wert={p.wert || null} erbe={p.vorgabe ? { wert: p.vorgabe, von: 'aus den Zeiten' } : undefined}
    onWert={(w) => { const s = String(w ?? '').trim(); if (!s) return p.onWert(''); const u = uhrzeitLesen(s); if (!u) { hinweis(`„${s}“ ist keine Uhrzeit – z. B. 8, 830 oder 8:30.`, { art: 'fehler' }); return; } p.onWert(u); }} />;
}

function Datumsleiste() {
  return <div class="zt-leiste">
    <button type="button" class="knopf klein" aria-label="Tag davor" onClick={() => setTag(verschoben(tag(), -1))}>◀</button>
    <b class="zt-datum">{tagname(tag())}</b>
    <button type="button" class="knopf klein" aria-label="Tag danach" onClick={() => setTag(verschoben(tag(), 1))}>▶</button>
    <Show when={tag() !== heuteIso()}><button type="button" class="knopf klein" onClick={() => setTag(heuteIso())}>Heute</button></Show>
  </div>;
}

/** Pulse des Tages (nur die eigenen) – heute jede Minute neu. */
const [pulsTag, { refetch: pulsNeu }] = createResource(() => (zustand()?.benutzer ? tag() : undefined), (t) => ruf<{ pulse: Puls[]; jetzt: string }>(`/api/zeiten/puls?tag=${t}`).catch(() => ({ pulse: [], jetzt: '' })));
setInterval(() => { if (tag() === heuteIso() && document.visibilityState === 'visible') void pulsNeu(); }, 60_000);
const appName = (id: string) => zustand()?.module.find((m) => m.id === id)?.name ?? id;
/** Woher ein Vorschlag kommt – steht offen in der Liste (wie bisher). */
const woher = (v: Vorschlag) => (v.quelle === 'vorort' ? '📍 vor Ort (Baustelle)' : v.quelle === 'fahrt' ? '≈🚗 Fahrt (geschätzt)' : `🖥 ${v.apps.map(appName).join(', ')} (${v.aktiv} Min. aktiv)`);
const verworfenLesen = (t: string): [number, number][] => { const v = jsonAus<[number, number][]>(tagZeile(t)?.werte.verworfen, []); return Array.isArray(v) ? v : []; };

const artName = (a: string) => ARTEN.find(([k]) => k === a)?.[1].replace(/^LPh (\d) .*/, 'LPh $1') ?? a;
// freie Einträge (Wunsch 14.12.2026): eigene Kärtchen neben „Büro“, nur meine – gemerkt wie die eigenen Sätze der Felder (feld_eintrag)
const FREI = 'zeit_eintrag.frei';
const freieKarten = () => lebende('feld_eintrag').filter((x) => x.werte.feld === FREI && x.werte.benutzer === ich().id && x.werte.aus !== true);
const freiDazu = (text: string) => {
  if (freieKarten().some((x) => String(x.werte.text).toLocaleLowerCase('de') === text.toLocaleLowerCase('de'))) return;
  ausfuehren({ objekt: 'feld_eintrag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, feld: FREI, text, aus: false } }, `Kärtchen „${text}“`);
};
// Projekte, die ich unter den letzten nicht mehr angeboten haben will (16.12.2026) – wird das Projekt wieder gewählt, steht es als gewähltes da
const NICHT_ANBIETEN = 'zeit_eintrag.nichtanbieten';
const nichtAnbieten = () => lebende('feld_eintrag').filter((x) => x.werte.feld === NICHT_ANBIETEN && x.werte.benutzer === ich().id);
// eigene Projektkärtchen (Wunsch 15.12.2026): Projekt mit Tätigkeit, nur meine – gemerkt als „Projekt|Tätigkeit“
const PROJEKTKARTE = 'zeit_eintrag.projektkarte';
const projektKarten = () => lebende('feld_eintrag').filter((x) => x.werte.feld === PROJEKTKARTE && x.werte.benutzer === ich().id && x.werte.aus !== true)
  .map((x) => { const [projekt = '', art = ''] = String(x.werte.text ?? '').split('|'); return { x, projekt, art }; }).filter((k) => sicht.projekt?.[k.projekt] && !sicht.projekt[k.projekt]!.geloescht);
const [projektKarteNeu, setProjektKarteNeu] = createSignal(false);
function ProjektKarteFenster() {
  const [projekt, setProjekt] = createSignal(projektId() ?? ''), [art, setArt] = createSignal('lph5');
  const ok = () => {
    if (!projekt()) { hinweis('Bitte ein Projekt wählen.', { art: 'fehler' }); return; }
    const text = `${projekt()}|${art()}`;
    if (!projektKarten().some((k) => String(k.x.werte.text) === text))
      ausfuehren({ objekt: 'feld_eintrag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, feld: PROJEKTKARTE, text, aus: false } }, `Kärtchen „${projektName(projekt())} · ${artName(art())}“`);
    setProjektKarteNeu(false);
  };
  return (
    <Dialog titel="Eigenes Projektkärtchen" onAbbrechen={() => setProjektKarteNeu(false)}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => setProjektKarteNeu(false)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
      <div class="formular">
        <label class="feld"><span>Projekt</span><Auswahlliste titel="Projekt" suchen platzhalter="Projekt wählen …" wert={projekt()} optionen={lebende('projekt').filter((z) => z.werte.status !== 'archiviert').sort(nachNummer).map((z) => ({ wert: z.id, titel: projektTitel(z.werte, ' · ') }))} onWert={setProjekt} /></label>
        <label class="feld"><span>Tätigkeit</span><Auswahlliste titel="Tätigkeit" wert={art()} optionen={ARTEN.map(([wert, titel]) => ({ wert, titel }))} onWert={setArt} /></label>
      </div>
    </Dialog>
  );
}
/** Kärtchen zum Hineinziehen (wie bisher): das gewählte und die Projekte der letzten zwei Wochen zuerst, dann Büro. */
const karten = createMemo((): Karte[] => {
  const grenze = verschoben(heuteIso(), -14), oft = new Map<string, number>();
  for (const z of lebende('zeit_eintrag')) if (String(z.werte.tag) >= grenze && z.werte.projekt) oft.set(String(z.werte.projekt), (oft.get(String(z.werte.projekt)) ?? 0) + 1);
  // × an den Projekten der letzten zwei Wochen (Wunsch 16.12.2026): „nicht mehr anbieten“ – das gewählte Projekt steht immer da
  const weg = new Set(nichtAnbieten().map((x) => String(x.werte.text)));
  const ids = [...new Set([...(projektId() ? [projektId()!] : []), ...[...oft].sort((a, b) => b[1] - a[1]).map(([id]) => id).filter((id) => !weg.has(id))])].filter((id) => sicht.projekt?.[id]).slice(0, 7);
  return [...ids.map((id) => ({ id, titel: projektName(id), projekt: id, art: 'lph5',
      ...(id === projektId() ? {} : { weg: () => ausfuehren({ objekt: 'feld_eintrag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, feld: NICHT_ANBIETEN, text: id, aus: true } }, `„${projektName(id)}“ nicht mehr anbieten`) }) })),
    ...projektKarten().map((k) => ({ id: `pk:${k.x.id}`, titel: `${projektName(k.projekt)} · ${artName(k.art)}`, projekt: k.projekt, art: k.art,
      weg: () => ausfuehren({ objekt: 'feld_eintrag', art: 'loeschen', objektId: k.x.id }, `„${projektName(k.projekt)} · ${artName(k.art)}“ nicht mehr anbieten`) })),
    { id: 'buero', titel: 'Büro', projekt: '', art: 'buero' },
    ...freieKarten().map((x) => ({ id: `frei:${x.id}`, titel: String(x.werte.text), projekt: '', art: 'buero', notiz: String(x.werte.text),
      weg: () => ausfuehren({ objekt: 'feld_eintrag', art: 'loeschen', objektId: x.id }, `„${String(x.werte.text)}“ nicht mehr anbieten`) }))];
});
/** Tag bestätigen (Schreibtisch und Handy): ohne Erfasstes gilt die Arbeitszeit des Tages (wie bisher, Entscheidung 16.11.2026).
 *  Vorschläge gehen nicht mit (Wunsch 14.12.2026) – sie bleiben Vorschläge und stehen nach dem Wiederöffnen wieder da. */
function tagBestaetigen(t: string, x: { kommen: string; gehen: string; kommenVorgabe: string; gehenVorgabe: string; pause: number | null; abw: string }) {
  const kommen = x.kommen || x.kommenVorgabe, gehen = x.gehen || x.gehenVorgabe;
  if ((!kommen || !gehen) && !x.abw) { hinweis('Ohne Kommen und Gehen lässt sich der Tag nicht bestätigen.', { art: 'fehler' }); return; }
  tagSetzen(t, { kommen, gehen, pause: x.pause, bestaetigt: new Date().toISOString().slice(0, 16).replace('T', ' ') }, `${tagname(t)} bestätigt`);
}
/** Was der Strahl eines Tages zeigt. */
function strahlTag(t: string, vorschlaege: Vorschlag[]): StrahlTag {
  const r = rechnung(t);
  return { tag: t, heute: t === heuteIso(), fest: r.bestaetigt, takt: takt(), eintraege: zeitenAm(t).map(alsEintrag),
    vorschlaege: vorschlaege.map((v) => ({ ...v, notiz: '', woher: woher(v) })),
    pausen: r.pausen, pausenFest: r.pausenFest, kommen: minuten(r.kommen || r.kommenVorgabe), gehen: minuten(r.gehen || r.gehenVorgabe), kommenFest: r.kommenFest, gehenFest: r.gehenFest };
}
/** Was der Strahl tun lässt – je ein Schritt mit Rückgängig. */
function aktionenFuer(t: string): StrahlAktionen {
  const E = () => zeitenAm(t).map(alsEintrag);
  return {
    zeit: (id, von, bis) => { const b = zeitenBefehle(t, E().map((e) => (e.id === id ? { ...e, von: hm(von), bis: hm(bis) } : e)), id); if (b.length) ausfuehrenMehrere(b, 'Zeit verschoben'); },
    neu: (von, bis, projekt, art, notiz = '') => { const id = neueKennung(); ausfuehrenMehrere(zeitenBefehle(t, [...E(), { id, von: hm(von), bis: hm(bis), projekt, art, notiz, quelle: 'hand' }], id), 'Zeit eingetragen'); },
    loeschen: (id) => ausfuehren({ objekt: 'zeit_eintrag', art: 'loeschen', objektId: id }, 'Zeit gelöscht'),
    vorschlag: (v, von, bis) => { const id = neueKennung(); ausfuehrenMehrere(zeitenBefehle(t, [...E(), { ...v, id, von: hm(von), bis: hm(bis), notiz: '' }], id), 'Vorschlag übernommen'); },
    verwerfen: (v) => tagSetzen(t, { verworfen: JSON.stringify([...verworfenLesen(t), [minuten(v.von), minuten(v.bis)]]) }, 'Vorschlag verworfen'),
    pausen: (P, titel) => ausfuehrenMehrere(zeitenBefehle(t, E(), P && P.length ? '__p' + (P.length - 1) : undefined, P), titel),
    kommenGehen: (k, m) => tagSetzen(t, { [k]: hm(m) }, k === 'kommen' ? `Kommen auf ${hm(m)}` : `Gehen auf ${hm(m)}`),
    // Woche (wie bisher): auf einen anderen Tag gezogen – dort neu eingeordnet, hier entfernt; ein Schritt Rückgängig
    andererTag: (id, ziel, von, bis) => {
      const e = E().find((x) => x.id === id); if (!e || !!tagZeile(ziel)?.werte.bestaetigt) { if (e) hinweis(`${tagname(ziel)} ist bestätigt – erst wieder öffnen.`, { art: 'fehler' }); return; }
      const neu = neueKennung();
      ausfuehrenMehrere([{ objekt: 'zeit_eintrag', art: 'loeschen', objektId: id }, ...zeitenBefehle(ziel, [...zeitenAm(ziel).map(alsEintrag), { ...e, id: neu, von: hm(von), bis: hm(bis) }], neu)], `Zeit auf ${tagname(ziel)} verschoben`);
    },
  };
}

// Ausschnitt des Strahls in „Mein Tag“ (wie bisher im Browser gemerkt, bis „Arbeitszeit“ ihn zurücksetzt)
const [strahlSicht, sichtSetzen] = createSignal<[number, number] | null>(holen<[number, number] | null>('zeiten.sicht', null));
const setSicht = (x: [number, number] | null) => { sichtSetzen(x); if (x) merken('zeiten.sicht', x); else vergessen('zeiten.sicht'); };

/** Mehrere markierte Blöcke (Mausrahmen, auch über mehrere Tage der Woche) – ein Schritt Rückgängig. */
const MEHRERE: StrahlMehrere = {
  loeschen: (m) => {
    const B: Vorlage[] = []; let n = 0;
    for (const [t, g] of Object.entries(m)) {
      B.push(...g.e.map((id) => ({ objekt: 'zeit_eintrag', art: 'loeschen' as const, objektId: id })));
      const w: Record<string, Wert> = {};
      if (g.v.length) w.verworfen = JSON.stringify([...verworfenLesen(t), ...g.v.map((v) => [minuten(v.von), minuten(v.bis)])]);
      if (g.p.length) w.pausen = JSON.stringify(strahlTag(t, []).pausen.filter((_, i) => !g.p.includes(i)));
      if (Object.keys(w).length) B.push(tagBefehl(t, w));
      n += g.e.length + g.p.length + g.v.length;
    }
    if (B.length) ausfuehrenMehrere(B, n === 1 ? 'Zeit gelöscht' : `${n} Zeiten gelöscht`);
  },
  uebernehmen: (m) => {
    const B: Vorlage[] = []; let n = 0;
    for (const [t, g] of Object.entries(m)) if (g.v.length) { B.push(...zeitenBefehle(t, [...zeitenAm(t).map(alsEintrag), ...g.v.map((v) => ({ ...v, id: neueKennung(), notiz: '' }))])); n += g.v.length; }
    if (B.length) ausfuehrenMehrere(B, n === 1 ? 'Vorschlag übernommen' : `${n} Vorschläge übernommen`); else hinweis('Unter den markierten sind keine Vorschläge.');
  },
};

function MeinTag(_: Mitte) {
  const r = createMemo(() => rechnung(tag()));
  const zeiten = createMemo(() => zeitenAm(tag()).map(alsEintrag));
  const vor = createMemo((): Vorschlag[] => {
    const p = pulsTag(); if (r().bestaetigt) return [];
    const j = p?.jetzt.startsWith(tag()) ? Number(p.jetzt.slice(11, 13)) * 60 + Number(p.jetzt.slice(14, 16)) + 1 : null;
    // vor Ort (iPhone): Baustelle und geschätzte Fahrt – eine erfasste Fahrt dieser Richtung ersetzt die geschätzte
    const besuche = lebende('vorort_besuch').filter((b) => b.werte.tag === tag()).map((b) => ({ projekt: String(b.werte.projekt ?? ''), von: String(b.werte.von ?? ''), bis: String(b.werte.bis ?? '') }));
    const echt = (pr: string, ri: 'hin' | 'zurueck') => zeiten().some((e) => e.quelle === 'unterwegs' && e.projekt === pr && e.notiz === (ri === 'hin' ? 'zur Baustelle' : 'zurück ins Büro'));
    return vorschlaege(p?.pulse ?? [], zeiten(), verworfenLesen(tag()), takt(), j, vorOrt(besuche, echt));
  });
  const uebernehmen = (v: Vorschlag[]) => { const id = neueKennung(); ausfuehrenMehrere(zeitenBefehle(tag(), [...zeiten(), ...v.map((x, i) => ({ ...x, id: i ? neueKennung() : id, notiz: '' }))], v.length === 1 ? id : undefined), v.length === 1 ? 'Vorschlag übernommen' : `${v.length} Vorschläge übernommen`); };
  const verwerfen = (v: Vorschlag) => tagSetzen(tag(), { verworfen: JSON.stringify([...verworfenLesen(tag()), [minuten(v.von), minuten(v.bis)]]) }, 'Vorschlag verworfen');
  const k = createMemo(() => kontoHeute(person(), kalender()));
  const fest = () => r().bestaetigt;
  const bereich = (): [number, number] => strahlSicht() ?? bereichVon([strahlTag(tag(), vor())]);
  const aendern = (e: Eintrag, w: Partial<Eintrag>, titel: string) => zeitenSchreiben(tag(), zeiten().map((x) => (x.id === e.id ? { ...x, ...w } : x)), e.id, titel);
  // „＋ Zeit“ wie bisher: eine neue Zeile ab dem Ende der letzten Zeit – gespeichert wird sie mit der ersten Angabe (sonst verbände sie
  // sich gleich mit der Zeile davor)
  const [entwurf, setEntwurf] = createSignal<Eintrag | null>(null);
  const neueZeit = () => {
    const von = minuten(zeiten().at(-1)?.bis) ?? minuten(r().kommen) ?? minuten(r().kommenVorgabe) ?? 8 * 60;
    setEntwurf({ von: hm(von), bis: hm(Math.min(24 * 60, von + 60)), projekt: projektId() ?? '', art: projektId() ? 'lph5' : 'buero', notiz: '', quelle: 'hand' });
  };
  const entwurfSpeichern = (w: Partial<Eintrag>) => { const id = neueKennung(); zeitenSchreiben(tag(), [...zeiten(), { ...entwurf()!, ...w, id }], id, 'Zeit angelegt'); setEntwurf(null); };
  const zeilen = () => [...zeiten(), ...(entwurf() ? [entwurf()!] : [])];
  const setzen = (e: Eintrag, w: Partial<Eintrag>, titel: string) => (e.id ? aendern(e, w, titel) : entwurfSpeichern(w));
  const bestaetigen = () => tagBestaetigen(tag(), r());
  return (
    <div class="zt-seite">
      <Datumsleiste />
      <Show when={r().feiertag}><p class="still-text">{r().feiertag}</p></Show>
      <div class="zt-zahlen">
        <span><small>Soll</small><b>{dauer(r().soll)}</b></span>
        <span><small>Ist</small><b>{dauer(r().ist)}</b></span>
        <span><small>Projekte</small><b>{dauer(r().projekt)}</b></span>
        <span><small>Saldo bis heute</small><b classList={{ gut: k().saldo > 0, gefahr: k().saldo < 0 }}>{dauer(k().saldo, true)}</b></span>
        <span><small>Urlaub übrig</small><b>{k().urlaubRest.toLocaleString('de-DE')} Tage</b></span>
      </div>
      <Show when={k().offen.length}><p class="kos-hinweis" role="note">{k().offen.length} {k().offen.length === 1 ? 'Tag ist' : 'Tage sind'} noch nicht bestätigt:{' '}
        <For each={k().offen.slice(0, 6)}>{(t) => <button type="button" class="knopf klein" onClick={() => setTag(t)}>{tagname(t)}</button>}</For></p></Show>
      <Ausschnitt bereich={bereich()} setzen={setSicht} />
      <Zeitstrahl d={strahlTag(tag(), vor())} bereich={bereich()} projektName={projektName} artName={artName} projekte={karten} aktionen={aktionenFuer(tag())} onAusschnitt={setSicht} mehrere={MEHRERE} />
      <Show when={!r().bestaetigt}><Ablage karten={[...karten(), { id: 'pause', titel: 'Pause', projekt: '', art: '', pause: true }]} frei={freiDazu} projektKarte={() => setProjektKarteNeu(true)} /></Show>
      <Show when={projektKarteNeu()}><ProjektKarteFenster /></Show>
      <div class="zt-arbeitszeit" role="group" aria-label="Arbeitszeit">
        <label>Kommen <Uhr titel="Kommen" wert={tagZeile(tag())?.werte.kommen as string ?? ''} vorgabe={r().kommen || r().kommenVorgabe} gesperrt={fest()} onWert={(w) => tagSetzen(tag(), { kommen: w }, 'Kommen eingetragen')} /></label>
        <label>Gehen <Uhr titel="Gehen" wert={tagZeile(tag())?.werte.gehen as string ?? ''} vorgabe={r().gehen || r().gehenVorgabe} gesperrt={fest()} onWert={(w) => tagSetzen(tag(), { gehen: w }, 'Gehen eingetragen')} /></label>
        <label>Pause <FeldEingabe feld={ZAHL} ohneBeschriftung gesperrt={fest()} wert={r().pauseAuto ? null : r().pause} erbe={{ wert: r().pause, von: 'aus den Zeiten, mindestens gesetzlich' }}
          onWert={(w) => tagSetzen(tag(), { pause: w }, 'Pause eingetragen')} /> min</label>
        <label>Abwesenheit <Auswahlliste titel="Abwesenheit" gesperrt={fest()} wert={r().abw} optionen={[{ wert: '', titel: '–' }, ...ABW.map(([wert, titel]) => ({ wert, titel }))]}
          onWert={(w) => tagSetzen(tag(), { abw: w, ...(w && !tagZeile(tag())?.werte.vertretung && standardVertretung() ? { vertretung: standardVertretung() } : {}) }, w ? `${abwName[w]} eingetragen` : 'Abwesenheit entfernt')} /></label>
        <label>Vertretung <FeldEingabe feld={ANTRAG_FELDER.vertretung!} ohneBeschriftung gesperrt={fest() || !r().abw} wert={(tagZeile(tag())?.werte.vertretung as string) || null}
          onWert={(w) => tagSetzen(tag(), { vertretung: String(w ?? '') }, 'Vertretung eingetragen')} /></label>
      </div>
      <table class="kos-zeilen zt-zeiten" ref={spaltenZiehbar('zeiten.tag')} aria-label="Zeiten">
        <thead><tr><th data-spalte="von">Von</th><th data-spalte="bis">Bis</th><th data-spalte="projekt">Projekt</th><th data-spalte="art">Tätigkeit</th><th data-spalte="notiz">Notiz</th><th data-spalte="dauer" class="z">Dauer</th><th data-spalte="weg" /></tr></thead>
        <tbody>
          <For each={zeilen()} fallback={<tr><td colspan="7" class="still-text">Noch keine Zeiten an diesem Tag.</td></tr>}>{(e) => <tr data-id={e.id ?? 'neu'} classList={{ 'zt-neu': !e.id }}>
            <td><Uhr titel="Von" wert={e.von} gesperrt={fest()} onWert={(w) => w && setzen(e, { von: w }, 'Zeit geändert')} /></td>
            <td><Uhr titel="Bis" wert={e.bis} gesperrt={fest()} onWert={(w) => w && setzen(e, { bis: w }, 'Zeit geändert')} /></td>
            <td><Auswahlliste titel="Projekt" gesperrt={fest()} wert={e.projekt} optionen={projektOptionen()} platzhalter="Projekt wählen" onWert={(w) => setzen(e, { projekt: w }, 'Projekt geändert')} /></td>
            <td><Auswahlliste titel="Tätigkeit" gesperrt={fest()} wert={e.art} optionen={ARTEN.map(([wert, titel]) => ({ wert, titel }))} onWert={(w) => setzen(e, { art: w }, 'Tätigkeit geändert')} /></td>
            <td><FeldEingabe feld={TEXT('notiz', 'Notiz')} ohneBeschriftung gesperrt={fest()} wert={e.notiz || null} onWert={(w) => setzen(e, { notiz: String(w ?? '') }, 'Notiz geändert')} /></td>
            <td class="z">{dauer(Math.max(0, (minuten(e.bis) ?? 0) - (minuten(e.von) ?? 0)))}</td>
            <td><Show when={!fest()}><button type="button" class="knopf klein" aria-label="Zeit entfernen" title="Zeit entfernen" onClick={() => (e.id ? ausfuehren({ objekt: 'zeit_eintrag', art: 'loeschen', objektId: e.id }, 'Zeit entfernt') : setEntwurf(null))}>✕</button></Show></td>
          </tr>}</For>
          <For each={vor()}>{(v) => <tr class="zt-vorschlag" title="Vorschlag aus der Arbeit in der Plattform – zählt erst, wenn er übernommen oder der Tag bestätigt ist">
            <td>{v.von}</td><td>{v.bis}</td>
            <td>{v.projekt ? projektTitel(sicht.projekt?.[v.projekt]?.werte) : 'ohne Projekt'}</td>
            <td>{ARTEN.find(([k]) => k === v.art)?.[1] ?? v.art}</td>
            <td class="still-text klein-text">{woher(v)}</td>
            <td class="z">{dauer((minuten(v.bis) ?? 0) - (minuten(v.von) ?? 0))}</td>
            <td class="zt-knoepfe"><button type="button" class="knopf klein" title="Vorschlag übernehmen" onClick={() => uebernehmen([v])}>✓</button>
              <button type="button" class="knopf klein" title="Vorschlag verwerfen" aria-label="Vorschlag verwerfen" onClick={() => verwerfen(v)}>✕</button></td>
          </tr>}</For>
        </tbody>
      </table>
      <Show when={vor().length > 1}><p><button type="button" class="knopf klein" onClick={() => uebernehmen(vor())}>Alle {vor().length} Vorschläge übernehmen</button></p></Show>
      <div class="knopf-reihe zt-unten">
        <Show when={!fest()}><button type="button" class="knopf" disabled={!!entwurf()} onClick={neueZeit}>＋ Zeit</button></Show>
        <span class="zt-luecke" />
        <Show when={fest()} fallback={<button type="button" class="knopf haupt" onClick={bestaetigen}>Tag bestätigen</button>}>
          <span class="still-text">Bestätigt am {String(tagZeile(tag())?.werte.bestaetigt ?? '').replace(/^(\d{4})-(\d\d)-(\d\d)/, '$3.$2.$1')}</span>
          <button type="button" class="knopf" onClick={() => tagSetzen(tag(), { bestaetigt: '' }, 'Tag wieder geöffnet')}>Noch einmal bearbeiten</button>
        </Show>
      </div>
    </div>
  );
}

function Woche(_: Mitte) {
  const montag = () => verschoben(tag(), -wochentag(tagAus(tag())));
  const tageW = createMemo(() => tage(montag(), verschoben(montag(), 6)).map(rechnung));
  const projekte = createMemo(() => {
    const m = new Map<string, number>();
    for (const t of tage(montag(), verschoben(montag(), 6))) for (const e of zeitenAm(t).map(alsEintrag)) m.set(e.projekt, (m.get(e.projekt) ?? 0) + Math.max(0, (minuten(e.bis) ?? 0) - (minuten(e.von) ?? 0)));
    return [...m].sort((a, b) => b[1] - a[1]);
  });
  const pName = (id: string) => (id ? projektName(id) : 'ohne Projekt');
  return (
    <div class="zt-seite">
      <div class="zt-leiste">
        <button type="button" class="knopf klein" aria-label="Woche davor" onClick={() => setTag(verschoben(tag(), -7))}>◀</button>
        <b class="zt-datum">Woche {tagname(montag())} – {tagname(verschoben(montag(), 6))}</b>
        <button type="button" class="knopf klein" aria-label="Woche danach" onClick={() => setTag(verschoben(tag(), 7))}>▶</button>
      </div>
      <div class="zt-wstrahl">
        <For each={tageW()}>{(r) => <div class="zt-wzeile">
          <button type="button" class="knopf-link" onClick={() => { setTag(r.tag); appOeffnen('zeiten', 'tag'); }}>{tagname(r.tag)}<small>{r.feiertag || (r.abw ? abwName[r.abw] : '')}</small></button>
          <Zeitstrahl d={strahlTag(r.tag, [])} bereich={bereichVon(tageW().map((x) => strahlTag(x.tag, [])))} klein projektName={projektName} artName={artName} projekte={karten} aktionen={aktionenFuer(r.tag)} mehrere={MEHRERE} />
          <span class="klein-text">{r.kommen && r.gehen ? `${r.kommen}–${r.gehen}` : ''} <b>{dauer(r.ist)}</b></span>
        </div>}</For>
      </div>
      <table class="kos-zeilen" ref={spaltenZiehbar('zeiten.woche')} aria-label="Woche">
        <thead><tr><th data-spalte="tag">Tag</th><th data-spalte="zeit">Kommen – Gehen</th><th data-spalte="pause" class="z">Pause</th><th data-spalte="soll" class="z">Soll</th><th data-spalte="ist" class="z">Ist</th><th data-spalte="stand">Stand</th></tr></thead>
        <tbody>
          <For each={tageW()}>{(r) => <tr class="zt-klick" onClick={() => { setTag(r.tag); appOeffnen('zeiten', 'tag'); }}>
            <td>{tagname(r.tag)}<Show when={r.feiertag}><div class="still-text klein-text">{r.feiertag}</div></Show></td>
            <td>{r.kommen && r.gehen ? `${r.kommen} – ${r.gehen}` : '–'}</td><td class="z">{r.pause ? `${r.pause} min` : ''}</td>
            <td class="z">{dauer(r.soll)}</td><td class="z">{dauer(r.ist)}</td>
            <td>{r.abw ? abwName[r.abw] : r.bestaetigt ? '✓ bestätigt' : r.tag < heuteIso() && (r.soll || r.projekt) ? <span class="gefahr-text">offen</span> : ''}</td>
          </tr>}</For>
          <tr class="summe"><td colspan="3">Woche</td><td class="z">{dauer(tageW().reduce((s, r) => s + r.soll, 0))}</td><td class="z">{dauer(tageW().reduce((s, r) => s + r.ist, 0))}</td><td /></tr>
        </tbody>
      </table>
      <Show when={projekte().length}>
        <h3>Projektzeiten der Woche</h3>
        <table class="kos-summen klein"><tbody><For each={projekte()}>{([p, m]) => <tr><td>{pName(p)}</td><td class="z">{dauer(m)}</td></tr>}</For></tbody></table>
      </Show>
    </div>
  );
}

/** Ein Tag im Monatskalender: Abwesenheit, Feiertag oder Ist – rechnet mit, wenn sich der Tag ändert. */
function Zelle(p: { t: string; gewaehlt: boolean; onKlick: (e: MouseEvent) => void }) {
  const r = createMemo(() => rechnung(p.t));
  const beantragt = () => !r().abw && r().soll > 0 && lebende('zeit_antrag').some((a) => a.werte.status === 'offen' && String(a.werte.von) <= p.t && String(a.werte.bis) >= p.t);
  return <button type="button" role="gridcell" class="zt-zelle" aria-selected={p.gewaehlt} classList={{ frei: !r().soll && !r().abw, heute: p.t === heuteIso(), [`abw-${WIRKUNG[r().abw] ?? ''}`]: !!r().abw }}
    title={[r().feiertag, r().abw && abwName[r().abw], r().bestaetigt && 'bestätigt'].filter(Boolean).join(' · ')} onClick={(e) => p.onKlick(e)} onDblClick={() => { setTag(p.t); appOeffnen('zeiten', 'tag'); }}>
    <b>{Number(p.t.slice(8))}</b><small>{r().abw ? abwName[r().abw] : beantragt() ? 'beantragt' : r().feiertag ? r().feiertag : r().bestaetigt || r().ist ? dauer(r().ist) : ''}</small></button>;
}
const kurzTag = (t: string) => `${t.slice(8, 10)}.${t.slice(5, 7)}.`;
const statusText = (a: Zeile) => (a.werte.rueckzug ? 'Zurückziehen erbeten' : ANTRAG_STATUS.find((s) => s.wert === a.werte.status)?.titel ?? '');
const ANTRAG_FELDER: Record<string, Feld> = { notiz: { name: 'notiz', titel: 'Notiz', art: 'text' }, vertretung: { name: 'vertretung', titel: 'Vertretung', art: 'text' } };
/** Urlaub beantragen (wie bisher): Zeitraum aus der Auswahl, Art, Notiz, Vertretung – Arbeitstage gezählt. */
function AntragDialog(p: { von: string; bis: string; art: string; onZu: () => void }) {
  const [art, setArt] = createSignal(p.art), [notiz, setNotiz] = createSignal(''), [vertretung, setVertretung] = createSignal(standardVertretung());
  const n = () => tage(p.von, p.bis).filter((t) => sollMin(person(), t, kalender()) > 0).length * (art() === 'urlaub_halb' ? 0.5 : 1);
  const ok = () => {
    if (!n()) { hinweis('Im Zeitraum gibt es keinen Arbeitstag.', { art: 'fehler' }); return; }
    if (lebende('zeit_antrag').some((a) => ['offen', 'genehmigt'].includes(String(a.werte.status)) && String(a.werte.von) <= p.bis && String(a.werte.bis) >= p.von)) { hinweis('Für diesen Zeitraum gibt es schon einen Antrag.', { art: 'fehler' }); return; }
    ausfuehren({ objekt: 'zeit_antrag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, von: p.von, bis: p.bis, art: art(), tage: n(), notiz: notiz(), vertretung: vertretung(), status: 'offen' } }, `${abwName[art()]} beantragt`);
    p.onZu();
  };
  return <Dialog titel="Abwesenheit beantragen" onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>Beantragen</button></>}>
    <div class="formular">
      <p><b>{tagname(p.von)}{p.bis !== p.von ? ` – ${tagname(p.bis)}` : ''}</b> · {n().toLocaleString('de-DE')} {n() === 1 ? 'Arbeitstag' : 'Arbeitstage'}</p>
      <Auswahlliste titel="Art" wert={art()} optionen={ABW.filter(([w]) => ANTRAG_ARTEN.includes(w)).map(([wert, titel]) => ({ wert, titel }))} onWert={setArt} />
      <FeldEingabe feld={ANTRAG_FELDER.vertretung!} wert={vertretung() || null} onWert={(w) => setVertretung(String(w ?? ''))} />
      <FeldEingabe feld={ANTRAG_FELDER.notiz!} wert={notiz() || null} onWert={(w) => setNotiz(String(w ?? ''))} />
    </div>
  </Dialog>;
}

/** Büroleitung: offene Anträge entscheiden (wie bisher) – mit Resturlaub und wer sonst weg ist. Die Anträge kommen vom Server. */
interface Antrag { id: string; name: string; von: string; bis: string; art: string; tage: number; notiz: string; vertretung: string; status: string; antwort: string; rueckzug: boolean; rest: number; beantragt: number; auchWeg: { name: string; von: string; bis: string; status: string }[] }
export function Antraege() {
  const [liste, { refetch }] = createResource(() => ruf<{ antraege: Antrag[] }>('/api/zeiten/antraege').catch((e: Error) => { fehlerMelden(e); return { antraege: [] }; }));
  const [ablehnen, setAblehnen] = createSignal<{ a: Antrag; aktion: string } | null>(null);
  const [grund, setGrund] = createSignal('');
  const entscheiden = async (a: Antrag, aktion: string, antwort = '') => {
    try { await ruf('/api/zeiten/antrag', { id: a.id, aktion, antwort }); hinweis(aktion === 'genehmigen' ? `${a.name}: genehmigt` : aktion === 'ablehnen' ? `${a.name}: abgelehnt` : 'Entschieden'); void refetch(); }
    catch (e) { fehlerMelden(e); }
  };
  const offen = () => liste()?.antraege.filter((a) => a.status === 'offen' || a.rueckzug) ?? [];
  const sonst = () => liste()?.antraege.filter((a) => !(a.status === 'offen' || a.rueckzug)) ?? [];
  const Zeitraum = (q: { a: Antrag }) => <>{abwName[q.a.art]} {kurzTag(q.a.von)}{q.a.bis !== q.a.von ? `–${kurzTag(q.a.bis)}` : ''} · {q.a.tage.toLocaleString('de-DE')} Tage</>;
  return (
    <div class="zt-seite">
      <h3>Offen</h3>
      <Show when={offen().length} fallback={<p class="still-text">{liste.loading ? 'Wird geladen …' : 'Keine offenen Anträge.'}</p>}>
        <table class="kos-zeilen" aria-label="Offene Anträge"><tbody><For each={offen()}>{(a) => <tr>
          <td><b>{a.name}</b><div><Zeitraum a={a} /></div><div class="still-text klein-text">{[a.vertretung && `Vertretung: ${a.vertretung}`, a.notiz].filter(Boolean).join(' · ')}</div></td>
          <td class="klein-text">Resturlaub {a.rest.toLocaleString('de-DE')} Tage{a.beantragt ? `, davon ${a.beantragt.toLocaleString('de-DE')} beantragt` : ''}
            <Show when={a.auchWeg.length}><div class="warn-text">auch weg: {a.auchWeg.map((x) => `${x.name} ${kurzTag(x.von)}–${kurzTag(x.bis)}${x.status === 'offen' ? ' (beantragt)' : ''}`).join(', ')}</div></Show></td>
          <td class="z zt-knoepfe"><Show when={a.rueckzug} fallback={<>
            <button type="button" class="knopf klein" onClick={() => { setGrund(''); setAblehnen({ a, aktion: 'ablehnen' }); }}>Ablehnen …</button>
            <button type="button" class="knopf klein haupt" onClick={() => void entscheiden(a, 'genehmigen')}>Genehmigen</button></>}>
            <span class="still-text klein-text">möchte zurückziehen </span>
            <button type="button" class="knopf klein" onClick={() => { setGrund(''); setAblehnen({ a, aktion: 'rueckzug_nein' }); }}>Nein …</button>
            <button type="button" class="knopf klein haupt" onClick={() => void entscheiden(a, 'rueckzug_ok')}>Zulassen</button></Show></td>
        </tr>}</For></tbody></table>
      </Show>
      <Show when={sonst().length}><h3>Entschieden</h3>
        <table class="kos-summen klein"><tbody><For each={sonst()}>{(a) => <tr><td>{a.name}</td><td><Zeitraum a={a} /></td><td>{ANTRAG_STATUS.find((s) => s.wert === a.status)?.titel}{a.antwort ? ` · ${a.antwort}` : ''}</td></tr>}</For></tbody></table></Show>
      <Show when={ablehnen()}>{(x) => <Dialog titel={x().aktion === 'ablehnen' ? 'Antrag ablehnen' : 'Zurückziehen ablehnen'} onAbbrechen={() => setAblehnen(null)}
        knoepfe={<><button type="button" class="knopf" onClick={() => setAblehnen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!grund().trim()} onClick={() => { void entscheiden(x().a, x().aktion, grund()); setAblehnen(null); }}>Ablehnen</button></>}>
        <div class="formular"><p>{x().a.name}: <Zeitraum a={x().a} /></p>
          <FeldEingabe feld={{ name: 'grund', titel: 'Begründung (Pflicht)', art: 'text' }} wert={grund() || null} sofort onWert={(w) => setGrund(String(w ?? ''))} /></div>
      </Dialog>}</Show>
    </div>
  );
}

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** Monat davor/danach – derselbe gewählte Tag wie in „Mein Tag“ (Monat & Urlaub, Mitarbeiter:innen). */
function Monatsleiste(p: { nachher?: () => void }) {
  const monat = (n: number) => { const [j, m] = tag().slice(0, 7).split('-').map(Number) as [number, number]; const d = new Date(Date.UTC(j, m - 1 + n, 1)); setTag(d.toISOString().slice(0, 10)); p.nachher?.(); };
  return <div class="zt-leiste">
    <button type="button" class="knopf klein" aria-label="Monat davor" onClick={() => monat(-1)}>◀</button>
    <b class="zt-datum">{MONATE[Number(tag().slice(5, 7)) - 1]} {tag().slice(0, 4)}</b>
    <button type="button" class="knopf klein" aria-label="Monat danach" onClick={() => monat(1)}>▶</button>
  </div>;
}

/** Mitarbeiter:innen (wie bisher): wer wann weg ist – Monat, alle aktiven Personen. Den Grund, offene Anträge und das Urlaubskonto sehen,
 *  wer Urlaub entscheidet, und die Person selbst; bei Kolleg:innen sonst nur „nicht da“. Rechnen und Auswahl macht der Server. */
type TeamPerson = { id: string; name: string; abw: Record<string, string>; soll_woche?: number; urlaub?: number; genommen?: number; rest?: number; krank?: number | null };
/** Stellschraube eintragen (wie bisher in Personal): in der Zeile einer Person von Tag zu Tag ziehen oder einen freien Tag anklicken –
 *  Abwesenheit eintragen bzw. beantragen; in der eigenen Zeile immer, in anderen, wer Urlaub entscheidet. */
export function Team(p: { eintragen?: boolean }) {
  const monat = () => tag().slice(0, 7);
  const [d, { refetch }] = createResource(monat, (m) => ruf<{ alles: boolean; personen: TeamPerson[] }>(`/api/zeiten/team?monat=${m}`).catch((e: Error) => { fehlerMelden(e); return { alles: false, personen: [] }; }));
  const T = createMemo(() => { const [j, m] = monat().split('-').map(Number) as [number, number]; return tage(`${monat()}-01`, new Date(Date.UTC(j, m, 0)).toISOString().slice(0, 10)); });
  const frei = (t: string) => { const w = new Date(`${t}T12:00:00Z`).getUTCDay(); return w === 0 || w === 6 || !!feiertag(t, kalender()); };
  const n = (v: number | undefined) => String(v ?? 0).replace('.', ',');
  // Ziehen (Stellschraube eintragen): ein Tag mit Abwesenheit → zurücknehmen oder löschen, sonst Abwesenheit eintragen
  const darfZiehen = (x: TeamPerson) => !!p.eintragen && (x.id === ich().id || !!d()?.alles);
  const [zug, setZug] = createSignal<{ x: TeamPerson; von: string; bis: string } | null>(null);
  const imZug = (id: string, t: string) => { const z = zug(); if (!z || z.x.id !== id) return false; const [a, b] = [z.von, z.bis].sort(); return t >= a! && t <= b!; };
  const los = () => {
    const z = zug(); if (!z) return; setZug(null);
    const [von, bis] = [z.von, z.bis].sort() as [string, string], a = von === bis ? z.x.abw[von] : '';
    if (a && a !== 'weg') abwesenheitOeffnen(z.x.id, von, () => void refetch());
    else abwesenheitEintragen(z.x.id, z.x.name, von, bis, () => void refetch());
  };
  onMount(() => addEventListener('pointerup', los)); onCleanup(() => removeEventListener('pointerup', los));
  const info = (x: TeamPerson) => (x.urlaub == null ? x.name : `${x.name} · Soll ${n(x.soll_woche)} h/Woche · Urlaub ${n(x.urlaub)} T, genommen/geplant ${n(x.genommen)}, Rest ${n(x.rest)}${x.krank != null ? ` · krank ${x.krank} T im Jahr` : ''}`);
  return (
    <div class="zt-seite">
      <Monatsleiste />
      <Show when={d()} fallback={<p class="still-text">Wird geladen …</p>}>
        <table class="zt-team" aria-label="Wer ist wann weg?">
          <thead><tr><th class="zt-tn" />
            <For each={T()}>{(t) => <th classList={{ frei: frei(t) }} title={feiertag(t, kalender()) || undefined}>{Number(t.slice(8))}</th>}</For>
            <Show when={d()!.alles}><th class="zt-tr" title="Resturlaub im Jahr">Rest</th></Show></tr></thead>
          <tbody><For each={d()!.personen}>{(x) => <tr classList={{ 'zt-ziehbar': darfZiehen(x) }}>
            <td class="zt-tn" title={info(x)}>{x.name}</td>
            <For each={T()}>{(t) => { const a = x.abw[t]; const k = a ? TEAM_ART[a] ?? ['•', ABW.find(([w]) => w === a)?.[1] ?? a] : null;
              // eigene oder (wer Urlaub entscheidet) fremde Abwesenheit: Klick → zurücknehmen oder löschen (wie bisher)
              const klick = !!a && a !== 'weg';
              return <td classList={{ frei: frei(t), [`abw-${a && TEAM_ART[a] ? a : 'weg'}`]: !!a, klickbar: klick, zieh: imZug(x.id, t) }} title={k ? `${tagname(t)}: ${k[1]}${klick ? ' – Klick: zurücknehmen oder löschen' : ''}` : undefined}
                onPointerDown={(e) => { if (e.button === 0 && darfZiehen(x)) { e.preventDefault(); setZug({ x, von: t, bis: t }); } }}
                onPointerEnter={() => { const z = zug(); if (z && z.x.id === x.id) setZug({ ...z, bis: t }); }}
                onClick={klick && !darfZiehen(x) ? () => abwesenheitOeffnen(x.id, t, () => void refetch()) : undefined}>{k?.[0] ?? ''}</td>; }}</For>
            <Show when={d()!.alles}><td class="zt-tr">{x.rest != null ? n(x.rest) : ''}</td></Show>
          </tr>}</For></tbody>
        </table>
        <AbwesenheitFenster />
        <Show when={p.eintragen}><EintragenFenster ich={ich().id} arten={ABW.filter(([w]) => d()!.alles || ANTRAG_ARTEN.includes(w) || ['krank', 'kind_krank', 'berufsschule'].includes(w)).map(([wert, titel]) => ({ wert, titel }))} /></Show>
        <p class="zt-legende"><For each={Object.entries(TEAM_ART).filter(([k]) => !d()!.alles || k !== 'weg')}>{([k, [z, t]]) => <span><i class={`abw-${k}`}>{z}</i>{t}</span>}</For><span><i class="frei" />Wochenende / Feiertag</span></p>
        <Show when={p.eintragen}><p class="still-text klein-text">In einer Zeile von Tag zu Tag ziehen (oder einen freien Tag anklicken): Abwesenheit eintragen bzw. beantragen. Klick auf eine Abwesenheit: zurücknehmen oder löschen.</p></Show>
        <p class="still-text klein-text">{d()!.alles ? 'Den Namen berühren: Soll, Urlaubskonto und Krankheitstage. Wer im Kalender steht, regeln Arbeitszeitmodell („aus“) und Personal („kein Personalstatus“).' : 'Bei Kolleg:innen steht nur, dass sie nicht da sind – den Grund sehen, wer Urlaub entscheidet, und die Person selbst.'}</p>
      </Show>
    </div>
  );
}

/** Mein Arbeitszeitmodell (Wunsch 14.12.2026): jede:r sieht das eigene; ändern Büroleitung, Geschäftsführung oder Admin (Büro → Arbeitszeitmodelle). */
const WT_NAME = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
function MeinModell(): JSX.Element {
  const az = () => person().arbeitszeit ?? azBuero(), zeile = (i: number) => az()[String(i)];
  return <><h4>Mein Arbeitszeitmodell</h4>
    <table class="kos-summen klein" aria-label="Mein Arbeitszeitmodell"><tbody>
      <tr><td>Wochenstunden</td><td class="z">{person().soll_woche.toLocaleString('de-DE')} h</td></tr>
      <For each={[...person().tage].map(Number).sort()}>{(i) => <tr><td>{WT_NAME[i]}</td><td class="z">{zeile(i) ? `${zeile(i)!.von}–${zeile(i)!.bis}${zeile(i)!.pd ? ` · Pause ${zeile(i)!.pd} min` : ''}` : 'frei'}</td></tr>}</For>
      <tr><td>Urlaub im Jahr</td><td class="z">{person().urlaub.toLocaleString('de-DE')} Tage</td></tr>
    </tbody></table>
    <p class="still-text klein-text">{person().arbeitszeit ? 'Eigene Arbeitszeit' : 'Arbeitszeit des Büros'} – ändern können Büroleitung, Geschäftsführung und Admin.</p></>;
}
function Monat(p: Mitte) {
  const erster = () => `${tag().slice(0, 7)}-01`;
  // Stundennachweis des gezeigten Monats als PDF (Entscheidung 08.12.2026) – gedruckt wird ein eingetragener Tag des Monats (nachweisdruck.ts)
  p.setKnoepfe([{ titel: 'Stundennachweis …', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => {
    const m = tag().slice(0, 7), z = lebende('zeit_tag').filter((x) => String(x.werte.tag).startsWith(m)).sort((a, b) => String(a.werte.tag).localeCompare(String(b.werte.tag)))[0];
    if (z) druckOeffnen('zeiten.nachweis', z.id); else hinweis(`Für ${MONATE[Number(m.slice(5)) - 1]} ${m.slice(0, 4)} ist noch nichts eingetragen.`);
  } }]);
  const zellen = createMemo(() => { const a = erster(), vor = wochentag(tagAus(a)), letzter = verschoben(verschoben(a, 32), -Number(verschoben(a, 32).slice(8)));
    return [...Array<string | null>(vor).fill(null), ...tage(a, letzter)]; });
  const [wahl, setWahl] = createSignal<Set<string>>(new Set());
  const [art, setArt] = createSignal('urlaub');
  const [anker, setAnker] = createSignal('');
  const klick = (t: string, e: MouseEvent) => {
    const s = new Set(e.ctrlKey || e.metaKey || e.shiftKey ? wahl() : []);
    if (e.shiftKey && anker()) for (const x of tage(anker() < t ? anker() : t, anker() < t ? t : anker())) s.add(x); else if (s.has(t)) s.delete(t); else s.add(t);
    setAnker(t); setWahl(s);
  };
  const k = createMemo(() => kontoHeute(person(), kalender()));
  const pflicht = () => einst()?.antrag_pflicht !== false && ANTRAG_ARTEN.includes(art());
  const [antrag, setAntrag] = createSignal<{ von: string; bis: string } | null>(null);
  const meine = createMemo(() => lebende('zeit_antrag').filter((a) => a.werte.status === 'offen' || String(a.werte.bis) >= heuteIso() || a.werte.rueckzug)
    .sort((a, b) => String(a.werte.von).localeCompare(String(b.werte.von))));
  const zurueckziehen = (a: Zeile) => {
    if (a.werte.status === 'offen') ausfuehren({ objekt: 'zeit_antrag', art: 'aendern', objektId: a.id, werte: { status: 'zurueckgezogen' } }, 'Antrag zurückgezogen');
    else ausfuehren({ objekt: 'zeit_antrag', art: 'aendern', objektId: a.id, werte: { rueckzug: true } }, 'Zurückziehen erbeten');   // genehmigt: nur mit Zustimmung (wie bisher)
  };
  const eintragen = (abw: string) => {
    // Urlaub & Co. nur an Arbeitstagen (wie bisher); bestätigte Tage bleiben
    const L = [...wahl()].sort().filter((t) => !abw || sollMin(person(), t, kalender()) > 0 || WIRKUNG[abw] === 'arbeitszeit');
    // beantragte Arten (Urlaub …) gehen nur über den Antrag weg – „Zurückziehen“ (wie bisher)
    const ueberAntrag = (t: string) => einst()?.antrag_pflicht !== false && ANTRAG_ARTEN.includes(String(tagZeile(t)?.werte.abw ?? ''));
    const befehle: Vorlage[] = L.flatMap((t): Vorlage[] => { const z = tagZeile(t); if (z?.werte.bestaetigt || ueberAntrag(t)) return [];
      return [z ? { objekt: 'zeit_tag', art: 'aendern', objektId: z.id, werte: { abw } } : { objekt: 'zeit_tag', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, tag: t, abw } }]; });
    if (!befehle.length) { hinweis('An den gewählten Tagen ist nichts einzutragen (keine Arbeitstage oder schon bestätigt).'); return; }
    ausfuehrenMehrere(befehle, abw ? `${abwName[abw]}: ${befehle.length} ${befehle.length === 1 ? 'Tag' : 'Tage'}` : 'Abwesenheit entfernt');
    setWahl(new Set<string>());
  };
  return (
    <div class="zt-seite">
      <Monatsleiste nachher={() => setWahl(new Set<string>())} />
      <div class="zt-zwei">
        <div>
          <div class="zt-kalender" role="grid" aria-label="Monat">
            <For each={['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']}>{(w) => <span class="zt-wt">{w}</span>}</For>
            <For each={zellen()}>{(t) => (t ? <Zelle t={t} gewaehlt={wahl().has(t)} onKlick={(e) => klick(t, e)} /> : <span />)}</For>
          </div>
          <div class="knopf-reihe">
            <Auswahlliste titel="Art" wert={art()} optionen={ABW.map(([wert, titel]) => ({ wert, titel }))} onWert={setArt} />
            <Show when={pflicht()} fallback={<button type="button" class="knopf haupt" disabled={!wahl().size} onClick={() => eintragen(art())}>Eintragen ({wahl().size})</button>}>
              <button type="button" class="knopf haupt" disabled={!wahl().size} onClick={() => { const L = [...wahl()].sort(); setAntrag({ von: L[0]!, bis: L.at(-1)! }); }}>Beantragen …</button></Show>
            <button type="button" class="knopf" disabled={!wahl().size} onClick={() => eintragen('')}>Entfernen</button>
          </div>
          <p class="still-text klein-text">Tage anklicken – mit Strg einzeln dazu, mit Umschalt von–bis. Doppelklick öffnet den Tag.{pflicht() ? ' Urlaub, Frei und Fortbildung werden beantragt; Krank direkt eintragen.' : ''}</p>
        </div>
        <Show when={antrag()}>{(z) => <AntragDialog von={z().von} bis={z().bis} art={art()} onZu={() => { setAntrag(null); setWahl(new Set<string>()); }} />}</Show>
        <section class="kos-karte"><h3>Zeitkonto</h3>
          <table class="kos-summen"><tbody>
            <tr><td>Saldo bis heute</td><td class="z"><b classList={{ gut: k().saldo > 0, gefahr: k().saldo < 0 }}>{dauer(k().saldo, true)} h</b></td></tr>
            <tr><td>Urlaub {heuteIso().slice(0, 4)}</td><td class="z">{k().urlaubAnspruch.toLocaleString('de-DE')} Tage</td></tr>
            <tr><td>genommen</td><td class="z">{k().urlaubGenommen.toLocaleString('de-DE')}</td></tr>
            <tr><td>geplant</td><td class="z">{k().urlaubGeplant.toLocaleString('de-DE')}</td></tr>
            <tr class="summe"><td>übrig</td><td class="z">{k().urlaubRest.toLocaleString('de-DE')}</td></tr>
            <tr><td>Krank</td><td class="z">{k().krank} Tage</td></tr>
          </tbody></table>
          <Show when={k().offen.length}><p class="still-text klein-text">{k().offen.length} offene Tage – sie zählen erst nach dem Bestätigen.</p></Show>
          <MeinModell />
          <Show when={meine().length}><h4>Meine Anträge</h4>
            <table class="kos-summen klein" aria-label="Meine Anträge"><tbody><For each={meine()}>{(a) => <tr>
              <td>{abwName[String(a.werte.art)]} {kurzTag(String(a.werte.von))}{a.werte.bis !== a.werte.von ? `–${kurzTag(String(a.werte.bis))}` : ''}
                <div class="still-text klein-text">{statusText(a)}{a.werte.antwort ? ` · ${String(a.werte.antwort)}` : ''}</div></td>
              <td class="z"><Show when={(a.werte.status === 'offen' || (a.werte.status === 'genehmigt' && String(a.werte.von) > heuteIso())) && !a.werte.rueckzug}>
                <button type="button" class="knopf klein" onClick={() => zurueckziehen(a)}>{a.werte.status === 'offen' ? 'Zurückziehen' : 'Zurückziehen erbitten'}</button></Show>
                <button type="button" class="knopf klein still" title="Urlaubsantrag als PDF – drucken, senden, ablegen" onClick={() => druckOeffnen('zeiten.antrag', a.id)}>PDF …</button></td>
            </tr>}</For></tbody></table></Show>
        </section>
      </div>
    </div>
  );
}

/** Stoppuhr und Fahrt (wie bisher immer in der Menüleiste): starten – anhalten trägt die Zeit ein (sie geht vor, was sie überdeckt). */
const RICHTUNG: Record<string, string> = { hin: 'zur Baustelle', zurueck: 'zurück ins Büro', andere: 'Fahrt' };
const lauf = () => lebende('zeit_lauf')[0];
const jetztHm = () => { const n = new Date(); return { tag: heuteIso(), uhr: hm(n.getHours() * 60 + n.getMinutes()) }; };
function laufStarten(fahrt?: string) {
  const { tag: t, uhr } = jetztHm(), pr = projektId() ?? '';
  ausfuehren({ objekt: 'zeit_lauf', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, start: `${t} ${uhr}`, projekt: pr || null, art: fahrt ? 'fahrt' : pr ? 'lph5' : 'buero', notiz: '',
    fahrt: fahrt ? JSON.stringify({ richtung: fahrt }) : '' } }, fahrt ? `Fahrt ${RICHTUNG[fahrt]} gestartet` : 'Stoppuhr gestartet');
}
function laufAnhalten() {
  const l = lauf(); if (!l) return;
  const t = String(l.werte.start).slice(0, 10), v = String(l.werte.start).slice(11), j = jetztHm(), bis = j.tag === t ? j.uhr : '23:59';
  const fahrt = l.werte.fahrt ? (JSON.parse(String(l.werte.fahrt)) as { richtung?: string }) : null;
  const weg: Vorlage = { objekt: 'zeit_lauf', art: 'loeschen', objektId: l.id };
  if ((minuten(bis) ?? 0) - (minuten(v) ?? 0) < 1) { ausfuehrenMehrere([weg], 'Stoppuhr verworfen'); return; }
  const id = neueKennung();
  ausfuehrenMehrere([weg, ...zeitenBefehle(t, [...zeitenAm(t).map(alsEintrag), { id, von: v, bis, projekt: String(l.werte.projekt ?? ''), art: String(l.werte.art || 'sonst'), notiz: fahrt ? RICHTUNG[fahrt.richtung ?? ''] ?? 'Fahrt' : String(l.werte.notiz ?? ''), quelle: fahrt ? 'unterwegs' : 'stoppuhr' }], id)],
    `${fahrt ? 'Fahrt' : 'Stoppuhr'} ${v}–${bis} eingetragen`);
}
export const ZEITEN_OBEN: Anpassung = { ohneNeu: true, linksTitel: 'Zeiten', menueMitte: () => <></>,
  knoepfe: () => [{ titel: 'Heute', zeichen: 'kalender', gruppe: 'Tag', tun: () => { setTag(heuteIso()); void ichNeu(); } },
    ...(lauf() ? [{ titel: `${lauf()!.werte.fahrt ? '🚗 Aussteigen' : '⏱ Anhalten'} (seit ${String(lauf()!.werte.start).slice(11)})`, zeichen: 'uhr', gruppe: 'Läuft', haupt: true, tun: laufAnhalten }]
      : [{ titel: 'Stoppuhr', zeichen: 'uhr', gruppe: 'Erfassen', tun: () => laufStarten() },
        { titel: 'Fahrt …', zeichen: 'fahrt', gruppe: 'Erfassen', tun: (e: MouseEvent) => zeigeMenue(e, Object.entries(RICHTUNG).map(([k, t]) => ({ titel: `Einsteigen – ${t}`, tun: () => laufStarten(k) }))) }])] };
/** Auswertung (wie bisher, für die Büroleitung): Stunden je Projekt und Tätigkeit, Kosten nach Stundensatz – eine Tabelle wie jede
 *  (Spalten wählen, sortieren, filtern), Excel über die Menüleiste. Die Summen rechnet der Server (die Zeiten sieht jede:r nur für sich). */
const AUSWERTUNG: ObjektModell = { name: 'zeit_auswertung', titel: 'Projekt', titelMehrzahl: 'Projektzeiten', anzeigeFeld: 'projekt', rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [{ name: 'projekt', titel: 'Projekt', art: 'text', inListe: true, breite: 260 }, { name: 'gesamt', titel: 'Stunden', art: 'zahl', inListe: true, breite: 90 },
    ...ARTEN.map(([k, t]) => ({ name: k, titel: t.replace(/^LPh (\d) .*/, 'LPh $1'), art: 'zahl' as const, inListe: !['fahrt', 'sonst'].includes(k), breite: 72 })),
    { name: 'kosten', titel: 'Kosten (€)', art: 'zahl', inListe: true, breite: 110 }, { name: 'personen', titel: 'Wer', art: 'text', inListe: true, breite: 260 }] };
function Auswertung(p: Mitte) {
  const [d] = createResource(() => ruf<{ projekte: { id: string; name: string; je: Record<string, { min: number; kosten: number }>; personen: { name: string; min: number }[]; ohneSatz: number }[] }>('/api/zeiten/auswertung')
    .catch((e: Error) => { fehlerMelden(e); return { projekte: [] }; }));
  const std = (m: number) => Math.round((m / 60) * 100) / 100;
  const zeilen = createMemo((): Zeile[] => (d()?.projekte ?? []).map((x) => ({ id: x.id, geloescht: false, werte: {
    projekt: x.name, gesamt: std(Object.values(x.je).reduce((s, z) => s + z.min, 0)), ...Object.fromEntries(ARTEN.map(([k]) => [k, x.je[k] ? std(x.je[k]!.min) : null])),
    kosten: Math.round(Object.values(x.je).reduce((s, z) => s + z.kosten, 0)), personen: x.personen.map((y) => `${y.name} ${hm(y.min)}`).join(', ') } })));
  let tabelle: TabellenSteuer | undefined;
  const xlsx = (z: Parameters<typeof xlsxSchreiben>[0], blatt: string, datei: string) => herunterladen(new Blob([xlsxSchreiben(z, blatt)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), datei);
  // Arbeitszeitnachweis (wie bisher, für Lohn/Steuerbüro): Monat wählen – die letzten sechs
  const nachweis = (monat: string) => void ruf<{ zeilen: (string | number)[][] }>(`/api/zeiten/nachweis?monat=${monat}`).then((r) => xlsx(r.zeilen, 'Arbeitszeit', `Arbeitszeitnachweis ${monat}.xlsx`), fehlerMelden);
  const monate = () => { const h = heuteIso(); return [0, 1, 2, 3, 4, 5].map((i) => { const d = new Date(Date.UTC(Number(h.slice(0, 4)), Number(h.slice(5, 7)) - 1 - i, 1)); return d.toISOString().slice(0, 7); }); };
  p.setKnoepfe([{ titel: 'Arbeitszeitnachweis …', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: (e: MouseEvent) => zeigeMenue(e, monate().map((m) => ({ titel: new Date(`${m}-15T12:00:00Z`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), tun: () => nachweis(m) }))) },
    { titel: 'Excel', zeichen: 'export', gruppe: 'Datei', rechts: true, tun: () => { if (tabelle) xlsx(tabelle.alsZeilen(), 'Projektzeiten', `Projektzeiten ${heuteIso()}.xlsx`); } }]);
  return (
    <div class="zt-seite">
      <p class="still-text klein-text">Stunden je Projekt und Tätigkeit aus der Zeiterfassung (alle Personen), Kosten nach dem Stundensatz der Person (Arbeitszeitmodell), sonst dem des Büros (Verwaltung → Apps → Honorar). „Arbeitszeitnachweis …“: je Person und Tag eines Monats Kommen, Gehen, Pause und Arbeitszeit – für Lohn und Steuerbüro.</p>
      <Show when={d()} fallback={<p class="still-text">Wird gerechnet …</p>}>
        <Tabelle modell={AUSWERTUNG} zeilen={zeilen()} gewaehlt={null} reihenfolgeFest steuer={(s) => (tabelle = s)} leer="Noch keine Zeiten mit Projekt." onWahl={() => undefined} />
      </Show>
    </div>
  );
}

export const ZEITEN_MITTE: Record<string, Anpassung> = {
  'zeiten.auswertung': { mitte: (p) => <Auswertung {...p} /> },
  'zeiten.tag': { mitte: (p) => <MeinTag {...p} /> },
  'zeiten.woche': { mitte: (p) => <Woche {...p} /> },
  'zeiten.monat': { mitte: (p) => <Monat {...p} /> },
  'zeiten.team': { mitte: () => <Team />, ohneNeu: true },
  'zeiten.antraege': { mitte: () => <Antraege />, menueMitte: () => <></> },   // eigene Liste – kein Suchfeld über die Arbeitszeitmodelle
};
/** Am Handy (Beipackzettel handy: 'eigen'): Mein Tag. */
/** Am Handy (Beipackzettel handy: 'eigen'): Mein Tag wie im bisherigen Bauportal (zeiten-handy.js) – oben die Stechuhr (Ring mit der
 *  Arbeit des Tages, je nach Stand Kommen · Pause/Gehen · Tag bestätigen), darunter „Erfasst“ und „Vorschläge“ als Liste zum Antippen,
 *  ganz unten „Heute nicht da?“. Ziehen und Verschieben gibt es nur am Rechner; ＋ unten trägt eine Zeit von Hand ein. */
const [handyReiter, setHandyReiter] = createSignal<'tag' | 'woche' | 'monat' | 'team'>('tag');
/** Am Handy die Reiter oben (wie bisher): Mein Tag · Woche · Monat & Urlaub · Mitarbeiter:in – Woche und Monat nur zum Ansehen, ein Tipp auf einen Tag öffnet ihn. */
export function ZeitenHandy() {
  return <div class="zh-rahmen">
    <div class="zh-reiter" role="tablist">
      <For each={[['tag', 'Mein Tag'], ['woche', 'Woche'], ['monat', 'Monat & Urlaub'], ['team', 'Mitarbeiter:in']] as const}>{([id, t]) =>
        <button type="button" role="tab" aria-selected={handyReiter() === id} classList={{ an: handyReiter() === id }} onClick={() => setHandyReiter(id)}>{t}</button>}</For>
    </div>
    <Show when={handyReiter() === 'tag'}><MeinTagHandy /></Show>
    <Show when={handyReiter() === 'woche'}><WocheHandy /></Show>
    <Show when={handyReiter() === 'monat'}><MonatHandy /></Show>
    {/* wie bisher auch am Handy (15.12.2026): wer ist wann weg – derselbe Baustein wie am Rechner, zum Ansehen */}
    <Show when={handyReiter() === 'team'}><div class="zh-team"><Team /></div></Show>
  </div>;
}
const zumTag = (t: string) => { setTag(t); setHandyReiter('tag'); };
function Saldo(p: { m: number }) { return <b classList={{ gut: p.m >= 0, gefahr: p.m < 0 }}>{dauer(p.m, true)}</b>; }
/** Woche am Handy (wie bisher): je Tag eine Karte mit Stand, Stunden, Streifen der Zeiten und den Projekten; darunter die Projekte der Woche. */
function WocheHandy() {
  const montag = () => verschoben(tag(), -wochentag(tagAus(tag())));
  const T = createMemo(() => tage(montag(), verschoben(montag(), 6)).map(rechnung));
  const k = createMemo(() => kontoHeute(person(), kalender()));
  const kw = () => { const d = new Date(`${montag()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 3); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d.getTime() - j.getTime()) / 864e5 - 3 + (j.getUTCDay() + 6) % 7) / 7); };
  const lang = (e: Eintrag) => Math.max(0, (minuten(e.bis) ?? 0) - (minuten(e.von) ?? 0));
  const summe = createMemo(() => { const m = new Map<string, number>(); for (const r of T()) for (const e of zeitenAm(r.tag).map(alsEintrag)) m.set(e.projekt, (m.get(e.projekt) ?? 0) + lang(e)); return [...m].sort((a, b) => b[1] - a[1]); });
  const pName = (id: string) => (id ? projektName(id) : 'Büro / ohne Projekt');
  const kurz = (t: string) => `${tagname(t).slice(0, 2)} ${Number(t.slice(8))}.`;
  return <div class="zt-seite zh">
    <div class="zh-nav"><button type="button" class="zh-rund" aria-label="Woche zurück" onClick={() => setTag(verschoben(tag(), -7))}>‹</button>
      <b>KW {kw()} · {kurzTag(montag())} – {kurzTag(verschoben(montag(), 6))}</b>
      <button type="button" class="zh-rund" aria-label="Woche vor" disabled={verschoben(montag(), 6) >= heuteIso()} onClick={() => setTag(verschoben(tag(), 7))}>›</button></div>
    <div class="zh-sum"><div><small>Ist</small><b>{dauer(T().reduce((s, r) => s + (r.bestaetigt || r.abw ? r.ist : 0), 0))}</b></div><div><small>Soll</small><b>{dauer(T().reduce((s, r) => s + r.soll, 0))}</b></div><div><small>Saldo gesamt</small><Saldo m={k().saldo} /></div></div>
    <For each={T().filter((r, i) => i < 5 || zeitenAm(r.tag).length)}>{(r) => {
      const E = () => zeitenAm(r.tag).map(alsEintrag);
      const pro = () => { const m = new Map<string, number>(); for (const e of E()) m.set(e.projekt, (m.get(e.projekt) ?? 0) + lang(e)); return [...m].sort((a, b) => b[1] - a[1]); };
      const ms = () => E().flatMap((e) => [minuten(e.von) ?? 0, minuten(e.bis) ?? 0]), a = () => Math.min(7 * 60, ...ms()), b = () => Math.max(18 * 60, ...ms());
      const pz = (m: number) => `${((m - a()) / (b() - a()) * 100).toFixed(2)}%`;
      return <Show when={E().length || r.soll || r.abw} fallback={<button type="button" class="zh-tag frei" onClick={() => zumTag(r.tag)}><b>{kurz(r.tag)}</b> <small>{r.feiertag || 'frei'}</small></button>}>
        <button type="button" class="zh-tag" onClick={() => zumTag(r.tag)}>
          <span class="zh-t"><b>{kurz(r.tag)}</b><Show when={r.feiertag}><small>{r.feiertag}</small></Show>
            {r.abw ? <span class="zh-st ab">{abwName[r.abw]}</span> : r.bestaetigt ? <span class="zh-st ok">✓</span> : E().length ? <span class="zh-st of">{r.tag === heuteIso() ? 'läuft' : 'offen'}</span> : r.tag === heuteIso() ? <small>heute</small> : null}
            <span class="h">{r.bestaetigt || r.abw ? dauer(r.ist) : E().length ? dauer(E().reduce((s, e) => s + lang(e), 0)) : '–'}</span></span>
          <Show when={E().length}>
            <span class="zh-str"><For each={E()}>{(e) => <i style={{ left: pz(minuten(e.von) ?? 0), width: `${(lang(e) / (b() - a()) * 100).toFixed(2)}%`, background: projektFarbe(e.projekt) }} />}</For></span>
            <span class="zh-pj"><For each={pro()}>{([id, m]) => <span style={{ '--c': projektFarbe(id) }}>{pName(id).slice(0, 28)} {dauer(m)}</span>}</For></span>
          </Show>
        </button></Show>;
    }}</For>
    <Show when={T().slice(5).filter((r) => !zeitenAm(r.tag).length).length}>{(_) => <div class="zh-tag frei">{T().slice(5).filter((r) => !zeitenAm(r.tag).length).map((r) => kurz(r.tag)).join(' · ')} frei</div>}</Show>
    <Show when={summe().length}><div class="zh-k"><h4>Projekte dieser Woche</h4><div class="zh-bz">
      <For each={summe()}>{([id, m]) => <><span>{pName(id)}</span><b>{dauer(m)}</b><span class="b"><i style={{ width: `${Math.max(3, m / summe()[0]![1] * 100).toFixed(1)}%`, background: projektFarbe(id) }} /></span></>}</For>
    </div></div></Show>
  </div>;
}
/** Monat & Urlaub am Handy (wie bisher): Kalender mit Stand je Tag, Urlaubsring, eigene Anträge, „＋ Urlaub, Krank, Frei eintragen“. */
function MonatHandy() {
  const erster = () => `${tag().slice(0, 7)}-01`;
  const T = createMemo(() => { const [j, m] = tag().slice(0, 7).split('-').map(Number) as [number, number]; return tage(erster(), new Date(Date.UTC(j, m, 0)).toISOString().slice(0, 10)).map(rechnung); });
  const k = createMemo(() => kontoHeute(person(), kalender()));
  const monat = (n: number) => { const [j, m] = tag().slice(0, 7).split('-').map(Number) as [number, number]; setTag(new Date(Date.UTC(j, m - 1 + n, 1)).toISOString().slice(0, 10)); };
  const h = heuteIso();
  const antraege = () => lebende('zeit_antrag').filter((a) => a.werte.benutzer === ich().id && a.werte.status !== 'zurueckgezogen').sort((a, b) => String(b.werte.von).localeCompare(String(a.werte.von))).slice(0, 6);
  const U = 2 * Math.PI * 15.9, bogen = (anteil: number, ab: number, farbe: string) => <circle cx="18" cy="18" r="15.9" fill="none" stroke={farbe} stroke-width="4" stroke-dasharray={`${(anteil * U).toFixed(2)} ${U.toFixed(2)}`} stroke-dashoffset={(-ab * U).toFixed(2)} />;
  const zahl = (n: number) => String(n).replace('.', ',');
  return <div class="zt-seite zh">
    <div class="zh-nav"><button type="button" class="zh-rund" aria-label="Monat zurück" onClick={() => monat(-1)}>‹</button><b>{MONATE[Number(tag().slice(5, 7)) - 1]} {tag().slice(0, 4)}</b><button type="button" class="zh-rund" aria-label="Monat vor" onClick={() => monat(1)}>›</button></div>
    <div class="zh-sum"><div><small>Ist</small><b>{dauer(T().reduce((s, r) => s + (r.bestaetigt || r.abw ? r.ist : 0), 0))}</b></div><div><small>Soll bis heute</small><b>{dauer(T().reduce((s, r) => s + (r.tag <= h ? r.soll : 0), 0))}</b></div><div><small>Saldo gesamt</small><Saldo m={k().saldo} /></div></div>
    <div class="zh-k zh-kal"><div class="wk"><For each={['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']}>{(w) => <span>{w}</span>}</For></div>
      <div class="g"><For each={Array.from({ length: wochentag(tagAus(erster())) })}>{() => <span />}</For>
        <For each={T()}>{(r) => { const offen = () => !r.bestaetigt && !r.abw && r.tag < h && (r.soll > 0 || zeitenAm(r.tag).length > 0);
          const beantragt = () => !r.abw && r.soll > 0 && lebende('zeit_antrag').some((a) => a.werte.benutzer === ich().id && a.werte.status === 'offen' && String(a.werte.von) <= r.tag && String(a.werte.bis) >= r.tag);
          return <button type="button" title={tagname(r.tag)} onClick={() => zumTag(r.tag)} classList={{ an: beantragt(), ab: !beantragt() && !!r.abw, ok: !r.abw && r.bestaetigt, of: !r.abw && !r.bestaetigt && offen(), we: !r.soll && !r.abw && !r.bestaetigt, ft: !!r.feiertag, hz: r.tag === h }}>
            {Number(r.tag.slice(8))}<small>{beantragt() ? 'beantragt' : r.abw ? abwName[r.abw] : r.feiertag || (r.bestaetigt ? dauer(r.ist) : offen() ? 'offen' : '')}</small></button>; }}</For></div>
      <div class="zh-leg"><span><i class="ok" />bestätigt</span><span><i class="of" />offen</span><span><i class="ab" />abwesend</span><span><i class="an" />beantragt</span></div></div>
    <div class="zh-k"><div class="zh-urlaub">
      <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--akzent-hell)" stroke-width="4" />
        <Show when={k().urlaubAnspruch}>{bogen(Math.min(1, k().urlaubGenommen / k().urlaubAnspruch), 0, 'var(--akzent)')}<Show when={k().urlaubGeplant}>{bogen(Math.min(1, k().urlaubGeplant / k().urlaubAnspruch), Math.min(1, k().urlaubGenommen / k().urlaubAnspruch), 'color-mix(in srgb, var(--akzent) 45%, var(--flaeche))')}</Show></Show></svg>
      <div><b>{zahl(k().urlaubRest)} {k().urlaubRest === 1 ? 'Tag' : 'Tage'}</b><small>Urlaub übrig {tag().slice(0, 4)} · {zahl(k().urlaubGenommen)} genommen{k().urlaubGeplant ? ` · ${zahl(k().urlaubGeplant)} geplant` : ''} · {zahl(k().urlaubAnspruch)} Anspruch</small></div></div>
      <For each={antraege()}>{(a) => <div class="zh-an"><span>{kurzTag(String(a.werte.von))}{a.werte.bis !== a.werte.von ? `–${kurzTag(String(a.werte.bis))}` : ''}</span><small>{abwName[String(a.werte.art)] ?? String(a.werte.art ?? '')}</small>
        <span class="zh-st" classList={{ ok: a.werte.status === 'genehmigt', of: a.werte.status === 'offen' }}>{ANTRAG_STATUS.find((x) => x.wert === a.werte.status)?.titel ?? String(a.werte.status ?? '')}</span></div>}</For>
      <button type="button" class="zh-neu" onClick={() => abwesenheitEintragen(ich().id, ich().name, h, h, () => undefined)}>＋ Urlaub, Krank, Frei eintragen</button>
    </div>
    <EintragenFenster ich={ich().id} arten={ABW.filter(([w]) => ANTRAG_ARTEN.includes(w) || ['krank', 'kind_krank', 'berufsschule'].includes(w)).map(([wert, titel]) => ({ wert, titel }))} />
  </div>;
}
function MeinTagHandy() {
  const r = createMemo(() => rechnung(tag()));
  const zeiten = createMemo(() => zeitenAm(tag()).map(alsEintrag));
  const vor = createMemo((): Vorschlag[] => {
    const p = pulsTag(); if (r().bestaetigt) return [];
    const j = p?.jetzt.startsWith(tag()) ? Number(p.jetzt.slice(11, 13)) * 60 + Number(p.jetzt.slice(14, 16)) + 1 : null;
    const besuche = lebende('vorort_besuch').filter((b) => b.werte.tag === tag()).map((b) => ({ projekt: String(b.werte.projekt ?? ''), von: String(b.werte.von ?? ''), bis: String(b.werte.bis ?? '') }));
    const echt = (pr: string, ri: 'hin' | 'zurueck') => zeiten().some((e) => e.quelle === 'unterwegs' && e.projekt === pr && e.notiz === (ri === 'hin' ? 'zur Baustelle' : 'zurück ins Büro'));
    return vorschlaege(p?.pulse ?? [], zeiten(), verworfenLesen(tag()), takt(), j, vorOrt(besuche, echt));
  });
  const k = createMemo(() => kontoHeute(person(), kalender()));
  const [jetzt, setJetzt] = createSignal(new Date());
  const uhr = setInterval(() => setJetzt(new Date()), 30_000); onCleanup(() => clearInterval(uhr));
  const jm = () => jetzt().getHours() * 60 + jetzt().getMinutes();
  const heute = () => tag() === heuteIso(), fest = () => r().bestaetigt;
  const da = () => heute() && r().kommenFest && !r().gehenFest && !fest();
  // läuft der Tag: seit Kommen ohne den schon vergangenen Teil der Pausen
  const lebt = () => (da() ? Math.max(0, jm() - (minuten(r().kommen) ?? jm()) - r().pausen.reduce((s, [v, b]) => s + Math.max(0, Math.min(b, jm()) - v), 0)) : r().arbeit);
  const saldo = () => <b classList={{ gut: k().saldo >= 0, gefahr: k().saldo < 0 }}>{dauer(k().saldo, true)}</b>;
  const pauseDauer = () => Number(einst()?.pause_dauer) || 30;
  const [block, setBlock] = createSignal<{ art: 'e' | 'v' | 'n'; e: Eintrag } | null>(null);
  const vonHand = () => { if (fest()) { hinweis('Der Tag ist bestätigt – erst wieder öffnen, dann Zeiten eintragen.'); return; }
    setBlock({ art: 'n', e: { von: hm(Math.floor(jm() / takt()) * takt()), bis: '', projekt: projektId() ?? '', art: projektId() ? 'lph5' : 'buero', notiz: '', quelle: 'hand' } }); };
  onMount(() => setHandyPlus({ titel: 'Zeit von Hand', tun: vonHand })); onCleanup(() => setHandyPlus(null));
  const bestaetigen = () => tagBestaetigen(tag(), r());
  const A = () => aktionenFuer(tag());
  const name = (e: { projekt: string; notiz?: string }) => (e.notiz && !e.projekt ? e.notiz : e.projekt ? projektName(e.projekt) : 'Büro / ohne Projekt');
  const lang = (v: string, b: string) => Math.max(0, (minuten(b) ?? 0) - (minuten(v) ?? 0));
  const liste = () => [...zeiten().map((e) => ({ e, p: false })), ...r().pausen.map(([v, b]) => ({ e: { von: hm(v), bis: hm(b), projekt: '', art: '', notiz: '', quelle: '' } as Eintrag, p: true }))]
    .sort((x, y) => x.e.von.localeCompare(y.e.von));
  return (
    <div class="zt-seite zh">
      <Datumsleiste />
      <div class="zh-uhr">
        <Ring min={fest() || !heute() ? r().arbeit : da() ? lebt() : r().arbeit} soll={r().soll} />
        <div class="zh-ut">
          <Show when={fest()}><b>✓ Tag bestätigt</b><small>{r().kommen}–{r().gehen} · Saldo {saldo()}</small></Show>
          <Show when={!fest() && !heute()}><b>{tagname(tag())}</b><small>{r().kommen ? `${r().kommen}–${r().gehen}` : 'nichts erfasst'} · Soll {dauer(r().soll)}</small></Show>
          <Show when={!fest() && heute() && !r().kommenFest}><small>Soll heute {dauer(r().soll)} · Saldo {saldo()}</small><Show when={r().kommenVorgabe}><small>Vorschlag: gekommen {r().kommenVorgabe}</small></Show></Show>
          <Show when={da()}><small>seit {r().kommen}{r().soll > lebt() ? ` · noch ${dauer(r().soll - lebt())} bis Soll` : ' · Soll erreicht'}</small></Show>
          <Show when={!fest() && heute() && r().gehenFest}><b>Feierabend {r().gehen}</b><small>{r().kommen}–{r().gehen} · Saldo {saldo()}</small></Show>
        </div>
        <div class="zh-kn">
          <Show when={!fest() && heute() && !r().kommenFest}><button type="button" class="zh-b gross gruen" onClick={() => tagSetzen(tag(), { kommen: hm(jm()) }, `Gekommen ${hm(jm())}`)}>Kommen</button></Show>
          <Show when={da()}>
            <button type="button" class="zh-b" onClick={() => A().pausen([...r().pausen, [jm(), Math.min(24 * 60 - 1, jm() + pauseDauer())]], `Pause ab ${hm(jm())}`)}>☕ Pause</button>
            <button type="button" class="zh-b rot" onClick={() => tagSetzen(tag(), { gehen: hm(jm()) }, `Gegangen ${hm(jm())}`)}>Gehen</button>
          </Show>
          <Show when={!fest() && (!heute() || r().gehenFest)}><button type="button" class="zh-b gross" onClick={bestaetigen}>✓ Tag bestätigen</button></Show>
          <Show when={fest()}><button type="button" class="zh-b" onClick={() => tagSetzen(tag(), { bestaetigt: '' }, 'Tag wieder geöffnet')}>Noch einmal bearbeiten</button></Show>
        </div>
      </div>
      <div class="zh-k zh-liste">
        <h4>{heute() ? 'Heute' : kurzTag(tag())} · Erfasst<small>{dauer(r().projekt)} zugeordnet{fest() ? '' : ' · tippen zum Ändern'}</small></h4>
        <For each={liste()} fallback={<p class="zh-leer">Noch nichts erfasst.</p>}>{(x) => x.p
          ? <div class="zh-bl p"><span class="f" /><span class="z">{x.e.von}–{x.e.bis}</span><span class="n">Pause</span><span class="d" /></div>
          : <button type="button" class="zh-bl" disabled={fest()} onClick={() => setBlock({ art: 'e', e: x.e })}><span class="f" style={{ background: projektFarbe(x.e.projekt) }} /><span class="z">{x.e.von}–{x.e.bis}</span>
            <span class="n">{name(x.e)}<small>{artName(x.e.art)}</small></span><span class="d">{dauer(lang(x.e.von, x.e.bis))}</span></button>}</For>
        <Show when={!fest()}><button type="button" class="zh-neu2" onClick={vonHand}>＋ Zeit von Hand</button></Show>
      </div>
      <Show when={vor().length && !fest()}>
        <div class="zh-k zh-liste">
          <h4>Vorschläge · {vor().length}<small>antippen zum Übernehmen</small></h4>
          <For each={vor()}>{(v) => <button type="button" class="zh-bl v" onClick={() => setBlock({ art: 'v', e: { ...v, notiz: '' } })}><span class="f" style={{ background: projektFarbe(v.projekt) }} /><span class="z">{v.von}–{v.bis}</span>
            <span class="n">{name({ projekt: v.projekt })}<small>{artName(v.art)} · {woher(v)}</small></span><span class="d">{dauer(lang(v.von, v.bis))}</span></button>}</For>
        </div>
      </Show>
      <Show when={heute() && !fest()}>
        <button type="button" class="zh-abw" onClick={() => abwesenheitEintragen(ich().id, ich().name, tag(), tag(), () => undefined)}>Heute nicht da? <b>Krank · Urlaub · Frei melden</b></button>
      </Show>
      <EintragenFenster ich={ich().id} arten={ABW.filter(([w]) => ANTRAG_ARTEN.includes(w) || ['krank', 'kind_krank', 'berufsschule'].includes(w)).map(([wert, titel]) => ({ wert, titel }))} />
      <Show when={block()} keyed>{(b) => <BlockFenster b={b} onZu={() => setBlock(null)}
        speichern={(w) => { const id = b.e.id ?? neueKennung(); zeitenSchreiben(tag(), b.art === 'e' ? zeiten().map((x) => (x.id === id ? { ...x, ...w } : x)) : [...zeiten(), { ...b.e, ...w, id }], id, b.art === 'v' ? 'Vorschlag übernommen' : b.art === 'n' ? 'Zeit eingetragen' : 'Zeit geändert'); }}
        loeschen={b.art === 'e' ? () => A().loeschen(b.e.id!) : b.art === 'v' ? () => A().verwerfen(b.e) : undefined} />}</Show>
    </div>
  );
}
/** Der Ring der Stechuhr: Arbeit des Tages, voll beim Soll. */
function Ring(p: { min: number; soll: number }) {
  const U = 2 * Math.PI * 16, a = () => (p.soll ? Math.min(1, p.min / p.soll) : 0);
  return <span class="zh-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="none" stroke="var(--rand)" stroke-width="3" />
    <Show when={a()}><circle cx="18" cy="18" r="16" fill="none" stroke="var(--gut)" stroke-width="3" stroke-linecap="round" stroke-dasharray={`${(a() * U).toFixed(1)} ${U.toFixed(1)}`} /></Show></svg><b>{dauer(p.min)}</b></span>;
}
/** Eine Zeit ändern, übernehmen oder von Hand eintragen (wie bisher ein Fenster: von, bis, Projekt, Tätigkeit). */
function BlockFenster(p: { b: { art: 'e' | 'v' | 'n'; e: Eintrag }; onZu: () => void; speichern: (w: Partial<Eintrag>) => void; loeschen?: () => void }) {
  const [von, setVon] = createSignal(p.b.e.von), [bis, setBis] = createSignal(p.b.e.bis), [pr, setPr] = createSignal(p.b.e.projekt), [art, setArt] = createSignal(p.b.e.art);
  const geaendert = () => von() !== p.b.e.von || bis() !== p.b.e.bis || pr() !== p.b.e.projekt || art() !== p.b.e.art;
  const ok = () => { if (!minuten(von()) && minuten(von()) !== 0 || !minuten(bis())) { hinweis('Bitte von und bis als Uhrzeit eingeben, z. B. 7:45.', { art: 'fehler' }); return; }
    p.speichern({ von: von(), bis: bis(), projekt: pr(), art: art() }); p.onZu(); };
  const uhr = (s: unknown) => uhrzeitLesen(String(s ?? '')) ?? '';
  return <Dialog titel={p.b.art === 'n' ? 'Zeit von Hand' : p.b.art === 'v' ? 'Vorschlag übernehmen' : 'Zeit ändern'} onAbbrechen={p.onZu} geaendert={p.b.art === 'v' ? undefined : geaendert}
    knoepfe={<><Show when={p.loeschen}><button type="button" class="knopf" onClick={() => { p.loeschen!(); p.onZu(); }}>{p.b.art === 'v' ? 'Nicht übernehmen' : 'Löschen'}</button></Show>
      <span class="zt-luecke" /><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>{p.b.art === 'v' ? 'Übernehmen' : 'Speichern'}</button></>}>
    <div class="zh-form">
      <div class="zh-zz"><label>von<FeldEingabe feld={TEXT('von', 'von')} ohneBeschriftung wert={von() || null} onWert={(w) => setVon(uhr(w))} /></label>
        <label>bis<FeldEingabe feld={TEXT('bis', 'bis')} ohneBeschriftung wert={bis() || null} onWert={(w) => setBis(uhr(w))} /></label></div>
      <label>Projekt<Auswahlliste titel="Projekt" wert={pr()} optionen={projektOptionen()} onWert={setPr} /></label>
      <label>Tätigkeit<Auswahlliste titel="Tätigkeit" wert={art()} optionen={ARTEN.map(([wert, titel]) => ({ wert, titel }))} onWert={setArt} /></label>
    </div>
  </Dialog>;
}

/** Arbeitszeit je Wochentag (wie bisher): von, bis, Pause ab und Dauer – im Büro (Einstellungen) und je Person (leer: wie das Büro).
 *  Ein Baustein für beide; geschrieben wird das Feld „arbeitszeit“ der Zeile (ein Schritt, ein Rückgängig). */
export function ArbeitszeitTabelle(p: { zeile: Zeile; objekt: 'zeit_einstellung' | 'zeit_person' }) {
  const m = () => modell(p.objekt), feld = () => m().felder.find((f) => f.name === 'arbeitszeit')!;
  const eigen = () => !!String(p.zeile.werte.arbeitszeit ?? '').trim() && String(p.zeile.werte.arbeitszeit) !== '{}';
  const wert = () => (p.objekt === 'zeit_person' && !eigen() ? azBuero() : arbeitszeitLesen(p.zeile.werte.arbeitszeit));
  const darfSchreiben = () => darf(p.objekt, 'schreiben');
  const setzen = (wt: string, k: 'von' | 'bis' | 'pb' | 'pd', v: string) => {
    const a = { ...wert() }, x = { ...(a[wt] ?? { von: '08:00', bis: '16:30', pb: '', pd: 0 }) };
    if (k === 'pd') x.pd = Math.max(0, Math.min(180, Number(v) || 0)); else x[k] = v;
    if (k === 'von' && !v) delete a[wt]; else a[wt] = x;
    feldAendern(m(), p.zeile, feld(), JSON.stringify(a));
  };
  return <section class="zt-az" aria-label="Arbeitszeit je Wochentag">
    <h4>Arbeitszeit je Wochentag{p.objekt === 'zeit_person' && !eigen() ? ' – wie das Büro' : ''}</h4>
    <table class="kos-summen klein"><thead><tr><th /><th>von</th><th>bis</th><th>Pause ab</th><th>min</th></tr></thead><tbody>
      <For each={['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']}>{(n, i) => { const wt = String(i()); const x = () => wert()[wt]; return <tr>
        <td>{n}</td>
        <td><Uhr titel={`${n} von`} wert={x()?.von ?? ''} gesperrt={!darfSchreiben()} onWert={(v) => setzen(wt, 'von', v)} /></td>
        <td><Uhr titel={`${n} bis`} wert={x()?.bis ?? ''} gesperrt={!darfSchreiben() || !x()} onWert={(v) => setzen(wt, 'bis', v)} /></td>
        <td><Uhr titel={`${n} Pause ab`} wert={x()?.pb ?? ''} gesperrt={!darfSchreiben() || !x()} onWert={(v) => setzen(wt, 'pb', v)} /></td>
        <td><FeldEingabe feld={ZAHL} ohneBeschriftung gesperrt={!darfSchreiben() || !x()} wert={x()?.pd ?? null} onWert={(v) => setzen(wt, 'pd', String(v ?? 0))} /></td>
      </tr>; }}</For>
    </tbody></table>
    <Show when={p.objekt === 'zeit_person' && eigen() && darfSchreiben()}><button type="button" class="knopf klein" onClick={() => feldAendern(m(), p.zeile, feld(), '')}>Wieder wie das Büro</button></Show>
    <p class="still-text klein-text">Leeres „von“: an dem Tag keine Arbeitszeit. Sie ist die Vorgabe für Kommen und Gehen und gilt, wenn ein Tag ohne Zeiten bestätigt wird.</p>
  </section>;
}

/** „Zu tun“ auf der Startseite (wie bisher): der Stand heute – „Heute seit 08:00 · 3:10 von 8:00 h“, abwesend ohne Stunden. Ein Klick öffnet die Zeiten. */
export function HeuteZeile(p: { onKlick: () => void }) {
  const r = createMemo(() => rechnung(heuteIso()));
  return <Show when={darf('zeit_tag', 'lesen')}>
    <button type="button" class="zutun-heute" onClick={() => p.onKlick()} title="Zeiten öffnen">
      <b>Heute{r().abw ? ' abwesend' : r().kommen ? ` seit ${r().kommen}` : ''}</b>{r().abw ? '' : ` · ${dauer(r().arbeit)} von ${dauer(r().soll)} h`}</button>
  </Show>;
}
