// Alte Excel-Dateien (.xls: BIFF8 in einer OLE2-Verbunddatei) lesen – ohne Zusatzbibliothek, im Browser und in Node gleich.
// Gelesen wird das erste Tabellenblatt mit Werten UND Formeln (als Text wie in Excel: „1296+12568.5“, „E19*1.19“, „SUM(C17:C31)“,
// Bezüge auf andere Dateien als „'[ext]'!F113“) – so lassen sich Einzelbeträge und Rechenfehler wie bei .xlsx erkennen
// (Kosten aus Excel). Formeln mit unbekannten Teilen → formel null, der zuletzt gerechnete Wert bleibt.
import { spaltenName, type Zellen } from './tabellendatei';

const ENDE = 0xfffffffe;
/** Eine Datei passt nicht oder ist beschädigt – die Meldung sagt, was zu tun ist. */
export class DateiFehler extends Error {}
/** Eine Office-Datei lesen: Was dabei an einer beschädigten Datei scheitert, wird zu einer Meldung, mit der man etwas anfangen kann. */
export async function officeLesen<T>(programm: 'Excel' | 'Word', lesen: () => T | Promise<T>): Promise<T> {
  try { return await lesen(); }
  catch (e) { throw e instanceof DateiFehler ? e : new DateiFehler(`Die ${programm}-Datei ist beschädigt. Öffne sie in ${programm}, speichere sie neu und versuche es noch einmal.`, { cause: e }); }
}
const GESCHUETZT = 'Die Excel-Datei ist mit einem Kennwort geschützt. Speichere sie in Excel ohne Kennwort und versuche es noch einmal.';
export const istXls = (b: Uint8Array) => b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

/** Den Datenstrom „Workbook“ aus der OLE2-Verbunddatei holen (FAT, Mini-FAT für kleine Ströme). */
function arbeitsmappe(b: Uint8Array): Uint8Array {
  if (!istXls(b)) throw new DateiFehler('Das ist keine Excel-Datei im alten Format (.xls).');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (o: number) => dv.getUint32(o, true);
  const sg = 1 << dv.getUint16(0x1e, true), msg = 1 << dv.getUint16(0x20, true);
  const nFat = u32(0x2c), dir1 = u32(0x30), grenze = u32(0x38), mfat1 = u32(0x3c), difat1 = u32(0x44), nDifat = u32(0x48);
  const sektor = (n: number) => b.subarray((n + 1) * sg, (n + 2) * sg);
  const difat: number[] = []; for (let i = 0; i < 109; i++) difat.push(u32(0x4c + 4 * i));
  for (let s = difat1, k = 0; k < nDifat && s < ENDE; k++) {
    const d = sektor(s), dd = new DataView(d.buffer, d.byteOffset, d.byteLength);
    for (let i = 0; i < sg / 4 - 1; i++) difat.push(dd.getUint32(4 * i, true));
    s = dd.getUint32(sg - 4, true);
  }
  const fat: number[] = [];
  for (const f of difat.slice(0, nFat)) { const d = sektor(f), dd = new DataView(d.buffer, d.byteOffset, d.byteLength); for (let i = 0; i < sg / 4; i++) fat.push(dd.getUint32(4 * i, true)); }
  const kette = (start: number, tab: number[], lies: (n: number) => Uint8Array) => {
    const teile: Uint8Array[] = []; let s = start, n = 0;
    while (s < ENDE && n++ <= tab.length) { teile.push(lies(s)); s = s < tab.length ? tab[s]! : ENDE; }
    const aus = new Uint8Array(teile.reduce((x, t) => x + t.length, 0)); let o = 0; for (const t of teile) { aus.set(t, o); o += t.length; }
    return aus;
  };
  const verz = kette(dir1, fat, sektor), vd = new DataView(verz.buffer, verz.byteOffset, verz.byteLength);
  const eintraege: { name: string; start: number; groesse: number }[] = [];
  for (let o = 0; o + 128 <= verz.length; o += 128) {
    const ln = vd.getUint16(o + 0x40, true);
    eintraege.push({ name: new TextDecoder('utf-16le').decode(verz.subarray(o, o + Math.max(0, ln - 2))), start: vd.getUint32(o + 0x74, true), groesse: vd.getUint32(o + 0x78, true) });
  }
  const wb = eintraege.find((e) => e.name === 'Workbook' || e.name === 'Book');
  if (!wb) throw new DateiFehler(eintraege.some((e) => e.name === 'EncryptedPackage') ? GESCHUETZT : 'In der Datei steht keine Arbeitsmappe.');   // auch eine geschützte .xlsx liegt in einer solchen Hülle
  if (wb.groesse >= grenze) return kette(wb.start, fat, sektor).subarray(0, wb.groesse);
  const mf = kette(mfat1, fat, sektor), mfd = new DataView(mf.buffer, mf.byteOffset, mf.byteLength), mfat: number[] = [];
  for (let i = 0; i + 4 <= mf.length; i += 4) mfat.push(mfd.getUint32(i, true));
  const mini = kette(eintraege[0]!.start, fat, sektor);   // der Root Entry trägt den Mini-Strom
  return kette(wb.start, mfat, (n) => mini.subarray(n * msg, (n + 1) * msg)).subarray(0, wb.groesse);
}

