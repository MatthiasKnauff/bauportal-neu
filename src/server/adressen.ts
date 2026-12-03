// Adressen aufräumen: doppelte Kontakte finden und zusammenführen. Doppelt heißt: gleicher Name (ohne Rechtsform,
// Satzzeichen, Groß-/Kleinschreibung), gleiche E-Mail oder gleiche Telefonnummer. Beim Zusammenführen zeigt alles,
// was auf einen Doppelten verweist (Beteiligte, Anwesende, Mängel …), auf den behaltenen Kontakt; leere Felder des
// behaltenen werden aus den Doppelten ergänzt; die Doppelten werden entfernt. Vorschau wie überall.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Befehl } from '../kern/befehl';
import { KENNUNG, type Werte } from '../kern/modell';
import type { Modulregister } from '../kern/modul';
import { alsBenutzer, spalte, tabelle, type Db } from './db';
import { werteAus } from './druck';
import { vcard, vcardName } from '../kern/vcard';
import { Ablehnung, ALLES_GESEHEN } from './protokoll';
import { merken, type Vorschau, type Zahl } from './uebernahme';
import { ohneUmlaute } from '../kern/werttext';
import { abstand } from '../module/adressen/werte';

const RECHTSFORMEN = /\b(gmbh|mbh|co|kg|ag|ug|ohg|gbr|e\s?k|e\s?v|inh|haftungsbeschraenkt|und|u)\b/g;
/** Name zum Vergleichen: klein, Umlaute ausgeschrieben, ohne Rechtsform und Satzzeichen. */
export function nameSchluessel(n: string): string {
  return ohneUmlaute(n)
    .replace(/[.,&+()/'"-]/g, ' ').replace(RECHTSFORMEN, ' ').replace(/\s+/g, '');
}
const ziffern = (t: unknown) => { const d = String(t ?? '').replace(/^\+49/, '0').replace(/\D/g, ''); return d.length >= 6 ? d : ''; };

export interface Kontakt { id: string; werte: Werte }
/** Gruppen von Kontakten, die wohl dieselben sind (je mindestens zwei). */
/** Stufe des Reglers (Wunsch 01.12.2026): fein – gleicher Name, E-Mail oder Telefon; mittel – dazu ähnliche Namen (ein, bei langen zwei
 *  Tippfehler); grob – dazu Namen mit Zusatz („Müller“ ↔ „Müller Bau“). Verglichen wird nur bei gleichen ersten zwei Buchstaben. */
export type Stufe = 'fein' | 'mittel' | 'grob';
export function doppelteFinden(kontakte: Kontakt[], stufe: Stufe = 'fein'): { ids: string[]; grund: string[] }[] {
  const eltern = new Map(kontakte.map((k) => [k.id, k.id]));
  const wurzel = (id: string): string => { let x = id; while (eltern.get(x) !== x) x = eltern.get(x)!; return x; };
  const gruende = new Map<string, Set<string>>();
  const verbinden = (a: string, b: string, grund: string) => {
    const ra = wurzel(a), rb = wurzel(b);
    if (ra !== rb) eltern.set(rb, ra);
    for (const id of [a, b]) (gruende.get(id) ?? gruende.set(id, new Set()).get(id)!).add(grund);
  };
  const nach = (schluessel: (k: Kontakt) => string[], grund: string) => {
    const erster = new Map<string, string>();
    for (const k of kontakte) for (const s of schluessel(k)) { if (!s) continue; const e = erster.get(s); if (e) verbinden(e, k.id, grund); else erster.set(s, k.id); }
  };
  nach((k) => [nameSchluessel(String(k.werte.name ?? ''))].filter((s) => s.length >= 3), 'gleicher Name');
  nach((k) => [String(k.werte.email ?? '').trim().toLowerCase()].filter((s) => s.includes('@')), 'gleiche E-Mail');
  nach((k) => [ziffern(k.werte.telefon), ziffern(k.werte.mobil)], 'gleiche Telefonnummer');
  if (stufe !== 'fein') {
    const fach = new Map<string, { id: string; s: string }[]>();
    for (const k of kontakte) { const s = nameSchluessel(String(k.werte.name ?? '')); if (s.length >= 4) (fach.get(s.slice(0, 2)) ?? fach.set(s.slice(0, 2), []).get(s.slice(0, 2))!).push({ id: k.id, s }); }
    for (const l of fach.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i]!, b = l[j]!; if (a.s === b.s) continue;
      const kurz = Math.min(a.s.length, b.s.length), g = kurz >= 8 ? 2 : 1;
      if (abstand(a.s, b.s, g) <= g) verbinden(a.id, b.id, 'ähnlicher Name');
      else if (stufe === 'grob' && kurz >= 5 && (a.s.startsWith(b.s) || b.s.startsWith(a.s))) verbinden(a.id, b.id, 'Name mit Zusatz');
    }
  }
  const gruppen = new Map<string, string[]>();
  for (const k of kontakte) { const r = wurzel(k.id); (gruppen.get(r) ?? gruppen.set(r, []).get(r)!).push(k.id); }
  return [...gruppen.values()].filter((g) => g.length > 1)
    .map((ids) => ({ ids, grund: [...new Set(ids.flatMap((id) => [...(gruende.get(id) ?? [])]))] }));
}

export function adressenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const kontaktModell = () => e.register.modell('kontakt')!;
  // Alle Felder, die auf einen Kontakt verweisen
  const verweise = () => e.register.alleModelle.flatMap((m) => m.felder.filter((f) => f.art === 'verweis' && f.ziel === 'kontakt').map((f) => ({ m, f })));

  // Visitenkarte – „Ins Handy“ (eine) und für die Auswahl in der Tabelle (mehrere: ?ids=a,b,c). Sichtbar ist, was der Benutzer sehen darf.
  app.get('/api/kontakt/:datei', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const m = /^([0-9a-f-]{36})\.vcf$/.exec((req.params as { datei: string }).datei);
    if (!m) throw new Ablehnung('Diese Datei gibt es nicht');
    return visitenkarten(req, reply, [m[1]!]);
  });
  // mehrere als eine Datei – die Kennungen im Rumpf (viele Kennungen passen in keine Adresszeile)
  app.post('/api/kontakte.vcf', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const roh = (req.body as { ids?: unknown } | null)?.ids;
    const ids = (Array.isArray(roh) ? roh : []).map(String).filter((x) => KENNUNG.test(x)).slice(0, 5000);
    if (!ids.length) throw new Ablehnung('Keine Kontakte gewählt');
    return visitenkarten(req, reply, ids);
  });
  const visitenkarten = (req: FastifyRequest, reply: FastifyReply, ids: string[]) => alsBenutzer(e.db, req.benutzer!, async (c) => {
    const km = kontaktModell(), wm = e.register.modell('kontaktweg')!;
    const kontakte = (await c.query(`select * from ${tabelle('kontakt')} where not geloescht and id = any($1) order by ${spalte('name')}`, [ids])).rows;
    if (!kontakte.length) throw new Ablehnung('Diesen Kontakt gibt es nicht (mehr) oder du darfst ihn nicht sehen');
    const wege = (await c.query(`select * from ${tabelle('kontaktweg')} where not geloescht and ${spalte('kontakt')} = any($1) order by ${spalte('reihe')}`, [ids])).rows;
    const text = kontakte.map((k) => vcard(werteAus(km, k), wege.filter((w) => w.kontakt === k.id).map((w) => werteAus(wm, w)))).join('');
    const name = kontakte.length === 1 ? vcardName(werteAus(km, kontakte[0])) : `Kontakte (${kontakte.length}).vcf`;
    void reply.header('content-type', 'text/vcard; charset=utf-8').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
    return text;
  });

  app.get('/api/adressen/doppelte', { preHandler: e.nurAngemeldet }, async (req) => alsBenutzer(e.db, req.benutzer!, async (c) => {
    const kontakte = (await c.query(`select * from ${tabelle('kontakt')} where not geloescht`)).rows.map((z) => ({ id: z.id as string, werte: werteAus(kontaktModell(), z) }));
    const s = String((req.query as { stufe?: string }).stufe ?? '');
    return doppelteFinden(kontakte, s === 'grob' || s === 'mittel' ? s : 'fein');
  }));

  app.post('/api/adressen/zusammenfuehren', { preHandler: e.nurAngemeldet }, async (req): Promise<Vorschau> => {
    const gruppen = ((req.body ?? {}) as { gruppen?: { behalten?: string; weg?: string[] }[] }).gruppen ?? [];
    const alle = gruppen.flatMap((g) => [g.behalten, ...(g.weg ?? [])]);
    if (!gruppen.length || alle.some((id) => !KENNUNG.test(id ?? '')) || new Set(alle).size !== alle.length) throw new Ablehnung('Die Auswahl passt nicht');
    // Verweise, die der Benutzer nicht sieht (Projekte ohne Zugang), würden ins Leere zeigen – solche Gruppen bleiben stehen
    const insgesamt = new Map<string, number>();
    for (const { m, f } of verweise()) for (const r of (await e.db.query(`select ${spalte(f.name)} as k, count(*)::int as n from ${tabelle(m.name)} where not geloescht and ${spalte(f.name)} = any($1) group by 1`, [alle])).rows) insgesamt.set(r.k, (insgesamt.get(r.k) ?? 0) + r.n);
    const ergebnis = await alsBenutzer(e.db, req.benutzer!, async (c) => {
      if (!(await c.query("select bp_darf('kontakt', 'loeschen', null) as d")).rows[0].d) throw new Ablehnung('Zum Zusammenführen fehlt dir das Recht');
      const km = kontaktModell();
      const kontakte = new Map((await c.query(`select * from ${tabelle('kontakt')} where not geloescht and id = any($1)`, [alle])).rows.map((z) => [z.id as string, werteAus(km, z)]));
      const liste: Befehl[] = [], je: Record<string, Zahl> = {}, hinweise: string[] = [];
      const zaehle = (titel: string, art: keyof Zahl) => { (je[titel] ??= { neu: 0, geaendert: 0, entfernt: 0, unveraendert: 0, behalten: 0 })[art]++; };
      const kopf = () => ({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'aufraeumen' });
      for (const g of gruppen) {
        const behalten = kontakte.get(g.behalten!);
        const weg = (g.weg ?? []).filter((id) => kontakte.has(id));
        if (!behalten || !weg.length) continue;
        const gesehen = new Map<string, number>();
        const befehle: Befehl[] = [], zahl: [string, keyof Zahl][] = [];
        for (const { m, f } of verweise()) {
          const zeilen = (await c.query(`select * from ${tabelle(m.name)} where not geloescht and ${spalte(f.name)} = any($1)`, [[g.behalten, ...weg]])).rows;
          for (const z of zeilen) gesehen.set(z[f.name], (gesehen.get(z[f.name]) ?? 0) + 1);
          // Reine Zuordnungen (alle Pflichtfelder sind Verweise, z. B. Beteiligte) gibt es danach nur einmal
          const zuordnung = m.felder.filter((x) => x.pflicht).every((x) => x.art === 'verweis');
          const andere = m.felder.filter((x) => x.pflicht && x.name !== f.name).map((x) => x.name);
          const schon = new Set(zeilen.filter((z) => z[f.name] === g.behalten).map((z) => andere.map((n) => z[n]).join('|')));
          for (const z of zeilen.filter((z) => weg.includes(z[f.name]))) {
            const s = andere.map((n) => z[n]).join('|');
            if (zuordnung && schon.has(s)) { befehle.push({ ...kopf(), objekt: m.name, art: 'loeschen', objektId: z.id }); zahl.push([m.titelMehrzahl, 'entfernt']); }
            else { befehle.push({ ...kopf(), objekt: m.name, art: 'aendern', objektId: z.id, werte: { [f.name]: g.behalten! } }); zahl.push([m.titelMehrzahl, 'geaendert']); schon.add(s); }
          }
        }
        const versteckt = [g.behalten!, ...weg].some((id) => (insgesamt.get(id) ?? 0) > (gesehen.get(id) ?? 0));
        const name = String(behalten.name ?? '');
        if (versteckt) { hinweise.push(`„${name}“ bleibt, wie es ist: Ein Doppelter steht in Projekten, die du nicht siehst.`); continue; }
        // Leere Felder des behaltenen ergänzen; Notizen hängen aneinander
        const ergaenzt: Werte = {};
        for (const f of km.felder) {
          if (f.verborgen || f.name === 'name') continue;
          for (const id of weg) {
            const w = kontakte.get(id)![f.name];
            if (w == null || w === '') continue;
            const jetzt = ergaenzt[f.name] ?? behalten[f.name];
            if (jetzt == null || jetzt === '') ergaenzt[f.name] = w;
            else if (f.art === 'langtext' && !String(jetzt).includes(String(w))) ergaenzt[f.name] = `${String(jetzt)}\n${String(w)}`;
          }
        }
        if (Object.keys(ergaenzt).length) { befehle.push({ ...kopf(), objekt: 'kontakt', art: 'aendern', objektId: g.behalten!, werte: ergaenzt }); zahl.push(['Kontakte', 'geaendert']); }
        for (const id of weg) { befehle.push({ ...kopf(), objekt: 'kontakt', art: 'loeschen', objektId: id }); zahl.push(['Kontakte', 'entfernt']); }
        liste.push(...befehle);
        for (const [t, a] of zahl) zaehle(t, a);
        hinweise.push(`„${name}“ bleibt; ${weg.length === 1 ? `„${String(kontakte.get(weg[0]!)!.name ?? '')}“ wird entfernt` : `${weg.length} Doppelte werden entfernt`}.`);
      }
      hinweise.push('Was auf die Doppelten verwiesen hat (Beteiligte, Anwesende, Mängel …), zeigt danach auf den behaltenen Kontakt.');
      return { liste, je, hinweise };
    });
    return merken(req.benutzer!.id, ergebnis);
  });
}
