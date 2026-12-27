import { useImperativeHandle, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MousePointer2 } from 'lucide-react';
import { Cooper, actions as clips, type Action as Clip, type Coat, type Command,
  type CooperAudio, type CooperHandle, type PlayFrame, type Selection } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { Blanket, Preview } from './Preview';

export interface ViewProps {
  coat: Coat;
  menu: ReactNode;
  paused: boolean;
  reduced: boolean;
  bones: boolean;
  audio: CooperAudio;
  meowRef: RefObject<(() => void) | null>;
  onStrip: (strip: Selection) => void;
}

interface Action {
  id: Command;
  label: string;
  touch?: string;
  clip?: Clip;
  dir?: number;
  sample: number;
  hint: string;
  touchHint?: string;
}

const actions: Action[] = [
  { id: 'walk', label: 'Move', touch: 'Walk', dir: 1, sample: .16, hint: 'Move nearby to walk or farther away to run.',
    touchHint: 'Drag one finger to walk or run.' },
  { id: 'pawLeft', label: 'Left click', touch: 'Tap', dir: 1, sample: .28, hint: 'Left click for the left paw.',
    touchHint: 'Tap once for the left paw.' },
  { id: 'pawRight', label: 'Right click', touch: 'Long press', dir: 7, sample: .28, hint: 'Right click or Ctrl-click for the right paw.',
    touchHint: 'Hold briefly or tap with two fingers.' },
  { id: 'pawBoth', label: 'Middle click', touch: '3 fingers', sample: .29, hint: 'Middle click or press Space for both paws.',
    touchHint: 'Tap with three fingers for both paws.' },
  { id: 'yarn', label: 'Drag yarn', clip: 'stretch', dir: 2, sample: .42, hint: 'Drag the ball to stretch. Flick it to send it rolling.' },
  { id: 'loading', label: 'Load', sample: .25, hint: 'Press L to toggle loading for four seconds.',
    touchHint: 'Tap Load again to stop the spinner.' },
  { id: 'roll', label: 'Scroll', touch: '2 fingers', sample: .35, hint: 'Scroll up or down to roll in either direction.',
    touchHint: 'Swipe with two fingers to roll.' },
  { id: 'meow', label: 'Volume', touch: 'Meow', sample: .45, hint: 'Use the volume slider or + and − to meow.',
    touchHint: 'Tap to meow. Adjust volume by the speaker.' },
  { id: 'purr360', label: 'Soft shake', sample: .17, hint: 'Shake gently from side to side to purr.' },
  { id: 'spinFall', label: 'Hard shake', sample: .72, hint: 'Shake quickly back and forth to tumble.' },
  { id: 'stretch', label: 'Stretch', sample: .44, hint: 'Stretch both front paws.' },
  { id: 'lieDown', label: 'Rest', clip: 'sleep', sample: .18, hint: 'Pause to sit and nap. Move to wake up.' },
];

const wake: Action = { id: 'wake', label: 'Wake', sample: .68, hint: 'Move or tap to wake up.' };

export function Playground({ coat, menu, paused, reduced, onStrip, audio, meowRef, bones }: ViewProps) {
  const player = useRef<CooperHandle>(null);
  const [pose, setPose] = useState<PlayFrame>({ clip: 'idle', dir: 1, dragging: false });
  const [tip, setTip] = useState<Action>();
  const sleeping = ['lieDown', 'sleep'].includes(pose.clip);
  useImperativeHandle(meowRef, () => () => player.current?.command('meow'), []);
  useEffect(() => onStrip(pose), [pose, onStrip]);

  const active = pose.dragging ? 'yarn' : pose.clip === 'run' ? 'walk'
    : pose.clip === 'sit' || sleeping ? 'lieDown' : pose.clip;
  return <>
    <div className="cooper-scene">
      <Blanket />
      <Cooper ref={player} className="cooper-play" coat={coat} bones={bones} audio={audio}
        paused={paused} globalKeys onChange={setPose}
        aria-label="Guide Cooper with the pointer, a finger, or arrow keys. Press Space for both paws, L to load and B for bones." />
    </div>
    <DemoControls>
      <p className="cooper-hint"><MousePointer2 size={15} aria-hidden="true" />
        <span>{tip?.hint ?? `Move to guide Cooper. Shake, scroll, or drag the yarn.`}</span>
        <span>{tip?.touchHint ?? tip?.hint ?? `Drag to guide Cooper. Try a two-finger swipe.`}</span>
      </p>
      <DemoPanel>
        {menu}
        <div className="cooper-actions" role="group" aria-label="Quick actions">
          {actions.map(item => {
            const action = item.id === 'lieDown' && sleeping ? wake : item;
            const clip = action.clip ?? (action.id === 'yarn' ? 'stretch' : action.id);
            return <DemoChoice key={item.id} data-action={action.id} title={action.hint}
              selected={active === item.id} disabled={paused}
              onPointerEnter={() => setTip(action)} onPointerLeave={() => setTip(undefined)}
              onFocus={() => setTip(action)} onBlur={() => setTip(undefined)}
              onClick={() => player.current?.command(action.id)}>
              <span className="cooper-thumbnail">
                <Preview coat={coat} clip={clip} dir={action.dir ?? 0} frame={Math.floor(clips[clip].frames*action.sample)}
                  animate={tip === action && !reduced && !paused} />
              </span>
              <span className="cooper-mouse-label">{action.label}</span>
              <span className="cooper-touch-label">{action.touch ?? action.label}</span>
            </DemoChoice>;
          })}
        </div>
      </DemoPanel>
    </DemoControls>
  </>;
}
