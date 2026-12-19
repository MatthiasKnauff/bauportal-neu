// Vorführen (Entscheidung 08.12.2026): das Büro zeigt Interessierten das Bauportal – ein Link für bis zu 5 Zuschauer:innen, mit Bild und
// Ton (Mikrofon), geleitet über den eigenen Server (kein fremder TURN-Dienst). Wer vorführt, teilt Bildschirm und Mikrofon im Bauportal;
// die Oberfläche schickt etwa zwei Bilder je Sekunde (nur bei Änderung) und den Ton in kurzen, für sich abspielbaren Stücken. Die
// Zuschauerseite liegt bei den Partnerseiten (/partner/vorfuehren/<Schlüssel>) – im Bauportal selbst oder auf dem Partnerportal-Server,
// dem das Bauportal Bild und Ton weiterreicht (er ruft nie selbst an). Alles liegt nur im Speicher und ist mit dem Ende weg.
import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { htmlText as sicher } from '../kern/xml';
import { seite } from './partner';

export const ZUSCHAUER_HOECHSTENS = 5;
export const BILD_HOECHSTENS = 1_500_000;
export const TON_HOECHSTENS = 400_000;
const OHNE_TAKT_ENDE = 60_000;      // eine Minute ohne Bild und Ton (Fenster zu, Netz weg) → vorbei
const ZUSCHAUER_WEG = 15_000;       // wer so lange nichts abholt, zählt nicht mehr
const TON_BEHALTEN = 8;             // die letzten Tonstücke (je etwa 2 s)
export const SCHLUESSEL_FORM = /^[A-Za-z0-9_-]{32,64}$/;

interface Lauf { schluessel: string; titel: string; seit: number; takt: number; bild: { n: number; daten: Buffer } | null; ton: { n: number; daten: Buffer; typ: string }[]; tonN: number;
  zuschauer: Map<string, { name: string; zuletzt: number }>; ende: boolean }
const LAEUFE = new Map<string, Lauf>();

export const neuerSchluessel = () => randomBytes(24).toString('base64url');

/** Was das Büro schickt (im Bauportal direkt, auf dem Partnerportal-Server über den Abgleich). */
export interface Takt { titel?: string; bild?: string /* JPEG, Base64 */; ton?: string /* Base64 */; tonTyp?: string; ende?: boolean }
export function taktSetzen(schluessel: string, t: Takt): { zuschauer: string[]; ende: boolean } {
  if (!SCHLUESSEL_FORM.test(schluessel)) throw new Error('Unbekannte Vorführung');
  let l = LAEUFE.get(schluessel);
  if (!l) { l = { schluessel, titel: '', seit: Date.now(), takt: Date.now(), bild: null, ton: [], tonN: 0, zuschauer: new Map(), ende: false }; LAEUFE.set(schluessel, l); }
  if (t.titel != null) l.titel = String(t.titel).slice(0, 120);
  if (t.bild) {
    const roh = Buffer.from(t.bild, 'base64');
    if (roh.length > BILD_HOECHSTENS || roh[0] !== 0xff || roh[1] !== 0xd8) throw new Error('Das Bild ließ sich nicht lesen');
    l.bild = { n: (l.bild?.n ?? 0) + 1, daten: roh };
  }
  if (t.ton) {
    const roh = Buffer.from(t.ton, 'base64');
    if (roh.length > TON_HOECHSTENS) throw new Error('Das Tonstück ist zu groß');
    l.ton.push({ n: ++l.tonN, daten: roh, typ: /^audio\/[a-z0-9.+;=, -]+$/i.test(t.tonTyp ?? '') ? String(t.tonTyp) : 'audio/webm' });
    if (l.ton.length > TON_BEHALTEN) l.ton.splice(0, l.ton.length - TON_BEHALTEN);
  }
  l.takt = Date.now();
  if (t.ende) { l.ende = true; l.bild = null; l.ton = []; setTimeout(() => LAEUFE.delete(schluessel), ZUSCHAUER_WEG * 2).unref?.(); }
  return { zuschauer: zuschauerVon(l), ende: l.ende };
}
const zuschauerVon = (l: Lauf) => [...l.zuschauer.values()].filter((z) => Date.now() - z.zuletzt < ZUSCHAUER_WEG).map((z) => z.name);

/** Aufräumen: Vorführungen ohne Takt enden von selbst. */
export function aufraeumen(): void { for (const l of LAEUFE.values()) if (!l.ende && Date.now() - l.takt > OHNE_TAKT_ENDE) taktSetzen(l.schluessel, { ende: true }); }

