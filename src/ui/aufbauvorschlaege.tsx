// Gebäudemodell → Aufbauten → „Vorlagen vorschlagen“ (21.12.2026; ohne KI seit der Entscheidung von Matthias, 25.12.2026): Aufbauten ohne Vorlage, meist aus dem
// Plan (nur Schichten, kein Preis), bekommen je einen Vorschlag aus dem Bauteil-Baukasten – zuerst nach Baustoff und Dicke ihrer Schichten (vorlagenwahl.ts), für
// den Rest fragt das Programm die KI, wenn sie an ist. Nichts gilt, bevor es jemand übernimmt; dann wie „Aus dem Baukasten …“ von Hand, ein Schritt im Protokoll.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { standardWahl, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { vorlageZumPlan, type Kandidat, type Vorlagenvorschlag } from '../module/gebaeudemodell/vorlagenwahl';
import { istGefuehrt } from '../module/gebaeudewissen/gefuehrt';
import { BAUTEILARTEN, kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import { Dialog } from './baukasten/dialog';
import { Haken } from './baukasten/haken';
import { kiAn, kiFragenJson } from './baukasten/ki';
import { vorlageBefehle } from './baukastenwahl';
import { vorlageHolen } from './raumbuch';
import { ausfuehrenMehrere, lebende, lebendeMit, verweisname } from './unterbau/abgleich';
import { hinweis } from './unterbau/meldungen';

interface Vorschlag { aufbau: Zeile; code: string; name: string; einheit: string; p: number; grund: string; an: boolean; /** nach Baustoff und Dicke gefunden – ohne: Vorschlag der KI */ plan?: Vorlagenvorschlag }
const [offen, setOffen] = createSignal<{ vorschlaege: Vorschlag[]; ohne: number } | null>(null);

const z = (v: unknown) => (v == null || v === '' ? '' : String(v));
/** Die Aufbauten dieser Version ohne Vorlage, die gebaut werden (nicht der Bestand), mit den Vorlagen des Baukastens vergleichen; das Ergebnis öffnet das Fenster. */
export async function aufbauVorschlaege(projekt: string, version: string): Promise<void> {
  const aufbauten = lebende('aufbau').filter((a) => a.werte.version === version && !a.werte.vorlage && !a.werte.ursprung && !istGefuehrt(a.werte.kennung) && !['bestand', 'abbruch'].includes(z(a.werte.zustand)));
  if (!aufbauten.length) { hinweis('Alle Aufbauten dieser Version, die gebaut werden, haben schon eine Vorlage aus dem Baukasten.'); return; }
  let vorlagen: Werte[];
  try { const r = await fetch('/api/nachschlagen/bauteilvorlage/alle', { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); vorlagen = ((await r.json()) as { zeilen: Werte[] }).zeilen; }
  catch { hinweis('Der Baukasten ließ sich nicht lesen – keine Verbindung zum Server?', { art: 'fehler' }); return; }
  if (!vorlagen.length) { hinweis('Im Baukasten des Büros gibt es noch keine Vorlagen (Verwaltung → Baudaten).'); return; }
  const vs: Vorschlag[] = [], kandidaten = vorlagen.map((v): Kandidat => ({ code: z(v.code), name: z(v.name), einheit: z(v.einheit), daten: vorlageLesen(v.aufbau) })).filter((v) => v.daten.schichten.some((s) => s.optionen.some((o) => o.lagen?.length)));
  // eine Kellerwand kommt nur infrage, wo ein Bauteil mit diesem Aufbau unter dem Erdgeschoss steht
  const imKeller = (a: Zeile) => lebendeMit('bauteil', 'aufbau', a.id).some((b) => Number(lebende('geschoss').find((g) => g.id === b.werte.geschoss)?.werte.ebene ?? 0) < 0);
  for (const a of aufbauten) {
    const kg = kostengruppeNummer(a.werte.art, '', '')?.slice(0, 2); if (!kg) continue;
    const lagen = lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)).map((s) => ({ material: z(s.werte.material), dicke: s.werte.dicke == null || s.werte.dicke === '' ? null : Number(s.werte.dicke), baustoff: s.werte.baustoff ? z(lebende('baustoff').find((b) => b.id === s.werte.baustoff)?.werte.kennung) || null : null }));
    const keller = imKeller(a), p = vorlageZumPlan(lagen, kandidaten.filter((v) => v.code.startsWith(kg) && (kg !== '33' || /^Kellerwand/.test(v.name) === keller)));
    if (p) vs.push({ aufbau: a, code: p.code, name: p.name, einheit: p.einheit, p: p.anteil, an: p.eindeutig, plan: p,
      grund: [p.gleich.length && `gleich: ${p.gleich.join(', ')}`, p.anders.length && `ähnlich: ${p.anders.join(', ')}`, p.nichtInVorlage.length && `bleibt ohne Preis stehen: ${p.nichtInVorlage.join(', ')}`, p.nichtImPlan.length && `steht nicht im Plan, käme dazu: ${p.nichtImPlan.join(', ')}`].filter(Boolean).join(' · ') });
  }
  const rest = aufbauten.filter((a) => !vs.some((v) => v.aufbau.id === a.id));
  if (rest.length && kiAn(projekt)) vs.push(...await vonKi(projekt, rest, vorlagen));
  if (!vs.length) { hinweis('Keine Vorlage passt nahe genug – „Aus dem Baukasten …“ an der Aufbaukarte geht von Hand.'); return; }
  setOffen({ vorschlaege: vs, ohne: aufbauten.length - vs.length });
}

