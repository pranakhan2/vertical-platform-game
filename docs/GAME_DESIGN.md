# Sproing! — Game Design Document

*Working title. An endless, cozy vertical platformer starring a very cute monster.*

This document is the single source of truth for design intent. Code should follow it;
when the two disagree, fix one of them on purpose.

---

## 1. Pillars

| Pillar | What it means in practice |
| --- | --- |
| **Cute first** | Round shapes, big eyes, squash-and-stretch, soft pastel palettes. Nothing in the game is scary, not even the hazards. |
| **Timing, not twitch** | The skill is *when* you jump, not how fast your thumbs are. Generous assists (coyote time, jump buffering). |
| **Never punished, always progressing** | No permadeath, no "Game Over" screen. A mistake costs a few seconds and a combo, never your run or your loot. |
| **Always something to earn** | Every session moves at least one progress bar: coins, a quest, an achievement, a costume. |
| **Endless** | The climb never ends; biomes cycle forever with gently rising difficulty. |

## 2. Core loop

```
 jump up ─► land well ─► earn coins/combo ─► reach Summit ─► bank rewards
    ▲                                                             │
    └──── new biome ◄── spend coins on costumes/characters ◄──────┘
```

* **Second-to-second:** read the next platform, time the jump, land near the centre.
* **Minute-to-minute:** climb one *Stage* (~120 m of one biome) to its **Summit**.
* **Session-to-session:** bank coins, finish quests, unlock costumes/characters,
  beat your best height.

## 3. Controls & feel

**Slingshot pull-to-jump.** One pull controls both the *timing* and the *direction* of a
jump, like drawing a bow: you pull *away* from the target so your finger never covers it.

* The monster never walks. On a platform it stands still (riding moving platforms
  along) and idles cutely.
* Press anywhere on screen (touch, or mouse on desktop) and pull back. The drag is
  relative: it need not start on the monster. The launch direction is the **opposite**
  of the drag (pull down-left → jump up-right; pull straight down → jump straight up),
  clamped to an upward cone of ±60° from vertical; dragging upward past the start point
  (which would launch downward) cancels. **Length** of the pull = power, mapped
  between a minimum and a maximum launch speed. The jump fires when you **let go** — release timing is what
  moving, blinking and crumbling platforms test.
* While dragging, a dashed **trajectory preview** shows roughly the first 70 % of the
  arc: short rounded dashes tangent to the path, starting at the monster, slowly
  marching along it and fading toward the end. It is the only aiming aid — nothing is
  drawn under the finger. To stay legible on every biome palette (pale skies and
  clouds as well as dark trunks and dusk buildings) each dash is a white core with a
  deep-plum outline, drawn over the world and unaffected by lighting, fog and tone
  mapping. It is hidden while releasing would not jump (dead zone or upward cancel)
  and follows the *Aim path* setting. The monster crouches (deeper with more power)
  and looks along the launch direction.
* In the air there is **no steering**: a pure ballistic arc. Leaving one side of the
  screen wraps to the other.
* Assists: a pull released up to ~0.15 s before touchdown fires on landing (jump
  buffer); ~0.12 s coyote time when a platform breaks, falls or blinks out underfoot.
* Normal gaps need roughly 50–80 % power; the level generator guarantees every route
  platform is reachable with a comfortable pull (≤ 80 % power, ≤ 50°).
* Keyboard fallback: hold Left/Right (A/D) to tilt the aim, hold Space (W/Up) to
  charge, release to jump. Esc/P pauses.
* A one-time animated "Pull back & let go!" hint plays on the first run (finger pulls
  down-left, an arrow flies up-right); there are no on-screen buttons besides pause.
* The monster squashes on landing, stretches on take-off, blinks, and looks where it
  is going.

## 4. Platforms (the timing vocabulary)

| Type | Behaviour | Timing lesson |
| --- | --- | --- |
| Solid | Just stands there. | Baseline. |
| Moving | Slides left/right (later: up/down). | Jump when it lines up. |
| Crumbling | Wobbles ~0.6 s after you land, then breaks; respawns later. | Don't linger. |
| Falling | Drops away ~0.5 s after you land. | Jump straight off. |
| Bouncy | Jumps taken from it are boosted (~2× height). | Reward / shortcut. |
| Blinking | Fades in and out on a visible rhythm. | Read the beat. |
| Checkpoint | Wide, safe, glowing. One every ~40 m, and one at every Summit. | Rest. |

All platforms are one-way: you pass through from below and land on top.

## 5. Goals (why the player keeps playing)

**Short-term (seconds)**
* Land the next jump. A landing near the platform centre is a **Perfect** (+combo).
* Keep the **combo** alive: consecutive Perfects multiply coin gain (x1 → x5).
* Grab coins and the occasional **Star** placed on riskier routes.

