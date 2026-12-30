// Was ein Plan über die Außenwand sagt (Konzept, Ebene 2: Aussagen mit Beleg; Entscheidung von Matthias, 24.12.2026: „nur Eindeutiges automatisch“, alles
// Übrige beantwortet ein Mensch – die KI darf dazu etwas vorschlagen): Aus den Schichten einer Wand folgen Bauart, Baustoff und Dicke der tragenden Schicht
// und ob sie gedämmt ist. Die Worte dafür kommen aus dem Katalog „Bestandsaufbauten nach Baualter“: Nennt der Plan genau einen seiner Baustoffe, der in der
// Bauzeit üblich war, ist es der. „Mauerwerk“ allein sagt nicht, woraus – das bleibt offen. Reine Rechnung ohne Datenbank und ohne KI.
import { kommaText, rundAuf } from '../../kern/werttext';
import { lesbar } from '../kataloge/schichten';
import type { Werte } from '../../kern/modell';
import type { Wert } from './aussagen';
import type { Bestandsbauart, Wandlage } from './bestand';

/** Ab dieser Luftschicht (cm) lässt sich eine zweischalige Wand ausblasen (Katalogposition und ihre Quellen). */
export const LUFT_MIN = 4;
/** Eine Schicht der Wand, wie sie im Gebäudemodell steht: von außen nach innen, Dicke in cm. */
export interface PlanSchicht { material: string; dicke: number | null; beleg: string | null; /** die Zeile selbst (λ, Baustoff, Gefach) mit dem Beleg je Feld – für den geplanten Aufbau dieser Wand */ werte?: Werte; belege?: Record<string, string> }
type Klasse = 'schale' | 'mauer' | 'beton' | 'daemmung' | 'luft' | 'putz' | 'belag';
// das Genauere zuerst: „Dämmziegel“ ist Mauerwerk, „Porenbeton“ kein Beton, „Dämmputz“ Putz
const KLASSEN: [Klasse, RegExp][] = [['belag', /riemchen|anstrich|farbe|tapete|fliesen|gipskarton|gipsfaser|folie|dampf|spachtel|kleber|armierung/i], ['schale', /verblend|klinker|vormauer/i], ['putz', /putz/i],
  ['mauer', /mauer|ziegel|kalksand|bruchstein|naturstein|hohlblock|planstein|planblock|porenbeton|gasbeton|leichtbeton|bims/i], ['beton', /beton/i], ['luft', /luft/i],
  ['daemmung', /dämm|polystyrol|styropor|steinwolle|glaswolle|mineralwolle|mineralfaser|holzfaser|schaumglas|resol|neopor|\b(EPS|XPS|PUR|PIR|MW)\b/i]];
const klasse = (text: string): Klasse | null => KLASSEN.find(([, rx]) => rx.test(text))?.[0] ?? null;
/** Eigenschaften der Außenwand, zu denen ein Plan mit seinen Schichten etwas sagen kann. */
export const WAND_IM_PLAN = ['bauart', 'wandbaustoff', 'dicke_cm', 'zwischenraum', 'luftschicht_cm', 'gedaemmt', 'daemmung_cm'];
/** Bauarten, die der Plan beim Namen nennt – ihre Schichten führt der Katalog nicht einzeln. */
const BEIM_NAMEN: [string, RegExp][] = [['fachwerk', /fachwerk/i], ['holz', /holz(ständer|tafel|rahmen)/i], ['platte', /beton-?\s?fertigteil|fertigteil\w* aus beton|großtafel/i]];

const glatt = (t: string) => t.toLowerCase().replace(/[\s\-–]/g, '');
/** Unter welchen Namen ein Text einen Baustoff des Katalogs nennt – der Katalog führt mitunter zwei zusammen („Hohlblock oder Hochlochziegel“). */
const namenVon = (w: string): string[] => w.split(/ oder /).map(glatt);
/** Der Baustoff des Katalogs, den ein Text nennt: genau einer, und einer, der in der Bauzeit üblich war – sonst null. Nennt der Text den genaueren Namen
 *  („Leicht-Hochlochziegel“), zählt der kürzere darin nicht. */
