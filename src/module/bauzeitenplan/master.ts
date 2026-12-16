// Master und Kopien im Bauzeitenplan: Eine Änderung am Master geht auf Nachfrage in alle Kopien – reine Rechnung
// (vorher im Balkenplan selbst). Seit 16.12.2026 auch die Änderung in einer Kopie (in den Master und die übrigen Kopien) und in
// Gruppen, die es gleich aufgebaut mehrfach gibt, ohne dass sie per Duplizieren entstanden sind (Gebäude, Geschosse, Wohnungen –
// z. B. aus dem Planungsassistenten oder der Übernahme): gleiche Ebene, darunter dieselben Leistungen in derselben Folge. Übernommen wird nur, was in einer Kopie noch so steht wie vorher im Master (von Hand
// Geändertes bleibt); der Name der obersten Zeile bleibt in jeder Kopie ihr eigener. Neue Zeilen im Master kommen an die
// entsprechende Stelle jeder Kopie, gelöschte nehmen ihre Gegenstücke mit (Kette überbrückt wie bei Entf).
import type { Wert } from '../../kern/modell';
import { block, kopienVon, loeschen, masterNeu, type L, type VM, type Vorlage } from './bearbeiten';

export const MASTERFELDER = ['name', 'dauer', 'unterbrechung', 'gewerk', 'vob', 'unternehmer', 'firma', 'farbe', 'notiz'];
type W = Record<string, Wert>;
type Befehl = { objekt: string; art: string; objektId: string; werte?: W | null };

export interface MasterUmfeld {
  v: () => VM[]; l: () => L[];                     // Plan jetzt (Getter: „übernehmen“ rechnet später mit dem dann gültigen Stand)
  werte: (id: string) => W | undefined;            // Werte eines Vorgangs jetzt
  linkAlt: (id: string) => W | undefined;          // Werte einer (gerade gelöschten) Verknüpfung
  kopienDer: (id: string) => string[];             // Vorgänge, die Kopie dieser Zeile sind
  z: W; neu: () => string; autom: boolean;
}

/** Wo eine Zeile noch einmal vorkommt: in Master und Kopien (über kopie_von) oder in gleich aufgebauten Gruppen. gruppe: die Gruppe,
 *  die mehrfach da ist; ziele: die Gegenstücke der Zeile; oben: die Zeile ist selbst die oberste der Gruppe (ihr Name bleibt eigen).
 *  name: Name einer Zeile (für eine gerade geänderte der vorige). */
export function gegenstuecke(v: VM[], id: string, name: (id: string) => string): { art: 'master' | 'kopie' | 'gleich'; gruppe: string; ziele: string[]; oben: boolean } | null {
  const i = v.findIndex((x) => x.id === id); if (i < 0) return null;
  const r = v[i]!;
  // Master und Kopien: das Gegenstück im Master, dann in jeder Kopie
  const imMaster = (k: number) => { const e = v[k]!.ebene; for (let j = k; j >= 0; j--) if (v[j]!.master && v[j]!.ebene <= e && block(v, j) > k) return v[j]!; return undefined; };
  const m = imMaster(i);
  const rm = m ? r.id : r.kopieVon ? r.kopieVon : undefined;
  const mm = m ?? (rm ? imMaster(v.findIndex((x) => x.id === rm)) : undefined);
  if (mm && rm) {
    const K = kopienVon(v, mm.id);
    const ziele = [rm, ...K.map((k) => (rm === mm.id ? k.top : k.glieder.get(rm))).filter((x): x is string => !!x)].filter((x) => x !== r.id);
    const oben = rm === mm.id;
    if (ziele.length) return { art: m ? 'master' : 'kopie', gruppe: name(mm.id), ziele, oben };
  }
  // gleich aufgebaute Gruppen: von innen nach außen die erste umgebende Gruppe, die es noch einmal gibt
  const nm = new Map<string, string>(), n = (x: VM) => nm.get(x.id) ?? (nm.set(x.id, name(x.id).trim().toLowerCase()), nm.get(x.id)!);
  const bau = (g: number) => { const e = block(v, g); if (e - g !== block(v, i0g) - i0g) return ''; return v.slice(g + 1, e).map((x) => `${x.ebene - v[g]!.ebene}:${n(x)}`).join('|'); };
  let i0g = i;
  for (let g = i, e = r.ebene + 1; g >= 0; g--) {
    if (v[g]!.ebene >= e) continue;
    e = v[g]!.ebene;
    if (block(v, g) <= g + 1 || block(v, g) <= i) continue;   // keine Gruppe oder die Zeile liegt nicht darin
    i0g = g; const b = bau(g), off = i - g;
    const andere = v.map((_, k) => k).filter((k) => k !== g && v[k]!.ebene === e && block(v, k) > k + 1 && bau(k) === b);
    if (andere.length) return { art: 'gleich', gruppe: name(v[g]!.id), ziele: andere.map((k) => v[k + off]!.id), oben: off === 0 };
    if (e === 0) break;
  }
  return null;
}

