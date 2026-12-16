import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileCode2,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROVIDER_PRESETS,
  type AiSettingsView,
  type ChatTurn,
  type EditorContextPayload,
} from '@shared/ai-types';
import { bridge } from '../../lib/bridge';
import { ChatMessageItem, type ChatUiMessage } from './ChatMessageItem';

export interface QueuedAiPrompt {
  id: string;
  prompt: string;
  forceAttachContext?: boolean;
}

interface AiSidebarProps {
  isOpen: boolean;
  settings: AiSettingsView | null;
  activeContext: EditorContextPayload | null;
  queuedPrompt?: QueuedAiPrompt | null;
  onConsumeQueuedPrompt?: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  onApplyCode: (code: string) => void;
}

const MAX_CONTEXT_CHARS = 2500;
const MAX_HISTORY_MESSAGES = 4;

/**
 * Extracts up to MAX_CONTEXT_CHARS centered around the cursor line.
 */
function extractContextSnippet(content: string, cursorLine: number): string {
  if (content.length <= MAX_CONTEXT_CHARS) {
    return content;
  }

  const lines = content.split(/\r?\n/);
  const targetIdx = Math.max(0, Math.min(lines.length - 1, cursorLine - 1));

  let startIdx = targetIdx;
  let endIdx = targetIdx;
  let totalChars = lines[targetIdx].length;

  while (startIdx > 0 || endIdx < lines.length - 1) {
    let expanded = false;
    if (startIdx > 0) {
      const candidateLen = lines[startIdx - 1].length + 1;
      if (totalChars + candidateLen <= MAX_CONTEXT_CHARS) {
        startIdx -= 1;
        totalChars += candidateLen;
        expanded = true;
      }
    }
    if (endIdx < lines.length - 1) {
      const candidateLen = lines[endIdx + 1].length + 1;
      if (totalChars + candidateLen <= MAX_CONTEXT_CHARS) {
        endIdx += 1;
        totalChars += candidateLen;
        expanded = true;
      }
    }
    if (!expanded) break;
  }

  const snippet = lines.slice(startIdx, endIdx + 1).join('\n');
  return snippet.length > MAX_CONTEXT_CHARS
    ? snippet.slice(0, MAX_CONTEXT_CHARS)
    : snippet;
}

