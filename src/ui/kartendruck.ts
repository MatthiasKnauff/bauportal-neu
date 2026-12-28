// Grundstückskarte in der Druckseite (Wunsch 04.12.2026): Bilder, Angaben und Legenden im Browser für den Block „karte“ (kern/kartendruck.ts),
// dazu Verschieben (ziehen) und Zoomen (Rad) in der Vorschau – der Ausschnitt gilt nur für diesen Ausdruck.
import { createResource, type Accessor } from 'solid-js';
import { ausDienst, ebene } from '../kern/grundstueckskarte';
import { MASSSTAEBE, angabenZeilen, bildpunkte, druckAusschnitt, kartenQuellen as quellenText, type GrundstueckAngaben, type KartenAuftrag, type KartenDruck } from '../kern/kartendruck';
import { ruf } from './unterbau/api';
import { rund2 } from '../kern/werttext';

interface Geholt { angaben: [string, string][]; legenden: Record<string, number>; fehlt: string[] }   // fehlt: was nicht abgefragt werden konnte – steht wie im PDF auf dem Blatt   // Legenden: Anzahl der Bilder je Ebene (id|n)

/** Angaben zum Grundstück und die Zahl der Legendenbilder – einmal je Ort und Ebenen geholt */
export function kartenQuellen(karte: Accessor<KartenAuftrag | undefined>): Accessor<Geholt | undefined> {
  const [r] = createResource(() => { const k = karte(); return k ? JSON.stringify({ wo: k.wo, e: k.ebenen.map((x) => `${x.id}|${x.n ?? 0}`) }) : false; }, async (q) => {
    const { wo, e } = JSON.parse(q) as { wo?: KartenAuftrag['wo']; e: string[] };
    const fehlt: string[] = [];
    const w = wo ? await ruf<GrundstueckAngaben>('/api/grundstueck/werte', wo).catch((f) => { fehlt.push(`Angaben zum Grundstück (${(f as Error).message})`); return null; }) : null;
    const legenden: Record<string, number> = {};
    await Promise.all(e.map(async (k) => { const [id, n] = k.split('|') as [string, string];
      const eb = ebene(id); if (!eb || !ausDienst(eb) || eb.zeichen || ['blass', 'karte', 'luftbild'].includes(id)) return;
      legenden[k] = (await ruf<{ anzahl: number }>(`/api/grundstueck/legenden?${new URLSearchParams({ ebene: id, n })}`).catch(() => ({ anzahl: 0 }))).anzahl; }));
    return { angaben: angabenZeilen(w), legenden, fehlt };
  });
  return () => r();
}

/** Daten des Blocks im Browser: Bilder über den Kartendienst des Bauportals für den Ausschnitt auf dem Blatt */
export function kartenImBrowser(k: KartenAuftrag, mm: { breite: number; hoehe: number }, g: Geholt | undefined): KartenDruck {
  const a = druckAusschnitt(k, mm), { b, h } = bildpunkte(mm, 110), bbox = a.join(',');
  const E = k.ebenen.map((x) => ({ x, eb: ebene(x.id) })).filter((y) => !!y.eb && ausDienst(y.eb));
  return {
    auftrag: k,
    bilder: E.map(({ x }) => ({ src: `/api/grundstueck/bild?${new URLSearchParams({ ebene: x.id, bbox, b: String(b), h: String(h), n: String(x.n ?? 0) })}`, deckkraft: x.d })),
    angaben: g?.angaben ?? [],
    legenden: E.filter(({ eb }) => !['blass', 'karte', 'luftbild'].includes(eb!.id)).map(({ x, eb }) => ({ titel: eb!.titel, zeichen: eb!.zeichen,
      bilder: eb!.zeichen ? [] : Array.from({ length: g?.legenden[`${x.id}|${x.n ?? 0}`] ?? 0 }, (_, i) => `/api/grundstueck/legende?${new URLSearchParams({ ebene: x.id, n: String(x.n ?? 0), i: String(i) })}`) })),
    quellen: quellenText(E.map(({ eb }) => eb!)) + (g?.fehlt.length ? ` · Nicht geladen: ${g.fehlt.join(', ')}` : ''),
  };
}

/** Nächster Maßstab in der Reihe (richtung +1 = gröber, −1 = feiner) */
export const massstabSchritt = (m: number, richtung: 1 | -1): number => {
  const i = MASSSTAEBE.findIndex((x) => x >= m);
  return MASSSTAEBE[Math.min(MASSSTAEBE.length - 1, Math.max(0, (i < 0 ? MASSSTAEBE.length - 1 : i) + richtung))]!;
};

/** In der Vorschau: Karte ziehen verschiebt, Rad zoomt. Während des Ziehens wandern nur die Bilder (kein Neuzeichnen), erst beim Loslassen
 *  bekommt der Auftrag die neue Mitte. jePx: mm des Blatts je Bildschirmpunkt. */
export function kartenBedienung(wurzel: ShadowRoot, k: Accessor<KartenAuftrag | undefined>, setzen: (k: KartenAuftrag) => void, jePx: () => number): void {
  const bild = wurzel.querySelector<HTMLElement>('.kbild');
  if (!bild || !k()) return;
  bild.style.cursor = 'grab';
  bild.title = 'Ziehen verschiebt den Ausschnitt, das Mausrad ändert den Maßstab';
  bild.onpointerdown = (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    bild.setPointerCapture(ev.pointerId); bild.style.cursor = 'grabbing';
    const x0 = ev.clientX, y0 = ev.clientY, imgs = [...bild.querySelectorAll<HTMLElement>('img, .km')];
    bild.onpointermove = (m) => { for (const i of imgs) i.style.translate = `${m.clientX - x0}px ${m.clientY - y0}px`; };
    bild.onpointerup = (u) => {
      bild.onpointermove = null; bild.onpointerup = null; bild.style.cursor = 'grab';
      const a = k()!, f = (jePx() / 1000) * a.massstab, dx = (u.clientX - x0) * f, dy = (u.clientY - y0) * f;
      if (Math.abs(u.clientX - x0) + Math.abs(u.clientY - y0) < 3) { for (const i of imgs) i.style.translate = ''; return; }
      setzen({ ...a, mitte: { e: rund2(a.mitte.e - dx), n: rund2(a.mitte.n + dy) } });
    };
  };
  bild.onwheel = (ev) => {
    ev.preventDefault();
    const a = k()!, m = massstabSchritt(a.massstab, ev.deltaY > 0 ? 1 : -1);
    if (m !== a.massstab) setzen({ ...a, massstab: m });
  };
}
