export type AiProvider = 'gemini' | 'openai' | 'groq';

export interface ProviderModelPreset {
  id: string;
  label: string;
}

export const PROVIDER_PRESETS: Record<
  AiProvider,
  { label: string; defaultModel: string; models: ProviderModelPreset[]; placeholderKey: string }
> = {
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-3.8-flash',
    models: [
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview' },
    ],
    placeholderKey: 'AIza...',
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4.1-mini',
    models: [
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'o4-mini', label: 'o4-mini' },
    ],
    placeholderKey: 'sk-...',
  },
  groq: {
    label: 'Groq',
    defaultModel: 'llama-3.1-8b-instant',
    models: [
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
      { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B' },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
      {
        id: 'meta-llama/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B 16E Instruct',
      },
    ],
    placeholderKey: 'gsk_...',
  },
};

export interface AiSettingsView {
  provider: AiProvider;
  model: string;
  configuredProviders: AiProvider[];
  maskedKeys: Partial<Record<AiProvider, string>>;
}

export interface SaveAiSettingsInput {
  provider: AiProvider;
  model: string;
  apiKey?: string;
  clearKey?: boolean;
}

export interface EditorContextPayload {
  filePath: string;
  relativePath: string;
  language: string;
  content: string;
  cursorLine: number;
  selection?: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatRequest {
  prompt: string;
  history: ChatTurn[];
  context?: EditorContextPayload;
}

export interface AiStreamEvent {
  requestId: string;
  type: 'delta' | 'done' | 'error';
  text?: string;
  error?: string;
}

export interface AiInlineEditRequest {
  instruction: string;
  filePath: string;
  language: string;
  fullContent: string;
  selectedCode: string;
  startLine: number;
  endLine: number;
}

export interface AiInlineEditResponse {
  updatedCode: string;
}
