// Papierkorb: was der Server je Schritt liefert (server/papierkorb.ts) und die Seite zeigt (ui/papierkorb.tsx).
export interface PapierkorbEintrag { objekt: string; id: string; name: string; projekt: string | null }
/** Ein Schritt: gleiche Person, gleicher Zeitpunkt – was zusammen gelöscht wurde. kopf: das Ganze (das LV, nicht einer seiner Preise);
 *  eintraege: zuletzt Gelöschtes zuerst – in dieser Folge kommt es zurück. */
export interface PapierkorbSchritt { zeit: string; wer: string; kopf: PapierkorbEintrag; eintraege: PapierkorbEintrag[] }
/** Das Ganze in einem Schritt: gehört selbst zu nichts, was mitging, und anderes daraus gehört zu ihm; sonst, was zuerst gelöscht wurde.
 *  gehoertZu: zu welchen Objektarten eine gehört (Projekt, Verweise mit „eltern“). */
export function kopfVon<E extends { objekt: string }>(eintraege: E[], gehoertZu: (objekt: string) => string[]): E {
  const arten = new Set(eintraege.map((e) => e.objekt)), oben = (o: string) => gehoertZu(o).filter((z) => z !== o && arten.has(z));
  const kinder = new Map<string, number>();
  for (const a of arten) for (const z of oben(a)) kinder.set(z, (kinder.get(z) ?? 0) + 1);
  const ganze = [...arten].filter((a) => !oben(a).length && kinder.has(a)).sort((a, b) => kinder.get(b)! - kinder.get(a)!);
  return eintraege.findLast((e) => e.objekt === ganze[0]) ?? eintraege.at(-1)!;
}
