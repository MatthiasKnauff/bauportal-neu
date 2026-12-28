// Versionen im Kern: gelten für alle Module gleich.
// Je Projekt und Bereich (z. B. „bauzeitenplan“) gibt es beliebig viele benannte Versionen; solange es welche gibt, ist genau eine gültig.
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { ABGELEITET, type Befehl, type Protokolliert } from '../kern/befehl';
import { Eingabefehler, KENNUNG, type Werte } from '../kern/modell';
import { tabelle, type Absender, type Db } from './db';
import { Ablehnung, einmal, regelAnmelden, vorgangAusfuehren } from './protokoll';
import { alsBenutzer } from './db';

export function versionsregelnAnmelden(register: Modulregister): void {
  regelAnmelden('version', 'versionen', {
    async vor(c, b, vorher, werte) {
      if (b.art === 'anlegen') {
        if (!register.versionsbereiche.some((v) => v.bereich === werte!.bereich)) throw new Ablehnung(`Unbekannter Versionsbereich „${werte!.bereich}“`);
        // Die erste Version eines Bereichs ist von selbst die gültige.
        const da = await c.query('select 1 from o_version where projekt = $1 and bereich = $2 and gueltig and not geloescht', [werte!.projekt, werte!.bereich]);
        werte!.gueltig = !da.rowCount;
      } else if (b.art === 'aendern') {
        if (werte && ('projekt' in werte || 'bereich' in werte)) throw new Ablehnung('Projekt und Bereich einer Version lassen sich nicht ändern');
      } else if (b.art === 'loeschen' && vorher!.gueltig) {
        // Die letzte Version darf gehen – das Projekt hat den Bereich dann nicht mehr; sonst bleibt immer eine gültig.
        const andere = await c.query('select 1 from o_version where projekt = $1 and bereich = $2 and id <> $3 and not geloescht limit 1', [vorher!.projekt, vorher!.bereich, b.objektId]);
        if (andere.rowCount) throw new Ablehnung('Die gültige Version lässt sich nicht löschen, solange es andere gibt. Bitte erst eine andere gültig machen.');
      } else if (b.art === 'wiederherstellen' && vorher!.gueltig) {
        // Zurückholen (z. B. „Zurück“ nach dem Löschen eines Projekts): eine gültige nur, wenn es keine andere gültige gibt
        const da = await c.query('select 1 from o_version where projekt = $1 and bereich = $2 and gueltig and not geloescht and id <> $3', [vorher!.projekt, vorher!.bereich, b.objektId]);
        if (da.rowCount) throw new Ablehnung('Die Version lässt sich nicht zurückholen – inzwischen ist eine andere gültig');
      }
    },
    async nach(c, b, vorher, werte) {
      // Wird eine Version gültig, sind es die anderen desselben Projekts und Bereichs nicht mehr.
      if (b.art !== 'aendern' || werte?.gueltig !== true || vorher!.gueltig) return [];
      const andere = await c.query('select id from o_version where projekt = $1 and bereich = $2 and gueltig and id <> $3', [vorher!.projekt, vorher!.bereich, b.objektId]);
      return andere.rows.map((z): Befehl => ({ id: randomUUID(), objekt: 'version', art: 'aendern', objektId: z.id, werte: { gueltig: false }, gesehen: b.gesehen }));
    },
    // Eine ist immer gültig – geprüft am fertigen Stand: Zurücknehmen heißt, dass die eine es nicht mehr ist und die andere wieder (28.12.2026)
    amEnde: (b, vorher, werte) => (b.art !== 'aendern' || werte?.gueltig !== false || !vorher!.gueltig ? null : { schluessel: `version:gueltig:${vorher!.projekt}:${vorher!.bereich}`, tun: async (c) => {
      const da = await c.query('select bool_or(gueltig) as eine from o_version where projekt = $1 and bereich = $2 and not geloescht', [vorher!.projekt, vorher!.bereich]);
      if (da.rows[0].eine === false) throw new Ablehnung('Bitte stattdessen eine andere Version gültig machen – eine ist immer gültig');
      return [];
    } }),
  });
  // Objekte, die zu einer Version gehören: die Version muss es geben und zum selben Projekt und Bereich gehören.
  for (const m of register.alleModelle.filter((x) => x.versionsBereich)) {
    regelAnmelden(m.name, 'version', {
      async vor(c, b, _vorher, werte) {
        if (b.art !== 'anlegen' && !(werte && 'version' in werte)) return;
        const v = await einmal(c, 'version', String(werte!.version), async () => (await c.query('select projekt, bereich from o_version where id = $1 and not geloescht', [werte!.version])).rows[0] as { projekt: string; bereich: string } | undefined);
        if (!v || v.bereich !== m.versionsBereich) throw new Ablehnung('Die Version gibt es nicht (mehr)');
        if (m.projektFeld && b.art === 'anlegen' && werte![m.projektFeld] !== v.projekt) throw new Ablehnung('Version und Projekt passen nicht zusammen');
      },
    });
  }
}

/**
 * Neue Version als Kopie: aus einer Version desselben Projekts oder eines anderen Projekts (bewährter Plan als Vorlage).
 * Alles in einem Vorgang – ganz oder gar nicht. Verweise zwischen den kopierten Einträgen zeigen danach auf die Kopien.
 */
