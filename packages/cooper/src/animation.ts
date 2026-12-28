import { aspect, drawCooper } from './canvas/draw.js';
import { actions, clamp, pawContact, sampleTime, type Action } from './canvas/motion.js';
import type { Coat } from './canvas/rig.js';
import { drawCursorPoint, drawPreviewPointer, type CursorMode } from './cursor.js';
import type { CooperAudio } from './audio.js';

export interface AnimationOptions {
  action?: Action;
  /** Down is 0, right is 2, up is 4 and left is 6. Fractional turns are allowed. */
  direction?: number;
  coat?: Coat;
  bones?: boolean;
  shadow?: boolean;
  /** Supply elapsed seconds to control the pose. Omit to use the player clock. */
  time?: number;
  paused?: boolean;
  reducedMotion?: boolean;
  /** Defaults to true. A non-looping animation holds its last pose. */
  loop?: boolean;
  speed?: number;
  /** Include a cursor marker in a stationary preview. */
  cursorMode?: CursorMode;
  /** Receive changes to the zero-based frame index and completion state. */
  onFrame?: (frame: number, finished: boolean) => void;
  /** Optional shared sound effects. Unlock on a user gesture before playback. */
  audio?: CooperAudio;
}

export interface CooperAnimationHandle {
  /** Jump to a frame. Playback continues unless paused. */
  seek(frame: number): void;
}

/** The stationary player used by both the standalone module and React. */
export function mountCooperAnimation(canvas: HTMLCanvasElement, options: AnimationOptions = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { configure() {}, seek() {}, destroy() {} };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const original = { width: canvas.width, height: canvas.height,
    cssWidth: canvas.style.width, cssHeight: canvas.style.height };
  let fixedWidth = false, fixedHeight = false;
  let action = options.action ?? 'idle';
  let elapsed = options.time ?? 0;
  let previous = 0, raf = 0;
  let lastFrame = -1, lastFinished = false;

  function finished() {
    return options.loop === false && elapsed >= actions[action].duration;
  }

  function paint() {
    if (!ctx) return;
    const { frames, duration, loop } = actions[action];
    const frame = clamp(Math.floor(elapsed/duration * (loop ? frames : frames-1) + 1e-7), 0, frames-1);
    const done = finished();
    if (lastFrame !== frame || lastFinished !== done) {
      lastFrame = frame;
      lastFinished = done;
      options.onFrame?.(frame, done);
    }
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      // Keep an intrinsically sized canvas from doubling every time the observer runs.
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
    const { direction, coat, bones, shadow, cursorMode } = options;
    drawCooper(ctx, { action, direction, coat, bones, shadow, time: elapsed });
    if (cursorMode) {
      ctx.save();
      if (cursorMode === 'replace') {
        ctx.translate(w/2, h*.88);
        const scale = Math.min(ratio, w/52);
        ctx.scale(scale, scale);
        drawCursorPoint(ctx);
      } else {
        ctx.translate(w*.06, h*.7);
        const scale = Math.min(ratio, w/72);
        ctx.scale(scale, scale);
        drawPreviewPointer(ctx);
      }
      ctx.restore();
    }
  }

  function step(now: number) {
    const { duration } = actions[action];
    const dt = clamp((now-previous)/1000, 0, .05) * Math.max(0, options.speed ?? 1);
    previous = now;
    const next = elapsed + dt;
    if (action.startsWith('paw') && elapsed < duration*pawContact && next >= duration*pawContact) {
      options.audio?.play('paw');
    }
    elapsed = options.loop === false ? Math.min(duration, next) : next % duration;
    if (!finished()) raf = requestAnimationFrame(step);
    paint();
  }

  function sync() {
    cancelAnimationFrame(raf);
    if (options.time !== undefined || options.paused || (options.speed ?? 1) <= 0 || finished() || document.hidden ||
        (options.reducedMotion ?? motion.matches)) return;
    previous = performance.now();
    raf = requestAnimationFrame(step);
  }

  const observer = new ResizeObserver(paint);
  observer.observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  paint();
  sync();
  return {
    configure(settings: AnimationOptions) {
      const old = options;
      options = { ...options, ...settings };
      if (action !== (options.action ?? 'idle')) {
        action = options.action ?? 'idle';
        elapsed = 0;
      }
      if (options.time !== undefined) elapsed = options.time;
      if (!old.onFrame && options.onFrame) lastFrame = -1;
      paint();
      sync();
    },
    seek(frame: number) {
      elapsed = sampleTime(action, clamp(Math.round(frame), 0, actions[action].frames-1));
      paint();
      sync();
    },
    destroy() {
      cancelAnimationFrame(raf);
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

/** Render one transparent row of equally spaced poses, including both ends of a one-shot. */
export function drawCooperStrip(canvas: HTMLCanvasElement, action: Action, direction: number, coat?: Coat) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  const { frames } = actions[action];
  const frameWidth = Math.min(256, 4*Math.floor(8192/frames/4));
  const frameHeight = Math.round(frameWidth*aspect);
  canvas.width = frameWidth*frames;
  canvas.height = frameHeight;
  for (let i=0; i<frames; i++) {
    drawCooper(ctx, { action, direction, time: sampleTime(action,i), coat,
      x: (i+.5)*frameWidth, y: frameHeight/2, size: frameWidth });
  }
  return { frameWidth, frameHeight };
}
