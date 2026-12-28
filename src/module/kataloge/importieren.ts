// Kataloge einlesen (wie bisher in den Katalogen „Import“): eine GAEB-Datei (X81–X86, z. B. ein sirAdos-Export), ein LV der
// Ausschreibung oder eine sirAdos-Katalogdatei (*.ava) wird ein eigener Katalog des Büros – je Katalog ein Name, darunter
// Leistungsbereich (oberster Titel) und Gruppe (die Titel darunter). Die Einträge liegen wie die Positionsdatenbank nur am Server
// (Nachschlag „importposition“) und gehen über die Kopierquelle ins LV. Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { rund2 } from '../../kern/werttext';

/** Eine Zeile in Katalog-Reihenfolge: Titel (mit Ebene, 0 = oberste) oder Position. */
export interface Rohzeile {
  art: 'titel' | 'position'; ebene: number; oz: string; kurz: string; lang?: string; einheit?: string; kg?: string;
  ep_von?: number | null; ep_mittel?: number | null; ep_bis?: number | null;
}

const EINHEIT: Record<string, string> = { m2: 'm²', qm: 'm²', m3: 'm³', cbm: 'm³', lfm: 'm', lfdm: 'm', lm: 'm', stk: 'St', 'st.': 'St', st: 'St', stck: 'St', 'stück': 'St',
  pausch: 'psch', 'psch.': 'psch', pauschal: 'psch', pa: 'psch', std: 'h', 'std.': 'h', wo: 'Wo', to: 't' };
export const einheitLesen = (e: string) => EINHEIT[e.trim().toLowerCase()] ?? e.trim();
const zahl = (x: unknown) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : rund2(Number(x)));

/** Zeilen → Einträge des Nachschlags (Schlüssel „Katalog:Nr.“). Gleiche Nr. bekommen ein ' dahinter (wie bisher). */
export function katalogEintraege(katalog: string, zeilen: Rohzeile[], preisstand = ''): { schluessel: string; werte: Werte }[] {
  const titel: { oz: string; kurz: string }[] = [], codes = new Set<string>(), aus: { schluessel: string; werte: Werte }[] = [];
  for (const z of zeilen) {
    if (z.art === 'titel') { titel.length = Math.min(titel.length, Math.max(0, z.ebene)); titel[Math.max(0, z.ebene)] = { oz: z.oz, kurz: z.kurz }; continue; }
    const pfad = titel.filter(Boolean).map((t) => [t.oz, t.kurz].filter(Boolean).join(' '));
    let code = z.oz.trim() || String(aus.length + 1).padStart(6, '0');
    while (codes.has(code)) code += "'";
    codes.add(code);
    const lang = (z.lang ?? '').trim(), kurz = z.kurz.trim() || lang.split('\n')[0]!.slice(0, 200) || 'Position';
    aus.push({ schluessel: `${katalog}:${code}`, werte: {
      katalog, kennung: `${katalog}:${code}`, bereich: pfad[0] ?? '', gruppe: pfad.slice(1).join(' › '), code, kurz: kurz.slice(0, 300), einheit: einheitLesen(z.einheit ?? ''),
      kg: String(z.kg ?? '').replace(/\D/g, '').slice(0, 3), langtext: lang !== kurz ? lang.slice(0, 20000) : '',
      ep_von: zahl(z.ep_von), ep_mittel: zahl(z.ep_mittel), ep_bis: zahl(z.ep_bis), preisstand } });
  }
  return aus;
}

/** Ebene eines Titels aus der OZ („01“ → 0, „01.02“ → 1). */
const ebeneVon = (oz: string) => Math.max(0, oz.split('.').filter(Boolean).length - 1);

/** GAEB (gelesen mit ava/gaeb.ts) → Zeilen: Titel mit Ebene aus der OZ, Positionen mit Einheitspreis (X84/X86) als Mittel. */
export function ausGaeb(posten: { oz: string; art: string; kurztext: string; langtext: string; einheit: string; ep: number | null }[]): Rohzeile[] {
  return posten.filter((p) => p.art !== 'hinweis' && p.art !== 'vorbemerkung' && p.art !== 'zuschlag').map((p) => (p.art === 'titel'
    ? { art: 'titel', ebene: ebeneVon(p.oz), oz: p.oz, kurz: p.kurztext }
    : { art: 'position', ebene: ebeneVon(p.oz), oz: p.oz, kurz: p.kurztext, lang: p.langtext, einheit: p.einheit, ep_mittel: p.ep }));
}

/** Ein LV der Ausschreibung (Zeilen in LV-Reihenfolge mit Ebene) → Zeilen; Preis = Schätzpreis (EP) der Position. */
export function ausLv(zeilen: { ebene: number; titel: boolean; oz: string; werte: Werte }[]): Rohzeile[] {
  return zeilen.filter((z) => z.titel || ['normal', 'bedarf', 'alternativ', 'pauschal'].includes(String(z.werte.art ?? 'normal'))).map((z) => (z.titel
    ? { art: 'titel', ebene: z.ebene, oz: z.oz, kurz: String(z.werte.kurztext ?? '') }
    : { art: 'position', ebene: z.ebene, oz: z.oz, kurz: String(z.werte.kurztext ?? ''), lang: String(z.werte.langtext ?? ''), einheit: String(z.werte.einheit ?? ''),
      ep_mittel: z.werte.ep == null ? null : Number(z.werte.ep) }));
}

/** Preisstand aus dem Dateinamen (z. B. „…_07-19.ava“ → 2019-07), sonst leer. */
export function standAusName(name: string): string {
  const m = /(?<!\d)(\d{2})-(\d{2})(?:\.\w+)?$/.exec(name);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `20${m[2]}-${m[1]}` : '';
}
