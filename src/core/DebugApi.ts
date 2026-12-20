/**
 * `window.__game` — a debug / automated-test hook.
 *
 * Gives read access to live state and a few helpers so Playwright (or a
 * developer in the console) can play the game deterministically:
 *
 *   __game.getState()              snapshot: state, player, height, stage, biome, wallet, riser...
 *   __game.startRun(seed?)         start a run (optionally with a fixed seed)
 *   __game.jump(angleDeg, power)   queue a jump exactly like a released pull would
 *   __game.swipe(dxPx, dyPx)       queue a jump from a slingshot drag: (dx, dy) is the FINGER's
 *                                  movement in screen pixels (dy > 0 = finger moved down) and the
 *                                  launch goes the OPPOSITE way, e.g. swipe(-80, 160) jumps up-right;
 *                                  an upward drag (dy < 0) cancels and returns valid: false
 *   __game.jumpToNext()            auto-aim at the next platform above; returns the aim or null
 *   __game.teleportToHeight(m)     stand on the main-route platform nearest to m metres
 *   __game.triggerRescue()         force a Bubble Rescue
 *   __game.setPaused(bool)         pause / resume
 *   __game.setManualStepping(bool) stop real-time simulation (rendering continues)
 *   __game.step(seconds)           simulate that many seconds immediately (works in manual mode)
 *   __game.setTimeScale(x)         speed up / slow down real-time simulation
 *   __game.events                  the EventBus (subscribe to anything)
 *
 * Not part of the gameplay contract; safe to extend.
 */
import { PLAYER } from '../config/tuning';
import { wrappedDeltaX } from './math';
import { aimFromSwipe, descendingTimeAtHeight, launchVelocity, type LaunchAim } from '../player/JumpPhysics';
import type { Game } from './Game';
import { biomeForStage } from '../biomes/registry';

/** Finds a launch that lands near `targetX` at height `dy` above the feet. */
export function solveAim(fromX: number, dy: number, targetX: number, speedMultiplier = 1): LaunchAim | null {
  let best: { aim: LaunchAim; cost: number } | null = null;
  for (let power = 0.05; power <= 1.0001; power += 0.01) {
    for (let angle = -PLAYER.MAX_LAUNCH_ANGLE; angle <= PLAYER.MAX_LAUNCH_ANGLE; angle += 1) {
      const velocity = launchVelocity({ angle, power }, speedMultiplier);
      const peak = (velocity.y * velocity.y) / (2 * PLAYER.GRAVITY);
      if (peak < dy + 0.25) continue;
      const t = descendingTimeAtHeight(velocity, dy);
      if (t === null) continue;
      const miss = Math.abs(wrappedDeltaX(fromX + velocity.x * t, targetX));
      // Prefer accurate, then gentle, jumps.
      const cost = miss + power * 0.05;
      if (!best || cost < best.cost) best = { aim: { angle, power }, cost };
    }
  }
  return best && best.cost < 0.5 ? best.aim : null;
}

/** Installs `window.__game`. */
export function installDebugApi(game: Game): void {
  const api = {
    events: game.events,
    getState() {
      const { world, riser, run } = game.debug;
      const hud = game.hud();
      return {
        state: game.state,
        seed: run.seed,
        player: { x: game.player.x, y: game.player.y, vx: game.player.vx, vy: game.player.vy, grounded: game.player.grounded, groundId: game.player.groundId },
        height: hud.height,
        runBest: hud.runBest,
        bestHeight: game.save.data.bestHeight,
        stage: hud.stageIndex,
        loop: hud.loopIndex,
        biome: hud.biomeId,
        biomeName: biomeForStage(hud.stageIndex).displayName,
        combo: hud.combo,
        multiplier: hud.multiplier,
        wallet: { coins: game.save.data.coins, stars: game.save.data.stars },
        run: { coins: run.coins, stars: run.stars, stagesCleared: run.stagesCleared, checkpointY: run.checkpoint.y },
        riserY: riser.y,
        live: world.liveCounts,
      };
    },
    startRun: (seed?: number) => game.startRun(seed),
    jump(angle: number, power: number) {
      game.input.injectLaunch({ angle, power });
    },
    /**
     * Simulates a released slingshot pull. (dx, dy) is the finger drag in
     * screen pixels (+x right, +y DOWN); the monster launches opposite to it.
     * Returns the interpreted aim; nothing is queued when it is invalid.
     */
    swipe(dx: number, dy: number) {
      const aim = aimFromSwipe(dx, dy, Math.min(window.innerWidth, window.innerHeight));
      if (aim.valid) game.input.injectLaunch(aim);
      return aim;
    },
    /** Lists live platforms (for test scripts). */
    platforms() {
      return [...game.debug.world.activePlatforms].map((p) => ({
        id: p.spec.id,
        type: p.spec.typeId,
        x: p.x,
        y: p.y,
        width: p.spec.width,
        solid: p.solid,
        branch: p.spec.isBranch,
        checkpoint: p.spec.isCheckpoint,
      }));
    },
    jumpToNext(): LaunchAim | null {
      const player = game.player;
      if (!player.grounded) return null;
      let target: { x: number; y: number } | null = null;
      for (const p of game.debug.world.activePlatforms) {
        if (p.spec.isBranch || !p.solid || p.y <= player.y + 0.3) continue;
        if (!target || p.y < target.y) target = { x: p.x, y: p.y };
      }
      if (!target) return null;
      const aim = solveAim(player.x, target.y - player.y, target.x, player.jumpMultiplier(game.debug.world));
      if (aim) game.input.injectLaunch(aim);
      return aim;
    },
    teleportToHeight: (metres: number) => game.teleportToHeight(metres),
    triggerRescue: () => game.startRescue('debug'),
    setPaused: (paused: boolean) => (paused ? game.pause() : game.resume()),
    cashOut: () => game.cashOut(),
    setManualStepping(manual: boolean) {
      game.manualStepping = manual;
    },
    step(seconds: number) {
      game.advance(seconds);
      game.renderFrame(seconds);
    },
    setTimeScale(scale: number) {
      game.timeScale = scale;
    },
    resetSave: () => game.save.reset(),
    /** Mesh counts per top-level scene group (to find draw-call hogs). */
    sceneStats() {
      const stats: Record<string, number> = {};
      for (const child of game.renderer.scene.children) {
        let count = 0;
        child.traverseVisible((node) => {
          if ((node as { isMesh?: boolean }).isMesh || (node as { isSprite?: boolean }).isSprite) count++;
        });
        stats[child.name || child.type] = (stats[child.name || child.type] ?? 0) + count;
      }
      return stats;
    },
    /** Renderer statistics of the last frame (draw calls, triangles, GPU memory objects). */
    renderInfo() {
      const info = game.renderer.renderer.info;
      return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures };
    },
  };
  (window as unknown as { __game: typeof api }).__game = api;
}
