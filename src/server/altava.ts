// Übernahme der AVA aus der Datenbank des bisherigen Bauportals (Entscheidung 07.12.2026): LVs mit Positionen und Nachträgen,
// Angebote mit Preisen, Auftrag (Vergabe), Aufmaß und Rechnungen. Gelesen wird nur das Datenformat der alten Tabellen
// (ava_lv, ava_angebot, ava_aufmass, ava_rechnung) – kein Code. Jeder Eintrag trägt die Kennung seiner alten Zeile
// („altdb:lv:12“, „altdb:pos:12:a1b2c3“ …): die Übernahme lässt sich wiederholen und ergänzt, was neu dazukam; von Hand im
// neuen Bauportal Geändertes bleibt (Abgleich wie bei jeder Übernahme). Projekte und Kontakte kommen aus der Übernahme des
// Bautagebuchs (Kennungen „alt:projekt:…“, „alt:kontakt:…“) – die alte Datenbank teilt sich diese Tabellen mit ihm.
import type { PoolClient } from 'pg';
import type { Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen, altZahl, type AltLesen } from './altdb';
import { rechenweg } from '../kern/rechenweg';

type Alt = Record<string, unknown>;
/** Eine Zeile des alten LV (ava_lv.data.items) */
interface AltPos { id?: string; typ?: string; oz?: string; kurz?: string; lang?: string; menge?: unknown; einheit?: string; art?: string; kg?: unknown; ep_s?: unknown;
  nt?: string; nt_status?: string; nt_grund?: string; entf?: unknown; gb?: unknown; zu?: string[]; pdb?: string; lvl?: unknown; sp?: unknown; vb?: unknown }

const HERKUNFT = 'uebernahme';
const zahl = altZahl;
/** Positionsarten: alt N, E (Bedarf), A (Alternativ), P (Pauschal), S (Stundenlohn), Z (Zuschlag), T (Hinweis), V (Vorbemerkung) */
const ART: Record<string, string> = { N: 'normal', E: 'bedarf', A: 'alternativ', P: 'pauschal', S: 'stundenlohn', Z: 'zuschlag', T: 'hinweis', V: 'vorbemerkung' };
const LV_STAND: Record<string, string> = { entwurf: 'bearbeitung', versendet: 'versendet', angebote: 'angebote', vergeben: 'vergeben', abgerechnet: 'vergeben', aufgehoben: 'aufgehoben' };
const NT_STAND: Record<string, string> = { angemeldet: 'angemeldet', angeboten: 'angeboten', geprueft: 'geprueft', beauftragt: 'beauftragt', abgelehnt: 'abgelehnt', strittig: 'strittig' };
const klein = (t: unknown) => textVon(t).toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();

/** Kennungen des neuen Bauportals zu alten Kennungen und Katalogen (Projekt, Kontakt, Kostengruppe, Gewerk). */
export async function nachschlagen(c: PoolClient) {
  const je = async (sql: string) => new Map((await c.query(sql)).rows.map((r: { k: string; id: string }) => [String(r.k), String(r.id)]));
  const projekte = await je("select kennung as k, id from o_projekt where not geloescht and kennung like 'alt:projekt:%'");
  const kontakte = await je("select kennung as k, id from o_kontakt where not geloescht and kennung like 'alt:kontakt:%'");
  const kontaktNamen = await je('select lower(name) as k, id from o_kontakt where not geloescht');
  const kg = await je('select nummer as k, id from o_kostengruppe where not geloescht');
  const gewerke = (await c.query('select id, name, norm from o_gewerk where not geloescht')).rows as { id: string; name: string; norm: string }[];
  const gewerk = (t: unknown): string | null => {
    const k = klein(t); if (!k) return null;
    const g = gewerke.find((x) => klein(x.name) === k) ?? gewerke.find((x) => k.includes(klein(x.name)) || klein(x.name).includes(k)) ?? gewerke.find((x) => x.norm && k.includes(klein(x.norm)));
    return g?.id ?? null;
  };
  const kostengruppe = (t: unknown): string | null => { const n = /\d{3}/.exec(textVon(t))?.[0]; return n ? kg.get(n) ?? null : null; };
  const kontakt = (id: unknown, name?: unknown): string | null => (id != null && id !== '' ? kontakte.get(`alt:kontakt:${id}`) : undefined) ?? kontaktNamen.get(textVon(name).toLowerCase()) ?? null;
  return { projekt: (id: unknown) => projekte.get(`alt:projekt:${id}`) ?? null, kontakt, gewerk, kostengruppe };
}

