import { CONFIG } from '../config';

/** Positions derived from the config, shared by the simulation and the renderer. */
const L = CONFIG.layout;
const T = CONFIG.train;

export const EDGE_X = L.platformHalfWidth;
export const THRESHOLD_X = EDGE_X + T.threshold;
export const BOARDED_X = EDGE_X + T.boardedDepth;
export const INNER_X = EDGE_X + T.wallInner;
export const FAR_X = EDGE_X + T.farWall;
export const DOOR_COUNT = T.cars * T.doorsPerCar;
export const TRAIN_HALF = (T.cars * T.carLength) / 2;

export const DOOR_Z: readonly number[] = Array.from(
  { length: DOOR_COUNT },
  (_, i) => (i - (DOOR_COUNT - 1) / 2) * T.doorSpacing,
);

export function nearestDoor(z: number): number {
  const i = Math.round(z / T.doorSpacing + (DOOR_COUNT - 1) / 2);
  return Math.max(0, Math.min(DOOR_COUNT - 1, i));
}

export function carCentre(z: number): number {
  const i = Math.max(0, Math.min(T.cars - 1, Math.floor((z + TRAIN_HALF) / T.carLength)));
  return -TRAIN_HALF + (i + 0.5) * T.carLength;
}

const E = L.escalator;
/** Where the escalator incline starts and ends, and how high the vestibule sits. */
export const ESCALATOR_FOOT = -L.platformHalfLength - E.landing;
export const ESCALATOR_HEAD = ESCALATOR_FOOT - E.run;
export const VESTIBULE_Y = E.run * E.slope;

/** Floor height: flat platform, then the escalator climbing behind the player's end. */
export function floorY(z: number): number {
  return Math.max(0, Math.min(E.run, ESCALATOR_FOOT - z)) * E.slope;
}

/** Underside of the vault at a given distance from the centre line. */
export function vaultY(x: number): number {
  const half = L.platformHalfWidth + L.trackWidth;
  const k = Math.min(1, Math.abs(x) / half);
  return L.vaultSpring + (L.vaultCrown - L.vaultSpring) * Math.sqrt(1 - k * k);
}
