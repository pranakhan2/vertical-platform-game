# CLAUDE.md

Sproing! — endless cozy vertical platformer (Vite + TypeScript strict + Three.js).
Design: `docs/GAME_DESIGN.md`. Overview and extension guides: `README.md`.

## Commands

- `npm run dev` — dev server (http://localhost:5173)
- `npm run build` — `tsc --noEmit` + Vite production build (must pass)
- `npm test` — Vitest unit tests in `tests/` (must pass)
- Headless check: Playwright is installed globally (`require('playwright')`); drive the
  game via `window.__game` (see `src/core/DebugApi.ts`). Software WebGL may need
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.

## Conventions

- Every file starts with a header comment (purpose + how it fits); every export has a
  doc comment; explain the *why* of non-obvious maths.
- Gameplay numbers live in `src/config/tuning.ts` (with units). No magic numbers in logic.
- Ownership: `src/biomes` (biomes team), `src/character` (characters team),
  `src/meta` + `src/ui` + `src/audio` (meta/UI/audio team); everything else is core.
  Extend via registries and contracts; don't edit another team's folder.
- Cross-module communication goes through the typed `EventBus` (`src/core/events.ts`)
  and `GameServices` (`src/core/services.ts`). Changing an existing event payload or
  contract interface is a breaking change — coordinate.
- Pure logic (generator, physics maths, combo, save, wallet) stays three.js-free and
  unit-tested.
- No asset files, no network fonts/CDNs: procedural geometry, system font stack,
  synthesised audio.
- Build models with `ModelBuilder` and call `mergeStatic()`; dispose everything you create.
- Randomness in content uses the seeded `Rng`, never `Math.random()` (except cosmetic
  FX and the run seed).
- Save format changes: additive fields just get defaults; otherwise bump
  `SAVE_VERSION` and add a migration in `src/core/SaveData.ts` (+ test).
