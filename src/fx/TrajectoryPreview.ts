/**
 * The dashed aim path shown while the player drags (GDD §3, slingshot pull-to-jump).
 *
 * This is the ONLY aiming aid: nothing is drawn under the finger, just the
 * path the monster will take. Dash placement comes from
 * JumpPhysics.layoutArcDashes — the exact same maths as the real jump — and
 * covers only the first SWIPE.PREVIEW_ARC_FRACTION of the flight so it hints
 * rather than solves. Dashes lie tangent to the arc, march slowly along it,
 * shrink and fade toward the end, and wrap around the column edges just like
 * the monster does.
 *
 * Legibility: the five biomes range from pale sky and clouds to dark trunks
 * and dusk buildings, so no single colour reads everywhere. Each dash is a
 * white core over a slightly larger deep-plum outline (the HUD ink, darkened):
 * the white carries on dark backgrounds, the outline on light ones. Both are
 * drawn on top of the world (no depth test), unlit, unfogged and excluded
 * from tone mapping, so the biome lighting cannot wash them out.
 *
 * Cost: a fixed pool of 2 × SWIPE.PREVIEW_MAX_DASHES tiny meshes sharing two
 * geometries; each mesh owns its material only so it can have its own
 * opacity. Nothing is allocated per frame.
 */
import * as THREE from 'three';
import { SWIPE } from '../config/tuning';
import { clamp01, lerp, smoothstep, wrapX } from '../core/math';
import { DEFAULT_JUMP_PARAMS, launchVelocity, layoutArcDashes, type ArcDash, type ArcDashLayout, type LaunchAim } from '../player/JumpPhysics';

/** Height (m) above the feet where the arc starts (roughly the body centre). */
const ARC_ORIGIN_HEIGHT = 0.4;
/** Z (m) of the path: just in front of the gameplay plane. */
const PATH_Z = 0.5;
/** Dash core colour for normal vs very weak (barely-a-hop) aims. */
const CORE_STRONG = 0xffffff;
const CORE_WEAK = 0xc9d0ff;
/** Outline colour: a darker shade of the HUD ink (#4a3a6b) for contrast on pale skies. */
const OUTLINE = 0x22173d;
/** Peak opacity of the core and the outline at the start of the path. */
const CORE_OPACITY = 1;
const OUTLINE_OPACITY = 0.95;
/** Segments per half-circle cap of a dash. */
const CAP_SEGMENTS = 6;
/** Render order: outlines first, then cores, both after the (transparent) world. */
const OUTLINE_RENDER_ORDER = 30;
const CORE_RENDER_ORDER = 31;

/** A flat "stadium" (rounded-end bar) of the given size, centred, long axis along +X. */
function stadiumGeometry(length: number, width: number): THREE.ShapeGeometry {
  const r = width / 2;
  const half = Math.max(0, length / 2 - r);
  const shape = new THREE.Shape();
  shape.moveTo(-half, -r);
  shape.lineTo(half, -r);
  shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-half, r);
  shape.absarc(-half, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  return new THREE.ShapeGeometry(shape, CAP_SEGMENTS);
}

function overlayMaterial(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}

/** One pooled dash: an outline mesh with a core mesh drawn over it. */
interface DashMeshes {
  outline: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  core: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
}

export class TrajectoryPreview {
  readonly object = new THREE.Group();
  private readonly coreGeometry = stadiumGeometry(SWIPE.PREVIEW_DASH_LENGTH, SWIPE.PREVIEW_DASH_WIDTH);
  private readonly outlineGeometry = stadiumGeometry(
    SWIPE.PREVIEW_DASH_LENGTH + 2 * SWIPE.PREVIEW_DASH_OUTLINE,
    SWIPE.PREVIEW_DASH_WIDTH + 2 * SWIPE.PREVIEW_DASH_OUTLINE,
  );
  private readonly dashes: DashMeshes[] = [];
  /** Reused layout output, one entry per pooled dash. */
  private readonly layoutOut: ArcDash[] = [];
  private readonly layout: ArcDashLayout = {
    fraction: SWIPE.PREVIEW_ARC_FRACTION,
    spacing: SWIPE.PREVIEW_DASH_LENGTH + SWIPE.PREVIEW_DASH_GAP,
    startOffset: SWIPE.PREVIEW_START_OFFSET,
    phase: 0,
    samples: SWIPE.PREVIEW_ARC_SAMPLES,
  };
  private readonly velocity = { x: 0, y: 0 };
  private time = 0;

