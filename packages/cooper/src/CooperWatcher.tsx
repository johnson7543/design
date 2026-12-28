import { useLayoutEffect, useRef } from 'react';
import { useCooperReducedMotion } from './useCooper.js';
import { drawCooper } from './canvas/draw.js';
import { samplePose } from './canvas/motion.js';
import { palette } from './canvas/rig.js';
import { Styles, type CanvasProps } from './Cooper.js';

/** A seated cat that tracks the pointer independently of the app cursor. */
export function CooperWatcher({ coat = 'black', bones = false, paused = false, reducedMotion,
  className = '', ...canvasProps }: CanvasProps) {
  const systemMotion = useCooperReducedMotion();
  const reduced = reducedMotion ?? systemMotion;
  const canvas = useRef<HTMLCanvasElement>(null);
  const gaze = useRef({ x: 0, y: 0, turn: 0, time: 0 });
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const area = canvas.current!;
    const ctx = area.getContext('2d');
    if (!ctx) return;
    const look = gaze.current;
    const events = new AbortController();
    const passive = { capture: true, passive: true, signal: events.signal };
    let frame = 0, previous = performance.now();
    let rect = area.getBoundingClientRect();

    function track(event: MouseEvent) {
      pointer.current = { x: event.clientX, y: event.clientY };
    }
    function reset() { pointer.current = null; }
    function measure() { rect = area.getBoundingClientRect(); }
    if (reduced) {
      reset();
      look.x = look.y = look.turn = look.time = 0;
    } else if (!paused) {
      window.addEventListener('pointermove', track, passive);
      window.addEventListener('pointerdown', track, passive);
      window.addEventListener('dragover', track, passive);
      window.addEventListener('pointerout', event => { if (!event.relatedTarget) reset(); }, passive);
      window.addEventListener('blur', reset, passive);
      window.addEventListener('keydown', event => { if (event.key === 'Tab') reset(); }, passive);
      window.addEventListener('resize', measure, passive);
      window.addEventListener('scroll', measure, passive);
    }

    function draw(now: number, force = false) {
      if (!ctx || !rect.width || !rect.height) return;
      const target = pointer.current;
      const x = target ? Math.tanh((target.x - rect.left - rect.width/2) / (rect.width*.55)) : 0;
      const y = target ? Math.tanh((target.y - rect.top - rect.height/2) / (rect.height*.5)) : 0;
      const turning = Math.max(Math.abs(x-look.x), Math.abs(y-look.y), Math.abs(x-look.turn)) > .005;
      if (!force && !turning && now-previous < 48) return;
      const dt = paused ? 0 : Math.min(.05, Math.max(0, now-previous)/1000);
      previous = now;
      // The head leads the shoulders. Keep the paws planted and retain the sit cycle's breathing and blinks.
      const follow = 1-Math.exp(-15*dt);
      look.x += (x-look.x)*follow;
      look.y += (y-look.y)*follow;
      look.turn += (x-look.turn)*(1-Math.exp(-6*dt));
      if (!reduced) look.time += dt;
      const pose = samplePose('sit', .38*look.turn, look.time);
      pose.head.yaw = (.62 - .1*Math.max(0, look.y))*look.x;
      pose.head.pitch += .41*look.y - .065;
      pose.head.roll = .08*look.x + .18*pose.head.roll;
      pose.head.pos[0] += .14*look.x;

      const width = Math.round(rect.width * (window.devicePixelRatio || 1));
      const height = Math.round(rect.height * (window.devicePixelRatio || 1));
      if (area.width !== width) area.width = width;
      if (area.height !== height) area.height = height;
      ctx.clearRect(0, 0, width, height);
      drawCooper(ctx, { pose, coat: palette(coat), bones, shadow: true });
    }
    function tick(now: number) {
      draw(now);
      frame = requestAnimationFrame(tick);
    }
    // Reduced motion has no animation loop. Paint the first frame during layout.
    draw(previous, true);
    const observer = new ResizeObserver(() => {
      const { width, height } = rect;
      measure();
      if (rect.width !== width || rect.height !== height) draw(performance.now(), true);
    });
    observer.observe(area);
    if (!paused && !reduced) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      events.abort();
    };
  }, [coat, bones, paused, reduced]);

  return <>
    <Styles />
    <canvas ref={canvas} className={`cooper-watcher ${className}`.trim()} role="img" data-clip="sit"
      aria-label="Seated Cooper watching the pointer" {...canvasProps} />
  </>;
}
