// Ausschreibung in der Oberfläche: Summen in den Karten (LV, Position) und der Preisspiegel – Positionen mit den Preisen
// aller Bieter:innen nebeneinander, das günstigste je Position markiert, unten Summe, Nachlass, Rang und „Vergeben an …“.
import { imPapierkorbAbgelegt } from '../kern/ablageordner';
import { dateiZeigen } from './baukasten/ansehen';
import { gewerkPasst } from '../module/ava/gewerkpasst';
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, untrack, type JSX } from 'solid-js';
import { dateiFrage, imVerzeichnisLoeschen } from './dateifrage';
import type { Vorlage, Zeile } from '../kern/befehl';
import { nachfassenFaellig, ruecklaufVon, ruecklaufZaehlen, nachtragNetto, ozVergleich, wertung, zaehlt, zahl, gewaehrleistungBis, sicherheitStand } from '../module/ava/rechnung';
import type { Feld, ObjektModell, Wert, Werte } from '../kern/modell';
import { Dialog } from './baukasten/dialog';
import { NetzAufraeumen, NetzBieter, gewerkSuchwort } from './netzbieter';
import { PositionKarte } from './positionkarte';
import { herkunftLesen } from '../module/ava/kopierquelle';
import { quelleVon } from '../module/ava/lvplan';
import { quelleLesen } from '../module/ava/tueren';
import { MODELL, herkunftImModell } from '../module/ava/modellplan';
import { schwaechsteStufe } from '../module/gebaeudewissen/gefuehrt';
import { Stufe } from './baukasten/belegstufe';
import { mengeZeigen, mengenstufe } from './gebaeudeeingabe';
import { PositionAusModell } from './lvfolge';
import { modellQuelle } from './lvquelle';
import { listeWaehlen } from './tuerliste';
import { Tabelle } from './baukasten/tabelle';
import { auswahlAnlegen } from './baukasten/auswahl';
import { NACHTRAGSSTAENDE, RUECKMELDUNGEN } from '../module/ava/beipackzettel';
import type { Mitte } from './baukasten/anpassung';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausschreibungsdatenOeffnen, lvBefehle, lvFolge, lvVon, lvWaehlen, projektdatenOeffnen } from './avakopf';
import { LvAngabenFenster, angabenFragen, fehltAmLv, vorDemVersand } from './lvangaben';
import { appOeffnen, springeZu } from './sprung';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht, wirksameWerte } from './unterbau/abgleich';
import { Kreuz } from './baukasten/kreuz';
import { appErlaubt, darf, modell, neueKennung, ruf, zustand } from './unterbau/api';
import { holen, merken } from './unterbau/speicher';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { zeigeMenue } from './baukasten/kontextmenue';
import { herunterladen } from './unterbau/herunterladen';
import { xlsxSchreiben } from '../kern/xlsx';
import { FeldEingabe } from './baukasten/feld';
import { Wahltabelle } from './baukasten/wahltabelle';
import { Zeichen } from './baukasten/zeichen';
import { druckOeffnen, verzeichnisDrucken } from './druck';
import { allePositionenVon, angeboteVon, aufmassStand, bedingungenVon, epVon, gpMit, lvZahlen, nachtragNeu, nachtragStandSetzen, name, positionenVon, preiseVon } from './avadaten';
import { ergaenzungEinfuegen } from './textergaenzung';
import { PositionElement } from './lvelement';
import { rechenweg } from '../kern/rechenweg';
import { KK_STAND, kostenZeile } from '../module/ava/zahlen';
import { gliederungZahlen } from '../module/ava/gliederung';
import { UST, lvEp } from '../module/ava/rechnung';
import { positionZeigen } from './lvzeigen';
import { zahlText } from './lvbearbeiten';
import { DokumentListe, dokumenteAblegen, setAblageZiel } from './dokumentablage';
import { groesse } from './ordnerfenster';
import { bezuege, bezugMoeglich, istHinweis, istText, istZuschlag, zuschlagAuf } from '../kern/lvarten';
import { lvVergleich } from '../kern/oz';
import { verweisNur } from './baukasten/feld';
import { LAEUFE, antwortAn, fragenText, laufText, offeneAntworten, sammelText, sammelWerte, textMerken, vorab, type Lauf } from '../module/ava/bieterversand';
import { ADRESS_SPALTEN, BieterTabelle, bieterEntfernen, adresseVon, anredeVonAngebot, datum, notizenVon } from './bietertabelle';
import { STUFEN, lvLage } from '../module/ava/lvlage';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { ProjektDateiWahl, type Gewaehlt } from './projektdateiwahl';
import { mailSchreiben } from './versand';
import type { Anhang } from '../module/verwaltung/versand';
import { datumText, heuteIso as heute } from '../kern/datum';
import { rechnungAnlegen } from './rechnungpruefen';
import { neuerSchluessel } from '../module/projekte/freigabe';
import { partnerLink } from './freigaben';
import { geld as eur, nummerUndName, projektTitel } from '../kern/werttext';
import { gewaehltesProjekt, mitProjektordner, OHNE_ORDNER, projektId } from './projekt';
import { spaltenZiehbar } from './baukasten/spalten';
import { LvFehlt } from './lvbearbeiten';
import { OzBloecke } from './ozbloecke';
import { Knopfreihe } from './baukasten/knopfreihe';

/** Karte eines LV: die Summen – geschätzt, Angebote (günstigstes), Auftrag, abgerechnet. */

/** Überblick des LV oben in der Karte (wie bisher „Details“): Stand in vier Stufen, Schätzung · Auftrag · Nachträge,
 *  Leistungsfortschritt aus dem Aufmaß, was das LV enthält, gelbe Hinweise nur bei Fehlendem oder naher Frist. */
export function LvUeberblick(p: { lv: Zeile }): JSX.Element {
  const pos = () => allePositionenVon(p.lv.id);
  const z = createMemo(() => lvZahlen(p.lv.id));
  const ang = () => angeboteVon(p.lv.id);
  const lage = createMemo(() => { const pr = preiseVon(ang()); const mitPreis = new Set([...pr.values()].map((x) => String(x.werte.angebot)));
    return lvLage(p.lv.werte, pos(), ang(), { vergeben: !!z().auftrag, abgerechnet: z().abgerechnet, heute: heute(), hatAngebot: (a) => !!a.werte.eingang || mitPreis.has(a.id) }); });
  const gesamt = () => z().haupt + z().stand.beauftragt;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  return (
    <div class="lv-ueberblick">
      <div class="lvu-stufen" role="img" aria-label={`Stand: ${STUFEN[lage().stufe]}`}>
        <For each={STUFEN}>{(s, i) => <div classList={{ fertig: i() < lage().stufe || (i() === 3 && lage().stufe === 3), jetzt: i() === lage().stufe && lage().stufe < 3 }}><i /><span>{s}</span></div>}</For>
      </div>
      <div class="lvu-kacheln">
        <div><small>Schätzung</small><b>{z().schaetzung ? e0(z().schaetzung) : '–'}</b></div>
        <div><small>Auftrag</small><b>{z().auftrag ? e0(z().haupt) : '–'}</b><Show when={z().auftrag}><span>{name(z().auftrag!.werte.bieter)}</span></Show></div>
        <div><small>Nachträge</small><b>{z().stand.beauftragt ? `+ ${e0(z().stand.beauftragt)}` : '–'}</b><Show when={z().stand.offen}><span>offen {e0(z().stand.offen)}</span></Show></div>
      </div>
      <Show when={z().auftrag && gesamt() > 0}>
        <div class="lvu-balken"><div><span>Leistungsfortschritt (Aufmaß)</span><span>{e0(z().leistung)} · {pct(z().leistung, gesamt())} %</span></div>
          <div class="lvu-spur"><i classList={{ ueber: z().leistung > gesamt() }} style={{ width: `${Math.min(100, pct(z().leistung, gesamt()))}%` }} /></div></div>
      </Show>
      <dl class="angaben">
        <dt>Positionen</dt><dd>{lage().positionen}{lage().bedarf || lage().wahl ? ` · davon ${[lage().bedarf ? `${lage().bedarf} Bedarf` : '', lage().wahl ? `${lage().wahl} Wahl` : ''].filter(Boolean).join(', ')}` : ''}</dd>
        <dt>Gliederungspunkte</dt><dd>{lage().titel}</dd>
        <dt>Vorbemerkungen</dt><dd>{lage().vorbemerkungen ? `✓ ${lage().vorbemerkungen} ${lage().vorbemerkungen === 1 ? 'Text' : 'Texte'}` : '–'}</dd>
        <Show when={lage().angeschrieben || lage().angebote}><dt>{lage().angeschrieben ? 'Versendet' : 'Angebote'}</dt>
          <dd>{lage().angeschrieben ? `an ${lage().angeschrieben} · ` : ''}{lage().angebote} {lage().angebote === 1 ? 'Angebot' : 'Angebote'}{z().bestes != null ? ` · günstigstes ${e0(z().bestes!)} (${z().besterBieter})` : ''}</dd></Show>
        <Show when={zahl(p.lv.werte.budget)}><dt>Kostenansatz</dt><dd>{e0(zahl(p.lv.werte.budget))}</dd></Show>
        <Show when={z().rechnungen}><dt>abgerechnet</dt><dd>{e0(z().abgerechnet)}{gesamt() ? ` (${pct(z().abgerechnet, gesamt())} %)` : ''} · {z().rechnungen} {z().rechnungen === 1 ? 'Rechnung' : 'Rechnungen'}</dd></Show>
      </dl>
      <Show when={lage().warnungen.length}><p class="lvu-warn" role="note">{lage().warnungen.join(' · ')}</p></Show>
      <div class="reihe">
        <button type="button" class="knopf klein" onClick={() => druckOeffnen('ava.lv', p.lv.id)}>Drucken</button>
      </div>
    </div>
  );
}

/** Karte der Projektzeile im LV (wie bisher „Details“ am Projekt): Kostenrahmen bzw. Prognose · beauftragt · abgerechnet,
 *  Budget und Leistungsfortschritt als Balken, wie viele LVs wo stehen, Rechnungen zu prüfen, gelb nur bei naher Abgabe oder
 *  Prognose über dem Kostenrahmen. */
export function ProjektUeberblick(p: { projekt: Zeile }): JSX.Element {
  const lvs = createMemo(() => lebende('lv').filter((l) => l.werte.projekt === p.projekt.id && !l.werte.archiviert && l.werte.status !== 'aufgehoben'));
  const d = createMemo(() => {
    let prognose = 0, auftrag = 0, leistung = 0, abgerechnet = 0; const stufen = [0, 0, 0, 0], warn: string[] = [];
    for (const l of lvs()) {
      const z = lvZahlen(l.id), ang = angeboteVon(l.id), lage = lvLage(l.werte, allePositionenVon(l.id), ang, { vergeben: !!z.auftrag, abgerechnet: z.abgerechnet, heute: heute() });
      stufen[Math.min(lage.stufe, 2)]!++;
      prognose += z.auftrag ? z.stand.aktuell + z.stand.offen : z.bestes ?? z.schaetzung;
      if (z.auftrag) { auftrag += z.stand.aktuell; leistung += z.leistung; }
      abgerechnet += z.abgerechnet;
      for (const w of lage.warnungen) if (w.startsWith('Abgabe')) warn.push(`${w.replace('Abgabe', `Abgabe „${nummerUndName(l.werte)}“`)}`);
    }
    const rahmen = zahl(p.projekt.werte.kostenrahmen) / (1 + UST);
    if (rahmen && prognose > rahmen) warn.push(`Prognose ${Math.round(prognose - rahmen).toLocaleString('de-DE')} € über dem Kostenrahmen`);
    const ids = new Set(lvs().map((l) => l.id));
    const offen = lebende('rechnung').filter((r) => ids.has(String(r.werte.lv)) && !sicht.lv?.[String(r.werte.lv)]?.werte.auftrag_ruht && (r.werte.status ?? 'offen') === 'offen');
    return { prognose, auftrag, leistung, abgerechnet, stufen, warn, rahmen, zuPruefen: offen.length, erste: offen[0]?.id };
  });
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const balken = (titel: string, a: number, b: number, text: string) => <Show when={b > 0}>
    <div class="lvu-balken"><div><span>{titel}</span><span>{text}</span></div><div class="lvu-spur"><i classList={{ ueber: a > b }} style={{ width: `${Math.min(100, pct(a, b))}%` }} /></div></div></Show>;
  return (
    <div class="lv-ueberblick">
        <div class="lvu-kacheln">
          <div><small>{d().rahmen ? 'Kostenrahmen netto' : 'Prognose'}</small><b>{e0(d().rahmen || d().prognose)}</b></div>
          <div><small>beauftragt</small><b>{d().auftrag ? e0(d().auftrag) : '–'}</b></div>
          <div><small>abgerechnet</small><b>{d().abgerechnet ? e0(d().abgerechnet) : '–'}</b></div>
        </div>
        {balken('Budget ausgeschöpft (Prognose)', d().prognose, d().rahmen, `${pct(d().prognose, d().rahmen)} %`)}
        <Show when={!d().rahmen}><p class="still-text klein-text">Ohne Kostenrahmen in den Projektdaten steht hier die Prognose aus den LVs.</p></Show>
        {balken('Leistungsfortschritt', d().leistung, d().auftrag, `${e0(d().leistung)} · ${pct(d().leistung, d().auftrag)} %`)}
        <dl class="angaben">
          <dt>LVs in Ausschreibung</dt><dd>{d().stufen[0]}</dd>
          <dt>in Vergabe (Angebote da)</dt><dd>{d().stufen[1]}</dd>
          <dt>beauftragt</dt><dd>{d().stufen[2]}</dd>
          <dt>Rechnungen zu prüfen</dt><dd><Show when={d().zuPruefen} fallback="0"><button type="button" class="verweis" onClick={() => springeZu('rechnung', d().erste!, { modul: 'ava', ansicht: 'rechnungen' })}><b>{d().zuPruefen}</b></button></Show></dd>
        </dl>
        <Show when={d().warn.length}><p class="lvu-warn" role="note">{d().warn.join(' · ')}</p></Show>
        <div class="reihe"><Show when={lvBefehle() && darf('lv', 'schreiben')}><button type="button" class="knopf klein" onClick={() => lvBefehle()?.neuesLv()}>＋ Neues LV</button></Show>
          <button type="button" class="knopf klein" onClick={() => projektdatenOeffnen(p.projekt.id)}>Projektdaten …</button>
          <Show when={zustand()?.module.some((m) => m.id === 'baukosten') && appErlaubt('baukosten')}><button type="button" class="knopf klein" title="Kostenermittlung nach DIN 276 in der App Baukosten" onClick={() => appOeffnen('baukosten')}>Kostenermittlung ↗</button></Show></div>
    </div>
  );
}

/** Karte eines Gliederungspunkts oben (wie bisher „Details“ am Titel): Summe, Anteil am LV, Positionen, die teuersten (Klick zeigt
 *  sie), Leistungsfortschritt aus dem Aufmaß, Kostengruppen und was fehlt – vergeben mit den Preisen des Auftrags. */