export async function versionKopieren(db: Db, register: Modulregister, wer: Absender, e: { vorgang?: unknown; quelle?: unknown; projekt?: unknown; name?: unknown; versionId?: unknown }): Promise<Protokolliert> {
  for (const k of ['vorgang', 'quelle', 'projekt', 'versionId'] as const) if (typeof e[k] !== 'string' || !KENNUNG.test(e[k] as string)) throw new Ablehnung(`Angabe „${k}“ fehlt`);
  const name = String(e.name ?? '').trim();
  if (!name) throw new Eingabefehler({ name: 'Bitte einen Namen für die Version eintragen' });
  const befehle = await alsBenutzer(db, wer, async (c) => {
    const quelle = (await c.query('select * from o_version where id = $1 and not geloescht', [e.quelle])).rows[0];
    if (!quelle) throw new Ablehnung('Die Vorlage gibt es nicht (mehr)');
    const neu = e.versionId as string;
    const liste: Befehl[] = [{ id: e.vorgang as string, objekt: 'version', art: 'anlegen', objektId: neu, werte: { projekt: e.projekt as string, bereich: quelle.bereich, name } }];
    const modelle = register.alleModelle.filter((m) => m.versionsBereich === quelle.bereich && !m.nichtInKopie);
    const kopien = new Map<string, string>();
    const zeilen: { m: (typeof modelle)[number]; z: Record<string, unknown> }[] = [];
    for (const m of modelle) for (const z of (await c.query(`select * from ${tabelle(m.name)} where version = $1 and not geloescht`, [e.quelle])).rows) {
      if (ABGELEITET.has((z._stand as Record<string, { herkunft?: string }>)?.kennung?.herkunft ?? '')) continue;   // entsteht in der Kopie neu (Folgebefehle)
      kopien.set(z.id, randomUUID()); zeilen.push({ m, z });
    }
    // Ohne Eltern kann ein Kind nicht bestehen (kern/loeschkette.ts): Was an etwas Gelöschtem hängt, bleibt nur für das Zurückholen dort stehen – die Aussagen
    // zu einer gelöschten Wand, die Verbindung zu ihr, die Schichten eines gelöschten Aufbaus – und geht nicht mit in die Kopie
    const mitKopiert = new Set(modelle.map((m) => m.name));
    const verwaist = ({ m, z }: (typeof zeilen)[number]) => m.felder.some((f) => (f.eltern || f.pflicht) && z[f.name] && mitKopiert.has(String(f.art === 'baustein' ? z[f.artFeld!] : f.ziel)) && !kopien.has(String(z[f.name])));
    for (let weg; (weg = zeilen.filter(verwaist)).length;) { for (const x of weg) kopien.delete(x.z.id as string); zeilen.splice(0, zeilen.length, ...zeilen.filter((x) => !weg!.includes(x))); }
    for (const { m, z } of zeilen) {
      const werte: Werte = {};
      for (const f of m.felder) {
        if (f.nichtKopieren) continue;   // für die Kopie gilt die Vorgabe für Neues (z. B. der Stand „eingereicht“ eines Bauantrags – die Kopie ist wieder Entwurf)
        const w = z[f.name] as Werte[string];
        werte[f.name] = f.name === 'version' ? neu : f.name === m.projektFeld ? (e.projekt as string) : (f.art === 'verweis' || f.art === 'baustein') && typeof w === 'string' ? (kopien.get(w) ?? w)
          : f.art === 'mehrfach' && f.ziel && typeof w === 'string' ? w.split(',').map((id) => kopien.get(id) ?? id).join(',') : w;   // mehrere Verweise („a,b“) wandern ebenso mit
      }
      const ziel = kopien.get(z.id as string)!;
      liste.push({ id: randomUUID(), objekt: m.name, art: 'anlegen', objektId: ziel, werte });
      // Herkunft und Beleg der Werte wandern mit: Was in der Vorlage geschätzt oder belegt war, ist es auch in der Kopie.
      const gruppen = new Map<string, { herkunft?: string; beleg?: string; felder: Werte }>();
      for (const [k, st] of Object.entries(z._stand as Record<string, { herkunft?: string; beleg?: string }>)) {
        if (!(st.herkunft || st.beleg) || !(k in werte) || k === 'version' || k === m.projektFeld) continue;
        const schluessel = `${st.herkunft ?? ''}|${st.beleg ?? ''}`, g = gruppen.get(schluessel) ?? { ...(st.herkunft ? { herkunft: st.herkunft } : {}), ...(st.beleg ? { beleg: st.beleg } : {}), felder: {} };
        g.felder[k] = werte[k]!; gruppen.set(schluessel, g);
      }
      for (const { felder, ...kennzeichnung } of gruppen.values()) liste.push({ id: randomUUID(), objekt: m.name, art: 'aendern', objektId: ziel, werte: felder, ...kennzeichnung });
    }
    return liste;
  });
  return vorgangAusfuehren(db, register, wer, befehle, true);   // eine Kopie: auch die errechneten Felder gehen mit, wie sie sind
}
