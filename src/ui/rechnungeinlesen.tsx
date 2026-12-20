// Rechnung einlesen (wie das Angebot als Kette mit Schiebern, 01.12.2026): LV → Angebot → Auftrag → Rechnung. Quelle ist eine
// E-Rechnung (XRechnung, ZUGFeRD), GAEB X89, ein PDF, Scan, Foto, Word oder Excel der Firma. Kopf (Nummer, Datum, netto) und Positionen
// kommen aus der Datei; fehlt das LV oder der Auftrag, legt die Kette sie auf Wunsch an. Die Mengen gehen als „Menge laut Firma“
// ins Aufmaß, das Original liegt danach bei der Rechnung (Projektordner) – mit den Stellen seiner Zahlen für „Prüfen im Dokument“.
// Gerechnet in module/ava/rechnungimport, ausgeführt als ein Schritt (ein Rückgängig).
import { naechsteLaufnummer } from '../kern/modell';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { firmenSchluessel } from '../kern/dokumenterkennung';
import { heuteIso } from '../kern/datum';
import { mengenZuordnen } from '../module/ava/aufmasslesen';
import { RECHNUNGSARTEN } from '../module/ava/beipackzettel';
import { eRechnungLesen, eRechnungXml, type ERechnung } from '../module/ava/erechnung';
import { lvAusTabelle } from '../module/ava/lvexcel';
import { gaebDekodieren } from '../module/ava/gaeb';
import type { Vorschlag } from '../module/ava/lvlesen';
import { nachOz } from '../module/ava/rechnung';
import { rechnungAusDatei, rechnungAusGaeb, rechnungKette, type Auslese, type LeseZeile } from '../module/ava/rechnungimport';
import { MengenTabelle, mengenBefehle } from './aufmasseinlesen';
import { Auswahlliste } from './baukasten/auswahlliste';
import { base64, dateiWaehlen, tabelleWaehlen } from './baukasten/dateiwahl';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe, Schalter } from './baukasten/feld';
import { DOKUMENTE, ocrText, ocrZuUnsicher, type Gelesen } from './dateilesen';
import { dokumenteAblegen } from './dokumentablage';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { modell, neueKennung, ruf } from './unterbau/api';
import { hinweis, fehlerMelden } from './unterbau/meldungen';
import { spaltenZiehbar } from './baukasten/spalten';
import { euro, nachNummer } from '../kern/werttext';
import { lvName } from './avadaten';

const [offen, setOffen] = createSignal<{ projekt: string; lv: string | null } | null>(null);
/** Öffnet das Einlesen – lv: der gewählte Auftrag (sonst wird er nach der Firma vorgeschlagen). */
export function rechnungEinlesen(projekt: string, lv: string | null = null): void { setOffen({ projekt, lv }); }

export interface Quelle { name: string; r: ERechnung; titel: Vorschlag[]; auslese?: Auslese; datei?: File; text: string; erechnung: boolean; ocr?: { ocr: boolean; ocrGuete?: number } }
const NEU = 'neu';
const auftragVon = (lv: string) => lebende('angebot').find((a) => a.werte.lv === lv && a.werte.beauftragt === true);

/** Eine Datei lesen: E-Rechnung (Daten der Firma) und – bei PDF, Scan, Foto, Word – Text und Stellen über den Dateidienst. */
export async function lesen(f: File): Promise<Quelle | null> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const xml = /\.(pdf|xml)$/i.test(f.name) ? await eRechnungXml(bytes) : null;
  const e = xml ? eRechnungLesen(xml) : null;
  // GAEB X89 (Rechnung als GAEB-Datei): Positionen mit Menge und EP der Firma, das Original kommt zur Rechnung
  if (/\.(x|p)89$/i.test(f.name) || (/\.xml$/i.test(f.name) && !e && /<GAEB[\s>]/.test(new TextDecoder().decode(bytes.subarray(0, 2000))))) {
    const g = rechnungAusGaeb(gaebDekodieren(bytes));
    return { name: f.name, r: g.r, titel: g.titel, datei: f, text: g.r.firma, erechnung: false };
  }
  if (/\.xml$/i.test(f.name)) return e ? { name: f.name, r: e, titel: [], text: e.firma, erechnung: true } : null;
  let g: (Gelesen & { zeilen: LeseZeile[] }) | null = null;
  try { g = await ruf<Gelesen & { zeilen: LeseZeile[] }>('/api/datei/lv', { name: f.name, inhalt: await base64(f) }); }
  catch (err) { if (!e) { fehlerMelden(err); return null; } }
  const d = g ? rechnungAusDatei(g.zeilen, g.vorschlag) : null;
  if (d && g?.ocr) { d.auslese.ocr = true; if (g.ocrGuete != null) d.auslese.ocrGuete = g.ocrGuete; }   // Scan: Stellen aus der Texterkennung – ohne errechnete Zeichen (wie bisher); Güte für den Hinweis
  // E-Rechnung: Zahlen aus den Daten der Firma, die Stellen aus dem Text daneben
  return { name: f.name, r: e ?? d!.r, titel: d?.titel ?? [], auslese: d?.auslese, datei: f, text: (g?.zeilen ?? []).filter((z) => z.seite <= 1).map((z) => z.text).join('\n'), erechnung: !!e, ...(g?.ocr ? { ocr: { ocr: true, ocrGuete: g.ocrGuete } } : {}) };
}

