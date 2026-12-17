# Barun NexCode Studio

**A fast, dark-first, AI-native desktop IDE by Barun Mishra — built with Electron, React, TypeScript, Monaco Editor, and `node-pty`.**

Barun NexCode Studio brings VS Code-grade editing, integrated multi-tab split terminals, live Open VSX themes/snippets, and zero-subscription **Bring Your Own Key (BYOK)** AI coding workflows into a clean, lightweight desktop workbench.

---

## Download

Pre-built installers for **Windows**, **macOS**, and **Linux** are published automatically on the **[GitHub Releases](../../releases)** page:

| Platform | Download Artifacts | Notes |
| --- | --- | --- |
| **Windows** | `Barun NexCode Studio Setup <version>.exe` (NSIS) / Portable `.exe` | Custom install directory supported (`oneClick: false`) |
| **macOS** | `Barun NexCode Studio-<version>.dmg` / `.zip` | Apple Silicon & Intel builds |
| **Linux** | `Barun NexCode Studio-<version>.AppImage` / `.deb` | Ready for Ubuntu/Debian & universal AppImage |

---

## Key Features

- **Zero-Subscription BYOK AI (`Groq` / `Gemini` / `OpenAI`)** — Connect your own API key (stored locally via `electron-store`) and dynamically fetch available models directly from your provider, with smart snippet-windowed context to avoid duplicate payloads and rate limits.
- **One-Click Problems & Terminal `Fix with AI ✨`** — Click **Fix with AI ✨** on any TypeScript/JavaScript error or warning in the **Problems** tab to jump to the line, select `±15` lines, and launch a side-by-side Monaco diff fix. Runtime and build failures detected in the integrated terminal trigger a dismissible **Fix Terminal Error ✨** pill that sends the last 25 lines plus active file context straight to the AI Assistant.
- **`Ctrl+K` Inline Diffs** — Highlight any code block, press `Ctrl+K`, describe the change, and review the proposed edit in a side-by-side Monaco `DiffEditor` with **Accept** (`Ctrl+Enter`) and **Reject** (`Esc`) controls.
- **Live Open VSX Marketplace** — Search Open VSX extensions from inside the IDE, install color themes (applied dynamically via Monaco `defineTheme`/`setTheme`) and code snippets, and persist them locally.
- **Integrated Split Terminal & Workbench** — Multi-tab and split-pane shell powered by `xterm.js` and `node-pty` rooted in your workspace folder, alongside a live **Problems** diagnostics panel, **Global Search**, **File Explorer** CRUD, clickable **Breadcrumbs**, and a **Command Palette**.

---

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Command Palette | `Ctrl+Shift+P` |
| Go to File | `Ctrl+P` |
| Go to Line | `Ctrl+G` |
| Inline AI Edit (on selection) | `Ctrl+K` |
| Accept / Reject Inline Diff | `Ctrl+Enter` / `Esc` |
| Toggle AI Assistant | `Ctrl+L` |
| Toggle Bottom Terminal / Panel | `Ctrl+J` or `` Ctrl+` `` |
| Toggle Primary Sidebar | `Ctrl+B` |
| New File / Open File | `Ctrl+N` / `Ctrl+O` |
| Open Folder | `Ctrl+Shift+O` |
| Save / Save As | `Ctrl+S` / `Ctrl+Shift+S` |
| Close Active Editor | `Ctrl+W` |
| Find / Replace | `Ctrl+F` / `Ctrl+H` |
| Run Active File | `F5` |

> On macOS, use `Cmd` in place of `Ctrl`.

---

## 2-Minute BYOK API Key Setup

1. Launch **Barun NexCode Studio** and click the **Settings** gear icon (bottom-left of the Activity Bar) or **Configure AI Settings** on the Welcome tab.
2. Select your provider:
   - **Groq** *(recommended for fast free-tier inference, defaults to `llama-3.1-8b-instant`)*
   - **Google Gemini**
   - **OpenAI**
3. Paste your API key and click **Fetch Available Models** to load active models supported by your key (or pick a preset).
4. Click **Save Settings**. Your credentials remain locally on your machine via `electron-store` and are sent only from the Electron Main process directly to your chosen provider.

---

## Development & Building from Source

```bash
# Install dependencies (and rebuild native node-pty for Electron)
npm install

# Start Vite + Electron in watch mode
npm run dev

# Typecheck and create production bundles
npm run build

# Package installers locally without publishing
npm run dist         # Current OS
npm run dist:win     # Windows (.exe NSIS + portable)
npm run dist:linux   # Linux (.AppImage + .deb)
npm run dist:mac     # macOS (.dmg + .zip)
```

### Automated Releases

Pushing any `v*` tag (for example, `git tag v1.0.0 && git push origin v1.0.0`) or triggering **Run workflow** manually in GitHub Actions runs `.github/workflows/release.yml` across `windows-latest`, `ubuntu-latest`, and `macos-latest` and uploads the built installers directly to GitHub Releases.

---

*Created by **Barun Mishra** · Copyright © 2026 Barun Mishra*
