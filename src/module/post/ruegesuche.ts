// Rüge aus dem Suchfeld (wie bisher, GO 18.11.2026): „mängelrüge Wasserschaden Assenmacher“ (Reihenfolge egal) → Vorschläge unter
// „Erledigen“ in der Suche über alles.
//   Befehlswort  Mängelrüge/Rüge/Mangel/Reklamation → Mängelrüge · Terminrüge/Verzug/Rückstand/Behinderung → Terminrüge
//   Firma        aus den Adressen (Wörter, die zum Namen passen)
//   Sache        die übrigen Wörter – gesucht in den offenen Mängeln der Firma, sonst im Schriftverkehr (Vorgänge, Nachrichten)
//   Projekt      je Projekt, in dem die Firma vorkommt, ein Vorschlag – das wahrscheinlichste oben
//   VOB/B        nach einer unterschriebenen Abnahme der Firma im Projekt § 13 Abs. 5, sonst § 4 Abs. 7
// Ohne KI, feste Regeln. Abgeschickt wird nie von hier – der Vorschlag legt die Rüge als Entwurf an. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import type { Anlagequelle } from '../../kern/druck';
import { datumText as tag } from '../../kern/datum';
import { ohneUmlaute } from '../../kern/werttext';

type Z = { id: string; werte: Werte };
export interface RuegeQuellen {
  kontakte: Z[]; eintraege: Z[]; abnahmen: Z[]; vorgaenge: Z[]; nachrichten: Z[];
  projekte: Record<string, string>;   // sichtbare Projekte: id → Name
  aktuell: string | null;             // das oben gewählte Projekt
}
export interface RuegeVorschlag {
  art: 'ruege4' | 'ruege13' | 'terminruege';
  firma: string; firmaName: string; projekt: string; projektName: string;
  stichwort: string;
  maengel: string[];      // passende offene Mängel (Texte), sonst leer
  maengelIds: string[];   // ihre Kennungen – die Rüge merkt sie sich (Fotos als Anlage)
  quelle: string;         // ohne passenden Mangel: Zeile aus dem Schriftverkehr
  bezug: Bezug | null;    // …und woher sie stammt (Satz in der Einleitung, ein Vorgang mit seinen PDFs als Anlage)
  offen: number;          // offene Mängel der Firma im Projekt
  hinweise: string[];
  punkte: number;
}

/** Schriftverkehr, auf den sich die Rüge bezieht: ein Vorgang (z. B. eine frühere Rüge; eine gesendete Mail zählt als ihr Vorgang). */
export interface Bezug { id: string; datum: string; schreiben: boolean }
const RUEGEARTEN = ['ruege4', 'ruege13', 'terminruege'];
/** Der Bezug auf einen Vorgang: Rügen sind Schreiben an die Firma, die übrigen Vorgänge Hinweise. */
export const bezugAuf = (v: Z): Bezug => ({ id: v.id, datum: String(v.werte.datum ?? ''), schreiben: RUEGEARTEN.includes(String(v.werte.art)) });

/** Satz in der Einleitung (wie bisher): frühere Rüge → „bestehen weiterhin“, sonst → „hingewiesen“. */
export function bezugSatz(bz: Bezug | null): string {
  if (!bz || !/^\d{4}-\d{2}-\d{2}/.test(bz.datum)) return '';
  const d = tag(bz.datum.slice(0, 10));
  return bz.schreiben ? `Wie Ihnen bereits mit Schreiben vom ${d} mitgeteilt, bestehen die Mängel weiterhin.` : `Auf die Mängel hatten wir Sie bereits am ${d} hingewiesen.`;
}
/** Der Satz kommt hinter den ersten Satz der Rüge („… festgestellt.“ bzw. „… aufgetreten.“). */
export function mitBezug(text: string, bz: Bezug | null): string {
  const s = bezugSatz(bz);
  if (!s) return text;
  for (const marke of [' festgestellt. ', ' aufgetreten. ']) if (text.includes(marke)) return text.replace(marke, `${marke}${s} `);
  return text;
}

