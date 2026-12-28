import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Action } from './canvas/motion.js';
import type { CursorMode } from './cursor.js';

export interface CooperCursorControls {
  enabled: boolean;
  mode: CursorMode;
  /** Resolved drawing cell width in CSS pixels. */
  size: number;
  command(action: Action): void;
}

export const CursorContext = createContext<CooperCursorControls | null>(null);

const motionQuery = '(prefers-reduced-motion: reduce)';
function subscribe(listener: () => void) {
  const media = matchMedia(motionQuery);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

/** Use the same system setting for custom controls and the canvas. */
export function useCooperReducedMotion() {
  return useSyncExternalStore(subscribe, () => matchMedia(motionQuery).matches, () => true);
}

/** Play an action from a descendant without subscribing to pointer movement. */
export function useCooper() {
  const controls = useContext(CursorContext);
  if (!controls) throw new Error('useCooper requires a CooperProvider.');
  return controls;
}
