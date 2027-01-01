import { pawContact, samplePose, smooth, tau, type Action, type PetPose } from './motion.js';
import { black, pawImpact, solve, type Coat, type Pose } from './rig.js';
import { origin, span } from './contours.js';
import { bones, paintCat, ellipse, fill, gold, ink, line, paper, stroke, type Pen } from './ink.js';

const { cos, sin, PI } = Math;
export const aspect = .95;


function mark(ctx: Pen, path: Path2D, paint = ink, width = .07) {
  stroke(ctx, path, paper, width + .1);
  stroke(ctx, path, paint, width);
}

function meow(ctx: Pen, p: Pose) {
  const amount = smooth(p.t, .02, .17) - smooth(p.t, .74, .95);
  if (amount < .02) return;
  ctx.save();
  ctx.translate(1.28*p.head.x, -4.03 + .058*cos(p.t*tau*2) + .32*(1-amount));
  const scale = amount*(1+.042*sin(p.t*tau*2.6));
  ctx.scale(scale, scale);
  ctx.rotate(-.063);
  for (const [y, r] of [[.962, .112], [.725, .182], [0, 1.5]]) {
    const balloon = ellipse(0, y, r, r*(y ? .78 : .39));
    mark(ctx, balloon, ink, y ? .062 : .088);
    fill(ctx, balloon, paper);
  }
  // Hand-letter the balloon so embedded apps do not have to load a font.
  const letters = new Path2D('M-1.08 .178 L-1.055 -.162 L-.887 .062 L-.752 -.184 L-.706 .164 M-.355 -.166 L-.566 -.169 L-.567 .172 L-.34 .172 M-.552 -.013 L-.398 -.017 M.129 -.003 C.12 -.251 -.222 -.233 -.221 -.01 C-.223 .238 .131 .244 .129 -.003 M.269 -.169 L.349 .182 L.524 -.106 L.635 .183 L.789 -.147 M1.008 -.156 L.954 .042');
  stroke(ctx, letters, ink, .102);
  fill(ctx, ellipse(.923, .166, .062), ink);
  ctx.restore();
}

function accents(ctx: Pen, p: Pose) {
  const { action, head, t } = p;
  if (action === 'meow') meow(ctx, p);
  if (action === 'sleep' || action === 'wake' || action === 'lieDown') {
    const amount = action === 'sleep' ? 1 : action === 'wake' ? 1-smooth(t, .02, .25) : smooth(t, .8, .99);
    if (amount < .05) return;
    for (let i = 0; i < 3; i++) {
      const wave = (t + .66 - i/3) % 1;
      const w = (.21 + .17*wave)*amount;
      ctx.save();
      ctx.globalAlpha *= smooth(wave, 0, .14) - smooth(wave, .72, 1);
      ctx.translate(head.x + .86 + .63*wave + .08*sin(tau*wave), head.y-.54-1.47*wave);
      ctx.rotate(-.19);
      ctx.scale(w, w);
      mark(ctx, new Path2D('M-.5 -.5 H.5 L-.5 .5 H.5'), [ink, '#3f352b', '#64585c'][i], .236);
      ctx.restore();
    }
  }
  const spinAlpha = p.spinner ? p.spinner.alpha : action === 'loading' ? 1 : 0;
  if (spinAlpha > .01) {
    // Pin the light to the forehead so it follows each nod and head tilt.
    const spinT = p.spinner ? p.spinner.phase : t;
    for (let i=0; i<10; i++) {
      const a = tau*i/10 - spinT*tau*3;
      const point = p.face(.223*sin(a), .4 + .15*cos(a), .595 - .11*cos(a));
      const visible = smooth(point.depth-head.depth, .08, .32) * spinAlpha;
      if (!visible) continue;
      ctx.save();
      ctx.globalAlpha *= visible*(1 - .075*i);
      fill(ctx, ellipse(point.x, point.y, .073 - .003*i), i ? paper : gold);
      ctx.restore();
    }
  }
  if (action === 'purr360') {
    ctx.save();
    ctx.globalAlpha *= p.happy;
    for (let i=0; i<3; i++) {
      const wave = (t*2 + .31*i) % 1;
      const r = Math.sqrt(sin(PI*wave))*.145;
      if (r < .013) continue;
      ctx.save();
      ctx.globalAlpha *= 1-smooth(wave,.7,1);
      ctx.translate([-1.32, 1.32, 1.09][i] + .13*sin(tau*wave), -2.38-wave*1.47);
      ctx.scale(r, r);
      const heart = new Path2D('M0 1 C-2 -.48 -.59 -1.53 0 -.55 C.6 -1.54 2 -.48 0 1');
      stroke(ctx, heart, paper, .49);
      fill(ctx, heart, gold);
      ctx.restore();
    }
    for (const side of [-1, 1]) for (const r of [2.09, 2.31]) {
      const wave = new Path2D();
      const x = side*(r + .05*sin(t*tau*7));
      wave.moveTo(x, -1.79);
      wave.quadraticCurveTo(x+side*.21, -1.3, x, -.82);
      mark(ctx, wave, '#64585c', .037);
    }
    ctx.restore();
  }
  if (action === 'spinFall') {
    const amount = smooth(t, .39, .57) - smooth(t, .81, .94);
    if (amount < .06) return;
    for (let i=0; i<3; i++) {
      const a = i*tau/3 + t*tau*3, size = .241*amount*(1+.19*sin(a));
      const x = head.x + 1.03*cos(a), y = Math.max(-3.75, head.y-1.39)+.29*sin(a);
      const star = new Path2D();
      for (let k=0; k<10; k++) {
        const r = size*(k%2 ? .48 : 1);
        star.lineTo(x+r*sin(a+.2*PI*k), y-r*cos(a+.2*PI*k));
      }
      star.closePath();
      stroke(ctx, star, paper, .086);
      fill(ctx, star, gold);
    }
  }
}

