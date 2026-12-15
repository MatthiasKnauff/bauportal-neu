// Die Pläne eines Projekts (wie in Pläne & Dateien → Pläne): Dateien des Projektordners geordnet nach den Plan-Einstellungen des
// Büros, mit dem Gewerk von Hand je Plan und ohne die Ordner, die keine Pläne enthalten. Eine Stelle für die Planliste und die Dateiwahl.
import { createMemo } from 'solid-js';
import { PLAN_EINSTELLUNG_ID } from '../module/dateien/beipackzettel';
import { ohnePlaene, ordnen, planEinstellung, planMuster, planordnerIn, type Datei } from '../module/dateien/planname';
import { lebende, sicht } from './unterbau/abgleich';
import { projektKuerzel } from '../kern/ablageordner';

export function projektPlaene(projekt: () => string | undefined, dateien: () => Datei[]) {
  const E = createMemo(() => planEinstellung(sicht.plan_einstellung?.[PLAN_EINSTELLUNG_ID]?.werte));
  const zuordnung = createMemo(() => Object.fromEntries(lebende('plan_gewerk').filter((z) => z.werte.projekt === projekt()).map((z) => [String(z.werte.plan), String(z.werte.gewerk ?? '')])));
  // Ordner ohne Pläne (wie bisher je Projekt wählbar, ab Werk Fotos und Bautagebuch)
  const pp = () => lebende('plan_projekt').find((s) => s.werte.projekt === projekt());
  const ausEigen = () => pp()?.werte.aus_eigen === true, aus = () => String(pp()?.werte.aus ?? '').split('\n').filter(Boolean);
  // ab Werk nur der Planordner (Wunsch 14.12.2026): Ablage-Rolle „Pläne“ mit der Regel des Büros, wie der Ordner im Projekt heißt
  const planordner = createMemo(() => planordnerIn(dateien(), planMuster(String(lebende('ablageregel').find((x) => x.werte.rolle === 'plaene')?.werte.ordner ?? '')),
    projektKuerzel(sicht.projekt?.[projekt() ?? '']?.werte)));
  const plaene = createMemo(() => ordnen(dateien().filter((d) => !ohnePlaene(d.pfad, ausEigen(), aus(), planordner())), E(), zuordnung()));
  return { E, zuordnung, pp, ausEigen, aus, plaene, planordner };
}
