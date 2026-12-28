// Gebäudewissen – der Innenausbau im Bestand: Was in einer Wohnung, einem Geschoss oder im ganzen Haus neu wird (Entscheidung E3 vom 22.12.2026: „Geschosse und
// Wohnungen zum Anhaken“; Ziel als feste Liste, „die mit dem Rechenkern wächst“). Gesagt wird je Bereich ein Ziel („Böden: neuer Belag“) – eine Aussage der
// Planung an der Wohnung, am Geschoss oder am Gebäude. Womit gebaut wird, kommt aus den Vorlagen des Bauteil-Baukastens, die Mengen aus den Räumen.
// Was zu einer Raumfläche gehört, hängt am Raum („hat den Aufbau“, Entscheidung vom 23.12.2026); Türen, Bad, Elektro und Heizkörper sind Bauteile. Ist
// bekannt, was heute daliegt, folgt der Rückbau aus dem Vergleich (raumvergleich.ts) – sonst steht er mit der üblichen Vorlage da. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { raumFlaeche, raumart } from '../gebaeudemodell/raumbuch';
import { geschossEbene } from '../gebaeudemodell/wohnflaeche';
import { geltung, type Aussage, type Stufe } from './aussagen';
import { ab, eins, mit, neuEigenschaft, neuelement, type Menge, type Neuteil, type Neuvorlage, type Neuweg, type Vorlagenteil } from './neubau';
import type { Raumstand } from './raumvergleich';
import type { Element } from './wand';
import { rund2 } from '../../kern/werttext';

/** Ein Raum, an dem gearbeitet wird. `bekannt`: die Flächen (boden, wand, decke), deren heutiger Aufbau gesagt ist – ihr Rückbau folgt aus dem Vergleich.
 *  `gesagt`: die Flächen, deren geplanten Aufbau jemand selbst am Raum gewählt hat – dort gilt das, nicht das Ziel des Bereichs. */
export interface Innenraum { id: string; name: string; flaeche: number; /** woher seine Fläche kommt */ beleg?: string; umfang: number; hoehe: number; zone: string | null; geschoss: string | null; bekannt?: ReadonlySet<string>; gesagt?: ReadonlySet<string>; /** … was heute daliegt, Schicht für Schicht */ heute?: Partial<Record<string, Raumstand>> }
/** Alle Teile, zu denen es innen ein Ziel gibt – in der Reihenfolge, in der sie zur Wahl stehen. */
export const INNENTEILE = { boden: 'Böden', wand: 'Wände', decke: 'Decken', bad: 'Bad und WC', elektro: 'Elektro', tuer: 'Innentüren', heizkoerper: 'Heizkörper', eingang: 'Wohnungseingangstür' } as const;
export type Innenteil = keyof typeof INNENTEILE;
/** Eigenschaft der Aussage zu einem Teil – und zu den gewählten Schichten einer Vorlage. */
export const innenEigenschaft = (teil: string): string => `innen_${teil}`, innenSchichten = (vorlage: string): string => `innen_schichten_${vorlage}`;
export const innenLesen = (eigenschaft: string): { teil?: Innenteil; vorlage?: string } | null => { const s = /^innen_schichten_(.+)$/.exec(eigenschaft); if (s) return { vorlage: s[1]! }; const t = /^innen_([a-z]+)$/.exec(eigenschaft)?.[1]; return t && t in INNENTEILE ? { teil: t as Innenteil } : null; };
/** „In diesem Bereich bleibt es, wie es ist“ – auch wenn für das ganze Haus etwas anderes gesagt ist. */
export const BLEIBT = 'bleibt';
/** Alle Vorlagen, die hier gebraucht werden können. */
export const INNEN_VORLAGEN = ['336.07', '344.05', '344.13', '345.01', '345.02', '345.09', '353.01', '353.02', '353.03', '353.09', '353.10', '353.11', '354.02', '354.09', '394.03', '394.08', '394.10', '394.11', '394.13', '394.15', '394.16', '412.15', '412.17', '412.21', '423.09', '444.03'];
/** Zwei übliche Vorhaben auf einen Klick: was dabei je Teil gewählt wird. */
export const VORHABEN: { wert: string; titel: string; teile: Partial<Record<Innenteil, string>> }[] = [
  { wert: 'kern', titel: 'Kernsanierung', teile: { boden: '353.02', wand: '345.01', decke: '354.09', bad: 'neu', elektro: 'neu', tuer: 'element', heizkoerper: 'neu' } },
  { wert: 'renovieren', titel: 'Renovierung', teile: { boden: 'belag', wand: '345.09', decke: 'streichen' } },
];
/** Eigene Richtwerte ohne Quelle – sie stehen am Ergebnis. */
export const INNEN_RICHTWERTE = 'eine Innentür und ein Heizkörper je Raum außer dem Flur, Räume 2,50 m hoch, Estrich im Bestand bis 6 cm, Fliesen im Bad raumhoch';

