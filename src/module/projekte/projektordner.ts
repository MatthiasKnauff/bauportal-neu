// Projektordner nach der Projektvorlage des Büros (wie bisher, 24.11.2026): Die Vorlage ist ein Ordner der Ablage („A0 Projektvorlage
// LEER“ – eingestellt oder gefunden), ihr Kürzel („A000“) steht für das Kürzel des Projekts. Beim Anlegen eines Projekts entstehen
// ihre Ordner, ihre Dateien werden kopiert; frei benannte Platzhalter („A000 Gewerk 1“) bleiben weg. Reine Logik ohne Dateiserver.
import { ohneUmlaute } from '../../kern/werttext';

export interface Baumeintrag { pfad: string; ordner: boolean }

const KUERZEL = /^[A-Za-z]+\d+(?:\.\d+)*/;
const UNWICHTIG = /^(thumbs\.db|desktop\.ini|\.ds_store|~\$.*|\._.*)$/i;
const PLATZHALTER = /^(gewerk|firma|beispiel|muster|name)\s*\d*$/i;   // hier stehen später frei benannte Ordner

/** Projektkürzel am Anfang eines Namens: „A450.7 in der Löchte“ → „A450.7“. */
export const kuerzel = (name: string) => KUERZEL.exec((name ?? '').trim())?.[0] ?? '';
/** Name ohne führendes Kürzel: „A483 4. Durchführung“ → „4. Durchführung“. */
export function stamm(name: string): string {
  const n = (name ?? '').trim(), k = kuerzel(n);
  return k ? n.slice(k.length).replace(/^[ ._-]+/, '') : n;
}
export const platzhalter = (name: string) => PLATZHALTER.test(stamm(name));
export const unwichtig = (name: string) => UNWICHTIG.test(name ?? '');

/** Erstes Wort eines Namens (alles bis zum ersten Leerzeichen), wenn es wie ein Kürzel aussieht: mit Ziffer, danach folgt noch etwas. */
export function erstesWort(name: string): string {
  const n = (name ?? '').trim(), i = n.indexOf(' ');
  const w = i > 0 ? n.slice(0, i) : '';
  return /\d/.test(w) && !/^\d+\.$/.test(w) ? w : '';   // „1. Planung“ ist eine Zählung, kein Kürzel
}
/** Vorschlag fürs Kürzel des Projekts: aus der Projektnummer, sonst das erste Wort des Ordnernamens („A780 Testprojekt“ → „A780“). */
export const kuerzelVorschlag = (nummer: string, ordnername: string) => kuerzel(nummer) || (nummer ?? '').trim() || erstesWort(ordnername);

/** Kürzel der Vorlage: das häufigste Kürzel in den Namen der ersten Ebene – sonst das erste Wort, das mehrere Namen gemeinsam haben. */
export function vorlagenKuerzel(namen: string[]): string {
  const haeufigstes = (von: (x: string) => string, ab: number) => {
    const n = new Map<string, number>();
    for (const x of namen) { const k = von(x); if (k) n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n].filter((x) => x[1] >= ab).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  return haeufigstes(kuerzel, 1) || haeufigstes(erstesWort, 2);
}
/** Name im Projekt: Kürzel der Vorlage durch das des Projekts ersetzen („A000 Fotos“ → „A483 Fotos“); ohne Kürzel des Projekts
 *  fällt das der Vorlage weg („A000 Fotos“ → „Fotos“) – es bleibt nie das Kürzel der Vorlage stehen. */
export function sollName(name: string, vk: string, code: string): string {
  const n = (name ?? '').trim();
  if (!vk || !n.toLowerCase().startsWith(vk.toLowerCase()) || /^(\d|\.\d)/.test(n.slice(vk.length))) return name;
  const rest = n.slice(vk.length);
  return code ? code + rest : rest.replace(/^[ ._-]+/, '') || name;
}

/** Was aus der Vorlage im neuen Projektordner entsteht: Ordner (nach Tiefe) und Dateien [in der Vorlage, im Projekt]. */
export function vorlagePlan(baum: Baumeintrag[], code: string): { ordner: string[]; kopien: [string, string][] } {
  const vk = vorlagenKuerzel(baum.filter((e) => !e.pfad.includes('/')).map((e) => e.pfad));
  const weg = (pfad: string) => { const t = pfad.split('/'); return t.some((x, i) => unwichtig(x) || ((i < t.length - 1 || baum.find((e) => e.pfad === pfad)?.ordner) && platzhalter(x))); };
  const ziel = (pfad: string) => pfad.split('/').map((x) => sollName(x, vk, code)).join('/');
  const hier = baum.filter((e) => !weg(e.pfad));
  return {
    ordner: hier.filter((e) => e.ordner).map((e) => ziel(e.pfad)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b, 'de')),
    kopien: hier.filter((e) => !e.ordner).map((e) => [e.pfad, ziel(e.pfad)] as [string, string]),
  };
}

