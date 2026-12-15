// Widgets der Startseite zum oben gewählten Projekt (wie bisher): „Bauzeitenplan“ – die nächsten drei Wochen als Balken, rot im
// Verzug, grün fertig – „Bautagebuch“ – der letzte Tagesbericht –, „Kostenstand“ und „Honorarstand“. Ein Klick öffnet die App. Gelesen wird im Gerät.
import { projektTitel } from '../kern/werttext';
import { For, Show, createMemo, createResource, createSignal, type JSX } from 'solid-js';
import { isoAus, tagAus } from '../module/bauzeitenplan/kalender';
import { sicht, lebende } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { lvZahlen } from './avadaten';
import { festerStand, kostenVersionen } from './baukosten';
import { STATUS, auftragAus, rechne, zahl, type Zeitsumme } from '../module/honorar/rechnen';
import { aktuelleVersion, planDerVersion } from './plandaten';
import { datumKurz as kurz, datumText, heuteIso } from '../kern/datum';
import { mailOeffnen, postfachLesen } from './post';
import { karteOeffnen } from './unterbau/kartendialog';
import { todoAusMail } from './mails';
import { PosteingangEinstellung } from './verwaltungsseiten';
import { Dialog } from './baukasten/dialog';
import { Zeichen } from './baukasten/zeichen';
import { offenePunkte } from './allesoffen';
import { setBtAbsicht } from './bautagebuch';
import { merken } from './unterbau/speicher';

const projektName = (id: string) => { const w = sicht.projekt?.[id]?.werte; return projektTitel(w, ' · '); };
const WOCHEN = 3;

/** Bauzeitenplan des Projekts: was in den nächsten drei Wochen läuft (ab Montag dieser Woche), je Leistung ein Balken, Strich = heute. */
export function BauzeitWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const plan = createMemo(() => {
    if (!darf('vorgang', 'lesen')) return null;
    const v = aktuelleVersion(p.projekt);
    if (!v) return null;
    const heute = heuteIso(), t = tagAus(heute), von = t - ((new Date(`${heute}T12:00`).getDay() + 6) % 7), bis = von + WOCHEN * 7 - 1;
    const pos = (iso: string) => Math.max(0, Math.min(100, ((tagAus(iso) - von) / (WOCHEN * 7)) * 100));
    const zeilen = planDerVersion(v.id).zeilen.filter((z) => !z.termin.gruppe && tagAus(z.termin.ende) >= von && tagAus(z.termin.anfang) <= bis)
      .sort((a, b) => (a.termin.anfang < b.termin.anfang ? -1 : 1));
    return { version: String(v.werte.name ?? ''), von: isoAus(von), bis: isoAus(bis), heute: pos(heute) + 100 / (WOCHEN * 7) / 2,
      zeilen: zeilen.slice(0, 12).map((z) => ({ name: z.name, a: pos(z.termin.anfang), b: Math.min(100, pos(z.termin.ende) + 100 / (WOCHEN * 7)), ms: z.termin.f <= z.termin.s,
        art: z.fortschritt >= 100 ? 'fertig' : z.termin.ende < heute ? 'verzug' : '', titel: `${z.name} · ${datumText(z.termin.anfang)}–${datumText(z.termin.ende)} · ${Math.round(z.fortschritt)} %` })), mehr: Math.max(0, zeilen.length - 12) };
  });
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('bauzeitenplan')} title="Bauzeitenplan öffnen">
      <Show when={plan()} fallback={<span class="still-text">Für dieses Projekt gibt es noch keinen Bauzeitenplan – mit dem Assistenten in einer Minute angelegt.</span>}>{(pl) => (
        <>
          <span class="still-text klein-text">{kurz(pl().von)} – {kurz(pl().bis)} · <i class="bz-l verzug" /> im Verzug <i class="bz-l fertig" /> fertig</span>
          <For each={pl().zeilen} fallback={<span class="still-text">In diesen drei Wochen ist nichts geplant.</span>}>{(z) => (
            <span class="bz-z" title={z.titel}><span class="bz-n">{z.name}</span><span class="bz-b"><i classList={{ [z.art]: !!z.art, ms: z.ms }} style={{ left: `${z.a}%`, ...(z.ms ? {} : { width: `${Math.max(1.5, z.b - z.a)}%` }) }} /><u style={{ left: `${pl().heute}%` }} /></span></span>)}</For>
          <Show when={pl().mehr}><span class="still-text klein-text">… und {pl().mehr} weitere</span></Show>
        </>)}</Show>
    </button>
  );
}

