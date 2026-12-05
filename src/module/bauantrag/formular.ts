// Amtliche Vordrucke ausfüllen (wie im bisherigen Bauportal, bpcore/bauantrag_formulare.py und bauantrag_angaben.py) – reine Rechnung:
// Welche Anlage zum Verfahren passt, welches Formularfeld welchen Wert des Antrags bekommt (erkannt an Name und Beschriftung – barrierefreie
// Vordrucke haben sprechende Beschriftungen), welche Kästchen angekreuzt werden und welche Felder als „Angabe“ übrig bleiben.
import { datumText as datum } from '../../kern/datum';
import { xmlText as html } from '../../kern/xml';
import { ohneUmlaute } from '../../kern/werttext';

export interface Formularfeld { name: string; tu: string; typ: 'text' | 'kreuz' | 'wahl'; an: string; zustaende: string[]; radio: boolean; seite?: number;
  /** wo das Feld auf dem Blatt steht (Anteil der Seite, y von oben; an: Zustand dieses Kästchens) – für „Im PDF ausfüllen“ */
  mehrzeilig?: boolean; lagen?: { seite: number; x: number; y: number; w: number; h: number; an: string }[] }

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
export const falt = (s: unknown): string => ohneUmlaute(s)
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

// ---------- Platzieren (wie bisher): Werte auf Vordrucke ohne Formularfelder setzen, z. B. den Statistikbogen ----------
/** Eine Platzierung: was (Antragswert, Angabe „a:…“, „datum“, „kreuz“ oder „frei“ mit eigenem Text) und wo – x/y als Anteil der Seite
 *  (0–1, y von oben), Schriftgröße in pt. Gilt für den Vordruck (dieselbe Datei), also in jedem Antrag. */
export interface Platzierung { id: string; feld: string; text?: string; seite: number; x: number; y: number; groesse: number }
export const PLATZ_FELDER: { wert: string; titel: string }[] = [
  { wert: 'bh_name', titel: 'Bauherrschaft – Name' }, { wert: 'bh_strasse', titel: 'Bauherrschaft – Straße' }, { wert: 'bh_plzort', titel: 'Bauherrschaft – PLZ Ort' },
  { wert: 'ev_name', titel: 'Entwurfsverfasser:in – Name' }, { wert: 'ev_strasse', titel: 'Entwurfsverfasser:in – Straße' }, { wert: 'ev_plzort', titel: 'Entwurfsverfasser:in – PLZ Ort' },
  { wert: 'ev_kammernr', titel: 'Kammer und Mitgliedsnummer' }, { wert: 'ev_tel', titel: 'Entwurfsverfasser:in – Telefon' }, { wert: 'ev_mail', titel: 'Entwurfsverfasser:in – E-Mail' },
  { wert: 'behoerde', titel: 'Bauaufsichtsbehörde' }, { wert: 'gs_strasse', titel: 'Grundstück – Straße' }, { wert: 'gs_hausnr', titel: 'Grundstück – Hausnummer' },
  { wert: 'gs_ort', titel: 'Grundstück – Ort' }, { wert: 'gs_adresse', titel: 'Grundstück – Anschrift' }, { wert: 'gemarkung', titel: 'Gemarkung' }, { wert: 'flur', titel: 'Flur' },
  { wert: 'flurstueck', titel: 'Flurstück(e)' }, { wert: 'bezeichnung', titel: 'Bezeichnung des Vorhabens' }, { wert: 'rohbau', titel: 'Rohbaukosten' },
  { wert: 'herstellung', titel: 'Herstellungskosten' }, { wert: 'ort_datum_ev', titel: 'Ort, Datum' },
  { wert: 'datum', titel: 'Datum (heute)' }, { wert: 'kreuz', titel: 'Kreuz ✗' }, { wert: 'frei', titel: 'fester Text …' }];

/** Der Text einer Platzierung aus den Werten des Antrags und den Angaben des Projekts. */
export function platzText(p: Platzierung, T: Record<string, string>, angaben: Record<string, string>, heute: string): string {
  if (p.feld === 'kreuz') return '✗';
  if (p.feld === 'frei') return p.text ?? '';
  if (p.feld === 'datum') return datum(heute);
  if (p.feld.startsWith('a:')) return angaben[p.feld] ?? '';
  return T[p.feld] ?? '';
}

