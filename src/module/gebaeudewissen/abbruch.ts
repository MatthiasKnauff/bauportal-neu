// Gebäudewissen – Rückbau eines Bauteils, das entfällt (24.12.2026; Plan-Dokument: „Was im Bestand gilt und im geplanten Zustand nicht mehr, wird
// zurückgebaut“, Punkte 9 und 21: Rückbau ist eine Leistung). Das Bauteil trägt den Aufbau, wie er heute dasteht; was sein Abbruch kostet, sagen die
// Rückbau-Vorlagen des Baukastens: Mauerwerk nach Dicke, Trockenbau, Stahlbeton nach Volumen, Tür, Fenster nach Größe und Rahmen, Holzbalkendecke –
// und Schicht für Schicht, was daran hängt. Was sich nicht erkennen lässt, steht ohne Position an der Leistung; geraten wird nicht.
// Boden, Wand und Decke der Räume rechnet raumvergleich.ts, Außenwand, Fenster und Dach des Gebäudewissens der Generator. Reine Rechnung.
import type { VorlageDaten } from '../gebaeudemodell/baukasten';
import type { Werte } from '../../kern/modell';
import { raumlagen, type Leistungsschicht, type Raumlage, type Schichtzeile } from './raumvergleich';
import type { Schichtart } from './schichtarten';
import { ANGENOMMEN } from './gefuehrt';
import { rueckbauJeLage, type Befundfrage, type Lage } from './vergleich';

/** Die Vorlagen dafür: Mauerwerk, Stahlbeton (je m³), Bodenaufbau, Putz, Wandbelag, Trockenbauwand, Unterdecke, Fenster, Tür, Dämmung, Holzbalkendecke. */
export const VORLAGEN_ABBRUCH = ['394.01', '394.02', '394.03', '394.10', '394.11', '394.12', '394.13', '394.14', '394.15', '394.16', '394.18'];

type Tragend = [RegExp, Schichtart, string, boolean?];   // zuletzt: die Dicke muss bekannt sein
const TRAGEND: Tragend[] = [
  [/trockenbau|ständerwand|gipskarton(?!.*(vorsatz|abgehängt))|\bgk-wand/i, 'trockenbauwand', 'mineralwolle'],
  [/porenbeton|gasbeton|ytong|bims|gipsdiele/i, 'mauerwerk', 'porenbeton', true],
  [/mauerwerk|ziegel|kalksand|\bks\b|\bhlz\b|\bmz\b|poroton|hohlblock|klinker/i, 'mauerwerk', 'mauerwerk', true],
  [/holzbalken/i, 'holzbalkendecke', 'holz'],
  [/stahlbeton|\bbeton\b|\bc ?\d\d\/\d\d/i, 'stahlbeton', 'stahlbeton', true],
];
const RAHMEN: [RegExp, string][] = [[/kunststoff|\bpvc\b/i, 'kunststoff'], [/holz/i, 'holz'], [/alu|stahl|metall/i, 'metall']];
const RAUMTEIL: Record<string, string> = { bodenbelag: 'boden', wandbekleidung: 'wand', deckenbekleidung: 'decke', innenwand: 'wand', aussenwand: 'wand', decke: 'decke' };

const zahl = (w: unknown): number | null => (Number(w) > 0 ? Number(w) : null);
/** Größe eines Fensters in m² je Stück: aus Breite und Höhe, sonst Fläche ÷ Anzahl. */
const stueckflaeche = (b: Werte): number | null => { const breite = zahl(b.laenge), hoehe = zahl(b.hoehe); return breite && hoehe ? breite * hoehe : zahl(b.flaeche) && b.einheit === 'stk' ? zahl(b.flaeche)! / (zahl(b.menge) ?? 1) : null; };

