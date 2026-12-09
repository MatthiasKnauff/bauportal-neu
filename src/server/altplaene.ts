// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026): Pläne – Einstellungen der Plannummerierung (bp_store „plaene“),
// je Projekt die Ordner ohne Pläne und die Gewerke von Hand („plaene:<Projekt>“) und die Planversandliste (Tabelle planversand).
// Gelesen wird nur das Datenformat der alten Tabellen – kein Code. Kennungen „altdb:planversand:12“, „altdb:plangewerk:<Projekt>|<Plan>“,
// „altdb:planprojekt:<Projekt>“: die Übernahme lässt sich wiederholen; von Hand Geändertes bleibt. Den Stand der Pläne (neuester
// PDF-Stand je Plan) liest die Ansicht Pläne selbst aus dem Projektordner – er wird nicht übernommen.
import type { Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { PLAN_EINSTELLUNG_ID } from '../module/dateien/beipackzettel';
import { PLAN_AB_WERK, planzeile, zeilenText } from '../module/dateien/planname';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen } from './altdb';
import { nachschlagen } from './altava';
import { benutzerVon, kopf, leer, zahl0 } from './altbuero';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const zuordnungText = (d: unknown) => (d && typeof d === 'object' && !Array.isArray(d) ? zeilenText(Object.fromEntries(Object.entries(d as Alt).map(([k, v]) => [k, textVon(v)]))) : '');

altBereich({ id: 'plaene', titel: 'Pläne: Einstellungen, Planordner, Gewerke von Hand, Planversandliste', tabellen: ['planversand', 'bp_store'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const store = async (muster: string) => (da.has('bp_store') ? await lesen<{ key: string; data: string }>('select key, data from bp_store where key like $1', [muster]) : []);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const liste = a.liste, je = a.je, hinweise: string[] = [];

  // Einstellungen: nur Felder, die hier noch leer sind (leer gilt ab Werk)
  const alt = jsonAus<Alt>((await store('plaene'))[0]?.data, {});
  const neu = (await c.query('select * from o_plan_einstellung where id = $1', [PLAN_EINSTELLUNG_ID])).rows[0] as Alt | undefined;
  // frei ist ein Feld, das leer ist oder noch die Vorgabe ab Werk hat (die Grundausstattung trägt sie ein) – von Hand Geändertes bleibt
  const abWerk: Werte = { stellen: PLAN_AB_WERK.stellen.join(', '), phasen: zeilenText(PLAN_AB_WERK.phasen), planarten: zeilenText(PLAN_AB_WERK.planarten),
    kennungen: zeilenText(PLAN_AB_WERK.kennungen), stichworte: zeilenText(PLAN_AB_WERK.stichworte), max_mb: PLAN_AB_WERK.maxMb };
  const frei = (k: string) => leer(neu?.[k]) || String(neu?.[k]) === String(abWerk[k]);
  const w: Werte = {};
  for (const k of ['phasen', 'planarten', 'kennungen', 'stichworte']) { const t = zuordnungText(alt[k]); if (t && frei(k) && t !== abWerk[k]) w[k] = t; }
  if (Array.isArray(alt.stellen) && alt.stellen.length && frei('stellen')) { const t = alt.stellen.map((x) => textVon(x)).join(', '); if (t !== abWerk.stellen) w.stellen = t; }
  if (alt.max_mb != null && Number(alt.max_mb) > 0 && frei('max_mb') && Number(alt.max_mb) !== abWerk.max_mb) w.max_mb = Number(alt.max_mb);
  je.plan_einstellung = zahl0();
  if (Object.keys(w).length && neu) { liste.push({ ...kopf(), objekt: 'plan_einstellung', art: 'aendern', objektId: PLAN_EINSTELLUNG_ID, werte: w }); je.plan_einstellung.geaendert++; }
  else je.plan_einstellung.unveraendert++;

  // je Projekt: Ordner ohne Pläne und Gewerke von Hand
  const projekte: Eintrag[] = [], gewerke: Eintrag[] = [];
  let ohneProjekt = 0;
  for (const x of await store('plaene:%')) {
    const pid = x.key.slice(7); if (!/^\d+$/.test(pid)) continue;   // „plaene:stand:…“ u. ä. nicht
    const projekt = n.projekt(pid); if (!projekt) { ohneProjekt++; continue; }
    const m = jsonAus<Alt>(x.data, {});
    if (Array.isArray(m.aus)) projekte.push({ kennung: `altdb:planprojekt:${pid}`, werte: { projekt, aus_eigen: true, aus: m.aus.map((p) => textVon(p)).filter(Boolean).join('\n') } });
    const z = m.zuordnung && typeof m.zuordnung === 'object' ? m.zuordnung as Alt : {};
    for (const [plan, gewerk] of Object.entries(z)) if (textVon(gewerk)) gewerke.push({ kennung: `altdb:plangewerk:${pid}|${plan}`, werte: { projekt, plan, gewerk: textVon(gewerk) } });
  }
  await a.abgleichen('plan_projekt', projekte, (k) => textVon(k).startsWith('altdb:planprojekt:'));
  await a.abgleichen('plan_gewerk', gewerke, (k) => textVon(k).startsWith('altdb:plangewerk:'));

  // Planversandliste: je Versand Empfänger:innen, Pläne (wie die Planzeile der Mail) und die Dateinamen (für „versendet“ in der Planliste)
  const versand: Eintrag[] = [];
  for (const v of da.has('planversand') ? await lesen<Alt>('select * from planversand order by id') : []) {
    const projekt = n.projekt(v.project_id); if (!projekt) { ohneProjekt++; continue; }
    const emp = jsonAus<unknown[]>(v.empfaenger, []), pl = jsonAus<Alt[]>(v.plaene, []);
    const empfaenger = (Array.isArray(emp) ? emp : []).map((e) => (e && typeof e === 'object' ? [textVon((e as Alt).name), textVon((e as Alt).email) && `<${textVon((e as Alt).email)}>`].filter(Boolean).join(' ') : textVon(e))).filter(Boolean).join(', ');
    const plaene = (Array.isArray(pl) ? pl : []).filter((p) => p && typeof p === 'object');
    versand.push({ kennung: `altdb:planversand:${v.id}`, werte: {
      projekt, datum: tagAus(v.datum), art: 'plaene', empfaenger: empfaenger.slice(0, 300), betreff: textVon(v.betreff),
      plaene: plaene.map((p) => planzeile({ name: textVon(p.name), pfad: textVon(p.pfad ?? p.name), nr: textVon(p.nr), index: textVon(p.index), titel: textVon(p.titel), kennung: textVon(p.kennung),
        cad: Array.isArray(p.cad) ? p.cad.map((x) => textVon(x)) : [] })).join('\n'),
      dateien: plaene.map((p) => textVon(p.name)).filter(Boolean).join('\n'), von: wer(null, v.absender) } });
  }
  await a.abgleichen('planversand', versand, (k) => textVon(k).startsWith('altdb:planversand:'));
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Einträge gehören zu Projekten, die hier (noch) nicht übernommen sind – erst Adressen und Projekte übernehmen, dann noch einmal.`);
  return { je, liste, hinweise };
} });
