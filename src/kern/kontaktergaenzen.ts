// Einen vorhandenen Kontakt aus eingefügtem Text ergänzen (Entscheidung 18.12.2026, Mock „Adressen ergänzen mit Strg+V“):
// – was leer ist, wird gefüllt; einmal vorhandene Angaben (Anschrift, Internet) werden ersetzt – der alte Wert steht durchgestrichen daneben;
// – was es mehrfach geben kann (Telefon, Mobil, E-Mail) kommt als weiterer Kontaktweg dazu;
// – eine Person aus der Signatur wird Ansprechpartner:in, wenn dort noch niemand steht – sonst eine weitere Person (Kontaktweg „person“)
//   mit ihren Nummern und ihrer E-Mail;
// – was keinem Feld zugeordnet wurde, bleibt als Kärtchen übrig (Drag & Drop in ein Feld).
// Reine Rechnung: läuft im Browser und in Tests gleich.
import type { KontaktVorschlag } from './kontaktlesen';
import type { Werte } from './modell';

export const ERGAENZ_FELDER = ['ansprechpartner', 'funktion', 'strasse', 'plz', 'ort', 'telefon', 'mobil', 'email', 'web', 'notiz'] as const;
export type ErgaenzFeld = typeof ERGAENZ_FELDER[number];
/** Felder, die es nur einmal gibt – ein neuer Wert ersetzt den alten */
export const EINMAL: readonly ErgaenzFeld[] = ['ansprechpartner', 'funktion', 'strasse', 'plz', 'ort', 'web'];
/** Felder, die es mehrfach geben kann – ein abweichender Wert kommt als Kontaktweg dazu */
export const MEHRFACH: readonly ErgaenzFeld[] = ['telefon', 'mobil', 'email'];

export interface Person { name: string; anrede: string; funktion: string; telefon: string; mobil: string; email: string }
export interface Ergaenzung {
  neu: Partial<Record<ErgaenzFeld, string>>;               // rot im Feld: gefüllt oder ersetzt
  dazu: { feld: 'telefon' | 'mobil' | 'email'; wert: string }[];   // weitere Kontaktwege
  person: Person | null;                                   // weitere Person (Ansprechpartner:in ist schon jemand anderes)
  rest: string[];                                          // nicht zugeordnet
}

const s = (x: unknown) => String(x ?? '').trim();
const gleich = (a: string, b: string, feld: string) => (feld === 'telefon' || feld === 'mobil' ? a.replace(/\D/g, '') === b.replace(/\D/g, '') : a.toLowerCase() === b.toLowerCase());

/** Was der Text am Kontakt ändert. vorhandeneWege: schon eingetragene weitere Nummern und E-Mails (damit nichts doppelt kommt). */
export function ergaenzung(alt: Werte, v: KontaktVorschlag, rest: string[], vorhandeneWege: string[] = []): Ergaenzung {
  const e: Ergaenzung = { neu: {}, dazu: [], person: null, rest: [...rest] };
  const schonDa = (feld: string, w: string) => gleich(s(alt[feld]), w, feld) || vorhandeneWege.some((x) => gleich(x, w, feld));
  // die Person: leer → Ansprechpartner:in; dieselbe → nichts; eine andere → weitere Person mit ihren Wegen
  const andere = !!v.ansprechpartner && !!s(alt.ansprechpartner) && !gleich(s(alt.ansprechpartner), v.ansprechpartner, 'ansprechpartner');
  if (v.ansprechpartner && !s(alt.ansprechpartner)) { e.neu.ansprechpartner = v.ansprechpartner; if (v.funktion && !s(alt.funktion)) e.neu.funktion = v.funktion; }
  if (andere) e.person = { name: v.ansprechpartner, anrede: v.anrede, funktion: v.funktion, telefon: v.telefon, mobil: v.mobil, email: v.email };
  // die Anschrift gehört zusammen: weicht ein Teil ab, kommt die ganze neue
  const anschrift = (['strasse', 'plz', 'ort'] as const).filter((f) => v[f]);
  if (anschrift.some((f) => !gleich(s(alt[f]), v[f], f))) for (const f of anschrift) if (!gleich(s(alt[f]), v[f], f)) e.neu[f] = v[f];
  if (v.web && !gleich(s(alt.web).replace(/^https?:\/\//, ''), v.web.replace(/^https?:\/\//, ''), 'web')) e.neu.web = v.web;
  // Nummern und E-Mail: bei einer weiteren Person gehören sie ihr; sonst leer → füllen, anders → dazu
  if (!andere) for (const f of MEHRFACH as ('telefon' | 'mobil' | 'email')[]) {
    const w = v[f]; if (!w || schonDa(f, w)) continue;
    if (!s(alt[f])) e.neu[f] = w; else e.dazu.push({ feld: f, wert: w });
  }
  return e;
}
