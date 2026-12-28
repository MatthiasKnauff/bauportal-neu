// Assistent, Schritt 3 – innen: was in einer Wohnung, einem Geschoss oder im ganzen Haus neu wird (Entscheidung von Matthias, 22.12.2026, E3: „Geschosse und
// Wohnungen zum Anhaken. Fehlen sie im Gebäudemodell, legt der Assistent sie aus zwei Angaben an“). Je Teil eine Entscheidung – eine Aussage an der Wohnung,
// am Geschoss oder am Gebäude für den geplanten Zustand. Womit gebaut wird und was es kostet, rechnet module/gebaeudewissen/innen.ts; Aufbauten, Bauteile und
// Leistungen schreibt der Generator am Server.
import { For, Index, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage } from '../../kern/befehl';
import { euro0, zahlBis } from '../../kern/werttext';
import { RAUMHOEHE } from '../../module/gebaeudemodell/raumbuch';
import { BLEIBT, HUELLTEILE, INNENTEILE, INNEN_RICHTWERTE, VORHABEN, innenEigenschaft, innenSchichten, innenteile, istInnen, raeumeVorschlag, umfangAus, type Huellteil, type Innenteil } from '../../module/gebaeudewissen/innen';
import { istAufgesetzt } from '../../module/gebaeudewissen/anbau';
import { fensterWahlen } from '../../module/gebaeudewissen/fenster';
import { wegTitel } from '../../module/gebaeudewissen/neubau';
import type { Bauteilbild, Durchstich } from '../../module/gebaeudewissen/wand';
import { Auswahlliste } from '../baukasten/auswahlliste';
import { Dialog } from '../baukasten/dialog';
import { eingabeFuerZustand } from '../gebaeudeeingabe';
import { appOeffnen } from '../sprung';
import { ausfuehrenMehrere, rueckgaengig } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { gerundet } from './fragen';
import { Schichten } from './neubau';
import { KERNDAEMMUNG } from '../../module/gebaeudewissen/wand';
import { kernWahl } from './kern';
import type { WissenRechnung } from './rechnung';
import { naechsterName, positiveZahl } from '../../kern/modell';

