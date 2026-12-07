// Fenster- & Türliste (AVA): aus dem Gebäudemodell füllen, ins LV übernehmen und das LV auf dem Stand der Liste halten.
// Die Rechnung (Gruppen, gleiche Ausführung, Systembeschreibung) steht in module/ava/tueren.ts, das Speisen des LV in lvquelle.tsx.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import { quelleVon } from '../module/ava/lvplan';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Detailkarte } from './baukasten/detailkarte';
import { Dialog } from './baukasten/dialog';
import { Schwebefenster } from './baukasten/schwebefenster';
import { lvAbgleichen, lvName, modellBauteile, neuesLv, offenIm, positionenVon, tuerQuelle } from './lvquelle';
import { springeZu } from './sprung';
import { RaumWahl, raeumeVon } from './raumwahl';
import { tuerPruefen } from '../module/ava/tuerpruefung';
import { tabelleEinlesen } from './baukasten/tabelleeinlesen';
import { zeigeMenue } from './baukasten/kontextmenue';
import { ZubehoerDialog } from './fensterzubehoer';
import { ausfuehrenMehrere, lebende, rueckgaengig, sicht, verlauf } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { holen, merken } from './unterbau/speicher';

const listenVon = (projekt: string) => lebende('tuerliste').filter((z) => z.werte.projekt === projekt).sort((a, b) => String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
const tuerenVon = (liste: string) => lebende('tuer').filter((z) => z.werte.liste === liste);
/** LVs, in denen schon Zeilen aus dieser Liste stehen. */
const verbundeneLvs = (projekt: string, liste: string) => lebende('lv').filter((l) => l.werte.projekt === projekt && positionenVon(l.id).some((p) => quelleVon(p) === liste));

/** „1,26 × 1,38 m, Brüstung 0,9 m“ → Breite, Höhe, Brüstung in m. */
function masse(t: unknown): { b?: number; h?: number; bruestung?: number } {
  const s = String(t ?? '').replace(/,/g, '.'), m = /([\d.]+)\s*[×x]\s*([\d.]+)/.exec(s), br = /Brüstung\s*([\d.]+)/.exec(s);
  return { ...(m ? { b: Number(m[1]), h: Number(m[2]) } : {}), ...(br ? { bruestung: Number(br[1]) } : {}) };
}

/** Türen und Fenster des Gebäudemodells (gewählte Version) in die Liste – nur die, die noch nicht drinstehen. */
export function ausDemModell(projekt: string, listeGewaehlt?: string): void {
  const bauteile = modellBauteile(projekt).filter((b) => b.werte.art === 'tuer' || b.werte.art === 'fenster');
  if (!bauteile.length) { hinweis('Im Gebäudemodell gibt es keine Türen und Fenster (IFC einlesen oder Bauteile anlegen).', { art: 'fehler' }); return; }
  const befehle: Vorlage[] = [];
  let liste = listeGewaehlt ?? listenVon(projekt)[0]?.id;
  if (!liste) { liste = neueKennung(); befehle.push({ objekt: 'tuerliste', art: 'anlegen', objektId: liste, werte: { projekt, name: 'Fenster- & Türliste' } }); }
  const schon = new Set(lebende('tuer').filter((t) => t.werte.liste === liste).map((t) => t.werte.bauteil));
  const geschoss = (id: unknown) => String(sicht.geschoss?.[String(id ?? '')]?.werte.name ?? '');
  const neu = bauteile.filter((b) => !schon.has(b.id)).sort((a, b) => geschoss(a.werte.geschoss).localeCompare(geschoss(b.werte.geschoss), 'de', { numeric: true }) || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
  if (!neu.length) { hinweis('Alle Türen und Fenster des Gebäudemodells stehen schon in der Liste.'); return; }
  const zaehler = { F: tuerenVon(liste).filter((t) => /^F/i.test(String(t.werte.nr ?? ''))).length, T: tuerenVon(liste).filter((t) => /^T/i.test(String(t.werte.nr ?? ''))).length };
  for (const b of neu) {
    const fenster = b.werte.art === 'fenster', k = fenster ? 'F' : 'T';
    befehle.push({ objekt: 'tuer', art: 'anlegen', objektId: neueKennung(), werte: {
      projekt, liste, bauteil: b.id, nr: `${k}${String(++zaehler[k]).padStart(2, '0')}`, geschoss: geschoss(b.werte.geschoss), anzahl: Number(b.werte.menge ?? 1) || 1,
      art: fenster ? 'Fenster' : b.werte.lage === 'aussen' ? 'Außentür' : 'Innentür', ...masse(b.werte.abmessung),
    } });
  }
  ausfuehrenMehrere(befehle, `${neu.length} Türen/Fenster aus dem Gebäudemodell`);
  hinweis(`${neu.length} ${neu.length === 1 ? 'Tür/Fenster' : 'Türen und Fenster'} aus dem Gebäudemodell übernommen – Ausführung jetzt in der Liste ergänzen.`);
}

const quelle = (liste: string) => tuerQuelle(sicht.tuerliste![liste]!);
/** Wie weit die verbundenen LVs vom Stand der Liste abweichen (für den Hinweis über der Liste). */
export const lvStand = (projekt: string, liste: string): { lv: Zeile; offen: number }[] => verbundeneLvs(projekt, liste).map((lv) => ({ lv, offen: offenIm(lv, quelle(liste)) }));

/** Die Reiter über der Tabelle wie bisher (Übersicht, Maße & Fenster, Ausführung, Anforderungen & Beschlag, Alle Spalten). */
export const TUER_SAETZE = [
  { id: 'uebersicht', titel: 'Übersicht', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'art', 'anzahl', 'flg', 'din', 'b', 'h', 'wand', 'brand', 'schall', 'ausstattung', 'bem'] },
  { id: 'masse', titel: 'Maße & Fenster', spalten: ['nr', 'geschoss', 'raum', 'typ', 'art', 'anzahl', 'b', 'h', 'wand', 'bruestung', 'glas'] },
  { id: 'ausfuehrung', titel: 'Ausführung', spalten: ['nr', 'geschoss', 'raum', 'art', 'zarge', 'blatt', 'oberfl', 'farbe', 'glas', 'ausstattung'] },
  { id: 'anforderungen', titel: 'Anforderungen & Beschlag', spalten: ['nr', 'geschoss', 'raum', 'art', 'brand', 'schall', 'rc', 'klima', 'schloss', 'beschlag', 'ausstattung'] },
  { id: 'alle', titel: 'Alle Spalten', spalten: ['nr', 'geschoss', 'raum', 'raumname', 'zu', 'typ', 'anzahl', 'art', 'flg', 'din', 'b', 'h', 'wand', 'bruestung',
    'zarge', 'blatt', 'oberfl', 'farbe', 'glas', 'brand', 'schall', 'rc', 'klima', 'schloss', 'beschlag', 'ausstattung', 'bem'] },
];
const [insLvOffen, setInsLvOffen] = createSignal(false);
const [pruefOffen, setPruefOffen] = createSignal(false);
const [raeumeOffen, setRaeumeOffen] = createSignal(false);
const [umbenennen, setUmbenennen] = createSignal(false);
const [zubehoerOffen, setZubehoerOffen] = createSignal(false);
// Die gewählte Liste je Projekt (wie bisher gemerkt); ohne Wahl die erste
const [listeWahl, setListeWahl] = createSignal<Record<string, string>>(holen<Record<string, string>>('bp_tuerliste_wahl', {}));
export const gewaehlteListe = (projekt: string): string | undefined => { const l = listenVon(projekt); return l.find((x) => x.id === listeWahl()[projekt])?.id ?? l[0]?.id; };
const listeWaehlen = (projekt: string, id: string) => { const n = { ...listeWahl(), [projekt]: id }; setListeWahl(n); merken('bp_tuerliste_wahl', n); };
/** Vor dem ersten Eintrag: gibt es im Projekt noch keine Liste, wird sie angelegt (Wunsch 07.12.2026) – sonst hätte „Liste“ keine Wahl. */
export const ersteListe = (projekt: string | null | undefined) => { if (projekt && !listenVon(projekt).length && darf('tuerliste', 'schreiben')) listeNeu(projekt); };
const listeNeu = (projekt: string) => {
  const id = neueKennung(), n = listenVon(projekt).length;
  ausfuehrenMehrere([{ objekt: 'tuerliste', art: 'anlegen', objektId: id, werte: { projekt, name: n ? `Türliste ${n + 1}` : 'Fenster- & Türliste' } }], 'Neue Türliste');
  listeWaehlen(projekt, id);
};
/** Nr. hochzählen wie bisher: „T 07“ → „T 08“, „F01a“ bleibt ohne Zahl am Ende leer. */
export const naechsteNr = (nr: unknown) => { const m = /^(.*?)(\d+)(\D*)$/.exec(String(nr ?? '')); return m ? m[1]! + String(Number(m[2]) + 1).padStart(m[2]!.length, '0') + m[3]! : ''; };
/** Neue Zeile wie bisher: die Ausführung der letzten Zeile, Nr. hochgezählt, Raum und Bemerkung leer. */
export const neueZeileVorgabe = (vorhandene: Zeile[]): Record<string, string | number | boolean | null> => {
  const letzte = [...vorhandene].sort((a, b) => String(a.werte.nr ?? '').localeCompare(String(b.werte.nr ?? ''), 'de', { numeric: true })).at(-1);
  if (!letzte) return { anzahl: 1 };
  const { nr, raum: _r, raumname: _n, zu: _z, bem: _b, bauteil: _t, projekt: _p, liste: _l, ...ausfuehrung } = letzte.werte;
  return { ...(ausfuehrung as Record<string, string | number | boolean | null>), nr: naechsteNr(nr) };
};
/** Stückzahl einer Liste (Anzahl je Zeile, mindestens 1). */
const stueck = (zeilen: Zeile[]) => zeilen.reduce((s, z) => s + Math.max(1, Number(z.werte.anzahl ?? 1) || 1), 0);

/** Die Knöpfe der Ansicht (Menüleiste) – wie bisher rechts die Liste selbst löschen. */
/** Befunde der Plausibilität einer Liste, nach Nr. */
const befundeVon = (liste: string | undefined) => { const zeilen = liste ? tuerenVon(liste) : [], alle = zeilen.map((z) => z.werte);
  return zeilen.map((z) => ({ z, b: tuerPruefen(z.werte, alle) })).filter((x) => x.b.length).sort((a, b) => String(a.z.werte.nr ?? '').localeCompare(String(b.z.werte.nr ?? ''), 'de', { numeric: true })); };
const warnungenVon = (liste: string | undefined) => befundeVon(liste).reduce((n, x) => n + x.b.filter((y) => y.stufe === 'warnung').length, 0);
/** Die Liste wählen und verwalten (wie bisher die Reiter „Liste 1 · Liste 2 · ＋ Liste“) – als Menü am Knopf, damit über der Tabelle nichts springt. */
const listenMenue = (e: MouseEvent, projekt: string) => zeigeMenue(e, [
  ...listenVon(projekt).map((l) => ({ titel: `${l.id === gewaehlteListe(projekt) ? '● ' : ''}${String(l.werte.name)} · ${tuerenVon(l.id).length} ${tuerenVon(l.id).length === 1 ? 'Zeile' : 'Zeilen'}, ${stueck(tuerenVon(l.id))} Stück`, tun: () => listeWaehlen(projekt, l.id) })),
  ...(darf('tuerliste', 'schreiben') ? [{ titel: 'Neue Liste (z. B. je Bauteil oder Stand)', tun: () => listeNeu(projekt) }] : []),
  ...(darf('tuerliste', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Umbenennen …', tun: () => setUmbenennen(true) }] : []),
  ...(gewaehlteListe(projekt) ? [{ titel: 'Zubehör (Vorbemerkung) …', tun: () => setZubehoerOffen(true) }] : []),
  ...(darf('tuerliste', 'loeschen') && gewaehlteListe(projekt) ? [{ titel: 'Liste löschen', gefahr: true, tun: () => listeLoeschen(projekt) }] : []),
]);

export const tuerKnoepfe = (projekt: string) => [
  { titel: gewaehlteListe(projekt) ? String(sicht.tuerliste?.[gewaehlteListe(projekt)!]?.werte.name ?? 'Liste') : 'Liste', zeichen: 'liste', gruppe: 'Liste', tun: (e: MouseEvent) => listenMenue(e, projekt) },
  // legt die Liste selbst an, wenn es noch keine gibt
  ...(darf('tuer', 'schreiben') ? [{ titel: 'Aus dem Gebäudemodell', zeichen: 'gebaeude', gruppe: 'Einlesen', tun: () => ausDemModell(projekt, gewaehlteListe(projekt)) }] : []),
  ...(darf('tuer', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Aus den Räumen …', zeichen: 'haus', gruppe: 'Einlesen', tun: () => setRaeumeOffen(true) }] : []),
  ...(gewaehlteListe(projekt) && tuerenVon(gewaehlteListe(projekt)!).length ? [{ titel: warnungenVon(gewaehlteListe(projekt)) ? `${warnungenVon(gewaehlteListe(projekt))} prüfen` : 'Prüfen', zeichen: 'haken', gruppe: 'Prüfen', tun: () => setPruefOffen(true) }] : []),
  ...(gewaehlteListe(projekt) && tuerenVon(gewaehlteListe(projekt)!).length && darf('lv_position', 'schreiben') ? [{ titel: 'In LV übernehmen …', zeichen: 'tabelle', gruppe: 'LV', haupt: true, tun: () => setInsLvOffen(true) }] : []),
  // Import wie bisher: Excel/CSV mit Spaltenzuordnung in die gewählte Liste (Baustein „Tabelle einlesen“)
  ...(darf('tuer', 'schreiben') && gewaehlteListe(projekt) ? [{ titel: 'Import', zeichen: 'import', gruppe: 'Datei', rechts: true,
    tun: () => tabelleEinlesen({ modell: modell('tuer'), felder: TUER_SAETZE.at(-1)!.spalten.map((n) => modell('tuer').felder.find((f) => f.name === n)!).filter(Boolean), fest: { projekt, liste: gewaehlteListe(projekt)! },
      vorschau: ['nr', 'geschoss', 'raumname', 'art', 'anzahl', 'b', 'h', 'brand'] }) }] : []),
];
const listeLoeschen = (projekt: string) => {
  const id = gewaehlteListe(projekt); if (!id) return;
  const l = sicht.tuerliste![id]!, zeilen = tuerenVon(id);
  ausfuehrenMehrere([...zeilen.map((z) => ({ objekt: 'tuer', art: 'loeschen' as const, objektId: z.id, werte: {} })), { objekt: 'tuerliste', art: 'loeschen', objektId: id, werte: {} }],
    `Liste „${String(l.werte.name)}“ löschen`);
  hinweis(`„${String(l.werte.name)}“ mit ${zeilen.length} ${zeilen.length === 1 ? 'Zeile' : 'Zeilen'} gelöscht – Rückgängig holt sie zurück. Positionen im LV bleiben.`);
};

/** Über der Tabelle nur noch, was gerade zu tun ist: ob die LVs aus der Liste auf dem Stand sind (Abgleichen), dazu die Fenster der
 *  Menüleiste (Liste wählen und verwalten, Aus den Räumen, Prüfen, In LV übernehmen) – Wunsch 06.12.2026: keine Zeile, die alles verschiebt. */
export function TuerlisteOben(p: { projekt: string }) {
  const liste = () => gewaehlteListe(p.projekt);
  const stand = createMemo(() => (liste() ? lvStand(p.projekt, liste()!) : []));
  const zeilen = () => (liste() ? tuerenVon(liste()!) : []);
  const befunde = createMemo(() => befundeVon(liste()));
  const warnungen = () => warnungenVon(liste());
  return (<>
    <Show when={raeumeOffen() && liste()}><AusRaeumen projekt={p.projekt} liste={liste()!} zu={() => setRaeumeOffen(false)} /></Show>
    <Show when={pruefOffen()}>
      <Dialog titel="Plausibilität der Fenster- & Türliste" onAbbrechen={() => setPruefOffen(false)} knoepfe={<button class="knopf" onClick={() => setPruefOffen(false)}>Schließen</button>}>
        <p class="still-text">{befunde().length ? `${befunde().length} von ${zeilen().length} Zeilen mit Hinweisen${warnungen() ? `, davon ${warnungen()} Warnungen` : ''}. Zeile anklicken springt in die Liste.` : `Alle ${zeilen().length} Zeilen sind plausibel.`}</p>
        <div class="tl-pruefung">
          <For each={befunde()}>{(x) => <button type="button" class="tl-befund" onClick={() => { setPruefOffen(false); springeZu('tuer', x.z.id, { modul: 'ava', ansicht: 'tueren' }); }}>
            <b>{String(x.z.werte.nr || '–')}</b> <span class="still-text">{[x.z.werte.geschoss, x.z.werte.raumname || x.z.werte.raum, x.z.werte.art].filter(Boolean).join(' · ')}</span>
            <For each={x.b}>{(y) => <span classList={{ warnung: y.stufe === 'warnung', hinweis: y.stufe === 'hinweis' }}>{y.stufe === 'warnung' ? '⚠' : 'ℹ'} {y.text}</span>}</For>
          </button>}</For>
        </div>
      </Dialog>
    </Show>
    <Show when={insLvOffen()}><InsLv projekt={p.projekt} liste={liste()} zu={() => setInsLvOffen(false)} /></Show>
    <Show when={zubehoerOffen() && liste()}><ZubehoerDialog liste={liste()!} zu={() => setZubehoerOffen(false)} /></Show>
    <Show when={umbenennen() && liste()}><Schwebefenster titel="Liste umbenennen" ohneKreuz onZu={() => setUmbenennen(false)}>
      <Detailkarte modell={modell('tuerliste')} zeile={sicht.tuerliste![liste()!]!} ohneKopf ohneRahmen bestaetigen onZu={() => setUmbenennen(false)} verborgen={['projekt']} />
    </Schwebefenster></Show>
    <Show when={stand().length}>
      <div class="hinweis-leiste">
        <For each={stand()}>{(s) => (
          <span>LV {lvName(s.lv)}: {s.offen ? `${s.offen} ${s.offen === 1 ? 'Änderung' : 'Änderungen'} aus der Liste noch nicht im LV` : 'auf dem Stand der Liste'}
            <Show when={s.offen && darf('lv_position', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => lvAbgleichen(s.lv, quelle(liste()!))}>Abgleichen</button></Show>
            {' '}<button type="button" class="knopf klein still" onClick={() => springeZu('lv', s.lv.id, { modul: 'ava', ansicht: 'lv' })}>Zum LV</button></span>)}</For>
      </div>
    </Show>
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
export function InsLv(p: { projekt: string; liste?: string; zu: () => void }) {
  const listen = () => listenVon(p.projekt);
  const [liste, setListe] = createSignal(p.liste ?? listen()[0]?.id ?? '');
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === p.projekt && String(l.werte.status ?? 'bearbeitung') === 'bearbeitung');
  const [ziel, setZiel] = createSignal<string>(verbundeneLvs(p.projekt, liste())[0]?.id ?? '');
  const tueren = () => tuerenVon(liste());
  const plan = createMemo(() => (liste() ? quelle(liste()).plan() : []));
  // die Optionen (Felder der Liste) ändern sich sofort – Abbrechen nimmt sie zurück
  const start = verlauf().zurueck, schritte = () => Math.max(0, verlauf().zurueck - start);
  const abbrechen = () => { for (let i = schritte(); i > 0; i--) rueckgaengig(); p.zu(); };
  const ok = () => {
    if (!tueren().length) { hinweis('In der Liste stehen noch keine Türen.', { art: 'fehler' }); return; }
    p.zu();
    if (ziel()) { lvAbgleichen(sicht.lv![ziel()]!, quelle(liste())); return; }
    const lv = neuesLv(p.projekt, 'Fenster und Türen');
    lvAbgleichen(lv, quelle(liste()), undefined, [{ objekt: 'lv', art: 'anlegen', objektId: lv.id, werte: lv.werte }]);
    springeZu('lv', lv.id, { modul: 'ava', ansicht: 'lv' });
  };
  return (
    <Dialog titel="Ins LV übernehmen" onAbbrechen={abbrechen} geaendert={() => schritte() > 0}
      knoepfe={<><button class="knopf" data-abbrechen onClick={abbrechen}>Abbrechen</button><button class="knopf haupt" disabled={!tueren().length} onClick={ok}>Übernehmen</button></>}>
      <div class="formular">
        <Show when={listen().length > 1}><Auswahlliste titel="Liste" wert={liste()} optionen={listen().map((l) => ({ wert: l.id, titel: String(l.werte.name) }))} onWert={(w) => { setListe(w); setZiel(verbundeneLvs(p.projekt, w)[0]?.id ?? ''); }} /></Show>
        <Auswahlliste titel="Ziel" wert={ziel()} onWert={setZiel}
          optionen={[{ wert: '', titel: 'Neues LV „Fenster und Türen“ anlegen' }, ...lvs().map((l) => ({ wert: l.id, titel: `${verbundeneLvs(p.projekt, liste()).some((x) => x.id === l.id) ? 'angleichen' : 'anhängen an'}: LV ${[l.werte.nummer, l.werte.name].filter(Boolean).join(' · ')}` }))]} />
        <Show when={sicht.tuerliste?.[liste()]}>{(l) => <Detailkarte modell={modell('tuerliste')} zeile={l()} ohneKopf ohneRahmen nurGruppen={['Ins LV']} />}</Show>
        <p class="still-text">{tueren().length} Türen/Fenster → {plan().filter((z) => z.art === 'normal').length} Positionen. Gleiche Ausführung wird eine Position (Menge = Stückzahl); je Gruppe (Fenster, Außentüren, Innentüren) ein Titel mit Systembeschreibung. Angleichen: geänderte Mengen und Texte werden angepasst, neue Ausführungen kommen dazu, weggefallene bekommen Menge 0 – OZ, Preise und Vergabe bleiben.</p>
      </div>
    </Dialog>
  );
}
