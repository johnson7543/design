import { useRef, useState } from 'react';
import { Cooper, CooperAnimation, CooperProvider, CooperWatcher, defaultCursorSize, useCooper,
  type CooperHandle, type CursorMode, type PlayFrame } from '@johnson7543/cooper';

function CursorControls({ toggle, onMode, onSize }: {
  toggle: () => void; onMode: (mode: CursorMode) => void; onSize: (value: number) => void;
}) {
  const { command, enabled, mode, size } = useCooper();
  return <section aria-label="App cursor">
    <button onClick={toggle}>{enabled ? 'Disable cursor' : 'Enable cursor'}</button>
    <button onClick={() => onMode(mode === 'replace' ? 'beside' : 'replace')}>
      {mode === 'replace' ? 'Beside cursor' : 'Replace cursor'}
    </button>
    <button onClick={() => command('meow')} disabled={!enabled}>Cursor meow</button>
    <button onClick={() => onSize(size === defaultCursorSize ? defaultCursorSize/2 : defaultCursorSize)}>
      Cursor size {size}
    </button>
    <a href="#animation">Animation</a>
    <input aria-label="Try typing" placeholder="Try typing" />
    <input aria-label="Try dragging" type="range" />
    <span data-cooper-cursor="native">Native pointer</span>
  </section>;
}

export default function App() {
  const pet = useRef<CooperHandle>(null);
  const [frame, setFrame] = useState<PlayFrame>();
  const [paused, setPaused] = useState(false);
  const [cocoa, setCocoa] = useState(false);
  const [visible, setVisible] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [size, setSize] = useState(defaultCursorSize);
  const [mode, setMode] = useState<CursorMode>('replace');

  return <CooperProvider size={size} mode={mode} enabled={enabled} coat={cocoa ? 'cocoa' : 'black'}>
    <CursorControls toggle={() => setEnabled(!enabled)} onMode={setMode} onSize={setSize} />
    <button onClick={() => pet.current?.command('meow')}>Meow</button>
    <button onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button>
    <button onClick={() => setCocoa(!cocoa)}>Switch coat</button>
    <button onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
    {visible && (
      <Cooper ref={pet} onChange={setFrame} paused={paused} coat={cocoa ? 'cocoa' : 'black'} />
    )}
    <output>{frame?.clip}</output>
    <CooperAnimation id="animation" action="walk" direction={2} paused={paused} style={{ width: 160 }} />
    <CooperWatcher style={{ width: 120 }} paused={paused} />
  </CooperProvider>;
}
