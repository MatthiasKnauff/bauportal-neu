// Bauphysik eines Bauteils (wie bisher im Bauteilnachweis der App Wärmeschutz): U-Wert nach DIN EN ISO 6946 auch mit Gefachen
// (obere und untere Grenze des Wärmedurchgangswiderstands), Temperaturverlauf, Tauwasser nach dem Glaser-Verfahren (DIN 4108-3),
// Mindestwärmeschutz fRsi (DIN 4108-2) und sommerlicher Wärmeschutz nach DIN EN ISO 13786 (Phasenverschiebung, Dekrement).
// Schichten von innen nach außen, Dicken in m. Reine Rechnung – im Browser, auf dem Server (Ausdruck) und in den Tests gleich.

export type Richtung = 'horizontal' | 'aufwaerts' | 'abwaerts';
export interface Stoff {
  name: string; lambda: number | null; rho: number; mu: number; c: number;
  sd?: number | null;             // fester sd-Wert (Folien, Bahnen) statt μ·d
  luft?: boolean;                 // Luftschicht: R nach Dicke und Richtung (Tabelle unten)
  belueftet?: boolean;            // ab hier zählt nichts mehr, außen gilt Rse = Rsi
  holz?: '' | 'vollholz' | 'werkstoff';
  farbe?: string;                 // nur für die Zeichnung (Baustoff-Katalog)
}
export interface Gefach { stoff: Stoff; anteil: number; flucht: boolean }   // anteil = Breite / Abstand
export interface Schicht { stoff: Stoff; d: number; gefach?: Gefach }
export interface Bauteil { typ: string; schichten: Schicht[] }

/** Wärmeübergangswiderstände Rsi/Rse in m²K/W und Richtung des Wärmestroms je Bauteilart (DIN EN ISO 6946, Tabelle 7;
 *  gegen unbeheizt Rse = Rsi, gegen Erdreich Rse = 0). */
export const UEBERGANG: Record<string, { rsi: number; rse: number; richtung: Richtung }> = {
  wand: { rsi: 0.13, rse: 0.04, richtung: 'horizontal' }, erdwand: { rsi: 0.13, rse: 0, richtung: 'horizontal' }, innenwand: { rsi: 0.13, rse: 0.13, richtung: 'horizontal' },
  steildach: { rsi: 0.10, rse: 0.04, richtung: 'aufwaerts' }, flachdach: { rsi: 0.10, rse: 0.04, richtung: 'aufwaerts' }, ogd: { rsi: 0.10, rse: 0.10, richtung: 'aufwaerts' },
  kellerdecke: { rsi: 0.17, rse: 0.17, richtung: 'abwaerts' }, bodenplatte: { rsi: 0.17, rse: 0, richtung: 'abwaerts' }, decke_aussen: { rsi: 0.17, rse: 0.04, richtung: 'abwaerts' },
};
const uebergang = (typ: string) => UEBERGANG[typ] ?? UEBERGANG.wand!;

/** Ruhende Luftschichten (DIN EN ISO 6946, Tabelle 8): Dicke in mm → R in m²K/W, dazwischen geradlinig. */
const LUFT: Record<Richtung, [number, number][]> = {
  horizontal: [[0, 0], [5, 0.11], [7, 0.13], [10, 0.15], [15, 0.17], [25, 0.18], [300, 0.18]],
  aufwaerts: [[0, 0], [5, 0.11], [7, 0.13], [10, 0.15], [15, 0.16], [25, 0.16], [300, 0.16]],
  abwaerts: [[0, 0], [5, 0.11], [7, 0.13], [10, 0.15], [15, 0.17], [25, 0.19], [50, 0.21], [100, 0.22], [300, 0.23]],
};
function zwischen(t: [number, number][], x: number): number {
  if (x <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) if (x <= t[i]![0]) { const [a, ya] = t[i - 1]!, [b, yb] = t[i]!; return ya + ((yb - ya) * (x - a)) / (b - a); }
  return t.at(-1)![1];
}

