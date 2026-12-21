// Rechnungen (wie im bisherigen Bauportal, Wunsch 09.12.2026 „exakt so“): in der Mitte der Baum Projekt › LV › Rechnungen mit dem
// Zahlbetrag, rechts die Karte der gewählten Rechnung mit den Reitern Rechnung · PDF · Abzüge – Kopf (Nr., Datum, Eingang,
// gefordert, Prüffrist), wie geprüft wird, Leistung, Abzüge (Rechenleiter) und Freigabe. „Schritt für Schritt“ zeigt dieselben
// Teile nacheinander in einem großen Fenster; in Schritt 3 steht dort die Aufmaßprüfung selbst.
import { For, Show, createEffect, createMemo, createSignal, useContext, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Wert } from '../kern/modell';
import { geprueft as istGeprueft, ketteVon, nachAufmass, pruefFrist, pruefung, rechnungTitel, reihe, standAus, zeilenBis, zeilenSumme } from '../module/ava/aufmass';
import { EINZELN, abzugImAuftrag, gp, istZuschlag, leiter, leiterAus, rechnungsAbzugAus, strafeVorschlag, zaehlt, zahl, type Bedingungen, type RechnungsAbzug } from '../module/ava/rechnung';
import { bedingungenVon, gpMit, lvZahlen, nachtragNeu, name } from './avadaten';
import { Aufmasspruefung, AufmassKarte } from './aufmasspruefung';
import { lvFolge, lvVon, lvWaehlen } from './avakopf';
import { positionenVon } from './lvquelle';
import { istText } from '../kern/lvarten';
import { projektId } from './projekt';
import { LeereSeite } from './baukasten/leereseite';
import type { Mitte } from './baukasten/anpassung';
import { avaLoeschenKnopf } from './avaloeschen';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe, Schalter } from './baukasten/feld';
import { spaltenwahl } from './baukasten/spalten';
import { Spaltenfeld } from './baukasten/spaltenfeld';
import type { Knopf } from './baukasten/menueleiste';
import { springeZu } from './sprung';
import { AppUmgebung } from './baukasten/rahmen';
import { DruckBlatt, druckOeffnen } from './druck';
import { lvZeiger, setLvZeiger } from './lvbearbeiten';
import { geld as eur, mengeText, nummerUndName } from '../kern/werttext';
import { insLv, lvAusRechnung, offeneZeilen, ohneOzBefehle, zuordnenBefehle, zuordnenFrage, zuordnenLesen, type OhneOzWeg } from '../module/ava/rechnungimport';
import { kiAn, kiFragen } from './baukasten/ki';
import { ausleseVon } from '../module/ava/belegpruefung';
import { ozSchluessel } from '../module/ava/aufmasslesen';
import { spaltenZiehbar } from './baukasten/spalten';
import { Unterliste } from './baukasten/unterliste';
import { LvListe, type LvUnterzeile } from './lvliste';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { reiterFuerAlle } from './baukasten/detailkarte';
import { AbzugsEditor } from './abzuege';
import { abschliessen, aufmassVon, epVon, leistungJetzt, neueRechnung, rechnungAnlegen, rechnungenVon, setRechnungWahl, zeilenDer, zuruecknehmbar, zuruecknehmen } from './rechnungpruefen';
import { belegDazu, rechnungEinlesen } from './rechnungeinlesen';
import { RechnungImDokument, dokumentDer } from './rechnungdokument';
import { ausfuehren, ausfuehrenMehrere, lebende, lebendeMit, rueckgaengig, sicht, verweisname } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { alsFensterOeffnen } from './baukasten/detailkarte';
import { hinweis, kiFehlerMelden } from './unterbau/meldungen';
import { zeilenZiehen } from './baukasten/zeilenzug';
import { holen, merken } from './unterbau/speicher';
import { Griff } from './baukasten/rahmen';
import { datumText, heuteIso as heute } from '../kern/datum';
import { Kreuz } from './baukasten/kreuz';

const feld = (n: string) => modell('rechnung').felder.find((f) => f.name === n)!;
const darfSchreiben = (r: Zeile) => darf('rechnung', 'schreiben') && !istGeprueft(r);
const setze = (r: Zeile, werte: Record<string, Wert>, titel: string) => ausfuehren({ objekt: 'rechnung', art: 'aendern', objektId: r.id, werte }, titel);

/** Ein Feld der Rechnung – derselbe Baustein wie in der Karte, gesperrt, sobald geprüft. */
function RFeld(p: { r: Zeile; n: string; titel?: string; offen?: boolean }): JSX.Element {
  const f = () => (p.titel ? { ...feld(p.n), titel: p.titel } : feld(p.n));
  return <FeldEingabe feld={f()} wert={p.r.werte[p.n] ?? null} gesperrt={p.offen ? !darf('rechnung', 'schreiben') : !darfSchreiben(p.r)} onWert={(w) => setze(p.r, { [p.n]: w }, f().titel)} />;
}

/** 1 – Kopf: Nummer, Datum, Eingang, gefordert, Prüffrist. */
function Kopf(p: { r: Zeile }): JSX.Element {
  const frist = () => pruefFrist(p.r.werte.eingang, p.r.werte.art);
  return (
    <div class="re-kopf">
      {/* eine Zeile wie bisher: Rechnungsnr. · Datum · Eingang · gefordert · Einb. % (Einzelrechnung, Rechnung ohne Auftrag: ohne Einbehalt – er gilt dort nicht, 15.12.2026) */}
      <div class="re-kopf-zeile"><RFeld r={p.r} n="nummer" titel="Rechnungsnr." /><RFeld r={p.r} n="datum" titel="Datum" /><RFeld r={p.r} n="eingang" titel="Eingang" />
        <RFeld r={p.r} n="betrag" titel={ketteVon(p.r) === null ? 'gefordert netto' : 'gefordert (kumuliert, netto)'} /><Show when={!EINZELN.has(String(p.r.werte.art))}><RFeld r={p.r} n="einbehalt" titel="Einb. %" /></Show></div>
      {/* § 13b UStG (18.12.2026): ohne Umsatzsteuer – die Rechenleiter zeigt es, der Zahlbetrag ist netto */}
      <RFeld r={p.r} n="ust_13b" titel="§ 13b UStG (ohne Umsatzsteuer)" />
      <Show when={p.r.werte.art === 'schluss'}><RFeld r={p.r} n="abnahme" titel="Abnahme erfolgt am" />
        <Show when={!p.r.werte.abnahme}><p class="fehler-text klein-text">⚠ Abnahme noch nicht eingetragen. Ohne Abnahme ist die Schlusszahlung nicht fällig (§ 641 BGB, § 16 Abs. 3 VOB/B) und die Verjährungsfrist für Mängelansprüche beginnt nicht.</p></Show></Show>
      <Show when={!dokumentDer(p.r) && darfSchreiben(p.r)}><p><button type="button" class="knopf klein" title="PDF, Scan oder Foto der Rechnung: Angaben, Mengen laut Firma und die Stellen der Zahlen für „Prüfen im Dokument“" onClick={() => belegDazu(p.r)}>Rechnung der Firma dazulegen …</button></p></Show>
      <OhneLvPosition r={p.r} />
      <Show when={frist()}><p class="re-frist"><span class="pille" classList={{ rot: !istGeprueft(p.r) && frist() < heute() }}>Prüffrist bis {datumText(frist())}</span>
        <small class="still-text">{p.r.werte.art === 'schluss' ? '30 Tage, § 16 Abs. 3 VOB/B' : '21 Tage, § 16 Abs. 1 VOB/B'}</small></p></Show>
    </div>
  );
}

const OHNE_WEGE: [OhneOzWeg, string, string, boolean][] = [
  ['positionen', 'Als Positionen ins LV', 'Jede Zeile wird eine neue Position am Ende des LV – mit Menge laut Firma und dem EP der Firma im Auftrag; danach nach Aufmaß prüfen', true],
  ['nachtrag', 'Als Nachtrag ins LV (beauftragt)', 'Ein neuer Nachtrag (beauftragt) mit je Zeile einer Position – Menge laut Firma, EP der Firma im Auftrag', true],
  ['stundenlohn', 'Als Stundenlohnrechnung übernehmen', 'Die Rechnung wird Stundenlohnrechnung – die Zeilen werden ihre Lohn-, Geräte- und Materialzeilen', false],
  ['frei', 'Summe frei übernehmen', 'Ohne Aufmaß: die Summe der Zeilen als geprüften Betrag eintragen', false],
  // nur bei einer Rechnung ohne Auftrag (16.12.2026) – dort statt „ins LV“ und „Nachtrag“, die es da nicht gibt
  ['lv', 'Ein LV daraus machen', 'Jede Zeile wird Position eines eigenen LV, an die Firma vergeben mit ihren Preisen; die Rechnung wird Schlussrechnung dazu, geprüft nach Aufmaß, in der Kostenkontrolle je Position', true],
];
/** Zeilen der Rechnung der Firma ohne Ordnungszahl (wie bisher „In der PDF ohne LV-Position“: Regie, Material, Zulagen …) –
 *  gezeigt mit Summe und auf einem der vier Wege übernommen (module/ava/rechnungimport ohneOzBefehle), ein Schritt zum Rückgängigmachen. */
