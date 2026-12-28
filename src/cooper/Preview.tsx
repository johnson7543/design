import { displayName, directions } from './labels';
import { memo } from 'react';
import { CooperAnimation, sampleTime, type Action, type Coat } from '@johnson7543/cooper';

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
