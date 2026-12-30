// Assistent, Schritt 1 „Gebäude anlegen“ (Konzept, Teil 2, Abschnitt 6: „Einfamilienhaus, Baujahr 1975, zwei Geschosse, 120 m² Grundfläche“): vier Angaben,
// mehr nicht. Daraus schreibt der Generator am Server Geschosse und typische Bauteile. Wer einen Plan hat, liest ihn ein; die Maße vom Land lassen sich
// ansehen und übernehmen. Ein Gebäude, das schon dasteht, wird hier mit denselben Feldern geändert. Ein Neubau (Entwurf „Neubau: derselbe Assistent, andere
// Fragen“) hat statt Baujahr und Fläche sein Flächenprogramm (neubau.tsx).
import { zahlBis } from '../../kern/werttext';
import { WOHNBAU } from '../../module/gebaeudewissen/neubau';
import { Haken } from '../baukasten/haken';
import { For, Show, createEffect, createSignal, untrack } from 'solid-js';
import type { Vorlage } from '../../kern/befehl';
import type { Wert } from '../../kern/modell';
import { gebaeudemodell } from '../../module/gebaeudemodell/beipackzettel';
import { BAUALTER, bauzeit } from '../../module/gebaeudewissen/haeufigkeiten';
import { ifcEinlesen } from '../uebernahme';
import { ausfuehren, ausfuehrenMehrere } from '../unterbau/abgleich';
import { darf, neueKennung } from '../unterbau/api';
import { Flaechenprogramm, programmEingabe } from './neubau';
import { HAUSMASS } from '../../module/gebaeudewissen/hausmass';
import { NAME } from '../../module/gebaeudewissen/namen';
import type { WissenRechnung } from './rechnung';
import { naechsterName, positiveZahl } from '../../kern/modell';

