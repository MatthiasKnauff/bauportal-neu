// Akquise (wie bisher): an der Karte die angehängten Honorar-Überschläge und „In ein Projekt umwandeln …“ – Nummer (nächste freie, änderbar)
// und Name; das Projekt entsteht mit Bauherr:in und Baustelle, die Überschläge werden seine Honoraraufträge (Stand Angebot), die Akquise
// steht danach auf Zusage mit Verweis aufs Projekt. Alles in einem Schritt, ein Rückgängig.
import { For, Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Vorlage } from '../kern/befehl';
import { heuteIso } from '../kern/datum';
import { NUMMER, adresseTeilen, naechsteNummer } from '../module/akquise/beipackzettel';
import { auftragAus, rechne } from '../module/honorar/rechnen';
import type { Anpassung } from './baukasten/anpassung';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, ausfuehrenMehrere, lebende, sicht } from './unterbau/abgleich';
import { ordnerName } from '../kern/ablageordner';
import { AlleDateien } from './dateien';
import { Rahmen } from './baukasten/rahmen';
import { appOeffnen, springeZu } from './sprung';
import { nach } from './dateiaktionen';
import { schrittExtern } from './unterbau/abgleich';
import { PAPIERKORB } from '../kern/ablageordner';
import { darf, neueKennung, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const eur0 = (x: number) => `${Math.round(x).toLocaleString('de-DE')} €`;
const ueberschlaegeVon = (id: string) => lebende('honorar_ueberschlag').filter((u) => u.werte.akquise === id);

function Umwandeln(p: { z: Zeile; onZu: () => void }) {
  const [nummer, setNummer] = createSignal(naechsteNummer(lebende('projekt').map((x) => String(x.werte.nummer || x.werte.name || ''))) || 'A001');
  const [name, setName] = createSignal(String(p.z.werte.name ?? ''));
  const [fehler, setFehler] = createSignal('');
  const ok = () => {
    const nr = nummer().trim();
    if (!NUMMER.test(nr)) { setFehler('Bitte eine Projektnummer eintragen (z. B. A562 oder A450.23).'); return; }
    if (lebende('projekt').some((x) => String(x.werte.nummer ?? '').trim() === nr)) { setFehler(`Die Nummer ${nr} gibt es schon.`); return; }
    const pid = neueKennung(), w = p.z.werte, adr = adresseTeilen(String(w.adresse ?? ''));
    const b: Vorlage[] = [{ objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { nummer: nr, name: name().trim() || String(w.name ?? ''), bauherrschaft: (w.kontakt as string) || null, ...adr } }];
    for (const u of ueberschlaegeVon(p.z.id)) {
      const a = auftragAus({ ...u.werte, art: 'hoai', nk_art: 'pauschal' });
      b.push({ objekt: 'honorar_auftrag', art: 'anlegen', objektId: neueKennung(), werte: { projekt: pid, name: 'Architektenleistungen LPh 1–9', status: 'angebot', art: 'hoai', datum: heuteIso(),
        kosten: a.kosten, zone: String(a.zone), satz: a.satz, umbau: a.umbau, nk_art: 'pauschal', nk_p: a.nk_p, einheit: 15, lph: JSON.stringify(a.lph), kosten_info: `aus dem Überschlag „${String(u.werte.wofuer ?? '')}“`, anfrage_von: String(w.bauherr || '') } },
        { objekt: 'honorar_ueberschlag', art: 'loeschen', objektId: u.id });
    }
    b.push({ objekt: 'akquise', art: 'aendern', objektId: p.z.id, werte: { projekt: pid, stand: 'zusage' } });
    ausfuehrenMehrere(b, `Akquise „${String(w.name ?? '')}“ in ein Projekt umwandeln`);
    p.onZu();
    hinweis(`Projekt ${nr} angelegt${b.length > 2 ? ` – mit ${(b.length - 2) / 2} Honorarauftrag/-aufträgen (Stand Angebot)` : ''}. Der Projektordner entsteht nach der Projektvorlage – die Dateien der Akquise danach mit „Dateien ins Projekt verschieben …“.`);
  };
  return (
    <Dialog titel="In ein Projekt umwandeln" onAbbrechen={p.onZu} knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>Umwandeln</button></>}>
      <div class="raster">
        <FeldEingabe feld={{ name: 'nummer', titel: 'Projektnummer (nächste freie)', art: 'text', kartenBreite: 2 }} wert={nummer()} sofort onWert={(v) => { setNummer(String(v ?? '')); setFehler(''); }} fehler={fehler() || undefined} />
        <FeldEingabe feld={{ name: 'name', titel: 'Projektname', art: 'text', kartenBreite: 4 }} wert={name()} sofort onWert={(v) => setName(String(v ?? ''))} />
      </div>
      <p class="still-text klein-text">Bauherr:in und Baustelle kommen mit{ueberschlaegeVon(p.z.id).length ? `, die ${ueberschlaegeVon(p.z.id).length} Überschläge werden Honoraraufträge (Stand Angebot)` : ''}. Rückgängig wie überall.</p>
    </Dialog>
  );
}

