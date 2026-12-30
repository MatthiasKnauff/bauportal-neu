// Fenster- & Türliste (AVA): aus dem Gebäudemodell füllen, ins LV übernehmen und das LV auf dem Stand der Liste halten.
// Die Rechnung (Gruppen, gleiche Ausführung, Systembeschreibung) steht in module/ava/tueren.ts, das Speisen des LV in lvquelle.tsx.
import { kommaText } from '../kern/werttext';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { einVorgang, type Vorlage, type Zeile } from '../kern/befehl';
import { quelleVon } from '../module/ava/lvplan';
import { Auswahlliste } from './baukasten/auswahlliste';
import type { Auswahl } from './baukasten/auswahl';
import { Detailkarte } from './baukasten/detailkarte';
import { Dialog } from './baukasten/dialog';
import { Schwebefenster } from './baukasten/schwebefenster';
import { lvAbgleichen, lvName, lvOffen, bauteileNachher, lvVersion, neuesLv, offenIm, positionenVon, tuerPlan, tuerQuelle } from './lvquelle';
import { springeZu } from './sprung';
import { RaumWahl, raeumeVon } from './raumwahl';
import { tuerPruefen } from '../module/ava/tuerpruefung';
import { gattungVon, quellenId, type Gattung } from '../module/ava/tueren';
import { AUS_LISTE } from '../module/ava/listenmodell';
import { normmass } from '../module/ava/tuerbau';
import { tabelleEinlesen } from './baukasten/tabelleeinlesen';
import { herunterladen } from './unterbau/herunterladen';
import { xlsxSchreiben } from '../kern/xlsx';
import type { Feld } from '../kern/modell';
import { zeigeMenue } from './baukasten/kontextmenue';
import { ZubehoerDialog } from './fensterzubehoer';
import { ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht, verlauf, verweisname } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';
import { Haken } from './baukasten/haken';

