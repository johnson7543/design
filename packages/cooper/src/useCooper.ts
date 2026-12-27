import { createContext, useContext } from 'react';
import type { Action } from './canvas/motion.js';
import type { CursorMode } from './cursor.js';

export interface CooperCursorControls {
  enabled: boolean;
  mode: CursorMode;
  command(action: Action): void;
}

export const CursorContext = createContext<CooperCursorControls | null>(null);

/** Play an action from a descendant without subscribing to pointer movement. */
export function useCooper() {
  const controls = useContext(CursorContext);
  if (!controls) throw new Error('useCooper requires a CooperProvider.');
  return controls;
}
