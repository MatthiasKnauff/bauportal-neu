// Versand an Bieter:innen (wie im bisherigen Bauportal): drei Läufe – Angebotsanfrage, Erinnern, Nachversand – mit ihren
// Texten, wer vorab angehakt ist und ob die Unterlagen dabei sind. Verschickt wird über die zentrale Versandstelle
// (Postausgang); {anrede} ersetzt der Mail-Dialog je Firma, alles andere steht hier schon fest.
import type { Werte } from '../../kern/modell';
import { datumText } from '../../kern/datum';
import { nummerUndName, projektTitel, jsonAus } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export type Lauf = 'versand' | 'erinnerung' | 'nachversand' | 'absage' | 'antworten';

export const LAEUFE: Record<Lauf, { titel: string; knopf: string; betreff: string; text: string; unterlagen: boolean }> = {
  versand: { titel: 'Angebotsanfrage an Bieter:innen', knopf: 'An Bieter:innen senden', unterlagen: true,
    betreff: 'Angebotsanfrage {lv} – {projekt}',
    text: '{anrede}\n\nfür das Bauvorhaben {bauvorhaben} bitten wir um Ihr Angebot für {lv}. Das Leistungsverzeichnis liegt als PDF und als GAEB-Datei (X83) bei.\n\n'
      + 'Bitte teilen Sie uns bis {rueckmeldung} kurz mit, ob Sie ein Angebot abgeben.\nAbgabe des Angebots bis {abgabe}.\n\nMit freundlichen Grüßen\n\n{signatur}' },
  erinnerung: { titel: 'Bieter:innen erinnern', knopf: 'Erinnern', unterlagen: false,
    betreff: 'Erinnerung: Angebotsanfrage {lv} – {projekt}',
    text: '{anrede}\n\nwir möchten an unsere Anfrage zu {lv} für das Bauvorhaben {bauvorhaben} erinnern.\n\n'
      + 'Bitte teilen Sie uns bis {rueckmeldung} kurz mit, ob Sie ein Angebot abgeben.\nAbgabe des Angebots bis {abgabe}.\n\nMit freundlichen Grüßen\n\n{signatur}' },
  nachversand: { titel: 'Geänderte Unterlagen nachsenden', knopf: 'Nachversand', unterlagen: true,
    betreff: 'Geänderte Unterlagen: {lv} – {projekt}',
    text: '{anrede}\n\nzu unserer Anfrage {lv} für das Bauvorhaben {bauvorhaben} haben sich die Unterlagen geändert. Anbei der aktuelle Stand – bitte legen Sie ihn Ihrem Angebot zugrunde.\n\n'
      + 'Abgabe des Angebots bis {abgabe}.\n\nMit freundlichen Grüßen\n\n{signatur}' },
  // Absage an die unterlegenen Bieter:innen nach der Vergabe (Wunsch von Matthias, 07.12.2026 nachgeholt) – wie jeder Lauf über den Mail-Dialog
  absage: { titel: 'Absage an die übrigen Bieter:innen', knopf: 'Absagen', unterlagen: false,
    betreff: 'Ihr Angebot {lv} – {projekt}',
    text: '{anrede}\n\nvielen Dank für Ihr Angebot zu {lv} für das Bauvorhaben {bauvorhaben} und die Mühe, die Sie sich damit gemacht haben.\n\n'
      + 'Der Auftrag wurde inzwischen vergeben. Ihr Angebot konnten wir dabei leider nicht berücksichtigen.\n\n'
      + 'Wir würden uns freuen, Sie bei künftigen Ausschreibungen wieder anfragen zu dürfen.\n\nMit freundlichen Grüßen\n\n{signatur}' },
  // Bieterfragen (08.12.2026): die Antworten gehen an alle angeschriebenen Bieter:innen gleich – ohne zu nennen, wer gefragt hat
  antworten: { titel: 'Antworten auf Bieterfragen', knopf: 'Bieterfragen beantworten', unterlagen: false,
    betreff: 'Antworten auf Bieterfragen: {lv} – {projekt}',
    text: '{anrede}\n\nzu unserer Anfrage {lv} für das Bauvorhaben {bauvorhaben} haben uns Fragen erreicht. Damit alle denselben Stand haben, erhalten Sie die Fragen und unsere Antworten:\n\n{fragen}\n\n'
      + 'Bitte legen Sie die Antworten Ihrem Angebot zugrunde. Abgabe des Angebots bis {abgabe}.\n\nMit freundlichen Grüßen\n\n{signatur}' },
};

