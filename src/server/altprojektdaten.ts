// Übernahme aus der Datenbank des bisherigen Bauportals (Umzug 10.12.2026): Projektdaten – was die App „Projektdaten“ je Projekt führte
// (bp_store „projektdaten:<Projekt>“): Bauherrschaft und Vertretung, Grundstück, Genehmigung, Termine … an das Projekt, die Beteiligten
// (Objektplanung, Tragwerk, SiGeKo, Bauleitung, Nachweise, Baustelle …) als Projektbeteiligte. Die Projekte selbst (Name, Anschrift,
// Ordner) kommen mit dem Bautagebuch. Gelesen wird nur das Datenformat – kein Code. Nur Felder, die hier noch leer sind oder aus der
// Übernahme stammen, werden gesetzt: von Hand Geändertes bleibt.
import type { Feld, Werte } from '../kern/modell';
import { jsonAus, textVon, tagAus } from '../kern/werttext';
import { abgleicher, type Eintrag } from './uebernahme';
import { altBereich, altTabellen } from './altdb';
import { nachschlagen } from './altava';
import { benutzerVon } from './altbuero';

type Alt = Record<string, unknown>;
const HERKUNFT = 'uebernahme';
/** Felder mit anderem Namen als im alten Bauportal */
const UMBENANNT: Record<string, string> = { bauherr: 'bauherrschaft', budget: 'kostenrahmen', gs_flaeche: 'flaeche' };
/** Beteiligte (alt je Rolle ein Kontakt am Projekt) – hier Projektbeteiligte mit der Rolle als Aufgabe */
const ROLLEN: Record<string, string> = { baustelle: 'Baustelle', projektsteuerung: 'Projektsteuerung', objektplanung: 'Objektplanung / Architekt:in', tragwerk: 'Tragwerksplanung',
  sigeko: 'SiGeKo', bauleitung: 'Bauleiter:in (nach Landesbauordnung)', nw_waerme: 'Wärmeschutz- / Energienachweis', nw_schall: 'Schallschutznachweis', nw_brand: 'Brandschutznachweis' };

function passend(f: Feld, v: unknown): unknown {
  if (v == null || v === '') return undefined;
  switch (f.art) {
    case 'zahl': { const n = Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? n : undefined; }
    case 'ja_nein': return v === true || v === 1 || v === '1' || v === 'true' || v === 'ja';
    case 'datum': return tagAus(v) || undefined;
    case 'auswahl': return f.optionen?.some((o) => o.wert === textVon(v)) || (f.eigeneWerte && textVon(v).length <= 60) ? textVon(v) : undefined;
    case 'text': case 'langtext': return textVon(v);
    default: return undefined;
  }
}

