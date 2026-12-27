// Räume aus einer Wohnflächenberechnung – ein Eingang ins Gebäudemodell (Plan-Dokument: „Räume mit Flächen, Stufe B, mit der Datei als Quelle“).
// Gelesen wird die übliche Liste: Geschoss als Überschrift, darunter „Wohnfläche“ bzw. „Zubehörfläche“,
// dann je Raum entweder eine Zeile mit der Fläche hinten oder der Name, Teilflächen darunter und eine Zeile „Summe“. Reine Rechnung, ohne KI.
import type { Werte } from '../../kern/modell';
import { nackt } from '../gebaeudewissen/unterlagen';

/** `flaeche`: was die Datei als Ergebnis nennt, meist die Fläche nach WoFlV; `grund`: die Grundfläche, wenn sie eine eigene Spalte dafür hat – unter
 *  Dachschrägen und auf Balkonen ist sie größer, und der Boden eines Raums hat sie. */
export interface RaumAngabe { geschoss: string; name: string; flaeche: number; grund?: number; art: 'wohn' | 'zubehoer' }

const GESCHOSS = /geschoss|^(KG|UG|EG|OG|DG|SB)\b|\b\d+\.\s*OG\b|spitzboden|dachboden|souterrain/i;
const ART = /^(wohn|zubehör|zubehoer|nutz|neben)\S*fläche|^(wohn|zubehör|zubehoer|nutz|neben)\S*flaeche/i;
const ENDE = /^(gesamtsumme|total|wohn-?\s*nutzfläche)/i;
const zahlVon = (t: string): number | null => { const s = t.trim().replace(/\s/g, ''); if (!/^-?\d+([.,]\d+)?$/.test(s)) return null; return Number(s.replace(',', '.')); };

/** Zeilen (wie aus kern/tabellendatei) → Räume; derselbe Raum in einem Geschoss mehrmals (Teilflächen in eigenen Zeilen): zusammengezählt. */
export function wohnflaechenLesen(zeilen: string[][]): RaumAngabe[] {
  const aus: RaumAngabe[] = [];
  let geschoss = '', art: RaumAngabe['art'] = 'wohn', offen: { name: string; teile: number; summe: number | null } | null = null, begonnen = false;
  let spalteGrund = -1;   // die Spalte „Grundfläche“, wenn die Kopfzeile eine nennt
  const rund = (x: number) => Math.round(x * 100) / 100;
  const dazu = (name: string, flaeche: number, grund?: number) => {
    if (!(flaeche > 0)) return;
    const da = aus.find((r) => r.geschoss === geschoss && r.name.toLowerCase() === name.toLowerCase());
    if (da) { da.flaeche = rund(da.flaeche + flaeche); if (da.grund != null && grund) da.grund = rund(da.grund + grund); } else aus.push({ geschoss, name, flaeche: rund(flaeche), ...(grund ? { grund: rund(grund) } : {}), art });
  };
  const schliessen = () => { if (offen) dazu(offen.name, offen.summe ?? offen.teile); offen = null; };
  for (const z of zeilen) {
    const c = z.map((x) => String(x ?? '').trim()), erste = c[0] ?? '', zahlen = c.slice(1).map(zahlVon).filter((x): x is number => x !== null);
    const letzte = zahlen.length ? zahlen[zahlen.length - 1]! : null, nurErste = !!erste && c.slice(1).every((x) => !x);
    if (ENDE.test(erste)) { schliessen(); break; }
    if (/^bezeichnung$/i.test(erste)) { begonnen = true; spalteGrund = c.findIndex((x) => /^grundfläche/i.test(x)); continue; }
    if (nurErste && GESCHOSS.test(erste)) { schliessen(); geschoss = erste; art = 'wohn'; begonnen = true; continue; }
    if (!begonnen) continue;
    if (/^summe/i.test(erste)) { schliessen(); continue; }
    if (nurErste && ART.test(erste)) { schliessen(); art = /^(wohn)/i.test(erste) ? 'wohn' : 'zubehoer'; continue; }
    if (nurErste) { schliessen(); offen = { name: erste, teile: 0, summe: null }; continue; }
    if (!erste && c.some((x) => /^summe$/i.test(x))) { if (offen && letzte !== null) offen.summe = letzte; continue; }
    if (!erste) { if (offen && letzte !== null) offen.teile += letzte; continue; }
    if (letzte !== null) { schliessen(); dazu(erste, letzte, spalteGrund > 0 ? zahlVon(c[spalteGrund] ?? '') ?? undefined : undefined); }
  }
  schliessen();
  return aus;
}