interface Satz { typ: number; d: Uint8Array; o: number }
function* saetze(w: Uint8Array, ab = 0): Generator<Satz> {
  const dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
  for (let o = ab; o + 4 <= w.length;) { const typ = dv.getUint16(o, true), ln = dv.getUint16(o + 2, true); yield { typ, d: w.subarray(o + 4, o + 4 + ln), o: o - ab }; o += 4 + ln; }
}
const dvVon = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);
/** RK-Zahl (kompakt gespeicherte Zahl). */
function rk(v: number): number {
  let x: number;
  if (v & 2) x = (v | 0) >> 2;
  else { const dv = new DataView(new ArrayBuffer(8)); dv.setUint32(4, v & 0xfffffffc, true); dv.setUint32(0, 0, true); x = dv.getFloat64(0, true); }
  return v & 1 ? x / 100 : x;
}
const latin = (d: Uint8Array) => Array.from(d, (c) => String.fromCharCode(c)).join('');
const utf16 = (d: Uint8Array) => new TextDecoder('utf-16le').decode(d);
/** Text mit Länge (16 oder 8 Bit) und Kennzeichen: komprimiert (Latin-1) oder UTF-16. */
function text(d: Uint8Array, o: number, lang16 = true): { s: string; ende: number } {
  const dv = dvVon(d), n = lang16 ? dv.getUint16(o, true) : d[o]!; o += lang16 ? 2 : 1;
  const breit = d[o]! & 1; o += 1;
  return breit ? { s: utf16(d.subarray(o, o + 2 * n)), ende: o + 2 * n } : { s: latin(d.subarray(o, o + n)), ende: o + n };
}

/** Tabelle der Texte (SST mit CONTINUE): ein Text darf über die Grenze laufen – danach steht ein neues Kennzeichen (8/16 Bit). */
function textTabelle(teile: Uint8Array[]): string[] {
  const aus: string[] = [];
  if (!teile.length || teile[0]!.length < 8) return aus;
  const n = dvVon(teile[0]!).getUint32(4, true);
  let ti = 0, o = 8;
  const weiter = () => { while (o >= teile[ti]!.length) { ti++; o = 0; } };
  const roh = (k: number) => { const a: number[] = []; while (a.length < k) { weiter(); const t = teile[ti]!, m = Math.min(k - a.length, t.length - o); for (let i = 0; i < m; i++) a.push(t[o + i]!); o += m; } return Uint8Array.from(a); };
  const zahl = (k: 2 | 4) => { const r = roh(k), dv = dvVon(r); return k === 2 ? dv.getUint16(0, true) : dv.getUint32(0, true); };
  try {
    for (let i = 0; i < n; i++) {
      const cch = zahl(2); weiter(); const fl = teile[ti]![o++]!;
      const rt = fl & 8 ? zahl(2) : 0, sz = fl & 4 ? zahl(4) : 0;
      let breit = fl & 1, s = '', rest = cch;
      while (rest) {
        if (o >= teile[ti]!.length) { ti++; o = 0; breit = teile[ti]![o++]! & 1; }
        const k = Math.min(rest, Math.floor((teile[ti]!.length - o) / (breit ? 2 : 1)));
        if (!k) throw new DateiFehler('halbes Zeichen');   // gibt es nur in beschädigten Dateien
        const b = roh(k * (breit ? 2 : 1)); s += breit ? utf16(b) : latin(b); rest -= k;
      }
      roh(rt * 4 + sz);
      aus.push(s);
    }
  } catch { /* Datei endet mitten in der Tabelle: was gelesen ist, gilt */ }
  return aus;
}

