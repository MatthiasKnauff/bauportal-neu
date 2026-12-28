// Erinnerung zur Frist der Bautagebuch-Einträge (module/bautagebuch/erinnerung.ts): Wer eine Frist setzt, wird daran erinnert.
// Die Erinnerung ist eine Nachricht im Postausgang (Art „Erinnerung“, fällig am Tag der Frist) – die zentrale Versandstelle bündelt
// und verschickt sie. Ändert sich die Frist oder wird der Eintrag erledigt bzw. gelöscht, ändert sich die wartende Erinnerung mit.
import { datumPlus, datumText, heuteBerlin, plusTage } from '../kern/datum';
import { randomUUID } from 'node:crypto';
import type { Befehl } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { erinnerungFuer } from '../module/bautagebuch/erinnerung';
import { NT_FRISTEN, nachtragsErinnerung } from '../module/ava/nachtragsablauf';
import { SICHERHEITS_ERINNERUNGEN, SICHERHEITS_FELDER, sicherheitsErinnerung } from '../module/ava/rechnung';
import { regelAnmelden } from './protokoll';
import { VORORT_AB_WERK } from '../module/zeiten/beipackzettel';
import { aufgabeErinnerung, aufgabeFuer, aufgabeMitteilung } from '../module/post/aufgabe';
import { nummerUndName, projektTitel } from '../kern/werttext';

/** Nachweise der Eignung an einer Firma, die ablaufen (module/adressen) */
const EIGNUNG = [{ feld: 'freistellung_bis', titel: 'Freistellungsbescheinigung' }, { feld: 'versicherung_bis', titel: 'Betriebshaftpflicht' }, { feld: 'unbedenklichkeit_bis', titel: 'Unbedenklichkeitsbescheinigung' }];

