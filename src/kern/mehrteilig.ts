// Formular mit Datei (multipart/form-data) lesen – für Seiten ohne Skript (Partnerportal: Datei an das Büro schicken).
// Nur das Nötige: Textfelder und Dateien je Teil; kaputte oder unbekannte Teile werden übergangen.

export interface Formteil { feld: string; name?: string; typ?: string; daten: Buffer }

/** Die Grenze aus dem Content-Type („multipart/form-data; boundary=…“) – oder null. */
export function grenzeAus(kopf: unknown): string | null {
  const m = /^multipart\/form-data;.*\bboundary=(?:"([^"]{1,70})"|([^\s;]{1,70}))/i.exec(String(kopf ?? ''));
  return m ? (m[1] ?? m[2])! : null;
}

/** Die Teile des Formulars: je Teil Feldname, bei Dateien Dateiname und Typ, und der Inhalt. */
export function formteile(body: Buffer, grenze: string): Formteil[] {
  const trenn = Buffer.from(`--${grenze}`), teile: Formteil[] = [];
  let pos = body.indexOf(trenn);
  while (pos >= 0) {
    const start = pos + trenn.length;
    if (body.subarray(start, start + 2).toString() === '--') break;   // Ende
    const naechst = body.indexOf(trenn, start);
    if (naechst < 0) break;
    const teil = body.subarray(start + 2, naechst - 2);   // ohne CRLF nach der Grenze und vor der nächsten
    const leer = teil.indexOf('\r\n\r\n');
    if (leer >= 0) {
      const kopf = teil.subarray(0, leer).toString('utf8'), daten = teil.subarray(leer + 4);
      const cd = /content-disposition:\s*form-data;([^\r\n]*)/i.exec(kopf)?.[1] ?? '';
      const feld = /\bname="([^"]*)"/i.exec(cd)?.[1];
      const name = /\bfilename="([^"]*)"/i.exec(cd)?.[1];
      const typ = /content-type:\s*([^\r\n;]+)/i.exec(kopf)?.[1]?.trim();
      if (feld !== undefined) teile.push({ feld, daten: Buffer.from(daten), ...(name !== undefined ? { name: name.split(/[\\/]/).pop()! } : {}), ...(typ ? { typ } : {}) });
    }
    pos = naechst;
  }
  return teile;
}

/** Das ganze Formular einer Anfrage (Content-Type und Rumpf) – kein Formular: keine Teile. text(feld): ein Textfeld (ohne Datei). */
export function formular(kopf: unknown, body: unknown): { teile: Formteil[]; text: (feld: string) => string } {
  const grenze = grenzeAus(kopf), teile = grenze && Buffer.isBuffer(body) ? formteile(body, grenze) : [];
  return { teile, text: (feld) => teile.find((t) => t.feld === feld && !t.name)?.daten.toString('utf8') ?? '' };
}
