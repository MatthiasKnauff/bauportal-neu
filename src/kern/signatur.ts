// E-Mail-Signatur je Benutzer:in (wie im bisherigen Bauportal, Wunsch 07.12.2026): eigene Signatur als Text mit Platzhaltern – leer gilt die
// Signatur ab Werk – und wahlweise dieselbe als HTML, eingefügt aus Outlook oder Word (auf sichere Bestandteile bereinigt). Im Text einer Mail
// steht dafür {signatur}; die HTML-Fassung setzt der Versand ein, wenn die Person eine hat (server/versand.ts).
import type { Werte } from './modell';

export const SIGNATUR_STANDARD = '{name}\n{funktion}\n{buero}\n{buero_strasse}, {buero_ort}\nTel. {telefon} · {email}\n{buero_web}';
export const SIGNATUR_PLATZHALTER: Record<string, string> = {
  name: 'Vor- und Nachname', vorname: 'Vorname', nachname: 'Nachname', funktion: 'Funktion (z. B. Bauleitung)', telefon: 'Telefon (eigenes, sonst Büro)',
  email: 'E-Mail-Adresse', buero: 'Büroname', buero_strasse: 'Straße des Büros', buero_ort: 'PLZ und Ort des Büros', buero_telefon: 'Telefon des Büros',
  buero_email: 'E-Mail des Büros', buero_web: 'Internetseite des Büros',
};

const s = (v: unknown) => String(v ?? '').trim();
/** Die Werte der Platzhalter für eine Benutzer:in. */
export function signaturWerte(b: Werte | undefined, buero: Werte | undefined): Record<string, string> {
  const name = s(b?.name), teile = name.split(/\s+/);
  return { name, vorname: teile.length > 1 ? teile.slice(0, -1).join(' ') : name, nachname: teile.length > 1 ? teile.at(-1)! : '', funktion: s(b?.funktion),
    telefon: s(b?.telefon) || s(buero?.telefon), email: s(b?.email), buero: s(buero?.name), buero_strasse: s(buero?.strasse),
    buero_ort: [s(buero?.plz), s(buero?.ort)].filter(Boolean).join(' '), buero_telefon: s(buero?.telefon), buero_email: s(buero?.email), buero_web: s(buero?.web) };
}