const lies = (t: string): number => positiveZahl(t) ?? 0;
const ENTSCHEIDUNG = { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung' } as const;
const TEILE = Object.keys(INNENTEILE) as Innenteil[];
const kostenVon = (b: Bauteilbild) => b.teile.reduce((s, t) => s + t.menge * t.preis.mittel, 0);

export function Innen({ w }: { w: WissenRechnung }) {
  const { innen, geschosse, zonen, raeume, gebaeude, setzeAlle } = w, schreiben = () => darf('raum', 'schreiben') && darf('bauteil', 'schreiben');
  const [wo, setWo] = createSignal(''), [anlegen, setAnlegen] = createSignal<'wohnung' | 'haus' | null>(null), [auf, setAuf] = createSignal<Bauteilbild | null>(null);
  const haus = () => (gebaeude()?.werte.nutzung === 'wohnung' ? 'Die Wohnung' : 'Ganzes Haus');
  // ein Geschoss steht zur Wahl, wenn es Räume oder Außenwände hat – und es mehr als eines davon gibt
  const wandEbenen = createMemo(() => new Set(w.elemente().filter((e) => e.art === 'aussenwand' || e.art === 'dachwand').map((e) => e.ebene)));
  const bereiche = createMemo(() => { const mit = new Set(raeume().map((r) => String(r.werte.geschoss ?? ''))), l = geschosse().filter((g) => !istAufgesetzt(g.werte) && g.werte.zustand !== 'abbruch').filter((g) => mit.has(g.id) || (gebaeude()?.werte.nutzung !== 'wohnung' && wandEbenen().has(innen().bereiche.find((b) => b.id === g.id)?.ebene ?? undefined)));
    return [{ id: '', name: haus(), art: null }, ...zonen().map((z) => ({ id: z.id, name: String(z.werte.name ?? '') || 'Wohnung', art: 'zone' as const })), ...(l.length > 1 ? l.map((g) => ({ id: g.id, name: String(g.werte.name ?? '') || 'Geschoss', art: 'geschoss' as const })) : [])]; });
  const hier = createMemo(() => bereiche().find((b) => b.id === wo()) ?? bereiche()[0]!), an = () => { const b = hier(); return b.art ? { art: b.art, id: b.id } : undefined; };
  const bereich = createMemo(() => innen().bereiche.find((b) => b.id === hier().id)!), ganz = () => innen().bereiche[0]!;
  const dort = createMemo(() => innen().raeume.filter((r) => !hier().id || r.zone === hier().id || r.geschoss === hier().id)), ohneUmfang = () => dort().filter((r) => !r.umfang), bekannt = () => dort().filter((r) => r.bekannt?.size).length;
  // „Ganzes Haus“ meint auch den Keller: Welche Kellergeschosse zählen mit ihren Räumen darin mit, ohne dass zu ihnen selbst etwas gesagt ist – sie lassen sich ausnehmen
  const kellerDrin = createMemo(() => (hier().id ? [] : innen().bereiche.filter((b) => b.ebene != null && b.ebene < 0).flatMap((b) => {
    const offen = TEILE.filter((t) => ganz().ziele[t] && ganz().ziele[t]!.wert !== BLEIBT && !b.ziele[t]), l = innen().raeume.filter((r) => r.geschoss === b.id && !innen().bereiche.find((x) => x.id === r.zone)); return offen.length && l.length ? [{ b, offen, n: l.length, flaeche: l.reduce((s, r) => s + r.flaeche, 0) }] : []; })));
  const vorlagen = () => w.preise()?.vorlagen?.bau, teile = createMemo(() => (dort().length ? innenteile(bereich(), dort()) : []));
  const bild = (teil: string) => w.d()?.bauteile.find((b) => b.element === `neu.innen.${teil}.${hier().id || 'haus'}`), summe = () => (w.d()?.bauteile ?? []).filter((b) => istInnen(b.element) || b.ort).reduce((s, b) => s + kostenVon(b), 0);
  const titelVon = (teil: Innenteil, wert: string) => { const x = teile().find((t) => t.teil === teil)?.wege.find((y) => y.wert === wert); return x ? wegTitel(x, vorlagen()) : 'bleibt, wie es ist'; };
  const setze = (werte: [string, string][], titel: string) => setzeAlle(werte, { ...ENTSCHEIDUNG, titel: `${hier().id ? `${hier().name}: ` : ''}${titel}`, ...(an() ? { an: an()! } : {}) });
  // ein Vorhaben wählt je Teil den Weg, den es hier gibt – was es nicht nennt, bleibt
  const vorhaben = (v: (typeof VORHABEN)[number]) => setze(TEILE.map((t): [string, string] => { const x = v.teile[t]; return [innenEigenschaft(t), x && teile().find((y) => y.teil === t)?.wege.some((z) => z.wert === x) ? x : hier().id && ganz().ziele[t] ? BLEIBT : '']; }), v.titel);
  const optionen = (t: { teil: string; wege: { wert: string; titel?: string }[] }) => { const teil = t.teil as Innenteil, vomHaus = hier().id ? ganz().ziele[teil] : undefined, wege = t.wege as Parameters<typeof wegTitel>[0][];
    return [{ wert: '', titel: vomHaus && vomHaus.wert !== BLEIBT ? `wie im ganzen Haus: ${titelVon(teil, vomHaus.wert)}` : 'bleibt, wie es ist' }, ...wege.map((x) => ({ wert: x.wert, titel: wegTitel(x, vorlagen()) })), ...(vomHaus && vomHaus.wert !== BLEIBT ? [{ wert: BLEIBT, titel: 'bleibt hier, wie es ist' }] : [])]; };
  // Fenster und Fassade nur hier: dieselbe Entscheidung wie am ganzen Haus, an der Wohnung oder am Geschoss gesagt. Welcher Teil der Fassade zu einer Wohnung gehört,
  // sagt niemand – sie gibt es nur für ein ganzes Geschoss
  const { kern: kernAmHaus, geht: kernGeht } = kernWahl(w);
  const huelle = createMemo(() => { const b = hier(), e = bereich()?.ebene; if (!b.art) return [];
    const zeile = (teil: Huellteil, wege: [string, string][], amHaus: string) => ({ teil, wert: bereich().huelle?.[teil]?.wert ?? '', optionen: [{ wert: '', titel: amHaus ? `wie am ganzen Haus: ${wege.find(([x]) => x === amHaus)?.[1] ?? amHaus}` : 'bleibt, wie es ist' }, ...wege.map(([wert, titel]) => ({ wert, titel })), ...(amHaus || bereich().huelle?.[teil] ? [{ wert: { fenster: 'keine', daemmung_cm: '0', kerndaemmung: 'nein' }[teil], titel: 'bleibt hier, wie es ist' }] : [])] });
    return [...(w.mitFenster() && (b.art === 'zone' ? dort().length : w.elemente().some((x) => x.art === 'fenster' && x.ebene === e)) ? [zeile('fenster', fensterWahlen(w.preise()?.vorlagen?.fenstertausch).map((o) => [o.wert, o.text]), String(w.eigene('fenster', 'ziel')?.werte.wort ?? ''))] : []),
      ...(b.art === 'geschoss' && e != null && wandEbenen().has(e) ? [zeile('daemmung_cm', w.staerken().filter((cm) => cm > 0).map((cm) => [String(cm), `neue Dämmung (${w.fassadenstoffText()}), ${cm} cm`]), w.ziel() === '0' ? '' : w.ziel()),
        ...(bereich().huelle?.kerndaemmung || kernGeht() ? [zeile('kerndaemmung', [['ja', 'ausblasen (Kerndämmung)']], kernAmHaus() ? 'ja' : '')] : [])] : [])]; });
  // Fassade und Kerndämmung sind dieselbe Wand: Kommt beides, steht bei der Kerndämmung nur das Einblasen, das Gerüst zählt bei der Fassade
  const huellkosten = (teil: Huellteil) => (w.d()?.bauteile ?? []).filter((b) => b.ort?.id === hier().id && (teil === 'fenster') === (b.art === 'fenster')).reduce((s, b) => { if (teil === 'fenster') return s + kostenVon(b);
    const wdvs = Number(bereich().huelle?.daemmung_cm?.wert ?? w.ziel()) > 0; return s + b.teile.filter((t) => ((!wdvs || t.preis.code === KERNDAEMMUNG) === (teil === 'kerndaemmung'))).reduce((m, t) => m + t.menge * t.preis.mittel, 0); }, 0);
  const huelleSetzen = (teil: Huellteil, x: string) => setzeAlle([[teil, x === '' || teil !== 'daemmung_cm' ? x : Number(x)]], { ...ENTSCHEIDUNG, titel: `${hier().name}: ${HUELLTEILE[teil]} wählen`, an: an()! });
  const umfangSchaetzen = () => { const l = ohneUmfang(), b = w.belegFuer(SCHAETZUNG); ausfuehrenMehrere([...b.befehle, ...l.flatMap((r) => [aussage(w, r.id, 'umfang', umfangAus(r.flaeche), 'm', b.id), ...(r.hoehe ? [] : [aussage(w, r.id, 'hoehe', RAUMHOEHE, 'm', b.id)])])], 'Umfang der Räume schätzen'); };
  return <section class="gw-kasten as-innen" aria-label="Innen"><h4>Was wird neu? <span class="still-text klein-text">in einer Wohnung, einem Geschoss oder im ganzen Haus</span></h4>
    <div class="reihe as-knoepfe"><div class="wahl-chips" role="radiogroup" aria-label="Wo"><For each={bereiche()}>{(b) => <button type="button" role="radio" aria-checked={hier().id === b.id} classList={{ aktiv: hier().id === b.id }} onClick={() => setWo(b.id)}>{b.name}</button>}</For></div>
      <Show when={schreiben() && gebaeude()?.werte.nutzung !== 'wohnung'}><button type="button" class="knopf klein" onClick={() => setAnlegen('wohnung')}>＋ Wohnung …</button></Show></div>
    <Show when={dort().length} fallback={<p class="gw-zeile">{hier().id ? 'Hier' : 'In diesem Haus'} gibt es noch keine Räume. Aus ihnen kommen die Mengen für Böden, Wände und Decken – zwei Angaben genügen.{' '}
      <Show when={schreiben()}><button type="button" class="knopf klein" onClick={() => setAnlegen('haus')}>Räume anlegen …</button></Show></p>}>
      <p class="still-text klein-text">{dort().length} {dort().length === 1 ? 'Raum' : 'Räume'}, {zahlBis(dort().reduce((s, r) => s + r.flaeche, 0), 1)} m²: {dort().slice(0, 12).map((r) => `${r.name} ${zahlBis(r.flaeche, 1)}`).join(' · ')}{dort().length > 12 ? ' …' : ''} <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'raeume')}>Räume ändern</button></p>
      <Show when={schreiben()}><div class="reihe as-knoepfe"><For each={VORHABEN}>{(v) => <button type="button" class="knopf klein" onClick={() => vorhaben(v)}>{v.titel}</button>}</For>
        <Show when={TEILE.some((t) => bereich().ziele[t]) || bereich().huelle}><button type="button" class="knopf klein" onClick={() => setze([...TEILE.map((t): [string, string] => [innenEigenschaft(t), '']), ...(an() ? Object.keys(HUELLTEILE).map((t): [string, string] => [t, '']) : [])], 'hier nichts geplant')}>Auswahl leeren</button></Show></div></Show>
    </Show>
    <For each={kellerDrin()}>{(k) => <p class="gw-zeile klein-text">Zum ganzen Haus gehören hier auch {k.n} {k.n === 1 ? 'Raum' : 'Räume'} im {k.b.name} ({zahlBis(k.flaeche, 1)} m²). <Show when={schreiben()}><button type="button" class="verweis-knopf" onClick={() => setzeAlle(k.offen.map((t): [string, string] => [innenEigenschaft(t), BLEIBT]), { ...ENTSCHEIDUNG, titel: `${k.b.name}: bleibt, wie es ist`, an: { art: 'geschoss', id: k.b.id } })}>{k.b.name} ausnehmen</button></Show></p>}</For>
    <Show when={teile().length || huelle().length}>
      <table class="tabelle nr-tabelle as-haus as-innentafel as-karten"><colgroup><col style={{ width: '22%' }} /><col /><col style={{ width: '18%' }} /></colgroup><thead><tr><th scope="col"><span>Teil</span></th><th scope="col"><span>Was gemacht wird</span></th><th scope="col" class="zahl"><span>Kosten netto</span></th></tr></thead>
        <tbody><For each={teile()}>{(t) => { const teil = t.teil as Innenteil; return <tr><td>{t.name}</td><td><div class="as-wahlzeile"><Auswahlliste titel={t.name} wert={bereich().ziele[teil]?.wert ?? ''} gesperrt={!schreiben()} optionen={optionen(t)} onWert={(x) => setze([[innenEigenschaft(teil), x]], `${t.name} wählen`)} />
          <Show when={bild(teil)}>{(b) => <button type="button" class="verweis-knopf klein-text" onClick={() => setAuf(b())}>Schichten</button>}</Show></div></td><td class="zahl">{bild(teil) ? euro0(gerundet(kostenVon(bild(teil)!))) : '–'}</td></tr>; }}</For>
          {/* je Teil eine Zeile, die beim Nachrechnen stehen bleibt – sonst ginge eine offene Auswahl zu */}
          <For each={huelle().map((z) => z.teil)}>{(teil) => { const z = () => huelle().find((x) => x.teil === teil); return <tr><td>{HUELLTEILE[teil]}</td><td><div class="as-wahlzeile"><Auswahlliste titel={HUELLTEILE[teil]} wert={z()?.wert ?? ''} gesperrt={!schreiben()} optionen={z()?.optionen ?? []} onWert={(x) => huelleSetzen(teil, x)} /></div></td><td class="zahl">{huellkosten(teil) > 0 ? euro0(gerundet(huellkosten(teil))) : '–'}</td></tr>; }}</For></tbody>
        <Show when={summe() > 0}><tfoot><tr><td colSpan={2}>Zusammen{bereiche().length > 1 ? ', alle Bereiche' : ''}</td><td class="zahl"><b>{euro0(gerundet(summe()))}</b></td></tr></tfoot></Show></table>
      <Show when={huelle().length} fallback={<Show when={!hier().id && !w.neubau() && gebaeude()?.werte.nutzung !== 'wohnung'}><p class="still-text klein-text">Fenster, Fassade, Dach und Anlagen des ganzen Hauses stehen darunter. Sollen sie nur in einem Geschoss oder die Fenster nur in einer Wohnung neu werden, wähle es oben.</p></Show>}>
        <p class="still-text klein-text">{hier().art === 'zone' ? ((n) => (n ? `Gerechnet mit ${n} ${n === 1 ? 'Fenster' : 'Fenstern'} dieser Wohnung aus dem Plan.` : 'Wie viel Fensterfläche die Wohnung hat, folgt aus ihrer Wohnfläche, bis ein Plan ihre Fenster zeigt.'))([...(w.aussagen()?.planTeile ?? [])].filter(([el]) => el.endsWith(`@${hier().id}`)).reduce((m, [, l]) => m + l.length, 0))
          : 'Endet eine neue Dämmung an einem Geschoss, braucht sie dort einen Abschluss – er ist nicht gerechnet.'}</p></Show>
      <For each={w.aussagen()?.ohneOrt ?? []}>{(x) => <p class="gw-warn klein-text">{x}.</p>}</For>
    </Show>
    <Show when={dort().length}>
      <Show when={ohneUmfang().length}><p class="gw-warn klein-text">{ohneUmfang().length} {ohneUmfang().length === 1 ? 'Raum hat' : 'Räume haben'} keinen Umfang – {ohneUmfang().length === 1 ? 'seine' : 'ihre'} Wände zählen noch nicht. <Show when={schreiben()}><button type="button" class="verweis-knopf" onClick={umfangSchaetzen}>Aus der Fläche schätzen (Stufe D)</button></Show></p></Show>
      <Show when={bekannt()}><p class="still-text klein-text">In {bekannt() === 1 ? 'einem Raum' : `${bekannt()} Räumen`} ist gesagt, was heute an Boden, Wand oder Decke ist. Dort zählt nur, was sich ändert: Was gleich bleibt, kostet nichts, was geht, wird zurückgebaut. Welche Schicht liegen bleibt, wählst du in <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'nachraum')}>„Nach Raum“</button> unter „Schichten …“.</p></Show>
      <p class="still-text klein-text">Rückbau gehört überall dazu. Was heute daliegt, ist angenommen, bis jemand es sagt. Mengen aus den Räumen, dazu eigene Richtwerte ohne Quelle (Stufe D): {INNEN_RICHTWERTE}.</p>
    </Show>
    <Show when={auf()} keyed>{(b) => <Schichten w={w} b={b} onZu={() => setAuf(null)} sagen={{ eigenschaft: innenSchichten, an: an(), gesagt: (v) => !!bereich().schichten[v], text: `Die Wahl gilt für ${hier().id ? `„${hier().name}“` : 'das ganze Haus'}.` }} />}</Show>
    <Show when={anlegen()} keyed>{(art) => <RaeumeAnlegen w={w} wohnung={art === 'wohnung'} zone={art === 'haus' && hier().art === 'zone' ? hier().id : null} onZu={(id) => { setAnlegen(null); if (id) setWo(id); }} />}</Show>
  </section>;
}