function Fenster(p: { projekt: string; lv: string | null; onZu: () => void }) {
  const [q, setQ] = createSignal<Quelle | null>(null), [liest, setLiest] = createSignal(false);
  const kontakte = createMemo(() => lebende('kontakt').filter((k) => k.werte.art !== 'person').sort((a, b) => String(a.werte.name ?? '').localeCompare(String(b.werte.name ?? ''), 'de')));
  const lvs = createMemo(() => [...lebendeMit('lv', 'projekt', p.projekt)].sort(nachNummer));
  const [firma, setFirma] = createSignal<string | null>(p.lv ? String(auftragVon(p.lv)?.werte.bieter ?? '') || null : null);
  const [lv, setLv] = createSignal<string>(p.lv ?? '');
  const [art, setArt] = createSignal('abschlag'), [nummer, setNummer] = createSignal(''), [datum, setDatum] = createSignal(''), [betrag, setBetrag] = createSignal<number | null>(null);
  const [mitPositionen, setMitPositionen] = createSignal(true), [mitAngebot, setMitAngebot] = createSignal(true), [mitAuftrag, setMitAuftrag] = createSignal(true), [original, setOriginal] = createSignal(true);
  const [name, setName] = createSignal(''), [aus, setAus] = createSignal<Set<string>>(new Set());

  /** Firma aus dem Text der Datei (E-Rechnung: Name der Firma) – sonst die des gewählten Auftrags. */
  const firmaAus = (t: string) => { const s = firmenSchluessel(t); if (!s) return null;
    return kontakte().find((k) => { const n = firmenSchluessel(k.werte.name); return n.length > 2 && (s === n || s.includes(n)); })?.id ?? null; };
  const lvVorschlag = (f: string | null) => { const l = lvs().filter((x) => f && auftragVon(x.id)?.werte.bieter === f); return l.length === 1 ? l[0]!.id : ''; };
  const geladen = (x: Quelle) => {
    setQ(x); setNummer(x.r.nummer); setDatum(x.r.datum); setBetrag(x.r.netto || null); setAus(new Set<string>());
    if (!firma()) setFirma(firmaAus(x.erechnung ? x.r.firma : x.text) ?? null);
    if (!lv()) setLv(lvVorschlag(firma()) || NEU);
    if (!name()) setName(x.name.replace(/\.[^.]+$/, ''));
  };
  const datei = () => dateiWaehlen(`.xml,.x89,.p89,.X89,.P89,${DOKUMENTE}`, async (f) => { setLiest(true); try { const x = await lesen(f); if (x) geladen(x); else hinweis(`„${f.name}“ lässt sich nicht als Rechnung lesen.`, { art: 'fehler' }); } finally { setLiest(false); } });
  const excel = () => tabelleWaehlen((d, t) => { try { const z = lvAusTabelle(t).zeilen;
    const zeilen = z.filter((x) => x.art !== 'titel').map((x) => ({ oz: x.oz, kurztext: x.kurztext, menge: x.menge, einheit: x.einheit, ep: x.ep, gp: x.menge != null && x.ep != null ? Math.round(x.menge * x.ep * 100) / 100 : null }));
    const titel = z.filter((x) => x.art === 'titel').map((x): Vorschlag => ({ art: 'titel', oz: x.oz, kurztext: x.kurztext, langtext: '', menge: null, einheit: '', ep: null, gp: null, zeilen: [] }));
    geladen({ name: d, r: { nummer: '', datum: '', firma: '', netto: Math.round(zeilen.reduce((s, x) => s + (x.gp ?? 0), 0) * 100) / 100, ust: null, brutto: null, zahlbetrag: null, zeilen, abzuege: [] }, titel, text: '', erechnung: false });
  } catch (e) { fehlerMelden(e); } });

  const lvNeu = () => lv() === NEU;
  const auftrag = () => (lv() && !lvNeu() ? auftragVon(lv()) : undefined);
  const positionen = createMemo(() => (lv() && !lvNeu() ? nachOz(lebende('lv_position').filter((x) => x.werte.lv === lv())) : []));
  const mengen = createMemo(() => mengenZuordnen((q()?.r.zeilen ?? []).filter((z) => z.oz).map((z) => ({ oz: z.oz, menge: z.menge })), positionen()));
  const fehlen = createMemo(() => (q() && !lvNeu() ? lvAusTabelle([['OZ', 'Kurztext'], ...q()!.r.zeilen.map((z) => [z.oz, z.kurztext])], positionen()).positionen : 0));
  // Angebot und Auftrag braucht es nur, wo der Auftrag fehlt; ein Angebot dieser Firma im LV wird zum Auftrag
  const angebotDa = () => (lv() && !lvNeu() && firma() ? lebende('angebot').find((a) => a.werte.lv === lv() && a.werte.bieter === firma()) ?? null : null);
  const ohneAuftrag = () => !auftrag();
  const doppelt = createMemo(() => !!nummer() && lebende('rechnung').some((x) => x.werte.projekt === p.projekt && String(x.werte.nummer ?? '') === nummer() && (!firma() || x.werte.firma === firma())));
  const nr = () => naechsteLaufnummer(lvs().map((l) => l.werte.nummer));
  const fehlt = (): string => {
    if (!q()) return 'Bitte erst die Datei wählen.';
    if (!firma()) return 'Bitte die Firma wählen.';
    if (!lv()) return 'Bitte den Auftrag (LV) wählen.';
    if (lvNeu() && !name().trim()) return 'Bitte das neue LV benennen.';
    if (doppelt()) return `Die Rechnung ${nummer()} ist schon eingelesen.`;
    return '';
  };
  const einlesen = () => {
    if (fehlt()) { hinweis(fehlt(), { art: 'fehler' }); return; }
    const x = q()!, lvId = lvNeu() ? neueKennung() : lv(), angebot = ohneAuftrag() && mitAngebot();
    const ohne = new Set(mengen().treffer.filter((t) => aus().has(t.position)).map((t) => t.oz));
    const vh = angebotDa();
    const e = rechnungKette(x.r, x.titel, {
      lv: { id: lvId, ...(lvNeu() ? { neu: { name: name().trim(), nummer: nr(), gewerk: null } } : {}) }, positionen: lvNeu() || mitPositionen(),
      angebot: angebot ? { bieter: firma()!, vorhanden: vh?.id ?? null, eingang: heuteIso() } : null, auftrag: angebot && mitAuftrag(),
      rechnung: { art: art(), nummer: nummer().trim(), datum: datum(), betrag: betrag(), firma: firma(), eingang: heuteIso() }, ohne,
    }, p.projekt, positionen(), vh ? lebendeMit('angebot_preis', 'angebot', vh.id).map((a) => ({ id: a.id, position: String(a.werte.position) })) : [], neueKennung, x.auslese);
    ausfuehrenMehrere(e.befehle, `Rechnung ${nummer() || x.name} eingelesen`);
    p.onZu();
    hinweis([`Rechnung ${nummer() || ''} von ${verweisname('kontakt', firma()!)} angelegt`.replace('  ', ' '), lvNeu() ? `LV „${name().trim()}“ mit ${e.neuePositionen} Positionen` : e.neuePositionen ? `${e.neuePositionen} Positionen ins LV` : '',
      angebot ? `${mitAuftrag() ? 'Auftrag' : 'Angebot'} mit ${e.preise} Preisen` : '', e.mengen ? `${e.mengen} Mengen ins Aufmaß` : ''].filter(Boolean).join(', ') + ' – rückgängig mit Strg+Z.');
    // das Original zur Rechnung – über die Dokumentablage (Ordner nach der Rolle „Rechnungsprüfung“, Vorschaubild), eigener Schritt
    if (original() && x.datei) dokumenteAblegen([x.datei], { zu: { objekt: 'rechnung', id: e.rechnung, titel: 'Rechnung', art: art() === 'schluss' ? 'schlussrechnung' : 'rechnung' }, direkt: true });
  };
  return (
    <Dialog titel="Rechnung einlesen" gross onAbbrechen={p.onZu} geaendert={() => !!q()}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!!fehlt()} title={fehlt() || undefined} onClick={einlesen}>Einlesen</button></>}>
      <div class="einlesen formular">
        <div class="reihe">
          <button type="button" class="knopf" onClick={datei} disabled={liest()}>{liest() ? 'Wird gelesen …' : 'E-Rechnung, PDF, Scan, Foto oder Word …'}</button>
          <button type="button" class="knopf" onClick={excel}>Excel oder CSV …</button>
          <Show when={q()}><span class="still-text klein-text" classList={{ 'feld-fehler': ocrZuUnsicher(q()!.ocr) }}>{q()!.name}{q()!.erechnung ? ' · E-Rechnung' : ''} · {q()!.r.zeilen.length} Positionen{q()!.ocr ? ` · ${ocrText(q()!.ocr!)}` : ''}</span></Show>
        </div>
        <Show when={q()}>
          <div class="kette" role="group" aria-label="Was angelegt wird">
            <section class="kette-glied">
              <h4>Leistungsverzeichnis</h4>
              <Auswahlliste titel="Auftrag (LV)" wert={lv()} optionen={[{ wert: NEU, titel: 'Neues LV aus der Rechnung' }, ...lvs().map((l) => ({ wert: l.id, titel: lvName(l.id) }))]} onWert={(w) => { setLv(w ? String(w) : NEU); setAus(new Set<string>()); }} />
              <Show when={lvNeu()} fallback={<><Schalter titel={`Fehlende Positionen übernehmen (${fehlen()})`} wert={mitPositionen()} onWert={setMitPositionen} gesperrt={!fehlen()} />
                <p class="still-text klein-text">{mengen().treffer.length} Positionen passen über die OZ.{mengen().fremd.length ? ` Nicht im LV: ${mengen().fremd.slice(0, 12).join(', ')}${mengen().fremd.length > 12 ? ' …' : ''}` : ''}</p></>}>
                <FeldEingabe sofort feld={{ name: 'name', titel: 'Bezeichnung', art: 'text' }} wert={name()} onWert={(w) => setName(String(w ?? ''))} />
                <p class="still-text klein-text">Nr. {nr()} · Titel und Positionen aus der Rechnung</p>
              </Show>
            </section>
            <div class="kette-pfeil" aria-hidden="true">→</div>
            <section class="kette-glied" classList={{ aus: ohneAuftrag() && !mitAngebot() }}>
              <h4>Angebot und Auftrag</h4>
              <Show when={ohneAuftrag()} fallback={<p class="still-text klein-text">Auftrag an {verweisname('kontakt', String(auftrag()!.werte.bieter ?? ''))} – geprüft wird mit dessen Preisen.</p>}>
                <Schalter titel={mitAngebot() ? 'Preise der Rechnung als Angebot' : 'aus – ohne Angebot'} wert={mitAngebot()} onWert={setMitAngebot} />
                <Show when={mitAngebot()}><Schalter titel={'beauftragt (Auftrag mit diesen Preisen)'} wert={mitAuftrag()} onWert={setMitAuftrag} />
                  <p class="still-text klein-text">{angebotDa() ? 'Die Firma hat schon ein Angebot in diesem LV – die Preise werden ersetzt.' : 'Die Firma kommt als Bieter:in ins LV.'}</p></Show>
                <Show when={!mitAngebot() || !mitAuftrag()}><p class="still-text klein-text">Ohne Auftrag lässt sich die Rechnung erst prüfen, wenn das LV vergeben ist.</p></Show>
              </Show>
            </section>
            <div class="kette-pfeil" aria-hidden="true">→</div>
            <section class="kette-glied">
              <h4>Rechnung</h4>
              <Auswahlliste titel="Firma" platzhalter="Firma suchen …" wert={firma()} optionen={kontakte().map((k) => ({ wert: k.id, titel: [k.werte.name, k.werte.gewerk].filter(Boolean).join(' – ') }))}
                onWert={(w) => { setFirma(w ? String(w) : null); if (lvNeu() || !lv()) { const v = lvVorschlag(w ? String(w) : null); if (v) setLv(v); } }} />
              <Auswahlliste titel="Art" wert={art()} optionen={RECHNUNGSARTEN} onWert={(w) => setArt(String(w ?? 'abschlag'))} />
              <FeldEingabe feld={{ name: 'nummer', titel: 'Rechnungsnummer', art: 'text' }} wert={nummer()} onWert={(w) => setNummer(String(w ?? ''))} />
              <FeldEingabe feld={{ name: 'datum', titel: 'Rechnungsdatum', art: 'datum' }} wert={datum()} onWert={(w) => setDatum(String(w ?? ''))} />
              <FeldEingabe feld={{ ...modell('rechnung').felder.find((f) => f.name === 'betrag')!, titel: 'Leistungsstand netto laut Firma (kumuliert) in €' }} wert={betrag()} onWert={(w) => setBetrag(w == null || w === '' ? null : Number(w))} />
              <Show when={q()!.datei}><Schalter titel={'Original zur Rechnung legen (Projektordner)'} wert={original()} onWert={setOriginal} /></Show>
            </section>
          </div>
          <Show when={doppelt()}><p class="feld-fehler">Die Rechnung {nummer()} ist schon eingelesen.</p></Show>
          <table ref={spaltenZiehbar('rechnung.einlesen')} class="einlesen-tabelle re-summen"><tbody>
            <tr><td>Leistungsstand netto (Summe der Positionen)</td><td class="zahl">{euro(q()!.r.netto)}</td></tr>
            <For each={q()!.r.abzuege}>{(x) => <tr><td>{x.text}</td><td class="zahl">{euro(x.betrag)}</td></tr>}</For>
            <tr><td>Umsatzsteuer · brutto</td><td class="zahl">{euro(q()!.r.ust)} · {euro(q()!.r.brutto)}</td></tr>
          </tbody></table>
          <Show when={!lvNeu() && lv() && q()!.r.zeilen.some((z) => z.oz)}>
            <h3>Mengen ins Aufmaß („Menge laut Firma“)</h3>
            <MengenTabelle treffer={mengen().treffer} fremd={mengen().fremd} positionen={positionen() as Zeile[]} mengen={new Map()} aus={aus()} setAus={setAus} />
          </Show>
        </Show>
      </div>
    </Dialog>
  );
}

