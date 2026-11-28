// Nachtragsabwicklung (wie im bisherigen Bauportal): „einfach“ (Stand und Betrag) oder „mit Prüfablauf“ – Akte mit Anlass,
// Ankündigung, drei Beträgen (angeboten · geprüft · beauftragt), Prüfvermerk, Bauzeit und Fristen, an die erinnert wird.
// Je LV wählbar, geerbt vom Projekt und vom Büro; überall leer: ab der Auftragssumme, die das Büro festlegt. Reine Rechnung.
import type { Werte } from '../../kern/modell';

export const NACHTRAGSABLAEUFE = [{ wert: 'einfach', titel: 'einfach (Stand und Betrag)' }, { wert: 'pruefung', titel: 'mit Prüfablauf (Akte, drei Beträge, Fristen, Empfehlung)' }];

/** Gilt für diesen Auftrag der Prüfablauf? ablauf: der wirksame Wert des LV (geerbt); grenze: Auftragssumme des Büros. */
export function mitPruefablauf(ablauf: unknown, grenze: unknown, auftragssumme: number): boolean {
  if (ablauf === 'pruefung') return true;
  if (ablauf === 'einfach') return false;
  const g = Number(grenze ?? 0);
  return g > 0 && auftragssumme >= g;
}

/** Fristen der Akte – erledigt, sobald der Nachtrag die Stufe danach erreicht hat. */
export const NT_FRISTEN = [
  { feld: 'frist_angebot', titel: 'Nachtragsangebot der Firma', erledigt: ['angeboten', 'geprueft', 'strittig', 'beauftragt', 'abgelehnt'] },
  { feld: 'frist_pruefung', titel: 'Nachtrag prüfen', erledigt: ['geprueft', 'strittig', 'beauftragt', 'abgelehnt'] },
  { feld: 'frist_bauherr', titel: 'Entscheidung Bauherr:in', erledigt: ['beauftragt', 'abgelehnt'] },
] as const;

const tag = (iso: unknown) => { const s = String(iso ?? ''); return /^\d{4}-\d\d-\d\d/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : ''; };

/** Soll zu dieser Frist eine Erinnerung warten – mit welchem Text? null: keine (leer, erledigt, niemand zu erinnern). */
export function nachtragsErinnerung(e: Werte, feld: string, projekt: string, lv: string): { betreff: string; text: string; faellig: string } | null {
  const f = NT_FRISTEN.find((x) => x.feld === feld); if (!f) return null;
  const frist = String(e[feld] ?? '');
  if (!/^\d{4}-\d\d-\d\d/.test(frist) || !e.erinnern || (f.erledigt as readonly string[]).includes(String(e.stand ?? ''))) return null;
  const nt = [e.nummer, e.name].filter(Boolean).join(' ');
  return { faellig: frist.slice(0, 10), betreff: `Nachtrag – fällig: ${f.titel}${nt ? ` „${nt.slice(0, 60)}“` : ''}`,
    text: `${projekt ? `${projekt} – ` : ''}${lv ? `${lv} – ` : ''}Nachtrag ${nt}\n${f.titel}: Frist ${tag(frist)}` };
}

/** Strittiger Nachtrag (Anordnung nach § 650b BGB, keine Einigung): in Abschlagsrechnungen 80 % des Angebots (§ 650c Abs. 3 BGB). */
export const strittigerAbschlag = (angeboten: unknown) => (angeboten == null || angeboten === '' ? null : Math.round(Number(angeboten) * 80) / 100);
