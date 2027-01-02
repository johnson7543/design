import { memo, useCallback, useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import { PawPrint } from 'lucide-react';
import { actions, CooperAnimation, sampleTime, type CooperAnimationHandle, type Action, type CooperAudio, type Selection } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { FrameStrip, Inspector, type Background } from './Inspector';
import { directions, displayName } from './labels';
import { Preview } from './Preview';

export interface ViewProps {
  tools: ReactNode;
  paused: boolean;
  reduced: boolean;
  bones: boolean;
  audio: CooperAudio;
  meowRef: RefObject<(() => void) | null>;
}

type PlaygroundProps = ViewProps & {
  selection: Selection;
  onSelect: (selection: Selection) => void;
  background: Background;
  onBackground: (value: Background) => void;
};

// Give each button a recognizable pose, even when its first frame is idle.
const samples = {
  idle: 5, walk: 3, run: 5, sit: 10,
  pawLeft: 4, pawRight: 4, pawBoth: 5, stretch: 11,
  meow: 12, purr360: 8, roll: 10, spinFall: 34,
  lieDown: 24, sleep: 5, wake: 22, loading: 8,
} satisfies Record<Action, number>;
const clips = Object.keys(samples) as Action[];

const ActionGrid = memo(function ActionGrid({ clip, dir, animate, onChoose }: Selection & {
  animate: boolean;
  onChoose: (action: Action) => void;
}) {
  const [hover, setHover] = useState<Action>();
  return <div className="cooper-actions" role="group" aria-label="Actions">
    {clips.map(action => {
      return <DemoChoice key={action} data-action={action} selected={clip === action}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(action); }}
        onPointerLeave={() => setHover(undefined)}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHover(action); }}
        onBlur={() => setHover(undefined)} onClick={() => onChoose(action)}>
        <span className="cooper-thumbnail">
          <Preview clip={action} dir={dir} frame={samples[action]} animate={animate && hover === action} />
        </span>
        {displayName(action)}
      </DemoChoice>;
    })}
  </div>;
});

export function Playground({ tools, paused, reduced, selection, onSelect, audio, meowRef, bones,
  background, onBackground }: PlaygroundProps) {
  const { clip, dir } = selection;
  const player = useRef<CooperAnimationHandle>(null);
  const [manualPlay, setManualPlay] = useState<boolean>();
  const [frameIndex, setFrame] = useState(0);
  const [finished, setFinished] = useState(false);
  const [speed, setSpeed] = useState(1);
  const { frames, duration, loop } = actions[clip];
  const frame = Math.min(frameIndex, frames-1);
  const playing = (manualPlay ?? !reduced) && !finished;
  const onFrame = useCallback((index: number, done: boolean) => {
    setFrame(index);
    setFinished(done);
  }, []);

  const choose = useCallback((action: Action) => {
    audio.stop();
    audio.unlock();
    audio.playAction(action);
    if (action === clip) player.current?.seek(reduced ? samples[action] : 0);
    setManualPlay(undefined);
    onSelect({ clip: action, dir });
  }, [audio, clip, dir, onSelect, reduced]);
  useImperativeHandle(meowRef, () => () => choose('meow'), [choose]);

  function seek(value: number) {
    audio.stop();
    setManualPlay(false);
    player.current?.seek((value + frames) % frames);
  }

  return <>
    <div className="cooper-inspect">
      <div className="cooper-cell">
        <CooperAnimation ref={player} className="cooper-preview" data-frame={frame}
          aria-label={['Cooper', displayName(clip), directions[dir]].join(', ')}
          action={clip} direction={dir} bones={bones} shadow={background === 'Spring'}
          speed={speed} loop={loop} audio={audio} onFrame={onFrame} paused={paused || !playing}
          reducedMotion={false} time={reduced && manualPlay === undefined ? sampleTime(clip, samples[clip]) : undefined} />
      </div>
      <p>{displayName(clip)} · {directions[dir]} · {duration} s{bones && ' · 35 joints'}</p>
    </div>
    <DemoControls>
      <FrameStrip {...selection} frame={frame} bones={bones} onSeek={seek} />
      <DemoPanel>
        <div className="action-buttons-row">
          <span className="cooper-panel-heading"><PawPrint size={15} aria-hidden="true" />Actions</span>
          {tools}
        </div>
        <ActionGrid {...selection} animate={!paused && !reduced} onChoose={choose} />
        <Inspector {...selection} frame={frame} speed={speed} onSpeed={setSpeed} playing={playing}
          onSeek={seek} onPlay={() => {
            if (finished) player.current?.seek(0);
            if (playing) audio.stop();
            setManualPlay(!playing);
          }}
          onDirection={next => {
            onSelect({ clip, dir: next });
            if (finished && manualPlay !== false && !reduced) player.current?.seek(0);
          }}
          background={background} onBackground={onBackground} />
      </DemoPanel>
    </DemoControls>
  </>;
}
