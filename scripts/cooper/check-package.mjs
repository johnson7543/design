// Exercise the exact packaged archive outside the workspace, with an isolated React peer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build, preview } from 'vite';
import puppeteer from 'puppeteer-core';
import { checkRelease, repositoryRoot } from './check-release.mjs';
import { artifactDirectory, packCooper } from './pack.mjs';

const { values } = parseArgs({ options: {
  tarball: { type: 'string' }, 'react-version': { type: 'string' },
  online: { type: 'boolean', default: false }, offline: { type: 'boolean', default: false },
} });
assert.ok(!(values.online && values.offline), 'Choose either --online or --offline');
if (values['react-version']) assert.match(values['react-version'], /^19\.\d+\.\d+$/, 'Use an exact React 19 version');

const { manifest } = await checkRelease();
const defaultTarball = join(artifactDirectory, `johnson7543-cooper-${manifest.version}.tgz`);
let archive;
if (values.tarball) {
  archive = resolve(values.tarball);
} else {
  try {
    await access(defaultTarball);
    archive = defaultTarball;
  } catch {
    archive = await packCooper();
  }
}

const bytes = await readFile(archive);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const runAt = (cmd, args, cwd = repositoryRoot) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const archivedFiles = runAt('tar', ['-tzf', archive]).trim().split('\n');
assert.ok(archivedFiles.every(file => /^package\/(dist\/|README\.md$|LICENSE$|package\.json$)/.test(file)
  && !file.split('/').includes('..')), 'Tarball contains only distributable files');
const archivedManifest = JSON.parse(runAt('tar', ['-xOf', archive, 'package/package.json']));
assert.deepEqual(archivedManifest, manifest, 'The supplied archive must match the current release manifest');
for (const required of ['dist/index.d.ts', 'dist/cooper.js', 'dist/cooper.cjs', 'dist/cooper.css', 'dist/style.d.ts', 'README.md', 'LICENSE']) {
  assert.ok(archivedFiles.includes(`package/${required}`), `Missing ${required} from the archive`);
}

