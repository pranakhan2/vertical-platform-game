# Sproing!

An endless, cozy vertical platformer starring a very cute monster. Pull back like a
slingshot to jump,
land near the centre of platforms for Perfect combos, collect coins and stars, and
climb through biome after biome. There is no game over: miss a jump and a bubble
floats you back to the last checkpoint.

The design source of truth is [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md).

Tech: Vite + TypeScript (strict) + Three.js. All geometry is procedural, all UI is an
HTML/CSS overlay, sound is synthesised. There are no asset files.

## Running

```bash
npm install
npm run dev        # dev server at http://localhost:5173
npm run build      # typecheck (tsc) + production build into dist/
npm run preview    # serve the production build
npm test           # unit tests (Vitest)
```

## Play-test build

Every push to `main` is tested, built and published to GitHub Pages by
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

**https://pranakhan2.github.io/vertical-platform-game/**

One-time setup: repository *Settings → Pages → Source → GitHub Actions*.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Aim & jump | Slingshot: press anywhere and pull **back**, away from where you want to go; the monster launches the **opposite** way (pull down-left → jump up-right). Pull length = power; release to jump | Hold ←/→ (A/D) to tilt, hold Space (W/↑) to charge, release to jump |
| Cancel a jump | Drag upward past where you pressed before releasing | — |
| Pause | ❚❚ button | Esc / P |

While aiming, a dashed path (white with a dark outline, so it reads on every biome)
previews the start of the jump; nothing is drawn under your finger. Toggle it with the
*Aim path* setting. In the air there is no steering. Leaving
one side of the column wraps to the other.

## Project layout

```
src/
  main.ts                  bootstrap: registries → services → Game → meta/ui/audio installers
  config/tuning.ts         EVERY gameplay constant (units + comments)
  core/                    engine & contracts (owned by core)
    Game.ts                loop + state machine (title/playing/rescue/paused), wires systems
    events.ts              typed event catalogue  ← contract for meta/UI/audio
    services.ts            GameServices / GameControls / HudSnapshot  ← contract for installers
    EventBus.ts Registry.ts Rng.ts math.ts types.ts
    Input.ts               slingshot drag + keyboard → aim state + launch requests
    SaveData.ts            versioned localStorage save + migrations
    CameraRig.ts GameRenderer.ts (lights, sky, fog, shadows, framing)
    DebugApi.ts            window.__game test hook
  player/                  JumpPhysics (shared launch maths), PlayerController, Combo
  world/                   LevelGenerator, World (spawn/despawn), PlatformEntity, Collectibles,
                           Riser, BubbleRescue, BiomeDirector (biome blending)
    platforms/             platform types: contracts, behaviours, registry, default skin
  render/                  shared look helpers: toon materials, geometry, ModelBuilder, fade
  fx/                      Particles, TrajectoryPreview, ColumnFrame
  biomes/      (team A)    BiomeDefinition contract, registry, beach/ (reference), construction/, city/, forest/, sky/, common/ (shared helpers)
  character/   (team B)    Character/Costume contracts, registries, MonsterRig, content
  meta/        (team C)    Wallet, Shop, quests/achievements/stats trackers
  ui/          (team C)    HUD, title, pause, summary, notifications, pull-back hint, CSS
  audio/       (team C)    AudioBus contract + tiny Web Audio synth, event → cue mapping,
                           generative funk music (music/: moods, patterns, composer, player)
tests/                     Vitest unit tests for pure logic
docs/GAME_DESIGN.md        design document
```

**Ownership rule:** each team edits only its own folder. The core talks to those
folders only through the contracts below; they talk to the core through events,
`GameServices`, and registries.

## Extending the game

### Add a biome (team A)

1. Copy `src/biomes/beach/` to `src/biomes/<id>/` and edit:
   - `palette.ts` — sky gradient (`skyTop`/`skyBottom`), fog, sun & hemisphere light, UI accent.
   - `background.ts` — `createBackground(ctx)` returns `{ root, update(view), dispose() }`.
     Lay content out relative to `ctx.stageStartY` / `ctx.stageLength`; use `ctx.rng`
     for randomness. Real 3D depth gives parallax for free (far = slower).
   - `platformSkins.ts` — `createPlatformSkin({ spec, rng })` returns a skin or `null`
     to use the default. Build with the top surface at local y = 0.
   - `riser.ts` — `createRiser(ctx)` returns `{ root, update(surfaceY, view), dispose() }`.
   - optional `platformWeights` (e.g. `{ bouncy: 2 }`) and `ambient` particles.
