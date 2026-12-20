/**
 * BiomeDirector — the core side of the biome contract.
 *
 * Responsibilities (so biome authors never have to think about them):
 *  - Palette blending: sky/fog/lights blend from the current stage's biome
 *    to the next one over the last BIOMES.BLEND_DISTANCE metres before the
 *    stage boundary (measured at the camera focus).
 *  - Backgrounds: one instance per stage that is (partly) visible; the two
 *    around a boundary cross-fade via `presence`. Instances are disposed as
 *    soon as they are fully faded out.
 *  - Platform skins: each platform is skinned by the biome of ITS stage.
 *  - Riser visual: swapped (with a short fade) when the player enters a stage
 *    whose biome differs from the current riser's.
 *  - Ambient particles: follow the dominant biome.
 */
import * as THREE from 'three';
import { BIOMES, WORLD } from '../config/tuning';
import { hashSeed, Rng } from '../core/Rng';
import { smoothstep } from '../core/math';
import { setGroupOpacity } from '../render/fade';
import { biomeForStage, biomes } from '../biomes/registry';
import type {
  BiomeBackground,
  BiomeContext,
  BiomeDefinition,
  BiomePalette,
  BiomeViewState,
  PlatformSkin,
  RiserVisual,
} from '../biomes/types';
import type { BiomeId } from '../core/types';
import type { Particles } from '../fx/Particles';
import { loopIndexForStage } from './LevelGenerator';
import { createDefaultPlatformSkin } from './platforms/defaultSkin';
import type { PlatformSpec } from './platforms/types';

/** Seconds for the riser visual cross-fade. */
const RISER_FADE_TIME = 0.8;

interface BackgroundInstance {
  stageIndex: number;
  background: BiomeBackground;
  /** Last presence applied to materials (fading traverses the hierarchy, so skip when unchanged). */
  appliedPresence: number;
}

interface RiserInstance {
  biomeId: BiomeId;
  visual: RiserVisual;
  /** 0..1 fade-in progress; fading-out instances count down. */
  presence: number;
  fadingOut: boolean;
  appliedPresence: number;
}

/** Linear blend of two palettes (colours blended in linear RGB). */
export function blendPalettes(a: BiomePalette, b: BiomePalette, t: number): BiomePalette {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const colour = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), t).getHex();
  const num = (x: number, y: number) => x + (y - x) * t;
  return {
    skyTop: colour(a.skyTop, b.skyTop),
    skyBottom: colour(a.skyBottom, b.skyBottom),
    fog: colour(a.fog, b.fog),
    fogNear: num(a.fogNear, b.fogNear),
    fogFar: num(a.fogFar, b.fogFar),
    sunColor: colour(a.sunColor, b.sunColor),
    sunIntensity: num(a.sunIntensity, b.sunIntensity),
    hemiSky: colour(a.hemiSky, b.hemiSky),
    hemiGround: colour(a.hemiGround, b.hemiGround),
    hemiIntensity: num(a.hemiIntensity, b.hemiIntensity),
    uiAccent: t < 0.5 ? a.uiAccent : b.uiAccent,
  };
}

export class BiomeDirector {
  /** Scene group holding backgrounds and the riser. */
  readonly root = new THREE.Group();
  /** The palette applied this frame. */
  palette: BiomePalette;

