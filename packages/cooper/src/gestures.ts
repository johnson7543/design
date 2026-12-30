import { actions, clamp, mix, pawContact, type Action } from './canvas/motion.js';

export type Point = { x: number; y: number };
type Sample = Point & { time: number };
export type Paw = 'pawLeft' | 'pawRight' | 'pawBoth';
type Shake = 'purr360' | 'spinFall';

// Shared timing for the app cursor and the dedicated canvas, in seconds.
export const rest = { sit: 1, lieDown: 2.2 };
export const maxSwatRate = 2.2;
const swatChainStart = .1;
const swatChainAfter = pawContact + .08;
const maxSwatQueue = 3;
export const isPaw = (action: Action | 'yarn'): action is Paw =>
  action === 'pawLeft' || action === 'pawRight' || action === 'pawBoth';
export const pawFor = (event: PointerEvent): Paw =>
  event.button === 1 ? 'pawBoth' : event.button === 2 || event.ctrlKey ? 'pawRight' : 'pawLeft';

export interface SwatStep {
  hit?: { action: Paw; toy: boolean };
  chained: boolean;
  finished: boolean;
}

/**
 * Layer paw swats over locomotion, chaining queued clicks right after contact
 * and scaling playback speed to match clicking cadence.
 */
export class SwatQueue {
  active?: { action: Paw; toy: boolean };
  elapsed = 0;
  chained = false;
  moving = 0;
  private queue: { action: Paw; toy: boolean }[] = [];
  private landed = false;
  private lastClick?: number;
  private cadence = 0;
  private pace = 1;

  private updatePace() {
    if (!this.active) {
      this.pace = 1;
      return;
    }
    const duration = actions[this.active.action].duration;
    const chainedSpan = (swatChainAfter - swatChainStart) * duration;
    const fromCadence = this.cadence
      ? this.queue.length
        ? Math.max(1.7, chainedSpan / this.cadence)
        : duration * .75 / this.cadence
      : this.queue.length ? 1.7 : 1;
    this.pace = clamp(fromCadence, 1, maxSwatRate);
  }

  private record(now: number) {
    if (this.lastClick !== undefined) {
      const gap = (now - this.lastClick) / 1000;
      if (gap > .65) this.cadence = 0;
      else {
        const clamped = Math.max(.06, gap);
        this.cadence = this.cadence ? mix(this.cadence, clamped, 1 - Math.exp(-clamped / .12)) : clamped;
      }
    }
    this.lastClick = now;
  }

  /** Record a paw input. Starts immediately or queues up to 3 follow-ups. */
  press(action: Action | 'yarn', toy = false, now = performance.now()) {
    if (!isPaw(action)) return false;
    this.record(now);
    if (!this.active) {
      this.active = { action, toy };
      this.elapsed = 0;
      this.chained = false;
      this.landed = false;
      this.queue.length = 0;
      this.updatePace();
      return true;
    }
    if (this.queue.length < maxSwatQueue) this.queue.push({ action, toy });
    else this.queue[maxSwatQueue - 1] = { action, toy };
    this.updatePace();
    return true;
  }

  /** Advance active swat, firing contact and chaining queued swats after impact. */
  step(dt: number, isMoving: boolean): SwatStep {
    const result: SwatStep = { chained: false, finished: false };
    if (!this.active) {
      this.moving = 0;
      return result;
    }
    const target = isMoving ? 1 : 0;
    this.moving = this.elapsed === 0 && !this.chained
      ? target
      : mix(this.moving, target, 1 - Math.exp(-dt / .05));
    const duration = actions[this.active.action].duration;
    this.elapsed += dt * this.speed;
    let justHit = false;
    if (!this.landed && this.elapsed >= duration * pawContact) {
      this.landed = true;
      justHit = true;
      result.hit = this.active;
    }
    // Let the impact pose land, then chain directly into the next paw lift.
    if (this.queue.length && this.landed && !justHit && this.elapsed >= duration * swatChainAfter) {
      const next = this.queue.shift()!;
      this.active = next;
      this.elapsed = actions[next.action].duration * swatChainStart;
      this.chained = true;
      this.landed = false;
      this.updatePace();
      result.chained = true;
      return result;
    }
    if (this.elapsed >= duration) {
      this.active = undefined;
      this.elapsed = 0;
      this.chained = false;
      this.landed = false;
      this.moving = 0;
      this.pace = 1;
      result.finished = true;
    }
    return result;
  }

  /** Cancel active/queued swats while retaining recent click cadence. */
  clear() {
    this.active = undefined;
    this.elapsed = 0;
    this.chained = false;
    this.landed = false;
    this.moving = 0;
    this.queue.length = 0;
    this.pace = 1;
  }

