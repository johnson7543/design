import { clamp, smooth, tau, type Point } from './motion.js';
import { difference, spec, type Coat, type Pose } from './rig.js';
import { facialMask, surface } from './surface.js';

export type Pen = CanvasRenderingContext2D;
export type XY = Pick<Point, 'x' | 'y'>;
export const ink = '#000000', paper = '#fffcfa', gold = '#fbbf24';
export function ellipse(x: number, y: number, rx: number, ry = rx, angle = 0) {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, angle, 0, tau);
  return path;
}
export function fill(ctx: Pen, path: Path2D, paint: string | CanvasGradient) {
  ctx.fillStyle = paint;
  ctx.fill(path);
}
export function stroke(ctx: Pen, path: Path2D, paint: string, width: number) {
  ctx.strokeStyle = paint;
  ctx.lineWidth = width;
  ctx.stroke(path);
}
export function line(points: XY[]) {
  const path = new Path2D();
  for (const { x, y } of points) path.lineTo(x, y);
  return path;
}

const { atan2, sin, cos, hypot } = Math;

function visibility(p: Pose, u: number, v: number) {
  const [rx,ry,rz] = spec.skull;
  const x = sin(u)*cos(v), y = sin(v), z = cos(u)*cos(v);
  const pt = p.face(x*rx,y*ry,z*rz);
  const normal = difference(p.face(x/rx,y/ry,z/rz), p.head);
  const d = normal.depth / hypot(normal.x,normal.y,normal.depth);
  return smooth(d, .055, .32)*smooth(pt.depth-surface.depth(pt.x,pt.y,~facialMask), -.02, .08);
}

function eye(ctx: Pen, p: Pose, side: number, coat: Coat) {
  const u = spec.eyeAz*side + clamp(p.lookX ?? 0, -1, 1)*.11;
  const v = spec.eyeEl + clamp(p.lookY ?? 0, -1, 1)*.08;
  const alpha = visibility(p,u,v);
  if (!alpha) return;
  const [rx,ry,rz] = spec.skull;
  const project = (x: number, y: number) => {
    const a = u+x/rx, b = v-y/ry;
    return p.face(rx*sin(a)*cos(b),ry*sin(b),rz*cos(a)*cos(b));
  };
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (p.dizzy > .47) {
    const spiral = new Path2D();
    for (let i=0; i<=45; i++) {
      const angle = 2.4*tau*i/45 + p.t*tau*2;
      const pt = project(.2*i/45*cos(angle),.2*i/45*sin(angle));
      spiral.lineTo(pt.x, pt.y);
    }
    stroke(ctx, spiral, coat.eye, .038);
  } else if (p.closed > .77) {
    const lid = new Path2D(), bend = p.happy > .25 ? -1 : 1;
    for (let i=-8; i<=8; i++) {
      const pt = project(.021*i, bend*(.064-.00155*i*i));
      lid.lineTo(pt.x,pt.y);
    }
    stroke(ctx, lid, coat.lid, .056);
  } else {
    const disk = (r: number, paint: string) => {
      const path = new Path2D();
      for (let i=0; i<32; i++) {
        const pt = project(1.02*r*cos(tau*i/32), r*sin(tau*i/32)*(1-1.04*p.closed));
        path.lineTo(pt.x,pt.y);
      }
      path.closePath();
      fill(ctx, path, paint);
    };
    disk(spec.eyeRadius,coat.eye);
    disk(spec.eyeRadius-.055,coat.pupil);
  }
  ctx.restore();
}

function mouth(ctx: Pen, p: Pose, coat: Coat) {
  if (p.mouth <= .08) return;
  const alpha = visibility(p,0,-.28);
  if (!alpha) return;
  const top = p.face(0,1,0), lip = p.face(0,-.26,.74);
  const front = p.face(0,0,1);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(lip.x,lip.y);
  ctx.rotate(atan2(top.x-p.head.x,p.head.y-top.y));
  ctx.scale(clamp((front.depth-p.head.depth)*1.14,.14,1)*(.82+.3*p.mouth), p.mouth*1.08);
  const opening = new Path2D('M-.256 .04 C-.26 -.092 .26 -.092 .256 .04 C.23 .429 -.23 .429 -.256 .04');
  fill(ctx, opening, coat.mouth);
  ctx.clip(opening);
  fill(ctx, ellipse(0, .287, .186, .117), coat.tongue);
  fill(ctx, new Path2D('M-.22 -.045 L-.167 .097 Q-.148 .119 -.137 .083 L-.103 -.057 M.22 -.045 L.167 .097 Q.148 .119 .137 .083 L.103 -.057'), '#fffaf3');
  ctx.restore();
}

export function paintCat(ctx: Pen, p: Pose, coat: Coat, pixels: number) {
  surface.build(p, pixels);
  ctx.save();
  surface.paint(ctx, coat, pixels < 89);
  eye(ctx,p,1,coat);
  eye(ctx,p,-1,coat);
  mouth(ctx,p,coat);
  ctx.restore();
}
export function bones(ctx: Pen, p: Pose, small: boolean) {
  const joints = new Set<Point>();
  function chain(points: Point[], paint: string) {
    const path = line(points);
    stroke(ctx, path, '#0f172a', small ? .165 : .085);
    stroke(ctx, path, paint, small ? .09 : .047);
    for (const point of points) joints.add(point);
  }
  chain([p.body[0], ...p.tail], '#d98eaf');
  for (const leg of p.legs) {
    chain([p.body[leg.front ? 2 : 0], leg.root, leg.knee, leg.foot, leg.toe], leg.side > 0 ? '#3a8ef5' : '#ea6157');
  }
  for (const ear of p.ears) chain([p.head, ear.base, ear.tip], '#40ad5a');
  chain(p.body, gold);
  if (!small) for (const joint of joints) {
    const dot = ellipse(joint.x, joint.y, .056);
    fill(ctx, dot, '#fffaf3');
    stroke(ctx, dot, '#0f172a', .022);
  }
}
