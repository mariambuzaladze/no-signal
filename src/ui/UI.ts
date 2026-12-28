import { CONFIG } from '../config';
import type { World } from '../world/World';
import type { TouchElements } from '../input/TouchInput';
import { BARKS, I18n, type TextKey } from './i18n';

export type Screen = 'menu' | 'playing' | 'paused' | 'won' | 'lost' | 'rotate';

export interface UIActions {
  start(): void;
  resume(): void;
  restart(): void;
  pause(): void;
  toggleSound(): boolean;
}

const TEMPLATE = `
<div class="touch">
  <div class="stick"><div class="ring"></div><div class="knob"></div></div>
  <button class="round excuse" tabindex="-1"><span data-t="excuse"></span></button>
  <button class="round shove" tabindex="-1"><span data-t="shove"></span></button>
</div>
<div class="hud">
  <div class="board">
    <p class="goal"></p>
    <p class="timer"><span data-t="closesIn"></span> <b></b></p>
  </div>
  <button class="pause" data-label="pauseLabel"><i></i><i></i></button>
  <div class="meter" data-label="stamina" role="meter"><div class="fill"></div></div>
  <p class="prompt"><kbd>E</kbd> <span data-t="excuse"></span></p>
  <div class="aim"></div>
  <div class="barks"></div>
</div>
<div class="panel menu">
  <h1>No Signal</h1>
  <p data-t="tagline"></p>
  <button class="primary start" data-t="start"></button>
  <dl class="keys">
    <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd data-t="keyMove"></dd></div>
    <div><dt><kbd data-t="keyMouse"></kbd></dt><dd data-t="keyLook"></dd></div>
    <div><dt><kbd>Shift</kbd></dt><dd data-t="keySprint"></dd></div>
    <div><dt><kbd>Space</kbd></dt><dd data-t="keyShove"></dd></div>
    <div><dt><kbd>E</kbd></dt><dd data-t="keyExcuse"></dd></div>
    <div><dt><kbd>Esc</kbd></dt><dd data-t="keyPause"></dd></div>
  </dl>
  <ul class="gestures"><li data-t="touchMove"></li><li data-t="touchLook"></li><li data-t="touchShove"></li></ul>
  <button class="link language" data-t="otherLanguage"></button>
</div>
<div class="panel paused">
  <h2 data-t="paused"></h2>
  <button class="primary resume" data-t="resume"></button>
  <button class="again" data-t="restart"></button>
  <button class="link sound"></button>
  <button class="link language" data-t="otherLanguage"></button>
</div>
<div class="panel result" role="status">
  <h2 class="title"></h2>
  <p class="body"></p>
  <button class="primary again"><span data-t="restart"></span> <kbd>R</kbd></button>
</div>
<div class="panel rotate">
  <div class="phone"></div>
  <h2 data-t="rotate"></h2>
  <p data-t="rotateHint"></p>
</div>`;

interface Bark {
  el: HTMLElement;
  agent: number;
  left: number;
}

/** DOM overlay. Reads the world, never changes it. */
export class UI {
  readonly touch: TouchElements;
  private readonly goal: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly timerBox: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly meter: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly barks: Bark[] = [];
  private readonly cache = new Map<string, string | boolean>();
  private screen: Screen = 'menu';
  private spare = 0;
  private soundOn = true;

  constructor(private readonly root: HTMLElement, private readonly i18n: I18n, actions: UIActions) {
    root.innerHTML = TEMPLATE;
    const $ = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!;
    this.touch = {
      layer: $('.touch'), stick: $('.stick'), knob: $('.knob'), shove: $('.round.shove'), interact: $('.round.excuse'),
    };
    this.goal = $('.goal');
    this.timer = $('.timer b');
    this.timerBox = $('.timer');
    this.fill = $('.fill');
    this.meter = $('.meter');
    this.prompt = $('.prompt');
    for (let i = 0; i < 3; i++) {
      const el = document.createElement('p');
      $('.barks').append(el);
      this.barks.push({ el, agent: -1, left: 0 });
    }

    const click = (s: string, fn: () => void): void => {
      root.querySelectorAll<HTMLElement>(s).forEach((b) => b.addEventListener('click', fn));
    };
    click('.start', actions.start);
    click('.resume', actions.resume);
    click('.again', actions.restart);
    click('.pause', actions.pause);
    click('.sound', () => {
      this.soundOn = actions.toggleSound();
      this.translate();
    });
    click('.language', () => {
      i18n.toggle();
      this.translate();
    });
    this.translate();
    this.show('menu');
  }