export function RechnungEinlesen() {
  return <Show when={offen()} keyed>{(o) => <Fenster projekt={o.projekt} lv={o.lv} onZu={() => setOffen(null)} />}</Show>;
}

/** Die Rechnung der Firma zu einer schon angelegten Rechnung (wie bisher Schritt 1 „PDF lesen“): Stellen der Zahlen für „Prüfen im
 *  Dokument“, leere Angaben (Nummer, Datum, gefordert) und die Mengen laut Firma aus der Datei – ein Schritt; danach das Original. */
export function belegDazu(r: Zeile): void {
  dateiWaehlen(`.xml,.x89,.p89,.X89,.P89,${DOKUMENTE}`, async (f) => {
    const x = await lesen(f);
    if (!x) { hinweis(`„${f.name}“ lässt sich nicht als Rechnung lesen.`, { art: 'fehler' }); return; }
    const lvId = String(r.werte.lv ?? ''), lv = sicht.lv?.[lvId];
    const w = r.werte, leer = (v: unknown) => v == null || v === '';
    const kopf = { ...(leer(w.nummer) && x.r.nummer ? { nummer: x.r.nummer } : {}), ...(leer(w.datum) && x.r.datum ? { datum: x.r.datum } : {}), ...(leer(w.betrag) && x.r.netto ? { betrag: x.r.netto } : {}),
      ...(x.auslese ? { auslese: JSON.stringify(x.auslese) } : {}) };
    const pos = nachOz(lebendeMit('lv_position', 'lv', lvId));
    const da = new Map(lebendeMit('rechnungsmenge', 'rechnung', r.id).map((m) => [String(m.werte.position), m]));
    const t = mengenZuordnen(x.r.zeilen.filter((z) => z.oz).map((z) => ({ oz: z.oz, menge: z.menge })), pos).treffer;
    const m = lv ? mengenBefehle(t, lv, r.id, da) : [];
    ausfuehrenMehrere([...(Object.keys(kopf).length ? [{ objekt: 'rechnung', art: 'aendern' as const, objektId: r.id, werte: kopf }] : []), ...m], `Rechnung der Firma gelesen: ${f.name}`);
    hinweis(`${f.name} gelesen${m.length ? ` – ${m.length} ${m.length === 1 ? 'Menge' : 'Mengen'} laut Firma` : ''}${x.auslese ? ', Zahlen im Dokument gefunden' : ''}.`);
    if (/\.(pdf|jpe?g|png|webp|tiff?)$/i.test(f.name)) dokumenteAblegen([f], { zu: { objekt: 'rechnung', id: r.id, titel: 'Rechnung', art: r.werte.art === 'schluss' ? 'schlussrechnung' : 'rechnung' }, direkt: true });
  });
}
