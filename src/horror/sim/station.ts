import type { Rng } from '../../core/math';
import { DOOR_Z, EDGE_X } from '../../world/layout';
import type { Obstacle, ObstacleKind } from '../../world/obstacles';
import { HORROR } from '../tuning';

/**
 * The platform during the catastrophe. x runs from the dead train's side (-5) to the live track
 * (+5), z from the escalators (-32) to the far end (+32).
 *
 *   near hall (z < -12)  |  hoarding (z -12..12)  |  far hall (z > 12)
 *   exit, booth          |  strip along +x        |  three medicine cabinets
 *                        |  dark passage along -x |
 */
export interface Spot {
  readonly x: number;
  readonly z: number;
}
export interface Place extends Spot {
  /** 0 is +z, a quarter turn is the live track (+x). */
  readonly heading: number;
}

const TO_TRACK = Math.PI / 2;
const box = (kind: ObstacleKind, x0: number, x1: number, z0: number, z1: number, height: number): Obstacle => ({
  kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, height, vaultable: false,
});

export const HOARDING = { x0: -3.1, x1: 1.2, z0: -12, z1: 12, height: 2.6 } as const;
export const START: Place = { x: 0, z: -29.6, heading: 0 };
export const GATE: Spot & { y: number } = { x: 0, y: 1.1, z: -31.85 };

/** The booth's front carries one lever with three notches; the player looks at the one they want. */
export const BOOTH = { x0: -5, x1: -3.5, z0: -25.8, z1: -23, height: 2.4 } as const;
export type Power = 'speakers' | 'lights' | 'train';
export const NOTCHES: readonly { power: Power; x: number; y: number; z: number }[] = [
  { power: 'speakers', x: BOOTH.x1, y: 1.35, z: -23.75 },
  { power: 'lights', x: BOOTH.x1, y: 1.35, z: -24.4 },
  { power: 'train', x: BOOTH.x1, y: 1.35, z: -25.05 },
];

/** Where the three medicine cabinets hang, and which way their doors face. */
export const CABINETS: readonly (Place & { y: number })[] = [
  { x: -0.9, y: 1.3, z: 12.2, heading: 0 },
  { x: -4.75, y: 1.3, z: 20, heading: TO_TRACK },
  { x: 3, y: 1.3, z: 31.7, heading: Math.PI },
];

export const OBSTACLES: readonly Obstacle[] = [
  box('hoarding', HOARDING.x0, HOARDING.x1, HOARDING.z0, HOARDING.z1, HOARDING.height),
  // Boards along the dead track close the passage in.
  box('hoarding', -5, -4.94, HOARDING.z0, HOARDING.z1, HOARDING.height),
  box('crate', -4.94, -4.35, -4.4, -3.7, 1.05),
  box('crate', -3.7, -3.1, 4.6, 5.3, 1.05),
  box('booth', BOOTH.x0, BOOTH.x1, BOOTH.z0, BOOTH.z1, BOOTH.height),
  box('gate', -2.2, 2.2, -32, -31.85, 2.2),
  ...CABINETS.map((c) => {
    const side = Math.abs(Math.sin(c.heading)) > 0.5;
    const [hx, hz] = side ? [0.2, 0.4] : [0.4, 0.2];
    return box('cabinet', c.x - hx, c.x + hx, c.z - hz, c.z + hz, 1.9);
  }),
];
/** Things that hide the player and stop light and bullets. */
export const TALL: readonly Obstacle[] = OBSTACLES.filter((o) => o.height > 1.5);

/** Loudspeakers that still work, and the one in the passage that does not. */
export const SPEAKERS: readonly (Spot & { y: number })[] = [
  { x: -2.8, y: 2.75, z: -22.7 }, { x: 1.35, y: 2.75, z: -11.6 }, { x: 1.35, y: 2.75, z: 0 }, { x: 1.35, y: 2.75, z: 11.6 }, { x: 0.6, y: 2.9, z: 31.7 },
];
export const BROKEN_SPEAKER: Spot & { y: number } = { x: -3.2, y: 2.2, z: 0 };

