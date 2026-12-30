// Durations are seconds. The Inspector uses fixed samples, the live player uses continuous time.
export const actions = {
  idle:     { frames: 32, duration: 4, loop: true },
  walk:     { frames: 16, duration: .72, loop: true },
  sleep:    { frames: 32, duration: 3.6, loop: true },
  pawLeft:  { frames: 16, duration: .42, loop: false },
  run:      { frames: 12, duration: .44, loop: true },
  sit:      { frames: 32, duration: 4, loop: true },
  loading:  { frames: 32, duration: 3.2, loop: true },
  lieDown:  { frames: 32, duration: 2.1, loop: false },
  wake:     { frames: 42, duration: 2.8, loop: false },
  pawRight: { frames: 16, duration: .42, loop: false },
  pawBoth:  { frames: 20, duration: .52, loop: false },
  spinFall: { frames: 48, duration: 3.6, loop: false },
  purr360:  { frames: 40, duration: 2.6, loop: true },
  stretch:  { frames: 24, duration: 2.8, loop: false },
  meow:     { frames: 28, duration: 1.1, loop: false },
  roll:     { frames: 24, duration: .64, loop: false },
};
export type Action = keyof typeof actions;
export const tau = 2 * Math.PI;
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(value, low));
export const mix = (a: number, b: number, t: number) => a + (b - a)*t;
export function smooth(t: number, from: number, to: number) {
  const u = clamp((t - from)/(to - from));
  return u*u*(3 - 2*u);
}
export function phaseAt(action: Action, time: number) {
  const { duration, loop } = actions[action];
  const t = Math.max(0, time)/duration;
  return loop ? t % 1 : Math.min(1, t);
}
export function sampleTime(action: Action, frame: number) {
  const { duration, frames, loop } = actions[action];
  return frame * duration / (loop ? frames : frames - 1);
}

const { sin, cos, PI } = Math;
// All three paw gestures reach the ground on the same beat as the sound and yarn.
export const pawContact = .405;

// Preserve the stride when input crosses the walk/run speed threshold.
export function startTime(from: Action, to: Action, elapsed: number) {
  if (from === 'sit' && to === 'lieDown') return actions.lieDown.duration*.4;
  if ((from === 'walk' || from === 'run') && (to === 'walk' || to === 'run')) {
    return phaseAt(from, elapsed)*actions[to].duration;
  }
  return 0;
}

// Let a held stretch breathe while both front paws stay at full reach.
function heldStretchTime(seconds: number) {
  return actions.stretch.duration*(.47 + .17*sin(seconds*tau/2.4));
}

// Walk with four separate footfalls. In a bound the hind pair pushes off
// first, the forepaws land, then all four legs fold under the belly.
const gaits = {
  walk: { stride: .625, stance: .59 },
  run: { stride: .57, stance: .27 },
};

export function strideDuration(gait: keyof typeof gaits, distance: number) {
  const { stride, stance } = gaits[gait];
  return actions[gait].duration * distance * stance / (2*stride);
}

// Pointer events can arrive in bursts. Keep the feet in phase with the travelled
// distance, limiting very fast drags to the same cadence as a free run.
export const maxWalkRate = 3.5*actions.walk.duration;
export const maxRunRate = 4.6*actions.run.duration;

export class DragStride {
  private pending = 0;

  reset() { this.pending = 0; }

  move(distance: number) {
    const { stride, stance } = gaits.walk;
    this.pending += actions.run.duration * distance * stance / (2 * stride);
  }

  advance(dt: number) {
    const step = Math.min(this.pending, dt*maxRunRate);
    // Smooth a large jump over a few frames without running on after a stop.
    this.pending = Math.min(this.pending-step, actions.run.duration*.25);
    return step;
  }
}

