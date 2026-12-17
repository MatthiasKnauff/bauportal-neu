// Stand der Regeln für „Alles offen“ (17.12.2026): Bürovorlage freigegeben, eingerichtet je Person, welcher Assistent offen ist –
// eigene Datei, damit „Alles offen“ (Hinweis) und die Regeln (Assistent, Bausteine) sich nicht gegenseitig einbinden.
import { createSignal } from 'solid-js';
import { POST_EINSTELLUNG_ID } from '../module/post/beipackzettel';
import { sicht } from './unterbau/abgleich';
import { ich } from './unterbau/api';

export type Modus = 'buero' | 'ich';
/** Bürovorlage freigegeben am (leer: noch nicht) */
export const freigabe = () => String(sicht.post_einstellung?.[POST_EINSTELLUNG_ID]?.werte.regeln_freigabe ?? '');
/** eingerichtet am (leer: noch nicht) – für mich oder eine andere Person */
export const eingerichtetAm = (id = ich().id) => String(sicht.benutzer?.[id]?.werte.regeln_eingerichtet ?? '');
export const [assistent, setAssistent] = createSignal<Modus | null>(null);
/** Den Assistenten öffnen – im Büro die Bürovorlage, sonst die eigenen Regeln */
export const regelAssistent = (m: Modus): void => { setAssistent(m); };