/** Kleinschreibung, Umlaute als ae/oe/ue/ss – wie bisher. */
export const falten = (t: unknown) => ohneUmlaute(t);
const MANGEL = /^(m(ae|a)ngel(r(ue|u)ge)?n?|r(ue|u)ge|reklamation)$/;
const TERMIN = /^(terminr(ue|u)ge|verzug|rueckstand|behinderung)$/;
const FUELL = new Set(['an', 'fuer', 'wegen', 'zu', 'zum', 'zur', 'der', 'die', 'das', 'den', 'dem', 'und', 'mit', 'bei', 'von', 'im', 'in', 'am', 'firma', 'schreib', 'schreiben', 'bitte']);
const FIRMA_REST = new Set(['gmbh', 'kg', 'ag', 'co', 'ohg', 'gbr', 'ug', 'mbh', 'ek', 'bau', 'und']);

export function erkennen(q: string): { art: 'mangel' | 'termin' | null; worte: string[] } {
  let art: 'mangel' | 'termin' | null = null; const worte: string[] = [];
  for (const w of q.match(/[\wäöüÄÖÜß.&-]+/g) ?? []) {
    const f = falten(w).replace(/^[.-]+|[.-]+$/g, '');
    if (!art && MANGEL.test(f)) art = 'mangel';
    else if (!art && TERMIN.test(f)) art = 'termin';
    else if (f && !FUELL.has(f)) worte.push(f);
  }
  return { art, worte };
}

const teile = (name: string) => (falten(name).match(/[a-z0-9]+/g) ?? []).filter((t) => t.length >= 3 && !FIRMA_REST.has(t));
const passtFirma = (w: string, name: string) => w.length >= 3 && teile(name).some((t) => t.startsWith(w) || (w.length >= 5 && t.includes(w)));
const alleWorte = (text: unknown, W: string[]) => W.length > 0 && W.every((w) => falten(text).includes(w));
const ersterSatz = (t: unknown) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim().replace(/^(sehr geehrte[^,]*,|hallo[^,]*,|guten tag[^,]*,)\s*/i, '');
  return (s.match(/^(.{20,220}?[.!?])(\s|$)/)?.[1] ?? s.slice(0, 200)).trim(); };

/** Mangelzeile aus Schriftverkehr: Betreff, dazu der erste Satz, wenn er etwas sagt. */
export function mangeltext(betreff: unknown, text: unknown, stichwort: string): string {
  const b = String(betreff ?? '').trim().replace(/^((aw|re|wg|fw|fwd)\s*:\s*)+/i, ''), s = ersterSatz(text);
  return s && falten(s) !== falten(b) && s.length > 15 ? (b ? `${b}: ${s}` : s) : b || s || stichwort;
}

