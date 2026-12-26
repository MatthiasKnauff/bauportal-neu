// Gebäudemodell → LV (passend zum vereinfachten Modell): ein Bauteil hat eine Kostengruppe, eine Menge und einen Aufbau aus dem
// Katalog; der Aufbau besteht aus Schichten. Je Kostengruppe ein Titel, je Aufbau davor ein Hinweistext mit der Schichtenfolge,
// je Schicht eine Position (ohne Schichten eine für den ganzen Aufbau) – Menge = Summe der Bauteile mit diesem Aufbau. Gleicher Aufbau in mehreren Bauteilen = eine Position.
// Aufbauten aus dem Baukasten: Schichten mit Positionen der Positionsdatenbank – je Position eine LV-Position mit deren Kurz- und
// Langtext und Menge = Summe der Bauteile × Faktor; die immer enthaltenen Positionen des Aufbaus dahinter.
// Fenster und Türen gehen über die Fenster- & Türliste; Bauteile ohne Aufbau kommen erst, wenn sie einen haben.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { abdruck, type LvZeilePlan } from './lvplan';
import { aufmessen, rechenwegText, regelFuer, type Aufgemessen, type Oeffnungen, type Uebermessen } from './uebermessung';
import { teileLesen, type Teil } from '../gebaeudemodell/baukasten';
import { arbeitVon, schwaechsteStufe } from '../gebaeudewissen/gefuehrt';

type E = { id: string; werte: Werte };
export const MODELL = 'modell';
const EINHEIT: Record<string, string> = { m2: 'm²', m: 'm', stk: 'St', m3: 'm³' };
const t = (w: Werte | undefined, k: string) => String(w?.[k] ?? '').trim();
const zahl = (n: number, s = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: s });
const nimmt = (b: E) => !!b.werte.aufbau && b.werte.art !== 'fenster' && b.werte.art !== 'tuer' && b.werte.zustand !== 'bestand';   // Bestand kommt nicht ins LV

/** Fenster und Türen, die neu kommen: Sie gehen nicht aus dem Modell ins LV, sondern über Fensterliste und Türliste, jedes mit seinen Maßen (Entscheidung
 *  07.12.2026) – als Satz mit der Menge, damit niemand sie im LV vermisst. Leer, wenn es keine gibt. */
export function ueberListen(posten: E[]): string {
  const neu = posten.filter((b) => (b.werte.art === 'fenster' || b.werte.art === 'tuer') && b.werte.zustand !== 'bestand' && b.werte.zustand !== 'abbruch');
  const teil = (art: string, name: string) => { const je = new Map<string, number>(); for (const b of neu) if (b.werte.art === art) { const e = EINHEIT[t(b.werte, 'einheit') || 'm2'] ?? ''; je.set(e, (je.get(e) ?? 0) + (Number(b.werte.menge) || 0)); }
    return je.size ? `${name} (${[...je].map(([e, m]) => `${zahl(m, 0)} ${e === 'St' ? 'Stück' : e}`).join(', ')})` : ''; };
  const l = [teil('fenster', 'Fenster'), teil('tuer', 'Türen')].filter(Boolean);
  return l.length ? `${l.join(' und ')} sind nicht dabei: Sie kommen über die Fensterliste und die Türliste ins LV, jedes Stück mit seinen Maßen.` : '';
}
/** Bauteile, die nicht ins LV gehen, weil ihnen der Aufbau fehlt (ohne Fenster und Türen). */
export const ohneAufbau = (bauteile: E[]) => bauteile.filter((b) => !b.werte.aufbau && b.werte.art !== 'fenster' && b.werte.art !== 'tuer');

/** Der Anfang einer Kennung – genug, um ein Bauteil oder eine Schicht im selben Projekt wiederzuerkennen. */
const kurz8 = (id: string) => id.slice(0, 8);
/** Text einer Schicht: „Kalksandstein, d = 17,5 cm“. */
export const schichtText = (s: E) => `${t(s.werte, 'material') || 'Schicht'}${Number(s.werte.dicke) ? `, d = ${zahl(Number(s.werte.dicke), 1)} cm` : ''}`;

