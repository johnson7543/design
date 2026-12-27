import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft,
  ArrowUpRight, Move, Pause, Play, Scan, StepBack, StepForward } from 'lucide-react';
import { DemoChoice, DemoControls, DemoPanel } from '../demo-ui/DemoChrome';
import { Preview } from './Preview';
import { directions, displayName } from './labels';
import { actions, sampleTime, type Action } from '@johnson7543/cooper';
import type { ViewProps } from './Playground';

const compass = [5, 4, 3, 6, -1, 2, 7, 0, 1];
const arrows = [ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, ArrowUp, ArrowUpLeft, ArrowLeft, ArrowDownLeft];
export type Background = 'Light' | 'Dark' | 'Checker';

export function Inspector({ coat, paused, reduced, menu, onStrip, background, onBackground, bones }: ViewProps & {
  background: Background;
  onBackground: (value: Background) => void;
}) {
  const [clip, setClip] = useState<Action>('idle');
  const [dir, setDir] = useState(0);
  const [autoplay, setAutoplay] = useState<boolean>();
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [bounds, setBounds] = useState(false);
  const film = useRef<HTMLDivElement>(null);
  const clips = Object.keys(actions);
  const { frames, loop, duration } = actions[clip];
  const frame = Math.min(frames-1, Math.floor(time/duration*(loop ? frames : frames-1) + 1e-7));
  const playing = (autoplay ?? !reduced) && (loop || time < duration);
  useEffect(() => onStrip({ clip, dir }), [clip, dir, onStrip]);

  useEffect(() => {
    if (!playing || paused) return;
    let raf = 0;
    let last = performance.now();
    function tick(now: number) {
      const dt = Math.max(0, Math.min(.05, (now-last)/1000)) * speed;
      last = now;
      setTime(t => loop ? (t+dt)%duration : Math.min(duration,t+dt));
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, paused, speed, duration, loop, clip]);
  useEffect(() => {
    const row = film.current!;
    const item = row.children[frame] as HTMLButtonElement;
    const left = item.offsetLeft;
    if (left < row.scrollLeft || left + item.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = left - (row.clientWidth - item.offsetWidth) / 2;
    }
  }, [frame, clip, dir]);

  function seek(value: number) {
    setAutoplay(false);
    setTime(sampleTime(clip,(value + frames) % frames));
  }

  return <>
    <div className="cooper-inspect">
      <div className="cooper-cell" data-guides={bounds}>
        <Preview main coat={coat} clip={clip} dir={dir} frame={frame} bones={bones} time={time} />
      </div>
      <p>{displayName(clip)} · {directions[dir]} · {duration} s · {bones ? '35 joints' : 'Canvas 2D'}</p>
    </div>
    <DemoControls>
      <div className="cooper-film" role="group" aria-label="Sprite strip" ref={film}>
        {Array.from({ length: frames }, (_, i) => (
          <button key={i} aria-label={`Frame ${i + 1}`} type="button" aria-pressed={frame === i}
            tabIndex={i === frame ? 0 : -1}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              const target = (i + (event.key === 'ArrowLeft' ? -1 : 1) + frames) % frames;
              seek(target);
              (film.current!.children[target] as HTMLButtonElement).focus({ preventScroll: true });
            }}
            onClick={() => seek(i)}>
            <Preview coat={coat} clip={clip} dir={dir} frame={i} bones={bones} />
          </button>
        ))}
      </div>
      <DemoPanel>
        {menu}
        <div className="cooper-inspect-tools">
          <div className="cooper-compass" role="group" aria-label="Direction">
            {compass.map(value => {
              if (value < 0) return <Move key={value} size={15} aria-hidden="true" />;
              const Icon = arrows[value];
              return <button type="button" key={value} className={`drawer-icon-btn${dir === value ? ' active' : ''}`}
                title={directions[value]} aria-label={directions[value]} aria-pressed={dir === value}
                onClick={() => setDir(value)}><Icon size={16} /></button>;
            })}
          </div>
          <div className="cooper-playback">
            <div className="cooper-picker">
              <select className="season-chip" aria-label="Action" value={clip} onChange={event => {
                setClip(event.target.value as Action);
                setTime(0);
                setAutoplay(undefined);
              }}>{clips.map(name => <option value={name} key={name}>{displayName(name)}</option>)}</select>
              <select className="season-chip" value={speed} aria-label="Playback speed" onChange={event => setSpeed(+event.target.value)}>
                {[.25, .5, 1].map(n => <option key={n} value={n}>{n}×</option>)}
              </select>
            </div>
            <div className="cooper-transport">
              <button className="drawer-icon-btn" type="button" aria-label="Previous frame" onClick={() => seek(frame - 1)}><StepBack size={16} /></button>
              <button className="drawer-icon-btn" type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => {
                if (!playing && !loop && frame === frames - 1) setTime(0);
                setAutoplay(!playing);
              }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              <button className="drawer-icon-btn" type="button" aria-label="Next frame" onClick={() => seek(frame + 1)}><StepForward size={16} /></button>
              <output aria-label="Current frame" aria-live="off">{frame + 1} / {frames}</output>
            </div>
            <input type="range" min={0} max={frames - 1} value={frame} aria-label="Timeline" onChange={event => seek(+event.target.value)} />
          </div>
        </div>
        <div className="season-tabs" role="group" aria-label="Preview options">
          {(['Light', 'Dark', 'Checker'] as const).map(value =>
            <DemoChoice selected={background === value} key={value} onClick={() => onBackground(value)}>{value}</DemoChoice>)}
          <DemoChoice selected={bounds} onClick={() => setBounds(!bounds)}><Scan size={15} />Bounds</DemoChoice>
        </div>
      </DemoPanel>
    </DemoControls>
  </>;
}