export function GliederungUeberblick(p: { titel: Zeile }): JSX.Element {
  const lvId = () => String(p.titel.werte.lv ?? '');
  const vergeben = createMemo(() => !!lvZahlen(lvId()).auftrag);
  const g = createMemo(() => gliederungZahlen(p.titel.id, allePositionenVon(lvId()), vergeben() ? epVon(lvId()) : lvEp, vergeben() ? aufmassStand(lvId()) : undefined));
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const pos = (id: string) => sicht.lv_position?.[id]?.werte;
  const kg = (id: string) => String(sicht.kostengruppe?.[id]?.werte.nummer ?? '?');
  const warn = () => [g().ohneMenge ? `${g().ohneMenge} ${g().ohneMenge === 1 ? 'Position' : 'Positionen'} ohne Menge` : '', g().ohnePreis ? `${g().ohnePreis} ohne ${vergeben() ? 'Auftragspreis' : 'Einheitspreis'}` : ''].filter(Boolean);
  return (
    <Show when={p.titel.werte.art === 'titel'}><div class="lv-ueberblick">
      {/* wie bisher „OZ Bezeichnung“ oben – der Kopf der Karte trägt in der Seitenleiste die Reiter */}
      <h3 class="lvu-titel">{[String(p.titel.werte.oz ?? ''), String(p.titel.werte.kurztext ?? '')].filter(Boolean).join(' ')}</h3>
      <div class="lvu-kacheln">
        <div><small>Summe</small><b>{g().summe ? e0(g().summe) : '–'}</b></div>
        <div><small>Anteil am LV</small><b>{g().lvSumme ? `${pct(g().summe, g().lvSumme)} %` : '–'}</b></div>
        <div><small>Positionen</small><b>{g().positionen}</b></div>
      </div>
      <Show when={g().teuerste.length}><ul class="lvu-liste">
        <For each={g().teuerste.slice(0, 4)}>{(x) => <li><button type="button" class="verweis" title="Im LV zeigen" onClick={() => positionZeigen(x.id, 'lv')}>{String(pos(x.id)?.oz ?? '')} {String(pos(x.id)?.kurztext ?? '').slice(0, 40)}</button><span>{e0(x.gp)}</span></li>}</For>
        <Show when={g().teuerste.length > 4}><li class="still-text">und {g().teuerste.length - 4} weitere</li></Show>
      </ul></Show>
      <Show when={vergeben() && g().summe > 0}>
        <div class="lvu-balken"><div><span>Leistungsfortschritt (Aufmaß)</span><span>{e0(g().aufgemessen)} · {pct(g().aufgemessen, g().summe)} %</span></div>
          <div class="lvu-spur"><i classList={{ ueber: g().aufgemessen > g().summe }} style={{ width: `${Math.min(100, pct(g().aufgemessen, g().summe))}%` }} /></div></div>
      </Show>
      <Show when={g().kostengruppen.length}><dl class="angaben"><dt>Kostengruppen</dt><dd>{g().kostengruppen.map(([k, n]) => `${kg(k)} (${n})`).join(', ')}</dd></dl></Show>
      <Show when={warn().length}><p class="lvu-warn" role="note">{warn().join(' · ')}</p></Show>
      <Show when={lvBefehle() && !lvBefehle()!.gesperrt()}><div class="reihe">
        <button type="button" class="knopf klein" onClick={() => lvBefehle()?.positionHier(p.titel.id)}>＋ Position hier</button>
        <button type="button" class="knopf klein" onClick={() => lvBefehle()?.umbenennen(p.titel.id)}>Umbenennen</button></div></Show>
    </div></Show>
  );
}

/** Details rechts im LV (wie bisher): über einer Position die Sperre des beauftragten LV mit „Freischalten“, am Gliederungspunkt sein Überblick. */
export function LvDetailsOben(p: { zeile: Zeile }): JSX.Element {
  const b = () => lvBefehle(), firma = () => { const a = lebende('angebot').find((x) => x.werte.lv === p.zeile.werte.lv && x.werte.beauftragt === true); return a ? name(a.werte.bieter) : 'die Firma'; };
  return <Show when={p.zeile.werte.art !== 'titel'} fallback={<GliederungUeberblick titel={p.zeile} />}>
    <Show when={b()?.sperre()}>{(s) => <div class="lv-sperre" classList={{ frei: s() === 'frei' }} role="note"><Zeichen name="schluessel" groesse={16} />
      <span>Beauftragt an {firma()} – {s() === 'frei' ? 'Bearbeiten freigeschaltet' : 'Positionen gesperrt'}</span>
      <button type="button" class="knopf klein" onClick={() => b()?.freischalten()}>{s() === 'frei' ? 'Wieder sperren' : 'Freischalten'}</button></div>}</Show>
    {/* die Ordnungszahl in Blöcken – von Hand änderbar (16.12.2026); Hinweistexte haben keine */}
    <PositionAusModell pos={p.zeile} />
    <Show when={!istHinweis(p.zeile.werte.art)}><OzBloecke pos={p.zeile} gesperrt={b()?.sperre() === 'gesperrt'} /></Show>
  </Show>;
}
/** … darunter (wie bisher): Gesamtpreis und EP des Auftrags, „Details bearbeiten …“ (das Fenster „Eigenschaften“) und ob die Position ein Nachtrag ist. */
export function LvDetailsUnten(p: { zeile: Zeile }): JSX.Element {
  return <Show when={p.zeile.werte.art !== 'titel'}>
    <PositionSumme pos={p.zeile} />
    <Show when={lvBefehle()}><div class="reihe"><button type="button" class="knopf klein" title="Alle Angaben der Position: Texte, Kostengruppen, Positionsart, Rechenweg der Menge, Fotos" onClick={() => lvBefehle()?.eigenschaften(p.zeile.id)}>Details bearbeiten …</button></div></Show>
    <Show when={!istText(p.zeile.werte.art)}><fieldset data-gruppe="Nachtrag"><legend>Nachtrag</legend><PositionSchalter pos={p.zeile} nur="nachtrag" /></fieldset></Show>
  </Show>;
}

// „Bezug auf Position“ bietet nur an, was nach den GAEB-Regeln geht: vollständig beschriebene Positionen davor mit derselben Einheit
verweisNur('lv_position', 'bezug', (w) => (id) => { const z = sicht.lv_position?.[id]; return !!z && bezugMoeglich(w, z, (q) => lvVergleich(q, { werte: w }) < 0); });
/** Über dem Langtext (wie in ORCA): die Kennzeichnung der Position – grau hinterlegt, vom Programm gesetzt, steht so auch im Ausdruck. */
export function BezugMarke(p: { pos: Zeile }): JSX.Element {
  const b = createMemo(() => bezuege(allePositionenVon(String(p.pos.werte.lv ?? '')).map((q) => (q.id === p.pos.id ? p.pos : q))));
  return <Show when={b().kennzeichen(p.pos.id)}><div class="lv-bezug-marke" role="note" title="Kennzeichnung nach GAEB – das Programm setzt sie aus „Bezug auf Position“ (Eigenschaften → Weiteres)">{b().kennzeichen(p.pos.id)}</div></Show>;
}
/** Unter „Bezug auf Position“ (GAEB: Bezugs- und Wiederholungsbeschreibung): was Ausdruck und GAEB daraus machen – oder warum der Bezug nicht gilt. */
export function BezugHinweis(p: { pos: Zeile }): JSX.Element {
  // die Karte kann einen noch nicht gespeicherten Stand zeigen (Fenster „Eigenschaften“, OK speichert) – der zählt hier
  const b = createMemo(() => bezuege(allePositionenVon(String(p.pos.werte.lv ?? '')).map((q) => (q.id === p.pos.id ? p.pos : q))));
  return (<>
    <Show when={b().hinweis(p.pos.id)}><p class="lvu-warn">{b().hinweis(p.pos.id)} Der Bezug steht so nicht im Ausdruck und nicht in der GAEB-Datei.</p></Show>
    <Show when={b().zu(p.pos.id)}><p class="still-text klein-text">Im Ausdruck und in GAEB: „{b().kennzeichen(p.pos.id)}“ – der Langtext nennt nur, was anders ist.</p></Show>
    <Show when={b().istBezug(p.pos.id)}><p class="still-text klein-text">Auf diese Position nehmen andere Bezug – sie steht als „Bezugsbeschreibung“ im Ausdruck und in GAEB.</p></Show>
  </>);
}

/** Karte einer Zuschlagsposition (wie bisher Art Z): auf welche Positionen des LV der Satz gerechnet wird – zum Ankreuzen. */
export function ZuschlagAuf(p: { pos: Zeile }): JSX.Element {
  const kandidaten = () => allePositionenVon(String(p.pos.werte.lv ?? '')).filter((q) => q.id !== p.pos.id && !istText(q.werte.art) && !istZuschlag(q.werte.art));
  const auf = () => new Set(zuschlagAuf(p.pos.werte));
  const setzen = (ids: Set<string>) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { zuschlag_auf: [...ids].join(',') || null } }, 'Zuschlag auf Positionen');
  const umschalten = (id: string) => { const n = new Set(auf()); if (n.has(id)) n.delete(id); else n.add(id); setzen(n); };
  const schreiben = () => darf('lv_position', 'schreiben');
  return (
    <Show when={istZuschlag(p.pos.werte.art)}><div class="zuschlag-auf">
      <div class="reihe"><strong>Zuschlag auf</strong><span class="still-text klein-text">{auf().size} von {kandidaten().length} Positionen</span>
        <Show when={schreiben()}><button type="button" class="knopf klein still" onClick={() => setzen(new Set(kandidaten().map((q) => q.id)))}>alle</button>
          <button type="button" class="knopf klein still" onClick={() => setzen(new Set())}>keine</button></Show></div>
      <ul><For each={kandidaten()}>{(q) => <li><label><input type="checkbox" disabled={!schreiben()} checked={auf().has(q.id)} onChange={() => umschalten(q.id)} /> {String(q.werte.oz ?? '')} {String(q.werte.kurztext ?? '')}</label></li>}</For></ul>
    </div></Show>
  );
}

/** Karte einer Position: der Gesamtpreis (und warum er nicht zählt), wenn vergeben der EP des Auftrags und das Aufmaß bisher (wie bisher). */
/** nur: nur diese Zeile (im Fenster „Eigenschaften“ wie bisher: EP Auftrag unter „Allgemein“, Aufmaß unter „Menge“) */
export function PositionSumme(p: { pos: Zeile; nur?: 'geschaetzt' | 'auftrag' | 'aufmass' }): JSX.Element {
  const lvId = () => String(p.pos.werte.lv ?? '');
  const epAuftrag = createMemo(() => (lvZahlen(lvId()).auftrag ? epVon(lvId())(p.pos) : null));
  const aufmass = createMemo(() => aufmassStand(lvId()).get(p.pos.id) ?? 0);
  const einheit = () => String(p.pos.werte.einheit ?? '');
  // Anteil an der geschätzten Summe des LV; nach der Vergabe GP des Auftrags und der Unterschied zur Schätzung (Wunsch 18.12.2026)
  const anteil = createMemo(() => { const summe = lvZahlen(lvId()).schaetzung; return summe ? gpMit(p.pos) / summe * 100 : null; });
  const gpAuftrag = createMemo(() => gpMit(p.pos, undefined, epVon(lvId())));
  const prozent = (x: number) => `${x.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
  const abweichung = () => { const d = gpAuftrag() - gpMit(p.pos); return `${d >= 0 ? '+' : '−'}${eur(Math.abs(d))} € · ${d >= 0 ? '+' : '−'}${prozent(Math.abs(d) / gpMit(p.pos) * 100)} zur Schätzung`; };
  return <Show when={!istText(p.pos.werte.art)}>
    <Show when={!p.nur || p.nur === 'geschaetzt'}><p class="ava-gp">Gesamtpreis geschätzt: <b>{eur(gpMit(p.pos))} €</b>{!zaehlt(p.pos) ? ' – zählt nicht zur Summe des LV' : anteil() != null ? ` · ${prozent(anteil()!)} des LV` : ''}</p></Show>
    <Show when={(!p.nur || p.nur === 'auftrag') && epAuftrag() != null}><p class="ava-gp">EP Auftrag: <b>{eur(epAuftrag()!)} €</b> · GP Auftrag: <b>{eur(gpAuftrag())} €</b>
      <Show when={gpMit(p.pos)}>{' '}({abweichung()})</Show></p></Show>
    {/* Aufmaß nur, wenn es eins gibt (21.12.2026: „Aufmaß: noch keins“ im LV war eine Zeile ohne Aussage, die das Fenster zum Rollen brachte) */}
    <Show when={(!p.nur || p.nur === 'aufmass') && aufmass()}><p class="ava-gp">Aufmaß bisher: <b>{zahlText(aufmass())} {einheit()}</b>{zahl(p.pos.werte.menge) ? ` · ${Math.round(aufmass() / zahl(p.pos.werte.menge) * 100)} % der LV-Menge` : ''}</p></Show>
  </Show>;
}

/** Unter dem Langtext einer Position (wie bisher Reiter „Grafik“): Fotos und Skizzen – im LV-Ausdruck stehen sie unter dem Langtext. */
/** offen: ohne Aufklappen (im Fenster „Eigenschaften“, Reiter „Foto“ – Fotos dort auch per Drag & Drop ins Fenster) */
export function PositionBilder(p: { pos: Zeile; offen?: boolean; /** ohne Ansicht und Element (die stehen im Reiter „Fenster & Türen“) */ ohneElement?: boolean }): JSX.Element {
  // im Papierkorb des Projektordners: hängt nicht mehr an der Position (Rückgängig holt es zurück)
  const bilder = () => lebende('dokument').filter((d) => d.werte.bezug === p.pos.id && !imPapierkorbAbgelegt(d.werte));
  /** Löschen (Wunsch 07.12.2026): liegt das Original im Projektordner, geht es dort in den Papierkorb – wie in „Pläne und Dateien“, mit
   *  Rückgängig; sonst (im Bauportal gespeichert) wird das Dokument gelöscht. */
  // Liegt das Original im Projektordner, fragt das Bauportal (08.12.2026, Baustein dateifrage): auch dort löschen (Vorgabe) oder nur von der Position lösen?
  const name = (d: Zeile) => String(d.werte.name ?? 'Dokument');
  const weg = (d: Zeile) => {
    if (d.werte.ort === 'ablage' && d.werte.pfad) dateiFrage({ titel: 'Von der Position löschen',
      text: `„${name(d)}“ liegt im Projektordner. Soll die Datei auch dort gelöscht werden? Sie kommt in den Papierkorb des Projektordners und lässt sich zurückholen.`,
      behaltenTitel: 'Nur von der Position lösen', behalten: () => ausfuehren({ objekt: 'dokument', art: 'aendern', objektId: d.id, werte: { bezug: null, bezug_objekt: null } }, `„${name(d)}“ von der Position gelöst`),
      auch: () => imVerzeichnisLoeschen([d]) });
    else ausfuehren({ objekt: 'dokument', art: 'loeschen', objektId: d.id }, `„${name(d)}“ von der Position gelöscht`);
  };
  let wahl!: HTMLInputElement;
  const titel = () => `Position ${String(p.pos.werte.oz ?? '')} ${String(p.pos.werte.kurztext ?? '')}`.trim();
  // zugeklappt wie die übrigen eingeklappten Abschnitte der Karte (feldgruppe) – ein Aussehen für alle
  return <Show when={!istText(p.pos.werte.art) || bilder().length || p.pos.werte.skizze}><details class="feldgruppe pos-bilder" classList={{ immer: !!p.offen }} open={p.offen || undefined}>
    <Show when={!p.offen}><summary>Fotos &amp; Dokumente{bilder().length + (p.pos.werte.skizze ? 1 : 0) ? ` · ${bilder().length + (p.pos.werte.skizze ? 1 : 0)}` : ''}</summary></Show><div class="feldgruppe-inhalt">
    <Show when={!p.ohneElement}><PositionElement pos={p.pos} /></Show>
    <Show when={p.offen && !bilder().length && (p.ohneElement || !p.pos.werte.skizze)}><p class="still-text">Noch keine Fotos oder Dokumente – per Drag & Drop ins Fenster ziehen oder wählen. Fotos und Skizzen stehen im Ausdruck unter dem Langtext.</p></Show>
    <Show when={bilder().length}><DokumentListe dokumente={bilder()} loeschen={darf('dokument', 'schreiben') ? weg : undefined} /></Show>
    <Show when={darf('dokument', 'schreiben')}>
      <button type="button" class="knopf klein" title="Fotos, Skizzen oder Dokumente zur Position – Fotos und Skizzen stehen im Ausdruck unter dem Langtext" onClick={() => wahl.click()}><Zeichen name="foto" groesse={16} /> Foto oder Dokument …</button>
      <input ref={wahl} type="file" multiple hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) dokumenteAblegen(f, { zu: { objekt: 'lv_position', id: p.pos.id, titel: titel(), art: 'lvbild' }, direkt: !!p.offen }); }} />
    </Show>
  </div></details></Show>;
}

/** Fenster „Eigenschaften“, Reiter „Weiteres“ (wie bisher): Schalter Nachtragsposition, Bedarfsposition (mit Gesamtpreis), entfällt, Schwerpunkt. */
/** nur: 'nachtrag' – nur der Schalter Nachtragsposition, darunter Nummer und Stand (wie bisher in den Details rechts im LV) */
export function PositionSchalter(p: { pos: Zeile; nur?: 'nachtrag' }): JSX.Element {
  const w = () => p.pos.werte, art = () => String(w().art ?? 'normal'), bedarf = () => art() === 'bedarf';
  const schreiben = () => darf('lv_position', 'schreiben');
  const setze = (werte: Werte, titel: string) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte }, titel);
  const nachtrag = () => {
    if (w().nachtrag) {   // aufheben: die Position wird wieder eine normale Position; der Nachtrag geht weg, wenn nichts mehr daran hängt
      const nt = String(w().nachtrag), bleibt = lebende('lv_position').some((x) => x.werte.nachtrag === nt && x.id !== p.pos.id);
      ausfuehrenMehrere([{ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { nachtrag: null } }, ...(bleibt ? [] : [{ objekt: 'nachtrag', art: 'loeschen' as const, objektId: nt }])], 'Nachtragsposition aufheben');
      return;
    }
    const lv = sicht.lv?.[String(w().lv)]; if (!lv) return;
    const n = nachtragNeu(lv, String(w().kurztext ?? ''));
    ausfuehrenMehrere([n.befehl, { objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { nachtrag: n.id } }], `Nachtrag ${n.nr}`);
  };
  const schalter = (titel: string, an: boolean, tun: () => void, gesperrt = false) => (
    <label class="pos-schalter" classList={{ gesperrt: gesperrt || !schreiben() }}><button type="button" role="switch" class="schalter" classList={{ aktiv: an }} aria-checked={an} disabled={gesperrt || !schreiben()} onClick={tun}><span /></button> {titel}</label>);
  const nt = () => (w().nachtrag ? sicht.nachtrag?.[String(w().nachtrag)]?.werte : undefined);
  if (p.nur === 'nachtrag') return <div class="feld breit">
    <div class="pos-schalter-feld">{schalter('Die Position ist eine Nachtragsposition', !!w().nachtrag, nachtrag, !darf('nachtrag', 'schreiben'))}</div>
    <Show when={nt()} fallback={<p class="still-text klein-text">Einschalten: wird Nachtrag „angemeldet“ mit der nächsten Nummer.</p>}>
      {(n) => <p class="klein-text">Nummer <b>{String(n().nummer ?? '')}</b> · Stand <b>{NACHTRAGSSTAENDE.find((x) => x.wert === n().stand)?.titel ?? 'angemeldet'}</b></p>}</Show>
  </div>;
  return <div class="pos-schalter-feld">
    {schalter('Die Position ist eine Nachtragsposition', !!w().nachtrag, nachtrag, !darf('nachtrag', 'schreiben'))}
    {schalter('Mit Gesamtpreis', w().mit_gp === true, () => setze({ mit_gp: !w().mit_gp }, 'Mit Gesamtpreis'), !bedarf())}
    {schalter('Die Position ist eine Bedarfsposition', bedarf(), () => setze({ art: bedarf() ? 'normal' : 'bedarf', ...(bedarf() ? { mit_gp: null } : {}) }, 'Bedarfsposition'), !['normal', 'bedarf'].includes(art()))}
    {schalter('Schwerpunktposition', w().schwerpunkt === true, () => setze({ schwerpunkt: !w().schwerpunkt }, 'Schwerpunktposition'))}
    {schalter('Position entfällt', w().entfaellt === true, () => setze({ entfaellt: !w().entfaellt }, 'Position entfällt'))}
  </div>;
}

/** Materialpreis im Netz nachsehen (Entscheidung 18.12.2026): öffnet für Kurztext und Hersteller (falls von ausschreiben.de) eine Suche im Browser –
 *  den Preis trägt man selbst ein. Kein automatisches Abholen: Shops erlauben das selten, und ein Materialpreis ist noch kein EP. */
export function PreisImNetz(p: { pos: Zeile }): JSX.Element {
  const suche = () => { const h = herkunftLesen(p.pos.werte.herkunft), hersteller = h?.art === 'netz' ? h.name.replace(/^[^·]*·\s*/, '') : '';
    return [String(p.pos.werte.kurztext ?? ''), hersteller !== h?.name ? hersteller : '', 'Preis'].filter(Boolean).join(' ').slice(0, 200); };
  return <Show when={String(p.pos.werte.kurztext ?? '').trim()}><div class="kn-reihe"><button type="button" class="verweis"
    title="Öffnet die Suche im Browser – den Preis trägst du selbst ein. Ein Materialpreis ist noch kein Einheitspreis: Lohn, Gerät und Zuschläge fehlen."
    onClick={() => window.open(`https://www.google.com/search?q=${encodeURIComponent(suche())}`, '_blank', 'noopener')}>Materialpreis im Netz nachsehen ↗</button></div></Show>;
}

