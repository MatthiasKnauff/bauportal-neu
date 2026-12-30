// Die Kostenermittlungen eines Projekts und ihr festgehaltener Stand – für jede Stelle, die nur die Zahlen braucht (Startseite, Honorar, Kennwerte).
import { ansaetzeAus, einstellungen, kostenzeilen, rechnen, standLesen, type Einstellungen, type Ergebnis } from '../module/baukosten/rechnen';
import { lebende, lebendeMit } from './unterbau/abgleich';

/** Kostenermittlungen (Versionen) eines Projekts – die gültige zuerst. */
export const kostenVersionen = (projekt: string) => lebende('version').filter((v) => v.werte.projekt === projekt && v.werte.bereich === 'baukosten')
  .sort((a, b) => Number(b.werte.gueltig === true) - Number(a.werte.gueltig === true) || String(a.werte.name).localeCompare(String(b.werte.name), 'de'));
/** Festgehaltener Stand der Kostenermittlung eines Projekts (gültige Version, sonst die erste): Kennwerte eigener Projekte, Budget in „Alles offen“. */
export function festerStand(projekt: string): { id: string; ergebnis: Ergebnis; e: Einstellungen } | null {
  const kv = kostenVersionen(projekt)[0], ke = kv && lebende('kostenermittlung').find((k) => k.werte.version === kv.id), st = ke && standLesen(ke.werte.stand);
  if (!kv || !ke || !st) return null;
  const e = einstellungen(ke.werte);
  return { id: ke.id, ergebnis: rechnen(kostenzeilen(st, ansaetzeAus(lebendeMit('kostenansatz', 'version', kv.id))), e), e };
}
