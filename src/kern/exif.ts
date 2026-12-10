// Aufnahmezeit und Ort aus einem Foto (EXIF im JPEG) – Wunsch 10.12.2026: das Bautagebuch fragt nach, wenn Datum, Uhrzeit oder Ort der
// Fotos nicht zum Bericht passen. Gelesen werden nur DateTimeOriginal (sonst DateTime) und die GPS-Breite/-Länge; alles andere bleibt.

export interface FotoDaten { zeit?: string /* JJJJ-MM-TTTHH:MM */; lat?: number; lon?: number }

export function exifLesen(daten: ArrayBuffer | Uint8Array): FotoDaten {
  const b = daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return {};   // kein JPEG
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return {};
    const marke = v.getUint8(p + 1), laenge = v.getUint16(p + 2);
    if (marke === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) return tiffLesen(v, p + 10, laenge - 8);   // „Exif“
    if (marke === 0xda) return {};   // Bilddaten beginnen – kein EXIF davor
    p += 2 + laenge;
  }
  return {};
}

function tiffLesen(v: DataView, start: number, laenge: number): FotoDaten {
  const ende = Math.min(v.byteLength, start + laenge);
  if (start + 8 > ende) return {};
  const klein = v.getUint16(start) === 0x4949;
  const u16 = (o: number) => v.getUint16(start + o, klein), u32 = (o: number) => v.getUint32(start + o, klein);
  const ok = (o: number, n: number) => start + o + n <= ende;
  type Eintrag = { tag: number; typ: number; anzahl: number; wert: number };
  const ifd = (o: number): Eintrag[] => {
    if (!ok(o, 2)) return [];
    const n = u16(o), l: Eintrag[] = [];
    for (let i = 0; i < n && ok(o + 2 + i * 12, 12); i++) { const e = o + 2 + i * 12; l.push({ tag: u16(e), typ: u16(e + 2), anzahl: u32(e + 4), wert: e + 8 }); }
    return l;
  };
  const versatz = (e: Eintrag) => u32(e.wert);
  const text = (e: Eintrag) => { const o = e.anzahl > 4 ? versatz(e) : e.wert; let s = ''; for (let i = 0; i < e.anzahl - 1 && ok(o + i, 1); i++) s += String.fromCharCode(v.getUint8(start + o + i)); return s; };
  const bruch = (o: number) => (ok(o, 8) && u32(o + 4) ? u32(o) / u32(o + 4) : 0);
  const grad = (e: Eintrag) => { const o = versatz(e); return bruch(o) + bruch(o + 8) / 60 + bruch(o + 16) / 3600; };
  const zeitAus = (s: string) => { const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(s); return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : undefined; };
  const haupt = ifd(u32(4)), r: FotoDaten = {};
  const exifIfd = haupt.find((e) => e.tag === 0x8769), gpsIfd = haupt.find((e) => e.tag === 0x8825);
  const original = exifIfd ? ifd(versatz(exifIfd)).find((e) => e.tag === 0x9003) : undefined, datei = haupt.find((e) => e.tag === 0x0132);
  r.zeit = (original && zeitAus(text(original))) || (datei && zeitAus(text(datei))) || undefined;
  if (gpsIfd) {
    const g = ifd(versatz(gpsIfd)), t = (n: number) => g.find((e) => e.tag === n);
    const breite = t(2), laengeE = t(4), nordSued = t(1), ostWest = t(3);
    if (breite && laengeE) {
      const lat = grad(breite) * (nordSued && text(nordSued) === 'S' ? -1 : 1), lon = grad(laengeE) * (ostWest && text(ostWest) === 'W' ? -1 : 1);
      if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) { r.lat = lat; r.lon = lon; }
    }
  }
  if (!r.zeit) delete r.zeit;
  return r;
}

/** Abweichung eines Fotos vom Bericht: Datum anders, Uhrzeit mehr als „minuten“ daneben. */
export function zeitWeicht(foto: string, datum: string, uhrzeit: string, minuten = 60): { datum: boolean; uhrzeit: boolean } {
  const tag = foto.slice(0, 10), fz = foto.slice(11, 16);
  const m = (hm: string) => { const x = /^(\d{1,2})[:.](\d{2})/.exec(hm); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
  const a = m(fz), b = m(uhrzeit);
  return { datum: !!datum && tag !== datum, uhrzeit: tag === datum && a != null && b != null && Math.abs(a - b) > minuten };
}