/** Woher die Position stammt (wie bisher „Quellverweis“, nur zum Lesen): Kostenermittlung, GAEB, Gebäudemodell, Türliste … */
/** Quellverweis (Wunsch 09.12.2026): woher die Position kam – Klick öffnet die Quelle im Fenster; gibt es sie nicht mehr (oder eine ORCA-Datei,
 *  die nie gespeichert wird), steht der Name von damals da. Positionen aus der Fenster- & Türliste nennen die Liste und springen hin. */
export function Quellverweis(p: { pos: Zeile }): JSX.Element {
  const h = () => herkunftLesen(p.pos.werte.herkunft);
  // aus dem Gebäudemodell (21.12.2026 – vorher als Türliste „nicht mehr vorhanden“ gezeigt): die Aufbauten mit ihren Mengen, live aus dem Plan
  const baustein = (id: string) => sicht.bauteil?.[id] ?? sicht.leistung?.[id];
  /** das Bauteil mit der schwächsten Belegstufe – dort steht, was die Menge genauer machen würde */
  const schwach = (ids: string[]) => { const l = ids.map((id) => ({ id, stufe: mengenstufe(baustein(id)!) })), s = schwaechsteStufe(l.map((x) => x.stufe)); return s ? l.find((x) => x.stufe === s) : undefined; };
  const modell = createMemo(() => { if (quelleVon(p.pos) !== MODELL) return null; const lv = sicht.lv?.[String(p.pos.werte.lv ?? '')]; if (!lv) return [];
    const z = modellQuelle(String(p.pos.werte.projekt ?? '')).plan(lv).find((x) => x.schluessel === p.pos.werte.quelle);
    return z ? herkunftImModell(z.herkunft, baustein, sicht.aufbau ?? {}) : []; });
  const liste = () => { const q = quelleVon(p.pos); if (!q || q === MODELL) return null; const { liste: id, gattung } = quelleLesen(q); const l = sicht.tuerliste?.[id];
    return { id, gattung, name: l && !l.geloescht ? `${gattung === 'fenster' ? 'Fensterliste' : 'Türliste'} ${String(l.werte.name ?? '')}` : 'Fenster- & Türliste (nicht mehr vorhanden)', da: !!l && !l.geloescht }; };
  const [offen, setOffen] = createSignal<{ titel: string; zeile: Zeile | null; quelle: string; zusatz?: string } | null>(null);
  const zeigen = async () => {
    const x = h(); if (!x) return;
    if (x.art === 'lv') { const q = x.id ? sicht.lv_position?.[x.id] : undefined;
      setOffen({ titel: x.name, quelle: 'lv_position', zeile: q && !q.geloescht ? { id: q.id, geloescht: false, werte: { code: q.werte.oz ?? '', kurz: q.werte.kurztext ?? '', langtext: q.werte.langtext ?? '', einheit: q.werte.einheit ?? '', katalog: 'LV' } } : null,
        zusatz: q && !q.geloescht ? `Menge ${q.werte.menge == null ? '–' : `${String(q.werte.menge).replace('.', ',')} ${String(q.werte.einheit ?? '')}`} · EP ${q.werte.ep == null || q.werte.ep === '' ? '–' : eur(Number(q.werte.ep))}` : '' }); return; }
    if (x.art === 'katalog' && x.id) { const r = await fetch(`/api/nachschlagen/katalogposition?anzahl=1&ids=${encodeURIComponent(JSON.stringify([x.id]))}`, { credentials: 'same-origin' }).then((a) => (a.ok ? a.json() as Promise<{ zeilen: { id: string; werte: Werte }[] }> : { zeilen: [] }), () => ({ zeilen: [] }));
      const z = r.zeilen[0]; setOffen({ titel: x.name, quelle: 'katalogposition', zeile: z ? { id: z.id, geloescht: false, werte: z.werte } : null }); return; }
    setOffen({ titel: x.name, quelle: '', zeile: null });
  };
  return <div class="feld quellverweis"><label>Quellverweis</label>
    <Show when={modell()}>{(m) => <span class="quell-modell">Gebäudemodell{m().length ? ':' : ' – nicht mehr im Modell'} <For each={m()}>{(x, i) => <>{i() ? ' · ' : ''}<button type="button" class="verweis" title="Den Aufbau im Gebäudemodell öffnen"
      onClick={() => springeZu('aufbau', x.aufbau, { modul: 'gebaeudemodell', ansicht: 'aufbauten' })}>{x.name}</button> ({zahlText(x.menge)} {x.einheit}<Show when={schwach(x.ids)}>{(s) => <Stufe stufe={s().stufe!} woher="zum Bauteil im Gebäudemodell" onKlick={() => mengeZeigen(s().id)} />}</Show>)</>}</For></span>}</Show>
    <Show when={!modell() && (h() || liste())} fallback={<Show when={!modell()}><span class="still-text">eingegeben (ohne Quelle)</span></Show>}>
      <Show when={h()} fallback={<Show when={liste()}>{(l) => <button type="button" class="verweis" disabled={!l().da} title="Zur Liste springen"
        onClick={() => { listeWaehlen(String(p.pos.werte.projekt ?? ''), l().id); springeZu('tuerliste', l().id, { modul: 'ava', ansicht: l().gattung === 'fenster' ? 'fenster' : 'tueren' }); }}>{l().name}</button>}</Show>}>
        {(x) => x().art === 'netz' && x().url ? <a class="verweis" href={x().url} target="_blank" rel="noopener noreferrer" title="Die Seite, aus der die Zeile gezogen wurde, in einem neuen Tab öffnen">Quelle ↗ {x().name}</a>
          : <button type="button" class="verweis" title={x().art === 'orca' || x().art === 'gaeb' ? 'Aus einer eingelesenen Datei (die Datei selbst wird nicht gespeichert)' : 'Die Quelle im Fenster öffnen'} onClick={() => void zeigen()}>{x().name}</button>}
      </Show>
    </Show>
    <Show when={offen()}>{(o) => <Dialog titel={String(o().zeile?.werte.kurz ?? '') || o().titel} breite={640} onAbbrechen={() => setOffen(null)} knoepfe={<button type="button" class="knopf haupt" onClick={() => setOffen(null)}>Schließen</button>}>
      <Show when={o().zeile} fallback={<p class="still-text">{h()?.art === 'orca' || h()?.art === 'gaeb' ? 'Eingelesen aus einer Datei – sie wird nicht gespeichert, nur ihr Name bleibt.' : 'Die Quelle gibt es nicht mehr.'} Übernommen aus: <b>{o().titel}</b></p>}>
        {(z) => <><p class="still-text klein-text">Übernommen aus: {o().titel}</p><PositionKarte zeile={z()} quelle={o().quelle} /><Show when={o().zusatz}><p class="still-text">{o().zusatz}</p></Show></>}
      </Show>
    </Dialog>}</Show>
  </div>;
}

/** Unter dem Langtext (wie bisher): „+ Bietertextergänzung“ – dieselbe Ergänzung wie im Kontextmenü am Langtext. */
export function BieterKnopf(p: { pos: Zeile }): JSX.Element {
  return <Show when={darf('lv_position', 'schreiben')}><div class="kn-reihe"><button type="button" class="knopf klein" onClick={() => ergaenzungEinfuegen(String(p.pos.werte.langtext ?? ''),
    (t) => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { langtext: t } }, 'Bietertextergänzung'))}>+ Bietertextergänzung</button></div></Show>;
}

/** Gliederungspunkt im Fenster (wie bisher titelDialog): ist er ein Nachtrag, gehören alle Positionen darunter dazu – Nummer, Stand, Grund. */
export function GliederungNachtrag(p: { titel: Zeile }): JSX.Element {
  const nt = () => (p.titel.werte.nachtrag ? sicht.nachtrag?.[String(p.titel.werte.nachtrag)] : undefined);
  const unter = () => { const oz = String(p.titel.werte.oz ?? ''); return lebende('lv_position').filter((x) => x.werte.lv === p.titel.werte.lv && String(x.werte.oz ?? '').startsWith(`${oz}.`)); };
  const umschalten = () => {
    const ids = [p.titel.id, ...unter().map((x) => x.id)], alt = nt()?.id;
    if (alt) {
      const bleibt = lebende('lv_position').some((x) => x.werte.nachtrag === alt && !ids.includes(x.id));
      ausfuehrenMehrere([...ids.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { nachtrag: null } })), ...(bleibt ? [] : [{ objekt: 'nachtrag', art: 'loeschen' as const, objektId: alt }])], 'Nachtrag aufheben');
      return;
    }
    const lv = sicht.lv?.[String(p.titel.werte.lv)]; if (!lv) return;
    const n = nachtragNeu(lv, String(p.titel.werte.kurztext ?? ''));
    ausfuehrenMehrere([n.befehl, ...ids.map((x) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: x, werte: { nachtrag: n.id } }))], `Nachtrag ${n.nr}`);
  };
  const m = () => modell('nachtrag'), f = (n: string) => m().felder.find((x) => x.name === n)!;
  const schreiben = () => darf('nachtrag', 'schreiben') && darf('lv_position', 'schreiben');
  return <>
    <div class="feld"><label>Nachtrag</label><label class="pos-schalter"><button type="button" role="switch" class="schalter" classList={{ aktiv: !!nt() }} aria-checked={!!nt()} disabled={!schreiben()} onClick={umschalten}><span /></button><span>Dieser Gliederungspunkt ist ein Nachtrag <span class="still-text">– alle Positionen darunter gehören dazu</span></span></label></div>
    <For each={['nummer', 'stand', 'grund']}>{(n) => <FeldEingabe feld={f(n)} wert={nt()?.werte[n] ?? null} gesperrt={!nt() || !schreiben()} onWert={(w) => ausfuehren({ objekt: 'nachtrag', art: 'aendern', objektId: nt()!.id, werte: { [n]: w } }, f(n).titel)} />}</For>
    <p class="still-text klein-text">Nachträge auf Gliederungsebene erscheinen unter Aufträge als ein Nachtrag mit allen Positionen; der Stand lässt sich dort für den ganzen Nachtrag oder je Position setzen.</p>
  </>;
}

/** Unter dem Rechenweg der Menge: was er ergibt – „= übernehmen“ setzt die Menge (wie bisher). */
export function MengeAusRechenweg(p: { pos: Zeile }): JSX.Element {
  const r = () => rechenweg(p.pos.werte.mengen_rechenweg);
  const text = () => String(p.pos.werte.mengen_rechenweg ?? '').trim();
  const gleich = () => r().summe != null && r().summe === zahl(p.pos.werte.menge);
  return <Show when={text()}>
    <p class="ava-gp">{r().summe == null ? <span class="feld-fehler">Rechenweg nicht lesbar</span> : <>= <b>{zahlText(r().summe!)} {String(p.pos.werte.einheit ?? '')}</b></>}
      <Show when={r().summe != null && !gleich() && darf('lv_position', 'schreiben')}> <button type="button" class="knopf klein" onClick={() => ausfuehren({ objekt: 'lv_position', art: 'aendern', objektId: p.pos.id, werte: { menge: r().summe } }, 'Menge aus dem Rechenweg')}>= übernehmen</button></Show>
    </p>
  </Show>;
}


/** Für die Karte eines Angebots: seine Summe und sein Rang im Preisspiegel. */
export function AngebotSumme(p: { angebot: Zeile }): JSX.Element {
  const lvId = () => String(p.angebot.werte.lv ?? '');
  const w = createMemo(() => { const ang = angeboteVon(lvId()), pr = preiseVon(ang); return wertung(positionenVon(lvId()), ang, (a, q) => (pr.has(`${a}:${q}`) ? zahl(pr.get(`${a}:${q}`)!.werte.ep) : null)).find((x) => x.angebot === p.angebot.id); });
  return <Show when={w()}>{(x) => <p class="ava-gp">Summe netto <b>{eur(x().netto)} €</b>, nach Nachlass <b>{eur(x().nachLass)} €</b>{x().rang ? ` · Rang ${x().rang}` : ''}{x().fehlend ? ` · ${x().fehlend} Positionen ohne Preis` : ''}</p>}</Show>;
}

