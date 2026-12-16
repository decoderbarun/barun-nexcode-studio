import path from 'node:path';
import type {
  ExtensionSnippetDefinition,
  ExtensionThemeDefinition,
  InstalledExtension,
  MonacoThemeRule,
  OpenVsxExtension,
} from '@shared/types';
import { parseJsonc, readZipEntries } from './vsix-reader';

const MAX_VSIX_BYTES = 15 * 1024 * 1024; // 15 MB cap
const MAX_ICON_BYTES = 256 * 1024; // 256 KB cap
const iconDataUrlCache = new Map<string, string | null>();

async function fetchIconAsDataUrl(iconUrl?: string): Promise<string | undefined> {
  if (!iconUrl || !iconUrl.startsWith('https://')) {
    return undefined;
  }
  const cached = iconDataUrlCache.get(iconUrl);
  if (cached !== undefined) {
    return cached ?? undefined;
  }

  try {
    const res = await fetch(iconUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      iconDataUrlCache.set(iconUrl, null);
      return undefined;
    }
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!contentType.startsWith('image/')) {
      iconDataUrlCache.set(iconUrl, null);
      return undefined;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_ICON_BYTES) {
      iconDataUrlCache.set(iconUrl, null);
      return undefined;
    }
    const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;
    if (iconDataUrlCache.size > 200) {
      iconDataUrlCache.clear();
    }
    iconDataUrlCache.set(iconUrl, dataUrl);
    return dataUrl;
  } catch {
    iconDataUrlCache.set(iconUrl, null);
    return undefined;
  }
}

interface OpenVsxSearchHit {
  namespace?: string;
  name?: string;
  displayName?: string;
  version?: string;
  description?: string;
  downloadCount?: number;
  files?: {
    icon?: string;
    download?: string;
  };
}

interface VsCodePackageJson {
  contributes?: {
    themes?: Array<{
      id?: string;
      label?: string;
      uiTheme?: string;
      path?: string;
    }>;
    snippets?: Array<{
      language?: string;
      path?: string;
    }>;
  };
}

interface VsCodeThemeJson {
  type?: string;
  colors?: Record<string, string>;
  tokenColors?: Array<{
    scope?: string | string[];
    settings?: {
      foreground?: string;
      background?: string;
      fontStyle?: string;
    };
  }>;
}

const FALLBACK_THEME_PALETTES: Array<{
  match: RegExp;
  theme: Omit<ExtensionThemeDefinition, 'id' | 'label'>;
}> = [
  {
    match: /dracula/i,
    theme: {
      base: 'vs-dark',
      rules: [
        { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'ff79c6' },
        { token: 'string', foreground: 'f1fa8c' },
        { token: 'number', foreground: 'bd93f9' },
        { token: 'type', foreground: '8be9fd' },
        { token: 'identifier', foreground: 'f8f8f2' },
      ],
      colors: {
        'editor.background': '#282a36',
        'editor.foreground': '#f8f8f2',
        'editor.lineHighlightBackground': '#44475a66',
        'editorLineNumber.foreground': '#6272a4',
        'editorCursor.foreground': '#f8f8f0',
        'editor.selectionBackground': '#44475a',
      },
    },
  },
  {
    match: /tokyo\s*night/i,
    theme: {
      base: 'vs-dark',
      rules: [
        { token: 'comment', foreground: '565f89', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'bb9af7' },
        { token: 'string', foreground: '9ece6a' },
        { token: 'number', foreground: 'ff9e64' },
        { token: 'type', foreground: '2ac3de' },
      ],
      colors: {
        'editor.background': '#1a1b26',
        'editor.foreground': '#c0caf5',
        'editor.lineHighlightBackground': '#292e42',
        'editorLineNumber.foreground': '#3b4261',
        'editorCursor.foreground': '#c0caf5',
        'editor.selectionBackground': '#33467c',
      },
    },
  },
  {
    match: /one\s*dark/i,
    theme: {
      base: 'vs-dark',
      rules: [
        { token: 'comment', foreground: '5c6370', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'c678dd' },
        { token: 'string', foreground: '98c379' },
        { token: 'number', foreground: 'd19a66' },
        { token: 'type', foreground: 'e5c07b' },
      ],
      colors: {
        'editor.background': '#282c34',
        'editor.foreground': '#abb2bf',
        'editor.lineHighlightBackground': '#2c313c',
        'editorLineNumber.foreground': '#495162',
        'editorCursor.foreground': '#528bff',
        'editor.selectionBackground': '#3e4451',
      },
    },
  },
  {
    match: /catppuccin/i,
    theme: {
      base: 'vs-dark',
      rules: [
        { token: 'comment', foreground: '6c7086', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'cba6f7' },
        { token: 'string', foreground: 'a6e3a1' },
        { token: 'number', foreground: 'fab387' },
        { token: 'type', foreground: 'f9e2af' },
      ],
      colors: {
        'editor.background': '#1e1e2e',
        'editor.foreground': '#cdd6f4',
        'editor.lineHighlightBackground': '#313244',
        'editorLineNumber.foreground': '#7f849c',
        'editorCursor.foreground': '#f5e0dc',
        'editor.selectionBackground': '#45475a',
      },
    },
  },
  {
    match: /github\s*dark/i,
    theme: {
      base: 'vs-dark',
      rules: [
        { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'ff7b72' },
        { token: 'string', foreground: 'a5d6ff' },
        { token: 'number', foreground: '79c0ff' },
        { token: 'type', foreground: 'ffa657' },
      ],
      colors: {
        'editor.background': '#0d1117',
        'editor.foreground': '#c9d1d9',
        'editor.lineHighlightBackground': '#161b22',
        'editorLineNumber.foreground': '#6e7681',
        'editorCursor.foreground': '#58a6ff',
        'editor.selectionBackground': '#264f78',
      },
    },
  },
];

function sanitizeHexColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeTokenColor(value: unknown): string | undefined {
  const hex = sanitizeHexColor(value);
  return hex ? hex.slice(1) : undefined;
}

function mapUiThemeToBase(uiTheme?: string, type?: string): 'vs' | 'vs-dark' | 'hc-black' {
  if (uiTheme === 'vs' || type === 'light') return 'vs';
  if (uiTheme === 'hc-black' || type === 'hc') return 'hc-black';
  return 'vs-dark';
}

function convertVsCodeThemeToMonaco(
  id: string,
  label: string,
  uiTheme: string | undefined,
  themeJson: VsCodeThemeJson,
): ExtensionThemeDefinition {
  const rules: MonacoThemeRule[] = [];
  if (Array.isArray(themeJson.tokenColors)) {
    for (const entry of themeJson.tokenColors.slice(0, 120)) {
      if (!entry.settings) continue;
      const fg = sanitizeTokenColor(entry.settings.foreground);
      const bg = sanitizeTokenColor(entry.settings.background);
      const fontStyle = entry.settings.fontStyle;
      if (!fg && !bg && !fontStyle) continue;

      const scopes = Array.isArray(entry.scope)
        ? entry.scope
        : typeof entry.scope === 'string'
          ? entry.scope.split(',').map((s) => s.trim())
          : [];

      for (const scope of scopes.slice(0, 6)) {
        if (!scope) continue;
        rules.push({
          token: scope,
          ...(fg ? { foreground: fg } : {}),
          ...(bg ? { background: bg } : {}),
          ...(fontStyle ? { fontStyle } : {}),
        });
      }
    }
  }

  const colors: Record<string, string> = {};
  if (themeJson.colors && typeof themeJson.colors === 'object') {
    for (const [k, v] of Object.entries(themeJson.colors)) {
      const safe = sanitizeHexColor(v);
      if (safe && (k.startsWith('editor') || k.startsWith('scrollbar'))) {
        colors[k] = safe;
      }
    }
  }

  return {
    id,
    label,
    base: mapUiThemeToBase(uiTheme, themeJson.type),
    rules,
    colors,
  };
}

function normalizeZipPath(relativeToExt: string): string {
  const joined = path.posix.normalize(`extension/${relativeToExt.replace(/^\.\//, '')}`);
  return joined;
}

function sanitizeThemeId(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
}

