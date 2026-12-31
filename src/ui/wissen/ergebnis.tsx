// Gebäudewissen: was aus den Angaben folgt – U-Werte, Kosten und Dauer als Spanne, was sich ändert, Schadstoffe, Prüffälle, LV-Entwurf.
import { FASSADENSTOFFE } from '../../module/gebaeudewissen/fassadenstoff';
import { HOEHE } from '../../module/gebaeudewissen/sockel';
import { For, Match, Show, Switch } from 'solid-js';

import { euro0, zahlFest } from '../../kern/werttext';
import { einheitGleich } from '../../kern/einheiten';
import { STUFE } from '../../module/gebaeudewissen/aussagen';
import { vonInnen } from '../../module/gebaeudewissen/dachbau';
import { ANLAGEN } from '../../module/gebaeudewissen/technik';
import { BEFUNDTEILE, befundEigenschaft } from '../../module/gebaeudewissen/schadstoffe';
import { SCHADSTOFFE } from '../../module/gebaeudewissen/schichtarten';
import { LEUTE } from '../../module/bauzeitenplan/arbeiten';
import { VORLAGE_DACHSCHRAEGE, VORLAGE_DAEMMUNG_AB, VORLAGE_FENSTER, VORLAGE_FENSTERAUSBAU, VORLAGE_KELLERDECKE, VORLAGE_RUECKBAU, VORLAGE_WDVS } from '../../module/gebaeudewissen/haus';
import { getroffen } from '../../module/gebaeudewissen/pruefung';
import { spanneAmMarkt } from '../../module/gebaeudewissen/preisstreuung';
import { GEGENTEILE, gegenproben } from '../../module/gebaeudewissen/vergleichswerte';

import { BEFUND_BELEG, SchadstoffKasten, Verdachtzeile } from '../schadstoffe';
import { NAME, nameDer, wertText } from '../../module/gebaeudewissen/namen';
import { QUELLE_FLAECHEN } from '../../module/gebaeudewissen/flaechen';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { AnbauTafel } from './anbau';
import { Teilkosten } from './teile';
import { ALTES_DACH, anbauLesen } from '../../module/gebaeudewissen/anbau';
import { istInnen } from '../../module/gebaeudewissen/innen';
import { Erklaerung } from './erklaerung';
import { InnenErgebnis } from './innen';
import { spanne, type WissenRechnung } from './rechnung';
import { WECHSEL } from '../../module/gebaeudewissen/gefuehrt';
import { appOeffnen } from '../sprung';
import { lebendeMit, sicht } from '../unterbau/abgleich';
import { umrechnungFuer } from '../umrechnung';
import { UeberAlleHaeuser } from './pruefung';
import { WeiterDamit } from './weiter';

