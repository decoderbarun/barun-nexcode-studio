# AI-Powered Desktop IDE — Architecture & Specification

## 1. Overview

This document defines the architecture, security model, repository structure, and 4-milestone implementation plan for a cross-platform, AI-powered desktop Integrated Development Environment (IDE).

### Core Technology Stack
- **Desktop Runtime:** Electron (Main, Preload, and Renderer process separation)
- **UI Framework:** React 18+ with TypeScript (strict mode)
- **Build & Bundling:** Vite (Renderer HMR/bundling + Main/Preload compilation)
- **Styling:** Tailwind CSS (utility-first dark/light theme tokens)
- **Code Editor:** Monaco Editor (syntax highlighting, IntelliSense, multi-cursor, diff editor, web workers)
- **AI Layer:** Main-process AI Gateway (provider-agnostic adapter supporting streaming chat, inline edits, and workspace-aware context retrieval)

---

## 2. High-Level Architecture

The application follows Electron's multi-process model so that UI rendering stays responsive and untrusted or complex web content remains strictly isolated from OS, filesystem, and credential access.

```text
+-----------------------------------------------------------------------+
| Renderer Process (src/ - React + Tailwind + Monaco Editor)            |
|  - Workbench UI (Explorer, Tabs, Monaco, Diff View, AI Panel, Term)   |
|  - Local UI State (Zustand / Context)                                 |
|  - Calls typed API exposed via window.ideBridge                       |
+-----------------------------------+-----------------------------------+
                                    | contextBridge (strict allowlist)
+-----------------------------------v-----------------------------------+
| Preload Script (electron/preload.ts)                                  |
|  - contextIsolation: true, sandbox: true, nodeIntegration: false      |
|  - Exposes narrow, typed invoke/subscribe methods                     |
+-----------------------------------+-----------------------------------+
                                    | IPC (ipcMain / webContents.send)
+-----------------------------------v-----------------------------------+
| Main Process (electron/main.ts + electron/services/)                  |
|  - Window Lifecycle & Native Menus / Dialogs                          |
|  - Workspace FS Service (path-jailed read/write/watch)                |
|  - AI Gateway Service (API keys via safeStorage, streaming, tools)    |
|  - Search & Indexing Service (ripgrep / file tree indexing)           |
|  - PTY / Terminal Service (node-pty session management)               |
+-----------------------------------------------------------------------+
```

### Process Responsibilities
1. **Main Process (`electron/`)**
   - Owns all privileged operations: filesystem I/O, directory watching, OS keychain encryption (`safeStorage`), spawning child processes/PTYs, and outbound HTTPS calls to AI model providers.
   - Enforces workspace boundaries and validates every IPC payload before executing any OS operation.
2. **Preload Script (`electron/preload.ts`)**
   - Acts as the sole trust boundary between Renderer and Main.
   - Exposes a minimal, strongly-typed `window.ideBridge` object via `contextBridge.exposeInMainWorld`.
