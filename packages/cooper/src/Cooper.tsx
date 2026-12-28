'use client';

import { useContext, useImperativeHandle, useLayoutEffect, useMemo, useRef,
  type ComponentPropsWithoutRef, type ReactNode, type Ref } from 'react';
import { drawCooper } from './canvas/draw.js';
import { actions, type Action } from './canvas/motion.js';
import { black, cocoa, type Coat } from './canvas/rig.js';
import { mountCooperCursor, type CursorOptions } from './cursor.js';
import { CursorContext, type CooperCursorControls } from './useCooper.js';
import { mountCooper, type Command, type PlayOptions } from './play.js';
import styles from './style.css?inline';

export type CooperCoat = 'black' | 'cocoa' | Coat;
const palette = (coat: CooperCoat) => coat === 'black' ? black : coat === 'cocoa' ? cocoa : coat;

export interface CooperProviderProps extends Omit<CursorOptions, 'coat'> {
  children?: ReactNode;
  coat?: CooperCoat;
  enabled?: boolean;
}

/** Wrap the app once. The cursor lives outside the app's layout and never receives input. */
export function CooperProvider({ children, enabled = true, mode = 'replace', coat = 'black', size,
  bones, reducedMotion, audio, onPose }: CooperProviderProps) {
  const parent = useContext(CursorContext);
  const cursor = useRef<ReturnType<typeof mountCooperCursor> | null>(null);
  useLayoutEffect(() => {
    if (!enabled || parent) return;
    const instance = mountCooperCursor();
    cursor.current = instance;
    return () => {
      cursor.current = null;
      instance.destroy();
    };
  }, [enabled, parent]);
  useLayoutEffect(() => {
    cursor.current?.configure({ mode, coat: palette(coat), size, bones, reducedMotion, audio, onPose });
  }, [enabled, parent, mode, coat, size, bones, reducedMotion, audio, onPose]);
  const controls = useMemo<CooperCursorControls>(() => ({
    enabled, mode, command(action) { cursor.current?.command(action); },
  }), [enabled, mode]);
  return <CursorContext value={parent ?? controls}>{children}</CursorContext>;
}

interface CanvasProps extends Omit<ComponentPropsWithoutRef<'canvas'>,
  'children' | 'dangerouslySetInnerHTML' | 'width' | 'height' | 'onChange'> {
  coat?: CooperCoat;
  bones?: boolean;
  paused?: boolean;
  /** Defaults to the system preference. */
  reducedMotion?: boolean;
}

export interface CooperHandle {
  command(action: Command): void;
}

export interface CooperProps extends CanvasProps, Pick<PlayOptions, 'audio' | 'globalKeys' | 'size' | 'onChange'> {
  ref?: Ref<CooperHandle>;
  /** Silence this player independently of saved volume preferences. */
  muted?: boolean;
}

function Styles() {
  return <style href="@johnson7543/cooper" precedence="cooper">{styles}</style>;
}

/** A transparent, interactive pet and yarn. Input stays within the canvas by default. */
export function Cooper({ ref, coat = 'black', bones = false, paused = false, muted = false, size,
  reducedMotion, audio, globalKeys, onChange, className = '', ...canvasProps }: CooperProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ReturnType<typeof mountCooper> | null>(null);
  const live = useRef({ paused, onChange });

  useLayoutEffect(() => { live.current = { paused, onChange }; }, [paused, onChange]);
  useLayoutEffect(() => {
    const instance = mountCooper(canvas.current!, {
      audio, globalKeys,
      paused: () => live.current.paused,
      onChange: frame => live.current.onChange?.(frame),
    });
    player.current = instance;
    return () => {
      player.current = null;
      instance.destroy();
    };
  }, [audio, globalKeys]);

  useLayoutEffect(() => {
    player.current?.configure({ coat: palette(coat), bones, size, reducedMotion, muted });
  }, [audio, globalKeys, coat, bones, size, reducedMotion, muted, paused]);
  useImperativeHandle(ref, () => ({
    command(action) { player.current?.command(action); },
  }), []);

  return <>
    <Styles />
    <canvas ref={canvas} className={`cooper-pet ${className}`.trim()} tabIndex={0} role="group"
      aria-label="Guide Cooper with the pointer, touch or arrow keys. Press Space for both paws."
      data-bones={bones} {...canvasProps} />
  </>;
}

export interface CooperAnimationProps extends CanvasProps {
  action?: Action;
  /** Down is 0, right is 2, up is 4 and left is 6. Fractional turns are allowed. */
  direction?: number;
  /** Set elapsed seconds to control the pose directly. Omit for looping playback. */
  time?: number;
}

/** One action without input, scenery or sound. Suitable for previews and custom timelines. */
export function CooperAnimation({ action = 'idle', direction = 0, time, paused = false,
  reducedMotion, coat = 'black', bones = false, className = '', ...canvasProps }: CooperAnimationProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const repaint = useRef(() => {});

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => repaint.current());
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => { elapsed.current = 0; }, [action]);
  useLayoutEffect(() => {
    const area = canvas.current!;
    const ctx = area.getContext('2d');
    if (!ctx) return;
    function paint() {
      const ratio = window.devicePixelRatio || 1;
      const w = Math.round(area.clientWidth * ratio), h = Math.round(area.clientHeight * ratio);
      if (!w || !h || !ctx) return;
      if (area.width !== w) area.width = w;
      if (area.height !== h) area.height = h;
      ctx.clearRect(0, 0, w, h);
      drawCooper(ctx, { action, direction, coat: palette(coat), bones, time: time ?? elapsed.current });
    }
    repaint.current = paint;
    paint();
    if (time !== undefined || paused) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let id = 0, previous = 0;
    function step(now: number) {
      if (previous) elapsed.current = (elapsed.current + Math.min(.05, (now - previous) / 1000)) % actions[action].duration;
      previous = now;
      paint();
      id = requestAnimationFrame(step);
    }
    function sync() {
      cancelAnimationFrame(id);
      previous = 0;
      if (!(reducedMotion ?? motion.matches) && !document.hidden) id = requestAnimationFrame(step);
    }
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(id);
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [action, direction, time, paused, reducedMotion, coat, bones]);

  return <>
    <Styles />
    <canvas ref={canvas} className={`cooper-animation ${className}`.trim()} role="img" aria-label={`Cooper · ${action}`}
      data-clip={action} data-direction={direction} data-bones={bones} {...canvasProps} />
  </>;
}
