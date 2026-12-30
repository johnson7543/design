import { bindGestures, distance, isPaw, rest, SwatQueue, WheelRoll, type Paw, type Point } from './gestures.js';
import { CooperAudio } from './audio.js';
import { actions, clamp, DragStride, mixAngle, overlaySwatPose, PoseInertializer, sampleDragPose, samplePose,
  startTime, strideDuration, type Action, type PetPose } from './canvas/motion.js';
import { span as cellSpan } from './canvas/contours.js';
import { black, type Coat } from './canvas/rig.js';
import { drawCooper } from './canvas/draw.js';
import { yarn } from './canvas/stage.js';
import { placeYarn, rollYarn } from './yarn.js';

export interface Selection { clip: Action; dir: number }
export interface PlayFrame extends Selection { dragging: boolean }
export type Command = Action | 'yarn';
interface Settings {
  size?: number;
  coat?: Coat;
  bones?: boolean;
  reducedMotion?: boolean;
  muted?: boolean;
}
export interface PlayOptions extends Settings {
  audio?: CooperAudio;
  globalKeys?: boolean;
  paused?: () => boolean;
  onChange?: (frame: PlayFrame) => void;
}

const direction = (dx: number, dy: number) => Math.atan2(dx, dy)*4/Math.PI;
const free = new Set<Action>(['idle', 'walk', 'run', 'sit']);

