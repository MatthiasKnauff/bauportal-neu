// Seiten in der Druckvorschau wie im PDF: Am Bildschirm läuft der Ausdruck ohne Seiten durch, im PDF bricht Chrome nach den
// Druckregeln um (break-inside: avoid, break-before/after: page). Hier wird das im fertigen Blatt nachgestellt: Was nicht mehr
// auf die Seite passt, rückt mit einem Abstand auf die nächste – unten bleibt der Rand frei (bei Briefbogen sein Fuß), oben der
// Rand der nächsten Seite (bei Briefbogen sein Kopf). Teilbar ist, was das PDF auch teilt (Blöcke, Tabellen, Raster ohne
// „avoid“); der Rest rückt als Ganzes weiter. Die Seitengrenzen zeichnet das Blatt selbst (Hintergrund, druck.tsx).

const PX = 96 / 25.4;
const KLASSE = 'seitenwechsel';
const TEILBAR = new Set(['block', 'flow-root', 'table', 'table-row-group', 'grid', 'list-item']);

export interface Seitenmasse {
  hoeheMm: number;                                       // Papierhöhe
  breiteMm: number;                                      // Papierbreite (zum Umrechnen, wenn die Vorschau gezoomt ist)
  rand: (seite: number) => { oben: number; unten: number };   // Ränder je Seite in mm (Seite 0: erste)
}

/** Setzt die Seitenwechsel ins Blatt (vorherige werden entfernt) und gibt die Zahl der Seiten zurück. */
export function seitenSetzen(bogen: HTMLElement, inhalt: HTMLElement, o: Seitenmasse): number {
  for (const s of Array.from(bogen.querySelectorAll(`.${KLASSE}`))) s.remove();
  const H = o.hoeheMm * PX;
  const r0 = bogen.getBoundingClientRect(), mass = r0.width / (o.breiteMm * PX) || 1;
  const oben0 = () => bogen.getBoundingClientRect().top;
  const pos = (el: Element) => { const r = el.getBoundingClientRect(), t = oben0(); return { t: (r.top - t) / mass, b: (r.bottom - t) / mass }; };
  const kopf = (n: number) => n * H + o.rand(n).oben * PX;
  const fuss = (n: number) => (n + 1) * H - o.rand(n).unten * PX;
  let n = 0, bruchDanach = false;

  const abstand = (vor: Element, bis: number) => {
    const eltern = vor.parentElement!, art = getComputedStyle(eltern).display;
    let s: HTMLElement, hoehe: HTMLElement;
    if (art === 'table-row-group' || art === 'table') {
      s = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 99; s.append(td); hoehe = td;
      td.style.cssText = 'padding:0;border:0;';
    } else { s = document.createElement('div'); hoehe = s; if (art === 'grid') s.style.gridColumn = '1 / -1'; }
    s.className = KLASSE; s.setAttribute('aria-hidden', 'true');
    hoehe.style.height = `${Math.max(0, bis - pos(vor).t)}px`;
    eltern.insertBefore(s, vor);
    // Abstände im Raster oder Ränder: so nachziehen, dass der Inhalt genau oben auf der neuen Seite steht
    const rest = bis - pos(vor).t; if (Math.abs(rest) > 0.5) hoehe.style.height = `${Math.max(0, parseFloat(hoehe.style.height) + rest)}px`;
  };

  const gehen = (behaelter: Element) => {
    for (const el of Array.from(behaelter.children)) {
      if (el.classList.contains(KLASSE)) continue;
      const st = getComputedStyle(el);
      // Spaltenangaben (colgroup/col) sind so hoch wie die ganze Tabelle, aber kein Inhalt – sonst rückte die Tabelle als Ganzes weiter
      // und die Vorschau lief ohne Seitenwechsel durch (Fehler 10.12.2026, Preisspiegel mit Spaltenbreiten)
      if (st.display === 'none' || st.display === 'table-column-group' || st.display === 'table-column' || st.position === 'absolute' || st.position === 'fixed') continue;
      let { t, b } = pos(el);
      while (t >= (n + 1) * H) n++;
      const zwingen = bruchDanach || st.breakBefore === 'page';
      bruchDanach = st.breakAfter === 'page';
      if (zwingen && t > kopf(n) + 1) { abstand(el, kopf(n + 1)); n++; ({ t, b } = pos(el)); }
      if (b <= fuss(n) + 0.5) continue;
      if (TEILBAR.has(st.display) && st.breakInside !== 'avoid' && el.children.length) { gehen(el); continue; }
      const platz = fuss(n + 1) - kopf(n + 1);
      if (t > kopf(n) + 1 && (b - t <= platz || t > fuss(n))) { abstand(el, kopf(n + 1)); n++; ({ t, b } = pos(el)); }
      while (b > (n + 1) * H) n++;   // höher als eine Seite: läuft weiter wie im PDF
    }
  };
  gehen(inhalt);
  const ende = Math.max(0, ...Array.from(inhalt.children).map((c) => pos(c).b));   // das Blatt selbst ist mindestens eine Seite hoch
  return Math.max(1, Math.ceil((ende + o.rand(n).unten * PX) / H - 0.001));
}
