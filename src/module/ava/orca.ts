// ORCA AVA → LV (Wunsch 08.12.2026): Die Projektdatei von ORCA (.ava, eine Access-Datenbank) wird nur gelesen, nie gespeichert. Daraus wird
// je Gewerk (ORCA: LV) der Baum aus Titeln, Positionen und Hinweistexten mit Langtext und Menge – und je Angebot (Bieter:in) die Einheitspreise.
// Im LV erscheint das als Quelle im Reiter „Kataloge“ (ui/kopierquelle.tsx); ein Preis eines Angebots wird beim Übernehmen der Schätzpreis.
// Gelesen wird die Datei auf dem Server (server/orca.ts) – hier nur das Umsetzen der Tabellen, ohne Datei (prüfbar).

import { angebotsPreis } from './kopierquelle';
/** Zeile der ORCA-Tabelle „LV“ (der Baum: Art 0 Wurzel, 1 Gewerk, 2… Titel, P Position, T Text). */
export interface OrcaLvZeile { id: number; idParent: number; Nr: number; Level: number; OZ: string | null; Art: string | null; Bez: string | null; LTextID: number | null; Menge: number | null; Eh: string | null; PosArt1: number | null; PosArt2: number | null }
/** Zeile der ORCA-Tabelle „EPreise“: je Position bzw. Gewerk und Bieter (Nr > 0) der Preis; am Gewerk Name (Bem), Datum, Summe, Flags (8 = günstigstes). */
export interface OrcaPreis { IDParent: number; Nr: number; Bem: string | null; Datum: Date | string | null; Flags: number | null; EP: string | number | null; GP: string | number | null; Deleted?: boolean }

/** Zeile der ORCA-Tabelle „Auf“ (Aufträge als Baum wie „LV“; idLV: das ausgeschriebene Gewerk; VMenge/VEP Auftragsmenge und -preis;
 *  Flags & 4 = Nachtragsposition, ihr Nachtrag ist der nächste Titel darüber mit „Nachtrag“ im Namen). */
export interface OrcaAufZeile { id: number; idParent: number; Nr: number; Level: number; OZ: string | null; Art: string | null; Bez: string | null; LTextID: number | null; VMenge: number | null; VEP: string | number | null; Eh: string | null; Flags: number | null; idLV: number | null }
/** Ein Nachtrag des Auftrags zu einem Gewerk (16.12.2026): Titel und Positionen mit Auftragsmenge und -preis. */
export interface OrcaNachtrag { titel: string; zeilen: { kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null }[] }
export interface OrcaBieter { nr: number; name: string; datum: string; summe: number; guenstig: boolean }
export interface OrcaZeile { id: string; oz: string; ozOrca: string; art: 'titel' | 'normal' | 'bedarf' | 'hinweis'; kurztext: string; langtext: string; menge: number | null; einheit: string; preise: Record<number, number> }
export interface OrcaGewerk { id: string; oz: string; name: string; bieter: OrcaBieter[]; zeilen: OrcaZeile[]; nachtraege?: OrcaNachtrag[] }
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

/** Zeilen einer ORCA-Tabelle nach ihrem Eltern-Eintrag, in der Ordnung von ORCA (Nr je Ebene). */
function kinderVon<Z extends { id: number; idParent: number; Nr: number }>(zeilen: Z[]): Map<number, Z[]> {
  const kinder = new Map<number, Z[]>();
  for (const z of zeilen) { const l = kinder.get(z.idParent) ?? []; l.push(z); kinder.set(z.idParent, l); }
  for (const l of kinder.values()) l.sort((a, b) => a.Nr - b.Nr || a.id - b.id);
  return kinder;
}

/** Die Tabellen „LV“, „EPreise“ und die Langtexte (Kennung → Text) als Gewerke mit Bieter:innen und Zeilen.
 *  Ordnung wie in ORCA (Nr je Ebene); die OZ im Baum ist eine laufende, nur für die Gliederung (die von ORCA steht in ozOrca). */