const listenVon = (projekt: string) => [...lebendeMit('tuerliste', 'projekt', projekt)].sort((a, b) => String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
/** Einträge einer Liste – mit Gattung nur die Fenster bzw. nur die Türen (Fensterliste und Türliste getrennt, Entscheidung 07.12.2026). */
export const tuerenVon = (liste: string, g?: Gattung) => lebende('tuer').filter((z) => z.werte.liste === liste && (!g || gattungVon(z.werte) === g));
/** Fenster- bzw. Türliste: Name der Gattung für Texte */
const NAME: Record<Gattung, { liste: string; eintraege: string; lv: string }> = { fenster: { liste: 'Fensterliste', eintraege: 'Fenster', lv: 'Fenster' }, tuer: { liste: 'Türliste', eintraege: 'Türen', lv: 'Türen' } };
/** LVs, in denen schon Zeilen aus den Fenstern bzw. Türen dieser Liste stehen. */
const verbundeneLvs = (projekt: string, liste: string, g: Gattung) => lebende('lv').filter((l) => l.werte.projekt === projekt && positionenVon(l.id).some((p) => quelleVon(p) === quellenId(liste, g)));

/** „1,26 × 1,38 m, Brüstung 0,9 m“ → Breite, Höhe, Brüstung in m. */
function masse(t: unknown): { b?: number; h?: number; bruestung?: number } {
  const s = String(t ?? '').replace(/,/g, '.'), m = /([\d.]+)\s*[×x]\s*([\d.]+)/.exec(s), br = /Brüstung\s*([\d.]+)/.exec(s);
  return { ...(m ? { b: Number(m[1]), h: Number(m[2]) } : {}), ...(br ? { bruestung: Number(br[1]) } : {}) };
}

/** Breite, Höhe und Brüstung eines Bauteils: aus seinen Maßfeldern (Plan, Aussagen), sonst aus dem Text „Abmessung“. */
const masseVon = (b: Zeile): { b?: number; h?: number; bruestung?: number } => { const w = b.werte, z = (x: unknown) => (Number(x) > 0 ? Number(x) : null);
  return { ...masse(w.abmessung), ...(z(w.laenge) && z(w.hoehe) ? { b: z(w.laenge)!, h: z(w.hoehe)! } : {}), ...(z(w.bruestung) ? { bruestung: z(w.bruestung)! } : {}) }; };
/** Wie viele es sind, wenn die Menge in m² steht: Fläche ÷ Fläche eines Stücks – null ohne Maße. */
const stueckAusFlaeche = (b: Zeile): number | null => { const m = masseVon(b); return m.b && m.h ? Math.max(1, Math.round(Number(b.werte.menge ?? 0) / (m.b * m.h))) : null; };

/** Vorschlag aus dem Gebäudemodell (Entscheidung 08.12.2026): Türen bzw. Fenster der gewählten Version, die noch nicht in der Liste
 *  stehen – zum Abhaken in einem Fenster, übernommen wird erst mit „Übernehmen“. */
interface ModellZeile { bauteil: string; name: string; werte: Zeile['werte']; hinweis: string; /** steht heute da und bleibt – wird nicht ausgeschrieben, solange es daneben Neues gibt */ bleibt: boolean }
const [vorschlag, setVorschlag] = createSignal<{ projekt: string; liste?: string; g: Gattung; zeilen: ModellZeile[] } | null>(null);
export function ausDemModell(projekt: string, listeGewaehlt: string | undefined, g: Gattung): void {
  const alle = bauteileNachher(lvVersion(projekt)?.id).filter((b) => b.werte.art === (g === 'fenster' ? 'fenster' : 'tuer'));
  // die Liste führt einzelne Fenster: Eine Fläche in m² ohne Maße (aus den Angaben zum Gebäude geschätzt) ist keines
  const bauteile = alle.filter((b) => b.werte.einheit !== 'm2' || stueckAusFlaeche(b) != null);
  if (!bauteile.length) { hinweis(alle.length ? `Im Gebäudemodell stehen nur geschätzte Flächen, keine einzelnen ${NAME[g].eintraege} (Plan einlesen oder Bauteile anlegen).` : `Im Gebäudemodell gibt es keine ${NAME[g].eintraege} (IFC einlesen oder Bauteile anlegen).`, { art: 'fehler' }); return; }
  const liste = listeGewaehlt ?? listenVon(projekt)[0]?.id;
  const schon = new Set(liste ? lebendeMit('tuer', 'liste', liste).map((t) => t.werte.bauteil) : []);
  const geschoss = (id: unknown) => verweisname('geschoss', String(id ?? ''));
  const neu = bauteile.filter((b) => !schon.has(b.id) && !String(b.werte.kennung ?? '').startsWith(AUS_LISTE)).sort((a, b) => geschoss(a.werte.geschoss).localeCompare(geschoss(b.werte.geschoss), 'de', { numeric: true }) || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
  if (!neu.length) { hinweis(`Alle ${NAME[g].eintraege} des Gebäudemodells stehen schon in der Liste.`); return; }
  setVorschlag({ projekt, liste, g, zeilen: neu.map((b) => {
    const fenster = b.werte.art === 'fenster', aussen = b.werte.lage === 'aussen', m = masseVon(b);
    // Türen: Normmaß nach DIN 18101 aus dem Rohbaumaß des Modells als Hinweis (Innentüren)
    const n = !fenster && !aussen && m.b && m.h ? normmass(m.b, m.h) : null;
    return { bauteil: b.id, name: String(b.werte.name ?? ''), bleibt: b.werte.zustand === 'bestand', hinweis: n ? (n.passt ? `Normmaß ${n.brm.b} × ${n.brm.h}` : `Sondermaß (nächstes Normmaß ${n.brm.b} × ${n.brm.h})`) : '',
      werte: { projekt, bauteil: b.id, geschoss: geschoss(b.werte.geschoss), anzahl: (b.werte.einheit === 'm2' ? stueckAusFlaeche(b) : Number(b.werte.menge ?? 1)) || 1, art: fenster ? 'Fenster' : aussen ? 'Außentür' : 'Innentür', ...m } };
  }) });
}
/** Das Fenster dazu: alle vorgeschlagen (angehakt), abwählen, was nicht in die Liste soll. */
function ModellVorschlag(p: { v: NonNullable<ReturnType<typeof vorschlag>>; zu: () => void }) {
  const n = NAME[p.v.g];
  // was heute dasteht und bleibt, ist nur dann vorgewählt, wenn die Liste sonst nichts Neues hätte (eine Liste des Bestands)
  const neue = p.v.zeilen.filter((z) => !z.bleibt), bleiben = p.v.zeilen.length - neue.length;
  const [gewaehlt, setGewaehlt] = createSignal(new Set((neue.length ? neue : p.v.zeilen).map((z) => z.bauteil)));
  const um = (id: string) => { const s = new Set(gewaehlt()); if (s.has(id)) s.delete(id); else s.add(id); setGewaehlt(s); };
  const mass = (w: Zeile['werte']) => (w.b && w.h ? `${kommaText(w.b)} × ${kommaText(w.h)} m` : '–');
  const uebernehmen = () => {
    const befehle: Vorlage[] = [];
    let liste = p.v.liste;
    if (!liste) { liste = neueKennung(); befehle.push({ objekt: 'tuerliste', art: 'anlegen', objektId: liste, werte: { projekt: p.v.projekt, name: 'Fenster- & Türliste' } }); }
    const da = p.v.liste ? tuerenVon(p.v.liste) : [];
    const zaehler = { F: da.filter((t) => /^F/i.test(String(t.werte.nr ?? ''))).length, T: da.filter((t) => /^T/i.test(String(t.werte.nr ?? ''))).length };
    const neu = p.v.zeilen.filter((z) => gewaehlt().has(z.bauteil));
    for (const z of neu) { const k = z.werte.art === 'Fenster' ? 'F' : 'T';
      befehle.push({ objekt: 'tuer', art: 'anlegen', objektId: neueKennung(), werte: { ...z.werte, liste, nr: `${k}${String(++zaehler[k]).padStart(2, '0')}` } }); }
    ausfuehrenMehrere(befehle, `${neu.length} ${n.eintraege} aus dem Gebäudemodell`);
    hinweis(`${neu.length} ${neu.length === 1 ? (p.v.g === 'fenster' ? 'Fenster' : 'Tür') : n.eintraege} aus dem Gebäudemodell übernommen – Ausführung jetzt in der Liste ergänzen.`);
    p.zu();
  };
  return (
    <Dialog titel={`${n.eintraege} aus dem Gebäudemodell`} breit onAbbrechen={p.zu}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.zu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!gewaehlt().size} onClick={uebernehmen}>{gewaehlt().size} übernehmen</button></>}>
      <p class="still-text">Vorschlag aus dem Gebäudemodell: {p.v.zeilen.length} {n.eintraege}, die noch nicht in der Liste stehen. Abwählen, was nicht übernommen werden soll – Art, Maße und Ausführung lassen sich danach in der Liste ändern.{neue.length && bleiben ? ` ${bleiben} davon ${bleiben === 1 ? 'steht' : 'stehen'} heute da und ${bleiben === 1 ? 'bleibt' : 'bleiben'}: Sie sind nicht angehakt.` : ''}</p>
      <div class="tl-raeume" role="group" aria-label={`${n.eintraege} des Gebäudemodells`}>
        <Haken zeile titel={<b>Alle</b>} wert={gewaehlt().size === p.v.zeilen.length} onWert={(an) => setGewaehlt(new Set(an ? p.v.zeilen.map((z) => z.bauteil) : []))} />
        <For each={p.v.zeilen}>{(z) => <Haken zeile wert={gewaehlt().has(z.bauteil)} onWert={() => um(z.bauteil)}
          titel={<span><b>{z.name || String(z.werte.art)}</b> <span class="still-text">{[z.werte.geschoss, z.werte.art, mass(z.werte), Number(z.werte.anzahl) > 1 ? `${String(z.werte.anzahl)} Stück` : '', z.bleibt ? 'Bestand, bleibt' : '', z.hinweis].filter(Boolean).join(' · ')}</span></span>} />}</For>
      </div>
    </Dialog>
  );
}

