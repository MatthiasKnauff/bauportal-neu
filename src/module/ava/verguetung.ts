// Vergütungsform des Bauvertrags (Wunsch 16.12.2026: „Vertragsform Pauschal rechtssicher“): Einheitspreisvertrag,
// Detail-Pauschalvertrag oder Global-Pauschalvertrag – am LV als Vorgabe (erbt von Projekt/Büro), je Vergabe in der
// Angebotsbesprechung änderbar, von dort in den Bauvertrag. Bei Pauschal wird nach Zahlungsplan oder nach Leistungsstand
// abgerechnet. Reine Rechnung auf Werten (Texte, Prüfung des Zahlungsplans) – im Browser und in den Tests gleich.
//
// Rechtliche Grundlagen der Texte:
// - § 2 Abs. 7 Nr. 1 VOB/B: die Pauschalsumme bleibt unverändert; Mengenabweichungen ändern sie nicht. Nur wenn die
//   ausgeführte Leistung so erheblich abweicht, dass ein Festhalten nicht zumutbar ist, Ausgleich nach § 313 BGB.
// - § 2 Abs. 7 Nr. 2 VOB/B: § 2 Abs. 4, 5 und 6 gelten auch beim Pauschalvertrag (Wegfall, Änderung, Zusatzleistung).
// - BGB-Bauvertrag: Anordnungen und Vergütungsanpassung nach §§ 650b, 650c BGB; Störung der Geschäftsgrundlage § 313 BGB.
// - Globalpauschale: eine vorformulierte Vollständigkeitsklausel der Auftraggeber:in neben einem detaillierten LV kann
//   überraschend bzw. unangemessen und damit unwirksam sein (§§ 305c, 307 BGB) – deshalb Hinweis: einzeln aushandeln.
// - Öffentliche Auftraggeber:innen: Pauschal nur in geeigneten Fällen (§ 4 Abs. 1 Nr. 2 VOB/A).
// - Verbraucherbauvertrag: Abschläge zusammen höchstens 90 % der Gesamtvergütung, bei der ersten Abschlagszahlung 5 %
//   Sicherheit (§ 650m Abs. 1 und 2 BGB).
import { geld as eur } from '../../kern/werttext';

export const VERGUETUNGSARTEN = [
  { wert: 'ep', titel: 'Einheitspreisvertrag' },
  { wert: 'detailpauschal', titel: 'Detail-Pauschalvertrag' },
  { wert: 'globalpauschal', titel: 'Global-Pauschalvertrag' },
];
export const ABRECHNUNG_PAUSCHAL = [
  { wert: 'zahlungsplan', titel: 'Zahlungsplan (Raten nach Bautenstand)' },
  { wert: 'leistungsstand', titel: 'Abschläge nach Leistungsstand in %' },
];
export type Verguetung = 'ep' | 'detailpauschal' | 'globalpauschal';
export const verguetungVon = (v: unknown): Verguetung => (v === 'detailpauschal' || v === 'globalpauschal' ? v : 'ep');
export const istPauschal = (v: unknown): boolean => verguetungVon(v) !== 'ep';
/** Vorschlag für den Zahlungsplan (je Zeile: Anteil in % und wann) */
export const ZAHLUNGSPLAN_VORGABE = '30 % nach Baubeginn\n30 % nach Fertigstellung der Hälfte der Leistung\n30 % nach Fertigstellung der Leistung\n10 % nach Abnahme und Schlussrechnung';

export interface Rate { anteil: number; wann: string; nachAbnahme: boolean }
/** Zahlungsplan lesen: je Zeile „30 % nach …“ (Komma oder Punkt). Zeilen ohne Prozentangabe zählen nicht. */
export function zahlungsplanLesen(text: unknown): Rate[] {
  return String(text ?? '').split('\n').map((z) => z.trim()).filter(Boolean).flatMap((z) => {
    const m = /^(\d+(?:[.,]\d+)?)\s*%\s*(.*)$/.exec(z);
    if (!m) return [];
    const wann = m[2]!.trim();
    return [{ anteil: Number(m[1]!.replace(',', '.')), wann, nachAbnahme: /abnahme|schlussrechnung/i.test(wann) }];
  });
}
const pz = (n: number) => `${String(Math.round(n * 100) / 100).replace('.', ',')} %`;

