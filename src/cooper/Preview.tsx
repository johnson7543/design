import { displayName, directions } from './labels';
import { memo, useLayoutEffect, useRef } from 'react';
import { CooperAnimation, sampleTime, drawCooperRug, type Action, type Coat } from '@johnson7543/cooper';

function context(canvas: HTMLCanvasElement) {
  const scale = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth*scale), h = Math.round(canvas.clientHeight*scale);
  if (!w || !h) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

export function Blanket() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const resize = new ResizeObserver(() => {
      const ctx = context(canvas);
      if (ctx) drawCooperRug(ctx);
    });
    resize.observe(canvas);
    return () => resize.disconnect();
  }, []);
  return <canvas ref={ref} className="cooper-rug" aria-hidden="true" />;
}

interface Props {
  clip: Action;
  dir: number;
  frame: number;
  coat: Coat;
  bones?: boolean;
  time?: number;
  animate?: boolean;
  main?: boolean;
}

export const Preview = memo(function Preview({ clip, dir, frame, coat, bones, time, animate, main }: Props) {
  return <CooperAnimation action={clip} direction={dir} coat={coat} bones={bones}
    time={animate ? undefined : time ?? sampleTime(clip, frame)} data-frame={frame}
    className={main ? 'cooper-preview' : undefined} aria-hidden={!main}
    aria-label={main ? ['Cooper', displayName(clip), directions[dir]].join(', ') : undefined} />;
});
