// Angebotsbesprechung in der Oberfläche: anlegen bzw. öffnen an der Karte des Angebots; an der Karte des Protokolls der
// Abgleich mit den Daten (solange Entwurf) und Abschließen. Die Rechnung „Protokoll aus den Daten“ steht in
// module/ava/besprechung.ts; hier werden nur die Quellen zusammengesucht und die Befehle geschickt.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Vorlage, Zeile } from '../kern/befehl';
import type { Wert, Werte } from '../kern/modell';
import { GRUNDLAGEN, abgleich, ausDenDaten, klaerungspunkte, rueckweg, type Quellen } from '../module/ava/besprechung';
import { Dialog } from './baukasten/dialog';
import { nachOz, wertung, zahl } from '../module/ava/rechnung';
import { angeboteVon, positionenVon, preiseVon } from './avadaten';
import { AG_ARTEN, AG_HINWEIS, vertragAusDaten, type AgArt } from '../module/ava/vertrag';
import { istPauschal, preisText, verguetungHinweise, zahlungsplanPruefen } from '../module/ava/verguetung';
import { FeldEingabe } from './baukasten/feld';
import { lvZahlen } from './avadaten';
import { einsatzAus } from '../module/bauzeitenplan/gewerke';
import { isoAus } from '../module/bauzeitenplan/kalender';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht, wirksameWerte } from './unterbau/abgleich';
import { darf, ich, modell, neueKennung, ruf } from './unterbau/api';
import { protokollSuchen, type Fund } from '../module/ava/protokollsuche';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { springeZu } from './sprung';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { druckenMitUnterschrift } from './druck';
import { Auswahlliste } from './baukasten/auswahlliste';
import { dateiZeigen } from './baukasten/ansehen';
import { dokumenteAblegen } from './dokumentablage';
import { datumKurz as kurz, heuteIso } from '../kern/datum';
import { jsonAus } from '../kern/werttext';


/** Die Quellen eines Angebots: Projekt, Büro, Bieter:in, Angebot, LV und die Termine des Gewerks im Bauzeitenplan. */
function quellen(angebot: Werte): Quellen {
  const lv = sicht.lv?.[String(angebot.lv)] && wirksameWerte(modell('lv'), sicht.lv[String(angebot.lv)]!.werte), projekt = String(angebot.projekt ?? '');
  const kg = lv?.kostengruppe ? sicht.kostengruppe?.[String(lv.kostengruppe)]?.werte : undefined;
  const q: Quellen = {
    projekt: sicht.projekt?.[projekt]?.werte, bauherr: sicht.kontakt?.[String(sicht.projekt?.[projekt]?.werte.bauherrschaft ?? '')]?.werte, buero: sicht.buero?.[BUERO_ID]?.werte, bieter: sicht.kontakt?.[String(angebot.bieter)]?.werte, angebot, lv,
    gewerkName: lv?.gewerk ? String(sicht.gewerk?.[String(lv.gewerk)]?.werte.name ?? '') : '', kostengruppe: kg ? String(kg.nummer ?? '') : '',
    bauleitung: ich().name,   // wer das Protokoll führt, sitzt fürs Büro mit am Tisch
  };
  // Klärungspunkte aus dem Preisspiegel: Abweichung vom Mittel, Bedarfs-/Wahlpositionen, fehlende Preise
  const lvId = String(angebot.lv ?? ''), eigenes = angeboteVon(lvId).find((x) => x.werte.bieter === angebot.bieter && x.werte.lv === angebot.lv);
  if (eigenes) {
    const ang = angeboteVon(lvId), pr = preiseVon(ang);
    q.netto = wertung(positionenVon(lvId), ang, (a, p) => { const x = pr.get(`${a}:${p}`)?.werte.ep; return x == null || x === '' ? null : zahl(x); }).find((w) => w.angebot === eigenes.id)?.netto || undefined;
    q.klaerung = klaerungspunkte(nachOz(lebende('lv_position').filter((x) => x.werte.lv === lvId && !x.werte.nachtrag)), ang, eigenes.id,
      (a, p) => { const x = pr.get(`${a}:${p}`)?.werte.ep; return x == null || x === '' ? null : zahl(x); });
  }
  // Termine: die Leistungen des Plans mit diesem Gewerk nach VOB/C oder dieser Firma
  const v = projekt ? aktuelleVersion(projekt) : undefined;
  if (v) {
    const ids = new Set(lebende('vorgang').filter((x) => x.werte.version === v.id && ((lv?.gewerk && x.werte.vob === lv.gewerk) || (angebot.bieter && x.werte.firma === angebot.bieter))).map((x) => x.id));
    if (ids.size) {
      const e = einsatzAus(planDerVersion(v.id), ids);
      if (e.length) q.termine = {
        beginn: isoAus(e[0]![0]), fertig: isoAus(e.at(-1)![1]),
        unterbrechung: e.length > 1 ? e.map(([a, b]) => `${kurz(isoAus(a))}–${kurz(isoAus(b))}`).join(', ') : '',
        plan: `Version „${String(v.werte.name ?? '')}“`,
      };
    }
  }
  return q;
}

