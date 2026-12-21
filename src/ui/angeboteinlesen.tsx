// Angebot einlesen – wie beim LV aus Excel, PDF, Scan, Foto oder Word. Als Kette mit Schiebern (Entscheidung 01.12.2026):
// LV → Angebot. Das LV ist das gewählte, ein anderes des Projekts oder ein neues aus dem Angebot; fehlende Positionen kommen
// auf Wunsch aus dem Angebot dazu. Ohne „Angebot“ wird es nur eine LV-Vorlage (die Preise der Firma dann als Schätzpreis).
// Gerechnet in module/ava/angebotimport, ausgeführt als ein Schritt (ein Rückgängig). Drittes Glied „Auftrag“ (Entscheidung 16.12.2026):
// ein Angebot ohne Ausschreibung gleich vergeben – vorher die Preise je Position prüfen und wo nötig ändern.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import { heuteIso } from '../kern/datum';
import { naechsteLaufnummer, pruefeFeld, type Feld, type Wert } from '../kern/modell';
import { angebotEinlesen as kette, preisZeilen, vorschau } from '../module/ava/angebotimport';
import { alsTabelle, type Vorschlag } from '../module/ava/lvlesen';
import { angebotPruefen, type Befund } from '../module/ava/angebotpruefen';
import { dateiWaehlen, tabelleWaehlen } from './baukasten/dateiwahl';
import { kiAn, kiFragenJson, kiGewerk } from './baukasten/ki';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe, Schalter } from './baukasten/feld';
import { DOKUMENTE, ocrText, vorschlagAus, type Gelesen } from './dateilesen';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht, verweisname } from './unterbau/abgleich';
import { modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { lvName } from './avadaten';
import { nachNummer } from '../kern/werttext';

/** datei: gleich diese lesen (z. B. aus „Ablegen“ – „Neues LV aus diesem Angebot“) */
interface Auftrag { projekt: string; lv: string | null; bieter: string | null; onFertig?: (lv: string) => void; datei?: File }
const [offen, setOffen] = createSignal<Auftrag | null>(null);
/** Öffnet das Einlesen – lv: das gewählte LV (sonst ein neues), bieter: die Firma, deren Spalte gerade gewählt ist. */
export const angebotEinlesenOeffnen = (a: Auftrag) => setOffen(a);

export function AngebotEinlesenFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(a) => <Fenster a={a} onZu={() => setOffen(null)} />}</Show>;
}

const NEU = 'neu';
const EP: Feld = { name: 'ep', titel: 'EP', art: 'zahl', geld: true };

