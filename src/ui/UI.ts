import { CONFIG } from '../config';
import { ARRANGEMENTS } from '../crowd/arrangements';
import { sideOf, type Outcome } from '../journey/Journey';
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
  chooseArrangement(index: number): void;
}

/** Where the inspector is, as the HUD needs it. */
export interface Threat {
  distance: number;
  /** 0..1 */
  danger: number;
  /** Screen pixels and direction of the edge arrow; null while he is in the picture. */
  edge: { x: number; y: number; angle: number } | null;
}

const CHOICES = `<div class="choices" role="group" data-label="crowd">${ARRANGEMENTS
  .map((a, i) => `<button class="choice" data-index="${i}"><kbd>${i + 1}</kbd><span data-t="${a.id}"></span></button>`).join('')}</div>`;

const TEMPLATE = `
<div class="danger"></div>
<div class="touch">
  <div class="stick"><div class="ring"></div><div class="knob"></div></div>
  <button class="round action" tabindex="-1"><span class="action-name"></span></button>
</div>
<div class="hud">
  <div class="board">
    <p class="goal"></p>
    <p class="timer"><span class="timer-label"></span> <b></b></p>
    <p class="sides"><span class="side you"></span><span class="side him"></span></p>
  </div>
  <button class="pause" data-label="pauseLabel"><i></i><i></i></button>
  <div class="meter" data-label="stamina" role="meter"><div class="fill"></div></div>
  <p class="prompt"><kbd>Space</kbd> <span class="action-name"></span></p>
  <div class="aim"></div>
  <div class="barks"></div>
  <div class="threat"><i></i><b></b></div>
  <p class="banner" role="status"></p>
</div>
<div class="panel menu">
  <h1>No Signal</h1>
  <p data-t="tagline"></p>
  ${CHOICES}
  <button class="primary start" data-t="start"></button>
  <dl class="keys">
    <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd data-t="keyMove"></dd></div>
    <div><dt><kbd data-t="keyMouse"></kbd></dt><dd data-t="keyLook"></dd></div>
    <div><dt><kbd>Shift</kbd></dt><dd data-t="keySprint"></dd></div>
    <div><dt><kbd>Space</kbd></dt><dd data-t="keyAction"></dd></div>
    <div><dt><kbd>V</kbd></dt><dd data-t="keyView"></dd></div>
    <div><dt><kbd>R</kbd></dt><dd data-t="keyRestart"></dd></div>
    <div><dt><kbd>Esc</kbd></dt><dd data-t="keyPause"></dd></div>
  </dl>
  <ul class="gestures"><li data-t="touchMove"></li><li data-t="touchAction"></li><li data-t="touchLook"></li></ul>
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
  ${CHOICES}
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
  private readonly $: (s: string) => HTMLElement;
  private readonly barks: Bark[] = [];
  private readonly cache = new Map<string, string | boolean>();
  private outcome: Outcome | null = null;
  private soundOn = true;
  private bannerLeft = 0;

  constructor(private readonly root: HTMLElement, private readonly i18n: I18n, actions: UIActions) {
    root.innerHTML = TEMPLATE;
    const found = new Map<string, HTMLElement>();
    const $ = (this.$ = (s: string): HTMLElement => {
      let el = found.get(s);
      if (!el) found.set(s, (el = root.querySelector<HTMLElement>(s)!));
      return el;
    });
    this.touch = { layer: $('.touch'), stick: $('.stick'), knob: $('.knob'), action: $('.round.action') };
    for (let i = 0; i < 3; i++) {
      const el = document.createElement('p');
      $('.barks').append(el);
      this.barks.push({ el, agent: -1, left: 0 });
    }

    const click = (s: string, fn: (el: HTMLElement) => void): void => {
      root.querySelectorAll<HTMLElement>(s).forEach((b) => b.addEventListener('click', () => fn(b)));
    };
    click('.start', actions.start);
    click('.resume', actions.resume);
    click('.again', actions.restart);
    click('.pause', actions.pause);
    click('.choice', (b) => actions.chooseArrangement(Number(b.dataset['index'])));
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

  show(screen: Screen, outcome: Outcome | null = null): void {
    this.outcome = outcome;
    this.root.dataset['screen'] = screen;
    this.renderResult();
    if (screen !== 'playing') {
      this.barks.forEach((b) => this.hideBark(b));
      this.setDanger(0);
    }
    // No auto-focus: a held Space (the action key) would otherwise press the restart button.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  setTouchMode(on: boolean): void {
    this.root.classList.toggle('is-touch', on);
  }

  setArrangement(index: number): void {
    this.root.querySelectorAll<HTMLElement>('.choice').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset['index']) === index));
    });
  }

  setFirstPerson(on: boolean): void {
    this.root.classList.toggle('first-person', on);
  }

  bark(agent: number): void {
    const slot = this.barks.reduce((a, b) => (b.left < a.left ? b : a));
    slot.agent = agent;
    slot.left = CONFIG.ui.barkTime;
    slot.el.textContent = this.i18n.t(BARKS[Math.floor(Math.random() * BARKS.length)]!);
  }

  /** A short message across the middle of the screen. */
  banner(key: TextKey, tone: 'alarm' | 'good', seconds = 1.2): void {
    const el = this.$('.banner');
    el.textContent = this.i18n.t(key);
    el.dataset['tone'] = tone;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    this.bannerLeft = seconds;
  }
  clearBanner(): void {
    this.bannerLeft = 0;
    this.$('.banner').classList.remove('on');
  }

  flashStamina(): void {
    const meter = this.$('.meter');
    meter.classList.remove('denied');
    void meter.offsetWidth;
    meter.classList.add('denied');
  }

  /** `project` turns a passenger id into screen pixels, or null when out of view. */
  update(dt: number, world: World, threat: Threat, project: (agent: number) => { x: number; y: number } | null): void {
    const { player, inspector, train, journey } = world;
    const { $ } = this;
    const you = sideOf(player);
    const him = sideOf(inspector);
    const apart = you !== him;
    const safe = apart && (you === 'train' || journey.playerBoarded);
    const boarding = train.secondsUntilOpen === 0;
    const key: TextKey = !boarding ? 'goalApproach' : safe ? 'goalOpposite' : apart ? 'goalNever' : 'goalSame';
    this.text('.goal', this.i18n.t(key));
    this.text('.timer-label', this.i18n.t(boarding ? 'closesIn' : 'trainIn'));
    const left = boarding ? train.secondsUntilSealed : train.secondsUntilOpen;
    this.text('.timer b', left < 10 ? left.toFixed(1) : String(Math.ceil(left)));
    this.toggle('.timer', 'urgent', boarding && left < 6);
    this.text('.side.you', `${this.i18n.t('you')}: ${this.i18n.t(you)}`);
    this.text('.side.him', `${this.i18n.t('him')}: ${this.i18n.t(him)}`);
    this.toggle('.sides', 'safe', safe);
    this.toggle('.sides', 'on', boarding);

    this.set('stamina', (player.stamina / CONFIG.player.stamina.max).toFixed(3), (v) => ($('.fill').style.transform = `scaleX(${v})`));
    this.toggle('.meter', 'tired', player.stamina < CONFIG.player.barge.cost);
    this.set('cooldown', (player.bargeCooldown / CONFIG.player.barge.cooldown).toFixed(2), (v) => {
      $('.round.action').style.setProperty('--cooldown', v);
    });
    const { action } = world;
    this.set('action', action ? this.i18n.t(action) : '', (v) => {
      // Keep the last word while fading out.
      if (v) this.root.querySelectorAll('.action-name').forEach((el) => (el.textContent = v));
      $('.prompt').classList.toggle('on', v !== '');
      $('.round.action').classList.toggle('on', v !== '');
    });
    this.toggle('.prompt', 'urgent', action === 'breakFree');
    this.toggle('.round.action', 'urgent', action === 'breakFree');

    // Squared, so it only shouts when he is really close.
    this.setDanger(threat.danger ** 2);
    this.toggle('.threat', 'on', threat.edge !== null);
    if (threat.edge) {
      const { x, y, angle } = threat.edge;
      $('.threat').style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
      $('.threat i').style.transform = `rotate(${angle.toFixed(2)}rad)`;
      this.text('.threat b', `${Math.round(threat.distance)} ${this.i18n.t('metres')}`);
    }
    if (this.bannerLeft > 0 && (this.bannerLeft -= dt) <= 0) this.clearBanner();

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

  private setDanger(danger: number): void {
    this.set('danger', danger.toFixed(2), (v) => (this.$('.danger').style.opacity = v));
  }

  private hideBark(b: Bark): void {
    if (b.left <= 0 && b.el.style.opacity === '0') return;
    b.left = 0;
    b.el.style.opacity = '0';
  }

  private text(selector: string, value: string): void {
    this.set(selector, value, (v) => (this.$(selector).textContent = v));
  }
  private toggle(selector: string, name: string, on: boolean): void {
    this.set(`${selector} ${name}`, on, (v) => this.$(selector).classList.toggle(name, v));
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
    this.root.querySelectorAll('.action-name').forEach((el) => (el.textContent = this.i18n.t('barge')));
    this.cache.delete('action');
    this.$('.sound').textContent = this.i18n.t(this.soundOn ? 'soundOn' : 'soundOff');
    this.renderResult();
  }

  private renderResult(): void {
    if (!this.outcome) return;
    this.$('.result .title').textContent = this.i18n.t(
      this.outcome.won ? 'wonTitle' : this.outcome.reason === 'caught' ? 'caughtTitle' : 'lostTitle',
    );
    this.$('.result .body').textContent = this.i18n.t(this.outcome.reason);
  }
}