/** Die Signatur als Text: eigene oder ab Werk. Eine Zeile, deren Platzhalter alle leer sind, fällt weg (kein „Tel.  · “). */
export function signaturText(b: Werte | undefined, buero: Werte | undefined): string {
  const w = signaturWerte(b, buero);
  return (s(b?.mailsignatur) || SIGNATUR_STANDARD).split('\n').map((zeile) => {
    const namen = [...zeile.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).filter((n) => n in w);
    if (namen.length && namen.every((n) => !w[n])) return null;
    return zeile.replace(/\{(\w+)\}/g, (g, n: string) => (n in w ? w[n]! : g)).replace(/\s*·\s*$/, '').replace(/^\s*·\s*/, '').replace(/,\s*$/, '');
  }).filter((z): z is string => z !== null).join('\n').trim();
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Text als HTML (Zeilenumbrüche bleiben). */
export const textZuHtml = (t: string) => esc(t).replace(/\n/g, '<br>');

// Bereinigen wie bisher (htmlsig): nur diese Tags, Attribute und Stilangaben; Bilder nur als Adresse im Netz oder eingebettet (data:image, bis ~300 kB)
const TAGS = new Set(['a', 'b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'span', 'font', 'hr', 'table', 'tbody', 'thead', 'tr', 'td', 'th', 'img', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'small', 'big', 'sup', 'sub', 'center']);
const LEER = new Set(['br', 'hr', 'img']);
const WEG_MIT_INHALT = /<(script|style|head|title|xml|o:[a-z]+|w:[a-z]+|meta|link)\b[\s\S]*?(<\/\1\s*>|$)/gi;
const STIL = new Set(['color', 'background-color', 'font-size', 'font-weight', 'font-family', 'font-style', 'text-decoration', 'text-align', 'line-height', 'margin', 'margin-top', 'margin-bottom',
  'margin-left', 'margin-right', 'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right', 'border', 'border-top', 'border-bottom', 'border-left', 'border-right', 'width', 'height',
  'vertical-align', 'white-space', 'letter-spacing']);
const ATTR: Record<string, Set<string>> = { a: new Set(['href', 'title']), img: new Set(['src', 'alt', 'width', 'height']), font: new Set(['color', 'face', 'size']),
  td: new Set(['colspan', 'rowspan', 'width', 'valign', 'align']), th: new Set(['colspan', 'rowspan', 'width', 'valign', 'align']), table: new Set(['width', 'cellpadding', 'cellspacing', 'border']),
  p: new Set(['align']), div: new Set(['align']) };
const adresse = (v: string, bild: boolean) => (/^(https?:|mailto:|tel:)/i.test(v) ? v : bild && /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(v) && v.length < 300000 ? v : null);
const stil = (v: string) => v.split(';').map((t) => t.split(':')).filter(([k, w]) => k && w && STIL.has(k.trim().toLowerCase()) && !/url\(|expression|javascript:/i.test(w))
  .map(([k, w]) => `${k!.trim().toLowerCase()}: ${w!.trim()}`).join('; ');

/** Eingefügtes HTML (aus Outlook/Word) auf sichere Bestandteile reduzieren. */
export function htmlBereinigen(roh: string): string {
  const html = String(roh ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(WEG_MIT_INHALT, '');
  return html.replace(/<\/?([a-zA-Z][\w:-]*)([^>]*)>|<[^>]*>?/g, (ganz, tag: string | undefined, rest: string | undefined) => {
    const t = (tag ?? '').toLowerCase();
    if (!t || !TAGS.has(t)) return '';
    if (ganz.startsWith('</')) return LEER.has(t) ? '' : `</${t}>`;
    const attr: string[] = [];
    for (const m of (rest ?? '').matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const n = m[1]!.toLowerCase(), v = (m[3] ?? m[4] ?? m[5] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      if (n === 'style') { const x = stil(v); if (x) attr.push(`style="${esc(x)}"`); continue; }
      if (!ATTR[t]?.has(n)) continue;
      const u = n === 'href' || n === 'src' ? adresse(v.trim(), n === 'src') : v;
      if (u !== null) attr.push(`${n}="${esc(u)}"`);
    }
    return `<${t}${attr.length ? ' ' + attr.join(' ') : ''}>`;
  }).trim();
}
/** Hat das bereinigte HTML etwas zu zeigen (Text oder Bild)? */
export const htmlHatInhalt = (h: string) => /<img\b/i.test(h) || !!h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

/** Die HTML-Signatur mit eingesetzten Platzhaltern (Werte maskiert). */
export function signaturHtml(b: Werte | undefined, buero: Werte | undefined): string {
  const w = signaturWerte(b, buero), h = htmlBereinigen(s(b?.mailsignatur_html));
  return htmlHatInhalt(h) ? h.replace(/\{(\w+)\}/g, (g, n: string) => (n in w ? esc(w[n]!) : g)) : '';
}

/** HTML-Fassung einer Mail: der Text, und wo die Text-Signatur steht, die HTML-Signatur. Ohne HTML-Signatur oder ohne die Text-Signatur im Text: null (nur Text). */
export function mailHtml(text: string, b: Werte | undefined, buero: Werte | undefined): string | null {
  const h = signaturHtml(b, buero), t = signaturText(b, buero), i = t ? text.lastIndexOf(t) : -1;
  if (!h || i < 0) return null;
  return `<div style="font-family: Arial, sans-serif; font-size: 14px">${textZuHtml(text.slice(0, i))}${h}${textZuHtml(text.slice(i + t.length))}</div>`;
}
