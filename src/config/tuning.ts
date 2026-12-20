/**
 * Gameplay tuning constants.
 *
 * Every number that changes how the game *feels* lives here, grouped by system,
 * with units in the comments. Code elsewhere imports these instead of
 * hard-coding magic numbers, so the game can be re-tuned in one place.
 *
 * Units: 1 world unit = 1 metre (the HUD shows height in metres directly).
 * Time is in seconds, speeds in m/s, accelerations in m/s², angles in degrees
 * unless a name ends in `_RAD`.
 *
 * Objects are declared `as const` so values are readonly at compile time.
 */

/* -------------------------------------------------------------------------- */
/* World layout                                                               */
/* -------------------------------------------------------------------------- */

export const WORLD = {
  /**
   * Width of the playable column in metres. The camera always fits at least
   * this width on screen; flying off one side wraps to the other.
   * ~9 m gives a portrait-phone-shaped column with room for 2–3 platforms per row.
   */
  COLUMN_WIDTH: 9,
  /** Extra horizontal margin (m) the camera keeps visible beyond the column. */
  COLUMN_VIEW_MARGIN: 0.4,
  /** Minimum world height (m) visible on screen, used on wide/landscape screens. */
  MIN_VIEW_HEIGHT: 15,
  /** Length of one Stage in metres (GDD §8). */
  STAGE_LENGTH: 120,
  /** Distance between checkpoints in metres; the Summit is the last one of a stage. */
  CHECKPOINT_SPACING: 40,
  /** How far above the camera's top edge we generate/spawn platforms (m). */
  SPAWN_AHEAD: 12,
  /** How far below the camera's bottom edge we keep platforms alive (m). */
  DESPAWN_BEHIND: 6,
} as const;

/* -------------------------------------------------------------------------- */
/* Player physics (slingshot pull-back-to-jump, GDD §3)                       */
/* -------------------------------------------------------------------------- */

/**
 * The monster never walks: every movement is a ballistic jump launched by a
 * slingshot pull (drag away from the target, release to fly the other way). A launch is described by an angle (0° = straight up, positive = to
 * the right) and a power in [0, 1] that maps to a launch speed.
 *
 * Reference heights for a straight-up jump (h = v² / 2g with g = 30):
 *   power 0   →  6.0 m/s → 0.6 m
 *   power 0.5 → 11.5 m/s → 2.2 m
 *   power 0.8 → 14.8 m/s → 3.65 m
 *   power 1   → 17.0 m/s → 4.8 m
 * Normal gaps (1.4–2.6 m) therefore need roughly 50–80% power once the
 * sideways component is included, which keeps the pace casual.
 */
export const PLAYER = {
  /** Gravity while rising (m/s²). Lower = floatier. */
  GRAVITY: 30,
  /**
   * Gravity multiplier while falling. >1 makes descents snappier than rises,
   * which reads as "weighty" and makes landings easier to time.
   */
  FALL_GRAVITY_MULTIPLIER: 1.25,
  /** Terminal fall speed (m/s); keeps long falls readable. */
  MAX_FALL_SPEED: 20,

  /** Launch speed (m/s) at power 0 (a tiny hop). */
  MIN_LAUNCH_SPEED: 6,
  /** Launch speed (m/s) at power 1. */
  MAX_LAUNCH_SPEED: 17,
  /**
   * Exponent applied to power before mapping to speed. 1 = linear. Values
   * below 1 make short pulls stronger; above 1 give finer control at low power.
   */
  POWER_CURVE: 1,
  /** Maximum launch angle from vertical (degrees), each side. */
  MAX_LAUNCH_ANGLE: 60,

  /** Coyote time (s): after the platform vanishes underfoot you can still jump this long. */
  COYOTE_TIME: 0.12,
  /** Jump buffer (s): a pull released this long before touchdown fires on landing. */
  JUMP_BUFFER: 0.15,

  /** Half-width (m) of the player's feet used for platform landing tests. */
  FOOT_HALF_WIDTH: 0.3,
  /** Approximate body height (m), used for pickups and the bubble size. */
  BODY_HEIGHT: 0.85,
  /**
   * Visual scale of the monster model. Slightly larger than the physics body
   * reads as cuter and easier to see; feet still line up with the platforms.
   */
  AVATAR_SCALE: 1.3,
  /** Pickup radius (m) for coins and stars, measured from the body centre. */
  PICKUP_RADIUS: 0.8,

  /**
   * Launch-speed multiplier for jumps taken FROM a bouncy platform. 1.4×
   * speed is ~2× height: the trampoline is a shortcut you aim yourself.
   */
  BOUNCE_SPEED_MULTIPLIER: 1.4,
} as const;

