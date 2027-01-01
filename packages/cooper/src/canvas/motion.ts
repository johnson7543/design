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
  walk: { stride: .625, stance: .59, ease: 2.4, rate: 3.5, frontMid: .76, backMid: -.70 },
  run:  { stride: .57,  stance: .27, ease: 2.9, rate: 4.6, frontMid: .87, backMid: -.69 },
};

export function gaitStride(gait: keyof typeof gaits) {
  const { stride, stance } = gaits[gait];
  return 2 * stride / stance;
}

// Normalized [0..1] progress across Cooper's two airborne run flight phases, or -1 on ground.
export function runAirPhase(t: number) {
  const p = ((t % 1) + 1) % 1;
  if (p > .34 && p < .43) return (p - .34) / .09;
  if (p > .78) return (p - .78) / .22;
  return -1;
}

export function strideDuration(gait: keyof typeof gaits, distance: number) {
  const { stride, stance } = gaits[gait];
  return actions[gait].duration * distance * stance / (2*stride);
}

// Pointer events can arrive in bursts. Keep the feet in phase with the travelled
// distance, limiting very fast drags to the same cadence as a free run.
export const maxWalkRate = gaits.walk.rate * actions.walk.duration;
export const maxRunRate = gaits.run.rate * actions.run.duration;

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