/** Räume aus Fläche und Zahl der Zimmer: ein eigener Richtwert ohne Quelle. */
const SCHAETZUNG = { stufe: 'D', methode: 'annahme', quelle: 'Raumaufteilung geschätzt aus Fläche und Zahl der Zimmer' } as const;
const aussage = (w: WissenRechnung, raum: string, eigenschaft: string, wert: number, einheit: string, beleg: string): Vorlage => ({ objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { projekt: w.gebaeude()?.werte.projekt ?? null, version: w.version(), traeger: raum, traeger_art: 'raum', eigenschaft, zahl: wert, einheit, zustand: 'bestand', beleg } });
/** Eine Wohnung – oder die Räume des ganzen Hauses – aus Fläche und Zahl der Zimmer (Plan-Dokument: „Räume aus wenigen Angaben bleiben Annahmen der Stufe D“). Was
 *  in der Tabelle geändert wird, hat jemand gesagt: Es bekommt den Beleg der eigenen Angabe. */
function RaeumeAnlegen({ w, wohnung, zone, onZu }: { w: WissenRechnung; wohnung: boolean; zone: string | null; onZu: (zone?: string) => void }) {
  const { gebaeude, geschosse, zonen, aussagen } = w, g = () => gebaeude()!.werte, ueberErde = () => geschosse().filter((x) => !istAufgesetzt(x.werte) && Number(x.werte.ebene) >= 0 && (aussagen()?.geschosse ?? []).some((y) => y.ebene === Number(x.werte.ebene) && !y.neu));
  // weiß niemand, ob das Dachgeschoss ausgebaut ist, bekommt es keine Räume: Sie stünden sonst in einem Geschoss, das es vielleicht nicht gibt
  const einzeln = wohnung || !!zone, dachOffen = () => !w.dachOben() && ueberErde().some((x) => x.werte.name === 'Dachgeschoss'), alle = () => { const l = ueberErde().filter((x) => einzeln || !dachOffen() || x.werte.name !== 'Dachgeschoss'); return l.length ? l : geschosse(); };   // eine Wohnung liegt in einem Geschoss, ein Haus in allen
  const einheiten = Number(g().einheiten) || 0, wohnflaeche = Number(g().wohnflaeche) || 0;
  const [name, setName] = createSignal(naechsterName('Wohnung', zonen().map((z) => z.werte.name))), [geschoss, setGeschoss] = createSignal(alle()[0]?.id ?? ''), [flaeche, setFlaeche] = createSignal(!wohnung && !zone && wohnflaeche ? zahlBis(wohnflaeche, 1) : wohnung && einheiten && wohnflaeche ? zahlBis(wohnflaeche / einheiten, 0) : ''), [zimmer, setZimmer] = createSignal('');
  const vorschlag = createMemo(() => { const m = lies(flaeche()), n = lies(zimmer()), orte = einzeln ? alle().filter((x) => x.id === geschoss()) : alle(); return m && n && orte.length ? raeumeVorschlag(m, n, orte.map((x) => ({ id: x.id, anteil: Number(x.werte.flaeche) || 1 }))).map((r) => ({ ...r, wert: zahlBis(r.flaeche, 1) })) : []; });
  // von Hand geänderte Zeilen – ein neuer Vorschlag (andere Fläche, andere Zahl der Zimmer) beginnt von vorn
  const [eigen, setEigen] = createSignal<{ zu: unknown; zeilen: { name: string; geschoss: string; flaeche: number; wert: string }[] } | null>(null), zeilen = () => (eigen()?.zu === vorschlag() ? eigen()!.zeilen : vorschlag()), setZeilen = (l: ReturnType<typeof zeilen>) => setEigen({ zu: vorschlag(), zeilen: l });
  const gesagt = (z: ReturnType<typeof zeilen>[number]) => z.wert !== zahlBis(z.flaeche, 1), m2 = () => zeilen().reduce((s, z) => s + lies(z.wert), 0), geschossName = (id: string) => String(geschosse().find((x) => x.id === id)?.werte.name ?? '');
  const ok = () => {
    if (!zeilen().some((z) => lies(z.wert))) { hinweis('Bitte Fläche und Zahl der Zimmer nennen.', { art: 'fehler' }); return; }
    // nur was jemand gesagt hat, braucht seinen Beleg: die Wohnung und die Zeilen, die in der Tabelle geändert sind
    if (wohnung || zeilen().some(gesagt)) w.mitBeleg((b) => anlegen(w.belegFuer(b))); else anlegen(w.belegFuer(SCHAETZUNG));
  };
  const anlegen = (von: ReturnType<WissenRechnung['belegFuer']>) => {
    const zus = { projekt: g().projekt ?? null, version: w.version() }, schaetz = w.belegFuer(SCHAETZUNG), neueZone = wohnung ? neueKennung() : zone, befehle: Vorlage[] = [...von.befehle, ...schaetz.befehle], geschaetzt = new Set<string>();   // ein vorgeschlagener Raum ist im Ganzen geschätzt – auch, in welchem Geschoss er liegt
    if (wohnung) befehle.push({ objekt: 'zone', art: 'anlegen', objektId: neueZone!, werte: { ...zus, gebaeude: gebaeude()!.id, name: name().trim() || 'Wohnung', geschoss: geschoss() } });
    for (const z of zeilen()) { const m = lies(z.wert); if (!m) continue; const id = neueKennung(); if (!gesagt(z)) geschaetzt.add(id);
      befehle.push({ objekt: 'raum', art: 'anlegen', objektId: id, werte: { ...zus, geschoss: z.geschoss, name: z.name.trim() || 'Raum', ...(neueZone ? { zone: neueZone } : {}) } }, aussage(w, id, 'flaeche', m, 'm²', gesagt(z) ? von.id : schaetz.id), aussage(w, id, 'umfang', umfangAus(m), 'm', schaetz.id), aussage(w, id, 'hoehe', RAUMHOEHE, 'm', schaetz.id)); }
    eingabeFuerZustand('bestand', () => ausfuehrenMehrere(befehle, wohnung ? `Wohnung „${name()}“ anlegen` : 'Räume anlegen'), (v) => (geschaetzt.has(v.objektId) ? schaetz.id : von.id));
    hinweis(`${zeilen().length} Räume angelegt.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
    onZu(neueZone ?? undefined);
  };
  const feld = (titel: string, wert: () => string, setzen: (t: string) => void, dazu: string, breite: number, modus: 'text' | 'decimal' = 'decimal') => <label class="feld as-feld"><span>{titel}</span><input type="text" inputmode={modus} style={{ width: `${breite}px` }} value={wert()} onInput={(e) => setzen(e.currentTarget.value)} /><small>{dazu}</small></label>;
  return <Dialog titel={wohnung ? 'Wohnung anlegen' : 'Räume anlegen'} breit onAbbrechen={() => onZu()} geaendert={() => !!zimmer() || !!eigen()}
    knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={() => onZu()}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <Show when={alle().length} fallback={<p class="gw-warn">Die Geschosse stehen noch nicht im Gebäudemodell – sie entstehen aus Gebäudeart, Geschossen und Fläche (Schritt 1), sobald der Server geantwortet hat.</p>}>
      <div class="as-felder"><Show when={wohnung}>{feld('Bezeichnung', name, setName, 'z. B. 1. OG links', 190, 'text')}</Show>
        <Show when={einzeln}><label class="feld as-feld"><span>Geschoss</span><Auswahlliste titel="Geschoss" wert={geschoss()} onWert={setGeschoss} optionen={alle().map((x) => ({ wert: x.id, titel: String(x.werte.name ?? '') }))} /></label></Show>
        {feld('Wohnfläche', flaeche, setFlaeche, 'm²', 90)}{feld('Zimmer', zimmer, setZimmer, 'mit Wohnzimmer, ohne Küche und Bad', 90)}</div>
      <Show when={zeilen().length} fallback={<p class="still-text">Aus Fläche und Zahl der Zimmer entsteht ein Vorschlag für die Räume. Du kannst ihn hier ändern.</p>}>
        <table class="tabelle nr-tabelle as-programm"><thead><tr><th scope="col"><span>Raum</span></th><Show when={!einzeln}><th scope="col"><span>Geschoss</span></th></Show><th scope="col" class="zahl"><span>m²</span></th><th scope="col"><span class="nur-vorlesen">Zeile entfernen</span></th></tr></thead>
          <tbody><Index each={zeilen()}>{(z, i) => { const aendern = (x: Partial<ReturnType<typeof z>>) => setZeilen(zeilen().map((y, j) => (j === i ? { ...y, ...x } : y))); return <tr><td><input type="text" aria-label={`Raum, Zeile ${i + 1}`} value={z().name} onChange={(e) => aendern({ name: e.currentTarget.value })} /></td><Show when={!einzeln}><td>{geschossName(z().geschoss)}</td></Show>
            <td class="zahl"><input type="text" inputmode="decimal" aria-label={`m², Zeile ${i + 1}`} value={z().wert} onChange={(e) => aendern({ wert: e.currentTarget.value })} /></td><td><button type="button" class="knopf klein" aria-label={`${z().name} entfernen`} onClick={() => setZeilen(zeilen().filter((_, j) => j !== i))}>–</button></td></tr>; }}</Index></tbody>
          <tfoot><tr><td>Zusammen</td><Show when={!einzeln}><td /></Show><td class="zahl"><b>{zahlBis(m2(), 1)}</b></td><td /></tr></tfoot></table>
        <button type="button" class="knopf klein" onClick={() => setZeilen([...zeilen(), { name: '', geschoss: einzeln ? geschoss() : alle()[0]!.id, flaeche: 0, wert: '' }])}>+ Raum</button>
        <p class="still-text klein-text">Die Aufteilung ist geschätzt (Stufe D, ohne Quelle), der Umfang als Rechteck angenommen. Was du in der Tabelle änderst, gilt als deine Angabe. Der Name zählt: „Bad“ und „WC“ bekommen Fliesen und Sanitär, ein „Flur“ keinen Heizkörper.{!einzeln && dachOffen() ? ' Ob das Dachgeschoss ausgebaut ist, hat noch niemand gesagt – es bekommt hier keine Räume.' : ''}</p></Show></Show>
  </Dialog>;
}

/** Im Ergebnis: was innen gemacht wird, je Bereich mit seinen Kosten – und was fehlt. */
export function InnenErgebnis({ e }: { e: () => Durchstich }) {
  const teile = createMemo(() => e().bauteile.filter((b) => istInnen(b.element) || (b.ort && b.teile.length))), einzeln = () => teile().some((b) => b.ort);
  // wo gesagt ist, was heute daliegt: was davon geht und was liegen bleibt
  const imVergleich = (b: Bauteilbild, was: 'geht' | 'ohne' | 'bleibt') => [...new Set((b.neu?.stuecke ?? []).flatMap((s) => s.mengen.flatMap((m) => m.leisten?.[was] ?? [])))];
  const bekannt = (b: Bauteilbild) => ([['geht', 'zurückgebaut wird'], ['bleibt', 'es bleibt']] as const).flatMap(([k, wort]) => { const l = imVergleich(b, k); return l.length ? [`${wort}: ${l.join(', ')}`] : []; }).join(' · ');
  const was = (b: Bauteilbild) => (b.neu ? [...new Set(b.neu.stuecke.map((s) => s.name))].join(' · ') : (b.ziel ?? []).filter((l) => l.schicht && l.teile.length).map((l) => l.text).join(' · '));
  return <Show when={teile().length}><section class="gw-kasten"><h4>{einzeln() ? 'Was im Einzelnen neu wird' : 'Innen'} <span class="still-text klein-text">Mittelwerte netto, mit Rückbau</span></h4>
    <table class="tabelle nr-tabelle as-haus as-karten"><colgroup><col style={{ width: '24%' }} /><col /><col style={{ width: '16%' }} /></colgroup><thead><tr><th scope="col"><span>Teil</span></th><th scope="col"><span>Was gemacht wird</span></th><th scope="col" class="zahl"><span>Kosten netto</span></th></tr></thead>
      <tbody><For each={teile()}>{(b) => <tr><td>{b.name}{b.ort && !b.name.endsWith(b.ort.name) ? ` · ${b.ort.name}` : ''}</td><td>{was(b)}<Show when={bekannt(b)}>{(t) => <><br /><small class="still-text">Wo gesagt ist, was heute da ist – {t()}</small></>}</Show></td><td class="zahl">{euro0(gerundet(kostenVon(b)))}</td></tr>}</For></tbody>
      <tfoot><tr><td colSpan={2}>Zusammen</td><td class="zahl"><b>{euro0(gerundet(teile().reduce((s, b) => s + kostenVon(b), 0)))}</b></td></tr></tfoot></table>
    <Show when={[...new Set(teile().flatMap((b) => imVergleich(b, 'ohne')))]}>{(l) => <Show when={l().length}><p class="gw-warn klein-text">Zurückzubauen, aber ohne Preis – der Baukasten hat dafür keine Position: {l().join(', ')}.</p></Show>}</Show>
    <p class="still-text klein-text">Nicht enthalten: Küche und Fliesenspiegel, neue oder versetzte Innenwände, Steigleitungen für Wasser, Abwasser und Strom, Innentreppen, Schutz und Reinigung im bewohnten Haus. Einzelnes kommt über den Raum dazu (Nach Raum → Hinzufügen).</p></section></Show>;
}