const nass = (r: Innenraum) => raumart(r.name) === 'Bad/WC', bad = (r: Innenraum) => nass(r) && /\b(bad|dusch)/i.test(r.name), flur = (r: Innenraum) => raumart(r.name) === 'Flur' || raumart(r.name) === 'Treppe';
/** Was eine Raumfläche als Körper heißt: `raum.boden.<Raum>` – daraus wird „hat den Aufbau“ am Raum, kein eigenes Bauteil. */
export const raumKoerper = (rolle: string, raum: string): string => `raum.${rolle}.${raum}`;
export const raumKoerperLesen = (koerper: string | null): { rolle: 'boden' | 'wand' | 'decke'; raum: string } | null => { const m = /^raum\.(boden|wand|decke)\.(.+)$/.exec(koerper ?? ''); return m ? { rolle: m[1] as 'boden', raum: m[2]! } : null; };

/** Die Teile eines Bereichs mit ihren Wegen und Mengen. `bereich`: seine Kennung und wie er heißt; `wohnung`: Er ist eine einzelne Wohnung (nur sie hat eine Eingangstür). */
export function innenteile({ id: bereich, name: ort, wohnung = false }: { id: string; name: string; wohnung?: boolean }, raeume: Innenraum[]): Neuteil[] {
  const trocken = raeume.filter((r) => !nass(r)), feucht = raeume.filter(nass), baeder = raeume.filter(bad), wcs = feucht.filter((r) => !bad(r)), wohnraeume = raeume.filter((r) => !flur(r)), m2 = raeume.reduce((s, r) => s + r.flaeche, 0), wohnungen = Math.max(1, new Set(raeume.map((r) => r.zone ?? '')).size);
  // eine Menge nennt die Räume, in denen gearbeitet wird – und ihr Geschoss, wenn es eines ist
  const in_ = (l: Innenraum[], m: Menge[]): Menge[] => { const orte = [...new Set(l.map((r) => r.geschoss))]; return m.map((x) => ({ ...x, raeume: l.map((r) => r.id), ...(orte.length === 1 && orte[0] ? { geschoss: orte[0] } : {}) })); };
  const v = (code: string, m: Menge[], waehle?: Vorlagenteil['waehle']): Vorlagenteil => ({ v: code, m, ...(waehle ? { waehle } : {}) }), je = (koerper: string, name: string, l: Innenraum[], menge: number, text: string): Menge[] => in_(l,  eins(`${koerper}.${bereich || 'haus'}`, `${name}${ort ? ` · ${ort}` : ''}`, menge, text));
  const F = (rolle: 'boden' | 'wand' | 'decke', l: Innenraum[]): Menge[] => l.flatMap((r) => (r.gesagt?.has(rolle) ? [] : eins(raumKoerper(rolle, r.id), r.name, raumFlaeche({ flaeche: r.flaeche, umfang: r.umfang, hoehe: r.hoehe }, rolle) ?? 0, `${r.name}: ${rolle === 'wand' ? 'Umfang × Höhe' : 'Grundfläche'}`).map((m) => (r.heute?.[rolle] ? { ...m, heute: r.heute[rolle]! } : m))));
  // Rückbau nur dort, wo niemand gesagt hat, was heute daliegt – sonst rechnet ihn der Vergleich
  const R = (code: string, rolle: 'boden' | 'wand' | 'decke', name: string, l: Innenraum[], waehle?: Vorlagenteil['waehle']): Vorlagenteil[] => { const offen = l.filter((r) => !r.bekannt?.has(rolle)), unbekannt = F(rolle, offen), menge = unbekannt.reduce((s, x) => s + x.menge, 0); return menge > 0 ? [v(code, in_(offen, eins(null, `${name}${ort ? ` · ${ort}` : ''}`, menge, `${unbekannt.map((x) => x.name).join(', ')} – der heutige Aufbau ist angenommen`)), waehle)] : []; };
  const estrich: Vorlagenteil['waehle'] = [[/^estrich/i, mit(/^Estrich bis 6 cm/)]], raus = (l: Innenraum[], fliesen = false) => R('394.03', 'boden', 'Böden zurückbauen', l, [...estrich, ...(fliesen ? [] : [[/^belag/i, mit(/^Teppich|^Parkett/)] as [RegExp, ReturnType<typeof mit>]])]);
  const boden = (code: string): Neuweg => ({ wert: code, teile: [v(code, F('boden', trocken)), ...raus(trocken)] });
  const badneu = (wert: string, objekte: string, titel: string): Neuweg => ({ wert, titel, teile: [v('353.09', F('boden', feucht)), ...raus(feucht, true), v('345.02', F('wand', feucht), [[/^abdichtung/i, mit(/^Verbundabdichtung flüssig/)]]), ...R('394.11', 'wand', 'Wandfliesen zurückbauen', feucht),
    v(objekte, je('sanitaer', 'Bäder', baeder, baeder.length, baeder.map((r) => r.name).join(', '))), v('412.21', je('sanitaer.wc', 'WC', wcs, wcs.length, wcs.map((r) => r.name).join(', ')), [[/objekt/i, mit(/^Wand-WC/)]]), v('412.21', je('sanitaer.becken', 'Handwaschbecken', wcs, wcs.length, wcs.map((r) => r.name).join(', ')), [[/objekt/i, mit(/^Handwaschbecken/)]]),
    v('394.08', in_(feucht, eins(null, `Sanitär zurückbauen${ort ? ` · ${ort}` : ''}`, feucht.reduce((s, r) => s + r.flaeche, 0), 'Fläche der Bäder und WCs')), [[/elektro/i, mit(/^Elektro verbleibt/)], [/sanitär/i, mit(/demontieren/)]])] });
  const anzahl = `${wohnraeume.length} Räume ohne Flure`, teil = (t: Innenteil, wege: Neuweg[]): Neuteil => ({ teil: t, name: INNENTEILE[t], bereich: 'Ausbau', wege: wege.map((x) => ({ ...x, teile: x.teile.filter((y) => y.m.length) })) });
  return [
    teil('boden', [{ wert: 'belag', titel: 'neuer Belag auf dem vorhandenen Estrich', teile: [v('353.10', F('boden', trocken))] }, ...['353.02', '353.11', '353.03', '353.01'].map(boden)]),
    teil('wand', [{ wert: '345.09', titel: 'neu streichen', teile: [v('345.09', F('wand', trocken))] }, { wert: '336.07', titel: 'Putz ausbessern und streichen', teile: [v('336.07', F('wand', trocken))] },
      { wert: '345.01', titel: 'alten Putz ab, neu verputzen und streichen', teile: [v('345.01', F('wand', trocken)), ...R('394.10', 'wand', 'Innenputz zurückbauen', trocken)] }]),
    teil('decke', [{ wert: 'streichen', titel: 'neu streichen', teile: [v('345.09', F('decke', raeume))] }, { wert: '354.09', titel: 'Putz erneuern und streichen', teile: [v('354.09', F('decke', raeume))] }, { wert: '354.02', titel: 'abgehängte Decke aus Gipskarton', teile: [v('354.02', F('decke', raeume))] }]),
    ...(feucht.length ? [teil('bad', [badneu('neu', '412.15', 'komplett neu'), ...(baeder.length ? [badneu('412.17', '412.17', 'komplett neu, barrierefrei')] : [])])] : []),
    teil('elektro', [{ wert: 'neu', titel: 'komplett neu', teile: [v('444.03', je('elektroflaeche', 'Elektroinstallation', raeume, m2, `Fläche der Räume`), [[/^verteilung/i, ab(/bis (\d+) m²/, Math.min(85, m2 / wohnungen))]])] }]),
    teil('tuer', [{ wert: 'blatt', titel: 'neue Türblätter, die Zargen bleiben', teile: [v('344.13', je('tuer', 'Innentüren', wohnraeume, wohnraeume.length, anzahl), [[/maßnahme/i, mit(/^neues Türblatt/)]])] }, { wert: 'element', titel: 'Türen und Zargen neu', teile: [v('344.13', je('tuer', 'Innentüren', wohnraeume, wohnraeume.length, anzahl), [[/maßnahme/i, mit(/^alte Tür mit Zarge/)]])] }]),
    teil('heizkoerper', [{ wert: 'neu', titel: 'neu, mit Ventilen', teile: [v('423.09', je('heizung', 'Heizkörper', wohnraeume, wohnraeume.length, anzahl))] }]),
    ...(wohnung ? [teil('eingang', [{ wert: 'neu', titel: 'neu', teile: [v('344.05', je('tuer.eingang', 'Wohnungseingangstür', raeume.filter(flur).slice(0, 1), 1, 'eine je Wohnung')), v('394.15', in_(raeume.filter(flur).slice(0, 1), eins(null, `Wohnungseingangstür ausbauen${ort ? ` · ${ort}` : ''}`, 1, 'eine je Wohnung')))] }])] : []),
  ];
}

