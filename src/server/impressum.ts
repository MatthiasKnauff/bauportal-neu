// E-Mail und Telefon einer Firma aus dem Impressum ihrer Internetseite (16.12.2026, Bieter:innen aus dem Netz). Das Impressum
// ist Pflicht (§ 5 DDG) und nennt Anschrift, E-Mail und meist Telefon. Geholt werden höchstens zwei Seiten (Startseite, dann
// der Verweis „Impressum“), nur http(s) zu öffentlichen Adressen – nie ins eigene Netz (Schutz vor Umwegen über den Server).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Ablehnung } from './protokoll';

/** Adresse im eigenen bzw. privaten Netz? (IPv4 und IPv6) */
export function privateAdresse(ip: string): boolean {
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    if (x.startsWith('::ffff:')) return privateAdresse(x.slice(7));
    return x === '::1' || x === '::' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x);
  }
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** E-Mail und Telefon aus dem Text einer Seite (rein, für die Tests). */
export function kontaktAusText(html: string): { email: string; telefon: string } {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&#64;|&commat;/g, '@').replace(/\s*\[(at|ät)\]\s*|\s+\((at|ät)\)\s+/gi, '@').replace(/\s*\[(dot|punkt)\]\s*/gi, '.');
  const mailto = /mailto:([^"'?>\s]+)/i.exec(html)?.[1];
  const email = (mailto ? decodeURIComponent(mailto) : /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(text)?.[0] ?? '').trim();
  const tel = /(?:tel(?:efon)?\.?|fon|phone)\s*[:.]?\s*(\+?[\d][\d\s/().-]{5,}\d)/i.exec(text)?.[1] ?? /href="tel:([^"]+)"/i.exec(html)?.[1] ?? '';
  return { email: /\.(png|jpe?g|gif|svg|webp)$/i.test(email) ? '' : email, telefon: tel.replace(/\s+/g, ' ').trim() };
}

/** Verweis auf das Impressum in einer Seite (absolute Adresse) */
export function impressumVerweis(html: string, basis: string): string | null {
  for (const m of html.matchAll(/<a\b[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/impressum|imprint|legal/i.test(m[1]!) || /impressum/i.test(m[2]!.replace(/<[^>]+>/g, ''))) { try { return new URL(m[1]!, basis).href; } catch { /* kaputter Verweis: weitersuchen */ } }
  }
  return null;
}

async function seite(adresse: string, tiefe = 0): Promise<string> {
  const u = new URL(adresse);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Ablehnung('Nur Internetseiten (http/https)');
  const ips = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!ips.length || ips.some((x) => privateAdresse(x.address))) throw new Ablehnung('Diese Internetseite ist nicht erreichbar');
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { accept: 'text/html', 'user-agent': 'Bauportal (Impressum lesen)' } })
    .catch(() => { throw new Ablehnung('Die Internetseite antwortet nicht'); });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { if (tiefe >= 3) throw new Ablehnung('Zu viele Weiterleitungen'); return seite(new URL(r.headers.get('location')!, u).href, tiefe + 1); }
  if (!r.ok) throw new Ablehnung(`Die Internetseite meldet Fehler ${r.status}`);
  return (await r.text()).slice(0, 600_000);
}

export async function impressumLesen(web: string): Promise<{ email: string; telefon: string; quelle: string }> {
  let start = web.trim();
  if (!start) throw new Ablehnung('Keine Internetseite angegeben');
  if (!/^https?:\/\//i.test(start)) start = `https://${start}`;
  const html = await seite(start);
  const verweis = impressumVerweis(html, start);
  if (verweis) { const k = kontaktAusText(await seite(verweis).catch(() => '')); if (k.email || k.telefon) return { ...k, quelle: verweis }; }
  return { ...kontaktAusText(html), quelle: start };
}
