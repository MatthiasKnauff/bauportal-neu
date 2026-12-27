// Das Ergebnis des Assistenten in Worten (KI-Schicht; Rolle der KI nach dem Konzept, 22.12.2026: „Streuung erklären, beste Rückfrage nennen“). Gerechnet ist
// alles vorher: Hier steht nur, was die KI zu lesen bekommt, und die Prüfung, dass sie keine eigene Zahl dazutut. Reine Rechnung, ohne KI.

/** Eine offene Angabe oder Entscheidung: wie viel der Streuung sie klärt und was jede Antwort bedeutet – alles schon in Worten. */
export interface OffeneAngabe { name: string; klaert: string; antworten: string[] }
export interface Ergebnislage { haus: string[]; zwecke: string[]; geplant: string[]; werte: [string, string][]; spanne: [string, string][]; entscheidungen: boolean; offen: OffeneAngabe[]; hinweise: string[] }

/** Was die KI bekommt: die Ergebnisse, wie sie im Assistenten stehen – ohne Projekt, Anschrift und Namen. */
export const erklaerText = (l: Ergebnislage): string => [
  ['Gebäude:', ...l.haus], ['Zweck der Rechnung:', ...l.zwecke], ['Geplant ist:', ...(l.geplant.length ? l.geplant : ['noch nichts'])],
  ['Ergebnis (8 von 10 möglichen Fällen liegen in der Spanne):', ...l.werte.map((x) => x.join(': '))], ['Woher die Spanne kommt:', ...l.spanne.map((x) => x.join(': '))],
  [l.entscheidungen ? 'Noch nicht entschieden, das Wichtigste zuerst:' : 'Noch offene Fragen zum Haus, die wichtigste zuerst:', ...(l.offen.length ? l.offen.map((o) => `${o.name} – klärt ${o.klaert}; ${o.antworten.join(', ')}`) : ['nichts, was das Ergebnis merklich ändert'])],
  ...(l.hinweise.length ? [['Zu beachten:', ...l.hinweise]] : []),
].filter((x) => x.length > 1).map(([titel, ...zeilen]) => `${titel}\n${zeilen.map((z) => `- ${z}`).join('\n')}`).join('\n\n');

const zahlenIn = (t: string): string[] => (t.match(/\d+(?:\.\d{3})*(?:,\d+)?/g) ?? []).map((z) => z.replace(/\./g, '').replace(/(,\d*?)0+$/, '$1').replace(/,$/, ''));
/** Zahlen in der Antwort, die im Text für die KI nicht vorkommen – mit einer solchen wird die Erklärung nicht gezeigt. */
export function fremdeZahlen(antwort: string, gefragt: string): string[] { const da = new Set(zahlenIn(gefragt)); return [...new Set(zahlenIn(antwort).filter((z) => !da.has(z)))]; }
