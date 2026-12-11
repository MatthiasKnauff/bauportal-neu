// Eine Mail als HTML anzeigen (Wunsch 11.12.2026: Mails so lesen, wie sie geschrieben sind). Die Mail kommt von außen – sie wird deshalb
// in einem abgeschotteten Rahmen gezeigt (ohne Skripte, ohne Zugriff auf das Bauportal; ui/mails.tsx) und hier vorher entschärft: aktive
// Inhalte heraus, und eine Inhaltsregel im Kopf, die nichts von außen nachladen lässt. Bilder von fremden Servern (auch Zählpixel, die dem
// Absender das Öffnen melden) erst, wenn die Leser:in es will. Reine Rechnung: im Server und in den Tests gleich.

const WEG_MIT_INHALT = /<(script|style\s[^>]*\bsrc|iframe|object|embed|applet|form|svg|math|noscript|template)\b[\s\S]*?<\/\1\s*>/gi;
const WEG_EINZELN = /<\/?(script|iframe|object|embed|applet|form|input|button|select|textarea|link|meta|base|frame|frameset|svg|math|noscript|template)\b[^>]*>/gi;

/** html: der Text der Mail; bilder: Bilder von fremden Servern laden. → ein ganzes Dokument für den abgeschotteten Rahmen. */
export function mailHtmlSicher(html: string, bilder = false): string {
  const roh = String(html ?? '');
  const stile = [...roh.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1]!.replace(/@import[^;]+;?/gi, '').replace(/<\/?/g, '')).join('\n');
  const h = mailHtmlKoerper(roh);
  const regel = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${bilder ? ' https: http:' : ''}; font-src data:`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${regel}"><base target="_blank">`
    + `<style>body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1f2328;margin:12px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #d0d7de;color:#57606a}</style>`
    + (stile ? `<style>${stile}</style>` : '') + `</head><body>${h}</body></html>`;
}
/** Nur der entschärfte Inhalt (ohne Kopf, ohne Stile) – auch für Mails, die im Bauportal geschrieben werden, bevor sie hinausgehen. */
export function mailHtmlKoerper(html: string): string {
  let h = String(html ?? '');
  const koerper = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(h);
  if (koerper) h = koerper[1]!;
  return h.replace(/<!--[\s\S]*?-->/g, '').replace(/<style\b[\s\S]*?<\/style\s*>/gi, '').replace(WEG_MIT_INHALT, '').replace(WEG_EINZELN, '')
    .replace(/\s(on[a-z]+|srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|background|action|xlink:href)\s*=\s*("\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*'|(?:javascript|vbscript):[^\s>]*)/gi, '');
}
/** Hat die Mail Bilder von fremden Servern? (dann gibt es „Bilder laden“) */
export const mailHatFremdeBilder = (html: string): boolean => /<img\b[^>]*\ssrc\s*=\s*["']?\s*https?:/i.test(String(html ?? '')) || /url\(\s*["']?https?:/i.test(String(html ?? ''));
/** Bilder, die in der Mail selbst stecken (Logo in der Signatur, eingefügtes Foto: „cid:…“), als data:-Adresse einsetzen – der abgeschottete
 *  Rahmen lädt nichts von außen, data: darf er. Nur Bilder; die Kennung wird ohne spitze Klammern und ohne Groß-/Kleinschreibung verglichen. */
export function cidEinsetzen(html: string, bilder: { cid: string; typ: string; daten: string /* base64 */ }[]): string {
  const nach = new Map(bilder.filter((b) => /^image\//i.test(b.typ) && b.cid).map((b) => [b.cid.replace(/^<|>$/g, '').toLowerCase(), `data:${b.typ.toLowerCase()};base64,${b.daten}`]));
  return nach.size ? String(html).replace(/cid:([^"'\s)>]+)/gi, (ganz, id: string) => nach.get(id.toLowerCase()) ?? ganz) : String(html);
}
