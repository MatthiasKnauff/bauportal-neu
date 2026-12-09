// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026): Honorar – Aufträge mit Ablauf je Stufe (honorar_auftrag.ablauf),
// Versionen (je Auftrag oder je Projekt, bp_store „honorar:modus:<Projekt>“), Rechnungen, Nebenkosten, Fachplaner mit ihren Rechnungen und
// die Überschläge. Gelesen wird nur das Datenformat der alten Tabellen – kein Code. Kennungen „altdb:hauftrag:12“ …: wiederholbar, von
// Hand Geändertes bleibt. Die PDFs (Verträge, Fachplaner-Rechnungen) liegen wie bisher in der Ablage des Projekts.
import type { Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { VERSION_FELDER } from '../module/honorar/beipackzettel';
import { ARTEN, STATUS } from '../module/honorar/rechnen';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen } from './altdb';
import { nachschlagen } from './altava';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const zahl = (w: unknown): number | null => { if (w === null || w === undefined || w === '') return null; const n = Number(String(w).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const json = (w: unknown) => { const v = jsonAus<unknown>(w, null); return v == null ? '' : JSON.stringify(v); };
const in_ = (w: unknown, l: [string, string][], sonst: string) => (l.some(([k]) => k === textVon(w)) ? textVon(w) : sonst);
const ja = (w: unknown) => w === true || w === 1 || w === '1' || w === 'true';

altBereich({ id: 'honorar', titel: 'Honorar (Aufträge, Versionen, Rechnungen, Nebenkosten, Fachplaner, Überschläge)',
  tabellen: ['honorar_auftrag', 'honorar_version', 'honorar_rechnung', 'honorar_nk', 'honorar_fremd', 'honorar_fremd_re', 'honorar_ueberschlag'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const alle = async (t: string) => (da.has(t) ? await lesen<Alt>(`select * from ${t} order by id`) : []);
  let ohneProjekt = 0;

  // Werte eines Auftrags (auch für den Stand einer Version): Nebenkosten alt {art, p}, Auftraggeber:in alt als Name
  const grundlagen = (x: Alt): Werte => {
    const nk = jsonAus<Alt>(x.nk, {});
    return { art: in_(x.art, ARTEN, 'hoai'), kosten: zahl(x.kosten), kosten_info: textVon(x.kosten_info), zone: String(zahl(x.zone) ?? 3), satz: zahl(x.satz), umbau: zahl(x.umbau),
      pauschal: zahl(x.pauschal), satz_h: zahl(x.satz_h), einheit: zahl(x.einheit), nk_art: nk.art === 'aufwand' ? 'aufwand' : 'pauschal', nk_p: zahl(nk.p ?? 5),
      lph: json(x.lph), notiz: textVon(x.notiz), auftraggeber: textVon(x.auftraggeber) ? n.kontakt(null, x.auftraggeber) : null };
  };

  const auftraege: Eintrag[] = [], projektVon = new Map<string, string>();
  for (const x of await alle('honorar_auftrag')) {
    const projekt = n.projekt(x.project_id); if (!projekt) { ohneProjekt++; continue; }
    projektVon.set(String(x.id), projekt);
    const ab = jsonAus<Record<string, Alt>>(x.ablauf, {}), s = (st: string, k: string) => textVon(ab[st]?.[k]);
    const w: Werte = { projekt, name: textVon(x.name) || 'Auftrag', status: in_(x.status, STATUS, 'angebot'), datum: tagAus(x.datum), ...grundlagen(x),
      anfrage_von: s('anfrage', 'von'), anfrage_datum: tagAus(s('anfrage', 'datum')), anfrage_weg: s('anfrage', 'weg'), anfrage_leistung: s('anfrage', 'leistung'),
      angebot_gesendet: tagAus(s('angebot', 'gesendet')), angebot_bindefrist: tagAus(s('angebot', 'bindefrist')), angebot_nachfassen: tagAus(s('angebot', 'nachfassen')),
      auftrag_datum: tagAus(s('auftrag', 'datum')), auftrag_durch: s('auftrag', 'durch'), auftrag_umfang: s('auftrag', 'umfang'),
      vertrag_datum: tagAus(s('vertrag', 'datum')), vertrag_bh: ja(ab.vertrag?.bh), vertrag_buero: ja(ab.vertrag?.buero), vertrag_ablage: s('vertrag', 'ablage'),
      vertrag_termine: s('vertrag', 'termine'), vertrag_besonderes: s('vertrag', 'besonderes'), vertrag_ort: s('vertrag', 'ort'), vertrag_vorzeitig: ja(ab.vertrag?.vorzeitig),
      abrechnung_notiz: s('abrechnung', 'notiz') };
    if (s('anfrage', 'notiz')) w.notiz = [textVon(w.notiz), s('anfrage', 'notiz')].filter(Boolean).join('\n');
    // Auswahlfelder: Unbekanntes fällt weg (statt die ganze Übernahme abzulehnen)
    for (const [k, l] of [['anfrage_weg', ['mail', 'telefon', 'persoenlich', 'brief']], ['auftrag_durch', ['schreiben', 'mail', 'muendlich', 'vertrag']], ['vertrag_ort', ['buero', 'ausserhalb', 'fern']]] as const)
      if (!(l as readonly string[]).includes(String(w[k]))) delete w[k];
    auftraege.push({ kennung: `altdb:hauftrag:${x.id}`, werte: w });
  }
  await a.abgleichen('honorar_auftrag', auftraege, (k) => k.startsWith('altdb:hauftrag:'));
  const auftrag = (id: unknown) => a.ort.honorar_auftrag?.get(`altdb:hauftrag:${id}`) ?? null;

  // Versionen: je Auftrag eine Zeile; eine Version des Projekts ist je Auftrag eine Zeile mit derselben Gruppe
  const versionen: Eintrag[] = [];
  for (const v of await alle('honorar_version')) {
    const staende = jsonAus<unknown>(v.daten, []), liste = (Array.isArray(staende) ? staende : [staende]).filter((x) => x && typeof x === 'object') as Alt[];
    for (const st of liste) {
      const aid = st.id ?? v.auftrag_id, projekt = projektVon.get(String(aid)); if (!projekt || !auftrag(aid)) continue;
      const g = grundlagen(st), stand = Object.fromEntries(VERSION_FELDER.map((k) => [k, g[k] ?? null]));
      versionen.push({ kennung: `altdb:hversion:${v.id}:${aid}`, werte: () => ({ projekt, auftrag: auftrag(aid), name: textVon(v.name) || 'Version', datum: tagAus(v.erstellt), gilt: ja(v.gilt),
        stand: JSON.stringify(stand), auftraggeber: g.auftraggeber ?? null, gruppe: v.auftrag_id == null ? `altdb:${v.id}` : '' }) });
    }
  }
  await a.abgleichen('honorar_version', versionen, (k) => k.startsWith('altdb:hversion:'));

  // je Projekt umgestellt auf „Versionen je Projekt“
  const modus: Eintrag[] = [];
  for (const x of da.has('bp_store') ? await lesen<{ key: string; data: string }>("select key, data from bp_store where key like 'honorar:modus:%'") : []) {
    const projekt = n.projekt(x.key.slice(14)), m = textVon(jsonAus<unknown>(x.data, x.data));
    if (projekt && (m === 'projekt' || m === 'auftrag')) modus.push({ kennung: `altdb:hprojekt:${x.key.slice(14)}`, werte: { projekt, versionen: m } });
  }
  await a.abgleichen('honorar_projekt', modus, (k) => k.startsWith('altdb:hprojekt:'));

  const rechnungen: Eintrag[] = [];
  for (const r of await alle('honorar_rechnung')) {
    const projekt = projektVon.get(String(r.auftrag_id)); if (!projekt) continue;
    rechnungen.push({ kennung: `altdb:hre:${r.id}`, werte: () => ({ projekt, auftrag: auftrag(r.auftrag_id), art: textVon(r.art) === 'schluss' ? 'schluss' : 'abschlag', nr: textVon(r.nr), datum: tagAus(r.datum),
      status: ['entwurf', 'gestellt', 'bezahlt', 'storniert'].includes(textVon(r.status)) ? textVon(r.status) : 'entwurf', empfaenger: textVon(r.empfaenger) ? n.kontakt(null, r.empfaenger) : null,
      anteil: zahl(r.anteil), betrag: zahl(r.betrag), mwst: zahl(r.mwst), brutto: zahl(r.brutto), text: textVon(r.text), bezahlt_am: tagAus(r.bezahlt_am), bezahlt: zahl(r.bezahlt), stand: json(r.stand) }) });
  }
  await a.abgleichen('honorar_rechnung', rechnungen, (k) => k.startsWith('altdb:hre:'));

  const nk: Eintrag[] = [];
  for (const x of await alle('honorar_nk')) {
    const projekt = projektVon.get(String(x.auftrag_id)); if (!projekt) continue;
    nk.push({ kennung: `altdb:hnk:${x.id}`, werte: () => ({ projekt, auftrag: auftrag(x.auftrag_id), datum: tagAus(x.datum), art: ['plot', 'fahrt'].includes(textVon(x.art)) ? textVon(x.art) : 'sonst',
      text: textVon(x.text), betrag: zahl(x.betrag) }) });
  }
  await a.abgleichen('honorar_nk', nk, (k) => k.startsWith('altdb:hnk:'));

  const fremd: Eintrag[] = [], fremdProjekt = new Map<string, string>();
  for (const f of await alle('honorar_fremd')) {
    const projekt = projektVon.get(String(f.auftrag_id)); if (!projekt) continue;
    fremdProjekt.set(String(f.id), projekt);
    fremd.push({ kennung: `altdb:hfremd:${f.id}`, werte: () => ({ projekt, auftrag: auftrag(f.auftrag_id), leistung: textVon(f.leistung).slice(0, 60) || 'Fachplanung', kontakt: n.kontakt(f.contact_id, f.firma),
      beauftragt: textVon(f.beauftragt) === 'bauherr' ? 'bauherr' : 'buero', auftrag_netto: zahl(f.auftrag_netto), vertrag: textVon(f.vertrag),
      weiter: ['zuschlag', 'durch', 'keine'].includes(textVon(f.weiter)) ? textVon(f.weiter) : 'zuschlag', zuschlag_p: zahl(f.zuschlag_p), notiz: textVon(f.notiz) }) });
  }
  await a.abgleichen('honorar_fremd', fremd, (k) => k.startsWith('altdb:hfremd:'));
  const fremdRe: Eintrag[] = [];
  for (const r of await alle('honorar_fremd_re')) {
    const projekt = fremdProjekt.get(String(r.fremd_id)); if (!projekt) continue;
    fremdRe.push({ kennung: `altdb:hfremdre:${r.id}`, werte: () => ({ projekt, fremd: a.ort.honorar_fremd!.get(`altdb:hfremd:${r.fremd_id}`)!, nr: textVon(r.nr), datum: tagAus(r.datum), netto: zahl(r.netto),
      status: ['eingang', 'geprueft', 'freigegeben', 'bezahlt', 'abgelehnt'].includes(textVon(r.status)) ? textVon(r.status) : 'eingang', weiter: r.weiter !== false,
      re: r.re_id != null ? a.ort.honorar_rechnung?.get(`altdb:hre:${r.re_id}`) ?? null : null, notiz: textVon(r.notiz) }) });
  }
  await a.abgleichen('honorar_fremd_re', fremdRe, (k) => k.startsWith('altdb:hfremdre:'));

  const ueberschlaege: Eintrag[] = (await alle('honorar_ueberschlag')).filter((u) => textVon(u.wofuer)).map((u) => ({ kennung: `altdb:hueber:${u.id}`, werte: {
    wofuer: textVon(u.wofuer), kosten: zahl(u.kosten), zone: String(zahl(u.zone) ?? 3), satz: zahl(u.satz), umbau: zahl(u.umbau), nk_p: zahl(u.nk), datum: tagAus(u.erstellt) } }));
  await a.abgleichen('honorar_ueberschlag', ueberschlaege, (k) => k.startsWith('altdb:hueber:'));

  const hinweise: string[] = [];
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Aufträge gehören zu Projekten, die hier (noch) nicht übernommen sind – erst Adressen und Projekte übernehmen, dann noch einmal.`);
  return { je: a.je, liste: a.liste, hinweise };
} });
