import { AudioEngine } from '../../audio/AudioEngine';
import { clamp } from '../../core/math';

export interface Position {
  x: number;
  y?: number;
  z: number;
}
export type SoundName =
  | 'step' | 'runStep' | 'pant' | 'torch' | 'leverPull' | 'clunk' | 'chime' | 'voice' | 'doorChime' | 'doors'
  | 'throw' | 'bottle' | 'shot' | 'empty' | 'cabinet' | 'found' | 'locked' | 'gate'
  | 'shuffle' | 'moan' | 'notice' | 'growl' | 'scream' | 'sniff' | 'sigh' | 'grab' | 'tear' | 'fall' | 'lost';

/**
 * Recordings that replace the synthesised placeholders: put the files in public/ and name them
 * here, for example { scream: 'sounds/scream.ogg' }. Position and distance are handled the same.
 */
const RECORDINGS: Partial<Record<SoundName, string>> = {};

/** How far each sound carries: distance at which it is at full level. Default 1.5 m. */
const CARRIES: Partial<Record<SoundName, number>> = { chime: 5, voice: 5, shot: 8, scream: 4, doorChime: 6, doors: 5, clunk: 4, bottle: 3.5, growl: 2.2 };

/** Sounds that come from somewhere. Synthesis is inherited; this adds space and a new voice. */
export class HorrorAudio extends AudioEngine {
  private readonly recorded = new Map<SoundName, AudioBuffer>();
  private rumbleAt!: PannerNode;
  private rolling!: { gain: GainNode; filter: BiquadFilterNode };

