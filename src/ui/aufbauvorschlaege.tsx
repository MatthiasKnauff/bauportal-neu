// Gebäudemodell → Aufbauten → „KI ordnet dem Baukasten zu“ (21.12.2026, KI-Schicht): Aufbauten ohne Vorlage (meist aus dem Plan: nur
// Schichten, kein Preis) bekommen je einen Vorschlag aus dem Bauteil-Baukasten – angehakt übernommen wie „Aus dem Baukasten …“ von Hand
// (Baustein vorlageBefehle), ein Schritt im Protokoll. Ohne KI bleibt der Weg von Hand genauso.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { standardWahl, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { BAUTEILARTEN, kostengruppeNummer } from '../module/gebaeudemodell/beipackzettel';
import { Dialog } from './baukasten/dialog';
import { Haken } from './baukasten/haken';
import { kiAn, kiFragenJson } from './baukasten/ki';
import { vorlageBefehle } from './baukastenwahl';
import { vorlageHolen } from './raumbuch';
import { ausfuehrenMehrere, lebende, lebendeMit, verweisname } from './unterbau/abgleich';
import { hinweis } from './unterbau/meldungen';

interface Vorschlag { aufbau: Zeile; code: string; name: string; einheit: string; p: number; grund: string; an: boolean }
const [offen, setOffen] = createSignal<{ vorschlaege: Vorschlag[]; ohne: number } | null>(null);

const z = (v: unknown) => (v == null || v === '' ? '' : String(v));
/** Die Aufbauten dieser Version ohne Vorlage und die Vorlagen des Baukastens an die KI; das Ergebnis öffnet das Fenster. */
export async function aufbauVorschlaege(projekt: string, version: string): Promise<void> {
  if (!kiAn(projekt)) return;
  const aufbauten = lebende('aufbau').filter((a) => a.werte.version === version && !a.werte.vorlage && !a.werte.ursprung);
  if (!aufbauten.length) { hinweis('Alle Aufbauten dieser Version haben schon eine Vorlage aus dem Baukasten.'); return; }
  let vorlagen: Werte[];
  try { const r = await fetch('/api/nachschlagen/bauteilvorlage/alle', { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); vorlagen = ((await r.json()) as { zeilen: Werte[] }).zeilen; }
  catch { hinweis('Der Baukasten ließ sich nicht lesen – keine Verbindung zum Server?', { art: 'fehler' }); return; }
  if (!vorlagen.length) { hinweis('Im Baukasten des Büros gibt es noch keine Vorlagen (Verwaltung → Baudaten).'); return; }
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
  if (!j) return;
  const vs: Vorschlag[] = [];
  for (const x of j.zuordnungen ?? []) {
    const a = aufbauten[Number(x.nr) - 1], v = vorlagen.find((w) => w.code === z(x.code));
    if (!a || !v || vs.some((y) => y.aufbau.id === a.id)) continue;
    const p = Number(x.p) || 0; vs.push({ aufbau: a, code: z(v.code), name: z(v.name), einheit: z(v.einheit), p, grund: z(x.grund), an: p >= 0.5 });
  }
  if (!vs.length) { hinweis('Die KI hat keine passende Vorlage gefunden – „Aus dem Baukasten …“ an der Aufbaukarte geht von Hand.'); return; }
  setOffen({ vorschlaege: vs, ohne: aufbauten.length - vs.length });
}

/** Das Fenster mit den Vorschlägen – einmal in der App. */
export function AufbauVorschlaegeFenster(): JSX.Element {
  const schalten = (i: number) => setOffen((o) => (o ? { ...o, vorschlaege: o.vorschlaege.map((v, k) => (k === i ? { ...v, an: !v.an } : v)) } : o));
  const uebernehmen = async () => {
    const o = offen(); if (!o) return;
    const gewaehlt = o.vorschlaege.filter((v) => v.an); if (!gewaehlt.length) return;
    try {
      const befehle = [];
      for (const v of gewaehlt) { const vl = await vorlageHolen(v.code); if (!vl) continue; const d = vorlageLesen(vl.aufbau); befehle.push(...vorlageBefehle(v.aufbau, vl, d, standardWahl(d))); }
      if (!befehle.length) { hinweis('Die Vorlagen ließen sich nicht lesen.', { art: 'fehler' }); return; }
      ausfuehrenMehrere(befehle, `Aufbauten aus dem Baukasten (Vorschlag der KI, ${gewaehlt.length})`);
      hinweis(`${gewaehlt.length} ${gewaehlt.length === 1 ? 'Aufbau hat' : 'Aufbauten haben'} jetzt Schichten und Preise aus dem Baukasten – die Kostenberechnung rechnet damit.`);
      setOffen(null);
    } catch { hinweis('Der Baukasten ließ sich nicht lesen – keine Verbindung zum Server?', { art: 'fehler' }); }
  };
  return (
    <Show when={offen()}>{(o) => (
      <Dialog titel="Aufbauten dem Baukasten zuordnen – Vorschlag der KI" breite={900} onAbbrechen={() => setOffen(null)}
        knoepfe={<><button type="button" class="knopf" onClick={() => setOffen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!o().vorschlaege.some((v) => v.an)} onClick={() => void uebernehmen()}>Angehakte übernehmen</button></>}>
        <p class="still-text">Je Aufbau ohne Vorlage die Vorlage, die ihm nach Bauteilart und Schichten am nächsten kommt – mit den Standardoptionen der Vorlage, danach wie von Hand änderbar. {o().ohne ? `${o().ohne} ohne Vorschlag.` : ''}</p>
        <table class="ang-tabelle"><thead><tr><th /><th>Aufbau</th><th>Vorlage aus dem Baukasten</th><th>Sicherheit</th><th>Woran</th></tr></thead>
          <tbody><For each={o().vorschlaege}>{(v, i) => <tr>
            <td><Haken wert={v.an} onWert={() => schalten(i())} titel="" hinweis={`${z(v.aufbau.werte.name)} übernehmen`} /></td>
            <td>{z(v.aufbau.werte.name)}<div class="still-text klein-text">{BAUTEILARTEN.find((b) => b.wert === v.aufbau.werte.art)?.titel ?? ''}</div></td>
            <td>{v.code} {v.name}<div class="still-text klein-text">je {v.einheit}</div></td><td>{Math.round(v.p * 100)} %</td><td class="still-text klein-text">{v.grund}</td></tr>}</For></tbody></table>
      </Dialog>
    )}</Show>
  );
}