/** Zuschauerseite und ihre Abrufe – dort, wo die Partnerseiten laufen. */
export function vorfuehrenSeiten(app: FastifyInstance): void {
  const uhr = setInterval(aufraeumen, 15_000); app.addHook('onClose', async () => clearInterval(uhr));
  const lauf = (s: string) => (SCHLUESSEL_FORM.test(s) ? LAEUFE.get(s) : undefined);
  // wer zusieht: eine Kennung im Cookie dieses Links; höchstens fünf gleichzeitig
  const zuschauer = (l: Lauf, kennung: string, name: string): boolean => {
    for (const [k, z] of l.zuschauer) if (Date.now() - z.zuletzt > ZUSCHAUER_WEG) l.zuschauer.delete(k);
    const da = l.zuschauer.get(kennung);
    if (!da && l.zuschauer.size >= ZUSCHAUER_HOECHSTENS) return false;
    l.zuschauer.set(kennung, { name: (name || da?.name || 'Gast').slice(0, 60), zuletzt: Date.now() });
    return true;
  };
  const kennungAus = (cookie: string | undefined) => /(?:^|;\s*)vz=([A-Za-z0-9_-]{16,40})/.exec(cookie ?? '')?.[1] ?? '';
  app.get('/partner/vorfuehren/:s', async (req, reply) => {
    const s = (req.params as { s: string }).s, l = lauf(s);
    reply.header('Cache-Control', 'no-store').type('text/html; charset=utf-8');
    if (!l || l.ende) return seite('Vorführung', '<main><h2>Diese Vorführung läuft gerade nicht</h2><p>Sie hat noch nicht begonnen oder ist schon zu Ende. Bitte den Link später noch einmal öffnen.</p></main>');
    let kennung = kennungAus(req.headers.cookie);
    if (!kennung) { kennung = randomBytes(16).toString('base64url'); reply.header('Set-Cookie', `vz=${kennung}; Path=/partner/vorfuehren/${s}; HttpOnly; SameSite=Lax; Secure; Max-Age=86400`); }
    if (!zuschauer(l, kennung, '')) return seite('Vorführung', `<main><h2>Die Vorführung ist voll</h2><p>Es sehen schon ${ZUSCHAUER_HOECHSTENS} Personen zu. Bitte in ein paar Minuten noch einmal versuchen.</p></main>`);
    const basis = `/partner/vorfuehren/${s}`;
    return seite(`Vorführung ${l.titel}`.trim(), `<main class="vf"><style>.vf{padding:8px 12px}.vf-bild{display:block;width:100%;max-height:calc(100vh - 110px);object-fit:contain;background:#222;border-radius:6px}
.vf-leiste{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 8px}.vf-leiste b{flex:1}.vf-ton{display:none}</style>
<div class="vf-leiste"><b>${sicher(l.titel || 'Vorführung')}</b><button type="button" class="knopf vf-ton" id="ton">🔊 Ton einschalten</button><small id="stand">verbunden</small></div>
<img class="vf-bild" id="bild" src="${basis}/bild?n=0" alt="Bildschirm der Vorführung">
<noscript><p>Ohne JavaScript erneuert sich das Bild nicht von selbst und es gibt keinen Ton – bitte die Seite neu laden.</p></noscript></main>`,
    // Bild: das neueste holen, sobald es ein neues gibt; Ton: Stücke der Reihe nach abspielen, Start erst auf Klick (Regel der Browser)
    `document.addEventListener('DOMContentLoaded',function(){var B=${JSON.stringify(basis)},n=0,t=0,ctx=null,naechst=0,an=false,img=document.getElementById('bild'),st=document.getElementById('stand'),kn=document.getElementById('ton');
function bild(){fetch(B+'/neu?n='+n+'&t='+t,{cache:'no-store',credentials:'same-origin'}).then(function(r){return r.json();}).then(function(j){if(j.ende){st.textContent='Die Vorführung ist zu Ende.';return;}
if(j.n!==n){n=j.n;img.src=B+'/bild?n='+n;}if(j.ton)kn.style.display=an?'none':'inline-block';if(an&&j.t>t)ton(j.t);st.textContent=j.zuschauer+' sehen zu';setTimeout(bild,400);}).catch(function(){st.textContent='Verbindung unterbrochen …';setTimeout(bild,2000);});}
var kette=Promise.resolve();
function ton(bis){var ab=t;t=bis;for(var i=ab+1;i<=bis;i++)(function(k){kette=kette.then(function(){return fetch(B+'/ton?n='+k,{cache:'no-store',credentials:'same-origin'});}).then(function(r){return r.ok?r.arrayBuffer():null;}).then(function(a){if(!a)return null;return ctx.decodeAudioData(a);}).then(function(p){if(!p)return;
var q=ctx.createBufferSource();q.buffer=p;q.connect(ctx.destination);var w=Math.max(ctx.currentTime+0.25,naechst);q.start(w);naechst=w+p.duration;}).catch(function(){});})(i);}
kn.addEventListener('click',function(){ctx=new (window.AudioContext||window.webkitAudioContext)();an=true;kn.style.display='none';fetch(B+'/neu?n=-1&t=0',{cache:'no-store',credentials:'same-origin'}).then(function(r){return r.json();}).then(function(j){t=Math.max(0,j.t-1);});});
bild();});`);
  });
  // ob es Neues gibt (zählt als „sieht zu“) – Nummer des Bildes und des letzten Tonstücks
  app.get('/partner/vorfuehren/:s/neu', async (req, reply) => {
    const l = lauf((req.params as { s: string }).s); reply.header('Cache-Control', 'no-store');
    if (!l || l.ende) return { ende: true };
    const k = kennungAus(req.headers.cookie);
    if (!k || !zuschauer(l, k, '')) { reply.code(403); return { ende: true }; }
    return { ende: false, n: l.bild?.n ?? 0, t: l.tonN, ton: l.tonN > 0, zuschauer: zuschauerVon(l).length };
  });
  app.get('/partner/vorfuehren/:s/bild', async (req, reply) => {
    const l = lauf((req.params as { s: string }).s); reply.header('Cache-Control', 'no-store');
    if (!l?.bild || !l.zuschauer.has(kennungAus(req.headers.cookie))) { reply.code(404); return ''; }
    return reply.type('image/jpeg').send(l.bild.daten);
  });
  app.get('/partner/vorfuehren/:s/ton', async (req, reply) => {
    const l = lauf((req.params as { s: string }).s), n = Number((req.query as { n?: string }).n); reply.header('Cache-Control', 'no-store');
    const stueck = l?.ton.find((x) => x.n === n);
    if (!stueck || !l!.zuschauer.has(kennungAus(req.headers.cookie))) { reply.code(404); return ''; }
    return reply.type(stueck.typ).send(stueck.daten);
  });
}
