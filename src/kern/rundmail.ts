// Neuigkeiten-Mail (wie im bisherigen Bauportal seit 30.11.2026, Mock „Neuigkeiten-Mail“ N-1 … N-4 alle A): Meldungen als gestaltete
// Mail an eine gewählte Adresse. Jede Meldung hat dieselben Bausteine: Schild „Neu“ oder „Schon gewusst?“, Überschrift, Erklärung,
// Bild (optional), Schritte (optional) und den Knopf „Im Bauportal ansehen“ – bei einer Neuigkeit (kern/neuigkeiten.ts) zeigt er sie
// an ihrer Stelle (?neu=<id>), bei einer freien Meldung öffnet er eine App und Ansicht (?app=…&ansicht=…).
// Reine Rechnung: dieselbe Mail für die Vorschau und den Versand (server/rundmail.ts); Bilder kommen als Adresse herein (Vorschau)
// bzw. als data: (Versand) – mailAnhaenge macht daraus eingebettete Anhänge (cid:), die zeigen alle Mailprogramme.

export interface Meldung {
  k: string;                         // Kennung in der Mail
  quelle: 'neu' | 'frei';
  nid: string;                       // Kennung der Neuigkeit (quelle neu)
  schild: 'neu' | 'gewusst';
  titel: string; text: string;
  schritte: string[];
  bild: string;                      // Kennung in kern_bild (Baustein Bild) oder ''
  app: string; ansicht: string;      // Ziel des Knopfs (frei; bei einer Neuigkeit ihre)
}
export interface Rundmail { betreff: string; einleitung: string; meldungen: Meldung[] }
export interface Gestalt { buero: string; farbe: string; logo: string; wer: string; adresse: string; bild: (id: string) => string }

export const SCHILD = { neu: { text: 'NEU', farbe: '#16a34a' }, gewusst: { text: 'SCHON GEWUSST?', farbe: '#d97706' } } as const;
export const HOECHSTENS = 20;
export const FARBE = '#3b5a8f';   // Kopf und Knopf der Mail
const t = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const KENNUNG = /^[0-9a-f-]{36}$/i;

/** Die Meldungen aus dem gespeicherten Feld (JSON) – geprüft und gekürzt; Unbrauchbares fällt weg. */
export function meldungenLesen(roh: unknown): Meldung[] {
  let l: unknown;
  try { l = typeof roh === 'string' ? (roh ? JSON.parse(roh) : []) : roh; } catch { return []; }
  if (!Array.isArray(l)) return [];
  return l.slice(0, HOECHSTENS).filter((m): m is Record<string, unknown> => !!m && typeof m === 'object').map((m): Meldung => ({
    k: t(m.k, 40) || Math.random().toString(36).slice(2, 12), quelle: m.quelle === 'neu' ? 'neu' : 'frei', nid: t(m.nid, 80),
    schild: m.schild === 'gewusst' ? 'gewusst' : 'neu', titel: t(m.titel, 200), text: t(m.text, 3000),
    schritte: (Array.isArray(m.schritte) ? m.schritte : []).map((s) => t(s, 300)).filter(Boolean).slice(0, 8),
    bild: KENNUNG.test(String(m.bild ?? '')) ? String(m.bild) : '', app: t(m.app, 40), ansicht: t(m.ansicht, 60) }));
}

