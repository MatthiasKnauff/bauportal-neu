// Startseite als Raster (wie bisher): 12 Spalten, App-Kacheln und Widgets liegen auf Feldern – verschieben, Größe ändern, ausblenden,
// zurückholen; je Person und Gerät (Rechner / Handy) eine eigene Einrichtung. Hier nur die Rechnung, ohne Oberfläche.
// Kennungen: „a:<App>“ = App-Kachel, „w:<Name>“ = Widget, „o:<Kennung>“ = Ordner mit App-Kacheln (liegt wie eine App-Kachel).

/** p: bei Projekt-Widgets ein fest gewähltes Projekt (wie bisher „▾“) – ohne folgt das Widget der Projektwahl oben */
export interface Teil { i: string; x: number; y: number; w: number; h: number; nur?: 'pc' | 'handy'; gr?: Stufe; p?: string }
/** Ordner (Wunsch 05.12.2026): App-Kacheln gruppiert; apps = Kennungen „a:…“ in ihrer Reihenfolge */
export interface Ordner { id: string; titel: string; apps: string[] }
export interface Raster { items: Teil[]; weg: string[]; fest?: boolean; ordner?: Ordner[] }
export type Stufe = 's' | 'k' | 'b' | 'g';   // s: nur das Symbol (Handy, vier je Reihe – Entscheidung 15.12.2026 „plakativer“)
export type Geraet = 'pc' | 'handy';

export const SPALTEN = 12;
type Art = 'a' | 'w';
export const artVon = (i: string): Art => (i[0] === 'w' ? 'w' : 'a');   // ein Ordner liegt wie eine App-Kachel
/** je Art: Breite und Höhe von–bis in Feldern, und die Größe einer neuen Kachel / eines neuen Widgets */
export const GRENZEN: Record<Art, { w: [number, number]; h: [number, number]; d: [number, number] }> = { a: { w: [2, 6], h: [1, 2], d: [3, 1] }, w: { w: [3, 12], h: [2, 16], d: [6, 4] } };
const STANDARD: Record<string, [number, number]> = { 'w:zutun': [6, 9], 'w:kosten': [4, 4], 'w:honorar': [4, 4], 'w:griffe': [12, 4] };
/** Größe ⤢ am Handy: Symbol → klein → breit → groß → Symbol (Widgets ohne Symbol); am Rechner wird an der Ecke gezogen */
export const STUFE_NACH: Record<Stufe, Stufe> = { s: 'k', k: 'b', b: 'g', g: 's' };
export const STUFE_TITEL: Record<Stufe, string> = { s: 'Symbol', k: 'klein', b: 'breit', g: 'groß' };
const STUFE_MASS: Record<Art, Record<Stufe, [number, number]>> = { a: { s: [2, 1], k: [3, 1], b: [6, 1], g: [6, 2] }, w: { s: [4, 4], k: [4, 4], b: [12, 4], g: [6, 8] } };

export const ueberlappt = (a: Teil | Omit<Teil, 'i'>, b: Teil | Omit<Teil, 'i'>) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const unten = (L: Teil[], art?: Art) => L.filter((r) => !art || artVon(r.i) === art).reduce((m, r) => Math.max(m, r.y + r.h), 0);
/** erster freier Platz für w × h Felder, zeilenweise von oben links */
export function freierPlatz(L: Teil[], w: number, h: number): { x: number; y: number } {
  for (let y = 0; ; y++) for (let x = 0; x + w <= SPALTEN; x++) if (!L.some((r) => ueberlappt(r, { x, y, w, h }))) return { x, y };
}
/** Alles rückt nach oben, ohne Überlappung; „fest“ (gerade gezogen oder vergrößert) bekommt seinen Platz zuerst. Ändert die Teile selbst. */
export function verdichten(L: Teil[], fest?: Teil): Teil[] {
  const R: Teil[] = fest ? [fest] : [];
  for (const it of L.filter((i) => i !== fest).sort((p, q) => p.y - q.y || p.x - q.x)) { it.y = 0; while (R.some((r) => ueberlappt(r, it))) it.y++; R.push(it); }
  if (fest) { const A = R.filter((r) => r !== fest); while (fest.y > 0 && !A.some((r) => ueberlappt(r, { ...fest, y: fest.y - 1 }))) fest.y--; }
  return L;
}

