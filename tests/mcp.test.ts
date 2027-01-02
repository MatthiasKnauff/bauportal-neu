// MCP-Server (server/mcp.ts, server/mcpzugang.ts) gegen eine echte Datenbank: Claude meldet sich an, die Person stimmt zu, Claude liest –
// nur mit ihren Rechten, ohne Namen, ohne Personal und ohne Projekte mit „Keine externe KI“. Und: Der Zugang endet wie eine Anmeldung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { register } from '../src/module';
import { rolleId } from '../src/kern/rechte';
import { BUERO_ID } from '../src/module/verwaltung/beipackzettel';
import { SYSTEM, schemaAnlegen, verbinden, type Absender, type Db } from '../src/server/db';
import { grundausstattung } from '../src/server/grundausstattung';
import { kennwortSetzen } from '../src/server/anmeldung';
import { befehlAusfuehren } from '../src/server/protokoll';
import { baueServer } from '../src/server/server';
import { rollenregelnAnmelden } from '../src/server/bereich';
import { WERKZEUGE } from '../src/server/mcp';

rollenregelnAnmelden();
const BASIS = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';
async function frischeDb(): Promise<{ db: Db; weg: () => Promise<void> }> {
  const name = 'bp_test_' + randomUUID().replace(/-/g, '');
  const admin = new pg.Client({ connectionString: BASIS });
  await admin.connect(); await admin.query(`create database ${name}`); await admin.end();
  const url = new URL(BASIS); url.pathname = '/' + name;
  const db = verbinden(url.toString());
  await schemaAnlegen(db, register); await grundausstattung(db, register);
  return { db, weg: async () => { await db.end(); const a = new pg.Client({ connectionString: BASIS }); await a.connect(); await a.query(`drop database ${name} with (force)`); await a.end(); } };
}
const tun = (db: Db, wer: Absender, objekt: string, art: 'anlegen' | 'aendern', objektId: string, werte: Record<string, unknown>) =>
  befehlAusfuehren(db, register, wer, { id: randomUUID(), objekt, art, objektId, werte: werte as never, gesehen: 0 });

