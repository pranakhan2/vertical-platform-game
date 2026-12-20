/**
 * City colours: a soft dusk. Lavender-indigo sky over a peachy horizon,
 * lilac and rose buildings with warm lit windows, candy awnings and neon.
 * The fog is a dusty rose so distant towers melt into the sunset.
 */
import type { BiomePalette } from '../types';

/** Sky, fog and light settings consumed by the core's BiomeDirector. */
export const CITY_PALETTE: BiomePalette = {
  skyTop: 0x6c6cc8,
  skyBottom: 0xffb59e,
  fog: 0xe9b9cc,
  fogNear: 40,
  fogFar: 170,
  sunColor: 0xffdcc0,
  sunIntensity: 2.3,
  hemiSky: 0xd4ccff,
  hemiGround: 0xffc4b0,
  hemiIntensity: 1.45,
  uiAccent: '#c58cff',
};

/** Named colours for props, skins and the riser. */
export const CITY_COLOURS = {
  facadeA: 0xb6a4e2,
  facadeB: 0xeaa8c4,
  facadeC: 0x93c3dc,
  facadeD: 0xf2c6a2,
  facadeShade: 0x8f80c4,
  /** Brighter rooftop colours for platforms, so they pop against the towers. */
  roofs: [0xc6a6ff, 0xff9ec8, 0x86e6c8, 0xffc08e] as readonly number[],
  skylineFar: 0xa58fd0,
  skylineMid: 0x9480c8,
  windowLit: 0xffe49c,
  windowWarm: 0xffc08a,
  windowDark: 0x6f68a8,
  roof: 0xa497cc,
  coping: 0xf2e8fa,
  brick: 0xe79a9a,
  brickDark: 0xc97f86,
  stone: 0xf4e4d0,
  stoneDark: 0xd8c2a8,
  ac: 0xeef3fa,
  acShade: 0xc4d0e0,
  fan: 0x8a90b0,
  water: 0x9fdcff,
  awningA: 0xff8fb1,
  awningB: 0xfffaf4,
  awningMint: 0x8fe6cc,
  neonPink: 0xff6fd2,
  neonCyan: 0x6ff2ff,
  neonYellow: 0xfff07a,
  neonBoard: 0x4a3f78,
  gondola: 0x9fd6ff,
  gondolaDark: 0x6fa8e0,
  cable: 0x6a6290,
  plant: 0x7fd99a,
  plantDark: 0x5ab878,
  pot: 0xf0a07a,
  bulb: 0xfff2b0,
  moon: 0xfff6dc,
  cloud: 0xffd8e4,
  fogA: 0xe4d6f6,
  fogB: 0xf6d6ea,
  fogFill: 0xd8c8f0,
  lightRed: 0xff6b7a,
  lightAmber: 0xffc35a,
  lightGreen: 0x6be6a0,
} as const;
