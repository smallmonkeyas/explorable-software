import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8765'
    }
  },
  build: {
    rollupOptions: {
      input: {
        world: `${root}index.html`,
        three: `${root}spikes/three.html`,
        babylon: `${root}spikes/babylon.html`
      }
    }
  }
});