/** Klima nach DIN 4108-3 (Tauperiode mit Rsi 0,25; Verdunstungsperiode) und für den Mindestwärmeschutz (DIN 4108-2: Rsi 0,25).
 *  Verdunstung (29.12.2026, Fassung 2018): Die Norm gibt die Drücke vor – Luft innen und außen 1.200 Pa, in der Tauwasserebene 1.700 Pa, unter der Sonne am Dach
 *  2.000 Pa. Vorher standen hier 20 °C und 60 % (1.402 und 2.337 Pa), damit trocknete eine Wand fast doppelt so schnell. */
export interface Klima { tau: { ti: number; phii: number; te: number; phie: number; tage: number; rsi: number }; verd: { luft: number; ebene: number; dach: number; tage: number }; schimmel: { ti: number; te: number; rsi: number } }
export const KLIMA: Klima = { tau: { ti: 20, phii: 0.5, te: -5, phie: 0.8, tage: 90, rsi: 0.25 }, verd: { luft: 1200, ebene: 1700, dach: 2000, tage: 90 }, schimmel: { ti: 20, te: -5, rsi: 0.25 } };
const DELTA0 = 2.0e-10;   // Wasserdampf-Diffusionsleitkoeffizient der Luft in kg/(m·s·Pa)

/** Sättigungsdampfdruck in Pa (DIN 4108-3, über und unter 0 °C). */
export const psat = (t: number) => (t >= 0 ? 610.5 * Math.exp((17.269 * t) / (237.3 + t)) : 610.5 * Math.exp((21.875 * t) / (265.5 + t)));

/** Wärmedurchlasswiderstand einer Lage. */
export function rLage(s: Stoff, d: number, r: Richtung): number {
  if (s.luft) return zwischen(LUFT[r], d * 1000);
  return s.lambda && s.lambda > 0 ? d / s.lambda : 0;
}

/** Was rechnet: alles innen bis zur ersten belüfteten Schicht; dahinter gilt außen Rse = Rsi. */
function wirksam(b: Bauteil) {
  const u = uebergang(b.typ), i = b.schichten.findIndex((s) => s.stoff.belueftet);
  const aktiv = i < 0 ? b.schichten : b.schichten.slice(0, i);
  return { aktiv, rsi: u.rsi, rse: i < 0 ? u.rse : u.rsi, richtung: u.richtung, belueftetAb: i };
}

/** Gefache in Gruppen: jedes Gefach eröffnet eine (kreuzweise unabhängig), eins „in Flucht“ gehört zur Gruppe davor. */
function gefachGruppen(aktiv: Schicht[]): { lagen: number[]; anteil: number }[] {
  const g: { lagen: number[]; anteil: number }[] = [];
  aktiv.forEach((s, i) => {
    if (!s.gefach || !(s.gefach.anteil > 0)) return;
    if (s.gefach.flucht && g.length) g.at(-1)!.lagen.push(i); else g.push({ lagen: [i], anteil: Math.min(1, s.gefach.anteil) });
  });
  return g;
}

export interface UErgebnis {
  u: number; rT: number; rOben: number; rUnten: number; fehler: number; verhaeltnis: number; zulaessig: boolean;
  rsi: number; rse: number; rSchicht: number[]; inhomogen: boolean; teilflaechen: { anteil: number; r: number; gefach: boolean[] }[]; belueftetAb: number;
}
/** U-Wert nach DIN EN ISO 6946 (Abschnitt 6.7): mit Gefachen Mittel aus oberer Grenze (Teilflächen parallel) und unterer Grenze
 *  (je Lage flächengewichtet); über 1,5 zwischen oben und unten ist das vereinfachte Verfahren nicht zulässig. */