/** Die Schichtenfolge von Aufbauten, an denen dieselbe Arbeit gemacht wird (das WDVS vor verschiedenen Wänden aus dem Plan): was alle haben, steht als Schicht da,
 *  wo sie sich unterscheiden, eine Zeile mit jeder Folge. Bei einem Aufbau sind es einfach seine Schichten. */
function schichtfolge(aufbauten: string[][]): string[] {
  const erste = aufbauten[0]!, kurz = Math.min(...aufbauten.map((l) => l.length)); let vorn = 0, hinten = 0;
  while (vorn < kurz && aufbauten.every((l) => l[vorn] === erste[vorn])) vorn++;
  while (hinten < kurz - vorn && aufbauten.every((l) => l.at(-1 - hinten) === erste.at(-1 - hinten))) hinten++;
  const mitte = [...new Set(aufbauten.map((l) => l.slice(vorn, l.length - hinten).join(' · ')))].filter(Boolean);
  return [...erste.slice(0, vorn), ...(mitte.length ? [mitte.length === 1 ? mitte[0]! : `je nach Bauteil: ${mitte.join(' – oder – ')}`] : []), ...(hinten ? erste.slice(-hinten) : [])];
}
/** Der Name, den alle tragen („… auf Mauerwerk 36,5 cm“ und „… auf Porenbeton 30 cm“ → ohne das Verschiedene). */
function gemeinsamerName(namen: string[]): string {
  const w = namen.map((x) => x.split(' ')), erste = w[0]!; let i = 0; while (i < erste.length && w.every((x) => x[i] === erste[i])) i++;
  const vorn = erste.slice(0, i).join(' '), auf = `${vorn} `.lastIndexOf(' auf '); return namen.includes(vorn) || auf < 0 ? vorn || namen[0]! : vorn.slice(0, auf);
}

/** Alle Positionsnummern, die die Aufbauten dieser Bauteile brauchen (zum Nachschlagen vor der Rechnung). */
export function modellCodes(bauteile: E[], aufbauten: Record<string, E | undefined>, schichten: E[]): string[] {
  const ids = new Set(bauteile.filter(nimmt).map((b) => String(b.werte.aufbau)));
  return [...new Set([...[...ids].flatMap((a) => teileLesen(aufbauten[a]?.werte.teile)), ...schichten.filter((s) => ids.has(String(s.werte.aufbau))).flatMap((s) => teileLesen(s.werte.teile))].map((t) => t[0]))];
}

const posText = (w: Werte | undefined) => [t(w, 'grundtext'), t(w, 'langtext')].filter(Boolean).join('\n');

/** Gliederung des LV (wie bisher beim LV aus der Kostenermittlung, besprochen am 13.11.2026): zwei Schalter statt eines Untertitels je Bauteil.
 *  bloecke „aufbau“: je Aufbau ein Block mit seinen Schichten (Hinweis mit der Schichtenfolge) · „leistung“: gleiche Leistung aus mehreren
 *  Aufbauten wird eine Position (Mengen addiert, Herkunft im Langtext), Blöcke nach Gruppe der Positionsdatenbank (Beton, Schalung …).
 *  ebenen „gliederung“: Titel und je Block ein Untertitel (bei „aufbau“ der Hinweis) · „eine“: keine Titel, jeder Block mit Hinweistext als Überschrift.
 *  titel „kg“ | „lb“: Titel nach Kostengruppe (DIN 276) oder Leistungsbereich – Leistungsbereich nur mit „leistung“. */
export interface LvGliederung { bloecke: 'aufbau' | 'leistung'; ebenen: 'gliederung' | 'eine'; titel: 'kg' | 'lb' }
export const GLIEDERUNG_AB_WERK: LvGliederung = { bloecke: 'aufbau', ebenen: 'gliederung', titel: 'kg' };
/** Am LV gemerkt („leistung/eine/lb“), damit der Abgleich später dieselbe Gliederung nimmt. */
export const gliederungText = (g: LvGliederung) => `${g.bloecke}/${g.ebenen}/${g.titel}`;
export function gliederungLesen(t: unknown): LvGliederung {
  const [b, e, ti] = String(t ?? '').split('/');
  return { bloecke: b === 'leistung' ? 'leistung' : 'aufbau', ebenen: e === 'eine' ? 'eine' : 'gliederung', titel: ti === 'lb' ? 'lb' : 'kg' };
}

