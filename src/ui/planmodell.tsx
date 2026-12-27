// Der Terminplan aus dem Gebäudemodell (Entscheidungen von Matthias, 24.12.2026; module/bauzeitenplan/ausmodell.ts, planfolgen.ts): rechts im Bauzeitenplan der Reiter
// „Gebäudemodell“ – Plan erzeugen, ob er dem Modell folgt, was aus dem Leistungskatalog dazukommt; über dem Plan ein Band, was dem Modell gefolgt ist oder worin es
// abweicht; an der Leistung, woher ihre Dauer kommt und warum sie nach einer anderen steht.
import { For, Show, createMemo, createSignal, untrack, type JSX } from 'solid-js';
import { einVorgang, type Vorlage, type Zeile } from '../kern/befehl';
import { arbeitZuKatalog, DAZU_AB_WERK, LEUTE, REGEL_DACH, STUNDEN_JE_TAG } from '../module/bauzeitenplan/arbeiten';
import { AUS_MODELL, dazuLesen, istAusModell, katalogLesen, planAusModell, planPositionen, planquelleAus, type KatalogLeistung, type Stundenquelle } from '../module/bauzeitenplan/ausmodell';
import { alsGefuehrt, leuteSetzen, planEntfallen, planFolgen, planFolgtVonSelbst, planGesehen, planVorher, type Beteiligt, type PlanFolge } from '../module/bauzeitenplan/planfolgen';
import { heuteIso } from '../kern/datum';
import { naechsterMontag } from '../module/bauzeitenplan/plan';
import { FOLGT_MODELL, schwaechsteStufe } from '../module/gebaeudewissen/gefuehrt';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Belegstufe, Stufe } from './baukasten/belegstufe';
import { mengenstufe, mengeZeigen } from './gebaeudeeingabe';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { Haken } from './baukasten/haken';
import { Zeichen } from './baukasten/zeichen';
import { zahlText } from './lvbearbeiten';
import { lvVersion } from './lvquelle';
import { positionenGeholt, positionenZu } from './positionen';
import { gueltigeVersion } from './projekt';
import { appOeffnen, springeZu } from './sprung';
import { ausfuehren, ausfuehrenMehrere, geaendert, gemerkt, lebende, lebendeMit, rueckgaengig, sicht, wirksameWerte } from './unterbau/abgleich';
import { darf, istAdmin, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

/** Welcher Reiter rechts im Bauzeitenplan gilt (null: Details, sonst sein Titel). */
export const PLAN_REITER = 'Gebäudemodell';
export const [planReiter, setPlanReiter] = createSignal<string | null>(null);

const zahlWort = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;
const tage = (n: number) => zahlWort(n, 'Tag', 'Tage');
const zeitplanVon = (version: string): Zeile | undefined => lebendeMit('zeitplan', 'version', version)[0];
const vomFrueheren = (v: Zeile) => String(v.werte.kennung ?? '').startsWith('assistent:');
/** Folgt diese Version von selbst? Nur die gültige – eine andere ist ein festgehaltener Stand, sie folgt auf Knopfdruck. */
const vonSelbst = (projekt: string, version: string): boolean => gueltigeVersion(projekt, 'bauzeitenplan')?.id === version && planFolgtVonSelbst(wirksameWerte(modell('zeitplan'), zeitplanVon(version)?.werte).folgt_modell);
const beteiligte = (projekt: string): Beteiligt[] => lebendeMit('projekt_kontakt', 'projekt', projekt).map((z) => ({ kontakt: String(z.werte.kontakt ?? ''), name: String(sicht.kontakt?.[String(z.werte.kontakt)]?.werte.name ?? ''), aufgabe: String(z.werte.aufgabe ?? '') })).filter((x) => x.name);
const katalog = (): Map<string, KatalogLeistung> => gemerkt('leistungsvorlage', 'plankatalog', () => katalogLesen([...lebende('leistungsvorlage')].sort((a, b) => Number(a.werte.reihe ?? 0) - Number(b.werte.reihe ?? 0))));

const MODELLOBJEKTE = ['bauteil', 'leistung', 'geschoss', 'raum', 'aufbau', 'aufbau_schicht', 'gebaeudeteil', 'kostengruppe', 'leistungsvorlage', 'version'];
/** Was die gültige Version des Gebäudemodells für den Plan hergibt – null, solange Positionen geholt werden oder es keine gibt. */
function quelle(projekt: string) {
  const v = lvVersion(projekt)?.id; if (!v || !katalog().size) return null;
  const z = gemerkt(MODELLOBJEKTE, `planquelle:${v}`, () => { const L = (o: string) => lebendeMit(o, 'version', v); return { bauteile: L('bauteil'), leistungen: L('leistung'), geschosse: L('geschoss'), raeume: L('raum'), aufbauten: L('aufbau'), schichten: L('aufbau_schicht'), teile: L('gebaeudeteil'), kgs: lebende('kostengruppe') }; });
  const codes = gemerkt(['aufbau', 'aufbau_schicht'], `plancodes:${v}`, () => planPositionen(z)), positionen = positionenZu(codes); if (!positionenGeholt(codes)) return null;
  return gemerkt(MODELLOBJEKTE, `planquelle-fertig:${v}`, () => planquelleAus(z, positionen, lebende('leistungsvorlage')));   // dieselbe Quelle, solange sich am Modell nichts ändert
}
/** Der Plan dieser Version gegen das Gebäudemodell. `dazu`: als stünde diese Auswahl schon da. */
function folgeVon(projekt: string, version: string, dazu?: string): PlanFolge | null {
  const q = quelle(projekt), zp = zeitplanVon(version); if (!q || !zp) return null;
  for (const o of ['vorgang', 'verknuepfung', 'zeitplan']) geaendert(o);   // einmal je Änderung rechnen – nicht jede Zeile einzeln verfolgen
  return untrack(() => {
  const alle = (o: string) => Object.values(sicht[o] ?? {}).filter((x) => x.werte.version === version), mit = (z: Zeile) => alsGefuehrt(z, (f) => z.herkunft?.[f]);
  const V = alle('vorgang'), L = alle('verknuepfung');
  return planFolgen({ projekt, version, zeitplan: dazu === undefined ? zp : { id: zp.id, werte: { ...zp.werte, dazu } }, vorgaenge: V.filter((x) => !x.geloescht).map(mit), geloescht: V.filter((x) => x.geloescht), verbindungen: L.filter((x) => !x.geloescht).map(mit), verbindungenGeloescht: L.filter((x) => x.geloescht) }, q); });
}
/** Bauzeit in Arbeitstagen, wie sie aus dem Gebäudemodell und dem Leistungskatalog folgt (ohne was im Plan von Hand gesetzt ist) – null ohne Gebäudemodell. */
export const tageAusModell = (projekt: string): number | null => { const q = quelle(projekt); return q ? planAusModell(q, dazuLesen('')).tage || null : null; };
const befehle = (f: PlanFolge, projekt: string, still = false): Vorlage[] => f.befehle({ neueKennung, jetzt: new Date().toISOString(), beteiligte: beteiligte(projekt), still });

/** Leere Seite des Bauzeitenplans (Entscheidung von Matthias, 25.12.2026): ein Knopf, der Version, Kalender und Plan in einem Vorgang anlegt – ein Rückgängig.
 *  Nur zu sehen, wenn die gültige Version des Gebäudemodells etwas mit Zeitansatz hat. `gewaehlt`: die neue Version zeigen. */
export function PlanAusModellAnlegen(p: { projekt: string; ersteVersion: boolean; gewaehlt: (version: string) => void }): JSX.Element {
  const q = createMemo(() => quelle(p.projekt)), n = createMemo(() => { const x = q(); return x ? planAusModell(x, dazuLesen('')).vorgaenge.length : 0; });
  const anlegen = () => { const x = q(); if (!x) return; const version = neueKennung(), zp = neueKennung(), werte = { projekt: p.projekt, version, anfang: naechsterMontag(heuteIso()), arbeitswoche: '5', bundesland: '', notiz: '' };
    const f = planFolgen({ projekt: p.projekt, version, zeitplan: { id: zp, werte }, vorgaenge: [], geloescht: [], verbindungen: [], verbindungenGeloescht: [] }, x);
    ausfuehrenMehrere(einVorgang([{ objekt: 'version', art: 'anlegen', objektId: version, werte: { projekt: p.projekt, bereich: 'bauzeitenplan', name: 'Aus dem Gebäudemodell', gueltig: p.ersteVersion, notiz: '' } },
      { objekt: 'zeitplan', art: 'anlegen', objektId: zp, werte }, ...befehle(f, p.projekt)], neueKennung), 'Terminplan aus dem Gebäudemodell anlegen');
    p.gewaehlt(version); hinweis(`${zahlWort(f.soll.vorgaenge.length, 'Leistung', 'Leistungen')} aus dem Gebäudemodell.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  return <Show when={n() && darf('version', 'schreiben') && darf('vorgang', 'schreiben') && darf('zeitplan', 'schreiben')}><button type="button" class="knopf" onClick={anlegen}>Aus dem Gebäudemodell erzeugen ({zahlWort(n(), 'Leistung', 'Leistungen')})</button></Show>;
}

// ---------- Das Band über dem Plan ----------
interface Aenderung { name: string; art: 'neu' | 'anders' | 'weg'; vorher: string; jetzt: string }
const gefolgt = (vorgaenge: Zeile[], zp: Zeile | undefined): Aenderung[] => [...vorgaenge.flatMap((v): Aenderung[] => { const m = planVorher(v.werte); if (!m) return []; const name = String(v.werte.name ?? ''), d = Number(v.werte.dauer ?? 0);
  if (m.weg) return [{ name, art: 'weg', vorher: tage(d), jetzt: 'steht nicht mehr im Gebäudemodell – du hattest hier etwas eingetragen, deshalb steht die Leistung noch da' }];
  if (m.neu) return [{ name, art: 'neu', vorher: '', jetzt: tage(d) }];
  return [{ name, art: 'anders', vorher: [...(m.name !== undefined ? [`„${m.name}“`] : []), ...(m.dauer !== undefined ? [tage(m.dauer)] : [])].join(', '), jetzt: m.dauer !== undefined ? tage(d) : name }]; }),
...planEntfallen(zp?.werte).map((x): Aenderung => ({ name: x.name, art: 'weg', vorher: tage(x.dauer), jetzt: 'steht nicht mehr im Gebäudemodell und ist aus dem Plan genommen' }))];
const anstehend = (f: PlanFolge): Aenderung[] => [...f.anders.map(({ v, werte }): Aenderung => ({ name: String(v.werte.name ?? ''), art: 'anders', vorher: werte.dauer !== undefined ? tage(Number(v.werte.dauer ?? 0)) : '', jetzt: [...(werte.name !== undefined ? [`„${String(werte.name)}“`] : []), ...(werte.dauer !== undefined ? [tage(Number(werte.dauer))] : [])].join(', ') })),
  ...f.neu.map((x): Aenderung => ({ name: x.name, art: 'neu', vorher: '', jetzt: tage(x.dauer) })), ...f.weg.map((v): Aenderung => ({ name: String(v.werte.name ?? ''), art: 'weg', vorher: tage(Number(v.werte.dauer ?? 0)), jetzt: 'steht nicht mehr im Gebäudemodell' }))];
const inWorten = (L: Aenderung[]) => (['anders', 'neu', 'weg'] as const).map((a) => ({ a, n: L.filter((x) => x.art === a).length })).filter((x) => x.n).map(({ a, n }) => `${n} ${a === 'anders' ? 'geändert' : a === 'neu' ? 'neu' : 'entfallen'}`).join(', ');
const Tabelle = (p: { zeilen: Aenderung[] }) => <table class="form-tabelle lvf-tabelle"><colgroup><col /><col class="lvf-alt" /><col class="lvf-neu" /></colgroup><thead><tr><th>Leistung</th><th>vorher</th><th>jetzt</th></tr></thead>
  <tbody><For each={p.zeilen}>{(z) => <tr class={`plf-${z.art}`}><td>{z.name}</td><td>{z.vorher}</td><td>{z.art === 'neu' ? <b>neu: </b> : null}{z.jetzt}</td></tr>}</For></tbody></table>;

/** Gleiche Namen zusammengezählt, in der Reihenfolge ihres ersten Vorkommens – 16 gleiche Fenster sind eine Zeile. */
const jeName = (namen: string[]): [string, number][] => { const m = new Map<string, number>(); for (const n of namen) m.set(n, (m.get(n) ?? 0) + 1); return [...m]; };

export function PlanFolgeBand(p: { projekt: string; version: string }): JSX.Element {
  const [offen, setOffen] = createSignal<'gefolgt' | 'uebernehmen' | null>(null), schreiben = () => darf('vorgang', 'schreiben');
  const vorgaenge = createMemo(() => lebendeMit('vorgang', 'version', p.version)), hat = createMemo(() => vorgaenge().some((v) => istAusModell(v.werte.kennung)));
  const schon = createMemo(() => gefolgt(vorgaenge(), zeitplanVon(p.version)));
  const folge = createMemo(() => { if (!hat() || vonSelbst(p.projekt, p.version)) return null; const f = folgeVon(p.projekt, p.version); return f?.sichtbar ? f : null; }), kommt = createMemo(() => (folge() ? anstehend(folge()!) : []));
  const gesehen = () => { ausfuehrenMehrere(planGesehen(vorgaenge(), zeitplanVon(p.version)), 'Änderungen aus dem Gebäudemodell gesehen'); setOffen(null); };
  const uebernehmen = () => { const f = folge(); if (!f) return; const was = inWorten(kommt()); ausfuehrenMehrere(einVorgang(befehle(f, p.projekt, true), neueKennung), 'Terminplan dem Gebäudemodell nachziehen'); setOffen(null); hinweis(`Terminplan: ${was}.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  return <>
    <Show when={schon().length}><div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} /><span><b>{schon().length === 1 ? '1 Leistung ist' : `${schon().length} Leistungen sind`} dem Gebäudemodell gefolgt</b> <span class="still-text">{inWorten(schon())}</span></span>
      <button type="button" class="knopf klein" onClick={() => setOffen('gefolgt')}>Was hat sich geändert?</button><Show when={schreiben()}><button type="button" class="knopf klein" onClick={gesehen}>Gesehen</button></Show></div></Show>
    <Show when={folge()}><div class="lvf-band" role="status"><Zeichen name="bausteine" groesse={16} /><span><b>Das Gebäudemodell weicht ab:</b> {inWorten(kommt())}</span>
      <button type="button" class="knopf klein" onClick={() => setOffen('uebernehmen')}>{schreiben() ? 'Übernehmen …' : 'Ansehen'}</button></div></Show>
    <Show when={offen() === 'gefolgt'}><Dialog titel="Aus dem Gebäudemodell geändert" breite={760} onAbbrechen={() => setOffen(null)} knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>Schließen</button><Show when={schreiben()}><button type="button" class="knopf haupt" onClick={gesehen}>Gesehen</button></Show></>}><Tabelle zeilen={schon()} /></Dialog></Show>
    <Show when={offen() === 'uebernehmen' && folge()}><Dialog titel="Aus dem Gebäudemodell übernehmen" breite={760} onAbbrechen={() => setOffen(null)} knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>{schreiben() ? 'Abbrechen' : 'Schließen'}</button><Show when={schreiben()}><button type="button" class="knopf haupt" onClick={uebernehmen}>Übernehmen</button></Show></>}>
      <p class="still-text">Was du selbst gesetzt hast, bleibt.</p><Tabelle zeilen={kommt()} /></Dialog></Show>
  </>;
}

