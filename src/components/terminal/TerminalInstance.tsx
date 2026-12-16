import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { TerminalSessionInfo } from '@shared/types';
import { bridge } from '../../lib/bridge';
import {
  DEFAULT_TERMINAL_ERROR_LINES,
  TerminalOutputMonitor,
} from '../../lib/terminal-errors';

export interface TerminalInstanceHandle {
  sendCommand: (command: string) => void;
  clear: () => void;
  focus: () => void;
  getRecentOutput: (maxLines?: number) => string;
}

interface TerminalInstanceProps {
  paneId: string;
  cwd?: string;
  isActive: boolean;
  isPanelOpen: boolean;
  onSessionReady: (paneId: string, info: TerminalSessionInfo) => void;
  onSessionExit: (paneId: string, exitCode: number) => void;
  onError: (message: string) => void;
  onErrorDetected?: (paneId: string) => void;
}

export const TerminalInstance = forwardRef<TerminalInstanceHandle, TerminalInstanceProps>(
  function TerminalInstance(
    { paneId, cwd, isActive, isPanelOpen, onSessionReady, onSessionExit, onError, onErrorDetected },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const ptyIdRef = useRef<string | null>(null);
    const pendingCommandsRef = useRef<string[]>([]);
    const monitorRef = useRef<TerminalOutputMonitor>(new TerminalOutputMonitor());

    const onSessionReadyRef = useRef(onSessionReady);
    onSessionReadyRef.current = onSessionReady;

    const onSessionExitRef = useRef(onSessionExit);
    onSessionExitRef.current = onSessionExit;

    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const onErrorDetectedRef = useRef(onErrorDetected);
    onErrorDetectedRef.current = onErrorDetected;

    useImperativeHandle(
      ref,
      () => ({
        sendCommand(command: string) {
          if (ptyIdRef.current) {
            bridge.terminal.write(ptyIdRef.current, `${command}\r`);
            termRef.current?.focus();
          } else {
            pendingCommandsRef.current.push(command);
          }
        },
        clear() {
          monitorRef.current.clear();
          termRef.current?.clear();
        },
        focus() {
          termRef.current?.focus();
        },
        getRecentOutput(maxLines = DEFAULT_TERMINAL_ERROR_LINES) {
          return monitorRef.current.getRecentOutput(maxLines);
        },
      }),
      [],
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let disposed = false;
      let rafId: number | null = null;

      const term = new Terminal({
        cursorBlink: true,
        cursorStyle: 'bar',
        fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
        fontSize: 13,
        lineHeight: 1.35,
        scrollback: 5000,
        theme: {
          background: '#0d1117',
          foreground: '#e6edf3',
          cursor: '#58a6ff',
          cursorAccent: '#0d1117',
          selectionBackground: 'rgba(59, 130, 246, 0.3)',
          black: '#484f58',
          red: '#ff7b72',
          green: '#3fb950',
          yellow: '#d29922',
          blue: '#58a6ff',
          magenta: '#bc8cff',
          cyan: '#39c5cf',
          white: '#b1bac4',
          brightBlack: '#6e7681',
          brightRed: '#ffa198',
          brightGreen: '#56d364',
          brightYellow: '#e3b341',
          brightBlue: '#79c0ff',
          brightMagenta: '#d2a8ff',
          brightCyan: '#56d4dd',
          brightWhite: '#f0f6fc',
        },
      });

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(container);

      try {
        fitAddon.fit();
      } catch {
        // Container may not have dimensions yet.
      }

      termRef.current = term;
      fitAddonRef.current = fitAddon;

      const unsubData = bridge.terminal.onData((event) => {
        if (!disposed && event.id === ptyIdRef.current) {
          term.write(event.data);
          if (monitorRef.current.pushChunk(event.data)) {
            onErrorDetectedRef.current?.(paneId);
          }
        }
      });

      const unsubExit = bridge.terminal.onExit((event) => {
        if (!disposed && event.id === ptyIdRef.current) {
          term.writeln(`\r\n\x1b[90m[Process exited with code ${event.exitCode}]\x1b[0m`);
          ptyIdRef.current = null;
          onSessionExitRef.current(paneId, event.exitCode);
        }
      });

      const inputDisposable = term.onData((data) => {
        if (ptyIdRef.current) {
          bridge.terminal.write(ptyIdRef.current, data);
        }
      });

      const syncSize = () => {
        if (disposed || container.clientWidth === 0 || container.clientHeight === 0) return;
        try {
          fitAddon.fit();
          if (ptyIdRef.current) {
            void bridge.terminal.resize(ptyIdRef.current, term.cols, term.rows);
          }
        } catch {
          // Ignore transient fit errors during panel collapse.
        }
      };

      const resizeObserver = new ResizeObserver(() => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(syncSize);
      });
      resizeObserver.observe(container);

      bridge.terminal
        .create({
          cols: term.cols || 80,
          rows: term.rows || 24,
          cwd,
        })
        .then((info) => {
          if (disposed) {
            void bridge.terminal.kill(info.id);
            return;
          }
          ptyIdRef.current = info.id;
          onSessionReadyRef.current(paneId, info);
          syncSize();
          if (pendingCommandsRef.current.length > 0) {
            for (const cmd of pendingCommandsRef.current) {
              bridge.terminal.write(info.id, `${cmd}\r`);
            }
            pendingCommandsRef.current = [];
          }
        })
        .catch((err: unknown) => {
          if (!disposed) {
            const message =
              err instanceof Error ? err.message : 'Failed to start terminal session.';
            term.writeln(`\x1b[31m${message}\x1b[0m`);
            onErrorRef.current(message);
          }
        });

      return () => {
        disposed = true;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        inputDisposable.dispose();
        unsubData();
        unsubExit();
        const activePtyId = ptyIdRef.current;
        ptyIdRef.current = null;
        if (activePtyId) {
          void bridge.terminal.kill(activePtyId);
        }
        term.dispose();
        termRef.current = null;
        fitAddonRef.current = null;
      };
    }, [paneId, cwd]);

    useEffect(() => {
      if (!isActive || !isPanelOpen) return;
      const id = window.requestAnimationFrame(() => {
        const container = containerRef.current;
        const fitAddon = fitAddonRef.current;
        const term = termRef.current;
        if (!container || !fitAddon || !term) return;
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          try {
            fitAddon.fit();
            if (ptyIdRef.current) {
              void bridge.terminal.resize(ptyIdRef.current, term.cols, term.rows);
            }
          } catch {
            // Ignore fit errors when hidden.
          }
        }
        term.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }, [isActive, isPanelOpen]);

    return (
      <div
        ref={containerRef}
        className="h-full min-w-0 flex-1 px-2 py-1.5"
      />
    );
  },
);