/** Eine Seite je Vordruckseite (gleiche Größe), darauf die Texte an ihrer Stelle – ohne Hintergrund; der Dateidienst legt sie auf. */
export function ueberlageHtml(seiten: [number, number][], stempel: { seite: number; x: number; y: number; text: string; groesse: number }[]): string {
  const S = seiten.length ? seiten : [[595.28, 841.89] as [number, number]];
  const css = S.map(([b, h], i) => `@page s${i + 1}{size:${b}pt ${h}pt;margin:0}.s${i + 1}{page:s${i + 1};width:${b}pt;height:${h}pt}`).join('');
  const seite = (n: number) => stempel.filter((s) => s.seite === n && s.text).map((s) =>
    `<div style="left:${(s.x * 100).toFixed(3)}%;top:${(s.y * 100).toFixed(3)}%;font-size:${s.groesse}pt">${html(s.text)}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}html,body{margin:0;background:transparent}section{position:relative;overflow:hidden;break-after:page}
section:last-child{break-after:auto}section div{position:absolute;transform:translateY(-80%);font-family:Arial,Helvetica,sans-serif;color:#000;white-space:pre}</style></head><body>${
    S.map((_, i) => `<section class="s${i + 1}">${seite(i + 1)}</section>`).join('')}</body></html>`;
}

// ---------- Vordrucke aus dem Netz (wie bisher): NRW von der Seite der Architektenkammer, täglich abgeglichen ----------
export const QUELLE_NRW = 'https://www.aknw.de/berufspraxis/planen-und-bauen/bauantragsformulare';
export const ERSATZ_NRW = 'https://recht.nrw.de/taxonomy/term/33405';   // amtliche Anlagen der VV BauPrüfVO, wenn die AKNW-Seite nicht lesbar ist

/** Seiten, von denen die Vordrucke geholt werden, je Bundesland (Einstellung „vordrucke_quellen“, JSON { Land: Adresse }). NRW hat ab Werk
 *  die Seite der Architektenkammer (oder die frühere Einstellung „vordrucke_quelle“); andere Länder nur, wenn eine Adresse eingetragen ist. */
export function vordruckQuellen(quellen: unknown, nrwAlt: unknown = ''): Map<string, string> {
  let o: Record<string, unknown> = {};
  try { const x = JSON.parse(String(quellen || '{}')); if (x && typeof x === 'object' && !Array.isArray(x)) o = x as Record<string, unknown>; } catch { /* unlesbar: keine */ }
  const m = new Map<string, string>();
  for (const [land, url] of Object.entries(o)) { const u = String(url ?? '').trim(); if (/^https?:\/\//i.test(u)) m.set(land, u); }
  if (!m.has('Nordrhein-Westfalen')) m.set('Nordrhein-Westfalen', String(nrwAlt ?? '').trim() || QUELLE_NRW);
  return m;
}

const entitaeten = (t: string) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_g, n: string) => String.fromCharCode(Number(n)));
/** PDF-Links einer Seite: je Anlage (I/1 …) einer, sonst je Link – mit Nummer, Titel und Adresse. */
export function anlagenLesen(seite: string, basis: string): { schluessel: string; nr: string; titel: string; url: string }[] {
  const aus: { schluessel: string; nr: string; titel: string; url: string }[] = [], gesehen = new Map<string, number>();
  for (const m of seite.matchAll(/<a\s[^>]*href="([^"]+\.pdf(?:\?[^"]*)?)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: string; try { url = new URL(entitaeten(m[1]!), basis).toString(); } catch { continue; }
    let text = entitaeten(m[2]!.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    text = text.replace(/\s*\(?PDF\)?\s*(Nicht\s+)?[Bb]arrierefrei\s*$/, '').replace(/\s*\(\s*\)\s*$/, '').trim();
    const a = /Anlage\s+([IVX]+)\s*[/-]\s*(\d+(?:\.\d+)*[a-z]?)/.exec(text);
    const nr = a ? `${a[1]}/${a[2]}` : '', titel = a ? text.slice(a.index + a[0].length).replace(/^[\s–\-:]+/, '').trim() : text;
    const k = nr || url, alt = gesehen.get(k);
    if (alt !== undefined) { if (titel.length > aus[alt]!.titel.length) aus[alt]!.titel = titel; continue; }
    gesehen.set(k, aus.length);
    aus.push({ schluessel: k, nr, titel: titel || url.split('/').pop()!, url });
  }
  return aus;
}
/** Fassung aus Adresse oder Seite („01.09.2026“, „09/2026“). */
export function fassungVon(url: string, seite: string): string {
  let m = /\/(\d{2})(\d{2})(\d{4})-/.exec(url); if (m) return `${m[1]}.${m[2]}.${m[3]}`;
  m = /\/(20\d{2})(\d{2})_Bauantragsformulare/.exec(url); if (m) return `${m[2]}/${m[1]}`;
  m = /[Ff]assung vom\s*(\d{1,2}\.\d{1,2}\.\d{4})/.exec(seite); if (m) return m[1]!;
  m = /Am\s+(\d{1,2}\.\s*\S+\s+\d{4})\s+ist\s+das/.exec(seite); return m ? m[1]! : '';
}
