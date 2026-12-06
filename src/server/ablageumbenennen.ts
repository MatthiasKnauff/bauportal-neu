// Ablageordner umbenannt (Verwaltung → Ablage je Dokumentart, Entscheidung 06.12.2026: jedes Mal fragen): Wo es den alten Ordner in den
// Projektordnern gibt, lässt er sich auf Wunsch gleich mit umbenennen. Erst nachsehen (wo, wie viele), dann auf Knopfdruck umbenennen;
// die Einträge (Dokumente, Fotos) folgen über den Abgleich des Projektordners. Der Testserver liest die Ablage nur.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { ordnerUmbenennung } from '../kern/ablageordner';
import { darf, SYSTEM, type Db } from './db';
import { Dienstfehler, dienst, meldeDienstfehler, ordnerDesProjekts, sauber, zugang, type Projektdaten, type Zugang } from './ablage';
import { abgleichen } from './dateiabgleich';
import { Ablehnung } from './protokoll';

/** Gibt es diesen Ordner? (null: nein) */
async function da(z: Zugang, pfad: string): Promise<boolean> {
  try { await dienst('/liste', { zugang: z, pfad: sauber(pfad) }); return true; } catch (err) { if (err instanceof Dienstfehler && err.status === 404) return false; throw err; }
}

export function ablageUmbenennenRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  const { db } = e, nurLesen = e.umgebung === 'test';
  app.post('/api/ablage/rolle-umbenennen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { alt?: string; neu?: string; los?: boolean };
    try {
      if (!(await darf(db, req.benutzer!, 'ablageregel', 'schreiben'))) throw new Ablehnung('Das darf, wer die Ablage je Dokumentart einstellen darf');
      const alt = String(b.alt ?? ''), neu = String(b.neu ?? '');
      if (!(await db.query('select freigabe from o_ablage where freigabe is not null limit 1')).rows.length) return { projekte: [], nurLesen };
      const z = await zugang(db);
      const P = (await db.query("select id, nummer, name, ordner from o_projekt where not geloescht and coalesce(status, '') <> 'archiviert' order by nummer")).rows as (Projektdaten & { id: string; name: string })[];
      const treffer: { id: string; name: string; ordner: string; von: string; name_neu: string }[] = [];
      for (const p of P) {
        const u = ordnerUmbenennung(alt, neu, { projekt: String(p.nummer ?? '') });   // {projekt} gilt je Projekt (ab Werk z. B. „{projekt} 5. Protokolle“)
        if (!u) continue;
        const o = await ordnerDesProjekts(db, p), ziel = [...u.von.split('/').slice(0, -1), u.name].join('/');
        if (o && await da(z, sauber(o, u.von)) && !(await da(z, sauber(o, ziel)))) treffer.push({ id: p.id, name: [p.nummer, p.name].filter(Boolean).join(' · '), ordner: o, von: u.von, name_neu: u.name });
      }
      if (!b.los) return { projekte: treffer.map((t) => `${t.name}: ${t.von} → ${t.name_neu}`), nurLesen, von: alt, nach: neu };
      if (nurLesen) throw new Ablehnung('Der Testserver darf den Dateiserver nur lesen – umbenennen geht auf dem Produktivserver');
      const fehler: string[] = [];
      let n = 0;
      for (const t of treffer) {
        try {
          await dienst('/aktion', { zugang: z, art: 'umbenennen', pfade: [sauber(t.ordner, t.von)], name: t.name_neu }, 120000);
          n++;
          await abgleichen(db, e.register, SYSTEM, t.id, t.ordner);   // Dokumente und Fotos folgen ihren Dateien
        } catch (err) { fehler.push(`${t.name}: ${(err as Error).message}`); }
      }
      if (n) e.nachBefehlen();
      return { umbenannt: n, fehler };
    } catch (err) { return meldeDienstfehler(reply, err); }
  });
}
