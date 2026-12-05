// Bürodateien in Verwaltung → Büro & Standort (ein Baustein für Logo und Briefbogen): zeigen, hochladen, austauschen, entfernen.
// Das Logo steht danach im Briefkopf jedes Ausdrucks (im Browser verkleinert, als PNG); aus dem Briefbogen (PDF) macht das
// Bauportal die Word-Vorlagen „Kopfbogen“ und „Geschäftsbrief“ für Office.
import { Show, createSignal, type JSX } from 'solid-js';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { sicht } from './unterbau/abgleich';
import { darf, ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

const RAND = { breite: 900, hoehe: 360 };   // größer braucht der Briefkopf nicht

/** Ein Bild im Browser verkleinern (als PNG) – rand: höchstens so groß (ab Werk für den Briefkopf). */
export async function verkleinern(datei: File, rand = RAND): Promise<Blob> {
  const bild = await createImageBitmap(datei);
  const f = Math.min(1, rand.breite / bild.width, rand.hoehe / bild.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bild.width * f)); c.height = Math.max(1, Math.round(bild.height * f));
  c.getContext('2d')!.drawImage(bild, 0, 0, c.width, c.height);
  return new Promise((ok, nein) => c.toBlob((b) => (b ? ok(b) : nein(new Error('Das Bild lässt sich nicht lesen'))), 'image/png'));
}

/** Adresse einer Bürodatei mit ihrem Stand (neu geladen, wenn sie sich ändert) – '' ohne Datei. stand: Feld am Büro. */
export const bueroDateiAdresse = (name: string, stand = name): string => { const v = String(sicht.buero?.[BUERO_ID]?.werte[stand] ?? ''); return v ? `/api/buero/datei/${name}?v=${encodeURIComponent(v)}` : ''; };

interface Art { titel: string; annehmen: string; typ: string; leer: string; fertig: string; vorbereiten?: (f: File) => Promise<Blob>; vorschau: string; zusatz?: () => JSX.Element }
const ARTEN: Record<'logo' | 'briefbogen', Art> = {
  logo: { titel: 'Logo', annehmen: 'image/png,image/jpeg,image/webp', typ: 'image/png', vorbereiten: (f) => verkleinern(f), vorschau: 'logo',
    leer: 'Noch kein Logo – es steht dann im Briefkopf jedes Ausdrucks.', fertig: 'Logo übernommen – es steht jetzt im Briefkopf der Ausdrucke.' },
  briefbogen: { titel: 'Briefbogen', annehmen: 'application/pdf,.pdf', typ: 'application/pdf', vorschau: 'briefbogen.png',
    leer: 'Noch kein Briefbogen – als PDF hinterlegt, werden daraus die Word-Vorlagen „Kopfbogen“ und „Geschäftsbrief“ (DIN 5008) für Office.',
    fertig: 'Briefbogen übernommen – in Office unter Neu ▸ aus Vorlage als „Kopfbogen“ und „Geschäftsbrief“.',
    zusatz: () => { const v = encodeURIComponent(String(sicht.buero?.[BUERO_ID]?.werte.briefbogen ?? ''));
      return <><a class="knopf" href={`/api/buero/datei/briefbogen.docx?v=${v}`} download="Kopfbogen.docx">Kopfbogen laden</a>
        <a class="knopf" href={`/api/buero/datei/geschaeftsbrief.docx?v=${v}`} download="Geschäftsbrief.docx">Geschäftsbrief laden</a></>; } },
};

export function BueroDatei(p: { name: 'logo' | 'briefbogen' }) {
  const a = ARTEN[p.name];
  const [laeuft, setLaeuft] = createSignal(false);
  let eingabe!: HTMLInputElement;
  const schreiben = () => darf('buero', 'schreiben');
  const da = () => bueroDateiAdresse(a.vorschau, p.name);
  const hoch = async (datei: File | undefined) => {
    if (!datei) return;
    setLaeuft(true);
    try {
      const inhalt = a.vorbereiten ? await a.vorbereiten(datei) : datei;
      const r = await fetch(`/api/buero/datei/${p.name}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': a.typ }, body: inhalt });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Fehler ${r.status}`);
      hinweis(a.fertig);
    } catch (e) { hinweis(`${a.titel} nicht übernommen: ${(e as Error).message}`, { art: 'fehler' }); }
    finally { setLaeuft(false); eingabe.value = ''; }
  };
  const weg = async () => { try { await ruf(`/api/buero/datei/${p.name}/weg`, {}); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); } };
  return (
    <fieldset class="buero-datei" classList={{ [`buero-${p.name}`]: true }}><legend>{a.titel}</legend>
      <div class="buero-datei-feld">
        <Show when={da()} fallback={<span class="still-text">{a.leer}</span>}>{(u) => <img src={u()} alt={`${a.titel} des Büros`} />}</Show>
      </div>
      <Show when={schreiben()}>
        <div class="reihe">
          <input ref={eingabe} type="file" accept={a.annehmen} hidden onChange={(e) => void hoch(e.currentTarget.files?.[0])} />
          <button type="button" class="knopf" disabled={laeuft()} onClick={() => eingabe.click()}>{laeuft() ? 'Wird übernommen …' : da() ? `Anderen ${a.titel} …`.replace('Anderen Logo', 'Anderes Logo') : `${a.titel} hochladen …`}</button>
          <Show when={da()}>{a.zusatz?.()}<button type="button" class="knopf gefahr" onClick={() => void weg()}>Entfernen</button></Show>
        </div>
      </Show>
    </fieldset>
  );
}
