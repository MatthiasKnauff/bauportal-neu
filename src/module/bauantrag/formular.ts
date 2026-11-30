// Amtliche Vordrucke ausfüllen (wie im bisherigen Bauportal, bpcore/bauantrag_formulare.py und bauantrag_angaben.py) – reine Rechnung:
// Welche Anlage zum Verfahren passt, welches Formularfeld welchen Wert des Antrags bekommt (erkannt an Name und Beschriftung – barrierefreie
// Vordrucke haben sprechende Beschriftungen), welche Kästchen angekreuzt werden und welche Felder als „Angabe“ übrig bleiben.

export interface Formularfeld { name: string; tu: string; typ: 'text' | 'kreuz' | 'wahl'; an: string; zustaende: string[]; radio: boolean; seite?: number }

/** Werte des Antrags in den Teilen, in denen sie in Vordrucken stehen (Straße und PLZ/Ort getrennt …). */
export interface Antragswerte {
  behoerde: string; bh_name: string; bh_vertreter: string; bh_strasse: string; bh_plz: string; bh_ort: string; bh_tel: string; bh_mail: string;
  ev_name: string; ev_beruf: string; ev_kammer: string; ev_kammernr: string; ev_strasse: string; ev_plz: string; ev_ort: string; ev_tel: string; ev_mail: string;
  gs_strasse: string; gs_plz: string; gs_ort: string; gemarkung: string; flur: string; flurstueck: string;
  bezeichnung: string; rohbau: number | null; herstellung: number | null;
  verfahren: string; verfahrensart: string; gebaeudeklasse: string; sonderbau: string;
  bauvorlagen: string[];     // Bauvorlagen, die vorliegen (Kästchen „Unterlage …“)
  heute: string;             // ISO-Datum für „Ort, Datum“
}