/* -------------------------------------------------------------------------- */
/* Slingshot (drag) input                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Slingshot drag input (the table keeps its historical name SWIPE). The
 * player drags AWAY from where they want to go and the launch goes the
 * opposite way (see JumpPhysics.aimFromSwipe). Pull lengths are measured
 * relative to the screen's shorter side so a pull feels the same on a phone
 * and a monitor.
 */
export const SWIPE = {
  /** Drags shorter than this fraction of the short screen side are ignored (taps). */
  DEADZONE_FRACTION: 0.035,
  /** A drag of this fraction of the short screen side gives full power. */
  FULL_POWER_FRACTION: 0.3,
  /**
   * If the LAUNCH direction (the opposite of the drag) points more than this
   * many degrees away from straight up, the aim is cancelled. In practice:
   * dragging the finger back UPWARD past the start point backs out of a jump.
   */
  CANCEL_ANGLE: 105,
  /** Power below this is still launched, but the preview shows it as "weak". */
  WEAK_POWER: 0.15,

  /** Keyboard fallback: aim rotation speed (deg/s) while Left/Right is held. */
  KEY_AIM_SPEED: 110,
  /** Keyboard fallback: seconds of holding Space to charge from 0 to full power. */
  KEY_CHARGE_TIME: 0.9,

  /*
   * Aim preview (fx/TrajectoryPreview): white dashes with a dark outline laid
   * along the predicted arc, drawn over the world so they read on every biome.
   * Sizes are world metres; the column is ~9.8 m across, so on a 420 px wide
   * phone 1 m ≈ 43 CSS px.
   */
  /**
   * The preview covers this fraction of the arc's flight time (measured until
   * the arc falls back to launch height) so it hints rather than solves.
   * Was 0.6 with dots; dashes are easier to follow, so a little more is shown.
   */
  PREVIEW_ARC_FRACTION: 0.7,
  /** Length (m) of a dash at the start of the path (≈ 15 px on a phone). */
  PREVIEW_DASH_LENGTH: 0.36,
  /** Thickness (m) of a dash's white core (≈ 7 px). */
  PREVIEW_DASH_WIDTH: 0.16,
  /** Width (m) of the dark outline around each dash (≈ 2.5 px). */
  PREVIEW_DASH_OUTLINE: 0.06,
  /** Empty arc length (m) between one dash and the next. */
  PREVIEW_DASH_GAP: 0.2,
  /** The first dash starts this far (m) along the arc, so it clears the monster's body. */
  PREVIEW_START_OFFSET: 0.45,
  /** Speed (m/s) at which the dashes march along the arc, hinting at the direction of travel. */
  PREVIEW_MARCH_SPEED: 0.9,
  /** Dash pool size; a full-power trampoline launch needs ~20. */
  PREVIEW_MAX_DASHES: 26,
  /** Straight segments used to measure the arc when spacing the dashes. */
  PREVIEW_ARC_SAMPLES: 32,
  /**
   * The path stays fully opaque for this fraction of its length, then fades
   * and shrinks smoothly to PREVIEW_END_OPACITY / PREVIEW_END_SCALE at the end.
   * (Fading from the start made most of the path look washed-out grey.)
   */
  PREVIEW_FADE_START: 0.5,
  /** Opacity and size of the last dash relative to the first. */
  PREVIEW_END_OPACITY: 0.4,
  PREVIEW_END_SCALE: 0.75,
} as const;

/* -------------------------------------------------------------------------- */
/* Landing quality & combo                                                    */
/* -------------------------------------------------------------------------- */

export const COMBO = {
  /**
   * A landing is Perfect when the feet are within this fraction of the
   * platform's half-width from its centre...
   *
   * Was 0.3. When normal platforms were widened ~40% this dropped to 0.22
   * (≈ 0.3 / 1.4) so the Perfect zone keeps roughly the same ABSOLUTE size
   * (about 0.3–0.43 m from centre on a normal platform). Wider platforms are
   * meant to make *surviving* easier; the coin economy is already generous,
   * so Perfects (which drive the coin multiplier) should stay a skill shot.
   * Side effect: the fixed-width checkpoints get a slightly smaller Perfect
   * zone than before (0.55 m instead of 0.75 m on a 5 m checkpoint).
   */
  PERFECT_FRACTION: 0.22,
  /** ...or within this absolute distance (m), whichever is larger (helps narrow platforms). */
  PERFECT_MIN_DISTANCE: 0.3,
  /** Landings beyond this fraction of the half-width count as "edge" landings. */
  EDGE_FRACTION: 0.8,
  /** Consecutive Perfects needed per multiplier step (x1 → x2 after 2, ...). */
  PERFECTS_PER_STEP: 2,
  /** Highest coin multiplier (GDD §5: x1 → x5). */
  MAX_MULTIPLIER: 5,
  /** Seconds without a Perfect before the combo times out. */
  TIMEOUT: 8,
  /** Base coins awarded for a Perfect landing (multiplied by the combo multiplier). */
  PERFECT_COINS: 1,
} as const;