const fixture = await mkdtemp(join(tmpdir(), 'cooper-consumer-'));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: fixture, stdio: 'inherit' });
let browser, server;
try {
  await cp(join(repositoryRoot, 'examples/cooper-consumer'), fixture, {
    recursive: true, filter: path => !path.includes('node_modules') && !path.endsWith('/dist'),
  });
  const pkg = JSON.parse(await readFile(join(fixture, 'package.json'), 'utf8'));
  pkg.dependencies['@johnson7543/cooper'] = 'file:' + archive;
  for (const name of ['react', 'react-dom', '@types/react', '@types/react-dom']) {
    pkg.dependencies[name] = JSON.parse(await readFile(join(repositoryRoot, 'node_modules', name, 'package.json'), 'utf8')).version;
  }
  if (values['react-version']) pkg.dependencies.react = pkg.dependencies['react-dom'] = values['react-version'];
  await writeFile(join(fixture, 'package.json'), JSON.stringify(pkg));
  const cachePolicy = values.offline ? '--offline' : values.online ? '--prefer-online' : '--prefer-offline';
  run('npm', ['install', cachePolicy, '--ignore-scripts', '--no-audit', '--no-fund']);
  const folder = join(fixture, 'node_modules/@johnson7543/cooper');
  const readme = await readFile(join(folder, 'README.md'), 'utf8');
  const samples = [...readme.matchAll(/^`{3}tsx\s*\n([\s\S]*?)^`{3}/gm)];
  assert.ok(samples.length >= 4);
  for (const [i, sample] of samples.entries()) await writeFile(join(fixture, 'readme-' + i + '.tsx'), sample[1]);
  run(process.execPath, [resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import { createElement } from 'react';
    import { renderToString } from 'react-dom/server';
    import * as esm from '@johnson7543/cooper';
    const cjs = createRequire(import.meta.url)('@johnson7543/cooper');
    for (const api of [esm, cjs]) {
      assert.equal(Object.keys(api.actions).length,16);
      assert.deepEqual([api.minCursorSize, api.defaultCursorSize, api.maxCursorSize], [32, 144, 256]);
      for (const fn of [api.mountCooperAnimation, api.mountCooperWatcher, api.drawCooperStrip, api.useCooperReducedMotion]) {
        assert.equal(typeof fn, 'function');
      }
      assert.equal(typeof api.useCooper, 'function');
      const app = createElement('main', null, 'My app');
      assert.equal(renderToString(createElement(api.CooperProvider, null, app)), '<main>My app</main>');
      for (const component of [api.Cooper, api.CooperAnimation, api.CooperWatcher, api.CooperYarnBalls]) {
        assert.equal(typeof component,'function');
        assert.match(renderToString(createElement(component)), /<canvas/);
      }
    }
  `]);
  await build({ root: fixture, configFile: false, logLevel: 'warn' });
  server = await preview({ root: fixture, configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN ?? '/opt/google/chrome/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (['image', 'media'].includes(request.resourceType())) errors.push('Unexpected asset: ' + request.resourceType());
  });
  await page.setViewport({ width: 600, height: 700, deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
  const button = label => page.click('button::-p-aria(' + label + ')');
  const pet = '.cooper-pet';
  const image = selector => page.$eval(selector, node => node.toDataURL());
  await page.waitForSelector(pet + '[data-clip="idle"]');
  assert.ok(await page.$eval(pet, node => node.width === node.clientWidth * 2 && node.height === 720));
  const watcher = await image('.cooper-watcher');
  assert.equal(await page.$eval('.cooper-watcher', n => n.width), 240);
  const initial = await image(pet);
  const walk = await image('.cooper-animation');
  await button('Pause');
  await button('Meow');
  assert.equal(await image(pet), initial, 'Paused instance accepted a command');
  assert.equal(await page.$('input[type="color"], button::-p-aria(Switch coat)'), null);
  assert.equal(await image('.cooper-animation'), walk, 'Independent preview was changed');
  await button('Resume');
  await button('Meow');
  await page.waitForFunction(() => document.querySelector('output').textContent === 'meow');
  await button('Hide');
  assert.equal(await page.$(pet), null);
  await button('Show');
  await page.waitForSelector(pet + '[data-clip="idle"]');
  await page.focus(pet);
  await page.keyboard.press('Space');
  await page.waitForSelector(pet + '[data-clip="pawBoth"]');
  const cursor = 'canvas.cooper-cursor';
  const hidden = async () => {
    assert.equal(await page.$eval(cursor, node => node.hidden), true);
    assert.equal(await page.$('[data-cooper-cursor-active]'), null);
  };
  await page.hover('a');
  assert.ok(watcher === await image('.cooper-watcher'), 'System reduced motion moved the packaged watcher');
  await hidden();
  const nativeLinkCursor = await page.$eval('a', node => getComputedStyle(node).cursor);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.waitForFunction(snapshot => document.querySelector('.cooper-animation').toDataURL() !== snapshot, {}, walk);
  // The pointer still targets the original app. The overlay must never become a hit target.
  await page.hover('a');
  await page.waitForSelector(cursor + ':not([hidden])', { timeout: 3000 });
  assert.equal(await page.$$eval(cursor, nodes => nodes.length), 1);
  assert.ok(await page.$eval(cursor, node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const link = document.elementFromPoint(x + width / 2, y + height / 2);
    const style = getComputedStyle(node);
    return node.parentNode === document.body && width === 288 && node.width === width * 2 && node.height === height * 2 &&
      node.getAttribute('aria-hidden') === 'true' && style.pointerEvents === 'none' && style.position === 'fixed' &&
      link.tagName === 'A' && getComputedStyle(link).cursor === 'none';
  }));
  const overlay = await page.$(cursor);
  const centerAlpha = () => overlay.evaluate(node =>
    node.getContext('2d').getImageData(node.width / 2, node.height / 2, 1, 1).data[3]);
  assert.equal(await centerAlpha(), 255);
  await button('Cursor size 144');
  assert.ok(await overlay.evaluate(n => n.isConnected && n.clientWidth === 144 && n.width === 288),
    'Half size must update the original canvas at 2x pixel density');
  await button('Cursor size 72');
  assert.ok(await overlay.evaluate(n => n.isConnected && n.clientWidth === 288 && n.width === 576));
  assert.equal(await page.$eval('.cooper-watcher', n => n.width), 240);
  // Top Layer modal: cursor re-promotes automatically over native <dialog>.showModal().
  await page.evaluate(() => {
    const modal = document.createElement('dialog');
    modal.id = 'cooper-modal-check';
    modal.innerHTML = '<button type="button">Modal Action</button>';
    document.body.append(modal);
    modal.showModal();
  });
  await page.hover('#cooper-modal-check button');
  await page.waitForSelector(cursor + ':not([hidden])', { timeout: 2000 });
  assert.equal(await page.$eval(cursor, node =>
    typeof node.showPopover !== 'function' || node.matches(':popover-open')), true);
  await page.evaluate(() => {
    const modal = document.getElementById('cooper-modal-check');
    modal?.close();
    modal?.remove();
  });
  await button('Beside cursor');
  assert.equal(await page.$('[data-cooper-cursor-active]'), null);
  assert.equal(await centerAlpha(), 0, 'Beside mode kept a second click point');
  await page.hover('a');
  assert.equal(await page.$eval('a', node => getComputedStyle(node).cursor), nativeLinkCursor);
  assert.ok(await overlay.evaluate(node => node.isConnected && !node.hidden &&
    node.getContext('2d').getImageData(0, 0, node.width, node.height).data.some(value => value > 0)));
  await page.click('a');
  await page.waitForFunction(() => location.hash === '#animation');
  await button('Cursor meow');
  await page.waitForSelector(cursor + '[data-clip="meow"]', { timeout: 2000 });
  await button('Replace cursor');
  assert.equal(await centerAlpha(), 255);
  assert.equal(await page.$$eval(cursor, nodes => nodes.length), 1);
  await page.hover('a');
  assert.equal(await page.$eval('a', node => getComputedStyle(node).cursor), 'none');
  await page.click('input[aria-label="Try typing"]');
  await hidden();
  await page.keyboard.type('Hello, Cooper!');
  assert.equal(await page.$eval('input[aria-label="Try typing"]', node => node.value), 'Hello, Cooper!');
  const slider = await page.$('input[type=range]');
  const track = await slider.boundingBox();
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width - 8, track.y + track.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.ok(await slider.evaluate(node => node.valueAsNumber > 85));
  await hidden();
  await page.hover('[data-cooper-cursor="native"]');
  await hidden();
  await page.hover(pet);
  await hidden();
  await page.evaluate(() => { document.body.style.minHeight = '200vh'; });
  await page.mouse.move(380, 650);
  await page.mouse.wheel({ deltaY: 100 });
  await page.waitForFunction(() => scrollY > 0);
  await page.waitForSelector(cursor + '[data-clip="roll"]', { timeout: 2000 });
  await page.keyboard.press('Tab');
  await hidden();
  await page.evaluate(() => scrollTo(0, 0));
  await button('Disable cursor');
  assert.equal(await page.$(cursor), null);
  await page.hover('a');
  assert.notEqual(await page.$eval('a', node => getComputedStyle(node).cursor), 'none');
  assert.equal(await page.$('[data-cooper-cursor-active]'), null);
  await button('Enable cursor');
  await page.hover('a');
  await page.waitForSelector(cursor + ':not([hidden])');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForSelector(cursor + '[hidden]', { timeout: 2000 });
  await hidden();
  assert.deepEqual(errors, []);

  const tree = JSON.parse(runAt('npm', ['ls', 'react', '--json'], fixture));
  assert.equal(tree.dependencies.react.version, pkg.dependencies.react);
  assert.equal(createHash('sha256').update(await readFile(archive)).digest('hex'), sha256, 'The tested archive must remain unchanged');
  await writeFile(join(dirname(archive), `consumer-react-${pkg.dependencies.react}.json`), `${JSON.stringify({
    status: 'passed', filename: basename(archive), version: manifest.version, sha256,
    react: pkg.dependencies.react, readmeExamples: samples.length,
    checks: ['tarball-files', 'manifest-parity', 'types', 'readme', 'esm', 'commonjs', 'ssr', 'cursor', 'top-layer-modal', 'watcher', 'player'],
    completedAt: new Date().toISOString(),
  }, null, 2)}\n`);
  console.log(`Cooper archive passed (${basename(archive)}, ${(bytes.length / 1024).toFixed(1)} KiB; React ${pkg.dependencies.react}).`);
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
  await rm(fixture, { recursive: true, force: true });
}