/** Klein, Umlaute ausgeschrieben, nur Buchstaben, Ziffern und einzelne Leerzeichen. */
export const falt = (s: unknown): string => String(s ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const RÖMISCH: Record<string, string> = { i: 'I', ii: 'II', iii: 'III', '1': 'I', '2': 'II', '3': 'III' };
/** Anlage aus Titel oder Dateiname: „Anlage I/2 …“, „mb2026-220-anlage1.2.pdf“, „anlage_i_4_werbeanlage.pdf“ → „I/2“, „I/4“; sonst ''. */
export function nrRaten(...texte: unknown[]): string {
  for (const x of texte) {
    const t = String(x ?? '');
    let m = /Anlage\s+([IVX]+)\s*[/-]\s*(\d+(?:\.\d+)*)/.exec(t);
    if (m) return `${m[1]}/${m[2]}`;
    m = /anlage[\s_-]*(iii|ii|i|[123])[\s_.-]*(\d+(?:[._]\d+)?)(?!\d)/i.exec(t);
    if (m) return `${RÖMISCH[m[1]!.toLowerCase()]}/${m[2]!.replace('_', '.')}`;
  }
  return '';
}

/** Welche Anlage zum Verfahren gehört (NRW): Freistellung I/3, Sonderbau I/1 (Baugenehmigungsverfahren), sonst I/2 (vereinfacht, auch Vorbescheid). */
export const anlageFuer = (verfahren: string, sonderbau: string, verfahrensart: string): string =>
  (verfahren === 'freistellung' ? 'I/3' : sonderbau === 'ja' || verfahrensart === 'sonderbau' ? 'I/1' : 'I/2');

const eur = (v: number | null) => (v == null || !Number.isFinite(v) ? '' : `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const datum = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** Die Texte je Schlüssel (wie bisher werte_v). */
export function texte(W: Antragswerte): Record<string, string> {
  const hnr = /^(.*?)\s+(\d+\s*[a-zA-Z]?(?:\s*[-–]\s*\d+\s*[a-zA-Z]?)?)$/.exec(W.gs_strasse);
  return {
    behoerde: W.behoerde, bh_name: W.bh_name, bh_vertreter: W.bh_vertreter, bh_strasse: W.bh_strasse, bh_plzort: `${W.bh_plz} ${W.bh_ort}`.trim(), bh_ort: W.bh_ort,
    bh_tel: W.bh_tel, bh_mail: W.bh_mail,
    ev_name: W.ev_name, ev_bv: W.ev_name, ev_strasse: W.ev_strasse, ev_plzort: `${W.ev_plz} ${W.ev_ort}`.trim(), ev_kammernr: [W.ev_kammer, W.ev_kammernr].filter(Boolean).join(' '),
    ev_tel: W.ev_tel, ev_mail: W.ev_mail,
    gs_strasse: hnr ? hnr[1]! : W.gs_strasse, gs_hausnr: hnr ? hnr[2]! : '', gs_ort: W.gs_ort, gs_adresse: [`${W.gs_plz} ${W.gs_ort}`.trim(), W.gs_strasse].filter(Boolean).join(', '),
    gemarkung: W.gemarkung, flur: W.flur, flurstueck: W.flurstueck, bezeichnung: W.bezeichnung, rohbau: eur(W.rohbau), herstellung: eur(W.herstellung),
    ort_datum_ev: [W.ev_ort, datum(W.heute)].filter(Boolean).join(', '),
  };
}

// Regeln (wie bisher): Schlüssel, Abschnitt (muss vorkommen, '' = egal), Wörter (alle), Wörter, die nicht vorkommen dürfen
const REGELN: [string, string, string[], string[]][] = [
  ['behoerde', 'bauaufsicht', ['anschrift'], ['aktenzeichen']], ['behoerde', 'adressat', [], []],
  ['ort_datum_ev', '', ['ort', 'datum', 'entwurf'], []],
  ['gs_adresse', 'grundstueck', ['adresse'], []], ['gs_adresse', 'grundstueck', ['ort', 'strasse', 'hausnummer'], []],
  ['bh_tel', 'bauherr', ['telefon'], ['mobil', 'vertret']], ['bh_mail', 'bauherr', ['mail'], ['vertret']],
  ['bh_name', 'bauherr', ['name'], ['vertret']], ['bh_name', 'bauherr', ['firma'], ['vertret']],
  ['bh_strasse', 'bauherr', ['strasse'], ['vertret']], ['bh_plzort', 'bauherr', ['plz'], ['vertret']], ['bh_ort', 'bauherr', ['ort'], ['vertret', 'plz', 'datum', 'unterschrift']],
  ['bh_vertreter', '', ['vertreten'], []],
  ['ev_name', 'entwurf', ['name'], ['bauvorlage']], ['ev_name', 'entwurf', ['buero'], []],
  ['ev_strasse', 'entwurf', ['strasse'], []], ['ev_plzort', 'entwurf', ['plz'], ['datum']], ['ev_bv', '', ['bauvorlageberechtigt'], []],
  ['ev_kammernr', '', ['mitgliedsnummer'], []], ['ev_kammernr', '', ['kammer'], []],
  ['ev_tel', 'entwurf', ['telefon'], ['mobil']], ['ev_mail', 'entwurf', ['mail'], []],
  ['gs_ort', 'grundstueck', ['ort'], ['ortsteil', 'strasse']], ['gs_strasse', 'grundstueck', ['strasse'], []], ['gs_hausnr', 'grundstueck', ['hausnummer'], []],
  ['gemarkung', '', ['gemarkung'], []], ['flurstueck', '', ['flurstueck'], []], ['flur', '', ['flur'], ['flurstueck', 'flurkarte']],
  ['bezeichnung', '', ['bezeichnung', 'vorhaben'], ['bindung']], ['rohbau', '', ['rohbau'], ['unterlage']], ['herstellung', '', ['herstell'], ['unterlage']],
];
const text = (f: Formularfeld) => ` ${falt(`${f.name} ${f.tu}`)} `;
const hat = (t: string, w: string) => t.includes(w);

/** Welches Textfeld welchen Schlüssel bekommt (je Schlüssel das erste passende Feld). alle: auch Schlüssel ohne Wert. */
export function zuordnung(F: Formularfeld[], T: Record<string, string>, alle = false): Record<string, string> {
  const Z: Record<string, string> = {}, benutzt = new Set<string>();
  for (const [key, abschnitt, worte, nicht] of REGELN) {
    if ((!alle && !T[key]) || benutzt.has(key)) continue;
    const f = F.find((x) => !Z[x.name] && x.typ === 'text' && ((t) => (!abschnitt || hat(t, abschnitt)) && worte.every((w) => hat(t, w)) && !nicht.some((w) => hat(t, w)))(text(x)));
    if (f) { Z[f.name] = key; benutzt.add(key); }
  }
  return Z;
}

// Kästchen „Unterlage …“ ↔ Bauvorlagen (angekreuzt, wenn die Unterlage vorliegt)
const UNTERLAGEN: [string, string[]][] = [['lageplan', ['lageplan']], ['berechnungen', ['mass', 'baulichen', 'nutzung']], ['liegenschaft', ['flurkarte']], ['liegenschaft', ['liegenschaft']],
  ['grundrisse', ['bauzeichnung']], ['baubeschreibung', ['baubeschreibung']], ['brandschutz', ['brandschutz']], ['berechnungen', ['umbauten', 'raum']],
  ['statistik', ['statistik']], ['statistik', ['erhebungsbogen']], ['statik', ['standsicherheit']]];

/** Kästchen, die der Antrag selbst setzt: Gebäudeklasse, Antragsart, Sonderbau, vereinfachtes Verfahren, vorliegende Unterlagen. */
export function kreuze(F: Formularfeld[], W: Antragswerte): Record<string, string> {
  const aus: Record<string, string> = {}, gk = W.gebaeudeklasse, bv = new Set(W.bauvorlagen);
  for (const f of F) {
    if (f.typ !== 'kreuz') continue;
    const t = text(f);
    if (f.radio || f.zustaende.length > 1) {
      const Z = Object.fromEntries(f.zustaende.map((z) => [falt(z.replace(/^\//, '')), z]));
      const z = hat(t, 'gebaeudeklasse') && gk ? Z[falt(gk)] : hat(t, 'antragsart') || ('vorbescheid' in Z && 'bauantrag' in Z) ? Z[W.verfahren === 'vorbescheid' ? 'vorbescheid' : 'bauantrag'] : undefined;
      if (z) aus[f.name] = z;
      continue;
    }
    if (hat(t, 'unterlage')) { if (UNTERLAGEN.some(([k, ws]) => bv.has(k) && ws.every((w) => hat(t, w)))) aus[f.name] = f.an || '/Yes'; continue; }
    const an = (gk && hat(t, 'gebaeudeklasse') && new RegExp(` ${gk} `).test(t)) || (W.sonderbau === 'ja' && hat(t, 'sonderbau'))
      || (W.verfahren === 'vorbescheid' && hat(t, 'vorbescheid')) || (W.verfahren === 'baugenehmigung' && hat(t, 'vereinfacht') && W.sonderbau !== 'ja');
    if (an) aus[f.name] = f.an || '/Yes';
  }
  return aus;
}

/** Kästchen, um die sich der Antrag selbst kümmert – sie sind keine Angabe. */
export const kreuzVomAntrag = (f: Formularfeld): boolean => {
  const t = text(f), Z = new Set(f.zustaende.map((z) => falt(z.replace(/^\//, ''))));
  return ['gebaeudeklasse', 'antragsart', 'unterlage', 'sonderbau', 'vorbescheid', 'vereinfacht'].some((w) => hat(t, w)) || (Z.has('vorbescheid') && Z.has('bauantrag'));
};

const GENERISCH = /^(text|textfeld|textfield|feld|field|kontrollk\w*|check ?box|checkbox|kk|optionsfeld|radio\w*|undefined|untitled) ?\d*$/;
const AMT = ['aktenzeichen', 'eingangsvermerk', 'eingangsstempel', 'eingegangen', 'vermerk der', 'von der behoerde', 'von der bauaufsicht auszufuellen',
  'nur fuer die behoerde', 'nicht ausfuellen', 'bearbeitungsvermerk', 'unterschrift', 'dienstsiegel', 'sachbearbeit'];

/** Lesbare Beschriftung: Tooltip, sonst der letzte Teil des Namens. */
export const bezeichnung = (f: Formularfeld): string => (f.tu.replace(/\s+/g, ' ').trim() || f.name.split('.').pop()!.replace(/_+/g, ' ').trim() || f.name).slice(0, 160);
/** Schlüssel der Angabe: gleiche Beschriftung = dieselbe Angabe in allen Vordrucken; ohne sprechende Beschriftung nur in diesem Vordruck. */
export function schluessel(f: Formularfeld, vordruck: string): string {
  let t = falt(f.tu);
  if (!t) {
    const n = falt(f.name.split('.').pop());
    if (!n || GENERISCH.test(n) || /^[\d ]+$/.test(n)) return `v:${vordruck}:${falt(f.name).replace(/ /g, '_').slice(0, 60)}`;
    t = n;
  }
  return `a:${t.replace(/ /g, '_').slice(0, 70)}`;
}
/** Füllt die Behörde aus, oder unterschreibt man von Hand? Dann ist es keine offene Angabe. */
export const vomAmt = (f: Formularfeld): boolean => AMT.some((w) => falt(`${f.tu} ${f.name}`).includes(w));

/** Alles, was ein Vordruck bekommt: Werte je Feld (Antrag, Kästchen, Angaben) und die Angaben, die nicht aus dem Antrag kommen. */
export function ausfuellen(F: Formularfeld[], W: Antragswerte, angaben: Record<string, string>, vordruck: string): {
  werte: Record<string, string | boolean>; zugeordnet: number; angaben: { schluessel: string; titel: string; feld: Formularfeld; wert: string; amt: boolean }[];
} {
  const T = texte(W), Z = zuordnung(F, T), alle = zuordnung(F, T, true), K = kreuze(F, W);
  const werte: Record<string, string | boolean> = {};
  for (const [n, k] of Object.entries(Z)) werte[n] = T[k]!;
  Object.assign(werte, K);
  const offen: { schluessel: string; titel: string; feld: Formularfeld; wert: string; amt: boolean }[] = [];
  const gesehen = new Set<string>();
  for (const f of F) {
    if (alle[f.name] || (f.typ === 'kreuz' && kreuzVomAntrag(f))) continue;
    const s = schluessel(f, vordruck), v = angaben[s] ?? '';
    if (v) werte[f.name] = f.typ === 'kreuz' ? (v.startsWith('/') ? v : v === 'ja') : v;
    if (!gesehen.has(s)) { gesehen.add(s); offen.push({ schluessel: s, titel: bezeichnung(f), feld: f, wert: v, amt: vomAmt(f) }); }
  }
  return { werte, zugeordnet: Object.keys(Z).length + Object.keys(K).length, angaben: offen };
}
