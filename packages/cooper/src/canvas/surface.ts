import { Contours } from './contours.js';
import { clamp, mix, type Point } from './motion.js';
import { interpolate, spec, type Coat, type Pose } from './rig.js';

const { sqrt, abs, max } = Math;
const cell = 12;
const bit = (part: number) => 1 << part;
export const headPart = 7;
export const facialMask = bit(headPart) | bit(8) | bit(9);
const width = new Float32Array(4096);

function quadratic(a: Point, b: Point, c: Point, t: number) {
  return interpolate(interpolate(a,b,t), interpolate(b,c,t), t);
}

// Screen-space covariance, inverse conic and depth gradient for each primitive.
// A front-surface query is a conditional ellipsoid cross section at (x, y).
export class Surface {
  private contours = new Contours();
  private data = new Float32Array(196*cell);
  private end = 0;

  private stamp(part: number, p: Point, xx: number, xy: number, yy: number,
    xz: number, yz: number, zz: number, blend: number) {
    const det = xx*yy-xy*xy;
    const a = yy/det, b = -xy/det, c = xx/det;
    const gx = a*xz+b*yz, gy = b*xz+c*yz;
    const rx = sqrt(xx), ry = sqrt(yy);
    const buf = this.data, i = this.end;
    buf[i] = bit(part); buf[i+1] = p.x; buf[i+2] = p.y; buf[i+3] = p.depth;
    buf[i+4] = rx; buf[i+5] = ry; buf[i+6] = a; buf[i+7] = b; buf[i+8] = c;
    buf[i+9] = gx; buf[i+10] = gy; buf[i+11] = sqrt(max(0, zz-gx*xz-gy*yz));
    this.end += cell;
    this.contours.stamp(part, p.x, p.y, rx, ry, a, b, c, blend);
  }

  // Stretch a sphere along the local tangent of the joint chain.
  private bead(part: number, p: Point, r: number, from: Point, to: Point, length: number, blend = .059) {
    const x = to.x-from.x, y = to.y-from.y, z = to.depth-from.depth;
    const d = length*length/(x*x+y*y+z*z+1e-8), rr = r*r;
    this.stamp(part, p, rr+d*x*x, d*x*y, rr+d*y*y, d*x*z, d*y*z, rr+d*z*z, blend);
  }

  private segment(part: number, a: Point, b: Point, r: number, s: number, steps: number, bend?: Point) {
    const step = Math.hypot(b.x-a.x, b.y-a.y, b.depth-a.depth)/steps;
    for (let j=0; j<=steps; j++) {
      const t = j/steps;
      const center = bend ? quadratic(a, bend, b, t) : interpolate(a,b,t);
      this.bead(part, center, mix(r,s,t), a, b, .56*step);
    }
  }

  build(p: Pose, pixels: number) {
    this.end = 0;
    const grid = this.contours;
    grid.reset(pixels);
    const [hip, mid, chest, neck, head] = p.body;
    const lift = { ...mid, y: mid.y-.076 };
    this.segment(1, hip, chest, spec.pelvis+.023*p.breath+.19*p.sit, spec.chest+.023*p.breath+.075*p.sit, 8, lift);
    this.segment(1, chest, head, spec.neck+.045+.06*p.sit, spec.neck-.03+.05*p.sit, 5, neck);
    grid.merge(1, .19);
    for (let j=0; j<p.tail.length-1; j++) {
      const a = p.tail[j], b = p.tail[j+1];
      for (let i = 0; i<3; i++) {
        const f = (j+i/3)/(p.tail.length-1);
        this.bead(2, interpolate(a,b,i/3), mix(spec.tailRoot,spec.tailTip,f**.9), a,b,.082,.028);
      }
    }
    const tip = p.tail.at(-1)!;
    this.bead(2, tip, spec.tailTip, tip,tip,0,.025);
    grid.merge(2, .126);
    p.legs.forEach(({ front, root, knee, foot, toe }, i) => {
      const part = 3+i;
      const midR = front ? .272 : .295 + .085*p.sit;
      this.segment(part, root, knee, front ? spec.front : spec.back+.125*p.sit, midR, 4);
      this.segment(part, knee, foot, midR, spec.paw, 4);
      this.segment(part, foot, toe, spec.paw, spec.foot, 2);
      grid.merge(part, .155);
    });
    const [a,b,c] = p.headAxes;
    this.stamp(headPart, head,
      a.x*a.x+b.x*b.x+c.x*c.x, a.x*a.y+b.x*b.y+c.x*c.y, a.y*a.y+b.y*b.y+c.y*c.y,
      a.x*a.depth+b.x*b.depth+c.x*c.depth, a.y*a.depth+b.y*b.depth+c.y*c.depth,
      a.depth**2+b.depth**2+c.depth**2, .1);
    grid.merge(headPart, .16);
    p.ears.forEach(({ base, tip }, i) => {
      for (let j=0; j<=12; j++) {
        const t = j/12;
        const radius = .044 + .275*(1-t**1.22);
        this.bead(8+i, interpolate(base, tip, t), radius, base, tip, .054, .03);
      }
      grid.merge(8+i, spec.earBlend);
    });
  }