const quelle = (liste: string, g: Gattung) => tuerQuelle(sicht.tuerliste![liste]!, g);
/** Wie weit die verbundenen LVs vom Stand der Fenster bzw. Türen der Liste abweichen (Menüleiste, Gruppe „LV“). */
export const lvStand = (projekt: string, liste: string, g: Gattung): { lv: Zeile; offen: number }[] => verbundeneLvs(projekt, liste, g).map((lv) => ({ lv, offen: offenIm(lv, quelle(liste, g)) }));

/** Die Reiter über der Tabelle wie bisher (Übersicht, Maße & Fenster, Ausführung, Anforderungen & Beschlag, Alle Spalten). */
/** Spaltensätze wie bisher (Übersicht, Ausführung …) – je Liste die passenden: Türliste mit Zarge, Blatt, Beschlag; Fensterliste mit Brüstung, Glas, RC. */
export const TUER_SAETZE = [
  { id: 'uebersicht', titel: 'Übersicht', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'art', 'anzahl', 'flg', 'din', 'b', 'h', 'wand', 'brand', 'schall', 'ausstattung', 'bem'] },
  { id: 'masse', titel: 'Maße', spalten: ['nr', 'geschoss', 'raum', 'typ', 'art', 'anzahl', 'flg', 'din', 'b', 'h', 'wand'] },
  { id: 'ausfuehrung', titel: 'Ausführung', spalten: ['nr', 'geschoss', 'raum', 'art', 'zarge', 'blatt', 'oberfl', 'farbe', 'glas', 'ausstattung'] },
  { id: 'anforderungen', titel: 'Anforderungen & Beschlag', spalten: ['nr', 'geschoss', 'raum', 'art', 'brand', 'schall', 'rc', 'klima', 'schloss', 'beschlag', 'ausstattung'] },
  { id: 'alle', titel: 'Alle Spalten', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'zu', 'typ', 'anzahl', 'art', 'flg', 'din', 'b', 'h', 'wand',
    'zarge', 'blatt', 'oberfl', 'farbe', 'glas', 'brand', 'schall', 'rc', 'klima', 'schloss', 'beschlag', 'ausstattung', 'bem'] },
];
export const FENSTER_SAETZE = [
  { id: 'uebersicht', titel: 'Übersicht', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'art', 'anzahl', 'b', 'h', 'bruestung', 'wand', 'glas', 'schall', 'rc', 'bem'] },
  { id: 'ausfuehrung', titel: 'Ausführung & Anforderungen', spalten: ['nr', 'geschoss', 'raum', 'typ', 'art', 'oberfl', 'farbe', 'glas', 'brand', 'schall', 'rc', 'klima'] },
  { id: 'alle', titel: 'Alle Spalten', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'zu', 'typ', 'anzahl', 'art', 'b', 'h', 'wand', 'bruestung',
    'oberfl', 'farbe', 'glas', 'brand', 'schall', 'rc', 'klima', 'bem'] },
];
const [insLvOffen, setInsLvOffen] = createSignal<{ g: Gattung; ids: string[] } | null>(null);
const [pruefOffen, setPruefOffen] = createSignal<Gattung | null>(null);
const [raeumeOffen, setRaeumeOffen] = createSignal(false);
const [umbenennen, setUmbenennen] = createSignal(false);
const [zubehoerOffen, setZubehoerOffen] = createSignal(false);
// Die gewählte Liste je Projekt (wie bisher gemerkt); ohne Wahl die erste
const [listeWahl, setListeWahl] = createSignal<Record<string, string>>(holen<Record<string, string>>('bp_tuerliste_wahl', {}));
export const gewaehlteListe = (projekt: string): string | undefined => { const l = listenVon(projekt); return l.find((x) => x.id === listeWahl()[projekt])?.id ?? l[0]?.id; };
export const listeWaehlen = (projekt: string, id: string) => { const n = { ...listeWahl(), [projekt]: id }; setListeWahl(n); merken('bp_tuerliste_wahl', n); };
/** Vor dem ersten Eintrag: gibt es im Projekt noch keine Liste, wird sie angelegt (Wunsch 07.12.2026) – sonst hätte „Liste“ keine Wahl. */
export const ersteListe = (projekt: string | null | undefined) => { if (projekt && !listenVon(projekt).length && darf('tuerliste', 'schreiben')) listeNeu(projekt); };
const listeNeu = (projekt: string) => {
  const id = neueKennung(), n = listenVon(projekt).length;
  ausfuehrenMehrere([{ objekt: 'tuerliste', art: 'anlegen', objektId: id, werte: { projekt, name: n ? `Türliste ${n + 1}` : 'Fenster- & Türliste' } }], 'Neue Türliste');
  listeWaehlen(projekt, id);
};
/** Nr. hochzählen wie bisher: „T 07“ → „T 08“, „F01a“ bleibt ohne Zahl am Ende leer. */
export const naechsteNr = (nr: unknown) => { const m = /^(.*?)(\d+)(\D*)$/.exec(String(nr ?? '')); return m ? m[1]! + String(Number(m[2]) + 1).padStart(m[2]!.length, '0') + m[3]! : ''; };
const nachNr = (a: Zeile, b: Zeile) => String(a.werte.nr ?? '').localeCompare(String(b.werte.nr ?? ''), 'de', { numeric: true });
/** Nr. einer neuen Zeile, die in der Liste (nach Nr. sortiert) gleich hinter „vor“ steht und noch frei ist: hochgezählt (F03 → F04); ist die schon
 *  vergeben oder hat „vor“ keine Zahl am Ende, ein Buchstabe dahinter (F03 → F03a, „Flur“ → „Flur a“). Ohne „vor“: die erste Nr. der Gattung. */