/** Attach a transparent interactive cat and yarn to a CSS-sized canvas. */
export function mountCooper(area: HTMLCanvasElement, options: PlayOptions = {}) {
  const context = area.getContext('2d');
  if (!context) throw new Error('Cooper requires Canvas 2D.');
  const ctx = context;
  const audio = options.audio ?? new CooperAudio();
  let muted = !!options.muted;
  const unlock = () => { if (!muted) audio.unlock(); };
  const sound = (cue: Parameters<CooperAudio['play']>[0]) => { if (!muted) audio.play(cue); };
  const paused = options.paused ?? (() => false);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const original = { touch: area.style.touchAction, cursor: area.style.cursor, tab: area.getAttribute('tabindex'),
    width: area.width, height: area.height, cssWidth: area.style.width, cssHeight: area.style.height };
  area.style.touchAction = 'none';
  if (original.tab === null) area.tabIndex = 0;
  let preference = options.reducedMotion, reduced = preference ?? motion.matches;
  let maximum = options.size;
  let coat = options.coat ?? black, bones = !!options.bones;
  let ratio = 1, heading = 1, dirty = true;
  let previousPose: PetPose | undefined;
  const inertial = new PoseInertializer();
  let width = 0, height = 0, size = 0, radius = 0;
  const pet = { x: 0, y: 0 };
  const ball = { x: 0, y: 0, vx: 0, vy: 0, rotation: 0 };
  let target: Point | undefined;
  let clip: Action = 'idle', dir = 1, elapsed = 0, still = 0;
  let last: PlayFrame | undefined;
  let previous = performance.now(), raf = 0;
  let grabbing = false, demoDrag = false, demoWalk = false;
  const swats = new SwatQueue();
  const wheel = new WheelRoll();
  const drag = new DragStride();
  let lastDrag = 0, demoTime = 0;
  let dragOrigin = { x: 0, y: 0 };
  const span = () => actions[clip].duration;
  const resting = () => clip === 'sleep' || clip === 'lieDown';
  const grounded = () => ({ x: pet.x, y: pet.y + size*.265 });

  function show(next: Action, facing = dir, restart = false) {
    if (!restart && next === clip && dir === facing) return;
    dirty = true;
    const changed = clip !== next || restart;
    if (changed) {
      if (!reduced && !(restart && next === clip)) {
        const blendDur = next === 'idle' ? .17 : next === 'walk' || next === 'run' ? (clip === 'idle' ? .13 : .11) : .15;
        inertial.trigger(blendDur);
      }
      if (clip === 'purr360' || clip === 'roll' || clip === 'meow') audio.stop();
      if (!muted) audio.playAction(next);
      if (!free.has(next)) swats.reset();
      elapsed = startTime(clip, next, restart ? 0 : elapsed);
    }
    clip = next;
    dir = facing;
  }

  function reset() {
    still = 0;
    demoDrag = demoWalk = grabbing = false;
    drag.reset();
    demoTime = 0;
    wheel.reset();
    target = undefined;
    delete area.dataset.holding;
  }

  function placeBall(x: number, y: number) {
    placeYarn(ball, x, y, width, height, radius);
  }

  function resize() {
    width = area.clientWidth;
    height = area.clientHeight;
    ratio = window.devicePixelRatio || 1;
    area.width = Math.round(width*ratio);
    area.height = Math.round(height*ratio);
    // A bare canvas uses its bitmap size for layout. Keep it from growing on
    // every ResizeObserver callback when its backing store is high resolution.
    if (area.clientWidth !== width) area.style.width = width+'px';
    if (area.clientHeight !== height) area.style.height = height+'px';
    ctx.setTransform(ratio,0,0,ratio,0,0);
    size = Math.min(maximum ?? 340, width*.59, height*(height < 250 ? .72 : .63));
    radius = Math.max(16, Math.min(width*.065, height*.055, size*.11, 29));
    dirty = true;
    pet.x = width/2;
    pet.y = height/2;
    reset();
    swats.reset();
    inertial.reset();
    placeBall(pet.x + .36*size, pet.y + .27*size);
    ball.rotation = ball.vx = ball.vy = 0;
    if (clip === 'walk' || clip === 'run') show('idle', heading);
    paint(0);
  }

  function aim(point: Point) {
    if (grabbing || demoDrag) return;
    still = 0;
    demoWalk = false;
    if (resting()) {
      show('wake');
      elapsed = span()*.18;
    }
    // Keep the pointer on the ground under the paws.
    target = { x: clamp(point.x, size*.5, width - size*.5),
      y: clamp(point.y - size*.265, size*.5, height - size*.5) };
  }

  function command(action: Command, toy = false) {
    if (paused()) return;
    unlock();
    if (isPaw(action)) {
      const fresh = !swats.active;
      if (grabbing || demoDrag || !free.has(clip) || clip === 'sit') {
        const yaw = previousPose?.root.yaw ?? heading*Math.PI/4;
        heading = yaw*4/Math.PI;
        reset();
        show('idle', heading, true);
      } else {
        still = 0;
      }
      swats.press(action, toy);
      if (fresh && !reduced) inertial.trigger(.07);
      dirty = true;
      return;
    }
    const wasLoading = clip === 'loading';
    reset();
    if (action === 'idle') swats.clear();
    else swats.reset();
    const yaw = previousPose?.root.yaw ?? heading*Math.PI/4;
    heading = yaw*4/Math.PI;
    if (action === 'loading' && wasLoading) action = 'idle';
    if (action === 'walk') {
      // Shorten the walk at an edge instead of steering sideways along it.
      const dx = Math.sin(yaw), dy = Math.cos(yaw);
      const room = (at: number, limit: number, step: number) => {
        if (Math.abs(step) < 1e-6) return Infinity;
        const space = step > 0 ? limit-at : at;
        return (space-size*.5)/Math.abs(step);
      };
      const length = Math.min(size*.72, room(pet.x, width, dx), room(pet.y, height, dy));
      if (length > 3) target = { x: pet.x + dx*length, y: pet.y + dy*length };
      demoWalk = true;
    } else if (action === 'yarn') {
      ball.vx = ball.vy = 0;
      dragOrigin = { x: ball.x, y: ball.y };
      demoDrag = true;
      sound('yarn');
    }
    show(action === 'yarn' ? 'stretch' : action, heading, true);
  }

  function follow(dt: number) {
    if (!target) return;
    const dx = target.x - pet.x, dy = target.y - pet.y;
    const length = Math.hypot(dx, dy);
    const facing = length > 3 ? direction(dx, dy) : dir;
    const run = !demoWalk && length > size*(clip === 'run' ? .44 : .65);
    const step = Math.min(length, dt*size*(run ? 1.96 : .57));
    if (length <= Math.max(step, 3) || (reduced && !demoWalk)) {
      dirty = true;
      Object.assign(pet, target);
      target = undefined;
      demoWalk = false;
      if (clip !== 'loading') show('idle', facing);
    } else {
      pet.x += dx*step/length;
      pet.y += dy*step/length;
      if (clip !== 'loading') {
        const gait = run ? 'run' : 'walk';
        show(gait, facing);
        // Drive the gait by distance travelled, even across changes in stride length.
        elapsed += strideDuration(gait, step*cellSpan/size);
      }
    }
  }

  function pull(dt: number) {
    // The scripted throw has its own clock, independent of the running stride.
    if (demoDrag) demoTime += dt;
    const f = Math.min(1, demoTime/actions.stretch.duration);
    if (demoDrag && !reduced) {
      const sign = dragOrigin.x > width/2 ? -1 : 1;
      placeBall(dragOrigin.x + sign*Math.min(width*.46, size)*(.5-.5*Math.cos(Math.PI*f)),
        dragOrigin.y - Math.sin(Math.PI*f)*size*.28);
    }
    const side = ball.x > width/2 ? 1 : -1;
    const dx = ball.x - pet.x, dy = ball.y - grounded().y;
    const facing = Math.abs(dx) < 4 && Math.abs(dy) < 4 ? dir : direction(dx, dy);
    const amount = reduced ? 1 : 1-Math.exp(-14*dt);
    const stepX = (clamp(ball.x - side*.26*size, size*.5, width-size*.5)-pet.x)*amount;
    const stepY = (clamp(ball.y - .26*size, size*.5, height-size*.5)-pet.y)*amount;
    pet.x += stepX;
    pet.y += stepY;
    const travel = Math.hypot(stepX, stepY);
    // Ignore the last fraction of a pixel as the body eases into place.
    if (!reduced && travel > size*.04*dt) {
      show('run', facing);
      drag.move(travel*cellSpan/size);
      elapsed += drag.advance(dt);
    } else {
      show('stretch', facing);
      drag.reset();
      elapsed += dt;
    }
    if (demoDrag && f === 1) {
      reset();
      show('idle');
    }
  }

  function pawHit(paw: Paw, toy: boolean) {
    sound('paw');
    if (reduced || (!toy && distance(grounded(), ball) > .35*size)) return;
    const delta = ball.x - pet.x;
    const sign = delta === 0 ? (paw === 'pawLeft' ? 1 : -1) : Math.sign(delta);
    ball.vx = sign*Math.max(170, size*1.7);
    ball.vy = Math.max(-280, (ball.y - grounded().y)*3) - 65;
  }

  function animate(dt: number, now: number) {
    const hurry = clip === 'wake' && target && distance(pet, target) > size*.35;
    if (!grabbing && !demoDrag && (!target || (clip !== 'walk' && clip !== 'run'))) {
      elapsed += dt*(clip === 'roll' ? wheel.speed : hurry ? span()/.26 : 1);
    }
    if (grabbing || demoDrag) {
      pull(dt);
    } else if (free.has(clip) || clip === 'loading') {
      if (clip === 'loading' && elapsed >= 4) show('idle', dir);
      if (target) follow(dt);
      else if ((clip === 'walk' || clip === 'run') && elapsed >= span()) {
        demoWalk = false;
        show('idle');
      } else if (clip !== 'loading' && !swats.active && !reduced) {
        still += dt;
        if (still >= rest.lieDown) show('lieDown');
        else if (still >= rest.sit) show('sit');
      }
    } else if (clip !== 'sleep') {
      if (elapsed >= span()) {
        if (clip === 'roll' && wheel.continuing(now)) {
          elapsed %= span();
          sound('roll');
        } else {
          show(clip === 'lieDown' ? 'sleep' : 'idle', dir);
        }
      }
    }
    if (swats.active) {
      const step = swats.step(dt, clip === 'walk' || clip === 'run');
      if (step.hit) pawHit(step.hit.action, step.hit.toy);
      if (step.chained && !reduced) inertial.trigger(.07);
      if (step.finished) still = 0;
    }
    const moving = ball.vx || ball.vy || grabbing || demoDrag || target;
    if (!grabbing && !demoDrag && !reduced) rollYarn(ball, dt, width, height, radius);
    if (!reduced || dirty || moving || !!swats.active || !actions[clip].loop || demoWalk || clip === 'purr360') paint(dt);
  }

  function paint(dt: number) {
    if (!width || !height) return;
    dirty = false;
    const { duration, loop } = actions[clip];
    const time = reduced && loop && clip !== 'purr360' && !demoWalk ? 0 : elapsed;
    heading = reduced ? dir : mixAngle(heading*Math.PI/4, dir*Math.PI/4, 1-Math.exp(-17*dt))*4/Math.PI;
    const facing = (Math.round(heading)%8+8)%8;
    const swatAction = swats.active?.action;
    const baseSample = grabbing || demoDrag ? sampleDragPose(heading, reduced ? 0 : elapsed, clip === 'run')
      : samplePose(clip, heading, clip === 'roll' ? wheel.time(time, duration) : time);
    const sample = swatAction
      ? overlaySwatPose(baseSample, swatAction, swats.elapsed, swats.moving, swats.chained)
      : baseSample;
    previousPose = reduced ? sample : inertial.apply(sample, heading*Math.PI/4, dt);
    ctx.clearRect(0,0,width,height);
    drawCooper(ctx, { x: pet.x, y: pet.y, size, pose: previousPose, bones, coat, shadow: true });
    yarn(ctx, ball.x, ball.y, radius, ball.rotation);
    const dragging = grabbing || demoDrag;
    const activeClip = swatAction ?? clip;
    if (!last || last.clip !== activeClip || last.dir !== facing || last.dragging !== dragging) {
      last = { clip: activeClip, dir: facing, dragging };
      area.dataset.clip = activeClip;
      area.dataset.direction = String(facing);
      options.onChange?.(last);
    }
  }

  function tick(now: number) {
    const dt = clamp((now-previous)/1000, 0, .05);
    previous = now;
    raf = requestAnimationFrame(tick);
    if (ratio !== (window.devicePixelRatio || 1)) resize();
    const reduce = preference ?? motion.matches;
    if (reduce !== reduced) { reduced = reduce; dirty = true; }
    if (!paused() && !document.hidden) animate(dt, now);
  }
  const unbind = bindGestures(area, {
    paused, unlock, aim,
    globalKeys: !!options.globalKeys,
    onYarn: point => distance(point, ball) <= radius+3,
    point(point, touch) {
      area.style.cursor = grabbing ? 'grabbing' : !touch && distance(point, ball) <= radius+3 ? 'grab' : original.cursor;
    },
    paw(which, toy) {
      if (resting()) { command('wake'); return; }
      command(which, toy);
    },
    roll(amount) {
      if (clip !== 'roll') command('roll');
      elapsed = wheel.push(amount, elapsed, span());
    },
    shake(name) { if (clip !== 'spinFall') command(name); },
    grab(point) {
      reset();
      swats.reset();
      grabbing = true;
      area.dataset.holding = 'true';
      area.style.cursor = 'grabbing';
      ball.vx = ball.vy = 0;
      lastDrag = point.time;
      sound('yarn');
      show('stretch', heading, true);
    },
    drag(point) {
      const seconds = Math.max(.016, (point.time-lastDrag)/1000);
      ball.vx = clamp((point.x - ball.x)/seconds, -1200, 1200);
      ball.vy = clamp((point.y - ball.y)/seconds, -1200, 1200);
      placeBall(point.x, point.y);
      lastDrag = point.time;
    },
    release(cancel) {
      if (cancel || reduced || performance.now()-lastDrag > 110) ball.vx = ball.vy = 0;
      reset();
      area.style.cursor = original.cursor;
      if (!cancel) sound('paw');
      show('idle');
    },
    key(key) {
      const arrows: Record<string, number[]> = { arrowup: [0,-1], arrowdown: [0,1], arrowleft: [-1,0], arrowright: [1,0] };
      const delta = arrows[key];
      if (delta) aim({ x: pet.x + delta[0]*size*.72, y: grounded().y + delta[1]*size*.72 });
      else if (key === ' ' || key === 'enter') command('pawBoth');
      else if (key === 'l') command('loading');
      else if (key === 'escape') command('idle');
      else if (!options.globalKeys && key === 'b') { bones = !bones; dirty = true; }
      else if (!options.audio && ['+', '=', '-', 'm', 'audiovolumeup', 'audiovolumedown', 'audiovolumemute'].includes(key)) {
        if (key === 'm' || key.endsWith('mute')) audio.volume(audio.level || 45, !audio.muted);
        else audio.volume(audio.level + (key === '-' || key.endsWith('down') ? -5 : 5));
        command('meow');
      }
      else return false;
      return true;
    },
  });
  const observer = new ResizeObserver(() => {
    if (width !== area.clientWidth || height !== area.clientHeight) resize();
  });
  observer.observe(area);
  resize();
  raf = requestAnimationFrame(tick);
  return {
    command: (action: Command) => command(action),
    configure(settings: Settings) {
      muted = !!settings.muted;
      if (muted || paused()) audio.stop();
      preference = settings.reducedMotion;
      reduced = preference ?? motion.matches;
      coat = settings.coat ?? black;
      bones = !!settings.bones;
      if (maximum !== settings.size) {
        maximum = settings.size;
        resize();
      } else {
        paint(0);
      }
    },
    setCoat(value: Coat) { coat = value; dirty = true; },
    setBones(value: boolean) { bones = value; dirty = true; },
    get yarn() { return { x: ball.x, y: ball.y, radius }; },
    destroy() {
      unbind();
      observer.disconnect();
      cancelAnimationFrame(raf);
      if (options.audio) audio.stop();
      else audio.close();
      area.style.cursor = original.cursor;
      area.style.touchAction = original.touch;
      area.width = original.width;
      area.height = original.height;
      area.style.width = original.cssWidth;
      area.style.height = original.cssHeight;
      if (original.tab === null) area.removeAttribute('tabindex');
      delete area.dataset.clip;
      delete area.dataset.direction;
    },
  };
}
