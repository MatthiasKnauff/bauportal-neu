// Baustein „Versionen“: die benannten Versionen eines Bereichs (z. B. Bauzeitenplan) – für jedes Modul gleich.
// Wie im bisherigen Bauportal oben in der Gliederung links: „Version: Startversion ★ ▾“ – aufklappen zum Wechseln und Verwalten.
// Zwischen Versionen wechselt man wie zwischen Dateien; genau eine ist die gültige (★).
// Die Dialoge hängen nicht an der Auswahl: „Neue Version“ geht auch, wenn die Gliederung ausgeblendet ist (leere Seite).
// Neue Version auf den Wegen, die das Modul erlaubt: aus der aktuellen, leer, aus einem anderen Projekt.
import { For, Show, createSignal, onCleanup, type JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import type { Versionsweg } from '../../kern/modul';
import { Auswahlliste, type Option } from './auswahlliste';
import { Dialog } from './dialog';
import { zeigeMenue } from './kontextmenue';
import { Verlauf } from './verlauf';
import { FeldEingabe } from './feld';

const WEGE: Record<Versionsweg, string> = { kopie: 'Aus der aktuellen Version', leer: 'Leer', projekt: 'Aus einem anderen Projekt' };

export interface VersionenEinstellung {
  titel: string;
  kennung?: string;                                            // wem die Versionen gehören (App) – für „Neue Version“ von außen
  versionen: Zeile[]; aktiv: string | null; onWahl: (id: string) => void;
  wege: Versionsweg[]; darfAendern: boolean;
  vorlagen: () => Option[];                                    // Versionen anderer Projekte
  onNeu: (weg: Versionsweg, name: string, vorlage?: string) => void;
  onGueltig: (id: string) => void; onUmbenennen: (id: string, name: string) => void; onLoeschen: (id: string) => void;
  verlauf?: { objekt: string; feld: string }[];               // was zur Version gehört: „Ältere Stände …“ holt sie auf einen früheren Stand
}

/** „Neu“ in der Menüleiste (z. B. Bauantrag: Neu → Antrag, wie bisher): öffnet „Neue Version“ der offenen Ansicht. */
// Mit Kennung (Steuern per Satz: erst die Seite öffnen, dann „Neue Version“): ist die App noch nicht offen, merkt sich der Baustein den
// Wunsch und öffnet das Fenster, sobald ihre Versionen stehen (21.12.2026 – statt einer festen Wartezeit von außen)
let neuDerAnsicht: { kennung?: string; oeffnen: () => void } | undefined;
let gewuenscht: string | undefined;
export const neueVersionOeffnen = (kennung?: string) => {
  if (neuDerAnsicht && (!kennung || neuDerAnsicht.kennung === kennung)) { gewuenscht = undefined; neuDerAnsicht.oeffnen(); } else gewuenscht = kennung;
};

/** Liefert die Auswahl (für links oben) und die Dialoge (einmal einhängen) – beide teilen denselben Zustand. */
export function versionenBauen(p: VersionenEinstellung): { Wahl: () => JSX.Element; Dialoge: () => JSX.Element; oeffneNeu: () => void } {
  const [neu, setNeu] = createSignal(false);
  const [umbenennen, setUmbenennen] = createSignal<Zeile | null>(null);
  const [name, setName] = createSignal('');
  const [weg, setWeg] = createSignal<Versionsweg>('leer');
  const [vorlage, setVorlage] = createSignal<string | null>(null);
  const [fehler, setFehler] = createSignal('');
  const [weg_, setWeg_] = createSignal<Zeile | null>(null);   // Rückfrage vor dem Löschen
  const [staende, setStaende] = createSignal<Zeile | null>(null);   // ältere Stände einer Version
  // Die gültige lässt sich nur löschen, wenn sie die letzte ist (dann hat das Projekt den Bereich nicht mehr)
  const loeschbar = (v: Zeile) => v.werte.gueltig !== true || p.versionen.length === 1;
  // „Aus der aktuellen“ geht nur, wenn es eine gibt; „aus anderem Projekt“ nur, wenn es Vorlagen gibt.
  const moeglich = () => p.wege.filter((w) => (w === 'kopie' ? !!p.aktiv : w === 'projekt' ? p.vorlagen().length > 0 : true));
  const oeffneNeu = () => { setName(''); setFehler(''); setVorlage(null); setWeg(moeglich()[0] ?? 'leer'); setNeu(true); };
  const eintrag = { kennung: p.kennung, oeffnen: oeffneNeu };
  neuDerAnsicht = eintrag;
  if (gewuenscht && gewuenscht === p.kennung) { gewuenscht = undefined; oeffneNeu(); }
  onCleanup(() => { if (neuDerAnsicht === eintrag) neuDerAnsicht = undefined; });
  const anlegen = () => {
    if (!name().trim()) { setFehler('Bitte einen Namen eintragen, z. B. „Startversion“ oder „nach Bauherrengespräch“'); return; }
    if (weg() === 'projekt' && !vorlage()) { setFehler('Bitte die Vorlage wählen'); return; }
    p.onNeu(weg(), name().trim(), vorlage() ?? undefined);
    setNeu(false);
  };
  const menue = (e: MouseEvent, v: Zeile) => {
    if (!p.darfAendern) return;
    zeigeMenue(e, [
      { titel: 'Als gültig markieren', gesperrt: v.werte.gueltig === true, tun: () => p.onGueltig(v.id) },
      { titel: 'Umbenennen …', tun: () => { setName(String(v.werte.name)); setFehler(''); setUmbenennen(v); } },
      ...(p.verlauf ? [{ titel: 'Ältere Stände …', tun: () => setStaende(v) }] : []),
      { titel: 'Löschen …', gefahr: true, gesperrt: !loeschbar(v), tun: () => setWeg_(v) },
    ]);
  };
  const aktiv = () => p.versionen.find((v) => v.id === p.aktiv);
  // Die Wahl der Version ist eine Auswahlliste (Baustein): Zahl vorn, „Version:“ als Vorsatz, gültige mit ★, Befehle unter der Liste,
  // Rechtsklick auf eine Version: ihr Menü
  const Wahl = () => (
    <div class="versionswahl">
      <Auswahlliste titel={`Versionen ${p.titel}`} vorsatz="Version:" zahl={p.versionen.length || undefined} platzhalter="noch keine" wert={p.aktiv ?? null}
        optionen={p.versionen.map((v) => ({ wert: v.id, titel: `${String(v.werte.name)}${v.werte.gueltig ? ' ★' : ''}` }))}
        onWert={(id) => p.onWahl(id)} kontext={(e, id) => { const v = p.versionen.find((x) => x.id === id); if (v) menue(e, v); }}
        aktionen={p.darfAendern ? [
          { titel: '＋ Neue Version …', tun: oeffneNeu },
          ...(aktiv() ? [
            { titel: 'Umbenennen …', tun: () => { setName(String(aktiv()!.werte.name)); setFehler(''); setUmbenennen(aktiv()!); } },
            { titel: 'Als gültig markieren', gesperrt: aktiv()!.werte.gueltig === true, tun: () => p.onGueltig(aktiv()!.id) },
            { titel: 'Löschen …', gefahr: true, gesperrt: !loeschbar(aktiv()!), hilfe: loeschbar(aktiv()!) ? undefined : 'Erst eine andere Version gültig machen', tun: () => setWeg_(aktiv()!) },
          ] : [])] : undefined} />
    </div>
  );
  const Dialoge = () => (
    <>
      <Show when={staende() && p.verlauf} keyed>{(v) => (
        <Verlauf objekt="version" id={staende()!.id} unter={p.verlauf!} titel={`Ältere Stände – ${p.titel}, Version „${String(staende()!.werte.name ?? '')}“`}
          zurueck={{ hinweis: 'die ganze Version' }} steuerung={{ offen: () => !!v, zu: () => setStaende(null) }} />)}</Show>
      <Show when={weg_()} keyed>{(v) => (
        <Dialog titel={`Version löschen – ${p.titel}`} onAbbrechen={() => setWeg_(null)}
          knoepfe={<><button class="knopf" data-abbrechen onClick={() => setWeg_(null)}>Abbrechen</button><button class="knopf gefahr" onClick={() => { setWeg_(null); p.onLoeschen(v.id); }}>Löschen</button></>}>
          <p>Die Version <b>„{String(v.werte.name)}“</b> mit allem, was darin steht, kommt in den Papierkorb – „Zurück“ holt sie wieder.</p>
          <Show when={p.versionen.length === 1}><p class="gefahr-text">Es ist die einzige Version – das Projekt hat danach keinen {p.titel} mehr. Neu anlegen lässt er sich jederzeit.</p></Show>
        </Dialog>
      )}</Show>
      <Show when={neu()}>
        <Dialog titel={`Neue Version – ${p.titel}`} onAbbrechen={() => setNeu(false)}
          knoepfe={<><button class="knopf" onClick={() => setNeu(false)}>Abbrechen</button><button class="knopf haupt" onClick={anlegen}>Anlegen</button></>}>
          <form class="formular" onSubmit={(e) => { e.preventDefault(); anlegen(); }}>
            <FeldEingabe sofort feld={{ name: 'name', titel: 'Name der Version', art: 'text' }} wert={name()} onWert={(w) => setName(String(w ?? ''))} />
            <div class="feld">
              <label>Inhalt</label>
              <div class="auswahl senkrecht" role="radiogroup" aria-label="Inhalt der neuen Version">
                <For each={moeglich()}>{(w) => <button type="button" role="radio" aria-checked={weg() === w} classList={{ aktiv: weg() === w }} onClick={() => setWeg(w)} onDblClick={() => { setWeg(w); anlegen(); }} title="Doppelklick: gleich anlegen">{WEGE[w]}</button>}</For>
              </div>
            </div>
            <Show when={weg() === 'projekt'}>
              <FeldEingabe feld={{ name: 'vorlage', titel: 'Vorlage', art: 'auswahl', alsListe: true, optionen: p.vorlagen() }} platzhalter="Projekt und Version wählen …" wert={vorlage()} onWert={(w) => setVorlage(String(w))} />
              <p class="still-text klein-text">Die Inhalte kommen mit. Verknüpfungen zum Gebäudemodell des anderen Projekts kommen nicht mit.</p>
            </Show>
            <Show when={fehler()}><div class="feld-fehler" role="alert">{fehler()}</div></Show>
            <button type="submit" hidden />
          </form>
        </Dialog>
      </Show>
      <Show when={umbenennen()}>{(v) => {
        const ok = () => { if (!name().trim()) { setFehler('Bitte einen Namen eintragen'); return; } p.onUmbenennen(v().id, name().trim()); setUmbenennen(null); };
        return (
          <Dialog titel="Version umbenennen" onAbbrechen={() => setUmbenennen(null)}
            knoepfe={<><button class="knopf" onClick={() => setUmbenennen(null)}>Abbrechen</button><button class="knopf haupt" onClick={ok}>OK</button></>}>
            <form class="formular" onSubmit={(e) => { e.preventDefault(); ok(); }}>
              <FeldEingabe sofort feld={{ name: 'um', titel: 'Name der Version', art: 'text' }} wert={name()} onWert={(w) => setName(String(w ?? ''))} />
              <Show when={fehler()}><div class="feld-fehler" role="alert">{fehler()}</div></Show>
              <button type="submit" hidden />
            </form>
          </Dialog>
        );
      }}</Show>
    </>
  );
  return { Wahl, Dialoge, oeffneNeu };
}
