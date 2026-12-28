import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CircleDot, MousePointer2, Scaling } from 'lucide-react';
import { actions, CooperAnimation, CooperProvider, drawCooper, useCooper,
  type Action, type CursorMode, type PetPose } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { Preview } from './Preview';
import type { ViewProps } from './Playground';

const tricks = [
  ['meow', 'Meow'], ['purr360', 'Purr'], ['roll', 'Roll'], ['stretch', 'Stretch'],
] as const;

type CursorProps = ViewProps & {
  mode: CursorMode;
  size: number;
  onSize: (size: number) => void;
  onMode: (mode: CursorMode) => void;
};

export function CursorDemo(props: CursorProps) {
  const { mode, size, bones, coat, audio, paused } = props;
  const mirror = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState<Action | null>(null);
  const last = useRef<Action | null>(null);

  // Replay the exact blended pose, including drag holds and wheel reversals.
  // Only an action change needs to render the React controls again.
  const onPose = useCallback((pose: PetPose | null) => {
    const action = pose?.action ?? null;
    if (action !== last.current) {
      last.current = action;
      setLive(action);
    }
    const canvas = mirror.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (pose) {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      if (!width || !height) return;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (pose) drawCooper(ctx, { pose, bones, coat, shadow: true });
  }, [bones, coat]);

  return <CooperProvider enabled={!paused} mode={mode} size={size} coat={coat} bones={bones} audio={audio} onPose={onPose}>
    <CursorControls {...props} live={live}>
      <canvas ref={mirror} className="cooper-mirror" aria-hidden="true" />
    </CursorControls>
  </CooperProvider>;
}

function CursorControls({ menu, coat, bones, reduced, paused, onStrip, size, onSize, onMode, meowRef, live, audio, children }:
  CursorProps & { live: Action | null; children: ReactNode }) {
  const { command, mode } = useCooper();
  const [clip, setClip] = useState<Action>('idle');
  const choose = useCallback((action: Action) => {
    setClip(action);
    command(action);
    if (!live && action === 'meow') {
      audio.unlock();
      audio.play(audio.level < 40 ? 'soft' : 'meow');
    }
  }, [command, live, audio]);
  useImperativeHandle(meowRef, () => () => choose('meow'), [choose]);
  useEffect(() => onStrip({ clip, dir: 0 }), [clip, onStrip]);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (paused || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          (event.target as Element)?.closest?.('input,select,textarea')) return;
      if (event.key.toLowerCase() === 'l') choose((live ?? clip) === 'loading' ? 'idle' : 'loading');
      if (event.key === 'Escape') choose('idle');
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [paused, choose, clip, live]);

  return <>
    <div className="cooper-scene cooper-cursor-stage">
      {children}
      {!live && <div className="cooper-cursor-preview" data-mode={mode}
        style={{ '--cooper-preview-scale': size/128 } as CSSProperties}>
        {mode === 'beside' && <MousePointer2 size={20} aria-hidden="true" />}
        <CooperAnimation action={clip} coat={coat} bones={bones} paused={paused}
          time={reduced ? actions[clip].duration*.4 : undefined} />
      </div>}
    </div>
    <DemoControls>
      <p className="cooper-hint"><MousePointer2 size={15} aria-hidden="true" />
        {reduced ? 'Reduced motion keeps your system cursor.' : !live ? 'Move a mouse to try the live cursor.'
          : 'Click to swat, drag to hold, scroll to roll, or shake to tumble.'}
      </p>
      <DemoPanel>
        {menu}
        <div className="cooper-cursor-settings">
          <div className="season-tabs" role="group" aria-label="Cursor mode">
            <DemoChoice selected={mode === 'replace'} onClick={() => onMode('replace')}>
              <CircleDot size={15} />Replace cursor
            </DemoChoice>
            <DemoChoice selected={mode === 'beside'} onClick={() => onMode('beside')}>
              <MousePointer2 size={15} />Beside cursor
            </DemoChoice>
          </div>
          <label className="cooper-size" title="Cursor size in pixels">
            <span>Size (px)</span>
            <span className="transition-speed-control">
              <Scaling size={15} className="transition-speed-icon" aria-hidden="true" />
              <input className="transition-speed-slider" type="range" min="40" max="128" step="4"
                aria-label="Cursor size" aria-valuetext={size + ' pixels'} value={size}
                onChange={event => onSize(event.currentTarget.valueAsNumber)} />
              <output className="transition-speed-value">{size}</output>
            </span>
          </label>
        </div>
        <div className="season-tabs" role="group" aria-label="Cursor actions">
          {tricks.map(([id, label]) => (
            <DemoChoice key={id} selected={(live ?? clip) === id} disabled={paused}
              onClick={() => choose(id)}>
              <span className="cooper-thumbnail">
                <Preview coat={coat} clip={id} dir={0} frame={Math.floor(actions[id].frames*.4)} />
              </span>
              {label}
            </DemoChoice>
          ))}
        </div>
      </DemoPanel>
    </DemoControls>
  </>;
}
