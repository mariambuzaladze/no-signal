import type { Rng } from '../core/math';

type Range = readonly [number, number];

/**
 * What a kind of passenger is like. Named characters (Bebia, book seller, singer...)
 * become new entries here, plus a behaviour in behaviours.ts if they act differently.
 */
export interface Archetype {
  id: string;
  /** Relative chance of being picked for the anonymous crowd. */
  share: number;
  mass: Range;
  speed: Range;
  radius: Range;
  height: Range;
  /** Chance of each optional clothing item. */
  coat: number;
  hat: number;
  bag: number;
  longHair: number;
  hairColors: readonly number[];
}

const HAIR = [0x17120f, 0x241a14, 0x3a281c, 0x0f0e10, 0x4b3524];
const GREY = [0x8d8a86, 0xb3b0ab, 0x5f5b58];

export const ARCHETYPES: readonly Archetype[] = [
  { id: 'commuter', share: 5, mass: [62, 82], speed: [1.3, 1.8], radius: [0.23, 0.25], height: [1.62, 1.84], coat: 0.4, hat: 0.2, bag: 0.35, longHair: 0.4, hairColors: HAIR },
  { id: 'student', share: 3, mass: [48, 66], speed: [1.6, 2.2], radius: [0.21, 0.23], height: [1.58, 1.8], coat: 0.1, hat: 0.3, bag: 0.8, longHair: 0.5, hairColors: HAIR },
  { id: 'heavy', share: 2, mass: [92, 118], speed: [1.0, 1.4], radius: [0.27, 0.3], height: [1.7, 1.88], coat: 0.5, hat: 0.3, bag: 0.2, longHair: 0.05, hairColors: HAIR },
  { id: 'elder', share: 2, mass: [54, 74], speed: [0.8, 1.15], radius: [0.23, 0.26], height: [1.5, 1.7], coat: 0.8, hat: 0.5, bag: 0.5, longHair: 0.3, hairColors: GREY },
];

export function pickArchetype(rng: Rng): Archetype {
  let roll = rng.next() * ARCHETYPES.reduce((s, a) => s + a.share, 0);
  for (const a of ARCHETYPES) {
    roll -= a.share;
    if (roll <= 0) return a;
  }
  return ARCHETYPES[0]!;
}

export type Outfit = 'jacket' | 'puffer' | 'coat';
export type Hair = 'short' | 'long' | 'bun' | 'thin';
export type Headwear = 'none' | 'cap' | 'beanie' | 'flatcap' | 'headscarf';
export type Bag = 'none' | 'backpack' | 'tote';

export interface Appearance {
  height: number;
  girth: number;
  skin: number;
  top: number;
  legs: number;
  shoes: number;
  hair: number;
  accent: number;
  outfit: Outfit;
  hairstyle: Hair;
  headwear: Headwear;
  bag: Bag;
  scarf: boolean;
  phone: boolean;
  /** Hi-vis waistcoat, worn by the inspector only. */
  vest: boolean;
}

const SKIN = [0xe2b697, 0xd6a583, 0xcb9672, 0xebc5a9, 0xbd8864];
/** Winter in Tbilisi: mostly black, navy and grey, with a few colours. */
const TOPS = [
  0x24262b, 0x2b2d33, 0x1f2126, 0x2c3547, 0x35415a, 0x4a4d52, 0x6c6f73, 0x5b4a3c, 0x7d6a52, 0x3d4a3c,
  0x6d2a30, 0x8d8779, 0x54415a, 0x2e4d55,
];
const LEGS = [0x23262e, 0x2c3650, 0x3a4867, 0x1c1d21, 0x45413c, 0x55585e, 0x30353d];
const SHOES = [0x1c1c1f, 0x33281f, 0xb9b9b4, 0x3a3b40, 0x242428];
const ACCENTS = [0x8f2a30, 0x2d5666, 0xa88a45, 0x34353a, 0x566647, 0x8a5a3a, 0x9a9da2, 0x5a4668];

export function dress(a: Archetype, radius: number, rng: Rng): Appearance {
  const elder = a.id === 'elder';
  const long = rng.next() < a.longHair;
  const outfit: Outfit = rng.next() < a.coat ? 'coat' : rng.next() < 0.5 ? 'puffer' : 'jacket';
  let headwear: Headwear = 'none';
  if (rng.next() < a.hat) headwear = elder ? (long ? 'headscarf' : 'flatcap') : 'beanie';
  return {
    height: rng.range(...a.height),
    girth: radius / 0.235,
    skin: rng.pick(SKIN),
    top: rng.pick(TOPS),
    legs: rng.pick(LEGS),
    shoes: rng.pick(SHOES),
    hair: rng.pick(a.hairColors),
    accent: rng.pick(ACCENTS),
    outfit,
    hairstyle: long ? (rng.next() < 0.35 ? 'bun' : 'long') : elder && rng.next() < 0.5 ? 'thin' : 'short',
    headwear,
    bag: rng.next() < a.bag ? (a.id === 'student' || rng.next() < 0.35 ? 'backpack' : 'tote') : 'none',
    scarf: rng.next() < 0.3,
    phone: !elder && rng.next() < 0.3,
    vest: false,
  };
}

/** The two people the player must tell apart at a glance: nobody in the crowd wears these colours. */
export const PLAYER_LOOK: Appearance = {
  height: 1.76, girth: 1, skin: 0xd6a583, top: 0xf0801e, legs: 0x35507c, shoes: 0xe8e8e4, hair: 0x241a14, accent: 0x18324a,
  outfit: 'puffer', hairstyle: 'short', headwear: 'none', bag: 'backpack', scarf: false, phone: false, vest: false,
};
export const INSPECTOR_LOOK: Appearance = {
  height: 1.92, girth: 1.14, skin: 0xe2b697, top: 0x18233f, legs: 0x141a2a, shoes: 0x1c1c1f, hair: 0x17120f, accent: 0xc4202c,
  outfit: 'jacket', hairstyle: 'short', headwear: 'cap', bag: 'none', scarf: false, phone: false, vest: true,
};