altBereich({ id: 'projektdaten', titel: 'Projektdaten (Bauherrschaft, Grundstück, Genehmigung, Termine), Projektbeteiligte und Projektleitung', tabellen: ['bp_store', 'projects'], planen: async (lesen, c, register) => {
  const da = await altTabellen(lesen), n = await nachschlagen(c);
  const a = abgleicher(c, register, {}, HERKUNFT, [HERKUNFT]);
  const m = register.modell('projekt')!, felder = new Map(m.felder.map((f) => [f.name, f]));
  const SELBST = new Set(['name', 'status', 'kennung', 'ordner', 'strasse', 'plz', 'ort']);   // kommen mit dem Bautagebuch
  const store = da.has('bp_store') ? await lesen<{ key: string; data: string }>("select key, data from bp_store where key like 'projektdaten:%'") : [];
  const projekte: Eintrag[] = [], beteiligte: Eintrag[] = [];
  let ohneProjekt = 0, ohneKontakt = 0;
  for (const x of store) {
    const pid = x.key.slice(13); if (!/^\d+$/.test(pid)) continue;
    const projekt = n.projekt(pid); if (!projekt) { ohneProjekt++; continue; }
    const d = jsonAus<Alt>(x.data, {}), w: Werte = {};
    for (const [k, v] of Object.entries(d)) {
      if (k.endsWith('_kid') || ROLLEN[k] || SELBST.has(k)) continue;
      const f = felder.get(UMBENANNT[k] ?? k); if (!f || SELBST.has(f.name)) continue;
      if (f.art === 'verweis' && f.ziel === 'kontakt') { const id = n.kontakt(d[`${k}_kid`], v); if (id) w[f.name] = id; else if (textVon(v)) ohneKontakt++; continue; }
      const p = passend(f, v); if (p !== undefined) w[f.name] = p as never;
    }
    if (textVon(d.bauherr)) w.bauherr = textVon(d.bauherr);   // der Name bleibt auch als Text (wie bei der Übernahme des Bautagebuchs)
    // das Projekt gibt es schon (aus dem Bautagebuch): es wird über seine Kennung weitergeführt, nicht neu angelegt
    projekte.push({ kennung: `alt:projekt:${pid}`, werte: w });
    for (const [rolle, titel] of Object.entries(ROLLEN)) {
      const kontakt = n.kontakt(d[`${rolle}_kid`], d[rolle]); if (!kontakt) { if (textVon(d[rolle])) ohneKontakt++; continue; }
      beteiligte.push({ kennung: `altdb:beteiligt:${pid}:${rolle}`, werte: { projekt, kontakt, aufgabe: titel } });
    }
  }
  // Projektleitung (wie bisher projects.leaders): wer sie hatte, ist hier Mitglied des Projekts – daran hängen u. a. der Posteingang
  // (Mails werden den eigenen Projekten zugeordnet), die Benachrichtigungen und was man ohne Büroleitung sieht
  const benutzer = await benutzerVon(lesen, c, da), mitglieder: (Eintrag & { paar: string })[] = [];
  const alt = da.has('projects') ? await lesen<{ id: number; leaders: string | null }>('select id, leaders from projects') : [];
  let ohneBenutzer = 0;
  for (const p of alt) {
    const projekt = n.projekt(String(p.id)); if (!projekt) continue;
    for (const nr of jsonAus<unknown[]>(p.leaders, [])) {
      const b = benutzer(nr); if (!b) { ohneBenutzer++; continue; }
      mitglieder.push({ kennung: `altdb:mitglied:${p.id}:${b}`, werte: { projekt, benutzer: b }, paar: `${projekt}:${b}` });
    }
  }
  // nur die Projekte mit Projektdaten anfassen – die übrigen bleiben, wie das Bautagebuch sie gebracht hat
  const mit = new Set(projekte.map((p) => p.kennung));
  await a.abgleichen('projekt', projekte, (k) => mit.has(k));
  await a.abgleichen('projekt_kontakt', beteiligte, (k) => k.startsWith('altdb:beteiligt:'));
  // wer hier schon Mitglied ist (von Hand oder über ein Team), bekommt keinen zweiten Eintrag
  const schon = new Set((await c.query("select projekt || ':' || benutzer as k from o_projekt_mitglied where not geloescht and coalesce(kennung, '') not like 'altdb:mitglied:%'")).rows.map((r) => String(r.k)));
  await a.abgleichen('projekt_mitglied', mitglieder.filter((x) => !schon.has(x.paar)).map(({ paar: _, ...x }) => x), (k) => k.startsWith('altdb:mitglied:'));
  const hinweise: string[] = [];
  if (ohneProjekt) hinweise.push(`${ohneProjekt} Projekte gibt es hier (noch) nicht – erst „Bautagebuch abholen“ (bringt Adressen und Projekte), dann noch einmal.`);
  if (ohneBenutzer) hinweise.push(`${ohneBenutzer} Projektleitungen gehören zu Benutzer:innen, die es hier (noch) nicht gibt – erst „Büro“ bzw. die Benutzer:innen anlegen, dann noch einmal.`);
  if (ohneKontakt) hinweise.push(`${ohneKontakt} Beteiligte bzw. Bauherrschaften stehen nicht in den Adressen – sie fehlen am Projekt.`);
  return { je: a.je, liste: a.liste, hinweise };
} });