/** Adresse des Knopfs „Im Bauportal ansehen“ – leer ohne Adresse des Bauportals oder ohne Ziel. */
export function linkVon(m: Meldung, adresse: string): string {
  const a = adresse.replace(/\/+$/, '');
  if (!/^https?:\/\//.test(a)) return '';
  if (m.quelle === 'neu' && m.nid) return `${a}/?neu=${encodeURIComponent(m.nid)}`;
  return m.app ? `${a}/?app=${encodeURIComponent(m.app)}${m.ansicht ? `&ansicht=${encodeURIComponent(m.ansicht)}` : ''}` : '';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FT = 'font-family:Arial,Helvetica,sans-serif;';
const TEXT = `margin:0 0 12px;${FT}font-size:15px;line-height:1.55;color:#333`;
const absaetze = (s: string) => s.split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p style="${TEXT}">${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');

/** Die Mail als HTML – Tabellen und Stile am Element, so sehen sie in Outlook, Apple Mail und im Browser gleich aus. */
export function mailHtml(r: Rundmail, g: Gestalt): string {
  const af = /^#[0-9a-f]{6}$/i.test(g.farbe) ? g.farbe : '#3b5a8f';
  const teile = r.meldungen.map((m) => {
    const s = SCHILD[m.schild], lk = linkVon(m, g.adresse), b = m.bild ? g.bild(m.bild) : '';
    return `<tr><td style="padding:22px 28px;border-top:1px solid #eceef1">`
      + `<span style="display:inline-block;background:${s.farbe};color:#fff;${FT}font-size:11px;font-weight:bold;letter-spacing:.06em;padding:3px 8px;border-radius:3px">${s.text}</span>`
      + `<h2 style="margin:10px 0 8px;${FT}font-size:19px;line-height:1.3;color:#1f2937">${esc(m.titel)}</h2>${absaetze(m.text)}`
      + (b ? `<img src="${esc(b)}" alt="" width="524" style="display:block;width:100%;max-width:524px;height:auto;border:1px solid #e2e5ea;border-radius:6px;margin:4px 0 14px">` : '')
      + (m.schritte.length ? `<ol style="margin:0 0 14px;padding-left:22px;${FT}font-size:15px;line-height:1.55;color:#333">${m.schritte.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : '')
      + (lk ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${af};border-radius:6px"><a href="${esc(lk)}" style="display:inline-block;padding:10px 18px;${FT}font-size:14px;font-weight:bold;color:#fff;text-decoration:none">Im Bauportal ansehen</a></td></tr></table>` : '')
      + '</td></tr>';
  }).join('');
  const logo = g.logo ? `<img src="${esc(g.logo)}" alt="" height="36" style="display:block;height:36px;border:0;background:#fff;padding:4px;border-radius:4px">` : '';
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:#f1f3f6">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f6"><tr><td align="center" style="padding:24px 10px">'
    + '<table role="presentation" width="580" cellpadding="0" cellspacing="0" style="width:100%;max-width:580px;background:#fff;border-radius:8px;overflow:hidden">'
    + `<tr><td style="background:${af};padding:18px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="${FT}font-size:20px;font-weight:bold;color:#fff">${esc(r.betreff || 'Neu im Bauportal')}`
    + `<div style="${FT}font-size:13px;font-weight:normal;color:#fff;opacity:.85;margin-top:2px">${esc(g.buero)}</div></td><td align="right" valign="middle">${logo}</td></tr></table></td></tr>`
    + (r.einleitung ? `<tr><td style="padding:22px 28px 6px">${absaetze(r.einleitung)}</td></tr>` : '') + teile
    + `<tr><td style="padding:16px 28px;border-top:1px solid #eceef1;${FT}font-size:12px;color:#8a8f98">${g.wer ? `Gesendet von ${esc(g.wer)} über das Bauportal` : 'Gesendet über das Bauportal'}</td></tr>`
    + '</table></td></tr></table></body></html>';
}

/** Dieselbe Mail als Text (für Mailprogramme ohne HTML und als Inhalt im Postausgang). */
export function mailText(r: Rundmail, wer: string, adresse: string): string {
  const z = [r.betreff || 'Neu im Bauportal', ''];
  if (r.einleitung) z.push(r.einleitung, '');
  for (const m of r.meldungen) {
    z.push(`[${SCHILD[m.schild].text}] ${m.titel}`, m.text, ...m.schritte.map((s, i) => `${i + 1}. ${s}`));
    const lk = linkVon(m, adresse);
    if (lk) z.push(`Im Bauportal ansehen: ${lk}`);
    z.push('');
  }
  z.push(wer ? `Gesendet von ${wer} über das Bauportal` : 'Gesendet über das Bauportal');
  return z.join('\n');
}

/** Was vor dem Senden fehlt – leer, wenn alles da ist. */
export function fehltNoch(r: Rundmail, an: string): string {
  if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(an.trim())) return 'Bitte eine gültige E-Mail-Adresse eintragen.';
  if (!r.meldungen.length) return 'Bitte mindestens eine Meldung aufnehmen.';
  if (r.meldungen.some((m) => !m.titel)) return 'Jede Meldung braucht eine Überschrift.';
  return '';
}

/** Eingebettete Bilder: data:-Adressen im HTML werden Anhänge mit cid: – je gleichem Bild einer. */
export function mailAnhaenge(html: string): { html: string; anhaenge: { filename: string; b64: string; contentType: string; cid: string }[] } {
  const anhaenge: { filename: string; b64: string; contentType: string; cid: string }[] = [], schon = new Map<string, string>();
  const aus = html.replace(/src="data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)"/g, (_x, typ: string, b64: string) => {
    let cid = schon.get(b64);
    if (!cid) {
      cid = `bild${anhaenge.length + 1}@bauportal`;
      schon.set(b64, cid);
      anhaenge.push({ filename: `bild${anhaenge.length + 1}.${typ.split('/')[1]!.replace('jpeg', 'jpg')}`, b64, contentType: typ, cid });
    }
    return `src="cid:${cid}"`;
  });
  return { html: aus, anhaenge };
}