export function AiSidebar({
  isOpen,
  settings,
  activeContext,
  queuedPrompt,
  onConsumeQueuedPrompt,
  onClose,
  onOpenSettings,
  onApplyCode,
}: AiSidebarProps) {
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeAssistantIdRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatUiMessage[]>(messages);
  const activeContextRef = useRef<EditorContextPayload | null>(activeContext);
  const lastSentContextRef = useRef<{ filePath: string; content: string } | null>(null);
  const pendingPrevContextRef = useRef<{ filePath: string; content: string } | null | undefined>(
    undefined,
  );
  activeRequestIdRef.current = activeRequestId;
  messagesRef.current = messages;
  activeContextRef.current = activeContext;

  useEffect(() => {
    const unsub = bridge.ai.onStreamEvent((event) => {
      if (event.requestId !== activeRequestIdRef.current) return;

      const targetMsgId = activeAssistantIdRef.current;
      if (!targetMsgId) return;

      if (event.type === 'delta' && event.text) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetMsgId ? { ...m, content: m.content + event.text } : m,
          ),
        );
      } else if (event.type === 'done') {
        setMessages((prev) =>
          prev.map((m) => (m.id === targetMsgId ? { ...m, isStreaming: false } : m)),
        );
        pendingPrevContextRef.current = undefined;
        setActiveRequestId(null);
        activeAssistantIdRef.current = null;
      } else if (event.type === 'error') {
        if (pendingPrevContextRef.current !== undefined) {
          lastSentContextRef.current = pendingPrevContextRef.current;
          pendingPrevContextRef.current = undefined;
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetMsgId
              ? { ...m, isStreaming: false, error: event.error || 'AI request failed.' }
              : m,
          ),
        );
        setActiveRequestId(null);
        activeAssistantIdRef.current = null;
      }
    });

    return unsub;
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendChatMessage = useCallback(
    async (
      rawPrompt: string,
      options?: { forceAttachContext?: boolean; clearInput?: boolean },
    ) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || activeRequestIdRef.current) return;

      const history: ChatTurn[] = messagesRef.current
        .filter((m) => !m.error && m.content.trim().length > 0)
        .slice(-MAX_HISTORY_MESSAGES)
        .map((m) => ({ role: m.role, content: m.content }));

      const currentContext = activeContextRef.current;
      const prevContext = lastSentContextRef.current;
      const shouldAttachContext =
        currentContext !== null &&
        (Boolean(options?.forceAttachContext) ||
          !prevContext ||
          prevContext.filePath !== currentContext.filePath ||
          prevContext.content !== currentContext.content);

      let contextPayload: EditorContextPayload | undefined;
      if (shouldAttachContext && currentContext) {
        const snippet = extractContextSnippet(
          currentContext.content,
          currentContext.cursorLine,
        );
        const remainingForSelection = Math.max(0, MAX_CONTEXT_CHARS - snippet.length);
        const boundedSelection =
          currentContext.selection && remainingForSelection > 0
            ? currentContext.selection.slice(0, remainingForSelection)
            : undefined;

        contextPayload = {
          ...currentContext,
          content: snippet,
          selection: boundedSelection,
        };
        lastSentContextRef.current = {
          filePath: currentContext.filePath,
          content: currentContext.content,
        };
        pendingPrevContextRef.current = prevContext;
      } else {
        pendingPrevContextRef.current = undefined;
      }

      const contextLabel = contextPayload
        ? `${contextPayload.relativePath} : Ln ${contextPayload.cursorLine}`
        : undefined;

      const userMsg: ChatUiMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        contextLabel,
      };

      const assistantMsgId = `a-${Date.now()}`;
      const assistantMsg: ChatUiMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        isStreaming: true,
      };

      activeAssistantIdRef.current = assistantMsgId;
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      if (options?.clearInput) {
        setPrompt('');
      }

      try {
        const { requestId } = await bridge.ai.startChat({
          prompt: trimmed,
          history,
          context: contextPayload,
        });
        setActiveRequestId(requestId);
      } catch (err: unknown) {
        if (shouldAttachContext) {
          lastSentContextRef.current = prevContext;
        }
        pendingPrevContextRef.current = undefined;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  isStreaming: false,
                  error: err instanceof Error ? err.message : 'Unable to start AI chat.',
                }
              : m,
          ),
        );
        activeAssistantIdRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!isOpen || !queuedPrompt || activeRequestId) return;
    onConsumeQueuedPrompt?.();
    void sendChatMessage(queuedPrompt.prompt, {
      forceAttachContext: queuedPrompt.forceAttachContext,
      clearInput: false,
    });
  }, [activeRequestId, isOpen, onConsumeQueuedPrompt, queuedPrompt, sendChatMessage]);

  const handleSend = () => {
    void sendChatMessage(prompt, { clearInput: true });
  };

  const handleStop = () => {
    if (!activeRequestId) return;
    void bridge.ai.cancelStream(activeRequestId);
  };

  if (!isOpen) return null;

  const hasApiKey = settings
    ? settings.configuredProviders.includes(settings.provider)
    : false;

  return (
    <aside
      aria-label="AI Assistant"
      className="flex w-80 lg:w-96 shrink-0 flex-col border-l border-ide-border bg-ide-surface"
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border px-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-ide-accent" aria-hidden="true" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ide-text">
            AI Assistant
          </span>
          {settings && (
            <span className="truncate rounded bg-ide-elevated px-1.5 py-0.5 font-mono text-[10px] text-ide-muted">
              {settings.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open AI settings"
            className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              lastSentContextRef.current = null;
            }}
            disabled={messages.length === 0 || Boolean(activeRequestId)}
            aria-label="Clear chat"
            className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text disabled:opacity-40 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant"
            className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Missing API Key Prompt */}
      {settings && !hasApiKey && (
        <div className="flex items-center justify-between gap-2 border-b border-ide-border bg-ide-elevated px-3 py-2 text-xs">
          <span className="text-ide-muted">
            Add a {PROVIDER_PRESETS[settings.provider].label} API key to chat.
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded bg-ide-accent px-2 py-1 text-[11px] font-medium text-white hover:bg-ide-accent-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            Configure
          </button>
        </div>
      )}

      {/* Chat Messages */}
      <div
        ref={scrollRef}
        className="ide-scroller min-h-0 flex-1 space-y-4 overflow-y-auto p-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <Sparkles className="h-6 w-6 text-ide-accent/80" aria-hidden="true" />
            <p className="text-xs font-medium text-ide-text">
              Ask about your active file
            </p>
            <p className="text-[11px] leading-relaxed text-ide-muted">
              Your open file&apos;s code and cursor line are automatically included. Select code and press{' '}
              <kbd className="rounded border border-ide-border bg-ide-elevated px-1 py-0.5 font-mono text-[10px]">
                Ctrl+K
              </kbd>{' '}
              for inline diffs.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatMessageItem
              key={msg.id}
              message={msg}
              canApplyCode={Boolean(activeContext)}
              onApplyCode={onApplyCode}
            />
          ))
        )}
      </div>

      {/* Context Indicator & Prompt Composer */}
      <div className="shrink-0 border-t border-ide-border bg-ide-surface p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-ide-muted">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
          {activeContext ? (
            <span className="truncate font-mono">
              {activeContext.relativePath} : Ln {activeContext.cursorLine}
              {activeContext.selection ? ' (selection)' : ''}
            </span>
          ) : (
            <span className="text-ide-subtle">No active file context</span>
          )}
        </div>

        <div className="flex flex-col gap-2 rounded-md border border-ide-border bg-ide-bg p-2 focus-within:border-ide-accent">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ask AI about this file... (Enter to send)"
            aria-label="AI chat prompt"
            className="w-full resize-none bg-transparent text-xs text-ide-text placeholder:text-ide-subtle focus:outline-none"
          />

          <div className="flex items-center justify-between">
            <span className="text-[10px] text-ide-subtle">
              Shift+Enter for newline
            </span>
            {activeRequestId ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1 rounded bg-ide-danger/20 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-ide-danger/30 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim()}
                onClick={() => void handleSend()}
                className="inline-flex items-center gap-1 rounded bg-ide-accent px-2.5 py-1 text-[11px] font-medium text-white hover:bg-ide-accent-hover disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <Send className="h-3 w-3" aria-hidden="true" />
                <span>Send</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