/** Was am Zahlungsplan nicht stimmt (leer = in Ordnung). */
export function zahlungsplanPruefen(text: unknown, verbraucher: boolean): string[] {
  const r = zahlungsplanLesen(text), aus: string[] = [];
  if (!r.length) return ['Der Zahlungsplan hat noch keine Raten (je Zeile z. B. „30 % nach Baubeginn“).'];
  const summe = r.reduce((s, x) => s + x.anteil, 0);
  if (Math.abs(summe - 100) > 0.001) aus.push(`Die Raten ergeben ${pz(summe)} statt 100 %.`);
  if (verbraucher) {
    const vorher = r.filter((x) => !x.nachAbnahme).reduce((s, x) => s + x.anteil, 0);
    if (vorher > 90.001) aus.push(`Vor der Abnahme sind ${pz(vorher)} fällig – bei Verbraucher:innen höchstens 90 % (§ 650m Abs. 1 BGB).`);
  }
  return aus;
}

/** Hinweise zur gewählten Vergütungsform (für die Karte – rechtliche Fallstricke). */
export function verguetungHinweise(v: unknown, agArt: string): string[] {
  const f = verguetungVon(v), aus: string[] = [];
  if (f === 'globalpauschal') aus.push('Global-Pauschale: Die Vollständigkeitsklausel nur einzeln aushandeln und im Protokoll festhalten. Als vorformulierte Bedingung neben einem detaillierten LV kann sie unwirksam sein (§§ 305c, 307 BGB) – dann gilt nur, was im LV steht.');
  if (f !== 'ep' && agArt === 'oeffentlich') aus.push('Öffentliche Auftraggeber:in: Pauschal nur, wenn die Leistung nach Ausführungsart und Umfang genau bestimmt ist und mit Änderungen nicht zu rechnen ist (§ 4 Abs. 1 Nr. 2 VOB/A).');
  return aus;
}

/** Text „Preis“ für das Protokoll der Angebotsbesprechung. */
export function preisText(v: unknown, pauschalsumme: unknown): string {
  const f = verguetungVon(v), s = Number(pauschalsumme) || 0;
  if (f === 'ep') return 'Die Leistungen werden nach Einheitspreisen abgerechnet.';
  return `${f === 'detailpauschal' ? 'Detail-Pauschalpreis' : 'Global-Pauschalpreis'}${s ? ` € ${eur(s)} netto zuzüglich MwSt.` : ' (Summe noch eintragen)'} – Mengenabweichungen ändern den Preis nicht.`;
}

