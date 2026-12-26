// Gebäudewissen – was sich an einem Bauteil ändert, das es heute gibt und das bleibt (26.12.2026; Konzept: „die automatische Ermittlung des Umfangs einer
// Sanierungsmaßnahme durch den Vergleich zweier Gebäudezustände“): Zeigt die Planung an derselben Wand einen anderen Aufbau als der Bestandsplan, folgen daraus
// Leistungen wie an Boden, Wand und Decke der Räume (raumvergleich.ts) – zurückbauen, was geht, herstellen, was neu ist; was in beiden Zuständen gleich dasteht, bleibt
// und kostet nichts. Anders als am Raum wird von beiden Seiten gearbeitet: Den Kern bildet die dickste Schicht, die bleibt. Reine Rechnung.
import type { VorlageDaten } from '../gebaeudemodell/baukasten';
import { teileLesen } from '../gebaeudemodell/baukasten';
import { dieselbeSchicht, type Planlage } from '../gebaeudemodell/vorlagenwahl';
import type { Werte } from '../../kern/modell';
import { abbruchVon } from './abbruch';
import type { Leistungsschicht, Schichtzeile, Vergleichsaufbau } from './raumvergleich';
import type { Schichtart } from './schichtarten';
import { rueckbauJeLage, type Befundfrage, type Lage } from './vergleich';

/** Dazu die Vorlage für Wärmedämmverbundsystem und Fassade (394.07) – sonst die des Abbruchs. */
export const VORLAGE_FASSADE = '394.07';

const lage = (s: Schichtzeile, stoff?: (id: string) => string | null): Planlage => ({ material: String(s.werte.material ?? ''), dicke: Number(s.werte.dicke) || null, baustoff: s.werte.baustoff ? stoff?.(String(s.werte.baustoff)) ?? null : null });
const geordnet = (a: Vergleichsaufbau): Schichtzeile[] => [...a.schichten].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0));

export interface Bauteilwechsel { /** Schichten, die neu kommen, von außen nach innen; ohne Positionen, wo der Aufbau keine nennt */ kommt: Schichtzeile[]; /** … und die gehen */ geht: Schichtzeile[]; /** nichts bleibt: Das Bauteil wird ganz ersetzt */ ganz: boolean }
/** Welche Schichten bleiben: die längste gemeinsame Folge beider Aufbauten, gewogen nach Dicke. Was zwischen einer Oberfläche und einer Schicht liegt, die sich ändert,
 *  geht mit und kommt neu – der Putz vor einer Dämmung, die ausgetauscht wird. */
export function bauteilwechsel(von: Vergleichsaufbau, nach: Vergleichsaufbau, stoff?: (id: string) => string | null): Bauteilwechsel {
  const a = geordnet(von), b = geordnet(nach), A = a.map((s) => lage(s, stoff)), B = b.map((s) => lage(s, stoff)), n = a.length, m = b.length;
  const T = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i]![j] = Math.max(T[i + 1]![j]!, T[i]![j + 1]!, dieselbeSchicht(A[i]!, B[j]!) ? T[i + 1]![j + 1]! + (A[i]!.dicke ?? 0) + 0.01 : 0);
  let paare: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) { if (dieselbeSchicht(A[i]!, B[j]!) && T[i]![j] === T[i + 1]![j + 1]! + (A[i]!.dicke ?? 0) + 0.01) paare.push([i++, j++]); else if (T[i + 1]![j]! >= T[i]![j + 1]!) i++; else j++; }
  if (!paare.length) return { kommt: b, geht: a, ganz: true };
  const kern = paare.reduce((x, y) => ((A[y[0]]!.dicke ?? 0) > (A[x[0]]!.dicke ?? 0) ? y : x));
  // von der Oberfläche zum Kern: Ab der ersten Änderung, von innen gesehen, geht alles davor mit
  const halt = (p: [number, number], q: [number, number]) => Math.abs(p[0] - q[0]) === 1 && Math.abs(p[1] - q[1]) === 1, k = paare.indexOf(kern); let l = k, r = k;
  while (l > 0 && halt(paare[l - 1]!, paare[l]!)) l--; while (r < paare.length - 1 && halt(paare[r]!, paare[r + 1]!)) r++;
  paare = paare.slice(l, r + 1);
  const bleibtA = new Set(paare.map((p) => p[0])), bleibtB = new Set(paare.map((p) => p[1]));
  return { kommt: b.filter((_, j) => !bleibtB.has(j)), geht: a.filter((_, i) => !bleibtA.has(i)), ganz: false };
}

