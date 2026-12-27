import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, WrapText } from 'lucide-react';
import { DemoChoice, DemoCodeAction } from '../demo-ui/DemoChrome';
import { DemoDialog } from '../demo-ui/DemoDialog';
import { CodeView } from '../components/CodeView';
import { directions, displayName } from './labels';
import { black, CooperAnimation, type Coat, type CursorMode, type Selection } from '@johnson7543/cooper';
import { downloadModule, downloadPackage, downloadStrips } from './download';

interface ExportProps {
  coat: Coat;
  selection: Selection;
  inspect: boolean;
  cursor?: { size: number; mode: CursorMode };
  bones: boolean;
  onClose: () => void;
}

function reactSnippet({ selection, coat, inspect, bones, cursor }: ExportProps) {
  const component = cursor ? 'CooperProvider' : inspect ? 'CooperAnimation' : 'Cooper';
  const props = [
    cursor && `mode="${cursor.mode}" size={${cursor.size}}`,
    inspect && `action="${selection.clip}"`, inspect && `direction={${selection.dir}}`,
    coat !== black && 'coat="cocoa"', bones && 'bones',
  ].filter(Boolean);
  const element = [component, ...props].join(' ');
  if (cursor) return `// npm install ./cooper.tgz
import { CooperProvider } from "@johnson7543/cooper";
import App from "./App";

export default function Root() {
  return (
    <${element}>
      <App />
    </CooperProvider>
  );
}`;
  return `// npm install ./cooper.tgz
import { ${component} } from "@johnson7543/cooper";

export default function App() {
  return <${element} />;
}`;
}

const formats = {
  react: ['React', 'Download the package and install it in your React 19 project.'],
  javascript: ['JavaScript', 'Save cooper.js beside your app and import it as an ES module.'],
  png: ['PNG', 'Download the selected animation or all 128 views as transparent PNG strips.'],
} as const;
type Format = keyof typeof formats;

function snippet({ selection: { clip, dir }, coat, cursor, bones }: ExportProps) {
  const palette = coat === black ? 'black' : 'cocoa';
  if (cursor) return `import { mountCooperCursor, ${palette} } from "./cooper.js";

const cursor = mountCooperCursor({
  mode: "${cursor.mode}", size: ${cursor.size}, coat: ${palette}, bones: ${bones}
});

// Call cursor.destroy() when leaving the page.`;
  return `import { mountCooper, ${palette} } from "./cooper.js";

const canvas = document.createElement("canvas");
canvas.style.width = "100%";
canvas.style.height = "420px";
document.body.append(canvas);

const pet = mountCooper(canvas, { coat: ${palette} });
pet.command("${clip}");

// For a custom scene use the same renderer
// inside your existing animation loop.
// import { drawCooper } from "./cooper.js";
// drawCooper(ctx, {
//   action: "${clip}", direction: ${dir},
//   time: performance.now() / 1000,
//   x: 160, y: 150, size: 280, coat: ${palette}
// });

// Call pet.destroy() when leaving the page.`;
}

export function ExportDialog(props: ExportProps) {
  const { coat, selection, onClose } = props;
  const [format, setFormat] = useState<Format>('react');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [count, setCount] = useState(0);
  const [saving, setSaving] = useState('');
  const [wrap, setWrap] = useState(true);
  const [copy, setCopy] = useState('');
  const [error, setError] = useState('');
  const code = useRef<HTMLPreElement>(null);
  const react = format === 'react';
  const example = react ? reactSnippet(props) : snippet(props);
  useEffect(() => {
    if (copy !== 'done') return;
    const timer = window.setTimeout(() => setCopy(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copy]);

  async function copyCode() {
    setCopy('pending');
    try {
      await navigator.clipboard.writeText(example);
      setCopy('done');
    } catch {
      code.current?.focus();
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
      setCopy('failed');
    }
  }

  async function save(kind: 'package' | 'module' | 'one' | 'all') {
    setError('');
    setCount(0);
    setSaving(kind);
    const controller = new AbortController();
    pending.current = controller;
    try {
      if (kind === 'package') await downloadPackage();
      else if (kind === 'module') await downloadModule();
      else await downloadStrips(coat, kind === 'one' ? selection : undefined, controller.signal, setCount);
    } catch {
      setError('Unable to prepare this download. Please retry.');
    } finally {
      setSaving('');
    }
  }

  return <DemoDialog title="Export Cooper" closeLabel="Close export dialog" onClose={onClose}
    description={formats[format][1]}>
    <div className="season-tabs cooper-formats" role="group" aria-label="Export format">
      {(Object.keys(formats) as Format[]).map(id => (
        <DemoChoice key={id} data-share-mode={id} selected={format === id} disabled={!!saving || copy === 'pending'}
          onClick={() => { setFormat(id); setCopy(''); setError(''); }}>{formats[id][0]}</DemoChoice>
      ))}
    </div>
    <div className="season-tabs cooper-downloads">
      {format === 'png' ? <>
        <DemoChoice selected={false} disabled={!!saving} onClick={() => void save('one')}>
          <Download size={15} />{saving === 'one' ? 'Saving…' : 'Current strip'}
        </DemoChoice>
        <DemoChoice selected={false} disabled={!!saving} onClick={() => void save('all')}>
          <Download size={15} />{saving === 'all' ? `${count}/128` : 'All strips'}
        </DemoChoice>
      </> : <DemoChoice selected={false} disabled={!!saving} onClick={() => void save(react ? 'package' : 'module')}>
        <Download size={15} />{saving ? 'Saving…' : react ? 'Download cooper.tgz' : 'Download cooper.js'}
      </DemoChoice>}
    </div>
    <p className={error || copy === 'failed' ? 'cooper-message' : 'cooper-hidden'} role="status">
      {error || (copy === 'done' ? 'Code copied.' : copy === 'failed' ? 'Copy unavailable. The code is selected for manual copying.' : '')}
    </p>
    {format === 'png' ? <figure className="cooper-export-pose">
      <CooperAnimation action={selection.clip} direction={selection.dir} coat={coat} />
      <figcaption>{displayName(selection.clip)} · {directions[selection.dir]}</figcaption>
    </figure> : <section key={format} className="share-code-card cooper-example">
      <div className="share-code-header">
        <span>{react ? props.cursor ? 'Root.tsx' : 'App.tsx' : 'main.js'}</span>
        <div className="cooper-code-actions">
          <DemoCodeAction label="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapText /></DemoCodeAction>
          <DemoCodeAction label={copy === 'done' ? 'Copied' : react ? 'Copy React example' : 'Copy JavaScript'} disabled={copy === 'pending'} copied={copy === 'done'}
            onClick={() => void copyCode()}>{copy === 'done' ? <Check /> : <Copy />}</DemoCodeAction>
        </div>
      </div>
      <CodeView ref={code} language="tsx" ariaLabel={react ? 'React example code' : 'Canvas playback example'} code={example} wrapLines={wrap} />
    </section>}
  </DemoDialog>;
}
