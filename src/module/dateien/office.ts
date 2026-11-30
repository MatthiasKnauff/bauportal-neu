// Bauportal Office (wie bisher, 17.11.2026): Word-, Excel-, PowerPoint- und OpenDocument-Dateien der Ablage im Browser bearbeiten –
// Collabora Online im eigenen Container, angesprochen über WOPI. Hier nur die reine Logik (für Server und Oberfläche gleich).

/** Was der Editor öffnet – Endung → Art. */
export const OFFICE_ENDUNGEN: Record<string, string> = { docx: 'Dokument', doc: 'Dokument', odt: 'Dokument', rtf: 'Dokument', xlsx: 'Tabelle', xls: 'Tabelle', ods: 'Tabelle',
  csv: 'Tabelle', pptx: 'Präsentation', ppt: 'Präsentation', odp: 'Präsentation', odg: 'Zeichnung' };
/** Was sich neu anlegen lässt (PDF bearbeiten bewusst nicht – dafür die PDF-Ansicht). */
export const OFFICE_NEU: { art: string; titel: string; name: string }[] = [
  { art: 'docx', titel: 'Dokument', name: 'Neues Dokument' }, { art: 'xlsx', titel: 'Tabelle', name: 'Neue Tabelle' },
  { art: 'pptx', titel: 'Präsentation', name: 'Neue Präsentation' }, { art: 'odg', titel: 'Zeichnung', name: 'Neue Zeichnung' },
];
export const FASSUNGEN = '_Fassungen';

export const endungVon = (name: string) => (name.includes('.') ? name.split('.').at(-1)!.toLowerCase() : '');
export const bearbeitbar = (name: string) => endungVon(name) in OFFICE_ENDUNGEN && !/^[~.]/.test(name.split('/').at(-1) ?? '');

const b64 = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

/** Kennung einer Datei für den Editor – für alle Personen gleich (so arbeiten mehrere gleichzeitig in derselben Datei). */
export const dateiKennung = (projekt: string, pfad: string) => b64(`${projekt}\n${pfad}`);
export function ausDateiKennung(f: string): { projekt: string; pfad: string } | null {
  try { const [projekt, ...rest] = unb64(f).split('\n'); return projekt && rest.length ? { projekt, pfad: rest.join('\n') } : null; } catch { return null; }
}

/** Aus der Discovery des Editors: Endung → Adresse zum Bearbeiten und zum Ansehen. */
export function discoveryLesen(xml: string): Record<string, { edit?: string; view?: string }> {
  const aus: Record<string, { edit?: string; view?: string }> = {};
  for (const m of xml.matchAll(/<action\b([^>]*)\/?>/g)) {
    const a = Object.fromEntries([...m[1]!.matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1]!, x[2]!]));
    if (a.ext && a.urlsrc && (a.name === 'edit' || a.name === 'view')) (aus[a.ext.toLowerCase()] ??= {})[a.name as 'edit' | 'view'] = a.urlsrc.replace(/&amp;/g, '&');
  }
  return aus;
}

/** Adresse des Editors für den Browser: Pfad aus der Discovery, Adresse der Seite davor (der Editor läuft unter /office der eigenen Adresse). */
export function editorAdresse(d: Record<string, { edit?: string; view?: string }>, name: string, schreiben: boolean, herkunft: string, wopiSrc: string): string {
  const a = d[endungVon(name)] ?? {};
  let u = (schreiben ? a.edit : a.view) ?? a.view ?? a.edit;
  if (!u) throw new Error(`Dateien der Art „.${endungVon(name)}“ kann Bauportal Office nicht öffnen.`);
  u = herkunft + u.replace(/<[^>]*>/g, '').replace(/^https?:\/\/[^/]+/, '');   // Platzhalter wie <ui=UI_LLCC&>
  return `${u}${/[?&]$/.test(u) ? '' : u.includes('?') ? '&' : '?'}WOPISrc=${encodeURIComponent(wopiSrc)}&lang=de&closebutton=1`;
}

const sauberName = (t: string) => t.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
const zweistellig = (n: number) => String(n).padStart(2, '0');
/** Wohin die vorige Fassung kommt: „<Ordner>/_Fassungen/<Name ohne Endung>/<JJJJ-MM-TT hh-mm-ss> <Person><Zusatz>.<Endung>“ – zurückholbar. */
export function fassungsZiel(pfad: string, wer: string, jetzt: Date, zusatz = ''): { ordner: string; name: string } {
  const teile = pfad.split('/'), name = teile.pop()!, e = endungVon(name);
  const stamm = sauberName(e ? name.slice(0, -(e.length + 1)) : name) || 'Datei';
  const z = `${jetzt.getFullYear()}-${zweistellig(jetzt.getMonth() + 1)}-${zweistellig(jetzt.getDate())} ${zweistellig(jetzt.getHours())}-${zweistellig(jetzt.getMinutes())}-${zweistellig(jetzt.getSeconds())}`;
  return { ordner: [...teile, FASSUNGEN, stamm].join('/'), name: `${z} ${sauberName(wer) || 'Person'}${zusatz}.${e || 'bin'}` };
}

/** Name einer neuen Datei: gewünscht oder „Neues Dokument“ …, mit der Endung der Art. */
export function neuerName(gewuenscht: string, art: string): string {
  const n = sauberName(gewuenscht) || OFFICE_NEU.find((x) => x.art === art)?.name || 'Neues Dokument';
  return endungVon(n) === art ? n : `${n}.${art}`;
}