const DAEMM = /dämm|polystyrol|styropor|steinwolle|glaswolle|mineralwolle|mineralfaser|holzfaser|\b(EPS|XPS|PUR|PIR|MW)\b/i;
const FASSADE: [RegExp, Schichtart, string][] = [[/mineral|steinwolle|glaswolle|\bMW\b/i, 'wdvs_daemmung', 'mineralwolle'], [/.*/, 'wdvs_daemmung', 'eps']];
/** Der Rückbau der Schichten, die gehen, je m². An einer Außenwand liegt vor dem Kern ein Wärmedämmverbundsystem oder Außenputz – der Baukasten hat dafür eigene Varianten;
 *  was dahinter liegt, und jedes andere Bauteil, wie beim Abbruch. */
export function wechselRueckbau(b: Werte, von: Vergleichsaufbau, w: Bauteilwechsel, vorlagen: (VorlageDaten & { code: string })[], befund?: Befundfrage<Lage>): Leistungsschicht[] {
  if (!w.geht.length) return w.ganz && !von.schichten.length ? [{ stelle: 'ganz', text: `Rückbau: ${von.name}`, teile: [] }] : [];
  const uebrig = vorlagen.filter((v) => v.code !== VORLAGE_FASSADE), folge = geordnet(von), erster = folge.findIndex((s) => !w.geht.includes(s)), aussen = b.art === 'aussenwand' && !w.ganz ? folge.slice(0, erster) : [], rest = w.geht.filter((s) => !aussen.includes(s));
  const wdvs = aussen.some((s) => DAEMM.test(String(s.werte.material ?? ''))), lagen = aussen.map((s, i): Lage & { d?: number } => { const t = String(s.werte.material ?? '').trim(), d = Number(s.werte.dicke) || 0, f = DAEMM.test(t) && !/putz/i.test(t) ? FASSADE.find(([rx]) => rx.test(t)) : undefined;
    return { id: `aussen${i}`, name: t, text: t, teile: [], schicht: true, ...(f ? { art: f[1], material: f[2] } : /putz/i.test(t) ? { art: wdvs ? 'wdvs_putz' as const : 'aussenputz' as const } : {}), ...(d ? { d: d / 100 } : {}) }; });
  const r = rueckbauJeLage([...vorlagen.filter((v) => v.code === VORLAGE_FASSADE), ...uebrig], lagen, befund);
  return [...r.teile.map((x) => ({ stelle: x.lage.id, text: `Rückbau: ${x.lage.text} (${x.variante})`, teile: x.teile })), ...[...r.ohneVariante, ...r.ohneVorlage].map((l) => ({ stelle: l.id, text: `Rückbau: ${l.text}`, teile: [] })), ...(rest.length ? abbruchVon(b, rest, uebrig, befund) : [])];
}
/** Was herzustellen ist, je m²: die neuen Schichten mit ihren Positionen. Eine Schicht ohne Position steht auch da – sonst fehlte sie in den Kosten, ohne dass es jemand sieht. */
export const wechselHerstellen = (w: Bauteilwechsel): Leistungsschicht[] => w.kommt.map((s, i) => ({ stelle: `neu${i}`, text: String(s.werte.material ?? '').trim() || 'Schicht', teile: teileLesen(s.werte.teile) }));
/** Wie dick außen vor dem Kern neu gedämmt wird, in cm – daran hängt die Ausladung der Fensterbänke; 0: außen kommt keine Dämmung. */
export function neueAussendaemmung(nach: Vergleichsaufbau, w: Bauteilwechsel): number {
  if (w.ganz) return 0;
  const folge = geordnet(nach), kern = folge.findIndex((s) => !w.kommt.includes(s));
  return folge.slice(0, Math.max(0, kern)).filter((s) => DAEMM.test(String(s.werte.material ?? ''))).reduce((x, s) => x + (Number(s.werte.dicke) || 0), 0);
}
/** Zu welcher Kostengruppe das Neue gehört, wenn das Tragende bleibt: Bekleidung außen oder innen, Beläge – sonst die des Bauteils. */
export function wechselKg(b: Werte, nach: Vergleichsaufbau, w: Bauteilwechsel): string | null {
  if (w.ganz) return null;
  if (b.art === 'aussenwand') { const folge = geordnet(nach), kern = folge.findIndex((s) => !w.kommt.includes(s)); return folge.slice(0, kern).some((s) => w.kommt.includes(s)) ? '335' : '336'; }
  return ({ innenwand: '345', dach: '363', decke: '353', bodenplatte: '324' } as Record<string, string>)[String(b.art ?? '')] ?? null;
}
