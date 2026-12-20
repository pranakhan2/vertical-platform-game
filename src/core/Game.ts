/**
 * Game — the main loop and state machine, wiring every system together.
 *
 * States (see GameStateName): title → playing ⇄ rescue, and playing/rescue ⇄ paused.
 *
 * Loop: a fixed-timestep simulation (ENGINE.FIXED_DT) driven by
 * requestAnimationFrame, plus a per-frame render pass for animation/FX.
 * Simulation order each step:
 *   world (platform behaviours) → player physics → landings/combo/checkpoints
 *   → pickups → riser → rescue triggers → height/stage tracking → camera.
 *
 * The Game emits events (core/events.ts) for everything notable; meta, UI and
 * audio react to those and never reach into the Game's internals. The Game
 * itself never touches the wallet: coins/stars are banked by the meta Wallet
 * listening to `coinCollected`, `starCollected` and `stageCleared`.
 */
import { COMBO, ENGINE, PLAYER, RESCUE, REWARDS, RISER, WORLD } from '../config/tuning';
import { damp } from './math';
import { biomeForStage, biomes } from '../biomes/registry';
import { characters, costumes, createMonster } from '../character';
import type { MonsterAvatar, MonsterMotionState } from '../character/types';
import { ColumnFrame } from '../fx/ColumnFrame';
import { Particles } from '../fx/Particles';
import { PullIndicator } from '../fx/PullIndicator';
import { TrajectoryPreview } from '../fx/TrajectoryPreview';
import { classifyLanding, ComboTracker } from '../player/Combo';
import { PlayerController, type LandingInfo, type PlayerStepResult } from '../player/PlayerController';
import { BiomeDirector } from '../world/BiomeDirector';
import { BubbleRescue } from '../world/BubbleRescue';
import { loopIndexForStage, stageIndexAt } from '../world/LevelGenerator';
import type { PlatformEntity } from '../world/PlatformEntity';
import { platformTypes } from '../world/platforms/registry';
import { Riser } from '../world/Riser';
import { World } from '../world/World';
import { CameraRig } from './CameraRig';
import type { EventBus } from './EventBus';
import type { GameEvents, RescueCause } from './events';
import { GameRenderer } from './GameRenderer';
import type { Input } from './Input';
import { randomSeed } from './Rng';
import type { SaveStore } from './SaveData';
import type { GameControls, GameRegistries, HudSnapshot } from './services';
import type { BiomeId, GameStateName } from './types';

/** Where the player would be sent back to on a rescue. */
interface CheckpointRef {
  id: number;
  x: number;
  y: number;
}

/** Per-run bookkeeping, reset by `startRun`. */
interface RunState {
  seed: number;
  coins: number;
  stars: number;
  best: number;
  stagesCleared: number;
  starsByStage: Map<number, number>;
  bubbledStages: Set<number>;
  reachedCheckpoints: Set<number>;
  checkpoint: CheckpointRef;
  stage: number;
  highestStageEntered: number;
  biomeId: BiomeId | null;
  lastWholeMetre: number;
  previousBest: number;
  newBestEmitted: boolean;
}

/** How quickly (1/s) the riser recedes during a Bubble Rescue. */
const RISER_RECEDE_RATE = 3;
/** Height (m) of the monster's body centre above its feet, for pickups and FX. */
const BODY_CENTRE = PLAYER.BODY_HEIGHT / 2;

export class Game implements GameControls {
  readonly renderer: GameRenderer;
  readonly camera = new CameraRig();
  readonly player = new PlayerController();
  readonly combo = new ComboTracker();
  readonly particles = new Particles();
  readonly registries: GameRegistries = { biomes, characters, costumes, platformTypes };

  private stateName: GameStateName = 'title';
  private pausedFrom: GameStateName = 'playing';
  private world!: World;
  private director!: BiomeDirector;
  private riser = new Riser(-10);
  private avatar: MonsterAvatar;
  private readonly preview = new TrajectoryPreview();
  /** Screen-space slingshot band drawn from the pull's start to the finger. */
  private readonly pullIndicator = new PullIndicator();
  private readonly columnFrame = new ColumnFrame();
  private rescue: BubbleRescue | null = null;
  private rescuePopped = false;
  private run!: RunState;