export function erinnerungsregelnAnmelden(): void {
  // Wann erledigt (für „Erledigte zeigen“ in Alles offen, 05.12.2026): Haken an → heute, Haken weg → leer – ein Datum, das der Befehl
  // selbst mitbringt (von Hand eingetragen, Entscheidung 06.12.2026), gilt
  for (const o of ['aufgabe', 'bericht_eintrag']) regelAnmelden(o, 'erledigt_am', {
    async vor(_c, _b, vorher, werte) {
      if (werte && 'erledigt' in werte && !('erledigt_am' in werte) && werte.erledigt !== vorher?.erledigt) werte.erledigt_am = werte.erledigt === true ? heuteBerlin() : '';
    },
  });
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
        const soll = an.length && b.art !== 'loeschen' ? nachtragsErinnerung(e, f.feld, nummerUndName(pr), nummerUndName(lv)) : null;
        aus.push(...await abgleichen(c, b, `nachtrag|${b.objektId}|${f.feld}`, soll, an, b.art === 'anlegen' || f.feld in (werte ?? {}) || 'erinnern' in (werte ?? {}), e.projekt ?? null));
      }
      return aus;
    },
  });
  // Sicherheiten und Gewährleistung am Auftrag (08.12.2026): Begehung drei Monate vor Ende der Verjährung, Bürgschaften zurückgeben –
  // an die Person, die Abnahme oder Bürgschaft eingetragen hat. Form und Jahre erbt das LV von Projekt und Büro (kern/erben.ts).
  regelAnmelden('lv', 'sicherheiten', {
    async nach(c, b, vorher, werte) {
      if (b.art !== 'loeschen' && !SICHERHEITS_FELDER.some((f) => f in (werte ?? {}))) return [];
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte, aus: Befehl[] = [];
      const z = e.projekt ? (await c.query(`select p.nummer, p.name, ${['ve_form', 'ma_form', 'gewaehrleistung_jahre'].map((f) => `coalesce(nullif(p.lv_${f}::text, ''), nullif(b.lv_${f}::text, '')) as ${f}`).join(', ')}
        from o_projekt p left join o_buero b on true where p.id = $1 limit 1`, [e.projekt])).rows[0] : undefined;
      for (const f of ['ve_form', 'ma_form', 'gewaehrleistung_jahre']) if (e[f] == null || e[f] === '') e[f] = z?.[f] ?? null;
      const ich = String((await c.query('select bp_ich() as ich')).rows[0].ich ?? '') || null;
      const an = b.art === 'loeschen' ? [] : await empfaenger(c, ich, e.projekt);
      for (const was of SICHERHEITS_ERINNERUNGEN)
        aus.push(...await abgleichen(c, b, `lv|${b.objektId}|${was}`, an.length ? sicherheitsErinnerung(was, e, projektTitel(z)) : null, an, true, e.projekt ?? null));
      return aus;
    },
  });
  // Eignung der Firmen (08.12.2026): 30 Tage bevor ein Nachweis abläuft (Freistellung, Haftpflicht, Unbedenklichkeit), eine Erinnerung
  // an die Person, die das Datum eingetragen hat – neues Datum: neue Erinnerung, Datum weg: Erinnerung weg
  regelAnmelden('kontakt', 'eignung', {
    async nach(c, b, vorher, werte) {
      if (b.art !== 'loeschen' && !EIGNUNG.some((x) => x.feld in (werte ?? {}))) return [];
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte, aus: Befehl[] = [];
      const ich = String((await c.query('select bp_ich() as ich')).rows[0].ich ?? '') || null, an = b.art === 'loeschen' ? [] : await empfaenger(c, ich, null);
      for (const x of EIGNUNG) {
        if (b.art !== 'loeschen' && !(x.feld in (werte ?? {}))) continue;
        const bis = String(e[x.feld] ?? '').slice(0, 10), name = String(e.name ?? '');
        const soll = an.length && /^\d{4}-\d\d-\d\d$/.test(bis) ? { faellig: plusTage(bis, -30), betreff: `${x.titel} läuft ab: ${name}`, text: `${name}\n${x.titel} gültig bis ${datumText(bis)} – bitte den neuen Nachweis anfordern.` } : null;
        aus.push(...await abgleichen(c, b, `kontakt|${b.objektId}|${x.feld}`, soll, an, true, null));
      }
      return aus;
    },
  });
  // Eigene Aufgaben (Post & Vorgänge): Mitteilung an alle, die sie neu bekommen (außer an mich selbst), Erinnerung zur Fälligkeit an alle,
  // für die sie ist – ändert sich Fälligkeit, Personen oder Erledigt, ändert sich die wartende Erinnerung mit.
  regelAnmelden('aufgabe', 'erinnerung', {
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !werte) return [];
      const quelle = `aufgabe|${b.objektId}`;
      if (b.art === 'loeschen') return abgleichen(c, b, quelle, null, [], false, null);
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte;
      const pr = e.projekt ? (await c.query('select nummer, name from o_projekt where id = $1', [e.projekt])).rows[0] : undefined, projekt = projektTitel(pr);
      const teams = new Map((await c.query('select id, leitung, mitglieder from o_projektteam where not geloescht')).rows.map((z) => [String(z.id), z as Werte])), team = (id: string) => teams.get(id);
      const fuer = aufgabeFuer(e, team), mails = async (ids: string[]) => ids.length ? (await c.query('select email from o_benutzer where id = any($1) and not geloescht and not gesperrt', [ids])).rows
        .map((z) => String(z.email ?? '').trim().toLowerCase()).filter((x) => x.includes('@')) : [];
      const neu = b.art === 'anlegen' || 'faellig' in (werte ?? {}) || 'erinnerung' in (werte ?? {}) || 'personen' in (werte ?? {}) || (werte?.erledigt === false && vorher?.erledigt === true);
      const aus = await abgleichen(c, b, quelle, aufgabeErinnerung(e, projekt), [...new Set(await mails(fuer))], neu, e.projekt ?? null);
      if (b.art === 'anlegen' || 'personen' in (werte ?? {})) {
        const ich = String((await c.query('select bp_ich() as ich')).rows[0].ich ?? ''), vorherFuer = b.art === 'anlegen' ? [] : aufgabeFuer(vorher as Werte, team);
        // keine Mitteilung an den, der die Aufgabe gibt – auch nicht, wenn das Bauportal sie in seinem Namen anlegt (von, z. B. aus dem
        // Posteingang): sonst bekam man Mails über die eigenen Aufgaben (Fehler 10.12.2026)
        const dazu = fuer.filter((id) => id !== ich && id !== String(e.von ?? '') && !vorherFuer.includes(id));
        const name = ich ? String((await c.query('select name from o_benutzer where id = $1', [ich])).rows[0]?.name ?? '') : '', m = aufgabeMitteilung(e, projekt, name);
        for (const an of [...new Set(await mails(dazu))]) aus.push({ id: randomUUID(), objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(), gesehen: b.gesehen,
          werte: { an, betreff: m.betreff, text: m.text, art: 'mitteilung', automatisch: true, stand: 'wartet', projekt: e.projekt ?? null, quelle: `${quelle}|neu` } });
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
      const soll = an.length ? erinnerungFuer(e, projektTitel(pr), { nummer: be?.nummer, datum: be?.datum }) : null;
      // neu nur, wenn die Frist (oder wer erinnert wird) gerade gesetzt wurde oder der Eintrag wieder offen ist – nicht nach jeder Textänderung
      const neu = b.art === 'anlegen' || 'frist' in (werte ?? {}) || 'frist_uhrzeit' in (werte ?? {}) || 'erinnern' in (werte ?? {}) || (werte?.erledigt === false && vorher?.erledigt === true);
      return abgleichen(c, b, quelle, soll, an, neu, e.projekt ?? null);
    },
  });
  // Vor Ort (wie bisher): war ich an einer Baustelle und fehlt der Tagesbericht des Tages oder ist er noch nicht fertig (nicht als PDF
  // erstellt), erinnert mich das Bauportal am Ende meiner Arbeitszeit – über die zentrale Stelle, gebündelt wie alles. Ist der Bericht
  // fertig, fällt die wartende Erinnerung weg; wird er wieder gelöscht, kommt sie zurück.
  // Personal (wie bisher): eine wiederkehrende Frist erledigt → die nächste gleich anlegen (fällig + Intervall); doch nicht erledigt (Haken heraus,
  // Rückgängig) → die nächste geht wieder, solange niemand etwas an ihr geändert hat
  regelAnmelden('personal_frist', 'wiederholen', {
    async nach(c, b, vorher, werte) {
      if (b.art !== 'aendern' || typeof werte?.erledigt !== 'boolean' || werte.erledigt === (vorher?.erledigt === true)) return [];
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte, n = Math.round(Number(e.intervall) || 0);
      if (n <= 0 || !e.bis) return [];
      const naechste: Werte = { benutzer: e.benutzer ?? null, titel: e.titel ?? '', bis: datumPlus(String(e.bis).slice(0, 10), { monate: n }), intervall: n, vorab: e.vorab ?? 30, erledigt: false, notiz: e.notiz ?? '' };
      if (werte.erledigt) return [{ id: randomUUID(), objekt: 'personal_frist', art: 'anlegen', objektId: randomUUID(), gesehen: b.gesehen, werte: naechste }];
      const da = await c.query('select id from o_personal_frist where not geloescht and id <> $1 and benutzer is not distinct from $2 and titel = $3 and bis = $4 and intervall = $5 and vorab = $6 and not erledigt and notiz = $7 limit 1',
        [b.objektId, naechste.benutzer, naechste.titel, naechste.bis, naechste.intervall, naechste.vorab, naechste.notiz]);
      return da.rows.map((z): Befehl => ({ id: randomUUID(), objekt: 'personal_frist', art: 'loeschen', objektId: z.id, gesehen: b.gesehen }));
    },
  });
  regelAnmelden('vorort_besuch', 'erinnerung', {
    async nach(c, b, vorher, werte) {
      if (b.art === 'aendern' && !werte) return [];
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte;
      return vorortAbgleichen(c, b, e, b.art === 'anlegen', b.art === 'loeschen');
    },
  });
  regelAnmelden('tagesbericht', 'vorort', {
    async nach(c, b, vorher, werte) {
      const e = { ...(vorher as Werte | undefined), ...werte } as Werte;
      if (b.art === 'aendern' && !(werte && ('pdf' in werte || 'datum' in werte || 'projekt' in werte))) return [];
      const besuche = (await c.query('select * from o_vorort_besuch where projekt = $1 and tag = $2 and not geloescht', [e.projekt, e.datum])).rows as Werte[];
      const aus: Befehl[] = [];
      for (const v of besuche) aus.push(...await vorortAbgleichen(c, b, v, true));
      return aus;
    },
  });
}

