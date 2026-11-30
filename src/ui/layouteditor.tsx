// Layouteditor (entschieden 29.11.2026, L1: in der Druckvorschau als vierte Art „Layout“ und aus Verwaltung → Vorlagen):
// Ein Layout des Büros liegt auf einer Vorlage des Ausdrucks. Seine Felder (Text mit Platzhaltern, Logo, Linie) stehen frei auf
// einem mm-Raster – im Blatt ziehen und an der Ecke rechts unten größer/kleiner ziehen (Raster 1 mm, mit Umschalt frei).
// Darunter fließt der Inhalt ab „Inhalt beginnt bei“, seine Blöcke in eigener Reihenfolge. Jede Änderung ist ein Befehl mit Rückgängig.
import { For, Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { LAYOUT, layoutAbWerk, layoutAus, papier, platzhalter, vorlageVon, type Ausdruck, type Einstellungen, type Layout, type Layoutfeld } from '../kern/druck';
import type { Feld, ObjektModell, Wert } from '../kern/modell';
import { ausfuehren, lebende, rueckgaengig, sicht } from './unterbau/abgleich';
import { modell, neueKennung } from './unterbau/api';
import { FeldEingabe } from './baukasten/feld';

/** Das gewählte Feld des Layouts – das Druckfenster hebt es im Blatt hervor. */
export const [layoutWahl, setLayoutWahl] = createSignal<string | null>(null);

/** Darstellung im Blatt, solange die Art „Layout“ an ist: Felder umrandet, das gewählte mit Griff zum Ziehen der Größe. */
export const LAYOUT_CSS = '.lf { outline: 1px dashed #8aa4d6; cursor: move; min-height: 3mm; z-index: 2; } .lf:hover { background: rgba(42, 91, 215, .05); }'
  + ' .lf.gewaehlt { outline: 2px solid #2a5bd7; overflow: visible; } .lf.gewaehlt::after { content: ""; position: absolute; right: -4px; bottom: -4px; width: 8px; height: 8px; background: #2a5bd7; cursor: nwse-resize; }'
  + ' .lf-linie { min-height: 0; padding-bottom: 2mm; }'
  // Inhaltsbereich (grün): hier fließt der Inhalt, auf Folgeseiten bis oben; seine Teile am ⠿ ziehen ändert die Reihenfolge
  + ' .folgeseiten > tbody > tr > td { outline: 1.5px solid #7aa36d; outline-offset: 1mm; background: rgba(122, 163, 109, .06); }'
  + ' .folgeseiten > tbody > tr > td > [data-stelle] { position: relative; outline: 1px dashed #9cc590; outline-offset: .5mm; margin-left: 5mm !important; cursor: grab; }'
  + ' .folgeseiten > tbody > tr > td > [data-stelle]::before { content: "⠿"; position: absolute; left: -5mm; top: 0; width: 4mm; color: #7aa36d; font-size: 11pt; line-height: 1; }'
  + ' .folgeseiten > tbody > tr > td > [data-stelle].zieht { opacity: .45; }'
  + ' .layout-einfuegen { height: 0; border-top: 2px solid #2a5bd7; margin: 0 0 0 5mm; }';

const runden = (n: number, frei: boolean) => (frei ? Math.round(n * 10) / 10 : Math.round(n));

export function Layouteditor(p: { a: Ausdruck; m: ObjektModell; e: () => Einstellungen; gilt: string; setzen: (stelle: string, wert: string) => void; blatt: HTMLElement; jePx: () => number; blockTitel: (id: string) => string;
  zeigen: (layout: string | null) => void; onFertig: () => void }) {
  const gewaehlt = () => p.e()['seite.vorlage'] ?? '';
  const eintrag = () => (gewaehlt().startsWith(LAYOUT) ? sicht.drucklayout?.[gewaehlt().slice(LAYOUT.length)] : undefined);
  const layout = createMemo((): Layout | undefined => { const z = eintrag(); return z && !z.geloescht ? layoutAus(z.id, z.werte) : undefined; });
  const feld = () => layout()?.felder.find((f) => f.id === layoutWahl());
  const aendern = (werte: Record<string, Wert>, titel: string) => { const z = eintrag(); if (z) ausfuehren({ objekt: 'drucklayout', art: 'aendern', objektId: z.id, werte }, titel); };
  const felderSetzen = (felder: Layoutfeld[], titel = 'Layout ändern') => aendern({ felder: JSON.stringify(felder) }, titel);
  const feldAendern = (id: string, teil: Partial<Layoutfeld>) => { const l = layout(); if (l) felderSetzen(l.felder.map((f) => (f.id === id ? { ...f, ...teil } : f))); };

  // Neues Layout: auf der Vorlage, die gerade gilt – und gleich gewählt
  const anlegen = () => {
    // ab Werk: jede Angabe des Kopfs ein eigenes Feld (Logo, Büro, Absender, Empfänger, Datum, Betreff) – der Inhalt darunter (L2)
    const id = neueKennung(), anzahl = lebende('drucklayout').filter((l) => l.werte.ausdruck === p.a.id).length;
    const ab = layoutAbWerk(p.a, p.m, p.e(), papier(p.a, p.e()).breite, neueKennung);
    ausfuehren({ objekt: 'drucklayout', art: 'anlegen', objektId: id, werte: { name: `Eigenes Layout${anzahl ? ` ${anzahl + 1}` : ''}`, ausdruck: p.a.id, grundlage: gewaehlt(),
      felder: JSON.stringify(ab.felder), inhalt_oben: ab.inhaltOben, folge_oben: null, reihenfolge: '', ohne: ab.ohne.join(',') } }, 'Layout anlegen');
    p.zeigen(id);   // gezeigt und bearbeitet – gedruckt wird es erst, wenn es gewählt ist
  };
  const loeschen = () => { const z = eintrag(); if (!z) return; if (p.gilt === LAYOUT + z.id) p.setzen('seite.vorlage', layout()?.grundlage ?? ''); ausfuehren({ objekt: 'drucklayout', art: 'loeschen', objektId: z.id }, 'Layout löschen'); setLayoutWahl(null); p.zeigen(null); };
  // Leiste oben (Entwurf): Layout ▾ · Neu · Rückgängig · Fertig
  const layouts = () => lebende('drucklayout').filter((l) => l.werte.ausdruck === p.a.id).sort((x, y) => String(x.werte.name).localeCompare(String(y.werte.name), 'de'));
  const neuesFeld = (art: Layoutfeld['art']) => {
    const l = layout(); if (!l) return;
    // ein neues Feld kommt unter die vorhandenen (nicht auf sie drauf)
    const v = vorlageVon(p.a, p.e(), l), r = v.satzspiegel ?? v.rand, id = neueKennung();
    const y = l.felder.reduce((n, f) => Math.max(n, f.y + f.h + 2), r.oben);
    const f: Layoutfeld = art === 'logo' ? { id, art, x: r.links, y, w: 40, h: 15 } : art === 'linie' ? { id, art, x: r.links, y, w: 100, h: 0 }
      : { id, art, inhalt: 'Text', x: r.links, y, w: 80, h: 8, groesse: 10 };
    felderSetzen([...l.felder, f], 'Feld im Layout anlegen');
    setLayoutWahl(id);
  };

  // Inhaltsbereich: einen Teil am ⠿ (oder irgendwo auf ihm) ziehen – die blaue Linie zeigt, wohin er kommt; beim Loslassen ein Befehl
  const blockZiehen = (ev: PointerEvent, ziel: Element | undefined) => {
    const fluss = ziel?.closest?.('.folgeseiten > tbody > tr > td');
    const teil = fluss && ([...fluss.children] as HTMLElement[]).find((c) => c.contains(ziel!) && c.hasAttribute('data-stelle'));
    if (!fluss || !teil) return;
    ev.preventDefault(); ev.stopPropagation();
    const teile = () => ([...fluss.children] as HTMLElement[]).filter((c) => c.hasAttribute('data-stelle'));
    const linie = document.createElement('div'); linie.className = 'layout-einfuegen';
    let platz = -1;
    teil.classList.add('zieht');
    const bewegen = (b: PointerEvent) => {
      const liste = teile(); platz = liste.findIndex((c) => b.clientY < c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2);
      if (platz < 0) platz = liste.length;
      if (platz < liste.length) fluss.insertBefore(linie, liste[platz]!); else fluss.appendChild(linie);
    };
    const los = () => {
      removeEventListener('pointermove', bewegen); removeEventListener('pointerup', los); linie.remove(); teil.classList.remove('zieht');
      if (platz < 0) return;
      const reihe = teile().map((c) => c.getAttribute('data-stelle')!), alt = reihe.indexOf(teil.getAttribute('data-stelle')!);
      const neu = [...reihe]; neu.splice(alt, 1); neu.splice(platz > alt ? platz - 1 : platz, 0, reihe[alt]!);
      if (neu.join(',') !== reihe.join(',')) {
        // alle Teile der Grundlage in dieser Reihenfolge (auch ausgeschaltete stehen im Blatt) – was das Layout als Feld zeigt, bleibt draußen
        const rest = bloecke().map((b) => b.id).filter((id) => !neu.includes(id));
        aendern({ reihenfolge: [...neu, ...rest].join(',') }, 'Reihenfolge im Layout ändern');
      }
    };
    addEventListener('pointermove', bewegen); addEventListener('pointerup', los);
  };

  // Im Blatt: anklicken wählt, ziehen verschiebt, an der Ecke ziehen ändert die Größe – erst beim Loslassen ein Befehl
  onMount(() => {
    const unten = (ev: PointerEvent) => {
      const ziel = ev.composedPath()[0] as Element | undefined;
      const el = ziel?.closest?.('[data-layoutfeld]') as HTMLElement | null | undefined;
      const l = layout();
      if (!l) return;
      if (!el) { blockZiehen(ev, ziel); return; }
      const id = el.getAttribute('data-layoutfeld')!, f = l.felder.find((x) => x.id === id);
      if (!f) return;
      ev.preventDefault(); ev.stopPropagation();
      setLayoutWahl(id);
      const kasten = el.getBoundingClientRect(), groesse = layoutWahl() === id && ev.clientX > kasten.right - 10 && ev.clientY > kasten.bottom - 10;
      const x0 = ev.clientX, y0 = ev.clientY, mm = p.jePx();
      const links0 = parseFloat(el.style.left), oben0 = parseFloat(el.style.top);
      let neu: Partial<Layoutfeld> = {};
      const bewegen = (b: PointerEvent) => {
        const dx = (b.clientX - x0) * mm, dy = (b.clientY - y0) * mm, frei = b.shiftKey;
        neu = groesse ? { w: Math.max(2, runden(f.w + dx, frei)), h: f.art === 'linie' ? 0 : Math.max(2, runden(f.h + dy, frei)) } : { x: runden(f.x + dx, frei), y: runden(f.y + dy, frei) };
        // nur dieses Feld im Blatt nachführen – das ganze Blatt neu zu zeichnen wäre zu träge
        if (neu.x !== undefined) el.style.left = `${links0 + neu.x - f.x}mm`;
        if (neu.y !== undefined) el.style.top = `${oben0 + neu.y! - f.y}mm`;
        if (neu.w !== undefined) el.style.width = `${neu.w}mm`;
        if (neu.h !== undefined && f.art !== 'linie') el.style.height = `${neu.h}mm`;
      };
      const los = () => {
        removeEventListener('pointermove', bewegen); removeEventListener('pointerup', los);
        if (Object.entries(neu).some(([k, w]) => f[k as keyof Layoutfeld] !== w)) feldAendern(id, neu);
      };
      addEventListener('pointermove', bewegen); addEventListener('pointerup', los);
    };
    p.blatt.addEventListener('pointerdown', unten);
    onCleanup(() => p.blatt.removeEventListener('pointerdown', unten));
  });
  onCleanup(() => setLayoutWahl(null));

  // Blöcke des Inhalts in der Reihenfolge des Layouts
  const bloecke = () => { const l = layout(); return l ? vorlageVon(p.a, p.e(), l).bloecke : []; };
  const variablen = () => lebende('druckvariable').map((v) => String(v.werte.name ?? '').trim()).filter(Boolean);
  // Platzhalter: Felder des Ausdrucks, dazu die Angaben verwiesener Adressen (z. B. {firma.strasse}) und des Büros
  const alleHalter = () => [...platzhalter(p.m), 'heute', 'buero.strasse', 'buero.plz', 'buero.ort', 'buero.telefon', 'buero.email',
    ...p.m.felder.filter((f) => f.art === 'verweis' && f.ziel === 'kontakt' && !f.verborgen).flatMap((f) => ['strasse', 'plz', 'ort', 'ansprechpartner', 'telefon', 'email']
      .filter((n) => modell('kontakt').felder.some((x) => x.name === n)).map((n) => `${f.name}.${n}`)),
    ...variablen().map((v) => `eigen.${v}`)];
  const einfuegen = (k: string) => { const f = feld(); if (f && f.art === 'text') feldAendern(f.id, { inhalt: `${f.inhalt ?? ''}{${k}}` }); };
  const zahl = (name: string, titel: string): Feld => ({ name, titel, art: 'zahl' });

  return (
    <div class="layouteditor">
      <div class="layout-leiste">
        <FeldEingabe feld={{ name: 'layout', titel: 'Layout', art: 'auswahl', optionen: [{ wert: '', titel: 'ab Werk (kein eigenes)' }, ...layouts().map((l) => ({ wert: l.id, titel: `${String(l.werte.name ?? '')}${p.gilt === LAYOUT + l.id ? ' ★' : ''}` }))] }}
          wert={layout()?.id ?? ''} onWert={(w) => { setLayoutWahl(null); p.zeigen(w ? String(w) : null); }} />
        <div class="reihe">
          <button class="knopf" onClick={anlegen}>Neu</button>
          <button class="knopf" onClick={() => rueckgaengig()}>Rückgängig</button>
          <button class="knopf haupt" onClick={() => p.onFertig()}>Fertig</button>
        </div>
      </div>
      <Show when={layout()} fallback={<>
        <p class="still-text klein-text">„Neu“ legt ein eigenes Layout an: Logo, Büro, Absender, Empfänger, Datum und Betreff stehen dann als eigene Felder frei auf dem Blatt, darunter fließt der Inhalt (grün). Es baut auf der Vorlage auf, die gerade gilt.</p>
      </>}>{(l) => <>
        <Show when={p.gilt !== LAYOUT + l().id}>
          <p class="still-text klein-text">Die Vorschau zeigt dieses Layout; gedruckt wird bisher „{p.gilt.startsWith(LAYOUT) ? String(sicht.drucklayout?.[p.gilt.slice(LAYOUT.length)]?.werte.name ?? '') : 'ab Werk'}“.</p>
          <button class="knopf" onClick={() => p.setzen('seite.vorlage', LAYOUT + l().id)}>Als Standard für „{p.a.titel}“ wählen</button>
        </Show>
        <FeldEingabe feld={{ name: 'name', titel: 'Name des Layouts', art: 'text' }} wert={l().name} onWert={(w) => aendern({ name: String(w ?? '').trim() || l().name }, 'Layout umbenennen')} />
        <div class="layout-neu">
          <button class="knopf" onClick={() => neuesFeld('text')}>+ Text</button>
          <button class="knopf" onClick={() => neuesFeld('logo')}>+ Logo</button>
          <button class="knopf" onClick={() => neuesFeld('linie')}>+ Linie</button>
        </div>
        <Show when={feld()} keyed fallback={<p class="still-text klein-text">Ein Feld im Blatt anklicken, um es zu bearbeiten; ziehen verschiebt es, die Ecke rechts unten ändert die Größe (Raster 1 mm, mit Umschalt frei).</p>}>{(f) => <div class="layout-feld">
          <h3>{f.art === 'logo' ? 'Logo' : f.art === 'linie' ? 'Linie' : 'Text'}</h3>
          <Show when={f.art === 'text'}>
            <FeldEingabe feld={{ name: 'inhalt', titel: 'Inhalt', art: 'langtext' }} wert={f.inhalt ?? ''} onWert={(w) => feldAendern(f.id, { inhalt: String(w ?? '') })} />
            <div class="layout-chips" aria-label="Platzhalter einfügen">
              <For each={alleHalter()}>{(k) => <button type="button" class="chip" onClick={() => einfuegen(k)}>{`{${k}}`}</button>}</For>
            </div>
          </Show>
          <div class="layout-masse">
            <FeldEingabe feld={zahl('x', 'Links (mm)')} wert={f.x} onWert={(w) => feldAendern(f.id, { x: Number(w) || 0 })} />
            <FeldEingabe feld={zahl('y', 'Oben (mm)')} wert={f.y} onWert={(w) => feldAendern(f.id, { y: Number(w) || 0 })} />
            <FeldEingabe feld={zahl('w', 'Breite (mm)')} wert={f.w} onWert={(w) => feldAendern(f.id, { w: Math.max(2, Number(w) || 0) })} />
            <Show when={f.art !== 'linie'}><FeldEingabe feld={zahl('h', 'Höhe (mm)')} wert={f.h} onWert={(w) => feldAendern(f.id, { h: Math.max(2, Number(w) || 0) })} /></Show>
          </div>
          <Show when={f.art === 'text'}>
            <FeldEingabe feld={zahl('groesse', 'Schriftgröße (pt)')} wert={f.groesse ?? 10} onWert={(w) => feldAendern(f.id, { groesse: Math.min(40, Math.max(5, Number(w) || 10)) })} />
            <FeldEingabe feld={{ name: 'fett', titel: 'fett', art: 'ja_nein' }} wert={!!f.fett} onWert={(w) => feldAendern(f.id, { fett: !!w })} />
            <FeldEingabe feld={{ name: 'ausrichtung', titel: 'Ausrichtung', art: 'auswahl', optionen: [{ wert: 'links', titel: 'links' }, { wert: 'mitte', titel: 'mittig' }, { wert: 'rechts', titel: 'rechts' }] }}
              wert={f.ausrichtung ?? 'links'} onWert={(w) => feldAendern(f.id, { ausrichtung: (w as Layoutfeld['ausrichtung']) || 'links' })} />
          </Show>
          <FeldEingabe feld={{ name: 'seiten', titel: 'Auf welchen Seiten', art: 'auswahl', optionen: [{ wert: 'erste', titel: 'nur auf der ersten' }, { wert: 'alle', titel: 'auf allen' }] }}
            wert={f.seiten ?? 'erste'} onWert={(w) => feldAendern(f.id, { seiten: w === 'alle' ? 'alle' : 'erste' })} />
          <button class="knopf rot" onClick={() => { const rest = l().felder.filter((x) => x.id !== f.id); setLayoutWahl(null); felderSetzen(rest, 'Feld im Layout löschen'); }}>Feld löschen</button>
        </div>}</Show>
        <h3>Inhalt</h3>
        <FeldEingabe feld={zahl('inhalt_oben', 'Inhalt beginnt bei (mm ab oben)')} wert={vorlageVon(p.a, p.e(), l()).layout?.inhaltOben ?? l().inhaltOben ?? null}
          onWert={(w) => aendern({ inhalt_oben: Number(w) > 0 ? Number(w) : null }, 'Layout ändern')} />
        {/* Stufe B: Übertrag auf Folgeseiten – ab Werk unter den Feldern „auf allen Seiten“ */}
        <FeldEingabe feld={zahl('folge_oben', 'Auf den Folgeseiten beginnt er bei (mm ab oben)')} wert={vorlageVon(p.a, p.e(), l()).layout?.folgeOben ?? null}
          onWert={(w) => aendern({ folge_oben: Number(w) > 0 ? Number(w) : null }, 'Layout ändern')} />
        <p class="still-text klein-text">Felder „auf allen Seiten“ stehen auf jeder Seite an derselben Stelle; der Inhalt der Folgeseiten beginnt darunter – ab Werk 3 mm unter dem tiefsten von ihnen, höchstens so tief wie auf der ersten Seite.</p>
        <p class="still-text klein-text">Der grüne Bereich im Blatt ist der Inhalt: Er fließt dort und auf den Folgeseiten weiter. Seine Teile ({bloecke().length}) am ⠿ ziehen ändert die Reihenfolge.</p>
        <button class="knopf still rot" onClick={loeschen}>Layout löschen</button>
      </>}</Show>
    </div>
  );
}

/** An der Karte eines Layouts (Verwaltung → Vorlagen): „Layout bearbeiten“ öffnet die Druckvorschau des jüngsten Eintrags, den der Ausdruck druckt. */
export function LayoutBearbeiten(p: { layout: { id: string; werte: Record<string, Wert> }; oeffnen: (ausdruck: string, objekt: string, layout: string) => void; objektVon: (ausdruck: string) => string | undefined }) {
  const ausdruck = () => String(p.layout.werte.ausdruck ?? '');
  const eintrag = () => { const o = p.objektVon(ausdruck()); return o ? lebende(o).sort((x, y) => y.id.localeCompare(x.id))[0] : undefined; };
  return (
    <Show when={eintrag()} fallback={<p class="still-text klein-text">Zum Bearbeiten braucht es mindestens einen Eintrag, der so gedruckt wird.</p>}>{(z) => (
      <button class="knopf" onClick={() => p.oeffnen(ausdruck(), z().id, p.layout.id)}>Layout bearbeiten …</button>)}
    </Show>
  );
}