/** Die Einrichtung für das, was es gerade gibt (ids): Gespeichertes bleibt, Neues bekommt einen Platz – neue Apps bei den Kacheln (nicht
 *  unter den Widgets), neue Widgets rechts unter den Kacheln, „Zu tun“ links; am Handy steht „Zu tun“ oben. Ausgeblendetes bleibt weg. */
export function layout(r: Raster | null, ids: string[], geraet: Geraet): Teil[] {
  const da = new Set(ids), weg = new Set(r?.weg ?? []);
  const L = (r?.items ?? []).filter((it) => da.has(it.i) && !weg.has(it.i)).map((it) => ({ ...it }));
  const hat = new Set(L.map((it) => it.i));
  for (const i of ids) {
    if (hat.has(i) || weg.has(i)) continue;
    const [w, h] = STANDARD[i] ?? GRENZEN[artVon(i)].d;
    // am Handy oben: die Handgriffe, darunter „Zu tun“
    if (geraet === 'handy' && (i === 'w:zutun' || i === 'w:griffe')) { L.forEach((t) => { t.y += h; }); L.push({ i, x: 0, y: 0, w: SPALTEN, h }); continue; }
    if (artVon(i) === 'a') {   // freier Platz zwischen den Kacheln, sonst eine Zeile unter der letzten Kachel – was dort steht, rückt nach unten
      const u = unten(L, 'a');
      let p: { x: number; y: number } | null = null;
      for (let y = 0; y + h <= u && !p; y++) for (let x = 0; x + w <= SPALTEN && !p; x++) if (!L.some((t) => ueberlappt(t, { x, y, w, h }))) p = { x, y };
      if (!p) { p = { x: 0, y: u }; if (L.some((t) => ueberlappt(t, { ...p!, w, h }))) L.forEach((t) => { if (t.y >= u) t.y += h; }); }
      L.push({ i, ...p, w, h });
    } else {
      const x = i === 'w:zutun' ? 0 : SPALTEN - w;
      let y = unten(L, 'a'); while (L.some((t) => ueberlappt(t, { x, y, w, h }))) y++;
      L.push({ i, x, y, w, h });
    }
  }
  return verdichten(L);
}

/** Die Einrichtung vom Rechner für das Handy (wie bisher, solange dort nichts eingerichtet ist): „Zu tun“ über die ganze Breite oben,
 *  darunter die App-Kacheln an ihrem Platz, die übrigen Widgets unter den Kacheln. */
export function handyReihe(L: Teil[]): Teil[] {
  const t = L.find((it) => it.i === 'w:zutun'), th = t ? t.h : 0, au = th + unten(L, 'a');
  return L.map((it) => (it === t ? { ...it, x: 0, y: 0, w: SPALTEN } : artVon(it.i) === 'a' ? { ...it, y: it.y + th } : { ...it, y: it.y + au }));
}

/** Was auf diesem Gerät zu sehen ist: am Handy ohne „nur PC“; am Rechner gesperrt ohne „nur Handy“ (Lücken zu) – beim Einrichten bleibt es blass da. */
export function sichtbar(L: Teil[], geraet: Geraet, fest: boolean): Teil[] {
  if (geraet === 'handy') return L.filter((it) => it.nur !== 'pc');
  return fest ? verdichten(L.filter((it) => it.nur !== 'handy').map((it) => ({ ...it }))) : L;
}

/** Verschieben auf ein Feld. Trifft es genau ein gleich großes Teil derselben Art, wird eingereiht (die dazwischen rücken einen Platz weiter);
 *  mitten in ein Teil gezogen, kommt es darunter, an dessen oberer Zeile verdrängt es. */
