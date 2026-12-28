import type { Action } from '@johnson7543/cooper';

export const directions = ['Down', 'Down right', 'Right', 'Up right', 'Up', 'Up left', 'Left', 'Down left'];

const labels: Record<Action, string> = {
  idle: 'Idle', walk: 'Walk', run: 'Run', sit: 'Sit',
  pawLeft: 'Left paw', pawRight: 'Right paw', pawBoth: 'Both paws', stretch: 'Stretch',
  meow: 'Meow', purr360: 'Purr', roll: 'Roll', spinFall: 'Dizzy',
  lieDown: 'Lie down', sleep: 'Sleep', wake: 'Wake', loading: 'Loading',
};
export const displayName = (name: Action) => labels[name];
