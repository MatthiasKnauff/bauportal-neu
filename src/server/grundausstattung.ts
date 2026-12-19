// Grundausstattung: was nach dem Anlegen des Schemas als Daten da sein muss –
// die Rechte ab Werk (aus den Beipackzetteln), die Bürodaten und die Übernahme älterer Stände.
import { ZEIT_EINSTELLUNG_ID } from '../module/zeiten/beipackzettel';
import { HONORAR_EINSTELLUNG_ID } from '../module/honorar/beipackzettel';
import { ARBEITSZEIT_AB_WERK } from '../module/zeiten/rechnen';
import { createHash, randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { ROLLEN, rolleId, rolleIn } from '../kern/rechte';
import { SYSTEM, tabelle, type Db } from './db';
import { befehlAusfuehren, vorgangAusfuehren } from './protokoll';
import { einheitBauteil } from '../module/gebaeudemodell/baukasten';
import { zutunDoppelteAufraeumen, zutunEigenWie } from './zutun';
import type { Befehl } from '../kern/befehl';
import { MAILSERVER_ID } from '../module/verwaltung/beipackzettel';
import { TEXTVORLAGEN_AB_WERK } from '../module/verwaltung/versand';
import { DATENSCHUTZ_AB_WERK } from '../module/personal/beipackzettel';
import { POST_EINSTELLUNG_AB_WERK, POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';
import { ZUTUN_REGELN } from '../module/post/zutun';
import { PLAN_EINSTELLUNG_ID } from '../module/dateien/beipackzettel';
import { PLAN_AB_WERK, PLANVERSAND_VORLAGE, zeilenText } from '../module/dateien/planname';
import { VORINSTALLIERT } from '../kern/design';

/** Aus einem Text immer dieselbe Kennung – so entsteht ein Eintrag auch bei mehreren Starts nur einmal. */
export function festeKennung(text: string): string {
  const h = createHash('sha1').update('bauportal:' + text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function grundausstattung(db: Db, register: Modulregister): Promise<void> {
  const system = (objekt: string, objektId: string, werte: Record<string, unknown>) =>
    befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt, art: 'anlegen', objektId, werte });

  // Benutzer aus dem ersten Stand (Tabelle kern_benutzer) werden zu Objekten; Kennwörter ziehen mit um.
  const alt = await db.query("select to_regclass('kern_benutzer') as t");
  if (alt.rows[0].t) {
    const benutzer = await db.query("select * from kern_benutzer order by (rolle = 'admin') desc, erstellt");
    for (const b of benutzer.rows) {
      if ((await db.query('select 1 from o_benutzer where id = $1', [b.id])).rowCount) continue;
      await system('benutzer', b.id, { name: b.name, anmeldename: b.anmeldename, rolle: rolleId(b.rolle === 'admin' ? 'admin' : 'mitarbeiter') });
      await db.query('insert into kern_kennwort (benutzer_id, kennwort) values ($1,$2) on conflict do nothing', [b.id, b.kennwort]);
    }
    await db.query('drop table kern_benutzer');
  }

  // Rollen ab Werk (Entscheidung 28.11.2026: Rollen lassen sich selbst anlegen) – einmal; Umbenanntes bleibt, wie es ist
  // „Alle Projekte sehen“ folgt dem Stand ab Werk, solange es im Büro niemand umgestellt hat (18.12.2026 – wie die Rechte unten; vorher blieb
  // eine Rolle, die früher angelegt wurde, auf ihrem alten Wert)
  for (const r of ROLLEN) {
    const da = (await db.query('select alle_projekte from o_rolle where id = $1', [r.id])).rows[0] as { alle_projekte: boolean | null } | undefined;
    if (!da) { await system('rolle', r.id, { titel: r.titel, erklaerung: r.erklaerung, alle_projekte: r.alleProjekte, kennung: r.name }); continue; }
    if (r.name === 'admin' || (da.alle_projekte === true) === r.alleProjekte) continue;
    const selbst = (await db.query("select 1 from kern_befehl where objekt = 'rolle' and objekt_id = $1 and art = 'aendern' and benutzer_id <> $2 and werte ? 'alle_projekte' limit 1", [r.id, SYSTEM.id])).rowCount;
    if (!selbst) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'rolle', art: 'aendern', objektId: r.id, werte: { alle_projekte: r.alleProjekte } });
  }
  // Rechte ab Werk: je Rolle und Objekt ein Eintrag. Was das Büro geändert hat, bleibt, wie es ist; was nie jemand geändert hat,
  // folgt dem Stand ab Werk (z. B. ein neues Recht, das eine Regel braucht).
  const da = new Map((await db.query('select id, lesen, schreiben, loeschen from o_recht')).rows.map((z) => [z.id as string, z]));
  const geaendert = new Set((await db.query("select distinct objekt_id from kern_befehl where objekt = 'recht' and art = 'aendern' and benutzer_id <> $1", [SYSTEM.id])).rows.map((z) => String(z.objekt_id)));
  const recht = async (r: string, objekt: string, w: { lesen: boolean; schreiben: boolean; loeschen: boolean }) => {
    const id = festeKennung(`recht:${r}:${objekt}`), x = da.get(id);
    if (!x) await system('recht', id, { rolle: rolleId(r), objekt, ...w });
    else if (!geaendert.has(id) && (x.lesen !== w.lesen || x.schreiben !== w.schreiben || x.loeschen !== w.loeschen))
      await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'recht', art: 'aendern', objektId: id, werte: w });
  };
  for (const r of ROLLEN) {
    if (r.name === 'admin') continue;   // darf immer alles
    for (const m of register.alleModelle) await recht(r.name, m.name, { lesen: rolleIn(m.rechte.lesen, r.name), schreiben: rolleIn(m.rechte.schreiben, r.name), loeschen: rolleIn(m.rechte.loeschen, r.name) });
    // Bereiche der Verwaltung: ab Werk „ändern“, wo die Rolle schon alle Objekte des Bereichs schreiben darf (z. B. Büroleitung: Büro), sonst –
    for (const b of register.bereiche) {
      const o = (b.objekte ?? []).map((n) => register.modell(n)!);
      const aendern = o.length > 0 && o.every((m) => rolleIn(m.rechte.schreiben, r.name));
      await recht(r.name, `bereich:${b.id}`, { lesen: aendern, schreiben: aendern, loeschen: false });
    }
    for (const z of register.module) await recht(r.name, `app:${z.id}`, { lesen: true, schreiben: false, loeschen: false });   // Kachel: ab Werk an
  }
  // Einzelne Einstellungen (Büro, Ablage, Einstellungen der Apps …): je einmal da – Werte ab Werk stehen unten
  for (const m of register.alleModelle.filter((x) => x.einzeln && !['mailserver', 'post_einstellung', 'plan_einstellung', 'zeit_einstellung'].includes(x.name)))
    if (!(await db.query(`select 1 from ${tabelle(m.name)} where id = $1`, [m.einzeln])).rowCount) await system(m.name, m.einzeln!, {});
  // Planversand: die Plannummerierung wie bisher ab Werk – sichtbar und änderbar unter Verwaltung → Apps → Pläne & Dateien
  if (!(await db.query('select 1 from o_plan_einstellung where id = $1', [PLAN_EINSTELLUNG_ID])).rowCount) await system('plan_einstellung', PLAN_EINSTELLUNG_ID, {
    stellen: PLAN_AB_WERK.stellen.join(', '), phasen: zeilenText(PLAN_AB_WERK.phasen), planarten: zeilenText(PLAN_AB_WERK.planarten), kennungen: zeilenText(PLAN_AB_WERK.kennungen),
    stichworte: zeilenText(PLAN_AB_WERK.stichworte), max_mb: PLAN_AB_WERK.maxMb, betreff: PLANVERSAND_VORLAGE.betreff, text: PLANVERSAND_VORLAGE.text });
  // Zeiten wie bisher: Takt 15 Minuten, Mo–Do 08:00–16:30 mit 30 Minuten Pause ab 13:00, Fr 08:00–14:00
  if (!(await db.query('select 1 from o_honorar_einstellung where id = $1', [HONORAR_EINSTELLUNG_ID])).rowCount) await system('honorar_einstellung', HONORAR_EINSTELLUNG_ID, { re_muster: '{jahr}-{lfd:03}', zahlungsziel: 14 });
  if (!(await db.query('select 1 from o_zeit_einstellung where id = $1', [ZEIT_EINSTELLUNG_ID])).rowCount) await system('zeit_einstellung', ZEIT_EINSTELLUNG_ID, { takt: '15', arbeitszeit: JSON.stringify(ARBEITSZEIT_AB_WERK), antrag_pflicht: true });
  // Versandstelle: zurückhaltend voreingestellt – Erinnerungen einmal am Tag um 07:00
  if (!(await db.query('select 1 from o_mailserver where id = $1', [MAILSERVER_ID])).rowCount) await system('mailserver', MAILSERVER_ID, { port: 587, sicherheit: 'starttls', buendeln: 'tag', uhrzeit: '07:00' });
  // Post & Vorgänge: Erinnerungen aus dem Bauzeitenplan wie bisher (an, 7 Tage Vorlauf, 10 Tage Lücke)
  // Neue Einstellungen kommen mit ihrem Wert ab Werk dazu – was das Büro schon eingestellt hat, bleibt
  const pe = (await db.query('select * from o_post_einstellung where id = $1', [POST_EINSTELLUNG_ID])).rows[0];
  if (!pe) await system('post_einstellung', POST_EINSTELLUNG_ID, POST_EINSTELLUNG_AB_WERK);
  else {
    const fehlt = Object.fromEntries(Object.entries(POST_EINSTELLUNG_AB_WERK).filter(([k]) => pe[k] == null));
    if (Object.keys(fehlt).length) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'post_einstellung', art: 'aendern', objektId: POST_EINSTELLUNG_ID, werte: fehlt });
  }
  // „Erledigtes verschwindet nach … Tagen“: ab Werk jetzt 7 (Wunsch 05.12.2026, vorher kurz 14) – solange niemand es selbst eingestellt hat
  if (pe && Number(pe.erledigt_tage) === 14 && !(await db.query("select 1 from kern_befehl where objekt = 'post_einstellung' and werte ? 'erledigt_tage' and benutzer_id <> $1", [SYSTEM.id])).rowCount)
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'post_einstellung', art: 'aendern', objektId: POST_EINSTELLUNG_ID, werte: { erledigt_tage: 7 } });
  // Zu-tun-Regeln (wie bisher): je Regel einmal mit dem Stand ab Werk. Die früheren Einstellungen „Termine“, „Verzug“ und „Verzug ab“
  // in Post & Vorgänge gehen dabei in die Regeln „Firma erwartet, nicht da“ und „Terminrüge vorschlagen“ über.
  for (const r of ZUTUN_REGELN) {
    const id = festeKennung(`zutun:${r.key}`);
    if ((await db.query('select 1 from o_zutun_regel where id = $1', [id])).rowCount) continue;
    const frueher = r.key === 'termine' ? { an: pe?.zutun_termine } : r.key === 'terminruege' ? { an: pe?.zutun_verzug, wert: pe?.verzug_ab == null ? undefined : Number(pe.verzug_ab) } : {};
    const an = typeof frueher.an === 'boolean' ? frueher.an : r.an;
    await system('zutun_regel', id, { regel: r.key, wie: an ? 'meldung' : 'aus', wert: 'wert' in frueher && frueher.wert != null ? frueher.wert : r.schwelle?.wert ?? null, projekte: 'alle' });
  }
  await zutunDoppelteAufraeumen(db, register);
  await zutunEigenWie(db, register);   // je Person und Art eine eigene Abweichung (server/zutun.ts)
  // „an“ wird „wie“ (05.12.2026): an → Meldung (wie bisher: die Windows-Meldung schaltet jede:r je Gerät ein), aus → aus – einmal
  for (const z of (await db.query("select id, an from o_zutun_regel where coalesce(wie, '') = '' and not geloescht")).rows)
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'zutun_regel', art: 'aendern', objektId: String(z.id), werte: { wie: z.an === true ? 'meldung' : 'aus' } });
  // Einheit der Aufbauten (19.12.2026): seit v0.1.259 wurde sie wie eine Mengeneinheit gleichgesetzt (m2 → m²) – sie ist aber der Schlüssel
  // der Bauteile (m2, m3, stk); einmal zurück, damit die Kosten am Aufbau wieder die Bauteile finden
  for (const z of (await db.query("select id, einheit from o_aufbau where einheit in ('m²', 'm³', 'St') and not geloescht")).rows)
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'aufbau', art: 'aendern', objektId: String(z.id), werte: { einheit: einheitBauteil(String(z.einheit)) } });
  // Vorinstallierte Designs (die Farbschemen des bisherigen Bauportals): je einmal; was das Büro gelöscht oder geändert hat, bleibt so
  for (const v of VORINSTALLIERT) {
    const id = festeKennung(`design:${v.schluessel}`);
    if ((await db.query('select 1 from o_design where id = $1', [id])).rowCount) continue;
    await system('design', id, { name: v.name, hell: JSON.stringify(v.design.hell), dunkel: JSON.stringify(v.design.dunkel), quelle: 'vorinstalliert', gruppe: v.gruppe, beschreibung: v.beschreibung });
  }
  // Textvorlagen für Mails wie bisher: je einmal; was das Büro gelöscht oder geändert hat, bleibt so
  for (const v of TEXTVORLAGEN_AB_WERK) {
    const id = festeKennung(`textvorlage:${v.schluessel}`);
    if ((await db.query('select 1 from o_textvorlage where id = $1', [id])).rowCount) continue;
    await system('textvorlage', id, { name: v.name, betreff: v.betreff, text: v.text });
  }
  // Datenschutzhinweise (wie bisher ein Entwurf des Büros): eigene Variable {eigen.datenschutzhinweise} – einmal; Geändertes bleibt
  { const id = festeKennung('druckvariable:datenschutzhinweise');
    if (!(await db.query('select 1 from o_druckvariable where id = $1', [id])).rowCount) await system('druckvariable', id, { name: 'datenschutzhinweise', text: DATENSCHUTZ_AB_WERK }); }
  // Erinnerungen, die früher bei gelöschten oder geänderten Sachen nur „verworfen“ wurden: gelöscht wie heute (sie sammeln sich sonst an)
  const verworfen = (await db.query("select id from o_nachricht where stand = 'verworfen' and art = 'erinnerung' and coalesce(quelle, '') <> '' and not geloescht")).rows;
  if (verworfen.length) await vorgangAusfuehren(db, register, SYSTEM, verworfen.map((z) => ({ id: randomUUID(), objekt: 'nachricht', art: 'loeschen', objektId: String(z.id) } as Befehl)));
  await personalAbgleichen(db, register);
  // Erledigt am (Entscheidung 06.12.2026): Erledigtes von früher ohne Datum bekommt es aus dem Protokoll – wann der Haken zuletzt gesetzt wurde
  for (const o of ['aufgabe', 'bericht_eintrag']) {
    const L = (await db.query(`select distinct on (k.objekt_id) k.objekt_id as id, to_char(k.zeit at time zone 'Europe/Berlin', 'YYYY-MM-DD') as tag from kern_befehl k
      join ${tabelle(o)} x on x.id = k.objekt_id and x.erledigt and coalesce(x.erledigt_am::text, '') = '' and not x.geloescht
      where k.objekt = $1 and k.werte->>'erledigt' = 'true' order by k.objekt_id, k.seq desc`, [o])).rows as { id: string; tag: string }[];
    if (L.length) await vorgangAusfuehren(db, register, SYSTEM, L.map((z) => ({ id: randomUUID(), objekt: o, art: 'aendern', objektId: z.id, werte: { erledigt_am: z.tag } } as Befehl)));
  }
  // den Stand „Abgeschlossen“ gibt es nicht mehr (Entscheidung 15.12.2026, mit der Prüfliste): solche Projekte werden wieder „Aktiv“ – einmal
  for (const z of (await db.query("select id from o_projekt where status = 'abgeschlossen' and not geloescht")).rows)
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: String(z.id), werte: { status: 'aktiv' } });
  // Bauherr:in aus dem Text einer Übernahme: einmal dem Kontakt zuordnen
  await bauherrZuordnen(db, register);
}

