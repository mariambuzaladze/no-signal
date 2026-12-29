# No Signal

Third-person arcade chase in the Tbilisi metro. An inspector is after you on the platform at Varketili. **When the train doors close, be on the opposite side of them from him.**

| When the doors close | Result |
| --- | --- |
| You aboard, he is on the platform | Win |
| He is aboard, you got off again (or feinted through a door) | Win |
| He is aboard, you never boarded | Loss |
| Both aboard (any car), or both on the platform | Loss |
| He holds you for 0.9 s at any time before that | Loss at once |

WASD move, mouse camera, Shift sprint, Space barge / vault / break free, V first or third person, 1-3 platform, R restart, Esc pause. On a phone: joystick and one button.

See `CREDITS.md` for the references behind the station and train.

    npm install
    npm run dev        # http://localhost:5173
    npm run dev:lan    # same, reachable from a phone on your Wi-Fi
    npm test           # gameplay rules
    npm run balance    # how scripted players fare on each platform
    npm run build      # type-check and production build into dist/

## Layout

- `src/config.ts`: every tuning value.
- `src/world/World.ts`: the simulation (player, inspector, crowd, train, collision, journey). No Three.js, DOM or audio, so it runs headless in tests.
- `src/journey/Journey.ts`: the door rule and every outcome.
- `src/player/Runner.ts`: movement shared by the player and the inspector, so the crowd slows both alike.
- `src/inspector/`: his states (`Inspector.ts`) and route finding (`Navigator.ts`).
- `src/crowd/arrangements.ts`: the three platforms: who stands where, and the obstacles.
- `src/core/Game.ts`: connects the simulation to rendering, input, audio and UI.
- `*View.ts`, `CameraRig.ts`: rendering only; they read the simulation and never change it.
- `src/world/StationView.ts`: the platform hall. `AccessView.ts`: escalators and ticket hall (scenery). `PolishedFloor.ts`: floor with optional reflections (off on touch devices and slow machines).
- `src/input/Controls.ts`: device-independent intent, written by `DesktopInput` and `TouchInput`.
- `src/ui/i18n.ts`: all text, Georgian and English.

## Adding a character

1. Add an archetype in `src/crowd/archetypes.ts` (weight, speed, size, clothing).
2. If they act differently, add a `Behaviour` in `src/crowd/behaviours.ts`.
3. Spawn them in `Crowd.reset`.

A custom model needs one more step: a separate view next to `CrowdView`, which draws the anonymous crowd with instancing.