export function uWert(b: Bauteil): UErgebnis {
  const w = wirksam(b), g = gefachGruppen(w.aktiv);
  const gruppeVon = (i: number) => g.find((x) => x.lagen.includes(i));
  const rSchicht = w.aktiv.map((s, i) => {
    const ra = rLage(s.stoff, s.d, w.richtung), gr = gruppeVon(i);
    if (!gr || !s.gefach) return ra;
    const rb = rLage(s.gefach.stoff, s.d, w.richtung);
    return 1 / ((1 - gr.anteil) / Math.max(ra, 1e-9) + gr.anteil / Math.max(rb, 1e-9));
  });
  const rUnten = w.rsi + w.rse + rSchicht.reduce((a, x) => a + x, 0);
  let rOben = rUnten, teil = [{ anteil: 1, r: rUnten, gefach: [] as boolean[] }];
  if (g.length) {
    const n = Math.min(g.length, 8);
    teil = [];
    for (let m = 0; m < 1 << n; m++) {
      const an = g.slice(0, n).map((_, k) => ((m >> k) & 1) === 1);
      const anteil = g.slice(0, n).reduce((f, x, k) => f * (an[k] ? x.anteil : 1 - x.anteil), 1);
      if (!(anteil > 0)) continue;
      const holz = new Set(g.slice(0, n).flatMap((x, k) => (an[k] ? x.lagen : [])));
      const r = w.rsi + w.rse + w.aktiv.reduce((a, s, i) => a + rLage(holz.has(i) && s.gefach ? s.gefach.stoff : s.stoff, s.d, w.richtung), 0);
      teil.push({ anteil, r, gefach: an });
    }
    rOben = 1 / teil.reduce((a, t) => a + t.anteil / t.r, 0);
  }
  const rT = (rOben + rUnten) / 2;
  return { u: 1 / rT, rT, rOben, rUnten, fehler: g.length ? (rOben - rUnten) / (2 * rT) : 0, verhaeltnis: g.length ? rOben / rUnten : 1, zulaessig: !g.length || rOben / rUnten <= 1.5,
    rsi: w.rsi, rse: w.rse, rSchicht, inhomogen: g.length > 0, teilflaechen: teil, belueftetAb: w.belueftetAb };
}

/** Kennwerte einer Lage für Temperatur, Diffusion und Speicher (Gefach flächengewichtet; diffundiert wird durchs Gefachfeld). */
function kennwerte(s: Schicht, r: number) {
  const f = s.gefach?.anteil ?? 0, g = s.gefach?.stoff;
  return { r, sd: s.stoff.sd != null ? s.stoff.sd : (s.stoff.mu || 1) * s.d, rho: (1 - f) * (s.stoff.rho || 0) + f * (g?.rho || 0),
    c: (1 - f) * (s.stoff.c || 1000) + f * (g?.c || 1000), lambda: r > 0 ? s.d / r : 0 };
}

/** Temperaturen an den Schichtgrenzen (x in m ab innen). */
export function temperaturen(b: Bauteil, ti: number, te: number, rsi?: number): { tsi: number; tse: number; punkte: { x: number; t: number }[] } {
  const u = uWert(b), w = wirksam(b), ri = rsi ?? u.rsi, rT = u.rT - u.rsi + ri, q = (ti - te) / rT;
  const punkte = [{ x: 0, t: ti - q * ri }];
  let r = ri, x = 0;
  w.aktiv.forEach((s, i) => { r += u.rSchicht[i]!; x += s.d; punkte.push({ x, t: ti - q * r }); });
  return { tsi: punkte[0]!.t, tse: punkte.at(-1)!.t, punkte };
}

export interface Glaser {
  gilt: boolean;                  // an Erdreich gilt das Verfahren nicht (dort sind es nie −5 °C)
  oberflaeche: boolean;           // innen schon an der Oberfläche unter dem Taupunkt – eine Menge im Bauteil sagt dann nichts
  tauwasser: boolean; mc: number; mev: number; trocknet: boolean; pi: number; pe: number; sdGes: number;
  knoten: { sd: number; x: number; r: number; t: number; ps: number; schicht: number }[]; linie: { sd: number; p: number }[];
  ebenen: { sd: number; x: number; schicht: number; t: number }[]; holz: { schicht: number; name: string; zunahme: number; grenze: number }[];
}
/** Glaser-Verfahren (DIN 4108-3): Lagen fein geteilt, Dampfdruck als untere Hülle zwischen innen und außen unter dem
 *  Sättigungsdampfdruck; wo sie ihn berührt, fällt Tauwasser aus (kg/m² in der Tauperiode), dazu die Verdunstung im Sommer. */
