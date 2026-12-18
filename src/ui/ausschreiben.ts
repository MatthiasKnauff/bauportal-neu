// ausschreiben.de aus dem Browser lesen (18.12.2026): Anfragen vom Server beantwortet die Seite mit Fehler 400, aus dem Browser der Person
// kommen dieselben Daten (die Seite erlaubt Anfragen von anderen Seiten). Gelesen wird über die Adressen, mit denen ausschreiben.de selbst
// lädt – keine offizielle Schnittstelle; ändert ORCA sie, kommt eine Meldung. Hinaus gehen nur Suchwörter und Kennungen, nichts aus dem Projekt.
import { baumAusAusschreiben, katalogeAusAz, positionAusAusschreiben, trefferAusSuche, guidMitStrichen, type AdeKnoten, type AdeTreffer } from '../module/ava/ausschreiben';
import { mitWarteHinweis } from './unterbau/api';

const HOECHSTENS = 100;   // so viele Positionen gibt ausschreiben.de auch ohne Anmeldung auf einmal heraus
async function holen<T>(adresse: string): Promise<T> {
  let r: Response;
  try { r = await fetch(adresse, { credentials: 'omit' }); } catch { throw new Error('ausschreiben.de ist gerade nicht erreichbar'); }
  if (!r.ok) throw new Error(`ausschreiben.de meldet Fehler ${r.status}`);
  return (await r.json()) as T;
}
const einmal = new Map<string, Promise<unknown>>();
const gemerkt = <T,>(k: string, laden: () => Promise<T>): Promise<T> => {
  if (!einmal.has(k)) { const p = laden(); einmal.set(k, p); p.catch(() => einmal.delete(k)); }
  return einmal.get(k) as Promise<T>;
};

/** Die Hersteller-Kataloge A–Z (einmal je Sitzung) */
export const adeKataloge = () => gemerkt('az', async () => katalogeAusAz(await mitWarteHinweis(() => holen<unknown>('https://catalog.ausschreiben.de/api/v3/CatalogsAz/az'))));
/** Der Baum eines Herstellerkatalogs */
export const adeBaum = (katalog: string): Promise<AdeKnoten[]> => gemerkt(`baum:${katalog}`, async () =>
  baumAusAusschreiben(await mitWarteHinweis(() => holen<unknown>(`https://adeprod0sa.blob.core.windows.net/live-catalog-public/catalog/${encodeURIComponent(katalog)}/cache/tree_br.json`))));
/** Suche über alle Kataloge (ab drei Zeichen) */
export async function adeSuche(text: string): Promise<{ treffer: AdeTreffer[]; gesamt: number }> {
  const t = text.replace(/[/\\?#]/g, ' ').trim().slice(0, 100);
  if (t.length < 3) return { treffer: [], gesamt: 0 };
  return trefferAusSuche(await mitWarteHinweis(() => holen<unknown>(`https://searchservice.ausschreiben.de/api/v3/Search/searchTerm/${encodeURIComponent(t)}/search?pageIndex=0&pageSize=60`)));
}
type AdePosition = { kurztext: string; langtext: string; einheit: string };
const eine = async (guid: string): Promise<AdePosition> => {
  const p = positionAusAusschreiben(await holen<unknown>(`https://catalog.ausschreiben.de/api/v3/CatalogView/catalogItemGuid/${guidMitStrichen(guid)}/details`));
  if (!p) throw new Error('ausschreiben.de liefert zu diesem Eintrag keinen Text');
  return p;
};
/** Kurztext, Langtext und Einheit einer Position */
export const adePosition = (guid: string) => mitWarteHinweis(() => eine(guid));
/** Mehrere Positionen (je vier gleichzeitig), höchstens 100 */
export async function adePositionen(guids: string[]): Promise<Record<string, AdePosition>> {
  const ids = [...new Set(guids.map(guidMitStrichen))];
  if (ids.length > HOECHSTENS) throw new Error(`Höchstens ${HOECHSTENS} Positionen von ausschreiben.de auf einmal`);
  const aus: Record<string, AdePosition> = {};
  await mitWarteHinweis(async () => { for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(async (id) => { aus[id] = await eine(id); })); });
  return aus;
}
