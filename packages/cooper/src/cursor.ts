import { drawCooper } from './canvas/draw.js';
import { ellipse, fill, gold, ink, paper } from './canvas/ink.js';
import { actions, blendPose, clamp, mix, mixAngle, samplePose, smooth, type Action, type PetPose } from './canvas/motion.js';
import type { Coat } from './canvas/rig.js';
import { ShakeDetector } from './gestures.js';
import styles from './cursor.css?inline';

export type CursorMode = 'replace' | 'beside';

export interface CursorOptions {
  /** Replace the pointer with a gold point or keep it visible beside Cooper. */
  mode?: CursorMode;
  /** Width of the drawing cell in CSS pixels. Defaults to 72. */
  size?: number;
  coat?: Coat;
  bones?: boolean;
  /** Use the native pointer when motion is reduced. Defaults to the system preference. */
  reducedMotion?: boolean;
}

const native = [
  'input', 'textarea', 'select', '[contenteditable]', '[role="textbox"]', ':disabled',
  '[aria-disabled="true"]', 'iframe', 'dialog', '[popover]', 'video[controls]', '.cooper-pet',
  '[data-cooper-cursor="native"]',
].join(',');
const inactive = { command() {}, configure() {}, destroy() {} };
const free = new Set<Action>(['idle', 'walk', 'run', 'sit']);
const pointerClearance = 12;

