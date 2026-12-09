// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026): Bauanträge – je alter Antrag eine Version des Bereichs
// Bauantrag mit dem Antrag selbst (Angaben aus „daten“, soweit es sie hier als Feld gibt), den Bauvorlagen („bauvorlagen“: Stand,
// Nachreichen, von Hand zugeordnete Dateien) und den Einreichungen („daten._einreichungen“). Gelesen wird nur das Datenformat der alten
// Tabellen – kein Code. Was der Antrag aus Projekt, Adressen und Büro holt (Beteiligte, Grundstück), kommt mit deren Übernahme.
// Kennungen „altdb:bauantrag:12“ …: wiederholbar, von Hand Geändertes bleibt. Die hochgeladenen Unterlagen und Vordrucke (PDF in der
// alten Datenbank) übernimmt das nicht – die Vordrucke holt das Bauportal selbst neu von der Seite des Landes.
import type { Feld, Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen } from './altdb';
import { nachschlagen } from './altava';
import { benutzerVon } from './altbuero';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
const LAENDER: Record<string, string> = { BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg', HB: 'Bremen', HH: 'Hamburg', HE: 'Hessen',
  MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen', NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt',
  SH: 'Schleswig-Holstein', TH: 'Thüringen' };
const STAND: Record<string, string> = { entwurf: 'entwurf', eingereicht: 'eingereicht', genehmigt: 'genehmigt', abgelehnt: 'abgelehnt', zurueckgenommen: 'zurueckgenommen' };

/** Ein Wert für ein Feld des neuen Modells – passt er nicht (z. B. eine Wahl, die es hier nicht gibt), fällt er weg statt die Übernahme abzulehnen. */
function passend(f: Feld, v: unknown): unknown {
  if (v == null || v === '') return undefined;
  switch (f.art) {
    case 'zahl': { const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : undefined; }
    case 'ja_nein': return v === true || v === 1 || v === '1' || v === 'true' || v === 'ja';
    case 'datum': return tagAus(v) || undefined;
    case 'auswahl': return f.optionen?.some((o) => o.wert === textVon(v)) || (f.eigeneWerte && textVon(v).length <= 60) ? textVon(v) : undefined;
    case 'text': case 'langtext': return typeof v === 'object' ? JSON.stringify(v) : textVon(v);
    default: return undefined;   // Verweise u. ä. nicht aus dem alten Format
  }
}

