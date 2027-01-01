import { drawPose } from './canvas/draw.js';
import { origin, span as cellSpan } from './canvas/contours.js';
import { ellipse, fill, gold, ink, paper, stroke } from './canvas/ink.js';
import { actions, clamp, DragStride, matchGaitPhase, mix, MotionPhysics, overlayMeowPose, overlaySwatPose, pawContact,
  PoseInertializer, sampleDragPose, samplePose, smooth, startTime, type Action, type PetPose } from './canvas/motion.js';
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

const baseNative = [
  'input', 'textarea', 'select', '[contenteditable]', '[role="textbox"]', ':disabled',
  '[aria-disabled="true"]', 'iframe', 'video[controls]', '.cooper-pet',
  '[data-cooper-cursor="native"]',
];
const topLayerSelector = 'dialog[open], [popover]:popover-open';
const inactive = { command() {}, configure() {}, destroy() {} };
const free = new Set<Action>(['idle', 'walk', 'run', 'sit']);
const pointerClearance = 12;
const dragDelay = 180;
const stationaryDragDistance = 20;
const replaceLeash = 1.45;
const besideLeash = .28;
const walkOnSpeed = .9;
const walkOffSpeed = .4;
const runOnSpeed = 8.3;
const runOffSpeed = 5.85;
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
  // Promote into the browser Top Layer when supported so Cooper stays above
  // native <dialog>.showModal() modals and [popover] overlays.
  const topLayer = typeof canvas.showPopover === 'function' && typeof canvas.hidePopover === 'function';
  if (topLayer) canvas.popover = 'manual';
  const native = (topLayer ? baseNative : [...baseNative, 'dialog', '[popover]']).join(',');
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

  let promoting = false;
  let topModal: Element | null = null;
  function promoteTopLayer() {
    if (!topLayer || promoting || canvas.hidden || !canvas.isConnected) return;
    promoting = true;
    try {
      if (canvas.matches(':popover-open')) canvas.hidePopover();
      canvas.showPopover();
    } catch {
      // Fall back to z-index if the document is inactive or detached.
    } finally {
      promoting = false;
    }
  }
  function demoteTopLayer() {
    topModal = null;
    if (!topLayer || promoting) return;
    promoting = true;
    try {
      if (canvas.matches(':popover-open')) canvas.hidePopover();
    } catch {
      // Ignore invalid state if already closed or disconnected.
    } finally {
      promoting = false;
    }
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const shake = new ShakeDetector();
  const swats = new SwatQueue();
  const wheel = new WheelRoll();
  const drag = new DragStride();
  const inertial = new PoseInertializer();
  const physics = new MotionPhysics();
  const events = new AbortController();
  const passive = { capture: true, passive: true, signal: events.signal };
  let target: Element | null = null;
  let beside = options.mode === 'beside';
  let besideSide = 1;
  let size = 0, extent = 0, ratio = 0, x = 0, y = 0;
  let steerX = 0, steerY = 0;
  let offsetX = 0, offsetY = 0, pawBiasX = 0, pawBiasY = 0;
  let press: Press | undefined, nativeDrag: Point | undefined, holding = false, holdBlend = 1;
  let dragTrail: Point = { x: 0, y: 0 };
  let nap: Point | undefined, fastWake = false;
  let lastHidden: (Point & { time: number }) | undefined;
  let outside = false;
  let raf = 0, previous = 0, lastMove = 0, lastPointerMove = 0, lastPaint = 0;
  let angle = 0, stopTime = 0, runCharge = 0, clickable = false;
  let strideStretch = 1, runOverdrive = 0, leapLift = 0, wakeHop = 0;
  let meowOverlay: { elapsed: number } | undefined;
  let loadingRemaining = 0, spinAlpha = 0, spinPhase = 0;
  const ripples: Array<{ x: number; y: number; t: number; both: boolean }> = [];
  let clip: Action = 'idle', elapsed = 0;
  let pose: PetPose | undefined;
  const resting = () => clip === 'sleep' || clip === 'lieDown';
  const syncClip = () => {
    canvas.dataset.clip = meowOverlay ? 'meow' : swats.active?.action ?? clip;
  };

  function chaseTarget() {
    const scale = size / cellSpan;
    if (!beside) return { tx: steerX / scale, tz: steerY / scale, leash: replaceLeash, scale };
    if (x > innerWidth - extent) besideSide = -1;
    else if (x < innerWidth - extent - Math.max(48, size * .35)) besideSide = 1;
    return { tx: (steerX + besideSide * (size * .38 + pointerClearance)) / scale, tz: steerY / scale, leash: besideLeash, scale };
  }

  function resize() {
    const next = resolveCursorSize(options.size);
    const half = beside ? Math.ceil(next * 1.15) + pointerClearance : next;
    if (extent === half && size === next && ratio === window.devicePixelRatio) return;
    size = next;
    extent = half;
    ratio = window.devicePixelRatio || 1;
    canvas.style.width = canvas.style.height = extent*2 + 'px';
    canvas.width = canvas.height = Math.round(extent*2*ratio);
    ctx.setTransform(ratio, 0, 0, ratio, extent*ratio, extent*ratio);
    lastPaint = 0;
    if (target && !holding) {
      const { tx, tz, leash } = chaseTarget();
      physics.anchor(tx, tz, leash);
      physics.resetFeet();
    }
  }

  function show(action: Action, restart = false) {
    if (clip === action && !restart) return;
    if (clip === 'purr360' || clip === 'meow' || clip === 'roll') options.audio?.stop();
    options.audio?.playAction(action);
    if (action === 'lieDown' || action === 'sleep' && !resting()) nap = { x, y };
    if (action !== 'wake') fastWake = false;
    if (!free.has(action)) swats.reset();
    const blendDur = holding ? .08
      : clip === 'roll' && action === 'idle' ? .26
      : action === 'roll' ? .15
      : action === 'idle' ? .17
      : action === 'walk' || action === 'run' ? (clip === 'idle' ? .13 : .11)
      : .16;
    inertial.trigger(blendDur);
    elapsed = !restart && !holding && (action === 'walk' || action === 'run') && free.has(clip)
      ? matchGaitPhase(action, pose, elapsed)
      : startTime(clip, action, restart ? 0 : elapsed);
    clip = action;
    syncClip();
  }

  function command(action: Action) {
    if (!target || holding) return;
    if (isPaw(action)) {
      shake.reset();
      wheel.reset();
      const fresh = !swats.active;
      if (!free.has(clip) || clip === 'sit') {
        angle = pose?.root.yaw ?? physics.yaw;
        physics.snap(angle);
        steerX = x;
        steerY = y;
        show('idle', true);
      }
      swats.press(action);
      if (fresh) inertial.trigger(.07);
      syncClip();
      return;
    }
    if (action === 'meow' && clip !== 'spinFall') {
      wheel.reset();
      if (resting() || clip === 'wake') {
        angle = pose?.root.yaw ?? physics.yaw;
        physics.snap(angle);
        steerX = x;
        steerY = y;
        show('idle', true);
      }
      if (!meowOverlay) {
        meowOverlay = { elapsed: 0 };
        options.audio?.playAction('meow');
        inertial.trigger(.08);
      } else {
        // Re-peak a repeated meow smoothly without restarting from zero.
        meowOverlay.elapsed = Math.min(meowOverlay.elapsed, actions.meow.duration * .18);
        options.audio?.playAction('meow');
      }
      syncClip();
      return;
    }
    if (action === 'loading' && clip !== 'spinFall') {
      meowOverlay = undefined;
      loadingRemaining = 4;
      if (clip === 'walk' || clip === 'run') {
        syncClip();
        return;
      }
    } else if (!free.has(action) || action === 'idle') {
      loadingRemaining = 0;
      meowOverlay = undefined;
    }
    if (action === 'idle') swats.clear();
    else if (!free.has(action)) swats.reset();
    wheel.reset();
    // Start from the visible pose, including a partially completed turn.
    angle = pose?.root.yaw ?? physics.yaw;
    physics.snap(angle);
    steerX = x;
    steerY = y;
    const now = performance.now();
    if (!free.has(clip) || clip === 'sit') {
      const { tx, tz, leash } = chaseTarget();
      physics.anchor(tx, tz, leash);
      physics.resetFeet();
      physics.clearHistory(x, y, now);
    }
    if (free.has(action)) lastMove = now;
    show(action, true);
  }

  function advance(dt: number, now: number) {
    if (press && !holding && press.moved && now - press.time >= dragDelay) hold(press, now);
    const still = (now-lastMove)/1000;
    const duration = actions[clip].duration;
    if (holding) {
      holdBlend = Math.min(1, holdBlend + dt / .08);
      strideStretch = 1;
      runOverdrive = 0;
      leapLift *= Math.exp(-dt / .03);
      wakeHop = 0;
      meowOverlay = undefined;
      loadingRemaining = 0;
      spinAlpha *= Math.exp(-dt / .06);
      if (still > .13) {
        dragTrail = { x, y };
        show('stretch');
      }
      elapsed += clip === 'run' ? drag.advance(dt) : dt;
      physics.steer(angle, dt, 26, 17);
      return;
    }

    if (loadingRemaining > 0) {
      loadingRemaining = Math.max(0, loadingRemaining - dt);
      if (loadingRemaining === 0) syncClip();
    }
    const spinTarget = loadingRemaining > 0 || clip === 'loading' ? 1 : 0;
    spinAlpha += (spinTarget - spinAlpha) * (1 - Math.exp(-dt / .06));
    if (spinAlpha < .004) { spinAlpha = 0; spinPhase = 0; }
    else spinPhase = (spinPhase + dt / actions.loading.duration) % 1;

    if (meowOverlay) {
      meowOverlay.elapsed += dt;
      if (meowOverlay.elapsed >= actions.meow.duration || clip === 'spinFall') {
        meowOverlay = undefined;
        syncClip();
      }
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].t += dt;
      if (ripples[i].t >= .45) ripples.splice(i, 1);
    }

    const { tx, tz, leash, scale } = chaseTarget();
    const ptrVel = physics.pointerVelocity(now);
    const activeLocomotion = clip === 'idle' || clip === 'walk' || clip === 'run';
    const move = physics.pursue(tx, tz, ptrVel.vx / scale, ptrVel.vy / scale, dt, leash, !activeLocomotion);
    let targetLift = 0;

    if (activeLocomotion) {
      // Scale speed by 22-degree foreshortening so vertical and horizontal sweeps match.
      const u = move.speed * Math.hypot(Math.sin(physics.yaw), Math.cos(physics.yaw) * .72);
      stopTime = u < walkOffSpeed ? stopTime + dt : 0;
      if (clip === 'run') {
        if (u < runOffSpeed) show(u < walkOnSpeed ? 'idle' : 'walk');
      } else if (clip === 'walk') {
        if (u > runOnSpeed) {
          runCharge += dt;
          if (runCharge > .07 * (1 - smooth(u, 8.5, 13))) show('run');
        } else {
          runCharge = 0;
          if (stopTime > .05) show('idle');
        }
      } else if (u > walkOnSpeed) {
        runCharge = 0;
        show('walk');
      }
      if (u <= runOnSpeed) runCharge = 0;

      if (clip === 'walk' || clip === 'run') {
        const step = physics.stepGait(clip, elapsed, move.forward, move.mag, move.speed, physics.yaw, dt);
        elapsed = step.elapsed;
        strideStretch = step.stretch;
        runOverdrive = step.overdrive;
        targetLift = step.targetLift;
        lastMove = now;
      } else {
        strideStretch = 1;
        runOverdrive = 0;
        elapsed += dt;
      }
    } else {
      stopTime = runCharge = 0;
      strideStretch = 1;
      runOverdrive = 0;
      let rate = 1;
      if (clip === 'roll') rate = wheel.speed;
      else if (fastWake) rate = duration/.26;
      elapsed += dt*rate;
    }
    leapLift += (targetLift - leapLift) * (1 - Math.exp(-dt / .03));
    wakeHop = Math.max(0, wakeHop - dt / .3);

    if (free.has(clip)) {
      if (!swats.active && clip !== 'walk' && clip !== 'run') {
        if (still > rest.lieDown) show('lieDown');
        else if (still > rest.sit) show('sit');
      }
    } else if (clip !== 'sleep' && elapsed >= (clip === 'loading' ? 4 : duration)) {
      if (clip === 'roll' && wheel.continuing(now)) {
        elapsed %= duration;
        options.audio?.play('roll');
      } else if (clip === 'lieDown') show('sleep');
      else if (move.speed > walkOnSpeed || (now - lastPointerMove) < 130) {
        show(move.speed > runOnSpeed ? 'run' : 'walk');
      } else {
        angle = physics.yaw;
        physics.snap(angle);
        show('idle');
        lastMove = now;
      }
    }
    if (swats.active) {
      const step = swats.step(dt, clip === 'walk' || clip === 'run');
      if (step.hit) {
        options.audio?.play('paw');
        if (!beside && !outside && !press?.target.closest('[data-dragging]')) {
          ripples.push({ x, y, t: 0, both: step.hit.action === 'pawBoth' });
          if (ripples.length > 4) ripples.shift();
        }
      }
      if (step.chained) inertial.trigger(.07);
      if (step.finished && clip === 'idle') lastMove = now;
      syncClip();
    }
  }

  function paint(now: number) {
    if (document.hidden) return hide();
    if (!outside && !target?.isConnected) {
      retarget();
      if (!target?.isConnected) return hide();
    }
    if (!target) return hide();
    raf = requestAnimationFrame(paint);
    const dt = clamp((now-previous)/1000, 0, .05);
    previous = now;
    if (ratio !== window.devicePixelRatio) resize();
    advance(dt, now);

    const swatAction = swats.active?.action;
    const heading = physics.yaw;
    const { tx, tz, leash, scale } = chaseTarget();
    const margin = Math.min(size*(clip === 'run' && !holding ? .48 : .42), innerWidth/2);
    const marginTop = Math.min(size*.46, innerHeight/2);
    const marginBottom = Math.min(size*.36, innerHeight/2);
    const maxOffX = Math.max(0, extent - size*.49);
    const minOffY = -Math.max(0, extent - size*.48);
    const maxOffY = Math.max(0, extent - size*.36);

    if (!holding) {
      let rawX: number, rawY: number;
      if (beside) {
        rawX = (physics.posX - x/scale) * scale;
        rawY = (physics.posZ - y/scale - 1.95) * scale;
      } else {
        rawX = (physics.posX - x/scale) * scale;
        rawY = (physics.posZ - y/scale - 1.402) * scale;
        if (swatAction) {
          const contact = pawImpact(solve(samplePose(swatAction, heading*4/Math.PI, actions[swatAction].duration*pawContact)));
          const pawMix = 1 - Math.exp(-26*swats.speed*dt);
          pawBiasX = mix(pawBiasX, clamp(-contact.x*scale - rawX, -size*.22, size*.22), pawMix);
          pawBiasY = mix(pawBiasY, clamp(-(origin + contact.y)*scale - rawY, -size*.22, size*.22), pawMix);
        } else {
          const decay = Math.exp(-16*dt);
          pawBiasX *= decay;
          pawBiasY *= decay;
        }
        rawX += pawBiasX;
        rawY += pawBiasY;
      }
      offsetX = clamp(clamp(rawX, margin - x, innerWidth - margin - x), -maxOffX, maxOffX);
      offsetY = clamp(clamp(rawY, marginTop - y, innerHeight - marginBottom - y), minOffY, maxOffY);
    }

    const settled = !swatAction && !meowOverlay && spinAlpha === 0 && !ripples.length
      && !holding && !inertial.isActive
      && leapLift < .002 && wakeHop === 0
      && (now - lastPointerMove > 150) && physics.settled(tx, tz, leash);
    const interval = settled && clip === 'sleep' ? 80 : settled && (clip === 'idle' || clip === 'sit') ? 50 : 0;
    if (interval && elapsed > .45 && now - lastPaint < interval) return;
    lastPaint = now;

    const time = clip === 'roll' ? wheel.time(elapsed, actions.roll.duration) : elapsed;
    const direction = heading*4/Math.PI;
    const rawBase = holding ? sampleDragPose(direction, elapsed, clip === 'run')
      : samplePose(clip, direction, time);
    const turnHop = !holding && (clip === 'idle' || clip === 'walk' || clip === 'run')
      ? .20 * smooth(Math.abs(physics.yawVel), 9, 15) : 0;
    const extraLift = holding ? 0 : leapLift + .49 * Math.sin(Math.PI * wakeHop) + turnHop;
    const baseSample = holding ? rawBase : physics.applyLocomotionSpeed(rawBase, strideStretch, runOverdrive, extraLift);
    const withSwat = swatAction
      ? overlaySwatPose(baseSample, swatAction, swats.elapsed, swats.moving, swats.chained)
      : baseSample;
    const sample = meowOverlay
      ? overlayMeowPose(withSwat, meowOverlay.elapsed, clip === 'walk' || clip === 'run' || !!swatAction ? 1 : 0)
      : withSwat;
    const blended = inertial.apply(sample, heading, dt);
    const secondaryWeight = holding ? 0
      : clip === 'idle' || clip === 'walk' || clip === 'run' ? 1
      : clip === 'sit' || clip === 'loading' ? .25 : 0;
    const ptrVel = physics.pointerVelocity(now);
    const gazeX = tx + ptrVel.vx / scale * .12;
    const gazeZ = tz + ptrVel.vy / scale * .12;
    const withSecondary = physics.applySecondary(
      blended, dt, physics.bodyVx, physics.bodyVz, physics.targetYaw,
      secondaryWeight, gazeX, gazeZ, leash, !!swatAction,
    );
    const excludeLegs = swatAction === 'pawBoth' ? [0, 2]
      : swatAction === 'pawLeft' ? [0]
      : swatAction === 'pawRight' ? [2] : [];
    const gaitState: 'idle' | 'walk' | 'run' = clip === 'walk' || clip === 'run' ? clip : 'idle';
    const locked = holding
      ? withSecondary
      : physics.lockFeet(withSecondary, dt, clip, gaitState, excludeLegs, extraLift, runOverdrive);
    pose = spinAlpha > .004
      ? { ...locked, spinner: { alpha: Math.min(1, spinAlpha * 1.02), phase: spinPhase } }
      : locked;
    const rig = solve(pose);
    const yarnBall = holding ? press?.target.closest('[data-dragging]') ?? null : null;
    if (holding) {
      // Pivot around the raised front paws. For dragged yarn balls, align
      // Cooper directly to the ball's visual center and shared ground plane
      // (matching Cat Cursor's grab geometry) so his paws press snugly into
      // the upper-back rim regardless of where the ball was grabbed.
      const grip = rig.grip();
      const forward = Math.cos(rig.yaw);
      const clearance = (beside ? pointerClearance : 0) + size*.32*Math.max(0, -forward)**4;
      let gap: number, lift: number;
      if (yarnBall) {
        const rect = yarnBall.getBoundingClientRect();
        const bcx = rect.left + rect.width/2 - x;
        const bcy = rect.top + rect.height/2 - y;
        const br = rect.width * (29/64);
        const reach = br*.74 + clearance;
        gap = bcx - grip.x*scale - Math.sin(rig.yaw)*reach;
        lift = bcy - (origin + grip.y)*scale - forward*reach*.3746 - br*.24;
      } else {
        gap = -grip.x*scale - Math.sin(rig.yaw)*clearance;
        lift = -(origin + grip.y)*scale - forward*clearance;
      }
      const inset = Math.min(size*.35, innerHeight/2);
      offsetX = mix(offsetX, clamp(clamp(gap, margin-x, innerWidth-margin-x), -maxOffX, maxOffX), holdBlend);
      offsetY = mix(offsetY, clamp(clamp(lift, inset-y, innerHeight-inset-y), minOffY, maxOffY), holdBlend);
      physics.syncPosition(
        (x + offsetX)/scale,
        (y + offsetY)/scale + (beside ? 1.95 : 1.402),
        tx, tz,
      );
    }
    ctx.clearRect(-extent, -extent, extent*2, extent*2);
    if (!beside && ripples.length) {
      const k = size / defaultCursorSize;
      for (const r of ripples) {
        const u = clamp(r.t / .45);
        const radius = (8 + 26 * (1 - (1 - u) ** 3)) * k * (r.both ? 1.25 : 1);
        const ring = ellipse(r.x - x, r.y - y, radius, radius * .3746);
        ctx.save();
        ctx.globalAlpha = 1 - u;
        stroke(ctx, ring, paper, 2.2 * (1 - u) + .6);
        ctx.globalAlpha = .28 * (1 - u);
        stroke(ctx, ring, ink, 1.1 * (1 - u) + .4);
        ctx.restore();
      }
    }
    drawPose(ctx, rig, { x: offsetX, y: offsetY, size, shadow: true, coat: options.coat, bones: options.bones });
    options.onPose?.(pose);
    if (beside || yarnBall || outside) return;
    // Center the small, high-contrast point on the browser's exact hit coordinates.
    drawCursorPoint(ctx, clickable);
  }

  function leave() {
    nativeDrag = undefined;
    if (holding) release();
    press = undefined;
    shake.reset();
    wheel.reset();
    physics.clearHistory();
    if (!target) return;
    if (!beside) target.removeAttribute('data-cooper-cursor-active');
    outside = true;
    lastPaint = 0;
  }

  function hide(preserveTrail = false) {
    if (preserveTrail !== true) lastHidden = undefined;
    outside = false;
    press = undefined;
    holding = false;
    lastPointerMove = 0;
    stopTime = runCharge = 0;
    strideStretch = 1;
    runOverdrive = leapLift = wakeHop = 0;
    meowOverlay = undefined;
    loadingRemaining = spinAlpha = spinPhase = 0;
    ripples.length = 0;
    pawBiasX = pawBiasY = 0;
    delete canvas.dataset.holding;
    if (!target) return;
    if (!beside) target.removeAttribute('data-cooper-cursor-active');
    target = null;
    demoteTopLayer();
    canvas.hidden = true;
    cancelAnimationFrame(raf);
    swats.reset();
    shake.reset();
    inertial.reset();
    physics.reset(physics.yaw);
    syncClip();
    options.audio?.stop();
    options.onPose?.(null);
  }

  function hold(anchor: Point, now: number) {
    const start = !holding;
    if (start) {
      holding = true;
      holdBlend = 0;
      dragTrail = { x: anchor.x, y: anchor.y };
      canvas.dataset.holding = 'true';
      swats.reset();
      shake.reset();
      wheel.reset();
    }
    // Accumulate small movements so a slow drag can turn, while smoothing
    // quantized pixel deltas along a short trailing leash during curves.
    const dx = x-anchor.x, dy = y-anchor.y;
    const travel = Math.hypot(dx, dy);
    if (travel >= 2) {
      const tdx = x - dragTrail.x, tdy = y - dragTrail.y;
      const tdist = Math.hypot(tdx, tdy);
      if (tdist >= 2) {
        angle = Math.atan2(tdx, tdy);
        const trail = Math.min(10, size * .07);
        if (tdist > trail) {
          dragTrail.x = x - (tdx / tdist) * trail;
          dragTrail.y = y - (tdy / tdist) * trail;
        }
      } else {
        angle = Math.atan2(dx, dy);
      }
      anchor.x = x;
      anchor.y = y;
      if (start || clip !== 'run') drag.reset();
      drag.move(travel*cellSpan/size);
      lastMove = now;
      show('run', start);
    } else if (start) show('stretch', true);
    if (start) {
      syncClip();
      options.audio?.play('yarn');
    }
  }

  function release() {
    press = undefined;
    nativeDrag = undefined;
    if (!holding) return;
    holding = false;
    delete canvas.dataset.holding;
    physics.resetFeet();
    steerX = x;
    steerY = y;
    command('idle');
  }

  function track(node: EventTarget | null, clientX: number, clientY: number, time = performance.now()) {
    if (!(node instanceof Element) || document.hidden || contrast.matches ||
        (options.reducedMotion ?? motion.matches) || document.pointerLockElement || document.fullscreenElement) {
      hide();
      return;
    }
    const now = performance.now();
    if (node.closest(native)) {
      lastHidden = { x: clientX, y: clientY, time: now };
      hide(true);
      return;
    }
    const first = !target;
    const returning = outside;
    outside = false;
    if (target !== node || returning) {
      if (!beside) target?.removeAttribute('data-cooper-cursor-active');
      const cursor = getComputedStyle(node).cursor;
      if (!['auto', 'default', 'pointer'].includes(cursor)) {
        lastHidden = { x: clientX, y: clientY, time: now };
        hide(true);
        return;
      }
      clickable = cursor === 'pointer' || !!node.closest('a[href], button, [role="button"]');
      target = node;
      if (!beside) target.setAttribute('data-cooper-cursor-active', '');
      if (returning) lastPaint = 0;
      if (topLayer && !first) {
        const modal = node.closest(topLayerSelector);
        if (modal && modal !== topModal) {
          topModal = modal;
          promoteTopLayer();
        } else if (!modal) {
          topModal = null;
        }
      }
    }
    const moved = clientX !== x || clientY !== y;
    const prevX = x, prevY = y;
    x = clientX;
    y = clientY;
    canvas.style.transform = `translate3d(${x-extent}px, ${y-extent}px, 0)`;
    if (returning && !first && !nativeDrag) {
      const jump = Math.hypot(x - prevX, y - prevY);
      physics.clearHistory(x, y, now);
      if (jump > extent) {
        const approach = Math.atan2(x - prevX, y - prevY);
        angle = approach;
        physics.snap(approach);
        steerX = x;
        steerY = y;
        const { tx, tz, leash } = chaseTarget();
        physics.anchor(tx, tz, leash + .9);
        physics.resetFeet();
        shake.add({ x, y, time });
        lastMove = lastPointerMove = now;
        if (resting()) { fastWake = true; wakeHop = 1; command('wake'); }
        else if (clip === 'sit' || clip === 'loading') show('idle');
      }
    }
    if (first) {
      const resume = lastHidden && now - lastHidden.time < 240 ? lastHidden : undefined;
      lastHidden = undefined;
      pose = undefined;
      pawBiasX = pawBiasY = 0;
      const resumeDx = resume ? x - resume.x : 0;
      const resumeDy = resume ? y - resume.y : 0;
      const resuming = !nativeDrag && Math.hypot(resumeDx, resumeDy) >= 3;
      if (resuming) angle = Math.atan2(resumeDx, resumeDy);
      else if (!nativeDrag) angle = physics.yaw;
      physics.reset(angle);
      inertial.reset();
      steerX = x;
      steerY = y;
      stopTime = runCharge = 0;
      const { tx, tz, leash } = chaseTarget();
      physics.anchor(tx, tz, leash);
      if (resuming && resume) physics.recordPointer(x, y, now, resume.x, resume.y);
      else physics.recordPointer(x, y, now);
      shake.add({ x, y, time });
      lastMove = previous = now;
      lastPointerMove = resuming ? now : 0;
      show(resuming ? 'walk' : 'idle', true);
      paint(now);
      canvas.hidden = false;
      topModal = topLayer ? node.closest(topLayerSelector) : null;
      promoteTopLayer();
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
      physics.recordPointer(x, y, now, prevX, prevY);
      lastMove = lastPointerMove = now;
      const gesture = shake.add(point);
      if (gesture && clip !== 'spinFall') command(gesture);
      else if (resting() || clip === 'wake') {
        if (resting()) command('wake');
        if (nap && distance(nap, point) > 26) {
          if (!fastWake) wakeHop = 1;
          fastWake = true;
        }
      } else if (clip === 'sit' || clip === 'loading') {
        show('idle');
      }
    }
  }

  function pointer(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return hide();
    if (event.type === 'pointermove' && !(event.buttons & 1)) release();
    const moving = !!target && lastPointerMove > 0 && performance.now() - lastPointerMove < 130;
    const hit = event.composedPath?.()[0] ?? event.target;
    track(hit, event.clientX, event.clientY, event.timeStamp);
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
    if (target && !outside) track(document.elementFromPoint(x, y), x, y);
  }

  resize();
  window.addEventListener('pointermove', pointer, passive);
  window.addEventListener('pointerdown', pointer, passive);
  window.addEventListener('pointerup', release, passive);
  // Layout changes can fire pointerover at an old mouse position after touch or Tab.
  // Only a mouse move or press should bring a hidden or departed cursor back.
  window.addEventListener('pointerover', event => { if (target && !outside) pointer(event); }, passive);
  window.addEventListener('pointerout', event => {
    if (event.relatedTarget) return;
    if (event.clientX > 0 && event.clientY > 0 && event.clientX < innerWidth && event.clientY < innerHeight) {
      const under = document.elementFromPoint(event.clientX, event.clientY);
      if (under) return track(under, event.clientX, event.clientY, event.timeStamp);
    }
    leave();
  }, passive);
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || !target || holding) return;
    const amount = wheelAmount(event, innerHeight);
    if (!amount) return;
    if (clip !== 'roll') command('roll');
    elapsed = wheel.push(amount, elapsed, actions.roll.duration);
  }, passive);
  window.addEventListener('scroll', retarget, passive);
  window.addEventListener('resize', () => {
    if (outside) {
      x = clamp(x, 0, innerWidth);
      y = clamp(y, 0, innerHeight);
      steerX = x;
      steerY = y;
      canvas.style.transform = `translate3d(${x-extent}px, ${y-extent}px, 0)`;
    }
    retarget();
  }, passive);
  window.addEventListener('pointercancel', () => hide(), passive);
  // Native drag and drop cancels the pointer stream. Observe its replacement
  // events without capturing the pointer or changing which drops are allowed.
  window.addEventListener('dragstart', () => { nativeDrag = target ? press ?? { x, y } : undefined; }, passive);
  window.addEventListener('dragover', event => {
    if (!nativeDrag) return;
    track(event.target, event.clientX, event.clientY);
  }, passive);
  window.addEventListener('dragend', release, passive);
  window.addEventListener('drop', release, passive);
  window.addEventListener('blur', leave, { signal: events.signal });
  window.addEventListener('keydown', key, { passive: true, signal: events.signal });
  document.addEventListener('visibilitychange', () => hide(), passive);
  document.addEventListener('pointerlockchange', () => hide(), passive);
  document.addEventListener('fullscreenchange', () => hide(), passive);
  motion.addEventListener('change', retarget, passive);
  contrast.addEventListener('change', retarget, passive);
  let modalObserver: MutationObserver | undefined;
  if (topLayer) {
    // Re-promote Cooper whenever a native <dialog>.showModal() or [popover]
    // enters the Top Layer after the cursor canvas was already shown.
    window.addEventListener('toggle', event => {
      if (promoting || !target || canvas.hidden || event.target === canvas) return;
      if ((event as ToggleEvent).newState === 'open') {
        topModal = event.target instanceof Element ? event.target : null;
        promoteTopLayer();
      }
    }, passive);
    modalObserver = new MutationObserver(records => {
      if (promoting || !target || canvas.hidden) return;
      for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof HTMLDialogElement && record.target.open) {
          topModal = record.target;
          promoteTopLayer();
          return;
        }
        for (const added of record.addedNodes) {
          if (added instanceof HTMLDialogElement && added.open) {
            topModal = added;
            promoteTopLayer();
            return;
          }
          if (added instanceof Element && added.querySelector('dialog[open]')) {
            topModal = added.querySelector('dialog[open]');
            promoteTopLayer();
            return;
          }
        }
      }
    });
    modalObserver.observe(document.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['open'],
    });
  }
  return {
    command,
    configure(settings: CursorOptions) {
      options = { ...options, ...settings };
      const changed = beside !== (options.mode === 'beside');
      beside = options.mode === 'beside';
      if (changed) {
        ripples.length = 0;
        target?.toggleAttribute('data-cooper-cursor-active', !beside && !outside);
      }
      resize();
      if (changed && target && !holding) {
        const { tx, tz, leash } = chaseTarget();
        physics.anchor(tx, tz, leash);
      }
      retarget();
      if (changed && target) {
        cancelAnimationFrame(raf);
        paint(performance.now());
      }
    },
    destroy() {
      modalObserver?.disconnect();
      events.abort();
      hide();
      canvas.remove();
      style.remove();
    },
  };
}
