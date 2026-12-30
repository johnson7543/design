import { ellipse, fill, stroke, type Pen } from './ink.js';
import { tau } from './motion.js';

const yarnColors = {
  // Matte wool bases: [body, deep shade, wrap seam, soft fiber ply] — no specular highlights.
  coral: ['#ea6157', '#bd3528', '#8c2016', '#f3aa96'],
  blue: ['#759db0', '#436ea4', '#1f3a52', '#a9cdd9'],
  gold: ['#fbbf24', '#c07a3a', '#795538', '#eed883'],
} as const;
export type YarnColor = keyof typeof yarnColors;

// Lazily build Path2D geometry so SSR imports never touch browser-only globals.
function createYarnPaths() {
  return {
    looseThread: new Path2D('M35 48C56 66 69 42 88 46S111 68 122 59C137 43 98 40 111 55S135 43 153 54'),
    yarnDisk: ellipse(34, 32, 29),
    // Base full-sphere wraps so no bare patch shows at any rotation angle.
    wrapBase: new Path2D(
      'M8 8Q35 2 62 12 M4 16Q34 9 65 20 M2 24Q33 17 66 28 M2 32Q33 25 66 36 ' +
      'M4 40Q34 34 65 44 M7 48Q35 43 62 52 M12 56Q36 52 57 59',
    ),
    wrapBaseFiber: new Path2D(
      'M6 12Q34 5 64 16 M3 20Q34 13 66 24 M3 28Q33 21 66 32 M5 36Q34 30 65 40 M9 44Q35 39 63 48',
    ),
    // Band 2: steep diagonal bundle wrapping top-left to bottom-right.
    wrapDiagShadow: new Path2D('M14 5Q38 22 57 56'),
    wrapDiagBand: new Path2D('M16 4Q39 20 58 53 M11 8Q34 25 53 57 M6 14Q29 31 47 61'),
    wrapDiagTone: new Path2D('M11 8Q34 25 53 57'),
    wrapDiagSeam: new Path2D(
      'M19 3Q42 18 61 50 M13.5 6Q36.5 22.5 55.5 55 M8.5 11Q31.5 28 50 59 M4 17Q26 34 44 62',
    ),
    wrapDiagFiber: new Path2D(
      'M15 5Q38 21 57 54 M10 9.5Q33 26.5 52 58 M5.5 15.5Q28 32 46 61.5',
    ),
    // Band 3: broad front wrap crossing bottom-left to top-right.
    wrapFrontShadow: new Path2D('M4 43Q29 38 61 18'),
    wrapFrontBand: new Path2D(
      'M2 37Q27 32 58 12 M4 43Q29 38 61 18 M8 49Q33 44 64 25 M14 55Q38 50 65 33',
    ),
    wrapFrontTone: new Path2D('M4 43Q29 38 61 18 M14 55Q38 50 65 33'),
    wrapFrontSeam: new Path2D(
      'M1 34Q26 29 56 9 M3 40Q28 35 60 15 M6 46Q31 41 63 21.5 M11 52Q35.5 47 65 29 M18 58Q41 53 65 37',
    ),
    wrapFrontFiber: new Path2D(
      'M2.5 38.5Q27.5 33.5 58.5 13.5 M5 44.5Q30 39.5 61.5 19.5 M9.5 50.5Q34.5 45.5 64 26.5',
    ),
    // Band 4: snug upper-left / lower-right tuck for rich multi-angle weave.
    wrapCapShadow: new Path2D('M5 24Q21 15 39 5'),
    wrapCapBand: new Path2D('M4 22Q20 13 38 4 M7 28Q23 19 43 8'),
    wrapCapSeam: new Path2D('M3 19Q19 10 36 2 M5.5 25Q21.5 16 40.5 6 M9 31Q25 22 45 10'),
    // Delicate, closely-hugging wool fibers along the silhouette.
    woolFuzz: new Path2D(
      'M13 13Q12 11.5 13.5 10.5 M27 4Q28.5 2.8 30 3.4 M45 5.5Q46.8 4.6 48 6 ' +
      'M59 17.5Q60.6 17.8 61 19.5 M63 34Q64 35.5 63 37 M54.5 51.5Q55.2 53 53.6 54 ' +
      'M36.5 61Q35 62.2 33.5 61.2 M17.5 55.5Q16 56.2 15 54.8 M6.5 40Q5.4 38.5 6 37',
    ),
  };
}
let yarnPaths: ReturnType<typeof createYarnPaths> | undefined;