/** Angebotsbesprechung zu einem Angebot anlegen, wenn sie fehlt (aus den Daten) – liefert das Protokoll, ohne es zu öffnen. */
export function besprechungAnlegen(angebot: Zeile): string | undefined {
  const da = lebende('besprechung').find((b) => b.werte.angebot === angebot.id);
  if (da) return da.id;
  if (!darf('besprechung', 'schreiben')) return undefined;
  const id = neueKennung(), a = angebot.werte, daten = ausDenDaten(quellen(a));
  ausfuehrenMehrere([
    { objekt: 'besprechung', art: 'anlegen', objektId: id, werte: { projekt: a.projekt ?? null, lv: a.lv ?? null, angebot: angebot.id, stand: 'entwurf', datum: heuteIso(), teilnehmer: ich().name ?? '' } },
    { objekt: 'besprechung', art: 'aendern', objektId: id, werte: { ...daten, quellen: JSON.stringify(daten) }, herkunft: 'daten' },
  ], 'Angebotsbesprechung anlegen');
  return id;
}
/** Angebotsbesprechung zu einem Angebot öffnen – fehlt sie, aus den Daten anlegen (Karte des Angebots, Preisspiegel). */
export function besprechungOeffnen(angebot: Zeile): void {
  const id = besprechungAnlegen(angebot);
  if (id) springeZu('besprechung', id, { projekt: String(angebot.werte.projekt), modul: 'ava', ansicht: 'besprechungen' });
}
/** Abgeschlossenes Protokoll wieder öffnen (es folgt dann wieder den Daten). */
export const besprechungWiederOeffnen = (z: Zeile) => ausfuehren({ objekt: 'besprechung', art: 'aendern', objektId: z.id, werte: { stand: 'entwurf' } }, 'Angebotsbesprechung wieder öffnen');
/** Protokoll in den Papierkorb (mit Rückgängig). */
export const besprechungLoeschen = (z: Zeile) => ausfuehren({ objekt: 'besprechung', art: 'loeschen', objektId: z.id }, 'Angebotsbesprechung löschen');
/** Ausgefülltes, unterschriebenes Blatt (Scan oder Foto) zum Protokoll einlesen – im Ordner der Protokolle abgelegt. */
export const besprechungEinlesen = (z: Zeile, f: File[]) => {
  const titel = `Angebotsbesprechung ${String(z.werte.bieter ?? '').split('\n')[0]}`.trim();
  if (f.length) dokumenteAblegen(f, { zu: { objekt: 'besprechung', id: z.id, titel, art: 'protokoll' } });
};
/** Digital unterschreiben (am Tablet oder Handy vor Ort): erst die Bauleitung, dann die Bieter:in. */
export const besprechungUnterschreiben = (z: Zeile) => druckenMitUnterschrift('ava.besprechung', z.id, ['', String(z.werte.bieter ?? '').split('\n')[0]?.trim() || 'Bieter:in']);
// Im Ordner suchen (wie bisher): Treffer im Projektordner ansehen und zuordnen – die Datei bleibt, wo sie ist. Ein Ergebnis zur Zeit
// (gezeigt bei „Auf Papier“ und in der Mitte von Besprechung & Vergabe – dieselbe Liste)
const [funde, setFunde] = createSignal<{ id: string; liste: Fund[] } | null>(null);
export async function besprechungImOrdnerSuchen(z: Zeile): Promise<void> {
  const a = sicht.angebot?.[String(z.werte.angebot)], l = sicht.lv?.[String(z.werte.lv)];
  const bieter = String(sicht.kontakt?.[String(a?.werte.bieter ?? '')]?.werte.name ?? z.werte.bieter ?? '');
  const gewerk = String(sicht.gewerk?.[String(l?.werte.gewerk ?? '')]?.werte.name ?? l?.werte.name ?? '');
  try { setFunde({ id: z.id, liste: protokollSuchen((await ruf<{ dateien: { pfad: string; geaendert: string }[] }>(`/api/ablage/alle?projekt=${String(z.werte.projekt ?? '')}`)).dateien, bieter, gewerk) }); }
  catch (e) { fehlerMelden(e); }
}
/** Was „Im Ordner suchen“ gefunden hat: ansehen, zuordnen. */
export function ProtokollFunde(p: { z: Zeile }) {
  const projekt = () => String(p.z.werte.projekt ?? '');
  const zuordnen = async (f: Fund) => {
    try { await ruf('/api/dokument/verweis', { id: neueKennung(), projekt: projekt(), pfad: f.pfad, art: 'Protokoll', bezug_objekt: 'besprechung', bezug: p.z.id }); setFunde(null); hinweis(`„${f.name}“ gehört jetzt zum Protokoll.`); }
    catch (e) { fehlerMelden(e); }
  };
  return <Show when={funde()?.id === p.z.id ? funde()!.liste : undefined}>{(f) => <div class="bsp-funde">
    <Show when={f().length} fallback={<span class="still-text klein-text">Nichts Passendes im Projektordner gefunden (Dateiname mit „Besprechung“ oder „Protokoll“ und der Bieter:in).</span>}>
      <For each={f()}>{(x) => <div class="reihe"><span class="bsp-fund" title={x.pfad}>{x.name}<small class="still-text"> · {x.pfad.split('/').slice(0, -1).join('/')}</small></span>
        <button type="button" class="knopf klein" onClick={() => dateiZeigen([{ name: x.name, url: `/api/ablage/datei?projekt=${projekt()}&pfad=${encodeURIComponent(x.pfad)}`, laden: `/api/ablage/datei?projekt=${projekt()}&pfad=${encodeURIComponent(x.pfad)}&laden=1` }], x.name)}>Ansehen</button>
        <button type="button" class="knopf klein haupt" onClick={() => void zuordnen(x)}>Zuordnen</button></div>}</For></Show>
    <button type="button" class="knopf klein" onClick={() => setFunde(null)}>Schließen</button></div>}</Show>;
}
/** Bauvertrag zum beauftragten Angebot öffnen – fehlt er, einmal aus Auftrag und Protokoll anlegen (danach ein eigenes Schriftstück). */
export function bauvertragOeffnen(angebot: Zeile): void {
  const id = bauvertragVon(angebot);
  if (id) springeZu('bauvertrag', id, { projekt: String(angebot.werte.projekt), modul: 'ava', ansicht: 'bauvertraege' });
}
/** Der Bauvertrag zum beauftragten Angebot – fehlt er, aus Auftrag und Protokoll anlegen. Auch das Auftragsschreiben ist dieser Vertrag (als Brief). */
export function bauvertragVon(angebot: Zeile): string | undefined {
  const da = lebende('bauvertrag').find((b) => b.werte.angebot === angebot.id);
  if (da) return da.id;
  if (!darf('bauvertrag', 'schreiben')) return undefined;
  const id = neueKennung(), a = angebot.werte;
  ausfuehrenMehrere([
    { objekt: 'bauvertrag', art: 'anlegen', objektId: id, werte: { projekt: a.projekt ?? null, lv: a.lv ?? null, angebot: angebot.id, datum: heuteIso() } },
    { objekt: 'bauvertrag', art: 'aendern', objektId: id, werte: vertragWerte(angebot, 'unternehmen'), herkunft: 'daten' },
  ], 'Bauvertrag anlegen');
  return id;
}
/** Die Texte des Vertrags aus Auftrag und Protokoll – für diese Art der Auftraggeber:in. */
function vertragWerte(angebot: Zeile, agArt: AgArt): Werte {
  const a = angebot.werte, q = quellen(a), protokoll = lebende('besprechung').find((b) => b.werte.angebot === angebot.id);
  const vertreter = sicht.kontakt?.[String(q.projekt?.bh_vertreter ?? '')]?.werte;
  return vertragAusDaten({ agArt, projekt: q.projekt, bauherr: q.bauherr, vertreter, bieter: q.bieter, lv: q.lv, angebot: a, gewerkName: q.gewerkName, summe: lvZahlen(String(a.lv)).haupt,
    protokoll: protokoll?.werte, bueroOrt: String(q.buero?.ort ?? ''), heute: heuteIso() });
}
/** Wie bisher: die Art der Auftraggeber:in wählen baut die Texte neu auf (BGB bzw. VOB/B) – ein Rückgängig für alles. Darunter der Hinweis zur Art. */
export function BauvertragArt(p: { z: Zeile }) {
  const art = () => (String(p.z.werte.ag_art ?? '') || 'unternehmen') as AgArt;
  const feld = () => modell('bauvertrag').felder.find((f) => f.name === 'ag_art')!;
  const wechseln = (w: Wert) => {
    const angebot = sicht.angebot?.[String(p.z.werte.angebot)];
    if (!angebot || !w || w === art()) return;
    ausfuehren({ objekt: 'bauvertrag', art: 'aendern', objektId: p.z.id, werte: vertragWerte(angebot, w as AgArt) }, `Bauvertrag für ${AG_ARTEN.find((x) => x.wert === w)?.titel ?? ''} neu aufgebaut`);
  };
  return <div class="bv-art">
    <FeldEingabe feld={feld()} wert={art()} gesperrt={!darf('bauvertrag', 'schreiben')} onWert={wechseln} />
    <Show when={AG_HINWEIS[art()]}><p class="still-text klein-text">{AG_HINWEIS[art()]}</p></Show>
    <p class="still-text klein-text">Aus Auftrag und Protokoll vorausgefüllt – jeder Text änderbar. Andere Art der Auftraggeber:in baut die Texte neu auf.</p>
    <For each={vertragHinweise(p.z, art())}>{(t) => <p class="warn-kasten klein-text">{t}</p>}</For>
  </div>;
}
/** Fallstricke der Vergütungsform am Bauvertrag (Global-Pauschale, öffentliche AG, Zahlungsplan bei Privatpersonen) */
function vertragHinweise(z: Zeile, art: AgArt): string[] {
  const a = sicht.angebot?.[String(z.werte.angebot)], P = lebende('besprechung').find((b) => b.werte.angebot === a?.id)?.werte ?? {};
  const form = P.verguetung ?? sicht.lv?.[String(a?.werte.lv)]?.werte.verguetung;
  return [...verguetungHinweise(form, art), ...(istPauschal(form) && P.abrechnung === 'zahlungsplan' ? zahlungsplanPruefen(P.zahlungsplan, art === 'privat') : [])];
}
/** Unter „Preis“ im Protokoll (16.12.2026): Hinweise zur Vergütungsform, Prüfung des Zahlungsplans, Preistext passend zur Wahl. */
export function VerguetungPruefung(p: { z: Zeile }) {
  const w = () => p.z.werte;
  const bgb = () => /bgb/i.test(String(w().vertragsgrundlage ?? ''));
  const hinweise = () => [...verguetungHinweise(w().verguetung, ''), ...(istPauschal(w().verguetung) && w().abrechnung === 'zahlungsplan' ? zahlungsplanPruefen(w().zahlungsplan, bgb()) : [])];
  const preis = () => preisText(w().verguetung, w().pauschalsumme);
  return <>
    <For each={hinweise()}>{(t) => <p class="warn-kasten klein-text">{t}</p>}</For>
    <Show when={darf('besprechung', 'schreiben') && String(w().preis ?? '') !== preis()}>
      <button type="button" class="verweis-knopf klein-text" onClick={() => ausfuehren({ objekt: 'besprechung', art: 'aendern', objektId: p.z.id, werte: { preis: preis() } }, 'Preistext zur Vergütung')}>Preistext zur Vergütung übernehmen: „{preis()}“</button>
    </Show>
  </>;
}

