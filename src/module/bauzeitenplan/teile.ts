// Gebäudeteile im Bauzeitenplan (wie bisher, „Gebäudeteile in der Planung“): Bestand, Anbau, Aufstockung oder ein weiterer neuer Teil
// bekommen je einen eigenen Ablauf aus ihren Angaben (Fläche, Geschosse, Bauweise, Keller, Dach, Hülle, Ausbau – was beim Teil leer ist,
// gilt wie beim Hauptgebäude). Planung, Vorbereitung, Abschluss und die Haustechnik, die es nur einmal gibt (Wärmeerzeuger, PV,
// Hausanschlüsse …), stehen einmal im Block „Gemeinsames“. Jeder Teil hat einen Meilenstein „Beginn“ und „fertig“; nur über sie und
// über die gemeinsame Haustechnik hängen die Teile zusammen. Verknüpfungen zwischen den Teilen, die über andere Wege ohnehin gelten,
// entfallen. Mit nur einem Teil gilt der Plan wie bisher (assistent.ts). Reine Rechnung, im Browser und auf dem Server.
import type { Wert, Werte } from '../../kern/modell';
import { angabenAusGebaeude, assistent, gewerkeZusammenfassen, leistungAusKennung, type Angaben, type Katalog } from './assistent';

export type TeilArt = 'haupt' | 'bestand' | 'anbau' | 'aufstock' | 'neu';
/** Ein Gebäudeteil mit seinen Angaben als eigene Planung. k: stabil (Kennung des Gebäudeteils, „haupt“ fürs Gebäude). */
export interface TeilAngaben { k: string; n: string; art: TeilArt; angaben: Omit<Angaben, 'takt' | 'teile'> }

/** Phasen, die es bei mehreren Teilen nur einmal gibt (Block „Gemeinsames“) */
const GEMEINSAM = ['planung', 'vorb', 'abschluss'];
/** Leistungen, die es bei mehreren Teilen nur einmal gibt: Wärmeerzeuger, Erdsonden, PV, Speicher, hydraulischer Abgleich, Hausanschlüsse, Gas, Zählerschrank, Kanalanschluss */
export const GEMEIN = new Set(['waermeerz', 'erdsonde', 'pv', 'speicher', 'hydr', 'hak', 'gas', 'zaehler', 'kanal']);
const RANG: Record<TeilArt, number> = { bestand: 0, haupt: 1, anbau: 1, neu: 1, aufstock: 2 };
const GEM_FARBE = '#7a5ea8';

/** Gebäudemodell → Teile: das Gebäude ist der erste Teil (Hauptgebäude beim Neubau, sonst Bestand), dazu die Gebäudeteile. Ohne
 *  weitere Teile: leer (dann gilt der Plan wie bisher). Fläche und Geschosse leer: beim Anbau 30 % der Fläche und ein Geschoss, bei der
 *  Aufstockung die Fläche eines Geschosses und ein Geschoss (wie bisher). */
export function teileAus(g: Werte, liste: { id: string; werte: Werte }[], bauteile: { werte: Werte }[], geschosse: number): TeilAngaben[] {
  if (!liste.length) return [];
  const a0 = angabenAusGebaeude(g, bauteile, geschosse), neubau = a0.mass.includes('nb');
  const bestandMass = () => { const m = a0.mass.filter((x) => !['nb', 'an', 'au'].includes(x)); return m.some((x) => x !== 'ab') ? m : ['um', ...m]; };
  const haupt: TeilAngaben = { k: 'haupt', n: String(g.name || (neubau ? 'Hauptgebäude' : 'Bestand')), art: neubau ? 'haupt' : 'bestand',
    angaben: { ...a0, mass: neubau ? ['nb', ...a0.mass.filter((x) => x === 'ab')] : bestandMass(), einheiten: 1 } };
  const leer = (w: unknown) => w == null || w === '';
  const weitere = [...liste].sort((x, y) => Number(x.werte.reihe ?? 0) - Number(y.werte.reihe ?? 0)).map((t): TeilAngaben => {
    const lage = String(t.werte.lage ?? 'anbau'), art: TeilArt = lage === 'aufstockung' ? 'aufstock' : lage === 'bestand' ? 'bestand' : lage === 'neu' ? 'neu' : 'anbau';
    const eigen = Object.fromEntries(Object.entries(t.werte).filter(([k, w]) => !leer(w) && !['projekt', 'version', 'gebaeude', 'name', 'lage', 'reihe', 'kennung'].includes(k)));
    const w: Werte = { ...g, ...eigen };
    if (art === 'aufstock') { w.keller = 'ohne'; if (leer(t.werte.tragwerk)) w.tragwerk = 'holzrahmen'; }   // Aufstockung wie bisher ab Werk in Holz
    else if (art === 'anbau' && leer(t.werte.keller)) w.keller = 'ohne';   // der Keller des Anbaus steht am Gebäudeteil (seit 20.12.2026 keine eigene Frage am Gebäude mehr)
    if (leer(t.werte.dach_oben)) w.dach_oben = 'kalt';
    const a = angabenAusGebaeude(w, [], 0);
    const flaeche = !leer(t.werte.wohnflaeche) ? a.flaeche : art === 'anbau' ? Math.round(a0.flaeche * 0.3) : art === 'aufstock' ? Math.round(a0.flaeche / Math.max(1, a0.geschosse || 1)) : a0.flaeche;
    const gesch = !leer(t.werte.geschosszahl) ? a.geschosse : art === 'anbau' || art === 'aufstock' ? 1 : a0.geschosse;
    return { k: t.id, n: String(t.werte.name ?? ''), art, angaben: { ...a, mass: art === 'bestand' ? bestandMass() : ['nb'], ber: art === 'bestand' ? a0.ber : [], flaeche, geschosse: gesch, einheiten: 1, mengen: {},
      ...(art === 'aufstock' ? { abGeschoss: Math.max(1, a0.geschosse || 1) } : {}) } };   // die Aufstockung beginnt über dem obersten Geschoss des Bestands
  });
  return [haupt, ...weitere].map((x, i) => ({ x, i })).sort((p, q) => RANG[p.x.art] - RANG[q.x.art] || p.i - q.i).map((p) => p.x);
}