  constructor() {
    this.object.name = 'trajectory-preview';
    for (let i = 0; i < SWIPE.PREVIEW_MAX_DASHES; i++) {
      const outline = new THREE.Mesh(this.outlineGeometry, overlayMaterial(OUTLINE));
      const core = new THREE.Mesh(this.coreGeometry, overlayMaterial(CORE_STRONG));
      outline.renderOrder = OUTLINE_RENDER_ORDER;
      core.renderOrder = CORE_RENDER_ORDER;
      outline.frustumCulled = core.frustumCulled = false;
      this.dashes.push({ outline, core });
      this.layoutOut.push({ x: 0, y: 0, dirX: 0, dirY: 1, along: 0 });
      this.object.add(outline, core);
    }
    this.object.visible = false;
  }

  /** Hides the path. */
  hide(): void {
    this.object.visible = false;
  }

  /**
   * Shows the path for an aim launched from feet position (x, y).
   * @param speedMultiplier e.g. the bouncy boost, so the preview matches the real jump.
   */
  show(x: number, y: number, aim: LaunchAim, speedMultiplier: number, dt: number): void {
    this.time += dt;
    this.object.visible = true;

    launchVelocity(aim, speedMultiplier, DEFAULT_JUMP_PARAMS, this.velocity);

    const spacing = this.layout.spacing;
    this.layout.phase = (this.time * SWIPE.PREVIEW_MARCH_SPEED) % spacing;
    const count = layoutArcDashes(this.velocity, this.layout, this.layoutOut);
    const coreColour = aim.power < SWIPE.WEAK_POWER ? CORE_WEAK : CORE_STRONG;

    for (let i = 0; i < this.dashes.length; i++) {
      const { outline, core } = this.dashes[i]!;
      if (i >= count) {
        outline.visible = core.visible = false;
        continue;
      }
      const dash = this.layoutOut[i]!;
      // The first dash marches in from the start offset, so fade it in over
      // one spacing instead of letting it pop; later dashes fade toward the end.
      const fadeIn = i === 0 ? clamp01(this.layout.phase / spacing) : 1;
      const tail = smoothstep(SWIPE.PREVIEW_FADE_START, 1, dash.along);
      const fade = lerp(1, SWIPE.PREVIEW_END_OPACITY, tail) * fadeIn;
      const scale = lerp(1, SWIPE.PREVIEW_END_SCALE, tail);
      const rotation = Math.atan2(dash.dirY, dash.dirX);
      const px = wrapX(x + dash.x);
      const py = y + ARC_ORIGIN_HEIGHT + dash.y;
      this.place(outline, px, py, rotation, scale);
      this.place(core, px, py, rotation, scale);
      outline.material.opacity = OUTLINE_OPACITY * fade;
      core.material.opacity = CORE_OPACITY * fade;
      core.material.color.setHex(coreColour);
    }
  }

  private place(mesh: THREE.Object3D, x: number, y: number, rotation: number, scale: number): void {
    mesh.visible = true;
    mesh.position.set(x, y, PATH_Z);
    mesh.rotation.z = rotation;
    mesh.scale.setScalar(scale);
  }

  /** Frees the pooled geometries and materials and detaches the path. */
  dispose(): void {
    this.coreGeometry.dispose();
    this.outlineGeometry.dispose();
    for (const { outline, core } of this.dashes) {
      outline.material.dispose();
      core.material.dispose();
    }
    this.object.removeFromParent();
  }
}