export function verschieben(L0: Teil[], id: string, x: number, y: number): Teil[] {
  const L = L0.map((r) => ({ ...r })), it = L.find((r) => r.i === id);
  if (!it) return L;
  it.x = Math.max(0, Math.min(SPALTEN - it.w, Math.round(x))); it.y = Math.max(0, Math.round(y));
  const u = L.filter((r) => r !== it && ueberlappt(r, it));
  if (u.length === 1 && u[0]!.w === it.w && u[0]!.h === it.h) {
    const gleich = (r: Teil) => r.w === it.w && r.h === it.h && artVon(r.i) === artVon(it.i);
    const alt = L0.filter(gleich).sort((p, q) => p.y - q.y || p.x - q.x), plaetze = alt.map((r) => ({ x: r.x, y: r.y }));
    const reihe = alt.map((r) => r.i).filter((i) => i !== id);
    reihe.splice(alt.findIndex((r) => r.i === u[0]!.i), 0, id);
    reihe.forEach((i, k) => { const r = L.find((q) => q.i === i)!; r.x = plaetze[k]!.x; r.y = plaetze[k]!.y; });
  } else {
    // Mitten in ein Teil gezogen (unterhalb seiner oberen Zeile): es kommt darunter – das Teil bleibt stehen. Nur an der oberen Zeile wird
    // verdrängt. Sonst rutschte ein großes Teil („Zu tun“) unter das gezogene, alles darunter sprang hoch und das Ziel lief weg (05.12.2026).
    for (let r = L.find((q) => q !== it && ueberlappt(q, it) && q.y < it.y); r; r = L.find((q) => q !== it && ueberlappt(q, it) && q.y < it.y)) it.y = r.y + r.h;
  }
  return verdichten(L, it);
}
/** Am Handy: auf ein anderes Teil gezogen = an dessen Stelle einreihen (Reihenfolge nach Zeile, dann Spalte). */
export function einreihen(L0: Teil[], id: string, vor: string): Teil[] {
  const sort = L0.map((r) => ({ ...r })).sort((p, q) => p.y - q.y || p.x - q.x), it = sort.find((r) => r.i === id);
  if (!it || id === vor) return sort;
  const rest = sort.filter((r) => r !== it), k = rest.findIndex((r) => r.i === vor);
  rest.splice(k < 0 ? rest.length : sort.indexOf(it) < sort.findIndex((r) => r.i === vor) ? k + 1 : k, 0, it);
  let y = 0; for (const r of rest) { r.x = 0; r.y = y; y += r.h; }   // am Handy zählt nur die Reihenfolge
  return rest;
}
/** Größe in Feldern, in den Grenzen der Art und des Rasters. */
export function groesse(L0: Teil[], id: string, w: number, h: number): Teil[] {
  const L = L0.map((r) => ({ ...r })), it = L.find((r) => r.i === id);
  if (!it) return L;
  const g = GRENZEN[artVon(id)];
  it.w = Math.max(g.w[0], Math.min(g.w[1], SPALTEN - it.x, Math.round(w))); it.h = Math.max(g.h[0], Math.min(g.h[1], Math.round(h)));
  delete it.gr;
  return verdichten(L, it);
}
export const stufeVon = (it: Teil, geraet: Geraet): Stufe => it.gr ?? (geraet === 'handy' ? (artVon(it.i) === 'a' ? 's' : 'b')
  : it.w >= 12 ? 'b' : it.w >= 6 && it.h >= (artVon(it.i) === 'a' ? 2 : 8) ? 'g' : it.w >= 6 && artVon(it.i) === 'a' ? 'b' : 'k');
/** Nächste Größenstufe (⤢): am Rechner ändern sich dabei auch die Felder. */
export function naechsteStufe(L0: Teil[], id: string, geraet: Geraet): Teil[] {
  const L = L0.map((r) => ({ ...r })), it = L.find((r) => r.i === id);
  if (!it) return L;
  it.gr = STUFE_NACH[stufeVon(it, geraet)];
  if (it.gr === 's' && artVon(id) === 'w') it.gr = 'k';   // ein Widget hat kein Symbol
  if (geraet === 'pc') { const [w, h] = STUFE_MASS[artVon(id)][it.gr]; it.w = Math.min(w, SPALTEN); it.h = h; if (it.x + it.w > SPALTEN) it.x = SPALTEN - it.w; }
  return verdichten(L, it);
}
/** Wo ein Teil erscheint: an beiden Geräten, nur am Rechner oder nur am Handy. */
export function nurAuf(L0: Teil[], id: string, pc: boolean, handy: boolean): Teil[] {
  return L0.map((r) => { if (r.i !== id) return { ...r }; const { nur: _n, ...rest } = r; return pc && handy ? rest : { ...rest, nur: pc ? 'pc' as const : 'handy' as const }; });
}