/* -------------------------------------------------------------------------- */
/* Level generation                                                           */
/* -------------------------------------------------------------------------- */

export const GENERATOR = {
  /** Vertical gap range (m) between consecutive main-route platforms at difficulty 0. */
  MIN_GAP_EASY: 1.4,
  MAX_GAP_EASY: 2.1,
  /** Vertical gap range (m) at difficulty 1. */
  MIN_GAP_HARD: 1.8,
  MAX_GAP_HARD: 2.7,
  /**
   * "Comfortable" launch envelope used for the reachability guarantee: every
   * main-route platform can be reached with at most this power and angle,
   * leaving the remaining power/angle as slack for imperfect pulls.
   */
  COMFORT_POWER: 0.8,
  COMFORT_ANGLE: 50,
  /** Fraction of the comfortable horizontal reach the generator may use. */
  REACH_SAFETY: 0.85,
  /**
   * The arc's apex must clear the target platform by at least this much (m),
   * because one-way platforms can only be landed on from above.
   */
  APEX_CLEARANCE: 0.35,
  /** Typical sideways step (m) between platforms, so the route zig-zags. */
  MIN_SIDE_STEP: 0.6,
  /**
   * Width multiplier applied to platform widths at difficulty 1 (narrower).
   * Together with the (widened) per-type width ranges in the platform
   * registry this sets the narrowest platform the ramp can produce, e.g.
   * Solid 2.7 m × 0.85 ≈ 2.3 m (it used to be 1.9 m × 0.75 ≈ 1.4 m).
   */
  HARD_WIDTH_SCALE: 0.85,
  /** Width (m) of checkpoint platforms (wide, safe). */
  CHECKPOINT_WIDTH: 5,
  /** Width (m) of the Summit platform at the end of each stage. */
  SUMMIT_WIDTH: 7,
  /** Height (m) at the start of the game where only solid platforms appear (onboarding). */
  ONBOARDING_HEIGHT: 14,
  /** Max consecutive "hazard" platforms (crumbling/falling) on the main route. */
  MAX_HAZARD_STREAK: 2,
  /** Chance per main-route platform to carry coins. */
  COIN_CHANCE: 0.55,
  /** Chance that coins form a guiding arc toward the next platform instead of sitting on top. */
  COIN_ARC_CHANCE: 0.35,
  /**
   * Platforms at least this wide (m) may carry a row of up to 3 coins on top;
   * narrower ones carry at most 2, so a row never crowds the platform ends.
   */
  COIN_ROW_WIDE_PLATFORM: 3.0,
  /** Number of Stars hidden on risky side routes per stage. */
  STARS_PER_STAGE: 2,
  /** Difficulty added per Loop (all biomes once). Difficulty is clamped to [0, 1]. */
  DIFFICULTY_PER_LOOP: 0.22,
} as const;

/* -------------------------------------------------------------------------- */
/* Platform behaviours                                                        */
/* -------------------------------------------------------------------------- */

export const PLATFORMS = {
  /** Seconds a crumbling platform wobbles after being landed on before it breaks. */
  CRUMBLE_DELAY: 0.6,
  /**
   * Grace period (s) before a falling platform starts to drop. Long enough to
   * line up a pull, short enough that you must not dawdle.
   */
  FALL_DELAY: 0.55,
  /** Downward acceleration (m/s²) of a falling platform. */
  FALL_GRAVITY: 22,
  /** Seconds until a broken/fallen platform respawns. */
  RESPAWN_TIME: 3.5,
  /** Horizontal travel (m, each side of the anchor) for moving platforms. */
  MOVE_AMPLITUDE_MIN: 1.0,
  MOVE_AMPLITUDE_MAX: 2.2,
  /** Angular speed (rad/s) of moving platforms at difficulty 0 and 1. */
  MOVE_SPEED_EASY: 0.9,
  MOVE_SPEED_HARD: 1.6,
  /** Full on/off cycle length (s) of blinking platforms. */
  BLINK_PERIOD: 2.8,
  /** Fraction of the blink cycle during which the platform is solid. */
  BLINK_ON_FRACTION: 0.62,
  /** Seconds of warning (flicker) before a blinking platform turns off. */
  BLINK_WARNING: 0.55,
} as const;