/** Namen eines vorhandenen Projektordners angleichen (08.12.2026): Ordner und Dateien, die noch das Kürzel der Vorlage tragen
 *  („A000 Fotos“ im Projekt A780), bekommen das Kürzel des Projekts – bzw. keins, wenn das Projekt keins hat. Das Kürzel im Ordner
 *  ist das häufigste der ersten Ebene; stimmt es schon, ist nichts zu tun. Tiefste zuerst – so bleiben die Pfade beim Umbenennen gültig. */
export function namenPlan(baum: Baumeintrag[], code: string): { vk: string; umbenennen: { pfad: string; name: string }[] } {
  const vk = vorlagenKuerzel(baum.filter((e) => !e.pfad.includes('/')).map((e) => e.pfad));
  if (!vk || vk.toLowerCase() === (code ?? '').toLowerCase()) return { vk, umbenennen: [] };
  const umbenennen = baum.filter((e) => !unwichtig(e.pfad.split('/').pop()!)).flatMap((e) => { const alt = e.pfad.split('/').pop()!, neu = sollName(alt, vk, code); return neu !== alt ? [{ pfad: e.pfad, name: neu }] : []; })
    .sort((a, b) => b.pfad.split('/').length - a.pfad.split('/').length || a.pfad.localeCompare(b.pfad, 'de'));
  return { vk, umbenennen };
}

/** Ordner der Projektvorlage auf der ersten Ebene der Ablage: „… Projektvorlage …“, die leere zuerst. */
export function vorlageFinden(namen: string[]): string | null {
  const k = namen.filter((n) => n.toLowerCase().replace(/\s+/g, '').includes('projektvorlage'));
  return k.sort((a, b) => Number(!/leer/i.test(a)) - Number(!/leer/i.test(b)) || a.localeCompare(b, 'de'))[0] ?? null;
}

/** Beginnt der Ordnername mit genau diesem Kürzel („A450.1“ passt auf „A450.1 Kordts“, nicht auf „A450.10 …“)? */
export function hatKuerzel(name: string, code: string): boolean {
  const n = (name ?? '').toLowerCase(), c = (code ?? '').toLowerCase();
  return !!c && n.startsWith(c) && !/^(\d|\.\d)/.test(n.slice(c.length));
}

/** Pfad zum Projektordner (wie bisher): Unterprojekte („A450.22“) liegen im Ordner des Hauptprojekts („A450 …“), „A450.22.1“ eine
 *  Ebene tiefer. Vorhandene Ordner werden am Kürzel erkannt; fehlt eine Ebene, heißt sie wie das Kürzel bzw. (letzte) wie das Projekt.
 *  ordnerIn(pfad) liefert die Ordnernamen in einem Ordner der Ablage. */
export async function projektPfad(code: string, name: string, ordnerIn: (pfad: string) => Promise<string[]>): Promise<string> {
  const teile = code.split('.').filter(Boolean);
  if (!teile.length || !kuerzel(code)) return name;
  const pfad: string[] = [];
  for (let n = 1; n <= teile.length; n++) {
    const prefix = teile.slice(0, n).join('.');
    const treffer = (await ordnerIn(pfad.join('/'))).filter((d) => hatKuerzel(d, prefix)).sort()[0];
    if (n === 1 && !treffer && teile.length > 1) {   // Hauptprojekt nicht da: das Unterprojekt liegt vielleicht direkt im Basisordner
      const direkt = (await ordnerIn('')).filter((d) => hatKuerzel(d, code)).sort()[0];
      if (direkt) return direkt;
    }
    pfad.push(treffer ?? (n === teile.length ? name : prefix));
  }
  return pfad.join('/');
}

const wortform = (t: string) => ohneUmlaute(t);
/** Vorschlag für eine lose Datei im Projektordner: der Ordner der Vorlage, dessen Name (ohne Kürzel und Nummer) in ihrem Namen
 *  vorkommt – der tiefste zuerst; passt keiner, bleibt sie liegen (leer). */
export function einsortieren(datei: string, ordner: string[]): string {
  const n = wortform(datei);
  const passt = (o: string) => wortform(stamm(o.split('/').at(-1)!)).replace(/^\d+[.)]?\s*/, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 4).some((w) => n.includes(w));
  return [...ordner].sort((a, b) => b.split('/').length - a.split('/').length).find(passt) ?? '';
}