function impact(ctx: Pen, p: Pose) {
  const age = p.t - pawContact;
  const strength = smooth(age, -.03, .012) - smooth(age, .1, .285);
  if (strength < .04) return;
  const both = p.action === 'pawBoth';
  const origin = pawImpact(p);
  const radius = (both ? .866 : .67) + age*1.48;
  const count = both ? 3 : 2;
  for (let i=-count; i<=count; i++) {
    const a = p.yaw + i*.485;
    const path = line([radius, radius+strength*(i%2 ? .21 : .32)].map(r =>
      ({ x: origin.x+r*sin(a), y: origin.y + r*.42*cos(a) })));
    mark(ctx, path, i ? ink : gold, .064);
  }
}

function shadows(ctx: Pen, p: Pose) {
  function shadow(x: number, y: number, rx: number, ry: number, opacity: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    ctx.globalAlpha *= opacity;
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, '#3f352b');
    gradient.addColorStop(1, '#3f352b00');
    fill(ctx, ellipse(0, 0, 1), gradient);
    ctx.restore();
  }
  const air = smooth(p.altitude, 1.25, 2.05);
  const scale = 1 - .14*air;
  const fade = 1 - .32*air;
  shadow(p.ground.x+.068*p.altitude, p.ground.y, (1.16 + .18*p.altitude + .41*Math.abs(sin(p.yaw)))*scale, (.4+.12*p.altitude)*scale, .22*fade);
  shadow(p.ground.x+.082*p.altitude, p.ground.y+.05, 1.72*scale, .58*scale, .08*fade);
  for (const { ground, step } of p.legs) shadow(ground.x+step*.09, ground.y, .51+step*.22, .244+step*.11, .27/(1+step*5));
}

export interface DrawOptions {
  action?: Action;
  pose?: PetPose;
  coat?: Coat;
  elevation?: number;
  /** Elapsed seconds. Loops wrap and one-shot actions hold the last pose. */
  time?: number;
  /** 0 faces down, 2 right, 4 up and 6 left. Fractional directions turn smoothly. */
  direction?: number;
  /** Center and width of the transparent drawing cell, in the caller's coordinates. */
  x?: number;
  y?: number;
  size?: number;
  bones?: boolean;
  shadow?: boolean;
}

/** Draw one pose into an existing Canvas 2D context without clearing other artwork. */
export function drawCooper(ctx: Pen, options: DrawOptions = {}) {
  const { action = 'idle', direction = 0, time = 0 } = options;
  const p = solve(options.pose ?? samplePose(action, direction, time), options.elevation);
  drawPose(ctx, p, options);
}

// The cursor can position the solved paws and draw them with a single rig pass.
export function drawPose(ctx: Pen, p: Pose, options: DrawOptions) {
  const { x = ctx.canvas.width/2, y = ctx.canvas.height/2,
    size = Math.min(ctx.canvas.width, ctx.canvas.height/aspect), shadow = false } = options;
  const matrix = ctx.getTransform();
  const pixels = size*Math.hypot(matrix.a, matrix.b);
  const scale = size / span;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(0, origin);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (shadow) shadows(ctx, p);
  const hit = p.action.startsWith('paw');
  if (hit && cos(p.yaw) < 0) impact(ctx, p);
  paintCat(ctx, p, options.coat ?? black, pixels);
  if (hit && cos(p.yaw) >= 0) impact(ctx, p);
  accents(ctx, p);
  if (options.bones) bones(ctx, p, size < 130);
  ctx.restore();
}
