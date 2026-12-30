import { drawPose } from './canvas/draw.js';
import { origin, span as cellSpan } from './canvas/contours.js';
import { ellipse, fill, gold, ink, paper, stroke } from './canvas/ink.js';
import { actions, blendPose, clamp, DragStride, maxRunRate, mix, mixAngle, pawContact, sampleDragPose, samplePose, smooth,
  startTime, strideDuration, type Action, type PetPose } from './canvas/motion.js';
import { pawImpact, solve, type Coat } from './canvas/rig.js';
import type { CooperAudio } from './audio.js';
import { distance, isPaw, pawFor, rest, ShakeDetector, SwatQueue, wheelAmount, WheelRoll, type Point } from './gestures.js';
import styles from './cursor.css?inline';

export type CursorMode = 'replace' | 'beside';
export const minCursorSize = 32;
export const defaultCursorSize = 144;
export const maxCursorSize = 256;

export function resolveCursorSize(size?: number) {
  return Math.round(clamp(size || defaultCursorSize, minCursorSize, maxCursorSize));
}

// The live cursor and the stationary preview share the same hotspot in CSS pixels.
export function drawCursorPoint(ctx: CanvasRenderingContext2D, clickable = false) {
  const radius = clickable ? 6.5 : 5;
  fill(ctx, ellipse(0, 0, radius), paper);
  fill(ctx, ellipse(0, 0, radius-1.2), ink);
  fill(ctx, ellipse(0, 0, radius-2.8), gold);
}

// Only the stationary preview needs a stand-in for the native pointer.
export function drawPreviewPointer(ctx: CanvasRenderingContext2D) {
  const arrow = new Path2D('M0 0 L2 16 L6 12 L9 18 L12 16 L9 10 L15 10 Z');
  ctx.lineJoin = 'round';
  stroke(ctx, arrow, paper, 2.5);
  fill(ctx, arrow, ink);
}

export interface CursorOptions {
  /** Replace the pointer with a gold point or keep it visible beside Cooper. */
  mode?: CursorMode;
  /** Width of the drawing cell in CSS pixels. Defaults to 144. */
  size?: number;
  coat?: Coat;
  bones?: boolean;
  /** Optional shared sound effects. The owner controls volume and closes the instance. */
  audio?: CooperAudio;
  /** Render the current pose into another canvas. Null when the cursor hides. */
  onPose?: (pose: PetPose | null) => void;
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
const dragDelay = 180;
const stationaryDragDistance = 28;
type Press = Point & { time: number; moving: boolean; moved: boolean; target: Element };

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
  const swats = new SwatQueue();
  const wheel = new WheelRoll();
  const drag = new DragStride();
  const events = new AbortController();
  const passive = { capture: true, passive: true, signal: events.signal };
  let target: Element | null = null;
  let beside = options.mode === 'beside';
  let size = 0, extent = 0, ratio = 0, x = 0, y = 0;
  let steerX = 0, steerY = 0;
  let offsetX = 0, offsetY = 0, placed = false;
  let press: Press | undefined, nativeDrag: Point | undefined, holding = false;
  let nap: Point | undefined, fastWake = false;
  let raf = 0, previous = 0, lastMove = 0, lastPointerMove = 0, lastPaint = 0;
  let heading = 0, angle = 0, speed = 0, running = false, clickable = false;
  let clip: Action = 'idle', elapsed = 0, transition = 0;
  let pose: PetPose | undefined, from: PetPose | undefined;
  let strike: Point | undefined;
  const resting = () => clip === 'sleep' || clip === 'lieDown';

  function resize() {
    const next = resolveCursorSize(options.size);
    const half = next + (beside ? pointerClearance : 0);
    if (extent === half && size === next && ratio === window.devicePixelRatio) return;
    size = next;
    extent = half;
    ratio = window.devicePixelRatio || 1;
    canvas.style.width = canvas.style.height = extent*2 + 'px';
    canvas.width = canvas.height = Math.round(extent*2*ratio);
    ctx.setTransform(ratio, 0, 0, ratio, extent*ratio, extent*ratio);
    lastPaint = 0;
    placed = false;
  }

