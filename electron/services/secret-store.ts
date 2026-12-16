import { safeStorage } from 'electron';
import Store from 'electron-store';
import {
  PROVIDER_PRESETS,
  type AiProvider,
  type AiSettingsView,
  type SaveAiSettingsInput,
} from '@shared/ai-types';

import type { ExtensionsStateView, InstalledExtension } from '@shared/types';

interface StoredKeyRecord {
  encrypted: boolean;
  value: string;
}

interface PersistedSettings {
  provider: AiProvider;
  model: string;
  keys: Partial<Record<AiProvider, StoredKeyRecord>>;
  recentWorkspaces: string[];
  installedExtensions: InstalledExtension[];
  activeThemeId: string;
}

const VALID_PROVIDERS: ReadonlySet<string> = new Set(['gemini', 'openai', 'groq']);

let storeInstance: Store<PersistedSettings> | null = null;

function getStore(): Store<PersistedSettings> {
  if (!storeInstance) {
    storeInstance = new Store<PersistedSettings>({
      name: 'ai-ide-settings',
      defaults: {
        provider: 'gemini',
        model: PROVIDER_PRESETS.gemini.defaultModel,
        keys: {},
        recentWorkspaces: [],
        installedExtensions: [],
        activeThemeId: 'ide-dark',
      },
    });
  }
  return storeInstance;
}

export function getExtensionsState(): ExtensionsStateView {
  const store = getStore();
  const rawInstalled = store.get('installedExtensions');
  const installed = Array.isArray(rawInstalled) ? rawInstalled : [];
  const activeThemeId = store.get('activeThemeId') || 'ide-dark';
  return { installed, activeThemeId };
}

export function saveInstalledExtension(ext: InstalledExtension): ExtensionsStateView {
  const store = getStore();
  const current = getExtensionsState().installed;
  const next = [ext, ...current.filter((item) => item.id !== ext.id)];
  store.set('installedExtensions', next);
  if (ext.themes.length > 0) {
    store.set('activeThemeId', ext.themes[0].id);
  }
  return getExtensionsState();
}

export function removeInstalledExtension(extensionId: string): ExtensionsStateView {
  const store = getStore();
  const current = getExtensionsState();
  const removed = current.installed.find((item) => item.id === extensionId);
  const next = current.installed.filter((item) => item.id !== extensionId);
  store.set('installedExtensions', next);

  if (removed && removed.themes.some((t) => t.id === current.activeThemeId)) {
    store.set('activeThemeId', 'ide-dark');
  }
  return getExtensionsState();
}

export function setActiveThemeId(themeId: string): ExtensionsStateView {
  const store = getStore();
  store.set('activeThemeId', themeId || 'ide-dark');
  return getExtensionsState();
}

export function getRecentWorkspaces(): string[] {
  const store = getStore();
  const list = store.get('recentWorkspaces');
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
}

export function addRecentWorkspace(dirPath: string): string[] {
  const store = getStore();
  const existing = getRecentWorkspaces();
  const normalized = dirPath.toLowerCase();
  const next = [
    dirPath,
    ...existing.filter((item) => item.toLowerCase() !== normalized),
  ].slice(0, 8);
  store.set('recentWorkspaces', next);
  return next;
}

function encodeSecret(plainKey: string): StoredKeyRecord {
  if (safeStorage.isEncryptionAvailable()) {
    const encryptedBuf = safeStorage.encryptString(plainKey);
    return { encrypted: true, value: encryptedBuf.toString('base64') };
  }
  return { encrypted: false, value: plainKey };
}

function decodeSecret(record: StoredKeyRecord | undefined): string | null {
  if (!record || typeof record.value !== 'string' || record.value.length === 0) {
    return null;
  }
  if (record.encrypted) {
    if (!safeStorage.isEncryptionAvailable()) {
      return null;
    }
    try {
      return safeStorage.decryptString(Buffer.from(record.value, 'base64'));
    } catch {
      return null;
    }
  }
  return record.value;
}

function maskKey(key: string): string {
  if (key.length <= 8) {
    return '••••••••';
  }
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function isValidProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && VALID_PROVIDERS.has(value);
}

export function getSettingsView(): AiSettingsView {
  const store = getStore();
  const rawProvider = store.get('provider');
  const provider: AiProvider = isValidProvider(rawProvider) ? rawProvider : 'gemini';
  const model = store.get('model') || PROVIDER_PRESETS[provider].defaultModel;
  const keys = store.get('keys') ?? {};

  const configuredProviders: AiProvider[] = [];
  const maskedKeys: Partial<Record<AiProvider, string>> = {};

  for (const p of ['gemini', 'openai', 'groq'] as const) {
    const decoded = decodeSecret(keys[p]);
    if (decoded) {
      configuredProviders.push(p);
      maskedKeys[p] = maskKey(decoded);
    }
  }

  return {
    provider,
    model,
    configuredProviders,
    maskedKeys,
  };
}

export function saveSettings(input: SaveAiSettingsInput): AiSettingsView {
  if (!isValidProvider(input.provider)) {
    throw new Error('Invalid AI provider.');
  }
  const trimmedModel = typeof input.model === 'string' ? input.model.trim() : '';
  const model = trimmedModel || PROVIDER_PRESETS[input.provider].defaultModel;

  const store = getStore();
  store.set('provider', input.provider);
  store.set('model', model);

  const keys = { ...(store.get('keys') ?? {}) };
  if (input.clearKey) {
    delete keys[input.provider];
    store.set('keys', keys);
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    keys[input.provider] = encodeSecret(input.apiKey.trim());
    store.set('keys', keys);
  }

  return getSettingsView();
}

export function getProviderApiKey(provider: AiProvider): string | null {
  if (!isValidProvider(provider)) return null;
  const store = getStore();
  const keys = store.get('keys') ?? {};
  return decodeSecret(keys[provider]);
}

export function getActiveAiCredentials(): {
  provider: AiProvider;
  model: string;
  apiKey: string;
} {
  const store = getStore();
  const rawProvider = store.get('provider');
  const provider: AiProvider = isValidProvider(rawProvider) ? rawProvider : 'gemini';
  const model = store.get('model') || PROVIDER_PRESETS[provider].defaultModel;
  const keys = store.get('keys') ?? {};
  const apiKey = decodeSecret(keys[provider]);

  if (!apiKey) {
    throw new Error(
      `No API key configured for ${PROVIDER_PRESETS[provider].label}. Open AI Settings to add one.`,
    );
  }

  return { provider, model, apiKey };
}
