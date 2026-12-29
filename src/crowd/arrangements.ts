import type { Obstacle } from '../world/obstacles';

/**
 * Three hand-placed situations. Positions are fixed (people get a few centimetres of jitter), so
 * a player can learn each one. x runs from the back edge (-5) to the train (+5), z from the
 * player's end (-32) to the far end (+32). Doors are every 6.4 m, the middle one at z = 0.
 */
export interface Arrangement {
  id: 'open' | 'packed' | 'uneven';
  /** Waiting to board, per door, from the player's end to the far end. */
  boardersPerDoor: readonly number[];
  /** People who stay on the platform: [x, z]. */
  bystanders: readonly (readonly [number, number])[];
  /** Coming down the escalator behind the player. */
  latecomers: number;
  obstacles: readonly Obstacle[];
}

const pillar = (x: number, z: number): Obstacle => ({ kind: 'pillar', x, z, hx: 0.35, hz: 0.35, height: 4.2, vaultable: false });
const kiosk = (x: number, z: number, hx: number, hz: number): Obstacle => ({ kind: 'kiosk', x, z, hx, hz, height: 2.3, vaultable: false });
/** Lies across the platform, so it is vaulted while running along it. */
const bench = (x: number, z: number, hx = 1): Obstacle => ({ kind: 'bench', x, z, hx, hz: 0.24, height: 0.48, vaultable: true });
const barrier = (x: number, z: number, hx: number): Obstacle => ({ kind: 'barrier', x, z, hx, hz: 0.08, height: 0.72, vaultable: true });
const suitcases = (x: number, z: number): Obstacle => ({ kind: 'suitcases', x, z, hx: 0.5, hz: 0.3, height: 0.6, vaultable: true });

/** A line of people across the platform, leaving out the given gaps [from, to]. */
function row(z: number, from: number, to: number, spacing: number, gaps: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  for (let x = from; x <= to; x += spacing, i++) {
    if (gaps.some(([a, b]) => x > a && x < b)) continue;
    out.push([x, z + (i % 2) * 0.35]);
  }
  return out;
}

export const ARRANGEMENTS: readonly Arrangement[] = [
  {
    // Room to run: speed, stamina and door timing decide. Few people to hide behind.
    id: 'open',
    boardersPerDoor: [2, 3, 3, 3, 3, 3, 3, 3, 2],
    bystanders: [
      [-3.6, -20], [-3.2, -19.4], [1.2, -16.5], [-0.2, -9.5], [-3.8, -4], [1.6, -3.2], [-3.4, 4.5],
      [-2.8, 4.9], [0.9, 11], [-3.7, 17], [1.4, 16.6], [-0.8, 23], [-3.2, 27],
    ],
    latecomers: 0,
    obstacles: [
      pillar(-1.5, -13), pillar(-1.5, 1), pillar(-1.5, 15),
      bench(0.4, -6.2), bench(0.4, 8.2), suitcases(1.6, 20.5),
    ],
  },
  {
    // Lines of people with one narrow gap each, never opposite one another. A shortcut over
    // luggage sits away from the gap: a vault or a barge beats the long way round.
    id: 'packed',
    boardersPerDoor: [5, 6, 6, 6, 6, 5, 5, 4, 3],
    bystanders: [
      ...row(-21.5, -4.5, 2.6, 0.78, [[-3.4, -1.9], [0.4, 1.9]]),
      ...row(-15.5, -4.5, 2.6, 0.78, [[-0.5, 0.9]]),
      ...row(-9.4, -4.5, 2.6, 0.78, [[-4.7, -3.2], [0.0, 1.6]]),
      ...row(-3, -4.5, 2.6, 0.78, [[1.0, 2.5]]),
      ...row(3.6, -4.5, 2.6, 0.78, [[-3.9, -2.5], [0.3, 1.8]]),
      ...row(10, -4.5, 2.6, 0.78, [[-1.2, 0.3]]),
      ...row(16.6, -4.5, 2.6, 0.78, [[-4.0, -2.4], [0.8, 2.6]]),
    ],
    latecomers: 4,
    obstacles: [
      suitcases(1.15, -21.35), suitcases(0.8, -9.25), suitcases(1.05, 3.75), pillar(-1.5, -25), pillar(-1.5, 13.3), pillar(-1.5, 24),
      bench(0.4, 21),
    ],
  },
  {
    // Three bottlenecks. Each has a slow way round, a crowded way through and something to vault.
    id: 'uneven',
    boardersPerDoor: [3, 7, 7, 2, 3, 6, 2, 6, 1],
    bystanders: [
      // By the first barrier: a knot on the train side.
      [2.5, -16.4], [2.0, -16.9], [2.7, -17.2], [1.9, -15.6], [2.6, -15.4],
      // The narrow lane left of the bench row.
      [-4.2, 3.0], [-3.4, 1.4],
      // Around the luggage.
      [0.6, 14.4], [1.3, 15.1], [1.8, 14.2], [-3.9, 17.4], [-3.2, 16.9], [0.2, 18.8], [1.6, 19.2],
      [-0.6, -6], [-3.5, -7.5], [-3.6, 9.5], [1.5, 9.2], [-0.5, 25], [-3.3, 26.4],
    ],
    latecomers: 0,
    obstacles: [
      kiosk(-3.1, -15, 1.0, 1.5), barrier(-0.4, -15, 1.65),
      kiosk(1.3, 3.2, 1.0, 1.1), bench(-0.95, 3.2, 1.2), bench(-2.7, -2.2, 1.1),
      suitcases(-1.4, 15.8), suitcases(-0.2, 16.4), suitcases(-2.4, 16.6), pillar(-1.5, -22), pillar(-1.5, 21.5), kiosk(-3.4, 22, 0.9, 1.0),
    ],
  },
];
