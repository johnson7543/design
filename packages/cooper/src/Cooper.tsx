'use client';

import { useContext, useImperativeHandle, useLayoutEffect, useMemo, useRef,
  type ComponentPropsWithoutRef, type ReactNode, type Ref } from 'react';
import { mountCooperAnimation, type AnimationOptions, type CooperAnimationHandle } from './animation.js';
import { palette, type Coat } from './canvas/rig.js';
import { mountCooperCursor, resolveCursorSize, type CursorOptions } from './cursor.js';
import { CursorContext, type CooperCursorControls } from './useCooper.js';
import { mountCooper, type Command, type PlayOptions } from './play.js';
import styles from './style.css?inline';

export type CooperCoat = 'black' | 'cocoa' | Coat;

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
    enabled, mode, size: resolveCursorSize(size), command(action) { cursor.current?.command(action); },
  }), [enabled, mode, size]);
  return <CursorContext value={parent ?? controls}>{children}</CursorContext>;
}

export interface CanvasProps extends Omit<ComponentPropsWithoutRef<'canvas'>,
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

export function Styles() {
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

export interface CooperAnimationProps extends CanvasProps, Omit<AnimationOptions, 'coat'> {
  ref?: Ref<CooperAnimationHandle>;
}

/** A stationary action with optional frame controls, independent of pointer input. */
export function CooperAnimation({ action = 'idle', direction = 0, time, paused, shadow,
  reducedMotion, coat = 'black', bones = false, className = '', ref, loop, speed, cursorMode,
  onFrame, audio, ...canvasProps }: CooperAnimationProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ReturnType<typeof mountCooperAnimation> | null>(null);
  const settings = useMemo(() => ({
    action, direction, time, paused, shadow, reducedMotion, coat: palette(coat), bones, loop, speed,
    cursorMode, audio, onFrame,
  }), [action, direction, time, paused, shadow, reducedMotion, coat, bones, loop, speed, cursorMode, audio, onFrame]);
  useLayoutEffect(() => {
    if (player.current) player.current.configure(settings);
    else player.current = mountCooperAnimation(canvas.current!, settings);
  }, [settings]);
  useLayoutEffect(() => () => {
    player.current?.destroy();
    player.current = null;
  }, []);
  useImperativeHandle(ref, () => ({ seek(frame) { player.current?.seek(frame); } }), []);

  return <>
    <Styles />
    <canvas ref={canvas} className={`cooper-animation ${className}`.trim()} role="img" aria-label={`Cooper · ${action}`}
      data-clip={action} data-direction={direction} data-bones={bones} data-mode={cursorMode} {...canvasProps} />
  </>;
}