  depth(x: number, y: number, mask = -1, padding = 0) {
    const data = this.data;
    let best = -Infinity;
    for (let i=0; i<this.end; i+=cell) {
      if (!(mask & data[i])) continue;
      const dx = x-data[i+1], dy = y-data[i+2];
      if (abs(dx)>data[i+4]+padding || abs(dy)>data[i+5]+padding) continue;
      const q = dx*dx*data[i+6] + 2*dx*dy*data[i+7] + dy*dy*data[i+8];
      if (q > 1 + padding*2/data[i+4]) continue;
      const depth = data[i+3] + dx*data[i+9] + dy*data[i+10] + data[i+11]*sqrt(max(0, 1-q));
      best = max(best, depth);
    }
    return best;
  }

  paint(ctx: CanvasRenderingContext2D, coat: Coat, small: boolean) {
    const path = new Path2D();
    this.contours.trace(0, (x,y,n) => {
      path.moveTo((x[0]+x[n-1])*.5, (y[0]+y[n-1])*.5);
      for (let i=0; i<n; i++) {
        const j = (i+1)%n;
        path.quadraticCurveTo(x[i], y[i], (x[i]+x[j])*.5, (y[i]+y[j])*.5);
      }
      path.closePath();
    });
    ctx.strokeStyle = coat.sticker;
    ctx.lineWidth = 2*spec.outline;
    ctx.stroke(path);
    ctx.fillStyle = coat.fur;
    ctx.fill(path, 'evenodd');
    ctx.clip(path, 'evenodd');
    if (small) return;
    ctx.fillStyle = coat.rim;
    // Ears melt into the skull. Keep creases along the cheeks, limbs and tail.
    for (let part=2; part<=headPart; part++) {
      this.contours.trace(part, (x, y, n) => {
        const own = bit(part);
        const others = part === headPart ? ~facialMask : ~own;
        let visible = false;
        for (let i=0; i<n; i++) {
          const back = this.depth(x[i], y[i], others);
          const front = this.depth(x[i], y[i], own, .046);
          const contrast = back === -Infinity ? 0 : clamp((front-back-.028)*2.9);
          width[i] = contrast*(part === headPart ? .018 : .015);
          if (contrast > 0) visible = true;
        }
        if (!visible) return;
        // Taper the crease into the fur near the two occlusion boundaries.
        const rim = new Path2D();
        for (const side of [1,-1]) {
          for (let k=0; k<n; k++) {
            const i = side > 0 ? k : n-1-k, prev = (i+n-1)%n, next = (i+1)%n;
            const dx = x[next]-x[prev], dy = y[next]-y[prev];
            const r = (width[prev]+width[i]*2+width[next])*.25*side/(sqrt(dx*dx+dy*dy)+1e-8);
            rim.lineTo(x[i]-dy*r, y[i]+dx*r);
          }
        }
        rim.closePath();
        ctx.fill(rim);
      });
    }
  }
}
export const surface = new Surface();