export function ruegeVorschlaege(q: string, d: RuegeQuellen): RuegeVorschlag[] {
  const { art, worte } = erkennen(q);
  if (!art) return [];
  // Firmen, deren Name zu den meisten Wörtern passt (höchstens drei)
  const kand = d.kontakte.map((k) => ({ k, hit: worte.filter((w) => passtFirma(w, String(k.werte.name ?? ''))) })).filter((x) => x.hit.length)
    .sort((a, b) => b.hit.length - a.hit.length || String(a.k.werte.name).length - String(b.k.werte.name).length);
  const F = kand.filter((x) => x.hit.length === kand[0]?.hit.length).slice(0, 3);
  if (!F.length) return [];
  const out: RuegeVorschlag[] = [];
  for (const { k, hit } of F) {
    const stich = worte.filter((w) => !hit.includes(w)), name = String(k.werte.name ?? '');
    const M = d.eintraege.filter((e) => e.werte.art === 'mangel' && e.werte.erledigt !== true && e.werte.firma === k.id && d.projekte[String(e.werte.projekt)]);
    // Schriftverkehr der Firma; eine gesendete Mail eines Vorgangs (quelle „postvorgang|…“) bezieht sich auf diesen Vorgang
    const vorgangVon = (q: unknown) => { const m = /^postvorgang\|(.+)$/.exec(String(q ?? '')); return m ? d.vorgaenge.find((v) => v.id === m[1]) : undefined; };
    const S = [...d.vorgaenge.filter((v) => v.werte.firma === k.id).map((v) => ({ projekt: String(v.werte.projekt ?? ''), datum: String(v.werte.datum ?? ''), betreff: v.werte.betreff, text: v.werte.text, bezug: bezugAuf(v) })),
      ...d.nachrichten.filter((n) => n.werte.kontakt === k.id).map((n) => { const v = vorgangVon(n.werte.quelle);
        return { projekt: String(n.werte.projekt ?? ''), datum: String(n.werte.verschickt_am ?? n.werte.faellig ?? ''), betreff: n.werte.betreff, text: n.werte.text, bezug: v ? bezugAuf(v) : null }; })]
      .filter((s) => d.projekte[s.projekt]);
    const projekte = new Set([...M.map((m) => String(m.werte.projekt)), ...S.map((s) => s.projekt), ...(d.aktuell && d.projekte[d.aktuell] ? [d.aktuell] : [])]);
    for (const p of projekte) {
      const imP = M.filter((m) => m.werte.projekt === p);
      const fruehere = d.vorgaenge.filter((v) => v.werte.projekt === p && v.werte.firma === k.id && (art === 'termin' ? v.werte.art === 'terminruege' : v.werte.art === 'ruege4' || v.werte.art === 'ruege13'))
        .map((v) => String(v.werte.datum ?? '')).sort();
      const hinweise: string[] = [];
      if (art === 'termin') {
        if (fruehere.length) hinweise.push(`Schon ${fruehere.length} Terminrüge${fruehere.length > 1 ? 'n' : ''} an diese Firma (zuletzt ${tag(fruehere[fruehere.length - 1])}).`);
        out.push({ art: 'terminruege', firma: k.id, firmaName: name, projekt: p, projektName: d.projekte[p]!, stichwort: stich.join(' '), maengel: [], maengelIds: [], quelle: '', bezug: null, offen: imP.length, hinweise, punkte: p === d.aktuell ? 1 : 0 });
        continue;
      }
      const treffer = stich.length ? imP.filter((m) => alleWorte(m.werte.text, stich)) : [];
      const quelle = !treffer.length && stich.length ? S.filter((s) => s.projekt === p && alleWorte(`${String(s.betreff ?? '')} ${String(s.text ?? '')}`, stich)).sort((a, b) => b.datum.localeCompare(a.datum))[0] : undefined;
      // nach einer unterschriebenen, nicht verweigerten Abnahme der Firma im Projekt: § 13 Abs. 5 VOB/B
      const ab = d.abnahmen.filter((x) => x.werte.projekt === p && x.werte.firma === k.id && x.werte.inhalt_fest === true && x.werte.verweigert !== true)
        .map((x) => String(x.werte.abnahme_am ?? '')).sort().pop();
      if (ab !== undefined) hinweise.push(`Abnahme ${ab ? `am ${tag(ab)}` : 'erfolgt'} – daher § 13 Abs. 5 VOB/B.`);
      if (fruehere.length) hinweise.push(`An diese Firma ging in diesem Projekt schon ${fruehere.length} Mängelrüge${fruehere.length > 1 ? 'n' : ''} (zuletzt ${tag(fruehere[fruehere.length - 1])}).`);
      out.push({ art: ab !== undefined ? 'ruege13' : 'ruege4', firma: k.id, firmaName: name, projekt: p, projektName: d.projekte[p]!, stichwort: stich.join(' '),
        maengel: treffer.map((m) => String(m.werte.text ?? '')), maengelIds: treffer.map((m) => m.id), quelle: quelle ? mangeltext(quelle.betreff, quelle.text, stich.join(' ')) : '', bezug: quelle?.bezug ?? null, offen: imP.length, hinweise,
        punkte: (treffer.length ? 3 : quelle ? 2 : 0) + (p === d.aktuell ? 1 : 0) + (imP.length ? 0.5 : 0) });
    }
  }
  return out.sort((a, b) => b.punkte - a.punkte).slice(0, 6);
}

/** Sachverhalt der neuen Rüge: die passenden Mängel, sonst die Zeile aus dem Schriftverkehr bzw. das Stichwort als neue Zeile. */
export function ruegeText(v: RuegeVorschlag): string {
  const z = v.maengel.length ? v.maengel : v.quelle ? [v.quelle] : v.stichwort && v.art !== 'terminruege' ? [v.stichwort.charAt(0).toUpperCase() + v.stichwort.slice(1)] : [];
  return z.map((t, i) => `${i + 1}. ${t}`).join('\n');
}

/** Anlage im Ausdruck der Rüge (wie bisher): die PDFs und Bilder am Vorgang, auf den sie sich bezieht – das frühere Schreiben, Scans, Fotos. */
export const ANLAGEN: Record<string, Anlagequelle> = {
  'post.bezug': { bezug: 'postvorgang', ueber: 'bezug_auf', alle: true, bilder: true, braucht: [], marken: () => [] },
};
