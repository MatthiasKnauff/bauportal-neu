// Kosten aus Excel einlesen (wie bisher, Mock „Excel-Kostenberechnung“ XL-0 … XL-8 alle A): die alte Liste der Kollegen nach
// DIN 276-1:2008-12 – je Kostengruppe der 3. Ebene ein Nettobetrag, oft als „=1296+12568,5+…“ – wird nur gelesen, nie gespeichert.
// Ergebnis: je Einzelbetrag eine Zeile mit der Kostengruppe nach DIN 276:2018-12 (umgesetzt, „war …“), dazu die Befunde: Rechenfehler der
// Liste, Gefahr doppelter Summen, fragliche Zuordnung (mit Vorschlag), übliche Lücken, Werte aus fremden Dateien.
// Daraus wird ein Stand der Kostenermittlung (Zeilen wie Bauteile: 1 psch × Betrag). Reine Rechnung: im Browser und in den Tests gleich.
import { spaltenName, zelleBei, type Zellen } from '../../kern/tabellendatei';
import type { Basiszeile } from './rechnen';

/** DIN 276-1:2008-12 → DIN 276:2018-12 (3. Ebene; nur, was sich geändert hat). 700er nach Inhalt (Objektplanung, Fachplanung, Allgemeine
 *  Baunebenkosten 2018), Finanzierung 760 → KG 800. Jede Umsetzung wird gemeldet. */
export const UM: Record<string, string> = {
  324: '322', 325: '324', 326: '325', 327: '326',                                  // Gründung: Unterböden/Bodenplatten, Beläge, Abdichtung, Dränagen
  352: '353', 353: '354',                                                          // Decken: 352 ist jetzt „Deckenöffnungen“
  370: '380', 371: '381', 372: '382', 379: '389',                                  // Baukonstruktive Einbauten (370 ist jetzt Infrastruktur)
  474: '473', 475: '474', 476: '472', 477: '475', 478: '476',                      // Nutzungsspezifische Anlagen
  484: '481', 483: '481',                                                          // Gebäudeautomation
  512: '511',                                                                      // Geländeflächen → Erdbau
  520: '530', 521: '531', 522: '532', 523: '533', 524: '534', 525: '535', 526: '536', 527: '539', 529: '539',
  530: '540', 531: '541', 532: '542', 533: '543', 534: '544', 535: '545', 536: '546', 537: '549', 538: '548', 539: '549',
  540: '550', 541: '551', 542: '552', 543: '559', 544: '559', 545: '559', 546: '554', 547: '559', 548: '559', 549: '559',
  550: '560', 551: '561', 552: '562', 559: '569',
  560: '580', 561: '589', 562: '589', 569: '589',
  572: '571', 573: '572', 574: '573', 575: '574', 576: '573',
  611: '610', 612: '620', 619: '690', 620: '640', 621: '640', 622: '640', 623: '640', 629: '640',
  733: '731', 734: '733', 735: '741', 736: '742',
  741: '743', 742: '743', 743: '744', 744: '745', 745: '746', 746: '747', 747: '714', 749: '761',
  760: '800', 761: '810', 762: '820', 763: '830', 769: '890',
  770: '760', 771: '762', 772: '763', 773: '764', 774: '765', 775: '766', 779: '769',
};
/** Lücken, die bei einem Gebäude fast immer Kosten haben (Kennzahl 2018). */
const LUECKEN: [string, string][] = [['391', 'Baustelleneinrichtung'], ['743', 'Bauphysik (Wärmeschutznachweis)'], ['744', 'Geotechnik (Baugrundgutachten)'], ['745', 'Vermessung / Einmessung']];

export type BefundArt = 'rechenfehler' | 'gefahr' | 'pruefen' | 'luecke' | 'ohne_aufteilung' | 'umgesetzt';
export interface Befund { art: BefundArt; kg: string; text: string; nach?: string }
export interface ExcelZeile { id: string; kg: string; kgAlt: string; name: string; nameAlt: string; betrag: number; nr: number; extern: boolean }
export interface ExcelStand { datei: string; zeilen: ExcelZeile[]; befunde: Befund[]; summe: number; liste: string[]; namenAlt: Record<string, string> }