  /** Seconds of simulated time. */
  private simTime = 0;
  private accumulator = 0;
  private lastFrame = 0;
  private saveTimer = 0;
  private wasAiming = false;
  private rafHandle = 0;
  /** When true the RAF loop renders but does not simulate (debug `step()` drives time). */
  manualStepping = false;
  /** Simulation speed multiplier (debug). */
  timeScale = 1;

  constructor(
    container: HTMLElement,
    readonly events: EventBus<GameEvents>,
    readonly save: SaveStore,
    readonly input: Input,
  ) {
    this.renderer = new GameRenderer(container);
    // Appended after the canvas and before main.ts adds the UI root, so the
    // band draws over the game but under menus and the HUD.
    container.appendChild(this.pullIndicator.element);
    const scene = this.renderer.scene;
    scene.add(this.particles.object, this.preview.object, this.columnFrame.object);
    this.particles.setViewport(this.renderer.cssSize.height, this.renderer.camera.fov);

    this.avatar = this.buildAvatar();
    this.createWorld(randomSeed());
    this.input.enabled = false;
    this.input.onPauseKey = () => (this.state === 'paused' ? this.resume() : this.pause());

    events.on('equipChanged', () => this.rebuildAvatar());
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
  }

  /* ---------------------------------------------------------------------- */
  /* GameControls                                                           */
  /* ---------------------------------------------------------------------- */

  get state(): GameStateName {
    return this.stateName;
  }

  startRun(seed?: number): void {
    // Reuse the title-screen world when possible (it already shows the start).
    if (seed !== undefined || this.run.reachedCheckpoints.size > 1 || this.player.y > 0.5) {
      this.createWorld(seed ?? randomSeed());
    }
    this.input.cancel();
    this.input.enabled = true;
    this.setState('playing');
    this.events.emit('runStarted', { seed: this.run.seed, characterId: this.save.data.selectedCharacter });
    this.trackStage(true);
  }

  pause(): void {
    if (this.state !== 'playing' && this.state !== 'rescue') return;
    this.pausedFrom = this.state;
    this.input.cancel();
    this.input.enabled = false;
    this.setState('paused');
    this.events.emit('paused', {});
    this.save.flush();
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.input.enabled = true;
    this.lastFrame = performance.now();
    this.setState(this.pausedFrom);
    this.events.emit('resumed', {});
  }

  cashOut(): void {
    if (this.state === 'title') return;
    this.events.emit('cashedOut', {
      height: Math.floor(this.run.best),
      coinsThisRun: this.run.coins,
      starsThisRun: this.run.stars,
      stagesCleared: this.run.stagesCleared,
    });
    this.save.flush();
    this.goToTitle();
  }

  goToTitle(): void {
    this.input.cancel();
    this.input.enabled = false;
    this.rescue = null;
    this.createWorld(randomSeed());
    this.setState('title');
  }

  hud(): HudSnapshot {
    const height = Math.max(0, this.player.y);
    const stage = this.run.stage;
    const biome = biomeForStage(stage);
    return {
      state: this.state,
      height,
      runBest: this.run.best,
      allTimeBest: this.save.data.bestHeight,
      stageIndex: stage,
      loopIndex: loopIndexForStage(stage, Math.max(1, biomes.size)),
      biomeId: biome.id,
      biomeName: biome.displayName,
      toSummit: Math.max(0, (stage + 1) * WORLD.STAGE_LENGTH - height),
      combo: this.combo.streak,
      multiplier: this.combo.multiplier,
      comboTimeFraction: this.combo.streak > 0 ? this.combo.timeLeft / COMBO.TIMEOUT : 0,
      coinsThisRun: this.run.coins,
      starsThisRun: this.run.stars,
      riserGap: this.player.y - this.riser.y,
    };
  }

