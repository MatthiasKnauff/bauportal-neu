// Ratschläge der Prüf-KI aus einem Text (Antwort einer Chat-KI, die nichts schicken kann): eine JSON-Liste
// [{ titel, text, baustein, regel }] irgendwo im Text (auch in einem ```json-Block) – sonst je Absatz ein Ratschlag
// (erste Zeile Titel, der Rest Begründung). Reine Rechnung.
export type Rohrat = { titel: string; text: string; baustein: string; regel: string };
const s = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim());

export function ratschlaegeAusText(t: string): Rohrat[] {
  // die Liste beginnt an einer der „[“ (davor kann Text mit Klammern stehen) und endet an der letzten „]“
  const b = t.lastIndexOf(']');
  for (let a = t.indexOf('['), n = 0; a >= 0 && a < b && n < 50; a = t.indexOf('[', a + 1), n++) {
    let l: unknown;
    try { l = JSON.parse(t.slice(a, b + 1)); } catch { continue; }
    if (!Array.isArray(l)) continue;
    const aus = l.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => ({ titel: s(x.titel ?? x.title), text: s(x.text ?? x.begruendung ?? x.description), baustein: s(x.baustein ?? x.datei ?? x.file), regel: s(x.regel ?? x.rule) }))
      .filter((x) => x.titel);
    if (aus.length) return aus;
  }
  return t.split(/\n\s*\n/).map((p) => p.trim().replace(/^[-*•\d.)\s]+/, '')).filter(Boolean).map((p) => {
    const [kopf, ...rest] = p.split('\n');
    return { titel: kopf!.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim(), text: rest.join('\n').trim(), baustein: '', regel: '' };
  }).filter((x) => x.titel);
}
