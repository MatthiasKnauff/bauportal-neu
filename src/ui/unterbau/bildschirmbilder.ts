// Bilder aus einem geteilten Bildschirm (gemeinsam für Live-Hilfe und Vorführen, 19.12.2026): ein JPEG nur, wenn sich etwas geändert hat
// (Vergleich über ein winziges Vorschaubild), spätestens alle 5 Sekunden – so bleibt die Leitung ruhig, solange das Bild steht.

/** Bilder eines Bildschirm-Stroms; bild() gibt eine data-URL (JPEG) oder '' (unverändert bzw. noch kein Bild). */
export function bildschirmBilder(strom: MediaStream, o: { breite?: number; qualitaet?: number } = {}): { bild: () => string; video: HTMLVideoElement } {
  const video = document.createElement('video'), gross = document.createElement('canvas'), klein = document.createElement('canvas');
  klein.width = 32; klein.height = 18;
  video.srcObject = strom; video.muted = true; void video.play().catch(() => undefined);
  let alt = '', zuletzt = 0;
  const bild = (): string => {
    if (!video.videoWidth) return '';
    klein.getContext('2d')!.drawImage(video, 0, 0, 32, 18);
    const fp = klein.toDataURL('image/jpeg', 0.5);
    if (fp === alt && Date.now() - zuletzt <= 5000) return '';
    const f = Math.min(1, (o.breite ?? 1440) / video.videoWidth); gross.width = Math.round(video.videoWidth * f); gross.height = Math.round(video.videoHeight * f);
    gross.getContext('2d')!.drawImage(video, 0, 0, gross.width, gross.height); alt = fp; zuletzt = Date.now();
    return gross.toDataURL('image/jpeg', o.qualitaet ?? 0.62);
  };
  return { bild, video };
}
