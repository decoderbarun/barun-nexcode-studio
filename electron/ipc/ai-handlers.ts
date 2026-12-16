import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { AiChatRequest, AiInlineEditRequest } from '@shared/ai-types';
import {
  cancelChatStream,
  fetchAvailableModels,
  runInlineEdit,
  startChatStream,
} from '../services/ai-gateway';
import { isValidProvider } from '../services/secret-store';

export function registerAiHandlers(
  getMainWindow: () => BrowserWindow | null,
): void {
  ipcMain.handle(IPC_CHANNELS.AI_START_CHAT, async (_event, rawRequest: unknown) => {
    if (!rawRequest || typeof rawRequest !== 'object') {
      throw new Error('Invalid AI chat request.');
    }
    const req = rawRequest as Partial<AiChatRequest>;
    if (typeof req.prompt !== 'string' || req.prompt.trim().length === 0) {
      throw new Error('Prompt cannot be empty.');
    }

    const history = Array.isArray(req.history)
      ? req.history.filter(
          (item) =>
            item &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string',
        )
      : [];

    return startChatStream(getMainWindow, {
      prompt: req.prompt,
      history,
      context: req.context,
    });
  });

  ipcMain.handle(IPC_CHANNELS.AI_CANCEL_STREAM, async (_event, requestId: unknown) => {
    if (typeof requestId !== 'string' || requestId.trim().length === 0) {
      return;
    }
    cancelChatStream(requestId);
  });

  ipcMain.handle(IPC_CHANNELS.AI_INLINE_EDIT, async (_event, rawRequest: unknown) => {
    if (!rawRequest || typeof rawRequest !== 'object') {
      throw new Error('Invalid inline edit request.');
    }
    const req = rawRequest as Partial<AiInlineEditRequest>;
    if (typeof req.instruction !== 'string' || req.instruction.trim().length === 0) {
      throw new Error('Edit instruction cannot be empty.');
    }
    if (typeof req.selectedCode !== 'string' || typeof req.fullContent !== 'string') {
      throw new Error('Missing code context for inline edit.');
    }

    return runInlineEdit({
      instruction: req.instruction,
      filePath: typeof req.filePath === 'string' ? req.filePath : 'untitled',
      language: typeof req.language === 'string' ? req.language : 'plaintext',
      fullContent: req.fullContent,
      selectedCode: req.selectedCode,
      startLine: typeof req.startLine === 'number' ? req.startLine : 1,
      endLine: typeof req.endLine === 'number' ? req.endLine : 1,
    });
  });

  ipcMain.handle(
    IPC_CHANNELS.AI_FETCH_MODELS,
    async (_event, provider: unknown, apiKey?: unknown) => {
      if (!isValidProvider(provider)) {
        throw new Error('Unsupported AI provider.');
      }
      const keyOverride = typeof apiKey === 'string' ? apiKey : undefined;
      return fetchAvailableModels(provider, keyOverride);
    },
  );
}
