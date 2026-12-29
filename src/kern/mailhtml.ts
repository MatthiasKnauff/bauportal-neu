// Eine Mail als HTML anzeigen (Wunsch 11.12.2026: Mails so lesen, wie sie geschrieben sind). Die Mail kommt von außen – sie wird deshalb
// in einem abgeschotteten Rahmen gezeigt (ohne Skripte, ohne Zugriff auf das Bauportal; ui/mails.tsx) und hier vorher entschärft: aktive
// Inhalte heraus, und eine Inhaltsregel im Kopf, die nichts von außen nachladen lässt. Bilder von fremden Servern (auch Zählpixel, die dem
// Absender das Öffnen melden) erst, wenn die Leser:in es will. Reine Rechnung: im Server und in den Tests gleich.
import { entitaeten } from './xml';

// Gelesen wird Marke für Marke von vorn nach hinten: Mit Mustern über den ganzen Text hielt eine absichtlich verbaute Mail (ein Megabyte
// „<svg>“ ohne Ende) den Server minutenlang an (28.12.2026).
const MIT_INHALT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'applet', 'form', 'svg', 'math', 'noscript', 'template']);
const NUR_MARKE = new Set(['input', 'button', 'select', 'textarea', 'link', 'meta', 'base', 'frame', 'frameset']);

/** Ohne Kommentare und aktive Inhalte; stile: was in <style> stand. */
function zerlegen(h: string): { html: string; stile: string[] } {
  const marke = /<!--|<(\/?)([a-z][a-z0-9]*)\b/gi, stile: string[] = [], ohneEnde = new Set<string>();
  let html = '', ab = 0;
  for (let m = marke.exec(h); m; m = marke.exec(h)) {
    if (m[0] === '<!--') {
      const ende = ohneEnde.has('--') ? -1 : h.indexOf('-->', marke.lastIndex);
      if (ende < 0) { ohneEnde.add('--'); continue; }
      html += h.slice(ab, m.index); marke.lastIndex = ab = ende + 3; continue;
    }
    const zu = h.indexOf('>', marke.lastIndex), name = m[2]!.toLowerCase();
    if (zu < 0) { html += h.slice(ab, m.index); ab = h.length; break; }   // nie zu Ende: ginge sonst in dem auf, was danach kommt
    marke.lastIndex = zu + 1;
    if (!MIT_INHALT.has(name) && !NUR_MARKE.has(name)) continue;
    html += h.slice(ab, m.index); ab = zu + 1;
    if (m[1] || !MIT_INHALT.has(name) || ohneEnde.has(name)) continue;
    const schluss = new RegExp(`</${name}\\s*>`, 'gi'); schluss.lastIndex = ab;
    const e = schluss.exec(h);
    if (!e) { ohneEnde.add(name); continue; }
    if (name === 'style') stile.push(h.slice(ab, e.index));
    marke.lastIndex = ab = schluss.lastIndex;
  }
  return { html: html + h.slice(ab), stile };
}

/** html: der Text der Mail; bilder: Bilder von fremden Servern laden. → ein ganzes Dokument für den abgeschotteten Rahmen. */
export function mailHtmlSicher(html: string, bilder = false): string {
  const roh = String(html ?? '');
  const stile = zerlegen(roh).stile.map((x) => x.replace(/@import[^;]+;?/gi, '').replace(/<\/?/g, '')).join('\n');
  const h = mailHtmlKoerper(roh);
  const regel = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${bilder ? ' https: http:' : ''}; font-src data:`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${regel}"><base target="_blank">`
    + `<style>body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1f2328;margin:12px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #d0d7de;color:#57606a}</style>`
    + (stile ? `<style>${stile}</style>` : '') + `</head><body>${h}</body></html>`;
}
/** Was zwischen <body> und </body> steht; ohne <body> alles. */
function koerperVon(h: string): string {
  const auf = h.search(/<body\b/i), ab = auf < 0 ? 0 : h.indexOf('>', auf) + 1;
  if (!ab) return h;
  const rest = h.slice(ab), zu = rest.search(/<\/body\s*>/i);
  return zu < 0 ? rest : rest.slice(0, zu);
}
/** Nur der entschärfte Inhalt (ohne Kopf, ohne Stile) – auch für Mails, die im Bauportal geschrieben werden, bevor sie hinausgehen. */
export function mailHtmlKoerper(html: string): string {
  return zerlegen(koerperVon(String(html ?? ''))).html
    // auch ohne Leerzeichen davor: „<img/onerror=…>“ und „src="x"onerror=…“ liest jeder Browser
    .replace(/([\s/"'])(?:on[a-z]+|srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (_g, vor: string) => (/["']/.test(vor) ? vor : ''))
    .replace(/\s(href|src|background|action|xlink:href)\s*=\s*("\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*'|(?:javascript|vbscript):[^\s>]*)/gi, '');
}
/** Eine Mail, die es nur als HTML gibt, als Text (Vorschau, Zuordnung, Antwort): Absätze als Zeilen, ohne Stile und Marken. */
export const mailAlsText = (html: string): string => entitaeten(zerlegen(koerperVon(String(html ?? ''))).html.replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h[1-6])\s*>/gi, '\n').replace(/<[^<>]+>/g, ' '))
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\r?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
/** Hat die Mail Bilder von fremden Servern? (dann gibt es „Bilder laden“) */
export const mailHatFremdeBilder = (html: string): boolean => String(html ?? '').split(/<img\b/i).slice(1).some((x) => /\ssrc\s*=\s*["']?\s*https?:/i.test(x.slice(0, x.indexOf('>') + 1))) || /url\(\s*["']?https?:/i.test(String(html ?? ''));
/** Bilder, die in der Mail selbst stecken (Logo in der Signatur, eingefügtes Foto: „cid:…“), als data:-Adresse einsetzen – der abgeschottete
 *  Rahmen lädt nichts von außen, data: darf er. Nur Bilder; die Kennung wird ohne spitze Klammern und ohne Groß-/Kleinschreibung verglichen. */
export function cidEinsetzen(html: string, bilder: { cid: string; typ: string; daten: string /* base64 */ }[]): string {
  const nach = new Map(bilder.filter((b) => /^image\//i.test(b.typ) && b.cid).map((b) => [b.cid.replace(/^<|>$/g, '').toLowerCase(), `data:${b.typ.toLowerCase()};base64,${b.daten}`]));
  return nach.size ? String(html).replace(/cid:([^"'\s)>]+)/gi, (ganz, id: string) => nach.get(id.toLowerCase()) ?? ganz) : String(html);
}