  projectToScreen(x: number, y: number, z = 0): { x: number; y: number; visible: boolean } {
    return this.renderer.projectToScreen(x, y, z);
  }

  /* ---------------------------------------------------------------------- */
  /* Loop                                                                   */
  /* ---------------------------------------------------------------------- */

  /** Starts the requestAnimationFrame loop. */
  start(): void {
    this.lastFrame = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - this.lastFrame) / 1000, ENGINE.MAX_FRAME_DT);
      this.lastFrame = now;
      if (!this.manualStepping && !document.hidden) this.advance(dt * this.timeScale);
      this.renderFrame(this.state === 'paused' ? 0 : dt);
      this.rafHandle = requestAnimationFrame(frame);
    };
    this.rafHandle = requestAnimationFrame(frame);
  }

  /** Runs whole fixed steps covering `seconds` of simulation. */
  advance(seconds: number): void {
    this.accumulator += seconds;
    while (this.accumulator >= ENGINE.FIXED_DT) {
      this.simulate(ENGINE.FIXED_DT);
      this.accumulator -= ENGINE.FIXED_DT;
    }
  }

  /** One fixed simulation step. */
  private simulate(dt: number): void {
    if (this.state === 'paused') return;
    this.simTime += dt;
    this.world.update(dt);
    if (this.state === 'playing') this.stepPlaying(dt);
    else if (this.state === 'rescue') this.stepRescue(dt);
    else this.player.step(dt, this.world, null); // title: just stand on the start platform

    const mode = this.state === 'rescue' ? 'rescue' : 'follow';
    this.camera.update(dt, this.player.x, this.player.y, this.player.vy, mode);
    const view = this.renderer.view;
    const low = Math.min(this.camera.bottom(view.height), this.run.checkpoint.y) - WORLD.DESPAWN_BEHIND;
    this.world.updateWindow(low, this.camera.top(view.height));

    this.saveTimer += dt;
    if (this.saveTimer >= ENGINE.SAVE_INTERVAL) {
      this.saveTimer = 0;
      this.save.flush();
    }
  }

  private stepPlaying(dt: number): void {
    const result = this.player.step(dt, this.world, this.input.consumeLaunch());
    this.handlePlayerStep(result);
    this.handleBrokenPlatforms();
    this.collectPickups();
    if (this.combo.update(dt)) this.emitCombo('timeout');

    const ground = this.groundPlatform();
    this.riser.update({
      dt,
      playerY: this.player.y,
      screenBottomY: this.camera.bottom(this.renderer.view.height),
      onCheckpoint: ground?.spec.isCheckpoint ?? false,
      loopIndex: loopIndexForStage(this.run.stage, Math.max(1, biomes.size)),
    });
    if (this.riser.isTouching(this.player.y)) this.startRescue('riser');
    else if (this.player.y < this.camera.bottom(this.renderer.view.height) - RESCUE.FALL_OUT_MARGIN) this.startRescue('fell');

    this.trackHeight();
    this.trackStage(false);
  }

  private handlePlayerStep(result: PlayerStepResult): void {
    if (result.landing) this.handleLanding(result.landing);
    if (result.jump) {
      const jump = result.jump;
      this.events.emit('jump', {
        x: jump.x,
        y: jump.y,
        angle: jump.angle,
        power: jump.power,
        fromPlatformType: jump.fromPlatformType,
        bounced: jump.bounced,
      });
      this.avatar.onJump(jump.power);
      this.particles.burst('jumpPuff', jump.x, jump.y + 0.05);
    }
  }

  private handleLanding(landing: LandingInfo): void {
    const platform = landing.platform;
    const quality = classifyLanding(landing.offset, platform.halfWidth);
    this.events.emit('land', {
      quality,
      platformType: platform.spec.typeId,
      platformId: platform.spec.id,
      x: this.player.x,
      y: this.player.y,
      impactSpeed: landing.impactSpeed,
      isNewPlatform: landing.isNewPlatform,
    });
    this.avatar.onLand(landing.impactSpeed);
    this.particles.burst('land', this.player.x, this.player.y + 0.05, 0.4, Math.min(1.5, 0.5 + landing.impactSpeed / 12));

    const update = this.combo.onLanding(quality, landing.isNewPlatform);
    if (update.perfect) {
      const multiplier = this.combo.multiplier;
      this.events.emit('perfect', { combo: this.combo.streak, multiplier, x: this.player.x, y: this.player.y });
      this.awardCoins(COMBO.PERFECT_COINS * multiplier, 'perfect', this.player.x, this.player.y + 1.1);
      this.particles.burst('perfect', this.player.x, this.player.y + 0.3);
      this.avatar.showExpression('joy', 0.6);
    } else if (landing.isNewPlatform) {
      this.avatar.showExpression('happy', 0.4);
    }
    if (update.changed) this.emitCombo(update.perfect ? 'perfect' : 'miss');
    if (platform.spec.isCheckpoint) this.reachCheckpoint(platform);
  }

  private reachCheckpoint(platform: PlatformEntity): void {
    const spec = platform.spec;
    if (this.run.reachedCheckpoints.has(spec.id)) return;
    this.run.reachedCheckpoints.add(spec.id);
    if (spec.y >= this.run.checkpoint.y) this.run.checkpoint = { id: spec.id, x: spec.x, y: spec.y };
    this.events.emit('checkpointReached', { checkpointId: spec.id, y: spec.y, isSummit: spec.isSummit, stageIndex: spec.stageIndex });
    this.particles.burst('confetti', platform.x, platform.y + 0.4, 0.4, spec.isSummit ? 2 : 1);
    if (spec.isSummit) this.clearStage(spec.stageIndex);
  }

  private clearStage(stageIndex: number): void {
    const generated = this.world.starsInStage(stageIndex);
    const collected = this.run.starsByStage.get(stageIndex) ?? 0;
    const breakdown = {
      reached: true,
      allStars: collected >= generated,
      noBubble: !this.run.bubbledStages.has(stageIndex),
    };
    const stars = Number(breakdown.reached) + Number(breakdown.allStars) + Number(breakdown.noBubble);
    const bonusCoins = REWARDS.SUMMIT_BASE_COINS + REWARDS.SUMMIT_COINS_PER_STAR * stars;
    this.run.stagesCleared += 1;
    this.run.stars += stars;
    this.awardCoins(bonusCoins, 'summit', this.player.x, this.player.y + 1.5);
    this.events.emit('stageCleared', { stageIndex, biomeId: biomeForStage(stageIndex).id, stars, breakdown, bonusCoins });
    // The monster celebrates the Summit (arms up, little hops).
    this.avatar.showExpression('cheer', 1.6);
  }

  private handleBrokenPlatforms(): void {
    for (const platform of this.world.activePlatforms) {
      if (!platform.behaviour.consumeBrokeFlag()) continue;
      this.particles.burst('crumbs', platform.x, platform.y - 0.2);
      this.events.emit('platformBroke', { platformId: platform.spec.id, platformType: platform.spec.typeId, x: platform.x, y: platform.y });
    }
  }

  private collectPickups(): void {
    const picked = this.world.collectNear(this.player.x, this.player.y + BODY_CENTRE, PLAYER.PICKUP_RADIUS);
    for (const pickup of picked) {
      const position = this.world.pickupPosition(pickup.id) ?? { x: this.player.x, y: this.player.y };
      if (pickup.kind === 'coin') {
        this.awardCoins(REWARDS.COIN_VALUE * this.combo.multiplier, 'pickup', position.x, position.y);
        this.particles.burst('coin', position.x, position.y);
      } else {
        this.run.stars += 1;
        this.run.starsByStage.set(pickup.stageIndex, (this.run.starsByStage.get(pickup.stageIndex) ?? 0) + 1);
        this.events.emit('starCollected', { stageIndex: pickup.stageIndex, x: position.x, y: position.y, z: 0 });
        this.particles.burst('star', position.x, position.y);
      }
    }
  }

  private awardCoins(amount: number, source: GameEvents['coinCollected']['source'], x: number, y: number): void {
    this.run.coins += amount;
    this.events.emit('coinCollected', { amount, source, x, y, z: 0 });
  }

  private emitCombo(reason: GameEvents['comboChanged']['reason']): void {
    this.events.emit('comboChanged', { combo: this.combo.streak, multiplier: this.combo.multiplier, reason });
  }

  /* ---------------------------------------------------------------------- */
  /* Rescue                                                                 */
  /* ---------------------------------------------------------------------- */

  /** Starts a Bubble Rescue (also used by the debug API). */
  startRescue(cause: RescueCause): void {
    if (this.state !== 'playing') return;
    const checkpoint = this.world.getPlatform(this.run.checkpoint.id);
    const to = checkpoint ? { x: checkpoint.x, y: checkpoint.y } : { x: this.run.checkpoint.x, y: this.run.checkpoint.y };
    this.rescue = new BubbleRescue(cause, { x: this.player.x, y: this.player.y }, to);
    this.rescuePopped = false;
    this.input.cancel();
    if (this.combo.reset()) this.emitCombo('rescue');
    this.run.bubbledStages.add(this.run.stage);
    this.events.emit('rescueStarted', { cause, fromY: this.player.y, toY: to.y });
    this.setState('rescue');
  }

  private stepRescue(dt: number): void {
    const rescue = this.rescue;
    if (!rescue) return;
    const phase = rescue.update(dt);
    this.player.placeInAir(rescue.position.x, rescue.position.y);
    // The riser recedes while the bubble floats, so it never sits above the checkpoint.
    const riserTarget = rescue.to.y - RISER.RESET_GAP;
    this.riser.y += (riserTarget - this.riser.y) * damp(RISER_RECEDE_RATE, dt);
    if (phase === 'pop' && !this.rescuePopped) {
      this.rescuePopped = true;
      this.particles.burst('bubblePop', rescue.position.x, rescue.position.y + BODY_CENTRE);
    }
    if (phase !== 'done') return;
    const checkpoint = this.world.getPlatform(this.run.checkpoint.id);
    if (checkpoint) this.player.placeOn(checkpoint);
    else this.player.placeInAir(rescue.to.x, rescue.to.y + 0.5);
    this.riser.resetBelow(rescue.to.y);
    this.rescue = null;
    this.events.emit('rescued', { cause: rescue.cause, fromY: rescue.from.y, toY: rescue.to.y });
    this.input.cancel();
    this.setState('playing');
  }

  /* ---------------------------------------------------------------------- */
  /* Tracking                                                               */
  /* ---------------------------------------------------------------------- */

  private trackHeight(): void {
    const height = Math.max(0, this.player.y);
    if (height > this.run.best) this.run.best = height;
    const whole = Math.floor(height);
    if (whole !== this.run.lastWholeMetre) {
      this.run.lastWholeMetre = whole;
      const best = Math.max(this.save.data.bestHeight, Math.floor(this.run.best));
      if (best > this.save.data.bestHeight) this.save.update((d) => (d.bestHeight = best));
      this.events.emit('heightChanged', { height: whole, best });
      if (!this.run.newBestEmitted && this.run.previousBest > 0 && whole > this.run.previousBest) {
        this.run.newBestEmitted = true;
        this.events.emit('newBest', { height: whole, previousBest: this.run.previousBest });
      }
    }
  }

  /**
   * Updates the current stage from the feet height; emits stageEntered /
   * biomeChanged the first time a stage is entered. Only evaluated while
   * standing, so arcing briefly over a boundary doesn't count, and a Summit
   * platform (exactly at the boundary) still counts as the stage it completes.
   */
  private trackStage(force: boolean): void {
    if (!force && !this.player.grounded) return;
    const stage = stageIndexAt(Math.max(0, this.player.y - 0.01));
    if (!force && stage === this.run.stage) return;
    this.run.stage = stage;
    this.director.setRiserStage(stage);
    if (!force && stage <= this.run.highestStageEntered) return;
    this.run.highestStageEntered = Math.max(this.run.highestStageEntered, stage);
    const biome = biomeForStage(stage);
    const loopIndex = loopIndexForStage(stage, Math.max(1, biomes.size));
    this.events.emit('stageEntered', { stageIndex: stage, biomeId: biome.id, loopIndex });
    if (biome.id !== this.run.biomeId || force) {
      const from = force ? null : this.run.biomeId;
      this.run.biomeId = biome.id;
      this.events.emit('biomeChanged', { from, to: biome.id, stageIndex: stage, loopIndex });
    }
  }

  /* ---------------------------------------------------------------------- */
  /* World & avatar lifecycle                                               */
  /* ---------------------------------------------------------------------- */

  /** (Re)creates the level for a seed and puts the monster on the start platform. */
  private createWorld(seed: number): void {
    this.world?.dispose();
    this.director?.dispose();
    this.director = new BiomeDirector(this.renderer.camera, this.particles, seed);
    const director = this.director;
    this.world = new World(
      seed,
      director.biomeCount,
      (stage) => director.weightsForStage(stage),
      (spec, rng) => director.skinFor(spec, rng),
    );
    this.renderer.scene.add(this.world.root, director.root);
    this.world.updateWindow(-WORLD.DESPAWN_BEHIND, WORLD.MIN_VIEW_HEIGHT);
    const start = this.world.getPlatform(1)!;
    this.player.placeOn(start);
    this.camera.snapTo(this.player.x, this.player.y);
    this.riser = new Riser(start.y);
    this.riser.resetBelow(start.y);
    this.combo.reset();
    this.rescue = null;
    director.setRiserStage(0);
    this.run = {
      seed,
      coins: 0,
      stars: 0,
      best: 0,
      stagesCleared: 0,
      starsByStage: new Map(),
      bubbledStages: new Set(),
      reachedCheckpoints: new Set([start.spec.id]),
      checkpoint: { id: start.spec.id, x: start.x, y: start.y },
      stage: 0,
      highestStageEntered: 0,
      biomeId: null,
      lastWholeMetre: 0,
      previousBest: this.save.data.bestHeight,
      newBestEmitted: false,
    };
  }

  private buildAvatar(): MonsterAvatar {
    const avatar = createMonster(this.save.data.selectedCharacter, this.save.data.equipped);
    avatar.root.scale.setScalar(PLAYER.AVATAR_SCALE);
    this.renderer.scene.add(avatar.root);
    return avatar;
  }

  /** Rebuilds the monster after the selection/costumes changed. */
  rebuildAvatar(): void {
    this.avatar.root.removeFromParent();
    this.avatar.dispose();
    this.avatar = this.buildAvatar();
  }

  private groundPlatform(): PlatformEntity | undefined {
    return this.player.grounded && this.player.groundId !== null ? this.world.getPlatform(this.player.groundId) : undefined;
  }

  /* ---------------------------------------------------------------------- */
  /* Rendering                                                              */
  /* ---------------------------------------------------------------------- */

  /** Per-frame visuals: avatar, aim preview, biome blending, particles, camera. */
  renderFrame(dt: number): void {
    this.input.update(dt);
    const aim = this.input.aim;
    const playing = this.state === 'playing';
    const aiming = playing && aim.active && this.player.grounded;

    if (aiming !== this.wasAiming) {
      if (aiming) this.events.emit('aimStarted', { x: this.player.x, y: this.player.y });
      // Aim ended but we're still standing: no jump came out of it, so it was cancelled.
      else if (this.player.grounded && playing) this.events.emit('aimCancelled', {});
      this.wasAiming = aiming;
    }

    const showAimHelp = aiming && this.save.data.settings.showAimPreview;
    if (showAimHelp && aim.valid) {
      this.preview.show(this.player.x, this.player.y, aim, this.player.jumpMultiplier(this.world), dt);
    } else {
      this.preview.hide();
    }
    // The pull band stays visible (faded) while invalid so players can see
    // they've dragged into the dead zone or the upward "cancel" direction.
    if (showAimHelp && aim.source === 'pointer') {
      this.pullIndicator.show(aim.pull, aim.power, aim.valid);
    } else {
      this.pullIndicator.hide();
    }

    const motion: MonsterMotionState = {
      vx: this.player.vx,
      vy: this.player.vy,
      grounded: this.player.grounded,
      aiming,
      aimAngle: aim.angle,
      aimPower: aim.valid ? aim.power : 0,
      bubble: this.rescue?.bubbleScale ?? 0,
    };
    this.avatar.root.position.set(this.player.x, this.player.y, 0);
    this.avatar.update(dt, motion);

    const view = this.renderer.view;
    this.director.update(
      { dt, time: this.simTime, cameraX: this.camera.x, cameraY: this.camera.y, viewWidth: view.width, viewHeight: view.height },
      this.riser.y,
    );
    this.renderer.applyPalette(this.director.palette);
    this.particles.update(dt, this.camera.x, this.camera.y, view.width, view.height);
    this.columnFrame.update(dt, this.camera.y);
    this.renderer.setCameraFocus(this.camera.x, this.camera.y);
    this.renderer.render();
  }

  private setState(next: GameStateName): void {
    if (next === this.stateName) return;
    const from = this.stateName;
    this.stateName = next;
    this.events.emit('stateChanged', { from, to: next });
  }

  /* ---------------------------------------------------------------------- */
  /* Debug helpers (used by core/DebugApi.ts)                               */
  /* ---------------------------------------------------------------------- */

  /** Read-only access for the debug API. */
  get debug(): {
    world: World;
    riser: Riser;
    run: Readonly<RunState>;
    director: BiomeDirector;
  } {
    return { world: this.world, riser: this.riser, run: this.run, director: this.director };
  }

  /**
   * Moves the monster onto the main-route platform closest to height `metres`
   * and makes the checkpoint below it the active one.
   */
  teleportToHeight(metres: number): void {
    const checkpointY = Math.floor(Math.max(0, metres) / WORLD.CHECKPOINT_SPACING) * WORLD.CHECKPOINT_SPACING;
    this.world.updateWindow(checkpointY - WORLD.DESPAWN_BEHIND, metres + WORLD.MIN_VIEW_HEIGHT);
    let checkpoint: PlatformEntity | undefined;
    let target: PlatformEntity | undefined;
    for (const platform of this.world.activePlatforms) {
      const spec = platform.spec;
      if (spec.isCheckpoint && Math.abs(spec.y - checkpointY) < 1e-6) checkpoint = platform;
      if (spec.isBranch || !platform.solid || spec.y < checkpointY) continue;
      if (!target || Math.abs(spec.y - metres) < Math.abs(target.spec.y - metres)) target = platform;
    }
    if (!target) return;
    if (checkpoint) {
      this.run.reachedCheckpoints.add(checkpoint.spec.id);
      this.run.checkpoint = { id: checkpoint.spec.id, x: checkpoint.x, y: checkpoint.y };
    }
    this.player.placeOn(target);
    this.camera.snapTo(this.player.x, this.player.y);
    this.riser.resetBelow(target.spec.y);
    this.rescue = null;
    if (this.state === 'rescue') this.setState('playing');
    this.trackStage(false);
  }

  /** Re-queries the canvas size. */
  private readonly onResize = (): void => {
    this.renderer.resize();
    this.particles.setViewport(this.renderer.cssSize.height, this.renderer.camera.fov);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.pause();
      this.save.flush();
    } else {
      this.lastFrame = performance.now();
    }
  };

  private readonly onPageHide = (): void => this.save.flush(true);

  /** Stops the loop and frees GPU resources. */
  dispose(): void {
    cancelAnimationFrame(this.rafHandle);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    this.world.dispose();
    this.director.dispose();
    this.avatar.dispose();
    this.preview.dispose();
    this.pullIndicator.dispose();
    this.columnFrame.dispose();
    this.particles.dispose();
    this.renderer.dispose();
  }
}
