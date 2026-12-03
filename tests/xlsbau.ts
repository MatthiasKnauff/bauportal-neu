// Erfundene alte Excel-Dateien (.xls, BIFF8 in OLE2) für die Tests – nie echte Listen ins Repo. Formeln als Folge von Kennzeichen
// (umgekehrte polnische Notation): ['zahl', 1296], ['bezug', 'E5'], ['bereich', 'C5:C9'], ['extern', 'F113'], ['op', '+'], ['summe', 1].

export type Kennzeichen = ['zahl', number] | ['bezug', string] | ['bereich', string] | ['extern', string] | ['op', '+' | '-' | '*'] | ['summe', number];
export type XlsZelle = string | number | { formel: Kennzeichen[]; wert: number | null };

const ENDE = 0xfffffffe, FREI = 0xffffffff;
const le = (n: number, bytes: 2 | 4) => { const b = new Uint8Array(bytes), d = new DataView(b.buffer); if (bytes === 2) d.setUint16(0, n, true); else d.setUint32(0, n, true); return b; };
const f64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, n, true); return b; };
const verbinden = (...t: Uint8Array[]) => { const a = new Uint8Array(t.reduce((x, y) => x + y.length, 0)); let o = 0; for (const y of t) { a.set(y, o); o += y.length; } return a; };
const satz = (typ: number, ...d: Uint8Array[]) => { const x = verbinden(...d); return verbinden(le(typ, 2), le(x.length, 2), x); };
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
/** „E19“ → Zeile, Spalte ab 0. */
const a1 = (r: string) => { const m = /^([A-Z]+)(\d+)$/.exec(r)!; let s = 0; for (const c of m[1]!) s = s * 26 + c.charCodeAt(0) - 64; return [Number(m[2]) - 1, s - 1] as const; };
const REL = 0xc000;   // Zeile und Spalte relativ (wie Excel ohne $)

function rgce(k: Kennzeichen[]): Uint8Array {
  return verbinden(...k.map((t): Uint8Array => {
    if (t[0] === 'zahl') return verbinden(Uint8Array.of(0x1f), f64(t[1]));
    if (t[0] === 'bezug') { const [r, c] = a1(t[1]); return verbinden(Uint8Array.of(0x24), le(r, 2), le(c | REL, 2)); }
    if (t[0] === 'bereich') { const [x, y] = t[1].split(':') as [string, string], [r1, c1] = a1(x), [r2, c2] = a1(y); return verbinden(Uint8Array.of(0x25), le(r1, 2), le(r2, 2), le(c1 | REL, 2), le(c2 | REL, 2)); }
    if (t[0] === 'extern') { const [r, c] = a1(t[1]); return verbinden(Uint8Array.of(0x3a), le(1, 2), le(r, 2), le(c | REL, 2)); }
    if (t[0] === 'op') return Uint8Array.of({ '+': 0x03, '-': 0x04, '*': 0x05 }[t[1]]);
    return verbinden(Uint8Array.of(0x22, t[1]), le(4, 2));   // SUM mit n Argumenten
  }));
}

