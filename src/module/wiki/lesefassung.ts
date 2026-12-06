// Lesefassung des Wikis (wie bisher die Wiki-Sicherung auf der Freigabe, Notfallpaket): eine HTML-Datei ohne Skript, die jeder Browser
// öffnet – nach Kapiteln, mit Stand der Prüfung. Liegt in der Ablage unter „Büro/Wiki“; so bleibt das Wissen des Büros lesbar, auch wenn
// das Bauportal einmal nicht läuft. Reine Rechnung (Server und Tests gleich).
import type { Werte } from '../../kern/modell';
import { KAPITEL } from './beipackzettel';
import { titelAus, wikiStand } from './wiki';

const html = (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const datum = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** Inhalt ohne Datum der Erstellung – ändert er sich nicht, muss nichts neu abgelegt werden */
export function wikiLesefassung(eintraege: { id: string; werte: Werte }[], pruefungen: { werte: Werte }[], name: (benutzer: string) => string, buero: string): string {
  const kapitel = (w: Werte) => String(w.kapitel || 'Sonstiges');
  const reihe = (k: string) => { const i = KAPITEL.indexOf(k); return i < 0 ? KAPITEL.length : i; };
  const gruppen = new Map<string, typeof eintraege>();
  for (const e of [...eintraege].sort((a, b) => reihe(kapitel(a.werte)) - reihe(kapitel(b.werte)) || kapitel(a.werte).localeCompare(kapitel(b.werte), 'de')
    || String(a.werte.titel || titelAus(String(a.werte.text ?? ''))).localeCompare(String(b.werte.titel || titelAus(String(b.werte.text ?? ''))), 'de')))
    (gruppen.get(kapitel(e.werte)) ?? gruppen.set(kapitel(e.werte), []).get(kapitel(e.werte))!).push(e);
  const eintrag = (e: (typeof eintraege)[number]) => {
    const w = e.werte, st = wikiStand(e, pruefungen);
    const stand = st.geprueft ? `geprüft${st.von ? ` von ${html(name(st.von))}` : ''}${st.am ? ` am ${datum(st.am)}` : ''}` : 'noch nicht geprüft';
    return `<article><h3>${html(w.titel || titelAus(String(w.text ?? '')))}</h3><p class="stand${st.geprueft ? '' : ' offen'}">${stand}${w.stichworte ? ` · ${html(w.stichworte)}` : ''}</p>
<div class="text">${html(w.text).replace(/\n/g, '<br>')}</div>${w.quelle ? `<p class="stand">Woher: ${html(w.quelle)}</p>` : ''}</article>`;
  };
  const inhalt = [...gruppen.keys()].map((k) => `<li><a href="#k${reihe(k)}-${html(k)}">${html(k)}</a> (${gruppen.get(k)!.length})</li>`).join('');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Wiki ${html(buero)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#1d2433}h1{font-size:1.6rem}h2{margin-top:2.2rem;border-bottom:2px solid #ffd200;padding-bottom:.2rem}
h3{margin:1.4rem 0 .2rem}.stand{color:#5b6475;font-size:.85rem;margin:.1rem 0}.offen{color:#a32d2d}.text{white-space:normal}article{break-inside:avoid}</style></head><body>
<h1>Wiki ${html(buero)}</h1><p class="stand">Was das Büro auf Baustellen und beim Planen gelernt hat – ${eintraege.length} ${eintraege.length === 1 ? 'Eintrag' : 'Einträge'}. Lesefassung aus dem Bauportal; geändert wird im Bauportal.</p>
<ul>${inhalt}</ul>
${[...gruppen.entries()].map(([k, l]) => `<h2 id="k${reihe(k)}-${html(k)}">${html(k)}</h2>${l.map(eintrag).join('\n')}`).join('\n')}
</body></html>`;
}
