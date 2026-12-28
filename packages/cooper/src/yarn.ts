import { clamp } from './canvas/motion.js';

export interface YarnBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
}

export function placeYarn(ball: YarnBall, x: number, y: number, width: number, height: number, radius: number) {
  const next = clamp(x, radius, width-radius);
  ball.rotation += (next-ball.x)/radius;
  ball.x = next;
  ball.y = clamp(y, radius, height-radius);
}

/** Roll across the stage with friction and lose energy on each rebound. */
export function rollYarn(ball: YarnBall, dt: number, width: number, height: number, radius: number) {
  if (!ball.vx && !ball.vy) return;
  placeYarn(ball, ball.x + ball.vx*dt, ball.y + ball.vy*dt, width, height, radius);
  if ((ball.x <= radius && ball.vx < 0) || (ball.x >= width-radius && ball.vx > 0)) ball.vx *= -.56;
  if ((ball.y <= radius && ball.vy < 0) || (ball.y >= height-radius && ball.vy > 0)) ball.vy *= -.56;
  const drag = Math.exp(-3.9*dt);
  ball.vx *= drag;
  ball.vy *= drag;
  if (Math.hypot(ball.vx, ball.vy) < 3) ball.vx = ball.vy = 0;
}
