import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  build: { outDir: 'dist/ui', emptyOutDir: true, target: 'es2022', rollupOptions: { input: { main: 'index.html', partner: 'partner.html' } } },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
});
