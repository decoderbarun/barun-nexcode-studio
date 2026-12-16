import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import esbuild from 'esbuild';
import path from 'node:path';

/**
 * Bundles Monaco's ?worker imports sequentially via esbuild during production builds
 * instead of spawning 5 concurrent nested Rollup worker builds.
 */
function monacoWorkerBuildPlugin(): Plugin {
  const PREFIX = '\0monaco-worker:';
  let buildQueue: Promise<unknown> = Promise.resolve();

  return {
    name: 'monaco-worker-esbuild',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) {
      if (source.startsWith('monaco-editor/esm/') && source.endsWith('?worker')) {
        return `${PREFIX}${source.slice(0, -'?worker'.length)}`;
      }
      return null;
    },
    async load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const rel = id.slice(PREFIX.length);
      const entry = path.resolve(
        __dirname,
        'node_modules',
        rel.endsWith('.js') ? rel : `${rel}.js`,
      );
      const task = buildQueue.then(() =>
        esbuild.build({
          entryPoints: [entry],
          bundle: true,
          format: 'iife',
          platform: 'browser',
          target: 'es2020',
          minify: true,
          write: false,
        }),
      );
      buildQueue = task.catch(() => {});
      const result = await task;
      const refId = this.emitFile({
        type: 'asset',
        name: path.basename(entry),
        source: result.outputFiles[0].text,
      });
      return `export default class MonacoWorker {\n  constructor() {\n    return new Worker(import.meta.ROLLUP_FILE_URL_${refId});\n  }\n}\n`;
    },
  };
}

export default defineConfig({
  plugins: [monacoWorkerBuildPlugin(), react()],
  base: './',
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'esnext',
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      maxParallelFileOps: 2,
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'lucide-react'],
          'vendor-xterm': ['@xterm/xterm', '@xterm/addon-fit'],
          'vendor-monaco': ['monaco-editor', '@monaco-editor/react'],
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
});