  show(screen: Screen, spareSeconds = 0): void {
    this.screen = screen;
    this.spare = spareSeconds;
    this.root.dataset['screen'] = screen;
    this.renderResult();
    if (screen !== 'playing') this.barks.forEach((b) => this.hideBark(b));
    // No auto-focus: a held Space (shove) would otherwise press the restart button.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  setTouchMode(on: boolean): void {
    this.root.classList.toggle('is-touch', on);
  }

  bark(agent: number, kind: keyof typeof BARKS): void {
    const slot = this.barks.reduce((a, b) => (b.left < a.left ? b : a));
    const list = BARKS[kind];
    slot.agent = agent;
    slot.left = CONFIG.ui.barkTime;
    slot.el.textContent = this.i18n.t(list[Math.floor(Math.random() * list.length)]!);
  }

  flashStamina(): void {
    this.meter.classList.remove('denied');
    void this.meter.offsetWidth;
    this.meter.classList.add('denied');
  }

  /** `project` turns a passenger id into screen pixels, or null when out of view. */
  update(dt: number, world: World, project: (agent: number) => { x: number; y: number } | null): void {
    const { player, train } = world;
    const key: TextKey =
      train.phase === 'approaching' || train.phase === 'arriving' || train.phase === 'doorsOpening' ? 'goalApproach'
      : train.phase === 'boarding' ? 'goalBoarding'
      : 'goalWarning';
    const left = train.secondsUntilSealed;
    this.set('goal', this.i18n.t(key), (v) => (this.goal.textContent = v));
    this.set('timer', left < 10 ? left.toFixed(1) : String(Math.ceil(left)), (v) => (this.timer.textContent = v));
    this.set('urgent', left < 6, (v) => this.timerBox.classList.toggle('urgent', v));
    this.set('stamina', (player.stamina / CONFIG.player.stamina.max).toFixed(3), (v) => (this.fill.style.transform = `scaleX(${v})`));
    this.set('tired', player.stamina < CONFIG.player.shove.cost, (v) => {
      this.meter.classList.toggle('tired', v);
      this.touch.shove.classList.toggle('tired', v);
    });
    this.set('cooldown', (player.shoveCooldown / CONFIG.player.shove.cooldown).toFixed(2), (v) => {
      this.touch.shove.style.setProperty('--cooldown', v);
      this.meter.style.setProperty('--cooldown', v);
    });
    this.set('excuse', world.canExcuse, (v) => {
      this.prompt.classList.toggle('on', v);
      this.touch.interact.classList.toggle('on', v);
    });

    for (const b of this.barks) {
      if (b.left <= 0) continue;
      b.left -= dt;
      const at = b.left > 0 ? project(b.agent) : null;
      if (!at) {
        this.hideBark(b);
        continue;
      }
      b.el.style.opacity = String(Math.min(1, b.left * 3));
      b.el.style.transform = `translate(-50%, -100%) translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    }
  }

  private hideBark(b: Bark): void {
    if (b.left <= 0 && b.el.style.opacity === '0') return;
    b.left = 0;
    b.el.style.opacity = '0';
  }

  /** Touch the DOM only when a value actually changes. */
  private set<T extends string | boolean>(name: string, value: T, apply: (v: T) => void): void {
    if (this.cache.get(name) === value) return;
    this.cache.set(name, value);
    apply(value);
  }

  private translate(): void {
    document.documentElement.lang = this.i18n.language;
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => {
      el.textContent = this.i18n.t(el.dataset['t'] as TextKey);
    });
    this.root.querySelectorAll<HTMLElement>('[data-label]').forEach((el) => {
      el.setAttribute('aria-label', this.i18n.t(el.dataset['label'] as TextKey));
    });
    this.root.querySelector('.sound')!.textContent = this.i18n.t(this.soundOn ? 'soundOn' : 'soundOff');
    this.renderResult();
  }

  private renderResult(): void {
    if (this.screen !== 'won' && this.screen !== 'lost') return;
    const won = this.screen === 'won';
    this.root.querySelector('.result .title')!.textContent = this.i18n.t(won ? 'wonTitle' : 'lostTitle');
    this.root.querySelector('.result .body')!.textContent = won
      ? `${this.i18n.t('wonBody')} ${this.i18n.t('wonSpare').replace('{s}', this.spare.toFixed(1))}`
      : this.i18n.t('lostBody');
  }
}
