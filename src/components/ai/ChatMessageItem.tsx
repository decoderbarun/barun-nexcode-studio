import { useState } from 'react';
import { Check, Copy, FileInput } from 'lucide-react';

export interface ChatUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  contextLabel?: string;
  isStreaming?: boolean;
  error?: string;
}

interface MessageSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

function parseMessageSegments(raw: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;

  for (const match of raw.matchAll(fenceRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      const prose = raw.slice(lastIndex, start).trim();
      if (prose) {
        segments.push({ type: 'text', content: prose });
      }
    }
    segments.push({
      type: 'code',
      language: match[1] || 'text',
      content: match[2].replace(/\r?\n$/, ''),
    });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < raw.length) {
    const tail = raw.slice(lastIndex).trim();
    if (tail) {
      segments.push({ type: 'text', content: tail });
    }
  }

  return segments;
}

interface ChatMessageItemProps {
  message: ChatUiMessage;
  canApplyCode: boolean;
  onApplyCode: (code: string) => void;
}

export function ChatMessageItem({
  message,
  canApplyCode,
  onApplyCode,
}: ChatMessageItemProps) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [appliedIndex, setAppliedIndex] = useState<number | null>(null);

  const handleCopy = async (code: string, index: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex(null), 1500);
    } catch {
      // Clipboard write may fail if document is unfocused.
    }
  };

  const handleApply = (code: string, index: number) => {
    onApplyCode(code);
    setAppliedIndex(index);
    window.setTimeout(() => setAppliedIndex(null), 1500);
  };

  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        {message.contextLabel && (
          <span className="rounded bg-ide-elevated px-1.5 py-0.5 font-mono text-[10px] text-ide-muted">
            {message.contextLabel}
          </span>
        )}
        <div className="max-w-[92%] whitespace-pre-wrap rounded-lg bg-ide-accent/20 border border-ide-accent/30 px-3 py-2 text-xs leading-relaxed text-ide-text">
          {message.content}
        </div>
      </div>
    );
  }

  const segments = parseMessageSegments(message.content);

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="w-full space-y-2 text-xs leading-relaxed text-ide-text">
        {segments.length === 0 && message.isStreaming && (
          <span className="text-ide-muted italic">Thinking...</span>
        )}

        {segments.map((segment, index) =>
          segment.type === 'text' ? (
            <p key={index} className="whitespace-pre-wrap break-words text-ide-text/95">
              {segment.content}
            </p>
          ) : (
            <div
              key={index}
              className="overflow-hidden rounded-md border border-ide-border bg-ide-bg"
            >
              <div className="flex items-center justify-between border-b border-ide-border bg-ide-elevated px-2.5 py-1">
                <span className="font-mono text-[10px] uppercase text-ide-muted">
                  {segment.language || 'code'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(segment.content, index)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ide-muted hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                  >
                    {copiedIndex === index ? (
                      <>
                        <Check className="h-3 w-3 text-ide-success" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!canApplyCode}
                    onClick={() => handleApply(segment.content, index)}
                    className="inline-flex items-center gap-1 rounded bg-ide-accent/20 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition-colors hover:bg-ide-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                  >
                    {appliedIndex === index ? (
                      <>
                        <Check className="h-3 w-3 text-ide-success" aria-hidden="true" />
                        <span>Applied</span>
                      </>
                    ) : (
                      <>
                        <FileInput className="h-3 w-3" aria-hidden="true" />
                        <span>Apply Code</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <pre className="ide-scroller overflow-x-auto p-2.5 font-mono text-[11px] leading-5 text-ide-text">
                <code>{segment.content}</code>
              </pre>
            </div>
          ),
        )}

        {message.error && (
          <div
            role="alert"
            className="rounded border border-ide-danger/40 bg-ide-danger/10 px-2.5 py-1.5 text-[11px] text-red-300"
          >
            {message.error}
          </div>
        )}
      </div>
    </div>
  );
}
