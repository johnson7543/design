import { useEffect, useState } from 'react';
import { CircleDot, MousePointer2 } from 'lucide-react';
import { actions, CooperAnimation, useCooper, type Action, type CursorMode } from '@johnson7543/cooper';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { Blanket } from './Preview';
import type { ViewProps } from './Playground';

const tricks = [
  ['meow', 'Meow'], ['purr360', 'Purr'], ['roll', 'Roll'], ['stretch', 'Stretch'],
] as const;

type CursorProps = Pick<ViewProps, 'menu' | 'coat' | 'bones' | 'reduced' | 'paused' | 'onStrip'> & {
  size: number;
  onSize: (size: number) => void;
  onMode: (mode: CursorMode) => void;
};

export function CursorDemo({ menu, coat, bones, reduced, paused, onStrip, size, onSize, onMode }: CursorProps) {
  const { command, mode } = useCooper();
  const [clip, setClip] = useState<Action>('idle');
  const [mouse, setMouse] = useState(false);
  useEffect(() => {
    const detect = (event: PointerEvent) => {
      if (mouse !== (event.pointerType === 'mouse')) setMouse(!mouse);
    };
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Tab') setMouse(false);
    }
    window.addEventListener('pointermove', detect, { passive: true });
    window.addEventListener('pointerdown', detect, { passive: true });
    window.addEventListener('keydown', keyboard);
    return () => {
      window.removeEventListener('pointermove', detect);
      window.removeEventListener('pointerdown', detect);
      window.removeEventListener('keydown', keyboard);
    };
  }, [mouse]);
  const dir = clip === 'idle' ? 7 : 0;
  useEffect(() => onStrip({ clip, dir }), [clip, dir, onStrip]);

  const preview = reduced || !mouse;
  return <>
    <div className="cooper-scene cooper-cursor-stage">
      <Blanket />
      <div className="cooper-cursor-sample">
        {preview
          ? <div className="cooper-cursor-preview" data-mode={mode} style={{ width: size }}>
              {mode === 'beside' && <MousePointer2 size={20} aria-hidden="true" />}
              <CooperAnimation action={clip} coat={coat} bones={bones} paused={paused} direction={dir}
                time={reduced ? actions[clip].duration*.4 : undefined} />
            </div>
          : <h2>{mode === 'replace' ? 'Cooper is your cursor' : 'Cooper follows your cursor'}</h2>}
        <label>Size
          <input type="range" min="40" max="128" step="4" aria-label="Cursor size" value={size}
            onChange={event => onSize(event.currentTarget.valueAsNumber)} />
          <output>{size} px</output>
        </label>
      </div>
    </div>
    <DemoControls>
      <p className="cooper-hint"><MousePointer2 size={15} aria-hidden="true" />
        {reduced ? 'Reduced motion keeps your system cursor.' : !mouse ? 'Move a mouse to try the live cursor.'
          : 'Move anywhere on this page. Try clicking, scrolling or shaking.'}
      </p>
      <DemoPanel>
        {menu}
        <div className="season-tabs" role="group" aria-label="Cursor mode">
          <DemoChoice selected={mode === 'replace'} onClick={() => onMode('replace')}>
            <CircleDot size={15} />Replace cursor
          </DemoChoice>
          <DemoChoice selected={mode === 'beside'} onClick={() => onMode('beside')}>
            <MousePointer2 size={15} />Beside cursor
          </DemoChoice>
        </div>
        <div className="season-tabs" role="group" aria-label="Cursor actions">
          {tricks.map(([id, label]) => (
            <DemoChoice key={id} selected={clip === id} disabled={paused}
              onClick={() => { setClip(id); command(id); }}>{label}</DemoChoice>
          ))}
        </div>
      </DemoPanel>
    </DemoControls>
  </>;
}
