// Die gewählte Version je Projekt und Bereich (Gebäudemodell, Bauzeitenplan, Kosten …) – das Gerät merkt sie sich. Ohne Wahl gilt die
// gültige Version, sonst die erste. Hier im Unterbau, weil auch Bausteine sie brauchen (z. B. Verweise in einen anderen Bereich).
import { createStore } from 'solid-js/store';
import type { Zeile } from '../../kern/befehl';
import { lebende } from './abgleich';
import { holen, merken } from './speicher';

const [versionen, setVersionen] = createStore<Record<string, string>>(holen('bp_versionen', {}));
export const gewaehlteVersion = (projekt: string, bereich: string): string | undefined => versionen[`${projekt}:${bereich}`];
/** Die Version, mit der ein Bereich des Projekts gerade arbeitet: die gewählte, sonst die gültige, sonst die erste. */
export function geltendeVersion(projekt: string, bereich: string): Zeile | undefined {
  const v = lebende('version').filter((x) => x.werte.projekt === projekt && x.werte.bereich === bereich);
  return v.find((x) => x.id === gewaehlteVersion(projekt, bereich)) ?? v.find((x) => x.werte.gueltig) ?? v[0];
}
/** Die gültige Version, sonst die erste – unabhängig davon, welche man gerade ansieht: Was von selbst folgt (LV, Fensterliste, Terminplan), folgt ihr, auf dem Server wie hier. */
export function gueltigeVersion(projekt: string, bereich: string): Zeile | undefined {
  const v = lebende('version').filter((x) => x.werte.projekt === projekt && x.werte.bereich === bereich);
  return v.find((x) => x.werte.gueltig) ?? v[0];
}
export function waehleVersion(projekt: string, bereich: string, id: string): void { setVersionen(`${projekt}:${bereich}`, id); merken('bp_versionen', { ...versionen }); }