altBereich({ id: 'bauantrag', titel: 'Bauanträge (Anträge als Versionen, Bauvorlagen, Einreichungen)', tabellen: ['bauantrag'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c), wer = await benutzerVon(lesen, c, da);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const m = register.modell('bauantrag')!, bv = register.modell('bauvorlage')!;
  const SELBST = new Set(['projekt', 'version', 'kennung', 'bundesland', 'stand', 'verfahren', 'bezug', 'ursprung', 'aenderung', 'entwurf']);
  const alt = da.has('bauantrag') ? await lesen<Alt>('select * from bauantrag order by project_id, id') : [];
  const versionen: Eintrag[] = [], antraege: Eintrag[] = [], vorlagen: Eintrag[] = [], einreichungen: Eintrag[] = [];
  let ohneProjekt = 0;
  for (const x of alt) {
    const projekt = n.projekt(x.project_id); if (!projekt) { ohneProjekt++; continue; }
    const vk = `altdb:bauantrag:${x.id}`, d = jsonAus<Alt>(x.daten, {}), v = jsonAus<Alt>(d._version, {});
    versionen.push({ kennung: `altdb:bauantragversion:${x.id}`, werte: { projekt, bereich: 'bauantrag', name: textVon(x.name) || 'Bauantrag', notiz: '' } });   // welcher gilt, regelt das Bauportal (je Bereich genau einer)
    const version = () => a.ort.version!.get(`altdb:bauantragversion:${x.id}`)!;
    const w: Werte = {};
    for (const f of m.felder) if (!SELBST.has(f.name) && f.name in d) { const p = passend(f, d[f.name]); if (p !== undefined) w[f.name] = p as never; }
    const bezug = ['aenderung', 'ergaenzung'].includes(textVon(v.bezug)) ? textVon(v.bezug) : 'neu';
    antraege.push({ kennung: vk, werte: () => ({ ...w, projekt, version: version(), verfahren: (passend(m.felder.find((f) => f.name === 'verfahren')!, x.verfahren) as string | undefined) ?? 'baugenehmigung',
      bundesland: LAENDER[textVon(x.land)] ?? '', stand: STAND[textVon(x.status)] ?? 'entwurf', bezug, aenderung: bezug === 'aenderung' ? textVon(v.aenderung) : '',
      ursprung: v.ursprung != null ? a.ort.version?.get(`altdb:bauantragversion:${v.ursprung}`) ?? null : null, entwurf: d.ev_benutzer != null ? wer(d.ev_benutzer) : null }) });
    // Bauvorlagen: nur die mit einem Stand oder Dateien von Hand – ohne Eintrag erkennt das Bauportal sie wie bisher an den Dateien
    const schluessel = new Set(bv.felder.find((f) => f.name === 'schluessel')!.optionen!.map((o) => o.wert));
    for (const [k, g] of Object.entries(jsonAus<Record<string, Alt>>(x.bauvorlagen, {}))) {
      if (!schluessel.has(k) || !g || typeof g !== 'object') continue;
      const extra = Array.isArray(g.extra) ? (g.extra as Alt[]).map((e) => textVon(e.pfad)).filter(Boolean) : [];
      const stand = ['da', 'offen', 'nachgereicht', 'entfaellt'].includes(textVon(g.status)) ? textVon(g.status) : '';
      if (!stand && !extra.length && !textVon(g.notiz)) continue;
      vorlagen.push({ kennung: `altdb:bauvorlage:${x.id}:${k}`, werte: () => ({ projekt, version: version(), schluessel: k, ...(stand ? { stand } : {}), dateien: extra.join('\n'), notiz: textVon(g.notiz),
        liefert: n.kontakt(g.liefert_kid, g.liefert), bis: tagAus(g.bis), vorlauf: g.vorlauf != null && g.vorlauf !== '' ? Number(g.vorlauf) || null : null }) });
    }
    (Array.isArray(d._einreichungen) ? d._einreichungen as Alt[] : []).forEach((e, i) => {
      if (!tagAus(e.datum)) return;
      einreichungen.push({ kennung: `altdb:einreichung:${x.id}:${i}`, werte: () => ({ projekt, version: version(), weg: ['papier', 'bauportal', 'email'].includes(textVon(e.weg)) ? textVon(e.weg) : 'papier',
        datum: tagAus(e.datum), aktenzeichen: textVon(e.aktenzeichen), notiz: textVon(e.notiz), von: wer(null, e.von) }) });
    });
  }
  await a.abgleichen('version', versionen, (k) => k.startsWith('altdb:bauantragversion:'));
  await a.abgleichen('bauantrag', antraege, (k) => k.startsWith('altdb:bauantrag:'));
  await a.abgleichen('bauvorlage', vorlagen, (k) => k.startsWith('altdb:bauvorlage:'));
  await a.abgleichen('einreichung', einreichungen, (k) => k.startsWith('altdb:einreichung:'));
  const hinweise = ['Hochgeladene Unterlagen und Vordrucke des alten Bauportals werden nicht übernommen – die Vordrucke holt das Bauportal neu von der Seite des Landes, Unterlagen liegen im Projektordner.'];
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Anträge gehören zu Projekten, die hier (noch) nicht übernommen sind – erst Adressen und Projekte übernehmen, dann noch einmal.`);
  return { je: a.je, liste: a.liste, hinweise };
} });
