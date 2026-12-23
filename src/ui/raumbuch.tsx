// Raumbuch: Vorschläge nach Raumart übernehmen (wie bisher „Vorschläge übernehmen“) – je Raum ohne Wahl Boden, Wand und Decke aus dem
// Bauteil-Baukasten (Bad: Nassraumboden, Fliesen raumhoch; Küche, Flur: Fliesen …). Ein Aufbau je Vorlage und Version, den sich die Räume
// teilen; fehlt er, entsteht er mit den Standardoptionen der Vorlage. Ein Schritt, rückgängig zu machen. Die Bauteile führt der Server nach.
import type { Vorlage } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { ausVorlage, standardWahl, vorlageLesen } from '../module/gebaeudemodell/baukasten';
import { baustoffNachKennung } from './baukastenwahl';
import { RAUMTEILE, vorschlag } from '../module/gebaeudemodell/raumbuch';
import { eingabeFuerZustand } from './gebaeudeeingabe';
import { ausfuehrenMehrere, lebende, lebendeMit } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

export const VORSCHLAG_QUELLE = 'Raumbuch-Vorschlag nach Raumart';
const FLIESEN_VORLAGEN = ['345.02', '345.10'];

/** Eine Vorlage des Baukastens nach ihrem Code – null, wenn das Büro sie nicht hat. */
export async function vorlageHolen(code: string): Promise<Werte | null> {
  const r = await fetch(`/api/nachschlagen/bauteilvorlage?${new URLSearchParams({ suche: code, anzahl: '20' })}`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(String(r.status));
  return ((await r.json()) as { zeilen: { werte: Werte }[] }).zeilen.map((z) => z.werte).find((w) => w.code === code) ?? null;
}

export async function raumbuchVorschlaege(projekt: string, version: string): Promise<void> {
  const raeume = lebende('raum').filter((z) => z.werte.version === version && RAUMTEILE.some((t) => !z.werte[t.teil]));
  if (!raeume.length) { hinweis('Alle Räume haben im Raumbuch schon Boden, Wand und Decke.'); return; }
  const befehle: Vorlage[] = [], aufbauVon = new Map<string, string>();
  for (const a of lebende('aufbau')) if (a.werte.version === version && a.werte.vorlage) aufbauVon.set(String(a.werte.vorlage), a.id);
  const zus = { projekt, version };
  try {
    for (const r of raeume) {
      const v = vorschlag(r.werte.name), w: Werte = {};
      for (const t of RAUMTEILE) {
        if (r.werte[t.teil]) continue;
        const code = v[t.teil];
        if (!aufbauVon.has(code)) {
          const vl = await vorlageHolen(code);
          if (!vl) continue;   // die Vorlage gibt es im Baukasten des Büros nicht
          const d = vorlageLesen(vl.aufbau), { aufbau, schichten } = ausVorlage(vl, d, standardWahl(d), baustoffNachKennung), id = neueKennung();
          befehle.push({ objekt: 'aufbau', art: 'anlegen', objektId: id, werte: { ...zus, ...aufbau, name: String(vl.name ?? code), art: t.art } },
            ...schichten.map((s): Vorlage => ({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: neueKennung(), werte: { ...zus, aufbau: id, ...s } })));
          aufbauVon.set(code, id);
        }
        w[t.teil] = aufbauVon.get(code)!;
        if (t.teil === 'wand' && FLIESEN_VORLAGEN.includes(code) && !r.werte.fliesen) w.fliesen = v.fliesen;
      }
      if (Object.keys(w).length) befehle.push({ objekt: 'raum', art: 'aendern', objektId: r.id, werte: w });
    }
  } catch { hinweis('Der Baukasten ließ sich nicht lesen – keine Verbindung zum Server?', { art: 'fehler' }); return; }
  const n = befehle.filter((b) => b.objekt === 'raum').length;
  if (!n) { hinweis('Im Baukasten des Büros fehlen die Vorlagen für die Vorschläge (Kostengruppen 345, 353, 354).'); return; }
  // Vorschläge sind Planung und eine Annahme nach Regel (Entscheidungen von Matthias, 23.12.2026): Sie gelten für den geplanten Zustand, mit dem
  // eigenen Beleg „Raumbuch-Vorschlag nach Raumart“ der Stufe C – nicht mit dem Beleg, der für eigene Eingaben gewählt ist
  let beleg = lebendeMit('beleg', 'projekt', projekt).find((b) => b.werte.quelle === VORSCHLAG_QUELLE && b.werte.stufe === 'C')?.id;
  if (!beleg) { beleg = neueKennung(); befehle.unshift({ objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt, quelle: VORSCHLAG_QUELLE, methode: 'annahme', stufe: 'C' } }); }
  eingabeFuerZustand('ziel', () => ausfuehrenMehrere(befehle, 'Raumbuch: Vorschläge übernehmen'), beleg);
  hinweis(`Raumbuch: Vorschläge für ${n} ${n === 1 ? 'Raum' : 'Räume'} übernommen (als Annahme für den geplanten Zustand, Stufe C) – die Bauteile (Böden, Wände, Decken) sind nachgeführt.`);
}
