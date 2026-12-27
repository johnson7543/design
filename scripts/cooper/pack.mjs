import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

// Give the local installer and the demo's download the same stable filename.
const dest = 'artifacts/cooper/dist';
const { name, version } = JSON.parse(await readFile('packages/cooper/package.json', 'utf8'));
await mkdir(dest, { recursive: true });
execFileSync('npm', [
  'pack', '--workspace', name, '--silent', '--cache', 'node_modules/.cache/cooper-pack', '--pack-destination', dest,
], { stdio: 'inherit' });
const filename = name.replace('@', '').replace('/', '-') + '-' + version + '.tgz';
await rename(join(dest, filename), join(dest, 'cooper.tgz'));
console.log(`Packed ${name}@${version} in ${dest}/cooper.tgz`);
