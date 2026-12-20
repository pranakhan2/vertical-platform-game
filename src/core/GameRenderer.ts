/**
 * Renderer setup: WebGL renderer, scene, camera, lights, sky gradient, fog
 * and soft shadows. Knows nothing about gameplay.
 *
 * - Colour management: sRGB output, Neutral tone mapping (keeps pastels
 *   pastel, unlike ACES which desaturates them).
 * - Shadows: one directional "sun" with PCF shadows softened by `shadow.radius`. Its shadow camera
 *   follows the gameplay camera and is snapped to shadow-map texels so the
 *   shadows don't shimmer while climbing.
 * - Sky: a full-screen gradient quad drawn behind everything.
 * - Framing: the perspective camera's distance is chosen so the play column
 *   (WORLD.COLUMN_WIDTH) always fits horizontally and at least
 *   WORLD.MIN_VIEW_HEIGHT fits vertically, on any aspect ratio.
 */
import * as THREE from 'three';
import { CAMERA, ENGINE, WORLD } from '../config/tuning';
import type { BiomePalette } from '../biomes/types';

/** Offset of the sun from its target: above, slightly left, toward the camera. */
const SUN_OFFSET = new THREE.Vector3(-5, 12, 9);
/** Half extent (m) of the shadow camera's box around the focus. */
const SHADOW_EXTENT = 11;

const skyVertex = /* glsl */ `
  varying float vY;
  void main() {
    vY = position.y * 0.5 + 0.5;
    // Draw at the far plane, independent of the camera.
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;
const skyFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  varying float vY;
  void main() {
    // Ease the blend so most of the screen is the soft top colour with a warm glow low down.
    float t = smoothstep(0.0, 1.0, pow(vY, 0.8));
    gl_FragColor = vec4(mix(uBottom, uTop, t), 1.0);
    #include <colorspace_fragment>
  }
`;

/** Visible world size at z = 0. */
export interface ViewSize {
  width: number;
  height: number;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  /** Visible world size at the gameplay plane (updated on resize). */
  readonly view: ViewSize = { width: WORLD.COLUMN_WIDTH, height: WORLD.MIN_VIEW_HEIGHT };
  /** Camera distance from the gameplay plane (m). */
  distance = 30;

  private readonly skyUniforms = { uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() } };
  private readonly fog: THREE.Fog;
  private readonly sky: THREE.Mesh;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    // PCFShadowMap + shadow.radius gives soft edges (PCFSoftShadowMap was removed in r18x).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ENGINE.MAX_PIXEL_RATIO));
    this.renderer.domElement.className = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(CAMERA.FOV, 1, 0.5, 400);

    this.fog = new THREE.Fog(0xffffff, 40, 180);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.3);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(ENGINE.SHADOW_MAP_SIZE, ENGINE.SHADOW_MAP_SIZE);
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -SHADOW_EXTENT;
    shadowCamera.right = SHADOW_EXTENT;
    shadowCamera.top = SHADOW_EXTENT;
    shadowCamera.bottom = -SHADOW_EXTENT;
    shadowCamera.near = 1;
    shadowCamera.far = 40;
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

    this.sky = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: this.skyUniforms,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    this.scene.add(this.sky);

    this.resize();
  }

  /** Recomputes the canvas size, camera aspect and framing distance. */
  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ENGINE.MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.aspect = aspect;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAMERA.FOV / 2));
    const needWidth = WORLD.COLUMN_WIDTH + WORLD.COLUMN_VIEW_MARGIN * 2;
    // Distance so the column fits horizontally, or the min height fits vertically — whichever is further.
    const distanceForWidth = needWidth / 2 / (tanHalf * aspect);
    const distanceForHeight = WORLD.MIN_VIEW_HEIGHT / 2 / tanHalf;
    this.distance = Math.max(distanceForWidth, distanceForHeight);
    this.view.height = 2 * this.distance * tanHalf;
    this.view.width = this.view.height * aspect;
    this.camera.updateProjectionMatrix();
  }

  /** CSS pixel size of the canvas. */
  get cssSize(): { width: number; height: number } {
    return { width: this.container.clientWidth, height: this.container.clientHeight };
  }

  /** Applies a (possibly blended) biome palette to sky, fog and lights. */
  applyPalette(palette: BiomePalette): void {
    this.skyUniforms.uTop.value.setHex(palette.skyTop);
    this.skyUniforms.uBottom.value.setHex(palette.skyBottom);
    this.fog.color.setHex(palette.fog);
    this.fog.near = palette.fogNear;
    this.fog.far = palette.fogFar;
    this.sun.color.setHex(palette.sunColor);
    this.sun.intensity = palette.sunIntensity;
    this.hemi.color.setHex(palette.hemiSky);
    this.hemi.groundColor.setHex(palette.hemiGround);
    this.hemi.intensity = palette.hemiIntensity;
  }

  /** Places the camera looking at (x, y) on the gameplay plane and moves the sun's shadow box along. */
  setCameraFocus(x: number, y: number): void {
    this.camera.position.set(x, y, this.distance);
    this.camera.lookAt(x, y, 0);
    // Snap the shadow focus to whole texels to avoid shimmering edges.
    const texel = (SHADOW_EXTENT * 2) / ENGINE.SHADOW_MAP_SIZE;
    const fx = Math.round(x / texel) * texel;
    const fy = Math.round(y / texel) * texel;
    this.sun.target.position.set(fx, fy, 0);
    this.sun.position.set(fx + SUN_OFFSET.x, fy + SUN_OFFSET.y, SUN_OFFSET.z);
  }

  /** Projects a world point to CSS pixels (origin top-left). */
  projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const { width, height } = this.cssSize;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, visible: v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1 };
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
