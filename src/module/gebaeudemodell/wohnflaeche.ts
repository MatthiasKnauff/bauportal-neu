// Räume aus einer Wohnflächenberechnung (Assistent, Schritt „Räume“ – Entscheidung 21.12.2026: eintippen, Wohnflächenberechnung einlesen,
// PDF-Grundriss nur über die KI-Schicht). Gelesen wird die übliche Liste: Geschoss als Überschrift, darunter „Wohnfläche“ bzw. „Zubehörfläche“,
// dann je Raum entweder eine Zeile mit der Fläche hinten oder der Name, Teilflächen darunter und eine Zeile „Summe“. Reine Rechnung, ohne KI.

export interface RaumAngabe { geschoss: string; name: string; flaeche: number; art: 'wohn' | 'zubehoer' }

const GESCHOSS = /geschoss|^(KG|UG|EG|OG|DG|SB)\b|\b\d+\.\s*OG\b|spitzboden|dachboden|souterrain/i;
const ART = /^(wohn|zubehör|zubehoer|nutz|neben)\S*fläche|^(wohn|zubehör|zubehoer|nutz|neben)\S*flaeche/i;
const ENDE = /^(gesamtsumme|total|wohn-?\s*nutzfläche)/i;
const zahlVon = (t: string): number | null => { const s = t.trim().replace(/\s/g, ''); if (!/^-?\d+([.,]\d+)?$/.test(s)) return null; return Number(s.replace(',', '.')); };

/** Zeilen (wie aus kern/tabellendatei) → Räume; derselbe Raum in einem Geschoss mehrmals (Teilflächen in eigenen Zeilen): zusammengezählt. */
export function wohnflaechenLesen(zeilen: string[][]): RaumAngabe[] {
  const aus: RaumAngabe[] = [];
  let geschoss = '', art: RaumAngabe['art'] = 'wohn', offen: { name: string; teile: number; summe: number | null } | null = null, begonnen = false;
  const dazu = (name: string, flaeche: number) => {
    if (!(flaeche > 0)) return;
    const da = aus.find((r) => r.geschoss === geschoss && r.name.toLowerCase() === name.toLowerCase());
    if (da) da.flaeche = Math.round((da.flaeche + flaeche) * 100) / 100; else aus.push({ geschoss, name, flaeche: Math.round(flaeche * 100) / 100, art });
  };
  const schliessen = () => { if (offen) dazu(offen.name, offen.summe ?? offen.teile); offen = null; };
  for (const z of zeilen) {
    const c = z.map((x) => String(x ?? '').trim()), erste = c[0] ?? '', zahlen = c.slice(1).map(zahlVon).filter((x): x is number => x !== null);
    const letzte = zahlen.length ? zahlen[zahlen.length - 1]! : null, nurErste = !!erste && c.slice(1).every((x) => !x);
    if (ENDE.test(erste)) { schliessen(); break; }
    if (/^bezeichnung$/i.test(erste)) { begonnen = true; continue; }
    if (nurErste && GESCHOSS.test(erste)) { schliessen(); geschoss = erste; art = 'wohn'; begonnen = true; continue; }
    if (!begonnen) continue;
    if (/^summe/i.test(erste)) { schliessen(); continue; }
    if (nurErste && ART.test(erste)) { schliessen(); art = /^(wohn)/i.test(erste) ? 'wohn' : 'zubehoer'; continue; }
    if (nurErste) { schliessen(); offen = { name: erste, teile: 0, summe: null }; continue; }
    if (!erste && c.some((x) => /^summe$/i.test(x))) { if (offen && letzte !== null) offen.summe = letzte; continue; }
    if (!erste) { if (offen && letzte !== null) offen.teile += letzte; continue; }
    if (letzte !== null) { schliessen(); dazu(erste, letzte); }
  }
  schliessen();
  return aus;
}

/** Ebene eines Geschosses nach seinem Namen (KG −1, EG 0, 1. OG 1 …, DG über dem obersten Vollgeschoss) – null, wenn unklar. */
export function ebeneVon(name: string, oberstes: number): number | null {
  const t = name.toLowerCase();
  if (/keller|^kg\b|^ug\b|untergeschoss|souterrain/.test(t)) return -1;
  if (/erdgeschoss|^eg\b/.test(t)) return 0;
  if (/spitzboden|dachboden|^sb\b/.test(t)) return oberstes + 1;
  if (/dachgeschoss|^dg\b/.test(t)) return oberstes;
  const n = /(\d+)\s*\.?\s*(og|obergeschoss)/.exec(t); if (n) return Number(n[1]);
  if (/obergeschoss|^og\b/.test(t)) return 1;
  return null;
}