export function yarn(ctx: Pen, x: number, y: number, radius: number, rotation: number, color?: YarnColor) {
  const p = (yarnPaths ??= createYarnPaths());
  const [body, shade, groove, ply] = yarnColors[color ?? 'coral'];
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(radius/32,radius/32);
  ctx.translate(-34,-32);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!color) {
    ctx.translate(0,2);
    stroke(ctx, p.looseThread, '#c07a3a3d', 5);
    ctx.translate(0,-2);
    stroke(ctx, p.looseThread, '#ea6157', 3.5);
  }
  // Soft ground shadow under the ball.
  ctx.save();
  ctx.translate(34,61);
  ctx.scale(1,.36);
  const floor = ctx.createRadialGradient(0,0,0,0,0,39);
  floor.addColorStop(0,'#3f352b75');
  floor.addColorStop(1,'#3f352b00');
  fill(ctx,ellipse(0,0,39),floor);
  ctx.restore();

  // Clip the ball in screen space, rotate interior wraps, then apply unrotated matte shading.
  ctx.save();
  ctx.save();
  ctx.translate(34,32);
  ctx.rotate(rotation);
  ctx.translate(-34,-32);
  stroke(ctx, p.woolFuzz, `${body}80`, .85);
  ctx.restore();

  fill(ctx, p.yarnDisk, body);
  ctx.clip(p.yarnDisk);

  ctx.save();
  ctx.translate(34,32);
  ctx.rotate(rotation);
  ctx.translate(-34,-32);

  // Layer 1: full-coverage base wraps.
  stroke(ctx, p.wrapBase, `${groove}66`, 1.45);
  stroke(ctx, p.wrapBaseFiber, `${ply}36`, .85);

  // Layer 2: diagonal cross-bundle with soft contact shadow and alternating strand tone.
  stroke(ctx, p.wrapDiagShadow, `${groove}34`, 21);
  stroke(ctx, p.wrapDiagBand, body, 5.4);
  stroke(ctx, p.wrapDiagTone, `${shade}2e`, 5.0);
  stroke(ctx, p.wrapDiagFiber, `${ply}38`, .85);
  stroke(ctx, p.wrapDiagSeam, `${groove}82`, 1.45);

  // Layer 3: upper-left cap tuck.
  stroke(ctx, p.wrapCapShadow, `${groove}2e`, 13);
  stroke(ctx, p.wrapCapBand, body, 5.2);
  stroke(ctx, p.wrapCapSeam, `${groove}78`, 1.4);

  // Layer 4: primary front wrapped bundle.
  stroke(ctx, p.wrapFrontShadow, `${groove}3c`, 23);
  stroke(ctx, p.wrapFrontBand, body, 5.6);
  stroke(ctx, p.wrapFrontTone, `${shade}28`, 5.2);
  stroke(ctx, p.wrapFrontFiber, `${ply}3c`, .9);
  stroke(ctx, p.wrapFrontSeam, `${groove}90`, 1.5);
  ctx.restore();

  // Unrotated matte 3D volume shading (soft underside depth, zero specular reflection).
  const ambient = ctx.createRadialGradient(27, 23, 8, 34, 32, 32);
  ambient.addColorStop(0, `${shade}00`);
  ambient.addColorStop(.55, `${shade}18`);
  ambient.addColorStop(.86, `${shade}52`);
  ambient.addColorStop(1, `${groove}6e`);
  fill(ctx, p.yarnDisk, ambient);
  stroke(ctx, p.yarnDisk, `${groove}58`, 1.4);
  ctx.restore();
  ctx.restore();
}

// The checked fleece and little flowers come from Cooper's blanket and umbrella.
export function rug(ctx: Pen) {
  ctx.save();
  ctx.scale(ctx.canvas.width/800,ctx.canvas.height/420);
  ctx.translate(400,208);
  ctx.scale(1,.5);
  const wool = ctx.createRadialGradient(-96,-200,0,-96,-200,628);
  wool.addColorStop(0,'#fffcfa');
  wool.addColorStop(1,'#f6f1e7');
  fill(ctx,ellipse(0,16,380),'#c6ae8d');
  fill(ctx,ellipse(0,10,384,388),'#e8ddcf');
  stroke(ctx,ellipse(0,10,384,388),'#dacebc',5);
  fill(ctx,ellipse(0,0,384,388),wool);
  ctx.restore();
  ctx.save();
  ctx.scale(ctx.canvas.width/800,ctx.canvas.height/420);
  stroke(ctx,ellipse(400,208,384,194),'#fff9f1',6);
  ctx.setLineDash([2,5]);
  stroke(ctx,ellipse(400,209,383,195),'#e8ddcf',11);
  ctx.setLineDash([8,8]);
  ctx.lineCap = 'round';
  stroke(ctx,ellipse(400,208,365,177),'#a9cdd9',3);
  ctx.setLineDash([]);
  for (const [x,y,size,angle] of [[120,169,1.3,-55],[157,194,.68,16],[229,315,.95,144],
    [648,125,1.04,204],[673,156,.55,-18],[584,316,.89,26]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle*tau/360);
    ctx.scale(size,size);
    fill(ctx,new Path2D('M10 1Q22 -13 30 -8Q29 2 10 1M9 4Q27 4 25 14Q14 17 9 4'),'#759db0');
    for (let k=0;k<6;k++) {
      const petal = ellipse(0,-11,6.2,9.6);
      fill(ctx,petal,'#fffaf3');
      stroke(ctx,petal,'#c6ae8d6b',.6);
      ctx.rotate(tau/6);
    }
    fill(ctx,ellipse(0,0,7),'#e8a800');
    fill(ctx,ellipse(-1,-2,5,3.5),'#eed883');
    ctx.restore();
  }
  ctx.restore();
}