/** Was nach Baustoff und Dicke nicht zuzuordnen war, der KI vorlegen. */
async function vonKi(projekt: string, aufbauten: Zeile[], vorlagen: Werte[]): Promise<Vorschlag[]> {
  const art = (a: Zeile) => BAUTEILARTEN.find((b) => b.wert === a.werte.art)?.titel ?? z(a.werte.art);
  const schichten = (a: Zeile) => lebendeMit('aufbau_schicht', 'aufbau', a.id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0))
    .map((s) => `${z(s.werte.material) || (s.werte.baustoff ? verweisname('baustoff', String(s.werte.baustoff)) : 'Schicht')}${s.werte.dicke != null && s.werte.dicke !== '' ? ` ${z(s.werte.dicke)} cm` : ''}`).join(', ');
  // nur die Vorlagen der Kostengruppen, die zu den Bauteilarten der Aufbauten passen (33 Außenwände, 34 Innenwände, 35 Decken, 36 Dächer …) –
  // kürzer und treffsicherer; ohne Bauteilart alle
  const gruppen = new Set(aufbauten.map((a) => kostengruppeNummer(a.werte.art, '', '')?.slice(0, 2)).filter((g): g is string => !!g));
  const passend = gruppen.size && aufbauten.every((a) => kostengruppeNummer(a.werte.art, '', '')) ? vorlagen.filter((v) => gruppen.has(z(v.code).slice(0, 2))) : vorlagen;
  const text = ['Aufbauten:', ...aufbauten.map((a, i) => `${i + 1}. ${z(a.werte.name)} | ${art(a)} | ${schichten(a) || 'ohne Schichten'}`), '', 'Vorlagen des Baukastens:',
    ...passend.map((v) => `${z(v.code)} | ${z(v.name)} | ${z(v.einheit)}`)].join('\n').slice(0, 19000);
  const j = await kiFragenJson<{ zuordnungen?: { nr?: unknown; code?: unknown; p?: unknown; grund?: unknown }[] }>('vorlagen_zuordnen', text, { projekt });
  if (!j) return [];
  const vs: Vorschlag[] = [];
  for (const x of j.zuordnungen ?? []) {
    const a = aufbauten[Number(x.nr) - 1], v = vorlagen.find((w) => w.code === z(x.code));
    if (!a || !v || vs.some((y) => y.aufbau.id === a.id)) continue;
    const p = Number(x.p) || 0; vs.push({ aufbau: a, code: z(v.code), name: z(v.name), einheit: z(v.einheit), p, grund: z(x.grund), an: p >= 0.5 });
  }
  return vs;
}

/** Das Fenster mit den Vorschlägen – einmal in der App. */
export function AufbauVorschlaegeFenster(): JSX.Element {
  const schalten = (i: number) => setOffen((o) => (o ? { ...o, vorschlaege: o.vorschlaege.map((v, k) => (k === i ? { ...v, an: !v.an } : v)) } : o));
  const uebernehmen = async () => {
    const o = offen(); if (!o) return;
    const gewaehlt = o.vorschlaege.filter((v) => v.an); if (!gewaehlt.length) return;
    try {
      const befehle = [];
      for (const v of gewaehlt) { const vl = await vorlageHolen(v.code); if (!vl) continue; const d = vorlageLesen(vl.aufbau); befehle.push(...vorlageBefehle(v.aufbau, vl, d, v.plan?.wahl ?? standardWahl(d), v.plan)); }
      if (!befehle.length) { hinweis('Die Vorlagen ließen sich nicht lesen.', { art: 'fehler' }); return; }
      ausfuehrenMehrere(befehle, `Aufbauten aus dem Baukasten (Vorschlag, ${gewaehlt.length})`);
      hinweis(`${gewaehlt.length} ${gewaehlt.length === 1 ? 'Aufbau hat' : 'Aufbauten haben'} jetzt Schichten und Preise aus dem Baukasten – die Kostenberechnung rechnet damit.`);
      setOffen(null);
    } catch { hinweis('Der Baukasten ließ sich nicht lesen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  return (
    <Show when={offen()}>{(o) => (
      <Dialog titel="Aufbauten dem Baukasten zuordnen" breite={900} onAbbrechen={() => setOffen(null)}
        knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!o().vorschlaege.some((v) => v.an)} onClick={() => void uebernehmen()}>Angehakte übernehmen</button></>}>
        <p class="still-text">Je Aufbau ohne Vorlage die, deren Schichten nach Baustoff und Dicke am nächsten kommen. Angehakt ist nur, was eindeutig ist. Dicken aus dem Plan bleiben, die Vorlage bringt Positionen und Preise mit – danach wie von Hand änderbar. {o().ohne ? `${o().ohne} ohne Vorschlag.` : ''}</p>
        <table class="ang-tabelle"><thead><tr><th /><th>Aufbau</th><th>Vorlage aus dem Baukasten</th><th>Übereinstimmung</th><th>Woran</th></tr></thead>
          <tbody><For each={o().vorschlaege}>{(v, i) => <tr>
            <td><Haken wert={v.an} onWert={() => schalten(i())} titel="" hinweis={`${z(v.aufbau.werte.name)} übernehmen`} /></td>
            <td>{z(v.aufbau.werte.name)}<div class="still-text klein-text">{BAUTEILARTEN.find((b) => b.wert === v.aufbau.werte.art)?.titel ?? ''}</div></td>
            <td>{v.code} {v.name}<div class="still-text klein-text">je {v.einheit}</div></td><td>{Math.round(v.p * 100)} %<div class="still-text klein-text">{v.plan ? '' : 'Vorschlag der KI'}</div></td><td class="still-text klein-text">{v.grund}</td></tr>}</For></tbody></table>
      </Dialog>
    )}</Show>
  );
}
