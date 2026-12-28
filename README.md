# No Signal

First-person metro game set in Tbilisi. Milestone 1: get aboard at Varketili, the end of Line 1, before the doors close. The train arrives empty; the platform does not.

See `CREDITS.md` for the references behind the station and train.

    npm install
    npm run dev        # http://localhost:5173
    npm run dev:lan    # same, reachable from a phone on your Wi-Fi
    npm test           # gameplay rules
    npm run balance    # how often scripted players board at each door
    npm run build      # type-check and production build into dist/

## Layout

- `src/config.ts`: every tuning value.
- `src/world/World.ts`: the simulation (player, crowd, train, collision, journey). No Three.js, DOM or audio, so it runs headless in tests.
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