/** Die Bieterfragen, die beantwortet, aber noch nicht an alle verschickt sind – in der Reihenfolge des Eingangs. */
export const offeneAntworten = (fragen: E[]): E[] => fragen.filter((f) => String(f.werte.antwort ?? '').trim() && !f.werte.verschickt_am)
  .sort((a, b) => String(a.werte.eingang ?? '').localeCompare(String(b.werte.eingang ?? '')));
/** Geht die Antwort an diese Bieter:in (Angebot)? „antwort_an“ leer: an alle. */
export const antwortAn = (f: E, angebot: string): boolean => { const l = String(f.werte.antwort_an ?? '').split(',').filter(Boolean); return !l.length || l.includes(angebot); };
/** {fragen} im Text der Mail: nummeriert, je Frage und Antwort – ohne die Firma. */
export const fragenText = (fragen: E[]): string => fragen.map((f, i) => `Frage ${i + 1}: ${String(f.werte.frage ?? '').trim()}\nAntwort: ${String(f.werte.antwort ?? '').trim()}`).join('\n\n');

const tag = (iso: unknown) => datumText(iso) || '…';

const werteFuer = (lv: Werte, projekt: Werte | undefined, buero: Werte | undefined): Record<string, string> => ({
  lv: `LV ${nummerUndName(lv)}`.trim(), projekt: projektTitel(projekt), bauvorhaben: String(projekt?.name ?? projekt?.nummer ?? ''),
  abgabe: tag(lv.abgabe), rueckmeldung: tag(lv.rueckmeldung_bis), signatur: '{signatur}' });   // {signatur}: die eigene, setzt das Mail-Fenster ein

/** Die für dieses LV gemerkten Texte je Lauf (mit Platzhaltern) – „Text für dieses LV merken“ im Mail-Dialog. */
export function eigeneTexte(lv: Werte): Partial<Record<Lauf, { betreff: string; text: string }>> {
  return jsonAus<Partial<Record<Lauf, { betreff: string; text: string }>>>(lv.versand_texte, {});
}

/** Betreff und Text eines Laufs mit den Angaben des LV – {anrede} bleibt für den Mail-Dialog stehen. Der für das LV gemerkte Text
 *  geht der Vorlage vor (vorlage: true – immer die Vorlage, für „↺ Text der Vorlage“). */
export function laufText(lauf: Lauf, lv: Werte, projekt: Werte | undefined, buero: Werte | undefined, vorlage = false, mehr: Record<string, string> = {}): { betreff: string; text: string } {
  const v = { ...werteFuer(lv, projekt, buero), ...mehr }, q = (!vorlage && eigeneTexte(lv)[lauf]) || LAEUFE[lauf];
  const fuell = (s: string) => s.replace(/\{(\w+)\}/g, (g, n: string) => (n in v ? v[n]! : g));
  return { betreff: fuell(q.betreff).replace(/ – $/, ''), text: fuell(q.text) };
}

/** Zum Merken: was im Text für das LV steht, wird wieder Platzhalter – so stimmen Fristen und Namen auch nach einer Änderung am LV. */
export function textMerken(lauf: Lauf, lv: Werte, projekt: Werte | undefined, buero: Werte | undefined, betreff: string, text: string, mehr: Record<string, string> = {}): string {
  const v = Object.entries({ ...werteFuer(lv, projekt, buero), ...mehr }).filter(([, w]) => w && w !== '…').sort((a, b) => b[1].length - a[1].length);
  const zurueck = (s: string) => v.reduce((t, [n, w]) => t.split(w).join(`{${n}}`), s);
  return JSON.stringify({ ...eigeneTexte(lv), [lauf]: { betreff: zurueck(betreff), text: zurueck(text) } });
}