export function baustoffIm(text: string, bauart: Bestandsbauart | undefined): string | null {
  const t = glatt(lesbar(text)), optionen = bauart?.find((s) => s.id === 'trag')?.optionen ?? [];
  const treffer = [...new Set(optionen.map((o) => o.w))].flatMap((w) => namenVon(w).filter((x) => t.includes(x)).map((x) => ({ w, x })));
  const eigen = [...new Set(treffer.filter((a) => !treffer.some((b) => b.x !== a.x && b.x.includes(a.x))).map((a) => a.w))];
  return eigen.length === 1 && optionen.some((o) => o.w === eigen[0] && o.ueblich) ? eigen[0]! : null;
}

/** Was die Schichten einer Außenwand eindeutig sagen (Eigenschaft → Wert); leer, wenn sich eine Schicht nicht einordnen lässt oder die Folge zu keiner Bauart passt. */
export function wandLesen(schichten: PlanSchicht[], bauarten: Record<string, Bestandsbauart>): Record<string, Wert> {
  const name = BEIM_NAMEN.find(([art, rx]) => bauarten[art] && schichten.some((s) => rx.test(s.material))); if (name) return { bauart: name[0] };
  const l = schichten.map((s) => ({ ...s, k: klasse(lesbar(s.material)) })); if (l.some((s) => !s.k)) return {};
  const stein = l.flatMap((s, i) => (s.k === 'mauer' || s.k === 'schale' ? [i] : [])); if (!stein.length || stein.length > 2 || l.some((s) => s.k === 'beton')) return {};
  const cm = (i: number) => (l[i]!.dicke && l[i]!.dicke! > 0 ? l[i]!.dicke! : null), trag = stein.at(-1)!, davor = l.slice(0, trag), stoff = (bauart: string): Record<string, Wert> => { const w = baustoffIm(l[trag]!.material, bauarten[bauart]); return w ? { wandbaustoff: w } : {}; };
  if (stein.length === 2) {
    // zwei Schalen: dazwischen Luft oder Dämmung, oder die äußere ist beim Namen genannt
    const zwischen = l.slice(stein[0]! + 1, trag).filter((s) => s.k === 'luft' || s.k === 'daemmung'); if (!zwischen.length && l[stein[0]!]!.k !== 'schale') return {};
    const kern = (bauarten.zweischalig ?? []).find((s) => s.id === 'kern')?.optionen ?? [], einer = zwischen.length === 1 ? zwischen[0]! : null;
    const o = einer && (einer.k === 'luft' ? kern.find((x) => x.art === 'luftschicht') : kern.find((x) => x.art === 'kerndaemmung' && x.d === einer.dicke));
    return { bauart: 'zweischalig', ...stoff('zweischalig'), ...(o ? { zwischenraum: o.w, ...(einer!.k === 'luft' && l.every((s) => s.k !== 'daemmung') ? { gedaemmt: 'nein' } : {}) } : {}), ...(einer?.k === 'luft' && einer.dicke && einer.dicke > 0 ? { luftschicht_cm: einer.dicke } : {}) };
  }
  if (l[trag]!.k === 'schale') return {};   // eine Vormauerschale allein trägt nichts
  // eine Schale: Was außen vor ihr an Dämmung liegt, ist die vorhandene. Liegt der Putz auf dem Stein, ist außen keine – ist nur der Stein gezeichnet, sagt der Plan dazu nichts
  const aussen = davor.filter((s) => s.k === 'daemmung'), dicke = aussen.every((s) => s.dicke) ? aussen.reduce((m, s) => m + s.dicke!, 0) : 0;
  return { bauart: 'einschalig', ...stoff('einschalig'), ...(cm(trag) ? { dicke_cm: cm(trag)! } : {}),
    ...(aussen.length ? { gedaemmt: 'ja', ...(dicke ? { daemmung_cm: dicke } : {}) } : davor.some((s) => s.k === 'putz') && l.every((s) => s.k !== 'daemmung') ? { gedaemmt: 'nein' } : {}) };
}

/** Der Baustoff, mit dem eine Schicht aus dem Plan rechnet, solange an ihr selbst keiner steht: der, der für dieses Haus angenommen ist – für die tragende Schicht,
 *  wenn der Plan nicht sagt, woraus sie ist („Mauerwerk“) oder denselben nennt, und für Putz. Sagt er etwas anderes, bleibt der Rechenwert offen. */
