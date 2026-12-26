// Frühere Nachweise ins Gebäudemodell (Entscheidung von Matthias, 26.12.2026): Im Wärmeschutz steht ein Hinweis, solange ein Nachweis Bauteile hat, die das Gebäudemodell
// nicht kennt. Übernommen wird erst, wenn gesagt ist, für welchen Zustand sie gelten und woher man es weiß – Bauteil, Aufbau und Schichten werden Aussagen mit diesem Beleg.
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { zahlOderNull } from '../kern/werttext';
import type { Zustand } from '../module/gebaeudewissen/aussagen';
import { werteVonFrueher } from '../module/gebaeudewissen/eingabe';
import { altZeilen, bauteilZu, schonDa } from '../module/waermeschutz/altnachweis';
import { wsZustand } from '../module/waermeschutz/huelle';
import { de, typTitel } from '../module/waermeschutz/nachweis';
import { schichtenVon } from './aufbauwert';
import { Dialog } from './baukasten/dialog';
import { spaltenZiehbar } from './baukasten/spalten';
import { KURZ, belegWahl, eingabeFuerZustand } from './gebaeudeeingabe';
import { ausfuehrenMehrere, lebendeMit, rueckgaengig, sicht } from './unterbau/abgleich';
import { darf, modell, neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

type Vorlage = Parameters<typeof ausfuehrenMehrere>[0][number];
/** Herkunft der Werte, die aus dem alten Bauportal kamen (server/altwaermeschutz.ts) – sie haben noch keinen Beleg. */
const UEBERNAHME = ['uebernahme'];

export function AltnachweisHinweis(p: { projekt: string; version: string; modell: string }) {
  const [offen, setOffen] = createSignal(false), nachweis = () => lebendeMit('ws_nachweis', 'version', p.version)[0]?.werte;
  const alt = createMemo(() => altZeilen(lebendeMit('ws_bauteil', 'version', p.version), { aufbau: (id) => { const a = sicht.aufbau?.[id]; return a && !a.geloescht ? a : undefined; }, benutzt: (id) => lebendeMit('bauteil', 'aufbau', id).length > 0, eingereicht: !!nachweis()?.eingereicht }));
  return <Show when={alt().length && darf('bauteil', 'schreiben')}>
    <p class="kos-hinweis">{alt().length === 1 ? 'Ein Bauteil dieses Nachweises steht' : `${alt().length} Bauteile dieses Nachweises stehen`} noch nicht im Gebäudemodell.{' '}
      <button type="button" class="knopf klein" onClick={() => setOffen(true)}>Ins Gebäudemodell übernehmen …</button></p>
    <Show when={offen()}><Fenster {...p} zeilen={alt()} nachweis={nachweis()} onZu={() => setOffen(false)} /></Show>
  </Show>;
}

function Fenster(p: { projekt: string; modell: string; zeilen: Zeile[]; nachweis: Werte | undefined; onZu: () => void }) {
  const beleg = belegWahl(p.projekt), zeilen = p.zeilen, da = lebendeMit('bauteil', 'version', p.modell);
  const steht = new Map(zeilen.map((z) => [z.id, schonDa(String(z.werte.typ ?? ''), da)]));
  const [z, setZ] = createSignal<Zustand | null>(null), [an, setAn] = createSignal<Record<string, boolean>>(Object.fromEntries(zeilen.map((x) => [x.id, !steht.get(x.id)])));
  const gewaehlt = () => zeilen.filter((x) => an()[x.id]);
  const ok = () => {
    const zustand = z(); if (!zustand) { hinweis('Bitte wählen, für welchen Zustand die Bauteile gelten.', { art: 'fehler' }); return; }
    const b = beleg.fertig(); if (!b) return;
    const befehle = gewaehlt().flatMap((x) => alsBauteil(x, p.projekt, p.modell, zustand, p.nachweis)), n = gewaehlt().length;
    eingabeFuerZustand(zustand, () => ausfuehrenMehrere(befehle, `${n} ${n === 1 ? 'Bauteil' : 'Bauteile'} aus dem Nachweis ins Gebäudemodell`), b);
    p.onZu(); hinweis(`${n} ${n === 1 ? 'Bauteil steht' : 'Bauteile stehen'} jetzt im Gebäudemodell, mit Beleg.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  return (
    <Dialog titel="Bauteile des Nachweises ins Gebäudemodell" breit onAbbrechen={p.onZu} geaendert={() => !!z() || beleg.geaendert()}
      knoepfe={<><button class="knopf" data-abbrechen onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" disabled={!gewaehlt().length} onClick={ok}>OK</button></>}>
      <p class="still-text">Danach rechnen Kosten, Ausschreibung und Wärmeschutz mit denselben Bauteilen. Der U-Wert im Nachweis ändert sich nicht.</p>
      <table ref={spaltenZiehbar('waermeschutz.altnachweis')} class="matrix vorschau-tabelle">
        <thead><tr><th>Bauteil</th><th>Art</th><th>Fläche</th><th>Im Gebäudemodell</th></tr></thead>
        <tbody><For each={zeilen}>{(x) => <tr>
          <th scope="row"><label><input type="checkbox" checked={an()[x.id]} onChange={(e) => setAn({ ...an(), [x.id]: e.currentTarget.checked })} /> {[x.werte.kurz, x.werte.name].filter(Boolean).join(' ')}</label></th>
          <td>{typTitel(String(x.werte.typ ?? ''))}</td><td>{zahlOderNull(x.werte.flaeche) == null ? 'fehlt' : `${de(zahlOderNull(x.werte.flaeche))} m²`}</td>
          <td>{steht.get(x.id) ? `dort ${steht.get(x.id) === 1 ? 'steht schon eins' : `stehen schon ${steht.get(x.id)}`} dieser Art – nur anhaken, wenn dieses fehlt` : 'noch keins dieser Art'}</td></tr>}</For></tbody>
      </table>
      <div class="rh-feld" role="radiogroup" aria-label="Gilt für den Zustand"><span>Gilt für den Zustand</span>
        <span><For each={['bestand', 'ziel'] as Zustand[]}>{(x) => <button type="button" role="radio" class="chip" aria-checked={z() === x} classList={{ aktiv: z() === x }} onClick={() => setZ(x)}>{KURZ[x]}</button>}</For></span></div>
      <h4 class="rh-gruppe">Woher weißt du das?</h4>
      <beleg.Ansicht />
    </Dialog>);
}

/** Die Befehle für eine Zeile: ihr Aufbau (mit Schichten) als Aussagen, ein Bauteil mit diesem Aufbau. Die Fläche steht danach am Bauteil, nicht mehr am Nachweis. */
function alsBauteil(x: Zeile, projekt: string, version: string, zustand: Zustand, nachweis: Werte | undefined): Vorlage[] {
  const w = x.werte, typ = String(w.typ ?? ''), fest = { projekt, version }, art = bauteilZu(typ), name = String(w.name || typTitel(typ)), aus: Vorlage[] = [], alt = w.aufbau ? sicht.aufbau?.[String(w.aufbau)] : undefined;
  let aufbau = alt?.id ?? '';
  const ohneOrt = (v: Werte): Werte => Object.fromEntries(Object.entries(v).filter(([k, y]) => !['projekt', 'version', 'kennung', 'aufbau', 'zustand'].includes(k) && y != null && y !== ''));
  if (alt && alt.werte.version === version) {   // derselbe Aufbau: Was an ihm steht, bekommt den Beleg
    for (const [o, z] of [['aufbau', alt] as const, ...schichtenVon(alt.id).map((s) => ['aufbau_schicht', s] as const)]) { const v = werteVonFrueher(modell(o)!, z, UEBERNAHME); if (v) aus.push({ objekt: o, art: 'aendern', objektId: z.id, werte: v }); }
  } else {   // ein Aufbau aus einer anderen Version (oder ein Fenster, das noch keinen hat): Er entsteht in der gültigen
    aufbau = neueKennung();
    aus.push({ objekt: 'aufbau', art: 'anlegen', objektId: aufbau, werte: alt ? { ...ohneOrt(alt.werte), ...fest } : { ...fest, name, art: art.art, u_wert: zahlOderNull(w.uw) } });
    if (alt) for (const s of schichtenVon(alt.id)) aus.push({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: neueKennung(), werte: { ...ohneOrt(s.werte), ...fest, aufbau } });
  }
  const flaeche = zahlOderNull(w.flaeche);
  aus.push({ objekt: 'bauteil', art: 'anlegen', objektId: neueKennung(), werte: { ...fest, name, ...art, ...(flaeche != null ? { menge: flaeche } : {}), einheit: 'm2', aufbau, notiz: [w.einordnung, w.notiz].filter(Boolean).join('\n') } });
  // ein eingereichter Nachweis steht fest; und zeigt er nur heute, bliebe die Fläche eines geplanten Bauteils dort leer
  if (!nachweis?.eingereicht) { const neu: Werte = { ...(aufbau !== (w.aufbau ?? '') ? { aufbau } : {}), ...(!alt ? { uw: null } : {}), ...(flaeche != null && (zustand === 'bestand' || wsZustand(nachweis) === 'ziel') ? { flaeche: null } : {}) };
    if (Object.keys(neu).length) aus.push({ objekt: 'ws_bauteil', art: 'aendern', objektId: x.id, werte: neu }); }
  return aus;
}