function strideAt(t: number, front: boolean, side: number, run: boolean) {
  // The first hind paw and the first forepaw land on opposite sides.
  const left = side > 0;
  const landing = run
    ? (front ? (left ? .51 : .43) : (left ? 0 : .07))
    : (front ? .75 : .45) - (left ? .5 : 0);
  const cycle = (t - landing + 1) % 1;
  const { stance, stride } = gaits[run ? 'run' : 'walk'];
  const planted = stride*(2*cycle/stance - 1);
  if (cycle <= stance) return { reach: planted, step: 0, curl: 0 };
  const swing = (cycle-stance)/(1-stance);
  const arch = sin(PI*swing);
  if (run) {
    // Carry the paw backwards through lift-off and touch down at ground
    // speed. The two ends of the swing share the velocity of the stance.
    const reach = planted - 2*stride/stance*smooth(swing, 0, 1);
    return { reach: front ? reach - .2*arch**2 : reach, step: .39*arch**1.6, curl: 1.2*arch*(1-swing) };
  }
  return {
    reach: stride*cos(PI*swing),
    step: .31*arch**2,
    curl: .6*arch*(1-swing),
  };
}

export type Vec = [number, number, number];
export type Point = { x: number; y: number; depth: number };
export function between(a: Vec, b: Vec, t: number): Vec {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

export function samplePose(action: Action, direction: number, time: number) {
  return buildPose(action, direction, time, false);
}

// Keep one paw on the item through each running step. Settle onto both at rest.
export function sampleDragPose(direction: number, time: number, moving: boolean) {
  return moving ? buildPose('run', direction, time, true)
    : samplePose('stretch', direction, heldStretchTime(time));
}

// Build an articulated pose in local coordinates (+X left, +Y up, +Z forward).
// Each action modifies the same joints. Rotating the root also rotates the face,
// feet and tail, including the asymmetric movements that would be lost by mirroring.
function buildPose(action: Action, direction: number, time: number, carrying: boolean) {
  const t = phaseAt(action, time);
  const phase = tau*t, yaw = direction*PI/4;
  const ramp = (a: number, b: number) => smooth(t, a, b);
  const pulse = (a: number, b: number, c: number) => ramp(a, b) - ramp(b, c);
  const run = action === 'run', gallop = run && !carrying, moving = run || action === 'walk';
  const paw = action.startsWith('paw'), both = action === 'pawBoth';
  const brace = paw ? pulse(0, .085, .19) : 0;
  // Gather the hind feet for the two-paw leap before opening the forelegs.
  const downswing = paw ? ramp(both ? .303 : .276, pawContact) : 0;
  const raise = paw ? ramp(both ? .082 : .037, both ? .26 : .203) - downswing : 0;
  const strike = paw ? downswing - ramp(.54, .82) : 0;
  const recoil = paw ? pulse(.56, .78, 1) : 0;
  const bound = gallop ? -cos(phase + .82) : 0;
  const breath = actions[action].loop ? sin(phase) : 0;
  let sit = Number(action === 'sit' || action === 'loading'), rest = Number(action === 'sleep');
  let stretch = 0, happy = 0, dizzy = 0, mouth = 0, blink = 0;
  let look = 0, tilt = 0, nod = .032*breath;
  let turn = 0, somersault = 0, roll = 0, sway = 0, bounce = 0, tuck = 0, fall = 0;

  switch (action) {
    case 'idle':
    case 'sit':
      look = .18*pulse(.06, .27, .58) - .14*pulse(.61, .83, 1);
      tilt = .16*pulse(.12, .32, .59) - .11*pulse(.69, .88, 1);
      blink = pulse(.34, .381, .425);
      nod -= .08*pulse(.54, .72, 1);
      break;
    case 'loading':
      look = .27*sin(phase);
      nod = -.08 + .076*cos(phase*2);
      tilt = -.22*sin(phase);
      blink = pulse(.35, .4, .45);
      break;
    case 'meow':
      mouth = (ramp(.02, .2) - ramp(.66, .9))*(.91 + .09*sin(phase*2));
      happy = smooth(mouth, .14, .59);
      nod = -.33*mouth + .06*pulse(.72,.88,1);
      bounce = .11*mouth - .055*pulse(0,.07,.17);
      tilt = .1*sin(phase)*mouth;
      break;
    case 'lieDown':
      sit = ramp(0, .29) - ramp(.4, .9);
      rest = ramp(.4, .9);
      nod = .18*pulse(.38,.66,.91);
      blink = pulse(.26,.32,.4);
      break;
    case 'wake':
      rest = 1 - ramp(.01, .43);
      stretch = ramp(.27, .46) - ramp(.62, .78);
      mouth = .76*pulse(.13, .24, .36);
      nod = -.41*mouth - .2*pulse(.7,.79,.91);
      blink = Math.max(pulse(.19,.26,.33), pulse(.77,.85,.95));
      tilt = .31*sin(phase*5)*pulse(.71,.84,.97);
      look = -.4*sin(phase*5)*pulse(.72,.86,1);
      bounce = .11*pulse(.69,.79,.9);
      break;
    case 'stretch':
      stretch = ramp(0,.2) - ramp(.77,1);
      nod = .06*stretch*sin(phase*2);
      bounce = .045*stretch*cos(phase*2);
      blink = pulse(.45,.5,.55);
      break;
    case 'purr360':
      turn = tau*ramp(.025, .954);
      happy = ramp(0,.11) - ramp(.94,1);
      look = .38*happy - .5*happy*ramp(.63,.93);
      nod = -.19*happy + .043*sin(phase*6);
      tilt = .16*sin(phase*3);
      bounce = .115*sin(phase*3)**2;
      sway = .075*sin(phase*3);
      break;
    case 'spinFall':
      fall = ramp(.45, .61) - ramp(.816, .952);
      turn = tau*2*ramp(.01, .475) - .43*fall;
      dizzy = ramp(.26, .36) - ramp(.82, .9);
      blink = pulse(.85,.918,.974);
      tilt = .29*sin(phase*5)*(1-.65*fall);
      bounce = .17*sin(phase*5)**2*pulse(0, .24, .48) + .11*pulse(.88,.954,1);
      roll = .3*sin(phase*4)*pulse(.16,.38,.56) - fall*PI/2
        - .23*pulse(.55,.61,.67) + .1*pulse(.65,.71,.8);
      look = .31*fall;
      rest = .12*fall;
      break;
    case 'roll':
      // Pitch about the line through the shoulders. Keep the chin and paws
      // tucked through contact so the same motion also works in reverse.
      somersault = phase - .12*sin(phase*2);
      tuck = .93 + .07*sin(phase)**2;
      rest = .74*tuck;
      nod = -.24 - .07*cos(phase);
      break;
    case 'run':
      if (carrying) {
        bounce = .045*sin(2*phase + .6);
        sway = .052*sin(phase);
        nod = .14 - .03*sin(2*phase);
      } else {
        sway = .025*sin(phase);
        nod = .24 + .068*cos(phase+.25);
      }
      break;
    case 'walk':
      bounce = .054*sin(2*phase + .6);
      sway = .067*sin(phase);
      nod = -.032*sin(2*phase);
      break;
    default:
      // Make room for the raised paw without steering the whole body.
      look = -(both ? .23 : .29)*raise*sin(yaw)*(1 + .86*cos(yaw));
      sway = (raise*.125 - strike*.11)*(both ? 0 : action === 'pawLeft' ? 1 : -1);
      bounce = -.106*brace + .087*recoil;
      nod = .22*strike - .18*raise - .085*recoil;
      tilt = (action === 'pawLeft' ? 1 : -1)*.096*(raise-strike);
  }

  const nest = action === 'roll' || action === 'spinFall' ? 0 : rest;
  const closed = Math.max(blink, smooth(nest, .45, .84), action === 'wake' ? stretch**.7 : 0, happy);
  const rear = raise*(both ? 1 : .35);
  const pitch = -.22 + nod + rest*.27 + stretch*.16 - rear*.14 + .94*tuck;
  // The hips rise before the shoulders. Lengthen the spine at takeoff.
  const hips = gallop ? .14*cos(phase+.75) - .02 : carrying ? .75*bounce : bounce;
  const shoulders = gallop ? .145*bound - .075 : carrying ? .45*bounce : bounce;
  const extension = gallop ? .17*bound - .01 : 0;
  const pelvis: Vec = [sway, 1.21 + hips + .026*breath - .515*sit - .58*rest + .14*stretch + (carrying ? .07 : 0),
    -.64 + .35*sit + .27*rest + .19*tuck + .095*rear - extension - .12*stretch - (carrying ? .12 : 0)];
  const chest: Vec = [carrying ? -.2*sway : -sway, 1.35 + shoulders + .035*breath + .04*sit - .73*rest - .56*stretch + .39*rear - .51*strike - (carrying ? .55 : 0),
    .65 - .52*sit - .4*rear - .26*rest + .18*strike - .19*tuck + extension - .03*stretch - (carrying ? .03 : 0)];
  const head: Vec = [chest[0] - .16*nest, chest[1] + .78 + .026*breath - .61*rest - .2*stretch - .14*strike + .12*sit - (carrying ? .2 : 0),
    chest[2] + .37 - .21*sit - .15*rear + .05*stretch - .17*tuck + (carrying ? .05 : 0)];
  if (gallop) {
    // Rise into the long reach, then make a smaller rebound as the paws gather.
    head[1] = 2.095 + .158*cos(phase-1.97) + .098*cos(phase*2+1.72);
    head[2] += .097 + .03*bound;
  } else if (moving) head[1] -= .55*shoulders;
  const ears = [1, -1].map(side => {
    const twitch = run ? 0 : (side > 0 ? pulse(.09, .155, .21) : pulse(.71, .78, .83))*(1-.72*nest);
    const trail = gallop ? -.15 + .12*cos(phase+.08*side) : carrying ? .12 + .04*sin(phase*2+side) : moving ? .065*sin(phase*2+side) : .14*twitch;
    return { pitch: trail - .42*tuck - .19*strike, splay: .11 + .24*twitch + .17*rest + .24*mouth + (carrying ? .07 : 0) };
  });
  const pivot = 1.01, squash = 1 - .065*strike - .07*tuck;
  const footScale = Math.sqrt(squash);
  const legs = [1, -1].flatMap(side => [true, false].map(front => {
    const reaching = front && (both || (side > 0 ? action === 'pawLeft' : action === 'pawRight'));
    const high = reaching ? raise : 0, hit = reaching ? strike : 0;
    const gripping = carrying && front;
    let { reach, step, curl } = moving && !gripping ? strideAt(t, front, side, gallop) : { reach: 0, step: 0, curl: 0 };
    if (action === 'purr360' || action === 'spinFall') {
      // Pick up alternate paws as the body pivots. Once down, kick in pairs.
      const dance = action === 'purr360' ? happy : pulse(0,.17,.55);
      const beat = phase*(action === 'purr360' ? 3 : 6) + (front ? 0 : PI);
      step = dance*.38*Math.max(0, side*sin(beat)) + fall*(side > 0 ? -.28 : .17);
      reach = .26*dance*side*cos(beat) - (front ? 1 : -1)*fall*(.54 + .2*sin(phase*7+side));
      curl = step*.6;
    }
    let width: number;
    if (gallop) {
      // The forepaws pass inside the hind paws as all four fold under the belly.
      width = front ? .34 : .41;
      reach += front ? -.87 : .69;
    } else if (front) {
      // Keep both front paws planted steadily on the item when dragging, at natural arm length.
      const reachOut = gripping ? .82 : .86*stretch;
      width = .444 + 1.14*high - .084*(gripping ? 1 : stretch) - .11*hit - .185*(sit+rest);
      reach += -.78 + .39*sit + .22*rest - reachOut - .22*high - 1.01*hit;
      step += high*(both ? 2.7 : 2.49);
    } else {
      width = .368 + .17*sit + .049*rest + (both ? -.104 : .047)*rear;
      reach += .695 - .61*sit - .36*rest - .28*rear + .12*stretch + (carrying ? .12 : 0);
      if (both) step += .18*rear;
    }
    // Compensate for torso squash at the IK target so the supporting foot stays planted.
    const height = pivot + (.235 + step - pivot)/squash;
    const target: Vec = [side*width*footScale, height + .2*tuck, -reach*(1 - .47*tuck)*footScale];
    return { target, curl: high + .65*tuck + curl };
  }));
  const tailLift = gallop ? .56 + .185*sin(phase-.26) : carrying ? .92 + .05*sin(2*phase) : .85 + .08*stretch - .21*rear - .91*fall - .17*mouth;
  return {
    action, t, breath, rest, sit, stretch, tuck,
    root: { yaw: yaw + turn, pitch: somersault, roll, pivot, squash,
      lift: -.12*tuck - .34*fall*sin(roll)**2 },
    pelvis, chest, head: { pos: head, pitch, yaw: look + .82*nest, roll: tilt - .25*nest + (carrying ? .04*sin(phase) : 0) },
    legs, ears, eyes: { closed, happy, dizzy }, mouth,
    tail: { phase: phase - .38*rear, lift: tailLift, ...(gallop && { trail: 1 }),
      curl: 1.44 + 3.12*nest, ground: clamp(rest + sit + tuck), nest, swish: 0 },
  };
}

export type PetPose = ReturnType<typeof samplePose>;
export const wrapAngle = (rad: number) => Math.atan2(sin(rad), cos(rad));
export const mixAngle = (a: number, b: number, t: number) => a + t*wrapAngle(b - a);

// Layer a paw swat over idle, walk, or run so Cooper keeps striding and turning
// while clicking around, matching the Cat Cursor playground controller.
export function overlaySwatPose(
  base: PetPose,
  swat: 'pawLeft' | 'pawRight' | 'pawBoth',
  time: number,
  moving: number,
  chained = false,
): PetPose {
  const direction = base.root.yaw * 4 / PI;
  const hit = samplePose(swat, direction, time);
  const p = clamp(moving);
  if (p < .005) return hit;
  const rest = samplePose(swat, direction, 0);
  const t = hit.t;
  const pawWeight = (chained ? 1 : smooth(t, 0, .1)) * (1 - smooth(t, .76, 1));
  const addVec = (b: Vec, h: Vec, r: Vec, w: number): Vec => [
    b[0] + (h[0] - r[0]) * w,
    b[1] + (h[1] - r[1]) * w,
    b[2] + (h[2] - r[2]) * w,
  ];
  const strikeLegs = swat === 'pawBoth' ? [0, 2] : swat === 'pawLeft' ? [0] : [2];
  const legWeight = 1 - p;
  const pelvisWeight = 1 - .55 * p;
  const chestWeight = 1 - .3 * p;
  const headWeight = 1 - .15 * p;
  const rootWeight = 1 - .6 * p;
  return {
    ...base,
    action: swat,
    t,
    root: {
      ...base.root,
      squash: mix(base.root.squash, hit.root.squash, rootWeight),
    },
    pelvis: addVec(base.pelvis, hit.pelvis, rest.pelvis, pelvisWeight),
    chest: addVec(base.chest, hit.chest, rest.chest, chestWeight),
    head: {
      pos: addVec(base.head.pos, hit.head.pos, rest.head.pos, headWeight),
      pitch: base.head.pitch + (hit.head.pitch - rest.head.pitch) * headWeight,
      yaw: base.head.yaw + (hit.head.yaw - rest.head.yaw) * headWeight,
      roll: base.head.roll + (hit.head.roll - rest.head.roll) * headWeight,
    },
    legs: base.legs.map((leg, i) => strikeLegs.includes(i)
      ? { target: between(leg.target, hit.legs[i].target, pawWeight), curl: mix(leg.curl, hit.legs[i].curl, pawWeight) }
      : { target: addVec(leg.target, hit.legs[i].target, rest.legs[i].target, legWeight),
          curl: leg.curl + (hit.legs[i].curl - rest.legs[i].curl) * legWeight }),
    ears: base.ears.map((ear, i) => ({
      pitch: ear.pitch + (hit.ears[i].pitch - rest.ears[i].pitch) * headWeight,
      splay: ear.splay + (hit.ears[i].splay - rest.ears[i].splay) * headWeight,
    })),
    tail: {
      ...base.tail,
      lift: base.tail.lift + (hit.tail.lift - rest.tail.lift) * headWeight,
    },
  };
}

// Blend targets before solving IK. This keeps paws connected through direction and gait changes.
export function blendPose(a: PetPose, b: PetPose, t: number): PetPose {
  const m = (x: number, y: number) => mix(x, y, t);
  const angle = (x: number, y: number) => mixAngle(x, y, t);
  const rotate = (x: PetPose['head'] | PetPose['root'], y: PetPose['head'] | PetPose['root']) => ({
    yaw: angle(x.yaw, y.yaw), pitch: angle(x.pitch, y.pitch), roll: angle(x.roll, y.roll),
  });
  return { ...b, breath: m(a.breath, b.breath), rest: m(a.rest, b.rest), sit: m(a.sit, b.sit),
    stretch: m(a.stretch, b.stretch), tuck: m(a.tuck, b.tuck),
    root: { ...rotate(a.root, b.root), pivot: m(a.root.pivot, b.root.pivot), lift: m(a.root.lift, b.root.lift),
      squash: m(a.root.squash, b.root.squash) },
    pelvis: between(a.pelvis, b.pelvis, t), chest: between(a.chest, b.chest, t),
    head: { ...rotate(a.head, b.head), pos: between(a.head.pos, b.head.pos, t) },
    legs: b.legs.map((leg, i) => ({ target: between(a.legs[i].target, leg.target, t), curl: m(a.legs[i].curl, leg.curl) })),
    ears: b.ears.map((ear, i) => ({ pitch: angle(a.ears[i].pitch, ear.pitch), splay: angle(a.ears[i].splay, ear.splay) })),
    eyes: { closed: m(a.eyes.closed, b.eyes.closed), happy: m(a.eyes.happy, b.eyes.happy), dizzy: m(a.eyes.dizzy, b.eyes.dizzy) },
    mouth: m(a.mouth, b.mouth),
    tail: { phase: angle(a.tail.phase, b.tail.phase), lift: angle(a.tail.lift, b.tail.lift),
      trail: m(a.tail.trail ?? 0, b.tail.trail ?? 0),
      curl: m(a.tail.curl, b.tail.curl), ground: m(a.tail.ground, b.tail.ground), nest: m(a.tail.nest, b.tail.nest),
      swish: m(a.tail.swish ?? 0, b.tail.swish ?? 0) },
  };
}

// Quintic Hermite decay from CatController (C2-continuous in pose value & velocity).
function hermite(dur: number, t: number): [number, number] {
  const u = Math.min(1, t / dur);
  const u3 = u * u * u, u4 = u3 * u, u5 = u4 * u;
  return [1 - 10 * u3 + 15 * u4 - 6 * u5, (u - 6 * u3 + 8 * u4 - 3 * u5) * dur];
}

// Channel layout for inertialization (51 channels; angles wrapped along shortest arc; tail decays 1.6x slower).
const POSE_CHANNELS = 51;
const ANGLE_CHANNEL = new Uint8Array(POSE_CHANNELS);
for (const i of [6, 7, 8, 18, 19, 20, 40, 41, 42, 43, 44, 45]) ANGLE_CHANNEL[i] = 1;
const TAIL_START = 44;

function packPose(pose: PetPose, worldYaw: number, out: Float64Array) {
  let k = 0;
  out[k++] = pose.breath; out[k++] = pose.rest; out[k++] = pose.sit; out[k++] = pose.stretch; out[k++] = pose.tuck;
  out[k++] = pose.mouth;
  // Store action-local yaw so world heading never double-blends or drifts on locked actions.
  out[k++] = wrapAngle(pose.root.yaw - worldYaw);
  out[k++] = pose.root.pitch; out[k++] = pose.root.roll;
  out[k++] = pose.root.pivot; out[k++] = pose.root.squash; out[k++] = pose.root.lift;
  out[k++] = pose.pelvis[0]; out[k++] = pose.pelvis[1]; out[k++] = pose.pelvis[2];
  out[k++] = pose.chest[0]; out[k++] = pose.chest[1]; out[k++] = pose.chest[2];
  out[k++] = pose.head.yaw; out[k++] = pose.head.pitch; out[k++] = pose.head.roll;
  out[k++] = pose.head.pos[0]; out[k++] = pose.head.pos[1]; out[k++] = pose.head.pos[2];
  for (let i = 0; i < 4; i++) {
    const leg = pose.legs[i];
    out[k++] = leg.target[0]; out[k++] = leg.target[1]; out[k++] = leg.target[2]; out[k++] = leg.curl;
  }
  out[k++] = pose.ears[0].pitch; out[k++] = pose.ears[0].splay;
  out[k++] = pose.ears[1].pitch; out[k++] = pose.ears[1].splay;
  out[k++] = pose.tail.phase; out[k++] = pose.tail.lift;
  out[k++] = pose.tail.trail ?? 0; out[k++] = pose.tail.curl;
  out[k++] = pose.tail.ground; out[k++] = pose.tail.nest; out[k++] = pose.tail.swish ?? 0;
}

function unpackPose(template: PetPose, worldYaw: number, v: Float64Array): PetPose {
  let k = 0;
  const breath = v[k++], rest = clamp(v[k++]), sit = clamp(v[k++]), stretch = clamp(v[k++]), tuck = clamp(v[k++]);
  const mouth = clamp(v[k++]);
  const root = {
    yaw: worldYaw + v[k++], pitch: v[k++], roll: v[k++],
    pivot: v[k++], squash: clamp(v[k++], .4, 2), lift: v[k++],
  };
  const pelvis: Vec = [v[k++], v[k++], v[k++]];
  const chest: Vec = [v[k++], v[k++], v[k++]];
  const headYaw = v[k++], headPitch = v[k++], headRoll = v[k++];
  const head = { yaw: headYaw, pitch: headPitch, roll: headRoll, pos: [v[k++], v[k++], v[k++]] as Vec };
  const legs = [0, 1, 2, 3].map(() => {
    const x = v[k++], y = v[k++], z = v[k++], curl = clamp(v[k++], 0, 2);
    return { target: [x, y, z] as Vec, curl };
  });
  const ears = [
    { pitch: v[k++], splay: v[k++] },
    { pitch: v[k++], splay: v[k++] },
  ];
  const tail = {
    phase: v[k++], lift: v[k++], trail: clamp(v[k++]),
    curl: v[k++], ground: clamp(v[k++]), nest: clamp(v[k++]), swish: v[k++],
  };
  return { ...template, breath, rest, sit, stretch, tuck, mouth, root, pelvis, chest, head, legs, ears, tail };
}

/** C2-continuous pose inertialization matching CatController's quintic Hermite decay. */
export class PoseInertializer {
  private curr = new Float64Array(POSE_CHANNELS);
  private prev = new Float64Array(POSE_CHANNELS);
  private target = new Float64Array(POSE_CHANNELS);
  private offset = new Float64Array(POSE_CHANNELS);
  private velocity = new Float64Array(POSE_CHANNELS);
  private primed = false;
  private prevDt = 1 / 60;
  private active: { dur: number; t: number; fresh: boolean } | null = null;

  reset() {
    this.primed = false;
    this.active = null;
  }

  trigger(dur: number) {
    if (!this.primed || dur <= 0) return;
    this.active = { dur, t: 0, fresh: true };
  }

  apply(pose: PetPose, worldYaw: number, dt: number): PetPose {
    packPose(pose, worldYaw, this.target);
    if (!this.primed) {
      this.curr.set(this.target);
      this.prev.set(this.target);
      this.primed = true;
      return pose;
    }
    if (this.active) {
      const a = this.active;
      if (a.fresh) {
        a.fresh = false;
        const step = Math.max(this.prevDt, 1 / 240);
        for (let i = 0; i < POSE_CHANNELS; i++) {
          let d = this.curr[i] - this.target[i];
          let v = this.curr[i] - this.prev[i];
          if (ANGLE_CHANNEL[i]) { d = wrapAngle(d); v = wrapAngle(v); }
          v /= step;
          const cap = 3 * Math.abs(d) / a.dur;
          this.offset[i] = d;
          this.velocity[i] = v * d > 0 ? Math.sign(v) * Math.min(Math.abs(v), cap * .5)
            : Math.sign(v) * Math.min(Math.abs(v), cap);
        }
      }
      a.t += dt;
      const body = hermite(a.dur, a.t);
      const tail = hermite(a.dur * 1.6, a.t);
      for (let i = 0; i < POSE_CHANNELS; i++) {
        const h = i >= TAIL_START ? tail : body;
        this.target[i] += this.offset[i] * h[0] + this.velocity[i] * h[1];
      }
      if (a.t >= a.dur * 1.6) this.active = null;
    }
    this.prev.set(this.curr);
    this.curr.set(this.target);
    if (dt > 1e-4) this.prevDt = dt;
    return unpackPose(pose, worldYaw, this.target);
  }
}

/**
 * Critically damped spring turning (with 180-degree flip hysteresis) and
 * 4-substep secondary motion (acceleration lean, banking, tail swish, look-ahead),
 * ported from CatController (RA + oV).
 */
export class MotionPhysics {
  yaw = 0;
  yawVel = 0;
  private flipLock = 0;
  private vx = 0; private vz = 0;
  private tx = 0; private tz = 0;
  private ax = 0; private az = 0;
  private tailX = 0; private tailV = 0;
  private lookYaw = 0;
  private weight = 1;

  reset(yaw = this.yaw) {
    this.yaw = wrapAngle(yaw);
    this.yawVel = 0;
    this.flipLock = 0;
    this.vx = this.vz = this.tx = this.tz = this.ax = this.az = 0;
    this.tailX = this.tailV = this.lookYaw = 0;
    this.weight = 1;
  }

  snap(yaw: number) {
    this.yaw = wrapAngle(yaw);
    this.yawVel = 0;
    this.flipLock = 0;
  }

  steer(targetYaw: number, dt: number, stiffness = 21, maxVel = 17) {
    let diff = wrapAngle(targetYaw - this.yaw);
    if (Math.abs(diff) > 2.6 && !this.flipLock) this.flipLock = sin(this.yaw) > 0 ? -1 : 1;
    if (Math.abs(diff) > 2.4 && this.flipLock && Math.sign(diff) !== this.flipLock) diff += tau * this.flipLock;
    else this.flipLock = Math.abs(diff) > .6 ? Math.sign(diff) : 0;
    const accel = stiffness * stiffness * diff - 2 * stiffness * this.yawVel;
    this.yawVel = clamp(this.yawVel + accel * dt, -maxVel, maxVel);
    this.yaw = wrapAngle(this.yaw + this.yawVel * dt);
    return this.yaw;
  }

  /** Apply CatController-style secondary inertia (lean, bank, tail swish, look-ahead). */
  applySecondary(pose: PetPose, dt: number, velX: number, velZ: number, targetYaw: number, activeWeight: number): PetPose {
    this.weight += (activeWeight - this.weight) * (1 - Math.exp(-dt / .09));
    const sub = dt / 4;
    for (let i = 0; i < 4; i++) {
      this.vx += (velX - this.vx) * (1 - Math.exp(-sub / .03));
      this.vz += (velZ - this.vz) * (1 - Math.exp(-sub / .03));
      this.ax += ((this.vx - this.tx) * 300 - this.ax * 17) * sub;
      this.az += ((this.vz - this.tz) * 300 - this.az * 17) * sub;
      this.tx += this.ax * sub;
      this.tz += this.az * sub;
      this.tailV += ((clamp(this.yawVel, -9, 9) * .075 - this.tailX) * 210 - this.tailV * 13) * sub;
      this.tailX += this.tailV * sub;
    }
    const w = this.weight;
    const speedMag = Math.hypot(velX, velZ);
    const lookTarget = w > .5 && speedMag > 3
      ? clamp(wrapAngle(targetYaw - this.yaw), -.65, .65) * .65
      : 0;
    this.lookYaw += (lookTarget - this.lookYaw) * (1 - Math.exp(-dt / .055));
    if (w < .005) return pose;

    const c = cos(this.yaw), s = sin(this.yaw);
    const jx = this.tx - this.vx, jz = this.tz - this.vz;
    const fwd = .22 * Math.tanh((jx * s + jz * c) * .04) * w;
    const lat = .14 * Math.tanh((jx * c - jz * s) * .032) * w;
    const swish = .75 * Math.tanh(this.tailX / .75) * w;
    const headLook = this.lookYaw * w;

    return {
      ...pose,
      pelvis: [pose.pelvis[0] + lat * .3, pose.pelvis[1], pose.pelvis[2] + fwd * .4],
      chest: [pose.chest[0] + lat * .6, pose.chest[1] - Math.abs(fwd) * .12, pose.chest[2] + fwd * .8],
      head: {
        pos: [pose.head.pos[0] + lat * 1.1, pose.head.pos[1] - Math.abs(fwd) * .24, pose.head.pos[2] + fwd * 1.3],
        pitch: pose.head.pitch + fwd * .48,
        yaw: pose.head.yaw + headLook,
        roll: pose.head.roll - lat * .45 - headLook * .12,
      },
      ears: pose.ears.map(ear => ({
        ...ear,
        pitch: ear.pitch + Math.max(0, -fwd) * .45,
      })),
      tail: {
        ...pose.tail,
        swish: (pose.tail.swish ?? 0) + swish,
        lift: pose.tail.lift + .22 * Math.tanh(fwd * 1.1),
      },
    };
  }
}