export function stoffeZu(plan: PlanSchicht[], heute: Wandlage[]): (string | undefined)[] {
  const k = plan.map((s) => klasse(lesbar(s.material))), trag = k.lastIndexOf('mauer'), h = heute.findIndex((l) => l.id === 'trag'), namen = (l: Wandlage) => namenVon(l.text.replace(/\s*[\d.,]+\s*cm$/, ''));
  if (trag < 0 || h < 0) return plan.map(() => undefined);
  const putz = (von: number, bis: number) => heute.slice(von, bis).find((l) => /putz/i.test(`${l.name} ${l.text}`))?.stoff;
  return plan.map((s, i) => {
    const t = lesbar(s.material);
    if (i === trag) return /^\s*mauerwerk[\s\d.,cm]*$/i.test(t) || namen(heute[h]!).some((x) => glatt(t).includes(x)) ? heute[h]!.stoff : undefined;
    return k[i] === 'putz' && !/dämm/i.test(t) ? (i < trag ? putz(0, h) : putz(h + 1, heute.length)) : undefined;
  });
}
/** Lässt sich das Geplante an die eigenen Schichten der Wand setzen? Nur, wenn außen oder innen etwas dazukommt und von außen höchstens die alte Dämmung mit ihrem Putz
 *  geht – die muss der Plan dann auch zeigen; zeigt er eine, von der die Rechnung nichts weiß, geht es nicht. Liefert, was davor und was dahinter kommt und ab welcher
 *  Schicht des Plans die Wand bleibt; null: Es gilt der Aufbau für das ganze Haus. Wird die Luftschicht ausgeblasen, muss der Plan sie zeigen, breit genug: `kern` ist die
 *  Kerndämmung in ihrer Dicke, an der Stelle `kernStelle` des Plans. */
export function anEigeneWand(plan: PlanSchicht[], heute: Wandlage[], danach: Wandlage[]): { davor: Wandlage[]; dahinter: Wandlage[]; ab: number; kern?: Wandlage; kernStelle?: number } | null {
  const erste = heute.findIndex((l) => danach.some((z) => z.id === l.id && !z.teile.length)), bleibt = heute.slice(Math.max(0, erste)), von = erste < 0 ? -1 : danach.findIndex((l) => l.id === bleibt[0]!.id);
  const hohl = bleibt.findIndex((l, i) => l.hohl && danach[von + i]?.id === l.id && danach[von + i]!.art === 'kerndaemmung' && danach[von + i]!.frei);
  if (von < 0 || bleibt.some((l, i) => { const z = danach[von + i]; if (i === hohl) return false; return z?.id !== l.id || z.text !== l.text || z.teile.length > 0; })) return null;
  const gedaemmt = (texte: string[]) => texte.some((t) => klasse(lesbar(t)) === 'daemmung'), k = plan.map((s) => klasse(lesbar(s.material))), alte = k.slice(0, k.lastIndexOf('mauer')).lastIndexOf('daemmung');
  if (erste > 0 ? alte < 0 || !gedaemmt(heute.slice(0, erste).map((l) => l.text)) : gedaemmt(plan.map((s) => s.material)) && !gedaemmt(heute.map((l) => l.text))) return null;
  const aus = { davor: danach.slice(0, von), dahinter: danach.slice(von + bleibt.length), ab: erste > 0 ? alte + 1 : 0 }; if (hohl < 0) return aus;
  const luft = k.flatMap((x, i) => (x === 'luft' && k.slice(0, i).some((y) => y === 'schale' || y === 'mauer') && k.slice(i + 1).includes('mauer') ? [i] : [])), cm = plan[luft[0]!]?.dicke ?? 0;
  if (luft.length !== 1 || cm < LUFT_MIN) return null;
  return { ...aus, kern: { ...danach[von + hohl]!, d: cm / 100, text: danach[von + hohl]!.text.replace(/[\d.,]+ cm/, `${kommaText(cm)} cm`) }, kernStelle: luft[0]! };
}

/** Eine Außenwand aus dem Plan mit dem, was er über ihre Schichten sagt. */
export interface PlanWand { name: string; flaeche: number; schichten: PlanSchicht[] }
/** Was der Plan über ein Bauteil der Hülle sagt: Eindeutig ist, worin alle seine Teile übereinstimmen – die Rechnung kennt für die ganze Hülle einen Aufbau.
 *  `belege`: die der Schichten, aus denen es folgt. `texte`: was im Plan steht, je Schichtfolge mit den Teilen, die sie haben – die größte zuerst. */
