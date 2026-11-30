// Erinnerungen aus dem Bauzeitenplan (wie bisher, Post & Vorgänge → Einstellungen → Erinnerungen): Kommt eine Firma zum ersten Mal
// auf die Baustelle, bekommt die Bauleitung des Projekts einige Tage vorher (Vorlauf) eine Erinnerung; Gewerke ohne Firma stehen
// zusammen in einer Erinnerung „Firma noch offen“. Pausen bis zur Lücke zählen als ein Einsatz. Reine Rechnung aus dem gerechneten
// Plan – verschickt wird über die zentrale Versandstelle (Postausgang, gebündelt).
import type { Werte } from '../../kern/modell';
import { isoAus, tagAus, tagname } from './kalender';
import type { Plan } from './plan';

export interface Planerinnerung { schluessel: string; betreff: string; text: string; faellig: string; start: string }

/** Einsätze aus Arbeitszeiträumen (Tagnummern): Pausen kürzer als die Lücke (Kalendertage) zählen als ein Einsatz. */
export function einsaetze(zeitraeume: [number, number][], luecke: number): [number, number][] {
  const z = [...zeitraeume].sort((a, b) => a[0] - b[0]), aus: [number, number][] = [];
  for (const [a, b] of z) { const l = aus.at(-1); if (l && a - l[1] - 1 < luecke) l[1] = Math.max(l[1], b); else aus.push([a, b]); }
  return aus;
}

/** Die Erinnerungen eines Plans: je Firma ihr erster Einsatz (nur, wenn er noch bevorsteht), Gewerke ohne Firma als eine. */
export function planErinnerungen(plan: Plan, werte: (id: string) => Werte | undefined, firmaName: (id: string) => string,
  o: { vorlauf: number; luecke: number; heute: string; projekt: string }): Planerinnerung[] {
  const heute = tagAus(o.heute), firmen = new Map<string, { name: string; tage: [number, number][]; leistungen: string[] }>();
  const gewerke = new Map<string, [number, number][]>();
  for (const z of plan.zeilen) {
    if (z.termin.gruppe) continue;
    const w = werte(z.id) ?? {}, tage: [number, number][] = [];
    for (const a of z.termin.abschnitte.length ? z.termin.abschnitte : [{ s: z.termin.s, f: z.termin.f }]) if (a.f > a.s) tage.push([plan.kal.tag(a.s), plan.kal.tag(a.f - 1)]);
    if (!tage.length) continue;
    const key = w.firma ? `k:${String(w.firma)}` : String(w.unternehmer ?? '').trim() ? `t:${String(w.unternehmer).trim().toLowerCase()}` : '';
    if (key) {
      let f = firmen.get(key);
      if (!f) firmen.set(key, (f = { name: w.firma ? firmaName(String(w.firma)) : String(w.unternehmer).trim(), tage: [], leistungen: [] }));
      f.tage.push(...tage); if (!f.leistungen.includes(z.name)) f.leistungen.push(z.name);
    } else if (String(w.gewerk ?? '').trim()) {
      const g = String(w.gewerk).trim(); gewerke.set(g, [...(gewerke.get(g) ?? []), ...tage]);
    }
  }
  const faellig = (start: number) => isoAus(Math.max(start - o.vorlauf, heute));
  const aus: Planerinnerung[] = [];
  for (const [key, f] of firmen) {
    const e = einsaetze(f.tage, o.luecke)[0];
    if (!e || e[0] < heute) continue;   // hat schon begonnen: die Erinnerung hat ihren Zweck erfüllt
    aus.push({ schluessel: key, start: isoAus(e[0]), faellig: faellig(e[0]),
      betreff: `${f.name} kommt zum ersten Mal auf die Baustelle – ${tagname(isoAus(e[0]))}`,
      text: `${o.projekt} (Bauzeitenplan): ${f.leistungen.join(', ').slice(0, 600)}\nZeitraum ${tagname(isoAus(e[0]))} bis ${tagname(isoAus(e[1]))}.` });
  }
  const offen = [...gewerke].map(([g, t]) => [g, einsaetze(t, o.luecke)[0]!] as const).filter(([, e]) => e[0] >= heute).sort((a, b) => a[1][0] - b[1][0]);
  if (offen.length) {
    const s = offen[0]![1][0];
    aus.push({ schluessel: 'offen', start: isoAus(s), faellig: faellig(s),
      betreff: `Firma noch offen: ${offen.length} ${offen.length === 1 ? 'Gewerk' : 'Gewerke'} im Bauzeitenplan – ab ${tagname(isoAus(s))}`,
      text: `${o.projekt}: Für diese Gewerke ist noch keine Firma eingetragen:\n${offen.map(([g, e]) => `– ${g} ab ${tagname(isoAus(e[0]))}`).join('\n')}` });
  }
  return aus;
}
