/**
 * Audio module entry point. Owned by the audio team.
 *
 * Maps gameplay and meta events to sound cues and music moods; nothing in
 * core calls audio directly. Also handles the browser plumbing: unlocking the
 * AudioContext on the first gesture, following the settings toggles, ducking
 * music while paused and suspending everything while the tab is hidden.
 */
import type { GameServices } from '../core/services';
import { SynthAudioBus } from './SynthAudioBus';
import type { AudioBus } from './AudioBus';

/** Number of audible "ticks" across the full swipe power range. */
const AIM_TICK_STEPS = 10;
/** Pitch range of the aim ticks from zero to full power (semitones). */
const AIM_TICK_SEMITONES = 12;
/** Jump pitch spread around the middle of the power range (semitones). */
const JUMP_PITCH_SPREAD = 7;
/** Coins collected within this window (ms) climb in pitch, like a coin streak. */
const COIN_STREAK_WINDOW_MS = 450;
/** Major-scale steps (semitones) used for rising coin streaks and Perfect combos. */
const RISING_STEPS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19] as const;
/** Landing impact speed (m/s) that counts as a full-intensity thud. */
const LAND_FULL_IMPACT = 15;
/** Clickable things that get a UI tap sound. */
const TAP_SELECTOR = 'button, [role="button"], [data-tap-sound]';

/** Semitones for the n-th step of a rising sequence (clamped to the table). */
function risingStep(n: number): number {
  return RISING_STEPS[Math.max(0, Math.min(RISING_STEPS.length - 1, n))]!;
}

/** Creates the audio bus and subscribes it to events. */
export function installAudio(services: GameServices): AudioBus {
  const { events, save, input } = services;
  const audio = new SynthAudioBus();

  const applySettings = () => {
    const s = save.data.settings;
    audio.setSfx(s.soundOn, s.sfxVolume);
    audio.setMusic(s.musicOn, s.musicVolume);
  };
  applySettings();
  events.on('settingsChanged', applySettings);

  // Browsers only allow audio after a user gesture.
  const unlock = () => {
    audio.unlock();
    applySettings();
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => audio.setSuspended(document.hidden));

  // UI taps: any button press in the overlay.
  document.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest?.(TAP_SELECTOR)) audio.play('uiTap');
  });

  // --- Moods & pause ---------------------------------------------------------
  events.on('biomeChanged', (e) => audio.setMood(e.to));
  events.on('stateChanged', (e) => {
    if (e.to === 'title') {
      audio.setPaused(false);
      audio.setMood('home');
    }
  });
  events.on('paused', () => audio.setPaused(true));
  events.on('resumed', () => audio.setPaused(false));

  // --- Aim ticks (polled: aiming is continuous state, not an event) ----------
  let lastTick = -1;
  const pollAim = () => {
    const aim = input.aim;
    if (aim.active && aim.valid && services.game.state === 'playing') {
      const step = Math.round(aim.power * AIM_TICK_STEPS);
      if (step !== lastTick) {
        lastTick = step;
        audio.play('aimTick', { semitones: (step / AIM_TICK_STEPS) * AIM_TICK_SEMITONES, intensity: 0.6 + aim.power * 0.4 });
      }
    } else {
      lastTick = -1;
    }
    requestAnimationFrame(pollAim);
  };
  requestAnimationFrame(pollAim);

  // --- Gameplay ----------------------------------------------------------------
  events.on('jump', (e) => {
    if (e.bounced) audio.play('bounce');
    else audio.play('jump', { intensity: 0.6 + e.power * 0.4, semitones: (e.power - 0.5) * JUMP_PITCH_SPREAD });
  });
  events.on('land', (e) => {
    if (e.isNewPlatform) audio.play('land', { intensity: Math.min(1, e.impactSpeed / LAND_FULL_IMPACT) });
  });
  events.on('perfect', (e) => audio.play('perfect', { semitones: risingStep(e.combo - 1) }));

  let coinStreak = 0;
  let lastCoinAt = 0;
  events.on('coinCollected', (e) => {
    if (e.source !== 'pickup') return; // Summit/Perfect bonuses have their own cues
    const now = performance.now();
    coinStreak = now - lastCoinAt < COIN_STREAK_WINDOW_MS ? coinStreak + 1 : 0;
    lastCoinAt = now;
    audio.play('coin', { semitones: risingStep(coinStreak) });
  });
  events.on('starCollected', () => audio.play('star'));
  events.on('checkpointReached', (e) => {
    if (!e.isSummit) audio.play('checkpoint');
  });
  events.on('stageCleared', () => audio.play('stageClear'));
  events.on('newBest', () => audio.play('newBest'));
  events.on('rescueStarted', () => audio.play('bubble'));
  events.on('rescued', () => audio.play('pop'));
  events.on('platformBroke', (e) => audio.play(e.platformType === 'falling' ? 'platformFall' : 'crumble'));

  // --- Meta ------------------------------------------------------------------
  events.on('purchase', () => audio.play('purchase'));
  // Only chime when a quest crosses a quarter of its target, not on every coin.
  const questQuarter = new Map<string, number>();
  events.on('questProgressed', (e) => {
    const quarter = Math.floor((e.progress / e.target) * 4);
    if (quarter > (questQuarter.get(e.questId) ?? 0) && e.progress < e.target) {
      audio.play('questProgress', { semitones: quarter * 3 });
    }
    questQuarter.set(e.questId, quarter);
  });
  events.on('questCompleted', () => audio.play('questComplete'));
  events.on('questClaimed', () => audio.play('questClaim'));
  events.on('achievementUnlocked', () => audio.play('achievement'));

  return audio;
}

export type { AudioBus, SoundCue } from './AudioBus';
