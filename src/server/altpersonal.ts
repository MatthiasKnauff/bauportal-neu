// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026): Personal und Zeiten – Personalakte (personal_person mit den
// weiteren Angaben in „daten“), Fristen, Arbeitszeitmodelle (zeit_person), Tage (zeit_tag), Zeiten (zeit_eintrag) und Urlaubsanträge
// (zeit_antrag). Gelesen wird nur das Datenformat der alten Tabellen – kein Code. Kennungen „altdb:person:<Konto>“, „altdb:zeit:12“ …:
// wiederholbar, von Hand Geändertes bleibt. Personen findet die Übernahme über den Namen (wie die übrigen Bereiche); was es hier schon je
// Person gibt (Akte, Arbeitszeitmodell), wird weitergeführt statt doppelt angelegt.
// Steuer-ID, SV-Nummer und IBAN kommen wie beim Eintippen in den Geheimnisspeicher (nie in einen Eintrag), das Gehalt nur, wenn das alte
// Bauportal es als Feld führte („Gehalt als Feld“ – der Schalter zieht mit um). Nicht übernommen: die laufende Stoppuhr und die
// Meldungen zu Abwesenheiten.
import type { Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen } from './altdb';
import { nachschlagen } from './altava';
import { benutzerVon } from './altbuero';
import { ARTEN } from '../module/zeiten/rechnen';
import { GEHEIM, PERSONAL_EINSTELLUNG_ID } from '../module/personal/beipackzettel';
import { geheimnisLesen, geheimnisSetzen } from './ablage';
import { ALLES_GESEHEN } from './protokoll';
import type { Befehl } from '../kern/befehl';
import { randomUUID } from 'node:crypto';
import { SYSTEM, alsBenutzer } from './db';
import { vorgangAusfuehren } from './protokoll';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const zahl = (w: unknown): number | null => { if (w === null || w === undefined || w === '') return null; const n = Number(String(w).replace(',', '.')); return Number.isFinite(n) ? n : null; };
/** Arbeitstage alt „01234“ (0 = Montag) → hier „0,1,2,3,4“ */
const tageAus = (t: unknown) => [...textVon(t)].filter((x) => /[0-6]/.test(x)).join(',');
/** Pausen u. ä. alt als JSON-Text – hier ebenso; leer bleibt leer */
const jsonText = (t: unknown) => { const v = jsonAus<unknown>(t, null); return v == null || (Array.isArray(v) && !v.length) ? '' : JSON.stringify(v); };
const PERSON_DATEN = ['geburt', 'anschrift', 'tel_privat', 'mail_privat', 'personalnr', 'taetigkeit', 'vertragsart', 'befristet_bis', 'probezeit_bis', 'kuendigungsfrist',
  'austritt_grund', 'gehalt_ab', 'steuerklasse', 'krankenkasse', 'kontoinhaber', 'bic'];
const artVon = (art: unknown, notiz: unknown): Werte => {
  const t = textVon(art); if (!t) return { notiz: textVon(notiz) };
  return ARTEN.some(([w]) => w === t) ? { art: t, notiz: textVon(notiz) } : { art: 'sonst', notiz: [t, textVon(notiz)].filter(Boolean).join(' – ') };
};
const DATUM = new Set(['geburt', 'befristet_bis', 'probezeit_bis', 'gehalt_ab']);