/* -------------------------------------------------------------------------- */
/* Riser (tide, cement, fog, ...)                                             */
/* -------------------------------------------------------------------------- */

export const RISER = {
  /** Base rise speed (m/s) in loop 0. A relaxed climb is ~1.5 m/s, so this is gentle. */
  BASE_SPEED: 0.45,
  /** Extra speed (m/s) per loop, clamped by MAX_SPEED. */
  SPEED_PER_LOOP: 0.07,
  /** Maximum rise speed (m/s). */
  MAX_SPEED: 0.85,
  /**
   * Rubber band: when the riser is closer than this (m) to the player's feet it
   * eases off, so it is a presence rather than a chase.
   */
  EASE_DISTANCE: 5,
  /** Speed multiplier reached when the riser is right at the player's feet. */
  EASE_MIN_FACTOR: 0.35,
  /**
   * The riser never lags more than this far (m) below the bottom of the
   * screen; if it does, it is quietly pulled up (it is off-screen anyway).
   */
  MAX_LAG_BELOW_SCREEN: 2.5,
  /** After a rescue, the riser restarts this far (m) below the checkpoint. */
  RESET_GAP: 9,
  /** The player is rescued when their feet are this far (m) below the riser surface. */
  TOUCH_DEPTH: 0.25,
} as const;

/* -------------------------------------------------------------------------- */
/* Bubble rescue                                                              */
/* -------------------------------------------------------------------------- */

export const RESCUE = {
  /** Seconds the bubble takes to inflate before floating. */
  INFLATE_TIME: 0.3,
  /** Seconds the bubble floats to the checkpoint (GDD §7: ~1.5 s). */
  FLOAT_TIME: 1.4,
  /** Seconds for the pop at the end. */
  POP_TIME: 0.2,
  /** Falling this far (m) below the bottom of the screen triggers a rescue. */
  FALL_OUT_MARGIN: 0.5,
} as const;

/* -------------------------------------------------------------------------- */
/* Economy rewards (spending lives in src/meta)                               */
/* -------------------------------------------------------------------------- */

export const REWARDS = {
  /** Coins per coin pickup, before combo multiplier. */
  COIN_VALUE: 1,
  /** Bonus coins for reaching a Summit, per star earned in that stage. */
  SUMMIT_COINS_PER_STAR: 10,
  /** Flat bonus coins for reaching a Summit. */
  SUMMIT_BASE_COINS: 15,
} as const;

/* -------------------------------------------------------------------------- */
/* Camera                                                                     */
/* -------------------------------------------------------------------------- */

export const CAMERA = {
  /** Vertical field of view (degrees). A narrow-ish FOV keeps the 2D plane readable. */
  FOV: 40,
  /** The camera looks this far (m) above the player, so more of what's ahead is visible. */
  LOOK_UP: 2.8,
  /** Extra look-ahead (m) per m/s of upward velocity, capped by LOOK_AHEAD_MAX. */
  LOOK_AHEAD_PER_SPEED: 0.06,
  LOOK_AHEAD_MAX: 1.0,
  /** Follow sharpness (1/s) when the target is above the camera. Higher = snappier. */
  FOLLOW_UP_RATE: 3.5,
  /** Follow sharpness (1/s) when the target is below (lazier, so falls read as falls). */
  FOLLOW_DOWN_RATE: 1.4,
  /** Follow sharpness while in a rescue bubble. */
  FOLLOW_RESCUE_RATE: 3,
  /** How much the camera sways horizontally with the player (fraction of player x). */
  SWAY: 0.05,
} as const;

/* -------------------------------------------------------------------------- */
/* Biomes                                                                     */
/* -------------------------------------------------------------------------- */

export const BIOMES = {
  /** Distance (m) over which sky/fog/background blend into the next stage's biome. */
  BLEND_DISTANCE: 10,
} as const;

/* -------------------------------------------------------------------------- */
/* Engine                                                                     */
/* -------------------------------------------------------------------------- */

export const ENGINE = {
  /** Fixed simulation step (s). 120 Hz keeps collisions crisp at high speeds. */
  FIXED_DT: 1 / 120,
  /** Longest real frame (s) we simulate; longer hitches are dropped, not caught up. */
  MAX_FRAME_DT: 0.1,
  /** Device pixel ratio cap (performance on high-DPI phones). */
  MAX_PIXEL_RATIO: 2,
  /** Shadow map resolution (px). */
  SHADOW_MAP_SIZE: 1024,
  /** How often (s) the save file is flushed to localStorage when dirty. */
  SAVE_INTERVAL: 2,
} as const;
