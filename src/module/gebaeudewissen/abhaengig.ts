// Gebäudewissen, Ebene 5 – Abhängigkeiten eines Werts im Gebäudemodell (Konzept: „Abhängigkeiten … Änderungen auf abhängige Objekte
// übertragen“; Merkmal „Auswirkungen“ je Eigenschaft). Woraus folgt ein errechneter Wert, und worauf wirkt ein Wert? Beides wird aus den
// Zeilen abgelesen, die ohnehin dastehen – Räume und Raumbuch, Bauteile und Leistungen, Aufbauten und Wärmeschutz –, mit denselben
// Rechnungen, die sie führen. Hier steht keine zweite Liste von Abhängigkeiten. Reine Rechnung für die Eigenschaftskarte und die Tests.
import { zahlBis } from '../../kern/werttext';
import type { Werte } from '../../kern/modell';
import { RAUMBUCH, RAUMFLAECHEN, mengeAus, raumFlaeche, raumbuchBauteile, type RaumTeile } from '../gebaeudemodell/raumbuch';
import { GW, istGefuehrt } from './gefuehrt';
import { folgtLesen } from './generator';
import { NAME, wertText } from './namen';

export interface Teil { id: string; werte: Werte; beleg?: Record<string, string> }
/** Eine Zeile unter „Folgt aus“ oder „Wirkt auf“. `belege`: die Belege dieses Eingangs (der schwächste steht davor); `ziel`: wohin ein Klick führt. */
export interface Bezug { text: string; belege?: (string | null)[]; ziel?: { objekt: string; id: string; feld?: string } }
/** Was die Rechnung vom Modell braucht: die lebenden Zeilen einer Objektart in der Version, und was je Raum im Bestand und geplant gilt. */
export interface Modellsicht { alle: (objekt: string) => Teil[]; raumTeile: (raum: string) => RaumTeile }

const zahl = (x: unknown) => zahlBis(Number(x), 2);
const name = (z: Teil | undefined) => String(z?.werte.name ?? '').trim();
const raumName = (r: Teil | undefined) => [r?.werte.nummer, r?.werte.name].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ') || 'Raum';
/** Die Sammelzeilen des Raumbuchs, wie der Server sie rechnet – mit den Räumen, aus denen jede kommt. */
const raumbuch = (m: Modellsicht, raeume = m.alle('raum')) => raumbuchBauteile(raeume.map((r) => ({ id: r.id, werte: r.werte, teile: m.raumTeile(r.id), beleg: r.beleg })), (id) => name(m.alle('aufbau').find((a) => a.id === id)));

const SCHICHTWERTE = ['material', 'dicke', 'baustoff', 'lambda'];
/** Woraus ein errechneter Wert einer geführten Zeile folgt. Leer: Es ist eine geschätzte Größe oder keine geführte Zeile. */
export function folgtAus(objekt: string, z: Teil, feld: string, m: Modellsicht): Bezug[] {
  // eine Schicht folgt aus denselben Angaben wie ihr Aufbau
  if (objekt === 'aufbau_schicht') { const a = SCHICHTWERTE.includes(feld) ? m.alle('aufbau').find((x) => x.id === z.werte.aufbau) : undefined; return a ? folgtAus('aufbau', a, 'name', m) : []; }
  const kennung = String(z.werte.kennung ?? '');
  if (objekt === 'bauteil' && kennung.startsWith(RAUMBUCH) && (feld === 'menge' || feld === 'aufbau')) {
    const teil = kennung.slice(RAUMBUCH.length).split(':')[0]!, raeume = m.alle('raum');
    return (raumbuch(m).find((x) => x.kennung === kennung)?.raeume ?? []).map(({ id, menge }) => {
      const r = raeume.find((x) => x.id === id), g = m.raumTeile(id)[teil], gilt = kennung.endsWith(':bestand') || kennung.endsWith(':abbruch') ? g?.belege?.bestand : g?.belege?.ziel;
      return feld === 'menge' ? { text: `${raumName(r)} · ${menge == null ? 'Maß fehlt' : `${zahl(menge)} m²`}`, belege: mengeAus(r?.werte ?? {}, teil).map((f) => r?.beleg?.[f] ?? null), ziel: { objekt: 'raum', id, feld: mengeAus(r?.werte ?? {}, teil)[0] } }
        : { text: raumName(r), belege: [g ? gilt ?? null : r?.beleg?.[teil] ?? null], ziel: { objekt: 'raum', id, feld: teil } };
    });
  }
  // eine Leistung an Raumflächen: die Räume, aus denen ihre Menge kommt
  if (objekt === 'leistung' && kennung.startsWith(RAUMBUCH) && feld === 'menge') { const teil = kennung.slice(RAUMBUCH.length).split(':')[0]!;
    return String(z.werte.raeume ?? '').split(',').flatMap((id) => { const r = m.alle('raum').find((x) => x.id === id), f = r && raumFlaeche(r.werte, teil), felder = mengeAus(r?.werte ?? {}, teil);
      return r ? [{ text: `${raumName(r)} · ${f == null ? 'Maß fehlt' : `${zahl(f)} m²`}`, belege: felder.map((x) => r.beleg?.[x] ?? null), ziel: { objekt: 'raum', id, feld: felder[0] } }] : []; }); }
  // … am Bauteil: Rückbau und Herstellen haben seine Menge
  if (objekt === 'leistung' && istGefuehrt(kennung) && feld === 'menge') { const b = m.alle('bauteil').find((x) => x.id === z.werte.bauteil);
    return b ? [{ text: `${name(b)}${b.werte.menge != null ? ` · ${zahl(b.werte.menge)}` : ''}`, belege: [b.beleg?.menge ?? null], ziel: { objekt: 'bauteil', id: b.id, feld: 'menge' } }] : []; }
  const aufbau = objekt === 'aufbau' && (feld === 'name' || feld === 'u_wert') ? z : objekt === 'bauteil' && feld === 'aufbau' ? m.alle('aufbau').find((a) => a.id === z.werte.aufbau) : undefined;
  if (kennung.startsWith(GW) && aufbau) return folgtLesen(aufbau.werte.folgt).map((x) => ({ text: `${NAME[x.eigenschaft] ?? x.eigenschaft}: ${wertText(x.eigenschaft, x.wert)}`, belege: [x.beleg] }));
  if (objekt === 'bauteil' && kennung.startsWith(GW) && feld === 'menge') {
    // das Geplante an einem Bauteil aus dem Plan hat dessen Fläche
    const plan = m.alle('bauteil').find((b) => b.id === kennung.split(':ziel:')[1]);
    if (plan) { const f = plan.werte.flaeche != null && plan.werte.flaeche !== '' ? 'flaeche' : 'menge'; return [{ text: `${name(plan)} · ${zahl(plan.werte[f])} m²`, belege: [plan.beleg?.[f] ?? null], ziel: { objekt: 'bauteil', id: plan.id, feld: f } }]; }
  }
  return [];
}