/** Zellbezug → A1; relativ (geteilte Formel): Abstand zur Zelle, wo das jeweilige Kennzeichen gesetzt ist. */
function bezug(zeile: number, sp: number, zr: number, zs: number, relativ: boolean): string {
  const spRel = !!(sp & 0x4000), zRel = !!(sp & 0x8000); let c = sp & 0x3fff;
  if (relativ) {
    if (zRel) zeile = (zr + (zeile < 0x8000 ? zeile : zeile - 0x10000)) & 0xffff;
    if (spRel) c = (zs + (c < 0x2000 ? c : c - 0x4000)) & 0xff;
  }
  return `${spRel ? '' : '$'}${spaltenName(c + 1)}${zRel ? '' : '$'}${zeile + 1}`;
}
const FUNK: Record<number, [string, number | null]> = { 0: ['COUNT', null], 1: ['IF', null], 3: ['ISERROR', 1], 4: ['SUM', null], 5: ['AVERAGE', null], 6: ['MIN', null], 7: ['MAX', null],
  25: ['ABS', 1], 27: ['ROUND', 2], 36: ['AND', null], 37: ['OR', null], 65: ['DATE', 3], 212: ['ROUNDUP', 2], 213: ['ROUNDDOWN', 2] };
const OP: Record<number, string> = { 0x03: '+', 0x04: '-', 0x05: '*', 0x06: '/', 0x07: '^', 0x08: '&', 0x09: '<', 0x0a: '<=', 0x0b: '=', 0x0c: '>=', 0x0d: '>', 0x0e: '<>' };

/** Formel-Kennzeichen (umgekehrte polnische Folge) → Text ohne „=“; null bei Unbekanntem. */
function formel(r: Uint8Array, zr: number, zs: number, relativ = false): string | null {
  const st: string[] = [], dv = dvVon(r), nimm = () => { const x = st.pop(); if (x === undefined) throw new Error('leer'); return x; };
  try {
    for (let o = 0; o < r.length;) {
      const t = r[o++]!, b = t >= 0x20 ? t & 0x1f : t;
      if (OP[t]) { const y = nimm(), x = nimm(); st.push(`${x}${OP[t]}${y}`); }
      else if (t === 0x12) st.push(`+${nimm()}`);
      else if (t === 0x13) st.push(`-${nimm()}`);
      else if (t === 0x14) st.push(`${nimm()}%`);
      else if (t === 0x15) st.push(`(${nimm()})`);
      else if (t === 0x16) st.push('');
      else if (t === 0x17) { const x = text(r, o, false); o = x.ende; st.push(`"${x.s.replace(/"/g, '""')}"`); }
      else if (t === 0x19) {   // tAttr: Summe über einen Bereich, Leerzeichen, Sprünge
        const art = r[o]!;
        if (art & 0x04) o += 3 + 2 * (dv.getUint16(o + 1, true) + 1);
        else { o += 3; if (art & 0x10) st.push(`SUM(${nimm()})`); }
      } else if (t === 0x1c || t === 0x1d) { st.push(t === 0x1c ? '#FEHLER' : r[o] ? 'WAHR' : 'FALSCH'); o += 1; }
      else if (t === 0x1e) { st.push(String(dv.getUint16(o, true))); o += 2; }
      else if (t === 0x1f) { st.push(String(dv.getFloat64(o, true))); o += 8; }
      else if (b === 0x04 || b === 0x0c) { st.push(bezug(dv.getUint16(o, true), dv.getUint16(o + 2, true), zr, zs, b === 0x0c || relativ)); o += 4; }
      else if (b === 0x05 || b === 0x0d) {
        const rel = b === 0x0d || relativ;
        st.push(`${bezug(dv.getUint16(o, true), dv.getUint16(o + 4, true), zr, zs, rel)}:${bezug(dv.getUint16(o + 2, true), dv.getUint16(o + 6, true), zr, zs, rel)}`); o += 8;
      } else if (b === 0x1a) { st.push(`'[ext]'!${bezug(dv.getUint16(o + 2, true), dv.getUint16(o + 4, true), zr, zs, false)}`); o += 6; }
      else if (b === 0x1b) { st.push(`'[ext]'!${bezug(dv.getUint16(o + 2, true), dv.getUint16(o + 6, true), zr, zs, false)}:${bezug(dv.getUint16(o + 4, true), dv.getUint16(o + 8, true), zr, zs, false)}`); o += 10; }
      else if (b === 0x01 || b === 0x02) {
        const variabel = b === 0x02, n = variabel ? r[o]! : 0, f = variabel ? dv.getUint16(o + 1, true) & 0x7fff : dv.getUint16(o, true);
        o += variabel ? 3 : 2;
        const k = FUNK[f]; if (!k) return null;
        const zahl = variabel ? n : k[1]; if (zahl == null) return null;
        const a: string[] = []; for (let i = 0; i < zahl; i++) a.unshift(nimm());
        st.push(`${k[0]}(${a.join(',')})`);
      } else if (b === 0x03) { o += 4; st.push('NAME'); }
      else if (b === 0x19) { o += 6; st.push("'[ext]'!NAME"); }
      else return null;
    }
    return st.length === 1 ? st[0]! : null;
  } catch { return null; }   // unvollständige Formel: wie unbekannt – der gerechnete Wert bleibt
}

