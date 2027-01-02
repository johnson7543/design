import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TREE_THEME_PRESETS } from 'designqr';
import { Bone, Cpu, Info, MousePointer2, PawPrint } from 'lucide-react';
import { DemoExportButton, DemoHeader } from '../demo-ui/DemoChrome';
import type { Background } from './Inspector';
import { Playground } from './Playground';
import { CursorDemo } from './CursorDemo';
import { ExportDialog } from './ExportDialog';
import { CooperAudio, defaultCursorSize, useCooperReducedMotion,
  type Action, type CursorMode, type Selection } from '@johnson7543/cooper';
import { Sound } from './Sound';
import './cooper.css';

const springThemeStyle = {
  '--cooper-sky-top': TREE_THEME_PRESETS.spring.skyTop,
  '--cooper-sky-bottom': TREE_THEME_PRESETS.spring.skyBottom,
} as CSSProperties;

export default function CooperPage() {
  const [selected, select] = useState<Selection>({ clip: 'idle', dir: 0 });
  const [exporting, setExporting] = useState(false);
  const [bones, setBones] = useState(false);
  const [audio] = useState(() => new CooperAudio());
  const meow = useRef<() => void>(null);
  const [cursor, setCursor] = useState(() => window.location.hash !== '#playground');
  const [cursorClip, setCursorClip] = useState<Action>('idle');
  const [cursorDir, setCursorDir] = useState(0);
  const [cursorMode, setCursorMode] = useState<CursorMode>('replace');
  const [cursorSize, setCursorSize] = useState(defaultCursorSize);
  const [bg, setBg] = useState<Background>('Spring');
  const reduced = useCooperReducedMotion();
  const view = cursor ? 'Spring' : bg;
  useEffect(() => () => audio.close(), [audio]);
  useEffect(() => {
    if (exporting) audio.stop();
    function toggle(event: KeyboardEvent) {
      if (!exporting && !event.repeat && !event.ctrlKey && !event.metaKey &&
          !event.altKey && event.key.toLowerCase() === 'b' && !(event.target as HTMLElement)?.closest?.('input,select')) {
        setBones(value => !value);
      }
    }
    window.addEventListener('keydown', toggle);
    return () => {
      audio.stop();
      window.removeEventListener('keydown', toggle);
    };
  }, [audio, exporting, cursor]);

  const tools = <div className="cooper-tools">
    <button type="button" className={`drawer-icon-btn${bones ? ' active' : ''}`}
      title={`${bones ? 'Hide' : 'Show'} bones (B)`} aria-label="Show bones" aria-pressed={bones}
      onClick={() => setBones(value => !value)}><Bone size={17} /></button>
    <Sound audio={audio} paused={exporting} meow={() => meow.current?.()} />
    <DemoExportButton label="Export Cooper" aria-expanded={exporting} onClick={() => setExporting(true)} />
  </div>;
  const shared = { tools, bones, reduced, paused: exporting, audio, meowRef: meow };
  return (
    <main className="app-root cooper" style={springThemeStyle} data-view={view}
      data-stage-tone={view === 'Dark' ? 'night' : undefined}
      onContextMenu={event => {
        if (!exporting && (event.button === 2 || event.ctrlKey)) event.preventDefault();
      }}>
      <DemoHeader
        title="Cooper"
        brandExtras={<>
          <div className="tech-badge" title="Canvas 2D Mode">
            <Cpu size={12} aria-hidden="true" />
            <span>Canvas 2D</span>
          </div>
          <details className="header-info">
            <summary
              className="header-info-trigger"
              aria-label="Show inspiration credits"
              title="Inspiration credits"
            >
              <Info size={14} aria-hidden="true" />
            </summary>
            <div className="header-info-popover" role="note">
              <p className="header-info-title">Inspired by</p>
              <ul className="header-info-list">
                <li>
                  <a href="https://www.catcursor.space/" target="_blank" rel="noreferrer">
                    <span className="header-info-author">Bitan</span>
                    <span>Cat Cursor</span>
                  </a>
                </li>
              </ul>
            </div>
          </details>
        </>}
        actions={
          <div className="view-mode-group" role="group" aria-label="View">
            <button
              type="button"
              className={`mode-btn${cursor ? ' active' : ''}`}
              onClick={() => setCursor(true)}
              title="Cursor"
              aria-label="Cursor"
              aria-pressed={cursor}
            >
              <MousePointer2 size={16} aria-hidden="true" />
              <span className="btn-label">Cursor</span>
            </button>
            <button
              type="button"
              className={`mode-btn${!cursor ? ' active' : ''}`}
              onClick={() => setCursor(false)}
              title="Playground"
              aria-label="Playground"
              aria-pressed={!cursor}
            >
              <PawPrint size={16} aria-hidden="true" />
              <span className="btn-label">Playground</span>
            </button>
          </div>
        }
      />
      {cursor
        ? <CursorDemo {...shared} mode={cursorMode} size={cursorSize} onSize={setCursorSize} onMode={setCursorMode}
            clip={cursorClip} onClip={setCursorClip} dir={cursorDir} onDirection={setCursorDir} />
        : <Playground {...shared} selection={selected} onSelect={select} background={bg} onBackground={setBg} />}
      {exporting && <ExportDialog selection={cursor ? { clip: cursorClip, dir: (Math.round(cursorDir)%8+8)%8 } : selected} bones={bones}
        shadow={!cursor && bg === 'Spring'}
        cursor={cursor ? { size: cursorSize, mode: cursorMode } : undefined} onClose={() => setExporting(false)} />}
    </main>
  );
}