/** Ein Ziel, wie es für einen Bereich gilt: der gewählte Weg mit dem Beleg der Entscheidung. */
export interface Innenziel { wert: string; beleg: string | null; stufe: Stufe }
/** Was an der Hülle nur für einen Teil des Hauses gesagt sein kann: die Fenster einer Wohnung oder eines Geschosses, die Fassade und die Kerndämmung eines Geschosses. Es ist dieselbe
 *  Eigenschaft wie am ganzen Haus, nur an einem anderen Träger. Eine Wohnung geht vor dem Geschoss, das Geschoss vor dem Haus. */
export const HUELLTEILE = { fenster: 'Fenster', daemmung_cm: 'Fassade', kerndaemmung: 'Luftschicht der Außenwand' } as const;
export type Huellteil = keyof typeof HUELLTEILE;
/** Woran ein Ziel hängen kann: Wohnung, Geschoss – oder das ganze Gebäude ('' als Kennung, ohne Namen). `ebene`: die des Geschosses. */
export interface Innenbereich { id: string; name: string; wohnung?: boolean; ebene?: number | null; ziele: Partial<Record<Innenteil, Innenziel>>; huelle?: Partial<Record<Huellteil, Innenziel>>; schichten: Record<string, string[]> }
/** Ein Teil des Hauses, für den an der Hülle etwas Eigenes gesagt ist. `flaeche`: die Räume der Wohnung auf dieser Ebene in m². */
export interface Ortsziel { id: string; name: string; ziel: Innenziel; flaeche: number; belege: string[]; raeume: Set<string> }
/** Wo auf einer Ebene etwas anderes gilt als am übrigen Haus: am ganzen Geschoss, in einzelnen Wohnungen. `bewohnt`: die Fläche aller Räume, die zu einer Wohnung
 *  gehören – ist sie größer als die geschätzte Wohnfläche des Geschosses, zählt sie. */