type Z = { kennung: string; werte: Record<string, Wert> };
type L = { von: string; nach: string; art: Wert; abstand: Wert };
const START = 'assistent:_start', ENDE = 'assistent:_end';
/** Leistung einer Zeile (ohne Block), z. B. „mauer“; Gruppen („_grp“) und Meilensteine beginnen mit „_“. */
const ID = new WeakMap<Z, string>();
const idVon = (z: Z) => ID.get(z) ?? '_';
const blatt = (z: Z) => !idVon(z).startsWith('_');
/** Grundleistung einer Zeile (Rohbau je Geschoss „mauer~EG“ → „mauer“) */
const basisVon = (z: Z) => idVon(z).split('~')[0]!;

/** Der Plan: mit einem Teil wie bisher, mit mehreren je Teil ein Ablauf, dazu „Gemeinsames“. */
export function planMitTeilen(k: Katalog, a: Angaben): { zeilen: Z[]; links: { kennung: string; von: string; nach: string; werte: Record<string, Wert> }[] } | null {
  const ganz = assistent(k, a);
  if (!ganz) return null;
  const T = a.teile ?? [];
  if (T.length < 2) return ganz.plan();
  const ph = (id: string) => k.leistungen.get(id)?.ph ?? '';
  const links: L[] = [];
  /** Einen Teilplan übernehmen: Kennungen mit Vorsatz, ohne eigenen Start und Ende; Verweise auf den eigenen Start kommen als „S“ zurück. */
  const ein = (angaben: Angaben, auswahl: string[], vorsatz: string, teil: string) => {
    const p = assistent(k, { ...angaben, auswahl, zusammenfassen: false });   // zusammengefasst wird erst der ganze Plan
    if (!p) return { zeilen: [] as Z[], links: [] as L[] };
    const um = (x: string) => (x === START ? 'S' : `assistent:${vorsatz}:${x.slice('assistent:'.length)}`);
    const plan = p.plan();
    const zeilen = plan.zeilen.filter((z) => z.kennung !== START && z.kennung !== ENDE).map((z) => {
      const neu: Z = { kennung: um(z.kennung), werte: { ...z.werte, ebene: Number(z.werte.ebene ?? 0) + 1, teil } }, orig = z.kennung.slice('assistent:'.length);
      ID.set(neu, orig.startsWith('_grp:') ? `_grp:${orig.slice(5).split('@')[0]}` : orig.split('@')[0]!);
      return neu;
    });
    const L2 = plan.links.filter((l) => l.nach !== ENDE && l.nach !== START).map((l) => ({ von: um(l.von), nach: um(l.nach), art: l.werte.art ?? 'ea', abstand: l.werte.abstand ?? 0 }));
    return { zeilen, links: L2 };
  };
  const senken = (rows: Z[], L2: L[]) => { const hat = new Set(L2.map((l) => l.von)); return rows.filter((z) => blatt(z) && !hat.has(z.kennung)); };
  const verbinde = (von: string, nach: string) => { if (!links.some((l) => l.von === von && l.nach === nach)) links.push({ von, nach, art: 'ea', abstand: 0 }); };
  const zeile = (kennung: string, werte: Record<string, Wert>): Z => ({ kennung, werte: { dauer: 0, fortschritt: 0, gewerk: '', unternehmer: '', notiz: '', farbe: '', unterbrechung: '', anfang_nicht_vor: null, ...werte } });

  // Gemeinsames: Planung, Vorbereitung (Kopf) und Abschluss (Fuß) aus der Auswahl des ganzen Gebäudes
  const gesamt = [...ganz.auswahl()];
  const G0 = ein({ ...a, einheiten: 1 }, gesamt.filter((id) => GEMEINSAM.includes(ph(id))), 'gem', 'Gemeinsames');
  let abschnitt = ''; const kopf: Z[] = [], fuss: Z[] = [];
  for (const z of G0.zeilen) { if (idVon(z).startsWith('_grp:')) abschnitt = idVon(z).slice(5); (abschnitt === 'abschluss' ? fuss : kopf).push(z); }
  const kopfL = G0.links.filter((l) => kopf.some((z) => z.kennung === l.nach)), fussL = G0.links.filter((l) => fuss.some((z) => z.kennung === l.nach));
  const kopfEnde = senken(kopf, kopfL), nachKopf = kopfEnde.length ? kopfEnde.map((z) => z.kennung) : [START];
  for (const l of kopfL) l.von === 'S' ? verbinde(START, l.nach) : links.push(l);

  // je Teil ein eigener Ablauf mit „Beginn“ und „fertig“; was es nur einmal gibt, sammelt sich für „Gemeinsames“
  // je Teil die Empfehlung zu seinen Angaben (wie bisher); was in der Auswahl des Gebäudes abgewählt ist, fehlt überall, was dort
  // dazugewählt ist, kommt zum ersten Teil
  const empfohlen = new Set(ganz.empfehlung()), ab = new Set([...empfohlen].filter((x) => a.auswahl && !a.auswahl.includes(x)));
  const dazu = (a.auswahl ?? []).filter((x) => !empfohlen.has(x));
  const gemSel = new Set<string>(), bloecke: Z[][] = [], alleEnden: string[] = [], teilZeilen: Z[] = [];
  T.forEach((t, i) => {
    const ang = { ...t.angaben, takt: a.takt, dauern: a.dauern, faktor: a.faktor, planung: a.planung } as Angaben;
    const eigen = assistent(k, ang);
    const basis = [...new Set([...(eigen ? eigen.empfehlung() : []).filter((x) => !ab.has(x)), ...(i === 0 ? dazu : [])])];
    const sel = basis.filter((id) => {
      const p0 = ph(id);
      if (!p0 || GEMEINSAM.includes(p0) || (t.art === 'aufstock' && p0 === 'erd')) return false;
      if (GEMEIN.has(id)) { gemSel.add(id); return false; }
      return true;
    });
    const B = ein(ang, sel, `t:${t.k}`, t.n);
    const kopfZ = zeile(`assistent:t:${t.k}:_teil`, { name: t.n, ebene: 0, teil: t.n });
    const leaves = B.zeilen.filter(blatt);
    if (leaves.length) {
      const b0 = leaves[0]!, bn = leaves[leaves.length - 1]!;
      const beg = zeile(`assistent:t:${t.k}:_beginn`, { name: `${t.n} – Beginn`, ebene: b0.werte.ebene ?? 1, teil: t.n });
      const fer = zeile(`assistent:t:${t.k}:_fertig`, { name: `${t.n} – fertig`, ebene: bn.werte.ebene ?? 1, teil: t.n });
      for (const s of senken(B.zeilen, B.links)) verbinde(s.kennung, fer.kennung);
      for (const v of nachKopf) verbinde(v, beg.kennung);
      for (const l of B.links) l.von === 'S' ? verbinde(beg.kennung, l.nach) : links.push(l);
      B.zeilen.splice(B.zeilen.indexOf(b0), 0, beg); B.zeilen.splice(B.zeilen.indexOf(bn) + 1, 0, fer);
      alleEnden.push(fer.kennung);
    } else for (const l of B.links) l.von === 'S' ? nachKopf.forEach((v) => verbinde(v, l.nach)) : links.push(l);
    bloecke.push(B.zeilen.filter(blatt)); teilZeilen.push(kopfZ, ...B.zeilen);
  });

  // gemeinsame Haustechnik: folgt auf die Leistungen der Teile, auf die sie im Katalog folgt – und die Teile folgen auf sie
  let gemT: Z[] = [];
  if (gemSel.size) {
    const H = ein({ ...T[0]!.angaben, takt: a.takt, dauern: a.dauern, faktor: a.faktor } as Angaben, [...gemSel], 'gem:h', 'Gemeinsames');
    gemT = H.zeilen;
    const vorg = (id: string) => (k.leistungen.get(id)?.a ?? []).map((x) => x.id);
    const inTeilen = (id: string) => bloecke.flatMap((L2) => L2.filter((z) => basisVon(z) === id));
    for (const l of H.links) l.von === 'S' ? nachKopf.forEach((v) => verbinde(v, l.nach)) : links.push(l);
    for (const g of H.zeilen.filter(blatt)) {
      const P2 = vorg(basisVon(g)).flatMap(inTeilen);
      if (!P2.length) continue;
      for (let i = links.length - 1; i >= 0; i--) if (links[i]!.nach === g.kennung && nachKopf.includes(links[i]!.von)) links.splice(i, 1);
      P2.forEach((z) => verbinde(z.kennung, g.kennung));
    }
    for (const L2 of bloecke) for (const t of L2) for (const g of H.zeilen.filter(blatt)) if (vorg(basisVon(t)).includes(basisVon(g))) verbinde(g.kennung, t.kennung);
    const hat = new Set(links.map((l) => l.von));
    alleEnden.push(...H.zeilen.filter((z) => blatt(z) && !hat.has(z.kennung)).map((z) => z.kennung));
  }
  // Abschluss nach allen Teilen: was im Fuß nicht auf eine andere Leistung des Fußes folgt, folgt auf die Enden aller Teile
  const imFuss = new Set(fuss.map((z) => z.kennung));
  for (const l of fussL) if (imFuss.has(l.von)) links.push(l);
  for (const z of fuss.filter(blatt)) if (!fussL.some((l) => l.nach === z.kennung && imFuss.has(l.von))) (alleEnden.length ? alleEnden : nachKopf).forEach((v) => verbinde(v, z.kennung));
  const fussEnde = senken(fuss, fussL);
  for (const v of fussEnde.length ? fussEnde.map((z) => z.kennung) : alleEnden.length ? alleEnden : [START]) verbinde(v, ENDE);

  const gemKopf = zeile('assistent:gem:_teil', { name: 'Gemeinsames', ebene: 0, teil: 'Gemeinsames', farbe: GEM_FARBE });
  const alle = [zeile(START, { name: 'Projektstart', ebene: 0 }), gemKopf, ...kopf, ...gemT, ...fuss, ...teilZeilen, zeile(ENDE, { name: 'Gesamtabnahme / Übergabe', ebene: 0 })];
  alle.forEach((z, i) => { z.werte.reihe = i + 1; });
  const ganzerPlan = { zeilen: alle, links: ohneUmwege(links, new Map(alle.map((z) => [z.kennung, String(z.werte.teil ?? '')]))).map((l) => ({ kennung: `${l.von}>${l.nach}`, von: l.von, nach: l.nach, werte: { art: l.art, abstand: l.abstand, von_abschnitt: null, nach_abschnitt: null } as Record<string, Wert> })) };
  return a.zusammenfassen === false ? ganzerPlan : gewerkeZusammenfassen(ganzerPlan, (kn) => !!k.leistungen.get(leistungAusKennung(kn))?.w);
}