type Pos = LvZeilePlan & { bereich: string; gruppe: string; text: string; mass?: Aufgemessen & { regel: Uebermessen } };   // text: Text der Position (ohne Herkunft); mass: netto und übermessen (VOB/C)
interface Block { kg: string; kgTitel: string; aufbau: string; hinweis?: LvZeilePlan; pos: Pos[] }

/** `stufe`: die Belegstufe der Menge eines Bauteils – an der Position steht die schwächste (Entscheidung vom 24.12.2026).
 *  `preis`: Schätzpreis je Position (z. B. Mittelpreis × Faktor auf heute) – dann trägt jede Position aus dem Baukasten ihren EP mit (LV aus der Kostenermittlung). */
export function bauteileInsLv(bauteile: E[], aufbauten: Record<string, E | undefined>, schichten: E[], kgs: Record<string, E | undefined>, positionen: Record<string, Werte | undefined> = {},
  preis?: (w: Werte) => number | null, gliederung: LvGliederung = GLIEDERUNG_AB_WERK, oeffnungen: Map<string, Oeffnungen> = new Map(), stufe?: (b: E) => string | null): LvZeilePlan[] {
  const bloecke: Block[] = [];
  const kgNr = (b: E) => t(kgs[String(b.werte.kostengruppe ?? '')]?.werte, 'nummer') || 'ohne';
  const jeKg = new Map<string, E[]>(), stufen = new Map(stufe ? bauteile.map((b) => [b.id, stufe(b)]) : []), stufeVon = (ids: string[]) => { const s = schwaechsteStufe(ids.map((id) => stufen.get(id))); return s ? { stufe: s } : {}; };
  for (const b of bauteile.filter((x) => nimmt(x) && aufbauten[String(x.werte.aufbau)])) (jeKg.get(kgNr(b)) ?? jeKg.set(kgNr(b), []).get(kgNr(b))!).push(b);
  const nach = [...jeKg.keys()].sort((a, b) => (a === 'ohne' ? 1 : b === 'ohne' ? -1 : a.localeCompare(b, 'de', { numeric: true })));
  for (const kg of nach) {
    const B = jeKg.get(kg)!, k0 = `${MODELL}|${kg}`;
    const kgZeile = Object.values(kgs).find((x) => t(x?.werte, 'nummer') === kg), kgTitel = kg === 'ohne' ? 'ohne Kostengruppe' : [kg, t(kgZeile?.werte, 'name')].filter(Boolean).join(' ');
    // dieselbe Arbeit an verschiedenen Wänden (WDVS vor dem, was der Plan je Wand zeigt) ist eine Leistung: Der erste ihrer Aufbauten steht für alle
    const jeAufbau = new Map<string, E[]>(), arbeit = new Map<string, string>(), kennung = (id: string) => t(aufbauten[id]!.werte, 'kennung'), arbeitAn = (b: E) => (b.werte.nur_positionen ? arbeitVon(kennung(String(b.werte.aufbau))) : null);
    for (const b of B) { const w = arbeitAn(b), id = String(b.werte.aufbau), bisher = w ? arbeit.get(w) : undefined; if (w && (!bisher || kennung(id) < kennung(bisher))) arbeit.set(w, id); }
    for (const b of B) { const w = arbeitAn(b), a = w ? arbeit.get(w)! : String(b.werte.aufbau); (jeAufbau.get(a) ?? jeAufbau.set(a, []).get(a)!).push(b); }
    for (const [aid, bts] of [...jeAufbau].sort((x, y) => t(aufbauten[x[0]]?.werte, 'name').localeCompare(t(aufbauten[y[0]]?.werte, 'name'), 'de'))) {
      const a = aufbauten[aid]!, alle = [aid, ...new Set(bts.map((b) => String(b.werte.aufbau)).filter((x) => x !== aid))], je = new Map(alle.map((id) => [id, schichten.filter((s) => s.werte.aufbau === id).sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0))])), S = je.get(aid)!;
      const dicken = new Set([...je.values()].map((l) => Math.round(l.reduce((s, x) => s + (Number(x.werte.dicke) || 0), 0) * 10) / 10)), dicke = dicken.size === 1 ? [...dicken][0]! : 0, an = gemeinsamerName(alle.map((id) => t(aufbauten[id]!.werte, 'name')));
      const blk: Block = { kg, kgTitel, aufbau: aid, pos: [], ...(S.length ? { hinweis: { schluessel: `${k0}|${aid}`, art: 'hinweis' as const, kurztext: `Aufbau ${an}`, menge: null, einheit: '', herkunft: [],
        langtext: [...schichtfolge([...je.values()].map((l) => l.map(schichtText))).map((s, i) => `${i + 1}. ${s}`), ...(dicke ? [`Gesamtdicke ${zahl(dicke, 1)} cm`] : [])].join('\n') } } : {}) };
      bloecke.push(blk);
      const jeEinheit = new Map<string, E[]>();
      for (const b of bts) { const e = t(b.werte, 'einheit') || 'm2'; (jeEinheit.get(e) ?? jeEinheit.set(e, []).get(e)!).push(b); }
      // woher die Mengen kommen (Bauteile, Aufbau) steht nicht im Langtext – den lesen die Bieter:innen als Leistung; der Quellverweis an der
      // Position zeigt es aus dem Modell (21.12.2026)
      const menge = (be: E[]) => Math.round(be.reduce((x, b) => x + (Number(b.werte.menge) || 0), 0) * 100) / 100;
      const dazu = (z: LvZeilePlan, w?: Werte, mass?: Pos['mass']) => blk.pos.push({ ...z, ...stufeVon(z.herkunft), stellen: stellenVon(z, t(w, 'gruppe')), ...(mass ? { mass } : {}), aufteilung: t(w, 'bereich') || (kg === 'ohne' ? 'Weitere Leistungen' : kgTitel), bereich: t(w, 'bereich'), gruppe: t(w, 'gruppe'), text: posText(w) });
      // die Stelle im Modell: Bauteil und Schicht (genau diese), Bauteil und Gruppe der Positionsdatenbank (für einen ganz anderen Aufbau)
      const stellenVon = (z: LvZeilePlan, gruppe: string) => { const s = z.schluessel.split('|')[3] ?? '', stelle = t(S.find((x) => x.id === s)?.werte, 'kennung');
        const bei = (b: string) => { const id = String(bts.find((x) => x.id === b)!.werte.aufbau); return kurz8((id !== aid && stelle && je.get(id)!.find((x) => x.werte.kennung === stelle)?.id) || s); };
        return z.herkunft.flatMap((b) => [`${kurz8(b)}.${bei(b)}`, ...(gruppe ? [`${kurz8(b)}~${abdruck(gruppe)}`] : [])]); };
      // weder Schichten noch Positionen: eine Position für den ganzen Aufbau (trägt er selbst Positionen, stehen die darunter – sonst käme dieselbe Leistung zweimal)
      if (!S.length && !teileLesen(a.werte.teile).length) for (const [e, be] of jeEinheit) dazu({ schluessel: `${k0}|${aid}|-|${e}`, art: 'normal', kurztext: an, einheit: EINHEIT[e] ?? e, menge: menge(be), langtext: '', herkunft: be.map((b) => b.id),
        ...(preis && be.length === 1 && Number(be[0]!.werte.betrag) > 0 ? { ep: Number(be[0]!.werte.betrag) } : {}) });
      // Positionen aus dem Baukasten: Menge = Bauteilmenge × Faktor, Text und Einheit von der Position
      const ausTeilen = (k: string, teile: Teil[], vor: string) => {
        for (const [code, f] of teile) for (const [e, be] of jeEinheit) {
          const w = positionen[code], einheit = t(w, 'einheit') || (EINHEIT[e] ?? e), regel = e === 'm2' && einheit === 'm²' ? regelFuer(t(w, 'bereich')) : undefined;
          // eine Fläche wird nach der ATV des Gewerks aufgemessen: Öffnungen bis zu ihrer Grenze zählen mit (Entscheidung 24.12.2026)
          const teileMass = regel && be.some((b) => oeffnungen.has(b.id)) ? be.map((b) => aufmessen(Number(b.werte.menge) || 0, oeffnungen.get(b.id), regel)) : null;
          const mass = regel && teileMass ? { regel, netto: teileMass.reduce((x, y) => x + y.netto, 0) * f, ueber: teileMass.reduce((x, y) => x + y.ueber, 0) * f, anzahl: teileMass.reduce((x, y) => x + y.anzahl, 0) } : undefined;
          dazu({ schluessel: `${k}|${code}|${e}`, art: 'normal', kurztext: t(w, 'kurz') || `Position ${code}`, einheit,
            katalog: code, menge: mass ? mengeAus(mass) : Math.round(menge(be) * f * 100) / 100, langtext: [posText(w), vor].filter(Boolean).join('\n\n'), herkunft: be.map((b) => b.id),
            ...(preis && w ? { ep: preis(w) } : {}) }, w, mass);
        }
      };
      S.forEach((s, i) => {
        const teile = teileLesen(s.werte.teile);
        if (teile.length) { ausTeilen(`${k0}|${aid}|${s.id}`, teile, `Gemäß vorangegangenem Aufbau „${an}“, ${schichtText(s)}.`); return; }
        // eine Schicht ohne Position: offen, also auszuschreiben – außer an einer Leistung, die ihre Positionen selbst nennt (die alte Wand hinter der neuen Dämmung bleibt)
        for (const [e, alle] of jeEinheit) { const be = alle.filter((b) => !b.werte.nur_positionen); if (be.length) dazu({ schluessel: `${k0}|${aid}|${s.id}|${e}`, art: 'normal', kurztext: schichtText(s), einheit: EINHEIT[e] ?? e,
          menge: menge(be), langtext: `Gemäß vorangegangenem Aufbau „${an}“, Schicht ${i + 1} von ${S.length}.`, herkunft: be.map((b) => b.id) }); }
      });
      ausTeilen(`${k0}|${aid}|fest`, teileLesen(a.werte.teile), `Gehört zum Aufbau „${an}“.`);
    }
  }
  return gliedern(bloecke, gliederung);
}