export function ortsziele(stand: Innenstand, teil: Huellteil, ebene: number): { geschoss: Ortsziel | null; wohnungen: Ortsziel[]; bewohnt: number } {
  const hier = new Set(stand.bereiche.filter((b) => b.ebene === ebene).map((b) => b.id)), dort = stand.raeume.filter((r) => r.geschoss && hier.has(r.geschoss)), summe = (l: Innenraum[]) => l.reduce((s, r) => s + r.flaeche, 0);
  const an = (b: Innenbereich, l: Innenraum[]): Ortsziel => ({ id: b.id, name: b.name, ziel: b.huelle![teil]!, flaeche: summe(l), belege: [...new Set(l.flatMap((r) => r.beleg ?? []))], raeume: new Set(l.map((r) => r.id)) }), g = stand.bereiche.find((b) => b.ebene === ebene && b.huelle?.[teil]);
  return { geschoss: g ? an(g, dort) : null, wohnungen: stand.bereiche.filter((b) => b.wohnung && b.id && b.huelle?.[teil]).map((b) => an(b, dort.filter((r) => r.zone === b.id))).filter((x) => x.flaeche > 0), bewohnt: summe(dort.filter((r) => r.zone)) };
}
/** Was die Rechnung vom Inneren des Hauses wissen muss: seine Räume, und was in welchem Bereich neu werden soll. */
export interface Innenstand { raeume: Innenraum[]; bereiche: Innenbereich[] }
/** Welche Räume zu welchem Ziel gehören: Was zur Wohnung gesagt ist, geht vor dem, was zum Geschoss gesagt ist, und das vor dem ganzen Haus. */
export function innenplan(raeume: Innenraum[], bereiche: Innenbereich[]): { bereich: Innenbereich; teil: Innenteil; ziel: Innenziel; raeume: Innenraum[] }[] {
  const je = new Map(bereiche.map((b) => [b.id, b])), aus = new Map<string, { bereich: Innenbereich; teil: Innenteil; ziel: Innenziel; raeume: Innenraum[] }>();
  for (const teil of Object.keys(INNENTEILE) as Innenteil[]) for (const r of raeume) {
    const bereich = [r.zone, r.geschoss, ''].flatMap((id) => (id != null ? je.get(id) ?? [] : [])).find((b) => b.ziele[teil]); if (!bereich) continue;
    const k = `${teil}\u0000${bereich.id}`, da = aus.get(k); if (da) da.raeume.push(r); else aus.set(k, { bereich, teil, ziel: bereich.ziele[teil]!, raeume: [r] });
  }
  return [...aus.values()].filter((x) => x.ziel.wert !== BLEIBT);
}

