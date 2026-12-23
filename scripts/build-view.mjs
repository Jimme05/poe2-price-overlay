import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

mkdirSync(resolve('dist/views'), { recursive: true });
mkdirSync(resolve('dist/styles'), { recursive: true });

await build({
  entryPoints: [resolve('src/views/overlay.view.ts')],
  bundle: true,
  platform: 'browser',
  target: 'chrome128',
  outfile: resolve('dist/views/overlay.bundle.js'),
  sourcemap: false,
});

copyFileSync(resolve('src/views/overlay.html'), resolve('dist/views/overlay.html'));
copyFileSync(resolve('src/styles/overlay.css'), resolve('dist/styles/overlay.css'));

console.log('Renderer view built successfully.');