/** Bautagebuch des Projekts: wie viele Berichte, der letzte – und ob heute noch einer fehlt. */
export function TagebuchWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const berichte = createMemo(() => lebende('tagesbericht').filter((b) => b.werte.projekt === p.projekt).sort((a, b) => (String(a.werte.datum) < String(b.werte.datum) ? 1 : -1)));
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('bautagebuch')} title="Bautagebuch öffnen">
      <span class="still-text">{berichte().length ? `${berichte().length === 1 ? '1 Bericht' : `${berichte().length} Berichte`} · zuletzt Nr. ${berichte()[0]!.werte.nummer ?? ''} vom ${kurz(String(berichte()[0]!.werte.datum ?? ''))}` : 'Noch keine Tagesberichte.'}</span>
      <Show when={berichte()[0] && String(berichte()[0]!.werte.datum) < heuteIso()}><span class="pk-hinweis">Heute noch kein Bericht</span></Show>
    </button>
  );
}
export { projektName };

/** Beträge kurz wie bisher: ab einer Million „1,25 Mio €“, sonst auf Euro gerundet. */
const eurK = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio €` : `${Math.round(v).toLocaleString('de-DE')} €`);
/** eine Zeile mit Balken: Titel, Balken im Maßstab „max“, Betrag */
function Balken(p: { titel: string; hilfe?: string; wert: number; max: number; farbe: string }): JSX.Element {
  return <span class="ks-z"><span title={p.hilfe}>{p.titel}</span><span class="ks-b"><i style={{ width: `${Math.max(0.5, (p.wert / Math.max(1, p.max)) * 100)}%`, background: p.farbe }} /></span><b>{eurK(p.wert)}</b></span>;
}

/** Kostenstand des Projekts (wie bisher): Budget aus der gültigen Kostenermittlung (KG 300 + 400), Schätzung der LVs, Aufträge, mit
 *  Nachträgen, abgerechnet – dazu die Abweichung zu Budget und Schätzung und was noch offen ist. Ein Klick öffnet die Kostenkontrolle. */
export function KostenWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const s = createMemo(() => {
    const lvs = lebende('lv').filter((l) => l.werte.projekt === p.projekt && !l.werte.archiviert && l.werte.status !== 'aufgehoben');
    const k = { s: 0, au: 0, ges: 0, ab: 0 };
    for (const l of lvs) { const z = lvZahlen(l.id); k.s += z.schaetzung; if (z.auftrag) { k.au += z.haupt; k.ges += z.stand.aktuell; } k.ab += z.abgerechnet; }
    const st = darf('version', 'lesen') ? festerStand(p.projekt) : null, b = st ? st.ergebnis.kg300 + st.ergebnis.kg400 : null;
    return { ...k, b, bName: String(kostenVersionen(p.projekt)[0]?.werte.name ?? ''), n: lvs.length };
  });
  const pz = (a: number, b: number | null) => (a && b ? Math.round((a / b - 1) * 100) : null);
  const Proz = (q: { x: number | null; zu: string }) => <Show when={q.x != null}><span><b classList={{ 'gefahr-text': q.x! > 5, 'gut-text': q.x! < 0 }}>{`${q.x! >= 0 ? '+' : ''}${q.x} %`}</b> {q.zu}</span> · </Show>;
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('ava', 'kostenkontrolle')} title="Kostenkontrolle in der AVA öffnen">
      <Show when={s().n || s().b != null} fallback={<span class="still-text">Noch keine Kostenermittlung und keine Leistungsverzeichnisse in diesem Projekt.</span>}>{(() => {
        const m = () => Math.max(s().b ?? 0, s().s, s().ges, s().ab, 1);
        return <>
          <Show when={s().b != null}><Balken titel="Budget" hilfe={`gültige Kostenermittlung der Baukosten, KG 300 + 400${s().bName ? `: ${s().bName}` : ''}`} wert={s().b!} max={m()} farbe="#6b6f76" /></Show>
          <Balken titel="Schätzung LVs" hilfe="Summe der Schätzungen in den LVs" wert={s().s} max={m()} farbe="#9aa3a0" />
          <Balken titel="Aufträge" wert={s().au} max={m()} farbe="#3a7bd5" />
          <Balken titel="mit Nachträgen" wert={s().ges} max={m()} farbe="#e07b3a" />
          <Balken titel="abgerechnet" wert={s().ab} max={m()} farbe="#1f9d4c" />
          <span class="still-text klein-text"><Proz x={pz(s().ges, s().b)} zu="zum Budget" /><Proz x={pz(s().ges, s().s)} zu="zur Schätzung" />noch offen {eurK(s().ges - s().ab)}</span>
        </>;
      })()}</Show>
    </button>
  );
}

const BEAUFTRAGT = ['beauftragt', 'vertrag', 'abrechnung', 'abgeschlossen'];
const STUFE: Record<string, string> = { ...Object.fromEntries(STATUS), beauftragt: 'beauftragt', abrechnung: 'in Abrechnung', abgeschlossen: 'abgeschlossen' };
/** Honorarstand des Projekts (wie bisher, nur für die Büroleitung): je Auftrag Honorar netto, erbracht (HOAI) und Aufwand laut Zeiten –
 *  rot, wenn der Aufwand das Honorar übersteigt. Die Zeiten kommen als Summen vom Server (je Auftrag mit seiner Einheit und seinem Satz). */
export function HonorarWidget(p: { projekt: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const auftraege = createMemo(() => lebende('honorar_auftrag').filter((a) => a.werte.projekt === p.projekt));
  const [zeiten] = createResource(() => auftraege().map((a) => `${a.id}|${Number(a.werte.einheit) || 15}|${Number(a.werte.satz_h) || 0}`).join(','), async () => {
    const R: Record<string, Record<string, Zeitsumme>> = {};
    await Promise.all(auftraege().map(async (a) => { R[a.id] = (await ruf<{ je: Record<string, Zeitsumme> }>(`/api/honorar/zeiten?projekt=${p.projekt}&einheit=${Number(a.werte.einheit) || 15}&satz=${Number(a.werte.satz_h) || 0}`).catch(() => ({ je: {} }))).je; }));
    return R;
  });
  const zeilen = createMemo(() => auftraege().map((a) => {
    const k = rechne(auftragAus(a.werte), zeiten()?.[a.id] ?? {}, lebende('honorar_nk').filter((n) => n.werte.auftrag === a.id).reduce((s, n) => s + zahl(n.werte.betrag), 0));
    return { id: a.id, name: String(a.werte.name ?? ''), status: String(a.werte.status ?? ''), hoai: a.werte.art === 'hoai', netto: k.netto, erbracht: k.erbracht, aufwand: k.istKosten };
  }));
  const summe = createMemo(() => zeilen().reduce((s, a) => ({ n: s.n + (BEAUFTRAGT.includes(a.status) ? a.netto : 0), i: s.i + a.aufwand }), { n: 0, i: 0 }));
  return (
    <button type="button" class="sw-inhalt" onClick={() => p.onApp('honorar')} title="Honorar öffnen">
      <For each={zeilen()} fallback={<span class="still-text">Noch kein Honorarauftrag in diesem Projekt.</span>}>{(a) => {
        const m = () => Math.max(a.netto, a.aufwand);   // je Auftrag eigener Maßstab
        return <>
          <span class="klein-text"><b>{a.name}</b> · {STUFE[a.status] ?? a.status}<Show when={a.aufwand > a.netto}> · <b class="gefahr-text">Aufwand über Honorar</b></Show></span>
          <Balken titel="Honorar netto" wert={a.netto} max={m()} farbe="#6d4bd8" />
          <Show when={a.hoai}><Balken titel="erbracht" wert={a.erbracht} max={m()} farbe="#1f9d4c" /></Show>
          <Balken titel="Aufwand" hilfe="Aufwand laut Zeiterfassung (Stunden × Stundensatz)" wert={a.aufwand} max={m()} farbe={a.aufwand > a.netto ? 'var(--gefahr)' : '#e07b3a'} />
        </>;
      }}</For>
      <Show when={zeilen().length > 1}><span class="still-text klein-text">beauftragt zusammen {eurK(summe().n)} · Aufwand {eurK(summe().i)}</span></Show>
    </button>
  );
}

/** Mail-Widget (Wunsch 09.12.2026): die neuesten noch offenen Mails des Posteingangs (eigenes Postfach und mail@ – der Posteingang
 *  hält beide je Person), mit Absender, Betreff und Projekt. Klick öffnet die Mail; „Zuordnen“ öffnet ihre Karte (Projekt, Vorgang). */
export function MailWidget(p: { onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const mails = createMemo(() => lebende('eingang').filter((m) => m.werte.erledigt !== true).sort((a, b) => String(b.werte.zeit ?? '').localeCompare(String(a.werte.zeit ?? ''))));
  // Eingang ist UTC (ISO): in Ortszeit zeigen (vorher stand 16:13 statt 17:13)
  const zeit = (t: unknown) => { const d = new Date(String(t ?? '')); if (Number.isNaN(d.getTime())) return '';
    const tag = d.toLocaleDateString('sv', { timeZone: 'Europe/Berlin' }); return tag === heuteIso() ? d.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }) : kurz(tag); };
  const [einst, setEinst] = createSignal(false);
  return (
    <div class="sw-inhalt mw-liste">
      <Show when={mails().length} fallback={<span class="still-text">Keine offenen Mails zu deinen Projekten. Gelesen wird nach Mein Konto → Postfach lesen; es kommen Mails zu Projekten, in denen du Mitglied bist, und solche, die dich persönlich ansprechen.</span>}>
        <For each={mails().slice(0, 8)}>{(m) => (
          <div class="mw-zeile">
            <button type="button" class="mw-mail" title={String(m.werte.vorschau ?? '').slice(0, 300) || 'Mail öffnen'} onPointerDown={(e) => e.stopPropagation()} onClick={() => mailOeffnen(m)}>
              <span class="mw-kopf"><b>{String(m.werte.von_name ?? m.werte.von ?? '')}</b><span class="still-text">{zeit(m.werte.zeit)}</span></span>
              <span class="mw-betreff">{String(m.werte.betreff ?? '(ohne Betreff)')}</span>
              <Show when={m.werte.projekt}><span class="pille mw-projekt">{projektName(String(m.werte.projekt))}</span></Show>
            </button>
            <Show when={darf('eingang', 'schreiben')}><button type="button" class="knopf mini still" title="Einem Projekt oder Vorgang zuordnen" onPointerDown={(e) => e.stopPropagation()}
              onClick={() => karteOeffnen({ objekt: 'eingang', id: m.id, titel: `Mail · ${String(m.werte.betreff ?? '')}`.slice(0, 120) })}>Zuordnen</button>
              {/* Wunsch 10.12.2026: aus der Mail ein To-do – auch gleich hier */}
              <button type="button" class="knopf mini still" title="Ein To-do aus dieser Mail" disabled={!!m.werte.aufgabe} onPointerDown={(e) => e.stopPropagation()} onClick={() => todoAusMail(m)}>To-do</button></Show>
          </div>
        )}</For>
        <Show when={mails().length > 8}><button type="button" class="knopf klein still" onPointerDown={(e) => e.stopPropagation()} onClick={() => p.onApp('post', 'offen')}>alle {mails().length} in „Alles offen“</button></Show>
      </Show>
      <Show when={darf('eingang', 'schreiben')}><span class="knopf-reihe mw-lesen"><button type="button" class="knopf klein still" title="Postfach jetzt lesen (sonst nach dem Rhythmus)" onPointerDown={(e) => e.stopPropagation()} onClick={postfachLesen}>Postfach lesen</button>
        {/* Wunsch 10.12.2026: am Widget einstellen, wann gelesen wird – dieselben Felder wie in Mein Konto */}
        <button type="button" class="knopf klein still" title="Wann das Postfach gelesen wird" aria-label="Einstellungen des Posteingangs" onPointerDown={(e) => e.stopPropagation()} onClick={() => setEinst(true)}>⚙</button></span></Show>
      <Show when={einst()}><Dialog titel="Posteingang" onAbbrechen={() => setEinst(false)} knoepfe={<button type="button" class="knopf haupt" onClick={() => setEinst(false)}>Fertig</button>}>
        <PosteingangEinstellung /></Dialog></Show>
    </div>
  );
}

/** Handgriffe (Handy, Entscheidung 15.12.2026 „plakativer“, Variante A): vier große Kacheln für das, was unterwegs am häufigsten ist –
 *  Bautagebuch heute (fehlt der Bericht, wird er angelegt), Foto (gleich aufnehmen, dann zuordnen), Mängel und Post mit ihrer Zahl. */
export function HandgriffeWidget(p: { projekt?: string; onApp: (modul: string, ansicht?: string) => void }): JSX.Element {
  const offen = createMemo(() => offenePunkte(p.projekt ?? null));
  const maengel = () => offen().filter((x) => x.art === 'mangel'), heute = heuteIso();
  const mails = () => offen().filter((x) => x.art === 'mail').length;
  const tagebuch = () => { setBtAbsicht({ art: 'heute' }); p.onApp('bautagebuch'); };
  const foto = (f: File[]) => { if (!f.length) return; setBtAbsicht({ art: 'foto', dateien: f }); p.onApp('bautagebuch'); };
  const maengelZeigen = () => { merken('post.offen.filter', 'mangel'); p.onApp('post', 'offen'); };
  const zahl = (n: number) => (n ? <span class="hg-zahl">{n}</span> : null);
  return (
    <div class="hg">
      <Show when={darf('tagesbericht', 'lesen')}><button type="button" class="hg-kachel erst" onClick={tagebuch}><Zeichen name="bericht" groesse={30} />
        <span><b>Bautagebuch heute</b><small>{p.projekt ? 'Bericht von heute – fehlt er, wird er angelegt' : 'erst oben ein Projekt wählen'}</small></span></button></Show>
      <Show when={darf('foto', 'schreiben')}><label class="hg-kachel"><Zeichen name="foto" groesse={30} /><span><b>Foto</b><small>ins heutige Bautagebuch</small></span>
        <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; foto(f); }} /></label></Show>
      <button type="button" class="hg-kachel" onClick={maengelZeigen}><Zeichen name="mangel" groesse={30} />{zahl(maengel().length)}
        <span><b>Mängel</b><small>{maengel().length ? `${maengel().length} offen${maengel().some((x) => x.faellig && x.faellig <= heute) ? ' · Frist erreicht' : ''}` : 'keine offenen'}</small></span></button>
      <button type="button" class="hg-kachel" onClick={() => p.onApp('post', 'mails')}><Zeichen name="post" groesse={30} />{zahl(mails())}
        <span><b>Post</b><small>{mails() ? `${mails()} ${mails() === 1 ? 'Mail' : 'Mails'} offen` : 'Mails und Vorgänge'}</small></span></button>
    </div>
  );
}
