// Kostenliste des Büros lesen (20.12.2026, aus den Excel-Kostenlisten A400 … A481): je Rechnung eine Zeile mit FIRMA, GEWERK und dem
// Betrag brutto in einer der Spalten ROHBAU · AUSBAU · INSTALLATION · GERÄT · AUSSENANL. · NEBENKOSTEN. Ergebnis: Summen je Gewerk
// (Spalte GEWERK, sonst der Firmenname ohne Rechnungsnummern), die Spaltensummen und die Nebenkosten getrennt – als Vergleichsprojekt.
// Reine Rechnung: im Browser und in den Tests gleich; die Datei wird nur gelesen, nie gespeichert.
/** Zahl aus einer Excel-Zelle: Excel liefert „14812.74“ (Punkt), von Hand getippt steht „14.812,74“ da. */
export function zelleZahl(t: string): number | null {
  const x = t.trim().replace(/\s|€/g, ''); if (!x) return null;
  const v = /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(x) ? Number(x.replace(/\./g, '').replace(',', '.')) : NaN;
  return Number.isFinite(v) ? v : null;
}

export interface Kostenliste {
  projekt: string;                     // „A476 Sundernholz 92, Essen“ aus der Kopfzeile
  nummer: string;                      // „A476“
  gewerke: { gewerk: string; brutto: number }[];
  spalten: Record<string, number>;     // Rohbau, Ausbau, Installation, Gerät, Außenanlagen, Nebenkosten
  brutto: number;                      // Summe aller Beträge ohne Nebenkosten
  nebenkosten: number;
  zeilen: number;                      // gelesene Rechnungszeilen
  hinweise: string[];
}

const SPALTEN: [RegExp, string][] = [[/rohbau/i, 'Rohbau'], [/ausbau/i, 'Ausbau'], [/installation/i, 'Installation'], [/ger[äa]t/i, 'Gerät'], [/aussenanl|außenanl/i, 'Außenanlagen'], [/nebenkosten/i, 'Nebenkosten']];
const SUMMENZEILE = /zwischensumme|übertrag|uebertrag|^summe|kontrollsumme|gesamt ohne/i;

/** Firma ohne „1. Abschlagsrechnung“, „Schlussrechnung“, „RE 24-00634“ … – so landen alle Rechnungen einer Firma unter einem Namen. */
export function firmenName(t: string): string {
  return t.replace(/\b\d+\.\s*(?:abschlag|teil)?(?:s|z)?(?:rechnung|zahlung|ab)\b/gi, '').replace(/\b(?:abschlag|teil|schluss|regie)s?(?:rechnung|zahlung)\b/gi, '').replace(/\b(?:\d+\.\s*)?(?:ab|rg|re)\b\.?/gi, '')
    .replace(/\b\d{2}-\d{4,}\b/g, '').replace(/\bfreigabe sicherheit\b/gi, '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
}

export function kostenlisteLesen(zeilen: string[][]): Kostenliste {
  const hinweise: string[] = [];
  const kopfNr = zeilen.findIndex((z) => z.some((c) => /^firma$/i.test(c.trim())) && z.some((c) => /gesamt|rohbau/i.test(c)));
  if (kopfNr < 0) throw new Error('Das ist keine Kostenliste des Büros – die Kopfzeile mit FIRMA, GEWERK, ROHBAU … fehlt.');
  const kopf = zeilen[kopfNr]!;
  const sp = (rx: RegExp) => kopf.findIndex((c) => rx.test(c));
  const iFirma = sp(/^firma$/i), iGewerk = sp(/^gewerk$/i), iGesamt = sp(/g\s*e\s*s\s*a\s*m\s*t/i);
  const betragSpalten = SPALTEN.map(([rx, name]) => [sp(rx), name] as const).filter(([i]) => i >= 0);
  // Projekt aus den Zeilen über dem Kopf: „PROJEKT: | A476 Sundernholz 92, Essen“
  let projekt = '', nummer = '';
  for (const z of zeilen.slice(0, kopfNr)) { const i = z.findIndex((c) => /projekt/i.test(c)); if (i >= 0) { projekt = z[i]!.replace(/projekt:?/i, '').trim() || z.slice(i + 1).map((c) => c.trim()).find((c) => c && !/^gk3$/i.test(c)) || ''; break; } }
  const m = /^([A-Z]\s?\d{3,4})\b/.exec(projekt); if (m) { nummer = m[1]!.replace(/\s/g, ''); projekt = projekt.slice(m[0].length).replace(/^[\s,–-]+/, '').replace(/\s+/g, ' ').trim(); }
  const je = new Map<string, number>(), spalten: Record<string, number> = {};
  let brutto = 0, nebenkosten = 0, n = 0;
  for (const z of zeilen.slice(kopfNr + 1)) {
    const firma = (z[iFirma] ?? '').trim(), gewerk = iGewerk >= 0 ? (z[iGewerk] ?? '').trim() : '';
    if (!firma || SUMMENZEILE.test(firma)) continue;
    // der Betrag der Zeile: die erste belegte Betragsspalte (nicht die laufende Gesamtsumme)
    let betrag: number | null = null, spalte = '';
    for (const [i, name] of betragSpalten) { const v = zelleZahl(z[i] ?? ''); if (v != null && v !== 0) { betrag = v; spalte = name; break; } }
    if (betrag == null) continue;
    n++;
    spalten[spalte] = (spalten[spalte] ?? 0) + betrag;
    if (spalte === 'Nebenkosten') { nebenkosten += betrag; continue; }
    brutto += betrag;
    const schluessel = gewerk || firmenName(firma) || firma;
    je.set(schluessel, (je.get(schluessel) ?? 0) + betrag);
  }
  if (!n) hinweise.push('Keine Rechnungszeilen mit Betrag gefunden.');
  // Kontrolle gegen die Summenzeile der Liste (ZWISCHENSUMME/Summe in der Spalte GESAMT) – die Summenformel umfasst oft nicht alle Zeilen
  const summenzeile = zeilen.slice(kopfNr + 1).find((z) => /zwischensumme|^summe/i.test((z[iFirma] ?? '').trim()));
  const genannt = summenzeile && iGesamt >= 0 ? zelleZahl(summenzeile[iGesamt] ?? '') : null;
  if (genannt != null && genannt > 0 && Math.abs(genannt - (brutto + nebenkosten)) > Math.max(5, (brutto + nebenkosten) * 0.01)) hinweise.push(`Die Summenzeile der Liste nennt ${genannt.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €, die ${n} Rechnungszeilen ergeben ${(brutto + nebenkosten).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € – die Summenformel der Liste umfasst wohl nicht alle Zeilen; übernommen wird die Summe der Zeilen.`);
  const gewerke = [...je].map(([gewerk, b]) => ({ gewerk, brutto: Math.round(b * 100) / 100 })).sort((a, b) => b.brutto - a.brutto);
  return { projekt, nummer, gewerke, spalten, brutto: Math.round(brutto * 100) / 100, nebenkosten: Math.round(nebenkosten * 100) / 100, zeilen: n, hinweise };
}

/** Text für das Feld „Summen je Gewerk“ – eine Zeile je Gewerk. */
export const gewerkeText = (k: Kostenliste) => k.gewerke.map((g) => `${g.gewerk}: ${g.brutto.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`).join('\n');
