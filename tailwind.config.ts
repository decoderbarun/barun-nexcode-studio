import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ide: {
          bg: '#0d1117',
          surface: '#161b22',
          elevated: '#1c2128',
          hover: '#21262d',
          active: '#262c36',
          border: '#30363d',
          text: '#e6edf3',
          muted: '#8b949e',
          subtle: '#6e7681',
          accent: '#3b82f6',
          'accent-hover': '#2563eb',
          'accent-muted': 'rgba(59, 130, 246, 0.16)',
          success: '#3fb950',
          warning: '#d29922',
          danger: '#f85149',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Segoe UI',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'Cascadia Code',
          'Fira Code',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
