import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { buildModule, cooperModulePlugin } from './module.mjs';

const dest = 'artifacts/cooper/dist';
await mkdir(dest, { recursive: true });
const engine = await buildModule();
await writeFile(join(dest, 'cooper.js'), engine.code);

const result = await build({
  configFile: false,
  // The offline page only uses the Spring palette. Keep the 3D player out of its build.
  resolve: { alias: { designqr: resolve('packages/designqr/src/designs/tree/themes.ts') } },
  plugins: [react(), cooperModulePlugin(engine)],
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    lib: { entry: 'scripts/cooper/offline.tsx', name: 'Cooper', formats: ['iife'] },
    cssCodeSplit: false,
  },
});
const assets = [result].flat().flatMap(bundle => bundle.output);
const script = assets.find(file => file.type === 'chunk' && file.isEntry).code;
const styles = assets.find(file => file.fileName.endsWith('.css')).source;
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Cooper — Canvas playground</title>
<style>${styles}</style></head>
<body><div id="root"></div>
<script>${script.replaceAll('</script', '<\\/script')}</script></body></html>`;
await writeFile(join(dest, 'cooper.html'), html);
console.log(`Wrote cooper.js (${engine.code.length} bytes) and the standalone playground (${html.length} bytes) to ${dest}.`);
