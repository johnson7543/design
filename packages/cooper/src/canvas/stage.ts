import { ellipse, fill, stroke, type Pen } from './ink.js';
import { tau } from './motion.js';

const yarnColors = {
  coral: ['#f3aa96', '#ea6157', '#bd3528', '#8c201686', '#f0ccbdad'],
  blue: ['#bdd6f0', '#759db0', '#436ea4', '#1f3a5286', '#d9ebf8ad'],
  gold: ['#fef6e9', '#fbbf24', '#c07a3a', '#79553886', '#fffaf3ad'],
};
export type YarnColor = keyof typeof yarnColors;

export function yarn(ctx: Pen, x: number, y: number, radius: number, rotation: number, color?: YarnColor) {
  const [light, mid, edge, groove, shine] = yarnColors[color ?? 'coral'];
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(radius/32,radius/32);
  ctx.translate(-34,-32);
  ctx.lineCap = 'round';
  if (!color) {
    const thread = new Path2D('M35 48C56 66 69 42 88 46S111 68 122 59C137 43 98 40 111 55S135 43 153 54');
    ctx.translate(0,2);
    stroke(ctx, thread, '#c07a3a3d', 5);
    ctx.translate(0,-2);
    stroke(ctx, thread, '#ea6157', 3.5);
  }
  ctx.save();
  ctx.translate(34,61);
  ctx.scale(1,.36);
  const shade = ctx.createRadialGradient(0,0,0,0,0,39);
  shade.addColorStop(0,'#3f352b75');
  shade.addColorStop(1,'#3f352b00');
  fill(ctx,ellipse(0,0,39),shade);
  ctx.restore();
  ctx.translate(34,32);
  ctx.rotate(rotation);
  ctx.translate(-34,-32);
  const gradient = ctx.createRadialGradient(24,15,0,24,15,48);
  gradient.addColorStop(0,light);
  gradient.addColorStop(.58,mid);
  gradient.addColorStop(1,edge);
  fill(ctx,ellipse(34,32,29),gradient);
  stroke(ctx,new Path2D('M8 44Q19 15 53 11M13 51Q24 21 58 17M20 56Q31 27 61 23M29 59Q39 34 62 30 M7 26Q12 29 14 30M11 17L20 23M17 11L28 17M26 6L36 13 M35 49Q43 49 55 52M42 41L60 45M51 34L62 37'),groove,2);
  stroke(ctx,new Path2D('M9 39Q23 12 50 10M15 46Q28 20 55 16M21 51Q33 28 59 22M14 16L21 21M21 10L29 15'),shine,1.7);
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