/** Nur die nötigen Verknüpfungen zwischen den Teilen: eine Verknüpfung von einem Teil in einen anderen entfällt, wenn ihr Ziel über
 *  andere Verknüpfungen ohnehin danach kommt (die Termine bleiben gleich). */
function ohneUmwege(L0: L[], teil: Map<string, string>): L[] {
  const L2 = [...L0];
  const nach = new Map<string, L[]>();
  for (const l of L2) (nach.get(l.von) ?? nach.set(l.von, []).get(l.von)!).push(l);
  const erreicht = (von: string, ziel: string, ohne: L) => {
    const gesehen = new Set<string>(), stapel = [von];
    while (stapel.length) {
      const x = stapel.pop()!;
      for (const l of nach.get(x) ?? []) {
        if (l === ohne || gesehen.has(l.nach)) continue;
        if (l.nach === ziel) return true;
        gesehen.add(l.nach); stapel.push(l.nach);
      }
    }
    return false;
  };
  for (const l of [...L2]) {
    const a = teil.get(l.von) ?? '', b = teil.get(l.nach) ?? '';
    if (!a || !b || a === b || l.art !== 'ea' || Number(l.abstand) !== 0) continue;
    if (erreicht(l.von, l.nach, l)) { L2.splice(L2.indexOf(l), 1); nach.get(l.von)!.splice(nach.get(l.von)!.indexOf(l), 1); }
  }
  return L2;
}