2. Register it in `src/biomes/index.ts` (array order = stage order).

The core blends palettes over `BIOMES.BLEND_DISTANCE` metres at stage boundaries,
cross-fades backgrounds, skins each platform by its stage's biome, swaps riser
visuals and disposes everything. Contract: `src/biomes/types.ts`.

Tips: build meshes with `ModelBuilder` (`src/render/ModelBuilder.ts`) and finish with
`builder.mergeStatic()` to collapse static parts into a couple of draw calls (flag
animated parts with `userData.keepSeparate = true` first). Use `toonMaterial` for
the shared soft cel-shaded look. Never share materials between platform instances
(they're faded individually).

### Add a character or costume (team B)

- Character: `src/character/characters/<id>.ts` exporting a `CharacterDefinition`
  (`look` colours/shape — `bodyShape` round/cube/pear, `eyeCount` 1|2, ears, horns,
  antenna, `tail`/`tailStyle`, `mouthStyle`, `bodyOpacity` — optional `decorate(ctx)` for
  unique parts, `priceStars`). Register in `src/character/index.ts`.
- Costume: `src/character/costumes/<id>.ts` exporting a `CostumeDefinition` with a
  `slot` (`head` | `face` | `back` | `skin`), `priceCoins` and `build(ctx)`. Attach
  meshes to `ctx.anchors.head/face/back/body` (they squash with the body), or recolour
  `ctx.materials` for skins. Never hard-code the body size: use `ctx.surface`
  (`BodySurface`: points, normals and conforming patches/bands on the real body shape)
  and `ctx.face` (actual eye/mouth positions — some monsters have one eye). Return
  `{ update(dt, motion) }` to animate (see `tinyCape.ts`, `balloon.ts`; `springs.ts` has a
  reusable `jiggleAnimator`). Register in `src/character/index.ts`.
- Build order: skins → the character's `decorate` → other costumes, so decorations can
  derive colours from re-skinned materials.
- `tests/characters.test.ts` builds every costume on every character.
- Menus: `MonsterPreview` (`src/character/MonsterPreview.ts`) renders a rotating
  monster into a canvas (one WebGL context; `snapshot()` makes item thumbnails).

### Add a platform type (core)

1. Implement `PlatformBehaviour` (`src/world/platforms/behaviours.ts`, extend
   `BaseBehaviour`): offsets, `solid`, `visual` state, `onLand`/`onLeave`.
2. Register a `PlatformTypeDefinition` in `src/world/platforms/registry.ts` with
   generator hints (weights, width range, `requiresWaiting`, `isHazard`, ...).
3. Optionally add looks: `defaultSkin.ts` and/or biome skins keyed by the new id.

The generator picks it up from the registry and keeps its reachability guarantees.

### Meta-game, UI, audio (team C)

`installMeta`, `installUi` and `installAudio` (in each folder's `index.ts`) receive
`GameServices` (`src/core/services.ts`): the typed `events` bus, the `save` store, the
`input`, `game` controls (`startRun`, `pause`, `resume`, `cashOut`, `goToTitle`,
`hud()`, `projectToScreen()`), the content `registries` and the `uiRoot` overlay.
Everything is event-driven; see `src/core/events.ts` for the full catalogue
(`jump`, `land`, `perfect`, `comboChanged`, `coinCollected`, `starCollected`,
`checkpointReached`, `stageCleared`, `stageEntered`, `biomeChanged`,
`rescueStarted`, `rescued`, `heightChanged`, `newBest`, `runStarted`, `cashedOut`,
`walletChanged`, `purchase`, `equipChanged`, ...). Persist new data as typed fields in
`SaveData` (additive fields need no migration) or under `save.data.extensions[<module>]`.

## Debug / automation hook

`window.__game` (see `src/core/DebugApi.ts`): `getState()`, `startRun(seed?)`,
`jump(angleDeg, power)`, `swipe(dxPx, dyPx)` (finger drag; launch goes the opposite way), `jumpToNext()`, `platforms()`,
`teleportToHeight(m)`, `triggerRescue()`, `setPaused(b)`, `cashOut()`,
`setManualStepping(b)` + `step(seconds)`, `setTimeScale(x)`, `renderInfo()`,
`sceneStats()`, `resetSave()`, `events`.
