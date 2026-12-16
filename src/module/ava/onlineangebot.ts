// Online-Angebote ungeprüft bis zur Freischaltung (16.12.2026): was eine Bieter:in im Partnerportal abgibt oder speichert, steht im Bauportal
// sofort da – gewertet und vergeben wird aber erst, wenn ein:e Mitarbeiter:in es angesehen und freigeschaltet hat. Jeder neue Stand aus dem
// Partnerportal hebt die Freischaltung auf (server/partnerangebotbuero.ts). Eine Stelle für die Regel, Oberfläche und Tests gleich.
import type { Werte } from '../../kern/modell';

/** Kam das Angebot online und ist noch nicht freigeschaltet? */
export const onlineUngeprueft = (w: Werte): boolean => !!w.online && !w.online_frei;
/** Text der Freischaltung, z. B. „16.12.2026 17:40 · Matthias Knauff“ */
export const freischaltText = (wann: Date, wer: string): string =>
  `${wann.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).replace(',', '')} · ${wer}`;
