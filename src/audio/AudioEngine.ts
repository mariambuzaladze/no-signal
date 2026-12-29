import type { Train } from '../train/Train';
import { clamp } from '../core/math';

/** Everything is synthesised with Web Audio, so there are no sound files to license yet. */
export class AudioEngine {
  muted = false;
  protected ctx: AudioContext | null = null;
  protected master!: GainNode;
  protected noise!: AudioBuffer;
  private rumble!: GainNode;
  private rumbleTone!: BiquadFilterNode;
  private squeal!: GainNode;
  private squealTone!: OscillatorNode;
  private murmur!: GainNode;
  private nextBeat = 0;

  /** Must first be called from a click, tap or key press. */
  resume(): void {
    if (!this.ctx) this.build();
    void this.ctx?.resume();
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  toggle(): boolean {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.8;
    return !this.muted;
  }

  protected build(): void {
    if (typeof AudioContext === 'undefined') return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.ambience();
  }

  /** Sounds that never stop. */
  protected ambience(): void {
    const ctx = this.ctx!;
    this.loop('lowpass', 150, 0.5, 0.1);
    this.murmur = this.loop('bandpass', 420, 0.9, 0.035).gain;
    const train = this.loop('lowpass', 90, 0.8, 0);
    this.rumble = train.gain;
    this.rumbleTone = train.filter;

    this.squealTone = ctx.createOscillator();
    this.squealTone.type = 'triangle';
    this.squealTone.frequency.value = 2300;
    this.squeal = ctx.createGain();
    this.squeal.gain.value = 0;
    this.squealTone.connect(this.squeal).connect(this.master);
    this.squealTone.start();
  }

  protected loop(type: BiquadFilterType, freq: number, q: number, level: number, to: AudioNode = this.master): { gain: GainNode; filter: BiquadFilterNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(filter).connect(gain).connect(to);
    src.start(0, Math.random());
    return { gain, filter };
  }

  /** Continuous sounds that follow the train, the press of the crowd, and how close he is (0..1). */
  update(train: Train, crowding: number, danger: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const near = clamp(1 - Math.abs(train.offset) / 150, 0, 1);
    const move = clamp(train.speed / 15, 0, 1);
    this.rumble.gain.setTargetAtTime(near * near * move * 1.5, now, 0.08);
    this.rumbleTone.frequency.setTargetAtTime(70 + near * move * 330, now, 0.1);
    const braking = train.phase === 'arriving' && train.speed < 7 && train.speed > 0.4;
    this.squeal.gain.setTargetAtTime(braking ? 0.012 : 0, now, 0.15);
    this.squealTone.frequency.setTargetAtTime(1500 + train.speed * 160, now, 0.1);
    this.murmur.gain.setTargetAtTime(0.035 + crowding * 0.05, now, 0.3);
    // A pulse that quickens as he closes in.
    if (danger > 0 && now >= this.nextBeat) {
      this.tone(74, 44, 0.18 + danger * 0.5, 0.13);
      this.tone(64, 40, 0.12 + danger * 0.35, 0.13, 0.15);
      this.nextBeat = now + 1.05 - danger * 0.6;
    }
  }

  protected burst(type: BiquadFilterType, freq: number, level: number, length: number, delay = 0, to: AudioNode = this.master): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
    src.connect(filter).connect(gain).connect(to);
    src.start(at, Math.random());
    src.stop(at + length);
  }

  protected tone(from: number, to: number, level: number, length: number, delay = 0, type: OscillatorType = 'sine', out: AudioNode = this.master): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  footstep(sprint: boolean): void {
    this.burst('lowpass', sprint ? 900 : 620, sprint ? 0.16 : 0.09, 0.07);
  }

  /** The inspector's whistle. */
  whistle(): void {
    for (const [at, len] of [[0, 0.16], [0.22, 0.5]] as const) {
      this.tone(2350, 2250, 0.12, len, at, 'square');
      this.tone(2480, 2380, 0.1, len, at, 'triangle');
    }
  }

  vault(): void {
    this.burst('bandpass', 700, 0.2, 0.22);
    this.burst('lowpass', 420, 0.5, 0.12, 0.3);
  }

  grab(): void {
    this.burst('lowpass', 600, 0.8, 0.12);
    this.tone(180, 90, 0.5, 0.22);
  }

  escape(): void {
    this.burst('highpass', 1500, 0.3, 0.25);
    this.grunt(0.05);
  }

  barge(hits: number): void {
    this.burst('bandpass', 1300, 0.2, 0.16);
    if (hits === 0) return;
    this.tone(150, 48, 0.75, 0.2);
    this.burst('lowpass', 480, 0.7, 0.13, 0.02);
    for (let i = 0; i < Math.min(hits, 3); i++) this.grunt(0.05 + i * 0.09);
  }

  /** A short "oy": a buzzy source through two sliding vowel formants. */
  private grunt(delay: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const pitch = 105 + Math.random() * 130;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * 1.25, at);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.8, at + 0.24);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, at);
    out.gain.linearRampToValueAtTime(0.3, at + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0008, at + 0.27);
    for (const [a, b] of [[560, 380], [880, 1900]] as const) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 7;
      f.frequency.setValueAtTime(a, at);
      f.frequency.linearRampToValueAtTime(b, at + 0.24);
      osc.connect(f).connect(out);
    }
    out.connect(this.master);
    osc.start(at);
    osc.stop(at + 0.3);
  }

  denied(): void {
    this.tone(190, 130, 0.16, 0.14, 0, 'triangle');
  }

  doors(): void {
    this.burst('highpass', 2600, 0.16, 0.55);
    this.tone(82, 58, 0.3, 0.3, 0.5);
  }

  warning(): void {
    for (let i = 0; i < 3; i++) {
      this.tone(784, 780, 0.16, 0.28, i * 0.62);
      this.tone(622, 618, 0.16, 0.34, i * 0.62 + 0.26);
    }
  }

  result(won: boolean): void {
    if (won) [392, 494, 587].forEach((f, i) => this.tone(f, f, 0.15, 0.4, i * 0.1, 'triangle'));
    else [294, 233].forEach((f, i) => this.tone(f, f * 0.97, 0.17, 0.5, i * 0.24, 'triangle'));
  }
}