function OhneLvPosition(p: { r: Zeile }): JSX.Element {
  const a = () => ausleseVon(p.r), alle = () => a()?.zeilen ?? [], Z = () => offeneZeilen(a());
  const summe = () => Math.round(Z().reduce((s, z) => s + z.gp, 0) * 100) / 100;
  // wie bisher „Mit KI zuordnen“: die offenen Zeilen und die Positionen des LV gehen über den KI-Ausgang; je Zeile ein Vorschlag, der erst mit ✓ gilt
  const positionen = () => lebendeMit('lv_position', 'lv', p.r.werte.lv);
  const [vorschlag, setVorschlag] = createSignal(new Map<number, { position: string; p: number; grund: string }>());
  const [kiLaeuft, setKiLaeuft] = createSignal(false);
  const anbindung = () => kiAn(String(p.r.werte.projekt ?? '') || undefined);
  const mitKi = async () => {
    const x = a(); if (!anbindung() || !x) return;
    setKiLaeuft(true);
    try {
      const t = await kiFragen('zeilen_zuordnen', zuordnenFrage(x, positionen()), { projekt: String(p.r.werte.projekt ?? '') || undefined }); if (t == null) return;
      const v = zuordnenLesen(t, positionen()); setVorschlag(v);
      hinweis(v.size ? `Die KI schlägt für ${v.size} ${v.size === 1 ? 'Zeile' : 'Zeilen'} eine Position vor – je Zeile mit ✓ übernehmen.` : 'Die KI hat keine passende Position gefunden.');
    } catch (e) { kiFehlerMelden(e); }
    finally { setKiLaeuft(false); }
  };
  const verwerfen = (i: number) => { const m = new Map(vorschlag()); m.delete(i); setVorschlag(m); };
  const zuordnen = (i: number, position: string) => {
    const x = a(); if (!x) return;
    const da = lebende('rechnungsmenge').find((m) => m.werte.rechnung === p.r.id && m.werte.position === position);
    ausfuehrenMehrere(zuordnenBefehle(p.r, x, i, position, da, neueKennung), 'Zeile einer Position zugeordnet'); verwerfen(i);
  };
  const ozVon = (id: string) => String(sicht.lv_position?.[id]?.werte.oz ?? ''), kurzVon = (id: string) => String(sicht.lv_position?.[id]?.werte.kurztext ?? '').slice(0, 40);
  const lv = () => sicht.lv?.[String(p.r.werte.lv ?? '')];
  const titel = (w: OhneOzWeg) => OHNE_WEGE.find((x) => x[0] === w)![1];
  const ohneAuftrag = () => lv()?.werte.ohne_auftrag === true;
  const wege = () => OHNE_WEGE.filter(([w]) => (ohneAuftrag() ? w !== 'positionen' && w !== 'nachtrag' : w !== 'lv'));
  const uebernehmen = (weg: OhneOzWeg) => {
    const x = a(), l = lv(); if (!x) return;
    if (weg === 'lv' && l) {
      const sammelAuftrag = lebende('angebot').find((g) => g.werte.lv === l.id && g.werte.beauftragt === true)?.id ?? null;
      const firma = String(sammelAuftrag ? sicht.angebot?.[sammelAuftrag]?.werte.bieter ?? '' : p.r.werte.firma ?? '');
      const allein = !lebende('rechnung').some((r) => r.werte.lv === l.id && r.id !== p.r.id);
      const b = lvAusRechnung(p.r, x, { firma, firmaName: name(firma), kostengruppe: l.werte.kostengruppe ?? null, ...(allein ? { sammel: { lv: l.id, auftrag: sammelAuftrag } } : {}) }, neueKennung);
      ausfuehrenMehrere(b, p.r.werte.nummer ? `Aus Rechnung ${String(p.r.werte.nummer)} ein LV` : 'Aus der Rechnung ein LV');
      hinweis(`LV angelegt: ${Z().length} ${Z().length === 1 ? 'Position' : 'Positionen'}, an ${name(firma)} vergeben – die Rechnung ist jetzt Schlussrechnung dazu.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
      springeZu('rechnung', p.r.id, { modul: 'ava', ansicht: 'rechnungen' });   // die Rechnung steht jetzt unter dem neuen LV
      return;
    }
    const auftrag = l ? lebende('angebot').find((g) => g.werte.lv === l.id && g.werte.beauftragt === true)?.id ?? null : null;
    const n = weg === 'nachtrag' && l ? nachtragNeu(l, `Aus Rechnung ${String(p.r.werte.nummer ?? '')}`.trim()) : undefined;
    const b = ohneOzBefehle(weg, p.r, x, { positionen: l ? lebendeMit('lv_position', 'lv', l.id) : [], auftrag, ...(n ? { nachtrag: { id: n.id, nr: n.nr } } : {}) }, neueKennung);
    ausfuehrenMehrere([...(n ? [{ ...n.befehl, werte: { ...n.befehl.werte, stand: 'beauftragt', beauftragt_am: heute() } }] : []), ...b], `Zeilen ohne LV-Position: ${titel(weg)}`);
    hinweis(`${Z().length} ${Z().length === 1 ? 'Zeile' : 'Zeilen'} übernommen (${titel(weg)}) – rückgängig mit Strg+Z.`);
  };
  return (
    <Show when={alle().length}>
      <div class="re-ohne" aria-label="In der Rechnung ohne LV-Position">
        <p><b>In der Rechnung ohne LV-Position</b> <span class="still-text klein-text">{Z().length} {Z().length === 1 ? 'Zeile' : 'Zeilen'} · {eur(summe())} € netto{a()?.ocr ? ' · per Texterkennung aus dem Scan – bitte prüfen' : ''}</span></p>
        <table ref={spaltenZiehbar('rechnung.ohnepos')} class="tabelle schmal"><thead><tr><th>Text</th><th class="zahl">Menge</th><th>EH</th><th class="zahl">EP</th><th class="zahl">Betrag</th></tr></thead>
          <tbody><For each={alle()}>{(z, i) => <tr classList={{ 're-ohne-zu': !!z.pos }}><td>{z.text}
            <Show when={z.pos}><div class="re-ohne-ki ok">→ {ozVon(z.pos!)} {kurzVon(z.pos!)} ✓</div></Show>
            <Show when={!z.pos && vorschlag().get(i())}>{(v) => <div class="re-ohne-ki" title={v().grund}>→ {ozVon(v().position)} {kurzVon(v().position)}? <b>{Math.round(v().p * 100)} %</b>
              <Show when={darfSchreiben(p.r)}><button type="button" class="knopf klein still" title="Zuordnung übernehmen – die Menge kommt zur Menge laut Firma" onClick={() => zuordnen(i(), v().position)}>✓</button></Show>
              <button type="button" class="knopf klein still" title="Vorschlag verwerfen" onClick={() => verwerfen(i())}>✕</button></div>}</Show></td>
            <td class="zahl">{mengeText(z.menge)}</td><td>{z.einheit}</td><td class="zahl">{eur(z.ep)}</td><td class="zahl">{eur(z.gp)}</td></tr>}</For></tbody></table>
        <Show when={a()?.uebernommen} fallback={<Show when={darfSchreiben(p.r) && Z().length}><div class="re-ohne-wege">
          <Show when={anbindung() && positionen().length}><button type="button" class="knopf klein" disabled={kiLaeuft()} title="Die Zeilen ohne Ordnungszahl per KI den Positionen des LV zuordnen – die Zeilen und die Kurztexte gehen über den KI-Ausgang; übernommen wird erst mit ✓"
            onClick={() => void mitKi()}>{kiLaeuft() ? '✨ KI ordnet zu …' : '✨ Mit KI zuordnen'}</button></Show>
          <For each={wege()}>{([w, t, hilfe, mitLv]) => <button type="button" class="knopf klein" classList={{ haupt: w === 'stundenlohn' }} title={hilfe} disabled={mitLv && !lv()} onClick={() => uebernehmen(w)}>{w === 'frei' ? `${t} (${eur(summe())} €)` : t}</button>}</For>
        </div></Show>}>{(w) => <p class="still-text klein-text">✓ Übernommen: {titel(w())}</p>}</Show>
      </div>
    </Show>
  );
}

/** 2 – Wie wird geprüft? (Stundenlohn: immer mit Stundenzetteln.) */
function Pruefweg(p: { r: Zeile }): JSX.Element {
  // zwei Wege (16.12.2026: „Mengen eintragen“ und „mit Rechenweg“ waren derselbe – der Rechenweg geht in der Tabelle immer, mehrere
  // Zeilen mit Ort/Bauteil rechts in der Karte); ältere Rechnungen mit „rechenweg“ gelten als „Mit Aufmaß“
  const WEGE = [['ohne', '💶', 'Ohne Aufmaß', 'Pauschal, kleine Rechnungen, Abschlag nach Zahlungsplan: den geprüften Leistungsstand eintragen – oder die Positionen von Hand.'],
    ['aufmass', '✏️', 'Mit Aufmaß', 'Je Position die geprüfte Menge (kumuliert) oder den Rechenweg (2 × 3,50 × 2,75 …) in der Tabelle eintippen. Mehrere Zeilen mit Ort/Bauteil, auch aus dem Raumbuch, rechts in der Karte.']] as const;
  const weg = () => (p.r.werte.pruefweg === 'ohne' ? 'ohne' : 'aufmass');
  return (
    <Show when={!EINZELN.has(String(p.r.werte.art))} fallback={<p class="still-text">{p.r.werte.art === 'sicherheit' ? 'Freigabe der Sicherheit (VOB/B § 17): der einbehaltene Betrag wird gegen die Bürgschaft ausgetauscht oder nach Ablauf der Verjährung zurückgegeben – ohne Nachlass, Einbehalt und Skonto, die Umsatzsteuer kommt dazu.' : p.r.werte.art === 'einzel' ? 'Rechnung ohne LV: geprüft wird der Betrag – oder die Positionen von Hand. Jede Rechnung steht für sich, ohne Einbehalt.' : 'Stundenlohnrechnung: geprüft wird nach den Stundenzetteln (Lohn, Gerät, Material).'}</p>}>
      <div class="re-wege" role="radiogroup" aria-label="Wie wird geprüft?">
        <For each={WEGE}>{([w, ic, t, txt]) => (
          <button type="button" role="radio" class="re-weg" classList={{ an: weg() === w }} aria-checked={weg() === w} disabled={!darfSchreiben(p.r)}
            onClick={() => setze(p.r, { pruefweg: w }, 'Wie geprüft wird')}><span class="re-weg-ic">{ic}</span><b>{t}</b><small>{txt}</small></button>)}</For>
      </div>
    </Show>
  );
}

/** Zeilen von Hand (Stundenzettel, Positionen ohne Aufmaß) – direkt in der Tabelle. */
function Zeilen(p: { r: Zeile }): JSX.Element {
  const Z = createMemo(() => zeilenDer(p.r));
  const zfeld = (n: string) => modell('rechnungszeile').felder.find((f) => f.name === n)!;
  const frei = () => darfSchreiben(p.r) && darf('rechnungszeile', 'schreiben');
  const dazu = () => ausfuehren({ objekt: 'rechnungszeile', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.r.werte.projekt ?? null, rechnung: p.r.id, einheit: p.r.werte.art === 'stundenlohn' ? 'h' : null } }, 'Zeile');
  // Spalten wählen und ordnen (Baustein Spaltenwahl, Rechtsklick auf den Kopf) – die Bezeichnung bleibt immer
  const stunden = () => p.r.werte.art === 'stundenlohn';
  const eingabe = (z: Zeile, n: string) => <FeldEingabe feld={{ ...zfeld(n), titel: '' }} wert={z.werte[n] ?? null} gesperrt={!frei()} onWert={(w) => ausfuehren({ objekt: 'rechnungszeile', art: 'aendern', objektId: z.id, werte: { [n]: w } }, zfeld(n).titel)} />;
  type Sp = { name: string; titel: () => string; zahl?: boolean; fest?: boolean; zelle: (z: Zeile) => JSX.Element };
  const SPALTEN: Sp[] = [
    ...(stunden() ? [] : [{ name: 'oz', titel: () => 'Pos.-Nr.', zelle: (z: Zeile) => eingabe(z, 'oz') }]),   // Stundenzettel ohne Positionsnummer
    { name: 'text', titel: () => (stunden() ? 'Stundenlohnarbeiten (Stundenzettel)' : 'Positionstext (von Hand)'), fest: true, zelle: (z) => eingabe(z, 'text') },
    { name: 'menge', titel: () => 'Menge', zahl: true, zelle: (z) => eingabe(z, 'menge') },
    { name: 'einheit', titel: () => 'EH', zelle: (z) => eingabe(z, 'einheit') },
    { name: 'ep', titel: () => (stunden() ? 'Satz €' : 'EP €'), zahl: true, zelle: (z) => eingabe(z, 'ep') },
    { name: 'betrag', titel: () => 'Betrag', zahl: true, zelle: (z) => <>{eur(gp(z.werte.menge, z.werte.ep))}</> },
  ];
  // wie bisher „→ LV“ / „→ alle ins LV“ (Positionen ohne Aufmaß, für die Kostenkontrolle): als Nachtrag „beauftragt“ mit dem EP der Rechnung;
  // beim Auftrag ohne LV (Summe frei) ohne Preis, nur zur Dokumentation – sonst zählten sie doppelt
  const lv = () => sicht.lv?.[String(p.r.werte.lv ?? '')];
  const offenFuersLv = () => Z().filter((z) => !z.werte.position && String(z.werte.text ?? '').trim());
  const insLvMoeglich = () => !stunden() && !!lv() && darf('lv_position', 'schreiben') && darf('rechnungszeile', 'schreiben');
  const zumLv = (zs: Zeile[]) => {
    const l = lv(); if (!l || !zs.length) return;
    const frei = l.werte.ohne_lv === true, auftrag = frei ? null : lebende('angebot').find((g) => g.werte.lv === l.id && g.werte.beauftragt === true)?.id ?? null;
    const n = frei ? undefined : nachtragNeu(l, `Aus ${rechnungTitel(p.r, rechnungenVon(l.id))}`);
    const x = insLv(zs.map((z) => ({ text: String(z.werte.text ?? ''), menge: z.werte.menge == null || z.werte.menge === '' ? null : zahl(z.werte.menge), einheit: String(z.werte.einheit ?? '') || null,
      ep: frei || z.werte.ep == null || z.werte.ep === '' ? null : zahl(z.werte.ep) })), { lv: l.id, projekt: l.werte.projekt ?? null, positionen: lebendeMit('lv_position', 'lv', l.id), auftrag,
      ...(n ? { nachtrag: { id: n.id, nr: n.nr } } : {}), titel: `Aus ${rechnungTitel(p.r, rechnungenVon(l.id))}`, langtext: `aus ${rechnungTitel(p.r, rechnungenVon(l.id))}${p.r.werte.nummer ? ` Nr. ${String(p.r.werte.nummer)}` : ''}` }, neueKennung);
    ausfuehrenMehrere([...(n ? [{ ...n.befehl, werte: { ...n.befehl.werte, stand: 'beauftragt', beauftragt_am: heute() } }] : []), ...x.befehle,
      ...zs.map((z, i): Vorlage => ({ objekt: 'rechnungszeile', art: 'aendern', objektId: z.id, werte: { position: x.positionen[i]! } }))], zs.length === 1 ? 'Position ins LV' : `${zs.length} Positionen ins LV`);
    hinweis(`${zs.length === 1 ? 'Position' : `${zs.length} Positionen`} ${n ? `als Nachtrag ${n.nr} (beauftragt)` : 'ohne Preis'} ins LV übernommen – rückgängig mit Strg+Z.`);
  };
  const imLv = (z: Zeile) => { const q = sicht.lv_position?.[String(z.werte.position ?? '')]; return q && !q.geloescht ? q : undefined; };
  const spw = spaltenwahl('bp_spalten_rechnungszeilen', SPALTEN.map((x) => ({ name: x.name, titel: x.titel(), inListe: true, fest: x.fest })));
  const sichtbar = () => spw.sichtbare().map((x) => SPALTEN.find((y) => y.name === x.name)!);
  const [spFeld, setSpFeld] = createSignal<{ x: number; y: number } | null>(null);
  let tab!: HTMLTableElement;
  return (
    <div class="re-zeilen">
      <table class="tabelle schmal" ref={tab} style={spw.tabellenStil(40)}>
        <thead><tr title="Rechtsklick: Spalten wählen und ordnen" onContextMenu={(e) => { e.preventDefault(); setSpFeld({ x: e.clientX, y: e.clientY }); }}>
          <For each={sichtbar()}>{(x) => <th classList={{ zahl: !!x.zahl }} style={{ width: spw.kopfBreite(x.name) }} {...spw.ziehbar(x.name)}>{x.titel()}<i class="griff" {...spw.griff(x.name, { vorher: () => spw.festhaltenAus(tab), passend: () => spw.passendAus(tab) })} /></th>}</For><th style={{ width: spw.eigeneBreiten() ? '40px' : undefined }} /></tr></thead>
        <tbody>
          <For each={Z()}>{(z) => (
            <tr>
              <For each={sichtbar()}>{(x) => <td classList={{ zahl: !!x.zahl }}>{x.zelle(z)}</td>}</For>
              <td class="re-zeile-knoepfe"><Show when={imLv(z)} fallback={<Show when={insLvMoeglich() && String(z.werte.text ?? '').trim()}><button type="button" class="knopf klein still" title="Ins LV übernehmen (Kostenkontrolle)" onClick={() => zumLv([z])}>→ LV</button></Show>}>
                {(q) => <span class="still-text klein-text" title="Steht im LV">✓ {String(q().werte.oz ?? 'im LV')}</span>}</Show>
                <Show when={frei()}><button type="button" class="knopf klein still" aria-label="Zeile entfernen" onClick={() => ausfuehren({ objekt: 'rechnungszeile', art: 'loeschen', objektId: z.id }, 'Zeile entfernen')}>✕</button></Show></td>
            </tr>)}</For>
        </tbody>
        <tfoot><tr><For each={sichtbar()}>{(x, i) => <td classList={{ zahl: x.name === 'betrag' }}>{x.name === 'betrag' ? eur(zeilenSumme(Z())) : i() === 0 ? 'Summe netto' : ''}</td>}</For><td /></tr></tfoot>
      </table>
      <Show when={spFeld()}>{(o) => <Spaltenfeld spalten={spw} ort={o()} onZu={() => setSpFeld(null)} />}</Show>
      <Show when={frei()}><button type="button" class="knopf klein" onClick={dazu}>＋ {stunden() ? 'Zeile (Lohn, Gerät, Material)' : 'Position'}</button></Show>
      <Show when={insLvMoeglich() && offenFuersLv().length > 1}> <button type="button" class="knopf klein" title="Alle noch nicht übernommenen Positionen ins LV – für die Kostenkontrolle" onClick={() => zumLv(offenFuersLv())}>→ alle ins LV</button></Show>
    </div>
  );
}

/** 3 – Leistung: nach Aufmaß der Stand mit dem Vergleich zur Firma, sonst Betrag oder Zeilen. */
function Leistung(p: { r: Zeile; zumAufmass?: () => void }): JSX.Element {
  const lvId = () => String(p.r.werte.lv ?? '');
  const vergleich = createMemo(() => {
    if (!nachAufmass(p.r)) return null;
    const ep = epVon(lvId()), stand = standAus(zeilenBis(lebende('aufmass').filter((a) => a.werte.lv === lvId()), rechnungenVon(lvId()), p.r));
    const firma = new Map(lebendeMit('rechnungsmenge', 'rechnung', p.r.id).map((m) => [String(m.werte.position), zahl(m.werte.menge)]));
    const pos = lebende('lv_position').filter((q) => q.werte.lv === lvId() && zaehlt(q));
    let laut = 0, abw = 0, offen = 0;
    for (const q of pos) {
      const f = firma.get(q.id), s = stand.get(q.id);
      if (f != null || istZuschlag(q.werte.art)) laut += gpMit(q, (y) => firma.get(y.id) ?? 0, ep);
      const pr = pruefung(f, s); if (pr === 'abweichend' && (f != null || s)) abw++; else if (pr === 'offen' && f != null) offen++;
    }
    return { laut: Math.round(laut * 100) / 100, abw, offen, firma: firma.size };
  });
  return (
    <div class="re-leistung">
      <Show when={nachAufmass(p.r)} fallback={<>
        {/* daneben die Forderung und „wie gefordert“ (15.12.2026: das Feld lief allein über die ganze Breite) */}
        <Show when={p.r.werte.art !== 'stundenlohn' && !zeilenDer(p.r).length}><div class="re-geprueft"><RFeld r={p.r} n="geprueft" titel={p.r.werte.art === 'sicherheit' ? 'freigegebener Betrag netto in € (leer: der vorbelegte)' : ketteVon(p.r) === null ? 'geprüfter Betrag netto in €' : 'geprüfter Leistungsstand netto (kumuliert) in €'} />
          <Show when={p.r.werte.art !== 'sicherheit' && zahl(p.r.werte.betrag)}><span class="re-gefordert">gefordert <b>{eur(zahl(p.r.werte.betrag))} €</b></span>
            <Show when={darfSchreiben(p.r) && zahl(p.r.werte.geprueft) !== zahl(p.r.werte.betrag)}><button type="button" class="knopf klein" onClick={() => setze(p.r, { geprueft: zahl(p.r.werte.betrag) }, 'geprüft wie gefordert')}>＝ wie gefordert</button></Show></Show></div></Show>
        <Zeilen r={p.r} /></>}>
        <p class="re-zahlen"><span>Leistungsstand nach Aufmaß <b>{eur(leistungJetzt(p.r))} €</b></span>
          <Show when={vergleich()?.firma}><span>laut Firma <b>{eur(vergleich()!.laut)} €</b></span></Show>
          <Show when={vergleich()?.abw}><span class="re-warn">{vergleich()!.abw} {vergleich()!.abw === 1 ? 'Position weicht' : 'Positionen weichen'} ab</span></Show>
          <Show when={vergleich()?.offen}><span>{vergleich()!.offen} noch nicht aufgemessen</span></Show></p>
        <Show when={p.zumAufmass}><button type="button" class="knopf klein" onClick={() => p.zumAufmass!()}>Zur Aufmaßprüfung</button></Show>
      </Show>
    </div>
  );
}

/** Rechenleiter bis zur Auszahlung – Nachlass und Skonto aus dem beauftragten Angebot, Sicherheiten, Bauabzugsteuer und
 *  Vertragsstrafe aus den Vertragsbedingungen des LV; offene Rechnungen mit dem Stand der Prüfung. */
/** nurAnzeigen: ohne ＋, Schalter, Ziehen und Eingaben (Schritt Freigabe – bearbeitet wird im Schritt Abzüge, 15.12.2026) */
export function RechnungLeiter(p: { rechnung: Zeile; nurAnzeigen?: boolean }): JSX.Element {
  const schreib = () => !p.nurAnzeigen && darfSchreiben(p.rechnung);
  const lvId = () => String(p.rechnung.werte.lv ?? '');
  const bed = createMemo(() => bedingungenVon(lvId()));
  const zeilen = createMemo(() => { if (!lvId()) return []; const ep = epVon(lvId()); return leiter(rechnungenVon(lvId()), p.rechnung.id, bed(), (r) => leistungJetzt(r, ep)); });
  // Schlussrechnung mit Abnahme: Vertragsstrafe vorschlagen (Verzug nach der vertraglichen Fertigstellung), solange keine eingetragen ist
  const vorschlag = createMemo(() => {
    const w = p.rechnung.werte, abnahme = String(w.abnahme || bed().abnahme || '');
    if (w.art !== 'schluss' || (w.strafe != null && w.strafe !== '') || !abnahme) return null;
    return strafeVorschlag(bed(), Math.round(leistungJetzt(p.rechnung) * (1 - bed().nachlass / 100) * 100) / 100, abnahme);
  });
  // Abzüge auf die andere Seite der Umsatzsteuer ziehen (wie bisher, 15.12.2026): eigene des Auftrags (gilt für alle seine Rechnungen) oder nur dieser Rechnung
  let tabelle!: HTMLTableElement;
  const [ziel, setZiel] = createSignal<'netto' | 'brutto' | null>(null);
  type ZugAn = NonNullable<ReturnType<typeof zeilen>[number]['zug']>;
  const darfZiehen = (q: ZugAn) => (!p.nurAnzeigen && (q.art === 'rechnung' ? schreib() : darf('lv', 'schreiben')));
  const neu = (seite: 'netto' | 'brutto') => { const x = rechnungsAbzugAus(p.rechnung.werte.abzug);
    setze(p.rechnung, { abzug: JSON.stringify({ ...x, eigen: [...x.eigen, { id: neueKennung(), text: '', typ: 'eur', wert: 0, seite }] }) }, `Abzug ${seite} nur bei dieser Rechnung`); };
  const umsetzen = (q: ZugAn, seite: 'netto' | 'brutto') => {
    if (q.art === 'rechnung') { const x = rechnungsAbzugAus(p.rechnung.werte.abzug); setze(p.rechnung, { abzug: JSON.stringify({ ...x, eigen: x.eigen.map((y) => (y.id === q.id ? { ...y, seite } : y)) }) }, `Abzug ${seite}`); return; }
    const lv = sicht.lv?.[lvId()]; if (!lv) return; const l = leiterAus(lv.werte.abzuege), a = l.eigen.find((y) => y.id === q.id);
    ausfuehren({ objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { abzuege: JSON.stringify({ ...l, eigen: [...l.eigen.filter((y) => y.id !== q.id), { ...a!, seite }] }) } }, `${a?.name ?? 'Abzug'} ${seite}`);
    hinweis(`„${a?.name ?? 'Abzug'}“ steht jetzt ${seite === 'netto' ? 'vor' : 'nach'} der Umsatzsteuer – für alle Rechnungen des Auftrags.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const greifen = (e: PointerEvent, q: ZugAn) => {
    if (!darfZiehen(q) || e.button !== 0 || (e.target as HTMLElement).closest('input, button, a, .schalter')) return;
    e.preventDefault();
    const seiteBei = (ev: PointerEvent): 'netto' | 'brutto' | null => { const t = tabelle.getBoundingClientRect(), b = tabelle.querySelector('.lt-brutto')?.getBoundingClientRect();
      if (ev.clientY < t.top - 20 || ev.clientY > t.bottom + 20) return null; return b && ev.clientY >= b.top ? 'brutto' : 'netto'; };
    zeilenZiehen<'netto' | 'brutto'>({ start: e, ids: () => [q.id], ziel: (ev) => { const s2 = seiteBei(ev); return s2 && s2 !== q.seite ? s2 : null; },
      onZug: (z2) => setZiel(z2 ? z2.ziel : null), onAblegen: (z2) => { setZiel(null); umsetzen(q, z2.ziel); } });
  };
  return (
    <Show when={zeilen().length} fallback={<p class="still-text klein-text">Mit dem Auftrag (LV) rechnet die Karte die Auszahlung: Nachlass, Sicherheiten, bisherige Zahlungen, Umsatzsteuer, Bauabzugsteuer.</p>}>
      <h3 class="ava-leiter-titel">Rechenleiter</h3>
      <table class="ava-leiter" ref={tabelle}><tbody><For each={zeilen()}>{(z, i) => <>
        {/* wie bisher: Überschriften „Abzüge netto“ (nach dem Leistungsstand) und „Abzüge brutto“ (nach dem Zahlbetrag brutto) – mit ＋ (15.12.2026) */}
        <Show when={i() === 1}><tr class="lt-kopf" classList={{ 'lt-ziel': ziel() === 'netto' }}><td colSpan={3}>Abzüge netto
          <Show when={schreib()}><button type="button" class="knopf klein still lt-neu" onClick={() => neu('netto')}>＋ Abzug netto</button></Show></td></tr></Show>
        <tr classList={{ summe: !!z.summe, hinweis: !!z.hinweis, 'lt-aus': !!z.aus, 'lt-zieh': !!z.zug && darfZiehen(z.zug) }} onPointerDown={(e) => { if (z.zug) greifen(e, z.zug); }}
          title={z.zug && darfZiehen(z.zug) ? 'Ziehen: auf die andere Seite der Umsatzsteuer (netto ↔ brutto)' : undefined}>
          <td class="lt-schalter"><Show when={z.schalter}><Schalter titel="" wert={!z.aus} gesperrt={!schreib()} onWert={(an) => abzugSchalten(p.rechnung, z.schalter!, an, bed())} /></Show></td>
          <td><Show when={z.zug?.art === 'rechnung' && schreib() && z.zug} fallback={z.titel}>{(q) => <EinmalZeile r={p.rechnung} id={q().id} />}</Show><Show when={z.abweichend}><span class="lt-abw">bei dieser Rechnung {z.aus ? 'aus' : 'an'} – im Auftrag {z.aus ? 'an' : 'aus'}</span></Show></td>
          <td class="zahl"><Show when={z.schalter === 'strafe' && !z.aus && schreib()} fallback={`${eur(z.betrag)} €`}>
            <input class="lt-strafe" inputmode="decimal" value={zahl(p.rechnung.werte.strafe) ? eur(zahl(p.rechnung.werte.strafe)) : ''} placeholder="0,00" aria-label="Vertragsstrafe in €"
              onChange={(e) => { const t = e.currentTarget.value.trim().replace(/\./g, '').replace(',', '.'); const v = t ? Number(t) : null; if (v != null && !Number.isFinite(v)) return; setze(p.rechnung, { strafe: v }, 'Vertragsstrafe'); }} /> €</Show></td>
        </tr>
        <Show when={z.summe && z.titel === 'Zahlbetrag'}><tr class="lt-kopf lt-brutto" classList={{ 'lt-ziel': ziel() === 'brutto' }}><td colSpan={3}>Abzüge brutto
          <Show when={schreib()}><button type="button" class="knopf klein still lt-neu" onClick={() => neu('brutto')}>＋ Abzug brutto</button></Show></td></tr></Show>
      </>}</For>
        <Show when={zahl(p.rechnung.werte.betrag)}>{(() => { const d = () => Math.round((leistungJetzt(p.rechnung) - zahl(p.rechnung.werte.betrag)) * 100) / 100; return (
          <tr class="hinweis" classList={{ 're-kuerzung': d() < -0.5 }}><td /><td>gefordert netto {eur(zahl(p.rechnung.werte.betrag))} € – {d() < -0.5 ? 'Kürzung' : 'Differenz'}</td><td class="zahl">{eur(d())} €</td></tr>); })()}</Show></tbody></table>
      <Show when={vorschlag()}>{(v) => (
        <p class="still-text klein-text">Vertragsstrafe laut Vertragsbedingungen: {v().tage} Tage Verzug bis zur Abnahme → {eur(v().betrag)} €.{' '}
          <Show when={schreib()}><button type="button" class="knopf klein" onClick={() => setze(p.rechnung, { strafe: v().betrag }, 'Vertragsstrafe übernehmen')}>übernehmen</button></Show></p>)}
      </Show>
    </Show>
  );
}

/** Abzug an/aus nur in dieser Rechnung: gleich wie im Auftrag → der Eintrag entfällt (gilt wieder der Auftrag). */
function abzugSchalten(r: Zeile, k: string, an: boolean, b: Bedingungen): void {
  const x = rechnungsAbzugAus(r.werte.abzug), n = { ...x.an };
  if (an === abzugImAuftrag(b, k)) delete n[k]; else n[k] = an;
  setze(r, { abzug: JSON.stringify({ ...x, an: n }) }, `Abzug ${an ? 'an' : 'aus'} (nur diese Rechnung)`);
}
/** Ein Abzug nur bei dieser Rechnung, direkt in seiner Zeile der Rechenleiter (15.12.2026: vorher als Liste unter der Leiter): Text, Wert, % oder €, ✕.
 *  netto vom Stand nach Nachlass, brutto vom Zahlbetrag; angelegt mit ＋ im Abschnitt, auf die andere Seite per Drag & Drop. */
function EinmalZeile(p: { r: Zeile; id: string }): JSX.Element {
  const x = () => rechnungsAbzugAus(p.r.werte.abzug), z = () => x().eigen.find((y) => y.id === p.id);
  const schreib = (eigen: RechnungsAbzug['eigen'], titel: string) => setze(p.r, { abzug: JSON.stringify({ ...x(), eigen }) }, titel);
  const aendere = (w: Partial<RechnungsAbzug['eigen'][number]>) => schreib(x().eigen.map((y) => (y.id === p.id ? { ...y, ...w } : y)), 'Abzug dieser Rechnung');
  return (
    <Show when={z()}>{(a) => <span class="lt-einmal">
      <span aria-hidden="true">−</span>
      <input class="abz-name" value={a().text} placeholder="z. B. Reinigung durch den AG" aria-label="Abzug: Text" onChange={(e) => aendere({ text: e.currentTarget.value })} />
      <input class="abz-wert" inputmode="decimal" value={String(a().wert).replace('.', ',')} aria-label="Abzug: Wert" onChange={(e) => { const v = Number(e.currentTarget.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(v)) aendere({ wert: v }); }} />
      <span class="abz-typ"><For each={[['pct', '%'], ['eur', '€']] as const}>{([t, txt]) => <button type="button" classList={{ an: a().typ === t }} onClick={() => aendere({ typ: t })}>{txt}</button>}</For></span>
      <button type="button" class="knopf klein still" aria-label="Abzug entfernen" onClick={() => schreib(x().eigen.filter((y) => y.id !== p.id), 'Abzug dieser Rechnung entfernen')}>✕</button>
    </span>}</Show>
  );
}

/** 4 – Abzüge: Einbehalt dieser Rechnung (leer: wie im LV) und die Rechenleiter. */
function Abzuege(p: { r: Zeile }): JSX.Element {
  return (<div class="re-abzuege"><RechnungLeiter rechnung={p.r} /></div>);
}

/** Text für den Prüfvermerk aus den Abweichungen zur Firma: „Pos. 01.0010: 200 statt 210 m²“, dazu Preise der Firma, die nicht die des
 *  Auftrags sind (aus dem Einlesen): „Pos. 02.0010: EP 44,00 € laut Auftrag statt 46,00 €“ (20.12.2026 – vorher nur die Mengen). */
function abweichungenText(r: Zeile): string {
  if (!nachAufmass(r)) return '';
  const lvId = String(r.werte.lv ?? ''), stand = standAus(zeilenBis(lebendeMit('aufmass', 'lv', lvId), rechnungenVon(lvId), r));
  const mengen = lebendeMit('rechnungsmenge', 'rechnung', r.id).map((m) => {
    const q = sicht.lv_position?.[String(m.werte.position)]; const s = stand.get(String(m.werte.position)) ?? 0, f = zahl(m.werte.menge);
    return q && !q.geloescht && Math.abs(s - f) > 0.0005 ? `Pos. ${String(q.werte.oz ?? '')}: ${s.toLocaleString('de-DE')} statt ${f.toLocaleString('de-DE')} ${String(q.werte.einheit ?? '')}`.trim() : '';
  });
  const ep = epVon(lvId), pos = new Map(lebendeMit('lv_position', 'lv', lvId).map((q) => [ozSchluessel(q.werte.oz), q]));
  const preise = Object.entries(ausleseVon(r)?.stellen ?? {}).map(([oz, st]) => {
    const q = pos.get(ozSchluessel(oz)), e = q ? ep(q) : null, f = st.werte.ep;
    return q && e != null && f != null && Math.abs(e - f) >= 0.005 ? `Pos. ${String(q.werte.oz ?? '')}: EP ${eur(e)} € laut Auftrag statt ${eur(f)} €` : '';
  });
  return [...mengen, ...preise].filter(Boolean).join('; ');
}

/** 5 – Freigabe: frei festgesetzter Zahlbetrag (mit Pflichtgrund), Prüfvermerk, Abschließen, Freigabe-PDF. */
function Freigabe(p: { r: Zeile }): JSX.Element {
  const hand = () => p.r.werte.zahlbetrag_hand != null && p.r.werte.zahlbetrag_hand !== '';
  const gefordert = () => zahl(p.r.werte.betrag), kuerzung = () => gefordert() > 0 && leistungJetzt(p.r) < gefordert() - 0.5;
  const vor = createMemo(() => abweichungenText(p.r));
  const rechnerisch = () => { const lvId = String(p.r.werte.lv ?? ''); const b = bedingungenVon(lvId);
    return leiter(rechnungenVon(lvId), p.r.id, b, (x) => leistungJetzt(x)).find((z) => z.titel === 'Zahlbetrag netto')?.betrag ?? 0; };
  return (
    <div class="re-freigabe">
      <Show when={hand()} fallback={<Show when={darfSchreiben(p.r)}><button type="button" class="knopf klein still" onClick={() => setze(p.r, { zahlbetrag_hand: rechnerisch() }, 'Zahlbetrag frei festsetzen')}>＋ abweichender Zahlbetrag mit Begründung …</button></Show>}>
        <div class="re-kopf re-hand">
          <RFeld r={p.r} n="zahlbetrag_hand" /><RFeld r={p.r} n="hand_grund" titel="Begründung (Pflicht – steht im Prüfblatt und in der Freigabe)" />
          <Show when={darfSchreiben(p.r)}><button type="button" class="knopf klein still" onClick={() => setze(p.r, { zahlbetrag_hand: null, hand_grund: null }, 'Wieder rechnerisch')}>✕ wieder rechnerisch</button></Show>
        </div>
      </Show>
      <RFeld r={p.r} n="notiz" titel={kuerzung() ? 'Kürzung begründen (steht auf dem Prüfblatt)' : 'Bemerkung zur Prüfung (steht auf dem Prüfblatt)'} />
      <Show when={vor() && darfSchreiben(p.r) && !String(p.r.werte.notiz ?? '').includes(vor())}>
        <p class="still-text klein-text">Vorschlag aus den Abweichungen zur Firma: {vor()} <button type="button" class="knopf klein still" onClick={() => setze(p.r, { notiz: [String(p.r.werte.notiz ?? '').trim(), vor()].filter(Boolean).join('\n') }, 'Prüfvermerk')}>übernehmen</button></p>
      </Show>
      <PruefKnoepfe r={p.r} />
    </div>
  );
}

/** Abschließen / Zurücknehmen und die Freigabe – in der Karte und im letzten Schritt gleich. */
function PruefKnoepfe(p: { r: Zeile }): JSX.Element {
  const fehlt = () => (p.r.werte.zahlbetrag_hand != null && p.r.werte.zahlbetrag_hand !== '' && !String(p.r.werte.hand_grund ?? '').trim() ? 'Für den frei festgesetzten Zahlbetrag fehlt die Begründung.' : '');
  return (
    <div class="re-knoepfe">
      <Show when={istGeprueft(p.r)} fallback={<button type="button" class="knopf haupt" disabled={!darf('rechnung', 'schreiben') || !!fehlt()} title={fehlt() || 'Aufmaß und Betrag festhalten – spätere Aufmaße zählen erst in der nächsten Rechnung'} onClick={() => abschliessen(p.r)}>✓ Prüfung abschließen</button>}>
        <span class="pille gut">geprüft{p.r.werte.geprueft_am ? ` am ${datumText(p.r.werte.geprueft_am)}` : ''}</span>
        <Show when={zuruecknehmbar(p.r) && darf('rechnung', 'schreiben')}><button type="button" class="knopf" onClick={() => zuruecknehmen(p.r)}>Prüfung zurücknehmen</button></Show>
      </Show>
      <button type="button" class="knopf" title="Ein PDF: Rechnungsfreigabe, Prüfblatt, Massenermittlung und die Rechnung der Firma mit den Prüfzeichen – was hinein soll, im Druckfenster wählen" onClick={() => druckOeffnen('ava.freigabe', p.r.id)}>⎙ Freigabepaket (PDF) …</button>
      <small class="still-text klein-text re-paket">Freigabe · Prüfblatt · Massenermittlung · Rechnung der Firma mit Prüfzeichen</small>
      <Show when={fehlt()}><small class="fehler-text">{fehlt()}</small></Show>
    </div>
  );
}

const SCHRITTE = ['Rechnung', 'Wie prüfen?', 'Leistung', 'Abzüge', 'Freigabe'];
const [schritt, setSchritt] = createSignal<{ id: string; nr: number } | null>(null);
// jederzeit unterbrechen (Wunsch 09.12.2026): wo man war, merkt sich das Fenster je Rechnung – beim nächsten Öffnen geht es dort weiter
const unterbrochen = new Map<string, number>();
export const schrittFuerSchritt = (id: string, nr?: number) => setSchritt({ id, nr: unterbrochen.get(id) ?? nr ?? 1 });
const unterbrechen = () => { const s = schritt(); if (s) unterbrochen.set(s.id, s.nr); setSchritt(null); };
const KARTE_AB_WERK = 440;
const [kartenBreite, setKartenBreite] = createSignal(holen<number>('re.aufmass.karte', KARTE_AB_WERK));

/** „Schritt für Schritt“: dieselben Teile wie in der Karte, nacheinander; in Schritt 3 (nach Aufmaß) die Aufmaßprüfung selbst. */
function SchrittFenster(): JSX.Element {
  const r = () => { const s = schritt(); const z = s ? sicht.rechnung?.[s.id] : undefined; return z && !z.geloescht ? z : undefined; };
  const nr = () => schritt()?.nr ?? 1, geh = (n: number) => setSchritt({ id: schritt()!.id, nr: Math.max(1, Math.min(5, n)) });
  const [knoepfe, setKnoepfe] = createSignal<Knopf[]>([]);
  // Mitte für die Aufmaßprüfung im Fenster: das LV der Rechnung, ihre Knöpfe stehen im Fenster
  const mitte = (): Mitte => ({ alle: () => [], zeilen: () => [], fest: () => ({}), gewaehlt: () => String(r()?.werte.lv ?? ''), onWahl: () => {}, onOeffnen: () => {}, setReihe: () => {}, setKnoepfe, setNeu: () => {} });
  createEffect(() => { if (schritt() && !r()) setSchritt(null); });
  return (
    // am Schlüssel der Rechnung (nicht an ihrem Wert): „Fertig“ wählt sie ab, während Teile des Fensters im selben Durchgang noch lesen –
    // aus dem Datenbestand gelesen ist das harmlos, ein Zugriff über das Show-Argument wäre ein „Stale read“
    <Show when={r()?.id} keyed>{(id) => {
      const z = () => sicht.rechnung![id]!;
      createEffect(() => setRechnungWahl(id));
      const lv = () => sicht.lv?.[String(z().werte.lv ?? '')];
      // Einzelrechnung (auch Rechnung ohne Auftrag): kein Schritt „Wie prüfen?“ – dort gäbe es nur eine Erklärung (15.12.2026)
      const mit = (n: number) => !(n === 2 && EINZELN.has(String(z().werte.art)));
      const weiter = (d: 1 | -1) => { let n = nr() + d; while (n > 1 && n < 5 && !mit(n)) n += d; geh(n); };
      createEffect(() => { if (!mit(nr())) geh(nr() + 1); });
      // schmal (890, Wunsch 21.12.2026: 50 schmaler als vorher) – nur der Schritt „Leistung“ mit Aufmaß ist breit, dort stehen Tabelle und Karte
      // (oder die Rechnung der Firma) nebeneinander: so breit, dass Rechenweg und GP geprüft neben dem Dokument stehen (20.12.2026); und von
      // Hand in der Breite ziehbar (Dialog gross: resize)
      return (
        <Dialog titel={`Rechnung prüfen · ${name(z().werte.firma)} · ${rechnungTitel(z(), rechnungenVon(String(z().werte.lv ?? '')))}${z().werte.nummer ? ` Nr. ${String(z().werte.nummer)}` : ''}`}
          gross breite={nr() === 3 && nachAufmass(z()) && lv() ? 1760 : 890} onAbbrechen={unterbrechen}
          knoepfe={<>
            <span class="re-fenster-links"><button type="button" class="knopf still" title="Fenster schließen – alles Eingetragene bleibt, beim nächsten „Schritt für Schritt“ geht es hier weiter" onClick={unterbrechen}>Unterbrechen</button>
              <Show when={nr() > 1}><button type="button" class="knopf" onClick={() => weiter(-1)}>← Zurück</button></Show></span>
            <span class="re-summe">Leistungsstand netto <b>{eur(leistungJetzt(z()))} €</b>{zahl(z().werte.betrag) ? ` · gefordert ${eur(zahl(z().werte.betrag))} €` : ''}</span>
            <Show when={nr() < 5} fallback={<button type="button" class="knopf haupt" onClick={() => { unterbrochen.delete(schritt()!.id); setSchritt(null); }}>Fertig</button>}><button type="button" class="knopf haupt" onClick={() => weiter(1)}>Weiter →</button></Show>
          </>}>
          <div class="re-fenster"><nav class="re-schritte" aria-label="Schritte">
            <For each={SCHRITTE}>{(t, i) => <Show when={mit(i() + 1)}><button type="button" classList={{ hier: nr() === i() + 1, ok: nr() > i() + 1 }} aria-current={nr() === i() + 1 ? 'step' : undefined} onClick={() => geh(i() + 1)}>{SCHRITTE.slice(0, i() + 1).filter((_, k) => mit(k + 1)).length} {t}</button></Show>}</For>
          </nav>
          <div class="re-schritt" classList={{ voll: nr() === 3 && !!nachAufmass(z()) && !!lv() }}>
            <Show when={nr() === 1}><h3>Rechnung</h3><Kopf r={z()} /></Show>
            <Show when={nr() === 2}><h3>Wie wird geprüft?</h3><Pruefweg r={z()} /><p class="still-text klein-text">Vorgeschlagen ist der Weg der letzten Rechnung dieser Art. Wechseln geht auch später – Aufmaß und Zeilen bleiben erhalten.</p></Show>
            <Show when={nr() === 3}>
              <Show when={nachAufmass(z()) && lv()} fallback={<><h3>Leistung</h3><Leistung r={z()} /><FirmaImDokument r={z()} mitKnopf /></>}>
                <div class="re-aufmass">
                  <div class="re-aufmass-baum"><div class="re-aufmass-knoepfe"><For each={knoepfe()}>{(k) => <button type="button" class="knopf klein" disabled={k.gesperrt} onClick={(e) => k.tun(e)}>{k.titel}</button>}</For></div>
                    {/* ohne PDF der Firma nur der Hinweis – über der Tabelle statt in einer eigenen Spalte, die der Tabelle den Platz nimmt (20.12.2026) */}
                    <Show when={!dokumentDer(z()) && !(lvZeiger() && sicht.lv_position?.[lvZeiger()!])}><FirmaImDokument r={z()} mitKnopf /></Show>
                    <Aufmasspruefung {...mitte()} /></div>
                  {/* Schieber zwischen Tabelle und Karte (Wunsch 09.12.2026) – gemerkt; ab Werk so breit, dass die Aufmaßzeilen ganz hineinpassen */}
                  <Show when={lvZeiger() && sicht.lv_position?.[lvZeiger()!]}><Griff titel="Breite der Aufmaßkarte" wert={kartenBreite()} min={300} max={900} werk={KARTE_AB_WERK} richtung={-1} dezent
                    onWert={setKartenBreite} onFertig={(w) => merken('re.aufmass.karte', w)} />
                  <div class="re-aufmass-karte" style={{ 'flex-basis': `${kartenBreite()}px` }}><AufmassKarte position={sicht.lv_position![lvZeiger()!]!} heftzwecke={<Kreuz titel="Schließen" onZu={() => setLvZeiger(null)} />} /></div></Show>
                  {/* auch vor dem Dokument der Schieber (Wunsch 21.12.2026) – dieselbe gemerkte Breite wie die Karte */}
                  <Show when={dokumentDer(z()) && !(lvZeiger() && sicht.lv_position?.[lvZeiger()!])}><Griff titel="Breite des Dokuments" wert={kartenBreite()} min={300} max={1100} werk={KARTE_AB_WERK} richtung={-1} dezent
                    onWert={setKartenBreite} onFertig={(w) => merken('re.aufmass.karte', w)} />
                  <div class="re-aufmass-karte re-aufmass-dok" style={{ 'flex-basis': `${kartenBreite()}px` }}><FirmaImDokument r={z()} mitKnopf /></div></Show>
                </div>
              </Show>
            </Show>
            <Show when={nr() === 4}><h3>Abzüge und Einbehalt</h3><p class="still-text klein-text">Was im Auftrag vereinbart ist, gilt ab Werk – hier je Rechnung änderbar.</p><Abzuege r={z()} /></Show>
            <Show when={nr() === 5}><h3>Freigabe</h3><div class="re-zwei"><Freigabe r={z()} /><div><RechnungLeiter rechnung={z()} nurAnzeigen /></div></div></Show>
          </div></div>
        </Dialog>
      );
    }}</Show>
  );
}

/** Die Rechnung der Firma zum Abhaken (16.12.2026: im Fenster „Rechnung prüfen“ fehlte sie, ohne PDF gab es keinen Hinweis) – in Karte
 *  und Fenster gleich; ohne PDF der Weg, eins dazuzulegen. */
function FirmaImDokument(p: { r: Zeile; /** der Knopf zum Dazulegen – nicht, wo der Kopf der Rechnung ihn schon zeigt (Karte) */ mitKnopf?: boolean }): JSX.Element {
  return <Show when={dokumentDer(p.r)} fallback={<p class="still-text klein-text re-dok-fehlt">Abhaken im Dokument: an dieser Rechnung hängt noch kein PDF der Firma{p.mitKnopf ? '.' : ' – oben „Rechnung der Firma dazulegen …“.'}
    <Show when={p.mitKnopf && darfSchreiben(p.r)}> <button type="button" class="knopf klein" onClick={() => belegDazu(p.r)}>Rechnung der Firma dazulegen …</button></Show></p>}>
    <RechnungImDokument r={p.r} /></Show>;
}

/** Karte der Rechnung (Mitte der Ansicht „Rechnungen“): alles untereinander. */
export function RechnungKarte(p: { r: Zeile; rechnungen: Zeile[] }): JSX.Element {
  const app = useContext(AppUmgebung);
  return (
    <section class="re-karte" aria-label="Rechnung">
      <h2>{rechnungTitel(p.r, p.rechnungen)}{p.r.werte.nummer ? <small> Nr. {String(p.r.werte.nummer)}</small> : ''} · {name(p.r.werte.firma)}
        <span class="pille" classList={{ gut: istGeprueft(p.r) }}>{istGeprueft(p.r) ? `geprüft${p.r.werte.geprueft_am ? ` ${datumText(p.r.werte.geprueft_am)}` : ''}` : 'in Prüfung'}</span></h2>
      <Kopf r={p.r} />
      <h3>Prüfen</h3><Pruefweg r={p.r} />
      <Leistung r={p.r} zumAufmass={() => { setRechnungWahl(p.r.id); app?.onReiter('aufmass'); }} />
      <FirmaImDokument r={p.r} />
      <Abzuege r={p.r} />
      <h3>Freigabe</h3><Freigabe r={p.r} />
      <Show when={p.r.werte.abgelegt}><p class="re-abgelegt">📁 Geprüft abgelegt: <code>{String(p.r.werte.abgelegt)}</code></p></Show>
    </section>
  );
}

/** Frei vergeben (Entscheidung 15.12.2026: ein Fenster, drei Arten, ein Knopf) – ohne Ausschreibung und Angebotsverfahren:
 *  „ohne LV“ (bisher „Zettelwirtschaft“): Firma, Kostengruppe, Summe – ein LV ohne Positionen, an die Firma vergeben, abgerechnet mit Einzelrechnungen;
 *  „auf Grundlage eines LV“: ein LV des Projekts an eine Firma, Preise wie geschätzt oder hier eingetippt;
 *  „Rechnung ohne Auftrag“: je Firma und Kostengruppe gesammelt (wie bisher), oben in der Liste – gleich mit der ersten Rechnung. */
type VergabeArt = 'ohne_lv' | 'lv' | 'ohne_auftrag';
const [frei, setFrei] = createSignal<{ art: VergabeArt; lv?: Zeile } | null>(null);
/** Der eine Knopf „Frei vergeben …“ (15.12.2026: in Rechnungen und Aufträgen, nicht in der Aufmaßprüfung) – mit LV ohne Auftrag gleich „auf Grundlage eines LV“. */
export const freiVergebenKnopf = (l?: Zeile, auftrag?: unknown): Knopf[] => (projektId() && darf('lv', 'schreiben') ? [{ titel: 'Frei vergeben …', zeichen: 'vertrag', gruppe: 'Neu',
  hilfe: 'Auftrag ohne Ausschreibung (ohne LV oder auf Grundlage eines LV) oder Rechnung ohne Auftrag', tun: () => setFrei({ art: l && !auftrag && !l.werte.ohne_lv ? 'lv' : 'ohne_lv', lv: l }) }] : []);
/** Das Fenster dazu: danach ist das LV gewählt; eine Rechnung ohne Auftrag geht an onRechnung (sonst in die Rechnungen springen). */
export function FreiVergebenFenster(p: { m: Mitte; onRechnung?: (id: string) => void }): JSX.Element {
  return <Show when={frei() && projektId()}><FreieVergabe projekt={projektId()!} art={frei()!.art} lv={frei()!.lv} onZu={() => setFrei(null)}
    onFertig={(id, r) => { setFrei(null); lvWaehlen(p.m, id); if (r) { if (p.onRechnung) p.onRechnung(r); else springeZu('rechnung', r, { modul: 'ava', ansicht: 'rechnungen' }); } }} /></Show>;
}

function FreieVergabe(p: { projekt: string; art: VergabeArt; lv?: Zeile; onZu: () => void; onFertig: (lv: string, rechnung?: string) => void }): JSX.Element {
  const lvf = (n: string) => modell('lv').felder.find((f) => f.name === n)!;
  const [art, setArt] = createSignal<VergabeArt>(p.art);
  const [firma, setFirma] = createSignal<string | null>(null), [kg, setKg] = createSignal<string | null>(null), [summe, setSumme] = createSignal<Wert>(null);
  // Rechnung ohne Auftrag (Entscheidung 15.12.2026): erst das Fenster mit den Angaben der Rechnung, angelegt wird bei „Rechnung anlegen“
  const [re, setRe] = createSignal<Record<string, Wert>>({ eingang: heute() });
  const rf = (n: string) => modell('rechnung').felder.find((f) => f.name === n)!;
  const offeneLvs = () => lebende('lv').filter((l) => l.werte.projekt === p.projekt && !l.werte.ohne_lv && !l.werte.archiviert && !lvZahlen(l.id).auftrag).sort((a, b) => lvFolge(a, b));
  const [lvId, setLvId] = createSignal<string | null>(p.lv && !lvZahlen(p.lv.id).auftrag ? p.lv.id : offeneLvs()[0]?.id ?? null);
  const [preise, setPreise] = createSignal<'geschaetzt' | 'eintippen'>('geschaetzt'), [ep, setEp] = createSignal<Record<string, Wert>>({});
  const positionen = () => (lvId() ? positionenVon(lvId()!).filter((q) => !istText(q.werte.art) && q.werte.art !== 'titel') : []);
  const ok = () => {
    if (!firma()) { hinweis('Bitte die Firma wählen.', { art: 'fehler' }); return; }
    const angebot = (lv: string) => ({ objekt: 'angebot', art: 'anlegen' as const, objektId: neueKennung(), werte: { projekt: p.projekt, lv, bieter: firma(), beauftragt: true, auftragsdatum: heute() } });
    if (art() === 'lv') {
      if (!lvId()) { hinweis('Bitte das LV wählen.', { art: 'fehler' }); return; }
      const a = angebot(lvId()!), wert = (q: Zeile): Wert => (preise() === 'eintippen' && ep()[q.id] != null ? ep()[q.id]! : q.werte.ep ?? null);
      ausfuehrenMehrere([a, ...positionen().filter((q) => wert(q) != null).map((q): Vorlage => ({ objekt: 'angebot_preis', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.projekt, angebot: a.objektId, position: q.id, ep: wert(q) } })),
        { objekt: 'lv', art: 'aendern', objektId: lvId()!, werte: { status: 'vergeben' } }], `LV frei vergeben an ${name(firma())}`);
      p.onFertig(lvId()!); return;
    }
    if (art() === 'ohne_auftrag') {
      // je Firma und Kostengruppe ein Sammel-LV – gibt es das schon, kommt die Rechnung dorthin
      const da = lebende('lv').find((l) => l.werte.projekt === p.projekt && l.werte.ohne_auftrag === true && (l.werte.kostengruppe ?? null) === kg() && lvZahlen(l.id).auftrag?.werte.bieter === firma());
      const lv = da?.id ?? neueKennung();
      if (!da) ausfuehrenMehrere([{ objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: p.projekt, name: `${name(firma())} (ohne Auftrag)`, kostengruppe: kg(), status: 'vergeben', ohne_lv: true, ohne_auftrag: true, ve_prozent: 0, ma_prozent: 0 } }, angebot(lv)], 'Rechnung ohne Auftrag');
      const r = rechnungAnlegen(sicht.lv![lv]!, 'einzel', { firma: firma(), ...re() });
      if (r.grund) { hinweis(r.grund); p.onFertig(lv); } else p.onFertig(lv, r.id);
      return;
    }
    const lv = neueKennung();
    ausfuehrenMehrere([{ objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: p.projekt, name: `${name(firma())} (ohne LV)`, kostengruppe: kg(), status: 'vergeben', ohne_lv: true, auftragssumme: summe(), ve_prozent: 0, ma_prozent: 0 } }, angebot(lv)], 'Auftrag ohne LV');
    p.onFertig(lv);
  };
  const ARTEN: [VergabeArt, string][] = [['ohne_lv', 'Auftrag ohne LV'], ['lv', 'Auftrag auf Grundlage eines LV'], ['ohne_auftrag', 'Rechnung ohne Auftrag']];
  return (
    <Dialog titel="Frei vergeben" breit onAbbrechen={p.onZu} geaendert={() => !!firma()}
      knoepfe={<><button type="button" class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>{art() === 'ohne_auftrag' ? 'Rechnung anlegen' : 'Vergeben'}</button></>}>
      <div class="formular">
        <div class="auswahl segment" role="radiogroup" aria-label="Art der Vergabe"><For each={ARTEN}>{([k, t]) => <button type="button" role="radio" aria-checked={art() === k} classList={{ aktiv: art() === k }} onClick={() => setArt(k)}>{t}</button>}</For></div>
        <p class="still-text klein-text">{art() === 'ohne_lv' ? 'Für kleine Aufträge ohne Ausschreibung: nur Firma und Summe. Geprüft wird jede Rechnung für sich (Betrag oder Positionen von Hand), ohne Einbehalt; sie zählt in der Kostenkontrolle unter der Kostengruppe.'
          : art() === 'lv' ? 'Ein LV des Projekts ohne Angebotsverfahren an eine Firma vergeben – die Preise wie geschätzt oder hier eingetippt; danach am Auftrag änderbar.'
          : 'Eine Rechnung, zu der es keinen Auftrag gibt – sie steht unter „Rechnungen ohne Auftrag“ und zählt in der Kostenkontrolle. Wird doch ein Auftrag daraus: „In einen Auftrag umwandeln“.'}</p>
        <FeldEingabe feld={{ name: 'firma', titel: 'Firma', art: 'verweis', ziel: 'kontakt', pflicht: true }} wert={firma()} onWert={(w) => setFirma(w ? String(w) : null)} />
        <Show when={art() === 'lv'} fallback={<>
          <FeldEingabe feld={lvf('kostengruppe')} wert={kg()} onWert={(w) => setKg(w ? String(w) : null)} />
          <Show when={art() === 'ohne_lv'}><FeldEingabe feld={{ ...lvf('auftragssumme'), titel: 'Auftragssumme netto in € (leer: zählt, was abgerechnet wird)' }} wert={summe()} onWert={setSumme} /></Show>
          <Show when={art() === 'ohne_auftrag'}><div class="re-kopf-zeile fv-re"><For each={[['nummer', 'Rechnungsnr.'], ['datum', 'Datum'], ['eingang', 'Eingang'], ['betrag', 'gefordert netto']] as const}>{([n, t]) =>
            <FeldEingabe feld={{ ...rf(n), titel: t }} wert={re()[n] ?? null} onWert={(w) => setRe({ ...re(), [n]: w })} />}</For></div></Show></>}>
          <Show when={offeneLvs().length} fallback={<p class="hinweis-kasten klein-text">Im Projekt gibt es noch kein LV ohne Auftrag. Ein LV legst du unter „Leistungsverzeichnis“ an (auch aus einer Datei, einem Katalog oder einem anderen Projekt) – oder du vergibst hier „Auftrag ohne LV“.</p>}>
          <FeldEingabe feld={{ name: 'lv', titel: 'Leistungsverzeichnis', art: 'auswahl', pflicht: true, optionen: offeneLvs().map((l) => ({ wert: l.id, titel: nummerUndName(l.werte) })) }} wert={lvId()} onWert={(w) => setLvId(w ? String(w) : null)} /></Show>
          <div class="auswahl segment klein" role="radiogroup" aria-label="Preise"><button type="button" role="radio" aria-checked={preise() === 'geschaetzt'} classList={{ aktiv: preise() === 'geschaetzt' }} onClick={() => setPreise('geschaetzt')}>Preise wie geschätzt</button>
            <button type="button" role="radio" aria-checked={preise() === 'eintippen'} classList={{ aktiv: preise() === 'eintippen' }} onClick={() => setPreise('eintippen')}>Preise eintippen</button></div>
          <Show when={preise() === 'eintippen'}><table class="fv-preise"><thead><tr><th>OZ</th><th>Kurztext</th><th class="r">Menge</th><th class="r">EP €</th></tr></thead><tbody>
            <For each={positionen()}>{(q) => <tr><td>{String(q.werte.oz ?? '')}</td><td>{String(q.werte.kurztext ?? '')}</td><td class="r">{mengeText(q.werte.menge)} {String(q.werte.einheit ?? '')}</td>
              <td class="r"><FeldEingabe ohneBeschriftung feld={{ name: 'ep', titel: `EP ${String(q.werte.oz ?? '')}`, art: 'zahl' }} wert={ep()[q.id] ?? q.werte.ep ?? null} onWert={(w) => setEp({ ...ep(), [q.id]: w })} /></td></tr>}</For>
          </tbody></table></Show>
        </Show>
      </div>
    </Dialog>
  );
}

