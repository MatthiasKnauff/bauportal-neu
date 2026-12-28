// Ausschreibung: GAEB einlesen – über das gemeinsame Übernahme-Fenster (erst die Vorschau, dann alles oder nichts).
// X83/X86/X81: das Leistungsverzeichnis (neues LV oder Abgleich mit dem gewählten); X84: ein Angebot mit Preisen zum gewählten LV.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { KENNUNG } from '../kern/modell';
import { gaebDekodieren, gaebLesen } from '../module/ava/gaeb';
import { alsBenutzer, type Db } from './db';
import { Ablehnung } from './protokoll';
import { abgleicher, merken, type Vorschau } from './uebernahme';
import { istText } from '../kern/lvarten';
import MDBReader from 'mdb-reader';
import { herkunftText } from '../module/ava/kopierquelle';
import { orcaText, orcaUmsetzen, type OrcaAufZeile, type OrcaLvZeile, type OrcaPreis, type OrcaProjekt } from '../module/ava/orca';

// ORCA-Projektdateien sind Access-Datenbanken (.mdb) – deren Format reicht bis 2 GB, also nimmt das Einlesen auch so viel an
const ORCA_GRENZE = 2 * 1024 * 1024 * 1024;

export function avaRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  app.post('/api/ava/gaeb/vorschau', { preHandler: e.nurAngemeldet, bodyLimit: 50 * 1024 * 1024 }, async (req): Promise<Vorschau> => {
    const q = req.query as { projekt?: string; lv?: string; datei?: string };
    if (!KENNUNG.test(q.projekt ?? '')) throw new Ablehnung('Das Projekt fehlt');
    // Quellverweis der Positionen (09.12.2026): der Name der Datei zur Zeit des Einlesens
    const herkunft = herkunftText({ art: 'gaeb', name: `GAEB ${String(q.datei ?? '').slice(0, 200)}`.trim() });
    if (q.lv && !KENNUNG.test(q.lv)) throw new Ablehnung('Das LV ist unbekannt');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Ablehnung('Die Datei fehlt');
    let d;
    try { d = gaebLesen(gaebDekodieren(req.body)); } catch (err) { throw new Ablehnung((err as Error).message); }
    return merken(req.benutzer!.id, await alsBenutzer(e.db, req.benutzer!, async (c) => {
      const lvDa = q.lv ? (await c.query('select id, name from o_lv where id = $1 and projekt = $2 and not geloescht', [q.lv, q.projekt])).rows[0] : undefined;
      if (q.lv && !lvDa) throw new Ablehnung('Das gewählte LV gibt es in diesem Projekt nicht');
      const hinweise: string[] = [`${d.format === '2000' ? `GAEB DA 2000, Datenart P${d.dp || '?'}` : `GAEB DA XML, Datenart X${d.dp || '?'}`}: ${d.posten.filter((x) => x.art === 'titel').length} Titel, ${d.posten.filter((x) => !istText(x.art)).length} Positionen.`];
      if (d.dp === '89') throw new Ablehnung('Das ist eine Rechnung (GAEB X89) – bitte unter „Rechnungen“ mit „Rechnung einlesen“ oder im Aufmaß mit „Aufmaß einlesen“ übernehmen.');
      if (d.dp === '84' || d.dp === '85') {
        // Angebot: Preise der Bieter:in zu den Positionen des gewählten LV (nach OZ); X85 ist ein Nebenangebot – ein eigenes Angebot daneben
        const neben = d.dp === '85';
        if (!lvDa) throw new Ablehnung(`Ein ${neben ? 'Nebenangebot (X85/P85)' : 'Angebot (X84/P84)'} gehört zu einem LV – bitte zuerst links das LV wählen`);
        const pos = new Map((await c.query('select id, oz from o_lv_position where lv = $1 and not geloescht', [q.lv])).rows.map((r) => [String(r.oz), String(r.id)]));
        const name = d.bieter || 'Bieter:in aus GAEB';
        const kontakt = (await c.query('select id from o_kontakt where lower(name) = lower($1) and not geloescht limit 1', [name])).rows[0]?.id as string | undefined;
        // Kontakte gehören zu keinem Projekt: eigener Abgleich ohne Zusammenhang
        const adressen = abgleicher(c, e.register, {}, 'gaeb', ['gaeb']);
        if (!kontakt) await adressen.abgleichen('kontakt', [{ kennung: `gaeb:${name}`, werte: { name, art: 'firma' } }], () => false);
        const bieter = kontakt ?? adressen.ort.kontakt!.get(`gaeb:${name}`)!;
        const { liste: angebotsliste, je, ort, abgleichen } = abgleicher(c, e.register, { projekt: q.projekt! }, 'gaeb', ['gaeb']);
        if (!kontakt) je.kontakt = adressen.je.kontakt!;
        const ak = `gaeb:${q.lv}:${bieter}${neben ? ':85' : ''}`;
        await abgleichen('angebot', [{ kennung: ak, werte: { lv: q.lv!, bieter, ...(neben ? { nebenangebote: true } : {}) } }], () => false);
        const angebot = ort.angebot!.get(ak)!;
        const mitPreis = d.posten.filter((x) => (x.ep != null || x.angaben) && pos.has(x.oz));
        await abgleichen('angebot_preis', mitPreis.map((x) => ({ kennung: `gaeb:${angebot}:${x.oz}`, werte: { angebot, position: pos.get(x.oz)!, ep: x.ep, angaben: x.angaben || null } })), () => false);
        const ohne = d.posten.filter((x) => x.ep != null && !pos.has(x.oz)).length;
        hinweise.push(`${neben ? 'Nebenangebot' : 'Angebot'} von ${name}${kontakt ? '' : ' (neu in den Adressen)'}: ${mitPreis.length} Preise zum LV „${lvDa.name}“.`);
        if (ohne) hinweise.push(`${ohne} Preise passen zu keiner OZ des LV und bleiben weg.`);
        return { je, hinweise, liste: [...adressen.liste, ...angebotsliste] };   // der Kontakt zuerst – das Angebot verweist auf ihn
      }
      // Leistungsverzeichnis: neues LV oder Abgleich mit dem gewählten
      const lvId = lvDa ? String(lvDa.id) : randomUUID();
      const { liste, je, abgleichen, ort: abgleicherOrt } = abgleicher(c, e.register, { projekt: q.projekt!, lv: lvId }, 'gaeb', ['gaeb']);
      // neues LV: Nummer, OZ-Maske, Eröffnungstermin und Abgabeort aus der Datei (13.12.2026 – gingen verloren); die Nummer nur, wenn sie im Projekt frei ist
      const nrFrei = d.nummer && !(await c.query('select 1 from o_lv where projekt = $1 and nummer = $2 and not geloescht', [q.projekt, d.nummer])).rowCount;
      if (!lvDa) liste.push({ id: randomUUID(), herkunft: 'gaeb', objekt: 'lv', art: 'anlegen', objektId: lvId, werte: { projekt: q.projekt!, name: d.name || 'LV aus GAEB', nummer: nrFrei ? d.nummer! : '', status: 'bearbeitung',
        ...(d.maske ? { oz_maske: d.maske } : {}), ...(d.eroeffnung ? { eroeffnung: d.eroeffnung } : {}), ...(d.abgabeort ? { abgabeort: d.abgabeort } : {}) } });
      await abgleichen('lv_position', d.posten.map((x, i) => ({ kennung: x.kennung, werte: () => ({ oz: x.oz, art: x.art, kurztext: x.kurztext, langtext: x.langtext, menge: x.menge, einheit: x.einheit, ep: x.ep, reihe: i + 1, ...(x.art === 'titel' ? {} : { herkunft }),
        ...(x.art === 'bedarf' && x.mitGp != null ? { mit_gp: x.mitGp } : {}), ...(x.entfaellt != null ? { entfaellt: x.entfaellt, schwerpunkt: x.schwerpunkt === true } : {}),
        // Zuschlag: die Positionen über ihre Kennung aus der Datei – nach dem ersten Durchgang kennt der Abgleich ihre Kennung hier
        ...(x.bezug ? { bezug: abgleicherOrt.lv_position?.get(x.bezug) ?? null } : {}),
        ...(x.art === 'zuschlag' ? { zuschlag_auf: (x.zuschlagAuf ?? []).map((k) => abgleicherOrt.lv_position?.get(k)).filter(Boolean).join(',') || null } : {}) }) })),
        (k) => k !== '');
      hinweise.push(lvDa ? `Abgleich mit dem LV „${lvDa.name}“: Positionen aus der Datei ersetzen die früher eingelesenen; von Hand Geändertes bleibt.` : `Neues LV „${d.name || 'LV aus GAEB'}“.`);
      if (d.posten.some((x) => x.ep != null)) hinweise.push('Die Einheitspreise der Datei stehen als geschätzte EP im LV.');
      return { je, hinweise, liste };
    }));
  });
  // ORCA AVA (Wunsch 08.12.2026): die Projektdatei (.ava) nur lesen – Gewerke, Titel, Positionen mit Langtext und die Preise der Angebote;
  // gespeichert wird nichts, die Datei verlässt den Server nicht (Quelle im Reiter „Kataloge“ des LV)
  app.post('/api/ava/orca', { preHandler: e.nurAngemeldet, bodyLimit: ORCA_GRENZE }, async (req): Promise<OrcaProjekt> => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Ablehnung('Die Datei fehlt');
    let r: MDBReader;
    try { r = new MDBReader(req.body); } catch { throw new Ablehnung('Das ist keine Projektdatei von ORCA AVA (.ava)'); }
    const namen = new Set(r.getTableNames());
    if (!['LV', 'EPreise', 'Texte'].every((t) => namen.has(t))) throw new Ablehnung('Das ist keine Projektdatei von ORCA AVA (.ava)');
    const lv = r.getTable('LV').getData({ columns: ['id', 'idParent', 'Nr', 'Level', 'OZ', 'Art', 'Bez', 'LTextID', 'Menge', 'Eh', 'PosArt1', 'PosArt2'] }) as unknown as OrcaLvZeile[];
    const preise = r.getTable('EPreise').getData({ columns: ['IDParent', 'Nr', 'Bem', 'Datum', 'Flags', 'EP', 'GP', 'Deleted'] }) as unknown as OrcaPreis[];
    // die Aufträge für die Nachträge (16.12.2026) – ältere Dateien ohne die Tabelle haben keine
    const auf = namen.has('Auf') ? r.getTable('Auf').getData({ columns: ['id', 'idParent', 'Nr', 'Level', 'OZ', 'Art', 'Bez', 'LTextID', 'VMenge', 'VEP', 'Eh', 'Flags', 'idLV'] }) as unknown as OrcaAufZeile[] : [];
    const gebraucht = new Set([...lv, ...auf.filter((z) => ((z.Flags ?? 0) & 4) === 4)].map((z) => z.LTextID).filter((x): x is number => !!x));
    const texte = new Map<number, string>();
    for (const t of r.getTable('Texte').getData({ columns: ['ID', 'LT'] }) as { ID: number; LT: Buffer | null }[]) if (gebraucht.has(t.ID)) texte.set(t.ID, orcaText(t.LT));
    // Projektname aus den Einstellungen der Datei (DB_Options: 4 Nummer, 3 Bezeichnung)
    const opt = namen.has('DB_Options') ? new Map((r.getTable('DB_Options').getData({ columns: ['Key', 'Value'] }) as { Key: number; Value: string | null }[]).map((o) => [o.Key, String(o.Value ?? '')])) : new Map<number, string>();
    return orcaUmsetzen(lv, preise, texte, [opt.get(4), opt.get(3)].filter(Boolean).join(' · '), auf);
  });
}