export async function avaPlanen(lesen: AltLesen, c: PoolClient, register: import('../kern/modul').Modulregister) {
  const da = await altTabellen(lesen);
  const hinweise: string[] = [];
  const n = await nachschlagen(c);
  const lvs = da.has('ava_lv') ? await lesen<Alt>('select * from ava_lv order by id') : [];
  const angebote = da.has('ava_angebot') ? await lesen<Alt>('select * from ava_angebot order by id') : [];
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const lvE: Eintrag[] = [], posE: Eintrag[] = [], ntE: Eintrag[] = [], angE: Eintrag[] = [], preisE: Eintrag[] = [], zlE: Eintrag[] = [];
  let ohneProjekt = 0, ohneBieter = 0;
  const lvProjekt = new Map<string, string>(), auftragFirma = new Map<string, string>();
  for (const l of lvs) {
    const projekt = n.projekt(l.project_id);
    if (!projekt) { ohneProjekt++; continue; }
    const k = `altdb:lv:${l.id}`; lvProjekt.set(String(l.id), projekt);
    const d = jsonAus<{ items?: AltPos[]; vorbem?: unknown }>(l.data, {}), v = jsonAus<Alt>(l.vergabe, {});
    lvE.push({ kennung: k, werte: { projekt, nummer: textVon(l.nr), name: textVon(l.name) || `LV ${textVon(l.nr)}`.trim(), gewerk: n.gewerk(l.gewerk),
      status: LV_STAND[textVon(l.status)] ?? 'bearbeitung', archiviert: !!Number(l.archived ?? 0), vorbemerkungen: textVon(d.vorbem),
      ohne_lv: !!v.frei, auftragssumme: v.frei ? zahl(v.summe) : null } });
    // Zahlungen ohne Rechnung (wie bisher vergabe.zahlungen): brutto wie überwiesen, netto wie gerechnet
    for (const z of (Array.isArray(v.zahlungen) ? v.zahlungen : []) as Alt[]) if (z && textVon(z.id))
      zlE.push({ kennung: `altdb:zl:${l.id}:${textVon(z.id)}`, werte: () => ({ projekt, lv: a.ort.lv!.get(k)!, art: ['abschlag', 'voraus', 'teilschluss'].includes(textVon(z.art)) ? textVon(z.art) : 'abschlag',
        bezeichnung: [textVon(z.nr) && `Nr. ${textVon(z.nr)}`, textVon(z.bemerkung)].filter(Boolean).join(' · ') || 'Zahlung (übernommen)', datum: tagAus(z.datum) || null, brutto: zahl(z.brutto), netto: zahl(z.netto) }) });
    // Nachträge: je Nummer einer – der Stand aus der ersten Position, die ihn trägt
    const nts = new Map<string, AltPos>();
    for (const p of d.items ?? []) if (p.typ === 'pos' && textVon(p.nt) && !nts.has(textVon(p.nt))) nts.set(textVon(p.nt), p);
    for (const [nr, p] of nts) ntE.push({ kennung: `altdb:nt:${l.id}:${nr}`, werte: () => ({ projekt, lv: a.ort.lv!.get(k)!, nummer: nr, name: nr, stand: NT_STAND[textVon(p.nt_status)] ?? 'angemeldet', begruendung: textVon(p.nt_grund) }) });
    // Positionen in der Reihenfolge des alten LV; Zuschläge verweisen auf die neuen Kennungen ihrer Positionen
    (d.items ?? []).forEach((p, i) => {
      if (!p.id) return;
      const pk = `altdb:pos:${l.id}:${p.id}`, titel = p.typ === 'titel', art = titel ? 'titel' : p.vb ? 'vorbemerkung' : ART[textVon(p.art) || 'N'] ?? 'normal';
      posE.push({ kennung: pk, werte: () => ({ projekt, lv: a.ort.lv!.get(k)!, oz: textVon(p.oz), art, kurztext: textVon(p.kurz), langtext: textVon(p.lang),
        menge: titel || art === 'hinweis' || art === 'vorbemerkung' ? null : zahl(p.menge), einheit: textVon(p.einheit), ep: zahl(p.ep_s),
        kostengruppe: n.kostengruppe(p.kg), entfaellt: !!p.entf, mit_gp: !!p.gb, schwerpunkt: !!p.sp,
        katalog: textVon(p.pdb), reihe: i + 1,
        zuschlag_auf: (p.zu ?? []).map((z) => a.ort.lv_position?.get(`altdb:pos:${l.id}:${z}`)).filter(Boolean).join(','),
        nachtrag: textVon(p.nt) ? a.ort.nachtrag?.get(`altdb:nt:${l.id}:${textVon(p.nt)}`) ?? null : null }) });
    });
    // Angebote: je Bieter:in eins, mit den Preisen; der Auftrag ist das in der Vergabe gewählte – mit den Preisen der Vergabe
    const vergabePreise = jsonAus<Record<string, unknown>>(v.preise, {});
    const eigene = angebote.filter((x) => String(x.lv_id) === String(l.id));
    let beauftragtDa = false;
    for (const x of eigene) {
      const bieter = n.kontakt(x.contact_id, x.bieter);
      if (!bieter) { ohneBieter++; continue; }
      const ak = `altdb:angebot:${x.id}`, beauftragt = v.angebot_id != null && String(v.angebot_id) === String(x.id);
      if (beauftragt) { beauftragtDa = true; auftragFirma.set(String(l.id), bieter); }
      const ad = jsonAus<Alt>(x.daten, {});
      angE.push({ kennung: ak, werte: () => ({ projekt, lv: a.ort.lv!.get(k)!, bieter, eingang: tagAus(x.eingang), nachlass: zahl(x.nachlass) || null, nachlass_eur: zahl(x.nachlass_eur) || null,
        skonto: zahl(x.skonto) || null, skonto_tage: zahl(x.skonto_tage) || null, notiz: textVon(x.notiz), nummer: textVon(ad.nummer), angebot_vom: tagAus(ad.datum ?? ad.angebot_vom),
        beauftragt, auftragsdatum: beauftragt ? tagAus(v.datum) : '' }) });
      const preise = beauftragt && Object.keys(vergabePreise).length ? vergabePreise : jsonAus<Record<string, unknown>>(x.preise, {});
      for (const [pid, ep] of Object.entries(preise)) if (zahl(ep) !== null) preisE.push({ kennung: `altdb:preis:${x.id}:${pid}`,
        werte: () => ({ projekt, angebot: a.ort.angebot!.get(ak)!, position: a.ort.lv_position?.get(`altdb:pos:${l.id}:${pid}`) ?? null, ep: zahl(ep) }) });
    }
    // Auftrag ohne Angebot im alten Bauportal (Vergabe mit Preisen, aber ohne gewähltes Angebot): als beauftragtes Angebot
    if (!beauftragtDa && v.contact_id != null && (Object.keys(vergabePreise).length || v.frei)) {
      const bieter = n.kontakt(v.contact_id, v.bieter);
      if (bieter) {
        auftragFirma.set(String(l.id), bieter);
        const ak = `altdb:auftrag:${l.id}`;
        angE.push({ kennung: ak, werte: () => ({ projekt, lv: a.ort.lv!.get(k)!, bieter, beauftragt: true, auftragsdatum: tagAus(v.datum), nachlass: zahl(v.nachlass) || null, skonto: zahl(v.skonto) || null }) });
        for (const [pid, ep] of Object.entries(vergabePreise)) if (zahl(ep) !== null) preisE.push({ kennung: `altdb:auftragspreis:${l.id}:${pid}`,
          werte: () => ({ projekt, angebot: a.ort.angebot!.get(ak)!, position: a.ort.lv_position?.get(`altdb:pos:${l.id}:${pid}`) ?? null, ep: zahl(ep) }) });
      } else ohneBieter++;
    }
  }
  const gehoert = (p: string) => (k: string) => k.startsWith(p);
  await a.abgleichen('lv', lvE, gehoert('altdb:lv:'));
  await a.abgleichen('nachtrag', ntE, gehoert('altdb:nt:'));
  await a.abgleichen('zahlung', zlE, gehoert('altdb:zl:'));
  // erst alle Positionen bekanntmachen (Zuschläge verweisen auf spätere), dann vergleichen – abgleicher wertet Funktionen nach dem 1. Durchgang aus
  await a.abgleichen('lv_position', posE, gehoert('altdb:pos:'));
  await a.abgleichen('angebot', angE, (k) => k.startsWith('altdb:angebot:') || k.startsWith('altdb:auftrag:'));
  await a.abgleichen('angebot_preis', preisE.filter((p) => { const w = (p.werte as () => Werte)(); return !!w.position; }), (k) => k.startsWith('altdb:preis:') || k.startsWith('altdb:auftragspreis:'));
  await aufmassUndRechnungen(lesen, da, a, n, lvProjekt, auftragFirma, hinweise);
  if (ohneProjekt) hinweise.push(`${ohneProjekt} LVs gehören zu Projekten, die noch nicht übernommen sind – erst das Bautagebuch (Projekte) übernehmen, dann noch einmal.`);
  if (ohneBieter) hinweise.push(`${ohneBieter} Angebote ohne zugeordnete Firma in den Adressen wurden ausgelassen.`);
  return { je: a.je, hinweise, liste: a.liste, lvProjekt };
}

