import { drawCooper } from './canvas/draw.js';
import { clamp, samplePose } from './canvas/motion.js';
import { black, type Coat } from './canvas/rig.js';

export interface WatcherOptions {
  coat?: Coat;
  bones?: boolean;
  /** Draw a ground contact shadow beneath the seated paws. Defaults to true. */
  shadow?: boolean;
  paused?: boolean;
  /** Defaults to the system prefers-reduced-motion setting. */
  reducedMotion?: boolean;
}

/**
 * Mount a seated Cooper that tracks the pointer across the page with its eyes,
 * head and shoulders. Works independently of CooperProvider / mountCooperCursor.
 */
export function mountCooperWatcher(canvas: HTMLCanvasElement, options: WatcherOptions = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { configure() {}, destroy() {} };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const original = {
    width: canvas.width, height: canvas.height,
    cssWidth: canvas.style.width, cssHeight: canvas.style.height,
  };
  let fixedWidth = false, fixedHeight = false;
  const look = { x: 0, y: 0, turn: 0, time: 0 };
  let pointer: { x: number; y: number } | null = null;
  let rect = canvas.getBoundingClientRect();
  let frame = 0, previous = performance.now();
  let events: AbortController | null = null;

  const isReduced = () => options.reducedMotion ?? motion.matches;
  const isActive = () => !options.paused && !isReduced() && !document.hidden;

  function measure() {
    rect = canvas.getBoundingClientRect();
  }

  function track(event: MouseEvent) {
    pointer = { x: event.clientX, y: event.clientY };
  }

  function reset() {
    pointer = null;
  }

  function unbind() {
    events?.abort();
    events = null;
  }

  function bind() {
    unbind();
    if (options.paused || isReduced()) return;
    events = new AbortController();
    const passive = { capture: true, passive: true, signal: events.signal };
    window.addEventListener('pointermove', track, passive);
    window.addEventListener('pointerdown', track, passive);
    window.addEventListener('dragover', track, passive);
    window.addEventListener('pointerout', event => {
      if (!event.relatedTarget && (event.clientX <= 0 || event.clientY <= 0 ||
          event.clientX >= innerWidth || event.clientY >= innerHeight)) reset();
    }, passive);
    window.addEventListener('blur', reset, passive);
    window.addEventListener('keydown', event => { if (event.key === 'Tab') reset(); }, passive);
    window.addEventListener('resize', measure, passive);
    window.addEventListener('scroll', measure, passive);
  }

  function draw(now: number, force = false) {
    if (!ctx) return;
    const width = rect.width, height = rect.height;
    if (!width || !height) return;
    const reduced = isReduced();
    const x = !reduced && pointer ? Math.tanh((pointer.x - rect.left - width/2) / (width*.55)) : 0;
    const y = !reduced && pointer ? Math.tanh((pointer.y - rect.top - height/2) / (height*.5)) : 0;
    const turning = Math.max(Math.abs(x - look.x), Math.abs(y - look.y), Math.abs(x - look.turn)) > .005;
    if (!force && !turning && now - previous < 48) return;
    const dt = options.paused || reduced ? 0 : Math.min(.05, Math.max(0, now - previous)/1000);
    previous = now;
    if (reduced) {
      look.x = look.y = look.turn = look.time = 0;
    } else {
      // The head and eyes lead the shoulders. Keep paws planted with natural sit breathing and blinks.
      const follow = 1 - Math.exp(-15*dt);
      look.x += (x - look.x)*follow;
      look.y += (y - look.y)*follow;
      look.turn += (x - look.turn)*(1 - Math.exp(-6*dt));
      look.time += dt;
    }
    const pose = samplePose('sit', .38*look.turn, look.time);
    pose.head.yaw = (.62 - .1*Math.max(0, look.y))*look.x;
    pose.head.pitch += .41*look.y - .065;
    pose.head.roll = .08*look.x + .18*pose.head.roll;
    pose.head.pos[0] += .14*look.x;
    pose.eyes.lookX = clamp(look.x * .55, -1, 1);
    pose.eyes.lookY = clamp(-look.y * .45, -1, 1);

    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      if (canvas.clientWidth !== width) {
        canvas.style.width = width + 'px';
        fixedWidth = true;
      }
      if (canvas.clientHeight !== height) {
        canvas.style.height = height + 'px';
        fixedHeight = true;
      }
    }
    ctx.clearRect(0, 0, w, h);
    drawCooper(ctx, {
      pose,
      coat: options.coat ?? black,
      bones: !!options.bones,
      shadow: options.shadow ?? true,
    });
  }

  function tick(now: number) {
    draw(now);
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (isReduced()) reset();
    bind();
    previous = performance.now();
    draw(previous, true);
    if (isActive()) frame = requestAnimationFrame(tick);
  }

  const observer = new ResizeObserver(() => {
    const { width, height } = rect;
    measure();
    if (rect.width !== width || rect.height !== height) draw(performance.now(), true);
  });
  observer.observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();

  return {
    configure(settings: WatcherOptions) {
      options = { ...options, ...settings };
      sync();
    },
    destroy() {
      cancelAnimationFrame(frame);
      unbind();
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      canvas.width = original.width;
      canvas.height = original.height;
      if (fixedWidth) canvas.style.width = original.cssWidth;
      if (fixedHeight) canvas.style.height = original.cssHeight;
    },
  };
}