/** Bauherr:in als Kontakt (Projektdaten wie bisher): ein Projekt mit dem Text aus einer Übernahme bekommt einmal den Kontakt mit
 *  diesem Namen – gibt es keinen, entsteht er (Art Bauherr:in). Der Text wird danach geleert, damit es bei einem späteren Leeren
 *  des Kontakts nicht wieder passiert. Alles als Befehle im Protokoll. */
export async function bauherrZuordnen(db: Db, register: Modulregister): Promise<number> {
  const offen = (await db.query("select id, bauherr from o_projekt where not geloescht and coalesce(bauherr, '') <> '' and bauherrschaft is null")).rows as { id: string; bauherr: string }[];
  for (const p of offen) {
    const name = p.bauherr.replace(/\s+/g, ' ').trim();
    const da = (await db.query('select id from o_kontakt where not geloescht and lower(name) = lower($1) order by (art = \'bauherr\') desc limit 1', [name])).rows[0] as { id: string } | undefined;
    const kontakt = da?.id ?? festeKennung(`bauherr:${name.toLowerCase()}`);
    if (!da) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'kontakt', art: 'anlegen', objektId: kontakt, werte: { name, art: 'bauherr' } });
    await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: p.id, werte: { bauherrschaft: kontakt, bauherr: '' } });
  }
  return offen.length;
}