export function Rechnungen(m: Mitte): JSX.Element {
  const lv = () => lvVon(m);
  const a = aufmassVon(() => lv()?.id);
  const z = createMemo(() => (lv() ? lvZahlen(lv()!.id) : undefined));
  const waehle = (id: string) => { setRechnungWahl(id); };
  createEffect(() => m.setKnoepfe([
    ...(lv() && z()?.auftrag && darf('rechnung', 'schreiben') ? [{ titel: 'Rechnung', zeichen: 'neu', gruppe: 'Neu', haupt: true, tun: (e: MouseEvent) => neueRechnung(e, lv()!, (id) => { waehle(id); schrittFuerSchritt(id); }) }] : []),
    ...freiVergebenKnopf(lv(), z()?.auftrag),
    // wie bisher: aus den Rechnungen ohne Auftrag wird doch ein Auftrag (ohne LV, Summe = was abgerechnet wird)
    ...(lv()?.werte.ohne_auftrag && darf('lv', 'schreiben') ? [{ titel: 'In einen Auftrag umwandeln', zeichen: 'vertrag', gruppe: 'Bearbeiten', tun: () => {
      const l = lv()!; ausfuehren({ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { ohne_auftrag: false, name: String(l.werte.name ?? '').replace(/ \(ohne Auftrag\)$/, ' (ohne LV)') } }, `${String(l.werte.name ?? 'LV')}: jetzt ein Auftrag`);
      hinweis('Jetzt ein Auftrag ohne LV – die Rechnungen bleiben.', { aktion: { titel: 'Rückgängig', tun: rueckgaengig } }); } }] : []),
    ...(a.r() ? [{ titel: 'Schritt für Schritt', zeichen: 'liste_aufgaben', gruppe: 'Prüfen', tun: () => schrittFuerSchritt(a.r()!.id, istGeprueft(a.r()!) ? 5 : 2) },
      { titel: 'Freigabepaket', zeichen: 'drucken', gruppe: 'Ausgabe', tun: () => druckOeffnen('ava.freigabe', a.r()!.id) }] : []),
    ...(lv() && darf('rechnung', 'schreiben') ? [{ titel: 'Rechnung einlesen …', zeichen: 'datei_hoch', gruppe: 'Austausch', tun: () => rechnungEinlesen(String(lv()!.werte.projekt), lv()!.id) }] : []),
    ...avaLoeschenKnopf(() => (a.r() ? { objekt: 'rechnung', id: a.r()!.id } : null), lv),
  ]));
  // wie bisher: in der Mitte der Baum Projekt › LV › Rechnungen mit dem Zahlbetrag, die Karte der gewählten Rechnung rechts
  const unter = (l: Zeile): LvUnterzeile[] => { const R = rechnungenVon(l.id), gew = lvVon(m)?.id === l.id ? a.r() : null;
    return reihe(R).map((r) => ({ id: r.id, titel: rechnungTitel(r, R), marke: istGeprueft(r) ? '✓' : undefined, klein: r.werte.nummer ? `Nr. ${String(r.werte.nummer)}` : undefined, wert: zahlbetragNetto(r), an: gew?.id === r.id, onWahl: () => waehle(r.id), onDoppelklick: () => alsFensterOeffnen(modell('rechnung'), r.id) })); };
  // „Ohne LV“ (Entscheidung 15.12.2026): Rechnungen ohne Auftrag direkt als Zeilen, Aufträge ohne LV mit ihren Rechnungen darunter – kein Ordner je Firma
  const ohneLv = { titel: 'Ohne LV', gehoert: (l: Zeile) => l.werte.ohne_lv === true, zeilen: () => {
    const L = lebende('lv').filter((l) => l.werte.projekt === projektId() && l.werte.ohne_lv === true && !l.werte.archiviert).sort(lvFolge), gew = a.r()?.id;
    const reZeile = (l: Zeile, r: Zeile, R: Zeile[], tief: boolean): LvUnterzeile => ({ id: r.id, lv: l.id, tief, titel: l.werte.ohne_auftrag ? `${name(lvZahlen(l.id).auftrag?.werte.bieter ?? r.werte.firma)} · ${rechnungTitel(r, R)}` : rechnungTitel(r, R),
      klein: [l.werte.ohne_auftrag && l.werte.kostengruppe ? `KG ${String(l.werte.kostengruppe)}` : '', r.werte.nummer ? `Nr. ${String(r.werte.nummer)}` : ''].filter(Boolean).join(' · ') || undefined,
      marke: istGeprueft(r) ? '✓' : undefined, wert: zahlbetragNetto(r), an: gew === r.id, onWahl: () => waehle(r.id), onDoppelklick: () => alsFensterOeffnen(modell('rechnung'), r.id) });
    return L.flatMap((l) => { const R = reihe(rechnungenVon(l.id));
      if (l.werte.ohne_auftrag) return R.map((r) => reZeile(l, r, R, false));
      return [{ id: l.id, lv: l.id, titel: nummerUndName(l.werte), klein: `Auftrag ohne LV${zahl(l.werte.auftragssumme) ? ` · ${eur(zahl(l.werte.auftragssumme))} €` : ''}`, wert: lvZahlen(l.id).stand.aktuell, an: lvVon(m)?.id === l.id && !gew, onWahl: () => setRechnungWahl(null) },
        ...R.map((r) => reZeile(l, r, R, true))]; }); } };
  return (<>
    <SchrittFenster />
    <FreiVergebenFenster m={m} onRechnung={(r) => waehle(r)} />
    <LvListe m={m} gruppe={ohneLv} leer={<LeereSeite mitte titel={`Rechnungen gibt es für ${verweisname('projekt', projektId() ?? '') || 'dieses Projekt'} noch nicht`}>
      <p class="still-text">Rechnungen gehören zu einem Auftrag: erst ein LV anlegen und vergeben – oder mit „Frei vergeben …“ einen Auftrag ohne LV oder gleich eine Rechnung ohne Auftrag anlegen.</p></LeereSeite>} wertTitel="Zahlbetrag" wert={(l) => { const z2 = lvZahlen(l.id); return z2.auftrag ? z2.stand.aktuell : null; }}
      zusatz={(l) => [l.werte.ohne_auftrag ? 'ohne Auftrag' : l.werte.ohne_lv ? 'ohne LV' : '', lvZahlen(l.id).auftrag ? `🔒 ${name(lvZahlen(l.id).auftrag!.werte.bieter)}` : l.werte.auftrag_ruht ? 'Auftrag ruht' : 'nicht vergeben'].filter(Boolean).join(' · ')} unter={unter} />
  </>);
}