/** Aufträge (wie im bisherigen Bauportal): Hauptauftrag und Nachträge mit Stand und Betrag, Prognose und abgerechnet. */
/** Karte des Auftrags (rechts in „Aufträge“): Hauptauftrag, Nachträge mit Stand, Summen, Sicherheiten. */
export function AuftragKarte(p: { lv: Zeile }): JSX.Element {
  const lv = () => p.lv;
  const z = createMemo(() => (lv() ? lvZahlen(lv()!.id) : undefined));
  const auftrag = () => z()?.auftrag, nachlass = () => z()?.nachlass ?? 0, haupt = () => z()?.haupt ?? 0;
  const stand = () => z()!.stand, abgerechnet = () => z()?.abgerechnet ?? 0;
  const nachtraege = createMemo(() => (lv() ? [...lebendeMit('nachtrag', 'lv', lv()!.id)].sort((a, b) => ozVergleich(a.werte.nummer, b.werte.nummer)) : []));
  const alle = createMemo(() => (lv() ? allePositionenVon(lv()!.id) : []));
  const posVon = (n: Zeile) => alle().filter((q) => q.werte.nachtrag === n.id && q.werte.art !== 'titel');
  return (
    <div class="preisspiegel-flaeche">
      <Show when={lv()} fallback={<LvFehlt />}>
        <h3>Auftrag {nummerUndName(lv()!.werte)}</h3>
        <Show when={auftrag()} fallback={<p class="still-text">Dieses LV ist noch nicht vergeben – unter „Preisspiegel“ mit „Vergeben an …“ beauftragen. Nachträge gibt es erst mit Auftrag.</p>}>
          <div class="ps-rollen">
            <table ref={spaltenZiehbar('ava.auftragsliste')} class="preisspiegel auftraege">
              <thead><tr><th>Nr.</th><th>Bezeichnung</th><th>Stand</th><th class="zahl">netto{nachlass() ? ' nach Nachlass' : ''}</th></tr></thead>
              <tbody>
                <tr class="ps-titel"><td>HA</td><td>Hauptauftrag · {name(auftrag()!.werte.bieter)}{nachlass() ? ` · Nachlass ${String(auftrag()!.werte.nachlass).replace('.', ',')} %` : ''}</td><td>beauftragt{auftrag()!.werte.auftragsdatum ? ` am ${new Date(String(auftrag()!.werte.auftragsdatum)).toLocaleDateString('de-DE')}` : ''}</td><td class="zahl">{eur(haupt())}</td></tr>
                <For each={nachtraege()}>{(n) => (<>
                  <tr classList={{ 'nt-ab': n.werte.stand === 'abgelehnt' }}>
                    <td>{String(n.werte.nummer ?? '')}</td>
                    <td>{String(n.werte.name ?? '')}<Show when={!posVon(n).length && !zahl(n.werte.betrag)}><small class="still-text"> · noch ohne Positionen und Betrag</small>
                      {/* ohne Zeile im LV steht er nur hier – also hier löschen (11.12.2026) */}
                      <Show when={darf('nachtrag', 'loeschen') && !alle().some((q) => q.werte.nachtrag === n.id)}> <Kreuz titel={`Nachtrag ${String(n.werte.nummer ?? '')} löschen`} onZu={() => { ausfuehren({ objekt: 'nachtrag', art: 'loeschen', objektId: n.id }, `Nachtrag ${String(n.werte.nummer ?? '')} löschen`); hinweis(`Nachtrag ${String(n.werte.nummer ?? '')} gelöscht.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); }} /></Show></Show></td>
                    <td><Show when={darf('nachtrag', 'schreiben')} fallback={NACHTRAGSSTAENDE.find((x) => x.wert === n.werte.stand)?.titel ?? ''}>
                      <Auswahlliste titel={`Stand ${String(n.werte.nummer ?? '')}`} voll wert={String(n.werte.stand ?? '')} optionen={NACHTRAGSSTAENDE} onWert={(w) => nachtragStandSetzen(n, w)} /></Show></td>
                    <td class="zahl">{eur(Math.round(nachtragNetto(n, alle()) * (1 - nachlass() / 100) * 100) / 100)}</td>
                  </tr>
                  <For each={posVon(n)}>{(q) => <tr class="nt-pos"><td>{String(q.werte.oz ?? '')}</td><td colSpan={2}>{String(q.werte.kurztext ?? '')} · {String(q.werte.menge ?? '').replace('.', ',')} {String(q.werte.einheit ?? '')} × {q.werte.ep != null ? eur(zahl(q.werte.ep)) : '–'} €</td><td class="zahl still-text">{eur(gpMit(q))}</td></tr>}</For>
                </>)}</For>
              </tbody>
              <tfoot>
                <tr><td colSpan={3}>Auftrag aktuell (Hauptauftrag + beauftragte Nachträge)</td><td class="zahl">{eur(stand().aktuell)}</td></tr>
                <tr><td colSpan={3}>offene Nachträge (angemeldet bis geprüft)</td><td class="zahl">{eur(stand().offen)}</td></tr>
                <tr class="ps-summe"><td colSpan={3}>Prognose</td><td class="zahl">{eur(stand().prognose)}</td></tr>
                <tr><td colSpan={3}>abgerechnet (geprüfte Rechnungen, Leistungsstand nach Nachlass)</td><td class="zahl">{eur(abgerechnet())}</td></tr>
                <tr><td colSpan={3}>noch abzurechnen laut Prognose</td><td class="zahl">{eur(Math.round((stand().prognose - abgerechnet()) * 100) / 100)}</td></tr>
                <Show when={zahl(lv()!.werte.budget)}><tr><td colSpan={3}>Kostenansatz · Abweichung der Prognose</td><td class="zahl">{eur(zahl(lv()!.werte.budget))} · {stand().prognose - zahl(lv()!.werte.budget) >= 0 ? '+' : ''}{eur(Math.round((stand().prognose - zahl(lv()!.werte.budget)) * 100) / 100)}</td></tr></Show>
              </tfoot>
            </table>
          </div>
          <Sicherheiten lv={lv()!} />
        </Show>
      </Show>
    </div>
  );
}

/** Sicherheiten des Auftrags (VOB/B § 17, wie im bisherigen Bauportal): Vertragserfüllung und Mängelansprüche – Einbehalt oder
 *  Bürgschaft (eingegangen, zurückgegeben), Abnahme und Ende der Verjährung. Eingetragen wird im LV unter „Sicherheiten“. */
function Sicherheiten(p: { lv: Zeile }): JSX.Element {
  const w = () => wirksameWerte(modell('lv'), p.lv.werte), b = () => bedingungenVon(p.lv.id);
  const stand = () => sicherheitStand(lebendeMit('rechnung', 'lv', p.lv.id), b());
  const de = (d: unknown) => (d ? new Date(`${String(d)}T12:00:00`).toLocaleDateString('de-DE') : '');
  const art = (form: unknown, satz: number | undefined, eingang: unknown, rueckgabe: unknown, standard: number) => {
    const s = `${String(satz ?? standard).replace('.', ',')} %`;
    if (form !== 'buergschaft') return `${s} Einbehalt`;
    return `${s} als Bürgschaft – ${rueckgabe ? `zurückgegeben am ${de(rueckgabe)}` : eingang ? `eingegangen am ${de(eingang)}` : 'noch nicht eingegangen (bis dahin Einbehalt)'}`;
  };
  // wie bisher: Vertragserfüllungsbürgschaft nach der Abnahme zurückgeben; Verjährung in 60 Tagen oder vorbei – Sicherheit freigeben bzw. Bürgschaft zurückgeben
  const warnungen = () => { const x = w(), ende = gewaehrleistungBis(b()), t: string[] = [];
    if (x.ve_form === 'buergschaft' && x.ve_eingang && !x.ve_rueckgabe && x.abnahme && (x.ma_form !== 'buergschaft' || x.ma_eingang)) t.push('Abnahme ist erfolgt – Vertragserfüllungsbürgschaft zurückgeben (sobald die Sicherheit für Mängelansprüche vorliegt).');
    const tage = ende ? Math.round((Date.parse(`${ende}T12:00:00`) - Date.parse(`${heute()}T12:00:00`)) / 864e5) : null;
    if (tage != null && tage <= 60 && (stand().offen > 0.5 || (x.ma_form === 'buergschaft' && x.ma_eingang && !x.ma_rueckgabe)))
      t.push(tage < 0 ? `Verjährungsfrist für Mängelansprüche ist seit ${-tage} Tagen abgelaufen – Sicherheit freigeben bzw. Bürgschaft zurückgeben (vorher Mängel prüfen).` : `Verjährungsfrist für Mängelansprüche endet in ${tage} Tagen (${de(ende)}) – Begehung und Mängel prüfen, danach Sicherheit freigeben.`);
    return t; };
  return (
    <div class="ava-sicherheiten">
      <h3 class="ava-leiter-titel">Sicherheiten</h3>
      <For each={warnungen()}>{(t) => <p class="fehler-text klein-text">⚠ {t}</p>}</For>
      <dl class="angaben">
        <dt>Vertragserfüllung</dt><dd>{art(w().ve_form, b().ve, w().ve_eingang, w().ve_rueckgabe, 5)}</dd>
        <dt>Abnahme</dt><dd>{w().abnahme ? de(w().abnahme) : 'noch nicht'}</dd>
        <dt>Mängelansprüche</dt><dd>{art(w().ma_form, b().ma, w().ma_eingang, w().ma_rueckgabe, b().ve ?? 5)}{gewaehrleistungBis(b()) ? ` · Verjährung bis ${de(gewaehrleistungBis(b()))}` : ` · ${b().gewaehrleistungJahre} Jahre ab Abnahme`}</dd>
      </dl>
      <Show when={stand().einbehalten || stand().freigegeben}>
        <p class="re-zahlen"><span>einbehalten <b>{eur(stand().einbehalten)} €</b></span><span>freigegeben <b>{eur(stand().freigegeben)} €</b></span><span>noch einbehalten <b>{eur(stand().offen)} €</b></span></p>
        <Show when={stand().offen > 0.5 && darf('rechnung', 'schreiben')}><p><button type="button" class="knopf klein" title="Freigabe der Sicherheit als eigene Rechnung – gegen Bürgschaft (Austausch, VOB/B § 17 Abs. 3) oder nach Ablauf der Verjährungsfrist"
          onClick={() => { const x = rechnungAnlegen(p.lv, 'sicherheit'); if (x.grund) hinweis(x.grund); else springeZu('rechnung', x.id!, { modul: 'ava', ansicht: 'rechnungen' }); }}>Sicherheit freigeben …</button></p></Show>
      </Show>
      <button type="button" class="knopf klein" onClick={() => springeZu('lv', p.lv.id, { modul: 'ava', ansicht: 'lvs' })}>Vertragsbedingungen und Sicherheiten …</button>
    </div>
  );
}

/** Kostenkontrolle (wie im bisherigen Bauportal): alle Vergabeeinheiten des Projekts – Schätzung, bestes Angebot, Auftrag,
 *  beauftragte Nachträge, abgerechnet, noch offen und die Abweichung zur Schätzung. Klick öffnet das LV. */
// Kostenkontrolle als Tabelle (Baustein): je LV eine Zeile – sortieren, Spalten wählen und ordnen wie überall
/** ganze Euro (wie bisher in Überblicken und der Kostenkontrolle) */
const e0 = (n: number) => `${Math.round(n).toLocaleString('de-DE')} €`;
const KK_GELD = ['schaetzung', 'bestes', 'auftrag', 'nachtraege', 'abgerechnet', 'offen', 'abweichung'];
const KOSTENKONTROLLE: ObjektModell = {
  name: 'ava_kostenkontrolle', titel: 'LV', titelMehrzahl: 'LVs', anzeigeFeld: 'lv', sortierFeld: 'nummer', rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [
    { name: 'nummer', titel: 'Nr.', art: 'text', inListe: true, breite: 44 }, { name: 'lv', titel: 'LV', art: 'text', inListe: true, breite: 200 },
    { name: 'stand', titel: 'Stand', art: 'text', inListe: true, breite: 90 },
    { name: 'schaetzung', titel: 'Schätzung', art: 'zahl', inListe: true, breite: 84 }, { name: 'bestes', titel: 'bestes Angebot', art: 'zahl', inListe: true, breite: 104 },
    { name: 'auftrag', titel: 'Auftrag', art: 'zahl', inListe: true, breite: 84 }, { name: 'nachtraege', titel: 'Nachträge', art: 'zahl', inListe: true, breite: 84 },
    { name: 'abgerechnet', titel: 'abgerechnet', art: 'zahl', inListe: true, breite: 90 }, { name: 'offen', titel: 'noch offen', art: 'zahl', inListe: true, breite: 84 },
    { name: 'abweichung', titel: 'Abw. zur Schätzung', art: 'zahl', inListe: true, breite: 90 },
  ],
};
export function Kostenkontrolle(p: Mitte): JSX.Element {
  const zeilen = createMemo((): Zeile[] => p.zeilen().filter((l) => !l.werte.archiviert).map((l) => {
    const z = lvZahlen(l.id);
    const firma = z.auftrag ? name(z.auftrag.werte.bieter) : '';
    return { id: l.id, geloescht: false, werte: { nummer: String(l.werte.nummer ?? ''), lv: String(l.werte.name ?? ''), unter: [sicht.gewerk?.[String(l.werte.gewerk ?? '')]?.werte.name, firma].filter(Boolean).join(' · '),
      angebote: z.angebote, stand: KK_STAND[String(l.werte.status ?? '')] ?? '', ...kostenZeile(z) } };
  }));
  const zelle = (f: Feld, z: Zeile): JSX.Element | undefined => {
    // wie bisher: LV fett, darunter Gewerk · Firma; unter dem besten Angebot, wie viele es gibt; ganze Euro; Abweichung in % (rot ab +5 %)
    if (f.name === 'lv') return <span class="kk-zwei"><b>{String(z.werte.lv)}</b><small class="still-text">{String(z.werte.unter ?? '')}</small></span>;
    if (!KK_GELD.includes(f.name)) return undefined;
    const n = z.werte[f.name] as number | null;
    if (f.name === 'bestes') return <span class="kk-zwei zahl"><span>{n == null ? '–' : e0(n)}</span><Show when={z.werte.angebote}><small class="still-text">{String(z.werte.angebote)} {z.werte.angebote === 1 ? 'Angebot' : 'Angebote'}</small></Show></span>;
    if (f.name !== 'abweichung') return <span class="zahl">{n == null ? '–' : e0(n)}</span>;
    const pz = z.werte.prozent as number | null;
    return pz == null ? <span /> : <span class="zahl" classList={{ 'gefahr-text': pz > 5 }} title={`${n! > 0 ? '+' : ''}${eur(n!)} €`}>{`${pz >= 0 ? '+' : ''}${Math.round(pz)} %`}</span>;
  };
  // wie bisher „Export“: die Tabelle als Excel (Zahlen als Zahlen)
  const excel = () => {
    const F = KOSTENKONTROLLE.felder, kopf = F.map((f) => f.titel);
    const Z = zeilen().map((z) => F.map((f) => { const w = z.werte[f.name]; return typeof w === 'number' ? w : String(w ?? ''); }));
    herunterladen(new Blob([xlsxSchreiben([kopf, ...Z], 'Kostenkontrolle')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Kostenkontrolle ${heute()}.xlsx`);
  };
  createEffect(() => p.setKnoepfe([{ titel: 'Export', zeichen: 'export', gruppe: 'Datei', rechts: true, gesperrt: !zeilen().length, tun: excel },
    { titel: 'Drucken', zeichen: 'drucken', gruppe: 'Datei', rechts: true, gesperrt: !zeilen().length || !projektId(), tun: () => druckOeffnen('ava.kostenkontrolle', projektId()!) }]));
  return (
    <div class="preisspiegel-flaeche">
      <p class="still-text klein-text">Alle Vergabeeinheiten des Projekts: Schätzung im LV, bestes Angebot, Auftrag und beauftragte Nachträge (nach Nachlass), anerkannte Abrechnung. Klick öffnet das LV.</p>
      <Tabelle modell={KOSTENKONTROLLE} zeilen={zeilen()} gewaehlt={p.gewaehlt()} onWahl={(id) => { if (id) springeZu('lv', id, { modul: 'ava', ansicht: 'lv' }); }} leer="Noch kein LV im Projekt." zelle={zelle}
        zeilenHoehe={46}
        summe={(f, l) => { const S = (n: string) => l.reduce((s, z) => s + ((z.werte[n] as number | null) ?? 0), 0);
          if (f.name === 'nummer') return ''; if (f.name === 'lv') return 'Summe netto';
          if (f.name === 'abweichung') { const v = l.reduce((s, z) => s + (z.werte.prozent == null ? 0 : (z.werte.schaetzung as number) + (z.werte.abweichung as number)), 0), sch = l.reduce((s, z) => s + (z.werte.prozent == null ? 0 : (z.werte.schaetzung as number)), 0);
            return sch ? `${v >= sch ? '+' : ''}${Math.round((v / sch - 1) * 100)} %` : ''; }
          return KK_GELD.includes(f.name) ? e0(S(f.name)) : undefined; }} />
    </div>
  );
}

/** Bieterliste als Excel (wie bisher): Firma, Ansprechperson, Telefon, E-Mail, angeschrieben, Rückmeldung, nächster Anruf, Angebot. */
function bieterlisteExcel(lvText: string, bieter: Zeile[]): void {
  const k = (a: Zeile) => sicht.kontakt?.[String(a.werte.bieter ?? '')]?.werte ?? {};
  const tag = (w: unknown) => (w ? new Date(`${String(w).slice(0, 10)}T12:00:00`) : null);
  const zeilen = [['Bieter:in', 'Ansprechperson', 'Telefon', 'E-Mail', 'angeschrieben', 'Rückmeldung', 'nächster Anruf', 'Angebot eingegangen'],
    ...bieter.map((a) => [name(a.werte.bieter), String(a.werte.ansprechpartner || k(a).ansprechpartner || ''), String(k(a).telefon || k(a).mobil || ''), adresseVon(a), tag(a.werte.angeschrieben),
      RUECKMELDUNGEN.find((r) => r.wert === (a.werte.rueckmeldung || 'offen'))?.titel ?? '', tag(a.werte.nachfassen), tag(a.werte.eingang)])];
  herunterladen(new Blob([xlsxSchreiben(zeilen, 'Bieterliste')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Bieterliste ${lvText} ${heute()}.xlsx`);
}

/** Unterlagen für die Bieter:innen (wie bisher): die Dokumente, die beim LV liegen – Pläne, Dateien aus dem Projektordner, vom Rechner. */
const unterlagenVon = (l: Zeile) => [...lebendeMit('dokument', 'bezug', l.id)].sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de'));
/** Was davon nicht mitgeht (je LV gemerkt, Kennungen „a,b“). */

/** Was mit einem LV an die Bieter:innen geht: LV als PDF, GAEB X83 (abschaltbar) und die Unterlagen, die mitgehen sollen. */
function lvAnhaenge(l: Zeile): { titel: string; anhang: Anhang }[] {
  const dateiname = nummerUndName(l.werte);
  return [{ titel: `LV ${dateiname}.pdf`, anhang: { art: 'druck', ausdruck: 'ava.lv', id: l.id } },
    ...(l.werte.versand_ohne_x83 === true ? [] : [{ titel: `LV ${dateiname}.X83`, anhang: { art: 'x83' as const, id: l.id } }]),
    ...unterlagenVon(l).map((d) => ({ titel: String(d.werte.name ?? 'Dokument'), anhang: { art: 'dokument' as const, id: d.id } }))];
}

/** Mail-Dialog für einen Lauf (Versand, Erinnern, Nachversand) – nur: diese Firmen (einzeln, z. B. aus dem Nachverfolgen). */
// Online-Angebot (06.12.2026): je Bieter:in ein eigener Link ins Partnerportal, gültig bis zur Angebotsabgabe – derselbe Weg für einzelne LVs
// und den gemeinsamen Versand (dort dazu ein Link für alle LVs einer Firma, Entscheidung 14.12.2026)
type Link = { id: string; schluessel: string; neu: boolean };
/** Der Link zu einem Angebot: der schon angelegte, sonst ein neuer (angelegt erst beim Senden) */
const angebotLink = (a: Zeile): Link => {
  const f = lebende('freigabe').find((x) => x.werte.inhalt === 'angebot' && x.werte.ziel === a.id && x.werte.zurueckgezogen !== true);
  return f ? { id: f.id, schluessel: String(f.werte.schluessel), neu: false } : { id: neueKennung(), schluessel: neuerSchluessel(), neu: true };
};
const linkBefehl = (x: Link, l: Zeile, firma: string, inhalt: 'angebot' | 'angebote', ziel: string, abgabe: Wert | undefined): Vorlage => ({ objekt: 'freigabe', art: 'anlegen', objektId: x.id, werte: {
  projekt: String(l.werte.projekt), name: name(firma), kontakt: firma, inhalt, ziel, stand: null, optionen: null,
  gueltig_bis: abgabe ? String(abgabe).slice(0, 10) : null, zurueckgezogen: false, schluessel: x.schluessel, erstellt: new Date().toISOString() } });
/** Der Absatz mit {link} in der Mail – nur, wenn der Text den Platzhalter nicht schon hat */
const mitLinkAbsatz = (text: string, abgabe: Wert | undefined) => (text.includes('{link}') ? text : text.replace(/\n\nMit freundlichen Grüßen/, `\n\nIhr Angebot können Sie direkt online abgeben – der Link gilt nur für Sie${abgabe ? `, bis zur Angebotsabgabe am ${datumText(abgabe)}` : ''}:\n{link}\nBeim ersten Aufruf legen Sie ein Passwort fest; danach öffnen Sie die Seite immer mit diesem Link und Ihrem Passwort.\n\nMit freundlichen Grüßen`));
export function versandOeffnen(l: Zeile, lauf: Lauf, nur?: Zeile[]): void {
  const b = angeboteVon(l.id), pw = sicht.projekt?.[String(l.werte.projekt)]?.werte, bw = sicht.buero?.[BUERO_ID]?.werte;
  // Bieterfragen: die beantworteten, noch nicht verschickten Fragen dieses LV stehen als {fragen} im Text
  // je Bieter:in nur die Fragen, deren Antwort an sie geht (16.12.2026: „Antwort an“ alle oder einzelne) – {fragen} je Mail
  // gehen alle Antworten an alle, steht der Text gleich fertig im Dialog; sonst setzt der Versand {fragen} je Mail
  const fragen = lauf === 'antworten' ? offeneAntworten(lebendeMit('bieterfrage', 'lv', l.id)) : [], jeMail = fragen.some((f) => String(f.werte.antwort_an ?? ''));
  const mehr: Record<string, string> = lauf === 'antworten' && !jeMail ? { fragen: fragenText(fragen) } : {};
  const fragenFuer = (k: string) => { const a = b.find((x) => x.werte.bieter === k); return a ? fragen.filter((f) => antwortAn(f, a.id)) : []; };
  const t = laufText(lauf, l.werte, pw, bw, false, mehr);
  const von = (k: string) => b.find((a) => a.werte.bieter === k);
  // Online-Angebot (06.12.2026): je Bieter:in ein eigener Link ins Partnerportal, gültig bis zur Angebotsabgabe – {link} je Firma
  const lw = wirksameWerte(modell('lv'), l.werte), online = lw.online_angebot === true && (lauf === 'versand' || lauf === 'erinnerung');
  const links = new Map<string, Link>();
  if (online) {
    for (const a of b) links.set(a.id, angebotLink(a));
    t.text = mitLinkAbsatz(t.text, lw.abgabe);
  }
  mailSchreiben({ titel: nur?.length === 1 ? `${LAEUFE[lauf].titel}: ${name(nur[0]!.werte.bieter)}` : LAEUFE[lauf].titel, projekt: String(l.werte.projekt ?? '') || undefined, betreff: t.betreff, text: t.text,
    ids: (nur ?? b).map((a) => String(a.werte.bieter)), vorab: (nur ?? vorab(lauf, b)).filter((a) => lauf !== 'antworten' || fragen.some((f) => antwortAn(f, a.id))).map((a) => String(a.werte.bieter)),
    an: (k) => { const a = von(k); return a ? adresseVon(a) : undefined; }, anrede: (k) => { const a = von(k); return a ? anredeVonAngebot(a) : undefined; },
    vorlage: laufText(lauf, l.werte, pw, bw, true, mehr),
    merken: darf('lv', 'schreiben') ? { titel: 'Text für dieses LV merken', tun: (bt, tx) => [{ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { versand_texte: textMerken(lauf, l.werte, pw, bw, bt, tx, mehr) } }] } : undefined,
    anhaenge: LAEUFE[lauf].unterlagen ? lvAnhaenge(l) : undefined,
    quelle: (k) => `angebot|${von(k)?.id ?? ''}`,
    platzhalter: online ? (k) => { const a = von(k), x = a ? links.get(a.id) : undefined; return { link: x ? partnerLink(x.schluessel) : '' }; }
      : jeMail ? (k) => ({ fragen: fragenText(fragenFuer(k)) }) : undefined,
    jeEmpfaenger: true,
    dazu: (ks) => [
      ...(lauf === 'versand' ? b.filter((a) => ks.includes(String(a.werte.bieter)) && !a.werte.angeschrieben).map((a) => ({ objekt: 'angebot', art: 'aendern' as const, objektId: a.id, werte: { angeschrieben: heute() } })) : []),
      ...(lauf === 'absage' ? b.filter((a) => ks.includes(String(a.werte.bieter)) && !a.werte.abgesagt).map((a) => ({ objekt: 'angebot', art: 'aendern' as const, objektId: a.id, werte: { abgesagt: heute() } })) : []),
      ...fragen.map((f) => ({ objekt: 'bieterfrage', art: 'aendern' as const, objektId: f.id, werte: { verschickt_am: heute() } })),
      // die Links der angeschriebenen Firmen, die noch keinen haben
      ...b.filter((a) => ks.includes(String(a.werte.bieter)) && links.get(a.id)?.neu).map((a) => linkBefehl(links.get(a.id)!, l, String(a.werte.bieter), 'angebot', a.id, lw.abgabe)),
    ] });
}

/** Wie bisher beim Entfernen einer schon angeschriebenen Firma: „Bitte nicht beachten“ über den Mail-Dialog (nichts automatisch). */
function bitteNichtBeachten(l: Zeile, a: Zeile): void {
  const lvName = nummerUndName(l.werte);
  mailSchreiben({ titel: `Bitte nicht beachten: ${name(a.werte.bieter)}`, projekt: String(l.werte.projekt ?? '') || undefined, ids: [String(a.werte.bieter)],
    an: () => adresseVon(a), anrede: () => anredeVonAngebot(a), betreff: `Bitte nicht beachten – ${lvName}`,
    text: `{anrede}\n\nunsere Anfrage zu „${lvName}“ hat Sie versehentlich erreicht. Bitte betrachten Sie sie als gegenstandslos – ein Angebot ist nicht nötig.\n\nMit freundlichen Grüßen\n\n${String(sicht.buero?.[BUERO_ID]?.werte.name ?? '')}` });
}

/** Unterlagen für die Bieter:innen (wie bisher): LV als PDF (immer), GAEB X83 (an/aus) und die Dokumente beim LV – je mit „Entfernen“,
 *  dazu „Vom Rechner …“ und „Aus dem Projektordner …“. Neu seit dem letzten Versand steht dabei. */
/** neben: im gemeinsamen Versand mehrerer LVs (12.12.2026) – dieselben Unterlagen je LV nebeneinander, hineingezogene Dateien gehören dann keinem LV allein */
/** Unterlagen für die Bieter:innen – eines LV oder mehrerer im gemeinsamen Versand (Wunsch 14.12.2026: die Optionen einmal für alle,
 *  je LV nur seine Dateien). Häkchen „mitschicken“ und „Online-Angebot“ setzen das Feld an allen LVs; Dazunehmen legt die Datei zu jedem LV. */
function Unterlagen(p: { lvs: Zeile[]; stand: (l: Zeile) => string; mehrere?: boolean }): JSX.Element {
  const L = () => p.lvs, name = (l: Zeile) => nummerUndName(l.werte), projekt = () => String(L()[0]?.werte.projekt ?? '');
  const schreiben = () => darf('lv', 'schreiben');
  const feld = (n: string) => modell('lv').felder.find((f) => f.name === n)!;
  const zuletzt = (l: Zeile) => lebende('nachricht').filter((x) => String(x.werte.anhaenge ?? '').includes(`x83|${l.id}`) || String(x.werte.anhaenge ?? '').includes(`druck|ava.lv|${l.id}`))
    .map((x) => String(x.werte.verschickt_am ?? '').slice(0, 10)).filter(Boolean).sort().at(-1) ?? '';
  // ein Häkchen für alle: an, wenn es an allen LVs an ist; setzen schreibt alle in einem Schritt
  const alle = (f: (l: Zeile) => boolean) => L().every(f);
  const setzen = (werte: (l: Zeile) => Werte, titel: string) => ausfuehrenMehrere(L().map((l) => ({ objekt: 'lv', art: 'aendern' as const, objektId: l.id, werte: werte(l) })), titel);
  const online = (l: Zeile) => wirksameWerte(modell('lv'), l.werte).online_angebot === true;
  // Dateien je LV (Wunsch 15.12.2026 – vorher einmal für alle gewählten LVs)
  const [ordner, setOrdner] = createSignal<Zeile | null>(null);
  const zu = (l: Zeile) => ({ objekt: 'lv', id: l.id, titel: `LV ${name(l)}`, art: 'unterlage' });
  const ausOrdner = async (l: Zeile, liste: Gewaehlt[]) => {
    setOrdner(null);
    for (const { pfad, groesse: bytes } of liste) {
      try { await ruf('/api/dokument/verweis', { id: neueKennung(), projekt: String(l.werte.projekt ?? ''), pfad, groesse: bytes, art: 'Unterlage für die Bieter:innen', bezug_objekt: 'lv', bezug: l.id }); hinweis(`„${pfad.split('/').pop()}“ bei den Unterlagen von LV ${name(l)}`); }
      catch (e) { fehlerMelden(e); }
    }
  };
  const mitZahl = (l: Zeile) => 1 + (l.werte.versand_ohne_x83 === true ? 0 : 1) + unterlagenVon(l).length;
  // wie bisher: hineingezogene Dateien werden Unterlagen des LV (nur beim einzelnen LV – im gemeinsamen Versand über „Vom Rechner …“)
  if (!p.mehrere) { createEffect(() => { const l = L()[0]; setAblageZiel(l && darf('dokument', 'schreiben') ? { titel: `Unterlage für die Bieter:innen · ${zu(l).titel}`, dateien: (f) => dokumenteAblegen(f, { zu: zu(l) }) } : undefined); }); onCleanup(() => setAblageZiel(undefined)); }
  const dateienDes = (l: Zeile) => <>
    {/* je LV neben dem LV (Wunsch 15.12.2026 – vorher oben rechts bzw. einmal für alle): Termine, Ausschreibungsdaten, was fürs Deckblatt fehlt, Dateien */}
    <div class="vr-lvkopf"><Show when={p.mehrere}><h4 class="vr-lv">LV {name(l)} · {mitZahl(l)} {mitZahl(l) === 1 ? 'Datei' : 'Dateien'}</h4></Show>
      <div class="vr-termine">
        <FeldEingabe kurz klein feld={feld('abgabe')} wert={l.werte.abgabe ?? null} gesperrt={!schreiben()} onWert={(w) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { abgabe: w } }, `Abgabe der Angebote · LV ${name(l)}`)} />
        <FeldEingabe kurz klein feld={feld('rueckmeldung_bis')} wert={l.werte.rueckmeldung_bis ?? null} gesperrt={!schreiben()} onWert={(w) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { rueckmeldung_bis: w } }, `Rückmeldung bis · LV ${name(l)}`)} />
      </div>
      <div class="vr-lvknoepfe">
        <Show when={fehltAmLv(l).length}>{(_) => { const n = () => fehltAmLv(l).length; return <button type="button" class="knopf klein gefahr-text" title={`Fehlt fürs Deckblatt: ${fehltAmLv(l).map((x) => modell(x.amProjekt ? 'projekt' : 'lv').felder.find((f) => f.name === x.feld)?.titel ?? x.feld).join(', ')}`}
          onClick={() => angabenFragen([l])}>{n()} {n() === 1 ? 'Angabe fehlt' : 'Angaben fehlen'} – ausfüllen …</button>; }}</Show>
        <button type="button" class="knopf klein" title="Ausschreibungsdaten dieses LV: Vergabenummer, Fristen, Ausführung, Kostenansatz" onClick={() => ausschreibungsdatenOeffnen({ projekt: String(l.werte.projekt), lv: l })}><Zeichen name="bearbeiten" groesse={14} /> Ausschreibungsdaten</button>
      </div></div>
    <div class="vr-datei"><Zeichen name="pdf" groesse={16} /><span><b>LV {name(l)}.pdf</b><small>LV ohne Preise – entsteht beim Senden aus dem aktuellen Stand</small></span>
      <span class="pille">immer dabei</span><span class="vr-stand">{p.stand(l)}</span><button type="button" class="knopf klein" onClick={() => druckOeffnen('ava.lv', l.id)}>Ansehen</button></div>
    <Show when={l.werte.versand_ohne_x83 !== true}>
      <div class="vr-datei"><Zeichen name="datei_runter" groesse={16} /><span><b>LV {name(l)}.x83</b><small>LV als GAEB-Datei – für die Kalkulation der Bieter:innen</small></span>
        <span class="vr-stand">{p.stand(l)}</span></div></Show>
    <For each={unterlagenVon(l)}>{(d) => (
      <div class="vr-datei"><Zeichen name="dateien" groesse={16} /><span><b>{String(d.werte.name ?? '')}</b><small>{d.werte.ort === 'ablage' ? 'im Projektordner' : 'im Bauportal'}{d.werte.groesse ? ` · ${groesse(Number(d.werte.groesse))}` : ''}</small></span>
        <span class="vr-stand">{zuletzt(l) && String(d.werte.eingang ?? '') > zuletzt(l) ? 'neu seit dem letzten Versand' : zuletzt(l) ? `verschickt am ${datum(zuletzt(l))}` : 'noch nicht verschickt'}</span>
        <button type="button" class="knopf klein" onClick={() => dateiZeigen([{ name: String(d.werte.name ?? 'Dokument'), url: `/api/dokument/original/${d.id}`, laden: `/api/dokument/original/${d.id}` }], String(d.werte.name ?? 'Dokument'))}>Ansehen</button>
        <Show when={darf('dokument', 'schreiben')}><button type="button" class="knopf klein" title={d.werte.ort === 'ablage' ? 'Nicht mehr mitschicken – die Datei bleibt im Projektordner' : 'Nicht mehr mitschicken – die Datei bleibt im Bauportal (Papierkorb)'}
          onClick={() => ausfuehren({ objekt: 'dokument', art: 'loeschen', objektId: d.id }, `„${String(d.werte.name ?? '')}“ nicht mehr bei den Unterlagen`)}>Entfernen</button></Show></div>)}</For>
    <Show when={darf('dokument', 'schreiben')}>{(_) => { let wahl!: HTMLInputElement; return (
      <div class="reihe vr-dazu">
        {/* „Aus dem Projektordner“ links (Wunsch 12.12.2026) */}
        <button type="button" class="knopf klein" disabled={!mitProjektordner(projekt())} onClick={() => setOrdner(l)}
          title={mitProjektordner(projekt()) ? `Eine Datei aus dem Projektordner für LV ${name(l)} – sie bleibt, wo sie ist` : OHNE_ORDNER}>Aus dem Projektordner …</button>
        <button type="button" class="knopf klein" title={`Dateien vom Rechner für LV ${name(l)}${p.mehrere ? '' : ' (oder hierher ziehen)'} – sie werden im Ordner der Ausschreibung abgelegt`} onClick={() => wahl.click()}>Vom Rechner …</button>
        <input ref={wahl} type="file" multiple hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length) dokumenteAblegen(f, { zu: zu(l) }); }} />
      </div>); }}</Show>
  </>;
  return (
    <section class="vr-unterlagen" aria-label="Unterlagen für die Bieter:innen">
      <h3>Unterlagen für die Bieter:innen{p.mehrere ? ` · ${L().length} LVs` : ` · ${mitZahl(L()[0]!)} ${mitZahl(L()[0]!) === 1 ? 'Datei' : 'Dateien'}`}</h3>
      <For each={L()}>{dateienDes}</For>
      {/* einmal für alle (14.12.2026) */}
      <div class="vr-optionen">
        <label class="vr-mit"><input type="checkbox" disabled={!schreiben()} checked={alle((l) => l.werte.versand_ohne_x83 !== true)} onChange={(e) => { const an = e.currentTarget.checked; setzen(() => ({ versand_ohne_x83: !an }), 'GAEB-Datei mitschicken'); }} /> GAEB-Datei (X83) mitschicken</label>
        {/* Online-Angebot (Feld am LV, erbt die Vorgabe des Büros): die Mail bekommt dann je Firma ihren Link */}
        <label class="vr-mit" title={alle(online) ? 'Jede Firma bekommt in der Mail ihren eigenen Link – Preise online eintragen oder GAEB hochladen, bis zur Angebotsabgabe' : 'Aus – die Firmen geben ihr Angebot wie bisher ab'}>
          <input type="checkbox" disabled={!schreiben()} checked={alle(online)} onChange={(e) => { const an = e.currentTarget.checked; setzen(() => ({ online_angebot: an }), 'Angebot online abgeben lassen'); }} /> Online-Angebot (Link je Bieter:in)</label>
      </div>
      <Show when={!p.mehrere}><p class="still-text klein-text">„An Bieter:innen senden“ legt je Firma eine Mail in den Postausgang; PDF und X83 entstehen beim Verschicken aus dem dann aktuellen Stand, die übrigen Unterlagen gehen im Original mit.</p></Show>
      <Show when={ordner()} keyed>{(l) => <ProjektDateiWahl projekt={projekt()} titel={`Unterlagen für die Bieter:innen · LV ${name(l)}`} onWahl={(x) => void ausOrdner(l, x)} onZu={() => setOrdner(null)} />}</Show>
    </section>
  );
}

/** Bisher verschickt (wie bisher): je Lauf Betreff, Tag, wer, Anzahl Mails und Fehler – aus den Nachrichten an die Bieter:innen. */
function BisherVerschickt(p: { bieter: Zeile[] }): JSX.Element {
  const laeufe = createMemo(() => {
    const ids = new Set(p.bieter.map((a) => `angebot|${a.id}`)), je = new Map<string, Zeile[]>();
    for (const n of lebende('nachricht').filter((x) => ids.has(String(x.werte.quelle ?? '')))) { const k = `${String(n.werte.betreff ?? '')}|${String(n.werte.verschickt_am || '').slice(0, 10)}`; je.set(k, [...(je.get(k) ?? []), n]); }
    return [...je.values()].map((l) => ({ betreff: String(l[0]!.werte.betreff ?? ''), am: String(l[0]!.werte.verschickt_am ?? '').slice(0, 10), n: l.length,
      wartet: l.filter((x) => x.werte.stand === 'wartet' || x.werte.stand === 'zurueckgehalten').length, fehler: l.filter((x) => x.werte.stand === 'fehler').length })).sort((a, b) => b.am.localeCompare(a.am));
  });
  return <Show when={laeufe().length}><section class="vr-bisher" aria-label="Bisher verschickt"><h3 class="vr-titel">Bisher verschickt</h3>
    <ul><For each={laeufe()}>{(l) => <li><b>{l.betreff}</b> · {l.am ? datum(l.am) : 'noch im Postausgang'} · {l.n} {l.n === 1 ? 'Mail' : 'Mails'}{l.wartet ? ` · ${l.wartet} warten` : ''}<Show when={l.fehler}><span class="gefahr-text"> · {l.fehler} Fehler</span></Show></li>}</For></ul>
  </section></Show>;
}

/** Versand & Rücklauf (wie im bisherigen Bauportal): je LV die angeschriebenen Bieter:innen – Rückmeldung, Nachfassen, Eingang –
 *  mit Fristen und Zählern; Unterlagen als PDF und GAEB X83 – verschickt über die zentrale Versandstelle (Postausgang). */
export function Versand(p: Mitte): JSX.Element {
  const lv = () => lvVon(p);
  const bieter = createMemo(() => (lv() ? angeboteVon(lv()!.id) : []));
  const z = createMemo(() => ruecklaufZaehlen(bieter()));
  const [dazu, setDazu] = createSignal(false);
  /** Häkchen an den LVs im Baum (wie bisher): ab zwei die Bieter:innen aller zusammen – eine Mail je Firma. Das offene LV ist von Anfang an
   *  angehakt (Wunsch 16.12.2026) – das erste weitere Häkchen nimmt es mit. */
  const [mehr, setMehr] = createSignal<string[]>([]);
  const wahlLvs = () => (mehr().length > 1 ? mehr().map((id) => sicht.lv?.[id]).filter((x): x is Zeile => !!x && !x.geloescht) : lv() ? [lv()!] : []);
  const haken = { an: (id: string) => (mehr().length ? mehr().includes(id) : id === lv()?.id), onHaken: (id: string, an: boolean) => setMehr((m) => {
    if (!m.length && !an && id === lv()?.id) return m;   // das offene LV allein bleibt angehakt – es ist das LV der Seite
    const n = m.filter((x) => x !== id);
    if (!an) { if (n.length === 1) { lvWaehlen(p, n[0]!); return []; } return n; }   // bleibt eins übrig: das ist dann das LV der Seite
    return [...(n.length === 0 && lv() && lv()!.id !== id ? [lv()!.id] : n), id].slice(0, 12);
  }) };
  /** Wie bisher je Datei: noch nicht verschickt · wartet im Postausgang · verschickt am … (aus den Nachrichten mit diesen Unterlagen) */
  const unterlagenStand = createMemo(() => {
    const l = lv(); if (!l) return '';
    const n = lebende('nachricht').filter((x) => String(x.werte.anhaenge ?? '').includes(`x83|${l.id}`));
    const am = n.map((x) => String(x.werte.verschickt_am ?? '')).filter(Boolean).sort().at(-1);
    if (am) return `verschickt am ${am.slice(8, 10)}.${am.slice(5, 7)}.${am.slice(0, 4)}`;
    return n.some((x) => x.werte.stand === 'wartet') ? 'wartet im Postausgang' : n.some((x) => x.werte.stand === 'zurueckgehalten') ? 'zurückgehalten (Testserver)' : 'noch nicht verschickt';
  });
  /** Ein Lauf über den einen Mail-Dialog: Unterlagen entstehen beim Versand, „angeschrieben am“ hält derselbe Schritt fest. nur: diese Firmen
   *  (einzeln senden, „bitte nicht beachten“) – sonst alle, vorab angehakt wie der Lauf es will. */
  // vor dem ersten Versand: fehlt etwas fürs Deckblatt, fragt erst der Assistent (Wunsch 15.12.2026)
  const anBieter = (lauf: Lauf, nur?: Zeile[]) => { const l = lv()!; if (lauf === 'versand') vorDemVersand([l], () => versandOeffnen(l, lauf, nur)); else versandOeffnen(l, lauf, nur); };
  const nochNicht = () => bieter().filter((a) => !a.werte.angeschrieben && adresseVon(a).includes('@') && a.werte.rueckmeldung !== 'gibt_nicht_ab');
  createEffect(() => p.setKnoepfe([
    ...(wahlLvs().length && darf('angebot', 'schreiben') ? [{ titel: 'Bieter:in', zeichen: 'person_neu', gruppe: 'Neu', tun: () => setDazu(true) }] : []),
    ...(lv() && bieter().length ? (['versand', 'erinnerung', 'nachversand', 'antworten', 'absage'] as Lauf[]).map((l) => ({ titel: LAEUFE[l].knopf, zeichen: l === 'erinnerung' ? 'glocke' : 'senden', gruppe: 'Versand',
      // Absagen erst nach der Vergabe: wenn ein Angebot beauftragt ist und es unterlegene mit Angebot gibt
      // warum der Knopf grau ist, steht am Knopf (Wunsch 11.12.2026 – „Bieterfragen beantworten“ war grau, ohne dass man erfuhr, warum)
      ...(!darf('nachricht', 'schreiben') ? {} : l === 'antworten' && !bieter().some((a) => a.werte.angeschrieben) ? { hilfe: 'Gesperrt: Es ist noch niemand angeschrieben.' }
        : l === 'antworten' && !offeneAntworten(lebendeMit('bieterfrage', 'lv', lv()!.id)).length ? { hilfe: 'Gesperrt: Keine Bieterfrage hat eine Antwort, die noch nicht verschickt ist. Antwort eintragen: unter „Nachverfolgen“ in der Spalte „Fragen“ die Frage öffnen.' }
        : l === 'absage' && !bieter().some((a) => a.werte.beauftragt === true) ? { hilfe: 'Gesperrt: Absagen gehen erst nach der Vergabe.' }
        : l !== 'versand' && l !== 'absage' && l !== 'antworten' && !bieter().some((a) => a.werte.angeschrieben) ? { hilfe: 'Gesperrt: Es ist noch niemand angeschrieben.' } : {}),
      gesperrt: !darf('nachricht', 'schreiben') || (l === 'antworten' ? !offeneAntworten(lebendeMit('bieterfrage', 'lv', lv()!.id)).length || !bieter().some((a) => a.werte.angeschrieben) : l === 'absage' ? !bieter().some((a) => a.werte.beauftragt === true) || !vorab('absage', bieter()).length : l !== 'versand' && !bieter().some((a) => a.werte.angeschrieben)), tun: () => anBieter(l) })) : []),
    { titel: 'Nachverfolgen', zeichen: 'telefon', gruppe: 'Nachverfolgen', tun: () => springeZu('lv', lv()?.id ?? '', { modul: 'ava', ansicht: 'nachverfolgen' }) },
    // Wunsch 09.12.2026: die Seite des Online-Angebots so ansehen, wie die Bieter:innen sie bekommen (ohne Link, Eingaben gesperrt)
    // im gemeinsamen Versand (14.12.2026): die Übersicht des Links für alle LVs, von dort je LV seine Seite
    ...(wahlLvs().length ? [{ titel: 'Bieteransicht', zeichen: 'personen', gruppe: 'Ansicht', tun: () => { const l = wahlLvs();
      window.open(l.length > 1 ? `/api/bieteransicht/sammel/${l.map((x) => encodeURIComponent(x.id)).join(',')}` : `/api/bieteransicht/${encodeURIComponent(l[0]!.id)}`, '_blank', 'noopener'); } }] : []),
    ...(lv() && bieter().length ? [{ titel: 'Bieterliste', zeichen: 'drucken', gruppe: 'Datei', rechts: true, tun: (e: MouseEvent) => {
      const l = lv()!, lvText = `LV ${String(l.werte.nummer ?? '')} ${String(l.werte.name ?? '')}`.trim();
      zeigeMenue(e, [{ titel: 'Drucken (PDF) …', tun: () => verzeichnisDrucken('ava.bieterliste', [{ titel: 'Die Bieter:innen dieses LV', ids: bieter().map((a) => a.id), filter: lvText }]) },
        { titel: 'Excel', tun: () => bieterlisteExcel(lvText, bieter()) }]);
    } }] : []),
  ]));
  return (
    <div class="vr-seite"><div class="vr-inhalt">
      <div class="vr-kopf">
        {/* Wunsch 07.12.2026: das LV oben als Auswahl (statt der Liste links), mit Häkchen vorne – mehrere LVs zusammen verschicken */}
        <div class="vr-lvwahl"><Auswahlliste titel="LV" aussehen="kapsel" wert={lv()?.id ?? null} platzhalter="LV wählen …"
          optionen={lebende('lv').filter((l) => l.werte.projekt === projektId() && !l.werte.archiviert).sort(lvFolge).map((l) => { const n = angeboteVon(l.id).length; return { wert: l.id, titel: `${nummerUndName(l.werte)}${n ? ` · ${n} ${n === 1 ? 'Bieter:in' : 'Bieter:innen'}` : ''}` }; })}
          onWert={(w) => lvWaehlen(p, w)} haken={darf('nachricht', 'schreiben') ? { titel: 'mitverschicken (mehrere LVs, eine Mail je Firma)', an: haken.an, onHaken: haken.onHaken } : undefined} /></div>
      <Show when={mehr().length < 2 && lv()}>
          <div class="vr-zahlen">
            <span>angeschrieben <b>{z().angeschrieben}</b> von {bieter().length}</span><span class="vr-abgegeben">abgegeben <b>{z().abgegeben}</b></span>
            <span>wollen abgeben <b>{z().will_abgeben}</b></span><span class="vr-nicht">geben nicht ab <b>{z().gibt_nicht_ab}</b></span><span>offen <b>{z().offen}</b></span>
          </div>
      </Show>
      </div>
      <Show when={mehr().length < 2} fallback={<MehrereVersand ids={mehr()} onDazu={darf('angebot', 'schreiben') ? () => setDazu(true) : undefined} />}>
      <Show when={lv()} fallback={<LvFehlt />}>
        <Unterlagen lvs={[lv()!]} stand={() => unterlagenStand()} />
        <NetzAufraeumen lv={lv()!} />
        <Show when={nochNicht().length && darf('nachricht', 'schreiben')}>
          <div class="hinweis-kasten vr-jetzt"><span><b>{nochNicht().length} {nochNicht().length === 1 ? 'Bieter:in' : 'Bieter:innen'} noch nicht angeschrieben</b>
            <small> {nochNicht().slice(0, 4).map((a) => name(a.werte.bieter)).join(', ')}{nochNicht().length > 4 ? ' …' : ''}</small>
            <Show when={darf('angebot', 'schreiben')}> <button type="button" class="verweis" onClick={() => setDazu(true)}>Bieter:in hinzufügen</button></Show></span>
            <button type="button" class="knopf haupt" title="Mail-Dialog öffnen – gesendet wird erst dort" onClick={() => anBieter('versand')}>✉ An {nochNicht().length} senden …</button></div>
        </Show>
        <div class="vr-kopfzeile"><h3 class="vr-titel">Bieter:innen</h3>
          <Show when={darf('nachricht', 'schreiben') && bieter().some((a) => a.werte.angeschrieben)}>
            <button type="button" class="knopf klein" title="Die Anfrage noch einmal an alle Bieter:innen (außer „gibt nicht ab“) – im Mail-Dialog, gesendet wird erst dort"
              onClick={() => anBieter('versand', bieter().filter((a) => adresseVon(a).includes('@') && ruecklaufVon(a) !== 'gibt_nicht_ab'))}>✉ Alle erneut senden …</button></Show></div>
        <Show when={bieter().length} fallback={<Show when={!dazu()}><p class="hinweis-kasten">Noch keine Bieter:innen – oben „Bieter:in“: Firmen aus den Adressen wählen (mit passendem Gewerk zuerst). Wer im Preisspiegel ein Angebot hat, steht hier von selbst.</p></Show>}>
          <BieterTabelle bieter={bieter()} onEinzeln={(a) => anBieter('versand', [a])} onBitteNichtBeachten={(a) => bitteNichtBeachten(lv()!, a)} />
          <BisherVerschickt bieter={bieter()} />
        </Show>
      </Show>
      </Show>
      {/* wie bisher die Adressen mit ihren Filtern, darunter wählen – nach dem Übernehmen wieder weg; im gemeinsamen Versand für alle gewählten LVs (14.12.2026) */}
      <Show when={dazu() && wahlLvs().length}><BieterWahl lvs={wahlLvs()} onZu={() => setDazu(false)} /></Show>
      <LvAngabenFenster />
    </div></div>
  );
}

/** Mehrere LVs in einem Versand (wie bisher): Firma je Zeile, je LV eine Spalte (☑ steht drin · ＋ auch dafür anfragen). Gesendet wird über
 *  den einen Mail-Dialog – je Firma eine Mail mit allen ihren LVs und deren Unterlagen; „angeschrieben am“ setzt derselbe Schritt je LV. */
/** Firmen im gemeinsamen Versand je LV-Auswahl, die ohne Haken in der Liste bleiben (solange die Seite offen ist) */
const BEHALTEN = new Map<string, Set<string>>();
function MehrereVersand(p: { ids: string[]; /** „Bieter:in hinzufügen“ im Kasten unten (16.12.2026) */ onDazu?: () => void }): JSX.Element {
  const lvs = createMemo(() => p.ids.map((id) => sicht.lv?.[id]).filter((l): l is Zeile => !!l && !l.geloescht).sort(lvFolge));
  const lvName = (l: Zeile) => nummerUndName(l.werte);
  /** je Firma: ihr Angebot je LV. Eine Firma bleibt in der Liste, auch wenn alle ihre Haken weg sind – bis zum Mülleimer vorne (Wunsch 18.12.2026);
   *  gemerkt für diese LVs, solange die Seite offen ist */
  const schluessel = [...p.ids].sort().join(',');
  const [behalten, setBehalten] = createSignal<Set<string>>(new Set(BEHALTEN.get(schluessel) ?? []));
  const mitAngebot = createMemo(() => {
    const f = new Map<string, Map<string, Zeile>>();
    for (const l of lvs()) for (const a of angeboteVon(l.id)) { const k = String(a.werte.bieter); if (!f.has(k)) f.set(k, new Map()); f.get(k)!.set(l.id, a); }
    return f;
  });
  // neu angefragte Firmen kommen dazu – nur wenn sich die Angebote ändern, nicht die Liste selbst (sonst holte der Mülleimer sie gleich zurück)
  createEffect(on(mitAngebot, (f) => { const neu = [...f.keys()].filter((k) => !untrack(behalten).has(k)); if (neu.length) setBehalten((s) => new Set([...s, ...neu])); }));
  createEffect(() => { BEHALTEN.set(schluessel, behalten()); });
  const firmen = createMemo(() => [...new Set([...mitAngebot().keys(), ...behalten()])].filter((k) => sicht.kontakt?.[k] && !sicht.kontakt[k]!.geloescht)
    .map((k) => ({ k, je: mitAngebot().get(k) ?? new Map<string, Zeile>() })).sort((a, b) => name(a.k).localeCompare(name(b.k), 'de')));
  /** Mülleimer: die Firma aus allen gewählten LVs nehmen – und aus der Liste */
  const firmaWeg = (e: MouseEvent, k: string) => { setBehalten((s) => { const n = new Set(s); n.delete(k); return n; });
    bieterEntfernen(e, [...(mitAngebot().get(k)?.values() ?? [])], (x) => bitteNichtBeachten(sicht.lv![String(x.werte.lv)]!, x)); };
  const erstes = (je: Map<string, Zeile>) => [...je.values()][0];
  const adresse = (x: { k: string; je: Map<string, Zeile> }) => { const a = erstes(x.je); return a ? adresseVon(a) : String(sicht.kontakt?.[x.k]?.werte.email ?? ''); };
  const MODELL = createMemo((): ObjektModell => ({ name: 'ava_versand_mehrere', titel: 'Firma', titelMehrzahl: 'Firmen', anzeigeFeld: 'firma', sortierFeld: 'firma', rechte: { lesen: [], schreiben: [], loeschen: [] },
    felder: [{ name: 'firma', titel: 'Firma', art: 'text', inListe: true, breite: 220 }, { name: 'email', titel: 'E-Mail', art: 'text', inListe: true, breite: 190 },
      // weitere Spalten aus den Adressen, über die Spaltenwahl einzublenden (16.12.2026)
      ...ADRESS_SPALTEN.map(([n, t]) => ({ name: `k_${n}`, titel: t, art: 'text' as const, spalte: true, breite: 140 })),
      ...lvs().map((l) => ({ name: `lv_${l.id}`, titel: lvName(l).slice(0, 18), art: 'text' as const, inListe: true, breite: 90 }))] }));
  const zeilen = createMemo((): Zeile[] => firmen().map((x) => { const k = sicht.kontakt?.[x.k]?.werte ?? {};
    return { id: x.k, geloescht: false, werte: { firma: name(x.k), email: adresse(x), ...Object.fromEntries(ADRESS_SPALTEN.map(([n]) => [`k_${n}`, k[n] ?? null])) } }; }));
  const auswahl = auswahlAnlegen();
  // vorgewählt (wie bisher): mit E-Mail und einem LV, das noch nicht raus ist
  // nur einmal, sobald Firmen da sind (16.12.2026: vorher bei jeder leeren Auswahl – „keine“ oder das letzte Häkchen weg hakte sofort wieder alle an)
  let vorgewaehlt = false;
  createEffect(() => { if (vorgewaehlt || !firmen().length) return; vorgewaehlt = true; auswahl.alle(firmen().filter((x) => adresse(x).includes('@')
    && [...x.je.values()].some((a) => !a.werte.angeschrieben && a.werte.rueckmeldung !== 'gibt_nicht_ab')).map((x) => x.k), true); });
  /** gesendet wird an die angehakten Firmen, die in mindestens einem LV stehen */
  const gewaehlt = createMemo(() => firmen().filter((x) => auswahl.hat(x.k) && x.je.size));
  const anfragen = (l: Zeile, k: string) => ausfuehren({ objekt: 'angebot', art: 'anlegen', objektId: neueKennung(), werte: { projekt: l.werte.projekt ?? null, lv: l.id, bieter: k } }, `${name(k)} auch für ${lvName(l)} anfragen`);
  const zelle = (f: Feld, z: Zeile): JSX.Element | undefined => {
    // vorne der Mülleimer: nur er nimmt die Firma aus der Liste (Wunsch 18.12.2026)
    if (f.name === 'firma') return <span class="vr-name"><span class="vr-firma">{name(z.id)}</span>
      <Show when={darf('angebot', 'loeschen')}><button type="button" class="knopf klein still vr-weg" title="Aus der Bieterliste nehmen – aus allen gewählten LVs (in den Adressen bleibt die Firma)"
        aria-label={`${name(z.id)} aus der Bieterliste nehmen`} onClick={(e) => { e.stopPropagation(); firmaWeg(e, z.id); }}><Zeichen name="loeschen" groesse={14} /></button></Show></span>;
    if (!f.name.startsWith('lv_')) return undefined;
    const l = lvs().find((x) => `lv_${x.id}` === f.name)!, a = () => mitAngebot().get(z.id)?.get(l.id);
    // normale Haken je LV (Wunsch 18.12.2026): an = für dieses LV anfragen, aus = aus diesem LV nehmen (angeschrieben fragt nach, beauftragt geht
    // über den Löschassistenten) – die Firma bleibt in der Liste. Der Haken zeigt immer den Stand der Daten, auch wenn das Nachfragen abgebrochen wird.
    return <label class="vm-lv" title={a() ? `${name(z.id)} aus ${lvName(l)} nehmen` : `${name(z.id)} auch für ${lvName(l)} anfragen`} onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={!!a()} disabled={!darf('angebot', a() ? 'loeschen' : 'schreiben')} aria-label={`${name(z.id)} – ${lvName(l)}`}
        onChange={(e) => { const el = e.currentTarget, x = a(); if (x) bieterEntfernen(e as unknown as MouseEvent, x, (y) => bitteNichtBeachten(l, y)); else anfragen(l, z.id); el.checked = !!a(); }} />
      <Show when={a()?.werte.angeschrieben}><small> ✉ {datum(a()!.werte.angeschrieben)}</small></Show></label>;
  };
  const senden = () => {
    const ks = gewaehlt(), pw = sicht.projekt?.[String(lvs()[0]!.werte.projekt)]?.werte, bw = sicht.buero?.[BUERO_ID]?.werte;
    const je = (k: string) => lvs().filter((l) => firmen().find((x) => x.k === k)?.je.has(l.id));
    const t = sammelText(pw, bw);
    // Online-Angebot (14.12.2026): je LV mit Online-Angebot der Link der Firma; hat sie mehrere, steht in der Mail ein Link für alle
    const online = (l: Zeile) => wirksameWerte(modell('lv'), l.werte).online_angebot === true;
    const angebotIn = (k: string, l: Zeile) => firmen().find((x) => x.k === k)?.je.get(l.id);
    const links = new Map<string, Link>(), sammel = new Map<string, { link: Link; ziel: string; abgabe: Wert | undefined }>();
    for (const x of ks) {
      const mit = je(x.k).filter(online).map((l) => ({ l, a: angebotIn(x.k, l)! })).filter((y) => y.a);
      for (const { a } of mit) links.set(a.id, angebotLink(a));
      if (mit.length < 2) continue;
      const ziel = mit.map(({ a }) => links.get(a.id)!.id).sort().join(','), abgabe = mit.map(({ l }) => String(l.werte.abgabe ?? '')).sort().at(-1) || undefined;
      const f = lebende('freigabe').find((y) => y.werte.inhalt === 'angebote' && y.werte.kontakt === x.k && y.werte.ziel === ziel && y.werte.zurueckgezogen !== true);
      sammel.set(x.k, { link: f ? { id: f.id, schluessel: String(f.werte.schluessel), neu: false } : { id: neueKennung(), schluessel: neuerSchluessel(), neu: true }, ziel, abgabe });
    }
    const linkVon = (k: string) => { const g = sammel.get(k); if (g) return partnerLink(g.link.schluessel);
      const a = je(k).filter(online).map((l) => angebotIn(k, l)).find(Boolean); const x = a ? links.get(a.id) : undefined; return x ? partnerLink(x.schluessel) : ''; };
    if (links.size) t.text = mitLinkAbsatz(t.text, undefined);
    mailSchreiben({ titel: `Angebotsanfrage an Bieter:innen – ${lvs().length} LVs`, projekt: String(lvs()[0]!.werte.projekt ?? '') || undefined, betreff: t.betreff, text: t.text,
      ids: ks.map((x) => x.k), vorab: ks.map((x) => x.k),
      an: (k) => { const x = firmen().find((y) => y.k === k); return x ? adresse(x) : undefined; },
      anrede: (k) => { const a = firmen().find((y) => y.k === k)?.je.values().next().value; return a ? anredeVonAngebot(a) : undefined; },
      anhaengeJe: (k) => je(k).flatMap(lvAnhaenge), jeEmpfaenger: true, platzhalter: (k) => ({ ...sammelWerte(je(k).map((l) => l.werte)), link: linkVon(k) }),
      quelle: (k) => `angebot|${firmen().find((y) => y.k === k)?.je.get(je(k)[0]?.id ?? '')?.id ?? ''}`,
      dazu: (gesendet) => [...firmen().filter((x) => gesendet.includes(x.k)).flatMap((x) => [...x.je.values()].filter((a) => !a.werte.angeschrieben))
        .map((a) => ({ objekt: 'angebot', art: 'aendern' as const, objektId: a.id, werte: { angeschrieben: heute() } })),
        // die Links der angeschriebenen Firmen, die noch keinen haben – erst je LV, dann der für alle
        ...firmen().filter((x) => gesendet.includes(x.k)).flatMap((x) => je(x.k).filter(online).map((l) => ({ l, a: angebotIn(x.k, l) }))
          .filter((y): y is { l: Zeile; a: Zeile } => !!y.a && !!links.get(y.a.id)?.neu).map(({ l, a }) => linkBefehl(links.get(a.id)!, l, x.k, 'angebot', a.id, wirksameWerte(modell('lv'), l.werte).abgabe))),
        ...[...sammel].filter(([k, g]) => gesendet.includes(k) && g.link.neu).map(([k, g]) => linkBefehl(g.link, lvs()[0]!, k, 'angebote', g.ziel, g.abgabe))] });
  };
  return (
    <div class="vm">
      {/* die Unterlagen wie bei einem LV (12.12.2026) – je LV nebeneinander: PDF, GAEB X83, eigene Anhänge */}
      <Unterlagen lvs={lvs()} stand={(l) => `Abgabe ${l.werte.abgabe ? datum(l.werte.abgabe) : 'kein Termin'}`} mehrere />
      <Tabelle modell={MODELL()} zeilen={zeilen()} gewaehlt={null} onWahl={() => undefined} auswahl={auswahl} zelle={zelle}
        leer="Die gewählten LVs haben noch keine Bieter:innen – „Neu → Bieter:in“ nimmt Firmen in alle gewählten LVs auf." />
      <div class="hinweis-kasten vr-jetzt"><span><b>{gewaehlt().length} {gewaehlt().length === 1 ? 'Firma' : 'Firmen'} gewählt</b><small> Haken je LV = Firma für dieses LV anfragen. Fristen bleiben je LV und stehen so im Text.</small>
        <Show when={p.onDazu}> <button type="button" class="verweis" onClick={() => p.onDazu!()}>Bieter:in hinzufügen</button></Show></span>
        <button type="button" class="knopf haupt" disabled={!gewaehlt().length} onClick={() => vorDemVersand(lvs(), senden)}>✉ An {gewaehlt().length} {gewaehlt().length === 1 ? 'Bieter:in' : 'Bieter:innen'} senden ({lvs().length} LVs) …</button></div>
    </div>
  );
}

/** Bieter:innen wählen: die Adressen mit den bekannten Filtern (Art, Gewerk, Beteiligte …), Firmen mit passendem Gewerk zuerst. */
function BieterWahl(p: { lvs: Zeile[]; onZu: () => void }): JSX.Element {
  const ansicht = () => zustand()!.module.flatMap((x) => x.ansichten).find((a) => a.id === 'kontakte' && a.objekt === 'kontakt');
  // schon dabei ist, wer in allen gewählten LVs steht; übernommen wird in jedes LV, in dem die Firma noch fehlt
  const drin = (l: Zeile) => new Set(angeboteVon(l.id).map((a) => String(a.werte.bieter))), je = p.lvs.map(drin);
  const da = new Set([...je[0]!].filter((k) => je.every((x) => x.has(k))));
  // Gewerk des LV (VOB/C) als Filter zu Beginn: die Gewerke der Firmen, die dazu passen (Wortstämme, module/ava/gewerkpasst) – bei mehreren LVs die aller
  const namen = [...new Set(p.lvs.map((l) => String(l.werte.gewerk ?? '')).filter(Boolean).map((g) => String(sicht.gewerk?.[g]?.werte.name ?? '')).filter(Boolean))];
  const gewerkName = namen.join(', ');
  const passt = (z: Zeile) => namen.some((n) => gewerkPasst(String(z.werte.gewerk ?? ''), n));
  const gewerke = [...new Set(lebende('kontakt').filter((z) => z.werte.art !== 'person' && passt(z)).map((z) => String(z.werte.gewerk)))];
  const [netz, setNetz] = createSignal(false);   // Bieter:innen aus dem Netz (16.12.2026)
  const uebernehmen = (ids: string[]) => {
    ausfuehrenMehrere(p.lvs.flatMap((l, i) => ids.filter((id) => !je[i]!.has(id)).map((id) => ({ objekt: 'angebot', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: l.werte.projekt ?? null, lv: l.id, bieter: id } }))),
      ids.length === 1 ? 'Bieter:in hinzufügen' : `${ids.length} Bieter:innen hinzufügen`);
    p.onZu();
  };
  return <Wahltabelle fuellen schluessel="ava.bieterwahl" modell={modell('kontakt')} projektId={() => String(p.lvs[0]!.werte.projekt ?? '')} start={[{ feld: 'art', werte: ['firma'] }, ...(gewerke.length ? [{ feld: 'gewerk', werte: gewerke }] : [])]} linksFilter={ansicht()?.linksFilter} suchArten={ansicht()?.suchArten} titel="Bieter:innen aus den Adressen wählen"
    nur={(z) => !da.has(z.id) && z.werte.art !== 'person'} knopf={(n) => (n ? `${n} ${n === 1 ? 'Bieter:in' : 'Bieter:innen'} übernehmen` : 'Übernehmen')}
    neu={{ titel: 'als neue Firma anlegen', tun: (name) => { const id = neueKennung();   // wie bisher: direkt hier, mit dem Gewerk des LV (bleibt so im Filter)
      ausfuehren({ objekt: 'kontakt', art: 'anlegen', objektId: id, werte: { name, art: 'firma', gewerk: gewerke[0] ?? (gewerkName || null) } }, `Firma „${name}“ anlegen`); return id; } }}
    hinweis={<>{gewerke.length ? `Gefiltert auf das Gewerk ${p.lvs.length > 1 ? 'der LVs' : 'des LV'} (${gewerkName}) – den Filter entfernen für alle Firmen. ` : gewerkName ? `Keine Firma mit passendem Gewerk zu „${gewerkName}“ – alle Firmen. ` : ''}
      <Show when={darf('kontakt', 'schreiben')}><button type="button" class="verweis" onClick={() => setNetz(true)}>Im Netz suchen …</button></Show>
      <Show when={netz()}><NetzBieter gewerk={gewerke[0] ?? gewerkSuchwort(gewerkName)} ort={String(sicht.projekt?.[String(p.lvs[0]!.werte.projekt)]?.werte.ort ?? '')}
        lvTitel={p.lvs.map((l) => `LV ${String(l.werte.nummer ?? '')} ${String(l.werte.name ?? '')}`.trim()).join(', ')} onZu={() => setNetz(false)} onFirmen={(ids) => { setNetz(false); uebernehmen(ids); }} /></Show></>} onUebernehmen={uebernehmen} onAbbrechen={p.onZu} />;
}

/** Nachverfolgen (wie im bisherigen Bauportal, ava-nachverfolgen.js): alle verschickten LVs über die Projekte („meine Projekte“ oder alle),
 *  gefiltert nach Stand (laufend · Frist vorbei · erledigt · alle) und Suche; je LV eine aufklappbare Zeile, darunter die Bieter:innen
 *  mit Stand, zuletzt, nächstem Anruf, „📞 angerufen“ und „✉ erinnern“. Klick auf ein LV öffnet seinen Versand. */
type NvStand = 'laufend' | 'frist' | 'erledigt' | 'alle';
const NV_STAND: Record<NvStand, string> = { laufend: 'laufend', frist: 'Frist vorbei', erledigt: 'erledigt', alle: 'alle' };
const [nvStand, setNvStand] = createSignal<NvStand>(holen<NvStand>('nv:stand', 'laufend'));
const [nvZu, setNvZu] = createSignal<Set<string>>(new Set(holen<string[]>('nv:zu', [])));
const [nvOhneAbsage, setNvOhneAbsage] = createSignal(holen<boolean>('nv:ohneabsage', false));
// Projekte (Mock „Nachverfolgen nach Projekten“): leer = alle; Klick auf einen Namen wählt nur dieses, der Haken nimmt weitere dazu
const [nvProjekte, setNvProjekte] = createSignal<string[]>(holen<string[]>('nv:projekte', []));
export function Nachverfolgen(p: Mitte): JSX.Element {
  const [nurFaellig, setNurFaellig] = createSignal(false), [such, setSuch] = createSignal('');
  const tage = (iso: string) => Math.round((new Date(`${iso.slice(0, 10)}T12:00`).getTime() - new Date(`${heute()}T12:00`).getTime()) / 864e5);
  // verschickt = mindestens eine Bieter:in angeschrieben; erledigt = vergeben, nicht vergeben oder alle haben geantwortet
  const lvs = createMemo(() => lebende('lv').filter((l) => !l.werte.archiviert).map((l) => {   // alle Projekte – eingegrenzt wird mit der Projektwahl (09.12.2026)
    const b = angeboteVon(l.id), z = ruecklaufZaehlen(b), ab = String(l.werte.abgabe ?? '');
    const fertig = ['vergeben', 'aufgehoben'].includes(String(l.werte.status ?? '')) || (b.length > 0 && z.offen === 0 && z.will_abgeben === 0);
    const stand: NvStand = fertig ? 'erledigt' : ab && tage(ab) < 0 ? 'frist' : 'laufend';
    const verschickt = b.map((a) => String(a.werte.angeschrieben ?? '')).filter(Boolean).sort()[0] ?? '';
    return { l, b, z, ab, stand, verschickt, projekt: sicht.projekt?.[String(l.werte.projekt)]?.werte };
  }).filter((x) => x.verschickt).sort((x, y) => (x.ab || '9').localeCompare(y.ab || '9')));
  // gemerkte Projekte gelten nur, solange dort ein LV verschickt ist – sonst alle (nie eine leere Liste ohne sichtbaren Grund)
  const nvProj = createMemo(() => nvProjekte().filter((id) => lvs().some((x) => x.l.werte.projekt === id)));
  const projekteSetzen = (l: string[]) => { setNvProjekte(l); merken('nv:projekte', l); };
  const passt = (x: ReturnType<typeof lvs>[number]) => {
    const q = such().trim().toLowerCase();
    return (!nvProj().length || nvProj().includes(String(x.l.werte.projekt))) && (nvStand() === 'alle' || x.stand === nvStand()) && (!nurFaellig() || x.b.some((a) => nachfassenFaellig(a, heute())))
      && (!q || [projektTitel(x.projekt), x.l.werte.nummer, x.l.werte.name, sicht.gewerk?.[String(x.l.werte.gewerk ?? '')]?.werte.name, ...x.b.map((a) => name(a.werte.bieter))].join(' ').toLowerCase().includes(q));
  };
  const lauf = () => lvs().filter((x) => x.stand !== 'erledigt');
  const k = createMemo(() => ({ anrufe: lauf().reduce((s, x) => s + x.b.filter((a) => nachfassenFaellig(a, heute())).length, 0), bald: lauf().filter((x) => x.ab && tage(x.ab) >= 0 && tage(x.ab) <= 3).length,
    unterwegs: lauf().length, da: lauf().reduce((s, x) => s + x.z.abgegeben, 0), von: lauf().reduce((s, x) => s + x.b.length, 0) }));
  const umschalten = (id: string) => { const n = new Set(nvZu()); if (n.has(id)) n.delete(id); else n.add(id); setNvZu(n); merken('nv:zu', [...n].slice(-200)); };
  const zeigen = (l: Zeile, ansicht: string) => springeZu('lv', l.id, { modul: 'ava', ansicht, projekt: String(l.werte.projekt ?? '') });
  // „Bieterfragen beantworten“ auch hier (16.12.2026, vorher nur unter Versand & Rücklauf): derselbe Lauf je LV – mit mehreren LVs mit offener Antwort erst die Wahl
  const mitAntwort = () => lvs().filter((x) => passt(x) && x.b.some((a) => a.werte.angeschrieben) && offeneAntworten(lebendeMit('bieterfrage', 'lv', x.l.id)).length);
  createEffect(() => p.setKnoepfe(darf('nachricht', 'schreiben') ? [{ titel: LAEUFE.antworten.knopf, zeichen: 'senden', gruppe: 'Versand', gesperrt: !mitAntwort().length,
    ...(mitAntwort().length ? {} : { hilfe: 'Gesperrt: Keine Bieterfrage hat eine Antwort, die noch nicht verschickt ist. Antwort eintragen: in der Spalte „Fragen“ die Frage öffnen.' }),
    tun: (e: MouseEvent) => { const m = mitAntwort(); if (m.length === 1) versandOeffnen(m[0]!.l, 'antworten');
      else zeigeMenue(e, m.map((x) => ({ titel: `${projektTitel(x.projekt)} · ${nummerUndName(x.l.werte)}`, tun: () => versandOeffnen(x.l, 'antworten') }))); } }] : []));
  return (
    <div class="preisspiegel-flaeche nachverfolgen">
      <div class="nv-kopf">
        {/* Projekte: angeboten werden die, in denen gerade ein LV verschickt ist (mit Anzahl); das aktuelle ist markiert */}
        <Auswahlliste titel="Projekt" vorsatz="Projekt:" aussehen="kapsel" suchen platzhalter="alle" wert={nvProj().length === 1 ? nvProj()[0]! : nvProj().length ? '*' : ''}
          optionen={[{ wert: '', titel: 'alle Projekte' }, ...(nvProj().length > 1 ? [{ wert: '*', titel: `${projektTitel(sicht.projekt?.[nvProj()[0]!]?.werte)} + ${nvProj().length - 1}` }] : []),
            ...[...new Map(lvs().map((x) => [String(x.l.werte.projekt), projektTitel(x.projekt)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'de', { numeric: true }))
              .map(([wert, titel]) => ({ wert, titel: `${titel} · ${lvs().filter((x) => x.l.werte.projekt === wert).length} LV${wert === gewaehltesProjekt()?.id ? ' · aktuelles' : ''}` }))]}
          haken={{ titel: 'dazunehmen', an: (w) => (w === '' ? !nvProj().length : nvProj().includes(w)), onHaken: (w, an) => projekteSetzen(w === '' ? [] : an ? [...nvProj(), w] : nvProj().filter((x) => x !== w)) }}
          onWert={(w) => { if (w !== '*') projekteSetzen(w ? [w] : []); }} />
        <Knopfreihe klein titel="Stand" optionen={(Object.keys(NV_STAND) as NvStand[]).map((s) => ({ wert: s, titel: `${NV_STAND[s]} ${lvs().filter((x) => s === 'alle' || x.stand === s).length}` }))} wert={nvStand()}
          onWert={(w) => { setNvStand(w as NvStand); merken('nv:stand', w); }} />
        <label class="vr-nur"><input type="checkbox" checked={nurFaellig()} onChange={(e) => setNurFaellig(e.currentTarget.checked)} /> nur fällige Anrufe</label>
        <label class="vr-nur"><input type="checkbox" checked={nvOhneAbsage()} onChange={(e) => { setNvOhneAbsage(e.currentTarget.checked); merken('nv:ohneabsage', e.currentTarget.checked); }} /> ohne Absagen</label>
        <input type="search" class="nv-such" placeholder="Firma, LV, Gewerk …" aria-label="Suchen" value={such()} onInput={(e) => setSuch(e.currentTarget.value)} />
        {/* Drucken (Wunsch 09.12.2026): was gerade zu sehen ist – der letzte Stand je Bieter:in oder alle Anrufe dazu */}
        <button type="button" class="knopf klein" disabled={!lvs().filter(passt).length} onClick={(e) => { const z = lvs().filter(passt), b = z.flatMap((x) => x.b), filter = nvProj().length ? nvProj().map((id) => projektTitel(sicht.projekt?.[id]?.werte)).join(', ') : 'alle Projekte';
          zeigeMenue(e, [{ titel: 'Letzter Stand je Bieter:in …', tun: () => verzeichnisDrucken('ava.nachverfolgung', [{ titel: 'Was gerade zu sehen ist', ids: b.map((a) => a.id), filter }]) },
            { titel: 'Alle Anrufe …', tun: () => verzeichnisDrucken('ava.nachverfolgung_anrufe', [{ titel: 'Was gerade zu sehen ist', ids: b.flatMap((a) => notizenVon(a).map((n) => n.id)), filter }]) }]); }}>Drucken …</button>
      </div>
      <div class="vr-zahlen">
        <span classList={{ 'gefahr-text': k().anrufe > 0 }}><b>{k().anrufe}</b> {k().anrufe === 1 ? 'Anruf' : 'Anrufe'} fällig</span>
        <span><b>{k().bald}</b> Abgabe in ≤ 3 Tagen</span><span><b>{k().unterwegs}</b> {k().unterwegs === 1 ? 'LV' : 'LVs'} unterwegs</span>
        <span class="vr-abgegeben"><b>{k().da}</b> / {k().von} Angebote da</span>
      </div>
      <Show when={lvs().filter(passt).length} fallback={<p class="still-text">{lvs().length ? 'Nichts in dieser Auswahl.' : 'Noch kein LV an Bieter:innen verschickt.'}</p>}>
        {/* je Projekt ein Abschnitt (auf-/zuklappbar), darin je LV eine Kopfzeile und die Bieter:innen – Projekt und LV stehen nicht mehr in jeder Zeile */}
        <For each={[...new Map(lvs().filter(passt).map((x) => [String(x.l.werte.projekt), x.projekt])).entries()]}>{([pid, pw]) => {
          const zeilen = () => lvs().filter(passt).filter((x) => String(x.l.werte.projekt) === pid), pOffen = () => !nvZu().has(`p:${pid}`);
          return <section class="nv-projekt">
            <button type="button" class="nv-projekt-kopf" aria-expanded={pOffen()} onClick={() => umschalten(`p:${pid}`)}>{pOffen() ? '▾' : '▸'} <b>{projektTitel(pw)}</b>
              <span class="still-text"> · {zeilen().length} {zeilen().length === 1 ? 'LV' : 'LVs'} · {zeilen().reduce((s, x) => s + x.b.length, 0)} Bieter:innen{pOffen() ? '' : ` · ${zeilen().reduce((s, x) => s + x.z.offen, 0)} offen`}</span></button>
            <Show when={pOffen()}><For each={zeilen()}>{(x) => { const offen = () => !nvZu().has(x.l.id), t = () => (x.ab ? tage(x.ab) : null);
          return <section class="nv-lv" classList={{ [`nv-${x.stand}`]: true }}>
            <div class="nv-lv-zeile">
              <button type="button" class="vr-auf" aria-expanded={offen()} onClick={() => umschalten(x.l.id)}>{offen() ? '▾' : '▸'}</button>
              <span class="nv-lv-name"><button type="button" class="link-knopf" title="Versand dieses LV öffnen" onClick={() => zeigen(x.l, 'versand')}><b>LV {nummerUndName(x.l.werte)}</b></button></span>
              <span>verschickt {datum(x.verschickt)}</span>
              <span>Abgabe {x.ab ? datum(x.ab) : '–'} <Show when={t() != null}><small classList={{ 'gefahr-text': t()! < 0 }}>{t()! < 0 ? 'vorbei' : `(${t()} T.)`}</small></Show></span>
              <span>Rücklauf {x.z.abgegeben}/{x.b.length}</span>
              <span class="still-text">{[x.z.abgegeben && `${x.z.abgegeben} abgegeben`, x.z.will_abgeben && `${x.z.will_abgeben} will abgeben`, x.z.gibt_nicht_ab && `${x.z.gibt_nicht_ab} gibt nicht ab`, x.z.offen && `${x.z.offen} offen`].filter(Boolean).join(' · ')}</span>
              <Show when={x.stand !== 'laufend'}><button type="button" class="knopf klein" onClick={() => zeigen(x.l, 'preisspiegel')}>→ Preisspiegel</button></Show>
            </div>
            <Show when={offen()}><BieterTabelle speicher="bp_spalten_nachverfolgen4" bieter={x.b.filter((a) => (!nurFaellig() || nachfassenFaellig(a, heute())) && (!nvOhneAbsage() || ruecklaufVon(a) !== 'gibt_nicht_ab'))} onErinnern={(a) => versandOeffnen(x.l, 'erinnerung', [a])} /></Show>
          </section>; }}</For></Show>
          </section>; }}</For>
      </Show>
      <p class="still-text klein-text">Dieselben Daten wie im Versand – nur über alle LVs. Klick auf ein LV öffnet seinen Versand.</p>
    </div>
  );
}