3. **Renderer Process (`src/`)**
   - Pure browser-sandboxed React application.
   - Hosts Monaco Editor instances (and Monaco's dedicated Web Workers for TypeScript/JSON/CSS/HTML language services), UI state, and streaming UI consumers.
   - Never imports Node.js built-ins (`fs`, `path`, `child_process`) or holds raw AI provider API keys.
4. **Shared Contracts (`shared/`)**
   - Shared TypeScript interfaces for IPC channels, request/response DTOs, AI stream events, file-tree nodes, and editor diff patches.

---

## 3. Folder Structure

```text
.
├── SPEC.md
├── package.json
├── tsconfig.json                 # Renderer TypeScript config
├── tsconfig.node.json            # Main / Preload / Vite TypeScript config
├── vite.config.ts                # Vite build & Electron dev integration
├── tailwind.config.ts            # Theme tokens, editor font families, colors
├── postcss.config.js
├── index.html                    # Renderer entry with strict CSP meta/headers
│
├── shared/                       # Process-agnostic TypeScript contracts
│   ├── ipc-channels.ts           # Canonical channel name constants
│   ├── types.ts                  # FileNode, TabState, DiffPatch, TerminalEvent
│   └── ai-types.ts               # ChatMessage, StreamChunk, ContextItem, ModelConfig
│
├── electron/                     # Main & Preload process code
│   ├── main.ts                   # App lifecycle, BrowserWindow creation, CSP, security hooks
│   ├── preload.ts                # contextBridge exposure (window.ideBridge)
│   ├── ipc/                      # Modular IPC handler registration
│   │   ├── register-handlers.ts
│   │   ├── fs-handlers.ts
│   │   ├── ai-handlers.ts
│   │   ├── terminal-handlers.ts
│   │   └── settings-handlers.ts
│   └── services/                 # Privileged domain services
│       ├── path-guard.ts         # Workspace root confinement & canonicalization
│       ├── fs-service.ts         # Safe read, write, rename, delete, tree listing
│       ├── watcher-service.ts    # Debounced file watcher emitting renderer events
│       ├── secret-store.ts       # Electron safeStorage wrapper for API keys
│       ├── ai-gateway.ts         # Streaming LLM requests, cancellation, context assembly
│       ├── search-service.ts     # Workspace text/file search
│       └── pty-service.ts        # Integrated terminal lifecycle (spawn, resize, kill)
│
├── src/                          # React + Tailwind + Monaco Renderer UI
│   ├── main.tsx                  # React root mount
│   ├── App.tsx                   # Top-level workbench shell
│   ├── styles/
│   │   └── globals.css           # Tailwind directives & custom scrollbar/Monaco overrides
│   ├── state/                    # Client state stores (workspace, editor, ai, terminal)
│   │   ├── workspace-store.ts
│   │   ├── editor-store.ts
│   │   ├── ai-store.ts
│   │   └── layout-store.ts
│   ├── components/
│   │   ├── workbench/
│   │   │   ├── TitleBar.tsx
│   │   │   ├── ActivityBar.tsx
│   │   │   ├── StatusBar.tsx
│   │   │   ├── SplitPane.tsx
│   │   │   └── CommandPalette.tsx
│   │   ├── explorer/
│   │   │   ├── FileTree.tsx
│   │   │   └── FileTreeItem.tsx
│   │   ├── editor/
│   │   │   ├── EditorTabs.tsx
│   │   │   ├── MonacoWrapper.tsx # Model caching, theme sync, Cmd+K inline trigger
│   │   │   ├── DiffViewer.tsx    # Side-by-side / inline AI patch review
│   │   │   └── InlinePrompt.tsx  # Floating inline edit widget inside editor
│   │   ├── ai/
│   │   │   ├── AiSidebar.tsx
│   │   │   ├── ChatThread.tsx
│   │   │   ├── ContextChips.tsx  # Attached files, selections, terminal output
│   │   │   └── PatchProposalCard.tsx
│   │   ├── terminal/
│   │   │   └── TerminalPanel.tsx
│   │   └── settings/
│   │       └── SettingsModal.tsx # Model selection & API key entry (saved in Main)
│   ├── workers/
│   │   └── monaco-workers.ts     # Vite worker loader for Monaco languages
│   └── lib/
│       ├── bridge.ts             # Typed wrapper/helpers around window.ideBridge
│       └── keybindings.ts
│
└── resources/                    # App icons, packaging assets (electron-builder)
```

---

## 4. Security Best Practices

Because the IDE renders complex syntax, markdown/code blocks from AI responses, and hosts a local editor, a compromise in the Renderer must not escalate into arbitrary code execution or filesystem compromise.

### 4.1 BrowserWindow & Process Isolation
- **`contextIsolation: true`** — Isolates the preload script and Electron internals from the Renderer's `window` global.
- **`nodeIntegration: false`** — Prevents Renderer scripts from accessing `require`, `process`, or Node APIs.
- **`sandbox: true`** — Enables Chromium's OS-level renderer sandbox.
- **`webSecurity: true` & `allowRunningInsecureContent: false`** — Never disabled, even in development.
- **`enableRemoteModule` omitted/disabled** — No remote object proxying.

### 4.2 Narrow Preload Bridge (`contextBridge`)
- Never expose `ipcRenderer` directly (e.g., no generic `send(channel, ...args)` or `invoke(channel, ...args)` pass-throughs).
- Expose only explicit domain methods (e.g., `fs.readFile(relativePath)`, `ai.startStream(request)`).
- Return explicit `unsubscribe()` disposers when registering event listeners (`onStreamChunk`, `onFileChanged`) and strip the raw Electron `IpcRendererEvent` object before forwarding data to the Renderer callback.

### 4.3 IPC Validation & Filesystem Confinement
- Validate every IPC argument at runtime in the Main process (types, lengths, allowed enum values).
- **Path Traversal Prevention (`path-guard.ts`):**
  - Maintain the currently authorized workspace root(s) in Main process state (populated only via native `dialog.showOpenDialog` or verified recent workspaces).
  - Resolve target paths with `fs.realpathSync` / `path.resolve` and verify the resolved path remains strictly inside the authorized workspace root (handling symlinks and Windows case-insensitivity) before any read, write, delete, or search operation.
- Enforce sensible file size limits before reading files into IPC memory to prevent renderer OOM on large binaries.

### 4.4 Credential & Secret Protection
- AI provider API keys are transmitted once over IPC from the Settings UI to the Main process and encrypted at rest using Electron's `safeStorage.encryptString()` (backed by Windows DPAPI, macOS Keychain, or Linux Secret Service).
- Keys are decrypted only inside `electron/services/ai-gateway.ts` immediately before making HTTPS requests; they are never returned to the Renderer or persisted in plaintext JSON/`localStorage`.

### 4.5 Navigation, CSP & AI Output Safety
- **Content Security Policy (CSP):** Restrict `default-src 'self'`, `script-src 'self'` (allowing `'wasm-unsafe-eval'` only if required by local WASM/tree-sitter modules, never `'unsafe-eval'` for general JS), `connect-src 'self'` (since AI calls go through Main, the Renderer needs no external `connect-src` in production), and `object-src 'none'`.
- **Navigation Guards:** Attach `will-navigate` and `setWindowOpenHandler` listeners on `webContents` to block unexpected navigations and open explicitly user-clicked `https://` links only via `shell.openExternal` after protocol validation.
- **AI Execution & File Modification Gates:**
  - AI responses rendered in chat must use safe markdown rendering (no raw HTML injection / `dangerouslySetInnerHTML`).
  - AI-suggested file edits are presented in Monaco's Diff Viewer and written to disk **only after explicit user confirmation**.
  - AI-suggested terminal commands require explicit user approval before execution; internal CLI helpers (e.g., `rg`, `git`) are invoked via `execFile`/`spawn` with argument arrays (`shell: false`), never concatenated shell strings.

---

## 5. Core Subsystems & Data Flows

### 5.1 Editor & Monaco Integration
- **Model Management:** Maintain one `monaco.editor.ITextModel` per open file URI so undo/redo history, cursor position, and diagnostics persist across tab switches.
- **Web Workers:** Configure `MonacoEnvironment.getWorker` in `src/workers/monaco-workers.ts` using Vite `?worker` imports so TypeScript, JSON, CSS, HTML, and generic editor workers bundle cleanly offline without CDN dependencies.
- **Dirty State & Auto-Save:** Track buffer hash/dirty flags in `editor-store.ts`; coordinate external disk change events from `watcher-service.ts` to prompt or reload non-dirty buffers cleanly.

### 5.2 AI Gateway & Context Engine
1. **Context Assembly:** The Renderer sends lightweight context references (active file path, cursor/selection range, explicitly pinned `@file` chips, or diagnostics) plus the user prompt. Main process reads canonical file contents when needed or accepts the unsaved buffer snapshot.
2. **Streaming Protocol:** `ai.startStream` returns a `requestId` immediately. Main streams deltas (`token`, `tool_proposal`, `done`, `error`) back over a dedicated channel keyed by `requestId`, supporting user-initiated `ai.cancelStream(requestId)` via `AbortController`.
3. **Structured Patch Proposals:** Inline edits (`Cmd/Ctrl+K`) and chat code actions produce structured diff hunks or full proposed file buffers, rendered in `DiffViewer.tsx` for one-click Accept / Reject / Partial Apply.

---

## 6. 4-Milestone Build Plan

### Milestone 1: Secure Electron Shell & Workbench Skeleton
**Goal:** Establish the Vite + Electron + React + Tailwind + TypeScript toolchain with hardened process isolation and a responsive IDE shell.
- **Deliverables:**
  - Root build configuration (`package.json`, `vite.config.ts`, dual `tsconfig`s, Tailwind setup).
  - Hardened `electron/main.ts` (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, CSP headers, navigation guards).
  - Typed `electron/preload.ts` bridge and `shared/ipc-channels.ts` contracts.
  - Workbench layout shell: custom/native title bar, resizable sidebar, main editor area, collapsible bottom panel, right AI drawer, and status bar.
- **Verification Criteria:**
  - App launches in dev and production preview modes with zero Electron security warnings in DevTools console.
  - Renderer verification confirms `window.require` and `process` are `undefined`, while `window.ideBridge.ping()` succeeds.

### Milestone 2: Workspace Filesystem & Monaco Editor Core
**Goal:** Turn the shell into a functional local code editor with safe workspace management and multi-tab Monaco editing.
- **Deliverables:**
  - Native "Open Folder" dialog + `path-guard.ts` workspace confinement.
  - `fs-service.ts` and `watcher-service.ts` with lazy-loaded `FileTree.tsx` and live disk-change synchronization.
  - `MonacoWrapper.tsx` with Vite-bundled Monaco web workers, language detection, multi-tab state, dirty indicators, and `Cmd/Ctrl+S` save flow.
  - Quick Open (`Cmd/Ctrl+P`) and Workspace Search (`Cmd/Ctrl+Shift+F`) backed by `search-service.ts`.
- **Verification Criteria:**
  - Path traversal attempts (e.g., `../../etc/passwd` or symlink escapes outside the workspace) are rejected by `path-guard.ts`.
  - Editing, switching tabs, saving, and external file modifications preserve cursor/undo state and update the file tree reliably.

### Milestone 3: AI Gateway, Context Engine & Inline/Chat Workflows
**Goal:** Integrate the Main-process AI Gateway with secure key storage, streaming chat, context attachments, and diff-based code edits.
- **Deliverables:**
  - `secret-store.ts` using Electron `safeStorage` + `SettingsModal.tsx` for configuring AI provider, model, and API key.
  - `ai-gateway.ts` supporting streaming responses, `AbortController` cancellation, and provider adapter abstraction.
  - `AiSidebar.tsx` with markdown/code rendering, `@file` / active-selection context chips, and conversation history.
  - Inline Edit widget (`Cmd/Ctrl+K`) and `DiffViewer.tsx` to preview, accept, or reject AI-proposed code modifications.
- **Verification Criteria:**
  - API keys are encrypted on disk and never appear in Renderer storage or network logs originating from the Renderer process.
  - Streaming responses render smoothly at 60fps, can be aborted mid-stream, and AI file edits never touch disk until explicitly accepted in the diff view.

### Milestone 4: Integrated Terminal, Polish & Distribution Packaging
**Goal:** Complete the daily-driver IDE experience with an integrated terminal, command palette, diagnostics integration, and installable builds.
- **Deliverables:**
  - `pty-service.ts` + `TerminalPanel.tsx` (multi-tab terminal docked in the bottom panel, resize sync, and optional "Send error to AI" action).
  - Global `CommandPalette.tsx` (`Cmd/Ctrl+Shift+P`) unifying editor, workspace, and AI actions.
  - Error boundaries, crash/logging diagnostics, keyboard shortcut customization, and theme polish.
  - Production packaging configuration (`electron-builder`) for Windows, macOS, and Linux targets.
- **Verification Criteria:**
  - Integrated terminal launches the OS shell inside the active workspace directory, handles interactive TUIs/resizing, and cleans up PTY child processes cleanly on app exit.
  - Packaged production binary installs and runs all core flows (open workspace, edit with Monaco, run AI chat/diff, use terminal) without dev-server dependencies.
