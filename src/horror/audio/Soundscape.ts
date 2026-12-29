import { clearLine } from '../../collision/Collision';
import type { HorrorEvent } from '../sim/events';
import type { HorrorWorld } from '../sim/HorrorWorld';
import { BOOTH, SPEAKERS, TALL } from '../sim/station';
import type { HorrorAudio, Position, SoundName } from './HorrorAudio';

const BOOTH_AT: Position = { x: BOOTH.x1, y: 1.4, z: (BOOTH.z0 + BOOTH.z1) / 2 };
const HEARD = 14;

/** Decides what is heard and from where. Every sound belongs to something in the station. */
export class Soundscape {
  private nextMoan = 3;
  private nextPant = 0;
  private strides: number[] = [];

  constructor(private readonly audio: HorrorAudio, private readonly world: HorrorWorld) {}

  reset(): void {
    this.nextMoan = 3;
    this.nextPant = 0;
    this.strides = [];
  }

  /** Dull when boards stand in between. */
  private at(name: SoundName, p: Position): void {
    const { player, train } = this.world;
    this.audio.play(name, p, !clearLine(p.x, p.z, player.x, player.z, 0.02, train, TALL));
  }

  onEvent(e: HorrorEvent): void {
    const { audio } = this;
    switch (e.type) {
      case 'mood':
        if (e.mood === 'suspicious') this.at('notice', e);
        else if (e.mood === 'alerted') this.at('growl', e);
        else if (e.mood === 'down') this.at('fall', { ...e, y: 0.4 });
        break;
      case 'warn': return this.at('scream', e);
      case 'inspect': return this.at('sniff', e);
      case 'lostInterest': return this.at('sigh', e);
      case 'grab': return this.at('grab', e);
      case 'tornLoose': return audio.play('tear');
      case 'step': return audio.play(e.running ? 'runStep' : 'step');
      case 'light': return audio.play('torch');
      case 'announcement':
        audio.play('chime', SPEAKERS);
        return audio.play('voice', SPEAKERS);
      case 'chime': return audio.play('chime', SPEAKERS);
      case 'power': return audio.play('clunk', BOOTH_AT);
      case 'leverStart': return audio.play('leverPull', BOOTH_AT);
      case 'doors':
        audio.play('doorChime', { x: 5.2, y: 2, z: 0 });
        return audio.play('doors', { x: 5.2, y: 1.2, z: 0 });
      case 'thrown': return audio.play('throw');
      case 'bottle': return this.at('bottle', { ...e, y: 0.1 });
      case 'shot': return audio.play('shot');
      case 'empty': return audio.play('empty');
      case 'cabinet':
        audio.play('cabinet', e);
        if (e.found) audio.play('found');
        return;
      case 'locked': return audio.play('locked');
      case 'outcome': return audio.play(e.outcome.won ? 'gate' : 'lost');
    }
  }

  /** Feet, breath and voices, and where the player's head is. */
  update(dt: number): void {
    const { world, audio } = this;
    const p = world.player;
    const g = p.gaze;
    audio.listen(p.x, 1.64, p.z, g.x, g.z);
    audio.train(world.railway.running ? world.train.offset : null, world.train.speed);

    let steps = 0;
    for (const i of world.horde.all) {
      const n = Math.floor(i.stride / (i.mood === 'aggressive' ? 1.05 : 0.62));
      const moved = n !== this.strides[i.id];
      this.strides[i.id] = n;
      if (moved && i.active && i.pace > 0.25 && steps < 3 && world.horde.distance(i) < HEARD) {
        steps++;
        this.at('shuffle', { x: i.x, y: 0.1, z: i.z });
      }
    }
    if ((this.nextMoan -= dt) <= 0) {
      this.nextMoan = 2.2 + Math.random() * 4;
      const near = world.horde.all.filter((i) => i.active && i.mood === 'routine' && world.horde.distance(i) < HEARD);
      const who = near[Math.floor(Math.random() * near.length)];
      if (who) this.at('moan', who);
    }
    const tired = 1 - p.breath / 5;
    if ((this.nextPant -= dt) <= 0 && tired > 0.25) {
      this.nextPant = 1.5 - tired * 0.6;
      audio.play('pant');
    }
  }
}