/** Attach one passive, mouse-only cursor to the current document. */
export function mountCooperCursor(options: CursorOptions = {}) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return inactive;
  const ctx = context;
  canvas.className = 'cooper-cursor';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  document.body.append(canvas);
  // A host's content security policy can block inline styles. Never cover its controls.
  if (getComputedStyle(canvas).pointerEvents !== 'none') {
    canvas.remove();
    style.remove();
    return inactive;
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const shake = new ShakeDetector();
  const events = new AbortController();
  const passive = { capture: true, passive: true, signal: events.signal };
  let target: Element | null = null;
  let beside = options.mode === 'beside';
  let size = 0, extent = 0, ratio = 0, x = 0, y = 0;
  let offsetX = 0, offsetY = 0;
  let raf = 0, previous = 0, lastMove = 0, lastPaint = 0;
  let heading = 0, angle = 0, running = false, clickable = false;
  let clip: Action = 'idle', elapsed = 0, reverse = false;
  let pose: PetPose | undefined, from: PetPose | undefined;
  const resting = () => clip === 'sleep' || clip === 'lieDown';

  function resize() {
    const next = Math.round(clamp(options.size || 72, 32, 256));
    const half = next + (beside ? pointerClearance : 0);
    if (extent === half && size === next && ratio === window.devicePixelRatio) return;
    size = next;
    extent = half;
    ratio = window.devicePixelRatio || 1;
    canvas.style.width = canvas.style.height = extent*2 + 'px';
    canvas.width = canvas.height = Math.round(extent*2*ratio);
    ctx.setTransform(ratio, 0, 0, ratio, extent*ratio, extent*ratio);
    lastPaint = 0;
    offsetX = offsetY = 0;
  }

  function show(action: Action, restart = false) {
    if (clip === action && !restart) return;
    from = pose;
    elapsed = 0;
    clip = action;
    canvas.dataset.clip = clip;
  }

  function command(action: Action) {
    if (!target) return;
    reverse = false;
    lastMove = performance.now();
    show(action, true);
  }

  function paint(now: number) {
    if (!target?.isConnected || document.hidden) return hide();
    raf = requestAnimationFrame(paint);
    const dt = clamp((now-previous)/1000, 0, .05);
    previous = now;
    elapsed += dt;
    const still = (now-lastMove)/1000;
    const duration = actions[clip].duration;
    if (free.has(clip)) {
      if (still > 3.2) show('lieDown');
      else if (still > 1.35) show('sit');
      else if (still > .13 && clip !== 'sit') show('idle');
    } else if (clip !== 'sleep' && elapsed >= (clip === 'loading' ? 4 : duration)) {
      show(clip === 'lieDown' ? 'sleep' : 'idle');
    }

    // The hotspot moves at pointer-event speed. Limit the more expensive rig pass at rest.
    if (ratio !== window.devicePixelRatio) resize();
    const gap = size*.39 + (beside ? pointerClearance : 0);
    const side = x > innerWidth-extent ? -gap : gap;
    const vertical = y > innerHeight-extent ? -gap : gap;
    const turn = 1-Math.exp(-16*dt);
    offsetX = mix(offsetX || side, side, turn);
    offsetY = mix(offsetY || vertical, vertical, turn);
    const moving = clip === 'walk' || clip === 'run';
    const restingAngle = clip === 'idle' ? -Math.sign(side)*Math.PI/4 : 0;
    heading = mixAngle(heading, moving ? angle : restingAngle, turn);
    const interval = clip === 'sleep' ? 80 : clip === 'idle' || clip === 'sit' ? 50 : 16;
    if (elapsed > .25 && now-lastPaint < interval) return;
    lastPaint = now;
    const time = reverse && clip === 'roll' ? actions.roll.duration-elapsed : elapsed;
    const sample = samplePose(clip, heading*4/Math.PI, time);
    const blend = smooth(elapsed, 0, clip.startsWith('paw') ? .065 : .14);
    pose = from && blend < 1 ? blendPose(from, sample, blend) : sample;
    ctx.clearRect(-extent, -extent, extent*2, extent*2);
    drawCooper(ctx, { x: offsetX, y: offsetY, size, pose, coat: options.coat, bones: options.bones });
    if (beside) return;
    // Center the small, high-contrast point on the browser's exact hit coordinates.
    const radius = clickable ? 6.5 : 5;
    fill(ctx, ellipse(0, 0, radius), paper);
    fill(ctx, ellipse(0, 0, radius-1.2), ink);
    fill(ctx, ellipse(0, 0, radius-2.8), gold);
  }

  function hide() {
    if (!target) return;
    if (!beside) target.removeAttribute('data-cooper-cursor-active');
    target = null;
    canvas.hidden = true;
    cancelAnimationFrame(raf);
    shake.reset();
  }

  function track(node: EventTarget | null, clientX: number, clientY: number) {
    if (!(node instanceof Element) || document.hidden || contrast.matches ||
        node.closest(native) ||
        (options.reducedMotion ?? motion.matches) || document.pointerLockElement || document.fullscreenElement) {
      hide();
      return;
    }
    const now = performance.now();
    const first = !target;
    if (target !== node) {
      if (!beside) target?.removeAttribute('data-cooper-cursor-active');
      const cursor = getComputedStyle(node).cursor;
      if (!['auto', 'default', 'pointer'].includes(cursor)) return hide();
      clickable = cursor === 'pointer' || !!node.closest('a[href], button, [role="button"]');
      target = node;
      if (!beside) target.setAttribute('data-cooper-cursor-active', '');
    }
    const dx = clientX-x, dy = clientY-y;
    x = clientX;
    y = clientY;
    canvas.style.transform = `translate3d(${x-extent}px, ${y-extent}px, 0)`;
    if (first) {
      pose = undefined;
      offsetX = offsetY = 0;
      heading = x > innerWidth-extent ? Math.PI/4 : -Math.PI/4;
      lastMove = previous = now;
      show('idle', true);
      paint(now);
      canvas.hidden = false;
    } else if (dx || dy) {
      angle = Math.atan2(dx, dy);
      running = Math.hypot(dx, dy)*1000/Math.max(8, now-lastMove) > (running ? 420 : 640);
      lastMove = now;
      const gesture = shake.add({ x, y, time: now });
      if (gesture) command(gesture);
      else if (resting()) command('wake');
      else if (free.has(clip)) show(running ? 'run' : 'walk');
    }
  }

  function pointer(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return hide();
    track(event.target, event.clientX, event.clientY);
    if (event.type === 'pointerdown') {
      if (event.button === 1) command('pawBoth');
      else if (event.button === 2 || event.ctrlKey) command('pawRight');
      else if (event.button === 0) command('pawLeft');
    }
  }

  function retarget() {
    if (target) track(document.elementFromPoint(x, y), x, y);
  }

  resize();
  window.addEventListener('pointermove', pointer, passive);
  window.addEventListener('pointerdown', pointer, passive);
  // Layout changes can fire pointerover at an old mouse position after touch or Tab.
  // Only a mouse move or press should bring a hidden cursor back.
  window.addEventListener('pointerover', event => { if (target) pointer(event); }, passive);
  window.addEventListener('pointerout', event => { if (!event.relatedTarget) hide(); }, passive);
  window.addEventListener('wheel', event => {
    if (!event.ctrlKey && target && event.deltaY) {
      if (clip !== 'roll') command('roll');
      reverse = event.deltaY < 0;
    }
  }, passive);
  window.addEventListener('scroll', retarget, passive);
  window.addEventListener('resize', retarget, passive);
  window.addEventListener('pointercancel', hide, passive);
  window.addEventListener('dragstart', hide, passive);
  window.addEventListener('blur', hide, { signal: events.signal });
  window.addEventListener('keydown', event => { if (event.key === 'Tab') hide(); }, passive);
  document.addEventListener('visibilitychange', hide, passive);
  document.addEventListener('pointerlockchange', hide, passive);
  document.addEventListener('fullscreenchange', hide, passive);
  motion.addEventListener('change', retarget, passive);
  contrast.addEventListener('change', retarget, passive);
  return {
    command,
    configure(settings: CursorOptions) {
      options = { ...options, ...settings };
      const changed = beside !== (options.mode === 'beside');
      beside = options.mode === 'beside';
      if (changed) target?.toggleAttribute('data-cooper-cursor-active', !beside);
      resize();
      retarget();
      if (changed && target) {
        cancelAnimationFrame(raf);
        paint(performance.now());
      }
    },
    destroy() {
      events.abort();
      hide();
      canvas.remove();
      style.remove();
    },
  };
}
