// ORCA AVA → LV (Wunsch 08.12.2026): Die Projektdatei von ORCA (.ava, eine Access-Datenbank) wird nur gelesen, nie gespeichert. Daraus wird
// je Gewerk (ORCA: LV) der Baum aus Titeln, Positionen und Hinweistexten mit Langtext und Menge – und je Angebot (Bieter:in) die Einheitspreise.
// Im LV erscheint das als Quelle im Reiter „Kataloge“ (ui/kopierquelle.tsx); ein Preis eines Angebots wird beim Übernehmen der Schätzpreis.
// Gelesen wird die Datei auf dem Server (server/orca.ts) – hier nur das Umsetzen der Tabellen, ohne Datei (prüfbar).

import { angebotsPreis } from './kopierquelle';
/** Zeile der ORCA-Tabelle „LV“ (der Baum: Art 0 Wurzel, 1 Gewerk, 2… Titel, P Position, T Text). */
export interface OrcaLvZeile { id: number; idParent: number; Nr: number; Level: number; OZ: string | null; Art: string | null; Bez: string | null; LTextID: number | null; Menge: number | null; Eh: string | null; PosArt1: number | null; PosArt2: number | null }
/** Zeile der ORCA-Tabelle „EPreise“: je Position bzw. Gewerk und Bieter (Nr > 0) der Preis; am Gewerk Name (Bem), Datum, Summe, Flags (8 = günstigstes). */
export interface OrcaPreis { IDParent: number; Nr: number; Bem: string | null; Datum: Date | string | null; Flags: number | null; EP: string | number | null; GP: string | number | null; Deleted?: boolean }

export interface OrcaBieter { nr: number; name: string; datum: string; summe: number; guenstig: boolean }
export interface OrcaZeile { id: string; oz: string; ozOrca: string; art: 'titel' | 'normal' | 'bedarf' | 'hinweis'; kurztext: string; langtext: string; menge: number | null; einheit: string; preise: Record<number, number> }
export interface OrcaGewerk { id: string; oz: string; name: string; bieter: OrcaBieter[]; zeilen: OrcaZeile[] }
export interface OrcaProjekt { name: string; gewerke: OrcaGewerk[] }

/** Langtext aus dem Feld „LT“ der Tabelle „Texte“: ab Byte 14 die Zahl der Zeichen (16 Bit), ab Byte 16 die Art der Zeichen – 2: UTF-16,
 *  0: ein Byte je Zeichen (Windows-1252) –, ab Byte 18 der Text (\n Absatz, \x0b Zeilenumbruch, Tabulatoren als Abstand). Die Art stand
 *  vorher nicht in der Rechnung: Texte mit einem Byte je Zeichen wurden als UTF-16 gelesen, daraus wurde Zeichensalat mit Nullzeichen, den die
 *  Datenbank ablehnt (Fehler 15.12.2026, großes LV aus ORCA). Ohne den Vorspann (erste Bytes B1 04) steht der Text gleich da (Windows-1252).
 *  \x1f ist ein weicher Trennstrich (fällt weg), \x01 die Stelle eines eingebetteten Objekts (Bild, Tabelle – fällt weg). */
export function orcaText(b: Uint8Array | null | undefined): string {
  if (!b?.length) return '';
  let s: string;
  if (b.length >= 18 && b[0] === 0xb1 && b[1] === 0x04) {
    const n = b[14]! | (b[15]! << 8), breit = (b[16]! | (b[17]! << 8)) === 2;
    if (18 + (breit ? 2 : 1) * n > b.length) return '';
    s = breit ? new TextDecoder('utf-16le').decode(b.subarray(18, 18 + 2 * n)) : new TextDecoder('windows-1252').decode(b.subarray(18, 18 + n));
  } else if (!b.includes(0)) s = new TextDecoder('windows-1252').decode(b);
  else return '';
  return s.replace(/[\x1f\x01]/g, '').replace(/\x0b/g, '\n').replace(/\r\n?/g, '\n').replace(/[ \t]*\t[ \t]*/g, ' ').split('\n').map((z) => z.trimEnd()).join('\n').trim();
}

