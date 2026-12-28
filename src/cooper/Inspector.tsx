import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft,
  ArrowUpRight, Film, Move, Pause, Play, Scan, StepBack, StepForward } from 'lucide-react';
import { DemoChoice } from '../demo-ui/DemoChrome';
import { actions, type Coat, type Selection } from '@johnson7543/cooper';
import { Preview } from './Preview';
import { directions } from './labels';

const compass = [5, 4, 3, 6, -1, 2, 7, 0, 1];
const arrows = [ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, ArrowUp, ArrowUpLeft, ArrowLeft, ArrowDownLeft];
const backgrounds = ['Spring', 'Light', 'Dark', 'Checker'] as const;
export type Background = typeof backgrounds[number];

type Timeline = Selection & {
  frame: number;
  onSeek: (frame: number) => void;
};

export function FrameStrip({ clip, dir, frame, coat, bones, onSeek }: Timeline & { coat: Coat; bones: boolean }) {
  const film = useRef<HTMLDivElement>(null);
  const { frames } = actions[clip];
  useEffect(() => {
    const row = film.current!;
    const item = row.children[frame] as HTMLButtonElement;
    const left = item.offsetLeft;
    if (left < row.scrollLeft || left + item.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = left - (row.clientWidth - item.offsetWidth) / 2;
    }
  }, [frame, clip, dir]);

  return <div className="cooper-film" role="group" aria-label="Sprite strip" ref={film}>
    {Array.from({ length: frames }, (_, i) => (
      <button key={i} aria-label={`Frame ${i + 1}`} type="button" aria-pressed={frame === i}
        tabIndex={i === frame ? 0 : -1}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const target = (i + (event.key === 'ArrowLeft' ? -1 : 1) + frames) % frames;
          onSeek(target);
          (film.current!.children[target] as HTMLButtonElement).focus({ preventScroll: true });
        }}
        onClick={() => onSeek(i)}>
        <Preview coat={coat} clip={clip} dir={dir} frame={i} bones={bones} />
      </button>
    ))}
  </div>;
}

type InspectorProps = Timeline & {
  speed: number;
  onSpeed: (speed: number) => void;
  playing: boolean;
  onPlay: () => void;
  onDirection: (dir: number) => void;
  background: Background;
  onBackground: (value: Background) => void;
  bounds: boolean;
  onBounds: (value: boolean) => void;
  strip: boolean;
  onStrip: (value: boolean) => void;
};

export function Inspector({ clip, dir, frame, speed, onSpeed, playing, onPlay, onDirection, onSeek,
  background, onBackground, bounds, onBounds, strip, onStrip }: InspectorProps) {
  const { frames } = actions[clip];
  return <div className="cooper-inspect-tools">
    <div className="cooper-compass" role="group" aria-label="Direction">
      {compass.map(value => {
        if (value < 0) return <Move key={value} size={15} aria-hidden="true" />;
        const Icon = arrows[value];
        return <button type="button" key={value} className={`drawer-icon-btn${dir === value ? ' active' : ''}`}
          title={directions[value]} aria-label={directions[value]} aria-pressed={dir === value}
          onClick={() => onDirection(value)}><Icon size={16} /></button>;
      })}
    </div>
    <div className="cooper-playback">
      <div className="cooper-transport">
        <button className="drawer-icon-btn" type="button" aria-label="Previous frame" onClick={() => onSeek(frame-1)}><StepBack size={16} /></button>
        <button className="drawer-icon-btn" type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={onPlay}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button className="drawer-icon-btn" type="button" aria-label="Next frame" onClick={() => onSeek(frame+1)}><StepForward size={16} /></button>
        <label className="cooper-speed">
          <span>Speed</span>
          <select className="season-chip" value={speed} aria-label="Playback speed" onChange={event => onSpeed(+event.target.value)}>
            <option value="0.25">¼×</option>
            <option value="0.5">½×</option>
            <option value="1">1×</option>
          </select>
        </label>
      </div>
      <div className="cooper-timeline">
        <input type="range" min={0} max={frames-1} value={frame} aria-label="Timeline" onChange={event => onSeek(+event.target.value)} />
        <output aria-label="Current frame" aria-live="off">{frame+1} / {frames}</output>
      </div>
      <div className="season-tabs cooper-options" role="group" aria-label="Preview options">
        <select className="season-chip" value={background} aria-label="Background" onChange={event => onBackground(event.target.value as Background)}>
          {backgrounds.map(name => <option value={name} key={name}>{name}</option>)}
        </select>
        <DemoChoice selected={strip} onClick={() => onStrip(!strip)} aria-label="Frames" title="Frame strip">
          <Film size={15} /><span>Frames</span>
        </DemoChoice>
        <DemoChoice selected={bounds} onClick={() => onBounds(!bounds)} aria-label="Bounds" title="Frame bounds">
          <Scan size={15} /><span>Bounds</span>
        </DemoChoice>
      </div>
    </div>
  </div>;
}
