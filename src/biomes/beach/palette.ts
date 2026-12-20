/**
 * Sandy Beach colours. Kept in one place so the background, skins and riser
 * agree, and so the palette is easy to tweak.
 */
import type { BiomePalette } from '../types';

/** Sky, fog and light settings consumed by the core's BiomeDirector. */
export const BEACH_PALETTE: BiomePalette = {
  skyTop: 0x5fbaf5,
  skyBottom: 0xffe6c4,
  fog: 0xcdeaf8,
  fogNear: 45,
  fogFar: 190,
  sunColor: 0xfff0d8,
  sunIntensity: 2.5,
  hemiSky: 0xd4ecff,
  hemiGround: 0xffdcae,
  hemiIntensity: 1.35,
  uiAccent: '#ff9f6b',
};

/** Named colours for props and skins. */
export const BEACH_COLOURS = {
  sand: 0xf8d89e,
  sandLight: 0xffeac0,
  sandDark: 0xe8b978,
  wetSand: 0xd9a868,
  seaNear: 0x3fc6d8,
  seaFar: 0x8fe0ea,
  seaDeep: 0x1f8fc0,
  foam: 0xffffff,
  palmTrunk: 0xc98f5a,
  palmLeaf: 0x5fcf7a,
  palmLeafDark: 0x3fae5f,
  rock: 0xf0c890,
  rockShade: 0xdcae74,
  wood: 0xd59a63,
  woodDark: 0xae7442,
  coral: 0xff8a7a,
  pink: 0xff9ec4,
  cloud: 0xffffff,
  sun: 0xfff4c2,
  umbrellaA: 0xff6f91,
  umbrellaB: 0xfff6e0,
  surfboard: 0x7fe3d6,
  jelly: 0xffa8d8,
} as const;