altBereich({ id: 'ava', titel: 'AVA (LVs, Angebote, Aufträge, Nachträge, Aufmaß, Rechnungen)', tabellen: ['ava_lv', 'ava_angebot', 'ava_aufmass', 'ava_rechnung'], planen: async (lesen, c, register) => { const r = await avaPlanen(lesen, c, register); return { je: r.je, hinweise: r.hinweise, liste: r.liste }; } });

/** Rechnungsarten: alt „regie“ heißt hier Stundenlohnrechnung */
const RE_ART: Record<string, string> = { abschlag: 'abschlag', schluss: 'schluss', nachtrag: 'nachtrag', regie: 'stundenlohn', sicherheit: 'sicherheit' };
/** Rechenweg einer alten Aufmaßzeile: jede war ein Beitrag zur Summe – hier also ein Zuwachs („+ …“). Die Formel nur, wenn sie die
 *  gespeicherte Menge ergibt, sonst die Menge selbst. */
function rechenwegAlt(formel: string, menge: number): string {
  const f = formel.replace(/^=/, '').trim(), s = f ? rechenweg(f).summe : null;
  if (f && s != null && Math.abs(s - menge) < 0.0005) return /^[-−–]/.test(f) ? f : `+ ${f}`;
  return menge < 0 ? `- ${String(-menge).replace('.', ',')}` : `+ ${String(menge).replace('.', ',')}`;
}

