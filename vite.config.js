// Vite : racine = ce dossier, assets statiques dans public/ (copiés tels quels), build relatif pour le lanceur local.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: racine,
  base: './',
  publicDir: 'public',
  server: { port: 8772, strictPort: true, host: '127.0.0.1' },
  preview: { port: 8772, strictPort: true, host: '127.0.0.1' },
  build: {
    outDir: 'dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4000,
    rollupOptions: { input: { index: racine + 'index.html' } },
  },
  // un seul three : le build WebGPU (les addons importent 'three')
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
});