/** Ein Mensch = ein Benutzerkonto (05.12.2026): „kein Personalstatus“ stand früher am Eintrag unter Personal und steht jetzt am Konto;
 *  wer zum Personal gehört und noch keinen Eintrag unter Personal hat, bekommt ihn (wie beim Anlegen eines Kontos). */
export async function personalAbgleichen(db: Db, register: Modulregister): Promise<void> {
  const alt = (await db.query("select 1 from information_schema.columns where table_name = 'o_personal_person' and column_name = 'kein_personal'")).rowCount
    ? (await db.query(`select distinct p.benutzer from o_personal_person p join o_benutzer b on b.id::text = p.benutzer::text where p.kein_personal and not p.geloescht
      and not exists (select 1 from kern_befehl k where k.objekt = 'benutzer' and k.objekt_id = b.id and k.werte ? 'kein_personal')`)).rows : [];   // einmal: solange am Konto noch nie etwas dazu stand
  for (const z of alt) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'benutzer', art: 'aendern', objektId: String(z.benutzer), werte: { kein_personal: true } });
  const fehlt = (await db.query(`select b.id from o_benutzer b where not b.geloescht and not coalesce(b.kein_personal, false)
    and not exists (select 1 from o_personal_person p where p.benutzer::text = b.id::text and not p.geloescht)`)).rows;
  for (const z of fehlt) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'personal_person', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: String(z.id) } });
  // Vorgesetzt stand bis 07.12.2026 am Benutzerkonto, jetzt in der Personalakte – einmal hinübertragen
  const MERK = 'personal.vorgesetzt_in_akte';
  if (!(await db.query('select 1 from kern_meta where schluessel = $1', [MERK])).rowCount) {
    if ((await db.query("select 1 from information_schema.columns where table_name = 'o_benutzer' and column_name = 'vorgesetzt'")).rowCount) {
      const alt = (await db.query(`select p.id, b.vorgesetzt::text as v from o_benutzer b join o_personal_person p on p.benutzer::text = b.id::text and not p.geloescht
        where b.vorgesetzt is not null and p.vorgesetzt is null`)).rows as { id: string; v: string }[];
      for (const z of alt) await befehlAusfuehren(db, register, SYSTEM, { id: randomUUID(), objekt: 'personal_person', art: 'aendern', objektId: z.id, werte: { vorgesetzt: z.v } });
    }
    await db.query("insert into kern_meta (schluessel, wert) values ($1, 'ja') on conflict do nothing", [MERK]);
  }
}