/** Was ein eigener Schritt für die Kopien bedeutet – null, wenn er keinen Master berührt. gleich: geändert in einer Kopie oder einer
 *  gleich aufgebauten Gruppe (dann „überall“ statt „in die Kopien“). */
export function masterNachziehen(wieder: Befehl[], gegen: Befehl[], u: MasterUmfeld): { mname: string; kopien: number; gleich?: boolean; uebernehmen: () => Vorlage[] } | null {
  const v = u.v(), l = u.l();
  const aenderungen = wieder.filter((b) => b.objekt === 'vorgang' && b.art === 'aendern' && Object.keys(b.werte ?? {}).some((k) => MASTERFELDER.includes(k)));
  const neue = wieder.filter((b) => b.objekt === 'vorgang' && b.art === 'anlegen' && !b.werte?.kopie_von);
  const weg = wieder.filter((b) => b.objekt === 'vorgang' && b.art === 'loeschen'), wegLinks = wieder.filter((b) => b.objekt === 'verknuepfung' && b.art === 'loeschen');
  if (!aenderungen.length && !neue.length && !weg.length) return null;
  // zu welchem Master gehört die geänderte Zeile? (der Master selbst oder eine Zeile darin)
  const masterVon = (id: string) => { let i = v.findIndex((x) => x.id === id); if (i < 0) return undefined; const e = v[i]!.ebene, an = i;
    for (; i >= 0; i--) if (v[i]!.master && v[i]!.ebene <= e && block(v, i) > an) return v[i]!; return undefined; };
  const name = (id: string) => String(u.werte(id)?.name ?? '');
  // für den Vergleich des Aufbaus zählt bei den gerade geänderten Zeilen ihr voriger Name
  const vorher = (id: string) => { const g = gegen.find((x) => x.objektId === id && x.werte && 'name' in x.werte); return g ? String(g.werte!.name ?? '') : name(id); };
  const befehle: Vorlage[] = [], spaeter: (() => Vorlage[])[] = []; let kopien = 0, mname = '', gleich = false;
  for (const b of aenderungen) {
    const g = gegenstuecke(v, b.objektId, vorher); if (!g) continue;
    kopien = Math.max(kopien, g.ziele.length); mname = g.gruppe; gleich = g.art !== 'master';
    const alt = gegen.find((x) => x.objektId === b.objektId)?.werte ?? {};
    for (const ziel of g.ziele) {
      const z0 = u.werte(ziel); if (!z0) continue;
      const w = Object.fromEntries(Object.entries(b.werte ?? {}).filter(([f]) => MASTERFELDER.includes(f) && !(f === 'name' && g.oben) && (z0[f] ?? null) === (alt[f] ?? null)));
      if (Object.keys(w).length) befehle.push({ objekt: 'vorgang', art: 'aendern', objektId: ziel, werte: w });
    }
  }
  for (const b of neue) {
    const m = masterVon(b.objektId); if (!m || m.id === b.objektId) continue;
    const K = kopienVon(v, m.id); if (!K.length) continue;
    kopien = K.length; mname = name(m.id);
    // erst beim Übernehmen gerechnet: so kommt mit, was inzwischen an der neuen Zeile eingetragen wurde (z. B. ihr Name)
    spaeter.push(() => { const jetzt = u.werte(b.objektId); if (!jetzt) return [];
      const w = Object.fromEntries(Object.entries(jetzt).filter(([f]) => [...MASTERFELDER, 'fortschritt', 'anfang_nicht_vor', 'abschnitt', 'teil'].includes(f)));
      return masterNeu(u.v(), u.l(), m.id, b.objektId, w, u.z, u.neu); });
    // gelöschte Verknüpfungen zwischen Zeilen des Masters: auch in den Kopien (sonst bliebe dort die Kette, die der Master überbrückt hat)
    for (const x of wegLinks) { const a = u.linkAlt(x.objektId); if (!a) continue;
      for (const k of K) { const von = k.glieder.get(String(a.von)), nach = k.glieder.get(String(a.nach));
        const g = von && nach && l.find((y) => y.von === von && y.nach === nach); if (g) befehle.push({ objekt: 'verknuepfung', art: 'loeschen', objektId: g.id }); } }
  }
  for (const b of weg) {
    const gegenstuecke = u.kopienDer(b.objektId); if (!gegenstuecke.length) continue;
    kopien = Math.max(kopien, gegenstuecke.length); mname = mname || 'Master';
    befehle.push(...loeschen(v, l, gegenstuecke, u.z, u.neu, u.autom));   // wie Entf: Kette überbrücken, Verknüpfungen mit weg
  }
  if (!befehle.length && !spaeter.length) return null;
  return { mname, kopien, ...(gleich ? { gleich } : {}), uebernehmen: () => [...befehle, ...spaeter.flatMap((f) => f())] };
}