/** Zahlbetrag netto einer Rechnung (wie bisher in der Spalte „Zahlbetrag“ des Baums) – aus derselben Rechenleiter wie die Karte. */
export function zahlbetragNetto(r: Zeile): number | null {
  const lvId = String(r.werte.lv ?? ''); if (!lvId) return null;
  const ep = epVon(lvId), z = leiter(rechnungenVon(lvId), r.id, bedingungenVon(lvId), (x) => leistungJetzt(x, ep));
  return z.find((x) => x.summe && x.titel.startsWith('Zahlbetrag netto'))?.betrag ?? null;
}

/** Rechts in „Rechnungen“ (wie bisher): die Karte der gewählten Rechnung mit den Reitern Rechnung · PDF (Rechnungsfreigabe) · Abzüge (Vorgabe des Auftrags). */
export function RechnungRechts(p: { r: Zeile; heftzwecke: JSX.Element }): JSX.Element {
  const [wahl, setWahl] = createSignal(0);
  const R = () => rechnungenVon(String(p.r.werte.lv ?? ''));
  const lv = () => sicht.lv?.[String(p.r.werte.lv ?? '')];
  // dazu die Reiter, die jede Karte bekommt (z. B. „Dokumente“ mit der Rechnung der Firma) – wie in der Detailkarte
  const weitere = () => reiterFuerAlle.map((f) => f(modell('rechnung'), p.r)).filter((x): x is NonNullable<typeof x> => !!x);
  return <Kartenrahmen klasse="re-rechts" label="Rechnung" heftzwecke={p.heftzwecke} reiterWahl={wahl()} onReiterWahl={setWahl} reiter={[
    { titel: 'Rechnung', inhalt: () => <RechnungKarte r={p.r} rechnungen={R()} /> },
    { titel: 'PDF', inhalt: () => <DruckBlatt ausdruck="ava.freigabe" objekt={p.r.id} /> },
    { titel: 'Abzüge', inhalt: () => <Show when={lv()} fallback={<p class="still-text">Ohne Auftrag (LV) keine Abzüge.</p>}>{(l) => <AbzugsEditor lv={l()} />}</Show> },
    // wie bisher „Zahlungen …“: Abschläge, die vor dem Bauportal oder ohne Rechnung gezahlt wurden – zählen als „bisherige Zahlungen“
    { titel: 'Zahlungen', inhalt: () => <Show when={lv()} fallback={<p class="still-text">Ohne Auftrag (LV) keine Zahlungen.</p>}>{(l) => <>
      <p class="still-text klein-text">Abschläge, die vor dem Bauportal oder ohne Rechnung gezahlt wurden (brutto wie überwiesen, netto wird gerechnet): Sie zählen als „bisherige Zahlungen“ der nächsten Abschlags- und der Schlussrechnung.</p>
      <Unterliste titel="Zahlungen ohne Rechnung" objekt="zahlung" fest={{ projekt: l().werte.projekt ?? null, lv: l().id }} haupt="bezeichnung" neben={['art', 'datum', 'brutto', 'netto']} platzhalter="z. B. 1. Abschlag (vor dem Bauportal)" />
      <Show when={bedingungenVon(l().id).vorherFrei}>{(n) => <p class="still-text klein-text">Zusammen netto {eur(n())} € als bisherige Zahlungen.</p>}</Show></>}</Show> },
    ...weitere(),
  ]} />;
}
