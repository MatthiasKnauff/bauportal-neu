// Projektteams (05.12.2026): Leitung und Mitglieder eines Teams sind an allen Projekten des Teams beteiligt. Das Bauportal führt das als
// Projektmitglieder „über Team“ (projekt_mitglied.team) – so gilt überall, wo Beteiligung zählt (Rechte, Alles offen, Erinnerungen), dasselbe.
// Wer schon einzeln Mitglied ist, bekommt keinen zweiten Eintrag. Ändert sich ein Team, gleicht diese Regel seine Einträge ab.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import { regelAnmelden } from './protokoll';

const liste = (x: unknown) => String(x ?? '').split(',').filter(Boolean);

/** Was ein Team an Beteiligungen ergibt: je Projekt Leitung und Mitglieder (gelöscht: nichts). */
export function teamPaare(werte: Record<string, unknown> | undefined, geloescht: boolean): string[] {
  if (!werte || geloescht) return [];
  const leute = [...new Set([String(werte.leitung ?? ''), ...liste(werte.mitglieder)].filter(Boolean))];
  return liste(werte.projekte).flatMap((p) => leute.map((b) => `${p}|${b}`));
}

export function teamRegelAnmelden(): void {
  regelAnmelden('projektteam', 'beteiligung', {
    async nach(c, b, vorher, werte) {
      const e = { ...(vorher ?? {}), ...(werte ?? {}) };
      const soll = new Set(teamPaare(e, b.art === 'loeschen'));
      const da = (await c.query('select id, projekt, benutzer, geloescht from "o_projekt_mitglied" where team = $1', [b.objektId])).rows;
      const einzeln = new Set((await c.query('select projekt, benutzer from "o_projekt_mitglied" where coalesce(team::text, \'\') = \'\' and not geloescht')).rows.map((z) => `${z.projekt}|${z.benutzer}`));
      const folge: Befehl[] = [];
      const f = (art: Befehl['art'], objektId: string, w?: Record<string, unknown>) => folge.push({ id: randomUUID(), objekt: 'projekt_mitglied', art, objektId, gesehen: b.gesehen, ...(w ? { werte: w as never } : {}) });
      const vorhanden = new Map(da.map((z) => [`${z.projekt}|${z.benutzer}`, z]));
      for (const k of soll) {
        if (einzeln.has(k)) continue;
        const z = vorhanden.get(k);
        if (!z) { const [projekt, benutzer] = k.split('|'); f('anlegen', randomUUID(), { projekt, benutzer, team: b.objektId }); }
        else if (z.geloescht) f('wiederherstellen', String(z.id));
      }
      for (const [k, z] of vorhanden) if (!z.geloescht && (!soll.has(k) || einzeln.has(k))) f('loeschen', String(z.id));
      return folge;
    },
  });
}
