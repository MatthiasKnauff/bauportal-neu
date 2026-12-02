// Filterbedingung (kern/filterbedingung.ts – dieselbe wie in jeder Liste) für große Kataloge am Server: als SQL über die Werte
// der Einträge. Arten „f:<feld>“ wie in der Filterzeile der Tabelle; nur Felder des Katalogs, alles als Parameter.
import type { Bedingung } from '../kern/filterbedingung';

const muster = (t: string) => `%${t.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;

/** SQL-Bedingung (ohne „and“ davor) oder '' ohne Filter. werte: die Parameter der Abfrage, an die angehängt wird. */
export function filterSql(b: Bedingung, felder: Set<string>, werte: unknown[], spalte = 'werte',
  /** abgeleitete Felder, die nicht in den Werten stehen (z. B. „bau“ der Baudaten): SQL-Ausdruck statt werte->>feld */
  eigen?: (feld: string) => string | undefined): string {
  const teile: { sql: string; op: 'und' | 'oder' }[] = [];
  b.gruppen.slice(0, 20).forEach((g, i) => {
    const feld = g.art.startsWith('f:') ? g.art.slice(2) : g.art;
    if (!felder.has(feld)) return;
    const einzeln = g.werte.slice(0, 30).filter((v) => !v.km).map((v) => {
      const x = eigen?.(feld);
      if (!x) werte.push(feld);
      const f = x ? `coalesce(${x}, '')` : `coalesce(${spalte}->>$${werte.length}, '')`;
      werte.push(v.enthaelt ? muster(String(v.w)) : String(v.w));
      const sql = v.enthaelt ? `${f} ilike $${werte.length}` : `lower(${f}) = lower($${werte.length})`;
      return v.nicht ? `not (${sql})` : sql;
    });
    if (einzeln.length) teile.push({ sql: `(${einzeln.join(g.op === 'und' ? ' and ' : ' or ')})`, op: (i ? b.zwischen[i - 1] : 'und') ?? 'und' });
  });
  // von links nach rechts gelesen wie im Bauportal überall: ((A op B) op C) …
  return teile.reduce((s, t, i) => (i ? `(${s} ${t.op === 'oder' ? 'or' : 'and'} ${t.sql})` : t.sql), '');
}

/** Bedingung aus der Adresse lesen – kaputt oder zu groß: keine. */
export function bedingungLesen(text: string | undefined): Bedingung | null {
  if (!text || text.length > 8000) return null;
  try { const b = JSON.parse(text) as Bedingung; return Array.isArray(b?.gruppen) && Array.isArray(b?.zwischen) ? b : null; } catch { return null; }
}
