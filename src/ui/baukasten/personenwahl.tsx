// Personen wählen („Für wen“, Bauleitung vor Ort, Mitglieder … – jedes Feld „mehrfach“ auf Benutzer, Wunsch 05.12.2026): auch für 100 Leute.
// Wenige (bis 12): alle als Knöpfe wie bisher, dazu „＋ Team“. Viele: nur die gewählten als Knöpfe (Klick nimmt heraus) und „＋ Person oder
// Team …“ mit Suche – oben Teams (ein Klick setzt Leitung und Mitglieder ein), am Projekt beteiligt, oft gewählt („Meine Leute“ entfernt 07.12.2026)
// (je Gerät gemerkt), dann alle. Jede Person steht nur im ersten passenden Abschnitt.
// Stellschraube teams (Feld „teams“, z. B. „Für wen“): ein Team bleibt als Team stehen – wer später dazukommt, ist dabei; seine Leute stehen
// darunter, ein Klick nimmt eine Person aus (durchgestrichen wie bei den Filtern), noch einer nimmt sie wieder auf. Ohne: das Team setzt seine Leute ein.
// Mit teams heißt ein gewählter Knopf, in der Mitte angeklickt, NICHT (durchgestrichen, 05.12.2026) – ✕ nimmt ihn heraus; bei wenigen Leuten
// wechselt ein Klick: nicht gewählt → gewählt → nicht (durchgestrichen) → nicht gewählt.
import { For, Show, createMemo, type JSX } from 'solid-js';
import { Auswahlliste, type Option } from './auswahlliste';
import { lebende, lebendeMit, verweisname } from '../unterbau/abgleich';
import { holen, merken } from '../unterbau/speicher';
import type { Werte } from '../../kern/modell';
import { OHNE, SIEHT, TEAM, personenTeile, teamLeute } from '../../kern/personen';
import { ich } from '../unterbau/api';
import { kennungen } from '../../kern/werttext';

export const PERSONEN_VIELE = 12;
const OFT = 'bp.personen.oft';

/** Stellschraube zustaendig (To-dos, Entscheidung 18.12.2026): Knöpfe „sieht es“, noch ein Klick macht rot „zuständig“. Mit Projekt stehen alle
 *  Mitglieder da (sie sehen es ohnehin – abwählen geht nicht), ohne Projekt wer es angelegt hat und wer dazugeholt ist („＋ Person …“, ✕ nimmt heraus). */