/** An der Karte des Angebots: Angebotsbesprechung und (nach der Vergabe) Bauvertrag – anlegen oder öffnen. */
export function BesprechungKnopf(p: { angebot: Zeile }) {
  const da = createMemo(() => lebende('besprechung').find((b) => b.werte.angebot === p.angebot.id));
  const vertrag = createMemo(() => lebende('bauvertrag').find((b) => b.werte.angebot === p.angebot.id));
  return (
    <div class="karte-fuss">
      <Show when={da() || darf('besprechung', 'schreiben')}><button type="button" class="knopf" onClick={() => besprechungOeffnen(p.angebot)}>{da() ? 'Angebotsbesprechung öffnen' : 'Angebotsbesprechung anlegen'}</button></Show>
      <Show when={p.angebot.werte.beauftragt === true && (vertrag() || darf('bauvertrag', 'schreiben'))}>
        <button type="button" class="knopf" onClick={() => bauvertragOeffnen(p.angebot)}>{vertrag() ? 'Bauvertrag öffnen' : 'Bauvertrag anlegen'}</button>
      </Show>
    </div>
  );
}

/** An der Karte des Protokolls: solange Entwurf, folgt es den Daten (auf Knopfdruck); Hinweise bei von Hand Geändertem. */
export function BesprechungAbgleich(p: { z: Zeile }) {
  const m = modell('besprechung');
  const titel = (f: string) => m.felder.find((x) => x.name === f)?.titel ?? f;
  const schreiben = () => darf('besprechung', 'schreiben');
  const entwurf = () => p.z.werte.stand !== 'abgeschlossen';
  const stand = (): Werte => jsonAus<Werte>(p.z.werte.quellen, {});
  const daten = createMemo(() => { const a = sicht.angebot?.[String(p.z.werte.angebot)]; return a ? ausDenDaten(quellen(a.werte)) : null; });
  const vergleich = createMemo(() => (daten() ? abgleich(p.z.werte, p.z.herkunft, daten()!, stand()) : { folgen: {}, hinweise: [] }));
  const n = () => Object.keys(vergleich().folgen).length;
  const aendern = (werte: Werte, titelText: string, herkunft?: string) =>
    ausfuehren({ objekt: 'besprechung', art: 'aendern', objektId: p.z.id, werte, ...(herkunft ? { herkunft } : {}) } as Vorlage, titelText);
  const neuerStand = (mehr: Werte) => JSON.stringify({ ...stand(), ...mehr });
  const rueck = createMemo(() => rueckZeilen(p.z));
  const [abschluss, setAbschluss] = createSignal(false);
  return (
    <Show when={schreiben()}>
      <div class="bsp-abgleich">
        <Show when={entwurf()} fallback={<p class="still-text klein-text">Abgeschlossen – das Protokoll folgt den Daten nicht mehr. <button type="button" class="knopf klein" onClick={() => aendern({ stand: 'entwurf' }, 'Angebotsbesprechung wieder öffnen')}>Wieder öffnen</button></p>}>
          <Show when={n()}>
            <div class="bsp-zeile"><span>{n()} {n() === 1 ? 'Feld folgt' : 'Felder folgen'} den Daten ({Object.keys(vergleich().folgen).map(titel).join(', ')})</span>
              <button type="button" class="knopf klein haupt" onClick={() => aendern({ ...vergleich().folgen, quellen: neuerStand(vergleich().folgen) }, 'Angebotsbesprechung aus den Daten', 'daten')}>Aktualisieren</button></div>
          </Show>
          <For each={vergleich().hinweise}>{(h) => (
            <div class="bsp-zeile bsp-hinweis"><span><b>{titel(h.feld)}</b> wurde von Hand geändert – in den Daten steht jetzt „{h.neu}“.</span>
              <span class="reihe">
                <button type="button" class="knopf klein" onClick={() => aendern({ quellen: neuerStand({ [h.feld]: h.neu }) }, `${titel(h.feld)}: eigene Angabe behalten`)}>Behalten</button>
                <button type="button" class="knopf klein" onClick={() => aendern({ [h.feld]: h.neu, quellen: neuerStand({ [h.feld]: h.neu }) }, `${titel(h.feld)} aus den Daten`, 'daten')}>Übernehmen</button>
              </span></div>
          )}</For>
          {/* Rückweg (entschieden 12.12.2026, Variante B): wie viele Angaben beim Abschließen zurück in die Plattform gehen – „Ansehen …“ öffnet dasselbe Fenster */}
          <Show when={rueck().length}>
            <div class="bsp-zeile bsp-rueck"><span><b>{rueck().length}</b> {rueck().length === 1 ? 'Angabe' : 'Angaben'} aus dem Gespräch {rueck().length === 1 ? 'geht' : 'gehen'} beim Abschließen zurück in die Plattform</span>
              <button type="button" class="knopf klein" onClick={() => setAbschluss(true)}>Ansehen …</button></div>
          </Show>
        </Show>
        <Show when={abschluss()}><Abschliessen z={p.z} onZu={() => setAbschluss(false)} /></Show>
      </div>
    </Show>
  );
}

