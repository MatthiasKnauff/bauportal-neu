// Leistungskatalog lernt aus den Plänen des Büros (wie im bisherigen Bauportal, Mock „Leistungskatalog: Abhängigkeiten“ K3-A, K7):
// Leistungen aus dem Katalog (Kennung „modell:<Leistung>[@…]“, in Plänen des früheren Planungsassistenten „assistent:<Leistung>@…“), deren Dauer von Hand geändert wurde oder die später fertig
// wurden, weil es an der Leistung lag (Grund „leistung“ – Wetter, Firma, Bauherrschaft zählen nicht). Je Plan ein Verhältnis
// Ist ÷ Richtdauer; was aus dem Gebäudemodell kommt, hat seine Dauer aus den Stunden der Positionen und zählt hier nicht; ab MIN_PLAENE Plänen ein Vorschlag für die Richtdauer – übernommen wird nur von Hand, nie
// automatisch. Reine Rechnung, ohne KI – im Browser und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { ARBEITEN } from './arbeiten';
import { rundAuf, rund2 } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export const MIN_PLAENE = 2;
const zahl = (w: unknown) => (typeof w === 'number' ? w : Number(String(w ?? '').replace(',', '.')) || 0);

/** Katalog-Kennung einer Leistung (ohne Gruppen, Start, Einheiten) – bei einer Arbeit aus dem Gebäudemodell die ihrer Hauptleistung –, sonst null. */
export function katalogVon(v: E): string | null {
  const k = String(v.werte.kennung ?? ''), aus = /^modell:([^@]+)/.exec(k)?.[1]; if (aus) return ARBEITEN[aus]?.kat[0] ?? aus;
  const m = /^assistent:([^@]+)@/.exec(k);
  return m && !m[1]!.startsWith('_') ? m[1]! : null;
}

/** Je Katalog-Leistung die Verhältnisse Ist ÷ Soll (Dauer im gültigen Soll, soll), sonst Ist ÷ Vorschlag, höchstens eines je Plan. plan: Kennung des Plans (z. B. die Version) –
 *  ohne: die Leistung zählt nicht (z. B. nur die gültigen Versionen der Projekte). */
export function dauerGelernt(vorgaenge: E[], plan: (v: E) => string | null, soll?: (v: E) => number | null): Map<string, { plan: string; f: number }[]> {
  const aus = new Map<string, { plan: string; f: number }[]>(), gesehen = new Set<string>();
  for (const v of vorgaenge) {
    const k = katalogVon(v), p = plan(v), vs = soll?.(v) || zahl(v.werte.vorschlag);   // wie bisher (SI-7): Ist ÷ Soll, sonst ÷ Vorschlag
    if (!k || !p || vs <= 0 || zahl(v.werte.stunden) > 0 || gesehen.has(`${p}|${k}`)) continue;
    const ist = zahl(v.werte.dauer) + (v.werte.ueberzug_grund === 'leistung' ? zahl(v.werte.ueberzug) : 0);
    if (ist <= 0 || Math.abs(ist - vs) < 0.5) continue;
    gesehen.add(`${p}|${k}`);
    (aus.get(k) ?? aus.set(k, []).get(k)!).push({ plan: p, f: rundAuf(ist / vs, 3) });
  }
  return aus;
}

/** Vorschlag für die Richtdauer aus den Verhältnissen (Median – ein Ausreißer zieht nicht) – null unter MIN_PLAENE Plänen
 *  oder wenn sich auf ganze Arbeitstage gerundet nichts ändert. verarbeitet: Pläne, die schon in eine übernommene Richtdauer
 *  eingegangen sind – ihr Vorschlag bezog sich auf die alte Richtdauer, sie zählen nicht noch einmal. */
export function richtdauerVorschlag(richtdauer: number, gelernt: { plan: string; f: number }[] | undefined, verarbeitet = ''): { dauer: number; faktor: number; plaene: number; aus: string[] } | null {
  const schon = new Set(verarbeitet.split(/\s+/).filter(Boolean)), neu = (gelernt ?? []).filter((x) => !schon.has(x.plan)), faktoren = neu.map((x) => x.f);
  if (faktoren.length < MIN_PLAENE || richtdauer <= 0) return null;
  const s = [...faktoren].sort((a, b) => a - b), h = s.length >> 1;
  const faktor = s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2;
  const dauer = Math.max(1, Math.round(richtdauer * faktor));
  return dauer === Math.round(richtdauer) ? null : { dauer, faktor: rund2(faktor), plaene: faktoren.length, aus: neu.map((x) => x.plan) };
}

/** Von Hand dazugehängte Vorgänger (Verknüpfung ohne Kennung des Programms) zwischen zwei Katalog-Leistungen:
 *  je Nachfolger die Vorgänger mit der Zahl der Pläne, in denen das so war – wie bisher, ab MIN_PLAENE Plänen ein Vorschlag. */
export function vorgaengerGelernt(vorgaenge: E[], links: E[], plan: (v: E) => string | null): Map<string, Map<string, number>> {
  const v = new Map(vorgaenge.map((x) => [x.id, x])), gesehen = new Set<string>(), aus = new Map<string, Map<string, number>>();
  for (const l of links) {
    if (String(l.werte.kennung ?? '')) continue;
    const a = v.get(String(l.werte.von ?? '')), b = v.get(String(l.werte.nach ?? ''));
    if (!a || !b) continue;
    const ka = katalogVon(a), kb = katalogVon(b), p = plan(b);
    if (!ka || !kb || ka === kb || !p || plan(a) !== p || gesehen.has(`${p}|${ka}|${kb}`)) continue;
    gesehen.add(`${p}|${ka}|${kb}`);
    const m = aus.get(kb) ?? aus.set(kb, new Map()).get(kb)!;
    m.set(ka, (m.get(ka) ?? 0) + 1);
  }
  return aus;
}

/** Vorgänger, die vorgeschlagen werden: ab MIN_PLAENE Plänen, noch nicht in „folgt auf“ und nicht abgelehnt – die häufigsten zuerst. */
export function vorgaengerVorschlag(folgtAuf: string, nein: string, gelernt: Map<string, number> | undefined): { id: string; plaene: number }[] {
  const schon = new Set(String(folgtAuf ?? '').split(/\s+/).filter(Boolean).map((x) => x.split(':')[0]!));
  const ab = new Set(String(nein ?? '').split(/\s+/).filter(Boolean));
  return [...(gelernt ?? new Map<string, number>())].filter(([id, n]) => n >= MIN_PLAENE && !schon.has(id) && !ab.has(id))
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([id, plaene]) => ({ id, plaene }));
}
