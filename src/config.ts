/**
 * Every gameplay tuning value lives here. Units: metres, seconds, kilograms.
 * World axes: z runs along the platform, +x points from the platform to the train.
 */
export const CONFIG = {
  sim: { step: 1 / 60, maxStepsPerFrame: 5 },

  layout: {
    platformHalfLength: 32,
    platformHalfWidth: 5,
    /** Single vault over platform and tracks: an elliptical arch springing from the track walls. */
    vaultSpring: 1.95,
    vaultCrown: 6.3,
    /** Escalators at the player's end: flat landing, then a 30 degree climb to the vestibule. */
    escalator: { halfWidth: 2.1, landing: 1.4, run: 16, slope: 0.577, speed: 0.85, lanes: [-1.35, 0, 1.35] },
    trackDepth: 1.15,
    trackWidth: 3.5,
  },

  train: {
    cars: 3,
    carLength: 19.2,
    doorsPerCar: 3,
    doorSpacing: 6.4,
    doorWidth: 1.35,
    /** Offsets measured from the platform edge. */
    wallOuter: 0.08,
    /** The door line: bodies past it are on the train side, others on the platform side. */
    threshold: 0.2,
    /** The player has boarded once their centre is this deep, i.e. fully inside. */
    boardedDepth: 0.65,
    wallInner: 0.32,
    farWall: 2.75,
    cruiseSpeed: 15,
    departAcceleration: 1.7,
    /** During closing, the doorway stops being passable below this openness. */
    minPassableOpenness: 0.4,
    phases: {
      approaching: 7,
      arriving: 6.5,
      doorsOpening: 1.5,
      boarding: 14,
      closingWarning: 4,
      doorsClosing: 2,
      departure: 5,
    },
  },

  player: {
    startX: 0,
    startZ: -30,
    eyeHeight: 1.66,
    radius: 0.27,
    mass: 75,
    walkSpeed: 2.5,
    sprintSpeed: 4.5,
    acceleration: 18,
    deceleration: 22,
    maxPitch: 1.35,
    stamina: { max: 100, sprintDrain: 21, regen: 15, regenDelay: 0.7, minToStartSprint: 12 },
    shove: {
      cost: 26,
      cooldown: 1.0,
      lungeSpeed: 5.4,
      lungeTime: 0.26,
      range: 1.75,
      /** Cosine of the half-angle of the shove cone. */
      coneCos: 0.25,
      impulse: 5.4,
      stagger: 1.0,
      massBoost: 2.6,
    },
    /** Wading: each person pressing from ahead multiplies speed, down to a floor. */
    crowdDrag: { perPerson: 0.42, floor: 0.2, whenSqueezing: 0.6 },
    /** Anti-stuck: when blocked, the player slims down and pushes harder. */
    squeeze: { delay: 0.6, buildTime: 2.2, releaseTime: 0.4, minRadius: 0.17, massBoost: 3.5 },
    excuse: { range: 1.35, coneCos: 0.6, yieldTime: 1.4, cooldown: 0.8 },
  },

  crowd: {
    /** Waiting on the platform, per door, from the player's end to the far end. */
    boardersPerDoor: [10, 9, 8, 7, 6, 5, 4, 3, 3],
    /** Riding down the escalator when the run starts, then hurrying to one of the nearer doors. */
    latecomers: 9,
    latecomerDoors: 5,
    /** The train arrives empty. This is how many people settle around each door before it is full. */
    capacityPerDoor: [12, 12, 12, 12, 12, 12, 12, 12, 12],
    /** Share of boarders who stop right inside the doors instead of moving down the car. */
    doorHuggers: 0.65,
    wanderers: 3,
    acceleration: 7,
    staggerFriction: 3.2,
    avoidRange: 1.25,
    avoidStrength: 1.1,
    /** Standing passengers brace themselves, so they are harder to move. */
    bracedMassFactor: 1.5,
    /** Extra weight passengers carry against the player only. Lower = easier to push through. */
    resistance: 5,
    /** Extra weight behind boarders once they are in the doorway. */
    surge: 3,
    solverIterations: 3,
    maxCorrection: 0.06,
    /** Seconds before each waiting person starts to board, by place in the queue. */
    boardDelayPerRank: 0.7,
    boardDelay: [0, 0.6],
    /** Seconds spent pushing at a full door before trying the next one. */
    retargetAfter: [5, 14],
  },

  camera: {
    fov: 68,
    /** Portrait screens widen the vertical FOV until this horizontal FOV is reached. */
    minHorizontalFov: 52,
    maxVerticalFov: 88,
    near: 0.05,
    far: 190,
    bob: 0.028,
    sprintFovKick: 5,
    shoveFovKick: 9,
  },

  input: {
    mouseSensitivity: 0.0021,
    touchSensitivity: 0.0062,
    joystickDeadzone: 0.12,
    /** Joystick travel (1 = inner ring) past which the player sprints. */
    joystickSprintAt: 1.12,
  },

  render: {
    maxPixelRatioDesktop: 2,
    maxPixelRatioMobile: 1.6,
    minPixelRatio: 0.7,
    slowFrameMs: 21,
  },

  ui: { resultDelay: 1.3, barkTime: 1.5 },
} as const;

export type PhaseName = keyof typeof CONFIG.train.phases;
