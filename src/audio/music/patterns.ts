/**
 * Groove notation and the pattern banks the funk composer picks from.
 *
 * Pure data + parsing (no Web Audio), unit-tested. Every pattern is one 4/4
 * bar of sixteen 16th-note steps, written as text so a musician can read and
 * tweak it at a glance. Whitespace is ignored, so beats are grouped in fours:
 *
 *   "X... ..x. ..X. .x.."   ← step 0 is beat 1, step 4 beat 2, step 8 beat 3…
 *
 * Drum / stab / lead cells:
 *   X = accented hit, x = normal hit, g = ghost note (quiet), . = rest,
 *   O / o = open hi-hat (hat lane only), - = hold the previous note (stabs, lead),
 *   _ = "keep the groove's cell" (fills only, which overlay a groove).
 *
 * Bass lines are space-separated tokens (one per step) because they carry
 * pitch: a letter names a chord tone relative to the bar's chord, upper case
 * is accented, `~` in front slides into the note from the previous one:
 *   r root, t third, q fourth, f fifth, s seventh, o octave, l the scale step
 *   below the root (a leading "pickup"), x dead/muted thump, - hold, . rest.
 * Chord tones are counted in *scale steps* (third = 2 steps up the mode), so
 * every bass note is guaranteed to be in the mood's scale.
 */

/** 16th-note steps in one 4/4 bar. */
export const STEPS_PER_BAR = 16;
/** 16th-note steps per quarter-note beat. */
export const STEPS_PER_BEAT = 4;

/** Loudness of an accented hit (X / O). */
export const ACCENT_VELOCITY = 1;
/** Loudness of a normal hit (x / o). */
export const NORMAL_VELOCITY = 0.72;
/** Loudness of a ghost note (g): felt more than heard, it's what makes funk drums "breathe". */
export const GHOST_VELOCITY = 0.3;

/** Splits a 16-step cell pattern into its cells (whitespace ignored). Throws on a malformed bar. */
export function parseSteps(pattern: string): string[] {
  const cells = pattern.replace(/\s+/g, '').split('');
  if (cells.length !== STEPS_PER_BAR) throw new Error(`Pattern must have ${STEPS_PER_BAR} steps: "${pattern}"`);
  return cells;
}

/** Splits a 16-token bass line into tokens. Throws on a malformed bar. */
export function parseTokens(pattern: string): string[] {
  const tokens = pattern.split(/\s+/).filter(Boolean);
  if (tokens.length !== STEPS_PER_BAR) throw new Error(`Bass line must have ${STEPS_PER_BAR} tokens: "${pattern}"`);
  return tokens;
}

/** Velocity of a hit cell, or null for rests / holds / keep-groove cells. */
export function cellVelocity(cell: string): number | null {
  switch (cell) {
    case 'X':
    case 'O':
      return ACCENT_VELOCITY;
    case 'x':
    case 'o':
      return NORMAL_VELOCITY;
    case 'g':
      return GHOST_VELOCITY;
    default:
      return null;
  }
}

/** One bar of drums. `perc` is the mood's flavour instrument (cowbell, clank, conga…). */
export interface DrumPattern {
  kick: string;
  snare: string;
  hat: string;
  perc: string;
}

/** A fill overlays the end of a groove; `_` cells keep the groove underneath. */
export interface DrumFill {
  kick: string;
  snare: string;
  hat: string;
}

/** Scale-step offsets of the bass tokens relative to the chord root. */
export const BASS_TOKEN_STEPS: Readonly<Record<string, number>> = { r: 0, t: 2, q: 3, f: 4, s: 6, o: 7, l: -1 };

// --- Drums ---------------------------------------------------------------------
// Every groove keeps the two things that make it feel like a backbeat: a kick on
// beat 1 (step 0) and the snare on beats 2 and 4 (steps 4 and 12).

/** Home/menu: laid-back, lots of air, a lazy ghost before beat 1. */
export const DRUMS_HOME: readonly DrumPattern[] = [
  { kick: 'X... ..x. ..x. ....', snare: '.... X... .... X..g', hat: 'x.g. x.g. x.g. x.go', perc: '.... .... .... ....' },
  { kick: 'X... ...x ..x. ....', snare: '.... X..g .... X...', hat: 'x.g. x.gx x.g. x.g.', perc: '.... .... .... ....' },
];
/** B-section variant of DRUMS_HOME. */
export const DRUMS_HOME_B: readonly DrumPattern[] = [
  { kick: 'X... ..x. .x.. ..x.', snare: '.... X..g ..g. X...', hat: 'x.gx x.g. x.gx x.go', perc: '.... .... .... ....' },
];