/** Räume einer Wohnung oder eines Hauses aus Fläche und Zahl der Zimmer – ein Vorschlag nach eigenen Richtwerten, ohne Quelle (Stufe D; Plan-Dokument: „Räume aus
 *  wenigen Angaben bleiben Annahmen der Stufe D“). Zusammen haben sie genau die Fläche. `geschosse`: von unten nach oben; ein Bad liegt im obersten. */
export function raeumeVorschlag(flaeche: number, zimmer: number, geschosse: { id: string; anteil: number }[]): { name: string; geschoss: string; flaeche: number }[] {
  const n = Math.max(1, Math.round(zimmer)), l: { name: string; geschoss: string; gewicht: number }[] = [], mehrere = geschosse.length > 1, unten = geschosse[0]!, summe = geschosse.reduce((s, g) => s + g.anteil, 0);
  // die übrigen Zimmer verteilen sich auf die oberen Geschosse, reihum
  const oben = mehrere ? geschosse.slice(1) : geschosse;
  l.push({ name: 'Flur', geschoss: unten.id, gewicht: 0.6 }, { name: 'Küche', geschoss: unten.id, gewicht: 0.8 }, { name: 'Wohnzimmer', geschoss: unten.id, gewicht: 1.7 });
  if (mehrere) { l.push({ name: 'WC', geschoss: unten.id, gewicht: 0.2 }); oben.forEach((g, i) => l.push({ name: oben.length > 1 ? `Flur ${i + 2}` : 'Flur oben', geschoss: g.id, gewicht: 0.5 })); }
  l.push({ name: 'Bad', geschoss: oben.at(-1)!.id, gewicht: 0.5 });
  for (let i = 1; i < n; i++) l.push({ name: `Zimmer ${i}`, geschoss: oben[(i - 1) % oben.length]!.id, gewicht: 1 });
  // je Geschoss die Fläche nach den Gewichten seiner Räume; was beim Runden übrig bleibt, bekommt der größte
  return geschosse.flatMap((g) => { const hier = l.filter((x) => x.geschoss === g.id), ganz = hier.reduce((s, x) => s + x.gewicht, 0), soll = (flaeche * g.anteil) / summe, aus = hier.map((x) => ({ name: x.name, geschoss: g.id, flaeche: Math.round((soll * x.gewicht) / ganz * 2) / 2 }));
    const groesster = aus.reduce((x, y) => (y.flaeche > x.flaeche ? y : x), aus[0]!); if (groesster) groesster.flaeche = Math.round((groesster.flaeche + soll - aus.reduce((s, x) => s + x.flaeche, 0)) * 10) / 10; return aus; });
}
/** Der Umfang eines Raums dieser Fläche, als Rechteck 1,25 : 1 (eigener Richtwert). */
export const umfangAus = (flaeche: number): number => rund2(4.5 * Math.sqrt(flaeche / 1.25));