  function show(action: Action, restart = false) {
    if (clip === action && !restart) return;
    if (clip === 'purr360' || clip === 'meow' || clip === 'roll') options.audio?.stop();
    options.audio?.playAction(action);
    if (action === 'lieDown' || action === 'sleep' && !resting()) nap = { x, y };
    if (action !== 'wake') fastWake = false;
    // Aim at the landing pose once. Following the paw through its lift would
    // move Cooper's whole body up and down with the swat.
    strike = action.startsWith('paw')
      ? pawImpact(solve(samplePose(action, heading*4/Math.PI, actions[action].duration*pawContact)))
      : undefined;
    if (isPaw(action)) swats.start(action);
    else if (free.has(action)) swats.clear();
    else swats.reset();
    transition = 0;
    from = pose;
    elapsed = startTime(clip, action, restart ? 0 : elapsed);
    clip = action;
    canvas.dataset.clip = clip;
  }

  function command(action: Action) {
    if (!target || holding) return;
    if (isPaw(action)) shake.reset();
    if (swats.press(clip, action)) return;
    wheel.reset();
    // Start from the visible pose, including a partially completed turn.
    angle = heading = pose?.root.yaw ?? heading;
    steerX = x;
    steerY = y;
    if (free.has(action)) lastMove = performance.now();
    show(action, true);
  }

  function advance(dt: number, now: number) {
    if (press && !holding && press.moved && now - press.time >= dragDelay) hold(press, now);
    const still = (now-lastMove)/1000;
    const duration = actions[clip].duration;
    if (holding) {
      transition += dt;
      if (still > .13) show('stretch');
      elapsed += clip === 'run' ? drag.advance(dt) : dt;
      return;
    }
    let rate = swats.speed;
    if (clip === 'roll') rate = wheel.speed;
    else if (fastWake) rate = duration/.26;
    else if (clip === 'run' && running) {
      // A pointer can move many body lengths per second. Let the stride
      // quicken with speed, but keep each bound readable at cursor size.
      const pace = strideDuration('run', speed*cellSpan/size);
      rate = clamp(Math.sqrt(pace), 1, maxRunRate);
    }
    transition += dt*(strike || clip === 'roll' ? rate : 1);
    elapsed += dt*rate;
    if (strike && swats.contact(elapsed, duration)) options.audio?.play('paw');
    if (free.has(clip)) {
      if (still > rest.lieDown) show('lieDown');
      else if (still > rest.sit) show('sit');
      else if (still > .13 && clip !== 'sit') show('idle');
    } else if (clip !== 'sleep' && elapsed >= (clip === 'loading' ? 4 : duration)) {
      if (swats.next) {
        show(swats.next.action, true);
      } else if (clip === 'roll' && wheel.continuing(now)) {
        elapsed %= duration;
        options.audio?.play('roll');
      } else if (clip === 'lieDown') show('sleep');
      else if (still < .13) show(running ? 'run' : 'walk');
      else {
        angle = heading;
        show('idle');
        lastMove = now;
      }
    }
  }

