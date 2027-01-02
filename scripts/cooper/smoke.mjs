import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

// The demo is a consumer. Keep the renderer, rig, input tracking and playback in the package.
for (const file of await readdir('src/cooper')) {
  if (!/\.tsx?$/.test(file)) continue;
  const ui = await readFile('src/cooper/' + file, 'utf8');
  assert.doesNotMatch(ui, /packages\/cooper\/|@johnson7543\/cooper\/|\.getContext\(|requestAnimationFrame\(|samplePose\(|<canvas\b/,
    file + ' must use the public Cooper API');
}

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
  const waitForClip = name => page.waitForSelector(`canvas.cooper-pet[data-clip="${name}"]`, { timeout: 4000 });
  const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
  const runAction = async (action, clip = action) => {
    await page.evaluate(action => window.pet.command(action), action);
    await waitForClip(clip);
  };
  async function shake(width, duration, count, cursor = false) {
    // Supply the same timed mouse trace irrespective of how fast CI paints.
    await page.evaluate(({ width, duration, count, cursor }) => {
      const stage = document.querySelector(cursor ? '.cooper-cursor-stage' : '.cooper-pet');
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
    await page.waitForSelector('.cooper-watcher[data-clip="sit"]');
    assert.deepEqual(await page.$$eval('[aria-label="View"] button', buttons =>
      buttons.map(button => [button.ariaLabel, button.ariaPressed])), [['Cursor', 'true'], ['Playground', 'false']]);
    assert.equal(await page.$('.cooper-pet, .cooper-preview, .cooper-film'), null);
    assert.equal(await page.$('[aria-label="Cursor actions"], [data-action], .cooper-playbook :is(button, [role="button"], a, input, [tabindex])'), null);
    const guide = await page.$$eval('.cooper-playbook [data-clip]', rows => Object.fromEntries(rows.map(row =>
      [row.dataset.clip, [row.querySelector('dt').textContent, row.querySelector('dd').textContent]])));
    assert.equal(Object.keys(guide).length, 16);
    assert.deepEqual(guide.pawBoth, ['Middle-click', 'Both paws']);
    assert.deepEqual(guide.run, ['Dash or drag', 'Run']);
    assert.deepEqual(guide.stretch, ['Pause drag', 'Stretch']);
    assert.deepEqual(guide.roll, ['Scroll', 'Roll']);
    assert.deepEqual(guide.meow, ['Volume +/−', 'Meow']);
    assert.equal(await page.$$eval('.cooper-yarn-balls button', buttons => buttons.length), 3);
    assert.equal(await page.$$eval('.cooper img', nodes => nodes.length),0);
    assert.equal(await page.title(), url === local ? 'Cooper — Canvas playground' : 'Cooper — Design');
  }
  const ballCenter = color => page.$eval(`[aria-label="Bat the ${color} yarn ball"]`, el => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width/2, y: r.y + r.height/2 };
  });
  async function fit() {
    assert.equal(await page.$eval('.app-header .tech-badge', el => el.textContent.trim()), 'Canvas 2D');
    assert.ok(await page.$('.app-header .header-info .header-info-trigger[aria-label="Show inspiration credits"]'));
    assert.deepEqual(await page.$$eval('.app-header [aria-label="View"] button', buttons =>
      buttons.map(button => button.ariaLabel)), ['Cursor', 'Playground']);
    assert.equal(await page.$('.demo-controls [aria-label="View"]'), null);
    assert.deepEqual(await page.$$eval('.demo-controls .cooper-tools button', buttons =>
      buttons.map(button => button.ariaLabel)), ['Show bones', 'Sound', 'Export Cooper']);
    const faults = await page.evaluate(() => {
      const root = document.querySelector('.cooper');
      const list = [...root.querySelectorAll('.app-header .tech-badge, .app-header .header-info-trigger, .app-header .github-star-link, .app-header .view-mode-group, .customizer-card button, .cooper-playbook, .cooper-yarn-balls button, select, input[type=range], .cooper-film, .cooper-preview, .cooper-watcher, .cooper-cursor-preview')];
      const failures = list.filter(element => {
        const b = element.getBoundingClientRect();
        return b.left < -1 || b.right > innerWidth + 1 || b.top < 0 || b.bottom > innerHeight;
      }).map(element => element.outerHTML.slice(0, 120));
      if (root.scrollWidth > root.clientWidth) failures.push('Page overflow');
      return failures;
    });
    assert.deepEqual(faults, []);
  }
  async function checkFilmstrip() {
    await page.waitForSelector('.cooper-film', { visible: true, timeout: 4000 });
    assert.equal(await page.$('[aria-label="Frames"], [aria-label="Bounds"], [data-guides]'), null);
    assert.ok(await page.$eval('.cooper-film', strip => {
      const timeline = document.querySelector('[aria-label="Timeline"]');
      return strip.children.length === Number(timeline.max) + 1 &&
        strip.children[timeline.valueAsNumber]?.ariaPressed === 'true';
    }), 'The visible filmstrip should match the timeline');
  }

  // The pointer-following pet and yarn remain part of the downloadable module.
  // Exercise them separately from the stationary preview in the demo.
  async function mountPlayer(width, height) {
    await page.setViewport({ width, height, hasTouch: width < 400 });
    await page.goto('data:text/html,<body style="margin:0"><canvas class="cooper-pet" style="display:block;width:100vw;height:100vh"></canvas>');
    await page.evaluate(async source => {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const { mountCooper } = await import(url);
      URL.revokeObjectURL(url);
      window.pet = mountCooper(document.querySelector('canvas'));
    }, source);
    await waitForClip('idle');
  }
  await mountPlayer(1440, 900);
  await page.mouse.move(1330, 505);
  await waitForClip('run');
  await waitForClip('walk');
  await waitForClip('idle');
  for (const [button, clip] of [['left', 'pawLeft'], ['right', 'pawRight'], ['middle', 'pawBoth']]) {
    await page.mouse.click(1230, 510, { button });
    await waitForClip(clip);
  }
  assert.deepEqual(await menuResults(), [true], 'Right-click opened the menu on the interactive pet');
  await page.keyboard.down('Control');
  await page.mouse.click(1140, 480);
  await page.keyboard.up('Control');
  await waitForClip('pawRight');
  await page.focus('.cooper-pet');
  await page.keyboard.press('Space');
  await waitForClip('pawBoth');
  await page.keyboard.press('l');
  await waitForClip('loading');
  await page.keyboard.press('l');
  await waitForClip('idle');
  await runAction('loading');
  await page.waitForSelector('canvas.cooper-pet[data-clip="idle"]', { timeout: 8000 });
  await page.mouse.move(1150, 480);
  await page.mouse.wheel({ deltaY: 120 });
  await waitForClip('roll');
  await page.keyboard.press('=');
  await waitForClip('meow');
  await page.waitForFunction(() => window.sounds.includes(0));
  await shake(60, 200, 3);
  await waitForClip('purr360');
  await page.waitForFunction(() => window.sounds.includes(1));
  await settle(2100);
  await shake(158, 65, 4);
  await waitForClip('spinFall');
  // Locate the ball by its red fill in the live Canvas, including its original stroke.
  const ball = () => page.$eval('.cooper-pet', node => {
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
  await waitForClip('run');
  await waitForClip('stretch');
  await page.waitForSelector('.cooper-pet[data-holding]');
  await page.mouse.up();
  await page.waitForSelector('.cooper-pet[data-holding]', { hidden: true });
  assert.ok((await ball())[0] < toy[0]-140);
  await runAction('walk');
  await runAction('yarn', 'run');
  for (const clip of ['meow', 'stretch', 'roll', 'loading', 'purr360', 'spinFall', 'lieDown']) await runAction(clip);
  await waitForClip('sleep');
  await runAction('wake');
  await page.keyboard.press('Escape');
  await waitForClip('sit');
  await waitForClip('lieDown');
  await waitForClip('sleep');
  await page.mouse.move(330, 425);
  await waitForClip('wake');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await mountPlayer(390, 844);
  await page.touchscreen.touchStart(160, 420);
  await page.touchscreen.touchMove(360, 320);
  await page.touchscreen.touchEnd();
  await page.waitForFunction(() => document.querySelector('.cooper-pet').dataset.direction !== '1');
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

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await load(origin + '/cooper', 1440, 900);
  await fit();
  const background = () => page.$eval('.cooper', node => getComputedStyle(node).backgroundImage);
  const spring = await background();
  assert.match(spring, /radial-gradient\(circle at 50% 30%/);
  await page.mouse.move(620, 340);
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  await fit();
  assert.equal(await background(), spring);
  assert.equal(await page.$('.cooper-pet'), null);
  const modes = '[aria-label="Cursor mode"]';
  const cursorClip = clip => page.waitForFunction(clip => {
    const cursor = document.querySelector('.cooper-cursor:not([hidden])');
    const current = document.querySelectorAll('.cooper-playbook [aria-current="true"]');
    return cursor?.dataset.clip === clip && current.length === 1 && current[0].dataset.clip === clip;
  }, { timeout: 5000 }, clip);
  assert.deepEqual(await page.$eval('[aria-label="Cursor size"]', input => [+input.min, input.valueAsNumber, +input.max]), [32, 144, 256]);
  assert.equal(await page.$eval('[aria-label="Reset cursor size"]', b => b.disabled), true);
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
    const coral = await ballCenter('coral');
    await page.mouse.click(coral.x, coral.y);
    await cursorClip('pawLeft');
    await page.waitForFunction(x => {
      const rect = document.querySelector('.cooper-yarn-balls button').getBoundingClientRect();
      return Math.abs(rect.x + rect.width/2 - x) > 16;
    }, { timeout: 3500 }, coral.x);

    const blue = await ballCenter('blue');
    await page.mouse.move(blue.x, blue.y);
    await page.mouse.down();
    await Promise.all([
      cursorClip('run'),
      page.mouse.move(blue.x + 80, blue.y + 40, { steps: 10 }),
    ]);
    await page.waitForSelector('.cooper-yarn-balls button[data-dragging]');
    await page.waitForSelector('.cooper-cursor[data-holding]');
    await cursorClip('stretch');
    const carried = await ballCenter('blue');
    assert.ok(Math.abs(carried.x - blue.x - 80) < 2 && Math.abs(carried.y - blue.y - 40) < 2);
    await page.mouse.move(blue.x + 40, blue.y + 20, { steps: 5 });
    await cursorClip('run');
    await page.mouse.move(carried.x, carried.y, { steps: 5 });
    await cursorClip('stretch');
    await page.mouse.up();
    await settle(250);
    assert.deepEqual(await ballCenter('blue'), carried, 'Dropping a ball also fired a swat');
    assert.equal(await page.$('.cooper-yarn-balls button[data-dragging]'), null);

    await page.mouse.click(495, 312, { button: 'right' });
    await cursorClip('pawRight');
    assert.deepEqual(await menuResults(), [true], 'Right-click opened the menu in Cursor');
    await page.mouse.click(495, 312, { button: 'middle' });
    await cursorClip('pawBoth');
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
  const level = () => page.$eval('[aria-label="Volume"]', slider => +slider.value);
  const initial = await level();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', code: 'AudioVolumeDown' })));
  assert.equal(await level(), initial-5);
  await page.keyboard.press('m');
  await page.waitForSelector('[aria-label="Sound"][aria-pressed="false"]');
  await page.keyboard.press('m');
  await page.waitForSelector('[aria-label="Sound"][aria-pressed="true"]');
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
  // Reading or clicking a playbook entry must never issue the named command.
  await page.click('.cooper-playbook [data-clip="meow"]');
  await cursorClip('pawLeft');
  await page.hover('[aria-label="Cursor size"]');
  await page.waitForSelector('.cooper-cursor[hidden]');
  await page.waitForSelector('.cooper-playbook [aria-current]', { hidden: true });
  const originalCursor = await page.$('.cooper-cursor');
  await page.focus('[aria-label="Cursor size"]');
  for (const [key, size, percent] of [['Home', 32, 22], ['End', 256, 178]]) {
    await page.keyboard.press(key);
    assert.equal(await page.$eval('.cooper-size output', n => n.textContent), size + ' px' + percent + '%');
    assert.equal(await page.$eval('.cooper-cursor-preview', n => n.clientWidth), size);
    // Native sliders hide the overlay. Its backing canvas still resizes while hidden.
    assert.equal(await originalCursor.evaluate(n => n.width), size*2);
  }
  await click('Reset cursor size');
  assert.ok(await originalCursor.evaluate(n => n.isConnected && n.width === 288));
  await page.focus('[aria-label="Cursor size"]');
  await page.keyboard.press('ArrowRight');
  await click('Show bones');
  await page.waitForSelector('.cooper-cursor[width="296"]:not([hidden])');
  await page.click(modes + ' button:last-child');
  assert.equal(await page.$('[data-cooper-cursor-active]'), null);
  assert.equal(await page.$eval(modes + ' [aria-pressed="true"]', node => node.textContent), 'Beside cursor');
  await cursorGestures();
  // Approach Export from the left. The cursor and its PNG preview should
  // keep that heading when the provider hands control to the dialog.
  await page.keyboard.press('Escape');
  const exportButton = await page.$eval('.share-icon-btn', button => {
    const r = button.getBoundingClientRect();
    return { x: r.x+r.width/2, y: r.y+r.height/2 };
  });
  await page.mouse.move(exportButton.x - 250, exportButton.y);
  await page.mouse.move(exportButton.x, exportButton.y, { steps: 16 });
  await cursorClip('idle');
  await page.hover('.share-icon-btn');
  assert.notEqual(await page.$eval('.share-icon-btn', node => getComputedStyle(node).cursor), 'none');
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  await click('Export Cooper');
  await page.waitForSelector('.demo-dialog-backdrop[open]');
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  assert.equal(await page.$eval('.cooper-cursor', node =>
    typeof node.showPopover !== 'function' || node.matches(':popover-open')), true);
  await page.click('.share-code-view', { button: 'right' });
  await page.waitForSelector('.cooper-cursor[hidden]');
  assert.deepEqual(await menuResults(), [false], 'Export code should retain its native menu');
  assert.deepEqual(await page.$$eval('[data-cooper-example]', nodes =>
    nodes.map(node => [node.dataset.cooperExample, node.ariaPressed])), [['cursor', 'true'], ['watcher', 'false']]);
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /<CooperProvider mode="beside" size=\{148\} bones>/);
  await page.click('[data-cooper-example="watcher"]');
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /import \{ CooperWatcher \} from "@johnson7543\/cooper"[\s\S]*<CooperWatcher bones style=\{\{ width: 320 \}\} \/>/);
  await page.click('[data-share-mode="javascript"]');
  await page.waitForSelector('.cooper-cursor:not([hidden])');
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /import \{ mountCooperWatcher \} from "\.\/cooper\.js"[\s\S]*mountCooperWatcher\(canvas, \{\s*bones: true, shadow: true/);
  await page.click('[data-cooper-example="cursor"]');
  assert.match(await page.$eval('.share-code-view', node => node.textContent), /mountCooperCursor\(\{\s*mode: "beside", size: 148, bones: true/);
  await page.click('[data-share-mode="png"]');
  await page.waitForSelector('.cooper-export-pose canvas[data-direction="2"]', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await page.click(modes + ' button:first-child');
  await page.waitForSelector('[data-cooper-cursor-active]');
  await click('Export Cooper');
  assert.match(await page.$eval('.share-code-view', node => node.textContent), /<CooperProvider mode="replace"/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await click('Playground');
  await page.waitForSelector('.cooper-preview[data-clip="idle"]');
  await checkFilmstrip();
  assert.equal(await page.$('.cooper-cursor, [data-cooper-cursor-active], .cooper-pet, .cooper-watcher, .cooper-yarn-balls, .cooper-playbook'), null);
  const choose = async clip => {
    await page.click(`[data-action="${clip}"]`);
    await page.waitForSelector(`.cooper-preview[data-clip="${clip}"]`);
  };
  await choose('run');
  await click('Right');
  await click('Pause');
  const fixed = await image('.cooper-preview');
  await page.mouse.move(1200, 354);
  await page.mouse.click(270, 310, { button: 'right' });
  await page.mouse.wheel({ deltaY: 100 });
  await settle(250);
  assert.deepEqual(await menuResults(), [true]);
  assert.ok(fixed === await image('.cooper-preview'), 'Pointer input changed the paused preview');
  await page.waitForSelector('.cooper-preview[data-clip="run"][data-direction="2"]');
  await click('Cursor');
  await page.waitForSelector('.cooper-watcher');
  assert.equal(await page.$eval('[aria-label="Cursor size"]', input => input.valueAsNumber), 148);
  await click('Playground');
  await page.waitForSelector('.cooper-preview[data-clip="run"][data-direction="2"]');
  await checkFilmstrip();
  await click('Show bones');
  await page.waitForSelector('.cooper-preview[data-bones=false]');
  await page.keyboard.press('b');
  await page.waitForSelector('.cooper-preview[data-bones=true]');
  await choose('loading');
  await click('Export Cooper');
  await page.waitForSelector('.demo-dialog-backdrop[open]');
  await settle(100);
  const paused = await image('.cooper-preview');
  await settle(250);
  assert.ok(paused === await image('.cooper-preview'), 'The stage kept animating under the dialog');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  await settle(250);
  assert.ok(paused !== await image('.cooper-preview'), 'The stage stayed paused after export');

  for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await load(origin + '/cooper', width, height);
    await fit();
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
    await page.focus('[aria-label="Sound"]');
    await page.keyboard.press('Tab');
    assert.ok(await page.$eval('[aria-label="Volume"]', slider => {
      const r = slider.getBoundingClientRect();
      return slider === document.activeElement && document.elementFromPoint(r.x + r.width/2, r.y + r.height/2) === slider;
    }), 'The volume slider must be reachable from the bottom toolbar');
    await page.keyboard.press('Tab');
    const gold = await ballCenter('gold');
    const waitForGoldMove = (x, distance) => page.waitForFunction((start, minimum) => {
      const rect = document.querySelector('[aria-label="Bat the gold yarn ball"]').getBoundingClientRect();
      return rect.x + rect.width/2 - start >= minimum;
    }, { timeout: 3000 }, x, distance);
    if (width <= 390) {
      await page.touchscreen.touchStart(gold.x, gold.y);
      await page.touchscreen.touchMove(gold.x + 40, gold.y + 25);
      await page.touchscreen.touchEnd();
      await waitForGoldMove(gold.x, 37);
      const drop = await ballCenter('gold');
      assert.ok(Math.abs(drop.x-gold.x-40) < 3 && Math.abs(drop.y-gold.y-25) < 3);
      await settle(200);
      assert.deepEqual(await ballCenter('gold'), drop, 'Reduced motion allowed a flick');
      await page.tap('[aria-label="Bat the gold yarn ball"]');
      await waitForGoldMove(drop.x, 20);
      await settle(150);
      assert.ok(Math.abs((await ballCenter('gold')).x - drop.x - 22) < 1, 'A tap should move the ball once');
    } else {
      await page.focus('[aria-label="Bat the gold yarn ball"]');
      await page.keyboard.press('ArrowRight');
      await waitForGoldMove(gold.x, 16);
      const moved = await ballCenter('gold');
      assert.equal(moved.x, gold.x + 16);
      await page.keyboard.press('Space');
      await waitForGoldMove(moved.x, 20);
    }
    if (width <= 390) await page.tap(modes + ' button:last-child');
    else await page.click(modes + ' button:last-child');
    await page.waitForSelector('canvas.cooper-cursor-preview[data-mode="beside"]');
    assert.ok(await page.$eval('.cooper-cursor-preview', n => {
      const { data } = n.getContext('2d').getImageData(0, n.height*.7, n.width*.25, n.height*.3);
      return data.some((c, i) => i%4 === 3 && c > 128);
    }), 'The package preview did not draw the beside pointer');
    assert.equal(await page.$('[data-cooper-cursor-active]'), null);
    await fit();
    if (width <= 390) await page.tap('[aria-label="Playground"]');
    else await click('Playground');
    await page.waitForSelector('.cooper-preview');
    await checkFilmstrip();
    await fit();
    const still = await image('.cooper-preview');
    await settle(250);
    assert.ok(still === await image('.cooper-preview'), 'Reduced motion has a moving idle pose');
    const clips = await page.$$eval('[data-action]', nodes => nodes.map(node => node.dataset.action));
    assert.equal(new Set(clips).size, 16);
    const directions = '[aria-label="Direction"] button';
    assert.equal(await page.$$eval(directions, nodes => nodes.length), 8);
    if (width === 1440) {
      await click('Frame 9');
      await page.setViewport({ width: 320, height: 568 });
      await page.waitForFunction(() => {
        const strip = document.querySelector('.cooper-film').getBoundingClientRect();
        const current = document.querySelector('.cooper-film [aria-pressed=true]').getBoundingClientRect();
        return current.left >= strip.left && current.right <= strip.right;
      }, { timeout: 3000 });
      assert.equal(await frame(), 8, 'Resizing changed the selected frame');
      await page.setViewport({ width, height });
      for (const clip of clips) {
        await choose(clip);
        assert.equal(await page.$eval('[data-action][aria-pressed=true]', el => el.dataset.action), clip);
      }
      for (const label of await page.$$eval(directions, nodes => nodes.map(node => node.ariaLabel))) {
        await click(label);
        assert.ok(await page.$eval('.cooper-preview', (el, label) => el.ariaLabel.endsWith(', ' + label), label));
        assert.equal(await page.$$eval('.cooper-thumbnail canvas', nodes => nodes.filter(node =>
          node.dataset.direction === document.querySelector('.cooper-preview').dataset.direction).length), 16);
      }
    }
    if (width === 390) {
      // Check the hosted React view against the exact ESM download, at the same paused pose.
      await page.evaluate(async code => {
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const { mountCooperAnimation, sampleTime } = await import(url);
        URL.revokeObjectURL(url);
        const actual = document.querySelector('.cooper-preview');
        const expected = document.createElement('canvas');
        expected.style.cssText = `position:fixed;visibility:hidden;width:${actual.clientWidth}px;height:${actual.clientHeight}px`;
        document.body.append(expected);
        const player = mountCooperAnimation(expected, { shadow: true, paused: true });
        for (const button of document.querySelectorAll('[data-action]')) {
          button.click();
          await new Promise(resolve => requestAnimationFrame(resolve));
          for (const arrow of document.querySelectorAll('[aria-label="Direction"] button')) {
            arrow.click();
            await new Promise(resolve => requestAnimationFrame(resolve));
            const action = button.dataset.action;
            const direction = Number(actual.dataset.direction);
            const frame = Number(actual.dataset.frame);
            player.configure({ action, direction, time: sampleTime(action, frame) });
            if (actual.toDataURL() !== expected.toDataURL()) {
              throw Error(`Demo differs from cooper.js for ${action}, ${arrow.ariaLabel}, frame ${frame}`);
            }
          }
        }
        player.destroy();
        expected.remove();
      }, source);
    }
    await choose('spinFall');
    await checkFilmstrip();
    await fit();
    await click('Up left');
    await page.waitForSelector('.cooper-preview[data-direction="5"][data-clip="spinFall"]');
    const plain = await image('.cooper-preview');
    await click('Show bones');
    await page.waitForSelector('.cooper-preview[data-bones=true]');
    assert.equal(await page.$$eval('.cooper-film canvas[data-bones=true]', nodes => nodes.length), 48);
    const before = await image('.cooper-preview');
    assert.ok(before !== plain, 'The bone overlay was blank');
    await click('Frame 1');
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
    await page.focus('[aria-label="Timeline"]');
    await page.keyboard.press('Home');
    assert.equal(await frame(), 0);
    assert.deepEqual(await page.$$eval('[aria-label="Background"] option', options => options.map(o => o.value)),
      ['Spring', 'Light', 'Dark', 'Checker']);
    await page.select('[aria-label="Background"]', 'Dark');
    await page.waitForSelector('[data-stage-tone="night"] .cooper-film');
    await page.select('[aria-label="Background"]', 'Checker');
    await page.waitForSelector('[data-view="Checker"]');
    await checkFilmstrip();
    await fit();
  }

  // Both demos must export the exact installable React package and standalone ES module.
  for (const url of [origin+'/cooper',local]) {
    await load(url,390,844);
    await click('Show bones');
    await click('Export Cooper');
    const react = await page.$eval('.share-code-view', node => node.textContent);
    assert.match(react, /import \{ CooperProvider \} from "@johnson7543\/cooper"/);
    assert.match(react, /<CooperProvider mode="replace" size=\{144\} bones>/);
    await page.click('[data-cooper-example="watcher"]');
    assert.match(await page.$eval('.share-code-view', node => node.textContent),
      /<CooperWatcher bones style=\{\{ width: 320 \}\} \/>/);
    await page.click('.cooper-downloads button');
    await page.waitForFunction(() => window.download?.size);
    const downloaded = await page.evaluate(async () => Array.from(new Uint8Array(await window.download.arrayBuffer())));
    assert.ok(tarball.equals(Buffer.from(downloaded)), 'Downloaded React package changed');
    await page.click('[data-share-mode="javascript"]');
    assert.match(await page.$eval('.share-code-view', node => node.textContent), /mountCooperWatcher\(canvas/);
    await page.click('.cooper-downloads button:first-child');
    await page.waitForFunction(() => window.download?.type === 'text/javascript');
    assert.ok(await page.evaluate(async source => (await window.download.text()) === source, source), 'ES module download changed');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.demo-dialog-backdrop', { hidden: true });
  }
  await click('Playground');
  await checkFilmstrip();
  await choose('walk');
  await click('Right');
  await click('Export Cooper');
  assert.equal(await page.$('[data-cooper-example]'), null);
  assert.match(await page.$eval('.share-code-view', node => node.textContent),
    /<CooperAnimation action="walk" direction=\{2\} bones shadow \/>/);
  await page.click('[data-share-mode="javascript"]');
  const animation = await page.$eval('.share-code-view', node => node.textContent);
  assert.match(animation, /mountCooperAnimation\(canvas, \{\s*action: "walk", direction: 2,\s*loop: true, bones: true, shadow: true/);
  assert.doesNotMatch(animation, /requestAnimationFrame|mountCooper\(|coat:|cocoa/);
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