/** Erinnerung „Tagesbericht fehlt“ zu einem Besuch auf den Sollstand bringen (Besuch gelöscht: weg). */
async function vorortAbgleichen(c: Abfrage, b: Befehl, v: Werte, neu: boolean, weg = false): Promise<Befehl[]> {
  if (!v.benutzer || !v.tag || !v.projekt) return [];
  const quelle = `vorort|${String(v.benutzer)}|${String(v.tag)}|${String(v.projekt)}`;
  if (weg) return abgleichen(c, b, quelle, null, [], false, null);
  const einst = (await c.query('select erinnern, bis from o_vorort_einstellung where benutzer = $1 and not geloescht limit 1', [v.benutzer])).rows[0];
  const ber = (await c.query("select nummer, pdf from o_tagesbericht where projekt = $1 and datum = $2 and not geloescht order by nummer limit 1", [v.projekt, v.tag])).rows[0];
  const an = (await c.query('select email from o_benutzer where id = $1 and not geloescht and not gesperrt', [v.benutzer])).rows.map((z) => String(z.email ?? '').trim().toLowerCase()).filter((x) => x.includes('@'));
  const pr = (await c.query('select nummer, name from o_projekt where id = $1', [v.projekt])).rows[0], projekt = projektTitel(pr);
  const datum = datumText(String(v.tag));
  const soll = (einst ? einst.erinnern === true : VORORT_AB_WERK.erinnern) && !ber?.pdf && an.length
    ? { betreff: `Tagesbericht ${projekt} vom ${datum} ${ber ? 'noch nicht fertig' : 'fehlt'}`, faellig: String(v.tag), uhrzeit: String(einst?.bis || VORORT_AB_WERK.bis),
      text: ber ? `Du warst heute vor Ort (${projekt}). Der Tagesbericht Nr. ${String(ber.nummer)} ist angelegt, aber noch nicht als PDF erstellt – bitte ergänzen und fertigstellen.`
        : `Du warst heute vor Ort (${projekt}). Für den Tag gibt es noch keinen Tagesbericht.` }
    : null;
  return abgleichen(c, b, quelle, soll, an, neu, v.projekt);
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
/** Die wartende Erinnerung einer Quelle auf den Sollstand bringen: ändern, löschen oder (neu gesetzt) anlegen – je Empfänger:in eine.
 *  Was nicht mehr gilt, wird gelöscht (nicht nur „verworfen“): sonst sammeln sich Erinnerungen zu gelöschten Sachen im Postausgang. */
async function abgleichen(c: Abfrage, b: Befehl, quelle: string, soll: { betreff: string; text: string; faellig: string; uhrzeit?: string } | null, an: string[], neu: boolean, projekt: unknown): Promise<Befehl[]> {
  const warten = (await c.query("select id, an from o_nachricht where quelle = $1 and stand = 'wartet' and not geloescht", [quelle])).rows.map((z) => ({ id: String(z.id), an: String(z.an).trim().toLowerCase() }));
  const folge = (objektId: string, art: Befehl['art'], w: Werte): Befehl => ({ id: randomUUID(), objekt: 'nachricht', art, objektId, werte: w, gesehen: b.gesehen });
  const weg = (objektId: string): Befehl => ({ id: randomUUID(), objekt: 'nachricht', art: 'loeschen', objektId, gesehen: b.gesehen } as Befehl);
  if (!soll) return warten.map((x) => weg(x.id));
  const w: Werte = { betreff: soll.betreff, text: soll.text, faellig: soll.faellig, uhrzeit: soll.uhrzeit ?? '' };
  return [
    ...warten.map((x) => (an.includes(x.an) ? folge(x.id, 'aendern', w) : weg(x.id))),
    ...(neu || warten.length ? an.filter((a) => !warten.some((x) => x.an === a)).map((a) => folge(randomUUID(), 'anlegen', { ...w, an: a, art: 'erinnerung', stand: 'wartet', projekt: (projekt as string | null) ?? null, quelle })) : []),
  ];
}
