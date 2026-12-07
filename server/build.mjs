// Bundles the server (and the shared app code it imports) into standalone files in dist/.
// The result needs only Node.js 24+: no node_modules, no TypeScript on the production machine.
import { build } from 'esbuild';
import { rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await build({
  entryPoints: { server: 'src/index.ts', 'create-shop': 'src/create-shop.ts', 'reset-login': 'src/reset-login.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  legalComments: 'none',
  // Express is CommonJS; give the ESM bundle a require() for its built-in imports.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
writeFileSync('dist/package.json', JSON.stringify({ name: 'khan-enterprise-server', private: true, type: 'module' }, null, 2) + '\n');