export function PersonenWahl(p: { id: string; titel: string; wert: string; gesperrt?: boolean; klein?: boolean; teams?: boolean; zustaendig?: boolean; zusammenhang?: Werte; onWert: (w: string) => void }): JSX.Element {
  if (p.zustaendig) return <ZustaendigWahl {...p} />;
  const teile = createMemo(() => personenTeile(p.wert));
  const drin = createMemo(() => new Set(teile().personen));
  const roh = () => kennungen(p.wert);
  const leute = createMemo(() => lebende('benutzer').filter((b) => b.werte.gesperrt !== true || drin().has(b.id))
    .map((b) => ({ wert: b.id, titel: verweisname('benutzer', b.id) })).sort((a, b) => a.titel.localeCompare(b.titel, 'de')));
  const teams = createMemo(() => lebende('projektteam').map((t) => ({ id: t.id, titel: String(t.werte.name ?? ''), leute: teamLeute(t.werte) }))
    .filter((t) => t.leute.length).sort((a, b) => a.titel.localeCompare(b.titel, 'de')));
  // ids: die Personen; Teams und Ausnahmen bleiben, wie sie sind
  const setzen = (ids: string[]) => {
    const neu = ids.filter((i) => !drin().has(i));
    if (neu.length) { const o = holen<Record<string, number>>(OFT, {}); for (const i of neu) o[i] = (o[i] ?? 0) + 1; merken(OFT, o); }
    p.onWert([...new Set([...ids, ...roh().filter((x) => x.startsWith(TEAM) || x.startsWith(OHNE))])].join(','));
  };
  const nimm = (w: string) => {
    if (!w) return;
    const t = w.startsWith('team:') ? teams().find((x) => x.id === w.slice(5)) : undefined;
    if (t && p.teams) { p.onWert([...roh(), TEAM + t.id].join(',')); return; }
    setzen([...drin(), ...(t ? t.leute : [w])]);
  };
  const weg = (id: string) => p.onWert(roh().filter((x) => x !== id).join(','));
  const ohne = (id: string) => p.onWert((teile().ohne.includes(id) ? roh().filter((x) => x !== OHNE + id) : [...roh(), OHNE + id]).join(','));
  /** NICHT umschalten: x (Person oder „t:Team“) ↔ „-x“ an derselben Stelle */
  const nicht = (x: string) => p.onWert(roh().map((y) => (y === x ? OHNE + x : y === OHNE + x ? x : y)).join(','));
  const team = (id: string) => teams().find((t) => t.id === id) ?? { id, titel: verweisname('projektteam', id), leute: [] as string[] };
  const gewaehlteTeams = createMemo(() => teile().teams.map(team));
  const nichtTeams = createMemo(() => teile().ohneTeams.map(team));
  // durchgestrichene Personen, die nicht unter einem gewählten Team stehen (die stehen dort)
  const nichtPersonen = createMemo(() => { const unter = new Set(gewaehlteTeams().flatMap((t) => t.leute)); return teile().ohne.filter((id) => !unter.has(id)); });
  // NICHT für eine Person ergibt nur Sinn, wenn ein Team gewählt ist, aus dem sie herausfällt (05.12.2026: allein durchgestrichen hieß es nichts)
  const nichtMoeglich = () => !!p.teams && teile().teams.length > 0;
  const wenigeKlick = (id: string) => (drin().has(id) ? (nichtMoeglich() ? nicht(id) : weg(id)) : teile().ohne.includes(id) ? weg(OHNE + id) : setzen([...drin(), id]));
  const chip = (x: string, titel: string, istNicht: boolean) => <span class="personenwahl-chip mit-weg" classList={{ nicht: istNicht }}>
    <button type="button" role="checkbox" aria-checked={istNicht ? 'mixed' : 'true'} class="aktiv" disabled={p.gesperrt || !p.teams || (!istNicht && !x.startsWith(TEAM) && !nichtMoeglich())}
      title={istNicht ? 'NICHT – Klick: wieder gemeint' : 'Klick: NICHT (durchgestrichen)'} onClick={() => nicht(x)}>{titel}</button>
    <button type="button" class="personenwahl-weg" disabled={p.gesperrt} aria-label={`${titel} herausnehmen`} title="Herausnehmen" onClick={() => weg(istNicht ? OHNE + x : x)}>✕</button>
  </span>;
  // Abschnitte: Teams · Am Projekt beteiligt · Oft gewählt · Alle (wer schon gewählt ist, fehlt)
  const optionen = createMemo((): Option[] => {
    const frei = leute().filter((b) => !drin().has(b.wert) && !teile().ohne.includes(b.wert)), schon = new Set<string>(), aus = (gruppe: string, ids: string[]) => {
      const s = new Set(ids); const r = frei.filter((b) => s.has(b.wert) && !schon.has(b.wert)).map((b) => ({ ...b, gruppe })); r.forEach((b) => schon.add(b.wert)); return r; };
    const projekt = String(p.zusammenhang?.projekt ?? '');
    const beteiligt = projekt ? lebendeMit('projekt_mitglied', 'projekt', projekt).map((m) => String(m.werte.benutzer)) : [];
    const oft = Object.entries(holen<Record<string, number>>(OFT, {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([i]) => i);
    return [...teams().filter((t) => (p.teams ? !teile().teams.includes(t.id) && !teile().ohneTeams.includes(t.id) : t.leute.some((i) => !drin().has(i)))).map((t) => ({ wert: `team:${t.id}`, titel: `${t.titel} (${t.leute.length})`, gruppe: p.teams ? 'Teams' : 'Teams – alle einsetzen' })),
      ...aus('Am Projekt beteiligt', beteiligt), ...aus('Oft gewählt', oft), ...aus('Alle', frei.map((b) => b.wert))];
  });
  const viele = () => leute().length > PERSONEN_VIELE;
  return (
    <div class="auswahl personenwahl" classList={{ klein: !!p.klein }} role="group" id={p.id} aria-label={p.titel}>
      <Show when={viele()} fallback={<For each={leute()}>{(o) => <button type="button" role="checkbox" aria-checked={drin().has(o.wert) ? 'true' : teile().ohne.includes(o.wert) ? 'mixed' : 'false'}
        classList={{ aktiv: drin().has(o.wert) || teile().ohne.includes(o.wert), nicht: teile().ohne.includes(o.wert) }} disabled={p.gesperrt}
        title={nichtMoeglich() ? 'Klick: gewählt → NICHT (durchgestrichen) → nicht gewählt' : undefined} onClick={() => wenigeKlick(o.wert)}>{o.titel}</button>}</For>}>
        <For each={leute().filter((o) => drin().has(o.wert))}>{(o) => chip(o.wert, o.titel, false)}</For>
        <For each={nichtPersonen()}>{(id) => chip(id, verweisname('benutzer', id), true)}</For>
      </Show>
      <For each={gewaehlteTeams()}>{(t) => <span class="personenwahl-team">
        {chip(TEAM + t.id, `👥 ${t.titel}`, false)}
        <For each={t.leute}>{(id) => <button type="button" class="personenwahl-mitglied" classList={{ ohne: teile().ohne.includes(id) }} disabled={p.gesperrt}
          aria-pressed={!teile().ohne.includes(id)} title={teile().ohne.includes(id) ? 'Wieder dabei' : 'Ausnehmen'} onClick={() => ohne(id)}>{verweisname('benutzer', id)}</button>}</For>
      </span>}</For>
      <For each={nichtTeams()}>{(t) => chip(TEAM + t.id, `👥 ${t.titel}`, true)}</For>
      <Show when={!p.gesperrt && (viele() || teams().length)}>
        <Auswahlliste titel={`${p.titel}: hinzufügen`} aussehen="chip" platzhalter={viele() ? '＋ Person oder Team …' : '＋ Team …'} wert={null}
          optionen={viele() ? optionen() : optionen().filter((o) => o.wert.startsWith('team:'))} onWert={nimm} />
      </Show>
    </div>
  );
}

function ZustaendigWahl(p: { id: string; titel: string; wert: string; gesperrt?: boolean; klein?: boolean; zusammenhang?: Werte; onWert: (w: string) => void }): JSX.Element {
  const roh = () => kennungen(p.wert);
  const zust = createMemo(() => personenTeile(p.wert).personen[0] ?? null);   // genau eine Person (Entscheidung 18.12.2026)
  const projekt = () => String(p.zusammenhang?.projekt ?? '');
  const von = () => String(p.zusammenhang?.von ?? '') || ich().id;
  const mitglieder = createMemo(() => (projekt() ? lebendeMit('projekt_mitglied', 'projekt', projekt()).map((m) => String(m.werte.benutzer)) : []));
  const name = (id: string) => verweisname('benutzer', id);
  // feste Reihenfolge (Wunsch 18.12.2026): die Mitglieder nach Namen, danach wer dazugeholt ist in der Reihenfolge des Dazuholens –
  // ein Klick ändert nur die Farbe, nie den Platz
  const knoepfe = createMemo(() => [...new Set([...[...mitglieder()].sort((a, b) => name(a).localeCompare(name(b), 'de')), ...(projekt() ? [] : [von()]),
    ...roh().filter((x) => !x.startsWith(TEAM) && !x.startsWith(OHNE)).map((x) => (x.startsWith(SIEHT) ? x.slice(SIEHT.length) : x))])]);
  const fest = (id: string) => mitglieder().includes(id) || id === von();
  /** Klick: diese Person wird zuständig, die bisherige sieht es nur noch – an ihrem Platz */
  const klick = (id: string) => { const alt = zust(); if (alt === id) return;
    const l = roh().map((x) => (x === SIEHT + id ? id : x === alt ? (fest(alt) ? '' : SIEHT + alt) : x)).filter(Boolean);
    p.onWert((l.includes(id) ? l : [...l, id]).join(',')); };
  const weg = (id: string) => p.onWert(roh().filter((x) => x !== SIEHT + id).join(','));
  const optionen = createMemo((): Option[] => lebende('benutzer').filter((b) => b.werte.gesperrt !== true && !knoepfe().includes(b.id))
    .map((b) => ({ wert: b.id, titel: name(b.id) })).sort((a, b) => a.titel.localeCompare(b.titel, 'de')));
  return (
    <div class="auswahl personenwahl zustaendig-wahl" classList={{ klein: !!p.klein }} role="group" id={p.id} aria-label={p.titel}>
      <For each={knoepfe()}>{(id) => <span class="personenwahl-chip" classList={{ zustaendig: zust() === id, 'mit-weg': !fest(id) && zust() !== id }}>
        <button type="button" role="radio" aria-checked={zust() === id} class="aktiv" disabled={p.gesperrt}
          title={zust() === id ? 'zuständig – ein Klick auf einen anderen Namen gibt es ab' : 'sieht es – Klick: wird zuständig'} onClick={() => klick(id)}>{name(id)}<Show when={zust() === id}><small> zuständig</small></Show></button>
        <Show when={!fest(id) && zust() !== id}><button type="button" class="personenwahl-weg" disabled={p.gesperrt} aria-label={`${name(id)} herausnehmen`} title="Sieht es nicht mehr" onClick={() => weg(id)}>✕</button></Show>
      </span>}</For>
      <Show when={!p.gesperrt}>
        <Auswahlliste titel={`${p.titel}: hinzufügen`} aussehen="chip" platzhalter="＋ kann sehen …" wert={null} optionen={optionen()}
          onWert={(w) => { if (w) p.onWert([...roh(), SIEHT + w].join(',')); }} />
      </Show>
      <small class="still-text klein-text">{`${projekt() ? 'Alle im Projekt sehen es' : 'Nur die Genannten sehen es'} · zuständig ist genau eine Person (rot) – Klick auf einen Namen gibt es ab`}</small>
    </div>
  );
}
