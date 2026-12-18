import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';

// Was pdf.js zum Darstellen braucht, aber nicht mitbündelt (15.12.2026, Scans von Konica Minolta & Co. blieben leer): die Decoder für
// JBIG2/JPEG2000 (wasm), Farbprofile (iccs), Zeichentabellen (cmaps) und die Standardschriften – unter /pdfjs/ (baukasten/pdfansicht.tsx)
const PDFJS = ['wasm', 'iccs', 'cmaps', 'standard_fonts'];
const pdfjsDateien = (): Plugin => ({
  name: 'pdfjs-dateien',
  configureServer: (s) => { s.middlewares.use('/pdfjs', (req, res, weiter) => { void import('node:fs').then((fs) => {
    const p = resolve('node_modules/pdfjs-dist', `.${decodeURIComponent((req.url ?? '').split('?')[0]!)}`);
    if (!p.startsWith(resolve('node_modules/pdfjs-dist')) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return weiter();
    fs.createReadStream(p).pipe(res); }); }); },
  closeBundle: () => { for (const d of PDFJS) cpSync(resolve('node_modules/pdfjs-dist', d), resolve('dist/ui/pdfjs', d), { recursive: true }); },
});

export default defineConfig({
  plugins: [solid(), pdfjsDateien()],
  build: { outDir: 'dist/ui', emptyOutDir: true, target: 'es2022', rollupOptions: { input: { main: 'index.html', partner: 'partner.html' } } },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
});
