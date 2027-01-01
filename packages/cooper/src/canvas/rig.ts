import { between, clamp, mix, smooth, type PetPose, type Point, type Vec } from './motion.js';

export const spec = {
  elevation: 22,
  skull: [.935, .725, .775] as Vec,
  pelvis: .665, chest: .655, neck: .49,
  upper: .515, fore: .495, thigh: .505, shin: .48,
  front: .325, back: .372, paw: .235, foot: .215,
  tailN: 10, tailLength: 2.34, tailRoot: .192, tailTip: .074,
  outline: .13, earBlend: .115, eyeAz: .462, eyeEl: .035, eyeRadius: .216,
};
export interface Coat {
  fur: string; rim: string; sticker: string; eye: string; pupil: string; lid: string;
  mouth: string; tongue: string;
}
export const black: Coat = {
  fur: '#000000', rim: '#bfbfbc6e', sticker: '#fffcfa', eye: '#fbbf24', pupil: '#000000', lid: '#fbbf24',
  mouth: '#8c2016', tongue: '#f3aa96',
};
export const cocoa: Coat = { ...black, fur: '#3f352b', rim: '#c6ae8da6', eye: '#88eeff',
  lid: '#eed883' };

export function palette(coat: 'black' | 'cocoa' | Coat) {
  return coat === 'black' ? black : coat === 'cocoa' ? cocoa : coat;
}

const { cos, sin, hypot, sqrt } = Math;
const add = (a: Vec, b: Vec): Vec => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const scale = (a: Vec, k: number): Vec => [a[0]*k, a[1]*k, a[2]*k];
const diff = (a: Vec, b: Vec): Vec => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a: Vec, b: Vec) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const unit = (v: Vec) => scale(v, 1/(hypot(...v) || 1));
export const difference = (a: Point, b: Point): Point => ({ x: a.x-b.x, y: a.y-b.y, depth: a.depth-b.depth });
export const interpolate = (a: Point, b: Point, t: number): Point =>
  ({ x: mix(a.x,b.x,t), y: mix(a.y,b.y,t), depth: mix(a.depth,b.depth,t) });

function rotation({ yaw, pitch, roll }: { yaw: number; pitch: number; roll: number }) {
  const c = cos(yaw), s = sin(yaw), u = cos(roll), v = sin(roll), w = cos(pitch), h = sin(pitch);
  return ([x,y,z]: Vec): Vec => {
    const up = y*w - z*h, fwd = y*h + z*w;
    const across = x*u + up*v;
    return [across*c + fwd*s, up*u - x*v, fwd*c - across*s];
  };
}

// Law of cosines in a plane selected by the elbow or knee pole.
export function solveLeg(root: Vec, target: Vec, front: boolean, side: number) {
  const delta = diff(target, root), length = hypot(...delta);
  const axis: Vec = length > 1e-6 ? unit(delta) : [0, -1, 0];
  const pole: Vec = [side*.09, -.17, front ? -1 : 1];
  const orthogonal = diff(pole, scale(axis, dot(pole, axis)));
  const bend: Vec = hypot(...orthogonal) > .0001 ? unit(orthogonal) : unit([0, -axis[2], axis[1]]);
  const upper = front ? spec.upper : spec.thigh, lower = front ? spec.fore : spec.shin;
  const extension = clamp(length / (.985*(upper+lower)), 1, 1.7);
  const a = upper*extension, b = lower*extension;
  const reach = clamp(length, Math.abs(a-b)+.001, .985*(a+b));
  const along = (a*a + reach*reach - b*b)/(2*reach);
  const offset = sqrt(Math.max(0, a*a - along*along));
  const knee = add(root, add(scale(axis, along), scale(bend, offset)));
  return { knee, foot: add(root, scale(axis, reach)) };
}