/** Was aus dem Gespräch beim Abschließen in Adressen und LV geht (alt → neu) – für die Leiste über dem Formular und das Fenster „Abschließen“. */
function rueckZeilen(z: Zeile) {
  const a = sicht.angebot?.[String(z.werte.angebot)], k = a ? sicht.kontakt?.[String(a.werte.bieter)] : undefined, l = sicht.lv?.[String(z.werte.lv)];
  return rueckweg(z.werte, k && !k.geloescht ? k : undefined, l && !l.geloescht ? l : undefined, a?.werte.beauftragt === true).filter((x) => darf(x.objekt, 'schreiben'));
}

/** Abschließen (wie bisher): was im Gespräch geklärt wurde, geht – je Zeile mit Haken – in Adressen und LV; alles mit einem Rückgängig. */
export function Abschliessen(p: { z: Zeile; onZu: () => void }) {
  const angebot = () => sicht.angebot?.[String(p.z.werte.angebot)];
  const zeilen = createMemo(() => rueckZeilen(p.z));
  const [aus, setAus] = createSignal(new Set<string>());
  const ok = () => {
    const gewaehlt = zeilen().filter((x) => !aus().has(x.id)), je = new Map<string, Vorlage>();
    for (const x of gewaehlt) { const k = `${x.objekt}:${x.objektId}`; const v = je.get(k) ?? { objekt: x.objekt, art: 'aendern', objektId: x.objektId, werte: {} }; v.werte![x.feld] = x.wert; je.set(k, v); }
    ausfuehrenMehrere([{ objekt: 'besprechung', art: 'aendern', objektId: p.z.id, werte: { stand: 'abgeschlossen' } }, ...je.values()], 'Angebotsbesprechung abschließen');
    p.onZu();
  };
  return (
    <Dialog titel="Angebotsbesprechung abschließen" onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>Abschließen</button></>}>
      <Show when={zeilen().length} fallback={<p>Danach folgt das Protokoll den Daten nicht mehr. Aus dem Gespräch geht nichts Neues in Adressen oder LV.</p>}>
        <p>Diese Angaben aus dem Gespräch gehen beim Abschließen mit:</p>
        <ul class="bsp-rueckweg">
          <For each={zeilen()}>{(x) => (
            <li><label><input type="checkbox" checked={!aus().has(x.id)} onChange={(e) => { const n = new Set(aus()); if (e.currentTarget.checked) n.delete(x.id); else n.add(x.id); setAus(n); }} />
              <span><b>{x.titel}</b> <small class="still-text">{x.ziel}</small><br />{x.alt} → <b>{x.neu}</b></span></label></li>
          )}</For>
        </ul>
        <Show when={angebot()?.werte.beauftragt !== true}><p class="still-text klein-text">Noch nicht vergeben – die Ausführungszeit geht erst nach der Vergabe ins LV (dann wieder öffnen und erneut abschließen).</p></Show>
        <p class="still-text klein-text">Rückgängig mit Strg+Z nimmt alles zusammen zurück.</p>
      </Show>
    </Dialog>
  );
}