// Ordner der Akquise (wie bisher fest, sobald die Dateien das erste Mal geöffnet werden): aus dem Namen, unter den Akquisen eindeutig
const ordnerVon = (z: Zeile) => String(z.werte.ordner || ordnerName(String(z.werte.name ?? '')) || 'Akquise');
const [offen, setOffen] = createSignal<Zeile | null>(null);
function dateienOeffnen(z: Zeile) {
  if (!z.werte.ordner && darf('akquise', 'schreiben')) {
    const basis = ordnerVon(z), belegt = new Set(lebende('akquise').filter((x) => x.id !== z.id).map((x) => String(x.werte.ordner ?? '').toLowerCase()));
    let o = basis; for (let n = 2; belegt.has(o.toLowerCase()); n++) o = `${basis} (${n})`;
    ausfuehren({ objekt: 'akquise', art: 'aendern', objektId: z.id, werte: { ordner: o } }, `Ordner der Akquise „${o}“`);
  }
  setOffen(z); appOeffnen('akquise', 'dateien');
}
/** Nach dem Umwandeln (wie bisher): die Dateien der Akquise in den Projektordner – „Verschieben nach“ mit dem Projekt vorgewählt */
async function insProjekt(z: Zeile) {
  try {
    const l = await ruf<{ eintraege: { name: string }[] }>(`/api/ablage/liste?projekt=akquise:${z.id}&pfad=`);
    const pfade = l.eintraege.map((e) => e.name).filter((n) => n !== PAPIERKORB);
    if (!pfade.length) { hinweis('Im Ordner der Akquise liegt nichts.'); return; }
    nach({ projekt: `akquise:${z.id}`, nachher: () => undefined }, pfade, 'verschieben', String(z.werte.projekt));
  } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
}
export const AkquiseDateien = () => (
  <Show when={offen()} keyed fallback={<Rahmen schluessel="akquise.dateien" inhalt={<div class="mitte"><p class="still-text">Die Dateien öffnest du in der Karte einer Akquise.</p></div>} />}>
    {(z) => <AlleDateien ort={{ pid: `akquise:${z.id}`, titel: `Akquise/${ordnerVon(sicht.akquise?.[z.id] ?? z)}`, schluessel: 'akquise.dateien' }} />}
  </Show>
);

/** Archivieren (wie bisher): Haken und Ordner auf dem Dateiserver in einem Schritt am Server, Rückgängig ruft es umgekehrt */
async function archivieren(z: Zeile, an: boolean) {
  const los = async (x: boolean) => { await ruf('/api/akquise/archiv', { id: z.id, an: x }); };
  try {
    await los(an); hinweis(an ? `„${String(z.werte.name)}“ archiviert.` : `„${String(z.werte.name)}“ wieder unter Akquisen.`);
    schrittExtern(an ? 'Akquise archiviert' : 'Akquise aus dem Archiv', { zurueck: () => los(!an), wieder: () => los(an) });
  } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
}

function AkquiseKarte(p: { z: Zeile }) {
  const [um, setUm] = createSignal(false);
  const u = () => ueberschlaegeVon(p.z.id);
  return (
    <div class="ak-zusatz">
      <h4>Honorar-Überschläge</h4>
      <Show when={u().length} fallback={<p class="still-text klein-text">Keine – in Honorar → „Honorar überschlagen“ lässt sich ein Überschlag an diese Akquise hängen.</p>}>
        {/* wie bisher: Doppelklick (oder der Name) öffnet den Überschlag im Honorar-Rechner */}
        <ul><For each={u()}>{(x) => <li onDblClick={() => springeZu('honorar_ueberschlag', x.id, { modul: 'honorar', ansicht: 'ueberschlag' })} title="Doppelklick: im Honorar-Rechner öffnen">
          <button type="button" class="verweis-knopf" onClick={() => springeZu('honorar_ueberschlag', x.id, { modul: 'honorar', ansicht: 'ueberschlag' })}>{String(x.werte.wofuer ?? 'Überschlag')}</button> · {eur0(rechne(auftragAus({ ...x.werte, art: 'hoai', nk_art: 'pauschal' })).netto)} netto</li>}</For></ul>
      </Show>
      <h4>Dateien</h4>
      <p><button type="button" class="knopf klein" onClick={() => dateienOeffnen(p.z)}>Dateien öffnen …</button>
        <span class="still-text klein-text"> auf dem Dateiserver unter „Akquise/{ordnerVon(p.z)}“</span></p>
      <Show when={p.z.werte.projekt && p.z.werte.ordner && darf('dokument', 'schreiben')}>
        <p><button type="button" class="knopf klein" onClick={() => void insProjekt(p.z)}>Dateien ins Projekt verschieben …</button></p>
      </Show>
      <Show when={!p.z.werte.projekt && darf('projekt', 'schreiben') && darf('akquise', 'schreiben')}>
        <p><button type="button" class="knopf" onClick={() => setUm(true)}>In ein Projekt umwandeln …</button></p>
      </Show>
      <Show when={darf('akquise', 'schreiben')}>
        <p><button type="button" class="knopf klein" onClick={() => void archivieren(p.z, p.z.werte.archiviert !== true)}>{p.z.werte.archiviert === true ? 'Aus dem Archiv holen' : 'Archivieren'}</button>
          <span class="still-text klein-text"> {p.z.werte.archiviert === true ? 'zurück unter „Akquisen“ – der Ordner wieder nach „Akquise/“' : 'z. B. nach einer Absage – der Ordner wandert nach „Akquise/_Archiv“'}</span></p>
      </Show>
      <Show when={um()}><Umwandeln z={p.z} onZu={() => setUm(false)} /></Show>
    </div>
  );
}

export const AKQUISE_KARTE: Record<string, Anpassung> = { akquise: { kartenZusatz: (z) => <AkquiseKarte z={z} /> } };
export const AKQUISE_MITTE: Record<string, Anpassung> = {
  'akquise.akquisen': { neuVorgabe: () => ({ stand: 'anfrage', archiviert: false }) },
  'akquise.archiv': { ohneNeu: true },
};