/** The usual positions: more than are used, so every run is a different selection. */
const NEAR: readonly (readonly [number, number])[] = [
  [4.3, -25.4], [3.9, -23.7], [4.4, -22], [3.2, -21.2], [4.3, -19.6], [3.6, -18], [4.4, -16.3], [2.9, -15.6],
  [3.9, -14], [1.6, -19.5], [0.2, -17], [1.4, -14.4], [-1.6, -19.8], [-3.2, -17.6], [-2.2, -15], [-4.2, -20.4], [0.5, -22.4],
];
const STRIP: readonly (readonly [number, number])[] = [
  [4.4, -11], [4.4, -9.6], [4.4, -7.4], [4.4, -5.8], [4.4, -3.6], [4.4, -1.2], [4.4, 0.6], [4.4, 2.6], [4.4, 5], [4.4, 6.9],
  [4.4, 8.6], [4.4, 10.8], [3.2, -10.2], [3.2, -8.4], [3.2, -4.8], [3.2, -2.4], [3.2, 1.6], [3.2, 3.8], [3.2, 7.7], [3.2, 9.7],
  // Against the hoarding, in the way of anyone keeping clear of the edge.
  [1.65, -9.2], [2.35, -6.5], [1.65, -3.4], [2.35, -0.4], [1.65, 2.9], [2.35, 5.8], [1.65, 8.8],
];
const FAR: readonly (readonly [number, number])[] = [
  [4.3, 13.6], [3.4, 15.2], [4.4, 16.8], [3.7, 18.6], [4.3, 20.6], [3, 21.6], [4.4, 23.2], [3.5, 25], [4.2, 27], [2.6, 28.4],
  [1.5, 15.2], [0.6, 17.4], [1.8, 19.3], [-0.4, 21.5], [1, 24.2], [-1.7, 16.6], [-2.4, 18.2], [-1.8, 24.6], [-3.6, 23.6],
  [0, 27.5], [-2.8, 28.2],
];
/** One against each wall, both looking down the passage towards whoever comes in. */
const PASSAGE: readonly Place[] = [
  { x: -3.45, z: -7, heading: Math.PI },
  { x: -4.6, z: 1.2, heading: Math.PI },
  { x: -3.45, z: 8.4, heading: 0 },
];

export interface Resident {
  place: Place;
  /** The passage speaker is broken: these never hear an announcement. */
  deaf: boolean;
}

/** Who stands where this run. The layout and the rules never change, only the selection. */
export function populate(rng: Rng): Resident[] {
  const N = HORROR.infected.count;
  const pick = <T>(from: readonly T[], n: number): T[] => {
    const left = [...from];
    return Array.from({ length: n }, () => left.splice(Math.floor(rng.next() * left.length), 1)[0]!);
  };
  const waiting = (from: typeof NEAR, n: number): Resident[] =>
    pick(from, n).map(([x, z]) => ({
      place: { x: x + rng.range(-0.08, 0.08), z: z + rng.range(-0.1, 0.1), heading: TO_TRACK + rng.range(-0.65, 0.65) },
      deaf: false,
    }));
  return [
    ...waiting(NEAR, N.near), ...waiting(STRIP, N.strip), ...waiting(FAR, N.far),
    ...pick(PASSAGE, N.passage).map((place) => ({ place, deaf: true })),
  ];
}

/** Places to gather by the middle carriage doors, nearest the doors first. */
export function gatheringPlaces(doors: readonly number[]): { door: number; x: number; z: number }[] {
  const out: { door: number; x: number; z: number; far: number }[] = [];
  for (const door of doors) for (let row = 0; row < 4; row++) for (const k of [-3, -2, -1, 1, 2, 3]) {
    // Out of habit they leave a lane in front of the door for those getting off.
    const back = 0.5 + row * 0.6;
    const side = Math.sign(k) * (0.74 + (Math.abs(k) - 1) * 0.62 + (row % 2) * 0.12);
    out.push({ door, x: EDGE_X - back, z: DOOR_Z[door]! + side, far: back + Math.abs(side) * 0.8 });
  }
  return out.sort((a, b) => a.far - b.far);
}

/** Where those who get off the train end up: before the dead escalator, facing it. */
export const ARRIVAL_PLACES: readonly Place[] = (
  [[-1.5, -29], [1.6, -29.2], [-2.8, -30.4], [2.8, -30.6], [1, -27.2], [-1, -26.9], [3.3, -28.2], [-3.1, -28.3]] as const
).map(([x, z]) => ({ x, z, heading: Math.PI }));