const ARTEN = gebaeudemodell.objekte.find((m) => m.name === 'gebaeude')!.felder.find((f) => f.name === 'nutzung')!.optionen!.filter((o) => o.wert);
const QUELLE = { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal' } as const;
/** Der Name der Baualtersklasse eines Jahres. */
const klasseVon = (jahr: number) => BAUALTER.find((k) => jahr >= k.von && jahr <= k.bis)!.name;

export function Anlegen({ w, projekt, version, onFertig, onNeubau }: { w: WissenRechnung; projekt: string; version: string; onFertig: () => void; /** Bestand oder Neubau gewählt – die Schritte heißen danach */ onNeubau: (ja: boolean) => void }) {
  const { gebaeude, baujahr, setze, setLandFenster, landZeilen } = w;
  const g = () => gebaeude()?.werte, feld = (name: string) => (g()?.[name] != null && g()?.[name] !== '' ? zahlBis(Number(g()![name]), 3) : '');
  // was ein Plan oder das Land am Haus gemessen hat, steht schon da; wer hier etwas anderes einträgt, sagt es als eigene Angabe daneben
  // … zeigt ein Plan das Haus nur für „Geplant“ (zum Bestand ist nichts gesagt), wird es neu gebaut: Geschosse und Fläche der Räume stehen aus dem Plan da
  const planNeu = () => w.nurGeplant(), volle = () => (w.neubau() || planNeu() ? w.gemessen('geschosszahl', 'ziel') : w.gemessen('geschosszahl')), flaeche = () => (w.neubau() || planNeu() ? null : w.gemessen(HAUSMASS.grund));
  const imPlan = () => { const keller = new Set(w.geschosse().filter((x) => Number(x.werte.ebene) < 0).map((x) => x.id)), l = w.raeume().filter((r) => !keller.has(String(r.werte.geschoss ?? ''))).map((r) => Number(r.werte.flaeche) || 0).filter((x) => x > 0); return planNeu() && l.length ? { raeume: l.length, flaeche: Math.round(l.reduce((s, x) => s + x, 0) * 10) / 10 } : null; };
  // ein genaues Jahr steht als Zahl da; „etwa“ meint die Baualtersklasse, in der es liegt – gespeichert ist dann nur sie, also zeigt das Feld sie (grau) und kein Jahr aus ihrer Mitte
  const genau = () => /^\d+$/.test(baujahr()), klasse = () => (!genau() && bauzeit(baujahr()) ? baujahr() : '');
  // Jedes Feld zeigt, was am Haus dasteht, bis jemand selbst etwas einträgt: Nach dem Einlesen kommt das Gebäude vor seinen Aussagen aufs Gerät
  const feldwert = <T,>(da: () => T) => { const [eigen, setEigen] = createSignal<{ wert: T } | null>(null); return [() => { const e = eigen(); return e ? e.wert : da(); }, (wert: T) => { setEigen({ wert }); }] as const; };
  const [art, setArt] = feldwert(() => String(g()?.nutzung ?? '') || 'efh'), [neubau, setNeubau] = feldwert(() => w.neubau() || planNeu()), [etwa, setEtwa] = feldwert(() => !genau());
  const [jahr, setJahr] = feldwert(() => (genau() ? baujahr() : '')), [geschosse, setGeschosse] = feldwert(() => (volle() ? String(volle()!.wert) : feld('geschosszahl'))), [grund, setGrund] = feldwert(() => (flaeche() ? zahlBis(flaeche()!.wert, 3) : '') || feld('grundflaeche')), [wohn, setWohn] = feldwert(() => feld('wohnflaeche'));
  const [mitWohn, setMitWohn] = feldwert(() => !(flaeche() || feld('grundflaeche')) && !!feld('wohnflaeche'));
  // eine einzelne Wohnung wird nicht neu gebaut
  createEffect(() => { if (planNeu()) queueMicrotask(() => onNeubau(neubau())); });
  const programm = programmEingabe(g, art), arten = () => (neubau() ? ARTEN.filter((o) => o.wert !== 'wohnung') : ARTEN), umNeubau = (ja: boolean) => { setNeubau(ja); onNeubau(ja); if (ja && art() === 'wohnung') setArt('efh'); };
  // die Fläche der Räume aus dem Plan als Vorschlag, solange im Programm noch nichts steht (die Räume kommen mit dem Projekt aufs Gerät, also nach dem Aufbau)
  createEffect(() => { const p = imPlan(); if (p) untrack(() => { const l = programm.zeilen(); if (l.length === 1 && !l[0]!.flaeche.trim()) programm.setZeilen([{ ...l[0]!, flaeche: zahlBis(p.flaeche, 3) }]); }); });
  // was noch fehlt, steht ab dem ersten Versuch da und verschwindet beim Ausfüllen
  const [versucht, setVersucht] = createSignal(false), bleibt = () => etwa() && !!klasse() && !jahr().trim(), gueltig = () => { const j = positiveZahl(jahr()); return bleibt() || (!!j && j >= 1000 && j <= 2100); };
  const fehlt = () => (neubau() ? [...programm.fehlt(), ...(positiveZahl(geschosse()) ? [] : ['Geschosse'])] : [...(gueltig() ? [] : ['Baujahr']), ...(positiveZahl(geschosse()) ? [] : ['Geschosse']), ...(positiveZahl(mitWohn() ? wohn() : grund()) ? [] : [mitWohn() ? 'Wohnfläche' : 'Grundfläche'])]);
  const fertig = () => {
    setVersucht(true); if (fehlt().length) return;
    const unterscheidet = (da: Record<string, unknown>, werte: Record<string, Wert>) => Object.fromEntries(Object.entries(werte).filter(([name, x]) => (Array.isArray(da[name]) ? (da[name] as unknown[]).join(',') : da[name] ?? null) !== x));
    if (neubau()) {
      const werte: Record<string, Wert> = { nutzung: art(), geschosszahl: Math.round(positiveZahl(geschosse())!), ...programm.werte() }, da = gebaeude();
      if (da) { const neu = unterscheidet(da.werte, werte); if (Object.keys(neu).length) ausfuehren({ objekt: 'gebaeude', art: 'aendern', objektId: da.id, werte: neu }, 'Flächenprogramm ändern'); }
      else { const id = neueKennung(); ausfuehren({ objekt: 'gebaeude', art: 'anlegen', objektId: id, werte: { projekt, version, name: w.gebaeudeDa().length ? naechsterName('Gebäude', w.gebaeudeDa().map((g) => g.werte.name)) : 'Gebäude', ...werte } }, 'Neubau anlegen'); w.gebaeudeWaehlen(id); }
      onFertig(); return;
    }
    const j = positiveZahl(jahr()), n = Math.round(positiveZahl(geschosse())!), f = positiveZahl(mitWohn() ? wohn() : grund()), gem = planNeu() ? null : volle(), fl = flaeche(); // die Zahl der Planung ist keine über den Bestand
    // was gemessen ist, bleibt am Beleg der Quelle; eine andere Zahl steht als eigene Angabe daneben – wie jede Antwort hier mit dem für das Projekt
    // gewählten Beleg; ist keiner gewählt, wird gefragt
    const eigenes: [string, number, string][] = [...(gem && n !== gem.wert ? [['geschosszahl', n, ''] as [string, number, string]] : []), ...(fl && !mitWohn() && f !== fl.wert ? [[HAUSMASS.grund, f!, 'm²'] as [string, number, string]] : [])];
    const werte: Record<string, Wert> = { nutzung: art(), ...(gem ? {} : { geschosszahl: n }), ...(w.neubau() ? { massnahme: '', programm: '' } : {}), ...(mitWohn() ? { wohnflaeche: f, grundflaeche: null } : fl ? {} : { grundflaeche: f }) }, alter = bleibt() ? klasse() : etwa() ? klasseVon(Math.round(j!)) : Math.round(j!), da = gebaeude();
    if (da) {
      const neu = unterscheidet(da.werte, werte); // wird aus dem Neubau doch ein Haus, das steht, gehen seine Entscheidungen mit
      const hinfaellig = w.neubau() ? w.gespeichert().filter((z) => z.werte.zustand === 'ziel') : [];
      if (Object.keys(neu).length) ausfuehrenMehrere([{ objekt: 'gebaeude', art: 'aendern', objektId: da.id, werte: neu }, ...hinfaellig.map((z): Vorlage => ({ objekt: 'angabe', art: 'loeschen', objektId: z.id }))], 'Angaben zum Gebäude ändern');
      if (eigenes.length) w.mitBeleg((b) => { for (const [eig, x, einheit] of eigenes) setze(eig, x, { ...b, titel: `${NAME[eig]} setzen`, einheit }); });
      if (baujahr() !== String(alter)) setze('baujahr', alter, { ...QUELLE, titel: 'Baujahr setzen', einheit: '' });
    } else {
      const id = neueKennung(), vorhanden = w.belegIm(projekt, QUELLE), beleg = vorhanden ?? neueKennung(), zus = { projekt, version };
      const befehle: Vorlage[] = [{ objekt: 'gebaeude', art: 'anlegen', objektId: id, werte: { ...zus, name: w.gebaeudeDa().length ? naechsterName('Gebäude', w.gebaeudeDa().map((g) => g.werte.name)) : 'Gebäude', ...werte } }, ...(vorhanden ? [] : [{ objekt: 'beleg', art: 'anlegen' as const, objektId: beleg, werte: { projekt, ...QUELLE } }]),
        { objekt: 'angabe', art: 'anlegen', objektId: neueKennung(), werte: { ...zus, gebaeude: id, eigenschaft: 'baujahr', zustand: 'bestand', beleg, ...(typeof alter === 'number' ? { zahl: alter } : { wort: alter }) } }];
      ausfuehrenMehrere(befehle, 'Gebäude anlegen'); w.gebaeudeWaehlen(id);
    }
    onFertig();
  };
  const eingabe = (titel: string, wert: () => string, setzen: (t: string) => void, dazu: string, breite = 90) => <label class="feld as-feld"><span>{titel}</span><input type="text" inputmode="decimal" style={{ width: `${breite}px` }} value={wert()} onInput={(e) => setzen(e.currentTarget.value)} /><small>{dazu}</small></label>;
  return <section class="gw-kasten"><h4>{neubau() ? 'Was soll gebaut werden?' : 'Welches Haus?'}</h4>
    <div class="wahl-chips" role="radiogroup" aria-label="Bestand oder Neubau">
      <button type="button" role="radio" aria-checked={!neubau()} classList={{ aktiv: !neubau() }} onClick={() => umNeubau(false)}>Bestand – das Haus steht</button>
      <button type="button" role="radio" aria-checked={neubau()} classList={{ aktiv: neubau() }} onClick={() => umNeubau(true)}>Neubau – es wird geplant</button>
    </div>
    <div class="fb-zeile"><span class="fb-titel">Gebäudeart</span><div class="wahl-chips" role="radiogroup" aria-label="Gebäudeart"><For each={arten()}>{(o) => <button type="button" role="radio" aria-checked={art() === o.wert} classList={{ aktiv: art() === o.wert }} onClick={() => setArt(o.wert)}>{o.titel}</button>}</For></div></div>
      <Show when={art() !== 'wohnung' && !WOHNBAU.includes(art())}><p class="gw-warn klein-text">{neubau() ? 'Kosten nennt der Assistent im Neubau nur für Ein- und Mehrfamilienhäuser. Für diese Gebäudeart entstehen Geschosse und Größe, die Bauteile sind ein Platzhalter nach dem Muster eines Wohnhauses.' : 'Die Annahmen nach Baujahr stammen aus Erhebungen an Wohngebäuden. Bei dieser Gebäudeart treffen sie seltener zu – prüfe Wandaufbau, Dach und Heizung selbst.'}</p></Show>
      <Show when={!neubau()} fallback={<><Flaechenprogramm e={programm} art={art} /><div class="as-felder">{eingabe('Volle Geschosse', geschosse, setGeschosse, `ohne Dach und Keller${volle() ? ` – ${volle()!.woher}` : ''}`)}</div><Show when={imPlan()}>{(p) => <p class="still-text klein-text">Aus dem Plan: {p().raeume} Räume über dem Keller mit zusammen {zahlBis(p().flaeche, 3)} m² – als Fläche vorgeschlagen. Der Plan gilt für „Geplant“, zum Bestand ist nichts gesagt; deshalb steht hier „Neubau“.</p>}</Show></>}><div class="as-felder">
        <div class="feld as-feld"><span>Baujahr</span><div class="as-zusammen"><input type="text" inputmode="numeric" aria-label="Baujahr" style={{ width: '88px' }} placeholder={etwa() ? klasse() : ''} value={jahr()} onInput={(e) => setJahr(e.currentTarget.value)} />
          <Haken text titel="etwa" wert={etwa()} onWert={setEtwa} /></div><small>{bleibt() ? `gerechnet als ${klasse()}` : etwa() && positiveZahl(jahr()) && positiveZahl(jahr())! <= 2100 ? `gerechnet als ${klasseVon(Math.round(positiveZahl(jahr())!))}` : etwa() ? 'die Baualtersklasse, in der es liegt' : 'das genaue Jahr'}</small></div>
        {eingabe('Volle Geschosse', geschosse, setGeschosse, `ohne Dach und Keller${volle() ? ` – ${volle()!.woher}` : ''}`)}
        <Show when={!mitWohn()} fallback={eingabe('Wohnfläche in m²', wohn, setWohn, 'des ganzen Hauses')}>{eingabe('Grundfläche in m²', grund, setGrund, `je Geschoss, außen gemessen${flaeche() ? ` – ${flaeche()!.woher}` : ''}`)}</Show>
        <button type="button" class="knopf klein as-wechsel" onClick={() => setMitWohn(!mitWohn())}>{mitWohn() ? 'lieber die Grundfläche angeben' : 'ich kenne nur die Wohnfläche'}</button>
      </div></Show>
      <Show when={versucht() && fehlt().length}><p class="feld-fehler" role="alert">Bitte noch angeben: {fehlt().join(', ')}.</p></Show>
      <Show when={darf('bauteil', 'schreiben')}><div class="reihe as-knoepfe">
        <button type="button" class="knopf haupt" onClick={fertig}>{gebaeude() ? 'Übernehmen und weiter' : 'Haus erzeugen'}</button>
        <button type="button" class="knopf" onClick={() => ifcEinlesen(projekt, version)}>Plan einlesen (IFC) …</button>
        <Show when={gebaeude()}><Show when={!neubau()}><button type="button" class="knopf" onClick={() => setLandFenster(true)}>{landZeilen().length ? 'Maße vom Land neu holen …' : 'Maße vom Land holen …'}</button></Show>
          <button type="button" class="knopf" onClick={() => w.gebaeudeWaehlen('neu')}>Weiteres Gebäude …</button></Show></div></Show>
      <p class="still-text klein-text">{neubau() ? 'Mehr wird hier nicht gefragt: Bauweise, Dach, Keller, Fenster und Heizung sind noch nicht entschieden. Bis dahin rechnet das Bauportal mit allen üblichen Wegen des Bauteil-Baukastens und legt dir zuerst vor, was am meisten ändert.' : 'Mehr wird hier nicht gefragt: Dach, Keller, Wandaufbau, Dämmung und Fenster nimmt das Bauportal nach Baujahr und Gebäudeart an – mit Quelle und Trefferchance – und fragt später nur nach dem, was am Ergebnis viel ändert.'}</p>
  </section>;
}
