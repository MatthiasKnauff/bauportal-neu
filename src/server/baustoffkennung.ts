// Baustoffe des Katalogs nach ihrer Kennung („bs-beton_stb1“) – für die Schichten, die aus einer Baukasten-Vorlage entstehen (21.12.2026).
type Abfrage = { query: (sql: string, werte?: unknown[]) => Promise<{ rows: { id: string; kennung: string }[] }> };
export async function baustoffNachKennung(c: Abfrage): Promise<(kennung: string) => string | null> {
  const m = new Map((await c.query("select id, kennung from o_baustoff where not geloescht and kennung <> ''")).rows.map((r) => [String(r.kennung), String(r.id)]));
  return (k) => m.get(k) ?? null;
}
