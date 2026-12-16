import crypto from 'node:crypto';
import type { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import {
  PROVIDER_PRESETS,
  type AiChatRequest,
  type AiInlineEditRequest,
  type AiInlineEditResponse,
  type AiProvider,
  type ChatTurn,
  type ProviderModelPreset,
} from '@shared/ai-types';
import { getActiveAiCredentials, getProviderApiKey } from './secret-store';

const activeStreams = new Map<string, AbortController>();

const MAX_CONTEXT_CHARS = 2500;
const MAX_CHAT_HISTORY = 4;
const GROQ_MAX_TOKENS = 1024;

function buildChatSystemPrompt(request: AiChatRequest): string {
  const lines = [
    'You are an expert AI coding assistant embedded in a desktop IDE.',
    'Give concise, accurate answers. When providing code changes or snippets, use fenced markdown code blocks with the appropriate language tag.',
  ];

  if (request.context) {
    const ctx = request.context;
    const boundedContent =
      ctx.content.length > MAX_CONTEXT_CHARS
        ? ctx.content.slice(0, MAX_CONTEXT_CHARS)
        : ctx.content;

    lines.push(
      '',
      'Active Editor Context:',
      `- File: ${ctx.relativePath || ctx.filePath}`,
      `- Language: ${ctx.language}`,
      `- Cursor Line: ${ctx.cursorLine}`,
    );

    const remaining = Math.max(0, MAX_CONTEXT_CHARS - boundedContent.length);
    if (
      ctx.selection &&
      ctx.selection.trim().length > 0 &&
      ctx.selection !== boundedContent &&
      remaining > 0
    ) {
      lines.push(
        '',
        'Selected Code:',
        `\`\`\`${ctx.language}`,
        ctx.selection.slice(0, remaining),
        '```',
      );
    }

    lines.push('', 'Code Snippet:', `\`\`\`${ctx.language}`, boundedContent, '```');
  }

  return lines.join('\n');
}

function getOpenAiCompatibleEndpoint(provider: AiProvider): string {
  if (provider === 'openai') {
    return 'https://api.openai.com/v1/chat/completions';
  }
  if (provider === 'groq') {
    return 'https://api.groq.com/openai/v1/chat/completions';
  }
  throw new Error(`Unsupported OpenAI-compatible provider: ${provider}`);
}

async function consumeSseStream(
  response: Response,
  onEventData: (data: string) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Empty response stream from AI provider.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      onEventData(payload);
    }
  }

  const tail = buffer.trim();
  if (tail.startsWith('data:')) {
    const payload = tail.slice(5).trim();
    if (payload && payload !== '[DONE]') {
      onEventData(payload);
    }
  }
}

async function extractProviderError(response: Response): Promise<string> {
  const statusInfo = `HTTP ${response.status}`;
  try {
    const text = await response.text();
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'string') return `${statusInfo}: ${parsed.error}`;
    if (parsed.error?.message) return `${statusInfo}: ${parsed.error.message}`;
    if (parsed.message) return `${statusInfo}: ${parsed.message}`;
    return text ? `${statusInfo}: ${text.slice(0, 300)}` : statusInfo;
  } catch {
    return statusInfo;
  }
}

