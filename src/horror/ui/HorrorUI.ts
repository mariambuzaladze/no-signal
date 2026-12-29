import './horror.css';
import type { I18n } from '../../ui/i18n';
import type { HorrorOutcome } from '../sim/events';
import type { HorrorWorld } from '../sim/HorrorWorld';
import type { Target } from '../sim/Interactions';
import type { HorrorKey } from './text';
import { HORROR } from '../tuning';

export type Screen = 'menu' | 'playing' | 'paused' | 'won' | 'lost';
export interface HorrorActions {
  start(): void;
  resume(): void;
  /** Returns whether sound is on now. */
  toggleSound(): boolean;
}
const POWER = { speakers: 'leverSpeakers', lights: 'leverLights', train: 'leverTrain' } as const;

const label = (t: Target): HorrorKey =>
  t.kind === 'lever' ? POWER[t.power] : t.kind === 'cabinet' ? 'cabinet' : t.locked ? 'gateLocked' : 'gate';

const KEYS: readonly [keys: string[], text: HorrorKey][] = [
  [['W', 'A', 'S', 'D'], 'keyMove'], [['Shift'], 'keyRun'], [['F'], 'keyLight'], [['E'], 'keyUse'], [['G'], 'keyThrow'],
  [['Space'], 'keyTear'], [['R'], 'keyRestart'], [['Esc'], 'keyPause'],
];

/** Menus, and as little as possible during play. */
export class HorrorUI {
  private readonly el: Record<string, HTMLElement> = {};
  private screen: Screen = 'menu';
  private outcome: HorrorOutcome | null = null;
  private soundOn = true;
  private noteLeft = 0;
  private shown = '';

  constructor(private readonly root: HTMLElement, private readonly text: I18n<HorrorKey>, actions: HorrorActions) {
    root.classList.add('horror');
    root.innerHTML = `
      <div class="hud">
        <div class="tunnel" data-el="tunnel"></div>
        <i class="dot" data-el="dot"></i>
        <p class="goal" data-el="goal"></p>
        <p class="caption" data-el="caption" aria-live="polite"></p>
        <div class="use" data-el="use"><kbd>E</kbd><span data-el="useText"></span><i><b data-el="useBar"></b></i></div>
        <div class="tear" data-el="tear"><kbd>Space</kbd><span data-t="tear"></span></div>
        <div class="kit">
          <span class="torch" data-el="torch"><kbd>F</kbd><i></i></span>
          <span data-el="bottles"></span>
          <span data-el="bullets"></span>
        </div>
      </div>
      <section class="panel menu">
        <h1>No Signal</h1>
        <p data-t="tagline"></p>
        <button class="primary" data-act="start" data-t="start"></button>
        <div class="keys">${KEYS.map(([keys, t]) => `<div><span>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</span><span data-t="${t}"></span></div>`).join('')}
          <div><span data-t="keyMouse"></span><span data-t="keyLook"></span></div>
          <div><span data-t="keyMouseButtons"></span><span data-t="keyAim"></span></div>
        </div>
        <p class="small"><span data-t="headphones"></span> <span class="desktop-only" data-t="desktopOnly"></span></p>
        <div class="links"><button class="link" data-act="language" data-t="otherLanguage"></button><button class="link" data-act="sound"></button></div>
      </section>
      <section class="panel paused">
        <h2 data-t="paused"></h2>
        <button class="primary" data-act="resume" data-t="resume"></button>
        <button class="again" data-act="start" data-t="restart"></button>
        <div class="links"><button class="link" data-act="language" data-t="otherLanguage"></button><button class="link" data-act="sound"></button></div>
      </section>
      <section class="panel result">
        <h2 data-el="title"></h2>
        <p data-el="reason"></p>
        <button class="primary" data-act="start"><span data-t="restart"></span><kbd>R</kbd></button>
      </section>`;
    root.querySelectorAll<HTMLElement>('[data-el]').forEach((e) => (this.el[e.dataset['el']!] = e));
    const act: Record<string, () => void> = {
      start: actions.start,
      resume: actions.resume,
      language: () => {
        text.toggle();
        this.write();
      },
      sound: () => {
        this.soundOn = actions.toggleSound();
        this.write();
      },
    };
    root.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => b.addEventListener('click', () => act[b.dataset['act']!]!()));
    this.write();
    this.show('menu');
  }

  private write(): void {
    document.documentElement.lang = this.text.language;
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach((e) => (e.textContent = this.text.t(e.dataset['t'] as HorrorKey)));
    this.root.querySelectorAll<HTMLElement>('[data-act="sound"]').forEach((e) => (e.textContent = this.text.t(this.soundOn ? 'soundOn' : 'soundOff')));
    this.shown = '';
    const { outcome } = this;
    if (!outcome) return;
    this.el['title']!.textContent = this.text.t(outcome.won ? 'wonTitle' : 'lostTitle');
    this.el['reason']!.textContent = this.text.t(outcome.reason ?? 'won');
  }

  show(screen: Screen, outcome: HorrorOutcome | null = null): void {
    this.screen = screen;
    this.outcome = outcome;
    this.root.dataset['screen'] = screen;
    if (screen !== 'playing') this.noteLeft = 0;
    this.write();
    this.root.querySelector<HTMLElement>(`.panel.${screen === 'won' || screen === 'lost' ? 'result' : screen} .primary`)?.focus({ preventScroll: true });
  }

  /** A line of speech or a short finding. */
  note(key: HorrorKey, seconds: number): void {
    this.el['caption']!.textContent = this.text.t(key);
    this.noteLeft = seconds;
  }

  update(dt: number, w: HorrorWorld): void {
    if (this.screen !== 'playing') return;
    const { el } = this;
    const p = w.player;
    this.noteLeft = Math.max(0, this.noteLeft - dt);
    const now = w.interaction;
    const target = now?.target ?? w.target;
    // Written only when something changed.
    const key = [p.hasMedicine, p.light, p.bottles, p.bullets, target && label(target), this.noteLeft > 0, w.grab !== null, now !== null, p.raised > 0.5].join();
    if (key !== this.shown) {
      this.shown = key;
      const t = this.text;
      el['goal']!.textContent = t.t(p.hasMedicine ? 'goalLeave' : 'goalMedicine');
      const count = (n: number, of: number): string => `<b>${'●'.repeat(n)}<s>${'●'.repeat(of - n)}</s></b>`;
      el['bottles']!.innerHTML = `${t.t('bottles')} ${count(p.bottles, HORROR.bottles.count)}`;
      el['bullets']!.innerHTML = `${t.t('bullets')} ${count(p.bullets, HORROR.pistol.bullets)}`;
      el['torch']!.classList.toggle('on', p.light);
      el['caption']!.classList.toggle('on', this.noteLeft > 0);
      el['tear']!.classList.toggle('on', w.grab !== null && p.escapes > 0);
      el['use']!.classList.toggle('on', target !== null && !w.grab);
      el['use']!.classList.toggle('locked', target?.kind === 'gate' && target.locked);
      el['use']!.classList.toggle('busy', now !== null);
      el['dot']!.classList.toggle('aim', p.raised > 0.5);
      el['tunnel']!.classList.toggle('on', now?.target.kind === 'lever');
      if (target) el['useText']!.textContent = (target.kind === 'gate' && target.locked ? '' : `${t.t('hold')}: `) + t.t(label(target));
    }
    if (now) el['useBar']!.style.transform = `scaleX(${now.progress})`;
  }
}