const zahl = (v: unknown): number | null => { const x = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')); return v == null || v === '' || !Number.isFinite(x) ? null : x; };
const tag = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' ? v.slice(0, 10) : '');

/** Die Tabellen „LV“, „EPreise“ und die Langtexte (Kennung → Text) als Gewerke mit Bieter:innen und Zeilen.
 *  Ordnung wie in ORCA (Nr je Ebene); die OZ im Baum ist eine laufende, nur für die Gliederung (die von ORCA steht in ozOrca). */
export function orcaUmsetzen(lv: OrcaLvZeile[], preise: OrcaPreis[], texte: Map<number, string>, name = ''): OrcaProjekt {
  const kinder = new Map<number, OrcaLvZeile[]>();
  for (const z of lv) { const l = kinder.get(z.idParent) ?? []; l.push(z); kinder.set(z.idParent, l); }
  for (const l of kinder.values()) l.sort((a, b) => a.Nr - b.Nr || a.id - b.id);
  const je = new Map<number, OrcaPreis[]>();
  for (const p of preise) if (p.Nr > 0 && !p.Deleted) { const l = je.get(p.IDParent) ?? []; l.push(p); je.set(p.IDParent, l); }
  const gewerke: OrcaGewerk[] = [];
  for (const g of lv.filter((z) => z.Art === '1').sort((a, b) => a.Nr - b.Nr || a.id - b.id)) {
    const bieter = (je.get(g.id) ?? []).filter((p) => (p.Bem ?? '').trim()).sort((a, b) => a.Nr - b.Nr)
      .map((p) => ({ nr: p.Nr, name: String(p.Bem).trim(), datum: tag(p.Datum), summe: zahl(p.GP) ?? 0, guenstig: ((p.Flags ?? 0) & 8) === 8 }));
    const nummern = new Set(bieter.map((b) => b.nr));
    const zeilen: OrcaZeile[] = [];
    const gehen = (eltern: number, vorn: string) => (kinder.get(eltern) ?? []).forEach((z, i) => {
      const oz = `${vorn}${vorn ? '.' : ''}${String(i + 1).padStart(4, '0')}`, titel = z.Art !== 'P' && z.Art !== 'T';
      const lang = z.LTextID ? texte.get(z.LTextID) ?? '' : '';
      const art: OrcaZeile['art'] = titel ? 'titel' : z.Art === 'T' || z.PosArt1 === 4 ? 'hinweis' : z.PosArt2 === -1 ? 'bedarf' : 'normal';
      const p: Record<number, number> = {};
      for (const x of je.get(z.id) ?? []) { const ep = zahl(x.EP); if (nummern.has(x.Nr) && ep != null) p[x.Nr] = ep; }
      zeilen.push({ id: `orca:${z.id}`, oz, ozOrca: String(z.OZ ?? '').trim(), art, kurztext: String(z.Bez ?? '').trim() || lang.split('\n')[0]!.slice(0, 110), langtext: titel ? '' : lang,
        menge: art === 'titel' || art === 'hinweis' ? null : zahl(z.Menge), einheit: art === 'titel' || art === 'hinweis' ? '' : String(z.Eh ?? '').trim(), preise: art === 'normal' || art === 'bedarf' ? p : {} });
      if (titel) gehen(z.id, oz);
    });
    gehen(g.id, '');
    gewerke.push({ id: `orca:${g.id}`, oz: String(g.OZ ?? '').trim(), name: String(g.Bez ?? '').trim() || 'Gewerk', bieter, zeilen });
  }
  return { name, gewerke };
}

/** Preis einer Zeile nach der Wahl: eine Bieter-Nr., „mittel“ (Mittel der Angebote mit Preis) oder „aus“ (ohne Preis). */
export const orcaPreis = (z: OrcaZeile, wahl: number | 'mittel' | 'aus'): number | null => angebotsPreis(z.preise, wahl);