/** Aufmaß (ava_aufmass) und Rechnungen (ava_rechnung, Prüfdaten im JSON „data“) – nach den LVs und Positionen derselben Übernahme. */
async function aufmassUndRechnungen(lesen: AltLesen, da: Set<string>, a: ReturnType<typeof abgleicher>, n: Awaited<ReturnType<typeof nachschlagen>>,
  lvProjekt: Map<string, string>, auftragFirma: Map<string, string>, hinweise: string[]) {
  const reE: Eintrag[] = [], amE: Eintrag[] = [], mengeE: Eintrag[] = [], zeileE: Eintrag[] = [];
  const pos = (lv: unknown, p: unknown) => a.ort.lv_position?.get(`altdb:pos:${lv}:${p}`) ?? null;
  const lvVon = (lv: unknown) => a.ort.lv?.get(`altdb:lv:${lv}`) ?? null;
  let ohnePos = 0;
  for (const r of da.has('ava_rechnung') ? await lesen<Alt>('select * from ava_rechnung order by lv_id, nr, id') : []) {
    const projekt = lvProjekt.get(String(r.lv_id)); if (!projekt) continue;
    const d = jsonAus<Alt>(r.data, {}), art = RE_ART[textVon(r.art)] ?? 'abschlag', rk = `altdb:re:${r.id}`;
    const hand = d.hand && typeof d.hand === 'object' ? d.hand as Alt : null;
    reE.push({ kennung: rk, werte: () => ({ projekt, lv: lvVon(r.lv_id), firma: auftragFirma.get(String(r.lv_id)) ?? null, art, nummer: textVon(r.re_nr), bezeichnung: textVon(d.titel),
      lfd: String(r.nr ?? ''), datum: tagAus(r.datum), eingang: tagAus(r.eingang), betrag: art === 'sicherheit' ? zahl(d.betrag) : zahl(r.gefordert),
      geprueft: d.frei != null ? zahl(d.frei) : null, pruefweg: art === 'stundenlohn' || d.frei != null ? 'ohne' : 'rechenweg',
      einbehalt: d.einbehalt_hand ? zahl(d.einbehalt) : null, strafe: zahl(d.strafe), zahlbetrag_hand: hand ? zahl(hand.betrag) : null, hand_grund: hand ? textVon(hand.grund) : '',
      status: textVon(d.bezahlt) ? 'bezahlt' : textVon(r.status) === 'geprueft' ? 'geprueft' : 'offen', bezahlt_am: tagAus(d.bezahlt), gezahlt: zahl(d.gezahlt), notiz: textVon(r.notiz) }) });
    const fm = d.firma_mengen && typeof d.firma_mengen === 'object' ? d.firma_mengen as Alt : {};
    for (const [pid, m] of Object.entries(fm)) {
      if (zahl(m) === null) continue;
      if (!pos(r.lv_id, pid)) { ohnePos++; continue; }
      mengeE.push({ kennung: `altdb:remenge:${r.id}:${pid}`, werte: () => ({ projekt, rechnung: a.ort.rechnung!.get(rk)!, position: pos(r.lv_id, pid), menge: zahl(m) }) });
    }
    (Array.isArray(d.zeilen) ? d.zeilen as Alt[] : []).forEach((z, i) => zeileE.push({ kennung: `altdb:rezeile:${r.id}:${i}`,
      werte: () => ({ projekt, rechnung: a.ort.rechnung!.get(rk)!, text: textVon(z.text), menge: zahl(z.menge), einheit: textVon(z.einheit), ep: zahl(z.ep) }) }));
  }
  for (const m of da.has('ava_aufmass') ? await lesen<Alt>('select * from ava_aufmass order by lv_id, pos_id, id') : []) {
    const projekt = lvProjekt.get(String(m.lv_id)); if (!projekt) continue;
    if (!pos(m.lv_id, m.pos_id)) { ohnePos++; continue; }
    const menge = zahl(m.menge) ?? 0;
    amE.push({ kennung: `altdb:aufmass:${m.id}`, werte: () => ({ projekt, lv: lvVon(m.lv_id), position: pos(m.lv_id, m.pos_id),
      rechnung: m.rechnung_id != null ? a.ort.rechnung?.get(`altdb:re:${m.rechnung_id}`) ?? null : null, datum: textVon(m.datum).slice(0, 10), ort: textVon(m.ort),
      rechenweg: rechenwegAlt(textVon(m.formel), menge), quelle: 'eigen' }) });
  }
  await a.abgleichen('rechnung', reE, (k) => k.startsWith('altdb:re:'));
  await a.abgleichen('rechnungsmenge', mengeE, (k) => k.startsWith('altdb:remenge:'));
  await a.abgleichen('rechnungszeile', zeileE, (k) => k.startsWith('altdb:rezeile:'));
  await a.abgleichen('aufmass', amE, (k) => k.startsWith('altdb:aufmass:'));
  if (ohnePos) hinweise.push(`${ohnePos} Aufmaßzeilen bzw. Mengen der Firma gehören zu Positionen, die es im LV nicht mehr gibt – ausgelassen.`);
}