// Keep both front paws raised steadily onto the item while the hind legs walk,
// and hold the same raised push while breathing when paused.
export function sampleDragPose(direction: number, time: number, moving: boolean) {
  return buildPose(moving ? 'run' : 'stretch', direction, moving ? time : heldStretchTime(time), true);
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
      nod = carrying ? .04*sin(phase*2) : .06*stretch*sin(phase*2);
      bounce = carrying ? .024*sin(phase) : .045*stretch*cos(phase*2);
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
        bounce = .042*sin(2*phase + .6);
        sway = .048*sin(phase);
        nod = .08 - .028*sin(2*phase);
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
  const groundStretch = carrying ? 0 : stretch;
  const pitch = -.22 + nod + rest*.27 + groundStretch*.16 + (carrying ? .15 : 0) - rear*.14 + .94*tuck;
  // The hips rise before the shoulders. Lengthen the spine at takeoff.
  const hips = gallop ? .14*cos(phase+.75) - .02 : carrying ? .75*bounce : bounce;
  const shoulders = gallop ? .145*bound - .075
    : action === 'walk' ? .054*sin(2*phase + .1)
    : carrying ? .45*bounce : bounce;
  const extension = gallop ? .17*bound - .01 : 0;
  const pelvis: Vec = [sway, 1.16 + hips + .026*breath - .45*sit - .49*rest + .18*groundStretch + (carrying ? .19 : 0),
    -.65 + .37*sit + .27*rest + .19*tuck + .095*rear - extension - .12*groundStretch - (carrying ? .21 : 0)];
  const chest: Vec = [carrying ? -.2*sway : -sway, 1.27 + shoulders + .035*breath + .21*sit - .62*rest - .51*groundStretch + .39*rear - .51*strike - (carrying ? .27 : 0),
    .62 - .46*sit - .4*rear - .26*rest + .18*strike - .19*tuck + extension - .02*groundStretch - (carrying ? .12 : 0)];
  const head: Vec = [carrying ? -.15*sway : chest[0] - .16*nest,
    carrying ? 2.02 + .25*bounce + .026*breath : chest[1] + .77 + .026*breath - .59*rest - .22*groundStretch - .14*strike + .23*sit,
    carrying ? .64 : chest[2] + .33 - .14*sit - .15*rear + .06*groundStretch - .17*tuck];
  if (gallop) {
    // Rise into the long reach, then make a smaller rebound as the paws gather.
    head[1] = 2.03 + .158*cos(phase-1.97) + .098*cos(phase*2+1.72);
    head[2] += .097 + .03*bound;
  } else if (moving && !carrying) head[1] -= .55*shoulders;
  const ears = [1, -1].map(side => {
    const twitch = run || carrying ? 0 : (side > 0 ? pulse(.09, .155, .21) : pulse(.71, .78, .83))*(1-.72*nest);
    const trail = gallop ? -.15 + .12*cos(phase+.08*side)
      : carrying ? -.11 + (moving ? .04*sin(phase*2+side) : 0)
      : moving ? .065*sin(phase*2+side) : .14*twitch;
    return { pitch: trail - .42*tuck - .19*strike, splay: .10 + .24*twitch + .17*rest + .24*mouth + (carrying ? .04 : 0) };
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
      // When dragging, raise both front paws steadily onto the upper edge of the item.
      const reachOut = gripping ? .84 : .84*groundStretch;
      width = gripping ? .26 : .435 + 1.14*high - .084*groundStretch - .11*hit - .155*(sit+rest);
      reach += -.76 + .20*sit + .22*rest - reachOut - .22*high - 1.01*hit;
      step += gripping ? 1.15 : high*(both ? 2.7 : 2.49);
      if (gripping) curl = 0;
    } else {
      width = .38 + .20*sit + .049*rest + (both ? -.104 : .047)*rear;
      reach += .70 - .62*sit - .36*rest - .28*rear + .14*groundStretch + (carrying ? .34 : 0);
      if (both) step += .18*rear;
    }
    // Compensate for torso squash at the IK target so the supporting foot stays planted.
    const height = pivot + (.235 + step - pivot)/squash;
    const target: Vec = [side*width*footScale, height + .2*tuck, -reach*(1 - .47*tuck)*footScale];
    return { target, curl: high + .65*tuck + curl };
  }));
  const tailLift = gallop ? .56 + .185*sin(phase-.26)
    : carrying ? 1.44 + (moving ? .04*sin(2*phase) : .03*sin(phase))
    : .92 + .26*groundStretch - .21*rear - .91*fall - .17*mouth;
  return {
    action, t, breath, rest, sit, stretch, tuck,
    root: { yaw: yaw + turn, pitch: somersault, roll, pivot, squash,
      lift: -.12*tuck - .34*fall*sin(roll)**2 },
    pelvis, chest, head: { pos: head, pitch, yaw: look + .82*nest,
      roll: tilt - .25*nest + (carrying ? (moving ? .035 : .02)*sin(phase) : 0) },
    legs, ears, eyes: { closed, happy, dizzy, lookX: 0, lookY: 0 }, mouth,
    spinner: undefined as { alpha: number; phase: number } | undefined,
    tail: { phase: phase - .38*rear, lift: tailLift,
      ...(gallop ? { trail: 1 } : groundStretch > .05 ? { trail: .3*groundStretch } : {}),
      ...(carrying ? { hook: .22 } : {}),
      curl: 1.44 + 3.12*nest, ground: clamp(rest + sit + tuck + .35*fall), nest, swish: 0 },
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

// Layer a meow expression and speech balloon over idle, walk, or run so Cooper
// can vocalize without interrupting movement (matching Cat Cursor's scream overlay).
export function overlayMeowPose(base: PetPose, time: number, moving: number): PetPose {
  const direction = base.root.yaw * 4 / PI;
  const full = samplePose('meow', direction, time);
  const p = clamp(moving);
  if (p < .005) return full;
  const rest = samplePose('meow', direction, 0);
  const addVec = (b: Vec, h: Vec, r: Vec, w: number): Vec => [
    b[0] + (h[0] - r[0]) * w,
    b[1] + (h[1] - r[1]) * w,
    b[2] + (h[2] - r[2]) * w,
  ];
  const mouth = Math.max(base.mouth, full.mouth * (1 + .06 * sin(time * 41)));
  const headW = 1 - .25 * p;
  const chestW = 1 - .5 * p;
  return {
    ...base,
    action: 'meow',
    t: full.t,
    mouth,
    chest: addVec(base.chest, full.chest, rest.chest, chestW),
    head: {
      pos: addVec(base.head.pos, full.head.pos, rest.head.pos, headW),
      pitch: base.head.pitch + (full.head.pitch - rest.head.pitch) * headW,
      yaw: base.head.yaw + (full.head.yaw - rest.head.yaw) * headW,
      roll: base.head.roll + (full.head.roll - rest.head.roll) * headW + .025 * full.mouth * sin(time * 53),
    },
    ears: base.ears.map((ear, i) => ({
      pitch: ear.pitch + (full.ears[i].pitch - rest.ears[i].pitch) * headW,
      splay: ear.splay + (full.ears[i].splay - rest.ears[i].splay) * headW,
    })),
    eyes: {
      ...base.eyes,
      closed: Math.max(base.eyes.closed, full.eyes.closed),
      happy: Math.max(base.eyes.happy, full.eyes.happy),
    },
    tail: {
      ...base.tail,
      lift: base.tail.lift + (full.tail.lift - rest.tail.lift) * headW,
    },
  };
}

// Pick the incoming walk/run phase whose 4 paw positions best match the current feet (CatController FA).
export function matchGaitPhase(gait: 'walk' | 'run', current: PetPose | undefined, fallbackTime: number) {
  if (!current) return startTime('idle', gait, fallbackTime);
  const dur = actions[gait].duration;
  let best = 0, bestErr = Infinity;
  for (let i = 0; i < 24; i++) {
    const sample = samplePose(gait, 0, i / 24 * dur);
    let err = 0;
    for (let k = 0; k < 4; k++) {
      const dz = current.legs[k].target[2] - sample.legs[k].target[2];
      const dy = current.legs[k].target[1] - sample.legs[k].target[1];
      err += dz * dz + 2 * dy * dy;
    }
    if (err < bestErr) {
      bestErr = err;
      best = i / 24;
    }
  }
  return best * dur;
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
    eyes: { closed: m(a.eyes.closed, b.eyes.closed), happy: m(a.eyes.happy, b.eyes.happy), dizzy: m(a.eyes.dizzy, b.eyes.dizzy),
      lookX: m(a.eyes.lookX ?? 0, b.eyes.lookX ?? 0), lookY: m(a.eyes.lookY ?? 0, b.eyes.lookY ?? 0) },
    mouth: m(a.mouth, b.mouth),
    tail: { phase: angle(a.tail.phase, b.tail.phase), lift: angle(a.tail.lift, b.tail.lift),
      trail: m(a.tail.trail ?? 0, b.tail.trail ?? 0), hook: m(a.tail.hook ?? 1, b.tail.hook ?? 1),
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

// Channel layout for inertialization (52 channels; angles wrapped along shortest arc; tail decays 1.6x slower).
const POSE_CHANNELS = 52;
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
  out[k++] = pose.tail.trail ?? 0; out[k++] = pose.tail.hook ?? 1; out[k++] = pose.tail.curl;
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
    phase: v[k++], lift: v[k++], trail: clamp(v[k++]), hook: clamp(v[k++]),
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

  get isActive() {
    return this.active !== null;
  }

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
 * CatController-faithful 2D pursuit, critically damped spring turning (with
 * 180-degree flip hysteresis and reverse U-turn arc steering), 50 ms sliding
 * pointer velocity, and 4-substep secondary inertia (RA + b + oq + oV).
 */
export class MotionPhysics {
  yaw = 0;
  yawVel = 0;
  targetYaw = 0;
  posX = 0;
  posZ = 0;
  bodyVx = 0;
  bodyVz = 0;
  bodySpeed = 0;
  private prevTx = 0;
  private prevTz = 0;
  private positioned = false;
  private flipLock = 0;
  private backPressure = 0;
  private backSteer = false;
  private turnSide = 0;
  private dashing = false;
  private hist: Array<{ x: number; y: number; t: number }> = [];
  private vx = 0; private vz = 0;
  private tx = 0; private tz = 0;
  private ax = 0; private az = 0;
  private tailX = 0; private tailV = 0;
  private lookYaw = 0;
  private eyeX = 0; private eyeY = 0;
  private weight = 1;
  private feet: Array<{
    x: number; z: number; rx: number; rz: number; h: number; down: boolean;
    step: { u: number; dur: number; x: number; z: number; tx?: number; tz?: number; h: number } | null;
  } | null> = [null, null, null, null];

  reset(yaw = this.yaw) {
    this.yaw = this.targetYaw = wrapAngle(yaw);
    this.yawVel = 0;
    this.flipLock = 0;
    this.positioned = false;
    this.bodyVx = this.bodyVz = this.bodySpeed = 0;
    this.backPressure = 0;
    this.backSteer = false;
    this.turnSide = 0;
    this.dashing = false;
    this.hist.length = 0;
    this.vx = this.vz = this.tx = this.tz = this.ax = this.az = 0;
    this.tailX = this.tailV = this.lookYaw = this.eyeX = this.eyeY = 0;
    this.weight = 1;
    this.feet.fill(null);
  }

  /** Clear world-space foot pins (e.g., on teleport or anchor jump). */
  resetFeet() {
    this.feet.fill(null);
  }

  snap(yaw: number) {
    this.yaw = this.targetYaw = wrapAngle(yaw);
    this.yawVel = 0;
    this.flipLock = 0;
    this.backPressure = 0;
    this.backSteer = false;
    this.turnSide = 0;
    this.dashing = false;
  }

  /** Place Cooper immediately at rest behind target (in rig units) without flying in. */
  anchor(targetX: number, targetZ: number, leash: number) {
    this.posX = targetX - leash * sin(this.yaw);
    this.posZ = targetZ - leash * cos(this.yaw);
    this.prevTx = targetX;
    this.prevTz = targetZ;
    this.positioned = true;
    this.bodyVx = this.bodyVz = this.bodySpeed = 0;
  }

  /** Reset pointer velocity history to the current cursor location. */
  clearHistory(x?: number, y?: number, now?: number) {
    this.hist.length = 0;
    if (x !== undefined && y !== undefined && now !== undefined) {
      this.hist.push({ x, y, t: now });
    }
  }

  /** Sync world position from an externally placed pose (e.g., exiting drag). */
  syncPosition(posX: number, posZ: number, targetX: number, targetZ: number) {
    this.posX = posX;
    this.posZ = posZ;
    this.prevTx = targetX;
    this.prevTz = targetZ;
    this.positioned = true;
  }

  /** Record a CSS-pixel pointer sample for CatController's 50 ms velocity window. */
  recordPointer(x: number, y: number, now: number, prevX?: number, prevY?: number) {
    const h = this.hist;
    const last = h[h.length - 1];
    if (prevX !== undefined && prevY !== undefined && (!last || now - last.t > 55)) {
      h.push({ x: prevX, y: prevY, t: now - 16 });
    }
    const t = last && now < last.t ? last.t : now;
    h.push({ x, y, t });
    if (h.length > 160) h.splice(0, 80);
  }

  /** 50 ms sliding-window pointer velocity in CSS px/s (exact CatController b()). */
  pointerVelocity(now: number) {
    const h = this.hist;
    if (h.length < 2) return { vx: 0, vy: 0 };
    const latest = h[h.length - 1];
    if (now - latest.t > 120) return { vx: 0, vy: 0 };
    const cutoff = Math.max(now, latest.t) - 50;
    let i = h.length - 1;
    while (i > 0 && h[i].t > cutoff) i--;
    let ref = h[i];
    if (ref.t < cutoff && i + 1 < h.length) {
      const next = h[i + 1];
      const f = clamp((cutoff - ref.t) / Math.max(1, next.t - ref.t));
      ref = next.t - ref.t > 120 ? next : { x: mix(ref.x, next.x, f), y: mix(ref.y, next.y, f), t: cutoff };
    }
    return { vx: (latest.x - ref.x) / .05, vy: (latest.y - ref.y) / .05 };
  }

  steer(targetYaw: number, dt: number, stiffness = 21, maxVel = 17) {
    this.targetYaw = targetYaw;
    let diff = wrapAngle(targetYaw - this.yaw);
    if (Math.abs(diff) > 2.6 && !this.flipLock) this.flipLock = sin(this.yaw) > 0 ? -1 : 1;
    if (Math.abs(diff) > 2.4 && this.flipLock && Math.sign(diff) !== this.flipLock) diff += tau * this.flipLock;
    else this.flipLock = Math.abs(diff) > .6 ? Math.sign(diff) : 0;
    const accel = stiffness * stiffness * diff - 2 * stiffness * this.yawVel;
    this.yawVel = clamp(this.yawVel + accel * dt, -maxVel, maxVel);
    this.yaw = wrapAngle(this.yaw + this.yawVel * dt);
    return this.yaw;
  }

  /**
   * Substepped (<= 6 ms) CatController pursuit + smooth curve lead-ahead +
   * reverse U-turn arc steering. Coordinates and velocities are in Cooper rig units.
   */
  pursue(targetX: number, targetZ: number, ptrVx: number, ptrVz: number, dt: number, leash: number, locked: boolean) {
    if (!this.positioned) this.anchor(targetX, targetZ, leash);
    if (locked || dt < 1e-5) {
      const follow = dt > 0 ? 1 - Math.exp(-dt / .05) : 1;
      this.posX = mix(this.posX, targetX - leash * sin(this.yaw), follow);
      this.posZ = mix(this.posZ, targetZ - leash * cos(this.yaw), follow);
      this.bodyVx = this.bodyVz = 0;
      this.bodySpeed *= Math.exp(-dt / .045);
      this.yawVel *= Math.exp(-dt / .05);
      this.backPressure = 0;
      this.backSteer = false;
      this.turnSide = 0;
      this.dashing = false;
      this.prevTx = targetX;
      this.prevTz = targetZ;
      return { forward: 0, lateral: 0, speed: this.bodySpeed, mag: 0 };
    }
    const steps = Math.max(1, Math.ceil(dt / .006));
    const sub = dt / steps;
    const ptrSpeed = Math.hypot(ptrVx, ptrVz);
    const stepDist = Math.hypot(targetX - this.prevTx, targetZ - this.prevTz);
    const jump = stepDist > leash * 2;
    if (jump && ptrSpeed > .5) {
      this.dashing = true;
      this.targetYaw = Math.atan2(ptrVx, ptrVz);
    } else if (stepDist > .01) {
      this.dashing = false;
    }
    let sumVx = 0, sumVz = 0;
    for (let k = 1; k <= steps; k++) {
      const f = this.dashing ? 1 : k / steps;
      const ax = mix(this.prevTx, targetX, f);
      const az = mix(this.prevTz, targetZ, f);
      let dx = ax - this.posX, dz = az - this.posZ;
      let dist = Math.hypot(dx, dz) || 1e-6;

      // When reversing swiftly toward Cooper, immediately steer into the pointer's velocity.
      if (!this.backSteer && this.backPressure > .32 && ptrSpeed > 5) this.backSteer = true;
      if (this.backSteer && (ptrSpeed < 3.2 || dx * ptrVx + dz * ptrVz > .3 * leash * ptrSpeed)) {
        this.backSteer = false;
      }

      // Anticipate turns using smoothed velocity lead-ahead (clamped to 1.6x leash).
      if (!this.dashing) {
        const leadTime = mix(.045, .115, smooth(ptrSpeed, 6.8, 19.1));
        let lx = ptrVx * leadTime, lz = ptrVz * leadTime;
        const leadLen = Math.hypot(lx, lz);
        const maxLead = 1.6 * leash;
        if (leadLen > maxLead) { lx *= maxLead / leadLen; lz *= maxLead / leadLen; }
        const aimX = dx + lx, aimZ = dz + lz;
        const deadzone = mix(.45, .2, smooth(ptrSpeed, 6.8, 19.1)) * leash;
        if (this.backSteer && ptrSpeed > .5) {
          this.targetYaw = Math.atan2(ptrVx, ptrVz);
        } else if (ptrSpeed > .25 && Math.hypot(aimX, aimZ) > deadzone) {
          this.targetYaw = Math.atan2(aimX, aimZ);
        }
      }
      this.steer(this.targetYaw, sub, 21, 17);

      const startX = this.posX, startZ = this.posZ;
      // Elastic leash pull when pointer pulls past reach.
      if (dist > leash) {
        const excess = dist - leash;
        const remain = Math.min(excess * Math.exp(-sub / .026), 1.5);
        const pull = excess - remain;
        this.posX += (dx / dist) * pull;
        this.posZ += (dz / dist) * pull;
        if (remain < .05 * leash) this.dashing = false;
      } else {
        this.dashing = false;
      }

      // Gentle reposition inside leash + graceful sideways arc on 180-degree reversals.
      // Orbit toward targetYaw (not stale mid-turn yaw) so turning never stalls halfway.
      dx = ax - this.posX;
      dz = az - this.posZ;
      dist = Math.hypot(dx, dz) || 1e-6;
      if (!this.dashing && dist <= leash * 1.2) {
        const S = sin(this.yaw), C = cos(this.yaw);
        const tS = sin(this.targetYaw), tC = cos(this.targetYaw);
        const align = dist < .45 * leash ? 1 : smooth((dx * tS + dz * tC) / dist, -.1, .7);
        const ex = dx - leash * tS, ez = dz - leash * tC;
        const err = Math.hypot(ex, ez);
        const backCap = 9.1 * align * (1 - .92 * smooth(ptrSpeed, 11.8, 31.8))
          * (dist < leash + .025 ? 1 : .4) * (this.backSteer ? .15 : 1);
        const backAlpha = smooth(this.backPressure, .18, .59) * (1 - smooth(ptrSpeed, 4.3, 5.7));
        const dotFwd = ptrVx * S + ptrVz * C;
        const repos = (1 - .85 * backAlpha * smooth(-dotFwd, .18, 1.14))
          * Math.min(err * (1 - Math.exp(-sub / .06)), backCap * sub);
        if (err > 1e-6) {
          this.posX += (ex / err) * repos;
          this.posZ += (ez / err) * repos;
        }
        if (dotFwd < -.18) {
          this.backPressure = Math.min(2.73, this.backPressure - dotFwd * sub);
          const latPtr = ptrVx * C - ptrVz * S;
          if (Math.abs(latPtr) > .3 * ptrSpeed ? this.backPressure < .45 : !this.turnSide) {
            this.turnSide = Math.abs(latPtr) > .3 * ptrSpeed ? (latPtr > 0 ? -1 : 1) : (S > 0 ? 1 : -1);
          }
          const arc = Math.min(5.5 * backAlpha * -dotFwd, 19.5) * sub;
          this.posX += C * arc * this.turnSide;
          this.posZ -= S * arc * this.turnSide;
        } else {
          this.backPressure = Math.max(0, this.backPressure - 1.8 * sub - Math.max(0, dotFwd) * sub);
          if (!this.backPressure) this.turnSide = 0;
        }
      } else {
        this.backPressure = Math.max(0, this.backPressure - 1.8 * sub);
        if (!this.backPressure) this.turnSide = 0;
      }
      sumVx += (this.posX - startX) / sub;
      sumVz += (this.posZ - startZ) / sub;
    }
    this.bodyVx = sumVx / steps;
    this.bodyVz = sumVz / steps;
    this.prevTx = targetX;
    this.prevTz = targetZ;

    const S = sin(this.yaw), C = cos(this.yaw);
    const forward = this.bodyVx * S + this.bodyVz * C;
    const lateral = this.bodyVx * C - this.bodyVz * S;
    const mag = Math.hypot(this.bodyVx, this.bodyVz);
    this.bodySpeed += (Math.hypot(forward, .45 * lateral) - this.bodySpeed) * (1 - Math.exp(-dt / .045));
    return { forward, lateral, speed: this.bodySpeed, mag };
  }

  /** True when heading, pursuit position, foot steps, and secondary springs are all at rest. */
  settled(targetX: number, targetZ: number, leash: number) {
    if (!this.positioned) return true;
    const ex = targetX - leash * sin(this.yaw) - this.posX;
    const ez = targetZ - leash * cos(this.yaw) - this.posZ;
    const stepping = this.feet.some(f => f && (f.step !== null || Math.hypot(f.rx, f.rz) > .02));
    return !stepping && Math.abs(this.yawVel) < .02 && this.bodySpeed < .05
      && Math.hypot(ex, ez) < .02 && Math.abs(this.tailX) < .01
      && Math.abs(this.lookYaw) < .01 && Math.abs(this.eyeX) < .02 && Math.abs(this.eyeY) < .02;
  }

  /**
   * World-space foot pinning & alternating step-in-place (CatController Xq).
   * Prevents grounded paws from sliding while turning in place, slowing down, or resting.
   */
  lockFeet(
    pose: PetPose,
    dt: number,
    clip: Action,
    gait: 'idle' | 'walk' | 'run',
    excludeLegs: number[],
    airLift: number,
    overdrive: number,
  ): PetPose {
    const yaw = pose.root.yaw;
    const c = cos(yaw), s = sin(yaw);
    const allowPin = clip === 'idle' || clip === 'walk' || clip === 'run' || clip === 'sit' || clip === 'loading';
    const lifted = airLift > .055 || !allowPin;
    const almostStill = this.bodySpeed < .63 && Math.abs(this.yawVel) < .6;
    const stepDur = clamp(.17 - (Math.hypot(this.bodyVx, this.bodyVz * .8) + Math.abs(this.yawVel) * .9) * .0044, .09, .17);
    const pending: Array<{ err: number; i: number }> = [];
    const activeSteps = this.feet.filter(f => f?.step).length;
    const base: Array<{ bx: number; bz: number; curl: number }> = [];

    for (let i = 0; i < 4; i++) {
      const leg = pose.legs[i];
      const bx = this.posX + leg.target[0] * c + leg.target[2] * s;
      const bz = this.posZ - leg.target[0] * s + leg.target[2] * c;
      let f = this.feet[i];
      if (!f) f = this.feet[i] = { x: bx, z: bz, rx: 0, rz: 0, h: 0, down: true, step: null };
      let curl = leg.curl;
      const airbornePose = leg.target[1] > .275;
      if (lifted || airbornePose || excludeLegs.includes(i)) {
        f.step = null;
        f.down = false;
        const decay = Math.exp(-dt / (excludeLegs.includes(i) ? .03 : lifted ? .05 : .04));
        f.rx *= decay;
        f.rz *= decay;
        f.h *= decay;
      } else if (f.step) {
        const st = f.step;
        st.u = Math.min(1, st.u + dt / st.dur);
        const u = smooth(st.u, 0, 1);
        const leadMix = st.tx === undefined ? 1 : 1 - smooth(st.u, .35, .7);
        const leadX = bx + clamp(this.bodyVx * st.dur * .6, -.63, .63);
        const leadZ = bz + clamp(this.bodyVz * st.dur * .6, -.63, .63);
        st.tx = st.tx === undefined ? leadX : mix(st.tx, leadX, leadMix);
        st.tz = st.tz === undefined ? leadZ : mix(st.tz, leadZ, leadMix);
        f.rx = mix(st.x, st.tx, u) - bx;
        f.rz = mix(st.z, st.tz, u) - bz;
        f.h = st.h * sin(PI * st.u);
        curl = Math.max(curl, .5 * sin(PI * st.u));
        if (st.u >= 1) {
          f.step = null;
          f.down = true;
          f.h = 0;
        }
      } else {
        if (f.down) {
          f.rx = f.x - bx;
          f.rz = f.z - bz;
        } else {
          f.down = true;
        }
        f.h *= Math.exp(-dt / .03);
        if (overdrive > 0 && gait !== 'idle') {
          const decay = Math.exp(-dt / .05 * overdrive);
          f.rx *= decay;
          f.rz *= decay;
        }
        pending.push({ err: Math.hypot(f.rx, f.rz * .8), i });
      }
      base.push({ bx, bz, curl });
    }

    pending.sort((a, b) => b.err - a.err);
    const pair = [2, 3, 0, 1];
    const stepAt = almostStill && gait === 'idle' ? .10 : .404;
    const stepMax = .764 * (gait === 'run' ? 1.4 : 1);
    let stepping = activeSteps;
    for (const { err, i } of pending) {
      const f = this.feet[i]!;
      const partnerStepping = !!this.feet[pair[i]]?.step;
      if (err > stepMax || (err > stepAt && stepping < 2 && !partnerStepping)) {
        f.step = { u: 0, dur: err > stepMax ? stepDur * .75 : stepDur, x: f.x, z: f.z, h: clamp(.135 + err * .35, .135, .40) };
        stepping++;
      }
    }

    const legs = pose.legs.map((leg, i) => {
      const f = this.feet[i]!;
      const { bx, bz, curl } = base[i];
      const wx = bx + f.rx;
      const wz = bz + f.rz;
      f.x = wx;
      f.z = wz;
      const dx = wx - this.posX, dz = wz - this.posZ;
      return {
        target: [dx * c - dz * s, leg.target[1] + f.h, dx * s + dz * c] as Vec,
        curl,
      };
    });
    return { ...pose, legs };
  }

  /** Apply dynamic stride stretch, faster-running overdrive posture, and airborne leap lift. */
  applyLocomotionSpeed(
    pose: PetPose,
    stretch: number,
    overdrive: number,
    extraLift: number,
  ): PetPose {
    const isWalk = pose.action === 'walk';
    const isRun = pose.action === 'run';
    if (stretch <= 1.001 && overdrive <= .005 && extraLift <= .001) return pose;
    const legs = (isWalk || isRun) && stretch > 1.001
      ? pose.legs.map((leg, i) => {
          const mid = i % 2 === 0 ? gaits[isRun ? 'run' : 'walk'].frontMid : gaits[isRun ? 'run' : 'walk'].backMid;
          return { ...leg, target: [leg.target[0], leg.target[1], mid + (leg.target[2] - mid) * stretch] as Vec };
        })
      : pose.legs;
    const sprint = isRun ? overdrive : 0;
    return {
      ...pose,
      root: extraLift > .001 ? { ...pose.root, lift: pose.root.lift + extraLift } : pose.root,
      pelvis: sprint > .005 ? [pose.pelvis[0], pose.pelvis[1], pose.pelvis[2] - .06 * sprint] : pose.pelvis,
      chest: sprint > .005 ? [pose.chest[0], pose.chest[1], pose.chest[2] + .07 * sprint] : pose.chest,
      head: sprint > .005
        ? { ...pose.head, pos: [pose.head.pos[0], pose.head.pos[1], pose.head.pos[2] + .08 * sprint] as Vec }
        : pose.head,
      ears: sprint > .005
        ? pose.ears.map(ear => ({ ...ear, pitch: ear.pitch - .08 * sprint }))
        : pose.ears,
      legs,
    };
  }

  /** Advance walk/run phase with CatController stride stretch and faster-running overdrive leaps. */
  stepGait(
    gait: 'walk' | 'run',
    elapsed: number,
    forward: number,
    mag: number,
    speed: number,
    yaw: number,
    dt: number,
  ) {
    const { ease, rate } = gaits[gait];
    const stride = gaitStride(gait);
    const maxStretch = mix(1.32, 1.8, cos(yaw) ** 4);
    const stretch = clamp(speed / (stride * ease), 1, maxStretch);
    const drive = Math.abs(forward) > .4 * mag ? forward
      : gait === 'walk' ? Math.max(Math.abs(forward), Math.abs(this.yawVel) * .45)
      : forward;
    let cycPerSec = drive / (stride * stretch);
    const maxCyc = rate * 1.02;
    const overdrive = gait === 'run' ? smooth(Math.abs(cycPerSec) / maxCyc, 1, 1.25) : 0;
    const phase = phaseAt(gait, elapsed);
    let targetLift = 0;
    if (gait === 'run' && overdrive > 0) {
      const ratio = clamp(Math.abs(cycPerSec) / maxCyc, 1, 4);
      const air = runAirPhase(phase);
      const sign = Math.sign(cycPerSec) || 1;
      cycPerSec = sign * (air >= 0
        ? mix(maxCyc, 2.7, smooth(ratio, 1, 2))
        : maxCyc * mix(1, 1.45, smooth(ratio, 1, 2)));
      targetLift = air >= 0 ? sin(PI * air) * .40 * smooth(ratio, 1, 2.4) : 0;
    } else {
      cycPerSec = clamp(cycPerSec, -maxCyc, maxCyc);
    }
    if (gait === 'run' && Math.abs(cycPerSec) < 1.6) cycPerSec = cycPerSec < -.3 ? cycPerSec : 1.6;
    const dur = actions[gait].duration;
    const nextPhase = ((phase + cycPerSec * dt) % 1 + 1) % 1;
    return { elapsed: nextPhase * dur, stretch, overdrive, targetLift };
  }

  /** Apply CatController-style secondary inertia (lean, bank, tail swish, head & eye gaze). */
  applySecondary(
    pose: PetPose,
    dt: number,
    velX: number,
    velZ: number,
    targetYaw: number,
    activeWeight: number,
    gazeX = 0,
    gazeZ = 0,
    leash = 1.45,
    swatting = false,
  ): PetPose {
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
    const dx = gazeX - this.posX, dz = gazeZ - this.posZ;
    const dist = Math.hypot(dx, dz);
    const speedMag = Math.hypot(velX, velZ);
    let headGoal = 0, exGoal = 0, eyGoal = 0;
    if (w > .5 && dist > .5 * leash) {
      const rel = wrapAngle(Math.atan2(dx, dz) - this.yaw);
      headGoal = clamp(rel, -.85, .85) * (Math.abs(rel) > 2.6 ? .3 : 1) * .72;
      exGoal = clamp(rel * 1.4, -1, 1);
      eyGoal = -clamp((leash - dist) / Math.max(leash, .5), 0, .6) - (swatting ? .35 : 0);
    } else if (w > .5 && speedMag > 1.2) {
      headGoal = clamp(wrapAngle(targetYaw - this.yaw), -.75, .75) * .72;
      exGoal = clamp(headGoal * 1.6, -1, 1);
    }
    const gazeFollow = 1 - Math.exp(-dt / .055);
    this.lookYaw += (headGoal - this.lookYaw) * gazeFollow;
    this.eyeX += (exGoal - this.eyeX) * gazeFollow;
    this.eyeY += (eyGoal - this.eyeY) * gazeFollow;
    if (w < .005) return pose;

    const c = cos(this.yaw), s = sin(this.yaw);
    const jx = this.tx - this.vx, jz = this.tz - this.vz;
    const fwd = .22 * Math.tanh((jx * s + jz * c) * .06) * w;
    const lat = .14 * Math.tanh((jx * c - jz * s) * .048) * w;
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
      eyes: {
        ...pose.eyes,
        lookX: clamp((pose.eyes.lookX ?? 0) + this.eyeX * w, -1, 1),
        lookY: clamp((pose.eyes.lookY ?? 0) + this.eyeY * w, -1, 1),
      },
      tail: {
        ...pose.tail,
        swish: (pose.tail.swish ?? 0) + swish,
        lift: pose.tail.lift + .22 * Math.tanh(fwd * 1.1),
      },
    };
  }
}