  private readonly backgrounds = new Map<number, BackgroundInstance>();
  private risers: RiserInstance[] = [];
  private riserStage = 0;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly particles: Particles,
    private readonly runSeed: number,
  ) {
    this.root.name = 'biomes';
    this.palette = biomeForStage(0).palette;
  }

  /** Number of biomes in the cycle. */
  get biomeCount(): number {
    return Math.max(1, biomes.size);
  }

  /** Builds the context object handed to biome factories for a stage. */
  contextFor(stageIndex: number, salt: number): BiomeContext {
    return {
      rng: new Rng(hashSeed(hashSeed(this.runSeed, stageIndex), salt)),
      stageIndex,
      loopIndex: loopIndexForStage(stageIndex, this.biomeCount),
      stageStartY: stageIndex * WORLD.STAGE_LENGTH,
      stageLength: WORLD.STAGE_LENGTH,
      columnWidth: WORLD.COLUMN_WIDTH,
      camera: this.camera,
    };
  }

  /** Generator weight multipliers for a stage (from its biome). */
  weightsForStage(stageIndex: number): BiomeDefinition['platformWeights'] {
    return biomeForStage(stageIndex).platformWeights;
  }

  /** Skins a platform with the biome of its stage (falls back to the default skin). */
  skinFor(spec: PlatformSpec, rng: Rng): PlatformSkin {
    const biome = biomeForStage(spec.stageIndex);
    const request = { spec, rng };
    const custom = biome.createPlatformSkin?.(request, this.contextFor(spec.stageIndex, 1));
    return custom ?? createDefaultPlatformSkin(request);
  }

  /** Selects the riser visual for the stage the player is in (swaps biome visuals with a fade). */
  setRiserStage(stageIndex: number): void {
    this.riserStage = stageIndex;
    const biome = biomeForStage(stageIndex);
    const current = this.risers.find((r) => !r.fadingOut);
    if (current && current.biomeId === biome.id) return;
    if (current) current.fadingOut = true;
    const visual = biome.createRiser(this.contextFor(stageIndex, 2));
    this.root.add(visual.root);
    this.risers.push({ biomeId: biome.id, visual, presence: current ? 0 : 1, fadingOut: false, appliedPresence: -1 });
    this.particles.setAmbient(biome.ambient ?? null);
  }

  /** Per-frame update: blend palette, manage backgrounds, animate the riser. */
  update(view: Omit<BiomeViewState, 'presence'>, riserY: number): void {
    const stage = Math.max(0, Math.floor(view.cameraY / WORLD.STAGE_LENGTH));
    const boundary = (stage + 1) * WORLD.STAGE_LENGTH;
    const t = smoothstep(boundary - BIOMES.BLEND_DISTANCE, boundary, view.cameraY);
    this.palette = blendPalettes(biomeForStage(stage).palette, biomeForStage(stage + 1).palette, t);

    const wanted = new Map<number, number>([[stage, 1 - t]]);
    if (t > 0) wanted.set(stage + 1, t);
    for (const [stageIndex, instance] of this.backgrounds) {
      if (!wanted.has(stageIndex) || wanted.get(stageIndex)! <= 0) {
        instance.background.root.removeFromParent();
        instance.background.dispose();
        this.backgrounds.delete(stageIndex);
      }
    }
    for (const [stageIndex, presence] of wanted) {
      if (presence <= 0) continue;
      let instance = this.backgrounds.get(stageIndex);
      if (!instance) {
        const background = biomeForStage(stageIndex).createBackground(this.contextFor(stageIndex, 0));
        this.root.add(background.root);
        instance = { stageIndex, background, appliedPresence: -1 };
        this.backgrounds.set(stageIndex, instance);
      }
      if (Math.abs(instance.appliedPresence - presence) > 0.003) {
        setGroupOpacity(instance.background.root, presence);
        instance.appliedPresence = presence;
      }
      instance.background.update({ ...view, presence });
    }

    this.updateRisers(view, riserY);
  }

  private updateRisers(view: Omit<BiomeViewState, 'presence'>, riserY: number): void {
    const step = view.dt / RISER_FADE_TIME;
    for (const riser of this.risers) {
      riser.presence = Math.max(0, Math.min(1, riser.presence + (riser.fadingOut ? -step : step)));
      if (Math.abs(riser.appliedPresence - riser.presence) > 0.003) {
        setGroupOpacity(riser.visual.root, riser.presence);
        riser.appliedPresence = riser.presence;
      }
      riser.visual.update(riserY, { ...view, presence: riser.presence });
    }
    this.risers = this.risers.filter((riser) => {
      if (riser.fadingOut && riser.presence <= 0) {
        riser.visual.root.removeFromParent();
        riser.visual.dispose();
        return false;
      }
      return true;
    });
  }

  /** The stage the riser visual currently represents. */
  get currentRiserStage(): number {
    return this.riserStage;
  }

  /** Frees everything (end of run). */
  dispose(): void {
    for (const instance of this.backgrounds.values()) {
      instance.background.root.removeFromParent();
      instance.background.dispose();
    }
    this.backgrounds.clear();
    for (const riser of this.risers) {
      riser.visual.root.removeFromParent();
      riser.visual.dispose();
    }
    this.risers = [];
    this.root.removeFromParent();
  }
}
