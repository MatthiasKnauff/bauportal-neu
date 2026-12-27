// Gebäudewissen: was über das Haus bekannt ist – jede Angabe mit den Werten, die der Katalog für Bauzeit und Bauart kennt, und „unbekannt“.
import { For, Show } from 'solid-js';
import { BAUALTER, beheizung } from '../../module/gebaeudewissen/haeufigkeiten';
import { HAUSMASS } from '../../module/gebaeudewissen/haus';

import { Wahl } from '../fensterbau';
import { NAME, WERT, wertText } from '../../module/gebaeudewissen/namen';
import { NACHBARSCHAFT } from '../../module/gebaeudewissen/flaechen';
import { DACH_IM_PLAN, WAND_IM_PLAN } from '../../module/gebaeudewissen/planwand';
import type { WissenRechnung } from './rechnung';
import { zahlFest } from '../../kern/werttext';
import { ausfuehren } from '../unterbau/abgleich';

// Der Bestand der Außenwand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (je Bauart ein Eintrag), die Rechenwerte der
// Baustoffe aus dem Katalog „Baustoffe (Wärmeschutz)“.
const MAUERMASSE = [24, 30, 36.5, 49];   // übliche Wanddicken zum Anklicken, neben denen des Katalogs
const RAUMHOEHEN = [2.3, 2.4, 2.5, 2.6, 2.75, 3, 3.25, 3.5];
const LUFT = [4, 5, 6, 7, 8, 10];
const DREMPEL = [0, 0.3, 0.5, 0.8, 1, 1.25, 1.5, 1.8];
export function Angaben({ w }: { w: WissenRechnung }) {
  const { gebaeude, eigene, wort, baujahr, region, bauart, gedaemmt, zeit, setze, setLandFenster, landZeilen, landWert, groesseAus, landEntfernen, vorOrt, bestand, haeufigkeiten, haeuser, elemente, ausPlan, mitFenster, rahmen, dachOben, daecher, keller, kellerFrage, decken, anlagen, wohnhaus, geschaetzt, umgebung } = w;
  const hausart = () => (['efh', 'mfh'] as const).find((x) => x === gebaeude()?.werte.nutzung), haeuserArt = () => ({ efh: 'Ein-/Zweifamilienhäusern', mfh: 'Mehrfamilienhäusern', '': 'Wohngebäuden' })[hausart() ?? ''];
  const hoch = () => Number(gebaeude()?.werte.raumhoehe) || 0;
  const stoffe = (was: 'dach' | 'decke') => [...new Set((bestand()?.oben?.[was][0]?.optionen ?? []).map((o) => o.w))].map((x): [string, string] => [x, x]);
  return <>
        <section class="gw-kasten"><h4>Was über das Haus bekannt ist</h4>
          <Wahl titel="Baujahr" werte={[...BAUALTER.map((k): [string, string] => [k.name, k.name]), ...(baujahr() && !BAUALTER.some((k) => k.name === baujahr()) ? [[baujahr(), /^\d+$/.test(baujahr()) ? baujahr() : `${baujahr()} (bisherige, gröbere Angabe)`] as [string, string]] : [])]} wert={baujahr()} onWert={(w) => setze('baujahr', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Baujahr setzen' })} />
          <Wahl titel="Landesteil" werte={[['nord', 'Nord (auch NRW)'], ['sued', 'Süd'], ['ost', 'Ost']]} wert={region()} onWert={(w) => setze('landesteil', w, { stufe: 'B', methode: 'angabe', quelle: 'Angabe im Bauportal', titel: 'Landesteil setzen' })} />
          <Show when={umgebung()}>{(u) => <p class="still-text klein-text" data-umgebung>{(() => { const x = u(); return 'grund' in x ? `Umgebung der Baustelle: ${x.grund} Die Heizung ist dann nach der Erhebung des IWU für den Landesteil angenommen.`
            : `Umgebung der Baustelle (Zensus 2022, ${x.fundstelle}): Von ${x.wovon} heizen ${x.anteile.filter(([, a]) => a >= 0.5).map(([k, a]) => `${Math.round(a)} % mit ${k}`).join(', ')}. Daraus folgt, womit dieses Haus wahrscheinlich heizt, bis jemand nachgesehen hat.`; })()}</p>}</Show>
          <Show when={gebaeude()!.werte.nutzung !== 'wohnung'}>
            <div class="fb-zeile"><span class="fb-titel">Maße des Hauses</span><div class="gw-masse">
              <Show when={landZeilen().length} fallback={<><span>{ausPlan() ? 'aus dem eingelesenen Plan' : `geschätzt aus ${groesseAus()} und Geschossen`}</span>
                <button type="button" class="knopf klein" onClick={() => setLandFenster(true)}>Maße vom Land holen …</button></>}>
                <span>Grundfläche {zahlFest(landWert(HAUSMASS.grund) ?? 0)} m², Fassade {zahlFest((landWert(HAUSMASS.fassade) ?? 0) + (landWert(HAUSMASS.giebel) ?? 0))} m², Dach {zahlFest(landWert(HAUSMASS.dach) ?? 0)} m² – 3D-Gebäudemodell des Landes</span>
                <button type="button" class="knopf klein" onClick={() => setLandFenster(true)}>Neu holen …</button><button type="button" class="knopf klein" onClick={landEntfernen}>Entfernen</button>
              </Show></div></div>
          </Show>
          {/* die eine Stelle für die Höhe der Geschosse: Geschosshöhe = Raumhöhe und Decke (gebaeudemodell/schaetzung.ts) */}
          <Show when={!ausPlan()}><Wahl titel="Raumhöhe" werte={[['', 'unbekannt'], ...[...new Set([...RAUMHOEHEN, ...(hoch() ? [hoch()] : [])])].sort((a, b) => a - b).map((m): [string, string] => [String(m), `${zahlFest(m, 2)} m`])]} wert={hoch() ? String(hoch()) : ''}
            onWert={(x) => ausfuehren({ objekt: 'gebaeude', art: 'aendern', objektId: gebaeude()!.id, werte: { raumhoehe: x === '' ? null : Number(x) } }, 'Raumhöhe setzen')} /></Show>
          <For each={[['Zur Außenwand', WAND_IM_PLAN], ['Zum Dach', DACH_IM_PLAN]] as const}>{([wo, eig]) => { const l = () => w.planSagt().filter((x) => eig.includes(x.eigenschaft));
            return <Show when={l().length}><p class="still-text klein-text">{wo} sagt der Plan: {l().map((x) => `${(NAME[x.eigenschaft] ?? x.eigenschaft).replace(/\?$/, '')} ${wertText(x.eigenschaft, x.wert)}`).join(', ')} ({l()[0]!.quelle}). Eine Angabe hier gilt statt dessen, wenn ihr Beleg stärker ist.</p></Show>; }}</For>
          <Wahl titel="Bauart der Außenwand" werte={[['', 'unbekannt'], ['einschalig', 'einschalig'], ['zweischalig', 'zweischalig']]} wert={bauart()} onWert={vorOrt('bauart', 'Bauart der Außenwand setzen')} />
          <For each={(bestand()?.wand[bauart()] ?? []).filter((x) => x.eig)}>{(schicht) => {
            // was der Katalog für diese Bauart und Bauzeit kennt – und was hier schon festgestellt ist, auch wenn es nicht dazugehört
            const ueblich = () => { const u = schicht.optionen.filter((o) => o.ueblich); return u.length ? u : schicht.optionen; };
            const werte = () => [...new Set([...ueblich().map((o) => o.w), ...(wort(schicht.eig!) ? [wort(schicht.eig!)] : [])])];
            const dicke = () => (schicht.eigDicke && eigene(schicht.eigDicke) ? Number(eigene(schicht.eigDicke)!.werte.zahl) : 0);
            const dicken = () => [...new Set([...schicht.optionen.filter((o) => o.w === wort(schicht.eig!)).map((o) => o.d), ...MAUERMASSE, ...(dicke() ? [dicke()] : [])])].sort((x, y) => x - y);
            return (<>
              <Show when={werte().length > 1 || wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eig!] ?? schicht.name} werte={[['', 'unbekannt'], ...werte().map((w): [string, string] => [w, w])]} wert={wort(schicht.eig!)} onWert={vorOrt(schicht.eig!, `${NAME[schicht.eig!] ?? schicht.name} setzen`)} />
              </Show>
              <Show when={schicht.eigDicke && wort(schicht.eig!)}>
                <Wahl titel={NAME[schicht.eigDicke!] ?? 'Dicke'} werte={[['', 'unbekannt'], ...dicken().map((d): [string, string] => [String(d), `${zahlFest(d, Number.isInteger(d) ? 0 : 1)} cm`])]} wert={dicke() ? String(dicke()) : ''}
                  onWert={(w) => vorOrt(schicht.eigDicke!, `${NAME[schicht.eigDicke!] ?? 'Dicke'} setzen`, 'cm')(w === '' ? '' : Number(w))} />
              </Show>
            </>);
          }}</For>
          {/* wonach eine Kerndämmung fragt: wie breit der Zwischenraum ist und ob er trocken ist – festgestellt beim Blick durch ein Bohrloch */}
          <Show when={bauart() === 'zweischalig' && gedaemmt() !== 'ja'}>
            <Wahl titel={NAME.luftschicht_cm!} werte={[['', 'unbekannt'], ['3', 'unter 4 cm'], ...LUFT.map((d): [string, string] => [String(d), `${d} cm`])]} wert={String(Number(eigene('luftschicht_cm')?.werte.zahl) || '')} onWert={(x) => vorOrt('luftschicht_cm', 'Luftschicht setzen', 'cm')(x === '' ? '' : Number(x))} />
            <Wahl titel={NAME.schalen_trocken!} werte={[['', 'unbekannt'], ['ja', 'ja'], ['nein', 'nein, feucht']]} wert={wort('schalen_trocken')} onWert={vorOrt('schalen_trocken', 'Feuchte im Mauerwerk setzen')} />
          </Show>
          <Wahl titel="Außenwand schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={gedaemmt()} onWert={vorOrt('gedaemmt', 'Dämmung im Bestand setzen')} />
          <Show when={mitFenster()}>
            <Wahl titel="Fenster heute: Verglasung" werte={[['', 'unbekannt'], ...Object.keys(bestand()?.fenster ?? {}).map((v): [string, string] => [v, WERT[v] ?? v])]} wert={wort('verglasung')} onWert={vorOrt('verglasung', 'Verglasung der Fenster setzen')} />
            <Wahl titel="Fenster heute: Rahmen" werte={[['', 'unbekannt'], ...rahmen().map((r): [string, string] => [r, r])]} wert={wort('rahmen')} onWert={vorOrt('rahmen', 'Rahmen der Fenster setzen')} />
          </Show>
          {/* woraus Dach und oberste Decke ohne Dämmung bestehen: was der Katalog kennt, auch wenn es in dieser Bauzeit nicht üblich war */}
          <Show when={daecher().some((e) => !e.kalt) && wort('dach_gedaemmt') !== 'ja' && stoffe('dach').length}>
            <Wahl titel={NAME.dachaufbau!} werte={[['', 'unbekannt'], ...stoffe('dach')]} wert={wort('dachaufbau')} onWert={vorOrt('dachaufbau', 'Dach, wie gebaut, setzen')} />
          </Show>
          <Show when={elemente().some((e) => e.art === 'decke_oben')}>
            <Show when={stoffe('decke').length}><Wahl titel={NAME.oberste_decke!} werte={[['', 'unbekannt'], ...stoffe('decke')]} wert={wort('oberste_decke')} onWert={vorOrt('oberste_decke', 'Bauart der obersten Decke setzen')} /></Show>
            <Wahl titel="Oberste Geschossdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('ogd_gedaemmt')} onWert={vorOrt('ogd_gedaemmt', 'Dämmung der obersten Decke setzen')} />
          </Show>
          <Show when={wohnhaus() && !gebaeude()!.werte.nachbarn}>
            <Wahl titel="Nachbarhäuser direkt angebaut" werte={[['', 'unbekannt'], ...NACHBARSCHAFT.map((w): [string, string] => [w, WERT[w]!])]} wert={wort('nachbarn')} onWert={vorOrt('nachbarn', 'Nachbarhäuser setzen')} />
          </Show>
          <Show when={!gebaeude()!.werte.dach_oben}>
            <Wahl titel="Über dem obersten Geschoss" werte={[['', 'unbekannt'], ...['ausgebaut', 'kalt', 'nichts', 'staffel'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('dach_oben')} onWert={vorOrt('dach_oben', 'Dachgeschoss setzen')} />
            <Show when={!wort('dach_oben')}>{(() => { const h = () => beheizung(haeufigkeiten(), 'dachgeschoss', zeit()?.jahr ?? 2000, hausart());
              return <p class="still-text klein-text gw-zeile">{haeuser().length > 1 ? 'Solange das offen ist, werden beide Fälle gerechnet – kaltes Dach und ausgebautes Dachgeschoss, nach ihrer Häufigkeit' : 'Solange das offen ist, fehlen Dach und oberste Geschossdecke im Ergebnis. Zum Vergleich'}: Bei {haeuserArt()}{(zeit()?.jahr ?? 2000) <= 1978 ? ' bis 1978' : ''} ist das Dachgeschoss zu {zahlFest(h().unbeheizt ?? 0)} % unbeheizt, zu {zahlFest(h().teilbeheizt ?? 0)} % teilweise und zu {zahlFest(h().vollbeheizt ?? 0)} % ganz beheizt – Flachdächer zählen dort zu „ganz beheizt“ (IWU, Erhebung 2016, Tabelle 26).</p>; })()}</Show>
          </Show>
          <Show when={kellerFrage()}>
            <Wahl titel="Unter dem Erdgeschoss" werte={[['', 'unbekannt'], ...['keller_kalt', 'keller_warm', 'kein_keller'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('unter_eg')} onWert={vorOrt('unter_eg', 'Keller setzen')} />
            <Show when={!wort('unter_eg')}>{(() => { const h = () => beheizung(haeufigkeiten(), 'keller', zeit()?.jahr ?? 2000, hausart());
              return <p class="still-text klein-text gw-zeile">{haeuser().length > 1 ? 'Solange das offen ist, werden die Fälle nebeneinander gerechnet, nach ihrer Häufigkeit' : 'Solange das offen ist, fehlt die untere Grenze der Hülle im Ergebnis. Zum Vergleich'}: {haeuserArt().replace(/n$/, '')}{(zeit()?.jahr ?? 2000) <= 1978 ? ' bis 1978' : ''} haben zu {zahlFest(h().ohne ?? 0)} % keinen Keller, zu {zahlFest(h().unbeheizt ?? 0)} % einen unbeheizten, zu {zahlFest(h().teilbeheizt ?? 0)} % einen teilweise und zu {zahlFest(h().vollbeheizt ?? 0)} % einen ganz beheizten (IWU, Erhebung 2016, Tabelle 30).</p>; })()}</Show>
          </Show>
          <Show when={wort('unter_eg') === 'keller_warm'}><p class="still-text klein-text gw-zeile">Ein beheizter Keller hat seine eigene Hülle (Kellerwände und Boden) – sie ist noch nicht gerechnet.</p></Show>
          <Show when={elemente().some((e) => e.art === 'boden')}><p class="still-text klein-text gw-zeile">Ohne Keller grenzt der Boden an das Erdreich – gerechnet als Stahlbetonboden. Andere Böden (Ziegel, Holz über einem Hohlraum) stehen noch nicht im Katalog; bei Häusern bis etwa 1918 kann der U-Wert deshalb abweichen.</p></Show>
          <Show when={keller()}>
            <Wahl titel="Bauart der Kellerdecke" werte={[['', 'unbekannt'], ...decken().map((w): [string, string] => [w, w])]} wert={wort('kellerdecke')} onWert={vorOrt('kellerdecke', 'Bauart der Kellerdecke setzen')} />
            <Wahl titel="Kellerdecke schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('kd_gedaemmt')} onWert={vorOrt('kd_gedaemmt', 'Dämmung der Kellerdecke setzen')} />
          </Show>
          <For each={anlagen()}>{({ art, a }) =>
            <Wahl titel={`${a.name} heute`} werte={[['', 'unbekannt'], ...a.heute.map((w): [string, string] => [w, WERT[w]!])]} wert={wort(art)} onWert={vorOrt(art, `${a.name} im Bestand setzen`)} />}</For>
          <Show when={!gebaeude()!.werte.dachform && ['ausgebaut', 'kalt'].includes(dachOben())}>
            <Wahl titel="Dachform" werte={[['', 'unbekannt'], ...['sattel', 'walm', 'pult'].map((w): [string, string] => [w, WERT[w]!])]} wert={wort('dachform')} onWert={vorOrt('dachform', 'Dachform setzen')} />
          </Show>
          <Show when={daecher().some((e) => !e.kalt)}>
            <Wahl titel="Dach schon gedämmt?" werte={[['', 'unbekannt'], ['nein', 'nein'], ['ja', 'ja']]} wert={wort('dach_gedaemmt')} onWert={vorOrt('dach_gedaemmt', 'Dämmung des Dachs setzen')} />
          </Show>
          <Show when={geschaetzt('dachwand')}>
            <Wahl titel={`Drempelhöhe (Wand unter der Dachschräge)${wohnhaus() ? ' – zählt zusammen mit der Dachneigung' : ''}`} werte={[['', 'unbekannt'], ...DREMPEL.map((m): [string, string] => [String(m), m ? `${zahlFest(m, 2)} m` : 'kein Drempel'])]} wert={eigene('drempel_m') ? String(Number(eigene('drempel_m')!.werte.zahl)) : ''}
              onWert={(w) => vorOrt('drempel_m', 'Drempelhöhe setzen', 'm')(w === '' ? '' : Number(w))} />
          </Show>
          <Show when={geschaetzt('dachwand') || geschaetzt('dach')}>
            <Wahl titel="Dachneigung" werte={[['', 'unbekannt'], ...[25, 30, 35, 40, 45, 50].map((n): [string, string] => [String(n), `${n}°`])]} wert={eigene('dachneigung') ? String(Number(eigene('dachneigung')!.werte.zahl)) : ''}
              onWert={(w) => vorOrt('dachneigung', 'Dachneigung setzen', '°')(w === '' ? '' : Number(w))} />
          </Show>
        </section>
  </>;
}
