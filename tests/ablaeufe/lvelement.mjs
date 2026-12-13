// Fenster und Türen aus dem LV heraus (Wunsch 08.12.2026): Kennzeichen F/T an der Position, Klick öffnet das Element im Türbauer bzw.
// Fensterbau, „Fotos & Dokumente“ zeigt die Ansicht mit „bearbeiten“, die Ansicht lässt sich aus dem LV nehmen. Läuft nach ava.mjs + tueren.mjs (LV „Türen“).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1700, height: 1100 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'aendern', objektId, werte }] } });
// Türen mit Maßen, damit sie eine Ansicht haben; dann das LV abgleichen
{ const S = await snap(); for (const t of S.tuer.filter((x) => !x.geloescht && /^T/.test(x.werte.nr))) await bef('tuer', t.id, { b: 885, h: 2130 }); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
const menue = a.getByRole('toolbar', { name: 'Menüleiste' });
await menue.getByRole('button', { name: /abgleichen/ }).click(); await a.waitForTimeout(600);
await menue.getByRole('button', { name: /^Zum LV/ }).first().click(); await a.waitForTimeout(800);
const pos = async () => (await snap()).lv_position.filter((p) => !p.geloescht && /#tuer\|/.test(p.werte.quelle ?? '') && p.werte.art === 'normal' && !/\|zub\|/.test(p.werte.quelle) && Number(p.werte.menge) > 0);   // ohne die auf 0 gesetzten alten Ausführungen
const marken = a.locator('.platz-mitte .lvt-marke.element');
ok(await marken.count() >= 2 && (await marken.allInnerTexts()).every((t) => t === 'T'), `Kennzeichen „T“ an den Positionen aus der Türliste (${await marken.count()})`);
ok((await pos()).every((p) => String(p.werte.skizze ?? '').startsWith('<svg')), 'jede Tür-Position hat ihre Ansicht');
// Klick auf das Kennzeichen: das Element im Türbauer
const oz = (await pos())[0].werte.oz, zeileMit = a.locator('.platz-mitte .lvt-zeile').filter({ has: a.locator('.lvt-oz', { hasText: new RegExp(`^${oz.replace(/\./g, '\\.')}$`) }) }).first();
await zeileMit.locator('.lvt-marke.element').click(); await a.waitForTimeout(600);
const fenster = a.locator('.schwebefenster');
ok(await fenster.count() === 1 && /Tür T0\d bearbeiten/.test(await fenster.innerText()) && await fenster.locator('.tuerbau').count() === 1, 'Klick auf „T“: Fenster „Tür … bearbeiten“ mit dem Türbauer');
await fenster.getByRole('checkbox', { name: 'Türstopper' }).click(); await a.waitForTimeout(400);
await fenster.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(400);
ok(await a.getByRole('button', { name: /abgleichen|Abgleichen|Stand/ }).count() >= 0 && (await snap()).tuer.some((t) => /stopper/.test(t.werte.ausstattung ?? '')), 'im Türbauer geändert: an der Tür gespeichert');
// Doppelklick: Eigenschaften → Fotos & Dokumente zeigt die Ansicht und „bearbeiten“
await zeileMit.locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
const eig = a.locator('.schwebefenster'); await eig.waitFor();
await eig.getByRole('tab', { name: 'Fenster & Türen' }).click(); await a.waitForTimeout(400);
ok(await eig.getByRole('switch', { name: 'Tür' }).isChecked() && !(await eig.getByRole('switch', { name: 'Tür' }).isDisabled()), 'Position aus der Türliste: Schalter „Tür“ an und schaltbar (aus: aus dem LV lösen)');
ok(await eig.locator('.pos-element img').count() === 1 && /Aus der Türliste/.test(await eig.locator('.pos-element').innerText()) && await eig.getByRole('button', { name: /T0\d bearbeiten …/ }).count() >= 1, 'Fotos & Dokumente: Ansicht der Tür, Herkunft und „bearbeiten“ – ' + (await eig.locator('.pos-element').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120));
ok(await eig.locator('.pos-element img').evaluate((i) => i.complete && i.naturalWidth > 0), 'das Bild wird wirklich gezeigt');
await a.screenshot({ path: '/tmp/pruef/lvelement.png' });
// Ansicht ein/aus und Maße ein/aus (09.12.2026): „nicht im LV“ nimmt sie nur aus dem Ausdruck – an der Position steht sie blass
{ const vor = (await pos()).find((p) => p.werte.skizze); ok(/>\d{3,4}</.test(decodeURIComponent(vor.werte.skizze)) || /font-size/.test(vor.werte.skizze), 'Tür: Ansicht zuerst mit Maßen');
  await eig.getByLabel('mit Maßen').uncheck(); await a.waitForTimeout(500);
  const ohneMass = (await pos()).find((p) => p.id === vor.id); ok(ohneMass.werte.skizze_mass === 'nein' && ohneMass.werte.skizze.length < vor.werte.skizze.length, '„mit Maßen“ aus: Ansicht ohne Maßkette');
  await eig.getByLabel('mit Maßen').check(); await a.waitForTimeout(500); }
await eig.getByLabel('Ansicht im LV zeigen').uncheck(); await a.waitForTimeout(500);
{ const ohne = (await pos()).filter((p) => p.werte.ohne_skizze === true); ok(ohne.length === 1 && !!ohne[0].werte.skizze && await eig.locator('.pos-element-bild.blass img').count() === 1, 'Ansicht nicht im LV: bleibt blass an der Position');
  { const r = await a.request.post('http://localhost:8000/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: ohne[0].werte.lv } }); const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
    fs.writeFileSync('/tmp/pruef/lvelement.pdf', await r.body()); const bilder = execFileSync('pdfimages', ['-list', '/tmp/pruef/lvelement.pdf']).toString().split('\n').length;
    const mit = (await pos()).filter((p) => p.werte.skizze && p.werte.ohne_skizze !== true).length; console.log('Bilder im PDF (Zeilen der Liste)', bilder, 'Positionen mit Ansicht im LV', mit); }
  await eig.getByRole('button', { name: /T0\d bearbeiten …/ }).first().click(); await a.waitForTimeout(600);
  ok(/Tür T0\d bearbeiten/.test(await a.locator('.schwebefenster').innerText()), '„bearbeiten“ aus den Eigenschaften öffnet das Element');
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);
  const ab = menue.getByRole('button', { name: /abgleichen/ }); if (await ab.count()) { await ab.click(); await a.waitForTimeout(600); }
  const nach = (await pos()).find((p) => p.id === ohne[0].id); ok(nach.werte.ohne_skizze === true && !!nach.werte.skizze, 'nach dem Abgleichen: bleibt „nicht im LV“, die Ansicht selbst folgt weiter der Liste'); }
// Knopf „Tür …“ an einer freien Position (Wunsch 08.12.2026): Element entsteht in der Türliste, hängt direkt an der Position, der Türbauer geht auf – Text und Ansicht folgen
{ const S = await snap(), lvId = (await pos())[0].werte.lv, lv = S.lv.find((x) => x.id === lvId), frei = crypto.randomUUID(), vorher = S.tuer.filter((x) => !x.geloescht).length;
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: frei, werte: { projekt: lv.werte.projekt, lv: lvId, oz: '99.0010', art: 'normal', kurztext: 'Freie Position für eine Tür', menge: 1 } }] } });
  await a.getByRole('tab', { name: /Leistungsverzeichnis|LV bearbeiten/ }).first().click(); await a.waitForTimeout(1500);
  const z = a.locator('.platz-mitte .lvt-zeile', { hasText: 'Freie Position für eine Tür' }).first(); await z.scrollIntoViewIfNeeded();
  await z.locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
  const e2 = a.locator('.schwebefenster');
  await e2.getByRole('tab', { name: 'Fenster & Türen' }).click(); await a.waitForTimeout(300);
  ok(await e2.getByRole('switch', { name: 'Fenster' }).isEnabled() && !(await e2.getByRole('switch', { name: 'Tür' }).isChecked()), 'freie Position: Schalter „Fenster“ und „Tür“ im Reiter „Fenster & Türen“, beide aus');
  // erst Fenster, dann wieder aus: normale Position, das Element im Papierkorb, der Text bleibt
  await e2.getByRole('switch', { name: 'Fenster' }).check(); await a.waitForTimeout(900);
  { const Sf = await snap(), pf = Sf.lv_position.find((x) => x.id === frei); ok(/#fenster\|element$/.test(pf.werte.quelle ?? '') && /Einbauposition/.test(pf.werte.langtext ?? ''), 'Schalter „Fenster“ an: Element angelegt, Text steht');
    const elF = pf.werte.quelle.split('#')[0];
    // Zubehör am Element (Fehler 11.12.2026): Fensterbank & Co. stehen als eigene Positionen hinter der Position
    await e2.getByRole('button', { name: /bearbeiten …/ }).first().click(); await a.waitForTimeout(800);
    const zub = a.locator('.schwebefenster .fb-zubehoer .fb-zub-zeile').first(), zubTitel = (await zub.locator('span').first().innerText()).trim();
    await zub.getByRole('radio').nth(1).click(); await a.waitForTimeout(1200);
    const Sz = await snap(), zp = Sz.lv_position.filter((x) => !x.geloescht && String(x.werte.quelle ?? '').startsWith(`${elF}#fenster|`) && !String(x.werte.quelle).endsWith('|element'));
    ok(zp.length === 1 && zp[0].werte.lv === pf.werte.lv && /Es gelten die Maße der Fenster/.test(String(zp[0].werte.langtext)), `Zubehör „${zubTitel}“ eingeschaltet: eigene Position im LV (${zp.map((x) => x.werte.kurztext).join()})`);
    // 13.12.2026: es stand oben im LV (ohne Titel) – jetzt im Titel der Fensterposition, gleich dahinter
    { const pfz = Sz.lv_position.find((x) => x.id === frei), t = (oz) => String(oz).split('.').slice(0, -1).join('.');
      ok(zp[0] && t(zp[0].werte.oz) === t(pfz.werte.oz) && String(zp[0].werte.oz) > String(pfz.werte.oz), `Zubehör steht hinter der Fensterposition (${pfz.werte.oz} → ${zp[0]?.werte.oz})`); }
    await zub.getByRole('radio').first().click(); await a.waitForTimeout(1200);
    const Sy = await snap(), zy = Sy.lv_position.find((x) => x.id === zp[0]?.id);
    ok(zy && zy.geloescht, 'Zubehör wieder „nein“: die Position ist wieder gelöscht');
    await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(400);
    await z.locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
    await a.locator('.schwebefenster').getByRole('tab', { name: 'Fenster & Türen' }).click(); await a.waitForTimeout(300);
    await e2.getByRole('switch', { name: 'Fenster' }).uncheck(); await a.waitForTimeout(900);
    const Sg = await snap(), pg = Sg.lv_position.find((x) => x.id === frei);
    ok(!pg.werte.quelle && !pg.werte.skizze && /Einbauposition/.test(pg.werte.langtext ?? '') && Sg.tuer.find((x) => x.id === elF).geloescht, 'Schalter aus: wieder eine normale Position – Text bleibt, Element im Papierkorb'); }
  await e2.getByRole('switch', { name: 'Tür' }).check(); await a.waitForTimeout(900);
  ok(await a.locator('.schwebefenster .tuerbau').count() === 0 && await e2.getByRole('button', { name: /bearbeiten …/ }).count() === 1, 'Schalter „Tür“ an: Ansicht und „bearbeiten …“ – der Bauer öffnet erst auf Klick');
  let S2 = await snap(), p2 = S2.lv_position.find((x) => x.id === frei), neu = S2.tuer.filter((x) => !x.geloescht);
  ok(neu.length === vorher + 1 && /#tuer\|element$/.test(p2.werte.quelle ?? '') && String(p2.werte.skizze ?? '').startsWith('<svg') && /Einbauposition/.test(p2.werte.langtext ?? ''), 'Tür angelegt, hängt an der Position – Text und Ansicht stehen (' + p2.werte.quelle + ')');
  await e2.getByRole('button', { name: /bearbeiten …/ }).click(); await a.waitForTimeout(800);
  ok(await a.locator('.schwebefenster .tuerbau').count() === 1, '„bearbeiten …“: der Türbauer ist offen');
  await a.locator('.schwebefenster .tuerbau').getByRole('radiogroup', { name: 'Bauer' }).getByRole('radio', { name: 'Haustür / Außentür' }).click(); await a.waitForTimeout(900);
  S2 = await snap(); p2 = S2.lv_position.find((x) => x.id === frei);
  ok(/Haustür/.test(p2.werte.langtext) && /14351/.test(p2.werte.langtext), 'im Türbauer auf Haustür: der Text der Position folgt');
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
  // Rückfluss (09.12.2026): im LV-Text die Maße ändern – die Tür in der Liste bekommt sie, der getippte Text (auch eine freie Zeile) bleibt
  { await z.locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
    await a.locator('.schwebefenster').getByRole('tab', { name: 'Allgemein' }).click(); await a.waitForTimeout(300);
    const ta = a.locator('.schwebefenster textarea').first(), alt = await ta.inputValue();
    await ta.fill(alt.replace(/Maße \(bxh\): [^\n]+/, 'Maße (bxh): 1,1x2,13') + '\nBauseits: Vordach'); await ta.press('Tab'); await a.waitForTimeout(300);
    await a.waitForTimeout(900); await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(500);
    const S4 = await snap(), p4 = S4.lv_position.find((x) => x.id === frei), t4 = S4.tuer.find((x) => x.id === p4.werte.quelle.split('#')[0]);
    ok(Number(t4.werte.b) === 1100, 'Rückfluss: Breite aus dem LV-Text steht an der Tür (' + t4.werte.b + ')');
    ok(/Bauseits: Vordach/.test(p4.werte.langtext) && /1,1x2,13/.test(p4.werte.langtext), 'der getippte Text bleibt – auch die freie Zeile');
    ok(/>1\.?100</.test(p4.werte.skizze), 'die Ansicht der Position zeigt das neue Maß');
    ok(/Bauseits: Vordach/.test(t4.werte.bem ?? ''), 'die freie Zeile steht in der Bemerkung der Tür (' + (t4.werte.bem ?? '') + ')'); }
  // die Liste nimmt das Element nicht noch einmal ins LV
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
  const ab = menue.getByRole('button', { name: /abgleichen/ }); if (await ab.count()) { await ab.click(); await a.waitForTimeout(700); }
  const S3 = await snap(), el = p2.werte.quelle.split('#')[0];
  const elNr = S3.tuer.find((x) => x.id === el).werte.nr, nennt = (x) => new RegExp(`Einbauposition: [^\\n]*\\b${elNr}\\b`).test(x.werte.langtext ?? '');
  const zweite = S3.lv_position.filter((x) => !x.geloescht && x.werte.art === 'normal' && Number(x.werte.menge) > 0 && nennt(x) && !/\|zub\|/.test(x.werte.quelle ?? ''));
  ok(zweite.map((x) => x.id).join() === frei, 'Abgleichen aus der Liste legt für das Element keine zweite Position an (Zubehör der Tür steht als eigene Position dahinter)'); }
// Gleiche Türen einer Position (Wunsch 09.12.2026): eine Zeile „2 gleiche Türen“, „alle bearbeiten …“ ändert beide; ausschalten löst aus dem LV
{ const S = await snap(), vor = S.tuer.find((t) => !t.geloescht && /^T0[1-3]$/.test(t.werte.nr) && /Innen/i.test(t.werte.art ?? ''));
  const neu = ['T08', 'T09'].map((nr) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...vor.werte, nr, bem: null, nicht_ins_lv: null, raum: null, raumname: null, farbe: 'Gleichgrau' } }));
  await a.request.post(B + '/api/befehle', { data: { befehle: neu } });
  const ids = neu.map((x) => x.objektId);
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
  const ab = menue.getByRole('button', { name: /abgleichen/ }); if (await ab.count()) { await ab.click(); await a.waitForTimeout(800); }
  const S1 = await snap(), lv = S1.lv_position.find((p) => !p.geloescht && p.werte.art === 'normal' && /Einbauposition: T08, T09/.test(p.werte.langtext ?? ''));
  ok(!!lv, 'T08 und T09 (gleich gebaut) stehen in einer Position');
  await menue.getByRole('button', { name: /^Zum LV/ }).first().click(); await a.waitForTimeout(800);
  await a.locator('.platz-mitte .lvt-zeile').filter({ has: a.locator('.lvt-oz', { hasText: new RegExp(`^${lv.werte.oz.replace(/\./g, '\\.')}$`) }) }).first().locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
  const e2 = a.locator('.schwebefenster'); await e2.getByRole('tab', { name: 'Fenster & Türen' }).click(); await a.waitForTimeout(400);
  const t = await e2.locator('.pos-element').innerText();
  ok(/2 gleiche Türen: T08, T09/.test(t) && await e2.getByRole('button', { name: 'alle bearbeiten …' }).count() === 1 && await e2.getByRole('button', { name: /T0[89] bearbeiten/ }).count() === 0, 'eine Zeile „2 gleiche Türen“ mit einem „alle bearbeiten …“, einzelne zugeklappt');
  await e2.getByRole('button', { name: 'alle bearbeiten …' }).click(); await a.waitForTimeout(600);
  const bau = a.locator('.schwebefenster', { hasText: '2 gleiche Türen' });
  ok(await bau.count() === 1, 'Fenster „2 gleiche Türen (T08, T09) bearbeiten“');
  await bau.getByRole('checkbox', { name: 'Türstopper' }).click(); await a.waitForTimeout(800);
  const S2 = await snap(), st = ids.map((id) => /stopper/.test(S2.tuer.find((x) => x.id === id).werte.ausstattung ?? ''));
  ok(st.every(Boolean), 'die Änderung gilt für beide Türen');
  ok(S2.tuer.find((x) => x.id === ids[1]).werte.nr === 'T09', 'die Nr. bleibt je Tür');
  await bau.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(400);
  // ausschalten: aus dem LV lösen – Position normal, Text bleibt, Türen bleiben mit „nicht ins LV“, der Abgleich legt sie nicht wieder an
  await a.locator('.platz-mitte .lvt-zeile').filter({ has: a.locator('.lvt-oz', { hasText: new RegExp(`^${lv.werte.oz.replace(/\./g, '\\.')}$`) }) }).first().locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
  await a.locator('.schwebefenster').getByRole('tab', { name: 'Fenster & Türen' }).click(); await a.waitForTimeout(300);
  await a.locator('.schwebefenster').getByRole('switch', { name: 'Tür' }).click(); await a.waitForTimeout(700);
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(400);
  const S3 = await snap(), p3 = S3.lv_position.find((x) => x.id === lv.id);
  ok(!p3.werte.quelle && /T08, T09/.test(p3.werte.langtext ?? ''), 'gelöst: normale Position, der Text bleibt');
  ok(ids.every((id) => { const x = S3.tuer.find((y) => y.id === id); return !x.geloescht && x.werte.nicht_ins_lv === true; }), 'die Türen bleiben in der Liste – „nicht ins LV“');
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
  const ab2 = menue.getByRole('button', { name: /abgleichen/ }); if (await ab2.count()) { await ab2.click(); await a.waitForTimeout(800); }
  ok(!(await snap()).lv_position.some((p) => !p.geloescht && p.id !== lv.id && Number(p.werte.menge) > 0 && /T08|T09/.test(p.werte.langtext ?? '')), 'der Abgleich legt sie nicht wieder an'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