export function glaser(b: Bauteil, k: Klima = KLIMA): Glaser {
  const u = uWert(b), w = wirksam(b), K = k.tau;
  const knoten: Glaser['knoten'] = [];
  let sd = 0, r = K.rsi, x = 0;
  const kn = w.aktiv.map((s, i) => kennwerte(s, u.rSchicht[i]!));
  const q = (K.ti - K.te) / (u.rT - u.rsi + K.rsi);
  knoten.push({ sd: 0, x: 0, r, t: K.ti - q * r, ps: 0, schicht: -1 });
  w.aktiv.forEach((s, i) => {
    const n = Math.max(1, Math.min(40, Math.ceil(kn[i]!.r / 0.05)));
    for (let j = 1; j <= n; j++) { const rj = r + (kn[i]!.r * j) / n; knoten.push({ sd: sd + (kn[i]!.sd * j) / n, x: x + (s.d * j) / n, r: rj, t: K.ti - q * rj, ps: 0, schicht: i }); }
    sd += kn[i]!.sd; r += kn[i]!.r; x += s.d;
  });
  for (const p of knoten) p.ps = psat(p.t);
  const pi = K.phii * psat(K.ti), pe = K.phie * psat(K.te), sdGes = sd;
  // untere konvexe Hülle von (0, pi) über die Sättigungsdrücke bis (sdGes, pe)
  const punkte = [{ sd: 0, p: pi, i: -1 }, ...knoten.map((p, i) => ({ sd: p.sd, p: p.ps, i })), { sd: sdGes, p: pe, i: -2 }];
  const huelle: typeof punkte = [];
  for (const p of punkte) {
    while (huelle.length >= 2) {
      const a = huelle.at(-2)!, c = huelle.at(-1)!;
      if ((c.sd - a.sd) * (p.p - a.p) - (c.p - a.p) * (p.sd - a.sd) <= 0) huelle.pop(); else break;
    }
    huelle.push(p);
  }
  const ebenen = huelle.filter((h) => h.i >= 0);
  const oberflaeche = pi > knoten[0]!.ps, gilt = u.belueftetAb >= 0 || uebergang(b.typ).rse > 0;
  const aus: Glaser = { gilt, oberflaeche: gilt && oberflaeche, tauwasser: false, mc: 0, mev: 0, trocknet: true, pi, pe, sdGes, knoten, linie: huelle.map((h) => ({ sd: h.sd, p: h.p })), ebenen: [], holz: [] };
  if (!gilt || !ebenen.length || sdGes <= 0) return aus;
  if (oberflaeche) return { ...aus, tauwasser: true, trocknet: false };
  const erst = ebenen[0]!, letzt = ebenen.at(-1)!, s1 = Math.max(erst.sd, 1e-6), s2 = Math.max(sdGes - letzt.sd, 1e-6);
  const gc = (DELTA0 * (pi - erst.p)) / s1 - (DELTA0 * (letzt.p - pe)) / s2;
  aus.tauwasser = true;
  aus.mc = Math.max(0, gc * K.tage * 86400);
  aus.ebenen = ebenen.map((e) => ({ sd: e.sd, x: knoten[e.i]!.x, schicht: knoten[e.i]!.schicht, t: knoten[e.i]!.t }));
  // Verdunstung: von der Tauwasserebene nach innen und außen
  const V = k.verd, gev = DELTA0 * ((b.typ === 'steildach' || b.typ === 'flachdach' ? V.dach : V.ebene) - V.luft) * (1 / s1 + 1 / s2);
  aus.mev = Math.max(0, gev) * V.tage * 86400;
  aus.trocknet = aus.mev >= aus.mc;
  // Holzfeuchte: Zunahme in Holz an der Tauwasserebene (zulässig 5 %, Holzwerkstoffe 3 %)
  for (const si of new Set(aus.ebenen.map((e) => e.schicht))) for (const j of [si, si + 1]) {
    const s = w.aktiv[j];
    if (s?.stoff.holz) aus.holz.push({ schicht: j, name: s.stoff.name, zunahme: aus.mc / ((s.stoff.rho || 500) * s.d), grenze: s.stoff.holz === 'werkstoff' ? 0.03 : 0.05 });
  }
  return aus;
}

