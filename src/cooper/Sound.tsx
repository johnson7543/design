import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { CooperAudio } from '@johnson7543/cooper';

export function Sound({ audio, meow, paused }: { audio: CooperAudio; meow: () => void; paused: boolean }) {
  const [level, setLevel] = useState(audio.muted ? 0 : audio.level);
  const [show, setShow] = useState(false);
  function adjust(next: number, mute = false) {
    audio.volume(next, mute);
    audio.unlock();
    setLevel(audio.muted ? 0 : audio.level);
    setShow(true);
    meow();
  }
  useEffect(() => {
    if (!show) return;
    const id = setTimeout(() => setShow(false), 1500);
    return () => clearTimeout(id);
  }, [show, level]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (paused || e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement)?.closest?.('input,select,textarea')) return;
      const key = e.key.toLowerCase();
      const media = [key, e.code.toLowerCase()].find(value => value.includes('volume'));
      const up = media?.endsWith('volumeup') || key === '+' || key === '=';
      const down = media?.endsWith('volumedown') || key === '-';
      if (up || down) adjust(audio.level + (up ? 5 : -5));
      else if (!e.repeat && (media?.endsWith('volumemute') || key === 'm')) adjust(audio.level || 45, !!level);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return <div className="cooper-volume" data-open={show}>
    <button type="button" className="drawer-icon-btn" title="Sound (M) · Volume (+/−)" aria-label="Sound"
      aria-pressed={!!level} onClick={() => adjust(audio.level || 45, !!level)}>
      {level ? <Volume2 size={17} /> : <VolumeX size={17} />}
    </button>
    <div className="cooper-level">
      <label className="glass-panel">
        <input aria-label="Volume" type="range" min="0" max="100" step="1" value={level}
          onChange={e => adjust(+e.target.value)} />
        <output>{level}%</output>
      </label>
    </div>
  </div>;
}