// ---------- Der Reiter „Gebäudemodell“ ----------
export function PlanAusModell(p: { projekt: string; version: string }): JSX.Element {
  const zp = createMemo(() => zeitplanVon(p.version), undefined, { equals: false }), schreiben = () => darf('vorgang', 'schreiben') && darf('zeitplan', 'schreiben');
  const vorgaenge = createMemo(() => lebendeMit('vorgang', 'version', p.version)), eigene = createMemo(() => vorgaenge().filter((v) => istAusModell(v.werte.kennung))), frueher = createMemo(() => vorgaenge().filter(vomFrueheren));
  const folge = createMemo(() => folgeVon(p.projekt, p.version)), dazu = () => dazuLesen(zp()?.werte.dazu);
  const tauschen = (weg: Zeile[]): Vorlage[] => { const ids = new Set(weg.map((v) => v.id)); return [...lebendeMit('verknuepfung', 'version', p.version).filter((l) => ids.has(String(l.werte.von)) || ids.has(String(l.werte.nach))).map((l): Vorlage => ({ objekt: 'verknuepfung', art: 'loeschen', objektId: l.id })), ...weg.map((v): Vorlage => ({ objekt: 'vorgang', art: 'loeschen', objektId: v.id }))]; };
  const erzeugen = () => { const f = folge(); if (!f) return; const n = f.soll.vorgaenge.length; ausfuehrenMehrere(einVorgang([...tauschen(frueher()), ...befehle(f, p.projekt)], neueKennung), 'Terminplan aus dem Gebäudemodell erzeugen'); hinweis(`${zahlWort(n, 'Leistung', 'Leistungen')} aus dem Gebäudemodell.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  // ein- und ausschalten wirkt gleich im Plan, solange er aus dem Modell kommt – vorher ist es nur gemerkt
  const schalten = (id: string, an: boolean) => { const z = zp(); if (!z) return; const d = dazu(), ab = id === REGEL_DACH || DAZU_AB_WERK.includes(id), text = JSON.stringify({ an: ab ? d.an : an ? [...d.an, id] : d.an.filter((x) => x !== id), aus: ab ? (an ? d.aus.filter((x) => x !== id) : [...d.aus, id]) : d.aus });
    const f = eigene().length ? folgeVon(p.projekt, p.version, text) : null; ausfuehrenMehrere(einVorgang([{ objekt: 'zeitplan', art: 'aendern', objektId: z.id, werte: { dazu: text } }, ...(f ? befehle(f, p.projekt, true) : [])], neueKennung), id === REGEL_DACH ? `Ausbau erst unter dem gedeckten Dach: ${an ? 'an' : 'aus'}` : `${katalog().get(id)?.name ?? 'Leistung'} ${an ? 'dazunehmen' : 'weglassen'}`); };
  const an = (id: string) => dazu().an.includes(id) || (DAZU_AB_WERK.includes(id) && !dazu().aus.includes(id));
  // was das Modell schon bringt, steht nicht noch einmal zur Wahl
  const imModell = createMemo(() => new Set((folge()?.soll.vorgaenge ?? []).filter((x) => !x.dazu).map((x) => x.kennung.slice(AUS_MODELL.length).split('@')[0]!)));
  const waehlbar = createMemo(() => [...katalog().values()].filter((l) => !imModell().has(arbeitZuKatalog.get(l.id) ?? l.id)));
  // von dem, was ab Werk dabei ist: was hier im Plan steht oder abgeschaltet ist (ohne Keller trocknen keine Kellerwände)
  const abWerk = createMemo(() => { const da = new Set((folge()?.soll.vorgaenge ?? []).map((x) => x.dazu)); return DAZU_AB_WERK.filter((id) => da.has(id) || dazu().aus.includes(id)).flatMap((id) => waehlbar().find((l) => l.id === id) ?? []); });
  const [suche, setSuche] = createSignal(''), passt = (l: KatalogLeistung) => { const t = `${l.name} ${l.gewerk} ${l.phase}`.toLowerCase(); return suche().toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
  const phasen = createMemo(() => { const m = new Map<string, KatalogLeistung[]>(); for (const l of waehlbar().filter((x) => !DAZU_AB_WERK.includes(x.id) && passt(x))) (m.get(l.phase) ?? m.set(l.phase, []).get(l.phase)!).push(l); return [...m]; });
  const zeile = (l: KatalogLeistung) => <Haken titel={`${l.name}${l.meilenstein ? '' : ` · ${tage(l.dauer)}`}`} wert={an(l.id)} gesperrt={!schreiben()} onWert={(x) => schalten(l.id, x)} />;
  const stunden = createMemo(() => (folge()?.soll.vorgaenge ?? []).reduce((s, x) => s + (x.stunden ?? 0), 0));
  return <div class="pam">
    <Show when={katalog().size} fallback={<p class="still-text">Dafür fehlt der Katalog „Leistungen für den Bauzeitenplan“: Aus ihm kommen Reihenfolge und Trocknungszeiten. {istAdmin() ? 'Bitte unter Verwaltung → Updates einspielen.' : 'Bitte die Verwaltung bitten, ihn unter Updates einzuspielen.'}</p>}>
      <Show when={lvVersion(p.projekt)} fallback={<><p>Für das Projekt gibt es noch kein Gebäudemodell. Beschreibe dort das Haus und was gebaut wird – daraus entsteht der Terminplan.</p><button type="button" class="knopf haupt" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Zum Gebäudemodell</button></>}>
        <Show when={folge()} fallback={<p class="still-text">Die Zeitansätze werden geholt …</p>}>{(f) => <>
          <Show when={f().soll.vorgaenge.length} fallback={<><p>Im Gebäudemodell steht noch nichts, was gebaut wird und einen Zeitansatz hat.</p><button type="button" class="knopf haupt" onClick={() => appOeffnen('gebaeudemodell', 'wissen')}>Zum Gebäudemodell</button></>}>
            <p>Das Gebäudemodell hat Arbeit für <b>{zahlText(Math.round(stunden()))} Stunden</b> – dieselben Leistungen wie in Kosten und Ausschreibung. Daraus {eigene().length ? 'sind' : 'werden'} <b>{zahlWort(eigene().length || f().soll.vorgaenge.length, 'Leistung', 'Leistungen')}</b> im Plan{eigene().length ? '' : `, etwa ${zahlWort(f().soll.tage, 'Arbeitstag', 'Arbeitstage')}`}.</p>
            <Show when={zp()}>{(z) => <FeldEingabe feld={{ ...modell('zeitplan').felder.find((x) => x.name === 'anfang')!, titel: 'Baubeginn' }} wert={z().werte.anfang ?? null} objekt="zeitplan" gesperrt={!schreiben()} onWert={(w) => ausfuehren({ objekt: 'zeitplan', art: 'aendern', objektId: z().id, werte: { anfang: w } }, 'Baubeginn ändern')} />}</Show>
            <Show when={eigene().length} fallback={<>
              <Show when={frueher().length}><p class="lvf-karte offen">Ersetzt {zahlWort(frueher().length, 'Leistung', 'Leistungen')} des früheren Planungsassistenten in dieser Version. Eigene Leistungen bleiben. Rückgängig holt alles zurück.</p></Show>
              <button type="button" class="knopf haupt" disabled={!schreiben()} onClick={erzeugen}>Terminplan erzeugen</button></>}>
              <div class="pam-zeile"><span>Folgt dem Gebäudemodell</span><Auswahlliste titel="Folgt dem Gebäudemodell" optionen={FOLGT_MODELL} wert={String(wirksameWerte(modell('zeitplan'), zp()?.werte).folgt_modell || 'selbst')} gesperrt={!schreiben()} onWert={(w) => ausfuehren({ objekt: 'zeitplan', art: 'aendern', objektId: zp()!.id, werte: { folgt_modell: w } }, 'Folgen umstellen')} /></div>
              <p class="still-text klein-text">Was du selbst setzt – Dauer, Leute, Beginn, Reihenfolge –, bleibt.</p></Show>
          </Show>
          <Show when={f().soll.ohneZeit.length}><details class="pam-ohne"><summary>{zahlWort(f().soll.ohneZeit.length, 'Bauteil oder Leistung', 'Bauteile und Leistungen')} ohne Zeitansatz – nicht im Plan</summary>
            <p class="still-text klein-text">Ein Balken entsteht aus den Stunden der Positionen. Diese haben keinen Aufbau, oder ihr Aufbau nennt keine Positionen – so ist es bei Bauteilen aus einem Plan, bis im Gebäudemodell unter „Aufbauten“ einer aus dem Baukasten gewählt ist.</p>
            <ul><For each={jeName(f().soll.ohneZeit.map((x) => String(x.werte.name ?? '')))}>{([name, n]) => <li>{n > 1 ? `${n} × ` : ''}{name}</li>}</For></ul></details></Show>
          <Show when={f().soll.vorgaenge.length}>
          <h4>Aus dem Leistungskatalog dazu</h4>
          <p class="still-text klein-text">Was nicht im Gebäudemodell steht. Planung und Bauantrag kommen erst, wenn du sie einschaltest.</p>
          <For each={abWerk()}>{zeile}</For>
          <Haken titel="Ausbau erst unter dem gedeckten Dach" wert={!dazu().aus.includes(REGEL_DACH)} gesperrt={!schreiben()} onWert={(x) => schalten(REGEL_DACH, x)} />
          <p class="still-text klein-text">Rohinstallationen und Innenputz warten auf die Dachdeckung. Eigene Regel, ohne Quelle – abschalten, wenn im Haus schon vorher gearbeitet wird.</p>
          <input type="search" class="bk-suche pam-suche" value={suche()} onInput={(e) => setSuche(e.currentTarget.value)} placeholder="Weitere Leistung suchen" aria-label="Weitere Leistung suchen" />
          <For each={phasen().map((x) => x[0])}>{(k) => { const L = () => phasen().find((x) => x[0] === k)?.[1] ?? [], n = () => L().filter((l) => an(l.id)).length; return <details open={!!suche()}><summary>{k} <span class="still-text">{n() ? `${n()} / ` : ''}{L().length}</span></summary><For each={L()}>{zeile}</For></details>; }}</For>
          </Show>
        </>}</Show>
      </Show>
    </Show>
  </div>;
}

// ---------- An der Leistung: woher die Dauer kommt, wonach sie kommt ----------
export function VorgangAusModell(p: { vorgang: Zeile }): JSX.Element {
  const w = () => p.vorgang.werte, quellen = createMemo((): Stundenquelle[] => { try { return JSON.parse(String(w().aus_modell || '[]')) as Stundenquelle[]; } catch { return []; } });
  const schreiben = () => darf('vorgang', 'schreiben'), leute = () => Number(w().leute ?? LEUTE) || LEUTE, h = () => Number(w().stunden ?? 0), g = () => alsGefuehrt(p.vorgang, (f) => p.vorgang.herkunft?.[f]);
  const vor = createMemo(() => lebendeMit('verknuepfung', 'nach', p.vorgang.id).filter((l) => l.werte.grund).map((l) => ({ id: String(l.werte.von), name: String(sicht.vorgang?.[String(l.werte.von)]?.werte.name ?? ''), grund: String(l.werte.grund) })).filter((x) => x.name));
  const m = () => planVorher(w()), setzen = (v: Vorlage, titel: string) => ausfuehren(v, `${titel}: ${String(w().name ?? '')}`), baustein = (id: string) => sicht.bauteil?.[id] ?? sicht.leistung?.[id];
  const hin = (id: string) => { const b = baustein(id); if (b) springeZu(sicht.bauteil?.[id] ? 'bauteil' : 'leistung', id, { projekt: String(w().projekt ?? ''), modul: 'gebaeudemodell', ansicht: sicht.bauteil?.[id] ? 'bauteile' : 'massnahmen' }); };
  /** das Bauteil mit der schwächsten Belegstufe – die Stunden sind nicht besser belegt als ihre Mengen */
  const schwach = createMemo(() => { const l = quellen().map((x) => { const b = baustein(x.id); return { ...x, stufe: b && !b.geloescht ? mengenstufe(b) : null }; }), s = schwaechsteStufe(l.map((x) => x.stufe)); return s ? { ...l.find((x) => x.stufe === s)!, stufe: s } : null; });
  return <Show when={istAusModell(w().kennung)}>
    <Show when={m()?.weg} fallback={<Show when={m()}>{(x) => <div class="lvf-karte offen"><b>{x().neu ? 'Neu aus dem Gebäudemodell' : 'Das Gebäudemodell hat sich geändert'}</b>
      <Show when={x().name !== undefined}><span class="lvf-paar"><span class="still-text">Name</span><span>„{x().name}“ → „{String(w().name ?? '')}“</span></span></Show><Show when={x().dauer !== undefined}><span class="lvf-paar"><span class="still-text">Dauer</span><span>{tage(x().dauer!)} → <b>{tage(Number(w().dauer ?? 0))}</b></span></span></Show>
      <Show when={schreiben()}><button type="button" class="knopf klein" onClick={() => setzen({ objekt: 'vorgang', art: 'aendern', objektId: p.vorgang.id, werte: { modell_vorher: null } }, 'Gesehen')}>Gesehen</button></Show></div>}</Show>}>
      <div class="lvf-karte offen"><b>Steht nicht mehr im Gebäudemodell</b><span class="still-text">Du hattest hier etwas eingetragen, deshalb steht die Leistung noch da.</span><Show when={schreiben()}><span class="kn-reihe">
        <button type="button" class="knopf klein" onClick={() => setzen({ objekt: 'vorgang', art: 'aendern', objektId: p.vorgang.id, werte: { kennung: '', modell_vorher: null, aus_modell: null } }, 'Als eigene Leistung behalten')}>Als eigene Leistung behalten</button><button type="button" class="knopf klein" onClick={() => setzen({ objekt: 'vorgang', art: 'loeschen', objektId: p.vorgang.id }, 'Löschen')}>Löschen</button></span></Show></div></Show>
    <Show when={quellen().length} fallback={<Show when={!m()?.weg}><div class="lvf-karte"><b>Aus dem Leistungskatalog dazu</b><span class="still-text">Steht nicht im Gebäudemodell. Weglassen kannst du sie im Reiter „{PLAN_REITER}“ oder indem du sie löschst.</span></div></Show>}>
      <div class="lvf-karte"><b>Woher die Dauer kommt</b>
        <table class="pam-q"><tbody><For each={quellen()}>{(x) => <tr><td><button type="button" class="link-knopf" title="Im Gebäudemodell ansehen" onClick={() => hin(x.id)}>{x.name}</button></td><td class="rechts">{zahlText(x.menge)} {x.einheit}<Show when={baustein(x.id)}>{(b) => <Belegstufe zeile={b()} feld="menge" onKlick={() => mengeZeigen(x.id)} />}</Show></td><td class="rechts">{zahlText(x.stunden)} h</td></tr>}</For>
          <tr class="summe"><td>Stunden der Positionen</td><td /><td class="rechts">{zahlText(h())} h<Show when={schwach()}>{(x) => <Stufe stufe={x().stufe} woher={`schwächste Menge: ${x().name} – der Zeitansatz kommt aus der Positionsdatenbank`} onKlick={() => mengeZeigen(x().id)} />}</Show></td></tr></tbody></table>
        <span class="pam-zeile"><label>÷ <input type="number" min={1} max={50} value={leute()} disabled={!schreiben()} aria-label="Leute" onChange={(e) => { const n = Math.max(1, Math.min(50, Math.round(Number(e.currentTarget.value)) || LEUTE)); e.currentTarget.value = String(n); if (n !== leute()) setzen(leuteSetzen(g(), n), 'Leute'); }} /> Leute</label><span>× {STUNDEN_JE_TAG} h = <b>{tage(Math.max(1, Math.ceil(h() / (leute() * STUNDEN_JE_TAG) - 1e-6)))}</b></span></span>
        <Show when={!g().gefuehrt('dauer')}><span class="still-text">Du hast die Dauer selbst gesetzt: {tage(Number(w().dauer ?? 0))}. <Show when={schreiben()}><button type="button" class="knopf klein still" onClick={() => setzen({ ...leuteSetzen({ ...g(), gefuehrt: () => true }, leute()) }, 'Dauer rechnen')}>Wieder rechnen</button></Show></span></Show></div></Show>
    <Show when={vor().length}><div class="lvf-karte"><b>Kommt nach</b><For each={vor()}>{(x) => <span><b class="pam-nach">{x.name}</b> <span class="still-text">{x.grund}</span></span>}</For></div></Show>
  </Show>;
}