/** Unter den Vertragsgrundlagen (wie bisher): die Grundlagen dieses Protokolls als Vorgabe des Büros merken – gilt für neue Protokolle. */
export function GrundlagenMerken(p: { z: Zeile }) {
  const neu = () => Object.fromEntries(GRUNDLAGEN.map(([n]) => [`bv_${n}`, String(p.z.werte[n] ?? '')]));
  const gleich = () => GRUNDLAGEN.every(([n, , v]) => String(p.z.werte[n] ?? '') === (String(sicht.buero?.[BUERO_ID]?.werte[`bv_${n}`] ?? '') || v));
  return <Show when={darf('buero', 'schreiben')}>
    <button type="button" class="knopf klein" disabled={gleich()} title={gleich() ? 'So steht es schon in der Vorgabe des Büros' : 'Gilt dann für neue Angebotsbesprechungen'}
      onClick={() => { ausfuehren({ objekt: 'buero', art: 'aendern', objektId: BUERO_ID, werte: neu() }, 'Grundlagen als Vorgabe des Büros'); hinweis('Grundlagen als Vorgabe des Büros gemerkt – gilt für neue Protokolle.'); }}>Als Vorgabe des Büros merken</button>
  </Show>;
}

/** Unter „Bauherr:in / AG“ (Wunsch 12.12.2026): aus den Beteiligten des Projekts wählen – Name und Anschrift kommen ins Feld. */
export function BauherrWahl(p: { z: Zeile }) {
  const projekt = () => String(p.z.werte.projekt ?? '');
  const kontakte = createMemo(() => {
    const ids = [String(sicht.projekt?.[projekt()]?.werte.bauherrschaft ?? ''), ...lebende('projekt_kontakt').filter((x) => x.werte.projekt === projekt()).map((x) => String(x.werte.kontakt ?? ''))];
    return [...new Set(ids.filter(Boolean))].map((id) => sicht.kontakt?.[id]).filter((k): k is Zeile => !!k && !k.geloescht);
  });
  const text = (k: Zeile) => [String(k.werte.name ?? ''), [k.werte.strasse, [k.werte.plz, k.werte.ort].filter(Boolean).join(' ')].map((x) => String(x ?? '').trim()).filter(Boolean).join(', ')].filter(Boolean).join('\n');
  return (
    <Show when={darf('besprechung', 'schreiben') && p.z.werte.stand !== 'abgeschlossen' && kontakte().length}>
      <Auswahlliste titel="Aus den Beteiligten" aussehen="chip" platzhalter="Aus den Beteiligten wählen …" wert={null}
        optionen={kontakte().map((k) => ({ wert: k.id, titel: String(k.werte.name ?? '') }))}
        onWert={(id) => { const k = kontakte().find((x) => x.id === id); if (k) ausfuehren({ objekt: 'besprechung', art: 'aendern', objektId: p.z.id, werte: { bauherr: text(k) } }, 'Bauherr:in aus den Beteiligten'); }} />
    </Show>
  );
}
