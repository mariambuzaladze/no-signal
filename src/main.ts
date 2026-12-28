import './ui/style.css';
import { Game } from './core/Game';

const game = new Game(
  document.querySelector<HTMLCanvasElement>('#view')!,
  document.querySelector<HTMLElement>('#ui')!,
);

// Lets browser tests inspect the running game; stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