  function paint(now: number) {
    if (!target?.isConnected || document.hidden) return hide();
    raf = requestAnimationFrame(paint);
    const dt = clamp((now-previous)/1000, 0, .05);
    previous = now;
    advance(dt, now);

    // The hotspot moves at pointer-event speed. Limit the more expensive rig pass at rest.
    if (ratio !== window.devicePixelRatio) resize();
    const turn = 1-Math.exp(-(strike ? 28*swats.speed : holding ? 28 : 17)*dt);
    if (holding || clip === 'walk' || clip === 'run' || clip === 'idle') {
      heading = mixAngle(heading, angle, turn);
    }

    // The dot is anchored to the mouse. Let the body catch up behind the front
    // feet, then bring the striking paw directly over the dot on a click.
    const margin = Math.min(size*(clip === 'run' && !holding ? .48 : .42), innerWidth/2);
    if (!holding) {
      const side = x > innerWidth-extent ? -1 : 1;
      const contact = beside ? undefined : strike;
      const gap = beside ? side*(size*.35 + pointerClearance) :
        contact ? -size*contact.x/cellSpan : -size*Math.sin(heading)*.2;
      const lift = contact ? (origin + contact.y)/cellSpan : .305 + .055*Math.cos(heading);
      const vertical = y > size*.82 ? -size*lift : size*.33;
      const horizontal = clamp(gap, margin-x, innerWidth-margin-x);
      offsetX = placed ? mix(offsetX, horizontal, turn) : horizontal;
      offsetY = placed ? mix(offsetY, vertical, turn) : vertical;
      placed = true;
    }
    const interval = clip === 'sleep' ? 80 : clip === 'idle' || clip === 'sit' ? 50 : 0;
    if (interval && elapsed > .25 && now-lastPaint < interval) return;
    lastPaint = now;
    const time = clip === 'roll' ? wheel.time(elapsed, actions.roll.duration) : elapsed;
    const direction = heading*4/Math.PI;
    const sample = holding ? sampleDragPose(direction, elapsed, clip === 'run')
      : samplePose(clip, direction, time);
    const blend = smooth(transition, 0, strike || clip === 'roll' ? .065 : holding || clip === 'run' ? .08 : .14);
    pose = from && blend < 1 ? blendPose(from, sample, blend) : sample;
    const rig = solve(pose);
    if (holding) {
      // Pivot around the extended front paws. When Cooper faces away, leave
      // room for the grab point to clear the projected head.
      const grip = rig.grip();
      const scale = size/cellSpan;
      const forward = Math.cos(rig.yaw);
      const clearance = (beside ? pointerClearance : 0) + size*.28*Math.max(0, -forward)**4;
      const gap = -grip.x*scale - Math.sin(rig.yaw)*clearance;
      const lift = -(origin + grip.y)*scale - forward*clearance;
      const inset = Math.min(size*.35, innerHeight/2);
      offsetX = mix(offsetX, clamp(gap, margin-x, innerWidth-margin-x), blend);
      offsetY = mix(offsetY, clamp(lift, inset-y, innerHeight-inset-y), blend);
      placed = true;
    }
    ctx.clearRect(-extent, -extent, extent*2, extent*2);
    drawPose(ctx, rig, { x: offsetX, y: offsetY, size, shadow: true, coat: options.coat, bones: options.bones });
    options.onPose?.(pose);
    if (beside) return;
    // Center the small, high-contrast point on the browser's exact hit coordinates.
    drawCursorPoint(ctx, clickable);
  }

  function hide() {
    press = undefined;
    holding = false;
    lastPointerMove = 0;
    delete canvas.dataset.holding;
    if (!target) return;
    if (!beside) target.removeAttribute('data-cooper-cursor-active');
    target = null;
    canvas.hidden = true;
    cancelAnimationFrame(raf);
    swats.reset();
    shake.reset();
    options.audio?.stop();
    options.onPose?.(null);
  }

  function hold(anchor: Point, now: number) {
    const start = !holding;
    if (start) {
      holding = true;
      canvas.dataset.holding = 'true';
      swats.reset();
      shake.reset();
      wheel.reset();
    }
    // Accumulate small movements so a slow drag can turn, but jitter at rest cannot.
    const dx = x-anchor.x, dy = y-anchor.y;
    const travel = Math.hypot(dx, dy);
    if (travel >= 2) {
      angle = Math.atan2(dx, dy);
      anchor.x = x;
      anchor.y = y;
      if (start || clip !== 'run') drag.reset();
      drag.move(travel*cellSpan/size);
      lastMove = now;
      show('run');
    } else if (start) show('stretch');
    if (start) options.audio?.play('yarn');
  }

  function release() {
    press = undefined;
    nativeDrag = undefined;
    if (!holding) return;
    holding = false;
    delete canvas.dataset.holding;
    command('idle');
  }

