// ausschreiben.de (ORCA) als Quelle fürs LV (Entscheidungen 18.12.2026): Positionen per Drag & Drop oder aus der Kopierquelle (Suche und
// Hersteller-Kataloge als Baum). Gelesen wird über die Adressen, mit denen die Seite selbst lädt – keine offizielle Schnittstelle; ändert ORCA
// sie, kommt eine Meldung. Nutzungsbedingungen (§ 2): Übernahme für Ausschreibungen erlaubt, keine Weitergabe an Dritte – also kein Massen-Import.
// Reine Textfunktionen: Server und Tests gleich.
import { entitaeten } from '../../kern/xml';
import { einheitGleich } from '../../kern/einheiten';
import type { Werte } from '../../kern/modell';
import { herkunftText, type Ablage } from './kopierquelle';

/** Kennung (GUID) aus 32 Hex-Zeichen, wie sie der Katalogbaum führt, in der Schreibweise der Links (8-4-4-4-12). */
export const guidMitStrichen = (h: string) => (/^[0-9a-f]{32}$/i.test(h) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : h).toLowerCase();
export const ausschreibenLink = (katalog: string, guid: string) => `https://ausschreiben.de/catalog/${encodeURIComponent(katalog)}/catalogItem/${guid}`;

export type AdeKnoten = { id: string; titel: string; ordner: boolean; kinder?: AdeKnoten[] };
/** Der Katalogbaum eines Herstellers (Datei tree_br.json): Knoten [id, GUID, Titel, Art, Kinder?] – Art 1 ist ein Ordner, sonst eine Position
 *  (im echten Katalog Art 5; 19.12.2026 – vorher hieß es „Art 6 ist eine Position“, damit fielen alle Positionen als leere Ordner weg).
 *  Die Wurzel (der Katalog selbst) fällt weg; leere Ordner auch. */
export function baumAusAusschreiben(roh: unknown): AdeKnoten[] {
  const knoten = (k: unknown): AdeKnoten | null => {
    if (!Array.isArray(k) || typeof k[2] !== 'string') return null;
    const ordner = Number(k[3]) === 1, kinder = ordner && Array.isArray(k[4]) ? (k[4] as unknown[]).map(knoten).filter((x): x is AdeKnoten => !!x) : undefined;
    if (ordner && !kinder?.length) return null;
    return { id: guidMitStrichen(String(k[1] ?? '')), titel: entitaeten(k[2]).replace(/\s+/g, ' ').trim(), ordner, ...(kinder ? { kinder } : {}) };
  };
  const w = Array.isArray(roh) && Array.isArray(roh[0]) ? roh[0] : roh;
  const r = knoten(w);
  return r?.kinder ?? (r ? [r] : []);
}

export type AdeTreffer = { id: string; titel: string; teaser: string; katalog: string; katalogName: string };
/** Treffer der Suche von ausschreiben.de – nur Positionen (Art 0), Hervorhebungen entfernt. */
export function trefferAusSuche(roh: unknown): { treffer: AdeTreffer[]; gesamt: number } {
  const r = roh as { catalogItemHits?: { guid?: string; titleHtml?: string; teaserHtml?: string; catalogKey?: string; catalogName?: string; itemType?: number }[]; totalCatalogItemHitsCount?: number } | null;
  const ohne = (h: unknown) => entitaeten(String(h ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  return { gesamt: Number(r?.totalCatalogItemHitsCount) || 0, treffer: (r?.catalogItemHits ?? []).filter((h) => h.itemType === 0 && h.guid)
    .map((h) => ({ id: String(h.guid).toLowerCase(), titel: ohne(h.titleHtml), teaser: ohne(h.teaserHtml), katalog: String(h.catalogKey ?? ''), katalogName: String(h.catalogName ?? '') })) };
}

/** Die Hersteller-Kataloge (Kataloge A–Z): je Buchstabe eine Liste – hier eine, nach Titel. */
export function katalogeAusAz(roh: unknown): { key: string; titel: string }[] {
  const r = (roh && typeof roh === 'object' ? Object.values(roh as Record<string, unknown>) : []).flat() as { key?: string; title?: string }[];
  return r.filter((x) => x && x.key && x.title).map((x) => ({ key: String(x.key), titel: String(x.title).trim() })).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
}

/** Kennung einer Position auf ausschreiben.de aus ihrem Link (…/catalog/<Katalog>/catalogItem/<Kennung>) – sonst null. */
export const ausschreibenKennung = (url: string): string | null => /^https:\/\/(www\.)?ausschreiben\.de\/.*\/catalogItem\/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})/i.exec(url)?.[2] ?? null;