/** Die Räume, die die KI in einem Grundriss oder einer Wohnflächenberechnung gefunden hat (KI-Schicht), geprüft: Es zählt nur ein Raum, dessen Name und dessen
 *  Fläche so in der Datei stehen. Räume gleichen Namens in einem Geschoss (Zimmer, Bad je Wohnung) bleiben einzeln und bekommen eine Nummer. Nennt die Datei zu
 *  einem Raum kein Geschoss, bleibt es leer – gefragt wird im Fenster. */
export function raeumePruefen(antworten: unknown[], datei: string): { raeume: RaumAngabe[]; verworfen: number } {
  const text = nackt(datei), zahlen = new Set((datei.match(/\d+(?:[.,]\d+)?/g) ?? []).map((z) => Number(z.replace(',', '.')))), aus: RaumAngabe[] = [], je = new Map<string, number>(); let verworfen = 0;
  const zahl = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' ? zahlVon(x) ?? NaN : NaN), steht = (x: number) => x >= 0.3 && x <= 5000 && zahlen.has(x);
  for (const x of antworten.flatMap((a) => { const l = (a as { raeume?: unknown } | null)?.raeume; return Array.isArray(l) ? l as Record<string, unknown>[] : []; })) {
    const satz = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), name = satz(x?.name), flaeche = zahl(x?.flaeche), grund = zahl(x?.grundflaeche), g = satz(x?.geschoss);
    if (!nackt(name) || !text.includes(nackt(name)) || !steht(flaeche)) { verworfen++; continue; }
    const geschoss = g && text.includes(nackt(g)) ? g : '', k = `${geschoss}\u0000${name}`.toLowerCase(), n = (je.get(k) ?? 0) + 1; je.set(k, n);
    aus.push({ geschoss, name: n > 1 ? `${name} ${n}` : name, flaeche, ...(grund !== flaeche && steht(grund) ? { grund } : {}), art: 'wohn' });
  }
  return { raeume: aus, verworfen };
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
/** Die Ebene eines Geschosses im Gebäudemodell: eingetragen, sonst aus seiner Bezeichnung – null, wenn beides sie nicht sagt.
 *  `unterDach`: die Ebene, auf der ein Dachgeschoss läge; ohne sie bleibt ein „Dachgeschoss“ ohne eingetragene Ebene offen. */
export function geschossEbene(w: Werte, unterDach = NaN): number | null {
  const e = w.ebene != null && w.ebene !== '' ? Number(w.ebene) : ebeneVon(String(w.name ?? ''), unterDach);
  return e != null && Number.isFinite(e) ? e : null;
}

export interface GeschossDa { id: string; name: string; ebene: number | null }
/** `flaeche` und `da`: was für den Zustand gilt, für den die Datei eingelesen wird – ein Raum, den es bisher nur geplant gibt, ist im Bestand nicht da. */
export interface RaumDa { id: string; name: string; geschoss: string; flaeche: number | null; da: boolean }
/** Was aus einer Angabe der Datei im Gebäudemodell wird: ein neuer Raum, eine andere Fläche – oder sie steht schon so da. `geschoss`: das vorhandene
 *  Geschoss; sonst entsteht das mit dem Namen der Datei. `dazu`: Den Raum gibt es schon, aber noch nicht in diesem Zustand. */
export interface RaumPlan { angabe: RaumAngabe; geschoss: string | null; raum: string | null; bisher: number | null; tun: 'neu' | 'dazu' | 'aendern' | 'gleich' }
/** Die Räume der Datei neben dem Gebäudemodell: ein Geschoss findet sich über seinen Namen, sonst über die Ebene; ein Raum über seinen Namen im Geschoss. */
export function wohnflaechenPlan(datei: RaumAngabe[], geschosse: GeschossDa[], raeume: RaumDa[]): RaumPlan[] {
  const klein = (t: string) => t.trim().toLowerCase(), oberstes = Math.max(0, ...geschosse.map((g) => g.ebene ?? 0), ...datei.map((r) => { const e = ebeneVon(r.geschoss, 0); return e ?? 0; }));
  const geschossVon = (name: string) => { const e = ebeneVon(name, oberstes); return (geschosse.find((g) => klein(g.name) === klein(name)) ?? (e === null ? undefined : geschosse.find((g) => g.ebene === e)))?.id ?? null; };
  return datei.map((angabe): RaumPlan => {
    const geschoss = geschossVon(angabe.geschoss), da = geschoss ? raeume.find((r) => r.geschoss === geschoss && klein(r.name) === klein(angabe.name)) : undefined, flaeche = angabe.grund ?? angabe.flaeche;
    return { angabe, geschoss, raum: da?.id ?? null, bisher: da?.flaeche ?? null, tun: !da ? 'neu' : !da.da ? 'dazu' : da.flaeche != null && Math.abs(da.flaeche - flaeche) < 0.005 ? 'gleich' : 'aendern' };
  });
}
