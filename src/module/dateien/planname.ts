// Pläne nach der Plannummerierung des Büros (wie bisher): Plannamen lesen, Planstände (Index) ordnen, CAD-Dateien zuordnen,
// Gewerk erkennen – für die Planliste, den Planversand und die Planversandliste. Reine Rechnung – im Browser und in den Tests gleich.
//
// Aufbau:  <Projekt> [<Kennung>] <Nummer> [INDEX <Buchstabe>] <Titel> [_<lfd. Nr.>]
//   Projekt   A526 (Buchstabe + drei Ziffern, ggf. mit Unterprojekt A450.2)
//   Kennung   optional: AA Außenanlage, ELT Elektro, FL Fliesenspiegel, FK Farbkonzept, P (…) Positionsplan, AP/IP Außen-/Innenputz, NA Nachtrag –
//             und jede andere aus ein bis drei kurzen Kürzeln (z. B. „BA GR“, Wunsch 17.12.2026: Pläne auch dann erkennen)
//   ohne Projekt: eine Plannummer mit mindestens vier Stellen irgendwo im Namen (z. B. „Grundriss 5.1.1.2 EG“) – Projekt leer
//   Nummer    Stellen nach Einstellung, ab Werk Phase . Variante . Planart . laufende Nummer (bei Grundrissen das Geschoss: 1 = KG, 2 = EG …)
//   INDEX B   Planstand – ohne Index der Ursprungsplan; der höchste Buchstabe ist der neueste Stand
import type { Werte } from '../../kern/modell';
import { ordnerEinsetzen, vorhandenenOrdnerFinden } from '../../kern/ablageordner';
import { ABLAGEROLLEN } from './beipackzettel';

export type Stelle = 'phase' | 'variante' | 'planart' | 'lfd' | 'egal';
export const STELLEN: { wert: Stelle; titel: string }[] = [{ wert: 'phase', titel: 'Leistungsphase' }, { wert: 'variante', titel: 'Gebäudetyp / Variante' },
  { wert: 'planart', titel: 'Planart' }, { wert: 'lfd', titel: 'laufende Nummer / Geschoss' }, { wert: 'egal', titel: '– ohne Bedeutung' }];

export interface PlanEinstellung {
  phasen: Record<string, string>; planarten: Record<string, string>; kennungen: Record<string, string>; stichworte: Record<string, string>;
  stellen: Stelle[]; maxMb: number;
}
/** Ab Werk wie bisher (Einstellungen der Plannamen). */
export const PLAN_AB_WERK: PlanEinstellung = {
  phasen: { 1: 'Bestand', 2: 'Vorentwurf', 3: 'Entwurf', 4: 'Genehmigungsplan', 5: 'Ausführungsplan', 6: 'Ausschreibung' },
  planarten: { 0: 'Lageplan', 1: 'Grundriss', 2: 'Ansicht', 3: 'Schnitt', 4: 'Detail', 5: 'Isometrie / Perspektive' },
  kennungen: { AA: 'Außenanlagen', ELT: 'Elektro', FL: 'Fliesen', FK: 'Maler', AP: 'Putz', IP: 'Putz' },
  stichworte: {
    Rohbau: 'bodenplatte, decke, fundament, rohbau, schal, bewehrung, mauerwerk, sturz, ringbalken',
    Zimmerer: 'balkenlage, dachstuhl, sparren, holzbau, zimmerer, pfetten',
    Dachdecker: 'dachdeck, dacheindeck, dachaufsicht',
    Abbruch: 'abbruch, rückbau, abriss, demontage',
    Elektro: 'elektro, beleuchtung, elt',
    HLS: 'hls, heizung, sanitär, lüftung, haustechnik, tga',
    Fenster: 'fenster',
    Trockenbau: 'trockenbau, abhangdecke, akustikdecke',
    Estrich: 'estrich',
    Fliesen: 'fliesen',
    Treppenbau: 'treppe',
    'alle Firmen': 'baustelleneinrichtung, be-plan',
  },
  stellen: ['phase', 'variante', 'planart', 'lfd'],
  maxMb: 20,
};
export const KENNUNG_NAME: Record<string, string> = { AA: 'Außenanlage', ELT: 'Elektro', FL: 'Fliesenspiegel', FK: 'Farbkonzept', P: 'Positionsplan', AP: 'Außenputz', IP: 'Innenputz', NA: 'Nachtrag zum Bauantrag' };
export const CAD = new Set(['.dwg', '.dxf', '.dwf', '.pln', '.ifc']);

