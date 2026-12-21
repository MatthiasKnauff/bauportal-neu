// Ein gelesenes Firmenangebot prüfen, bevor es übernommen wird (17.12.2026, aus den Angeboten Gertz, Assenmacher, Wilhelmi):
// rechnet Menge × EP den GP, fehlen Preise, stimmt die Summe der Firma, steht ein Betrag ohne Menge und EP doppelt da, und welche
// Bedingungen stehen im Text (nach Aufwand, Vorauszahlung, eigene AGB …). Nur Hinweise – entschieden wird im Büro.
import { zahlAus, type Vorschlag } from './lvlesen';

export interface Befund { art: 'rechnung' | 'preis' | 'summe' | 'doppelt' | 'bedingung' | 'ocr'; oz: string | null; text: string }

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const rund = (n: number) => Math.round(n * 100) / 100;

/** Bedingungen, die im Angebot stehen können und vor dem Auftrag auffallen sollen */
const BEDINGUNGEN: [RegExp, string][] = [
  [/nach (?:tats[äa]chlichem |dem )?aufwand/i, 'Abrechnung nach Aufwand'],
  [/stundenlohn|regiearbeit|regiestunde/i, 'Stundenlohnarbeiten'],
  [/vorauszahlung|vorkasse|anzahlung|abschlag bei auftrag|vor (?:arbeits|bau|montage)beginn.*\d+\s*%|\d+\s*%.*vor (?:arbeits|bau|montage)beginn/i, 'Vorauszahlung oder Anzahlung'],
  [/zahlbar sofort|sofort (?:fällig|zahlbar)|sofort ohne abzug/i, 'Zahlung sofort'],
  [/ohne (?:jeden |jeglichen )?abzug/i, 'kein Skonto (ohne Abzug)'],
  [/\bagb\b|allgemeinen? (?:geschäfts|liefer|verkaufs)(?:-? ?und \w+)?bedingungen/i, 'eigene Geschäftsbedingungen'],
  [/zuschl[aä]ge?\b.*%|%.*zuschl[aä]g|\d\s*%\s+(?:pauschale|aufschlag|zuschlag)/i, 'prozentuale Zuschläge oder Pauschalen'],
  [/preis(?:e)? (?:freibleibend|unverbindlich)|freibleibend/i, 'Preise freibleibend'],
  [/gültig (?:bis|für \d+)|bindefrist/i, 'befristetes Angebot'],
];

/** Die Summe der Firma: die letzte Zeile mit „Summe … netto“ bzw. „Nettosumme“ und einer Zahl darin */
function summeDerFirma(texte: string[]): number | null {
  for (let i = texte.length - 1; i >= 0; i--) {
    const t = texte[i]!;
    if (!/(?:summe|gesamt)\w*\W+(?:\w+\W+)?netto|netto\w*\W*(?:summe|betrag)|gesamtbetrag netto|angebotssumme(?! brutto)/i.test(t) || /brutto|mwst|ust/i.test(t)) continue;
    const z = t.split(/\s+/).map(zahlAus).filter((x): x is number => x !== null);
    if (z.length) return z[z.length - 1]!;
  }
  return null;
}

export function angebotPruefen(v: Vorschlag[], texte: string[], ocr?: { ocr: boolean; ocrGuete?: number }): Befund[] {
  const b: Befund[] = [], pos = v.filter((x) => x.art === 'normal');
  // Güte der Texterkennung (20.12.2026): unter 60 lohnt sich das Weiterrechnen mit den Zahlen nicht
  if (ocr?.ocr && ocr.ocrGuete != null && ocr.ocrGuete < 60) b.push({ art: 'ocr', oz: null, text: `Texterkennung nur ${ocr.ocrGuete} % – die Zahlen sind zu unsicher zum Weiterrechnen, bitte von Hand prüfen` });
  for (const x of v) {
    if (x.art === 'titel' || x.art === 'hinweis') continue;
    if (x.gp !== null && x.ep !== null && x.menge !== null && Math.abs(rund(x.ep * x.menge) - x.gp) > 0.01)
      b.push({ art: 'rechnung', oz: x.oz, text: `Menge × EP = ${eur(rund(x.ep * x.menge))}, die Firma schreibt ${eur(x.gp)}` });
    else if (x.gp !== null && x.ep === null && x.menge === null) b.push({ art: 'preis', oz: x.oz, text: `${eur(x.gp)} ohne Menge und EP` });
    else if (x.ep === null && x.gp === null && x.art === 'normal') b.push({ art: 'preis', oz: x.oz, text: 'ohne Preis' });
  }
  // ein Betrag ohne Menge und EP, der genauso schon an einer anderen Position steht (Gertz: kopiert und doppelt gerechnet) –
  // gleiche Fenster in verschiedenen Räumen sind dagegen normal und kein Befund
  for (const x of pos) {
    if (x.gp === null || x.ep !== null || x.menge !== null) continue;
    const vor = pos.find((y) => y !== x && (y.gp ?? (y.ep !== null && y.menge !== null ? rund(y.ep * y.menge) : null)) === x.gp);
    if (vor) b.push({ art: 'doppelt', oz: x.oz, text: `gleicher Betrag wie Pos. ${vor.oz} – doppelt gerechnet?` });
  }
  const summe = rund(pos.reduce((s, x) => s + (x.gp ?? (x.ep !== null && x.menge !== null ? x.ep * x.menge : 0)), 0)), firma = summeDerFirma(texte);
  // die Summe der Firma kann brutto sein, ohne dass es dasteht (Gertz: „Summe“ = netto × 1,19)
  const brutto = firma !== null && [1.19, 1.07].some((f) => Math.abs(firma - summe * f) <= 0.05);
  if (firma !== null && summe && !brutto && Math.abs(firma - summe) > 0.01)
    b.push({ art: 'summe', oz: null, text: `Summe der Positionen ${eur(summe)}, die Firma schreibt ${eur(firma)} (${firma > summe ? '+' : ''}${eur(rund(firma - summe))})` });
  for (const [rx, was] of BEDINGUNGEN) {
    const t = texte.find((z) => rx.test(z));
    if (t) b.push({ art: 'bedingung', oz: null, text: `${was}: „${t.trim().length > 90 ? t.trim().slice(0, 88) + ' …' : t.trim()}“` });
  }
  return b;
}