/** Das Innere eines Gebäudes aus den Zeilen des Gebäudemodells – dieselbe Lesart auf dem Gerät und am Server. `aussagen`: alles, was mit „innen_…“ für den
 *  geplanten Zustand gesagt ist, am Gebäude (Element = `gebaeude`), an Wohnungen und Geschossen. `flaechen`: die Beziehungen „hat den Aufbau“ der Räume;
 *  `gefuehrt`: Das Programm hat sie geschrieben (sie folgen selbst aus den Zielen). */
export function innenAus(gebaeude: string, q: { /** das Gebäude ist eine einzelne Wohnung */ wohnung?: boolean; raeume: { id: string; werte: Werte; /** Beleg je Feld */ beleg?: Record<string, string> }[]; zonen: { id: string; werte: Werte }[]; geschosse: { id: string; werte: Werte }[]; aussagen: Aussage[]; flaechen: { raum: string; rolle: string; zustand: string; gefuehrt: boolean }[]; /** was an den Flächen eines Raums heute ist – nur für die Anzeige der Kosten: Was im Gebäudemodell steht, führt das Raumbuch */ heute?: (raum: string) => Partial<Record<string, Raumstand>> }): Innenstand {
  const je = new Map<string, typeof q.flaechen>(); for (const f of q.flaechen) { const l = je.get(f.raum); if (l) l.push(f); else je.set(f.raum, [f]); }
  const text = (w: unknown) => String(w ?? ''), menge = (l: string[]) => (l.length ? new Set(l) : undefined);
  const raeume = q.raeume.filter((r) => r.werte.zustand !== 'abbruch' && Number(r.werte.flaeche) > 0).map((r): Innenraum => { const f = je.get(r.id) ?? [], w = r.werte;
    // ein Aufbau von früher steht nur im Feld: Er zählt als geplant (raumbuch.ts)
    const gesagt = menge([...f.filter((x) => !x.gefuehrt && !['bestand', 'ursprung'].includes(x.zustand)).map((x) => x.rolle), ...['boden', 'wand', 'decke'].filter((t) => w[t] && !f.some((x) => x.rolle === t))]), bekannt = menge(f.filter((x) => ['bestand', 'ursprung'].includes(x.zustand)).map((x) => x.rolle));
    return { id: r.id, name: [w.nummer, w.name].map(text).filter(Boolean).join(' ') || 'Raum', flaeche: Number(w.flaeche), ...(r.beleg?.flaeche ? { beleg: r.beleg.flaeche } : {}), umfang: Number(w.umfang) || 0, hoehe: Number(w.hoehe) || 0, zone: text(w.zone) || null, geschoss: text(w.geschoss) || null, ...(bekannt ? { bekannt, ...(q.heute ? { heute: q.heute(r.id) } : {}) } : {}), ...(gesagt ? { gesagt } : {}) }; });
  const bereich = (id: string, element: string, name: string, wohnung = false, ebene?: number | null): Innenbereich => {
    const ziele: Innenbereich['ziele'] = {}, schichten: Innenbereich['schichten'] = {}, huelle: NonNullable<Innenbereich['huelle']> = {};
    for (const e of new Set(q.aussagen.filter((a) => a.element === element).map((a) => a.eigenschaft))) { const was = innenLesen(e), teil = id && e in HUELLTEILE ? (e as Huellteil) : null, a = (was || teil) && geltung(q.aussagen, element, e, 'ziel').gilt; if (!a) continue;
      if (teil) huelle[teil] = { wert: String(a.wert), beleg: a.beleg ?? null, stufe: a.stufe }; else if (was!.teil) ziele[was!.teil!] = { wert: String(a.wert), beleg: a.beleg ?? null, stufe: a.stufe }; else schichten[was!.vorlage!] = String(a.wert).split('|'); }
    return { id, name, ...(wohnung ? { wohnung } : {}), ...(ebene !== undefined ? { ebene } : {}), ziele, ...(Object.keys(huelle).length ? { huelle } : {}), schichten };
  };
  return { raeume, bereiche: [bereich('', gebaeude, '', q.wohnung), ...q.zonen.map((z) => bereich(z.id, z.id, text(z.werte.name) || 'Wohnung', true)), ...q.geschosse.map((g) => bereich(g.id, g.id, text(g.werte.name) || 'Geschoss', false, geschossEbene(g.werte)))] };
}
/** Was zu bauen ist, je Bereich und Teil ein Element für den Rechenkern – mit der Entscheidung, aus der es folgt. Ein Weg, den es (hier) nicht gibt, zählt nicht. */
export function innenElemente(huelle: string, stand: Innenstand, vorlagen: Record<string, Neuvorlage> | undefined): { elemente: Element[]; aussagen: Aussage[] } {
  const elemente: Element[] = [], aussagen: Aussage[] = [];
  for (const { bereich, teil, ziel, raeume } of innenplan(stand.raeume, stand.bereiche)) {
    const t = innenteile(bereich, raeume).find((x) => x.teil === teil), weg = t?.wege.find((w) => w.wert === ziel.wert); if (!t || !weg?.teile.length) continue;
    const id = `innen.${teil}.${bereich.id || 'haus'}`, name = `${t.name}${bereich.name ? ` · ${bereich.name}` : ''}`;
    elemente.push({ id: `neu.${id}`, art: 'neu', teilVon: huelle, name, neu: neuelement({ ...t, teil: id, name, wege: [weg] }, bereich.schichten, vorlagen) });
    aussagen.push({ id: `${huelle}.${neuEigenschaft(id)}`, element: huelle, eigenschaft: neuEigenschaft(id), wert: weg.wert, stufe: ziel.stufe, quelle: 'Entscheidung', zustand: 'ziel', ...(ziel.beleg ? { beleg: ziel.beleg } : {}) });
  }
  return { elemente, aussagen };
}
/** Ein Element des Innenausbaus. */
export const istInnen = (element: string): boolean => element.startsWith('neu.innen.');
