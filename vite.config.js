import { defineConfig } from 'vite';

// main.js usa `await` al nivel superior para esperar la foto; eso necesita un
// navegador moderno como destino.
export default defineConfig({
  build: { target: 'esnext' },
});
