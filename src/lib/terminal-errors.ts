const ANSI_ESCAPE_REGEX =
  // Matches OSC sequences, CSI sequences, and 2-byte ESC sequences.
  // Note: OSC/CSI must precede the single-char ESC fallback; `\\-` must not span `]` (ASCII 93).
  // eslint-disable-next-line no-control-regex
  /\x1B(?:\][^\x07\x1B]*(?:\x07|\x1B\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\^_])/g;

// eslint-disable-next-line no-control-regex
const STRAY_CONTROL_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const TERMINAL_ERROR_PATTERN =
  /(?:\b(?:SyntaxError|TypeError|ReferenceError)\b|Error:|Failed to compile|ERR!|Command failed)/;

export const MAX_BUFFERED_TERMINAL_LINES = 80;
export const DEFAULT_TERMINAL_ERROR_LINES = 25;

/**
 * Strips ANSI escape sequences and stray control characters from PTY output.
 */
export function stripAnsiCodes(input: string): string {
  return input.replace(ANSI_ESCAPE_REGEX, '').replace(STRAY_CONTROL_REGEX, '');
}

/**
 * Returns true if a clean (ANSI-free) terminal line matches a runtime or build failure pattern.
 */
export function isTerminalErrorLine(cleanLine: string): boolean {
  return TERMINAL_ERROR_PATTERN.test(cleanLine);
}

function resolveCarriageReturns(segment: string): string {
  if (!segment.includes('\r')) return segment;
  const parts = segment.split('\r');
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (parts[i].length > 0) return parts[i];
  }
  return '';
}

/**
 * Buffers recent clean output lines from a PTY stream and detects failure patterns.
 */
export class TerminalOutputMonitor {
  private lines: string[] = [];
  private partial = '';

  pushChunk(rawChunk: string): boolean {
    const cleaned = stripAnsiCodes(rawChunk).replace(/\r\n/g, '\n');
    const combined = `${this.partial}${cleaned}`;
    const segments = combined.split('\n');
    this.partial = resolveCarriageReturns(segments.pop() ?? '');

    let detectedError = false;

    for (const rawLine of segments) {
      const resolvedLine = resolveCarriageReturns(rawLine);
      this.lines.push(resolvedLine);
      if (isTerminalErrorLine(resolvedLine)) {
        detectedError = true;
      }
    }

    if (this.lines.length > MAX_BUFFERED_TERMINAL_LINES) {
      this.lines = this.lines.slice(-MAX_BUFFERED_TERMINAL_LINES);
    }

    if (this.partial && isTerminalErrorLine(this.partial)) {
      detectedError = true;
    }

    return detectedError;
  }

  getRecentOutput(maxLines = DEFAULT_TERMINAL_ERROR_LINES): string {
    const all = this.partial.trim().length > 0 ? [...this.lines, this.partial] : [...this.lines];
    while (all.length > 0 && all[all.length - 1].trim().length === 0) {
      all.pop();
    }
    const recent = all.slice(-maxLines);
    while (recent.length > 0 && recent[0].trim().length === 0) {
      recent.shift();
    }
    return recent.join('\n');
  }

  clear(): void {
    this.lines = [];
    this.partial = '';
  }
}