/** Ansprechpersonen einer Firma (Kontaktwege „Ansprechpartner:in“) – Name, Anrede, eigene E-Mail (sonst die der Firma). */
export interface Person { name: string; anrede: string; titel: string; email: string; funktion: string }
export function personenAus(wege: Werte[], firmaEmail: string): Person[] {
  return wege.filter((w) => w.art === 'person' && String(w.wert ?? '').trim()).map((w) => ({ name: String(w.wert).trim(), anrede: String(w.anrede ?? ''), titel: String(w.titel ?? ''),
    email: String(w.email || firmaEmail || ''), funktion: String(w.bezeichnung ?? '') }));
}
/** Anrede für eine Person (wie in den Adressen), ohne Person: „Sehr geehrte Damen und Herren,“. */
export function anredeFuer(p: Person | undefined): string {
  const nach = p?.name.split(/\s+/).at(-1) ?? '', t = p?.titel ? `${p.titel} ` : '';
  if (p?.anrede === 'Frau' && nach) return `Sehr geehrte Frau ${t}${nach},`;
  if (p?.anrede === 'Herr' && nach) return `Sehr geehrter Herr ${t}${nach},`;
  return 'Sehr geehrte Damen und Herren,';
}

/** Wer vorab angehakt ist: Versand – noch nicht angeschrieben; Erinnern – angeschrieben, ohne Angebot, noch unentschieden;
 *  Nachversand – angeschrieben, ohne Absage. Wer „gibt nicht ab“ gesagt hat, nie. */
export function vorab(lauf: Lauf, angebote: E[]): E[] {
  return angebote.filter((a) => {
    if (a.werte.rueckmeldung === 'gibt_nicht_ab') return false;
    // Absage: wer ein Angebot abgegeben hat, nicht beauftragt ist und noch keine Absage bekommen hat
    if (lauf === 'absage') return !!a.werte.eingang && a.werte.beauftragt !== true && !a.werte.abgesagt;
    if (lauf === 'versand') return !a.werte.angeschrieben;
    if (lauf === 'antworten') return !!a.werte.angeschrieben && a.werte.beauftragt !== true && !a.werte.abgesagt;
    if (lauf === 'erinnerung') return !!a.werte.angeschrieben && !a.werte.eingang && a.werte.rueckmeldung !== 'will_abgeben';
    return !!a.werte.angeschrieben;
  });
}

/** Mehrere LVs auf einmal (wie bisher „An Bieter:innen senden (n LVs)“): eine Mail je Firma mit allen ihren LVs. Der Text der
 *  Angebotsanfrage bleibt; {lv}, {abgabe} und {rueckmeldung} füllt der Mail-Dialog je Firma aus deren LVs (sammelWerte). */
export function sammelText(projekt: Werte | undefined, buero: Werte | undefined): { betreff: string; text: string } {
  const v = werteFuer({}, projekt, buero), offen = new Set(['lv', 'abgabe', 'rueckmeldung', 'anrede']);
  const fuell = (x: string) => x.replace(/\{(\w+)\}/g, (g, n: string) => (!offen.has(n) && n in v ? v[n]! : g));
  return { betreff: fuell(LAEUFE.versand.betreff), text: fuell(LAEUFE.versand.text).replace('Das Leistungsverzeichnis liegt', 'Die Leistungsverzeichnisse liegen') };
}
/** {lv}: „LV 01 Rohbau und LV 02 Abbruch“; Fristen: gleiche einmal, verschiedene je LV. */
export function sammelWerte(lvs: Werte[]): Record<string, string> {
  const name = (l: Werte) => `LV ${nummerUndName(l)}`.trim();
  const und = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} und ${n.at(-1)}`);
  const frist = (f: string) => { const t = lvs.map((l) => tag(l[f])); return new Set(t).size === 1 ? t[0]! : und(lvs.map((l, i) => `${t[i]} (${name(l)})`)); };
  return { lv: und(lvs.map(name)), abgabe: frist('abgabe'), rueckmeldung: frist('rueckmeldung_bis') };
}
