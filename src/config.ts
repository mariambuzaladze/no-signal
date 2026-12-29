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
    startZ: -26,
    eyeHeight: 1.66,
    radius: 0.27,
    mass: 75,
    walkSpeed: 2.8,
    sprintSpeed: 4.5,
    acceleration: 18,
    deceleration: 22,
    /** How fast the body turns towards the direction of movement. */
    turnRate: 14,
    maxPitch: 1.35,
    stamina: { max: 100, sprintDrain: 18, regen: 20, regenDelay: 0.4, minToStartSprint: 12 },
    /** Running into people on purpose: opens a gap that closes again. */
    barge: {
      cost: 24,
      cooldown: 1.1,
      lungeSpeed: 5,
      lungeTime: 0.3,
      /** The button is offered when someone is this close, centre to centre, in the way. */
      range: 1.15,
      /** Everyone inside this distance and cone is pushed. */
      reach: 1.45,
      coneCos: 0.45,
      impulse: 4.6,
      stagger: 0.55,
      massBoost: 2.6,
      /** Afterwards those pushed step back into the path, this long and at this pace. */
      closeTime: 1.3,
      closeSpeed: 1.9,
    },
    /** Hopping over a low obstacle. */
    vault: { cost: 12, cooldown: 1.1, speed: 4.4, reach: 0.75, maxLength: 1.7, height: 0.62 },
    /** A press this long before the action becomes possible still counts. */
    actionBuffer: 0.16,
    /** Tearing loose from the inspector. */
    breakFree: { uses: 1, cost: 30, speed: 4.5 },
  },

  /** How both the player and the inspector are slowed by people. */
  runner: {
    /** Wading: each person pressing from ahead multiplies speed, down to a floor. */
    crowdDrag: { perPerson: 0.37, floor: 0.2, whenSqueezing: 0.6 },
    /** Anti-stuck: when blocked, a runner slims down and pushes harder. */
    squeeze: { delay: 0.45, buildTime: 1.6, releaseTime: 0.4, minRadius: 0.17, massBoost: 3.5 },
  },

  inspector: {
    /** Behind the player at the start. */
    startGap: 4,
    /** He whistles, then runs. */
    startDelay: 0.6,
    speed: 3.4,
    /** Lower than the player's: sharp turns gain ground. */
    acceleration: 7,
    radius: 0.27,
    mass: 85,
    /** Centre-to-centre distance at which he reaches out, and at which the player slips away. */
    grabReach: 0.85,
    holdReach: 1.35,
    /** From the first touch to being caught. */
    grabTime: 0.9,
    /** Share of normal speed left to a player who is being held. */
    heldSpeed: 0.3,
    recoverTime: 2,
    slipTime: 0.5,
    /** He updates his route this often, which is also how late he notices a change of direction. */
    repath: 0.25,
    /**
     * Extra route cost, in metres, for each person in the way. Low: he ploughs into people and is
     * slowed, which is what makes the crowd useful. Near 1 he threads every gap at full speed.
     */
    crowdCost: 0.1,
    lookAhead: 2.6,
    /** Close by, he runs to where the player will be this many seconds from now. */
    anticipation: 0.18,
  },

  crowd: {
    /** Latecomers head for one of this many nearer doors. */
    latecomerDoors: 5,
    /** The train arrives empty. This is how many people settle around each door before it is full. */
    capacityPerDoor: [12, 12, 12, 12, 12, 12, 12, 12, 12],
    /** Share of boarders who stop right inside the doors instead of moving down the car. */
    doorHuggers: 0.65,
    acceleration: 7,
    staggerFriction: 3.2,
    avoidRange: 1.25,
    avoidStrength: 1.1,
    /** Standing passengers brace themselves, so they are harder to move. */
    bracedMassFactor: 1.5,
    /** Extra weight passengers carry against the player and inspector. Lower = easier to push through. */
    resistance: 5,
    /** Extra weight behind boarders once they are in the doorway. */
    surge: 3,
    solverIterations: 3,
    maxCorrection: 0.06,
    /** People with quick feet step aside for someone running at them. */
    flinch: {
      range: 1.5, runnerSpeed: 2.8, minMaxSpeed: 1.7, speed: 0.9,
      /** Everyone yields to a runner who has been squeezing this hard (0..1) against them. */
      pressedAt: 0.3, pressedSpeed: 1.3,
    },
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
    third: {
      /** Boom, relative to the player's feet. Portrait screens blend towards the second set. */
      landscape: { height: 4, behind: 5.5, fov: 62, ahead: 1.8 },
      portrait: { height: 5.4, behind: 5.6, fov: 72, ahead: 1.6 },
      /** While the inspector is close, pull back to keep him in the picture. */
      chaseZoom: 1.22,
      chaseZoomRange: 7,
      followRate: 11,
      zoomRate: 3,
      /** Up and down look, in radians of boom elevation. */
      minElevation: 0.36,
      maxElevation: 1.15,
      pitchScale: 0.6,
      /** Distance kept from the vault and the track walls. */
      margin: 0.35,
      /** With the player aboard or the camera over the tracks, the train is cut open at this height. */
      cutaway: 1.02,
      /** Touch: how fast the camera swings behind the player, rad/s, and its rest after a swipe. */
      autoTurn: 1.0,
      autoTurnRest: 1.2,
    },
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

  ui: {
    resultDelay: 1.1,
    barkTime: 1.5,
    /** The screen edge reddens and the pulse quickens inside this distance to the inspector. */
    dangerRange: 7,
  },
} as const;

export type PhaseName = keyof typeof CONFIG.train.phases;
