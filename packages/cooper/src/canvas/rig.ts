import { between, clamp, mix, smooth, type PetPose, type Point, type Vec } from './motion.js';

export const spec = {
  elevation: 22,
  skull: [.919, .769, .79] as Vec,
  pelvis: .665, chest: .65, neck: .535,
  upper: .556, fore: .538, thigh: .507, shin: .48,
  front: .289, back: .317, paw: .235, foot: .207,
  tailN: 10, tailLength: 2.26, tailRoot: .155, tailTip: .083,
  outline: .116, earBlend: .185, eyeAz: .406, eyeEl: -.081, eyeRadius: .221,
};
export interface Coat {
  fur: string; rim: string; sticker: string; eye: string; pupil: string; lid: string;
  mouth: string; tongue: string;
}
export const black: Coat = {
  fur: '#000000', rim: '#bfbfbc61', sticker: '#fffcfa', eye: '#fbbf24', pupil: '#000000', lid: '#fbbf24',
  mouth: '#8c2016', tongue: '#f3aa96',
};
export const cocoa: Coat = { ...black, fur: '#3f352b', rim: '#c6ae8da6', eye: '#88eeff',
  lid: '#eed883' };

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
    const height = .43 - .18*p.tuck;
    return { side, base: face(side*.49, height, -.048),
      tip: face(side*(.49+.82*sin(ear.splay)), height+.82*cos(ear.splay)-.14*p.tuck, ear.pitch-.05) };
  });
  const legs = p.legs.map(({ target, curl }, i) => {
    const side = i < 2 ? 1 : -1, front = i%2 === 0;
    const root = add(front ? p.chest : p.pelvis, [side*(front ? .403 : .36), -.06, 0]);
    const solved = solveLeg(root, target, front, side);
    const foot = world(solved.foot), knee = world(solved.knee);
    foot[1] = Math.max(foot[1], spec.paw);
    knee[1] = Math.max(knee[1], spec.paw);
    const toe = add(foot, linear([0, -.025+.17*curl, .188-.124*curl]));
    toe[1] = Math.max(toe[1], spec.foot);
    return { side, front, high: curl, root: project(world(root)), foot: project(foot), knee: project(knee),
      toe: project(toe), ground: onFloor(foot), step: foot[1]-spec.paw };
  });

  const tail: Point[] = [];
  let knot = world(add(p.pelvis, [0,-.12,-.42]));
  const { phase, lift, ground, nest, curl } = p.tail;
  // Curve around the haunch before raising the tip. The sweep is widest
  // when Cooper faces the pointer so the tail stays clear of the ears.
  const sweep = smooth(lift, 0, .55)*(.15 + .7*Math.max(0, cos(p.root.yaw))**4);
  for (let i=0; i<spec.tailN; i++) {
    const f = i/(spec.tailN-1);
    const radius = mix(spec.tailRoot, spec.tailTip, f);
    knot[1] = Math.max(radius, knot[1]);
    tail.push(project(knot));
    const wag = sin(phase - f*2.37);
    const angle = lift + 1.03*sin(f*Math.PI*.89) + .14*sin(phase - f*3)
      - 3.25*sweep*(1 - smooth(f, .42, .8));
    const az = 1.05 + curl*f + .16*wag;
    const dip = -.88 + 1.41*f - .32*nest*f;
    const side = -sweep*(1 - .94*smooth(f, .6, 1)) + (.23 - .19*sweep)*wag;
    const arc = sqrt(1-side*side);
    const raised: Vec = [side, arc*sin(angle), -arc*cos(angle)];
    const resting: Vec = [sin(az)*cos(dip), sin(dip), -cos(az)*cos(dip)];
    let tangent = between(raised, resting, ground);
    if (p.tuck) {
      // Wrap the tail around the rounded back during a somersault.
      const wrap = 2.52 - 3.6*f;
      tangent = between(tangent, [.09*wag, sin(wrap), cos(wrap)], p.tuck);
    }
    tangent = rotate(tangent);
    if (knot[1] <= radius + .05) tangent[1] = Math.max(tangent[1], 0);
    knot = add(knot, scale(unit(tangent), spec.tailLength/(spec.tailN-1)));
  }
  return { ...p.eyes, action: p.action, t: p.t, yaw: p.root.yaw, mouth: p.mouth,
    rest: p.rest, sit: p.sit, breath: p.breath, face, head, headAxes: headAxes.map(project),
    body, ears, legs, tail, ground: onFloor(between(hip, chest, .5)), altitude: (hip[1]+chest[1])/2 };
}
export type Pose = ReturnType<typeof solve>;