  /** Clear pending swats and click cadence on unrelated gestures or teardown. */
  reset() {
    this.clear();
    this.lastClick = undefined;
    this.cadence = 0;
  }

  // Match click speed, and recover faster after contact (1.25x, like Cat Cursor).
  get speed() {
    if (!this.active) return 1;
    return Math.min(maxSwatRate * 1.25, this.pace * (this.landed ? 1.25 : 1));
  }
}

export function wheelAmount(event: WheelEvent, height: number) {
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  return delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
}

/** Keep the same pose when reversing mid-roll, including on a trackpad. */
export class WheelRoll {
  private last = 0;
  private reverse = false;
  speed = 1;

  reset() {
    this.last = 0;
    this.reverse = false;
    this.speed = 1;
  }

  push(amount: number, elapsed: number, duration: number) {
    const now = performance.now();
    const interval = this.last ? Math.max(16, now - this.last) : 80;
    this.speed = 1 + Math.min(1.6, Math.abs(amount) / interval * .55);
    if (this.last && this.reverse !== (amount < 0)) elapsed = Math.max(0, duration - elapsed);
    this.reverse = amount < 0;
    this.last = now;
    return elapsed;
  }

  continuing(now: number) { return this.last > 0 && now - this.last < 160; }
  time(elapsed: number, duration: number) { return this.reverse ? duration - elapsed : elapsed; }
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const delta = (to: Point, from: Point) => ({ x: to.x - from.x, y: to.y - from.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;

// A shake is a series of deliberate reversals along an axis. Measure strokes
// between extrema instead of counting pointer events, which vary by device.
export class ShakeDetector {
  private turns: Sample[] = [];
  private tip?: Sample;
  private cooldown = 0;

  reset() {
    this.turns = [];
    this.tip = undefined;
  }

  add(p: Sample): Shake | undefined {
    if (p.time < this.cooldown) return;
    if (!this.tip || p.time - this.tip.time > 460) {
      this.turns = [p];
      this.tip = p;
      return;
    }
    const start = this.turns.at(-1)!;
    const axis = delta(this.tip, start);
    const back = delta(p, this.tip);
    const length = distance(start, this.tip);
    const travel = distance(p, this.tip);
    if (length > 10 && dot(axis, back) < -.65 * length * travel) {
      if (travel < 6) return; // allow small jitter at the end of a stroke
      this.turns.push(this.tip);
      if (this.turns.length > 4) this.turns.shift();
    } else if (travel > 12 && length > 10 && dot(axis, back) < .1 * length * travel) {
      // A corner in a circular motion is not a reversal.
      this.turns = [this.tip];
    }
    this.tip = p;
    if (this.turns.length < 3) return;
    const path = [...this.turns, p];
    const lengths = this.turns.map((a, i) => distance(a, path[i+1]));
    const duration = p.time - path[0].time;
    const speed = lengths.reduce((sum, n) => sum + n, 0)*1000 / Math.max(duration, 1);
    const min = Math.min(...lengths), max = Math.max(...lengths);
    if (min < max*.25) return;
    let result: Shake | undefined;
    if (lengths.length === 4 && min >= 50 && duration <= 1000 && speed >= 1050) result = 'spinFall';
    else if (duration >= 430 && duration < 2600 && min >= 10 && max <= 200 && speed >= 40 && speed < 1050) result = 'purr360';
    if (result) {
      this.reset();
      this.cooldown = p.time + 1300;
    }
    return result;
  }
}

interface GestureHandlers {
  paused: () => boolean;
  unlock: () => void;
  onYarn: (point: Point) => boolean;
  globalKeys: boolean;
  point: (point: Point, touch: boolean) => void;
  aim: (point: Sample) => void;
  paw: (which: Paw, yarn: boolean) => void;
  roll: (amount: number) => void;
  shake: (name: Shake) => void;
  grab: (point: Sample) => void;
  drag: (point: Sample) => void;
  release: (cancel: boolean) => void;
  key: (key: string) => boolean;
}

export function bindGestures(stage: HTMLElement, handlers: GestureHandlers) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const detector = new ShakeDetector();
  const touches = new Map<number, Sample>();
  let first: Sample | undefined;
  let fingers = 0, moved = false, handled = false, holding = false;
  let yarn: number | undefined;
  let longPress = 0;

  function sample(event: PointerEvent): Sample {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, time: event.timeStamp };
  }
  function cancel() {
    window.clearTimeout(longPress);
    if (holding) handlers.release(true);
    holding = moved = handled = false;
    fingers = 0;
    yarn = first = undefined;
    touches.clear();
    detector.reset();
    delete stage.dataset.pointer;
  }
  function grab() {
    if (handlers.paused() || !first) return;
    holding = true;
    handlers.grab(first);
  }
  function down(event: PointerEvent) {
    if (handlers.paused() || event.button < 0 || event.button > 2) return;
    handlers.unlock();
    const point = sample(event);
    const touch = event.pointerType === 'touch';
    handlers.point(point, touch);
    const toy = handlers.onYarn(point);
    if (touch || toy) {
      stage.setPointerCapture(event.pointerId);
      if (touch) {
        touches.set(event.pointerId, point);
        fingers = Math.max(fingers, touches.size);
      }
      window.clearTimeout(longPress);
      if (fingers > 1) {
        if (holding) handlers.release(true);
        holding = false;
        yarn = undefined;
        detector.reset();
        return;
      }
      first = point;
      if (toy && event.button === 0 && !event.ctrlKey) {
        yarn = event.pointerId;
        longPress = window.setTimeout(grab, 215);
        return;
      }
      if (touch) {
        longPress = window.setTimeout(() => {
          if (!handlers.paused() && !moved && fingers === 1) {
            handled = true;
            handlers.paw('pawRight', false);
          }
        }, 480);
        return;
      }
    }
    event.preventDefault();
    stage.focus({ preventScroll: true });
    handlers.paw(pawFor(event), !!toy);
  }
  function move(event: PointerEvent) {
    if (handlers.paused()) return;
    const touch = event.pointerType === 'touch';
    const point = sample(event);
    handlers.point(point, touch);
    if (touch) {
      const prev = touches.get(event.pointerId);
      if (!prev || !first || handled) return;
      touches.set(event.pointerId, point);
      if (fingers >= 2) {
        if (fingers === 2 && touches.size === 2 && (moved || distance(prev, point) > 3)) {
          moved = true;
          const dx = prev.x - point.x, dy = prev.y - point.y;
          handlers.roll(Math.abs(dx) > Math.abs(dy) ? dx : dy);
        }
        return;
      }
      if (!moved && !holding && distance(point, first) < 8) return;
      moved = true;
      window.clearTimeout(longPress);
    }
    if (yarn === event.pointerId) {
      if (!holding && first && distance(first, point) > 4) {
        window.clearTimeout(longPress);
        grab();
      }
      if (holding) handlers.drag(point);
      return;
    }
    const path = event.getCoalescedEvents?.();
    for (const item of path?.length ? path : [event]) {
      const p = sample(item);
      if (touch) p.y -= 44;
      handlers.aim(p);
      const shake = detector.add(p);
      if (shake) handlers.shake(shake);
    }
  }

  function up(event: PointerEvent) {
    if (handlers.paused()) return cancel();
    window.clearTimeout(longPress);
    if (yarn === event.pointerId) {
      if (holding) handlers.release(false);
      else handlers.paw('pawLeft', true);
      holding = false;
      yarn = undefined;
      handled = true;
    }
    if (touches.delete(event.pointerId) && !moved && !handled && first) {
      handled = true;
      handlers.paw(fingers >= 3 ? 'pawBoth' : fingers === 2 ? 'pawRight' : 'pawLeft', false);
    }
    if (!touches.size) {
      first = undefined;
      fingers = 0;
      handled = moved = false;
      detector.reset();
    }
  }
  stage.addEventListener('contextmenu', e => e.preventDefault(), options);
  stage.addEventListener('pointerdown', down, options);
  stage.addEventListener('pointermove', move, options);
  stage.addEventListener('pointerup', up, options);
  stage.addEventListener('pointercancel', cancel, options);
  stage.addEventListener('pointerleave', () => {
    delete stage.dataset.pointer;
    if (!touches.size && yarn === undefined) detector.reset();
  }, options);
  stage.addEventListener('wheel', event => {
    if (handlers.paused() || event.ctrlKey || holding) return;
    event.preventDefault();
    const amount = wheelAmount(event, stage.clientHeight);
    if (amount) handlers.roll(amount);
  }, { ...options, passive: false });
  stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }, options);
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || handlers.paused() || holding) return;
    const key = e.key.toLowerCase();
    if (e.target !== stage && !(handlers.globalKeys && (key === 'l' || key === 'escape'))) return;
    if ((e.target as Element)?.closest?.('input,select,textarea')) return;
    if (e.repeat && key === 'l') return;
    handlers.unlock();
    if (handlers.key(key)) e.preventDefault();
  }, options);
  window.addEventListener('blur', cancel, options);
  return () => { cancel(); controller.abort(); };
}
