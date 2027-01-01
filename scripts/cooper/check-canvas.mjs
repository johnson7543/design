// Exercise the exact module delivered to a web app, independently of the React demo.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const folder = 'artifacts/cooper/dist/';
const source = await readFile(folder+'cooper.js','utf8');
assert.doesNotMatch(source, /\.png|\.webp|\.glb|drawImage\(|new Image\(|rig\.json|manifest\.json/i);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'], headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 640, height: 480, deviceScaleFactor: 2 });
  const result = await page.evaluate(async code => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const { drawCooper, actions, sampleTime, samplePose, solve, blendPose, cocoa, mountCooper, mountCooperAnimation, mountCooperCursor, mountCooperWatcher } = await import(url);
    URL.revokeObjectURL(url);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const w = canvas.width = 192, h = canvas.height = 182;
    const failures = [];
    let count = 0, jointCount = 0, minPadding = Infinity;
    for (const [action, spec] of Object.entries(actions)) {
      for (let direction = 0; direction < 8; direction++) {
        const signatures = new Set();
        for (let i=0; i<spec.frames; i++) {
          const time = sampleTime(action,i);
          const pose = samplePose(action,direction,time);
          const spin = action === 'purr360' || action === 'spinFall' ? samplePose(action,0,time).root.yaw : 0;
          if (Math.cos(pose.root.yaw - spin - direction*Math.PI/4) < .999999) {
            throw Error(`${action} changed heading at direction ${direction}, frame ${i}`);
          }
          const data = solve(pose);
          const points = [...data.body, ...data.ears.flatMap(e => [e.base,e.tip]), ...data.tail,
            ...data.legs.flatMap(leg => [leg.root,leg.knee,leg.foot,leg.toe])];
          const label = [action,direction,i].join('/');
          if (points.length !== 35 || !points.every(p => [p.x,p.y,p.depth].every(Number.isFinite))) throw Error('Bad pose '+label);
          jointCount += points.length;
          ctx.clearRect(0,0,w,h);
          drawCooper(ctx, { pose });
          const pixels = ctx.getImageData(0,0,w,h).data;
          let visible = 0, padding = Infinity, signature = 0;
          for (let index=3; index<pixels.length; index+=4) {
            if (pixels[index] < 8) continue;
            const x = (index>>2)%w, y = Math.floor((index>>2)/w);
            visible++;
            padding = Math.min(padding,x,w-1-x,y,h-1-y);
            signature = Math.imul(signature ^ index ^ pixels[index-1] ^ pixels[index],16777619);
          }
          minPadding = Math.min(padding,minPadding);
          if (visible < 500 || padding < 1) failures.push({ label, visible, padding });
          signatures.add(signature);
          count++;
        }
        if (signatures.size < spec.frames*.6) failures.push({ action, direction, unique: signatures.size });
      }
    }
    const poseAt = (action, fraction) => solve(samplePose(action, 0, actions[action].duration*fraction), 0);
    const airborne = leg => leg.step > .01;
    const cycle = action => Array.from({ length: 80 }, (_, i) => poseAt(action, i/80));
    const walk = cycle('walk'), run = cycle('run');
    if (walk.some(frame => frame.legs.filter(airborne).length > 2) ||
        walk[0].legs.some((_, i) => !walk.some(frame => airborne(frame.legs[i])))) {
      throw Error('Walk needs alternating footfalls and at least two supporting paws');
    }
    if (cycle('sit').some(frame => frame.legs.some(airborne))) throw Error('Seated paws must stay grounded');
    // Check both suspended poses. A single hop can pass a generic airborne check.
    const spread = values => Math.max(...values) - Math.min(...values);
    const flights = run.filter(frame => frame.legs.every(airborne));
    const spans = flights.map(frame => spread(frame.legs.map(leg => leg.foot.depth)));
    if (!spans.some(span => span > 2.5) || !spans.some(span => span < .6) ||
        spread(run.map(frame => frame.body[2].depth - frame.body[0].depth)) < .4) {
      throw Error('Run must extend in flight and gather all four paws before landing');
    }
    const landings = run.flatMap((frame, i) => {
      const previous = run[(i+run.length-1)%run.length];
      return frame.legs.flatMap((leg, j) => previous.legs[j].step > 1e-6 && leg.step <= 1e-6 ? [j] : []);
    });
    if (landings.join() !== '1,3,2,0') {
      throw Error('Expected left hind, right hind, right front, left front footfalls');
    }
    for (const [action, paws] of [['pawLeft', [0]], ['pawRight', [2]], ['pawBoth', [0, 1, 2, 3]]]) {
      const lift = poseAt(action, .24), strike = poseAt(action, .43);
      for (let i = 0; i < lift.legs.length; i++) {
        if (airborne(lift.legs[i]) !== paws.includes(i) || airborne(strike.legs[i])) {
          throw Error(action + ' lift or landing is out of time');
        }
      }
    }
    // Face the camera. The head should pass below the hips and back up along
    // the center line, with the shoulders rotating about the left/right axis.
    const rolls = [.35, .5, .65].map(t => samplePose('roll', 0, t*actions.roll.duration));
    const [down, inverted, up] = rolls.map(pose => solve(pose, 0));
    if (rolls.some(pose => pose.root.roll !== 0 || pose.tuck < .9) ||
        Math.abs(inverted.head.x - inverted.body[0].x) > .01 ||
        down.head.y <= down.body[0].y || up.head.y >= up.body[0].y ||
        inverted.head.y <= inverted.body[0].y) throw Error('Roll must be a forward somersault');
    const first = poseAt('roll', 0), last = poseAt('roll', 1);
    if (first.rest < .5 || Math.abs(first.head.y-last.head.y) > .001 ||
        Math.abs(first.head.depth-last.head.depth) > .001) throw Error('Repeated rolls must stay tucked across the seam');
    const a = samplePose('walk',7.9,.12), b = samplePose('run',.1,.18);
    const blend = blendPose(a,b,.5);
    if (Math.abs(Math.sin(blend.root.yaw)) > .01) throw Error('Turn crossed the long arc');
    const copy = JSON.parse(JSON.stringify(blend));
    if (JSON.stringify(solve(copy).legs) !== JSON.stringify(solve(blend).legs)) throw Error('Pose serialization changed IK');
    // An arbitrary fractional pose must render deterministically between Inspector samples.
    const snapshot = options => {
      ctx.clearRect(0,0,w,h);
      drawCooper(ctx,options);
      return canvas.toDataURL();
    };
    const pose = { action: 'walk', direction: 1.448, time: .125 };
    const sample = snapshot(pose);
    if (sample === snapshot({...pose,time:.126}) || sample === snapshot({...pose,direction:1.501}) ||
        sample !== snapshot(pose) || sample === snapshot({...pose,bones:true})) throw Error('Fractional pose or bones failure');

    canvas.style.width = '480px';
    canvas.style.height = '320px';
    document.body.append(canvas);
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const waitForClip = async (node, action) => {
      const deadline = performance.now() + 2000;
      while (node.dataset.clip !== action && performance.now() < deadline) await frame();
      if (node.dataset.clip !== action) throw Error('Expected ' + action + ', got ' + node.dataset.clip);
    };
    const hits = [];
    const audio = { unlock() {}, stop() {}, playAction() {}, play(cue) {
      if (cue === 'paw') hits.push(document.querySelector('.cooper-cursor')?.dataset.clip ?? canvas.dataset.clip);
    } };
    const player = mountCooper(canvas, { audio });
    if (canvas.width !== 960 || canvas.height !== 640) throw Error('DPR mismatch');
    const original = canvas.toDataURL();
    player.configure({ coat: cocoa });
    if (canvas.toDataURL() === original) throw Error('Coat update missing');
    player.configure({});
    if (canvas.toDataURL() !== original) throw Error('Default coat was not restored');
    const direction = canvas.dataset.direction;
    for (const action of Object.keys(actions)) {
      player.command(action);
      await waitForClip(canvas, action);
      if (direction === '0' || canvas.dataset.direction !== direction) {
        throw Error('Interactive canvas lost the current direction on ' + action);
      }
    }
    hits.length = 0;
    for (const action of ['pawRight', 'pawLeft', 'pawRight', 'pawLeft', 'pawBoth']) player.command(action);
    await waitForClip(canvas, 'pawRight');
    await waitForClip(canvas, 'idle');
    if (hits.join() !== 'pawRight,pawLeft,pawRight,pawBoth') throw Error('Canvas click burst landed ' + hits);
    player.command('meow');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (canvas.dataset.clip !== 'meow') throw Error('Module command failed');
    player.destroy();
    if (canvas.dataset.clip || canvas.style.touchAction || canvas.hasAttribute('tabindex')) throw Error('Unmount failed');
    canvas.remove();
    const bare = document.createElement('canvas');
    document.body.append(bare);
    const minimal = mountCooper(bare);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (bare.clientWidth !== 300 || bare.width !== 600) throw Error('Intrinsic canvas resized repeatedly');
    minimal.destroy();
    if (bare.width !== 300 || bare.style.width) throw Error('Canvas size was not restored');
    let lastFrame, finished;
    const animation = mountCooperAnimation(bare, { action: 'pawBoth', direction: 3, paused: true,
      loop: false, onFrame(index, done) { lastFrame = index; finished = done; } });
    animation.seek(5);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (bare.clientWidth !== 300 || bare.width !== 600 || lastFrame !== 5 || finished) {
      throw Error('The stationary player lost its drawing size or paused frame');
    }
    const expected = document.createElement('canvas');
    expected.width = bare.width;
    expected.height = bare.height;
    drawCooper(expected.getContext('2d'), { action: 'pawBoth', direction: 3, time: sampleTime('pawBoth', 5) });
    if (expected.toDataURL() !== bare.toDataURL()) throw Error('Frame seek and direct drawing disagree');
    animation.seek(actions.pawBoth.frames - 1);
    if (!finished) throw Error('A one-shot did not end on the last sample');
    animation.configure({ action: 'run', loop: true, paused: false, speed: 0.5 });
    if (finished || lastFrame !== 0) throw Error('Action switch kept the previous timeline');
    animation.destroy();
    if (bare.width !== 300 || bare.style.width) throw Error('Animation size was not restored');
    // Verify standalone mountCooperWatcher tracks the pointer across the page and restores canvas size.
    const watcher = mountCooperWatcher(bare);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (bare.clientWidth !== 300 || bare.width !== 600) throw Error('Watcher canvas resized repeatedly');
    const eyeCenter = () => {
      const { width, height } = bare;
      const pixels = bare.getContext('2d').getImageData(0, 0, width, height).data;
      let count = 0, sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 180 && pixels[i+1] > 110 && pixels[i+2] < 90 && pixels[i+3] > 160) {
          sum += (i/4 % width) - width/2;
          count++;
        }
      }
      return count > 10 ? sum / count / width : 0;
    };
    window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 620, clientY: 200 }));
    for (let i = 0; i < 24 && eyeCenter() <= .025; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    if (eyeCenter() <= .025) throw Error('Standalone watcher did not track pointer right: ' + eyeCenter());
    window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 0, clientY: 200 }));
    for (let i = 0; i < 28 && eyeCenter() >= -.02; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    if (eyeCenter() >= -.02) throw Error('Standalone watcher did not track pointer left: ' + eyeCenter());
    watcher.configure({ paused: true, bones: true, shadow: false });
    const pausedSnapshot = bare.toDataURL();
    window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 620, clientY: 200 }));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (bare.toDataURL() !== pausedSnapshot) throw Error('Paused watcher kept moving');
    watcher.destroy();
    if (bare.width !== 300 || bare.style.width) throw Error('Watcher size was not restored');
    bare.remove();
    let mirrored;
    const cursor = mountCooperCursor({ size: 64, audio, onPose: pose => { mirrored = pose; } });
    const overlay = document.querySelector('.cooper-cursor');
    for (const [button, action] of [[0, 'pawLeft'], [1, 'pawBoth'], [2, 'pawRight']]) {
      const event = new PointerEvent('pointerdown', { pointerType: 'mouse', clientX: 636, clientY: 476, cancelable: true, button });
      if (!document.body.dispatchEvent(event) || overlay.hidden) {
        throw Error('Cursor blocked input or missed ' + action);
      }
      await waitForClip(overlay, action);
    }
    const bounds = overlay.getBoundingClientRect();
    if (overlay.width !== 256 || bounds.x + bounds.width/2 !== 636 || bounds.y + bounds.height/2 !== 476) {
      throw Error('Cursor hotspot moved at the viewport edge');
    }
    cursor.command('meow');
    if (overlay.dataset.clip !== 'meow') throw Error('Cursor command failed');
    const centerAlpha = () => overlay.getContext('2d').getImageData(overlay.width/2, overlay.height/2, 1, 1).data[3];
    cursor.configure({ mode: 'beside' });
    if (overlay.hidden || centerAlpha() || document.querySelector('[data-cooper-cursor-active]')) {
      throw Error('Beside mode changed the native cursor or drew a second pointer');
    }
    cursor.configure({ mode: 'replace' });
    if (overlay.width !== 256 || !centerAlpha() || overlay.dataset.clip !== 'meow' ||
        getComputedStyle(document.elementFromPoint(636, 476)).cursor !== 'none') {
      throw Error('Switching cursor mode lost the current pointer, size or action');
    }
    if (mirrored?.action !== 'meow') throw Error('Cursor preview lost its live pose');
    const observe = (event, clip) => {
      if (!document.body.dispatchEvent(event) || overlay.hidden || overlay.dataset.clip !== clip) {
        throw Error('Expected passive ' + event.type + ' to show ' + clip);
      }
    };
    const mouse = { pointerType: 'mouse', clientX: 636, clientY: 476, cancelable: true };
    cursor.command('sleep');
    observe(new PointerEvent('pointermove', { ...mouse, clientX: 635 }), 'sleep');
    observe(new PointerEvent('pointermove', { ...mouse, clientX: 590 }), 'wake');
    observe(new KeyboardEvent('keydown', { key: 'AudioVolumeUp', bubbles: true, cancelable: true }), 'meow');
    observe(new WheelEvent('wheel', { ctrlKey: true, deltaY: 30, cancelable: true }), 'meow');
    // Start off the compass axes and compare against the actual pose at wheel time.
    cursor.command('idle');
    document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: 500, clientY: 416 }));
    const diagonal = Math.atan2(-90, -60);
    for (let i=0; i<60 && Math.cos(mirrored.root.yaw-diagonal) < .995; i++) await frame();
    const heading = mirrored.root.yaw;
    if (Math.cos(heading-diagonal) < .995) throw Error('Cursor did not turn before the roll');
    const checkHeading = (expected = heading) => {
      if (Math.cos(mirrored.root.yaw-expected) < .999999) throw Error(mirrored.action + ' changed the active heading');
    };
    observe(new WheelEvent('wheel', { deltaX: -2, deltaMode: 1, cancelable: true }), 'roll');
    await frame();
    if (mirrored?.action !== 'roll' || mirrored.t < .8) throw Error('Negative scroll should start a backward roll');
    checkHeading();
    for (let i=0; i<60 && mirrored.t > .65; i++) await frame();
    if (mirrored.action !== 'roll' || mirrored.t > .65) throw Error('Backward roll stalled');
    checkHeading();
    const phase = mirrored.t;
    observe(new WheelEvent('wheel', { deltaY: 32, cancelable: true }), 'roll');
    for (let i=0; i<10 && mirrored.t === phase; i++) await frame();
    if (mirrored.t <= phase || mirrored.t - phase > .21) throw Error('Scroll reversal interrupted the somersault');
    for (let i=0; i<120 && mirrored.action === 'roll'; i++) {
      await frame();
      checkHeading();
    }
    if (mirrored.action !== 'idle') throw Error('Roll did not land in idle');
    observe(new PointerEvent('pointermove', { ...mouse, clientX: 500, clientY: 415 }), 'idle');
    const jitter = overlay.getBoundingClientRect();
    if (jitter.y + jitter.height/2 !== 415) throw Error('Heading filter moved the click point');
    // Include the old half-second rest timeout and the complete automatic nap.
    for (const action of ['sit', 'lieDown', 'sleep']) {
      const deadline = performance.now() + 5000;
      while (mirrored.action !== action && performance.now() < deadline) {
        await frame();
        checkHeading();
      }
      if (mirrored.action !== action) throw Error('Missed rest transition to ' + action);
    }
    observe(new PointerEvent('pointermove', { ...mouse, clientX: 530, clientY: 416 }), 'wake');
    await frame();
    checkHeading();
    for (const action of ['idle', 'pawLeft', 'pawRight', 'pawBoth', 'meow', 'loading', 'stretch', 'purr360', 'spinFall']) {
      const before = mirrored.root.yaw;
      cursor.command(action);
      for (let i=0; i<60; i++) {
        await frame();
        if (mirrored.action === action && mirrored.t*actions[action].duration >= .16) break;
      }
      if (mirrored.action !== action) throw Error('Missed cursor action ' + action);
      const spin = action === 'purr360' || action === 'spinFall' ? samplePose(action,0,mirrored.t*actions[action].duration).root.yaw : 0;
      checkHeading(before + spin);
    }
    const expectHeading = async (dx, dy) => {
      const angle = Math.atan2(dx, dy);
      const aligned = () => mirrored?.stretch === 1 && Math.cos(mirrored.root.yaw - angle) > .998;
      for (let i=0; i<60 && !aligned(); i++) await frame();
      if (!aligned()) throw Error(`Drag (${dx}, ${dy}) expected yaw ${angle}, got ${mirrored?.root.yaw}`);
      // Even with the correct yaw, placing the body on the wrong side makes the paws reach past the item.
      if (dy === 0) {
        const { width, height } = overlay;
        const { data } = overlay.getContext('2d').getImageData(0, 0, width, height);
        let offset = 0;
        for (let i=0; i<data.length; i+=4) offset += (i/4 % width + .5 - width/2)*data[i+3];
        if (offset*dx >= 0) throw Error('Cooper should stay behind the item on a horizontal drag');
      }
    };
    for (const [mode, lastButton, followUp] of [['beside', 2, 'pawRight'], ['replace', 0, 'pawLeft']]) {
      cursor.configure({ mode });
      let clientX = 552, clientY = 220;
      // A burst during lift must land, chain queued swats faster than 1x, and cap backlog at 3.
      hits.length = 0;
      const click = button => {
        for (const type of ['pointerdown', 'pointerup']) {
          observe(new PointerEvent(type, { ...mouse, clientX, clientY, button }), 'pawLeft');
        }
      };
      const burstStart = performance.now();
      click(0);
      await frame();
      await frame();
      const lift = mirrored.t;
      for (const button of [0, 0, 1, 0, lastButton]) click(button);
      await frame();
      if (mirrored.t <= lift) throw Error('Fast clicks rewound the paw lift in ' + mode);
      let recovery = 0;
      const deadline = performance.now() + 2000;
      while (overlay.dataset.clip !== 'idle' && performance.now() < deadline) {
        if (mirrored.action === followUp) recovery = Math.max(recovery, mirrored.t);
        await frame();
      }
      const burstMs = performance.now() - burstStart;
      const expectedHits = ['pawLeft', 'pawLeft', 'pawLeft', followUp].join();
      if (overlay.dataset.clip !== 'idle' || recovery < .72 || hits.join() !== expectedHits) {
        throw Error('Incomplete cursor burst in ' + mode + ': ' + recovery + ' / ' + hits);
      }
      const avgBurstSwatMs = burstMs / 4;
      if (avgBurstSwatMs >= 240) {
        throw Error('Rapid chained clicks stayed slow in ' + mode + ': ' + Math.round(avgBurstSwatMs) + ' ms/swat');
      }
      const move = (dx, dy, clip = 'run') => {
        clientX += dx;
        clientY += dy;
        observe(new PointerEvent('pointermove', { ...mouse, clientX, clientY, buttons: 1 }), clip);
      };
      observe(new PointerEvent('pointerdown', { ...mouse, clientX, clientY, buttons: 1 }), 'pawLeft');
      cursor.command('pawBoth');
      hits.length = 0;
      // Reverse without releasing and cross the edge where the idle cursor swaps sides.
      for (const [dx, dy] of [[64,0], [-64,0], [0,-40], [0,40], [30,30], [-30,-30], [30,-30], [-30,30]]) {
        move(dx, dy);
        await expectHeading(dx, dy);
      }
      move(1, 0, 'stretch');
      await new Promise(resolve => setTimeout(resolve, 600));
      await expectHeading(-30, 30);
      move(1, 0);
      await expectHeading(2, 0);
      // Follow a sustained drag for more than two strides, including a reversal.
      const steps = [];
      let maxFrontReach = 0;
      for (let i=0; i<56; i++) {
        move(-2, 0);
        await frame();
        if (mirrored.action === 'run' && Math.sin(mirrored.root.yaw) < -.999) {
          const solved = solve(mirrored);
          steps.push(solved);
          for (const leg of [0, 2]) {
            const side = leg === 0 ? 1 : -1;
            const t = mirrored.legs[leg].target;
            maxFrontReach = Math.max(maxFrontReach, Math.hypot(
              t[0] - (mirrored.chest[0] + side*.403),
              t[1] - (mirrored.chest[1] - .06),
              t[2] - mirrored.chest[2],
            ));
          }
        }
      }
      if (steps.length < 12 || steps.some(p => p.legs[0].step < .5 || p.legs[2].step < .5) ||
          [0, 2].some(i => spread(steps.map(p => p.legs[i].step)) > .02) ||
          steps.some(p => airborne(p.legs[1]) && airborne(p.legs[3])) ||
          maxFrontReach > 1.25 ||
          [1, 3].some(i => spread(steps.map(p => p.legs[i].step)) < .2) ||
          spread(steps.map(p => p.grip().x)) > .02) {
        throw Error('Dragging must keep both front paws raised, steady and compact while alternating hind legs in ' + mode);
      }
      await expectHeading(-2, 0);
      const stopped = solve(mirrored);
      if ([1, 3].some(i => airborne(stopped.legs[i]))) throw Error('Hind paws kept running after the drag stopped');
      observe(new PointerEvent('pointerup', { ...mouse, clientX, clientY }), 'idle');
      await frame();
      if (hits.length) throw Error('A queued swat survived dragging in ' + mode);
      if (Math.sin(mirrored.root.yaw) > -.998) throw Error('Drop changed heading in ' + mode);
      // Dragging resets click cadence so a single click returns to its full 1x duration.
      const singleStart = performance.now();
      click(0);
      await waitForClip(overlay, 'idle');
      const singleSwatMs = performance.now() - singleStart;
      if (singleSwatMs < 300 || avgBurstSwatMs >= singleSwatMs * .65) {
        throw Error(`Click speed did not scale in ${mode}: single ${Math.round(singleSwatMs)} ms, burst ${Math.round(avgBurstSwatMs)} ms/swat`);
      }
      // Left-clicking while moving must complete the swat while keeping steering and stride active.
      hits.length = 0;
      for (let i = 0; i < 4; i++) {
        clientX -= 8;
        document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX, clientY }));
        await frame();
      }
      const startYaw = mirrored.root.yaw;
      observe(new PointerEvent('pointerdown', { ...mouse, clientX, clientY, button: 0, buttons: 1 }), 'pawLeft');
      for (let i = 0; i < 3; i++) {
        clientX -= 8;
        clientY += 8;
        observe(new PointerEvent('pointermove', { ...mouse, clientX, clientY, buttons: 1 }), 'pawLeft');
        await frame();
      }
      if (overlay.dataset.holding) throw Error('Left-click while moving triggered drag in ' + mode);
      document.body.dispatchEvent(new PointerEvent('pointerup', { ...mouse, clientX, clientY, button: 0 }));
      let moveRecovery = 0;
      let turnedWhileSwatting = false;
      const moveDeadline = performance.now() + 2000;
      while (mirrored.action === 'pawLeft' && performance.now() < moveDeadline) {
        moveRecovery = Math.max(moveRecovery, mirrored.t);
        if (Math.abs(Math.atan2(Math.sin(mirrored.root.yaw - startYaw), Math.cos(mirrored.root.yaw - startYaw))) > .15) {
          turnedWhileSwatting = true;
        }
        clientX -= 3;
        clientY += 5;
        document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX, clientY }));
        await frame();
      }
      if (moveRecovery < .72 || !turnedWhileSwatting || hits.join() !== 'pawLeft' || !['walk', 'run'].includes(overlay.dataset.clip)) {
        throw Error(`Left-click while moving failed in ${mode}: ${moveRecovery} / turn=${turnedWhileSwatting} / ${hits} / ${overlay.dataset.clip}`);
      }
      await waitForClip(overlay, 'idle');
    }
    // Verify smooth 180-degree U-turn without heading oscillation.
    cursor.configure({ mode: 'replace' });
    let ux = 180, uy = 240;
    document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: ux, clientY: uy }));
    await waitForClip(overlay, 'idle');
    await new Promise(resolve => setTimeout(resolve, 520));
    for (let i = 0; i < 18; i++) {
      ux += 10;
      document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: ux, clientY: uy }));
      await frame();
    }
    if (Math.sin(mirrored.root.yaw) < .92) throw Error('Cursor did not face right before U-turn');
    let prevYaw = mirrored.root.yaw, prevSign = 0, reversals = 0;
    for (let i = 0; i < 28; i++) {
      ux -= 10;
      document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: ux, clientY: uy }));
      await frame();
      const dyaw = Math.atan2(Math.sin(mirrored.root.yaw - prevYaw), Math.cos(mirrored.root.yaw - prevYaw));
      if (Math.abs(dyaw) > .03) {
        if (prevSign && Math.sign(dyaw) !== prevSign) reversals++;
        prevSign = Math.sign(dyaw);
      }
      prevYaw = mirrored.root.yaw;
    }
    if (Math.sin(mirrored.root.yaw) > -.92 || reversals > 0) {
      throw Error(`U-turn failed or oscillated: sin=${Math.sin(mirrored.root.yaw).toFixed(2)}, reversals=${reversals}`);
    }
    await waitForClip(overlay, 'idle');
    observe(new PointerEvent('pointerdown', { ...mouse, ctrlKey: true }), 'pawRight');
    // Starting a native drag cancels pointer events. The browser must retain ownership of the drop.
    observe(new DragEvent('dragstart', mouse), 'pawRight');
    document.body.dispatchEvent(new PointerEvent('pointercancel', mouse));
    observe(new DragEvent('dragover', { ...mouse, clientX: 550 }), 'run');
    await expectHeading(-86, 0);
    observe(new DragEvent('dragover', mouse), 'run');
    await expectHeading(86, 0);
    if (!overlay.dataset.holding) throw Error('Native drag did not keep the paws extended');
    observe(new DragEvent('drop', mouse), 'idle');
    if (overlay.dataset.holding) throw Error('Cooper is still holding after drop');
    cursor.command('sit');
    await frame();
    cursor.command('lieDown');
    for (let i=0; i<8 && mirrored.action !== 'lieDown'; i++) await frame();
    if (mirrored.action !== 'lieDown' || mirrored.t < .39) throw Error('A seated cat should lie down without standing first');
    // Verify three-gear speed progression: walk -> run -> faster running (stretched stride + airborne overdrive lift).
    cursor.configure({ mode: 'replace' });
    let sx = 80, sy = 200;
    document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: sx, clientY: sy }));
    await waitForClip(overlay, 'idle');
    await new Promise(resolve => setTimeout(resolve, 520));
    let sawWalk = false;
    for (let i = 0; i < 16; i++) {
      sx += 2.5;
      document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: sx, clientY: sy }));
      await frame();
      await frame();
      if (overlay.dataset.clip === 'walk') sawWalk = true;
    }
    let sawRun = false, maxSprintLift = 0, maxLegSpan = 0;
    for (let i = 0; i < 24; i++) {
      sx += 18;
      if (sx > 600) sx = 60;
      document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: sx, clientY: sy }));
      await frame();
      if (overlay.dataset.clip === 'run') {
        sawRun = true;
        maxSprintLift = Math.max(maxSprintLift, mirrored.root.lift);
        maxLegSpan = Math.max(maxLegSpan, Math.abs(mirrored.legs[0].target[2] - mirrored.legs[1].target[2]));
      }
    }
    // Base run pose front-to-back max leg span without stride stretch is ~2.70; overdrive stretches it and adds airborne lift.
    if (!sawWalk || !sawRun || maxSprintLift < .06 || maxLegSpan < 2.95) {
      throw Error('Speed progression failed: ' + JSON.stringify({ sawWalk, sawRun, maxSprintLift, maxLegSpan }));
    }
    // Leaving the browser window or blurring should keep Cooper right in place (without the gold point)
    // instead of hiding him or making him jump back to the preview position.
    cursor.configure({ mode: 'replace' });
    document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: 636, clientY: 476 }));
    cursor.command('idle');
    await frame();
    const beforeExit = overlay.getBoundingClientRect();
    document.body.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', clientX: 640, clientY: 476 }));
    await frame();
    const afterExit = overlay.getBoundingClientRect();
    if (overlay.hidden || mirrored === null || centerAlpha() || document.querySelector('[data-cooper-cursor-active]') ||
        Math.abs(afterExit.x - beforeExit.x) > 1 || Math.abs(afterExit.y - beforeExit.y) > 1) {
      throw Error('Cooper hid or jumped back when the pointer left the browser: ' + JSON.stringify({
        hidden: overlay.hidden, mirrored: !!mirrored, alpha: centerAlpha(),
        active: !!document.querySelector('[data-cooper-cursor-active]'), beforeExit, afterExit,
      }));
    }
    window.dispatchEvent(new Event('blur'));
    await frame();
    if (overlay.hidden || mirrored === null || centerAlpha()) {
      throw Error('Cooper hid or jumped back on window blur');
    }
    document.body.dispatchEvent(new PointerEvent('pointermove', { ...mouse, clientX: 636, clientY: 476 }));
    await frame();
    if (overlay.hidden || !centerAlpha() || !document.querySelector('[data-cooper-cursor-active]')) {
      throw Error('Cooper did not restore the cursor point on re-entry');
    }
    // Verify browser Top Layer support above native <dialog>.showModal() and [popover] overlays.
    if (typeof overlay.showPopover === 'function') {
      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'width:240px;height:140px;background:#fff;border:0;padding:16px';
      const modalBtn = document.createElement('button');
      modalBtn.textContent = 'Modal action';
      const modalInput = document.createElement('input');
      dialog.append(modalBtn, modalInput);
      document.body.append(dialog);
      dialog.showModal();
      await frame();
      const btnRect = modalBtn.getBoundingClientRect();
      const mx = Math.round(btnRect.left + btnRect.width / 2);
      const my = Math.round(btnRect.top + btnRect.height / 2);
      modalBtn.dispatchEvent(new PointerEvent('pointermove', { ...mouse, bubbles: true, clientX: mx, clientY: my }));
      await frame();
      const modalBounds = overlay.getBoundingClientRect();
      if (overlay.hidden || !overlay.matches(':popover-open') ||
          Math.abs(modalBounds.x + modalBounds.width / 2 - mx) > 1 ||
          Math.abs(modalBounds.y + modalBounds.height / 2 - my) > 1) {
        throw Error('Cooper did not stay active in the Top Layer over a native <dialog>.showModal()');
      }
      modalInput.dispatchEvent(new PointerEvent('pointermove', { ...mouse, bubbles: true, clientX: mx, clientY: my }));
      await frame();
      if (!overlay.hidden || overlay.matches(':popover-open')) {
        throw Error('Cooper did not yield to an <input> inside a native <dialog>');
      }
      dialog.close();
      dialog.remove();
      const pop = document.createElement('div');
      pop.popover = 'manual';
      pop.style.cssText = 'position:fixed;inset:80px auto auto 80px;width:160px;height:80px;background:#fff';
      document.body.append(pop);
      pop.showPopover();
      pop.dispatchEvent(new PointerEvent('pointermove', { ...mouse, bubbles: true, clientX: 140, clientY: 110 }));
      await frame();
      if (overlay.hidden || !overlay.matches(':popover-open')) {
        throw Error('Cooper did not stay active in the Top Layer over a [popover]');
      }
      pop.hidePopover();
      pop.remove();
    }
    document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    document.body.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', clientX: 636, clientY: 476 }));
    if (!overlay.hidden || mirrored !== null || document.querySelector('[data-cooper-cursor-active]')) throw Error('Touch kept a mouse cursor');
    cursor.destroy();
    document.body.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }));
    if (overlay.isConnected || document.querySelector('[data-cooper-cursor-active]')) throw Error('Cursor unmount failed');
    canvas.width = 960;
    canvas.height = 570;
    ctx.fillStyle = '#d8e5f0';
    ctx.fillRect(0,0,960,570);
    const poses = [['idle',1,.19],['walk',2,.26],['meow',0,.51],['pawBoth',7,.16],['stretch',2,1.2],['sleep',0,.3]];
    poses.forEach(([action,direction,time],i) => drawCooper(ctx, { action,direction,time,
      size: 317, x: (i%3+.5)*320, y: (Math.floor(i/3)+.5)*285, shadow: true }));
    const gallery = canvas.toDataURL().split(',')[1];
    canvas.width = 888;
    canvas.height = 392;
    ctx.fillStyle = '#d8e5f0';
    ctx.fillRect(0,0,888,392);
    for (const i of [0,1]) drawCooper(ctx, { action: 'walk', direction: 2, time: .12, bones: !!i,
      x: 222 + 444*i, y: 207, size: 539, shadow: true });
    return { count, jointCount, minPadding, failures, gallery, bones: canvas.toDataURL().split(',')[1] };
  },source);
  console.log('Checked',result.count,'Canvas samples and',result.jointCount,'joint positions. Minimum transparent padding',result.minPadding);
  assert.equal(result.count,3568);
  assert.deepEqual(result.failures.slice(0,12), []);
  await writeFile(folder+'cooper-canvas.png',Buffer.from(result.gallery,'base64'));
  await writeFile(folder+'cooper-canvas-rig.png',Buffer.from(result.bones,'base64'));
} finally {
  await browser.close();
}
