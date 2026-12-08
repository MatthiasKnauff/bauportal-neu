// Bürologo in der Kopfleiste (08.12.2026): das Logo aus Verwaltung → Büro, automatisch eingepasst – der helle Hintergrund wird durchsichtig, der
// leere Rand abgeschnitten, die Höhe folgt der Leiste. Ist das Logo so dunkel wie die Leiste (oder so hell), steht es einfarbig in der Schriftfarbe
// der Leiste – sonst in seinen eigenen Farben. Gerechnet wird einmal je Logo im Browser; das Original bleibt, wie es ist.
import { Show, createResource, type JSX } from 'solid-js';
import { bueroDateiAdresse } from './buerodatei';

interface Kopflogo { bild: string; hell: number; breite: number; hoehe: number }
const hellVon = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Hintergrund durchsichtig (Farbe der Ecken, wenn sie hell und gleichmäßig ist), Rand weg; dazu die mittlere Helligkeit des Übrigen. */
export async function logoEinpassen(adresse: string): Promise<Kopflogo | null> {
  const img = new Image(); img.src = adresse;
  try { await img.decode(); } catch { return null; }
  const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h), p = d.data, an = (i: number) => [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!] as const;
  const ecken = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4].map(an);
  const e0 = ecken[0]!, grund = ecken.every((e) => e[3] > 200 && Math.abs(e[0] - e0[0]) + Math.abs(e[1] - e0[1]) + Math.abs(e[2] - e0[2]) < 24) && hellVon(e0[0], e0[1], e0[2]) > 0.85 ? e0 : null;
  let l = w, r = -1, o = h, u = -1, summe = 0, gewicht = 0;
  for (let i = 0, n = 0; i < p.length; i += 4, n++) {
    if (grund) { const ab = Math.max(Math.abs(p[i]! - grund[0]), Math.abs(p[i + 1]! - grund[1]), Math.abs(p[i + 2]! - grund[2])); p[i + 3] = Math.round(p[i + 3]! * Math.min(1, ab / 48)); }   // weicher Übergang an den Kanten
    const a = p[i + 3]!; if (a < 16) continue;
    const px = n % w, py = (n - px) / w; if (px < l) l = px; if (px > r) r = px; if (py < o) o = py; if (py > u) u = py;
    summe += hellVon(p[i]!, p[i + 1]!, p[i + 2]!) * a; gewicht += a;
  }
  if (r < l || u < o) return null;
  x.putImageData(d, 0, 0);
  const aus = document.createElement('canvas'); aus.width = r - l + 1; aus.height = u - o + 1;
  aus.getContext('2d')!.drawImage(c, l, o, aus.width, aus.height, 0, 0, aus.width, aus.height);
  return { bild: aus.toDataURL('image/png'), hell: gewicht ? summe / gewicht : 0, breite: aus.width, hoehe: aus.height };
}

/** Die Leiste hat helle Schrift, ist also dunkel (gelesen an der Leiste selbst – die Farben kommen aus der Darstellung). */
const leisteDunkel = (): boolean => { const k = document.querySelector('.kopf'), m = k ? getComputedStyle(k).color.match(/\d+/g) : null; return m ? hellVon(Number(m[0]), Number(m[1]), Number(m[2])) > 0.6 : true; };

/** Das Logo in der Kopfleiste; ohne Logo nichts. */
export function KopfLogo(): JSX.Element {
  const [logo] = createResource(() => bueroDateiAdresse('logo'), (a) => (a ? logoEinpassen(a) : null));
  // zu wenig Abstand zur Leiste (dunkles Logo auf dunkler Leiste, helles auf heller): einfarbig in der Schriftfarbe der Leiste
  const einfarbig = () => { const g = logo(); return !!g && (leisteDunkel() ? g.hell < 0.45 : g.hell > 0.7); };
  return <Show when={logo()}>{(g) => <Show when={einfarbig()} fallback={<img class="kopf-logo" src={g().bild} alt="Logo des Büros" />}>
    <span class="kopf-logo einfarbig" role="img" aria-label="Logo des Büros" style={{ '--logo': `url(${g().bild})`, 'aspect-ratio': `${g().breite} / ${g().hoehe}` }} /></Show>}</Show>;
}
