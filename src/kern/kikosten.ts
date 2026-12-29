// Kosten der KI (Anbieter außerhalb): aus den Tokens im Protokoll des KI-Ausgangs und den Preisen der Anbindung.
// Reine Rechnung – der Server prüft damit den Kostendeckel, die Verwaltung zeigt den Verbrauch.

import { rund2 } from './werttext';
export interface Preise { preis_ein?: unknown; preis_aus?: unknown; preis_suche?: unknown }
/** Was Anfragen verbraucht haben: Tokens hinein und heraus, Suchen im Internet (die rechnen die Anbieter einzeln ab). */
export interface Verbrauch { ein: number; aus: number; suchen?: number }
const zahl = (w: unknown) => (typeof w === 'number' ? w : Number(w) || 0);

/** Kosten in € (Preise in € je 1 Mio. Tokens, die Netzsuche je 1.000 Suchen). */
export const kosten = (v: Verbrauch, p: Preise) => (v.ein * zahl(p.preis_ein) + v.aus * zahl(p.preis_aus)) / 1e6 + ((v.suchen ?? 0) * zahl(p.preis_suche)) / 1000;

/** Ist der Kostendeckel des Monats erreicht? Ohne Deckel (leer oder 0) nie. */
export const deckelErreicht = (monatEuro: number, deckel: unknown) => zahl(deckel) > 0 && monatEuro >= zahl(deckel);

/** Restguthaben: aufgeladen minus Verbrauch seit der Aufladung – ohne Aufladung unbekannt. */
export const guthaben = (aufgeladen: unknown, seitherEuro: number) => (zahl(aufgeladen) > 0 ? rund2(zahl(aufgeladen) - seitherEuro) : null);
