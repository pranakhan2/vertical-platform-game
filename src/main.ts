/**
 * Bootstrap: registers content, creates the core services and the Game, then
 * installs the pluggable modules (meta, UI, audio) and the debug hook.
 *
 * Order matters only in that registries must be filled before the Game builds
 * its first world.
 */
import { registerBuiltInBiomes, biomes } from './biomes';
import { characters, costumes, registerBuiltInCharacters } from './character';
import { EventBus } from './core/EventBus';
import type { GameEvents } from './core/events';
import { Game } from './core/Game';
import { Input } from './core/Input';
import { getBrowserStorage, SaveStore } from './core/SaveData';
import { installDebugApi } from './core/DebugApi';
import type { GameServices } from './core/services';
import { installAudio } from './audio';
import { installMeta } from './meta';
import { installUi } from './ui';
import { platformTypes, registerBuiltInPlatformTypes } from './world/platforms/registry';

function boot(): void {
  registerBuiltInPlatformTypes();
  registerBuiltInBiomes();
  registerBuiltInCharacters();

  const container = document.getElementById('game')!;
  const uiRoot = document.createElement('div');
  uiRoot.className = 'ui-root';

  const events = new EventBus<GameEvents>();
  const save = new SaveStore(getBrowserStorage());
  const input = new Input(container);
  const game = new Game(container, events, save, input);
  container.appendChild(uiRoot);

  const services: GameServices = {
    events,
    save,
    input,
    game,
    registries: { biomes, characters, costumes, platformTypes },
    uiRoot,
  };
  const meta = installMeta(services);
  installUi(services, meta);
  installAudio(services);
  installDebugApi(game);

  game.start();
}

boot();
