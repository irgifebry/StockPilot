import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const swaggerPath = resolve(here, '../../../apps/api/swagger.json');
const source = existsSync(swaggerPath)
  ? swaggerPath
  : (process.env.API_URL ?? 'http://localhost:3000/api/docs-json');

mkdirSync(resolve(here, '../src/generated'), { recursive: true });

const cli = resolve(here, '../../../node_modules/.bin/swagger-typescript-api');
const result = spawnSync(
  cli,
  ['generate', '-p', source, '-o', resolve(here, '../src/generated'), '-n', 'api.ts', '--no-client', '--modular', 'false'],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);

if (result.status !== 0) {
  console.error('Gagal membuat kontrak dari OpenAPI. Jalankan `bun run swagger:json` di apps/api terlebih dahulu.');
  process.exit(result.status ?? 1);
}
console.log('Kontrak OpenAPI ditulis ke packages/api-contracts/src/generated/api.ts');
