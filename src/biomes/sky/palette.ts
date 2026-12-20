/**
 * Sky colours: high altitude above the clouds. A deep periwinkle sky that
 * fades to cotton-candy pink near the cloud sea, with stars appearing as you
 * climb. Platforms are bright white clouds and candy colours so they read
 * clearly against the blue.
 */
import type { BiomePalette } from '../types';

/** Sky, fog and light settings consumed by the core's BiomeDirector. */
export const SKY_PALETTE: BiomePalette = {
  skyTop: 0x6c7fe6,
  skyBottom: 0xffd4ec,
  fog: 0xe4dcff,
  fogNear: 50,
  fogFar: 200,
  sunColor: 0xfff6ec,
  sunIntensity: 2.4,
  hemiSky: 0xeef0ff,
  hemiGround: 0xffdcef,
  hemiIntensity: 1.55,
  uiAccent: '#7f9cff',
};

/** Named colours for props, skins and the riser. */
export const SKY_COLOURS = {
  cloud: 0xffffff,
  cloudShade: 0xe2dcff,
  cloudPink: 0xffd2ea,
  wisp: 0xf4f0ff,
  rainCloud: 0xb8c0e4,
  rainCloudDark: 0x98a2d4,
  rain: 0x9fd8ff,
  paper: 0xf4f8ff,
  paperFold: 0xc8d8ff,
  paperAccent: 0x8fb8ff,
  stardust: 0xc9b8ff,
  star: 0xfff2a8,
  rainbow: [0xff9aa8, 0xffc48a, 0xfff09a, 0xa8eca0, 0x9fd4ff, 0xc4a8ff] as readonly number[],
  balloonA: 0xff9ec4,
  balloonB: 0xfff4d6,
  balloonC: 0x9fd8ff,
  balloonD: 0xb8f0c8,
  basket: 0xd9a46c,
  kiteA: 0xff8fb1,
  kiteB: 0x8fd8ff,
  kiteC: 0xfff07a,
  bird: 0x7c78b8,
  storm: 0xa8a8d8,
  stormLight: 0xc6c4ea,
  stormDark: 0x8a88c4,
  stormFill: 0x9c9ad0,
  moon: 0xfffbe8,
} as const;
