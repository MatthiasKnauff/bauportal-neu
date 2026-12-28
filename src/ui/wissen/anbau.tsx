// Assistent – der Anbau an ein Haus im Bestand (Prüfstein von Matthias, 24.12.2026: „Kernsanierung eines Einfamilienhauses mit Anbau“): Räume, Geschosse und
// Dach genügen. Er ist ein Gebäudeteil des Hauses; was an ihm noch nicht entschieden ist, kommt wie beim Neubau als Entscheidung mit ihren Folgen. Rechnung:
// module/gebaeudewissen/anbau.ts und neubau.ts; Bauteile und Leistungen schreibt der Generator am Server.
import { Haken } from '../baukasten/haken';
import { For, Index, Show, createEffect, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../../kern/befehl';
import type { Wert } from '../../kern/modell';
import { euro0, zahlBis } from '../../kern/werttext';
import { ABGESCHALTET, ABSCHALTBAR, STATIK, STATIK_LV, anbauLesen, istAnbauElement, istAufstockung, istErzeugt, type Anbau } from '../../module/gebaeudewissen/anbau';
import { HAUSMASS } from '../../module/gebaeudewissen/hausmass';
import { folge } from '../../module/gebaeudewissen/gebaeudeteile';
import { unterDach } from '../../module/gebaeudewissen/haus';
import { FEHLT_AM_ANBAU, FEHLT_AN_AUFSTOCKUNG, neuEigenschaft, programmFlaeche, programmLesen, schichtenEigenschaft, type Programmzeile } from '../../module/gebaeudewissen/neubau';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { Dialog } from '../baukasten/dialog';
import { Wahl } from '../fensterbau';
import { eingabeFuerZustand } from '../gebaeudeeingabe';
import { ausfuehren, ausfuehrenMehrere, lebendeMit, rueckgaengig, sicht } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { gerundet } from './fragen';
import { Teiltafel } from './neubau';
import { Teilzeichen, istNeu, teilAngelegt, teilZeigen, zuTeil } from './teile';
import { Huelltafel } from './huelle';
import type { WissenRechnung } from './rechnung';
import { naechsterName, positiveZahl } from '../../kern/modell';

const lies = (t: string): number => positiveZahl(t) ?? 0;
const kosten = (e: Durchstich | null, id: string) => (e?.bauteile ?? []).filter((b) => istAnbauElement(b.element) && anbauLesen(b.element).teil === id).reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0);