export async function searchOpenVsx(query: string): Promise<OpenVsxExtension[]> {
  const effectiveQuery = query.trim() || 'theme';
  const url = `https://open-vsx.org/api/-/search?query=${encodeURIComponent(effectiveQuery)}&size=20`;

  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) {
    throw new Error(`Open VSX API returned HTTP ${response.status}`);
  }

  const json = (await response.json()) as { extensions?: OpenVsxSearchHit[] };
  const list = Array.isArray(json.extensions) ? json.extensions : [];

  const filtered = list.filter((item) => item.namespace && item.name);

  return Promise.all(
    filtered.map(async (item) => {
      const namespace = item.namespace as string;
      const name = item.name as string;
      const iconUrl = await fetchIconAsDataUrl(item.files?.icon);
      return {
        id: `${namespace}.${name}`,
        namespace,
        name,
        displayName: item.displayName || name,
        version: item.version || 'latest',
        description: item.description || '',
        downloadCount: typeof item.downloadCount === 'number' ? item.downloadCount : 0,
        iconUrl,
        downloadUrl: item.files?.download,
      };
    }),
  );
}

export async function installOpenVsxExtension(
  ext: OpenVsxExtension,
): Promise<InstalledExtension> {
  const themes: ExtensionThemeDefinition[] = [];
  const snippets: ExtensionSnippetDefinition[] = [];

  if (ext.downloadUrl) {
    try {
      const res = await fetch(ext.downloadUrl, {
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const contentLen = Number(res.headers.get('content-length') || 0);
        if (contentLen <= MAX_VSIX_BYTES) {
          const arrayBuf = await res.arrayBuffer();
          const buf = Buffer.from(arrayBuf);
          if (buf.length <= MAX_VSIX_BYTES) {
            const entries = readZipEntries(buf);
            const pkgBuf = entries.get('extension/package.json');
            if (pkgBuf) {
              const pkg = parseJsonc<VsCodePackageJson>(pkgBuf.toString('utf8'));
              for (const contributedTheme of pkg.contributes?.themes ?? []) {
                if (!contributedTheme.path) continue;
                const entryPath = normalizeZipPath(contributedTheme.path);
                const themeBuf = entries.get(entryPath);
                if (!themeBuf) continue;
                try {
                  const themeJson = parseJsonc<VsCodeThemeJson>(themeBuf.toString('utf8'));
                  const label = contributedTheme.label || ext.displayName;
                  const themeId = sanitizeThemeId(`${ext.id}-${label}`);
                  const converted = convertVsCodeThemeToMonaco(
                    themeId,
                    label,
                    contributedTheme.uiTheme,
                    themeJson,
                  );
                  if (Object.keys(converted.colors).length > 0 || converted.rules.length > 0) {
                    themes.push(converted);
                  }
                } catch {
                  // Ignore unparseable individual theme JSON.
                }
              }

              for (const contributedSnippet of pkg.contributes?.snippets ?? []) {
                if (!contributedSnippet.path || !contributedSnippet.language) continue;
                const entryPath = normalizeZipPath(contributedSnippet.path);
                const snipBuf = entries.get(entryPath);
                if (!snipBuf) continue;
                try {
                  const snipJson = parseJsonc<
                    Record<string, { prefix?: string | string[]; body?: string | string[]; description?: string }>
                  >(snipBuf.toString('utf8'));
                  for (const [snipName, def] of Object.entries(snipJson).slice(0, 80)) {
                    const prefix = Array.isArray(def.prefix) ? def.prefix[0] : def.prefix;
                    const body = Array.isArray(def.body) ? def.body.join('\n') : def.body;
                    if (prefix && body) {
                      snippets.push({
                        language: contributedSnippet.language,
                        prefix,
                        body,
                        description: def.description || snipName,
                      });
                    }
                  }
                } catch {
                  // Ignore unparseable snippet file.
                }
              }
            }
          }
        }
      }
    } catch {
      // Fall back to curated theme/snippet mapping if VSIX fetch fails.
    }
  }

  // Fallback theme palette if VSIX lacked parseable inline theme colors
  if (themes.length === 0) {
    const labelText = `${ext.displayName} ${ext.name} ${ext.description}`;
    const fallback = FALLBACK_THEME_PALETTES.find((entry) => entry.match.test(labelText));
    if (fallback) {
      themes.push({
        id: sanitizeThemeId(ext.id),
        label: ext.displayName,
        ...fallback.theme,
      });
    }
  }

  return {
    ...ext,
    installedAt: Date.now(),
    themes,
    snippets,
  };
}
