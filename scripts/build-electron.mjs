import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWatch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron', 'node-pty', 'electron-store'],
  alias: {
    '@shared': path.join(rootDir, 'shared'),
  },
  logLevel: 'info',
};

const entryPoints = [
  {
    in: path.join(rootDir, 'electron', 'main.ts'),
    out: path.join(rootDir, 'dist-electron', 'main.cjs'),
  },
  {
    in: path.join(rootDir, 'electron', 'preload.ts'),
    out: path.join(rootDir, 'dist-electron', 'preload.cjs'),
  },
];

async function run() {
  if (isWatch) {
    const contexts = await Promise.all(
      entryPoints.map((entry) =>
        esbuild.context({
          ...sharedOptions,
          entryPoints: [entry.in],
          outfile: entry.out,
        }),
      ),
    );
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('[build-electron] Watching electron main & preload...');
  } else {
    await Promise.all(
      entryPoints.map((entry) =>
        esbuild.build({
          ...sharedOptions,
          entryPoints: [entry.in],
          outfile: entry.out,
        }),
      ),
    );
  }
}

run().catch((err) => {
  console.error('[build-electron] Failed:', err);
  process.exit(1);
});
