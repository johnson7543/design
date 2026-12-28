import { memo } from 'react';
import { CooperAnimation, sampleTime, type Action, type Coat } from '@johnson7543/cooper';

interface Props {
  clip: Action;
  dir: number;
  frame: number;
  coat: Coat;
  bones?: boolean;
  animate?: boolean;
}

export const Preview = memo(function Preview({ clip, dir, frame, coat, bones, animate }: Props) {
  return <CooperAnimation action={clip} direction={dir} coat={coat} bones={bones}
    time={animate ? undefined : sampleTime(clip, frame)} data-frame={frame} aria-hidden="true" />;
});