const eur = (v: number) => `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
/** Zahl aus einer Zelle (Zahl oder Text „1.234,56“), sonst null. */
function zahl(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return /^-?[\d.]+(,\d+)?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : null;
}
/** „1296+12568.5+1200“ → [1296, 12568.5, 1200] – nur Zahlen mit + und –; sonst null. */
export function einzelbetraege(formel: string | null): number[] | null {
  if (!formel || !/^\+?\s*[-+]?\d+(?:[.,]\d+)?(?:\s*[-+]\s*\d+(?:[.,]\d+)?)*\s*$/.test(formel)) return null;
  const s = formel.replace(/\s/g, '').replace(/,/g, '.');
  return (/^[+-]/.test(s) ? s : `+${s}`).match(/[-+]\d+(?:\.\d+)?/g)!.map(Number);
}
const kgVon = (v: unknown) => { const s = typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v ?? '').trim(); return /^[1-8]\d\d$/.test(s) ? s : ''; };

/** Die Liste lesen: Spalte A die Kostengruppe, B die Bezeichnung, „netto“ (Überschrift) der Betrag, „×1,19“ die Bruttospalte. */
export function excelLesen(datei: string, Z: Zellen): ExcelStand {
  const zellen = [...Z.entries()].map(([k, c]) => { const [r, s] = k.split(',').map(Number) as [number, number]; return { r, s, ...c }; }).sort((a, b) => a.r - b.r || a.s - b.s);
  const mx = Math.max(0, ...zellen.map((z) => z.r));
  const spNetto = zellen.find((z) => typeof z.wert === 'string' && z.wert.toLowerCase().includes('netto'))?.s ?? 5;
  const spBrutto = zellen.find((z) => z.formel && /^\$?E\$?\d+\*1[.,]19$/.test(z.formel))?.s ?? 3;
  const summen: [string, number, number][] = [];
  for (const z of zellen) for (const m of (z.formel ?? '').matchAll(/SUM\(\$?([A-Z]+)\$?(\d+):\$?[A-Z]+\$?(\d+)\)/g)) summen.push([m[1]!, Number(m[2]), Number(m[3])]);
  const zeilen: ExcelZeile[] = [], befunde: Befund[] = [], kgZeile = new Map<string, number>(), namenAlt: Record<string, string> = {};
  let nr = 0;
  for (let r = 1; r <= mx; r++) {
    const kg = kgVon(zelleBei(Z, r, 1)?.wert); if (!kg) continue;
    const nm = String(zelleBei(Z, r, 2)?.wert ?? '').trim(), c = zelleBei(Z, r, spNetto), v = c?.wert ?? null, f = c?.formel ?? null;
    kgZeile.set(kg, r);
    if (nm) namenAlt[kg] = nm.slice(0, 200);   // Bezeichnung der Liste (2008) – für die Ausgabe nach 2008 (Honorar)
    const bf = zelleBei(Z, r, spBrutto)?.formel ?? null;
    if (kg[2] !== '0' && '1234567'.includes(kg[0]!) && !bf && !f && zahl(v) == null)
      befunde.push({ art: 'rechenfehler', kg, text: `${kg} ${nm}: keine Formel – ein Betrag hier fehlt in der Summe der Liste` });
    const m = /^\$?E\$?(\d+)\*1[.,]19$/.exec(bf ?? '');
    if (m && Number(m[1]) !== r) befunde.push({ art: 'rechenfehler', kg, text: `${kg} ${nm}: die Formel zeigt auf Zeile ${m[1]} statt ${r} – der Betrag zählt dort nie` });
    const teile = einzelbetraege(f), betrag = zahl(v) ?? (teile ? teile.reduce((s, x) => s + x, 0) : null);   // Formel aus Zahlen ohne gespeichertes Ergebnis: selbst rechnen
    if (!betrag) continue;
    const extern = !!f && (f.includes('[') || f.includes('!')), neu = UM[kg] ?? kg;
    (teile && teile.length > 1 ? teile : [betrag]).forEach((b, k, a) => {
      zeilen.push({ id: `xl:${++nr}`, kg: neu, kgAlt: kg, nameAlt: nm, name: a.length > 1 ? `Betrag ${k + 1}` : nm, betrag: Math.round(b * 100) / 100, nr: k + 1, extern });
    });
    if (extern) befunde.push({ art: 'ohne_aufteilung', kg: neu, text: `${kg} ${nm}: der Betrag (${eur(betrag)}) kommt aus einer anderen Datei, die nicht dabei war – nur die Summe wird übernommen` });
    if (neu !== kg) befunde.push({ art: 'umgesetzt', kg: neu, text: `${kg} „${nm}“ → ${neu} (DIN 276:2018)` });
  }
  // Kostengruppen mit Betrag, die in keiner Summe der Liste stehen
  const bereiche = summen.filter(([s]) => s === spaltenName(spBrutto));
  if (bereiche.length) for (const [kg, r] of kgZeile) if (kg[2] !== '0' && !bereiche.some(([, a, b]) => a <= r && r <= b))
    befunde.push({ art: 'rechenfehler', kg: UM[kg] ?? kg, text: `${kg}: steht in keiner Summe der Liste – ein Betrag hier fehlt im Ergebnis` });
  // Überschriften (x10) mit eigener Formel über Zeilen mit Kostengruppen: Gefahr, doppelt zu zählen
  for (const [kg, r] of kgZeile) if (kg[2] === '0' && kg[1] !== '0' && zelleBei(Z, r, spBrutto)?.formel && [...kgZeile.keys()].some((k) => k.slice(0, 2) === kg.slice(0, 2) && k !== kg))
    befunde.push({ art: 'gefahr', kg: UM[kg] ?? kg, text: `${kg}: die Überschrift rechnet selbst mit – ein Betrag hier und darunter zählte doppelt` });
  const hat = new Set(zeilen.map((z) => z.kg)), summe = (k: string) => zeilen.filter((z) => z.kg === k).reduce((s, z) => s + z.betrag, 0);
  if (summe('441')) befunde.push({ art: 'pruefen', kg: '441', nach: '444', text: `441 Hoch- und Mittelspannungsanlagen (${eur(summe('441'))}) – bei Wohn- und kleinen Gebäuden ist das meist 444 Niederspannungsinstallation` });
  if (summe('429') && !['421', '422', '423'].some((k) => hat.has(k))) befunde.push({ art: 'pruefen', kg: '429', text: `429 Wärmeversorgung, sonstiges (${eur(summe('429'))}) – üblich ist die Aufteilung auf 421 Wärmeerzeugung, 422 Verteilung, 423 Heizflächen` });
  if (zeilen.some((z) => z.kg[0] === '3' || z.kg[0] === '4')) for (const [k, t] of LUECKEN) if (!hat.has(k)) befunde.push({ art: 'luecke', kg: k, text: `${k} ${t}: 0 € – beim Bauen meist nötig` });
  return { datei: datei.slice(0, 200), zeilen, befunde, summe: Math.round(zeilen.reduce((s, z) => s + z.betrag, 0) * 100) / 100,
    liste: [...new Set([...kgZeile.keys()].map((k) => UM[k] ?? k))].sort(), namenAlt };
}

/** Vorschlag übernehmen (z. B. 441 → 444): die Zeilen der Kostengruppe wandern, der Befund ist erledigt. */
export function vorschlagNehmen(s: ExcelStand, b: Befund): ExcelStand {
  if (!b.nach) return s;
  return { ...s, zeilen: s.zeilen.map((z) => (z.kg === b.kg ? { ...z, kg: b.nach! } : z)), befunde: s.befunde.filter((x) => x !== b) };
}

/** Zeilen der Kostenermittlung aus der Liste: 1 psch × Betrag (überschreibbar wie jeder Preis), ohne Spanne. */
export const excelZeilen = (s: ExcelStand): Basiszeile[] => s.zeilen.map((z) => ({
  schluessel: z.id, art: 'excel', kg: z.kg, aufbau: '', element: '', name: z.name === z.nameAlt || !z.nameAlt ? z.name : `${z.nameAlt} – ${z.name}`,
  einheit: 'psch', menge: 1, ep: z.betrag, epVon: null, epBis: null, quelle: 'hand' }));
/** Was an der Kostenermittlung bleibt (Feld „excel“): Datei, Befunde (gelesen?), Kostengruppen und Bezeichnungen der alten Liste, je Zeile
 *  die Kostengruppe der Liste („war …“) – die Beträge selbst stehen im Stand. */
export interface ExcelMeta { datei: string; befunde: Befund[]; liste: string[]; namenAlt: Record<string, string>; war: Record<string, string>; gelesen?: boolean }
export const excelMeta = (s: ExcelStand) => JSON.stringify({ datei: s.datei, befunde: s.befunde, liste: s.liste, namenAlt: s.namenAlt,
  war: Object.fromEntries(s.zeilen.filter((z) => z.kgAlt !== z.kg).map((z) => [z.id, z.kgAlt])) } satisfies ExcelMeta);
export function excelMetaLesen(t: unknown): ExcelMeta | null {
  if (!t) return null;
  try { return JSON.parse(String(t)) as ExcelMeta; } catch { return null; }
}
