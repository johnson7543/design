import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, BookOpen, CircleDot, MousePointer2, RotateCcw } from 'lucide-react';
import { actions, CooperAnimation, CooperProvider, CooperWatcher, CooperYarnBalls, useCooper,
  defaultCursorSize, minCursorSize, maxCursorSize,
  type Action, type CursorMode, type PetPose } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { displayName } from './labels';
import type { ViewProps } from './Playground';

const gestures: Record<Action, string> = {
  walk: 'Move slowly', run: 'Dash or drag',
  pawLeft: 'Left-click', pawRight: 'Right-click', pawBoth: 'Middle-click',
  stretch: 'Pause drag', roll: 'Scroll', meow: 'Volume +/−',
  purr360: 'Soft shake', spinFall: 'Fast shake',
  idle: 'Stop or Esc', sit: 'Pause 1 s', lieDown: 'Pause 2.2 s', sleep: 'Wait longer',
  wake: 'Move again', loading: 'Press L',
};
const clips = Object.keys(gestures) as Action[];

function CursorPlaybook({ live }: { live: Action | null }) {
  return <section className="cooper-playbook" aria-labelledby="cooper-playbook-title">
    <h2 id="cooper-playbook-title"><BookOpen size={15} aria-hidden="true" />Cursor playbook</h2>
    <dl>
      {clips.map(clip => (
        <div key={clip} data-clip={clip} aria-current={live === clip ? 'true' : undefined}>
          <dt>{gestures[clip]}</dt>
          <dd><ArrowRight size={13} aria-hidden="true" />{displayName(clip)}</dd>
        </div>
      ))}
    </dl>
  </section>;
}

type CursorProps = ViewProps & {
  clip: Action;
  dir: number;
  onDirection: (dir: number) => void;
  onClip: (action: Action) => void;
  mode: CursorMode;
  size: number;
  onSize: (size: number) => void;
  onMode: (mode: CursorMode) => void;
};

export function CursorDemo(props: CursorProps) {
  const { mode, size, bones, audio, paused, onDirection } = props;
  const [live, setLive] = useState<Action | null>(null);
  const last = useRef<PetPose | null>(null);

  // Snapshot Cooper's visible heading when Export pauses the stage so the PNG
  // preview keeps the direction Cooper had when the user opened Export.
  useEffect(() => {
    if (paused && last.current) onDirection(last.current.root.yaw*4/Math.PI);
  }, [paused, onDirection]);

  // Hand off the heading to the preview and export when the cursor hides.
  // Per-frame movement stays outside React state.
  const onPose = useCallback((pose: PetPose | null) => {
    const previous = last.current;
    last.current = pose;
    if (!pose && previous) onDirection(previous.root.yaw*4/Math.PI);
    if (pose?.action !== previous?.action) setLive(pose?.action ?? null);
  }, [onDirection]);

  return <CooperProvider mode={mode} size={size} bones={bones} audio={audio} onPose={onPose}>
    <CursorControls {...props} live={live} />
  </CooperProvider>;
}

function CursorControls({ tools, bones, reduced, paused, clip, dir, onClip, onSize, onMode, meowRef, live, audio }:
  CursorProps & { live: Action | null }) {
  const { command, mode, size } = useCooper();
  const percent = Math.round(100*size/defaultCursorSize);
  const choose = useCallback((action: Action) => {
    onClip(action);
    command(action);
    if (!live) {
      audio.unlock();
      audio.playAction(action);
    }
  }, [onClip, command, live, audio]);
  useImperativeHandle(meowRef, () => () => choose('meow'), [choose]);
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
      <CooperWatcher bones={bones} paused={paused} />
      <CooperYarnBalls paused={paused} />
      {!live && <CooperAnimation className="cooper-cursor-preview" cursorMode={mode}
        style={{ width: size, '--cooper-size-ratio': size/maxCursorSize } as CSSProperties}
        action={clip} direction={dir} bones={bones} paused={paused} shadow
        time={reduced && clip !== 'idle' ? actions[clip].duration*.4 : undefined} />}
    </div>
    <DemoControls>
      <p className="cooper-hint"><MousePointer2 size={15} aria-hidden="true" />
        {reduced ? 'Tap or drag a ball. Reduced motion is on.'
          : live ? 'Click to swat a ball, drag to throw, or scroll to roll.'
            : 'Tap or drag a ball. Move your mouse to try Cooper.'}
      </p>
      <DemoPanel>
        <div className="action-buttons-row">
          <div className="design-type-tabs" role="group" aria-label="Cursor mode">
            <DemoChoice selected={mode === 'replace'} onClick={() => onMode('replace')}>
              <CircleDot size={15} /><span>Replace<span className="cooper-mode-noun"> cursor</span></span>
            </DemoChoice>
            <DemoChoice selected={mode === 'beside'} onClick={() => onMode('beside')}>
              <MousePointer2 size={15} /><span>Beside<span className="cooper-mode-noun"> cursor</span></span>
            </DemoChoice>
          </div>
          {tools}
        </div>
        <div className="cooper-size">
          <label className="transition-speed-control">
            <span>Size</span>
            <input className="transition-speed-slider" type="range" min={minCursorSize} max={maxCursorSize} step={4}
              aria-label="Cursor size" aria-valuetext={size + ' pixels, ' + percent + '%'} value={size}
              onChange={event => onSize(event.currentTarget.valueAsNumber)} />
            <output><strong>{size} px</strong><span>{percent}%</span></output>
          </label>
          <button type="button" className="drawer-icon-btn" aria-label="Reset cursor size"
            title={`Reset to ${defaultCursorSize} px (100%)`} disabled={size === defaultCursorSize}
            onClick={() => onSize(defaultCursorSize)}>
            <RotateCcw size={16} />
          </button>
        </div>
        <CursorPlaybook live={live} />
      </DemoPanel>
    </DemoControls>
  </>;
}
