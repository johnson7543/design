import { memo, useCallback, useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import { actions, CooperAnimation, sampleTime, type CooperAnimationHandle, type Action, type Coat, type CooperAudio, type Selection } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { FrameStrip, Inspector, type Background } from './Inspector';
import { directions, displayName } from './labels';
import { Preview } from './Preview';

export interface ViewProps {
  coat: Coat;
  menu: ReactNode;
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
  idle: [0, 5], walk: [1, 3], run: [2, 5], sit: [0, 10],
  pawLeft: [1, 4], pawRight: [7, 4], pawBoth: [0, 5], stretch: [2, 11],
  meow: [0, 12], purr360: [0, 8], roll: [2, 10], spinFall: [0, 34],
  lieDown: [1, 24], sleep: [0, 5], wake: [1, 22], loading: [0, 8],
} satisfies Record<Action, [direction: number, frame: number]>;
const clips = Object.keys(samples) as Action[];

const ActionGrid = memo(function ActionGrid({ clip, coat, animate, onChoose }: {
  clip: Action;
  coat: Coat;
  animate: boolean;
  onChoose: (action: Action) => void;
}) {
  const [hover, setHover] = useState<Action>();
  return <div className="cooper-actions" role="group" aria-label="Actions">
    {clips.map(action => {
      const [dir, frame] = samples[action];
      return <DemoChoice key={action} data-action={action} selected={clip === action}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(action); }}
        onPointerLeave={() => setHover(undefined)}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHover(action); }}
        onBlur={() => setHover(undefined)} onClick={() => onChoose(action)}>
        <span className="cooper-thumbnail">
          <Preview coat={coat} clip={action} dir={dir} frame={frame} animate={animate && hover === action} />
        </span>
        {displayName(action)}
      </DemoChoice>;
    })}
  </div>;
});

export function Playground({ coat, menu, paused, reduced, selection, onSelect, audio, meowRef, bones,
  background, onBackground }: PlaygroundProps) {
  const { clip, dir } = selection;
  const player = useRef<CooperAnimationHandle>(null);
  const [manualPlay, setManualPlay] = useState<boolean>();
  const [frameIndex, setFrame] = useState(0);
  const [finished, setFinished] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [bounds, setBounds] = useState(false);
  const [strip, setStrip] = useState(false);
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
    if (action === clip) player.current?.seek(reduced ? samples[action][1] : 0);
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
      <div className="cooper-cell" data-guides={bounds}>
        <CooperAnimation ref={player} className="cooper-preview" data-frame={frame}
          aria-label={['Cooper', displayName(clip), directions[dir]].join(', ')}
          action={clip} direction={dir} coat={coat} bones={bones} shadow={background === 'Spring'}
          speed={speed} loop={loop} audio={audio} onFrame={onFrame} paused={paused || !playing}
          reducedMotion={false} time={reduced && manualPlay === undefined ? sampleTime(clip, samples[clip][1]) : undefined} />
      </div>
      <p>{displayName(clip)} · {directions[dir]} · {duration} s{bones && ' · 35 joints'}</p>
    </div>
    <DemoControls>
      {strip && <FrameStrip {...selection} coat={coat} frame={frame} bones={bones} onSeek={seek} />}
      <DemoPanel>
        {menu}
        <ActionGrid clip={clip} coat={coat} animate={!paused && !reduced} onChoose={choose} />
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
          background={background} onBackground={onBackground} bounds={bounds} onBounds={setBounds}
          strip={strip} onStrip={setStrip} />
      </DemoPanel>
    </DemoControls>
  </>;
}