/** Katalog und Kennung aus einem Link auf ausschreiben.de (Position oder Ordner) – sonst null. */
export function ausschreibenAdresse(url: string): { katalog: string; guid: string } | null {
  const m = /^https:\/\/(www\.)?ausschreiben\.de\/catalog\/([^/?#]+)\/catalogItem\/([0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12})/i.exec(url);
  return m ? { katalog: decodeURIComponent(m[2]!), guid: guidMitStrichen(m[3]!.replace(/-/g, '')) } : null;
}
/** Ein Knoten im Katalogbaum über seine Kennung. */
export function knotenSuchen(l: AdeKnoten[], guid: string): AdeKnoten | null {
  for (const k of l) { if (k.id === guid) return k; const t = knotenSuchen(k.kinder ?? [], guid); if (t) return t; }
  return null;
}
/** Kennungen aller Positionen unter einem Ordner (alle Ebenen). */
export const positionenUnter = (o: AdeKnoten): string[] => (o.ordner ? (o.kinder ?? []).flatMap(positionenUnter) : [o.id]);
export type AdePosition = { kurztext: string; langtext: string; einheit: string };
const herkunftVon = (katalog: string, guid: string, hersteller: string) => herkunftText({ art: 'netz', name: `ausschreiben.de · ${hersteller}`, url: ausschreibenLink(katalog, guid) });
/** Werte einer LV-Position aus ausschreiben.de – ohne Menge und Preis (den Schätzpreis sucht das LV). */
export const positionsWerte = (katalog: string, guid: string, hersteller: string, kurz: string, t: AdePosition | undefined): Werte =>
  ({ art: 'normal', kurztext: t?.kurztext || kurz, langtext: t?.langtext ?? '', einheit: t?.einheit ?? '', menge: null, ep: null, herkunft: herkunftVon(katalog, guid, hersteller) });
/** Ein Ordner mit allem darunter als Ablage (Wunsch 18.12.2026: ein ganzer Ordner per Drag & Drop) – Ordner werden Gliederungspunkte,
 *  die Ebenen bleiben (OZ 1, 1.1, 1.1.1 …; das LV nummeriert beim Einfügen nach seiner Maske). */
export function ablageAusOrdner(o: AdeKnoten, katalog: string, hersteller: string, texte: Record<string, AdePosition>): Ablage {
  const aus: Ablage = [];
  const rein = (k: AdeKnoten, oz: string) => {
    if (!k.ordner) { aus.push({ titel: false, oz, werte: positionsWerte(katalog, k.id, hersteller, k.titel, texte[k.id]) }); return; }
    aus.push({ titel: true, oz, werte: { art: 'titel', kurztext: k.titel.slice(0, 300), herkunft: herkunftVon(katalog, k.id, hersteller) } });
    (k.kinder ?? []).forEach((x, i) => rein(x, `${oz}.${i + 1}`));
  };
  rein(o, '1');
  return aus;
}

/** Text aus den HTML-Absätzen von ausschreiben.de: die Seite bricht Absätze wie im Druckbild in Zeilen-Absätze um – endet ein Absatz mit
 *  Leerzeichen, geht der Satz im nächsten weiter; leere Absätze trennen Abschnitte, fette (Überschriften) stehen in eigener Zeile. */
export function textAusHtml(html: string): string {
  const teile = [...html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)].map((m) => ({ fett: /font-weight:\s*bold/i.test(m[1]!),
    text: entitaeten(m[2]!.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/\u00a0/g, ' ') }));
  if (!teile.length) return entitaeten(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).trim();
  let aus = '', weiter = false;
  for (const t of teile) {
    const z = t.text.replace(/[ \t]+/g, ' ');
    if (!z.trim()) { aus = aus.trimEnd() + '\n\n'; weiter = false; continue; }
    aus += aus && !aus.endsWith('\n') ? (weiter && !t.fett ? ' ' : '\n') : '';
    aus += z.trim();
    weiter = /\s$/.test(z) && !t.fett;
  }
  return aus.replace(/\n{3,}/g, '\n\n').trim();
}

/** Kurztext, Langtext und Einheit einer Position aus der Antwort von ausschreiben.de (Entscheidung 18.12.2026: beim Ziehen aus dem
 *  Katalogbaum holt das Bauportal den Text über die Adresse, mit der die Seite ihn selbst lädt – keine offizielle Schnittstelle). */
export function positionAusAusschreiben(d: unknown): { kurztext: string; langtext: string; einheit: string } | null {
  type Eintrag = { viewGroup?: number; title?: string | null; text?: string | null; additionalInfos?: { title?: string; text?: string }[] | null };
  const gruppen = (d as { viewGroups?: { viewGroup?: number; viewGroupItems?: Eintrag[] }[] } | null)?.viewGroups ?? [];
  const e = gruppen.flatMap((g) => g.viewGroupItems ?? []).find((x) => x.viewGroup === 100 && (x.text || x.title));
  if (!e) return null;
  const einheit = String(e.additionalInfos?.find((a) => a.title === 'unit')?.text ?? '').trim();
  return { kurztext: String(e.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), langtext: e.text ? textAusHtml(e.text) : '', einheit: einheit ? einheitGleich(einheit) : '' };
}
