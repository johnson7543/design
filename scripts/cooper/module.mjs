import { build } from 'vite';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../../packages/cooper/src/browser.ts', import.meta.url));

// Use the very same sources for the playground and the portable ESM download.
export async function buildModule() {
  const result = await build({
    configFile: false, publicDir: false, logLevel: 'silent',
    build: { write: false, lib: { entry, formats: ['es'] } },
  });
  const chunks = [result].flat().flatMap(bundle => bundle.output);
  if (chunks.length !== 1 || chunks[0].type !== 'chunk' || chunks[0].imports.length) {
    throw new Error('Cooper must build as one self-contained module.');
  }
  return chunks[0];
}

export function cooperModulePlugin(prebuilt) {
  const id = 'virtual:cooper-module';
  return {
    name: 'cooper-module',
    resolveId(name) { if (name === id) return '\0'+id; },
    async load(name) {
      if (name !== '\0'+id) return;
      const chunk = prebuilt ?? await buildModule();
      for (const file of chunk.moduleIds) this.addWatchFile(file.split('?')[0]);
      return 'export default ' + JSON.stringify(chunk.code);
    },
  };
}
