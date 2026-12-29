/**
 * Every value of the horror prototype that can be tuned. Units: metres, seconds, radians.
 * Geometry of the platform itself still comes from src/config.ts.
 */
export const HORROR = {
  sim: { step: 1 / 60, maxStepsPerFrame: 5 },

  player: {
    walkSpeed: 1.5,
    runSpeed: 4.5,
    /** Slower while the pistol is raised. */
    aimSpeed: 0.9,
    acceleration: 11,
    /** Seconds of running from fresh, how fast they come back, and how many are needed to start again. */
    breath: { seconds: 5, regen: 0.5, regenDelay: 1, toStart: 1.5 },
    eyeHeight: 1.64,
    radius: 0.27,
    mass: 75,
    maxPitch: 1.4,
  },

  attention: {
    suspicious: 35,
    alerted: 70,
    aggressive: 100,
    /** Seconds without a cause before it fades, and points lost per second after that. */
    calmAfter: 2,
    fade: 10,
    /**
     * Shortest stay in a state before the next one, whatever the cause. Attention waits at the
     * top of the state meanwhile, so nobody goes from calm to attacking in one breath.
     */
    minSuspicious: 1,
    minAlerted: 1.2,
    /** An infected that turns aggressive screams and stares for this long before it runs. */
    attackWarning: 1,
    /** The same after a broken inspection: it is already in the player's face. */
    inspectionWarning: 0.55,
  },

  senses: {
    /** `cone`: how far off the centre of the beam still counts. `facing`: cosine to the front of the face; 0 is full profile. */
    flashlight: { rate: 40, range: 5, cone: 0.28, facing: 0 },
    running: { rate: 35, range: 6 },
    /** Walls muffle: heard only from this share of the distance. */
    muffled: 0.4,
    /** Per bump, and seconds before the same person counts another. */
    bump: { amount: 30, cooldown: 1.5, minSpeed: 0.35 },
    stare: { rate: 20, range: 0.8, after: 2, facing: 0.6 },
    lever: { amount: 40, range: 8 },
    /** `far`: attention given to everybody beyond the range. */
    shot: { range: 12, far: 45, farRange: 45 },
    /** An attack makes others this close look up, once. */
    spread: { range: 3, amount: 40 },
    /** With the platform lights on, light and running carry this much further. */
    lightsFactor: 2,
  },

  infected: {
    count: { near: 8, strip: 18, far: 12, passage: 2 },
    radius: 0.25,
    walkSpeed: [0.95, 1.3],
    alertedSpeed: 1.25,
    runSpeed: 3,
    acceleration: 5,
    /** Heads turn first, bodies follow. */
    headTurn: 3.2,
    bodyTurn: 2.4,
    bodyDelay: 0.6,
    maxHeadYaw: 1.25,
    /** They stand like posts: this much heavier than their weight. */
    standingMass: 4,
    avoidRange: 0.95,
    /** Alerted: pause before walking over; longer after a gunshot. */
    reaction: 0.7,
    shotReaction: 1,
    /** Aggressive: gives up the direct chase after this long without seeing the player. */
    loseSight: 5,
    sightRange: 20,
    /** Looking around at the last known position, and how close the player must be to be found. */
    search: 4,
    searchSight: 5,
  },

  inspection: {
    /** It stops this far away, looks for this long, and gives the player this long to freeze. */
    distance: 1,
    seconds: 3,
    grace: 0.8,
    /** Others who arrive meanwhile stop behind at up to this distance. */
    crowdDistance: 2.4,
    /** The light counts as lowered when it points this far away from the face. */
    lowered: 0.5,
    /** Moving longer than this breaks it. */
    moveTolerance: 0.12,
  },

  grab: {
    reach: 0.85,
    /** Seconds to press Space, and how many times it can work per run. */
    window: 0.9,
    escapes: 1,
    /** After tearing loose: how long it reels, nobody can grab, and breath handed back. */
    reel: 2.5,
    immunity: 2,
    breathBack: 3,
  },

  announcements: {
    first: 14,
    every: 60,
    /** After switching power back to the speakers. */
    afterPower: 4,
    /** Seconds into the cycle: gather, press to the edge, drift back. */
    edgeAt: 20,
    returnAt: 30,
    quietAt: 45,
    /** Nobody sets off at exactly the same moment. */
    stagger: 3.5,
  },

  power: { seconds: 4 },

  train: {
    /** Approaching plus arriving is 25 s from the lever. */
    timetable: { approaching: 18.5, arriving: 6.5, doorsOpening: 1.5, boarding: 22, closingWarning: 3, doorsClosing: 2, departure: 14 },
    doors: [3, 4, 5],
    capacity: 20,
    arrivals: 8,
    /** Boarding waits until those getting off are out of the way. */
    boardAfter: 5,
    /** Seconds between two people going through the same door. */
    doorInterval: 0.95,
  },

  /** `look`: share of the mouse movement that is left while both hands are on the lever. */
  interact: { range: 1.7, cone: 0.6, cabinet: 2, gate: 1, look: 0.25 },

  bottles: { count: 2, speed: 9, lift: 2.4, gravity: 9.8, range: 8, walkers: 2, lookTime: 4, stayTime: 6 },

  pistol: { bullets: 3, raiseTime: 0.25, cooldown: 0.7, range: 40, bodyRadius: 0.27 },

  ui: { resultDelay: 1.4 },
} as const;
