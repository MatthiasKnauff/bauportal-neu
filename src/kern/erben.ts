// Erben über Ebenen (z. B. Ausschreibungsdaten: LV ← Projekt ← Büro, wie im bisherigen Bauportal): Ein Feld mit „erbt“ hält am
// Eintrag nur eine Abweichung; leer gilt der Wert der nächsten Ebene, die einen hat. Die Ebenen halten ihn unter praefix + Feldname.
import type { Feld, ObjektModell, Wert, Werte } from './modell';

export const istLeer = (w: Wert | undefined): boolean => w === null || w === undefined || w === '';
/** Der Name, unter dem die Ebenen den Wert eines erbenden Felds halten: praefix + Name, oder erbtVon, wenn er dort anders heißt. */
export const ebenenFeld = (m: ObjektModell, f: Feld): string => f.erbtVon ?? (m.erben?.praefix ?? '') + f.name;

/** Was ein erbendes Feld von den Ebenen bekäme (ohne den eigenen Wert): Wert und Nummer der Ebene. */
export function geerbt(m: ObjektModell, f: Feld, ebenen: (Werte | undefined)[]): { wert: Wert; ebene: number } | undefined {
  if (!f.erbt || !m.erben) return undefined;
  for (let i = 0; i < ebenen.length; i++) {
    const w = ebenen[i]?.[ebenenFeld(m, f)];
    if (!istLeer(w)) return { wert: w!, ebene: i };
  }
  return undefined;
}

/** Die wirksamen Werte: eigene, und wo ein erbendes Feld leer ist, der Wert der Ebene darüber. Herkunft je geerbtem Feld = Nummer der Ebene. */
export function wirksam(m: ObjektModell, werte: Werte, ebenen: (Werte | undefined)[]): { werte: Werte; herkunft: Record<string, number> } {
  const aus: Werte = { ...werte }, herkunft: Record<string, number> = {};
  if (m.erben) for (const f of m.felder) {
    if (!f.erbt || !istLeer(werte[f.name])) continue;
    const g = geerbt(m, f, ebenen);
    if (g) { aus[f.name] = g.wert; herkunft[f.name] = g.ebene; }
  }
  return { werte: aus, herkunft };
}

/** Die Felder, mit denen eine Ebene die Vorgaben hält: die erbenden Felder des Modells unter praefix + Name, in einer Gruppe
 *  (ohne die Felder, die es auf dieser Ebene nicht gibt). Sie erben selbst weiter (Projekt ← Büro: dieselben Namen, Präfix leer),
 *  leer heißt also auch hier: wie darüber. */
/** gruppe: ein Name für alle – oder je Feld (z. B. dieselben Abschnitte wie am LV, 15.12.2026) */
export function vorgabeFelder(m: ObjektModell, gruppe: string | ((f: Feld) => string), ohne: string[] = []): Feld[] {
  const p = m.erben!.praefix;
  return m.felder.filter((f) => f.erbt && !f.erbtVon && !ohne.includes(f.name)).map((f) => {
    const { inListe: _l, spalte: _s, wenn, ...rest } = f;
    return { ...rest, name: p + f.name, gruppe: typeof gruppe === 'string' ? gruppe : gruppe(f), ...(wenn ? { wenn: Object.fromEntries(Object.entries(wenn).map(([k, v]) => [p + k, v])) } : {}) };
  });
}