// ---------- DIN EN ISO 13786: Übertragungsmatrizen mit komplexen Zahlen (Periode 24 h) ----------
type K = [number, number];
type M = [[K, K], [K, K]];
const kMal = (a: K, b: K): K => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const kPlus = (a: K, b: K): K => [a[0] + b[0], a[1] + b[1]];
const mMal = (A: M, B: M): M => [
  [kPlus(kMal(A[0][0], B[0][0]), kMal(A[0][1], B[1][0])), kPlus(kMal(A[0][0], B[0][1]), kMal(A[0][1], B[1][1]))],
  [kPlus(kMal(A[1][0], B[0][0]), kMal(A[1][1], B[1][0])), kPlus(kMal(A[1][0], B[0][1]), kMal(A[1][1], B[1][1]))]];
const widerstand = (r: number): M => [[[1, 0], [-r, 0]], [[0, 0], [1, 0]]];
function lage(d: number, lambda: number, rho: number, c: number): M {
  if (!(lambda > 0 && rho > 0 && c > 0)) return widerstand(lambda > 0 ? d / lambda : 0);
  const delta = Math.sqrt((lambda * 86400) / (Math.PI * rho * c)), xi = d / delta;
  const ch = Math.cosh(xi), sh = Math.sinh(xi), co = Math.cos(xi), si = Math.sin(xi);
  const a = -delta / (2 * lambda), b = -lambda / delta;
  return [[[ch * co, sh * si], [a * (sh * co + ch * si), a * (ch * si - sh * co)]], [[b * (sh * co - ch * si), b * (sh * co + ch * si)], [ch * co, sh * si]]];
}
/** Sommerlicher Wärmeschutz: Phasenverschiebung in h, Dekrementfaktor (Y12 / U) und Amplitudendämpfung. */
export function instationaer(b: Bauteil): { phasenverschiebung: number; dekrement: number; daempfung: number } {
  const u = uWert(b), w = wirksam(b);
  let Z = widerstand(u.rse);
  for (let i = w.aktiv.length - 1; i >= 0; i--) {
    const s = w.aktiv[i]!, kw = kennwerte(s, u.rSchicht[i]!);
    Z = mMal(s.stoff.luft || !(kw.lambda > 0) ? widerstand(kw.r) : lage(s.d, kw.lambda, kw.rho, kw.c), Z);
  }
  Z = mMal(widerstand(u.rsi), Z);
  const z12 = Z[0][1], y12 = 1 / Math.hypot(z12[0], z12[1]);
  const t = (Math.atan2(-z12[1], -z12[0]) / (2 * Math.PI)) * 24;
  return { phasenverschiebung: ((t % 24) + 24) % 24, dekrement: y12 / u.u, daempfung: u.u / y12 };
}

export interface Ergebnis {
  u: UErgebnis; winter: ReturnType<typeof temperaturen>; schimmel: ReturnType<typeof temperaturen>; frsi: number; glaser: Glaser;
  sommer: ReturnType<typeof instationaer>; dicke: number; masse: number;
}
/** Alles für ein Bauteil auf einmal. */
export function berechne(b: Bauteil, k: Klima = KLIMA): Ergebnis {
  const u = uWert(b), sch = temperaturen(b, k.schimmel.ti, k.schimmel.te, k.schimmel.rsi);
  return { u, sommer: instationaer(b), winter: temperaturen(b, k.tau.ti, k.tau.te), schimmel: sch, frsi: (sch.tsi - k.schimmel.te) / (k.schimmel.ti - k.schimmel.te), glaser: glaser(b, k),
    dicke: b.schichten.reduce((a, s) => a + s.d, 0),
    masse: b.schichten.reduce((a, s) => { const f = s.gefach?.anteil ?? 0; return a + ((1 - f) * (s.stoff.rho || 0) + f * (s.gefach?.stoff.rho || 0)) * s.d; }, 0) };
}