/** Menge aus netto und übermessen – jeder Teil auf zwei Stellen, damit der Rechenweg genau auf sie kommt. */
const mengeAus = (m: Aufgemessen) => Math.round((Math.round(m.netto * 100) / 100 + Math.round(m.ueber * 100) / 100) * 100) / 100;
const ohneMeta = ({ bereich: _b, gruppe: _g, text: _t, mass, ...z }: Pos): LvZeilePlan => { const r = mass ? rechenwegText(mass, mass.regel) : ''; return r ? { ...z, rechenweg: r } : z; };
/** Blöcke → LV-Zeilen in der gewählten Gliederung. */
function gliedern(bloecke: Block[], g: LvGliederung): LvZeilePlan[] {
  const aus: LvZeilePlan[] = [], titelZeile = (schluessel: string, kurztext: string): LvZeilePlan => ({ schluessel, art: 'titel', kurztext, langtext: '', menge: null, einheit: '', herkunft: [] });
  if (g.bloecke === 'aufbau') {
    let kg = '';
    for (const b of bloecke) {
      if (g.ebenen === 'gliederung' && b.kg !== kg) { kg = b.kg; aus.push(titelZeile(`${MODELL}|${b.kg}`, b.kgTitel)); }
      if (b.hinweis) aus.push(b.hinweis);
      aus.push(...b.pos.map(ohneMeta));
    }
    return aus;
  }
  // je Leistung: gleiche Position (Katalog bzw. Kurztext, Einheit, Schätzpreis) im selben Titel und Block wird eine – Mengen addiert
  const titelVon = (b: Block, p: Pos) => (g.titel === 'lb' ? p.bereich || b.kgTitel : b.kgTitel), blockVon = (b: Block, p: Pos) => p.gruppe || p.bereich || b.kgTitel;
  const gruppen = new Map<string, Map<string, { z: LvZeilePlan; p: Pos }[]>>();
  for (const b of bloecke) for (const p of b.pos) {
    const tk = titelVon(b, p), bk = blockVon(b, p), G = gruppen.get(tk) ?? gruppen.set(tk, new Map()).get(tk)!, L = G.get(bk) ?? G.set(bk, []).get(bk)!;
    const x = L.find((y) => (y.z.katalog || y.z.kurztext) === (p.katalog || p.kurztext) && y.z.einheit === p.einheit && (y.z.ep ?? null) === (p.ep ?? null));
    if (x) { x.z.menge = Math.round(((x.z.menge ?? 0) + (p.menge ?? 0)) * 1000) / 1000;
      // eine der beiden ist aufgemessen: Die Rechenwege laufen zusammen, die andere zählt netto
      const regel = x.p.mass?.regel ?? p.mass?.regel, a = (q: Pos) => q.mass ?? { netto: q.menge ?? 0, ueber: 0, anzahl: 0 };
      if (regel) { const [m, n] = [a(x.p), a(p)]; x.p = { ...x.p, mass: { regel, netto: m.netto + n.netto, ueber: m.ueber + n.ueber, anzahl: m.anzahl + n.anzahl } }; const r = rechenwegText(x.p.mass!, regel); x.z.menge = mengeAus(x.p.mass!); if (r) x.z.rechenweg = r; }
      x.p = { ...x.p, menge: x.z.menge }; x.z.herkunft = [...new Set([...x.z.herkunft, ...p.herkunft])]; x.z.stellen = [...new Set([...(x.z.stellen ?? []), ...(p.stellen ?? [])])];
      const s = schwaechsteStufe([x.z.stufe, p.stufe]); if (s) x.z.stufe = s; else delete x.z.stufe; continue; }
    const k = `${MODELL}|L|${tk}|${bk}|${p.katalog || abdruck(p.kurztext)}|${p.einheit}`;
    L.push({ z: { ...ohneMeta(p), schluessel: k, langtext: p.text }, p });
  }
  const mehrere = gruppen.size > 1;
  for (const [tk, G] of gruppen) {
    const kt = `${MODELL}|L|${tk}`;
    if (g.ebenen === 'gliederung') aus.push(titelZeile(kt, tk));
    for (const [bk, L] of G) {
      if (g.ebenen === 'gliederung') { if (G.size > 1 || bk !== tk) aus.push(titelZeile(`${kt}|${bk}`, bk)); }
      else aus.push({ schluessel: `${kt}|${bk}`, art: 'hinweis', kurztext: mehrere && bk !== tk ? `${tk} – ${bk}` : bk, langtext: '', menge: null, einheit: '', herkunft: [] });
      for (const { z } of L) aus.push(z);
    }
  }
  return aus;
}

/** Woher eine Position aus dem Modell ihre Menge hat (Quellverweis): je Aufbau Name und Summe der Mengen, dazu die Bauteile und Leistungen selbst – aus ihren Kennungen im Plan. */
export interface Mengenquelle { aufbau: string; name: string; menge: number; einheit: string; ids: string[] }
export function herkunftImModell(ids: string[], baustein: (id: string) => (E & { geloescht?: boolean }) | undefined, aufbauten: Record<string, E | undefined>): Mengenquelle[] {
  const je = new Map<string, Mengenquelle>();
  for (const id of ids) { const b = baustein(id); if (!b || b.geloescht) continue;
    const a = String(b.werte.aufbau ?? ''), e = t(b.werte, 'einheit') || 'm2', k = `${a}|${e}`;
    const x = je.get(k) ?? je.set(k, { aufbau: a, name: t(aufbauten[a]?.werte, 'name') || t(b.werte, 'name'), menge: 0, einheit: EINHEIT[e] ?? e, ids: [] }).get(k)!;
    x.ids.push(id); x.menge = Math.round((x.menge + (Number(b.werte.menge) || 0)) * 100) / 100; }
  return [...je.values()].sort((x, y) => x.name.localeCompare(y.name, 'de', { numeric: true }));
}