**Mid-term (minutes)**
* Reach the **Summit** of the current stage → "Stage Clear" banner, coin bonus,
  up to 3 stars (reach it / collect all stage stars / never get bubbled).
* Finish one of three rotating **Quests** ("Land 20 Perfects", "Climb 300 m in the
  City", "Bounce on 10 trampolines").

**Long-term (days)**
* **Wardrobe:** buy costumes (hats, glasses, capes, skins) with coins.
* **Friends:** unlock new monster characters with Stars.
* **Achievements:** milestone badges that also pay out coins.
* **Best height** and **biome postcards** (first visit to each biome, each loop).

## 6. Drivers (what gently pushes the player upward)

Every biome has a **Riser**: a themed, non-scary thing that slowly rises from the
bottom of the screen. It is the game's pacing device.

| Biome | Riser | Extra flavour |
| --- | --- | --- |
| Sandy Beach | The **incoming tide** | Crabs, palm fronds, beach balls as bouncy platforms. |
| Construction Site | **Wet cement** being poured | Steel girders, swinging crane platforms. |
| City | **Evening fog / traffic bubbles** | Awnings (bouncy), neon signs (blinking). |
| Forest | **Sticky honey sap** | Branches, leaf platforms that fall, mushrooms (bouncy). |
| Sky | **Fluffy storm cloud** | Cloud platforms, kites, rainbows. |

Rules that keep the Riser casual:
* It moves slowly, and slower still when far below the player (rubber-banding
  toward a fixed distance), so it is a presence, not a chase.
* It **pauses** while the player stands on a checkpoint.
* Touching it does not kill: the monster is scooped into a **bubble** and floated
  back up to the last checkpoint. The Riser resets below it.

Other drivers: crumbling/falling platforms, the combo timer, quest progress toasts,
"next costume: 120 coins to go" nudges, and curiosity about the next biome.

## 7. Failure model — no permadeath

Falling off the bottom of the screen or touching the Riser triggers a **Bubble
Rescue**:
1. Monster pops into a bubble with a surprised-but-fine face.
2. Bubble floats to the last checkpoint (~1.5 s) and pops.
3. Cost: the current combo resets and the stage loses its "no bubble" star.
   **Coins and progress are never lost.**

The run only ends when the player chooses "Cash out" from the pause menu (or closes
the game). Coins are banked continuously, so quitting is always safe.

## 8. Endless structure

* The world is an infinite column divided into **Stages** of ~120 m.
* Each stage uses one biome; biomes cycle in order. One full cycle is a **Loop**.
* Each Loop slightly raises difficulty: wider gaps, more special platforms, faster
  movers, slightly faster Riser — all clamped so the game stays casual.
* Biome changes are blended over a few metres (sky colour, fog, background).

## 9. Economy

| Currency | Earned by | Spent on |
| --- | --- | --- |
| **Coins** (common) | Pickups, Perfect landings, Summits, quests, achievements | Costumes |
| **Stars** (rare) | Stage stars, hard-route pickups, big achievements | New characters |

Indicative prices: costumes 50–1500 coins, characters 10–60 stars. A new player
should afford a first hat within ~5 minutes.

Monetisation is deliberately **out of scope** for now; the two-currency split leaves
room for it later.

## 10. Customisation

* **Characters:** different monsters (body shape, colours, ears/horns/tails). Purely
  cosmetic — same physics for fairness.
* **Costume slots:** `head`, `face`, `back`, `skin`. One item per slot, mix freely.
* A rotating 3D preview in the Wardrobe shows the current look.

## 11. Presentation

* Real 3D (Three.js) rendered with a side-on camera: gameplay is on a 2D plane, the
  world has depth.
* **Parallax** background layers per biome, drifting **clouds**, ambient props.
* Soft toon-ish shading, soft shadows, pastel gradient sky, gentle bloom-like glow on
  collectibles.
* Juice: particles on landing/perfect/coin, screen-space floating "+5", subtle camera
  follow with look-ahead, synthesised chirpy sound effects.
* **Music:** generative, synthesised funk (≈100–118 BPM): drum kit with swing, ghost notes
  and fills, a plucky filtered bass, off-beat 7th/9th chord stabs and a sparse
  call-and-response riff. Each biome is its own flavour (beach disco-lite, clanky
  construction, night-time electro-funk city, earthy hand-percussion forest, airy sky);
  the menu has a mellower groove. Moods change on the next bar line.
* **UI:** minimal HUD (height, coins, stars, combo), rounded cards, large touch
  targets, works on phone and desktop.

## 12. Out of scope (for now)

Monetisation, accounts/cloud save, leaderboards, ads, localisation.