export interface VerguetungsQuelle {
  form: unknown; pauschalsumme: unknown; summe: number; nachlass: number; lvName: string; bgb: boolean;
}
/** Vertragstext „Vergütung“. */
export function verguetungText(q: VerguetungsQuelle): string {
  const f = verguetungVon(q.form);
  if (f === 'ep') return q.summe
    ? `Einheitspreisvertrag. Abgerechnet wird nach den tatsächlich ausgeführten Mengen zu den Einheitspreisen des Angebots${q.nachlass ? `, abzüglich ${String(q.nachlass).replace('.', ',')} % Nachlass` : ''}. Vorläufige Auftragssumme: ${eur(q.summe)} € netto zuzüglich der gesetzlichen Umsatzsteuer.`
    : 'Einheitspreisvertrag nach den Einheitspreisen des Angebots.';
  const s = Number(q.pauschalsumme) || q.summe;
  const aenderung = q.bgb
    ? 'Ordnet die Auftraggeber:in eine Änderung oder zusätzliche Leistung an, wird der Pauschalpreis nach §§ 650b, 650c BGB angepasst.'
    : 'Entfallen Leistungen oder ordnet die Auftraggeber:in geänderte oder zusätzliche Leistungen an, wird der Pauschalpreis nach § 2 Abs. 4, 5 und 6 VOB/B angepasst (§ 2 Abs. 7 Nr. 2 VOB/B).';
  const zumutbar = `Weicht die ausgeführte Leistung von der vertraglich vorgesehenen so erheblich ab, dass ein Festhalten an der Pauschalsumme nicht zumutbar ist, ist auf Verlangen ein Ausgleich unter Berücksichtigung der Mehr- oder Minderkosten zu gewähren (${q.bgb ? '§ 313 BGB' : '§ 2 Abs. 7 Nr. 1 VOB/B, § 313 BGB'}).`;
  const grundlage = 'Die Einheitspreise des Angebots sind Grundlage für die Bewertung geänderter, zusätzlicher und entfallener Leistungen sowie für die Abrechnung bei vorzeitiger Beendigung.';
  const preis = `Pauschalpreis: ${eur(s)} € netto zuzüglich der gesetzlichen Umsatzsteuer${q.nachlass && !Number(q.pauschalsumme) ? ` (nach ${String(q.nachlass).replace('.', ',')} % Nachlass)` : ''}.`;
  if (f === 'detailpauschal') return [
    `Pauschalvertrag (Detail-Pauschale). ${preis}`,
    `Art und Umfang der Leistung bestimmen sich nach dem Leistungsverzeichnis „${q.lvName}“. Die dort angegebenen Mengen sind pauschaliert – Abweichungen der ausgeführten Mengen ändern den Pauschalpreis nicht${q.bgb ? '' : ' (§ 2 Abs. 7 Nr. 1 VOB/B)'}.`,
    aenderung, zumutbar, grundlage,
  ].join('\n');
  return [
    `Pauschalvertrag (Global-Pauschale). ${preis}`,
    `Geschuldet ist die vollständige, funktionsfähige Herstellung der im Leistungsverzeichnis „${q.lvName}“ und in den Vertragsunterlagen beschriebenen Leistung. Leistungen, die dafür nach den anerkannten Regeln der Technik erforderlich sind, sind mit dem Pauschalpreis abgegolten, auch wenn sie im Leistungsverzeichnis nicht einzeln aufgeführt sind. Das gilt nicht für Leistungen, die auf Anordnungen der Auftraggeber:in oder auf Änderungen der Planung nach Vertragsschluss beruhen. Diese Regelung wurde im Einzelnen ausgehandelt.`,
    `Die Mengen des Leistungsverzeichnisses sind pauschaliert – Abweichungen ändern den Pauschalpreis nicht.`,
    aenderung, zumutbar, grundlage,
  ].join('\n');
}

/** Vertragstext zu den Abschlagszahlungen bei Pauschal (Einheitspreis: null – dann gilt der bisherige Text nach Aufmaß). */
export function pauschalZahlungText(form: unknown, abrechnung: unknown, plan: unknown, bgb: boolean, verbraucher: boolean): string | null {
  if (!istPauschal(form)) return null;
  const raten = zahlungsplanLesen(plan);
  const teil = abrechnung === 'zahlungsplan' && raten.length
    ? `Abschlagszahlungen nach Zahlungsplan, jeweils in Prozent des Pauschalpreises, fällig nach Erreichen des Bautenstands und prüfbarer Rechnung:\n${raten.map((r) => `– ${pz(r.anteil)} ${r.wann}`).join('\n')}\nEine Rate wird nur fällig, wenn der Bautenstand vertragsgemäß erreicht ist${bgb ? ' (§ 632a BGB)' : ' (§ 16 Abs. 1 VOB/B)'}.`
    : `Abschlagszahlungen in Höhe des Werts der nachgewiesenen vertragsgemäßen Leistungen: je Titel bzw. Position der Leistungsstand in Prozent, bewertet mit den Anteilen am Pauschalpreis${bgb ? ' (§ 632a BGB)' : ' (§ 16 Abs. 1 VOB/B)'}.`;
  return verbraucher
    ? `${teil}\nDie Abschlagszahlungen betragen zusammen höchstens 90 % der vereinbarten Gesamtvergütung einschließlich der Vergütung für Nachtragsleistungen. Bei der ersten Abschlagszahlung leistet die Auftragnehmer:in eine Sicherheit von 5 % der Gesamtvergütung für die rechtzeitige Herstellung ohne wesentliche Mängel (§ 650m Abs. 1 und 2 BGB).`
    : teil;
}
