/**
 * Construction Site colours: a warm, dusty apricot morning over a skyscraper
 * being built. Coral girders, butter-yellow cranes and minty safety nets keep
 * the "building site" readable while staying pastel and friendly.
 */
import type { BiomePalette } from '../types';

/** Sky, fog and light settings consumed by the core's BiomeDirector. */
export const CONSTRUCTION_PALETTE: BiomePalette = {
  skyTop: 0x93b8ee,
  skyBottom: 0xffd2a3,
  fog: 0xfbe8d6,
  fogNear: 40,
  fogFar: 210,
  sunColor: 0xfff0d8,
  sunIntensity: 2.5,
  hemiSky: 0xdfe6ff,
  hemiGround: 0xffd7b0,
  hemiIntensity: 1.35,
  uiAccent: '#ffb347',
};

/** Named colours for props, skins and the riser. */
export const CONSTRUCTION_COLOURS = {
  girder: 0xff8f73,
  girderDark: 0xe0705a,
  girderLight: 0xffb8a0,
  rivet: 0xffe0d0,
  steel: 0xa9b8d6,
  steelDark: 0x8090b4,
  wood: 0xeab27a,
  woodDark: 0xc98a55,
  woodLight: 0xf8d3a4,
  hazard: 0xffd45c,
  hazardDark: 0x7a6488,
  cone: 0xff8c5a,
  coneStripe: 0xffffff,
  brick: 0xf2a08a,
  brickDark: 0xd9806c,
  mortar: 0xfbe3d4,
  concrete: 0xe2dbd6,
  concreteDark: 0xc4bab4,
  crane: 0xffcb52,
  craneDark: 0xe0a83a,
  net: 0x9fe3c4,
  glass: 0xc8e4ff,
  blueprint: 0x6fb6ff,
  blueprintLine: 0xeaf6ff,
  tyre: 0x6e6680,
  trampoline: 0x8fe0d0,
  trampolineB: 0xfff4c8,
  hardHat: 0xffd04a,
  cementTop: 0xbfc3d0,
  cementDeep: 0x8a90a3,
  cementCrest: 0xeef0f5,
  cementGloss: 0xffffff,
  duck: 0xffe066,
  beak: 0xff9f5a,
  cloud: 0xffffff,
  sun: 0xfff2c4,
  skylineFar: 0xd8c8e8,
  skylineNear: 0xc9bde0,
} as const;