/** Erstes Tabellenblatt einer .xls mit Werten und Formeln (Schlüssel „Zeile,Spalte“ ab 1, wie bei .xlsx). */
export function xlsZellen(b: Uint8Array): Zellen {
  const w = arbeitsmappe(b), alle = [...saetze(w)];
  if (!alle.length || alle[0]!.typ !== 0x0809 || dvVon(alle[0]!.d).getUint16(0, true) !== 0x0600) throw new DateiFehler('Diese Excel-Datei ist älter als Excel 97 – bitte in Excel öffnen und als .xlsx speichern.');
  if (alle.some((s) => s.typ === 0x002f)) throw new DateiFehler(GESCHUETZT);   // FILEPASS
  let blatt: number | null = null, tt: string[] = [];
  alle.forEach((s, i) => {
    if (s.typ === 0x0085 && blatt === null && s.d.length >= 6 && s.d[5] === 0) blatt = dvVon(s.d).getUint32(0, true);   // BOUNDSHEET: erstes Tabellenblatt
    else if (s.typ === 0x00fc) { const teile = [s.d]; for (let j = i + 1; j < alle.length && alle[j]!.typ === 0x003c; j++) teile.push(alle[j]!.d); tt = textTabelle(teile); }
  });
  if (blatt === null) throw new DateiFehler('In der Datei steht kein Tabellenblatt.');
  const aus: Zellen = new Map(), geteilt: { r1: number; r2: number; c1: number; c2: number; f: Uint8Array }[] = [], offen: { k: string; zr: number; zs: number; r0: number; c0: number }[] = [];
  let letzte: string | null = null;
  for (const { typ, d, o } of saetze(w, blatt)) {
    if (typ === 0x000a && o > 0) break;   // Ende des Blatts
    const dv = dvVon(d), k = () => `${dv.getUint16(0, true) + 1},${dv.getUint16(2, true) + 1}`;
    if (typ === 0x00fd) { const i = dv.getUint32(6, true); aus.set(k(), { wert: tt[i] ?? '', formel: null }); }
    else if (typ === 0x0204) aus.set(k(), { wert: text(d, 6).s, formel: null });
    else if (typ === 0x0203) aus.set(k(), { wert: dv.getFloat64(6, true), formel: null });
    else if (typ === 0x027e) aus.set(k(), { wert: rk(dv.getUint32(6, true)), formel: null });
    else if (typ === 0x00bd) { const z = dv.getUint16(0, true), c1 = dv.getUint16(2, true); for (let i = 0; i < Math.floor((d.length - 6) / 6); i++) aus.set(`${z + 1},${c1 + i + 1}`, { wert: rk(dv.getUint32(4 + 6 * i + 2, true)), formel: null }); }
    else if (typ === 0x04bc) geteilt.push({ r1: dv.getUint16(0, true), r2: dv.getUint16(2, true), c1: d[4]!, c2: d[5]!, f: d.subarray(10, 10 + dv.getUint16(8, true)) });   // SHRFMLA
    else if (typ === 0x0006) {
      const zr = dv.getUint16(0, true), zs = dv.getUint16(2, true), kein = d[12] === 0xff && d[13] === 0xff;
      const wert = !kein ? dv.getFloat64(6, true) : d[6] === 1 ? !!d[8] : null;
      const r = d.subarray(22, 22 + dv.getUint16(20, true)); letzte = k();
      if (r[0] === 0x01) { aus.set(letzte, { wert, formel: null }); offen.push({ k: letzte, zr, zs, r0: dvVon(r).getUint16(1, true), c0: dvVon(r).getUint16(3, true) }); }   // ptgExp: geteilte Formel
      else aus.set(letzte, { wert, formel: formel(r, zr, zs) });
    } else if (typ === 0x0207 && letzte) aus.set(letzte, { wert: text(d, 0).s, formel: aus.get(letzte)?.formel ?? null });   // Text als Ergebnis der Formel davor
  }
  for (const x of offen) {
    const g = geteilt.find((y) => y.r1 === x.r0 && y.c1 === x.c0) ?? geteilt.find((y) => y.r1 <= x.zr && x.zr <= y.r2 && y.c1 <= x.zs && x.zs <= y.c2);
    const z = aus.get(x.k)!; aus.set(x.k, { wert: z.wert, formel: g ? formel(g.f, x.zr, x.zs, true) : null });
  }
  return aus;
}
