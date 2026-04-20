import { build, context } from 'esbuild';
import { copyFile, mkdir, readdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';

const watch = process.argv.includes('--watch');
const serve = process.argv.includes('--serve');

const serverOptions = {
  entryPoints: ['src/server/index.ts'],
  outfile: 'dist/server/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  external: ['better-sqlite3'],
  banner: {
    js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
  },
  sourcemap: true,
};

const clientOptions = {
  entryPoints: [
    'src/client/home.ts',
    'src/client/create.ts',
    'src/client/admin.ts',
    'src/client/event.ts',
    'src/client/participant.ts',
  ],
  outdir: 'dist/public',
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  format: 'iife',
  sourcemap: true,
};

async function copyStatic() {
  const publicSrc = 'src/public';
  const publicDst = 'dist/public';
  if (!existsSync(publicDst)) await mkdir(publicDst, { recursive: true });
  for (const f of await readdir(publicSrc)) {
    await copyFile(path.join(publicSrc, f), path.join(publicDst, f));
  }
}

async function main() {
  await mkdir('dist/server', { recursive: true });
  await mkdir('dist/public', { recursive: true });
  await copyStatic();

  if (watch) {
    const serverCtx = await context(serverOptions);
    const clientCtx = await context(clientOptions);
    await Promise.all([serverCtx.watch(), clientCtx.watch()]);
    console.log('Watching for changes…');

    if (serve) {
      // Launch the server as a child process that auto-restarts on rebuild.
      const { spawn } = await import('child_process');
      let child = null;
      const startChild = () => {
        if (child) child.kill();
        child = spawn('node', ['dist/server/index.js'], { stdio: 'inherit' });
      };
      startChild();
      // Restart every couple seconds if files changed. Simple polling approach.
      const { watch: fsWatch } = await import('fs');
      fsWatch('dist/server/index.js', () => {
        console.log('Restarting server…');
        startChild();
      });
    }
  } else {
    await build(serverOptions);
    await build(clientOptions);
    console.log('Build complete.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
