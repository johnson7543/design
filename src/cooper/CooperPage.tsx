import { useEffect, useRef, useState } from 'react';
import { Bone, Film, MousePointer2, Palette, PawPrint } from 'lucide-react';
import { DemoChoice, DemoExportButton, DemoHeader } from '../demo-ui/DemoChrome';
import { Inspector, type Background } from './Inspector';
import { Playground } from './Playground';
import { CursorDemo } from './CursorDemo';
import { ExportDialog } from './ExportDialog';
import { black, cocoa, CooperAudio, CooperProvider, type CursorMode, type Selection } from '@johnson7543/cooper';
import { Sound } from './Sound';
import './cooper.css';

export default function CooperPage() {
  const [selected, select] = useState<Selection>({ clip: 'idle', dir: 1 });
  const [exporting, setExporting] = useState(false);
  const [bones, setBones] = useState(false);
  const [coat, setCoat] = useState(black);
  const [audio] = useState(() => new CooperAudio());
  const meow = useRef<() => void>(null);
  const [mode, setMode] = useState<'play' | 'cursor' | 'inspect'>('play');
  const [cursorMode, setCursorMode] = useState<CursorMode>('replace');
  const [cursorSize, setCursorSize] = useState(72);
  const inspect = mode === 'inspect', cursor = mode === 'cursor';
  const [bg, setBg] = useState<Background>('Light');
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const view = inspect ? bg : 'Play';
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    media.addEventListener('change', change);
    return () => {
      audio.close();
      media.removeEventListener('change', change);
    };
  }, [audio]);
  useEffect(() => {
    if (exporting || mode !== 'play') audio.stop();
    function toggle(event: KeyboardEvent) {
      if (!exporting && !event.repeat && !event.ctrlKey && !event.metaKey &&
          !event.altKey && event.key.toLowerCase() === 'b' && !(event.target as HTMLElement)?.closest?.('input,select')) {
        setBones(value => !value);
      }
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, [audio, exporting, mode]);

  const menu = <div className="action-buttons-row">
    <div className="design-type-tabs" role="group" aria-label="View">
      <DemoChoice selected={mode === 'play'} aria-label="Playground" onClick={() => setMode('play')}>
        <PawPrint size={15} /><span>Play<span className="cooper-long-label">ground</span></span>
      </DemoChoice>
      <DemoChoice selected={cursor} onClick={() => setMode('cursor')}><MousePointer2 size={15} />Cursor</DemoChoice>
      <DemoChoice selected={inspect} onClick={() => setMode('inspect')}><Film size={15} />Inspector</DemoChoice>
    </div>
    <div className="cooper-files">
      <button type="button" className={`drawer-icon-btn${coat === cocoa ? ' active' : ''}`}
        aria-label="Cocoa coat" aria-pressed={coat === cocoa} title={coat === black ? 'Try cocoa coat' : 'Restore black coat'}
        onClick={() => setCoat(coat === black ? cocoa : black)}><Palette size={17} /></button>
      <DemoExportButton label="Export Cooper" aria-expanded={exporting} onClick={() => setExporting(true)} />
    </div>
  </div>;
  const View = inspect ? Inspector : Playground;
  return (
    <CooperProvider enabled={cursor && !exporting} mode={cursorMode} size={cursorSize} coat={coat} bones={bones}>
      <main className="app-root cooper" data-view={view} data-stage-tone={view === 'Dark' ? 'night' : undefined}>
        {!inspect && <div className="cooper-blanket" aria-hidden="true" />}
        <DemoHeader title="Cooper" githubLabel="Cooper" actions={<>
          <button type="button" className={`drawer-icon-btn${bones ? ' active' : ''}`}
            title={`${bones ? 'Hide' : 'Show'} bones (B)`} aria-label="Show bones" aria-pressed={bones}
            onClick={() => setBones(value => !value)}><Bone size={17} /></button>
          {mode === 'play' && <Sound audio={audio} paused={exporting} meow={() => meow.current?.()} />}
        </>} />
        {cursor
          ? <CursorDemo menu={menu} coat={coat} bones={bones} reduced={reduced} paused={exporting}
              size={cursorSize} onSize={setCursorSize} onMode={setCursorMode} onStrip={select} />
          : <View coat={coat} menu={menu} audio={audio} meowRef={meow} bones={bones}
              reduced={reduced} paused={exporting} onStrip={select} background={bg} onBackground={setBg} />}
        {exporting && <ExportDialog coat={coat} selection={selected} inspect={inspect} bones={bones}
          cursor={cursor ? { size: cursorSize, mode: cursorMode } : undefined} onClose={() => setExporting(false)} />}
      </main>
    </CooperProvider>
  );
}
