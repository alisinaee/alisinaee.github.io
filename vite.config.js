import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { resume } from './server/plugin.js';

export default defineConfig({
  plugins: [resume()],
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/data/**'] } },
  build: {
    target: ['chrome111', 'safari16.4', 'firefox114', 'edge111'],
    rollupOptions: { input: Object.fromEntries(['index', 'admin', 'simple', 'print'].map((name) => [name, resolve(import.meta.dirname, `${name}.html`)])) },
  },
});