  protected override ambience(): void {
    this.loop('lowpass', 90, 0.7, 0.14);
    // Air moving in the tunnels.
    this.loop('bandpass', 260, 1.6, 0.012);
    this.rumbleAt = this.panner({ x: 6.5, y: 0.5, z: 60 }, 7);
    this.rolling = this.loop('lowpass', 90, 0.8, 0, this.rumbleAt);
    for (const [name, url] of Object.entries(RECORDINGS) as [SoundName, string][]) {
      void fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx!.decodeAudioData(b))
        .then((b) => this.recorded.set(name, b))
        .catch(() => console.warn(`Recording for "${name}" could not be loaded; using the placeholder.`));
    }
  }

  private panner(at: Position, carries: number): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = carries;
    p.rolloffFactor = 1.35;
    this.put(p, at);
    p.connect(this.master);
    return p;
  }
  private put(p: PannerNode, at: Position): void {
    p.positionX.value = at.x;
    p.positionY.value = at.y ?? 1.5;
    p.positionZ.value = at.z;
  }

  /** The player's ears. */
  listen(x: number, y: number, z: number, fx: number, fz: number): void {
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = fx;
      l.forwardY.value = 0;
      l.forwardZ.value = fz;
    } else {
      l.setPosition(x, y, z);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  /** The train's position along the platform and its speed; null when there is none. */
  train(offset: number | null, speed: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const move = offset === null ? 0 : clamp(speed / 15, 0, 1);
    this.rolling.gain.gain.setTargetAtTime(move * 2.6, now, 0.12);
    this.rolling.filter.frequency.setTargetAtTime(80 + move * 340, now, 0.1);
    // The nearest part of a train 58 m long.
    if (offset !== null) this.rumbleAt.positionZ.setTargetAtTime(offset > 0 ? Math.max(0, offset - 29) : Math.min(0, offset + 29), now, 0.05);
  }

  /** Play at one or several places at once, or with none, inside the player's head. */
  play(name: SoundName, at?: Position | readonly Position[], muffled = false): void {
    if (!this.ctx || this.ctx.state === 'suspended') return;
    let to: AudioNode = this.master;
    if (at) {
      const bus = this.ctx.createGain();
      let from: AudioNode = bus;
      if (muffled) {
        const wall = this.ctx.createBiquadFilter();
        wall.type = 'lowpass';
        wall.frequency.value = 1500;
        bus.connect(wall);
        from = wall;
      }
      for (const place of Array.isArray(at) ? (at as readonly Position[]) : [at as Position]) from.connect(this.panner(place, CARRIES[name] ?? 1.5));
      to = bus;
    }
    const buffer = this.recorded.get(name);
    if (buffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(to);
      src.start();
    } else this.placeholders[name](to);
  }

  /**
   * A throat: a rough buzz through two moving resonances. `from` and `to` are pitches in Hz,
   * `open` the first resonance at start and end.
   */
  private throat(out: AudioNode, from: number, to: number, length: number, level: number, open: [number, number], delay = 0, rough = 22): void {
    const ctx = this.ctx!;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.linearRampToValueAtTime(to, at + length);
    const shiver = ctx.createOscillator();
    shiver.frequency.value = rough;
    const depth = ctx.createGain();
    depth.gain.value = from * 0.14;
    shiver.connect(depth).connect(osc.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + length * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
    for (const [a, b, q] of [[open[0], open[1], 5], [open[0] * 2.3, open[1] * 2.7, 8]] as const) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      f.frequency.setValueAtTime(a, at);
      f.frequency.linearRampToValueAtTime(b, at + length);
      osc.connect(f).connect(gain);
    }
    gain.connect(out);
    for (const o of [osc, shiver]) {
      o.start(at);
      o.stop(at + length + 0.05);
    }
  }

  /** Speech-like syllables through a small horn: the rhythm of an announcement, not its words. */
  private horn(out: AudioNode, delay: number): void {
    const ctx = this.ctx!;
    const horn = ctx.createBiquadFilter();
    horn.type = 'bandpass';
    horn.frequency.value = 1350;
    horn.Q.value = 0.9;
    horn.connect(out);
    const vowels: [number, number][] = [[700, 640], [440, 420], [330, 340], [520, 480], [360, 330]];
    let t = delay;
    for (const [phrase, count] of [[0, 9], [1, 11]] as const) {
      for (let i = 0; i < count; i++) {
        const v = vowels[(i * 3 + phrase * 2) % vowels.length]!;
        const pitch = 205 - i * 4 + (i % 3) * 9;
        const len = i === count - 1 ? 0.34 : 0.15 + (i % 2) * 0.04;
        this.throat(horn, pitch, pitch * 0.95, len, 1.6, v, t, 5);
        this.burst('highpass', 3200, 0.04, 0.05, t, horn);
        t += len + 0.015;
      }
      t += 0.4;
    }
  }

  private readonly placeholders: Record<SoundName, (to: AudioNode) => void> = {
    step: (to) => this.burst('lowpass', 520 + Math.random() * 160, 0.2, 0.08, 0, to),
    runStep: (to) => {
      this.burst('lowpass', 850, 0.5, 0.09, 0, to);
      this.burst('highpass', 2500, 0.03, 0.05, 0.01, to);
    },
    pant: (to) => {
      this.burst('bandpass', 1100, 0.07, 0.4, 0, to);
      this.burst('bandpass', 650, 0.09, 0.5, 0.42, to);
    },
    torch: (to) => this.burst('highpass', 3000, 0.14, 0.025, 0, to),
    leverPull: (to) => {
      for (let i = 0; i < 5; i++) this.burst('bandpass', 420 + i * 60, 0.16, 0.16, i * 0.55 + Math.random() * 0.1, to);
      this.throat(to, 60, 85, 2.6, 0.12, [240, 330], 0.8, 13);
    },
    clunk: (to) => {
      this.tone(120, 38, 1.1, 0.4, 0, 'sine', to);
      this.burst('lowpass', 900, 1.1, 0.12, 0, to);
      this.burst('bandpass', 2100, 0.35, 0.5, 0.03, to);
      this.tone(100, 100, 0.12, 0.9, 0.25, 'sawtooth', to);
    },
    chime: (to) => [659, 523, 587, 392].forEach((f, i) => this.tone(f, f * 0.995, 0.32, 0.95, i * 0.42, 'triangle', to)),
    voice: (to) => this.horn(to, 2),
    doorChime: (to) => {
      for (let i = 0; i < 3; i++) {
        this.tone(784, 780, 0.3, 0.28, i * 0.62, 'sine', to);
        this.tone(622, 618, 0.3, 0.34, i * 0.62 + 0.26, 'sine', to);
      }
    },
    doors: (to) => {
      this.burst('highpass', 2600, 0.4, 0.7, 0, to);
      this.tone(82, 58, 0.6, 0.3, 0.7, 'sine', to);
    },
    throw: (to) => this.burst('bandpass', 900, 0.1, 0.2, 0, to),
    bottle: (to) => {
      this.burst('highpass', 3400, 0.9, 0.3, 0, to);
      for (let i = 0; i < 6; i++) this.tone(2400 + Math.random() * 3200, 2200, 0.14, 0.1 + Math.random() * 0.2, Math.random() * 0.24, 'triangle', to);
    },
    shot: (to) => {
      this.burst('lowpass', 4200, 1.8, 0.1, 0, to);
      this.tone(170, 34, 1.5, 0.28, 0, 'sine', to);
      this.burst('lowpass', 700, 0.7, 1.5, 0.05, to);
    },
    empty: (to) => this.burst('highpass', 2200, 0.25, 0.03, 0, to),
    cabinet: (to) => {
      this.tone(420, 610, 0.05, 0.4, 0, 'sawtooth', to);
      this.burst('bandpass', 1400, 0.2, 0.2, 0.3, to);
    },
    found: (to) => [392, 523].forEach((f, i) => this.tone(f, f, 0.1, 0.6, i * 0.16, 'triangle', to)),
    locked: (to) => {
      for (const t of [0, 0.13]) this.burst('bandpass', 1900, 0.3, 0.07, t, to);
    },
    gate: (to) => {
      this.burst('bandpass', 1500, 0.4, 0.8, 0, to);
      this.tone(230, 180, 0.12, 1.2, 0.1, 'sawtooth', to);
    },
    shuffle: (to) => this.burst('lowpass', 480 + Math.random() * 240, 0.55, 0.17, 0, to),
    moan: (to) => {
      const p = 75 + Math.random() * 55;
      this.throat(to, p, p * 0.86, 1.1 + Math.random() * 0.9, 0.2, [330, 270], 0, 6);
    },
    notice: (to) => this.throat(to, 130, 185, 0.5, 0.5, [320, 620], 0, 11),
    growl: (to) => this.throat(to, 88, 72, 1.1, 0.95, [420, 330], 0, 27),
    scream: (to) => {
      this.throat(to, 210, 430, 0.85, 1.5, [700, 1050], 0, 38);
      this.throat(to, 290, 505, 0.75, 0.8, [900, 1300], 0.06, 47);
      this.burst('bandpass', 1900, 0.4, 0.7, 0.03, to);
    },
    sniff: (to) => {
      for (const t of [0, 0.32, 0.95]) this.burst('bandpass', 1500, 0.35, 0.2, t, to);
      this.throat(to, 66, 60, 1.6, 0.4, [280, 250], 1.2, 18);
    },
    sigh: (to) => this.throat(to, 105, 68, 1.1, 0.35, [430, 260], 0, 7),
    grab: (to) => {
      this.burst('lowpass', 700, 1.1, 0.14, 0, to);
      this.tone(180, 70, 0.7, 0.25, 0, 'sine', to);
      this.throat(to, 170, 230, 0.8, 1.1, [600, 850], 0.05, 35);
    },
    tear: (to) => {
      this.burst('highpass', 1500, 0.5, 0.3, 0, to);
      this.burst('lowpass', 500, 0.6, 0.12, 0.1, to);
    },
    fall: (to) => this.burst('lowpass', 260, 1.2, 0.25, 0.35, to),
    lost: (to) => this.tone(70, 32, 0.8, 1.8, 0, 'sine', to),
  };
}
