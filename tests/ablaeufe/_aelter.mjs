// Helfer: der Browser verhält sich wie ein älterer (etwa Safari 17.4, iPhone oder iPad vom Frühjahr 2024) – was erst später dazukam, gibt es nicht.
// Damit fällt auf, wenn das Bauportal oder ein Baustein darin etwas verlangt, das nur die neuesten Browser kennen (29.12.2026).
const WEG = `(() => { const weg = (o, ...n) => { for (const x of n) if (o) delete o[x]; }, g = globalThis;
  weg(Promise, 'try'); weg(RegExp, 'escape'); weg(Error, 'isError'); weg(g.URL, 'parse');
  weg(Map.prototype, 'getOrInsert', 'getOrInsertComputed'); weg(WeakMap.prototype, 'getOrInsert', 'getOrInsertComputed');
  weg(Uint8Array, 'fromBase64', 'fromHex'); weg(Uint8Array.prototype, 'toBase64', 'toHex', 'setFromBase64', 'setFromHex');
  weg(g.Iterator?.prototype, 'map', 'filter', 'some', 'every', 'find', 'reduce', 'toArray', 'take', 'drop', 'flatMap', 'forEach'); weg(g, 'Iterator');
  weg(g, 'requestIdleCallback', 'cancelIdleCallback', 'scheduler', 'documentPictureInPicture'); })();\n`;
/** vor dem ersten Aufruf der Seite – gilt auch in den Arbeitern der PDF-Ansicht */
export async function aelter(ctx) {
  await ctx.addInitScript(WEG);
  await ctx.route(/worker[^/]*\.mjs/, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: WEG + await x.text() }); });
}
