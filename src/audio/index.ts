/**
 * Audio module entry point. Owned by the audio team.
 * Maps gameplay events to sound cues; nothing in core calls audio directly.
 */
import type { GameServices } from '../core/services';
import { SynthAudioBus, type AudioBus } from './AudioBus';

/** Creates the audio bus and subscribes it to gameplay events. */
export function installAudio(services: GameServices): AudioBus {
  const { events, save } = services;
  const audio: AudioBus = new SynthAudioBus();
  audio.setSfxVolume(save.data.settings.sfxVolume);

  // Browsers only allow audio after a user gesture.
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  events.on('jump', (e) => audio.play('jump', 0.6 + e.power * 0.4));
  events.on('land', (e) => audio.play('land', Math.min(1, e.impactSpeed / 15)));
  events.on('perfect', () => audio.play('perfect'));
  events.on('coinCollected', (e) => {
    if (e.source === 'pickup') audio.play('coin');
  });
  events.on('starCollected', () => audio.play('star'));
  events.on('checkpointReached', (e) => {
    if (!e.isSummit) audio.play('checkpoint');
  });
  events.on('stageCleared', () => audio.play('stageClear'));
  events.on('rescueStarted', () => audio.play('bubble'));
  events.on('rescued', () => audio.play('pop'));
  events.on('platformBroke', () => audio.play('crumble'));
  events.on('settingsChanged', () => audio.setSfxVolume(save.data.settings.sfxVolume));
  return audio;
}

export type { AudioBus, SoundCue } from './AudioBus';