/** Beach: disco-lite four-on-the-floor with off-beat open hats and cowbell. */
export const DRUMS_DISCO: readonly DrumPattern[] = [
  { kick: 'X... x... X... x...', snare: '.... X... .... X...', hat: 'g.O. g.o. g.O. g.ox', perc: '..x. .... ..x. x.x.' },
  { kick: 'X... x... X... x..x', snare: '.... X..g .... X...', hat: 'gxO. gxo. gxO. gxox', perc: '.... ..x. .... ..x.' },
];
/** B-section variant of DRUMS_DISCO. */
export const DRUMS_DISCO_B: readonly DrumPattern[] = [
  { kick: 'X... x... X... x...', snare: '.... X.g. ..g. X..g', hat: 'xgXg xgOg xgXg xgOg', perc: '..x. ..x. ..x. ..x.' },
];

/** Construction: heavy, straight, busy 16th hats and metallic clanks on the off-beats. */
export const DRUMS_HEAVY: readonly DrumPattern[] = [
  { kick: 'X.x. ...x ..X. .x..', snare: '.... X..g .g.. X...', hat: 'xgXg xgXg xgXg xgXo', perc: '...x .... ..x. ...x' },
  { kick: 'X..x ..x. X... ..x.', snare: '.... X... ..g. X..g', hat: 'xgXg xgXg xgXg xgXg', perc: '.x.. ...x .x.. ..x.' },
];
/** B-section variant of DRUMS_HEAVY. */
export const DRUMS_HEAVY_B: readonly DrumPattern[] = [
  { kick: 'X.x. ..xX ..x. .x.x', snare: '.... X..g .g.. X.g.', hat: 'XgXg XgXo XgXg XgXo', perc: '..x. ..x. ..x. .xx.' },
];

/** City: night-time electro-funk — tight 16th hats, syncopated kick, rimshots. */
export const DRUMS_ELECTRO: readonly DrumPattern[] = [
  { kick: 'X... ...x ..x. ....', snare: '.... X... .... X...', hat: 'x.Xx x.Xx x.Xx x.Xo', perc: '...x .... .x.. ....' },
  { kick: 'X... ..x. ..x. .x..', snare: '.... X..g .... X...', hat: 'x.Xx x.Xx x.Xx xxXo', perc: '.... ..x. ...x ....' },
];
/** B-section variant of DRUMS_ELECTRO. */
export const DRUMS_ELECTRO_B: readonly DrumPattern[] = [
  { kick: 'X..x ..x. ..x. ..x.', snare: '.... X..g ..g. X...', hat: 'xxXx xxXx xxXx xxXo', perc: '.x.. .x.. .x.. .xx.' },
];

/** Forest: earthy shuffle with congas doing most of the talking. */
export const DRUMS_EARTHY: readonly DrumPattern[] = [
  { kick: 'X... ..x. .x.. ....', snare: '.... X..g .... X.g.', hat: 'x.g. x.gx x.g. x.g.', perc: '..x. .x.x ..xx .x..' },
  { kick: 'X... ...x .x.. ..x.', snare: '.... X... ..g. X...', hat: 'x.g. x.g. x.g. x.go', perc: '.xx. ..x. .x.x ..x.' },
];
/** B-section variant of DRUMS_EARTHY. */
export const DRUMS_EARTHY_B: readonly DrumPattern[] = [
  { kick: 'X..x ..x. .x.. ..x.', snare: '.... X..g ..g. X..g', hat: 'xgg. xgg. xgg. xggo', perc: 'x.xx .x.x x.xx .xx.' },
];

/** Sky: light and airy but still syncopated; shaker 16ths instead of heavy hats. */
export const DRUMS_AIRY: readonly DrumPattern[] = [
  { kick: 'X... ..x. ..x. ....', snare: '.... X... .... X...', hat: 'g.x. g.xg g.x. g.xo', perc: 'xgxg xgxg xgxg xgxg' },
  { kick: 'X... .... .xx. ....', snare: '.... X... .... X..g', hat: 'g.x. g.x. g.x. g.xo', perc: 'xgxg xgxg xgxg xgxx' },
];
/** B-section variant of DRUMS_AIRY. */
export const DRUMS_AIRY_B: readonly DrumPattern[] = [
  { kick: 'X... ..x. ..x. ..x.', snare: '.... X..g .... X...', hat: 'gxxg gxxg gxxg gxxo', perc: 'xgxg xgxg xgxg xgxg' },
];

