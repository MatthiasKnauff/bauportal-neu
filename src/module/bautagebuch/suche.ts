// Suche im Bautagebuch über alle Projekte (wie bisher): Projekte, Berichte (Datum, Bauleitung, Wetter), Einträge (Mängel, Notizen,
// Anwesende, Weisungen, Zu erledigen – mit Firma und Frist), Fotobeschreibungen und Kontakte. Alle Wörter müssen vorkommen (UND);
// Groß-/Kleinschreibung und Akzente spielen keine Rolle, ae/oe/ue/ss gelten wie ä/ö/ü/ß („haeser“ findet „Häser“).
// Reine Rechnung – im Browser und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { datumText } from '../../kern/datum';
import { EINTRAGSARTEN } from './beipackzettel';

/** Zeichen für Zeichen ohne Akzent und klein – die Länge bleibt, damit die Fundstelle im Original markiert werden kann. */
export const falten = (s: unknown) => [...String(s ?? '')].map((c) => (c.normalize('NFD')[0] ?? c).toLowerCase()).join('');
/** Locker: ae/oe/ue/ss/ß wie ä/ö/ü/s – nur zum Vergleichen. */
const locker = (s: string) => s.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ss/g, 's').replace(/ß/g, 's');
export const suchworte = (q: string) => falten(q).split(/\s+/).filter(Boolean);
const enthaelt = (heu: string, w: string) => heu.includes(w) || locker(heu).includes(locker(w));

/** Kommen alle Wörter in den Feldern vor? Dann der Text für den Ausschnitt (das erste Feld mit einer Fundstelle), sonst null. */
export function treffer(felder: string[], worte: string[]): string | null {
  const heu = felder.map(falten), ganz = heu.join(' ');
  if (!worte.length || !worte.every((w) => enthaelt(ganz, w))) return null;
  return felder[heu.findIndex((h) => worte.some((w) => enthaelt(h, w)))] ?? felder[0] ?? '';
}

/** Ausschnitt um die erste Fundstelle: Stücke mit „markiert“ (Treffer) oder nicht. */
export function ausschnitt(text: string, worte: string[], breite = 70): { t: string; m: boolean }[] {
  const t = String(text ?? '').split(/\s+/).join(' '), f = falten(t), stellen: [number, number][] = [];
  for (const w of worte) for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) stellen.push([i, i + w.length]);
  if (!stellen.length) return [{ t: t.slice(0, breite * 2), m: false }];
  stellen.sort((a, b) => a[0] - b[0]);
  const zus: [number, number][] = [];
  for (const s of stellen) { const l = zus.at(-1); if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else zus.push([...s]); }
  const von = Math.max(0, zus[0]![0] - Math.floor(breite / 2)), bis = Math.min(t.length, von + breite * 2), aus: { t: string; m: boolean }[] = [];
  let pos = von;
  if (von) aus.push({ t: '…', m: false });
  for (const [a0, b0] of zus) {
    if (b0 <= von || a0 >= bis) continue;
    const a = Math.max(a0, von), b = Math.min(b0, bis);
    if (a > pos) aus.push({ t: t.slice(pos, a), m: false });
    aus.push({ t: t.slice(a, b), m: true }); pos = b;
  }
  if (pos < bis) aus.push({ t: t.slice(pos, bis), m: false });
  if (bis < t.length) aus.push({ t: '…', m: false });
  return aus;
}

type Z = { id: string; werte: Werte };
export interface Fund {
  art: string; projekt: string; bericht: string; datum: string; stuecke: { t: string; m: boolean }[];
  ziel: { objekt: 'projekt' | 'tagesbericht' | 'bericht_eintrag' | 'foto' | 'kontakt'; id: string };
}
export interface Suchdaten {
  projekte: Z[]; berichte: Z[]; eintraege: Z[]; fotos: Z[]; kontakte: Z[];
  name: (objekt: string, id: string) => string;   // Namen verwiesener Einträge (Firma, Bauleitung, Wetter-Auswahl …)
}
const GRENZE = 150;

