import { memo } from 'react';
import { CooperAnimation, sampleTime, type Action } from '@johnson7543/cooper';

interface Props {
  clip: Action;
  dir: number;
  frame: number;
  bones?: boolean;
  animate?: boolean;
}

export const Preview = memo(function Preview({ clip, dir, frame, bones, animate }: Props) {
  return <CooperAnimation action={clip} direction={dir} bones={bones}
    time={animate ? undefined : sampleTime(clip, frame)} data-frame={frame} aria-hidden="true" />;
});