const AENDERUNG: Record<string, string> = { bleibt: 'bleibt', neu: 'neu', ersetzt: 'ersetzt', entfaellt: 'entfällt', erneuert: 'erneuern' };
/** „a, b und c“ – leere fallen weg. */
const aufzaehlen = (teile: string[]): string => { const t = teile.filter(Boolean); return t.length > 1 ? `${t.slice(0, -1).join(', ')} und ${t.at(-1)}` : t[0] ?? ''; };
const GENAU: Record<string, string> = { A: 'Standard', B: 'üblich', C: 'stark abhängig' };
/** Was an den Außenwänden kostet – nur daran hängt die Wandfläche. */
const wandkosten = (e: Durchstich) => e.bauteile.filter((b) => b.art === 'aussenwand' || b.art === 'dachwand').reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0);
export function Ergebnis({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  /** Vergleichswerte aus Studien: was das gezeigte Haus kostet neben dem, was andere gemessen haben – gerechnet wird damit nichts. */
  const studien = () => w.preise()?.vergleich, proben = () => { const v = studien(); return v ? gegenproben(e(), v, (stand) => umrechnungFuer(stand, String(w.gebaeude()?.werte.projekt ?? '') || undefined).faktor) : []; };
  const { ziel, setze, landZeilen, anlageVon, groesseAus, preise, aussagen, dachAusPlan, ausPlan, teilplan, fensterAusPlan, ausbau, schraegen, dachWahl, keller, anlagen, neueAnlage, wohnhaus, geschaetzt, ungenutzt, kellerwaende, raumhoehe, verdacht, dachwege, pruefung, teilName, feste, belegZeilen } = w;
  /** Was für das LV noch fehlt: ein Beleg – oder, wo etwas geplant ist (Anbau), eine Entscheidung. Gibt es nur einen Weg, ist nichts zu entscheiden. */
  const zuBelegen = (s: string): string[] => { const [n, ...rest] = s.split(' '), eig = n!.split('.').at(-1)!, geplant = /^ziel_(neu_.+)$/.exec(eig)?.[1]; if (!geplant) return [`${NAME[eig] ?? eig} ${rest.join(' ')}`];
    const x = anbauLesen(geplant), an = w.anbauten().find((t) => t.id === x.teil); return e().offen.some((o) => o.name === n) ? [`${NAME[x.name] ?? x.name}${an ? ` (${an.name})` : ''} ist noch nicht entschieden`] : []; };
  // geplant ist entschieden – oder noch nicht gewählt: Dann steht die Vorgabe des Programms da (ohne Beleg), und die ist keine Entscheidung
  const bekannt = () => feste().filter((x) => x.zustand !== 'ziel'), entschieden = () => feste().filter((x) => x.zustand === 'ziel' && !!x.beleg && x.stufe <= 'B'), festgelegt = (beleg?: string) => belegZeilen().find((b) => b.id === beleg)?.werte.methode === 'entscheidung';
  /** Ändert sich der U-Wert gar nicht, steht er einmal da – was bleibt, sagt der Kasten darunter. */
  const anders = (heute: Durchstich['uZiel'], danach: Durchstich['uZiel']) => { const t = (b: Durchstich['uZiel']) => spanne(b, (n) => zahlFest(n, 2)); return t(heute) !== t(danach); };
  // was sich ändert, je Bauteil ein Kasten; was bleibt, zusammen in einer Zeile – eine Anlage steht nur da, wenn sich an ihr etwas ändert
  const geaendert = () => e().aenderungen.filter((x) => x.vergleich.bauteil !== 'bleibt'), bleibend = () => e().aenderungen.filter((x) => x.vergleich.bauteil === 'bleibt' && !anlageVon(x.bauteil) && !(w.aufstockung() && (x.bauteil === 'Dach' || x.ort === ALTES_DACH)));
  const wo = (x: Durchstich['aenderungen'][number]) => (x.ort ? `${x.bauteil} (${x.ort})` : e().aenderungen.some((y) => y.bauteil === x.bauteil && y.ort) ? `${x.bauteil} am übrigen Haus` : x.bauteil);
  /** Der Sockel zur neuen Fassadendämmung, über alle Wände im Erdgeschoss – und wie dick die Fassade wird. */
  const sockel = () => { const l = e().bauteile.flatMap((b) => (b.sockel ? [b.sockel] : [])); return l.length ? { m2: l.reduce((x, s) => x + s.m2, 0), ab: l.reduce((x, s) => x + s.ab, 0) } : null; };
  const neueDaemmung = () => Number(w.ziel()) || 0, geneigtesDach = () => !w.aufstockung() && ['sattel', 'walm', 'pult'].includes(w.dachform()) && w.dachWahl() !== 'aussen';
  /** Bauteile, an denen die Planung einen anderen Aufbau zeigt als der Bestandsplan (Leistungen „bauteil:…“ des Servers). */
  const ausDerPlanung = () => [...new Set(lebendeMit('leistung', 'version', w.version()).flatMap((l) => { const k = String(l.werte.kennung ?? ''), b = k.startsWith(WECHSEL) ? sicht.bauteil?.[k.slice(WECHSEL.length).split(':')[0]!] : undefined; return b && !b.geloescht ? [`„${String(b.werte.name ?? 'Bauteil')}“`] : []; }))].sort((a, b) => a.localeCompare(b, 'de'));
  /** Über der obersten Decke wird es geplant warm: ausgebautes Dachgeschoss oder neue Geschosse. */
  const imHaus = () => ausbau() || !!w.aufstockung();
  /** Nur in den Räumen wird etwas neu: Der Vergleich der Wege fürs Dach gehört nicht hierher. */
  const nurInnen = () => !geaendert().length && e().bauteile.some((b) => istInnen(b.element));
  return <>
          <section class="gw-kasten"><h4>Ergebnis <span class="still-text klein-text">{zahlFest(e().varianten)} plausible Gebäude durchgerechnet{e().abgedeckt < 0.995 ? ` (decken ${zahlFest(e().abgedeckt * 100)} % ab)` : ''} · Spanne = 10 bis 90 %</span></h4>
            {/* Entscheidung von Matthias, 23.12.2026: Für geschätzte Maße gibt es noch keine belegte Zahl – das steht am Ergebnis, sonst wirkte die Spanne genauer, als sie ist */}
            <p class="still-text klein-text gw-masshinweis"><Show when={ausPlan() || dachAusPlan()} fallback={landZeilen().length ? '' : `${wohnhaus() ? `Die Flächen von Wand, Fenstern, Dach, Decke und Boden folgen aus ${groesseAus()}, Geschossen und Nachbarhäusern – nach ${QUELLE_FLAECHEN}, Stufe C. Wie viele Nachbarhäuser angrenzen, ist in den Spannen enthalten, der übrige` : `Die Flächen von Wand und Dach sind aus ${groesseAus()} und Geschossen nach eigenen Richtwerten geschätzt (Stufe D). Ihr`} Spielraum noch nicht – die wahre Spanne ist weiter.`}>
              Gerechnet wird mit {aufzaehlen([ausPlan() ? `${ausPlan()} ${ausPlan() === 1 ? 'Außenwand' : 'Außenwänden'}` : '', fensterAusPlan() ? `${fensterAusPlan()} Fenster${fensterAusPlan() === 1 ? '' : 'n'}` : '', dachAusPlan() ? `${dachAusPlan()} ${dachAusPlan() === 1 ? 'Dachfläche (mit Überstand)' : 'Dachflächen (mit Überstand)'}` : ''])} aus dem Gebäudemodell (Plan) – ihre Flächen lösen die Schätzung ab{teilplan() ? '; wo der Plan nur einen Teil des Geschosses zeigt, bleibt der Rest geschätzt' : ''}.
              <Show when={['aussenwand', 'dachwand', 'dach', 'decke_oben'].some(geschaetzt)}>{' '}Geschätzt {(() => { const g = [geschaetzt('aussenwand') || geschaetzt('dachwand') ? 'Außenwände, die der Plan nicht zeigt' : '', geschaetzt('dach') ? 'das Dach' : '', geschaetzt('decke_oben') ? 'die oberste Geschossdecke' : ''].filter(Boolean);
                return `${g.length > 1 || geschaetzt('aussenwand') || geschaetzt('dachwand') ? 'bleiben' : 'bleibt'} ${aufzaehlen(g)}`; })()}; ihr Spielraum ist in den Spannen noch nicht enthalten.</Show></Show>
              <Show when={landZeilen().length}>{' '}{ausPlan() || dachAusPlan() ? 'Was der Plan nicht zeigt, kommt' : 'Die Flächen von Fassade, Dach, Decke und Boden kommen'} aus dem 3D-Gebäudemodell des Landes: der Umriss aus dem Liegenschaftskataster, die Höhen auf etwa 1 m genau. Wie viel der Fassade Fenster sind, bleibt geschätzt. Dieser Spielraum ist in den Spannen noch nicht enthalten.</Show>
              <Show when={kellerwaende() > 0}>{' '}{kellerwaende() === 1 ? 'Eine Außenwand steht' : `${kellerwaende()} Außenwände stehen`} im Keller – hier zählen die Wände der Geschosse darüber.</Show>
              <Show when={ungenutzt() > 0}>{' '}{ungenutzt()} {ungenutzt() === 1 ? 'Außenwand' : 'Außenwände'} im Gebäudemodell {ungenutzt() === 1 ? 'zählt' : 'zählen'} hier nicht: Es fehlt {ungenutzt() === 1 ? 'ihre' : 'eine'} Fläche oder deren Beleg, oder das Haus hat {ungenutzt() === 1 ? 'ihr' : 'ein'} Geschoss nicht.</Show></p>
            <div class="gw-zahlen">
              <div><span class="still-text klein-text">U-Wert heute</span><b>{spanne(e().uBestand, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K{e().uAmtlich != null ? ` · amtlich pauschal ${zahlFest(e().uAmtlich!, 2)}` : ''}</span></div>
              <Show when={anders(e().uBestand, e().uZiel)}><div><span class="still-text klein-text">U-Wert danach</span><b>{spanne(e().uZiel, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K</span></div></Show>
              <Show when={e().uFensterBestand}>
                <div><span class="still-text klein-text">Fenster heute</span><b>{spanne(e().uFensterBestand, (n) => zahlFest(n, 1))}</b><span class="klein-text">W/m²K · amtlich pauschal</span></div>
                <Show when={anders(e().uFensterBestand, e().uFensterZiel)}><div><span class="still-text klein-text">Fenster danach</span><b>{spanne(e().uFensterZiel, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K</span></div></Show>
              </Show>
              <Show when={e().uDachZiel}>
                <div><span class="still-text klein-text">Dach heute</span><b>{e().uDachBestand ? spanne(e().uDachBestand, (n) => zahlFest(n, 2)) : '–'}</b><span class="klein-text">{e().uDachBestand ? 'W/m²K' : 'Dachraum unbeheizt'}</span></div>
                <Show when={anders(e().uDachBestand, e().uDachZiel)}><div><span class="still-text klein-text">Dach danach</span><b>{spanne(e().uDachZiel, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K</span></div></Show>
              </Show>
              <Show when={e().uDeckeBestand}>
                <div><span class="still-text klein-text">Oberste Decke heute</span><b>{spanne(e().uDeckeBestand, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K</span></div>
                <Show when={imHaus() || anders(e().uDeckeBestand, e().uDeckeZiel)}><div><span class="still-text klein-text">Oberste Decke danach</span><b>{imHaus() ? '–' : spanne(e().uDeckeZiel, (n) => zahlFest(n, 2))}</b><span class="klein-text">{imHaus() ? 'liegt im beheizten Haus' : 'W/m²K'}</span></div></Show>
              </Show>
              <Show when={e().uUntenBestand}>
                <div><span class="still-text klein-text">{keller() ? 'Kellerdecke' : 'Boden'} heute</span><b>{spanne(e().uUntenBestand, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K · amtlich pauschal</span></div>
                <Show when={keller() && anders(e().uUntenBestand, e().uUntenZiel)}><div><span class="still-text klein-text">Kellerdecke danach</span><b>{spanne(e().uUntenZiel, (n) => zahlFest(n, 2))}</b><span class="klein-text">W/m²K</span></div></Show>
              </Show>
              <For each={anlagen()}>{({ art, a }) => <Show when={e().bestand[art]}>{(h) => <div><span class="still-text klein-text">{a.name} heute</span><b>{h().moeglich[0]!.text}</b><span class="klein-text">{h().moeglich.length > 1 ? `angenommen, trifft zu ${zahlFest(h().moeglich[0]!.gewicht * 100)} % zu` : 'festgestellt'}</span></div>}</Show>}</For>
              <Show when={e().kosten?.mitte} fallback={<div><span class="still-text klein-text">Kosten und Dauer</span><b>–</b><span class="klein-text">es ist noch nichts geplant (Schritt 3)</span></div>}>
                <div><span class="still-text klein-text">Kosten netto</span><b>{spanne(e().kostenMarkt, euro0)}</b><span class="klein-text">mittel {euro0(e().kosten?.mitte)}</span></div>
                <div><span class="still-text klein-text">Dauer ({LEUTE} Leute)</span><b>{spanne(e().tage, (n) => zahlFest(Math.ceil(n)))}</b><span class="klein-text">Arbeitstage</span></div>
              </Show>
            </div>
            {/* Bestandsplan und Planung am selben Bauteil (26.12.2026): Das rechnet der Server als Leistung – hier fehlt es, und das steht da */}
            <Show when={ausDerPlanung().length}><p class="gw-warn klein-text">Die Planung ändert auch den Aufbau von {aufzaehlen(ausDerPlanung().length > 4 ? [...ausDerPlanung().slice(0, 3), `${ausDerPlanung().length - 3} weiteren Bauteilen`] : ausDerPlanung())}. Rückbau und Herstellen dafür stehen unter „Vergleich“ und zählen in Kosten, Ausschreibung und Terminplan – in den Zahlen hier fehlen sie.{' '}
              <button type="button" class="knopf klein still" onClick={() => appOeffnen('gebaeudemodell', 'vergleich')}>Zum Vergleich</button></p></Show>
            <Show when={!preise()?.markt}><p class="gw-warn klein-text">Der Katalog „Streuung der Angebotspreise“ ist auf diesem Server nicht eingespielt (Verwaltung → Updates → Einspielen) – ohne ihn gibt es keine Spanne der Kosten.</p></Show>
            <Show when={e().kosten && e().kostenMarkt && e().kosten!.mitte > 0 && preise()?.markt}>{(m) => <>
              <p class="klein-text gw-zeile"><b>Woher die Spanne kommt</b> (um den mittleren Wert {euro0(e().kosten!.mitte)}):</p>
              <p class="klein-text gw-zeile">Bestand offen: {euro0(e().kosten!.von) === euro0(e().kosten!.bis) ? 'nichts, was diese Kosten ändert' : `${euro0(e().kosten!.von)} bis ${euro0(e().kosten!.bis)}`}<br />
                Preis am Markt: {spanneAmMarkt(m()).map((f) => euro0(e().kosten!.mitte * f)).join(' bis ')} <span class="still-text">– so weit streuen die Summen eines Gewerks um das mittlere Angebot ({m().quelle})</span><br />
                <Show when={wandkosten(e())}>{(x) => <>Menge: je 10 % Wandfläche rund {euro0(x() * 0.1)} <span class="still-text">{geschaetzt('aussenwand') || geschaetzt('dachwand') ? '– die Wandfläche ist geschätzt (Stufe C); wie weit sie streut, ist noch nicht bestimmt' : '– die Wandflächen kommen aus dem Plan'}</span></>}</Show></p>
              <p class="still-text klein-text">Die Spanne tief/hoch der Baudaten ist je Genauigkeitsklasse vergeben, keine gemessene Wahrscheinlichkeit – deshalb rechnet die Spanne oben mit den gemessenen Angeboten.
                Ob der Katalogpreis selbst in der Mitte der Angebote liegt, ist noch nicht geprüft.{m().guenstigstes ? ` Das günstigste Angebot lag im Mittel ${zahlFest((1 - m().guenstigstes!) * 100)} % unter dem mittleren.` : ''}</p>
            </>}</Show>
            <Show when={proben().length}><p class="klein-text gw-zeile"><b>Gegenprobe</b> <span class="still-text">– was andere gemessen haben, rechnet hier nicht mit:</span></p>
              <For each={proben()}>{(x) => <p class="klein-text gw-zeile">{GEGENTEILE[x.bauteil]}, {zahlFest(x.cm)} cm: hier {euro0(x.hier)} je m² ohne den Rückbau, dort {euro0(x.dort)} je m² <span class="still-text">(netto, auf heute und die Region umgerechnet; {x.quelle}). {x.hinweis}</span></p>}</For></Show>
            <Show when={e().tage && e().tage!.bis > 0 && studien()?.dauer}>{(d) => <p class="still-text klein-text">Die Dauer nennt nur, was am Bestand offen ist. Auf Baustellen dauerten 80 % der Vorgänge zwischen dem {zahlFest(d().von, 2)}- und dem {zahlFest(d().bis, 2)}-Fachen der geplanten Zeit ({d().quelle}).</p>}</Show>
          </section>
          <Erklaerung w={w} e={e} />
          <InnenErgebnis e={e} />
          <Teilkosten w={w} e={e} />
          <AnbauTafel w={w} e={e} fehlt />
          <Show when={e().luecken.length}><p class="gw-warn klein-text">{e().nichtRechenbar > 0 ? `Nicht alle möglichen Gebäude ließen sich rechnen (${zahlFest(e().nichtRechenbar * 100, 1)} % fehlen in der Spanne): ` : 'Was dem Katalog für dieses Ergebnis fehlt: '}{e().luecken.join('; ')}.</p></Show>
          <Show when={e().ohnePreis.length}><p class="gw-warn klein-text">In der Positionsdatenbank fehlen Nummern, die diese Rechnung braucht: {e().ohnePreis.join(', ')} – damit lässt sich das Ergebnis nicht rechnen.</p></Show>
          <For each={geaendert()}>{(x) => (
            <section class="gw-kasten"><h4>Was sich ändert – {x.bauteil}{x.ort ? ` · ${x.ort}` : ''} <span class="still-text klein-text">{x.bauteil === 'Fenster' ? 'je m² Fenster' : x.bauteil === 'Kellerdecke' || x.bauteil === 'Bodenplatte' ? 'von oben nach unten' : anlageVon(x.bauteil) ? 'eine Anlage für das Haus' : 'von außen nach innen'} · wahrscheinlichstes Gebäude</span></h4>
                <For each={x.vergleich.schichten}>{(s) => (
                  <p class="gw-zeile"><span class={`gw-aend gw-${s.aenderung}`}>{AENDERUNG[s.aenderung]}</span> <b>{s.schicht}</b> {s.aenderung === 'ersetzt' ? `${s.bestand} → ${s.ziel}` : s.ziel || s.bestand}
                    <Show when={s.wegen}> <span class="still-text klein-text">wegen {s.wegen}</span></Show>
                    <Show when={s.leisten.length}> <span class="still-text klein-text">{s.leisten.map(([code, faktor]) => { const q = preise()?.je.get(code); return `${q?.kurz ?? code}${faktor !== 1 ? ` (${zahlFest(faktor, Number.isInteger(faktor) ? 0 : 2)} ${q?.einheit ?? ''}${anlageVon(x.bauteil) ? '' : ' je m²'})` : ''}`; }).join(' · ')}</span></Show>
                    <Show when={s.aenderung === 'neu' && !s.leisten.length}> <span class="still-text klein-text">ohne eigene Position</span></Show>
                    <Show when={s.rueckbau}> <span class="still-text klein-text">{s.aenderung === 'ersetzt' ? '· das Alte ' : ''}{x.bauteil === 'Fenster' ? 'wird ausgebaut' : 'wird zurückgebaut'}</span></Show></p>)}</For>
                {/* woher es kommt, steht je Bauteil einmal da – auch wenn mehrere Orte ein eigenes Ziel haben */}
                <Show when={e().aenderungen.find((y) => y.bauteil === x.bauteil && y.vergleich.bauteil !== 'bleibt') === x}>
                <Switch>
                <Match when={x.bauteil === 'Außenwand'}>
                <Show when={(e().wahrscheinlichste?.teile ?? []).some((t) => t.art === 'rueckbau')}>
                  <p class="klein-text gw-zeile"><b>Rückbau</b> nach der Vorlage „Rückbau WDVS/Fassade“: {[...new Set((e().wahrscheinlichste?.teile ?? []).filter((t) => t.art === 'rueckbau').map((t) => t.preis.kurz))].join(' · ')}</p></Show>
                <p class="still-text klein-text">Was zu leisten ist, ergibt sich aus dem Unterschied zwischen Bestand und Ziel. Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ (Kataloge → Bestandsaufbauten): was in der Bauzeit üblich war – welcher Stein es ist, bleibt offen, bis jemand nachgesehen hat. Die neuen Schichten und ihre Positionen kommen aus der Bauteilvorlage {FASSADENSTOFFE[w.fassadenstoff()]?.vorlage ?? VORLAGE_WDVS} (Dämmstoff: {w.fassadenstoffText()}), der Rückbau aus {VORLAGE_RUECKBAU} „Rückbau WDVS/Fassade“ des Katalogs.
                  Gerüst, Fensterbänke und Leibungen rechnen mit festen Positionen. Die Leibungen der Fenster werden seitlich und oben 3 cm stark gedämmt und nach Länge gerechnet.</p>
                <Show when={sockel()}>{(s) => <p class="klein-text gw-zeile"><b>Sockel</b>: {zahlFest(s().m2, 1)} m² mitgerechnet ({zahlFest(s().m2 / HOEHE, 1)} m Wandlänge × 60 cm, angenommen) – {s().ab > 0 ? 'von der Fassadendämmung abgezogen, weil er am Fuß der Wand liegt' : 'zusätzlich, weil er unter der Fassade über dem Keller liegt'}. Abschalten lässt er sich in Schritt 3.</p>}</Show>
                <Show when={neueDaemmung() && geneigtesDach()}><p class="klein-text gw-zeile"><b>Dachüberstand</b>: Die Wand wird außen {zahlFest(neueDaemmung())} cm dicker. Ob der Dachüberstand dafür reicht, ist nicht bekannt – eine Verlängerung ist in den Kosten nicht enthalten.</p></Show>
                </Match>
                <Match when={x.bauteil === 'Dach'}>
                  <Show when={ausbau()}><p class="klein-text gw-zeile"><b>Raumhöhe</b>: {raumhoehe()}</p></Show>
                  <Show when={(e().bauteile.find((b) => b.art === 'dach')?.rueckbau ?? []).length}>
                    <p class="klein-text gw-zeile"><b>Rückbau</b>: {(e().bauteile.find((b) => b.art === 'dach')?.rueckbau ?? []).flatMap((r) => r.teile.map(([code]) => preise()?.je.get(code)?.kurz ?? code)).join(' · ')}</p></Show>
                  <p class="still-text klein-text"><Show when={vonInnen(preise()?.vorlagen?.dachschraege, dachWahl() || 'innen') && dachWahl() !== 'aussen'}>Dämmung, Dampfbremse, Unterkonstruktion und Bekleidung sind eine Position der Bauteilvorlage {VORLAGE_DACHSCHRAEGE} „Dachausbau Schräge kompakt“, dazu ihre Anschlüsse und der Anstrich. </Show>Gerechnet ist die ganze Dachfläche; der Sparrenanteil ist mit 12 % angenommen.
                    <Show when={ausbau()}>{' '}Giebel und Drempel gehören dann zur beheizten Hülle – eine neue Dämmung der Außenwand reicht deshalb bis unter das Dach. Nicht enthalten: Boden, Innenwände, Treppe, Dachflächenfenster, Bad, Heizung und Elektro des neuen Geschosses – sie kommen über seine Räume (Nach Raum → Hinzufügen). Ob die Raumhöhe reicht, Rettungsweg und Genehmigung prüft die Rechnung nicht.</Show></p>
                </Match>
                <Match when={x.bauteil === 'Kellerdecke'}>
                  <Show when={(e().bauteile.find((b) => b.art === 'kellerdecke')?.rueckbau ?? []).length}>
                    <p class="klein-text gw-zeile"><b>Rückbau</b> nach der Vorlage {VORLAGE_DAEMMUNG_AB} „Dämmung ausbauen“: {(e().bauteile.find((b) => b.art === 'kellerdecke')?.rueckbau ?? []).flatMap((r) => r.teile.map(([code]) => preise()?.je.get(code)?.kurz ?? code)).join(' · ')}</p></Show>
                  <p class="still-text klein-text">Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“ – gerechnet wird mit dem amtlichen Pauschalwert der ganzen Decke, weil ihre Schichten nicht bekannt sind. Die neue Dämmung kommt aus der Bauteilvorlage {VORLAGE_KELLERDECKE} „Kellerdeckendämmung“. Leitungen unter der Decke, die lichte Höhe danach und Türstürze prüft die Rechnung nicht.</p>
                </Match>
                <Match when={x.bauteil === 'Heizung'}>
                  <p class="klein-text gw-zeile"><b>Rückbau</b>: {(e().bauteile.find((b) => b.art === 'heizung')?.rueckbau ?? []).map((r) => r.variante).join(' · ')}</p>
                  <p class="still-text klein-text">Womit heute geheizt wird, ist angenommen, bis jemand nachgesehen hat – nach dem Zensus 2022 für die Umgebung der Baustelle (Energieträger im Quadratkilometer), auf die Wärmeerzeuger verteilt nach der Erhebung des IWU von 2016; ohne Umgebung nach der Erhebung allein, für Baualter, Landesteil und Hausart zusammengerechnet. Die neue Anlage kommt aus der Bauteilvorlage {ANLAGEN.heizung.vorlagen[neueAnlage('heizung')]} des Baukastens, je Schicht die übliche Variante. Die Leistung gehört aus einer Heizlastberechnung; ohne Wahl rechnet die erste übliche.
                    Nicht enthalten sind Heizkörper, Fußbodenheizung und Leitungen im Haus. Ob die Anlage im Bestand zulässig, förderfähig und schalltechnisch möglich ist, prüft die Rechnung nicht.</p>
                </Match>
                <Match when={anlageVon(x.bauteil)}>{(art) =>
                  <p class="still-text klein-text">Ob es heute {({ lueftung: 'eine Lüftungsanlage', solarthermie: 'eine Solarthermie', photovoltaik: 'eine Photovoltaik' } as Record<string, string>)[art()]} gibt, ist angenommen, bis jemand nachgesehen hat – nach der Erhebung des IWU von 2016 für Wohngebäude, die Merkmale zusammengerechnet, als wirkten sie unabhängig. Die neue Anlage kommt aus der Bauteilvorlage {ANLAGEN[art()].vorlagen[neueAnlage(art())]} des Baukastens{ANLAGEN[art()].jeWohnung ? ', einmal je Wohnung' : ''}; ohne Wahl gilt die erste übliche Variante.
                    {art() === 'lueftung' ? ' Einzelne Lüfter und Abluft in Bad oder Küche kommen über den Raum (Nach Raum → Hinzufügen). Ob ein Lüftungskonzept nötig ist, prüft die Rechnung nicht.' : ' Statik des Dachs, Ausrichtung, Verschattung und Ertrag prüft die Rechnung nicht.'}</p>}
                </Match>
                <Match when={x.bauteil === 'Fenster'}>
                  <p class="klein-text gw-zeile"><b>Ausbau</b> nach der Vorlage „Fenster ausbauen“: {(e().bauteile.find((b) => b.art === 'fenster' && b.rueckbau?.length)?.rueckbau ?? []).flatMap((r) => r.teile.map(([code, faktor]) => { const q = preise()?.je.get(code); return `${q?.kurz ?? code} (${zahlFest(faktor, 2)} ${q?.einheit ?? ''} je m²)`; })).join(' · ')}</p>
                  <p class="still-text klein-text">Der Bestand kommt aus dem Katalog „Bestandsaufbauten nach Baualter“, sein U-Wert ist der amtliche Pauschalwert für Baujahr und Rahmen. Einbau, Leibung und Fensterbank kommen aus der Bauteilvorlage {VORLAGE_FENSTER} „Fenstertausch Bestand“, der Ausbau aus {VORLAGE_FENSTERAUSBAU} „Fenster ausbauen“.
                    Die Vorlage gilt für ein Fenster von {zahlFest(1.75, 2)} m² und ist auf die Fensterfläche umgerechnet. {Number(ziel()) > 0 ? 'Die Fensterbänke außen bringt die neue Dämmung mit – hier zählen sie nicht noch einmal.' : 'Bleibt eine vorhandene Dämmung an der Wand, kommt der Anschluss daran dazu – er ist hier nicht enthalten.'} Zu Lüftungskonzept und Denkmalschutz sagt die Rechnung nichts.</p>
                </Match>
                </Switch>
                </Show>
            </section>)}</For>
          <Show when={bleibend().length}><section class="gw-kasten"><h4>Was bleibt <span class="still-text klein-text">hier ist keine Maßnahme gewählt</span></h4><p class="gw-zeile">{aufzaehlen(bleibend().map(wo))}</p></section></Show>
          <Show when={verdacht().length}><SchadstoffKasten funde={<For each={(studien()?.funde ?? []).filter((f) => verdacht().some((x) => x.schadstoff === f.schadstoff))}>{(f) => <>Zum Vergleich: {SCHADSTOFFE[f.schadstoff as keyof typeof SCHADSTOFFE]} fand sich in {zahlFest(f.anteil)} % der Gebäude ({f.gilt}; {f.quelle}). {f.hinweis} </>}</For>} geprueft="Geprüft wird nur, was an Außenwand, Dach und Kellerdecke zurückgebaut wird – was in den Räumen zurückgebaut wird, steht in „Maßnahmen“; die Technik und was sonst im Haus sein kann, prüft niemand."
            zeilen={<For each={verdacht()}>{(x) => <Verdachtzeile titel={BEFUNDTEILE[x.teil]} x={x} onBefund={(w) => setze(befundEigenschaft(x.teil, x.schadstoff), w, { ...BEFUND_BELEG, titel: `Befund ${SCHADSTOFFE[x.schadstoff]} setzen` })} />}</For>} /></Show>
          <Show when={!nurInnen() && !w.aufstockung() && dachwege()}>{(wege) => (
            <section class="gw-kasten"><h4>Dach dämmen – die beiden Wege im Vergleich <span class="still-text klein-text">Mehrkosten gegenüber „Dach bleibt"</span></h4>
              <For each={wege()}>{(w) => <p class="gw-zeile"><b>{w.titel}</b>: rund {euro0(w.mehr)} <span class="klein-text">({euro0(w.von)} bis {euro0(w.bis)}) · U-Wert danach {spanne(w.u, (n) => zahlFest(n, 2))} W/m²K · {zahlFest(Math.ceil(w.tage))} Arbeitstage</span> {dachWahl() && (w.wie === 'aussen') === (dachWahl() === 'aussen') ? <b class="gw-gut klein-text">gewählt</b>
                : <button type="button" class="knopf klein" onClick={() => setze('dach_verfahren', w.wie === 'innen' ? schraegen()[0]?.wert ?? 'innen' : w.wie, { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung', titel: 'Verfahren für das Dach wählen' })}>Diesen Weg nehmen</button>}</p>}</For>
              <p class="still-text klein-text">Gerechnet auf der ganzen Dachfläche. Von innen bleibt der Sparren als Wärmebrücke und die Räume sind während der Arbeit nicht nutzbar; von außen kommt eine neue Deckung dazu. Anschlüsse, Gauben, Dachfenster und Dachrinnen sind nicht enthalten.</p>
            </section>)}</Show>
          {/* zwei Listen (Entscheidung von Matthias, 24.12.2026): Was über das Haus bekannt ist, hat eine Belegstufe – was entschieden ist, ist festgelegt */}
          <section class="gw-kasten" aria-label="Was wir über das Haus wissen"><h4>Was wir über das Haus wissen <span class="still-text klein-text">A gemessen · B aus Unterlagen · C aus Regeln abgeleitet · D geschätzt</span></h4>
            <For each={aussagen()?.elemente ?? []}>{(el) => (<Show when={bekannt().some((x) => x.element === el.id)}>
              <p class="gw-zeile klein-text"><b>{el.name}</b></p>
              <For each={bekannt().filter((x) => x.element === el.id)}>{(x) => <p class="gw-zeile"><span class={`gw-stufe gw-${x.stufe}`} title={STUFE[x.stufe]}>{x.stufe}</span> {nameDer(x.eigenschaft, x.zustand)}: <b>{wertText(x.eigenschaft, x.wert)}</b> <span class="still-text klein-text">{x.quelle}</span></p>}</For>
            </Show>)}</For>
          </section>
          <section class="gw-kasten" aria-label="Was du entschieden hast"><h4>Was du entschieden hast</h4>
            <For each={entschieden()} fallback={<p class="still-text klein-text">Noch nichts – was neu werden soll, wählst du in Schritt 3.</p>}>{(x) => <p class="gw-zeile">{teilName(x.element)}{nameDer(x.eigenschaft, 'ziel').replace(/ \(Ziel\)$/, '')}: <b>{x.eigenschaft === 'daemmung_cm' && !x.wert ? 'keine' : wertText(x.eigenschaft, x.wert)}</b> <span class="still-text klein-text">{festgelegt(x.beleg) ? 'festgelegt' : x.quelle}</span></p>}</For>
            <Show when={w.anbauten().length || e().bauteile.some((b) => istInnen(b.element))}><p class="still-text klein-text">Was innen und am Anbau gebaut wird, steht oben in seinem eigenen Kasten.</p></Show>
          </section>
          <Show when={pruefung().length}>
            <section class="gw-kasten"><h4>Angenommen und festgestellt <span class="still-text klein-text">{(() => { const mit = pruefung().filter((x) => getroffen(x) !== null), gut = mit.filter((x) => getroffen(x)).length; return mit.length ? `${gut} von ${mit.length} ${mit.length === 1 ? 'Annahme' : 'Annahmen'} ${gut === 1 || mit.length === 1 ? 'traf' : 'trafen'} zu` : ''; })()}</span></h4>
              <For each={pruefung()}>{(x) => <p class="gw-zeile"><span class={`gw-stufe gw-${x.belegt.stufe}`} title={STUFE[x.belegt.stufe]}>{x.belegt.stufe}</span> {teilName(x.element)}{NAME[x.eigenschaft] ?? x.eigenschaft}: <b>{wertText(x.eigenschaft, x.belegt.wert)}</b> <span class="still-text klein-text">{x.wort ? (getroffen(x) ? `angenommen mit ${zahlFest(x.wort.chance * 100)} % – das Wahrscheinlichste` : `angenommen mit ${zahlFest(x.wort.chance * 100)} %, wahrscheinlicher schien: ${wertText(x.eigenschaft, x.wort.erwartet)} (${zahlFest(x.wort.chanceErwartet * 100)} %)`)
                : x.zahl ? `angenommen ${wertText(x.eigenschaft, x.zahl.von)} bis ${wertText(x.eigenschaft, x.zahl.bis)} – ${x.zahl.drin ? 'liegt darin' : 'liegt nicht darin'}` : x.schaetzung ? `geschätzt ${wertText(x.eigenschaft, x.schaetzung.wert)} (${x.schaetzung.abweichung > 0 ? '+' : ''}${zahlFest(x.schaetzung.abweichung * 100)} %)` : ''} · {x.quelle}</span></p>}</For>
              <p class="still-text klein-text">Jede festgestellte Angabe prüft die Annahme, die vorher galt. Ein einzelnes Haus sagt wenig – erst über viele Häuser zeigt sich, ob die Häufigkeiten stimmen und wie weit die geschätzten Flächen streuen.</p>
              <UeberAlleHaeuser />
            </section>
          </Show>
          <section class="gw-kasten"><h4>LV-Entwurf <span class={e().lv.verbindlich ? 'gw-gut klein-text' : 'gw-warn klein-text'}>{e().lv.verbindlich ? 'Grundlagen belegt' : 'nur Entwurf – noch nicht ausschreibungsreif'}</span></h4>
            <Show when={e().lv.amBauteil.length} fallback={<p class="still-text klein-text">Ohne Maßnahme keine Positionen.</p>}>
              {/* mit Innenausbau oder Anbau sind es schnell hundert: Dann steht die Liste zugeklappt */}
              <details class="as-weitere" open={e().lv.amBauteil.length <= 60}><summary>{e().lv.amBauteil.length} Positionen</summary>
              <For each={e().lv.amBauteil}>{(q) => <p class="gw-zeile">{zahlFest(q.menge, 1)} {einheitGleich(q.einheit)} · {q.kurz} <span class="still-text klein-text">{q.code}{(() => { const k = preise()?.je.get(q.code); return k ? ` · ${zahlFest(k.von, 2)} / ${zahlFest(k.mittel, 2)} / ${zahlFest(k.bis, 2)} € · Genauigkeit ${k.genauigkeit}${GENAU[k.genauigkeit] ? ` (${GENAU[k.genauigkeit]})` : ''}` : ''; })()}</span></p>}</For>
              </details>
              <p class="still-text klein-text">Die Positionen gelten für das wahrscheinlichste Gebäude. Auf verputztem einschaligem Mauerwerk wird der Altputz geprüft und grundiert, ein vorhandenes WDVS wird vorher zurückgebaut.
                Bei zweischaligem Mauerwerk mit Luftschicht ist statt oder neben dem WDVS auch eine Kerndämmung möglich – zu wählen in Schritt 3.</p>
              <p class="still-text klein-text">Arbeitsschritte: {e().wahrscheinlichste?.schritte.map((s) => `${s.name} (${zahlFest(s.tage, 1)} Tage)`).join(' → ')}</p>
              <p class="still-text klein-text">Hängt an keinem Bauteil und kommt von Hand dazu: {e().lv.ohneBauteil.join(', ')}.</p>
            </Show>
            <Show when={!e().lv.verbindlich}><p class="klein-text">Noch zu belegen: {[...new Set(e().lv.schranke.flatMap(zuBelegen))].join('; ')}.</p></Show>
          </section>
          <WeiterDamit vergleich />
  </>;
}