export function nrDahinter(vor: string, vergeben: Set<string>, g: Gattung): string {
  if (!vor) { for (let i = 1; ; i++) { const n = `${g === 'fenster' ? 'F' : 'T'}${String(i).padStart(2, '0')}`; if (!vergeben.has(n)) return n; } }
  const hoch = naechsteNr(vor);
  if (hoch && !vergeben.has(hoch)) return hoch;
  const vorn = /\d$/.test(vor) ? vor : `${vor} `;
  for (const b of 'abcdefghijklmnopqrstuvwxyz') if (!vergeben.has(vorn + b)) return vorn + b;
  return `${vorn}${vergeben.size + 1}`;
}
/** Neue Zeile wie bisher: die Ausführung der Vorlage, Raum und Bemerkung leer. Sie steht unter der aktivierten Zeile, sonst am Ende der Liste
 *  (Wunsch 08.12.2026) – die Nr. ist danach gewählt (nrDahinter), denn die Liste ist nach Nr. sortiert. */
export const neueZeileVorgabe = (vorhandene: Zeile[], g: Gattung, nach?: Zeile): Record<string, string | number | boolean | null> => {
  const eigene = (nach ? lebendeMit('tuer', 'liste', nach.werte.liste) : vorhandene).filter((z) => gattungVon(z.werte) === g);
  const vorlage = nach && gattungVon(nach.werte) === g ? nach : [...eigene].sort(nachNr).at(-1);
  // ohne aktivierte Zeile ans Ende: hinter die größte Nr. – leere Nr. stehen vorn und zählen nicht
  const vor = nach && gattungVon(nach.werte) === g ? String(nach.werte.nr ?? '') : String([...eigene].filter((z) => String(z.werte.nr ?? '').trim()).sort(nachNr).at(-1)?.werte.nr ?? '');
  const nr = nrDahinter(vor, new Set(eigene.map((z) => String(z.werte.nr ?? ''))), g);
  if (!vorlage) return { anzahl: 1, art: g === 'fenster' ? 'Fenster' : 'Innentür', nr };
  const { nr: _nr, raum: _r, raumname: _n, zu: _z, bem: _b, bauteil: _t, projekt: _p, liste: _l, ...ausfuehrung } = vorlage.werte;
  return { ...(ausfuehrung as Record<string, string | number | boolean | null>), nr };
};
/** Stückzahl einer Liste (Anzahl je Zeile, mindestens 1). */
const stueck = (zeilen: Zeile[]) => zeilen.reduce((s, z) => s + Math.max(1, Number(z.werte.anzahl ?? 1) || 1), 0);

