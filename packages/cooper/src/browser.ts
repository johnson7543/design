// Public API of the standalone browser module. No React or page styles required.
export { CooperAudio } from './audio.js';
export { mountCooperAnimation, drawCooperStrip, type AnimationOptions, type CooperAnimationHandle } from './animation.js';
export { drawCooper } from './canvas/draw.js';
export { actions, samplePose, blendPose, sampleTime, pawContact } from './canvas/motion.js';
export { solve, spec, black, cocoa } from './canvas/rig.js';
export { mountCooper } from './play.js';
export { mountCooperWatcher, type WatcherOptions } from './watcher.js';
export { defaultCursorSize, minCursorSize, maxCursorSize, mountCooperCursor, type CursorMode, type CursorOptions } from './cursor.js';
export type { Action, PetPose } from './canvas/motion.js';
export type { Coat } from './canvas/rig.js';
export type { DrawOptions } from './canvas/draw.js';
export type { PlayOptions } from './play.js';