export interface Gelesen { werte: Record<string, Wert>; belege: (string | null)[]; texte: { text: string; waende: string[] }[] }
export const NICHTS_IM_PLAN: Gelesen = { werte: {}, belege: [], texte: [] };
/** `lesen`: was die Schichten eines Teils sagen. `art`: die Eigenschaft, ohne die alles andere nichts heißt (stimmt schon die Bauart nicht überein, gibt es nichts zu sagen). */
function uebereinstimmend(teile: PlanWand[], art: string, lesen: (s: PlanSchicht[]) => Record<string, Wert>): Gelesen {
  const komma = (n: number) => kommaText(rundAuf(n, 1)), text = (w: PlanWand) => w.schichten.map((s) => `${s.material}${s.dicke && !/\d\s*cm/.test(s.material) ? ` ${komma(s.dicke)} cm` : ''}`).join(' · ');
  const je = new Map<string, { flaeche: number; waende: string[] }>();
  for (const w of teile) if (w.schichten.length) { const t = text(w), x = je.get(t) ?? je.set(t, { flaeche: 0, waende: [] }).get(t)!; x.flaeche += w.flaeche; x.waende.push(w.name); }
  const gelesen = teile.map((w) => (w.schichten.length ? lesen(w.schichten) : {})), erste = gelesen[0] ?? {};
  const werte = Object.fromEntries(Object.entries(erste).filter(([e, w]) => gelesen.every((x) => x[e] === w && x[art] === erste[art])));
  return { werte, belege: Object.keys(werte).length ? teile.flatMap((w) => w.schichten.map((s) => s.beleg)) : [], texte: [...je].sort((a, b) => b[1].flaeche - a[1].flaeche).map(([t, x]) => ({ text: t, waende: x.waende })) };
}
export const huelleLesen = (waende: PlanWand[], bauarten: Record<string, Bestandsbauart>): Gelesen => uebereinstimmend(waende, 'bauart', (s) => wandLesen(s, bauarten));

/** Eigenschaften des Dachs, zu denen ein Plan mit seinen Schichten etwas sagen kann. */
export const DACH_IM_PLAN = ['dach_gedaemmt', 'dach_daemmung_cm'];
// woran eine Schicht des Dachs zu erkennen ist: Dämmung zuerst („Holzfaserdämmung“ ist kein Holz), dann was außen liegt, was innen, der Rest trägt oder dichtet
const DACHTEILE: ['daemmung' | 'deckung' | 'innen' | 'sonst', RegExp][] = [['daemmung', KLASSEN.at(-1)![1]], ['sonst', /folie|dampf|bahn|vlies|luft|lattung|latten|schalung|sparren|pfette|balken|OSB|konstruktion|unterdach|\bholz\b|vollholz|nadelholz/i],
  ['deckung', /ziegel|dachstein|betonstein|pfanne|deckung|schiefer|blech|zink|kupfer|faserzement|wellplatte|dachhaut/i], ['innen', /gipskarton|gipsfaser|gipsplatte|putz|bekleidung|verkleidung|paneel|profilholz|täfelung/i]];
/** Was die Schichten einer Dachfläche eindeutig sagen – in welcher Reihenfolge eine Datei sie nennt, spielt keine Rolle: Zeigt sie eine Dämmung, ist das Dach gedämmt, mit
 *  der Dicke ihrer Dämmschichten zusammen. Ungedämmt ist es nur, wenn der Plan den Aufbau von der Deckung bis zur Bekleidung innen zeigt und keine dabei ist. Leer, wenn
 *  eine Schicht unbekannt ist. */
export function dachLesen(schichten: PlanSchicht[]): Record<string, Wert> {
  const l = schichten.map((s) => ({ d: s.dicke, k: DACHTEILE.find(([, rx]) => rx.test(lesbar(s.material)))?.[0] })); if (l.some((s) => !s.k)) return {};
  const daemmung = l.filter((s) => s.k === 'daemmung'); if (daemmung.length) return { dach_gedaemmt: 'ja', ...(daemmung.every((s) => s.d) ? { dach_daemmung_cm: Math.round(daemmung.reduce((m, s) => m + s.d!, 0) * 10) / 10 } : {}) };
  return l.some((s) => s.k === 'deckung') && l.some((s) => s.k === 'innen') ? { dach_gedaemmt: 'nein' } : {};
}
export const dachHuelleLesen = (flaechen: PlanWand[]): Gelesen => uebereinstimmend(flaechen, 'dach_gedaemmt', dachLesen);