/** Die Knöpfe der Ansicht (Menüleiste) – wie bisher rechts die Liste selbst löschen. */
/** Befunde der Plausibilität einer Liste, nach Nr. */
const befundeVon = (liste: string | undefined, g: Gattung) => { const zeilen = liste ? tuerenVon(liste, g) : [], alle = zeilen.map((z) => z.werte);
  return zeilen.map((z) => ({ z, b: tuerPruefen(z.werte, alle) })).filter((x) => x.b.length).sort((a, b) => String(a.z.werte.nr ?? '').localeCompare(String(b.z.werte.nr ?? ''), 'de', { numeric: true })); };
const warnungenVon = (liste: string | undefined, g: Gattung) => befundeVon(liste, g).reduce((n, x) => n + x.b.filter((y) => y.stufe === 'warnung').length, 0);
/** Die Liste wählen und verwalten (wie bisher die Reiter „Liste 1 · Liste 2 · ＋ Liste“) – als Menü am Knopf, damit über der Tabelle nichts springt. */
const listenMenue = (e: MouseEvent, projekt: string, g: Gattung) => zeigeMenue(e, [
  ...listenVon(projekt).map((l) => ({ titel: `${l.id === gewaehlteListe(projekt) ? '● ' : ''}${String(l.werte.name)} · ${tuerenVon(l.id, g).length} ${tuerenVon(l.id, g).length === 1 ? 'Zeile' : 'Zeilen'}, ${stueck(tuerenVon(l.id, g))} Stück`, tun: () => listeWaehlen(projekt, l.id) })),
  ...(darf('tuerliste', 'schreiben') ? [{ titel: 'Neue Liste (z. B. je Bauteil oder Stand)', tun: () => listeNeu(projekt) }] : []),
  ...(darf('tuerliste', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Umbenennen …', tun: () => setUmbenennen(true) }] : []),
  ...(g === 'fenster' && gewaehlteListe(projekt) ? [{ titel: 'Zubehör (Vorbemerkung) …', tun: () => setZubehoerOffen(true) }] : []),
  ...(darf('tuerliste', 'loeschen') && gewaehlteListe(projekt) ? [{ titel: 'Liste löschen', gefahr: true, tun: () => listeLoeschen(projekt) }] : []),
]);

export const tuerKnoepfe = (projekt: string, g: Gattung, auswahl?: Auswahl) => [
  { titel: gewaehlteListe(projekt) ? String(sicht.tuerliste?.[gewaehlteListe(projekt)!]?.werte.name ?? 'Liste') : 'Liste', zeichen: 'liste', gruppe: 'Liste', tun: (e: MouseEvent) => listenMenue(e, projekt, g) },
  // legt die Liste selbst an, wenn es noch keine gibt
  ...(darf('tuer', 'schreiben') ? [{ titel: 'Aus dem Gebäudemodell', zeichen: 'gebaeude', gruppe: 'Einlesen', tun: () => ausDemModell(projekt, gewaehlteListe(projekt), g) }] : []),
  ...(g === 'tuer' && darf('tuer', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Aus den Räumen …', zeichen: 'haus', gruppe: 'Einlesen', tun: () => setRaeumeOffen(true) }] : []),
  ...(gewaehlteListe(projekt) && tuerenVon(gewaehlteListe(projekt)!, g).length ? [{ titel: warnungenVon(gewaehlteListe(projekt), g) ? `${warnungenVon(gewaehlteListe(projekt), g)} prüfen` : 'Prüfen', zeichen: 'haken', gruppe: 'Prüfen', tun: () => setPruefOffen(g) }] : []),
  ...(gewaehlteListe(projekt) && tuerenVon(gewaehlteListe(projekt)!, g).length && darf('lv_position', 'schreiben') ? [{ titel: 'In LV übernehmen …', zeichen: 'tabelle', gruppe: 'LV', haupt: true,
    // nur die angehakten Zeilen (Entscheidung 09.12.2026) – ohne Haken grau, der Tooltip sagt warum
    gesperrt: !auswahl?.anzahl(), hilfe: auswahl?.anzahl() ? `Die ${auswahl.anzahl()} angehakten ins LV übernehmen` : `Erst ${g === 'fenster' ? 'die Fenster' : 'die Türen'} anhaken, die ins LV sollen`,
    tun: () => setInsLvOffen({ g, ids: [...(auswahl?.ids() ?? [])] }) }] : []),
  // Stand der verbundenen LVs in der Gruppe „LV“ statt einer Zeile über der Tabelle (Wunsch 07.12.2026: die Zeile ließ das Layout springen) –
  // „abgleichen (n)“ nur, solange Änderungen aus der Liste fehlen; ohne den Knopf ist das LV auf dem Stand der Liste
  ...(gewaehlteListe(projekt) ? lvStand(projekt, gewaehlteListe(projekt)!, g).flatMap((s) => [
    ...(s.offen && darf('lv_position', 'schreiben') ? [{ titel: `LV ${lvName(s.lv)} abgleichen (${s.offen})`, zeichen: 'aktualisieren', gruppe: 'LV', tun: () => lvAbgleichen(s.lv, quelle(gewaehlteListe(projekt)!, g)) }] : []),
    { titel: `Zum LV ${lvName(s.lv)}`, zeichen: 'tabelle', gruppe: 'LV', tun: () => springeZu('lv', s.lv.id, { modul: 'ava', ansicht: 'lv' }) }]) : []),
  // Import wie bisher: Excel/CSV mit Spaltenzuordnung in die gewählte Liste (Baustein „Tabelle einlesen“)
  ...(darf('tuer', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Import', zeichen: 'import', gruppe: 'Datei', rechts: true,
    tun: () => tabelleEinlesen({ modell: modell('tuer'), felder: dateiFelder(g), fest: { projekt, liste: gewaehlteListe(projekt)! },
      vorschau: ['nr', 'geschoss', 'raumname', 'art', 'anzahl', 'b', 'h', 'brand'] }) }] : []),
  // leere Vorlage (Wunsch 09.12.2026): dieselben Spalten wie beim Import – was extern ausgefüllt wird, liest „Import“ ohne Zuordnen ein (Export: „Excel“)
  { titel: 'Leere Vorlage', zeichen: 'tabelle', gruppe: 'Datei', rechts: true, hilfe: `Leere Excel-Tabelle mit den Spalten der ${NAME[g].liste} – zum Ausfüllen außerhalb (z. B. von Fachplaner:innen), danach „Import“`,
    tun: () => leereVorlage(g) },
];
/** Die Spalten für Datei hinein und hinaus: der größte Spaltensatz der Liste (alles, was die Liste kennt). */
const dateiFelder = (g: Gattung) => (g === 'fenster' ? FENSTER_SAETZE : TUER_SAETZE).at(-1)!.spalten.map((n) => modell('tuer').felder.find((f) => f.name === n)).filter((f): f is Feld => !!f);
/** Leere Excel-Tabelle: nur die Kopfzeile mit den Titeln, die „Import“ von selbst zuordnet. */
const leereVorlage = (g: Gattung) =>
  herunterladen(new Blob([xlsxSchreiben([dateiFelder(g).map((x) => x.titel)], NAME[g].liste)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Vorlage ${NAME[g].liste}.xlsx`);
const listeLoeschen = (projekt: string) => {
  const id = gewaehlteListe(projekt); if (!id) return;
  const l = sicht.tuerliste![id]!, zeilen = tuerenVon(id);
  ausfuehrenMehrere(einVorgang([...zeilen.map((z) => ({ objekt: 'tuer', art: 'loeschen' as const, objektId: z.id, werte: {} })), { objekt: 'tuerliste', art: 'loeschen', objektId: id, werte: {} }], neueKennung),
    `Liste „${String(l.werte.name)}“ löschen`);
  hinweis(`„${String(l.werte.name)}“ mit ${zeilen.length} ${zeilen.length === 1 ? 'Zeile' : 'Zeilen'} gelöscht – Rückgängig holt sie zurück. Positionen im LV bleiben.`);
};

/** Die Fenster der Menüleiste (Liste wählen und verwalten, Aus den Räumen, Prüfen, In LV übernehmen) – Wunsch 06.12.2026: keine Zeile, die alles verschiebt. */
export function TuerlisteOben(p: { projekt: string; gattung: Gattung }) {
  const liste = () => gewaehlteListe(p.projekt);
  const g = () => pruefOffen() ?? p.gattung;
  const zeilen = () => (liste() ? tuerenVon(liste()!, g()) : []);
  const befunde = createMemo(() => befundeVon(liste(), g()));
  const warnungen = () => warnungenVon(liste(), g());
  return (<>
    <Show when={vorschlag()} keyed>{(v) => <ModellVorschlag v={v} zu={() => setVorschlag(null)} />}</Show>
    <Show when={raeumeOffen() && liste()}><AusRaeumen projekt={p.projekt} liste={liste()!} zu={() => setRaeumeOffen(false)} /></Show>
    <Show when={pruefOffen()}>
      <Dialog titel={`Plausibilität der ${NAME[g()].liste}`} onAbbrechen={() => setPruefOffen(null)} knoepfe={<button class="knopf" onClick={() => setPruefOffen(null)}>Schließen</button>}>
        <p class="still-text">{befunde().length ? `${befunde().length} von ${zeilen().length} Zeilen mit Hinweisen${warnungen() ? `, davon ${warnungen()} Warnungen` : ''}. Zeile anklicken springt in die Liste.` : `Alle ${zeilen().length} Zeilen sind plausibel.`}</p>
        <div class="tl-pruefung">
          <For each={befunde()}>{(x) => <button type="button" class="tl-befund" onClick={() => { setPruefOffen(null); springeZu('tuer', x.z.id, { modul: 'ava', ansicht: g() === 'fenster' ? 'fenster' : 'tueren' }); }}>
            <b>{String(x.z.werte.nr || '–')}</b> <span class="still-text">{[x.z.werte.geschoss, x.z.werte.raumname || x.z.werte.raum, x.z.werte.art].filter(Boolean).join(' · ')}</span>
            <For each={x.b}>{(y) => <span classList={{ warnung: y.stufe === 'warnung', hinweis: y.stufe === 'hinweis' }}>{y.stufe === 'warnung' ? '⚠' : 'ℹ'} {y.text}</span>}</For>
          </button>}</For>
        </div>
      </Dialog>
    </Show>
    <Show when={insLvOffen()} keyed>{(x) => <InsLv projekt={p.projekt} liste={liste()} gattung={x.g} ids={x.ids} zu={() => setInsLvOffen(null)} />}</Show>
    <Show when={zubehoerOffen() && liste()}><ZubehoerDialog liste={liste()!} zu={() => setZubehoerOffen(false)} /></Show>
    <Show when={umbenennen() && liste()}><Schwebefenster titel="Liste umbenennen" ohneKreuz onZu={() => setUmbenennen(false)}>
      <Detailkarte modell={modell('tuerliste')} zeile={sicht.tuerliste![liste()!]!} ohneKopf ohneRahmen bestaetigen onZu={() => setUmbenennen(false)} verborgen={['projekt']} />
    </Schwebefenster></Show>
  </>);
}

/** Aus dem Raumbuch wie bisher: je gewähltem Raum des Gebäudemodells eine Tür (Nr. = Raumnummer); Räume mit Tür sind abgewählt. */
function AusRaeumen(p: { projekt: string; liste: string; zu: () => void }) {
  const raeume = createMemo(() => raeumeVon(p.projekt));
  const schon = new Set(tuerenVon(p.liste).map((t) => String(t.werte.raum ?? '')).filter(Boolean));
  const [gewaehlt, setGewaehlt] = createSignal(new Set(raeume().filter((r) => !schon.has(r.nr)).map((r) => r.id)));
  const anlegen = () => {
    const neu = raeume().filter((r) => gewaehlt().has(r.id));
    ausfuehrenMehrere(neu.map((r) => ({ objekt: 'tuer', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.projekt, liste: p.liste, nr: r.nr, raum: r.nr, raumname: r.name, geschoss: r.geschoss, art: 'Innentür', flg: '1-flg.', anzahl: 1 } })),
      `${neu.length} Türen aus den Räumen`);
    hinweis(`${neu.length} ${neu.length === 1 ? 'Tür' : 'Türen'} angelegt.`); p.zu();
  };
  return (
    <Dialog titel="Türen aus den Räumen" onAbbrechen={p.zu} knoepfe={<><button class="knopf" onClick={p.zu}>Abbrechen</button><button class="knopf haupt" disabled={!gewaehlt().size} onClick={anlegen}>Türen anlegen</button></>}>
      <Show when={raeume().length}><p class="still-text">Für jeden gewählten Raum wird eine Tür angelegt (Nr. = Raumnummer). Räume, die schon eine Tür haben, sind abgewählt.</p></Show>
      <RaumWahl raeume={raeume()} gewaehlt={gewaehlt()} onWahl={setGewaehlt} />
    </Dialog>
  );
}

/** „Ins LV“: an ein LV anhängen (oder es angleichen, wenn es schon Positionen aus der Liste hat) oder ein neues LV anlegen. */
/** ids: die angehakten Elemente (Entscheidung 09.12.2026) – nur sie kommen ins LV; die übrigen, die noch nicht im LV stehen, bekommen „nicht ins LV“,
 *  damit der nächste Abgleich sie nicht nachholt. Was schon im LV steht, bleibt. */
export function InsLv(p: { projekt: string; liste?: string; gattung: Gattung; ids?: string[]; zu: () => void }) {
  const n = NAME[p.gattung];
  const listen = () => listenVon(p.projekt);
  const [liste, setListe] = createSignal(p.liste ?? listen()[0]?.id ?? '');
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === p.projekt && lvOffen(l));   // bis zur Vergabe (11.12.2026: auch versandte)
  const [ziel, setZiel] = createSignal<string>(verbundeneLvs(p.projekt, liste(), p.gattung)[0]?.id ?? '');
  const gewaehlt = () => new Set(p.ids ?? tuerenVon(liste(), p.gattung).map((t) => t.id));
  const tueren = () => tuerenVon(liste(), p.gattung).filter((t) => gewaehlt().has(t.id));
  // schon im Ziel-LV: Elemente, deren Position (Schlüssel aus dem Plan der ganzen Liste) dort steht
  const imLv = () => { const da = new Set(ziel() ? positionenVon(ziel()).map((x) => String(x.werte.quelle ?? '')) : []);
    return new Set(liste() ? quelle(liste(), p.gattung).plan().filter((z) => da.has(z.schluessel)).flatMap((z) => z.herkunft) : []); };
  // die Werte nach dem Übernehmen: angehakt → ins LV, sonst (und noch nicht im LV) → nicht ins LV
  const flags = () => tuerenVon(liste(), p.gattung).flatMap((t) => { const soll = gewaehlt().has(t.id) ? null : imLv().has(t.id) ? undefined : true;
    return soll === undefined || (soll === null ? t.werte.nicht_ins_lv !== true : t.werte.nicht_ins_lv === true) ? [] : [{ id: t.id, wert: soll }]; });
  const ersatz = () => new Map(flags().map((f) => [f.id, { ...sicht.tuer![f.id]!.werte, nicht_ins_lv: f.wert }]));
  const q = () => ({ ...quelle(liste(), p.gattung), plan: () => tuerPlan(sicht.tuerliste![liste()]!, p.gattung, ersatz()) });
  const davor = () => flags().map((f) => ({ objekt: 'tuer', art: 'aendern' as const, objektId: f.id, werte: { nicht_ins_lv: f.wert } }));
  const plan = createMemo(() => (liste() ? q().plan() : []));
  // die Optionen (Felder der Liste) ändern sich sofort – Abbrechen nimmt sie zurück
  const start = verlauf().zurueck, schritte = () => Math.max(0, verlauf().zurueck - start);
  const abbrechen = () => { for (let i = schritte(); i > 0; i--) rueckgaengig(); p.zu(); };
  const ok = () => {
    if (!tueren().length) { hinweis(`In der Liste stehen noch keine ${n.eintraege}.`, { art: 'fehler' }); return; }
    p.zu();
    if (ziel()) { lvAbgleichen(sicht.lv![ziel()]!, q(), undefined, davor()); return; }
    const lv = neuesLv(p.projekt, n.lv);
    lvAbgleichen(lv, q(), undefined, [{ objekt: 'lv', art: 'anlegen', objektId: lv.id, werte: lv.werte }, ...davor()]);
    springeZu('lv', lv.id, { modul: 'ava', ansicht: 'lv' });
  };
  return (
    <Dialog titel="Ins LV übernehmen" onAbbrechen={abbrechen} geaendert={() => schritte() > 0}
      knoepfe={<><button class="knopf" data-abbrechen onClick={abbrechen}>Abbrechen</button><button class="knopf haupt" disabled={!tueren().length} onClick={ok}>Übernehmen</button></>}>
      <div class="formular">
        <Show when={listen().length > 1}><Auswahlliste titel="Liste" wert={liste()} optionen={listen().map((l) => ({ wert: l.id, titel: String(l.werte.name) }))} onWert={(w) => { setListe(w); setZiel(verbundeneLvs(p.projekt, w, p.gattung)[0]?.id ?? ''); }} /></Show>
        <Auswahlliste titel="Ziel" wert={ziel()} onWert={setZiel}
          optionen={[{ wert: '', titel: `Neues LV „${n.lv}“ anlegen` }, ...lvs().map((l) => ({ wert: l.id, titel: `${verbundeneLvs(p.projekt, liste(), p.gattung).some((x) => x.id === l.id) ? 'angleichen' : 'anhängen an'}: LV ${[l.werte.nummer, l.werte.name].filter(Boolean).join(' · ')}` }))]} />
        <Show when={sicht.tuerliste?.[liste()]}>{(l) => <Detailkarte modell={modell('tuerliste')} zeile={l()} ohneKopf ohneRahmen nurGruppen={['Ins LV']} />}</Show>
        <p class="still-text">{tueren().length} {n.eintraege} → {plan().filter((z) => z.art === 'normal').length} Positionen. Gleiche Ausführung wird eine Position (Menge = Stückzahl); je Gruppe (Fenster, Außentüren, Innentüren) ein Titel mit Systembeschreibung. Angleichen: geänderte Mengen und Texte werden angepasst, neue Ausführungen kommen dazu, weggefallene bekommen Menge 0 – OZ, Preise und Vergabe bleiben.</p>
      </div>
    </Dialog>
  );
}