test('MCP: anmelden, zustimmen, lesen – nur mit Rechten, ohne Namen; der Zugang endet wie eine Anmeldung', async () => {
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    // ---------- ein Büro mit zwei Projekten, einer Bauleiterin (nur in einem Projekt) und einer Bauherrin ----------
    const leitung = randomUUID(), bau = randomUUID(), offen = randomUUID(), zu = randomUUID(), fremd = randomUUID(), kontakt = randomUUID();
    await tun(db, SYSTEM, 'benutzer', 'anlegen', randomUUID(), { name: 'Anna Admin', anmeldename: 'anna', rolle: rolleId('admin') });
    await tun(db, SYSTEM, 'benutzer', 'anlegen', leitung, { name: 'Lea Leitung', anmeldename: 'lea', rolle: rolleId('bueroleitung') });
    await tun(db, SYSTEM, 'benutzer', 'anlegen', bau, { name: 'Bernd Bau', anmeldename: 'bernd', rolle: rolleId('bauleitung') });
    await kennwortSetzen(db, bau, 'ein-langes-kennwort');
    const lea: Absender = { id: leitung, name: 'Lea Leitung' };
    await tun(db, lea, 'projekt', 'anlegen', offen, { name: 'Umbau Ostermann', strasse: 'Lindenweg 12' });
    await tun(db, lea, 'projekt', 'anlegen', zu, { name: 'Neubau Geheimrat', ki_extern_aus: true });
    await tun(db, lea, 'projekt', 'anlegen', fremd, { name: 'Anbau Fremd' });
    for (const p of [offen, zu]) await tun(db, lea, 'projekt_mitglied', 'anlegen', randomUUID(), { projekt: p, benutzer: bau });
    await tun(db, lea, 'kontakt', 'anlegen', kontakt, { name: 'Gerda Ostermann', art: 'bauherr', ort: 'Essen', strasse: 'Lindenweg 12', telefon: '0201 445566', email: 'gerda@ostermann.example' });

    const ruf = (method: 'GET' | 'POST', url: string, o: { json?: unknown; form?: Record<string, string>; kopf?: Record<string, string> } = {}) => app.inject({ method, url,
      headers: { ...(o.form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...o.kopf }, payload: o.form ? new URLSearchParams(o.form).toString() : (o.json as object | undefined) });
    const mcp = async (token: string, method: string, params: unknown = {}) => (await ruf('POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method, params }, kopf: { authorization: `Bearer ${token}` } }));
    const rufe = async (token: string, name: string, args: unknown = {}) => { const r = (await mcp(token, 'tools/call', { name, arguments: args })).json().result as { content: { text: string }[]; isError: boolean }; return { text: r.content[0]!.text, fehler: r.isError }; };

    // ---------- ohne Schlüssel: 401 mit dem Wegweiser; die Wegweiser selbst ----------
    const ohne = await ruf('POST', '/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
    assert.equal(ohne.statusCode, 401);
    assert.match(String(ohne.headers['www-authenticate']), /^Bearer resource_metadata="http:\/\/[^"]+\/\.well-known\/oauth-protected-resource"$/);
    assert.equal((await ruf('GET', '/mcp')).statusCode, 405);
    const res = (await ruf('GET', '/.well-known/oauth-protected-resource')).json(), as = (await ruf('GET', '/.well-known/oauth-authorization-server')).json();
    assert.ok(String(res.resource).endsWith('/mcp')); assert.deepEqual(res.authorization_servers, [as.issuer]);
    assert.deepEqual(as.code_challenge_methods_supported, ['S256']); assert.ok(as.token_endpoint_auth_methods_supported.includes('none'));

    // ---------- Claude meldet sich als Programm an – nur mit einem Ziel bei Claude ----------
    const ZIEL = 'https://claude.ai/api/mcp/auth_callback';
    assert.equal((await ruf('POST', '/api/mcp/programm', { json: { client_name: 'Böse', redirect_uris: ['https://boese.example/cb'] }, kopf: { origin: 'https://boese.example' } })).statusCode, 400, 'fremdes Ziel');
    const prog = await ruf('POST', '/api/mcp/programm', { json: { client_name: 'Claude', redirect_uris: [ZIEL] } });
    assert.equal(prog.statusCode, 201);
    const client = prog.json().client_id as string;
    const pruefer = 'p'.repeat(50), probe = createHash('sha256').update(pruefer).digest('base64url');
    const anfrage = { response_type: 'code', client_id: client, redirect_uri: ZIEL, code_challenge: probe, code_challenge_method: 'S256', state: 'abc' };
    const seite = `/api/mcp/zustimmen?${new URLSearchParams(anfrage)}`;

    // ---------- die Person stimmt zu: erst, wenn das Büro es eingeschaltet hat und sie angemeldet ist ----------
    assert.equal((await ruf('GET', seite)).statusCode, 403, 'ab Werk aus');
    await tun(db, lea, 'buero', 'aendern', BUERO_ID, { mcp_zugang: true });
    assert.equal((await ruf('GET', seite)).statusCode, 401, 'nicht angemeldet');
    const an = await ruf('POST', '/api/anmelden', { json: { anmeldename: 'bernd', kennwort: 'ein-langes-kennwort' } });
    assert.equal(an.statusCode, 200);
    const cookie = String(an.headers['set-cookie']).split(';')[0]!;
    const frage = await ruf('GET', seite, { kopf: { cookie } });
    assert.equal(frage.statusCode, 200); assert.match(frage.body, /Bernd Bau/); assert.match(frage.body, /claude\.ai/);
    assert.equal((await ruf('GET', seite.replace('claude.ai', 'claude.example'), { kopf: { cookie } })).statusCode, 400, 'anderes Ziel als angemeldet');
    assert.equal((await ruf('POST', '/api/mcp/zustimmen', { form: { ...anfrage, wahl: 'ja' }, kopf: { cookie, origin: 'https://boese.example' } })).statusCode, 403, 'Zustimmung von fremder Seite');
    const nein = await ruf('POST', '/api/mcp/zustimmen', { form: { ...anfrage, wahl: 'nein' }, kopf: { cookie } });
    assert.match(String(nein.headers.location), /error=access_denied&state=abc$/);
    const zustimmen = async () => new URL(String((await ruf('POST', '/api/mcp/zustimmen', { form: { ...anfrage, wahl: 'ja' }, kopf: { cookie } })).headers.location)).searchParams.get('code')!;
    const abholen = (code: string, mit: Record<string, string> = {}) => ruf('POST', '/api/mcp/token', { form: { grant_type: 'authorization_code', code, client_id: client, redirect_uri: ZIEL, code_verifier: pruefer, ...mit } });
    assert.equal((await abholen(await zustimmen(), { code_verifier: 'falsch'.repeat(10) })).json().error, 'invalid_grant', 'falscher Nachweis');
    const code = await zustimmen(), schluessel = (await abholen(code)).json() as { access_token: string; refresh_token: string; expires_in: number };
    assert.ok(schluessel.access_token && schluessel.refresh_token); assert.equal(schluessel.expires_in, 3600);
    assert.equal((await abholen(code)).json().error, 'invalid_grant', 'ein Code gilt einmal');
    let token = schluessel.access_token;

    // ---------- das Protokoll ----------
    const start = (await mcp(token, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })).json().result;
    assert.equal(start.protocolVersion, '2025-06-18'); assert.equal(start.serverInfo.name, 'bauportal'); assert.ok(start.capabilities.tools);
    assert.equal((await ruf('POST', '/mcp', { json: { jsonrpc: '2.0', method: 'notifications/initialized' }, kopf: { authorization: `Bearer ${token}`, origin: 'https://claude.ai' } })).statusCode, 202, 'Mitteilung, auch mit fremder Herkunft');
    const liste = (await mcp(token, 'tools/list')).json().result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    assert.deepEqual(liste.map((w) => w.name), WERKZEUGE.map((w) => w.name)); assert.ok(liste.every((w) => w.annotations.readOnlyHint), 'alle Werkzeuge lesen nur');
    assert.equal((await mcp(token, 'gibtesnicht')).json().error.code, -32601);

    // ---------- lesen: Rechte, Namen, Personal, „Keine externe KI“ ----------
    const objekte = (JSON.parse((await rufe(token, 'objekte')).text) as { objekte: { objekt: string }[] }).objekte.map((o) => o.objekt);
    assert.ok(objekte.includes('projekt') && objekte.includes('kontakt'));
    for (const nie of ['personal_person', 'zeit_eintrag', 'zeit_tag']) assert.ok(!objekte.includes(nie), `${nie} geht nie hinaus`);
    assert.equal((await rufe(token, 'lesen', { objekt: 'personal_person' })).fehler, true);
    assert.match((await rufe(token, 'felder', { objekt: 'projekt' })).text, /^projekt: Projekte\./);
    const projekte = await rufe(token, 'lesen', { objekt: 'projekt', felder: ['name', 'strasse'] });
    const P = JSON.parse(projekte.text) as { gesamt: number; eintraege: { id: string; name: string; strasse: string }[] };
    assert.deepEqual(P.eintraege.map((p) => p.id), [offen], 'nur das eigene Projekt – nicht das fremde, nicht das mit „Keine externe KI“');
    assert.equal(P.gesamt, 1);
    for (const klar of ['Ostermann', 'Gerda', 'Lindenweg', 'Geheimrat', 'Fremd']) assert.ok(!projekte.text.includes(klar), `„${klar}“ steht nicht im Klartext da`);
    assert.match(P.eintraege[0]!.name, /^Umbau \[\[\d{12}\]\]$|^\[\[\d{12}\]\]$/);
    assert.equal((JSON.parse((await rufe(token, 'lesen', { objekt: 'projekt', id: zu })).text) as { gesamt: number }).gesamt, 0, 'auch mit Kennung nicht');
    const k = await rufe(token, 'lesen', { objekt: 'kontakt', suche: 'ostermann', felder: ['name', 'ort', 'strasse', 'telefon', 'email'] });
    const K = JSON.parse(k.text) as { eintraege: { id: string; name: string; ort: string; strasse: string; telefon: string; email: string }[] };
    assert.equal(K.eintraege.length, 1); assert.equal(K.eintraege[0]!.id, kontakt, 'Kennungen bleiben');
    assert.equal(K.eintraege[0]!.ort, 'Essen'); assert.match(K.eintraege[0]!.telefon, /^\[\[\d{12}\]\]$/); assert.match(K.eintraege[0]!.email, /^\[\[\d{12}\]\]$/);
    assert.ok(!/Ostermann|0201|ostermann\.example/.test(k.text));
    // derselbe Name, dieselbe Nummer – im Projekt wie an der Adresse, heute wie beim nächsten Aufruf
    assert.equal(K.eintraege[0]!.strasse, P.eintraege[0]!.strasse); assert.match(K.eintraege[0]!.strasse, /^\[\[\d{12}\]\]$/);
    assert.equal((JSON.parse((await rufe(token, 'lesen', { objekt: 'kontakt', id: kontakt })).text) as typeof K).eintraege[0]!.name, K.eintraege[0]!.name);
    assert.equal((await rufe(token, 'lesen', { objekt: 'kontakt', wo: { gibtsnicht: 1 } })).fehler, true);
    // jede Abfrage steht im Protokoll des KI-Ausgangs
    const aus = (await db.query("select aufgabe, ersetzt, benutzer_name from kern_ki_ausgang where art = 'mcp' order by id")).rows as { aufgabe: string; ersetzt: number; benutzer_name: string }[];
    assert.ok(aus.length >= 6 && aus.every((a) => a.benutzer_name === 'Bernd Bau')); assert.ok(aus.some((a) => a.aufgabe === 'mcp: lesen' && a.ersetzt >= 3));

    // ---------- mit dem Schlüssel geht nichts anderes, und er ändert nichts ----------
    assert.equal((await ruf('GET', '/api/schnappschuss', { kopf: { authorization: `Bearer ${token}` } })).statusCode, 401, 'kein Zugang zur Oberfläche');
    assert.equal((await ruf('GET', '/api/schnappschuss', { kopf: { cookie: `bp_sitzung=${token}` } })).statusCode, 401);

    // ---------- erneuern: der alte Schlüssel gilt nicht mehr ----------
    const neu = (await ruf('POST', '/api/mcp/token', { form: { grant_type: 'refresh_token', refresh_token: schluessel.refresh_token, client_id: client } })).json() as { access_token: string; refresh_token: string };
    assert.ok(neu.access_token && neu.access_token !== token);
    assert.equal((await mcp(token, 'tools/list')).statusCode, 401);
    assert.equal((await ruf('POST', '/api/mcp/token', { form: { grant_type: 'refresh_token', refresh_token: schluessel.refresh_token, client_id: client } })).json().error, 'invalid_grant', 'auch der alte zum Erneuern nicht');
    token = neu.access_token;
    assert.equal((await mcp(token, 'tools/list')).statusCode, 200);

    // ---------- der Zugang steht unter „Angemeldet“ und endet dort ----------
    const sitz = ((await ruf('GET', '/api/sitzungen', { kopf: { cookie } })).json() as { sitzungen: { kurz: string; geraet: string }[] }).sitzungen;
    const claude = sitz.find((s) => s.geraet.startsWith('Claude über MCP'));
    assert.ok(claude, 'steht in der Liste'); assert.equal(sitz.length, 2);
    // das Büro schaltet ab: sofort zu, ohne dass der Zugang verloren geht
    await tun(db, lea, 'buero', 'aendern', BUERO_ID, { mcp_zugang: false });
    assert.equal((await mcp(token, 'tools/list')).statusCode, 403);
    await tun(db, lea, 'buero', 'aendern', BUERO_ID, { mcp_zugang: true });
    assert.equal((await mcp(token, 'tools/list')).statusCode, 200);
    assert.equal((await ruf('POST', '/api/sitzungen/beenden', { json: { kurz: claude!.kurz }, kopf: { cookie } })).statusCode, 200);
    assert.equal((await mcp(token, 'tools/list')).statusCode, 401, 'beendet');
    assert.equal((await ruf('POST', '/api/mcp/token', { form: { grant_type: 'refresh_token', refresh_token: neu.refresh_token, client_id: client } })).json().error, 'invalid_grant');
    // ein neues Kennwort beendet auch einen Zugang für Claude
    const t2 = ((await abholen(await zustimmen())).json() as { access_token: string }).access_token;
    assert.equal((await mcp(t2, 'tools/list')).statusCode, 200);
    assert.equal((await ruf('POST', '/api/kennwort', { json: { altesKennwort: 'ein-langes-kennwort', kennwort: 'noch-ein-langes-kennwort' }, kopf: { cookie } })).statusCode, 200);
    assert.equal((await mcp(t2, 'tools/list')).statusCode, 401);
  } finally { await app.close(); await weg(); }
});
