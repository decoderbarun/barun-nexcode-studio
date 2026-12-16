import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { OpenVsxExtension } from '@shared/types';
import {
  installOpenVsxExtension,
  searchOpenVsx,
} from '../services/extensions-service';
import {
  getExtensionsState,
  removeInstalledExtension,
  saveInstalledExtension,
  setActiveThemeId,
} from '../services/secret-store';

export function registerExtensionsHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.EXT_SEARCH, async (_event, query: unknown) => {
    const safeQuery = typeof query === 'string' ? query : '';
    return searchOpenVsx(safeQuery);
  });

  ipcMain.handle(IPC_CHANNELS.EXT_LIST_INSTALLED, async () => {
    return getExtensionsState();
  });

  ipcMain.handle(IPC_CHANNELS.EXT_INSTALL, async (_event, rawExt: unknown) => {
    if (!rawExt || typeof rawExt !== 'object') {
      throw new Error('Invalid extension payload.');
    }
    const ext = rawExt as Partial<OpenVsxExtension>;
    if (!ext.id || !ext.namespace || !ext.name) {
      throw new Error('Extension metadata is incomplete.');
    }

    const installed = await installOpenVsxExtension({
      id: ext.id,
      namespace: ext.namespace,
      name: ext.name,
      displayName: ext.displayName || ext.name,
      version: ext.version || 'latest',
      description: ext.description || '',
      downloadCount: typeof ext.downloadCount === 'number' ? ext.downloadCount : 0,
      iconUrl: typeof ext.iconUrl === 'string' ? ext.iconUrl : undefined,
      downloadUrl: typeof ext.downloadUrl === 'string' ? ext.downloadUrl : undefined,
    });

    return saveInstalledExtension(installed);
  });

  ipcMain.handle(IPC_CHANNELS.EXT_UNINSTALL, async (_event, extensionId: unknown) => {
    if (typeof extensionId !== 'string' || extensionId.trim().length === 0) {
      throw new Error('Invalid extension id.');
    }
    return removeInstalledExtension(extensionId);
  });

  ipcMain.handle(IPC_CHANNELS.EXT_SET_ACTIVE_THEME, async (_event, themeId: unknown) => {
    if (typeof themeId !== 'string' || themeId.trim().length === 0) {
      throw new Error('Invalid theme id.');
    }
    return setActiveThemeId(themeId);
  });
}