/** Projekt eines Widgets fest wählen (pid) oder wieder der Projektwahl oben folgen lassen (null). */
export function projektFest(L0: Teil[], id: string, pid: string | null): Teil[] {
  return L0.map((r) => { if (r.i !== id) return { ...r }; const { p: _p, ...rest } = r; return pid ? { ...rest, p: pid } : rest; });
}

/** Zum Speichern: die Teile, was ausgeblendet ist, gesperrt oder nicht. */
export const zumSpeichern = (L: Teil[], weg: string[], fest: boolean, ordner: Ordner[] = []): Raster => ({ items: L.map(({ i, x, y, w, h, nur, gr, p }) => ({ i, x, y, w, h, ...(nur ? { nur } : {}), ...(gr ? { gr } : {}), ...(p ? { p } : {}) })), weg: [...new Set(weg)], fest,
  ...(ordner.length ? { ordner: ordner.filter((o) => o.apps.length).map(({ id, titel, apps }) => ({ id, titel, apps: [...new Set(apps)] })) } : {}) });
export function rasterLesen(text: unknown): Raster | null {
  try {
    const r = JSON.parse(String(text ?? '')) as Raster;
    if (!r || !Array.isArray(r.items)) return null;
    return { items: r.items.filter((t) => t && typeof t.i === 'string' && [t.x, t.y, t.w, t.h].every((n) => Number.isFinite(n))), weg: Array.isArray(r.weg) ? r.weg.map(String) : [], fest: r.fest !== false,
      ordner: Array.isArray(r.ordner) ? r.ordner.filter((o) => o && typeof o.id === 'string' && Array.isArray(o.apps)).map((o) => ({ id: o.id, titel: String(o.titel ?? 'Ordner'), apps: o.apps.map(String) })) : [] };
  } catch { return null; }
}

// ---------- Ordner ----------
/** Vorschlag beim Einrichten (Wunsch 05.12.2026): was zusammengehört in Ordner – Adressen, Post & Vorgänge und Zeiten bleiben
 *  einzeln, weil man sie täglich braucht. Nur Apps, die es gibt; ein Ordner mit nur einer App bleibt aus. */
export const ORDNER_VORSCHLAG: { titel: string; apps: string[] }[] = [
  { titel: 'Projekt', apps: ['gebaeudemodell', 'dateien', 'bautagebuch', 'bauzeitenplan', 'bauantrag', 'waermeschutz', 'karte'] },
  { titel: 'Kosten & Vergabe', apps: ['ava', 'ava.nachverfolgen', 'baukosten', 'kataloge', 'honorar'] },
  { titel: 'Büro', apps: ['akquise', 'personal', 'wiki', 'verwaltung', 'verwaltung.papierkorb'] },
];
export function ordnerVorschlag(da: string[]): Ordner[] {
  const hat = new Set(da);
  return ORDNER_VORSCHLAG.map((v, k) => ({ id: `v${k + 1}`, titel: v.titel, apps: v.apps.map((a) => `a:${a}`).filter((a) => hat.has(a)) })).filter((o) => o.apps.length > 1);
}
/** Eine App in einen Ordner (ziel) oder aus jedem heraus (null) – ein leerer Ordner fällt weg. */
export function inOrdner(O: Ordner[], app: string, ziel: string | null): Ordner[] {
  return O.map((o) => ({ ...o, apps: o.id === ziel ? [...o.apps.filter((a) => a !== app), app] : o.apps.filter((a) => a !== app) })).filter((o) => o.apps.length);
}
/** Was auf dem Raster liegt: die Teile ohne die Apps in Ordnern, dazu je Ordner mit einer vorhandenen App seine Kachel. */
export function aufDemRaster(ids: string[], O: Ordner[]): string[] {
  const drin = new Set(O.flatMap((o) => o.apps)), hat = new Set(ids);
  return [...ids.filter((i) => !drin.has(i)), ...O.filter((o) => o.apps.some((a) => hat.has(a))).map((o) => `o:${o.id}`)];
}
