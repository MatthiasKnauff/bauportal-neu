// Leistungskatalog lernt aus den Plänen des Büros (wie im bisherigen Bauportal, Mock „Leistungskatalog: Abhängigkeiten“ K3-A, K7):
// Leistungen des Planungsassistenten (Kennung „assistent:<Katalog>@…“), deren Dauer von Hand geändert wurde oder die später fertig
// wurden, weil es an der Leistung lag (Grund „leistung“ – Wetter, Firma, Bauherrschaft zählen nicht). Je Plan ein Verhältnis
// Ist ÷ Vorschlag des Assistenten; ab MIN_PLAENE Plänen ein Vorschlag für die Richtdauer – übernommen wird nur von Hand, nie
// automatisch. Reine Rechnung, ohne KI – im Browser und in den Tests gleich.
import type { Werte } from '../../kern/modell';

type E = { id: string; werte: Werte };
export const MIN_PLAENE = 2;
const zahl = (w: unknown) => (typeof w === 'number' ? w : Number(String(w ?? '').replace(',', '.')) || 0);

/** Katalog-Kennung einer Leistung des Assistenten (ohne Gruppen, Start, Einheiten) – sonst null. */
export function katalogVon(v: E): string | null {
  const m = /^assistent:([^@]+)@/.exec(String(v.werte.kennung ?? ''));
  return m && !m[1]!.startsWith('_') ? m[1]! : null;
}

/** Je Katalog-Leistung die Verhältnisse Ist ÷ Vorschlag, höchstens eines je Plan. plan: Kennung des Plans (z. B. die Version) –
 *  ohne: die Leistung zählt nicht (z. B. nur die gültigen Versionen der Projekte). */
export function dauerGelernt(vorgaenge: E[], plan: (v: E) => string | null): Map<string, number[]> {
  const aus = new Map<string, number[]>(), gesehen = new Set<string>();
  for (const v of vorgaenge) {
    const k = katalogVon(v), p = plan(v), vs = zahl(v.werte.vorschlag);
    if (!k || !p || vs <= 0 || gesehen.has(`${p}|${k}`)) continue;
    const ist = zahl(v.werte.dauer) + (v.werte.ueberzug_grund === 'leistung' ? zahl(v.werte.ueberzug) : 0);
    if (ist <= 0 || Math.abs(ist - vs) < 0.5) continue;
    gesehen.add(`${p}|${k}`);
    (aus.get(k) ?? aus.set(k, []).get(k)!).push(Math.round(ist / vs * 1000) / 1000);
  }
  return aus;
}

/** Vorschlag für die Richtdauer aus den Verhältnissen (Median – ein Ausreißer zieht nicht) – null unter MIN_PLAENE Plänen
 *  oder wenn sich auf ganze Arbeitstage gerundet nichts ändert. */
export function richtdauerVorschlag(richtdauer: number, faktoren: number[] | undefined): { dauer: number; faktor: number; plaene: number } | null {
  if (!faktoren || faktoren.length < MIN_PLAENE || richtdauer <= 0) return null;
  const s = [...faktoren].sort((a, b) => a - b), h = s.length >> 1;
  const faktor = s.length % 2 ? s[h]! : (s[h - 1]! + s[h]!) / 2;
  const dauer = Math.max(1, Math.round(richtdauer * faktor));
  return dauer === Math.round(richtdauer) ? null : { dauer, faktor: Math.round(faktor * 100) / 100, plaene: faktoren.length };
}
