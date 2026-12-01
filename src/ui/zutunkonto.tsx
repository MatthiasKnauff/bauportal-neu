// Mein Konto → Zu tun (wie bisher „nur für mich“): je Zu-tun-Regel wie im Büro, an oder aus, eigene Schwelle; darunter, was ich in
// „Alles offen“ zurückgestellt oder ausgeblendet habe – mit „wieder zeigen“. Die Regeln selbst stehen in module/post/zutun.ts.
import { For, Show } from 'solid-js';
import type { Werte } from '../kern/modell';
import { ZUTUN_REGELN, regelnFuer } from '../module/post/zutun';
import { Auswahlliste } from './baukasten/auswahlliste';
import { ausfuehren, lebende } from './unterbau/abgleich';
import { ich, neueKennung } from './unterbau/api';
import { heuteIso } from '../kern/datum';
import { spaltenZiehbar } from './baukasten/spalten';

const WAHL = [{ wert: '', titel: 'wie im Büro' }, { wert: 'ja', titel: 'an' }, { wert: 'nein', titel: 'aus' }];

export function MeineZutunRegeln() {
  const eigene = () => lebende('zutun_eigen').filter((x) => x.werte.benutzer === ich().id);
  const buero = () => regelnFuer(lebende('zutun_regel'), []);
  const eigen = (key: string) => eigene().find((x) => x.werte.regel === key);
  const setzen = (key: string, werte: Werte) => {
    const e = eigen(key);
    if (e) ausfuehren({ objekt: 'zutun_eigen', art: 'aendern', objektId: e.id, werte }, 'Zu-tun-Regel für mich');
    else ausfuehren({ objekt: 'zutun_eigen', art: 'anlegen', objektId: neueKennung(), werte: { benutzer: ich().id, regel: key, ...werte } }, 'Zu-tun-Regel für mich');
  };
  const anWahl = (key: string) => { const a = eigen(key)?.werte.an; return a === true ? 'ja' : a === false ? 'nein' : ''; };
  const zurueck = () => lebende('zutun_zustand').filter((x) => x.werte.benutzer === ich().id && (x.werte.aus === true || String(x.werte.bis ?? '') > heuteIso()));
  return (
    <>
      <h3>Zu tun</h3>
      <p class="still-text klein-text">Was „Alles offen“ und die Startseite dir zeigen. Ab Werk gilt, was das Büro eingestellt hat (Post & Vorgänge → Zu-tun-Regeln); hier weichst du nur für dich ab.</p>
      <table ref={spaltenZiehbar('zutun.regeln')} class="zutun-regeln">
        <thead><tr><th>Regel</th><th>im Büro</th><th>für mich</th><th>Schwelle</th></tr></thead>
        <tbody><For each={ZUTUN_REGELN}>{(r) => (
          <tr>
            <td><b>{r.titel}</b><br /><span class="still-text klein-text">{r.text}</span></td>
            <td>{buero()[r.key]!.an ? 'an' : 'aus'}{r.schwelle ? ` · ${buero()[r.key]!.wert} ${r.schwelle.einheit}` : ''}</td>
            <td><Auswahlliste titel={`${r.titel}: für mich`} optionen={WAHL} wert={anWahl(r.key)} onWert={(w) => setzen(r.key, { an: w === '' ? null : w === 'ja' })} /></td>
            <td><Show when={r.schwelle}>{(s) => <label class="zutun-schwelle"><input type="number" min="0" max="365" aria-label={`${r.titel}: ${s().titel}`} placeholder={String(buero()[r.key]!.wert ?? '')}
              value={eigen(r.key)?.werte.wert == null ? '' : String(eigen(r.key)!.werte.wert)}
              onChange={(e) => setzen(r.key, { wert: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })} /> <span class="still-text klein-text">{s().titel}</span></label>}</Show></td>
          </tr>)}</For></tbody>
      </table>
      <Show when={zurueck().length}>
        <h4>Zurückgestellt und ausgeblendet</h4>
        <ul class="zutun-zurueck"><For each={zurueck()}>{(z) => (
          <li>{String(z.werte.titel ?? z.werte.key)} <span class="still-text">· {z.werte.aus === true ? 'ausgeblendet' : `bis ${String(z.werte.bis).split('-').reverse().join('.')}`}</span>{' '}
            <button type="button" class="verweis-knopf" onClick={() => ausfuehren({ objekt: 'zutun_zustand', art: 'loeschen', objektId: z.id }, 'Wieder zeigen')}>wieder zeigen</button></li>)}</For></ul>
      </Show>
    </>
  );
}