/** Der Rückbau eines Bauteils, je Einheit seiner Menge. `vorlagen`: mit ihrer Nummer (die für Stahlbeton gilt je m³). `befund`: festgestellte Schadstoffe. */
export function abbruchVon(b: Werte, schichten: Schichtzeile[], vorlagen: (VorlageDaten & { code: string })[], befund?: Befundfrage<Lage>): Leistungsschicht[] {
  const lagen = abbruchlagen(b, schichten);
  return typeof lagen === 'string' ? [{ stelle: 'ganz', text: `Rückbau: ${lagen}`, teile: [] }] : aus(lagen, b, vorlagen, befund);
}
/** Woraus ein Bauteil heute besteht, soweit es für seinen Abbruch zählt – ein Text, wo sich das nicht erkennen lässt. */
export function abbruchlagen(b: Werte, schichten: Schichtzeile[]): Raumlage[] | string {
  const art = String(b.art ?? ''), name = String(b.name ?? '').trim() || 'Bauteil', worte = [b.material, b.name, b.abmessung].map((x) => String(x ?? '')).join(' ');
  if (art === 'tuer') {
    // eine Innentür, zu der nichts gesagt ist, gilt als Holztür mit Zarge – als Annahme gekennzeichnet, ohne Quelle also Stufe D (Entscheidung von Matthias, 24.12.2026)
    const stahl = /stahlzarge/i.test(worte), aussen = b.lage === 'aussen', gesagt = aussen || stahl || /holz|futter/i.test([worte, ...schichten.map((s) => s.werte.material)].join(' '));
    return [{ id: 'tuer', name: 'Tür', text: gesagt ? 'Tür' : `Holztür mit Zarge ${ANGENOMMEN}`, teile: [], art: 'tuer', material: aussen ? 'aussentuer' : stahl ? 'stahlzarge' : 'holz' }];
  }
  if (art === 'fenster') {
    // je Stück, nach Größe und Rahmen – beides muss bekannt sein: Eine Fläche in m² ist kein einzelnes Fenster
    const rahmen = RAHMEN.find(([rx]) => rx.test([worte, ...schichten.map((s) => s.werte.material)].join(' ')))?.[1], gross = stueckflaeche(b);
    return rahmen && gross && b.einheit === 'stk' ? [{ id: 'fenster', name: 'Fenster', text: 'Fenster', teile: [], art: 'fenster', material: rahmen, d: gross / 100 }] : name;
  }
  const teil = RAUMTEIL[art];
  if (!teil) return name;
  const dicke = zahl(b.dicke), einzeln = schichten.length ? schichten : [{ id: 'ganz', werte: { material: String(b.material || name), dicke, reihe: 1 } }];
  const lagen = raumlagen(teil, { name, fest: [], schichten: einzeln }).map((l, i): Raumlage => {
    const t = art.endsWith('wand') || art === 'decke' ? TRAGEND.find(([rx]) => rx.test(`${l.name} ${l.text}`)) : undefined, d = l.d ?? (einzeln.length === 1 && dicke ? dicke / 100 : undefined);
    return t ? { ...l, id: `${t[1]}${i}`, ...(t[3] && !d ? { art: undefined } : { art: t[1], material: t[2] }), ohne: false, ...(d ? { d } : {}) } : l;
  });
  return lagen.filter((l) => !l.ohne);
}

function aus(lagen: Raumlage[], b: Werte, vorlagen: (VorlageDaten & { code: string })[], befund?: Befundfrage<Lage>): Leistungsschicht[] {
  const r = rueckbauJeLage(vorlagen, lagen, befund);
  return [...r.teile.map((x) => {
    // Stahlbeton wird nach Volumen abgebrochen: je m² Wand oder Decke seine Dicke in m³
    const f = x.lage.art === 'stahlbeton' && b.einheit !== 'm3' ? x.lage.d ?? 1 : 1;
    return { stelle: x.lage.id, text: `Rückbau: ${x.lage.text}${x.variante ? ` (${x.variante})` : ''}`, teile: x.teile.map(([code, m]): [string, number] => [code, Math.round(m * f * 1e4) / 1e4]) };
  }), ...[...r.ohneVariante, ...r.ohneVorlage].map((l) => ({ stelle: l.id, text: `Rückbau: ${l.name === l.text ? l.text : `${l.name} ${l.text}`}`, teile: [] }))];
}