/** Zeilen „Schlüssel = Wert“ (eine je Zeile) ↔ Zuordnung – so stehen Phasen, Planarten, Kennungen und Stichworte in den Einstellungen. */
export const zeilenLesen = (t: unknown): Record<string, string> => Object.fromEntries(String(t ?? '').split('\n').map((z) => z.split('=')).filter((x) => x.length >= 2 && x[0]!.trim())
  .map(([k, ...v]) => [k!.trim().slice(0, 40), v.join('=').trim().slice(0, 400)]));
export const zeilenText = (r: Record<string, string>) => Object.entries(r).map(([k, v]) => `${k} = ${v}`).join('\n');

/** Einstellungen des Büros (plan_einstellung) über der Vorgabe ab Werk – leere Felder gelten ab Werk. */
export function planEinstellung(w: Werte | undefined): PlanEinstellung {
  const je = (n: 'phasen' | 'planarten' | 'kennungen' | 'stichworte') => { const r = zeilenLesen(w?.[n]); return Object.keys(r).length ? r : PLAN_AB_WERK[n]; };
  const st = String(w?.stellen ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6) as Stelle[];
  const mb = Number(w?.max_mb);
  return { phasen: je('phasen'), planarten: je('planarten'), kennungen: je('kennungen'), stichworte: je('stichworte'),
    stellen: st.length ? st.map((x) => (STELLEN.some((s) => s.wert === x) ? x : 'egal')) : PLAN_AB_WERK.stellen,
    maxMb: Number.isFinite(mb) && mb > 0 ? Math.min(100, Math.round(mb)) : PLAN_AB_WERK.maxMb };
}

export interface PlanInfo { proj: string; kennung: string; nr: string; teile: string[]; index: string; titel: string; lfd: string; ext: string }
const KENNUNG = 'P\\s*\\([^)]*\\)|[A-Za-zÄÖÜäöü]{1,4}(?:[\\s_-]+[A-Za-zÄÖÜäöü]{1,4}){0,2}';
const KERN = `(?<proj>[A-Za-z]\\d{3}(?:\\.\\d+)*)[\\s_-]+(?:(?<gw>${KENNUNG})[\\s_-]+)?(?<nr>\\d+(?:[._]\\d+){1,5})(?!\\d)[._\\s-]*(?<rest>.*)$`;
const RX = new RegExp(`^${KERN}`, 'i'), RX2 = new RegExp(`(?<![A-Za-z0-9])${KERN}`, 'gi');
const RX3 = /(?<![\w.])(?<nr>\d{1,2}(?:\.\d{1,2}){3,5})(?!\.?\d)[._\s-]*(?<rest>.*)$/;   // ohne Projekt: nur mit Punkten, jede Stelle ein- oder zweistellig
const IDX = /(?:^|[\s_-])(?:INDEX|IDX)[\s_.-]*([A-Z])(?=$|[\s_.-])/i, LFD = /(?:^|[\s_-]+)(\d{1,3})$/;

/** Dateiname → Teile des Plannamens, oder null (passt nicht zum Schema). */
export function lies(dateiname: string): PlanInfo | null {
  const p = dateiname.lastIndexOf('.'), stamm = (p > 0 ? dateiname.slice(0, p) : dateiname).trim(), ext = p > 0 ? dateiname.slice(p).toLowerCase() : '';
  let m = RX.exec(stamm);
  if (!m) { const alle = [...stamm.matchAll(RX2)]; m = alle.at(-1) ?? null; }   // Plannummer mitten im Namen
  let davor = '';
  if (!m) { m = RX3.exec(stamm); if (m) davor = stamm.slice(0, m.index); }   // ohne Projekt: der Text davor gehört zum Titel
  if (!m?.groups) return null;
  let rest = [davor, m.groups.rest ?? ''].map((x) => x.trim()).filter(Boolean).join(' '), index = '', lfd = '';
  const mi = IDX.exec(rest);
  if (mi) { index = mi[1]!.toUpperCase(); rest = `${rest.slice(0, mi.index)} ${rest.slice(mi.index + mi[0].length)}`; }
  const ml = LFD.exec(rest);
  if (ml) { lfd = ml[1]!; rest = rest.slice(0, ml.index); }
  const teile = m.groups.nr!.split(/[._]/);
  let gw = (m.groups.gw ?? '').split(/\s+/).join(' ');
  gw = gw.toLowerCase().startsWith('p') && gw.includes('(') ? gw[0]!.toUpperCase() + gw.slice(1) : gw.toUpperCase();
  return { proj: (m.groups.proj ?? '').toUpperCase(), kennung: gw, nr: teile.join('.'), teile, index, titel: rest.replace(/_+/g, ' ').split(/\s+/).join(' ').replace(/^[\s.-]+|[\s.-]+$/g, ''), lfd, ext };
}

