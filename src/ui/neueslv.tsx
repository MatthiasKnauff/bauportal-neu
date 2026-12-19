// Neues LV (wie im bisherigen Bauportal: „Womit anfangen?“): leer, aus einer GAEB-Datei, als Kopie eines LV (auch aus anderen
// Projekten, ohne Preise), aus dem Gebäudemodell oder aus der Kostenermittlung (mit Schätzpreisen). Bezeichnung, Gewerk und Nummer gleich dabei.
import { projektTitel, nachNummer } from '../kern/werttext';
import { For, Show, createSignal } from 'solid-js';
import { kostenWahl } from './baukosten';
import { lvAbgleichen } from './lvquelle';
import { ModellAufteilen, aufteilenAnlegen } from './modellaufteilen';
import type { Vorlage, Zeile } from '../kern/befehl';
import { gliederungText } from '../module/ava/modellplan';
import { naechsteLaufnummer, ohneNullen, type Wert } from '../kern/modell';
import { Auswahlliste } from './baukasten/auswahlliste';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { neuesLvAusDatei } from './lvimport';
import { ausfuehrenMehrere, lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

type Weg = 'leer' | 'datei' | 'kopie' | 'modell' | 'aufteilen' | 'kosten';
const WEGE: { wert: Weg; titel: string; text: string }[] = [
  { wert: 'leer', titel: 'Leer anfangen', text: 'Positionen selbst schreiben oder aus einem anderen LV kopieren' },
  { wert: 'datei', titel: 'Aus einer Datei', text: 'GAEB (X83, X86, X81, auch GAEB 2000 P83 …), ORCA-Projekt (.ava, mehrere LVs auf einmal), Excel/CSV oder PDF, Scan, Foto, Word – die Art erkennt das LV an der Endung' },
  { wert: 'kopie', titel: 'Kopie eines LV', text: 'auch aus anderen Projekten – ohne Preise' },
  { wert: 'modell', titel: 'Aus dem Gebäudemodell', text: 'Schichten der Aufbauten wählen – Mengen aus den Bauteilen' },
  { wert: 'aufteilen', titel: 'Gebäudemodell auf mehrere LVs', text: 'ein LV pro Leistungsbereich – vorhandene LVs werden ergänzt' },
  { wert: 'kosten', titel: 'Aus der Kostenermittlung', text: 'Bauteile mit Mengen und Preisen als Schätzung' },
];
const lvTitel = (l: Zeile) => [l.werte.nummer, l.werte.name].filter(Boolean).join(' · ');
/** Nummern der LV im Projekt – die nächste freie (zweistellig, wie bisher) und ob eine schon vergeben ist („1“ = „01“). */
const nummernIm = (projekt: string) => lebendeMit('lv', 'projekt', projekt).map((l) => l.werte.nummer);

export function NeuesLv(p: { projekt: string; onZu: () => void; onFertig: (lv: string, weg: Weg) => void }) {
  const m = modell('lv'), feld = (n: string) => m.felder.find((f) => f.name === n)!;
  const [name, setName] = createSignal(''), [gewerk, setGewerk] = createSignal<Wert>(null), [nr, setNr] = createSignal(naechsteLaufnummer(nummernIm(p.projekt)));
  const [weg, setWeg] = createSignal<Weg>('leer');
  const projekte = () => lebende('projekt').filter((x) => lebende('lv').some((l) => l.werte.projekt === x.id)).sort(nachNummer);
  const [quellProjekt, setQuellProjekt] = createSignal(projekte().some((x) => x.id === p.projekt) ? p.projekt : projekte()[0]?.id ?? '');
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === quellProjekt()).sort(nachNummer);
  const [quelle, setQuelle] = createSignal(lvs()[0]?.id ?? '');
  const [mengen, setMengen] = createSignal(true);
  // Nachträge des kopierten LV (Wunsch 15.12.2026): auf Nachfrage mit – im neuen LV als Ergänzung (dort gibt es noch keinen Auftrag)
  const [mitNachtraegen, setMitNachtraegen] = createSignal(true);   // vorgewählt wie beim ORCA-Import (16.12.2026: der Standard soll gleich sein)
  const nachtraegeDer = (lv: string) => lebende('lv_position').filter((z) => z.werte.lv === lv && z.werte.nachtrag).length;
  const kw = kostenWahl(p.projekt), kv = kw.versionen, kq = kw.quelle;
  const ausKosten = () => {
    if (!kw.bereit()) return;
    const vorlage = kw.version();
    const bez = name().trim() || String(sicht.gewerk?.[String(gewerk() ?? '')]?.werte.name ?? '') || `Aus ${String(vorlage?.werte.name ?? 'Kostenermittlung')}`;
    const id = neueKennung(), werte = { projekt: p.projekt, nummer: nr().trim(), name: bez, gewerk: gewerk() ?? null, status: 'bearbeitung', kosten_gliederung: gliederungText(kw.gliederung()) };
    if (lvAbgleichen({ id, werte } as unknown as Zeile, kq, kq.alle(), [{ objekt: 'lv', art: 'anlegen', objektId: id, werte }])) { p.onZu(); p.onFertig(id, 'kosten'); }
  };
  const auf = aufteilenAnlegen(p.projekt);
  const ok = () => {
    const n = ohneNullen(nr());
    if (weg() !== 'aufteilen' && n && nummernIm(p.projekt).some((x) => ohneNullen(x) === n)) { hinweis(`Die Nr. ${nr().trim()} hat schon ein LV im Projekt – frei ist ${naechsteLaufnummer(nummernIm(p.projekt))}.`, { art: 'fehler' }); return; }
    if (weg() === 'kosten') { ausKosten(); return; }
    if (weg() === 'aufteilen') { const ids = auf.ausfuehren(); if (ids.length) { p.onZu(); p.onFertig(ids[0]!, 'aufteilen'); } return; }
    // aus einer Datei: erst lesen, dann das LV anlegen (ohne Bezeichnung heißt es wie die Datei); GAEB legt sein LV selbst an
    if (weg() === 'datei') { p.onZu(); neuesLvAusDatei(p.projekt, (datei) => { const id = anlegen(datei); if (id) p.onFertig(id, 'datei'); return id ? sicht.lv?.[id] : undefined; }); return; }
    const id = anlegen(); if (id) { const w = weg(); p.onZu(); p.onFertig(id, w); }
  };
  /** Das LV anlegen (bei „Kopie“ mit den Zeilen) – die Kennung, oder undefined mit Hinweis. */
  const anlegen = (ersatzName = ''): string | undefined => {
    const vorlage = weg() === 'kopie' ? sicht.lv?.[quelle()] : undefined;
    if (weg() === 'kopie' && !vorlage) { hinweis('Bitte das LV wählen, das kopiert wird.', { art: 'fehler' }); return undefined; }
    const bez = name().trim() || String(vorlage?.werte.name ?? '') || String(sicht.gewerk?.[String(gewerk() ?? '')]?.werte.name ?? '') || ersatzName;
    if (!bez) { hinweis('Bitte eine Bezeichnung oder ein Gewerk eingeben.', { art: 'fehler' }); return undefined; }
    const id = neueKennung();
    const befehle: Vorlage[] = [{ objekt: 'lv', art: 'anlegen', objektId: id, werte: {
      projekt: p.projekt, nummer: nr().trim(), name: bez, gewerk: gewerk() ?? vorlage?.werte.gewerk ?? null, status: 'bearbeitung',
      ...(vorlage ? { vorbemerkungen: vorlage.werte.vorbemerkungen ?? null, oz_maske: vorlage.werte.oz_maske ?? null, kostengruppe: vorlage.werte.kostengruppe ?? null } : {}) } }];
    if (vorlage) for (const x of lebende('lv_position').filter((z) => z.werte.lv === vorlage.id && (!z.werte.nachtrag || mitNachtraegen())))
      befehle.push({ objekt: 'lv_position', art: 'anlegen', objektId: neueKennung(), werte: { projekt: p.projekt, lv: id, oz: x.werte.oz ?? '', art: x.werte.art ?? 'normal', kurztext: x.werte.kurztext ?? '', langtext: x.werte.langtext ?? null, einheit: x.werte.einheit ?? null, menge: mengen() ? x.werte.menge ?? null : null, ...(x.werte.nachtrag ? { ergaenzung: true } : {}) } });
    ausfuehrenMehrere(befehle, vorlage ? `LV als Kopie von ${lvTitel(vorlage)}` : 'Neues LV');
    if (vorlage) hinweis(`${befehle.length - 1} Zeilen aus ${lvTitel(vorlage)} kopiert${mengen() ? '' : ' (ohne Mengen)'} – ohne Preise.`);
    return id;
  };
  return (
    <Dialog titel="Neues Leistungsverzeichnis" breit onAbbrechen={p.onZu}
      knoepfe={<><button class="knopf" onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" onClick={ok}>{weg() === 'datei' ? 'Datei wählen …' : weg() === 'aufteilen' ? 'Aufteilen' : 'Anlegen'}</button></>}>
      <div class="formular">
        <Show when={weg() !== 'aufteilen'}><div class="reihe neues-lv-kopf">
          <FeldEingabe sofort feld={{ name: 'name', titel: 'Bezeichnung', art: 'text' }} platzhalter="z. B. Rohbauarbeiten, Trockenbau, Fliesen" wert={name()} onWert={(w) => setName(String(w ?? ''))} />
          <FeldEingabe feld={feld('gewerk')} wert={gewerk()} onWert={setGewerk} />
          <FeldEingabe sofort feld={{ name: 'nr', titel: 'Nr.', art: 'text' }} wert={nr()} onWert={(w) => setNr(String(w ?? ''))} />
        </div></Show>
        <div class="neues-lv-wege" role="radiogroup" aria-label="Womit anfangen?">
          <span class="still-text">Womit anfangen?</span>
          <For each={WEGE}>{(w) => (
            <label class="neues-lv-weg" classList={{ an: weg() === w.wert }}><input type="radio" name="neues-lv" checked={weg() === w.wert} disabled={w.wert === 'kosten' && !kv.length} onChange={() => setWeg(w.wert)} />
              <b>{w.titel}</b><small>{w.wert === 'kosten' && !kv.length ? 'Für das Projekt gibt es noch keine Kostenermittlung' : w.text}</small></label>)}</For>
        </div>
        <Show when={weg() === 'kosten' && kv.length}><kw.Wahl /></Show>
        <Show when={weg() === 'aufteilen'}><ModellAufteilen a={auf} projekt={p.projekt} /></Show>
        <Show when={weg() === 'kopie'}>
          <div class="reihe neues-lv-kopie">
            <Auswahlliste titel="Projekt" suchen platzhalter="Projekt suchen …" wert={quellProjekt()} optionen={projekte().map((x) => ({ wert: x.id, titel: projektTitel(x.werte, ' · ') }))} onWert={(w) => { setQuellProjekt(w); setQuelle(lvs()[0]?.id ?? ''); }} />
            <span class="neues-lv-rechts" />
            <Auswahlliste titel="LV" wert={quelle()} optionen={lvs().map((l) => ({ wert: l.id, titel: lvTitel(l) }))} onWert={setQuelle} />
            <label class="druck-haken"><input type="checkbox" checked={mengen()} onChange={(e) => setMengen(e.currentTarget.checked)} /> Mengen übernehmen</label>
            <Show when={quelle() && nachtraegeDer(quelle())}>{(n) => <label class="druck-haken" title="Die Nachtragspositionen kommen als Ergänzung ins neue LV">
              <input type="checkbox" checked={mitNachtraegen()} onChange={(e) => setMitNachtraegen(e.currentTarget.checked)} /> Nachträge mitnehmen ({n()} Zeile{n() === 1 ? '' : 'n'}, als Ergänzung)</label>}</Show>
          </div>
        </Show>
      </div>
    </Dialog>
  );
}
