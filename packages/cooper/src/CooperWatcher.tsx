'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import { palette } from './canvas/rig.js';
import { Styles, type CanvasProps } from './Cooper.js';
import { mountCooperWatcher } from './watcher.js';

export interface CooperWatcherProps extends CanvasProps {
  /** Draw a ground contact shadow beneath the seated paws. Defaults to true. */
  shadow?: boolean;
}

/** A seated cat that tracks the pointer across the page independently of the app cursor. */
export function CooperWatcher({ coat = 'black', bones = false, shadow = true, paused = false, reducedMotion,
  className = '', ...canvasProps }: CooperWatcherProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const watcher = useRef<ReturnType<typeof mountCooperWatcher> | null>(null);
  const settings = useMemo(() => ({
    coat: palette(coat), bones, shadow, paused, reducedMotion,
  }), [coat, bones, shadow, paused, reducedMotion]);

  useLayoutEffect(() => {
    if (watcher.current) watcher.current.configure(settings);
    else watcher.current = mountCooperWatcher(canvas.current!, settings);
  }, [settings]);
  useLayoutEffect(() => () => {
    watcher.current?.destroy();
    watcher.current = null;
  }, []);

  return <>
    <Styles />
    <canvas ref={canvas} className={`cooper-watcher ${className}`.trim()} role="img" data-clip="sit"
      aria-label="Seated Cooper watching the pointer" {...canvasProps} />
  </>;
}