altBereich({ id: 'personal', titel: 'Personal und Zeiten (Akte, Fristen, Arbeitszeitmodelle, Tage, Zeiten, Urlaubsanträge)',
  tabellen: ['personal_person', 'personal_frist', 'zeit_person', 'zeit_tag', 'zeit_eintrag', 'zeit_antrag'], planen: async (lesen, _c, register, db) => {
  // Tage, Zeiten und Urlaubsanträge gehören der Person (eigenFeld): gelesen und angelegt werden sie als System – wie die Darstellung je
  // Person bei der Übernahme der Benutzer; Akte, Fristen und Arbeitszeitmodelle gehen den üblichen Weg (Büroleitung).
  return alsBenutzer(db, SYSTEM, async (c) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alle = async (t: string, sql = `select * from ${t}`) => (da.has(t) ? await lesen<Alt>(sql) : []);
  const ohne = new Set<string>();
  const person = (nr: unknown) => { const id = wer(nr); if (!id) ohne.add(String(nr)); return id; };
  // was es je Person schon gibt, wird weitergeführt (eine Akte, ein Arbeitszeitmodell je Person)
  const jePerson = (e: { werte: Werte }, vorhanden: Record<string, unknown>[]) => vorhanden.find((x) => x.benutzer === e.werte.benutzer);

  // „Gehalt als Feld“ (alt settings personal_gehalt_feld): nur dann steht ein Gehalt in der Akte – sonst liegt es als Dokument in der Akte
  const S = new Map((da.has('settings') ? await lesen<{ key: string; value: string }>("select key, value from settings where key like 'personal\\_%'") : []).map((x) => [x.key, textVon(x.value)]));
  const gehaltFeld = S.get('personal_gehalt_feld') === '1';
  const einst = (await c.query('select * from o_personal_einstellung where id = $1', [PERSONAL_EINSTELLUNG_ID])).rows[0] as Alt | undefined;
  const ew: Werte = {};
  if (gehaltFeld && !einst?.gehalt_feld) ew.gehalt_feld = true;
  for (const [alt, neu] of [['personal_ag_pct', 'ag_pct'], ['personal_ausfall_pct', 'ausfall_pct'], ['personal_feiertage', 'feiertage'], ['personal_frist_jahre', 'frist_jahre']] as const)
    if (zahl(S.get(alt)) !== null && (einst?.[neu] == null || einst[neu] === '')) ew[neu] = zahl(S.get(alt));
  const vorab: Befehl[] = einst && Object.keys(ew).length ? [{ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: HERKUNFT, objekt: 'personal_einstellung', art: 'aendern', objektId: PERSONAL_EINSTELLUNG_ID, werte: ew }] : [];
  const geheim: [string, string, string][] = [];   // [Konto alt, Feld, Wert] – nach der Übernahme in den Geheimnisspeicher

  // Vorgesetzte:r stand im alten Bauportal am Konto (users.vorgesetzter) – hier in der Akte
  const users = new Map((await alle('users')).map((u) => [String(u.id), u]));
  const akte: Eintrag[] = [];
  for (const p of await alle('personal_person')) {
    if (!Number(p.personal ?? 1)) continue;   // ohne Personalstatus (z. B. „admin“, Externe)
    const benutzer = person(p.user_id); if (!benutzer) continue;
    const d = jsonAus<Alt>(p.daten, {}), u = users.get(String(p.user_id)), w: Werte = { benutzer, eintritt: tagAus(p.eintritt), austritt: tagAus(p.austritt),
      tel_privat: textVon(p.telefon), notfall: textVon(p.notfall), gehalt: gehaltFeld ? zahl(String(p.gehalt ?? '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '')) : null,
      notiz: textVon(p.notiz), akte_geloescht: tagAus(p.akte_geloescht), vorgesetzt: u?.vorgesetzter != null ? wer(u.vorgesetzter) : null };
    for (const k of PERSON_DATEN) if (textVon(d[k])) w[k] = DATUM.has(k) ? tagAus(d[k]) : textVon(d[k]);
    if (!w.tel_privat && textVon(d.tel_privat)) w.tel_privat = textVon(d.tel_privat);
    if (!gehaltFeld) delete w.gehalt_ab;
    for (const [f] of GEHEIM) if (textVon(d[f]) && !textVon(d[f]).startsWith('••')) geheim.push([benutzer, f, textVon(d[f]).slice(0, 60)]);
    akte.push({ kennung: `altdb:person:${p.user_id}`, werte: w });
  }
  await a.abgleichen('personal_person', akte, (k) => k.startsWith('altdb:person:'), jePerson);

  const fristen: Eintrag[] = [];
  for (const f of await alle('personal_frist', 'select * from personal_frist order by id')) {
    const benutzer = person(f.user_id); if (!benutzer || !textVon(f.titel) || !tagAus(f.bis)) continue;
    fristen.push({ kennung: `altdb:frist:${f.id}`, werte: { benutzer, titel: textVon(f.titel), bis: tagAus(f.bis), intervall: zahl(f.intervall) ?? 0, vorab: zahl(f.vorab) ?? 30, notiz: textVon(f.notiz) } });
  }
  await a.abgleichen('personal_frist', fristen, (k) => k.startsWith('altdb:frist:'));

  // Arbeitszeitmodell: der Resturlaub stand im alten Bauportal in der Akte
  const uebertrag = new Map((await alle('personal_person')).map((p) => [String(p.user_id), zahl(jsonAus<Alt>(p.daten, {}).urlaub_uebertrag)]));
  const modelle: Eintrag[] = [];
  for (const z of await alle('zeit_person')) {
    const benutzer = person(z.user_id); if (!benutzer) continue;
    modelle.push({ kennung: `altdb:zeitperson:${z.user_id}`, werte: { benutzer, soll_woche: zahl(z.soll_woche), tage: tageAus(z.tage), arbeitszeit: textVon(z.arbeitszeit),
      urlaub: zahl(z.urlaub), uebertrag: uebertrag.get(String(z.user_id)) ?? null, saldo_start: zahl(z.saldo_start) ?? 0, ab: tagAus(z.ab), aus: !!Number(z.aus ?? 0), satz: zahl(z.satz) } });
  }
  await a.abgleichen('zeit_person', modelle, (k) => k.startsWith('altdb:zeitperson:'), jePerson);

  const tage: Eintrag[] = [];
  for (const t of await alle('zeit_tag', 'select * from zeit_tag order by user_id, tag')) {
    const benutzer = person(t.user_id); if (!benutzer || !tagAus(t.tag)) continue;
    tage.push({ kennung: `altdb:zeittag:${t.user_id}:${tagAus(t.tag)}`, werte: { benutzer, tag: tagAus(t.tag), kommen: textVon(t.kommen), gehen: textVon(t.gehen), pause: zahl(t.pause),
      pausen: jsonText(t.pausen), abw: textVon(t.abw), notiz: textVon(t.notiz), bestaetigt: textVon(t.bestaetigt), verworfen: jsonText(t.ignor) } });
  }
  await a.abgleichen('zeit_tag', tage, (k) => k.startsWith('altdb:zeittag:'));

  const zeiten: Eintrag[] = [];
  for (const z of await alle('zeit_eintrag', 'select * from zeit_eintrag order by id')) {
    const benutzer = person(z.user_id); if (!benutzer || !tagAus(z.tag) || !textVon(z.von) || !textVon(z.bis)) continue;
    const quelle = ['hand', 'puls', 'vorort', 'fahrt'].includes(textVon(z.quelle)) ? textVon(z.quelle) : 'hand';
    zeiten.push({ kennung: `altdb:zeit:${z.id}`, werte: { benutzer, tag: tagAus(z.tag), von: textVon(z.von), bis: textVon(z.bis), projekt: z.project_id != null ? n.projekt(z.project_id) : null,
      // eigene Tätigkeiten des alten Büros gibt es hier nicht als Wahl: „Sonstiges“, der alte Name vorn in der Notiz
      ...artVon(z.art, z.notiz), quelle, km: zahl(jsonAus<Alt>(z.fahrt, {}).km) } });
  }
  await a.abgleichen('zeit_eintrag', zeiten, (k) => k.startsWith('altdb:zeit:'));

  const antraege: Eintrag[] = [];
  for (const z of await alle('zeit_antrag', 'select * from zeit_antrag order by id')) {
    const benutzer = person(z.user_id); if (!benutzer || !tagAus(z.von) || !tagAus(z.bis)) continue;
    antraege.push({ kennung: `altdb:antrag:${z.id}`, werte: { benutzer, von: tagAus(z.von), bis: tagAus(z.bis), art: textVon(z.art) || 'urlaub', tage: zahl(z.tage), notiz: textVon(z.notiz),
      vertretung: textVon(z.vertretung), status: textVon(z.status) || 'offen', antwort: textVon(z.antwort), entschieden_von: textVon(z.entschieden_von), entschieden: textVon(z.entschieden),
      rueckzug: !!textVon(z.rueckzug) } });
  }
  await a.abgleichen('zeit_antrag', antraege, (k) => k.startsWith('altdb:antrag:'));

  const hinweise: string[] = [];
  if (geheim.length) hinweise.push(`${geheim.length} geschützte Angaben (Steuer-ID, SV-Nummer, IBAN) kommen verschlüsselt in den Geheimnisspeicher – was hier schon eingetragen ist, bleibt.`);
  if (ohne.size) hinweise.push(`${ohne.size} Konten des alten Bauportals gibt es hier nicht (z. B. „admin“) – ihre Einträge sind ausgelassen. Erst die Benutzer übernehmen, dann noch einmal.`);
  const EIGEN = new Set(['zeit_tag', 'zeit_eintrag', 'zeit_antrag']), eigen = a.liste.filter((b) => EIGEN.has(b.objekt));
  return { je: a.je, liste: [...vorab, ...a.liste.filter((b) => !EIGEN.has(b.objekt))], hinweise,
    danach: async () => {
      if (eigen.length) await vorgangAusfuehren(db, register, SYSTEM, eigen);
      for (const [uid, f, w] of geheim) if (!(await geheimnisLesen(db, `personal:${uid}:${f}`))) await geheimnisSetzen(db, `personal:${uid}:${f}`, w);
    } };
  });
} });