/** End-of-phrase fill on the last beat: hats drop out, snare pickups lead into the next bar. */
export const SMALL_FILL: DrumFill = { kick: '____ ____ ____ ....', snare: '____ ____ ____ XgxX', hat: '____ ____ ____ ....' };
/** End-of-section fill over the last two beats: a snare build that lands on the next downbeat. */
export const BIG_FILL: DrumFill = { kick: '____ ____ X... ..x.', snare: '____ ____ .gxg XxXX', hat: '____ ____ .... ....' };

// --- Bass ----------------------------------------------------------------------

/** Home A-section bass: roomy, mostly roots and a slide up to the octave. */
export const BASS_HOME = ['R - . .  . . r .  . . f .  . ~o . .', 'R . . .  r . . f  . . R .  . s ~o .'] as const;
/** Home B-section bass. */
export const BASS_HOME_B = ['R - . r  . . r .  . f . .  ~o . s .'] as const;
/** Beach: disco octave-pumping bass. */
export const BASS_DISCO = ['R . o .  r . o .  R . o .  r . ~o s', 'R . o .  f . o .  R . o .  l . ~o .'] as const;
/** Beach B-section bass. */
export const BASS_DISCO_B = ['R . O .  r . O x  R . O .  s . ~o f'] as const;
/** Construction: stompy repeated roots with dead-note chugs. */
export const BASS_HEAVY = ['R - . R  . . x r  . R - .  ~o . f s', 'R . R .  . x . o  R . . r  . ~s . f'] as const;
/** Construction B-section bass. */
export const BASS_HEAVY_B = ['R x R x  . . R .  ~O . x r  . f . l'] as const;
/** City: syncopated electro-funk line. */
export const BASS_ELECTRO = ['R . . R  . . r .  . R . .  r . ~o .', 'R . . o  . r . .  R . s .  ~o . r .'] as const;
/** City B-section bass. */
export const BASS_ELECTRO_B = ['R . x R  . x r .  ~O . s .  r x ~o .'] as const;
/** Forest: long, round notes with lazy pickups. */
export const BASS_EARTHY = ['R - - .  . . r .  F - . .  . ~l r .', 'R - . .  . r . f  . . R .  . s ~o .'] as const;
/** Forest B-section bass. */
export const BASS_EARTHY_B = ['R - . r  . . ~t .  F - . .  s . ~o .'] as const;
/** Sky: sparse, floating line. */
export const BASS_AIRY = ['R . . .  . . o .  . r . .  ~f . . .', 'R . . o  . . f .  . . r .  . ~o . .'] as const;
/** Sky B-section bass. */
export const BASS_AIRY_B = ['R . . .  o . . r  . . F .  . ~o . s'] as const;

// --- Chord stabs ---------------------------------------------------------------
// Short, off-beat hits — the "clav"/"wah" chops that sit between the kick and snare.

/** Stabs on the "and"s: the classic disco/funk chop. */
export const STABS_OFFBEAT = ['..x. ..x. ..x. ..x.', '..x. ...x .x.. x...'] as const;
/** Busy syncopated 16th chops (clav style). */
export const STABS_CHOP = ['.x.x ..x. .x.. ..x.', '..x. ..xx ..x. .x..'] as const;
/** Accented pushes that anticipate the beat (heavier moods). */
export const STABS_PUSH = ['X-.. ..x. ...x ..x.', '..X- ...x ..x. ....'] as const;
/** Few, spacious hits (airy moods). */
export const STABS_SPARSE = ['.... ..X- .... ..x.', '..x- .... ..x. ....'] as const;
/** Longer electric-piano-like comps for the mellow moods. */
export const STABS_KEYS = ['X--- ...x -... ..x-', '..X- --.. ..x- ....'] as const;

// --- Lead riffs ----------------------------------------------------------------
// Rhythms for a one-bar riff; the second half of the bar is mostly left open so
// the "response" bar has room to answer.

/** Punchy, syncopated one-bar riff rhythms. */
export const LEAD_RHYTHMS_FUNK = ['x.x. ..x- .... ....', '..x. x..x -... ....', 'x-.x ..x. x-.. ....', 'x..x ..x. ..x- ....'] as const;
/** Laid-back riff rhythms with longer notes. */
export const LEAD_RHYTHMS_LAZY = ['x--. ..x. x--- ....', '...x .x.. x--- ....', '..x- ..x. x--. ....'] as const;