async function streamGeminiChat(
  model: string,
  apiKey: string,
  systemPrompt: string,
  turns: ChatTurn[],
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<void> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:streamGenerateContent?alt=sse`;

  const contents = turns.map((turn) => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: turn.content }],
  }));

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.2 },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await extractProviderError(response));
  }

  await consumeSseStream(response, (data) => {
    const parsed = JSON.parse(data) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const parts = parsed.candidates?.[0]?.content?.parts;
    if (!parts) return;
    for (const part of parts) {
      if (part.text) onDelta(part.text);
    }
  });
}

async function streamOpenAiCompatibleChat(
  provider: AiProvider,
  model: string,
  apiKey: string,
  systemPrompt: string,
  turns: ChatTurn[],
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<void> {
  const url = getOpenAiCompatibleEndpoint(provider);
  const messages = [
    { role: 'system', content: systemPrompt },
    ...turns.map((t) => ({ role: t.role, content: t.content })),
  ];

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: 0.2,
      ...(provider === 'groq' ? { max_tokens: GROQ_MAX_TOKENS } : {}),
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await extractProviderError(response));
  }

  await consumeSseStream(response, (data) => {
    const parsed = JSON.parse(data) as {
      choices?: Array<{ delta?: { content?: string } }>;
    };
    const delta = parsed.choices?.[0]?.delta?.content;
    if (delta) onDelta(delta);
  });
}

export function startChatStream(
  getMainWindow: () => BrowserWindow | null,
  request: AiChatRequest,
): { requestId: string } {
  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  activeStreams.set(requestId, controller);

  const emit = (payload: { type: 'delta' | 'done' | 'error'; text?: string; error?: string }) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.AI_STREAM_EVENT, {
        requestId,
        ...payload,
      });
    }
  };

  void (async () => {
    try {
      const { provider, model, apiKey } = getActiveAiCredentials();
      const systemPrompt = buildChatSystemPrompt(request);
      const turns: ChatTurn[] = [
        ...request.history.slice(-MAX_CHAT_HISTORY),
        { role: 'user', content: request.prompt },
      ];

      if (provider === 'gemini') {
        await streamGeminiChat(model, apiKey, systemPrompt, turns, controller.signal, (text) =>
          emit({ type: 'delta', text }),
        );
      } else {
        await streamOpenAiCompatibleChat(
          provider,
          model,
          apiKey,
          systemPrompt,
          turns,
          controller.signal,
          (text) => emit({ type: 'delta', text }),
        );
      }

      emit({ type: 'done' });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        emit({ type: 'done' });
      } else {
        emit({
          type: 'error',
          error: err instanceof Error ? err.message : 'AI request failed.',
        });
      }
    } finally {
      activeStreams.delete(requestId);
    }
  })();

  return { requestId };
}

export function cancelChatStream(requestId: string): void {
  const controller = activeStreams.get(requestId);
  if (controller) {
    controller.abort();
    activeStreams.delete(requestId);
  }
}

function stripOuterCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/);
  return match ? match[1] : raw;
}

export async function runInlineEdit(
  request: AiInlineEditRequest,
): Promise<AiInlineEditResponse> {
  const { provider, model, apiKey } = getActiveAiCredentials();

  const systemPrompt = [
    'You are a precise code editing engine.',
    'Modify ONLY the selected code according to the user instruction.',
    'Return ONLY the replacement code for the selected lines—no explanations, no markdown code fences, no surrounding context lines.',
    'Preserve indentation and style consistent with the file.',
  ].join(' ');

  const userPrompt = [
    `File: ${request.filePath}`,
    `Language: ${request.language}`,
    `Selected Lines: ${request.startLine}-${request.endLine}`,
    '',
    'Full File Context:',
    `\`\`\`${request.language}`,
    request.fullContent,
    '```',
    '',
    'Selected Code to Replace:',
    `\`\`\`${request.language}`,
    request.selectedCode,
    '```',
    '',
    `Instruction: ${request.instruction}`,
  ].join('\n');

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.1 },
      }),
    });

    if (!response.ok) {
      throw new Error(await extractProviderError(response));
    }

    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText =
      json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';

    return { updatedCode: stripOuterCodeFences(rawText) };
  }

  const url = getOpenAiCompatibleEndpoint(provider);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      ...(provider === 'groq' ? { max_tokens: GROQ_MAX_TOKENS } : {}),
    }),
  });

  if (!response.ok) {
    throw new Error(await extractProviderError(response));
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawText = json.choices?.[0]?.message?.content ?? '';
  return { updatedCode: stripOuterCodeFences(rawText) };
}

export async function fetchAvailableModels(
  provider: AiProvider,
  apiKeyOverride?: string,
): Promise<ProviderModelPreset[]> {
  const trimmedOverride = typeof apiKeyOverride === 'string' ? apiKeyOverride.trim() : '';
  const apiKey = trimmedOverride || getProviderApiKey(provider);

  if (!apiKey) {
    throw new Error(
      `Enter or save a ${PROVIDER_PRESETS[provider].label} API key first to fetch available models.`,
    );
  }

  if (provider === 'groq') {
    const response = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      throw new Error(await extractProviderError(response));
    }

    const json = (await response.json()) as {
      data?: Array<{ id?: string; active?: boolean }>;
    };

    const models = (json.data ?? [])
      .filter((item) => typeof item.id === 'string' && item.id.length > 0 && item.active !== false)
      .map((item) => ({
        id: item.id as string,
        label: item.id as string,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    return models;
  }

  if (provider === 'openai') {
    const response = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      throw new Error(await extractProviderError(response));
    }

    const json = (await response.json()) as {
      data?: Array<{ id?: string }>;
    };

    return (json.data ?? [])
      .filter(
        (item) =>
          typeof item.id === 'string' &&
          /^(gpt-|o1|o3|o4|chatgpt-)/i.test(item.id),
      )
      .map((item) => ({
        id: item.id as string,
        label: item.id as string,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    method: 'GET',
    headers: { 'x-goog-api-key': apiKey },
  });

  if (!response.ok) {
    throw new Error(await extractProviderError(response));
  }

  const json = (await response.json()) as {
    models?: Array<{
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }>;
  };

  return (json.models ?? [])
    .filter(
      (item) =>
        typeof item.name === 'string' &&
        item.supportedGenerationMethods?.includes('generateContent'),
    )
    .map((item) => {
      const id = (item.name as string).replace(/^models\//, '');
      return {
        id,
        label: item.displayName || id,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
