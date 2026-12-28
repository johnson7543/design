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
export type Vec = [number, number, number];
export type Point = { x: number; y: number; depth: number };
export function between(a: Vec, b: Vec, t: number): Vec {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

// Build an articulated pose in local coordinates (+X left, +Y up, +Z forward).
// Each action modifies the same joints. Rotating the root also rotates the face,
// feet and tail, including the asymmetric movements that would be lost by mirroring.
export function samplePose(action: Action, direction: number, time: number) {
  const t = phaseAt(action, time);
  const phase = tau*t, yaw = direction*PI/4;
  const ramp = (a: number, b: number) => smooth(t, a, b);
  const pulse = (a: number, b: number, c: number) => ramp(a, b) - ramp(b, c);
  const run = action === 'run', moving = run || action === 'walk';
  const paw = action.startsWith('paw'), both = action === 'pawBoth';
  const raise = paw ? pulse(0, .29, .51) : 0;
  const strike = paw ? Math.pow(pulse(.30, .51, 1), .7) : 0;
  const breath = actions[action].loop ? sin(phase) : 0;
  let sit = Number(action === 'sit' || action === 'loading'), rest = Number(action === 'sleep');
  let stretch = 0, happy = 0, dizzy = 0, mouth = 0, blink = 0;
  let look = 0, tilt = 0, nod = .032*breath;
  let turn = 0, somersault = 0, roll = 0, sway = 0, bounce = 0, tuck = 0, fall = 0;

  switch (action) {
    case 'idle':
    case 'sit':
      look = .35*pulse(.05, .27, .55) - .25*pulse(.64, .78, 1);
      tilt = .18*pulse(.10, .30, .55) - .095*pulse(.70, .78, .97);
      blink = pulse(.42, .47, .525);
      nod -= .07*pulse(.54, .72, 1);
      break;
    case 'loading':
      look = .32*sin(phase);
      nod = .11*cos(phase*2);
      tilt = -.24*sin(phase);
      break;
    case 'meow':
      mouth = Math.pow(pulse(0, .43, .96), .47);
      happy = smooth(mouth, .31, .62);
      nod = -.22*mouth;
      bounce = .08*mouth;
      tilt = .11*sin(phase);
      break;
    case 'lieDown':
      sit = ramp(0, .39) - ramp(.42, .94);
      rest = ramp(.41, .96);
      break;
    case 'wake':
      rest = 1 - ramp(.12, .72);
      stretch = pulse(.26, .68, 1)*(1-rest);
      mouth = .85*pulse(.16, .35, .54);
      nod = -.45*mouth;
      break;
    case 'stretch':
      stretch = Math.pow(pulse(0, .45, 1), .68);
      break;
    case 'purr360':
      turn = tau*ramp(.03, .97);
      happy = Math.pow(pulse(0, .4, 1), .35);
      tilt = .14*sin(phase*3);
      bounce = .14*sin(phase*4)**2;
      sway = .08*sin(phase*4);
      break;
    case 'spinFall':
      turn = tau*2*ramp(.025, .58);
      dizzy = ramp(.22, .42) - ramp(.82, .96);
      tilt = .22*sin(phase*4);
      bounce = .18*sin(phase*4)**2*pulse(0, .35, .57);
      fall = ramp(.49, .66) - ramp(.84, 1);
      roll = fall*PI/2 + .21*pulse(.6, .66, .72);
      rest = .34*fall;
      break;
    case 'roll':
      // Pitch about the line through the shoulders. Keep the chin and paws
      // tucked through contact so the same motion also works in reverse.
      somersault = tau*ramp(.06, .94);
      tuck = ramp(0, .24) - ramp(.76, 1);
      rest = tuck*.68;
      blink = tuck;
      break;
    case 'walk':
    case 'run':
      bounce = (run ? .145 : .05)*(1 - cos((run ? 1 : 2)*phase));
      sway = .039*sin(phase);
      nod = (run ? .08 : .046)*cos(phase*2);
      break;
    default:
      // Turn out slightly while lifting so the near paw clears the cheek in diagonal views.
      turn = -(both ? .36 : .19)*raise*sin(yaw)*(1 + .86*cos(yaw));
      sway = (raise*.125 - strike*.11)*(both ? 0 : action === 'pawLeft' ? 1 : -1);
      nod = .17*strike - .11*raise;
  }

  const nest = action === 'roll' || action === 'spinFall' ? 0 : rest;
  const closed = Math.max(blink, smooth(nest, .41, .84), stretch**.6, happy);
  const rear = raise*(both ? 1 : .35);
  const pitch = -.22 + nod + rest*.27 + stretch*.42 - rear*.18 + .94*tuck;
  const rise = bounce + .035*breath;
  const pelvis: Vec = [sway, 1.21 + rise - .56*sit - .58*rest + .14*stretch, -.64 + .35*sit + .27*rest + .19*tuck + .18*rear];
  const chest: Vec = [-sway, 1.35 + rise + .04*sit - .73*rest - .62*stretch + .35*rear - .44*strike,
    .65 - .52*sit - .4*rear - .26*rest + .12*strike - .19*tuck];
  const head: Vec = [chest[0] - .21*nest, chest[1] + .78 + .035*breath - .59*rest - .48*stretch - .13*strike,
    chest[2] + .37 - .21*sit - .19*rear + .16*stretch - .17*tuck];
  const ears = [1, -1].map(side => {
    const twitch = side > 0 ? pulse(.09, .155, .21) : pulse(.71, .78, .83);
    return { pitch: .14*twitch - .42*tuck, splay: .11 + .28*twitch + .17*rest + .21*mouth };
  });
  const legs = [1, -1].flatMap(side => [true, false].map(front => {
    const reaching = front && (both || (side > 0 ? action === 'pawLeft' : action === 'pawRight'));
    const high = reaching ? raise : 0, hit = reaching ? strike : 0;
    let reach = 0, step = 0;
    if (moving || action === 'purr360') {
      // Constant speed during stance. A gallop offsets the paws of each pair.
      const cycle = (t + (side < 0 ? run ? .105 : .5 : 0) + (front ? 0 : .48)) % 1;
      const stride = run ? .88 : moving ? .41 : .12;
      const stance = run ? .35 : .57;
      const swing = (cycle - stance)/(1 - stance);
      reach = stride * (swing < 0 ? 2*cycle/stance - 1 : cos(PI*swing));
      step = (run ? .34 : moving ? .235 : .125) * Math.max(0, sin(PI*swing));
    }
    // Open the paws to either side on the lift, then bring them together at contact.
    const width = front ? .444 + (both ? 1.14 : .89)*high - .044*stretch - .17*hit - .185*(sit+rest)
      : .368 + .17*sit + .049*rest + .047*rear;
    reach += front ? -.78 + .39*sit + .22*rest - 1.04*stretch - (both ? .47 : .68)*high - .93*hit
      : .695 - .61*sit - .36*rest - .18*rear;
    step += front ? high*(both ? 2.51 : 2.39) + .32*fall : .095*rear;
    const target: Vec = [side*width, .238 + step + .17*tuck, -reach*(1 - .47*tuck)];
    return { target, curl: high + .65*tuck };
  }));
  return {
    action, t, breath, rest, sit, stretch, tuck,
    root: { yaw: yaw + turn, pitch: somersault, roll, pivot: 1.01, squash: 1 - .05*strike - .07*tuck,
      lift: -.12*tuck - .245*fall*sin(roll)**2 },
    pelvis, chest, head: { pos: head, pitch, yaw: look + .82*nest, roll: tilt - .25*nest },
    legs, ears, eyes: { closed, happy, dizzy }, mouth,
    tail: { phase: phase*(moving ? 2 : 1) - .38*rear, lift: .71 - 1.11*rear - (run ? .74 : moving ? .22 : 0),
      curl: 1.48 + 2.2*nest + 1.58*tuck, ground: clamp(rest + sit + tuck), nest },
  };
}

export type PetPose = ReturnType<typeof samplePose>;
export const mixAngle = (a: number, b: number, t: number) => a + t*Math.atan2(sin(b-a), cos(b-a));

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
      curl: m(a.tail.curl, b.tail.curl), ground: m(a.tail.ground, b.tail.ground), nest: m(a.tail.nest, b.tail.nest) },
  };
}