/** Laufende Nummer bei Grundrissen → Geschoss: 1 = KG, 2 = EG, 3 = 1. OG … */
export function geschoss(n: string): string {
  const z = Number(n);
  return !Number.isInteger(z) || z < 1 ? '' : z === 1 ? 'KG' : z === 2 ? 'EG' : `${z - 2}. OG`;
}

const worte = (s: string) => s.split(/[,;\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Gewerk aus Kennung, Inhalt von „P (…)“ oder Stichworten im Titel – mit Quelle; leer, wenn nichts passt. */
export function gewerkVon(info: { kennung?: string; titel?: string }, e: PlanEinstellung): { gewerk: string; quelle: string } {
  const kn = info.kennung ?? '', k = kn.split('(')[0]!.trim();
  for (const [kk, gw] of Object.entries(e.kennungen)) if (k && kk.toUpperCase() === k.toUpperCase() && gw) return { gewerk: gw, quelle: `Kennung ${k}` };
  let t = (info.titel ?? '').toLowerCase();
  if (kn.includes('(')) t = `${kn.split('(')[1]!.replace(/\)$/, '').toLowerCase()} ${t}`;   // Positionsplan „P (Fenster)“
  for (const [gw, ws] of Object.entries(e.stichworte)) for (const w of worte(ws)) if (new RegExp(`(?<![a-zäöüß])${esc(w)}`).test(t)) return { gewerk: gw, quelle: `Stichwort „${w}“` };
  return { gewerk: '', quelle: '' };
}

export interface Datei { pfad: string; groesse: number; geaendert: string }
export interface Stand { index: string; pdf: Datei | null; cad: Datei[]; kopien: number }
export interface Plan {
  key: string; proj: string; kennung: string; kennungName: string; nr: string; titel: string;
  phase: string; phaseName: string; variante: string; planart: string; planartName: string; lfd: string; geschoss: string;
  gewerk: string; gewerkQuelle: string; staende: Stand[];   // neuester Stand zuerst
  frei?: boolean;   // PDF ohne Plannummer – genauso versendbar
}
const name = (pfad: string) => pfad.split('/').pop()!;
const ordnerVon = (pfad: string) => pfad.split('/').slice(0, -1).join('/');
const rang = (i: string) => (i ? i.charCodeAt(0) - 64 : 0);
const endung = (n: string) => (n.includes('.') ? n.slice(n.lastIndexOf('.')).toLowerCase() : '');

/** Dateien des Projektordners → Pläne (mit Ständen) und PDFs ohne Plannummer. zuordnung: Gewerk von Hand je Plan (Schlüssel). */
export function ordnen(dateien: Datei[], e: PlanEinstellung, zuordnung: Record<string, string> = {}): Plan[] {
  const plaene = new Map<string, Plan & { _st: Map<string, { index: string; pdfs: Datei[]; cad: Datei[] }>; _rang: number }>();
  const sonst: Datei[] = [], cadFrei = new Map<string, Datei[]>();
  const stamm = (d: Datei) => `${ordnerVon(d.pfad)}|${name(d.pfad).replace(/\.[^.]*$/, '').trim().toLowerCase()}`;
  for (const d of dateien) {
    const n = name(d.pfad), i = lies(n), ext = endung(n);
    if (!i) { if (ext === '.pdf') sonst.push(d); else if (CAD.has(ext)) cadFrei.set(stamm(d), [...(cadFrei.get(stamm(d)) ?? []), d]); continue; }
    const key = `${i.proj}|${i.kennung}|${i.nr}`;
    let p = plaene.get(key);
    if (!p) {
      const W: Partial<Record<Stelle, string>> = {};
      e.stellen.forEach((s, k) => { if (s !== 'egal' && !(s in W) && i.teile[k] != null) W[s] = i.teile[k]; });
      const pa = W.planart ?? '', lfd = W.lfd ?? '';
      p = { key, proj: i.proj, kennung: i.kennung, kennungName: KENNUNG_NAME[i.kennung.split('(')[0]!.trim().toUpperCase()] ?? '', nr: i.nr, titel: i.titel,
        phase: W.phase ?? '', phaseName: e.phasen[W.phase ?? ''] ?? '', variante: W.variante ?? '', planart: pa, planartName: pa ? e.planarten[pa] ?? '' : '', lfd,
        geschoss: pa === '1' && /^\d+$/.test(lfd) && Number(lfd) <= 7 && !i.kennung.toUpperCase().startsWith('AA') ? geschoss(lfd) : '',
        gewerk: '', gewerkQuelle: '', staende: [], _st: new Map(), _rang: -1 };
      plaene.set(key, p);
    }
    const st = p._st.get(i.index) ?? p._st.set(i.index, { index: i.index, pdfs: [], cad: [] }).get(i.index)!;
    if (ext === '.pdf') {
      st.pdfs.push(d);
      if (rang(i.index) >= p._rang && i.titel) { p.titel = i.titel; p._rang = rang(i.index); }   // Titel vom neuesten Stand
    } else if (CAD.has(ext)) st.cad.push(d);
  }
  const aus: Plan[] = [];
  for (const { _st, _rang, ...p } of plaene.values()) {
    // mehrere PDFs desselben Stands (Kopien in anderen Ordnern, lfd. Nr.): die jüngste Datei ist der Plan
    p.staende = [..._st.values()].sort((a, b) => rang(b.index) - rang(a.index)).map((s) => {
      const pdfs = [...s.pdfs].sort((a, b) => b.geaendert.localeCompare(a.geaendert));
      return { index: s.index, pdf: pdfs[0] ?? null, cad: s.cad, kopien: Math.max(0, pdfs.length - 1) };
    }).filter((s) => s.pdf || s.cad.length);
    if (!p.staende.some((s) => s.pdf)) continue;   // nur CAD-Dateien: kein Plan zum Versenden
    if (!p.titel) p.titel = [p.planartName, p.geschoss].filter(Boolean).join(' ');   // nur Nummer im Namen (z. B. „A497 BA GR 4.1.1.2 103“): Titel aus Planart und Geschoss
    const g = zuordnung[p.key];
    Object.assign(p, g ? { gewerk: g, gewerkQuelle: 'zugeordnet' } : (({ gewerk, quelle }) => ({ gewerk, gewerkQuelle: quelle }))(gewerkVon(p, e)));
    aus.push(p);
  }
  const zahlen = (nr: string) => nr.split('.').map((x) => Number(x) || 0);
  aus.sort((a, b) => a.proj.localeCompare(b.proj) || zahlen(a.nr).reduce((r, x, k) => r || x - (zahlen(b.nr)[k] ?? 0), 0) || a.nr.length - b.nr.length || a.kennung.localeCompare(b.kennung));
  // PDFs ohne Plannummer (wie bisher): genauso versendbar, Gewerk aus Stichworten, CAD-Datei gleichen Namens im selben Ordner
  for (const d of [...sonst].sort((a, b) => b.geaendert.localeCompare(a.geaendert))) {
    const titel = name(d.pfad).replace(/\.[^.]*$/, '').replace(/_+/g, ' ').split(/\s+/).join(' '), key = `f:${d.pfad}`, g = zuordnung[key];
    const gw = g ? { gewerk: g, quelle: 'zugeordnet' } : gewerkVon({ titel }, e);
    aus.push({ key, proj: '', kennung: '', kennungName: '', nr: '', titel, phase: '', phaseName: '', variante: '', planart: '', planartName: '', lfd: '', geschoss: '',
      gewerk: gw.gewerk, gewerkQuelle: gw.quelle, staende: [{ index: '', pdf: d, cad: cadFrei.get(stamm(d)) ?? [], kopien: 0 }], frei: true });
  }
  return aus;
}

/** Eine Zeile der Planliste in der Mail und in der Planversandliste (wie bisher). */
export interface Versandplan { name: string; pfad: string; nr: string; index: string; titel: string; kennung: string; cad: string[] }
export const planzeile = (x: Versandplan) =>
  `– ${[x.kennung, x.nr].filter(Boolean).join(' ')}${x.index ? ` Index ${x.index}` : ''} ${x.titel} – [${x.name}]${x.cad.length ? ` (+ CAD: ${x.cad.join(', ')})` : ''}`.replace(/\s+/g, ' ').replace('– –', '–').trim();
export const versandplan = (p: Plan, s: Stand, mitCad: boolean): Versandplan => ({ name: name(s.pdf!.pfad), pfad: s.pdf!.pfad, nr: p.nr, index: s.index, titel: p.titel, kennung: p.kennung,
  cad: mitCad ? s.cad.map((c) => name(c.pfad)) : [] });

/** Gehört die Firma zum Gewerk des Plans? „alle Firmen“ passt immer; sonst Teilwort in beide Richtungen („HLS“ ↔ „HLS-Installation“). */
export function firmaPasst(gewerk: string, firmaGewerke: string[]): boolean {
  const g = gewerk.trim().toLowerCase();
  if (!g) return false;
  if (g === 'alle' || g === 'alle firmen') return true;
  return firmaGewerke.some((x) => !!x && (x.toLowerCase().includes(g) || (x.length > 2 && g.includes(x.toLowerCase()))));
}

/** Plotauftrag (wie bisher): das Anschreiben aus den Optionen. */
export interface PlotOptionen { saetze: number; farbe: 'farbe' | 'sw'; foto: boolean; gefaltet: boolean; gelocht: boolean; lieferung: 'abholen' | 'baustelle' | 'buero'; adresse: string; hinweis: string }
// Druck ab Werk schwarz-weiß (Wunsch 14.12.2026); wer einmal „Farbe“ wählt, behält es beim nächsten Auftrag (gemerkt)
export const PLOT_AB_WERK: PlotOptionen = { saetze: 1, farbe: 'sw', foto: false, gefaltet: true, gelocht: false, lieferung: 'abholen', adresse: '', hinweis: '' };
export function plotText(o: PlotOptionen, bauvorhaben: string): string {
  const art = [o.saetze > 1 ? `${o.saetze} Sätze` : '1 Satz', o.farbe === 'sw' ? 'schwarz-weiß' : 'farbig', o.foto ? 'als Fotodruck' : '', o.gefaltet ? 'gefaltet' : 'ungefaltet (gerollt)', o.gelocht ? 'gelocht' : ''].filter(Boolean);
  const wie = art.length > 1 ? `${art.slice(0, -1).join(', ')} und ${art.at(-1)}` : art[0];
  const li = o.lieferung === 'baustelle' ? `Bitte liefern Sie die Pläne an die Baustelle${o.adresse ? ` (${o.adresse})` : ''} und geben Sie uns kurz Bescheid.`
    : o.lieferung === 'buero' ? 'Bitte liefern Sie die Pläne in unser Büro.' : 'Wir holen die Pläne bei Ihnen ab – bitte geben Sie uns kurz Bescheid, wann sie fertig sind.';
  return `{anrede}\n\nbitte plotten Sie die angehängten Pläne zum Bauvorhaben ${bauvorhaben}:\n\n{planliste}\n\nAusführung: ${wie}.${o.hinweis ? `\n\n${o.hinweis}` : ''}\n\n${li}\n\nMit freundlichen Grüßen\n\n{signatur}`;
}
export const PLANVERSAND_VORLAGE = { betreff: 'Pläne {bauvorhaben}',
  text: '{anrede}\n\nanbei erhalten Sie folgende Pläne zum Bauvorhaben {bauvorhaben}:\n\n{planliste}\n\nBitte prüfen Sie die Unterlagen und arbeiten Sie ab sofort nur noch nach diesen Planständen. Bei Unklarheiten melden Sie sich bitte rechtzeitig vor Ausführung.\n\nMit freundlichen Grüßen\n\n{signatur}' };

/** Neuester PDF-Stand je Plan (für „Pläne nicht versendet“): je Zeile Pfad, Name, Index, Datum, Gewerk – durch Tabulator getrennt, nach Pfad sortiert. */
export interface PlanStandZeile { pfad: string; name: string; index: string; datum: string; gewerk: string }
export function planStaende(plaene: Plan[]): PlanStandZeile[] {
  return plaene.flatMap((p) => { const s = p.staende.find((x) => x.pdf); return s ? [{ pfad: s.pdf!.pfad, name: [p.nr || p.key, p.titel].filter(Boolean).join(' ').trim() || name(s.pdf!.pfad),
    index: s.index, datum: s.pdf!.geaendert.slice(0, 10), gewerk: p.gewerk }] : []; }).sort((a, b) => a.pfad.localeCompare(b.pfad));
}
/** Der Stand als Text, wie ihn das Feld (Langtext) speichert – ohne Leerraum am Ende (kern/modell.ts kürzt ihn beim Speichern). Sonst
 *  stimmte der gespeicherte Stand nie mit dem gerechneten überein, und die Planliste schrieb ihn endlos neu (Fehler 10.12.2026: Klicks
 *  in „Pläne“ gingen verloren, weil die Liste ständig neu gezeichnet wurde). */
export const planStandText = (l: PlanStandZeile[]) => l.map((x) => [x.pfad, x.name, x.index, x.datum, x.gewerk].map((t) => t.replace(/[\t\n]/g, ' ')).join('\t')).join('\n').trimEnd();
export const planStandLesen = (t: unknown): PlanStandZeile[] => String(t ?? '').split('\n').filter(Boolean).map((z) => { const [pfad = '', nm = '', index = '', datum = '', gewerk = ''] = z.split('\t'); return { pfad, name: nm, index, datum, gewerk }; });

/** Ordner, die die Planliste ab Werk nicht liest (wie bisher): Fotos, Bautagebuch, Papierkorb. */
export const OHNE_AB_WERK = /(^|\/)[^/]*(foto|photo|bautagebuch|papierkorb|\$recycle)[^/]*(\/|$)/i;
/** Liest die Planliste diese Datei bzw. diesen Ordner nicht? eigen: die Ordner des Projekts (aus) statt ab Werk. Ab Werk nur der Planordner
 *  des Projekts (Wunsch 14.12.2026), wenn es ihn gibt – sonst alles außer Fotos und Bautagebuch. */
export const ohnePlaene = (pfad: string, eigen: boolean, aus: string[], planordner = '') => (eigen ? aus.some((o) => pfad === o || pfad.startsWith(`${o}/`))
  : OHNE_AB_WERK.test(pfad) || (!!planordner && pfad !== planordner && !pfad.startsWith(`${planordner}/`)));
/** Ordner der Pläne: die Regel des Büros, sonst ab Werk (Ablage-Rolle „Pläne“) */
export const planMuster = (regel: string) => regel.trim() || ABLAGEROLLEN.find((r) => r.id === 'plaene')!.ordner;
/** Der Planordner des Projekts (Ablage-Rolle „Pläne“ mit der Regel des Büros), so wie er unter den Ordnern der Dateien heißt – '' ohne ihn. */
export function planordnerIn(dateien: Datei[], muster: string, projektnummer: string): string {
  const ordner = [...new Set(dateien.flatMap((d) => { const t = d.pfad.split('/').slice(0, -1); return t.map((_, i) => t.slice(0, i + 1).join('/')); }))];
  const o = vorhandenenOrdnerFinden(ordnerEinsetzen(muster, { projekt: projektnummer }), ordner, projektnummer);
  return ordner.includes(o) ? o : '';
}
/** Alle Ordner mit PDFs darunter (auch die Ordner dazwischen), mit der Zahl der PDFs – für die Ordnerwahl der Planliste. */
export function planOrdner(dateien: Datei[]): { pfad: string; tiefe: number; anzahl: number }[] {
  const n = new Map<string, number>();
  for (const d of dateien) {
    if (endung(d.pfad) !== '.pdf') continue;
    const teile = d.pfad.split('/').slice(0, -1);
    for (let i = 1; i <= teile.length; i++) { const o = teile.slice(0, i).join('/'); n.set(o, (n.get(o) ?? 0) + 1); }
  }
  return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de', { numeric: true })).map(([pfad, anzahl]) => ({ pfad, tiefe: pfad.split('/').length - 1, anzahl }));
}
