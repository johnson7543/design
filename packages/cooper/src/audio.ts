import type { Action } from './canvas/motion.js';
import effects from './foley.mp3?inline';

const cues = {
  meow: [0, .94, .62], purr360: [1, 2.65, .57], soft: [4, .88, .48],
  roll: [5, .97, .33], paw: [5.36, .16, .55], yarn: [5.06, .37, .37],
} as const;

export class CooperAudio {
  private context?: AudioContext;
  private buffer?: Promise<AudioBuffer>;
  private gain?: GainNode;
  private playing?: AudioBufferSourceNode;
  private sequence = 0;
  level = 45;
  muted = false;

  constructor() {
    try {
      const level = localStorage.getItem('cooper.volume');
      if (level !== null && +level >= 0 && +level <= 100) this.level = +level;
      this.muted = localStorage.getItem('cooper.mute') === 'yes';
    } catch { /* File previews can have storage disabled. */ }
  }

  unlock() {
    if (this.muted || !this.level || !window.AudioContext) return;
    if (!this.context) {
      const ctx = new AudioContext();
      this.context = ctx;
      this.gain = ctx.createGain();
      this.gain.gain.value = this.level / 100;
      this.gain.connect(ctx.destination);
      const bytes = Uint8Array.from(atob(effects.slice(effects.indexOf(',') + 1)), char => char.charCodeAt(0));
      this.buffer = ctx.decodeAudioData(bytes.buffer);
      this.buffer.catch(() => undefined);
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
  }

  volume(level: number, mute = false) {
    this.level = Math.max(0, Math.min(100, level));
    this.muted = mute || !this.level;
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.level / 100;
    if (this.muted) this.stop();
    try {
      localStorage.setItem('cooper.volume', String(this.level));
      localStorage.setItem('cooper.mute', mute ? 'yes' : 'no');
    } catch { /* Keep settings for this page only. */ }
  }

  stop() {
    this.sequence++;
    this.playing?.stop();
    this.playing = undefined;
  }

  /** Start an action cue. The player times paw strikes to contact. */
  playAction(action: Action) {
    if (action === 'meow') this.play(this.level < 40 ? 'soft' : 'meow');
    else if (action === 'purr360' || action === 'roll') this.play(action);
  }

  play(name: keyof typeof cues) {
    this.stop();
    if (!this.buffer || this.muted || !this.level) return;
    const seq = this.sequence;
    void this.buffer.then(buffer => {
      if (seq !== this.sequence || !this.context || !this.gain || document.hidden) return;
      const [start, duration, level] = cues[name];
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      const attenuation = this.context.createGain();
      attenuation.gain.value = level;
      source.connect(attenuation).connect(this.gain);
      this.playing = source;
      source.start(0, start, duration);
    }).catch(() => undefined);
  }

  close() {
    this.stop();
    void this.context?.close();
    this.context = this.gain = this.buffer = undefined;
  }
}