export function orcaUmsetzen(lv: OrcaLvZeile[], preise: OrcaPreis[], texte: Map<number, string>, name = '', auf: OrcaAufZeile[] = []): OrcaProjekt {
  const kinder = kinderVon(lv);
  const je = new Map<number, OrcaPreis[]>();
  for (const p of preise) if (p.Nr > 0 && !p.Deleted) { const l = je.get(p.IDParent) ?? []; l.push(p); je.set(p.IDParent, l); }
  const gewerke: OrcaGewerk[] = [];
  for (const g of lv.filter((z) => z.Art === '1').sort((a, b) => a.Nr - b.Nr || a.id - b.id)) {
    const bieter = (je.get(g.id) ?? []).filter((p) => (p.Bem ?? '').trim()).sort((a, b) => a.Nr - b.Nr)
      .map((p) => ({ nr: p.Nr, name: String(p.Bem).trim(), datum: tag(p.Datum), summe: zahl(p.GP) ?? 0, guenstig: ((p.Flags ?? 0) & 8) === 8 }));
    const nummern = new Set(bieter.map((b) => b.nr));
    const zeilen: OrcaZeile[] = [];
    // wie GAEB (Entscheidung 16.12.2026): auf einer Ebene stehen Hinweise und Positionen vor den Untertiteln – ORCA mischt sie, dann gäbe es
    // beim Ziehen Stellen ohne Ziel (ein Hinweis zwischen zwei Untertiteln landete im Gliederungspunkt darüber)
    const istBlatt = (z: OrcaLvZeile) => z.Art === 'P' || z.Art === 'T';
    const geordnet = (l: OrcaLvZeile[]) => [...l.filter(istBlatt), ...l.filter((z) => !istBlatt(z))];
    // Hinweise ohne eigene Nummer (16.12.2026): überzählt, OZ der Zeile davor mit Buchstaben (wie hinweisEinordnen im LV-Baum)
    const gehen = (eltern: number, vorn: string) => { let n = 0, anker = vorn ? `${vorn}.0` : '0', k = 0; geordnet(kinder.get(eltern) ?? []).forEach((z) => {
      const titel = !istBlatt(z), lang = z.LTextID ? texte.get(z.LTextID) ?? '' : '';
      const art: OrcaZeile['art'] = titel ? 'titel' : z.Art === 'T' || z.PosArt1 === 4 ? 'hinweis' : z.PosArt2 === -1 ? 'bedarf' : 'normal';
      const kurzVorab = String(z.Bez ?? '').trim() || lang.trim();
      if (art === 'hinweis' && !kurzVorab) return;
      const oz = art === 'hinweis' ? anker + '~' + 'z'.repeat(Math.floor(k / 25)) + String.fromCharCode(97 + (k++ % 25)) : `${vorn}${vorn ? '.' : ''}${String(++n).padStart(4, '0')}`;
      if (art !== 'hinweis' && !titel) { anker = oz; k = 0; }
      const p: Record<number, number> = {};
      for (const x of je.get(z.id) ?? []) { const ep = zahl(x.EP); if (nummern.has(x.Nr) && ep != null) p[x.Nr] = ep; }
      // Kurztext: die Bezeichnung, sonst die erste nicht leere Zeile des Langtexts (16.12.2026: vorher die erste Zeile, auch wenn sie leer war –
      // der Server lehnte die Position ab). Ganz leere Hinweiszeilen (Abstand in ORCA) kommen nicht mit; eine Position ohne jeden Text heißt nach ihrer OZ.
      const kurz = String(z.Bez ?? '').trim() || (lang.split('\n').find((l) => l.trim()) ?? '').trim().slice(0, 110);
      zeilen.push({ id: `orca:${z.id}`, oz, ozOrca: String(z.OZ ?? '').trim(), art, kurztext: kurz || `${titel ? 'Titel' : 'Position'} ${String(z.OZ ?? '').trim() || oz} (ohne Text in ORCA)`, langtext: titel ? '' : lang,
        menge: art === 'titel' || art === 'hinweis' ? null : zahl(z.Menge), einheit: art === 'titel' || art === 'hinweis' ? '' : String(z.Eh ?? '').trim(), preise: art === 'normal' || art === 'bedarf' ? p : {} });
      if (titel) gehen(z.id, oz);
    }); };
    gehen(g.id, '');
    const nt = orcaNachtraege(auf, g.id, texte);
    gewerke.push({ id: `orca:${g.id}`, oz: String(g.OZ ?? '').trim(), name: String(g.Bez ?? '').trim() || 'Gewerk', bieter, zeilen, ...(nt.length ? { nachtraege: nt } : {}) });
  }
  return { name, gewerke };
}

/** Preis einer Zeile nach der Wahl: eine Bieter-Nr., „mittel“ (Mittel der Angebote mit Preis) oder „aus“ (ohne Preis). */
export const orcaPreis = (z: OrcaZeile, wahl: number | 'mittel' | 'aus'): number | null => angebotsPreis(z.preise, wahl);

/** Die Nachträge der Aufträge zu einem Gewerk (idLV): Nachtragspositionen (Flags & 4), gruppiert nach dem nächsten Titel darüber mit
 *  „Nachtrag“ im Namen (ohne einen solchen: „Nachtrag“), in der Reihenfolge wie in ORCA. */
export function orcaNachtraege(auf: OrcaAufZeile[], gewerk: number, texte: Map<number, string>): OrcaNachtrag[] {
  const kinder = kinderVon(auf);
  const aus = new Map<string, OrcaNachtrag>();
  const gehen = (eltern: number, nt: string) => (kinder.get(eltern) ?? []).forEach((z) => {
    const bez = String(z.Bez ?? '').trim();
    if (z.Art !== 'P' && z.Art !== 'T') { gehen(z.id, nt || (/nachtrag/i.test(bez) ? bez : '')); return; }
    if (z.Art !== 'P' || ((z.Flags ?? 0) & 4) !== 4) return;
    const titel = nt || 'Nachtrag', lang = z.LTextID ? texte.get(z.LTextID) ?? '' : '';
    const n = aus.get(titel) ?? aus.set(titel, { titel, zeilen: [] }).get(titel)!;
    n.zeilen.push({ kurztext: bez || (lang.split('\n').find((l) => l.trim()) ?? '').trim().slice(0, 110) || `Position ${String(z.OZ ?? '').trim()} (ohne Text in ORCA)`,
      langtext: lang, menge: zahl(z.VMenge), einheit: String(z.Eh ?? '').trim(), ep: zahl(z.VEP) });
  });
  for (const a of auf.filter((x) => x.Level === 1 && x.idLV === gewerk).sort((x, y) => x.Nr - y.Nr || x.id - y.id)) gehen(a.id, '');
  return [...aus.values()];
}
