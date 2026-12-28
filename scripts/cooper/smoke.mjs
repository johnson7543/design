import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const path = 'artifacts/cooper/dist/';
const local = pathToFileURL(path + 'cooper.html').href;
const source = await readFile(path + 'cooper.js','utf8');
const tarball = await readFile(path + 'cooper.tgz');
const html = await readFile(path + 'cooper.html','utf8');
assert.doesNotMatch(html, /data:image\/(png|webp)|cooper-data|cooper\/(manifest|rig)\.json/i);
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN ?? '/opt/google/chrome/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'], headless: true });
  const page = await browser.newPage();
  const errors = [];
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = new URL(req.url());
    if (/\/cooper\/.+\.(png|json|webp|blend)$/.test(url.pathname)) errors.push('Requested old artwork ' + url.pathname);
    if (['data:', 'blob:', 'file:'].includes(url.protocol) || url.origin === origin) return void req.continue();
    if (page.url() === local) errors.push('External request from offline demo ' + url.hostname);
    if (url.hostname === 'api.github.com') {
      return void req.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    }
    void req.abort();
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.evaluateOnNewDocument(() => {
    window.sounds = [];
    window.contextMenus = [];
    window.addEventListener('contextmenu', event => window.contextMenus.push(event.defaultPrevented));
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.closest('.cooper')) throw new Error('Cooper cannot use bitmap playback');
      return original.apply(this, args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.sounds.push(args[1]);
      return start.apply(this, args);
    };
    // Capture downloads while their URLs are valid. No filesystem permissions needed.
    const create = URL.createObjectURL.bind(URL);
    const blobs = new Map();
    URL.createObjectURL = blob => {
      const url = create(blob);
      blobs.set(url, blob);
      return url;
    };
    HTMLAnchorElement.prototype.click = function () { window.download = blobs.get(this.href); };
  });
  const click = label => page.click(`button[aria-label="${label}"]`);
  const menuResults = () => page.evaluate(() => window.contextMenus.splice(0));
  const image = selector => page.$eval(selector, node => node.toDataURL());
  const frame = () => page.$eval('.cooper-preview', node => +node.dataset.frame);
  const waitForClip = name => page.waitForSelector(`canvas.cooper-play[data-clip="${name}"]`, { timeout: 4000 });
  const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
  const runAction = async (action, clip = action) => {
    await page.click(`[data-action="${action}"]`);
    await waitForClip(clip);
  };
  async function shake(width, duration, count, cursor = false) {
    // Supply the same timed mouse trace irrespective of how fast CI paints.
    await page.evaluate(({ width, duration, count, cursor }) => {
      const stage = document.querySelector(cursor ? '.cooper-cursor-stage' : '.cooper-play');
      stage.dispatchEvent(new PointerEvent(cursor ? 'pointerout' : 'pointerleave'));
      for (let i = 0; i <= count; i++) {
        const event = new PointerEvent('pointermove', {
          clientX: 420 + (i%2)*width, clientY: 250, pointerType: 'mouse', pointerId: 1,
        });
        Object.defineProperty(event, 'timeStamp', { value: performance.now() + i*duration });
        stage.dispatchEvent(event);
      }
    }, { width, duration, count, cursor });
  }
  async function load(url, width, height) {
    await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: width <= 390 });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForClip('idle');
    await page.waitForFunction(() => {
      const stage = document.querySelector('.cooper-play');
      return stage.width === stage.clientWidth * devicePixelRatio;
    });
    assert.equal(await page.$$eval('.cooper img', nodes => nodes.length),0);
    assert.equal(await page.title(), url === local ? 'Cooper — Canvas playground' : 'Cooper — Design');
  }
  async function fit() {
    const faults = await page.evaluate(() => {
      const root = document.querySelector('.cooper');
      const list = [...root.querySelectorAll('.customizer-card button, select, input[type=range], .cooper-preview, .cooper-play, .cooper-watcher, .cooper-cursor-preview')];
      const failures = list.filter(element => {
        const b = element.getBoundingClientRect();
        return b.left < -1 || b.right > innerWidth + 1 || b.top < 0 || b.bottom > innerHeight;
      }).map(element => element.outerHTML.slice(0, 120));
      if (root.scrollWidth > root.clientWidth) failures.push('Page overflow');
      return failures;
    });
    assert.deepEqual(faults, []);
  }

  await load(origin + '/cooper', 1440, 900);
  await fit();
  const background = () => page.$eval('.cooper', node => getComputedStyle(node).backgroundImage);
  const spring = await background();
  assert.match(spring, /radial-gradient\(circle at 50% 30%/);
  await page.mouse.move(1330, 505);
  await waitForClip('run');
  await waitForClip('walk');
  await waitForClip('idle');
  await click('Show bones');
  await page.waitForSelector('.cooper-play[data-bones=true]');
  await page.keyboard.press('b');
  await page.waitForSelector('.cooper-play[data-bones=false]');
  for (const [button, clip] of [['left', 'pawLeft'], ['right', 'pawRight'], ['middle', 'pawBoth']]) {
    await page.mouse.click(1230, 510, { button });
    await waitForClip(clip);
  }
  assert.deepEqual(await menuResults(), [true], 'Right-click opened the menu in Playground');
  await page.keyboard.down('Control');
  await page.mouse.click(1140, 480);
  await page.keyboard.up('Control');
  await waitForClip('pawRight');
  await page.focus('.cooper-play');
  await page.keyboard.press('Space');
  await waitForClip('pawBoth');
  await page.keyboard.press('l');
  await waitForClip('loading');
  await page.keyboard.press('l');
  await waitForClip('idle');
  await runAction('loading');
  await page.waitForSelector('canvas.cooper-play[data-clip="idle"]', { timeout: 8000 });
  await page.mouse.move(1150, 480);
  await page.mouse.wheel({ deltaY: 120 });
  await waitForClip('roll');
  await page.keyboard.press('=');
  await waitForClip('meow');
  await page.waitForFunction(() => window.sounds.includes(0));
  const level = () => page.$eval('[aria-label="Volume"]', slider => +slider.value);
  const initial = await level();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', code: 'AudioVolumeDown' })));
  assert.equal(await level(), initial-5);
  await page.keyboard.press('m');
  await page.waitForSelector('[aria-label="Sound"][aria-pressed="false"]');
  await page.keyboard.press('m');
  await page.waitForSelector('[aria-label="Sound"][aria-pressed="true"]');
  await shake(60, 200, 3);
  await waitForClip('purr360');
  await page.waitForFunction(() => window.sounds.includes(1));
  await settle(2100);
  await shake(158, 65, 4);
  await waitForClip('spinFall');
  // Locate the ball by its red fill in the live Canvas, including its original stroke.
  const ball = () => page.$eval('.cooper-play', node => {
    const b = node.getBoundingClientRect();
    const {width,height} = node;
    const pixels = node.getContext('2d').getImageData(0,0,width,height).data;
    let left=width, top=height, bottom=0;
    for(let i=0; i<pixels.length; i+=4) {
      if (pixels[i+3] > 200 && pixels[i] > 150 && pixels[i] > pixels[i+1]*1.6) {
        left = Math.min(left, i/4%width);
        top = Math.min(top, Math.floor(i/4/width));
        bottom = Math.max(bottom, Math.floor(i/4/width));
      }
    }
    return [b.x+left+(bottom-top)/2, b.y+(top+bottom)/2];
  });
  const toy = await ball();
  await page.mouse.move(...toy);
  await page.mouse.down();
  await page.mouse.move(toy[0]-200, toy[1]-95, { steps: 5 });
  await waitForClip('stretch');
  await page.waitForSelector('.cooper-play[data-holding]');
  await page.mouse.up();
  await page.waitForSelector('.cooper-play[data-holding]', { hidden: true });
  assert.ok((await ball())[0] < toy[0]-140);
  await runAction('walk');
  await runAction('yarn', 'stretch');
  for (const clip of ['meow', 'stretch', 'roll', 'loading', 'purr360', 'spinFall', 'lieDown']) await runAction(clip);
  await waitForClip('sleep');
  await runAction('wake');
  await page.keyboard.press('Escape');
  await waitForClip('sit');
  await waitForClip('lieDown');
  await waitForClip('sleep');
  await page.mouse.move(330, 425);
  await waitForClip('wake');
  await runAction('loading');
  await click('Export Cooper');
  await page.waitForSelector('.demo-dialog-backdrop[open]');
  await settle(100);
  const paused = await image('.cooper-play');
  await settle(250);
  assert.ok(paused === await image('.cooper-play'), 'The stage kept animating under the dialog');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await settle(250);
  assert.ok(paused !== await image('.cooper-play'), 'The stage stayed paused after export');

  const cursorTab = '.design-type-tabs button:nth-child(2)';
  await page.click(cursorTab);
  await page.mouse.move(620, 340);
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  await fit();
  assert.equal(await background(), spring);
  assert.equal(await page.$('.cooper-play'), null);
  const modes = '[aria-label="Cursor mode"]';
  const cursorClip = clip => page.waitForSelector('.cooper-cursor:not([hidden])[data-clip="' + clip + '"]', { timeout: 5000 });
  assert.deepEqual(await page.$eval('[aria-label="Cursor size"]', input => [input.valueAsNumber, +input.max]), [144, 256]);
  // Check the rendered eyes. Movement direction alone would turn the head the wrong way on the return stroke.
  for (const [x, side] of [[1200, 1], [120, -1], [360, -1]]) {
    await page.mouse.move(x, 370);
    await page.waitForFunction(side => {
      const canvas = document.querySelector('.cooper-watcher');
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      let count = 0, sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 180 && pixels[i+1] > 110 && pixels[i+2] < 90 && pixels[i+3] > 160) {
          sum += (i/4 % width) - width/2;
          count++;
        }
      }
      return count > 10 && side*sum/count > width*.055;
    }, { timeout: 3500 }, side);
  }
  async function cursorGestures() {
    await page.mouse.click(495, 312, { button: 'right' });
    await cursorClip('pawRight');
    assert.deepEqual(await menuResults(), [true], 'Right-click opened the menu in Cursor');
    await page.mouse.down();
    await cursorClip('pawLeft');
    await page.mouse.move(575, 365, { steps: 5 });
    await cursorClip('stretch');
    await page.waitForSelector('.cooper-cursor[data-holding]');
    await page.waitForSelector('.cooper-watcher[data-clip="sit"]', { visible: true });
    await page.mouse.up();
    await cursorClip('idle');
    assert.equal(await page.$('.cooper-cursor[data-holding]'), null);
    await page.mouse.wheel({ deltaX: -110 });
    await cursorClip('roll');
    assert.equal(await page.$eval('.cooper-watcher', node => node.dataset.clip), 'sit');
    await page.keyboard.press('=');
    await cursorClip('meow');
  }
  assert.equal(await page.$eval(modes + ' [aria-pressed="true"]', node => node.textContent), 'Replace cursor');
  await cursorGestures();
  await page.keyboard.press('l');
  await cursorClip('loading');
  await page.keyboard.press('Escape');
  await cursorClip('idle');
  await cursorClip('sit');
  await cursorClip('lieDown');
  await cursorClip('sleep');
  await page.mouse.move(575, 366);
  await cursorClip('sleep');
  await page.mouse.move(722, 410);
  await cursorClip('wake');
  await shake(60, 200, 3, true);
  await cursorClip('purr360');
  await settle(2100);
  await shake(158, 65, 4, true);
  await cursorClip('spinFall');
  await page.click('[aria-label="Cursor actions"] button:first-child');
  await page.waitForSelector('.cooper-cursor[data-clip="meow"]');
  await page.hover('[aria-label="Cursor size"]');
  await page.waitForSelector('.cooper-cursor[hidden]');
  await page.focus('[aria-label="Cursor size"]');
  await page.keyboard.press('ArrowRight');
  await click('Cocoa coat');
  await click('Show bones');
  await page.waitForSelector('.cooper-cursor[width="296"]:not([hidden])');
  await page.click(modes + ' button:last-child');
  assert.equal(await page.$('[data-cooper-cursor-active]'), null);
  assert.equal(await page.$eval(modes + ' [aria-pressed="true"]', node => node.textContent), 'Beside cursor');
  await cursorGestures();
  await page.hover('.share-icon-btn');
  assert.notEqual(await page.$eval('.share-icon-btn', node => getComputedStyle(node).cursor), 'none');
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  await click('Export Cooper');
  assert.equal(await page.$('.cooper-cursor'), null);
  await page.click('.share-code-view', { button: 'right' });
  assert.deepEqual(await menuResults(), [false], 'Export code should retain its native menu');
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /<CooperProvider mode="beside" size=\{148\} coat="cocoa" bones>/);
  await page.click('[data-share-mode="javascript"]');
  assert.match(await page.$eval('.share-code-view', node => node.textContent), /mountCooperCursor\(\{\s*mode: "beside", size: 148/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await page.click(modes + ' button:first-child');
  await page.waitForSelector('[data-cooper-cursor-active]');
  await click('Export Cooper');
  assert.match(await page.$eval('.share-code-view', node => node.textContent), /<CooperProvider mode="replace"/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await page.click('[aria-label="Playground"]');
  await waitForClip('idle');
  assert.equal(await page.$('.cooper-cursor, [data-cooper-cursor-active]'), null);

  for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await load(origin + '/cooper', width, height);
    await fit();
    const still = await image('.cooper-play');
    await settle(250);
    assert.ok(still === await image('.cooper-play'), 'Reduced motion has a moving idle pose');
    await click('Cocoa coat');
    await settle(120);
    assert.ok(still !== await image('.cooper-play'), 'Coat did not change');
    await click('Cocoa coat');
    if (width === 390) {
      await page.touchscreen.touchStart(160, 420);
      await page.touchscreen.touchMove(360, 320);
      await page.touchscreen.touchEnd();
      await page.waitForFunction(() => document.querySelector('.cooper-play').dataset.direction !== '1');
      await page.touchscreen.tap(160, 420);
      await waitForClip('pawLeft');
      await page.touchscreen.touchStart(120, 250);
      await waitForClip('pawRight');
      await page.touchscreen.touchEnd();
      const session = await page.createCDPSession();
      const touch = (type, count, y = 235) => session.send('Input.dispatchTouchEvent', {
        type, touchPoints: Array.from({ length: count }, (_, id) => ({ id, x: 85+id*60, y })),
      });
      await touch('touchStart', 3);
      await touch('touchEnd', 0);
      await waitForClip('pawBoth');
      await touch('touchStart', 2);
      await touch('touchMove', 2, 300);
      await touch('touchEnd', 0);
      await waitForClip('roll');
      await touch('touchStart', 2);
      await touch('touchEnd', 0);
      await waitForClip('pawRight');
      await session.detach();
    }
    if (width <= 390) await page.tap(cursorTab);
    else await page.click(cursorTab);
    await page.waitForSelector('.cooper-cursor-stage .cooper-animation');
    await page.waitForSelector('.cooper-cursor[hidden]');
    // A mounted canvas can still be blank. Compare two painted frames.
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.cooper-watcher');
      if (!canvas) return false;
      const rect = canvas.getBoundingClientRect();
      return canvas.width === Math.round(rect.width * devicePixelRatio) &&
        canvas.height === Math.round(rect.height * devicePixelRatio) &&
        canvas.getContext('2d').getImageData(canvas.width/2, canvas.height/2, 1, 1).data[3] > 0;
    }, { timeout: 4000 });
    const seated = await image('.cooper-watcher');
    await page.mouse.move(30, 100);
    await settle(150);
    assert.ok(seated === await image('.cooper-watcher'), 'Reduced motion moved the seated Cooper');
    if (width <= 390) await page.tap(modes + ' button:last-child');
    else await page.click(modes + ' button:last-child');
    await page.waitForSelector('.cooper-cursor-preview[data-mode="beside"] svg');
    assert.equal(await page.$('[data-cooper-cursor-active]'), null);
    await fit();
    await page.click('.design-type-tabs button:last-child');
    await page.waitForSelector('.cooper-film');
    await fit();
    assert.equal(await page.$$eval('[aria-label="Action"] option', nodes => nodes.length), 16);
    await page.select('[aria-label="Action"]', 'spinFall');
    await click('Up left');
    await page.waitForSelector('.cooper-preview[data-direction="5"][data-clip="spinFall"]');
    const plain = await image('.cooper-preview');
    await click('Show bones');
    await page.waitForSelector('.cooper-preview[data-bones=true]');
    assert.equal(await page.$$eval('.cooper-film canvas[data-bones=true]', nodes => nodes.length), 48);
    const before = await image('.cooper-preview');
    assert.ok(before !== plain, 'The bone overlay was blank');
    await click('Previous frame');
    assert.equal(await frame(), 47);
    await click('Next frame');
    assert.equal(await frame(), 0);
    await click('Frame 4');
    assert.equal(await frame(), 3);
    assert.ok(await image('.cooper-preview') !== before, 'Joint pose did not advance');
    await page.keyboard.press('ArrowRight');
    assert.equal(await frame(), 4);
    assert.equal(await page.$$eval('.cooper-film button', nodes => nodes.filter(node => node.tabIndex === 0).length), 1);
    await page.select('[aria-label="Playback speed"]', '0.25');
    await click('Play');
    await page.waitForFunction(() => +document.querySelector('.cooper-preview').dataset.frame > 4);
    await click('Pause');
    const stop = await frame();
    await settle(250);
    assert.equal(await frame(), stop);
    await page.focus('input[type=range]');
    await page.keyboard.press('Home');
    assert.equal(await frame(), 0);
    await page.click('[aria-label="Preview options"] button:nth-child(2)');
    await page.click('[aria-label="Preview options"] button:last-child');
    await page.waitForSelector('[data-stage-tone="night"] [data-guides="true"]');
    await page.click('[aria-label="Preview options"] button:nth-child(3)');
    await page.waitForSelector('[data-view="Checker"]');
    await fit();
  }

  // Both demos must export the exact installable React package and standalone ES module.
  for (const url of [origin+'/cooper',local]) {
    await load(url,390,844);
    await click('Show bones');
    await click('Export Cooper');
    const react = await page.$eval('.share-code-view', node => node.textContent);
    assert.match(react, /import \{ Cooper \} from "@johnson7543\/cooper"/);
    assert.match(react, /<Cooper bones \/>/);
    await page.click('.cooper-downloads button');
    await page.waitForFunction(() => window.download?.size);
    const downloaded = await page.evaluate(async () => Array.from(new Uint8Array(await window.download.arrayBuffer())));
    assert.ok(tarball.equals(Buffer.from(downloaded)), 'Downloaded React package changed');
    await page.click('[data-share-mode="javascript"]');
    await page.click('.cooper-downloads button:first-child');
    await page.waitForFunction(() => window.download?.type === 'text/javascript');
    assert.ok(await page.evaluate(async source => (await window.download.text()) === source, source), 'ES module download changed');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  }
  await page.click('.design-type-tabs button:last-child');
  await page.select('[aria-label="Action"]', 'walk');
  await click('Right');
  await click('Cocoa coat');
  await click('Export Cooper');
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /<CooperAnimation action="walk" direction=\{2\} coat="cocoa" bones \/>/);
  await page.click('[data-share-mode="png"]');
  await page.waitForSelector('.cooper-export-pose canvas[data-direction="2"][data-clip="walk"]');
  await page.click('.cooper-downloads button:first-child');
  await page.waitForFunction(() => window.download?.type === 'application/zip');
  const bytes = await page.evaluate(async () => Array.from(new Uint8Array(await window.download.arrayBuffer())));
  const archive = unzipSync(Uint8Array.from(bytes));
  const [row] = JSON.parse(new TextDecoder().decode(archive['manifest.json']));
  assert.equal(row.clip, 'walk');
  assert.equal(row.dir,2);
  const png = Buffer.from(archive[row.file]);
  assert.equal(png.readUInt32BE(16),row.frames*row.frameWidth);
  assert.equal(png.readUInt32BE(20),row.frameHeight);
  await page.evaluate(() => { window.download = null; });
  await page.click('.cooper-downloads button:last-child');
  await page.waitForFunction(() => window.download?.type === 'application/zip', { timeout: 120000 });
  const count = await page.evaluate(async () => {
    const file = window.download;
    const header = new DataView(await file.slice(-22).arrayBuffer());
    return header.getUint16(10,true);
  });
  assert.equal(count,129);
  assert.deepEqual(errors, []);
  console.log('Cooper passed mouse, touch, motion, sound, resize, bones, offline, module and on-demand PNG export checks.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
