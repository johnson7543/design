'use client';

import { useLayoutEffect, useRef } from 'react';
import { Styles } from './Cooper.js';
import { actions, clamp, pawContact } from './canvas/motion.js';
import { maxSwatRate } from './gestures.js';
import { yarn, type YarnColor } from './canvas/stage.js';
import { useCooperReducedMotion } from './useCooper.js';
import { placeYarn, rollYarn } from './yarn.js';

const colors: YarnColor[] = ['coral', 'gold', 'blue'];
const keys: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

interface Props {
  paused?: boolean;
  reducedMotion?: boolean;
}

/** Three native button targets. The cursor observes them just like any other host controls. */
export function CooperYarnBalls({ paused = false, reducedMotion }: Props) {
  const systemMotion = useCooperReducedMotion();
  const reduced = reducedMotion ?? systemMotion;
  const group = useRef<HTMLDivElement>(null);
  const state = useRef({
    width: 0, height: 0,
    balls: colors.map((color, i) => ({ color, x: 0, y: 0, vx: 0, vy: 0, rotation: i*1.2, start: 0 })),
  });

  useLayoutEffect(() => {
    const area = group.current!;
    const buttons = Array.from(area.querySelectorAll('button'));
    const contexts = buttons.map(button => button.querySelector('canvas')!.getContext('2d'));
    const { balls } = state.current;
    let { width, height } = state.current;
    let radius = 0, raf = 0, previous = 0;
    let held = -1, captured = -1;
    const events = new AbortController();
    const options = { signal: events.signal };

    function paint() {
      balls.forEach((ball, i) => {
        buttons[i].style.transform = `translate3d(${ball.x-radius}px, ${ball.y-radius}px, 0)`;
        const ctx = contexts[i];
        if (!ctx) return;
        const size = ctx.canvas.width;
        ctx.clearRect(0, 0, size, size);
        yarn(ctx, size/2, size/2, size/2.8, ball.rotation, ball.color);
      });
    }

    // Equal masses exchange their normal velocity. A held ball stays under the pointer.
    function separate() {
      for (let i=0; i<balls.length; i++) for (let j=i+1; j<balls.length; j++) {
        const a = balls[i], b = balls[j];
        const dx = b.x-a.x, dy = b.y-a.y;
        const length = Math.hypot(dx, dy);
        const overlap = 2*radius-length;
        if (overlap <= 0) continue;
        const nx = length ? dx/length : 1, ny = length ? dy/length : 0;
        const left = held === i ? 0 : held === j ? 1 : .5;
        const right = 1-left;
        placeYarn(a, a.x-left*overlap*nx, a.y-left*overlap*ny, width, height, radius);
        placeYarn(b, b.x+right*overlap*nx, b.y+right*overlap*ny, width, height, radius);
        if (reduced) continue;
        const impulse = 1.7*Math.max(0, (a.vx-b.vx)*nx + (a.vy-b.vy)*ny);
        a.vx -= left*impulse*nx;
        a.vy -= left*impulse*ny;
        b.vx += right*impulse*nx;
        b.vy += right*impulse*ny;
      }
    }

    function schedule(start = performance.now()) {
      if (raf || paused || reduced || !balls.some((b, i) => i !== held && (b.vx || b.vy))) return;
      previous = start;
      raf = requestAnimationFrame(tick);
    }

    function tick(now: number) {
      raf = 0;
      const dt = clamp((now-previous)/1000, 0, .05);
      balls.forEach((ball, i) => {
        if (i === held || now < ball.start) return;
        ball.start = 0;
        rollYarn(ball, dt, width, height, radius);
      });
      separate();
      paint();
      schedule(now);
    }

    function resize() {
      const w = area.clientWidth, h = area.clientHeight;
      if (!w || !h) return;
      radius = buttons[0].offsetWidth/2;
      const spread = Math.min(w*.35, 250), rise = Math.min(h*.28, 135);
      const offsets = [[-spread, rise], [-spread*.78, -rise*.82], [spread, -rise*.38]];
      balls.forEach((ball, i) => {
        const [dx, dy] = offsets[i];
        ball.x = clamp(width ? ball.x*w/width : w/2+dx, radius, w-radius);
        ball.y = clamp(height ? ball.y*h/height : h/2+dy, radius, h-radius);
        const ctx = contexts[i];
        if (ctx) ctx.canvas.width = ctx.canvas.height = Math.round(radius*2.8*(window.devicePixelRatio || 1));
      });
      state.current.width = width = w;
      state.current.height = height = h;
      separate();
      paint();
    }

    buttons.forEach((button, i) => {
      const ball = balls[i];
      let downX = 0, downY = 0, startX = 0, startY = 0, strike = 0, strikeRate = 1, lastDown = 0, lastMove = 0;
      let dragged = false;
      button.addEventListener('pointerdown', event => {
        if (paused || held !== -1 || event.button !== 0 || event.ctrlKey || !event.isPrimary) return;
        held = i;
        captured = event.pointerId;
        button.setPointerCapture(captured);
        dragged = false;
        const now = event.timeStamp;
        lastMove = now;
        // Repeated presses before landing match the accelerated first hit instead of postponing it.
        if (ball.start > now) {
          const rate = clamp(Math.max(1.7, actions.pawLeft.duration * .385 / Math.max(.06, (now - lastDown) / 1000)), 1, maxSwatRate);
          strike = now + (ball.start - now) * strikeRate / rate;
          strikeRate = rate;
        } else {
          strike = now + actions.pawLeft.duration*pawContact*1000;
          strikeRate = 1;
        }
        lastDown = now;
        downX = event.clientX;
        downY = event.clientY;
        startX = ball.x;
        startY = ball.y;
        ball.vx = ball.vy = ball.start = 0;
      }, options);
      button.addEventListener('pointermove', event => {
        if (held !== i || !button.hasPointerCapture(event.pointerId)) return;
        const dx = event.clientX-downX, dy = event.clientY-downY;
        if (!dragged && Math.hypot(dx, dy) <= 5) return;
        dragged = true;
        button.dataset.dragging = 'true';
        const dt = Math.max(.016, (event.timeStamp-lastMove)/1000);
        lastMove = event.timeStamp;
        ball.vx = clamp((startX+dx-ball.x)/dt, -1200, 1200);
        ball.vy = clamp((startY+dy-ball.y)/dt, -1200, 1200);
        placeYarn(ball, startX+dx, startY+dy, width, height, radius);
        separate();
        paint();
        schedule();
      }, options);
      function release(event: PointerEvent) {
        if (held !== i || event.pointerId !== captured) return;
        held = -1;
        delete button.dataset.dragging;
        if (event.type !== 'pointerup' || reduced || event.timeStamp-lastMove > 110) ball.vx = ball.vy = 0;
        if (!dragged && event.type === 'pointerup' && !event.ctrlKey) {
          // Touch browsers can suppress the click immediately following a drag.
          bat(event.pointerType === 'mouse' ? strike : 0);
        } else schedule();
      }
      button.addEventListener('pointerup', release, options);
      button.addEventListener('pointercancel', release, options);
      button.addEventListener('lostpointercapture', release, options);
      function bat(start: number) {
        const dx = ball.x < width/2 ? 1 : -1, dy = ball.y < height/2 ? 1 : -1;
        if (reduced) {
          placeYarn(ball, ball.x+dx*radius, ball.y+dy*radius*.5, width, height, radius);
          separate();
          paint();
          return;
        }
        ball.start = start;
        ball.vx = dx*clamp(width*.68, 260, 610);
        ball.vy = dy*clamp(height*.45, 100, 275);
        schedule();
      }
      // Pointer releases have already been handled. Preserve native keyboard and AT activation.
      button.addEventListener('click', event => {
        if (!paused && !event.detail) bat(0);
      }, options);
      button.addEventListener('keydown', event => {
        const delta = keys[event.key];
        if (!delta || paused || held === i) return;
        event.preventDefault();
        ball.vx = ball.vy = ball.start = 0;
        placeYarn(ball, ball.x+delta[0]*16, ball.y+delta[1]*16, width, height, radius);
        separate();
        paint();
      }, options);
    });

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    return () => {
      events.abort();
      if (held !== -1 && buttons[held].hasPointerCapture(captured)) buttons[held].releasePointerCapture(captured);
      observer.disconnect();
      cancelAnimationFrame(raf);
      balls.forEach((ball, i) => {
        ball.vx = ball.vy = ball.start = 0;
        delete buttons[i].dataset.dragging;
      });
    };
  }, [paused, reduced]);

  return <>
    <Styles />
    <div className="cooper-yarn-balls" role="group" aria-label="Yarn balls" ref={group}>
      {colors.map(color => <button type="button" key={color} disabled={paused}
        aria-label={`Bat the ${color} yarn ball`} aria-description="Drag or use the arrow keys to move the ball.">
        <canvas aria-hidden="true" />
      </button>)}
    </div>
  </>;
}
