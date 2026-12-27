import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), {
    name: 'cooper-css-types',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'style.d.ts', source: 'export {};\n' });
    },
  }],
  build: {
    lib: {
      entry: fileURLToPath(new URL('./src/library.ts', import.meta.url)),
      formats: ['es', 'cjs'],
      fileName: format => `cooper.${format === 'es' ? 'js' : 'cjs'}`,
      cssFileName: 'cooper',
    },
    rollupOptions: { external: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime'] },
  },
});