  function track(node: EventTarget | null, clientX: number, clientY: number, time = performance.now()) {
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
    const moved = clientX !== x || clientY !== y;
    x = clientX;
    y = clientY;
    canvas.style.transform = `translate3d(${x-extent}px, ${y-extent}px, 0)`;
    if (first) {
      pose = undefined;
      placed = false;
      if (!nativeDrag) angle = heading;
      steerX = x;
      steerY = y;
      speed = 0;
      running = false;
      shake.add({ x, y, time });
      lastMove = previous = now;
      lastPointerMove = 0;
      show('idle', true);
      paint(now);
      canvas.hidden = false;
    }
    // A native drag can resume with a new target immediately after pointercancel.
    if (nativeDrag) return hold(nativeDrag, now);
    if (!first && moved) {
      const point = { x, y, time };
      if (press) {
        const dragTravel = distance(press, point);
        if (dragTravel > 5) press.moved = true;
        if (holding || (press.moved && (
          !!press.target.closest('[data-dragging]') ||
          now - press.time >= dragDelay ||
          (!press.moving && dragTravel >= stationaryDragDistance)
        ))) return hold(press, now);
      }
      if (resting() && nap && distance(point, nap) < 5) return;
      // A one-pixel hover shift should not turn a swat. Accumulate slow
      // movement while the hit point follows the mouse on every event.
      const dx = x-steerX, dy = y-steerY;
      const travel = Math.hypot(dx, dy);
      if (travel < 2) return;
      steerX = x;
      steerY = y;
      if (!beside) {
        const limit = size*.47;
        offsetX = clamp(offsetX - dx, -limit, limit);
        offsetY = clamp(offsetY - dy, -limit, limit);
      }
      angle = Math.atan2(dx, dy);
      const ms = Math.max(4, now-lastMove);
      const velocity = travel*1000/ms;
      speed = ms > 130 ? velocity : mix(speed, velocity, 1-Math.exp(-ms/46));
      running = speed > (running ? 420 : 640);
      lastMove = lastPointerMove = now;
      const gesture = shake.add(point);
      if (gesture && clip !== 'spinFall') command(gesture);
      else if (resting() || clip === 'wake') {
        if (resting()) command('wake');
        if (nap && distance(nap, point) > 26) fastWake = true;
      } else if (free.has(clip)) show(running ? 'run' : 'walk');
    }
  }

  function pointer(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return hide();
    if (event.type === 'pointermove' && !(event.buttons & 1)) release();
    const moving = !!target && lastPointerMove > 0 && performance.now() - lastPointerMove < 130;
    track(event.target, event.clientX, event.clientY, event.timeStamp);
    if (!target || event.type !== 'pointerdown' || event.button > 2) return;
    options.audio?.unlock();
    press = event.button === 0 && !event.ctrlKey
      ? { x, y, time: performance.now(), moving, moved: false, target }
      : undefined;
    command(pawFor(event));
  }

  function key(event: KeyboardEvent) {
    if (event.key === 'Tab') return hide();
    if (!target || holding || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
        event.target instanceof Element && event.target.closest(native)) return;
    if ([event.key, event.code].some(key => /Volume(Up|Down|Mute)$/.test(key))) {
      options.audio?.unlock();
      command('meow');
    }
  }

  function retarget() {
    if (target) track(document.elementFromPoint(x, y), x, y);
  }

  resize();
  window.addEventListener('pointermove', pointer, passive);
  window.addEventListener('pointerdown', pointer, passive);
  window.addEventListener('pointerup', release, passive);
  // Layout changes can fire pointerover at an old mouse position after touch or Tab.
  // Only a mouse move or press should bring a hidden cursor back.
  window.addEventListener('pointerover', event => { if (target) pointer(event); }, passive);
  window.addEventListener('pointerout', event => { if (!event.relatedTarget) hide(); }, passive);
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || !target || holding) return;
    const amount = wheelAmount(event, innerHeight);
    if (!amount) return;
    if (clip !== 'roll') command('roll');
    elapsed = wheel.push(amount, elapsed, actions.roll.duration);
  }, passive);
  window.addEventListener('scroll', retarget, passive);
  window.addEventListener('resize', retarget, passive);
  window.addEventListener('pointercancel', hide, passive);
  // Native drag and drop cancels the pointer stream. Observe its replacement
  // events without capturing the pointer or changing which drops are allowed.
  window.addEventListener('dragstart', () => { nativeDrag = target ? press ?? { x, y } : undefined; }, passive);
  window.addEventListener('dragover', event => {
    if (!nativeDrag) return;
    track(event.target, event.clientX, event.clientY);
  }, passive);
  window.addEventListener('dragend', release, passive);
  window.addEventListener('drop', release, passive);
  window.addEventListener('blur', () => { nativeDrag = undefined; hide(); }, { signal: events.signal });
  window.addEventListener('keydown', key, { passive: true, signal: events.signal });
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
