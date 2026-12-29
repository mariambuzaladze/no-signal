import './ui/style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

/** The horror prototype is the game; the earlier chase prototype is kept at ?chase. */
async function start(): Promise<object> {
  if (new URLSearchParams(location.search).has('chase')) {
    const { Game } = await import('./core/Game');
    return new Game(canvas, ui);
  }
  const { HorrorGame } = await import('./horror/view/HorrorGame');
  return new HorrorGame(canvas, ui);
}
const game = await start();

// Lets browser tests inspect the running game; stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { game: object }).game = game;
