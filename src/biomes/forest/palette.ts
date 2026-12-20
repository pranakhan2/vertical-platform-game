/**
 * Forest colours: climbing giant trees in a sun-dappled glade. Minty sky,
 * a buttery glow low down, warm cocoa bark, juicy leaf greens, pink
 * mushrooms and golden honey sap.
 */
import type { BiomePalette } from '../types';

/** Sky, fog and light settings consumed by the core's BiomeDirector. */
export const FOREST_PALETTE: BiomePalette = {
  skyTop: 0x7fceb8,
  skyBottom: 0xfff0b4,
  fog: 0xd6efcc,
  fogNear: 38,
  fogFar: 165,
  sunColor: 0xfff2c4,
  sunIntensity: 2.4,
  hemiSky: 0xe4ffe8,
  hemiGround: 0xe8d49c,
  hemiIntensity: 1.4,
  uiAccent: '#6fcf7f',
};

/** Named colours for props, skins and the riser. */
export const FOREST_COLOURS = {
  bark: 0xc0906c,
  barkDark: 0x9a6e52,
  barkLight: 0xe2b996,
  barkFar: 0xb59a8c,
  cutRing: 0xf6dcb4,
  moss: 0x9fe08a,
  mossDark: 0x7ccb6e,
  leaf: 0x7fd47f,
  leafLight: 0xb4ec8c,
  leafDark: 0x5ab86c,
  leafFar: 0x9ed6b0,
  leafFarDark: 0x86c4a4,
  autumn: 0xffb86b,
  mushroomCap: 0xff8fa3,
  mushroomCapDark: 0xf0708a,
  mushroomSpot: 0xfffaf0,
  mushroomStem: 0xfff0dc,
  rottenWood: 0xc9ae96,
  rottenDark: 0xa48a74,
  vine: 0x6fbf6a,
  plank: 0xdcaa78,
  plankDark: 0xbd8a5c,
  rope: 0xe6cfa4,
  firefly: 0xfff59a,
  fireflyGlow: 0xdfff9a,
  dew: 0xbff4ff,
  flower: 0xffc6e8,
  berry: 0xff7f9f,
  honey: 0xffc444,
  honeyDeep: 0xe8952a,
  honeyCrest: 0xffe58f,
  honeyGloss: 0xfffbe0,
  bee: 0xffd84a,
  beeStripe: 0x6a4a5a,
  sun: 0xfff6cc,
} as const;