export function solve(p: PetPose, elevation = spec.elevation) {
  const e = elevation*Math.PI/180;
  const c = cos(e), s = sin(e);
  const project = ([x,up,z]: Vec): Point => ({ x, y: z*s - up*c, depth: z*c + up*s });
  const rotate = rotation(p.root), headRotation = rotation(p.head);
  const k = 1/sqrt(p.root.squash), pivot = p.root.pivot;
  const linear = ([x,y,z]: Vec) => rotate([x*k, y*p.root.squash, z*k]);
  const offset: Vec = [0, pivot + p.root.lift, 0];
  const world = ([x,y,z]: Vec) => add(linear([x, y-pivot, z]), offset);
  const axes = ([rx,ry,rz]: Vec) => [linear(headRotation([rx,0,0])), linear(headRotation([0,ry,0])), linear(headRotation([0,0,rz]))];
  const headAxes = axes(spec.skull);
  const headFloor = hypot(...headAxes.map(axis => axis[1]));
  offset[1] += Math.max(0, spec.pelvis - world(p.pelvis)[1], spec.chest - world(p.chest)[1],
    headFloor - world(p.head.pos)[1]);
  const onFloor = ([x,,z]: Vec) => project([x,0,z]);
  const skull = world(p.head.pos), hip = world(p.pelvis), chest = world(p.chest);
  const face = (x: number, y: number, z: number) => project(add(skull, linear(headRotation([x,y,z]))));
  const head = project(skull);
  const body = [hip, between(hip, chest, .5), chest, between(chest, skull, .48), skull].map(project);
  const ears = p.ears.map((ear, i) => {
    const side = i ? -1 : 1;
    const height = .47 - .16*p.tuck;
    const len = .85;
    return { side, base: face(side*.52, height, -.04),
      tip: face(side*(.52+len*sin(ear.splay)), height+len*cos(ear.splay)-.14*p.tuck, ear.pitch-.075) };
  });
  const legs = p.legs.map(({ target, curl }, i) => {
    const side = i < 2 ? 1 : -1, front = i%2 === 0;
    const lifted = front ? smooth(target[1] - spec.paw, .35, .85)*(1 - clamp(curl)) : 0;
    const root = add(front ? p.chest : p.pelvis, [side*(front ? .403 : .36), -.06 - .16*lifted, 0]);
    const solved = solveLeg(root, target, front, side);
    const foot = world(solved.foot), knee = world(solved.knee);
    foot[1] = Math.max(foot[1], spec.paw);
    knee[1] = Math.max(knee[1], spec.paw);
    const groundToe = linear([0, -.025+.17*curl, .188-.124*curl]);
    const foreDir = unit(diff(foot, knee));
    const raisedToe = scale(foreDir, .21);
    const toe = add(foot, between(groundToe, raisedToe, lifted));
    toe[1] = Math.max(toe[1], spec.foot);
    return { side, front, high: curl, root: project(world(root)), foot: project(foot), knee: project(knee),
      toe: project(toe), ground: onFloor(foot), step: foot[1]-spec.paw };
  });

  // Project the lower front paw onto the body's centerline. The grip stays
  // fixed as the other paw lifts, even when Cooper turns around the item.
  const grip = () => {
    const i = legs[0].step < legs[2].step ? 0 : 2;
    return difference(legs[i].toe, project(linear([p.legs[i].target[0], 0, 0])));
  };

  const tail: Point[] = [];
  const { phase, lift, ground, nest, curl, trail = 0, swish = 0, hook = 1 } = p.tail;
  // The root follows the upper-back rump. Unhook the tip at a run and send the
  // wave down the chain without changing segment lengths mid-stride.
  const upright = smooth(lift, .48, .85)*(1 - trail)*(1 - ground);
  const root = .29 + .16*upright + trail*.095*cos(phase-.44);
  let knot = world(add(p.pelvis, [0, .05 + .10*upright - .14*p.sit - .14*p.rest, -root]));
  const raisedTail = smooth(lift, .48, .85)*(1-trail)*hook;
  const segment = (spec.tailLength + .14*trail)/(spec.tailN-1);
  const flick = trail*.44*sin(phase-.63);
  for (let i=0; i<spec.tailN; i++) {
    const f = i/(spec.tailN-1);
    const radius = mix(spec.tailRoot, spec.tailTip, f);
    knot[1] = Math.max(radius, knot[1]);
    tail.push(project(knot));
    const wag = sin(phase - f*2.7 + trail*.73);
    const angle = lift + raisedTail*(.94*f + .13*sin(phase*2 - 3*f))
      + (.05 + .1*f)*wag + flick*(f-.5);
    const side = clamp((.19+.22*f)*(1-.28*trail)*wag - swish*(.35+.45*f), -.88, .88);
    const arc = sqrt(1-side*side);
    const raised: Vec = [side, arc*sin(angle), -arc*cos(angle)];
    const az = .42 + .31*nest + curl*f + (.32-.28*nest)*wag;
    const dip = -.69 + .59*f + (1.28 + .55*sin(phase*2-2.7*f))*f**3 - .92*nest*f;
    const resting: Vec = [sin(az)*cos(dip), sin(dip), -cos(az)*cos(dip)];
    let tangent = between(raised, resting, ground);
    if (p.tuck) {
      // Wrap the tail around the rounded back during a somersault.
      const wrap = 2.1 - 3.6*f;
      tangent = between(tangent, [.24*wag, sin(wrap), cos(wrap)], p.tuck);
    }
    tangent = rotate(tangent);
    if (tangent[1] < 0) tangent[1] *= smooth(knot[1], radius, radius+.15);
    knot = add(knot, scale(unit(tangent), segment));
  }
  return { ...p.eyes, action: p.action, t: p.t, yaw: p.root.yaw, mouth: p.mouth, spinner: p.spinner,
    rest: p.rest, sit: p.sit, breath: p.breath, face, head, headAxes: headAxes.map(project),
    body, ears, legs, grip, tail, ground: onFloor(between(hip, chest, .5)), altitude: (hip[1]+chest[1])/2 };
}
export type Pose = ReturnType<typeof solve>;

// Use the same projected contact point for the cursor and the impact marks.
export function pawImpact(p: Pose) {
  const [left, , right] = p.legs;
  if (p.action === 'pawBoth') return interpolate(left.foot, right.foot, .5);
  return (p.action === 'pawLeft' ? left : right).foot;
}
