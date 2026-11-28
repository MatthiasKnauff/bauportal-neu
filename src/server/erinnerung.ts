// Erinnerung zur Frist der Bautagebuch-Einträge (module/bautagebuch/erinnerung.ts): Wer eine Frist setzt, wird daran erinnert.
// Die Erinnerung ist eine Nachricht im Postausgang (Art „Erinnerung“, fällig am Tag der Frist) – die zentrale Versandstelle bündelt
// und verschickt sie. Ändert sich die Frist oder wird der Eintrag erledigt bzw. gelöscht, ändert sich die wartende Erinnerung mit.
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { erinnerungFuer } from '../module/bautagebuch/erinnerung';
import { NT_FRISTEN, nachtragsErinnerung } from '../module/ava/nachtragsablauf';
import { regelAnmelden } from './protokoll';

export function erinnerungsregelnAnmelden(): void {
  // Fristen der Nachtragsakte (Prüfablauf): je Frist eine wartende Erinnerung an die Person, die sie gesetzt hat – sie fällt weg,
  // sobald der Nachtrag die Stufe danach erreicht (module/ava/nachtragsablauf.ts)
  regelAnmelden('nachtrag', 'erinnerung', {
    async vor(c, b, vorher, werte) {
      if (werte && NT_FRISTEN.some((f) => f.feld in werte && (b.art === 'anlegen' || werte[f.feld] !== vorher?.[f.feld])))
        werte.erinnern = String((await c.query('select bp_ich() as ich')).rows[0].ich ?? '') || null;
    },
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !werte) return [];
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte, aus: Befehl[] = [];
      const pr = e.projekt ? (await c.query('select nummer, name from o_projekt where id = $1', [e.projekt])).rows[0] : undefined;
      const lv = e.lv ? (await c.query('select nummer, name from o_lv where id = $1', [e.lv])).rows[0] : undefined;
      const an = b.art === 'loeschen' ? [] : await empfaenger(c, e.erinnern, e.projekt);
      for (const f of NT_FRISTEN) {
        const soll = an.length && b.art !== 'loeschen' ? nachtragsErinnerung(e, f.feld, [pr?.nummer, pr?.name].filter(Boolean).join(' '), [lv?.nummer, lv?.name].filter(Boolean).join(' ')) : null;
        aus.push(...await abgleichen(c, b, `nachtrag|${b.objektId}|${f.feld}`, soll, an, b.art === 'anlegen' || f.feld in (werte ?? {}) || 'erinnern' in (werte ?? {}), e.projekt ?? null));
      }
      return aus;
    },
  });
  regelAnmelden('bericht_eintrag', 'erinnerung', {
    async vor(c, b, vorher, werte) {
      // die Frist setzt jemand: diese Person wird erinnert (ohne Frist niemand)
      if (werte && 'frist' in werte && (b.art === 'anlegen' || werte.frist !== vorher?.frist))
        werte.erinnern = werte.frist ? String((await c.query('select bp_ich() as ich')).rows[0].ich ?? '') || null : null;
    },
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !werte) return [];
      const quelle = `bericht_eintrag|${b.objektId}`;
      if (b.art === 'loeschen') return abgleichen(c, b, quelle, null, [], false, null);
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte;
      const pr = e.projekt ? (await c.query('select nummer, name from o_projekt where id = $1', [e.projekt])).rows[0] : undefined;
      const be = e.bericht ? (await c.query('select nummer, datum from o_tagesbericht where id = $1', [e.bericht])).rows[0] : undefined;
      const an = await empfaenger(c, e.erinnern, e.projekt);
      const soll = an.length ? erinnerungFuer(e, [pr?.nummer, pr?.name].filter(Boolean).join(' '), { nummer: be?.nummer, datum: be?.datum }) : null;
      // neu nur, wenn die Frist (oder wer erinnert wird) gerade gesetzt wurde oder der Eintrag wieder offen ist – nicht nach jeder Textänderung
      const neu = b.art === 'anlegen' || 'frist' in (werte ?? {}) || 'erinnern' in (werte ?? {}) || (werte?.erledigt === false && vorher?.erledigt === true);
      return abgleichen(c, b, quelle, soll, an, neu, e.projekt ?? null);
    },
  });
}

type Abfrage = { query: (sql: string, werte?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
/** An wen eine Erinnerung geht: wer die Frist gesetzt hat – mit der Einstellung „an mich und die Bauleitung des Projekts“ auch die
 *  Mitglieder des Projekts. */
async function empfaenger(c: Abfrage, wer: unknown, projekt: unknown): Promise<string[]> {
  const setzer = wer ? (await c.query('select email, erinnerung from o_benutzer where id = $1 and not geloescht and not gesperrt', [wer])).rows[0] : undefined;
  const weitere = setzer?.erinnerung === 'bauleitung' && projekt ? (await c.query(`select b.email from o_projekt_mitglied m join o_benutzer b on b.id = m.benutzer
    where m.projekt = $1 and not m.geloescht and not b.geloescht and not b.gesperrt and b.id <> $2`, [projekt, wer])).rows.map((z) => String(z.email ?? '')) : [];
  return [...new Set([String(setzer?.email ?? ''), ...weitere].map((x) => x.trim().toLowerCase()).filter((x) => x.includes('@')))];
}
/** Die wartende Erinnerung einer Quelle auf den Sollstand bringen: ändern, verwerfen oder (neu gesetzt) anlegen – je Empfänger:in eine. */
async function abgleichen(c: Abfrage, b: Befehl, quelle: string, soll: { betreff: string; text: string; faellig: string } | null, an: string[], neu: boolean, projekt: unknown): Promise<Befehl[]> {
  const warten = (await c.query("select id, an from o_nachricht where quelle = $1 and stand = 'wartet' and not geloescht", [quelle])).rows.map((z) => ({ id: String(z.id), an: String(z.an).trim().toLowerCase() }));
  const folge = (objektId: string, art: Befehl['art'], w: Werte): Befehl => ({ id: randomUUID(), objekt: 'nachricht', art, objektId, werte: w, gesehen: b.gesehen });
  if (!soll) return warten.map((x) => folge(x.id, 'aendern', { stand: 'verworfen' }));
  const w: Werte = { betreff: soll.betreff, text: soll.text, faellig: soll.faellig };
  return [
    ...warten.map((x) => (an.includes(x.an) ? folge(x.id, 'aendern', w) : folge(x.id, 'aendern', { stand: 'verworfen' }))),
    ...(neu || warten.length ? an.filter((a) => !warten.some((x) => x.an === a)).map((a) => folge(randomUUID(), 'anlegen', { ...w, an: a, art: 'erinnerung', stand: 'wartet', projekt: (projekt as string | null) ?? null, quelle })) : []),
  ];
}
