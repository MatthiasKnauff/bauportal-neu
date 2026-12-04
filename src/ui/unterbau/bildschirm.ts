// Bildschirm einmal aufnehmen (gemeinsam für „Melden“ und Adressen „Vom Bildschirm …“): der Browser fragt, welches Fenster; genommen wird das
// erste wirklich gezeigte Bild des Stroms (requestVideoFrameCallback, sonst das erste geladene) – keine geratene Wartezeit.

/** Ein Bild des Bildschirms als Leinwand – null, wenn abgebrochen. eigenerTab: den eigenen Tab vorschlagen (Melden). */
export async function bildschirmAufnehmen(o: { eigenerTab?: boolean } = {}): Promise<HTMLCanvasElement | null> {
  const strom = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, ...(o.eigenerTab ? { preferCurrentTab: true } : {}) } as DisplayMediaStreamOptions).catch(() => null);
  if (!strom) return null;
  try {
    const v = document.createElement('video'); v.muted = true; v.srcObject = strom;
    const bild = new Promise<void>((r) => { if (typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback(() => r()); else (v as HTMLVideoElement).addEventListener('loadeddata', () => r(), { once: true }); });
    await v.play(); await bild;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    return c;
  } finally { for (const t of strom.getTracks()) t.stop(); }
}