function Fenster(p: { a: Auftrag; onZu: () => void }): JSX.Element {
  const lvs = () => [...lebendeMit('lv', 'projekt', p.a.projekt)].sort(nachNummer);
  const [lv, setLv] = createSignal<string>(p.a.lv && sicht.lv?.[p.a.lv] ? p.a.lv : NEU);
  const [bieter, setBieter] = createSignal<string | null>(p.a.bieter);
  const [mitPositionen, setMitPositionen] = createSignal(true), [mitAngebot, setMitAngebot] = createSignal(true);
  const [name, setName] = createSignal(''), [gewerk, setGewerk] = createSignal<Wert>(null);
  const [tabelle, setTabelle] = createSignal<string[][] | null>(null), [datei, setDatei] = createSignal(''), [liest, setLiest] = createSignal(false);
  const [befunde, setBefunde] = createSignal<Befund[]>([]);   // was beim Lesen einer Datei auffällt (Rechenfehler, Summe, Bedingungen)
  // KI-Schicht (20.12.2026, wie beim LV aus einer Datei): der Text des Dokuments geht über den KI-Ausgang, der Vorschlag ersetzt die Tabelle – übernommen wird erst mit „Einlesen“
  const [gelesen, setGelesen] = createSignal<Gelesen | null>(null), [ki, setKi] = createSignal(false);
  const mitKi = async () => {
    const g = gelesen(); if (!g || !kiAn(p.a.projekt)) return;
    setKi(true);
    try {
      const j = await kiFragenJson<{ items?: { typ?: string; oz?: string; kurz?: string; lang?: string; menge?: number | null; einheit?: string; ep?: number | null }[] }>('lv_lesen', g.zeilen.map((z) => z.text).join('\n').slice(0, 20000), { projekt: p.a.projekt });
      if (!j) return;
      const v: Vorschlag[] = (j.items ?? []).filter((x) => String(x.kurz ?? '').trim()).map((x) => ({ art: x.typ === 'titel' ? 'titel' : 'normal', oz: String(x.oz ?? '').replace(/\.$/, ''), kurztext: String(x.kurz).trim().slice(0, 250),
        langtext: String(x.lang ?? ''), menge: typeof x.menge === 'number' ? x.menge : null, einheit: String(x.einheit ?? ''), ep: typeof x.ep === 'number' ? x.ep : null, gp: null, zeilen: [] }));
      if (!v.length) { hinweis('Die KI hat keine Positionen gefunden.', { art: 'fehler' }); return; }
      setBefunde(angebotPruefen(v, g.zeilen.map((z) => z.text), g)); lesen(alsTabelle(v, { mengen: true, preise: true }), datei());
      hinweis(`Die KI hat ${v.filter((x) => x.art === 'normal').length} Positionen erkannt – bitte prüfen.`);
    } finally { setKi(false); }
  };
  const positionen = () => (lv() === NEU ? [] : lebende('lv_position').filter((q) => q.werte.lv === lv() && !q.werte.nachtrag));
  const v = createMemo(() => { const t = tabelle(); if (!t) return null; try { return vorschau(t, positionen()); } catch (e) { return { fehler: (e as Error).message }; } });
  const firmen = () => lebende('kontakt').filter((k) => k.werte.art !== 'person').map((k) => ({ wert: k.id, titel: [k.werte.name, k.werte.gewerk].filter(Boolean).join(' – ') })).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  const vorhanden = () => (lv() === NEU || !bieter() ? null : lebende('angebot').find((x) => x.werte.lv === lv() && x.werte.bieter === bieter()) ?? null);
  const nr = () => naechsteLaufnummer(lvs().map((l) => l.werte.nummer));
  const [vergeben, setVergeben] = createSignal(false), [ep, setEp] = createSignal<Record<string, number | null>>({});
  const zeilen = createMemo(() => (tabelle() && vergeben() ? preisZeilen(tabelle()!) : []));
  const epVon = (z: { oz: string; ep: number | null }) => (z.oz in ep() ? ep()[z.oz]! : z.ep);
  const auftragssumme = () => Math.round(zeilen().reduce((s, z) => s + (epVon(z) ?? 0) * (z.menge ?? 0), 0) * 100) / 100;

  const lesen = (t: string[][], d: string) => { setTabelle(t); setDatei(d); if (!name()) setName(d.replace(/\.[^.]+$/, '')); };
  const excel = () => tabelleWaehlen((d, z) => { setBefunde([]); lesen(z, d); });
  const ausDokument = async (f: File) => { setLiest(true); try { const g = await vorschlagAus(f); if (g) { setGelesen(g); setBefunde(angebotPruefen(g.vorschlag, g.zeilen.map((z) => z.text), g)); lesen(alsTabelle(g.vorschlag, { mengen: true, preise: true }), f.name);
    // KI-Schicht: das Gewerk aus den Positionstexten vorbelegen (nur, wenn noch keins gewählt ist – der Mensch sieht und ändert es im Feld)
    if (!gewerk()) { const gw = await kiGewerk(g.vorschlag.filter((x) => x.art === 'normal').map((x) => x.kurztext), p.a.projekt); if (gw && !gewerk()) { setGewerk(gw); hinweis('Gewerk von der KI vorbelegt – bitte prüfen.'); } } } } finally { setLiest(false); } };
  const dokument = () => dateiWaehlen(DOKUMENTE, ausDokument);
  if (p.a.datei) void ausDokument(p.a.datei);

  const fehlt = (): string => {
    if (!tabelle()) return 'Bitte erst die Datei wählen.';
    const x = v(); if (x && 'fehler' in x) return x.fehler;
    if (lv() === NEU && !name().trim()) return 'Bitte das neue LV benennen.';
    if (mitAngebot() && !bieter()) return 'Bitte die Firma wählen.';
    if (!mitAngebot() && lv() !== NEU && !mitPositionen()) return 'Nichts zu übernehmen – Positionen oder Angebot einschalten.';
    return '';
  };
  const uebernehmen = () => {
    if (fehlt()) { hinweis(fehlt(), { art: 'fehler' }); return; }
    const lvId = lv() === NEU ? neueKennung() : lv();
    const vh = vorhanden();
    const e = kette(tabelle()!, {
      projekt: p.a.projekt, lv: { id: lvId, ...(lv() === NEU ? { neu: { name: name().trim(), nummer: nr(), gewerk: gewerk() ? String(gewerk()) : null } } : {}) },
      positionen: mitPositionen(), angebot: mitAngebot() ? { bieter: bieter()!, vorhanden: vh?.id ?? null, eingang: heuteIso() } : null,
      ...(mitAngebot() && vergeben() ? { vergeben: { datum: heuteIso(), ep: ep() } } : {}),
    }, positionen(), vh ? lebendeMit('angebot_preis', 'angebot', vh.id).map((x) => ({ id: x.id, position: String(x.werte.position) })) : [], neueKennung);
    ausfuehrenMehrere(e.befehle, mitAngebot() ? `Angebot ${vergeben() ? 'eingelesen und vergeben' : 'eingelesen'}: ${verweisname('kontakt', bieter()!)}` : `LV-Vorlage aus ${datei()}`);
    p.onZu(); p.a.onFertig?.(lvId);
    hinweis([lv() === NEU ? `LV „${name().trim()}“ angelegt` : '', e.neuePositionen || e.titel ? `${e.titel} Titel und ${e.neuePositionen} Positionen ins LV` : '',
      mitAngebot() ? `${e.preise} Preise von ${verweisname('kontakt', bieter()!)}${vergeben() ? ', vergeben' : ''}` : ''].filter(Boolean).join(', ') + ' – rückgängig mit Strg+Z.');
  };
  const eur = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  return (
    <Dialog titel="Angebot einlesen" breit onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!!fehlt()} title={fehlt() || undefined} onClick={uebernehmen}>{mitAngebot() && vergeben() ? 'Übernehmen und vergeben' : 'Übernehmen'}</button></>}>
      <div class="formular">
        <div class="reihe">
          <button type="button" class="knopf" onClick={dokument} disabled={liest()}>{liest() ? 'Wird gelesen …' : 'PDF, Scan, Foto oder Word …'}</button>
          <button type="button" class="knopf" onClick={excel}>Excel oder CSV …</button>
          <Show when={datei()}><span class="still-text klein-text">{datei()}{gelesen()?.ocr ? ` · ${ocrText(gelesen()!)}` : ''}</span></Show>
          <Show when={gelesen() && kiAn(p.a.projekt)}><button type="button" class="knopf klein" disabled={ki()} title="Die KI liest das Dokument noch einmal und schlägt Positionen mit Mengen und Preisen vor – übernommen wird erst mit „Einlesen“" onClick={() => void mitKi()}>{ki() ? 'Die KI liest …' : '✨ KI liest das Dokument'}</button></Show>
        </div>
        <Show when={v()}>{(x) => <Show when={!('fehler' in x())} fallback={<p class="fehler">{(x() as { fehler: string }).fehler}</p>}>
          {(() => { const y = x() as ReturnType<typeof vorschau>; return <p class="still-text">Erkannt: {lebendeZahl(y)}{y.summe ? ` · Summe ${eur(y.summe)} netto` : ''}</p>; })()}
        </Show>}</Show>
        <Show when={befunde().length}>
          <div class="kos-hinweis" role="note"><b>Beim Lesen aufgefallen</b> <span class="still-text">– bitte vor dem Übernehmen ansehen</span>
            <div class="kos-befunde-rahmen"><ul class="kos-befunde"><For each={befunde()}>{(b) => <li>{b.oz ? <b>Pos. {b.oz}: </b> : null}{b.text}</li>}</For></ul></div></div>
        </Show>
        <div class="kette" role="group" aria-label="Was angelegt wird">
          <section class="kette-glied" classList={{ aus: lv() !== NEU && !mitPositionen() }}>
            <h4>Leistungsverzeichnis</h4>
            <Auswahlliste titel="LV" wert={lv()} optionen={[{ wert: NEU, titel: 'Neues LV aus dem Angebot' }, ...lvs().map((l) => ({ wert: l.id, titel: lvName(l.id) }))]} onWert={(w) => setLv(w ? String(w) : NEU)} />
            <Show when={lv() === NEU} fallback={
              <Show when={v() && !('fehler' in v()!)}>{(() => { const y = v() as ReturnType<typeof vorschau>; return <>
                <Schalter titel={`Fehlende Positionen übernehmen (${y.fehlen}${y.titelFehlen ? ` + ${y.titelFehlen} Titel` : ''})`} wert={mitPositionen()} onWert={setMitPositionen} gesperrt={!y.fehlen && !y.titelFehlen} />
                <p class="still-text klein-text">{y.passend} Positionen passen über die OZ.{y.fehlendOz.length ? ` Nicht im LV: ${y.fehlendOz.slice(0, 12).join(', ')}${y.fehlendOz.length > 12 ? ' …' : ''}` : ''}</p></>; })()}</Show>}>
              <FeldEingabe sofort feld={{ name: 'name', titel: 'Bezeichnung', art: 'text' }} platzhalter="z. B. Sanitär, WDVS" wert={name()} onWert={(w) => setName(String(w ?? ''))} />
              <FeldEingabe feld={modell('lv').felder.find((f) => f.name === 'gewerk')!} wert={gewerk()} onWert={setGewerk} />
              <p class="still-text klein-text">Nr. {nr()} · Titel und Positionen aus dem Angebot</p>
            </Show>
          </section>
          <div class="kette-pfeil" aria-hidden="true">→</div>
          <section class="kette-glied" classList={{ aus: !mitAngebot() }}>
            <h4>Angebot</h4>
            <Schalter titel={mitAngebot() ? 'als Angebot mit Preisen' : 'aus – nur LV-Vorlage'} wert={mitAngebot()} onWert={setMitAngebot} />
            <Show when={mitAngebot()}>
              <Auswahlliste titel="Firma" platzhalter="Firma suchen …" wert={bieter()} optionen={firmen()} onWert={(w) => setBieter(w ? String(w) : null)} />
              <p class="still-text klein-text">{vorhanden() ? 'Hat schon ein Angebot in diesem LV – die Preise werden ersetzt.' : 'Kommt als Bieter:in ins LV, eingegangen heute.'}</p>
            </Show>
          </section>
          <div class="kette-pfeil" aria-hidden="true">→</div>
          <section class="kette-glied" classList={{ aus: !mitAngebot() || !vergeben() }}>
            <h4>Auftrag</h4>
            <Schalter titel={vergeben() ? 'gleich vergeben' : 'aus – erst Angebot'} wert={mitAngebot() && vergeben()} onWert={setVergeben} gesperrt={!mitAngebot()} />
            <p class="still-text klein-text">{vergeben() ? 'Ohne Ausschreibung an die Firma, Auftrag von heute – die Preise unten vorher prüfen.' : 'Das Angebot kommt in den Preisspiegel.'}</p>
          </section>
        </div>
        <Show when={mitAngebot() && vergeben() && zeilen().length}>
          <table class="tabelle schmal ae-preise" aria-label="Preise prüfen"><thead><tr><th>OZ</th><th>Kurztext</th><th class="zahl">Menge</th><th>EH</th><th class="zahl">EP €</th><th class="zahl">GP €</th></tr></thead>
            <tbody><For each={zeilen()}>{(z) => <tr classList={{ geaendert: z.oz in ep() }}><td>{z.oz}</td><td>{z.kurztext}</td><td class="zahl">{z.menge == null ? '' : z.menge.toLocaleString('de-DE')}</td><td>{z.einheit}</td>
              <td class="zahl"><FeldEingabe ohneBeschriftung feld={{ ...EP, titel: `EP ${z.oz}` }} wert={epVon(z)} onWert={(w) => { try { const x = pruefeFeld(EP, w); setEp({ ...ep(), [z.oz]: typeof x === 'number' ? x : null }); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } }} /></td>
              <td class="zahl">{eur((epVon(z) ?? 0) * (z.menge ?? 0))}</td></tr>}</For></tbody>
            <tfoot><tr><td colspan="5">Auftragssumme netto</td><td class="zahl"><b>{eur(auftragssumme())}</b></td></tr></tfoot></table>
        </Show>
      </div>
    </Dialog>
  );
}

const lebendeZahl = (y: ReturnType<typeof vorschau>) => `${y.fehlen + y.passend} Positionen${y.titelFehlen ? `, ${y.titelFehlen} Titel` : ''}`;
