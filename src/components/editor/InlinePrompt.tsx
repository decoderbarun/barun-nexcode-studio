import { useEffect, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';

interface InlinePromptProps {
  top: number;
  left: number;
  startLine: number;
  endLine: number;
  initialInstruction?: string;
  loading: boolean;
  error: string | null;
  onSubmit: (instruction: string) => void;
  onCancel: () => void;
  onOpenSettings: () => void;
}

export function InlinePrompt({
  top,
  left,
  startLine,
  endLine,
  initialInstruction,
  loading,
  error,
  onSubmit,
  onCancel,
  onOpenSettings,
}: InlinePromptProps) {
  const [instruction, setInstruction] = useState(initialInstruction ?? '');

  useEffect(() => {
    if (initialInstruction !== undefined) {
      setInstruction(initialInstruction);
    }
  }, [initialInstruction]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!instruction.trim() || loading) return;
    onSubmit(instruction.trim());
  };

  return (
    <div
      role="region"
      aria-label="Inline AI edit prompt"
      style={{ top: `${top}px`, left: `${left}px` }}
      className="absolute z-30 w-[440px] max-w-[calc(100%-24px)] rounded-lg border border-ide-border bg-ide-surface p-2.5 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-ide-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-ide-text">
            <Sparkles className="h-3.5 w-3.5 text-ide-accent" aria-hidden="true" />
            <span>
              Edit Lines {startLine}
              {endLine !== startLine ? `–${endLine}` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel inline edit"
            className="rounded p-0.5 text-ide-muted hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            autoFocus
            disabled={loading}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onCancel();
              }
            }}
            placeholder="Describe edit... (Enter to generate, Esc to cancel)"
            className="min-w-0 flex-1 rounded border border-ide-border bg-ide-bg px-2.5 py-1.5 text-xs text-ide-text placeholder:text-ide-subtle focus:border-ide-accent focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!instruction.trim() || loading}
            className="inline-flex shrink-0 items-center gap-1.5 rounded bg-ide-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-ide-accent-hover disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Generating</span>
              </>
            ) : (
              <span>Generate</span>
            )}
          </button>
        </div>

        {error && (
          <div className="flex items-center justify-between gap-2 rounded border border-ide-danger/40 bg-ide-danger/10 px-2 py-1 text-[11px] text-red-300">
            <span className="truncate">{error}</span>
            {error.toLowerCase().includes('api key') && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 rounded bg-ide-elevated px-2 py-0.5 text-[10px] font-medium text-ide-text hover:bg-ide-hover"
              >
                Open Settings
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