/** Alle Funde, neueste zuerst; projekt: nur dieses Projekt (dann ohne Kontakte, wie bisher). Höchstens 150 – „abgeschnitten“, wenn mehr. */
export function suchen(d: Suchdaten, q: string, projekt?: string | null): { funde: Fund[]; abgeschnitten: boolean } {
  const worte = suchworte(q);
  if (!worte.length) return { funde: [], abgeschnitten: false };
  const aus: Fund[] = [], berichte = new Map(d.berichte.map((b) => [b.id, b]));
  const imProjekt = (pr: unknown) => !projekt || pr === projekt;
  const pname = (pr: unknown) => d.name('projekt', String(pr ?? ''));
  const bname = (b: Z | undefined) => (b ? `Nr. ${String(b.werte.nummer ?? '')} · ${datumText(b.werte.datum)}` : '');
  const fund = (art: string, pr: unknown, b: Z | undefined, text: string, ziel: Fund['ziel']) =>
    aus.push({ art, projekt: pr ? pname(pr) : '', bericht: bname(b), datum: String(b?.werte.datum ?? ''), stuecke: ausschnitt(text, worte), ziel });
  for (const p of d.projekte) {
    if (!imProjekt(p.id)) continue;
    const f = [String(p.werte.name ?? ''), String(p.werte.nummer ?? ''), String(p.werte.strasse ?? ''), `${String(p.werte.plz ?? '')} ${String(p.werte.ort ?? '')}`.trim()];
    const t = treffer(f, worte);
    if (t !== null) fund('Projekt', p.id, undefined, t, { objekt: 'projekt', id: p.id });
  }
  for (const b of d.berichte) {
    if (!imProjekt(b.werte.projekt)) continue;
    const f = [`${datumText(b.werte.datum)} ${String(b.werte.datum ?? '')}`, String(b.werte.bauleitung ?? '').split(',').filter(Boolean).map((x) => d.name('benutzer', x)).join(', '),
      d.name('wetter', String(b.werte.wetter ?? '')), `Nr. ${String(b.werte.nummer ?? '')}`];
    if (treffer(f, worte) !== null) fund('Bericht', b.werte.projekt, b, f.filter(Boolean).join(' · '), { objekt: 'tagesbericht', id: b.id });
  }
  for (const e of d.eintraege) {
    if (!imProjekt(e.werte.projekt)) continue;
    const firma = e.werte.firma ? d.name('kontakt', String(e.werte.firma)) : '';
    const f = [String(e.werte.text ?? ''), firma, e.werte.frist ? `${datumText(e.werte.frist)} ${String(e.werte.frist)}` : ''];
    if (treffer(f, worte) !== null) fund(EINTRAGSARTEN.find((a) => a.wert === e.werte.art)?.titel ?? 'Eintrag', e.werte.projekt, berichte.get(String(e.werte.bericht ?? '')),
      [firma, String(e.werte.text ?? '')].filter(Boolean).join(' – '), { objekt: 'bericht_eintrag', id: e.id });
  }
  for (const x of d.fotos) {
    const t = String(x.werte.beschriftung ?? '');
    if (!t || !imProjekt(x.werte.projekt) || treffer([t], worte) === null) continue;
    fund('Foto', x.werte.projekt, berichte.get(String(x.werte.bericht ?? '')), t, { objekt: 'foto', id: x.id });
  }
  if (!projekt) for (const k of d.kontakte) {
    const f = ['name', 'gewerk', 'ansprechpartner', 'telefon', 'mobil', 'email', 'strasse'].map((n) => String(k.werte[n] ?? '')).concat(`${String(k.werte.plz ?? '')} ${String(k.werte.ort ?? '')}`.trim());
    if (treffer(f, worte) !== null) fund('Kontakt', '', undefined, f.filter((x) => x.trim()).join(' · '), { objekt: 'kontakt', id: k.id });
  }
  aus.sort((a, b) => b.datum.localeCompare(a.datum));
  return { funde: aus.slice(0, GRENZE), abgeschnitten: aus.length > GRENZE };
}
