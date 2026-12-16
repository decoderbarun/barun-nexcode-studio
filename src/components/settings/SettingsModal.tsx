import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, KeyRound, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import {
  PROVIDER_PRESETS,
  type AiProvider,
  type AiSettingsView,
  type ProviderModelPreset,
} from '@shared/ai-types';
import { bridge } from '../../lib/bridge';

interface SettingsModalProps {
  isOpen: boolean;
  currentSettings: AiSettingsView | null;
  onClose: () => void;
  onSaved: (settings: AiSettingsView) => void;
}

export function SettingsModal({
  isOpen,
  currentSettings,
  onClose,
  onSaved,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [model, setModel] = useState<string>(PROVIDER_PRESETS.gemini.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModelsByProvider, setFetchedModelsByProvider] = useState<
    Partial<Record<AiProvider, ProviderModelPreset[]>>
  >({});
  const [fetchStatus, setFetchStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFetchModels = useCallback(
    async (targetProvider: AiProvider, keyOverride?: string, silentOnError = false) => {
      setFetchingModels(true);
      setFetchStatus(null);
      if (!silentOnError) {
        setError(null);
      }

      try {
        const models = await bridge.ai.fetchModels(targetProvider, keyOverride);
        setFetchedModelsByProvider((prev) => ({
          ...prev,
          [targetProvider]: models,
        }));
        if (models.length > 0) {
          setModel((currentModel) => {
            if (models.some((m) => m.id === currentModel)) {
              return currentModel;
            }
            const defaultId = PROVIDER_PRESETS[targetProvider].defaultModel;
            if (models.some((m) => m.id === defaultId)) {
              return defaultId;
            }
            return models[0].id;
          });
          setFetchStatus(`${models.length} active models loaded`);
        } else {
          setFetchStatus('No active models returned');
        }
        return models;
      } catch (err: unknown) {
        if (!silentOnError) {
          setError(err instanceof Error ? err.message : 'Failed to fetch available models.');
        }
        return null;
      } finally {
        setFetchingModels(false);
      }
    },
    [],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      const initialProvider = currentSettings?.provider ?? 'gemini';
      if (currentSettings) {
        setProvider(initialProvider);
        setModel(currentSettings.model);
      }
      setApiKey('');
      setError(null);
      setFetchStatus(null);
      if (!dialog.open) {
        dialog.showModal();
      }
      if (
        initialProvider === 'groq' &&
        currentSettings?.configuredProviders.includes('groq') &&
        !fetchedModelsByProvider.groq
      ) {
        void handleFetchModels('groq', undefined, true);
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, currentSettings, fetchedModelsByProvider.groq, handleFetchModels]);

  const handleProviderChange = (nextProvider: AiProvider) => {
    setProvider(nextProvider);
    setApiKey('');
    setError(null);
    setFetchStatus(null);
    if (currentSettings?.provider === nextProvider && currentSettings.model) {
      setModel(currentSettings.model);
    } else {
      setModel(PROVIDER_PRESETS[nextProvider].defaultModel);
    }

    if (
      nextProvider === 'groq' &&
      currentSettings?.configuredProviders.includes('groq') &&
      !fetchedModelsByProvider.groq
    ) {
      void handleFetchModels('groq', undefined, true);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const trimmedKey = apiKey.trim();
      const targetModel = model.trim() || PROVIDER_PRESETS[provider].defaultModel;
      const updated = await bridge.settings.save({
        provider,
        model: targetModel,
        apiKey: trimmedKey || undefined,
      });

      // Auto-fetch active Groq models when a Groq API key is saved.
      if (provider === 'groq' && (trimmedKey.length > 0 || updated.configuredProviders.includes('groq'))) {
        await handleFetchModels('groq', trimmedKey || undefined, true);
      }

      onSaved(updated);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await bridge.settings.save({
        provider,
        model: model.trim() || PROVIDER_PRESETS[provider].defaultModel,
        clearKey: true,
      });
      setFetchedModelsByProvider((prev) => {
        const next = { ...prev };
        delete next[provider];
        return next;
      });
      setFetchStatus(null);
      onSaved(updated);
      setApiKey('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to clear API key.');
    } finally {
      setSaving(false);
    }
  };

  const preset = PROVIDER_PRESETS[provider];
  const dynamicModels = fetchedModelsByProvider[provider];
  const availableModels = dynamicModels && dynamicModels.length > 0 ? dynamicModels : preset.models;
  const existingMaskedKey = currentSettings?.maskedKeys[provider];
  const isListedModel = availableModels.some((m) => m.id === model);
  const canFetchModels = Boolean(apiKey.trim() || existingMaskedKey);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ai-settings-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-full max-w-md rounded-lg border border-ide-border bg-ide-surface p-0 text-ide-text shadow-2xl"
    >
      <form onSubmit={(e) => void handleSave(e)} className="flex flex-col">
        <div className="flex items-center justify-between border-b border-ide-border px-4 py-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-ide-accent" aria-hidden="true" />
            <h1 id="ai-settings-title" className="text-sm font-semibold text-ide-text">
              AI Provider &amp; Model Settings
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1 text-ide-muted hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {error && (
            <div
              role="alert"
              className="rounded border border-ide-danger/40 bg-ide-danger/10 px-3 py-2 text-xs text-red-300"
            >
              {error}
            </div>
          )}

          {/* Provider Selection */}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium text-ide-muted">Provider</legend>
            <div className="grid grid-cols-3 gap-2">
              {(['gemini', 'openai', 'groq'] as const).map((item) => {
                const active = provider === item;
                const hasKey = currentSettings?.configuredProviders.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleProviderChange(item)}
                    aria-pressed={active}
                    className={`flex items-center justify-center gap-1.5 rounded border px-2.5 py-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
                      active
                        ? 'border-ide-accent bg-ide-accent-muted text-ide-text'
                        : 'border-ide-border bg-ide-elevated text-ide-muted hover:bg-ide-hover hover:text-ide-text'
                    }`}
                  >
                    <span>{item === 'gemini' ? 'Gemini' : item === 'openai' ? 'OpenAI' : 'Groq'}</span>
                    {hasKey && (
                      <Check className="h-3 w-3 text-ide-success" aria-label="Configured" />
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Model Selection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-model-preset" className="text-xs font-medium text-ide-muted">
                Model
              </label>
              <button
                type="button"
                onClick={() => void handleFetchModels(provider, apiKey.trim() || undefined)}
                disabled={fetchingModels || !canFetchModels}
                className="inline-flex items-center gap-1 rounded border border-ide-border bg-ide-elevated px-2 py-0.5 text-[11px] font-medium text-ide-text transition-colors hover:bg-ide-hover disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                {fetchingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin text-ide-accent" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3 w-3 text-ide-accent" aria-hidden="true" />
                )}
                <span>Fetch Available Models</span>
              </button>
            </div>

            <select
              id="ai-model-preset"
              value={isListedModel ? model : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setModel(e.target.value);
                }
              }}
              className="w-full rounded border border-ide-border bg-ide-bg px-2.5 py-1.5 text-xs text-ide-text focus:border-ide-accent focus:outline-none"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label === m.id ? m.id : `${m.label} (${m.id})`}
                </option>
              ))}
              <option value="__custom__">Custom model ID...</option>
            </select>

            <div className="flex items-center justify-between">
              <label htmlFor="ai-model-id" className="text-[11px] text-ide-subtle">
                Model ID (editable)
              </label>
              {fetchStatus && (
                <span className="text-[11px] text-ide-success">{fetchStatus}</span>
              )}
            </div>
            <input
              id="ai-model-id"
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={preset.defaultModel}
              className="w-full rounded border border-ide-border bg-ide-bg px-2.5 py-1.5 font-mono text-xs text-ide-text focus:border-ide-accent focus:outline-none"
            />
          </div>

          {/* API Key Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="ai-api-key" className="text-xs font-medium text-ide-muted">
                {preset.label} API Key
              </label>
              {existingMaskedKey ? (
                <span className="font-mono text-[11px] text-ide-success">
                  Saved: {existingMaskedKey}
                </span>
              ) : (
                <span className="text-[11px] text-ide-subtle">Not configured</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                id="ai-api-key"
                type="password"
                autoFocus
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  existingMaskedKey
                    ? 'Enter new key to replace saved key'
                    : `Enter ${preset.label} API key (${preset.placeholderKey})`
                }
                className="min-w-0 flex-1 rounded border border-ide-border bg-ide-bg px-2.5 py-1.5 font-mono text-xs text-ide-text focus:border-ide-accent focus:outline-none"
              />
              {existingMaskedKey && (
                <button
                  type="button"
                  onClick={() => void handleClearKey()}
                  disabled={saving}
                  aria-label={`Clear saved ${preset.label} API key`}
                  className="inline-flex items-center gap-1 rounded border border-ide-border bg-ide-elevated px-2 py-1.5 text-xs text-ide-muted hover:bg-ide-hover hover:text-red-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-ide-subtle">
              Stored locally via electron-store with OS encryption when available.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-ide-border px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-ide-border bg-ide-elevated px-3 py-1.5 text-xs font-medium text-ide-muted hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-ide-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-ide-accent-hover disabled:opacity-60 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