/** Eine Arbeitsmappe mit einem Blatt; Schlüssel „A1“. */
export function xlsBauen(zellen: Record<string, XlsZelle>): Uint8Array {
  const texte: string[] = [];
  const blatt: Uint8Array[] = [satz(0x0809, le(0x0600, 2), le(0x0010, 2), new Uint8Array(12))];
  for (const [ref, z] of Object.entries(zellen)) {
    const [r, c] = a1(ref), rc = verbinden(le(r, 2), le(c, 2), le(15, 2));
    if (typeof z === 'string') { let i = texte.indexOf(z); if (i < 0) i = texte.push(z) - 1; blatt.push(satz(0x00fd, rc, le(i, 4))); }
    else if (typeof z === 'number') blatt.push(satz(0x0203, rc, f64(z)));
    else {
      const f = rgce(z.formel), wert = z.wert == null ? Uint8Array.of(3, 0, 0, 0, 0, 0, 0xff, 0xff) : f64(z.wert);
      blatt.push(satz(0x0006, rc, wert, le(0, 2), le(0, 4), le(f.length, 2), f));
    }
  }
  blatt.push(satz(0x000a));
  const sst = satz(0x00fc, le(texte.length, 4), le(texte.length, 4), ...texte.map((t) => verbinden(le(t.length, 2), Uint8Array.of(0), latin(t))));
  const name = latin('Tabelle1');
  const bof = satz(0x0809, le(0x0600, 2), le(0x0005, 2), new Uint8Array(12));
  const laenge = bof.length + (4 + 6 + 2 + name.length) + sst.length + 4;
  const mappe = verbinden(bof, satz(0x0085, le(laenge, 4), Uint8Array.of(0, 0), Uint8Array.of(name.length, 0), name), sst, satz(0x000a), ...blatt);
  // OLE2: Sektor 0 FAT, 1 Verzeichnis, ab 2 die Mappe (mindestens 4096 Bytes – sonst stünde sie im Mini-Strom)
  const strom = new Uint8Array(Math.max(4096, Math.ceil(mappe.length / 512) * 512)); strom.set(mappe);
  const n = strom.length / 512, fat = new Uint32Array(128).fill(FREI); fat[0] = 0xfffffffd; fat[1] = ENDE;
  for (let i = 0; i < n; i++) fat[2 + i] = i === n - 1 ? ENDE : 3 + i;
  const kopf = new Uint8Array(512), k = new DataView(kopf.buffer);
  kopf.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  k.setUint16(0x18, 0x3e, true); k.setUint16(0x1a, 3, true); k.setUint16(0x1c, 0xfffe, true); k.setUint16(0x1e, 9, true); k.setUint16(0x20, 6, true);
  k.setUint32(0x2c, 1, true); k.setUint32(0x30, 1, true); k.setUint32(0x38, 4096, true); k.setUint32(0x3c, ENDE, true); k.setUint32(0x44, ENDE, true);
  for (let i = 0; i < 109; i++) k.setUint32(0x4c + 4 * i, i === 0 ? 0 : FREI, true);
  const verz = new Uint8Array(512), v = new DataView(verz.buffer);
  const eintrag = (o: number, nm: string, typ: number, start: number, groesse: number) => {
    for (let i = 0; i < nm.length; i++) v.setUint16(o + 2 * i, nm.charCodeAt(i), true);
    v.setUint16(o + 0x40, 2 * nm.length + 2, true); verz[o + 0x42] = typ; v.setUint32(o + 0x74, start, true); v.setUint32(o + 0x78, groesse, true);
    v.setUint32(o + 0x44, FREI, true); v.setUint32(o + 0x48, FREI, true); v.setUint32(o + 0x4c, typ === 5 ? 1 : FREI, true);
  };
  eintrag(0, 'Root Entry', 5, ENDE, 0); eintrag(128, 'Workbook', 2, 2, strom.length);
  return verbinden(kopf, new Uint8Array(fat.buffer), verz, strom);
}

const brutto = (r: number, auf = r): XlsZelle => ({ formel: [['bezug', `E${auf}`], ['zahl', 1.19], ['op', '*']], wert: null });
/** Erfundene Liste nach DIN 276:2008 – mit allem, was beim Einlesen auffallen soll. */
export const MUSTERLISTE: Record<string, XlsZelle> = {
  A1: 'Kostenberechnung Musterhaus (erfunden)',
  A3: 'KG', B3: 'Bezeichnung', C3: 'brutto', E3: 'netto',
  A4: 300, B4: 'Bauwerk - Baukonstruktionen', C4: { formel: [['bereich', 'C5:C9'], ['summe', 1]], wert: null },
  A5: 331, B5: 'Tragende Außenwände', C5: brutto(5), E5: { formel: [['zahl', 1296], ['zahl', 12568.5], ['op', '+'], ['zahl', 1200], ['op', '+']], wert: 15064.5 },
  A6: 324, B6: 'Unterböden und Bodenplatten', C6: brutto(6), E6: 8000,
  A7: 330, B7: 'Außenwände', C7: { formel: [['bereich', 'C5:C5'], ['summe', 1]], wert: null },
  A8: 334, B8: 'Außentüren und -fenster', C8: brutto(8, 7), E8: 5000,
  A9: 335, B9: 'Außenwandbekleidungen außen',
  A10: 441, B10: 'Hoch- und Mittelspannungsanlagen', C10: brutto(10), E10: 3000,
  A11: 429, B11: 'Wärmeversorgungsanlagen, sonstiges', C11: brutto(11), E11: 9000,
  A12: 731, B12: 'Projektsteuerung', C12: brutto(12), E12: 12000,
  A13: 351, B13: 'Deckenkonstruktionen', C13: brutto(13), E13: { formel: [['extern', 'F113']], wert: 7000 },
  B14: 'Summe', C14: { formel: [['bereich', 'C10:C12'], ['summe', 1]], wert: null },
};

// als Datei für die Abläufe: npx tsx tests/xlsbau.ts <pfad>
if (process.argv[1]?.endsWith('xlsbau.ts') && process.argv[2]) (await import('node:fs')).writeFileSync(process.argv[2], xlsBauen(MUSTERLISTE));
