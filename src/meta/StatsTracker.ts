/**
 * StatsTracker — keeps lifetime statistics in the save (`save.data.stats`,
 * `visitedBiomes`) and the live `RunContext` used by quests, achievements
 * and the cash-out summary.
 *
 * It must be constructed BEFORE the quest board and achievement tracker: the
 * EventBus delivers in subscription order, so by the time those see an event
 * the stats and context already reflect it (e.g. `ctx.climbed` holds the new
 * metres of the current `heightChanged`).
 *
 * Climbing is counted only for *new* height in a run (above the run's best so
 * far): after a Bubble Rescue the monster floats back down to a checkpoint,
 * and re-climbing the same stretch should not inflate "metres climbed".
 */
import type { EventBus, Unsubscribe } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { SaveStore } from '../core/SaveData';
import type { RunContext } from './types';

/** Creates a fresh, empty run context. */
export function createRunContext(): RunContext {
  return {
    biomeId: null,
    maxHeight: 0,
    climbed: 0,
    climbedSinceRescue: 0,
    perfects: 0,
    coins: 0,
    stars: 0,
    stagesCleared: 0,
    bestCombo: 0,
  };
}

/** Tracks lifetime stats and the current run. */
export class StatsTracker {
  /** Live run facts (mutated in place; read freely). */
  readonly run: RunContext = createRunContext();
  private readonly subscriptions: Unsubscribe[] = [];

  /**
   * @param events Gameplay events.
   * @param save Persistent save (stats are written through `save.update`).
   * @param biomeCount Number of biomes in a loop (read live, so new biomes count).
   */
  constructor(
    events: EventBus<GameEvents>,
    private readonly save: SaveStore,
    private readonly biomeCount: () => number,
  ) {
    const on = <K extends keyof GameEvents>(type: K, handler: (payload: GameEvents[K]) => void) =>
      this.subscriptions.push(events.on(type, handler));

    on('runStarted', () => {
      const biomeId = this.run.biomeId;
      Object.assign(this.run, createRunContext(), { biomeId });
      this.stats((s) => (s.runs += 1));
    });
    on('jump', (e) => {
      this.stats((s) => {
        s.jumps += 1;
        if (e.bounced) s.bounces += 1;
      });
    });
    on('perfect', (e) => {
      this.run.perfects += 1;
      this.run.bestCombo = Math.max(this.run.bestCombo, e.combo);
      this.stats((s) => {
        s.perfects += 1;
        s.bestCombo = Math.max(s.bestCombo, e.combo);
      });
    });
    on('coinCollected', (e) => {
      this.run.coins += Math.max(0, Math.floor(e.amount));
      if (this.run.coins > this.save.data.stats.bestRunCoins) this.stats((s) => (s.bestRunCoins = this.run.coins));
    });
    on('starCollected', () => {
      this.run.stars += 1;
    });
    on('rescueStarted', () => {
      this.run.climbedSinceRescue = 0;
      this.stats((s) => (s.rescues += 1));
    });
    on('checkpointReached', (e) => {
      if (!e.isSummit) this.stats((s) => (s.checkpoints += 1));
    });
    on('stageCleared', (e) => {
      this.run.stagesCleared += 1;
      this.run.stars += e.stars;
      const loops = Math.max(1, this.biomeCount());
      this.stats((s) => {
        s.stagesCleared += 1;
        if (e.stars >= 3) s.threeStarStages += 1;
        if (e.breakdown.noBubble) s.noBubbleStages += 1;
        // Clearing the last biome of the cycle completes a Loop.
        if ((e.stageIndex + 1) % loops === 0) s.loopsCompleted += 1;
      });
    });
    on('biomeChanged', (e) => {
      this.run.biomeId = e.to;
      if (!this.save.data.visitedBiomes.includes(e.to)) this.save.update((d) => d.visitedBiomes.push(e.to));
    });
    on('heightChanged', (e) => this.onHeight(e.height));
    on('cashedOut', () => this.stats((s) => (s.cashOuts += 1)));
  }

  /** Counts new metres above the run's best so far. */
  private onHeight(height: number): void {
    const gained = Math.max(0, Math.floor(height) - this.run.maxHeight);
    this.run.climbed = gained;
    if (gained <= 0) return;
    this.run.maxHeight += gained;
    this.run.climbedSinceRescue += gained;
    const biome = this.run.biomeId;
    this.stats((s) => {
      s.metresClimbed += gained;
      if (biome) s.metresByBiome[biome] = (s.metresByBiome[biome] ?? 0) + gained;
    });
  }

  private stats(mutate: (stats: GameStatsRef) => void): void {
    this.save.update((d) => mutate(d.stats));
  }

  /** Stops listening. */
  dispose(): void {
    for (const off of this.subscriptions) off();
  }
}

/** Alias for readability in the mutators above. */
type GameStatsRef = SaveStore['data']['stats'];
