import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { SaveAiSettingsInput } from '@shared/ai-types';
import {
  getSettingsView,
  isValidProvider,
  saveSettings,
} from '../services/secret-store';

export function registerSettingsHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, async () => {
    return getSettingsView();
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_SAVE, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') {
      throw new Error('Invalid settings payload.');
    }
    const candidate = input as Partial<SaveAiSettingsInput>;
    if (!isValidProvider(candidate.provider)) {
      throw new Error('Unsupported AI provider.');
    }
    if (typeof candidate.model !== 'string') {
      throw new Error('Model must be a string.');
    }

    return saveSettings({
      provider: candidate.provider,
      model: candidate.model,
      apiKey: typeof candidate.apiKey === 'string' ? candidate.apiKey : undefined,
      clearKey: candidate.clearKey === true,
    });
  });
}