/** Schritt 3: was dazukommt – Anbauten und eine Aufstockung. */
export function Anbauten({ w }: { w: WissenRechnung }) {
  const [offen, setOffen] = createSignal<Zeile | 'neu' | 'auf' | 'ausplan' | null>(null), schreiben = () => darf('gebaeudeteil', 'schreiben');
  const entfernen = (id: string, name: string) => { ausfuehren({ objekt: 'gebaeudeteil', art: 'loeschen', objektId: id }, `„${name}“ entfernen`); hinweis(`„${name}“ ist entfernt.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); };
  const dach = (t: Anbau) => (t.werte.dach_oben === 'ausgebaut' ? 'geneigtes Dach, ausgebaut' : t.werte.dach_oben === 'kalt' ? 'geneigtes Dach' : 'Flachdach'), raeume = (t: Anbau) => programmLesen(t.werte.programm).map((z) => `${z.was} ${zahlBis(z.anzahl * z.flaeche, 1)} m²`).join(' · ');
  const text = (t: Anbau) => { if (!istAufstockung(t.werte)) return `${raeume(t)}, ${dach(t)}`; const n = Number(t.werte.geschosszahl), f = w.aussagen()?.aufgestockt?.geschosse[0]?.flaeche;
    return [`${n} ${n === 1 ? 'Geschoss' : 'Geschosse'}${f ? ` mit ${n === 1 ? '' : 'je '}${zahlBis(f, 1)} m²` : ''}`, dach(t), raeume(t)].filter(Boolean).join(', '); };
  // Zeigt ein Plan des geplanten Hauses mehr Geschosse, als es heute hat, wird die Aufstockung vorgeschlagen – gespeichert erst, wenn jemand sie bestätigt
  // kommt ein Teil dazu, während das Fenster dafür offen war: ihn zeigen (Entscheidung T3 vom 26.12.2026)
  let bekannt = new Set(w.anbauten().map((t) => t.id));
  let erwartet = false;   // nur was aus dem Fenster hier kommt – nicht, was beim Laden oder von einem anderen Gerät dazukommt
  createEffect(() => { const z = offen(); if (z === 'neu' || z === 'auf' || z === 'ausplan') erwartet = true; });
  createEffect(() => { const jetzt = w.anbauten().map((t) => t.id), dazu = jetzt.find((id) => !bekannt.has(id)); bekannt = new Set(jetzt); if (dazu && erwartet) { erwartet = false; teilAngelegt(dazu); } });
  const vonHand = () => lebendeMit('gebaeudeteil', 'gebaeude', w.gebaeude()?.id).filter((t) => !istErzeugt(t.werte)).sort(folge), ergaenzbar = (t: Zeile) => ['', 'anbau'].includes(String(t.werte.lage ?? '')) || (t.werte.lage === 'aufstockung' && !w.aufstockung());
  const mehr = () => { const z = w.gemessen('geschosszahl', 'ziel'), heute = w.gemessen('geschosszahl')?.wert ?? Number(w.gebaeude()?.werte.geschosszahl); return !w.aufstockung() && z?.woher === 'aus dem Plan' && heute > 0 && z.wert > heute ? z.wert - heute : 0; };
  return <section class="gw-kasten" aria-label="Anbau"><h4>Kommt etwas dazu? <span class="still-text klein-text">ein Anbau an dieses Haus oder Geschosse darauf</span></h4>
    <Show when={mehr()}>{(n) => <p class="gw-warn klein-text">Der Plan des geplanten Hauses zeigt {n()} {n() === 1 ? 'Geschoss' : 'Geschosse'} mehr als heute. <Show when={schreiben()}><button type="button" class="knopf klein still" onClick={() => setOffen('ausplan')}>Als Aufstockung übernehmen …</button></Show></p>}</Show>
    <For each={w.anbauten()}>{(t) => <div class="teil-kasten" classList={{ neu: istNeu(t.id) }} data-teil={t.id}><p class="gw-zeile"><Teilzeichen w={w} id={t.id} /><b>{t.name}</b>: {text(t)} – rund {euro0(gerundet(kosten(w.d(), t.id)))}<Show when={istNeu(t.id)}> <span class="teil-neu">neu angelegt</span></Show>
      {' '}<button type="button" class="verweis-knopf klein-text" onClick={() => zuTeil(t.id)}>Maße und Bauteile ansehen</button>
      <Show when={schreiben()}> · <button type="button" class="verweis-knopf klein-text" onClick={() => setOffen(sicht.gebaeudeteil![t.id]!)}>ändern</button> · <button type="button" class="verweis-knopf klein-text" onClick={() => entfernen(t.id, t.name)}>entfernen</button></Show></p></div>}</For>
    {/* von Hand eingetragen (Karte des Gebäudes, „Weitere Gebäudeteile“): Der Assistent rechnet einen Teil erst, wenn seine Größe dasteht – das steht dabei, statt dass er hier fehlt */}
    <For each={vonHand()}>{(t) => <div class="teil-kasten" data-teil={t.id}><p class="gw-zeile"><Teilzeichen w={w} id={t.id} /><b>{String(t.werte.name || 'Gebäudeteil')}</b>: von Hand eingetragen – {ergaenzbar(t) ? `${t.werte.lage === 'aufstockung' ? 'Geschosse und Dach' : 'Räume'} fehlen noch, deshalb rechnet er hier nicht mit.` : 'in dieser Rechnung nicht enthalten.'}
      <Show when={schreiben() && ergaenzbar(t)}>{' '}<button type="button" class="verweis-knopf klein-text" onClick={() => setOffen(t)}>ergänzen …</button></Show></p></div>}</For>
    <Show when={schreiben()} fallback={<Show when={!w.anbauten().length && !vonHand().length}><p class="still-text">Nichts geplant.</p></Show>}><div class="reihe"><button type="button" class="knopf klein" onClick={() => setOffen('neu')}>＋ Anbau …</button>
      <Show when={!w.aufstockung()}><button type="button" class="knopf klein" onClick={() => setOffen('auf')}>＋ Aufstockung …</button></Show></div></Show>
    <Show when={offen()} keyed>{(z) => z === 'auf' || z === 'ausplan' || (typeof z === 'object' && z.werte.lage === 'aufstockung') ? <AufstockungFenster w={w} da={typeof z === 'string' ? null : z} {...(z === 'ausplan' ? { plan: mehr() } : {})} onZu={() => setOffen(null)} /> : <AnbauFenster w={w} da={z === 'neu' ? null : z as Zeile} onZu={() => setOffen(null)} />}</Show></section>;
}

/** Räume mit ihrer Fläche: die Liste im Fenster eines Anbaus und einer Aufstockung. `leer`: Es darf auch keiner dastehen. */
type Raumzeile = { was: string; flaeche: string };
const alsProgramm = (l: Raumzeile[]): Programmzeile[] => l.map((z) => ({ was: z.was.trim() || 'Raum', zimmer: 0, anzahl: 1, flaeche: lies(z.flaeche) })).filter((z) => z.flaeche > 0);
const alsZeilen = (l: Programmzeile[]): Raumzeile[] => l.map((z) => ({ was: z.was, flaeche: zahlBis(z.anzahl * z.flaeche, 1) }));
function Raumliste(p: { zeilen: Raumzeile[]; setze: (f: (l: Raumzeile[]) => Raumzeile[]) => void; leer?: boolean }) {
  const setze = (i: number, x: Partial<Raumzeile>) => p.setze((l) => l.map((z, j) => (j === i ? { ...z, ...x } : z)));
  return <><Show when={p.zeilen.length}><table class="tabelle nr-tabelle as-programm"><thead><tr><th scope="col"><span>Raum</span></th><th scope="col" class="zahl"><span>m²</span></th><th scope="col"><span class="nur-vorlesen">Zeile entfernen</span></th></tr></thead>
      <tbody><Index each={p.zeilen}>{(z, i) => <tr><td><input type="text" aria-label={`Raum, Zeile ${i + 1}`} value={z().was} onChange={(e) => setze(i, { was: e.currentTarget.value })} /></td><td class="zahl"><input type="text" inputmode="decimal" aria-label={`m², Zeile ${i + 1}`} value={z().flaeche} onChange={(e) => setze(i, { flaeche: e.currentTarget.value })} /></td>
        <td><Show when={p.leer || p.zeilen.length > 1}><button type="button" class="knopf klein" aria-label={`Zeile ${i + 1} entfernen`} onClick={() => p.setze((l) => l.filter((_, j) => j !== i))}>–</button></Show></td></tr>}</Index></tbody>
      <tfoot><tr><td>Zusammen</td><td class="zahl"><b>{zahlBis(programmFlaeche(alsProgramm(p.zeilen)), 1)}</b></td><td /></tr></tfoot></table></Show>
    <button type="button" class="knopf klein" onClick={() => p.setze((l) => [...l, { was: '', flaeche: '' }])}>+ Raum</button></>;
}

/** Geschosse auf das Haus (Entscheidungen von Matthias, 26.12.2026): Die Fläche steht schon da, mit ihrer Herkunft; das alte Dach wird abgebrochen; was von selbst mitzählt,
 *  lässt sich abschalten; für die Statik ein eigener Betrag. `plan`: So viele Geschosse mehr zeigt ein Plan des geplanten Hauses. */
const DAECHER_AUF: [string, string][] = [['nichts', 'Flachdach'], ['kalt', 'geneigt, Dachraum kalt'], ['ausgebaut', 'geneigt, ausgebaut']];
const SCHALTER: Record<(typeof ABSCHALTBAR)[number], [string, string]> = { treppe: ['Treppe', 'ein Lauf je neuem Geschoss'], durchbruch: ['Öffnung in der vorhandenen Decke', 'für die Treppe'], notdach: ['Notdach während der Bauzeit', 'über der ganzen Grundfläche'] };
// ins ausgebaute Dachgeschoss führt heute schon eine Treppe
const TREPPE_DA = { treppe: 'ab dem zweiten neuen Geschoss – ins erste führt die heutige', durchbruch: 'nicht nötig – die Öffnung ins Dachgeschoss ist schon da' };
function AufstockungFenster({ w, da, plan, onZu }: { w: WissenRechnung; da: Zeile | null; plan?: number; onZu: () => void }) {
  const g = w.gebaeude()!, vor = programmLesen(da?.werte.programm), zeilenDa = da ? lebendeMit('angabe', 'traeger', da.id).filter((z) => z.werte.zustand === 'ziel') : [], gesagt = (eig: string) => zeilenDa.find((z) => z.werte.eigenschaft === eig);
  const haus = w.aussagen(), unter = unterDach(haus), quelle = unter?.beleg ? w.belege().get(unter.beleg) : undefined, eigene = Number(gesagt(HAUSMASS.grund)?.werte.zahl) || 0;
  /** Woher die Grundfläche des Hauses kommt – steht immer unter der Zahl. */
  const woher = () => { if (!unter) return ''; const an = Number(g.werte.grundflaeche); if (an > 0 && Math.abs(an - unter.flaeche) < 0.1 && (!quelle || quelle.stufe >= 'C')) return 'deine Angabe in Schritt 1'; return quelle ? `${quelle.stufe >= 'C' ? 'geschätzt: ' : 'aus '}„${quelle.quelle}“, Stufe ${quelle.stufe}` : 'geschätzt aus den Angaben zum Haus, Stufe D'; };
  const vorschlag = String(w.eigene('dach_oben', 'ziel')?.werte.wort ?? '');
  const [name, setName] = createSignal(String(da?.werte.name ?? '') || 'Aufstockung'), [geschosse, setGeschosse] = createSignal(String(Number(da?.werte.geschosszahl) || plan || 1)), [flaeche, setFlaeche] = createSignal(zahlBis(eigene || unter?.flaeche || 0, 1));
  const [dach, setDach] = createSignal(String(da?.werte.dach_oben ?? '') || (plan && DAECHER_AUF.some(([x]) => x === vorschlag) ? vorschlag : 'nichts')), [zeilen, setZeilen] = createSignal<Raumzeile[]>(alsZeilen(vor)), [betrag, setBetrag] = createSignal(gesagt(STATIK) ? zahlBis(Number(gesagt(STATIK)!.werte.zahl), 1) : '');
  const [imLv, setImLv] = createSignal(gesagt(STATIK_LV)?.werte.wort === 'ja');
  const [ohne, setOhne] = createSignal<string[]>(ABSCHALTBAR.filter((x) => gesagt(neuEigenschaft(x))?.werte.wort === ABGESCHALTET)), eigen = () => Math.abs(lies(flaeche()) - (unter?.flaeche ?? 0)) >= 0.05;
  // was mit dem alten Dach geht – gesagt, bevor es gespeichert wird
  const bewohnt = () => w.dachOben() === 'ausgebaut' || !!haus?.geschosse.some((x) => x.name === 'Dachgeschoss' && !x.neu), raeumeOben = () => { const oben = new Set(w.geschosse().filter((x) => /dach/i.test(String(x.werte.name ?? '')) && x.werte.zustand).map((x) => x.id)); return w.raeume().filter((r) => oben.has(String(r.werte.geschoss))).map((r) => String(r.werte.name ?? '') || 'Raum'); };
  const anfang = JSON.stringify([name(), geschosse(), flaeche(), dach(), zeilen(), betrag(), ohne(), imLv()]);
  const ok = () => {
    if (!lies(geschosse()) || !lies(flaeche())) { hinweis('Bitte die Zahl der Geschosse und ihre Fläche nennen.', { art: 'fehler' }); return; }
    const programm = alsProgramm(zeilen()), id = da?.id ?? neueKennung(), kopf = { projekt: g.werte.projekt ?? null, version: w.version() };
    const werte: Record<string, Wert> = { name: name().trim() || 'Aufstockung', geschosszahl: Math.round(lies(geschosse())), dach_oben: dach(), dachform: dach() === 'nichts' ? 'flach' : 'sattel', keller: 'ohne', programm: programm.length ? JSON.stringify(programm) : '', wohnflaeche: programm.length ? programmFlaeche(programm) : null };
    const b = w.belegFuer({ stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung' }), s = w.belegFuer({ stufe: 'D', methode: 'annahme', quelle: 'Eigener Betrag, geschätzt' });
    const angabe = (eig: string, wert: string | number | null, beleg: string, einheit = ''): Vorlage[] => { const alt = gesagt(eig), inhalt = typeof wert === 'number' ? { zahl: wert, wort: '', einheit } : { wort: wert, zahl: null, einheit: '' };
      if (wert == null) return alt ? [{ objekt: 'angabe', art: 'loeschen', objektId: alt.id }] : []; if (alt && (typeof wert === 'number' ? Number(alt.werte.zahl) === wert : alt.werte.wort === wert)) return [];
      return [alt ? { objekt: 'angabe', art: 'aendern', objektId: alt.id, werte: { ...inhalt, beleg } } : { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { ...kopf, traeger: id, traeger_art: 'gebaeudeteil', eigenschaft: eig, zustand: 'ziel', beleg, ...inhalt } }]; };
    const angaben = [...angabe(HAUSMASS.grund, eigen() ? lies(flaeche()) : null, b.id, 'm²'), ...ABSCHALTBAR.flatMap((x) => { const alt = gesagt(neuEigenschaft(x))?.werte.wort; return ohne().includes(x) ? angabe(neuEigenschaft(x), ABGESCHALTET, b.id) : alt === ABGESCHALTET ? angabe(neuEigenschaft(x), null, b.id) : []; }), ...angabe(STATIK, lies(betrag()) || null, s.id, '€'), ...angabe(STATIK_LV, lies(betrag()) && imLv() ? 'ja' : null, b.id)];
    const belege = [...b.befehle, ...(lies(betrag()) ? s.befehle : [])];
    if (da) { const neu = Object.fromEntries(Object.entries(werte).filter(([k, x]) => (da.werte[k] ?? (typeof x === 'string' ? '' : null)) !== x)), alle: Vorlage[] = [...(Object.keys(neu).length ? [{ objekt: 'gebaeudeteil', art: 'aendern' as const, objektId: da.id, werte: neu }] : []), ...angaben]; if (alle.length) ausfuehrenMehrere([...belege, ...alle], 'Aufstockung ändern'); }
    else eingabeFuerZustand('ziel', () => ausfuehrenMehrere([...belege, { objekt: 'gebaeudeteil', art: 'anlegen', objektId: id, werte: { ...kopf, gebaeude: g.id, lage: 'aufstockung', ...werte } }, ...angaben], 'Aufstockung anlegen'), b.id);
    onZu();
  };
  return <Dialog titel={da ? 'Aufstockung ändern' : 'Aufstockung auf dieses Haus'} breit onAbbrechen={onZu} geaendert={() => anfang !== JSON.stringify([name(), geschosse(), flaeche(), dach(), zeilen(), betrag(), ohne(), imLv()])}
    knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <div class="as-felder"><label class="feld as-feld"><span>Bezeichnung</span><input type="text" style={{ width: '190px' }} value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label class="feld as-feld"><span>Geschosse dazu</span><input type="text" inputmode="numeric" style={{ width: '90px' }} value={geschosse()} onInput={(e) => setGeschosse(e.currentTarget.value)} /><small>ohne ausgebautes Dach</small></label>
      <label class="feld as-feld"><span>Fläche je Geschoss in m²</span><input type="text" inputmode="decimal" style={{ width: '110px' }} value={flaeche()} onInput={(e) => setFlaeche(e.currentTarget.value)} />
        <small>{eigen() ? <>deine Angabe – das Haus hat {zahlBis(unter?.flaeche ?? 0, 1)} m² ({woher()}){' '}<button type="button" class="verweis-knopf klein-text" onClick={() => setFlaeche(zahlBis(unter?.flaeche ?? 0, 1))}>wieder die des Hauses</button></> : <>Grundfläche des Hauses, {woher()}</>}</small></label></div>
    <Wahl titel="Dach danach" werte={DAECHER_AUF} wert={dach()} onWert={setDach} />
    <p class="gw-warn klein-text">Das alte Dach wird abgebrochen, mit Deckung und Dachstuhl.<Show when={bewohnt()}>{' '}<b>{w.dachOben() ? 'Das Dachgeschoss ist heute ausgebaut und geht mit' : 'Das Dachgeschoss ist heute vermutlich ausgebaut (angenommen) und geht dann mit'}</b>{raeumeOben().length ? `: ${raeumeOben().join(', ')}` : ', mit allen Räumen darin'}.</Show></p>
    <h4 class="as-zwischen">Zählt von selbst mit <span class="still-text klein-text">angenommen – Haken weg, wenn es das hier nicht braucht</span></h4>
    <For each={ABSCHALTBAR}>{(x) => <Haken text titel={<span>{SCHALTER[x][0]} <span class="still-text klein-text">{bewohnt() && x !== 'notdach' ? TREPPE_DA[x] : SCHALTER[x][1]}</span></span>} wert={!ohne().includes(x)} onWert={(an) => setOhne((l) => (an ? l.filter((y) => y !== x) : [...l, x]))} />}</For>
    <div class="as-felder"><label class="feld as-feld"><span>Verstärkung laut Statik, eigener Betrag in € netto</span><input type="text" inputmode="decimal" style={{ width: '140px' }} value={betrag()} onInput={(e) => setBetrag(e.currentTarget.value)} /><small>{lies(betrag()) ? 'zählt mit, als geschätzt gekennzeichnet' : 'leer: nicht enthalten – das steht am Ergebnis'}</small></label></div>
    <Show when={lies(betrag())}><Haken text titel={<span>auch als Position ins LV <span class="still-text klein-text">mit deinem Betrag als Schätzpreis</span></span>} wert={imLv()} onWert={setImLv} /></Show>
    <h4 class="as-zwischen">Räume (freiwillig) <span class="still-text klein-text">„Bad“ und „Küche“ bekommen ihre Anschlüsse; was du nicht nennst, zählt als Wohnraum</span></h4>
    <Raumliste zeilen={zeilen()} setze={setZeilen} leer />
    <p class="still-text klein-text">Bauweise, Fenster und Fußboden entscheidest du in Schritt 4 – bis dahin rechnet das Bauportal mit allen üblichen Wegen. Wärmeerzeuger, Hausanschluss und Zählerschrank hat das Haus schon.</p>
  </Dialog>;
}

const DAECHER: [string, string][] = [['nichts', 'Flachdach'], ['kalt', 'geneigtes Dach, unbeheizter Dachraum']];
function AnbauFenster({ w, da, onZu }: { w: WissenRechnung; da: Zeile | null; onZu: () => void }) {
  const g = w.gebaeude()!, vor = programmLesen(da?.werte.programm);
  const [name, setName] = createSignal(String(da?.werte.name ?? '') || (w.anbauten().length ? naechsterName('Anbau', w.anbauten().map((x) => x.werte.name)) : 'Anbau')), [geschosse, setGeschosse] = createSignal(String(Number(da?.werte.geschosszahl) || 1)), [dach, setDach] = createSignal(String(da?.werte.dach_oben ?? '') || 'nichts');
  const [zeilen, setZeilen] = createSignal<Raumzeile[]>(vor.length ? alsZeilen(vor) : [{ was: 'Wohnzimmer', flaeche: '' }]), programm = () => alsProgramm(zeilen());
  const ok = () => {
    if (!programm().length || !lies(geschosse())) { hinweis('Bitte mindestens einen Raum mit seiner Fläche und die Zahl der Geschosse nennen.', { art: 'fehler' }); return; }
    const werte: Record<string, Wert> = { name: name().trim() || 'Anbau', geschosszahl: Math.round(lies(geschosse())), dach_oben: dach(), dachform: dach() === 'nichts' ? 'flach' : 'sattel', keller: 'ohne', lage: 'anbau', programm: JSON.stringify(programm()), wohnflaeche: programmFlaeche(programm()) };
    if (da) { const neu = Object.fromEntries(Object.entries(werte).filter(([k, x]) => (da.werte[k] ?? null) !== x)); if (Object.keys(neu).length) ausfuehren({ objekt: 'gebaeudeteil', art: 'aendern', objektId: da.id, werte: neu }, 'Anbau ändern'); }
    else { const b = w.belegFuer({ stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung' });
      eingabeFuerZustand('ziel', () => ausfuehrenMehrere([...b.befehle, { objekt: 'gebaeudeteil', art: 'anlegen', objektId: neueKennung(), werte: { projekt: g.werte.projekt ?? null, version: w.version(), gebaeude: g.id, ...werte } }], 'Anbau anlegen'), b.id); }
    onZu();
  };
  return <Dialog titel={da ? 'Anbau ändern' : 'Anbau an dieses Haus'} breit onAbbrechen={onZu} geaendert={() => programm().length > 0 && JSON.stringify(programm()) !== JSON.stringify(vor)}
    knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <div class="as-felder"><label class="feld as-feld"><span>Bezeichnung</span><input type="text" style={{ width: '190px' }} value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label class="feld as-feld"><span>Geschosse</span><input type="text" inputmode="numeric" style={{ width: '90px' }} value={geschosse()} onInput={(e) => setGeschosse(e.currentTarget.value)} /><small>ohne Keller</small></label></div>
    <Wahl titel="Dach" werte={DAECHER} wert={dach()} onWert={setDach} />
    <h4 class="as-zwischen">Räume <span class="still-text klein-text">„Bad“ und „Küche“ bekommen ihre Anschlüsse</span></h4>
    <Raumliste zeilen={zeilen()} setze={setZeilen} />
    <p class="still-text klein-text">Der Anbau steht mit seiner Längsseite am Haus: Dort hat er keine Außenwand, dafür je Geschoss eine Öffnung zum Haus. Haustür, Wärmeerzeuger, Hausanschluss und Zählerschrank hat das Haus schon. Bauweise, Fenster und Fußboden entscheidest du in Schritt 4 – bis dahin rechnet das Bauportal mit allen üblichen Wegen.</p>
  </Dialog>;
}

/** Schritt 2 und Ergebnis: was am Anbau gebaut wird, nach Bereichen – je Anbau eine Tafel. */
export function AnbauTafel({ w, e, fehlt }: { w: WissenRechnung; e: () => Durchstich; fehlt?: boolean }) {
  return <For each={w.anbauten().map((t) => t.id).filter((id) => fehlt || teilZeigen(id))}>{(id) => { const t = createMemo(() => w.anbauten().find((x) => x.id === id)), teile = createMemo(() => e().bauteile.filter((b) => istAnbauElement(b.element) && anbauLesen(b.element).teil === id)), auf = () => istAufstockung(t()!.werte), betrag = () => Number(t()!.zeilen.find((z) => z.werte.eigenschaft === STATIK && z.werte.zustand === 'ziel')?.werte.zahl) || 0;
    return <Show when={t() && teile().length}><section class="gw-kasten teil-tafel" data-teiltafel={id}><h4><Teilzeichen w={w} id={id} />{t()!.name} <span class="still-text klein-text">rund {euro0(gerundet(kosten(e(), id)))} netto</span></h4>
      <p class="still-text klein-text">Grau ist noch nicht entschieden: Gezeigt wird der erste übliche Weg, gerechnet mit allen. {auf() ? 'Die Wandflächen folgen aus der Grundfläche nach eigenen Richtwerten (Stufe D), als Rechteck.' : 'Die Größe folgt aus den Räumen nach eigenen Richtwerten (Stufe D), als Rechteck mit der Längsseite am Haus.'}</p>
      <Show when={auf()}><p class="gw-warn klein-text"><b>Statik klären.</b> {betrag() ? `Für Verstärkungen am Haus zählt dein eigener Betrag von ${euro0(betrag())} mit – geschätzt, nicht gerechnet.` : 'Ob Wände und Fundamente die neuen Geschosse tragen, prüft die Rechnung nicht. Eine Verstärkung ist nicht enthalten – unter „ändern“ (Schritt 3) lässt sich ein eigener Betrag dafür eintragen.'}</p></Show>
      <Show when={auf() && !teile().some((b) => b.element.startsWith('neu.dachabbruch@') && b.neu?.stuecke.some((s) => s.mengen.some((m) => m.menge > 0)))}><p class="gw-warn klein-text">Was heute für ein Dach darauf ist, hat noch niemand gesagt – sein Abbruch fehlt deshalb in den Kosten.</p></Show>
      <Show when={auf() && w.aussagen()?.aufgestockt?.ausgelassen.length}><p class="gw-warn klein-text">Schon als eigene Bauteile aus dem Plan im Gebäudemodell: {w.aussagen()!.aufgestockt!.ausgelassen.join(', ')} – hier fehlen sie, in der App Kosten zählen sie über ihre Aufbauten.</p></Show>
      <Teiltafel w={w} teile={teile} sagen={{ eigenschaft: schichtenEigenschaft, an: { art: 'gebaeudeteil', id }, gesagt: (v) => t()!.zeilen.some((z) => z.werte.eigenschaft === schichtenEigenschaft(v)), text: `Die Wahl gilt für „${t()!.name}“.` }} />
      <Show when={fehlt}><Huelltafel e={e} an={id} /><p class="still-text klein-text">Nicht enthalten: {(auf() ? FEHLT_AN_AUFSTOCKUNG : FEHLT_AM_ANBAU).join(', ')}.</p></Show></section></Show>; }}</For>;
}