const MASSE = ['menge', 'flaeche', 'laenge', 'hoehe'];
/** Worauf ein Wert wirkt: die Zeilen, die sich mit ihm ändern. */
export function wirktAuf(objekt: string, z: Teil, feld: string, m: Modellsicht): Bezug[] {
  const nachweis = (aufbau: unknown): Bezug[] => m.alle('ws_bauteil').filter((w) => aufbau && w.werte.aufbau === aufbau).map((w) => ({ text: `Wärmeschutz: ${[w.werte.kurz, w.werte.name].filter(Boolean).join(' ')}` }));
  if (objekt === 'raum') {
    // die Sammelzeilen, zu denen der Raum über dieses Feld beiträgt – gerechnet mit diesem einen Raum
    const zeilen = raumbuch(m, [z]).filter((x) => { const teil = x.kennung.slice(RAUMBUCH.length).split(':')[0]!; return feld === teil || mengeAus(z.werte, teil).includes(feld); });
    // … und was in diesem Raum zu tun ist: Rückbau und Herstellen rechnen mit denselben Maßen
    const tun = zeilen.length ? m.alle('leistung').filter((l) => String(l.werte.kennung ?? '').startsWith(RAUMBUCH) && String(l.werte.raeume ?? '').split(',').includes(z.id) && zeilen.some((x) => x.kennung.split(':')[1] === String(l.werte.kennung).split(':')[1])) : [];
    return [...zeilen.flatMap((x) => { const b = m.alle('bauteil').find((y) => y.werte.kennung === x.kennung); return b ? [{ text: `Raumbuch: ${name(b)}`, ziel: { objekt: 'bauteil', id: b.id, feld: RAUMFLAECHEN.some((t) => t.teil === feld) ? 'aufbau' : 'menge' } }] : []; }), ...tun.map((l) => ({ text: `Leistung: ${name(l)}` }))];
  }
  if (objekt === 'bauteil') {
    const leistungen = MASSE.includes(feld) ? m.alle('leistung').filter((l) => l.werte.bauteil === z.id) : [];
    const nachfolger = MASSE.includes(feld) ? m.alle('beziehung').filter((x) => x.werte.art === 'ersetzt' && x.werte.von === z.id).flatMap((x) => m.alle('bauteil').filter((b) => b.id === x.werte.nach)) : [];
    return [...nachfolger.map((b) => ({ text: `Geplant: ${name(b)}`, ziel: { objekt: 'bauteil', id: b.id, feld: 'menge' } })), ...leistungen.map((l) => ({ text: `Leistung: ${name(l)}` })),
      ...(feld === 'aufbau' || MASSE.includes(feld) ? nachweis(z.werte.aufbau) : [])];
  }
  if (objekt === 'aufbau_schicht') { const a = SCHICHTWERTE.includes(feld) ? m.alle('aufbau').find((x) => x.id === z.werte.aufbau) : undefined;
    return a ? [{ text: `Aufbau: ${name(a)}`, ziel: { objekt: 'aufbau', id: a.id } }, ...wirktAuf('aufbau', a, 'name', m)] : []; }
  if (objekt === 'aufbau') return [...m.alle('bauteil').filter((b) => b.werte.aufbau === z.id).map((b) => ({ text: name(b), ziel: { objekt: 'bauteil', id: b.id, feld: 'aufbau' } })), ...nachweis(z.id)];
  return [];
}
