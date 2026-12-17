// Stellschrauben des Löschassistenten (ui/baukasten/loeschassistent.tsx) für die AVA (17.12.2026): Nachträge, Rechnungen, Zahlungen und das
// laufende Aufmaß gehören zum beauftragten (oder ruhenden) Angebot; eine Rechnung trägt die späteren ihres LV (sie bauen auf ihr auf);
// geprüfte oder bezahlte Rechnungen gehen nur mit dem eingetippten Namen der Firma; geht das beauftragte Angebot, ohne dass das LV mitgeht,
// steht das LV wieder in der Ausschreibung.
import type { Zeile } from '../kern/befehl';
import type { Ref } from '../kern/loeschkette';
import { loeschAssistent, loeschKette } from './baukasten/loeschassistent';
import type { Knopf } from './baukasten/menueleiste';
import { darf } from './unterbau/api';
import { lebendeMit, sicht } from './unterbau/abgleich';
import { geprueft as istGeprueft } from '../module/ava/aufmass';
import { rechnungenVon } from './rechnungpruefen';
import { datumText } from '../kern/datum';
import { geld as eur } from '../kern/werttext';

const firma = (id: unknown) => String(sicht.kontakt?.[String(id ?? '')]?.werte.name ?? '');
const refs = (objekt: string, l: Zeile[]): Ref[] => l.map((z) => ({ objekt, id: z.id }));
const auftragVon = (a: Zeile) => { const lv = sicht.lv?.[String(a.werte.lv ?? '')]; return a.werte.beauftragt === true || lv?.werte.auftrag_ruht === a.id ? lv : undefined; };

loeschKette.angebot = {
  // alles von dieser Firma im Projekt (Wunsch 17.12.2026: „alles von einem Bieter löschen“): die übrigen Angebote derselben Firma, je mit ihrer Kette
  geschwister: (z) => { const b = String(z.werte.bieter ?? ''); if (!b) return undefined;
    const refs = lebendeMit('angebot', 'bieter', b).filter((x) => x.id !== z.id && x.werte.projekt === z.werte.projekt).map((x) => ({ objekt: 'angebot', id: x.id }));
    return refs.length ? { titel: `alles von ${String(sicht.kontakt?.[b]?.werte.name ?? 'dieser Firma')} in diesem Projekt`, refs } : undefined; },
  kinder: (a) => { const lv = auftragVon(a); if (!lv) return [];
    const R = rechnungenVon(lv.id);
    return [...refs('nachtrag', lebendeMit('nachtrag', 'lv', lv.id)), ...(R[0] ? [{ objekt: 'rechnung', id: R[0].id }] : refs('aufmass', lebendeMit('aufmass', 'lv', lv.id).filter((x) => !x.werte.rechnung))),
      ...refs('zahlung', lebendeMit('zahlung', 'lv', lv.id))]; },
  info: (a) => { const lv = sicht.lv?.[String(a.werte.lv ?? '')];
    return a.werte.beauftragt === true ? `beauftragt${a.werte.auftragsdatum ? ` am ${datumText(String(a.werte.auftragsdatum))}` : ''}` : lv?.werte.auftrag_ruht === a.id ? 'Auftrag ruht' : a.werte.eingang ? 'Angebot eingegangen' : ''; },
  dazu: (a, alle) => { const lv = sicht.lv?.[String(a.werte.lv ?? '')]; if (!lv || alle.has(lv.id)) return [];
    return a.werte.beauftragt === true ? [{ objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'versendet', auftrag_ruht: null } }]
      : lv.werte.auftrag_ruht === a.id ? [{ objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { auftrag_ruht: null } }] : []; },
};
loeschKette.rechnung = {
  kinder: (r) => { const R = rechnungenVon(String(r.werte.lv ?? '')), i = R.findIndex((x) => x.id === r.id);
    return i >= 0 && i < R.length - 1 ? [{ objekt: 'rechnung', id: R[i + 1]!.id }] : refs('aufmass', lebendeMit('aufmass', 'lv', String(r.werte.lv ?? '')).filter((x) => !x.werte.rechnung)); },
  // die Firma der Rechnung, sonst die des Auftrags
  bestaetigen: (r) => (istGeprueft(r) || r.werte.status === 'bezahlt' ? firma(r.werte.firma) || firma(lebendeMit('angebot', 'lv', String(r.werte.lv ?? '')).find((a) => a.werte.beauftragt === true)?.werte.bieter) || 'löschen' : undefined),
  info: (r) => [r.werte.status === 'bezahlt' ? 'bezahlt' : istGeprueft(r) ? 'geprüft' : 'offen', r.werte.datum ? datumText(String(r.werte.datum)) : '', r.werte.betrag != null && r.werte.betrag !== '' ? `${eur(Number(r.werte.betrag))} €` : ''].filter(Boolean).join(' · '),
};

/** „Löschen …“ in jeder Ansicht der AVA (Wunsch 17.12.2026: immer oben rechts erreichbar): der gewählte Eintrag (Rechnung, Angebot, Auftrag …),
 *  sonst das LV der Ansicht – im Löschassistenten, wo die übrigen Stufen der Kette wählbar sind. */
export const avaLoeschenKnopf = (gewaehlt: () => Ref | null | undefined, lv: () => Zeile | null | undefined): Knopf[] =>
  (gewaehlt() || lv()) && darf('lv', 'loeschen') ? [{ titel: 'Löschen …', zeichen: 'loeschen', gruppe: 'Löschen', rot: true, rechts: true,
    tun: () => { const g = gewaehlt(); loeschAssistent(g ?? { objekt: 'lv', id: lv()!.id }); } }] : [];
